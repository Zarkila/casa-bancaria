// B4 (ajustes manuais dos depósitos) e B5 (bônus manuais) — núcleo (scripts/rules/manual.mjs).
import { describe, it, expect } from "vitest";
import {
  MANUAL_TARGETS, MANUAL_MODES, ADJUST_KINDS, manualBonuses, manualBonusEffects, addManualBonus, updateManualBonus,
  removeManualBonus, adjustDeposit, depositAdjustments
} from "../../scripts/rules/manual.mjs";
import { computeSecurity } from "../../scripts/rules/security.mjs";
import { cityDepositStatus, syncCityDeposits } from "../../scripts/rules/deposits.mjs";
import { blankBank, validateBank } from "../../scripts/rules/state.mjs";

function code(fn) {
  try { fn(); } catch (e) { return e.code; }
  return null;
}

/** Banco aberto no nível 1 (arca: 3.000 po de capacidade), com um cliente, uma gema e ouro do fundador. */
function mkBank() {
  const b = blankBank();
  Object.assign(b, { id: "b", name: "Banco", founderActorId: "a", authorized: true, level: 1 });
  b.clock = { rest: 8, openedAtRest: 5 };
  b.funds = { founder: 1000, items: [{ id: "rubi", name: "Rubi", value: 500 }] };
  b.deposits = { city: 2000, debt: 0, cityManual: 0 };
  b.clients = [{ id: "dote", clientId: "dote-de-uma-noiva", name: "Dote de uma noiva", deposit: 600, income: 40, amount: 600, flags: {} }];
  return b;
}
const WHO = { by: "Mestre Ana", at: "09/12/2026 21:30" };

describe("B5 — bônus manuais (criar, editar, ligar/desligar, remover)", () => {
  it("[R-B5-01] cria bônus com nome, alvo, valor e/ou vantagem/desvantagem; padrões e validação", () => {
    expect(MANUAL_TARGETS).toEqual(["security", "business", "investigation"]);
    expect(MANUAL_MODES).toEqual([null, "advantage", "disadvantage"]);
    const b = mkBank();
    const r = addManualBonus(b, { name: " Bênção do templo ", target: "business", value: 2 });
    expect(r.bonus).toEqual({ id: "bonus", name: "Bênção do templo", target: "business", value: 2, mode: null, active: true });
    expect(r.events[0]).toMatchObject({ type: "manual-bonus-added", text: "Bônus manual criado: Bênção do templo (testes de negócio: +2)." });
    expect(b.manualBonuses).toEqual([]); // não muta a entrada
    const r2 = addManualBonus(r.bank, { name: "Má fama", target: "security", value: -1, mode: "disadvantage", active: false });
    expect(r2.bonus.id).toBe("bonus-2");
    expect(r2.events[0].text).toBe("Bônus manual criado: Má fama (Segurança: -1, desvantagem; desligado).");
    const r3 = addManualBonus(r2.bank, { id: "pista", name: "Informante", target: "investigation", mode: "advantage" });
    expect(r3.bonus).toMatchObject({ id: "pista", value: 0, mode: "advantage" });
    expect(r3.events[0].text).toBe("Bônus manual criado: Informante (testes de investigação: vantagem).");
    expect(validateBank(r3.bank).ok).toBe(true);
    // validação
    expect(code(() => addManualBonus(b, { name: "", target: "business", value: 1 }))).toBe("INVALID_BONUS");
    expect(code(() => addManualBonus(b, { name: "x", target: "cofre", value: 1 }))).toBe("INVALID_BONUS");
    expect(code(() => addManualBonus(b, { name: "x", target: "business", value: 1.5 }))).toBe("INVALID_BONUS");
    expect(code(() => addManualBonus(b, { name: "x", target: "business", value: 1, mode: "talvez" }))).toBe("INVALID_BONUS");
    expect(code(() => addManualBonus(b, { name: "x", target: "business", value: 1, active: "sim" }))).toBe("INVALID_BONUS");
    expect(code(() => addManualBonus(b, { name: "x", target: "business" }))).toBe("INVALID_BONUS"); // sem efeito
    expect(code(() => addManualBonus(r.bank, { id: "bonus", name: "x", target: "business", value: 1 }))).toBe("INVALID_BONUS");
    expect(code(() => addManualBonus(b, { id: " ", name: "x", target: "business", value: 1 }))).toBe("INVALID_BONUS");
    expect(code(() => addManualBonus(b))).toBe("INVALID_BONUS");
  });

  it("[R-B5-01] [R-B5-05] edita, liga/desliga e remove; consultas por alvo e por estado", () => {
    let b = addManualBonus(mkBank(), { name: "Bênção", target: "business", value: 2 }).bank;
    b = addManualBonus(b, { name: "Vigia extra", target: "security", value: 1 }).bank;
    const off = updateManualBonus(b, "bonus", { active: false });
    expect(off.events[0].text).toBe("Bônus manual desligado: Bênção (testes de negócio: +2; desligado).");
    expect(manualBonuses(off.bank, { active: true }).map((x) => x.id)).toEqual(["bonus-2"]);
    expect(manualBonuses(off.bank, { target: "business" }).map((x) => x.active)).toEqual([false]);
    expect(manualBonuses(off.bank)).toHaveLength(2);
    expect(manualBonusEffects(off.bank, "business")).toEqual({ parts: [], advantage: false, disadvantage: false, names: [] });
    const on = updateManualBonus(off.bank, "bonus", { active: true });
    expect(on.events[0].text).toBe("Bônus manual ligado: Bênção (testes de negócio: +2).");
    const edit = updateManualBonus(on.bank, "bonus", { name: "Bênção maior", value: 3, mode: "advantage", target: "investigation" });
    expect(edit.bonus).toEqual({ id: "bonus", name: "Bênção maior", target: "investigation", value: 3, mode: "advantage", active: true });
    expect(edit.events[0].text).toBe("Bônus manual alterado: Bênção maior (testes de investigação: +3, vantagem).");
    expect(updateManualBonus(edit.bank, "bonus", { mode: null }).bonus.mode).toBeNull();
    expect(updateManualBonus(edit.bank, "bonus").bonus).toEqual(edit.bonus);
    expect(code(() => updateManualBonus(edit.bank, "bonus", { value: 0, mode: null }))).toBe("INVALID_BONUS");
    expect(code(() => updateManualBonus(edit.bank, "nada", { value: 1 }))).toBe("NOT_FOUND");
    const rm = removeManualBonus(edit.bank, "bonus");
    expect(rm.bank.manualBonuses.map((x) => x.id)).toEqual(["bonus-2"]);
    expect(rm.events[0]).toMatchObject({ type: "manual-bonus-removed", text: "Bônus manual removido: Bênção maior." });
    expect(code(() => removeManualBonus(rm.bank, "bonus"))).toBe("NOT_FOUND");
  });

  it("[R-B5-03] [R-B5-05] efeitos de um alvo: parcelas manuais (valor ≠ 0) e vantagem/desvantagem dos ligados", () => {
    let b = mkBank();
    b = addManualBonus(b, { name: "A", target: "business", value: 2 }).bank;
    b = addManualBonus(b, { name: "B", target: "business", mode: "advantage" }).bank;
    b = addManualBonus(b, { name: "C", target: "business", value: -1, mode: "disadvantage" }).bank;
    b = addManualBonus(b, { name: "D", target: "business", value: 5, active: false }).bank;
    b = addManualBonus(b, { name: "E", target: "security", value: 4 }).bank;
    expect(manualBonusEffects(b, "business")).toEqual({
      parts: [{ label: "A", value: 2, manual: true, bonusId: "bonus" }, { label: "C", value: -1, manual: true, bonusId: "bonus-3" }],
      advantage: true, disadvantage: true, names: ["A", "B", "C"]
    });
    expect(manualBonusEffects(b, "investigation").names).toEqual([]);
  });

  it("[R-B5-02] [R-B5-04] Segurança: bônus ligados somam como parcelas manuais, DENTRO do limite +10 (D-390)", () => {
    const base = mkBank();
    const sec0 = computeSecurity(base);
    expect(sec0).toMatchObject({ mode: null, manual: false });
    let b = addManualBonus(base, { name: "Patrulha da guarda da cidade", target: "security", value: 3 }).bank;
    const sec = computeSecurity(b);
    expect(sec.total).toBe(sec0.total + 3);
    expect(sec.parts.at(-1)).toEqual({ source: "manual", label: "Patrulha da guarda da cidade", value: 3, manual: true });
    expect(sec.manual).toBe(true);
    b = addManualBonus(b, { name: "Bênção enorme", target: "security", value: 20, mode: "advantage" }).bank;
    const capped = computeSecurity(b);
    expect(capped).toMatchObject({ total: 10, capped: true, uncapped: sec0.total + 23, mode: "advantage" });
    b = updateManualBonus(b, "bonus-2", { active: false }).bank;
    expect(computeSecurity(b).total).toBe(sec0.total + 3);
  });
});

describe("B4 — ajuste manual dos depósitos", () => {
  it("[R-B4-01] [R-B4-03] cidade: soma/subtrai sem fichas e registra no histórico (data, valor antes/depois, quem)", () => {
    expect(ADJUST_KINDS).toEqual(["city", "client", "item", "founder"]);
    const b = mkBank();
    const r = adjustDeposit(b, { kind: "city", delta: -300, note: " correção do Mestre ", ...WHO });
    expect(r.bank.deposits).toMatchObject({ city: 1700, cityManual: -300 });
    expect(r.adjustment).toEqual({
      rest: 8, type: "ajuste-manual", source: "manual", kind: "city", targetId: null, name: "Depósitos da cidade",
      amount: -300, before: 2000, after: 1700, by: "Mestre Ana", at: "09/12/2026 21:30", note: "correção do Mestre",
      text: "Ajuste manual (Mestre Ana, 09/12/2026 21:30): Depósitos da cidade 2000 → 1700 po (-300) — correção do Mestre."
    });
    expect(r.events.map((e) => e.type)).toEqual(["deposit-adjusted"]);
    expect(r.bank.ledger.at(-1)).toEqual(r.adjustment);
    expect(r.bank.funds).toEqual(b.funds); // nada nas fichas nem no fundador
    expect(b.deposits.city).toBe(2000); // não muta a entrada
    const r2 = adjustDeposit(r.bank, { kind: "city", delta: 100, ...WHO });
    expect(r2.bank.deposits).toMatchObject({ city: 1800, cityManual: -200 });
    expect(r2.adjustment.note).toBeNull();
    expect(depositAdjustments(r2.bank).map((a) => a.amount)).toEqual([-300, 100]);
    expect(depositAdjustments(mkBank())).toEqual([]);
  });

  it("[R-B4-01] cliente (o que está no cofre), gema/objeto e ouro do fundador (D-394)", () => {
    const b = mkBank();
    const cl = adjustDeposit(b, { kind: "client", id: "dote", delta: -100, ...WHO });
    expect(cl.bank.clients[0]).toMatchObject({ amount: 500, deposit: 600 });
    expect(cl.adjustment).toMatchObject({ kind: "client", targetId: "dote", name: "Cliente: Dote de uma noiva", before: 600, after: 500 });
    const item = adjustDeposit(b, { kind: "item", id: "rubi", delta: 250, ...WHO });
    expect(item.bank.funds.items[0].value).toBe(750);
    expect(item.adjustment).toMatchObject({ name: "Gema/objeto: Rubi", before: 500, after: 750 });
    expect(item.events.map((e) => e.type)).toEqual(["deposit-adjusted"]); // gemas não ocupam a capacidade
    const founder = adjustDeposit(b, { kind: "founder", delta: -1000, ...WHO });
    expect(founder.bank.funds.founder).toBe(0);
    expect(founder.adjustment).toMatchObject({ name: "Ouro do fundador no cofre", targetId: null, before: 1000, after: 0 });
    // Relíquia sob custódia (depósito = item, sem campo amount): começa em 0
    const relic = { ...b, clients: [{ id: "rel", clientId: "reliquia-sob-custodia", name: "Relíquia", deposit: 0, item: { name: "Coroa" }, flags: {} }] };
    expect(adjustDeposit(relic, { kind: "client", id: "rel", delta: 50, ...WHO }).adjustment).toMatchObject({ before: 0, after: 50 });
  });

  it("[R-B4-02] nunca deixa negativo; tipo, valor, autor e data obrigatórios", () => {
    const b = mkBank();
    expect(code(() => adjustDeposit(b, { kind: "city", delta: -2001, ...WHO }))).toBe("NEGATIVE_BALANCE");
    expect(code(() => adjustDeposit(b, { kind: "client", id: "dote", delta: -601, ...WHO }))).toBe("NEGATIVE_BALANCE");
    expect(code(() => adjustDeposit(b, { kind: "cofre", delta: 1, ...WHO }))).toBe("INVALID_ADJUSTMENT");
    expect(code(() => adjustDeposit(b, { kind: "city", delta: 0, ...WHO }))).toBe("INVALID_AMOUNT");
    expect(code(() => adjustDeposit(b, { kind: "city", delta: "10", ...WHO }))).toBe("INVALID_AMOUNT");
    expect(code(() => adjustDeposit(b, { kind: "city", delta: Infinity, ...WHO }))).toBe("INVALID_AMOUNT");
    expect(code(() => adjustDeposit(b, { kind: "city", delta: 1, by: "", at: "hoje" }))).toBe("INVALID_ADJUSTMENT");
    expect(code(() => adjustDeposit(b, { kind: "city", delta: 1, by: "Ana" }))).toBe("INVALID_ADJUSTMENT");
    expect(code(() => adjustDeposit(b, { kind: "city", delta: 1, note: 3, ...WHO }))).toBe("INVALID_ADJUSTMENT");
    expect(code(() => adjustDeposit(b, { kind: "client", id: "x", delta: 1, ...WHO }))).toBe("NOT_FOUND");
    expect(code(() => adjustDeposit(b, { kind: "item", id: "x", delta: 1, ...WHO }))).toBe("NOT_FOUND");
    expect(code(() => adjustDeposit(b))).toBe("INVALID_ADJUSTMENT");
  });

  it("[R-B4-04] passar da capacidade do cofre é permitido, com aviso (D-392)", () => {
    const b = mkBank(); // arca: 3.000 po; cidade 2.000 + cliente 600 = 2.600
    const ok = adjustDeposit(b, { kind: "city", delta: 400, ...WHO });
    expect(ok.events.map((e) => e.type)).toEqual(["deposit-adjusted"]);
    const over = adjustDeposit(b, { kind: "client", id: "dote", delta: 500, ...WHO });
    expect(over.bank.clients[0].amount).toBe(1100);
    expect(over.events[1]).toEqual({
      type: "deposit-adjust-over-capacity", excess: 100,
      text: "Aviso: depósitos da cidade e clientes passam da capacidade do cofre em 100 po (ajuste do Mestre, permitido)."
    });
    // tirar nunca avisa
    const full = { ...b, deposits: { ...b.deposits, city: 3000 } };
    expect(adjustDeposit(full, { kind: "city", delta: -10, ...WHO }).events).toHaveLength(1);
  });

  it("[R-B4-05] o ajuste da cidade desloca o alvo da tabela: a chegada automática não o desfaz (D-393)", () => {
    const b = mkBank(); // nível 1: alvo 2.000 po, todos no cofre
    const down = adjustDeposit(b, { kind: "city", delta: -500, ...WHO }).bank;
    expect(cityDepositStatus(down)).toMatchObject({ target: 2000, manual: -500, inVault: 1500, waiting: 0 });
    expect(syncCityDeposits(down).added).toBe(0);
    const up = adjustDeposit(b, { kind: "city", delta: 300, ...WHO }).bank;
    expect(cityDepositStatus(up)).toMatchObject({ manual: 300, inVault: 2300, waiting: 0 });
    // bancos sem o subcampo (leitura tolerante dos subcampos de deposits)
    const { cityManual, ...old } = b.deposits;
    expect(cityDepositStatus({ ...b, deposits: old }).manual).toBe(0);
    expect(adjustDeposit({ ...b, deposits: old }, { kind: "city", delta: 10, ...WHO }).bank.deposits.cityManual).toBe(10);
  });
});
