import { describe, it, expect } from "vitest";
import {
  CONSTRUCTION_KINDS, STAFF_VACANT_STATUSES, constructionLabel, startConstruction, constructionsOf, cancelConstruction,
  startLevelUpgrade, completeLevel, countStaff
} from "../../scripts/rules/construction.mjs";
import { advanceRest } from "../../scripts/rules/clock.mjs";
import { createBank } from "../../scripts/rules/state.mjs";
import { pay, receive } from "../../scripts/rules/funds.mjs";
import { defaultCatalog } from "../../scripts/rules/data/index.mjs";

const ARGS = { id: "b", name: "Banco", founderActorId: "a", settlement: "Vila", authorized: true };

function code(fn) {
  try { fn(); } catch (e) { return e.code; }
  return null;
}

/** Avança n descansos aplicando as obras de nível concluídas. */
function rests(bank, n) {
  let b = bank;
  const events = [];
  for (let i = 0; i < n; i++) {
    const r = advanceRest(b);
    b = r.bank;
    events.push(...r.events);
    for (const item of r.completed) {
      if (item.kind === "level") {
        const done = completeLevel(b, item);
        b = done.bank;
        events.push(...done.events);
      }
    }
  }
  return { bank: b, events };
}

function openBank(founder = 0) {
  const b = rests(createBank(ARGS).bank, 5).bank;
  return { ...b, vault: { ...b.vault, size: "camara" }, funds: { ...b.funds, founder } };
}

describe("construction — fila genérica", () => {
  it("[R-REQ-08] todas as obras correm em paralelo", () => {
    let { bank } = createBank(ARGS);
    for (const kind of CONSTRUCTION_KINDS.filter((k) => k !== "level")) {
      bank = startConstruction(bank, { kind, targetId: "x", rests: 2 }).bank;
    }
    expect(bank.construction).toHaveLength(6);
    expect(constructionsOf(bank)).toHaveLength(6);
    expect(constructionsOf(bank, "vault")).toEqual([
      { id: "vault-x", kind: "vault", targetId: "x", readyAtRest: 2, cost: 0, data: {} }
    ]);
    const r = advanceRest(advanceRest(bank).bank);
    expect(r.completed).toHaveLength(5);
    expect(r.bank.construction.map((c) => c.id)).toEqual(["level-1"]);
  });
  it("[R-REQ-07] peças opcionais (defesas, módulos) entram na fila quando o fundador quiser, pagando", () => {
    const bank = openBank(1000);
    const r = startConstruction(
      bank, { kind: "defense", targetId: "mastins", rests: 1, cost: 300, data: { name: "Mastins" } }, undefined,
      { source: "vault" }
    );
    expect(r.bank.funds.founder).toBe(700);
    expect(r.item).toMatchObject({ id: "defense-mastins", readyAtRest: 6, cost: 300 });
    expect(r.events.map((e) => e.type)).toEqual(["payment", "construction-started"]);
    expect(r.bank.ledger.at(-1)).toMatchObject({ type: "obra-defense", text: "Obra: Mastins: 300 po pagos do saldo no cofre." });
    const sem = startConstruction(bank, { kind: "module", targetId: "m", rests: 1 }, undefined, { source: "vault" });
    expect(sem.bank.ledger.at(-1).text).toBe("Obra: m: 0 po pagos do saldo no cofre.");
    expect(code(() => startConstruction(openBank(0), { kind: "defense", targetId: "m", rests: 1, cost: 1 }, undefined, {})))
      .toBe("INSUFFICIENT_FUNDS");
    const twice = startConstruction(r.bank, { kind: "defense", targetId: "mastins", rests: 1 });
    expect(twice.item.id).toBe("defense-mastins-2");
  });
  it("validações de obra", () => {
    const { bank } = createBank(ARGS);
    expect(code(() => startConstruction(bank, { kind: "torre", targetId: "x", rests: 1 }))).toBe("INVALID_CONSTRUCTION");
    expect(code(() => startConstruction(bank, undefined))).toBe("INVALID_CONSTRUCTION");
    expect(code(() => startConstruction(bank, { kind: "hire", targetId: "x", rests: 0 }))).toBe("INVALID_CONSTRUCTION");
    expect(code(() => startConstruction(bank, { kind: "hire", targetId: "x", rests: 1.5 }))).toBe("INVALID_CONSTRUCTION");
  });
  it("cancelConstruction remove a obra sem reembolso (D-123)", () => {
    const { bank: b0 } = createBank(ARGS);
    const bank = { ...b0, level: 1 };
    const r = cancelConstruction(bank, "level-1");
    expect(r.bank.construction).toEqual([]);
    expect(r.item.id).toBe("level-1");
    expect(r.bank.ledger).toEqual(bank.ledger);
    expect(r.events[0]).toMatchObject({ type: "construction-cancelled", text: "Obra cancelada: Nível (Casa de Câmbio)." });
    expect(code(() => cancelConstruction(bank, "x"))).toBe("NOT_FOUND");
  });
  it("constructionLabel com tipo ou nome ausentes", () => {
    expect(constructionLabel({ kind: "outro", targetId: "t" })).toBe("outro (t)");
    expect(constructionLabel({ kind: "hire", targetId: "gerente", data: {} })).toBe("Contratação (gerente)");
  });
});

describe("construction — abertura e ampliações", () => {
  it("[R-REQ-09] ao concluir o nível 1 o banco abre e grava openedAtRest", () => {
    const { bank, events } = rests(createBank(ARGS).bank, 5);
    expect(bank.level).toBe(1);
    expect(bank.clock).toEqual({ rest: 5, openedAtRest: 5 });
    expect(events.find((e) => e.type === "level-completed")).toMatchObject({ level: 1, name: "Casa de Câmbio" });
  });
  it("[R-NIV-05] o custo do nível inclui a contratação da equipe comum", () => {
    const { bank, events } = rests(createBank(ARGS).bank, 5);
    expect(bank.staff).toEqual([
      { id: "gerente", role: "gerente", tier: "comum", extraordinaryId: null, name: "Gerente comum", status: "ativo",
        readyAtRest: null, suspect: false, count: 1 },
      { id: "escriba", role: "escriba", tier: "comum", extraordinaryId: null, name: "Escriba comum", status: "ativo",
        readyAtRest: null, suspect: false, count: 1 },
      { id: "guarda", role: "guarda", tier: "comum", extraordinaryId: null, name: "Guarda comum", status: "ativo",
        readyAtRest: null, suspect: false, count: 1 }
    ]);
    expect(events.filter((e) => e.type === "staff-hired")).toHaveLength(3);
    expect(bank.ledger.filter((l) => l.amount < 0)).toHaveLength(1);
  });
  it("[R-EQP-18] a equipe da ampliação chega quando a obra termina, completando só o que falta", () => {
    let bank = openBank(6500);
    bank = { ...bank, staff: [...bank.staff, { id: "esq", role: "guarda", tier: "comum", status: "ativo" },
      { id: "x", role: "avaliador", status: "vaga" }] };
    bank = startLevelUpgrade(bank).bank;
    expect(countStaff(bank, "guarda")).toBe(2);
    const at11 = rests(bank, 6).bank;
    expect(at11.level).toBe(1);
    expect(at11.staff).toHaveLength(5);
    const { bank: done, events } = rests(at11, 1);
    expect(done.level).toBe(2);
    expect(countStaff(done, "guarda")).toBe(3);
    expect(countStaff(done, "avaliador")).toBe(1);
    expect(countStaff(done, "gerente")).toBe(1);
    expect(done.staff.map((s) => s.id)).toEqual(["gerente", "escriba", "guarda", "esq", "x", "avaliador", "guarda-2"]);
    expect(events.find((e) => e.type === "level-completed")).toMatchObject({
      level: 2, text: "Ampliação concluída: o banco agora é Casa Bancária (nível 2)."
    });
    expect(done.clock.openedAtRest).toBe(5);
    expect(STAFF_VACANT_STATUSES).toContain("vaga");
  });
  it("[R-NIV-04] cada nível exige o anterior; uma ampliação por vez; máximo 3", () => {
    const founding = createBank(ARGS).bank;
    expect(code(() => startLevelUpgrade(founding))).toBe("PREVIOUS_LEVEL_INCOMPLETE");
    const bank = openBank(100000);
    const up = startLevelUpgrade(bank);
    expect(up.bank.funds.founder).toBe(100000 - 6500);
    expect(up.item).toMatchObject({ kind: "level", targetId: 2, readyAtRest: 12, cost: 6500 });
    expect(up.bank.ledger.at(-1)).toMatchObject({ type: "ampliacao", amount: -6500, source: "vault" });
    expect(code(() => startLevelUpgrade(up.bank))).toBe("UPGRADE_IN_PROGRESS");
    const lvl2 = rests(up.bank, 7).bank;
    expect(lvl2.level).toBe(2);
    const up3 = startLevelUpgrade(lvl2);
    expect(up3.item).toMatchObject({ targetId: 3, readyAtRest: 22, cost: 13000 });
    const lvl3 = rests(up3.bank, 10).bank;
    expect(lvl3.level).toBe(3);
    expect(code(() => startLevelUpgrade(lvl3))).toBe("MAX_LEVEL");
    expect(code(() => completeLevel(lvl2, { kind: "level", targetId: 1 }))).toBe("LEVEL_MISMATCH");
    expect(code(() => completeLevel(lvl2, { kind: "vault", targetId: 3 }))).toBe("INVALID_CONSTRUCTION");
    expect(code(() => completeLevel(lvl2, null))).toBe("INVALID_CONSTRUCTION");
  });
  it("[R-NIV-04] ampliação exige o custo; aliados podem pagar por fora", () => {
    expect(code(() => startLevelUpgrade(openBank(6499)))).toBe("INSUFFICIENT_FUNDS");
    const contributors = [{ actorId: "a", amount: 3500 }, { actorId: "aliado", amount: 3000 }];
    const r = startLevelUpgrade(openBank(0), undefined, { source: "external", contributors });
    expect(r.bank.ledger.at(-1)).toMatchObject({ source: "external", amount: -6500, contributors });
  });
  it("[R-NIV-06] durante uma ampliação o banco continua operando", () => {
    const up = startLevelUpgrade(openBank(7000)).bank;
    expect(up.level).toBe(1);
    expect(up.clock.openedAtRest).toBe(5);
    expect(receive(up, 100).bank.funds.founder).toBe(600);
    expect(pay(up, 100).bank.funds.founder).toBe(400);
    const other = startConstruction(up, { kind: "defense", targetId: "mastins", rests: 1 });
    expect(constructionsOf(other.bank)).toHaveLength(2);
  });
  it("completeLevel direto remove a obra da fila e não reabre um banco já aberto", () => {
    const bank = openBank(10000);
    const up = startLevelUpgrade(bank);
    const done = completeLevel(up.bank, up.item);
    expect(done.bank.construction).toEqual([]);
    expect(done.bank.clock.openedAtRest).toBe(5);
    const reopened = completeLevel({ ...createBank(ARGS).bank, clock: { rest: 3, openedAtRest: 1 } },
      { id: "level-1", kind: "level", targetId: 1 });
    expect(reopened.bank.clock.openedAtRest).toBe(1);
  });
  it("[R-NIV-05] função ausente na exigência do catálogo não contrata ninguém", () => {
    const base = defaultCatalog();
    const catalog = { ...base, levels: { ...base.levels, 1: { ...base.levels[1], requiredStaff: { gerente: 1 } } } };
    const done = completeLevel(createBank(ARGS).bank, { id: "level-1", kind: "level", targetId: 1 }, { catalog });
    expect(done.bank.staff.map((s) => s.role)).toEqual(["gerente"]);
  });
});

describe("construction — cofre de carvalho incluso por nível (G02)", () => {
  function levelUp(bank) {
    const up = startLevelUpgrade(bank, undefined, { source: "external" });
    return completeLevel(up.bank, up.item);
  }
  function opened(vault) {
    const b = rests(createBank(ARGS).bank, 5).bank;
    return { ...b, vault: { ...b.vault, ...vault } };
  }

  it("[R-NIV-15] [R-COF-29] a Casa Bancária inclui um armário de carvalho e o Grande Banco uma câmara de carvalho", () => {
    const lvl1 = opened({ enchantments: [{ id: "tempera-ana", source: "obra", clientId: null }] });
    expect(lvl1.vault).toMatchObject({ material: "carvalho-reforcado", size: "arca" });
    const lvl2 = levelUp(lvl1);
    expect(lvl2.bank.level).toBe(2);
    expect(lvl2.bank.vault).toMatchObject({ material: "carvalho-reforcado", size: "armario", credit: null });
    expect(lvl2.bank.vault.enchantments.map((e) => e.id)).toEqual(["tempera-ana"]);
    expect(lvl2.events.map((e) => e.type)).toContain("vault-included-upgraded");
    expect(lvl2.events[0].type).toBe("level-completed");
    const lvl3 = levelUp(lvl2.bank);
    expect(lvl3.bank.vault).toMatchObject({ material: "carvalho-reforcado", size: "camara" });
  });

  it("[R-COF-29] [R-COF-30] cofre de outro material menor: mantém o cofre e ganha o crédito; maior ou igual: nada muda", () => {
    const iron = levelUp(opened({ material: "ferro" }));
    expect(iron.bank.vault).toMatchObject({ material: "ferro", size: "arca", credit: { size: "armario", value: 200 } });
    expect(iron.events.find((e) => e.type === "vault-credit-granted")).toMatchObject({ value: 200, upgradeCost: 600 });
    expect(iron.pending).toEqual([]);
    const big = levelUp(opened({ material: "pedra", size: "armario" }));
    expect(big.bank.vault).toMatchObject({ material: "pedra", size: "armario", credit: null });
    expect(big.events.map((e) => e.type).filter((t) => t.startsWith("vault"))).toEqual([]);
  });
});

describe("construction — correções da revisão F02", () => {
  it("[R-REQ-03] a montagem da fundação (nível 1) não pode ser cancelada (D-126)", () => {
    const { bank } = createBank(ARGS);
    expect(code(() => cancelConstruction(bank, bank.construction[0].id))).toBe("CANNOT_CANCEL_FOUNDATION");
  });
  it("[R-REQ-09] a abertura é o descanso em que a obra do nível 1 ficou pronta, mesmo aplicada depois (D-20)", () => {
    let { bank } = createBank(ARGS);
    for (let i = 0; i < 7; i++) bank = advanceRest(bank).bank;
    const item = { id: "level-1", kind: "level", targetId: 1, readyAtRest: 5, cost: 0, data: {} };
    const done = completeLevel({ ...bank, construction: [] }, item);
    expect(done.bank.clock.openedAtRest).toBe(5);
  });
});
