/**
 * Janela do Banco (D-09): ApplicationV2 com abas Resumo, Equipe, Cofre e Defesas, Negócios, Clientes,
 * Casos (v1.1, visão do Mestre), Módulos, Obras, Mestre (v1.1: bônus manuais B5 e ajustes de depósitos B4) e Histórico. Re-renderiza ao ouvir "casa-bancaria.bankUpdated" (e "customUpdated" e
 * "updateActor" das moedas da ficha do fundador);
 * fecha se o banco for apagado.
 *
 *   BankApp ............ new BankApp({ bankId }) — id da janela "cb-bank-<bankId>"
 *   openBank(bankId) ... abre (ou traz para a frente) a janela do banco (Mestre: qualquer banco; jogador: só os
 *                        bancos de que é dono — B3)
 *
 * Jogador dono (B3, D-415): a mesma janela, sem a aba "Mestre", com a aba Casos sem segredos e sem os botões de
 * GM_ONLY_OPS; as ações vão ao Mestre (actions.mjs → remote.mjs). Sem Mestre conectado, os botões ficam desligados
 * com o aviso "precisa de um Mestre conectado" (a janela se atualiza quando um Mestre entra ou sai).
 */
import { MODULE_ID } from "../settings.mjs";
import * as storage from "../storage.mjs";
import { makeCtx } from "../dice.mjs";
import { actorGold } from "../actors.mjs";
import { bankView } from "./view.mjs";
import { TEMPLATE, showError } from "./common.mjs";
import { OPS, GM_ONLY_OPS, getRestPlan, founderInvestigationBonus } from "./actions.mjs";
import { gmAvailable, isBankOwner } from "../remote.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const TAB_IDS = ["resumo", "equipe", "cofre", "negocios", "clientes", "casos", "modulos", "obras", "mestre", "historico"];
const TAB_ICONS = {
  resumo: "fa-solid fa-landmark", equipe: "fa-solid fa-users", cofre: "fa-solid fa-vault",
  negocios: "fa-solid fa-handshake", clientes: "fa-solid fa-user-tie", modulos: "fa-solid fa-puzzle-piece",
  obras: "fa-solid fa-hammer", historico: "fa-solid fa-book", casos: "fa-solid fa-user-secret", mestre: "fa-solid fa-user-shield"
};

/** Cada data-action chama OPS[nome](bankId, dataset, app). */
function opHandler(name) {
  return async function (event, target) {
    event.preventDefault?.();
    if (target.disabled) return;
    if (!game.user?.isGM && GM_ONLY_OPS.includes(name)) {
      ui.notifications.warn(game.i18n.localize("CASA_BANCARIA.player.gmOnly"));
      return;
    }
    target.disabled = true;
    try {
      await OPS[name](this.bankId, { ...target.dataset }, this);
    } catch (err) {
      showError(err);
    } finally {
      if (target.isConnected) target.disabled = false;
    }
  };
}

export class BankApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["cb-app", "cb-bank-app"],
    window: { title: "CASA_BANCARIA.title", icon: "fa-solid fa-building-columns", resizable: true },
    position: { width: 1000, height: 780 },
    actions: Object.fromEntries(Object.keys(OPS).map((name) => [name, opHandler(name)]))
  };

  static PARTS = {
    header: { template: TEMPLATE("bank/header") },
    tabs: { template: "templates/generic/tab-navigation.hbs" },
    resumo: { template: TEMPLATE("bank/summary"), scrollable: [""] },
    equipe: { template: TEMPLATE("bank/staff"), scrollable: [""] },
    cofre: { template: TEMPLATE("bank/vault"), scrollable: [""] },
    negocios: { template: TEMPLATE("bank/business"), scrollable: [""] },
    clientes: { template: TEMPLATE("bank/clients"), scrollable: [""] },
    casos: { template: TEMPLATE("bank/cases"), scrollable: [""] },
    modulos: { template: TEMPLATE("bank/modules"), scrollable: [""] },
    obras: { template: TEMPLATE("bank/works"), scrollable: [""] },
    mestre: { template: TEMPLATE("bank/master"), scrollable: [""] },
    historico: { template: TEMPLATE("bank/history"), scrollable: [""] }
  };

  static TABS = {
    primary: {
      tabs: TAB_IDS.map((id) => ({ id, icon: TAB_ICONS[id] })),
      initial: "resumo",
      labelPrefix: "CASA_BANCARIA.tabs"
    }
  };

  #hook = null;
  #customHook = null;
  #actorHook = null;
  #planHook = null;
  #userHook = null;
  #historyFilter = "";

  constructor(options = {}) {
    super({ id: `cb-bank-${options.bankId}`, ...options });
    this.bankId = options.bankId;
  }

  get title() {
    const bank = storage.getBank(this.bankId);
    return bank ? `${bank.name} — ${game.i18n.localize("CASA_BANCARIA.title")}` : game.i18n.localize("CASA_BANCARIA.title");
  }

  /** B3: jogador não tem a aba "Mestre". */
  _configureRenderParts(options) {
    const parts = super._configureRenderParts(options);
    if (!game.user?.isGM) delete parts.mestre;
    return parts;
  }

  _getTabsConfig(group) {
    const config = super._getTabsConfig(group);
    if (!config || game.user?.isGM) return config;
    return { ...config, tabs: config.tabs.filter((tab) => tab.id !== "mestre") };
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const bank = storage.getBank(this.bankId);
    if (!bank || !isBankOwner(game.user, bank)) return { ...context, missing: true };
    const ctx = makeCtx();
    const actor = game.actors.get(bank.founderActorId);
    const gm = game.user?.isGM === true;
    // Mestre: a aba Casos mostra o segredo (forGM), a aba Mestre traz B4/B5 e o plano do descanso. Jogador dono
    // (B3): o banco aqui já é só a parte pública (storage), e a visão vem sem segredos e sem a aba Mestre.
    const view = bankView(bank, ctx, {
      founderGold: actor ? actorGold(actor) : null,
      founderBonus: founderInvestigationBonus(bank) ?? {},
      restPlan: gm ? getRestPlan(bank.id) : null,
      isGM: gm,
      gmOnline: gm || gmAvailable(),
      needGM: game.i18n.localize("CASA_BANCARIA.player.needGM")
    });
    return { ...context, ...view, historyFilter: this.#historyFilter };
  }

  async _preparePartContext(partId, context, options) {
    const ctx = await super._preparePartContext(partId, context, options);
    if (TAB_IDS.includes(partId)) ctx.tab = context.tabs?.[partId];
    return ctx;
  }

  _onFirstRender(context, options) {
    super._onFirstRender?.(context, options);
    this.#hook = Hooks.on(`${MODULE_ID}.bankUpdated`, (bank, info) => {
      if (info?.id !== this.bankId) return;
      if (info.deleted) this.close();
      else this.render();
    });
    // Itens personalizados novos (D-286) aparecem nos catálogos das abas sem esperar outra mudança no banco.
    this.#customHook = Hooks.on(`${MODULE_ID}.customUpdated`, () => this.render());
    // Plano do próximo descanso (setting restPlans) aparece nas abas Negócios e Casos.
    this.#planHook = Hooks.on("updateSetting", (setting) => {
      if (setting?.key === `${MODULE_ID}.restPlans`) this.render();
    });
    // Jogador: Mestre entrou ou saiu → liga/desliga os botões.
    this.#userHook = Hooks.on("userConnected", (user) => {
      if (user?.isGM) this.render();
    });
    // "Ouro na ficha do fundador": as fichas mudam DEPOIS de gravar o banco (ex.: cofre cheio no descanso).
    this.#actorHook = Hooks.on("updateActor", (actor, changes) => {
      const bank = storage.getBank(this.bankId);
      if (actor.id !== bank?.founderActorId) return;
      if (!isBankOwner(game.user, bank)) return this.close();
      if (foundry.utils.hasProperty(changes, "system.currency")) this.render();
    });
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    const filter = this.element.querySelector("select.cb-history-filter");
    if (filter) {
      filter.value = this.#historyFilter;
      const apply = () => {
        this.#historyFilter = filter.value;
        for (const row of this.element.querySelectorAll("tr.cb-ledger-row")) {
          row.classList.toggle("cb-hidden", !!filter.value && row.dataset.type !== filter.value);
        }
      };
      filter.addEventListener("change", apply);
      apply();
    }
    const titleEl = this.element.querySelector(".window-title");
    if (titleEl) titleEl.textContent = this.title;
    if (!game.user?.isGM) this.#playerControls();
  }

  /** B3: tira os botões só do Mestre; sem Mestre conectado, desliga os demais (as abas continuam). */
  #playerControls() {
    const online = gmAvailable();
    for (const el of this.element.querySelectorAll("[data-action]")) {
      const action = el.dataset.action;
      if (action === "tab") {
        if (el.dataset.tab === "mestre") el.removeAttribute("data-action");
        continue;
      }
      if (GM_ONLY_OPS.includes(action)) {
        el.remove();
        continue;
      }
      if (!online && OPS[action] && action !== "postSummary") {
        el.disabled = true;
        el.dataset.tooltip = game.i18n.localize("CASA_BANCARIA.player.noGM");
        el.classList.add("cb-need-gm");
      }
    }
  }

  _onClose(options) {
    super._onClose?.(options);
    if (this.#hook !== null) Hooks.off(`${MODULE_ID}.bankUpdated`, this.#hook);
    this.#hook = null;
    if (this.#customHook !== null) Hooks.off(`${MODULE_ID}.customUpdated`, this.#customHook);
    this.#customHook = null;
    if (this.#actorHook !== null) Hooks.off("updateActor", this.#actorHook);
    this.#actorHook = null;
    if (this.#planHook !== null) Hooks.off("updateSetting", this.#planHook);
    this.#planHook = null;
    if (this.#userHook !== null) Hooks.off("userConnected", this.#userHook);
    this.#userHook = null;
  }
}

/** Abre a janela do banco. @param {string} bankId @param {{tab?:string}} [opts] @returns {BankApp|null} */
export function openBank(bankId, { tab } = {}) {
  if (!bankId) return null;
  if (!game.user?.isGM) {
    const bank = storage.getBank(bankId);
    if (!bank || !isBankOwner(game.user, bank)) {
      ui.notifications.warn(game.i18n.localize("CASA_BANCARIA.player.notOwner"));
      return null;
    }
    if (tab === "mestre") tab = undefined;
  }
  const existing = foundry.applications.instances.get(`cb-bank-${bankId}`);
  if (existing) {
    existing.render({ force: true, ...(tab ? { tab } : {}) });
    existing.bringToFront?.();
    return existing;
  }
  const app = new BankApp({ bankId });
  app.render({ force: true, ...(tab ? { tab } : {}) });
  return app;
}
