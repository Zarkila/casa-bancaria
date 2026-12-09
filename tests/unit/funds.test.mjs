import { describe, it, expect } from "vitest";
import {
  vaultCapacity, vaultContents, freeSpace, pay, receive, makeRoom, depositToVault, withdrawFromVault, addItem, removeItem
} from "../../scripts/rules/funds.mjs";
import { blankBank } from "../../scripts/rules/state.mjs";

function code(fn) {
  try { fn(); } catch (e) { return e.code; }
  return null;
}

function bankWith(over = {}) {
  const b = blankBank();
  Object.assign(b, { id: "b", name: "B", founderActorId: "actor-1", authorized: true }, over);
  return b;
}

describe("funds — capacidade e conteúdo", () => {
  it("[R-COF-15] capacidade pelo tamanho: arca 3.000, armário 20.000, câmara sem limite", () => {
    expect(vaultCapacity(bankWith())).toBe(3000); // v1.1: arca até 3.000 po (era 2.000)
    expect(vaultCapacity(bankWith({ vault: { material: "pedra", size: "armario", enchantments: [] } }))).toBe(20000);
    expect(vaultCapacity(bankWith({ vault: { material: "pedra", size: "camara", enchantments: [] } }))).toBe(Infinity);
    expect(code(() => vaultCapacity(bankWith({ vault: { material: "pedra", size: "baú", enchantments: [] } })))).toBe(
      "UNKNOWN_VAULT_SIZE"
    );
  });
  it("[R-COF-15] [R-COF-25] conteúdo soma tudo (exposto a assalto), mas só cidade + clientes ocupam a capacidade", () => {
    const bank = bankWith({
      funds: { founder: 100, items: [{ id: "i", name: "Rubi", value: 50 }] },
      deposits: { city: 1000, debt: 0 },
      clients: [{ id: "c1", clientId: "x", amount: 200 }, { id: "c2", clientId: "reliquia" }]
    });
    expect(vaultContents(bank)).toEqual({ founder: 100, items: 50, cityDeposits: 1000, clients: 200, limited: 1200, total: 1350 });
    expect(freeSpace(bank)).toBe(1800); // 3.000 − (1.000 + 200): ouro e gemas do fundador não ocupam espaço
    const rich = bankWith({ funds: { founder: 50000, items: [{ id: "c", name: "Coroa", value: 9000 }] } });
    expect(freeSpace(rich)).toBe(3000);
    expect(vaultContents(rich).total).toBe(59000);
  });
  it("[R-COF-15] espaço livre nunca é negativo", () => {
    expect(freeSpace(bankWith({ deposits: { city: 3500, debt: 0 } }))).toBe(0);
  });
});

describe("funds — pagar", () => {
  it("[R-REQ-10] paga do saldo do fundador no cofre e lança no ledger", () => {
    const bank = bankWith({ funds: { founder: 500, items: [] } });
    const r = pay(bank, 200, { reason: "Teste" });
    expect(r.bank.funds.founder).toBe(300);
    expect(bank.funds.founder).toBe(500);
    expect(r.bank.ledger).toEqual([
      { rest: 0, type: "pagamento", amount: -200, source: "vault", text: "Teste: 200 po pagos do saldo no cofre." }
    ]);
    expect(r.events[0]).toMatchObject({ type: "payment", amount: 200, source: "vault" });
    expect(r.pending).toEqual([]);
    expect(pay(bank, 500).bank.funds.founder).toBe(0);
  });
  it("[R-REQ-10] saldo insuficiente no cofre", () => {
    expect(code(() => pay(bankWith({ funds: { founder: 10, items: [] } }), 11))).toBe("INSUFFICIENT_FUNDS");
  });
  it("[R-REQ-06] pagamento externo com aliados dividindo o custo", () => {
    const contributors = [{ actorId: "actor-1", amount: 60 }, { actorId: "aliado", amount: 40 }];
    const r = pay(bankWith(), 100, { source: "external", type: "obra", reason: "Muro", contributors });
    expect(r.bank.funds.founder).toBe(0);
    expect(r.bank.ledger[0]).toEqual({
      rest: 0, type: "obra", amount: -100, source: "external", contributors,
      text: "Muro: 100 po pagos das fichas do fundador e aliados."
    });
    expect(pay(bankWith(), 100, { source: "external" }).bank.ledger[0].contributors).toBeUndefined();
    expect(code(() => pay(bankWith(), 100, { source: "external", contributors: [{ actorId: "a", amount: 1 }] }))).toBe(
      "CONTRIBUTIONS_MISMATCH"
    );
  });
  it("valores e origens inválidos", () => {
    expect(code(() => pay(bankWith(), -1))).toBe("INVALID_AMOUNT");
    expect(code(() => pay(bankWith(), Infinity))).toBe("INVALID_AMOUNT");
    expect(code(() => pay(bankWith(), "10"))).toBe("INVALID_AMOUNT");
    expect(code(() => pay(bankWith(), 0, { source: "ficha" }))).toBe("INVALID_SOURCE");
  });
});

describe("funds — receber", () => {
  it("[R-REQ-10] receita entra no saldo do fundador", () => {
    const r = receive(bankWith(), 300, { reason: "Lucro", type: "lucro" });
    expect(r.bank.funds.founder).toBe(300);
    expect(r.kept).toBe(300);
    expect(r.overflow).toBe(0);
    expect(r.events.map((e) => e.type)).toEqual(["receipt"]);
    expect(r.bank.ledger[0]).toMatchObject({ type: "lucro", amount: 300, source: "vault" });
    expect(receive(bankWith(), 1).bank.ledger[0].type).toBe("receita");
  });
  it("[R-COF-15] cofre cheio de depósitos: a receita do fundador entra toda no cofre (nada vai para a ficha)", () => {
    const bank = bankWith({ deposits: { city: 3000, debt: 0 } }); // arca de 3.000 cheia
    const r = receive(bank, 500);
    expect(r.kept).toBe(500);
    expect(r.overflow).toBe(0);
    expect(r.bank.funds.founder).toBe(500);
    expect(r.events.map((e) => e.type)).toEqual(["receipt"]);
    expect(r.bank.ledger).toHaveLength(1);
    const zero = receive(bank, 0);
    expect(zero).toMatchObject({ kept: 0, overflow: 0, events: [] });
    expect(zero.bank.ledger).toEqual([]);
  });
  it("[R-COF-15] makeRoom (compatibilidade): não tira ouro do fundador; informa só o que falta para depósitos", () => {
    const bank = bankWith({ funds: { founder: 2500, items: [{ id: "g", name: "Gema", value: 300 }] }, deposits: { city: 2000, debt: 0 } });
    const r = makeRoom(bank, 1500); // espaço para depósitos: 3.000 − 2.000 = 1.000
    expect(r).toMatchObject({ overflow: 0, shortfall: 500, events: [], pending: [] });
    expect(r.bank).toEqual(bank);
    expect(r.bank).not.toBe(bank);
    expect(makeRoom(bank, 1000)).toMatchObject({ overflow: 0, shortfall: 0 });
    expect(code(() => makeRoom(bank, -1))).toBe("INVALID_AMOUNT");
  });
  it("[R-DEP-19] a renda não vira depósito e o ouro do fundador no cofre não rende", async () => {
    const { depositIncome } = await import("../../scripts/rules/deposits.mjs");
    const base = bankWith({ level: 1, clock: { rest: 0, openedAtRest: 0 }, deposits: { city: 2000, debt: 0 } });
    const r = receive(base, 100, { reason: "Renda dos depósitos da cidade", type: "renda-depositos" });
    expect(r.bank.deposits.city).toBe(2000);
    expect(r.bank.funds.founder).toBe(100);
    const rich = bankWith({ ...base, funds: { founder: 100000, items: [] } });
    expect(depositIncome(rich)).toBe(depositIncome(base));
  });
});

describe("funds — transferências com a ficha", () => {
  it("[R-REQ-10] [R-NIV-08] fundador e aliados guardam moedas no cofre", () => {
    const contributors = [{ actorId: "actor-1", amount: 100 }, { actorId: "aliado", amount: 50 }];
    const r = depositToVault(bankWith(), 150, { contributors });
    expect(r.bank.funds.founder).toBe(150);
    expect(r.bank.ledger[0]).toMatchObject({ type: "deposito-fundador", amount: 150, source: "external", contributors });
    expect(r.events[0].type).toBe("vault-deposit");
    expect(depositToVault(bankWith(), 10).bank.ledger[0].contributors).toBeUndefined();
    expect(code(() => depositToVault(bankWith(), 10, { contributors: [] }))).toBe("CONTRIBUTIONS_MISMATCH");
  });
  it("[R-COF-15] o fundador guarda qualquer quantidade, mesmo com o cofre cheio de depósitos", () => {
    const full = bankWith({ deposits: { city: 3000, debt: 0 } });
    expect(depositToVault(full, 50000).bank.funds.founder).toBe(50000);
    expect(freeSpace(depositToVault(full, 50000).bank)).toBe(0);
  });
  it("[R-REQ-10] saque do cofre para a ficha", () => {
    const bank = bankWith({ funds: { founder: 300, items: [] } });
    const r = withdrawFromVault(bank, 100);
    expect(r.bank.funds.founder).toBe(200);
    expect(r.bank.ledger[0]).toMatchObject({ type: "saque-fundador", amount: -100, source: "vault", actorId: "actor-1" });
    expect(withdrawFromVault(bank, 100, { actorId: "aliado" }).events[0].actorId).toBe("aliado");
    expect(code(() => withdrawFromVault(bank, 301))).toBe("INSUFFICIENT_FUNDS");
  });
});

describe("funds — gemas e objetos", () => {
  it("[R-COF-25] [R-NIV-08] gemas e objetos têm nome e valor e NÃO contam na capacidade (D-310)", () => {
    const r = addItem(bankWith(), { name: "Rubi", value: 500 });
    expect(r.item).toEqual({ id: "item", name: "Rubi", value: 500 });
    expect(vaultContents(r.bank).items).toBe(500);
    expect(freeSpace(r.bank)).toBe(3000);
    const r2 = addItem(r.bank, { name: "Relíquia sob custódia", value: 0 });
    expect(r2.item.id).toBe("item-2");
    expect(addItem(r.bank, { id: "coroa", name: "Coroa", value: 1 }).item.id).toBe("coroa");
    expect(r.events[0].type).toBe("item-added");
  });
  it("[R-COF-25] item de qualquer valor entra, mesmo com o cofre cheio de depósitos; item inválido é recusado", () => {
    const full = bankWith({ deposits: { city: 3000, debt: 0 } });
    expect(addItem(full, { name: "Estátua", value: 30000 }).bank.funds.items).toHaveLength(1);
    expect(code(() => addItem(bankWith(), { name: " ", value: 1 }))).toBe("INVALID_ITEM");
    expect(code(() => addItem(bankWith(), null))).toBe("INVALID_ITEM");
    expect(code(() => addItem(bankWith(), { name: "X", value: -5 }))).toBe("INVALID_AMOUNT");
  });
  it("removeItem retira o item do cofre", () => {
    const { bank } = addItem(bankWith(), { id: "rubi", name: "Rubi", value: 500 });
    const r = removeItem(bank, "rubi");
    expect(r.item.name).toBe("Rubi");
    expect(r.bank.funds.items).toEqual([]);
    expect(r.events[0].type).toBe("item-removed");
    expect(code(() => removeItem(bank, "nada"))).toBe("NOT_FOUND");
  });
});

describe("funds — correções da revisão F02", () => {
  it("[R-COF-15] receber com o cofre cheio de depósitos não lança linha de 0 po nem transbordo no histórico", async () => {
    const { createBank } = await import("../../scripts/rules/state.mjs");
    const { bank } = createBank({ id: "b", name: "B", founderActorId: "a", settlement: "V", authorized: true });
    const full = { ...bank, level: 1, deposits: { ...bank.deposits, city: 3000 } }; // arca de 3.000 cheia
    const r = receive(full, 300, { reason: "Lucro" });
    expect(r.kept).toBe(300);
    expect(r.overflow).toBe(0);
    expect(r.bank.ledger.filter(e => e.amount === 0 || e.type === "overflow")).toEqual([]);
    expect(r.events.map(e => e.type)).toEqual(["receipt"]);
  });
});
