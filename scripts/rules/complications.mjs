/**
 * Complicações dos negócios (v1.1): gatilho só na FALHA, tipo (d8), gravidade pela falha, ajustes de grau,
 * opções do Mestre (módulos, bardos, Esqueletos, Revolta leve, favor do Diabo, modo do assalto, defesa
 * sabotada, pagar na hora), aplicação dos efeitos, suspeitos (pendência "open-case", que abre o caso — cases.mjs) e reparo da
 * defesa inutilizada pela Sabotagem grave.
 * Fonte: `A Casa Bancaria2.pdf` p.7 ("Complicações", "Suspeitos"), p.2–3 (vaga de avaliador, extraordinários),
 * p.6 (clientes), p.9 (módulos); D-34..D-41, D-43, D-46, D-117, D-138, D-170, D-174, D-206, D-226, D-240..D-246,
 * D-301, D-303, D-315, D-340..D-349.
 *
 * Gatilho e gravidade (R-COM-03..06): só um teste que FALHA (margem = total − CD < 0) gera complicação; um
 *   sucesso nunca gera. "Falhou por" = −margem: 1–2 leve, 3–4 média, 5+ grave (SEVERITY_BY_FAILURE), limitada
 *   à gravidade máxima do risco (baixo leve, médio média, alto grave).
 *
 * Ajustes (D-240, revista na D-340), nesta ordem:
 *   1. gravidade pela falha, limitada pelo risco;
 *   2. mudanças de grau SOMADAS (+1 e −1 se anulam): vaga de avaliador (Calote/Fraude +1), Ouro sem nome
 *      (Fiscal +1), Vampiro e Bruxa (Calote −1), Automato (Fraude −1). Pode passar do máximo (D-39), até
 *      grave; abaixo de leve = ignorada (D-40);
 *   3. "se torna" dos extraordinários (severityChanges, só daquele grau): Diabo (Calote grave → média),
 *      Vampiro (Corrida média → grave); depois Fundos do templo (Corrida grave → média — D-117);
 *   4. "ignora" na gravidade final: Modron escriba e Dragonete (Fraude), Fantasma do notário (Fiscal leve/médio);
 *   5. escolhas do Mestre (D-241): um só cancelamento é gasto (módulo "ignorar", depois bardos, depois
 *      Esqueletos vigias — Assalto leve 1×/7); senão "reduzir gravidade" (Cobradores) e "metade da perda" (Fundo).
 * Perdas (D-242, D-341): % do capital (ou o valor de uma folha) × Π(1 − redução de cada função) × Fundo, com um
 *   só roundPo. Redução de cada função = maior valor dentro dela (roleBenefit; D-138): escriba (Fiscal; Modron
 *   escriba e Diabrete metade), avaliador (Calote/Fraude), tesoureiro (Anjo: Fraude e Sabotagem à metade).
 *   Funções diferentes multiplicam (D-41). Registradas com addBusinessLoss (teto = capital; payNow — D-35).
 * Negócios afetados (D-243): `businessId` → só ele; `businessIds` → cada um; sem negócio → todos em andamento.
 *
 * Efeitos do banco: Revolta (folha extra; testes suspensos em todos — D-38), pânico (14 descansos; 28 com o
 *   Vampiro — R-EXT-11), assalto/grande assalto (assault.mjs), Sabotagem grave (defesa escolhida pelo Mestre
 *   fica em `bank.disabledDefenses` até o reparo — repairDefense; sem defesa utilizável, cada negócio em
 *   andamento perde 1 ponto de progresso — D-342), Bruxa (objeto sentimental em complicação média/grave
 *   aplicada — lembrete "sentimental-object"), favor do Diabo (grave aplicada — D-43).
 * Suspeitos (R-SUS-01..03; o caso é da G05): complicação aplicada com `suspects` devolve
 *   `result.suspects = { count, mustInclude }` (count: o número da linha — 2 nas médias, na Fraude grave e no
 *   Assalto grave, 3 nas outras graves; nível 1 sempre 2; equipe ativa menor = todos) e a pendência
 *   bloqueante "open-case" com context { complication, businessId, businessIds, loss, lossPending, count,
 *   mustInclude, candidates, source } (D-343).
 *
 * Escolhas (`choices`, chaves = `key` dos grupos da pendência; valor = `value` da opção escolhida):
 *   modules ....... [{ moduleId, action }] (ou "moduleId:action") — módulos usados (D-174)
 *   bards ......... true ou id da entrada da Companhia de bardos — anula a Corrida (1×/15)
 *   skeletons ..... true ou staffId dos Esqueletos vigias — ignoram um Assalto leve (1×/7, D-344)
 *   revoltaLeve ... "payroll" (folha extra) | "progress" (perde 1 ponto de progresso)  (obrigatória)
 *   devilFavor .... "accept" | "refuse" (Diabo contratual, complicação grave aplicada)  (obrigatória)
 *   assault ....... "roll" | "roll-beggar" | "narrate" (Assalto médio/grave)            (obrigatória)
 *   assaultReroll . repassado a resolveAssault como `reroll` (Mural/Ogro — D-222, D-345)
 *   disableDefense  id da defesa inutilizada pela Sabotagem grave                     (obrigatória)
 *   payNow ........ true = o fundador paga as perdas na hora (padrão: descontar na conclusão — D-35)
 *
 * API — consultas
 *   complicationTrigger(risk, margin, ctx) → boolean (margin < 0)                   (R-COM-03)
 *   baseSeverity(margin, risk, ctx) → "leve"|"media"|"grave"|null (null = sucesso)   (R-COM-05/06)
 *   complicationTypeTable(ctx) → { title, rows:[{ range, label, detail, grades }] }  (meta.table do d8)
 *   adjustSeverity(bank, { type, severity }, ctx) → { type, base, severity, ignored, ignoredBy, steps, reminders }
 *   complicationOptions(bank, { businessId?, businessIds?, type, severity, source? }, ctx)
 *       → { severity, ignored, adjustments, lossPreview, groups, needsDecision, pending }
 *   disabledDefenses(bank) → ids das defesas inutilizadas (`bank.disabledDefenses`)
 *   skeletonsCooldownKey(staffId) → chave da recarga dos Esqueletos ("extra-ignore-assault:<staffId>")
 *
 * API — operações ({ bank, events, pending, ... })
 *   async rollComplicationType(ctx, context?) → { type, roll }   roller("1d8", meta kind "complication-type")
 *   async applyComplication(bank, { businessId?, businessIds?, type, severity, choices, source? }, ctx) → { ..., result }
 *   async resolvePendingComplication(bank, pending, choices, ctx) → { ..., result }
 *       pendência "complication" ou "complication-choice". Sem `choices`: se houver decisões, devolve a
 *       pendência "complication-choice" (result null) sem aplicar.
 *   async checkAndResolve(bank, businessId, test, ctx, choices) → { ..., complication, result }
 *       para o motor, depois de businessTest e antes de completeBusiness (D-206): só com teste que falhou.
 *   repairDefense(bank, defenseId, ctx, payOpts={source:"vault"}) → { ..., item }   obra "defense" com
 *       data.repair (1 descanso, metade do custo da defesa — D-315)
 *   completeDefenseWork(bank, item, ctx) → obra "defense" pronta: reparo (tira de disabledDefenses) ou
 *       instalação (completeDefense de security.mjs). O motor usa esta para as obras "defense".
 *
 * result: { type, base, severity, ignored, ignoredBy, businessIds, losses, lossMultiplier,
 *   cancelledBusinessIds, assault, disabledDefense, suspects }.
 * Pendências criadas: "complication-choice" { context: { request, severity, adjustments, lossPreview, groups } },
 *   "open-case" (bloqueia; resposta { suspects } → cases.openCase), "sentimental-object" (lembrete da Bruxa).
 * Códigos de erro: INVALID_RISK, INVALID_MARGIN, INVALID_COMPLICATION, INVALID_ROLL, INVALID_PENDING,
 *   INVALID_CHOICE, CHOICE_REQUIRED, NOT_FOUND, PERK_UNAVAILABLE, NOT_DISABLED, REPAIR_IN_PROGRESS,
 *   INVALID_CONSTRUCTION (+ os de business.mjs, modules.mjs, clients.mjs, assault.mjs, staff.mjs, security.mjs,
 *   construction.mjs e funds.mjs).
 */
import { RuleError, clone, roundPo } from "./util.mjs";
import { withDefaults } from "./state.mjs";
import { canUse, markUsed } from "./clock.mjs";
import { pay } from "./funds.mjs";
import { startConstruction } from "./construction.mjs";
import { completeDefense } from "./security.mjs";
import { addBusinessLoss, setBusinessFlag, loseProgress, resetProgress, cancelBusiness } from "./business.mjs";
import { vacancyEffects, roleBenefit, extraordinaryOf, payroll, removeStaff, activeStaff } from "./staff.mjs";
import { clientSeverityShifts, clientPerks, clientReminders, useClientPerk, PERKS } from "./clients.mjs";
import { moduleOptions, useModule } from "./modules.mjs";
import { startPanic } from "./deposits.mjs";
import { assaultPrompt, resolveAssault } from "./assault.mjs";

/** Chave de efeito "um grau mais/menos grave" por tipo (vagas, extraordinários e clientes). */
const SHIFT_KEYS = Object.freeze({
  calote: "calotSeverityShift",
  fraude: "fraudSeverityShift",
  fiscal: "fiscalSeverityShift"
});

/** Chave da redução de perda por tipo (R-FUN-04, R-FUN-06, R-EXT-65; D-341). */
const REDUCTION_KEYS = Object.freeze({
  fiscal: "fiscalLossReduction",
  calote: "calotLossReduction",
  fraude: "fraudLossReduction",
  sabotagem: "sabotageLossReduction"
});

const ASSAULT_MODES = Object.freeze(["roll", "roll-beggar", "narrate"]);

/**
 * Chave de recarga dos Esqueletos vigias ("uma vez a cada 7 descansos, ignora um Assalto leve" — D-344).
 * @param {string} staffId @returns {string}
 */
export function skeletonsCooldownKey(staffId) {
  return `extra-ignore-assault:${staffId}`;
}

/**
 * Defesas inutilizadas pela Sabotagem grave, até o reparo (R-COM-40). Lê `bank.disabledDefenses`.
 * @param {object} bank @returns {string[]}
 */
export function disabledDefenses(bank) {
  return [...bank.disabledDefenses];
}

function checkMargin(margin) {
  if (typeof margin !== "number" || !Number.isFinite(margin)) {
    throw new RuleError("INVALID_MARGIN", `Margem inválida: ${margin}. Use total do teste − CD.`);
  }
}

function riskDef(c, risk) {
  const def = c.catalog.risks[risk];
  if (!def) throw new RuleError("INVALID_RISK", `Risco desconhecido: ${risk} (use baixo, medio ou alto).`);
  return def;
}

function checkComplication(c, type, severity) {
  if (!c.catalog.complications[type]) {
    throw new RuleError("INVALID_COMPLICATION", `Tipo de complicação desconhecido: ${type}.`);
  }
  if (!c.catalog.severities[severity]) {
    throw new RuleError("INVALID_COMPLICATION", `Gravidade inválida: ${severity} (use leve, media ou grave).`);
  }
}

const sevName = (c, s) => c.catalog.severities[s].name.toLowerCase();
const label = (c, type, s) => `${c.catalog.complications[type].name} ${sevName(c, s)}`;
const effectsOf = (c, type, s) => c.catalog.complications[type].severities[s].effects;

/**
 * O resultado do teste causa complicação? (R-COM-03) Só quando o teste FALHA (margem = total − CD < 0);
 * um teste bem-sucedido nunca gera complicação, qualquer que seja o risco.
 * @param {string} risk @param {number} margin @param {{catalog?:object}} [ctx] @returns {boolean}
 */
export function complicationTrigger(risk, margin, ctx) {
  const c = withDefaults(ctx);
  checkMargin(margin);
  riskDef(c, risk);
  return margin < 0;
}

/**
 * Gravidade pela falha (R-COM-05, R-COM-06): falhou por 1–2 leve, 3–4 média, 5+ grave, limitada à
 * gravidade máxima do risco. Sucesso (margem ≥ 0) → null (não há complicação).
 * @param {number} margin total − CD @param {string} risk @param {{catalog?:object}} [ctx] @returns {string|null}
 */
export function baseSeverity(margin, risk, ctx) {
  const c = withDefaults(ctx);
  checkMargin(margin);
  const max = riskDef(c, risk).maxSeverity;
  if (margin >= 0) return null;
  const failBy = -margin;
  const row = c.catalog.severityByFailure.find((r) => r.maxFailBy === null || failBy <= r.maxFailBy);
  const order = c.catalog.severityOrder;
  return order[Math.min(order.indexOf(row.severity), order.indexOf(max))];
}

/**
 * Tabela do d8 de complicação para a interface (`meta.table` — ARQUITETURA v1.1): as 8 linhas, cada uma com
 * os 3 graus (texto completo do PDF).
 * @param {{catalog?:object}} [ctx]
 * @returns {{title:string, rows:{range:number[], label:string, detail:string,
 *   grades:{severity:string, name:string, text:string}[]}[]}}
 */
export function complicationTypeTable(ctx) {
  const c = withDefaults(ctx);
  return {
    title: "Tipo de complicação (d8)",
    rows: c.catalog.complicationOrder.map((id, i) => {
      const def = c.catalog.complications[id];
      const grades = c.catalog.severityOrder.map((s) => ({ severity: s, name: c.catalog.severities[s].name, text: def.severities[s].text }));
      return { range: [i + 1, i + 1], label: def.name, detail: grades.map((g) => `${g.name}: ${g.text}`).join(" · "), grades };
    })
  };
}

/**
 * Rola o d8 do tipo de complicação (R-COM-04): 1 Calote, 2 Assalto, 3 Fiscal, 4 Corrida, 5 Revolta, 6 Fraude,
 * 7 Sabotagem, 8 Vazamento. O roller recebe `meta` { kind: "complication-type", label, table, context }.
 * @param {{catalog?:object, roller:Function}} ctx @param {object} [context] dados para a interface (negócio, gravidade)
 * @returns {Promise<{type:string, roll:number}>}
 */
export async function rollComplicationType(ctx, context = {}) {
  const c = withDefaults(ctx);
  const meta = { kind: "complication-type", label: "Tipo de complicação (d8)", table: complicationTypeTable(c), context: clone(context) };
  const { total } = await c.roller(c.catalog.complicationRules.typeDie, meta);
  const type = c.catalog.complicationOrder[total - 1];
  if (!type) throw new RuleError("INVALID_ROLL", `Resultado de d8 inválido: ${total}.`);
  return { type, roll: total };
}

/**
 * Ajustes automáticos de gravidade (ordem no cabeçalho; D-240, D-340): mudanças de grau somadas (vaga de
 * avaliador, Ouro sem nome, Vampiro, Bruxa, Automato — D-39/D-40), "se torna" (Diabo, Vampiro), Fundos do
 * templo (D-117) e "ignora" (Modron escriba, Dragonete, Fantasma do notário). Não usa módulos (escolha do Mestre).
 * @param {object} bank @param {{type:string, severity:string}} complication @param {{catalog?:object}} [ctx]
 * @returns {{type:string, base:string, severity:string|null, ignored:boolean, ignoredBy:string|null,
 *   steps:{source:string, kind:string, delta?:number, text:string}[], reminders:string[]}}
 */
export function adjustSeverity(bank, { type, severity } = {}, ctx) {
  const c = withDefaults(ctx);
  checkComplication(c, type, severity);
  const typeName = c.catalog.complications[type].name;
  const order = c.catalog.severityOrder;
  const steps = [];
  const reminders = [];
  const extras = extraordinaryOf(bank, c);
  const key = SHIFT_KEYS[type];
  let shift = 0;
  const add = (source, delta, text) => {
    shift += delta;
    steps.push({ source, kind: "shift", delta, text });
  };
  const vac = vacancyEffects(bank, c)[key] ?? 0;
  if (vac) add("vaga-avaliador", vac, `Vaga de avaliador: ${typeName} um grau mais grave.`);
  for (const e of extras) {
    const delta = e.effects[key];
    if (delta) add(e.id, delta, `${e.name}: ${typeName} um grau ${delta > 0 ? "mais" : "menos"} grave.`);
  }
  const clients = clientSeverityShifts(bank, c);
  if (type === "fiscal" && clients.fiscal) {
    const texts = clients.sources.filter((s) => s.kind === "fiscal").map((s) => s.text);
    add("clientes", clients.fiscal, texts.join(" "));
    reminders.push(...clientReminders(bank, c).filter((r) => r.kind === "dangerous-owner").map((r) => r.text));
  }
  const base = { type, base: severity, steps, reminders };
  const index = order.indexOf(severity) + shift;
  if (index < 0) {
    steps.push({ source: "D-40", kind: "ignore", text: `${typeName} leve um grau menos grave: a complicação é ignorada.` });
    return { ...base, severity: null, ignored: true, ignoredBy: "D-40" };
  }
  let final = order[Math.min(index, order.length - 1)];
  for (const e of extras) {
    for (const change of e.effects.severityChanges ?? []) {
      if (change.type !== type || change.from !== final) continue;
      steps.push({
        source: e.id, kind: "change", from: final, to: change.to,
        text: `${e.name}: ${typeName} ${sevName(c, final)} se torna ${sevName(c, change.to)}.`
      });
      final = change.to;
    }
  }
  if (type === "corrida" && final === "grave" && clients.corridaGraveToMedia) {
    final = "media";
    const texts = clients.sources.filter((s) => s.kind === "corrida").map((s) => s.text);
    steps.push({ source: "clientes", kind: "grave-to-media", text: texts.join(" ") });
  }
  const ignorer = extras.find((e) => (type === "fraude" && e.effects.ignoreFraud) ||
    (type === "fiscal" && e.effects.ignoreFiscalUpTo && order.indexOf(final) <= order.indexOf(e.effects.ignoreFiscalUpTo)));
  if (ignorer) {
    steps.push({ source: ignorer.id, kind: "ignore", text: `${ignorer.name} ignora ${typeName} ${sevName(c, final)}.` });
    return { ...base, severity: final, ignored: true, ignoredBy: ignorer.id };
  }
  return { ...base, severity: final, ignored: false, ignoredBy: null };
}

/**
 * Fator de redução das perdas do tipo (D-41, D-138, D-341): em cada função vale a maior redução (roleBenefit;
 * para a Sabotagem, a maior entre os extraordinários da função — Anjo), e funções diferentes multiplicam.
 */
function reductionOf(bank, type, c) {
  const key = REDUCTION_KEYS[type];
  if (!key) return { factor: 1, reduction: 0 };
  let factor = 1;
  for (const role of c.catalog.roleOrder) {
    const rb = roleBenefit(bank, role, c);
    const value = typeof rb[key] === "number" ? rb[key] : Math.max(0, ...rb.extraordinary.map((e) => e.effects[key] ?? 0));
    factor *= 1 - value;
  }
  return { factor, reduction: 1 - factor };
}

/** Perda bruta de um negócio (antes das reduções): % do capital ou valor de uma folha. */
function rawLoss(bank, entry, effects, c) {
  if (effects.lossPct) return entry.capital * effects.lossPct;
  if (effects.lossPayroll) return payroll(bank, c);
  return 0;
}

function findEntry(bank, id) {
  const entry = bank.businesses.find((b) => b.id === id);
  if (!entry) throw new RuleError("NOT_FOUND", `Negócio em andamento não encontrado: ${id}.`);
  return entry;
}

/** Normaliza o pedido: negócio de origem e negócios afetados (D-243). */
function normalize(bank, spec) {
  const { businessId = null, businessIds, type, severity, source = "complicação" } = spec ?? {};
  if (businessId !== null) {
    findEntry(bank, businessId);
    return { origin: businessId, affected: [businessId], type, severity, source };
  }
  const listed = Array.isArray(businessIds) && businessIds.length > 0;
  const ids = listed ? businessIds : bank.businesses.map((b) => b.id);
  const affected = ids.filter((id) => bank.businesses.some((b) => b.id === id));
  const origin = listed && businessIds.length === 1 && affected.length === 1 ? affected[0] : null;
  return { origin, affected, type, severity, source };
}

/** Prévia das perdas em ouro por negócio, com as reduções das funções e sem o Fundo. null = depende de rolagem/escolha. */
function previewLoss(bank, req, severity, c) {
  const effects = effectsOf(c, req.type, severity);
  if (!effects.lossPct && !effects.lossPayroll) return null;
  const { factor } = reductionOf(bank, req.type, c);
  const perBusiness = req.affected.map((id) => {
    const entry = findEntry(bank, id);
    const raw = rawLoss(bank, entry, effects, c) * factor;
    return { entryId: id, name: entry.name, raw, amount: roundPo(raw) };
  });
  return {
    raw: perBusiness.reduce((s, x) => s + x.raw, 0),
    total: perBusiness.reduce((s, x) => s + x.amount, 0),
    perBusiness: perBusiness.map(({ entryId, name, amount }) => ({ entryId, name, amount }))
  };
}

const devilOf = (bank, c) => extraordinaryOf(bank, c).find((e) => e.effects.favorOnGrave) ?? null;
const bardsOf = (bank, c) => clientPerks(bank, c).filter((p) => p.perk === PERKS.BARDS_CANCEL_CORRIDA && p.available);

/** Esqueletos vigias que podem ignorar esta complicação agora (R-EXT-57; D-344). */
function skeletonsOf(bank, type, severity, c) {
  return extraordinaryOf(bank, c)
    .filter((e) => e.effects.ignoreAssaultOncePer && type === "assalto" && severity === e.effects.ignoreAssaultOncePer.severity)
    .map((e) => ({ staffId: e.staffId, id: e.id, name: e.name, every: e.effects.ignoreAssaultOncePer.everyRests }))
    .filter((e) => canUse(bank, skeletonsCooldownKey(e.staffId), e.every));
}

/** Defesas instaladas que ainda podem ser inutilizadas (não estão inutilizadas — D-342). */
function usableDefenses(bank, c) {
  const off = new Set(disabledDefenses(bank));
  return bank.defenses.filter((id) => !off.has(id)).map((id) => ({ id, name: c.catalog.defenses[id].name, cost: c.catalog.defenses[id].cost }));
}

function choiceGroups(bank, req, adj, c) {
  const groups = [];
  if (adj.ignored) return { groups, preview: null };
  const bards = req.type === "corrida" ? bardsOf(bank, c) : [];
  if (bards.some((p) => p.queued)) return { groups, preview: null };
  const severity = adj.severity;
  const effects = effectsOf(c, req.type, severity);
  const preview = req.affected.length > 0 ? previewLoss(bank, req, severity, c) : null;
  const goldUnknown = effects.resolveAssault || effects.greatAssault || effects.choicePayPayrollOrLoseProgress;
  const lossAmount = preview ? preview.raw : goldUnknown ? null : 0;
  const mods = moduleOptions(bank, { type: req.type, severity, lossAmount, context: "complication" }, c);
  if (mods.length > 0) {
    groups.push({
      key: "modules", label: "Usar módulos (podem ser combinados)", multiple: true, required: false,
      options: mods.map((o) => ({ id: `${o.moduleId}:${o.action}`, label: o.label, value: { moduleId: o.moduleId, action: o.action } }))
    });
  }
  if (bards.length > 0) {
    groups.push({
      key: "bards", label: "Companhia de bardos", multiple: false, required: false,
      options: bards.map((p) => ({ id: p.entryId, label: `${p.name}: anular a Corrida ao balcão`, value: p.entryId }))
    });
  }
  const skeletons = skeletonsOf(bank, req.type, severity, c);
  if (skeletons.length > 0) {
    groups.push({
      key: "skeletons", label: "Esqueletos vigias (uma vez a cada 7 descansos)", multiple: false, required: false,
      options: skeletons.map((e) => ({ id: e.staffId, label: `${e.name}: ignorar o Assalto leve`, value: e.staffId }))
    });
  }
  if (effects.choicePayPayrollOrLoseProgress) {
    groups.push({
      key: "revoltaLeve", label: "Revolta leve (escolha do Mestre)", multiple: false, required: true,
      options: [
        { id: "payroll", label: `Pagar uma folha extra (${payroll(bank, c)} po)`, value: "payroll" },
        { id: "progress", label: "Perder 1 ponto de progresso", value: "progress" }
      ]
    });
  }
  if (effects.resolveAssault || effects.greatAssault) {
    const prompt = assaultPrompt(bank, { great: effects.greatAssault === true, source: "complication" }, c);
    groups.push({
      key: "assault", label: prompt.prompt, multiple: false, required: true,
      options: prompt.options.map((o) => ({ ...o, value: o.id }))
    });
  }
  const defenses = effects.disableDefense ? usableDefenses(bank, c) : [];
  if (defenses.length > 0) {
    groups.push({
      key: "disableDefense", label: "Sabotagem: defesa inutilizada até o reparo (escolha do Mestre)", multiple: false, required: true,
      options: defenses.map((d) => ({ id: d.id, label: d.name, value: d.id }))
    });
  }
  const devil = severity === "grave" ? devilOf(bank, c) : null;
  if (devil) {
    groups.push({
      key: "devilFavor", label: `${devil.name} cobra um favor`, multiple: false, required: true,
      options: [
        { id: "accept", label: "Aceitar (o fundador deve um favor ao diabo)", value: "accept" },
        { id: "refuse", label: "Recusar (o contrato acaba: o diabo vai embora e o negócio é cancelado)", value: "refuse" }
      ]
    });
  }
  const extraPayroll = effects.choicePayPayrollOrLoseProgress && req.origin !== null;
  if ((preview?.total ?? 0) > 0 || extraPayroll) {
    groups.push({
      key: "payNow", label: "Perdas em ouro", multiple: false, required: false,
      options: [
        { id: "deduct", label: "Descontar na conclusão do negócio", value: false },
        { id: "pay", label: "O fundador paga agora (saldo no cofre)", value: true }
      ]
    });
  }
  return { groups, preview };
}

/**
 * Opções do Mestre antes de aplicar uma complicação: gravidade ajustada, prévia das perdas e grupos de
 * escolha (módulos — D-174; bardos; Esqueletos — D-344; Revolta leve; modo do assalto; defesa sabotada —
 * D-342; favor do Diabo — D-43; pagar na hora — D-35). `pending` (kind "complication-choice") só com escolha
 * obrigatória ou módulo/bardos/Esqueletos utilizável (D-245); "pagar na hora" sozinho não gera decisão.
 * @param {object} bank
 * @param {{businessId?:string, businessIds?:string[], type:string, severity:string, source?:string}} complication
 * @param {{catalog?:object}} [ctx]
 * @returns {{severity:string|null, ignored:boolean, adjustments:object[], lossPreview:object|null,
 *   groups:object[], needsDecision:boolean, pending:object|null}}
 */
export function complicationOptions(bank, complication, ctx) {
  const c = withDefaults(ctx);
  const req = normalize(bank, complication);
  const adj = adjustSeverity(bank, req, c);
  const { groups, preview } = choiceGroups(bank, req, adj, c);
  // D-245: "pagar agora" sozinho não interrompe; só escolha obrigatória ou cancelamento/módulo utilizável.
  const needsDecision = groups.some((g) => g.required || g.key === "modules" || g.key === "bards" || g.key === "skeletons");
  let pending = null;
  if (needsDecision) {
    const where = req.origin ? findEntry(bank, req.origin).name : req.affected.length > 0 ? "negócios em andamento" : "banco";
    const loss = preview && preview.total > 0 ? ` Perda prevista: ${preview.total} po.` : "";
    const adjText = adj.steps.length > 0 ? ` ${adj.steps.map((s) => s.text).join(" ")}` : "";
    pending = {
      id: `complication-choice-${req.type}-${req.origin ?? "banco"}-${bank.clock.rest}-${bank.ledger.length}`,
      kind: "complication-choice",
      prompt: `${label(c, req.type, adj.severity)} (${where}).${adjText}${loss} Escolha antes de aplicar.`,
      options: [{ id: "apply", label: "Aplicar com as escolhas" }],
      context: {
        request: {
          businessId: req.origin, businessIds: [...req.affected], type: req.type, severity: req.severity, source: req.source
        },
        severity: adj.severity,
        adjustments: clone(adj.steps),
        lossPreview: preview,
        groups
      }
    };
  }
  return { severity: adj.severity, ignored: adj.ignored, adjustments: adj.steps, lossPreview: preview, groups, needsDecision, pending };
}

function moduleChoices(list) {
  if (list === undefined) return [];
  if (!Array.isArray(list)) throw new RuleError("INVALID_CHOICE", "Escolha de módulos inválida: use uma lista.");
  return list.map((m) => {
    if (typeof m === "string") {
      const [moduleId, action] = m.split(":");
      return { moduleId, action };
    }
    return { moduleId: m?.moduleId, action: m?.action };
  });
}

function requireChoice(choices, key, allowed, text) {
  const value = choices[key];
  if (value === undefined) throw new RuleError("CHOICE_REQUIRED", `Falta a escolha do Mestre: ${text}.`);
  if (!allowed.includes(value)) throw new RuleError("INVALID_CHOICE", `Escolha inválida para ${text}: ${value}.`);
  return value;
}

const chosen = (value) => value !== undefined && value !== false;

/** Aplica os módulos/bardos/Esqueletos escolhidos (D-241, D-344). Devolve severidade, multiplicador de perda e se foi anulada. */
function applyChoicesBefore(bank, req, severity, choices, c) {
  let next = clone(bank);
  const events = [];
  const mods = moduleChoices(choices.modules);
  const comp = (s, lossAmount = null) => ({ type: req.type, severity: s, lossAmount, context: "complication" });
  const use = (m, s, lossAmount) => {
    const r = useModule(next, { moduleId: m.moduleId, action: m.action, complication: comp(s, lossAmount) }, c);
    next = r.bank;
    events.push(...r.events);
    return r.effect;
  };
  const skip = (list) => {
    for (const m of list) {
      events.push({ type: "module-not-used", moduleId: m.moduleId, action: m.action, text: `${m.moduleId}: não foi necessário (a complicação já foi anulada).` });
    }
  };
  if (chosen(choices.bards) && req.type !== "corrida") {
    throw new RuleError("INVALID_CHOICE", "Os bardos só anulam uma Corrida ao balcão.");
  }
  const queuedBards = req.type === "corrida" ? bardsOf(next, c).find((p) => p.queued) : null;
  const ignores = mods.filter((m) => m.action === "ignore");
  if (!queuedBards && ignores.length > 0) {
    use(ignores[0], severity);
    skip(mods.filter((m) => m !== ignores[0]));
    return { bank: next, events, severity, lossMultiplier: 1, cancelled: ignores[0].moduleId };
  }
  if (queuedBards || chosen(choices.bards)) {
    const entryId = queuedBards?.entryId ?? (typeof choices.bards === "string" ? choices.bards : bardsOf(next, c)[0]?.entryId);
    if (!entryId) throw new RuleError("PERK_UNAVAILABLE", "Não há canções dos bardos disponíveis agora.");
    const r = useClientPerk(next, entryId, PERKS.BARDS_CANCEL_CORRIDA, c);
    next = r.bank;
    events.push(...r.events);
    skip(mods);
    return { bank: next, events, severity, lossMultiplier: 1, cancelled: PERKS.BARDS_CANCEL_CORRIDA };
  }
  if (chosen(choices.skeletons)) {
    const list = skeletonsOf(next, req.type, severity, c);
    const pick = typeof choices.skeletons === "string" ? list.find((e) => e.staffId === choices.skeletons) : list[0];
    if (!pick) {
      throw new RuleError("PERK_UNAVAILABLE", "Os Esqueletos vigias só ignoram um Assalto leve, uma vez a cada 7 descansos longos.");
    }
    next = markUsed(next, skeletonsCooldownKey(pick.staffId));
    events.push({
      type: "extra-ignore-used", staffId: pick.staffId, extraordinaryId: pick.id,
      text: `${pick.name} ignoram o Assalto leve (uma vez a cada ${pick.every} descansos longos).`
    });
    skip(mods);
    return { bank: next, events, severity, lossMultiplier: 1, cancelled: pick.id };
  }
  let current = severity;
  for (const m of mods.filter((x) => x.action === "reduce-severity")) {
    const effect = use(m, current);
    if (effect.ignore) {
      skip(mods.filter((x) => x.action !== "reduce-severity"));
      return { bank: next, events, severity: current, lossMultiplier: 1, cancelled: m.moduleId };
    }
    current = effect.severity;
  }
  let lossMultiplier = 1;
  const others = mods.filter((x) => x.action !== "reduce-severity");
  if (others.length > 0) {
    const preview = req.affected.length > 0 ? previewLoss(next, req, current, c) : null;
    for (const m of others) {
      const effect = use(m, current, preview ? preview.raw : null);
      lossMultiplier *= effect.lossMultiplier;
    }
  }
  return { bank: next, events, severity: current, lossMultiplier, cancelled: null };
}

/**
 * Quantos suspeitos e quem pode ser (R-SUS-01..03; D-343): o número da linha (2 nas médias, Fraude grave e
 * Assalto grave; 3 nas demais graves), 2 no nível 1, limitado aos funcionários ativos fora da investigação.
 */
function suspectsSpec(bank, effects, c) {
  const rules = c.catalog.complicationRules.suspects;
  const candidates = activeStaff(bank).filter((s) => s.role !== "investigador")
    .map((s) => ({ staffId: s.id, name: s.name, role: s.role, extraordinaryId: s.extraordinaryId }));
  const wanted = bank.level <= 1 ? rules.level1Always : effects.suspects;
  const include = effects.suspectsInclude ?? null;
  const mustInclude = include === null ? null : include.length === 1 ? include[0] : [...include];
  return { count: Math.min(wanted, candidates.length), wanted, mustInclude, candidates };
}

function mustIncludeText(c, mustInclude) {
  if (mustInclude === null) return "";
  const names = [mustInclude].flat().map((r) => c.catalog.roles[r].name.toLowerCase());
  return ` (um deles ${names.join(" ou ")})`;
}

/** Núcleo da aplicação (pedido já normalizado). */
async function run(bank, req, choices, c) {
  if (choices === null || typeof choices !== "object") {
    throw new RuleError("INVALID_CHOICE", "As escolhas devem ser um objeto (use {} para nenhuma).");
  }
  const adj = adjustSeverity(bank, req, c);
  const typeName = c.catalog.complications[req.type].name;
  const where = req.origin ? findEntry(bank, req.origin).name : req.affected.length > 0
    ? req.affected.map((id) => findEntry(bank, id).name).join(", ")
    : "sem negócio em andamento";
  const events = [{
    type: "complication",
    complication: req.type,
    base: req.severity,
    severity: adj.severity,
    businessIds: [...req.affected],
    source: req.source,
    text: `Complicação: ${label(c, req.type, req.severity)} (${where}).`
  }];
  for (const s of adj.steps) events.push({ type: "complication-adjusted", source: s.source, kind: s.kind, text: s.text });
  for (const r of adj.reminders) events.push({ type: "complication-reminder", text: r });
  const result = {
    type: req.type, base: req.severity, severity: adj.severity, ignored: adj.ignored, ignoredBy: adj.ignoredBy,
    businessIds: [...req.affected], losses: [], lossMultiplier: 1, cancelledBusinessIds: [], assault: null,
    disabledDefense: null, suspects: null
  };
  if (adj.ignored) {
    events.push({ type: "complication-ignored", complication: req.type, by: adj.ignoredBy, text: `${typeName}: a complicação é ignorada.` });
    return { bank: clone(bank), events, pending: [], result };
  }
  const before = applyChoicesBefore(bank, req, adj.severity, choices, c);
  let next = before.bank;
  events.push(...before.events);
  const severity = before.severity;
  result.severity = severity;
  result.lossMultiplier = before.lossMultiplier;
  if (before.cancelled) {
    result.ignored = true;
    result.ignoredBy = before.cancelled;
    events.push({ type: "complication-ignored", complication: req.type, by: before.cancelled, text: `${typeName}: a complicação é anulada.` });
    return { bank: next, events, pending: [], result };
  }
  const effects = effectsOf(c, req.type, severity);
  const devil = severity === "grave" ? devilOf(next, c) : null;
  const favor = devil ? requireChoice(choices, "devilFavor", ["accept", "refuse"], "favor do Diabo contratual") : null;
  const assaultMode = effects.resolveAssault || effects.greatAssault
    ? requireChoice(choices, "assault", ASSAULT_MODES, "como resolver o assalto")
    : null;
  const revolta = effects.choicePayPayrollOrLoseProgress
    ? requireChoice(choices, "revoltaLeve", ["payroll", "progress"], "folha extra ou 1 ponto de progresso")
    : null;
  const defenses = effects.disableDefense ? usableDefenses(next, c) : [];
  const disableId = defenses.length > 0
    ? requireChoice(choices, "disableDefense", defenses.map((d) => d.id), "defesa inutilizada pela Sabotagem")
    : null;
  const payNow = choices.payNow === true;
  const sourceText = label(c, req.type, severity);
  const pending = [];
  const merge = (r) => {
    next = r.bank;
    events.push(...r.events);
    pending.push(...r.pending);
    return r;
  };
  if (severity !== adj.severity) {
    events.push({ type: "complication-adjusted", source: "modulo", kind: "shift", text: `Agora: ${sourceText}.` });
  }
  if (req.affected.length === 0 && (effects.lossPct || effects.lossPayroll || effects.nextTestDisadvantage ||
    effects.noProfit || effects.progressLoss || effects.loseAllProgress)) {
    events.push({ type: "complication-no-business", text: "Não há negócio em andamento: as perdas e os efeitos sobre negócios não se aplicam." });
  }
  // Perdas em ouro e efeitos por negócio.
  const red = reductionOf(next, req.type, c);
  for (const id of req.affected) {
    const entry = findEntry(next, id);
    const raw = rawLoss(next, entry, effects, c);
    if (raw > 0) {
      const amount = roundPo(raw * red.factor * before.lossMultiplier);
      const r = merge(addBusinessLoss(next, id, amount, { payNow, source: sourceText }, c));
      result.losses.push({ entryId: id, raw, reduction: red.reduction, lossMultiplier: before.lossMultiplier, amount, applied: r.applied });
    }
    if (effects.noProfit) {
      merge(setBusinessFlag(next, id, "noProfit", true));
      events.push({ type: "business-no-profit", entryId: id, text: `${entry.name} não vai gerar lucro (continua até o fim — D-36).` });
    }
    if (effects.progressLoss) merge(loseProgress(next, id, effects.progressLoss));
    if (effects.loseAllProgress) merge(resetProgress(next, id));
    if (effects.nextTestDisadvantage) {
      merge(setBusinessFlag(next, id, "nextTestDisadvantage", true));
      events.push({ type: "business-next-test-disadvantage", entryId: id, text: `${entry.name}: o próximo teste tem desvantagem.` });
    }
    if (revolta === "progress") merge(loseProgress(next, id, 1));
  }
  // Efeitos do banco.
  if (revolta === "payroll") {
    const amount = roundPo(payroll(next, c) * before.lossMultiplier);
    if (req.origin !== null) {
      const r = merge(addBusinessLoss(next, req.origin, amount, { payNow, source: `${sourceText}: folha extra` }, c));
      result.losses.push({ entryId: req.origin, raw: amount, reduction: 0, lossMultiplier: before.lossMultiplier, amount, applied: r.applied });
    } else if (amount > 0) {
      merge(pay(next, amount, { reason: `${sourceText}: folha extra`, type: "folha" }, c));
    }
  }
  if (effects.skipTests) {
    const until = next.clock.rest + effects.skipTests;
    for (const b of next.businesses) {
      merge(setBusinessFlag(next, b.id, "skipTestsUntilRest", Math.max(b.flags.skipTestsUntilRest ?? until, until)));
    }
    events.push({
      type: "business-tests-skipped", untilRest: until, businessIds: next.businesses.map((b) => b.id),
      text: `Revolta da equipe: nenhum negócio é testado até o descanso ${until} (inclusive).`
    });
  }
  if (effects.depositsNoIncomeRests) {
    // R-EXT-11: com o Vampiro banqueiro o pânico dura 28 descansos (panicRests), em vez de 14.
    const rests = Math.max(effects.depositsNoIncomeRests, ...extraordinaryOf(next, c).map((e) => e.effects.panicRests ?? 0));
    merge(startPanic(next, c, { rests }));
  }
  if (disableId !== null) {
    const def = defenses.find((d) => d.id === disableId);
    const rule = effects.disableDefense;
    next.disabledDefenses = [...disabledDefenses(next), disableId];
    result.disabledDefense = disableId;
    events.push({
      type: "defense-disabled", defenseId: disableId,
      text: `${def.name} fica inutilizada (não soma Segurança) até ser reparada: ${rule.repairRests} descanso longo e ` +
        `${roundPo(def.cost * rule.repairCostFraction)} po (metade do custo).`
    });
  } else if (effects.disableDefense) {
    for (const b of next.businesses) merge(loseProgress(next, b.id, effects.noDefenseProgressLossAll));
    events.push({
      type: "sabotage-no-defense", businessIds: next.businesses.map((b) => b.id),
      text: `Não há defesa para inutilizar: cada negócio em andamento perde ${effects.noDefenseProgressLossAll} ponto de progresso.`
    });
  }
  let assaultLoss = 0;
  let lossPending = false;
  if (assaultMode === "narrate") {
    lossPending = true;
    const half = before.lossMultiplier < 1 ? ` As perdas são multiplicadas por ${before.lossMultiplier} (módulo).` : "";
    events.push({
      type: "assault-narrate", great: effects.greatAssault === true, source: "complication", lossMultiplier: before.lossMultiplier,
      text: `Transforme ${effects.greatAssault ? "o grande assalto" : "o assalto"} em cena (ficha do assalto narrado).${half}`
    });
  } else if (assaultMode) {
    const r = merge(await resolveAssault(next, {
      great: effects.greatAssault === true,
      source: "complication",
      useBeggarWarning: assaultMode === "roll-beggar",
      reroll: choices.assaultReroll,
      lossMultiplier: before.lossMultiplier
    }, c));
    result.assault = { roll: r.roll, losses: r.losses };
    if (r.losses) assaultLoss = r.losses.total;
    else lossPending = !r.roll.success;
  }
  for (const e of extraordinaryOf(next, c).filter((x) => (x.effects.sentimentalObjectOn ?? []).includes(severity))) {
    const text = `${e.name} cobra um objeto de valor sentimental (${sourceText}).`;
    events.push({ type: "sentimental-object", entryId: req.origin, source: e.id, staffId: e.staffId, text });
    pending.push({
      id: `sentimental-${req.type}-${req.origin ?? "banco"}-${e.staffId}-${next.clock.rest}-${next.ledger.length}`,
      kind: "sentimental-object",
      prompt: `${text} O fundador entrega o objeto (a critério do Mestre).`,
      options: [{ id: "ok", label: "Entendido" }],
      context: { entryId: req.origin, staffId: e.staffId, complication: { type: req.type, severity } }
    });
  }
  if (favor === "accept") {
    events.push({ type: "devil-favor", staffId: devil.staffId, accepted: true, text: `${devil.name} cobra um favor: o fundador lhe deve um favor (a critério do Mestre).` });
  } else if (favor === "refuse") {
    events.push({ type: "devil-favor", staffId: devil.staffId, accepted: false, text: `O fundador recusa o favor: o contrato com ${devil.name} acaba.` });
    merge(removeStaff(next, devil.staffId, "saida", {}, c));
    if (req.origin !== null && next.businesses.some((b) => b.id === req.origin)) {
      merge(cancelBusiness(next, req.origin, { reason: `favor de ${devil.name} recusado` }, c));
      result.cancelledBusinessIds.push(req.origin);
    }
  }
  if (effects.suspects) {
    const spec = suspectsSpec(next, effects, c);
    result.suspects = { count: spec.count, mustInclude: spec.mustInclude };
    if (spec.count === 0) {
      events.push({ type: "suspects-none", text: `${sourceText}: não há funcionários para ficarem sob suspeita.` });
    } else {
      const loss = result.losses.reduce((s, l) => s + l.applied, 0) + assaultLoss;
      const text = `${sourceText}: ${spec.count} funcionário(s) passam a ser suspeitos${mustIncludeText(c, spec.mustInclude)}.`;
      events.push({ type: "suspects-required", count: spec.count, mustInclude: spec.mustInclude, text });
      pending.push({
        id: `open-case-${req.type}-${req.origin ?? "banco"}-${next.clock.rest}-${next.ledger.length}`,
        kind: "open-case",
        prompt: `${text} O Mestre escolhe os suspeitos, e um caso é aberto (eles continuam trabalhando).`,
        options: [{ id: "open", label: "Abrir o caso" }],
        context: {
          complication: { type: req.type, base: req.severity, severity },
          businessId: req.origin,
          businessIds: [...req.affected],
          loss,
          lossPending,
          count: spec.count,
          wanted: spec.wanted,
          mustInclude: spec.mustInclude,
          candidates: spec.candidates,
          source: req.source
        }
      });
    }
  }
  return { bank: next, events, pending, result };
}

/**
 * Aplica uma complicação (R-COM-07..R-COM-43): ajustes de grau, escolhas do Mestre, perdas e efeitos.
 * `businessId` = negócio da complicação; sem ele, `businessIds` ou todos os negócios em andamento (D-243).
 * Escolhas obrigatórias que faltarem → CHOICE_REQUIRED (veja complicationOptions).
 * @param {object} bank
 * @param {{businessId?:string, businessIds?:string[], type:string, severity:string, choices?:object, source?:string}} args
 * @param {{catalog?:object, roller?:Function}} ctx
 * @returns {Promise<{bank:object, events:object[], pending:object[], result:object}>}
 */
export async function applyComplication(bank, args, ctx) {
  const c = withDefaults(ctx);
  const req = normalize(bank, args);
  return run(bank, req, args?.choices === undefined ? {} : args.choices, c);
}

/**
 * Resolve uma pendência de complicação: "complication" (folha não paga — D-34, Mímico, Esqueletos — D-226)
 * ou "complication-choice" (desta área). Sem `choices` e com decisões a tomar, devolve a pendência
 * "complication-choice" sem aplicar (result null).
 * @param {object} bank @param {object} pending @param {object} [choices] @param {{catalog?:object, roller?:Function}} ctx
 * @returns {Promise<{bank:object, events:object[], pending:object[], result:object|null}>}
 */
export async function resolvePendingComplication(bank, pending, choices, ctx) {
  const c = withDefaults(ctx);
  let spec;
  if (pending?.kind === "complication") {
    const context = pending.context ?? {};
    spec = {
      businessIds: context.businessIds,
      type: context.complication?.type,
      severity: context.complication?.severity,
      source: context.source ?? context.cause ?? "complicação"
    };
  } else if (pending?.kind === "complication-choice") {
    spec = clone(pending.context.request);
  } else {
    throw new RuleError("INVALID_PENDING", `Pendência que não é de complicação: ${pending?.kind}.`);
  }
  if (choices === undefined) {
    const options = complicationOptions(bank, spec, c);
    if (options.needsDecision) return { bank: clone(bank), events: [], pending: [options.pending], result: null };
  }
  return run(bank, normalize(bank, spec), choices ?? {}, c);
}

/**
 * Conveniência para o motor, depois de businessTest (D-206): só um teste que FALHOU gera complicação
 * (R-COM-03) → gravidade pela falha e pelo risco → d8 (meta "complication-type") → opções. Sem `choices` e
 * com decisões, devolve a pendência "complication-choice" e NÃO aplica (reenvie com
 * resolvePendingComplication). O progresso do teste não é desfeito.
 * @param {object} bank @param {string} businessId @param {{tested:boolean, margin:number|null}} test
 * @param {{catalog?:object, roller:Function}} ctx @param {object} [choices]
 * @returns {Promise<{bank:object, events:object[], pending:object[], complication:object|null, result:object|null}>}
 */
export async function checkAndResolve(bank, businessId, test, ctx, choices) {
  const c = withDefaults(ctx);
  const entry = findEntry(bank, businessId);
  if (!test?.tested || typeof test.margin !== "number" || !complicationTrigger(entry.risk, test.margin, c)) {
    return { bank: clone(bank), events: [], pending: [], complication: null, result: null };
  }
  const severity = baseSeverity(test.margin, entry.risk, c);
  const failBy = -test.margin;
  const { type, roll } = await rollComplicationType(c, { businessId, businessName: entry.name, risk: entry.risk, failBy, severity });
  const risk = riskDef(c, entry.risk);
  const complication = { type, severity, roll, businessId };
  const header = {
    type: "complication-triggered", entryId: businessId, risk: entry.risk, margin: test.margin, failBy, roll, complication: type, severity,
    text: `${entry.name}: o teste falhou por ${failBy} (risco ${risk.name.toLowerCase()}, no máximo ${sevName(c, risk.maxSeverity)}). ` +
      `d8 = ${roll}: ${label(c, type, severity)}.`
  };
  const spec = { businessId, type, severity, source: "business-test" };
  if (choices === undefined) {
    const options = complicationOptions(bank, spec, c);
    if (options.needsDecision) {
      return { bank: clone(bank), events: [header], pending: [options.pending], complication, result: null };
    }
  }
  const out = await run(bank, normalize(bank, spec), choices ?? {}, c);
  return { ...out, events: [header, ...out.events], complication };
}

/**
 * Reparo de uma defesa inutilizada pela Sabotagem grave (R-COM-40; D-315): obra "defense" com `data.repair`,
 * 1 descanso longo e metade do custo da defesa na tabela (roundPo). Concluída por completeDefenseWork.
 * @param {object} bank @param {string} defenseId @param {{catalog?:object}} [ctx]
 * @param {object|null} [payOpts] opções de pay() (funds.mjs); null = não paga aqui
 * @returns {{bank:object, events:object[], pending:object[], item:object}}
 * @throws {RuleError} NOT_DISABLED, REPAIR_IN_PROGRESS (+ os de pay())
 */
export function repairDefense(bank, defenseId, ctx, payOpts = { source: "vault" }) {
  const c = withDefaults(ctx);
  if (!disabledDefenses(bank).includes(defenseId) || !bank.defenses.includes(defenseId)) {
    throw new RuleError("NOT_DISABLED", `A defesa ${defenseId} não está inutilizada.`);
  }
  if (bank.construction.some((x) => x.kind === "defense" && x.targetId === defenseId)) {
    throw new RuleError("REPAIR_IN_PROGRESS", "O reparo desta defesa já está em andamento.");
  }
  const def = c.catalog.defenses[defenseId];
  const rule = c.catalog.complications.sabotagem.severities.grave.effects.disableDefense;
  const cost = roundPo(def.cost * rule.repairCostFraction);
  const payment = payOpts ? { type: "reparo", reason: `Reparo: ${def.name}`, ...payOpts } : null;
  const started = startConstruction(
    bank,
    { kind: "defense", targetId: def.id, rests: rule.repairRests, cost, data: { name: `Reparo: ${def.name}`, repair: true } },
    c,
    payment
  );
  started.events.push({
    type: "defense-repair-started", defenseId: def.id, cost,
    text: `Reparo de ${def.name}: ${cost} po, pronto no descanso ${started.item.readyAtRest}.`
  });
  return started;
}

/**
 * Conclui uma obra "defense": reparo (data.repair — tira a defesa de disabledDefenses) ou instalação
 * (completeDefense de security.mjs). É a função que o motor usa para as obras "defense".
 * @param {object} bank @param {object} item @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function completeDefenseWork(bank, item, ctx) {
  const c = withDefaults(ctx);
  if (item?.kind !== "defense" || item.data?.repair !== true) return completeDefense(bank, item, c);
  const next = clone(bank);
  next.construction = next.construction.filter((x) => x.id !== item.id);
  next.disabledDefenses = disabledDefenses(next).filter((id) => id !== item.targetId);
  const def = c.catalog.defenses[item.targetId];
  if (!next.defenses.includes(item.targetId)) {
    // D-363: a defesa saiu durante o reparo (retirada ou trocada por outra fechadura); sem reembolso (D-123).
    return {
      bank: next,
      events: [{ type: "defense-repair-moot", defenseId: item.targetId, text: `Reparo concluído, mas ${def.name} não está mais instalada (sem reembolso).` }],
      pending: []
    };
  }
  return {
    bank: next,
    events: [{ type: "defense-repaired", defenseId: item.targetId, text: `Defesa reparada: ${def.name} volta a somar Segurança.` }],
    pending: []
  };
}
