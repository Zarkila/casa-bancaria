/**
 * Descanso longo pela ficha do fundador (D-13).
 *
 * O dnd5e dispara "dnd5e.restCompleted" só no navegador de quem fez o descanso. Então:
 *  - se quem descansou é o mestre ativo (game.users.activeGM), a pergunta aparece ali mesmo;
 *  - senão, o navegador do jogador pede ao mestre ativo pela consulta do Foundry
 *    (`activeGM.query("casa-bancaria.longRest", {actorId})`, sem precisar de socket) — D-232.
 * Só o mestre ativo pergunta (evita duplicar com vários mestres) e só se a setting autoRestPrompt
 * estiver ligada. A pergunta é um DialogV2.confirm "Avançar o banco X um descanso longo?".
 * Se o mestre confirmar, chama o motor registrado com registerRestHandler(fn) (F13):
 *    fn(bank, { actorId, source: "sheet", requestedBy }) → Promise<any>
 * Sem motor registrado, só registra no console.
 *
 *   registerRestHandler(fn) / getRestHandler()
 *   isLongRest(result, config) → boolean
 *   promptLongRest(actorId, {requestedBy}) → Promise<{asked, confirmed, result}>
 *   runRestHandler(bank, opts) → Promise<any>   (também para o botão manual "descanso longo" da F15)
 *   registerRestHook() ........................ chamar no "init"
 */
import { MODULE_ID } from "./settings.mjs";
import { bankForActor } from "./storage.mjs";

export const REST_QUERY = `${MODULE_ID}.longRest`;

let restHandler = null;
/** Perguntas em aberto por banco (não pergunta duas vezes ao mesmo tempo). */
const pending = new Set();

/** Registra o motor do descanso (F13). `null` remove. @param {Function|null} fn */
export function registerRestHandler(fn) {
  if (fn !== null && typeof fn !== "function") throw new Error(`${MODULE_ID} | registerRestHandler espera uma função`);
  restHandler = fn;
}

/** Motor registrado (ou null). @returns {Function|null} */
export function getRestHandler() {
  return restHandler;
}

/** É descanso longo? @param {object} result RestResult do dnd5e @param {object} [config] @returns {boolean} */
export function isLongRest(result, config) {
  if (result?.longRest === true) return true;
  return (result?.type ?? config?.type) === "long";
}

/**
 * Executa o motor do descanso registrado para o banco.
 * @param {object} bank @param {object} [opts] repassado ao motor @returns {Promise<any>}
 */
export async function runRestHandler(bank, opts = {}) {
  if (!restHandler) {
    console.log(`${MODULE_ID} | descanso longo confirmado para "${bank.name}", mas o motor do descanso ainda não foi registrado.`);
    return null;
  }
  return restHandler(bank, opts);
}

/**
 * Pergunta ao mestre (neste navegador) se avança o banco do fundador um descanso longo.
 * @param {string} actorId @param {{requestedBy?:string, source?:string}} [opts]
 * @returns {Promise<{asked:boolean, confirmed:boolean, result:any}>}
 */
export async function promptLongRest(actorId, { requestedBy = game.user?.id, source = "sheet" } = {}) {
  const none = { asked: false, confirmed: false, result: null };
  if (!game.user?.isGM) return none;
  if (!game.settings.get(MODULE_ID, "autoRestPrompt")) return none;
  const bank = bankForActor(actorId);
  if (!bank || pending.has(bank.id)) return none;
  pending.add(bank.id);
  try {
    const actorName = game.actors.get(actorId)?.name ?? bank.founderName;
    const content = `<p>${game.i18n.format("CASA_BANCARIA.rest.prompt", {
      bank: foundry.utils.escapeHTML(bank.name), actor: foundry.utils.escapeHTML(actorName)
    })}</p>`;
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: { title: game.i18n.localize("CASA_BANCARIA.rest.title") },
      classes: ["cb-rest-dialog"],
      content,
      rejectClose: false
    });
    if (confirmed !== true) return { asked: true, confirmed: false, result: null };
    const fresh = bankForActor(actorId) ?? bank;
    const result = await runRestHandler(fresh, { actorId, source, requestedBy });
    return { asked: true, confirmed: true, result };
  } catch (err) {
    console.error(`${MODULE_ID} | erro no descanso longo do banco:`, err);
    ui.notifications?.error(game.i18n.format("CASA_BANCARIA.rest.error", { error: err.message }));
    return { asked: true, confirmed: false, result: null };
  } finally {
    pending.delete(bank.id);
  }
}

/** Resposta à consulta de um jogador (roda no navegador do mestre ativo). */
async function handleRestQuery({ actorId } = {}, { user } = {}) {
  if (!game.users.activeGM?.isSelf) return false;
  if (!user || !game.actors.get(actorId)?.testUserPermission(user, "OWNER")) return false;
  const { confirmed } = await promptLongRest(actorId, { requestedBy: user?.id });
  return confirmed;
}

async function onRestCompleted(actor, result, config) {
  try {
    if (!actor?.id || !isLongRest(result, config)) return;
    if (!game.settings.get(MODULE_ID, "autoRestPrompt")) return;
    if (!bankForActor(actor.id)) return;
    const gm = game.users.activeGM;
    if (!gm) {
      ui.notifications?.warn(game.i18n.localize("CASA_BANCARIA.rest.noGM"));
      return;
    }
    if (gm.isSelf) {
      await promptLongRest(actor.id);
      return;
    }
    try {
      await gm.query(REST_QUERY, { actorId: actor.id });
    } catch (err) {
      // Ex.: o mestre tirou a permissão "consultar usuários" dos jogadores, ou o mestre caiu.
      console.warn(`${MODULE_ID} | não foi possível avisar o mestre do descanso longo:`, err);
      ui.notifications?.warn(game.i18n.localize("CASA_BANCARIA.rest.queryFailed"));
    }
  } catch (err) {
    console.error(`${MODULE_ID} | erro ao tratar o descanso longo:`, err);
  }
}

/** Registra o hook do dnd5e e a consulta jogador → mestre. Chamar no "init". */
export function registerRestHook() {
  CONFIG.queries[REST_QUERY] = handleRestQuery;
  Hooks.on("dnd5e.restCompleted", onRestCompleted);
}
