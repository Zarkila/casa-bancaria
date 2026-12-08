/**
 * Dinheiro do banco: capacidade e conteúdo do cofre, saldo do fundador, pagamentos e recebimentos.
 * Fonte: PDF p.1 (Casa de Câmbio: "o fundador e seus aliados podem guardar moedas e gemas no cofre"),
 * p.3 (tamanhos: Arca 2.000 po, Armário 20.000 po, Câmara sem limite); D-15, D-16, D-18.
 *
 * Conteúdo do cofre = saldo do fundador (funds.founder) + itens (funds.items, pelo valor) +
 *   depósitos da cidade (deposits.city) + depósitos de clientes (soma de bank.clients[].amount).
 *   Dinheiro fora do cofre (capital emprestado a negócios) NÃO conta: quem o retira baixa o campo.
 *
 * Ledger: cada movimento de ouro lança { rest, type, amount, source, text, contributors? }.
 *   source "vault" = saldo do fundador no cofre · "external" = fichas (fundador/aliados), fora do cofre.
 *   amount < 0 = saída, > 0 = entrada.
 *
 * API (consultas devolvem números; operações devolvem { bank, events, pending, ... }):
 *   vaultCapacity(bank, ctx) → number (Infinity na câmara)
 *   vaultContents(bank, ctx) → { founder, items, cityDeposits, clients, total }
 *   freeSpace(bank, ctx) → number (≥ 0)
 *   pay(bank, amount, { source="vault", reason, type="pagamento", contributors }, ctx)
 *       vault: debita o saldo do fundador (INSUFFICIENT_FUNDS se faltar);
 *       external: só registra (contributors, se houver, precisam somar o valor).
 *   receive(bank, amount, { reason, type="receita" }, ctx) → { ..., kept, overflow }
 *       credita o saldo do fundador até caber; o excedente vai para a ficha (evento "overflow", D-18).
 *   makeRoom(bank, amount, ctx) → { ..., overflow, shortfall }
 *       D-18: abre espaço para depósitos (cidade/clientes) tirando ouro do fundador para a ficha;
 *       shortfall = espaço que ainda falta (itens não são retirados).
 *   depositToVault(bank, amount, { contributors, reason }, ctx)   ficha(s) → cofre (VAULT_FULL se não couber)
 *   withdrawFromVault(bank, amount, { actorId, reason }, ctx)     cofre → ficha (INSUFFICIENT_FUNDS)
 *   addItem(bank, { id?, name, value }, ctx) → { ..., item }      gema/objeto (VAULT_FULL se não couber)
 *   removeItem(bank, itemId, ctx) → { ..., item }                 NOT_FOUND se não existir
 *
 * Códigos de erro: INVALID_AMOUNT, INVALID_SOURCE, INSUFFICIENT_FUNDS, CONTRIBUTIONS_MISMATCH, VAULT_FULL,
 *   UNKNOWN_VAULT_SIZE, INVALID_ITEM, NOT_FOUND.
 */
import { RuleError, clone } from "./util.mjs";
import { withDefaults, uniqueId } from "./state.mjs";

function checkAmount(amount) {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) {
    throw new RuleError("INVALID_AMOUNT", `Valor inválido: ${amount}. Use um número de po maior ou igual a zero.`);
  }
}

function checkContributors(contributors, amount) {
  if (contributors === undefined) return;
  const total = contributors.reduce((sum, c) => sum + c.amount, 0);
  if (total !== amount) {
    throw new RuleError(
      "CONTRIBUTIONS_MISMATCH",
      `As contribuições somam ${total} po, mas o valor é ${amount} po.`
    );
  }
}

function entry(bank, fields) {
  const line = { rest: bank.clock.rest, ...fields };
  if (line.contributors === undefined) delete line.contributors;
  bank.ledger.push(line);
  return line;
}

/**
 * Capacidade do cofre em po, pelo tamanho (R-COF-08). Câmara = Infinity.
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {number}
 */
export function vaultCapacity(bank, ctx) {
  const size = withDefaults(ctx).catalog.sizes[bank.vault.size];
  if (!size) throw new RuleError("UNKNOWN_VAULT_SIZE", `Tamanho de cofre desconhecido: ${bank.vault.size}.`);
  return size.capacity ?? Infinity;
}

/**
 * Conteúdo do cofre por origem (po).
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{founder:number, items:number, cityDeposits:number, clients:number, total:number}}
 */
export function vaultContents(bank, ctx) {
  const founder = bank.funds.founder;
  const items = bank.funds.items.reduce((sum, it) => sum + it.value, 0);
  const cityDeposits = bank.deposits.city;
  const clients = bank.clients.reduce((sum, cl) => sum + (cl.amount ?? 0), 0);
  return { founder, items, cityDeposits, clients, total: founder + items + cityDeposits + clients };
}

/** Espaço livre no cofre (po, nunca negativo). @param {object} bank @param {object} [ctx] @returns {number} */
export function freeSpace(bank, ctx) {
  return Math.max(0, vaultCapacity(bank, ctx) - vaultContents(bank, ctx).total);
}

/**
 * Paga um custo do banco: do saldo do fundador no cofre ou por fora (fichas).
 * @param {object} bank @param {number} amount
 * @param {{source?:"vault"|"external", reason?:string, type?:string,
 *   contributors?:{actorId:string, amount:number}[]}} [opts]
 * @param {object} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function pay(bank, amount, opts = {}, ctx) {
  checkAmount(amount);
  const { source = "vault", reason = "Pagamento", type = "pagamento", contributors } = opts;
  if (source !== "vault" && source !== "external") {
    throw new RuleError("INVALID_SOURCE", `Origem de pagamento inválida: ${source} (use "vault" ou "external").`);
  }
  const next = clone(bank);
  if (source === "vault") {
    if (next.funds.founder < amount) {
      throw new RuleError(
        "INSUFFICIENT_FUNDS",
        `Saldo do fundador no cofre insuficiente: ${next.funds.founder} po para pagar ${amount} po (${reason}).`
      );
    }
    next.funds.founder -= amount;
  } else {
    checkContributors(contributors, amount);
  }
  const where = source === "vault" ? "do saldo no cofre" : "das fichas do fundador e aliados";
  const text = `${reason}: ${amount} po pagos ${where}.`;
  entry(next, { type, amount: -amount, source, text, contributors: clone(contributors) });
  return { bank: next, events: [{ type: "payment", amount, source, reason, text }], pending: [] };
}

/**
 * Recebe ouro para o fundador: entra no cofre até a capacidade; o resto volta para a ficha (D-18).
 * @param {object} bank @param {number} amount @param {{reason?:string, type?:string}} [opts] @param {object} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], kept:number, overflow:number}}
 */
export function receive(bank, amount, opts = {}, ctx) {
  checkAmount(amount);
  const { reason = "Receita", type = "receita" } = opts;
  const next = clone(bank);
  const kept = Math.min(amount, freeSpace(next, ctx));
  const overflow = amount - kept;
  next.funds.founder += kept;
  const events = [];
  const text = `${reason}: ${kept} po entram no saldo do fundador no cofre.`;
  if (kept > 0) {
    entry(next, { type, amount: kept, source: "vault", text });
    events.push({ type: "receipt", amount: kept, reason, text });
  }
  if (overflow > 0) {
    const warn = `Cofre cheio: ${overflow} po de "${reason}" vão para a ficha do fundador.`;
    entry(next, { type: "overflow", amount: overflow, source: "external", text: warn });
    events.push({ type: "overflow", amount: overflow, reason, text: warn });
  }
  return { bank: next, events, pending: [], kept, overflow };
}

/**
 * Abre espaço no cofre para depósitos (cidade/clientes têm prioridade — D-18): o ouro do fundador
 * que não cabe sai para a ficha dele, com aviso. Itens não são retirados.
 * @param {object} bank @param {number} amount espaço desejado (po) @param {object} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], overflow:number, shortfall:number}}
 */
export function makeRoom(bank, amount, ctx) {
  checkAmount(amount);
  const next = clone(bank);
  const missing = Math.max(0, amount - freeSpace(next, ctx));
  const overflow = Math.min(missing, next.funds.founder);
  const shortfall = missing - overflow;
  const events = [];
  if (overflow > 0) {
    next.funds.founder -= overflow;
    const text = `Cofre cheio: ${overflow} po do fundador saem do cofre e vão para a ficha dele, para dar lugar aos depósitos.`;
    entry(next, { type: "overflow", amount: -overflow, source: "vault", text });
    events.push({ type: "overflow", amount: overflow, reason: "depósitos", text });
  }
  return { bank: next, events, pending: [], overflow, shortfall };
}

/**
 * Transfere ouro das fichas (fundador e aliados) para o saldo do fundador no cofre (D-15).
 * @param {object} bank @param {number} amount
 * @param {{contributors?:{actorId:string, amount:number}[], reason?:string}} [opts] @param {object} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function depositToVault(bank, amount, opts = {}, ctx) {
  checkAmount(amount);
  const { contributors, reason = "Depósito do fundador" } = opts;
  checkContributors(contributors, amount);
  const space = freeSpace(bank, ctx);
  if (amount > space) {
    throw new RuleError("VAULT_FULL", `O cofre só tem espaço para mais ${space} po; não cabem ${amount} po.`);
  }
  const next = clone(bank);
  next.funds.founder += amount;
  const text = `${reason}: ${amount} po guardados no cofre.`;
  entry(next, { type: "deposito-fundador", amount, source: "external", text, contributors: clone(contributors) });
  return { bank: next, events: [{ type: "vault-deposit", amount, text }], pending: [] };
}

/**
 * Retira ouro do saldo do fundador no cofre para a ficha (D-15).
 * @param {object} bank @param {number} amount @param {{actorId?:string, reason?:string}} [opts] @param {object} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function withdrawFromVault(bank, amount, opts = {}, ctx) {
  checkAmount(amount);
  const { actorId = bank.founderActorId, reason = "Saque do fundador" } = opts;
  if (bank.funds.founder < amount) {
    throw new RuleError(
      "INSUFFICIENT_FUNDS",
      `Saldo do fundador no cofre insuficiente: ${bank.funds.founder} po para sacar ${amount} po.`
    );
  }
  const next = clone(bank);
  next.funds.founder -= amount;
  const text = `${reason}: ${amount} po saem do cofre para a ficha.`;
  entry(next, { type: "saque-fundador", amount: -amount, source: "vault", text, actorId });
  return { bank: next, events: [{ type: "vault-withdraw", amount, actorId, text }], pending: [] };
}

/**
 * Guarda uma gema ou objeto de valor no cofre (D-16). Valor 0 é permitido (ex.: relíquia sob custódia).
 * @param {object} bank @param {{id?:string, name:string, value:number}} item @param {object} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], item:object}}
 */
export function addItem(bank, item, ctx) {
  if (!item || typeof item.name !== "string" || item.name.trim() === "") {
    throw new RuleError("INVALID_ITEM", "O item precisa de um nome.");
  }
  checkAmount(item.value);
  const space = freeSpace(bank, ctx);
  if (item.value > space) {
    throw new RuleError("VAULT_FULL", `O cofre só tem espaço para mais ${space} po; "${item.name}" vale ${item.value} po.`);
  }
  const next = clone(bank);
  const id = item.id ?? uniqueId(next.funds.items.map((it) => it.id), "item");
  const stored = { ...clone(item), id };
  next.funds.items.push(stored);
  const text = `${stored.name} (${stored.value} po) guardado no cofre.`;
  return { bank: next, events: [{ type: "item-added", item: stored, text }], pending: [], item: stored };
}

/**
 * Retira um item do cofre.
 * @param {object} bank @param {string} itemId @param {object} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], item:object}}
 */
export function removeItem(bank, itemId, ctx) {
  const index = bank.funds.items.findIndex((it) => it.id === itemId);
  if (index < 0) throw new RuleError("NOT_FOUND", `Item não encontrado no cofre: ${itemId}.`);
  const next = clone(bank);
  const [item] = next.funds.items.splice(index, 1);
  const text = `${item.name} (${item.value} po) retirado do cofre.`;
  return { bank: next, events: [{ type: "item-removed", item, text }], pending: [], item };
}
