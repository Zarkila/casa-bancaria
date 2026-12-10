/**
 * Suspeitos e casos (v1.1): abrir o caso, d6 secreto do culpado, descartes automáticos, ecos, investigar
 * (fundador e investigador), acusar, desfecho (metade da perda), Sentinela, Sabujo, Doppelgänger, Oráculo e
 * Sala de Interrogatórios.
 * Fonte: `A Casa Bancaria2.pdf` p.7–8 ("Suspeitos", "Ecos", "Investigar", "Acusar", "Desfecho"), p.2
 * ("Investigador", "Investigador (opcional)"), p.3 (Sentinela, Sabujo, Doppelgänger, Oráculo), p.8 (Sala de
 * Interrogatórios); D-302, D-316, D-338, D-343, D-350..D-358.
 *
 * Estado: `bank.cases` (campo de topo da v2, criado em createBank/migração — G06).
 * Caso: { id, name, status "open"|"closed", outcome null|"caught"|"no-culprit"|"fled"|"dropped",
 *   openedAtRest, closedAtRest, pendingId, complication {type, base, severity}, source, businessId, businessIds,
 *   loss, lossPending, suspects:[{ staffId, name, role, extraordinaryId, status "suspect"|"cleared"|"left",
 *   reason }], culprit { roll, exists, staffId, ineligible } (SEGREDO), setupDone, successes, tests:[...],
 *   echoes:[{ rest, check, echoId, roll }], nextEchoAtRest, nextAdvantage, watch null|{ staffId, sentinelStaffId },
 *   doppelgangerUsed, oracle null|{...}, clues:[...], investigatorTestedAtRest, recovery null|{...} }.
 * `staff[].suspect` (marca de exibição) = está entre os suspeitos restantes de algum caso aberto.
 *
 * Segredo: eventos e pendências com `secret: true` são só do Mestre (a interface os esconde dos jogadores).
 *   caseView(..., { forGM: false }) nunca expõe o culpado nem se há culpado; o ritmo também não: case-setup,
 *   case-reveal e case-resign são SEMPRE pendências do Mestre (D-359), então `ready` (= o Mestre já confirmou a
 *   abertura) é igual com e sem culpado.
 *
 * Pendências criadas (todas bloqueiam o descanso; resposta via decisions.applyDecision):
 *   case-setup (secreta) ... SEMPRE ao abrir (D-359): grupos culprit | discard | doppelganger (opcional) | clue
 *                            (texto, opcional); sem grupos o Mestre só confirma ({}) → setupCase
 *   case-reveal (secreta) .. SEMPRE no sucesso com 2+ restantes: choice = inocente (context.suggested) → revealInnocent
 *   case-resign (secreta) .. SEMPRE no eco 4: choice = suspeito, ou RESIGN_NONE se ninguém pode (context.suggested)
 *                            → resignSuspect
 *   case-discard (secreta) . choice = inocente descartado pelo Doppelgänger → useDoppelganger
 *   case-offended .......... { suspect, choice: "pay-vault"|"pay-external"|"leave" } → resolveOffended
 *   case-fee ............... choice "vault"|"external" (100 po do Doppelgänger por caso resolvido) → payCaseFee
 *   case-recovery .......... { loss } (perda ainda pendente: assalto narrado/rolado de novo) → recoverCaseLoss
 *   Acusar cria a pendência "complication-choice" da Revolta leve (complications.mjs).
 *
 * API — consultas
 *   casesOf(bank) → bank.cases               openCases(bank) → casos abertos
 *   remainingSuspects(kase) → suspeitos restantes
 *   investigationDc(bank, ctx) → CD do nível (13/15/17)
 *   openCaseGroups(context, ctx) → grupos da pendência "open-case" (key "suspects", multiple, count)
 *   caseView(bank, caseId, { forGM }, ctx) / casesView(bank, { forGM }, ctx) → visão para a interface
 *   caseOptions(bank, caseId, ctx) → o que dá para fazer agora (fundador, investigador, Sala, Oráculo,
 *       Doppelgänger, Sentinelas)
 *   oracleCooldownKey(staffId) · hasEchoBusinessDisadvantage(bank) · ECHO_BUSINESS_DISADVANTAGE
 *
 * API — operações ({ bank, events, pending, ... })
 *   async openCase(bank, { context, suspects, pendingId? }, ctx) → { ..., caseId }   resposta da "open-case"
 *   setupCase(bank, caseId, { culprit, discard, doppelganger, clue }, ctx)
 *   async investigate(bank, { caseId, by: "founder"|"investigator", skill: "inv"|"ins", founderBonus,
 *       useInterrogationRoom, extraBonusParts, advantage, disadvantage }, ctx) → { ..., roll, success }
 *   async investigatorRestTests(bank, ctx, { interrogationRoomCaseId, extraBonusParts }?) → { ..., results }
 *       (motor, fim de cada descanso longo: um teste do investigador por caso aberto)
 *   async caseEchoes(bank, ctx) → (motor, a cada descanso: d6 de eco dos casos com 3 descansos completos)
 *   revealInnocent(bank, caseId, staffId, ctx) · resignSuspect(bank, caseId, staffId, ctx)
 *   resolveOffended(bank, caseId, { staffId, choice }, ctx) · payCaseFee(bank, context, choice, ctx)
 *   recoverCaseLoss(bank, caseId, loss, ctx) · setCaseLoss(bank, caseId, loss)
 *   async accuse(bank, { caseId, staffId }, ctx) → { ..., culprit }
 *   askOracle(bank, { caseId, staffId, oracleId? }, ctx) → { ..., answer }
 *   useDoppelganger(bank, { caseId, staffId?, doppelgangerId? }, ctx)   sem staffId → pendência "case-discard"
 *   watchSuspect(bank, { caseId, staffId|null, sentinelId? }, ctx)
 *   closeCase(bank, caseId, { outcome: "caught"|"dropped" }, ctx)   recaptura do fugitivo / Mestre encerra
 *   refreshCases(bank, ctx)   suspeitos que deixaram a equipe por outro motivo (o motor chama antes dos ecos)
 *   consumeEchoBusinessDisadvantage(bank) → { ..., consumed }   (G06: no próximo teste de negócio)
 *
 * Códigos de erro: NOT_FOUND, CASE_CLOSED, CASE_NOT_READY, CASE_ALREADY_SET_UP, INVALID_PENDING,
 *   INVALID_SUSPECTS, CHOICE_REQUIRED, INVALID_ANSWER, INVALID_BY, INVALID_SKILL, INVALID_BONUS,
 *   FOUNDER_ALREADY_INVESTIGATED, INVESTIGATOR_ALREADY_TESTED, NO_INVESTIGATOR, NOT_SUSPECT, NO_ORACLE,
 *   ORACLE_USED, ORACLE_RECHARGING, NO_DOPPELGANGER, DOPPELGANGER_USED, MIN_SUSPECTS, NO_SENTINEL,
 *   INVALID_OUTCOME, CANNOT_CLOSE, INVALID_AMOUNT, INVALID_ROLL (+ os de modules, funds, staff, rolls).
 */
import { RuleError, clone, roundPo } from "./util.mjs";
import { withDefaults, uniqueId } from "./state.mjs";
import { canUse, markUsed, addEffect, removeEffect, activeEffects } from "./clock.mjs";
import { pay, receive } from "./funds.mjs";
import { addBusinessLoss } from "./business.mjs";
import { activeStaff, investigatorInfo, extraordinaryOf, removeStaff, payroll, payrollLines } from "./staff.mjs";
import { interrogationRoomStatus, useModule } from "./modules.mjs";
import { resolvePendingComplication } from "./complications.mjs";
import { rollCheck } from "./rolls.mjs";
import { manualBonusEffects } from "./manual.mjs";

/** Módulo Sala de Interrogatórios (R-MOD-30). */
export const INTERROGATION_ROOM_ID = "sala-de-interrogatorios";
/** Efeito do banco do eco "Clima ruim": o próximo teste de negócio tem desvantagem (D-354). */
export const ECHO_BUSINESS_DISADVANTAGE = "echo-business-disadvantage";
/** Recarga "um teste de investigação do fundador por descanso" (D-352). */
const FOUNDER_KEY = "case-founder-investigation";
/** Resposta da pendência "case-resign" quando nenhum suspeito pode pedir demissão (D-359). */
export const RESIGN_NONE = "none";

/** Chave da recarga das visões do Oráculo cego (1×/15 — R-EXT-72). @param {string} staffId @returns {string} */
export function oracleCooldownKey(staffId) {
  return `extra-oracle:${staffId}`;
}

/** Casos do banco. @param {object} bank @returns {object[]} */
export function casesOf(bank) {
  return bank.cases;
}

/** Casos em aberto. @param {object} bank @returns {object[]} */
export function openCases(bank) {
  return casesOf(bank).filter((k) => k.status === "open");
}

/** Suspeitos restantes de um caso. @param {object} kase @returns {object[]} */
export function remainingSuspects(kase) {
  return kase.suspects.filter((x) => x.status === "suspect");
}

const remaining = remainingSuspects;
const remainingIds = (k) => remaining(k).map((x) => x.staffId);

/**
 * CD dos testes de investigação = CD do nível (13/15/17 — R-SUS-10).
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {number}
 */
export function investigationDc(bank, ctx) {
  const c = withDefaults(ctx);
  return c.catalog.levels[Math.max(1, bank.level)].investigationDc;
}

function findCase(bank, caseId) {
  const k = casesOf(bank).find((x) => x.id === caseId);
  if (!k) throw new RuleError("NOT_FOUND", `Caso não encontrado: ${caseId}.`);
  return k;
}

function openCaseOf(bank, caseId) {
  const k = findCase(bank, caseId);
  if (k.status !== "open") throw new RuleError("CASE_CLOSED", `${k.name} já foi encerrado.`);
  return k;
}

function readyCase(bank, caseId) {
  const k = openCaseOf(bank, caseId);
  if (!k.setupDone) {
    throw new RuleError("CASE_NOT_READY", `${k.name}: o Mestre ainda não concluiu as escolhas da abertura do caso.`);
  }
  return k;
}

/** Sessão de trabalho: banco novo + eventos/pendências acumulados. */
function session(bank) {
  const s = { bank: clone(bank), events: [], pending: [] };
  s.merge = (r) => {
    s.bank = r.bank;
    s.events.push(...r.events);
    s.pending.push(...r.pending);
    return r;
  };
  s.kase = (id) => s.bank.cases.find((k) => k.id === id);
  s.push = (ev) => s.events.push(ev);
  s.out = (extra = {}) => {
    syncFlags(s.bank);
    return { bank: s.bank, events: s.events, pending: s.pending, ...extra };
  };
  return s;
}

/** staff[].suspect = está entre os suspeitos restantes de algum caso aberto. */
function syncFlags(bank) {
  const ids = new Set(openCases(bank).flatMap(remainingIds));
  for (const member of bank.staff) member.suspect = ids.has(member.id);
}

const isActive = (bank, staffId) => activeStaff(bank).some((s) => s.id === staffId);

function need(value, valid, what) {
  if (value === undefined || value === null || value === "") {
    throw new RuleError("CHOICE_REQUIRED", `Escolha obrigatória: ${what}.`);
  }
  if (!valid) throw new RuleError("INVALID_ANSWER", `Escolha inválida para ${what}: ${value}.`);
}

function neverCulprit(c, extraordinaryId) {
  if (!extraordinaryId) return false;
  return c.catalog.cases.culprit.neverCulprit.includes(extraordinaryId) ||
    c.catalog.extraordinary[extraordinaryId]?.effects?.neverCulprit === true;
}

function staffLabel(c, x) {
  const name = x.name || c.catalog.extraordinary[x.extraordinaryId]?.name || c.catalog.roles[x.role].name;
  return name;
}

const optionOf = (c, x) => ({ id: x.staffId, label: `${x.name} (${c.catalog.roles[x.role].name})`, value: x.staffId });

/** Investigadores extraordinários ativos com um efeito, que não sejam suspeitos restantes do caso (D-351). */
function helpers(bank, k, key, c) {
  const ids = remainingIds(k);
  return extraordinaryOf(bank, c).filter((e) => e.effects[key] && !ids.includes(e.staffId));
}

function isWatched(bank, k, staffId) {
  return k.watch !== null && k.watch.staffId === staffId && isActive(bank, k.watch.sentinelStaffId);
}

function setStatus(k, staffId, status, reason) {
  const x = k.suspects.find((y) => y.staffId === staffId);
  x.status = status;
  x.reason = reason;
  return x;
}

function leaveBank(s, staffId, reason, c) {
  if (isActive(s.bank, staffId)) s.merge(removeStaff(s.bank, staffId, reason, { count: 1 }, c));
}

// ---------------------------------------------------------------------------------------------- tabelas

function span(faces) {
  return [faces[0], faces[faces.length - 1]];
}

function culpritTable(c) {
  const r = c.catalog.cases.culprit;
  return {
    title: "d6 secreto do Mestre: há culpado?",
    rows: [
      { range: span(r.noCulpritFaces), label: "Sem culpado: foi um acidente ou um engano" },
      { range: span(r.culpritFaces), label: "Há culpado: o Mestre escolhe um dos suspeitos" }
    ]
  };
}

function echoCheckTable(c, hasCulprit) {
  const r = c.catalog.echoRules;
  const faces = hasCulprit ? r.facesWithCulprit : r.facesWithoutCulprit;
  const [lo, hi] = span(faces);
  return {
    title: `Eco? (${hasCulprit ? "há culpado" : "sem culpado"})`,
    rows: [{ range: [lo, hi], label: "Ocorre um eco" }, { range: [hi + 1, 6], label: "Nada acontece" }]
  };
}

function echoTable(c) {
  return {
    title: "Tabela de ecos (d6)",
    rows: c.catalog.echoOrder.map((id) => {
      const e = c.catalog.echoes[id];
      return { range: [e.d6, e.d6], label: e.name, detail: e.text };
    })
  };
}

// ------------------------------------------------------------------------------------------ abrir o caso

/**
 * Grupos da pendência "open-case" (vinda das complicações — D-343): o Mestre escolhe exatamente `count`
 * suspeitos entre os candidatos, com um da função exigida (`mustInclude`) quando houver.
 * @param {object} context contexto da pendência @param {{catalog?:object}} [ctx] @returns {object[]}
 */
export function openCaseGroups(context, ctx) {
  const c = withDefaults(ctx);
  const candidates = (context.candidates ?? []).filter((x) => x.role !== "investigador");
  const count = Math.min(context.count, candidates.length);
  if (count === 0) return [];
  const roles = [context.mustInclude].flat().filter(Boolean);
  const names = roles.map((r) => c.catalog.roles[r].name.toLowerCase());
  const extra = names.length > 0 ? ` (um deles ${names.join(" ou ")})` : "";
  return [{
    key: "suspects",
    label: `Suspeitos: escolha ${count}${extra}`,
    multiple: true,
    required: true,
    count,
    options: candidates.map((x) => optionOf(c, { ...x, name: staffLabel(c, x) }))
  }];
}

/** Escolhas da abertura (secretas): culpado, descarte do investigador, Doppelgänger, pista do Sabujo. */
function buildSetup(bank, k, c) {
  const min = c.catalog.cases.autoDiscardMinSuspects;
  const n = remaining(k).length;
  const ids = remainingIds(k);
  const info = investigatorInfo(bank, c, { excludeStaffIds: ids });
  const eligible = remaining(k).filter((x) => !neverCulprit(c, x.extraordinaryId)).map((x) => x.staffId);
  const needsCulprit = k.culprit.exists && k.culprit.staffId === null;
  const discard = info.discardInnocentOnOpen && n - 1 >= min;
  const dopp = helpers(bank, k, "discardInnocentOncePerCase", c);
  const doppelganger = dopp.length > 0 && n - (discard ? 1 : 0) - 1 >= min ? dopp[0] : null;
  const hound = helpers(bank, k, "clueOnOpen", c)[0] ?? null;
  const options = remaining(k).filter((x) => x.staffId !== k.culprit.staffId).map((x) => optionOf(c, x));
  const groups = [];
  if (needsCulprit) {
    groups.push({
      key: "culprit", label: "Culpado (escolha secreta do Mestre)", multiple: false, required: true,
      options: remaining(k).filter((x) => eligible.includes(x.staffId)).map((x) => optionOf(c, x))
    });
  }
  if (discard) {
    groups.push({ key: "discard", label: "Investigador: descarte de imediato um suspeito inocente", multiple: false, required: true, options });
  }
  if (doppelganger) {
    groups.push({
      key: "doppelganger", label: `${doppelganger.name}: descartar agora um suspeito inocente (opcional; pode ser depois)`,
      multiple: false, required: false, options
    });
  }
  if (hound) {
    groups.push({
      key: "clue", multiple: false, required: false, input: "text", options: [],
      label: k.culprit.exists
        ? `${hound.name}: pista vaga sobre o culpado (uma função ou um traço dele)`
        : `${hound.name}: não há culpado — dê uma pista inconclusiva`
    });
  }
  return { groups, eligible, needsCulprit, discard, doppelganger, hound };
}

/**
 * Abre o caso (resposta da pendência "open-case" — R-SUS-01..R-SUS-06, R-INV-08, R-INV-10, R-EXT-68, R-EXT-70):
 * valida os suspeitos escolhidos pelo Mestre, cria o caso (eles continuam trabalhando), rola o d6 SECRETO do
 * culpado (meta.secret, meta.table) e devolve a pendência secreta "case-setup" quando há escolhas a fazer.
 * @param {object} bank @param {{context:object, suspects:string[], pendingId?:string}} args
 * @param {{catalog?:object, roller:Function}} ctx
 * @returns {Promise<{bank:object, events:object[], pending:object[], caseId:string|null}>}
 */
export async function openCase(bank, args, ctx) {
  const c = withDefaults(ctx);
  const { context, suspects, pendingId = null } = args ?? {};
  if (!context || !Array.isArray(context.candidates)) {
    throw new RuleError("INVALID_PENDING", "Pendência de caso sem candidatos.");
  }
  const s = session(bank);
  const activeIds = new Set(activeStaff(bank).filter((x) => x.role !== "investigador").map((x) => x.id));
  const candidates = context.candidates.filter((x) => x.role !== "investigador" && activeIds.has(x.staffId));
  if (candidates.length === 0) {
    s.push({ type: "suspects-none", text: "Não há mais funcionários para ficarem sob suspeita: nenhum caso é aberto." });
    return s.out({ caseId: null });
  }
  const count = Math.min(context.count, candidates.length);
  const chosen = Array.isArray(suspects) ? suspects : [];
  const valid = new Set(chosen).size === chosen.length && chosen.length === count &&
    chosen.every((id) => candidates.some((x) => x.staffId === id));
  if (!valid) {
    throw new RuleError("INVALID_SUSPECTS", `Escolha exatamente ${count} suspeito(s) diferentes entre os funcionários da lista.`);
  }
  const roles = [context.mustInclude].flat().filter(Boolean);
  const picked = candidates.filter((x) => chosen.includes(x.staffId));
  if (roles.length > 0 && candidates.some((x) => roles.includes(x.role)) && !picked.some((x) => roles.includes(x.role))) {
    const names = roles.map((r) => c.catalog.roles[r].name.toLowerCase()).join(" ou ");
    throw new RuleError("INVALID_SUSPECTS", `Um dos suspeitos precisa ser ${names}.`);
  }
  const comp = context.complication;
  const name = `${c.catalog.complications[comp.type].name} ${c.catalog.severities[comp.severity].name.toLowerCase()}`;
  const rest = bank.clock.rest;
  const id = uniqueId(s.bank.cases.map((k) => k.id), `caso-${s.bank.cases.length + 1}`);
  const kase = {
    id, name: `Caso ${s.bank.cases.length + 1}: ${name}`, status: "open", outcome: null, openedAtRest: rest, closedAtRest: null,
    pendingId, complication: clone(comp), source: context.source ?? null, businessId: context.businessId ?? null,
    businessIds: [...(context.businessIds ?? [])], loss: context.loss ?? 0, lossPending: context.lossPending === true,
    suspects: chosen.map((sid) => {
      const x = candidates.find((y) => y.staffId === sid);
      return { staffId: sid, name: staffLabel(c, x), role: x.role, extraordinaryId: x.extraordinaryId ?? null, status: "suspect", reason: null };
    }),
    culprit: { roll: null, exists: false, staffId: null, ineligible: false },
    setupDone: false, successes: 0, tests: [], echoes: [], nextEchoAtRest: rest + c.catalog.echoRules.everyRests,
    nextAdvantage: false, watch: null, doppelgangerUsed: false, oracle: null, clues: [], investigatorTestedAtRest: null,
    recovery: null
  };
  s.bank.cases.push(kase);
  s.push({
    type: "case-opened", caseId: id,
    text: `${kase.name} aberto. Suspeitos: ${kase.suspects.map((x) => x.name).join(", ")} (continuam trabalhando normalmente).`
  });
  const rules = c.catalog.cases.culprit;
  const roll = (await c.roller(rules.die, {
    kind: "case-culprit", label: `${kase.name}: d6 secreto do Mestre`, secret: true, table: culpritTable(c), context: { caseId: id }
  })).total;
  kase.culprit.roll = roll;
  const eligible = kase.suspects.filter((x) => !neverCulprit(c, x.extraordinaryId));
  let text;
  if (!rules.culpritFaces.includes(roll)) {
    text = `d6 secreto = ${roll}: não há culpado (acidente ou engano).`;
  } else if (eligible.length === 0) {
    kase.culprit.ineligible = true;
    text = `d6 secreto = ${roll}: haveria culpado, mas nenhum suspeito pode sê-lo (o Diabo contratual e o Vampiro banqueiro nunca são culpados) — o caso fica sem culpado.`;
  } else {
    kase.culprit.exists = true;
    if (eligible.length === 1) kase.culprit.staffId = eligible[0].staffId;
    text = eligible.length === 1
      ? `d6 secreto = ${roll}: há culpado — ${eligible[0].name} (o único suspeito que pode ser culpado).`
      : `d6 secreto = ${roll}: há culpado; o Mestre escolhe qual dos suspeitos.`;
  }
  s.push({ type: "case-culprit-roll", caseId: id, roll, secret: true, text: `${kase.name}: ${text}` });
  // Sempre há a pendência secreta (sem escolhas, o Mestre só confirma), para o ritmo não denunciar o culpado (D-359).
  const setup = buildSetup(s.bank, kase, c);
  s.pending.push({
    id: `case-setup-${id}`, kind: "case-setup", secret: true,
    prompt: setup.groups.length > 0
      ? `${kase.name}: escolhas do Mestre ao abrir o caso (em segredo).`
      : `${kase.name}: confirme a abertura do caso (nada a escolher).`,
    options: [], context: { caseId: id, groups: setup.groups }
  });
  return s.out({ caseId: id });
}

/**
 * Conclui as escolhas secretas da abertura (pendência "case-setup"): culpado (R-SUS-05, R-SUS-06), descarte do
 * investigador Experiente/Mestre (R-INV-08), descarte opcional do Doppelgänger (R-EXT-70), pista do Sabujo
 * (R-EXT-68). Descartes nunca deixam menos de 2 suspeitos (R-INV-10) e nunca atingem o culpado.
 * @param {object} bank @param {string} caseId
 * @param {{culprit?:string, discard?:string, doppelganger?:string, clue?:string}} answer @param {object} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function setupCase(bank, caseId, answer, ctx) {
  const c = withDefaults(ctx);
  const k0 = openCaseOf(bank, caseId);
  if (k0.setupDone) throw new RuleError("CASE_ALREADY_SET_UP", `${k0.name}: a abertura já foi concluída.`);
  const s = session(bank);
  const k = s.kase(caseId);
  const a = answer ?? {};
  const setup = buildSetup(s.bank, k, c);
  if (setup.needsCulprit) {
    need(a.culprit, setup.eligible.includes(a.culprit), "o culpado");
    k.culprit.staffId = a.culprit;
    const x = k.suspects.find((y) => y.staffId === a.culprit);
    s.push({ type: "case-culprit-chosen", caseId, staffId: a.culprit, secret: true, text: `${k.name}: o culpado é ${x.name} (segredo do Mestre).` });
  }
  const ids = remainingIds(k);
  const innocent = (sid) => ids.includes(sid) && sid !== k.culprit.staffId;
  if (setup.discard) {
    need(a.discard, innocent(a.discard), "o inocente descartado pelo investigador");
    const x = setStatus(k, a.discard, "cleared", "discard-investigator");
    s.push({ type: "case-suspect-cleared", caseId, staffId: x.staffId, by: "investigator", text: `${k.name}: o investigador descarta ${x.name} (inocente).` });
  }
  const dopp = a.doppelganger;
  if (setup.doppelganger && dopp !== undefined && dopp !== null && dopp !== "") {
    need(dopp, innocent(dopp) && dopp !== a.discard, `o inocente descartado por ${setup.doppelganger.name}`);
    const x = setStatus(k, dopp, "cleared", "discard-doppelganger");
    k.doppelgangerUsed = true;
    s.push({ type: "case-suspect-cleared", caseId, staffId: x.staffId, by: "doppelganger", text: `${k.name}: ${setup.doppelganger.name} descarta ${x.name} (inocente).` });
  }
  if (setup.hound) {
    const text = typeof a.clue === "string" ? a.clue.trim() : "";
    k.clues.push({ staffId: setup.hound.staffId, rest: s.bank.clock.rest, text: text || null });
    s.push({
      type: "case-clue", caseId, staffId: setup.hound.staffId,
      text: text ? `${k.name} — pista de ${setup.hound.name}: ${text}` : `${k.name}: ${setup.hound.name} dá uma pista vaga (o Mestre a descreve).`
    });
  }
  k.setupDone = true;
  return s.out();
}

// ---------------------------------------------------------------------------------------------- desfecho

function applyRecovery(s, caseId, loss, c) {
  const k = s.kase(caseId);
  const amount = roundPo(loss * c.catalog.cases.outcome.recoveryFraction);
  const entry = k.businessId ? s.bank.businesses.find((b) => b.id === k.businessId) : undefined;
  let toBusiness = 0;
  if (entry) {
    toBusiness = Math.min(amount, entry.losses.accrued - entry.losses.paid);
    entry.losses.accrued -= toBusiness;
  }
  const toFounder = amount - toBusiness;
  k.loss = loss;
  k.lossPending = false;
  k.recovery = { loss, amount, toBusiness, toFounder };
  const parts = [];
  if (toBusiness > 0) parts.push(`${toBusiness} po deixam de ser descontados de ${entry.name}`);
  if (toFounder > 0) parts.push(`${toFounder} po voltam ao saldo do fundador no cofre`);
  s.push({
    type: "case-recovery", caseId, loss, amount, toBusiness, toFounder,
    text: `${k.name}: o fundador recupera metade da perda (${loss} po → ${amount} po)${parts.length ? `: ${parts.join("; ")}` : ""}.`
  });
  if (toFounder > 0) s.merge(receive(s.bank, toFounder, { reason: `${k.name}: recuperação`, type: "recuperacao" }, c));
}

function finish(s, caseId, outcome, c) {
  let k = s.kase(caseId);
  if (outcome === "caught") {
    const culprit = k.culprit.staffId;
    const x = k.suspects.find((y) => y.staffId === culprit);
    if (x.status === "suspect") {
      setStatus(k, culprit, "left", "caught");
      leaveBank(s, culprit, "prisao", c);
      k = s.kase(caseId);
    }
  }
  k.status = "closed";
  k.outcome = outcome;
  k.closedAtRest = s.bank.clock.rest;
  k.watch = null;
  const texts = {
    caught: "o culpado é preso",
    "no-culprit": "não havia culpado — sem recuperação, e os ecos cessam",
    fled: "o culpado fugiu (gancho para recuperá-lo em aventura); os ecos cessam",
    dropped: "encerrado pelo Mestre, sem recuperação"
  };
  s.push({ type: "case-closed", caseId, outcome, text: `${k.name} encerrado: ${texts[outcome]}.` });
  if (outcome === "caught") {
    if (k.lossPending) {
      s.pending.push({
        id: `case-recovery-${caseId}`, kind: "case-recovery",
        prompt: `${k.name}: informe a perda causada pela complicação de origem (assalto narrado ou rolado de novo); o fundador recupera metade.`,
        options: [],
        context: {
          caseId,
          groups: [{ key: "loss", label: "Perda da complicação de origem (po)", multiple: false, required: true, input: "number", options: [] }]
        }
      });
    } else {
      applyRecovery(s, caseId, k.loss, c);
    }
  }
  if (outcome === "caught" || outcome === "no-culprit") {
    for (const d of helpers(s.bank, s.kase(caseId), "costPerSolvedCase", c)) {
      const amount = d.effects.costPerSolvedCase;
      s.pending.push({
        id: `case-fee-${caseId}-${d.staffId}`, kind: "case-fee",
        prompt: `${d.name} cobra ${amount} po de despesas de disfarce (${k.name} resolvido).`,
        options: [{ id: "vault", label: "Pagar do saldo no cofre" }, { id: "external", label: "Pagar das fichas" }],
        context: { caseId, staffId: d.staffId, name: d.name, amount }
      });
    }
  }
}

/** Caso aberto sem suspeitos restantes (todos saíram; nunca o culpado): encerra sem culpado (D-355). */
function checkEmpty(s, caseId, c) {
  const k = s.kase(caseId);
  if (k.status === "open" && remaining(k).length === 0) finish(s, caseId, "no-culprit", c);
}

function flee(s, caseId, c) {
  const k = s.kase(caseId);
  const x = setStatus(k, k.culprit.staffId, "left", "fled");
  s.push({
    type: "case-culprit-fled", caseId, staffId: x.staffId,
    text: `${x.name} foge: era o culpado. A vaga fica aberta (gancho para recuperá-lo em aventura).`
  });
  leaveBank(s, x.staffId, "saida", c);
  finish(s, caseId, "fled", c);
}

function revealTruth(s, caseId, c) {
  const k = s.kase(caseId);
  const last = remaining(k)[0];
  if (last.staffId === k.culprit.staffId) {
    k.revealedCulpritId = last.staffId;
    s.push({ type: "case-truth", caseId, staffId: last.staffId, culprit: true, text: `${k.name}: a investigação revela a verdade — ${last.name} é o culpado. O fundador decide se vai prendê-lo.` });
  } else {
    setStatus(k, last.staffId, "cleared", "investigation");
    s.push({ type: "case-truth", caseId, staffId: last.staffId, culprit: false, text: `${k.name}: a investigação revela a verdade — ${last.name} é inocente, e nunca houve culpado.` });
    finish(s, caseId, "no-culprit", c);
  }
}

function applyReveal(s, caseId, staffId) {
  const k = s.kase(caseId);
  const x = setStatus(k, staffId, "cleared", "investigation");
  s.push({ type: "case-suspect-cleared", caseId, staffId, by: "investigation", text: `${k.name}: ${x.name} é inocente (revelado pela investigação).` });
}

function requestReveal(s, caseId) {
  const k = s.kase(caseId);
  const innocents = remaining(k).filter((x) => x.staffId !== k.culprit.staffId);
  // Sempre pendência secreta, mesmo com um só inocente possível (opção sugerida) — D-359.
  s.pending.push({
    id: `case-reveal-${caseId}-${s.bank.clock.rest}-${k.tests.length}`, kind: "case-reveal", secret: true,
    prompt: `${k.name}: a investigação teve sucesso — o Mestre revela um suspeito inocente.`,
    options: innocents.map((x) => ({ id: x.staffId, label: `${x.name} é inocente` })),
    context: { caseId, suggested: innocents.length === 1 ? innocents[0].staffId : null }
  });
}

function suspectPay(bank, staffId, lines) {
  const member = bank.staff.find((x) => x.id === staffId);
  return lines.find((x) => x.staffId === staffId).amount / (member.count ?? 1);
}

function offendedPending(bank, k, c) {
  const lines = payrollLines(bank, c);
  const options = remaining(k).filter((x) => lines.some((line) => line.staffId === x.staffId))
    .map((x) => {
      const option = optionOf(c, x);
      return { ...option, label: `${option.label} — ${suspectPay(bank, x.staffId, lines)} po` };
    });
  return {
    id: `case-offended-${k.id}-${bank.clock.rest}-${k.tests.length}`, kind: "case-offended",
    prompt: `${k.name}: um suspeito se ofende e exige um pagamento extra igual ao próprio salário. Se não receber, vai embora.`,
    options: [],
    context: {
      caseId: k.id,
      groups: [
        { key: "suspect", label: "Suspeito que se ofende e quanto ele cobra (escolha do Mestre)", multiple: false, required: true, options },
        {
          key: "choice", label: "O fundador paga o salário extra?", multiple: false, required: true,
          options: [
            { id: "pay-vault", label: "Pagar do saldo no cofre", value: "pay-vault" },
            { id: "pay-external", label: "Pagar das fichas", value: "pay-external" },
            { id: "leave", label: "Não pagar: ele vai embora (vaga aberta)", value: "leave" }
          ]
        }
      ]
    }
  };
}

function requestOffended(s, caseId, c) {
  const k = s.kase(caseId);
  s.push({ type: "case-offended", caseId, text: `${k.name}: a investigação falha por 5 ou mais. Um suspeito se ofende e exige um pagamento extra igual ao próprio salário.` });
  s.pending.push(offendedPending(s.bank, k, c));
}

// --------------------------------------------------------------------------------------------- investigar

/**
 * Teste de investigação (R-SUS-10..R-SUS-13, R-SUS-17, R-INV-04..R-INV-07, R-INV-09, R-MOD-30): o fundador
 * (Int (Investigação) ou Sab (Intuição) + `founderBonus`; um teste por descanso, além de testar negócios — D-302)
 * ou o investigador (bônus da função, sem os suspeitos do caso) contra a CD do nível, via rollCheck
 * (meta.kind "check", checkType "investigation"). Vantagem: Sala de Interrogatórios (`useInterrogationRoom`, gasta
 * a recarga, podendo ser escolhida na hora via `ctx.chooseInterrogationRoom`) ou o eco "Uma pista". Bônus
 * manuais LIGADOS do Mestre com alvo "investigation" (B5, manual.mjs) valem
 * em todo teste, do fundador ou do investigador (D-391): parcelas `manual: true` e vantagem/desvantagem;
 * `advantage`/`disadvantage`/`extraBonusParts` acrescentam bônus de uma rolagem só.
 * Sucesso: o Mestre revela um inocente (pendência secreta "case-reveal"; automática com um só inocente); com um
 * só suspeito, a verdade. Falha por 5+: o culpado foge (não se vigiado pela Sentinela) ou, sem culpado, um
 * suspeito se ofende ("case-offended"); investigador Mestre: conta como falha comum.
 * @param {object} bank @param {object} spec @param {{catalog?:object, roller:Function}} ctx
 * @returns {Promise<{bank:object, events:object[], pending:object[], roll:object, success:boolean}>}
 */
export async function investigate(bank, spec, ctx) {
  const c = withDefaults(ctx);
  const {
    caseId, by = "founder", skill = "inv", founderBonus, useInterrogationRoom = false, extraBonusParts,
    advantage = false, disadvantage = false
  } = spec ?? {};
  const k0 = readyCase(bank, caseId);
  if (k0.revealedCulpritId) throw new RuleError("CULPRIT_REVEALED", `${k0.name}: a investigação já revelou o culpado.`);
  const rest = bank.clock.rest;
  let parts;
  let who;
  let failByFiveAsFail = false;
  if (by === "founder") {
    if (!c.catalog.cases.investigation.skills.includes(skill)) {
      throw new RuleError("INVALID_SKILL", `Perícia inválida para investigar: ${skill} (use Investigação ou Intuição).`);
    }
    if (typeof founderBonus !== "number" || !Number.isFinite(founderBonus)) {
      throw new RuleError("INVALID_BONUS", `Informe o bônus do fundador em ${c.catalog.skills[skill].text}.`);
    }
    if (bank.cooldowns[FOUNDER_KEY] === rest) {
      throw new RuleError("FOUNDER_ALREADY_INVESTIGATED", "O fundador já dedicou este descanso longo a uma investigação.");
    }
    parts = [{ label: `Fundador: ${c.catalog.skills[skill].text}`, value: founderBonus }];
    who = "o fundador";
  } else if (by === "investigator") {
    const info = investigatorInfo(bank, c, { excludeStaffIds: remainingIds(k0) });
    if (!info.present) {
      throw new RuleError("NO_INVESTIGATOR", "Não há investigador que possa investigar este caso (vaga ou suspeito): só o fundador investiga.");
    }
    if (k0.investigatorTestedAtRest === rest) {
      throw new RuleError("INVESTIGATOR_ALREADY_TESTED", `${k0.name}: o investigador já testou neste descanso.`);
    }
    const cat = info.category === "extraordinario" ? "extraordinário" : c.catalog.tiers[info.category].name;
    parts = [{ label: `Investigador (${cat})`, value: info.bonus }];
    failByFiveAsFail = info.failByFiveAsFail;
    who = "o investigador";
  } else {
    throw new RuleError("INVALID_BY", `Quem investiga: founder ou investigator (recebido: ${by}).`);
  }
  const room = useInterrogationRoom || (typeof c.chooseInterrogationRoom === "function" &&
    interrogationRoomStatus(bank, c).available && (await c.chooseInterrogationRoom({ caseId, name: k0.name, by })) === true);
  const s = session(bank);
  if (by === "founder") s.bank = markUsed(s.bank, FOUNDER_KEY);
  else s.kase(caseId).investigatorTestedAtRest = rest;
  if (room) s.merge(useModule(s.bank, { moduleId: INTERROGATION_ROOM_ID, action: "advantage" }, c));
  const k = s.kase(caseId);
  const clue = k.nextAdvantage;
  k.nextAdvantage = false;
  const manual = manualBonusEffects(s.bank, "investigation");
  const modeSources = {
    advantage: room || clue || advantage === true || manual.advantage,
    disadvantage: disadvantage === true || manual.disadvantage
  };
  const dc = investigationDc(bank, c);
  const roll = await rollCheck(c, {
    checkType: "investigation", label: `${k.name}: investigação ${who.replace(/^o /, "do ")} contra CD ${dc}`, dc,
    bonusParts: [...parts, ...manual.parts], extraBonusParts, modeSources, context: { caseId, by }
  });
  k.tests.push({ rest, by, skill: by === "founder" ? skill : null, dice: roll.dice, die: roll.die, total: roll.total, dc, margin: roll.margin, success: roll.success, mode: roll.mode });
  const how = roll.mode === "advantage" ? " com vantagem" : roll.mode === "disadvantage" ? " com desvantagem" : "";
  const manualText = manual.names.length > 0 ? ` (bônus manuais: ${manual.names.join(", ")})` : "";
  s.push({
    type: "case-investigation", caseId, by, roll, success: roll.success, manualBonuses: manual.names,
    text: `${k.name}: ${who} investiga${how} — ${roll.total} contra CD ${dc}: ${roll.success ? "sucesso" : `falha por ${-roll.margin}`}${manualText}.`
  });
  if (roll.success) {
    k.successes += 1;
    if (remaining(k).length === 1) revealTruth(s, caseId, c);
    else requestReveal(s, caseId);
  } else if (-roll.margin >= c.catalog.cases.investigation.failByMargin) {
    if (failByFiveAsFail) {
      s.push({ type: "case-investigation-softened", caseId, text: `${k.name}: o investigador Mestre conta a falha por 5 ou mais como falha comum.` });
    } else if (k.culprit.exists && isWatched(s.bank, k, k.culprit.staffId)) {
      s.push({ type: "case-flee-blocked", caseId, staffId: k.culprit.staffId, secret: true, text: `${k.name}: o culpado tentaria fugir, mas está sob a vigilância da Sentinela.` });
    } else if (k.culprit.exists) {
      flee(s, caseId, c);
    } else {
      requestOffended(s, caseId, c);
    }
  }
  return s.out({ roll, success: roll.success });
}

/**
 * Para o motor (fim de cada descanso longo — R-INV-04, R-INV-11): o investigador testa sozinho cada caso em
 * aberto (sem os suspeitos do caso — R-INV-06); sem investigador que possa, evento "case-founder-only".
 * Casos ainda sem as escolhas da abertura, ou já testados neste descanso, ficam de fora.
 * @param {object} bank @param {{catalog?:object, roller:Function}} ctx
 * @param {{interrogationRoomCaseId?:string, extraBonusParts?:object[]}} [opts]
 * @returns {Promise<{bank:object, events:object[], pending:object[], results:object[]}>}
 */
export async function investigatorRestTests(bank, ctx, opts = {}) {
  const c = withDefaults(ctx);
  const s = session(bank);
  refreshInto(s, c);
  const results = [];
  for (const id of openCases(s.bank).map((k) => k.id)) {
    const k = s.kase(id);
    if (k.status !== "open" || !k.setupDone || k.revealedCulpritId || k.investigatorTestedAtRest === s.bank.clock.rest) continue;
    const info = investigatorInfo(s.bank, c, { excludeStaffIds: remainingIds(k) });
    if (!info.present) {
      s.push({ type: "case-founder-only", caseId: id, text: `${k.name}: não há investigador que possa investigá-lo (vaga ou suspeito) — o caso só avança pelas investigações do fundador.` });
      continue;
    }
    const r = s.merge(await investigate(s.bank, {
      caseId: id, by: "investigator", useInterrogationRoom: opts.interrogationRoomCaseId === id, extraBonusParts: opts.extraBonusParts
    }, c));
    results.push({ caseId: id, roll: r.roll, success: r.success });
  }
  return s.out({ results });
}

/**
 * Resposta da pendência "case-reveal": o inocente revelado (R-SUS-11). Se, ao responder, só resta um suspeito
 * (sucessos acumulados), o sucesso revela a verdade (R-SUS-12).
 * @param {object} bank @param {string} caseId @param {string} staffId @param {object} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function revealInnocent(bank, caseId, staffId, ctx) {
  const c = withDefaults(ctx);
  const k = openCaseOf(bank, caseId);
  const s = session(bank);
  if (remaining(k).length === 1) {
    revealTruth(s, caseId, c);
    return s.out();
  }
  need(staffId, remainingIds(k).includes(staffId) && staffId !== k.culprit.staffId, "o suspeito inocente revelado");
  applyReveal(s, caseId, staffId);
  return s.out();
}

/**
 * Resposta da pendência "case-offended" (R-SUS-13): o suspeito escolhido pelo Mestre recebe um salário extra
 * (do cofre ou das fichas) ou vai embora (vaga aberta).
 * @param {object} bank @param {string} caseId @param {{staffId:string, choice:string}} answer @param {object} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function resolveOffended(bank, caseId, answer, ctx) {
  const c = withDefaults(ctx);
  const k = findCase(bank, caseId);
  const { staffId, choice } = answer ?? {};
  need(staffId, remainingIds(k).includes(staffId) && isActive(bank, staffId), "o suspeito que se ofende");
  need(choice, ["pay-vault", "pay-external", "leave"].includes(choice), "pagar o salário extra ou deixá-lo ir");
  const s = session(bank);
  const x = s.kase(caseId).suspects.find((y) => y.staffId === staffId);
  if (choice === "leave") {
    setStatus(s.kase(caseId), staffId, "left", "offended");
    s.push({ type: "case-suspect-left", caseId, staffId, text: `${x.name} se ofende e vai embora; a vaga fica aberta.` });
    leaveBank(s, staffId, "saida", c);
    checkEmpty(s, caseId, c);
  } else {
    const amount = suspectPay(s.bank, staffId, payrollLines(s.bank, c));
    s.merge(pay(s.bank, amount, { source: choice === "pay-vault" ? "vault" : "external", reason: `Salário extra para ${x.name} ficar`, type: "folha" }, c));
    s.push({ type: "case-suspect-stays", caseId, staffId, amount, text: `${x.name} recebe o salário extra (${amount} po) e fica.` });
  }
  return s.out();
}

// ------------------------------------------------------------------------------------------------- ecos

async function echoFor(s, caseId, c) {
  const rules = c.catalog.echoRules;
  const rest = s.bank.clock.rest;
  let k = s.kase(caseId);
  k.nextEchoAtRest = rest + rules.everyRests;
  const has = k.culprit.exists;
  const check = (await c.roller(rules.checkDie, {
    kind: "case-echo-check", label: `${k.name}: d6 de eco (a cada ${rules.everyRests} descansos)`, secret: true,
    table: echoCheckTable(c, has), context: { caseId }
  })).total;
  const faces = has ? rules.facesWithCulprit : rules.facesWithoutCulprit;
  if (!faces.includes(check)) {
    k.echoes.push({ rest, check, echoId: null, roll: null });
    s.push({ type: "case-echo-check", caseId, check, echo: false, secret: true, text: `${k.name}: d6 de eco = ${check} — nada acontece.` });
    return;
  }
  s.push({ type: "case-echo-check", caseId, check, echo: true, secret: true, text: `${k.name}: d6 de eco = ${check} — ocorre um eco.` });
  const face = (await c.roller(rules.effectDie, {
    kind: "case-echo", label: `${k.name}: eco`, secret: true, table: echoTable(c), context: { caseId }
  })).total;
  const echo = c.catalog.echoes[c.catalog.echoOrder[face - 1]];
  if (!echo) throw new RuleError("INVALID_ROLL", `Resultado inválido no d6 de eco: ${face}.`);
  k.echoes.push({ rest, check, echoId: echo.id, roll: face });
  s.push({ type: "case-echo", caseId, echoId: echo.id, roll: face, text: `${k.name} — eco: ${echo.text}.` });
  const e = echo.effects;
  if (e.lossPayroll) {
    const amount = payroll(s.bank, c);
    const take = Math.min(amount, s.bank.funds.founder);
    if (take > 0) s.merge(pay(s.bank, take, { reason: `${k.name}: pequeno desvio`, type: "perda-caso" }, c));
    if (take < amount) {
      s.push({ type: "case-echo-short", caseId, amount, taken: take, text: `O saldo do fundador no cofre só cobria ${take} po do desvio de ${amount} po.` });
    }
  } else if (e.nextBusinessTestDisadvantage) {
    s.bank = addEffect(s.bank, { kind: ECHO_BUSINESS_DISADVANTAGE, untilRest: null, data: { name: "Clima ruim (eco)", caseId } });
  } else if (e.lossPct) {
    const target = s.bank.businesses.reduce((best, b) => (best === null || b.capital > best.capital ? b : best), null);
    if (target === null) {
      s.push({ type: "case-echo-no-business", caseId, text: "Não há negócio em andamento: os boatos não custam nada (D-316)." });
    } else {
      s.merge(addBusinessLoss(s.bank, target.id, roundPo(target.capital * e.lossPct), { source: `${k.name}: boatos` }, c));
    }
  } else if (e.suspectResigns) {
    requestResign(s, caseId);
  } else if (e.nextInvestigationAdvantage) {
    k = s.kase(caseId);
    k.nextAdvantage = true;
  }
}

function resignOptions(s, caseId) {
  const k = s.kase(caseId);
  return remaining(k).filter((x) => x.staffId !== k.culprit.staffId && !isWatched(s.bank, k, x.staffId));
}

function applyResign(s, caseId, staffId, c) {
  const x = setStatus(s.kase(caseId), staffId, "left", "resigned");
  s.push({ type: "case-suspect-resigned", caseId, staffId, text: `${x.name} pede demissão; a vaga fica aberta.` });
  leaveBank(s, staffId, "saida", c);
  checkEmpty(s, caseId, c);
}

function requestResign(s, caseId) {
  const k = s.kase(caseId);
  const opts = resignOptions(s, caseId);
  // Sempre pendência secreta (com a opção sugerida, ou "ninguém") — D-359.
  s.pending.push({
    id: `case-resign-${caseId}-${s.bank.clock.rest}`, kind: "case-resign", secret: true,
    prompt: `${k.name}: um suspeito pede demissão — o Mestre escolhe qual (nunca o culpado nem o vigiado pela Sentinela).`,
    options: opts.length > 0
      ? opts.map((x) => ({ id: x.staffId, label: x.name }))
      : [{ id: RESIGN_NONE, label: "Ninguém pode sair: o eco não tem efeito" }],
    context: { caseId, suggested: opts.length === 1 ? opts[0].staffId : opts.length === 0 ? RESIGN_NONE : null }
  });
}

/**
 * Resposta da pendência "case-resign" (eco 4 — R-SUS-09, R-EXT-61, D-354).
 * @param {object} bank @param {string} caseId @param {string} staffId @param {object} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function resignSuspect(bank, caseId, staffId, ctx) {
  const c = withDefaults(ctx);
  const k = openCaseOf(bank, caseId);
  const s = session(bank);
  const opts = resignOptions(s, caseId);
  if (opts.length === 0 && staffId === RESIGN_NONE) {
    s.push({ type: "case-echo-no-effect", caseId, text: `${k.name}: nenhum suspeito pede demissão.` });
    return s.out();
  }
  need(staffId, opts.some((x) => x.staffId === staffId), "o suspeito que pede demissão");
  applyResign(s, caseId, staffId, c);
  return s.out();
}

/**
 * Para o motor (a cada descanso longo — R-SUS-07, R-SUS-09, R-SUS-15): cada caso aberto com 3 descansos desde a
 * abertura (ou o último d6 de eco) rola o d6 SECRETO de eco (eco com 1–4 havendo culpado; 1–2 sem culpado) e, no
 * eco, o d6 da tabela de ecos (meta.table), aplicando o efeito. Casos encerrados não têm ecos.
 * @param {object} bank @param {{catalog?:object, roller:Function}} ctx
 * @returns {Promise<{bank:object, events:object[], pending:object[]}>}
 */
export async function caseEchoes(bank, ctx) {
  const c = withDefaults(ctx);
  const s = session(bank);
  refreshInto(s, c);
  for (const id of openCases(s.bank).map((k) => k.id)) {
    const k = s.kase(id);
    if (k.status !== "open" || !k.setupDone || s.bank.clock.rest < k.nextEchoAtRest) continue;
    await echoFor(s, id, c);
  }
  return s.out();
}

/** Há desvantagem de eco ("Clima ruim") esperando o próximo teste de negócio? @param {object} bank @returns {boolean} */
export function hasEchoBusinessDisadvantage(bank) {
  return activeEffects(bank, ECHO_BUSINESS_DISADVANTAGE).length > 0;
}

/**
 * Gasta a desvantagem do eco "Clima ruim" no teste de negócio que vai ser rolado (G06 chama antes do teste).
 * @param {object} bank @returns {{bank:object, events:object[], pending:object[], consumed:boolean}}
 */
export function consumeEchoBusinessDisadvantage(bank) {
  const effect = activeEffects(bank, ECHO_BUSINESS_DISADVANTAGE)[0];
  if (!effect) return { bank: clone(bank), events: [], pending: [], consumed: false };
  return {
    bank: removeEffect(bank, effect.id),
    events: [{ type: "echo-disadvantage-used", text: "Clima ruim (eco): este teste de negócio tem desvantagem." }],
    pending: [],
    consumed: true
  };
}

// ---------------------------------------------------------------------------------- acusar e habilidades

/**
 * Acusar sem investigar (R-SUS-14): o acusado deixa o banco (vaga aberta; o culpado sai preso) e ocorre uma
 * Revolta da equipe leve (pendência "complication-choice" da G04). Culpado → caso encerrado com recuperação;
 * inocente → o caso continua; sem culpado → encerra sem recuperação.
 * @param {object} bank @param {{caseId:string, staffId:string}} args @param {{catalog?:object, roller?:Function}} ctx
 * @returns {Promise<{bank:object, events:object[], pending:object[], culprit:boolean}>}
 */
export async function accuse(bank, args, ctx) {
  const c = withDefaults(ctx);
  const { caseId, staffId } = args ?? {};
  const k0 = readyCase(bank, caseId);
  const x = remaining(k0).find((suspect) => suspect.staffId === staffId && suspect.role !== "investigador");
  if (!x) throw new RuleError("NOT_SUSPECT", `Não é suspeito em ${k0.name}: ${staffId}.`);
  const s = session(bank);
  const culprit = k0.culprit.staffId === staffId;
  setStatus(s.kase(caseId), staffId, "left", "accused");
  s.push({ type: "case-accused", caseId, staffId, text: `O fundador acusa ${x.name}: ele deixa o banco, e a vaga fica aberta.` });
  leaveBank(s, staffId, culprit ? "prisao" : "saida", c);
  s.merge(await resolvePendingComplication(s.bank, {
    kind: "complication", context: { complication: { type: "revolta", severity: "leve" }, source: "acusação" }
  }, undefined, c));
  if (culprit) {
    s.push({ type: "case-accused-culprit", caseId, staffId, text: `${x.name} era o culpado.` });
    finish(s, caseId, "caught", c);
  } else if (!k0.culprit.exists) {
    s.push({ type: "case-accused-innocent", caseId, staffId, text: `${x.name} era inocente.` });
    finish(s, caseId, "no-culprit", c);
  } else {
    s.push({ type: "case-accused-innocent", caseId, staffId, text: `${x.name} era inocente: o caso continua.` });
  }
  return s.out({ culprit });
}

/**
 * Oráculo cego (R-EXT-72): uma vez por caso, o fundador pergunta se um suspeito é o culpado; a resposta é
 * verdadeira. Visões só 1×/15 descansos (cooldowns["extra-oracle:<staffId>"], janelas da D-120).
 * @param {object} bank @param {{caseId:string, staffId:string, oracleId?:string}} args @param {object} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], answer:boolean}}
 */
export function askOracle(bank, args, ctx) {
  const c = withDefaults(ctx);
  const { caseId, staffId, oracleId } = args ?? {};
  const k = readyCase(bank, caseId);
  const oracle = helpers(bank, k, "askCulpritOncePerCase", c).find((o) => oracleId === undefined || o.staffId === oracleId);
  if (!oracle) throw new RuleError("NO_ORACLE", "Não há Oráculo cego que possa responder sobre este caso.");
  if (k.oracle !== null) throw new RuleError("ORACLE_USED", `${k.name}: o Oráculo já respondeu neste caso.`);
  const key = oracleCooldownKey(oracle.staffId);
  if (!canUse(bank, key, oracle.effects.visionsOncePer)) {
    throw new RuleError("ORACLE_RECHARGING", `${oracle.name} só tem visões uma vez a cada ${oracle.effects.visionsOncePer} descansos longos.`);
  }
  if (!remainingIds(k).includes(staffId)) throw new RuleError("NOT_SUSPECT", `Não é suspeito em ${k.name}: ${staffId}.`);
  const answer = k.culprit.staffId === staffId;
  const s = session(bank);
  s.bank = markUsed(s.bank, key);
  const x = k.suspects.find((y) => y.staffId === staffId);
  s.kase(caseId).oracle = { oracleStaffId: oracle.staffId, staffId, answer, rest: bank.clock.rest };
  s.push({
    type: "case-oracle", caseId, staffId, answer,
    text: `${oracle.name} responde: ${x.name} ${answer ? "É" : "NÃO é"} o culpado.`
  });
  return s.out({ answer });
}

/**
 * Doppelgänger infiltrado (R-EXT-70): uma vez por caso, descarta um suspeito inocente (o Mestre escolhe; sem
 * `staffId` devolve a pendência secreta "case-discard"). Nunca deixa menos de 2 suspeitos (R-INV-10).
 * @param {object} bank @param {{caseId:string, staffId?:string, doppelgangerId?:string}} args @param {object} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function useDoppelganger(bank, args, ctx) {
  const c = withDefaults(ctx);
  const { caseId, staffId, doppelgangerId } = args ?? {};
  const k = readyCase(bank, caseId);
  const d = helpers(bank, k, "discardInnocentOncePerCase", c).find((o) => doppelgangerId === undefined || o.staffId === doppelgangerId);
  if (!d) throw new RuleError("NO_DOPPELGANGER", "Não há Doppelgänger infiltrado que possa agir neste caso.");
  if (k.doppelgangerUsed) throw new RuleError("DOPPELGANGER_USED", `${k.name}: o Doppelgänger já descartou um suspeito neste caso.`);
  if (remaining(k).length - 1 < c.catalog.cases.autoDiscardMinSuspects) {
    throw new RuleError("MIN_SUSPECTS", "Descartes automáticos nunca deixam menos de 2 suspeitos.");
  }
  const s = session(bank);
  const innocents = remaining(k).filter((x) => x.staffId !== k.culprit.staffId);
  if (staffId === undefined) {
    s.pending.push({
      id: `case-discard-${caseId}-${bank.clock.rest}`, kind: "case-discard", secret: true,
      prompt: `${k.name}: ${d.name} descarta um suspeito inocente — o Mestre escolhe qual.`,
      options: innocents.map((x) => ({ id: x.staffId, label: x.name })),
      context: { caseId, doppelgangerId: d.staffId }
    });
    return s.out();
  }
  need(staffId, innocents.some((x) => x.staffId === staffId), "o inocente descartado pelo Doppelgänger");
  const kk = s.kase(caseId);
  kk.doppelgangerUsed = true;
  const x = setStatus(kk, staffId, "cleared", "discard-doppelganger");
  s.push({ type: "case-suspect-cleared", caseId, staffId, by: "doppelganger", text: `${k.name}: ${d.name} descarta ${x.name} (inocente).` });
  return s.out();
}

/**
 * Sentinela de olhos múltiplos (R-EXT-61): vigia um suspeito por vez (entre todos os casos); o vigiado não foge
 * e o eco de demissão não o atinge. `staffId: null` tira a vigilância deste caso.
 * @param {object} bank @param {{caseId:string, staffId:string|null, sentinelId?:string}} args @param {object} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function watchSuspect(bank, args, ctx) {
  const c = withDefaults(ctx);
  const { caseId, staffId, sentinelId } = args ?? {};
  const k = readyCase(bank, caseId);
  const sentinel = extraordinaryOf(bank, c).find((e) => e.effects.watchesSuspect && (sentinelId === undefined || e.staffId === sentinelId));
  if (!sentinel) throw new RuleError("NO_SENTINEL", "Não há Sentinela de olhos múltiplos na equipe.");
  const s = session(bank);
  if (staffId === null) {
    s.kase(caseId).watch = null;
    s.push({ type: "case-watch", caseId, staffId: null, text: `${k.name}: ${sentinel.name} deixa de vigiar.` });
    return s.out();
  }
  if (!remainingIds(k).includes(staffId)) throw new RuleError("NOT_SUSPECT", `Não é suspeito em ${k.name}: ${staffId}.`);
  for (const other of s.bank.cases) {
    if (other.watch?.sentinelStaffId === sentinel.staffId) other.watch = null;
  }
  s.kase(caseId).watch = { staffId, sentinelStaffId: sentinel.staffId };
  const x = k.suspects.find((y) => y.staffId === staffId);
  s.push({ type: "case-watch", caseId, staffId, text: `${k.name}: ${sentinel.name} vigia ${x.name}.` });
  return s.out();
}

/**
 * O Mestre encerra um caso: "caught" (culpado preso — também o fugitivo recapturado em aventura; dá a
 * recuperação) ou "dropped" (caso aberto encerrado sem recuperação).
 * @param {object} bank @param {string} caseId @param {{outcome:"caught"|"dropped"}} args @param {object} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function closeCase(bank, caseId, args, ctx) {
  const c = withDefaults(ctx);
  const k = findCase(bank, caseId);
  const outcome = args?.outcome;
  if (outcome !== "caught" && outcome !== "dropped") {
    throw new RuleError("INVALID_OUTCOME", `Desfecho inválido: ${outcome} (use caught ou dropped).`);
  }
  const ok = outcome === "caught"
    ? k.culprit.exists && k.culprit.staffId !== null && (k.status === "open" || k.outcome === "fled")
    : k.status === "open";
  if (!ok) throw new RuleError("CANNOT_CLOSE", `${k.name} não pode ser encerrado assim (${outcome}).`);
  const s = session(bank);
  finish(s, caseId, outcome, c);
  return s.out();
}

/**
 * Informa a perda da complicação de origem quando ela ainda estava pendente (assalto narrado ou rolado de
 * novo) — só com o caso aberto.
 * @param {object} bank @param {string} caseId @param {number} loss
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function setCaseLoss(bank, caseId, loss) {
  checkLoss(loss);
  const k = openCaseOf(bank, caseId);
  const s = session(bank);
  Object.assign(s.kase(caseId), { loss, lossPending: false });
  s.push({ type: "case-loss", caseId, loss, text: `${k.name}: perda da complicação de origem = ${loss} po.` });
  return s.out();
}

function checkLoss(loss) {
  if (typeof loss !== "number" || !Number.isFinite(loss) || loss < 0) {
    throw new RuleError("INVALID_AMOUNT", `Perda inválida: ${loss}. Informe um valor em po ≥ 0.`);
  }
}

/**
 * Resposta da pendência "case-recovery": aplica a recuperação (metade) com a perda informada pelo Mestre.
 * @param {object} bank @param {string} caseId @param {number} loss @param {object} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function recoverCaseLoss(bank, caseId, loss, ctx) {
  const c = withDefaults(ctx);
  checkLoss(loss);
  const k = findCase(bank, caseId);
  if (k.outcome !== "caught" || k.recovery !== null) {
    throw new RuleError("CANNOT_CLOSE", `${k.name}: não há recuperação a aplicar.`);
  }
  const s = session(bank);
  applyRecovery(s, caseId, loss, c);
  return s.out();
}

/**
 * Resposta da pendência "case-fee": paga as despesas do Doppelgänger (do cofre ou das fichas).
 * @param {object} bank @param {{caseId:string, name:string, amount:number}} context @param {"vault"|"external"} choice
 * @param {object} [ctx] @returns {{bank:object, events:object[], pending:object[]}}
 */
export function payCaseFee(bank, context, choice, ctx) {
  need(choice, choice === "vault" || choice === "external", "como pagar as despesas do Doppelgänger");
  return pay(bank, context.amount, { source: choice, reason: `Despesas de disfarce de ${context.name}`, type: "despesa-caso" }, ctx);
}

function refreshInto(s, c) {
  for (const id of openCases(s.bank).map((k) => k.id)) {
    const k = s.kase(id);
    for (const x of remaining(k).filter((y) => !isActive(s.bank, y.staffId))) {
      setStatus(k, x.staffId, "left", "gone");
      s.push({ type: "case-suspect-gone", caseId: id, staffId: x.staffId, text: `${k.name}: ${x.name} não está mais no banco e deixa de ser suspeito.` });
      if (x.staffId === k.culprit.staffId) finish(s, id, "fled", c);
    }
    checkEmpty(s, id, c);
  }
}

/**
 * Suspeitos que deixaram a equipe por outro motivo (morte, prisão, saída) deixam de ser suspeitos; se o
 * culpado saiu, o caso se encerra como fuga; caso sem suspeitos encerra sem culpado (D-358).
 * @param {object} bank @param {object} [ctx] @returns {{bank:object, events:object[], pending:object[]}}
 */
export function refreshCases(bank, ctx) {
  const c = withDefaults(ctx);
  const s = session(bank);
  refreshInto(s, c);
  return s.out();
}

/** Retira investigadores de casos ainda por resolver gravados antes da mudança de elegibilidade. */
export function repairLegacyCases(bank, ctx) {
  const affected = (bank.cases ?? []).filter((k) => k.suspects?.some((x) => x.role === "investigador" &&
    (k.status === "open" || (k.outcome === "fled" && x.staffId === k.culprit.staffId))));
  const pending = bank.restRun?.open ?? [];
  const oldOffended = (p) => p.kind === "case-offended" && p.context.amount !== undefined;
  if (affected.length === 0 && !pending.some(oldOffended)) return bank;
  const c = withDefaults(ctx);
  const s = session(bank);
  const ids = new Set(affected.map((k) => k.id));
  for (const id of ids) {
    const k = s.kase(id);
    k.suspects = k.suspects.filter((x) => x.role !== "investigador");
    const allowed = (staffId) => k.suspects.some((x) => x.staffId === staffId);
    if (k.watch && !allowed(k.watch.staffId)) k.watch = null;
    if (k.oracle && !allowed(k.oracle.staffId)) k.oracle = null;
    if (k.culprit.staffId !== null && !allowed(k.culprit.staffId)) {
      k.culprit = { ...k.culprit, staffId: null, exists: false, ineligible: true };
    }
    if (k.culprit.exists && k.culprit.staffId === null) {
      const eligible = remaining(k).filter((x) => !neverCulprit(c, x.extraordinaryId));
      if (eligible.length === 0) k.culprit = { ...k.culprit, exists: false, ineligible: true };
      if (eligible.length === 1) k.culprit.staffId = eligible[0].staffId;
    }
    if (k.outcome === "fled" || remaining(k).length === 0) {
      k.status = "closed";
      k.outcome = "no-culprit";
      k.closedAtRest ??= bank.clock.rest;
    }
  }
  if (s.bank.restRun) {
    s.bank.restRun.open = pending.flatMap((p) => {
      const id = p.context?.caseId;
      if (!ids.has(id) && !oldOffended(p)) return [p];
      const k = s.kase(id);
      if (k.status !== "open") return [];
      if (p.kind === "case-setup") return [{ ...p, context: { ...p.context, groups: buildSetup(s.bank, k, c).groups } }];
      if (p.kind === "case-offended") return [{ ...offendedPending(s.bank, k, c), id: p.id }];
      const mark = s.pending.length;
      if (p.kind === "case-resign") requestResign(s, id);
      if (p.kind === "case-reveal") requestReveal(s, id);
      const rebuilt = s.pending[mark];
      if (!rebuilt) return [p];
      if (rebuilt.options.length === 0) rebuilt.options = [{ id: "confirmar", label: "Confirmar resultado da investigação" }];
      return [{ ...rebuilt, id: p.id }];
    });
  }
  return s.out().bank;
}

// ----------------------------------------------------------------------------------------- visões

/**
 * Visão de um caso para a interface. Sem `forGM`, nunca expõe o culpado nem se há culpado (nem os d6 secretos);
 * com `forGM`, acrescenta `secret`.
 * @param {object} bank @param {string} caseId @param {{forGM?:boolean}} [opts] @param {object} [ctx]
 * @returns {object}
 */
export function caseView(bank, caseId, opts = {}, ctx) {
  const c = withDefaults(ctx);
  const k = findCase(bank, caseId);
  const watch = k.watch && isWatched(bank, k, k.watch.staffId) ? clone(k.watch) : null;
  const view = {
    id: k.id, name: k.name, status: k.status, outcome: k.outcome, ready: k.setupDone,
    openedAtRest: k.openedAtRest, closedAtRest: k.closedAtRest, complication: clone(k.complication),
    loss: k.loss, lossPending: k.lossPending, dc: investigationDc(bank, c), revealedCulpritId: k.revealedCulpritId ?? null,
    suspects: k.suspects.map((x) => ({
      staffId: x.staffId, name: x.name, role: x.role, status: x.status, reason: x.reason, watched: watch?.staffId === x.staffId
    })),
    remaining: remainingIds(k), successes: k.successes, tests: clone(k.tests),
    echoes: k.echoes.filter((e) => e.echoId !== null).map((e) => ({ rest: e.rest, echoId: e.echoId, name: c.catalog.echoes[e.echoId].name })),
    nextEchoAtRest: k.status === "open" ? k.nextEchoAtRest : null, nextAdvantage: k.nextAdvantage,
    watch, doppelgangerUsed: k.doppelgangerUsed, oracle: clone(k.oracle), clues: clone(k.clues),
    recovery: clone(k.recovery)
  };
  if (opts.forGM === true) {
    const culprit = k.suspects.find((x) => x.staffId === k.culprit.staffId) ?? null;
    view.secret = {
      culpritRoll: k.culprit.roll, hasCulprit: k.culprit.exists, culpritStaffId: k.culprit.staffId,
      culpritName: culprit ? culprit.name : null, ineligible: k.culprit.ineligible, echoChecks: clone(k.echoes)
    };
  }
  return view;
}

/** Visão de todos os casos (ver caseView). @param {object} bank @param {{forGM?:boolean}} [opts] @param {object} [ctx] */
export function casesView(bank, opts = {}, ctx) {
  return casesOf(bank).map((k) => caseView(bank, k.id, opts, ctx));
}

/**
 * O que dá para fazer agora num caso aberto (para os botões da interface).
 * @param {object} bank @param {string} caseId @param {object} [ctx]
 * @returns {{ready:boolean, founderCanInvestigate:boolean, investigator:object, interrogationRoom:object,
 *   oracle:object[], doppelganger:object[], sentinels:object[], canAccuse:boolean}}
 */
export function caseOptions(bank, caseId, ctx) {
  const c = withDefaults(ctx);
  const k = openCaseOf(bank, caseId);
  const min = c.catalog.cases.autoDiscardMinSuspects;
  const info = investigatorInfo(bank, c, { excludeStaffIds: remainingIds(k) });
  return {
    ready: k.setupDone,
    founderCanInvestigate: k.setupDone && !k.revealedCulpritId && bank.cooldowns[FOUNDER_KEY] !== bank.clock.rest,
    investigator: {
      present: info.present, bonus: info.bonus, category: info.category, testedThisRest: k.investigatorTestedAtRest === bank.clock.rest
    },
    interrogationRoom: interrogationRoomStatus(bank, c),
    oracle: helpers(bank, k, "askCulpritOncePerCase", c).map((o) => ({
      staffId: o.staffId, name: o.name,
      available: k.setupDone && k.oracle === null && canUse(bank, oracleCooldownKey(o.staffId), o.effects.visionsOncePer)
    })),
    doppelganger: helpers(bank, k, "discardInnocentOncePerCase", c).map((d) => ({
      staffId: d.staffId, name: d.name, available: k.setupDone && !k.doppelgangerUsed && remaining(k).length - 1 >= min
    })),
    sentinels: extraordinaryOf(bank, c).filter((e) => e.effects.watchesSuspect).map((e) => ({ staffId: e.staffId, name: e.name })),
    canAccuse: k.setupDone
  };
}
