/**
 * Liga o motor do descanso longo (scripts/rules/engine.mjs) ao Foundry.
 *
 *   registerRestRunner() ........ registra runBankRest em rest-hook (registerRestHandler); chamar no "ready".
 *   runBankRest(bank, opts) ..... avança o banco um descanso longo (ou continua um descanso parado):
 *       1. ctx = dice.makeCtx(); bônus do fundador nas 18 perícias lidos da ficha, mais os pares
 *          "perícia:atributo" dos negócios em andamento com atributo diferente do padrão (B1, D-381);
 *       2. runLongRest (ou resumeLongRest se já houver um descanso parado — restInProgress);
 *       3. enquanto houver decisão que bloqueia: diálogo de decisão → resumeLongRest; grava o banco após TODA
 *          chamada (se o mestre fechar o diálogo, o descanso fica parado e pode ser continuado depois);
 *       4. movimentos nas fichas (cofre cheio → ficha do fundador), cartão de chat com eventos e rolagens;
 *       5. lembretes (não bloqueiam): perguntados um a um (responder → applyDecision; "Depois" → dispensa).
 *       opts = { source: "manual"|"sheet", actorId, requestedBy }
 *       → { done, events, bank } ou null (erro)
 *   abortBankRest(bankId) ....... interrompe o descanso parado (abortLongRest) e grava.
 *   FOUNDER_SKILLS .............. perícias lidas da ficha do fundador (as 18 do 5.5).
 */
import { MODULE_ID } from "./settings.mjs";
import * as storage from "./storage.mjs";
import { makeCtx } from "./dice.mjs";
import { founderSkillBonus } from "./actors.mjs";
import { postBankCard } from "./chat.mjs";
import { registerRestHandler } from "./rest-hook.mjs";
import { RuleError } from "../rules/util.mjs";
import { SKILLS, checkKey } from "../rules/data/businesses.mjs";
import { runLongRest, resumeLongRest, abortLongRest, restInProgress } from "../rules/engine.mjs";
import { describePending, isBlockingPending } from "../rules/decisions.mjs";
import { canRemoteTest } from "../rules/modules.mjs";
import { askDecision } from "./apps/decision-dialog.mjs";
import { resolvePendings, sheetEffects, applySheetOps, showError } from "./apps/common.mjs";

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

/** Opções do motor: bônus do fundador e Corvos Mensageiros (D-282). */
function engineOpts(bank, ctx) {
  return { founderSkillBonus: founderSkills(bank), remote: canRemoteTest(bank, ctx) };
}

/** Pergunta as decisões abertas do descanso. @returns {Promise<Record<string,object>|null>} null = mestre fechou */
async function askOpen(bank, ctx) {
  const answers = {};
  for (const p of restInProgress(bank)?.open ?? []) {
    const answer = await askDecision(describePending(p, ctx), { bankName: bank.name });
    if (answer === null) return null;
    answers[p.id] = answer;
  }
  return answers;
}

/**
 * Avança (ou continua) o descanso longo do banco.
 * @param {object} bank @param {{source?:string, actorId?:string, requestedBy?:string}} [opts]
 * @returns {Promise<{done:boolean, events:object[], bank:object}|null>}
 */
export async function runBankRest(bank, opts = {}) {
  if (!game.user?.isGM) return null;
  const ctx = makeCtx();
  const events = [];
  const notices = [];
  let current = storage.getBank(bank.id) ?? bank;
  const restOpts = engineOpts(current, ctx);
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

/**
 * Interrompe o descanso parado (as etapas restantes não são feitas — D-267) e grava.
 * @param {string} bankId @returns {Promise<object|null>}
 */
export async function abortBankRest(bankId) {
  const bank = storage.getBank(bankId);
  if (!bank) return null;
  try {
    const r = abortLongRest(bank);
    const saved = await storage.saveBank(r.bank);
    await postBankCard({ title: saved.name, lines: r.events });
    return saved;
  } catch (err) {
    showError(err);
    return null;
  }
}

/** Registra o motor no gancho de descanso (rest-hook.mjs). Chamar no "ready". */
export function registerRestRunner() {
  registerRestHandler(runBankRest);
  console.log(`${MODULE_ID} | motor do descanso longo registrado`);
}
