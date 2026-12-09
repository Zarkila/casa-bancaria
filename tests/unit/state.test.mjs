import { describe, it, expect } from "vitest";
import {
  SCHEMA_VERSION, withDefaults, uniqueId, blankBank, createBank, assertOneBankPerFounder, migrateBank, validateBank
} from "../../scripts/rules/state.mjs";
import { defaultCatalog } from "../../scripts/rules/data/index.mjs";

const ARGS = {
  id: "banco-1",
  name: "Casa Dourada",
  founderActorId: "actor-1",
  founderName: "Tobias",
  settlement: "Vila Ribeira",
  authorized: true
};

function code(fn) {
  try { fn(); } catch (e) { return e.code; }
  return null;
}

describe("state — contexto e ids", () => {
  it("withDefaults usa defaultCatalog quando falta catálogo e preserva o existente", () => {
    expect(withDefaults().catalog.levels[1].cost).toBe(4000);
    expect(withDefaults({ x: 1 }).x).toBe(1);
    const catalog = defaultCatalog();
    const ctx = { catalog };
    expect(withDefaults(ctx)).toBe(ctx);
  });
  it("uniqueId evita colisões", () => {
    expect(uniqueId([], "a")).toBe("a");
    expect(uniqueId(["a"], "a")).toBe("a-2");
    expect(uniqueId(["a", "a-2"], "a")).toBe("a-3");
  });
});

describe("state — createBank", () => {
  it("[R-REQ-02] exige autorização da autoridade local", () => {
    expect(code(() => createBank({ ...ARGS, authorized: false }))).toBe("NOT_AUTHORIZED");
    expect(code(() => createBank({ ...ARGS, authorized: "sim" }))).toBe("NOT_AUTHORIZED");
    expect(code(() => createBank({ ...ARGS, settlement: " " }))).toBe("INVALID_BANK");
  });
  it("campos obrigatórios", () => {
    expect(code(() => createBank({ ...ARGS, id: "" }))).toBe("INVALID_BANK");
    expect(code(() => createBank({ ...ARGS, name: undefined }))).toBe("INVALID_BANK");
    expect(code(() => createBank(undefined))).toBe("INVALID_BANK");
  });
  it("[R-REQ-01] é preciso ter o ouro da fundação (custo do nível 1)", () => {
    expect(code(() => createBank({ ...ARGS, available: 3999 }))).toBe("INSUFFICIENT_FUNDS");
    expect(createBank({ ...ARGS, available: 4000 }).bank.ledger[0].amount).toBe(-4000);
  });
  it("[R-REQ-01] a fundação é paga por fora do cofre e lançada no ledger", () => {
    const { bank, events, pending } = createBank(ARGS);
    expect(bank.ledger).toHaveLength(1);
    expect(bank.ledger[0]).toMatchObject({
      rest: 0, type: "fundacao", amount: -4000, source: "external",
      contributors: [{ actorId: "actor-1", amount: 4000 }]
    });
    expect(bank.funds.founder).toBe(0);
    expect(events.map((e) => e.type)).toEqual(["bank-founded", "payment", "construction-started"]);
    expect(pending).toEqual([]);
  });
  it("[R-REQ-06] aliados podem dividir os custos da fundação", () => {
    const contributors = [{ actorId: "actor-1", amount: 2500 }, { actorId: "aliado", amount: 1500 }];
    const { bank } = createBank({ ...ARGS, contributors });
    expect(bank.ledger[0].contributors).toEqual(contributors);
    expect(code(() => createBank({ ...ARGS, contributors: [{ actorId: "a", amount: 100 }] }))).toBe(
      "CONTRIBUTIONS_MISMATCH"
    );
  });
  it("[R-REQ-07] cria o banco com todos os campos canônicos, nível 0 e obra do nível 1 (5 descansos)", () => {
    const { bank } = createBank(ARGS);
    expect(Object.keys(bank).sort()).toEqual(Object.keys(blankBank()).sort());
    expect(bank).toMatchObject({
      schemaVersion: SCHEMA_VERSION, id: "banco-1", name: "Casa Dourada", founderActorId: "actor-1",
      founderName: "Tobias", settlement: "Vila Ribeira", authorized: true, level: 0, founderPresent: false,
      clock: { rest: 0, openedAtRest: null }, deposits: { city: 0, debt: 0 }, overdraft: 0,
      dishonest: ["mercadoria-sem-procedencia"], defenses: [], modules: []
    });
    expect(bank.construction).toEqual([
      { id: "level-1", kind: "level", targetId: 1, readyAtRest: 5, cost: 4000, data: { name: "Casa de Câmbio" } }
    ]);
    expect(validateBank(bank)).toEqual({ ok: true, errors: [] });
    expect(createBank({ ...ARGS, founderName: undefined }).bank.founderName).toBe("");
  });
  it("[R-NIV-07] a Casa de Câmbio inclui uma arca de carvalho reforçado", () => {
    const { bank } = createBank(ARGS);
    expect(bank.vault).toEqual({ material: "carvalho-reforcado", size: "arca", enchantments: [], credit: null });
  });
  it("[R-COF-29] o banco nasce sem crédito de cofre incluso; banco antigo sem o campo é lido como sem crédito", () => {
    expect(blankBank().vault.credit).toBeNull();
    const { bank } = createBank(ARGS);
    const old = { ...bank, vault: { material: "carvalho-reforcado", size: "arca", enchantments: [] } };
    expect(validateBank(old).ok).toBe(true);
    expect(validateBank({ ...bank, vault: { ...bank.vault, credit: { size: "armario", value: 200 } } }).ok).toBe(true);
    expect(validateBank({ ...bank, vault: { ...bank.vault, credit: { size: "", value: 200 } } }).errors).toEqual(["vault.credit inválido"]);
    expect(validateBank({ ...bank, vault: { ...bank.vault, credit: { size: "armario", value: -1 } } }).errors).toEqual(["vault.credit inválido"]);
    expect(migrateBank({ id: "b", name: "B", founderActorId: "a" }).vault.credit).toBeNull();
  });
  it("[R-NIV-07] sem cofre incluso no catálogo, usa o cofre inicial das regras", () => {
    const base = defaultCatalog();
    const catalog = { ...base, levels: { ...base.levels, 1: { ...base.levels[1], includedVault: null } },
      vaultRules: { ...base.vaultRules, startingVault: { material: "pedra", size: "arca" } } };
    expect(createBank(ARGS, { catalog }).bank.vault.material).toBe("pedra");
  });
});

describe("state — um banco por fundador", () => {
  it("[R-REQ-05] cada personagem pode manter apenas uma casa bancária", () => {
    const { bank } = createBank(ARGS);
    expect(code(() => assertOneBankPerFounder([bank], "actor-1"))).toBe("ONE_BANK_PER_FOUNDER");
    expect(code(() => assertOneBankPerFounder({ [bank.id]: bank }, "actor-1"))).toBe("ONE_BANK_PER_FOUNDER");
    expect(() => assertOneBankPerFounder({ [bank.id]: bank }, "actor-2")).not.toThrow();
    expect(() => assertOneBankPerFounder(undefined, "actor-2")).not.toThrow();
    expect(() => assertOneBankPerFounder([null], "actor-2")).not.toThrow();
  });
});

describe("state — migração e validação", () => {
  it("migrateBank completa campos faltantes de versões antigas sem mutar a entrada", () => {
    const old = { id: "b", name: "B", founderActorId: "a", clock: { rest: 3 }, funds: { founder: 10 } };
    const migrated = migrateBank(old);
    expect(old.schemaVersion).toBeUndefined();
    expect(migrated.schemaVersion).toBe(1);
    expect(migrated.clock).toEqual({ rest: 3, openedAtRest: null });
    expect(migrated.funds).toEqual({ founder: 10, items: [] });
    expect(migrated.deposits).toEqual({ city: 0, debt: 0 });
    expect(migrated.vault.size).toBe("arca");
    expect(migrated.staff).toEqual([]);
  });
  it("migrateBank mantém a versão atual e recusa versão futura", () => {
    const { bank } = createBank(ARGS);
    expect(migrateBank(bank)).toEqual(bank);
    expect(code(() => migrateBank({ ...bank, schemaVersion: 99 }))).toBe("SCHEMA_TOO_NEW");
  });
  it("validateBank aponta erros de forma", () => {
    expect(validateBank(null)).toEqual({ ok: false, errors: ["o banco não é um objeto"] });
    const { errors } = validateBank({});
    expect(errors).toContain("schemaVersion diferente da atual");
    expect(errors).toContain("id vazio");
    expect(errors).toContain("level fora de 0..3");
    expect(errors).toContain("clock.rest inválido");
    expect(errors).toContain("vault inválido");
    expect(errors).toContain("funds.founder inválido");
    expect(errors).toContain("funds.items não é lista");
    expect(errors).toContain("deposits inválido");
    expect(errors).toContain("staff não é lista");
    expect(errors).toContain("cooldowns inválido");
    expect(errors).toContain("overdraft inválido");
    expect(errors).toContain("clock.openedAtRest inválido");
    const { bank } = createBank(ARGS);
    const bad = {
      ...bank, level: 4, clock: { rest: 1, openedAtRest: -1 }, vault: { material: "x", size: "" },
      deposits: { city: 1, debt: -1 }, cooldowns: null
    };
    expect(validateBank(bad).errors).toEqual([
      "level fora de 0..3", "clock.openedAtRest inválido", "vault inválido", "deposits inválido", "cooldowns inválido"
    ]);
    expect(validateBank({ ...bank, level: 1.5 }).ok).toBe(false);
  });
});
