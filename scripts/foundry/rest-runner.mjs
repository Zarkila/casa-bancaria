/**
 * Liga o motor do descanso longo (scripts/rules/engine.mjs) ao Foundry.
 *
 *   registerRestRunner() ........ registra runBankRest em rest-hook (registerRestHandler); chamar no "ready".
 *   runBankRest(bank, opts) ..... avança o banco um descanso longo (ou continua um descanso parado).
 *       Padrão (B6): abre a JANELA INTERATIVA do descanso (apps/rest-window.mjs) — cada rolagem espera o botão
 *       "Rolar" (roller interativo, contrato de rolagem v2), cada decisão do motor aparece dentro da janela,
 *       `ctx.onStep` mostra o efeito aplicado; o banco é gravado após TODA chamada do motor; no fim, resumo
 *       (antes × depois) com "Confirmar e enviar ao chat" (cartão de chat) ou "Fechar sem enviar".
 *       Fechar a janela no meio deixa o descanso parado (restRun): "Continuar descanso" reabre de onde parou
 *       (o que a chamada interrompida tinha rolado e ainda não foi gravado é descartado — D-401).
 *       Clássico (`opts.interactive === false` ou setRestWindowEnabled(false)): rolagens automáticas e diálogos
 *       de decisão soltos, como na v1.0:
 *       1. ctx = dice.makeCtx(); bônus do fundador nas 18 perícias lidos da ficha, mais os pares
 *          "perícia:atributo" dos negócios em andamento com atributo diferente do padrão (B1, D-381);
 *       2. runLongRest (ou resumeLongRest se já houver um descanso parado — restInProgress);
 *       3. enquanto houver decisão que bloqueia: diálogo de decisão → resumeLongRest; grava o banco após TODA
 *          chamada (se o mestre fechar o diálogo, o descanso fica parado e pode ser continuado depois);
 *       4. movimentos nas fichas (cofre cheio → ficha do fundador), cartão de chat com eventos e rolagens;
 *       5. lembretes (não bloqueiam): perguntados um a um (responder → applyDecision; "Depois" → dispensa).
 *       opts = { source: "manual"|"sheet", actorId, requestedBy, interactive?, restOptions? } — restOptions =
 *       { businessOpts, founderInvestigation, investigatorInterrogationCaseId } (escolhas do descanso, G06)
 *       → { done, events, bank } ou null (erro)
 *   abortBankRest(bankId) ....... interrompe o descanso parado (abortLongRest), fecha a janela dele e grava.
 *   setRestWindowEnabled(bool) / restWindowEnabled()  liga/desliga a janela interativa (padrão: ligada).
 *   rollOwner(bank, meta) ....... "dono" de uma rolagem (jogador do fundador): ele aperta "Rolar" na janela espelhada
 *                                 no navegador dele (B3 — apps/rest-window.mjs); o Mestre sempre confirma o descanso.
 *   FOUNDER_SKILLS .............. perícias lidas da ficha do fundador (as 18 do 5.5).
 */
import { MODULE_ID } from "./settings.mjs";
import * as storage from "./storage.mjs";
import { makeCtx } from "./dice.mjs";
import { founderSkillBonus } from "./actors.mjs";
import { postBankCard } from "./chat.mjs";
import { registerRestHandler } from "./rest-hook.mjs";
import { RuleError, clone } from "../rules/util.mjs";
import { SKILLS, checkKey } from "../rules/data/businesses.mjs";
import { runLongRest, resumeLongRest, abortLongRest, restInProgress } from "../rules/engine.mjs";
import { isBlockingPending, applyDecision, dismissPending } from "../rules/decisions.mjs";
import { canRemoteTest } from "../rules/modules.mjs";
import { askDecision } from "./apps/decision-dialog.mjs";
import { resolvePendings, sheetEffects, applySheetOps, showError, manualBonusNotes } from "./apps/common.mjs";
import { describeForUi } from "./apps/decision-dialog.mjs";
import { restPlanOptions } from "./apps/actions.mjs";
import { RestWindow, RestWindowClosed, makeInteractiveRoller, restSummary } from "./apps/rest-window.mjs";
import { signed } from "./apps/view.mjs";
import { playerView } from "../rules/secrets.mjs";

/** Perícias do fundador usadas pelos negócios (abreviações dnd5e; as 18 do 5.5 — B1). */
export const FOUNDER_SKILLS = Object.freeze(Object.keys(SKILLS));

/**
 * Bônus do fundador lidos da ficha, por checkKey(perícia, atributo): as 18 perícias com o atributo padrão e,
 * para cada negócio em andamento com outro atributo, o par "perícia:atributo" (D-381). null sem ficha.
 * @param {object} bank @returns {Record<string,number>|null}
 */
export function founderSkills(bank) {
  const actor = game.actors.get(bank.founderActorId);
  if (!actor) return null;
  const out = {};
  const read = (key, skill, ability) => {
    try {
      out[key] = founderSkillBonus(actor, skill, ability);
    } catch {
      /* ficha sem a perícia: o gerente testa */
    }
  };
  for (const skill of FOUNDER_SKILLS) read(skill, skill);
  for (const e of bank.businesses ?? []) {
    const key = checkKey(e.skill, e.ability);
    if (key !== e.skill) read(key, e.skill, e.ability);
  }
  return Object.keys(out).length ? out : null;
}

/**
 * Opções do motor: bônus do fundador e Corvos Mensageiros (D-282), mais as escolhas do descanso vindas da
 * interface: o plano do próximo descanso (`restPlanOptions`, U1) e `opts.restOptions` (businessOpts,
 * founderInvestigation, investigatorInterrogationCaseId — G06), que tem prioridade. Num
 * descanso parado, as escolhas já gravadas no cursor são mantidas (só o bônus da ficha e os Corvos são relidos).
 */
function engineOpts(bank, ctx, extra = {}) {
  const saved = restInProgress(bank)?.opts ?? {};
  let plan = {};
  try {
    plan = restPlanOptions(bank); // plano do próximo descanso (U1, aba Resumo)
  } catch (err) {
    console.warn(`${MODULE_ID} | plano do descanso ignorado:`, err);
  }
  return {
    ...saved,
    ...plan,
    ...(extra ?? {}),
    founderSkillBonus: founderSkills(bank),
    remote: canRemoteTest(bank, ctx)
  };
}

/** Pergunta as decisões abertas do descanso. @returns {Promise<Record<string,object>|null>} null = mestre fechou */
async function askOpen(bank, ctx) {
  const answers = {};
  for (const p of restInProgress(bank)?.open ?? []) {
    const answer = await askDecision(describeForUi(p, ctx, { bank }), { bankName: bank.name });
    if (answer === null) return null;
    answers[p.id] = answer;
  }
  return answers;
}

/**
 * Avança (ou continua) o descanso longo do banco: janela interativa (padrão) ou modo clássico.
 * @param {object} bank @param {{source?:string, actorId?:string, requestedBy?:string, interactive?:boolean}} [opts]
 * @returns {Promise<{done:boolean, events:object[], bank:object}|null>}
 */
export async function runBankRest(bank, opts = {}) {
  if (!game.user?.isGM) return null;
  if (opts.interactive === false || !windowEnabled) return runBankRestClassic(bank, opts);
  return runBankRestInteractive(bank, opts);
}

async function runRestOperation(bank, opts, run) {
  if (!game.user?.isGM) return null;
  const release = storage.beginBankOperation(bank.id);
  if (!release) {
    ui.notifications.info(game.i18n.localize("CASA_BANCARIA.ui.bankBusy"));
    return { done: false, events: [], bank: storage.getBank(bank.id) ?? bank };
  }
  try {
    return await run(bank, opts);
  } finally {
    release();
  }
}

/**
 * Modo clássico (v1.0): rolagens automáticas, decisões em diálogos soltos.
 * @param {object} bank @param {object} [opts] @returns {Promise<{done:boolean, events:object[], bank:object}|null>}
 */
export async function runBankRestClassic(bank, opts = {}) {
  return runRestOperation(bank, opts, runClassic);
}

async function runClassic(bank, opts) {
  const ctx = makeCtx();
  const events = [];
  const notices = [];
  let current = storage.getBank(bank.id) ?? bank;
  const restOpts = engineOpts(current, ctx, opts.restOptions);
  const collect = (r) => {
    events.push(...r.events);
    for (const p of r.pending ?? []) if (!isBlockingPending(p)) notices.push(p);
  };
  try {
    let r;
    if (restInProgress(current)) {
      const answers = await askOpen(current, ctx);
      if (answers === null) {
        ui.notifications.info(game.i18n.localize("CASA_BANCARIA.rest.paused"));
        return { done: false, events, bank: current };
      }
      r = await resumeLongRest(current, answers, ctx, restOpts);
    } else {
      r = await runLongRest(current, ctx, restOpts);
    }
    collect(r);
    current = await storage.saveBank(r.bank);
    while (!r.done) {
      const answers = await askOpen(current, ctx);
      if (answers === null) break;
      try {
        r = await resumeLongRest(current, answers, ctx, restOpts);
      } catch (err) {
        if (!(err instanceof RuleError || err?.name === "RuleError")) throw err;
        ui.notifications.warn(err.message);
        continue;
      }
      collect(r);
      current = await storage.saveBank(r.bank);
    }
    const sheetLines = await applySheetOps(sheetEffects(current, events));
    const run = restInProgress(current);
    const title = run
      ? game.i18n.format("CASA_BANCARIA.rest.cardPaused", { bank: current.name, rest: run.rest })
      : game.i18n.format("CASA_BANCARIA.rest.cardTitle", { bank: current.name, rest: current.clock.rest });
    const noticeLines = notices.map((p) => `Aviso: ${p.prompt}`);
    await postBankCard({ title, lines: [...events, ...noticeLines, ...sheetLines], rolls: ctx.roller.take() });
    if (run) {
      ui.notifications.info(game.i18n.localize("CASA_BANCARIA.rest.paused"));
      return { done: false, events, bank: current };
    }
    if (notices.length) {
      const resolved = await resolvePendings(current, notices, ctx);
      if (resolved && resolved.events.length) {
        const lines = await applySheetOps(sheetEffects(resolved.bank, resolved.events));
        current = await storage.saveBank(resolved.bank);
        await postBankCard({ title: current.name, lines: [...resolved.events, ...lines], rolls: ctx.roller.take() });
      }
    }
    return { done: true, events, bank: current };
  } catch (err) {
    showError(err);
    return null;
  }
}

/* ------------------------------------------------------------------------------- janela interativa (B6) */

let windowEnabled = true;

/** Liga/desliga a janela interativa do descanso (desligada = modo clássico, rolagens automáticas). */
export function setRestWindowEnabled(enabled) {
  windowEnabled = enabled !== false;
}

/** A janela interativa está ligada? @returns {boolean} */
export function restWindowEnabled() {
  return windowEnabled;
}

/**
 * Sessões de descanso abertas neste navegador, por banco: o "antes" do resumo e o que já aconteceu nas chamadas
 * gravadas (para o resumo e o cartão de chat continuarem certos se a janela for fechada e reaberta).
 * @type {Map<string, {before:object, resumed:boolean, events:object[], notices:object[], sheetLines:string[],
 *   manualLines:string[], rolls:Roll[]}>}
 */
const sessions = new Map();

/**
 * "Dono" de uma rolagem: o jogador do fundador nos testes que o próprio fundador faz (negócio ou investigação).
 * A janela espelhada da B3 libera o botão "Rolar" nesses testes.
 * @param {object} bank @param {object} meta @returns {{userIds:string[], name:string}|null}
 */
export function rollOwner(bank, meta) {
  if (meta?.kind !== "check" || meta.secret === true) return null;
  const ctxInfo = meta.context ?? {};
  // Negócio: context.roller = "fundador" | "gerente"; investigação: context.by = "founder" | id do investigador.
  const byFounder = ctxInfo.roller === "fundador" || ctxInfo.by === "founder";
  if (!byFounder) return null;
  const actor = game.actors.get(bank.founderActorId);
  if (!actor) return null;
  const owners = game.users.filter((u) => !u.isGM && actor.testUserPermission(u, "OWNER")).map((u) => u.id);
  if (!owners.length) return null;
  return { userIds: owners, name: actor.name };
}

/** Escolhas públicas que cabem ao dono, mantendo opções narrativas no Mestre. */
async function askDecisionInWindow(win, described, { uncommitted = false } = {}) {
  if (described.secret) return win.requestDecision(described);
  const { kind, groups } = described;
  const publicKinds = [
    "business-roller", "business-perks", "interrogation-room",
    "complication-choice", "resolve-assault", "assault-reroll",
    "client-offer", "choose-free-enchantment", "client-return-due", "case-fee"
  ];
  if (!publicKinds.includes(kind)) return win.requestDecision(described);
  const ownerGroups = groups.filter((g) => kind !== "complication-choice" || g.key !== "disableDefense");
  if (ownerGroups.length === 0) return win.requestDecision(described);
  const playerGroups = ownerGroups.map((g) => ({
    ...g,
    options: g.options.filter(({ id, value }) => {
      if (kind === "client-offer") return id !== "reroll";
      if (kind === "resolve-assault" || (kind === "complication-choice" && g.key === "assault")) return value !== "narrate";
      return true;
    })
  }));
  const ownerPanel = { ...described, groups: ownerGroups };
  const answer = await win.requestDecision(ownerPanel, { playerDecision: { ...ownerPanel, groups: playerGroups }, uncommitted });
  if (ownerGroups.length === groups.length || answer === null) return answer;
  const gmAnswer = await win.requestDecision({
    ...described,
    title: "Defesa inutilizada",
    groups: groups.filter((g) => !ownerGroups.includes(g))
  });
  return { ...answer, ...gmAnswer };
}

/** Pergunta, dentro da janela, as decisões que bloqueiam o descanso. */
async function askOpenInWindow(bank, ctx, win) {
  const answers = {};
  for (const p of restInProgress(bank)?.open ?? []) {
    answers[p.id] = await askDecisionInWindow(win, describeForUi(p, ctx, { bank }));
  }
  return answers;
}

/**
 * Lembretes (não bloqueiam) dentro da janela: responder → applyDecision; "Depois" → dispensa.
 * Se a janela fechar no meio, devolve o que já foi respondido (`closed: true`) para ser gravado — os lembretes
 * restantes ficam dispensados (como "Depois").
 */
async function noticesInWindow(bank, notices, ctx, win) {
  let current = bank;
  const events = [];
  const queue = [...notices];
  let guard = 0;
  try {
    while (queue.length > 0 && guard++ < 50) {
      const p = queue.shift();
      const described = describeForUi(p, ctx, { bank: current });
      for (;;) {
        const answer = await askDecisionInWindow(win, { ...described, blocking: false });
        try {
          const r = answer === null ? dismissPending(current, p) : await applyDecision(current, p, answer, ctx);
          current = r.bank;
          events.push(...r.events);
          if (answer !== null) queue.push(...(r.pending ?? []));
          break;
        } catch (err) {
          if (!(err instanceof RuleError || err?.name === "RuleError")) throw err;
          win.showProblem(err.message);
        }
      }
    }
  } catch (err) {
    if (!(err instanceof RestWindowClosed)) throw err;
    return { bank: current, events, closed: true };
  }
  return { bank: current, events, closed: false };
}

/**
 * Descanso pela janela interativa (B6). Ver o cabeçalho do arquivo.
 * @param {object} bank @param {object} [opts] @returns {Promise<{done:boolean, events:object[], bank:object}|null>}
 */
export async function runBankRestInteractive(bank, opts = {}) {
  if (!game.user?.isGM) return null;
  const open = RestWindow.forBank(bank.id);
  if (open) {
    open.bringToFront?.();
    ui.notifications.info(game.i18n.localize("CASA_BANCARIA.restWindow.busy"));
    return { done: false, events: [], bank: storage.getBank(bank.id) ?? bank };
  }
  return runRestOperation(bank, opts, runInteractive);
}

async function runInteractive(bank, opts) {
  let current = storage.getBank(bank.id) ?? bank;
  const running = restInProgress(current);
  let session = sessions.get(current.id);
  if (!running || !session) {
    session = { before: clone(current), resumed: Boolean(running), events: [], notices: [], sheetLines: [], manualLines: [], rolls: [] };
    sessions.set(current.id, session);
  }
  const win = new RestWindow({ bankId: current.id, bankName: current.name, restNumber: running ? running.rest : current.clock.rest + 1 });
  const roller = makeInteractiveRoller(win, { ownerOf: (meta) => rollOwner(current, meta) });
  const ctx = makeCtx({ roller });
  ctx.onStep = (info) => win.addStep(info);
  const businessChoices = new Map();
  ctx.chooseBusinessRoller = ({ entry, managerBonus, founderBonus, remote }) => {
    // Uma opção indisponível pode levar o motor a repetir a preparação do mesmo teste.
    if (!businessChoices.has(entry.id)) {
      const prompt = askDecisionInWindow(win, {
        kind: "business-roller",
        title: "Quem testa o negócio?",
        text: entry.name,
        blocking: true,
        groups: [{
          key: "choice", label: "Responsável pelo teste", required: true,
          options: [
            { value: "gerente", label: `Gerente (${signed(managerBonus)})` },
            { value: "fundador", label: `Fundador${remote ? " à distância (Corvos Mensageiros)" : ""} (${signed(founderBonus)})` }
          ]
        }]
      }, { uncommitted: true }).then((answer) => answer.choice);
      businessChoices.set(entry.id, prompt);
    }
    return businessChoices.get(entry.id);
  };
  const businessPerks = new Map();
  ctx.chooseBusinessPerks = ({ entry, options }) => {
    if (!businessPerks.has(entry.id)) {
      businessPerks.set(entry.id, askDecisionInWindow(win, {
        kind: "business-perks", title: "Favores e vantagens do negócio", text: entry.name, blocking: true,
        groups: options.map(({ key, label, options, defaultValue }) => ({
          key, label, required: true,
          options: options.map((option) => ({ ...option, checked: option.value === defaultValue }))
        }))
      }, { uncommitted: true }));
    }
    return businessPerks.get(entry.id);
  };
  ctx.chooseInterrogationRoom = async ({ name }) => {
    const answer = await askDecisionInWindow(win, {
      kind: "interrogation-room", title: "Sala de Interrogatórios", text: name, blocking: true,
      groups: [{
        key: "choice", label: "Usar a recarga para ter vantagem neste teste?", required: true,
        options: [{ value: false, label: "Guardar para outro teste", checked: true }, { value: true, label: "Usar a Sala" }]
      }]
    }, { uncommitted: true });
    return answer.choice === true;
  };
  const restOpts = engineOpts(current, ctx, opts.restOptions);
  const keep = () => {
    session.rolls.push(...roller.take());
    session.manualLines.push(...win.manualLines.splice(0, win.manualLines.length));
  };
  /** Grava uma chamada do motor e aplica os movimentos nas fichas dela. */
  const record = async (r) => {
    win.addEvents(r.events); // só os que não vieram por ctx.onStep
    session.events.push(...r.events);
    for (const p of r.pending ?? []) if (!isBlockingPending(p)) session.notices.push(p);
    current = await storage.saveBank(r.bank);
    session.sheetLines.push(...(await applySheetOps(sheetEffects(current, r.events))));
    keep();
  };
  let completed = false;
  try {
    await win.render({ force: true });
    let r = null;
    if (!running) {
      r = await runLongRest(current, ctx, restOpts);
      await record(r);
    }
    // Descanso parado (reaberto) ou parado numa decisão: pergunta e continua; resposta recusada → pergunta de novo.
    while (!r?.done) {
      const answers = await askOpenInWindow(current, ctx, win);
      try {
        r = await resumeLongRest(current, answers, ctx, restOpts);
      } catch (err) {
        if (!(err instanceof RuleError || err?.name === "RuleError")) throw err;
        roller.take(); // rolagens da tentativa recusada não vão ao cartão
        win.manualLines.splice(0, win.manualLines.length);
        win.showProblem(err.message);
        continue;
      }
      await record(r);
    }
    completed = true;
    // Lembretes (não bloqueiam) dentro da janela.
    if (session.notices.length) {
      win.setStatus(game.i18n.localize("CASA_BANCARIA.restWindow.statusNotices"));
      const notices = session.notices.splice(0, session.notices.length);
      const resolved = await noticesInWindow(current, notices, ctx, win);
      if (resolved.events.length) {
        win.addEvents(resolved.events, { title: "Avisos" });
        session.events.push(...resolved.events);
        current = await storage.saveBank(resolved.bank);
        session.sheetLines.push(...(await applySheetOps(sheetEffects(current, resolved.events))));
      }
      keep();
      if (resolved.closed) throw new RestWindowClosed();
    }
    // Resumo final.
    const summary = restSummary(session.before, current, ctx, { isGM: true });
    const notes = manualBonusNotes(session.events);
    summary.extra = [...session.sheetLines, ...session.manualLines, ...notes];
    if (session.resumed) summary.note = game.i18n.localize("CASA_BANCARIA.restWindow.noteResumed");
    // Espelho do jogador dono (B3): resumo calculado só com a parte pública dos bancos (sem segredos).
    const playerSummary = restSummary(playerView(session.before), playerView(current), ctx, { isGM: false });
    playerSummary.extra = [...session.sheetLines];
    if (session.resumed) playerSummary.note = summary.note;
    const choice = await win.showSummary(summary, { playerSummary });
    win.finish();
    sessions.delete(current.id);
    if (choice === "send") {
      const title = game.i18n.format("CASA_BANCARIA.rest.cardTitle", { bank: current.name, rest: current.clock.rest });
      await postBankCard({ title, lines: [...session.events, ...session.sheetLines, ...session.manualLines, ...notes], rolls: session.rolls });
    }
    await win.close();
    return { done: true, events: session.events, bank: current };
  } catch (err) {
    if (err instanceof RestWindowClosed) {
      if (!win.aborted && restInProgress(storage.getBank(current.id) ?? current)) {
        ui.notifications.info(game.i18n.localize("CASA_BANCARIA.restWindow.paused"));
      } else if (!win.aborted && !win.finished) {
        // Fechada antes de a primeira etapa ser gravada (nada mudou no banco) ou depois de o descanso terminar
        // (gravado; o cartão não foi enviado).
        sessions.delete(current.id);
        ui.notifications.info(game.i18n.localize(`CASA_BANCARIA.restWindow.${completed ? "closedAfterRest" : "notStarted"}`));
      }
      return { done: false, events: session.events, bank: storage.getBank(current.id) ?? current };
    }
    showError(err);
    win.showProblem(err?.message ?? String(err));
    return null;
  }
}

/**
 * Interrompe o descanso parado (as etapas restantes não são feitas — D-267), fecha a janela dele e grava.
 * @param {string} bankId @returns {Promise<object|null>}
 */
export async function abortBankRest(bankId) {
  if (!game.user?.isGM) return null;
  const win = RestWindow.forBank(bankId);
  if (win) {
    const finishing = storage.pendingBankOperation(bankId);
    win.aborted = true;
    await win.close({ force: true });
    await finishing;
  }
  const release = storage.beginBankOperation(bankId);
  try {
    if (!release) throw new RuleError("BANK_BUSY", game.i18n.localize("CASA_BANCARIA.ui.bankBusy"));
    const bank = storage.getBank(bankId);
    if (!bank) return null;
    sessions.delete(bankId);
    const r = abortLongRest(bank);
    const saved = await storage.saveBank(r.bank);
    await postBankCard({ title: saved.name, lines: r.events });
    return saved;
  } catch (err) {
    showError(err);
    return null;
  } finally {
    release?.();
  }
}

/** Registra o motor no gancho de descanso (rest-hook.mjs). Chamar no "ready". */
export function registerRestRunner() {
  registerRestHandler(runBankRest);
  console.log(`${MODULE_ID} | motor do descanso longo registrado`);
}
