/**
 * Complicações dos negócios: gatilho pelo risco, tipo (d6), gravidade, ajustes de grau, opções do Mestre
 * (módulos, bardos, Revolta leve, favor do Diabo, modo do assalto, pagar na hora) e aplicação dos efeitos.
 * Fonte: PDF p.6 ("Complicações", "Módulos"), p.1–2 (vaga de avaliador, extraordinários), p.5 (clientes);
 * D-29, D-34..D-41, D-43, D-46, D-113, D-117, D-138, D-170, D-174, D-206, D-226, D-240..D-246.
 *
 * Gravidade (D-240), nesta ordem:
 *   1. pela margem do teste (leve ≥ 0; média −1..−4; grave ≤ −5), limitada à gravidade máxima do risco;
 *   2. mudanças de grau SOMADAS (+1 e −1 se anulam): vaga de avaliador (Calote/Fraude +1), Vampiro
 *      (Corrida +1), Ouro sem nome (Fiscal +1), Automato (Fraude −1), Bruxa (Calote −1). O resultado pode
 *      passar do máximo do risco (D-39), até grave; abaixo de leve = ignorada (D-40);
 *   3. Fundos do templo: Corrida grave vira média (D-117);
 *   4. "ignora": Modron e Dragonete (Fraude), Fantasma do notário (Fiscal leve e médio, na gravidade final);
 *   5. escolhas do Mestre (D-241): um só cancelamento é gasto (módulo "ignorar" na ordem dada, depois os
 *      bardos); senão "reduzir gravidade" (Cobradores) e por fim "metade da perda" (Fundo da Guilda).
 * Perdas (D-242): % do capital do negócio (ou o valor de uma folha) × (1 − redução da função) × Fundo
 *   (multiplicam — D-41), arredondadas uma vez (roundPo). Redução da função = roleBenefit (D-138: dentro da
 *   função vale a maior, p.ex. escriba Mestre e Diabrete = metade, não um quarto). Registradas com
 *   addBusinessLoss (teto = capital; descontadas na conclusão, ou pagas na hora com `payNow` — D-35).
 * Negócios afetados (D-243): `businessId` → só ele (perdas e efeitos do negócio); pendência com
 *   `businessIds` → cada um deles (folha não paga — D-34; Mímico); sem negócio (Esqueletos — D-226) →
 *   todos os negócios em andamento; sem negócios em andamento, só valem os efeitos do banco. A Revolta
 *   média/grave suspende os testes de TODOS os negócios em andamento (D-38).
 *
 * Escolhas (`choices`, chaves = `key` dos grupos da pendência; valor = `value` da opção escolhida):
 *   modules ....... [{ moduleId, action }] (ou "moduleId:action") — módulos usados (D-174)
 *   bards ......... true ou id da entrada da Companhia de bardos — anula a Corrida (1×/15)
 *   revoltaLeve ... "payroll" (folha extra) | "progress" (perde 1 ponto de progresso)  (obrigatória)
 *   devilFavor .... "accept" | "refuse" (Diabo contratual, complicação grave aplicada)  (obrigatória)
 *   assault ....... "roll" | "roll-beggar" | "narrate" (Assalto médio/grave)            (obrigatória)
 *   assaultReroll . repassado a resolveAssault como `reroll` (Mural dos Procurados — D-222)
 *   payNow ........ true = o fundador paga as perdas na hora (padrão: descontar na conclusão — D-35)
 *
 * API — consultas
 *   complicationTrigger(risk, margin, ctx) → boolean                        (R-COM-03, D-113)
 *   baseSeverity(margin, risk, ctx) → "leve"|"media"|"grave"                (R-COM-05/06)
 *   adjustSeverity(bank, { type, severity }, ctx) → { type, base, severity, ignored, ignoredBy, steps, reminders }
 *   complicationOptions(bank, { businessId?, businessIds?, type, severity, source? }, ctx)
 *       → { severity, ignored, adjustments, lossPreview, groups, needsDecision, pending }
 *
 * API — operações ({ bank, events, pending, ... })
 *   async rollComplicationType(ctx) → { type, roll }
 *   async applyComplication(bank, { businessId?, businessIds?, type, severity, choices, source? }, ctx) → { ..., result }
 *   async resolvePendingComplication(bank, pending, choices, ctx) → { ..., result }
 *       pendência "complication" (F08/F11) ou "complication-choice" (desta área). Sem `choices`: se houver
 *       decisões, devolve a pendência "complication-choice" (result null) sem aplicar.
 *   async checkAndResolve(bank, businessId, test, ctx, choices) → { ..., complication, result }
 *       para o motor (F13), depois de businessTest e antes de completeBusiness (D-206). Sem `choices` e com
 *       decisões: devolve a pendência (o d6 já rolado fica em context.request); reenvie com
 *       resolvePendingComplication(bank, pending, choices, ctx). Com `choices`: aplica direto.
 *
 * Pendência criada: "complication-choice" { context: { request, severity, adjustments, lossPreview, groups } }
 *   groups: [{ key, label, multiple, required, options: [{ id, label, value }] }].
 * Códigos de erro: INVALID_RISK, INVALID_MARGIN, INVALID_COMPLICATION, INVALID_ROLL, INVALID_PENDING,
 *   INVALID_CHOICE, CHOICE_REQUIRED, NOT_FOUND (+ os de business.mjs, modules.mjs, clients.mjs, assault.mjs,
 *   staff.mjs e funds.mjs).
 */
import { RuleError, clone, roundPo } from "./util.mjs";
import { withDefaults } from "./state.mjs";
import { pay } from "./funds.mjs";
import { addBusinessLoss, setBusinessFlag, loseProgress, resetProgress, cancelBusiness } from "./business.mjs";
import { vacancyEffects, roleBenefit, extraordinaryOf, payroll, setSuspect, removeStaff, activeStaff } from "./staff.mjs";
import { clientSeverityShifts, clientPerks, clientReminders, useClientPerk, PERKS } from "./clients.mjs";
import { moduleOptions, useModule } from "./modules.mjs";
import { startPanic } from "./deposits.mjs";
import { assaultPrompt, resolveAssault } from "./assault.mjs";

/** Chave de efeito "um grau mais/menos grave" por tipo (vagas e extraordinários). */
const SHIFT_KEYS = Object.freeze({
  calote: "calotSeverityShift",
  fraude: "fraudSeverityShift",
  corrida: "corridaSeverityShift",
  fiscal: "fiscalSeverityShift"
});

/** Redução de perda por tipo: [função, chave do benefício] (R-FUN-04, R-FUN-06). */
const REDUCTIONS = Object.freeze({
  fiscal: ["escriba", "fiscalLossReduction"],
  calote: ["avaliador", "calotLossReduction"],
  fraude: ["avaliador", "fraudLossReduction"]
});

const ASSAULT_MODES = Object.freeze(["roll", "roll-beggar", "narrate"]);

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
 * O resultado do teste causa complicação? (R-COM-03, D-113) baixo: margem < 0; médio: margem < 2;
 * alto: margem < 5. Margem = total − CD.
 * @param {string} risk @param {number} margin @param {{catalog?:object}} [ctx] @returns {boolean}
 */
export function complicationTrigger(risk, margin, ctx) {
  const c = withDefaults(ctx);
  checkMargin(margin);
  return margin < riskDef(c, risk).triggerMarginBelow;
}

/**
 * Gravidade pelo resultado (R-COM-05, R-COM-06): leve se igualou/superou a CD, média se falhou por 4 ou
 * menos, grave se falhou por 5 ou mais — limitada à gravidade máxima do risco.
 * @param {number} margin @param {string} risk @param {{catalog?:object}} [ctx] @returns {string}
 */
export function baseSeverity(margin, risk, ctx) {
  const c = withDefaults(ctx);
  checkMargin(margin);
  const max = riskDef(c, risk).maxSeverity;
  const row = c.catalog.severityByResult.find((r) => r.minMargin === null || margin >= r.minMargin);
  const order = c.catalog.severityOrder;
  return order[Math.min(order.indexOf(row.severity), order.indexOf(max))];
}

/**
 * Rola o d6 do tipo de complicação (R-COM-04): 1 Calote, 2 Assalto, 3 Fiscal, 4 Corrida, 5 Revolta, 6 Fraude.
 * @param {{catalog?:object, roller:Function}} ctx @returns {Promise<{type:string, roll:number}>}
 */
export async function rollComplicationType(ctx) {
  const c = withDefaults(ctx);
  const { total } = await c.roller(c.catalog.complicationRules.die);
  const type = c.catalog.complicationOrder[total - 1];
  if (!type) throw new RuleError("INVALID_ROLL", `Resultado de d6 inválido: ${total}.`);
  return { type, roll: total };
}

/**
 * Ajustes automáticos de gravidade (ordem na D-240): mudanças de grau somadas (vaga de avaliador, Vampiro,
 * Ouro sem nome, Automato, Bruxa — D-39/D-40), Fundos do templo (D-117) e "ignora" (Modron, Dragonete,
 * Fantasma do notário). Não usa módulos (escolha do Mestre).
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

/** Fator de redução da função para o tipo (D-41, D-138): 1 − maior redução da função. */
function reductionOf(bank, type, c) {
  const spec = REDUCTIONS[type];
  if (!spec) return { factor: 1, reduction: 0, role: null };
  const reduction = roleBenefit(bank, spec[0], c)[spec[1]];
  return { factor: 1 - reduction, reduction, role: spec[0] };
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

function choiceGroups(bank, req, adj, c) {
  const groups = [];
  if (adj.ignored) return { groups, preview: null };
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
  if (req.type === "corrida") {
    const bards = bardsOf(bank, c);
    if (bards.length > 0) {
      groups.push({
        key: "bards", label: "Companhia de bardos", multiple: false, required: false,
        options: bards.map((p) => ({ id: p.entryId, label: `${p.name}: anular a Corrida ao balcão`, value: p.entryId }))
      });
    }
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
 * escolha (módulos — D-174; bardos; Revolta leve; favor do Diabo — D-43; modo do assalto; pagar na hora —
 * D-35). `pending` (kind "complication-choice") só com escolha obrigatória ou módulo/bardos utilizável (D-245);
 * "pagar na hora" sozinho não gera decisão (padrão: descontar na conclusão).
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
  // D-245: "pagar agora" sozinho não interrompe; só escolha obrigatória ou módulo/bardos utilizável.
  const needsDecision = groups.some((g) => g.required || g.key === "modules" || g.key === "bards");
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

/** Aplica os módulos/bardos escolhidos (D-241). Devolve severidade, multiplicador de perda e se foi anulada. */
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
  if (choices.bards !== undefined && choices.bards !== false && req.type !== "corrida") {
    throw new RuleError("INVALID_CHOICE", "Os bardos só anulam uma Corrida ao balcão.");
  }
  const ignores = mods.filter((m) => m.action === "ignore");
  if (ignores.length > 0) {
    use(ignores[0], severity);
    skip(mods.filter((m) => m !== ignores[0]));
    return { bank: next, events, severity, lossMultiplier: 1, cancelled: ignores[0].moduleId };
  }
  if (choices.bards !== undefined && choices.bards !== false) {
    const entryId = typeof choices.bards === "string" ? choices.bards : bardsOf(next, c)[0]?.entryId;
    if (!entryId) throw new RuleError("PERK_UNAVAILABLE", "Não há canções dos bardos disponíveis agora.");
    const r = useClientPerk(next, entryId, PERKS.BARDS_CANCEL_CORRIDA, c);
    next = r.bank;
    events.push(...r.events);
    skip(mods);
    return { bank: next, events, severity, lossMultiplier: 1, cancelled: PERKS.BARDS_CANCEL_CORRIDA };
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
    businessIds: [...req.affected], losses: [], lossMultiplier: 1, cancelledBusinessIds: [], assault: null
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
  if (effects.depositsNoIncomeRests) merge(startPanic(next, c));
  if (effects.managerSuspect) {
    const managers = activeStaff(next, "gerente");
    for (const m of managers) merge(setSuspect(next, m.id, true));
    if (managers.length === 0) events.push({ type: "staff-suspect", staffId: null, suspect: false, text: "Não há gerente para ficar sob suspeita." });
  }
  if (assaultMode === "narrate") {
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
  return { bank: next, events, pending, result };
}

/**
 * Aplica uma complicação (R-COM-07..R-COM-31): ajustes de grau, escolhas do Mestre, perdas e efeitos.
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
 * Conveniência para o motor (F13), depois de businessTest (D-206): gatilho pela margem (D-113) → d6 →
 * gravidade → opções. Sem `choices` e com decisões, devolve a pendência "complication-choice" e NÃO
 * aplica (reenvie com resolvePendingComplication). O progresso do teste não é desfeito (R-COM-07).
 * @param {object} bank @param {string} businessId @param {{tested:boolean, margin:number|null}} test
 * @param {{catalog?:object, roller:Function}} ctx @param {object} [choices]
 * @returns {Promise<{bank:object, events:object[], pending:object[], complication:object|null, result:object|null}>}
 */
export async function checkAndResolve(bank, businessId, test, ctx, choices) {
  const c = withDefaults(ctx);
  const entry = findEntry(bank, businessId);
  if (!test?.tested || typeof test.margin !== "number") {
    return { bank: clone(bank), events: [], pending: [], complication: null, result: null };
  }
  if (!complicationTrigger(entry.risk, test.margin, c)) {
    return { bank: clone(bank), events: [], pending: [], complication: null, result: null };
  }
  const { type, roll } = await rollComplicationType(c);
  const severity = baseSeverity(test.margin, entry.risk, c);
  const risk = riskDef(c, entry.risk);
  const complication = { type, severity, roll, businessId };
  const header = {
    type: "complication-triggered", entryId: businessId, risk: entry.risk, margin: test.margin, roll, complication: type, severity,
    text: `${entry.name}: complicação (risco ${risk.name.toLowerCase()}: ${risk.triggerText}). d6 = ${roll}: ${label(c, type, severity)}.`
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
