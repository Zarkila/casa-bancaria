/**
 * Depósitos da cidade: chegada, capacidade, renda, capital dos depósitos, perdas/dívida e pânico.
 * Fonte: PDF p.4 ("Depósitos": Quando chegam, Renda, Capital dos depósitos, Perdas), p.2 (vaga de
 * Tesoureiro; Vampiro/Dao/Naga/Anjo/Modron), p.3 (renda até 8%), p.7 (Corrida ao balcão grave); D-20, D-46,
 * D-111, D-116, D-132, D-160..D-168, D-304 (D-18/D-125 substituídas: o ouro do fundador não ocupa espaço),
 * D-310, D-313, D-314.
 *
 * Modelo de dados (tudo dentro de bank.deposits; leitura tolerante com `?? 0` / `?? {}` / `?? null`):
 *   deposits.city ......... moedas dos depositantes da cidade que estão NO COFRE agora.
 *   deposits.debt ......... total devido aos depositantes (cidade + clientes): ouro roubado/perdido
 *                           ainda não reposto pelo fundador nem recuperado (R-DEP-13).
 *   deposits.clientDebt ... { [clientEntryId]: po } parte da dívida que é de cada cliente especial
 *                           (a parte da cidade = debt − soma de clientDebt) — D-163.
 *   deposits.normalAtRest . descanso do "próximo pagamento" depois de quitar a dívida; até ele os
 *                           depósitos ainda não servem de capital (R-DEP-15, D-164). null = normal.
 *   deposits.cityManual ... soma dos ajustes manuais do Mestre nos depósitos da cidade (B4, manual.mjs — D-393):
 *                           desloca o alvo da tabela, para a chegada automática não desfazer o ajuste.
 *   deposits.incomeCap .... teto acima do padrão, escolhido pelo Mestre para esse banco (opcional).
 * Capital emprestado a negócios: cada entrada de bank.businesses (negócios EM ANDAMENTO) pode ter
 *   capitalSources: { founder, city, clients: { [clientEntryId]: po } }. O dinheiro dos depositantes
 *   usado como capital sai do cofre (deposits.city / clients[i].amount diminuem) até o fim do negócio.
 * O que falta chegar dos depósitos da cidade NÃO é guardado: é calculado (D-160):
 *   em circulação = no cofre + emprestado a negócios + dívida da cidade; pendente = alvo + ajustes manuais −
 *   circulação (D-393).
 *
 * API (consultas devolvem valores; operações devolvem { bank, events, pending, ... }):
 *   cityDepositTarget(level, ctx) → po da tabela do nível (0 no nível 0)
 *   cityDepositStatus(bank, ctx) → { target, manual, inVault, lent, debt, circulating, waiting }
 *   syncCityDeposits(bank, ctx) → { ..., added, waiting }   chama após "level-completed" e troca de cofre
 *   depositDebt(bank) → { total, city, clients }
 *   nextPaymentRest(bank, ctx) → descanso do próximo pagamento de renda (null antes da abertura)
 *   depositBlockers(bank, ctx) → { income: [{code,text}], capital: [{code,text}] }
 *   depositIncome(bank, ctx) → po (0 se bloqueado)
 *   collectDepositIncome(bank, ctx) → { ..., amount, overflow }   seguro chamar a cada descanso
 *   startPanic(bank, ctx, { rests }?) → { ..., untilRest }         Corrida ao balcão grave (F09; Vampiro: 28)
 *   capitalPoolLimit({ inVault, lent, own, fraction }) → po disponível de um "pool" (cidade ou cliente)
 *   clientCapitalFraction(entry, ctx) → 0 | 0,5 | 1 (notCapital / padrão / fullyCapital)
 *   capitalLent(bank, { excludeBusinessId }) → { city, clients, own: { city, clients } }
 *   depositCapitalAvailable(bank, ctx, { excludeBusinessId }) → { city, clients, total, blocked }
 *   takeDepositCapital(bank, { city, clients }, ctx) → { ..., capitalSources }
 *   returnDepositCapital(bank, capitalSources, { lossFraction }, ctx) → { ..., returned, lost }
 *   recordDepositorLoss(bank, amount, { pool, clientEntryId, reason, fromVault }, ctx)
 *   repayDepositDebt(bank, amount, ctx, payOpts, { pool, clientEntryId })
 *   recoverDeposits(bank, amount, ctx, { pool, clientEntryId })
 *
 * Tipos de efeito: PANIC_EFFECT = "deposits-no-income". Chave de recarga: INCOME_COOLDOWN = "deposit-income".
 * Códigos de erro: INVALID_AMOUNT, INVALID_POOL, NOT_FOUND, DEPOSITS_BLOCKED, CAPITAL_LIMIT,
 *   INSUFFICIENT_DEPOSITS, EXCEEDS_DEBT (+ os de pay()).
 */
import { RuleError, clone, roundPo } from "./util.mjs";
import { withDefaults } from "./state.mjs";
import { makeRoom, freeSpace, receive, pay } from "./funds.mjs";
import { incomeRate, depositsUsableAsCapital } from "./staff.mjs";
import { isOpen, isCycleBoundary, activeEffects, addEffect } from "./clock.mjs";
import { applyToOverdraft } from "./perks.mjs";

/** Tipo do efeito "os depósitos não rendem" (Pânico — Corrida ao balcão grave). */
export const PANIC_EFFECT = "deposits-no-income";
/** Chave em bank.cooldowns com o descanso da última renda paga (evita pagar duas vezes no mesmo descanso). */
export const INCOME_COOLDOWN = "deposit-income";

/** Define o teto da taxa de renda da cidade. `cap` é uma fração (0,08 = 8%, o padrão do livro). */
export function setDepositIncomeCap(bank, cap, ctx) {
  const minimum = withDefaults(ctx).catalog.deposits.maxIncomeRate;
  if (!Number.isFinite(cap) || cap < minimum) {
    throw new RuleError("INVALID_INCOME_CAP", `Informe um teto de pelo menos ${minimum * 100}%.`);
  }
  const next = clone(bank);
  if (cap === minimum) delete next.deposits.incomeCap;
  else next.deposits.incomeCap = cap;
  return { bank: next, events: [], pending: [] };
}

function checkPositive(amount) {
  checkAmount(amount);
  if (amount === 0) throw new RuleError("INVALID_AMOUNT", "Informe um valor maior que zero.");
}

function checkAmount(amount) {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) {
    throw new RuleError("INVALID_AMOUNT", `Valor inválido: ${amount}. Use um número de po maior ou igual a zero.`);
  }
}

const sum = (values) => values.reduce((a, b) => a + b, 0);

function findClient(bank, id) {
  return bank.clients.find((cl) => cl.id === id);
}

function checkPool(bank, pool, clientEntryId) {
  if (pool !== "city" && pool !== "client") {
    throw new RuleError("INVALID_POOL", `Origem de depósito inválida: ${pool} (use "city" ou "client").`);
  }
  if (pool === "client" && clientEntryId === undefined) {
    throw new RuleError("INVALID_POOL", "Informe o cliente (clientEntryId) do depósito.");
  }
}

/**
 * Depósitos da cidade da tabela para o nível (R-DEP-03). Nível 0 (montagem) = 0.
 * @param {number} level @param {{catalog?:object}} [ctx] @returns {number}
 */
export function cityDepositTarget(level, ctx) {
  return withDefaults(ctx).catalog.levels[level]?.cityDeposits ?? 0;
}

/**
 * Dívida com os depositantes, separada por origem (D-163).
 * @param {object} bank @returns {{total:number, city:number, clients:Record<string,number>}}
 */
export function depositDebt(bank) {
  const clients = { ...(bank.deposits.clientDebt ?? {}) };
  const total = bank.deposits.debt;
  return { total, city: Math.max(0, total - sum(Object.values(clients))), clients };
}

/**
 * Capital dos depositantes emprestado aos negócios em andamento (fora do cofre).
 * `own` = parte do negócio `excludeBusinessId` (não somada em city/clients).
 * @param {object} bank @param {{excludeBusinessId?:string}} [opts]
 * @returns {{city:number, clients:Record<string,number>, own:{city:number, clients:Record<string,number>}}}
 */
export function capitalLent(bank, { excludeBusinessId } = {}) {
  const out = { city: 0, clients: {}, own: { city: 0, clients: {} } };
  for (const biz of bank.businesses) {
    const src = biz.capitalSources ?? {};
    const target = excludeBusinessId !== undefined && biz.id === excludeBusinessId ? out.own : out;
    target.city += src.city ?? 0;
    for (const [id, amount] of Object.entries(src.clients ?? {})) {
      target.clients[id] = (target.clients[id] ?? 0) + amount;
    }
  }
  return out;
}

/**
 * Situação dos depósitos da cidade (D-160): alvo da tabela, ajustes manuais do Mestre (D-393), no cofre,
 * emprestado como capital, dívida da cidade e quanto ainda espera um cofre maior (`waiting`).
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{target:number, manual:number, inVault:number, lent:number, debt:number, circulating:number,
 *   waiting:number}}
 */
export function cityDepositStatus(bank, ctx) {
  const target = cityDepositTarget(bank.level, ctx);
  const manual = bank.deposits.cityManual ?? 0;
  const inVault = bank.deposits.city;
  const lent = capitalLent(bank).city;
  const debt = depositDebt(bank).city;
  const circulating = inVault + lent + debt;
  return { target, manual, inVault, lent, debt, circulating, waiting: Math.max(0, target + manual - circulating) };
}

/**
 * Põe dinheiro dos depositantes de volta no cofre (só depósitos ocupam a capacidade — D-310).
 * Cidade: o que não couber fica "esperando" um cofre maior (calculado, D-160).
 * Cliente: entra todo; se não couber, aviso + pendência "vault-overfull" (D-166).
 */
function putBack(bank, pool, clientEntryId, amount, ctx, events, pending) {
  if (amount <= 0) return bank;
  const room = makeRoom(bank, amount, ctx);
  const next = room.bank;
  events.push(...room.events);
  const fit = Math.min(amount, freeSpace(next, ctx));
  if (pool === "city") {
    next.deposits.city += fit;
    if (fit < amount) {
      events.push({
        type: "city-deposits-waiting",
        amount: amount - fit,
        text: `Cofre cheio: ${amount - fit} po dos depósitos da cidade ficam fora e entram quando houver um cofre maior.`
      });
    }
    return next;
  }
  const entry = findClient(next, clientEntryId);
  if (!entry) {
    events.push({
      type: "client-deposit-returned-to-owner",
      clientEntryId,
      amount,
      text: `O cliente ${clientEntryId} não está mais no banco: ${amount} po são devolvidos ao dono.`
    });
    return next;
  }
  entry.amount = (entry.amount ?? 0) + amount;
  if (fit < amount) {
    const text = `O depósito do cliente ${entry.name ?? clientEntryId} excede o cofre em ${amount - fit} po.`;
    events.push({ type: "vault-overfull", amount: amount - fit, clientEntryId, text });
    pending.push({
      id: `vault-overfull-${clientEntryId}`,
      kind: "vault-overfull",
      prompt: `${text} Troque por um cofre maior ou retire itens do cofre.`,
      options: [{ id: "ok", label: "Entendido" }],
      context: { clientEntryId, amount: amount - fit }
    });
  }
  return next;
}

/**
 * Depósitos da cidade chegam sozinhos (R-DEP-01): ao abrir (nível 1) e a cada ampliação o total sobe
 * para o valor da tabela do nível, sem somar (R-DEP-04, R-DEP-05). Ouro do fundador cede lugar
 * (v1.1: o ouro do fundador não ocupa a capacidade e não sai do cofre — D-304); o excedente que não cabe espera um cofre maior — chame de novo após trocar o cofre
 * (R-DEP-06). Não muda nada se já está tudo em circulação. Sem custo, teste ou ação do fundador.
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], added:number, waiting:number}}
 */
export function syncCityDeposits(bank, ctx) {
  const c = withDefaults(ctx);
  const status = cityDepositStatus(bank, c);
  if (status.waiting === 0) return { bank: clone(bank), events: [], pending: [], added: 0, waiting: 0 };
  const events = [];
  const before = bank.deposits.city;
  const next = putBack(clone(bank), "city", undefined, status.waiting, c, events, []);
  const added = next.deposits.city - before;
  const waiting = status.waiting - added;
  if (added > 0) {
    events.unshift({
      type: "city-deposits-arrived",
      amount: added,
      total: next.deposits.city,
      target: status.target,
      text: `Depósitos da cidade: ${added} po chegam ao cofre (no cofre: ${next.deposits.city} po; tabela do nível: ${status.target} po).`
    });
  }
  return { bank: next, events, pending: [], added, waiting };
}

/**
 * Descanso do próximo pagamento de renda (ciclo de 7 a partir da abertura — D-20). Se o descanso atual
 * fecha um ciclo e a renda dele ainda não foi paga, é o atual. null antes da abertura.
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {number|null}
 */
export function nextPaymentRest(bank, ctx) {
  if (!isOpen(bank)) return null;
  const period = withDefaults(ctx).catalog.deposits.incomeCycleRests;
  const opened = bank.clock.openedAtRest;
  const elapsed = bank.clock.rest - opened;
  let k = Math.max(1, Math.ceil(elapsed / period));
  if (elapsed === k * period && bank.cooldowns[INCOME_COOLDOWN] === bank.clock.rest) k++;
  return opened + k * period;
}

/**
 * Motivos que impedem renda e uso como capital dos depósitos (R-VAG-07, R-DEP-14, R-DEP-15, pânico).
 * Códigos: NOT_OPEN, DEBT, PANIC, NO_TREASURER (renda); DEBT, AFTER_DEBT, NO_TREASURER (capital).
 * A dívida (de qualquer depositante) bloqueia todos os depósitos (D-161).
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{income:{code:string,text:string}[], capital:{code:string,text:string}[]}}
 */
export function depositBlockers(bank, ctx) {
  const c = withDefaults(ctx);
  const income = [];
  const capital = [];
  const debt = depositDebt(bank).total;
  if (!isOpen(bank)) income.push({ code: "NOT_OPEN", text: "O banco ainda não abriu." });
  if (debt > 0) {
    const d = { code: "DEBT", text: `O banco deve ${debt} po aos depositantes.` };
    income.push(d);
    capital.push(d);
  }
  const normalAt = bank.deposits.normalAtRest ?? null;
  if (debt === 0 && normalAt !== null && bank.clock.rest < normalAt) {
    capital.push({
      code: "AFTER_DEBT",
      text: `Dívida quitada: os depósitos voltam a servir de capital no próximo pagamento (descanso ${normalAt}).`
    });
  }
  const panic = activeEffects(bank, PANIC_EFFECT);
  if (panic.length > 0) {
    const until = panic.some((e) => e.untilRest === null) ? null : Math.max(...panic.map((e) => e.untilRest));
    const when = until === null ? "até o mestre encerrar o efeito" : `até o descanso ${until}`;
    income.push({ code: "PANIC", text: `Pânico: os depósitos não rendem ${when}.` });
  }
  if (!depositsUsableAsCapital(bank, c)) {
    const v = { code: "NO_TREASURER", text: "Vaga de tesoureiro aberta: os depósitos não rendem nem servem de capital." };
    income.push(v);
    capital.push(v);
  }
  return { income, capital };
}

/**
 * Renda dos depósitos da cidade guardados no cofre: roundPo(depósitos × taxa) (R-DEP-07, R-FUN-08,
 * R-DEP-17, R-DEP-18). Taxa = staff.incomeRate: tesoureiro (5/6/7%; extraordinário 5% + bônus, Modron 7%)
 * + aumentos de outras funções (Vampiro +2%), até o teto (8% por padrão; R-EXT-75). Só a parte da cidade
 * (os clientes ganham até 3 pontos acima de 5% sobre o depósito deles — clients.mjs, R-CLI-39).
 * 0 se houver bloqueio.
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {number}
 */
export function depositIncome(bank, ctx) {
  const c = withDefaults(ctx);
  if (depositBlockers(bank, c).income.length > 0) return 0;
  return roundPo(bank.deposits.city * incomeRate(bank, c));
}

/**
 * Paga a renda dos depósitos da cidade ao fundador no fim de cada ciclo de 7 descansos desde a abertura
 * (R-DEP-07, D-20). Seguro chamar a cada descanso: fora do ciclo, ou se já pagou neste descanso, não faz
 * nada. A renda é do fundador (R-DEP-08): entra no saldo dele com receive() (sem limite de capacidade — D-304).
 * Com bloqueio: evento "deposit-income-blocked" e nada é pago (sem pagamento retroativo — D-164).
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], amount:number, overflow:number}}
 */
export function collectDepositIncome(bank, ctx) {
  const c = withDefaults(ctx);
  const rest = bank.clock.rest;
  if (!isCycleBoundary(bank, c.catalog.deposits.incomeCycleRests) || bank.cooldowns[INCOME_COOLDOWN] === rest) {
    return { bank: clone(bank), events: [], pending: [], amount: 0, overflow: 0 };
  }
  const blockers = depositBlockers(bank, c).income;
  const amount = depositIncome(bank, c);
  let next = clone(bank);
  next.cooldowns[INCOME_COOLDOWN] = rest;
  const normalAt = next.deposits.normalAtRest ?? null;
  if (normalAt !== null && rest >= normalAt) next.deposits.normalAtRest = null;
  if (blockers.length > 0) {
    const text = `Os depósitos da cidade não rendem neste ciclo: ${blockers.map((b) => b.text).join(" ")}`;
    return {
      bank: next,
      events: [{ type: "deposit-income-blocked", reasons: blockers.map((b) => b.code), text }],
      pending: [],
      amount: 0,
      overflow: 0
    };
  }
  // D-184: a renda quita primeiro o saque além do saldo do Grande Banco.
  const o = applyToOverdraft(next, amount, { reason: "Renda dos depósitos da cidade" }, c);
  if (o.remaining <= 0) return { bank: o.bank, events: o.events, pending: [], amount, overflow: 0 };
  const r = receive(o.bank, o.remaining, { reason: "Renda dos depósitos da cidade", type: "renda-depositos" }, c);
  return { bank: r.bank, events: [...o.events, ...r.events], pending: [], amount, overflow: r.overflow };
}

/**
 * Pânico (Corrida ao balcão grave): os depósitos não rendem pelos próximos 14 descansos longos
 * (efeito PANIC_EFFECT até rest + 14, inclusivo — D-121). Um novo pânico estende o prazo (D-165).
 * `rests` muda a duração (Vampiro banqueiro: 28 — R-EXT-11, D-348); padrão = a do catálogo.
 * @param {object} bank @param {{catalog?:object}} [ctx] @param {{rests?:number}} [opts]
 * @returns {{bank:object, events:object[], pending:object[], untilRest:number}}
 */
export function startPanic(bank, ctx, opts = {}) {
  const c = withDefaults(ctx);
  const rests = opts.rests ?? c.catalog.deposits.panicNoIncomeRests;
  if (!Number.isInteger(rests) || rests < 1) {
    throw new RuleError("INVALID_AMOUNT", `Duração do pânico inválida: ${rests} (descansos longos, 1 ou mais).`);
  }
  const untilRest = bank.clock.rest + rests;
  const current = activeEffects(bank, PANIC_EFFECT)[0];
  let next;
  if (current) {
    next = clone(bank);
    const effect = next.effects.find((e) => e.id === current.id);
    if (effect.untilRest !== null) effect.untilRest = Math.max(effect.untilRest, untilRest);
  } else {
    next = addEffect(bank, { kind: PANIC_EFFECT, untilRest, data: { name: "Pânico: depósitos sem renda" } });
  }
  const text = `Pânico na cidade: os depósitos não rendem até o descanso ${untilRest}.`;
  return { bank: next, events: [{ type: "panic-started", untilRest, text }], pending: [], untilRest };
}

/**
 * Limite genérico de capital de um "pool" de depósitos (cidade ou um cliente) — R-DEP-10, D-162:
 * até `fraction` do total do pool (no cofre + emprestado), somando todos os negócios em andamento.
 * `lent` = emprestado a outros negócios; `own` = já emprestado ao negócio que está sendo recalculado.
 * @param {{inVault:number, lent?:number, own?:number, fraction:number}} pool @returns {number}
 */
export function capitalPoolLimit({ inVault, lent = 0, own = 0, fraction }) {
  const max = roundPo((inVault + lent + own) * fraction);
  return Math.max(0, Math.min(max - lent, inVault + own));
}

/**
 * Fração de um cliente especial que pode virar capital: notCapital → 0 (Dote, Hoard do dragão),
 * fullyCapital → 1 (Herança a prazo), senão a metade (R-CLI-07). Usa entry.effects ou o catálogo.
 * @param {{clientId?:string, effects?:object}} entry @param {{catalog?:object}} [ctx] @returns {number}
 */
export function clientCapitalFraction(entry, ctx) {
  const c = withDefaults(ctx);
  const effects = entry.effects ?? c.catalog.clients[entry.clientId]?.effects ?? {};
  if (effects.notCapital) return 0;
  if (effects.fullyCapital) return 1;
  return c.catalog.deposits.capitalMaxFraction;
}

/**
 * Quanto dos depósitos ainda pode virar capital (R-DEP-10, R-VAG-07, R-DEP-14, R-DEP-15). Cidade: metade
 * de (no cofre + emprestado); clientes: a fração de cada um. Bloqueado → tudo 0 e `blocked` com os motivos.
 * @param {object} bank @param {{catalog?:object}} [ctx] @param {{excludeBusinessId?:string}} [opts]
 * @returns {{city:number, clients:Record<string,number>, total:number, blocked:{code:string,text:string}[]}}
 */
export function depositCapitalAvailable(bank, ctx, { excludeBusinessId } = {}) {
  const c = withDefaults(ctx);
  const blocked = depositBlockers(bank, c).capital;
  const lent = capitalLent(bank, { excludeBusinessId });
  const ok = blocked.length === 0;
  const city = ok
    ? capitalPoolLimit({
        inVault: bank.deposits.city,
        lent: lent.city,
        own: lent.own.city,
        fraction: c.catalog.deposits.capitalMaxFraction
      })
    : 0;
  const clients = {};
  for (const entry of bank.clients) {
    clients[entry.id] = ok
      ? capitalPoolLimit({
          inVault: entry.amount ?? 0,
          lent: lent.clients[entry.id] ?? 0,
          own: lent.own.clients[entry.id] ?? 0,
          fraction: clientCapitalFraction(entry, c)
        })
      : 0;
  }
  return { city, clients, total: city + sum(Object.values(clients)), blocked };
}

/**
 * Tira dos depósitos o capital de um negócio (R-DEP-10, R-DEP-11): o valor sai do cofre (deixa de render
 * e de ser exposto a assaltos). Quem chama grava o `capitalSources` devolvido na entrada do negócio (F08).
 * @param {object} bank @param {{city?:number, clients?:Record<string,number>}} request
 * @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], capitalSources:{city:number, clients:Record<string,number>}}}
 */
export function takeDepositCapital(bank, request, ctx) {
  const c = withDefaults(ctx);
  const city = request?.city ?? 0;
  const clientReq = request?.clients ?? {};
  checkAmount(city);
  for (const [id, amount] of Object.entries(clientReq)) {
    checkAmount(amount);
    if (!findClient(bank, id)) throw new RuleError("NOT_FOUND", `Cliente não encontrado: ${id}.`);
  }
  const total = city + sum(Object.values(clientReq));
  const avail = depositCapitalAvailable(bank, c);
  if (total > 0 && avail.blocked.length > 0) {
    throw new RuleError(
      "DEPOSITS_BLOCKED",
      `Os depósitos não podem ser usados como capital agora: ${avail.blocked.map((b) => b.text).join(" ")}`
    );
  }
  if (city > avail.city) {
    throw new RuleError(
      "CAPITAL_LIMIT",
      `Só ${avail.city} po dos depósitos da cidade podem virar capital (até a metade, somando os negócios em andamento).`
    );
  }
  for (const [id, amount] of Object.entries(clientReq)) {
    if (amount > avail.clients[id]) {
      throw new RuleError("CAPITAL_LIMIT", `Só ${avail.clients[id]} po do cliente ${id} podem virar capital.`);
    }
  }
  const next = clone(bank);
  next.deposits.city -= city;
  const clients = {};
  for (const [id, amount] of Object.entries(clientReq)) {
    if (amount === 0) continue;
    findClient(next, id).amount -= amount;
    clients[id] = amount;
  }
  const events = [];
  if (total > 0) {
    events.push({
      type: "deposit-capital-taken",
      city,
      clients: clone(clients),
      text: `${total} po dos depositantes saem do cofre como capital de negócio (não rendem nem podem ser roubados até o fim).`
    });
  }
  return { bank: next, events, pending: [], capitalSources: { city, clients } };
}

function addDebt(bank, pool, clientEntryId, amount) {
  bank.deposits.debt += amount;
  bank.deposits.normalAtRest = null;
  if (pool === "client") {
    const debts = { ...(bank.deposits.clientDebt ?? {}) };
    debts[clientEntryId] = (debts[clientEntryId] ?? 0) + amount;
    bank.deposits.clientDebt = debts;
  }
}

/**
 * Devolve ao cofre o capital dos depositantes no fim de um negócio (R-DEP-11). Perdas proporcionais
 * (D-46): de cada origem sai roundPo(valor × lossFraction), que vira dívida com os depositantes (R-DEP-13).
 * @param {object} bank @param {{city?:number, clients?:Record<string,number>}} capitalSources
 * @param {{lossFraction?:number}} [opts] fração 0..1 do capital perdida @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], returned:number, lost:number}}
 */
export function returnDepositCapital(bank, capitalSources, { lossFraction = 0 } = {}, ctx) {
  const c = withDefaults(ctx);
  if (typeof lossFraction !== "number" || !(lossFraction >= 0 && lossFraction <= 1)) {
    throw new RuleError("INVALID_AMOUNT", `Fração de perda inválida: ${lossFraction} (use de 0 a 1).`);
  }
  const parts = [["city", undefined, capitalSources?.city ?? 0]];
  for (const [id, amount] of Object.entries(capitalSources?.clients ?? {})) parts.push(["client", id, amount]);
  for (const [, , amount] of parts) checkAmount(amount);
  let next = clone(bank);
  const events = [];
  const pending = [];
  let returned = 0;
  let lost = 0;
  for (const [pool, id, amount] of parts) {
    const loss = roundPo(amount * lossFraction);
    const back = amount - loss;
    next = putBack(next, pool, id, back, c, events, pending);
    if (loss > 0) addDebt(next, pool, id, loss);
    returned += back;
    lost += loss;
  }
  if (returned + lost > 0) {
    const debtText = lost > 0
      ? ` ${lost} po dos depositantes foram perdidos e viram dívida: sem renda nem capital dos depósitos até repor.`
      : "";
    events.unshift({
      type: "deposit-capital-returned",
      returned,
      lost,
      text: `Fim do negócio: ${returned} po do capital dos depositantes voltam ao cofre.${debtText}`
    });
  }
  return { bank: next, events, pending, returned, lost };
}

/**
 * Registra ouro dos depositantes roubado ou perdido (R-DEP-13): vira dívida que o fundador deve repor ou
 * recuperar. fromVault=true (padrão, ex.: assalto) também tira o valor do cofre; false = já estava fora.
 * @param {object} bank @param {number} amount
 * @param {{pool?:"city"|"client", clientEntryId?:string, reason?:string, fromVault?:boolean}} [opts]
 * @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function recordDepositorLoss(bank, amount, opts = {}, ctx) {
  const { pool = "city", clientEntryId, reason = "Perda", fromVault = true } = opts;
  checkAmount(amount);
  checkPool(bank, pool, clientEntryId);
  const next = clone(bank);
  if (fromVault) {
    const holder = pool === "city" ? next.deposits : findClient(next, clientEntryId);
    const key = pool === "city" ? "city" : "amount";
    if (!holder) throw new RuleError("NOT_FOUND", `Cliente não encontrado: ${clientEntryId}.`);
    const have = holder[key] ?? 0;
    if (have < amount) {
      throw new RuleError("INSUFFICIENT_DEPOSITS", `Só há ${have} po desses depósitos no cofre; não dá para perder ${amount} po.`);
    }
    holder[key] = have - amount;
  }
  if (amount > 0) addDebt(next, pool, clientEntryId, amount);
  const who = pool === "city" ? "da cidade" : `do cliente ${clientEntryId}`;
  const text = `${reason}: ${amount} po dos depositantes ${who} perdidos. O fundador deve repor ou recuperar ` +
    `(dívida: ${next.deposits.debt} po); enquanto isso os depósitos não rendem nem servem de capital.`;
  return { bank: next, events: [{ type: "depositor-loss", amount, pool, clientEntryId, reason, text }], pending: [] };
}

/** Divide `amount` entre as dívidas: a origem pedida, ou cidade primeiro e depois clientes (D-167). */
function allocateDebt(bank, amount, target) {
  const debt = depositDebt(bank);
  let slots;
  if (target.pool !== undefined) {
    checkPool(bank, target.pool, target.clientEntryId);
    const owed = target.pool === "city" ? debt.city : debt.clients[target.clientEntryId] ?? 0;
    slots = [[target.pool, target.clientEntryId, owed]];
  } else {
    slots = [["city", undefined, debt.city], ...Object.entries(debt.clients).map(([id, v]) => ["client", id, v])];
  }
  const owedTotal = sum(slots.map((s) => s[2]));
  if (amount > owedTotal) {
    throw new RuleError("EXCEEDS_DEBT", `A dívida com esses depositantes é de ${owedTotal} po; não dá para repor ${amount} po.`);
  }
  const out = [];
  let left = amount;
  for (const [pool, id, owed] of slots) {
    const part = Math.min(left, owed);
    if (part > 0) out.push([pool, id, part]);
    left -= part;
  }
  return out;
}

function settleDebt(bank, allocations, ctx, events, pending, kind) {
  let next = bank;
  for (const [pool, id, part] of allocations) {
    next.deposits.debt -= part;
    if (pool === "client") {
      const debts = { ...next.deposits.clientDebt };
      debts[id] -= part;
      if (debts[id] === 0) delete debts[id];
      next.deposits.clientDebt = debts;
    }
    next = putBack(next, pool, id, part, ctx, events, pending);
  }
  const total = sum(allocations.map((a) => a[2]));
  events.unshift({
    type: kind,
    amount: total,
    debt: next.deposits.debt,
    text: kind === "deposit-debt-repaid"
      ? `O fundador repõe ${total} po aos depositantes (dívida restante: ${next.deposits.debt} po).`
      : `${total} po dos depositantes recuperados voltam ao cofre (dívida restante: ${next.deposits.debt} po).`
  });
  if (next.deposits.debt === 0) {
    next.deposits.normalAtRest = nextPaymentRest(next, ctx);
    const when = next.deposits.normalAtRest === null ? "" : ` (descanso ${next.deposits.normalAtRest})`;
    events.push({
      type: "deposit-debt-cleared",
      normalAtRest: next.deposits.normalAtRest,
      text: `Dívida com os depositantes quitada: tudo volta ao normal no próximo pagamento${when}.`
    });
  }
  return next;
}

/**
 * O fundador repõe a dívida com os depositantes (R-DEP-13, R-DEP-15): paga com pay() (padrão: saldo dele
 * no cofre) e o valor volta para os depósitos. Quitada a dívida, tudo volta ao normal no próximo pagamento.
 * @param {object} bank @param {number} amount @param {{catalog?:object}} [ctx]
 * @param {{source?:"vault"|"external", contributors?:object[]}} [payOpts]
 * @param {{pool?:"city"|"client", clientEntryId?:string}} [target] padrão: cidade primeiro, depois clientes
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function repayDepositDebt(bank, amount, ctx, payOpts = { source: "vault" }, target = {}) {
  const c = withDefaults(ctx);
  checkPositive(amount);
  const allocations = allocateDebt(bank, amount, target);
  const paid = pay(bank, amount, { ...payOpts, reason: "Reposição aos depositantes", type: "reposicao-depositos" }, c);
  const events = [...paid.events];
  const pending = [];
  const next = settleDebt(paid.bank, allocations, c, events, pending, "deposit-debt-repaid");
  return { bank: next, events, pending };
}

/**
 * Ouro dos depositantes recuperado (ex.: em aventura — R-DEP-13): reduz a dívida e volta para os depósitos.
 * @param {object} bank @param {number} amount @param {{catalog?:object}} [ctx]
 * @param {{pool?:"city"|"client", clientEntryId?:string}} [target] padrão: cidade primeiro, depois clientes
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function recoverDeposits(bank, amount, ctx, target = {}) {
  const c = withDefaults(ctx);
  checkPositive(amount);
  const allocations = allocateDebt(bank, amount, target);
  const events = [];
  const pending = [];
  const next = settleDebt(clone(bank), allocations, c, events, pending, "deposits-recovered");
  return { bank: next, events, pending };
}
