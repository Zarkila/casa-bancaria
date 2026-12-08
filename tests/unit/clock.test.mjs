import { describe, it, expect } from "vitest";
import {
  advanceRest, isOpen, cyclesDue, isCycleBoundary, canUse, markUsed, addEffect, removeEffect, activeEffects, hasEffect
} from "../../scripts/rules/clock.mjs";
import { createBank } from "../../scripts/rules/state.mjs";
import { startConstruction } from "../../scripts/rules/construction.mjs";

const ARGS = { id: "b", name: "Banco", founderActorId: "a", settlement: "Vila", authorized: true };

function code(fn) {
  try { fn(); } catch (e) { return e.code; }
  return null;
}

function rests(bank, n) {
  let b = bank;
  for (let i = 0; i < n; i++) b = advanceRest(b).bank;
  return b;
}

function opened(rest, openedAtRest) {
  const { bank } = createBank(ARGS);
  return { ...bank, clock: { rest, openedAtRest } };
}

describe("clock — descansos longos", () => {
  it("[R-REQ-03] os prazos são medidos em descansos longos do fundador", () => {
    const { bank } = createBank(ARGS);
    const r = advanceRest(bank);
    expect(r.bank.clock.rest).toBe(1);
    expect(bank.clock.rest).toBe(0);
    expect(r.events[0]).toMatchObject({ type: "rest-advanced", rest: 1 });
    expect(r.completed).toEqual([]);
    expect(r.pending).toEqual([]);
    const b4 = rests(bank, 4);
    expect(b4.construction).toHaveLength(1);
    const r5 = advanceRest(b4);
    expect(r5.completed.map((c) => c.id)).toEqual(["level-1"]);
    expect(r5.bank.construction).toEqual([]);
    expect(r5.events[1]).toMatchObject({ type: "construction-completed", text: "Obra concluída: Nível (Casa de Câmbio)." });
  });
  it("[R-REQ-04] obras avançam mesmo com o fundador longe (presença não altera o prazo)", () => {
    const { bank } = createBank(ARGS);
    const away = rests({ ...bank, founderPresent: false }, 5);
    const present = rests({ ...bank, founderPresent: true }, 5);
    expect(away.construction).toEqual([]);
    expect(present.construction).toEqual([]);
    expect(advanceRest(rests({ ...bank, founderPresent: false }, 4)).completed.map((c) => c.id)).toEqual(["level-1"]);
  });
  it("[R-REQ-08] obras em paralelo terminam no mesmo descanso se o prazo coincidir", () => {
    const { bank } = createBank(ARGS);
    const b = startConstruction(bank, { kind: "defense", targetId: "mastins", rests: 5 }).bank;
    const b2 = startConstruction(b, { kind: "module", targetId: "x", rests: 2 }).bank;
    const at2 = advanceRest(advanceRest(b2).bank);
    expect(at2.completed.map((c) => c.id)).toEqual(["module-x"]);
    const at5 = rests(at2.bank, 3);
    expect(at5.construction).toEqual([]);
  });
});

describe("clock — ciclos a partir da abertura", () => {
  it("[R-REQ-09] antes da abertura não há ciclos", () => {
    const bank = opened(14, null);
    expect(isOpen(bank)).toBe(false);
    expect(cyclesDue(bank, 7)).toBe(0);
    expect(isCycleBoundary(bank, 7)).toBe(false);
    expect(canUse(bank, "carta", 7)).toBe(false);
  });
  it("[R-REQ-09] ciclos de 7 e 15 contam a partir do descanso de abertura", () => {
    expect(isOpen(opened(5, 5))).toBe(true);
    expect(cyclesDue(opened(5, 5), 7)).toBe(0);
    expect(isCycleBoundary(opened(5, 5), 7)).toBe(false);
    expect(isCycleBoundary(opened(11, 5), 7)).toBe(false);
    expect(isCycleBoundary(opened(12, 5), 7)).toBe(true);
    expect(cyclesDue(opened(12, 5), 7)).toBe(1);
    expect(cyclesDue(opened(18, 5), 7)).toBe(1);
    expect(isCycleBoundary(opened(19, 5), 7)).toBe(true);
    expect(isCycleBoundary(opened(20, 5), 15)).toBe(true);
    expect(cyclesDue(opened(35, 5), 15)).toBe(2);
  });
  it("período inválido", () => {
    expect(code(() => cyclesDue(opened(1, 0), 0))).toBe("INVALID_PERIOD");
    expect(code(() => isCycleBoundary(opened(1, 0), 1.5))).toBe("INVALID_PERIOD");
    expect(code(() => canUse(opened(1, 0), "k", "7"))).toBe("INVALID_PERIOD");
  });
});

describe("clock — recargas", () => {
  it("[R-REQ-09] recargas de 7 são janelas alinhadas à abertura (D-120)", () => {
    const bank = opened(6, 5);
    expect(canUse(bank, "carta", 7)).toBe(true);
    const used = markUsed(bank, "carta");
    expect(used.cooldowns).toEqual({ carta: 6 });
    expect(bank.cooldowns).toEqual({});
    expect(canUse(used, "carta", 7)).toBe(false);
    expect(canUse({ ...used, clock: { rest: 11, openedAtRest: 5 } }, "carta", 7)).toBe(false);
    expect(canUse({ ...used, clock: { rest: 12, openedAtRest: 5 } }, "carta", 7)).toBe(true);
    expect(canUse({ ...bank, cooldowns: { carta: null } }, "carta", 7)).toBe(true);
  });
  it("period null = sem limite", () => {
    expect(canUse(markUsed(opened(0, null), "x"), "x", null)).toBe(true);
  });
});

describe("clock — efeitos temporários", () => {
  it("[R-REQ-03] untilRest é inclusivo: o efeito vale até o descanso indicado (D-121)", () => {
    let bank = opened(0, null);
    bank = addEffect(bank, { kind: "panico", untilRest: 2, data: { name: "Pânico" } });
    bank = addEffect(bank, { kind: "panico", untilRest: 1 });
    bank = addEffect(bank, { id: "fixo", kind: "aviso" });
    expect(bank.effects.map((e) => e.id)).toEqual(["panico", "panico-2", "fixo"]);
    expect(bank.effects[2]).toEqual({ id: "fixo", kind: "aviso", untilRest: null, data: {} });
    expect(activeEffects(bank)).toHaveLength(3);
    const r1 = advanceRest(bank);
    expect(activeEffects(r1.bank, "panico")).toHaveLength(2);
    const r2 = advanceRest(r1.bank);
    expect(r2.bank.effects.map((e) => e.id)).toEqual(["panico", "fixo"]);
    expect(r2.events[1]).toMatchObject({ type: "effect-expired", text: "Efeito encerrado: panico." });
    expect(hasEffect(r2.bank, "panico")).toBe(true);
    const r3 = advanceRest(r2.bank);
    expect(r3.events[1].text).toBe("Efeito encerrado: Pânico.");
    expect(hasEffect(r3.bank, "panico")).toBe(false);
    expect(hasEffect(r3.bank, "aviso")).toBe(true);
    // efeito vencido ainda na lista (ex.: adicionado com prazo passado) não conta como ativo
    const stale = addEffect(r3.bank, { kind: "velho", untilRest: 0 });
    expect(hasEffect(stale, "velho")).toBe(false);
  });
  it("removeEffect e validações", () => {
    const bank = addEffect(opened(0, null), { id: "e", kind: "k" });
    expect(removeEffect(bank, "e").effects).toEqual([]);
    expect(code(() => removeEffect(bank, "x"))).toBe("NOT_FOUND");
    expect(code(() => addEffect(bank, {}))).toBe("INVALID_EFFECT");
    expect(code(() => addEffect(bank, null))).toBe("INVALID_EFFECT");
    expect(code(() => addEffect(bank, { kind: "k", untilRest: 1.5 }))).toBe("INVALID_EFFECT");
  });
});
