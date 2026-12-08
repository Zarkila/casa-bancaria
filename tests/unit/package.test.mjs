import { describe, it, expect } from "vitest";
import { buildManifest } from "../../tools/package.mjs";

describe("empacotamento", () => {
  it("manifest aponta para a última release e download para o zip da versão", () => {
    const m = buildManifest({ id: "casa-bancaria", version: "0.0.0" }, "1.2.3", "Zarkila/casa-bancaria");
    expect(m.version).toBe("1.2.3");
    expect(m.manifest).toBe("https://github.com/Zarkila/casa-bancaria/releases/latest/download/module.json");
    expect(m.download).toBe("https://github.com/Zarkila/casa-bancaria/releases/download/v1.2.3/module.zip");
  });
  it("rejeita versão inválida", () => {
    expect(() => buildManifest({}, "v1")).toThrow();
  });
});
