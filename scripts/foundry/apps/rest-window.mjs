/**
 * Janela interativa do descanso longo (B6). Guia o Mestre por cada rolagem e decisão do descanso, na ordem do
 * motor (scripts/rules/engine.mjs): nada rola sozinho — cada rolagem espera o botão "Rolar".
 *
 *   RestWindow ............................ new RestWindow({ bankId, bankName }) — id "cb-rest-<bankId>".
 *     RestWindow.forBank(bankId) → janela aberta do banco (ou undefined)
 *     requestRoll(formula, meta, {owner}) → Promise<resultado>   mostra o cartão e espera "Rolar"
 *     requestDecision(described, {optional}) → Promise<resposta|null>   painel de decisão (describePending)
 *     addStep(info) ........................ ctx.onStep: efeito aplicado (eventos) junto da rolagem/etapa
 *     addEvents(events, {title}) ........... eventos de uma chamada do motor (quando não vieram por onStep)
 *     showSummary(summary) → Promise<"send"|"close">   resumo final (antes × depois)
 *     setStatus(text), showProblem(text), finish()
 *   makeInteractiveRoller(win, {ownerOf}) → roller compatível com ctx.roller (contrato de rolagem v2)
 *       `async (formula, meta) → { total, dice, mode, extraBonus, terms, roll }`; `roller.rolls`, `roller.take()`.
 *       Em testes (meta.kind "check"), o Mestre pode somar um bônus e fontes de vantagem/desvantagem;
 *       rola 1d20, 2d20kh ou 2d20kl; `total` = o d20 mantido (o motor soma os bônus — rolls.rollCheck usa `dice`,
 *       `mode` e `extraBonus`). Tabelas: `total` = o dado; a linha sorteada fica destacada.
 *       `ownerOf(meta)` → { userIds, name } | null: o "dono" da rolagem (o jogador do fundador) também pode
 *       apertar "Rolar" (B3 fará a parte de rede; hoje a janela só abre para o Mestre).
 *   RestWindowClosed ..................... erro com que as esperas são rejeitadas quando a janela fecha no meio.
 *   restSummary(before, after, ctx) → dados do resumo (antes × depois). Exportado para testes.
 *
 * Segredos: rolagens `meta.secret`, eventos e pendências `secret: true` só aparecem para o Mestre; quem não é
 * Mestre vê "O Mestre fez uma rolagem secreta" / "O Mestre está decidindo algo em segredo".
 *
 * Espelho no jogador dono (B3, D-418): a janela do Mestre manda, a cada mudança, uma CÓPIA SEM SEGREDOS
 * (`mirrorState()` — rolagens secretas só com o id, decisões sem as opções, eventos secretos fora, resumo calculado
 * só com a parte pública dos bancos) aos jogadores donos da ficha do fundador que estão conectados, pela consulta
 * "casa-bancaria.restMirror". No jogador, a mesma janela abre em modo espelho (`mirror: true`): ele vê o andamento e
 * rola os dados públicos ou sugere ajustes ("casa-bancaria.restRoll"), e faz as escolhas públicas do banco.
 * O Mestre confirma os ajustes e mantém controle das decisões secretas, narrativas e do envio ao chat.
 * O Dice So Nice (se houver) mostra cada rolagem não secreta a
 * todos; a secreta só ao Mestre.
 *   registerRestMirror() ............... registra as duas consultas (chamar no "init")
 */
import { MODULE_ID } from "../settings.mjs";
import { TEMPLATE } from "./common.mjs";
import { decisionHtml, readAnswer, complete } from "./decision-dialog.mjs";
import { rollTerms } from "../dice.mjs";
import { fmtPo, signed } from "./view.mjs";
import * as storage from "../storage.mjs";
import { isBankOwner } from "../remote.mjs";
import { vacancies } from "../../rules/staff.mjs";
import { openCases, remainingSuspects } from "../../rules/cases.mjs";
import { adjustedMode } from "../../rules/rolls.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const t = (key, data) => (data ? game.i18n.format(`CASA_BANCARIA.restWindow.${key}`, data) : game.i18n.localize(`CASA_BANCARIA.restWindow.${key}`));

/** A janela foi fechada enquanto esperava uma rolagem ou decisão. */
export class RestWindowClosed extends Error {
  constructor() {
    super("Janela do descanso fechada.");
    this.name = "RestWindowClosed";
  }
}

const MODE_NAMES = { advantage: "Vantagem", disadvantage: "Desvantagem" };
const modeName = (mode) => MODE_NAMES[mode] ?? "Normal";
function checkOutcome(result, total, dc) {
  result.checkTotal = total;
  if (dc === null) return;
  const margin = total - dc;
  result.margin = margin;
  result.success = margin >= 0;
  result.outcome = margin >= 0 ? t("success", { margin }) : t("failure", { margin: -margin });
}
const readAdjustments = (element) => ({
  advantage: element.querySelector('input[name="advantage"]')?.checked === true,
  disadvantage: element.querySelector('input[name="disadvantage"]')?.checked === true,
  extra: Number(element.querySelector('input[name="extra"]')?.value ?? 0),
  reason: element.querySelector('input[name="reason"]')?.value.trim() ?? ""
});
const CHECK_TYPES = { business: "Teste de negócio", investigation: "Teste de investigação", assault: "Teste de assalto" };
const KIND_TITLES = {
  "complication-type": "Complicação",
  "random-assault": "Assalto aleatório",
  "assault": "Teste de assalto",
  "case-culprit": "Caso: há culpado?",
  "case-echo-check": "Caso: eco?",
  "case-echo": "Caso: tabela de ecos",
  "client-broker": "Corretor de Clientes"
};
const KIND_ICONS = {
  check: "fa-solid fa-dice-d20",
  assault: "fa-solid fa-mask",
  "random-assault": "fa-solid fa-mask",
  "complication-type": "fa-solid fa-triangle-exclamation",
  "case-culprit": "fa-solid fa-user-secret",
  "case-echo-check": "fa-solid fa-ear-listen",
  "case-echo": "fa-solid fa-ear-listen"
};

/** Lê os d20/dados de uma rolagem do Foundry, inclusive os descartados (vantagem/desvantagem). */
function allDice(roll) {
  return (roll?.dice ?? []).flatMap((d) => d.results.map((r) => ({ value: r.result, kept: r.active !== false && r.discarded !== true })));
}

const rangeText = (range) => {
  if (!Array.isArray(range)) return "";
  const [a, b] = range;
  return a === b ? String(a) : `${a}–${b}`;
};

/** Texto do total de bônus ("+3"). */
const sumParts = (parts) => parts.reduce((s, p) => s + (Number(p.value) || 0), 0);

/**
 * Cartão de rolagem a partir do meta do contrato v2 (com tolerância a rolagens sem meta).
 * @param {number} id @param {string} formula @param {object|undefined} meta @param {object|null} owner
 */
function rollCard(id, formula, meta, owner) {
  const m = meta && typeof meta === "object" ? meta : {};
  const kind = m.kind ?? null;
  const isCheck = kind === "check" || kind === "assault";
  const adjustable = kind === "check" && m.second !== true;
  const parts = (m.bonusParts ?? []).map((p) => ({ label: p.label, value: Number(p.value) || 0, valueText: signed(p.value), manual: p.manual === true }));
  // Gravidade base já conhecida antes do d8 (complicação: context.severity) — a coluna fica destacada.
  const baseSeverity = m.context && typeof m.context.severity === "string" ? m.context.severity : null;
  const gradeList = m.table && Array.isArray(m.table.rows) ? (m.table.rows.find((r) => Array.isArray(r.grades))?.grades ?? []) : [];
  const baseGrade = gradeList.find((g) => g.severity === baseSeverity) ?? null;
  const table = m.table && Array.isArray(m.table.rows)
    ? {
      title: m.table.title ?? "",
      hasGrades: m.table.rows.some((r) => Array.isArray(r.grades) && r.grades.length > 0),
      gradeNames: gradeList.map((g) => ({ name: g.name, current: g.severity === baseSeverity })),
      baseGradeName: baseGrade?.name ?? "",
      failBy: typeof m.context?.failBy === "number" ? m.context.failBy : null,
      rows: m.table.rows.map((r, i) => ({
        index: i, range: r.range, rangeText: rangeText(r.range), label: r.label, detail: r.detail ?? "",
        grades: (r.grades ?? []).map((g) => ({ name: g.name, text: g.text, severity: g.severity, current: g.severity === baseSeverity })),
        hit: false
      }))
    }
    : null;
  const title = isCheck
    ? (CHECK_TYPES[m.checkType] ?? KIND_TITLES[kind] ?? "Teste")
    : (KIND_TITLES[kind] ?? (table ? table.title : "Rolagem"));
  return {
    id: `roll-${id}`,
    type: "roll",
    formula: String(formula),
    kind,
    checkType: m.checkType ?? null,
    title,
    icon: KIND_ICONS[kind] ?? (isCheck ? "fa-solid fa-dice-d20" : "fa-solid fa-dice"),
    label: m.label ?? `Rolagem (${formula})`,
    secret: m.secret === true,
    isCheck,
    adjustable,
    dc: typeof m.dc === "number" ? m.dc : null,
    parts,
    bonus: sumParts(parts),
    bonusText: signed(sumParts(parts)),
    hasManual: parts.some((p) => p.manual),
    modeSources: m.modeSources ?? { advantage: m.mode === "advantage", disadvantage: m.mode === "disadvantage" },
    defaultModeName: m.modeSources?.advantage && m.modeSources?.disadvantage
      ? "Vantagem e desvantagem se anulam"
      : m.mode ? modeName(m.mode) : "",
    table,
    context: m.context ?? null,
    owner: owner ?? null,
    state: "waiting",
    result: null,
    effects: []
  };
}

/**
 * Roller interativo (contrato de rolagem v2): cada chamada vira um cartão na janela e espera o clique em "Rolar".
 * @param {RestWindow} win
 * @param {{ownerOf?: (meta:object, formula:string) => ({userIds:string[], name:string}|null)}} [opts]
 * @returns {((formula:string, meta?:object) => Promise<object>) & {rolls: Roll[], take: () => Roll[]}}
 */
export function makeInteractiveRoller(win, { ownerOf } = {}) {
  const roller = async (formula, meta) => {
    const owner = ownerOf ? ownerOf(meta ?? {}, formula) : null;
    const out = await win.requestRoll(formula, meta, { owner });
    // O cartão final vai sussurrado ao Mestre com todas as rolagens (D-407; confiança nos jogadores — D-420).
    if (out.roll) roller.rolls.push(out.roll);
    return out;
  };
  roller.rolls = [];
  roller.take = () => roller.rolls.splice(0, roller.rolls.length);
  return roller;
}

/* ------------------------------------------------------------------------------------------------ resumo */

const qty = (s) => (typeof s.count === "number" && s.count > 0 ? s.count : 1);

function moneyRow(label, a, b) {
  const delta = (b ?? 0) - (a ?? 0);
  return {
    label, before: fmtPo(a ?? 0), after: fmtPo(b ?? 0),
    delta: delta === 0 ? "—" : `${delta > 0 ? "+" : "−"}${fmtPo(Math.abs(delta))}`,
    positive: delta > 0, negative: delta < 0
  };
}

/**
 * Resumo do que mudou no descanso: ouro do fundador, depósitos, progresso dos negócios, casos/suspeitos, vagas
 * abertas, equipe que saiu e o histórico (ledger) do descanso.
 * @param {object} before banco antes do descanso @param {object} after banco depois @param {{catalog:object}} ctx
 * @param {{isGM?:boolean}} [opts]
 */
export function restSummary(before, after, ctx, { isGM = true } = {}) {
  const clientSum = (b) => (b.clients ?? []).reduce((s, c) => s + (Number(c.amount) || 0), 0);
  const money = [
    moneyRow("Ouro do fundador no cofre", before.funds?.founder, after.funds?.founder),
    moneyRow("Depósitos da cidade", before.deposits?.city, after.deposits?.city),
    moneyRow("Depósitos dos clientes", clientSum(before), clientSum(after)),
    moneyRow("Dívida com os depositantes", before.deposits?.debt, after.deposits?.debt),
    moneyRow("Saque do Grande Banco a quitar", before.overdraft, after.overdraft)
  ];
  const ids = [...new Set([...(before.businesses ?? []).map((b) => b.id), ...(after.businesses ?? []).map((b) => b.id)])];
  const businesses = ids.map((id) => {
    const a = (before.businesses ?? []).find((b) => b.id === id);
    const b = (after.businesses ?? []).find((x) => x.id === id);
    const name = (b ?? a).name ?? id;
    const prog = (e) => (e ? `${e.progress ?? 0}/${e.required ?? "?"}` : "—");
    let note = "";
    if (a && !b) note = "Concluído ou encerrado";
    else if (!a && b) note = "Novo";
    else if (b && a && (b.progress ?? 0) !== (a.progress ?? 0)) note = `${signed((b.progress ?? 0) - (a.progress ?? 0))} de progresso`;
    else note = "Sem mudança";
    return { name, before: prog(a), after: prog(b), note, gone: Boolean(a && !b), changed: note !== "Sem mudança" };
  });
  const staffName = (bank, staffId) => (bank.staff ?? []).find((s) => s.id === staffId)?.name ?? staffId;
  const beforeCases = new Set(openCases(before).map((k) => k.id));
  const cases = openCases(after).map((k) => ({
    name: k.name ?? k.id,
    isNew: !beforeCases.has(k.id),
    suspects: remainingSuspects(k).map((x) => staffName(after, x.staffId)).join(", ") || "—"
  }));
  const closedCases = openCases(before).filter((k) => !openCases(after).some((x) => x.id === k.id)).map((k) => k.name ?? k.id);
  const suspects = (after.staff ?? []).filter((s) => s.suspect && s.status === "ativo").map((s) => s.name);
  const roleName = (role) => ctx.catalog.roles?.[role]?.name ?? role;
  let vacBefore = {};
  let vacAfter = {};
  try {
    vacBefore = vacancies(before, ctx);
    vacAfter = vacancies(after, ctx);
  } catch (err) {
    console.warn(`${MODULE_ID} | vagas não calculadas para o resumo:`, err);
  }
  const vacancyRows = Object.keys(vacAfter).filter((r) => vacAfter[r] > 0 || (vacBefore[r] ?? 0) > 0)
    .map((r) => ({ role: roleName(r), before: vacBefore[r] ?? 0, after: vacAfter[r], changed: (vacBefore[r] ?? 0) !== vacAfter[r] }));
  const activeIds = new Set((after.staff ?? []).filter((s) => s.status === "ativo").map((s) => `${s.id}:${qty(s)}`));
  const left = (before.staff ?? []).filter((s) => s.status === "ativo" && !activeIds.has(`${s.id}:${qty(s)}`))
    .map((s) => s.name || roleName(s.role));
  const rest = after.clock?.rest ?? 0;
  const ledgerBefore = (before.ledger ?? []).length;
  const ledger = (after.ledger ?? []).slice(ledgerBefore).filter((e) => isGM || e.secret !== true).map((e) => ({
    text: e.text ?? e.type,
    amount: typeof e.amount === "number" && e.amount !== 0 ? `${e.amount > 0 ? "+" : "−"}${fmtPo(Math.abs(e.amount))}` : "",
    positive: e.amount > 0, negative: e.amount < 0
  }));
  return {
    rest,
    money,
    businesses,
    hasBusinesses: businesses.length > 0,
    cases,
    closedCases,
    hasCases: cases.length > 0 || closedCases.length > 0,
    suspects,
    vacancies: vacancyRows,
    noVacancies: vacancyRows.length === 0,
    left,
    ledger,
    hasLedger: ledger.length > 0
  };
}

/* ------------------------------------------------------------------------------------------------ janela */

/** Resumo legível de uma resposta (para o painel já respondido). */
function answerText(d, answer) {
  if (answer === null) return "Deixado para depois.";
  const parts = [];
  for (const g of d.groups ?? []) {
    const v = answer[g.key];
    if (v === undefined) continue;
    const label = (x) => g.options?.find((o) => JSON.stringify(o.value) === JSON.stringify(x))?.label ?? String(x);
    const text = Array.isArray(v) ? (v.length ? v.map(label).join(", ") : "nenhum") : label(v);
    parts.push(`${g.label}: ${text}`);
  }
  return parts.length ? parts.join(" · ") : "Confirmado.";
}

const STEP_TITLES = {
  constructions: "Obras concluídas",
  income: "Renda dos depósitos e dos clientes",
  clients: "Clientes especiais",
  assault: "Assalto aleatório",
  cases: "Casos de suspeitos",
  "founder-investigation": "Investigação do fundador",
  investigations: "Investigações",
  decisions: "Decisão do Mestre",
  done: "Fim do descanso"
};

/** Título do bloco "Efeito aplicado" de uma etapa do motor. */
function stepTitle(info) {
  let what = STEP_TITLES[info.step] ?? "";
  if (info.step === "businesses") {
    const entry = (info.bank?.businesses ?? []).find((b) => b.id === info.entryId);
    what = entry ? `Negócio: ${entry.name}` : "Negócio";
  }
  return what ? `Efeito aplicado — ${what}` : "Efeito aplicado";
}

const instances = new Map();

export const MIRROR_QUERY = `${MODULE_ID}.restMirror`;
export const ROLL_QUERY = `${MODULE_ID}.restRoll`;
const DECISION_QUERY = `${MODULE_ID}.restDecision`;

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, foundry.utils.deepClone(o[k])]));

/** Cópia de um item da janela que pode ir ao navegador de um jogador (sem segredo nenhum). */
function mirrorEntry(e, userId) {
  if (e.type === "roll") {
    if (e.secret === true) return { id: e.id, type: "roll", secret: true, state: e.state, effects: [] };
    const out = foundry.utils.deepClone(e);
    out.effects = (e.effects ?? []).filter((x) => !x.secret);
    if (out.result) delete out.result.reason;
    if (out.proposal && out.proposal.userId !== userId) delete out.proposal.reason;
    return out;
  }
  if (e.type === "decision") {
    if (e.secret === true) return { id: e.id, type: "decision", secret: true, state: e.state, optional: e.optional };
    const publicEntry = pick(e, ["id", "type", "title", "text", "optional", "state", "answerText"]);
    if (e.playerDecision) publicEntry.playerDecision = foundry.utils.deepClone(e.playerDecision);
    return publicEntry;
  }
  return { id: e.id, type: e.type, title: e.title, events: (e.events ?? []).filter((x) => !x.secret).map((x) => ({ text: x.text })) };
}

/** Jogadores conectados donos da ficha do fundador (quem recebe o espelho). @returns {User[]} */
function mirrorTargets(bankId) {
  const bank = storage.getBank(bankId);
  const actor = bank && game.actors.get(bank.founderActorId);
  if (!actor) return [];
  return game.users.filter((u) => !u.isGM && u.active && actor.testUserPermission(u, "OWNER"));
}

export class RestWindow extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["cb-app", "cb-rest-window"],
    window: { title: "CASA_BANCARIA.restWindow.title", icon: "fa-solid fa-moon", resizable: true },
    position: { width: 760, height: 820 },
    actions: {
      cbRoll: RestWindow.#onRoll,
      cbDecide: RestWindow.#onDecide,
      cbLater: RestWindow.#onLater,
      cbSend: RestWindow.#onSend,
      cbCloseSummary: RestWindow.#onCloseSummary
    }
  };

  static PARTS = {
    body: {
      template: TEMPLATE("rest/window"),
      templates: [TEMPLATE("rest/roll-card"), TEMPLATE("rest/decision"), TEMPLATE("rest/summary")],
      scrollable: [".cb-rest-timeline"]
    }
  };

  /** Janela aberta de um banco. @param {string} bankId @returns {RestWindow|undefined} */
  static forBank(bankId) {
    return instances.get(bankId);
  }

  #seq = 0;
  #stepFrom = 0;
  #shown = new WeakSet();
  #waiters = new Map();
  #finished = false;
  #closed = false;
  #actorHook = null;

  constructor(options = {}) {
    super({ id: `cb-rest-${options.bankId}`, ...options });
    this.bankId = options.bankId;
    this.bankName = options.bankName ?? "";
    this.restNumber = options.restNumber ?? null;
    this.entries = [];
    this.status = t("statusStarting");
    this.problem = "";
    this.summary = null;
    this.sawSteps = false;
    /** Bônus dados na hora pelo Mestre (para o cartão de chat). */
    this.manualLines = [];
    /** Modo espelho (navegador do jogador dono — B3). */
    this.mirror = options.mirror === true;
    /** Resumo sem segredos para o espelho do jogador. */
    this.playerSummary = null;
    this.ended = false;
    instances.set(this.bankId, this);
  }

  get title() {
    const rest = this.restNumber ? ` nº ${this.restNumber}` : "";
    return `${t("title")}${rest} — ${this.bankName}`;
  }

  /** O usuário atual vê segredos? */
  get isGM() {
    return game.user?.isGM === true;
  }

  async _prepareContext() {
    const isGM = this.isGM;
    const user = game.user;
    const entries = this.entries.map((e) => {
      const hidden = e.secret === true && !isGM;
      const out = { ...e, hidden, isRoll: e.type === "roll", isDecision: e.type === "decision", isEvents: e.type === "events" };
      if (e.type === "roll") {
        out.waiting = e.state === "waiting";
        out.done = e.state === "done";
        out.canRoll = out.waiting && (isGM || (this.mirror && !this.ended && !hidden));
        out.adjustable = e.adjustable === true && out.canRoll;
        out.waitingApproval = !isGM && Boolean(e.proposal);
        out.adjustments = isGM || e.proposal?.userId === user?.id ? e.proposal : null;
        out.effects = (e.effects ?? []).filter((x) => isGM || !x.secret);
        if (out.adjustable) out.finalModeName = modeName(adjustedMode(e.modeSources, out.adjustments ?? {}));
      }
      if (e.type === "events") out.events = e.events.filter((x) => isGM || !x.secret);
      if (e.type === "decision") {
        out.waiting = e.state === "waiting";
        out.described = isGM ? e.described : e.playerDecision;
        out.canAnswer = out.waiting && Boolean(out.described);
        out.html = out.canAnswer ? decisionHtml(out.described) : "";
      }
      return out;
    }).filter((e) => !(e.isEvents && e.events.length === 0));
    return {
      bankName: this.bankName,
      restNumber: this.restNumber,
      isGM,
      entries,
      empty: entries.length === 0,
      status: this.status,
      problem: this.problem,
      summary: this.summary,
      finished: this.#finished || this.ended
    };
  }

  /* ------------------------------------------------------------------ espelho no jogador (B3) */

  /** Estado sem segredos para os jogadores donos. */
  mirrorState({ ended = false, userId } = {}) {
    return {
      bankId: this.bankId,
      bankName: this.bankName,
      restNumber: this.restNumber,
      status: this.status,
      problem: "",
      entries: this.entries.map((entry) => mirrorEntry(entry, userId)),
      summary: this.playerSummary ? foundry.utils.deepClone(this.playerSummary) : null,
      finished: this.#finished,
      ended
    };
  }

  /** Manda o estado atual aos jogadores donos conectados (não espera a resposta). */
  broadcastMirror(opts = {}) {
    if (this.mirror || !game.user?.isGM) return;
    const targets = mirrorTargets(this.bankId);
    if (!targets.length) return;
    for (const u of targets) {
      u.query(MIRROR_QUERY, this.mirrorState({ ...opts, userId: u.id }))
        .catch((err) => console.warn(`${MODULE_ID} | espelho do descanso para ${u.name}:`, err?.message ?? err));
    }
  }

  /** Jogador: aplica o estado recebido do Mestre. */
  applyMirror(state) {
    this.bankName = state.bankName ?? this.bankName;
    this.restNumber = state.restNumber ?? this.restNumber;
    this.entries = Array.isArray(state.entries) ? state.entries : [];
    this.summary = state.summary ?? null;
    this.ended = state.ended === true || state.finished === true;
    this.status = state.ended
      ? game.i18n.localize(`CASA_BANCARIA.player.${state.finished ? "mirrorDone" : "mirrorEnded"}`)
      : (state.status ?? "");
    this.problem = "";
    return this.render({ force: !this.rendered });
  }

  _onFirstRender(context, options) {
    super._onFirstRender?.(context, options);
    if (!this.mirror) return;
    this.#actorHook = Hooks.on("updateActor", (actor) => {
      const bank = storage.getBank(this.bankId);
      if (actor.id === bank?.founderActorId && !isBankOwner(game.user, bank)) this.close({ force: true });
    });
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    this.broadcastMirror();
    const el = this.element;
    // Painel de decisão ativo: Confirmar só libera com os grupos obrigatórios respondidos.
    const panel = el.querySelector(".cb-rest-decision.cb-waiting");
    if (panel) {
      const entry = this.entries.find((e) => e.id === panel.dataset.entry);
      const ok = panel.querySelector('button[data-action="cbDecide"]');
      const update = () => {
        if (ok && entry) ok.disabled = !complete(panel, this.mirror ? entry.playerDecision : entry.described);
      };
      panel.addEventListener("change", update);
      panel.addEventListener("input", update);
      update();
    }
    const rollPanel = el.querySelector(".cb-rest-roll.cb-waiting");
    const preview = rollPanel?.querySelector(".cb-rest-mode-preview strong");
    if (preview) {
      const card = this.entries.find((e) => e.id === rollPanel.dataset.entry);
      const buttonLabel = rollPanel.querySelector('button[data-action="cbRoll"] span');
      const update = () => {
        const adjustments = readAdjustments(rollPanel);
        preview.textContent = modeName(adjustedMode(card.modeSources, adjustments));
        if (this.mirror && !card.proposal) {
          const modified = adjustments.extra !== 0 || adjustments.advantage || adjustments.disadvantage;
          buttonLabel.textContent = modified ? "Enviar ajustes ao Mestre" : "Rolar";
        }
      };
      rollPanel.addEventListener("input", update);
      rollPanel.addEventListener("change", update);
      update();
    }
    // Leva a vista até o que está esperando (ou ao fim).
    const target = el.querySelector(".cb-rest-entry.cb-waiting, .cb-rest-summary");
    const timeline = el.querySelector(".cb-rest-timeline");
    if (target && timeline) target.scrollIntoView({ block: "nearest" });
    else if (timeline) timeline.scrollTop = timeline.scrollHeight;
  }

  /**
   * D-401b: fechar no meio do descanso (há algo esperando um clique) pede confirmação — as rolagens feitas
   * desde a última gravação serão refeitas ao continuar. `close({ force: true })` fecha sem perguntar.
   */
  async close(options = {}) {
    // Esperando um "Rolar": o motor está no meio de uma chamada (nada dela foi gravado ainda). Numa decisão
    // o motor já parou e gravou — fechar ali não perde nada.
    const waiting = this.entries.some((e) => this.#waiters.has(e.id) && (e.type === "roll" || e.uncommitted));
    if (waiting && !this.#closed && !options.force && !this.#finished) {
      const ok = await foundry.applications.api.DialogV2.confirm({
        window: { title: "Fechar o descanso?" },
        content: "<p>O descanso fica parado. O que já foi gravado continua valendo, mas as rolagens feitas "
          + "desde a última decisão serão refeitas quando você clicar em <b>Continuar descanso</b>.</p>",
        rejectClose: false
      });
      if (!ok) return this;
    }
    return super.close(options);
  }

  _onClose(options) {
    super._onClose?.(options);
    if (this.#actorHook !== null) Hooks.off("updateActor", this.#actorHook);
    this.#actorHook = null;
    if (!this.#closed) this.broadcastMirror({ ended: true });
    this.#closed = true;
    if (instances.get(this.bankId) === this) instances.delete(this.bankId);
    const pending = [...this.#waiters.values()];
    this.#waiters.clear();
    for (const w of pending) w.reject(new RestWindowClosed());
  }

  #wait(id) {
    // Fechada no meio (ex.: enquanto o banco era gravado): não reabre a janela; o descanso para aqui.
    if (this.#closed) return Promise.reject(new RestWindowClosed());
    return new Promise((resolve, reject) => this.#waiters.set(id, { resolve, reject }));
  }

  /** A janela já foi fechada? */
  get closed() {
    return this.#closed;
  }

  #refresh() {
    return this.render({ force: !this.rendered });
  }

  /** Texto do rodapé (o que a janela está esperando). */
  setStatus(text) {
    this.status = text;
    if (this.rendered) this.render();
  }

  /** Aviso em destaque (ex.: resposta recusada pelas regras). */
  showProblem(text) {
    this.problem = text ?? "";
    if (this.rendered) this.render();
  }

  /**
   * Mostra um cartão de rolagem e espera o clique em "Rolar".
   * @param {string} formula @param {object} [meta] @param {{owner?:object}} [opts]
   * @returns {Promise<{total:number, dice:number[], advantage:boolean, disadvantage:boolean, extraBonus:number, terms:object[], roll:Roll}>}
   */
  async requestRoll(formula, meta, { owner = null } = {}) {
    const card = rollCard(++this.#seq, formula, meta, owner);
    this.entries.push(card);
    this.status = card.secret ? t("statusSecretRoll") : t("statusRoll");
    this.problem = "";
    const waiting = this.#wait(card.id);
    if (!this.#closed) await this.#refresh();
    return waiting;
  }

  /**
   * Mostra uma decisão (forma de describePending) e espera a resposta.
   * @param {object} described @param {{optional?:boolean, playerDecision?:object|null, uncommitted?:boolean}} [opts]
   * @returns {Promise<object|null>}
   */
  async requestDecision(described, { optional = !described.blocking, playerDecision = null, uncommitted = false } = {}) {
    const entry = {
      id: `decision-${++this.#seq}`, type: "decision", described, title: described.title, text: described.text,
      secret: described.secret === true, optional, uncommitted, state: "waiting", answerText: "",
      playerDecision: described.secret === true ? null : playerDecision
    };
    this.entries.push(entry);
    this.status = t("statusDecision");
    this.problem = "";
    const waiting = this.#wait(entry.id);
    if (!this.#closed) await this.#refresh();
    return waiting;
  }

  /**
   * Efeito de uma etapa do motor (ctx.onStep, D-362: { step, rest, entryId?, events, pending, bank }).
   * Se a etapa teve uma só rolagem (a última coisa na janela), os eventos vão para o cartão dela ("Efeito
   * aplicado"); senão viram um bloco "Efeito aplicado — <etapa>" logo depois das rolagens da etapa.
   * @param {{step?:string, entryId?:string, events?:object[], bank?:object}} info
   */
  addStep(info = {}) {
    this.sawSteps = true;
    const all = (info.events ?? []).filter((e) => e && typeof e === "object");
    for (const e of all) this.#shown.add(e);
    const items = all.filter((e) => (e.text ?? "") !== "").map((e) => ({ text: e.text, secret: e.secret === true }));
    const since = this.entries.slice(this.#stepFrom);
    this.#stepFrom = this.entries.length;
    if (!items.length) return;
    const rolls = since.filter((e) => e.type === "roll");
    // O favor automático da doca só se aplica depois do dado, se mudar o progresso.
    const businessTest = all.find((e) => e.type === "business-test");
    if (businessTest) {
      const card = rolls.findLast((r) => r.checkType === "business" && r.context?.entryId === businessTest.entryId);
      if (card?.result && card.result.checkTotal !== businessTest.total) {
        const value = businessTest.total - card.result.checkTotal;
        const valueText = signed(value);
        card.parts.push({ label: "Favor da doca (Caixa dos pescadores)", value, valueText });
        card.bonus += value;
        card.bonusText = signed(card.bonus);
        checkOutcome(card.result, businessTest.total, card.dc);
      }
    }
    const last = since[since.length - 1];
    if (rolls.length === 1 && last === rolls[0] && last.state === "done") last.effects.push(...items);
    else this.entries.push({ id: `events-${++this.#seq}`, type: "events", title: stepTitle(info), events: items });
    this.#stepFrom = this.entries.length;
    if (this.rendered) this.render();
  }

  /** Eventos de uma chamada do motor que não vieram por onStep (ex.: o avanço do relógio). */
  addEvents(events, { title = "" } = {}) {
    const fresh = (events ?? []).filter((e) => e && typeof e === "object" && !this.#shown.has(e));
    for (const e of fresh) this.#shown.add(e);
    const item = (e) => ({ text: e.text, secret: e.secret === true });
    const visible = fresh.filter((e) => (e.text ?? "") !== "");
    // O avanço do relógio (não passa por onStep) vai para o topo, como abertura do descanso.
    const start = visible.filter((e) => e.type === "rest-advanced").map(item);
    const rest = visible.filter((e) => e.type !== "rest-advanced").map(item);
    if (start.length) {
      this.entries.unshift({ id: `events-${++this.#seq}`, type: "events", title: "Início do descanso", events: start });
      this.#stepFrom += 1;
    }
    if (rest.length) {
      this.entries.push({ id: `events-${++this.#seq}`, type: "events", title, events: rest });
      this.#stepFrom = this.entries.length;
    }
    if ((start.length || rest.length) && this.rendered) this.render();
  }

  /**
   * Mostra o resumo final e espera "Confirmar e enviar ao chat" ou "Fechar sem enviar".
   * @param {object} summary saída de restSummary (+ extras)
   * @param {{playerSummary?:object}} [opts] resumo sem segredos para o espelho dos jogadores (B3)
   * @returns {Promise<"send"|"close">}
   */
  async showSummary(summary, { playerSummary = null } = {}) {
    this.summary = summary;
    this.playerSummary = playerSummary;
    this.status = t("statusSummary");
    this.problem = "";
    const waiting = this.#wait("summary");
    if (!this.#closed) await this.#refresh();
    return waiting;
  }

  /** O descanso terminou: fechar a janela não interrompe mais nada. */
  finish() {
    this.#finished = true;
  }

  get finished() {
    return this.#finished;
  }

  #settle(id, value) {
    const w = this.#waiters.get(id);
    if (!w) return false;
    this.#waiters.delete(id);
    w.resolve(value);
    return true;
  }

  /** Guarda os ajustes do jogador para revisão, sem chamar o motor nem rolar dados. */
  async proposeRoll(card, user, data) {
    const { advantage, disadvantage, extra, reason } = data;
    card.proposal = {
      seq: (card.proposal?.seq ?? 0) + 1, userId: user.id, userName: user.name,
      advantage: advantage === true, disadvantage: disadvantage === true, extra,
      reason: typeof reason === "string" ? reason.trim().slice(0, 200) : ""
    };
    this.status = "Aguardando o Mestre confirmar a rolagem.";
    await this.render();
  }

  /**
   * O Mestre confirma os ajustes e rola o cartão.
   * @param {string} cardId @param {{advantage?:boolean, disadvantage?:boolean, extra?:number, reason?:string, user?:User}} [opts]
   */
  async rollEntry(cardId, { advantage = false, disadvantage = false, extra = 0, reason = "", user = null } = {}) {
    const card = this.entries.find((e) => e.id === cardId);
    if (!card || card.state !== "waiting" || !this.#waiters.has(cardId)) return;
    card.state = "rolling";
    const adjustments = { advantage: card.adjustable && advantage, disadvantage: card.adjustable && disadvantage };
    const chosen = adjustedMode(card.modeSources, adjustments);
    let formula = card.formula;
    if (card.adjustable && /^1d20$/i.test(formula.trim()) && chosen) formula = chosen === "advantage" ? "2d20kh" : "2d20kl";
    const extraBonus = card.adjustable ? extra : 0;
    let roll;
    try {
      roll = await new Roll(formula).evaluate();
    } catch (err) {
      card.state = "waiting";
      throw err;
    }
    // Dice So Nice: rolagem comum para todos; secreta só aqui (no Mestre). Não espera a animação.
    try {
      const proposer = card.proposal ? game.users.get(card.proposal.userId) : null;
      game.dice3d?.showForRoll?.(roll, user ?? proposer ?? game.user, card.secret !== true)?.catch?.(() => {});
    } catch {
      /* Dice So Nice ausente ou com erro: a rolagem vale assim mesmo */
    }
    const dice = allDice(roll);
    const kept = roll.total;
    const result = { formula, total: kept, dice, mode: chosen, modeName: modeName(chosen), extraBonus, reason };
    if (card.isCheck) {
      checkOutcome(result, kept + card.bonus + extraBonus, card.dc);
      result.extraText = extraBonus ? signed(extraBonus) : "";
      if (extraBonus) {
        this.manualLines.push(t("manualLine", { label: card.label, value: signed(extraBonus), reason: reason || t("noReason") }));
      }
    }
    if (card.table) {
      for (const row of card.table.rows) {
        row.hit = Array.isArray(row.range) && kept >= row.range[0] && kept <= row.range[1];
        if (row.hit) result.rowLabel = row.label;
      }
    }
    card.result = result;
    card.state = "done";
    this.status = t("statusRunning");
    await this.render();
    this.#settle(cardId, {
      total: kept,
      dice: dice.filter((d) => d.value !== undefined).map((d) => d.value),
      ...adjustments,
      extraBonus,
      terms: rollTerms(roll),
      roll
    });
  }

  static async #onRoll(event, target) {
    event.preventDefault?.();
    const card = target.closest(".cb-rest-roll");
    if (!card) return;
    const data = readAdjustments(card);
    if (!Number.isSafeInteger(data.extra)) {
      ui.notifications.warn("Informe um bônus inteiro.");
      return;
    }
    target.disabled = true;
    if (this.mirror) {
      const gm = game.users.activeGM;
      let r = null;
      try {
        r = gm ? await gm.query(ROLL_QUERY, { bankId: this.bankId, cardId: card.dataset.entry, ...data })
          : { ok: false, error: game.i18n.localize("CASA_BANCARIA.player.noGM") };
      } catch (err) {
        r = { ok: false, error: err?.message ?? String(err) };
      }
      if (!r?.ok) {
        ui.notifications.warn(r?.error ?? game.i18n.localize("CASA_BANCARIA.player.noGM"));
        if (target.isConnected) target.disabled = false;
      }
      return;
    }
    const current = this.entries.find((entry) => entry.id === card.dataset.entry);
    if (Number(card.dataset.proposal) !== (current?.proposal?.seq ?? 0)) {
      ui.notifications.info("Confira os novos ajustes antes de rolar.");
      if (target.isConnected) target.disabled = false;
      return;
    }
    try {
      await this.rollEntry(card.dataset.entry, data);
    } catch (err) {
      console.error(`${MODULE_ID} |`, err);
      ui.notifications.error(err.message);
      if (target.isConnected) target.disabled = false;
    }
  }

  static async #onDecide(event, target) {
    event.preventDefault?.();
    const panel = target.closest(".cb-rest-decision");
    const entry = this.entries.find((e) => e.id === panel?.dataset.entry);
    if (!entry || entry.state !== "waiting") return;
    const described = this.mirror ? entry.playerDecision : entry.described;
    if (!described || !complete(panel, described)) return;
    await this.#submitDecision(entry, readAnswer(panel, described), target);
  }

  static async #onLater(event, target) {
    event.preventDefault?.();
    const panel = target.closest(".cb-rest-decision");
    const entry = this.entries.find((e) => e.id === panel?.dataset.entry);
    if (!entry || entry.state !== "waiting" || !entry.optional) return;
    await this.#submitDecision(entry, null, target);
  }

  async #submitDecision(entry, answer, target) {
    if (!this.mirror) return this.answerDecision(entry, answer);
    target.disabled = true;
    try {
      const result = await game.users.activeGM?.query(DECISION_QUERY, { bankId: this.bankId, entryId: entry.id, answer });
      if (result?.ok) return;
      ui.notifications.warn(result?.error ?? game.i18n.localize("CASA_BANCARIA.player.noGM"));
    } catch (err) {
      ui.notifications.warn(err?.message ?? String(err));
    }
    if (target.isConnected) target.disabled = false;
  }

  /** Entrega a resposta validada ao motor do descanso. */
  async answerDecision(entry, answer) {
    entry.state = "answered";
    entry.answerText = answerText(entry.described, answer);
    this.status = t("statusRunning");
    await this.render();
    this.#settle(entry.id, answer);
  }

  static async #onSend(event, target) {
    event.preventDefault?.();
    target.disabled = true;
    this.#settle("summary", "send");
  }

  static async #onCloseSummary(event) {
    event.preventDefault?.();
    this.#settle("summary", "close");
  }
}

/* ------------------------------------------------------------------------------ consultas do espelho (B3) */

/** Jogador: estado novo da janela do descanso, mandado pelo Mestre. */
async function onMirror(state, { user } = {}) {
  if (!user?.isGM || game.user?.isGM || !state?.bankId) return false;
  if (!isBankOwner(game.user, storage.getBank(state.bankId))) return false;
  let win = RestWindow.forBank(state.bankId);
  if (win && !win.mirror) return false;
  if (!win) {
    if (state.ended) return true;
    win = new RestWindow({ bankId: state.bankId, bankName: state.bankName, restNumber: state.restNumber, mirror: true });
  }
  await win.applyMirror(state);
  return true;
}

/** Mestre: executa uma rolagem pública ou recebe uma proposta de ajustes. */
async function onRemoteRoll(data, { user } = {}) {
  if (!game.users.activeGM?.isSelf) return { ok: false, error: "Este navegador não é o do Mestre ativo." };
  const win = RestWindow.forBank(String(data?.bankId ?? ""));
  if (!win || win.mirror) return { ok: false, error: "A janela do descanso não está aberta no Mestre." };
  const card = win.entries.find((e) => e.id === data?.cardId && e.type === "roll");
  if (!card || card.state !== "waiting") return { ok: false, error: "Esta rolagem não está esperando." };
  if (!isBankOwner(user, storage.getBank(win.bankId)) || card.secret) {
    return { ok: false, error: "Esta rolagem está reservada ao Mestre." };
  }
  const extra = data.extra ?? 0;
  if (!Number.isSafeInteger(extra)) return { ok: false, error: "Informe um bônus inteiro." };
  if (card.adjustable && (card.proposal || extra !== 0 || data.advantage === true || data.disadvantage === true)) {
    await win.proposeRoll(card, user, { ...data, extra });
  } else {
    await win.rollEntry(card.id, { user });
  }
  return { ok: true };
}

/** Confere as escolhas do jogador contra as opções públicas geradas pelo Mestre. */
function validPlayerAnswer(answer, { groups }) {
  if (!answer || typeof answer !== "object" || Array.isArray(answer)) return false;
  if (Object.keys(answer).some((key) => !groups.some((g) => g.key === key))) return false;
  return groups.every((g) => {
    const value = answer[g.key];
    if (value === undefined) return !g.required;
    if (g.input === "number") return Number.isSafeInteger(value);
    const options = (g.options ?? []).map((o) => JSON.stringify(o.value));
    if (!g.multiple) return options.includes(JSON.stringify(value));
    if (!Array.isArray(value)) return false;
    const selected = value.map((v) => JSON.stringify(v));
    if (g.required && selected.length === 0) return false;
    if (typeof g.count === "number" && selected.length !== Math.min(g.count, options.length)) return false;
    return new Set(selected).size === selected.length && selected.every((v) => options.includes(v));
  });
}

async function onRemoteDecision(data, { user } = {}) {
  if (!game.users.activeGM?.isSelf) return { ok: false, error: "Este navegador não é o do Mestre ativo." };
  const win = RestWindow.forBank(String(data?.bankId ?? ""));
  const entry = win?.entries.find((e) => e.id === data.entryId && e.type === "decision");
  if (!entry || entry.state !== "waiting" || !entry.playerDecision || entry.secret
      || !isBankOwner(user, storage.getBank(win.bankId))) {
    return { ok: false, error: "Esta decisão não está disponível para o jogador." };
  }
  const valid = data.answer === null ? entry.optional : validPlayerAnswer(data.answer, entry.playerDecision);
  if (!valid) return { ok: false, error: "Escolha uma das opções disponíveis." };
  await win.answerDecision(entry, data.answer);
  return { ok: true };
}

/** Registra as consultas do espelho (chamar no "init", em todos os navegadores). */
export function registerRestMirror() {
  CONFIG.queries[MIRROR_QUERY] = onMirror;
  CONFIG.queries[ROLL_QUERY] = onRemoteRoll;
  CONFIG.queries[DECISION_QUERY] = onRemoteDecision;
}
