/**
 * Vantagens de nível: carta de crédito (Casa Bancária) e saque além do saldo (Grande Banco).
 * Fonte: PDF p.1 "Níveis e equipe"; D-21, D-110, D-120, D-180..D-184.
 *
 * Dados: ctx.catalog.levelPerks["carta-de-credito" | "saque-alem-do-saldo"] → { minLevel, maxAmount, everyRests }.
 * Nível: compara com o nível CONCLUÍDO (bank.level); vantagens são cumulativas (D-110).
 * Recargas: clock.canUse/markUsed com a chave = id da vantagem (janelas alinhadas à abertura, D-120).
 *
 * API
 *   creditLetterStatus(bank, ctx) → status (ver perkStatus)
 *   issueCreditLetter(bank, { amount, beneficiary? }, ctx) → { bank, events, pending, letter }
 *       desconta do saldo do fundador no cofre (funds.founder); evento "credit-letter-issued" com a carta.
 *   overdraftStatus(bank, ctx) → status + { debt, maxNow }
 *   overdraftWithdraw(bank, { amount, actorId? }, ctx) → { bank, events, pending, fromBalance, debt }
 *       amount = total que vai para a ficha; esvazia o saldo do fundador primeiro e o resto (≤ 3.000) vira
 *       bank.overdraft (D-182). Evento "overdraft-withdrawn" (a camada Foundry credita `amount` na ficha).
 *   applyToOverdraft(bank, amount, { reason? }, ctx) → { bank, events, pending, applied, remaining }
 *       um valor que o fundador receberia (lucro de negócio, renda dos depósitos — D-21) quita a dívida
 *       primeiro; `remaining` é o que sobra para o fundador (quem chama faz receive(remaining)).
 *   repayOverdraft(bank, amount, ctx, payOpts?) → { bank, events, pending }
 *       quitação voluntária; payOpts = opções de funds.pay (source "vault" | "external", contributors).
 *
 * Ledger: "carta-de-credito" (via pay), "saque-alem-do-saldo" (parte do saldo: source "vault";
 *   parte além do saldo: source "overdraft"), "quitacao-saque" (source "overdraft" na quitação por lucros;
 *   via pay na voluntária).
 *
 * Códigos de erro: INVALID_AMOUNT, INVALID_BENEFICIARY, LEVEL_TOO_LOW, NOT_OPEN, PERK_COOLDOWN,
 *   AMOUNT_ABOVE_LIMIT, INSUFFICIENT_FUNDS, WITHIN_BALANCE, OVERDRAFT_OUTSTANDING, NO_OVERDRAFT, EXCEEDS_DEBT.
 */
import { RuleError, clone } from "./util.mjs";
import { withDefaults } from "./state.mjs";
import { isOpen, canUse, markUsed } from "./clock.mjs";
import { pay } from "./funds.mjs";

export const CREDIT_LETTER = "carta-de-credito";
export const OVERDRAFT = "saque-alem-do-saldo";

function perkData(id, ctx) {
  return withDefaults(ctx).catalog.levelPerks[id];
}

function checkPositive(amount) {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
    throw new RuleError("INVALID_AMOUNT", `Valor inválido: ${amount}. Use um número de po maior que zero.`);
  }
}

function checkNonNegative(amount) {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) {
    throw new RuleError("INVALID_AMOUNT", `Valor inválido: ${amount}. Use um número de po maior ou igual a zero.`);
  }
}

/** Primeiro descanso da próxima janela de recarga (D-120). */
function nextWindowStart(bank, period) {
  const opened = bank.clock.openedAtRest;
  return opened + (Math.floor((bank.clock.rest - opened) / period) + 1) * period;
}

/**
 * Situação comum de uma vantagem de nível.
 * reason: null (disponível) | "LEVEL_TOO_LOW" | "NOT_OPEN" | "PERK_COOLDOWN".
 * nextAtRest: descanso a partir do qual a recarga permite usar (o atual, se já pode; null se o banco não abriu).
 */
function perkStatus(bank, id, ctx) {
  const perk = perkData(id, ctx);
  const lastUsedAtRest = bank.cooldowns[id] ?? null;
  const base = {
    perkId: id,
    name: perk.name,
    minLevel: perk.minLevel,
    maxAmount: perk.maxAmount,
    everyRests: perk.everyRests,
    lastUsedAtRest,
    nextAtRest: null
  };
  if (bank.level < perk.minLevel) return { ...base, available: false, reason: "LEVEL_TOO_LOW" };
  if (!isOpen(bank)) return { ...base, available: false, reason: "NOT_OPEN" };
  if (!canUse(bank, id, perk.everyRests)) {
    return { ...base, available: false, reason: "PERK_COOLDOWN", nextAtRest: nextWindowStart(bank, perk.everyRests) };
  }
  return { ...base, available: true, reason: null, nextAtRest: bank.clock.rest };
}

function assertPerkUsable(status) {
  if (status.reason === "LEVEL_TOO_LOW") {
    throw new RuleError(
      "LEVEL_TOO_LOW",
      `${status.name} exige o banco de nível ${status.minLevel} concluído.`
    );
  }
  if (status.reason === "NOT_OPEN") {
    throw new RuleError("NOT_OPEN", `${status.name}: o banco ainda não abriu.`);
  }
  if (status.reason === "PERK_COOLDOWN") {
    throw new RuleError(
      "PERK_COOLDOWN",
      `${status.name} já foi usada nesta janela de ${status.everyRests} descansos longos; ` +
        `volta a ficar disponível no descanso nº ${status.nextAtRest}.`
    );
  }
}

/**
 * Situação da carta de crédito (nível ≥ 2, uma vez a cada 7 descansos, até 1.000 po do próprio saldo).
 * @param {object} bank @param {object} [ctx]
 * @returns {{available:boolean, reason:string|null, nextAtRest:number|null, lastUsedAtRest:number|null,
 *   maxAmount:number, balance:number, maxNow:number, everyRests:number, minLevel:number, name:string, perkId:string}}
 *   available = vantagem liberada E saldo > 0 (sem saldo: reason "INSUFFICIENT_FUNDS"); maxNow = mín(limite, saldo).
 */
export function creditLetterStatus(bank, ctx) {
  const status = perkStatus(bank, CREDIT_LETTER, ctx);
  const balance = bank.funds.founder;
  const maxNow = status.available ? Math.min(status.maxAmount, balance) : 0;
  if (status.available && balance <= 0) {
    return { ...status, available: false, reason: "INSUFFICIENT_FUNDS", balance, maxNow };
  }
  return { ...status, balance, maxNow };
}

/**
 * Emite uma carta de crédito (R-NIV-09, R-NIV-14): desconta o valor do saldo do fundador no cofre.
 * @param {object} bank @param {{amount:number, beneficiary?:string}} args @param {object} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], letter:object}}
 */
export function issueCreditLetter(bank, args = {}, ctx) {
  const { amount, beneficiary } = args;
  checkPositive(amount);
  if (beneficiary !== undefined && beneficiary !== null && (typeof beneficiary !== "string" || beneficiary.trim() === "")) {
    throw new RuleError("INVALID_BENEFICIARY", "O beneficiário da carta precisa ser um nome (ou ficar em branco = ao portador).");
  }
  const status = perkStatus(bank, CREDIT_LETTER, ctx);
  assertPerkUsable(status);
  if (amount > status.maxAmount) {
    throw new RuleError("AMOUNT_ABOVE_LIMIT", `A carta de crédito vale no máximo ${status.maxAmount} po.`);
  }
  if (bank.funds.founder < amount) {
    throw new RuleError(
      "INSUFFICIENT_FUNDS",
      `A carta é descontada do próprio saldo: o fundador tem ${bank.funds.founder} po no cofre, e a carta é de ${amount} po.`
    );
  }
  const holder = beneficiary ? beneficiary.trim() : null;
  const paid = pay(bank, amount, { source: "vault", reason: "Carta de crédito", type: CREDIT_LETTER }, ctx);
  const next = markUsed(paid.bank, CREDIT_LETTER);
  const letter = {
    id: `carta-${next.id}-${next.clock.rest}`,
    amount,
    beneficiary: holder,
    issuedAtRest: next.clock.rest,
    bankId: next.id,
    bankName: next.name,
    founderName: next.founderName,
    settlement: next.settlement
  };
  const to = holder ? `a ${holder}` : "ao portador";
  const text = `Carta de crédito de ${amount} po emitida ${to} por ${next.name}, descontada do saldo do fundador.`;
  return {
    bank: next,
    events: [{ type: "credit-letter-issued", letter: clone(letter), amount, text }],
    pending: [],
    letter
  };
}

/**
 * Situação do saque além do saldo (nível 3, uma vez a cada 15 descansos, até 3.000 po além do saldo).
 * Com dívida de saque em aberto, não fica disponível (reason "OVERDRAFT_OUTSTANDING", D-183).
 * @param {object} bank @param {object} [ctx]
 * @returns {object} campos de creditLetterStatus + { debt:number, balance:number, maxNow:number }
 *   maxNow = saldo + limite (total que pode ir para a ficha agora), 0 se indisponível.
 */
export function overdraftStatus(bank, ctx) {
  const status = perkStatus(bank, OVERDRAFT, ctx);
  const debt = bank.overdraft;
  const balance = bank.funds.founder;
  if (status.available && debt > 0) {
    return { ...status, available: false, reason: "OVERDRAFT_OUTSTANDING", debt, balance, maxNow: 0 };
  }
  return { ...status, debt, balance, maxNow: status.available ? balance + status.maxAmount : 0 };
}

/**
 * Saque além do saldo (R-NIV-11): o fundador recebe `amount` na ficha; o saldo dele no cofre é usado
 * primeiro e o que passar (até 3.000 po) vira dívida em bank.overdraft (D-182).
 * @param {object} bank @param {{amount:number, actorId?:string}} args @param {object} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], fromBalance:number, debt:number}}
 */
export function overdraftWithdraw(bank, args = {}, ctx) {
  const { amount, actorId = bank.founderActorId } = args;
  checkPositive(amount);
  const status = overdraftStatus(bank, ctx);
  assertPerkUsable(status);
  if (status.reason === "OVERDRAFT_OUTSTANDING") {
    throw new RuleError(
      "OVERDRAFT_OUTSTANDING",
      `Ainda há ${status.debt} po do saque anterior a quitar; só é possível sacar além do saldo de novo depois de quitá-lo.`
    );
  }
  const fromBalance = Math.min(amount, bank.funds.founder);
  const debt = amount - fromBalance;
  if (debt <= 0) {
    throw new RuleError(
      "WITHIN_BALANCE",
      `O saldo do fundador (${bank.funds.founder} po) cobre ${amount} po: use o saque normal do cofre.`
    );
  }
  if (debt > status.maxAmount) {
    throw new RuleError(
      "AMOUNT_ABOVE_LIMIT",
      `Só é possível sacar até ${status.maxAmount} po além do saldo (máximo agora: ${status.maxNow} po).`
    );
  }
  const next = markUsed(bank, OVERDRAFT);
  const rest = next.clock.rest;
  if (fromBalance > 0) {
    next.funds.founder -= fromBalance;
    next.ledger.push({
      rest, type: OVERDRAFT, amount: -fromBalance, source: "vault", actorId,
      text: `Saque além do saldo: ${fromBalance} po do saldo do fundador saem do cofre para a ficha.`
    });
  }
  next.overdraft += debt;
  next.ledger.push({
    rest, type: OVERDRAFT, amount: -debt, source: "overdraft", actorId,
    text: `Saque além do saldo: ${debt} po adiantados pelo banco, a quitar com os próximos lucros.`
  });
  const text =
    `Saque além do saldo: ${amount} po vão para a ficha do fundador (${fromBalance} po do saldo + ` +
    `${debt} po a quitar com os próximos lucros de negócios e a renda dos depósitos).`;
  return {
    bank: next,
    events: [{ type: "overdraft-withdrawn", amount, fromBalance, debt, actorId, text }],
    pending: [],
    fromBalance,
    debt
  };
}

/**
 * Desconta da dívida do saque um valor que iria para o fundador (R-NIV-12, D-21, D-184). Chamar ANTES de receive.
 * @param {object} bank @param {number} amount @param {{reason?:string}} [opts] @param {object} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], applied:number, remaining:number}}
 */
export function applyToOverdraft(bank, amount, opts = {}, ctx) {
  checkNonNegative(amount);
  const { reason = "Lucro" } = opts;
  const applied = Math.min(amount, bank.overdraft);
  const remaining = amount - applied;
  if (applied === 0) return { bank: clone(bank), events: [], pending: [], applied, remaining };
  const next = clone(bank);
  next.overdraft -= applied;
  const left = next.overdraft;
  const tail = left > 0 ? `faltam ${left} po` : "saque quitado";
  const text = `${reason}: ${applied} po quitam o saque além do saldo (${tail}).`;
  next.ledger.push({ rest: next.clock.rest, type: "quitacao-saque", amount: applied, source: "overdraft", text });
  return {
    bank: next,
    events: [{ type: "overdraft-repaid", amount: applied, remainingDebt: left, reason, text }],
    pending: [],
    applied,
    remaining
  };
}

/**
 * Quitação voluntária do saque além do saldo, paga do saldo no cofre ou das fichas (funds.pay).
 * @param {object} bank @param {number} amount @param {object} [ctx]
 * @param {{source?:"vault"|"external", contributors?:{actorId:string, amount:number}[], reason?:string}} [payOpts]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function repayOverdraft(bank, amount, ctx, payOpts = {}) {
  checkPositive(amount);
  if (bank.overdraft <= 0) throw new RuleError("NO_OVERDRAFT", "Não há saque além do saldo a quitar.");
  if (amount > bank.overdraft) {
    throw new RuleError("EXCEEDS_DEBT", `A dívida do saque é de ${bank.overdraft} po; não dá para pagar ${amount} po.`);
  }
  const reason = payOpts.reason ?? "Quitação do saque além do saldo";
  const paid = pay(bank, amount, { ...payOpts, reason, type: "quitacao-saque" }, ctx);
  const next = paid.bank;
  next.overdraft -= amount;
  const left = next.overdraft;
  const text = left > 0 ? `${amount} po quitados do saque além do saldo; faltam ${left} po.` : `Saque além do saldo quitado (${amount} po).`;
  return {
    bank: next,
    events: [...paid.events, { type: "overdraft-repaid", amount, remainingDebt: left, reason, text }],
    pending: []
  };
}
