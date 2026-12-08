import { describe, it, expect } from "vitest";
import { RuleError, clone, roundPo } from "../../scripts/rules/util.mjs";

describe("util", () => {
  it("[D-17] arredonda para o po inteiro mais próximo, .5 para cima", () => {
    expect(roundPo(22.5)).toBe(23);
    expect(roundPo(21.4)).toBe(21);
    expect(roundPo(0)).toBe(0);
  });
  it("clone não compartilha referências", () => {
    const a = { x: [1] }; const b = clone(a); b.x.push(2);
    expect(a.x).toEqual([1]);
  });
  it("RuleError guarda o código", () => {
    const e = new RuleError("X", "msg");
    expect(e).toBeInstanceOf(Error); expect(e.code).toBe("X"); expect(e.message).toBe("msg");
  });
});
