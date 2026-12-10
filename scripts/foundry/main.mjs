/**
 * Ponto de entrada do módulo A Casa Bancária no Foundry.
 *
 * init  → settings + hook de descanso (dnd5e.restCompleted) + consulta jogador → mestre.
 * init  → também a interface (ui.mjs: botões na barra de controles e na aba Atores).
 * init  → consultas jogador ↔ Mestre da B3 (remote.mjs; espelho do descanso em apps/rest-window.mjs).
 * ready → migração dos bancos antigos com cópia de segurança (Mestre ativo — D-305; storage.migrateStoredBanks)
 * ready → motor do descanso (rest-runner.mjs) +
 *         game.modules.get("casa-bancaria").api = {
 *           version, storage, dice, actors, chat, rest, settings, ui, restRunner, remote,
 *           rules: { util, state, clock, funds, construction, staff, vault, security, deposits,
 *                    clients, perks, modules, data, business, complications, assault, engine, decisions,
 *                    cases, manual, rolls },
 *           apps: { actions }   (OPS, restPlanOptions, clearRestPlan… — interface da janela do banco)
 *         }
 */
import { MODULE_ID, registerSettings, primeBankSnapshot } from "./settings.mjs";
import * as settings from "./settings.mjs";
import * as storage from "./storage.mjs";
import * as dice from "./dice.mjs";
import * as actors from "./actors.mjs";
import * as chat from "./chat.mjs";
import * as rest from "./rest-hook.mjs";
import * as uiAccess from "./ui.mjs";
import * as restRunner from "./rest-runner.mjs";
import * as util from "../rules/util.mjs";
import * as state from "../rules/state.mjs";
import * as clock from "../rules/clock.mjs";
import * as funds from "../rules/funds.mjs";
import * as construction from "../rules/construction.mjs";
import * as staff from "../rules/staff.mjs";
import * as vault from "../rules/vault.mjs";
import * as security from "../rules/security.mjs";
import * as deposits from "../rules/deposits.mjs";
import * as clients from "../rules/clients.mjs";
import * as perks from "../rules/perks.mjs";
import * as modules from "../rules/modules.mjs";
import * as data from "../rules/data/index.mjs";
import * as business from "../rules/business.mjs";
import * as complications from "../rules/complications.mjs";
import * as assault from "../rules/assault.mjs";
import * as engine from "../rules/engine.mjs";
import * as decisions from "../rules/decisions.mjs";
import * as cases from "../rules/cases.mjs";
import * as manual from "../rules/manual.mjs";
import * as rolls from "../rules/rolls.mjs";
import * as actions from "./apps/actions.mjs";
import * as remote from "./remote.mjs";
import * as secretRules from "../rules/secrets.mjs";
import { registerRestMirror } from "./apps/rest-window.mjs";

export { MODULE_ID };

Hooks.once("init", () => {
  console.log(`${MODULE_ID} | inicializando`);
  registerSettings();
  rest.registerRestHook();
  uiAccess.registerUI();
  remote.registerRemote();
  registerRestMirror();
});

Hooks.once("ready", () => {
  primeBankSnapshot();
  restRunner.registerRestRunner();
  const mod = game.modules.get(MODULE_ID);
  mod.api = {
    version: mod.version,
    settings,
    storage,
    dice,
    actors,
    chat,
    rest,
    ui: uiAccess,
    restRunner,
    remote,
    rules: {
      util, state, clock, funds, construction, staff, vault, security, deposits, clients, perks, modules, data, business,
      complications, assault, engine, decisions, cases, manual, rolls, secrets: secretRules
    },
    apps: { actions }
  };
  Hooks.callAll(`${MODULE_ID}.ready`, mod.api);
  console.log(`${MODULE_ID} | pronto`);
  migrateOnReady();
});


/** Mestre ativo: migra os bancos de formato antigo (com cópia de segurança) e avisa em português (D-305). */
async function migrateOnReady() {
  if (!game.user?.isGM) return;
  // No "ready" o Foundry às vezes ainda não marcou ninguém como ativo
  // (activeGM = null). Nesse caso este Mestre migra; se outro Mestre já é o
  // ativo, ele faz isso. Migrar duas vezes não estraga nada (é idempotente).
  const active = game.users.activeGM;
  if (active && !active.isSelf) return;
  try {
    if (storage.outdatedBanks().length === 0) return;
    const r = await storage.migrateStoredBanks({ at: new Date().toLocaleString("pt-BR") });
    if (r.migrated.length > 0) {
      ui.notifications.info(game.i18n.format("CASA_BANCARIA.migration.done", {
        count: r.migrated.length, names: r.migrated.map((b) => b.name).join(", ")
      }), { permanent: true });
    }
    if (r.failed.length > 0) {
      ui.notifications.error(game.i18n.format("CASA_BANCARIA.migration.failed", {
        names: r.failed.map((b) => b.name).join(", ")
      }), { permanent: true });
    }
    Hooks.callAll(`${MODULE_ID}.migrated`, r);
  } catch (err) {
    console.error(`${MODULE_ID} | erro ao migrar os bancos:`, err);
  }
}
