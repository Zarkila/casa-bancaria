import { test, expect } from "./fixtures.mjs";
import { BASE_URL } from "./foundry-harness.mjs";

/** Zera bancos, fecha janelas do módulo e apaga os atores de teste deste arquivo. */
async function reset(gm) {
  await gm.evaluate(async () => {
    for (const app of [...foundry.applications.instances.values()]) {
      if (app.id?.startsWith("cb-")) await app.close({ force: true });
    }
    await game.settings.set("casa-bancaria", "banks", { schemaVersion: 1, banks: {} });
    await game.settings.set("casa-bancaria", "custom", { extraordinary: [], businesses: [], clients: [] });
    await game.settings.set("casa-bancaria", "autoRestPrompt", true);
    const ids = game.actors.filter((a) => a.name.startsWith("CBUI ")).map((a) => a.id);
    if (ids.length) await Actor.deleteDocuments(ids);
    const api = game.modules.get("casa-bancaria").api;
    // Estes testes usam os diálogos soltos da v1.0 (a janela interativa B6 tem o seu spec).
    api.restRunner.setRestWindowEnabled(false);
    api.rest.registerRestHandler(api.restRunner.runBankRest);
    // O tour de boas-vindas do Foundry começa alguns segundos depois do "ready" e cobre a tela: espera ele
    // começar (até 6 s) e fecha.
    const welcome = game.tours.get("core.welcome");
    const t0 = Date.now();
    while (welcome?.status === foundry.nue.Tour.STATUS.UNSTARTED && Date.now() - t0 < 6000) {
      await new Promise((r) => setTimeout(r, 100));
    }
    foundry.nue.Tour.activeTour?.exit();
  });
}

async function makeActor(gm, name, gp) {
  return gm.evaluate(async ([name, gp]) => (await Actor.create({ name, type: "character", system: { currency: { gp } } })).id, [name, gp]);
}

async function closeTours(page) {
  await page.evaluate(() => foundry.nue.Tour.activeTour?.exit());
}

/** Diálogo do módulo aberto por cima (o último). */
const dialog = (page) => page.locator("dialog.cb-dialog[open]").last();

/** Clica Confirmar/OK no diálogo aberto. */
async function confirm(page) {
  await closeTours(page);
  await dialog(page).locator('button[data-action="ok"], button[data-action="yes"]').first().click();
}

/** Responde todas as decisões que aparecerem (primeira opção de cada grupo). Devolve quantas respondeu. */
async function answerDecisions(page, { waitFirst = 1500 } = {}) {
  let count = 0;
  const box = page.locator("dialog.cb-decision-dialog[open]:not(.cb-answered)").last();
  for (;;) {
    try {
      await box.waitFor({ state: "visible", timeout: count === 0 ? waitFirst : 1500 });
    } catch {
      return count;
    }
    await closeTours(page);
    // Trabalha sempre no MESMO diálogo (pelo id): o seletor `box` pode mudar enquanto um diálogo fecha.
    const id = await box.getAttribute("id", { timeout: 2000 }).catch(() => null);
    if (!id) continue;
    const current = page.locator(`dialog[id="${id}"]`);
    const groups = current.locator("fieldset.cb-decision-group");
    const n = await groups.count();
    for (let i = 0; i < n; i++) {
      const g = groups.nth(i);
      const number = g.locator("input[type=number]");
      const exact = Number((await g.getAttribute("data-count")) ?? 0);
      if (await number.count()) await number.fill("3");
      else if (exact > 0) {
        // v1.1: grupo com `count` (ex.: suspeitos) exige exatamente N caixas.
        const boxes = g.locator("input[type=checkbox]");
        for (let b = 0; b < exact; b++) await boxes.nth(b).check();
      } else if ((await g.getAttribute("data-required")) === "1" && !(await g.locator("input:checked").count())) {
        await g.locator("input").first().check();
      }
    }
    // Se o diálogo fechar antes do clique (já respondido), segue; se continuar aberto sem resposta, é erro.
    await current.locator('button[data-action="ok"]').click({ timeout: 10_000 }).catch(async (err) => {
      if (await page.locator(`dialog[id="${id}"][open]:not(.cb-answered)`).count()) throw err;
    });
    count++;
    await page.waitForTimeout(300);
  }
}

const bankWindow = (page) => page.locator(".cb-bank-app").first();

/** Abre a aba da janela do banco. */
async function tab(page, id) {
  await bankWindow(page).locator(`nav.tabs a[data-tab="${id}"]`).click();
  await expect(bankWindow(page).locator(`section.tab[data-tab="${id}"]`)).toHaveClass(/active/);
}

/** Lê o banco gravado. */
async function bankData(gm) {
  return gm.evaluate(() => Object.values(game.modules.get("casa-bancaria").api.storage.getBanks())[0] ?? null);
}

/** Funda um banco pela interface e devolve o id do fundador. */
async function foundViaUI(gm, { ally = false } = {}) {
  const founderId = await makeActor(gm, "CBUI Fundadora", 9000);
  const allyId = ally ? await makeActor(gm, "CBUI Aliado", 2000) : null;
  await gm.evaluate(() => game.modules.get("casa-bancaria").api.ui.openBankList());
  await closeTours(gm);
  await gm.locator("#cb-bank-list button[data-action=foundBank]").click();
  const d = dialog(gm);
  await expect(d).toBeVisible();
  await d.locator("select[name=founder]").selectOption(founderId);
  await d.locator("input[name=name]").fill("Banco da Interface");
  await d.locator("input[name=settlement]").fill("Porto Claro");
  await d.locator("input[name=authorized]").check();
  if (allyId) await d.locator(`input[name="ally-${allyId}"]`).fill("1000");
  await expect(d.locator(".cb-founder-share")).toContainText(ally ? "3.000" : "4.000");
  await confirm(gm);
  await expect(bankWindow(gm)).toBeVisible();
  return { founderId, allyId };
}

test.describe.configure({ timeout: 360_000 });

test.beforeEach(async ({ gm }) => {
  await reset(gm);
});

test("[E2E F15] abre a Lista de Bancos pela aba Atores e pela barra de controles", async ({ gm }) => {
  await closeTours(gm);
  await gm.evaluate(() => { ui.sidebar.expand(); ui.sidebar.changeTab("actors", "primary"); });
  const dirButton = gm.locator("#actors .cb-directory-button");
  await expect(dirButton).toBeVisible();
  await closeTours(gm);
  await dirButton.click();
  await expect(gm.locator("#cb-bank-list")).toBeVisible();
  await expect(gm.locator("#cb-bank-list .cb-empty")).toContainText("Nenhum banco");
  await gm.evaluate(() => foundry.applications.instances.get("cb-bank-list").close());
  await expect(gm.locator("#cb-bank-list")).toHaveCount(0);

  const tool = gm.locator('#scene-controls button[data-tool="casa-bancaria"]');
  await expect(tool).toHaveCount(1);
  await closeTours(gm);
  await tool.click();
  await expect(gm.locator("#cb-bank-list")).toBeVisible();
  expect(gm.moduleErrors()).toEqual([]);
});

test("[E2E F15] fundar pela interface, abrir todas as abas, contratar, comprar defesa, abrir o banco e iniciar negócio", async ({ gm }) => {
  const { founderId, allyId } = await foundViaUI(gm, { ally: true });
  const gold = await gm.evaluate(([f, a]) => {
    const api = game.modules.get("casa-bancaria").api;
    return [api.actors.actorGold(game.actors.get(f)), api.actors.actorGold(game.actors.get(a))];
  }, [founderId, allyId]);
  expect(gold).toEqual([6000, 1000]);
  await expect(gm.locator("#cb-bank-list .cb-bank-row")).toHaveCount(1);
  await expect(bankWindow(gm).locator(".cb-bank-header h2")).toHaveText("Banco da Interface");

  // Todas as abas
  for (const id of ["equipe", "cofre", "negocios", "clientes", "modulos", "obras", "historico", "resumo"]) await tab(gm, id);
  await expect(bankWindow(gm).locator(".cb-level")).toContainText("Em montagem");

  // Contratar um escriba experiente (pago da ficha)
  await tab(gm, "equipe");
  await bankWindow(gm).locator('button[data-action="hire"]').click();
  let d = dialog(gm);
  await d.locator("select[name=role]").selectOption("escriba");
  await d.locator("select[name=tier]").selectOption("experiente");
  await expect(d.locator(".cb-preview")).toContainText("chega em 2");
  await d.locator("select[name=source]").selectOption("ficha");
  await confirm(gm);
  await expect(bankWindow(gm).locator(".cb-staff-row")).toHaveCount(1);
  await expect(bankWindow(gm).locator(".cb-staff-row").first()).toContainText("Procurando");

  // Comprar fechadura de ferro (pago da ficha)
  await tab(gm, "cofre");
  await bankWindow(gm).locator('button[data-action="buyDefense"][data-defense-id="fechadura-de-ferro"]').click();
  d = dialog(gm);
  await d.locator("select[name=source]").selectOption("ficha");
  await confirm(gm);
  await expect(bankWindow(gm).locator('.cb-defense-row[data-defense-id="fechadura-de-ferro"]')).toContainText("em obra");

  // Trocar a arca por um armário (cofre maior para os depósitos da cidade)
  await bankWindow(gm).locator('button[data-action="changeVault"]').click();
  d = dialog(gm);
  await d.locator('input[name=vault][value="carvalho-reforcado|armario"]').check();
  await d.locator("select[name=source]").selectOption("ficha");
  await confirm(gm);
  await tab(gm, "obras");
  await expect(bankWindow(gm).locator(".cb-work-row")).toHaveCount(4);

  // Guardar ouro no cofre (fichas → cofre)
  await tab(gm, "resumo");
  await bankWindow(gm).locator('.cb-actions button[data-action="transfer"]').first().click();
  d = dialog(gm);
  await d.locator(`input[name="in-${founderId}"]`).fill("500");
  await confirm(gm);
  await expect(bankWindow(gm).locator(".cb-founder-balance")).toHaveText(/500/);

  let bank = await bankData(gm);
  expect(bank.construction.map((w) => w.kind).sort()).toEqual(["defense", "hire", "level", "vault"]);
  expect(bank.funds.founder).toBe(500);
  const sheetGold = await gm.evaluate((f) => game.modules.get("casa-bancaria").api.actors.actorGold(game.actors.get(f)), founderId);
  expect(sheetGold).toBe(6000 - 150 - 100 - 200 - 500); // escriba experiente 150 (10× salário), fechadura 100, armário 200, depósito 500

  // Avançar descansos pelo botão até abrir (5 descansos da montagem)
  for (let i = 1; i <= 5; i++) {
    await bankWindow(gm).locator('button[data-action="advanceRest"]').click();
    await answerDecisions(gm, { waitFirst: 300 });
    await expect(bankWindow(gm).locator(".cb-rest")).toHaveText(`nº ${i}`);
  }
  await expect(bankWindow(gm).locator(".cb-level")).toHaveText("Casa de Câmbio");
  bank = await bankData(gm);
  expect(bank.level).toBe(1);
  expect(bank.clock.openedAtRest).toBe(5);
  expect(bank.defenses).toContain("fechadura-de-ferro");
  expect(bank.deposits.city).toBe(2000);
  expect(bank.vault.size).toBe("armario");
  expect(bank.funds.founder).toBe(500);
  await expect(bankWindow(gm).locator(".cb-city-deposits")).toContainText("2.000 po");
  const cards = await gm.evaluate(() => game.messages.contents.filter((m) => m.content.includes("descanso longo nº")).length);
  expect(cards).toBeGreaterThanOrEqual(5);

  // Equipe completa (gerente, escriba, guarda) e sem vagas
  await tab(gm, "equipe");
  await expect(bankWindow(gm).locator(".cb-role-open")).toHaveCount(0);

  // Iniciar negócio: marcar em oferta e iniciar (completa com a ficha)
  await tab(gm, "negocios");
  await bankWindow(gm).locator('.cb-business-row[data-business-id="penhores"] input.cb-offer').click();
  await expect(bankWindow(gm).locator('.cb-business-row[data-business-id="penhores"] button[data-action="startBusiness"]')).toBeEnabled();
  await bankWindow(gm).locator('.cb-business-row[data-business-id="penhores"] button[data-action="startBusiness"]').click();
  d = dialog(gm);
  await expect(d.locator(".cb-quote")).toContainText("Folha");
  await confirm(gm);
  await expect(bankWindow(gm).locator(".cb-running")).toHaveCount(1);
  await expect(bankWindow(gm).locator(".cb-running")).toContainText("Penhores");
  bank = await bankData(gm);
  expect(bank.businesses.map((b) => b.businessId)).toEqual(["penhores"]);
  expect(gm.moduleErrors()).toEqual([]);
});

test("[E2E F15] descanso com decisão: o diálogo aparece, é respondido e o descanso termina", async ({ gm }) => {
  await foundViaUI(gm);
  // 11 descansos sem decisão (via motor), depois o 12º (fim do 1º ciclo de 7 após a abertura) pelo botão,
  // com os dados fixos em 1: o d6 de assalto dá 1 → decisão "Assalto".
  await gm.evaluate(async () => {
    const api = game.modules.get("casa-bancaria").api;
    let bank = Object.values(api.storage.getBanks())[0];
    const ctx = api.dice.makeCtx();
    for (let i = 0; i < 11; i++) {
      const r = await api.rules.engine.runLongRest(bank, ctx);
      bank = r.bank;
    }
    await api.storage.saveBank(bank);
  });
  await expect(bankWindow(gm).locator(".cb-rest")).toHaveText("nº 11");
  await gm.evaluate(() => {
    // Só as 2 próximas rolagens dão 1 (d6 de assalto e d20 do assalto); depois volta ao normal.
    const orig = CONFIG.Dice.randomUniform;
    let n = 0;
    window.__cbRandom = orig;
    CONFIG.Dice.randomUniform = () => (n++ < 2 ? 0.99999 : orig());
  });
  try {
    await tab(gm, "resumo");
    await bankWindow(gm).locator('button[data-action="advanceRest"]').click();
    const decision = gm.locator("dialog.cb-decision-dialog[open]").last();
    await expect(decision).toBeVisible();
    await expect(decision.locator(".cb-decision")).toHaveAttribute("data-kind", "resolve-assault");
    await expect(decision.locator('button[data-action="ok"]')).toBeDisabled();
    await decision.locator('input[type=radio]').first().check();
    await expect(decision.locator('button[data-action="ok"]')).toBeEnabled();
    await decision.locator('button[data-action="ok"]').click();
    await answerDecisions(gm, { waitFirst: 1000 });
  } finally {
    await gm.evaluate(() => { CONFIG.Dice.randomUniform = window.__cbRandom; });
  }
  await expect(bankWindow(gm).locator(".cb-rest")).toHaveText("nº 12");
  const bank = await bankData(gm);
  expect(bank.restRun ?? null).toBeNull();
  expect(bank.cooldowns["random-assault"]).toBe(12);
  // Assalto rolado com 1 no d20 falha: os ladrões levam parte dos depósitos (dívida com depositantes)
  expect(bank.deposits.debt).toBeGreaterThan(0);
  await expect(bankWindow(gm).locator(".cb-alerts")).toContainText("Dívida com os depositantes");
  const card = await gm.evaluate(() => game.messages.contents.at(-1)?.content ?? "");
  expect(card).toContain("Assalto");
  expect(gm.moduleErrors()).toEqual([]);
});

test("[E2E F15] decisão fechada sem resposta deixa o descanso parado; continuar termina", async ({ gm }) => {
  await foundViaUI(gm);
  await gm.evaluate(async () => {
    const api = game.modules.get("casa-bancaria").api;
    let bank = Object.values(api.storage.getBanks())[0];
    const ctx = api.dice.makeCtx();
    for (let i = 0; i < 11; i++) bank = (await api.rules.engine.runLongRest(bank, ctx)).bank;
    await api.storage.saveBank(bank);
    const orig = CONFIG.Dice.randomUniform;
    let n = 0;
    window.__cbRandom = orig;
    CONFIG.Dice.randomUniform = () => (n++ < 2 ? 0.99999 : orig());
  });
  try {
    await bankWindow(gm).locator('button[data-action="advanceRest"]').click();
    const decision = gm.locator("dialog.cb-decision-dialog[open]").last();
    await expect(decision).toBeVisible();
    await decision.locator("button.header-control[data-action=close]").click();
    await expect(bankWindow(gm).locator('button[data-action="abortRest"]')).toBeVisible();
    let bank = await bankData(gm);
    expect(bank.restRun.open.length).toBe(1);
    await bankWindow(gm).locator('button[data-action="advanceRest"]').click();
    await answerDecisions(gm, { waitFirst: 3000 });
    bank = await bankData(gm);
    expect(bank.restRun ?? null).toBeNull();
  } finally {
    await gm.evaluate(() => { CONFIG.Dice.randomUniform = window.__cbRandom; });
  }
  await expect(bankWindow(gm).locator('button[data-action="abortRest"]')).toHaveCount(0);
  expect(gm.moduleErrors()).toEqual([]);
});

test("[E2E F15] assalto narrado, cliente, módulo, extraordinário e exclusão pela interface", async ({ gm }) => {
  const { founderId } = await foundViaUI(gm);
  await gm.evaluate(async () => {
    const api = game.modules.get("casa-bancaria").api;
    let bank = Object.values(api.storage.getBanks())[0];
    const ctx = api.dice.makeCtx();
    bank = api.rules.vault.buyVault(bank, { material: "carvalho-reforcado", size: "armario" }, ctx, { source: "external" }).bank;
    for (let i = 0; i < 5; i++) bank = (await api.rules.engine.runLongRest(bank, ctx)).bank;
    await api.storage.saveBank(bank);
  });
  await expect(bankWindow(gm).locator(".cb-level")).toHaveText("Casa de Câmbio");

  // Assalto narrado: ficha da cena + 100 po levados
  await bankWindow(gm).locator('button[data-action="narratedAssault"]').click();
  let d = dialog(gm);
  await expect(d.locator(".cb-assault-steps .cb-step")).toHaveCount(5);
  await d.locator("input[name=amount]").fill("100");
  await confirm(gm);
  await expect.poll(async () => (await bankData(gm)).deposits.debt).toBe(100);
  // Recuperar o ouro
  await bankWindow(gm).locator('button[data-action="narratedAssault"]').click();
  await dialog(gm).locator('button[data-action="recover"]').click();
  d = dialog(gm);
  await d.locator("input[name=amount]").fill("100");
  await confirm(gm);
  await expect.poll(async () => (await bankData(gm)).deposits.debt).toBe(0);

  // Cliente: apresentar e aceitar (Fundos do templo, 500 po)
  await tab(gm, "clientes");
  await bankWindow(gm).locator('button[data-action="presentClient"][data-client-id="fundos-do-templo"]').click();
  await confirm(gm);
  await expect(bankWindow(gm).locator(".cb-client")).toHaveCount(1);

  // Módulo (pago da ficha)
  await tab(gm, "modulos");
  await bankWindow(gm).locator('button[data-action="buyModule"][data-module-id="cobradores-de-dividas"]').click();
  d = dialog(gm);
  await d.locator("select[name=source]").selectOption("ficha");
  await confirm(gm);
  await expect(bankWindow(gm).locator('.cb-module-row[data-module-id="cobradores-de-dividas"]')).toContainText("em obra");
  await tab(gm, "obras");
  await expect(bankWindow(gm).locator(".cb-work-row")).toHaveCount(1);

  // Extraordinário: Esqueletos vigias (guarda, por unidade)
  await tab(gm, "equipe");
  await bankWindow(gm).locator('button[data-action="hireExtra"]').click();
  d = dialog(gm);
  await d.locator("select[name=role]").selectOption("guarda");
  const extraId = await d.locator("select[name=extraordinaryId]").inputValue();
  expect(extraId).not.toBe("");
  await d.locator("select[name=source]").selectOption("ficha");
  await confirm(gm);
  await expect(bankWindow(gm).locator(".cb-staff-row")).toHaveCount(4);

  // Histórico com filtro
  await tab(gm, "historico");
  const rows = bankWindow(gm).locator("tr.cb-ledger-row:not(.cb-hidden)");
  const all = await rows.count();
  expect(all).toBeGreaterThan(3);
  await bankWindow(gm).locator("select.cb-history-filter").selectOption("fundacao");
  await expect(rows).toHaveCount(1);

  // Excluir
  await tab(gm, "resumo");
  await bankWindow(gm).locator('button[data-action="deleteBank"]').click();
  await confirm(gm);
  await expect(gm.locator(".cb-bank-app")).toHaveCount(0);
  expect(await bankData(gm)).toBeNull();
  expect(founderId).toBeTruthy();
  expect(gm.moduleErrors()).toEqual([]);
});

test("[E2E F15] nível 1 sem ouro no cofre: iniciar negócio pagando com a ficha (D-289)", async ({ gm }) => {
  const { founderId } = await foundViaUI(gm);
  // Abre o banco (5 descansos da montagem) sem trocar a arca: os 2.000 po da cidade entram na arca de 3.000 (v1.1).
  await gm.evaluate(async () => {
    const api = game.modules.get("casa-bancaria").api;
    let bank = Object.values(api.storage.getBanks())[0];
    const ctx = api.dice.makeCtx();
    for (let i = 0; i < 5; i++) bank = (await api.rules.engine.runLongRest(bank, ctx)).bank;
    await api.storage.saveBank(bank);
  });
  await expect(bankWindow(gm).locator(".cb-level")).toHaveText("Casa de Câmbio");
  const before = await gm.evaluate((f) => {
    const api = game.modules.get("casa-bancaria").api;
    const bank = Object.values(api.storage.getBanks())[0];
    const ctx = api.dice.makeCtx();
    return {
      level: bank.level,
      vault: bank.vault.size,
      founder: bank.funds.founder,
      city: bank.deposits.city,
      free: api.rules.funds.freeSpace(bank, ctx),
      payroll: api.rules.staff.payroll(bank, ctx),
      sheet: api.actors.actorGold(game.actors.get(f))
    };
  }, founderId);
  expect(before).toMatchObject({ level: 1, vault: "arca", founder: 0, city: 2000, free: 1000, sheet: 5000 });
  expect(before.payroll).toBeGreaterThan(0);

  // Penhores (nível 1, capital 300): marcar em oferta e iniciar com "completar com a ficha".
  await tab(gm, "negocios");
  const row = bankWindow(gm).locator('.cb-business-row[data-business-id="penhores"]');
  await row.locator("input.cb-offer").click();
  await expect(row.locator('button[data-action="startBusiness"]')).toBeEnabled();
  await row.locator('button[data-action="startBusiness"]').click();
  const d = dialog(gm);
  await expect(d.locator("input[name=topUp]")).toBeChecked();
  const total = 300 + before.payroll;
  await expect(d.locator(".cb-quote")).toContainText(`${total} po da ficha`);
  await expect(d.locator(".cb-quote .cb-negative")).toHaveCount(0);
  await confirm(gm);

  await expect(bankWindow(gm).locator(".cb-running")).toHaveCount(1);
  await expect(bankWindow(gm).locator(".cb-running")).toContainText("Penhores");
  const after = await gm.evaluate((f) => {
    const api = game.modules.get("casa-bancaria").api;
    const bank = Object.values(api.storage.getBanks())[0];
    return {
      businesses: bank.businesses.map((b) => b.businessId),
      founder: bank.funds.founder,
      city: bank.deposits.city,
      external: bank.ledger.filter((l) => l.source === "external" && ["capital-negocio", "folha"].includes(l.type))
        .reduce((s, l) => s - l.amount, 0),
      sheet: api.actors.actorGold(game.actors.get(f))
    };
  }, founderId);
  expect(after.businesses).toEqual(["penhores"]);
  expect(after.founder).toBe(0);
  expect(after.city).toBe(2000);
  expect(after.external).toBe(total);
  expect(after.sheet).toBe(before.sheet - total);
  const card = await gm.evaluate(() => game.messages.contents.at(-1)?.content ?? "");
  expect(card).toContain(`−${total} po`);
  expect(gm.moduleErrors()).toEqual([]);
});

test("[E2E F15] jogador (não mestre) não vê os botões da Casa Bancária", async ({ gm, browser }) => {
  const userId = await gm.evaluate(async () => {
    const old = game.users.find((u) => u.name === "CBUI Jogador");
    if (old) return old.id;
    return (await User.create({ name: "CBUI Jogador", role: CONST.USER_ROLES.PLAYER })).id;
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  try {
    await page.goto(`${BASE_URL}/join`);
    await page.waitForSelector("select[name=userId] option:not([value=''])", { state: "attached" });
    await page.selectOption("select[name=userId]", userId);
    await page.click("button[name=join]");
    await page.waitForFunction(() => window.game?.ready === true, null, { timeout: 90_000 });
    await page.evaluate(() => { ui.sidebar.expand(); ui.sidebar.changeTab("actors", "primary"); });
    await page.waitForTimeout(500);
    expect(await page.locator(".cb-directory-button").count()).toBe(0);
    expect(await page.locator('button[data-tool="casa-bancaria"]').count()).toBe(0);
    expect(await page.evaluate(() => game.modules.get("casa-bancaria").api.ui.openBankList())).toBeNull();
    expect(errors.filter((e) => /casa-bancaria|cb-/i.test(e))).toEqual([]);
  } finally {
    await page.close();
  }
});
