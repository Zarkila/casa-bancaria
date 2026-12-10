import { describe, it, expect } from "vitest";
import {
  complicationTrigger, baseSeverity, rollComplicationType, adjustSeverity, complicationOptions,
  applyComplication, resolvePendingComplication, checkAndResolve, complicationTypeTable, disabledDefenses,
  skeletonsCooldownKey, repairDefense, completeDefenseWork
} from "../../scripts/rules/complications.mjs";
import { completeBusiness } from "../../scripts/rules/business.mjs";
import { skeletonsDiscovered } from "../../scripts/rules/assault.mjs";
import { moduleCooldownKey } from "../../scripts/rules/modules.mjs";
import { PANIC_EFFECT } from "../../scripts/rules/deposits.mjs";
import { blankBank } from "../../scripts/rules/state.mjs";
import { defaultCatalog } from "../../scripts/rules/data/index.mjs";
import { computeSecurity, defenseQuote, buyDefense } from "../../scripts/rules/security.mjs";
import { runLongRest, resumeLongRest } from "../../scripts/rules/engine.mjs";
import { isBlockingPending, describePending, applyDecision } from "../../scripts/rules/decisions.mjs";
import { scriptedRoller } from "./helpers.mjs";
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
    id: extra.id ?? `${role}-${seq}`, role, tier, extraordinaryId: null,
    name: `${role} ${tier}`, status: "ativo", readyAtRest: null, suspect: false, count: 1, ...extra
  };
}
const xo = (role, extraordinaryId, extra = {}) => st(role, null, { extraordinaryId, name: "", id: extraordinaryId, ...extra });
const cl = (id, clientId, amount = 0, extra = {}) => {
  const def = defaultCatalog().clients[clientId];
  return { id, clientId, name: def.name, amount, item: null, flags: {}, ...extra };
};

it("[R-CLI-32] as canções reservadas anulam a próxima Corrida sem consumir outro módulo", async () => {
  const b = mkBank({ clients: [cl("b", "companhia-de-bardos", 2000)], modules: ["arauto-da-praca"] });
  const queued = queueClientPerk(b, "b", PERKS.BARDS_CANCEL_CORRIDA).bank;
  const unrelated = await applyComplication(queued, { type: "calote", severity: "leve", businessId: "a" });
  expect(clientPerks(unrelated.bank)[0].queued).toBe(true);
  expect(complicationOptions(unrelated.bank, { type: "corrida", severity: "media", businessId: "a" })).toMatchObject({
    groups: [], needsDecision: false
  });
  const r = await applyComplication(unrelated.bank, { type: "corrida", severity: "media", businessId: "a" });
  expect(r.pending).toEqual([]);
  expect(r.events).toContainEqual(expect.objectContaining({ type: "client-perk-used", perk: PERKS.BARDS_CANCEL_CORRIDA }));
  expect(r.result).toMatchObject({ ignored: true });
  expect(r.bank.cooldowns[moduleCooldownKey("arauto-da-praca")]).toBeUndefined();
  expect(clientPerks(r.bank)[0]).toMatchObject({ queued: false, available: false });
});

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
  it("[R-COM-03] só um teste que FALHA gera complicação; sucesso (inclusive igualar a CD) nunca gera", () => {
    for (const risk of ["baixo", "medio", "alto"]) {
      expect(complicationTrigger(risk, -1)).toBe(true);
      expect(complicationTrigger(risk, -9)).toBe(true);
      expect(complicationTrigger(risk, 0)).toBe(false);
      expect(complicationTrigger(risk, 1)).toBe(false);
      expect(complicationTrigger(risk, 4)).toBe(false);
    }
    expect(code(() => complicationTrigger("enorme", 0))).toBe("INVALID_RISK");
    expect(code(() => complicationTrigger("baixo", "x"))).toBe("INVALID_MARGIN");
    expect(code(() => complicationTrigger("baixo", NaN))).toBe("INVALID_MARGIN");
  });

  it("[R-COM-05] [R-COM-06] gravidade pela falha (1–2 leve, 3–4 média, 5+ grave), limitada pelo risco", () => {
    expect([-1, -2, -3, -4, -5, -12].map((m) => baseSeverity(m, "alto"))).toEqual(["leve", "leve", "media", "media", "grave", "grave"]);
    expect([-1, -3, -5].map((m) => baseSeverity(m, "medio"))).toEqual(["leve", "media", "media"]);
    expect([-1, -3, -10].map((m) => baseSeverity(m, "baixo"))).toEqual(["leve", "leve", "leve"]);
    // sucesso: não há gravidade (não há complicação)
    expect(baseSeverity(0, "alto")).toBeNull();
    expect(baseSeverity(3, "baixo")).toBeNull();
    expect(code(() => baseSeverity(null, "alto"))).toBe("INVALID_MARGIN");
    expect(code(() => baseSeverity(-1, "enorme"))).toBe("INVALID_RISK");
  });

  it("[R-COM-04] o d8 define o tipo: 1 Calote … 6 Fraude, 7 Sabotagem, 8 Vazamento; o roller recebe a tabela", async () => {
    const calls = [];
    const roller = async (formula, meta) => {
      calls.push({ formula, meta });
      return { total: calls.length };
    };
    const types = [];
    for (let i = 0; i < 8; i++) types.push((await rollComplicationType({ roller }, { businessId: "a" })).type);
    expect(types).toEqual(["calote", "assalto", "fiscal", "corrida", "revolta", "fraude", "sabotagem", "vazamento"]);
    expect(calls.every((x) => x.formula === "1d8")).toBe(true);
    const meta = calls[0].meta;
    expect(meta).toMatchObject({ kind: "complication-type", label: "Tipo de complicação (d8)", context: { businessId: "a" } });
    expect(meta.table.rows).toHaveLength(8);
    expect(meta.table.rows[6]).toMatchObject({ range: [7, 7], label: "Sabotagem" });
    expect(meta.table.rows[6].grades.map((g) => g.severity)).toEqual(["leve", "media", "grave"]);
    expect(meta.table.rows[6].detail).toContain("Grave: Fogo no cofre: perde-se 12%");
    expect(meta.table.rows[0].detail).toBe(
      "Leve: Atraso: perde-se 3% · Média: O devedor renegocia: perde-se 10% · Grave: O devedor some: perde-se 50%, e o negócio não gera lucro"
    );
    expect(complicationTypeTable().rows.map((r) => r.label)).toEqual([
      "Calote", "Assalto", "Fiscal", "Corrida ao balcão", "Revolta da equipe", "Fraude", "Sabotagem", "Vazamento"
    ]);
    // sem contexto, o meta leva {}; fora de 1..8, resultado inválido
    const ctx = ctxR([9, 0]);
    expect(await acode(rollComplicationType(ctx))).toBe("INVALID_ROLL");
    expect(await acode(rollComplicationType(ctx))).toBe("INVALID_ROLL");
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

  it("[R-EXT-11] Vampiro banqueiro: a Corrida média se torna grave (a leve e a grave não mudam)", () => {
    const b = mkBank({ extraStaff: [xo("gerente", "vampiro-banqueiro")] });
    expect(adj(b, "corrida", "leve").severity).toBe("leve");
    const m = adj(b, "corrida", "media");
    expect(m.severity).toBe("grave");
    expect(m.steps).toEqual([{
      source: "vampiro-banqueiro", kind: "change", from: "media", to: "grave",
      text: "Vampiro banqueiro: Corrida ao balcão média se torna grave."
    }]);
    expect(adj(b, "corrida", "grave").severity).toBe("grave");
    expect(adj(b, "fiscal", "media").severity).toBe("media");
  });

  it("[R-EXT-55] [R-COM-33] Vampiro banqueiro: Calote um grau menos grave (leve = ignorado)", () => {
    const b = mkBank({ extraStaff: [xo("gerente", "vampiro-banqueiro")] });
    expect(adj(b, "calote", "grave").severity).toBe("media");
    expect(adj(b, "calote", "media").severity).toBe("leve");
    expect(adj(b, "calote", "leve")).toMatchObject({ ignored: true, ignoredBy: "D-40" });
  });

  it("[R-EXT-53] Diabo contratual: um Calote grave se torna médio (depois das mudanças de grau — D-340)", () => {
    const b = mkBank({ without: ["gerente"], extraStaff: [xo("gerente", "diabo-contratual")] });
    expect(adj(b, "calote", "grave")).toMatchObject({ severity: "media", steps: [{ kind: "change", from: "grave", to: "media" }] });
    expect(adj(b, "calote", "media").severity).toBe("media");
    expect(adj(b, "fiscal", "grave").severity).toBe("grave");
    // vaga de avaliador: Calote médio +1 = grave → o Diabo o torna médio
    const vaga = mkBank({ without: ["gerente", "avaliador"], extraStaff: [xo("gerente", "diabo-contratual")] });
    expect(adj(vaga, "calote", "media")).toMatchObject({ severity: "media" });
    expect(adj(vaga, "calote", "media").steps.map((x) => x.kind)).toEqual(["shift", "change"]);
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
    expect(r.steps.map((s) => s.kind)).toEqual(["change", "grave-to-media"]);
  });

  it("[R-EXT-13] Modron contador como escriba ignora Fraude (como tesoureiro, não — D-313)", () => {
    const b = mkBank({ extraStaff: [xo("escriba", "modron-contador")] });
    expect(adj(b, "fraude", "grave")).toMatchObject({ ignored: true, ignoredBy: "modron-contador", severity: "grave" });
    expect(adj(b, "calote", "grave").ignored).toBe(false);
    const tes = mkBank({ extraStaff: [xo("tesoureiro", "modron-contador")] });
    expect(adj(tes, "fraude", "grave").ignored).toBe(false);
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

  it("[R-COM-31] Fraude grave: 25% e um caso com 2 suspeitos, um deles o gerente (sem a marca antiga D-29)", async () => {
    const r = await apply(mkBank(), { type: "fraude", severity: "grave" });
    expect(entry(r.bank).losses.accrued).toBe(250);
    expect(r.bank.staff.some((s) => s.suspect)).toBe(false);
    expect(r.events.some((e) => e.type === "staff-suspect")).toBe(false);
    expect(r.pending.find((p) => p.kind === "open-case").context).toMatchObject({ count: 2, mustInclude: "gerente" });
    const sem = await apply(mkBank({ without: ["gerente"] }), { type: "fraude", severity: "grave" });
    expect(sem.pending.find((p) => p.kind === "open-case").context.candidates.some((x) => x.role === "gerente")).toBe(false);
  });

  it("[R-COM-03] um teste bem-sucedido não gera complicação, qualquer que seja o risco", async () => {
    const b = mkBank({ businesses: [biz("a", { progress: 2, risk: "alto" })] });
    const ctx = ctxR([4]);
    const r = await checkAndResolve(b, "a", { tested: true, margin: 1 }, ctx, {});
    expect(r.complication).toBeNull();
    expect(entry(r.bank)).toMatchObject({ progress: 2, losses: { accrued: 0, paid: 0 } });
    expect(ctx.roller.calls).toEqual([]);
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
    const r = await apply(b, { type: "fiscal", severity: "grave", choices: { devilFavor: "refuse" } });
    expect(r.bank.staff.some((s) => s.extraordinaryId === "diabo-contratual")).toBe(false);
    expect(r.events.find((e) => e.type === "staff-removed")).toMatchObject({ reason: "saida", opensVacancy: 1 });
    expect(r.bank.businesses).toEqual([]);
    expect(r.result.cancelledBusinessIds).toEqual(["a"]);
    const cancelled = r.events.find((e) => e.type === "business-cancelled");
    expect(cancelled).toMatchObject({ losses: 200, founderBack: 800, netProfit: 0 });
  });

  it("[R-EXT-05] complicação grave anulada por módulo não cobra favor; sem negócio, recusar só encerra o contrato", async () => {
    const b = mkBank({ without: ["gerente"], extraStaff: [xo("gerente", "diabo-contratual")], modules: ["arauto-da-praca"] });
    const r = await apply(b, { type: "corrida", severity: "grave", choices: { modules: ["arauto-da-praca:ignore"] } });
    expect(r.events.some((e) => e.type === "devil-favor")).toBe(false);
    const pend = { kind: "complication", context: { complication: { type: "fiscal", severity: "grave" } } };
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
    expect(sus.pending.find((p) => p.kind === "open-case").context).toMatchObject({ loss: 0, businessIds: [], mustInclude: "gerente" });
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
    const r = await checkAndResolve(b, "a", { tested: true, margin: -1 }, ctxR([1]));
    expect(r.pending[0].context.severity).toBe("media");
    expect(r.pending[0].prompt).toContain("Vaga de avaliador");
    expect(r.pending[0].prompt).toContain("100 po");
  });
});

// ------------------------------------------------------------------ G04 (v1.1)
/** Roller que registra a fórmula e o meta de cada rolagem. */
function metaRoller(values) {
  const queue = [...values];
  const calls = [];
  const roller = async (formula, meta) => {
    calls.push({ formula, meta });
    if (queue.length === 0) throw new Error(`metaRoller sem valores para "${formula}"`);
    return { total: queue.shift() };
  };
  roller.calls = calls;
  return roller;
}
const openCase = (r) => r.pending.find((p) => p.kind === "open-case");

describe("G04 — gatilho só na falha e d8 no motor", () => {
  it("[R-COM-03] [R-COM-04] [R-COM-06] falha → gravidade pela falha e pelo risco → d8 com a tabela no meta", async () => {
    const b = mkBank({ businesses: [biz("a", { risk: "alto" })] });
    const roller = metaRoller([7]);
    const r = await checkAndResolve(b, "a", { tested: true, margin: -3 }, { roller });
    expect(r.complication).toEqual({ type: "sabotagem", severity: "media", roll: 7, businessId: "a" });
    expect(r.events[0]).toMatchObject({ type: "complication-triggered", failBy: 3, roll: 7, complication: "sabotagem", severity: "media" });
    expect(r.events[0].text).toBe("Negócio a: o teste falhou por 3 (risco alto, no máximo grave). d8 = 7: Sabotagem média.");
    expect(roller.calls[0].formula).toBe("1d8");
    expect(roller.calls[0].meta).toMatchObject({
      kind: "complication-type", context: { businessId: "a", businessName: "Negócio a", risk: "alto", failBy: 3, severity: "media" }
    });
    expect(roller.calls[0].meta.table.rows).toHaveLength(8);
    // risco baixo: mesmo falhando por 8, a complicação é leve
    const low = await checkAndResolve(mkBank({ businesses: [biz("a", { risk: "baixo" })] }), "a", { tested: true, margin: -8 }, ctxR([1]));
    expect(low.complication.severity).toBe("leve");
    expect(entry(low.bank).losses.accrued).toBe(30);
  });
});

describe("G04 — Sabotagem e Vazamento", () => {
  it("[R-COM-38] Sabotagem leve: perde-se o valor de uma folha", async () => {
    const r = await apply(mkBank(), { type: "sabotagem", severity: "leve" });
    expect(entry(r.bank).losses.accrued).toBe(45);
    expect(r.result.suspects).toBeNull();
    expect(r.pending).toEqual([]);
  });

  it("[R-COM-39] [R-SUS-01] Sabotagem média: 5% e dois suspeitos (pendência open-case para a G05)", async () => {
    const r = await apply(mkBank(), { type: "sabotagem", severity: "media" });
    expect(entry(r.bank).losses.accrued).toBe(50);
    expect(r.result.suspects).toEqual({ count: 2, mustInclude: null });
    const p = openCase(r);
    expect(p).toMatchObject({
      kind: "open-case",
      options: [{ id: "open", label: "Abrir o caso" }],
      context: {
        complication: { type: "sabotagem", base: "media", severity: "media" }, businessId: "a", businessIds: ["a"],
        loss: 50, lossPending: false, count: 2, wanted: 2, mustInclude: null, source: "complicação"
      }
    });
    expect(p.context.candidates.map((x) => x.role)).toEqual(["gerente", "escriba", "avaliador", "guarda", "guarda", "guarda"]);
    expect(p.context.candidates[0]).toEqual({ staffId: "gerente-1", name: "gerente comum", role: "gerente", extraordinaryId: null });
    expect(r.events.find((e) => e.type === "suspects-required").text).toBe("Sabotagem média: 2 funcionário(s) passam a ser suspeitos.");
  });

  it("[R-COM-40] Sabotagem grave: 12%, três suspeitos e uma defesa escolhida pelo Mestre fica inutilizada", async () => {
    const b = { ...mkBank(), defenses: ["fechadura-de-ferro", "sinos-e-fios"] };
    const opts = complicationOptions(b, { businessId: "a", type: "sabotagem", severity: "grave" });
    const group = opts.groups.find((g) => g.key === "disableDefense");
    expect(group).toMatchObject({ required: true, options: [{ id: "fechadura-de-ferro", value: "fechadura-de-ferro" }, { id: "sinos-e-fios" }] });
    expect(opts.needsDecision).toBe(true);
    expect(await acode(apply(b, { type: "sabotagem", severity: "grave" }))).toBe("CHOICE_REQUIRED");
    expect(await acode(apply(b, { type: "sabotagem", severity: "grave", choices: { disableDefense: "gansos-de-vigia" } }))).toBe("INVALID_CHOICE");
    const sec0 = computeSecurity(b).total;
    const r = await apply(b, { type: "sabotagem", severity: "grave", choices: { disableDefense: "sinos-e-fios" } });
    expect(entry(r.bank).losses.accrued).toBe(120);
    expect(entry(r.bank).progress).toBe(1);
    expect(r.bank.disabledDefenses).toEqual(["sinos-e-fios"]);
    expect(disabledDefenses(r.bank)).toEqual(["sinos-e-fios"]);
    expect(disabledDefenses(b)).toEqual([]);
    expect(r.result.disabledDefense).toBe("sinos-e-fios");
    expect(r.events.find((e) => e.type === "defense-disabled").text)
      .toBe("Sinos e fios fica inutilizada (não soma Segurança) até ser reparada: 1 descanso longo e 75 po (metade do custo).");
    // a defesa inutilizada não soma Segurança (continua instalada)
    expect(r.bank.defenses).toEqual(["fechadura-de-ferro", "sinos-e-fios"]);
    expect(computeSecurity(r.bank).total).toBe(sec0 - 1);
    expect(computeSecurity(r.bank).parts.some((p) => p.label.includes("Sinos"))).toBe(false);
    expect(r.result.suspects).toEqual({ count: 3, mustInclude: null });
    expect(openCase(r).context).toMatchObject({ count: 3, loss: 120 });
    // a defesa já inutilizada não é oferecida de novo
    const again = complicationOptions(r.bank, { businessId: "a", type: "sabotagem", severity: "grave" });
    expect(again.groups.find((g) => g.key === "disableDefense").options.map((o) => o.id)).toEqual(["fechadura-de-ferro"]);
  });

  it("[R-COM-40] sem defesas (ou todas já inutilizadas): cada negócio em andamento perde 1 ponto de progresso", async () => {
    const b = mkBank({ level: 3, businesses: [biz("a", { progress: 2 }), biz("b", { progress: 1 })] });
    const opts = complicationOptions(b, { businessId: "a", type: "sabotagem", severity: "grave" });
    expect(opts.groups.map((g) => g.key)).toEqual(["payNow"]);
    const r = await apply(b, { type: "sabotagem", severity: "grave" });
    expect(entry(r.bank).progress).toBe(1);
    expect(entry(r.bank, "b").progress).toBe(0);
    expect(entry(r.bank, "b").losses.accrued).toBe(0);
    expect(r.events.find((e) => e.type === "sabotage-no-defense").businessIds).toEqual(["a", "b"]);
    const allOff = { ...b, defenses: ["sinos-e-fios"], disabledDefenses: ["sinos-e-fios"] };
    const r2 = await apply(allOff, { type: "sabotagem", severity: "grave" });
    expect(r2.result.disabledDefense).toBeNull();
    expect(entry(r2.bank, "b").progress).toBe(0);
  });

  it("[R-COM-40] reparo: 1 descanso longo e metade do custo da defesa (D-315); depois ela volta a somar", async () => {
    const b = { ...mkBank({ businesses: [] }), defenses: ["fechadura-de-ferro", "sinos-e-fios"], disabledDefenses: ["sinos-e-fios"] };
    expect(code(() => repairDefense(b, "fechadura-de-ferro"))).toBe("NOT_DISABLED");
    expect(code(() => repairDefense({ ...b, disabledDefenses: ["gansos-de-vigia"] }, "gansos-de-vigia"))).toBe("NOT_DISABLED");
    const r = repairDefense(b, "sinos-e-fios");
    expect(r.bank.funds.founder).toBe(10000 - 75);
    expect(r.item).toMatchObject({ kind: "defense", targetId: "sinos-e-fios", readyAtRest: 6, cost: 75, data: { name: "Reparo: Sinos e fios", repair: true } });
    expect(r.events.at(-1).type).toBe("defense-repair-started");
    expect(r.bank.ledger.at(-1)).toMatchObject({ type: "reparo", amount: -75 });
    expect(code(() => repairDefense(r.bank, "sinos-e-fios"))).toBe("REPAIR_IN_PROGRESS");
    const free = repairDefense(b, "sinos-e-fios", undefined, null);
    expect(free.bank.funds.founder).toBe(10000);
    // o motor conclui a obra no descanso seguinte
    const rest = await runLongRest(r.bank, ctxR([]));
    expect(rest.bank.disabledDefenses).toEqual([]);
    expect(rest.events.some((e) => e.type === "defense-repaired")).toBe(true);
    expect(rest.bank.construction).toEqual([]);
    expect(computeSecurity(rest.bank).total).toBe(computeSecurity({ ...b, disabledDefenses: [] }).total);
  });

  it("[R-COM-40] completeDefenseWork: reparo ou instalação normal (security.completeDefense)", () => {
    const b = { ...mkBank(), defenses: ["sinos-e-fios"] };
    const plain = completeDefenseWork(b, { id: "o", kind: "defense", targetId: "gansos-de-vigia", data: {} });
    expect(plain.bank.defenses).toEqual(["sinos-e-fios", "gansos-de-vigia"]);
    const noData = completeDefenseWork(b, { id: "o", kind: "defense", targetId: "gansos-de-vigia" });
    expect(noData.bank.defenses).toEqual(["sinos-e-fios", "gansos-de-vigia"]);
    expect(code(() => completeDefenseWork(b, null))).toBe("INVALID_CONSTRUCTION");
    expect(code(() => completeDefenseWork(b, { kind: "vault", data: { repair: true } }))).toBe("INVALID_CONSTRUCTION");
    const fixed = completeDefenseWork(b, { id: "o", kind: "defense", targetId: "sinos-e-fios", data: { repair: true } });
    expect(fixed.bank.disabledDefenses).toEqual([]);
    expect(fixed.events[0].text).toBe("Defesa reparada: Sinos e fios volta a somar Segurança.");
  });

  it("[R-COM-40] fechadura inutilizada: o reparo não bloqueia comprar outra fechadura; a troca tira a antiga da lista (D-363)", () => {
    const b = { ...mkBank({ businesses: [] }), defenses: ["fechadura-de-ferro"], disabledDefenses: ["fechadura-de-ferro"] };
    const repairing = repairDefense(b, "fechadura-de-ferro").bank;
    expect(defenseQuote(repairing, "fechadura-ana")).toMatchObject({ ok: true, replaces: "fechadura-de-ferro" });
    const buying = buyDefense(repairing, "fechadura-ana").bank;
    expect(defenseQuote(buying, "selo-de-arcane-lock")).toMatchObject({ ok: false, code: "CATEGORY_IN_PROGRESS" });
    // a nova fechadura fica pronta: a antiga sai e deixa de estar inutilizada
    const lockItem = buying.construction.find((x) => x.targetId === "fechadura-ana");
    const swapped = completeDefenseWork(buying, lockItem);
    expect(swapped.bank.defenses).toEqual(["fechadura-ana"]);
    expect(swapped.bank.disabledDefenses).toEqual([]);
    // o reparo da antiga termina sem efeito (sem reembolso)
    const repairItem = swapped.bank.construction.find((x) => x.data.repair);
    const moot = completeDefenseWork(swapped.bank, repairItem);
    expect(moot.events).toEqual([{
      type: "defense-repair-moot", defenseId: "fechadura-de-ferro",
      text: "Reparo concluído, mas Fechadura de ferro não está mais instalada (sem reembolso)."
    }]);
    expect(moot.bank.defenses).toEqual(["fechadura-ana"]);
    expect(moot.bank.construction).toEqual([]);
  });

  it("[R-COM-41] Vazamento leve: perde-se 1 ponto de progresso", async () => {
    const r = await apply(mkBank(), { type: "vazamento", severity: "leve" });
    expect(entry(r.bank)).toMatchObject({ progress: 0, losses: { accrued: 0 } });
    expect(r.result.suspects).toBeNull();
  });

  it("[R-COM-42] Vazamento médio: 6% e dois suspeitos", async () => {
    const r = await apply(mkBank(), { type: "vazamento", severity: "media" });
    expect(entry(r.bank).losses.accrued).toBe(60);
    expect(r.result.suspects).toEqual({ count: 2, mustInclude: null });
  });

  it("[R-COM-43] Vazamento grave: 15% e 1 ponto de progresso, e três suspeitos", async () => {
    const r = await apply(mkBank({ businesses: [biz("a", { progress: 2 })] }), { type: "vazamento", severity: "grave" });
    expect(entry(r.bank)).toMatchObject({ progress: 1, losses: { accrued: 150 } });
    expect(r.result.suspects).toEqual({ count: 3, mustInclude: null });
  });
});

describe("G04 — Fraude e Assalto grave com suspeitos", () => {
  it("[R-COM-30] [R-COM-31] Fraude média: 10% e 2 suspeitos; grave: 25% e 2 suspeitos incluindo o gerente", async () => {
    const m = await apply(mkBank(), { type: "fraude", severity: "media" });
    expect(m.result.suspects).toEqual({ count: 2, mustInclude: null });
    const g = await apply(mkBank(), { type: "fraude", severity: "grave" });
    expect(entry(g.bank).losses.accrued).toBe(250);
    expect(g.result.suspects).toEqual({ count: 2, mustInclude: "gerente" });
    expect(openCase(g).prompt).toBe(
      "Fraude grave: 2 funcionário(s) passam a ser suspeitos (um deles gerente). O Mestre escolhe os suspeitos, e um caso é aberto (eles continuam trabalhando)."
    );
    expect(openCase(g).context.loss).toBe(250);
  });

  it("[R-COM-20] [R-ASS-10] Assalto grave: grande assalto (CD +2, 25% em qualquer falha) e 2 suspeitos (guarda ou escriba)", async () => {
    const b = mkBank({ founder: 1000, city: 2000 });
    const roller = metaRoller([1]);
    const real = await applyComplication(b, { businessId: "a", type: "assalto", severity: "grave", choices: { assault: "roll" } }, { roller });
    expect(roller.calls[0].meta).toMatchObject({ kind: "check", checkType: "assault", dc: 17, mode: null });
    expect(real.result.assault.roll).toMatchObject({ dc: 17, lossPct: 0.25 });
    expect(real.result.suspects).toEqual({ count: 2, mustInclude: ["guarda", "escriba"] });
    const p = openCase(real);
    expect(p.context).toMatchObject({ loss: real.result.assault.losses.total, lossPending: false, mustInclude: ["guarda", "escriba"] });
    expect(p.context.loss).toBe(750);
    expect(p.prompt).toContain("(um deles guarda ou escriba)");
    // narrado: perda ainda desconhecida; sucesso: perda 0
    const nar = await apply(b, { type: "assalto", severity: "grave", choices: { assault: "narrate" } });
    expect(openCase(nar).context).toMatchObject({ loss: 0, lossPending: true });
    const ok = await apply(b, { type: "assalto", severity: "grave", choices: { assault: "roll" } }, [20]);
    expect(openCase(ok).context).toMatchObject({ loss: 0, lossPending: false });
    // Mural disponível: a pendência de rolar de novo fica aberta, e a perda ainda é desconhecida
    const mural = await apply({ ...b, modules: ["mural-dos-procurados"] }, { type: "assalto", severity: "grave", choices: { assault: "roll" } }, [1]);
    expect(mural.pending.map((x) => x.kind)).toEqual(["assault-reroll", "open-case"]);
    expect(openCase(mural).context).toMatchObject({ loss: 0, lossPending: true });
  });
});

describe("G04 — número de suspeitos (o caso é da G05)", () => {
  it("[R-SUS-02] [R-SUS-03] nível 1: sempre 2; equipe menor que o número: todos; sem equipe: sem caso", async () => {
    const l1 = await apply(mkBank({ level: 1 }), { type: "vazamento", severity: "grave" });
    expect(l1.result.suspects).toEqual({ count: 2, mustInclude: null });
    expect(openCase(l1).context).toMatchObject({ count: 2, wanted: 2 });
    const small = await apply(mkBank({ staff: [st("gerente", "comum", { id: "g" }), st("escriba", "comum", { id: "e" })] }), { type: "vazamento", severity: "grave" });
    expect(small.result.suspects).toEqual({ count: 2, mustInclude: null });
    expect(openCase(small).context).toMatchObject({ count: 2, wanted: 3 });
    const none = await apply(mkBank({ staff: [] }), { type: "sabotagem", severity: "media" });
    expect(none.result.suspects).toEqual({ count: 0, mustInclude: null });
    expect(none.pending).toEqual([]);
    expect(none.events.find((e) => e.type === "suspects-none").text).toBe("Sabotagem média: não há funcionários para ficarem sob suspeita.");
  });

  it("[R-SUS-01] complicação com suspeitos anulada ou ignorada não abre caso", async () => {
    const b = mkBank({ extraStaff: [xo("escriba", "modron-contador")] });
    const r = await apply(b, { type: "fraude", severity: "media" });
    expect(r.result.ignored).toBe(true);
    expect(r.pending).toEqual([]);
  });

  it("[R-SUS-04] a pendência open-case bloqueia o descanso até o Mestre escolher os suspeitos (abre o caso)", async () => {
    const b = mkBank({ businesses: [biz("a", { risk: "medio" })] });
    b.clock.rest = 5;
    // d20 1 + gerente: falha por muito (média no risco médio); d8 8 = Vazamento médio (6% e 2 suspeitos)
    const r = await runLongRest(b, ctxR([1, 8]));
    expect(r.done).toBe(false);
    expect(r.pending.map((p) => p.kind)).toEqual(["open-case"]);
    expect(isBlockingPending(r.pending[0])).toBe(true);
    expect(describePending(r.pending[0])).toMatchObject({ title: "Suspeitos: abrir um caso", blocking: true });
    expect(entry(r.bank).losses.accrued).toBe(60);
    expect(await acode(applyDecision(r.bank, r.pending[0], "fechar", ctxR([])))).toBe("INVALID_SUSPECTS");
    // d6 secreto = 1: sem culpado; ainda assim a pendência secreta "case-setup" vem (o Mestre só confirma — D-359)
    const mid = await resumeLongRest(r.bank, { [r.pending[0].id]: { suspects: ["gerente-1", "escriba-1"] } }, ctxR([1]));
    expect(mid.done).toBe(false);
    expect(mid.pending.map((p) => p.kind)).toEqual(["case-setup"]);
    expect(describePending(mid.pending[0])).toMatchObject({ secret: true, blocking: true, groups: [] });
    const done = await resumeLongRest(mid.bank, { [mid.pending[0].id]: {} }, ctxR([]));
    expect(done.done).toBe(true);
    done.events.unshift(...mid.events);
    const ev = done.events.find((e) => e.type === "case-opened");
    expect(ev).toMatchObject({ caseId: "caso-1" });
    expect(done.bank.cases[0]).toMatchObject({ status: "open", pendingId: r.pending[0].id, loss: 60, complication: { type: "vazamento" } });
    expect(done.bank.staff.filter((s) => s.suspect).map((s) => s.id)).toEqual(["gerente-1", "escriba-1"]);
  });
});

describe("G04 — extraordinários nas complicações", () => {
  it("[R-EXT-11] Vampiro banqueiro: o pânico (Corrida grave) dura 28 descansos, em vez de 14", async () => {
    const v = mkBank({ extraStaff: [xo("gerente", "vampiro-banqueiro")] });
    const r = await apply(v, { type: "corrida", severity: "media" });
    expect(r.result.severity).toBe("grave");
    expect(entry(r.bank).losses.accrued).toBe(150);
    expect(r.bank.effects.find((e) => e.kind === PANIC_EFFECT).untilRest).toBe(5 + 28);
    const other = await apply(mkBank({ extraStaff: [xo("avaliador", "bruxa")] }), { type: "corrida", severity: "grave" });
    expect(other.bank.effects.find((e) => e.kind === PANIC_EFFECT).untilRest).toBe(5 + 14);
  });

  it("[R-EXT-56] Modron contador como escriba: perdas do Fiscal à metade (como tesoureiro, não)", async () => {
    const esc = mkBank({ without: ["escriba"], extraStaff: [xo("escriba", "modron-contador")] });
    expect(entry((await apply(esc, { type: "fiscal", severity: "media" })).bank).losses.accrued).toBe(40);
    const tes = mkBank({ extraStaff: [xo("tesoureiro", "modron-contador")] });
    expect(entry((await apply(tes, { type: "fiscal", severity: "media" })).bank).losses.accrued).toBe(80);
  });

  it("[R-EXT-65] [R-COM-34] Anjo contador: perdas de Fraude e Sabotagem à metade (multiplica com o avaliador — D-41)", async () => {
    const anjo = mkBank({ extraStaff: [xo("tesoureiro", "anjo-contador")] });
    expect(entry((await apply(anjo, { type: "fraude", severity: "media" })).bank).losses.accrued).toBe(50);
    expect(entry((await apply(anjo, { type: "sabotagem", severity: "media" })).bank).losses.accrued).toBe(25);
    expect(entry((await apply(anjo, { type: "sabotagem", severity: "leve" })).bank).losses.accrued).toBe(68); // folha 45 + Anjo 90 = 135 → metade 67,5
    expect(entry((await apply(anjo, { type: "calote", severity: "media" })).bank).losses.accrued).toBe(100);
    const both = mkBank({ without: ["avaliador"], extraStaff: [st("avaliador", "mestre"), xo("tesoureiro", "anjo-contador")] });
    const r = await apply(both, { type: "fraude", severity: "media" });
    expect(entry(r.bank).losses.accrued).toBe(25);
    expect(r.result.losses[0].reduction).toBe(0.75);
    const opts = complicationOptions(anjo, { businessId: "a", type: "sabotagem", severity: "grave" });
    expect(opts.lossPreview.total).toBe(60);
  });

  it("[R-EXT-30] Bruxa: cobra um objeto de valor sentimental em complicação média ou grave aplicada", async () => {
    const b = mkBank({ extraStaff: [xo("avaliador", "bruxa", { id: "bx" })] });
    const leve = await apply(b, { type: "fiscal", severity: "leve" });
    expect(leve.pending).toEqual([]);
    const media = await apply(b, { type: "fiscal", severity: "media" });
    expect(media.pending).toEqual([expect.objectContaining({
      kind: "sentimental-object", options: [{ id: "ok", label: "Entendido" }],
      context: { entryId: "a", staffId: "bx", complication: { type: "fiscal", severity: "media" } }
    })]);
    expect(media.events.find((e) => e.type === "sentimental-object").text).toBe("Bruxa cobra um objeto de valor sentimental (Fiscal média).");
    expect(isBlockingPending(media.pending[0])).toBe(false);
    const grave = await resolvePendingComplication({ ...b, businesses: [] }, { kind: "complication", context: { complication: { type: "corrida", severity: "grave" } } }, {}, ctxR());
    expect(grave.pending[0].context).toMatchObject({ entryId: null });
    expect(grave.pending[0].id).toMatch(/^sentimental-corrida-banco-bx-/);
    // anulada por módulo: não cobra
    const cancelled = await apply({ ...b, modules: ["arauto-da-praca"] }, { type: "corrida", severity: "media", choices: { modules: ["arauto-da-praca:ignore"] } });
    expect(cancelled.pending).toEqual([]);
  });

  it("[R-EXT-57] Esqueletos vigias: uma vez a cada 7 descansos, ignoram um Assalto leve", async () => {
    const b = mkBank({ extraStaff: [xo("guarda", "esqueletos-vigias", { id: "sk", count: 3 })] });
    const opts = complicationOptions(b, { businessId: "a", type: "assalto", severity: "leve" });
    expect(opts.groups.map((g) => g.key)).toEqual(["skeletons"]);
    expect(opts.groups[0].options).toEqual([{ id: "sk", label: "Esqueletos vigias: ignorar o Assalto leve", value: "sk" }]);
    expect(opts.needsDecision).toBe(true);
    expect(complicationOptions(b, { businessId: "a", type: "assalto", severity: "media" }).groups.map((g) => g.key)).toEqual(["assault"]);
    const r = await apply(b, { type: "assalto", severity: "leve", choices: { skeletons: "sk" } });
    expect(r.result).toMatchObject({ ignored: true, ignoredBy: "esqueletos-vigias" });
    expect(entry(r.bank).progress).toBe(1);
    expect(r.bank.cooldowns[skeletonsCooldownKey("sk")]).toBe(5);
    expect(r.events.find((e) => e.type === "extra-ignore-used").text).toBe("Esqueletos vigias ignoram o Assalto leve (uma vez a cada 7 descansos longos).");
    // na mesma janela de 7 não oferece nem aceita; na janela seguinte, sim (D-120)
    expect(complicationOptions(r.bank, { businessId: "a", type: "assalto", severity: "leve" }).groups).toEqual([]);
    expect(await acode(apply(r.bank, { type: "assalto", severity: "leve", choices: { skeletons: true } }))).toBe("PERK_UNAVAILABLE");
    const later = { ...r.bank, clock: { rest: 7, openedAtRest: 0 } };
    const again = await apply(later, { type: "assalto", severity: "leve", choices: { skeletons: true } });
    expect(again.result.ignoredBy).toBe("esqueletos-vigias");
    // só Assalto leve
    expect(await acode(apply(b, { type: "calote", severity: "leve", choices: { skeletons: "sk" } }))).toBe("PERK_UNAVAILABLE");
    const off = await apply(b, { type: "assalto", severity: "leve", choices: { skeletons: false } });
    expect(entry(off.bank).progress).toBe(0);
    // com o Mural também escolhido, só o Mural é gasto (D-241, D-344)
    const both = await apply({ ...b, modules: ["mural-dos-procurados"] }, {
      type: "assalto", severity: "leve", choices: { skeletons: "sk", modules: ["mural-dos-procurados:ignore"] }
    });
    expect(both.result.ignoredBy).toBe("mural-dos-procurados");
    expect(both.bank.cooldowns[skeletonsCooldownKey("sk")]).toBeUndefined();
  });

  it("[R-EXT-58] Ogro porteiro no assalto de complicação: rolar de novo pela pendência (detalhes em assault.test)", async () => {
    const b = mkBank({ level: 3, founder: 1000, city: 0, extraStaff: [xo("guarda", "ogro-porteiro", { id: "og" })] });
    const r = await apply(b, { type: "assalto", severity: "media", choices: { assault: "roll" } }, [1]);
    expect(r.pending[0]).toMatchObject({ kind: "assault-reroll" });
    expect(r.pending[0].options.map((o) => o.id)).toEqual(["reroll-extra:og", "accept"]);
    // a resposta da pendência (decisions) escolhe a fonte
    const rr = await applyDecision(r.bank, r.pending[0], "reroll-extra:og", ctxR([20]));
    expect(rr.roll.success).toBe(true);
    expect(rr.events[0].type).toBe("extra-reroll-used");
    const ac = await applyDecision(r.bank, r.pending[0], "accept", ctxR([]));
    expect(ac.losses.founder).toBe(250); // falha por 5+ sem Gárgulas: 25%
  });
});

describe("G04 — casos de borda", () => {
  it("[R-COM-32] extraordinário personalizado que deixa um tipo um grau mais grave (texto 'mais')", () => {
    const base = defaultCatalog();
    const catalog = { ...base, extraordinary: { ...base.extraordinary, azarado: { ...base.extraordinary.bruxa, id: "azarado", name: "Azarado", effects: { calotSeverityShift: 1 } } } };
    const b = mkBank({ extraStaff: [xo("avaliador", "azarado")] });
    const r = adjustSeverity(b, { type: "calote", severity: "leve" }, { catalog });
    expect(r.severity).toBe("media");
    expect(r.steps[0].text).toBe("Azarado: Calote um grau mais grave.");
  });

  it("[R-EXT-65] Sabotagem com extraordinários sem redução em outras funções; checkAndResolve com escolhas aplica direto", async () => {
    const b = mkBank({ extraStaff: [xo("tesoureiro", "anjo-contador"), xo("avaliador", "dragonete-avaliador")] });
    expect(entry((await apply(b, { type: "sabotagem", severity: "media" })).bank).losses.accrued).toBe(25);
    const r = await checkAndResolve(mkBank({ businesses: [biz("a", { risk: "alto" })] }), "a", { tested: true, margin: -5 }, ctxR([7]), { payNow: true });
    expect(r.result).toMatchObject({ type: "sabotagem", severity: "grave" });
    expect(entry(r.bank).losses).toEqual({ accrued: 120, paid: 120 });
  });

  it("[R-COM-40] completeDefenseWork tira a obra de reparo da fila quando chamada direto", () => {
    const item = { id: "rep", kind: "defense", targetId: "sinos-e-fios", readyAtRest: 6, cost: 75, data: { repair: true } };
    const b = { ...mkBank(), defenses: ["sinos-e-fios"], disabledDefenses: ["sinos-e-fios"], construction: [item, { ...item, id: "outra" }] };
    const r = completeDefenseWork(b, item);
    expect(r.bank.construction.map((x) => x.id)).toEqual(["outra"]);
    expect(r.bank.disabledDefenses).toEqual([]);
  });
});
