// Garante que cada regra de docs/regras-rastreio.md, das funcionalidades já concluídas
// (tests/unit/rastreio-features.json), é citada como "[R-ID]" em algum teste unitário.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..", "..");
const UNIT = join(ROOT, "tests", "unit");

/** Lê as linhas da tabela do rastreio: [{ id, rule, page, feature }]. */
export function parseRastreio(markdown) {
  const rows = [];
  for (const line of markdown.split("\n")) {
    const m = line.match(/^\|\s*(R-[A-Z][A-Z0-9]*-\d{2})\s*\|(.*)\|\s*([^|]*?)\s*\|\s*([FG]\d{2}|B\d{1,2})\s*\|\s*$/);
    if (m) rows.push({ id: m[1], rule: m[2].trim(), page: m[3], feature: m[4] });
  }
  return rows;
}

const rows = parseRastreio(readFileSync(join(ROOT, "docs", "regras-rastreio.md"), "utf8"));
const features = JSON.parse(readFileSync(join(UNIT, "rastreio-features.json"), "utf8"));
const testText = readdirSync(UNIT)
  .filter((f) => f.endsWith(".test.mjs"))
  .map((f) => readFileSync(join(UNIT, f), "utf8"))
  .join("\n");

describe("rastreio das regras", () => {
  it("a lista de rastreio foi lida e tem formato válido", () => {
    expect(rows.length).toBeGreaterThan(100);
    for (const r of rows) {
      expect(r.rule.length).toBeGreaterThan(0);
      expect(r.page.length).toBeGreaterThan(0);
    }
    expect(Array.isArray(features)).toBe(true);
    for (const f of features) expect(f).toMatch(/^([FG]\d{2}|B\d{1,2})$/);
  });

  it("nenhum R-ID duplicado", () => {
    const seen = new Set();
    const dup = rows.filter((r) => (seen.has(r.id) ? true : (seen.add(r.id), false))).map((r) => r.id);
    expect(dup).toEqual([]);
  });

  it("todo R-ID das funcionalidades concluídas aparece em algum teste", () => {
    const missing = rows
      .filter((r) => features.includes(r.feature))
      .filter((r) => !testText.includes(`[${r.id}]`))
      .map((r) => `${r.id} (${r.feature})`);
    expect(missing).toEqual([]);
  });

  it("parseRastreio ignora linhas que não são regras", () => {
    const md = "| R-ID | Regra | Página | Funcionalidade |\n|---|---|---|---|\n| R-ABC-01 | x \\| y | 3 | F01 |\n" +
      "| R-ABC-02 | nova | 7 | G05 |\n| R-ABC-03 | removida (só ID e motivo) |\n| R-B1-01 | pedido | pedido v1.1 | B1 |\ntexto";
    expect(parseRastreio(md)).toEqual([
      { id: "R-ABC-01", rule: "x \\| y", page: "3", feature: "F01" },
      { id: "R-ABC-02", rule: "nova", page: "7", feature: "G05" },
      { id: "R-B1-01", rule: "pedido", page: "pedido v1.1", feature: "B1" }
    ]);
  });
});
