import { describe, it, expect } from "vitest";
import { runLongRest, resumeLongRest, abortLongRest, restInProgress } from "../../scripts/rules/engine.mjs";
import { blankBank } from "../../scripts/rules/state.mjs";
import { defaultCatalog } from "../../scripts/rules/data/index.mjs";
import { startBusiness, cancelBusiness, setBusinessFlag } from "../../scripts/rules/business.mjs";
import { openCase, setupCase, investigate, hasEchoBusinessDisadvantage } from "../../scripts/rules/cases.mjs";
import { acceptClient, queueClientPerk, clientPerks, PERKS } from "../../scripts/rules/clients.mjs";
import { buyDefense } from "../../scripts/rules/security.mjs";
import { buyModule } from "../../scripts/rules/modules.mjs";
import { buyVault, buyEnchantment } from "../../scripts/rules/vault.mjs";
import { hireStaff, removeStaff } from "../../scripts/rules/staff.mjs";
import { startConstruction } from "../../scripts/rules/construction.mjs";
import { scriptedRoller } from "./helpers.mjs";

async function acode(p) {
  try { await p; } catch (e) { return e.code ?? e.name; }
  return null;
}
function code(fn) {
  try { fn(); } catch (e) { return e.code; }
  return null;
}

const EXT = { source: "external" };
const ctxR = (vals) => ({ roller: scriptedRoller(vals) });
const types = (r) => r.events.map((e) => e.type);

/** Banco aberto (no descanso `opened`) no nível dado, com a equipe exigida comum. */
function mkBank({ level = 1, rest = 5, opened = 0, founder = 5000, city = 0, size = "armario", founderPresent = false, modules = [] } = {}) {
  const b = blankBank();
  Object.assign(b, { id: "b", name: "Banco", founderActorId: "a", authorized: true, level, founderPresent });
  b.clock = { rest, openedAtRest: level > 0 ? opened : null };
  b.vault = { ...b.vault, size };
  b.funds = { founder, items: [] };
  b.deposits = { city, debt: 0 };
  b.modules = modules;
  b.offers = Object.keys(defaultCatalog().businesses);
  const req = defaultCatalog().levels[level]?.requiredStaff ?? {};
  for (const [role, n] of Object.entries(req)) {
    for (let i = 0; i < n; i++) {
      b.staff.push({ id: `${role}-${i + 1}`, role, tier: "comum", extraordinaryId: null, name: `${role} comum`, status: "ativo", readyAtRest: null, suspect: false, count: 1 });
    }
  }
  return b;
}
async function withBusiness(bank, businessId, progress = 0) {
  const r = await startBusiness(bank, { businessId, gmApproved: true }, ctxR([]));
  const next = r.bank;
  next.businesses.find((b) => b.id === r.entry.id).progress = progress;
  return { bank: next, id: r.entry.id };
}
const readyNext = (bank) => {
  const next = structuredClone(bank);
  for (const item of next.construction) item.readyAtRest = next.clock.rest + 1;
  return next;
};

describe("engine — ordem do descanso longo", () => {
  it("[R-REQ-11] processa obras, fim de ciclo (renda), clientes, d6 de assalto e testes dos negócios, nesta ordem", async () => {
    let bank = mkBank({ rest: 6, city: 2000 });
    bank = (await acceptClient(bank, "dote-de-uma-noiva", undefined, { returnAtRest: 7 })).bank;
    ({ bank } = await withBusiness(bank, "penhores"));
    bank = buyDefense(bank, "fechadura-de-ferro", undefined, EXT).bank;
    const ctx = ctxR([3, 10]); // d6 de assalto 3 (nada); teste: 10 + 4 = 14 contra CD 10
    const r = await runLongRest(bank, ctx);
    expect(r.done).toBe(true);
    expect(r.bank.restRun).toBeNull();
    expect(r.bank.clock.rest).toBe(7);
    const t = types(r);
    const at = (type, from = 0) => t.indexOf(type, from);
    expect(t[0]).toBe("rest-advanced");
    expect(at("construction-completed")).toBeLessThan(at("defense-installed"));
    expect(at("defense-installed")).toBeLessThan(at("cycle-closed"));
    expect(at("cycle-closed")).toBeLessThan(at("receipt"));
    expect(at("receipt")).toBeLessThan(at("client-return-due"));
    expect(at("client-return-due")).toBeLessThan(at("random-assault-check"));
    expect(at("random-assault-check")).toBeLessThan(at("business-test"));
    expect(t.at(-1)).toBe("rest-completed");
    expect(r.events.find((e) => e.type === "cycle-closed")).toMatchObject({ period: 7 });
    const receipts = r.events.filter((e) => e.type === "receipt").map((e) => e.amount);
    expect(receipts).toEqual([100, 40]); // 5% de 2.000 po da cidade + renda do Dote
    // Lembrete não bloqueia: vem junto, com o descanso concluído.
    expect(r.pending.map((p) => p.kind)).toEqual(["client-return-due"]);
    expect(r.bank.businesses[0].progress).toBe(1);
    expect(ctx.roller.remaining()).toBe(0);
  });

  it("[R-REQ-11] no fim de um ciclo de 15 avisa a renovação dos usos de 15 descansos", async () => {
    const r = await runLongRest(mkBank({ rest: 14 }), ctxR([]));
    expect(r.events.filter((e) => e.type === "cycle-closed").map((e) => e.period)).toEqual([15]);
    const quiet = await runLongRest(mkBank({ rest: 2 }), ctxR([]));
    expect(types(quiet)).toEqual(["rest-advanced", "rest-completed"]);
  });

  it("[R-REQ-04] com o fundador longe, obras ficam prontas e o gerente testa os negócios", async () => {
    let bank = mkBank({ founderPresent: false });
    ({ bank } = await withBusiness(bank, "penhores"));
    bank = buyDefense(bank, "fechadura-de-ferro", undefined, EXT).bank;
    const r = await runLongRest(bank, ctxR([10]), { founderSkillBonus: { inv: 9 } });
    expect(r.bank.defenses).toEqual(["fechadura-de-ferro"]);
    expect(r.events.find((e) => e.type === "business-test")).toMatchObject({ roller: "gerente", total: 14 });
  });

  it("[R-REQ-04] fundador presente testa com o próprio bônus; à distância só com os Corvos Mensageiros", async () => {
    let bank = mkBank({ founderPresent: true });
    ({ bank } = await withBusiness(bank, "penhores"));
    const r = await runLongRest(bank, ctxR([10]), { founderSkillBonus: { inv: 7 } });
    expect(r.events.find((e) => e.type === "business-test")).toMatchObject({ roller: "fundador", total: 17 });
    let away = mkBank({ modules: ["corvos-mensageiros"] });
    ({ bank: away } = await withBusiness(away, "penhores"));
    const remote = await runLongRest(away, ctxR([10]), { founderSkillBonus: 2, remote: true });
    expect(remote.events.find((e) => e.type === "business-test")).toMatchObject({ roller: "fundador", total: 12 });
  });
});

describe("engine — obras", () => {
  it("[R-REQ-11] aplica cada tipo de obra pronta na ordem da fila (nível, encantamento, defesa, módulo, contratação)", async () => {
    let bank = mkBank({ level: 0, rest: 4, founder: 10000 });
    bank = startConstruction(bank, { kind: "level", targetId: 1, rests: 1, cost: 0, data: { name: "Casa de Câmbio" } }).bank;
    bank = buyEnchantment(bank, "olho-vigilante", undefined, EXT).bank;
    bank = buyDefense(bank, "fechadura-de-ferro", undefined, EXT).bank;
    bank = buyModule(bank, "mural-dos-procurados", undefined, EXT).bank;
    bank = hireStaff(bank, { role: "guarda", tier: "experiente" }, undefined, EXT).bank;
    const r = await runLongRest(readyNext(bank), ctxR([]));
    expect(r.done).toBe(true);
    const t = types(r);
    expect(t).toEqual(expect.arrayContaining(["level-completed", "city-deposits-arrived", "enchantment-completed", "defense-installed", "module-installed", "staff-arrived"]));
    expect(t.indexOf("level-completed")).toBeLessThan(t.indexOf("city-deposits-arrived"));
    expect(t.indexOf("city-deposits-arrived")).toBeLessThan(t.indexOf("enchantment-completed"));
    expect(r.bank.level).toBe(1);
    expect(r.bank.clock.openedAtRest).toBe(5);
    expect(r.bank.deposits.city).toBe(2000);
    expect(r.bank.construction).toEqual([]);
    expect(r.bank.modules).toEqual(["mural-dos-procurados"]);
  });

  it("[R-REQ-11] cofre novo pronto: os depósitos da cidade que esperavam espaço entram", async () => {
    let bank = mkBank({ level: 2, size: "arca", founder: 0, city: 2000 });
    bank = buyVault(bank, { material: "carvalho-reforcado", size: "armario" }, undefined, EXT).bank;
    const r = await runLongRest(readyNext(bank), ctxR([]));
    expect(types(r)).toEqual(expect.arrayContaining(["vault-completed", "city-deposits-arrived"]));
    expect(r.bank.vault.size).toBe("armario");
    expect(r.bank.deposits.city).toBe(10000);
  });

  it("[R-REQ-11] obra que não pode ser aplicada vira aviso e o descanso continua; erro inesperado sobe", async () => {
    let bank = mkBank();
    bank.construction.push({ id: "x1", kind: "level", targetId: 3, readyAtRest: 6, cost: 0, data: { name: "Grande Banco" } });
    bank.construction.push({ id: "x2", kind: "estranha", targetId: 1, readyAtRest: 6, cost: 0, data: {} });
    const r = await runLongRest(bank, ctxR([]));
    const failed = r.events.filter((e) => e.type === "construction-failed");
    expect(failed.map((e) => e.code)).toEqual(["LEVEL_MISMATCH", "INVALID_CONSTRUCTION"]);
    expect(failed[1].text).toMatch(/estranha/);
    expect(r.done).toBe(true);
    const broken = buyDefense(mkBank(), "fechadura-de-ferro", undefined, EXT).bank;
    const catalog = { ...defaultCatalog(), defenses: undefined };
    expect(await acode(runLongRest(readyNext(broken), { catalog, roller: scriptedRoller([]) }))).toBe("TypeError");
  });
});

describe("engine — decisões e retomada", () => {
  it("[R-REQ-11] uma decisão do Mestre para o descanso; o cursor é JSON; resumeLongRest continua (D-260, D-265)", async () => {
    let bank = mkBank();
    let id;
    ({ bank, id } = await withBusiness(bank, "emprestimo-a-artesaos", 1));
    // G04: só a falha gera complicação. Gerente +4: d20 7 → 11 contra CD 12 (falhou por 1: leve, sem progresso);
    // d8 5 = Revolta leve (decisão do Mestre).
    const r = await runLongRest(bank, ctxR([7, 5]));
    expect(r.done).toBe(false);
    expect(r.pending.map((p) => p.kind)).toEqual(["complication-choice"]);
    expect(restInProgress(r.bank)).toMatchObject({ rest: 6, step: "businesses", phase: "check", businessIdx: 0 });
    expect(await acode(runLongRest(r.bank, ctxR([])))).toBe("REST_IN_PROGRESS");
    const saved = JSON.parse(JSON.stringify(r.bank));
    expect(saved).toEqual(r.bank);
    const same = await resumeLongRest(saved, {}, ctxR([]));
    expect(same.done).toBe(false);
    expect(same.pending).toEqual(r.pending);
    const done = await resumeLongRest(saved, { [r.pending[0].id]: { revoltaLeve: "progress" } }, ctxR([]));
    expect(done.done).toBe(true);
    // O teste falhou (sem progresso) e a Revolta tirou 1 ponto: o negócio NÃO é concluído (D-265).
    const entry = done.bank.businesses.find((b) => b.id === id);
    expect(entry.progress).toBe(0);
    expect(types(done)).not.toContain("business-completed");
    expect(done.bank.restRun).toBeNull();
    expect(saved.restRun).not.toBeNull(); // entrada não é mutada
  });

  it("[R-REQ-11] respostas em lista; id desconhecido e respostas inválidas são recusados", async () => {
    let bank = mkBank();
    ({ bank } = await withBusiness(bank, "emprestimo-a-artesaos"));
    const r = await runLongRest(bank, ctxR([7, 5])); // falhou por 1 → d8 5 = Revolta leve (G04)
    const pid = r.pending[0].id;
    expect(await acode(resumeLongRest(r.bank, { nada: {} }, ctxR([])))).toBe("PENDING_NOT_FOUND");
    expect(await acode(resumeLongRest(r.bank, null, ctxR([])))).toBe("INVALID_ANSWER");
    expect(await acode(resumeLongRest(r.bank, [{ id: pid, answer: {} }], ctxR([])))).toBe("CHOICE_REQUIRED");
    const ok = await resumeLongRest(r.bank, [{ id: pid, answer: { revoltaLeve: "payroll" } }], ctxR([]));
    expect(ok.done).toBe(true);
    expect(ok.bank.businesses[0].losses.accrued).toBe(25); // folha extra do nível 1: gerente 15 + escriba 5 + guarda 5
    expect(await acode(resumeLongRest(ok.bank, {}, ctxR([])))).toBe("NO_REST_IN_PROGRESS");
  });

  it("[R-REQ-11] gerente vago e fundador presente sem bônus: o motor pede o bônus; opts novos valem na retomada", async () => {
    let bank = mkBank({ level: 3, rest: 21, founder: 30000, founderPresent: true, size: "camara" });
    let a;
    let b;
    ({ bank, id: a } = await withBusiness(bank, "hipotecas-de-terras"));
    ({ bank, id: b } = await withBusiness(bank, "titulos-da-cidade"));
    bank = removeStaff(bank, "gerente-1", "saida").bank;
    const r = await runLongRest(bank, ctxR([]), { remote: false });
    expect(r.done).toBe(false);
    expect(r.pending.map((p) => p.kind)).toEqual(["business-founder-test"]);
    expect(r.bank.restRun.opts).toEqual({
      founderSkillBonus: null, remote: false, businessOpts: null, founderInvestigation: null, investigatorInterrogationCaseId: null
    });
    // Bônus do 1º informado na resposta; o 2º usa os opts novos (his +6).
    const ctx = ctxR([10, 10]);
    const done = await resumeLongRest(r.bank, { [r.pending[0].id]: { bonus: 5 } }, ctx, { founderSkillBonus: { his: 6 } });
    expect(done.done).toBe(true);
    const tests = done.events.filter((e) => e.type === "business-test");
    expect(tests.map((e) => [e.entryId, e.roller, e.total])).toEqual([[a, "fundador", 15], [b, "fundador", 16]]);
    expect(ctx.roller.remaining()).toBe(0);
  });

  it("[R-REQ-11] negócio que deixou de existir durante a pausa é pulado", async () => {
    let bank = mkBank({ level: 3, rest: 21, founder: 30000, size: "camara" });
    let b;
    ({ bank } = await withBusiness(bank, "financiamento-de-caravana"));
    ({ bank, id: b } = await withBusiness(bank, "hipotecas-de-terras"));
    // G04: gerente +4: 10 + 4 = 14 contra CD 15 (falhou por 1) → complicação leve; d8 5 = Revolta leve (decisão).
    const r = await runLongRest(bank, ctxR([10, 5]));
    expect(r.pending[0].kind).toBe("complication-choice");
    const paused = cancelBusiness(r.bank, b, { reason: "teste" }).bank;
    const done = await resumeLongRest(paused, { [r.pending[0].id]: { revoltaLeve: "progress" } }, ctxR([]));
    expect(done.done).toBe(true);
    expect(done.events.filter((e) => e.type === "business-test")).toEqual([]);
  });

  it("[R-REQ-11] d6 de assalto no fim do ciclo: a resolução do assalto para o descanso antes dos negócios", async () => {
    let bank = mkBank({ rest: 6, city: 2000, founder: 1000 });
    ({ bank } = await withBusiness(bank, "penhores"));
    const r = await runLongRest(bank, ctxR([1]));
    expect(r.pending.map((p) => p.kind)).toEqual(["resolve-assault"]);
    expect(r.bank.restRun.step).toBe("cases"); // G06: os casos (ecos) vêm logo depois do assalto
    expect(types(r)).not.toContain("business-test");
    // Segurança 0 (carvalho, guarda comum) + 1d20 15 = 15 contra CD 13: sucesso; depois o teste (10 + 4).
    const done = await resumeLongRest(r.bank, { [r.pending[0].id]: "roll" }, ctxR([15, 10]));
    expect(done.done).toBe(true);
    expect(types(done)).toEqual(expect.arrayContaining(["assault-roll", "assault-repelled", "business-test", "rest-completed"]));
    expect(types(done).indexOf("assault-repelled")).toBeLessThan(types(done).indexOf("business-test"));
  });

  it("abortLongRest descarta o resto do descanso; sem descanso em andamento é recusado", async () => {
    let bank = mkBank({ rest: 6 });
    ({ bank } = await withBusiness(bank, "penhores"));
    const r = await runLongRest(bank, ctxR([1]));
    const ab = abortLongRest(r.bank);
    expect(ab.done).toBe(true);
    expect(ab.bank.restRun).toBeNull();
    expect(ab.events[0]).toMatchObject({ type: "rest-aborted", rest: 7, step: "cases", discarded: [r.pending[0].id] });
    expect(code(() => abortLongRest(ab.bank))).toBe("NO_REST_IN_PROGRESS");
    const again = await runLongRest(ab.bank, ctxR([10]));
    expect(again.bank.clock.rest).toBe(8);
  });

  it("restInProgress lê bancos salvos antes do campo restRun", () => {
    const old = mkBank();
    delete old.restRun;
    expect(restInProgress(old)).toBeNull();
  });
});

// ------------------------------------------------------------------ G06 (v1.1): casos, opções e acompanhamento
/** Abre um caso já pronto (d6 secreto 3 = há culpado; o Mestre escolhe `culprit`). */
async function withCase(bank, { suspects = ["escriba-1", "guarda-1"], culprit = "escriba-1", echoNext = false } = {}) {
  const context = {
    complication: { type: "fraude", base: "media", severity: "media" }, businessId: null, businessIds: [], loss: 100,
    lossPending: false, count: suspects.length, wanted: suspects.length, mustInclude: null, source: "manual",
    candidates: bank.staff.filter((s) => s.status === "ativo").map((s) => ({ staffId: s.id, name: s.name, role: s.role, extraordinaryId: s.extraordinaryId }))
  };
  const r = await openCase(bank, { context, suspects }, ctxR([3]));
  const s = setupCase(r.bank, r.caseId, { culprit });
  if (echoNext) s.bank.cases[0].nextEchoAtRest = s.bank.clock.rest + 1;
  return { bank: s.bank, caseId: r.caseId };
}

describe("G06 — casos no descanso longo", () => {
  it("[R-G06-02] os casos (suspeitos que saíram + ecos) vêm depois do assalto e antes dos testes de negócio", async () => {
    let bank = mkBank({ rest: 8 });
    ({ bank } = await withBusiness(bank, "penhores"));
    ({ bank } = await withCase(bank, { echoNext: true }));
    // d6 de eco 6 (nada, havendo culpado só 1–4); teste 10 + 4 = 14 ≥ 10
    const ctx = ctxR([6, 10]);
    const r = await runLongRest(bank, ctx);
    expect(r.done).toBe(true);
    const t = types(r);
    expect(t.indexOf("case-echo-check")).toBeGreaterThan(-1);
    expect(t.indexOf("case-echo-check")).toBeLessThan(t.indexOf("business-test"));
    expect(r.bank.cases[0].nextEchoAtRest).toBe(12);
    // suspeito que saiu da equipe deixa de ser suspeito antes dos testes (refreshCases)
    let gone = removeStaff(bank, "guarda-1", "saida").bank;
    gone = structuredClone(gone);
    const r2 = await runLongRest(gone, ctxR([6, 10]));
    expect(types(r2).indexOf("case-suspect-left")).toBeLessThan(types(r2).indexOf("business-test"));
  });

  it("[R-G06-03] eco \"Clima ruim\": desvantagem no próximo teste de negócio ROLADO, e só então é gasto", async () => {
    let bank = mkBank({ rest: 8 });
    let id;
    ({ bank, id } = await withBusiness(bank, "penhores"));
    bank = setBusinessFlag(bank, id, "skipTestsUntilRest", 9).bank; // Revolta: sem teste no descanso 9
    ({ bank } = await withCase(bank, { echoNext: true }));
    // 9: d6 de eco 2 (eco) e d6 da tabela 2 (Clima ruim); o negócio não é testado → o efeito fica
    const r = await runLongRest(bank, ctxR([2, 2]));
    expect(types(r)).toEqual(expect.arrayContaining(["case-echo", "business-test-skipped"]));
    expect(types(r)).not.toContain("echo-disadvantage-used");
    expect(hasEchoBusinessDisadvantage(r.bank)).toBe(true);
    // 10: o teste é rolado com desvantagem (15 e 6 → 6; 6 + 4 = 10 ≥ CD 10) e gasta o efeito
    const r2 = await runLongRest(r.bank, ctxR([15, 6]));
    const test = r2.events.find((e) => e.type === "business-test");
    expect(test).toMatchObject({ d20: 6, rolls: [15, 6], mode: "disadvantage" });
    expect(types(r2).indexOf("echo-disadvantage-used")).toBeLessThan(types(r2).indexOf("business-test"));
    expect(hasEchoBusinessDisadvantage(r2.bank)).toBe(false);
  });

  it("[R-G06-04] investigação do fundador no descanso (D-302): não impede o teste de negócio; o investigador testa no fim", async () => {
    let bank = mkBank({ rest: 8, founderPresent: true });
    bank.staff.push({ id: "inv-1", role: "investigador", tier: "comum", extraordinaryId: null, name: "Investigadora", status: "ativo", readyAtRest: null, suspect: false, count: 1 });
    ({ bank } = await withBusiness(bank, "penhores"));
    let caseId;
    ({ bank, caseId } = await withCase(bank));
    // negócio: fundador +5: 10 + 5 = 15; fundador investiga: 4 + 3 = 7 contra CD 13 (falha por 6 → o culpado foge?)
    // use 12 + 3 = 15 (sucesso, 2 suspeitos → pendência secreta "case-reveal"); depois o investigador (Comum +3): 9 + 3 = 12 (falha por 1)
    const opts = { founderSkillBonus: { inv: 5 }, founderInvestigation: { caseId, skill: "ins", founderBonus: 3 } };
    const r = await runLongRest(bank, ctxR([10, 12]), opts);
    expect(r.done).toBe(false);
    expect(r.bank.restRun.step).toBe("investigations");
    expect(r.pending.map((p) => p.kind)).toEqual(["case-reveal"]);
    const t = types(r);
    expect(t.indexOf("business-test")).toBeLessThan(t.indexOf("case-investigation"));
    expect(r.events.find((e) => e.type === "case-investigation")).toMatchObject({ by: "founder", success: true });
    const done = await resumeLongRest(r.bank, { [r.pending[0].id]: "guarda-1" }, ctxR([9]));
    expect(done.done).toBe(true);
    expect(done.events.find((e) => e.type === "case-investigation")).toMatchObject({ by: "investigator", success: false });
    // a mesma investigação fora do descanso já não pode (um teste do fundador por descanso — D-361)
    expect(await acode(investigate(done.bank, { caseId, founderBonus: 3 }, ctxR([10])))).toBe("FOUNDER_ALREADY_INVESTIGATED");
  });

  it("[R-G06-04] investigação do fundador inválida vira aviso; Sala de Interrogatórios do investigador pelas opções", async () => {
    let bank = mkBank({ level: 2, rest: 8, modules: ["sala-de-interrogatorios"] });
    bank.staff.push({ id: "inv-1", role: "investigador", tier: "comum", extraordinaryId: null, name: "Investigadora", status: "ativo", readyAtRest: null, suspect: false, count: 1 });
    let caseId;
    ({ bank, caseId } = await withCase(bank, { suspects: ["escriba-1", "guarda-1"] }));
    const ctx = { roller: async (f, meta) => { ctx.metas.push(meta); return { total: 2 }; }, metas: [] };
    const r = await runLongRest(bank, ctx, { founderInvestigation: { caseId: "caso-x", founderBonus: 3 }, investigatorInterrogationCaseId: caseId });
    expect(r.events.find((e) => e.type === "founder-investigation-failed")).toMatchObject({ caseId: "caso-x", code: "NOT_FOUND" });
    expect(ctx.metas[0]).toMatchObject({ kind: "check", checkType: "investigation", mode: "advantage" });
    expect(r.bank.restRun).toBeNull();
    // erro inesperado sobe
    const boom = { roller: async () => { throw new Error("boom"); } };
    expect(await acode(runLongRest(bank, boom, { founderInvestigation: { caseId, founderBonus: 3 } }))).toBe("Error");
  });

  it("[R-SUS-01] open-case respondida no descanso encadeia a pendência secreta case-setup; o descanso segue depois", async () => {
    let bank = mkBank({ rest: 8 });
    ({ bank } = await withBusiness(bank, "emprestimo-a-artesaos"));
    // teste 4 + 4 = 8 contra CD 12 (risco médio): falha por 4 → média; d8 6 = Fraude média → abre caso (2 suspeitos)
    const r = await runLongRest(bank, ctxR([4, 6]));
    expect(r.pending.map((p) => p.kind)).toEqual(["open-case"]);
    const setup = await resumeLongRest(r.bank, { [r.pending[0].id]: { suspects: ["escriba-1", "guarda-1"] } }, ctxR([4])); // d6 secreto 4
    expect(setup.done).toBe(false);
    expect(setup.pending.map((p) => [p.kind, p.secret])).toEqual([["case-setup", true]]);
    const done = await resumeLongRest(setup.bank, { [setup.pending[0].id]: { culprit: "guarda-1" } }, ctxR([]));
    expect(done.done).toBe(true);
    expect(done.bank.cases[0]).toMatchObject({ status: "open", setupDone: true });
  });
});

describe("G06 — opções por negócio e acompanhamento (onStep)", () => {
  it("[R-CLI-26] [R-CLI-28] favores reservados aguardam um teste e entram na rolagem mesmo com opção indisponível", async () => {
    let bank = (await acceptClient(mkBank({ level: 2, rest: 8 }), "tesouro-da-guilda")).bank;
    bank = (await acceptClient(bank, "caixa-dos-pescadores")).bank;
    let id;
    ({ bank, id } = await withBusiness(bank, "reforma-de-uma-taverna"));
    bank = queueClientPerk(bank, "caixa-dos-pescadores", PERKS.DOCK_FAVOR, undefined, { businessId: id }).bank;
    bank = queueClientPerk(bank, "tesouro-da-guilda", PERKS.GUILD_ADVANTAGE).bank;
    bank = setBusinessFlag(bank, id, "skipTestsUntilRest", 9).bank;

    const skipped = await runLongRest(bank, ctxR([]));
    expect(skipped.events.some((e) => e.type === "client-perk-used")).toBe(false);
    expect(clientPerks(skipped.bank, undefined, { businessId: id }).every((p) => p.queued)).toBe(true);
    const metas = [];
    const dice = [2, 11]; // 11 + 4 do gerente + 2 da doca = 17 contra CD 13 (+1 progresso)
    const ctx = { roller: async (_, meta) => { metas.push(meta); return { total: dice.shift() }; } };
    const tested = await runLongRest(skipped.bank, ctx, {
      businessOpts: { [id]: { useSphinxAdvantage: true, useDockFavor: false } }
    });
    expect(types(tested)).toContain("business-option-unavailable");
    expect(metas[0]).toMatchObject({
      kind: "check", mode: "advantage", bonusParts: expect.arrayContaining([{ label: "Favor da doca (Caixa dos pescadores)", value: 2 }])
    });
    expect(tested.events.find((e) => e.type === "business-test")).toMatchObject({ mode: "advantage", bonus: 6, total: 17 });
    expect(clientPerks(tested.bank, undefined, { businessId: id }).every((p) => !p.queued && !p.available)).toBe(true);
  });

  it("[R-G06-07] useSphinxAdvantage pelas opções do negócio; opção indisponível vira aviso e o teste segue sem ela", async () => {
    let bank = mkBank({ rest: 8 });
    bank.staff = bank.staff.map((s) => (s.role === "gerente" ? { ...s, tier: null, extraordinaryId: "esfinge-aposentada", name: "Esfinge" } : s));
    let id;
    ({ bank, id } = await withBusiness(bank, "reforma-de-uma-taverna")); // CD 13, 3 pontos
    // Esfinge +8, com vantagem: 3 e 15 → 15 + 8 = 23 (+2)
    const r = await runLongRest(bank, ctxR([3, 15]), { businessOpts: { [id]: { useSphinxAdvantage: true } } });
    expect(r.events.find((e) => e.type === "business-test")).toMatchObject({ d20: 15, mode: "advantage", progress: 2 });
    expect(r.bank.restRun).toBeNull();
    // descanso seguinte (mesma janela de 7): a vantagem não está disponível → aviso, teste normal (5 + 8 = 13: +1)
    const r2 = await runLongRest(r.bank, ctxR([5]), { businessOpts: { [id]: { useSphinxAdvantage: true, useGuildAdvantage: undefined } } });
    expect(r2.events.find((e) => e.type === "business-option-unavailable")).toMatchObject({ entryId: id, options: ["useSphinxAdvantage"] });
    expect(r2.events.find((e) => e.type === "business-test")).toMatchObject({ d20: 5, mode: null });
    // sem opção pedida, um erro de regra do teste sobe (não é engolido)
    const broken = structuredClone(r.bank);
    broken.businesses[0].lastTestedAtRest = broken.clock.rest + 1;
    expect(await acode(runLongRest(broken, ctxR([3])))).toBe("ALREADY_TESTED");
    expect(await acode(runLongRest(broken, ctxR([3]), { businessOpts: { [id]: { useSphinxAdvantage: true } } }))).toBe("ALREADY_TESTED");
  });

  it("[R-G06-06] ctx.onStep recebe cada etapa com os eventos e pendências dela (janela B6)", async () => {
    let bank = mkBank({ rest: 6, city: 2000 });
    ({ bank } = await withBusiness(bank, "penhores", 1));
    const steps = [];
    const onStep = async (info) => { steps.push({ step: info.step, types: info.events.map((e) => e.type), pending: info.pending.map((p) => p.kind), rest: info.rest, entryId: info.entryId, open: info.bank.restRun?.open.length ?? null }); };
    // 7: fim de ciclo (renda), d6 de assalto 1 → pendência "resolve-assault"
    const r = await runLongRest(bank, { roller: scriptedRoller([1]), onStep });
    expect(steps.map((s) => s.step)).toEqual(["income", "assault"]); // o avanço do relógio só vem no retorno
    expect(steps[0]).toMatchObject({ types: ["cycle-closed", "receipt"], rest: 7 });
    expect(steps[1]).toMatchObject({ types: ["random-assault-check"], pending: ["resolve-assault"], open: 1 });
    expect(r.events[0].type).toBe("rest-advanced");
    steps.length = 0;
    const done = await resumeLongRest(r.bank, { [r.pending[0].id]: "roll" }, { roller: scriptedRoller([15, 10]), onStep });
    expect(done.done).toBe(true);
    expect(steps.map((s) => s.step)).toEqual(["decisions", "businesses", "businesses", "done"]);
    expect(steps[0].types).toContain("assault-roll");
    expect(steps[1]).toMatchObject({ types: ["business-test"], entryId: bank.businesses[0].id });
    expect(steps[2].types).toEqual(expect.arrayContaining(["business-completed"]));
    expect(steps[3]).toMatchObject({ types: ["rest-completed"], open: null });
    // sem onStep (ou não-função) nada muda
    expect((await runLongRest(bank, { roller: scriptedRoller([1]), onStep: "x" })).done).toBe(false);
  });
});
