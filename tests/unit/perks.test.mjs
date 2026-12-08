import { describe, it, expect } from "vitest";
import {
  CREDIT_LETTER, OVERDRAFT, creditLetterStatus, issueCreditLetter, overdraftStatus, overdraftWithdraw,
  applyToOverdraft, repayOverdraft
} from "../../scripts/rules/perks.mjs";
import { blankBank } from "../../scripts/rules/state.mjs";
import { defaultCatalog } from "../../scripts/rules/data/index.mjs";
import { receive } from "../../scripts/rules/funds.mjs";

function code(fn) {
  try { fn(); } catch (e) { return e.code; }
  return null;
}

/** Banco aberto no descanso 10, nível dado, no descanso `rest`. */
function bankAt({ level = 2, rest = 10, founder = 5000, openedAtRest = 10, size = "armario", ...over } = {}) {
  const b = blankBank();
  Object.assign(b, {
    id: "b1", name: "Banco do Porto", founderActorId: "actor-1", founderName: "Aldo", settlement: "Porto",
    authorized: true, level
  }, over);
  b.clock = { rest, openedAtRest };
  b.funds = { founder, items: [] };
  b.vault = { material: "pedra", size, enchantments: [] };
  return b;
}

describe("perks — carta de crédito", () => {
  it("[R-NIV-09] Casa Bancária emite carta de até 1.000 po, descontada do saldo do fundador", () => {
    const bank = bankAt({ founder: 1500 });
    const before = structuredClone(bank);
    const r = issueCreditLetter(bank, { amount: 1000, beneficiary: "  Guilda dos Mercadores " });
    expect(bank).toEqual(before);
    expect(r.bank.funds.founder).toBe(500);
    expect(r.bank.cooldowns[CREDIT_LETTER]).toBe(10);
    expect(r.letter).toEqual({
      id: "carta-b1-10", amount: 1000, beneficiary: "Guilda dos Mercadores", issuedAtRest: 10,
      bankId: "b1", bankName: "Banco do Porto", founderName: "Aldo", settlement: "Porto"
    });
    expect(r.pending).toEqual([]);
    expect(r.events).toHaveLength(1);
    expect(r.events[0]).toMatchObject({ type: "credit-letter-issued", amount: 1000, letter: r.letter });
    expect(r.events[0].text).toContain("a Guilda dos Mercadores");
    expect(r.bank.ledger.at(-1)).toMatchObject({ type: "carta-de-credito", amount: -1000, source: "vault" });
  });

  it("[R-NIV-09] carta sem beneficiário é ao portador", () => {
    const r = issueCreditLetter(bankAt(), { amount: 250 }, { catalog: defaultCatalog() });
    expect(r.letter.beneficiary).toBeNull();
    expect(r.events[0].text).toContain("ao portador");
    expect(issueCreditLetter(bankAt(), { amount: 10, beneficiary: null }).letter.beneficiary).toBeNull();
  });

  it("[R-NIV-09] valor acima de 1.000 po, inválido ou maior que o saldo é recusado", () => {
    expect(code(() => issueCreditLetter(bankAt(), { amount: 1001 }))).toBe("AMOUNT_ABOVE_LIMIT");
    expect(code(() => issueCreditLetter(bankAt(), { amount: 0 }))).toBe("INVALID_AMOUNT");
    expect(code(() => issueCreditLetter(bankAt(), { amount: -5 }))).toBe("INVALID_AMOUNT");
    expect(code(() => issueCreditLetter(bankAt(), { amount: "10" }))).toBe("INVALID_AMOUNT");
    expect(code(() => issueCreditLetter(bankAt(), { amount: Infinity }))).toBe("INVALID_AMOUNT");
    expect(code(() => issueCreditLetter(bankAt()))).toBe("INVALID_AMOUNT");
    expect(code(() => issueCreditLetter(bankAt({ founder: 300 }), { amount: 400 }))).toBe("INSUFFICIENT_FUNDS");
    expect(code(() => issueCreditLetter(bankAt(), { amount: 10, beneficiary: "  " }))).toBe("INVALID_BENEFICIARY");
    expect(code(() => issueCreditLetter(bankAt(), { amount: 10, beneficiary: 5 }))).toBe("INVALID_BENEFICIARY");
  });

  it("[R-NIV-09] exige nível 2 concluído e banco aberto", () => {
    expect(code(() => issueCreditLetter(bankAt({ level: 1 }), { amount: 10 }))).toBe("LEVEL_TOO_LOW");
    expect(code(() => issueCreditLetter(bankAt({ openedAtRest: null }), { amount: 10 }))).toBe("NOT_OPEN");
    expect(creditLetterStatus(bankAt({ level: 1 }))).toMatchObject({ available: false, reason: "LEVEL_TOO_LOW", nextAtRest: null, maxNow: 0 });
    expect(creditLetterStatus(bankAt({ openedAtRest: null }))).toMatchObject({ available: false, reason: "NOT_OPEN" });
  });

  it("[R-NIV-09] uma vez a cada 7 descansos longos, em janelas alinhadas à abertura (D-120)", () => {
    const first = issueCreditLetter(bankAt({ rest: 12 }), { amount: 100 }).bank;
    expect(code(() => issueCreditLetter(first, { amount: 100 }))).toBe("PERK_COOLDOWN");
    expect(creditLetterStatus(first)).toMatchObject({
      available: false, reason: "PERK_COOLDOWN", nextAtRest: 17, lastUsedAtRest: 12, maxNow: 0
    });
    const at16 = structuredClone(first);
    at16.clock.rest = 16;
    expect(code(() => issueCreditLetter(at16, { amount: 100 }))).toBe("PERK_COOLDOWN");
    const at17 = structuredClone(first);
    at17.clock.rest = 17;
    expect(creditLetterStatus(at17)).toMatchObject({ available: true, reason: null, nextAtRest: 17 });
    expect(issueCreditLetter(at17, { amount: 100 }).bank.funds.founder).toBe(4800);
  });

  it("[R-NIV-09] status mostra limite atual pelo saldo e indisponível sem saldo", () => {
    expect(creditLetterStatus(bankAt({ founder: 600 }))).toEqual({
      perkId: CREDIT_LETTER, name: "Carta de crédito", minLevel: 2, maxAmount: 1000, everyRests: 7,
      lastUsedAtRest: null, nextAtRest: 10, available: true, reason: null, balance: 600, maxNow: 600
    });
    expect(creditLetterStatus(bankAt({ founder: 5000 })).maxNow).toBe(1000);
    expect(creditLetterStatus(bankAt({ founder: 0 }))).toMatchObject({ available: false, reason: "INSUFFICIENT_FUNDS", maxNow: 0 });
  });

  it("[R-NIV-14] Grande Banco mantém a carta de crédito (cumulativo)", () => {
    const r = issueCreditLetter(bankAt({ level: 3 }), { amount: 1000 });
    expect(r.bank.funds.founder).toBe(4000);
    expect(creditLetterStatus(bankAt({ level: 3 })).available).toBe(true);
    // Carta e saque têm recargas independentes.
    const both = overdraftWithdraw(r.bank, { amount: 5000 }).bank;
    expect(both.overdraft).toBe(1000);
  });
});

describe("perks — saque além do saldo", () => {
  it("[R-NIV-11] Grande Banco saca o saldo e até 3.000 po além dele; o excesso vira dívida", () => {
    const bank = bankAt({ level: 3, founder: 1200 });
    const before = structuredClone(bank);
    const r = overdraftWithdraw(bank, { amount: 4200 });
    expect(bank).toEqual(before);
    expect(r.fromBalance).toBe(1200);
    expect(r.debt).toBe(3000);
    expect(r.bank.funds.founder).toBe(0);
    expect(r.bank.overdraft).toBe(3000);
    expect(r.bank.cooldowns[OVERDRAFT]).toBe(10);
    expect(r.pending).toEqual([]);
    expect(r.events).toEqual([expect.objectContaining({
      type: "overdraft-withdrawn", amount: 4200, fromBalance: 1200, debt: 3000, actorId: "actor-1"
    })]);
    expect(r.bank.ledger.slice(-2)).toEqual([
      expect.objectContaining({ type: OVERDRAFT, amount: -1200, source: "vault", actorId: "actor-1" }),
      expect.objectContaining({ type: OVERDRAFT, amount: -3000, source: "overdraft" })
    ]);
  });

  it("[R-NIV-11] com saldo zero só lança a dívida; actorId pode ser informado", () => {
    const r = overdraftWithdraw(bankAt({ level: 3, founder: 0 }), { amount: 500, actorId: "ally" });
    expect(r.fromBalance).toBe(0);
    expect(r.bank.overdraft).toBe(500);
    expect(r.bank.ledger).toHaveLength(1);
    expect(r.events[0].actorId).toBe("ally");
  });

  it("[R-NIV-11] limites: acima de saldo + 3.000, dentro do saldo, valor inválido", () => {
    const bank = bankAt({ level: 3, founder: 100 });
    expect(code(() => overdraftWithdraw(bank, { amount: 3101 }))).toBe("AMOUNT_ABOVE_LIMIT");
    expect(code(() => overdraftWithdraw(bank, { amount: 100 }))).toBe("WITHIN_BALANCE");
    expect(code(() => overdraftWithdraw(bank, { amount: 0 }))).toBe("INVALID_AMOUNT");
    expect(code(() => overdraftWithdraw(bank))).toBe("INVALID_AMOUNT");
    expect(overdraftWithdraw(bank, { amount: 3100 }).debt).toBe(3000);
  });

  it("[R-NIV-11] exige nível 3 concluído e banco aberto", () => {
    expect(code(() => overdraftWithdraw(bankAt({ level: 2 }), { amount: 6000 }))).toBe("LEVEL_TOO_LOW");
    expect(code(() => overdraftWithdraw(bankAt({ level: 3, openedAtRest: null }), { amount: 6000 }))).toBe("NOT_OPEN");
    expect(overdraftStatus(bankAt({ level: 2 }))).toMatchObject({ available: false, reason: "LEVEL_TOO_LOW", maxNow: 0 });
  });

  it("[R-NIV-11] uma vez a cada 15 descansos longos (janelas desde a abertura)", () => {
    const used = overdraftWithdraw(bankAt({ level: 3, rest: 20, founder: 0 }), { amount: 100 }).bank;
    const paid = applyToOverdraft(used, 100).bank;
    expect(paid.overdraft).toBe(0);
    expect(code(() => overdraftWithdraw(paid, { amount: 100 }))).toBe("PERK_COOLDOWN");
    expect(overdraftStatus(paid)).toMatchObject({ available: false, reason: "PERK_COOLDOWN", nextAtRest: 25, maxNow: 0 });
    const later = structuredClone(paid);
    later.clock.rest = 25;
    expect(overdraftStatus(later)).toMatchObject({ available: true, reason: null, nextAtRest: 25, maxNow: 3000, debt: 0 });
    expect(overdraftWithdraw(later, { amount: 100 }).bank.overdraft).toBe(100);
  });

  it("[R-NIV-11] não pode sacar de novo com dívida em aberto (D-183)", () => {
    const used = overdraftWithdraw(bankAt({ level: 3, founder: 0 }), { amount: 1000 }).bank;
    const later = structuredClone(used);
    later.clock.rest = 25;
    expect(overdraftStatus(later)).toMatchObject({ available: false, reason: "OVERDRAFT_OUTSTANDING", debt: 1000, maxNow: 0 });
    expect(code(() => overdraftWithdraw(later, { amount: 100 }))).toBe("OVERDRAFT_OUTSTANDING");
  });

  it("[R-NIV-11] status mostra saldo + limite", () => {
    expect(overdraftStatus(bankAt({ level: 3, founder: 700 }))).toEqual({
      perkId: OVERDRAFT, name: "Saque além do saldo", minLevel: 3, maxAmount: 3000, everyRests: 15,
      lastUsedAtRest: null, nextAtRest: 10, available: true, reason: null, debt: 0, balance: 700, maxNow: 3700
    });
  });
});

describe("perks — quitação do saque", () => {
  const indebted = () => overdraftWithdraw(bankAt({ level: 3, founder: 0 }), { amount: 3000 }).bank;

  it("[R-NIV-12] lucro de negócio quita a dívida primeiro; o resto vai para o fundador", () => {
    const bank = indebted();
    const before = structuredClone(bank);
    const r = applyToOverdraft(bank, 1000, { reason: "Lucro do negócio" });
    expect(bank).toEqual(before);
    expect(r.applied).toBe(1000);
    expect(r.remaining).toBe(0);
    expect(r.bank.overdraft).toBe(2000);
    expect(r.events[0]).toMatchObject({ type: "overdraft-repaid", amount: 1000, remainingDebt: 2000, reason: "Lucro do negócio" });
    expect(r.events[0].text).toContain("faltam 2000 po");
    expect(r.bank.ledger.at(-1)).toMatchObject({ type: "quitacao-saque", amount: 1000, source: "overdraft" });

    const done = applyToOverdraft(r.bank, 2500, { reason: "Renda dos depósitos" });
    expect(done.applied).toBe(2000);
    expect(done.remaining).toBe(500);
    expect(done.bank.overdraft).toBe(0);
    expect(done.events[0].text).toContain("saque quitado");
    const got = receive(done.bank, done.remaining, { reason: "Renda dos depósitos" });
    expect(got.bank.funds.founder).toBe(500);
  });

  it("[R-NIV-12] sem dívida, o valor passa inteiro; valor zero ou inválido", () => {
    const r = applyToOverdraft(bankAt(), 300);
    expect(r).toMatchObject({ applied: 0, remaining: 300, events: [], pending: [] });
    expect(applyToOverdraft(indebted(), 0)).toMatchObject({ applied: 0, remaining: 0, events: [] });
    expect(applyToOverdraft(indebted(), 10).events[0].reason).toBe("Lucro");
    expect(code(() => applyToOverdraft(bankAt(), -1))).toBe("INVALID_AMOUNT");
    expect(code(() => applyToOverdraft(bankAt(), NaN))).toBe("INVALID_AMOUNT");
    expect(code(() => applyToOverdraft(bankAt(), undefined))).toBe("INVALID_AMOUNT");
  });

  it("[R-NIV-12] quitação voluntária do saldo no cofre ou das fichas", () => {
    const bank = indebted();
    bank.funds.founder = 1000;
    const r = repayOverdraft(bank, 1000);
    expect(r.bank.funds.founder).toBe(0);
    expect(r.bank.overdraft).toBe(2000);
    expect(r.events.map((e) => e.type)).toEqual(["payment", "overdraft-repaid"]);
    expect(r.events[1].text).toContain("faltam 2000 po");
    expect(r.bank.ledger.at(-1)).toMatchObject({ type: "quitacao-saque", amount: -1000, source: "vault" });

    const ext = repayOverdraft(r.bank, 2000, undefined, {
      source: "external", contributors: [{ actorId: "actor-1", amount: 2000 }], reason: "Pagamento da dívida"
    });
    expect(ext.bank.overdraft).toBe(0);
    expect(ext.events[1]).toMatchObject({ amount: 2000, remainingDebt: 0, reason: "Pagamento da dívida" });
    expect(ext.events[1].text).toContain("quitado");
  });

  it("[R-NIV-12] quitação voluntária: erros", () => {
    expect(code(() => repayOverdraft(bankAt(), 10))).toBe("NO_OVERDRAFT");
    expect(code(() => repayOverdraft(indebted(), 3001))).toBe("EXCEEDS_DEBT");
    expect(code(() => repayOverdraft(indebted(), 0))).toBe("INVALID_AMOUNT");
    expect(code(() => repayOverdraft(indebted(), 10))).toBe("INSUFFICIENT_FUNDS");
  });
});
