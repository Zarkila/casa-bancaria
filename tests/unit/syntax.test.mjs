import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/** Todos os .mjs de uma pasta (recursivo). */
function mjsFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? mjsFiles(p) : e.name.endsWith(".mjs") ? [p] : [];
  });
}

// Os arquivos da camada Foundry não são importados pelos testes unitários: um erro de sintaxe neles
// impediria o módulo inteiro de carregar e só apareceria no E2E.
describe("sintaxe dos arquivos do módulo", () => {
  const files = mjsFiles(path.resolve("scripts"));
  it.each(files.map((f) => [path.relative(process.cwd(), f)]))("%s compila", (file) => {
    expect(() => execFileSync(process.execPath, ["--check", file], { stdio: "pipe" })).not.toThrow();
  });
});
