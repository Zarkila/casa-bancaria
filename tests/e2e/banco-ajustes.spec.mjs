import { test, expect } from "./fixtures.mjs";
import { joinAsUser } from "./foundry-harness.mjs";

const PLAYER = "Teste de ajuste do banco";
const dialog = (page) => page.locator("dialog.cb-dialog[open]").last();

async function dismissTour(page) {
  await page.evaluate(() => {
    foundry.nue.Tour.activeTour?.exit();
    for (const overlay of document.querySelectorAll(".tour-overlay, .tour-fadeout, aside.tour")) overlay.remove();
    canvas?.app?.ticker?.stop();
  });
}

test("dono nomeia funcionário, Mestre altera teto e histórico mostra as moedas de todo o banco", async ({ gm, browser }) => {
  test.setTimeout(180_000);
  await dismissTour(gm);
  const { bankId, managerId } = await gm.evaluate(async (name) => {
    const player = game.users.getName(name) ?? await User.create({ name, role: CONST.USER_ROLES.PLAYER, password: "" });
    const actor = await Actor.create({
      name, type: "character", system: { currency: { gp: 6000 } },
      ownership: { default: 0, [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER }
    });
    const api = game.modules.get("casa-bancaria").api;
    const ctx = api.dice.makeCtx();
    let { bank } = await api.storage.createBankFor(actor, { name, settlement: "Porto", authorized: true });
    for (let i = 0; i < 5; i++) bank = (await api.rules.engine.runLongRest(bank, ctx)).bank;
    bank = api.rules.funds.depositToVault(bank, 1000, {}, ctx).bank;
    bank = (await api.rules.clients.acceptClient(bank, "caixa-dos-pescadores", ctx)).bank;
    await api.storage.saveBank(bank);
    return { bankId: bank.id, managerId: bank.staff.find((member) => member.role === "gerente").id };
  }, PLAYER);
  await gm.evaluate((id) => game.modules.get("casa-bancaria").api.ui.openBank(id, { tab: "mestre" }), bankId);

  const session = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  try {
    const player = await session.newPage();
    await joinAsUser(player, PLAYER);
    await dismissTour(player);
    await expect.poll(() => player.evaluate((id) =>
      game.modules.get("casa-bancaria").api.remote.ownedBanks().some((bank) => bank.id === id), bankId)).toBe(true);
    await player.evaluate((id) => game.modules.get("casa-bancaria").api.ui.openBank(id, { tab: "equipe" }), bankId);
    const playerBank = player.locator(".cb-bank-app");
    await expect(playerBank).toBeVisible();
    await expect(playerBank.locator('[data-action="editDepositIncomeCap"]')).toHaveCount(0);
    const manager = playerBank.locator(`tr[data-staff-id="${managerId}"]`);
    await manager.getByRole("button", { name: "Editar nome" }).click();
    await dialog(player).locator('input[name="name"]').fill("Amália");
    await dialog(player).locator('button[data-action="ok"]').click();
    await expect(manager).toContainText("Amália");

    const gmBank = gm.locator(".cb-bank-app");
    await expect(gmBank).toBeVisible();
    await dismissTour(gm);
    await gmBank.getByRole("button", { name: "Alterar teto" }).click();
    await dialog(gm).locator('input[name="cap"]').fill("9.5");
    await dialog(gm).locator('button[data-action="ok"]').click();
    await expect(gmBank.locator('section[data-tab="mestre"]')).toContainText("9,5%");
    await expect(playerBank.locator(".cb-rate-card")).toContainText("Teto: 9,5%");

    await gmBank.locator('nav.tabs a[data-tab="resumo"]').click();
    await gmBank.locator('button[data-action="narratedAssault"]').click();
    await dialog(gm).locator('input[name="amount"]').fill("340");
    await dialog(gm).locator('button[data-action="ok"]').click();
    await gmBank.locator('nav.tabs a[data-tab="historico"]').click();
    const theft = gmBank.locator('.cb-ledger-row[data-type="assalto"]');
    await expect(theft).toContainText("−340 po");
    await expect(theft).toContainText("fundador 100 po");
    await expect(theft).toContainText("depósitos da cidade 200 po");
    await expect(theft).toContainText("Caixa dos pescadores 40 po");
    expect(gm.moduleErrors()).toEqual([]);
  } finally {
    await session.close();
    await gm.evaluate(() => canvas?.app?.ticker?.start());
  }
});
