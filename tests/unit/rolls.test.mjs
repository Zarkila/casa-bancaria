import { describe, it, expect } from "vitest";
import { rollCheck, combineMode, ROLL_MODES } from "../../scripts/rules/rolls.mjs";
import { scriptedRoller } from "./helpers.mjs";

async function acode(p) {
  try { await p; } catch (e) { return e.code; }
  return null;
}

/** Roller que devolve respostas prontas e guarda (fórmula, meta). */
function metaRoller(responses) {
  const queue = [...responses];
  const calls = [];
  const roller = async (formula, meta) => {
    calls.push({ formula, meta });
    return queue.shift();
  };
  roller.calls = calls;
  return roller;
}

describe("rolls — contrato de rolagem v2 (G05/G06)", () => {
  it("[R-SUS-10] combineMode: vantagem e desvantagem se anulam", () => {
    expect(ROLL_MODES).toEqual(["advantage", "disadvantage"]);
    expect(combineMode(true, false)).toBe("advantage");
    expect(combineMode(false, true)).toBe("disadvantage");
    expect(combineMode(true, true)).toBeNull();
    expect(combineMode(false, false)).toBeNull();
  });

  it("[R-SUS-10] teste simples: meta descreve a rolagem; total, margem e sucesso", async () => {
    const roller = metaRoller([{ total: 12 }]);
    const r = await rollCheck({ roller }, {
      checkType: "investigation", label: "Investigar", dc: 15, bonusParts: [{ label: "Fundador", value: 4 }],
      secret: true, context: { caseId: "c" }
    });
    expect(r).toEqual({
      dice: [12], die: 12, bonus: 4, extraBonus: 0, total: 16, dc: 15, margin: 1, success: true, mode: null,
      parts: [{ label: "Fundador", value: 4 }]
    });
    expect(roller.calls).toEqual([{
      formula: "1d20",
      meta: { kind: "check", checkType: "investigation", label: "Investigar", secret: true, dc: 15, bonusParts: [{ label: "Fundador", value: 4 }], mode: null, modeSources: { advantage: false, disadvantage: false }, context: { caseId: "c" } }
    }]);
  });

  it("[R-SUS-10] vantagem/desvantagem pedem um segundo d20 quando a resposta não traz os dados", async () => {
    const adv = await rollCheck({ roller: scriptedRoller([5, 17]) }, { label: "x", dc: 10, mode: "advantage" });
    expect(adv).toMatchObject({ dice: [5, 17], die: 17, total: 17, margin: 7, success: true, mode: "advantage" });
    const roller = metaRoller([{ total: 15 }, { total: 3 }]);
    const dis = await rollCheck({ roller }, { label: "y", dc: 10, mode: "disadvantage" });
    expect(dis).toMatchObject({ die: 3, success: false, margin: -7 });
    expect(roller.calls[0].meta).toMatchObject({ kind: "check", checkType: null });
    expect(roller.calls[1].meta).toMatchObject({ second: true, label: "y (segundo d20)", mode: "disadvantage" });
  });

  it("[R-SUS-10] a interface pode resolver os dados, mudar o modo e dar bônus na hora; parcelas manuais", async () => {
    const roller = metaRoller([{ total: 4, dice: [4, 19], mode: "advantage", extraBonus: 2 }]);
    const r = await rollCheck({ roller }, {
      label: "z", dc: 20, bonusParts: [{ label: "A", value: 1 }], extraBonusParts: [{ label: "Mestre", value: 1 }], mode: null
    });
    expect(r).toMatchObject({ dice: [4, 19], die: 19, bonus: 2, extraBonus: 2, total: 23, mode: "advantage" });
    expect(r.parts).toEqual([{ label: "A", value: 1 }, { label: "Mestre", value: 1, manual: true }]);
    const two = await rollCheck({ roller: metaRoller([{ total: 8, dice: [8, 2] }]) }, { label: "w", bonusParts: [{ value: 1, manual: true }] });
    expect(two).toMatchObject({ die: 8, dc: null, margin: null, success: null, extraBonus: 0 });
    expect(two.parts).toEqual([{ label: "Bônus", value: 1, manual: true }]);
    const off = await rollCheck({ roller: metaRoller([{ total: 6, mode: null }, { total: 9 }]) }, { label: "v", dc: 9, mode: "advantage" });
    expect(off).toMatchObject({ dice: [6, 9], mode: "advantage", success: true });
    const nul = await rollCheck({ roller: metaRoller([{ total: 6 }]) }, { label: "u", dc: 6, bonusParts: null, extraBonusParts: undefined });
    expect(nul.bonus).toBe(0);
  });

  it("[R-SUS-10] ajustes somam às fontes obrigatórias, inclusive quando elas já se anulavam", async () => {
    const roller = metaRoller([{ total: 6, advantage: true, extraBonus: 2 }]);
    const result = await rollCheck({ roller }, { label: "a", dc: 8, mode: "disadvantage" });
    expect(result).toMatchObject({ dice: [6], mode: null, total: 8 });
    expect(roller.calls[0].meta.modeSources).toEqual({ advantage: false, disadvantage: true });
    const both = metaRoller([{ total: 7, advantage: true }]);
    expect(await rollCheck({ roller: both }, {
      label: "b", modeSources: { advantage: true, disadvantage: true }
    })).toMatchObject({ dice: [7], mode: null });
    expect(both.calls[0].meta.modeSources).toEqual({ advantage: true, disadvantage: true });
    const added = metaRoller([{ total: 9, disadvantage: true }, { total: 4 }]);
    expect(await rollCheck({ roller: added }, { label: "c" })).toMatchObject({ dice: [9, 4], die: 4, mode: "disadvantage" });
  });

  it("[R-SUS-10] erros: modo, bônus e d20 inválidos", async () => {
    const r = () => ({ roller: metaRoller([{ total: 5 }, { total: 5 }]) });
    expect(await acode(rollCheck(r(), { label: "x", mode: "dobro" }))).toBe("INVALID_MODE");
    expect(await acode(rollCheck(r(), { label: "x", bonusParts: 3 }))).toBe("INVALID_BONUS");
    expect(await acode(rollCheck(r(), { label: "x", bonusParts: [{ label: "a", value: "2" }] }))).toBe("INVALID_BONUS");
    expect(await acode(rollCheck(r(), { label: "x", bonusParts: [null] }))).toBe("INVALID_BONUS");
    expect(await acode(rollCheck({ roller: metaRoller([{ total: "x" }]) }, { label: "x" }))).toBe("INVALID_ROLL");
    expect(await acode(rollCheck({ roller: metaRoller([{ total: 3, mode: "x" }]) }, { label: "x" }))).toBe("INVALID_MODE");
  });
});
