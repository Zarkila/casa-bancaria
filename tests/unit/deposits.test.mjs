import { describe, it, expect } from "vitest";
import {
  PANIC_EFFECT, INCOME_COOLDOWN, cityDepositTarget, cityDepositStatus, syncCityDeposits, depositDebt,
  capitalLent, nextPaymentRest, depositBlockers, depositIncome, collectDepositIncome, startPanic, setDepositIncomeCap,
  capitalPoolLimit, clientCapitalFraction, depositCapitalAvailable, takeDepositCapital, returnDepositCapital,
  recordDepositorLoss, repayDepositDebt, recoverDeposits
} from "../../scripts/rules/deposits.mjs";
import { blankBank, createBank } from "../../scripts/rules/state.mjs";
import { advanceRest, addEffect } from "../../scripts/rules/clock.mjs";
import { completeLevel } from "../../scripts/rules/construction.mjs";
import { vaultContents, pay, withdrawFromVault } from "../../scripts/rules/funds.mjs";
import { defaultCatalog } from "../../scripts/rules/data/index.mjs";
import { incomeRateInfo } from "../../scripts/rules/staff.mjs";

function code(fn) {
  try { fn(); } catch (e) { return e.code; }
  return null;
}

let seq = 0;
function st(role, tier = "comum", extra = {}) {
  seq++;
  return {
    id: extra.id ?? `${role}-${seq}`, role, tier: extra.extraordinaryId ? null : tier, extraordinaryId: null,
    name: `${role} ${tier}`, status: "ativo", readyAtRest: null, suspect: false, count: 1, ...extra
  };
}
const xo = (role, extraordinaryId) => st(role, null, { extraordinaryId, name: extraordinaryId });

/** Banco aberto (descanso 0) no nível dado, com a equipe exigida comum. */
function mkBank({ level = 1, staff, founder = 0, size = "camara", rest = 0, city = 0, clients = [], businesses = [], items = [] } = {}) {
  const b = blankBank();
  Object.assign(b, { id: "b", name: "Banco", founderActorId: "a", authorized: true, level });
  b.clock = { rest, openedAtRest: level > 0 ? 0 : null };
  b.vault = { ...b.vault, size };
  b.funds = { founder, items };
  b.deposits = { city, debt: 0 };
  b.clients = clients;
  b.businesses = businesses;
  if (staff) {
    b.staff = staff;
  } else {
    const req = defaultCatalog().levels[level]?.requiredStaff ?? {};
    for (const [role, n] of Object.entries(req)) for (let i = 0; i < n; i++) b.staff.push(st(role, "comum", { id: `${role}-${i + 1}` }));
  }
  return b;
}
const at = (bank, rest) => ({ ...bank, clock: { ...bank.clock, rest } });
const cl = (id, clientId, amount, extra = {}) => ({ id, clientId, amount, ...extra });

describe("chegada dos depósitos da cidade", () => {
  it("[R-DEP-04] [R-DEP-01] ao terminar a montagem do nível 1 a tabela é depositada, sem custo nem ação", () => {
    let b = createBank({ id: "b", name: "Banco", founderActorId: "a", settlement: "Vila", authorized: true }).bank;
    for (let i = 0; i < 5; i++) {
      const r = advanceRest(b);
      b = r.bank;
      for (const item of r.completed) b = completeLevel(b, item).bank;
    }
    expect(b.level).toBe(1);
    const ledgerBefore = b.ledger.length;
    const r = syncCityDeposits(b);
    expect(r.bank.deposits.city).toBe(2000);
    expect(r.added).toBe(2000);
    expect(r.waiting).toBe(0);
    expect(r.bank.funds.founder).toBe(0);
    expect(r.bank.ledger.length).toBe(ledgerBefore);
    expect(r.events[0].type).toBe("city-deposits-arrived");
    expect(b.deposits.city).toBe(0); // não muta a entrada
  });

  it("[R-DEP-04] alvo da tabela por nível (0 durante a montagem)", () => {
    expect(cityDepositTarget(0)).toBe(0);
    expect(cityDepositTarget(1)).toBe(2000);
    expect(cityDepositTarget(2)).toBe(10000);
    expect(cityDepositTarget(3, { catalog: defaultCatalog() })).toBe(40000);
    const r = syncCityDeposits(mkBank({ level: 0 }));
    expect(r.added).toBe(0);
    expect(r.events).toEqual([]);
  });

  it("[R-DEP-04] [R-DEP-06] nível 1 na arca: o ouro do fundador não ocupa a capacidade e fica no cofre (v1.1, D-304)", () => {
    // arca de 3.000: 2.000 de depósitos entram; os 1.500 do fundador continuam no cofre
    const r = syncCityDeposits(mkBank({ level: 1, size: "arca", founder: 1500 }));
    expect(r.bank.deposits.city).toBe(2000);
    expect(r.bank.funds.founder).toBe(1500);
    expect(r.events.map((e) => e.type)).toEqual(["city-deposits-arrived"]);
  });

  it("[R-DEP-05] ao concluir uma ampliação o total sobe para o valor do novo nível (não soma)", () => {
    const r = syncCityDeposits(mkBank({ level: 2, size: "armario", city: 2000 }));
    expect(r.added).toBe(8000);
    expect(r.bank.deposits.city).toBe(10000);
    expect(syncCityDeposits(r.bank).added).toBe(0);
  });

  it("[R-DEP-05] o total considera o que está emprestado a negócios e a dívida com depositantes (D-160)", () => {
    const b = mkBank({ level: 1, city: 1200, businesses: [{ id: "n1", capitalSources: { founder: 0, city: 500 } }] });
    b.deposits.debt = 300;
    expect(cityDepositStatus(b)).toEqual({ target: 2000, manual: 0, inVault: 1200, lent: 500, debt: 300, circulating: 2000, waiting: 0 });
    expect(syncCityDeposits(b).added).toBe(0);
    const up = syncCityDeposits({ ...b, level: 2 });
    expect(up.added).toBe(8000);
    expect(up.bank.deposits.city).toBe(9200);
  });

  it("[R-DEP-06] não excedem a capacidade; o excedente entra quando houver cofre maior", () => {
    const b = mkBank({ level: 2, size: "arca", founder: 300, items: [{ id: "g", name: "Gema", value: 100 }] });
    const r = syncCityDeposits(b); // arca de 3.000 (v1.1): ouro e gemas do fundador não ocupam (D-310)
    expect(r.bank.deposits.city).toBe(3000);
    expect(r.bank.funds.founder).toBe(300);
    expect(r.bank.funds.items).toHaveLength(1);
    expect(r.waiting).toBe(7000);
    expect(r.events.map((e) => e.type)).toEqual(["city-deposits-arrived", "city-deposits-waiting"]);
    expect(cityDepositStatus(r.bank).waiting).toBe(7000);
    // cofre cheio: nada entra, só o aviso
    const again = syncCityDeposits(r.bank);
    expect(again.added).toBe(0);
    expect(again.events.map((e) => e.type)).toEqual(["city-deposits-waiting"]);
    // cofre maior: o excedente entra
    const bigger = syncCityDeposits({ ...r.bank, vault: { ...r.bank.vault, size: "armario" } });
    expect(bigger.added).toBe(7000);
    expect(bigger.bank.deposits.city).toBe(10000);
  });

  it("[R-DEP-02] os depósitos ficam no cofre junto com o ouro do fundador, mas pertencem aos moradores", () => {
    const b = mkBank({ level: 1, founder: 300, city: 2000 });
    expect(vaultContents(b)).toMatchObject({ founder: 300, cityDeposits: 2000, total: 2300 });
    expect(code(() => withdrawFromVault(b, 301))).toBe("INSUFFICIENT_FUNDS");
  });
});

describe("renda dos depósitos", () => {
  it("[R-DEP-07] [R-FUN-08] a cada 7 descansos desde a abertura o fundador recebe 5% dos depósitos no cofre", () => {
    const b = mkBank({ level: 1, city: 2000, rest: 7 });
    expect(depositIncome(b)).toBe(100);
    const r = collectDepositIncome(b);
    expect(r.amount).toBe(100);
    expect(r.bank.funds.founder).toBe(100);
    expect(r.bank.cooldowns[INCOME_COOLDOWN]).toBe(7);
    expect(r.bank.ledger.at(-1)).toMatchObject({ type: "renda-depositos", amount: 100 });
    // mesmo descanso: não paga de novo
    const again = collectDepositIncome(r.bank);
    expect(again.amount).toBe(0);
    expect(again.bank.funds.founder).toBe(100);
    // fora do ciclo e antes da abertura: nada
    expect(collectDepositIncome(at(b, 6)).events).toEqual([]);
    expect(collectDepositIncome(mkBank({ level: 0, city: 2000, rest: 7 })).amount).toBe(0);
    expect(collectDepositIncome(at(b, 14)).amount).toBe(100);
  });

  it("[R-FUN-08] a taxa do tesoureiro define a renda", () => {
    expect(depositIncome(mkBank({ level: 2, city: 10000, staff: [st("tesoureiro", "experiente")] }))).toBe(600);
    expect(depositIncome(mkBank({ level: 3, city: 40000, staff: [st("tesoureiro", "mestre")] }))).toBe(2800);
  });

  it("[R-DEP-17] [R-EXT-15] [R-EXT-32] [R-EXT-35] tesoureiros extraordinários: 5% base + bônus da criatura", () => {
    const lvl3 = (t) => mkBank({ level: 3, city: 40000, staff: [t] });
    // v1.1: Modron tesoureiro 7%; Dao 5% + 3% = 8%
    expect(depositIncome(lvl3(xo("tesoureiro", "modron-contador")))).toBe(2800);
    expect(depositIncome(lvl3(xo("tesoureiro", "dao-contador-de-gemas")))).toBe(3200);
    expect(depositIncome(lvl3(xo("tesoureiro", "naga-guardia")))).toBe(2400);
    expect(depositIncome(lvl3(xo("tesoureiro", "mimico-domesticado")))).toBe(2000);
  });

  it("[R-EXT-10] Vampiro banqueiro: +2% na renda dos depósitos (v1.1)", () => {
    const b = mkBank({ level: 3, city: 40000, staff: [xo("gerente", "vampiro-banqueiro"), st("tesoureiro")] });
    expect(depositIncome(b)).toBe(2800); // 40.000 × (5% + 2%)
  });

  it("[R-EXT-75] [R-EXT-64] [R-DEP-17] aumentos em % somam à base de 5% até o máximo de 8% (Anjo 6%; Mestre + Vampiro = 8%)", () => {
    expect(depositIncome(mkBank({ level: 3, city: 40000, staff: [xo("tesoureiro", "anjo-contador")] }))).toBe(2400);
    const capped = mkBank({ level: 3, city: 40000, staff: [xo("gerente", "vampiro-banqueiro"), st("tesoureiro", "mestre")] });
    expect(depositIncome(capped)).toBe(3200); // 9% limitado a 8%
    const dao = mkBank({ level: 3, city: 40000, staff: [xo("gerente", "vampiro-banqueiro"), xo("tesoureiro", "dao-contador-de-gemas")] });
    expect(depositIncome(dao)).toBe(3200);
  });

  it("[R-DEP-18] a renda é arredondada ao po mais próximo (0,5 para cima)", () => {
    expect(depositIncome(mkBank({ level: 1, city: 1010 }))).toBe(51);
    expect(depositIncome(mkBank({ level: 1, city: 1009 }))).toBe(50);
  });

  it("um teto maior permite pagar a taxa da equipe acima de 8% e pode voltar ao padrão", () => {
    const bank = mkBank({
      level: 3, city: 40000, rest: 7,
      staff: [xo("gerente", "vampiro-banqueiro"), xo("tesoureiro", "dao-contador-de-gemas")]
    });
    const higher = setDepositIncomeCap(bank, 0.095).bank;
    expect(collectDepositIncome(higher).amount).toBe(3800);
    expect(incomeRateInfo(higher).bonusPoints).toBe(3);
    expect(depositIncome(setDepositIncomeCap(higher, 0.11).bank)).toBe(4000);
    expect(depositIncome(setDepositIncomeCap(higher, 0.08).bank)).toBe(3200);
    expect(depositIncome(bank)).toBe(3200);
    expect(code(() => setDepositIncomeCap(bank, 0.079))).toBe("INVALID_INCOME_CAP");
    expect(code(() => setDepositIncomeCap(bank, Infinity))).toBe("INVALID_INCOME_CAP");
  });

  it("[R-DEP-08] a renda pertence ao fundador: entra toda no saldo dele (sem limite de capacidade — D-304) e pode ser gasta", () => {
    const b = mkBank({ level: 1, size: "arca", city: 2000, founder: 950, rest: 7 });
    const r = collectDepositIncome(b);
    expect(r.amount).toBe(100);
    expect(r.overflow).toBe(0);
    expect(r.events.map((e) => e.type)).toEqual(["receipt"]);
    expect(r.bank.funds.founder).toBe(1050);
    const ok = collectDepositIncome(mkBank({ level: 1, size: "camara", city: 2000, rest: 7 }));
    expect(pay(ok.bank, 100, { reason: "Qualquer coisa" }).bank.funds.founder).toBe(0);
  });

  it("[R-DEP-07] depósitos zerados não rendem e não geram eventos", () => {
    const r = collectDepositIncome(mkBank({ level: 1, rest: 7 }));
    expect(r.amount).toBe(0);
    expect(r.events).toEqual([]);
  });

  it("[R-VAG-07] vaga de tesoureiro exigido: sem renda e sem capital", () => {
    const b = mkBank({ level: 3, city: 40000, rest: 7, staff: [] });
    expect(depositIncome(b)).toBe(0);
    const r = collectDepositIncome(b);
    expect(r.amount).toBe(0);
    expect(r.events[0]).toMatchObject({ type: "deposit-income-blocked", reasons: ["NO_TREASURER"] });
    expect(r.bank.cooldowns[INCOME_COOLDOWN]).toBe(7);
    const avail = depositCapitalAvailable(b);
    expect(avail.total).toBe(0);
    expect(avail.blocked.map((x) => x.code)).toEqual(["NO_TREASURER"]);
    expect(code(() => takeDepositCapital(b, { city: 1 }))).toBe("DEPOSITS_BLOCKED");
  });

  it("[R-DEP-09] Pânico (Corrida grave): os depósitos não rendem pelos próximos 14 descansos", () => {
    let b = mkBank({ level: 1, city: 2000, rest: 7 });
    const p = startPanic(b);
    expect(p.untilRest).toBe(21);
    expect(p.events[0].type).toBe("panic-started");
    b = p.bank;
    expect(b.effects[0]).toMatchObject({ kind: PANIC_EFFECT, untilRest: 21 });
    expect(depositBlockers(b).income.map((x) => x.code)).toEqual(["PANIC"]);
    expect(depositBlockers(b).capital).toEqual([]);
    expect(collectDepositIncome(at(b, 14)).events[0].reasons).toEqual(["PANIC"]);
    expect(collectDepositIncome(at(b, 21)).amount).toBe(0);
    let late = b;
    for (let i = 0; i < 21; i++) late = advanceRest(late).bank;
    expect(late.clock.rest).toBe(28);
    expect(collectDepositIncome(late).amount).toBe(100);
  });

  it("[R-DEP-09] um novo pânico estende o prazo; efeito sem prazo continua sem prazo", () => {
    const b = startPanic(mkBank({ level: 1, city: 2000, rest: 7 })).bank;
    const again = startPanic(at(b, 10));
    expect(again.bank.effects).toHaveLength(1);
    expect(again.bank.effects[0].untilRest).toBe(24);
    const open = addEffect(mkBank({ level: 1, city: 2000, rest: 7 }), { kind: PANIC_EFFECT });
    expect(depositBlockers(open).income[0].text).toContain("até o mestre encerrar");
    expect(startPanic(open).bank.effects[0].untilRest).toBe(null);
  });

  it("[R-EXT-11] duração do pânico pela opção `rests` (Vampiro banqueiro: 28 descansos — D-348)", () => {
    const b = mkBank({ level: 1, city: 2000, rest: 7 });
    expect(startPanic(b, undefined, { rests: 28 })).toMatchObject({ untilRest: 35 });
    expect(startPanic(b, undefined, {}).untilRest).toBe(21);
    for (const bad of [0, 1.5, "28", -3]) expect(code(() => startPanic(b, undefined, { rests: bad }))).toBe("INVALID_AMOUNT");
  });
});

describe("capital dos depósitos", () => {
  it("[R-DEP-10] até metade dos depósitos, somando todos os negócios em andamento", () => {
    const b = mkBank({ level: 1, city: 2000 });
    expect(depositCapitalAvailable(b)).toEqual({ city: 1000, clients: {}, total: 1000, blocked: [] });
    const t = takeDepositCapital(b, { city: 600 });
    expect(t.bank.deposits.city).toBe(1400);
    expect(t.capitalSources).toEqual({ city: 600, clients: {} });
    expect(t.events[0].type).toBe("deposit-capital-taken");
    const withBiz = { ...t.bank, businesses: [{ id: "n1", capitalSources: { founder: 100, ...t.capitalSources } }] };
    expect(depositCapitalAvailable(withBiz).city).toBe(400);
    expect(code(() => takeDepositCapital(withBiz, { city: 401 }))).toBe("CAPITAL_LIMIT");
    expect(takeDepositCapital(withBiz, { city: 400 }).bank.deposits.city).toBe(1000);
    // recalculando o próprio negócio: o que ele já tem volta a contar como disponível
    expect(depositCapitalAvailable(withBiz, undefined, { excludeBusinessId: "n1" }).city).toBe(1000);
    expect(capitalLent(withBiz, { excludeBusinessId: "n1" })).toEqual({ city: 0, clients: {}, own: { city: 600, clients: {} } });
  });

  it("[R-DEP-10] limite genérico por pool (reutilizado pelos clientes — F07)", () => {
    expect(capitalPoolLimit({ inVault: 2000, fraction: 0.5 })).toBe(1000);
    expect(capitalPoolLimit({ inVault: 1001, fraction: 0.5 })).toBe(501);
    expect(capitalPoolLimit({ inVault: 1000, lent: 1000, fraction: 0.5 })).toBe(0);
    expect(capitalPoolLimit({ inVault: 1000, lent: 200, own: 300, fraction: 0.5 })).toBe(550);
    expect(capitalPoolLimit({ inVault: 100, own: 0, fraction: 1 })).toBe(100);
  });

  it("[R-DEP-10] clientes: metade por cliente; Dote/Hoard não servem; Herança inteira", () => {
    const clients = [
      cl("c1", "fundos-do-templo", 1000),
      cl("c2", "dote-de-uma-noiva", 600),
      cl("c3", "heranca-a-prazo", 5000),
      cl("c4", "hoard-de-um-dragao", 30000),
      cl("c5", "personalizado", 400, { effects: { fullyCapital: true } }),
      cl("c6", "desconhecido", 300)
    ];
    expect(clientCapitalFraction(clients[0])).toBe(0.5);
    expect(clientCapitalFraction(clients[1])).toBe(0);
    expect(clientCapitalFraction(clients[2])).toBe(1);
    expect(clientCapitalFraction(clients[3])).toBe(0);
    expect(clientCapitalFraction(clients[4])).toBe(1);
    expect(clientCapitalFraction(clients[5])).toBe(0.5);
    const b = mkBank({ level: 3, city: 0, clients, staff: [st("tesoureiro")] });
    const avail = depositCapitalAvailable(b);
    expect(avail.clients).toEqual({ c1: 500, c2: 0, c3: 5000, c4: 0, c5: 400, c6: 150 });
    expect(avail.total).toBe(6050);
    const t = takeDepositCapital(b, { clients: { c1: 300, c3: 0 } });
    expect(t.bank.clients[0].amount).toBe(700);
    expect(t.capitalSources).toEqual({ city: 0, clients: { c1: 300 } });
    expect(code(() => takeDepositCapital(b, { clients: { c2: 1 } }))).toBe("CAPITAL_LIMIT");
    expect(code(() => takeDepositCapital(b, { clients: { zz: 1 } }))).toBe("NOT_FOUND");
    const lentBank = { ...t.bank, businesses: [{ id: "n", capitalSources: t.capitalSources }, { id: "m" }] };
    expect(depositCapitalAvailable(lentBank).clients.c1).toBe(200);
    expect(capitalLent(lentBank).clients).toEqual({ c1: 300 });
  });

  it("[R-DEP-10] pedido vazio não muda nada; valores inválidos são recusados", () => {
    const b = mkBank({ level: 1, city: 2000 });
    expect(takeDepositCapital(b, {}).events).toEqual([]);
    expect(takeDepositCapital(b).capitalSources).toEqual({ city: 0, clients: {} });
    expect(code(() => takeDepositCapital(b, { city: -1 }))).toBe("INVALID_AMOUNT");
    expect(code(() => takeDepositCapital(b, { clients: { c1: "x" } }))).toBe("INVALID_AMOUNT");
    // bloqueado, mas pedido zero: permitido (negócio só com ouro do fundador)
    const blocked = mkBank({ level: 3, city: 2000, staff: [] });
    expect(takeDepositCapital(blocked, { city: 0 }).events).toEqual([]);
  });

  it("[R-DEP-11] o capital sai do cofre: não rende e não fica exposto a assaltos", () => {
    const t = takeDepositCapital(mkBank({ level: 1, city: 2000, rest: 7 }), { city: 1000 });
    expect(vaultContents(t.bank).cityDeposits).toBe(1000);
    expect(depositIncome(t.bank)).toBe(50);
    expect(code(() => recordDepositorLoss(t.bank, 1001, { reason: "Assalto" }))).toBe("INSUFFICIENT_DEPOSITS");
  });

  it("[R-DEP-11] no fim do negócio o capital volta ao cofre", () => {
    const b = mkBank({ level: 1, city: 1000, clients: [cl("c1", "fundos-do-templo", 700)] });
    const r = returnDepositCapital(b, { founder: 100, city: 1000, clients: { c1: 300 } });
    expect(r.bank.deposits.city).toBe(2000);
    expect(r.bank.clients[0].amount).toBe(1000);
    expect(r.returned).toBe(1300);
    expect(r.lost).toBe(0);
    expect(r.bank.deposits.debt).toBe(0);
    expect(r.events[0].type).toBe("deposit-capital-returned");
    expect(returnDepositCapital(b, {}).events).toEqual([]);
    expect(returnDepositCapital(b, undefined).returned).toBe(0);
  });

  it("[R-DEP-12] a folha e os custos saem só do saldo do fundador: depósitos não podem ser gastos", () => {
    const b = mkBank({ level: 1, city: 2000, founder: 50 });
    expect(code(() => pay(b, 60, { reason: "Folha" }))).toBe("INSUFFICIENT_FUNDS");
    const paid = pay(b, 50, { reason: "Folha" });
    expect(paid.bank.funds.founder).toBe(0);
    expect(paid.bank.deposits.city).toBe(2000);
    const t = takeDepositCapital(b, { city: 500 });
    expect(t.bank.funds.founder).toBe(50);
  });
});

describe("perdas e dívida com os depositantes", () => {
  it("[R-DEP-13] perda proporcional no negócio (D-46) vira dívida com os depositantes", () => {
    const b = mkBank({ level: 1, city: 1000, clients: [cl("c1", "fundos-do-templo", 700)] });
    const r = returnDepositCapital(b, { city: 1000, clients: { c1: 300 } }, { lossFraction: 0.2 });
    expect(r.bank.deposits.city).toBe(1800);
    expect(r.bank.clients[0].amount).toBe(940);
    expect(r.lost).toBe(260);
    expect(depositDebt(r.bank)).toEqual({ total: 260, city: 200, clients: { c1: 60 } });
    expect(r.events[0].text).toContain("dívida");
    expect(cityDepositStatus(r.bank).waiting).toBe(0);
    for (const bad of [-0.1, 1.5, "x"]) {
      expect(code(() => returnDepositCapital(b, { city: 10 }, { lossFraction: bad }))).toBe("INVALID_AMOUNT");
    }
    expect(code(() => returnDepositCapital(b, { city: -10 }))).toBe("INVALID_AMOUNT");
  });

  it("[R-DEP-13] perda total, cliente que já saiu e cofre cheio na devolução", () => {
    const all = returnDepositCapital(mkBank({ level: 1, city: 1000 }), { city: 1000 }, { lossFraction: 1 });
    expect(all.returned).toBe(0);
    expect(all.bank.deposits.debt).toBe(1000);
    const gone = returnDepositCapital(mkBank({ level: 1 }), { clients: { cx: 200 } });
    expect(gone.events.map((e) => e.type)).toEqual(["deposit-capital-returned", "client-deposit-returned-to-owner"]);
    // cidade: o que não cabe espera um cofre maior
    const full = mkBank({ level: 1, size: "arca", city: 1000, items: [{ id: "g", name: "Gema", value: 5000 }],
      clients: [cl("c0", "fundos-do-templo", 1600)] }); // arca 3.000: cabem 400 (a gema do fundador não ocupa — D-310)
    const rc = returnDepositCapital(full, { city: 1000 });
    expect(rc.bank.deposits.city).toBe(1400);
    expect(rc.events.map((e) => e.type)).toContain("city-deposits-waiting");
    expect(cityDepositStatus(rc.bank).waiting).toBe(600);
    // cliente: entra todo, com aviso e pendência para o mestre
    const fullC = mkBank({ level: 1, size: "arca", city: 2900, clients: [cl("c1", "fundos-do-templo", 0, { name: "Templo" })] }); // cabem 100
    const rk = returnDepositCapital(fullC, { clients: { c1: 300 } });
    expect(rk.bank.clients[0].amount).toBe(300);
    expect(rk.pending[0]).toMatchObject({ kind: "vault-overfull", context: { clientEntryId: "c1", amount: 200 } });
    expect(rk.events.find((e) => e.type === "vault-overfull").text).toContain("Templo");
    const unnamed = { ...fullC, clients: [cl("c1", "fundos-do-templo", 0)] };
    expect(returnDepositCapital(unnamed, { clients: { c1: 300 } }).events.find((e) => e.type === "vault-overfull").text).toContain("c1");
    const noAmount = mkBank({ level: 1, clients: [{ id: "c9", clientId: "fundos-do-templo" }] });
    expect(returnDepositCapital(noAmount, { clients: { c9: 50 } }).bank.clients[0].amount).toBe(50);
  });

  it("[R-DEP-13] ouro roubado do cofre vira dívida (cidade ou cliente)", () => {
    const b = mkBank({ level: 1, city: 2000, clients: [cl("c1", "fundos-do-templo", 1000), { id: "c2", clientId: "x" }] });
    const r = recordDepositorLoss(b, 200, { reason: "Assalto" });
    expect(r.bank.deposits.city).toBe(1800);
    expect(r.bank.deposits.debt).toBe(200);
    expect(r.events[0]).toMatchObject({ type: "depositor-loss", amount: 200, pool: "city" });
    const c = recordDepositorLoss(r.bank, 100, { pool: "client", clientEntryId: "c1" });
    expect(c.bank.clients[0].amount).toBe(900);
    expect(depositDebt(c.bank)).toEqual({ total: 300, city: 200, clients: { c1: 100 } });
    const out = recordDepositorLoss(b, 50, { pool: "client", clientEntryId: "c1", fromVault: false });
    expect(out.bank.clients[0].amount).toBe(1000);
    expect(out.bank.deposits.debt).toBe(50);
    expect(recordDepositorLoss(b, 0).bank.deposits.debt).toBe(0);
    expect(recordDepositorLoss(b, 10, undefined).bank.deposits.debt).toBe(10);
    expect(code(() => recordDepositorLoss(b, 1, { pool: "client", clientEntryId: "zz" }))).toBe("NOT_FOUND");
    expect(code(() => recordDepositorLoss(b, 1, { pool: "client", clientEntryId: "c2" }))).toBe("INSUFFICIENT_DEPOSITS");
    expect(code(() => recordDepositorLoss(b, 1, { pool: "client" }))).toBe("INVALID_POOL");
    expect(code(() => recordDepositorLoss(b, 1, { pool: "x" }))).toBe("INVALID_POOL");
    expect(code(() => recordDepositorLoss(b, -1))).toBe("INVALID_AMOUNT");
  });

  it("[R-DEP-14] enquanto a dívida existir: sem renda e sem capital dos depósitos", () => {
    const b = recordDepositorLoss(mkBank({ level: 1, city: 2000, rest: 7, clients: [cl("c1", "fundos-do-templo", 1000)] }), 1).bank;
    expect(depositIncome(b)).toBe(0);
    const r = collectDepositIncome(b);
    expect(r.events[0].reasons).toEqual(["DEBT"]);
    expect(r.bank.funds.founder).toBe(0);
    const avail = depositCapitalAvailable(b);
    expect(avail).toMatchObject({ city: 0, clients: { c1: 0 }, total: 0 });
    expect(code(() => takeDepositCapital(b, { clients: { c1: 1 } }))).toBe("DEPOSITS_BLOCKED");
    // dívida de um cliente também bloqueia os depósitos da cidade (D-161)
    const cdebt = recordDepositorLoss(mkBank({ level: 1, city: 2000, clients: [cl("c1", "fundos-do-templo", 1000)] }), 5,
      { pool: "client", clientEntryId: "c1" }).bank;
    expect(depositCapitalAvailable(cdebt).city).toBe(0);
  });

  it("[R-DEP-13] o fundador repõe a dívida: o valor sai do saldo dele e volta aos depósitos", () => {
    const base = mkBank({ level: 1, city: 2000, founder: 500, rest: 3, clients: [cl("c1", "fundos-do-templo", 1000)] });
    let b = recordDepositorLoss(base, 200).bank;
    b = recordDepositorLoss(b, 100, { pool: "client", clientEntryId: "c1" }).bank;
    const part = repayDepositDebt(b, 250);
    expect(part.bank.funds.founder).toBe(250);
    expect(part.bank.deposits.city).toBe(2000);
    expect(part.bank.clients[0].amount).toBe(950);
    expect(depositDebt(part.bank)).toEqual({ total: 50, city: 0, clients: { c1: 50 } });
    expect(part.events.map((e) => e.type)).toEqual(["deposit-debt-repaid", "payment"]);
    expect(code(() => repayDepositDebt(part.bank, 51))).toBe("EXCEEDS_DEBT");
    expect(code(() => repayDepositDebt(part.bank, 0))).toBe("INVALID_AMOUNT");
    expect(code(() => repayDepositDebt(part.bank, 10, undefined, undefined, { pool: "city" }))).toBe("EXCEEDS_DEBT");
    const ext = repayDepositDebt(part.bank, 50, undefined, { source: "external", contributors: [{ actorId: "a", amount: 50 }] },
      { pool: "client", clientEntryId: "c1" });
    expect(ext.bank.funds.founder).toBe(250);
    expect(ext.bank.clients[0].amount).toBe(1000);
    expect(depositDebt(ext.bank)).toEqual({ total: 0, city: 0, clients: {} });
    expect(ext.events.map((e) => e.type)).toContain("deposit-debt-cleared");
    expect(code(() => repayDepositDebt(b, 10000))).toBe("EXCEEDS_DEBT");
    const poor = { ...b, funds: { founder: 10, items: [] } };
    expect(code(() => repayDepositDebt(poor, 100))).toBe("INSUFFICIENT_FUNDS");
  });

  it("[R-DEP-15] quitada a dívida, tudo volta ao normal no próximo pagamento", () => {
    let b = recordDepositorLoss(mkBank({ level: 1, city: 2000, founder: 500, rest: 10 }), 200).bank;
    const r = repayDepositDebt(b, 200);
    b = r.bank;
    expect(b.deposits.normalAtRest).toBe(14);
    expect(r.events.at(-1).text).toContain("descanso 14");
    expect(depositBlockers(b).capital.map((x) => x.code)).toEqual(["AFTER_DEBT"]);
    expect(depositCapitalAvailable(b).city).toBe(0);
    expect(depositBlockers(b).income).toEqual([]);
    const paid = collectDepositIncome(at(b, 14));
    expect(paid.amount).toBe(100);
    expect(paid.bank.deposits.normalAtRest).toBe(null);
    expect(depositCapitalAvailable(paid.bank).city).toBe(1000);
    // no próximo pagamento, mesmo bloqueado por outro motivo, a espera da dívida termina
    const panic = collectDepositIncome(startPanic(at(b, 14)).bank);
    expect(panic.amount).toBe(0);
    expect(panic.bank.deposits.normalAtRest).toBe(null);
  });

  it("[R-DEP-15] próximo pagamento conforme o ciclo (D-20) e o que já foi pago", () => {
    const b = mkBank({ level: 1, city: 2000 });
    expect(nextPaymentRest(b)).toBe(7);
    expect(nextPaymentRest(at(b, 3))).toBe(7);
    expect(nextPaymentRest(at(b, 7))).toBe(7);
    expect(nextPaymentRest(collectDepositIncome(at(b, 7)).bank)).toBe(14);
    expect(nextPaymentRest(at(b, 8))).toBe(14);
    expect(nextPaymentRest(mkBank({ level: 0 }))).toBe(null);
    // dívida quitada no próprio dia do pagamento, antes de receber: capital já normal
    const loss = recordDepositorLoss(at(b, 7), 10).bank;
    const rec = recoverDeposits(loss, 10);
    expect(rec.bank.deposits.normalAtRest).toBe(7);
    expect(depositCapitalAvailable(rec.bank).city).toBe(1000);
  });

  it("[R-DEP-13] ouro recuperado em aventura reduz a dívida e volta aos depósitos", () => {
    const base = mkBank({ level: 1, city: 2000, rest: 2, clients: [cl("c1", "fundos-do-templo", 1000)] });
    let b = recordDepositorLoss(base, 300).bank;
    b = recordDepositorLoss(b, 100, { pool: "client", clientEntryId: "c1" }).bank;
    const r = recoverDeposits(b, 100, undefined, { pool: "client", clientEntryId: "c1" });
    expect(r.bank.clients[0].amount).toBe(1000);
    expect(depositDebt(r.bank)).toEqual({ total: 300, city: 300, clients: {} });
    expect(r.events[0]).toMatchObject({ type: "deposits-recovered", amount: 100, debt: 300 });
    const all = recoverDeposits(r.bank, 300);
    expect(all.bank.deposits.city).toBe(2000);
    expect(all.bank.deposits.normalAtRest).toBe(7);
    expect(code(() => recoverDeposits(b, 50, undefined, { pool: "client", clientEntryId: "zz" }))).toBe("EXCEEDS_DEBT");
    expect(code(() => recoverDeposits(b, 50, undefined, { pool: "nope" }))).toBe("INVALID_POOL");
    expect(code(() => recoverDeposits(b, -5))).toBe("INVALID_AMOUNT");
    // cliente que já saiu: o valor recuperado é devolvido ao dono
    const gone = recordDepositorLoss(mkBank({ level: 1 }), 40, { pool: "client", clientEntryId: "cx", fromVault: false }).bank;
    expect(recoverDeposits(gone, 40).events.map((e) => e.type)).toContain("client-deposit-returned-to-owner");
  });

  it("[R-DEP-15] dívida quitada antes da abertura: sem descanso de pagamento definido", () => {
    const b = recordDepositorLoss(mkBank({ level: 0 }), 10, { fromVault: false }).bank;
    const r = recoverDeposits(b, 10);
    expect(r.bank.deposits.normalAtRest).toBe(null);
    expect(r.events.at(-1).text).not.toContain("descanso");
  });

  it("[R-DEP-14] leitura tolerante: bancos antigos sem clientDebt/normalAtRest", () => {
    const b = mkBank({ level: 1, city: 2000 });
    delete b.deposits.clientDebt;
    delete b.deposits.normalAtRest;
    expect(depositDebt(b)).toEqual({ total: 0, city: 0, clients: {} });
    expect(depositBlockers(b)).toEqual({ income: [], capital: [] });
    const noAmount = mkBank({ level: 1, clients: [{ id: "c9", clientId: "fundos-do-templo" }] });
    expect(depositCapitalAvailable(noAmount).clients).toEqual({ c9: 0 });
  });

  it("[R-DEP-07] antes da abertura os depósitos não rendem", () => {
    const b = mkBank({ level: 0, city: 2000 });
    expect(depositIncome(b)).toBe(0);
    expect(depositBlockers(b).income.map((x) => x.code)).toEqual(["NOT_OPEN"]);
  });
});

describe("renda dos depósitos × saque do Grande Banco", () => {
  it("[R-NIV-12] a renda dos depósitos quita primeiro o saque além do saldo (D-21, D-184)", () => {
    const b = { ...mkBank({ level: 1, city: 2000, rest: 7 }), overdraft: 60 };
    const r = collectDepositIncome(b);
    expect(r.amount).toBe(100);
    expect(r.bank.overdraft).toBe(0);
    expect(r.bank.funds.founder).toBe(40);
    const all = collectDepositIncome({ ...b, overdraft: 500 });
    expect(all.bank.overdraft).toBe(400);
    expect(all.bank.funds.founder).toBe(0);
    expect(all.overflow).toBe(0);
  });
});
