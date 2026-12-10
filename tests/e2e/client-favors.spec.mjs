import { test, expect } from "./fixtures.mjs";
import { joinAsUser } from "./foundry-harness.mjs";

const PLAYER = "Dono do Banco dos Favores";

async function pauseCanvas(page) {
  await page.evaluate(() => {
    foundry.nue.Tour.activeTour?.exit();
    canvas?.app?.ticker?.stop();
  });
}

test("[E2E R-CLI-26 R-CLI-28] jogador prepara os favores e eles entram no próximo teste de negócio", async ({ gm, browser }) => {
  test.setTimeout(180_000);
  const bankId = await gm.evaluate(async (playerName) => {
    const player = game.users.getName(playerName) ?? await User.create({ name: playerName, role: CONST.USER_ROLES.PLAYER });
    const actor = await Actor.create({ name: playerName, type: "character", ownership: { [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } });
    const api = game.modules.get("casa-bancaria").api;
    const rules = api.rules;
    const ctx = api.dice.makeCtx();
    let bank = rules.state.blankBank();
    Object.assign(bank, { id: "teste-favores", name: "Banco dos Favores", founderActorId: actor.id, authorized: true, level: 2 });
    bank.clock = { rest: 8, openedAtRest: 0 };
    bank.vault.size = "armario";
    bank.funds.founder = 1500;
    for (const [role, count] of Object.entries(ctx.catalog.levels[2].requiredStaff)) {
      for (let i = 1; i <= count; i++) {
        bank.staff.push({ id: `${role}-${i}`, role, tier: "comum", name: role, status: "ativo", count: 1 });
      }
    }
    bank = (await rules.clients.acceptClient(bank, "caixa-dos-pescadores", ctx)).bank;
    bank = (await rules.clients.acceptClient(bank, "tesouro-da-guilda", ctx)).bank;
    bank = rules.business.setOffer(bank, "reforma-de-uma-taverna", true, ctx).bank;
    bank = (await rules.business.startBusiness(bank, { businessId: "reforma-de-uma-taverna" }, ctx)).bank;
    await api.storage.saveBank(bank);
    api.restRunner.setRestWindowEnabled(true);
    api.rest.registerRestHandler(api.restRunner.runBankRest);
    return bank.id;
  }, PLAYER);
  const player = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await pauseCanvas(gm);
  try {
    await joinAsUser(player, PLAYER);
    await pauseCanvas(player);
    await player.evaluate((id) => game.modules.get("casa-bancaria").api.ui.openBank(id, { tab: "clientes" }), bankId);
    const clients = player.locator('.cb-bank-app section[data-tab="clientes"]');
    await expect(clients).toHaveClass(/active/);
    const dock = clients.locator('button[data-perk="dock-favor"]');
    await dock.click();
    await player.locator('dialog.cb-dialog[open] button[data-action="ok"]').click();
    await expect(clients).toContainText("Favor preparado para Reforma de uma taverna.");
    const guild = clients.locator('button[data-perk="guild-advantage"]');
    await guild.click();
    await expect(guild).toBeDisabled();

    await gm.evaluate((id) => game.modules.get("casa-bancaria").api.ui.openBank(id), bankId);
    await gm.locator('.cb-bank-app button[data-action="advanceRest"]').click();
    const rest = gm.locator(".cb-rest-window");
    const roll = rest.locator('.cb-rest-roll[data-check-type="business"]');
    await expect(roll).toHaveClass(/cb-waiting/);
    await expect(roll.locator(".cb-rest-parts")).toContainText("Favor da doca");
    await expect(roll.locator(".cb-rest-mode-note")).toContainText("Vantagem");
    const mirror = player.locator('.cb-rest-window .cb-rest-roll[data-check-type="business"]');
    await expect(mirror.locator(".cb-rest-parts")).toContainText("Favor da doca");
    await mirror.locator('input[name="extra"]').fill("1");
    await mirror.locator('button[data-action="cbRoll"]').click();
    await expect(roll.locator(".cb-rest-proposal")).toContainText(PLAYER);
    await expect(roll.locator(".cb-rest-result")).toHaveCount(0);
    await gm.evaluate(() => {
      // Os d20 resultam em 2 e 11: a guilda fica com 11. Gerente +4, doca +2 e bônus adicional +1 somam 18.
      window.__favorOriginalRandom = CONFIG.Dice.randomUniform;
      const rolls = [2, 11];
      CONFIG.Dice.randomUniform = () => 1 - ((rolls.shift() ?? 11) - 0.5) / 20;
    });
    await roll.locator('button[data-action="cbRoll"]').click();
    await expect(roll.locator(".cb-rest-die")).toHaveCount(2);
    await expect(roll.locator(".cb-rest-total")).toHaveText("18");
    await expect(rest.locator(".cb-rest-summary")).toBeVisible();
    await rest.locator('button[data-action="cbCloseSummary"]').click();
    const perks = await gm.evaluate((id) => {
      const api = game.modules.get("casa-bancaria").api;
      const bank = api.storage.getBank(id);
      return api.rules.clients.clientPerks(bank, api.dice.makeCtx(), { businessId: bank.businesses[0].id });
    }, bankId);
    for (const perk of perks) expect(perk).toMatchObject({ queued: false, available: false });
  } finally {
    await player.close();
    await gm.evaluate(() => {
      if (window.__favorOriginalRandom) CONFIG.Dice.randomUniform = window.__favorOriginalRandom;
      delete window.__favorOriginalRandom;
      canvas?.app?.ticker?.start();
    });
  }
});
