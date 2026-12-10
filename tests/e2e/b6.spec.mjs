// B6 (pedido v1.1): janela interativa do descanso longo. Cada rolagem espera o botão "Rolar" (nada rola sozinho),
// o Mestre pode somar um bônus na hora e escolher vantagem/desvantagem, a complicação mostra a tabela d8 inteira
// (8 linhas × 3 graus) com a linha sorteada destacada, as decisões aparecem dentro da janela e, no fim, o resumo
// (antes × depois) com "Confirmar e enviar ao chat".
import { test, expect } from "./fixtures.mjs";

const PREFIX = "CBB6 ";
const bankWindow = (page) => page.locator(".cb-bank-app").first();
const restWindow = (page) => page.locator(".cb-rest-window").first();
const waitingEntry = (page) => restWindow(page).locator(".cb-rest-entry.cb-waiting").first();

async function closeTours(page) {
  await page.evaluate(() => {
    foundry.nue.Tour.activeTour?.exit();
    for (const el of document.querySelectorAll(".tour-overlay, .tour-fadeout, aside.tour")) el.remove();
  });
}

/** Próximos dados do Foundry: cada valor é [resultado, faces]; depois, dados no meio. */
async function setDice(page, values) {
  await page.evaluate((values) => {
    window.__cbB6Orig ??= CONFIG.Dice.randomUniform;
    const queue = [...values];
    window.__cbB6Calls = 0;
    CONFIG.Dice.randomUniform = () => {
      window.__cbB6Calls += 1;
      const next = queue.shift();
      if (!next) return 0.5;
      const [v, faces] = next;
      return 1 - (v - 0.5) / faces;
    };
  }, values);
}

async function restoreDice(page) {
  await page.evaluate(() => {
    if (window.__cbB6Orig) CONFIG.Dice.randomUniform = window.__cbB6Orig;
    delete window.__cbB6Orig;
  });
}

/** Conta chamadas ao gerador de dados do Foundry (para provar que nada rolou antes do clique). */
async function countDice(page) {
  await page.evaluate(() => {
    window.__cbB6Count = 0;
    const orig = CONFIG.Dice.randomUniform;
    window.__cbB6Wrapped = orig;
    CONFIG.Dice.randomUniform = (...a) => {
      window.__cbB6Count += 1;
      return orig(...a);
    };
  });
}

const bankData = (page, bankId) => page.evaluate((id) => game.modules.get("casa-bancaria").api.storage.getBank(id), bankId);

/** Responde a decisão da janela: primeira opção dos grupos de escolha única; caixas até liberar o Confirmar. */
async function answerDecision(page, entry) {
  const groups = entry.locator("fieldset.cb-decision-group");
  const ok = entry.locator('button[data-action="cbDecide"]');
  const n = await groups.count();
  for (let i = 0; i < n; i++) {
    const g = groups.nth(i);
    if ((await g.getAttribute("data-required")) !== "1") continue;
    const radios = g.locator('input[type="radio"]');
    if (await radios.count()) {
      await radios.first().check();
      continue;
    }
    const boxes = g.locator('input[type="checkbox"]');
    const total = await boxes.count();
    for (let b = 0; b < total && !(await ok.isEnabled()); b++) await boxes.nth(b).check();
    const num = g.locator('input[type="number"]');
    if (await num.count()) await num.fill("0");
    const text = g.locator('input[type="text"]');
    if (await text.count()) await text.fill("pista");
  }
  await expect(ok).toBeEnabled();
  await ok.click();
}

test.describe.configure({ timeout: 360_000 });

test.beforeEach(async ({ gm }) => {
  await gm.evaluate(async (prefix) => {
    for (const app of [...foundry.applications.instances.values()]) {
      if (app.id?.startsWith("cb-")) await app.close({ force: true });
    }
    await game.settings.set("casa-bancaria", "banks", { schemaVersion: 1, banks: {} });
    await game.settings.set("casa-bancaria", "custom", { extraordinary: [], businesses: [], clients: [] });
    const ids = game.actors.filter((a) => a.name.startsWith(prefix)).map((a) => a.id);
    if (ids.length) await Actor.deleteDocuments(ids);
    const api = game.modules.get("casa-bancaria").api;
    api.restRunner.setRestWindowEnabled?.(true);
    api.rest.registerRestHandler(api.restRunner.runBankRest);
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

test("[E2E B6] janela do descanso: Rolar, bônus do Mestre, tabela d8 destacada, decisões, resumo e chat", async ({ gm }) => {
  // Banco aberto (nível 1) com um negócio em andamento e um caso aberto (eco previsto para este descanso).
  const bankId = await gm.evaluate(async (prefix) => {
    const api = game.modules.get("casa-bancaria").api;
    const R = api.rules;
    const actor = await Actor.create({ name: `${prefix}Fundadora`, type: "character", system: { currency: { gp: 9000 } } });
    const created = await api.storage.createBankFor(actor, { name: "Banco B6", settlement: "Porto", authorized: true });
    let bank = created.bank;
    const ctx = api.dice.makeCtx();
    const answerAll = async (b, pending) => {
      for (const p of pending ?? []) {
        if (!R.decisions.isBlockingPending(p)) continue;
        const d = R.decisions.describePending(p, ctx);
        const a = {};
        for (const g of d.groups ?? []) {
          if (g.input === "number") a[g.key] = 0;
          else if (g.required && g.multiple) a[g.key] = g.options.slice(0, g.count ?? 1).map((o) => o.value);
          else if (g.required) a[g.key] = g.options[0].value;
        }
        const r = await R.decisions.applyDecision(b, p, a, ctx);
        b = await answerAll(r.bank, r.pending);
      }
      return b;
    };
    for (let i = 0; i < 5; i++) {
      let r = await R.engine.runLongRest(bank, ctx);
      while (!r.done) {
        const answers = {};
        for (const p of r.bank.restRun.open) {
          const d = R.decisions.describePending(p, ctx);
          const a = {};
          for (const g of d.groups ?? []) {
            if (g.input === "number") a[g.key] = 0;
            else if (g.required && g.multiple) a[g.key] = g.options.slice(0, g.count ?? 1).map((o) => o.value);
            else if (g.required) a[g.key] = g.options[0].value;
          }
          answers[p.id] = a;
        }
        r = await R.engine.resumeLongRest(r.bank, answers, ctx);
      }
      bank = r.bank;
    }
    bank = R.funds.depositToVault(bank, 800, {}, ctx).bank;
    bank = R.business.setOffer(bank, "penhores", true, ctx).bank;
    bank = (await R.business.startBusiness(bank, { businessId: "penhores" }, ctx)).bank;
    const staff = bank.staff.filter((s) => s.status === "ativo");
    const context = {
      candidates: staff.map((s) => ({ staffId: s.id, name: s.name, role: s.role, extraordinaryId: s.extraordinaryId ?? null })),
      count: 2, wanted: 2, mustInclude: null, complication: { type: "calote", severity: "media" }, source: "complication",
      businessId: null, businessIds: [], loss: 40, lossPending: false
    };
    const cases = R.cases ?? (await import("/modules/casa-bancaria/scripts/rules/cases.mjs"));
    const opened = await cases.openCase(bank, { context, suspects: staff.slice(0, 2).map((s) => s.id) }, ctx);
    bank = await answerAll(opened.bank, opened.pending);
    if (bank.cases?.[0]) bank.cases[0].nextEchoAtRest = bank.clock.rest + 1;
    bank.founderPresent = false;
    await api.storage.saveBank(bank);
    await api.ui.openBank(bank.id);
    return bank.id;
  }, PREFIX);
  const before = await bankData(gm, bankId);
  expect(before.level).toBe(1);
  expect(before.businesses).toHaveLength(1);
  expect(before.cases?.filter((k) => k.status === "open")).toHaveLength(1);
  const chatBefore = await gm.evaluate(() => game.messages.size);

  // Avançar o descanso → a janela abre com a primeira rolagem esperando o clique.
  await countDice(gm);
  await closeTours(gm);
  await bankWindow(gm).locator('button[data-action="advanceRest"]').click();
  await expect(restWindow(gm)).toBeVisible();
  await expect(waitingEntry(gm)).toBeVisible();
  await gm.waitForTimeout(500);
  // Nada rolou antes do clique: nenhum dado do Foundry, nenhum cartão rolado, banco intacto, nada no chat.
  expect(await gm.evaluate(() => window.__cbB6Count)).toBe(0);
  await expect(restWindow(gm).locator(".cb-rest-roll.cb-done")).toHaveCount(0);
  await expect(restWindow(gm).locator(".cb-rest-roll.cb-waiting")).toHaveCount(1);
  await expect(restWindow(gm).locator('.cb-rest-roll.cb-waiting button[data-action="cbRoll"]')).toBeVisible();
  expect((await bankData(gm, bankId)).clock.rest).toBe(before.clock.rest);
  expect(await gm.evaluate(() => game.messages.size)).toBe(chatBefore);
  await gm.evaluate(() => { CONFIG.Dice.randomUniform = window.__cbB6Wrapped; });

  let sawBusiness = false;
  let sawComplication = false;
  let sawSecret = false;
  for (let guard = 0; guard < 40; guard++) {
    const summary = restWindow(gm).locator(".cb-rest-summary");
    if (await summary.isVisible()) break;
    const entry = waitingEntry(gm);
    await expect(entry.or(summary)).toBeVisible();
    if (await summary.isVisible()) break;
    const cls = (await entry.getAttribute("class")) ?? "";
    const id = await entry.getAttribute("data-entry");
    if (cls.includes("cb-rest-decision")) {
      await answerDecision(gm, entry);
      await expect(restWindow(gm).locator(`[data-entry="${id}"]`)).not.toHaveClass(/cb-waiting/);
      continue;
    }
    const kind = await entry.getAttribute("data-kind");
    const checkType = await entry.getAttribute("data-check-type");
    if (cls.includes("cb-secret")) {
      sawSecret = true;
      await expect(entry.locator(".cb-rest-badge-secret")).toBeVisible();
    }
    if (kind === "check" && checkType === "business" && !sawBusiness) {
      sawBusiness = true;
      // Fundador ausente: o gerente testa, e o Mestre soma +2. O d20 faz o teste falhar por 1.
      await expect(entry.locator(".cb-rest-label")).toContainText("gerente testa");
      const dc = Number((await entry.locator(".cb-rest-dc").textContent()).replace(/\D/g, ""));
      const bonusText = (await entry.locator(".cb-rest-parts-total strong").textContent().catch(() => "+0")) ?? "+0";
      const bonus = Number(bonusText.replace("−", "-").replace("+", ""));
      await expect(entry.locator('input[name="extra"]')).toBeVisible();
      await entry.locator('input[name="extra"]').fill("2");
      await entry.locator('input[name="reason"]').fill("Ajuda do bardo");
      const die = Math.min(20, Math.max(1, dc - 1 - bonus - 2));
      await setDice(gm, [[die, 20]]);
      await entry.locator('button[data-action="cbRoll"]').click();
      const done = restWindow(gm).locator(`[data-entry="${id}"]`);
      await expect(done).toHaveClass(/cb-done/);
      await expect(done.locator(".cb-rest-die").first()).toHaveText(String(die));
      await expect(done.locator(".cb-rest-total")).toHaveText(String(die + bonus + 2));
      await expect(done.locator(".cb-rest-math")).toContainText("Ajuda do bardo");
      await expect(done.locator(".cb-rest-outcome")).toContainText(die + bonus + 2 >= dc ? "Sucesso" : "Falha");
      continue;
    }
    if (kind === "complication-type") {
      sawComplication = true;
      // Tabela d8 inteira: 8 linhas × 3 graus; a linha sorteada (1 = Calote) fica destacada.
      await expect(entry.locator("tr.cb-rest-row")).toHaveCount(8);
      await expect(entry.locator("td.cb-rest-grade")).toHaveCount(24);
      await expect(entry.locator("tr.cb-hit")).toHaveCount(0);
      await setDice(gm, [[1, 8]]);
      await entry.locator('button[data-action="cbRoll"]').click();
      const done = restWindow(gm).locator(`[data-entry="${id}"]`);
      await expect(done.locator("tr.cb-hit")).toHaveCount(1);
      await expect(done.locator("tr.cb-hit")).toHaveAttribute("data-row", "0");
      await expect(done.locator("tr.cb-hit")).toContainText("Calote");
      continue;
    }
    await setDice(gm, []);
    await entry.locator('button[data-action="cbRoll"]').click();
    await expect(restWindow(gm).locator(`[data-entry="${id}"]`)).toHaveClass(/cb-done/);
  }
  expect(sawBusiness).toBe(true);
  expect(sawComplication).toBe(true);
  expect(sawSecret).toBe(true);

  // Efeitos aplicados aparecem na janela; resumo com antes × depois.
  const summary = restWindow(gm).locator(".cb-rest-summary");
  await expect(summary).toBeVisible();
  await expect(summary).toContainText(`Resumo do descanso nº ${before.clock.rest + 1}`);
  await expect(summary).toContainText("Ouro do fundador no cofre");
  await expect(summary).toContainText("Penhores");
  await expect(summary).toContainText("Suspeitos e casos");
  await expect(summary).toContainText("Vagas abertas");
  await expect(summary).toContainText("Bônus do Mestre");
  await expect(restWindow(gm).locator(".cb-rest-effects li").first()).toBeVisible();
  const after = await bankData(gm, bankId);
  expect(after.clock.rest).toBe(before.clock.rest + 1);
  expect(after.restRun ?? null).toBeNull();

  // Confirmar e enviar ao chat: um cartão novo (sussurrado ao Mestre) e a janela fecha.
  await summary.locator('button[data-action="cbSend"]').click();
  await expect(restWindow(gm)).toHaveCount(0);
  await expect.poll(() => gm.evaluate(() => game.messages.size)).toBe(chatBefore + 1);
  const card = await gm.evaluate(() => {
    const m = game.messages.contents.at(-1);
    return { content: m.content, whisper: m.whisper.length, rolls: m.rolls.length };
  });
  expect(card.content).toContain(`Banco B6 — descanso longo nº ${before.clock.rest + 1}`);
  expect(card.content).toContain("Bônus do Mestre");
  expect(card.whisper).toBeGreaterThan(0);
  expect(card.rolls).toBeGreaterThan(0);

  expect(gm.moduleErrors()).toEqual([]);
});

test("[E2E B6] fechar a janela no meio deixa o descanso parado; reabrir continua de onde parou", async ({ gm }) => {
  // Banco aberto, d6 de assalto aleatório neste descanso (fim do ciclo de 7).
  const bankId = await gm.evaluate(async (prefix) => {
    const api = game.modules.get("casa-bancaria").api;
    const R = api.rules;
    const actor = await Actor.create({ name: `${prefix}Fundador`, type: "character", system: { currency: { gp: 9000 } } });
    const created = await api.storage.createBankFor(actor, { name: "Banco B6b", settlement: "Porto", authorized: true });
    let bank = created.bank;
    const ctx = api.dice.makeCtx();
    for (let i = 0; i < 5; i++) {
      let r = await R.engine.runLongRest(bank, ctx);
      while (!r.done) {
        const answers = {};
        for (const p of r.bank.restRun.open) answers[p.id] = { choice: p.options?.[0]?.id ?? "narrate" };
        r = await R.engine.resumeLongRest(r.bank, answers, ctx);
      }
      bank = r.bank;
    }
    // Chega à véspera do fim do ciclo de 7 sem rolar nada (só o relógio).
    while (!R.clock.isCycleBoundary({ ...bank, clock: { ...bank.clock, rest: bank.clock.rest + 1 } }, 7)) {
      bank = R.clock.advanceRest(bank).bank;
    }
    await api.storage.saveBank(bank);
    await api.ui.openBank(bank.id);
    return bank.id;
  }, PREFIX);
  const before = await bankData(gm, bankId);

  // O d6 de assalto aleatório mostra as 6 faces; sai 1 (assalto) → decisão "Assalto" dentro da janela.
  await closeTours(gm);
  await bankWindow(gm).locator('button[data-action="advanceRest"]').click();
  const d6 = waitingEntry(gm);
  await expect(d6).toHaveAttribute("data-kind", "random-assault");
  await expect(d6.locator("tr.cb-rest-row")).toHaveCount(6);
  // D-401b: com um "Rolar" esperando, o X pergunta "Fechar o descanso?"; "Não" mantém a janela.
  await restWindow(gm).locator('button.header-control[data-action="close"]').click();
  const ask = gm.locator(".application.dialog", { hasText: "Fechar o descanso?" }).last();
  await expect(ask).toBeVisible();
  await ask.locator('button[data-action="no"]').click();
  await expect(ask).toHaveCount(0);
  await expect(restWindow(gm)).toBeVisible();
  await expect(waitingEntry(gm)).toHaveAttribute("data-kind", "random-assault");
  await setDice(gm, [[1, 6]]);
  await d6.locator('button[data-action="cbRoll"]').click();
  await expect(restWindow(gm).locator(".cb-rest-roll.cb-done tr.cb-hit")).toHaveAttribute("data-row", "0");
  const decision = waitingEntry(gm);
  await expect(decision).toHaveAttribute("data-kind", "resolve-assault");
  // Fechar: o descanso fica parado (já gravado), com a decisão aberta.
  await restWindow(gm).locator('button.header-control[data-action="close"]').click();
  await expect(restWindow(gm)).toHaveCount(0);
  await expect.poll(async () => (await bankData(gm, bankId)).restRun?.open?.length ?? 0).toBe(1);
  expect((await bankData(gm, bankId)).clock.rest).toBe(before.clock.rest + 1);

  // Reabrir pelo botão continua na mesma decisão; escolher "narrar" termina o descanso.
  await closeTours(gm);
  await bankWindow(gm).locator('button[data-action="advanceRest"]').click();
  const again = waitingEntry(gm);
  await expect(again).toHaveAttribute("data-kind", "resolve-assault");
  const narrate = again.locator("label.cb-choice", { hasText: /narr/i }).locator("input");
  if (await narrate.count()) await narrate.first().check();
  else await again.locator('input[type="radio"]').first().check();
  await again.locator('button[data-action="cbDecide"]').click();
  for (let guard = 0; guard < 20; guard++) {
    const summary = restWindow(gm).locator(".cb-rest-summary");
    const entry = waitingEntry(gm);
    await expect(entry.or(summary)).toBeVisible();
    if (await summary.isVisible()) break;
    if (((await entry.getAttribute("class")) ?? "").includes("cb-rest-decision")) await answerDecision(gm, entry);
    else await entry.locator('button[data-action="cbRoll"]').click();
  }
  const summary = restWindow(gm).locator(".cb-rest-summary");
  await expect(summary).toBeVisible();
  await expect(summary).toContainText(/antes/i);
  // Fechar sem enviar: nada no chat.
  const chatBefore = await gm.evaluate(() => game.messages.size);
  await summary.locator('button[data-action="cbCloseSummary"]').click();
  await expect(restWindow(gm)).toHaveCount(0);
  expect(await gm.evaluate(() => game.messages.size)).toBe(chatBefore);
  expect((await bankData(gm, bankId)).restRun ?? null).toBeNull();
  expect(gm.moduleErrors()).toEqual([]);
});
