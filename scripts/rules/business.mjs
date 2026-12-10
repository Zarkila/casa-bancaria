/**
 * Negócios: catálogo/oferta, início (capital + folha), teste a cada descanso longo, progresso, conclusão
 * com lucro, cancelamento e auxiliares de perdas/progresso para as complicações (F09).
 * Fonte: PDF p.5 ("Negócios", "Conduzindo um negócio"), p.1 (gerente, Grande Banco), p.2 (vagas abertas,
 * folha não paga, extraordinários); v1.1 (`A Casa Bancaria2.pdf`: lucros novos nos dados, cortes 3%/5%,
 * recusas da Esfinge/Anjo, vantagem da Esfinge); D-31..D-36, D-42..D-44, D-46, D-184, D-198, D-200..D-212,
 * D-330, D-336.
 *
 * Entrada de negócio em bank.businesses (só negócios EM ANDAMENTO — D-162):
 *   { id ............... id da entrada (único, inclusive frente aos já usados pelo favor da doca)
 *     businessId ....... id do catálogo (ctx.catalog.businesses; personalizados do mestre — D-31)
 *     name, level, risk, skill, ability, skillText, dc, required (pontos de progresso), profit, capital ... cópia
 *                        (a entrada guarda tudo o que o teste e a conclusão usam: o negócio continua mesmo se o
 *                        personalizado for editado ou excluído do catálogo — D-382; entradas antigas sem
 *                        `ability` usam o atributo padrão da perícia)
 *     capitalSources ... { founder, city, clients: { [clientEntryId]: po } } (deposits.mjs lê city/clients)
 *     progress ......... pontos acumulados (0..required)
 *     startedAtRest .... descanso em que começou (o 1º teste é no descanso seguinte)
 *     lastTestedAtRest . descanso do último teste feito (null = nenhum)
 *     losses ........... { accrued, paid } perdas registradas (≤ capital — R-COM-09) e quanto o fundador já
 *                        pagou na hora (D-35); a diferença é descontada na conclusão
 *     noProfit ......... true = o negócio não gera lucro (Calote grave — D-36)
 *     flags ............ { firstTestDisadvantage (Diabrete), nextTestDisadvantage (Corrida média),
 *                          skipTestsUntilRest (Revolta média/grave: sem teste enquanto rest ≤ valor; null) } }
 *   O favor da doca (Caixa dos pescadores) é marcado no cliente (clients.mjs, `flags.dockFavorUsedIn`).
 *
 * API — consultas
 *   businessDef(businessId, ctx) → definição do catálogo (UNKNOWN_BUSINESS)
 *   availableBusinesses(bank, ctx) → [{ ...def, offered, dishonest, needsApproval, running, canStart,
 *       blockers:[{code,text}] }] — negócios do nível do banco e inferiores (D-42; nível 1 na montagem)
 *   startQuote(bank, { businessId, capitalFromDeposits }, ctx) → { capital, fromDeposits, founderPart,
 *       payroll, total, founderBalance, canPayCapital, canPayPayroll }
 *
 * API — operações ({ bank, events, pending, ... })
 *   setOffer(bank, businessId, offered) / setDishonest(bank, businessId, dishonest)
 *   async startBusiness(bank, { businessId, capitalFromDeposits:{city, clients}, gmApproved, id? }, ctx)
 *       → { ..., started, entry }. Folha não paga → started false, evento "payroll-unpaid" e pendência
 *       "complication" (Revolta média nos negócios em andamento — D-34) para a F09 aplicar.
 *   async businessTest(bank, entryId, ctx, { founderPresent, founderSkillBonus, remote, useDockFavor,
 *       useGuildAdvantage, useSphinxAdvantage, echoDisadvantage }) → { ..., test }   NÃO conclui o negócio:
 *       `test.complete` avisa; o motor (F13) chama completeBusiness DEPOIS de a F09 aplicar a complicação deste
 *       teste (D-206). O d20 passa por rollCheck (meta.kind "check", checkType "business"; bonusParts = quem testa,
 *       Automato, favor da doca pedido; bônus manuais do Mestre com manual: true — B5). `test.roll` = resultado
 *       do rollCheck; `test.manualBonuses` = nomes dos bônus manuais usados.
 *   completeBusiness(bank, entryId, ctx) → { ..., result }   capital volta com o lucro (R-NEG-26)
 *   cancelBusiness(bank, entryId, { reason }, ctx) → { ..., result }   capital menos perdas, sem lucro (D-43)
 *   addBusinessLoss(bank, entryId, amount, { payNow, source }, ctx) → { ..., applied, capped }
 *   setBusinessFlag(bank, entryId, key, value) · loseProgress(bank, entryId, n) · resetProgress(bank, entryId)
 *
 * API — negócios personalizados do mestre (B1/B2, D-380..D-383; puras, sobre a lista `custom` da setting)
 *   upsertCustomBusiness(custom, item) → { custom, item }   cria/substitui pelo id (valida com mergeCustom)
 *   removeCustomBusiness(custom, businessId) → custom       BOOK_BUSINESS (do livro), UNKNOWN_BUSINESS
 *   customBusinessUsage(banks, businessId) → [{ bankId, bankName, entryId, progress, required }]
 *
 * Pendências criadas (kind): "complication" (context: { complication:{type, severity}, businessIds, source } — mesmo formato
 *   de modules.mjs/F11), "business-founder-test" (gerente vago, fundador presente sem bônus informado).
 *   (v1.1: a Bruxa não cobra mais objeto a cada negócio iniciado — só nas complicações médias/graves, D-347.)
 * d6 ao iniciar um negócio (Diabrete, Mímico): roller("1d6", { kind: "business-start-d6", label, table }).
 * Códigos de erro: UNKNOWN_BUSINESS, NOT_FOUND, NOT_OPEN, LEVEL_TOO_LOW, NOT_OFFERED, MAX_BUSINESSES,
 *   ALREADY_RUNNING, HIGH_RISK_REFUSED, DISHONEST_REFUSED, APPROVAL_REQUIRED, INVALID_CAPITAL,
 *   INSUFFICIENT_FUNDS, ALREADY_TESTED, REMOTE_TEST_UNAVAILABLE, PERK_UNAVAILABLE, NOT_COMPLETE,
 *   INVALID_AMOUNT, INVALID_FLAG (+ os de deposits.mjs, funds.mjs e clients.mjs).
 */
import { RuleError, clone, roundPo } from "./util.mjs";
import { withDefaults, uniqueId } from "./state.mjs";
import { pay, receive } from "./funds.mjs";
import { isOpen } from "./clock.mjs";
import { managerTestBonus, vacancyEffects, payroll, extraordinaryOf, extraAdvantages, useExtraAdvantage } from "./staff.mjs";
import { takeDepositCapital, returnDepositCapital, recordDepositorLoss } from "./deposits.mjs";
import { applyToOverdraft } from "./perks.mjs";
import { canRemoteTest } from "./modules.mjs";
import { PERKS, clientPerks, useClientPerk, recordClientLoss } from "./clients.mjs";
import { checkAbility, checkLabel, checkKey, BUSINESSES } from "./data/businesses.mjs";
import { defaultCatalog, mergeCustom } from "./data/index.mjs";
import { rollCheck } from "./rolls.mjs";
import { manualBonusEffects } from "./manual.mjs";

const sum = (values) => values.reduce((a, b) => a + b, 0);

function checkAmount(amount) {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) {
    throw new RuleError("INVALID_AMOUNT", `Valor inválido: ${amount}. Use um número de po maior ou igual a zero.`);
  }
}

/**
 * Definição de um negócio no catálogo (PDF ou personalizado — D-31).
 * @param {string} businessId @param {{catalog?:object}} [ctx] @returns {object}
 */
export function businessDef(businessId, ctx) {
  const def = withDefaults(ctx).catalog.businesses[businessId];
  if (!def) throw new RuleError("UNKNOWN_BUSINESS", `Negócio desconhecido: ${businessId}.`);
  return def;
}

function findBusiness(bank, entryId) {
  const entry = bank.businesses.find((b) => b.id === entryId);
  if (!entry) throw new RuleError("NOT_FOUND", `Negócio em andamento não encontrado: ${entryId}.`);
  return entry;
}

const extraWith = (bank, c, key) => extraordinaryOf(bank, c).filter((e) => e.effects[key]);

/** Motivos que impedem iniciar este negócio agora (sem contar ouro, capital e aprovação). */
function blockersFor(bank, def, c) {
  const out = [];
  const add = (code, text) => out.push({ code, text });
  if (!isOpen(bank) || bank.level < 1) add("NOT_OPEN", "O banco ainda não abriu.");
  if (def.level > bank.level) add("LEVEL_TOO_LOW", `${def.name} exige um banco de nível ${def.level}.`);
  if (!bank.offers.includes(def.id)) add("NOT_OFFERED", `${def.name} não está em oferta (o Mestre decide).`);
  const level = c.catalog.levels[bank.level];
  const max = level?.maxBusinesses ?? 0;
  if (bank.businesses.length >= max) {
    add("MAX_BUSINESSES", `O banco já conduz o máximo de negócios ao mesmo tempo (${max}).`);
  }
  if (bank.businesses.some((b) => b.businessId === def.id)) {
    add("ALREADY_RUNNING", `${def.name} já está em andamento (negócios simultâneos devem ser diferentes).`);
  }
  for (const e of extraWith(bank, c, "refusesHighRisk")) {
    if (def.risk === "alto") add("HIGH_RISK_REFUSED", `${e.name} segue as regras à risca: o banco não aceita negócios de risco alto.`);
  }
  // R-EXT-08, R-EXT-66, D-330: listas do PDF (Esfinge: Mercadoria sem procedência e Companhia de mercenários;
  // Anjo: Mercadoria sem procedência) + os negócios que o Mestre marcar como desonestos (Esfinge).
  for (const e of extraordinaryOf(bank, c)) {
    const listed = (e.effects.refusesBusinesses ?? []).includes(def.id);
    const marked = e.effects.refusesDishonest === true && bank.dishonest.includes(def.id);
    if (listed || marked) add("DISHONEST_REFUSED", `${e.name} recusa negócios de origem duvidosa: ${def.name}.`);
  }
  return out;
}

function needsApproval(def, c) {
  const rule = c.catalog.businessRules.gmApprovalMayBeRequired;
  return rule.risks.includes(def.risk) || rule.levels.includes(def.level);
}

/**
 * Catálogo de negócios do nível do banco e inferiores (R-NEG-02, R-NEG-27; D-42, D-44), com o que está em
 * oferta, os desonestos (D-28), quem pede aprovação do Mestre (R-NEG-03) e os motivos de bloqueio.
 * Na montagem (nível 0) mostra o nível 1 (bloqueado por NOT_OPEN).
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {object[]}
 */
export function availableBusinesses(bank, ctx) {
  const c = withDefaults(ctx);
  const top = Math.max(1, bank.level);
  return Object.values(c.catalog.businesses)
    .filter((def) => def.level <= top)
    .map((def) => {
      const blockers = blockersFor(bank, def, c);
      return {
        ...clone(def),
        offered: bank.offers.includes(def.id),
        dishonest: bank.dishonest.includes(def.id),
        needsApproval: needsApproval(def, c),
        running: bank.businesses.some((b) => b.businessId === def.id),
        canStart: blockers.length === 0,
        blockers
      };
    });
}

function toggleList(bank, key, businessId, on, ctx, texts) {
  const def = businessDef(businessId, ctx);
  const next = clone(bank);
  const list = next[key].filter((id) => id !== businessId);
  if (on) list.push(businessId);
  next[key] = list;
  const text = on ? texts.on(def.name) : texts.off(def.name);
  return { bank: next, events: [{ type: texts.type, businessId, value: on === true, text }], pending: [] };
}

/**
 * O Mestre marca/desmarca um negócio como "em oferta" (R-NEG-02, D-44).
 * @param {object} bank @param {string} businessId @param {boolean} offered @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function setOffer(bank, businessId, offered, ctx) {
  return toggleList(bank, "offers", businessId, offered, ctx, {
    type: "business-offer",
    on: (n) => `${n} está em oferta.`,
    off: (n) => `${n} saiu de oferta.`
  });
}

/**
 * O Mestre marca/desmarca um negócio como desonesto (a Esfinge recusa — R-EXT-08, D-28).
 * @param {object} bank @param {string} businessId @param {boolean} dishonest @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function setDishonest(bank, businessId, dishonest, ctx) {
  return toggleList(bank, "dishonest", businessId, dishonest, ctx, {
    type: "business-dishonest",
    on: (n) => `${n} é considerado desonesto.`,
    off: (n) => `${n} não é mais considerado desonesto.`
  });
}

function depositRequest(capitalFromDeposits) {
  const city = capitalFromDeposits?.city ?? 0;
  const clients = { ...(capitalFromDeposits?.clients ?? {}) };
  checkAmount(city);
  for (const amount of Object.values(clients)) checkAmount(amount);
  return { city, clients, total: city + sum(Object.values(clients)) };
}

/**
 * Quanto custa iniciar o negócio: parte do fundador (capital − depósitos) e folha (R-NEG-01, R-EQP-09).
 * @param {object} bank @param {{businessId:string, capitalFromDeposits?:{city?:number, clients?:Record<string,number>}}} args
 * @param {{catalog?:object}} [ctx]
 * @returns {{capital:number, fromDeposits:number, founderPart:number, payroll:number, total:number,
 *   founderBalance:number, canPayCapital:boolean, canPayPayroll:boolean}}
 */
export function startQuote(bank, { businessId, capitalFromDeposits, sheetGold = 0 } = {}, ctx) {
  const c = withDefaults(ctx);
  const def = businessDef(businessId, c);
  const dep = depositRequest(capitalFromDeposits);
  if (dep.total > def.capital) {
    throw new RuleError("INVALID_CAPITAL", `Os depósitos (${dep.total} po) passam do capital de ${def.name} (${def.capital} po).`);
  }
  const founderPart = def.capital - dep.total;
  const folha = payroll(bank, c);
  const balance = bank.funds.founder;
  if (!Number.isFinite(sheetGold) || sheetGold < 0) {
    throw new RuleError("INVALID_AMOUNT", `Ouro da ficha inválido: ${sheetGold}.`);
  }
  const available = balance + sheetGold;
  const total = founderPart + folha;
  return {
    capital: def.capital,
    fromDeposits: dep.total,
    founderPart,
    payroll: folha,
    total,
    founderBalance: balance,
    sheetGold,
    available,
    fromVault: Math.min(balance, total),
    fromSheet: Math.max(0, Math.min(total, available) - balance),
    canPayCapital: available >= founderPart,
    canPayPayroll: available >= total
  };
}

function newEntryId(bank, prefix) {
  const used = [
    ...bank.businesses.map((b) => b.id),
    ...bank.clients.flatMap((cl) => cl.flags?.dockFavorUsedIn ?? [])
  ];
  return uniqueId(used, prefix);
}

function complicationPending(id, complication, businessIds, source, prompt) {
  return {
    id,
    kind: "complication",
    prompt,
    options: [{ id: "apply", label: "Aplicar" }],
    context: { complication, businessIds, source }
  };
}

/**
 * O fundador inicia um negócio: paga a parte dele do capital e a folha do saldo no cofre e, se faltar, da ficha
 * do fundador até `sheetGold` (D-289; o resultado traz `fromSheet` para a interface debitar) (R-NEG-01, D-33),
 * e pode usar até metade dos depósitos como capital (R-DEP-10). Regras: banco aberto, em oferta (D-44),
 * nível ≤ banco (D-42), máximo de negócios (1/1/2, diferentes no nível 3 — R-NIV-10), recusas de Modron
 * (risco alto), Esfinge e Anjo (R-EXT-14, R-EXT-08, R-EXT-66; D-330), aprovação do Mestre para risco alto/nível 3 (`gmApproved` — R-NEG-03, D-203).
 * Folha não paga (R-VAG-09, D-34): o negócio não começa e ocorre uma Revolta média nos negócios em
 * andamento (pendência "complication" para a F09). Ao iniciar: d6 do Diabrete e do Mímico (R-EXT-18,
 * R-EXT-40) e lembrete da Bruxa (R-EXT-30). O negócio sai da lista de ofertas (D-204).
 * @param {object} bank
 * @param {{businessId:string, capitalFromDeposits?:{city?:number, clients?:Record<string,number>}, gmApproved?:boolean, id?:string, sheetGold?:number}} args
 * @param {{catalog?:object, roller:Function}} ctx
 * @returns {Promise<{bank:object, events:object[], pending:object[], started:boolean, entry:object|null}>}
 */
export async function startBusiness(bank, args, ctx) {
  const c = withDefaults(ctx);
  const { businessId, capitalFromDeposits, gmApproved = false, sheetGold = 0 } = args ?? {};
  const def = businessDef(businessId, c);
  const blockers = blockersFor(bank, def, c);
  if (blockers.length > 0) throw new RuleError(blockers[0].code, blockers[0].text);
  if (needsApproval(def, c) && gmApproved !== true) {
    throw new RuleError("APPROVAL_REQUIRED", `${def.name} exige a aprovação do Mestre para ser iniciado.`);
  }
  const quote = startQuote(bank, { businessId, capitalFromDeposits, sheetGold }, c);
  if (!quote.canPayCapital) {
    throw new RuleError(
      "INSUFFICIENT_FUNDS",
      `Ouro do fundador insuficiente: ${quote.founderBalance} po no cofre` +
        (sheetGold > 0 ? ` + ${sheetGold} po na ficha` : "") + ` para a parte dele do capital (${quote.founderPart} po).`
    );
  }
  // Valida o uso dos depósitos (limite da metade, dívida, vaga de tesoureiro…) antes de decidir a folha:
  // um pedido inválido é erro, não "folha não paga".
  const dep = depositRequest(capitalFromDeposits);
  const taken = takeDepositCapital(bank, { city: dep.city, clients: dep.clients }, c);
  if (!quote.canPayPayroll) {
    const ids = bank.businesses.map((b) => b.id);
    const text = `Folha não paga (${quote.payroll} po; ouro após o capital: ${quote.available - quote.founderPart} po): ` +
      `${def.name} não começa` + (ids.length > 0
      ? ", e ocorre uma Revolta da equipe média nos negócios em andamento."
      : ". Não há negócios em andamento para sofrer a Revolta da equipe.");
    const pending = ids.length > 0
      ? [complicationPending(`payroll-unpaid-${bank.clock.rest}`, { type: "revolta", severity: "media" }, ids, "payroll-unpaid",
        `${text} Aplique a Revolta da equipe média.`)]
      : [];
    return {
      bank: clone(bank),
      events: [{ type: "payroll-unpaid", businessId, payroll: quote.payroll, businessIds: ids, text }],
      pending,
      started: false,
      entry: null
    };
  }
  let next = taken.bank;
  const events = [...taken.events];
  const pending = [];
  // D-289: paga primeiro do saldo no cofre; o que faltar sai da ficha do fundador (sheetGold).
  let vaultLeft = quote.founderBalance;
  const payPart = (amount, reason, type) => {
    const fromVault = Math.min(vaultLeft, amount);
    vaultLeft -= fromVault;
    if (fromVault > 0) {
      const r = pay(next, fromVault, { reason, type }, c);
      next = r.bank;
      events.push(...r.events);
    }
    const fromSheet = amount - fromVault;
    if (fromSheet > 0) {
      const r = pay(next, fromSheet, { reason, type, source: "external",
        contributors: [{ actorId: bank.founderActorId, amount: fromSheet }] }, c);
      next = r.bank;
      events.push(...r.events);
    }
  };
  payPart(quote.founderPart, `Capital de ${def.name}`, "capital-negocio");
  payPart(quote.payroll, `Folha (${def.name})`, "folha");
  const rest = next.clock.rest;
  const entry = {
    id: args.id ?? newEntryId(next, `${def.id}-${rest}`),
    businessId: def.id,
    name: def.name,
    level: def.level,
    risk: def.risk,
    skill: def.skill,
    ability: checkAbility(def.skill, def.ability),
    skillText: checkLabel(def.skill, def.ability),
    dc: def.dc,
    required: def.progress,
    profit: def.profit,
    capital: def.capital,
    capitalSources: { founder: quote.founderPart, city: taken.capitalSources.city, clients: taken.capitalSources.clients },
    progress: 0,
    startedAtRest: rest,
    lastTestedAtRest: null,
    losses: { accrued: 0, paid: 0 },
    noProfit: false,
    flags: { firstTestDisadvantage: false, nextTestDisadvantage: false, skipTestsUntilRest: null }
  };
  next.offers = next.offers.filter((id) => id !== def.id);
  events.push({
    type: "business-started",
    entryId: entry.id,
    businessId: def.id,
    capital: def.capital,
    founderPart: quote.founderPart,
    fromDeposits: quote.fromDeposits,
    payroll: quote.payroll,
    text: `${def.name} começou: capital ${def.capital} po (${quote.founderPart} po do fundador, ` +
      `${quote.fromDeposits} po dos depósitos) e folha de ${quote.payroll} po. Progresso 0/${def.progress}.`
  });
  for (const extra of extraordinaryOf(next, c).filter((e) => e.effects.onBusinessStartD6)) {
    const d6 = extra.effects.onBusinessStartD6;
    const table = {
      title: `${extra.name}: d6 ao iniciar um negócio`,
      rows: [1, 2, 3, 4, 5, 6].map((f) => ({ range: [f, f], label: d6.faces.includes(f) ? d6.text : "Nada acontece" }))
    };
    const meta = { kind: "business-start-d6", label: `${extra.name}: d6 (${def.name})`, table, context: { entryId: entry.id, staffId: extra.staffId } };
    const roll = (await c.roller("1d6", meta)).total;
    const hit = d6.faces.includes(roll);
    events.push({
      type: "business-start-d6",
      entryId: entry.id,
      source: extra.id,
      roll,
      hit,
      text: hit ? `${extra.name} (d6 = ${roll}): ${d6.text}.` : `${extra.name} (d6 = ${roll}): nada acontece.`
    });
    if (hit && d6.firstTestDisadvantage) entry.flags.firstTestDisadvantage = true;
    if (hit && d6.complication) {
      pending.push(complicationPending(`start-${extra.id}-${entry.id}`, { type: d6.complication.id, severity: d6.complication.severity }, [entry.id], extra.id,
        `${extra.name}: ${d6.text}. Aplique a complicação em ${def.name}.`));
    }
  }
  next.businesses.push(entry);
  return { bank: next, events, pending, started: true, entry: clone(entry), fromSheet: quote.fromSheet };
}

function progressFor(margin, c) {
  const rule = c.catalog.businessRules;
  if (margin >= rule.progressOnBeatBy.margin) return rule.progressOnBeatBy.progress;
  return margin >= 0 ? rule.progressOnMeet : 0;
}

function noTest(bank, entry, reason, text, pending = []) {
  return {
    bank: clone(bank),
    events: [{ type: "business-test-skipped", entryId: entry.id, reason, text }],
    pending,
    test: {
      tested: false, reason, roller: null, bonus: null, d20: null, rolls: [], total: null, dc: entry.dc, margin: null,
      advantage: false, disadvantage: false, progressGained: 0, progress: entry.progress, required: entry.required,
      complete: entry.progress >= entry.required, bonuses: [], disadvantageSources: [], perksUsed: []
    }
  };
}

/** Bônus do fundador para o teste da entrada: número direto ou mapa por checkKey(perícia, atributo) (D-381). */
function founderBonusFor(founderSkillBonus, entry) {
  if (typeof founderSkillBonus === "number") return founderSkillBonus;
  const value = founderSkillBonus?.[checkKey(entry.skill, entry.ability)];
  return typeof value === "number" ? value : null;
}

const PERK_TOGGLE = [
  { id: "no", label: "Guardar para depois", value: false },
  { id: "yes", label: "Usar neste teste", value: true }
];

/** Pede apenas escolhas ainda em aberto para o teste que será feito agora. */
async function chooseTestPerks(c, entry, opts, { dock, guild, sphinx }) {
  if (!c.chooseBusinessPerks) return {};
  const options = [];
  if (dock && !dock.queued && opts.useDockFavor === undefined) {
    options.push({ key: "useDockFavor", label: `Favor da doca (+${dock.value})`, defaultValue: "auto", options: [
      { id: "auto", label: "Usar se aumentar o progresso", value: "auto" }, ...PERK_TOGGLE
    ] });
  }
  if (guild && !guild.queued && opts.useGuildAdvantage === undefined) {
    options.push({ key: "useGuildAdvantage", label: "Vantagem do Tesouro da guilda", defaultValue: false, options: PERK_TOGGLE });
  }
  if (sphinx && opts.useSphinxAdvantage === undefined) {
    options.push({ key: "useSphinxAdvantage", label: `Vantagem da ${sphinx.name}`, defaultValue: false, options: PERK_TOGGLE });
  }
  if (!options.length) return {};
  const answers = await c.chooseBusinessPerks({ entry, options });
  return Object.fromEntries(options.map((o) => [o.key, answers?.[o.key]]));
}

/**
 * Teste de um negócio no fim do descanso longo (R-NEG-22..25). Quem testa: o fundador, se `founderSkillBonus`
 * (número ou mapa {perícia: bônus}, D-32) for informado e ele estiver presente (`founderPresent`, padrão
 * bank.founderPresent) ou testar à distância com Corvos Mensageiros (`remote`); senão o gerente com o próprio
 * bônus (R-FUN-02). Com ambos disponíveis, ctx.chooseBusinessRoller pode escolher quem testa.
 * Gerente vago e fundador ausente → sem teste (R-VAG-04). Automato +1 em qualquer teste
 * (R-EXT-27). Desvantagem: vaga de escriba (R-VAG-05), 1º teste após o Diabrete (R-EXT-18), próximo teste
 * após Corrida média; a Esfinge a ignora quando é ela (gerente) quem testa (R-EXT-07, D-202). Revolta:
 * `flags.skipTestsUntilRest`. Caixa dos pescadores (+2, R-CLI-26) e Tesouro da guilda (vantagem, R-CLI-28):
 * ver D-200/D-201. Esfinge aposentada (R-EXT-54, D-336): `useSphinxAdvantage` — uma vez a cada 7 descansos,
 * vantagem no teste em que ela (gerente) testa; gasta a recarga (staff.useExtraAdvantage); PERK_UNAVAILABLE se
 * não houver. `echoDisadvantage` (eco "Clima ruim", D-354): mais uma fonte de desvantagem — o motor a passa e
 * gasta o efeito só se o teste foi rolado (D-361). Bônus manuais ligados do Mestre (B5, D-391) somam e trazem
 * vantagem/desvantagem (a Esfinge não ignora a desvantagem manual); vantagem e desvantagem se anulam.
 * Progresso: margem = total − CD (D-113); ≥ 0 → 1; ≥ 5 → 2. Não decide complicações (G04 usa
 * `test.margin`) e não conclui o negócio (`test.complete` — D-206).
 * @param {object} bank @param {string} entryId
 * @param {{catalog?:object, roller:Function, chooseBusinessRoller?:Function, chooseBusinessPerks?:Function}} ctx
 * @param {{founderPresent?:boolean, founderSkillBonus?:number|Record<string,number>, remote?:boolean,
 *   useDockFavor?:boolean|"auto", useGuildAdvantage?:boolean, useSphinxAdvantage?:boolean,
 *   echoDisadvantage?:boolean}} [opts]
 * @returns {Promise<{bank:object, events:object[], pending:object[], test:object}>}
 */
export async function businessTest(bank, entryId, ctx, opts = {}) {
  const c = withDefaults(ctx);
  const entry = findBusiness(bank, entryId);
  const rest = bank.clock.rest;
  if (entry.lastTestedAtRest === rest) {
    throw new RuleError("ALREADY_TESTED", `${entry.name} já foi testado neste descanso.`);
  }
  if (rest <= entry.startedAtRest) {
    return noTest(bank, entry, "started-this-rest", `${entry.name} começou neste descanso: o primeiro teste é no próximo.`);
  }
  const skip = entry.flags.skipTestsUntilRest;
  if (skip !== null && rest <= skip) {
    return noTest(bank, entry, "skipped", `${entry.name}: não há teste neste descanso (Revolta da equipe).`);
  }
  const { remote = false } = opts;
  if (remote && !canRemoteTest(bank, c)) {
    throw new RuleError("REMOTE_TEST_UNAVAILABLE", "Testar à distância exige os Corvos Mensageiros.");
  }
  const present = (opts.founderPresent ?? bank.founderPresent) === true;
  const founderBonus = founderBonusFor(opts.founderSkillBonus, entry);
  const label = checkLabel(entry.skill, entry.ability);
  const managerBonus = managerTestBonus(bank, c);
  const vac = vacancyEffects(bank, c);
  let roller;
  let base;
  const founderCanRoll = founderBonus !== null && (present || remote);
  const choice = founderCanRoll && managerBonus !== null
    ? await c.chooseBusinessRoller?.({ entry, managerBonus, founderBonus, remote: !present })
    : undefined;
  if (founderCanRoll && choice !== "gerente") {
    roller = "fundador";
    base = founderBonus;
  } else if (managerBonus !== null) {
    roller = "gerente";
    base = managerBonus;
  } else if (present || remote) {
    const text = `Gerente vago: o fundador precisa testar ${entry.name} com ${label}.`;
    return noTest(bank, entry, "founder-bonus-missing", text, [{
      id: `founder-test-${entry.id}-${rest}`,
      kind: "business-founder-test",
      prompt: `${text} Informe o bônus do fundador em ${label}.`,
      options: [{ id: "ok", label: "Entendido" }],
      context: { entryId: entry.id, skill: entry.skill, ability: checkAbility(entry.skill, entry.ability), skillText: label }
    }]);
  } else {
    return noTest(bank, entry, "manager-vacant", `Gerente vago e fundador ausente: ${entry.name} não é testado.`);
  }
  const extras = extraordinaryOf(bank, c);
  const whoName = roller === "gerente" ? "Gerente" : "Fundador";
  const bonuses = [{ source: roller, value: base, label: `${whoName}: ${label}` }];
  for (const e of extras) {
    if (e.effects.businessTestBonus) bonuses.push({ source: e.id, value: e.effects.businessTestBonus, label: e.name });
  }
  const disadvantageSources = [];
  if (vac.businessTestDisadvantage) disadvantageSources.push("vaga-escriba");
  if (entry.flags.firstTestDisadvantage) disadvantageSources.push("primeiro-teste");
  if (entry.flags.nextTestDisadvantage) disadvantageSources.push("proximo-teste");
  if (opts.echoDisadvantage === true) disadvantageSources.push("eco-clima-ruim");
  const ignores = roller === "gerente" && extras.some((e) => e.role === "gerente" && e.effects.ignoreDisadvantage);
  let next = clone(bank);
  const events = [];
  const pending = [];
  const perksUsed = [];
  let ruleAdvantage = false;
  const perks = clientPerks(next, c, { businessId: entry.id }).filter((p) => p.available);
  const guildPerks = perks.filter((p) => p.perk === PERKS.GUILD_ADVANTAGE);
  const guild = guildPerks.find((p) => p.queued) ?? guildPerks[0];
  const dockPerks = perks.filter((p) => p.perk === PERKS.DOCK_FAVOR);
  const dock = dockPerks.find((p) => p.queued) ?? dockPerks[0];
  // R-EXT-54, D-336: a vantagem 1×/7 da Esfinge vale quando é ela (gerente) quem testa.
  const sphinx = roller === "gerente" && extraAdvantages(next, c).find((x) => x.role === "gerente" && x.available);
  if (opts.useGuildAdvantage === true && !guild) {
    throw new RuleError("PERK_UNAVAILABLE", "Não há vantagem da guilda disponível agora.");
  }
  if (opts.useSphinxAdvantage === true && !sphinx) {
    throw new RuleError("PERK_UNAVAILABLE", "Não há vantagem da Esfinge disponível neste teste.");
  }
  if (opts.useDockFavor === true && !dock) {
    throw new RuleError("PERK_UNAVAILABLE", "Não há favor da doca disponível para este negócio.");
  }
  const choices = await chooseTestPerks(c, entry, opts, { dock, guild, sphinx });
  const useDockFavor = opts.useDockFavor ?? choices.useDockFavor ?? "auto";
  const useGuildAdvantage = opts.useGuildAdvantage ?? choices.useGuildAdvantage;
  const useSphinxAdvantage = opts.useSphinxAdvantage ?? choices.useSphinxAdvantage;
  if (guild?.queued || useGuildAdvantage === true) {
    const r = useClientPerk(next, guild.entryId, PERKS.GUILD_ADVANTAGE, c);
    next = r.bank;
    events.push(...r.events);
    perksUsed.push({ perk: PERKS.GUILD_ADVANTAGE, entryId: guild.entryId });
    ruleAdvantage = true;
  }
  if (useSphinxAdvantage === true) {
    const r = useExtraAdvantage(next, sphinx.staffId, c);
    next = r.bank;
    events.push(...r.events);
    perksUsed.push({ perk: "sphinx-advantage", staffId: sphinx.staffId });
    ruleAdvantage = true;
  }
  const forceDock = dock?.queued || useDockFavor === true;
  const useDock = (n) => {
    const r = useClientPerk(next, dock.entryId, PERKS.DOCK_FAVOR, c, { businessId: entry.id });
    next = r.bank;
    events.push(...r.events);
    perksUsed.push({ perk: PERKS.DOCK_FAVOR, entryId: dock.entryId });
    bonuses.push({ source: PERKS.DOCK_FAVOR, value: n, label: "Favor da doca (Caixa dos pescadores)" });
  };
  if (forceDock) useDock(dock.value);
  // B5 (D-391): bônus manuais ligados do Mestre; a Esfinge não ignora a desvantagem manual.
  const manual = manualBonusEffects(next, "business");
  const modeSources = {
    advantage: ruleAdvantage || manual.advantage,
    disadvantage: (disadvantageSources.length > 0 && !ignores) || manual.disadvantage
  };
  const roll = await rollCheck(c, {
    checkType: "business",
    label: `${entry.name}: ${whoName.toLowerCase()} testa ${label} contra CD ${entry.dc}`,
    dc: entry.dc,
    bonusParts: bonuses.map((b) => ({ label: b.label, value: b.value })),
    extraBonusParts: manual.parts.map((p) => ({ label: p.label, value: p.value })),
    modeSources,
    context: { entryId: entry.id, businessId: entry.businessId, roller }
  });
  for (const p of manual.parts) bonuses.push({ source: "manual", value: p.value, label: p.label, bonusId: p.bonusId });
  if (roll.extraBonus !== 0) bonuses.push({ source: "extra", value: roll.extraBonus, label: "Bônus na hora (Mestre)" });
  let total = roll.total;
  // Favor da doca "auto": só é gasto se mudar o progresso deste teste (D-200).
  if (!forceDock && useDockFavor === "auto" && dock && progressFor(total + dock.value - entry.dc, c) > progressFor(total - entry.dc, c)) {
    useDock(dock.value);
    total += dock.value;
  }
  const d20 = roll.die;
  const bonus = total - d20;
  const advantage = roll.mode === "advantage";
  const disadvantage = roll.mode === "disadvantage";
  const margin = total - entry.dc;
  const gained = progressFor(margin, c);
  const target = findBusiness(next, entry.id);
  target.progress = Math.min(target.required, target.progress + gained);
  target.lastTestedAtRest = rest;
  target.flags.firstTestDisadvantage = false;
  target.flags.nextTestDisadvantage = false;
  const complete = target.progress >= target.required;
  const who = roller === "gerente" ? "O gerente" : "O fundador";
  const modeText = advantage ? " com vantagem" : disadvantage ? " com desvantagem" : "";
  const sign = bonus >= 0 ? "+" : "−";
  const manualText = manual.names.length > 0 ? ` Bônus manuais: ${manual.names.join(", ")}.` : "";
  events.push({
    type: "business-test",
    entryId: entry.id,
    roller,
    d20,
    rolls: [...roll.dice],
    bonus,
    total,
    dc: entry.dc,
    margin,
    progressGained: gained,
    progress: target.progress,
    required: target.required,
    complete,
    skillText: label,
    mode: roll.mode,
    manualBonuses: manual.names,
    text: `${entry.name}: ${who} testa ${label}${modeText} — d20 ${d20} ${sign} ${Math.abs(bonus)} = ${total} contra CD ${entry.dc}` +
      ` (${gained > 0 ? `+${gained} de progresso` : "falha"}; progresso ${target.progress}/${target.required})` +
      `${complete ? ". Negócio completo!" : "."}${manualText}`
  });
  return {
    bank: next,
    events,
    pending,
    test: {
      tested: true, reason: null, roller, bonus, d20, rolls: [...roll.dice], total, dc: entry.dc, margin, advantage, disadvantage,
      progressGained: gained, progress: target.progress, required: target.required, complete, bonuses,
      disadvantageSources, ignoredDisadvantage: ignores && disadvantageSources.length > 0, perksUsed,
      manualBonuses: manual.names, roll
    }
  };
}

/** Encerra o negócio: devolve o capital menos as perdas não pagas e, se houver, o lucro (com cortes). */
function closeBusiness(bank, entryId, ctx, { withProfit, reason, type }) {
  const c = withDefaults(ctx);
  const entry = findBusiness(bank, entryId);
  const src = entry.capitalSources;
  const unpaid = Math.min(entry.capital, Math.max(0, entry.losses.accrued - entry.losses.paid));
  const fraction = entry.capital > 0 ? unpaid / entry.capital : 0;
  let next = clone(bank);
  next.businesses = next.businesses.filter((b) => b.id !== entryId);
  for (const client of next.clients) {
    if (client.flags?.queuedDockFavorIn) {
      client.flags.queuedDockFavorIn = client.flags.queuedDockFavorIn.filter((id) => id !== entryId);
    }
  }
  const cityLoss = roundPo(src.city * fraction);
  const clientLoss = {};
  const clientBack = {};
  for (const [id, amount] of Object.entries(src.clients)) {
    clientLoss[id] = roundPo(amount * fraction);
    clientBack[id] = amount - clientLoss[id];
  }
  const events = [];
  const pending = [];
  const back = returnDepositCapital(next, { city: src.city - cityLoss, clients: clientBack }, {}, c);
  next = back.bank;
  events.push(...back.events);
  pending.push(...back.pending);
  const lossReason = `Perdas de ${entry.name}`;
  if (cityLoss > 0) {
    const r = recordDepositorLoss(next, cityLoss, { pool: "city", reason: lossReason, fromVault: false }, c);
    next = r.bank;
    events.push(...r.events);
  }
  for (const [id, loss] of Object.entries(clientLoss)) {
    if (loss === 0) continue;
    const r = next.clients.some((cl) => cl.id === id)
      ? recordClientLoss(next, id, loss, { reason: lossReason, fromVault: false }, c)
      : recordDepositorLoss(next, loss, { pool: "client", clientEntryId: id, reason: lossReason, fromVault: false }, c);
    next = r.bank;
    events.push(...r.events);
    pending.push(...r.pending);
  }
  const depositorsLost = cityLoss + sum(Object.values(clientLoss));
  const founderCapital = src.founder;
  const founderLoss = Math.min(founderCapital, Math.max(0, unpaid - depositorsLost));
  const founderBack = founderCapital - founderLoss;
  const gross = withProfit && !entry.noProfit ? entry.profit : 0;
  const cuts = [];
  for (const e of extraordinaryOf(bank, c)) {
    if (gross > 0 && e.effects.profitCutPct) {
      cuts.push({ source: e.id, name: e.name, amount: roundPo(gross * e.effects.profitCutPct) });
    }
  }
  const cutTotal = Math.min(gross, sum(cuts.map((x) => x.amount)));
  const net = gross - cutTotal;
  for (const cut of cuts) {
    events.push({ type: "profit-cut", entryId, source: cut.source, amount: cut.amount, text: `${cut.name} fica com ${cut.amount} po do lucro de ${entry.name}.` });
  }
  const od = applyToOverdraft(next, net, { reason: `Lucro de ${entry.name}` }, c);
  next = od.bank;
  events.push(...od.events);
  const got = receive(next, founderBack + od.remaining, { reason: reason(entry), type }, c);
  next = got.bank;
  events.push(...got.events);
  const result = {
    entryId, businessId: entry.businessId, capital: entry.capital, losses: unpaid, depositorsLost, founderLoss,
    founderBack, profit: gross, cuts, netProfit: net, overdraftApplied: od.applied,
    toFounder: founderBack + od.remaining, kept: got.kept, overflow: got.overflow
  };
  return { bank: next, events, pending, result };
}

/**
 * Conclui um negócio com o progresso completo (R-NEG-26): o capital volta ao cofre com o lucro. Perdas
 * não pagas são descontadas do capital (D-35), proporcionalmente entre fundador e depositantes (D-46; perdas
 * de clientes via recordClientLoss — D-198); `noProfit` (Calote grave) zera o lucro (D-36); cortes do lucro
 * vindos dos dados (`profitCutPct`: Dragonete 3%, Dao 5% — R-EXT-24, R-EXT-33); o lucro quita primeiro o saque
 * do Grande Banco (D-184); o resto entra no saldo do fundador (sem limite de capacidade — D-304). O motor chama
 * depois das complicações do teste (D-206).
 * @param {object} bank @param {string} entryId @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], result:object}}
 */
export function completeBusiness(bank, entryId, ctx) {
  const entry = findBusiness(bank, entryId);
  if (entry.progress < entry.required) {
    throw new RuleError("NOT_COMPLETE", `${entry.name} ainda não completou o progresso (${entry.progress}/${entry.required}).`);
  }
  const out = closeBusiness(bank, entryId, ctx, {
    withProfit: true,
    reason: (e) => `Conclusão de ${e.name}`,
    type: "negocio-concluido"
  });
  const r = out.result;
  out.events.unshift({
    type: "business-completed",
    ...clone(r),
    text: `${entry.name} concluído: ${r.capital - r.losses} po de capital voltam` +
      `${r.losses > 0 ? ` (perdas de ${r.losses} po)` : ""} e o lucro líquido é ${r.netProfit} po` +
      `${entry.noProfit ? " (o negócio não gerou lucro)" : ""}.`
  });
  return out;
}

/**
 * Cancela um negócio em andamento (D-43: recusar o favor do Diabo; ou decisão do Mestre): o capital volta menos
 * as perdas não pagas, sem lucro.
 * @param {object} bank @param {string} entryId @param {{reason?:string}} [opts] @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], result:object}}
 */
export function cancelBusiness(bank, entryId, opts = {}, ctx) {
  const { reason = "Cancelado pelo Mestre" } = opts;
  const entry = findBusiness(bank, entryId);
  const out = closeBusiness(bank, entryId, ctx, {
    withProfit: false,
    reason: (e) => `Cancelamento de ${e.name}`,
    type: "negocio-cancelado"
  });
  const r = out.result;
  out.events.unshift({
    type: "business-cancelled",
    reason,
    ...clone(r),
    text: `${entry.name} cancelado (${reason}): ${r.capital - r.losses} po de capital voltam, sem lucro.`
  });
  return out;
}

/**
 * Registra uma perda em ouro de um negócio (R-COM-08, R-COM-09, D-35): a soma das perdas nunca passa do
 * capital; `payNow` = o fundador paga na hora do saldo no cofre (senão é descontada na conclusão).
 * @param {object} bank @param {string} entryId @param {number} amount
 * @param {{payNow?:boolean, source?:string}} [opts] @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], applied:number, capped:number}}
 */
export function addBusinessLoss(bank, entryId, amount, opts = {}, ctx) {
  checkAmount(amount);
  const { payNow = false, source = "complicação" } = opts;
  const entry = findBusiness(bank, entryId);
  const applied = Math.min(amount, entry.capital - entry.losses.accrued);
  const capped = amount - applied;
  let next = clone(bank);
  const events = [];
  if (payNow && applied > 0) {
    const r = pay(next, applied, { reason: `Perda de ${entry.name} (${source})`, type: "perda-negocio" }, ctx);
    next = r.bank;
    events.push(...r.events);
  }
  const target = findBusiness(next, entryId);
  target.losses.accrued += applied;
  if (payNow) target.losses.paid += applied;
  const how = payNow ? "paga na hora pelo fundador" : "descontada na conclusão";
  const cap = capped > 0 ? ` (${capped} po além do capital investido não contam)` : "";
  events.unshift({
    type: "business-loss",
    entryId,
    amount: applied,
    capped,
    payNow,
    source,
    text: `${entry.name}: perda de ${applied} po (${source}), ${how}${cap}.`
  });
  return { bank: next, events, pending: [], applied, capped };
}

const FLAG_KEYS = ["firstTestDisadvantage", "nextTestDisadvantage", "skipTestsUntilRest", "noProfit"];

/**
 * Grava uma marca de um negócio (para a F09): firstTestDisadvantage, nextTestDisadvantage,
 * skipTestsUntilRest (descanso inclusivo ou null) ou noProfit (campo da entrada).
 * @param {object} bank @param {string} entryId @param {string} key @param {*} value
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function setBusinessFlag(bank, entryId, key, value) {
  if (!FLAG_KEYS.includes(key)) throw new RuleError("INVALID_FLAG", `Marca de negócio desconhecida: ${key}.`);
  findBusiness(bank, entryId);
  const next = clone(bank);
  const target = findBusiness(next, entryId);
  if (key === "noProfit") target.noProfit = value === true;
  else target.flags[key] = value;
  return { bank: next, events: [], pending: [] };
}

/**
 * Perde `n` pontos de progresso (Assalto leve, Revolta leve), sem ficar abaixo de 0.
 * @param {object} bank @param {string} entryId @param {number} n
 * @returns {{bank:object, events:object[], pending:object[], lost:number}}
 */
export function loseProgress(bank, entryId, n) {
  if (!Number.isInteger(n) || n < 0) throw new RuleError("INVALID_AMOUNT", `Pontos inválidos: ${n}.`);
  findBusiness(bank, entryId);
  const next = clone(bank);
  const target = findBusiness(next, entryId);
  const lost = Math.min(n, target.progress);
  target.progress -= lost;
  return {
    bank: next,
    events: [{ type: "business-progress-lost", entryId, lost, progress: target.progress, text: `${target.name} perde ${lost} ponto(s) de progresso (${target.progress}/${target.required}).` }],
    pending: [],
    lost
  };
}

/**
 * Zera o progresso (Fiscal grave: "o negócio perde todo o progresso").
 * @param {object} bank @param {string} entryId @returns {{bank:object, events:object[], pending:object[], lost:number}}
 */
export function resetProgress(bank, entryId) {
  return loseProgress(bank, entryId, findBusiness(bank, entryId).progress);
}

/* ------------------------- negócios personalizados (B1/B2) ------------------------- */

/**
 * Cria ou substitui (mesmo id) um negócio personalizado na lista `custom.businesses`, validando com mergeCustom
 * (perícia e atributo válidos — B1). Não mexe nas entradas em andamento (D-382).
 * @param {{businesses?:object[]}} custom @param {object} item
 * @returns {{custom:object, item:object}} nova lista e o item normalizado (com ability e skillText)
 * @throws {RuleError} CUSTOM_INVALID, CUSTOM_ID_CONFLICT
 */
export function upsertCustomBusiness(custom, item) {
  const list = (custom?.businesses ?? []).filter((x) => x.id !== item?.id);
  const next = { ...clone(custom ?? {}), businesses: [...clone(list), clone(item)] };
  const merged = mergeCustom(defaultCatalog(), { businesses: next.businesses });
  return { custom: next, item: clone(merged.businesses[item.id]) };
}

/**
 * Exclui um negócio personalizado da lista (B2). Negócios do livro não podem ser excluídos.
 * @param {{businesses?:object[]}} custom @param {string} businessId @returns {object} novo `custom`
 * @throws {RuleError} BOOK_BUSINESS, UNKNOWN_BUSINESS
 */
export function removeCustomBusiness(custom, businessId) {
  if (Object.hasOwn(BUSINESSES, businessId)) {
    throw new RuleError("BOOK_BUSINESS", "Negócios das regras do livro não podem ser excluídos.");
  }
  const list = custom?.businesses ?? [];
  if (!list.some((x) => x.id === businessId)) {
    throw new RuleError("UNKNOWN_BUSINESS", `Negócio personalizado não encontrado: ${businessId}.`);
  }
  return { ...clone(custom), businesses: clone(list.filter((x) => x.id !== businessId)) };
}

/**
 * Bancos em que o negócio está em andamento (aviso antes de excluir — B2).
 * @param {object[]|Record<string,object>} banks @param {string} businessId
 * @returns {{bankId:string, bankName:string, entryId:string, progress:number, required:number}[]}
 */
export function customBusinessUsage(banks, businessId) {
  const out = [];
  for (const bank of Object.values(banks ?? {})) {
    for (const e of bank?.businesses ?? []) {
      if (e.businessId === businessId) {
        out.push({ bankId: bank.id, bankName: bank.name, entryId: e.id, progress: e.progress, required: e.required });
      }
    }
  }
  return out;
}
