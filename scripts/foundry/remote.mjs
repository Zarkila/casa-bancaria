/**
 * Jogadores donos de banco (B3): pedidos jogador → Mestre ativo pelas CONSULTAS do Foundry (`user.query`).
 *
 * Por que consultas e não o socket do módulo (D-417): a consulta vai só ao usuário de destino, o Foundry carimba
 * quem enviou (o servidor diz quem é `user` — o jogador não consegue se passar por outro) e a resposta volta para
 * quem pediu. O socket do módulo espalharia tudo para todos os navegadores.
 *
 * Consultas (registradas em CONFIG.queries em TODOS os navegadores — quem envia precisa delas registradas):
 *   casa-bancaria.op ........... jogador → Mestre: { bankId, title, exec, args } → { ok, events, warnings } | { ok:false, error }
 *       O Mestre confere: é o Mestre ativo; o banco existe; quem pediu é DONO da ficha do fundador; `exec` é uma ação
 *       de jogador (EXEC em apps/actions.mjs — nada de GM_ONLY_OPS); e roda runExec (mesmas regras do botão do
 *       Mestre; preços e bônus recalculados no Mestre). Decisões que aparecerem vão para a tela do Mestre.
 *   casa-bancaria.requestRest .. jogador → Mestre: { bankId } → { accepted, busy? }. O Mestre confirma num diálogo;
 *       confirmado, a janela do descanso abre no Mestre (e espelhada no jogador — apps/rest-window.mjs).
 *   (casa-bancaria.restMirror e casa-bancaria.restRoll ficam em apps/rest-window.mjs)
 *
 *   gmAvailable() → boolean      há Mestre ativo (senão os botões do jogador ficam desligados — "precisa de um Mestre")
 *   isBankOwner(user, bank) → boolean   dono = dono (OWNER) da ficha do fundador
 *   requestOp(bankId, title, exec, args) → Promise<resultado|null>   (navegador do jogador)
 *   requestRest(bankId) → Promise<object|null>                        (navegador do jogador)
 *   registerRemote() ............ chamar no "init"
 */
import { MODULE_ID } from "./settings.mjs";
import * as storage from "./storage.mjs";
import { runRestHandler } from "./rest-hook.mjs";

export const OP_QUERY = `${MODULE_ID}.op`;
export const REST_REQUEST_QUERY = `${MODULE_ID}.requestRest`;
const restRequests = new Set();

const t = (key, data) => (data ? game.i18n.format(`CASA_BANCARIA.${key}`, data) : game.i18n.localize(`CASA_BANCARIA.${key}`));
const esc = (v) => foundry.utils.escapeHTML(String(v ?? ""));

/** Há um Mestre ativo conectado? */
export function gmAvailable() {
  return Boolean(game.users?.activeGM);
}

/** O usuário é dono do banco (dono da ficha do fundador)? Mestres são donos de tudo. */
export function isBankOwner(user, bank) {
  if (!user || !bank) return false;
  if (user.isGM) return true;
  const actor = game.actors?.get(bank.founderActorId);
  return Boolean(actor && actor.testUserPermission(user, "OWNER"));
}

/** Bancos que o usuário pode abrir (Mestre: todos; jogador: os dele). @returns {object[]} */
export function ownedBanks(user = game.user) {
  return Object.values(storage.getBanks()).filter((b) => isBankOwner(user, b));
}

async function ask(name, data) {
  const gm = game.users.activeGM;
  if (!gm) {
    ui.notifications.warn(t("player.noGM"));
    return null;
  }
  try {
    return await gm.query(name, data);
  } catch (err) {
    ui.notifications.error(t("player.queryFailed", { error: err?.message ?? String(err) }));
    return null;
  }
}

/**
 * Pede ao Mestre que execute uma ação no banco (navegador do jogador dono).
 * @param {string} bankId @param {string} title @param {string} exec nome em EXEC @param {object} [args]
 * @returns {Promise<object|null>}
 */
export async function requestOp(bankId, title, exec, args = {}) {
  if (!gmAvailable()) {
    ui.notifications.warn(t("player.noGM"));
    return null;
  }
  ui.notifications.info(t("player.sent", { title }));
  const r = await ask(OP_QUERY, { bankId, title, exec, args: JSON.parse(JSON.stringify(args ?? {})) });
  if (!r) return null;
  if (!r.ok) {
    ui.notifications.warn(r.error || t("player.refused", { title }));
    return null;
  }
  for (const w of r.warnings ?? []) ui.notifications.warn(w);
  ui.notifications.info(t("player.done", { title }));
  return r;
}

/**
 * Pede ao Mestre para avançar (ou continuar) o descanso longo do banco.
 * @param {string} bankId @returns {Promise<object|null>}
 */
export async function requestRest(bankId) {
  const bank = storage.getBank(bankId);
  if (!bank) return null;
  if (!gmAvailable()) {
    ui.notifications.warn(t("player.noGM"));
    return null;
  }
  ui.notifications.info(t("player.restAsked"));
  const r = await ask(REST_REQUEST_QUERY, { bankId });
  if (!r) return null;
  if (r.error) ui.notifications.warn(r.error);
  else if (r.busy) ui.notifications.info(t("player.restBusy"));
  else ui.notifications.info(t(r.accepted ? "player.restAccepted" : "player.restDeclined", { bank: bank.name }));
  return r;
}

/* ------------------------------------------------------------------------------ lado do Mestre */

/** Confere o pedido: Mestre ativo, banco, dono. @returns {{bank:object}|{error:string}} */
function checkRequest(bankId, user) {
  if (!game.users.activeGM?.isSelf) return { error: "Este navegador não é o do Mestre ativo." };
  const bank = storage.getBank(String(bankId ?? ""));
  if (!bank) return { error: t("ui.bankNotFound") };
  if (!isBankOwner(user, bank)) return { error: t("player.notOwner") };
  return { bank };
}

async function onOp(data, { user } = {}) {
  const { bankId, exec, args } = data ?? {};
  const checked = checkRequest(bankId, user);
  if (checked.error) return { ok: false, error: checked.error };
  const { EXEC, runExec } = await import("./apps/actions.mjs");
  if (typeof exec !== "string" || !Object.hasOwn(EXEC, exec)) return { ok: false, error: t("player.gmOnly") };
  const title = String(data?.title ?? exec).slice(0, 120);
  ui.notifications.info(t("player.gmNotice", { user: user.name, title, bank: checked.bank.name }));
  try {
    const out = await runExec(checked.bank.id, title, exec, args && typeof args === "object" ? args : {}, { user });
    if (!out) return { ok: false, error: "A ação foi cancelada (uma decisão do Mestre ficou sem resposta)." };
    return {
      ok: true,
      events: (out.events ?? []).filter((e) => e && e.secret !== true && e.text).map(({ type, text }) => ({ type, text })),
      sheetLines: out.sheetLines ?? [],
      warnings: out.warnings ?? []
    };
  } catch (err) {
    if (!(err?.name === "RuleError")) console.error(`${MODULE_ID} | pedido de ${user?.name} falhou:`, err);
    return { ok: false, error: err?.message ?? String(err) };
  }
}

async function onRestRequest(data, { user } = {}) {
  const checked = checkRequest(data?.bankId, user);
  if (checked.error) return { accepted: false, error: checked.error };
  const { id, name } = checked.bank;
  const { RestWindow } = await import("./apps/rest-window.mjs");
  if (restRequests.has(id) || RestWindow.forBank(id)) return { accepted: false, busy: true };
  if (storage.pendingBankOperation(id)) return { accepted: false, error: t("ui.bankBusy") };
  restRequests.add(id);
  try {
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: t("player.restPromptTitle"), icon: "fa-solid fa-moon" },
      classes: ["cb-dialog", "cb-rest-request-dialog"],
      content: `<p>${t("player.restPrompt", { user: esc(user.name), bank: esc(name) })}</p>`,
      rejectClose: false
    });
    if (ok !== true) return { accepted: false };
    const fresh = checkRequest(id, user);
    if (fresh.error) return { accepted: false, error: fresh.error };
    if (RestWindow.forBank(id)) return { accepted: false, busy: true };
    if (storage.pendingBankOperation(id)) return { accepted: false, error: t("ui.bankBusy") };
    // O jogador acompanha o descanso pela janela espelhada.
    runRestHandler(fresh.bank, { source: "player", requestedBy: user.id }).catch((err) => {
      console.error(`${MODULE_ID} | erro no descanso pedido por ${user.name}:`, err);
    });
    return { accepted: true };
  } finally {
    restRequests.delete(id);
  }
}

/** Registra as consultas (chamar no "init", em todos os navegadores). */
export function registerRemote() {
  CONFIG.queries[OP_QUERY] = onOp;
  CONFIG.queries[REST_REQUEST_QUERY] = onRestRequest;
}
