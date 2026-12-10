import { describe, it, expect } from "vitest";
import {
  PENDING_KINDS, isBlockingPending, describePending, applyDecision, dismissPending, runBusinessTest
} from "../../scripts/rules/decisions.mjs";
import { addEffect } from "../../scripts/rules/clock.mjs";
import { ECHO_BUSINESS_DISADVANTAGE } from "../../scripts/rules/cases.mjs";
import { blankBank } from "../../scripts/rules/state.mjs";
import { defaultCatalog } from "../../scripts/rules/data/index.mjs";
import { startBusiness, businessTest } from "../../scripts/rules/business.mjs";
import { acceptClient, presentClient, clientRestCheck } from "../../scripts/rules/clients.mjs";
import { assaultPrompt, resolveAssault } from "../../scripts/rules/assault.mjs";
import { complicationOptions } from "../../scripts/rules/complications.mjs";
import { removeStaff } from "../../scripts/rules/staff.mjs";
import { scriptedRoller } from "./helpers.mjs";

async function acode(p) {
  try { await p; } catch (e) { return e.code; }
  return null;
}
function code(fn) {
  try { fn(); } catch (e) { return e.code; }
  return null;
}
const ctxR = (vals) => ({ roller: scriptedRoller(vals) });

function mkBank({ level = 1, rest = 5, founder = 5000, city = 2000, size = "camara", items = [], modules = [], founderPresent = false } = {}) {
  const b = blankBank();
  Object.assign(b, { id: "b", name: "Banco", founderActorId: "a", authorized: true, level, founderPresent });
  b.clock = { rest, openedAtRest: 0 };
  b.vault = { ...b.vault, size };
  b.funds = { founder, items };
  b.deposits = { city, debt: 0 };
  b.modules = modules;
  b.offers = Object.keys(defaultCatalog().businesses);
  const req = defaultCatalog().levels[level].requiredStaff;
  for (const [role, n] of Object.entries(req)) {
    for (let i = 0; i < n; i++) {
      b.staff.push({ id: `${role}-${i + 1}`, role, tier: "comum", extraordinaryId: null, name: `${role} comum`, status: "ativo", readyAtRest: null, suspect: false, count: 1 });
    }
  }
  return b;
}
async function withBusiness(bank, businessId) {
  const r = await startBusiness(bank, { businessId, gmApproved: true }, ctxR([]));
  return { bank: r.bank, id: r.entry.id };
}
const later = (bank, n = 1) => ({ ...bank, clock: { ...bank.clock, rest: bank.clock.rest + n } });

describe("decisions — tipos de pendência", () => {
  it("[R-REQ-11] classifica cada tipo de pendência do núcleo como bloqueante ou lembrete (D-262)", () => {
    const blocking = Object.keys(PENDING_KINDS).filter((k) => PENDING_KINDS[k].blocking);
    expect(blocking).toEqual([
      "complication", "complication-choice", "open-case", "case-setup", "case-reveal", "case-resign", "case-discard",
      "case-offended", "case-fee", "case-recovery", "resolve-assault", "assault-reroll", "assault-items", "business-founder-test"
    ]);
    expect(Object.keys(PENDING_KINDS).filter((k) => !PENDING_KINDS[k].blocking)).toEqual([
      "client-offer", "choose-free-enchantment", "client-return-due", "sentimental-object", "client-favor", "crown-crime", "vault-overfull"
    ]);
    expect(isBlockingPending({ kind: "resolve-assault" })).toBe(true);
    expect(isBlockingPending({ kind: "client-favor" })).toBe(false);
    expect(isBlockingPending({ kind: "nova" })).toBe(false);
    expect(isBlockingPending(undefined)).toBe(false);
  });
});

describe("decisions — describePending (forma única para a interface)", () => {
  it("[R-REQ-11] opções simples viram o grupo `choice`; complication-choice mantém os grupos", async () => {
    const p = assaultPrompt(mkBank(), {});
    const d = describePending(p);
    expect(d).toMatchObject({ id: p.id, kind: "resolve-assault", title: "Assalto", blocking: true, text: p.prompt });
    expect(d.groups).toEqual([{
      key: "choice", label: "Decisão", multiple: false, required: true,
      options: [
        { id: "roll", label: p.options[0].label, value: "roll" },
        { id: "narrate", label: p.options[1].label, value: "narrate" }
      ]
    }]);
    let bank = mkBank();
    let id;
    ({ bank, id } = await withBusiness(bank, "emprestimo-a-artesaos"));
    const choice = complicationOptions(bank, { businessId: id, type: "revolta", severity: "leve" }).pending;
    const dc = describePending(choice);
    expect(dc.blocking).toBe(true);
    expect(dc.groups.map((g) => g.key)).toEqual(["revoltaLeve", "payNow"]);
    expect(describePending({ ...choice, context: {} }).groups).toEqual([]);
  });

  it("[R-REQ-11] gemas levadas (lista múltipla), bônus do fundador (número), encantamento e campos faltando", () => {
    const items = describePending({ id: "i", kind: "assault-items", prompt: "x", context: { value: 100, items: [{ id: "g1", name: "Rubi", value: 500 }] } });
    expect(items.groups).toEqual([{
      key: "items", label: "Itens levados (cerca de 100 po)", multiple: true, required: false,
      options: [{ id: "g1", label: "Rubi (500 po)", value: "g1" }]
    }]);
    expect(describePending({ id: "i", kind: "assault-items", context: { value: 0 } }).groups[0].options).toEqual([]);
    const founder = describePending({ id: "f", kind: "business-founder-test", prompt: "p", context: { entryId: "e", skill: "inv" } });
    expect(founder.groups[0]).toMatchObject({ key: "bonus", input: "number", required: false, options: [] });
    const ench = describePending({ id: "e", kind: "choose-free-enchantment", prompt: "p", options: [{ id: "olho-vigilante", label: "Olho" }], context: {} });
    expect(ench).toMatchObject({ blocking: false, title: "Encantamento do arquimago" });
    expect(ench.groups[0]).toMatchObject({ key: "choice", label: "Encantamento", options: [{ id: "olho-vigilante", value: "olho-vigilante" }] });
    const odd = describePending({ id: "z", kind: "nova" });
    expect(odd).toEqual({ id: "z", kind: "nova", title: "Aviso", text: "", blocking: false, secret: false, groups: [{ key: "choice", label: "Decisão", multiple: false, required: true, options: [] }] });
    expect(code(() => describePending(null))).toBe("UNKNOWN_PENDING");
  });
});

describe("decisions — applyDecision", () => {
  it("[R-REQ-11] complicação simples: aplica sem escolhas, ou vira complication-choice quando há decisão", async () => {
    let bank = mkBank();
    let id;
    ({ bank, id } = await withBusiness(bank, "emprestimo-a-artesaos"));
    const pend = (severity) => ({
      id: "c", kind: "complication", prompt: "p", options: [{ id: "apply", label: "Aplicar" }],
      context: { complication: { type: "revolta", severity }, businessIds: [id], source: "payroll-unpaid" }
    });
    const media = await applyDecision(bank, pend("media"), "apply", ctxR([]));
    expect(media.result).toMatchObject({ type: "revolta", severity: "media" });
    expect(media.bank.businesses[0].losses.accrued).toBe(25);
    const paid = await applyDecision(bank, pend("media"), { choice: "apply", payNow: true }, ctxR([]));
    expect(paid.bank.businesses[0].losses.paid).toBe(25);
    const leve = await applyDecision(bank, pend("leve"), undefined, ctxR([]));
    expect(leve.result).toBeNull();
    expect(leve.pending[0].kind).toBe("complication-choice");
    const chosen = await applyDecision(bank, leve.pending[0], { choice: "apply", revoltaLeve: "payroll" }, ctxR([]));
    expect(chosen.bank.businesses[0].losses.accrued).toBe(25);
    expect(await acode(applyDecision(bank, leve.pending[0], null, ctxR([])))).toBe("CHOICE_REQUIRED");
  });

  it("[R-REQ-11] assalto: rolar, rolar com o mendigo, narrar; Mural (rerrolar/aceitar) e gemas levadas", async () => {
    const items = [{ id: "g1", name: "Rubi", value: 500 }];
    const bank = mkBank({ founder: 1000, city: 2000, items, modules: ["mural-dos-procurados"] });
    const p = assaultPrompt(bank, {});
    const narr = await applyDecision(bank, p, "narrate", ctxR([]));
    expect(narr.events[0]).toMatchObject({ type: "assault-narrate", great: false, source: "random" });
    expect(narr.bank).toEqual(bank);
    const great = await applyDecision(bank, { ...p, context: { ...p.context, great: true } }, "narrate", ctxR([]));
    expect(great.events[0].text).toMatch(/grande assalto/);
    expect(await acode(applyDecision(bank, p, "voar", ctxR([])))).toBe("INVALID_ANSWER");
    // Segurança 0; CD 13. 1d20 = 10 → falha por 3 (10%); o Mural oferece rerrolar.
    const failed = await applyDecision(bank, p, "roll", ctxR([10]));
    expect(failed.pending.map((x) => x.kind)).toEqual(["assault-reroll"]);
    const noMural = await applyDecision(bank, p, { choice: "roll", reroll: false }, ctxR([10]));
    expect(noMural.losses).toMatchObject({ founder: 100, city: 200, items: 50 });
    const rr = await applyDecision(failed.bank, failed.pending[0], "reroll", ctxR([20]));
    expect(rr.roll.success).toBe(true);
    const ac = await applyDecision(failed.bank, failed.pending[0], "accept", ctxR([]));
    expect(ac.losses).toMatchObject({ founder: 100 });
    const itemsPending = ac.pending.find((x) => x.kind === "assault-items");
    const taken = await applyDecision(ac.bank, itemsPending, { items: ["g1"] }, ctxR([]));
    expect(taken.bank.funds.items).toEqual([]);
    expect(taken.value).toBe(500);
    const none = await applyDecision(ac.bank, itemsPending, "choose", ctxR([]));
    expect(none.events.map((e) => e.type)).toEqual(["assault-items-none"]);
    expect(none.bank.funds.items).toHaveLength(1);
    expect(await acode(applyDecision(ac.bank, itemsPending, { items: "g1" }, ctxR([])))).toBe("INVALID_ANSWER");
  });

  it("[R-REQ-11] aviso do mendigo: usa a entrada da pendência (ou recusa se não houver)", async () => {
    let bank = mkBank();
    bank = (await acceptClient(bank, "moedas-do-mendigo")).bank;
    const p = assaultPrompt(bank, {});
    expect(p.options.map((o) => o.id)).toContain("roll-beggar");
    const r = await applyDecision(bank, p, "roll-beggar", ctxR([10]));
    expect(r.roll.security).toBe(3);
    expect(r.roll.success).toBe(true);
    const noEntry = { ...p, context: { ...p.context, beggarEntryId: null } };
    const r2 = await applyDecision(bank, noEntry, "roll-beggar", ctxR([10]));
    expect(r2.roll.security).toBe(3);
    expect(await acode(applyDecision(r.bank, noEntry, "roll-beggar", ctxR([10])))).toBe("PERK_UNAVAILABLE");
  });

  it("[R-REQ-11] teste do fundador com gerente vago: com bônus testa (e checa complicação); sem bônus, não testa", async () => {
    let bank = mkBank({ founderPresent: true });
    let id;
    ({ bank, id } = await withBusiness(bank, "penhores"));
    bank = removeStaff(bank, "gerente-1", "saida").bank;
    bank = later(bank);
    const t = await businessTest(bank, id, ctxR([]));
    const p = t.pending[0];
    expect(p.kind).toBe("business-founder-test");
    // 1d20 3 + 5 = 8 contra CD 10: falha, risco baixo → complicação; d6 1 = Calote leve (3% de 300 = 9).
    const r = await applyDecision(bank, p, { bonus: 5 }, ctxR([3, 1]));
    expect(r.test).toMatchObject({ roller: "fundador", total: 8 });
    expect(r.complication).toMatchObject({ type: "calote", severity: "leve" });
    expect(r.result.losses[0].amount).toBe(9);
    for (const skip of [{}, { bonus: null }, { bonus: "" }]) {
      const s = await applyDecision(bank, p, skip, ctxR([]));
      expect(s.events[0]).toMatchObject({ type: "business-test-skipped", reason: "founder-skipped" });
      expect(s.bank).toEqual(bank);
    }
    expect(await acode(applyDecision(bank, p, { bonus: "5" }, ctxR([])))).toBe("INVALID_ANSWER");
    expect(await acode(applyDecision(bank, p, { bonus: Number.NaN }, ctxR([])))).toBe("INVALID_ANSWER");
    expect(await acode(applyDecision(bank, p, { bonus: 5 }, ctxR([]), { remote: true }))).toBe("REMOTE_TEST_UNAVAILABLE");
    // D-364: as opções do negócio (businessOpts) chegam ao teste do fundador; indisponível vira aviso.
    const op = await applyDecision(bank, p, { bonus: 5 }, ctxR([3, 1]), { businessOpts: { [id]: { useSphinxAdvantage: true } } });
    expect(op.events[0]).toMatchObject({ type: "business-option-unavailable", options: ["useSphinxAdvantage"] });
    expect(op.test).toMatchObject({ roller: "fundador", total: 8 });
    const other = await applyDecision(bank, p, { bonus: 5 }, ctxR([3, 1]), { businessOpts: { outro: { useSphinxAdvantage: true } } });
    expect(other.events.some((e) => e.type === "business-option-unavailable")).toBe(false);
  });

  it("[R-REQ-11] clientes: aceitar/recusar oferta, encantamento do arquimago e devolução na data", async () => {
    const bank = mkBank({ level: 3, size: "camara" });
    const offer = presentClient(bank, "dote-de-uma-noiva").pending[0];
    const acc = await applyDecision(bank, offer, { choice: "accept", returnAtRest: 9 }, ctxR([]));
    expect(acc.bank.clients[0]).toMatchObject({ clientId: "dote-de-uma-noiva", returnAtRest: 9 });
    const dec = await applyDecision(bank, offer, "decline", ctxR([]));
    expect(dec.events[0].type).toBe("client-declined");
    const due = clientRestCheck(later(acc.bank, 4));
    const p = due.pending[0];
    expect(p.kind).toBe("client-return-due");
    const back = await applyDecision(due.bank, p, "return", ctxR([]));
    expect(back.bank.clients).toEqual([]);
    const wait = await applyDecision(due.bank, p, "later", ctxR([]));
    expect(wait).toEqual({ bank: due.bank, events: [], pending: [] });
    const arq = await acceptClient(bank, "cofre-de-um-arquimago");
    const choose = arq.pending[0];
    expect(choose.kind).toBe("choose-free-enchantment");
    const g1 = await applyDecision(arq.bank, choose, { enchantmentId: "olho-vigilante" }, ctxR([]));
    expect(g1.bank.vault.enchantments).toEqual([{ id: "olho-vigilante", source: "arquimago", clientId: arq.entry.id }]);
    const g2 = await applyDecision(arq.bank, choose, "tempera-ana", ctxR([]));
    expect(g2.bank.vault.enchantments[0].id).toBe("tempera-ana");
    expect(await acode(applyDecision(arq.bank, choose, {}, ctxR([])))).toBe("INVALID_ANSWER");
  });

  it("[R-REQ-11] lembretes são só vistos; tipo desconhecido e resposta inválida são recusados", async () => {
    const bank = mkBank();
    for (const kind of ["sentimental-object", "client-favor", "crown-crime", "vault-overfull"]) {
      const r = await applyDecision(bank, { id: `x-${kind}`, kind, prompt: "Aviso.", options: [{ id: "ok", label: "Entendido" }] }, "ok", ctxR([]));
      expect(r.bank).toEqual(bank);
      expect(r.events[0]).toMatchObject({ type: "pending-dismissed", pendingId: `x-${kind}`, kind });
    }
    expect(await acode(applyDecision(bank, { id: "n", kind: "nova" }, "ok", ctxR([])))).toBe("UNKNOWN_PENDING");
    expect(await acode(applyDecision(bank, undefined, "ok", ctxR([])))).toBe("UNKNOWN_PENDING");
    const p = assaultPrompt(bank, {});
    expect(await acode(applyDecision(bank, p, 3, ctxR([])))).toBe("INVALID_ANSWER");
    expect(await acode(applyDecision(bank, p, ["roll"], ctxR([])))).toBe("INVALID_ANSWER");
    expect(await acode(applyDecision(bank, { ...p, options: undefined }, "roll", ctxR([])))).toBe("INVALID_ANSWER");
  });
});

describe("decisions — dismissPending", () => {
  it("[R-REQ-11] descarta lembretes; decisões que bloqueiam o descanso não podem ser descartadas", () => {
    const bank = mkBank();
    const r = dismissPending(bank, { id: "f", kind: "client-favor", prompt: "Favor." });
    expect(r.events[0]).toEqual({ type: "pending-dismissed", pendingId: "f", kind: "client-favor", text: "Visto: Favor." });
    expect(dismissPending(bank, {}).events[0]).toEqual({ type: "pending-dismissed", pendingId: null, kind: null, text: "Visto: aviso" });
    expect(code(() => dismissPending(bank, assaultPrompt(bank, {})))).toBe("NOT_DISMISSABLE");
  });
});

describe("G06 — runBusinessTest (eco \"Clima ruim\")", () => {
  it("[R-G06-03] o teste do fundador pedido na pendência também recebe a desvantagem do eco e a gasta", async () => {
    let { bank, id } = await withBusiness(mkBank({ founderPresent: true }), "penhores");
    bank = removeStaff(bank, "gerente-1", "saida").bank;
    bank = addEffect(later(bank), { kind: ECHO_BUSINESS_DISADVANTAGE, untilRest: null });
    const t = await businessTest(bank, id, ctxR([]), { founderPresent: true });
    const p = t.pending[0];
    expect(p.kind).toBe("business-founder-test");
    const r = await applyDecision(t.bank, p, { bonus: 5 }, ctxR([18, 6]));
    expect(r.test).toMatchObject({ disadvantage: true, d20: 6, total: 11 });
    expect(r.test.disadvantageSources).toContain("eco-clima-ruim");
    expect(r.events[0].type).toBe("echo-disadvantage-used");
    expect(r.bank.effects).toEqual([]);
    // sem o efeito: teste comum (só a vaga de gerente não dá desvantagem)
    const clean = { ...later(bank, 1), effects: [] };
    expect((await runBusinessTest(clean, id, ctxR([10]), { founderPresent: true, founderSkillBonus: 5 })).test.disadvantageSources).toEqual([]);
  });
});
