// B1/B2 (pedido v1.1): negócio personalizado com qualquer perícia e atributo escolhido ("Inteligência (Intimidação)"),
// editar e excluir negócios personalizados (com aviso quando estão em andamento). Negócios do livro não têm botões.
import { test, expect } from "./fixtures.mjs";

const dialog = (page) => page.locator("dialog.cb-dialog[open]").last();
const bankWindow = (page) => page.locator(".cb-bank-app").first();

/** Fecha tours do Foundry; se sobrar a camada escura do tour por cima da tela, remove. */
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

const customList = (gm) => gm.evaluate(() => game.settings.get("casa-bancaria", "custom").businesses ?? []);

test.describe.configure({ timeout: 360_000 });

test.beforeEach(async ({ gm }) => {
  await gm.evaluate(async () => {
    for (const app of [...foundry.applications.instances.values()]) {
      if (app.id?.startsWith("cb-")) await app.close({ force: true });
    }
    await game.settings.set("casa-bancaria", "banks", { schemaVersion: 1, banks: {} });
    await game.settings.set("casa-bancaria", "custom", { extraordinary: [], businesses: [], clients: [] });
    const ids = game.actors.filter((a) => a.name.startsWith("CBB ")).map((a) => a.id);
    if (ids.length) await Actor.deleteDocuments(ids);
    const welcome = game.tours.get("core.welcome");
    const t0 = Date.now();
    while (welcome?.status === foundry.nue.Tour.STATUS.UNSTARTED && Date.now() - t0 < 6000) {
      await new Promise((r) => setTimeout(r, 100));
    }
    foundry.nue.Tour.activeTour?.exit();
  });
});

test("[E2E B1] [E2E B2] negócio personalizado com Intimidação + Inteligência: criar, editar, iniciar e excluir", async ({ gm }) => {
  // Banco aberto (nível 1) com fundadora de Carisma alto e Inteligência baixa.
  const bankId = await gm.evaluate(async () => {
    const api = game.modules.get("casa-bancaria").api;
    const actor = await Actor.create({
      name: "CBB Fundadora", type: "character",
      system: { currency: { gp: 9000 }, abilities: { cha: { value: 16 }, int: { value: 8 } } }
    });
    const created = await api.storage.createBankFor(actor, { name: "Banco B1", settlement: "Porto", authorized: true });
    let bank = created.bank;
    const ctx = api.dice.makeCtx();
    for (let i = 0; i < 5; i++) bank = (await api.rules.engine.runLongRest(bank, ctx)).bank;
    await api.storage.saveBank(bank);
    await api.ui.openBank(bank.id);
    return bank.id;
  });
  await expect(bankWindow(gm).locator(".cb-level")).toHaveText("Casa de Câmbio");
  await tab(gm, "negocios");

  // Negócio do livro: sem Editar/Excluir.
  const book = bankWindow(gm).locator('.cb-business-row[data-business-id="penhores"]');
  await expect(book).toContainText("Inteligência (Investigação)");
  await expect(book.locator('[data-action="editCustomBusiness"], [data-action="deleteCustomBusiness"]')).toHaveCount(0);

  // Criar: todas as 18 perícias; trocar a perícia põe o atributo padrão; escolher Inteligência.
  await closeTours(gm);
  await bankWindow(gm).locator('.cb-actions button[data-action="customBusiness"]').click();
  let d = dialog(gm);
  await expect(d.locator("select[name=skill] option")).toHaveCount(18);
  await expect(d.locator("select[name=ability] option")).toHaveCount(6);
  await d.locator("input[name=name]").fill("Cobrança Erudita");
  await d.locator("input[name=capital]").fill("100");
  await d.locator("input[name=dc]").fill("10");
  await d.locator("input[name=progress]").fill("2");
  await d.locator("input[name=profit]").fill("50");
  await d.locator("select[name=skill]").selectOption("itm");
  await expect(d.locator("select[name=ability]")).toHaveValue("cha");
  await expect(d.locator(".cb-check-preview")).toContainText("Carisma (Intimidação)");
  await d.locator("select[name=ability]").selectOption("int");
  await expect(d.locator(".cb-check-preview")).toContainText("Inteligência (Intimidação)");
  await confirm(gm);

  await expect.poll(async () => (await customList(gm)).length).toBe(1);
  let list = await customList(gm);
  const id = list[0].id;
  expect(list[0]).toMatchObject({ name: "Cobrança Erudita", skill: "itm", ability: "int", dc: 10 });
  const row = bankWindow(gm).locator(`.cb-business-row[data-business-id="${id}"]`);
  await expect(row).toContainText("Inteligência (Intimidação)");
  await expect(row.locator('[data-action="editCustomBusiness"]')).toHaveCount(1);
  await expect(row.locator('[data-action="deleteCustomBusiness"]')).toHaveCount(1);

  // Editar: o diálogo vem preenchido; muda a CD.
  await closeTours(gm);
  await row.locator('[data-action="editCustomBusiness"]').click();
  d = dialog(gm);
  await expect(d.locator("input[name=name]")).toHaveValue("Cobrança Erudita");
  await expect(d.locator("select[name=skill]")).toHaveValue("itm");
  await expect(d.locator("select[name=ability]")).toHaveValue("int");
  await expect(d.locator(".cb-check-preview")).toContainText("Inteligência (Intimidação)");
  await d.locator("input[name=dc]").fill("11");
  await confirm(gm);
  await expect.poll(async () => (await customList(gm))[0]?.dc).toBe(11);
  list = await customList(gm);
  expect(list).toHaveLength(1);
  expect(list[0]).toMatchObject({ id, dc: 11, skill: "itm", ability: "int" });
  await expect(row.locator("td").nth(3)).toHaveText("11");
  await expect(row).toContainText("Inteligência (Intimidação)");

  // Segundo personalizado (sem uso), com a perícia no atributo padrão.
  await closeTours(gm);
  await bankWindow(gm).locator('.cb-actions button[data-action="customBusiness"]').click();
  d = dialog(gm);
  await d.locator("input[name=name]").fill("Feira Simples");
  await d.locator("select[name=skill]").selectOption("ath");
  await expect(d.locator(".cb-check-preview")).toContainText("Força (Atletismo)");
  await confirm(gm);
  await expect.poll(async () => (await customList(gm)).map((x) => x.name)).toEqual(["Cobrança Erudita", "Feira Simples"]);
  list = await customList(gm);
  const otherId = list[1].id;
  await expect(bankWindow(gm).locator(`.cb-business-row[data-business-id="${otherId}"]`)).toContainText("Força (Atletismo)");

  // Iniciar o primeiro: o diálogo e o negócio em andamento mostram "Inteligência (Intimidação)".
  await row.locator("input.cb-offer").click();
  await expect(row.locator('button[data-action="startBusiness"]')).toBeEnabled();
  await closeTours(gm);
  await row.locator('button[data-action="startBusiness"]').click();
  d = dialog(gm);
  await expect(d).toContainText("Inteligência (Intimidação)");
  await confirm(gm);
  const running = bankWindow(gm).locator(".cb-running");
  await expect(running).toHaveCount(1);
  await expect(running).toContainText("Inteligência (Intimidação)");

  // Rolagem do fundador: bônus de Intimidação com Inteligência = total − mod(Car) + mod(Int).
  const roll = await gm.evaluate(async (bankId) => {
    const api = game.modules.get("casa-bancaria").api;
    const actor = game.actors.find((a) => a.name === "CBB Fundadora");
    const s = actor.system;
    const bank = api.storage.getBank(bankId);
    const skills = api.restRunner.founderSkills(bank);
    const next = { ...bank, founderPresent: true, clock: { ...bank.clock, rest: bank.clock.rest + 1 } };
    const r = await api.rules.business.businessTest(next, bank.businesses[0].id, api.dice.makeCtx(), { founderSkillBonus: skills });
    return {
      key: skills["itm:int"], expected: s.skills.itm.total - s.abilities[s.skills.itm.ability].mod + s.abilities.int.mod,
      itmAbility: s.skills.itm.ability, system: actor._prepareSkill("itm", { ability: "int" }).total,
      itm: skills.itm, itmTotal: s.skills.itm.total, count: Object.keys(skills).length,
      roller: r.test.roller, bonus: r.test.bonus, text: r.events.find((e) => e.type === "business-test")?.text
    };
  }, bankId);
  expect(roll.itmAbility).toBe("cha");
  expect(roll.key).toBe(roll.expected);
  expect(roll.key).toBe(roll.system);
  expect(roll.itm).toBe(roll.itmTotal);
  expect(roll.key).not.toBe(roll.itm);
  expect(roll.count).toBe(19);
  expect(roll).toMatchObject({ roller: "fundador", bonus: roll.expected });
  expect(roll.text).toContain("O fundador testa Inteligência (Intimidação)");

  // Excluir o que está em andamento: 1ª confirmação, depois o aviso com o banco; confirmar.
  await closeTours(gm);
  await row.locator('[data-action="deleteCustomBusiness"]').click();
  await expect(dialog(gm)).toContainText("Cobrança Erudita");
  await confirm(gm);
  d = dialog(gm);
  await expect(d).toContainText("está em andamento");
  await expect(d.locator(".cb-in-use")).toContainText("Banco B1");
  await confirm(gm);
  await expect(row).toHaveCount(0);
  await expect.poll(async () => (await customList(gm)).map((x) => x.id)).toEqual([otherId]);
  // O negócio em andamento continua com os dados guardados.
  await expect(running).toHaveCount(1);
  await expect(running).toContainText("Cobrança Erudita");
  await expect(running).toContainText("Inteligência (Intimidação)");
  const offers = await gm.evaluate((bankId) => game.modules.get("casa-bancaria").api.storage.getBank(bankId).offers, bankId);
  expect(offers).not.toContain(id);

  // Excluir o outro (sem uso): só uma confirmação.
  const other = bankWindow(gm).locator(`.cb-business-row[data-business-id="${otherId}"]`);
  await closeTours(gm);
  await other.locator('[data-action="deleteCustomBusiness"]').click();
  await expect(dialog(gm)).toContainText("Feira Simples");
  await confirm(gm);
  await expect(other).toHaveCount(0);
  await expect.poll(() => customList(gm)).toEqual([]);
  await expect(gm.locator("dialog.cb-dialog[open]")).toHaveCount(0);

  expect(gm.moduleErrors()).toEqual([]);
});
