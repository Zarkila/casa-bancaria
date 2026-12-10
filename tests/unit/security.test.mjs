import { describe, it, expect } from "vitest";
import {
  computeSecurity, installedDefenses, defensesByStage, defenseQuote, buyDefense, completeDefense,
  removeDefense, addSecurityBonus, SECURITY_EFFECT_KIND
} from "../../scripts/rules/security.mjs";
import { advanceRest, addEffect } from "../../scripts/rules/clock.mjs";
import { createBank } from "../../scripts/rules/state.mjs";
import { constructionsOf, cancelConstruction } from "../../scripts/rules/construction.mjs";
import { vacancies, payroll } from "../../scripts/rules/staff.mjs";
import { defaultCatalog } from "../../scripts/rules/data/index.mjs";

const ARGS = { id: "b", name: "Banco", founderActorId: "a", settlement: "Vila", authorized: true };

function code(fn) {
  try { fn(); } catch (e) { return e.code; }
  return null;
}

let seq = 0;
const guard = (tier = "comum", extra = {}) => ({
  id: `g${++seq}`, role: "guarda", tier, extraordinaryId: null, name: `Guarda ${tier}`,
  status: "ativo", readyAtRest: null, suspect: false, count: 1, ...extra
});
const extraordinary = (extraordinaryId, role = "guarda", count = 1) => ({
  id: `x${++seq}`, role, tier: null, extraordinaryId, name: "", status: "ativo", readyAtRest: null,
  suspect: false, count
});

/**
 * Banco aberto num nível, sem obras, com a equipe exigida (sem guardas, a menos que dados) e cofre dado.
 * Por padrão tem 1 guarda Comum por vaga exigida, para não haver penalidade de vaga.
 */
function bankWith({ level = 1, material = "carvalho-reforcado", size = "arca", enchantments = [], founder = 10000,
  guards, staff = [], defenses = [] } = {}) {
  const b = createBank(ARGS).bank;
  b.construction = [];
  b.level = level;
  b.clock.openedAtRest = 0;
  b.vault = { material, size, enchantments };
  b.funds.founder = founder;
  const required = defaultCatalog().levels[level].requiredStaff;
  const base = [];
  for (const role of ["gerente", "escriba", "avaliador", "tesoureiro"]) {
    for (let i = 0; i < required[role]; i++) {
      base.push({ ...guard("comum"), role, name: role });
    }
  }
  const g = guards ?? Array.from({ length: required.guarda }, () => guard("comum"));
  b.staff = [...base, ...g, ...staff];
  b.defenses = [...defenses];
  return b;
}

/** Avança n descansos aplicando as obras de defesa concluídas. */
function rests(bank, n, ctx) {
  let b = bank;
  const events = [];
  for (let i = 0; i < n; i++) {
    const r = advanceRest(b);
    b = r.bank;
    for (const item of r.completed) {
      const done = completeDefense(b, item, ctx);
      b = done.bank;
      events.push(...done.events);
    }
  }
  return { bank: b, events };
}

const partOf = (sec, source) => sec.parts.filter((p) => p.source === source);

describe("security — cálculo da Segurança", () => {
  it("[R-COF-23] a Segurança do material do cofre soma na Segurança do banco", () => {
    expect(computeSecurity(bankWith()).total).toBe(0);
    const s = computeSecurity(bankWith({ material: "ferro" }));
    expect(s.total).toBe(2);
    expect(partOf(s, "material")).toEqual([{ source: "material", label: "Material do cofre (Ferro)", value: 2 }]);
    expect(computeSecurity(bankWith({ material: "adamantina" })).total).toBe(4);
  });

  it("[R-COF-23] a parte do material conta para o limite +10", () => {
    const s = computeSecurity(bankWith({ material: "adamantina" }), undefined, { extraBonus: 9 });
    expect(s).toMatchObject({ total: 10, uncapped: 13, cap: 10, capped: true });
  });

  it("[R-ENC-18] Peso da Montanha e Olho Vigilante somam +1 de Segurança cada", () => {
    const b = bankWith({ size: "armario", enchantments: [{ id: "peso-da-montanha" }, { id: "olho-vigilante" }] });
    const s = computeSecurity(b);
    expect(partOf(s, "encantamentos")).toEqual([{ source: "encantamentos", label: "Encantamentos do cofre", value: 2 }]);
    expect(s.total).toBe(2);
    // encantamento sem bônus de Segurança não gera parte
    expect(partOf(computeSecurity(bankWith({ enchantments: [{ id: "tempera-ana" }] })), "encantamentos")).toEqual([]);
  });

  it("[R-ENC-05] o bônus de Segurança dos encantamentos conta para o limite de +10", () => {
    const b = bankWith({ material: "adamantina", size: "armario",
      enchantments: [{ id: "peso-da-montanha" }, { id: "olho-vigilante" }] });
    const s = computeSecurity(b, undefined, { extraBonus: 5 });
    expect(s.uncapped).toBe(11);
    expect(s.total).toBe(10);
  });

  it("[R-FUN-11] guardas: vale o bônus da categoria mais baixa entre os normais (não soma por guarda)", () => {
    const b = bankWith({ level: 2, guards: [guard("mestre"), guard("mestre"), guard("experiente")] });
    const s = computeSecurity(b);
    expect(partOf(s, "guardas")).toEqual([
      { source: "guardas", label: "Guardas (categoria mais baixa: Experiente)", value: 1 }
    ]);
    expect(s.total).toBe(1);
    const masters = bankWith({ level: 2, guards: [guard("mestre"), guard("mestre"), guard("mestre")] });
    expect(computeSecurity(masters).total).toBe(2);
    // guardas comuns: parte aparece com +0
    expect(partOf(computeSecurity(bankWith()), "guardas")[0].value).toBe(0);
  });

  it("[R-FUN-10] o bônus de Segurança dos guardas conta para o limite de +10", () => {
    const b = bankWith({ material: "adamantina", guards: [guard("mestre")] });
    const s = computeSecurity(b, undefined, { extraBonus: 5 });
    expect(s.uncapped).toBe(11);
    expect(s.total).toBe(10);
  });

  it("[R-VAG-08] vaga de Guarda: Segurança −1 por vaga", () => {
    const one = bankWith({ guards: [] });
    expect(partOf(computeSecurity(one), "vagas")).toEqual([
      { source: "vagas", label: "Vagas de guarda abertas", value: -1 }
    ]);
    const three = bankWith({ level: 2, material: "ferro", guards: [] });
    expect(computeSecurity(three).total).toBe(-1); // 2 do ferro − 3 vagas
    expect(partOf(computeSecurity(bankWith()), "vagas")).toEqual([]);
  });

  it("[R-VAG-08] sem piso: a Segurança pode ficar negativa (D-153)", () => {
    const b = bankWith({ level: 3, guards: [] });
    const s = computeSecurity(b);
    expect(s.total).toBe(-6);
    expect(s.capped).toBe(false);
  });

  it("[R-EXT-36] Naga guardiã: Segurança +1", () => {
    const b = bankWith({ level: 3, staff: [extraordinary("naga-guardia", "tesoureiro")] });
    b.staff = b.staff.filter((s) => !(s.role === "tesoureiro" && !s.extraordinaryId));
    const s = computeSecurity(b);
    expect(partOf(s, "extraordinario")).toEqual([{ source: "extraordinario", label: "Naga guardiã", value: 1 }]);
    expect(s.total).toBe(1);
  });

  it("[R-EXT-42] Esqueletos vigias: Segurança +1 (não soma por esqueleto); cada um ocupa uma vaga de guarda", () => {
    const b = bankWith({ level: 2, guards: [extraordinary("esqueletos-vigias", "guarda", 3)] });
    const s = computeSecurity(b);
    expect(partOf(s, "guardas")).toEqual([
      { source: "guardas", label: "Guardas (maior bônus: Esqueletos vigias)", value: 1 }
    ]);
    expect(partOf(s, "vagas")).toEqual([]);
    expect(partOf(s, "extraordinario")).toEqual([]);
    expect(s.total).toBe(1);
    const two = bankWith({ level: 2, guards: [extraordinary("esqueletos-vigias", "guarda", 2)] });
    expect(computeSecurity(two).total).toBe(0); // +1 dos esqueletos −1 vaga
  });

  it("[R-EXT-45] Ogro porteiro: Segurança +3; conta como um único guarda", () => {
    const b = bankWith({ level: 3, guards: [extraordinary("ogro-porteiro"), ...Array.from({ length: 5 }, () => guard("comum"))] });
    const s = computeSecurity(b);
    expect(partOf(s, "guardas")).toEqual([{ source: "guardas", label: "Guardas (maior bônus: Ogro porteiro)", value: 3 }]);
    expect(s.total).toBe(3);
  });

  it("[R-EXT-48] [R-EXT-74] Gárgulas de fachada: Segurança +2; a função guarda vale o maior entre normais e extraordinários (D-138)", () => {
    const b = bankWith({ level: 2, guards: [extraordinary("gargulas-de-fachada"), guard("experiente"), guard("experiente")] });
    const s = computeSecurity(b);
    expect(partOf(s, "guardas")).toEqual([{ source: "guardas", label: "Guardas (maior bônus: Gárgulas de fachada)", value: 2 }]);
    expect(s.total).toBe(2); // não soma +1 dos Experientes (um bônus só por função)
    // empate com os normais Mestres: vale +2 e o rótulo mostra a categoria
    const tie = bankWith({ level: 2, guards: [extraordinary("gargulas-de-fachada"), guard("mestre"), guard("mestre")] });
    expect(partOf(computeSecurity(tie), "guardas")).toEqual([{ source: "guardas", label: "Guardas (categoria mais baixa: Mestre)", value: 2 }]);
  });

  it("[R-EXT-74] entre guardas extraordinários conta só o maior bônus (Ogro +3, Gárgulas +2, Sentinela +2, Esqueletos +1)", () => {
    const b = bankWith({ level: 3, guards: [extraordinary("ogro-porteiro"), extraordinary("gargulas-de-fachada"),
      extraordinary("sentinela-de-olhos-multiplos"), extraordinary("esqueletos-vigias", "guarda", 3)] });
    const s = computeSecurity(b);
    expect(partOf(s, "guardas")).toEqual([{ source: "guardas", label: "Guardas (maior bônus: Ogro porteiro)", value: 3 }]);
    expect(s.total).toBe(3);
    // Sentinela sozinha: +2, sem folha
    const sent = bankWith({ level: 1, guards: [extraordinary("sentinela-de-olhos-multiplos")] });
    expect(computeSecurity(sent).total).toBe(2);
    expect(payroll(sent)).toBe(15 + 5); // gerente e escriba comuns; a Sentinela não tem folha
  });

  it("[R-EXT-75] [R-EXT-36] efeitos de funções diferentes somam: guardas + Naga (tesoureira)", () => {
    const b = bankWith({ level: 3, guards: [extraordinary("ogro-porteiro"), ...Array.from({ length: 5 }, () => guard("comum"))],
      staff: [extraordinary("naga-guardia", "tesoureiro")] });
    b.staff = b.staff.filter((x) => !(x.role === "tesoureiro" && !x.extraordinaryId));
    const s = computeSecurity(b);
    expect(partOf(s, "guardas")[0].value).toBe(3);
    expect(partOf(s, "extraordinario")).toEqual([{ source: "extraordinario", label: "Naga guardiã", value: 1 }]);
    expect(s.total).toBe(4);
  });

  it("[R-DEF-21] [R-DEF-22] Segurança = material + defesas + encantamentos + guardas + extraordinários, até +10; guardiões somam com os guardas", () => {
    expect(computeSecurity(bankWith({ guards: [guard("comum")] })).total).toBe(0); // sem nada: +0
    const b = bankWith({ level: 2, material: "pedra", enchantments: ["olho-vigilante"],
      defenses: ["mastins-de-guarda", "guarda-veterano"], guards: [guard("mestre"), guard("mestre"), guard("mestre")] });
    const s = computeSecurity(b);
    expect(partOf(s, "defesa").map((p) => p.value)).toEqual([1, 2]); // guardiões da tabela
    expect(partOf(s, "guardas")[0].value).toBe(2); // somam com os guardas da equipe
    expect(s.total).toBe(1 + s.parts.find((p) => p.source === "encantamentos").value + 1 + 2 + 2);
    const capped = bankWith({ level: 2, material: "adamantina", defenses: ["fechadura-ana", "glyph-of-warding", "mastins-de-guarda"],
      guards: [extraordinary("gargulas-de-fachada"), guard("mestre"), guard("mestre")] });
    expect(computeSecurity(capped).uncapped).toBe(4 + 2 + 2 + 1 + 2);
    expect(computeSecurity(capped).total).toBe(10);
  });

  it("[R-EXT-48] extraordinário sem bônus de Segurança não gera parte; nome dado ao funcionário é usado", () => {
    const b = bankWith({ level: 3, staff: [{ ...extraordinary("naga-guardia", "tesoureiro"), name: "Sssira" },
      extraordinary("mimico-domesticado", "tesoureiro")] });
    expect(partOf(computeSecurity(b), "extraordinario")).toEqual([
      { source: "extraordinario", label: "Sssira", value: 1 }
    ]);
  });

  it("[R-DEF-01] cada defesa instalada soma seu valor à Segurança do banco", () => {
    const b = bankWith({ level: 2, defenses: ["fechadura-ana", "sinos-e-fios", "glyph-of-warding", "mastins-de-guarda"] });
    const s = computeSecurity(b);
    expect(partOf(s, "defesa")).toEqual([
      { source: "defesa", label: "Fechadura: Fechadura anã", value: 2 },
      { source: "defesa", label: "Alarme: Sinos e fios", value: 1 },
      { source: "defesa", label: "Proteção arcana: Glifo de Proteção", value: 2 },
      { source: "defesa", label: "Guardião: Mastins de guarda", value: 1 }
    ]);
    expect(s.total).toBe(6);
  });

  it("[R-DEF-02] a Segurança tem máximo de +10 para tudo (inclusive o +3 do Mendigo — D-47)", () => {
    const b = bankWith({
      level: 3, material: "adamantina", size: "camara",
      enchantments: [{ id: "peso-da-montanha" }, { id: "olho-vigilante" }],
      guards: [extraordinary("ogro-porteiro"), ...Array.from({ length: 5 }, () => guard("comum"))],
      defenses: ["selo-de-arcane-lock"]
    });
    const before = computeSecurity(b);
    // material 4 + encantamentos 2 + Ogro 3 + selo 3 = 12 → limite +10
    expect(before).toMatchObject({ total: 10, uncapped: 12, capped: true, cap: 10 });
    const warned = computeSecurity(b, undefined, { extraBonus: 3, extraLabel: "Aviso do mendigo" });
    expect(warned).toMatchObject({ total: 10, uncapped: 15 });
    expect(partOf(warned, "extra")).toEqual([{ source: "extra", label: "Aviso do mendigo", value: 3 }]);
    // abaixo do limite o +3 conta inteiro
    const low = computeSecurity(bankWith(), undefined, { extraBonus: 3 });
    expect(low.total).toBe(3);
    expect(partOf(low, "extra")[0].label).toBe("Bônus extra");
  });

  it("[R-DEF-02] o limite vem do catálogo (ctx.catalog.security.cap)", () => {
    const catalog = { ...defaultCatalog(), security: { cap: 2 } };
    expect(computeSecurity(bankWith({ material: "ferro" }), { catalog }, { extraBonus: 1 })).toMatchObject({ total: 2, cap: 2 });
  });

  it("[R-DEF-02] extraBonus inválido é recusado", () => {
    expect(code(() => computeSecurity(bankWith(), undefined, { extraBonus: "3" }))).toBe("INVALID_AMOUNT");
    expect(code(() => computeSecurity(bankWith(), undefined, { extraBonus: Infinity }))).toBe("INVALID_AMOUNT");
  });

  it("[R-DEF-02] bônus temporários ativos (efeito security-bonus) somam e respeitam o limite (D-152)", () => {
    let b = bankWith();
    const added = addSecurityBonus(b, { value: 3, name: "Aviso do mendigo", untilRest: 1, source: "moedas-do-mendigo" });
    expect(added.effect).toMatchObject({ kind: SECURITY_EFFECT_KIND, untilRest: 1,
      data: { value: 3, name: "Aviso do mendigo", source: "moedas-do-mendigo" } });
    expect(added.events[0]).toMatchObject({ type: "security-bonus-added", text: "Aviso do mendigo: Segurança +3 até o descanso 1." });
    b = added.bank;
    expect(partOf(computeSecurity(b), "efeito")).toEqual([{ source: "efeito", label: "Aviso do mendigo", value: 3 }]);
    expect(computeSecurity(b).total).toBe(3);
    expect(computeSecurity(b, undefined, { extraBonus: 9 }).total).toBe(10);
    b = advanceRest(b).bank;
    expect(computeSecurity(b).total).toBe(3); // ainda vale no descanso 1 (untilRest inclusivo — D-121)
    b = advanceRest(b).bank; // vence após o descanso 1
    expect(computeSecurity(b).total).toBe(0);
  });

  it("[R-DEF-02] bônus temporário sem prazo, negativo, sem nome ou com valor inválido", () => {
    const neg = addSecurityBonus(bankWith({ material: "ferro" }), { value: -1 });
    expect(neg.events[0].text).toBe("Bônus temporário: Segurança -1.");
    expect(neg.effect.untilRest).toBeNull();
    expect(computeSecurity(neg.bank).total).toBe(1);
    let b = addEffect(bankWith(), { kind: SECURITY_EFFECT_KIND, data: { value: "abc" } });
    b = addEffect(b, { kind: SECURITY_EFFECT_KIND, data: { value: 2 } });
    expect(partOf(computeSecurity(b), "efeito")).toEqual([
      { source: "efeito", label: "Bônus temporário", value: 0 },
      { source: "efeito", label: "Bônus temporário", value: 2 }
    ]);
    expect(code(() => addSecurityBonus(bankWith(), { value: 0 }))).toBe("INVALID_AMOUNT");
    expect(code(() => addSecurityBonus(bankWith(), { value: "3" }))).toBe("INVALID_AMOUNT");
    expect(code(() => addSecurityBonus(bankWith()))).toBe("INVALID_AMOUNT");
  });

  it("[R-DEF-01] obras de defesa em andamento não contam", () => {
    const b = buyDefense(bankWith(), "fechadura-de-ferro").bank;
    expect(partOf(computeSecurity(b), "defesa")).toEqual([]);
  });
});

describe("security — compra e instalação de defesas", () => {
  it("[R-DEF-18] instalar uma defesa é uma obra com o custo e os descansos da tabela", () => {
    const r = buyDefense(bankWith({ founder: 500 }), "fechadura-de-ferro");
    expect(r.item).toMatchObject({ kind: "defense", targetId: "fechadura-de-ferro", readyAtRest: 1, cost: 100,
      data: { name: "Fechadura de ferro", category: "fechadura" } });
    expect(r.bank.funds.founder).toBe(400);
    expect(r.bank.ledger.at(-1)).toMatchObject({ type: "defesa", amount: -100, source: "vault" });
    expect(r.events.map((e) => e.type)).toEqual(["payment", "construction-started"]);
    expect(r.events[0].reason).toBe("Defesa: Fechadura de ferro");
    const glyph = buyDefense(bankWith({ level: 2 }), "glyph-of-warding");
    expect(glyph.item).toMatchObject({ readyAtRest: 3, cost: 1200 });
  });

  it("[R-DEF-18] a defesa fica pronta ao fim dos descansos longos da coluna Montagem", () => {
    let b = buyDefense(bankWith({ level: 3 }), "selo-de-ancoragem").bank;
    b = rests(b, 3).bank;
    expect(b.defenses).toEqual([]);
    const done = rests(b, 1);
    expect(done.bank.defenses).toEqual(["selo-de-ancoragem"]);
    expect(done.events).toContainEqual({ type: "defense-installed", defenseId: "selo-de-ancoragem",
      text: "Defesa instalada: Selo de Ancoragem (Segurança +2)." });
    expect(constructionsOf(done.bank, "defense")).toEqual([]);
  });

  it("[R-DEF-18] pagamento por fora (fichas) ou sem pagar aqui; saldo insuficiente bloqueia", () => {
    const ext = buyDefense(bankWith({ founder: 0 }), "sinos-e-fios", undefined, {
      source: "external", contributors: [{ actorId: "a", amount: 150 }]
    });
    expect(ext.bank.funds.founder).toBe(0);
    expect(ext.bank.ledger.at(-1)).toMatchObject({ amount: -150, source: "external" });
    const none = buyDefense(bankWith({ founder: 0 }), "sinos-e-fios", undefined, null);
    expect(none.events.map((e) => e.type)).toEqual(["construction-started"]);
    expect(none.bank.ledger).toEqual(bankWith({ founder: 0 }).ledger);
    expect(code(() => buyDefense(bankWith({ founder: 10 }), "sinos-e-fios"))).toBe("INSUFFICIENT_FUNDS");
  });

  it("[R-DEF-17] só se instala uma defesa se o banco tiver o nível exigido", () => {
    expect(code(() => buyDefense(bankWith({ level: 1 }), "fechadura-ana"))).toBe("LEVEL_TOO_LOW");
    expect(code(() => buyDefense(bankWith({ level: 2 }), "armadura-animada"))).toBe("LEVEL_TOO_LOW");
    expect(buyDefense(bankWith({ level: 3 }), "armadura-animada").item.targetId).toBe("armadura-animada");
    expect(buyDefense(bankWith({ level: 3 }), "sinos-e-fios").item.targetId).toBe("sinos-e-fios"); // níveis inferiores ok
    const q = defenseQuote(bankWith({ level: 1 }), "selo-de-ancoragem");
    expect(q).toMatchObject({ ok: false, code: "LEVEL_TOO_LOW", replaces: null });
    expect(q.reason).toBe("Selo de Ancoragem exige o banco no nível 3 (atual: 1).");
  });

  it("[R-DEF-17] durante a montagem da fundação, defesas de nível 1 podem ser compradas (D-156, D-19)", () => {
    const b = createBank(ARGS).bank;
    b.funds.founder = 2000;
    expect(buyDefense(b, "fechadura-de-ferro").item.targetId).toBe("fechadura-de-ferro");
    expect(code(() => buyDefense(b, "fechadura-ana"))).toBe("LEVEL_TOO_LOW");
    expect(defenseQuote(b, "fechadura-ana").reason)
      .toBe("Fechadura anã exige o banco no nível 2 (atual: 1 em montagem).");
  });

  it("[R-DEF-01] cada defesa é instalada separadamente, uma vez cada (D-150)", () => {
    let b = buyDefense(bankWith(), "sinos-e-fios").bank;
    expect(code(() => buyDefense(b, "sinos-e-fios"))).toBe("DEFENSE_IN_PROGRESS");
    b = buyDefense(b, "gansos-de-vigia").bank; // outra defesa da mesma categoria, em paralelo
    b = buyDefense(b, "mastins-de-guarda").bank;
    b = rests(b, 1).bank;
    expect(b.defenses).toEqual(["sinos-e-fios", "gansos-de-vigia", "mastins-de-guarda"]);
    expect(code(() => buyDefense(b, "sinos-e-fios"))).toBe("DEFENSE_ALREADY_INSTALLED");
    expect(computeSecurity(b).total).toBe(3);
  });

  it("[R-DEF-01] defesa desconhecida é recusada", () => {
    expect(code(() => buyDefense(bankWith(), "muralha"))).toBe("UNKNOWN_DEFENSE");
    expect(code(() => installedDefenses(bankWith({ defenses: ["muralha"] })))).toBe("UNKNOWN_DEFENSE");
  });

  it("[R-DEF-03] apenas uma fechadura por vez: a nova substitui a antiga ao concluir (D-151)", () => {
    let b = rests(buyDefense(bankWith({ level: 2 }), "fechadura-de-ferro").bank, 1).bank;
    expect(defenseQuote(b, "fechadura-ana")).toMatchObject({ ok: true, replaces: "fechadura-de-ferro" });
    const bought = buyDefense(b, "fechadura-ana");
    expect(bought.events.at(-1)).toEqual({
      type: "defense-replacement-planned", defenseId: "fechadura-ana", replaces: "fechadura-de-ferro",
      text: "Ao concluir, Fechadura anã substitui Fechadura de ferro (apenas uma fechadura por vez)."
    });
    b = bought.bank;
    // enquanto a obra corre, a fechadura antiga continua valendo
    expect(b.defenses).toEqual(["fechadura-de-ferro"]);
    expect(code(() => buyDefense(b, "selo-de-arcane-lock"))).toBe("CATEGORY_IN_PROGRESS");
    const done = rests(b, 2);
    expect(done.bank.defenses).toEqual(["fechadura-ana"]);
    expect(done.events.map((e) => e.type)).toEqual(["defense-removed", "defense-installed"]);
    expect(done.events[0].text).toBe("Fechadura de ferro foi retirada: Fechadura anã toma o lugar (apenas uma fechadura por vez).");
    expect(computeSecurity(done.bank).total).toBe(2);
    expect(installedDefenses(done.bank).filter((d) => d.category === "fechadura")).toHaveLength(1);
  });

  it("[R-DEF-03] a substituição também vale se a fechadura antiga foi instalada durante a obra", () => {
    let b = buyDefense(bankWith({ level: 2 }), "fechadura-ana").bank;
    b.defenses = ["fechadura-de-ferro"];
    const item = constructionsOf(b, "defense")[0];
    const r = completeDefense(b, item);
    expect(r.replaced).toBe("fechadura-de-ferro");
    expect(r.bank.defenses).toEqual(["fechadura-ana"]);
    const plain = completeDefense(bankWith({ level: 2 }), { ...item, targetId: "sinos-e-fios" });
    expect(plain.replaced).toBeNull();
  });

  it("[R-DEF-19] guardiões da tabela não ocupam vagas da equipe e têm o sustento incluído no custo", () => {
    const b = bankWith({ level: 2, guards: [guard("comum")], defenses: ["mastins-de-guarda", "guarda-veterano"] });
    const before = bankWith({ level: 2, guards: [guard("comum")] });
    expect(vacancies(b).guarda).toBe(2); // continuam faltando 2 guardas
    expect(payroll(b)).toBe(payroll(before)); // sem folha
    expect(computeSecurity(b).total).toBe(1 + 2 - 2);
    const views = installedDefenses(b);
    expect(views[0]).toMatchObject({ id: "mastins-de-guarda", notStaffSlot: true, upkeepIncluded: true, count: 2,
      note: "2 mastins" });
    expect(views[1]).toMatchObject({ id: "guarda-veterano", notStaffSlot: true, upkeepIncluded: true, count: 2 });
    const lock = installedDefenses(bankWith({ defenses: ["fechadura-de-ferro"] }))[0];
    expect(lock).toMatchObject({ notStaffSlot: false, upkeepIncluded: false });
  });

  it("[R-DEF-18] completeDefense só aceita obras de defesa e não instala duas vezes", () => {
    expect(code(() => completeDefense(bankWith(), { kind: "vault", targetId: "x" }))).toBe("INVALID_CONSTRUCTION");
    expect(code(() => completeDefense(bankWith(), null))).toBe("INVALID_CONSTRUCTION");
    const b = bankWith({ defenses: ["sinos-e-fios"] });
    expect(code(() => completeDefense(b, { id: "o", kind: "defense", targetId: "sinos-e-fios" })))
      .toBe("DEFENSE_ALREADY_INSTALLED");
  });

  it("[R-DEF-18] cancelar a obra de uma defesa (construction.mjs) libera a compra de novo", () => {
    let b = buyDefense(bankWith(), "sinos-e-fios").bank;
    b = cancelConstruction(b, constructionsOf(b, "defense")[0].id).bank;
    expect(defenseQuote(b, "sinos-e-fios").ok).toBe(true);
  });

  it("[R-DEF-01] removeDefense retira uma defesa instalada, sem reembolso", () => {
    const b = bankWith({ defenses: ["sinos-e-fios", "mastins-de-guarda"] });
    const r = removeDefense(b, "mastins-de-guarda");
    expect(r.bank.defenses).toEqual(["sinos-e-fios"]);
    expect(r.defense.name).toBe("Mastins de guarda");
    expect(r.events).toEqual([{ type: "defense-removed", defenseId: "mastins-de-guarda", text: "Defesa retirada: Mastins de guarda." }]);
    expect(r.bank.funds.founder).toBe(b.funds.founder);
    expect(b.defenses).toEqual(["sinos-e-fios", "mastins-de-guarda"]); // entrada não mutada
    expect(code(() => removeDefense(b, "fechadura-ana"))).toBe("NOT_FOUND");
  });

  it("[R-COM-40] defesa inutilizada retirada (ou trocada por outra fechadura) sai da lista de inutilizadas (D-363)", () => {
    const b = { ...bankWith({ defenses: ["sinos-e-fios", "fechadura-de-ferro"] }), disabledDefenses: ["sinos-e-fios", "fechadura-de-ferro"] };
    expect(removeDefense(b, "sinos-e-fios").bank.disabledDefenses).toEqual(["fechadura-de-ferro"]);
    const swap = completeDefense({ ...b, level: 2 }, { id: "o", kind: "defense", targetId: "fechadura-ana" });
    expect(swap.replaced).toBe("fechadura-de-ferro");
    expect(swap.bank.disabledDefenses).toEqual(["sinos-e-fios"]);
  });
});

describe("security — exibição e etapas do assalto narrado", () => {
  it("[R-DEF-01] installedDefenses traz nota, CDs, dano e etapa de cada defesa", () => {
    const b = bankWith({ level: 2, defenses: ["selo-de-arcane-lock", "sinos-e-fios", "gansos-de-vigia", "glyph-of-warding"] });
    const [lock, bells, geese, glyph] = installedDefenses(b);
    expect(lock).toEqual({
      id: "selo-de-arcane-lock", name: "Selo da Tranca Arcana", category: "fechadura", categoryName: "Fechadura",
      level: 2, cost: 1000, buildRests: 2, security: 3, note: "CD 25 para arrombar", lockDc: 25,
      perceptionDc: null, passivePerception: null, damage: null, saveAbility: null, saveDc: null, count: null,
      notStaffSlot: false, upkeepIncluded: false, narratedStep: "porta-do-cofre"
    });
    expect(bells).toMatchObject({ perceptionDc: 13, narratedStep: "aproximacao" });
    expect(geese).toMatchObject({ passivePerception: 15 });
    expect(glyph).toMatchObject({ damage: "5d8", saveAbility: "dex", saveDc: 15, narratedStep: "interior" });
  });

  it("[R-ASS-14] defensesByStage agrupa: Aproximação (alarmes), Interior (guardiões e proteções), Porta do cofre", () => {
    const b = bankWith({ level: 2, defenses: ["glyph-of-warding", "fechadura-ana", "mastins-de-guarda", "circulo-de-alarm"] });
    const stages = defensesByStage(b);
    expect(stages.map((s) => s.id)).toEqual(["aproximacao", "interior", "porta-do-cofre"]);
    expect(stages[0]).toMatchObject({ order: 1, name: "Aproximação", minutesPerAttempt: null });
    expect(stages[0].defenses.map((d) => d.id)).toEqual(["circulo-de-alarm"]);
    expect(stages[1].defenses.map((d) => d.id)).toEqual(["mastins-de-guarda", "glyph-of-warding"]);
    expect(stages[2]).toMatchObject({ name: "Porta do cofre", minutesPerAttempt: 1 });
    expect(stages[2].defenses.map((d) => [d.id, d.lockDc])).toEqual([["fechadura-ana", 20]]);
    expect(defensesByStage(bankWith()).every((s) => s.defenses.length === 0)).toBe(true);
    // [R-COM-40] defesa inutilizada pela Sabotagem grave não aparece na ficha do assalto narrado (D-363)
    const off = defensesByStage({ ...b, disabledDefenses: ["mastins-de-guarda", "fechadura-ana"] });
    expect(off.map((st) => st.defenses.map((d) => d.id))).toEqual([["circulo-de-alarm"], ["glyph-of-warding"], []]);
  });

  it("[R-DEF-17] defesa personalizada no catálogo: categoria sem limite/desconhecida e sem nota", () => {
    const base = defaultCatalog();
    const catalog = {
      ...base,
      defenses: { ...base.defenses, fosso: { id: "fosso", name: "Fosso", category: "obstaculo", level: 1, cost: 50,
        buildRests: 1, security: 1 } }
    };
    const ctx = { catalog };
    const b = rests(buyDefense(bankWith(), "fosso", ctx).bank, 1, ctx).bank;
    expect(b.defenses).toEqual(["fosso"]);
    expect(installedDefenses(b, ctx)[0]).toMatchObject({ categoryName: "obstaculo", note: "", narratedStep: null });
    expect(computeSecurity(b, ctx).total).toBe(1);
    expect(defensesByStage(b, ctx).flatMap((s) => s.defenses)).toEqual([]);
  });
});
