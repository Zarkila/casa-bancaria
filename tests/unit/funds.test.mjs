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
    expect(vaultCapacity(bankWith())).toBe(3000); // v1.1: arca até 3.000 po (era 2.000); a G02 tira o ouro do fundador do limite
    expect(vaultCapacity(bankWith({ vault: { material: "pedra", size: "armario", enchantments: [] } }))).toBe(20000);
    expect(vaultCapacity(bankWith({ vault: { material: "pedra", size: "camara", enchantments: [] } }))).toBe(Infinity);
    expect(code(() => vaultCapacity(bankWith({ vault: { material: "pedra", size: "baú", enchantments: [] } })))).toBe(
      "UNKNOWN_VAULT_SIZE"
    );
  });
  it("[R-COF-25] conteúdo soma fundador, itens pelo valor, depósitos da cidade e clientes", () => {
    const bank = bankWith({
      funds: { founder: 100, items: [{ id: "i", name: "Rubi", value: 50 }] },
      deposits: { city: 1000, debt: 0 },
      clients: [{ id: "c1", clientId: "x", amount: 200 }, { id: "c2", clientId: "reliquia" }]
    });
    expect(vaultContents(bank)).toEqual({ founder: 100, items: 50, cityDeposits: 1000, clients: 200, total: 1350 });
    expect(freeSpace(bank)).toBe(1650); // 3.000 − 1.350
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
  it("[R-COF-26] cofre cheio: o ouro do fundador que não cabe vai para a ficha, com aviso", () => {
    const bank = bankWith({ deposits: { city: 2800, debt: 0 } }); // arca de 3.000: sobram 200
    const r = receive(bank, 500);
    expect(r.kept).toBe(200);
    expect(r.overflow).toBe(300);
    expect(r.bank.funds.founder).toBe(200);
    expect(r.events[1]).toMatchObject({ type: "overflow", amount: 300 });
    expect(r.bank.ledger[1]).toMatchObject({ type: "overflow", amount: 300, source: "external" });
  });
  it("[R-COF-26] depósitos da cidade/clientes têm prioridade: makeRoom tira ouro do fundador", () => {
    // arca de 3.000 (v1.1): 2.500 + 300 = 2.800 → sobram 200
    const bank = bankWith({ funds: { founder: 2500, items: [{ id: "g", name: "Gema", value: 300 }] } });
    const r = makeRoom(bank, 1000);
    expect(r.overflow).toBe(800);
    expect(r.shortfall).toBe(0);
    expect(r.bank.funds.founder).toBe(1700);
    expect(r.events[0]).toMatchObject({ type: "overflow", amount: 800 });
    expect(r.bank.ledger[0]).toMatchObject({ type: "overflow", amount: -800, source: "vault" });
    const tight = makeRoom(bank, 3000); // faltam 2.800: sai todo o ouro (2.500), a gema fica
    expect(tight.overflow).toBe(2500);
    expect(tight.shortfall).toBe(300);
    const roomy = makeRoom(bank, 100);
    expect(roomy).toMatchObject({ overflow: 0, shortfall: 0, events: [] });
    expect(roomy.bank.ledger).toEqual([]);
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
  it("[R-COF-15] depósito não pode exceder a capacidade", () => {
    expect(code(() => depositToVault(bankWith(), 3001))).toBe("VAULT_FULL");
    expect(depositToVault(bankWith(), 3000).bank.funds.founder).toBe(3000);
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
  it("[R-COF-25] [R-NIV-08] gemas e objetos têm nome e valor e contam na capacidade", () => {
    const r = addItem(bankWith(), { name: "Rubi", value: 500 });
    expect(r.item).toEqual({ id: "item", name: "Rubi", value: 500 });
    expect(vaultContents(r.bank).items).toBe(500);
    expect(freeSpace(r.bank)).toBe(2500);
    const r2 = addItem(r.bank, { name: "Relíquia sob custódia", value: 0 });
    expect(r2.item.id).toBe("item-2");
    expect(addItem(r.bank, { id: "coroa", name: "Coroa", value: 1 }).item.id).toBe("coroa");
    expect(r.events[0].type).toBe("item-added");
  });
  it("[R-COF-15] item que não cabe no cofre é recusado", () => {
    expect(code(() => addItem(bankWith(), { name: "Estátua", value: 3001 }))).toBe("VAULT_FULL");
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
  it("[R-COF-26] receber com o cofre cheio não lança linha de 0 po no histórico (D-18)", async () => {
    const { createBank } = await import("../../scripts/rules/state.mjs");
    const { receive } = await import("../../scripts/rules/funds.mjs");
    const { bank } = createBank({ id: "b", name: "B", founderActorId: "a", settlement: "V", authorized: true });
    const full = { ...bank, level: 1, deposits: { ...bank.deposits, city: 3000 } }; // arca de 3.000 cheia
    const r = receive(full, 300, { reason: "Lucro" });
    expect(r.kept).toBe(0);
    expect(r.overflow).toBe(300);
    expect(r.bank.ledger.filter(e => e.amount === 0)).toEqual([]);
    expect(r.events.map(e => e.type)).toEqual(["overflow"]);
  });
});
