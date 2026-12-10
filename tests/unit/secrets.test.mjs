import { describe, it, expect } from "vitest";
import { playerView, HIDDEN_CULPRIT } from "../../scripts/rules/secrets.mjs";

const kase = (over = {}) => ({
  id: "caso-1", name: "Caso 1", status: "open",
  suspects: [{ staffId: "escriba", name: "Escriba", status: "suspect" }, { staffId: "guarda", name: "Guarda", status: "suspect" }],
  culprit: { roll: 4, exists: true, staffId: "escriba", ineligible: false },
  echoes: [{ rest: 3, check: 2, echoId: null, roll: null }, { rest: 6, check: 6, echoId: "uma-pista", roll: 1 }],
  oracle: null, tests: [],
  ...over
});
const bank = (over = {}) => ({
  id: "b", name: "Banco", schemaVersion: 2, cases: [kase()],
  restRun: { rest: 7, step: "decisions", queue: [], open: [{ id: "case-setup-caso-2", kind: "case-setup", secret: true, context: { culprit: "x" } }], opts: { founderInvestigation: { caseId: "caso-1" } } },
  ...over
});

describe("B3 visão do jogador sem os segredos do Mestre (D-420)", () => {
  it("[B3] tira o culpado, os d6 de eco e o cursor do descanso; não muda a entrada", () => {
    const original = bank();
    const view = playerView(original);
    expect(view.cases[0].culprit).toEqual(HIDDEN_CULPRIT);
    expect(view.cases[0].echoes).toEqual([{ rest: 6, echoId: "uma-pista" }]);
    expect(view.restRun).toEqual({ rest: 7, redacted: true, open: [{ id: "oculta-1" }] });
    expect(JSON.stringify(view)).not.toMatch(/escriba"?,"ineligible|culprit":\{"roll":4|case-setup/);
    expect(view.cases[0].suspects).toEqual(original.cases[0].suspects);
    expect(original.cases[0].culprit.staffId).toBe("escriba");
    expect(original.restRun.open[0].kind).toBe("case-setup");
    // aplicar de novo não muda nada
    expect(playerView(view)).toEqual(view);
  });

  it("[B3] dados estranhos não quebram: caso nulo, sem culpado/ecos, cursor sem open, banco sem casos", () => {
    const odd = { id: "b", cases: [null, { id: "k2" }, { id: "k3", echoes: [null, { rest: 1, echoId: "x" }] }], restRun: { rest: 2 } };
    const view = playerView(odd);
    expect(view.cases[0]).toBeNull();
    expect(view.cases[1]).toEqual({ id: "k2" });
    expect(view.cases[2].echoes).toEqual([{ rest: 1, echoId: "x" }]);
    expect(view.restRun).toEqual({ rest: 2, redacted: true, open: [] });
    expect(playerView({ id: "x" })).toEqual({ id: "x" });
    expect(playerView({ id: "y", restRun: null }).restRun).toBeNull();
  });

  it("[B3] histórico mantém a movimentação do ajuste e esconde o motivo do Mestre", () => {
    const adjustment = {
      type: "ajuste-manual", name: "Depósitos da cidade", before: 20, after: 25, amount: 5,
      note: "Motivo reservado", text: "Ajuste de 5 po — Motivo reservado."
    };
    const deposit = { type: "deposito", amount: 30, text: "Depósito de 30 po." };
    const withoutNote = { ...adjustment, note: null, text: "Ajuste de 5 po." };
    const original = bank({ ledger: [deposit, adjustment, withoutNote] });
    const view = playerView(original);
    expect(view.ledger).toEqual([
      deposit, { ...adjustment, note: null, text: "Ajuste manual: Depósitos da cidade 20 → 25 po." }, withoutNote
    ]);
    expect(original.ledger[1]).toEqual(adjustment);
    expect(playerView(view)).toEqual(view);
  });
});
