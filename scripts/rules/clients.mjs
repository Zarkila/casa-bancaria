/**
 * Clientes especiais: apresentação, aceite, saída, renda e particularidades.
 * Fonte: `A Casa Bancaria2.pdf` p.5 ("Clientes especiais") e p.5–6 (tabelas dos níveis 1–3), p.2–3 (Anjo,
 * Sentinela, Sabujo), p.8 (Sala de Audiências); D-16, D-31, D-47, D-50, D-116, D-152, D-161..D-168,
 * D-190..D-199, D-304 (D-18/D-49/D-51 substituídas), D-310, D-332, D-333.
 *
 * Entrada em bank.clients (D-190; leitura tolerante: `flags ?? {}`, `returnAtRest ?? null`, `item ?? null`):
 *   { id ............. id da entrada (único no banco; usado em capitalSources.clients e deposits.clientDebt)
 *     clientId ....... id do catálogo (ctx.catalog.clients; personalizados do mestre — D-31)
 *     name, level .... cópia do catálogo no aceite
 *     deposit ........ valor original do depósito (po; 0 = item — D-16)
 *     income ......... renda da tabela (po por ciclo de 7 descansos)
 *     amount ......... po deste cliente que estão NO COFRE agora (o emprestado como capital sai daqui)
 *     item ........... { name } quando o depósito é um item (Relíquia sob custódia), senão null
 *     acceptedAtRest . descanso do aceite
 *     returnAtRest ... descanso em que precisa ser devolvido (Dote: data do casamento, informada pelo mestre)
 *     flags .......... { returnNotified, warningUsed, dockFavorUsedIn: [businessId],
 *                       queuedDockFavorIn?: [businessId], queuedPerks?: [perk] } }
 *
 * API (consultas devolvem valores; operações devolvem { bank, events, pending, ... }):
 *   clientLimitBonus(bank, ctx) → number                    +1 com a Sala de Audiências (R-MOD-28)
 *   maxClients(bank, ctx) → number                          máximo do nível concluído + módulos (0 na montagem)
 *   clientRoom(bank, ctx) → number                          espaço para depósitos (só cidade + clientes ocupam)
 *   clientRefusedBy(bank, clientId, ctx) → [{staffId,name}] extraordinários que recusam o cliente (Anjo)
 *   clientAcceptBlockers(bank, clientId, ctx) → [{code,text}]
 *   presentClient(bank, clientId, ctx) → pendência "client-offer" (aceitar/recusar)
 *   declineClient(bank, clientId, ctx) → só evento
 *   async acceptClient(bank, clientId, ctx, { id?, itemName?, returnAtRest?, enchantmentId? })
 *       → { ..., entry, scared, scareRolls }   (Sentinela/Sabujo: d6 por criatura; com 1 o cliente vai embora)
 *   removeClient(bank, entryId, { reason?, force? }, ctx) → { ..., returned, lentOut }
 *   ownerWithdraw(bank, entryId, ctx)                       Baú do aventureiro: saca tudo sem aviso
 *   setClientReturnDate(bank, entryId, rest|null, ctx)
 *   clientRestCheck(bank, ctx)                              chame a cada descanso: lembrete da devolução
 *   clientIncomeDetails(bank, ctx) → [{ entryId, name, income, base, extra, points }]   (0 se bloqueado)
 *   clientIncome(bank, ctx) → number
 *   collectClientIncome(bank, ctx) → { ..., amount, overflow }     seguro chamar a cada descanso
 *   clientCapitalAvailable(bank, ctx, { excludeBusinessId }) → { clients, total, blocked }
 *   clientLossMultiplier(entry, ctx) → number               (dragão: 2)
 *   recordClientLoss(bank, entryId, amount, { reason?, fromVault? }, ctx)
 *   clientSeverityShifts(bank, ctx) → { corridaGraveToMedia, fiscal, sources }
 *   extraAssaultFaces(bank, ctx) → number                   faces a mais no d6 de assalto aleatório
 *   assaultDcBonus(bank, ctx) → number                      soma na CD dos assaltos
 *   clientPerks(bank, ctx, { businessId }) → [{ entryId, clientId, name, perk, value, available, queued, text }]
 *   fishermenBonusAvailable(bank, businessId, ctx) → { entryId, value } | null
 *   queueClientPerk(bank, entryId, perk, ctx, { businessId }) → reserva para o próximo uso elegível
 *   useClientPerk(bank, entryId, perk, ctx, { businessId }) → { ..., value } aplica e gasta a particularidade
 *   clientReminders(bank, ctx) → [{ entryId, kind, text }]
 *   clientEffects(bank, ctx) → { severityShifts, extraAssaultFaces, assaultDcBonus, perks, reminders }
 *
 * Particularidades (PERKS): "dock-favor" (+2 em um teste por negócio), "guild-advantage" (vantagem 1×/15),
 *   "beggar-warning" (uma única vez: Segurança +3 contra um assalto — D-152), "bards-cancel-corrida"
 *   (anula uma Corrida ao balcão 1×/15). Chave de recarga: CLIENT_INCOME_COOLDOWN = "client-income".
 * Códigos de erro: NOT_FOUND, CLIENT_LIMIT, CLIENT_LEVEL_TOO_HIGH, CLIENT_ALREADY_ACCEPTED, CLIENT_REFUSED, VAULT_FULL,
 *   CLIENT_CAPITAL_LENT, NOT_ELIGIBLE, PERK_UNAVAILABLE, INVALID_AMOUNT, INVALID_REST, INSUFFICIENT_DEPOSITS,
 *   UNKNOWN_PERK (+ os de deposits.mjs e vault.mjs).
 */
import { RuleError, clone, roundPo } from "./util.mjs";
import { withDefaults, uniqueId } from "./state.mjs";
import { freeSpace, receive } from "./funds.mjs";
import { isCycleBoundary, canUse } from "./clock.mjs";
import {
  depositBlockers, capitalLent, depositCapitalAvailable, recordDepositorLoss
} from "./deposits.mjs";
import { grantClientEnchantment, removeClientEnchantment, vaultStats } from "./vault.mjs";
import { applyToOverdraft } from "./perks.mjs";
import { incomeRateInfo, clientScarers, extraordinaryOf } from "./staff.mjs";

/** Chave em bank.cooldowns com o descanso da última renda de clientes paga. */
export const CLIENT_INCOME_COOLDOWN = "client-income";

/** Particularidades com uso controlado (botões). */
export const PERKS = Object.freeze({
  DOCK_FAVOR: "dock-favor",
  GUILD_ADVANTAGE: "guild-advantage",
  BEGGAR_WARNING: "beggar-warning",
  BARDS_CANCEL_CORRIDA: "bards-cancel-corrida"
});

const sum = (values) => values.reduce((a, b) => a + b, 0);

function definitionOf(catalog, clientId) {
  const def = catalog.clients[clientId];
  if (!def) throw new RuleError("NOT_FOUND", `Cliente especial desconhecido: ${clientId}.`);
  return def;
}

function effectsOf(entry, catalog) {
  return entry.effects ?? catalog.clients[entry.clientId]?.effects ?? {};
}

function findEntry(bank, entryId) {
  const entry = bank.clients.find((cl) => cl.id === entryId);
  if (!entry) throw new RuleError("NOT_FOUND", `Cliente não encontrado no banco: ${entryId}.`);
  return entry;
}

function checkAmount(amount) {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) {
    throw new RuleError("INVALID_AMOUNT", `Valor inválido: ${amount}. Use um número de po maior ou igual a zero.`);
  }
}

function checkRest(rest) {
  if (rest !== null && (!Number.isInteger(rest) || rest < 0)) {
    throw new RuleError("INVALID_REST", `Descanso inválido: ${rest}. Use um número inteiro ≥ 0.`);
  }
}

const cooldownKey = (perk, entryId) => `client-${perk}:${entryId}`;

/**
 * Aumento do limite de clientes dado pelos módulos instalados (Sala de Audiências: +1 — R-MOD-28).
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {number}
 */
export function clientLimitBonus(bank, ctx) {
  const { catalog } = withDefaults(ctx);
  return sum(bank.modules.map((id) => catalog.modules[id]?.effect?.maxClientsBonus ?? 0));
}

/**
 * Máximo de clientes especiais (R-CLI-03, R-MOD-28): 1/2/3 pelo nível CONCLUÍDO do banco, mais 1 com a Sala de
 * Audiências; 0 durante a montagem.
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {number}
 */
export function maxClients(bank, ctx) {
  const c = withDefaults(ctx);
  const base = c.catalog.levels[bank.level]?.maxClients ?? 0;
  return base > 0 ? base + clientLimitBonus(bank, c) : 0;
}

/**
 * Espaço no cofre para depósitos de clientes (R-CLI-05; v1.1, D-304/D-310): a capacidade limita só os
 * depósitos da cidade e os clientes especiais — o ouro, as gemas e os objetos do fundador não ocupam espaço.
 * Câmara = Infinity. (= funds.freeSpace.)
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {number} po (≥ 0)
 */
export function clientRoom(bank, ctx) {
  return freeSpace(bank, ctx);
}

/**
 * Extraordinários ativos que recusam este cliente (Anjo contador: Ouro sem nome e Contas de um senhor dos Nove
 * Infernos — R-EXT-66). O preço e as restrições sempre valem (R-EXT-73).
 * @param {object} bank @param {string} clientId @param {{catalog?:object}} [ctx]
 * @returns {{staffId:string, name:string}[]}
 */
export function clientRefusedBy(bank, clientId, ctx) {
  return extraordinaryOf(bank, ctx)
    .filter((e) => (e.effects.refusesClients ?? []).includes(clientId))
    .map((e) => ({ staffId: e.staffId, name: e.name }));
}

/**
 * Motivos que impedem aceitar um cliente (R-CLI-03, R-CLI-04, R-CLI-05, R-EXT-66, D-191). Lista vazia = pode
 * aceitar. Códigos: CLIENT_LIMIT, CLIENT_LEVEL_TOO_HIGH, CLIENT_ALREADY_ACCEPTED, CLIENT_REFUSED, VAULT_FULL.
 * O encantamento grátis do arquimago não depende de vaga no cofre (fica fora do limite — vault.mjs).
 * @param {object} bank @param {string} clientId @param {{catalog?:object}} [ctx]
 * @returns {{code:string, text:string}[]}
 */
export function clientAcceptBlockers(bank, clientId, ctx) {
  const c = withDefaults(ctx);
  const def = definitionOf(c.catalog, clientId);
  const out = [];
  const max = maxClients(bank, c);
  if (bank.clients.length >= max) {
    out.push({ code: "CLIENT_LIMIT", text: `O banco já tem o máximo de clientes especiais (${max}).` });
  }
  if (def.level > bank.level) {
    out.push({
      code: "CLIENT_LEVEL_TOO_HIGH",
      text: `${def.name} é cliente de nível ${def.level}; o banco está no nível ${bank.level}.`
    });
  }
  if (bank.clients.some((cl) => cl.clientId === clientId)) {
    out.push({ code: "CLIENT_ALREADY_ACCEPTED", text: `${def.name} já é cliente do banco.` });
  }
  for (const who of clientRefusedBy(bank, clientId, c)) {
    out.push({ code: "CLIENT_REFUSED", text: `${who.name} recusa clientes de origem duvidosa: ${def.name}.` });
  }
  const room = clientRoom(bank, c);
  if (def.deposit > room) {
    out.push({
      code: "VAULT_FULL",
      text: `O depósito de ${def.name} (${def.deposit} po) não cabe no cofre (cabem ${room} po de depósitos).`
    });
  }
  return out;
}

/**
 * O Mestre apresenta um cliente especial (R-CLI-01): pendência para o fundador aceitar ou recusar.
 * @param {object} bank @param {string} clientId @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function presentClient(bank, clientId, ctx) {
  const c = withDefaults(ctx);
  const def = definitionOf(c.catalog, clientId);
  const blockers = clientAcceptBlockers(bank, clientId, c);
  const text = `O Mestre apresenta um cliente especial: ${def.name} (depósito ${def.depositText}, ` +
    `renda ${def.income} po a cada 7 descansos). ${def.text}`.trim();
  const options = blockers.length === 0
    ? [{ id: "accept", label: "Aceitar" }, { id: "decline", label: "Recusar" }]
    : [{ id: "decline", label: "Recusar" }];
  const why = blockers.length === 0 ? "" : ` Não pode aceitar agora: ${blockers.map((b) => b.text).join(" ")}`;
  return {
    bank: clone(bank),
    events: [{ type: "client-presented", clientId, text }],
    pending: [{
      id: `client-offer-${clientId}`,
      kind: "client-offer",
      prompt: `${text} O fundador aceita?${why}`,
      options,
      context: { clientId, blockers }
    }]
  };
}

/**
 * O fundador recusa o cliente apresentado (R-CLI-01). Nada muda além do evento.
 * @param {object} bank @param {string} clientId @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function declineClient(bank, clientId, ctx) {
  const def = definitionOf(withDefaults(ctx).catalog, clientId);
  return {
    bank: clone(bank),
    events: [{ type: "client-declined", clientId, text: `O fundador recusa ${def.name}.` }],
    pending: []
  };
}

/** Tabela do d6 do susto (meta.table do contrato de rolagem v2). */
function scareTable(faces) {
  const rows = [];
  for (let face = 1; face <= 6; face++) {
    rows.push({ range: [face, face], label: faces.includes(face) ? "O cliente se assusta e vai embora" : "O cliente fica" });
  }
  return { title: "Susto do cliente (d6)", rows };
}

/**
 * O fundador aceita um cliente especial (R-CLI-01..R-CLI-05, R-EXT-62, R-EXT-66, D-190, D-191, D-333).
 * Assíncrona: com Sentinela de olhos múltiplos ou Sabujo espectral ativos, cada um rola um d6 ao receber o
 * cliente; com 1, o cliente se assusta e vai embora (nada entra no cofre; `entry` null, `scared` true).
 * O depósito entra no cofre junto dos depósitos da cidade; precisa caber na capacidade (só depósitos e
 * clientes ocupam — clientRoom), senão VAULT_FULL. Item (Relíquia) = valor 0 (D-16, D-192). Dote:
 * `returnAtRest` (data do casamento) opcional. Arquimago: `enchantmentId` aplica o encantamento grátis; sem
 * ele, pendência "choose-free-enchantment".
 * @param {object} bank @param {string} clientId @param {{catalog?:object, roller?:Function}} [ctx]
 *   roller obrigatório só quando há quem assuste clientes
 * @param {{id?:string, itemName?:string, returnAtRest?:number|null, enchantmentId?:string}} [opts]
 * @returns {Promise<{bank:object, events:object[], pending:object[], entry:object|null, scared:boolean,
 *   scareRolls:{staffId:string, name:string, roll:number, scared:boolean}[]}>}
 */
export async function acceptClient(bank, clientId, ctx, opts = {}) {
  const c = withDefaults(ctx);
  const def = definitionOf(c.catalog, clientId);
  const blockers = clientAcceptBlockers(bank, clientId, c);
  if (blockers.length > 0) throw new RuleError(blockers[0].code, blockers[0].text);
  checkRest(opts.returnAtRest ?? null);
  const scareRolls = [];
  const events = [];
  for (const who of clientScarers(bank, c)) {
    const { total: roll } = await c.roller("1d6", {
      kind: "client-scare",
      label: `${who.name} assusta ${def.name}?`,
      table: scareTable(who.faces),
      context: { clientId, staffId: who.staffId }
    });
    const scared = who.faces.includes(roll);
    scareRolls.push({ staffId: who.staffId, name: who.name, roll, scared });
    events.push({
      type: "client-scare-roll",
      clientId,
      staffId: who.staffId,
      roll,
      scared,
      text: scared
        ? `${who.name} assusta ${def.name} (d6 = ${roll}): o cliente vai embora.`
        : `${who.name} não assusta ${def.name} (d6 = ${roll}).`
    });
    if (scared) {
      events.push({ type: "client-scared", clientId, staffId: who.staffId, text: `${def.name} se assustou e não fica no banco.` });
      return { bank: clone(bank), events, pending: [], entry: null, scared: true, scareRolls };
    }
  }
  const returnAtRest = opts.returnAtRest ?? null;
  const effects = def.effects;
  let next = clone(bank);
  const pending = [];
  const entry = {
    id: opts.id ?? uniqueId(next.clients.map((cl) => cl.id), clientId),
    clientId,
    name: def.name,
    level: def.level,
    deposit: def.deposit,
    income: def.income,
    amount: def.deposit,
    item: effects.itemDeposit ? { name: opts.itemName ?? def.depositText } : null,
    acceptedAtRest: next.clock.rest,
    returnAtRest,
    flags: { returnNotified: false, warningUsed: false, dockFavorUsedIn: [] }
  };
  next.clients.push(entry);
  const what = entry.item ? `o item "${entry.item.name}" fica sob custódia no cofre` : `${def.deposit} po entram no cofre`;
  events.push({
    type: "client-accepted",
    clientId,
    entryId: entry.id,
    amount: def.deposit,
    text: `${def.name} agora é cliente especial: ${what} (renda ${def.income} po a cada 7 descansos).`
  });
  if (effects.returnByDate && returnAtRest === null) {
    events.push({
      type: "client-return-date-missing",
      entryId: entry.id,
      text: `${def.name}: informe a data (descanso) em que o depósito precisa ser devolvido.`
    });
  }
  if (effects.freeEnchantment) {
    if (opts.enchantmentId !== undefined) {
      const g = grantClientEnchantment(next, opts.enchantmentId, { clientId: entry.id }, c);
      next = g.bank;
      events.push(...g.events);
    } else {
      pending.push({
        id: `arquimago-reencantar-${entry.id}`,
        kind: "choose-free-enchantment",
        prompt: `${def.name}: escolha o encantamento de cofre gratuito (vale enquanto for cliente).`,
        options: Object.values(c.catalog.enchantments)
          .filter((e) => !takenEnchantments(next).has(e.id))
          .map((e) => ({ id: e.id, label: e.name })),
        context: { clientId: entry.id }
      });
    }
  }
  return { bank: next, events, pending, entry: clone(entry), scared: false, scareRolls };
}

/**
 * Um cliente sai do banco (saque, devolução do Dote, decisão do Mestre — D-194). O que está no cofre volta ao
 * dono; o encantamento grátis do arquimago some (D-51). Com capital do cliente emprestado a negócios em
 * andamento: CLIENT_CAPITAL_LENT, salvo `force` (o emprestado volta ao dono no fim do negócio — D-166).
 * A dívida com o cliente continua sendo obrigação do fundador.
 * @param {object} bank @param {string} entryId @param {{reason?:string, force?:boolean}} [opts]
 * @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], returned:number, lentOut:number}}
 */
export function removeClient(bank, entryId, opts = {}, ctx) {
  const c = withDefaults(ctx);
  const { reason = "Saída do cliente", force = false } = opts;
  const entry = findEntry(bank, entryId);
  const lentOut = capitalLent(bank).clients[entryId] ?? 0;
  if (lentOut > 0 && !force) {
    throw new RuleError(
      "CLIENT_CAPITAL_LENT",
      `${entry.name} tem ${lentOut} po emprestados a negócios em andamento; espere o fim dos negócios.`
    );
  }
  const r = removeClientEnchantment(bank, entryId, c);
  const next = r.bank;
  next.clients = next.clients.filter((cl) => cl.id !== entryId);
  const returned = entry.amount ?? 0;
  const what = entry.item ? `o item "${entry.item.name}" e ${returned} po voltam` : `${returned} po voltam`;
  const events = [{
    type: "client-removed",
    entryId,
    clientId: entry.clientId,
    returned,
    lentOut,
    reason,
    text: `${reason}: ${entry.name} deixa de ser cliente; ${what} ao dono.`
  }, ...r.events];
  if (lentOut > 0) {
    events.push({
      type: "client-capital-pending",
      entryId,
      amount: lentOut,
      text: `${lentOut} po de ${entry.name} ainda estão em negócios e serão devolvidos ao dono no fim deles.`
    });
  }
  const debt = bank.deposits.clientDebt?.[entryId] ?? 0;
  if (debt > 0) {
    events.push({
      type: "client-debt-remains",
      entryId,
      amount: debt,
      text: `O fundador ainda deve ${debt} po a ${entry.name}; a dívida continua até ser reposta ou recuperada.`
    });
  }
  return { bank: next, events, pending: [], returned, lentOut };
}

/**
 * Baú do aventureiro (R-CLI-24): o dono saca tudo sem aviso — mesmo com capital emprestado (que volta a ele
 * no fim do negócio). NOT_ELIGIBLE para clientes sem essa particularidade.
 * @param {object} bank @param {string} entryId @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], returned:number, lentOut:number}}
 */
export function ownerWithdraw(bank, entryId, ctx) {
  const c = withDefaults(ctx);
  const entry = findEntry(bank, entryId);
  if (!effectsOf(entry, c.catalog).ownerCanWithdraw) {
    throw new RuleError("NOT_ELIGIBLE", `O dono de ${entry.name} não pode sacar sem aviso.`);
  }
  return removeClient(bank, entryId, { reason: "O dono sacou tudo sem aviso", force: true }, c);
}

/**
 * Define (ou limpa, com null) o descanso em que o depósito precisa ser devolvido (Dote — R-CLI-25, D-195).
 * @param {object} bank @param {string} entryId @param {number|null} rest @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function setClientReturnDate(bank, entryId, rest, ctx) {
  checkRest(rest);
  findEntry(bank, entryId);
  const next = clone(bank);
  const entry = findEntry(next, entryId);
  entry.returnAtRest = rest;
  entry.flags = { ...(entry.flags ?? {}), returnNotified: false };
  const text = rest === null
    ? `${entry.name}: data de devolução removida.`
    : `${entry.name}: devolver no descanso ${rest}.`;
  return { bank: next, events: [{ type: "client-return-date-set", entryId, returnAtRest: rest, text }], pending: [] };
}

/**
 * Verificação a cada descanso (R-CLI-25, D-195): quando chega a data de devolução de um cliente (Dote: data do
 * casamento), gera UMA vez o evento e a pendência "client-return-due" (devolver = removeClient).
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function clientRestCheck(bank, ctx) {
  const next = clone(bank);
  const events = [];
  const pending = [];
  for (const entry of next.clients) {
    const flags = entry.flags ?? {};
    const due = entry.returnAtRest ?? null;
    if (due === null || next.clock.rest < due || flags.returnNotified) continue;
    entry.flags = { ...flags, returnNotified: true };
    const text = `Chegou a data de devolver o depósito de ${entry.name} (descanso ${due}).`;
    events.push({ type: "client-return-due", entryId: entry.id, text });
    pending.push({
      id: `client-return-due-${entry.id}`,
      kind: "client-return-due",
      prompt: `${text} Devolver agora?`,
      options: [{ id: "return", label: "Devolver agora" }, { id: "later", label: "Depois" }],
      context: { entryId: entry.id }
    });
  }
  return { bank: next, events, pending };
}

/**
 * Renda de cada cliente no próximo pagamento (R-CLI-06, R-CLI-39, D-193, D-332): valor da tabela + os pontos
 * percentuais que o tesoureiro e os extraordinários somam acima de 5% (staff.incomeRateInfo().bonusPoints,
 * até +3; a D-49 não vale mais): cada ponto vale 1% do depósito do cliente. Tudo proporcional à parte no
 * cofre (amount/deposit, no máximo 1; depósito de item = renda da tabela inteira, sem pontos, pois o depósito
 * vale 0 po). Um único roundPo por cliente. Bloqueios dos demais depósitos (dívida, pânico, vaga de
 * tesoureiro, banco fechado — R-CLI-07) zeram tudo.
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{entryId:string, name:string, income:number, base:number, extra:number, points:number}[]}
 */
export function clientIncomeDetails(bank, ctx) {
  const c = withDefaults(ctx);
  const blocked = depositBlockers(bank, c).income.length > 0;
  const points = blocked ? 0 : incomeRateInfo(bank, c).bonusPoints;
  const perPoint = c.catalog.clientRules.extraIncome.perPoint;
  return bank.clients.map((entry) => {
    if (blocked) return { entryId: entry.id, name: entry.name, income: 0, base: 0, extra: 0, points: 0 };
    const share = entry.deposit > 0 ? Math.min(1, (entry.amount ?? 0) / entry.deposit) : 1;
    const base = roundPo(entry.income * share);
    const income = roundPo((entry.income + points * perPoint * entry.deposit) * share);
    return { entryId: entry.id, name: entry.name, income, base, extra: income - base, points };
  });
}

/**
 * Renda total dos clientes no próximo pagamento (0 se bloqueada). @param {object} bank
 * @param {{catalog?:object}} [ctx] @returns {number}
 */
export function clientIncome(bank, ctx) {
  return sum(clientIncomeDetails(bank, ctx).map((d) => d.income));
}

/**
 * Paga a renda dos clientes ao fundador a cada 7 descansos desde a abertura (R-CLI-06, D-20). Seguro chamar a
 * cada descanso: fora do ciclo, ou se já pagou neste descanso, não faz nada. Com bloqueio: evento
 * "client-income-blocked", sem renda (sem pagamento retroativo — D-164). Primeiro quita o saque além do
 * saldo (applyToOverdraft — D-21, D-184); o resto vai ao saldo do fundador (sem limite de capacidade — D-304).
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], amount:number, overflow:number}}
 */
export function collectClientIncome(bank, ctx) {
  const c = withDefaults(ctx);
  const rest = bank.clock.rest;
  const skip = bank.clients.length === 0 ||
    !isCycleBoundary(bank, c.catalog.clientRules.incomeCycleRests) ||
    bank.cooldowns[CLIENT_INCOME_COOLDOWN] === rest;
  if (skip) return { bank: clone(bank), events: [], pending: [], amount: 0, overflow: 0 };
  const blockers = depositBlockers(bank, c).income;
  const next = clone(bank);
  next.cooldowns[CLIENT_INCOME_COOLDOWN] = rest;
  if (blockers.length > 0) {
    const text = `Os clientes especiais não rendem neste ciclo: ${blockers.map((b) => b.text).join(" ")}`;
    return {
      bank: next,
      events: [{ type: "client-income-blocked", reasons: blockers.map((b) => b.code), text }],
      pending: [],
      amount: 0,
      overflow: 0
    };
  }
  const amount = clientIncome(bank, c);
  const reason = "Renda dos clientes especiais";
  const o = applyToOverdraft(next, amount, { reason }, c);
  const r = receive(o.bank, o.remaining, { reason, type: "renda-clientes" }, c);
  return { bank: r.bank, events: [...o.events, ...r.events], pending: [], amount, overflow: r.overflow };
}

/**
 * Capital dos clientes disponível para negócios (R-CLI-07, R-CLI-25, R-CLI-29, R-CLI-34): metade por padrão,
 * nada do Dote e do Hoard, tudo da Herança; bloqueado com dívida/vaga de tesoureiro (deposits.mjs).
 * @param {object} bank @param {{catalog?:object}} [ctx] @param {{excludeBusinessId?:string}} [opts]
 * @returns {{clients:Record<string,number>, total:number, blocked:{code:string,text:string}[]}}
 */
export function clientCapitalAvailable(bank, ctx, opts = {}) {
  const all = depositCapitalAvailable(bank, ctx, opts);
  return { clients: all.clients, total: sum(Object.values(all.clients)), blocked: all.blocked };
}

/**
 * Multiplicador das perdas deste cliente (Hoard do dragão: 2 — R-CLI-34; padrão 1).
 * @param {{clientId?:string, effects?:object}} entry @param {{catalog?:object}} [ctx] @returns {number}
 */
export function clientLossMultiplier(entry, ctx) {
  return effectsOf(entry, withDefaults(ctx).catalog).lossMultiplier ?? 1;
}

/**
 * Registra ouro de um cliente roubado ou perdido (R-CLI-07, R-CLI-33, R-CLI-34, R-CLI-37; D-197..D-199).
 * fromVault=true (assalto) tira o valor do cofre; false = já estava fora (capital perdido num negócio).
 * - Normal: dívida igual à perda (recordDepositorLoss).
 * - Dragão (lossMultiplier 2): a dívida é o dobro do perdido.
 * - Senhor dos Nove Infernos: não vira dívida em ouro; pendência "client-favor" (favores a critério do Mestre).
 * - Reserva real: aviso + pendência "crown-crime" (perdê-la é crime contra a Coroa).
 * @param {object} bank @param {string} entryId @param {number} amount
 * @param {{reason?:string, fromVault?:boolean}} [opts] @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], debt:number}}
 */
export function recordClientLoss(bank, entryId, amount, opts = {}, ctx) {
  const c = withDefaults(ctx);
  const { reason = "Perda", fromVault = true } = opts;
  checkAmount(amount);
  const entry = findEntry(bank, entryId);
  const effects = effectsOf(entry, c.catalog);
  let next;
  let events;
  const pending = [];
  let debt = 0;
  if (effects.lossesPaidInFavors) {
    const have = entry.amount ?? 0;
    if (fromVault && have < amount) {
      throw new RuleError("INSUFFICIENT_DEPOSITS", `Só há ${have} po de ${entry.name} no cofre; não dá para perder ${amount} po.`);
    }
    next = clone(bank);
    if (fromVault) findEntry(next, entryId).amount = have - amount;
    const text = `${reason}: ${amount} po de ${entry.name} perdidos. A perda não vira dívida em ouro: ` +
      "é cobrada em favores, a critério do Mestre.";
    events = [{ type: "client-loss-favors", entryId, amount, reason, text }];
    if (amount > 0) {
      pending.push({
        id: `client-favor-${entryId}-${bank.clock.rest}`,
        kind: "client-favor",
        prompt: `${text} Combine o favor com o Mestre.`,
        options: [{ id: "ok", label: "Entendido" }],
        context: { entryId, amount }
      });
    }
  } else {
    const r = recordDepositorLoss(bank, amount, { pool: "client", clientEntryId: entryId, reason, fromVault }, c);
    next = r.bank;
    events = r.events;
    debt = amount;
    const mult = effects.lossMultiplier ?? 1;
    if (mult > 1 && amount > 0) {
      const extra = amount * (mult - 1);
      const x = recordDepositorLoss(
        next, extra, { pool: "client", clientEntryId: entryId, reason: `${reason} (cobrança em dobro)`, fromVault: false }, c
      );
      next = x.bank;
      debt += extra;
      events.push({
        type: "client-loss-multiplied",
        entryId,
        amount,
        debt,
        text: `${entry.name} cobra cada moeda perdida em dobro: a perda de ${amount} po vira dívida de ${debt} po.`
      });
    }
  }
  if (effects.crimeIfLost && amount > 0) {
    const text = `${entry.name}: perder ${amount} po da reserva é crime contra a Coroa.`;
    events.push({ type: "crown-crime", entryId, amount, text });
    pending.push({
      id: `crown-crime-${entryId}-${bank.clock.rest}`,
      kind: "crown-crime",
      prompt: `${text} O Mestre decide as consequências.`,
      options: [{ id: "ok", label: "Entendido" }],
      context: { entryId, amount }
    });
  }
  return { bank: next, events, pending, debt };
}

/**
 * Mudanças de gravidade causadas por clientes (para F09): Fundos do templo (Corrida grave vira média —
 * R-CLI-23) e Ouro sem nome (Fiscal um grau mais grave — R-CLI-31).
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{corridaGraveToMedia:boolean, fiscal:number, sources:{entryId:string, kind:string, text:string}[]}}
 */
export function clientSeverityShifts(bank, ctx) {
  const c = withDefaults(ctx);
  const out = { corridaGraveToMedia: false, fiscal: 0, sources: [] };
  for (const entry of bank.clients) {
    const effects = effectsOf(entry, c.catalog);
    if (effects.corridaGraveBecomesMedia) {
      out.corridaGraveToMedia = true;
      out.sources.push({ entryId: entry.id, kind: "corrida", text: `${entry.name}: uma Corrida ao balcão grave se torna média.` });
    }
    if (effects.fiscalSeverityShift) {
      out.fiscal += effects.fiscalSeverityShift;
      out.sources.push({ entryId: entry.id, kind: "fiscal", text: `${entry.name}: complicações com o Fiscal ficam um grau mais graves.` });
    }
  }
  return out;
}

/**
 * Faces a mais no d6 de assalto aleatório (Relíquia sob custódia — R-CLI-30; para F11).
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {number}
 */
export function extraAssaultFaces(bank, ctx) {
  const c = withDefaults(ctx);
  return bank.clients.filter((entry) => effectsOf(entry, c.catalog).extraAssaultFace).length;
}

/**
 * Bônus na CD dos assaltos (Tesouro de um reino exilado: +2 — R-CLI-36; para F11).
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {number}
 */
export function assaultDcBonus(bank, ctx) {
  const c = withDefaults(ctx);
  return sum(bank.clients.map((entry) => effectsOf(entry, c.catalog).assaultDcBonus ?? 0));
}

function perksOfEntry(bank, entry, catalog, businessId) {
  const effects = effectsOf(entry, catalog);
  const flags = entry.flags ?? {};
  const base = { entryId: entry.id, clientId: entry.clientId, name: entry.name };
  const out = [];
  const queued = flags.queuedPerks ?? [];
  if (effects.businessTestBonusOncePerBusiness) {
    const used = flags.dockFavorUsedIn ?? [];
    out.push({
      ...base,
      perk: PERKS.DOCK_FAVOR,
      value: effects.businessTestBonusOncePerBusiness,
      available: businessId !== undefined && !used.includes(businessId),
      queued: (flags.queuedDockFavorIn ?? []).includes(businessId),
      text: `${entry.name}: +${effects.businessTestBonusOncePerBusiness} em um teste, uma vez por negócio.`
    });
  }
  if (effects.advantageOncePer) {
    out.push({
      ...base,
      perk: PERKS.GUILD_ADVANTAGE,
      value: null,
      available: canUse(bank, cooldownKey(PERKS.GUILD_ADVANTAGE, entry.id), effects.advantageOncePer),
      queued: queued.includes(PERKS.GUILD_ADVANTAGE),
      text: `${entry.name}: vantagem em um teste, uma vez a cada ${effects.advantageOncePer} descansos longos.`
    });
  }
  if (effects.warnsAssaultOnce) {
    out.push({
      ...base,
      perk: PERKS.BEGGAR_WARNING,
      value: effects.warnsAssaultOnce.securityBonus,
      available: !flags.warningUsed,
      queued: queued.includes(PERKS.BEGGAR_WARNING),
      text: `${entry.name}: uma única vez, avisa de um assalto (Segurança +${effects.warnsAssaultOnce.securityBonus}).`
    });
  }
  if (effects.cancelCorridaOncePer) {
    out.push({
      ...base,
      perk: PERKS.BARDS_CANCEL_CORRIDA,
      value: null,
      available: canUse(bank, cooldownKey(PERKS.BARDS_CANCEL_CORRIDA, entry.id), effects.cancelCorridaOncePer),
      queued: queued.includes(PERKS.BARDS_CANCEL_CORRIDA),
      text: `${entry.name}: anula uma Corrida ao balcão, uma vez a cada ${effects.cancelCorridaOncePer} descansos longos.`
    });
  }
  return out;
}

/**
 * Particularidades de uso controlado dos clientes, com disponibilidade (R-CLI-26, R-CLI-27, R-CLI-28,
 * R-CLI-32; D-196). "dock-favor" só fica disponível quando `businessId` é informado.
 * @param {object} bank @param {{catalog?:object}} [ctx] @param {{businessId?:string}} [opts]
 * @returns {{entryId:string, clientId:string, name:string, perk:string, value:number|null, available:boolean, queued:boolean, text:string}[]}
 */
export function clientPerks(bank, ctx, { businessId } = {}) {
  const c = withDefaults(ctx);
  return bank.clients.flatMap((entry) => perksOfEntry(bank, entry, c.catalog, businessId));
}

/**
 * Caixa dos pescadores (R-CLI-26): há um favor da doca (+2 em um teste) disponível neste negócio?
 * @param {object} bank @param {string} businessId @param {{catalog?:object}} [ctx]
 * @returns {{entryId:string, value:number}|null}
 */
export function fishermenBonusAvailable(bank, businessId, ctx) {
  const perk = clientPerks(bank, ctx, { businessId }).find((p) => p.perk === PERKS.DOCK_FAVOR && p.available);
  return perk ? { entryId: perk.entryId, value: perk.value } : null;
}

const PERK_TARGETS = {
  [PERKS.GUILD_ADVANTAGE]: "o próximo teste de negócio",
  [PERKS.BEGGAR_WARNING]: "o próximo teste de Segurança contra um assalto",
  [PERKS.BARDS_CANCEL_CORRIDA]: "a próxima Corrida ao balcão"
};

function requireClientPerk(bank, entryId, perk, c, businessId) {
  if (!Object.values(PERKS).includes(perk)) throw new RuleError("UNKNOWN_PERK", `Particularidade desconhecida: ${perk}.`);
  const entry = findEntry(bank, entryId);
  const info = perksOfEntry(bank, entry, c.catalog, businessId).find((p) => p.perk === perk);
  if (!info) throw new RuleError("NOT_ELIGIBLE", `${entry.name} não tem essa particularidade.`);
  if (!info.available) {
    const why = perk === PERKS.DOCK_FAVOR && businessId === undefined ? " (informe o negócio)" : "";
    throw new RuleError("PERK_UNAVAILABLE", `${info.text} Não está disponível agora${why}.`);
  }
  return info;
}

/** Reserva o favor para a próxima ocasião em que se aplica. O uso só é gasto quando ele produz seu efeito. */
export function queueClientPerk(bank, entryId, perk, ctx, { businessId } = {}) {
  const info = requireClientPerk(bank, entryId, perk, withDefaults(ctx), businessId);
  if (info.queued) throw new RuleError("PERK_QUEUED", "Este favor já está preparado.");
  const next = clone(bank);
  const entry = findEntry(next, entryId);
  const flags = entry.flags ??= {};
  let target = PERK_TARGETS[perk];
  if (perk === PERKS.DOCK_FAVOR) {
    const business = next.businesses.find((b) => b.id === businessId);
    if (!business) throw new RuleError("NOT_FOUND", "Negócio em andamento não encontrado.");
    (flags.queuedDockFavorIn ??= []).push(business.id);
    target = `o próximo teste de ${business.name}`;
  } else {
    (flags.queuedPerks ??= []).push(perk);
  }
  return {
    bank: next,
    events: [{ type: "client-perk-queued", entryId, perk, businessId, text: `${entry.name}: favor preparado para ${target}.` }],
    pending: []
  };
}

/**
 * Usa uma particularidade de um cliente (marca o uso). Devolve `value`: +2 do favor da doca, +3 de Segurança
 * do aviso do mendigo (passe a computeSecurity como extraBonus — D-152), null para vantagem/anular Corrida.
 * NOT_ELIGIBLE se o cliente não tem a particularidade; PERK_UNAVAILABLE se já foi usada (na janela/negócio).
 * @param {object} bank @param {string} entryId @param {string} perk um de PERKS
 * @param {{catalog?:object}} [ctx] @param {{businessId?:string}} [opts] businessId obrigatório para "dock-favor"
 * @returns {{bank:object, events:object[], pending:object[], value:number|null}}
 */
export function useClientPerk(bank, entryId, perk, ctx, { businessId } = {}) {
  const info = requireClientPerk(bank, entryId, perk, withDefaults(ctx), businessId);
  const next = clone(bank);
  const entry = findEntry(next, entryId);
  const flags = entry.flags ??= {};
  if (info.queued) {
    if (perk === PERKS.DOCK_FAVOR) flags.queuedDockFavorIn = flags.queuedDockFavorIn.filter((id) => id !== businessId);
    else flags.queuedPerks = flags.queuedPerks.filter((p) => p !== perk);
  }
  let text;
  if (perk === PERKS.DOCK_FAVOR) {
    flags.dockFavorUsedIn = [...(flags.dockFavorUsedIn ?? []), businessId];
    text = `${entry.name}: um favor da doca concede +${info.value} em um teste do negócio.`;
  } else if (perk === PERKS.BEGGAR_WARNING) {
    flags.warningUsed = true;
    text = `${entry.name}: o mendigo avisa do assalto — Segurança +${info.value} contra este assalto (limite +10).`;
  } else {
    next.cooldowns[cooldownKey(perk, entryId)] = next.clock.rest;
    text = perk === PERKS.GUILD_ADVANTAGE
      ? `${entry.name}: a guilda concede vantagem em um teste.`
      : `${entry.name}: as canções anulam uma Corrida ao balcão.`;
  }
  return {
    bank: next,
    events: [{ type: "client-perk-used", entryId, perk, businessId, value: info.value, text }],
    pending: [],
    value: info.value
  };
}

/**
 * Lembretes narrativos dos clientes (D-50): dono perigoso, crime contra a Coroa, cobrança em dobro, perdas em
 * favores, data de devolução (ou falta dela), saque sem aviso, encantamento do arquimago a escolher.
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {{entryId:string, kind:string, text:string}[]}
 */
export function clientReminders(bank, ctx) {
  const c = withDefaults(ctx);
  const granted = new Set(vaultStats(bank, c).enchantments.map((e) => e.clientId));
  const out = [];
  for (const entry of bank.clients) {
    const effects = effectsOf(entry, c.catalog);
    const add = (kind, text) => out.push({ entryId: entry.id, kind, text: `${entry.name}: ${text}` });
    if (effects.ownerCanWithdraw) add("owner-withdraw", "o dono pode sacar tudo sem aviso.");
    if (effects.returnByDate) {
      const due = entry.returnAtRest ?? null;
      add("return-date", due === null
        ? "precisa ser devolvido na data do casamento (data ainda não informada)."
        : due <= bank.clock.rest
          ? `DATA VENCIDA (descanso ${due}): devolva o dote agora.`
          : `precisa ser devolvido no descanso ${due} (data do casamento).`);
    }
    if (effects.notCapital) add("not-capital", "não pode ser usado como capital.");
    if (effects.dangerousOwner) add("dangerous-owner", "o dono é perigoso.");
    if (effects.crimeIfLost) add("crown-crime", "perdê-la é crime contra a Coroa.");
    if ((effects.lossMultiplier ?? 1) > 1) add("loss-multiplier", `cada moeda perdida é cobrada ${effects.lossMultiplier}×.`);
    if (effects.lossesPaidInFavors) add("favors", "qualquer perda é cobrada em favores, a critério do Mestre.");
    if (effects.freeEnchantment && !granted.has(entry.id)) {
      add("choose-enchantment", "escolha o encantamento de cofre gratuito.");
    }
  }
  return out;
}

/**
 * Todos os efeitos ativos dos clientes, agregados (para F08/F09/F11 e a interface).
 * @param {object} bank @param {{catalog?:object}} [ctx] @param {{businessId?:string}} [opts]
 * @returns {{severityShifts:object, extraAssaultFaces:number, assaultDcBonus:number, perks:object[], reminders:object[]}}
 */
export function clientEffects(bank, ctx, opts = {}) {
  const c = withDefaults(ctx);
  return {
    severityShifts: clientSeverityShifts(bank, c),
    extraAssaultFaces: extraAssaultFaces(bank, c),
    assaultDcBonus: assaultDcBonus(bank, c),
    perks: clientPerks(bank, c, opts),
    reminders: clientReminders(bank, c)
  };
}

/** Encantamentos já aplicados ou em obra (não podem ser escolhidos de novo — D-140). */
function takenEnchantments(bank) {
  const taken = new Set(bank.vault.enchantments.map((e) => (typeof e === "string" ? e : e.id)));
  for (const w of bank.construction) if (w.kind === "enchantment") taken.add(w.targetId);
  return taken;
}
