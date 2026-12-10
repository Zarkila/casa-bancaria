import { describe, it, expect } from "vitest";
import {
  RANDOM_ASSAULT_COOLDOWN, assaultDc, assaultFaces, assaultProtection, assaultPrompt, randomAssaultCheck,
  resolveAssault, applyAssaultReroll, acceptAssaultResult, takeVaultItems, narratedAssaultSheet,
  applyNarratedTheft, recoverStolen, skeletonsDiscovered, rerollSources, ogreRerollKey
} from "../../scripts/rules/assault.mjs";
import { blankBank } from "../../scripts/rules/state.mjs";
import { computeSecurity } from "../../scripts/rules/security.mjs";
import { vaultContents } from "../../scripts/rules/funds.mjs";
import { depositDebt } from "../../scripts/rules/deposits.mjs";
import { moduleCooldownKey } from "../../scripts/rules/modules.mjs";
import { defaultCatalog } from "../../scripts/rules/data/index.mjs";
import { scriptedRoller } from "./helpers.mjs";
import { addManualBonus } from "../../scripts/rules/manual.mjs";
import { clientPerks, queueClientPerk, PERKS } from "../../scripts/rules/clients.mjs";
import { applyDecision } from "../../scripts/rules/decisions.mjs";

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
const xo = (role, extraordinaryId, extra = {}) => st(role, null, { extraordinaryId, name: "", ...extra });
const cl = (id, clientId, amount, extra = {}) => {
  const def = defaultCatalog().clients[clientId];
  return { id, clientId, name: def.name, amount, item: null, flags: { warningUsed: false }, ...extra };
};

/** Banco aberto no nível dado, com a equipe exigida comum e cofre câmara. */
function mkBank({
  level = 1, founder = 1000, city = 2000, clients = [], staff = [], modules = [], defenses = [], items = [],
  rest = 0, opened = 0, businesses = []
} = {}) {
  const b = blankBank();
  Object.assign(b, { id: "b", name: "Banco", founderActorId: "a", authorized: true, level });
  b.clock = { rest, openedAtRest: opened };
  b.vault = { ...b.vault, size: "camara" };
  b.funds = { founder, items };
  b.deposits = { city, debt: 0 };
  b.clients = clients;
  b.modules = modules;
  b.defenses = defenses;
  b.businesses = businesses;
  const req = defaultCatalog().levels[level]?.requiredStaff ?? {};
  for (const [role, n] of Object.entries(req)) for (let i = 0; i < n; i++) b.staff.push(st(role, "comum", { id: `${role}-${i + 1}` }));
  b.staff.push(...staff);
  return b;
}
const sec = (bank, opts) => computeSecurity(bank, undefined, opts).total;
/** d20 que dá total = CD + margem. */
const d20For = (bank, margin, opts) => assaultDc(bank).dc + margin - sec(bank, opts);
const ctxWith = (values) => ({ roller: scriptedRoller(values) });

describe("CD e d6 do assalto", () => {
  it("[R-CLI-27] o aviso reservado aguarda o próximo teste de Segurança e soma antes do d20", async () => {
    const b = mkBank({ clients: [cl("m", "moedas-do-mendigo", 300)] });
    const queued = queueClientPerk(b, "m", PERKS.BEGGAR_WARNING).bank;
    const pending = assaultPrompt(queued);
    expect(pending.options.map((o) => o.id)).toEqual(["roll", "narrate"]);
    expect(pending.options[0].label).toContain("aviso do mendigo");
    const scene = await applyDecision(queued, pending, "narrate", ctxWith([]));
    expect(clientPerks(scene.bank)[0].queued).toBe(true);
    const metas = [];
    const ctx = { roller: async (_, meta) => { metas.push(meta); return { total: d20For(b, -3) }; } };
    const resolved = await applyDecision(scene.bank, pending, "roll", ctx);
    expect(metas[0].bonusParts).toContainEqual(expect.objectContaining({ label: "Aviso do mendigo", value: 3 }));
    expect(resolved.roll).toMatchObject({ success: true, total: assaultDc(b).dc });
    expect(clientPerks(resolved.bank)[0]).toMatchObject({ queued: false, available: false });
  });

  it("[R-ASS-01] [R-ASS-02] CD do nível: 13, 15, 17", () => {
    expect(assaultDc(mkBank({ level: 1 })).dc).toBe(13);
    expect(assaultDc(mkBank({ level: 2 })).dc).toBe(15);
    expect(assaultDc(mkBank({ level: 3 }))).toEqual({ dc: 17, base: 17, bonus: 0 });
  });

  it("[R-CLI-36] Tesouro de um reino exilado: CD dos assaltos +2", () => {
    const b = mkBank({ level: 3, clients: [cl("x", "tesouro-de-um-reino-exilado", 25000)] });
    expect(assaultDc(b)).toEqual({ dc: 19, base: 17, bonus: 2 });
  });

  it("[R-ASS-01] sem banco aberto não há assalto (NOT_OPEN)", () => {
    const b = mkBank({ level: 0 });
    b.clock.openedAtRest = null;
    expect(code(() => assaultDc(b))).toBe("NOT_OPEN");
    const c = mkBank({ level: 1 });
    c.clock.openedAtRest = null;
    expect(code(() => assaultFaces(c))).toBe("NOT_OPEN");
  });

  it("[R-ASS-07] [R-ASS-08] faces: [1] nos níveis 1–2, [1, 2] no nível 3", () => {
    expect(assaultFaces(mkBank({ level: 1 }))).toEqual([1]);
    expect(assaultFaces(mkBank({ level: 2 }))).toEqual([1]);
    expect(assaultFaces(mkBank({ level: 3 }))).toEqual([1, 2]);
  });

  it("[R-CLI-30] Relíquia sob custódia: um resultado a mais no d6", () => {
    const relic = cl("r", "reliquia-sob-custodia", 0, { item: { name: "Cálice" } });
    expect(assaultFaces(mkBank({ level: 2, clients: [relic] }))).toEqual([1, 2]);
    expect(assaultFaces(mkBank({ level: 3, clients: [relic] }))).toEqual([1, 2, 3]);
  });

  it("[R-CLI-30] faces nunca passam de 6 (clientes personalizados em excesso)", () => {
    const custom = { ...defaultCatalog(), clients: { ...defaultCatalog().clients } };
    const b = mkBank({ level: 3 });
    for (let i = 0; i < 6; i++) b.clients.push({ id: `r${i}`, clientId: "x", name: "R", amount: 0, effects: { extraAssaultFace: true } });
    expect(assaultFaces(b, { catalog: custom })).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe("assalto aleatório (d6 a cada 7 descansos)", () => {
  it("[R-ASS-07] fora do fim de ciclo não rola nada", async () => {
    const ctx = ctxWith([]);
    for (const rest of [0, 3, 6, 8]) {
      const r = await randomAssaultCheck(mkBank({ rest }), ctx);
      expect(r).toMatchObject({ events: [], pending: [], d6: null, assault: false });
    }
    const closed = mkBank({ rest: 7 });
    closed.clock.openedAtRest = null;
    expect((await randomAssaultCheck(closed, ctx)).d6).toBeNull();
    expect(ctx.roller.calls).toEqual([]);
  });

  it("[R-ASS-07] no fim do ciclo (desde a abertura) rola 1d6; com 1 há assalto e pendência", async () => {
    const b = mkBank({ rest: 9, opened: 2 });
    const ctx = ctxWith([1]);
    const r = await randomAssaultCheck(b, ctx);
    expect(ctx.roller.calls).toEqual(["1d6"]);
    expect(r.assault).toBe(true);
    expect(r.d6).toBe(1);
    expect(r.bank.cooldowns[RANDOM_ASSAULT_COOLDOWN]).toBe(9);
    expect(r.events[0]).toMatchObject({ type: "random-assault-check", faces: [1], assault: true });
    expect(r.pending[0]).toMatchObject({ kind: "resolve-assault", context: { great: false, source: "random", beggarEntryId: null } });
    expect(r.pending[0].options.map((o) => o.id)).toEqual(["roll", "narrate"]);
    expect(b.cooldowns[RANDOM_ASSAULT_COOLDOWN]).toBeUndefined();
  });

  it("[R-ASS-07] com 2 no nível 1 não há assalto; não rola duas vezes no mesmo descanso", async () => {
    const r = await randomAssaultCheck(mkBank({ rest: 14 }), ctxWith([2]));
    expect(r.assault).toBe(false);
    expect(r.pending).toEqual([]);
    expect(r.events[0].text).toMatch(/Nenhum assalto/);
    const again = await randomAssaultCheck(r.bank, ctxWith([]));
    expect(again.d6).toBeNull();
  });

  it("[R-ASS-08] no nível 3, 2 também causa assalto", async () => {
    const r = await randomAssaultCheck(mkBank({ level: 3, rest: 7 }), ctxWith([2]));
    expect(r.assault).toBe(true);
  });

  it("[R-CLI-30] com a Relíquia, 2 causa assalto no nível 2", async () => {
    const relic = cl("r", "reliquia-sob-custodia", 0, { item: { name: "Cálice" } });
    const r = await randomAssaultCheck(mkBank({ level: 2, rest: 7, clients: [relic] }), ctxWith([2]));
    expect(r.assault).toBe(true);
  });

  it("[R-ASS-13] [R-CLI-27] a pendência oferece cena narrada e o aviso do mendigo quando disponível", () => {
    const b = mkBank({ clients: [cl("m", "moedas-do-mendigo", 300)] });
    const p = assaultPrompt(b, { great: true, source: "complication" });
    expect(p.options.map((o) => o.id)).toEqual(["roll", "roll-beggar", "narrate"]);
    expect(p.context).toEqual({ great: true, source: "complication", beggarEntryId: "m" });
    expect(p.prompt).toMatch(/grande assalto \(complicação de negócio\)/);
    expect(assaultPrompt(b, {}).prompt).toMatch(/um assalto \(assalto aleatório\)/);
    expect(assaultPrompt(b, { source: "outra" }).prompt).toMatch(/\(outra\)/);
    b.clients[0].flags.warningUsed = true;
    expect(assaultPrompt(b).options.map((o) => o.id)).toEqual(["roll", "narrate"]);
  });
});

describe("resolução do assalto", () => {
  it("[R-ASS-01] [R-ASS-03] sucesso (total ≥ CD): os ladrões fogem de mãos vazias", async () => {
    const b = mkBank();
    const ctx = ctxWith([d20For(b, 0)]);
    const r = await resolveAssault(b, {}, ctx);
    expect(ctx.roller.calls).toEqual(["1d20"]);
    expect(r.roll).toMatchObject({ success: true, margin: 0, dc: 13, security: sec(b) });
    expect(r.losses).toBeNull();
    expect(vaultContents(r.bank)).toEqual(vaultContents(b));
    expect(r.events.map((e) => e.type)).toEqual(["assault-roll", "assault-repelled"]);
    expect(r.events[0].text).toMatch(/Sucesso/);
  });

  it("[R-ASS-04] [R-ASS-11] falha: 10% do cofre, fundador e depositantes na mesma proporção", async () => {
    const b = mkBank({ founder: 1000, city: 2000 });
    const r = await resolveAssault(b, {}, ctxWith([d20For(b, -4)]));
    expect(r.roll).toMatchObject({ success: false, failBy: false, lossPct: 0.1 });
    expect(r.losses).toMatchObject({ founder: 100, city: 200, items: 0, total: 300, fraction: 0.1 });
    expect(r.bank.funds.founder).toBe(900);
    expect(r.bank.deposits.city).toBe(1800);
    expect(depositDebt(r.bank).city).toBe(200);
    expect(r.bank.ledger.at(-1)).toMatchObject({ type: "assalto", amount: -300, source: "vault" });
    expect(r.events.map((e) => e.type)).toEqual(["assault-roll", "assault-losses", "founder-loss", "depositor-loss"]);
    expect(r.events[1].text).toMatch(/fundador 100 po; depósitos da cidade 200 po/);
    expect(r.pending).toEqual([]);
  });

  it("[R-ASS-05] falha por 5 ou mais: 25%", async () => {
    const b = mkBank({ founder: 1000, city: 2000 });
    const r = await resolveAssault(b, {}, ctxWith([d20For(b, -5)]));
    expect(r.roll).toMatchObject({ failBy: true, lossPct: 0.25 });
    expect(r.losses).toMatchObject({ founder: 250, city: 500 });
    expect(r.events[0].text).toMatch(/Falha por 5 ou mais/);
  });

  it("[R-ASS-10] [R-COM-20] grande assalto: 25% em qualquer falha (CD +2 — ver G04 abaixo)", async () => {
    const b = mkBank({ founder: 1000, city: 2000 });
    const r1 = await resolveAssault(b, { great: true, source: "complication" }, ctxWith([d20For(b, -1)]));
    expect(r1.losses).toMatchObject({ founder: 250, city: 500 });
    expect(r1.events[0].text).toMatch(/^Grande assalto/);
    const r2 = await resolveAssault(b, { great: true, source: "complication" }, ctxWith([d20For(b, -7)]));
    expect(r2.losses).toMatchObject({ founder: 250, city: 500 });
    expect(r2.events[2].reason).toBe("Grande assalto");
  });

  it("[R-COM-19] assalto médio de complicação: resolve um assalto comum", async () => {
    const b = mkBank({ founder: 1000, city: 0 });
    const r = await resolveAssault(b, { source: "complication" }, ctxWith([d20For(b, -1)]));
    expect(r.events[0]).toMatchObject({ source: "complication", great: false });
    expect(r.losses).toMatchObject({ founder: 100, city: 0 });
    expect(r.events.map((e) => e.type)).not.toContain("depositor-loss");
  });

  it("[R-ASS-11] clientes perdem na mesma proporção; dragão cobra em dobro; Nove Infernos em favores", async () => {
    const b = mkBank({
      level: 3, founder: 1001, city: 0,
      clients: [cl("d", "hoard-de-um-dragao", 1000), cl("n", "contas-de-um-senhor-dos-nove-infernos", 2000), cl("r", "reliquia-sob-custodia", 0)]
    });
    const r = await resolveAssault(b, {}, ctxWith([d20For(b, -1)]));
    expect(r.losses.clients).toEqual({ d: 100, n: 200, r: 0 });
    expect(r.losses.founder).toBe(100);
    expect(r.bank.clients.map((x) => x.amount)).toEqual([900, 1800, 0]);
    expect(r.bank.ledger.at(-1)).toMatchObject({ type: "assalto", amount: -400 });
    expect(depositDebt(r.bank).clients).toEqual({ d: 200 });
    expect(r.pending.map((p) => p.kind)).toEqual(["client-favor"]);
    expect(r.events.map((e) => e.type)).toContain("client-loss-multiplied");
    expect(r.events[1].text).toMatch(/Hoard de um dragão 100 po/);
    const old = mkBank({ founder: 100, city: 0, clients: [{ id: "z", clientId: "moedas-do-mendigo", name: "Z" }] });
    expect((await resolveAssault(old, {}, ctxWith([d20For(old, -1)]))).losses.clients).toEqual({ z: 0 });
  });

  it("[R-ASS-12] o capital emprestado a um negócio não fica exposto", async () => {
    const b = mkBank({
      founder: 1000, city: 1000,
      businesses: [{ id: "n1", capitalSources: { founder: 500, city: 1000, clients: {} } }]
    });
    const r = await resolveAssault(b, {}, ctxWith([d20For(b, -1)]));
    expect(r.losses).toMatchObject({ founder: 100, city: 100, total: 200 });
    expect(r.bank.businesses).toEqual(b.businesses);
  });

  it("[R-EXT-39] Mímico domesticado: um quarto fica a salvo", async () => {
    const b = mkBank({ founder: 1000, city: 2000, staff: [xo("tesoureiro", "mimico-domesticado")] });
    expect(assaultProtection(b)).toEqual({ mimic: 0.25, offPlane: 0, total: 0.25 });
    const r = await resolveAssault(b, {}, ctxWith([d20For(b, -1)]));
    expect(r.losses).toMatchObject({ founder: 75, city: 150 });
    expect(r.events[1].text).toMatch(/Mímico/);
  });

  it("[R-EXT-39] Mímico + Abóbada somam: 3/4 protegidos (D-45)", async () => {
    const b = mkBank({ level: 3, founder: 1000, city: 2000, staff: [xo("tesoureiro", "mimico-domesticado")], modules: ["abobada-entre-planos"] });
    expect(assaultProtection(b).total).toBe(0.75);
    const r = await resolveAssault(b, {}, ctxWith([d20For(b, -5)]));
    expect(r.losses).toMatchObject({ founder: 63, city: 125 });
    expect(r.events[1].text).toMatch(/Abóbada/);
    const only = mkBank({ level: 3, modules: ["abobada-entre-planos"] });
    expect(assaultProtection(only)).toEqual({ mimic: 0, offPlane: 0.5, total: 0.5 });
  });

  it("[R-ASS-04] gemas/objetos: valor proporcional e pendência para o Mestre escolher", async () => {
    const items = [{ id: "g1", name: "Rubi", value: 500 }, { id: "g2", name: "Cálice", value: 500 }];
    const b = mkBank({ founder: 0, city: 0, items });
    const r = await resolveAssault(b, {}, ctxWith([d20For(b, -1)]));
    expect(r.losses).toMatchObject({ items: 100, total: 100 });
    expect(r.bank.funds.items).toHaveLength(2);
    expect(r.pending[0]).toMatchObject({ kind: "assault-items", context: { value: 100 } });
    expect(r.pending[0].context.items).toHaveLength(2);
    expect(r.events[1].text).toMatch(/gemas\/objetos 100 po/);
    const t = takeVaultItems(r.bank, ["g1"]);
    expect(t.value).toBe(500);
    expect(t.bank.funds.items.map((i) => i.id)).toEqual(["g2"]);
    expect(t.events[0].text).toMatch(/Rubi \(500 po\)/);
    expect(takeVaultItems(b).events).toEqual([]);
    expect(code(() => takeVaultItems(b, ["zz"]))).toBe("NOT_FOUND");
  });

  it("[R-EXT-37] Naga guardiã: lembrete de que só protege dinheiro de origem limpa", async () => {
    const b = mkBank({ staff: [xo("tesoureiro", "naga-guardia")] });
    const r = await resolveAssault(b, {}, ctxWith([20]));
    expect(r.events.find((e) => e.type === "assault-reminder").text).toMatch(/origem limpa/);
  });

  it("[R-ASS-04] redução de perda externa (Fundo da Guilda) multiplica a fração; validações", async () => {
    const b = mkBank({ founder: 1000, city: 2000 });
    const r = await resolveAssault(b, { lossMultiplier: 0.5 }, ctxWith([d20For(b, -1)]));
    expect(r.losses).toMatchObject({ founder: 50, city: 100 });
    expect(r.events[1].text).toMatch(/multiplicada por 0.5/);
    expect(await acode(resolveAssault(b, { lossMultiplier: 2 }, ctxWith([1])))).toBe("INVALID_ASSAULT");
    expect(await acode(resolveAssault(b, { lossMultiplier: "x" }, ctxWith([1])))).toBe("INVALID_ASSAULT");
    expect(await acode(resolveAssault(b, { source: "x" }, ctxWith([1])))).toBe("INVALID_ASSAULT");
    const closed = mkBank();
    closed.clock.openedAtRest = null;
    expect(await acode(resolveAssault(closed, {}, ctxWith([1])))).toBe("NOT_OPEN");
  });
});

describe("Moedas do mendigo", () => {
  it("[R-CLI-27] uma única vez, a Segurança recebe +3 contra o assalto", async () => {
    const b = mkBank({ founder: 1000, city: 0, clients: [cl("m", "moedas-do-mendigo", 300)] });
    const base = sec(b);
    const ctx = ctxWith([d20For(b, -1)]); // falharia sem o aviso
    const r = await resolveAssault(b, { useBeggarWarning: true }, ctx);
    expect(r.roll.security).toBe(base + 3);
    expect(r.roll.success).toBe(true);
    expect(r.bank.clients[0].flags.warningUsed).toBe(true);
    expect(r.events[0].type).toBe("client-perk-used");
    expect(await acode(resolveAssault(r.bank, { useBeggarWarning: true }, ctxWith([1])))).toBe("PERK_UNAVAILABLE");
    expect(await acode(resolveAssault(r.bank, { useBeggarWarning: "m" }, ctxWith([1])))).toBe("PERK_UNAVAILABLE");
    const byId = await resolveAssault(b, { useBeggarWarning: "m" }, ctxWith([1]));
    expect(byId.roll.security).toBe(base + 3);
  });

  it("[R-CLI-27] o +3 respeita o limite de Segurança +10 (D-47)", async () => {
    const b = mkBank({ clients: [cl("m", "moedas-do-mendigo", 300)] });
    b.effects.push({ id: "e", kind: "security-bonus", untilRest: null, data: { value: 10 - sec(b) - 1, name: "x" } });
    expect(sec(b)).toBe(9);
    const r = await resolveAssault(b, { useBeggarWarning: true }, ctxWith([1]));
    expect(r.roll.security).toBe(10);
  });
});

describe("Mural dos Procurados (rolar de novo)", () => {
  const withMural = (o = {}) => mkBank({ founder: 1000, city: 2000, modules: ["mural-dos-procurados"], rest: 3, ...o });

  it("[R-ASS-04] após uma falha, oferece rolar de novo sem aplicar perdas ainda", async () => {
    const b = withMural();
    const r = await resolveAssault(b, {}, ctxWith([d20For(b, -1)]));
    expect(r.losses).toBeNull();
    expect(vaultContents(r.bank)).toEqual(vaultContents(b));
    expect(r.pending[0]).toMatchObject({ kind: "assault-reroll", context: { great: false, source: "random", lossMultiplier: 1 } });
    expect(r.pending[0].options.map((o) => o.id)).toEqual(["reroll", "accept"]);
    // rerrolar: usa o Mural e o novo resultado vale
    const ctx = ctxWith([20]);
    const rr = await applyAssaultReroll(r.bank, r.pending[0].context, ctx);
    expect(rr.bank.cooldowns[moduleCooldownKey("mural-dos-procurados")]).toBe(3);
    expect(rr.roll.success).toBe(true);
    expect(rr.losses).toBeNull();
    expect(rr.events[0].type).toBe("module-used");
    // aceitar: aplica as perdas do resultado original
    const { extraBonus, ...noBonus } = r.pending[0].context;
    expect(extraBonus).toBe(0);
    const rr2 = await applyAssaultReroll(r.bank, noBonus, ctxWith([20]));
    expect(rr2.roll.security).toBe(sec(b));
    const ac = acceptAssaultResult(r.bank, r.pending[0].context);
    expect(ac.losses).toMatchObject({ founder: 100, city: 200 });
    expect(ac.events[0].type).toBe("assault-losses");
  });

  it("[R-ASS-01] rerrolar mantém o aviso do mendigo e o grande assalto", async () => {
    const b = withMural({ clients: [cl("m", "moedas-do-mendigo", 300)] });
    const r = await resolveAssault(b, { great: true, useBeggarWarning: true }, ctxWith([d20For(b, -8, { extraBonus: 3 })]));
    expect(r.pending[0].context).toMatchObject({ great: true, extraBonus: 3, extraLabel: "Aviso do mendigo" });
    const rr = await applyAssaultReroll(r.bank, r.pending[0].context, ctxWith([d20For(r.bank, -1, { extraBonus: 3 })]));
    expect(rr.roll.security).toBe(sec(b) + 3);
    expect(rr.losses).toMatchObject({ founder: 250, city: 500 }); // grande assalto: 25% (v1.1)
    expect(await acode(applyAssaultReroll(rr.bank, r.pending[0].context, ctxWith([1])))).toBe("REROLL_UNAVAILABLE");
  });

  it("[R-ASS-04] reroll: true usa o Mural automaticamente; false não oferece; sucesso não oferece", async () => {
    const b = withMural();
    const auto = await resolveAssault(b, { reroll: true }, ctxWith([d20For(b, -1), d20For(b, -6)]));
    expect(auto.events[0]).toMatchObject({ type: "assault-roll", superseded: true });
    expect(auto.events[1].type).toBe("module-used");
    expect(auto.losses).toMatchObject({ founder: 250 });
    const no = await resolveAssault(b, { reroll: false }, ctxWith([d20For(b, -1)]));
    expect(no.pending).toEqual([]);
    expect(no.losses.founder).toBe(100);
    const ok = await resolveAssault(b, {}, ctxWith([20]));
    expect(ok.pending).toEqual([]);
    const used = { ...b, cooldowns: { [moduleCooldownKey("mural-dos-procurados")]: 1 } };
    const r = await resolveAssault(used, {}, ctxWith([d20For(b, -1)]));
    expect(r.pending).toEqual([]);
    expect(r.losses.founder).toBe(100);
  });

  it("[R-ASS-04] com o mendigo, reroll: true registra o uso do aviso antes da rolagem", async () => {
    const b = withMural({ clients: [cl("m", "moedas-do-mendigo", 300)] });
    const r = await resolveAssault(b, { reroll: true, useBeggarWarning: "m" }, ctxWith([1, 20]));
    expect(r.events.map((e) => e.type).slice(0, 3)).toEqual(["client-perk-used", "assault-roll", "module-used"]);
  });
});

describe("assalto narrado", () => {
  it("[R-ASS-15] [R-DEF-04] [R-ASS-13] [R-EXT-49] ficha da cena: etapas em ordem, defesas com CDs, ficha do cofre, sem rolar Segurança", () => {
    const b = mkBank({
      level: 3,
      defenses: ["fechadura-ana", "sinos-e-fios", "glyph-of-warding", "mastins-de-guarda"],
      staff: [xo("guarda", "gargulas-de-fachada"), xo("guarda", "esqueletos-vigias", { count: 2 }), xo("tesoureiro", "naga-guardia")],
      modules: ["abobada-entre-planos"]
    });
    const s = narratedAssaultSheet(b);
    expect(s.noSecurityRoll).toBe(true);
    expect(s.steps.map((x) => x.id)).toEqual(["aproximacao", "interior", "porta-do-cofre", "cofre", "fuga"]);
    expect(s.steps[0].defenses.map((d) => d.id)).toEqual(["sinos-e-fios"]);
    expect(s.steps[1].defenses.map((d) => d.id).sort()).toEqual(["glyph-of-warding", "mastins-de-guarda"]);
    expect(s.steps[1].guards.some((g) => g.extraordinaryId === "esqueletos-vigias" && g.count === 2)).toBe(true);
    expect(s.steps[1].notes.join(" ")).toMatch(/Corrida ao balcão média/);
    expect(s.steps[2]).toMatchObject({ minutesPerAttempt: 1, notes: [] });
    expect(s.steps[2].defenses[0].lockDc).toBe(20);
    expect(s.steps[3].vault).toMatchObject({ ac: expect.any(Number), hp: expect.any(Number) });
    expect(s.steps[3].vault.immunities.length).toBeGreaterThan(0);
    expect(s.steps[3].notes.join(" ")).toMatch(/barulho/);
    expect(s.steps[4].notes.join(" ")).toMatch(/não perseguem ladrões fora do prédio/);
    expect(s.reminders.join(" ")).toMatch(/origem limpa/);
    expect(s.reminders.join(" ")).toMatch(/50%/);
    expect(s.protection.total).toBe(0.5);
    expect(s.exposedCoins).toBe(1500);
    expect(s.text).toMatch(/não se rola a Segurança/);
  });

  it("[R-ASS-18] o Mestre pode criar um assalto na aventura: ficha sem d6 nem complicação; sem fechadura avisa", () => {
    const s = narratedAssaultSheet(mkBank());
    expect(s.steps[2].notes).toEqual(["Nenhuma fechadura instalada."]);
    expect(s.reminders).toEqual([]);
    expect(s.steps[1].guards.length).toBe(1);
    expect(s.steps[1].guards[0]).toMatchObject({ tier: "comum", extraordinaryId: null, count: 1 });
    const old = mkBank();
    delete old.staff.find((x) => x.role === "guarda").count;
    expect(narratedAssaultSheet(old).steps[1].guards[0].count).toBe(1);
  });

  it("[R-ASS-18] um assalto criado pelo Mestre também pode ser rolado (source manual)", async () => {
    const b = mkBank();
    const r = await resolveAssault(b, { source: "manual" }, ctxWith([20]));
    expect(r.events[0].source).toBe("manual");
  });

  it("[R-ASS-16] [R-ASS-11] o Mestre digita quanto foi levado; dividido na mesma proporção", () => {
    const items = [{ id: "g1", name: "Rubi", value: 400 }];
    const b = mkBank({ founder: 1000, city: 2000, clients: [cl("d", "hoard-de-um-dragao", 1000)], items });
    const r = applyNarratedTheft(b, { amount: 400, items: ["g1"] });
    expect(r.losses).toMatchObject({ founder: 100, city: 200, clients: { d: 100 }, items: 400, total: 800 });
    expect(r.bank.funds.founder).toBe(900);
    expect(r.bank.deposits.city).toBe(1800);
    expect(r.bank.funds.items).toEqual([]);
    expect(depositDebt(r.bank)).toMatchObject({ city: 200, clients: { d: 200 } });
    expect(r.bank.ledger.at(-1)).toMatchObject({ type: "assalto", amount: -400 });
    expect(r.events[0].text).toMatch(/400 po em moedas/);
  });

  it("registra as moedas roubadas mesmo com o saldo do fundador zerado", () => {
    const bank = mkBank({ founder: 0, city: 2000 });
    const out = applyNarratedTheft(bank, { amount: 250 });
    expect(out.bank.ledger.at(-1)).toMatchObject({ type: "assalto", amount: -250 });
  });

  it("[R-ASS-16] divisão exata (maiores restos) e limites", () => {
    const b = mkBank({ founder: 1, city: 1, clients: [cl("c", "moedas-do-mendigo", 1)] });
    const r = applyNarratedTheft(b, { amount: 2 });
    const l = r.losses;
    expect(l.founder + l.city + l.clients.c).toBe(2);
    expect(applyNarratedTheft(b).losses.total).toBe(0);
    expect(code(() => applyNarratedTheft(b, { amount: 4 }))).toBe("EXCEEDS_EXPOSED");
    expect(code(() => applyNarratedTheft(b, { amount: -1 }))).toBe("INVALID_AMOUNT");
    expect(code(() => applyNarratedTheft(b, { amount: 1.5 }))).toBe("INVALID_AMOUNT");
    const mim = mkBank({ founder: 1000, city: 0, staff: [xo("tesoureiro", "mimico-domesticado")] });
    expect(code(() => applyNarratedTheft(mim, { amount: 751 }))).toBe("EXCEEDS_EXPOSED");
    expect(applyNarratedTheft(mim, { amount: 750 }).bank.funds.founder).toBe(250);
    const empty = mkBank({ founder: 0, city: 0 });
    expect(applyNarratedTheft(empty, { amount: 0 }).losses.founder).toBe(0);
    const noAmount = mkBank({ founder: 100, city: 0, clients: [{ id: "z", clientId: "moedas-do-mendigo", name: "Z" }] });
    expect(applyNarratedTheft(noAmount, { amount: 10 }).losses.clients).toEqual({ z: 0 });
  });

  it("[R-ASS-17] ouro recuperado repõe primeiro os depositantes e depois o fundador", () => {
    const b = mkBank({ founder: 1000, city: 2000 });
    const stolen = applyNarratedTheft(b, { amount: 300 }).bank;
    const r = recoverStolen(stolen, { amount: 250 });
    expect(r).toMatchObject({ toDepositors: 200, toFounder: 50 });
    expect(r.bank.deposits.city).toBe(2000);
    expect(r.bank.deposits.debt).toBe(0);
    expect(r.bank.funds.founder).toBe(950);
    expect(r.events[0].type).toBe("stolen-recovered");
    const part = recoverStolen(stolen, { amount: 50 });
    expect(part).toMatchObject({ toDepositors: 50, toFounder: 0 });
    expect(depositDebt(part.bank).city).toBe(150);
  });

  it("[R-ASS-17] recuperar só para o fundador, itens de volta e valor zero", () => {
    const b = mkBank({ founder: 0, city: 0 });
    const r = recoverStolen(b, { amount: 100, items: [{ name: "Rubi", value: 400 }] });
    expect(r).toMatchObject({ toDepositors: 0, toFounder: 100 });
    expect(r.bank.funds.items.map((i) => i.name)).toEqual(["Rubi"]);
    const z = recoverStolen(b);
    expect(z.bank).not.toBe(b);
    expect(z.bank).toEqual(b);
    expect(code(() => recoverStolen(b, { amount: -5 }))).toBe("INVALID_AMOUNT");
  });
});

describe("Esqueletos vigias descobertos", () => {
  it("[R-EXT-43] geram uma Corrida ao balcão média (pendência para a F09)", () => {
    const b = mkBank({ staff: [xo("guarda", "esqueletos-vigias", { id: "sk", count: 3 })] });
    const r = skeletonsDiscovered(b);
    expect(r.pending[0]).toMatchObject({
      kind: "complication",
      context: { complication: { type: "corrida", severity: "media" }, cause: "esqueletos-vigias", staffId: "sk" }
    });
    expect(r.events[0].text).toMatch(/Corrida ao balcão média/);
    expect(r.bank.staff).toEqual(b.staff);
    expect(code(() => skeletonsDiscovered(mkBank()))).toBe("NOT_ELIGIBLE");
  });
});

// ------------------------------------------------------------------ G04 (v1.1)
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

describe("G04 — grande assalto, Gárgulas, Ogro e meta das rolagens", () => {
  it("[R-ASS-10] grande assalto: o mesmo teste com a CD +2; qualquer falha leva 25%; o d20 passa por rollCheck (checkType assault)", async () => {
    const b = mkBank({ founder: 1000, city: 2000, defenses: ["fechadura-de-ferro"] });
    // total = CD do nível (13): sucesso no assalto comum, falha por 2 no grande (CD 15)
    const normal = await resolveAssault(b, {}, ctxWith([d20For(b, 0)]));
    expect(normal.roll.success).toBe(true);
    const roller = metaRoller([d20For(b, 0)]);
    const great = await resolveAssault(b, { great: true, source: "complication" }, { roller });
    expect(great.roll).toMatchObject({ dc: 15, margin: -2, success: false, failBy: false, lossPct: 0.25, reducedBy: null });
    expect(great.losses).toMatchObject({ founder: 250, city: 500 });
    expect(great.events[0].text).toMatch(/contra CD 15\. Falha: os ladrões levam 25% do conteúdo do cofre\.$/);
    const { formula, meta } = roller.calls[0];
    expect(formula).toBe("1d20");
    expect(meta).toMatchObject({
      kind: "check", checkType: "assault", label: "Grande assalto: 1d20 + Segurança contra CD 15", dc: 15, mode: null,
      context: { great: true, source: "complication" }
    });
    expect(meta.bonusParts).toEqual(computeSecurity(b).parts.map((p) => ({ label: p.label, value: p.value })));
    expect(meta.bonusParts.some((p) => p.label.includes("Fechadura de ferro"))).toBe(true);
  });

  it("[R-EXT-59] Gárgulas de fachada: falha por 5 ou mais leva 10% em vez de 25% (não no grande assalto — D-301)", async () => {
    const b = mkBank({ founder: 1000, city: 2000, staff: [xo("guarda", "gargulas-de-fachada"), xo("tesoureiro", "naga-guardia")] });
    const by5 = await resolveAssault(b, {}, ctxWith([d20For(b, -6)]));
    expect(by5.roll).toMatchObject({ failBy: true, lossPct: 0.1, reducedBy: "Gárgulas de fachada" });
    expect(by5.losses).toMatchObject({ founder: 100, city: 200 });
    expect(by5.events[0].text).toMatch(/levam 10% do conteúdo do cofre \(Gárgulas de fachada: em vez de 25%\)\.$/);
    const by2 = await resolveAssault(b, {}, ctxWith([d20For(b, -2)]));
    expect(by2.roll).toMatchObject({ failBy: false, lossPct: 0.1, reducedBy: null });
    const great = await resolveAssault(b, { great: true }, ctxWith([d20For(b, -6)]));
    expect(great.roll).toMatchObject({ failBy: true, lossPct: 0.25, reducedBy: null });
    // sem Gárgulas (só a Naga): 25%
    const naga = mkBank({ founder: 1000, city: 2000, staff: [xo("tesoureiro", "naga-guardia")] });
    expect((await resolveAssault(naga, {}, ctxWith([d20For(naga, -6)]))).roll.lossPct).toBe(0.25);
  });

  it("[R-EXT-58] Ogro porteiro: uma vez a cada 7 descansos, refaz uma rolagem de assalto", async () => {
    const b = mkBank({ level: 3, founder: 1000, city: 0, rest: 3, staff: [xo("guarda", "ogro-porteiro", { id: "og" })] });
    expect(rerollSources(b).map((s) => s.id)).toEqual(["reroll-extra:og"]);
    const r = await resolveAssault(b, {}, ctxWith([d20For(b, -1)]));
    expect(r.losses).toBeNull();
    expect(r.pending[0].options).toEqual([
      { id: "reroll-extra:og", label: "Rolar novamente (Ogro porteiro, uma vez a cada 7 descansos longos)" },
      { id: "accept", label: "Aceitar o resultado" }
    ]);
    const rr = await applyAssaultReroll(r.bank, { ...r.pending[0].context, rerollBy: "reroll-extra:og" }, ctxWith([20]));
    expect(rr.roll.success).toBe(true);
    expect(rr.bank.cooldowns[ogreRerollKey("og")]).toBe(3);
    expect(rr.events[0]).toMatchObject({ type: "extra-reroll-used", staffId: "og", text: "Ogro porteiro refaz a rolagem de assalto (uma vez a cada 7 descansos longos)." });
    // já usado nesta janela: não oferece; no descanso 7 (nova janela), oferece de novo
    expect(rerollSources(rr.bank)).toEqual([]);
    const used = await resolveAssault(rr.bank, {}, ctxWith([d20For(b, -1)]));
    expect(used.pending).toEqual([]);
    expect(used.losses.founder).toBe(100);
    expect(rerollSources({ ...rr.bank, clock: { rest: 7, openedAtRest: 0 } }).map((s) => s.id)).toEqual(["reroll-extra:og"]);
    expect(await acode(applyAssaultReroll(rr.bank, r.pending[0].context, ctxWith([1])))).toBe("REROLL_UNAVAILABLE");
  });

  it("[R-EXT-58] [R-MOD-17] Mural e Ogro: cada fonte é um uso próprio; a pendência volta se ainda houver outra", async () => {
    const b = mkBank({ level: 3, founder: 1000, city: 0, rest: 3, modules: ["mural-dos-procurados"], staff: [xo("guarda", "ogro-porteiro", { id: "og" })] });
    const r = await resolveAssault(b, {}, ctxWith([d20For(b, -1)]));
    expect(r.pending[0].options.map((o) => o.id)).toEqual(["reroll", "reroll-extra:og", "accept"]);
    // padrão (sem rerollBy): Mural primeiro; falhou de novo → oferece o Ogro
    const first = await applyAssaultReroll(r.bank, r.pending[0].context, ctxWith([d20For(b, -2)]));
    expect(first.events.map((e) => e.type)).toEqual(["module-used", "assault-roll"]);
    expect(first.losses).toBeNull();
    expect(first.pending[0].options.map((o) => o.id)).toEqual(["reroll-extra:og", "accept"]);
    expect(first.pending[0].id).not.toBe(r.pending[0].id);
    const ac = acceptAssaultResult(first.bank, first.pending[0].context);
    expect(ac.losses.founder).toBe(100);
    // reroll: true usa a primeira fonte uma vez e aplica; id da opção escolhe a fonte; id inválido recusa
    const auto = await resolveAssault(b, { reroll: true }, ctxWith([d20For(b, -1), d20For(b, -3)]));
    expect(auto.events.map((e) => e.type).slice(0, 3)).toEqual(["assault-roll", "module-used", "assault-roll"]);
    expect(auto.events[0].text).toMatch(/Mural dos Procurados: rola de novo\.$/);
    expect(auto.pending).toEqual([]);
    expect(auto.losses.founder).toBe(100);
    const ogre = await resolveAssault(b, { reroll: "reroll-extra:og" }, ctxWith([d20For(b, -1), 20]));
    expect(ogre.events[1].type).toBe("extra-reroll-used");
    expect(ogre.bank.cooldowns[moduleCooldownKey("mural-dos-procurados")]).toBeUndefined();
    expect(await acode(resolveAssault(b, { reroll: "reroll-extra:zz" }, ctxWith([d20For(b, -1)])))).toBe("REROLL_UNAVAILABLE");
    expect(await acode(applyAssaultReroll(b, { ...r.pending[0].context, rerollBy: "zz" }, ctxWith([1])))).toBe("REROLL_UNAVAILABLE");
  });

  it("[R-ASS-07] o d6 de assalto aleatório leva a tabela das 6 faces no meta", async () => {
    const roller = metaRoller([4]);
    const r = await randomAssaultCheck(mkBank({ level: 3, rest: 7 }), { roller });
    expect(r.assault).toBe(false);
    const { formula, meta } = roller.calls[0];
    expect(formula).toBe("1d6");
    expect(meta).toMatchObject({ kind: "random-assault", label: "d6 de assalto aleatório", table: { title: "Assalto aleatório (d6)" } });
    expect(meta.table.rows.map((row) => [row.range, row.label])).toEqual([
      [[1, 1], "O banco sofre um assalto"], [[2, 2], "O banco sofre um assalto"], [[3, 3], "Nada acontece"],
      [[4, 4], "Nada acontece"], [[5, 5], "Nada acontece"], [[6, 6], "Nada acontece"]
    ]);
  });
});

describe("G06/B5 — teste de assalto pelo rollCheck e bônus manuais de Segurança", () => {
  it("[R-G06-05] [R-B5-02] acima de +10, as parcelas trazem o \"Limite da Segurança\" negativo e somam a Segurança usada", async () => {
    const b = addManualBonus(mkBank({ defenses: ["fechadura-de-ferro"] }), { name: "Exército do duque", target: "security", value: 15 }).bank;
    const s = computeSecurity(b);
    expect(s).toMatchObject({ total: 10, capped: true });
    const roller = metaRoller([3]);
    const r = await resolveAssault(b, {}, { roller });
    const parts = roller.calls[0].meta.bonusParts;
    expect(parts.find((p) => p.label === "Exército do duque")).toEqual({ label: "Exército do duque", value: 15, manual: true });
    expect(parts.at(-1)).toEqual({ label: "Limite da Segurança (+10)", value: 10 - s.uncapped });
    expect(parts.reduce((t, p) => t + p.value, 0)).toBe(10);
    expect(r.roll).toMatchObject({ d20: 3, security: 10, total: 13, success: true, manual: true, manualBonuses: ["Exército do duque"], mode: null, extraBonus: 0 });
    expect(r.events[0].text).toBe("Assalto: 1d20 (3) + Segurança 10 (bônus manuais: Exército do duque) = 13 contra CD 13. Sucesso: os ladrões fogem de mãos vazias.");
  });

  it("[R-B5-02] vantagem/desvantagem manual de Segurança vale no teste de assalto; bônus na hora soma ao total", async () => {
    const b = addManualBonus(mkBank(), { name: "Cães de caça emprestados", target: "security", mode: "advantage" }).bank;
    const roller = metaRoller([2, 18]);
    const r = await resolveAssault(b, {}, { roller });
    expect(roller.calls[0].meta).toMatchObject({ kind: "check", checkType: "assault", mode: "advantage" });
    expect(r.roll).toMatchObject({ d20: 18, dice: [2, 18], mode: "advantage" });
    expect(r.events[0].text).toMatch(/^Assalto com vantagem: 1d20 \(18\) \+ Segurança \d+ \(bônus manuais: Cães de caça emprestados\)/);
    const extra = await resolveAssault(mkBank(), {}, { roller: async () => ({ total: 10, extraBonus: 2 }) });
    expect(extra.roll).toMatchObject({ d20: 10, extraBonus: 2, total: 12 + sec(mkBank()) });
    expect(extra.events[0].text).toMatch(/\+ 2 \(bônus na hora\) = /);
    const minus = await resolveAssault(mkBank(), {}, { roller: async () => ({ total: 10, extraBonus: -1 }) });
    expect(minus.events[0].text).toMatch(/− 1 \(bônus na hora\) = /);
    const dis = addManualBonus(mkBank(), { name: "Muralha caída", target: "security", mode: "disadvantage" }).bank;
    const d = await resolveAssault(dis, { reroll: false }, { roller: scriptedRoller([18, 2]) });
    expect(d.events[0].text).toMatch(/^Assalto com desvantagem: 1d20 \(2\)/);
  });
});
