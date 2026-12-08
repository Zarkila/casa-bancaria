import { describe, it, expect } from "vitest";
import {
  moduleQuote, buyModule, completeModule, installedModules, moduleOptions, useModule, canRemoteTest,
  offPlaneFraction, moduleCooldownKey
} from "../../scripts/rules/modules.mjs";
import { advanceRest } from "../../scripts/rules/clock.mjs";
import { createBank } from "../../scripts/rules/state.mjs";
import { constructionsOf } from "../../scripts/rules/construction.mjs";
import { defaultCatalog } from "../../scripts/rules/data/index.mjs";

const ARGS = { id: "b", name: "Banco", founderActorId: "a", settlement: "Vila", authorized: true };

function code(fn) {
  try { fn(); } catch (e) { return e.code; }
  return null;
}

/** Banco aberto (abertura no descanso `opened`) num nível, sem obras, com módulos instalados. */
function bankWith({ level = 1, founder = 20000, modules = [], rest = 0, opened = 0 } = {}) {
  const b = createBank(ARGS).bank;
  b.construction = [];
  b.level = level;
  b.clock.rest = rest;
  b.clock.openedAtRest = opened;
  b.funds.founder = founder;
  b.modules = [...modules];
  return b;
}

/** Avança n descansos aplicando as obras de módulo concluídas. */
function rests(bank, n) {
  let b = bank;
  const events = [];
  for (let i = 0; i < n; i++) {
    const r = advanceRest(b);
    b = r.bank;
    events.push(...r.events);
    for (const item of r.completed) {
      const done = completeModule(b, item);
      b = done.bank;
      events.push(...done.events);
    }
  }
  return { bank: b, events };
}

const opt = (list, moduleId) => list.filter((o) => o.moduleId === moduleId);

describe("compra de módulos", () => {
  it("[R-MOD-13] instalar um módulo é uma obra com o custo e os descansos da tabela", () => {
    const b = bankWith({ level: 2, founder: 5000 });
    const r = buyModule(b, "contador-juramentado");
    expect(r.bank.funds.founder).toBe(5000 - 1200);
    expect(r.item).toMatchObject({ kind: "module", targetId: "contador-juramentado", readyAtRest: 3, cost: 1200 });
    expect(r.bank.modules).toEqual([]);
    expect(r.bank.ledger.at(-1)).toMatchObject({ type: "modulo", amount: -1200 });
    expect(b.funds.founder).toBe(5000); // entrada não mutada
    const two = rests(r.bank, 2);
    expect(two.bank.modules).toEqual([]);
    const three = rests(two.bank, 1);
    expect(three.bank.modules).toEqual(["contador-juramentado"]);
    expect(three.events.some((e) => e.type === "module-installed" && e.itemConsumed === null)).toBe(true);
    expect(constructionsOf(three.bank, "module")).toEqual([]);
  });

  it("[R-MOD-13] payOpts null não paga; payOpts externo registra contribuintes", () => {
    const b = bankWith({ founder: 0 });
    const free = buyModule(b, "mural-dos-procurados", undefined, null);
    expect(free.bank.funds.founder).toBe(0);
    expect(free.events.some((e) => e.type === "payment")).toBe(false);
    const ext = buyModule(b, "mural-dos-procurados", undefined, { source: "external" });
    expect(ext.bank.ledger.at(-1)).toMatchObject({ source: "external", amount: -500 });
    expect(code(() => buyModule(b, "mural-dos-procurados"))).toBe("INSUFFICIENT_FUNDS");
  });

  it("[R-MOD-01] exige apenas o nível indicado (nível 0 em montagem vale como 1 — D-156)", () => {
    const founding = createBank(ARGS).bank;
    founding.funds.founder = 10000;
    expect(founding.level).toBe(0);
    expect(moduleQuote(founding, "cobradores-de-dividas").ok).toBe(true);
    const q = moduleQuote(founding, "arauto-da-praca");
    expect(q).toMatchObject({ ok: false, code: "LEVEL_TOO_LOW" });
    expect(q.reason).toContain("1 em montagem");
    expect(code(() => buyModule(founding, "arauto-da-praca"))).toBe("LEVEL_TOO_LOW");
    const l2 = bankWith({ level: 2 });
    expect(moduleQuote(l2, "selo-draconico").reason).toContain("atual: 2");
    expect(moduleQuote(l2, "cobradores-de-dividas").ok).toBe(true); // nível inferior permitido
    expect(moduleQuote(bankWith({ level: 3 }), "abobada-entre-planos").ok).toBe(true);
    expect(code(() => moduleQuote(l2, "nao-existe"))).toBe("UNKNOWN_MODULE");
  });

  it("[R-MOD-01] cada módulo é instalado uma única vez (nem de novo, nem enquanto em obra)", () => {
    const b = bankWith({ modules: ["mural-dos-procurados"] });
    expect(code(() => buyModule(b, "mural-dos-procurados"))).toBe("MODULE_ALREADY_INSTALLED");
    const building = buyModule(bankWith(), "salao-dos-funcionarios").bank;
    expect(code(() => buyModule(building, "salao-dos-funcionarios"))).toBe("MODULE_IN_PROGRESS");
    // módulos são independentes: outro módulo pode ser comprado em paralelo
    expect(buyModule(building, "cobradores-de-dividas").bank.construction).toHaveLength(2);
  });

  it("[R-MOD-14] módulos com item exigido só são instalados com o item confirmado", () => {
    const b = bankWith({ level: 3 });
    expect(code(() => buyModule(b, "balanca-da-verdade"))).toBe("ITEM_REQUIRED");
    expect(code(() => buyModule(b, "selo-draconico", undefined, { source: "vault" }, { itemConfirmed: false }))).toBe("ITEM_REQUIRED");
    expect(code(() => buyModule(b, "abobada-entre-planos"))).toBe("ITEM_REQUIRED");
    const balanca = buyModule(b, "balanca-da-verdade", undefined, { source: "vault" }, { itemConfirmed: true });
    expect(balanca.events.find((e) => e.type === "module-item-confirmed")).toMatchObject({ itemName: "Pena de uma esfinge" });
    // também aceito dentro de payOpts (não vai para o pagamento)
    const selo = buyModule(b, "selo-draconico", undefined, { source: "vault", itemConfirmed: true });
    expect(selo.item.data).toMatchObject({ item: "Escama de um dragão adulto", consumesItem: false });
    expect(selo.bank.ledger.at(-1)).not.toHaveProperty("itemConfirmed");
    const noPay = buyModule(b, "selo-draconico", undefined, null, { itemConfirmed: true });
    expect(noPay.bank.funds.founder).toBe(20000);
    // módulo sem item não precisa de confirmação nem gera o evento
    expect(buyModule(b, "fundo-da-guilda").events.some((e) => e.type === "module-item-confirmed")).toBe(false);
  });

  it("[R-MOD-24] a Bag of Holding da Abóbada é consumida ao concluir (registrado no evento)", () => {
    const b = bankWith({ level: 3 });
    const r = buyModule(b, "abobada-entre-planos", undefined, { source: "vault" }, { itemConfirmed: true });
    expect(r.events.find((e) => e.type === "module-item-confirmed").text).toContain("consumido");
    expect(r.item.data.consumesItem).toBe(true);
    const done = rests(r.bank, 5);
    const ev = done.events.find((e) => e.type === "module-installed");
    expect(ev.itemConsumed).toBe("Bag of Holding");
    expect(ev.text).toContain("Bag of Holding foi consumida");
    expect(done.bank.modules).toEqual(["abobada-entre-planos"]);
  });

  it("[R-MOD-13] completeModule valida a obra", () => {
    const b = bankWith({ modules: ["mural-dos-procurados"] });
    expect(code(() => completeModule(b, { kind: "defense", targetId: "x" }))).toBe("INVALID_CONSTRUCTION");
    expect(code(() => completeModule(b, null))).toBe("INVALID_CONSTRUCTION");
    expect(code(() => completeModule(b, { kind: "module", targetId: "nao-existe" }))).toBe("UNKNOWN_MODULE");
    const queued = buyModule(bankWith(), "cobradores-de-dividas");
    const direct = completeModule(queued.bank, queued.item);
    expect(direct.bank.construction).toEqual([]);
    expect(direct.bank.modules).toEqual(["cobradores-de-dividas"]);
    expect(direct.module.name).toBe("Cobradores de Dívidas");
    expect(code(() => completeModule(b, { id: "m", kind: "module", targetId: "mural-dos-procurados" }))).toBe("MODULE_ALREADY_INSTALLED");
  });
});

describe("recargas", () => {
  it("[R-MOD-02] módulo comum: uma vez a cada 7 descansos (janelas alinhadas à abertura — D-120)", () => {
    let b = bankWith({ modules: ["salao-dos-funcionarios"], opened: 2, rest: 4 });
    const [before] = installedModules(b);
    expect(before).toMatchObject({ rechargeRests: 7, unlimited: false, available: true, nextAvailableAtRest: 4, lastUsedAtRest: null });
    b = useModule(b, { moduleId: "salao-dos-funcionarios", action: "ignore" }).bank;
    expect(b.cooldowns[moduleCooldownKey("salao-dos-funcionarios")]).toBe(4);
    const [after] = installedModules(b);
    expect(after).toMatchObject({ available: false, lastUsedAtRest: 4, nextAvailableAtRest: 9 });
    expect(code(() => useModule(b, { moduleId: "salao-dos-funcionarios", action: "ignore" }))).toBe("MODULE_RECHARGING");
    expect(moduleOptions(b, { type: "revolta", severity: "grave" })).toEqual([]);
    b = rests(b, 4).bank; // rest 8
    expect(installedModules(b)[0].available).toBe(false);
    b = rests(b, 1).bank; // rest 9 = abertura + 7
    expect(installedModules(b)[0]).toMatchObject({ available: true, nextAvailableAtRest: 9 });
  });

  it("[R-MOD-02] antes da abertura módulos com recarga não podem ser usados", () => {
    const b = bankWith({ modules: ["salao-dos-funcionarios", "corvos-mensageiros"] });
    b.clock.openedAtRest = null;
    const list = installedModules(b);
    expect(list[0]).toMatchObject({ available: false, nextAvailableAtRest: null });
    expect(list[1]).toMatchObject({ available: true, unlimited: true });
    try {
      useModule(b, { moduleId: "salao-dos-funcionarios", action: "ignore" });
      throw new Error("deveria falhar");
    } catch (e) {
      expect(e.code).toBe("MODULE_RECHARGING");
      expect(e.message).toContain("ainda não abriu");
    }
  });

  it("[R-MOD-22] Fundo da Guilda recarrega a cada 15 descansos", () => {
    let b = bankWith({ level: 2, modules: ["fundo-da-guilda"], rest: 3 });
    expect(installedModules(b)[0].rechargeRests).toBe(15);
    b = useModule(b, { moduleId: "fundo-da-guilda", action: "halve-loss" }).bank;
    expect(installedModules(b)[0].nextAvailableAtRest).toBe(15);
    b = rests(b, 11).bank; // rest 14
    try {
      useModule(b, { moduleId: "fundo-da-guilda", action: "halve-loss" });
      throw new Error("deveria falhar");
    } catch (e) {
      expect(e.code).toBe("MODULE_RECHARGING");
      expect(e.message).toContain("descanso 15");
    }
    b = rests(b, 1).bank;
    expect(useModule(b, { moduleId: "fundo-da-guilda", action: "halve-loss" }).effect).toEqual({ lossMultiplier: 0.5 });
  });

  it("[R-MOD-02] módulo sem rechargeRests no catálogo usa o padrão de 7", () => {
    const base = defaultCatalog();
    const { rechargeRests, ...rest } = base.modules["salao-dos-funcionarios"];
    void rechargeRests;
    const catalog = { ...base, modules: { ...base.modules, "salao-dos-funcionarios": rest } };
    const b = bankWith({ modules: ["salao-dos-funcionarios"] });
    expect(installedModules(b, { catalog })[0].rechargeRests).toBe(7);
  });

  it("[R-MOD-06] [R-MOD-18] Corvos e Abóbada não têm limite de usos (permanentes)", () => {
    const b = bankWith({ level: 3, modules: ["corvos-mensageiros", "abobada-entre-planos"], rest: 5 });
    const [corvos, abobada] = installedModules(b);
    expect(corvos).toMatchObject({ unlimited: true, available: true, passive: false, rechargeRests: null });
    expect(abobada).toMatchObject({ unlimited: true, available: true, passive: true, item: "Bag of Holding" });
    expect(code(() => useModule(b, { moduleId: "corvos-mensageiros", action: "ignore" }))).toBe("MODULE_NOT_USABLE");
    expect(code(() => useModule(b, { moduleId: "abobada-entre-planos", action: "ignore" }))).toBe("MODULE_NOT_USABLE");
    expect(moduleOptions(b, { type: "assalto", severity: "leve" })).toEqual([]);
  });

  it("[R-MOD-02] módulo sem limite e com ação não grava recarga", () => {
    const base = defaultCatalog();
    const catalog = {
      ...base,
      modules: { ...base.modules, "salao-dos-funcionarios": { ...base.modules["salao-dos-funcionarios"], rechargeRests: null } }
    };
    const b = bankWith({ modules: ["salao-dos-funcionarios"] });
    const r = useModule(b, { moduleId: "salao-dos-funcionarios", action: "ignore" }, { catalog });
    expect(r.bank.cooldowns).toEqual({});
    expect(r.bank).not.toBe(b);
    expect(r.events[0].text).not.toContain("Próximo uso");
  });
});

describe("usos contra complicações", () => {
  it("[R-MOD-15] Cobradores: Calote média vira leve; leve é ignorado; grave não é afetado", () => {
    const b = bankWith({ modules: ["cobradores-de-dividas"] });
    const media = moduleOptions(b, { type: "calote", severity: "media" });
    expect(media).toEqual([{
      moduleId: "cobradores-de-dividas",
      action: "reduce-severity",
      label: expect.stringContaining("Cobradores de Dívidas"),
      result: { severityShift: -1, severity: "leve" }
    }]);
    const leve = moduleOptions(b, { type: "calote", severity: "leve" });
    expect(leve[0].result).toEqual({ severityShift: -1, ignore: true, severity: null });
    expect(moduleOptions(b, { type: "calote", severity: "grave" })).toEqual([]);
    expect(moduleOptions(b, { type: "fiscal", severity: "media" })).toEqual([]);
    const used = useModule(b, { moduleId: "cobradores-de-dividas", action: "reduce-severity", complication: { type: "calote", severity: "leve" } });
    expect(used.effect).toEqual({ severityShift: -1, ignore: true, severity: null });
    expect(used.events[0]).toMatchObject({ type: "module-used", moduleId: "cobradores-de-dividas", action: "reduce-severity" });
    expect(code(() => useModule(b, { moduleId: "cobradores-de-dividas", action: "reduce-severity", complication: { type: "calote", severity: "grave" } }))).toBe("INVALID_MODULE_ACTION");
    expect(useModule(b, { moduleId: "cobradores-de-dividas", action: "reduce-severity" }).effect).toEqual({ severityShift: -1 });
    expect(code(() => useModule(b, { moduleId: "cobradores-de-dividas", action: "ignore" }))).toBe("INVALID_MODULE_ACTION");
  });

  it("[R-MOD-15] redução de gravidade sem exceções no catálogo vale para qualquer grau", () => {
    const base = defaultCatalog();
    const { excludesSeverities, ...effect } = base.modules["cobradores-de-dividas"].effect;
    void excludesSeverities;
    const catalog = { ...base, modules: { ...base.modules, "cobradores-de-dividas": { ...base.modules["cobradores-de-dividas"], effect } } };
    const b = bankWith({ modules: ["cobradores-de-dividas"] });
    expect(moduleOptions(b, { type: "calote", severity: "grave" }, { catalog })[0].result).toEqual({ severityShift: -1, severity: "media" });
  });

  it("[R-MOD-16] Mural: ignora um Assalto leve ou rerrola um teste de assalto — um único uso", () => {
    let b = bankWith({ modules: ["mural-dos-procurados"] });
    expect(moduleOptions(b, { type: "assalto", severity: "leve" })).toEqual([
      expect.objectContaining({ moduleId: "mural-dos-procurados", action: "ignore", result: { ignore: true } })
    ]);
    expect(moduleOptions(b, { type: "assalto", severity: "media" })).toEqual([]);
    expect(moduleOptions(b, { type: "assalto", severity: "grave" })).toEqual([]);
    const roll = moduleOptions(b, { context: "assault-roll" });
    expect(roll).toEqual([expect.objectContaining({ moduleId: "mural-dos-procurados", action: "reroll", result: { reroll: true } })]);
    b = useModule(b, { moduleId: "mural-dos-procurados", action: "reroll", complication: { context: "assault-roll" } }).bank;
    expect(moduleOptions(b, { type: "assalto", severity: "leve" })).toEqual([]);
    expect(code(() => useModule(b, { moduleId: "mural-dos-procurados", action: "ignore" }))).toBe("MODULE_RECHARGING");
    expect(useModule(bankWith({ modules: ["mural-dos-procurados"] }), { moduleId: "mural-dos-procurados", action: "reroll" }).effect).toEqual({ reroll: true });
  });

  it("[R-MOD-17] Salão dos Funcionários: ignora uma Revolta da equipe de qualquer grau", () => {
    const b = bankWith({ modules: ["salao-dos-funcionarios"] });
    for (const severity of ["leve", "media", "grave"]) {
      expect(opt(moduleOptions(b, { type: "revolta", severity }), "salao-dos-funcionarios")).toEqual([
        expect.objectContaining({ action: "ignore", result: { ignore: true } })
      ]);
    }
    expect(moduleOptions(b, { type: "fraude", severity: "leve" })).toEqual([]);
    expect(moduleOptions(b, { context: "assault-roll" })).toEqual([]);
    expect(useModule(b, { moduleId: "salao-dos-funcionarios", action: "ignore", complication: { type: "revolta", severity: "grave" } }).effect).toEqual({ ignore: true });
  });

  it("[R-MOD-19] [R-MOD-20] [R-MOD-21] Contador ignora Fiscal; Arauto ignora Corrida; Balança ignora Fraude", () => {
    const b = bankWith({ level: 2, modules: ["contador-juramentado", "arauto-da-praca", "balanca-da-verdade"] });
    const ids = (comp) => moduleOptions(b, comp).map((o) => `${o.moduleId}:${o.action}`);
    expect(ids({ type: "fiscal", severity: "grave" })).toEqual(["contador-juramentado:ignore"]);
    expect(ids({ type: "corrida", severity: "media" })).toEqual(["arauto-da-praca:ignore"]);
    expect(ids({ type: "fraude", severity: "leve" })).toEqual(["balanca-da-verdade:ignore"]);
    expect(ids({ type: "calote", severity: "leve" })).toEqual([]);
    expect(code(() => useModule(b, { moduleId: "arauto-da-praca", action: "ignore", complication: { type: "fiscal", severity: "leve" } }))).toBe("INVALID_MODULE_ACTION");
  });

  it("[R-MOD-23] Selo Dracônico: ignora um Calote ou um Fiscal (um uso compartilhado)", () => {
    let b = bankWith({ level: 3, modules: ["selo-draconico"] });
    expect(moduleOptions(b, { type: "calote", severity: "grave" })).toEqual([expect.objectContaining({ action: "ignore" })]);
    expect(moduleOptions(b, { type: "fiscal", severity: "leve" })).toEqual([expect.objectContaining({ action: "ignore" })]);
    expect(moduleOptions(b, { type: "corrida", severity: "leve" })).toEqual([]);
    b = useModule(b, { moduleId: "selo-draconico", action: "ignore", complication: { type: "calote", severity: "grave" } }).bank;
    expect(moduleOptions(b, { type: "fiscal", severity: "leve" })).toEqual([]);
  });

  it("[R-MOD-22] Fundo da Guilda: reduz à metade a perda em ouro de qualquer complicação", () => {
    const b = bankWith({ level: 2, modules: ["fundo-da-guilda"] });
    expect(moduleOptions(b, { type: "fiscal", severity: "media", lossAmount: 125 })).toEqual([
      expect.objectContaining({ moduleId: "fundo-da-guilda", action: "halve-loss", result: { lossMultiplier: 0.5, lossAfter: 63 } })
    ]);
    // sem perda em ouro informada: decide pela tabela (D-170)
    for (const [type, severity] of [["calote", "leve"], ["fraude", "leve"], ["assalto", "media"], ["assalto", "grave"], ["revolta", "leve"]]) {
      expect(moduleOptions(b, { type, severity })[0].result).toEqual({ lossMultiplier: 0.5 });
    }
    expect(moduleOptions(b, { type: "assalto", severity: "leve" })).toEqual([]); // só perde progresso
    expect(moduleOptions(b, { type: "calote", severity: "media", lossAmount: 0 })).toEqual([]);
    const used = useModule(b, { moduleId: "fundo-da-guilda", action: "halve-loss", complication: { type: "corrida", severity: "grave", lossAmount: 300 } });
    expect(used.effect).toEqual({ lossMultiplier: 0.5, lossAfter: 150 });
    expect(used.events[0].text).toContain("15 descansos");
    expect(code(() => useModule(b, { moduleId: "fundo-da-guilda", action: "halve-loss", complication: { type: "assalto", severity: "leve" } }))).toBe("INVALID_MODULE_ACTION");
  });

  it("[R-MOD-22] módulos diferentes podem ser combinados na mesma complicação (D-174)", () => {
    const b = bankWith({ level: 3, modules: ["cobradores-de-dividas", "fundo-da-guilda", "selo-draconico", "corvos-mensageiros"] });
    const list = moduleOptions(b, { type: "calote", severity: "media", lossAmount: 100 });
    expect(list.map((o) => `${o.moduleId}:${o.action}`)).toEqual([
      "cobradores-de-dividas:reduce-severity", "fundo-da-guilda:halve-loss", "selo-draconico:ignore"
    ]);
    for (const o of list) expect(o.label.length).toBeGreaterThan(0);
  });

  it("[R-MOD-02] validações de useModule e moduleOptions", () => {
    const b = bankWith({ modules: ["mural-dos-procurados"] });
    expect(code(() => useModule(b, { moduleId: "salao-dos-funcionarios", action: "ignore" }))).toBe("MODULE_NOT_INSTALLED");
    expect(code(() => useModule(b, { moduleId: "nao-existe", action: "ignore" }))).toBe("UNKNOWN_MODULE");
    expect(code(() => useModule(b, undefined))).toBe("UNKNOWN_MODULE");
    expect(code(() => useModule(b, { moduleId: "mural-dos-procurados", action: "halve-loss" }))).toBe("INVALID_MODULE_ACTION");
    expect(code(() => moduleOptions(b, { type: "dragao", severity: "leve" }))).toBe("INVALID_COMPLICATION");
    expect(code(() => moduleOptions(b, { type: "assalto", severity: "pessima" }))).toBe("INVALID_COMPLICATION");
    expect(code(() => moduleOptions(b, { type: "assalto", severity: "leve", context: "outro" }))).toBe("INVALID_COMPLICATION");
    expect(code(() => moduleOptions(b, { type: "assalto", severity: "leve", lossAmount: -1 }))).toBe("INVALID_COMPLICATION");
    expect(code(() => moduleOptions(b, { type: "assalto", severity: "leve", lossAmount: "x" }))).toBe("INVALID_COMPLICATION");
    expect(code(() => moduleOptions(b, { type: "assalto", severity: "leve", lossAmount: Infinity }))).toBe("INVALID_COMPLICATION");
    expect(code(() => moduleOptions(b, undefined))).toBe("INVALID_COMPLICATION");
    expect(code(() => useModule(b, { moduleId: "mural-dos-procurados", action: "ignore", complication: { type: "x" } }))).toBe("INVALID_COMPLICATION");
    expect(code(() => installedModules({ ...b, modules: ["nao-existe"] }))).toBe("UNKNOWN_MODULE");
  });
});

describe("consultas para outras áreas", () => {
  it("[R-MOD-18] Corvos Mensageiros: o fundador pode testar à distância com o próprio bônus", () => {
    expect(canRemoteTest(bankWith())).toBe(false);
    expect(canRemoteTest(bankWith({ modules: ["mural-dos-procurados"] }))).toBe(false);
    const b = bankWith({ modules: ["corvos-mensageiros"] });
    expect(canRemoteTest(b)).toBe(true);
    // sem limite de usos: consultar não gasta nada
    expect(canRemoteTest(b)).toBe(true);
    expect(b.cooldowns).toEqual({});
  });

  it("[R-MOD-24] Abóbada: metade do conteúdo do cofre fica fora do plano; sem limite de usos", () => {
    expect(offPlaneFraction(bankWith())).toBe(0);
    expect(offPlaneFraction(bankWith({ level: 3, modules: ["corvos-mensageiros"] }))).toBe(0);
    const b = bankWith({ level: 3, modules: ["abobada-entre-planos"] });
    expect(offPlaneFraction(b)).toBe(0.5);
    // a fração é limitada a 1 mesmo com módulos personalizados somando mais
    const base = defaultCatalog();
    const catalog = {
      ...base,
      modules: { ...base.modules, "corvos-mensageiros": { ...base.modules["corvos-mensageiros"], effect: { protectedVaultFraction: 0.75 } } }
    };
    expect(offPlaneFraction(bankWith({ level: 3, modules: ["abobada-entre-planos", "corvos-mensageiros"] }), { catalog })).toBe(1);
  });
});
