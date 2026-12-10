import { test, expect } from "./fixtures.mjs";

/** Zera os bancos, a setting de descanso e os atores de teste deste arquivo. */
async function reset(gm) {
  await gm.evaluate(async () => {
    await game.settings.set("casa-bancaria", "banks", { schemaVersion: 1, banks: {} });
    await game.settings.set("casa-bancaria", "autoRestPrompt", true);
    const ids = game.actors.filter((a) => a.name.startsWith("CB14 ")).map((a) => a.id);
    if (ids.length) await Actor.deleteDocuments(ids);
    game.modules.get("casa-bancaria").api.restRunner.setRestWindowEnabled(false);
    game.modules.get("casa-bancaria").api.rest.registerRestHandler(null);
  });
}

/** Cria um personagem dnd5e de teste e devolve o id. */
async function makeActor(gm, name, currency, int = 10) {
  return gm.evaluate(async ([name, currency, int]) => {
    const a = await Actor.create({ name, type: "character", system: { currency, abilities: { int: { value: int } } } });
    return a.id;
  }, [name, currency, int]);
}

/** Fecha o "tour" de boas-vindas do Foundry, se aparecer por cima dos diálogos. */
async function closeTours(page) {
  await page.evaluate(() => foundry.nue.Tour.activeTour?.exit());
}

/** Clica num botão do diálogo de descanso. */
async function answer(page, action) {
  await closeTours(page);
  await page.locator(`.cb-rest-dialog button[data-action="${action}"]`).click();
}

test.beforeEach(async ({ gm }) => {
  await reset(gm);
});

test("[E2E F14] createBankFor funda o banco, tira o custo da ficha e grava na setting", async ({ gm }) => {
  const founderId = await makeActor(gm, "CB14 Fundadora", { pp: 100, gp: 3500, ep: 2, sp: 5, cp: 7 }, 16);
  const out = await gm.evaluate(async (founderId) => {
    const api = game.modules.get("casa-bancaria").api;
    const actor = game.actors.get(founderId);
    const hookCalls = [];
    const hid = Hooks.on("casa-bancaria.bankUpdated", (bank, info) => hookCalls.push({ name: bank?.name, ...info }));
    const goldBefore = api.actors.actorGold(actor);
    const res = await api.storage.createBankFor(actor, { name: "Banco do Pôrto", settlement: "Porto Claro", authorized: true });
    Hooks.off("casa-bancaria.bankUpdated", hid);
    let second = null;
    try {
      await api.storage.createBankFor(actor, { name: "Outro", settlement: "X", authorized: true });
    } catch (err) { second = err.code; }
    return {
      goldBefore,
      goldAfter: api.actors.actorGold(actor),
      currency: { ...actor.system.currency },
      id: res.bank.id,
      level: res.bank.level,
      founderName: res.bank.founderName,
      events: res.events.length,
      stored: game.settings.get("casa-bancaria", "banks").banks[res.bank.id]?.name,
      byActor: api.storage.bankForActor(founderId)?.id,
      hookCalls,
      second
    };
  }, founderId);
  expect(out.goldBefore).toBe(4501.57);
  expect(out.goldAfter).toBe(501.57);
  expect(out.currency).toMatchObject({ pp: 50, gp: 0, ep: 2, sp: 5, cp: 7 });
  expect(out.id).toBe("banco-do-porto");
  expect(out.level).toBe(0);
  expect(out.founderName).toBe("CB14 Fundadora");
  expect(out.events).toBeGreaterThan(0);
  expect(out.stored).toBe("Banco do Pôrto");
  expect(out.byActor).toBe("banco-do-porto");
  expect(out.hookCalls).toEqual([{ name: "Banco do Pôrto", id: "banco-do-porto", deleted: false }]);
  expect(out.second).toBe("ONE_BANK_PER_FOUNDER");
  expect(gm.moduleErrors()).toEqual([]);
});

test("[E2E F14] dois bancos com o mesmo nome recebem ids diferentes (D-231)", async ({ gm }) => {
  const aId = await makeActor(gm, "CB14 Gêmea A", { gp: 4000 });
  const bId = await makeActor(gm, "CB14 Gêmea B", { gp: 4000 });
  const out = await gm.evaluate(async ([aId, bId]) => {
    const api = game.modules.get("casa-bancaria").api;
    const a = await api.storage.createBankFor(game.actors.get(aId), { name: "Banco Gêmeo", settlement: "Vila", authorized: true });
    const b = await api.storage.createBankFor(game.actors.get(bId), { name: "Banco Gêmeo", settlement: "Vila", authorized: true });
    return { a: a.bank.id, b: b.bank.id, ids: Object.keys(api.storage.getBanks()).sort() };
  }, [aId, bId]);
  expect(out.a).toBe("banco-gemeo");
  expect(out.b).toBe("banco-gemeo-2");
  expect(out.ids).toEqual(["banco-gemeo", "banco-gemeo-2"]);
  expect(gm.moduleErrors()).toEqual([]);
});

test("[E2E F14] aliados dividem o custo; falta de ouro bloqueia sem debitar", async ({ gm }) => {
  const founderId = await makeActor(gm, "CB14 Sócia", { gp: 3000 });
  const allyId = await makeActor(gm, "CB14 Aliado", { gp: 1200 });
  const poorId = await makeActor(gm, "CB14 Pobre", { gp: 10 });
  const out = await gm.evaluate(async ([founderId, allyId, poorId]) => {
    const api = game.modules.get("casa-bancaria").api;
    const f = game.actors.get(founderId), a = game.actors.get(allyId), p = game.actors.get(poorId);
    let poorErr = null;
    try {
      await api.storage.createBankFor(p, { name: "Banco Falido", settlement: "Vila", authorized: true });
    } catch (err) { poorErr = err.code; }
    let shareErr = null;
    try {
      await api.storage.createBankFor(f, {
        name: "Banco Errado", settlement: "Vila", authorized: true,
        contributors: [{ actorId: founderId, amount: 2000 }, { actorId: allyId, amount: 2000 }]
      });
    } catch (err) { shareErr = err.code; }
    const res = await api.storage.createBankFor(f, {
      name: "Banco da Sociedade", settlement: "Vila", authorized: true,
      contributors: [{ actorId: founderId, amount: 3000 }, { actorId: allyId, amount: 1000 }]
    });
    return {
      poorErr, shareErr, poorGold: api.actors.actorGold(p),
      fGold: api.actors.actorGold(f), aGold: api.actors.actorGold(a),
      debits: res.debits.map((d) => [d.actorName, d.amount]),
      count: Object.keys(api.storage.getBanks()).length
    };
  }, [founderId, allyId, poorId]);
  expect(out.poorErr).toBe("INSUFFICIENT_FUNDS");
  expect(out.shareErr).toBe("INSUFFICIENT_FUNDS");
  expect(out.poorGold).toBe(10);
  expect(out.fGold).toBe(0);
  expect(out.aGold).toBe(200);
  expect(out.debits).toEqual([["CB14 Sócia", 3000], ["CB14 Aliado", 1000]]);
  expect(out.count).toBe(1);
  expect(gm.moduleErrors()).toEqual([]);
});

test("[E2E F14] saveBank/getBank/deleteBank, ouro da ficha e perícia do fundador", async ({ gm }) => {
  const founderId = await makeActor(gm, "CB14 Guardiã", { gp: 5000 }, 16);
  const out = await gm.evaluate(async (founderId) => {
    const api = game.modules.get("casa-bancaria").api;
    const actor = game.actors.get(founderId);
    const { bank } = await api.storage.createBankFor(actor, { name: "Cofre Azul", settlement: "Lago", authorized: true });
    const edited = { ...bank, funds: { ...bank.funds, founder: 321 } };
    await api.storage.saveBank(edited);
    const loaded = api.storage.getBank(bank.id);
    let invalid = null;
    try { await api.storage.saveBank({ ...loaded, level: 9 }); } catch (err) { invalid = err.code; }
    await api.actors.creditGold(actor, 12.35);
    const afterCredit = { ...actor.system.currency };
    await api.actors.debitGold(actor, 0.5);
    const afterDebit = { ...actor.system.currency };
    let tooMuch = null;
    try { await api.actors.debitGold(actor, 99999); } catch (err) { tooMuch = err.code; }
    const deleted = await api.storage.deleteBank(bank.id);
    return {
      founder: loaded.funds.founder, invalid, afterCredit, afterDebit, tooMuch,
      gold: api.actors.actorGold(actor), deleted, after: api.storage.getBank(bank.id),
      inv: api.actors.founderSkillBonus(actor, "inv"), invTotal: actor.system.skills.inv.total
    };
  }, founderId);
  expect(out.founder).toBe(321);
  expect(out.invalid).toBe("INVALID_BANK");
  expect(out.afterCredit).toMatchObject({ gp: 1012, sp: 3, cp: 5 });
  expect(out.afterDebit).toMatchObject({ gp: 1011, sp: 8, cp: 5 });
  expect(out.tooMuch).toBe("INSUFFICIENT_FUNDS");
  expect(out.gold).toBe(1011.85);
  expect(out.deleted).toBe(true);
  expect(out.after).toBe(null);
  expect(out.inv).toBe(3);
  expect(out.inv).toBe(out.invTotal);
  expect(gm.moduleErrors()).toEqual([]);
});

test("[E2E F14] rolagens do Foundry vão no cartão sussurrado ao mestre; resumo é público", async ({ gm }) => {
  const founderId = await makeActor(gm, "CB14 Narradora", { gp: 4000 });
  const out = await gm.evaluate(async (founderId) => {
    const api = game.modules.get("casa-bancaria").api;
    const ctx = api.dice.makeCtx();
    const r = await ctx.roller("1d20 + 2");
    const rolls = ctx.roller.take();
    const msg = await api.chat.postBankCard({ title: "Teste <b>", lines: ["linha 1", { text: "evento" }], rolls });
    const { bank } = await api.storage.createBankFor(game.actors.get(founderId), { name: "Banco Público", settlement: "Vila", authorized: true });
    const pub = await api.chat.postSummaryToPlayers(bank);
    const gmIds = game.users.filter((u) => u.isGM).map((u) => u.id);
    return {
      total: r.total, terms: r.terms, left: ctx.roller.rolls.length, hasCatalog: !!ctx.catalog.levels[1],
      whisper: msg.whisper, gmIds, msgRolls: msg.rolls.length, msgTotal: msg.rolls[0]?.total,
      content: msg.content, pubWhisper: pub.whisper.length, pubContent: pub.content
    };
  }, founderId);
  expect(out.total).toBeGreaterThanOrEqual(3);
  expect(out.total).toBeLessThanOrEqual(22);
  expect(out.terms[0].faces).toBe(20);
  expect(out.left).toBe(0);
  expect(out.hasCatalog).toBe(true);
  expect(out.whisper.sort()).toEqual(out.gmIds.sort());
  expect(out.msgRolls).toBe(1);
  expect(out.msgTotal).toBe(out.total);
  expect(out.content).toContain("Teste &lt;b&gt;");
  expect(out.content).toContain("evento");
  expect(out.pubWhisper).toBe(0);
  expect(out.pubContent).toContain("Banco Público");
  expect(out.pubContent).toContain("Casa de Câmbio");
  expect(gm.moduleErrors()).toEqual([]);
});

test("[E2E F14] descanso longo do fundador pergunta ao mestre e chama o motor registrado", async ({ gm }) => {
  const founderId = await makeActor(gm, "CB14 Viajante", { gp: 4000 });
  const otherId = await makeActor(gm, "CB14 Estranho", { gp: 1 });
  await gm.evaluate(async (founderId) => {
    const api = game.modules.get("casa-bancaria").api;
    await api.storage.createBankFor(game.actors.get(founderId), { name: "Banco do Descanso", settlement: "Vila", authorized: true });
    window.__cbRest = [];
    api.rest.registerRestHandler(async (bank, opts) => {
      window.__cbRest.push({ id: bank.id, actorId: opts.actorId, source: opts.source });
      return "ok";
    });
  }, founderId);

  // Descanso curto e descanso de quem não é fundador: nada acontece.
  await gm.evaluate(async ([founderId, otherId]) => {
    await game.actors.get(founderId).shortRest({ dialog: false, chat: false });
    await game.actors.get(otherId).longRest({ dialog: false, chat: false });
  }, [founderId, otherId]);
  await gm.waitForTimeout(500);
  await expect(gm.locator(".cb-rest-dialog")).toHaveCount(0);

  // Descanso longo: o mestre responde "Sim".
  await gm.evaluate((id) => { game.actors.get(id).longRest({ dialog: false, chat: false }); }, founderId);
  const dialog = gm.locator(".cb-rest-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Banco do Descanso");
  await answer(gm, "yes");
  await gm.waitForFunction(() => window.__cbRest.length === 1);
  expect(await gm.evaluate(() => window.__cbRest)).toEqual([{ id: "banco-do-descanso", actorId: founderId, source: "sheet" }]);

  // Responde "Não": o motor não é chamado.
  await gm.evaluate((id) => { game.actors.get(id).longRest({ dialog: false, chat: false }); }, founderId);
  await expect(dialog).toBeVisible();
  await answer(gm, "no");
  await expect(dialog).toHaveCount(0);
  expect(await gm.evaluate(() => window.__cbRest.length)).toBe(1);

  // Setting desligada: não pergunta.
  await gm.evaluate(async (id) => {
    await game.settings.set("casa-bancaria", "autoRestPrompt", false);
    await game.actors.get(id).longRest({ dialog: false, chat: false });
  }, founderId);
  await gm.waitForTimeout(500);
  await expect(dialog).toHaveCount(0);
  expect(await gm.evaluate(() => window.__cbRest.length)).toBe(1);
  expect(gm.moduleErrors()).toEqual([]);
});

test("[E2E F14] descanso longo feito pelo jogador chega ao mestre pela consulta (query)", async ({ gm, browser }) => {
  const founderId = await makeActor(gm, "CB14 Heroína", { gp: 4000 });
  const userId = await gm.evaluate(async (founderId) => {
    const api = game.modules.get("casa-bancaria").api;
    await api.storage.createBankFor(game.actors.get(founderId), { name: "Banco do Jogador", settlement: "Vila", authorized: true });
    let user = game.users.getName("CB14 Jogador");
    if (!user) user = await User.create({ name: "CB14 Jogador", role: CONST.USER_ROLES.PLAYER });
    await game.actors.get(founderId).update({ [`ownership.${user.id}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER });
    window.__cbRest = [];
    api.rest.registerRestHandler(async (bank, opts) => {
      window.__cbRest.push({ id: bank.id, requestedBy: opts.requestedBy });
    });
    return user.id;
  }, founderId);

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
    await player.waitForFunction(() => window.game?.ready === true, null, { timeout: 90_000 });
    await player.evaluate((id) => { game.actors.get(id).longRest({ dialog: false, chat: false }); }, founderId);

    const dialog = gm.locator(".cb-rest-dialog");
    await expect(dialog).toBeVisible({ timeout: 30_000 });
    await answer(gm, "yes");
    await gm.waitForFunction(() => window.__cbRest.length === 1);
    expect(await gm.evaluate(() => window.__cbRest)).toEqual([{ id: "banco-do-jogador", requestedBy: userId }]);
    expect(playerErrors.filter((e) => /casa-bancaria|cb-/i.test(e))).toEqual([]);
  } finally {
    await context.close();
  }
  expect(gm.moduleErrors()).toEqual([]);
});
