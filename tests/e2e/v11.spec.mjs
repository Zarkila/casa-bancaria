import { test, expect } from "./fixtures.mjs";
import { joinAsUser, MODULE_ID } from "./foundry-harness.mjs";

const PLAYER = "CBV11 Jogadora";
const BANK = "Banco da validação 1.1";
const bankWindow = (page) => page.locator(".cb-bank-app");
const restWindow = (page) => page.locator(".cb-rest-window");
const dialog = (page) => page.locator("dialog.cb-dialog[open]").last();
const summaryAction = (page, action) => bankWindow(page).locator(`section[data-tab="resumo"] button[data-action="${action}"]`);
const businessRow = (page, id) => bankWindow(page).locator(`.cb-business-row[data-business-id="${id}"]`);

const bankData = (page, bankId) => page.evaluate(([moduleId, id]) =>
  game.modules.get(moduleId).api.storage.getBank(id), [MODULE_ID, bankId]);
const sheetGold = (page, actorId) => page.evaluate(([moduleId, id]) =>
  game.modules.get(moduleId).api.actors.actorGold(game.actors.get(id)), [MODULE_ID, actorId]);

async function dismissTours(page) {
  await page.evaluate(() => {
    foundry.nue.Tour.activeTour?.exit();
    for (const el of document.querySelectorAll(".tour-overlay, .tour-fadeout, aside.tour")) el.remove();
    canvas?.app?.ticker?.stop();
  });
}

async function confirm(page) {
  await dismissTours(page);
  await dialog(page).locator('button[data-action="ok"], button[data-action="yes"]').first().click();
}

async function tab(page, id) {
  await bankWindow(page).locator(`nav.tabs a[data-tab="${id}"]`).click();
  await expect(bankWindow(page).locator(`section.tab[data-tab="${id}"]`)).toHaveClass(/active/);
}

async function setupBank(gm) {
  return gm.evaluate(async ([moduleId, playerName, bankName]) => {
    await game.settings.set(moduleId, "banks", { schemaVersion: 2, banks: {} });
    await game.settings.set(moduleId, "custom", { extraordinary: [], businesses: [], clients: [] });
    await game.settings.set(moduleId, "restPlans", {});
    const player = game.users.getName(playerName)
      ?? await User.create({ name: playerName, role: CONST.USER_ROLES.PLAYER, password: "" });
    const actor = await Actor.create({
      name: "CBV11 Fundadora", type: "character",
      system: { currency: { gp: 50000 } },
      ownership: { default: 0, [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER }
    });
    const api = game.modules.get(moduleId).api;
    api.restRunner.setRestWindowEnabled(true);
    api.rest.registerRestHandler(api.restRunner.runBankRest);
    const { bank } = await api.storage.createBankFor(actor, { name: bankName, settlement: "Porto", authorized: true });
    return { actorId: actor.id, bankId: bank.id };
  }, [MODULE_ID, PLAYER, BANK]);
}

/** Prepara os intervalos entre marcos com o motor real. O último descanso de cada obra é pela interface. */
async function advancePreparation(gm, bankId, rests) {
  return gm.evaluate(async ([moduleId, id, count]) => {
    const api = game.modules.get(moduleId).api;
    const ctx = { ...api.dice.makeCtx(), roller: async () => ({ total: 6 }) };
    let bank = api.storage.getBank(id);
    for (let i = 0; i < count; i++) {
      const result = await api.rules.engine.runLongRest(bank, ctx);
      if (!result.done || result.pending.length) throw new Error("Surgiu uma decisão na preparação da validação.");
      bank = result.bank;
    }
    return api.storage.saveBank(bank);
  }, [MODULE_ID, bankId, rests]);
}

async function upgrade(page, gm, bankId, actorId, level, cost, readyAtRest) {
  const gold = await sheetGold(gm, actorId);
  const button = summaryAction(page, "upgradeLevel");
  await expect(button).toContainText(level === 2 ? "Casa Bancária (6.500 po)" : "Grande Banco (13.000 po)");
  await button.click();
  await dialog(page).locator('select[name="source"]').selectOption("ficha");
  await confirm(page);
  await expect.poll(async () => (await bankData(gm, bankId)).construction.find((item) => item.kind === "level")).toMatchObject({
    readyAtRest, cost
  });
  expect((await bankData(gm, bankId)).level).toBe(level - 1);
  await expect.poll(() => sheetGold(gm, actorId)).toBe(gold - cost);
}

async function beginRest(gm, player, requested) {
  await dismissTours(gm);
  await dismissTours(player);
  await summaryAction(requested ? player : gm, "advanceRest").click();
  if (requested) {
    const request = gm.locator("dialog.cb-rest-request-dialog[open]");
    await expect(request).toContainText(PLAYER);
    await request.locator('button[data-action="yes"]').click();
  }
  await expect(restWindow(gm)).toBeVisible();
  await expect(restWindow(player)).toBeVisible();
}

async function finishRest(gm, player, bankId, rest) {
  for (const page of [gm, player]) {
    await expect(restWindow(page).locator(".cb-rest-summary h3")).toContainText(`nº ${rest}`);
  }
  await expect(restWindow(player).locator('button[data-action="cbSend"]')).toHaveCount(0);
  await restWindow(gm).locator('button[data-action="cbCloseSummary"]').click();
  await expect(restWindow(gm)).toHaveCount(0);
  await expect(restWindow(player).locator(".cb-rest-status")).toContainText("O descanso terminou");
  await player.evaluate((id) => foundry.applications.instances.get(`cb-rest-${id}`)?.close({ force: true }), bankId);
  await expect(restWindow(player)).toHaveCount(0);
}

async function expectLevel(page, { level, rest, city, limit }) {
  await expect(bankWindow(page).locator(".cb-level")).toHaveText(level);
  await expect(bankWindow(page).locator(".cb-rest")).toHaveText(`nº ${rest}`);
  await expect(bankWindow(page).locator(".cb-city-deposits")).toContainText(city);
  await expect(bankWindow(page).locator(".cb-capacity-label")).toContainText(limit);
}

test.describe.configure({ timeout: 480_000 });
test.use({ actionTimeout: 30_000 });

test("[E2E V11] [R-NIV-09] [R-NIV-10] [R-NIV-11] campanha nos três níveis com Mestre e jogadora", async ({ gm, browser }) => {
  await dismissTours(gm);
  const { actorId, bankId } = await setupBank(gm);
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const player = await context.newPage();
  const playerErrors = [];
  player.on("console", (message) => { if (message.type() === "error") playerErrors.push(message.text()); });
  player.on("pageerror", (error) => playerErrors.push(`${error.message}\n${error.stack ?? ""}`));

  try {
    await advancePreparation(gm, bankId, 4);
    await gm.evaluate(([moduleId, id]) => { game.modules.get(moduleId).api.ui.openBank(id); }, [MODULE_ID, bankId]);
    await joinAsUser(player, PLAYER);
    await dismissTours(player);
    await player.evaluate(() => { ui.sidebar.expand(); ui.sidebar.changeTab("actors", "primary"); });
    await player.locator("#actors .cb-directory-button").click();
    await expect(bankWindow(player).locator(".cb-bank-header h2")).toHaveText(BANK);
    await expect(bankWindow(player).locator('nav.tabs a[data-tab="mestre"]')).toHaveCount(0);

    await gm.evaluate(() => {
      window.__cbV11Random = CONFIG.Dice.randomUniform;
      CONFIG.Dice.randomUniform = () => 0.00001; // Máximo do dado no Foundry de teste.
    });

    await test.step("nível 1 abre após cinco descansos e guarda ouro fora da capacidade", async () => {
      await beginRest(gm, player, false);
      await finishRest(gm, player, bankId, 5);
      for (const page of [gm, player]) await expectLevel(page, { level: "Casa de Câmbio", rest: 5, city: "2.000 po", limit: "3.000 po" });
      expect((await bankData(gm, bankId)).vault).toMatchObject({ size: "arca", material: "carvalho-reforcado" });
      expect(await sheetGold(gm, actorId)).toBe(46000);
      await expect(summaryAction(player, "creditLetter")).toHaveCount(0);
      await expect(summaryAction(player, "overdraft")).toHaveCount(0);
      await summaryAction(player, "transfer").click();
      await dialog(player).locator(`input[name="in-${actorId}"]`).fill("4000");
      await confirm(player);
      await expect(bankWindow(player).locator(".cb-founder-balance")).toHaveText("4.000 po");
      await expect(bankWindow(gm).locator(".cb-capacity-label")).toContainText("2.000 po de 3.000 po");
      expect(await sheetGold(gm, actorId)).toBe(42000);
    });

    await test.step("nível 2 recebe o armário, renda e carta de crédito", async () => {
      await upgrade(player, gm, bankId, actorId, 2, 6500, 12);
      await advancePreparation(gm, bankId, 6);
      await expect(bankWindow(player).locator(".cb-rest")).toHaveText("nº 11");
      await beginRest(gm, player, true);
      await restWindow(gm).locator('.cb-rest-roll.cb-waiting[data-kind="random-assault"] button[data-action="cbRoll"]').click();
      await finishRest(gm, player, bankId, 12);
      for (const page of [gm, player]) await expectLevel(page, { level: "Casa Bancária", rest: 12, city: "10.000 po", limit: "20.000 po" });
      expect((await bankData(gm, bankId)).vault).toMatchObject({ size: "armario", material: "carvalho-reforcado" });
      await expect(bankWindow(gm).locator(".cb-founder-balance")).toHaveText("4.500 po");
      await summaryAction(player, "creditLetter").click();
      await expect(dialog(player).locator('input[name="amount"]')).toHaveValue("1000");
      await confirm(player);
      await expect(bankWindow(player).locator(".cb-founder-balance")).toHaveText("3.500 po");
      await expect(summaryAction(player, "creditLetter")).toBeDisabled();
      await expect.poll(() => gm.evaluate((id) =>
        game.actors.get(id).items.contents.some((item) => item.name.startsWith("Carta de crédito — 1000 po")), actorId)).toBe(true);
      await expect(summaryAction(player, "overdraft")).toHaveCount(0);
    });

    await test.step("nível 3 recebe a câmara e quita parte do saque com dois negócios", async () => {
      await upgrade(gm, gm, bankId, actorId, 3, 13000, 22);
      await advancePreparation(gm, bankId, 9);
      await expect(bankWindow(player).locator(".cb-rest")).toHaveText("nº 21");
      await beginRest(gm, player, true);
      await finishRest(gm, player, bankId, 22);
      for (const page of [gm, player]) await expectLevel(page, { level: "Grande Banco", rest: 22, city: "40.000 po", limit: "sem limite" });
      expect((await bankData(gm, bankId)).vault).toMatchObject({ size: "camara", material: "carvalho-reforcado" });
      await expect(summaryAction(player, "creditLetter")).toBeEnabled();
      await expect(summaryAction(player, "upgradeLevel")).toHaveCount(0);

      await summaryAction(player, "toggleFounder").click();
      await expect(summaryAction(player, "toggleFounder")).toHaveAttribute("aria-pressed", "true");
      await tab(gm, "negocios");
      await tab(player, "negocios");
      await expect(bankWindow(player).locator('section[data-tab="negocios"] .cb-pill').first()).toContainText("Máximo simultâneo: 2");
      const active = ["penhores", "guarda-de-colheitas"];
      const third = "emprestimo-a-artesaos";
      for (const id of [...active, third]) {
        const offer = businessRow(gm, id).locator("input.cb-offer");
        await offer.click();
        await expect(offer).toBeChecked();
        await expect(businessRow(player, id).locator('button[data-action="startBusiness"]')).toBeEnabled();
      }
      for (const [index, id] of active.entries()) {
        await businessRow(player, id).locator('button[data-action="startBusiness"]').click();
        await confirm(player);
        await expect(bankWindow(player).locator(".cb-running")).toHaveCount(index + 1);
      }
      const blocked = businessRow(player, third).locator('button[data-action="startBusiness"]');
      await expect(blocked).toBeDisabled();
      await expect(blocked).toHaveAttribute("data-tooltip", /máximo de negócios/);
      await tab(player, "resumo");
      const balance = (await bankData(gm, bankId)).funds.founder;
      const beforeGold = await sheetGold(gm, actorId);
      await summaryAction(player, "overdraft").click();
      await expect(dialog(player).locator('input[name="amount"]')).toHaveValue(String(balance + 3000));
      await confirm(player);
      await expect.poll(() => bankData(gm, bankId)).toMatchObject({ overdraft: 3000, funds: { founder: 0 } });
      await expect.poll(() => sheetGold(gm, actorId)).toBe(beforeGold + balance + 3000);

      await beginRest(gm, player, true);
      const rolls = restWindow(player).locator('.cb-rest-roll.cb-waiting[data-check-type="business"] button[data-action="cbRoll"]');
      for (const [index] of active.entries()) {
        const decision = restWindow(player).locator('.cb-rest-decision.cb-waiting[data-kind="business-roller"]');
        await decision.getByText(index === 0 ? /Gerente \(/ : /Fundador \(/).click();
        await decision.locator('button[data-action="cbDecide"]').click();
        await expect(rolls).toBeEnabled();
        await rolls.click();
        await expect(restWindow(gm).locator('.cb-rest-roll.cb-done[data-check-type="business"]')).toHaveCount(index + 1);
      }
      await expect(restWindow(player).locator(".cb-rest-business-diff")).toContainText("Penhores");
      await expect(restWindow(player).locator(".cb-rest-business-diff")).toContainText("Guarda de colheitas");
      await finishRest(gm, player, bankId, 23);
      expect(await bankData(gm, bankId)).toMatchObject({ businesses: [], overdraft: 2570, funds: { founder: 700 } });
      await expect(summaryAction(player, "overdraft")).toBeDisabled();
    });

    expect(gm.moduleErrors()).toEqual([]);
    expect(playerErrors.filter((error) => /casa-bancaria|cb-/i.test(error))).toEqual([]);
  } finally {
    await gm.evaluate(() => {
      if (window.__cbV11Random) CONFIG.Dice.randomUniform = window.__cbV11Random;
      delete window.__cbV11Random;
      canvas?.app?.ticker?.start();
    }).catch(() => {});
    await context.close();
  }
});
