/**
 * Equipe do banco: exigência por nível, vagas abertas, benefício efetivo das funções, folha,
 * contratação/promoção/reposição, extraordinários e funcionários personalizados.
 * Fonte: `A Casa Bancaria2.pdf` p.1 ("Equipe exigida", "Salários", "Níveis e equipe", "Funções"), p.2 ("Falta de
 * funcionários", "Funcionários extraordinários", "Investigador (opcional)"), p.3 ("Regras dos extraordinários");
 * D-22..D-24, D-26, D-29, D-31, D-111, D-114..D-116, D-130..D-138, D-313, D-314, D-330..D-339.
 *
 * Funcionário (bank.staff[]): { id, role, tier, extraordinaryId, name, status, readyAtRest, suspect, count }
 *   status "ativo" = trabalhando · "procurando" = contratação em andamento (chega em readyAtRest).
 *   Só "ativo" ocupa vaga, recebe folha e dá benefício (D-135, D-136). `count` (padrão 1) multiplica
 *   vaga e folha (Esqueletos vigias); a Segurança deles NÃO multiplica (v1.1: entre guardas extraordinários
 *   conta só o maior bônus — R-EXT-42, R-EXT-74; D-25 substituída).
 *
 * API — consultas
 *   requiredStaff(bank, ctx) → {gerente, escriba, avaliador, tesoureiro, guarda, investigador} exigidos pelo
 *       nível (nível 0 = zeros; investigador é opcional: sempre 0 — R-INV-01)
 *   activeStaff(bank, role?) → funcionários com status "ativo"
 *   vacancies(bank, ctx) → {role: vagas EXIGIDAS sem ocupante ativo} (D-115; investigador nunca tem vaga)
 *   vacancyEffects(bank, ctx) → consequências estruturadas das vagas (R-VAG-03..08)
 *   extraordinaryEffects(def, role) → efeitos do extraordinário na função ocupada (byRole do Modron — D-313)
 *   roleBenefit(bank, role, ctx, {excludeStaffIds}?) → benefício efetivo da função (R-EQP-15, R-EXT-73,
 *       R-EXT-74; D-23, D-24, D-138): managerBonus, reduções, incomeRate, securityBonus (um só por função),
 *       investigationBonus, discardInnocentOnOpen, failByFiveAsFail, category
 *   managerTestBonus(bank, ctx) → bônus do gerente nos testes, ou null sem gerente ativo
 *   incomeRateInfo(bank, ctx) → { rate, uncapped, max, base, bonusPoints, parts } (até 8% — R-EXT-75)
 *   incomeRate(bank, ctx) → taxa de renda dos depósitos (D-111, D-132, D-313, D-314; teto 8%)
 *   depositsUsableAsCapital(bank, ctx) → false com vaga de tesoureiro exigido (R-VAG-07)
 *   payroll(bank, ctx) → total da folha (po); payrollLines(bank, ctx) → [{staffId, name, amount}]
 *   extraordinaryOf(bank, ctx) → extraordinários ativos [{staffId, id, name, role, count, effects, custom}]
 *       (effects já resolvidos pela função ocupada)
 *   hasExtraordinary(bank, id) → há extraordinário ativo com esse id?
 *   investigatorInfo(bank, ctx, {excludeStaffIds}?) → { present, casesOnlyByFounder, bonus, category,
 *       extraordinary, discardInnocentOnOpen, failByFiveAsFail, members } (para a G05)
 *   investigatorBonus(bank, ctx, {excludeStaffIds}?) → number | null
 *   clientScarers(bank, ctx) → [{staffId, id, name, faces}] (Sentinela, Sabujo — R-EXT-62)
 *   extraAdvantages(bank, ctx) → [{staffId, id, name, role, period, available}] (Esfinge 1×/7 — R-EXT-54)
 *   extraAdvantageKey(staffId) → chave de recarga em bank.cooldowns
 *   staffReminders(bank, ctx) → lembretes dos extraordinários ativos (Fantasma, Ogro)
 *   managerRecommendation(bank, ctx) → { recommended, current, ok } (R-EQP-13, só aviso)
 *   hireQuote({role, tier, extraordinaryId, count}, ctx) → { cost, rests, narrative, text }
 *       (investigador: Comum 100 po/1, Experiente 300/2, Mestre 600/5 — R-INV-03)
 *
 * API — operações ({ bank, events, pending, ... })
 *   hireStaff(bank, {role, tier, name, extraordinaryId, count, replacesId}, ctx, payOpts={source:"vault"})
 *       normal: custa 10× salário; Comum chega em 1 descanso, Experiente 2, Mestre 5 (obra "hire");
 *       o novo fica "procurando" até completeHire. replacesId = promoção/troca: o antigo segue ativo
 *       até o novo chegar (D-26, D-133); o promovido NÃO entra em bank.staff antes de chegar (fica em
 *       item.data.member), para a vaga não contar duas vezes (D-137). Cancelar: cancelHire.
 *       Gerente Mestre exige nível ≥ 2.
 *       extraordinário: chega na hora (D-130), custo da tabela × count (perUnit) ou 0 com condição
 *       narrativa; respeita roles e requiresLevel. payOpts null = não paga aqui.
 *       → { ..., staff, item } (item = obra de contratação, ou null)
 *   completeHire(bank, item, ctx) → o contratado passa a "ativo"; o substituído (se houver) sai.
 *   removeStaff(bank, staffId, reason, {count}?) → morreu ("morte"), preso ("prisao") ou foi embora
 *       ("saida"). Abre vaga se era exigido (R-VAG-01). Quem estava "procurando" tem a obra cancelada
 *       sem reembolso (D-123, D-134). Se quem sai aguardava um promovido, a promoção vira contratação
 *       comum "procurando" (D-137). → { ..., opensVacancy }
 *   cancelHire(bank, constructionId, ctx) → cancela uma obra "hire" sem reembolso (D-123): promoção
 *       pendente só some a obra (o antigo continua); contratação normal tira também o "procurando".
 *   setSuspect(bank, staffId, suspect) → marca/desmarca "suspeito" (D-29, só aviso)
 *   useExtraAdvantage(bank, staffId, ctx) → gasta a vantagem 1×/N do extraordinário (Esfinge)
 *   Extraordinário contratado com restrição que conflita com o banco (Anjo × cliente recusado, Esfinge/Anjo ×
 *   negócio recusado, Modron × risco alto em andamento): evento "staff-warning" (D-331).
 *
 * Códigos de erro: UNKNOWN_ROLE, UNKNOWN_TIER, UNKNOWN_EXTRAORDINARY, ROLE_NOT_ALLOWED, LEVEL_TOO_LOW,
 *   INVALID_COUNT, INVALID_REASON, NOT_FOUND, ALREADY_REPLACING, INVALID_CONSTRUCTION (+ os de pay()).
 */
import { RuleError, clone } from "./util.mjs";
import { withDefaults, uniqueId } from "./state.mjs";
import { pay } from "./funds.mjs";
import { startConstruction, cancelConstruction } from "./construction.mjs";
import { canUse, markUsed } from "./clock.mjs";

const ACTIVE = "ativo";
const SEARCHING = "procurando";

/** Benefícios numéricos das funções que um extraordinário pode substituir (D-131, D-138). */
const REPLACEABLE_KEYS = [
  "managerBonus", "fiscalLossReduction", "calotLossReduction", "fraudLossReduction", "securityBonus", "investigationBonus"
];
/** Benefícios sim/não das funções: valem se a categoria mais baixa dos normais OU um extraordinário os dá. */
const FLAG_KEYS = ["discardInnocentOnOpen", "failByFiveAsFail"];

const qty = (s) => s.count ?? 1;
const round4 = (x) => Math.round(x * 10000) / 10000;

function roleDef(c, role) {
  const def = c.catalog.roles[role];
  if (!def) throw new RuleError("UNKNOWN_ROLE", `Função desconhecida: ${role}.`);
  return def;
}

function extraDef(c, id) {
  const def = c.catalog.extraordinary[id];
  if (!def) throw new RuleError("UNKNOWN_EXTRAORDINARY", `Funcionário extraordinário desconhecido: ${id}.`);
  return def;
}

function findStaff(bank, staffId) {
  const member = bank.staff.find((s) => s.id === staffId);
  if (!member) throw new RuleError("NOT_FOUND", `Funcionário não encontrado: ${staffId}.`);
  return member;
}

/**
 * Equipe exigida pelo nível atual (R-EQP-01..03). Nível 0 (em montagem) não exige ninguém.
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {Record<string, number>}
 */
export function requiredStaff(bank, ctx) {
  const c = withDefaults(ctx);
  const level = c.catalog.levels[bank.level];
  const out = {};
  for (const role of c.catalog.roleOrder) out[role] = level?.requiredStaff[role] ?? 0;
  return out;
}

/**
 * Funcionários trabalhando (status "ativo"), opcionalmente só de uma função.
 * @param {object} bank @param {string} [role] @returns {object[]}
 */
export function activeStaff(bank, role) {
  return bank.staff.filter((s) => s.status === ACTIVE && (role === undefined || s.role === role));
}

const activeCount = (bank, role) => activeStaff(bank, role).reduce((sum, s) => sum + qty(s), 0);

/**
 * Vagas abertas por função: posições EXIGIDAS sem ocupante ativo (D-115). Extras não abrem vaga;
 * quem ainda está "procurando" não ocupa; o Comum que aguarda o promovido continua ocupando (D-26).
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {Record<string, number>}
 */
export function vacancies(bank, ctx) {
  const c = withDefaults(ctx);
  const req = requiredStaff(bank, c);
  const out = {};
  for (const role of c.catalog.roleOrder) out[role] = Math.max(0, req[role] - activeCount(bank, role));
  return out;
}

/**
 * Consequências das vagas abertas (R-VAG-03..08), prontas para Negócios, Complicações, Depósitos e
 * Segurança. A folha não paga (R-VAG-09) é tratada por quem inicia negócios.
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{vacancies:Record<string,number>, total:number, managerVacant:boolean, founderCovers:boolean,
 *   noBusinessTests:boolean, businessTestDisadvantage:boolean, calotSeverityShift:number,
 *   fraudSeverityShift:number, depositsNoIncome:boolean, depositsNotCapital:boolean,
 *   securityPenalty:number, list:{role:string, count:number, effects:object, text:string}[]}}
 */
export function vacancyEffects(bank, ctx) {
  const c = withDefaults(ctx);
  const open = vacancies(bank, c);
  const list = [];
  let total = 0;
  for (const role of c.catalog.roleOrder) {
    if (open[role] === 0) continue;
    total += open[role];
    const v = c.catalog.vacancies[role];
    list.push({ role, count: open[role], effects: clone(v.effects), text: v.text });
  }
  const managerVacant = open.gerente > 0;
  const founderCovers = managerVacant && bank.founderPresent === true;
  const avaliador = c.catalog.vacancies.avaliador.effects;
  const tesoureiro = open.tesoureiro > 0;
  return {
    vacancies: open,
    total,
    managerVacant,
    founderCovers,
    noBusinessTests: managerVacant && !founderCovers,
    businessTestDisadvantage: open.escriba > 0,
    calotSeverityShift: open.avaliador > 0 ? avaliador.calotSeverityShift : 0,
    fraudSeverityShift: open.avaliador > 0 ? avaliador.fraudSeverityShift : 0,
    depositsNoIncome: tesoureiro,
    depositsNotCapital: tesoureiro,
    securityPenalty: open.guarda > 0 ? open.guarda * c.catalog.vacancies.guarda.effects.securityPerVacancy : 0,
    list
  };
}

/**
 * Efeitos de um extraordinário NA FUNÇÃO que ele ocupa (D-313): com `byRole` (Modron), as chaves de
 * `byRole` saem dos efeitos gerais e entram só as da função ocupada; sem `byRole`, os efeitos da tabela.
 * Ex.: Modron tesoureiro = { refusesHighRisk, incomeRate: 0,07 } (não ignora Fraude); escriba =
 * { refusesHighRisk, ignoreFraud, fiscalLossReduction: 0,5 }.
 * @param {object} def definição do catálogo (ctx.catalog.extraordinary[id]) @param {string} role
 * @returns {object} cópia dos efeitos
 */
export function extraordinaryEffects(def, role) {
  const effects = clone(def.effects ?? {});
  if (!def.byRole) return effects;
  for (const keys of Object.values(def.byRole)) for (const key of Object.keys(keys)) delete effects[key];
  return { ...effects, ...clone(def.byRole[role] ?? {}) };
}

function extraEntry(c, s) {
  const def = extraDef(c, s.extraordinaryId);
  return {
    staffId: s.id,
    id: def.id,
    name: s.name || def.name,
    role: s.role,
    count: qty(s),
    effects: extraordinaryEffects(def, s.role),
    custom: def.custom === true
  };
}

/**
 * Benefício efetivo de uma função (R-EQP-15, R-EXT-01, R-EXT-03, R-EXT-73, R-EXT-74; D-23, D-24, D-138).
 * - Normais: vale o benefício da categoria MAIS BAIXA entre os ativos.
 * - Extraordinários (categoria própria; efeitos já da função ocupada — D-313): a regra da categoria mais baixa
 *   não os afeta. Para cada chave numérica (bônus do gerente, reduções de perda, Segurança, bônus de
 *   investigação) vale o MÁXIMO entre a categoria mais baixa dos normais e os valores dos extraordinários
 *   ativos da função (D-138) — assim "entre guardas extraordinários conta só o maior bônus" e o bônus de
 *   Segurança é um só por função (R-FUN-11, R-EXT-74; Esqueletos não somam por unidade). Chaves sim/não
 *   (descartar inocente, falha por 5+ como comum) valem se a categoria mais baixa ou um extraordinário as dá.
 * - Tesoureiro: taxa = máx(taxa da categoria mais baixa dos normais, taxa de cada extraordinário), com a
 *   taxa do extraordinário = effects.incomeRate (padrão: 5% do Comum; Modron tesoureiro 7%) + seu
 *   depositIncomeBonus (D-111, D-313, D-314). O teto de 8% e os bônus de outras funções (Vampiro) ficam em
 *   incomeRate().
 * - guardSecurity: só a categoria mais baixa dos guardas NORMAIS (compatibilidade); a Segurança da função
 *   (normais + extraordinários) está em `securityBonus`.
 * @param {object} bank @param {string} role @param {{catalog?:object}} [ctx]
 * @param {{excludeStaffIds?:string[]}} [opts] funcionários a desconsiderar (ex.: investigador suspeito do caso)
 * @returns {{role:string, staffed:boolean, normals:number, lowestTier:string|null,
 *   category:"comum"|"experiente"|"mestre"|"extraordinario"|null, managerBonus:number|null,
 *   fiscalLossReduction:number, calotLossReduction:number, fraudLossReduction:number, incomeRate:number|null,
 *   guardSecurity:number, securityBonus:number, securityFrom:{kind:string, name:string}|null,
 *   investigationBonus:number|null, discardInnocentOnOpen:boolean, failByFiveAsFail:boolean,
 *   extraordinary:object[]}}
 */
export function roleBenefit(bank, role, ctx, opts = {}) {
  const c = withDefaults(ctx);
  const def = roleDef(c, role);
  const exclude = new Set(opts.excludeStaffIds ?? []);
  const members = activeStaff(bank, role).filter((s) => !exclude.has(s.id));
  const normals = members.filter((s) => !s.extraordinaryId);
  const extras = members.filter((s) => s.extraordinaryId).map((s) => extraEntry(c, s));
  let lowestTier = null;
  for (const s of normals) {
    if (lowestTier === null || c.catalog.tiers[s.tier].order < c.catalog.tiers[lowestTier].order) lowestTier = s.tier;
  }
  const base = lowestTier ? def.benefits[lowestTier] : {};
  const values = {};
  const best = {};
  for (const key of REPLACEABLE_KEYS) {
    const fromExtras = extras.filter((e) => typeof e.effects[key] === "number");
    const top = fromExtras.reduce((acc, e) => (acc === null || e.effects[key] > acc.effects[key] ? e : acc), null);
    values[key] = Math.max(base[key] ?? 0, ...fromExtras.map((e) => e.effects[key]));
    best[key] = top && top.effects[key] > (base[key] ?? 0) ? top : null;
  }
  const flags = {};
  for (const key of FLAG_KEYS) flags[key] = base[key] === true || extras.some((e) => e.effects[key] === true);
  const staffed = members.length > 0;
  let rate = null;
  if (role === "tesoureiro" && staffed) {
    const comumRate = def.benefits.comum.incomeRate;
    const fromExtras = extras.map((e) => (e.effects.incomeRate ?? comumRate) + (e.effects.depositIncomeBonus ?? 0));
    const fromNormals = lowestTier ? [base.incomeRate] : [];
    rate = round4(Math.max(...fromNormals, ...fromExtras));
  }
  let securityFrom = null;
  if (best.securityBonus) securityFrom = { kind: "extraordinario", name: best.securityBonus.name };
  else if (lowestTier) securityFrom = { kind: "categoria", name: c.catalog.tiers[lowestTier].name };
  return {
    role,
    staffed,
    normals: normals.reduce((sum, s) => sum + qty(s), 0),
    lowestTier,
    category: extras.length > 0 && lowestTier === null ? "extraordinario" : lowestTier,
    managerBonus: role === "gerente" && staffed ? values.managerBonus : null,
    fiscalLossReduction: values.fiscalLossReduction,
    calotLossReduction: values.calotLossReduction,
    fraudLossReduction: values.fraudLossReduction,
    incomeRate: rate,
    guardSecurity: base.securityBonus ?? 0,
    securityBonus: values.securityBonus,
    securityFrom: staffed ? securityFrom : null,
    investigationBonus: role === "investigador" && staffed ? values.investigationBonus : null,
    discardInnocentOnOpen: flags.discardInnocentOnOpen,
    failByFiveAsFail: flags.failByFiveAsFail,
    extraordinary: extras
  };
}

/**
 * Bônus do gerente nos testes de negócio (R-FUN-01, R-EQP-15); null sem gerente ativo
 * (vaga de gerente: só o fundador presente testa — R-VAG-04).
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {number|null}
 */
export function managerTestBonus(bank, ctx) {
  return roleBenefit(bank, "gerente", ctx).managerBonus;
}

/**
 * Taxa de renda dos depósitos, com as parcelas (R-FUN-07, R-DEP-07, R-DEP-17, R-EXT-10, R-EXT-15, R-EXT-32,
 * R-EXT-64, R-EXT-75; D-111, D-132, D-313, D-314).
 * - Vaga de tesoureiro exigido → 0 (R-VAG-07).
 * - Tesoureiro ativo → taxa da função (roleBenefit); sem tesoureiro e sem exigência (níveis 1–2) → 5%.
 * - Soma os aumentos em porcentagem de extraordinários de OUTRAS funções (Vampiro +2%) quando a taxa é > 0.
 * - Teto: 8% (DEPOSIT_RULES.maxIncomeRate) — "um aumento de renda em porcentagem soma à renda base de 5%,
 *   até o máximo de 8%".
 * - bonusPoints: pontos percentuais acima de 5% (0..3), que valem também para os clientes (R-CLI-39).
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{rate:number, uncapped:number, max:number, base:number, bonusPoints:number,
 *   parts:{source:string, label:string, value:number}[]}}
 */
export function incomeRateInfo(bank, ctx) {
  const c = withDefaults(ctx);
  const rules = c.catalog.deposits;
  const max = rules.maxIncomeRate;
  const baseRate = rules.baseIncomeRate;
  if (vacancies(bank, c).tesoureiro > 0) {
    return { rate: 0, uncapped: 0, max, base: baseRate, bonusPoints: 0,
      parts: [{ source: "vaga", label: "Vaga de tesoureiro aberta", value: 0 }] };
  }
  const treasurer = roleBenefit(bank, "tesoureiro", c);
  const own = treasurer.incomeRate ?? c.catalog.roles.tesoureiro.benefits.comum.incomeRate;
  const parts = [{
    source: "tesoureiro",
    label: treasurer.staffed ? "Tesoureiro" : "Sem tesoureiro (renda base)",
    value: own
  }];
  const others = extraordinaryOf(bank, c).filter((e) => e.role !== "tesoureiro" && e.effects.depositIncomeBonus);
  for (const e of others) parts.push({ source: e.id, label: e.name, value: e.effects.depositIncomeBonus });
  const uncapped = own > 0 ? round4(parts.reduce((sum, p) => sum + p.value, 0)) : 0;
  const rate = round4(Math.min(uncapped, max));
  const maxPoints = c.catalog.clientRules.extraIncome.maxPoints;
  const above = c.catalog.clientRules.extraIncome.aboveRate;
  const bonusPoints = Math.max(0, Math.min(maxPoints, Math.round((rate - above) * 100)));
  return { rate, uncapped, max, base: baseRate, bonusPoints, parts };
}

/**
 * Taxa de renda dos depósitos da cidade (fração; 0,05 = 5%), já com o teto de 8% (ver incomeRateInfo).
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {number}
 */
export function incomeRate(bank, ctx) {
  return incomeRateInfo(bank, ctx).rate;
}

/**
 * Os depósitos da cidade podem ser usados como capital? Não com vaga de tesoureiro exigido (R-VAG-07).
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {boolean}
 */
export function depositsUsableAsCapital(bank, ctx) {
  return vacancies(bank, ctx).tesoureiro === 0;
}

/**
 * Linhas da folha: cada funcionário ativo com o valor por negócio (R-EQP-09, R-EXT-52; D-114, D-136).
 * Normal = salário da categoria × count; extraordinário = folha da tabela × count ("sem folha" = 0).
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {{staffId:string, name:string, amount:number}[]}
 */
export function payrollLines(bank, ctx) {
  const c = withDefaults(ctx);
  return activeStaff(bank).map((s) => {
    const unit = s.extraordinaryId ? extraDef(c, s.extraordinaryId).payroll : roleDef(c, s.role).salary[s.tier];
    return { staffId: s.id, name: s.name, amount: unit * qty(s) };
  });
}

/**
 * Total da folha paga ao iniciar cada negócio (R-EQP-09).
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {number} po
 */
export function payroll(bank, ctx) {
  return payrollLines(bank, ctx).reduce((sum, l) => sum + l.amount, 0);
}

/**
 * Extraordinários ativos, com os efeitos estruturados do catálogo (inclui personalizados — D-31).
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {object[]}
 */
export function extraordinaryOf(bank, ctx) {
  const c = withDefaults(ctx);
  return activeStaff(bank).filter((s) => s.extraordinaryId).map((s) => extraEntry(c, s));
}

/**
 * Há um extraordinário ativo com este id de catálogo?
 * @param {object} bank @param {string} id @returns {boolean}
 */
export function hasExtraordinary(bank, id) {
  return activeStaff(bank).some((s) => s.extraordinaryId === id);
}

function remindersFor(def) {
  const out = [];
  if (def.effects.cannotLeaveBuilding) out.push(`${def.name}: não pode sair do prédio.`);
  if (def.effects.requiresGate) out.push(`${def.name}: exige um portão à sua altura.`);
  return out;
}

/**
 * Lembretes narrativos dos extraordinários ativos (R-EXT-21 Fantasma não sai do prédio; R-EXT-46 portão do Ogro).
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {{staffId:string, text:string}[]}
 */
export function staffReminders(bank, ctx) {
  const c = withDefaults(ctx);
  const out = [];
  for (const s of activeStaff(bank).filter((m) => m.extraordinaryId)) {
    for (const text of remindersFor(extraDef(c, s.extraordinaryId))) out.push({ staffId: s.id, text });
  }
  return out;
}

/**
 * Investigador (opcional — R-INV-01, R-FUN-12, R-EXT-67..R-EXT-72): dados para os casos (G05).
 * Fora da equipe exigida: nunca há "vaga" de investigador (vacancies = 0) nem consequência de equipe
 * incompleta; sem investigador ativo (ou todos excluídos, ex.: suspeitos do caso — R-INV-06), os casos só
 * avançam pelas investigações do fundador (`casesOnlyByFounder`, R-INV-11).
 * Benefício da função (D-138): bônus = máximo entre a categoria mais baixa dos normais (+3/+5/+7) e os
 * extraordinários (Sabujo +5, Doppelgänger +5, Oráculo +4); Experiente/Mestre: descarta um inocente ao abrir
 * o caso; Mestre: falha por 5+ conta como falha comum. Cada extraordinário mantém o seu efeito próprio
 * (pista do Sabujo, descarte do Doppelgänger, pergunta do Oráculo...), listado em `members`.
 * @param {object} bank @param {{catalog?:object}} [ctx] @param {{excludeStaffIds?:string[]}} [opts]
 * @returns {{present:boolean, casesOnlyByFounder:boolean, bonus:number|null, category:string|null,
 *   extraordinary:boolean, discardInnocentOnOpen:boolean, failByFiveAsFail:boolean,
 *   members:{staffId:string, name:string, tier:string|null, extraordinaryId:string|null, category:string,
 *     bonus:number, suspect:boolean, effects:object}[]}}
 */
export function investigatorInfo(bank, ctx, opts = {}) {
  const c = withDefaults(ctx);
  const benefit = roleBenefit(bank, "investigador", c, opts);
  const exclude = new Set(opts.excludeStaffIds ?? []);
  const rdef = c.catalog.roles.investigador;
  const members = activeStaff(bank, "investigador").filter((s) => !exclude.has(s.id)).map((s) => {
    const effects = s.extraordinaryId
      ? extraordinaryEffects(extraDef(c, s.extraordinaryId), s.role)
      : clone(rdef.benefits[s.tier]);
    return {
      staffId: s.id,
      name: s.name,
      tier: s.extraordinaryId ? null : s.tier,
      extraordinaryId: s.extraordinaryId ?? null,
      category: s.extraordinaryId ? "extraordinario" : s.tier,
      bonus: effects.investigationBonus ?? 0,
      suspect: s.suspect === true,
      effects
    };
  });
  return {
    present: benefit.staffed,
    casesOnlyByFounder: !benefit.staffed,
    bonus: benefit.investigationBonus,
    category: benefit.category,
    extraordinary: benefit.extraordinary.length > 0,
    discardInnocentOnOpen: benefit.discardInnocentOnOpen,
    failByFiveAsFail: benefit.failByFiveAsFail,
    members
  };
}

/**
 * Bônus do investigador nos testes de investigação (R-INV-07); null sem investigador ativo (só o fundador
 * investiga — R-INV-11). `excludeStaffIds`: investigadores suspeitos do caso não o investigam (R-INV-06).
 * @param {object} bank @param {{catalog?:object}} [ctx] @param {{excludeStaffIds?:string[]}} [opts]
 * @returns {number|null}
 */
export function investigatorBonus(bank, ctx, opts = {}) {
  return roleBenefit(bank, "investigador", ctx, opts).investigationBonus;
}

/**
 * Extraordinários ativos que assustam clientes (Sentinela de olhos múltiplos, Sabujo espectral — R-EXT-62):
 * ao receber um cliente especial, cada um rola um d6; com uma das faces, o cliente vai embora.
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{staffId:string, id:string, name:string, faces:number[]}[]}
 */
export function clientScarers(bank, ctx) {
  return extraordinaryOf(bank, ctx)
    .filter((e) => e.effects.scaresClientsD6)
    .map((e) => ({ staffId: e.staffId, id: e.id, name: e.name, faces: [...e.effects.scaresClientsD6.faces] }));
}

/** Chave de recarga da vantagem "uma vez a cada N descansos" de um extraordinário (Esfinge — D-120). */
export function extraAdvantageKey(staffId) {
  return `extra-advantage:${staffId}`;
}

/**
 * Vantagens "uma vez a cada N descansos longos, vantagem em um teste" dos extraordinários ativos (Esfinge
 * aposentada: 7 — R-EXT-54), com disponibilidade (janelas da abertura — D-120; antes da abertura, não).
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{staffId:string, id:string, name:string, role:string, period:number, available:boolean}[]}
 */
export function extraAdvantages(bank, ctx) {
  return extraordinaryOf(bank, ctx)
    .filter((e) => e.effects.advantageOncePer)
    .map((e) => ({
      staffId: e.staffId,
      id: e.id,
      name: e.name,
      role: e.role,
      period: e.effects.advantageOncePer,
      available: canUse(bank, extraAdvantageKey(e.staffId), e.effects.advantageOncePer)
    }));
}

/**
 * Gasta a vantagem de um extraordinário (Esfinge — R-EXT-54): marca a recarga no descanso atual.
 * Códigos: NOT_FOUND (não é um extraordinário ativo com essa vantagem), PERK_UNAVAILABLE (já usada na janela).
 * @param {object} bank @param {string} staffId @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function useExtraAdvantage(bank, staffId, ctx) {
  const adv = extraAdvantages(bank, ctx).find((a) => a.staffId === staffId);
  if (!adv) throw new RuleError("NOT_FOUND", `Nenhum extraordinário ativo com vantagem a gastar: ${staffId}.`);
  if (!adv.available) {
    throw new RuleError("PERK_UNAVAILABLE", `${adv.name} já usou a vantagem nesta janela de ${adv.period} descansos longos.`);
  }
  return {
    bank: markUsed(bank, extraAdvantageKey(staffId)),
    events: [{ type: "extra-advantage-used", staffId, text: `${adv.name} tem vantagem neste teste (uma vez a cada ${adv.period} descansos longos).` }],
    pending: []
  };
}

/**
 * Restrições de um extraordinário que conflitam com o que o banco já tem (o preço e as restrições sempre
 * valem — R-EXT-73): clientes recusados já no banco (Anjo), negócios recusados em andamento (Esfinge, Anjo),
 * risco alto em andamento (Modron). Só aviso na contratação (D-331).
 * @param {object} bank @param {object} effects efeitos do extraordinário na função @returns {string[]}
 */
function restrictionConflicts(bank, effects) {
  const out = [];
  for (const cl of bank.clients) {
    if ((effects.refusesClients ?? []).includes(cl.clientId)) out.push(`recusa o cliente ${cl.name}, que já está no banco`);
  }
  for (const b of bank.businesses) {
    if ((effects.refusesBusinesses ?? []).includes(b.businessId)) out.push(`recusa o negócio ${b.name}, que está em andamento`);
    else if (effects.refusesHighRisk && b.risk === "alto") out.push(`não aceita negócios de risco alto (${b.name} está em andamento)`);
  }
  return out;
}

/**
 * Recomendação de categoria do gerente (R-EQP-13): Experiente no nível 2, Mestre no nível 3. Só aviso.
 * Extraordinário no cargo conta como atendendo (bônus +8 dos gerentes extraordinários do PDF).
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{recommended:string|null, current:string|null, ok:boolean, text:string}}
 */
export function managerRecommendation(bank, ctx) {
  const c = withDefaults(ctx);
  const recommended = c.catalog.hiring.recommendedManagerTier[bank.level] ?? null;
  const benefit = roleBenefit(bank, "gerente", c);
  const current = benefit.extraordinary.length > 0 ? "extraordinario" : benefit.lowestTier;
  if (recommended === null) return { recommended, current, ok: true, text: "" };
  const needed = c.catalog.roles.gerente.benefits[recommended].managerBonus;
  const ok = (benefit.managerBonus ?? 0) >= needed;
  const tierName = c.catalog.tiers[recommended].name;
  const text = ok
    ? ""
    : `Recomenda-se um gerente ${tierName} no nível ${bank.level}: as CDs dos negócios consideram o bônus +${needed}.`;
  return { recommended, current, ok, text };
}

function checkCount(count, perUnit) {
  const n = count ?? 1;
  if (!Number.isInteger(n) || n < 1 || (!perUnit && n !== 1)) {
    throw new RuleError(
      "INVALID_COUNT",
      perUnit ? `Quantidade inválida: ${count}. Use um inteiro ≥ 1.` : "Este funcionário é contratado um por vez."
    );
  }
  return n;
}

/**
 * Preço e prazo de uma contratação, sem contratar (R-EQP-10, R-EQP-11, R-VAG-02, R-EXT-52; D-130).
 * @param {{role?:string, tier?:string, extraordinaryId?:string|null, count?:number}} spec
 * @param {{catalog?:object}} [ctx]
 * @returns {{role:string, tier:string|null, count:number, cost:number, rests:number, narrative:boolean, text:string}}
 */
export function hireQuote(spec, ctx) {
  const c = withDefaults(ctx);
  const { tier, extraordinaryId } = spec ?? {};
  if (extraordinaryId) {
    const def = extraDef(c, extraordinaryId);
    const role = spec.role ?? def.roles[0];
    roleDef(c, role);
    if (!def.roles.includes(role)) {
      const names = def.roles.map((r) => c.catalog.roles[r].name).join(" ou ");
      throw new RuleError("ROLE_NOT_ALLOWED", `${def.name} só pode ocupar a vaga de ${names}.`);
    }
    const count = checkCount(spec.count, def.perUnit);
    const narrative = def.hireCost === null;
    const cost = narrative ? 0 : def.hireCost * count;
    const text = narrative
      ? `${def.name}: contratação por condição narrativa (${def.hireText}), cumprida a critério do Mestre.`
      : `${def.name}: ${cost} po de contratação; chega na hora.`;
    return { role, tier: null, count, cost, rests: 0, narrative, text };
  }
  const role = spec?.role;
  const rdef = roleDef(c, role);
  if (!c.catalog.tiers[tier]) throw new RuleError("UNKNOWN_TIER", `Categoria desconhecida: ${tier}.`);
  const h = c.catalog.hiring;
  const isComum = tier === "comum";
  // R-INV-03: o investigador tem preço e prazo próprios na tabela (iguais à regra geral: 10× o salário).
  const own = rdef.optional ? h.investigatorHire?.[tier] : undefined;
  const cost = own ? own.cost : rdef.salary[tier] * (isComum ? h.replaceCommon.costMultiplier : h.hireCostMultiplier);
  const rests = own ? own.rests : isComum ? h.replaceCommon.rests : h.searchRests[tier];
  const text = `${rdef.name} ${c.catalog.tiers[tier].name.toLowerCase()}: ${cost} po; chega em ${rests} descanso(s) longo(s).`;
  return { role, tier, count: 1, cost, rests, narrative: false, text };
}

function checkReplaces(bank, replacesId, role) {
  if (replacesId === undefined || replacesId === null) return null;
  const old = findStaff(bank, replacesId);
  if (old.status !== ACTIVE || old.role !== role) {
    throw new RuleError("NOT_FOUND", `${old.name} não é um funcionário ativo da mesma função para ser substituído.`);
  }
  if (bank.construction.some((x) => x.kind === "hire" && x.data?.replacesId === replacesId)) {
    throw new RuleError("ALREADY_REPLACING", `Já há uma contratação em andamento para substituir ${old.name}.`);
  }
  return old;
}

/** Ids em uso: equipe + promoções pendentes (que só existem na obra). */
function staffIds(bank) {
  const pending = bank.construction.filter((x) => x.kind === "hire" && x.data?.member).map((x) => x.data.member.id);
  return [...bank.staff.map((s) => s.id), ...pending];
}

function dropStaff(next, staffId) {
  next.staff = next.staff.filter((s) => s.id !== staffId);
}

/**
 * Põe o promovido (D-137) em `next.staff`. Se outro funcionário já usa o id dele (ex.: a equipe comum
 * criada por completeLevel durante a espera, que só olha bank.staff), o promovido ganha um id novo.
 */
function adoptPromotion(next, promoted) {
  const member = clone(promoted);
  if (next.staff.some((s) => s.id === member.id)) member.id = uniqueId(staffIds(next), member.extraordinaryId ?? member.role);
  next.staff.push(member);
  return member;
}

/**
 * Contrata um funcionário normal ou extraordinário (R-EQP-10, R-EQP-11, R-EQP-14, R-EQP-16, R-EQP-17,
 * R-VAG-02, R-EXT-01, R-EXT-02, R-EXT-46, R-EXT-52; D-22, D-25, D-26, D-130, D-133).
 * @param {object} bank
 * @param {{role?:string, tier?:string, name?:string, extraordinaryId?:string|null, count?:number,
 *   replacesId?:string|null}} spec
 * @param {{catalog?:object}} [ctx]
 * @param {object|null} [payOpts] opções de pay() (funds.mjs); null = não paga aqui
 * @returns {{bank:object, events:object[], pending:object[], staff:object, item:object|null}}
 */
export function hireStaff(bank, spec, ctx, payOpts = { source: "vault" }) {
  const c = withDefaults(ctx);
  const quote = hireQuote(spec, c);
  const { role, tier } = quote;
  const extraordinaryId = spec.extraordinaryId || null;
  const rdef = c.catalog.roles[role];
  const minLevel = extraordinaryId
    ? c.catalog.extraordinary[extraordinaryId].effects.requiresLevel
    : c.catalog.hiring.minBankLevel[role]?.[tier];
  if (minLevel !== undefined && bank.level < minLevel) {
    const who = extraordinaryId ? c.catalog.extraordinary[extraordinaryId].name : `Um ${rdef.name.toLowerCase()} ${c.catalog.tiers[tier].name}`;
    throw new RuleError("LEVEL_TOO_LOW", `${who} só aceita trabalhar em um banco de nível ${minLevel} ou superior.`);
  }
  const old = checkReplaces(bank, spec.replacesId, role);
  const name = spec.name?.trim() ||
    (extraordinaryId ? c.catalog.extraordinary[extraordinaryId].name : `${rdef.name} ${c.catalog.tiers[tier].name.toLowerCase()}`);
  const id = uniqueId(staffIds(bank), extraordinaryId ?? role);
  const member = {
    id, role, tier, extraordinaryId, name,
    status: ACTIVE, readyAtRest: null, suspect: false, count: quote.count
  };
  const events = [];

  if (extraordinaryId) {
    let next = clone(bank);
    if (payOpts && quote.cost > 0) {
      const paid = pay(next, quote.cost, { type: "contratacao", reason: `Contratação: ${name}`, ...payOpts }, c);
      next = paid.bank;
      events.push(...paid.events);
    }
    next.staff.push(member);
    if (old) dropStaff(next, old.id);
    const def = c.catalog.extraordinary[extraordinaryId];
    const extra = [old ? `${old.name} deixa a vaga.` : "", ...remindersFor(def)].filter(Boolean).join(" ");
    events.push({
      type: "staff-hired",
      staff: clone(member),
      narrative: quote.narrative,
      replaced: old ? old.id : null,
      text: `${name} contratado como ${rdef.name.toLowerCase()}. ${quote.text}${extra ? ` ${extra}` : ""}`
    });
    const conflicts = restrictionConflicts(bank, extraordinaryEffects(def, role));
    if (conflicts.length > 0) {
      events.push({
        type: "staff-warning",
        staffId: member.id,
        conflicts,
        text: `Atenção: ${name} ${conflicts.join("; ")}. O preço e as restrições sempre valem: resolva com o Mestre.`
      });
    }
    return { bank: next, events, pending: [], staff: member, item: null };
  }

  member.status = SEARCHING;
  member.readyAtRest = bank.clock.rest + quote.rests;
  // Promoção (D-26, D-137): o novo não entra em bank.staff até chegar — fica só na obra (data.member),
  // para não contar duas vezes a mesma vaga (countStaff/D-124). Contratação comum: entra "procurando".
  const data = { name, staffId: id, replacesId: old?.id ?? null, member: old ? clone(member) : null };
  const started = startConstruction(
    bank,
    { kind: "hire", targetId: id, rests: quote.rests, cost: quote.cost, data },
    c,
    payOpts ? { type: "contratacao", reason: `Contratação: ${name}`, ...payOpts } : null
  );
  const next = started.bank;
  if (!old) next.staff.push(member);
  events.push(...started.events);
  events.push({
    type: "staff-searching",
    staff: clone(member),
    replaced: old ? old.id : null,
    text: `Procurando ${name}: chega em ${quote.rests} descanso(s) longo(s).` +
      (old ? ` ${old.name} segue trabalhando até lá.` : "")
  });
  if (role === "gerente") {
    const level = next.level;
    const recommended = c.catalog.hiring.recommendedManagerTier[level];
    if (recommended && c.catalog.tiers[tier].order < c.catalog.tiers[recommended].order) {
      events.push({
        type: "staff-warning",
        text: `Recomenda-se um gerente ${c.catalog.tiers[recommended].name} no nível ${level}: as CDs dos negócios consideram esse bônus.`
      });
    }
  }
  return { bank: next, events, pending: [], staff: member, item: started.item };
}

/** Atualiza o nome de um funcionário normal e, se ainda estiver chegando, o nome usado na obra. */
export function renameStaff(bank, staffId, value) {
  const next = clone(bank);
  const member = findStaff(next, staffId);
  if (member.extraordinaryId) throw new RuleError("NORMAL_STAFF_ONLY", "Escolha um funcionário comum da equipe.");
  const name = value.trim();
  if (!name) throw new RuleError("INVALID_NAME", "Informe o nome do funcionário.");
  const previous = member.name;
  member.name = name;
  const hire = next.construction.find((work) => work.kind === "hire" && work.targetId === staffId);
  if (hire) hire.data = { ...hire.data, name };
  return {
    bank: next,
    events: [{ type: "staff-renamed", staffId, text: `${previous} agora se chama ${name}.` }],
    pending: []
  };
}

/**
 * Conclui uma contratação (obra "hire"): o novo passa a ativo; quem ele substitui sai (D-26).
 * @param {object} bank @param {object} item obra de kind "hire" (já fora da fila ou não)
 * @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function completeHire(bank, item, ctx) {
  if (item?.kind !== "hire") throw new RuleError("INVALID_CONSTRUCTION", "completeHire só aceita obras de contratação.");
  const staffId = item.data?.staffId ?? item.targetId;
  const promotion = item.data?.member ?? null;
  if (!promotion) findStaff(bank, staffId);
  const next = clone(bank);
  next.construction = next.construction.filter((x) => x.id !== item.id);
  const member = promotion ? adoptPromotion(next, promotion) : next.staff.find((s) => s.id === staffId);
  member.status = ACTIVE;
  member.readyAtRest = null;
  const events = [{ type: "staff-arrived", staff: clone(member), text: `${member.name} chegou e começa a trabalhar.` }];
  const old = next.staff.find((s) => s.id === item.data?.replacesId);
  if (old) {
    dropStaff(next, old.id);
    events.push({ type: "staff-replaced", staff: clone(old), by: member.id, text: `${old.name} deixa o cargo para ${member.name}.` });
  }
  return { bank: next, events, pending: [] };
}

/**
 * Tira um funcionário da equipe: morreu, foi preso ou foi embora (R-VAG-01). Abre vaga se ele ocupava
 * uma posição exigida (D-115). Quem estava "procurando" tem a contratação cancelada sem reembolso.
 * @param {object} bank @param {string} staffId @param {"morte"|"prisao"|"saida"} reason
 * @param {{count?:number}} [opts] quantas unidades saem (Esqueletos); padrão: todas
 * @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], opensVacancy:number}}
 */
export function removeStaff(bank, staffId, reason, opts = {}, ctx) {
  const c = withDefaults(ctx);
  const cause = c.catalog.vacancyCauses.find((v) => v.id === reason);
  if (!cause) throw new RuleError("INVALID_REASON", `Motivo inválido: ${reason} (use morte, prisao ou saida).`);
  const member = findStaff(bank, staffId);
  const total = qty(member);
  const leaving = opts.count ?? total;
  if (!Number.isInteger(leaving) || leaving < 1 || leaving > total) {
    throw new RuleError("INVALID_COUNT", `Quantidade inválida: ${opts.count}. ${member.name} tem ${total}.`);
  }
  const before = vacancies(bank, c)[member.role];
  let next = clone(bank);
  const events = [];
  // Promoção pendente (data.member) é de alguém que ainda não está em bank.staff: não é deste funcionário.
  const hire = next.construction.find((x) => x.kind === "hire" && !x.data?.member && (x.data?.staffId ?? x.targetId) === staffId);
  if (hire) {
    const cancelled = cancelConstruction(next, hire.id);
    next = cancelled.bank;
    events.push(...cancelled.events);
  }
  if (leaving < total) {
    next.staff.find((s) => s.id === staffId).count = total - leaving;
  } else {
    dropStaff(next, staffId);
    // Quem seria substituído saiu antes: a promoção vira contratação comum "procurando" (D-137).
    const promo = next.construction.find((x) => x.kind === "hire" && x.data?.replacesId === staffId);
    if (promo) {
      promo.data.staffId = adoptPromotion(next, promo.data.member).id;
      promo.data.member = null;
      promo.data.replacesId = null;
    }
  }
  const opensVacancy = vacancies(next, c)[member.role] - before;
  const roleName = c.catalog.roles[member.role].name.toLowerCase();
  const who = leaving < total ? `${leaving} de ${member.name}` : member.name;
  events.push({
    type: "staff-removed",
    staff: clone(member),
    reason,
    count: leaving,
    opensVacancy,
    text: `${who}: ${cause.name.toLowerCase()}.` +
      (opensVacancy > 0 ? ` Vaga de ${roleName} aberta (${opensVacancy}).` : "")
  });
  return { bank: next, events, pending: [], opensVacancy };
}

/**
 * Cancela uma contratação em andamento (obra "hire"), sem reembolso (D-123). Promoção pendente
 * (data.member): só a obra sai e o funcionário antigo continua (D-26). Contratação normal: sai a obra e
 * o funcionário "procurando" correspondente.
 * @param {object} bank @param {string} constructionId @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], item:object}}
 */
export function cancelHire(bank, constructionId, ctx) {
  const target = bank.construction.find((x) => x.id === constructionId);
  if (target?.kind !== "hire") {
    throw new RuleError("NOT_FOUND", `Contratação em andamento não encontrada: ${constructionId}.`);
  }
  const cancelled = cancelConstruction(bank, constructionId);
  const next = cancelled.bank;
  const item = cancelled.item;
  const events = [...cancelled.events];
  if (!item.data?.member) {
    const staffId = item.data?.staffId ?? item.targetId;
    const member = next.staff.find((s) => s.id === staffId && s.status === SEARCHING);
    if (member) {
      dropStaff(next, staffId);
      events.push({ type: "staff-hire-cancelled", staff: clone(member), text: `Contratação de ${member.name} cancelada.` });
    }
  }
  return { bank: next, events, pending: [], item };
}

/**
 * Marca ou desmarca um funcionário como suspeito (D-29: só aviso, sem efeito mecânico).
 * @param {object} bank @param {string} staffId @param {boolean} suspect
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function setSuspect(bank, staffId, suspect) {
  findStaff(bank, staffId);
  const next = clone(bank);
  const member = next.staff.find((s) => s.id === staffId);
  member.suspect = suspect === true;
  const text = member.suspect ? `${member.name} está sob suspeita.` : `${member.name} não está mais sob suspeita.`;
  return { bank: next, events: [{ type: "staff-suspect", staffId, suspect: member.suspect, text }], pending: [] };
}
