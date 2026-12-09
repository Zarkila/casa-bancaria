import { describe, it, expect } from "vitest";
import {
  complicationTrigger, baseSeverity, rollComplicationType, adjustSeverity, complicationOptions,
  applyComplication, resolvePendingComplication, checkAndResolve
} from "../../scripts/rules/complications.mjs";
import { completeBusiness } from "../../scripts/rules/business.mjs";
import { skeletonsDiscovered } from "../../scripts/rules/assault.mjs";
import { moduleCooldownKey } from "../../scripts/rules/modules.mjs";
import { PANIC_EFFECT } from "../../scripts/rules/deposits.mjs";
import { blankBank } from "../../scripts/rules/state.mjs";
import { defaultCatalog } from "../../scripts/rules/data/index.mjs";
import { scriptedRoller } from "./helpers.mjs";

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
    id: extra.id ?? `${role}-${seq}`, role, tier, extraordinaryId: null,
    name: `${role} ${tier}`, status: "ativo", readyAtRest: null, suspect: false, count: 1, ...extra
  };
}
const xo = (role, extraordinaryId, extra = {}) => st(role, null, { extraordinaryId, name: "", id: extraordinaryId, ...extra });
const cl = (id, clientId, amount = 0, extra = {}) => {
  const def = defaultCatalog().clients[clientId];
  return { id, clientId, name: def.name, amount, item: null, flags: {}, ...extra };
};

/** Entrada de negócio em andamento. */
function biz(id, { risk = "medio", capital = 1000, progress = 1, required = 3, sources, flags = {} } = {}) {
  return {
    id, businessId: id, name: `Negócio ${id}`, level: 1, risk, skill: "inv", skillText: "Investigação", dc: 12,
    required, profit: 500, capital, capitalSources: sources ?? { founder: capital, city: 0, clients: {} },
    progress, startedAtRest: 0, lastTestedAtRest: 5, losses: { accrued: 0, paid: 0 }, noProfit: false,
    flags: { firstTestDisadvantage: false, nextTestDisadvantage: false, skipTestsUntilRest: null, ...flags }
  };
}

/** Banco aberto (descanso 0), nível 2 com a equipe exigida comum; folha = 45 po. */
function mkBank({
  level = 2, founder = 10000, city = 0, clients = [], staff, without = [], extraStaff = [], modules = [],
  businesses = [biz("a")], rest = 5
} = {}) {
  const b = blankBank();
  Object.assign(b, { id: "b", name: "Banco", founderActorId: "x", authorized: true, level });
  b.clock = { rest, openedAtRest: 0 };
  b.vault = { ...b.vault, size: "camara" };
  b.funds = { founder, items: [] };
  b.deposits = { city, debt: 0 };
  b.clients = clients;
  b.modules = modules;
  b.businesses = businesses;
  if (staff) {
    b.staff = staff;
  } else {
    const req = defaultCatalog().levels[level].requiredStaff;
    for (const [role, n] of Object.entries(req)) {
      if (without.includes(role)) continue;
      for (let i = 0; i < n; i++) b.staff.push(st(role, "comum", { id: `${role}-${i + 1}` }));
    }
  }
  b.staff.push(...extraStaff);
  return b;
}
const ctxR = (vals = []) => ({ roller: scriptedRoller(vals) });
const entry = (bank, id = "a") => bank.businesses.find((x) => x.id === id);
const apply = (bank, args, rolls = []) => applyComplication(bank, { businessId: "a", ...args }, ctxR(rolls));
const adj = (bank, type, severity) => adjustSeverity(bank, { type, severity });

describe("gatilho e gravidade", () => {
  it("[R-COM-03] [R-COM-35] o gatilho depende do risco e da margem (D-113)", () => {
    expect(complicationTrigger("baixo", -1)).toBe(true);
    expect(complicationTrigger("baixo", 0)).toBe(false);
    expect(complicationTrigger("medio", 0)).toBe(true);
    expect(complicationTrigger("medio", 1)).toBe(true);
    expect(complicationTrigger("medio", 2)).toBe(false);
    expect(complicationTrigger("alto", 0)).toBe(true);
    expect(complicationTrigger("alto", 4)).toBe(true);
    expect(complicationTrigger("alto", 5)).toBe(false);
    expect(code(() => complicationTrigger("enorme", 0))).toBe("INVALID_RISK");
    expect(code(() => complicationTrigger("baixo", "x"))).toBe("INVALID_MARGIN");
    expect(code(() => complicationTrigger("baixo", NaN))).toBe("INVALID_MARGIN");
  });

  it("[R-COM-06] gravidade pelo resultado, sempre limitada à gravidade máxima do risco", () => {
    expect(baseSeverity(-10, "baixo")).toBe("leve");
    expect(baseSeverity(0, "medio")).toBe("leve");
    expect(baseSeverity(-4, "medio")).toBe("media");
    expect(baseSeverity(-10, "medio")).toBe("media");
    expect(baseSeverity(3, "alto")).toBe("leve");
    expect(baseSeverity(-1, "alto")).toBe("media");
    expect(baseSeverity(-4, "alto")).toBe("media");
    expect(baseSeverity(-5, "alto")).toBe("grave");
    expect(code(() => baseSeverity(null, "alto"))).toBe("INVALID_MARGIN");
  });

  it("[R-COM-04] o d6 define o tipo: 1 Calote, 2 Assalto, 3 Fiscal, 4 Corrida, 5 Revolta, 6 Fraude", async () => {
    const ctx = ctxR([1, 2, 3, 4, 5, 6]);
    const types = [];
    for (let i = 0; i < 6; i++) types.push((await rollComplicationType(ctx)).type);
    expect(types).toEqual(["calote", "assalto", "fiscal", "corrida", "revolta", "fraude"]);
    expect(ctx.roller.calls).toEqual(Array(6).fill("1d6")); // legado: o d8 (v1.1) entra na G04
    // v1.1: a ordem tem 8 tipos (7 Sabotagem, 8 Vazamento); fora dela, resultado inválido
    expect(await acode(rollComplicationType(ctxR([9])))).toBe("INVALID_ROLL");
  });
});

describe("ajustes de grau", () => {
  it("[R-VAG-06] vaga de avaliador: Calote e Fraude um grau mais graves (outros tipos não)", () => {
    const b = mkBank({ without: ["avaliador"] });
    expect(adj(b, "calote", "leve").severity).toBe("media");
    expect(adj(b, "fraude", "media").severity).toBe("grave");
    expect(adj(b, "fiscal", "leve").severity).toBe("leve");
    expect(adj(b, "calote", "leve").steps[0].source).toBe("vaga-avaliador");
    expect(adj(mkBank(), "calote", "leve")).toMatchObject({ severity: "leve", ignored: false, steps: [] });
  });

  it("[R-COM-32] um grau mais grave pode passar da gravidade máxima do risco (D-39), até grave", () => {
    const b = mkBank({ without: ["avaliador"] });
    // risco baixo só gera leve; com a vaga, vira média
    expect(adj(b, "calote", baseSeverity(-8, "baixo")).severity).toBe("media");
    expect(adj(b, "calote", "grave").severity).toBe("grave");
  });

  it("[R-EXT-11] Vampiro banqueiro: toda Corrida ao balcão um grau mais grave", () => {
    const b = mkBank({ extraStaff: [xo("gerente", "vampiro-banqueiro")] });
    expect(adj(b, "corrida", "leve").severity).toBe("media");
    expect(adj(b, "corrida", "media").severity).toBe("grave");
    expect(adj(b, "fiscal", "leve").severity).toBe("leve");
    // v1.1 (R-EXT-55, dado lido pelo código atual): Vampiro deixa o Calote um grau menos grave
    expect(adj(b, "calote", "media").severity).toBe("leve");
  });

  it("[R-CLI-31] Ouro sem nome: Fiscal um grau mais grave, com lembrete do dono perigoso", async () => {
    const b = mkBank({ clients: [cl("c1", "ouro-sem-nome", 500)] });
    const r = adj(b, "fiscal", "leve");
    expect(r.severity).toBe("media");
    expect(r.reminders.some((t) => t.includes("perigoso"))).toBe(true);
    expect(adj(b, "calote", "leve").reminders).toEqual([]);
    const applied = await apply(b, { type: "fiscal", severity: "leve" });
    expect(entry(applied.bank).losses.accrued).toBe(80);
    expect(applied.events.some((e) => e.type === "complication-reminder" && e.text.includes("perigoso"))).toBe(true);
  });

  it("[R-EXT-26] [R-COM-33] Automato das lentes: Fraude um grau menos grave; leve é ignorada (D-40)", () => {
    const b = mkBank({ extraStaff: [xo("avaliador", "automato-das-lentes")] });
    expect(adj(b, "fraude", "grave").severity).toBe("media");
    expect(adj(b, "fraude", "media").severity).toBe("leve");
    expect(adj(b, "fraude", "leve")).toMatchObject({ ignored: true, ignoredBy: "D-40", severity: null });
  });

  it("[R-EXT-29] [R-COM-33] Bruxa: Calote um grau menos grave; Calote leve é ignorado", () => {
    const b = mkBank({ extraStaff: [xo("avaliador", "bruxa")] });
    expect(adj(b, "calote", "grave").severity).toBe("media");
    expect(adj(b, "calote", "leve").ignored).toBe(true);
  });

  it("[R-CLI-23] Fundos do templo: Corrida grave vira média (também depois do Vampiro — D-240)", () => {
    const b = mkBank({ clients: [cl("t", "fundos-do-templo", 500)] });
    expect(adj(b, "corrida", "grave").severity).toBe("media");
    expect(adj(b, "corrida", "leve").severity).toBe("leve");
    const v = mkBank({ clients: [cl("t", "fundos-do-templo", 500)], extraStaff: [xo("gerente", "vampiro-banqueiro")] });
    const r = adj(v, "corrida", "media");
    expect(r.severity).toBe("media");
    expect(r.steps.map((s) => s.kind)).toEqual(["shift", "grave-to-media"]);
  });

  it("[R-EXT-13] Modron contador ignora Fraude", () => {
    const b = mkBank({ extraStaff: [xo("escriba", "modron-contador")] });
    expect(adj(b, "fraude", "grave")).toMatchObject({ ignored: true, ignoredBy: "modron-contador", severity: "grave" });
    expect(adj(b, "calote", "grave").ignored).toBe(false);
  });

  it("[R-EXT-23] Dragonete avaliador ignora Fraude", () => {
    const b = mkBank({ extraStaff: [xo("avaliador", "dragonete-avaliador")] });
    expect(adj(b, "fraude", "leve").ignoredBy).toBe("dragonete-avaliador");
  });

  it("[R-EXT-20] Fantasma do notário ignora Fiscal leve e médio, não o grave (gravidade final)", () => {
    const b = mkBank({ extraStaff: [xo("escriba", "fantasma-do-antigo-notario")] });
    expect(adj(b, "fiscal", "leve").ignored).toBe(true);
    expect(adj(b, "fiscal", "media").ignored).toBe(true);
    expect(adj(b, "fiscal", "grave").ignored).toBe(false);
    expect(adj(b, "fraude", "leve").ignored).toBe(false);
    const ouro = mkBank({ clients: [cl("c1", "ouro-sem-nome", 500)], extraStaff: [xo("escriba", "fantasma-do-antigo-notario")] });
    expect(adj(ouro, "fiscal", "media")).toMatchObject({ severity: "grave", ignored: false });
    expect(adj(ouro, "fiscal", "leve")).toMatchObject({ severity: "media", ignored: true });
  });

  it("tipo ou gravidade inválidos", () => {
    expect(code(() => adj(mkBank(), "dragao", "leve"))).toBe("INVALID_COMPLICATION");
    expect(code(() => adj(mkBank(), "calote", "pessima"))).toBe("INVALID_COMPLICATION");
    expect(code(() => adjustSeverity(mkBank()))).toBe("INVALID_COMPLICATION");
  });
});

describe("perdas em ouro", () => {
  it("[R-COM-16] [R-COM-08] [R-NEG-29] Calote leve 3% e médio 10% do capital, descontados na conclusão", async () => {
    const r = await apply(mkBank(), { type: "calote", severity: "leve" });
    expect(entry(r.bank).losses).toEqual({ accrued: 30, paid: 0 });
    expect(r.bank.funds.founder).toBe(10000);
    expect(r.result.losses[0]).toMatchObject({ entryId: "a", amount: 30, applied: 30 });
    const m = await apply(mkBank(), { type: "calote", severity: "media" });
    expect(entry(m.bank).losses.accrued).toBe(100);
  });

  it("[R-NEG-29] [R-COM-08] com payNow o fundador paga a perda na hora", async () => {
    const r = await apply(mkBank(), { type: "calote", severity: "media", choices: { payNow: true } });
    expect(entry(r.bank).losses).toEqual({ accrued: 100, paid: 100 });
    expect(r.bank.funds.founder).toBe(9900);
  });

  it("[R-COM-17] Calote grave: 50% e o negócio não gera lucro, mas continua até o fim (D-36)", async () => {
    const r = await apply(mkBank(), { type: "calote", severity: "grave" });
    const e = entry(r.bank);
    expect(e.losses.accrued).toBe(500);
    expect(e.noProfit).toBe(true);
    expect(r.events.some((x) => x.type === "business-no-profit")).toBe(true);
    const done = completeBusiness({ ...r.bank, businesses: [{ ...e, progress: 3 }] }, "a");
    expect(done.result.profit).toBe(0);
    expect(done.result.founderBack).toBe(500);
  });

  it("[R-COM-09] a soma das perdas de um negócio nunca passa do capital", async () => {
    const b = mkBank({ businesses: [{ ...biz("a"), losses: { accrued: 900, paid: 0 } }] });
    const r = await apply(b, { type: "calote", severity: "grave" });
    expect(entry(r.bank).losses.accrued).toBe(1000);
    expect(r.result.losses[0]).toMatchObject({ amount: 500, applied: 100 });
  });

  it("[R-FUN-06] redução do avaliador nas perdas de Calote e Fraude (Experiente 1/4, Mestre 1/2)", async () => {
    const exp = mkBank({ without: ["avaliador"], extraStaff: [st("avaliador", "experiente")] });
    expect(entry((await apply(exp, { type: "calote", severity: "media" })).bank).losses.accrued).toBe(75);
    expect(entry((await apply(exp, { type: "fraude", severity: "media" })).bank).losses.accrued).toBe(75);
    expect(entry((await apply(exp, { type: "fiscal", severity: "media" })).bank).losses.accrued).toBe(80);
    const mestre = mkBank({ without: ["avaliador"], extraStaff: [st("avaliador", "mestre")] });
    expect(entry((await apply(mestre, { type: "calote", severity: "media" })).bank).losses.accrued).toBe(50);
  });

  it("[R-FUN-04] redução do escriba nas perdas do Fiscal (Experiente 1/4, Mestre 1/2)", async () => {
    const exp = mkBank({ without: ["escriba"], extraStaff: [st("escriba", "experiente")] });
    expect(entry((await apply(exp, { type: "fiscal", severity: "media" })).bank).losses.accrued).toBe(60);
    expect(entry((await apply(exp, { type: "calote", severity: "media" })).bank).losses.accrued).toBe(100);
    const mestre = mkBank({ without: ["escriba"], extraStaff: [st("escriba", "mestre")] });
    expect(entry((await apply(mestre, { type: "fiscal", severity: "media" })).bank).losses.accrued).toBe(40);
  });

  it("[R-EXT-17] Diabrete arquivista: perdas do Fiscal pela metade (com escriba Mestre vale a maior — D-138)", async () => {
    const b = mkBank({ extraStaff: [xo("escriba", "diabrete-arquivista")] });
    expect(entry((await apply(b, { type: "fiscal", severity: "media" })).bank).losses.accrued).toBe(40);
    const both = mkBank({ without: ["escriba"], extraStaff: [st("escriba", "mestre"), xo("escriba", "diabrete-arquivista")] });
    expect(entry((await apply(both, { type: "fiscal", severity: "media" })).bank).losses.accrued).toBe(40);
  });

  it("[R-EXT-23] Dragonete avaliador: perdas de Calote pela metade", async () => {
    const b = mkBank({ extraStaff: [xo("avaliador", "dragonete-avaliador")] });
    expect(entry((await apply(b, { type: "calote", severity: "media" })).bank).losses.accrued).toBe(50);
  });

  it("[R-COM-34] reduções multiplicam: Dragonete (1/2) e Fundo da Guilda (1/2) = 1/4 (D-41)", async () => {
    const b = mkBank({ extraStaff: [xo("avaliador", "dragonete-avaliador")], modules: ["fundo-da-guilda"] });
    const opts = complicationOptions(b, { businessId: "a", type: "calote", severity: "media" });
    const mods = opts.groups.find((g) => g.key === "modules");
    expect(mods.options.map((o) => o.id)).toEqual(["fundo-da-guilda:halve-loss"]);
    expect(opts.lossPreview).toEqual({ raw: 50, total: 50, perBusiness: [{ entryId: "a", name: "Negócio a", amount: 50 }] });
    const r = await apply(b, { type: "calote", severity: "media", choices: { modules: ["fundo-da-guilda:halve-loss"] } });
    expect(entry(r.bank).losses.accrued).toBe(25);
    expect(r.result.lossMultiplier).toBe(0.5);
    expect(r.bank.cooldowns[moduleCooldownKey("fundo-da-guilda")]).toBe(5);
  });

  it("[R-DEP-16] capital misto: as perdas ficam divididas entre fundador e depositantes na proporção", async () => {
    const b = mkBank({ businesses: [biz("a", { progress: 3, sources: { founder: 500, city: 500, clients: {} } })] });
    const r = await apply(b, { type: "calote", severity: "media" });
    const done = completeBusiness(r.bank, "a");
    expect(done.result.losses).toBe(100);
    expect(done.result.depositorsLost).toBe(50);
    expect(done.result.founderLoss).toBe(50);
  });
});

describe("efeitos por tipo", () => {
  it("[R-COM-18] Assalto leve: o negócio perde 1 ponto de progresso", async () => {
    const r = await apply(mkBank(), { type: "assalto", severity: "leve" });
    expect(entry(r.bank).progress).toBe(0);
    expect(entry(r.bank).losses.accrued).toBe(0);
    expect(r.result.losses).toEqual([]);
  });

  it("[R-COM-18] o Mural dos Procurados pode ignorar um Assalto leve", async () => {
    const b = mkBank({ modules: ["mural-dos-procurados"] });
    const opts = complicationOptions(b, { businessId: "a", type: "assalto", severity: "leve" });
    expect(opts.groups.map((g) => g.key)).toEqual(["modules"]);
    const r = await apply(b, { type: "assalto", severity: "leve", choices: { modules: [{ moduleId: "mural-dos-procurados", action: "ignore" }] } });
    expect(entry(r.bank).progress).toBe(1);
    expect(r.result).toMatchObject({ ignored: true, ignoredBy: "mural-dos-procurados" });
  });

  it("Assalto médio: resolve um assalto (rolagem da F11) e grave um grande assalto, com o Fundo", async () => {
    const b = mkBank({ modules: ["fundo-da-guilda"] });
    const opts = complicationOptions(b, { businessId: "a", type: "assalto", severity: "media" });
    expect(opts.groups.map((g) => g.key)).toEqual(["modules", "assault"]);
    expect(opts.groups[1].options.map((o) => o.value)).toEqual(["roll", "narrate"]);
    expect(await acode(apply(b, { type: "assalto", severity: "media" }))).toBe("CHOICE_REQUIRED");
    expect(await acode(apply(b, { type: "assalto", severity: "media", choices: { assault: "fugir" } }))).toBe("INVALID_CHOICE");
    const ok = await apply(b, { type: "assalto", severity: "media", choices: { assault: "roll" } }, [20]);
    expect(ok.result.assault.roll.success).toBe(true);
    expect(ok.events.some((e) => e.type === "assault-roll" && e.great === false && e.source === "complication")).toBe(true);
    const fail = await apply(b, {
      type: "assalto", severity: "grave", choices: { assault: "roll", modules: ["fundo-da-guilda:halve-loss"] }
    }, [1]);
    expect(fail.result.assault.roll.success).toBe(false);
    expect(fail.result.assault.losses.fraction).toBe(fail.result.assault.roll.lossPct * 0.5);
    expect(fail.events.some((e) => e.type === "assault-roll" && e.great === true)).toBe(true);
    expect(entry(fail.bank).losses.accrued).toBe(0);
  });

  it("Assalto: aviso do mendigo e transformar em cena", async () => {
    const b = mkBank({ clients: [cl("m", "moedas-do-mendigo", 100, { flags: { warningUsed: false } })], modules: ["fundo-da-guilda"] });
    const opts = complicationOptions(b, { businessId: "a", type: "assalto", severity: "grave" });
    expect(opts.groups.find((g) => g.key === "assault").options.map((o) => o.value)).toEqual(["roll", "roll-beggar", "narrate"]);
    const beg = await apply(b, { type: "assalto", severity: "grave", choices: { assault: "roll-beggar" } }, [20]);
    expect(beg.bank.clients[0].flags.warningUsed).toBe(true);
    const nar = await apply(b, { type: "assalto", severity: "grave", choices: { assault: "narrate", modules: ["fundo-da-guilda:halve-loss"] } });
    const ev = nar.events.find((e) => e.type === "assault-narrate");
    expect(ev).toMatchObject({ great: true, lossMultiplier: 0.5 });
    const nar2 = await apply(b, { type: "assalto", severity: "media", choices: { assault: "narrate" } });
    expect(nar2.events.find((e) => e.type === "assault-narrate").text).not.toContain("multiplicadas");
  });

  it("[R-COM-21] Fiscal leve: taxas de 3%; médio: multa de 8%", async () => {
    expect(entry((await apply(mkBank(), { type: "fiscal", severity: "leve" })).bank).losses.accrued).toBe(30);
    expect(entry((await apply(mkBank(), { type: "fiscal", severity: "media" })).bank).losses.accrued).toBe(80);
  });

  it("[R-COM-22] Fiscal grave: multa de 20% e o negócio perde todo o progresso", async () => {
    const b = mkBank({ businesses: [biz("a", { progress: 2 })] });
    const r = await apply(b, { type: "fiscal", severity: "grave" });
    expect(entry(r.bank)).toMatchObject({ progress: 0, losses: { accrued: 200, paid: 0 } });
  });

  it("[R-COM-23] Corrida ao balcão leve: boatos custam 3%", async () => {
    expect(entry((await apply(mkBank(), { type: "corrida", severity: "leve" })).bank).losses.accrued).toBe(30);
  });

  it("[R-COM-24] Corrida média: 6% e desvantagem no próximo teste só do negócio afetado (D-38)", async () => {
    const b = mkBank({ level: 3, businesses: [biz("a"), biz("b")] });
    const r = await apply(b, { type: "corrida", severity: "media" });
    expect(entry(r.bank).losses.accrued).toBe(60);
    expect(entry(r.bank).flags.nextTestDisadvantage).toBe(true);
    expect(entry(r.bank, "b").flags.nextTestDisadvantage).toBe(false);
    expect(entry(r.bank, "b").losses.accrued).toBe(0);
  });

  it("[R-COM-25] Corrida grave: pânico de 15%, depósitos sem renda pelos próximos 14 descansos", async () => {
    const r = await apply(mkBank(), { type: "corrida", severity: "grave" });
    expect(entry(r.bank).losses.accrued).toBe(150);
    const panic = r.bank.effects.find((e) => e.kind === PANIC_EFFECT);
    expect(panic.untilRest).toBe(19);
  });

  it("[R-COM-26] Revolta leve: o Mestre escolhe folha extra (45 po) ou perder 1 ponto de progresso", async () => {
    const b = mkBank();
    const opts = complicationOptions(b, { businessId: "a", type: "revolta", severity: "leve" });
    expect(opts.groups.map((g) => g.key)).toEqual(["revoltaLeve", "payNow"]);
    expect(opts.lossPreview).toBeNull();
    expect(await acode(apply(b, { type: "revolta", severity: "leve" }))).toBe("CHOICE_REQUIRED");
    expect(await acode(apply(b, { type: "revolta", severity: "leve", choices: { revoltaLeve: "nada" } }))).toBe("INVALID_CHOICE");
    const pay = await apply(b, { type: "revolta", severity: "leve", choices: { revoltaLeve: "payroll", payNow: true } });
    expect(entry(pay.bank).losses).toEqual({ accrued: 45, paid: 45 });
    expect(pay.bank.funds.founder).toBe(9955);
    expect(entry(pay.bank).progress).toBe(1);
    const prog = await apply(b, { type: "revolta", severity: "leve", choices: { revoltaLeve: "progress" } });
    expect(entry(prog.bank)).toMatchObject({ progress: 0, losses: { accrued: 0, paid: 0 } });
  });

  it("[R-COM-27] Revolta média: 5% e não há teste no próximo descanso em TODOS os negócios (D-38)", async () => {
    const b = mkBank({ level: 3, businesses: [biz("a"), biz("b")] });
    const r = await apply(b, { type: "revolta", severity: "media" });
    expect(entry(r.bank).losses.accrued).toBe(50);
    expect(entry(r.bank, "b").losses.accrued).toBe(0);
    expect(entry(r.bank).flags.skipTestsUntilRest).toBe(6);
    expect(entry(r.bank, "b").flags.skipTestsUntilRest).toBe(6);
  });

  it("[R-COM-28] Revolta grave: 10% e não há teste nos próximos 3 descansos (todos); prazo maior é mantido", async () => {
    const b = mkBank({ level: 3, businesses: [biz("a"), biz("b", { flags: { skipTestsUntilRest: 20 } })] });
    const r = await apply(b, { type: "revolta", severity: "grave" });
    expect(entry(r.bank).losses.accrued).toBe(100);
    expect(entry(r.bank).flags.skipTestsUntilRest).toBe(8);
    expect(entry(r.bank, "b").flags.skipTestsUntilRest).toBe(20);
  });

  it("[R-COM-29] Fraude leve: perde-se o valor de uma folha (com a redução do avaliador)", async () => {
    expect(entry((await apply(mkBank(), { type: "fraude", severity: "leve" })).bank).losses.accrued).toBe(45);
    const mestre = mkBank({ without: ["avaliador"], extraStaff: [st("avaliador", "mestre")] });
    // folha = 15 + 5 + 60 + 15 = 95 → metade = 47,5 → 48
    expect(entry((await apply(mestre, { type: "fraude", severity: "leve" })).bank).losses.accrued).toBe(48);
  });

  it("[R-COM-30] Fraude média: um funcionário desvia 10%", async () => {
    expect(entry((await apply(mkBank(), { type: "fraude", severity: "media" })).bank).losses.accrued).toBe(100);
  });

  it("[R-COM-31] Fraude grave: 25% e o gerente fica sob suspeita (só aviso — D-29)", async () => {
    const r = await apply(mkBank(), { type: "fraude", severity: "grave" });
    expect(entry(r.bank).losses.accrued).toBe(250);
    expect(r.bank.staff.find((s) => s.role === "gerente").suspect).toBe(true);
    const sem = await apply(mkBank({ without: ["gerente"] }), { type: "fraude", severity: "grave" });
    expect(sem.events.some((e) => e.type === "staff-suspect" && e.staffId === null)).toBe(true);
  });

  it("[R-COM-07] um teste bem-sucedido mantém o progresso concedido, mesmo com complicação", async () => {
    const b = mkBank({ businesses: [biz("a", { progress: 2 })] });
    const r = await checkAndResolve(b, "a", { tested: true, margin: 1 }, ctxR([4]), {});
    expect(r.complication).toMatchObject({ type: "corrida", severity: "leve", roll: 4 });
    expect(entry(r.bank)).toMatchObject({ progress: 2, losses: { accrued: 30, paid: 0 } });
  });
});

describe("módulos, bardos e o Diabo contratual", () => {
  it("Cobradores reduzem o Calote um grau (leve = ignorado) e combinam com o Fundo (D-174)", async () => {
    const b = mkBank({ modules: ["cobradores-de-dividas", "fundo-da-guilda"] });
    const opts = complicationOptions(b, { businessId: "a", type: "calote", severity: "media" });
    expect(opts.groups[0].options.map((o) => o.id)).toEqual(["cobradores-de-dividas:reduce-severity", "fundo-da-guilda:halve-loss"]);
    const r = await apply(b, {
      type: "calote", severity: "media", choices: { modules: ["fundo-da-guilda:halve-loss", "cobradores-de-dividas:reduce-severity"] }
    });
    expect(r.result.severity).toBe("leve");
    expect(entry(r.bank).losses.accrued).toBe(15);
    expect(r.events.some((e) => e.type === "complication-adjusted" && e.source === "modulo")).toBe(true);
    const leve = await apply(b, { type: "calote", severity: "leve", choices: { modules: ["cobradores-de-dividas:reduce-severity", "fundo-da-guilda:halve-loss"] } });
    expect(leve.result).toMatchObject({ ignored: true, ignoredBy: "cobradores-de-dividas" });
    expect(leve.bank.cooldowns[moduleCooldownKey("fundo-da-guilda")]).toBeUndefined();
    expect(leve.events.some((e) => e.type === "module-not-used" && e.moduleId === "fundo-da-guilda")).toBe(true);
    expect(await acode(apply(b, { type: "calote", severity: "grave", choices: { modules: ["cobradores-de-dividas:reduce-severity"] } })))
      .toBe("INVALID_MODULE_ACTION");
  });

  it("um módulo que ignora torna os outros desnecessários (só ele gasta o uso)", async () => {
    const b = mkBank({ modules: ["arauto-da-praca", "fundo-da-guilda"] });
    const r = await apply(b, { type: "corrida", severity: "media", choices: { modules: ["fundo-da-guilda:halve-loss", "arauto-da-praca:ignore"] } });
    expect(r.result.ignored).toBe(true);
    expect(entry(r.bank).losses.accrued).toBe(0);
    expect(r.bank.cooldowns[moduleCooldownKey("arauto-da-praca")]).toBe(5);
    expect(r.bank.cooldowns[moduleCooldownKey("fundo-da-guilda")]).toBeUndefined();
  });

  it("escolhas inválidas", async () => {
    const b = mkBank();
    expect(await acode(apply(b, { type: "calote", severity: "leve", choices: null }))).toBe("INVALID_CHOICE");
    expect(await acode(apply(b, { type: "calote", severity: "leve", choices: { modules: "x" } }))).toBe("INVALID_CHOICE");
    expect(await acode(apply(b, { type: "calote", severity: "leve", choices: { modules: [null] } }))).toBe("UNKNOWN_MODULE");
    expect(await acode(apply(b, { type: "calote", severity: "leve", choices: { bards: true } }))).toBe("INVALID_CHOICE");
    expect(await acode(apply(b, { businessId: "z", type: "calote", severity: "leve" }))).toBe("NOT_FOUND");
  });

  it("[R-CLI-32] Companhia de bardos: anula uma Corrida ao balcão a cada 15 descansos", async () => {
    const b = mkBank({ clients: [cl("bd", "companhia-de-bardos", 500)] });
    const opts = complicationOptions(b, { businessId: "a", type: "corrida", severity: "media" });
    expect(opts.groups.map((g) => g.key)).toEqual(["bards", "payNow"]);
    expect(complicationOptions(b, { businessId: "a", type: "calote", severity: "media" }).groups.map((g) => g.key)).toEqual(["payNow"]);
    const r = await apply(b, { type: "corrida", severity: "media", choices: { bards: true } });
    expect(r.result).toMatchObject({ ignored: true, ignoredBy: "bards-cancel-corrida" });
    expect(entry(r.bank).losses.accrued).toBe(0);
    expect(complicationOptions(r.bank, { businessId: "a", type: "corrida", severity: "media" }).groups.map((g) => g.key)).toEqual(["payNow"]);
    expect(await acode(apply(r.bank, { type: "corrida", severity: "media", choices: { bards: true } }))).toBe("PERK_UNAVAILABLE");
    const byId = await apply(b, { type: "corrida", severity: "leve", choices: { bards: "bd", payNow: false } });
    expect(byId.result.ignored).toBe(true);
    const off = await apply(b, { type: "corrida", severity: "leve", choices: { bards: false } });
    expect(entry(off.bank).losses.accrued).toBe(30);
  });

  it("[R-EXT-05] Diabo contratual: favor em toda complicação grave; aceitar é só um lembrete", async () => {
    const b = mkBank({ without: ["gerente"], extraStaff: [xo("gerente", "diabo-contratual")] });
    const opts = complicationOptions(b, { businessId: "a", type: "fiscal", severity: "grave" });
    expect(opts.groups.map((g) => g.key)).toEqual(["devilFavor", "payNow"]);
    expect(complicationOptions(b, { businessId: "a", type: "fiscal", severity: "media" }).groups.map((g) => g.key)).toEqual(["payNow"]);
    expect(await acode(apply(b, { type: "fiscal", severity: "grave" }))).toBe("CHOICE_REQUIRED");
    const ok = await apply(b, { type: "fiscal", severity: "grave", choices: { devilFavor: "accept" } });
    expect(ok.events.find((e) => e.type === "devil-favor").accepted).toBe(true);
    expect(entry(ok.bank).losses.accrued).toBe(200);
    expect(ok.bank.staff.some((s) => s.extraordinaryId === "diabo-contratual")).toBe(true);
  });

  it("[R-EXT-05] recusar o favor encerra o contrato: o diabo sai (vaga de gerente) e o negócio é cancelado (D-43)", async () => {
    const b = mkBank({ without: ["gerente"], extraStaff: [xo("gerente", "diabo-contratual")], founder: 0 });
    const r = await apply(b, { type: "calote", severity: "grave", choices: { devilFavor: "refuse" } });
    expect(r.bank.staff.some((s) => s.extraordinaryId === "diabo-contratual")).toBe(false);
    expect(r.events.find((e) => e.type === "staff-removed")).toMatchObject({ reason: "saida", opensVacancy: 1 });
    expect(r.bank.businesses).toEqual([]);
    expect(r.result.cancelledBusinessIds).toEqual(["a"]);
    const cancelled = r.events.find((e) => e.type === "business-cancelled");
    expect(cancelled).toMatchObject({ losses: 500, founderBack: 500, netProfit: 0 });
  });

  it("[R-EXT-05] complicação grave anulada por módulo não cobra favor; sem negócio, recusar só encerra o contrato", async () => {
    const b = mkBank({ without: ["gerente"], extraStaff: [xo("gerente", "diabo-contratual")], modules: ["arauto-da-praca"] });
    const r = await apply(b, { type: "corrida", severity: "grave", choices: { modules: ["arauto-da-praca:ignore"] } });
    expect(r.events.some((e) => e.type === "devil-favor")).toBe(false);
    const pend = { kind: "complication", context: { complication: { type: "calote", severity: "grave" } } };
    const none = await resolvePendingComplication({ ...b, businesses: [] }, pend, { devilFavor: "refuse" }, ctxR());
    expect(none.bank.staff.some((s) => s.extraordinaryId === "diabo-contratual")).toBe(false);
    expect(none.result.cancelledBusinessIds).toEqual([]);
  });
});

describe("complicações sem negócio próprio (pendências de outras áreas)", () => {
  it("[R-EXT-43] Esqueletos descobertos: Corrida média em todos os negócios em andamento (D-243)", async () => {
    const plain = mkBank({ level: 3, businesses: [biz("a"), biz("b", { capital: 2000 })], extraStaff: [xo("guarda", "esqueletos-vigias", { id: "sk" })] });
    const direct = await resolvePendingComplication(plain, skeletonsDiscovered(plain).pending[0], undefined, ctxR());
    expect(direct.pending).toEqual([]);
    expect(entry(direct.bank).losses).toEqual({ accrued: 60, paid: 0 });
    // com módulo utilizável (Fundo da Guilda), vale perguntar antes (D-245)
    const b = { ...plain, modules: ["fundo-da-guilda"] };
    const disc = skeletonsDiscovered(b);
    const first = await resolvePendingComplication(b, disc.pending[0], undefined, ctxR());
    expect(first.result).toBeNull();
    const choice = first.pending[0];
    expect(choice.kind).toBe("complication-choice");
    expect(choice.context.request).toMatchObject({ businessId: null, businessIds: ["a", "b"], type: "corrida", severity: "media" });
    expect(choice.context.lossPreview.total).toBe(180);
    const r = await resolvePendingComplication(b, choice, {}, ctxR());
    expect(entry(r.bank).losses.accrued).toBe(60);
    expect(entry(r.bank, "b").losses.accrued).toBe(120);
    expect(entry(r.bank, "b").flags.nextTestDisadvantage).toBe(true);
  });

  it("[R-EXT-43] sem negócios em andamento, só os efeitos do banco valem (sem decisão)", async () => {
    const b = mkBank({ businesses: [], extraStaff: [xo("guarda", "esqueletos-vigias", { id: "sk" })] });
    const disc = skeletonsDiscovered(b);
    const r = await resolvePendingComplication(b, disc.pending[0], undefined, ctxR());
    expect(r.events.some((e) => e.type === "complication-no-business")).toBe(true);
    expect(r.events[0].text).toContain("sem negócio");
    expect(r.bank).not.toBe(b); // estado novo, mesmo sem mudanças (funções puras)
    const grave = await resolvePendingComplication(b, { kind: "complication", context: { complication: { type: "corrida", severity: "grave" } } }, {}, ctxR());
    expect(grave.bank.effects.some((e) => e.kind === PANIC_EFFECT)).toBe(true);
    const sus = await resolvePendingComplication(b, { kind: "complication", context: { complication: { type: "fraude", severity: "grave" } } }, {}, ctxR());
    expect(sus.bank.staff.find((s) => s.role === "gerente").suspect).toBe(true);
  });

  it("folha não paga (D-34): Revolta média em cada negócio listado", async () => {
    const b = mkBank({ level: 3, businesses: [biz("a"), biz("b", { capital: 2000 })] });
    const pend = { kind: "complication", context: { complication: { type: "revolta", severity: "media" }, businessIds: ["a", "b", "fim"], source: "payroll-unpaid" } };
    const r = await resolvePendingComplication(b, pend, {}, ctxR());
    expect(entry(r.bank).losses.accrued).toBe(50);
    expect(entry(r.bank, "b").losses.accrued).toBe(100);
    expect(entry(r.bank, "b").flags.skipTestsUntilRest).toBe(6);
    expect(r.events[0].source).toBe("payroll-unpaid");
  });

  it("Mímico: Corrida leve no negócio que começou", async () => {
    const b = mkBank({ level: 3, businesses: [biz("a"), biz("b")] });
    const pend = { kind: "complication", context: { complication: { type: "corrida", severity: "leve" }, businessIds: ["b"], source: "mimico-domesticado" } };
    const first = await resolvePendingComplication(b, pend, undefined, ctxR());
    expect(first.pending).toEqual([]);
    expect(entry(first.bank, "b").losses).toEqual({ accrued: 30, paid: 0 });
    const r = await resolvePendingComplication(b, pend, { payNow: true }, ctxR());
    expect(entry(r.bank, "b").losses).toEqual({ accrued: 30, paid: 30 });
    expect(entry(r.bank).losses.accrued).toBe(0);
  });

  it("Revolta leve sem negócio de origem: a folha extra é paga na hora pelo fundador", async () => {
    const b = mkBank({ level: 3, businesses: [biz("a"), biz("b")] });
    const pend = { kind: "complication", context: { complication: { type: "revolta", severity: "leve" }, businessIds: ["a", "b"] } };
    const opts = await resolvePendingComplication(b, pend, undefined, ctxR());
    expect(opts.pending[0].context.groups.map((g) => g.key)).toEqual(["revoltaLeve"]);
    const r = await resolvePendingComplication(b, pend, { revoltaLeve: "payroll" }, ctxR());
    // folha do nível 3 comum = 15 + 3×5 + 10 + 30 + 6×5 = 100 po
    expect(r.bank.funds.founder).toBe(9900);
    expect(entry(r.bank).losses.accrued).toBe(0);
    const semEquipe = mkBank({ staff: [], level: 3, businesses: [biz("a"), biz("b")] });
    const z = await resolvePendingComplication(semEquipe, pend, { revoltaLeve: "payroll" }, ctxR());
    expect(z.bank.funds.founder).toBe(10000);
    const prog = await resolvePendingComplication(b, pend, { revoltaLeve: "progress" }, ctxR());
    expect(entry(prog.bank).progress).toBe(0);
    expect(entry(prog.bank, "b").progress).toBe(0);
  });

  it("assalto sem negócio, com o Fundo da Guilda (perda prevista desconhecida)", async () => {
    const b = mkBank({ businesses: [], modules: ["fundo-da-guilda"] });
    const pend = { kind: "complication", context: { complication: { type: "assalto", severity: "media" }, cause: "manual" } };
    const first = await resolvePendingComplication(b, pend, undefined, ctxR());
    expect(first.pending[0].context.groups.map((g) => g.key)).toEqual(["modules", "assault"]);
    expect(first.pending[0].prompt).toContain("banco");
    const r = await resolvePendingComplication(b, first.pending[0], { assault: "roll", modules: ["fundo-da-guilda:halve-loss"] }, ctxR([1]));
    expect(r.result.lossMultiplier).toBe(0.5);
    expect(r.events[0].source).toBe("manual");
  });

  it("pendência que não é de complicação", async () => {
    expect(await acode(resolvePendingComplication(mkBank(), { kind: "assault-items" }, {}, ctxR()))).toBe("INVALID_PENDING");
    expect(await acode(resolvePendingComplication(mkBank(), null, {}, ctxR()))).toBe("INVALID_PENDING");
    expect(await acode(resolvePendingComplication(mkBank(), { kind: "complication" }, {}, ctxR()))).toBe("INVALID_COMPLICATION");
  });

  it("applyComplication sem negócio usa todos os negócios em andamento", async () => {
    const b = mkBank({ level: 3, businesses: [biz("a"), biz("b")] });
    const r = await applyComplication(b, { type: "calote", severity: "leve" }, ctxR());
    expect(entry(r.bank).losses.accrued).toBe(30);
    expect(entry(r.bank, "b").losses.accrued).toBe(30);
    expect(r.events[0].text).toContain("Negócio a, Negócio b");
    expect(await acode(applyComplication(b, undefined, ctxR()))).toBe("INVALID_COMPLICATION");
  });
});

describe("checkAndResolve (motor F13)", () => {
  it("sem teste feito ou sem gatilho: nada acontece e nenhum dado é rolado", async () => {
    const b = mkBank();
    const ctx = ctxR();
    const none = await checkAndResolve(b, "a", { tested: false, margin: null }, ctx);
    expect(none).toMatchObject({ events: [], pending: [], complication: null, result: null });
    expect((await checkAndResolve(b, "a", undefined, ctx)).complication).toBeNull();
    expect((await checkAndResolve(b, "a", { tested: true, margin: 2 }, ctx)).complication).toBeNull();
    expect(ctx.roller.calls).toEqual([]);
    expect(await acode(checkAndResolve(b, "z", { tested: true, margin: 0 }, ctx))).toBe("NOT_FOUND");
  });

  it("[R-NEG-29] só \"pagar agora\" não interrompe: aplica direto, descontando na conclusão (D-245)", async () => {
    const b = mkBank({ businesses: [biz("a", { risk: "alto" })] });
    const opts = complicationOptions(b, { businessId: "a", type: "calote", severity: "grave" });
    expect(opts.groups.map((g) => [g.key, g.required])).toEqual([["payNow", false]]);
    expect(opts).toMatchObject({ needsDecision: false, pending: null });
    const r = await checkAndResolve(b, "a", { tested: true, margin: -6 }, ctxR([1]));
    expect(r.pending).toEqual([]);
    expect(entry(r.bank)).toMatchObject({ noProfit: true, losses: { accrued: 500, paid: 0 } });
  });

  it("[R-COM-03] [R-COM-04] com decisões devolve a pendência; reenviada, aplica sem rolar de novo", async () => {
    const b = mkBank({ businesses: [biz("a", { risk: "alto" })], modules: ["fundo-da-guilda"] });
    const ctx = ctxR([1]);
    const r = await checkAndResolve(b, "a", { tested: true, margin: -6 }, ctx);
    expect(r.complication).toMatchObject({ type: "calote", severity: "grave", roll: 1 });
    expect(r.events[0].type).toBe("complication-triggered");
    expect(r.result).toBeNull();
    expect(r.pending[0].kind).toBe("complication-choice");
    expect(r.pending[0].context.request).toMatchObject({ businessId: "a", type: "calote", severity: "grave" });
    expect(entry(r.bank).losses.accrued).toBe(0);
    const done = await resolvePendingComplication(r.bank, r.pending[0], { payNow: false }, ctx);
    expect(entry(done.bank)).toMatchObject({ noProfit: true, losses: { accrued: 500, paid: 0 } });
    expect(ctx.roller.remaining()).toBe(0);
  });

  it("sem decisões aplica direto; complicação ignorada também", async () => {
    const b = mkBank({ businesses: [biz("a", { risk: "baixo" })] });
    const r = await checkAndResolve(b, "a", { tested: true, margin: -1 }, ctxR([2]));
    expect(r.complication.type).toBe("assalto");
    expect(entry(r.bank).progress).toBe(0);
    expect(r.events.map((e) => e.type).slice(0, 2)).toEqual(["complication-triggered", "complication"]);
    const modron = mkBank({ extraStaff: [xo("escriba", "modron-contador")] });
    const ig = await checkAndResolve(modron, "a", { tested: true, margin: -2 }, ctxR([6]));
    expect(ig.result.ignored).toBe(true);
    expect(ig.events.some((e) => e.type === "complication-ignored")).toBe(true);
    expect(entry(ig.bank).losses.accrued).toBe(0);
    const opts = complicationOptions(modron, { businessId: "a", type: "fraude", severity: "media" });
    expect(opts).toMatchObject({ ignored: true, needsDecision: false, pending: null, groups: [] });
  });

  it("pendência mostra ajustes e perda prevista no texto", async () => {
    const b = mkBank({ without: ["avaliador"], modules: ["cobradores-de-dividas"] });
    const r = await checkAndResolve(b, "a", { tested: true, margin: 1 }, ctxR([1]));
    expect(r.pending[0].context.severity).toBe("media");
    expect(r.pending[0].prompt).toContain("Vaga de avaliador");
    expect(r.pending[0].prompt).toContain("100 po");
  });
});
