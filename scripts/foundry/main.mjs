/**
 * Ponto de entrada do módulo A Casa Bancária no Foundry.
 *
 * init  → settings + hook de descanso (dnd5e.restCompleted) + consulta jogador → mestre.
 * ready → game.modules.get("casa-bancaria").api = {
 *           version, storage, dice, actors, chat, rest, settings,
 *           rules: { util, state, clock, funds, construction, staff, vault, security, deposits,
 *                    clients, perks, modules, data }
 *         }
 */
import { MODULE_ID, registerSettings, primeBankSnapshot } from "./settings.mjs";
import * as settings from "./settings.mjs";
import * as storage from "./storage.mjs";
import * as dice from "./dice.mjs";
import * as actors from "./actors.mjs";
import * as chat from "./chat.mjs";
import * as rest from "./rest-hook.mjs";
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

export { MODULE_ID };

Hooks.once("init", () => {
  console.log(`${MODULE_ID} | inicializando`);
  registerSettings();
  rest.registerRestHook();
});

Hooks.once("ready", () => {
  primeBankSnapshot();
  const mod = game.modules.get(MODULE_ID);
  mod.api = {
    version: mod.version,
    settings,
    storage,
    dice,
    actors,
    chat,
    rest,
    rules: { util, state, clock, funds, construction, staff, vault, security, deposits, clients, perks, modules, data }
  };
  Hooks.callAll(`${MODULE_ID}.ready`, mod.api);
  console.log(`${MODULE_ID} | pronto`);
});
