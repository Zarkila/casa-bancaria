import { describe, it, expect } from "vitest";
import {
  casesOf, openCases, remainingSuspects, investigationDc, openCaseGroups, openCase, setupCase, investigate,
  investigatorRestTests, revealInnocent, resolveOffended, caseEchoes, resignSuspect, hasEchoBusinessDisadvantage,
  consumeEchoBusinessDisadvantage, accuse, askOracle, useDoppelganger, watchSuspect, closeCase, setCaseLoss,
  recoverCaseLoss, payCaseFee, refreshCases, caseView, casesView, caseOptions, oracleCooldownKey,
  ECHO_BUSINESS_DISADVANTAGE, INTERROGATION_ROOM_ID, RESIGN_NONE
} from "../../scripts/rules/cases.mjs";
import { applyComplication } from "../../scripts/rules/complications.mjs";
import { describePending, applyDecision } from "../../scripts/rules/decisions.mjs";
import { businessTest } from "../../scripts/rules/business.mjs";
import { removeStaff, payroll, payrollLines, vacancies } from "../../scripts/rules/staff.mjs";
import { moduleCooldownKey } from "../../scripts/rules/modules.mjs";
import { blankBank, migrateBank } from "../../scripts/rules/state.mjs";
import { playerView } from "../../scripts/rules/secrets.mjs";
import { defaultCatalog } from "../../scripts/rules/data/index.mjs";
import { scriptedRoller } from "./helpers.mjs";
import { addManualBonus } from "../../scripts/rules/manual.mjs";

function code(fn) {
  try { fn(); } catch (e) { return e.code; }
  return null;
}
async function acode(p) {
  try { await p; } catch (e) { return e.code; }
  return null;
}
/** Roller que guarda (fórmula, meta) e devolve os totais dados. */
function metaRoller(totals) {
  const queue = [...totals];
  const calls = [];
  const roller = async (formula, meta) => {
    calls.push({ formula, meta });
    if (queue.length === 0) throw new Error(`metaRoller sem valores para ${formula}`);
    return { total: queue.shift() };
  };
  roller.calls = calls;
  return roller;
}
const ctxR = (vals = []) => ({ roller: metaRoller(vals) });

function st(role, tier = "comum", extra = {}) {
  return { id: `${role}-x`, role, tier, extraordinaryId: null, name: `${role} ${tier}`, status: "ativo", readyAtRest: null, suspect: false, count: 1, ...extra };
}
const xo = (role, extraordinaryId, extra = {}) => st(role, null, { extraordinaryId, name: "", id: extraordinaryId, ...extra });

function biz(id, { capital = 1000, accrued = 0, paid = 0 } = {}) {
  return {
    id, businessId: id, name: `Negócio ${id}`, level: 1, risk: "medio", skill: "inv", skillText: "Investigação", dc: 12,
    required: 3, profit: 500, capital, capitalSources: { founder: capital, city: 0, clients: {} }, progress: 1,
    startedAtRest: 0, lastTestedAtRest: 0, losses: { accrued, paid }, noProfit: false,
    flags: { firstTestDisadvantage: false, nextTestDisadvantage: false, skipTestsUntilRest: null }
  };
}

/** Banco aberto, nível 2 (gerente-1, escriba-1, avaliador-1, guarda-1..3, comuns), descanso 10. */
function mkBank({ level = 2, founder = 10000, extraStaff = [], modules = [], businesses = [biz("a", { accrued: 100 })], rest = 10 } = {}) {
  const b = blankBank();
  Object.assign(b, { id: "b", name: "Banco", founderActorId: "x", authorized: true, level });
  b.clock = { rest, openedAtRest: 0 };
  b.vault = { ...b.vault, size: "camara" };
  b.funds = { founder, items: [] };
  b.modules = modules;
  b.businesses = businesses;
  const req = defaultCatalog().levels[level].requiredStaff;
  for (const [role, n] of Object.entries(req)) {
    for (let i = 0; i < n; i++) b.staff.push(st(role, "comum", { id: `${role}-${i + 1}` }));
  }
  b.staff.push(...extraStaff);
  return b;
}

function contextOf(bank, { count = 2, mustInclude = null, loss = 100, lossPending = false, businessId = "a" } = {}) {
  return {
    complication: { type: "fraude", base: "media", severity: "media" }, businessId, businessIds: businessId ? [businessId] : [],
    loss, lossPending, count, wanted: count, mustInclude, source: "business-test",
    candidates: bank.staff.filter((s) => s.status === "ativo").map((s) => ({ staffId: s.id, name: s.name, role: s.role, extraordinaryId: s.extraordinaryId }))
  };
}

/**
 * Abre um caso: d6 secreto `roll`. A pendência secreta "case-setup" sempre vem (D-359): sem grupos, o helper a
 * confirma; com `culprit`/`answer`, responde; senão (há escolhas e nada foi dado) devolve a pendência aberta.
 */
async function opened(bank, suspects, { roll = 1, culprit, answer, ctxOpts = {} } = {}) {
  const ctx = ctxR([roll]);
  const r = await openCase(bank, { context: contextOf(bank, { count: suspects.length, ...ctxOpts }), suspects }, ctx);
  const setup = r.pending.find((p) => p.kind === "case-setup");
  if (culprit || answer || setup.context.groups.length === 0) {
    const s = setupCase(r.bank, r.caseId, { culprit, ...answer });
    return { ...s, events: [...r.events, ...s.events], caseId: r.caseId, open: r, roller: ctx.roller };
  }
  return { ...r, open: r, roller: ctx.roller };
}
const kase = (bank, id = "caso-1") => casesOf(bank).find((k) => k.id === id);
const staffIds = (bank) => bank.staff.map((s) => s.id);
const isSecret = (events, type) => events.filter((e) => e.type === type).every((e) => e.secret === true);

describe("B5 — bônus manuais nos testes de investigação", () => {
  it("[R-B5-03] [R-B5-04] bônus manuais ligados de investigação valem para o fundador e o investigador (D-391)", async () => {
    const b = mkBank({ extraStaff: [st("investigador", "comum", { id: "inv-1" })] });
    const r = await opened(b, ["gerente-1", "escriba-1", "guarda-1"], { roll: 3, culprit: "gerente-1" });
    let bank = addManualBonus(r.bank, { name: "Informante da guilda", target: "investigation", value: 2 }).bank;
    bank = addManualBonus(bank, { name: "Pista quente", target: "investigation", mode: "advantage" }).bank;
    bank = addManualBonus(bank, { name: "Desligado", target: "investigation", value: 9, active: false }).bank;
    const ctx = ctxR([4, 9]);
    const t = await investigate(bank, { caseId: "caso-1", founderBonus: 4 }, ctx);
    expect(ctx.roller.calls[0].meta).toMatchObject({
      mode: "advantage",
      bonusParts: [{ label: "Fundador: Inteligência (Investigação)", value: 4 }, { label: "Informante da guilda", value: 2, manual: true }]
    });
    expect(t.roll).toMatchObject({ die: 9, total: 15, success: true });
    expect(t.events.find((e) => e.type === "case-investigation")).toMatchObject({ manualBonuses: ["Informante da guilda", "Pista quente"] });
    expect(t.events.find((e) => e.type === "case-investigation").text).toMatch(/\(bônus manuais: Informante da guilda, Pista quente\)\.$/);
    // investigador: mesmo bônus manual; desvantagem manual anula a vantagem manual
    const dis = addManualBonus(bank, { name: "Testemunhas caladas", target: "investigation", mode: "disadvantage" }).bank;
    const c2 = ctxR([5]);
    const inv = await investigate(dis, { caseId: "caso-1", by: "investigator" }, c2);
    expect(c2.roller.calls[0].meta.mode).toBeNull();
    expect(c2.roller.calls[0].meta.bonusParts.at(-1)).toEqual({ label: "Informante da guilda", value: 2, manual: true });
    expect(inv.roll.total).toBe(5 + 3 + 2);
  });
});

describe("G05 — abrir o caso (suspeitos)", () => {
  it("[R-SUS-01] [R-COM-31] Fraude grave: o Mestre escolhe exatamente 2 suspeitos, um deles o gerente", async () => {
    const b = mkBank();
    const r = await applyComplication(b, { businessId: "a", type: "fraude", severity: "grave" }, ctxR());
    const p = r.pending.find((x) => x.kind === "open-case");
    const d = describePending(p);
    expect(d).toMatchObject({ kind: "open-case", blocking: true, secret: false });
    expect(d.groups).toEqual([{
      key: "suspects", label: "Suspeitos: escolha 2 (um deles gerente)", multiple: true, required: true, count: 2,
      options: p.context.candidates.map((x) => ({ id: x.staffId, label: `${x.name} (${defaultCatalog().roles[x.role].name})`, value: x.staffId }))
    }]);
    expect(await acode(applyDecision(r.bank, p, { suspects: ["escriba-1", "avaliador-1"] }, ctxR([1])))).toBe("INVALID_SUSPECTS");
    expect(await acode(applyDecision(r.bank, p, { suspects: ["gerente-1"] }, ctxR([1])))).toBe("INVALID_SUSPECTS");
    expect(await acode(applyDecision(r.bank, p, { suspects: ["gerente-1", "gerente-1"] }, ctxR([1])))).toBe("INVALID_SUSPECTS");
    expect(await acode(applyDecision(r.bank, p, { suspects: ["gerente-1", "fantasma"] }, ctxR([1])))).toBe("INVALID_SUSPECTS");
    expect(await acode(applyDecision(r.bank, p, {}, ctxR([1])))).toBe("INVALID_SUSPECTS");
    const ok = await applyDecision(r.bank, p, { suspects: ["gerente-1", "escriba-1"] }, ctxR([1]));
    expect(kase(ok.bank)).toMatchObject({
      id: "caso-1", name: "Caso 1: Fraude grave", status: "open", pendingId: p.id, loss: 250, lossPending: false,
      businessId: "a", complication: { type: "fraude", severity: "grave" }
    });
    expect(remainingSuspects(kase(ok.bank)).map((x) => x.staffId)).toEqual(["gerente-1", "escriba-1"]);
    // Assalto grave: um guarda ou escriba
    const g = openCaseGroups({ count: 2, mustInclude: ["guarda", "escriba"], candidates: [] });
    expect(g).toEqual([]);
    expect(openCaseGroups({ count: 3, mustInclude: null })).toEqual([]);
    const ctx = contextOf(b, { mustInclude: ["guarda", "escriba"] });
    expect(await acode(openCase(b, { context: ctx, suspects: ["gerente-1", "avaliador-1"] }, ctxR([1])))).toBe("INVALID_SUSPECTS");
    const gs = await openCase(b, { context: ctx, suspects: ["gerente-1", "guarda-2"] }, ctxR([1]));
    expect(gs.caseId).toBe("caso-1");
    // sem candidato da função exigida, a exigência não vale
    const semGerente = mkBank();
    semGerente.staff = semGerente.staff.filter((s) => s.role !== "gerente");
    const sg = await openCase(semGerente, { context: contextOf(semGerente, { mustInclude: "gerente" }), suspects: ["escriba-1", "guarda-1"] }, ctxR([1]));
    expect(sg.caseId).toBe("caso-1");
  });

  it("[R-SUS-02] [R-SUS-03] nível 1: 2 suspeitos; equipe menor que o número = todos (contados na hora da resposta)", async () => {
    const b1 = mkBank({ level: 1 });
    const r = await applyComplication(b1, { businessId: "a", type: "sabotagem", severity: "grave", choices: {} }, ctxR());
    const p = r.pending.find((x) => x.kind === "open-case");
    expect(p.context.count).toBe(2);
    expect(describePending(p).groups[0].count).toBe(2);
    // um candidato saiu antes da resposta: a escolha fica limitada aos que restam
    const b = mkBank();
    const ctx = contextOf(b, { count: 3 });
    const gone = removeStaff(b, "guarda-1", "saida", {}, undefined).bank;
    gone.staff = gone.staff.filter((s) => ["gerente-1", "escriba-1"].includes(s.id));
    const small = await openCase(gone, { context: ctx, suspects: ["gerente-1", "escriba-1"] }, ctxR([1]));
    expect(remainingSuspects(kase(small.bank))).toHaveLength(2);
    const none = { ...gone, staff: [] };
    const z = await openCase(none, { context: ctx, suspects: [] }, ctxR([]));
    expect(z.caseId).toBeNull();
    expect(z.events[0].type).toBe("suspects-none");
    expect(await acode(openCase(b, { context: {}, suspects: [] }, ctxR([])))).toBe("INVALID_PENDING");
    expect(await acode(openCase(b, undefined, ctxR([])))).toBe("INVALID_PENDING");
    // contexto mínimo; funcionário sem nome usa o nome da função
    const nameless = mkBank();
    nameless.staff[0].name = "";
    const min = await openCase(nameless, {
      context: { complication: { type: "assalto", severity: "grave" }, count: 2, candidates: [{ staffId: "gerente-1", role: "gerente" }, { staffId: "escriba-1", role: "escriba", name: "E" }] },
      suspects: ["gerente-1", "escriba-1"]
    }, ctxR([1]));
    expect(kase(min.bank)).toMatchObject({ source: null, businessId: null, businessIds: [], loss: 0, lossPending: false, name: "Caso 1: Assalto grave" });
    expect(kase(min.bank).suspects.map((x) => x.name)).toEqual(["Gerente", "E"]);
  });

  it("[R-SUS-04] com o caso aberto, os suspeitos continuam trabalhando (só ganham a marca de suspeito)", async () => {
    const b = mkBank();
    const r = await opened(b, ["gerente-1", "guarda-1"]);
    expect(r.bank.staff.filter((s) => s.suspect).map((s) => s.id)).toEqual(["gerente-1", "guarda-1"]);
    expect(r.bank.staff.every((s) => s.status === "ativo")).toBe(true);
    expect(r.events[0]).toEqual({
      type: "case-opened", caseId: "caso-1",
      text: "Caso 1: Fraude média aberto. Suspeitos: gerente comum, guarda comum (continuam trabalhando normalmente)."
    });
    expect(openCases(r.bank)).toHaveLength(1);
    expect(casesOf(b)).toEqual([]);
    expect(b.staff.some((s) => s.suspect)).toBe(false); // entrada intacta
    // segundo caso ganha outro id
    const two = await opened(r.bank, ["escriba-1", "avaliador-1"]);
    expect(two.caseId).toBe("caso-2");
  });

  it("[R-SUS-05] d6 SECRETO do Mestre: 1–2 sem culpado; 3–6 o Mestre escolhe o culpado (pendência secreta)", async () => {
    const b = mkBank();
    const none = await opened(b, ["gerente-1", "escriba-1"], { roll: 2 });
    expect(none.pending).toEqual([]);
    expect(kase(none.bank)).toMatchObject({ setupDone: true, culprit: { roll: 2, exists: false, staffId: null } });
    expect(none.events[1]).toMatchObject({ type: "case-culprit-roll", secret: true });
    const meta = none.roller.calls[0];
    expect(meta.formula).toBe("1d6");
    expect(meta.meta).toMatchObject({ kind: "case-culprit", secret: true, context: { caseId: "caso-1" } });
    expect(meta.meta.table.rows).toEqual([
      { range: [1, 2], label: "Sem culpado: foi um acidente ou um engano" },
      { range: [3, 6], label: "Há culpado: o Mestre escolhe um dos suspeitos" }
    ]);
    const yes = await opened(b, ["gerente-1", "escriba-1"], { roll: 3 });
    const p = yes.pending[0];
    expect(p).toMatchObject({ kind: "case-setup", secret: true });
    const d = describePending(p);
    expect(d).toMatchObject({ secret: true, blocking: true, title: "Caso: escolhas secretas do Mestre" });
    expect(d.groups.map((g) => g.key)).toEqual(["culprit"]);
    expect(d.groups[0].options.map((o) => o.id)).toEqual(["gerente-1", "escriba-1"]);
    expect(code(() => setupCase(yes.bank, "caso-1", {}))).toBe("CHOICE_REQUIRED");
    expect(code(() => setupCase(yes.bank, "caso-1", undefined))).toBe("CHOICE_REQUIRED");
    expect(code(() => setupCase(yes.bank, "caso-1", { culprit: "guarda-1" }))).toBe("INVALID_ANSWER");
    expect(await acode(investigate(yes.bank, { caseId: "caso-1", founderBonus: 3 }, ctxR([10])))).toBe("CASE_NOT_READY");
    const done = await applyDecision(yes.bank, p, { culprit: "escriba-1" }, ctxR());
    expect(kase(done.bank)).toMatchObject({ setupDone: true, culprit: { exists: true, staffId: "escriba-1" } });
    expect(done.events[0]).toMatchObject({ type: "case-culprit-chosen", secret: true });
    expect(code(() => setupCase(done.bank, "caso-1", { culprit: "escriba-1" }))).toBe("CASE_ALREADY_SET_UP");
  });

  it("[R-SUS-06] o Diabo contratual e o Vampiro banqueiro nunca são culpados (todos assim = sem culpado)", async () => {
    const b = mkBank({ extraStaff: [xo("gerente", "diabo-contratual"), xo("gerente", "vampiro-banqueiro")] });
    const auto = await opened(b, ["diabo-contratual", "escriba-1"], { roll: 6 });
    expect(auto.pending).toEqual([]);
    expect(kase(auto.bank).culprit).toEqual({ roll: 6, exists: true, staffId: "escriba-1", ineligible: false });
    expect(kase(auto.bank).suspects[0].name).toBe("Diabo contratual");
    const all = await opened(b, ["diabo-contratual", "vampiro-banqueiro"], { roll: 4 });
    expect(kase(all.bank).culprit).toEqual({ roll: 4, exists: false, staffId: null, ineligible: true });
    expect(all.events[1].text).toContain("nenhum suspeito pode sê-lo");
    // personalizado marcado como nunca culpado
    const cat = defaultCatalog();
    const custom = { ...cat, extraordinary: { ...cat.extraordinary, anjo: { ...cat.extraordinary["anjo-contador"], id: "anjo", effects: { neverCulprit: true } } } };
    const cb = mkBank({ extraStaff: [xo("tesoureiro", "anjo", { name: "Anjo" })] });
    const r = await openCase(cb, { context: contextOf(cb), suspects: ["anjo", "escriba-1"] }, { roller: metaRoller([5]), catalog: custom });
    expect(kase(r.bank).culprit.staffId).toBe("escriba-1");
  });
});

describe("G05 — abertura: investigador, Doppelgänger e Sabujo", () => {
  it("[R-INV-08] [R-INV-10] investigador Experiente/Mestre descarta um inocente ao abrir, nunca deixando menos de 2", async () => {
    const b = mkBank({ extraStaff: [st("investigador", "experiente", { id: "inv" })] });
    const r = await opened(b, ["gerente-1", "escriba-1", "guarda-1"], { roll: 4 });
    const groups = r.pending[0].context.groups;
    expect(groups.map((g) => g.key)).toEqual(["culprit", "discard"]);
    expect(groups[1]).toMatchObject({ required: true, label: "Investigador: descarte de imediato um suspeito inocente" });
    expect(code(() => setupCase(r.bank, "caso-1", { culprit: "gerente-1" }))).toBe("CHOICE_REQUIRED");
    expect(code(() => setupCase(r.bank, "caso-1", { culprit: "gerente-1", discard: "gerente-1" }))).toBe("INVALID_ANSWER");
    const s = setupCase(r.bank, "caso-1", { culprit: "gerente-1", discard: "guarda-1" });
    expect(remainingSuspects(kase(s.bank)).map((x) => x.staffId)).toEqual(["gerente-1", "escriba-1"]);
    expect(s.events.find((e) => e.type === "case-suspect-cleared")).toMatchObject({ by: "investigator", staffId: "guarda-1" });
    expect(s.bank.staff.find((x) => x.id === "guarda-1").suspect).toBe(false);
    // sem culpado: o descarte vem sozinho; com 2 suspeitos não há descarte
    const nc = await opened(b, ["gerente-1", "escriba-1", "guarda-1"], { roll: 1 });
    expect(nc.pending[0].context.groups.map((g) => g.key)).toEqual(["discard"]);
    const two = await opened(b, ["gerente-1", "escriba-1"], { roll: 1 });
    expect(two.pending).toEqual([]);
    // investigador comum não descarta; investigadores estão fora da lista de suspeitos.
    const comum = mkBank({ extraStaff: [st("investigador", "comum", { id: "inv" })] });
    expect((await opened(comum, ["gerente-1", "escriba-1", "guarda-1"], { roll: 1 })).pending).toEqual([]);
    expect(await acode(opened(b, ["inv", "escriba-1", "guarda-1"], { roll: 1 }))).toBe("INVALID_SUSPECTS");
  });

  it("[R-SUS-01] [R-INV-06] investigadores comuns e extraordinários ficam fora dos candidatos, inclusive em pendência antiga", async () => {
    const b = mkBank({ extraStaff: [st("investigador", "comum", { id: "inv" }), xo("investigador", "oraculo-cego", { id: "or" })] });
    b.staff = b.staff.filter((s) => ["inv", "or", "gerente-1"].includes(s.id));
    const r = await applyComplication(b, { type: "fraude", severity: "media", choices: {} }, ctxR());
    const p = r.pending.find((x) => x.kind === "open-case");
    expect(p.context).toMatchObject({ count: 1, candidates: [{ staffId: "gerente-1" }] });
    const old = contextOf(b);
    expect(openCaseGroups(old)[0]).toMatchObject({ count: 1, options: [{ id: "gerente-1" }] });
    expect(await acode(openCase(b, { context: old, suspects: ["inv"] }, ctxR([5])))).toBe("INVALID_SUSPECTS");
    const openedCase = await openCase(b, { context: old, suspects: ["gerente-1"] }, ctxR([5]));
    expect(kase(openedCase.bank).culprit.staffId).toBe("gerente-1");
    b.staff = b.staff.filter((s) => s.role === "investigador");
    const none = await applyComplication(b, { type: "fraude", severity: "media", choices: {} }, ctxR());
    expect(none.pending.some((x) => x.kind === "open-case")).toBe(false);
  });

  it("[R-INV-06] um caso antigo perde o investigador como suspeito e culpado ao ser carregado", async () => {
    const b = mkBank({ extraStaff: [st("investigador", "comum", { id: "inv", suspect: true })] });
    const r = await opened(b, ["gerente-1", "escriba-1"], { roll: 3, culprit: "gerente-1" });
    const k = kase(r.bank);
    k.suspects[0] = { staffId: "inv", role: "investigador", name: "Investigador Comum", status: "suspect" };
    k.culprit.staffId = "inv";
    k.watch = { staffId: "inv", sentinelStaffId: "sent" };
    const next = migrateBank(r.bank);
    expect(kase(next).suspects.map((x) => x.staffId)).toEqual(["escriba-1"]);
    expect(kase(next)).toMatchObject({ culprit: { exists: false, staffId: null, ineligible: true }, watch: null });
    expect(next.staff.find((s) => s.id === "inv").suspect).toBe(false);
    expect(kase(r.bank).culprit.staffId).toBe("inv");
    expect(migrateBank(next)).toEqual(next);
    expect(await acode(accuse(r.bank, { caseId: k.id, staffId: "inv" }, ctxR()))).toBe("NOT_SUSPECT");
    k.status = "closed";
    k.outcome = "fled";
    k.closedAtRest = 9;
    const oldFlight = migrateBank(r.bank);
    expect(kase(oldFlight)).toMatchObject({ status: "closed", outcome: "no-culprit", closedAtRest: 9 });
    expect(code(() => closeCase(oldFlight, k.id, { outcome: "caught" }))).toBe("CANNOT_CLOSE");
    k.outcome = "caught";
    expect(migrateBank(r.bank)).toEqual(r.bank);
    k.outcome = "fled";
    k.culprit.staffId = "escriba-1";
    expect(migrateBank(r.bank)).toEqual(r.bank);
  });

  it("[R-INV-06] [R-SUS-13] um descanso antigo retoma com as opções válidas e o salário correto", async () => {
    const b = mkBank({ extraStaff: [st("investigador", "comum", { id: "inv" }), xo("tesoureiro", "vampiro-banqueiro", { id: "vamp" })] });
    const openedCase = await opened(b, ["gerente-1", "escriba-1", "guarda-1"], { roll: 3 });
    const legacy = (suspects) => {
      const bank = structuredClone(openedCase.bank);
      const k = kase(bank);
      k.suspects = suspects.map((id) => {
        const s = bank.staff.find((x) => x.id === id);
        return { staffId: s.id, role: s.role, name: s.name, extraordinaryId: s.extraordinaryId, status: "suspect" };
      });
      k.oracle = { staffId: "inv", answer: true };
      bank.restRun = { rest: bank.clock.rest, open: [
        { id: "carregar", kind: "case-setup", context: { caseId: k.id, groups: [{ key: "culprit" }] } },
        { id: "revelar", kind: "case-reveal", context: { caseId: k.id }, options: [{ id: "inv" }] },
        { id: "ofensa", kind: "case-offended", context: { caseId: k.id, amount: 1234 } },
        { id: "sair", kind: "case-resign", context: { caseId: k.id } },
        { id: "preservar", kind: "client-offer" },
        { id: "outro", kind: "case-recovery", context: { caseId: k.id } }
      ] };
      return bank;
    };
    const single = migrateBank(legacy(["inv", "gerente-1"]));
    expect(kase(single)).toMatchObject({ culprit: { exists: true, staffId: "gerente-1" }, oracle: null });
    expect(single.restRun.open).toMatchObject([
      { id: "carregar", context: { groups: [] } },
      { id: "revelar", options: [{ id: "confirmar" }] },
      { id: "ofensa", context: { groups: [{ options: [{ id: "gerente-1", label: "gerente comum (Gerente) — 15 po" }] }, {}] } },
      { id: "sair", options: [{ id: "none" }] }, { id: "preservar" }, { id: "outro" }
    ]);
    const multi = migrateBank(legacy(["inv", "gerente-1", "escriba-1"]));
    expect(multi.restRun.open[0].context.groups[0].options.map((o) => o.id)).toEqual(["gerente-1", "escriba-1"]);
    expect(multi.restRun.open[1].options.map((o) => o.id)).toEqual(["gerente-1", "escriba-1"]);
    const vampire = migrateBank(legacy(["inv", "vamp"]));
    expect(kase(vampire).culprit).toMatchObject({ exists: false, staffId: null, ineligible: true });
    const none = migrateBank(legacy(["inv"]));
    expect(kase(none)).toMatchObject({ status: "closed", outcome: "no-culprit", closedAtRest: b.clock.rest });
    expect(none.restRun.open).toEqual([{ id: "preservar", kind: "client-offer" }]);
    const noChange = legacy(["gerente-1", "escriba-1"]);
    const adjustedPay = migrateBank(noChange).restRun.open;
    expect(adjustedPay[2].context.amount).toBeUndefined();
    expect(adjustedPay[2].context.groups[0].options.map((x) => x.label)).toEqual(["gerente comum (Gerente) — 15 po", "escriba comum (Escriba) — 5 po"]);
    expect(migrateBank({ schemaVersion: noChange.schemaVersion }).cases).toBeUndefined();
    expect(migrateBank({ schemaVersion: noChange.schemaVersion, cases: [{ id: "rascunho" }] }).cases).toEqual([{ id: "rascunho" }]);
  });

  it("[R-EXT-70] Doppelgänger: descarta um inocente uma vez por caso (na abertura ou depois) e cobra 100 po por caso resolvido", async () => {
    const b = mkBank({ extraStaff: [xo("investigador", "doppelganger-infiltrado", { id: "dop" })] });
    const r = await opened(b, ["gerente-1", "escriba-1", "guarda-1"], { roll: 5 });
    const g = r.pending[0].context.groups;
    expect(g.map((x) => x.key)).toEqual(["culprit", "doppelganger"]);
    expect(g[1]).toMatchObject({ required: false, label: "Doppelgänger infiltrado: descartar agora um suspeito inocente (opcional; pode ser depois)" });
    expect(code(() => setupCase(r.bank, "caso-1", { culprit: "gerente-1", doppelganger: "gerente-1" }))).toBe("INVALID_ANSWER");
    const now = setupCase(r.bank, "caso-1", { culprit: "gerente-1", doppelganger: "guarda-1" });
    expect(kase(now.bank)).toMatchObject({ doppelgangerUsed: true });
    expect(now.events.at(-1)).toMatchObject({ type: "case-suspect-cleared", by: "doppelganger" });
    expect(code(() => useDoppelganger(now.bank, { caseId: "caso-1", staffId: "escriba-1" }))).toBe("DOPPELGANGER_USED");
    // depois: sem staffId → pendência secreta para o Mestre
    const later = setupCase(r.bank, "caso-1", { culprit: "gerente-1", doppelganger: "" });
    expect(kase(later.bank).doppelgangerUsed).toBe(false);
    const ask = useDoppelganger(later.bank, { caseId: "caso-1" });
    expect(ask.pending[0]).toMatchObject({ kind: "case-discard", secret: true, context: { caseId: "caso-1", doppelgangerId: "dop" } });
    expect(ask.pending[0].options.map((o) => o.id)).toEqual(["escriba-1", "guarda-1"]);
    expect(await acode(applyDecision(later.bank, ask.pending[0], "gerente-1", ctxR()))).toBe("INVALID_ANSWER");
    expect(code(() => useDoppelganger(later.bank, { caseId: "caso-1", staffId: "gerente-1" }))).toBe("INVALID_ANSWER");
    const d = await applyDecision(later.bank, ask.pending[0], "escriba-1", ctxR());
    expect(remainingSuspects(kase(d.bank)).map((x) => x.staffId)).toEqual(["gerente-1", "guarda-1"]);
    expect(code(() => useDoppelganger(d.bank, { caseId: "caso-1" }))).toBe("DOPPELGANGER_USED");
    const min = await opened(b, ["gerente-1", "escriba-1"], { roll: 1 });
    expect(code(() => useDoppelganger(min.bank, { caseId: "caso-1" }))).toBe("MIN_SUSPECTS");
    expect(code(() => useDoppelganger(min.bank, { caseId: "caso-1", doppelgangerId: "outro" }))).toBe("NO_DOPPELGANGER");
    // cobrança ao resolver: acusa o culpado → case-fee
    const acc = await accuse(d.bank, { caseId: "caso-1", staffId: "gerente-1" }, ctxR());
    const fee = acc.pending.find((p) => p.kind === "case-fee");
    expect(fee).toMatchObject({ context: { staffId: "dop", amount: 100 }, prompt: "Doppelgänger infiltrado cobra 100 po de despesas de disfarce (Caso 1: Fraude média resolvido)." });
    const paid = await applyDecision(acc.bank, fee, "vault", ctxR());
    expect(paid.bank.funds.founder).toBe(acc.bank.funds.founder - 100);
    const ext = payCaseFee(acc.bank, fee.context, "external");
    expect(ext.bank.funds.founder).toBe(acc.bank.funds.founder);
    expect(code(() => payCaseFee(acc.bank, fee.context, "x"))).toBe("INVALID_ANSWER");
    // Doppelgänger + investigador Experiente com 3 suspeitos: só o descarte do investigador (mínimo de 2)
    const both = mkBank({ extraStaff: [xo("investigador", "doppelganger-infiltrado", { id: "dop" }), st("investigador", "experiente", { id: "inv" })] });
    const bo = await opened(both, ["gerente-1", "escriba-1", "guarda-1"], { roll: 1 });
    expect(bo.pending[0].context.groups.map((x) => x.key)).toEqual(["discard"]);
  });

  it("[R-EXT-68] Sabujo espectral: o Mestre dá uma pista vaga ao abrir (inconclusiva sem culpado)", async () => {
    const b = mkBank({ extraStaff: [xo("investigador", "sabujo-espectral", { id: "sab" })] });
    const r = await opened(b, ["gerente-1", "escriba-1"], { roll: 3 });
    const g = r.pending[0].context.groups;
    expect(g.map((x) => x.key)).toEqual(["culprit", "clue"]);
    expect(g[1]).toMatchObject({ input: "text", required: false, label: "Sabujo espectral: pista vaga sobre o culpado (uma função ou um traço dele)" });
    const s = setupCase(r.bank, "caso-1", { culprit: "escriba-1", clue: "  tem tinta nos dedos " });
    expect(kase(s.bank).clues).toEqual([{ staffId: "sab", rest: 10, text: "tem tinta nos dedos" }]);
    expect(s.events.at(-1)).toMatchObject({ type: "case-clue", text: "Caso 1: Fraude média — pista de Sabujo espectral: tem tinta nos dedos" });
    expect(s.events.at(-1).secret).toBeUndefined();
    const nc = await opened(b, ["gerente-1", "escriba-1"], { roll: 1 });
    expect(nc.pending[0].context.groups[0].label).toBe("Sabujo espectral: não há culpado — dê uma pista inconclusiva");
    const sn = setupCase(nc.bank, "caso-1", {});
    expect(kase(sn.bank).clues[0].text).toBeNull();
    expect(sn.events[0].text).toBe("Caso 1: Fraude média: Sabujo espectral dá uma pista vaga (o Mestre a descreve).");
    expect(await acode(opened(b, ["sab", "escriba-1"], { roll: 1 }))).toBe("INVALID_SUSPECTS");
  });
});

describe("G05 — investigar", () => {
  it("[R-SUS-10] [R-SUS-17] o fundador testa Int (Investigação) ou Sab (Intuição) contra a CD do nível; uma vez por descanso, e ainda testa negócios", async () => {
    const b = mkBank();
    const r = await opened(b, ["gerente-1", "escriba-1", "guarda-1"], { roll: 3, culprit: "gerente-1" });
    expect(investigationDc(r.bank)).toBe(15);
    expect(investigationDc({ level: 0 })).toBe(13);
    expect(investigationDc({ level: 3 })).toBe(17);
    const ctx = ctxR([8]);
    const t = await investigate(r.bank, { caseId: "caso-1", by: "founder", skill: "inv", founderBonus: 4 }, ctx);
    expect(ctx.roller.calls[0]).toEqual({
      formula: "1d20",
      meta: {
        kind: "check", checkType: "investigation", label: "Caso 1: Fraude média: investigação do fundador contra CD 15", secret: false, dc: 15,
        bonusParts: [{ label: "Fundador: Inteligência (Investigação)", value: 4 }], mode: null,
        modeSources: { advantage: false, disadvantage: false }, context: { caseId: "caso-1", by: "founder" }
      }
    });
    expect(t).toMatchObject({ success: false, roll: { total: 12, margin: -3 } });
    expect(t.events.at(-1).text).toBe("Caso 1: Fraude média: o fundador investiga — 12 contra CD 15: falha por 3.");
    expect(kase(t.bank).tests[0]).toMatchObject({ rest: 10, by: "founder", skill: "inv", total: 12, success: false });
    expect(await acode(investigate(t.bank, { caseId: "caso-1", founderBonus: 4 }, ctxR([10])))).toBe("FOUNDER_ALREADY_INVESTIGATED");
    // D-302: no mesmo descanso, o negócio ainda é testado
    const bt = await businessTest(t.bank, "a", ctxR([15]), { founderPresent: false });
    expect(bt.test.tested).toBe(true);
    const next = { ...t.bank, clock: { ...t.bank.clock, rest: 11 } };
    const c2 = ctxR([10]);
    await investigate(next, { caseId: "caso-1", skill: "ins", founderBonus: 2 }, c2);
    expect(c2.roller.calls[0].meta.bonusParts[0].label).toBe("Fundador: Sabedoria (Intuição)");
    expect(await acode(investigate(r.bank, { caseId: "caso-1", skill: "ath", founderBonus: 2 }, ctxR([10])))).toBe("INVALID_SKILL");
    expect(await acode(investigate(r.bank, { caseId: "caso-1", founderBonus: "3" }, ctxR([10])))).toBe("INVALID_BONUS");
    expect(await acode(investigate(r.bank, { caseId: "caso-1", by: "x" }, ctxR([10])))).toBe("INVALID_BY");
    expect(await acode(investigate(r.bank, undefined, ctxR([10])))).toBe("NOT_FOUND");
    // bônus manuais e desvantagem (B5)
    const c3 = ctxR([3, 18]);
    const m = await investigate(r.bank, { caseId: "caso-1", founderBonus: 0, extraBonusParts: [{ label: "Mestre", value: 2 }], disadvantage: true }, c3);
    expect(m.roll).toMatchObject({ die: 3, total: 5, mode: "disadvantage" });
    expect(m.events.find((e) => e.type === "case-investigation").text).toContain("investiga com desvantagem");
  });

  it("[R-SUS-11] cada sucesso faz o Mestre revelar um inocente (sempre pendência secreta; com um só inocente, sugerido)", async () => {
    const b = mkBank();
    const r = await opened(b, ["gerente-1", "escriba-1", "guarda-1"], { roll: 3, culprit: "gerente-1" });
    const t = await investigate(r.bank, { caseId: "caso-1", founderBonus: 5 }, ctxR([10]));
    expect(t.success).toBe(true);
    expect(t.events.at(-1).text).toContain("sucesso");
    const p = t.pending[0];
    expect(p).toMatchObject({ kind: "case-reveal", secret: true });
    expect(p.options.map((o) => o.id)).toEqual(["escriba-1", "guarda-1"]);
    expect(await acode(applyDecision(t.bank, p, "gerente-1", ctxR()))).toBe("INVALID_ANSWER");
    expect(code(() => revealInnocent(t.bank, "caso-1", undefined))).toBe("CHOICE_REQUIRED");
    const rv = await applyDecision(t.bank, p, "guarda-1", ctxR());
    expect(rv.events[0]).toMatchObject({ type: "case-suspect-cleared", by: "investigation", text: "Caso 1: Fraude média: guarda comum é inocente (revelado pela investigação)." });
    expect(kase(rv.bank).successes).toBe(1);
    expect(p.context.suggested).toBeNull();
    // 2 restantes com culpado: continua sendo pendência do Mestre (D-359), com o único inocente sugerido
    const n = { ...rv.bank, clock: { ...rv.bank.clock, rest: 11 } };
    const t2 = await investigate(n, { caseId: "caso-1", founderBonus: 5 }, ctxR([10]));
    expect(t2.pending[0]).toMatchObject({ kind: "case-reveal", secret: true, context: { suggested: "escriba-1" } });
    expect(t2.pending[0].options.map((o) => o.id)).toEqual(["escriba-1"]);
    const t2b = await applyDecision(t2.bank, t2.pending[0], "escriba-1", ctxR());
    expect(remainingSuspects(kase(t2b.bank)).map((x) => x.staffId)).toEqual(["gerente-1"]);
    // sem culpado e 2 restantes: o mesmo ritmo — uma pendência do Mestre (com 2 opções)
    const nc = await opened(b, ["gerente-1", "escriba-1"], { roll: 1 });
    const t3 = await investigate(nc.bank, { caseId: "caso-1", founderBonus: 5 }, ctxR([10]));
    expect(t3.pending.map((x) => x.kind)).toEqual(t2.pending.map((x) => x.kind));
    expect(t3.pending[0].options).toHaveLength(2);
  });

  it("[R-SUS-12] com um só suspeito, o sucesso revela a verdade e o fundador escolhe prender o culpado", async () => {
    const b = mkBank();
    const r = await opened(b, ["gerente-1", "escriba-1"], { roll: 3, culprit: "gerente-1" });
    const t0 = await investigate(r.bank, { caseId: "caso-1", founderBonus: 5 }, ctxR([10]));
    const t = await applyDecision(t0.bank, t0.pending[0], "escriba-1", ctxR());
    expect(caseView(playerView(t.bank), "caso-1").revealedCulpritId).toBeNull();
    const n = { ...t.bank, clock: { ...t.bank.clock, rest: 11 } };
    const truth = await investigate(n, { caseId: "caso-1", founderBonus: 5 }, ctxR([10]));
    expect(truth.events.find((e) => e.type === "case-truth")).toMatchObject({ culprit: true, staffId: "gerente-1" });
    expect(kase(truth.bank)).toMatchObject({ status: "open", revealedCulpritId: "gerente-1", outcome: null });
    expect(caseView(playerView(truth.bank), "caso-1").revealedCulpritId).toBe("gerente-1");
    expect(staffIds(truth.bank)).toContain("gerente-1");
    expect(caseOptions(truth.bank, "caso-1").founderCanInvestigate).toBe(false);
    expect(await acode(investigate(truth.bank, { caseId: "caso-1", founderBonus: 5 }, ctxR()))).toBe("CULPRIT_REVEALED");
    const caught = closeCase(truth.bank, "caso-1", { outcome: "caught" });
    expect(kase(caught.bank)).toMatchObject({ status: "closed", outcome: "caught", closedAtRest: 11 });
    expect(staffIds(caught.bank)).not.toContain("gerente-1");
    expect(vacancies(caught.bank).gerente).toBe(1);
    expect(caught.events.find((e) => e.type === "staff-removed").reason).toBe("prisao");
    // sem culpado
    const nc = await opened(b, ["gerente-1", "escriba-1"], { roll: 1 });
    const a = await investigate(nc.bank, { caseId: "caso-1", founderBonus: 5 }, ctxR([10]));
    const a2 = await applyDecision(a.bank, a.pending[0], "escriba-1", ctxR());
    const last = await investigate({ ...a2.bank, clock: { ...a2.bank.clock, rest: 11 } }, { caseId: "caso-1", founderBonus: 5 }, ctxR([10]));
    expect(last.events.find((e) => e.type === "case-truth")).toMatchObject({ culprit: false, text: "Caso 1: Fraude média: a investigação revela a verdade — gerente comum é inocente, e nunca houve culpado." });
    expect(kase(last.bank)).toMatchObject({ status: "closed", outcome: "no-culprit", recovery: null });
    expect(staffIds(last.bank)).toContain("gerente-1");
    // sucessos acumulados: ao responder com um só suspeito, a verdade vem no lugar da revelação
    const acc = await investigate(nc.bank, { caseId: "caso-1", founderBonus: 5 }, ctxR([10]));
    const other = await investigate(acc.bank, { caseId: "caso-1", founderBonus: 5 }, ctxR([10])).catch((e) => e.code);
    expect(other).toBe("FOUNDER_ALREADY_INVESTIGATED");
    const first = await applyDecision(acc.bank, acc.pending[0], "gerente-1", ctxR());
    const stacked = revealInnocent(first.bank, "caso-1", "gerente-1");
    expect(kase(stacked.bank).outcome).toBe("no-culprit");
    expect(code(() => revealInnocent(stacked.bank, "caso-1", "x"))).toBe("CASE_CLOSED");
  });

  it("[R-SUS-13] falha por 5+: o culpado foge (vaga aberta); sem culpado, um suspeito se ofende e exige uma folha extra", async () => {
    const b = mkBank({ extraStaff: [xo("investigador", "doppelganger-infiltrado", { id: "dop" })] });
    const r = await opened(b, ["gerente-1", "escriba-1"], { roll: 3, culprit: "escriba-1" });
    const soft = await investigate(r.bank, { caseId: "caso-1", founderBonus: 0 }, ctxR([11]));
    expect(soft.success).toBe(false);
    expect(kase(soft.bank).status).toBe("open");
    const f = await investigate(r.bank, { caseId: "caso-1", founderBonus: 0 }, ctxR([10]));
    expect(f.events.find((e) => e.type === "case-culprit-fled").text).toBe("escriba comum foge: era o culpado. A vaga fica aberta (gancho para recuperá-lo em aventura).");
    expect(kase(f.bank)).toMatchObject({ status: "closed", outcome: "fled" });
    expect(vacancies(f.bank).escriba).toBe(1);
    expect(f.pending.some((p) => p.kind === "case-fee")).toBe(false); // fuga: o caso não foi resolvido
    // sem culpado: pendência do suspeito ofendido
    const nc = await opened(b, ["gerente-1", "escriba-1"], { roll: 2 });
    const o = await investigate(nc.bank, { caseId: "caso-1", founderBonus: 0 }, ctxR([1]));
    const payLines = payrollLines(o.bank);
    const amount = payLines.find((x) => x.staffId === "gerente-1").amount;
    const scribeAmount = payLines.find((x) => x.staffId === "escriba-1").amount;
    const p = o.pending.find((x) => x.kind === "case-offended");
    const d = describePending(p);
    expect(d.groups.map((g) => g.key)).toEqual(["suspect", "choice"]);
    expect(d.groups[0].options.map((x) => x.label)).toEqual([
      `gerente comum (Gerente) — ${amount} po`, `escriba comum (Escriba) — ${scribeAmount} po`
    ]);
    expect(d.groups[1].options.map((x) => x.id)).toEqual(["pay-vault", "pay-external", "leave"]);
    expect(await acode(applyDecision(o.bank, p, { suspect: "guarda-1", choice: "leave" }, ctxR()))).toBe("INVALID_ANSWER");
    expect(await acode(applyDecision(o.bank, p, { suspect: "gerente-1" }, ctxR()))).toBe("CHOICE_REQUIRED");
    expect(await acode(applyDecision(o.bank, p, { suspect: "gerente-1", choice: "x" }, ctxR()))).toBe("INVALID_ANSWER");
    expect(code(() => resolveOffended(o.bank, "caso-1", undefined))).toBe("CHOICE_REQUIRED");
    const pv = await applyDecision(o.bank, p, { suspect: "gerente-1", choice: "pay-vault" }, ctxR());
    expect(pv.bank.funds.founder).toBe(o.bank.funds.founder - amount);
    expect(pv.events.at(-1)).toMatchObject({ type: "case-suspect-stays", amount });
    const pe = await applyDecision(o.bank, p, { suspect: "escriba-1", choice: "pay-external" }, ctxR());
    expect(pe.bank.funds.founder).toBe(o.bank.funds.founder);
    expect(pe.events.at(-1)).toMatchObject({ type: "case-suspect-stays", amount: scribeAmount });
    const lv = await applyDecision(o.bank, p, { suspect: "gerente-1", choice: "leave" }, ctxR());
    expect(staffIds(lv.bank)).not.toContain("gerente-1");
    expect(kase(lv.bank).status).toBe("open");
    const lv2 = resolveOffended(lv.bank, "caso-1", { staffId: "escriba-1", choice: "leave" });
    expect(kase(lv2.bank)).toMatchObject({ status: "closed", outcome: "no-culprit" }); // sem ninguém: encerra
    expect(lv2.pending.some((x) => x.kind === "case-fee")).toBe(true);
  });

  it("[R-SUS-13] cobra só um salário quando o suspeito pertence a um grupo de funcionários iguais", async () => {
    const b = mkBank({ extraStaff: [xo("guarda", "esqueletos-vigias", { id: "esq", count: 3 })] });
    delete b.staff.find((x) => x.id === "escriba-1").count; // banco gravado sem quantidade explícita
    const r = await opened(b, ["esq", "escriba-1"], { roll: 1 });
    const failed = await investigate(r.bank, { caseId: "caso-1", founderBonus: 0 }, ctxR([1]));
    const p = failed.pending.find((x) => x.kind === "case-offended");
    const paid = await applyDecision(failed.bank, p, { suspect: "esq", choice: "pay-vault" }, ctxR());
    const pay = payrollLines(b).find((x) => x.staffId === "esq").amount / 3;
    expect(paid.bank.funds.founder).toBe(b.funds.founder - pay);
    expect(paid.bank.staff.find((x) => x.id === "esq").count).toBe(3);
  });

  it("[R-INV-04] [R-INV-07] [R-INV-11] ao fim do descanso, o investigador testa sozinho cada caso aberto, com o bônus dele", async () => {
    const b = mkBank({ extraStaff: [st("investigador", "comum", { id: "inv" })] });
    let r = await opened(b, ["gerente-1", "escriba-1"], { roll: 1 });
    r = await opened(r.bank, ["guarda-1", "escriba-1"], { roll: 1 });
    const pend = await opened(r.bank, ["guarda-2", "guarda-3"], { roll: 3 }); // caso 3: abertura pendente
    const ctx = ctxR([5, 6]);
    const t = await investigatorRestTests(pend.bank, ctx);
    expect(t.results).toEqual([
      { caseId: "caso-1", roll: expect.objectContaining({ total: 8, bonus: 3 }), success: false },
      { caseId: "caso-2", roll: expect.objectContaining({ total: 9, bonus: 3 }), success: false }
    ]);
    expect(ctx.roller.calls[0].meta.bonusParts).toEqual([{ label: "Investigador (Comum)", value: 3 }]);
    expect(kase(t.bank, "caso-1").investigatorTestedAtRest).toBe(10);
    const again = await investigatorRestTests(t.bank, ctxR([]));
    expect(again.results).toEqual([]);
    expect(await acode(investigate(t.bank, { caseId: "caso-1", by: "investigator" }, ctxR([10])))).toBe("INVESTIGATOR_ALREADY_TESTED");
    // vaga de investigador: só o fundador
    const sem = await opened(mkBank(), ["gerente-1", "escriba-1"], { roll: 1 });
    expect(await acode(investigate(sem.bank, { caseId: "caso-1", by: "investigator" }, ctxR()))).toBe("NO_INVESTIGATOR");
    const none = await investigatorRestTests(sem.bank, ctxR([]));
    expect(none.events[0].text).toContain("só avança pelas investigações do fundador");
    // extraordinário: rótulo "extraordinário"
    const ex = await opened(mkBank({ extraStaff: [xo("investigador", "oraculo-cego", { id: "or" })] }), ["gerente-1", "escriba-1"], { roll: 1 });
    const c2 = ctxR([5]);
    await investigatorRestTests(ex.bank, c2);
    expect(c2.roller.calls[0].meta.bonusParts).toEqual([{ label: "Investigador (extraordinário)", value: 4 }]);
  });

  it("[R-INV-05] sucessos do fundador e do investigador contam para o mesmo caso", async () => {
    const b = mkBank({ extraStaff: [st("investigador", "mestre", { id: "inv" })] });
    const r = await opened(b, ["gerente-1", "escriba-1", "guarda-1"], { roll: 1, answer: { discard: "guarda-1" } });
    const f = await investigate(r.bank, { caseId: "caso-1", founderBonus: 5 }, ctxR([10]));
    const f2 = await applyDecision(f.bank, f.pending[0], "escriba-1", ctxR());
    const t = await investigatorRestTests(f2.bank, ctxR([10]));
    expect(kase(t.bank)).toMatchObject({ successes: 2, status: "closed", outcome: "no-culprit" });
  });

  it("[R-INV-09] investigador Mestre: a falha por 5 ou mais dele conta como falha comum (a do fundador não)", async () => {
    const b = mkBank({ extraStaff: [st("investigador", "mestre", { id: "inv" })] });
    const r = await opened(b, ["gerente-1", "escriba-1"], { roll: 3, culprit: "escriba-1" });
    const t = await investigatorRestTests(r.bank, ctxR([1]));
    expect(t.events.find((e) => e.type === "case-investigation-softened")).toBeDefined();
    expect(kase(t.bank).status).toBe("open");
    const f = await investigate(r.bank, { caseId: "caso-1", founderBonus: 0 }, ctxR([1]));
    expect(kase(f.bank).outcome).toBe("fled");
  });

  it("[R-MOD-30] Sala de Interrogatórios: 1×/7, um teste de investigação com vantagem (fundador ou investigador)", async () => {
    const b = mkBank({ modules: [INTERROGATION_ROOM_ID], extraStaff: [st("investigador", "comum", { id: "inv" })] });
    const r = await opened(b, ["gerente-1", "escriba-1"], { roll: 1 });
    const ctx = ctxR([4, 16]);
    const t = await investigate(r.bank, { caseId: "caso-1", founderBonus: 0, useInterrogationRoom: true }, ctx);
    expect(t.roll).toMatchObject({ dice: [4, 16], die: 16, mode: "advantage", success: true });
    expect(ctx.roller.calls[0].meta.mode).toBe("advantage");
    expect(t.bank.cooldowns[moduleCooldownKey(INTERROGATION_ROOM_ID)]).toBe(10);
    expect(t.events.some((e) => e.type === "module-used")).toBe(true);
    expect(caseOptions(t.bank, "caso-1").interrogationRoom.available).toBe(false);
    expect(await acode(investigatorRestTests(t.bank, ctxR([10, 10]), { interrogationRoomCaseId: "caso-1" }))).toBe("MODULE_RECHARGING");
    const inv = await investigatorRestTests(r.bank, ctxR([2, 19]), { interrogationRoomCaseId: "caso-1" });
    expect(inv.results[0].roll.mode).toBe("advantage");
    expect(await acode(investigate((await opened(mkBank(), ["gerente-1", "escriba-1"], { roll: 1 })).bank, { caseId: "caso-1", founderBonus: 0, useInterrogationRoom: true }, ctxR([5])))).toBe("MODULE_NOT_INSTALLED");
  });

  it("[R-MOD-30] permite escolher a Sala antes do dado quando está disponível e respeita a recarga", async () => {
    const b = mkBank({ modules: [INTERROGATION_ROOM_ID], extraStaff: [st("investigador", "comum", { id: "inv" })] });
    const r = await opened(b, ["gerente-1", "escriba-1"], { roll: 1 });
    const choices = [];
    const context = (accept, values) => {
      const ctx = ctxR(values);
      ctx.chooseInterrogationRoom = async (option) => {
        expect(ctx.roller.calls).toHaveLength(0);
        choices.push(option);
        return accept;
      };
      return ctx;
    };
    const args = { caseId: "caso-1", founderBonus: 0 };
    const declined = await investigate(r.bank, args, context(false, [15]));
    expect(declined.roll.mode).toBeNull();
    expect(caseOptions(declined.bank, args.caseId).interrogationRoom.available).toBe(true);
    const accepted = await investigate(r.bank, args, context(true, [8, 17]));
    expect(accepted.roll).toMatchObject({ mode: "advantage", dice: [8, 17] });
    const inv = await investigatorRestTests(accepted.bank, context(true, [10]));
    expect(inv.results[0].roll.mode).toBeNull();
    await investigate(r.bank, { ...args, useInterrogationRoom: true }, context(false, [15, 17]));
    expect(choices).toEqual([
      { caseId: "caso-1", name: "Caso 1: Fraude média", by: "founder" },
      { caseId: "caso-1", name: "Caso 1: Fraude média", by: "founder" }
    ]);
  });
});

describe("G05 — ecos", () => {
  it("[R-SUS-07] a cada 3 descansos com o caso aberto, d6 secreto: eco com 1–4 havendo culpado, só 1–2 sem culpado", async () => {
    const b = mkBank();
    let r = await opened(b, ["gerente-1", "escriba-1"], { roll: 3, culprit: "escriba-1" });
    r = await opened(r.bank, ["guarda-1", "guarda-2"], { roll: 1 });
    expect(kase(r.bank).nextEchoAtRest).toBe(13);
    const early = await caseEchoes({ ...r.bank, clock: { ...r.bank.clock, rest: 12 } }, ctxR([]));
    expect(early.events).toEqual([]);
    const at = { ...r.bank, clock: { ...r.bank.clock, rest: 13 } };
    const ctx = ctxR([3, 6, 3]);
    const e = await caseEchoes(at, ctx);
    // caso 1 (culpado): 3 → eco; d6 = 6 (nada). Caso 2 (sem culpado): 3 → nada
    expect(ctx.roller.calls.map((x) => x.meta.kind)).toEqual(["case-echo-check", "case-echo", "case-echo-check"]);
    expect(ctx.roller.calls[0].meta).toMatchObject({ secret: true, table: { rows: [{ range: [1, 4], label: "Ocorre um eco" }, { range: [5, 6], label: "Nada acontece" }] } });
    expect(ctx.roller.calls[2].meta.table.rows[0].range).toEqual([1, 2]);
    expect(ctx.roller.calls[1].meta.table.rows).toHaveLength(6);
    expect(ctx.roller.calls[1].meta.secret).toBe(true);
    expect(isSecret(e.events, "case-echo-check")).toBe(true);
    expect(e.events.find((x) => x.type === "case-echo")).toMatchObject({ echoId: "nada-acontece", roll: 6 });
    expect(kase(e.bank, "caso-1").nextEchoAtRest).toBe(16);
    expect(kase(e.bank, "caso-2").echoes).toEqual([{ rest: 13, check: 3, echoId: null, roll: null }]);
    // caso sem as escolhas da abertura não tem eco
    const p = await opened(mkBank(), ["gerente-1", "escriba-1"], { roll: 3 });
    expect((await caseEchoes({ ...p.bank, clock: { ...p.bank.clock, rest: 13 } }, ctxR([]))).events).toEqual([]);
  });

  it("[R-SUS-09] eco 1 pequeno desvio, 2 clima ruim, 3 boatos, 5 uma pista, 6 nada; d6 inválido", async () => {
    const b = mkBank({ businesses: [biz("a", { capital: 1000 }), biz("b", { capital: 2000 }), biz("c", { capital: 500 })] });
    const r = await opened(b, ["gerente-1", "escriba-1"], { roll: 3, culprit: "escriba-1" });
    const at = { ...r.bank, clock: { ...r.bank.clock, rest: 13 } };
    const folha = payroll(at);
    const e1 = await caseEchoes(at, ctxR([1, 1]));
    expect(e1.bank.funds.founder).toBe(10000 - folha);
    expect(e1.events.find((x) => x.type === "case-echo").text).toBe("Caso 1: Fraude média — eco: Pequeno desvio: perde-se o valor de uma folha.");
    const poor = await caseEchoes({ ...at, funds: { founder: 10, items: [] } }, ctxR([1, 1]));
    expect(poor.bank.funds.founder).toBe(0);
    expect(poor.events.find((x) => x.type === "case-echo-short")).toMatchObject({ amount: folha, taken: 10 });
    const broke = await caseEchoes({ ...at, funds: { founder: 0, items: [] } }, ctxR([1, 1]));
    expect(broke.events.find((x) => x.type === "case-echo-short").taken).toBe(0);
    const e2 = await caseEchoes(at, ctxR([2, 2]));
    expect(hasEchoBusinessDisadvantage(e2.bank)).toBe(true);
    expect(e2.bank.effects[0]).toMatchObject({ kind: ECHO_BUSINESS_DISADVANTAGE, untilRest: null });
    const used = consumeEchoBusinessDisadvantage(e2.bank);
    expect(used.consumed).toBe(true);
    expect(hasEchoBusinessDisadvantage(used.bank)).toBe(false);
    expect(consumeEchoBusinessDisadvantage(used.bank)).toMatchObject({ consumed: false, events: [] });
    const e3 = await caseEchoes(at, ctxR([3, 3]));
    expect(e3.bank.businesses.find((x) => x.id === "b").losses.accrued).toBe(60); // 3% de 2.000 (D-316)
    const nob = await caseEchoes({ ...at, businesses: [] }, ctxR([4, 3]));
    expect(nob.events.find((x) => x.type === "case-echo-no-business")).toBeDefined();
    const e5 = await caseEchoes(at, ctxR([2, 5]));
    expect(kase(e5.bank).nextAdvantage).toBe(true);
    const inv = await investigate(e5.bank, { caseId: "caso-1", founderBonus: 0 }, ctxR([3, 9]));
    expect(inv.roll).toMatchObject({ mode: "advantage", die: 9 });
    expect(kase(inv.bank).nextAdvantage).toBe(false);
    expect(await acode(caseEchoes(at, ctxR([1, 7])))).toBe("INVALID_ROLL");
  });

  it("[R-SUS-09] [R-EXT-61] eco 4: um suspeito pede demissão (nunca o culpado nem o vigiado pela Sentinela)", async () => {
    const b = mkBank({ extraStaff: [xo("guarda", "sentinela-de-olhos-multiplos", { id: "sent" })] });
    const r = await opened(b, ["gerente-1", "escriba-1", "guarda-1"], { roll: 3, culprit: "gerente-1" });
    const at = { ...r.bank, clock: { ...r.bank.clock, rest: 13 } };
    const e = await caseEchoes(at, ctxR([1, 4]));
    const p = e.pending[0];
    expect(p).toMatchObject({ kind: "case-resign", secret: true });
    expect(p.options.map((o) => o.id)).toEqual(["escriba-1", "guarda-1"]);
    expect(await acode(applyDecision(e.bank, p, "gerente-1", ctxR()))).toBe("INVALID_ANSWER");
    const d = await applyDecision(e.bank, p, "guarda-1", ctxR());
    expect(d.events[0].text).toBe("guarda comum pede demissão; a vaga fica aberta.");
    expect(staffIds(d.bank)).not.toContain("guarda-1");
    // vigiado: fica de fora; sobra um → ainda pendência do Mestre, com ele sugerido (D-359)
    const w = watchSuspect(at, { caseId: "caso-1", staffId: "escriba-1" });
    const e2p = await caseEchoes(w.bank, ctxR([1, 4]));
    expect(e2p.pending[0]).toMatchObject({ kind: "case-resign", secret: true, context: { suggested: "guarda-1" } });
    const e2 = await applyDecision(e2p.bank, e2p.pending[0], "guarda-1", ctxR());
    expect(e2.events.find((x) => x.type === "case-suspect-resigned").staffId).toBe("guarda-1");
    // ninguém pode sair: pendência com a opção "ninguém"
    const w2 = await caseEchoes(e2.bank, ctxR([])); // não é hora
    expect(w2.events).toEqual([]);
    const later = { ...e2.bank, clock: { ...e2.bank.clock, rest: 16 } };
    const e3p = await caseEchoes(later, ctxR([1, 4]));
    expect(e3p.pending[0].options).toEqual([{ id: RESIGN_NONE, label: "Ninguém pode sair: o eco não tem efeito" }]);
    expect(e3p.pending[0].context.suggested).toBe(RESIGN_NONE);
    expect(code(() => resignSuspect(e3p.bank, "caso-1", "gerente-1"))).toBe("INVALID_ANSWER");
    const e3 = await applyDecision(e3p.bank, e3p.pending[0], RESIGN_NONE, ctxR());
    expect(e3.events.find((x) => x.type === "case-echo-no-effect")).toBeDefined();
    expect(code(() => resignSuspect(at, "caso-1", RESIGN_NONE))).toBe("INVALID_ANSWER"); // havia quem pudesse sair
    // sem culpado: o último a sair encerra o caso
    const nc = await opened(mkBank(), ["gerente-1", "escriba-1"], { roll: 1 });
    const n1 = await caseEchoes({ ...nc.bank, clock: { ...nc.bank.clock, rest: 13 } }, ctxR([1, 4]));
    const n2 = resignSuspect(n1.bank, "caso-1", "gerente-1");
    expect(code(() => resignSuspect(n2.bank, "caso-1", "gerente-1"))).toBe("INVALID_ANSWER");
    const n3 = resignSuspect(n2.bank, "caso-1", "escriba-1");
    expect(kase(n3.bank)).toMatchObject({ status: "closed", outcome: "no-culprit" });
    expect(code(() => resignSuspect(n3.bank, "caso-1", "x"))).toBe("CASE_CLOSED");
  });
});

describe("G05 — Sentinela, Oráculo, acusar e desfecho", () => {
  it("[R-EXT-61] Sentinela vigia um suspeito por vez: o vigiado não foge", async () => {
    const b = mkBank({ extraStaff: [xo("guarda", "sentinela-de-olhos-multiplos", { id: "sent" })] });
    let r = await opened(b, ["gerente-1", "escriba-1"], { roll: 3, culprit: "escriba-1" });
    r = await opened(r.bank, ["guarda-1", "guarda-2"], { roll: 1 });
    expect(code(() => watchSuspect(r.bank, { caseId: "caso-1", staffId: "guarda-1" }))).toBe("NOT_SUSPECT");
    expect(code(() => watchSuspect(r.bank, { caseId: "caso-1", staffId: "escriba-1", sentinelId: "x" }))).toBe("NO_SENTINEL");
    expect(code(() => watchSuspect(mkBank(), { caseId: "caso-1" }))).toBe("NOT_FOUND");
    const w2 = watchSuspect(r.bank, { caseId: "caso-2", staffId: "guarda-1" });
    const w = watchSuspect(w2.bank, { caseId: "caso-1", staffId: "escriba-1" });
    expect(kase(w.bank, "caso-1").watch).toEqual({ staffId: "escriba-1", sentinelStaffId: "sent" });
    expect(kase(w.bank, "caso-2").watch).toBeNull(); // um por vez
    expect(w.events[0].text).toBe("Caso 1: Fraude média: Sentinela de olhos múltiplos vigia escriba comum.");
    expect(caseView(w.bank, "caso-1").suspects[1].watched).toBe(true);
    const f = await investigate(w.bank, { caseId: "caso-1", founderBonus: 0 }, ctxR([1]));
    expect(kase(f.bank).status).toBe("open");
    expect(f.events.find((e) => e.type === "case-flee-blocked").secret).toBe(true);
    // Sentinela fora da equipe: a vigilância não vale mais
    const gone = removeStaff(w.bank, "sent", "saida", {}).bank;
    expect(caseView(gone, "caso-1")).toMatchObject({ watch: null, suspects: [{ watched: false }, { watched: false }] });
    expect(code(() => watchSuspect(gone, { caseId: "caso-1", staffId: "escriba-1" }))).toBe("NO_SENTINEL");
    const f2 = await investigate(gone, { caseId: "caso-1", founderBonus: 0 }, ctxR([1]));
    expect(kase(f2.bank).outcome).toBe("fled");
    const un = watchSuspect(w.bank, { caseId: "caso-1", staffId: null });
    expect(kase(un.bank).watch).toBeNull();
    expect(caseOptions(w.bank, "caso-1").sentinels).toEqual([{ staffId: "sent", name: "Sentinela de olhos múltiplos" }]);
  });

  it("[R-EXT-72] Oráculo cego: 1×/caso, resposta verdadeira; visões 1×/15 descansos", async () => {
    const b = mkBank({ extraStaff: [xo("investigador", "oraculo-cego", { id: "or" })] });
    let r = await opened(b, ["gerente-1", "escriba-1"], { roll: 3, culprit: "escriba-1" });
    r = await opened(r.bank, ["guarda-1", "guarda-2"], { roll: 1 });
    expect(caseOptions(r.bank, "caso-1").oracle).toEqual([{ staffId: "or", name: "Oráculo cego", available: true }]);
    expect(code(() => askOracle(r.bank, { caseId: "caso-1", staffId: "guarda-1" }))).toBe("NOT_SUSPECT");
    const yes = askOracle(r.bank, { caseId: "caso-1", staffId: "escriba-1" });
    expect(yes.answer).toBe(true);
    expect(yes.events[0].text).toBe("Oráculo cego responde: escriba comum É o culpado.");
    expect(yes.bank.cooldowns[oracleCooldownKey("or")]).toBe(10);
    const no = askOracle(r.bank, { caseId: "caso-1", staffId: "gerente-1", oracleId: "or" });
    expect(no.answer).toBe(false);
    expect(no.events[0].text).toContain("NÃO é");
    expect(code(() => askOracle(yes.bank, { caseId: "caso-1", staffId: "gerente-1" }))).toBe("ORACLE_USED");
    expect(code(() => askOracle(yes.bank, { caseId: "caso-2", staffId: "guarda-1" }))).toBe("ORACLE_RECHARGING");
    const next = { ...yes.bank, clock: { ...yes.bank.clock, rest: 15 } };
    expect(askOracle(next, { caseId: "caso-2", staffId: "guarda-1" }).answer).toBe(false);
    expect(code(() => askOracle(r.bank, { caseId: "caso-1", staffId: "escriba-1", oracleId: "x" }))).toBe("NO_ORACLE");
    const unavailable = removeStaff(r.bank, "or", "saida").bank;
    expect(code(() => askOracle(unavailable, { caseId: "caso-1", staffId: "escriba-1" }))).toBe("NO_ORACLE");
    expect(code(() => askOracle(unavailable, undefined))).toBe("NOT_FOUND");
    expect(code(() => useDoppelganger(unavailable, undefined))).toBe("NOT_FOUND");
    expect(code(() => watchSuspect(unavailable, undefined))).toBe("NOT_FOUND");
  });

  it("[R-SUS-14] acusar: o acusado sai (vaga aberta) e há Revolta leve; culpado encerra, inocente continua, sem culpado encerra", async () => {
    const b = mkBank();
    const r = await opened(b, ["gerente-1", "escriba-1", "guarda-1"], { roll: 3, culprit: "escriba-1" });
    expect(await acode(accuse(r.bank, { caseId: "caso-1", staffId: "avaliador-1" }, ctxR()))).toBe("NOT_SUSPECT");
    const inn = await accuse(r.bank, { caseId: "caso-1", staffId: "gerente-1" }, ctxR());
    expect(inn.culprit).toBe(false);
    expect(staffIds(inn.bank)).not.toContain("gerente-1");
    expect(vacancies(inn.bank).gerente).toBe(1);
    expect(inn.events.find((e) => e.type === "staff-removed").reason).toBe("saida");
    const rev = inn.pending.find((p) => p.kind === "complication-choice");
    expect(rev.context.request).toMatchObject({ type: "revolta", severity: "leve", source: "acusação" });
    expect(describePending(rev).groups.map((g) => g.key)).toContain("revoltaLeve");
    expect(kase(inn.bank).status).toBe("open");
    expect(inn.events.find((e) => e.type === "case-accused-innocent").text).toBe("gerente comum era inocente: o caso continua.");
    const cul = await accuse(inn.bank, { caseId: "caso-1", staffId: "escriba-1" }, ctxR());
    expect(cul.culprit).toBe(true);
    expect(cul.events.find((e) => e.type === "staff-removed").reason).toBe("prisao");
    expect(kase(cul.bank)).toMatchObject({ status: "closed", outcome: "caught", recovery: { loss: 100, amount: 50 } });
    expect(await acode(accuse(cul.bank, { caseId: "caso-1", staffId: "guarda-1" }, ctxR()))).toBe("CASE_CLOSED");
    const nc = await opened(b, ["gerente-1", "escriba-1"], { roll: 1 });
    const n = await accuse(nc.bank, { caseId: "caso-1", staffId: "gerente-1" }, ctxR());
    expect(kase(n.bank)).toMatchObject({ status: "closed", outcome: "no-culprit", recovery: null });
    expect(await acode(accuse(nc.bank, undefined, ctxR()))).toBe("NOT_FOUND");
    // acusado que já tinha saído da equipe (sem refreshCases): nada a remover
    const gone = removeStaff(r.bank, "guarda-1", "saida", {}).bank;
    const ag = await accuse(gone, { caseId: "caso-1", staffId: "guarda-1" }, ctxR());
    expect(ag.events.some((e) => e.type === "staff-removed")).toBe(false);
  });

  it("[R-SUS-15] desfecho: preso o culpado, recupera metade da perda (abate a perda pendente do negócio, o resto ao fundador)", async () => {
    // perda 100 ainda acumulada no negócio (não paga): 50 deixam de ser descontados
    const b = mkBank();
    const r = await opened(b, ["gerente-1", "escriba-1"], { roll: 3, culprit: "escriba-1" });
    const a = await accuse(r.bank, { caseId: "caso-1", staffId: "escriba-1" }, ctxR());
    expect(a.bank.businesses[0].losses.accrued).toBe(50);
    expect(a.bank.funds.founder).toBe(10000);
    expect(a.events.find((e) => e.type === "case-recovery").text).toBe("Caso 1: Fraude média: o fundador recupera metade da perda (100 po → 50 po): 50 po deixam de ser descontados de Negócio a.");
    // parte já paga: o resto volta ao saldo
    const pb = mkBank({ businesses: [biz("a", { accrued: 100, paid: 80 })] });
    const pr = await opened(pb, ["gerente-1", "escriba-1"], { roll: 3, culprit: "escriba-1" });
    const pa = await accuse(pr.bank, { caseId: "caso-1", staffId: "escriba-1" }, ctxR());
    expect(kase(pa.bank).recovery).toEqual({ loss: 100, amount: 50, toBusiness: 20, toFounder: 30 });
    expect(pa.bank.funds.founder).toBe(10030);
    expect(pa.bank.ledger.at(-1)).toMatchObject({ type: "recuperacao", amount: 30 });
    // negócio já concluído: tudo ao fundador
    const gb = mkBank({ businesses: [] });
    const gr = await opened(gb, ["gerente-1", "escriba-1"], { roll: 3, culprit: "escriba-1" });
    const ga = await accuse(gr.bank, { caseId: "caso-1", staffId: "escriba-1" }, ctxR());
    expect(ga.events.find((e) => e.type === "case-recovery").text).toBe("Caso 1: Fraude média: o fundador recupera metade da perda (100 po → 50 po): 50 po voltam ao saldo do fundador no cofre.");
    // perda zero
    const zb = await opened(mkBank(), ["gerente-1", "escriba-1"], { roll: 3, culprit: "escriba-1", ctxOpts: { loss: 0, businessId: null } });
    const za = await accuse(zb.bank, { caseId: "caso-1", staffId: "escriba-1" }, ctxR());
    expect(za.events.find((e) => e.type === "case-recovery").text).toBe("Caso 1: Fraude média: o fundador recupera metade da perda (0 po → 0 po).");
    // perda ainda pendente (assalto narrado): o Mestre informa
    const lp = await opened(mkBank(), ["gerente-1", "escriba-1"], { roll: 3, culprit: "escriba-1", ctxOpts: { loss: 0, lossPending: true, businessId: null } });
    const la = await accuse(lp.bank, { caseId: "caso-1", staffId: "escriba-1" }, ctxR());
    const rp = la.pending.find((p) => p.kind === "case-recovery");
    expect(describePending(rp).groups).toEqual([{ key: "loss", label: "Perda da complicação de origem (po)", multiple: false, required: true, input: "number", options: [] }]);
    expect(await acode(applyDecision(la.bank, rp, { loss: -1 }, ctxR()))).toBe("INVALID_AMOUNT");
    const done = await applyDecision(la.bank, rp, { loss: 301 }, ctxR());
    expect(done.bank.funds.founder).toBe(10151);
    expect(code(() => recoverCaseLoss(done.bank, "caso-1", 10))).toBe("CANNOT_CLOSE");
    // setCaseLoss com o caso aberto
    const sl = setCaseLoss(lp.bank, "caso-1", 200);
    expect(kase(sl.bank)).toMatchObject({ loss: 200, lossPending: false });
    expect(code(() => setCaseLoss(lp.bank, "caso-1", "x"))).toBe("INVALID_AMOUNT");
    expect(code(() => setCaseLoss(done.bank, "caso-1", 1))).toBe("CASE_CLOSED");
  });

  it("[R-SUS-15] fugitivo recapturado em aventura (closeCase caught); o Mestre pode encerrar (dropped)", async () => {
    const b = mkBank();
    const r = await opened(b, ["gerente-1", "escriba-1"], { roll: 3, culprit: "escriba-1" });
    const f = await investigate(r.bank, { caseId: "caso-1", founderBonus: 0 }, ctxR([1]));
    expect(code(() => closeCase(f.bank, "caso-1", { outcome: "dropped" }))).toBe("CANNOT_CLOSE");
    const c = closeCase(f.bank, "caso-1", { outcome: "caught" });
    expect(kase(c.bank)).toMatchObject({ outcome: "caught", recovery: { amount: 50 } });
    expect(code(() => closeCase(c.bank, "caso-1", { outcome: "caught" }))).toBe("CANNOT_CLOSE");
    expect(code(() => closeCase(c.bank, "caso-1", {}))).toBe("INVALID_OUTCOME");
    expect(code(() => closeCase(c.bank, "caso-1"))).toBe("INVALID_OUTCOME");
    const open = closeCase(r.bank, "caso-1", { outcome: "caught" });
    expect(staffIds(open.bank)).not.toContain("escriba-1");
    const d = closeCase(r.bank, "caso-1", { outcome: "dropped" });
    expect(kase(d.bank)).toMatchObject({ outcome: "dropped", recovery: null });
    expect(d.events[0].text).toBe("Caso 1: Fraude média encerrado: encerrado pelo Mestre, sem recuperação.");
    const nc = await opened(b, ["gerente-1", "escriba-1"], { roll: 1 });
    expect(code(() => closeCase(nc.bank, "caso-1", { outcome: "caught" }))).toBe("CANNOT_CLOSE");
    expect(code(() => closeCase(nc.bank, "zz", { outcome: "caught" }))).toBe("NOT_FOUND");
  });
});

describe("G05 — visões, opções e saídas por outros motivos", () => {
  it("[R-SUS-05] a visão dos jogadores nunca mostra o culpado nem se há culpado; a do Mestre mostra", async () => {
    const b = mkBank();
    const r = await opened(b, ["gerente-1", "escriba-1"], { roll: 4, culprit: "escriba-1" });
    const e = await caseEchoes({ ...r.bank, clock: { ...r.bank.clock, rest: 13 } }, ctxR([5]));
    const pub = caseView(e.bank, "caso-1");
    expect(pub.secret).toBeUndefined();
    expect(JSON.stringify(pub)).not.toContain("culprit");
    expect(pub).toMatchObject({ ready: true, dc: 15, remaining: ["gerente-1", "escriba-1"], echoes: [], nextEchoAtRest: 16 });
    const gm = caseView(e.bank, "caso-1", { forGM: true });
    expect(gm.secret).toEqual({
      culpritRoll: 4, hasCulprit: true, culpritStaffId: "escriba-1", culpritName: "escriba comum", ineligible: false,
      echoChecks: [{ rest: 13, check: 5, echoId: null, roll: null }]
    });
    const nc = await opened(b, ["gerente-1", "escriba-1"], { roll: 1 });
    expect(caseView(nc.bank, "caso-1", { forGM: true }).secret.culpritName).toBeNull();
    const e2 = await caseEchoes({ ...r.bank, clock: { ...r.bank.clock, rest: 13 } }, ctxR([1, 6]));
    expect(caseView(e2.bank, "caso-1").echoes).toEqual([{ rest: 13, echoId: "nada-acontece", name: "Nada acontece" }]);
    expect(casesView(e2.bank)).toHaveLength(1);
    expect(casesView(mkBank())).toEqual([]);
    const closed = closeCase(r.bank, "caso-1", { outcome: "dropped" });
    expect(caseView(closed.bank, "caso-1").nextEchoAtRest).toBeNull();
    expect(code(() => caseView(b, "x"))).toBe("NOT_FOUND");
  });

  it("[R-SUS-05] o ritmo não denuncia o culpado: com ou sem culpado, a abertura sempre espera o Mestre e a visão dos jogadores é igual", async () => {
    const b = mkBank();
    const ctx = contextOf(b);
    const sem = await openCase(b, { context: ctx, suspects: ["gerente-1", "escriba-1"] }, ctxR([1]));
    const com = await openCase(b, { context: ctx, suspects: ["gerente-1", "escriba-1"] }, ctxR([5]));
    expect(sem.pending.map((p) => [p.kind, p.secret])).toEqual([["case-setup", true]]);
    expect(com.pending.map((p) => [p.kind, p.secret])).toEqual([["case-setup", true]]);
    expect(sem.pending[0].prompt).toBe("Caso 1: Fraude média: confirme a abertura do caso (nada a escolher).");
    expect(caseView(sem.bank, "caso-1")).toEqual(caseView(com.bank, "caso-1"));
    expect(caseOptions(sem.bank, "caso-1")).toEqual(caseOptions(com.bank, "caso-1"));
    expect(caseView(sem.bank, "caso-1").ready).toBe(false);
    const pub = (r) => r.events.filter((e) => !e.secret).map((e) => e.text);
    expect(pub(sem)).toEqual(pub(com));
    const sOk = setupCase(sem.bank, "caso-1", {});
    const cOk = setupCase(com.bank, "caso-1", { culprit: "escriba-1" });
    expect(caseView(sOk.bank, "caso-1")).toEqual(caseView(cOk.bank, "caso-1"));
    expect(caseOptions(sOk.bank, "caso-1")).toEqual(caseOptions(cOk.bank, "caso-1"));
    expect(pub(sOk)).toEqual(pub(cOk));
  });

  it("[R-SUS-10] caseOptions: o que o fundador e a equipe podem fazer agora", async () => {
    const b = mkBank({ extraStaff: [xo("investigador", "doppelganger-infiltrado", { id: "dop" })] });
    const r = await opened(b, ["gerente-1", "escriba-1"], { roll: 1 });
    expect(caseOptions(r.bank, "caso-1")).toEqual({
      ready: true, founderCanInvestigate: true,
      investigator: { present: true, bonus: 5, category: "extraordinario", testedThisRest: false },
      interrogationRoom: { installed: false, available: false, nextAvailableAtRest: null },
      oracle: [], doppelganger: [{ staffId: "dop", name: "Doppelgänger infiltrado", available: false }], sentinels: [], canAccuse: true
    });
    const p = await opened(b, ["gerente-1", "escriba-1", "guarda-1"], { roll: 3 });
    expect(caseOptions(p.bank, "caso-1")).toMatchObject({ ready: false, founderCanInvestigate: false, canAccuse: false, doppelganger: [{ available: false }] });
    const ok = setupCase(p.bank, "caso-1", { culprit: "gerente-1" });
    expect(caseOptions(ok.bank, "caso-1").doppelganger[0].available).toBe(true);
    const t = await investigate(ok.bank, { caseId: "caso-1", founderBonus: 0 }, ctxR([12]));
    expect(caseOptions(t.bank, "caso-1").founderCanInvestigate).toBe(false);
    expect(code(() => caseOptions(t.bank, "zz"))).toBe("NOT_FOUND");
  });

  it("[R-SUS-04] suspeito que sai da equipe por outro motivo deixa de ser suspeito; se era o culpado, o caso se encerra como fuga", async () => {
    const b = mkBank({ extraStaff: [st("investigador", "comum", { id: "inv" })] });
    let r = await opened(b, ["gerente-1", "escriba-1", "guarda-1"], { roll: 3, culprit: "escriba-1" });
    r = await opened(r.bank, ["guarda-2", "guarda-3"], { roll: 1 });
    const g = removeStaff(r.bank, "guarda-1", "morte", {}).bank;
    const f = refreshCases(g);
    expect(f.events[0]).toMatchObject({ type: "case-suspect-gone", staffId: "guarda-1" });
    expect(kase(f.bank).status).toBe("open");
    const g2 = removeStaff(f.bank, "escriba-1", "prisao", {}).bank;
    const f2 = await caseEchoes(g2, ctxR([]));
    expect(kase(f2.bank)).toMatchObject({ status: "closed", outcome: "fled" });
    const g3 = removeStaff(removeStaff(f2.bank, "guarda-2", "saida", {}).bank, "guarda-3", "saida", {}).bank;
    const f3 = await investigatorRestTests(g3, ctxR([]));
    expect(kase(f3.bank, "caso-2")).toMatchObject({ status: "closed", outcome: "no-culprit" });
    expect(f3.results).toEqual([]);
  });

  it("[R-EXT-61] Esqueletos suspeitos: sai uma unidade; a marca de suspeito acompanha os casos abertos", async () => {
    const b = mkBank({ extraStaff: [xo("guarda", "esqueletos-vigias", { id: "esq", count: 3 })] });
    const r = await opened(b, ["esq", "escriba-1"], { roll: 3, culprit: "esq" });
    expect(kase(r.bank).suspects[0].name).toBe("Esqueletos vigias");
    const a = await accuse(r.bank, { caseId: "caso-1", staffId: "esq" }, ctxR());
    expect(a.bank.staff.find((s) => s.id === "esq")).toMatchObject({ count: 2, suspect: false });
  });
});
