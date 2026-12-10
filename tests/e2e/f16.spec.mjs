/**
 * F16 — testes E2E completos (D-290..D-292):
 *  1. campanha completa pela interface (cliques), do fundador com ouro ao lucro na ficha;
 *  2. os dados sobrevivem a recarregar a página (inclusive um descanso parado numa decisão);
 *  3. sem conflito: com o módulo ativo não aparece nenhum erro de console que não exista sem ele, o Plutonium
 *     continua pondo os botões dele e as fichas dnd5e abrem (fica por ÚLTIMO e sempre religa o módulo).
 */
import { test, expect } from "./fixtures.mjs";
import { MODULE_ID } from "./foundry-harness.mjs";

const PREFIX = "CBF16 ";

/** Espera o tour de boas-vindas começar (até 6 s) e fecha; fecha também os tours que já estiverem abertos. */
async function dismissWelcomeTour(page) {
  await page.evaluate(async () => {
    const welcome = game.tours.get("core.welcome");
    const t0 = Date.now();
    while (welcome?.status === foundry.nue.Tour.STATUS.UNSTARTED && Date.now() - t0 < 6000) {
      await new Promise((r) => setTimeout(r, 100));
    }
    foundry.nue.Tour.activeTour?.exit();
  });
}

async function closeTours(page) {
  await page.evaluate(() => foundry.nue.Tour.activeTour?.exit());
}

/** Zera bancos, fecha janelas do módulo e apaga os atores de teste deste arquivo. */
async function reset(gm) {
  await gm.evaluate(async (prefix) => {
    for (const app of [...foundry.applications.instances.values()]) {
      if (app.id?.startsWith("cb-")) await app.close({ force: true });
    }
    await game.settings.set("casa-bancaria", "banks", { schemaVersion: 1, banks: {} });
    await game.settings.set("casa-bancaria", "custom", { extraordinary: [], businesses: [], clients: [] });
    await game.settings.set("casa-bancaria", "autoRestPrompt", true);
    const ids = game.actors.filter((a) => a.name.startsWith(prefix)).map((a) => a.id);
    if (ids.length) await Actor.deleteDocuments(ids);
    const api = game.modules.get("casa-bancaria").api;
    // Estes testes usam os diálogos soltos da v1.0 (a janela interativa B6 tem o seu spec).
    api.restRunner.setRestWindowEnabled(false);
    api.rest.registerRestHandler(api.restRunner.runBankRest);
  }, PREFIX);
  await dismissWelcomeTour(gm);
}

async function makeActor(gm, name, gp) {
  return gm.evaluate(async ([name, gp]) => (await Actor.create({ name, type: "character", system: { currency: { gp } } })).id, [name, gp]);
}

const dialog = (page) => page.locator("dialog.cb-dialog[open]").last();
const bankWindow = (page) => page.locator(".cb-bank-app").first();

async function confirm(page) {
  await closeTours(page);
  await dialog(page).locator('button[data-action="ok"], button[data-action="yes"]').first().click();
}

/** Responde todas as decisões que aparecerem (primeira opção dos grupos obrigatórios). Devolve quantas respondeu. */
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

const TABS = ["resumo", "equipe", "cofre", "negocios", "clientes", "modulos", "obras", "historico"];

async function tab(page, id) {
  await closeTours(page);
  await bankWindow(page).locator(`nav.tabs a[data-tab="${id}"]`).click();
  await expect(bankWindow(page).locator(`section.tab[data-tab="${id}"]`)).toHaveClass(/active/);
}

async function bankData(gm) {
  return gm.evaluate(() => Object.values(game.modules.get("casa-bancaria").api.storage.getBanks())[0] ?? null);
}

async function sheetGold(gm, actorId) {
  return gm.evaluate((id) => game.modules.get("casa-bancaria").api.actors.actorGold(game.actors.get(id)), actorId);
}

/** Abre a Lista de Bancos pelo botão do módulo na aba Atores (como o mestre faria). */
async function openListFromActors(page) {
  await closeTours(page);
  await page.evaluate(() => { ui.sidebar.expand(); ui.sidebar.changeTab("actors", "primary"); });
  await page.locator("#actors .cb-directory-button").click();
  await expect(page.locator("#cb-bank-list")).toBeVisible();
}

/** Dados de "1d20" fixos no máximo (randomUniform ~0 → 20 no v14) até restoreDice. */
async function forceMaxDice(page) {
  await page.evaluate(() => {
    window.__cbF16Random ??= CONFIG.Dice.randomUniform;
    CONFIG.Dice.randomUniform = () => 0.00001;
  });
}

async function restoreDice(page) {
  await page.evaluate(() => {
    if (window.__cbF16Random) CONFIG.Dice.randomUniform = window.__cbF16Random;
    delete window.__cbF16Random;
  });
}

/** Texto visível de cada aba da janela do banco (para comparar antes/depois de recarregar). */
async function snapshotTabs(page) {
  const out = {};
  for (const id of TABS) {
    await tab(page, id);
    out[id] = (await bankWindow(page).locator(`section.tab[data-tab="${id}"]`).innerText()).replace(/\s+/g, " ").trim();
  }
  out.header = (await bankWindow(page).locator(".cb-bank-header").innerText()).replace(/\s+/g, " ").trim();
  await tab(page, "resumo");
  return out;
}

test.describe.configure({ timeout: 480_000 });

test.describe("F16", () => {
  test.beforeEach(async ({ gm }) => {
    await reset(gm);
  });

  test("[E2E F16] campanha completa pela interface", async ({ gm }) => {
    const founderId = await makeActor(gm, `${PREFIX}Fundadora`, 9000);

    // 1. Fundar pelo botão da aba Atores.
    await openListFromActors(gm);
    await gm.locator("#cb-bank-list button[data-action=foundBank]").click();
    let d = dialog(gm);
    await expect(d).toBeVisible();
    await d.locator("select[name=founder]").selectOption(founderId);
    await d.locator("input[name=name]").fill("Banco da Campanha");
    await d.locator("input[name=settlement]").fill("Vila do Rio");
    await d.locator("input[name=authorized]").check();
    await expect(d.locator(".cb-founder-share")).toContainText("4.000");
    await confirm(gm);
    await expect(bankWindow(gm)).toBeVisible();
    await expect(bankWindow(gm).locator(".cb-bank-header h2")).toHaveText("Banco da Campanha");
    await expect(bankWindow(gm).locator(".cb-level")).toContainText("Em montagem");
    await expect(bankWindow(gm).locator(".cb-founder-sheet")).toContainText("5.000");
    expect(await sheetGold(gm, founderId)).toBe(5000);

    // 2. Na montagem, contratar um gerente experiente (pago da ficha).
    await tab(gm, "equipe");
    await bankWindow(gm).locator('button[data-action="hire"]').click();
    d = dialog(gm);
    await d.locator("select[name=role]").selectOption("gerente");
    await d.locator("select[name=tier]").selectOption("experiente");
    await d.locator("select[name=source]").selectOption("ficha");
    await confirm(gm);
    await expect(bankWindow(gm).locator(".cb-staff-row")).toHaveCount(1);
    const afterHire = await sheetGold(gm, founderId);
    expect(afterHire).toBeLessThan(5000);

    // 3. Avançar descansos pelo botão até abrir (5 descansos da montagem).
    await tab(gm, "resumo");
    for (let i = 1; i <= 5; i++) {
      await closeTours(gm);
      await bankWindow(gm).locator('button[data-action="advanceRest"]').click();
      await answerDecisions(gm, { waitFirst: 300 });
      await expect(bankWindow(gm).locator(".cb-rest")).toHaveText(`nº ${i}`);
    }
    await expect(bankWindow(gm).locator(".cb-level")).toHaveText("Casa de Câmbio");
    await expect(bankWindow(gm).locator(".cb-city-deposits")).toContainText("2.000 po");

    // 4. Contratar o que faltar (a equipe comum chega na abertura; contrata qualquer vaga que sobrar).
    await tab(gm, "equipe");
    for (let guard = 0; guard < 5 && (await bankWindow(gm).locator(".cb-role-open").count()) > 0; guard++) {
      const role = await bankWindow(gm).locator(".cb-role-open").first().getAttribute("data-role");
      await bankWindow(gm).locator('button[data-action="hire"]').click();
      d = dialog(gm);
      await d.locator("select[name=role]").selectOption(role);
      await d.locator("select[name=source]").selectOption("ficha");
      await confirm(gm);
      await gm.waitForTimeout(300);
    }
    await expect(bankWindow(gm).locator(".cb-role-open")).toHaveCount(0);
    const bankOpen = await bankData(gm);
    expect(bankOpen.level).toBe(1);
    expect(bankOpen.staff.filter((s) => s.status === "ativo").map((s) => s.role).sort()).toEqual(["escriba", "gerente", "guarda"]);

    // 5. Oferta + iniciar negócio (Penhores) pagando com a ficha (não há ouro do fundador no cofre — D-289).
    const beforeStart = await sheetGold(gm, founderId);
    await tab(gm, "negocios");
    const row = bankWindow(gm).locator('.cb-business-row[data-business-id="penhores"]');
    await row.locator("input.cb-offer").click();
    await expect(row.locator('button[data-action="startBusiness"]')).toBeEnabled();
    await row.locator('button[data-action="startBusiness"]').click();
    d = dialog(gm);
    await expect(d.locator("input[name=topUp]")).toBeChecked();
    await expect(d.locator(".cb-quote")).toContainText("da ficha");
    await expect(d.locator(".cb-quote .cb-negative")).toHaveCount(0);
    await confirm(gm);
    await expect(bankWindow(gm).locator(".cb-running")).toHaveCount(1);
    await expect(bankWindow(gm).locator(".cb-running")).toContainText("Penhores");
    await expect(bankWindow(gm).locator(".cb-running .cb-bar-text")).toHaveText("0 / 2");
    const started = await bankData(gm);
    const payroll = started.ledger.filter((l) => l.type === "folha").reduce((s, l) => s - l.amount, 0);
    expect(payroll).toBeGreaterThan(0);
    const afterStart = await sheetGold(gm, founderId);
    expect(afterStart).toBe(beforeStart - 300 - payroll);

    // 6. Avançar descansos até o negócio concluir (dados no máximo: teste de negócio com 20, sem assalto).
    await tab(gm, "resumo");
    await forceMaxDice(gm);
    let rests = 0;
    try {
      while ((await bankData(gm)).businesses.length > 0 && rests < 6) {
        await closeTours(gm);
        await bankWindow(gm).locator('button[data-action="advanceRest"]').click();
        await answerDecisions(gm, { waitFirst: 500 });
        rests++;
        await expect(bankWindow(gm).locator(".cb-rest")).toHaveText(`nº ${5 + rests}`);
      }
    } finally {
      await restoreDice(gm);
    }
    const done = await bankData(gm);
    expect(done.businesses).toEqual([]);
    expect(done.restRun ?? null).toBeNull();
    // Lucro: capital 300 + lucro 200 voltam ao fundador. v1.1: a arca guarda 3.000 po e os depósitos ocupam
    // 2.000, então os 500 cabem no cofre (saldo do fundador); a ficha não muda.
    const concluded = done.ledger.filter((l) => /Conclusão de Penhores/.test(l.text ?? ""));
    expect(concluded.map((l) => [l.type, l.amount, l.source])).toEqual([["negocio-concluido", 500, "vault"]]);
    expect(done.funds.founder).toBe(500);
    const afterProfit = await sheetGold(gm, founderId);
    expect(afterProfit).toBe(afterStart);
    const restCard = await gm.evaluate(() => game.messages.contents.filter((m) => m.content.includes("descanso longo nº")).at(-1)?.content ?? "");
    expect(restCard).toContain("Penhores");

    // 7. Conferir na tela: Resumo, Negócios e Histórico.
    await expect(bankWindow(gm).locator(".cb-founder-sheet")).toContainText(afterProfit.toLocaleString("pt-BR"));
    await tab(gm, "negocios");
    await expect(bankWindow(gm).locator(".cb-running")).toHaveCount(0);
    await tab(gm, "historico");
    const profitRow = bankWindow(gm).locator("tr.cb-ledger-row", { hasText: "Conclusão de Penhores" });
    await expect(profitRow).toHaveCount(1);
    await expect(profitRow).toContainText("+500");
    await expect(profitRow).not.toContainText("Cofre cheio");
    await bankWindow(gm).locator("select.cb-history-filter").selectOption("negocio-concluido");
    await expect(bankWindow(gm).locator("tr.cb-ledger-row:not(.cb-hidden)", { hasText: "Conclusão de Penhores" })).toHaveCount(1);
    await expect(bankWindow(gm).locator("tr.cb-ledger-row:not(.cb-hidden)", { hasText: "Fundação" })).toHaveCount(0);
    await bankWindow(gm).locator("select.cb-history-filter").selectOption("");
    await expect(bankWindow(gm).locator('tr.cb-ledger-row[data-type="folha"]')).toHaveCount(1);

    // ... e na ficha do personagem (aba de inventário do dnd5e).
    await gm.evaluate((id) => game.actors.get(id).sheet.render(true), founderId);
    const sheetEl = gm.locator(`[id$="Actor-${founderId}"]`).first();
    await expect(sheetEl).toBeVisible();
    await closeTours(gm);
    await sheetEl.locator('nav.tabs [data-tab="inventory"]').first().click();
    const gpInput = sheetEl.locator('input[name="system.currency.gp"]').first();
    await expect(gpInput).toBeVisible();
    const gpOnSheet = Number((await gpInput.inputValue()).replace(/\D/g, ""));
    expect(gpOnSheet).toBe(Math.floor(afterProfit));
    await gm.evaluate((id) => game.actors.get(id).sheet.close(), founderId);

    // 8. Resumo no chat: mensagem pública, sem ouro (D-234).
    await tab(gm, "resumo");
    const msgCount = await gm.evaluate(() => game.messages.size);
    await bankWindow(gm).locator('button[data-action="postSummary"]').click();
    await expect.poll(() => gm.evaluate(() => game.messages.size)).toBe(msgCount + 1);
    const summary = await gm.evaluate(() => {
      const m = game.messages.contents.at(-1);
      return { whisper: [...m.whisper], content: m.content, text: new DOMParser().parseFromString(m.content, "text/html").body.textContent };
    });
    expect(summary.whisper).toEqual([]);
    expect(summary.text).toContain("Banco da Campanha");
    expect(summary.text).toContain("Casa de Câmbio");
    expect(summary.text).not.toMatch(/\bpo\b/i);
    expect(summary.text).not.toMatch(/2\.?000|ouro/i);

    // 9. Assalto narrado com valor levado e recuperação.
    await bankWindow(gm).locator('button[data-action="narratedAssault"]').click();
    d = dialog(gm);
    await expect(d.locator(".cb-assault-steps .cb-step")).toHaveCount(5);
    await d.locator("input[name=amount]").fill("150");
    await confirm(gm);
    // v1.1: os 500 po do lucro ficaram no cofre; os 150 levados se dividem na proporção 500 : 2.000
    // → fundador 30, cidade 120 (vira dívida).
    await expect.poll(async () => (await bankData(gm)).deposits.debt).toBe(120);
    await expect(bankWindow(gm).locator(".cb-alerts")).toContainText("Dívida com os depositantes");
    await expect(bankWindow(gm).locator('button[data-action="repayDebt"]')).toBeVisible();
    await bankWindow(gm).locator('button[data-action="narratedAssault"]').click();
    await dialog(gm).locator('button[data-action="recover"]').click();
    d = dialog(gm);
    await d.locator("input[name=amount]").fill("150");
    await confirm(gm);
    await expect.poll(async () => (await bankData(gm)).deposits.debt).toBe(0);
    await expect(bankWindow(gm).locator('button[data-action="repayDebt"]')).toHaveCount(0);

    // 10. Todas as abas abrem.
    for (const id of TABS) await tab(gm, id);
    await expect(bankWindow(gm).locator("tr.cb-ledger-row").first()).toBeVisible();
    expect(gm.moduleErrors()).toEqual([]);
  });

  test("[E2E F16] dados sobrevivem a recarregar a página", async ({ gm }) => {
    const founderId = await makeActor(gm, `${PREFIX}Fundador`, 9000);
    await openListFromActors(gm);
    await gm.locator("#cb-bank-list button[data-action=foundBank]").click();
    const d = dialog(gm);
    await d.locator("select[name=founder]").selectOption(founderId);
    await d.locator("input[name=name]").fill("Banco Persistente");
    await d.locator("input[name=settlement]").fill("Monte Alto");
    await d.locator("input[name=authorized]").check();
    await confirm(gm);
    await expect(bankWindow(gm)).toBeVisible();

    // Estado não trivial (montado pela api, dados fixos em 10/3): armário, defesa, ouro no cofre, 11 descansos,
    // ofertas, negócio em andamento, cliente, assalto narrado (dívida), fundador presente; depois um descanso
    // PARADO numa decisão (feito pela interface).
    await gm.evaluate(async () => {
      const api = game.modules.get("casa-bancaria").api;
      const R = api.rules;
      const orig = CONFIG.Dice.randomUniform;
      CONFIG.Dice.randomUniform = () => 0.5;
      try {
        let bank = Object.values(api.storage.getBanks())[0];
        const ctx = api.dice.makeCtx();
        bank = R.vault.buyVault(bank, { material: "carvalho-reforcado", size: "armario" }, ctx, { source: "external" }).bank;
        bank = R.security.buyDefense(bank, "fechadura-de-ferro", ctx, { source: "external" }).bank;
        bank = R.funds.depositToVault(bank, 800, {}, ctx).bank;
        while (bank.clock.rest < 11) {
          let r = await R.engine.runLongRest(bank, ctx);
          while (!r.done) {
            const answers = {};
            for (const p of r.bank.restRun.open) {
              const desc = R.decisions.describePending(p, ctx);
              const a = {};
              for (const g of desc.groups ?? []) {
                if (g.input === "number") a[g.key] = 3;
                else if (g.required) a[g.key] = g.multiple ? [g.options[0].value] : g.options[0].value;
              }
              answers[p.id] = a;
            }
            r = await R.engine.resumeLongRest(r.bank, answers, ctx);
          }
          bank = r.bank;
        }
        bank = R.business.setOffer(bank, "penhores", true, ctx).bank;
        bank = R.business.setOffer(bank, "guarda-de-colheitas", true, ctx).bank;
        bank = (await R.business.startBusiness(bank, { businessId: "penhores" }, ctx)).bank;
        bank = (await R.clients.acceptClient(bank, "fundos-do-templo", ctx)).bank;
        bank = R.assault.applyNarratedTheft(bank, { amount: 120, items: [] }, ctx).bank;
        bank.founderPresent = true;
        await api.storage.saveBank(bank);
      } finally {
        CONFIG.Dice.randomUniform = orig;
      }
    });
    await expect(bankWindow(gm).locator(".cb-rest")).toHaveText("nº 11");
    // Descanso 12 (fim do 1º ciclo de 7): d6 de assalto = 1 → decisão; fechamos sem responder (fica parado).
    await gm.evaluate(() => {
      const orig = CONFIG.Dice.randomUniform;
      let n = 0;
      window.__cbF16Random = orig;
      CONFIG.Dice.randomUniform = () => (n++ < 1 ? 0.99999 : 0.5);
    });
    try {
      await closeTours(gm);
      await bankWindow(gm).locator('button[data-action="advanceRest"]').click();
      const decision = gm.locator("dialog.cb-decision-dialog[open]").last();
      await expect(decision).toBeVisible();
      await expect(decision.locator(".cb-decision")).toHaveAttribute("data-kind", "resolve-assault");
      await decision.locator("button.header-control[data-action=close]").click();
    } finally {
      await restoreDice(gm);
    }
    await expect(bankWindow(gm).locator('button[data-action="abortRest"]')).toBeVisible();

    const before = await snapshotTabs(gm);
    const dataBefore = await bankData(gm);
    expect(dataBefore.restRun?.open?.length).toBe(1);
    expect(dataBefore.businesses.length).toBe(1);
    expect(dataBefore.clients.length).toBe(1);
    expect(dataBefore.deposits.debt).toBeGreaterThan(0);
    expect(before.resumo).toContain("Continuar descanso nº 12");
    expect(before.negocios).toContain("Penhores");
    expect(before.clientes).toContain("Fundos do templo");

    // Recarregar a página e reabrir a janela pela interface.
    await gm.reload();
    await gm.waitForFunction(() => window.game?.ready === true, null, { timeout: 90_000 });
    // A janela do descanso (B6) volta a ser o padrão a cada carga da página: este teste usa o modo clássico.
    await gm.evaluate(() => game.modules.get("casa-bancaria").api.restRunner.setRestWindowEnabled(false));
    await dismissWelcomeTour(gm);
    await openListFromActors(gm);
    await gm.locator("#cb-bank-list button[data-action=openBank]").first().click();
    await expect(bankWindow(gm)).toBeVisible();
    const after = await snapshotTabs(gm);
    expect(after).toEqual(before);
    expect(await bankData(gm)).toEqual(dataBefore);

    // O descanso parado continua depois do reload.
    await gm.evaluate(() => {
      window.__cbF16Random = CONFIG.Dice.randomUniform;
      CONFIG.Dice.randomUniform = () => 0.00001; // d20 do assalto = 20: os ladrões falham
    });
    try {
      await closeTours(gm);
      await bankWindow(gm).locator('button[data-action="advanceRest"]').click();
      await answerDecisions(gm, { waitFirst: 3000 });
    } finally {
      await restoreDice(gm);
    }
    await expect(bankWindow(gm).locator('button[data-action="abortRest"]')).toHaveCount(0);
    await expect(bankWindow(gm).locator(".cb-rest")).toHaveText("nº 12");
    expect((await bankData(gm)).restRun ?? null).toBeNull();
    expect(gm.moduleErrors()).toEqual([]);
  });

  /* ------------------------------- conflito com outros pacotes ------------------------------- */

  /** Texto de erro sem URLs, números e espaços extras (só a 1ª linha). */
  const normalize = (e) => String(e).split("\n")[0]
    .replace(/https?:\/\/\S+/g, "<url>")
    .replace(/\d+/g, "#")
    .replace(/\s+/g, " ")
    .trim();

  /**
   * Carrega o mundo (reload) e faz o mesmo roteiro com ou sem o módulo: espera o Plutonium iniciar, abre a aba
   * Atores, abre a ficha de um personagem dnd5e e fecha. Devolve os erros do console e o que o Plutonium pôs na tela.
   */
  async function loadScenario(page, actorId) {
    page.consoleErrors.length = 0;
    await page.reload();
    await page.waitForFunction(() => window.game?.ready === true, null, { timeout: 90_000 });
    await dismissWelcomeTour(page);
    await page.waitForTimeout(3000); // o Plutonium termina de montar a interface depois do "ready"
    await page.evaluate(() => { ui.sidebar.expand(); ui.sidebar.changeTab("actors", "primary"); });
    const importBtn = page.locator("#actors .imp__btn-open").first();
    await expect(importBtn).toBeVisible();
    const directory = await page.evaluate(() => ({
      active: { cb: !!game.modules.get("casa-bancaria")?.active, plutonium: !!game.modules.get("plutonium")?.active },
      plutonium: [...document.querySelectorAll("#actors .dir__btn-header")].map((b) => (b.title || b.textContent).trim()).sort(),
      cb: document.querySelectorAll("#actors .cb-directory-button").length
    }));
    // Ficha de personagem dnd5e: abre pelo diretório (clique no nome).
    await closeTours(page);
    await page.locator(`#actors .directory-item[data-entry-id="${actorId}"] .entry-name`).first().click();
    const sheetEl = page.locator(`[id$="Actor-${actorId}"]`).first();
    await expect(sheetEl).toBeVisible();
    await page.waitForTimeout(1000);
    const sheet = await page.evaluate((id) => {
      const s = game.actors.get(id).sheet;
      const controls = (s._getHeaderControls?.() ?? []).map((c) => c.label ?? c.action ?? "").map(String);
      const buttons = [...s.element.querySelectorAll(".window-header button, .window-header a")]
        .map((b) => b.dataset.action || b.dataset.tooltip || b.title || b.className).map(String);
      return { cls: s.constructor.name, controls: controls.sort(), buttons: buttons.sort() };
    }, actorId);
    await page.evaluate((id) => game.actors.get(id).sheet.close(), actorId);
    await expect(sheetEl).toHaveCount(0);
    await page.waitForTimeout(500);
    return { errors: [...page.consoleErrors], directory, sheet };
  }

  async function setModuleActive(page, active) {
    await page.evaluate(async ([id, active]) => {
      const cfg = foundry.utils.deepClone(game.settings.get("core", "moduleConfiguration"));
      cfg[id] = active;
      await game.settings.set("core", "moduleConfiguration", cfg);
    }, [MODULE_ID, active]);
  }

  test("[E2E F16] sem conflito: o módulo não acrescenta erros de console", async ({ gm }) => {
    const actorId = await makeActor(gm, `${PREFIX}Ficha`, 100);
    let without;
    let withModule;
    try {
      await setModuleActive(gm, false);
      without = await loadScenario(gm, actorId);
      await setModuleActive(gm, true);
      withModule = await loadScenario(gm, actorId);
    } finally {
      // Sempre deixa o módulo ATIVO para os outros specs (D-290).
      const active = await gm.evaluate((id) => !!game.modules.get(id)?.active, MODULE_ID).catch(() => false);
      if (!active) {
        await setModuleActive(gm, true);
        await gm.reload();
        await gm.waitForFunction(() => window.game?.ready === true, null, { timeout: 90_000 });
      }
    }
    expect(without.directory.active).toEqual({ cb: false, plutonium: true });
    expect(withModule.directory.active).toEqual({ cb: true, plutonium: true });
    // O Plutonium põe os mesmos botões na aba Atores com e sem o módulo; o nosso botão só aparece com ele.
    expect(without.directory.plutonium.length).toBeGreaterThan(0);
    expect(withModule.directory.plutonium).toEqual(without.directory.plutonium);
    expect(without.directory.cb).toBe(0);
    expect(withModule.directory.cb).toBe(1);
    // A ficha dnd5e abre igual (mesma classe e mesmos controles de cabeçalho, inclusive os do Plutonium).
    expect(withModule.sheet).toEqual(without.sheet);
    // Todo erro com o módulo também acontece sem ele.
    const baseline = new Set(without.errors.map(normalize));
    const extra = withModule.errors.filter((e) => !baseline.has(normalize(e)));
    expect(extra, `erros novos com o módulo:\n${extra.join("\n---\n")}`).toEqual([]);
    expect(gm.moduleErrors()).toEqual([]);
    // Depois do reload o módulo está pronto (api) — os outros specs dependem disso.
    expect(await gm.evaluate((id) => !!game.modules.get(id)?.api, MODULE_ID)).toBe(true);
  });
});
