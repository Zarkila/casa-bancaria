/**
 * Lista de Bancos do mundo (D-08, D-14): nome, fundador, nível, descanso atual, alertas; "Fundar banco".
 *
 *   BankListApp ............ ApplicationV2 (id "cb-bank-list")
 *   openBankList() ......... abre (ou traz para a frente) a lista. Jogador dono (B3): só os bancos dele (com um só,
 *                            abre direto a janela do banco); sem "Fundar banco" (fundar é com o Mestre).
 *   foundBankDialog() ...... diálogo de fundação → storage.createBankFor; abre a janela do banco criado
 */
import { MODULE_ID } from "../settings.mjs";
import * as storage from "../storage.mjs";
import { makeCtx } from "../dice.mjs";
import { actorGold } from "../actors.mjs";
import { postBankCard } from "../chat.mjs";
import { bankListRow, fmtPo } from "./view.mjs";
import { TEMPLATE, formDialog, showError, num, t } from "./common.mjs";
import { openBank } from "./bank-app.mjs";
import { ownedBanks } from "../remote.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class BankListApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "cb-bank-list",
    classes: ["cb-app", "cb-bank-list"],
    window: { title: "CASA_BANCARIA.ui.listTitle", icon: "fa-solid fa-coins", resizable: true },
    position: { width: 640, height: "auto" },
    actions: {
      openBank: BankListApp.#onOpenBank,
      foundBank: BankListApp.#onFoundBank
    }
  };

  static PARTS = { list: { template: TEMPLATE("bank-list") } };

  #hook = null;

  async _prepareContext(options) {
    const ctx = makeCtx();
    const rows = ownedBanks().map((b) => bankListRow(b, ctx)).sort((a, b) => a.name.localeCompare(b.name));
    const isGM = game.user?.isGM === true;
    return { rows, empty: rows.length === 0, isGM, noBanksText: isGM ? "" : game.i18n.localize("CASA_BANCARIA.player.noBanks") };
  }

  _onFirstRender(context, options) {
    super._onFirstRender?.(context, options);
    this.#hook = Hooks.on(`${MODULE_ID}.bankUpdated`, () => this.render());
  }

  _onClose(options) {
    super._onClose?.(options);
    if (this.#hook !== null) Hooks.off(`${MODULE_ID}.bankUpdated`, this.#hook);
    this.#hook = null;
  }

  static #onOpenBank(event, target) {
    openBank(target.dataset.bankId);
  }

  static async #onFoundBank() {
    if (!game.user?.isGM) return;
    await foundBankDialog();
  }
}

/** Abre a Lista de Bancos (Mestre: todos; jogador dono: os dele — com um só, abre direto o banco). */
export function openBankList() {
  if (!game.user?.isGM) {
    const mine = ownedBanks();
    if (mine.length === 1) return openBank(mine[0].id);
    if (mine.length === 0) {
      ui.notifications.info(game.i18n.localize("CASA_BANCARIA.player.noBanks"));
      return null;
    }
  }
  const existing = foundry.applications.instances.get("cb-bank-list");
  if (existing) {
    existing.render({ force: true });
    existing.bringToFront?.();
    return existing;
  }
  const app = new BankListApp();
  app.render({ force: true });
  return app;
}

/** Diálogo "Fundar banco" (R-REQ-01..06; D-14, D-122, D-231). */
export async function foundBankDialog() {
  const ctx = makeCtx();
  const cost = ctx.catalog.levels[1].cost;
  const banks = Object.values(storage.getBanks());
  const characters = game.actors.filter((a) => a.type === "character")
    .map((a) => ({ id: a.id, name: a.name, gold: actorGold(a), goldText: fmtPo(actorGold(a)), hasBank: banks.some((b) => b.founderActorId === a.id) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const founders = characters.filter((c) => !c.hasBank);
  if (founders.length === 0) {
    ui.notifications.warn(t("ui.noCharacters"));
    return null;
  }
  const data = { cost, costText: fmtPo(cost), founders, allies: characters, levelName: ctx.catalog.levels[1].name, rests: ctx.catalog.levels[1].buildRests };
  const onRender = (root) => {
    const form = root.querySelector("form");
    const update = () => {
      const founderId = form.elements.founder.value;
      let allies = 0;
      for (const input of form.querySelectorAll("input.cb-ally-amount")) {
        const row = input.closest("[data-actor-id]");
        const isFounder = row.dataset.actorId === founderId;
        row.classList.toggle("cb-hidden", isFounder);
        if (!isFounder) allies += num(input.value);
      }
      const share = cost - allies;
      const founder = characters.find((c) => c.id === founderId);
      const out = form.querySelector(".cb-founder-share");
      out.textContent = `${fmtPo(share)} (na ficha: ${founder?.goldText ?? "—"})`;
      out.classList.toggle("cb-negative", share < 0 || (founder && founder.gold < share));
    };
    form.addEventListener("input", update);
    form.addEventListener("change", update);
    update();
  };
  const result = await formDialog({
    title: t("ui.foundTitle"), template: "dialogs/found-bank", data, okLabel: "Fundar", okIcon: "fa-solid fa-building-columns",
    width: 560, onRender, classes: ["cb-found-dialog"]
  });
  if (!result) return null;
  const actor = game.actors.get(result.founder);
  try {
    const allies = characters.filter((c) => c.id !== result.founder)
      .map((c) => ({ actorId: c.id, amount: num(result[`ally-${c.id}`]) }))
      .filter((c) => c.amount > 0);
    const allyTotal = allies.reduce((s, a) => s + a.amount, 0);
    const contributors = allies.length ? [{ actorId: actor?.id, amount: cost - allyTotal }, ...allies].filter((c) => c.amount > 0) : undefined;
    const out = await storage.createBankFor(actor, {
      name: String(result.name ?? "").trim() || `Banco de ${actor?.name ?? ""}`,
      settlement: String(result.settlement ?? "").trim(),
      authorized: result.authorized === true,
      contributors
    });
    await postBankCard({
      title: out.bank.name,
      lines: [...out.events, ...out.debits.map((d) => `Ficha de ${d.actorName}: −${d.amount} po.`)]
    });
    ui.notifications.info(t("ui.founded", { name: out.bank.name }));
    openBank(out.bank.id);
    return out.bank;
  } catch (err) {
    showError(err);
    return null;
  }
}
