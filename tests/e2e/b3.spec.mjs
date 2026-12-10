// B3 (pedido v1.1): jogadores donos de banco. Dois navegadores: o Mestre (fixture `gm`) e uma jogadora dona da ficha
// do fundador. Ela abre SÓ o próprio banco, age (contratar, comprar, iniciar negócio) — o Mestre grava —, não
// consegue o que é do Mestre, pede o descanso longo (o Mestre confirma), rola o teste dela na janela espelhada e
// não vê NENHUM segredo nas telas (culpado, d6 secreto, descanso parado; confiança nos jogadores — D-420). Sem Mestre: botões desligados.
import { test, expect } from "./fixtures.mjs";
import { joinAsUser } from "./foundry-harness.mjs";

const PREFIX = "CBB3 ";
const PLAYER = "CBB3 Jogadora";
const bankWindow = (page) => page.locator(".cb-bank-app").first();
const restWindow = (page) => page.locator(".cb-rest-window").first();
const dialog = (page) => page.locator("dialog.cb-dialog[open]").last();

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
  await bankWindow(page).locator(`nav.tabs a[data-tab="${id}"]`).click();
  await expect(bankWindow(page).locator(`section.tab[data-tab="${id}"]`)).toHaveClass(/active/);
}

/** Próximos dados do Foundry no navegador do MESTRE (é lá que as rolagens acontecem). [resultado, faces]. */
async function setDice(page, values) {
  await page.evaluate((values) => {
    window.__cbB3Orig ??= CONFIG.Dice.randomUniform;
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
    if (window.__cbB3Orig) CONFIG.Dice.randomUniform = window.__cbB3Orig;
    delete window.__cbB3Orig;
  });
}

const bankData = (page, bankId) => page.evaluate((id) => game.modules.get("casa-bancaria").api.storage.getBank(id), bankId);
const sheetGold = (page, actorId) => page.evaluate((id) => game.modules.get("casa-bancaria").api.actors.actorGold(game.actors.get(id)), actorId);

/**
 * Tudo o que a jogadora pode ver na tela: janelas do módulo (todas as abas, mesmo as escondidas), diálogos,
 * avisos e as mensagens do chat visíveis para ela. Confiança nos jogadores (D-420): o segredo é só na interface.
 */
const screenText = (page) => page.evaluate(() => [
  ...[...document.querySelectorAll(".cb-bank-app, .cb-rest-window, #cb-bank-list, dialog[open], #notifications")].map((el) => el.textContent),
  // Mensagem sussurrada ao Mestre com rolagens aparece para todos como "rolagem privada", sem o conteúdo.
  ...game.messages.contents.filter((m) => m.isContentVisible).map((m) => m.content),
  ...[...document.querySelectorAll("#chat-log, .chat-log")].map((el) => el.textContent)
].join("\n"));

/** Marcas dos segredos do Mestre (selo da aba Casos, d6 secreto, culpado, d6 de eco, pendências secretas). */
const SECRET_MARKS = /Só você vê|d6 secreto|o culpado é|Culpado:|d6 de eco|eco \(d6 =|Segredo do Mestre/;

test.describe.configure({ timeout: 480_000 });
test.use({ actionTimeout: 30_000 });

/** Mundo: jogadora (papel Jogador) dona da ficha da fundadora; banco dela aberto, com negócio em oferta e um caso. */
async function seed(gm, { withCaseHelpers = false, levelTwo = false } = {}) {
  return gm.evaluate(async ([prefix, playerName, withCaseHelpers, levelTwo]) => {
    for (const app of [...foundry.applications.instances.values()]) {
      if (app.id?.startsWith("cb-")) await app.close({ force: true });
    }
    await game.settings.set("casa-bancaria", "banks", { schemaVersion: 2, banks: {} });
    await game.settings.set("casa-bancaria", "custom", { extraordinary: [], businesses: [], clients: [] });
    await game.settings.set("casa-bancaria", "autoRestPrompt", true);
    const old = game.actors.filter((a) => a.name.startsWith(prefix)).map((a) => a.id);
    if (old.length) await Actor.deleteDocuments(old);
    let player = game.users.getName(playerName);
    if (!player) player = await User.create({ name: playerName, role: CONST.USER_ROLES.PLAYER, password: "" });
    const api = game.modules.get("casa-bancaria").api;
    api.restRunner.setRestWindowEnabled(true);
    api.rest.registerRestHandler(api.restRunner.runBankRest);
    const R = api.rules;
    const actor = await Actor.create({
      name: `${prefix}Fundadora`, type: "character",
      system: { currency: { gp: 9000 }, abilities: { int: { value: 16 } } },
      ownership: { default: 0, [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER }
    });
    const other = await Actor.create({ name: `${prefix}Outro`, type: "character", system: { currency: { gp: 9000 } } });
    const created = await api.storage.createBankFor(actor, { name: "Banco B3", settlement: "Porto", authorized: true });
    await api.storage.createBankFor(other, { name: "Banco do Outro", settlement: "Vila", authorized: true });
    let bank = created.bank;
    const ctx = { ...api.dice.makeCtx(), roller: async () => ({ total: 6 }) };
    const answers = (pending) => {
      const out = {};
      for (const p of pending) {
        const d = R.decisions.describePending(p, ctx);
        const a = {};
        for (const g of d.groups ?? []) {
          if (g.input === "number") a[g.key] = 0;
          else if (g.required && g.multiple) a[g.key] = g.options.slice(0, g.count ?? 1).map((o) => o.value);
          else if (g.required) a[g.key] = g.options[0].value;
        }
        out[p.id] = a;
      }
      return out;
    };
    const advance = async () => {
      let r = await R.engine.runLongRest(bank, ctx);
      while (!r.done) r = await R.engine.resumeLongRest(r.bank, answers(r.bank.restRun.open), ctx);
      bank = r.bank;
    };
    for (let i = 0; i < 5; i++) await advance();
    if (levelTwo) {
      bank = R.construction.startLevelUpgrade(bank, ctx, { source: "external" }).bank;
      for (let i = 0; i < 7; i++) await advance();
      bank = R.business.setOffer(bank, "mercadoria-sem-procedencia", true, ctx).bank;
    }
    bank = R.funds.depositToVault(bank, 800, {}, ctx).bank;
    bank = R.business.setOffer(bank, "penhores", true, ctx).bank;
    // Caso aberto: d6 secreto = 4 (há culpado); o Mestre escolhe o primeiro suspeito. Eco previsto para o próximo descanso.
    const staff = bank.staff.filter((s) => s.status === "ativo");
    if (withCaseHelpers) {
      const pay = { source: "external" };
      bank = R.staff.hireStaff(bank, { role: "investigador", extraordinaryId: "oraculo-cego" }, ctx, pay).bank;
      bank = R.staff.hireStaff(bank, { role: "guarda", extraordinaryId: "sentinela-de-olhos-multiplos" }, ctx, pay).bank;
    }
    const context = {
      candidates: staff.map((s) => ({ staffId: s.id, name: s.name, role: s.role, extraordinaryId: s.extraordinaryId ?? null })),
      count: 2, wanted: 2, mustInclude: null, complication: { type: "calote", severity: "media" }, source: "complication",
      businessId: null, businessIds: [], loss: 40, lossPending: false
    };
    const caseCtx = { ...ctx, roller: async () => ({ total: 4 }) };
    const opened = await R.cases.openCase(bank, { context, suspects: staff.slice(0, 2).map((s) => s.id) }, caseCtx);
    const culpritId = staff[0].id;
    const answer = {};
    for (const g of opened.pending[0].context.groups) if (g.key === "culprit") answer.culprit = culpritId;
    bank = R.cases.setupCase(opened.bank, opened.caseId, answer, ctx).bank;
    bank.cases[0].nextEchoAtRest = bank.clock.rest + 1;
    bank.founderPresent = true;
    bank.modules.push("cobradores-de-dividas");
    await api.storage.saveBank(bank);
    return {
      bankId: bank.id, otherId: Object.values(api.storage.getBanks()).find((b) => b.name === "Banco do Outro").id,
      actorId: actor.id, playerId: player.id, culpritId, innocentId: staff[1].id, rest: bank.clock.rest
    };
  }, [PREFIX, PLAYER, withCaseHelpers, levelTwo]);
}

/**
 * Dois navegadores ao mesmo tempo: o desenho do mapa (WebGL por software no teste) ocupa cada página ~0,7 s por
 * quadro e tudo fica lento. O mapa não é usado aqui: paramos o desenho nas duas páginas (e religamos no Mestre ao fim).
 */
const pauseCanvas = (page) => page.evaluate(() => canvas?.app?.ticker?.stop());
const resumeCanvas = (page) => page.evaluate(() => canvas?.app?.ticker?.start()).catch(() => {});

async function playerPage(browser) {
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}\n${e.stack ?? ""}`));
  page.moduleErrors = () => errors.filter((e) => /casa-bancaria|cb-/i.test(e));
  await joinAsUser(page, PLAYER);
  await pauseCanvas(page);
  await closeTours(page);
  return { page, context };
}

/** Nenhum segredo nas telas da jogadora (o banco gravado tem tudo — D-420 — mas a interface não mostra). */
async function expectNoSecrets(page, { culpritId }) {
  const text = await screenText(page);
  expect(text.length).toBeGreaterThan(0);
  expect(text).not.toMatch(SECRET_MARKS);
  // A visão do banco que as telas da jogadora usam não tem o culpado.
  const view = await page.evaluate(() => Object.values(game.modules.get("casa-bancaria").api.storage.getBanks()));
  for (const b of view) for (const k of b.cases ?? []) expect(k.culprit?.staffId ?? null).not.toBe(culpritId);
}

test("[E2E B3] jogadora dona: só o próprio banco, ações pelo Mestre, nada do Mestre, descanso confirmado e espelhado, sem segredos", async ({ gm, browser }) => {
  const seeded = await seed(gm);
  await pauseCanvas(gm);
  const { bankId, otherId, actorId, culpritId } = seeded;
  // O Mestre vê o segredo na aba Casos (controle: as marcas procuradas na jogadora existem de verdade).
  const gmView = await bankData(gm, bankId);
  expect(gmView.cases[0].culprit.staffId).toBe(culpritId);
  await gm.evaluate((id) => game.modules.get("casa-bancaria").api.ui.openBank(id, { tab: "casos" }), bankId);
  await expect(bankWindow(gm).locator(".cb-secret-box")).toContainText("Culpado:");
  expect(await screenText(gm)).toMatch(SECRET_MARKS);
  await gm.evaluate(() => foundry.applications.instances.get([...foundry.applications.instances.keys()].find((k) => k.startsWith("cb-bank-")))?.close());

  const { page: pl, context } = await playerPage(browser);
  try {
    // --- Só o próprio banco --------------------------------------------------------------------------------
    const visible = await pl.evaluate(() => game.modules.get("casa-bancaria").api.remote.ownedBanks().map((b) => b.name));
    expect(visible).toEqual(["Banco B3"]);
    expect(await pl.evaluate((id) => game.modules.get("casa-bancaria").api.ui.openBank(id) === null, otherId)).toBe(true);
    await expect(pl.locator(".cb-bank-app")).toHaveCount(0);
    // Botão na aba Atores (só aparece para quem é dono de banco): com um banco só, abre direto a janela.
    await pl.evaluate(() => { ui.sidebar.expand(); ui.sidebar.changeTab("actors", "primary"); });
    await expect(pl.locator("#actors .cb-directory-button")).toBeVisible();
    await closeTours(pl);
    await pl.locator("#actors .cb-directory-button").click();
    await expect(bankWindow(pl)).toBeVisible();
    await expect(bankWindow(pl).locator(".cb-bank-header h2")).toHaveText("Banco B3");
    await expect(bankWindow(pl).locator(".cb-player-banner")).toContainText("dono deste banco");
    // Sem aba Mestre e sem botões do Mestre.
    await expect(bankWindow(pl).locator('nav.tabs a[data-tab="mestre"]')).toHaveCount(0);
    for (const action of ["deleteBank", "narratedAssault", "abortRest", "toggleOffer", "removeStaff", "presentClient", "closeCase", "adjustDeposit", "restPlan"]) {
      await expect(bankWindow(pl).locator(`[data-action="${action}"]`)).toHaveCount(0);
    }
    // Aba Casos sem segredo (o Mestre vê "Só você vê").
    await tab(pl, "casos");
    await expect(bankWindow(pl).locator(".cb-case")).toHaveCount(1);
    await expect(bankWindow(pl).locator(".cb-secret-box")).toHaveCount(0);
    await expectNoSecrets(pl, seeded);

    // --- Contratar (pago da ficha): diálogo na jogadora, gravado pelo Mestre ----------------------------------
    const gold0 = await sheetGold(gm, actorId);
    await tab(pl, "equipe");
    const staffBefore = (await bankData(gm, bankId)).staff.length;
    await bankWindow(pl).locator('button[data-action="hire"]').click();
    let d = dialog(pl);
    await d.locator("select[name=role]").selectOption("guarda");
    await d.locator("select[name=tier]").selectOption("experiente");
    await d.locator("select[name=source]").selectOption("ficha");
    await confirm(pl);
    await expect.poll(async () => (await bankData(gm, bankId)).staff.length).toBe(staffBefore + 1);
    const hired = (await bankData(gm, bankId)).staff.at(-1);
    expect(hired.role).toBe("guarda");
    const hireCost = await gm.evaluate(() => game.modules.get("casa-bancaria").api.rules.staff.hireQuote({ role: "guarda", tier: "experiente" }, game.modules.get("casa-bancaria").api.dice.makeCtx()).cost);
    await expect.poll(() => sheetGold(gm, actorId)).toBe(gold0 - hireCost);
    // A janela da jogadora se atualiza sozinha.
    await expect(bankWindow(pl).locator(".cb-staff-row")).toHaveCount(staffBefore + 1);

    // --- Comprar uma defesa (pago do cofre: saldo do fundador 800) ---------------------------------------------
    await tab(pl, "cofre");
    await bankWindow(pl).locator('button[data-action="buyDefense"][data-defense-id="fechadura-de-ferro"]').click();
    d = dialog(pl);
    await d.locator("select[name=source]").selectOption("cofre");
    await confirm(pl);
    await expect.poll(async () => (await bankData(gm, bankId)).construction.some((w) => w.kind === "defense")).toBe(true);
    expect((await bankData(gm, bankId)).funds.founder).toBe(800 - 100);

    // --- Iniciar negócio (o Mestre marcou "em oferta") -----------------------------------------------------------
    const gold1 = await sheetGold(gm, actorId);
    await tab(pl, "negocios");
    await bankWindow(pl).locator('.cb-business-row[data-business-id="penhores"] button[data-action="startBusiness"]').click();
    d = dialog(pl);
    await expect(d.locator(".cb-quote")).toContainText("Folha");
    await expect(d.locator('input[name="gmApproved"]')).toHaveCount(0);
    await d.locator('input[name="topUp"]').check().catch(() => {});
    await confirm(pl);
    await expect.poll(async () => (await bankData(gm, bankId)).businesses.map((b) => b.businessId)).toEqual(["penhores"]);
    const afterBusiness = await bankData(gm, bankId);
    // Capital + folha saem do saldo no cofre e, o que faltar, da ficha (D-289): a soma bate.
    const paid = (700 - afterBusiness.funds.founder) + (gold1 - (await sheetGold(gm, actorId)));
    const quote = afterBusiness.ledger.filter((l) => /penhores|Penhores/i.test(l.text ?? "")).reduce((s, l) => s - (l.amount ?? 0), 0);
    expect(paid).toBeGreaterThan(0);
    expect(quote === 0 || paid === quote).toBe(true);
    await expect(bankWindow(pl).locator(".cb-running")).toContainText("Penhores");

    // --- O que é do Mestre: recusado mesmo pela API -------------------------------------------------------------
    const refused = await pl.evaluate(async ([bankId, otherId]) => {
      const gmUser = game.users.activeGM;
      const ask = (data) => gmUser.query("casa-bancaria.op", data);
      const api = game.modules.get("casa-bancaria").api;
      let save = null;
      try {
        await api.storage.saveBank(api.storage.getBank(bankId));
      } catch (err) {
        save = err.code ?? err.message;
      }
      return {
        adjust: await ask({ bankId, exec: "adjustDeposit", args: { kind: "founder", delta: 5000 } }),
        offer: await ask({ bankId, exec: "toggleOffer", args: { businessId: "penhores" } }),
        accuse: await ask({ bankId, exec: "accuse", args: {} }),
        proto: await ask({ bankId, exec: "constructor", args: {} }),
        otherBank: await ask({ bankId: otherId, exec: "addItem", args: { name: "Rubi", value: 10 } }),
        otherSheet: await ask({ bankId, exec: "withdraw", args: { amount: 1, actorId: game.actors.find((a) => a.name === "CBB3 Outro")?.id ?? "x" } }),
        save
      };
    }, [bankId, otherId]);
    expect(refused.adjust.ok).toBe(false);
    expect(refused.offer.ok).toBe(false);
    expect(refused.accuse.ok).toBe(false);
    expect(refused.proto.ok).toBe(false);
    expect(refused.otherBank).toEqual({ ok: false, error: "Você não é dono deste banco." });
    expect(refused.otherSheet.ok).toBe(false);
    expect(refused.save).toBe("GM_ONLY");
    expect((await bankData(gm, otherId)).funds.items).toHaveLength(0);

    // --- Descanso: a jogadora pede; o Mestre confirma; janela espelhada; ela rola o teste dela ---------------
    await gm.evaluate(() => {
      for (const app of [...foundry.applications.instances.values()]) if (app.id?.startsWith("cb-bank-")) app.close({ force: true });
    });
    await tab(pl, "resumo");
    await bankWindow(pl).locator('button[data-action="advanceRest"]').click();
    const ask = gm.locator("dialog.cb-rest-request-dialog[open]");
    await expect(ask).toContainText(PLAYER);
    await closeTours(gm);
    await ask.locator('button[data-action="yes"]').click();
    await expect(restWindow(gm)).toBeVisible();
    await expect(restWindow(pl)).toBeVisible();

    const goldBeforeRest = await sheetGold(gm, actorId);
    const depositWhileResting = await pl.evaluate(([id, founder]) =>
      game.modules.get("casa-bancaria").api.remote.requestOp(id, "Depósito", "deposit", {
        contributors: [{ actorId: founder, amount: 25 }]
      }), [bankId, actorId]);
    expect(depositWhileResting).toBeNull();
    await expect(pl.locator("#notifications")).toContainText("ação ou descanso em andamento");
    expect(await sheetGold(gm, actorId)).toBe(goldBeforeRest);

    // Rolagens do Mestre até o teste da fundadora (a secreta aparece escondida para a jogadora). d6 de assalto = 6
    // (nada); o resto, dados do meio (o d6 de eco = 3: com culpado há eco — fica só com o Mestre).
    const ownCard = restWindow(gm).locator('.cb-rest-roll.cb-waiting[data-check-type="business"]');
    let sawSecret = false;
    for (let i = 0; i < 20 && !(await ownCard.count()); i++) {
      const waiting = restWindow(gm).locator(".cb-rest-entry.cb-waiting").first();
      if (await waiting.count()) {
        if ((await waiting.getAttribute("data-check-type")) === "business") break;
        const kind = await waiting.getAttribute("data-kind");
        if (kind === "business-roller") {
          const choice = restWindow(pl).locator('.cb-rest-decision.cb-waiting[data-kind="business-roller"]');
          await expect(choice).toContainText("Gerente (+4)");
          await choice.getByText(/Fundador \(/).click();
          await choice.locator('button[data-action="cbDecide"]').click();
          continue;
        }
        if (await waiting.locator(".cb-rest-badge-secret").count()) {
          sawSecret = true;
          await expect(restWindow(pl).locator(`[data-entry="${await waiting.getAttribute("data-entry")}"] .cb-rest-hidden`)).toBeVisible();
          await expect(restWindow(pl).locator(`[data-entry="${await waiting.getAttribute("data-entry")}"] button[data-action="cbRoll"]`)).toHaveCount(0);
        }
        const faces = { "random-assault": [[6, 6]], "case-echo-check": [[3, 6]], "case-echo": [[2, 6]] };
        await setDice(gm, faces[kind] ?? []);
        await closeTours(gm);
        await waiting.locator('button[data-action="cbRoll"], button[data-action="cbDecide"]').first().click();
      }
      await gm.waitForTimeout(400);
    }
    expect(sawSecret).toBe(true);
    await expect(ownCard).toHaveCount(1);
    // Com o d6 secreto já rolado no Mestre, a janela espelhada da jogadora não mostra nada dele.
    await expectNoSecrets(pl, seeded);
    await expect(restWindow(gm).locator('[data-kind="case-echo"]')).toHaveClass(/cb-secret/);
    await expect(restWindow(pl).locator('[data-kind="case-echo"]')).toHaveCount(0);
    await expect(restWindow(pl)).toContainText("Clima ruim");
    await expect(ownCard.locator(".cb-rest-owner")).toContainText(`${PREFIX}Fundadora`);
    // A jogadora propõe um bônus. O Clima ruim continua impondo desvantagem até o Mestre confirmar.
    const mirrorCard = restWindow(pl).locator('.cb-rest-roll.cb-waiting[data-check-type="business"]');
    await expect(mirrorCard.locator('button[data-action="cbRoll"]')).toBeEnabled();
    await expect(mirrorCard.locator(".cb-rest-mode-preview")).toContainText("Desvantagem");
    await mirrorCard.locator('input[name="advantage"]').check();
    await expect(mirrorCard.locator(".cb-rest-mode-preview")).toContainText("Normal");
    await mirrorCard.locator('input[name="advantage"]').uncheck();
    await mirrorCard.locator('input[name="extra"]').fill("2");
    const bonus = Number((await ownCard.locator(".cb-rest-parts-total strong").textContent()).replace("−", "-"));
    const die = 10 - 1 - bonus - 2;
    await setDice(gm, [[20, 20], [die, 20], [1, 8]]);
    await mirrorCard.locator('button[data-action="cbRoll"]').click();
    await expect(ownCard).toContainText("Ajustes enviados");
    await expect(ownCard.locator('input[name="extra"]')).toHaveValue("2");
    await expect(ownCard.locator(".cb-rest-mode-preview")).toContainText("Desvantagem");
    await ownCard.getByRole("button", { name: "Confirmar e rolar" }).click();
    await expect(restWindow(gm).locator('.cb-rest-roll.cb-done[data-check-type="business"]')).toHaveCount(1);
    const check = restWindow(pl).locator('.cb-rest-roll.cb-done[data-check-type="business"]');
    await expect(check.locator(".cb-rest-total")).toHaveText("9");
    await expect(check.locator(".cb-rest-die")).toHaveCount(2);

    // A jogadora rola o d8 público e escolhe o módulo que anula o Calote leve.
    await restWindow(pl).locator('.cb-rest-roll.cb-waiting[data-kind="complication-type"] button[data-action="cbRoll"]').click();
    const mitigation = restWindow(pl).locator('.cb-rest-decision.cb-waiting[data-kind="complication-choice"]');
    await mitigation.getByText(/Cobradores de Dívidas/i).click();
    await mitigation.locator('button[data-action="cbDecide"]').click();
    await expect(restWindow(gm)).toContainText(/Cobradores de Dívidas/i);

    // O resto do descanso (se houver mais rolagens) é do Mestre; depois o resumo nos dois.
    for (let i = 0; i < 10; i++) {
      if (await restWindow(gm).locator(".cb-rest-summary").count()) break;
      const waiting = restWindow(gm).locator('.cb-rest-entry.cb-waiting button[data-action="cbRoll"], .cb-rest-entry.cb-waiting button[data-action="cbDecide"], .cb-rest-entry.cb-waiting button[data-action="cbLater"]').first();
      await setDice(gm, []);
      if (await waiting.count()) await waiting.click();
      await gm.waitForTimeout(400);
    }
    await expect(restWindow(gm).locator(".cb-rest-summary")).toBeVisible();
    await expect(restWindow(pl).locator(".cb-rest-summary")).toBeVisible();
    await expect(restWindow(pl).locator('button[data-action="cbSend"]')).toHaveCount(0);
    const secretRolls = await restWindow(gm).locator(".cb-rest-roll.cb-done.cb-secret").count();
    expect(secretRolls).toBeGreaterThan(0);
    const messagesBefore = await gm.evaluate(() => game.messages.size);
    await restWindow(gm).locator('button[data-action="cbSend"]').click();
    await expect(restWindow(gm)).toHaveCount(0);
    await expect.poll(() => gm.evaluate(() => game.messages.size)).toBeGreaterThan(messagesBefore);
    // O cartão vai sussurrado ao Mestre com tudo, inclusive as rolagens secretas (D-407; confiança — D-420)...
    const card = await gm.evaluate((n) => {
      const m = game.messages.contents.at(-1);
      return { whisper: m.whisper, gmIds: game.users.filter((u) => u.isGM).map((u) => u.id), rolls: m.rolls.length, id: m.id };
    }, messagesBefore);
    expect(card.whisper.sort()).toEqual(card.gmIds.sort());
    expect(card.rolls).toBeGreaterThanOrEqual(secretRolls + 1);
    // ...e a jogadora não vê o conteúdo dele (no chat dela é só uma "rolagem privada").
    await expect.poll(() => pl.evaluate((id) => game.messages.get(id)?.isContentVisible ?? null, card.id)).toBe(false);
    await expect(restWindow(pl).locator(".cb-rest-status")).toContainText("O descanso terminou");
    const after = await bankData(gm, bankId);
    expect(after.clock.rest).toBe(seeded.rest + 1);
    expect(after.businesses[0]).toMatchObject({ progress: 0, losses: { accrued: 0 } });
    expect(after.cooldowns["module:cobradores-de-dividas"]).toBe(after.clock.rest);
    // O d6 de eco aconteceu (secreto) e ficou só com o Mestre.
    expect(after.cases[0].echoes.length).toBeGreaterThan(0);

    // --- Nenhum segredo chegou à jogadora (nem no chat) ----------------------------------------------------------
    await pl.waitForTimeout(500);
    await expectNoSecrets(pl, seeded);
    expect(pl.moduleErrors()).toEqual([]);
    expect(gm.moduleErrors()).toEqual([]);
  } finally {
    await restoreDice(gm).catch(() => {});
    await resumeCanvas(gm);
    await context.close();
  }
});

test("[E2E B3] [R-EXT-61] [R-EXT-72] dona escolhe o vigiado e faz a pergunta pública ao Oráculo", async ({ gm, browser }) => {
  const seeded = await seed(gm, { withCaseHelpers: true });
  const { bankId, actorId, playerId, innocentId, culpritId } = seeded;
  await pauseCanvas(gm);
  const { page: pl, context } = await playerPage(browser);
  try {
    await pl.evaluate((id) => game.modules.get("casa-bancaria").api.ui.openBank(id), bankId);
    await expect(bankWindow(pl)).toBeVisible();
    await tab(pl, "casos");
    const kase = bankWindow(pl).locator(".cb-case").first();
    const watch = kase.getByRole("button", { name: "Vigiar (Sentinela)" });
    const oracle = kase.getByRole("button", { name: "Oráculo", exact: true });

    await watch.click();
    await dialog(pl).locator('select[name="staffId"]').selectOption(innocentId);
    await confirm(pl);
    await expect.poll(async () => (await bankData(gm, bankId)).cases[0].watch?.staffId).toBe(innocentId);
    await expect(kase.locator(`[data-staff-id="${innocentId}"]`)).toContainText("vigiado");

    await oracle.click();
    await dialog(pl).locator('select[name="staffId"]').selectOption(innocentId);
    await confirm(pl);
    await expect(pl.locator("#notifications")).toContainText("NÃO é o culpado");
    await expect(kase).toContainText("NÃO é o culpado");
    await expect(oracle).toBeDisabled();
    const after = (await bankData(gm, bankId)).cases[0];
    expect(after.oracle).toMatchObject({ staffId: innocentId, answer: false });
    expect(after.culprit.staffId).toBe(culpritId);
    await expectNoSecrets(pl, seeded);

    await watch.click();
    await dialog(pl).locator('select[name="staffId"]').selectOption("");
    await confirm(pl);
    await expect.poll(async () => (await bankData(gm, bankId)).cases[0].watch).toBeNull();
    await gm.evaluate(([actor, owner]) => game.actors.get(actor).update({
      [`ownership.${owner}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER
    }), [actorId, playerId]);
    await expect(bankWindow(pl)).toHaveCount(0);
    expect(pl.moduleErrors()).toEqual([]);
    expect(gm.moduleErrors()).toEqual([]);
  } finally {
    await resumeCanvas(gm);
    await context.close();
  }
});

test("[E2E B3] aprovações de negócio, item de módulo e contratação narrativa ficam com o Mestre", async ({ gm, browser }) => {
  const { bankId, actorId } = await seed(gm, { levelTwo: true });
  await pauseCanvas(gm);
  const { page: pl, context } = await playerPage(browser);
  const request = (exec, args) => pl.evaluate(([bankId, exec, args]) =>
    game.modules.get("casa-bancaria").api.remote.requestOp(bankId, exec, exec, args), [bankId, exec, args]);
  try {
    const module = "balanca-da-verdade";
    const initialGold = await sheetGold(gm, actorId);
    const initialBank = await bankData(gm, bankId);
    const rejectedModule = request("buyModule", { moduleId: module, source: "ficha", itemConfirmed: true });
    await expect(dialog(gm)).toContainText("Pena de uma esfinge");
    expect(await request("toggleFounder", {})).toBeNull();
    await expect(pl.locator("#notifications")).toContainText("ação ou descanso em andamento");
    await closeTours(gm);
    await dialog(gm).locator('button[data-action="no"]').click();
    expect(await rejectedModule).toBeNull();
    expect(await sheetGold(gm, actorId)).toBe(initialGold);
    expect((await bankData(gm, bankId)).construction).toEqual(initialBank.construction);

    const acceptedModule = request("buyModule", { moduleId: module, source: "ficha" });
    await expect(dialog(gm)).toContainText("Pena de uma esfinge");
    await confirm(gm);
    expect((await acceptedModule)?.ok).toBe(true);
    expect((await bankData(gm, bankId)).construction).toEqual(expect.arrayContaining([expect.objectContaining({ targetId: module })]));
    expect(await sheetGold(gm, actorId)).toBe(initialGold - 2000);

    const hiring = request("hire", { spec: { role: "gerente", extraordinaryId: "diabo-contratual" } });
    await expect(dialog(gm)).toContainText("contrato assinado");
    await closeTours(gm);
    await dialog(gm).locator('button[data-action="no"]').click();
    expect(await hiring).toBeNull();
    expect((await bankData(gm, bankId)).staff).toEqual(initialBank.staff);

    const businessId = "mercadoria-sem-procedencia";
    const business = request("startBusiness", { businessId, gmApproved: true, topUp: true });
    await expect(dialog(gm)).toContainText("Mercadoria sem procedência");
    await confirm(gm);
    expect((await business)?.ok).toBe(true);
    expect((await bankData(gm, bankId)).businesses).toEqual([expect.objectContaining({ businessId })]);
    expect(pl.moduleErrors()).toEqual([]);
    expect(gm.moduleErrors()).toEqual([]);
  } finally {
    await resumeCanvas(gm);
    await context.close();
  }
});

test("[E2E B3] sem Mestre conectado: botões da jogadora desligados com aviso", async ({ gm, browser }) => {
  const seeded = await seed(gm);
  await pauseCanvas(gm);
  const { page: pl, context } = await playerPage(browser);
  try {
    await pl.evaluate((id) => game.modules.get("casa-bancaria").api.ui.openBank(id), seeded.bankId);
    await expect(bankWindow(pl)).toBeVisible();
    await expect(bankWindow(pl).locator('.cb-actions-main button[data-action="toggleFounder"]')).toBeEnabled();
    // O Mestre sai.
    await gm.close();
    await expect.poll(() => pl.evaluate(() => Boolean(game.users.activeGM)), { timeout: 30_000 }).toBe(false);
    await expect(bankWindow(pl).locator(".cb-player-banner")).toContainText("precisa de um Mestre conectado");
    await expect(bankWindow(pl).locator('.cb-actions-main button[data-action="toggleFounder"]')).toBeDisabled();
    await expect(bankWindow(pl).locator('button[data-action="advanceRest"]')).toBeDisabled();
    // Pela API também não vai: aviso e nada acontece.
    const r = await pl.evaluate((id) => game.modules.get("casa-bancaria").api.remote.requestOp(id, "Teste", "toggleFounder", {}), seeded.bankId);
    expect(r).toBeNull();
    await expect(pl.locator("#notifications")).toContainText("precisa de um Mestre conectado");
    expect(pl.moduleErrors()).toEqual([]);
  } finally {
    await context.close();
  }
});

test("[E2E B3] dona escolhe quem acusar e decide quando prender o culpado revelado", async ({ gm, browser }) => {
  const seeded = await seed(gm);
  const { bankId, culpritId, innocentId } = seeded;
  await pauseCanvas(gm);
  const { page: pl, context } = await playerPage(browser);
  try {
    await pl.evaluate((id) => game.modules.get("casa-bancaria").api.ui.openBank(id), bankId);
    await tab(pl, "casos");
    const kase = bankWindow(pl).locator(".cb-case").first();
    await expect(kase.getByRole("button", { name: "Prender culpado" })).toHaveCount(0);
    const premature = await pl.evaluate((id) => game.modules.get("casa-bancaria").api.remote.requestOp(id, "Prisão", "arrest", { caseId: "caso-1" }), bankId);
    expect(premature).toBeNull();
    await expectNoSecrets(pl, seeded);

    await kase.getByRole("button", { name: "Acusar", exact: true }).click();
    await dialog(pl).locator('select[name="staffId"]').selectOption(innocentId);
    await confirm(pl);
    const revolt = gm.locator("dialog.cb-decision-dialog[open]").last();
    await revolt.getByText("Perder 1 ponto de progresso").click();
    await revolt.locator('button[data-action="ok"]').click();
    await expect(kase.locator(".cb-cleared")).toContainText("acusado, deixou o banco");
    await expect(kase.getByRole("button", { name: "Prender culpado" })).toHaveCount(0);

    await setDice(gm, [[20, 20]]);
    await kase.getByRole("button", { name: "Investigar", exact: true }).click();
    await confirm(pl);
    await expect(kase.locator(`[data-staff-id="${culpritId}"]`)).toContainText("culpado");
    const before = await bankData(gm, bankId);
    expect(before.cases[0]).toMatchObject({ status: "open", revealedCulpritId: culpritId });
    expect(before.staff.some((s) => s.id === culpritId)).toBe(true);

    await kase.getByRole("button", { name: "Prender culpado" }).click();
    await confirm(pl);
    await expect(kase).toContainText("Culpado preso");
    const after = await bankData(gm, bankId);
    expect(after.staff.some((s) => s.id === culpritId)).toBe(false);
    expect(after.funds.founder).toBe(before.funds.founder + 20);
    expect(pl.moduleErrors()).toEqual([]);
    expect(gm.moduleErrors()).toEqual([]);
  } finally {
    await restoreDice(gm);
    await resumeCanvas(gm);
    await context.close();
  }
});
