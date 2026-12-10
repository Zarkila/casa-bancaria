import { describe, it, expect } from "vitest";
import {
  CLIENT_INCOME_COOLDOWN, PERKS, maxClients, clientAcceptBlockers, presentClient, declineClient, acceptClient,
  removeClient, ownerWithdraw, setClientReturnDate, clientRestCheck, clientIncomeDetails, clientIncome,
  collectClientIncome, clientCapitalAvailable, clientLossMultiplier, recordClientLoss, clientSeverityShifts,
  extraAssaultFaces, assaultDcBonus, clientPerks, fishermenBonusAvailable, useClientPerk, queueClientPerk, clientReminders,
  clientEffects, clientLimitBonus, clientRoom, clientRefusedBy
} from "../../scripts/rules/clients.mjs";
import { blankBank } from "../../scripts/rules/state.mjs";
import { addEffect } from "../../scripts/rules/clock.mjs";
import { vaultContents } from "../../scripts/rules/funds.mjs";
import { PANIC_EFFECT, depositDebt, takeDepositCapital, returnDepositCapital, repayDepositDebt } from "../../scripts/rules/deposits.mjs";
import { defaultCatalog, mergeCustom } from "../../scripts/rules/data/index.mjs";
import { scriptedRoller } from "./helpers.mjs";

function code(fn) {
  try { fn(); } catch (e) { return e.code; }
  return null;
}

/** Banco aberto no descanso 0, com a equipe exigida comum. */
function mkBank({ level = 1, size = "camara", founder = 0, city = 0, rest = 0, clients = [], staff, enchantments = [] } = {}) {
  const b = blankBank();
  Object.assign(b, { id: "b", name: "Banco", founderActorId: "a", authorized: true, level });
  b.clock = { rest, openedAtRest: level > 0 ? 0 : null };
  b.vault = { ...b.vault, size, enchantments };
  b.funds = { founder, items: [] };
  b.deposits = { city, debt: 0 };
  b.clients = clients;
  if (staff) {
    b.staff = staff;
  } else {
    const req = defaultCatalog().levels[level]?.requiredStaff ?? {};
    for (const [role, n] of Object.entries(req)) {
      for (let i = 0; i < n; i++) {
        b.staff.push({ id: `${role}-${i + 1}`, role, tier: "comum", extraordinaryId: null, name: role, status: "ativo", readyAtRest: null, suspect: false, count: 1 });
      }
    }
  }
  return b;
}
const at = (bank, rest) => ({ ...bank, clock: { ...bank.clock, rest } });
const accept = async (bank, id, opts) => (await acceptClient(bank, id, undefined, opts)).bank;

async function acode(fn) {
  try { await fn(); } catch (e) { return e.code; }
  return null;
}

describe("aceite de clientes especiais", () => {
  it("[R-CLI-01] o Mestre apresenta o cliente e o fundador decide (aceitar/recusar)", async () => {
    const b = mkBank();
    const r = presentClient(b, "fundos-do-templo");
    expect(r.pending[0].kind).toBe("client-offer");
    expect(r.pending[0].options.map((o) => o.id)).toEqual(["accept", "decline"]);
    expect(r.events[0].type).toBe("client-presented");
    expect(r.bank).toEqual(b);
    const d = declineClient(b, "fundos-do-templo");
    expect(d.events[0].type).toBe("client-declined");
    expect(d.bank.clients).toEqual([]);
    const a = await acceptClient(b, "fundos-do-templo");
    expect(a.bank.clients).toHaveLength(1);
    expect(a.entry).toMatchObject({
      id: "fundos-do-templo", clientId: "fundos-do-templo", name: "Fundos do templo", deposit: 500, amount: 500,
      income: 15, level: 1, item: null, acceptedAtRest: 0, returnAtRest: null
    });
    expect(a.events[0].type).toBe("client-accepted");
    expect(b.clients).toEqual([]); // não muta
  });

  it("[R-CLI-01] apresentar um cliente que não pode ser aceito só oferece recusar", async () => {
    const r = presentClient(mkBank(), "reserva-real", { catalog: defaultCatalog() });
    expect(r.pending[0].options.map((o) => o.id)).toEqual(["decline"]);
    expect(r.pending[0].context.blockers[0].code).toBe("CLIENT_LEVEL_TOO_HIGH");
    expect(code(() => presentClient(mkBank(), "nao-existe"))).toBe("NOT_FOUND");
    expect(code(() => declineClient(mkBank(), "nao-existe"))).toBe("NOT_FOUND");
  });

  it("[R-CLI-03] máximo de clientes por nível concluído (1/2/3; 0 na montagem)", async () => {
    expect(maxClients(mkBank({ level: 0 }))).toBe(0);
    expect(maxClients(mkBank({ level: 1 }))).toBe(1);
    expect(maxClients(mkBank({ level: 2 }), { catalog: defaultCatalog() })).toBe(2);
    expect(maxClients(mkBank({ level: 3 }))).toBe(3);
    let b = await accept(mkBank({ level: 1 }), "fundos-do-templo");
    expect(await acode(() => acceptClient(b, "bau-do-aventureiro"))).toBe("CLIENT_LIMIT");
    expect(await acode(() => acceptClient(mkBank({ level: 0 }), "fundos-do-templo"))).toBe("CLIENT_LIMIT");
    b = mkBank({ level: 2 });
    b = await accept(b, "fundos-do-templo");
    b = await accept(b, "tesouro-da-guilda");
    expect(await acode(() => acceptClient(b, "bau-do-aventureiro"))).toBe("CLIENT_LIMIT");
  });

  it("[R-CLI-04] aceita clientes de níveis inferiores, não superiores; o mesmo cliente não entra duas vezes", async () => {
    let b = mkBank({ level: 3 });
    b = await accept(b, "fundos-do-templo");
    b = await accept(b, "heranca-a-prazo");
    expect(b.clients.map((c) => c.clientId)).toEqual(["fundos-do-templo", "heranca-a-prazo"]);
    expect(await acode(() => acceptClient(b, "fundos-do-templo"))).toBe("CLIENT_ALREADY_ACCEPTED");
    expect(await acode(() => acceptClient(mkBank({ level: 2 }), "reserva-real"))).toBe("CLIENT_LEVEL_TOO_HIGH");
    expect(await acode(() => acceptClient(mkBank(), "nao-existe"))).toBe("NOT_FOUND");
  });

  it("[R-CLI-05] o valor soma aos depósitos no cofre e precisa caber; o ouro, as gemas e os objetos do fundador não ocupam (D-304, D-310)", async () => {
    const b = mkBank({ size: "arca", city: 2000, founder: 800 }); // arca de 3.000: 2.000 + 800 do cliente cabem
    b.funds.items = [{ id: "g", name: "Gema", value: 5000 }];
    const r = await acceptClient(b, "bau-do-aventureiro");
    expect(vaultContents(r.bank).clients).toBe(800);
    expect(vaultContents(r.bank).cityDeposits).toBe(2000);
    expect(r.bank.funds.founder).toBe(800); // o ouro do fundador fica no cofre
    expect(r.events.some((e) => e.type === "overflow")).toBe(false);
    expect(clientRoom(r.bank)).toBe(200);
    const full = mkBank({ size: "arca", city: 2500, founder: 9000 }); // sobram 500 na arca de 3.000
    expect(clientAcceptBlockers(full, "dote-de-uma-noiva").map((x) => x.code)).toEqual(["VAULT_FULL"]);
    expect(await acode(() => acceptClient(full, "dote-de-uma-noiva"))).toBe("VAULT_FULL");
    expect(clientAcceptBlockers(full, "moedas-do-mendigo")).toEqual([]);
  });

  it("[R-CLI-05] id da entrada sem colisão e id escolhido", async () => {
    const b = mkBank({ level: 2, clients: [{ id: "tesouro-da-guilda", clientId: "x", name: "X", deposit: 0, income: 0, amount: 0 }] });
    const r = await acceptClient(b, "tesouro-da-guilda");
    expect(r.entry.id).toBe("tesouro-da-guilda-2");
    expect((await acceptClient(mkBank(), "fundos-do-templo", undefined, { id: "templo" })).entry.id).toBe("templo");
  });

  it("[R-CLI-38] clientes personalizados do mestre são aceitos pelo catálogo", async () => {
    const catalog = mergeCustom(defaultCatalog(), { clients: [{ id: "mercador", name: "Mercador", level: 1, deposit: 100, income: 5 }] });
    const ctx = { catalog };
    const r = await acceptClient(mkBank(), "mercador", ctx);
    expect(r.entry).toMatchObject({ clientId: "mercador", amount: 100, income: 5 });
    expect(presentClient(mkBank(), "mercador", ctx).pending[0].prompt).toContain("Mercador");
  });

  it("[R-CLI-15] Relíquia sob custódia: um item de valor 0 (D-16), renda inteira", async () => {
    const b = mkBank({ level: 2 });
    const r = await acceptClient(b, "reliquia-sob-custodia", undefined, { itemName: "Cálice sagrado" });
    expect(r.entry.item).toEqual({ name: "Cálice sagrado" });
    expect(r.entry.amount).toBe(0);
    expect(vaultContents(r.bank).total).toBe(0);
    expect(r.events[0].text).toContain("Cálice sagrado");
    expect((await acceptClient(b, "reliquia-sob-custodia")).entry.item).toEqual({ name: "Um item" });
    expect(clientIncome(r.bank)).toBe(150);
  });

  it("[R-CLI-35] Arquimago: encantamento grátis escolhido no aceite, ou pendência para escolher", async () => {
    const b = mkBank({ level: 3 });
    const r = await acceptClient(b, "cofre-de-um-arquimago", undefined, { enchantmentId: "tempera-ana" });
    expect(r.bank.vault.enchantments).toEqual([{ id: "tempera-ana", source: "arquimago", clientId: "cofre-de-um-arquimago" }]);
    expect(r.events.some((e) => e.type === "enchantment-granted")).toBe(true);
    expect(clientReminders(r.bank).some((x) => x.kind === "choose-enchantment")).toBe(false);
    const p = await acceptClient(b, "cofre-de-um-arquimago");
    expect(p.pending[0]).toMatchObject({ kind: "choose-free-enchantment", context: { clientId: "cofre-de-um-arquimago" } });
    expect(p.bank.vault.enchantments).toEqual([]);
    expect(clientReminders(p.bank).some((x) => x.kind === "choose-enchantment")).toBe(true);
    expect(await acode(() => acceptClient(b, "cofre-de-um-arquimago", undefined, { enchantmentId: "nao-existe" }))).toBe("UNKNOWN_ENCHANTMENT");
  });

  it("[R-CLI-35] o encantamento some quando o arquimago sai", async () => {
    const b = await accept(mkBank({ level: 3 }), "cofre-de-um-arquimago", { enchantmentId: "tempera-ana" });
    const r = removeClient(b, "cofre-de-um-arquimago");
    expect(r.bank.vault.enchantments).toEqual([]);
    expect(r.events.some((e) => e.type === "enchantment-removed")).toBe(true);
    expect(r.returned).toBe(15000);
  });
});

describe("saída de clientes", () => {
  it("[R-CLI-05] removeClient devolve o que está no cofre ao dono", async () => {
    const b = await accept(mkBank(), "fundos-do-templo");
    const r = removeClient(b, "fundos-do-templo", { reason: "Saque" });
    expect(r.bank.clients).toEqual([]);
    expect(r.returned).toBe(500);
    expect(r.events[0]).toMatchObject({ type: "client-removed", reason: "Saque", returned: 500 });
    expect(code(() => removeClient(b, "x"))).toBe("NOT_FOUND");
    const noAmount = mkBank({ clients: [{ id: "c", clientId: "fundos-do-templo", name: "T", deposit: 500, income: 15 }] });
    expect(removeClient(noAmount, "c").returned).toBe(0);
    const relic = await accept(mkBank({ level: 2 }), "reliquia-sob-custodia");
    expect(removeClient(relic, "reliquia-sob-custodia").events[0].text).toContain("Um item");
  });

  it("[R-CLI-07] não sai com capital emprestado (salvo force); dívida continua obrigação do fundador", async () => {
    let b = await accept(mkBank(), "fundos-do-templo");
    const t = takeDepositCapital(b, { clients: { "fundos-do-templo": 200 } });
    b = t.bank;
    b.businesses = [{ id: "n1", capitalSources: t.capitalSources }];
    expect(code(() => removeClient(b, "fundos-do-templo"))).toBe("CLIENT_CAPITAL_LENT");
    b = recordClientLoss(b, "fundos-do-templo", 100).bank;
    const r = removeClient(b, "fundos-do-templo", { force: true });
    expect(r.lentOut).toBe(200);
    expect(r.returned).toBe(200);
    expect(r.events.map((e) => e.type)).toEqual(["client-removed", "client-capital-pending", "client-debt-remains"]);
    expect(depositDebt(r.bank).clients).toEqual({ "fundos-do-templo": 100 });
    const back = returnDepositCapital(r.bank, { clients: { "fundos-do-templo": 200 } });
    expect(back.events.some((e) => e.type === "client-deposit-returned-to-owner")).toBe(true);
  });

  it("[R-CLI-24] Baú do aventureiro: o dono saca tudo sem aviso, mesmo com capital emprestado", async () => {
    let b = await accept(mkBank(), "bau-do-aventureiro");
    const t = takeDepositCapital(b, { clients: { "bau-do-aventureiro": 400 } });
    b = t.bank;
    b.businesses = [{ id: "n1", capitalSources: t.capitalSources }];
    const r = ownerWithdraw(b, "bau-do-aventureiro");
    expect(r.bank.clients).toEqual([]);
    expect(r.returned).toBe(400);
    expect(r.lentOut).toBe(400);
    expect(r.events[0].reason).toBe("O dono sacou tudo sem aviso");
    expect(clientReminders(await accept(mkBank(), "bau-do-aventureiro"))[0].kind).toBe("owner-withdraw");
    const t2 = await accept(mkBank(), "fundos-do-templo");
    expect(code(() => ownerWithdraw(t2, "fundos-do-templo"))).toBe("NOT_ELIGIBLE");
    expect(code(() => ownerWithdraw(t2, "x"))).toBe("NOT_FOUND");
  });

  it("[R-CLI-25] Dote: data do casamento informada, lembrete uma vez quando chega, devolução = removeClient", async () => {
    let b = await accept(mkBank(), "dote-de-uma-noiva", { returnAtRest: 10 });
    expect(b.clients[0].returnAtRest).toBe(10);
    expect(clientReminders(b).find((x) => x.kind === "return-date").text).toContain("descanso 10");
    expect(clientRestCheck(at(b, 9)).pending).toEqual([]);
    const r = clientRestCheck(at(b, 10));
    expect(r.pending[0]).toMatchObject({ kind: "client-return-due", context: { entryId: "dote-de-uma-noiva" } });
    expect(r.events[0].type).toBe("client-return-due");
    expect(clientRestCheck(at(r.bank, 11)).pending).toEqual([]);
    const s = setClientReturnDate(r.bank, "dote-de-uma-noiva", 20);
    expect(s.bank.clients[0]).toMatchObject({ returnAtRest: 20, flags: { returnNotified: false } });
    expect(clientRestCheck(at(s.bank, 20)).pending).toHaveLength(1);
    const cleared = setClientReturnDate(s.bank, "dote-de-uma-noiva", null);
    expect(cleared.events[0].text).toContain("removida");
    expect(code(() => setClientReturnDate(b, "dote-de-uma-noiva", 1.5))).toBe("INVALID_REST");
    expect(code(() => setClientReturnDate(b, "x", 3))).toBe("NOT_FOUND");
    expect(removeClient(at(r.bank, 10), "dote-de-uma-noiva", { reason: "Casamento" }).returned).toBe(600);
  });

  it("[R-CLI-25] Dote sem data: aviso no aceite e lembrete; datas inválidas são recusadas", async () => {
    const r = await acceptClient(mkBank(), "dote-de-uma-noiva");
    expect(r.events.some((e) => e.type === "client-return-date-missing")).toBe(true);
    expect(clientReminders(r.bank).find((x) => x.kind === "return-date").text).toContain("não informada");
    expect(await acode(() => acceptClient(mkBank(), "dote-de-uma-noiva", undefined, { returnAtRest: -1 }))).toBe("INVALID_REST");
    const legacy = mkBank({ clients: [{ id: "c", clientId: "fundos-do-templo", name: "T", deposit: 500, income: 15, amount: 500 }] });
    const s = setClientReturnDate(legacy, "c", 0);
    expect(clientRestCheck(s.bank).pending).toHaveLength(1);
    expect(clientRestCheck(legacy).pending).toEqual([]);
  });

  it("[R-CLI-25] [R-CLI-34] Dote e Hoard do dragão não servem de capital", async () => {
    let b = await accept(mkBank(), "dote-de-uma-noiva");
    expect(clientCapitalAvailable(b).clients).toEqual({ "dote-de-uma-noiva": 0 });
    b = await accept(mkBank({ level: 3 }), "hoard-de-um-dragao");
    expect(clientCapitalAvailable(b, undefined, {}).total).toBe(0);
    expect(code(() => takeDepositCapital(b, { clients: { "hoard-de-um-dragao": 1 } }))).toBe("CAPITAL_LIMIT");
    expect(clientReminders(b).map((x) => x.kind)).toEqual(["not-capital", "loss-multiplier"]);
  });
});

describe("renda dos clientes", () => {
  it("[R-CLI-06] renda da tabela a cada 7 descansos, proporcional à parte no cofre (taxa de 5%: sem pontos extras)", async () => {
    let b = mkBank({ level: 3 });
    b = await accept(b, "heranca-a-prazo");
    b = await accept(b, "fundos-do-templo");
    expect(clientIncome(b)).toBe(265);
    const t = takeDepositCapital(b, { clients: { "heranca-a-prazo": 2500 } });
    expect(clientIncomeDetails(t.bank)).toEqual([
      { entryId: "heranca-a-prazo", name: "Herança a prazo", income: 125, base: 125, extra: 0, points: 0 },
      { entryId: "fundos-do-templo", name: "Fundos do templo", income: 15, base: 15, extra: 0, points: 0 }
    ]);
    const over = mkBank({ clients: [{ id: "c", clientId: "fundos-do-templo", name: "T", deposit: 500, income: 15, amount: 900 }] });
    expect(clientIncome(over)).toBe(15);
    const noAmount = mkBank({ clients: [{ id: "c", clientId: "fundos-do-templo", name: "T", deposit: 500, income: 15 }] });
    expect(clientIncome(noAmount)).toBe(0);
  });

  it("[R-CLI-06] collectClientIncome paga ao fundador só no fim do ciclo e uma vez por descanso", async () => {
    const b = await accept(mkBank({ founder: 0 }), "bau-do-aventureiro");
    expect(collectClientIncome(at(b, 6)).amount).toBe(0);
    const r = collectClientIncome(at(b, 7));
    expect(r.amount).toBe(50);
    expect(r.bank.funds.founder).toBe(50);
    expect(r.bank.cooldowns[CLIENT_INCOME_COOLDOWN]).toBe(7);
    expect(r.bank.ledger.at(-1).type).toBe("renda-clientes");
    expect(collectClientIncome(r.bank).events).toEqual([]);
    expect(collectClientIncome(at(mkBank(), 7)).events).toEqual([]);
    expect(collectClientIncome(at(mkBank({ level: 0 }), 7)).amount).toBe(0);
  });

  it("[R-CLI-06] a renda quita primeiro o saque além do saldo (D-21, D-184)", async () => {
    const b = { ...(await accept(mkBank({ level: 3 }), "heranca-a-prazo")), overdraft: 100 };
    const r = collectClientIncome(at(b, 7));
    expect(r.amount).toBe(250);
    expect(r.bank.overdraft).toBe(0);
    expect(r.bank.funds.founder).toBe(150);
    expect(r.events[0].type).toBe("overdraft-repaid");
  });

  it("[R-CLI-07] dívida, pânico e vaga de tesoureiro bloqueiam a renda dos clientes", async () => {
    let b = await accept(mkBank(), "bau-do-aventureiro");
    const debt = recordClientLoss(b, "bau-do-aventureiro", 100).bank;
    expect(clientIncome(debt)).toBe(0);
    const r = collectClientIncome(at(debt, 7));
    expect(r.events[0]).toMatchObject({ type: "client-income-blocked", reasons: ["DEBT"] });
    expect(r.bank.cooldowns[CLIENT_INCOME_COOLDOWN]).toBe(7);
    expect(r.bank.funds.founder).toBe(0);
    const panic = addEffect(b, { kind: PANIC_EFFECT, untilRest: 14 });
    expect(collectClientIncome(at(panic, 7)).events[0].reasons).toEqual(["PANIC"]);
    let l3 = await accept(mkBank({ level: 3 }), "reserva-real");
    l3 = { ...l3, staff: l3.staff.filter((s) => s.role !== "tesoureiro") };
    expect(clientIncomeDetails(l3)[0].income).toBe(0);
    expect(collectClientIncome(at(l3, 7)).events[0].reasons).toContain("NO_TREASURER");
  });
});

describe("capital e perdas", () => {
  it("[R-CLI-07] até metade do cliente como capital; perdas viram dívida a repor", async () => {
    const b = await accept(mkBank(), "bau-do-aventureiro");
    expect(clientCapitalAvailable(b)).toEqual({ clients: { "bau-do-aventureiro": 400 }, total: 400, blocked: [] });
    const r = recordClientLoss(b, "bau-do-aventureiro", 100, { reason: "Assalto" });
    expect(r.debt).toBe(100);
    expect(r.bank.clients[0].amount).toBe(700);
    expect(depositDebt(r.bank).clients).toEqual({ "bau-do-aventureiro": 100 });
    expect(clientCapitalAvailable(r.bank).total).toBe(0);
    expect(clientCapitalAvailable(r.bank).blocked[0].code).toBe("DEBT");
    const out = recordClientLoss(b, "bau-do-aventureiro", 50, { fromVault: false });
    expect(out.bank.clients[0].amount).toBe(800);
    expect(code(() => recordClientLoss(b, "bau-do-aventureiro", -1))).toBe("INVALID_AMOUNT");
    expect(code(() => recordClientLoss(b, "x", 1))).toBe("NOT_FOUND");
    expect(clientLossMultiplier(b.clients[0])).toBe(1);
  });

  it("[R-CLI-29] Herança a prazo pode ser usada inteira como capital", async () => {
    const b = await accept(mkBank({ level: 2 }), "heranca-a-prazo");
    expect(clientCapitalAvailable(b).clients["heranca-a-prazo"]).toBe(5000);
    expect(takeDepositCapital(b, { clients: { "heranca-a-prazo": 5000 } }).bank.clients[0].amount).toBe(0);
  });

  it("[R-CLI-34] Hoard do dragão: cada moeda perdida é cobrada em dobro", async () => {
    const b = await accept(mkBank({ level: 3 }), "hoard-de-um-dragao");
    expect(clientLossMultiplier(b.clients[0], { catalog: defaultCatalog() })).toBe(2);
    expect(clientLossMultiplier({ effects: { lossMultiplier: 3 } })).toBe(3);
    const r = recordClientLoss(b, "hoard-de-um-dragao", 1000);
    expect(r.bank.clients[0].amount).toBe(29000);
    expect(r.debt).toBe(2000);
    expect(depositDebt(r.bank).clients).toEqual({ "hoard-de-um-dragao": 2000 });
    expect(r.events.at(-1).type).toBe("client-loss-multiplied");
    const zero = recordClientLoss(b, "hoard-de-um-dragao", 0);
    expect(zero.debt).toBe(0);
    // repor a dívida dobrada devolve o dobro ao tesouro do dragão (D-197)
    const paid = repayDepositDebt({ ...r.bank, funds: { ...r.bank.funds, founder: 2000 } }, 2000);
    expect(paid.bank.clients[0].amount).toBe(31000);
    expect(clientIncome(paid.bank)).toBe(2100);
  });

  it("[R-CLI-37] Senhor dos Nove Infernos: perdas cobradas em favores, sem dívida em ouro", async () => {
    const b = await accept(mkBank({ level: 3 }), "contas-de-um-senhor-dos-nove-infernos");
    const r = recordClientLoss(b, "contas-de-um-senhor-dos-nove-infernos", 5000);
    expect(r.debt).toBe(0);
    expect(r.bank.deposits.debt).toBe(0);
    expect(r.bank.clients[0].amount).toBe(15000);
    expect(r.events[0].type).toBe("client-loss-favors");
    expect(r.pending[0].kind).toBe("client-favor");
    expect(clientIncome(r.bank)).toBe(1500);
    const outside = recordClientLoss(b, "contas-de-um-senhor-dos-nove-infernos", 100, { fromVault: false });
    expect(outside.bank.clients[0].amount).toBe(20000);
    expect(recordClientLoss(b, "contas-de-um-senhor-dos-nove-infernos", 0).pending).toEqual([]);
    expect(code(() => recordClientLoss(b, "contas-de-um-senhor-dos-nove-infernos", 30000))).toBe("INSUFFICIENT_DEPOSITS");
    const noAmount = mkBank({ level: 3, clients: [{ id: "c", clientId: "contas-de-um-senhor-dos-nove-infernos", name: "D", deposit: 20000, income: 2000 }] });
    expect(code(() => recordClientLoss(noAmount, "c", 1))).toBe("INSUFFICIENT_DEPOSITS");
    expect(clientReminders(b)[0].kind).toBe("favors");
  });

  it("[R-CLI-33] Reserva real: perdê-la é crime contra a Coroa (aviso + pendência)", async () => {
    const b = await accept(mkBank({ level: 3 }), "reserva-real");
    const r = recordClientLoss(b, "reserva-real", 1000);
    expect(r.events.some((e) => e.type === "crown-crime")).toBe(true);
    expect(r.pending[0].kind).toBe("crown-crime");
    expect(recordClientLoss(b, "reserva-real", 0).pending).toEqual([]);
    expect(clientReminders(b)[0].kind).toBe("crown-crime");
  });
});

describe("particularidades para outras áreas", () => {
  it("[R-CLI-23] [R-CLI-31] mudanças de gravidade: Corrida grave → média; Fiscal +1; dono perigoso", async () => {
    let b = mkBank({ level: 2 });
    expect(clientSeverityShifts(b)).toEqual({ corridaGraveToMedia: false, fiscal: 0, sources: [] });
    b = await accept(b, "fundos-do-templo");
    b = await accept(b, "ouro-sem-nome");
    const s = clientSeverityShifts(b);
    expect(s.corridaGraveToMedia).toBe(true);
    expect(s.fiscal).toBe(1);
    expect(s.sources.map((x) => x.kind)).toEqual(["corrida", "fiscal"]);
    expect(clientReminders(b).map((x) => x.kind)).toEqual(["dangerous-owner"]);
  });

  it("[R-CLI-30] [R-CLI-36] faces extras no d6 e CD dos assaltos", async () => {
    let b = mkBank({ level: 3 });
    expect(extraAssaultFaces(b)).toBe(0);
    expect(assaultDcBonus(b)).toBe(0);
    b = await accept(b, "reliquia-sob-custodia");
    b = await accept(b, "tesouro-de-um-reino-exilado");
    expect(extraAssaultFaces(b)).toBe(1);
    expect(assaultDcBonus(b)).toBe(2);
    const fx = clientEffects(b);
    expect(fx).toMatchObject({ extraAssaultFaces: 1, assaultDcBonus: 2, perks: [], reminders: [] });
    expect(clientEffects(b, undefined, { businessId: "n" }).severityShifts.fiscal).toBe(0);
  });

  it("[R-CLI-26] Caixa dos pescadores: +2 em um teste, uma vez por negócio", async () => {
    const b = await accept(mkBank(), "caixa-dos-pescadores");
    expect(fishermenBonusAvailable(b, "n1")).toEqual({ entryId: "caixa-dos-pescadores", value: 2 });
    expect(clientPerks(b)[0].available).toBe(false); // sem negócio
    const r = useClientPerk(b, "caixa-dos-pescadores", PERKS.DOCK_FAVOR, undefined, { businessId: "n1" });
    expect(r.value).toBe(2);
    expect(r.bank.clients[0].flags.dockFavorUsedIn).toEqual(["n1"]);
    expect(fishermenBonusAvailable(r.bank, "n1")).toBeNull();
    expect(fishermenBonusAvailable(r.bank, "n2")).not.toBeNull();
    expect(code(() => useClientPerk(r.bank, "caixa-dos-pescadores", PERKS.DOCK_FAVOR, undefined, { businessId: "n1" }))).toBe("PERK_UNAVAILABLE");
    let msg = "";
    try { useClientPerk(b, "caixa-dos-pescadores", PERKS.DOCK_FAVOR); } catch (e) { msg = e.message; }
    expect(msg).toContain("informe o negócio");
    const legacy = mkBank({ clients: [{ id: "c", clientId: "caixa-dos-pescadores", name: "P", deposit: 400, income: 20, amount: 400 }] });
    expect(useClientPerk(legacy, "c", PERKS.DOCK_FAVOR, undefined, { businessId: "n" }).bank.clients[0].flags.dockFavorUsedIn).toEqual(["n"]);
    expect(fishermenBonusAvailable(mkBank(), "n1")).toBeNull();
  });

  it("[R-CLI-27] Moedas do mendigo: uma única vez, Segurança +3 contra um assalto (D-152)", async () => {
    const b = await accept(mkBank(), "moedas-do-mendigo");
    const p = clientPerks(b);
    expect(p[0]).toMatchObject({ perk: PERKS.BEGGAR_WARNING, value: 3, available: true });
    const r = useClientPerk(b, "moedas-do-mendigo", PERKS.BEGGAR_WARNING);
    expect(r.value).toBe(3);
    expect(r.bank.clients[0].flags.warningUsed).toBe(true);
    expect(clientPerks(r.bank)[0].available).toBe(false);
    let msg = "";
    try { useClientPerk(r.bank, "moedas-do-mendigo", PERKS.BEGGAR_WARNING); } catch (e) { msg = e.message; }
    expect(msg).not.toContain("informe");
  });

  it("[R-CLI-28] Tesouro da guilda: vantagem uma vez a cada 15 descansos", async () => {
    const b = await accept(mkBank({ level: 2, rest: 3 }), "tesouro-da-guilda");
    const r = useClientPerk(b, "tesouro-da-guilda", PERKS.GUILD_ADVANTAGE);
    expect(r.value).toBeNull();
    expect(code(() => useClientPerk(at(r.bank, 14), "tesouro-da-guilda", PERKS.GUILD_ADVANTAGE))).toBe("PERK_UNAVAILABLE");
    expect(useClientPerk(at(r.bank, 15), "tesouro-da-guilda", PERKS.GUILD_ADVANTAGE).events[0].text).toContain("vantagem");
    const closed = { ...b, clock: { rest: 3, openedAtRest: null } };
    expect(clientPerks(closed)[0].available).toBe(false);
  });

  it("[R-CLI-32] Companhia de bardos: anula uma Corrida ao balcão a cada 15 descansos", async () => {
    const b = await accept(mkBank({ level: 2 }), "companhia-de-bardos");
    const r = useClientPerk(b, "companhia-de-bardos", PERKS.BARDS_CANCEL_CORRIDA);
    expect(r.events[0].text).toContain("anulam");
    expect(clientPerks(r.bank)[0].available).toBe(false);
    expect(clientPerks(at(r.bank, 15))[0].available).toBe(true);
  });

  it("[R-CLI-26] erros de particularidade: desconhecida, cliente sem ela, cliente inexistente", async () => {
    const b = await accept(mkBank(), "fundos-do-templo");
    expect(code(() => useClientPerk(b, "fundos-do-templo", "voar"))).toBe("UNKNOWN_PERK");
    expect(code(() => useClientPerk(b, "fundos-do-templo", PERKS.GUILD_ADVANTAGE))).toBe("NOT_ELIGIBLE");
    expect(code(() => useClientPerk(b, "x", PERKS.GUILD_ADVANTAGE))).toBe("NOT_FOUND");
  });

  it("[R-CLI-26] só reserva para um negócio existente e mantém um único favor por negócio", async () => {
    const b = await accept(mkBank(), "caixa-dos-pescadores");
    const id = b.clients[0].id;
    const perk = PERKS.DOCK_FAVOR;
    expect(code(() => queueClientPerk(b, id, perk, undefined, { businessId: "n1" }))).toBe("NOT_FOUND");
    delete b.clients[0].flags; // dados antigos sem flags também aceitam reserva
    b.businesses = [{ id: "n1", name: "Penhores" }, { id: "n2", name: "Guarda de colheitas" }];
    const r = queueClientPerk(b, id, perk, undefined, { businessId: "n1" });
    expect(r.events[0]).toMatchObject({ type: "client-perk-queued", businessId: "n1" });
    expect(clientPerks(r.bank, undefined, { businessId: "n1" })[0]).toMatchObject({ queued: true, available: true });
    expect(clientPerks(r.bank, undefined, { businessId: "n2" })[0]).toMatchObject({ queued: false, available: true });
    expect(code(() => queueClientPerk(r.bank, id, perk, undefined, { businessId: "n1" }))).toBe("PERK_QUEUED");
    expect(clientPerks(b, undefined, { businessId: "n1" })[0].queued).toBe(false);
    const used = useClientPerk(r.bank, id, perk, undefined, { businessId: "n1" });
    expect(clientPerks(used.bank, undefined, { businessId: "n1" })[0]).toMatchObject({ queued: false, available: false });
  });

  it("[R-CLI-28] [R-CLI-27] [R-CLI-32] a reserva não gasta a recarga e não pode ser duplicada", async () => {
    let b = await accept(mkBank({ level: 3 }), "tesouro-da-guilda");
    b = await accept(b, "moedas-do-mendigo");
    b = await accept(b, "companhia-de-bardos");
    for (const { entryId, perk } of clientPerks(b)) {
      b = queueClientPerk(b, entryId, perk).bank;
      expect(code(() => queueClientPerk(b, entryId, perk))).toBe("PERK_QUEUED");
      expect(clientPerks(b).find((p) => p.perk === perk)).toMatchObject({ queued: true, available: true });
    }
    expect(b.cooldowns).toEqual({});
    expect(b.clients.find((c) => c.clientId === "moedas-do-mendigo").flags.warningUsed).toBe(false);
  });

  it("[R-CLI-38] efeitos guardados na entrada valem; cliente fora do catálogo não tem efeitos", async () => {
    const b = mkBank({ clients: [
      { id: "a", clientId: "sumiu", name: "A", deposit: 0, income: 0, amount: 0 },
      { id: "b", clientId: "sumiu", name: "B", deposit: 0, income: 0, amount: 0, effects: { assaultDcBonus: 1 } }
    ] });
    expect(assaultDcBonus(b)).toBe(1);
    expect(clientReminders(b)).toEqual([]);
  });
});

describe("clientes — correções da revisão F07", () => {
  it("[R-CLI-35] a escolha do encantamento grátis não oferece encantamentos já aplicados ou em obra (D-140)", async () => {
    const base = mkBank({ level: 3 });
    const b = {
      ...base,
      vault: { ...base.vault, enchantments: [{ id: "tempera-ana", source: "obra", clientId: null }, "olho-vigilante"] },
      construction: [{ id: "e1", kind: "enchantment", targetId: "selo-das-cinzas", readyAtRest: 9, cost: 0, data: {} },
        { id: "h1", kind: "hire", targetId: "guarda", readyAtRest: 9, cost: 0, data: {} }]
    };
    const ids = (await acceptClient(b, "cofre-de-um-arquimago")).pending[0].options.map((o) => o.id);
    expect(ids).not.toContain("tempera-ana");
    expect(ids).not.toContain("olho-vigilante");
    expect(ids).not.toContain("selo-das-cinzas");
    expect(ids).toContain("veios-de-ferro-vivo");
  });
});

describe("clientes — lembrete do dote vencido (revisão F13)", () => {
  it("[R-CLI-25] depois da data do casamento o lembrete avisa que a devolução está vencida", async () => {
    const b = (await acceptClient(mkBank(), "dote-de-uma-noiva", undefined, { returnAtRest: 3 })).bank;
    const atRest = (rest) => ({ ...b, clock: { ...b.clock, rest } });
    expect(clientReminders(atRest(2)).find((x) => x.kind === "return-date").text).toContain("descanso 3");
    expect(clientReminders(atRest(3)).find((x) => x.kind === "return-date").text).toContain("DATA VENCIDA");
  });
});

describe("G03 — limite, renda extra, recusas e sustos", () => {
  const xo = (role, extraordinaryId, id = extraordinaryId) => ({
    id, role, tier: null, extraordinaryId, name: "", status: "ativo", readyAtRest: null, suspect: false, count: 1
  });
  const withStaff = (bank, ...extra) => ({ ...bank, staff: [...bank.staff, ...extra] });

  it("[R-CLI-03] [R-MOD-28] Sala de Audiências: o limite de clientes sobe em 1 (não vale na montagem)", async () => {
    const b = { ...mkBank({ level: 2 }), modules: ["sala-de-audiencias"] };
    expect(clientLimitBonus(b)).toBe(1);
    expect(clientLimitBonus(mkBank())).toBe(0);
    expect(maxClients(b)).toBe(3);
    expect(maxClients({ ...mkBank({ level: 0 }), modules: ["sala-de-audiencias"] })).toBe(0);
    let x = await accept(b, "fundos-do-templo");
    x = await accept(x, "tesouro-da-guilda");
    x = await accept(x, "heranca-a-prazo");
    expect(x.clients).toHaveLength(3);
    expect(await acode(() => acceptClient(x, "bau-do-aventureiro"))).toBe("CLIENT_LIMIT");
    // módulo desconhecido no banco não soma
    expect(clientLimitBonus({ ...b, modules: ["nao-existe"] })).toBe(0);
  });

  it("[R-CLI-39] [R-CLI-06] cada ponto percentual acima de 5% soma 1% do depósito do cliente à renda dele (D-332)", async () => {
    let b = mkBank({ level: 3 });
    b = { ...b, staff: b.staff.map((s) => (s.role === "tesoureiro" ? { ...s, tier: "mestre" } : s)) }; // 7% → 2 pontos
    b = await accept(b, "heranca-a-prazo"); // 5.000, renda 250
    b = await accept(b, "reliquia-sob-custodia"); // item: depósito 0 → sem pontos
    expect(clientIncomeDetails(b)).toEqual([
      { entryId: "heranca-a-prazo", name: "Herança a prazo", income: 350, base: 250, extra: 100, points: 2 },
      { entryId: "reliquia-sob-custodia", name: "Relíquia sob custódia", income: 150, base: 150, extra: 0, points: 2 }
    ]);
    // metade no cofre: tudo proporcional (um roundPo só)
    const half = takeDepositCapital(b, { clients: { "heranca-a-prazo": 2500 } }).bank;
    expect(clientIncomeDetails(half)[0]).toMatchObject({ income: 175, base: 125, extra: 50 });
    // tesoureiro Mestre (7%) + Vampiro (+2%) = 9% → teto 8% → no máximo +3 pontos
    const capped = { ...b, staff: [...b.staff, xo("gerente", "vampiro-banqueiro")] };
    expect(clientIncomeDetails(capped)[0]).toMatchObject({ income: 400, extra: 150, points: 3 });
    // sem tesoureiro nos níveis 1–2: 5% (sem pontos); com o Vampiro: 7% → 2 pontos
    let l1 = await accept(mkBank(), "bau-do-aventureiro"); // 800, renda 50
    expect(clientIncome(l1)).toBe(50);
    l1 = withStaff(l1, xo("gerente", "vampiro-banqueiro"));
    expect(clientIncome(l1)).toBe(66); // 50 + 2% × 800
    // bloqueado: tudo 0
    const debt = recordClientLoss(l1, "bau-do-aventureiro", 100).bank;
    expect(clientIncomeDetails(debt)[0]).toEqual({ entryId: "bau-do-aventureiro", name: "Baú do aventureiro", income: 0, base: 0, extra: 0, points: 0 });
  });

  it("[R-CLI-39] a renda extra entra no pagamento do ciclo", async () => {
    let b = withStaff(mkBank({ founder: 0 }), xo("gerente", "vampiro-banqueiro"));
    b = await accept(b, "bau-do-aventureiro");
    const r = collectClientIncome(at(b, 7));
    expect(r.amount).toBe(66);
    expect(r.bank.funds.founder).toBe(66);
  });

  it("[R-EXT-66] Anjo contador recusa Ouro sem nome e Contas de um senhor dos Nove Infernos", async () => {
    const b = withStaff(mkBank({ level: 3 }), xo("tesoureiro", "anjo-contador", "anjo"));
    expect(clientRefusedBy(b, "ouro-sem-nome")).toEqual([{ staffId: "anjo", name: "Anjo contador" }]);
    expect(clientRefusedBy(b, "fundos-do-templo")).toEqual([]);
    expect(clientAcceptBlockers(b, "ouro-sem-nome").map((x) => x.code)).toEqual(["CLIENT_REFUSED"]);
    expect(await acode(() => acceptClient(b, "contas-de-um-senhor-dos-nove-infernos"))).toBe("CLIENT_REFUSED");
    expect(presentClient(b, "ouro-sem-nome").pending[0].options.map((o) => o.id)).toEqual(["decline"]);
    expect((await acceptClient(b, "reserva-real")).entry.clientId).toBe("reserva-real");
  });

  it("[R-EXT-62] Sentinela e Sabujo assustam clientes: d6 ao receber, com 1 o cliente vai embora (D-333)", async () => {
    const b = withStaff(mkBank({ level: 3 }), xo("guarda", "sentinela-de-olhos-multiplos", "sent"), xo("investigador", "sabujo-espectral", "sab"));
    const metas = [];
    const roller = scriptedRoller([4, 1]);
    const spy = async (f, meta) => { metas.push(meta); return roller(f, meta); };
    const r = await acceptClient(b, "fundos-do-templo", { roller: spy });
    expect(roller.calls).toEqual(["1d6", "1d6"]);
    expect(r.scared).toBe(true);
    expect(r.entry).toBeNull();
    expect(r.bank.clients).toEqual([]);
    expect(r.scareRolls).toEqual([
      { staffId: "sent", name: "Sentinela de olhos múltiplos", roll: 4, scared: false },
      { staffId: "sab", name: "Sabujo espectral", roll: 1, scared: true }
    ]);
    expect(r.events.map((e) => e.type)).toEqual(["client-scare-roll", "client-scare-roll", "client-scared"]);
    expect(metas[0]).toMatchObject({ kind: "client-scare", table: { title: "Susto do cliente (d6)" } });
    expect(metas[0].table.rows).toHaveLength(6);
    expect(metas[0].table.rows[0].label).toContain("vai embora");
    expect(metas[0].table.rows[1].label).toBe("O cliente fica");
    // sem 1: o cliente fica (eventos dos d6 antes do aceite)
    const ok = await acceptClient(b, "fundos-do-templo", { roller: scriptedRoller([2, 6]) });
    expect(ok.scared).toBe(false);
    expect(ok.entry.clientId).toBe("fundos-do-templo");
    expect(ok.events.map((e) => e.type)).toEqual(["client-scare-roll", "client-scare-roll", "client-accepted"]);
    // validação antes de rolar
    const roller2 = scriptedRoller([]);
    expect(await acode(() => acceptClient(b, "nao-existe", { roller: roller2 }))).toBe("NOT_FOUND");
    expect(roller2.calls).toEqual([]);
  });

  it("[R-CLI-35] Arquimago: a escolha do encantamento grátis é oferecida mesmo com o cofre sem vaga de encantamento", async () => {
    const b = mkBank({ level: 3, size: "armario", enchantments: [{ id: "tempera-ana", source: "obra" }, { id: "olho-vigilante", source: "obra" }] });
    const r = await acceptClient(b, "cofre-de-um-arquimago");
    expect(r.entry.clientId).toBe("cofre-de-um-arquimago");
    const ids = r.pending[0].options.map((o) => o.id);
    expect(ids).not.toContain("tempera-ana");
    expect(ids.length).toBe(6);
  });
});
