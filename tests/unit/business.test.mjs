import { describe, it, expect } from "vitest";
import {
  businessDef, availableBusinesses, setOffer, setDishonest, startQuote, startBusiness, businessTest,
  completeBusiness, cancelBusiness, addBusinessLoss, setBusinessFlag, loseProgress, resetProgress,
  upsertCustomBusiness, removeCustomBusiness, customBusinessUsage
} from "../../scripts/rules/business.mjs";
import { blankBank } from "../../scripts/rules/state.mjs";
import { defaultCatalog, mergeCustom } from "../../scripts/rules/data/index.mjs";
import { scriptedRoller } from "./helpers.mjs";
import { addManualBonus, updateManualBonus } from "../../scripts/rules/manual.mjs";
import { clientPerks, queueClientPerk, PERKS } from "../../scripts/rules/clients.mjs";

function code(fn) {
  try { fn(); } catch (e) { return e.code; }
  return null;
}
async function acode(p) {
  try { await p; } catch (e) { return e.code; }
  return null;
}

let seq = 0;
function st(role, tier = "comum", extra = {}) {
  seq++;
  return {
    id: extra.id ?? `${role}-${seq}`, role, tier: extra.extraordinaryId ? null : tier, extraordinaryId: null,
    name: `${role} ${tier}`, status: "ativo", readyAtRest: null, suspect: false, count: 1, ...extra
  };
}
const xo = (role, extraordinaryId) => st(role, null, { extraordinaryId, name: extraordinaryId });

/** Banco aberto (aberto no descanso 0) no nível dado, com a equipe exigida comum (+ extras). */
function mkBank({
  level = 1, staff, extraStaff = [], founder = 10000, size = "camara", rest = 5, city = 0, clients = [],
  offers = null, modules = [], overdraft = 0, founderPresent = false
} = {}) {
  const b = blankBank();
  Object.assign(b, { id: "b", name: "Banco", founderActorId: "a", authorized: true, level, founderPresent });
  b.clock = { rest, openedAtRest: level > 0 ? 0 : null };
  b.vault = { ...b.vault, size };
  b.funds = { founder, items: [] };
  b.deposits = { city, debt: 0 };
  b.clients = clients;
  b.modules = modules;
  b.overdraft = overdraft;
  b.offers = offers ?? Object.keys(defaultCatalog().businesses);
  if (staff) {
    b.staff = staff;
  } else {
    const req = defaultCatalog().levels[level]?.requiredStaff ?? {};
    for (const [role, n] of Object.entries(req)) for (let i = 0; i < n; i++) b.staff.push(st(role, "comum", { id: `${role}-${i + 1}` }));
  }
  b.staff.push(...extraStaff);
  return b;
}
const at = (bank, rest) => ({ ...bank, clock: { ...bank.clock, rest } });
const ctxR = (vals) => ({ roller: scriptedRoller(vals) });
const cl = (id, clientId, amount, extra = {}) => ({ id, clientId, name: clientId, amount, flags: {}, ...extra });

/** Inicia um negócio e devolve { bank, entry, r }. */
async function started(bank, businessId, args = {}, rolls = []) {
  const r = await startBusiness(bank, { businessId, gmApproved: true, ...args }, ctxR(rolls));
  return { bank: r.bank, entry: r.entry, r };
}
/** Força progresso para testar conclusão. */
function withProgress(bank, entryId, progress) {
  const next = structuredClone(bank);
  next.businesses.find((b) => b.id === entryId).progress = progress;
  return next;
}

describe("catálogo e oferta", () => {
  it("[R-NEG-27] o catálogo mostra o nível do banco e os inferiores; negócio de nível acima não pode começar", async () => {
    const b1 = mkBank({ level: 1 });
    const list1 = availableBusinesses(b1);
    expect(list1.every((x) => x.level === 1)).toBe(true);
    expect(list1).toHaveLength(6);
    const b2 = mkBank({ level: 2 });
    expect(availableBusinesses(b2)).toHaveLength(12);
    const { entry } = await started(b2, "penhores");
    expect(entry.businessId).toBe("penhores");
    expect(await acode(startBusiness(b1, { businessId: "cambio-de-moedas" }, ctxR([])))).toBe("LEVEL_TOO_LOW");
  });

  it("[R-NEG-02] o Mestre marca o que está em oferta (D-44); fora de oferta não começa", async () => {
    let b = mkBank({ offers: [] });
    const list = availableBusinesses(b);
    expect(list.every((x) => !x.offered && !x.canStart)).toBe(true);
    expect(list[0].blockers.map((x) => x.code)).toContain("NOT_OFFERED");
    expect(await acode(startBusiness(b, { businessId: "penhores" }, ctxR([])))).toBe("NOT_OFFERED");
    const r = setOffer(b, "penhores", true);
    expect(r.events[0].type).toBe("business-offer");
    b = r.bank;
    expect(availableBusinesses(b).find((x) => x.id === "penhores")).toMatchObject({ offered: true, canStart: true });
    expect(setOffer(b, "penhores", true).bank.offers).toEqual(["penhores"]);
    const off = setOffer(b, "penhores", false);
    expect(off.bank.offers).toEqual([]);
    expect(off.events[0].text).toMatch(/saiu de oferta/);
    expect(code(() => setOffer(b, "nada", true))).toBe("UNKNOWN_BUSINESS");
    expect(code(() => businessDef("nada"))).toBe("UNKNOWN_BUSINESS");
    const s = await started(b, "penhores");
    expect(s.bank.offers).toEqual([]);
  });

  it("[R-NEG-02] na montagem (nível 0) o catálogo mostra o nível 1 bloqueado", () => {
    const b = mkBank({ level: 0 });
    const list = availableBusinesses(b);
    expect(list).toHaveLength(6);
    expect(list[0].blockers.map((x) => x.code)).toEqual(expect.arrayContaining(["NOT_OPEN", "MAX_BUSINESSES"]));
  });

  it("[R-NEG-03] risco alto e nível 3 pedem aprovação do Mestre", async () => {
    const b = mkBank({ level: 3 });
    const list = availableBusinesses(b);
    expect(list.find((x) => x.id === "penhores").needsApproval).toBe(false);
    expect(list.find((x) => x.id === "aposta-em-um-garimpeiro").needsApproval).toBe(true);
    expect(list.find((x) => x.id === "hipotecas-de-terras").needsApproval).toBe(true);
    expect(await acode(startBusiness(b, { businessId: "hipotecas-de-terras" }, ctxR([])))).toBe("APPROVAL_REQUIRED");
    expect(await acode(startBusiness(b, { businessId: "aposta-em-um-garimpeiro" }, ctxR([])))).toBe("APPROVAL_REQUIRED");
    const ok = await startBusiness(b, { businessId: "penhores" }, ctxR([]));
    expect(ok.started).toBe(true);
    expect((await started(b, "hipotecas-de-terras")).entry.capital).toBe(4000);
  });

  it("[R-NEG-30] negócios personalizados do mestre entram no catálogo (D-31)", async () => {
    const catalog = mergeCustom(defaultCatalog(), {
      businesses: [{ id: "feira", name: "Feira", level: 1, risk: "baixo", capital: 100, dc: 9, progress: 1, profit: 50, skill: "per" }]
    });
    const b = mkBank({ offers: ["feira"] });
    expect(availableBusinesses(b, { catalog }).find((x) => x.id === "feira").custom).toBe(true);
    const r = await startBusiness(b, { businessId: "feira" }, { catalog, roller: scriptedRoller([]) });
    expect(r.entry).toMatchObject({ businessId: "feira", capital: 100, required: 1, skillText: "Carisma (Persuasão)" });
  });

  it("[R-EXT-08] Esfinge recusa Mercadoria sem procedência e Companhia de mercenários (+ marcados pelo mestre — D-330)", async () => {
    const b = mkBank({ level: 3, extraStaff: [xo("gerente", "esfinge-aposentada")], founder: 100000 });
    const list = availableBusinesses(b);
    const merc = list.find((x) => x.id === "mercadoria-sem-procedencia");
    expect(merc.dishonest).toBe(true);
    expect(merc.blockers.map((x) => x.code)).toContain("DISHONEST_REFUSED");
    expect(list.find((x) => x.id === "companhia-de-mercenarios").blockers.map((x) => x.code)).toContain("DISHONEST_REFUSED");
    expect(await acode(startBusiness(b, { businessId: "companhia-de-mercenarios", gmApproved: true }, ctxR([])))).toBe("DISHONEST_REFUSED");
    // a lista do PDF vale mesmo que o Mestre desmarque
    const unmarkedMerc = setDishonest(b, "mercadoria-sem-procedencia", false).bank;
    expect(await acode(startBusiness(unmarkedMerc, { businessId: "mercadoria-sem-procedencia", gmApproved: true }, ctxR([])))).toBe("DISHONEST_REFUSED");
    const marked = setDishonest(b, "penhores", true);
    expect(marked.bank.dishonest).toContain("penhores");
    expect(marked.events[0].text).toMatch(/desonesto/);
    expect(await acode(startBusiness(marked.bank, { businessId: "penhores" }, ctxR([])))).toBe("DISHONEST_REFUSED");
    const unmarked = setDishonest(marked.bank, "penhores", false);
    expect(unmarked.bank.dishonest).not.toContain("penhores");
    expect(unmarked.events[0].text).toMatch(/não é mais/);
    // sem a Esfinge, o desonesto pode ser feito
    expect((await started(mkBank(), "mercadoria-sem-procedencia")).entry.risk).toBe("alto");
  });

  it("[R-EXT-66] Anjo contador recusa Mercadoria sem procedência (só a lista dele, não as marcas do Mestre)", async () => {
    const b = mkBank({ level: 3, staff: undefined, extraStaff: [xo("tesoureiro", "anjo-contador")] });
    const merc = availableBusinesses(b).find((x) => x.id === "mercadoria-sem-procedencia");
    expect(merc.blockers.find((x) => x.code === "DISHONEST_REFUSED").text).toContain("anjo-contador");
    expect(await acode(startBusiness(b, { businessId: "mercadoria-sem-procedencia", gmApproved: true }, ctxR([])))).toBe("DISHONEST_REFUSED");
    const marked = setDishonest(b, "penhores", true).bank;
    expect((await started(marked, "penhores")).entry.businessId).toBe("penhores");
    expect(availableBusinesses(b).find((x) => x.id === "companhia-de-mercenarios").blockers).toEqual([]);
  });

  it("[R-EXT-14] Modron contador: o banco não aceita negócios de risco alto", async () => {
    const b = mkBank({ extraStaff: [xo("escriba", "modron-contador")] });
    expect(availableBusinesses(b).find((x) => x.id === "aposta-em-um-garimpeiro").blockers.map((x) => x.code))
      .toContain("HIGH_RISK_REFUSED");
    expect(await acode(startBusiness(b, { businessId: "aposta-em-um-garimpeiro", gmApproved: true }, ctxR([])))).toBe("HIGH_RISK_REFUSED");
    expect((await started(b, "emprestimo-a-artesaos")).entry.risk).toBe("medio");
  });
});

describe("iniciar um negócio", () => {
  it("[R-NEG-01] o fundador paga o capital e a folha e o negócio começa com progresso 0", async () => {
    const b = mkBank({ founder: 1000 });
    const quote = startQuote(b, { businessId: "penhores" });
    expect(quote).toMatchObject({ capital: 300, founderPart: 300, payroll: 25, total: 325, canPayCapital: true, canPayPayroll: true });
    const r = await startBusiness(b, { businessId: "penhores" }, ctxR([]));
    expect(r.started).toBe(true);
    expect(r.bank.funds.founder).toBe(675);
    expect(r.entry).toMatchObject({
      id: "penhores-5", businessId: "penhores", name: "Penhores", risk: "baixo", skill: "inv", dc: 10, required: 2,
      profit: 200, capital: 300, capitalSources: { founder: 300, city: 0, clients: {} }, progress: 0, startedAtRest: 5,
      losses: { accrued: 0, paid: 0 }, noProfit: false,
      flags: { firstTestDisadvantage: false, nextTestDisadvantage: false, skipTestsUntilRest: null }
    });
    expect(r.bank.businesses).toHaveLength(1);
    expect(r.bank.ledger.map((l) => l.type)).toEqual(["capital-negocio", "folha"]);
    expect(r.events.at(-1).type).toBe("business-started");
    expect(b.businesses).toHaveLength(0);
  });

  it("[R-NEG-01] capital todo dos depósitos e folha zero não lançam pagamentos", async () => {
    const b = mkBank({ staff: [xo("gerente", "esfinge-aposentada")], founder: 0, city: 1000 });
    b.staff = [st("gerente", "comum", { status: "procurando" })];
    const r = await startBusiness(b, { businessId: "penhores", capitalFromDeposits: { city: 300 } }, ctxR([]));
    expect(r.bank.ledger).toEqual([]);
    expect(r.entry.capitalSources).toEqual({ founder: 0, city: 300, clients: {} });
    expect(r.bank.deposits.city).toBe(700);
  });

  it("[R-DEP-10] parte do capital vem dos depósitos (até a metade), respeitando os limites", async () => {
    const b = mkBank({ founder: 1000, city: 400, clients: [cl("c1", "tesouro-da-guilda", 400)] });
    const r = await startBusiness(b, { businessId: "reforma-de-uma-taverna", capitalFromDeposits: { city: 200, clients: { c1: 200 } } }, ctxR([]));
    expect(r.entry.capitalSources).toEqual({ founder: 300, city: 200, clients: { c1: 200 } });
    expect(r.bank.deposits.city).toBe(200);
    expect(r.bank.clients[0].amount).toBe(200);
    expect(r.bank.funds.founder).toBe(1000 - 300 - 25);
    expect(await acode(startBusiness(b, { businessId: "penhores", capitalFromDeposits: { city: 201 } }, ctxR([])))).toBe("CAPITAL_LIMIT");
    expect(await acode(startBusiness(b, { businessId: "penhores", capitalFromDeposits: { city: 200, clients: { c1: 200 } } }, ctxR([])))).toBe("INVALID_CAPITAL");
    expect(await acode(startBusiness(b, { businessId: "penhores", capitalFromDeposits: { city: -1 } }, ctxR([])))).toBe("INVALID_AMOUNT");
    expect(await acode(startBusiness(b, undefined, ctxR([])))).toBe("UNKNOWN_BUSINESS");
  });

  it("[R-NEG-01] sem saldo para a parte do fundador no capital, nada acontece", async () => {
    const b = mkBank({ founder: 100 });
    expect(startQuote(b, { businessId: "penhores" }).canPayCapital).toBe(false);
    expect(await acode(startBusiness(b, { businessId: "penhores" }, ctxR([])))).toBe("INSUFFICIENT_FUNDS");
  });

  it("[R-VAG-09] folha não paga: o negócio não começa e há Revolta média nos negócios em andamento (D-34)", async () => {
    const s = await started(mkBank({ level: 3, founder: 4000 + 2 * 999 }), "penhores");
    const folha = startQuote(s.bank, { businessId: "cambio-de-moedas" }).payroll;
    const b = { ...s.bank, funds: { ...s.bank.funds, founder: 1000 + folha - 1 } };
    const r = await startBusiness(b, { businessId: "cambio-de-moedas" }, ctxR([]));
    expect(r.started).toBe(false);
    expect(r.entry).toBeNull();
    expect(r.bank.businesses).toHaveLength(1);
    expect(r.bank.funds.founder).toBe(b.funds.founder);
    expect(r.events[0]).toMatchObject({ type: "payroll-unpaid", businessIds: [s.entry.id] });
    expect(r.pending[0]).toMatchObject({
      kind: "complication",
      context: { complication: { type: "revolta", severity: "media" }, businessIds: [s.entry.id], source: "payroll-unpaid" }
    });
    // sem negócios em andamento: só o aviso
    const lone = await startBusiness(mkBank({ founder: 310 }), { businessId: "penhores" }, ctxR([]));
    expect(lone.started).toBe(false);
    expect(lone.pending).toEqual([]);
    expect(lone.events[0].text).toMatch(/Não há negócios em andamento/);
    // pedido de depósitos inválido é erro, não "folha não paga" (sem Revolta)
    const bad = { ...b, deposits: { city: 200, debt: 0 } };
    expect(await acode(startBusiness(bad, { businessId: "cambio-de-moedas", capitalFromDeposits: { city: 150 } }, ctxR([])))).toBe("CAPITAL_LIMIT");
  });

  it("[R-NIV-10] níveis 1 e 2: um negócio por vez; Grande Banco: dois negócios diferentes", async () => {
    const one = await started(mkBank({ level: 2 }), "penhores");
    expect(await acode(startBusiness(one.bank, { businessId: "cambio-de-moedas" }, ctxR([])))).toBe("MAX_BUSINESSES");
    let b = mkBank({ level: 3, founder: 50000 });
    b = (await started(b, "penhores")).bank;
    b.offers.push("penhores");
    expect(availableBusinesses(b).find((x) => x.id === "penhores").blockers.map((x) => x.code)).toContain("ALREADY_RUNNING");
    expect(await acode(startBusiness(b, { businessId: "penhores" }, ctxR([])))).toBe("ALREADY_RUNNING");
    b = (await started(b, "cambio-de-moedas")).bank;
    expect(b.businesses).toHaveLength(2);
    expect(await acode(startBusiness(b, { businessId: "guarda-de-colheitas" }, ctxR([])))).toBe("MAX_BUSINESSES");
  });

  it("[R-NEG-28] Grande Banco: a folha é paga ao iniciar cada um dos dois negócios (D-33)", async () => {
    let b = mkBank({ level: 3, founder: 50000 });
    const folha = startQuote(b, { businessId: "penhores" }).payroll;
    expect(folha).toBeGreaterThan(0);
    b = (await started(b, "penhores")).bank;
    b = (await started(b, "cambio-de-moedas")).bank;
    expect(b.ledger.filter((l) => l.type === "folha").map((l) => l.amount)).toEqual([-folha, -folha]);
    expect(b.funds.founder).toBe(50000 - 300 - 1000 - 2 * folha);
  });

  it("[R-EXT-18] Diabrete arquivista: d6 = 1 → o primeiro teste tem desvantagem", async () => {
    const staff = [st("gerente"), xo("escriba", "diabrete-arquivista"), st("guarda")];
    const hit = await started(mkBank({ staff }), "penhores", {}, [1]);
    expect(hit.entry.flags.firstTestDisadvantage).toBe(true);
    expect(hit.r.events.find((e) => e.type === "business-start-d6")).toMatchObject({ roll: 1, hit: true });
    const miss = await started(mkBank({ staff }), "penhores", {}, [4]);
    expect(miss.entry.flags.firstTestDisadvantage).toBe(false);
    expect(miss.r.events.find((e) => e.type === "business-start-d6").text).toMatch(/nada acontece/);
    // o primeiro teste rola com desvantagem e a marca some
    const t = await businessTest(at(hit.bank, 6), hit.entry.id, ctxR([15, 3]));
    expect(t.test).toMatchObject({ disadvantage: true, d20: 3, disadvantageSources: ["primeiro-teste"] });
    expect(t.bank.businesses[0].flags.firstTestDisadvantage).toBe(false);
    const t2 = await businessTest(at(t.bank, 7), hit.entry.id, ctxR([15]));
    expect(t2.test.disadvantage).toBe(false);
  });

  it("[R-EXT-40] Mímico domesticado: d6 = 1 → Corrida ao balcão leve (pendência para a F09)", async () => {
    const b = mkBank({ extraStaff: [xo("tesoureiro", "mimico-domesticado")] });
    const hit = await started(b, "penhores", {}, [1]);
    expect(hit.r.pending[0]).toMatchObject({
      kind: "complication",
      context: { complication: { type: "corrida", severity: "leve" }, businessIds: [hit.entry.id], source: "mimico-domesticado" }
    });
    const miss = await started(b, "penhores", {}, [6]);
    expect(miss.r.pending).toEqual([]);
  });

  it("[R-EXT-30] Bruxa (v1.1): NÃO cobra objeto ao iniciar negócio — só nas complicações médias/graves (D-347)", async () => {
    const b = mkBank({ extraStaff: [xo("avaliador", "bruxa")] });
    const r = await started(b, "penhores");
    expect(r.r.pending).toEqual([]);
    expect(r.r.events.some((e) => e.type === "sentimental-object")).toBe(false);
  });

  it("[R-CLI-26] o id do negócio não repete um id já usado pelo favor da doca", async () => {
    const b = mkBank({ clients: [cl("p", "caixa-dos-pescadores", 400, { flags: { dockFavorUsedIn: ["penhores-5"] } }), { id: "x", clientId: "moedas-do-mendigo", amount: 0 }] });
    const r = await started(b, "penhores");
    expect(r.entry.id).toBe("penhores-5-2");
    expect((await started(b, "penhores", { id: "meu" })).entry.id).toBe("meu");
  });
});

describe("teste de negócio", () => {
  async function running(opts = {}, businessId = "penhores") {
    const s = await started(mkBank(opts), businessId);
    return { bank: at(s.bank, 6), id: s.entry.id };
  }

  it("[R-NEG-22] [R-FUN-02] ao fim do descanso, o gerente testa com o próprio bônus", async () => {
    const { bank, id } = await running();
    const r = await businessTest(bank, id, ctxR([6]));
    expect(r.test).toMatchObject({ tested: true, roller: "gerente", bonus: 4, d20: 6, total: 10, dc: 10, margin: 0, progressGained: 1, complete: false });
    expect(r.bank.businesses[0]).toMatchObject({ progress: 1, lastTestedAtRest: 6 });
    expect(r.events[0].text).toMatch(/O gerente testa Inteligência \(Investigação\) — d20 6 \+ 4 = 10 contra CD 10/);
    expect(await acode(businessTest(r.bank, id, ctxR([6])))).toBe("ALREADY_TESTED");
    expect(await acode(businessTest(bank, "nada", ctxR([6])))).toBe("NOT_FOUND");
  });

  it("[R-NEG-22] não há teste no mesmo descanso em que o negócio começou", async () => {
    const s = await started(mkBank(), "penhores");
    const r = await businessTest(s.bank, s.entry.id, ctxR([]));
    expect(r.test).toMatchObject({ tested: false, reason: "started-this-rest", progressGained: 0 });
  });

  it("[R-NEG-24] igualar ou superar a CD concede 1 ponto; falhar não concede", async () => {
    const { bank, id } = await running();
    expect((await businessTest(bank, id, ctxR([10]))).test).toMatchObject({ margin: 4, progressGained: 1 });
    const fail = await businessTest(bank, id, ctxR([5]));
    expect(fail.test).toMatchObject({ margin: -1, progressGained: 0 });
    expect(fail.events[0].text).toMatch(/falha/);
  });

  it("[R-NEG-25] superar a CD por 5 ou mais concede 2 pontos (D-113); o progresso não passa do exigido", async () => {
    const { bank, id } = await running();
    const r = await businessTest(bank, id, ctxR([11]));
    expect(r.test).toMatchObject({ margin: 5, progressGained: 2, progress: 2, required: 2, complete: true });
    expect(r.events[0].text).toMatch(/Negócio completo/);
    const almost = withProgress(bank, id, 1);
    expect((await businessTest(almost, id, ctxR([20]))).test.progress).toBe(2);
  });

  it("[R-NEG-23] o fundador presente testa no lugar do gerente, com a perícia da ficha (D-32)", async () => {
    const { bank, id } = await running();
    const present = { ...bank, founderPresent: true };
    const r = await businessTest(present, id, ctxR([3]), { founderSkillBonus: 7 });
    expect(r.test).toMatchObject({ roller: "fundador", bonus: 7, total: 10 });
    expect(r.events[0].text).toMatch(/O fundador testa/);
    const map = await businessTest(bank, id, ctxR([3]), { founderPresent: true, founderSkillBonus: { inv: 2, per: 9 } });
    expect(map.test).toMatchObject({ roller: "fundador", bonus: 2 });
    const wrong = await businessTest(bank, id, ctxR([3]), { founderPresent: true, founderSkillBonus: { per: 9 } });
    expect(wrong.test.roller).toBe("gerente");
    const absent = await businessTest(bank, id, ctxR([3]), { founderSkillBonus: 7 });
    expect(absent.test.roller).toBe("gerente");
    const negative = await businessTest(present, id, ctxR([15]), { founderSkillBonus: -1 });
    expect(negative.events[0].text).toMatch(/d20 15 − 1 = 14/);
  });

  it("[R-MOD-18] com Corvos Mensageiros o fundador testa à distância", async () => {
    const { bank, id } = await running({ modules: ["corvos-mensageiros"] });
    const r = await businessTest(bank, id, ctxR([3]), { remote: true, founderSkillBonus: 5 });
    expect(r.test.roller).toBe("fundador");
    const noRaven = await running();
    expect(await acode(businessTest(noRaven.bank, noRaven.id, ctxR([3]), { remote: true, founderSkillBonus: 5 }))).toBe("REMOTE_TEST_UNAVAILABLE");
  });

  it("[R-NEG-22] [R-NEG-23] pergunta quem testa apenas quando gerente e fundador podem testar", async () => {
    const { bank, id } = await running();
    const offers = [];
    const ctx = {
      ...ctxR([12, 12, 12, 12]),
      chooseBusinessRoller: async (offer) => {
        offers.push(offer);
        return offers.length === 2 ? "fundador" : "gerente";
      }
    };
    const opts = { founderSkillBonus: 7 };
    const present = { ...bank, founderPresent: true };
    expect((await businessTest(present, id, ctx, opts)).test).toMatchObject({ roller: "gerente", bonus: 4 });
    expect((await businessTest(present, id, ctx, opts)).test).toMatchObject({ roller: "fundador", bonus: 7 });
    expect((await businessTest(bank, id, ctx, opts)).test.roller).toBe("gerente");
    expect((await businessTest({ ...bank, modules: ["corvos-mensageiros"] }, id, ctx, { ...opts, remote: true })).test.roller).toBe("gerente");
    expect(offers.map(({ entry, managerBonus, founderBonus, remote }) => ({ id: entry.id, managerBonus, founderBonus, remote }))).toEqual([
      { id, managerBonus: 4, founderBonus: 7, remote: false },
      { id, managerBonus: 4, founderBonus: 7, remote: false },
      { id, managerBonus: 4, founderBonus: 7, remote: true }
    ]);
  });

  it("[R-VAG-04] gerente vago: sem teste, a menos que o fundador esteja presente", async () => {
    const { bank, id } = await running({ staff: [st("escriba"), st("guarda")] });
    const none = await businessTest(bank, id, ctxR([]));
    expect(none.test).toMatchObject({ tested: false, reason: "manager-vacant", progressGained: 0 });
    expect(none.events[0].type).toBe("business-test-skipped");
    const ask = await businessTest(bank, id, ctxR([]), { founderPresent: true });
    expect(ask.test.reason).toBe("founder-bonus-missing");
    expect(ask.pending[0]).toMatchObject({ kind: "business-founder-test", context: { entryId: id, skill: "inv" } });
    const ok = await businessTest(bank, id, ctxR([9]), { founderPresent: true, founderSkillBonus: 1 });
    expect(ok.test).toMatchObject({ tested: true, roller: "fundador", total: 10, progressGained: 1 });
  });

  it("[R-VAG-05] vaga de escriba: desvantagem nos testes de negócio", async () => {
    const { bank, id } = await running({ staff: [st("gerente"), st("guarda")] });
    const r = await businessTest(bank, id, ctxR([18, 2]));
    expect(r.test).toMatchObject({ disadvantage: true, rolls: [18, 2], d20: 2, disadvantageSources: ["vaga-escriba"] });
    expect(r.events[0].text).toMatch(/com desvantagem/);
  });

  it("[R-EXT-07] Esfinge aposentada: +8 e ignora desvantagem quando é ela quem testa (D-202)", async () => {
    const { bank, id } = await running({ staff: [xo("gerente", "esfinge-aposentada"), st("guarda")] });
    const flagged = setBusinessFlag(bank, id, "nextTestDisadvantage", true).bank;
    const r = await businessTest(flagged, id, ctxR([2]));
    expect(r.test).toMatchObject({ roller: "gerente", bonus: 8, disadvantage: false, ignoredDisadvantage: true, rolls: [2] });
    expect(r.bank.businesses[0].flags.nextTestDisadvantage).toBe(false);
    const founder = await businessTest(bank, id, ctxR([12, 4]), { founderPresent: true, founderSkillBonus: 3 });
    expect(founder.test).toMatchObject({ roller: "fundador", disadvantage: true, d20: 4 });
  });

  it("[R-EXT-54] Esfinge: uma vez a cada 7 descansos, vantagem no teste em que ela testa (D-336)", async () => {
    const { bank, id } = await running({ staff: [xo("gerente", "esfinge-aposentada"), st("guarda")] });
    // vaga de escriba (desvantagem) é ignorada pela Esfinge: a vantagem vale inteira
    const r = await businessTest(bank, id, ctxR([3, 15]), { useSphinxAdvantage: true });
    expect(r.test).toMatchObject({ roller: "gerente", advantage: true, disadvantage: false, d20: 15, rolls: [3, 15] });
    expect(r.test.perksUsed).toEqual([{ perk: "sphinx-advantage", staffId: expect.any(String) }]);
    expect(r.events[0].type).toBe("extra-advantage-used");
    // recarga: na mesma janela de 7, não
    const again = structuredClone(r.bank);
    again.businesses[0].lastTestedAtRest = null;
    expect(await acode(businessTest(again, id, ctxR([3, 15]), { useSphinxAdvantage: true }))).toBe("PERK_UNAVAILABLE");
    // janela seguinte (descanso 7): de novo
    const next = await businessTest(at(r.bank, 7), id, ctxR([3, 15]), { useSphinxAdvantage: true });
    expect(next.test.advantage).toBe(true);
    // quando o fundador testa, a vantagem da Esfinge não vale
    expect(await acode(businessTest(bank, id, ctxR([3, 15]), { useSphinxAdvantage: true, founderPresent: true, founderSkillBonus: 5 }))).toBe("PERK_UNAVAILABLE");
    // sem Esfinge
    const plain = await running();
    expect(await acode(businessTest(plain.bank, plain.id, ctxR([3, 15]), { useSphinxAdvantage: true }))).toBe("PERK_UNAVAILABLE");
  });

  it("[R-EXT-04] [R-EXT-09] Diabo contratual +9 (v1.1) e Vampiro banqueiro +8 nos testes", async () => {
    for (const [id, bonus] of [["diabo-contratual", 9], ["vampiro-banqueiro", 8]]) {
      const s = await running({ staff: [xo("gerente", id), st("escriba"), st("guarda")] });
      expect((await businessTest(s.bank, s.id, ctxR([2]))).test.bonus).toBe(bonus);
    }
  });

  it("[R-EXT-27] Automato das lentes: +1 nos testes de negócio (gerente ou fundador)", async () => {
    const { bank, id } = await running({ extraStaff: [xo("avaliador", "automato-das-lentes")] });
    const r = await businessTest(bank, id, ctxR([5]));
    expect(r.test).toMatchObject({ bonus: 5, total: 10, progressGained: 1 });
    expect(r.test.bonuses).toEqual([
      { source: "gerente", value: 4, label: "Gerente: Inteligência (Investigação)" },
      { source: "automato-das-lentes", value: 1, label: "automato-das-lentes" } // rótulo = nome do funcionário
    ]);
    const f = await businessTest(bank, id, ctxR([5]), { founderPresent: true, founderSkillBonus: 2 });
    expect(f.test.bonus).toBe(3);
  });

  it("[R-COM-13] Corrida média: o próximo teste tem desvantagem (marca da F09)", async () => {
    const { bank, id } = await running();
    const flagged = setBusinessFlag(bank, id, "nextTestDisadvantage", true).bank;
    const r = await businessTest(flagged, id, ctxR([20, 1]));
    expect(r.test).toMatchObject({ disadvantage: true, d20: 1, disadvantageSources: ["proximo-teste"] });
    expect(r.bank.businesses[0].flags.nextTestDisadvantage).toBe(false);
  });

  it("[R-COM-14] Revolta média/grave: sem teste enquanto durar (skipTestsUntilRest)", async () => {
    const { bank, id } = await running();
    const flagged = setBusinessFlag(bank, id, "skipTestsUntilRest", 7).bank;
    const r = await businessTest(flagged, id, ctxR([]));
    expect(r.test).toMatchObject({ tested: false, reason: "skipped" });
    const later = await businessTest(at(flagged, 8), id, ctxR([10]));
    expect(later.test.tested).toBe(true);
  });

  it("[R-CLI-26] Caixa dos pescadores: +2 em um teste por negócio, usado quando faz diferença (D-200)", async () => {
    const { bank, id } = await running({ clients: [cl("p", "caixa-dos-pescadores", 400)] });
    // sem diferença: não usa
    const easy = await businessTest(bank, id, ctxR([7]));
    expect(easy.test.perksUsed).toEqual([]);
    // 4 + 4 = 8 falharia; com +2 = 10 → usa
    const r = await businessTest(bank, id, ctxR([4]));
    expect(r.test).toMatchObject({ bonus: 6, total: 10, progressGained: 1, perksUsed: [{ perk: "dock-favor", entryId: "p" }] });
    expect(r.bank.clients[0].flags.dockFavorUsedIn).toEqual([id]);
    // já usado neste negócio
    const again = await businessTest(at(r.bank, 7), id, ctxR([4]));
    expect(again.test.perksUsed).toEqual([]);
    expect(await acode(businessTest(at(r.bank, 7), id, ctxR([4]), { useDockFavor: true }))).toBe("PERK_UNAVAILABLE");
    // forçado e proibido
    const forced = await businessTest(bank, id, ctxR([15]), { useDockFavor: true });
    expect(forced.test.bonus).toBe(6);
    const never = await businessTest(bank, id, ctxR([4]), { useDockFavor: false });
    expect(never.test.progressGained).toBe(0);
    // margem 4 → 6: +2 dá o 2º ponto
    const second = await businessTest(bank, id, ctxR([9]));
    expect(second.test).toMatchObject({ progressGained: 2, perksUsed: [{ perk: "dock-favor", entryId: "p" }] });
  });

  it("[R-CLI-28] Tesouro da guilda: vantagem em um teste, uma vez a cada 15 descansos (escolha do mestre — D-201)", async () => {
    const { bank, id } = await running({ level: 2, clients: [cl("g", "tesouro-da-guilda", 5000)] });
    const r = await businessTest(bank, id, ctxR([3, 17]), { useGuildAdvantage: true });
    expect(r.test).toMatchObject({ advantage: true, d20: 17, perksUsed: [{ perk: "guild-advantage", entryId: "g" }] });
    expect(r.events[0].type).toBe("client-perk-used");
    expect(r.events.at(-1).text).toMatch(/com vantagem/);
    expect(await acode(businessTest(at(r.bank, 7), id, ctxR([3, 17]), { useGuildAdvantage: true }))).toBe("PERK_UNAVAILABLE");
    // vantagem e desvantagem se anulam
    const noScribe = await running({ level: 2, staff: [st("gerente"), st("avaliador"), st("guarda")], clients: [cl("g", "tesouro-da-guilda", 5000)] });
    const both = await businessTest(noScribe.bank, noScribe.id, ctxR([9]), { useGuildAdvantage: true });
    expect(both.test).toMatchObject({ advantage: false, disadvantage: false, rolls: [9] });
  });
});

describe("conclusão e cancelamento", () => {
  it("[R-CLI-26] cancelar um negócio antes de testar limpa o favor reservado, mesmo se o id for reutilizado", async () => {
    const b = mkBank({ clients: [cl("p", "caixa-dos-pescadores", 400)] });
    const { bank, entry } = await started(b, "penhores");
    const queued = queueClientPerk(bank, "p", PERKS.DOCK_FAVOR, undefined, { businessId: entry.id }).bank;
    const cancelled = cancelBusiness(queued, entry.id).bank;
    const { bank: restarted, entry: newEntry } = await started(setOffer(cancelled, "penhores", true).bank, "penhores");
    expect(newEntry.id).toBe(entry.id);
    expect(clientPerks(restarted, undefined, { businessId: newEntry.id })[0]).toMatchObject({ queued: false, available: true });
  });

  it("[R-NEG-26] ao completar o progresso, o capital volta ao cofre com o lucro", async () => {
    const s = await started(mkBank({ founder: 1000 }), "penhores");
    expect(code(() => completeBusiness(s.bank, s.entry.id))).toBe("NOT_COMPLETE");
    const done = withProgress(s.bank, s.entry.id, 2);
    const r = completeBusiness(done, s.entry.id);
    expect(r.bank.businesses).toEqual([]);
    expect(r.bank.funds.founder).toBe(675 + 300 + 200);
    expect(r.result).toMatchObject({ capital: 300, losses: 0, profit: 200, netProfit: 200, toFounder: 500, overflow: 0 });
    expect(r.events[0]).toMatchObject({ type: "business-completed" });
    expect(r.events[0].text).toMatch(/lucro líquido é 200 po/);
  });

  it("[R-DEP-11] o capital dos depositantes volta ao cofre na conclusão (sem contar duas vezes)", async () => {
    const s = await started(mkBank({ founder: 1000, city: 600 }), "penhores", { capitalFromDeposits: { city: 300 } });
    const r = completeBusiness(withProgress(s.bank, s.entry.id, 2), s.entry.id);
    expect(r.bank.deposits.city).toBe(600);
    expect(r.bank.funds.founder).toBe(1000 - 25 + 200);
    expect(r.events.some((e) => e.type === "deposit-capital-returned")).toBe(true);
  });

  it("[R-DEP-11] capital de cliente sem perdas volta inteiro; negócio personalizado de capital 0 conclui", async () => {
    const s = await started(mkBank({ level: 2, founder: 1000, clients: [cl("g", "tesouro-da-guilda", 1000)] }), "penhores", { capitalFromDeposits: { clients: { g: 300 } } });
    const r = completeBusiness(withProgress(s.bank, s.entry.id, 2), s.entry.id);
    expect(r.bank.clients[0].amount).toBe(1000);
    expect(r.result.depositorsLost).toBe(0);
    const catalog = mergeCustom(defaultCatalog(), {
      businesses: [{ id: "favor", name: "Favor", level: 1, risk: "baixo", capital: 0, dc: 5, progress: 1, profit: 10, skill: "per" }]
    });
    const ctx = { catalog, roller: scriptedRoller([]) };
    const z = await startBusiness(mkBank({ offers: ["favor"] }), { businessId: "favor" }, ctx);
    const done = completeBusiness(withProgress(z.bank, z.entry.id, 1), z.entry.id, ctx);
    expect(done.result).toMatchObject({ capital: 0, losses: 0, toFounder: 10 });
  });

  it("[R-NEG-29] perdas não pagas são descontadas na conclusão, proporcionais entre fundador e depositantes (D-35, D-46)", async () => {
    const s = await started(mkBank({ founder: 1000, city: 800 }), "emprestimo-a-artesaos", { capitalFromDeposits: { city: 250 } });
    let b = addBusinessLoss(s.bank, s.entry.id, 50).bank; // 10% de 500
    b = withProgress(b, s.entry.id, 2);
    const r = completeBusiness(b, s.entry.id);
    // v1.1: lucro do Empréstimo a artesãos = 410 (era 450)
    expect(r.result).toMatchObject({ losses: 50, depositorsLost: 25, founderLoss: 25, founderBack: 225, profit: 410 });
    expect(r.bank.deposits.city).toBe(550 + 225);
    expect(r.bank.deposits.debt).toBe(25);
    expect(r.bank.funds.founder).toBe(1000 - 250 - 25 + 225 + 410);
    expect(r.events[0].text).toMatch(/perdas de 50 po/);
  });

  it("[R-COM-08] perda paga na hora pelo fundador não é descontada de novo", async () => {
    const s = await started(mkBank({ founder: 1000 }), "penhores");
    const paid = addBusinessLoss(s.bank, s.entry.id, 30, { payNow: true, source: "Calote" });
    expect(paid.bank.funds.founder).toBe(675 - 30);
    expect(paid.events[0].text).toMatch(/paga na hora/);
    expect(paid.bank.businesses[0].losses).toEqual({ accrued: 30, paid: 30 });
    const r = completeBusiness(withProgress(paid.bank, s.entry.id, 2), s.entry.id);
    expect(r.result.losses).toBe(0);
    expect(r.bank.funds.founder).toBe(645 + 500);
  });

  it("[R-COM-09] a soma das perdas nunca passa do capital investido", async () => {
    const s = await started(mkBank({ founder: 1000 }), "penhores");
    const a = addBusinessLoss(s.bank, s.entry.id, 250);
    expect(a.applied).toBe(250);
    const b = addBusinessLoss(a.bank, s.entry.id, 100);
    expect(b).toMatchObject({ applied: 50, capped: 50 });
    expect(b.events[0].text).toMatch(/além do capital/);
    expect(b.bank.businesses[0].losses.accrued).toBe(300);
    const zero = addBusinessLoss(b.bank, s.entry.id, 10, { payNow: true });
    expect(zero.applied).toBe(0);
    expect(zero.bank.funds.founder).toBe(b.bank.funds.founder);
    expect(code(() => addBusinessLoss(s.bank, s.entry.id, -1))).toBe("INVALID_AMOUNT");
    expect(code(() => addBusinessLoss({ ...s.bank, funds: { founder: 0, items: [] } }, s.entry.id, 10, { payNow: true }))).toBe("INSUFFICIENT_FUNDS");
    const r = completeBusiness(withProgress(b.bank, s.entry.id, 2), s.entry.id);
    expect(r.result).toMatchObject({ losses: 300, founderBack: 0, toFounder: 200 });
  });

  it("[R-COM-10] Calote grave: o negócio continua até o fim, sem lucro (D-36)", async () => {
    const s = await started(mkBank({ founder: 1000 }), "penhores");
    const b = setBusinessFlag(s.bank, s.entry.id, "noProfit", true).bank;
    expect(b.businesses[0].noProfit).toBe(true);
    const r = completeBusiness(withProgress(b, s.entry.id, 2), s.entry.id);
    expect(r.result).toMatchObject({ profit: 0, netProfit: 0, toFounder: 300 });
    expect(r.events[0].text).toMatch(/não gerou lucro/);
  });

  it("[R-EXT-24] [R-EXT-33] Dragonete guarda 3% e Dao retém 5% do lucro de cada negócio (v1.1)", async () => {
    const extraStaff = [xo("avaliador", "dragonete-avaliador"), xo("tesoureiro", "dao-contador-de-gemas")];
    const s = await started(mkBank({ founder: 5000, extraStaff }), "reforma-de-uma-taverna");
    const r = completeBusiness(withProgress(s.bank, s.entry.id, 3), s.entry.id);
    expect(r.result.cuts).toEqual([
      // lucro da Reforma de uma taverna = 710 (v1.1): 3% = 21,3 → 21; 5% = 35,5 → 36
      { source: "dragonete-avaliador", name: "dragonete-avaliador", amount: 21 },
      { source: "dao-contador-de-gemas", name: "dao-contador-de-gemas", amount: 36 }
    ]);
    expect(r.result.netProfit).toBe(710 - 57);
    expect(r.events.filter((e) => e.type === "profit-cut")).toHaveLength(2);
  });

  it("[R-NIV-12] o lucro quita primeiro o saque além do saldo (D-184)", async () => {
    const s = await started(mkBank({ founder: 1000, overdraft: 150 }), "penhores");
    const r = completeBusiness(withProgress(s.bank, s.entry.id, 2), s.entry.id);
    expect(r.result).toMatchObject({ overdraftApplied: 150, toFounder: 350 });
    expect(r.bank.overdraft).toBe(0);
    // só o lucro líquido quita (D-205): o capital volta inteiro ao fundador
    const big = await started(mkBank({ founder: 1000, overdraft: 1000, extraStaff: [xo("tesoureiro", "dao-contador-de-gemas")] }), "penhores");
    const r2 = completeBusiness(withProgress(big.bank, big.entry.id, 2), big.entry.id);
    // Dao retém 5% (v1.1) de 200 = 10 → líquido 190
    expect(r2.result).toMatchObject({ netProfit: 190, overdraftApplied: 190, toFounder: 300 });
    expect(r2.bank.overdraft).toBe(810);
  });

  it("[R-NEG-26] capital e lucro voltam todos ao saldo do fundador, mesmo com a arca cheia (v1.1, D-304)", async () => {
    const s = await started(mkBank({ founder: 2900, size: "arca", city: 3000 }), "penhores");
    const r = completeBusiness(withProgress(s.bank, s.entry.id, 2), s.entry.id);
    expect(r.result.kept).toBe(500);
    expect(r.result.overflow).toBe(0);
    expect(r.bank.funds.founder).toBe(s.bank.funds.founder + 500);
  });

  it("[R-CLI-37] [R-CLI-33] perdas do capital de clientes passam pelas regras do cliente (D-198, D-199)", async () => {
    const clients = [cl("inf", "contas-de-um-senhor-dos-nove-infernos", 1000), cl("rr", "reserva-real", 1000)];
    const s = await started(mkBank({ level: 3, founder: 5000, clients }), "penhores", { capitalFromDeposits: { clients: { inf: 100, rr: 100 } } });
    let b = addBusinessLoss(s.bank, s.entry.id, 150).bank; // 50%
    b = withProgress(b, s.entry.id, 2);
    const r = completeBusiness(b, s.entry.id);
    expect(r.result.depositorsLost).toBe(100);
    expect(r.result.founderLoss).toBe(50);
    expect(r.bank.clients.find((x) => x.id === "inf").amount).toBe(950);
    expect(r.bank.clients.find((x) => x.id === "rr").amount).toBe(950);
    expect(r.bank.deposits.debt).toBe(50); // só a Reserva vira dívida; Nove Infernos cobra favores
    expect(r.pending.map((p) => p.kind)).toEqual(expect.arrayContaining(["client-favor", "crown-crime"]));
  });

  it("[R-DEP-13] perda do capital de um cliente que já saiu vira dívida com ele", async () => {
    const s = await started(mkBank({ level: 3, founder: 5000, clients: [cl("c", "tesouro-da-guilda", 1000)] }), "penhores", { capitalFromDeposits: { clients: { c: 300 } } });
    let b = addBusinessLoss(s.bank, s.entry.id, 30).bank;
    b = withProgress(b, s.entry.id, 2);
    b.clients = [];
    const r = completeBusiness(b, s.entry.id);
    expect(r.bank.deposits.clientDebt).toEqual({ c: 30 });
    expect(r.events.some((e) => e.type === "client-deposit-returned-to-owner")).toBe(true);
  });

  it("[R-EXT-05] recusar o favor do Diabo cancela o negócio: capital volta menos perdas, sem lucro (D-43)", async () => {
    const s = await started(mkBank({ founder: 1000 }), "penhores");
    const b = addBusinessLoss(s.bank, s.entry.id, 100).bank;
    const r = cancelBusiness(b, s.entry.id, { reason: "favor do Diabo recusado" });
    expect(r.bank.businesses).toEqual([]);
    expect(r.result).toMatchObject({ losses: 100, profit: 0, toFounder: 200 });
    expect(r.bank.funds.founder).toBe(675 + 200);
    expect(r.events[0]).toMatchObject({ type: "business-cancelled", reason: "favor do Diabo recusado" });
    const def = cancelBusiness(s.bank, s.entry.id);
    expect(def.events[0].reason).toBe("Cancelado pelo Mestre");
    const extraStaff = [xo("tesoureiro", "dao-contador-de-gemas")];
    const dao = await started(mkBank({ founder: 1000, extraStaff }), "penhores");
    expect(cancelBusiness(dao.bank, dao.entry.id).result.cuts).toEqual([]);
  });
});

describe("favores durante o descanso", () => {
  it("[R-CLI-26] [R-CLI-28] [R-EXT-54] oferece os favores que se aplicam antes de rolar", async () => {
    let { bank, entry } = await started(mkBank({
      level: 2, extraStaff: [xo("gerente", "esfinge-aposentada")],
      clients: [cl("p", "caixa-dos-pescadores", 400), cl("g", "tesouro-da-guilda", 5000)]
    }), "reforma-de-uma-taverna");
    bank = at(bank, 6);
    const roller = scriptedRoller([1, 11]);
    const ctx = { roller, chooseBusinessPerks: async ({ entry: requested, options }) => {
      expect(requested.id).toBe(entry.id);
      expect(roller.calls).toEqual([]);
      expect(options.map((o) => o.key)).toEqual(["useDockFavor", "useGuildAdvantage", "useSphinxAdvantage"]);
      expect(options[0].defaultValue).toBe("auto");
      return { useDockFavor: true, useGuildAdvantage: true };
    } };
    const rolled = await businessTest(bank, entry.id, ctx);
    expect(rolled.test).toMatchObject({ total: 21, advantage: true });
    expect(rolled.test.perksUsed.map((p) => p.perk)).toEqual([PERKS.GUILD_ADVANTAGE, PERKS.DOCK_FAVOR]);
  });

  it("[R-CLI-26] [R-CLI-28] reserva e plano já definidos permanecem aplicados", async () => {
    let { bank, entry } = await started(mkBank({
      level: 2, extraStaff: [xo("gerente", "esfinge-aposentada")],
      clients: [cl("p", "caixa-dos-pescadores", 400), cl("g", "tesouro-da-guilda", 5000)]
    }), "reforma-de-uma-taverna");
    bank = queueClientPerk(at(bank, 6), "p", PERKS.DOCK_FAVOR, undefined, { businessId: entry.id }).bank;
    let offered = false;
    const ctx = { roller: scriptedRoller([1, 11]), chooseBusinessPerks: async ({ options }) => {
      offered = true;
      expect(options.map((o) => o.key)).toEqual(["useSphinxAdvantage"]);
      return { useDockFavor: false, useGuildAdvantage: false };
    } };
    const rolled = await businessTest(bank, entry.id, ctx, { useGuildAdvantage: true });
    expect(offered).toBe(true);
    expect(rolled.test).toMatchObject({ total: 21, advantage: true });
    expect(rolled.test.perksUsed.map((p) => p.perk)).toEqual([PERKS.GUILD_ADVANTAGE, PERKS.DOCK_FAVOR]);

    const allPlanned = await businessTest(bank, entry.id, {
      roller: scriptedRoller([1, 11]), chooseBusinessPerks: async () => { throw new Error("Já está tudo decidido"); }
    }, { useGuildAdvantage: true, useSphinxAdvantage: false });
    expect(allPlanned.test).toMatchObject({ total: 21, advantage: true });
  });

  it("[R-CLI-28] pode guardar o favor para outro teste", async () => {
    const { bank, entry } = await started(mkBank({ level: 2, clients: [cl("g", "tesouro-da-guilda", 5000)] }), "penhores");
    const ctx = { roller: scriptedRoller([11]), chooseBusinessPerks: async () => undefined };
    const rolled = await businessTest(at(bank, 6), entry.id, ctx);
    expect(rolled.test).toMatchObject({ total: 15, advantage: false, perksUsed: [] });
    expect(clientPerks(rolled.bank)[0].available).toBe(true);
  });
});

describe("auxiliares para complicações", () => {
  it("[R-COM-11] Assalto leve: perde-se 1 ponto de progresso (sem ficar negativo)", async () => {
    const s = await started(mkBank(), "reforma-de-uma-taverna");
    const b = withProgress(s.bank, s.entry.id, 2);
    const r = loseProgress(b, s.entry.id, 1);
    expect(r).toMatchObject({ lost: 1 });
    expect(r.bank.businesses[0].progress).toBe(1);
    expect(loseProgress(b, s.entry.id, 5).bank.businesses[0].progress).toBe(0);
    expect(code(() => loseProgress(b, s.entry.id, 1.5))).toBe("INVALID_AMOUNT");
    expect(code(() => loseProgress(b, s.entry.id, -1))).toBe("INVALID_AMOUNT");
    expect(code(() => loseProgress(b, "x", 1))).toBe("NOT_FOUND");
  });

  it("[R-COM-12] Fiscal grave: o negócio perde todo o progresso", async () => {
    const s = await started(mkBank(), "reforma-de-uma-taverna");
    const r = resetProgress(withProgress(s.bank, s.entry.id, 2), s.entry.id);
    expect(r.bank.businesses[0].progress).toBe(0);
    expect(r.lost).toBe(2);
  });

  it("[R-COM-13] marcas de negócio: só chaves conhecidas", async () => {
    const s = await started(mkBank(), "penhores");
    expect(code(() => setBusinessFlag(s.bank, s.entry.id, "qualquer", 1))).toBe("INVALID_FLAG");
    expect(code(() => setBusinessFlag(s.bank, "x", "noProfit", true))).toBe("NOT_FOUND");
    const r = setBusinessFlag(s.bank, s.entry.id, "firstTestDisadvantage", true);
    expect(r.bank.businesses[0].flags.firstTestDisadvantage).toBe(true);
    expect(s.bank.businesses[0].flags.firstTestDisadvantage).toBe(false);
  });
});

describe("iniciar um negócio com o ouro da ficha do fundador (D-289)", () => {
  it("[R-NEG-01] com o cofre cheio de depósitos, o fundador paga capital e folha com o ouro da ficha", async () => {
    const b = mkBank({ founder: 100 });
    const q = startQuote(b, { businessId: "penhores", sheetGold: 500 });
    expect(q).toMatchObject({ total: 325, available: 600, fromVault: 100, fromSheet: 225, canPayCapital: true, canPayPayroll: true });
    const r = await startBusiness(b, { businessId: "penhores", sheetGold: 500 }, ctxR([]));
    expect(r.started).toBe(true);
    expect(r.fromSheet).toBe(225);
    expect(r.bank.funds.founder).toBe(0);
    const pays = r.bank.ledger.map((l) => [l.type, l.amount, l.source]);
    expect(pays).toEqual([["capital-negocio", -100, "vault"], ["capital-negocio", -200, "external"], ["folha", -25, "external"]]);
    expect(r.bank.ledger[1].contributors).toEqual([{ actorId: "a", amount: 200 }]);
  });

  it("[R-NEG-01] sem saldo no cofre, tudo sai da ficha; sem ouro suficiente na ficha, nada acontece", async () => {
    const b = mkBank({ founder: 0 });
    const r = await startBusiness(b, { businessId: "penhores", sheetGold: 325 }, ctxR([]));
    expect(r.fromSheet).toBe(325);
    expect(r.bank.ledger.every((l) => l.source === "external")).toBe(true);
    expect(await acode(startBusiness(b, { businessId: "penhores", sheetGold: 299 }, ctxR([])))).toBe("INSUFFICIENT_FUNDS");
    expect(code(() => startQuote(b, { businessId: "penhores", sheetGold: -1 }))).toBe("INVALID_AMOUNT");
    const semFolha = await startBusiness(b, { businessId: "penhores", sheetGold: 310 }, ctxR([]));
    expect(semFolha.started).toBe(false);
    expect(semFolha.events[0].text).toContain("ouro após o capital: 10 po");
  });
});

describe("B1/B2 — perícia com atributo escolhido e negócios personalizados", () => {
  const feira = { id: "feira", name: "Feira", level: 1, risk: "baixo", capital: 100, dc: 9, progress: 1, profit: 50, skill: "itm", ability: "int" };
  const withFeira = (extra = []) => mergeCustom(defaultCatalog(), { businesses: [feira, ...extra] });

  async function runningFeira(opts = {}) {
    const catalog = withFeira();
    const s = await startBusiness(mkBank({ offers: ["feira"], ...opts }), { businessId: "feira" }, { catalog, roller: scriptedRoller([]) });
    return { bank: at(s.bank, 6), id: s.entry.id, entry: s.entry, catalog };
  }

  it("[R-B1-06] a entrada do negócio guarda perícia, atributo e o texto \"Atributo (Perícia)\"", async () => {
    const { entry } = await runningFeira();
    expect(entry).toMatchObject({ skill: "itm", ability: "int", skillText: "Inteligência (Intimidação)", dc: 9, required: 1, profit: 50, capital: 100 });
    const book = await started(mkBank(), "penhores");
    expect(book.entry).toMatchObject({ skill: "inv", ability: "int", skillText: "Inteligência (Investigação)" });
  });

  it("[R-B1-05] o fundador usa o bônus do par (perícia, atributo); sem ele, o gerente testa com o próprio bônus", async () => {
    const { bank, id, catalog } = await runningFeira();
    const ctx = (v) => ({ catalog, roller: scriptedRoller(v) });
    const r = await businessTest(bank, id, ctx([3]), { founderPresent: true, founderSkillBonus: { itm: 9, "itm:int": 2 } });
    expect(r.test).toMatchObject({ roller: "fundador", bonus: 2, total: 5 });
    expect(r.events[0]).toMatchObject({ skillText: "Inteligência (Intimidação)" });
    expect(r.events[0].text).toMatch(/O fundador testa Inteligência \(Intimidação\) — d20 3 \+ 2 = 5/);
    const onlyDefault = await businessTest(bank, id, ctx([3]), { founderPresent: true, founderSkillBonus: { itm: 9 } });
    expect(onlyDefault.test).toMatchObject({ roller: "gerente", bonus: 4 });
    expect(onlyDefault.events[0].text).toMatch(/O gerente testa Inteligência \(Intimidação\)/);
  });

  it("[R-B1-05] [R-B1-03] gerente vago: o pedido ao fundador mostra o teste com o atributo escolhido", async () => {
    const { bank, id, catalog } = await runningFeira({ staff: [st("escriba"), st("guarda")] });
    const ask = await businessTest(bank, id, { catalog, roller: scriptedRoller([]) }, { founderPresent: true });
    expect(ask.pending[0].context).toEqual({ entryId: id, skill: "itm", ability: "int", skillText: "Inteligência (Intimidação)" });
    expect(ask.pending[0].prompt).toMatch(/com Inteligência \(Intimidação\)/);
  });

  it("[R-B1-06] entrada antiga sem atributo usa o atributo padrão da perícia", async () => {
    const s = await started(mkBank(), "penhores");
    const old = at(s.bank, 6);
    delete old.businesses[0].ability;
    const r = await businessTest(old, s.entry.id, ctxR([3]), { founderPresent: true, founderSkillBonus: { inv: 5 } });
    expect(r.test).toMatchObject({ roller: "fundador", bonus: 5 });
    expect(r.events[0].text).toMatch(/testa Inteligência \(Investigação\)/);
  });

  it("[R-B2-02] o negócio em andamento continua até o fim mesmo depois de excluído ou editado (D-382)", async () => {
    const { bank, id, catalog } = await runningFeira();
    const edited = mergeCustom(defaultCatalog(), { businesses: [{ ...feira, dc: 30, profit: 1, ability: "cha" }] });
    const gone = defaultCatalog();
    const t = await businessTest(bank, id, { catalog: gone, roller: scriptedRoller([10]) }, { founderPresent: true, founderSkillBonus: { "itm:int": 0 } });
    expect(t.test).toMatchObject({ tested: true, dc: 9, complete: true });
    const done = completeBusiness(t.bank, id, { catalog: gone });
    expect(done.bank.businesses).toEqual([]);
    expect(done.bank.funds.founder).toBe(bank.funds.founder + 150);
    const t2 = await businessTest(bank, id, { catalog: edited, roller: scriptedRoller([10]) });
    expect(t2.test).toMatchObject({ dc: 9 });
    expect(t2.events[0].text).toMatch(/Inteligência \(Intimidação\)/);
    expect(catalog.businesses.feira.dc).toBe(9);
  });

  it("[R-B1-04] [R-B2-01] criar/editar negócio personalizado valida perícia e atributo", () => {
    const a = upsertCustomBusiness(undefined, feira);
    expect(a.custom.businesses).toEqual([feira]);
    expect(a.item).toMatchObject({ id: "feira", ability: "int", skillText: "Inteligência (Intimidação)", custom: true });
    const b = upsertCustomBusiness({ clients: [{ id: "c" }], businesses: [feira, { ...feira, id: "outra" }] }, { ...feira, name: "Feira nova", ability: "wis" });
    expect(b.custom.businesses.map((x) => [x.id, x.name])).toEqual([["outra", "Feira"], ["feira", "Feira nova"]]);
    expect(b.custom.clients).toEqual([{ id: "c" }]);
    expect(b.item.skillText).toBe("Sabedoria (Intimidação)");
    expect(code(() => upsertCustomBusiness({}, { ...feira, ability: "sorte" }))).toBe("CUSTOM_INVALID");
    expect(code(() => upsertCustomBusiness({}, { ...feira, skill: "xyz" }))).toBe("CUSTOM_INVALID");
    expect(code(() => upsertCustomBusiness({}, { ...feira, id: "penhores" }))).toBe("CUSTOM_ID_CONFLICT");
  });

  it("[R-B2-01] excluir: só negócios personalizados; os do livro não podem ser excluídos", () => {
    const custom = { clients: [], businesses: [feira, { ...feira, id: "outra" }] };
    const next = removeCustomBusiness(custom, "feira");
    expect(next.businesses.map((x) => x.id)).toEqual(["outra"]);
    expect(custom.businesses).toHaveLength(2);
    expect(code(() => removeCustomBusiness(custom, "penhores"))).toBe("BOOK_BUSINESS");
    expect(code(() => removeCustomBusiness(custom, "nada"))).toBe("UNKNOWN_BUSINESS");
    expect(code(() => removeCustomBusiness(undefined, "nada"))).toBe("UNKNOWN_BUSINESS");
  });

  it("[R-B2-03] aviso antes de excluir: lista os bancos em que o negócio está em andamento", async () => {
    const { bank, id } = await runningFeira();
    const other = { ...mkBank(), id: "b2", name: "Outro", businesses: [{ id: "x", businessId: "penhores" }] };
    expect(customBusinessUsage({ b: bank, b2: other }, "feira")).toEqual([
      { bankId: "b", bankName: "Banco", entryId: id, progress: 0, required: 1 }
    ]);
    expect(customBusinessUsage([other, null, {}], "feira")).toEqual([]);
    expect(customBusinessUsage(undefined, "feira")).toEqual([]);
  });
});


describe("G06/B5 — teste de negócio pelo contrato de rolagem v2 e bônus manuais", () => {
  /** Roller que guarda (fórmula, meta) e devolve as respostas dadas (número = { total }). */
  function metaRoller(answers) {
    const queue = [...answers];
    const calls = [];
    const roller = async (formula, meta) => {
      calls.push({ formula, meta });
      const a = queue.shift();
      return typeof a === "number" ? { total: a } : a;
    };
    roller.calls = calls;
    return roller;
  }
  async function running(opts = {}) {
    const s = await started(mkBank(opts), "penhores");
    return { bank: at(s.bank, 6), id: s.entry.id };
  }

  it("[R-G06-05] o d20 passa por rollCheck: meta kind \"check\", checkType \"business\", CD, parcelas e modo", async () => {
    const { bank, id } = await running({ extraStaff: [xo("avaliador", "automato-das-lentes")], clients: [cl("p", "caixa-dos-pescadores", 400)] });
    const roller = metaRoller([12]);
    const r = await businessTest(bank, id, { roller }, { useDockFavor: true });
    expect(roller.calls).toHaveLength(1);
    expect(roller.calls[0]).toEqual({
      formula: "1d20",
      meta: {
        kind: "check", checkType: "business", label: "Penhores: gerente testa Inteligência (Investigação) contra CD 10", secret: false,
        dc: 10, mode: null, modeSources: { advantage: false, disadvantage: false },
        context: { entryId: id, businessId: "penhores", roller: "gerente" },
        bonusParts: [
          { label: "Gerente: Inteligência (Investigação)", value: 4 }, { label: "automato-das-lentes", value: 1 },
          { label: "Favor da doca (Caixa dos pescadores)", value: 2 }
        ]
      }
    });
    expect(r.test).toMatchObject({ d20: 12, bonus: 7, total: 19, roll: { die: 12, total: 19, success: true } });
  });

  it("[R-G06-05] a interface pode mudar o modo, mandar os dados e um bônus na hora (extraBonus)", async () => {
    const { bank, id } = await running();
    const r = await businessTest(bank, id, { roller: metaRoller([{ total: 0, dice: [3, 9], mode: "advantage", extraBonus: -2 }]) });
    expect(r.test).toMatchObject({ advantage: true, disadvantage: false, d20: 9, rolls: [3, 9], bonus: 2, total: 11, progressGained: 1 });
    expect(r.test.bonuses.at(-1)).toEqual({ source: "extra", value: -2, label: "Bônus na hora (Mestre)" });
    expect(r.events.at(-1).text).toBe("Penhores: O gerente testa Inteligência (Investigação) com vantagem — d20 9 + 2 = 11 contra CD 10 (+1 de progresso; progresso 1/2).");
  });

  it("[R-B5-03] [R-B5-04] bônus manuais de negócio: parcelas manuais, vantagem/desvantagem, nomes no evento", async () => {
    const { bank, id } = await running();
    let b = addManualBonus(bank, { name: "Bênção do templo", target: "business", value: 2 }).bank;
    b = addManualBonus(b, { name: "Investigação manual", target: "investigation", value: 5 }).bank; // outro alvo: não vale
    const roller = metaRoller([3]);
    const r = await businessTest(b, id, { roller });
    expect(roller.calls[0].meta.bonusParts.at(-1)).toEqual({ label: "Bênção do templo", value: 2, manual: true });
    expect(r.test).toMatchObject({ bonus: 6, total: 9, manualBonuses: ["Bênção do templo"] });
    expect(r.test.bonuses.at(-1)).toEqual({ source: "manual", value: 2, label: "Bênção do templo", bonusId: "bonus" });
    expect(r.events.at(-1)).toMatchObject({ manualBonuses: ["Bênção do templo"], mode: null });
    expect(r.events.at(-1).text).toMatch(/Bônus manuais: Bênção do templo\.$/);
    // vantagem manual: dois d20
    const adv = addManualBonus(bank, { name: "Sorte", target: "business", mode: "advantage" }).bank;
    expect((await businessTest(adv, id, ctxR([2, 14]))).test).toMatchObject({ advantage: true, d20: 14, bonus: 4, manualBonuses: ["Sorte"] });
    // desligado: não vale
    const off = updateManualBonus(adv, "bonus", { active: false }).bank;
    expect((await businessTest(off, id, ctxR([2]))).test).toMatchObject({ advantage: false, manualBonuses: [] });
  });

  it("[R-B5-03] desvantagem manual: a Esfinge não a ignora; vantagem e desvantagem de origens diferentes se anulam (D-391)", async () => {
    const sphinx = await running({ staff: [xo("gerente", "esfinge-aposentada"), st("guarda")] }); // vaga de escriba
    const dis = addManualBonus(sphinx.bank, { name: "Fiscal na porta", target: "business", mode: "disadvantage" }).bank;
    expect((await businessTest(dis, sphinx.id, ctxR([15, 4]))).test).toMatchObject({ disadvantage: true, d20: 4, ignoredDisadvantage: true });
    const both = await businessTest(dis, sphinx.id, ctxR([15]), { useSphinxAdvantage: true });
    expect(both.test).toMatchObject({ advantage: false, disadvantage: false, rolls: [15] });
  });

  it("[R-G06-03] desvantagem do eco \"Clima ruim\" (opção echoDisadvantage) — vira mais uma fonte de desvantagem", async () => {
    const { bank, id } = await running();
    const r = await businessTest(bank, id, ctxR([15, 4]), { echoDisadvantage: true });
    expect(r.test).toMatchObject({ disadvantage: true, d20: 4, disadvantageSources: ["eco-clima-ruim"] });
  });

  it("[R-EXT-18] [R-G06-05] o d6 ao iniciar um negócio (Diabrete, Mímico) leva a tabela das 6 faces no meta", async () => {
    const roller = metaRoller([1]);
    const r = await startBusiness(mkBank({ extraStaff: [xo("tesoureiro", "mimico-domesticado")] }), { businessId: "penhores", gmApproved: true }, { roller });
    expect(r.pending[0].kind).toBe("complication");
    const { formula, meta } = roller.calls[0];
    expect(formula).toBe("1d6");
    expect(meta).toMatchObject({ kind: "business-start-d6", label: "mimico-domesticado: d6 (Penhores)", context: { entryId: r.entry.id } });
    expect(meta.table.rows.map((x) => x.range[0])).toEqual([1, 2, 3, 4, 5, 6]);
    expect(meta.table.rows[0].label).not.toBe("Nada acontece");
    expect(meta.table.rows[5].label).toBe("Nada acontece");
  });
});
