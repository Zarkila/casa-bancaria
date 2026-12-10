// Cenários longos e realistas: o motor do descanso (engine.mjs) junto com as ações do Mestre/fundador entre
// os descansos. Os números finais são conferidos à mão nos comentários.
import { describe, it, expect } from "vitest";
import { runLongRest, resumeLongRest } from "../../scripts/rules/engine.mjs";
import { createBank, blankBank } from "../../scripts/rules/state.mjs";
import { defaultCatalog } from "../../scripts/rules/data/index.mjs";
import { buyDefense } from "../../scripts/rules/security.mjs";
import { buyVault } from "../../scripts/rules/vault.mjs";
import { hireStaff } from "../../scripts/rules/staff.mjs";
import { depositToVault } from "../../scripts/rules/funds.mjs";
import { repayDepositDebt } from "../../scripts/rules/deposits.mjs";
import { setOffer, startBusiness } from "../../scripts/rules/business.mjs";
import { closeCase } from "../../scripts/rules/cases.mjs";
import { scriptedRoller } from "./helpers.mjs";

const EXT = { source: "external" };
const ctxR = (vals) => ({ roller: scriptedRoller(vals) });
const texts = (r) => r.events.map((e) => e.text);
const types = (r) => r.events.map((e) => e.type);

/** Roda um descanso com os dados dados; confere que todos foram usados. */
async function rest(bank, rolls = [], opts) {
  const ctx = ctxR(rolls);
  const r = await runLongRest(bank, ctx, opts);
  expect(ctx.roller.remaining()).toBe(0);
  return r;
}
async function resume(bank, answers, rolls = []) {
  const ctx = ctxR(rolls);
  const r = await resumeLongRest(bank, answers, ctx);
  expect(ctx.roller.remaining()).toBe(0);
  return r;
}

describe("cenário — Casa de Câmbio da fundação ao primeiro lucro", () => {
  it("[R-REQ-11] [R-REQ-04] fundar, abrir, contratar, negócio com complicações, renda, d6 de assalto e lucro", async () => {
    let bank = createBank({
      id: "casa", name: "Casa Dourada", founderActorId: "tobias", founderName: "Tobias", settlement: "Vila Ribeira", authorized: true
    }).bank;
    // Durante a montagem, uma fechadura de ferro (D-156), paga pelas fichas.
    bank = buyDefense(bank, "fechadura-de-ferro", undefined, EXT).bank;

    // Descansos 1–5: a fechadura fica pronta no 1; no 5 o banco abre (o fundador está longe, em aventura).
    let r;
    for (let i = 1; i <= 5; i++) {
      r = await rest(bank);
      expect(r.done).toBe(true);
      bank = r.bank;
    }
    expect(bank.defenses).toEqual(["fechadura-de-ferro"]);
    expect(bank.level).toBe(1);
    expect(bank.clock.openedAtRest).toBe(5);
    expect(bank.staff.map((s) => s.role)).toEqual(["gerente", "escriba", "guarda"]);
    expect(types(r)).toEqual(expect.arrayContaining(["level-completed", "city-deposits-arrived"]));
    expect(bank.deposits.city).toBe(2000); // v1.1: a arca guarda até 3.000 po; os depósitos ocupam 2.000

    // Armário de carvalho (200 po, 1 descanso) e promoção do gerente a Experiente (500 po, 2 descansos).
    bank = buyVault(bank, { material: "carvalho-reforcado", size: "armario" }, undefined, EXT).bank;
    bank = hireStaff(bank, { role: "gerente", tier: "experiente", replacesId: "gerente" }, undefined, EXT).bank;
    bank = (await rest(bank)).bank; // 6: armário pronto
    expect(bank.vault.size).toBe("armario");
    bank = depositToVault(bank, 1000, {}).bank;
    r = await rest(bank); // 7: chega o gerente experiente; o comum sai
    bank = r.bank;
    expect(types(r)).toEqual(expect.arrayContaining(["staff-arrived", "staff-replaced"]));
    expect(bank.staff.find((s) => s.role === "gerente").tier).toBe("experiente");
    bank = (await rest(bank)).bank; // 8
    bank = (await rest(bank)).bank; // 9

    // Empréstimo a artesãos (risco médio, CD 12, 2 pontos): 300 po do fundador + 200 po da cidade; folha 60 po.
    bank = setOffer(bank, "emprestimo-a-artesaos", true).bank;
    const started = await startBusiness(bank, { businessId: "emprestimo-a-artesaos", capitalFromDeposits: { city: 200 } }, ctxR([]));
    bank = started.bank;
    expect(bank.funds.founder).toBe(640); // 1000 − 300 − 60
    expect(bank.deposits.city).toBe(1800);

    // 10 (G04: só a falha gera complicação): d20 5 + 6 = 11 (falhou por 1): sem progresso, complicação leve;
    // d8 5 = Revolta leve → decisão do Mestre.
    r = await rest(bank, [5, 5]);
    expect(r.done).toBe(false);
    expect(r.pending.map((p) => p.kind)).toEqual(["complication-choice"]);
    bank = JSON.parse(JSON.stringify(r.bank)); // salvo no mundo e lido de volta
    r = await resume(bank, { [r.pending[0].id]: { revoltaLeve: "payroll" } });
    expect(r.done).toBe(true);
    bank = r.bank;
    expect(bank.businesses[0]).toMatchObject({ progress: 0, losses: { accrued: 60, paid: 0 } });

    // 11: d20 2 + 6 = 8 (falhou por 4): complicação média; d8 1 = Calote média: 10% de 500 = 50 po (sem decisão).
    r = await rest(bank, [2, 1]);
    expect(r.done).toBe(true);
    bank = r.bank;
    expect(bank.businesses[0]).toMatchObject({ progress: 0, losses: { accrued: 110 } });

    // 12 = abertura + 7: renda 5% de 1.800 = 90 po; d6 de assalto 3 (nada); d20 12 + 6 = 18 (supera por 6): +2 → concluído.
    r = await rest(bank, [3, 12]);
    bank = r.bank;
    expect(types(r)).toEqual([
      "rest-advanced", "cycle-closed", "receipt", "random-assault-check", "business-test", "business-completed",
      "deposit-capital-returned", "depositor-loss", "receipt", "rest-completed"
    ]);
    // Perdas 110 de 500 (22%): cidade perde 44 (dívida), fundador 66; volta 234 + lucro 410 (v1.1; era 450) = 644.
    expect(r.events.find((e) => e.type === "business-completed")).toMatchObject({ losses: 110, depositorsLost: 44, founderLoss: 66, netProfit: 410, toFounder: 644 });
    expect(bank.businesses).toEqual([]);
    expect(bank.funds.founder).toBe(1374); // 640 + 90 + 644
    expect(bank.deposits).toMatchObject({ city: 1956, debt: 44 });

    // O fundador repõe a dívida; a renda volta no próximo pagamento (19).
    bank = repayDepositDebt(bank, 44, undefined).bank;
    expect(bank.funds.founder).toBe(1330); // 1374 − 44
    for (let i = 13; i <= 18; i++) bank = (await rest(bank)).bank;

    // 19: renda 5% de 2.000 = 100; d6 = 1: assalto! O Mestre manda rolar: 10 + Segurança 1 = 11 contra CD 13.
    r = await rest(bank, [1]);
    expect(r.done).toBe(false);
    expect(r.pending[0].kind).toBe("resolve-assault");
    expect(r.bank.funds.founder).toBe(1430); // 1330 + 100
    r = await resume(r.bank, { [r.pending[0].id]: "roll" }, [10]);
    expect(r.done).toBe(true);
    bank = r.bank;
    // Falha por 2: 10% de cada parte — fundador 143, cidade 200 (vira dívida).
    expect(bank.funds.founder).toBe(1287); // 1430 − 143
    expect(bank.deposits).toMatchObject({ city: 1800, debt: 200 });
    expect(bank.clock.rest).toBe(19);
    expect(bank.restRun).toBeNull();

    const external = bank.ledger.filter((l) => l.source === "external").map((l) => [l.type, l.amount]);
    expect(external).toEqual([
      ["fundacao", -4000], ["defesa", -100], ["cofre", -200], ["contratacao", -500], ["deposito-fundador", 1000]
    ]);
    const vault = bank.ledger.filter((l) => l.source === "vault").map((l) => [l.rest, l.type, l.amount]);
    expect(vault).toEqual([
      [9, "capital-negocio", -300], [9, "folha", -60], [12, "renda-depositos", 90], [12, "negocio-concluido", 644],
      [12, "reposicao-depositos", -44], [19, "renda-depositos", 100], [19, "assalto", -343]
    ]);
  });
});

describe("cenário — Grande Banco com dois negócios", () => {
  function grandBank() {
    const b = blankBank();
    Object.assign(b, { id: "gb", name: "Grande Banco", founderActorId: "f", authorized: true, level: 3 });
    b.clock = { rest: 20, openedAtRest: 0 };
    b.vault = { ...b.vault, size: "camara" };
    b.funds = { founder: 30000, items: [{ id: "gema", name: "Esmeralda", value: 1000 }] };
    b.deposits = { city: 40000, debt: 0 };
    b.offers = ["hipotecas-de-terras", "frota-mercante"];
    for (const [role, n] of Object.entries(defaultCatalog().levels[3].requiredStaff)) {
      for (let i = 0; i < n; i++) {
        b.staff.push({
          id: `${role}-${i + 1}`, role, tier: role === "gerente" ? "mestre" : "comum", extraordinaryId: null, name: role,
          status: "ativo", readyAtRest: null, suspect: false, count: 1
        });
      }
    }
    return b;
  }

  it("[R-REQ-11] dois negócios, assalto com gemas levadas, Fiscal, conclusões e renda bloqueada pela dívida", async () => {
    let bank = grandBank();
    // Folha do nível 3 (gerente Mestre 120 + 3 escribas 15 + avaliador 10 + tesoureiro 30 + 6 guardas 30) = 205,
    // paga a cada negócio iniciado (D-33).
    bank = (await startBusiness(bank, { businessId: "hipotecas-de-terras", gmApproved: true, capitalFromDeposits: { city: 2000 } }, ctxR([]))).bank;
    bank = (await startBusiness(bank, { businessId: "frota-mercante", gmApproved: true, capitalFromDeposits: { city: 3000 } }, ctxR([]))).bank;
    expect(bank.funds.founder).toBe(24590); // 30000 − (2000 + 205) − (3000 + 205)
    expect(bank.deposits.city).toBe(35000);

    // 21 = fim de ciclo: renda 5% de 35.000 = 1.750; d6 2 = assalto (nível 3: 1 ou 2).
    let r = await rest(bank, [2]);
    expect(r.done).toBe(false);
    expect(r.pending.map((p) => p.kind)).toEqual(["resolve-assault"]);
    expect(r.bank.funds.founder).toBe(26340);
    // 14 + Segurança 0 contra CD 17: falha por 3 → 10%: fundador 2.634, cidade 3.500, gemas ~100 po.
    r = await resume(r.bank, { [r.pending[0].id]: "roll" }, [14]);
    expect(r.done).toBe(false);
    expect(r.pending.map((p) => p.kind)).toEqual(["assault-items"]);
    expect(r.pending[0].context.value).toBe(100);
    // O Mestre decide que a esmeralda foi levada; seguem os testes: Hipotecas 12 + 8 = 20 (+2);
    // Frota 8 + 8 = 16 contra CD 17 (falhou por 1: leve, sem progresso); d8 3 = Fiscal leve: 3% de 6.000 = 180.
    r = await resume(r.bank, { [r.pending[0].id]: { items: ["gema"] } }, [12, 8, 3]);
    expect(r.done).toBe(true);
    bank = r.bank;
    expect(texts(r).some((t) => /Esmeralda/.test(t))).toBe(true);
    expect(bank.funds).toEqual({ founder: 23706, items: [] });
    expect(bank.deposits).toMatchObject({ city: 31500, debt: 3500 });
    expect(bank.businesses.map((b) => [b.businessId, b.progress, b.losses.accrued])).toEqual([
      ["hipotecas-de-terras", 2, 0], ["frota-mercante", 0, 180]
    ]);

    // 22: Hipotecas 10 + 8 = 18 (+1, 3/3: concluída: 4.000 + 2.600); Frota 15 + 8 = 23 (+2).
    r = await rest(bank, [10, 15]);
    bank = r.bank;
    expect(r.events.find((e) => e.type === "business-completed")).toMatchObject({ businessId: "hipotecas-de-terras", toFounder: 4600 });
    expect(bank.funds.founder).toBe(28306);

    // 23: Frota 14 + 8 = 22 (supera por 5: +2, 4/4): perdas 180 (3%): cidade perde 90; fundador recebe 2.910 + 7.000.
    r = await rest(bank, [14]);
    bank = r.bank;
    expect(r.events.find((e) => e.type === "business-completed")).toMatchObject({ businessId: "frota-mercante", depositorsLost: 90, toFounder: 9910 });
    expect(bank.businesses).toEqual([]);
    expect(bank.funds.founder).toBe(38216); // 28306 + 9910
    expect(bank.deposits).toMatchObject({ city: 36410, debt: 3590 });

    // 24–27 sem nada; 28 = fim de ciclo: a dívida bloqueia a renda; d6 5 = sem assalto.
    for (let i = 24; i <= 27; i++) bank = (await rest(bank)).bank;
    r = await rest(bank, [5]);
    bank = r.bank;
    expect(types(r)).toEqual(["rest-advanced", "cycle-closed", "deposit-income-blocked", "random-assault-check", "rest-completed"]);
    expect(bank.funds.founder).toBe(38216);
    const after = bank.ledger.filter((l) => l.rest > 20).map((l) => [l.rest, l.type, l.amount]);
    expect(after).toEqual([
      [21, "renda-depositos", 1750], [21, "assalto", -6134], [22, "negocio-concluido", 4600], [23, "negocio-concluido", 9910]
    ]);
  });
});

describe("cenário v1.1 — Fraude na falha, caso, eco, investigação até a verdade e recuperação", () => {
  it("[R-COM-03] [R-SUS-01] [R-SUS-07] [R-SUS-11] [R-SUS-12] [R-SUS-15] [R-G06-02] [R-G06-04] campanha com um caso de suspeitos", async () => {
    // Banco aberto no nível 1 (aberto no descanso 0), descanso 8; equipe Comum: gerente Odo (+4, folha 15),
    // escriba Lia (5), guarda Bram (5). Fundador com 2.000 po no cofre; 2.000 po da cidade.
    let bank = blankBank();
    Object.assign(bank, { id: "casa", name: "Casa Dourada", founderActorId: "tobias", founderName: "Tobias", authorized: true, level: 1 });
    bank.clock = { rest: 8, openedAtRest: 0 };
    bank.funds = { founder: 2000, items: [] };
    bank.deposits = { ...bank.deposits, city: 2000 };
    for (const [role, name] of [["gerente", "Odo"], ["escriba", "Lia"], ["guarda", "Bram"]]) {
      bank.staff.push({ id: `${role}-1`, role, tier: "comum", extraordinaryId: null, name, status: "ativo", readyAtRest: null, suspect: false, count: 1 });
    }
    // Empréstimo a artesãos (risco médio, CD 12, Sab (Intuição), 2 pontos, capital 500, lucro 410), todo do fundador:
    // 2.000 − 500 de capital − 25 de folha (15 + 5 + 5) = 1.475 po.
    bank = setOffer(bank, "emprestimo-a-artesaos", true).bank;
    bank = (await startBusiness(bank, { businessId: "emprestimo-a-artesaos" }, ctxR([]))).bank;
    expect(bank.funds.founder).toBe(1475);
    // Investigador Comum (+3, folha 10): 100 po das fichas, chega em 1 descanso.
    bank = hireStaff(bank, { role: "investigador", tier: "comum" }, undefined, EXT).bank;

    // Descanso 9: o investigador chega. Teste: 5 + 4 = 9 contra CD 12 → falha por 3 → complicação MÉDIA (3–4; o
    // risco médio permite média). d8 = 6: Fraude média → perde 10% do capital (50 po, descontados na conclusão) e
    // 2 suspeitos → pendência "open-case".
    let r = await rest(bank, [5, 6]);
    expect(r.done).toBe(false);
    expect(types(r)).toEqual(expect.arrayContaining(["staff-arrived", "business-test", "complication-triggered", "business-loss"]));
    expect(r.pending.map((p) => p.kind)).toEqual(["open-case"]);
    expect(r.bank.businesses[0].losses).toEqual({ accrued: 50, paid: 0 });
    // O Mestre escolhe Lia e Bram; d6 secreto do culpado = 4 (3–6: há culpado) → pendência secreta "case-setup".
    r = await resume(r.bank, { [r.pending[0].id]: { suspects: ["escriba-1", "guarda-1"] } }, [4]);
    expect(r.pending.map((p) => [p.kind, p.secret])).toEqual([["case-setup", true]]);
    // O Mestre escolhe Bram como culpado (segredo). No fim do descanso, o investigador testa: 8 + 3 = 11 contra CD 13
    // (nível 1) → falha por 2 (sem consequência).
    r = await resume(r.bank, { [r.pending[0].id]: { culprit: "guarda-1" } }, [8]);
    expect(r.done).toBe(true);
    bank = r.bank;
    expect(bank.cases[0]).toMatchObject({ status: "open", loss: 50, nextEchoAtRest: 12, successes: 0 });
    expect(bank.staff.filter((s) => s.suspect).map((s) => s.id)).toEqual(["escriba-1", "guarda-1"]);
    expect(r.events.find((e) => e.type === "case-investigation")).toMatchObject({ by: "investigator", success: false });

    // Descanso 10: 15 + 4 = 19 contra CD 12 → +2 (supera por 5+) → 2/2, concluído: volta 500 − 50 = 450 de
    // capital + 410 de lucro = 860 → 1.475 + 860 = 2.335 po. Investigador: 7 + 3 = 10 (falha por 3).
    r = await rest(bank, [15, 7]);
    bank = r.bank;
    expect(types(r)).toContain("business-completed");
    expect(bank.funds.founder).toBe(2335);
    // Descanso 11: só o investigador: 9 + 3 = 12 (falha por 1). Ainda sem eco (o 1º é no descanso 12 = 9 + 3).
    r = await rest(bank, [9]);
    bank = r.bank;
    expect(types(r)).not.toContain("case-echo-check");

    // Descanso 12: d6 de eco 3 (há culpado: eco com 1–4) → d6 da tabela 1 = Pequeno desvio: uma folha
    // (15 + 5 + 5 + 10 do investigador = 35 po) sai do saldo do fundador → 2.300 po. Depois, a investigação do
    // fundador pedida nas opções do descanso (D-302): Int (Investigação) +4: 14 + 4 = 18 contra CD 13 → sucesso
    // com 2 suspeitos → o Mestre revela um inocente (pendência secreta).
    r = await rest(bank, [3, 1, 14], { founderInvestigation: { caseId: "caso-1", skill: "inv", founderBonus: 4 } });
    expect(types(r).slice(1, 4)).toEqual(["case-echo-check", "case-echo", "payment"]);
    expect(r.bank.funds.founder).toBe(2300);
    expect(r.pending.map((p) => [p.kind, p.secret])).toEqual([["case-reveal", true]]);
    // Lia é inocente. Resta só Bram: o investigador testa 12 + 3 = 15 contra CD 13 → sucesso com um suspeito →
    // a verdade: Bram é o culpado. O fundador o prende e a vaga de guarda abre. Recuperação: metade da perda (50 → 25 po); o
    // negócio já terminou, então os 25 po entram no saldo do fundador → 2.325 po.
    r = await resume(r.bank, { [r.pending[0].id]: "escriba-1" }, [12]);
    expect(r.done).toBe(true);
    expect(types(r)).toEqual(expect.arrayContaining(["case-suspect-cleared", "case-truth"]));
    expect(r.bank.cases[0]).toMatchObject({ status: "open", revealedCulpritId: "guarda-1" });
    expect(texts(r)).toContain("Caso 1: Fraude média: a investigação revela a verdade — Bram é o culpado. O fundador decide se vai prendê-lo.");
    r = closeCase(r.bank, "caso-1", { outcome: "caught" });
    bank = r.bank;
    expect(types(r)).toEqual(expect.arrayContaining(["case-closed", "case-recovery"]));
    expect(bank.cases[0]).toMatchObject({ status: "closed", outcome: "caught", recovery: { loss: 50, amount: 25, toBusiness: 0, toFounder: 25 } });
    expect(bank.funds.founder).toBe(2325);
    expect(bank.staff.map((s) => [s.id, s.suspect])).toEqual([["gerente-1", false], ["escriba-1", false], ["investigador", false]]);
    expect(bank.ledger.filter((l) => l.type === "recuperacao").map((l) => l.amount)).toEqual([25]);
  });
});
