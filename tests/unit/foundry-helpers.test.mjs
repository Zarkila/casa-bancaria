import { describe, it, expect, vi } from "vitest";
import {
  normalizeCurrency, currencyToCp, cpToPo, poToCp, planDebit, planCredit,
  actorGold, debitGold, creditGold, founderSkillBonus
} from "../../scripts/foundry/actors.mjs";
import { diffBanks, defaultBanksValue, defaultCustomValue } from "../../scripts/foundry/settings.mjs";
import { slugify } from "../../scripts/foundry/storage.mjs";
import { isLongRest, registerRestHandler, getRestHandler } from "../../scripts/foundry/rest-hook.mjs";
import { rollTerms } from "../../scripts/foundry/dice.mjs";
import { lineText } from "../../scripts/foundry/chat.mjs";

const wallet = (o) => ({ pp: 0, gp: 0, ep: 0, sp: 0, cp: 0, ...o });

describe("F14 moedas das fichas (D-230)", () => {
  it("normaliza moedas ausentes, negativas e fracionárias", () => {
    expect(normalizeCurrency({ gp: 3.7, sp: -2, cp: "4" })).toEqual(wallet({ gp: 3, cp: 74 }));
    expect(currencyToCp({ pp: 0.25, gp: 1.5, ep: 0.5, sp: 0.5, cp: 2.9 })).toBe(250 + 150 + 25 + 5 + 2);
    expect(normalizeCurrency(undefined)).toEqual(wallet({}));
  });

  it("converte moedas em po (pp=10, ep=0,5, sp=0,1, cp=0,01)", () => {
    const c = { pp: 2, gp: 3, ep: 1, sp: 4, cp: 7 };
    expect(currencyToCp(c)).toBe(2000 + 300 + 50 + 40 + 7);
    expect(cpToPo(currencyToCp(c))).toBe(23.97);
    expect(poToCp(12.35)).toBe(1235);
    expect(actorGold({ system: { currency: c } })).toBe(23.97);
    expect(actorGold({})).toBe(0);
  });

  it("gasta ouro primeiro e depois platina sem troco", () => {
    expect(planDebit(wallet({ pp: 100, gp: 3500, ep: 2, sp: 5, cp: 7 }), 4000))
      .toEqual(wallet({ pp: 50, gp: 0, ep: 2, sp: 5, cp: 7 }));
  });

  it("fração: quebra uma peça de ouro e devolve troco em prata", () => {
    expect(planDebit(wallet({ gp: 20 }), 12.5)).toEqual(wallet({ gp: 7, sp: 5 }));
  });

  it("sem ouro: usa prata e quebra a platina devolvendo ouro", () => {
    expect(planDebit(wallet({ pp: 1, sp: 30 }), 5)).toEqual(wallet({ gp: 8 }));
  });

  it("usa electro e cobre quando é o que há", () => {
    expect(planDebit(wallet({ ep: 3, cp: 60 }), 1.6)).toEqual(wallet({ ep: 0, cp: 50 }));
  });

  it("não muta a entrada e mantém o total exato", () => {
    const before = wallet({ pp: 3, gp: 1, ep: 1, sp: 1, cp: 1 });
    const copy = { ...before };
    const after = planDebit(before, 17.33);
    expect(before).toEqual(copy);
    expect(currencyToCp(before) - currencyToCp(after)).toBe(1733);
  });

  it("valor zero não muda nada", () => {
    expect(planDebit(wallet({ gp: 5 }), 0)).toEqual(wallet({ gp: 5 }));
  });

  it("falta de dinheiro e valor inválido viram RuleError", () => {
    expect(() => planDebit(wallet({ gp: 1 }), 2)).toThrow(expect.objectContaining({ code: "INSUFFICIENT_FUNDS" }));
    expect(() => planDebit(wallet({ gp: 1 }), -1)).toThrow(expect.objectContaining({ code: "INVALID_AMOUNT" }));
    expect(() => planCredit(wallet({}), Number.NaN)).toThrow(expect.objectContaining({ code: "INVALID_AMOUNT" }));
  });

  it("crédito vai em ouro; frações em prata e cobre", () => {
    expect(planCredit(wallet({ gp: 1, pp: 2 }), 12.35)).toEqual(wallet({ pp: 2, gp: 13, sp: 3, cp: 5 }));
  });

  it("debitGold/creditGold gravam system.currency na ficha", async () => {
    const actor = { system: { currency: wallet({ gp: 10 }) }, update: vi.fn(async () => {}) };
    const out = await debitGold(actor, 4);
    expect(out.after).toEqual(wallet({ gp: 6 }));
    expect(actor.update).toHaveBeenCalledWith({ "system.currency": wallet({ gp: 6 }) });
    const inn = await creditGold(actor, 2.5);
    expect(inn.after).toEqual(wallet({ gp: 12, sp: 5 }));
  });

  it("bônus da perícia vem de system.skills[abrev].total", () => {
    const actor = { system: { skills: { inv: { total: 7 }, his: {} } } };
    expect(founderSkillBonus(actor, "inv")).toBe(7);
    expect(founderSkillBonus(actor, "his")).toBe(0);
    expect(() => founderSkillBonus(actor, "xyz")).toThrow(expect.objectContaining({ code: "UNKNOWN_SKILL" }));
  });

  it("[R-B1-05] perícia com outro atributo: total − mod do atributo da perícia + mod do escolhido", () => {
    const actor = { system: {
      skills: { itm: { total: 7, ability: "cha" } },
      abilities: { cha: { mod: 3 }, int: { mod: -1 }, str: {} }
    } };
    expect(founderSkillBonus(actor, "itm")).toBe(7);
    expect(founderSkillBonus(actor, "itm", "cha")).toBe(7);
    expect(founderSkillBonus(actor, "itm", "int")).toBe(3);
    expect(founderSkillBonus(actor, "itm", "str")).toBe(4);
    expect(founderSkillBonus({ system: { skills: { itm: { total: 2 } } } }, "itm", "int")).toBe(2);
  });

  it("[R-B1-05] com a ficha dnd5e, usa o cálculo do sistema para a perícia com outro atributo", () => {
    const prep = vi.fn((skill, { ability }) => ({ total: ability === "int" ? 5 : NaN }));
    const actor = { _prepareSkill: prep, system: {
      skills: { itm: { total: 7, ability: "cha" } },
      abilities: { cha: { mod: 3 }, int: { mod: -1 }, str: { mod: 0 } }
    } };
    expect(founderSkillBonus(actor, "itm")).toBe(7);
    expect(prep).not.toHaveBeenCalled();
    expect(founderSkillBonus(actor, "itm", "int")).toBe(5);
    expect(prep).toHaveBeenCalledWith("itm", { ability: "int" });
    expect(founderSkillBonus(actor, "itm", "str")).toBe(4);
  });
});

describe("F14 auxiliares da camada Foundry", () => {
  it("valores padrão das settings", () => {
    expect(defaultBanksValue()).toEqual({ schemaVersion: 1, banks: {} });
    expect(defaultCustomValue()).toEqual({ extraordinary: [], businesses: [], clients: [] });
  });

  it("diffBanks acha bancos novos, alterados e apagados", () => {
    const first = diffBanks(new Map(), { a: { n: 1 }, b: { n: 2 } });
    expect(first.changes.map((c) => c.id)).toEqual(["a", "b"]);
    const second = diffBanks(first.snapshot, { a: { n: 1 }, c: { n: 3 } });
    expect(second.changes).toEqual([
      { id: "c", bank: { n: 3 }, deleted: false },
      { id: "b", bank: null, deleted: true }
    ]);
    expect(diffBanks(second.snapshot, undefined).changes.every((c) => c.deleted)).toBe(true);
  });

  it("slugify gera id kebab-case sem acento", () => {
    expect(slugify("Banco do Pôrto — Ação!")).toBe("banco-do-porto-acao");
    expect(slugify("  ")).toBe("banco");
    expect(slugify(undefined)).toBe("banco");
  });

  it("isLongRest reconhece o resultado do dnd5e", () => {
    expect(isLongRest({ longRest: true })).toBe(true);
    expect(isLongRest({ type: "long" })).toBe(true);
    expect(isLongRest(undefined, { type: "long" })).toBe(true);
    expect(isLongRest({ type: "short", longRest: false }, { type: "long" })).toBe(false);
    expect(isLongRest(undefined, undefined)).toBe(false);
  });

  it("registerRestHandler guarda e remove o motor", () => {
    const fn = async () => 1;
    registerRestHandler(fn);
    expect(getRestHandler()).toBe(fn);
    registerRestHandler(null);
    expect(getRestHandler()).toBe(null);
    expect(() => registerRestHandler(42)).toThrow();
  });

  it("rollTerms resume os dados ativos", () => {
    const roll = { dice: [{ faces: 20, results: [{ result: 3, active: false }, { result: 17, active: true }] }] };
    expect(rollTerms(roll)).toEqual([{ faces: 20, results: [17] }]);
    expect(rollTerms(undefined)).toEqual([]);
  });

  it("lineText aceita texto ou evento", () => {
    expect(lineText("oi")).toBe("oi");
    expect(lineText({ text: "evento" })).toBe("evento");
    expect(lineText({})).toBe("");
    expect(lineText(null)).toBe("");
  });
});
