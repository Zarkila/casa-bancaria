// U1 (interface v1.1): migração com cópia de segurança (D-305), troca de cofre com o crédito do carvalho incluso,
// aba Casos (investigar pela interface, segredo do Mestre), B4 (ajuste manual de cada depósito com histórico) e
// B5 (bônus do Mestre: criar, desligar, remover; selo no Resumo e parte "manual" na Segurança).
import fs from "node:fs";
import path from "node:path";
import { test, expect } from "./fixtures.mjs";
import { PROJECT_ROOT, joinAsGM } from "./foundry-harness.mjs";

const PREFIX = "CBU1 ";
const FIXTURE = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, "tests/unit/fixtures/bank-v1.json"), "utf8"));
const dialog = (page) => page.locator("dialog.cb-dialog[open]").last();
const bankWindow = (page) => page.locator(".cb-bank-app").first();

async function closeTours(page) {
  await page.evaluate(() => {
    foundry.nue.Tour.activeTour?.exit();
    for (const el of document.querySelectorAll(".tour-overlay, .tour-fadeout, aside.tour")) el.remove();
  });
}

async function confirm(page) {
  await closeTours(page);
  await dialog(page).locator('button[data-action="ok"], button[data-action="yes"]').first().click();
}

async function tab(page, id) {
  await closeTours(page);
  await bankWindow(page).locator(`nav.tabs a[data-tab="${id}"]`).click();
  await expect(bankWindow(page).locator(`section.tab[data-tab="${id}"]`)).toHaveClass(/active/);
}

const bankData = (page, id) => page.evaluate((id) => game.modules.get("casa-bancaria").api.storage.getBank(id), id);

/** Próximos dados do Foundry: cada valor é [resultado, faces]; depois, dados no meio. */
async function setDice(page, values) {
  await page.evaluate((values) => {
    window.__cbU1Orig ??= CONFIG.Dice.randomUniform;
    const queue = [...values];
    CONFIG.Dice.randomUniform = () => {
      const next = queue.shift();
      if (!next) return 0.5;
      const [v, faces] = next;
      return 1 - (v - 0.5) / faces;
    };
  }, values);
}

async function restoreDice(page) {
  await page.evaluate(() => {
    if (window.__cbU1Orig) CONFIG.Dice.randomUniform = window.__cbU1Orig;
    delete window.__cbU1Orig;
  });
}

/**
 * Banco v1.0 REAL (fixture) migrado para a v2, com uma ficha de fundador criada agora. Abre a janela do banco.
 * @returns {Promise<{bankId:string, actorId:string}>}
 */
async function seedFixture(gm, { founderGold = null } = {}) {
  return gm.evaluate(async ([fixture, prefix, founderGold]) => {
    const api = game.modules.get("casa-bancaria").api;
    const actor = await Actor.create({ name: `${prefix}Tobias`, type: "character", system: { currency: { gp: 0 }, abilities: { int: { value: 14 } } } });
    const bank = api.rules.state.migrateBank(fixture, api.dice.makeCtx());
    bank.founderActorId = actor.id;
    bank.founderName = actor.name;
    if (founderGold !== null) bank.funds.founder = founderGold;
    await api.storage.saveBank(bank);
    await api.ui.openBank(bank.id);
    return { bankId: bank.id, actorId: actor.id };
  }, [FIXTURE, PREFIX, founderGold]);
}

test.describe.configure({ timeout: 360_000 });

test.beforeEach(async ({ gm }) => {
  await gm.evaluate(async (prefix) => {
    for (const app of [...foundry.applications.instances.values()]) {
      if (app.id?.startsWith("cb-")) await app.close({ force: true });
    }
    await game.settings.set("casa-bancaria", "banks", { schemaVersion: 2, banks: {} });
    await game.settings.set("casa-bancaria", "custom", { extraordinary: [], businesses: [], clients: [] });
    await game.settings.set("casa-bancaria", "restPlans", {});
    const ids = game.actors.filter((a) => a.name.startsWith(prefix)).map((a) => a.id);
    if (ids.length) await Actor.deleteDocuments(ids);
    const welcome = game.tours.get("core.welcome");
    const t0 = Date.now();
    while (welcome?.status === foundry.nue.Tour.STATUS.UNSTARTED && Date.now() - t0 < 6000) {
      await new Promise((r) => setTimeout(r, 100));
    }
    foundry.nue.Tour.activeTour?.exit();
  }, PREFIX);
});

test.afterEach(async ({ gm }) => {
  await restoreDice(gm);
});

test("[E2E U1] migração v1 → v2 com cópia de segurança ao carregar o mundo (D-305)", async ({ gm }) => {
  await gm.evaluate(async (fixture) => {
    await game.settings.set("casa-bancaria", "banksBackup", {});
    await game.settings.set("casa-bancaria", "banks", { schemaVersion: 1, banks: { [fixture.id]: fixture } });
  }, FIXTURE);
  await gm.reload();
  await gm.waitForFunction(() => window.game?.ready === true && !!game.modules.get("casa-bancaria")?.api, null, { timeout: 90_000 });

  // A setting gravada passa ao formato 2; a cópia guarda o banco v1 como estava. (Logo depois de carregar o
  // mundo o servidor de teste demora alguns segundos por gravação: cópia + bancos.)
  await expect.poll(() => gm.evaluate(() => game.settings.get("casa-bancaria", "banks").banks["casa-ferro"]?.schemaVersion), { timeout: 60_000 }).toBe(2);
  const { stored, backup } = await gm.evaluate(() => ({
    stored: game.settings.get("casa-bancaria", "banks").banks["casa-ferro"],
    backup: game.settings.get("casa-bancaria", "banksBackup")
  }));
  expect(backup.fromVersion).toBe(1);
  expect(backup.toVersion).toBe(2);
  expect(typeof backup.at).toBe("string");
  expect(backup.banks["casa-ferro"]).toEqual(FIXTURE);
  expect(stored.cases).toEqual([]);
  expect(stored.manualBonuses).toEqual([]);
  expect(stored.vault.credit).toEqual({ size: "armario", value: 200 });
  await expect(gm.locator("#notifications")).toContainText("atualizado(s) para a versão 1.1");

  // Um segundo banco v1 (mesma versão de origem) não sobrescreve a cópia já feita, mas entra nela antes de migrar.
  const at = backup.at;
  const other = await gm.evaluate(async (fixture) => {
    const api = game.modules.get("casa-bancaria").api;
    const store = foundry.utils.deepClone(game.settings.get("casa-bancaria", "banks"));
    store.banks["outro"] = { ...fixture, id: "outro", name: "Outro", founderActorId: "outro-ator" };
    await game.settings.set("casa-bancaria", "banks", store);
    const r = await api.storage.migrateStoredBanks({ at: "depois" });
    return { r, backup: game.settings.get("casa-bancaria", "banksBackup") };
  }, FIXTURE);
  expect(other.r.migrated.map((b) => b.id)).toEqual(["outro"]);
  expect(other.r.backup).toBe(true);
  expect(other.backup.at).toBe(at);
  expect(other.backup.banks["casa-ferro"]).toEqual(FIXTURE);
  expect(other.backup.banks["outro"]).toEqual({ ...FIXTURE, id: "outro", name: "Outro", founderActorId: "outro-ator" });
  // Rodar de novo sem banco antigo: nada a fazer, a cópia fica como está.
  const again = await gm.evaluate(() => game.modules.get("casa-bancaria").api.storage.migrateStoredBanks({ at: "de novo" }));
  expect(again).toEqual({ migrated: [], failed: [], backup: false });
  expect(gm.moduleErrors()).toEqual([]);
});

test("[E2E U1] migração: jogador que entra antes do Mestre não grava nada; banco que falha fica intacto (D-397)", async ({ gm, browser }) => {
  const broken = { ...FIXTURE, id: "quebrado", name: "Quebrado", founderActorId: "ator-quebrado", staff: "x" };
  const userId = await gm.evaluate(async ([fixture, broken]) => {
    let user = game.users.getName("CBU1 Jogador");
    if (!user) user = await User.create({ name: "CBU1 Jogador", role: CONST.USER_ROLES.PLAYER });
    await game.settings.set("casa-bancaria", "banksBackup", {});
    await game.settings.set("casa-bancaria", "banks", { schemaVersion: 1, banks: { [fixture.id]: fixture, [broken.id]: broken } });
    return user.id;
  }, [FIXTURE, broken]);
  // O Mestre sai do mundo; o jogador entra primeiro.
  await gm.goto("about:blank");
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const player = await context.newPage();
  const playerErrors = [];
  player.on("pageerror", (e) => playerErrors.push(e.message));
  player.on("console", (m) => { if (m.type() === "error") playerErrors.push(m.text()); });
  try {
    await player.goto("/join");
    await player.waitForSelector(`select[name=userId] option[value="${userId}"]`, { state: "attached" });
    await player.selectOption("select[name=userId]", userId);
    await player.click("button[name=join]");
    await player.waitForFunction(() => window.game?.ready === true && !!game.modules.get("casa-bancaria")?.api, null, { timeout: 90_000 });
    await player.waitForTimeout(2000);
    const seen = await player.evaluate(async () => {
      const api = game.modules.get("casa-bancaria").api;
      const banks = api.storage.getBanks();
      let refused = null;
      try {
        await api.storage.migrateStoredBanks({ at: "jogador" });
      } catch (err) {
        refused = err.code ?? err.message;
      }
      return {
        ids: Object.keys(banks), version: banks["casa-ferro"]?.schemaVersion, refused,
        stored: game.settings.get("casa-bancaria", "banks"), backup: game.settings.get("casa-bancaria", "banksBackup")
      };
    });
    // Lê uma cópia migrada na memória (o banco quebrado só é pulado), mas não grava nada.
    expect(seen.ids).toEqual(["casa-ferro"]);
    expect(seen.version).toBe(2);
    expect(seen.refused).toBe("GM_ONLY");
    expect(seen.stored.banks["casa-ferro"]).toEqual(FIXTURE);
    expect(seen.backup).toEqual({});
    expect(playerErrors.filter((e) => /casa-bancaria|cb-/i.test(e) && !/não pôde ser lido/.test(e))).toEqual([]);
  } finally {
    await context.close();
  }

  // O Mestre volta: cópia de TODOS os bancos, migra o que dá, o quebrado fica como estava, aviso em português.
  await joinAsGM(gm);
  await gm.waitForFunction(() => !!game.modules.get("casa-bancaria")?.api, null, { timeout: 90_000 });
  await expect.poll(() => gm.evaluate(() => game.settings.get("casa-bancaria", "banks").banks["casa-ferro"]?.schemaVersion), { timeout: 60_000 }).toBe(2);
  const after = await gm.evaluate(() => ({
    stored: game.settings.get("casa-bancaria", "banks"), backup: game.settings.get("casa-bancaria", "banksBackup")
  }));
  expect(after.stored.banks["quebrado"]).toEqual(broken);
  expect(after.backup.banks["casa-ferro"]).toEqual(FIXTURE);
  expect(after.backup.banks["quebrado"]).toEqual(broken);
  await expect(gm.locator("#notifications")).toContainText("não foi possível atualizar estes bancos");
  await expect(gm.locator("#notifications")).toContainText("Quebrado");
  await gm.evaluate(async () => {
    await game.settings.set("casa-bancaria", "banks", { schemaVersion: 2, banks: {} });
    await game.users.getName("CBU1 Jogador")?.delete();
  });
  expect(gm.moduleErrors().filter((e) => !/não pôde ser (lido|migrado)/.test(e))).toEqual([]);
});

test("[E2E U1] cofre: lembrete do crédito, troca com vaultQuote e “Aceitar o carvalho do nível”", async ({ gm }) => {
  const { bankId } = await seedFixture(gm, { founderGold: 2000 });
  // Resumo: lembrete fixo do crédito e capacidade só dos depósitos, com o ouro do fundador fora do limite.
  await expect(bankWindow(gm).locator("section[data-tab=resumo] .cb-credit-reminder")).toContainText("200 po");
  await expect(bankWindow(gm).locator(".cb-capacity")).toContainText("Depósitos no cofre (cidade + clientes)");
  await expect(bankWindow(gm).locator(".cb-outside-limit")).toContainText("fora do limite");

  await tab(gm, "cofre");
  await expect(bankWindow(gm).locator("section[data-tab=cofre] .cb-credit-reminder")).toContainText("Armário");
  await closeTours(gm);
  await bankWindow(gm).locator('button[data-action="changeVault"]').click();
  let d = dialog(gm);
  const row = d.locator('tr[data-vault="ferro|armario"]');
  // Ampliar o ferro: diferença entre os tamanhos (1.400 − 600) menos o crédito (200) = 600 po, mantém encantamentos.
  await expect(row.locator(".cb-vault-cost")).toContainText("600 po");
  await expect(row.locator(".cb-vault-cost")).toContainText("crédito 200 po");
  await expect(row).toContainText("ampliar");
  await expect(d.locator('button[data-action="acceptIncluded"]')).toBeVisible();
  await row.locator("input[type=radio]").check();
  await d.locator("select[name=source]").selectOption("cofre");
  await confirm(gm);
  await expect.poll(async () => (await bankData(gm, bankId)).funds.founder).toBe(1400);
  let bank = await bankData(gm, bankId);
  expect(bank.vault.credit).toBeNull();
  expect(bank.construction.some((w) => w.kind === "vault")).toBe(true);

  // Outro banco igual: aceitar o carvalho do nível (grátis, na hora; troca de material).
  await gm.evaluate(async (id) => {
    const api = game.modules.get("casa-bancaria").api;
    await api.storage.deleteBank(id);
  }, bankId);
  const second = await seedFixture(gm, { founderGold: 50 });
  await tab(gm, "cofre");
  await closeTours(gm);
  await bankWindow(gm).locator('button[data-action="changeVault"]').click();
  d = dialog(gm);
  await d.locator('button[data-action="acceptIncluded"]').click();
  await expect(dialog(gm)).toContainText("encantamentos do cofre atual se perdem");
  await confirm(gm);
  await expect.poll(async () => (await bankData(gm, second.bankId)).vault.material).toBe("carvalho-reforcado");
  bank = await bankData(gm, second.bankId);
  expect(bank.vault.size).toBe("armario");
  expect(bank.vault.credit).toBeNull();
  expect(bank.funds.founder).toBe(50);
  await expect(bankWindow(gm).locator("section[data-tab=cofre] .cb-credit-reminder")).toHaveCount(0);
  expect(gm.moduleErrors()).toEqual([]);
});

test("[E2E U1] aba Casos: caso aberto pela API, investigar pela interface, segredo e bônus manual no cartão", async ({ gm }) => {
  const { bankId } = await seedFixture(gm);
  // Caso de Fraude média com 2 suspeitos (escriba e guarda); d6 secreto = 4 (há culpado); o Mestre escolhe o escriba.
  await gm.evaluate(async (id) => {
    const api = game.modules.get("casa-bancaria").api;
    let bank = api.storage.getBank(id);
    const ctx = api.dice.makeCtx();
    ctx.roller = async () => ({ total: 4 });
    const candidates = bank.staff.filter((s) => s.status === "ativo")
      .map((s) => ({ staffId: s.id, name: s.name, role: s.role, extraordinaryId: s.extraordinaryId ?? null }));
    const context = {
      complication: { type: "fraude", base: "media", severity: "media" }, businessId: null, businessIds: [], loss: 100,
      lossPending: false, count: 2, wanted: 2, mustInclude: null, candidates, source: "teste"
    };
    const opened = await api.rules.cases.openCase(bank, { context, suspects: ["escriba", "guarda"] }, ctx);
    const answer = {};
    for (const g of opened.pending[0].context.groups) if (g.key === "culprit") answer.culprit = "escriba";
    bank = api.rules.cases.setupCase(opened.bank, opened.caseId, answer, ctx).bank;
    // B5: um bônus manual de investigação ligado (aparece no cartão de chat da rolagem).
    bank = api.rules.manual.addManualBonus(bank, { name: "Informante", target: "investigation", value: 1 }).bank;
    await api.storage.saveBank(bank);
  }, bankId);

  await tab(gm, "casos");
  const kase = bankWindow(gm).locator(".cb-case").first();
  await expect(kase.locator(".cb-case-name")).toContainText("Caso 1");
  await expect(kase.locator(".cb-secret-box")).toContainText("Só você vê");
  await expect(kase.locator(".cb-case-secret")).toContainText("Culpado: Escriba");
  await expect(kase.locator(".cb-suspect-row")).toHaveCount(2);
  await expect(kase).toContainText("Próximo eco");
  // Equipe: a marca "suspeito" vem do caso.
  await tab(gm, "equipe");
  await expect(bankWindow(gm).locator('.cb-staff-row[data-staff-id="escriba"] .cb-badge-warn')).toHaveText("suspeito");
  await tab(gm, "casos");

  // Investigar: d20 = 20 → sucesso; com 2 suspeitos o Mestre revela o inocente (pendência secreta, sugerida).
  await setDice(gm, [[20, 20]]);
  await closeTours(gm);
  await kase.locator('button[data-action="investigateCase"]').click();
  const d = dialog(gm);
  await expect(d.locator("select[name=skill] option")).toHaveCount(2);
  await expect(d).toContainText("Informante");
  await confirm(gm);
  const decision = gm.locator("dialog.cb-decision-dialog[open]").last();
  await expect(decision.locator(".cb-secret-badge")).toContainText("só você vê");
  await expect(decision.locator("input[type=radio]:checked")).toHaveCount(1);
  await expect(decision.locator(".cb-suggested")).toContainText("Guarda");
  await decision.locator('button[data-action="ok"]').click();
  await expect.poll(async () => (await bankData(gm, bankId)).cases[0].tests.length).toBe(1);
  const bank = await bankData(gm, bankId);
  const k = bank.cases[0];
  expect(k.tests[0].success).toBe(true);
  expect(k.suspects.find((s) => s.staffId === "guarda").status).toBe("cleared");
  expect(k.status).toBe("open");
  await expect(kase.locator(".cb-suspect-row")).toHaveCount(1);
  await expect(kase.locator(".cb-cleared")).toContainText("inocentado pela investigação");
  // Um teste do fundador por descanso longo: o botão Investigar fica desligado.
  await expect(kase.locator('button[data-action="investigateCase"]')).toBeDisabled();
  // O cartão de chat da rolagem mostra o bônus manual.
  await expect.poll(() => gm.evaluate(() => game.messages.contents.map((m) => m.content).join("\n")))
    .toContain("Bônus manuais do Mestre aplicados: Informante");

  // O próximo sucesso revela o culpado. A prisão só acontece depois da escolha explícita.
  await expect(kase.locator('button[data-action="arrestSuspect"]')).toHaveCount(0);
  await gm.evaluate(async (id) => {
    const { storage } = game.modules.get("casa-bancaria").api;
    const bank = storage.getBank(id);
    bank.clock.rest++;
    await storage.saveBank(bank);
  }, bankId);
  await setDice(gm, [[20, 20]]);
  await kase.locator('button[data-action="investigateCase"]').click();
  await confirm(gm);
  await expect.poll(async () => (await bankData(gm, bankId)).cases[0].revealedCulpritId).toBe("escriba");
  const before = (await bankData(gm, bankId)).funds.founder;
  await closeTours(gm);
  await kase.locator('button[data-action="arrestSuspect"]').click();
  await confirm(gm);
  await expect.poll(async () => (await bankData(gm, bankId)).cases[0].status).toBe("closed");
  const after = await bankData(gm, bankId);
  expect(after.cases[0].outcome).toBe("caught");
  expect(after.funds.founder).toBe(before + 50);
  await expect(bankWindow(gm).locator(".cb-case-closed")).toContainText("Culpado preso");
  expect(gm.moduleErrors()).toEqual([]);
});

test("[E2E U1] B4: somar e subtrair na cidade, num cliente e numa gema, com histórico e aviso de capacidade", async ({ gm }) => {
  const { bankId } = await seedFixture(gm);
  await tab(gm, "mestre");
  const card = bankWindow(gm).locator(".cb-adjust-card");
  const rowOf = (key) => card.locator(`tr.cb-adjust-row[data-key="${key}"]`);
  await expect(rowOf("city").locator(".cb-adjust-value")).toContainText("3.000 po");

  const adjust = async (key, value, sign) => {
    await closeTours(gm);
    await rowOf(key).locator("input.cb-adjust-input").fill(String(value));
    await rowOf(key).locator(sign > 0 ? "button.cb-adjust-plus" : "button.cb-adjust-minus").click();
  };
  await card.locator("input.cb-adjust-note").fill("correção");
  await adjust("city", 500, -1);
  await expect(rowOf("city").locator(".cb-adjust-value")).toContainText("2.500 po");
  await adjust("client-reliquia-sob-custodia", 200, 1);
  await expect(rowOf("client-reliquia-sob-custodia").locator(".cb-adjust-value")).toContainText("200 po");
  await adjust("item-rubi", 100, -1);
  await expect(rowOf("item-rubi").locator(".cb-adjust-value")).toContainText("400 po");
  // Passar da capacidade é permitido, com aviso.
  await adjust("city", 1000, 1);
  await expect(rowOf("city").locator(".cb-adjust-value")).toContainText("3.500 po");
  await expect(gm.locator("#notifications")).toContainText("passam da capacidade");

  const bank = await bankData(gm, bankId);
  expect(bank.deposits.city).toBe(3500);
  expect(bank.clients[0].amount).toBe(200);
  expect(bank.funds.items[0].value).toBe(400);
  const history = bank.ledger.filter((l) => l.type === "ajuste-manual");
  expect(history.map((h) => h.amount)).toEqual([-500, 200, -100, 1000]);
  expect(history.every((h) => h.by === "Gamemaster" && typeof h.at === "string" && h.at.length > 0)).toBe(true);
  expect(history[0].note).toBe("correção");
  const rows = card.locator(".cb-adjust-history tbody tr");
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText("+1.000 po");
  await expect(rows.first()).toContainText("Gamemaster");
  // Subtrair além do que há: recusado, nada muda.
  await adjust("item-rubi", 9999, -1);
  await expect(gm.locator("#notifications")).toContainText("negativo");
  expect((await bankData(gm, bankId)).funds.items[0].value).toBe(400);
  expect(gm.moduleErrors()).toEqual([]);
});

test("[E2E U1] B5: criar, desligar, ligar e remover bônus do Mestre; selo no Resumo e parte manual na Segurança", async ({ gm }) => {
  const { bankId } = await seedFixture(gm);
  await tab(gm, "mestre");
  await closeTours(gm);
  await bankWindow(gm).locator('button[data-action="addManualBonus"]').click();
  const d = dialog(gm);
  await d.locator("input[name=name]").fill("Bênção do templo");
  await d.locator("select[name=target]").selectOption("security");
  await d.locator("input[name=value]").fill("2");
  await d.locator("select[name=mode]").selectOption("advantage");
  await confirm(gm);
  await expect.poll(async () => (await bankData(gm, bankId)).manualBonuses.length).toBe(1);
  const row = bankWindow(gm).locator(".cb-bonus-row").first();
  await expect(row).toContainText("Bênção do templo");
  await expect(row).toContainText("+2");
  await expect(row).toContainText("Vantagem");

  await tab(gm, "resumo");
  await expect(bankWindow(gm).locator(".cb-manual-badge")).toHaveText("⚑ 1 bônus manual ativo");
  const part = bankWindow(gm).locator(".cb-parts li.cb-part-manual");
  await expect(part).toContainText("Bênção do templo");
  await expect(part).toContainText("+2");
  await expect(bankWindow(gm).locator(".cb-manual-note")).toContainText("vantagem");
  const security = async () => (await gm.evaluate((id) => {
    const api = game.modules.get("casa-bancaria").api;
    return api.rules.security.computeSecurity(api.storage.getBank(id), api.dice.makeCtx());
  }, bankId));
  const on = await security();
  expect(on.parts.some((p) => p.manual && p.value === 2)).toBe(true);

  // Desligar: some do Resumo e da Segurança, mas continua guardado.
  await tab(gm, "mestre");
  await closeTours(gm);
  await bankWindow(gm).locator('.cb-bonus-row button[data-action="toggleManualBonus"]').click();
  await expect.poll(async () => (await bankData(gm, bankId)).manualBonuses[0].active).toBe(false);
  await expect(bankWindow(gm).locator(".cb-bonus-row").first()).toContainText("Desligado");
  const off = await security();
  expect(off.total).toBe(on.total - 2);
  await tab(gm, "resumo");
  await expect(bankWindow(gm).locator(".cb-manual-badge")).toHaveCount(0);
  await expect(bankWindow(gm).locator(".cb-parts li.cb-part-manual")).toHaveCount(0);

  // Ligar de novo e remover.
  await tab(gm, "mestre");
  await closeTours(gm);
  await bankWindow(gm).locator('.cb-bonus-row button[data-action="toggleManualBonus"]').click();
  await expect.poll(async () => (await bankData(gm, bankId)).manualBonuses[0].active).toBe(true);
  await closeTours(gm);
  await bankWindow(gm).locator('.cb-bonus-row button[data-action="removeManualBonus"]').click();
  await confirm(gm);
  await expect.poll(async () => (await bankData(gm, bankId)).manualBonuses.length).toBe(0);
  await expect(bankWindow(gm).locator(".cb-bonus-row")).toHaveCount(0);
  expect(gm.moduleErrors()).toEqual([]);
});
