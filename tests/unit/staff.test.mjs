import { describe, it, expect } from "vitest";
import {
  requiredStaff, activeStaff, vacancies, vacancyEffects, roleBenefit, managerTestBonus, incomeRate,
  depositsUsableAsCapital, payroll, payrollLines, extraordinaryOf, hasExtraordinary, staffReminders,
  managerRecommendation, hireQuote, hireStaff, renameStaff, completeHire, cancelHire, removeStaff, setSuspect,
  extraordinaryEffects, incomeRateInfo, investigatorInfo, investigatorBonus, clientScarers, extraAdvantages,
  extraAdvantageKey, useExtraAdvantage
} from "../../scripts/rules/staff.mjs";
import { blankBank } from "../../scripts/rules/state.mjs";
import { advanceRest } from "../../scripts/rules/clock.mjs";
import { countStaff, completeLevel, cancelConstruction } from "../../scripts/rules/construction.mjs";
import { defaultCatalog, mergeCustom } from "../../scripts/rules/data/index.mjs";

function code(fn) {
  try { fn(); } catch (e) { return e.code; }
  return null;
}

let seq = 0;
/** Funcionário de teste. */
function st(role, tier = "comum", extra = {}) {
  seq++;
  return {
    id: extra.id ?? `${role}-${seq}`,
    role,
    tier: extra.extraordinaryId ? null : tier,
    extraordinaryId: null,
    name: `${role} ${tier}`,
    status: "ativo",
    readyAtRest: null,
    suspect: false,
    count: 1,
    ...extra
  };
}

const xo = (role, extraordinaryId, extra = {}) => st(role, null, { extraordinaryId, name: extraordinaryId, ...extra });

/** Banco aberto no nível dado, com a equipe exigida comum (ou a equipe informada). */
function mkBank({ level = 1, staff, founder = 100000, founderPresent = false, rest = 10 } = {}) {
  const b = blankBank();
  Object.assign(b, { id: "b", name: "Banco", founderActorId: "a", authorized: true, level, founderPresent });
  b.clock = { rest, openedAtRest: level > 0 ? 0 : null };
  b.vault = { ...b.vault, size: "camara" };
  b.funds = { founder, items: [] };
  if (staff) {
    b.staff = staff;
  } else {
    const req = defaultCatalog().levels[level]?.requiredStaff ?? {};
    for (const [role, n] of Object.entries(req)) for (let i = 0; i < n; i++) b.staff.push(st(role, "comum", { id: `${role}-${i + 1}` }));
  }
  return b;
}

/** Avança n descansos aplicando contratações concluídas. */
function rests(bank, n) {
  let b = bank;
  for (let i = 0; i < n; i++) {
    const r = advanceRest(b);
    b = r.bank;
    for (const item of r.completed) if (item.kind === "hire") b = completeHire(b, item).bank;
  }
  return b;
}

describe("staff — exigência e vagas", () => {
  it("[R-EQP-01] [R-EQP-02] [R-EQP-03] equipe exigida pelo nível; nível 0 não exige ninguém", () => {
    // v1.1: o investigador entra na tabela como opcional (0 em todos os níveis)
    expect(requiredStaff(mkBank({ level: 0 }))).toEqual({ gerente: 0, escriba: 0, avaliador: 0, tesoureiro: 0, guarda: 0, investigador: 0 });
    expect(requiredStaff(mkBank({ level: 1 }))).toEqual({ gerente: 1, escriba: 1, avaliador: 0, tesoureiro: 0, guarda: 1, investigador: 0 });
    expect(requiredStaff(mkBank({ level: 3 }))).toEqual({ gerente: 1, escriba: 3, avaliador: 1, tesoureiro: 1, guarda: 6, investigador: 0 });
  });

  it("[R-VAG-01] equipe completa não tem vagas; morrer/ser preso/ir embora abre vaga", () => {
    const bank = mkBank({ level: 2 });
    expect(vacancies(bank)).toEqual({ gerente: 0, escriba: 0, avaliador: 0, tesoureiro: 0, guarda: 0, investigador: 0 });
    expect(vacancyEffects(bank).total).toBe(0);
    let r = removeStaff(bank, "guarda-1", "morte");
    expect(r.opensVacancy).toBe(1);
    expect(r.events.at(-1)).toMatchObject({ type: "staff-removed", reason: "morte", count: 1, opensVacancy: 1 });
    expect(r.events.at(-1).text).toContain("Vaga de guarda aberta");
    r = removeStaff(r.bank, "gerente-1", "prisao");
    r = removeStaff(r.bank, "escriba-1", "saida");
    expect(vacancies(r.bank)).toEqual({ gerente: 1, escriba: 1, avaliador: 0, tesoureiro: 0, guarda: 1, investigador: 0 });
    expect(activeStaff(r.bank)).toHaveLength(3);
    expect(bank.staff).toHaveLength(6); // não muta
  });

  it("[R-VAG-01] motivo inválido, funcionário inexistente e quantidade inválida", () => {
    const bank = mkBank();
    expect(code(() => removeStaff(bank, "guarda-1", "ferias"))).toBe("INVALID_REASON");
    expect(code(() => removeStaff(bank, "x", "morte"))).toBe("NOT_FOUND");
    expect(code(() => removeStaff(bank, "guarda-1", "morte", { count: 2 }))).toBe("INVALID_COUNT");
    expect(code(() => removeStaff(bank, "guarda-1", "morte", { count: 0 }))).toBe("INVALID_COUNT");
  });

  it("[R-EQP-16] extras são permitidos e, ao sair, não abrem vaga (D-115)", () => {
    const bank = mkBank({ staff: [...mkBank().staff, st("guarda", "mestre", { id: "extra" }), st("tesoureiro", "comum", { id: "tes" })] });
    expect(vacancies(bank).guarda).toBe(0);
    const r = removeStaff(bank, "extra", "saida");
    expect(r.opensVacancy).toBe(0);
    expect(r.events.at(-1).text).not.toContain("Vaga");
    expect(removeStaff(bank, "tes", "saida").opensVacancy).toBe(0);
  });

  it("[R-VAG-03] [R-VAG-04] [R-VAG-05] [R-VAG-06] [R-VAG-07] [R-VAG-08] consequências estruturadas das vagas", () => {
    const bank = mkBank({ level: 3, staff: [st("escriba"), st("guarda"), st("guarda")] });
    const v = vacancyEffects(bank);
    expect(v.vacancies).toEqual({ gerente: 1, escriba: 2, avaliador: 1, tesoureiro: 1, guarda: 4, investigador: 0 });
    expect(v.total).toBe(9);
    expect(v).toMatchObject({
      managerVacant: true, founderCovers: false, noBusinessTests: true, businessTestDisadvantage: true,
      calotSeverityShift: 1, fraudSeverityShift: 1, depositsNoIncome: true, depositsNotCapital: true,
      securityPenalty: -4
    });
    expect(v.list.map((l) => [l.role, l.count])).toEqual([
      ["gerente", 1], ["escriba", 2], ["avaliador", 1], ["tesoureiro", 1], ["guarda", 4]
    ]);
    expect(v.list[0].text).toContain("fundador");
    // fundador presente faz os testes apesar da vaga de gerente
    const present = vacancyEffects({ ...bank, founderPresent: true });
    expect(present).toMatchObject({ managerVacant: true, founderCovers: true, noBusinessTests: false });
    // sem vagas: nada
    expect(vacancyEffects(mkBank({ level: 3 }))).toMatchObject({
      total: 0, managerVacant: false, noBusinessTests: false, businessTestDisadvantage: false,
      calotSeverityShift: 0, fraudSeverityShift: 0, depositsNoIncome: false, securityPenalty: 0, list: []
    });
  });

  it("[R-VAG-07] vaga de tesoureiro exigido: renda 0 e depósitos não servem de capital", () => {
    const full = mkBank({ level: 3 });
    expect(depositsUsableAsCapital(full)).toBe(true);
    const r = removeStaff(full, "tesoureiro-1", "morte");
    expect(incomeRate(r.bank)).toBe(0);
    expect(depositsUsableAsCapital(r.bank)).toBe(false);
  });
});

describe("nome dos funcionários comuns", () => {
  it("permite nomear quem já estava na equipe e conserva a identidade do funcionário", () => {
    const bank = mkBank();
    const member = bank.staff[0];
    const out = renameStaff(bank, member.id, "  Amália  ");
    expect(out.bank.staff[0]).toEqual({ ...member, name: "Amália" });
    expect(bank.staff[0].name).toBe(member.name);
  });

  it("atualiza o nome em uma contratação ainda em andamento", () => {
    const bank = mkBank();
    const hired = hireStaff(bank, { role: "escriba", tier: "comum", name: "Joana" });
    const renamed = renameStaff(hired.bank, hired.staff.id, "Joana da Ponte").bank;
    expect(renamed.construction.find((work) => work.id === hired.item.id).data.name).toBe("Joana da Ponte");
    expect(rests(renamed, 1).staff.find((member) => member.id === hired.staff.id)).toMatchObject({
      name: "Joana da Ponte", status: "ativo"
    });
  });

  it("recusa nome vazio, funcionário inexistente e extraordinário", () => {
    const extra = xo("gerente", "vampiro-banqueiro");
    const bank = mkBank({ staff: [st("guarda"), extra] });
    expect(code(() => renameStaff(bank, bank.staff[0].id, "   "))).toBe("INVALID_NAME");
    expect(code(() => renameStaff(bank, "inexistente", "Joana"))).toBe("NOT_FOUND");
    expect(code(() => renameStaff(bank, extra.id, "Joana"))).toBe("NORMAL_STAFF_ONLY");
  });
});

describe("staff — benefícios das funções", () => {
  it("[R-EQP-15] vale o benefício da categoria mais baixa entre os funcionários da função", () => {
    const bank = mkBank({
      level: 3,
      staff: [
        st("gerente", "mestre"), st("gerente", "experiente"),
        st("escriba", "mestre"), st("escriba", "experiente"), st("escriba", "mestre"),
        st("avaliador", "mestre"),
        st("tesoureiro", "mestre"), st("tesoureiro", "experiente")
      ]
    });
    expect(managerTestBonus(bank)).toBe(6);
    expect(roleBenefit(bank, "gerente")).toMatchObject({ staffed: true, normals: 2, lowestTier: "experiente", managerBonus: 6 });
    expect(roleBenefit(bank, "escriba").fiscalLossReduction).toBe(0.25);
    expect(roleBenefit(bank, "avaliador")).toMatchObject({ calotLossReduction: 0.5, fraudLossReduction: 0.5 });
    expect(roleBenefit(bank, "tesoureiro").incomeRate).toBe(0.06);
    expect(incomeRate(bank)).toBe(0.06);
    expect(roleBenefit(bank, "escriba").managerBonus).toBeNull();
  });

  it("[R-FUN-11] guardas: Segurança da categoria mais baixa entre os normais, sem somar (D-23)", () => {
    const bank = mkBank({ staff: [st("guarda", "mestre"), st("guarda", "mestre"), st("guarda", "experiente")] });
    expect(roleBenefit(bank, "guarda").guardSecurity).toBe(1);
    expect(roleBenefit(mkBank({ staff: [st("guarda", "mestre")] }), "guarda").guardSecurity).toBe(2);
    expect(roleBenefit(mkBank({ staff: [] }), "guarda")).toMatchObject({ staffed: false, guardSecurity: 0, extraordinary: [] });
  });

  it("[R-VAG-04] sem gerente ativo não há bônus de gerente (null); só quem está procurando não conta", () => {
    const bank = mkBank({ staff: [st("gerente", "experiente", { status: "procurando", readyAtRest: 12 })] });
    expect(managerTestBonus(bank)).toBeNull();
    expect(vacancies(bank).gerente).toBe(1);
  });

  it("[R-EXT-01] extraordinário ocupa uma vaga e substitui o benefício da função", () => {
    const bank = mkBank({ staff: [xo("gerente", "diabo-contratual"), st("escriba"), st("guarda")] });
    expect(vacancies(bank).gerente).toBe(0);
    expect(managerTestBonus(bank)).toBe(9); // v1.1: Diabo +9
    const b = roleBenefit(bank, "gerente");
    expect(b).toMatchObject({ normals: 0, lowestTier: null, managerBonus: 9 });
    expect(b.extraordinary).toEqual([
      expect.objectContaining({ id: "diabo-contratual", role: "gerente", count: 1, custom: false, effects: expect.objectContaining({ favorOnGrave: true }) })
    ]);
    // escriba extraordinário sem chave de redução e sem normais: 0 (v1.1: o Modron agora reduz o Fiscal)
    const fantasma = mkBank({ staff: [xo("escriba", "fantasma-do-antigo-notario")] });
    expect(roleBenefit(fantasma, "escriba").fiscalLossReduction).toBe(0);
  });

  it("[R-EXT-03] extraordinário sempre aplica a vantagem; categoria mais baixa só entre os normais (D-24)", () => {
    // Diabo (+9, v1.1) + gerente Comum extra → 9
    let bank = mkBank({ staff: [xo("gerente", "diabo-contratual"), st("gerente", "comum")] });
    expect(managerTestBonus(bank)).toBe(9);
    // 3 escribas: Diabrete + 2 Comuns → metade (do Diabrete)
    bank = mkBank({ level: 3, staff: [xo("escriba", "diabrete-arquivista"), st("escriba"), st("escriba")] });
    expect(roleBenefit(bank, "escriba").fiscalLossReduction).toBe(0.5);
    // Fantasma não define redução do Fiscal → vale a categoria mais baixa dos normais
    bank = mkBank({ level: 3, staff: [xo("escriba", "fantasma-do-antigo-notario"), st("escriba", "experiente"), st("escriba", "mestre")] });
    expect(roleBenefit(bank, "escriba").fiscalLossReduction).toBe(0.25);
    // Dragonete: Calote à metade (vantagem) e Fraude pela categoria mais baixa dos normais
    bank = mkBank({ level: 2, staff: [xo("avaliador", "dragonete-avaliador"), st("avaliador", "experiente")] });
    expect(roleBenefit(bank, "avaliador")).toMatchObject({ calotLossReduction: 0.5, fraudLossReduction: 0.25 });
    // extraordinário nunca piora (D-138): Diabrete (metade) + escriba Mestre (metade) → metade;
    // Bruxa (sem redução de perda) + avaliador Mestre → metade dos normais
    bank = mkBank({ level: 2, staff: [xo("avaliador", "bruxa"), st("avaliador", "mestre")] });
    expect(roleBenefit(bank, "avaliador")).toMatchObject({ calotLossReduction: 0.5, fraudLossReduction: 0.5 });
    // vários extraordinários na mesma função: o melhor valor da chave
    bank = mkBank({ staff: [xo("gerente", "diabo-contratual"), xo("gerente", "esfinge-aposentada")] });
    expect(roleBenefit(bank, "gerente").extraordinary).toHaveLength(2);
    expect(managerTestBonus(bank)).toBe(9);
  });

  it("[R-FUN-07] taxa de renda: 5% sem tesoureiro nos níveis 1–2; taxa do tesoureiro quando há um", () => {
    expect(incomeRate(mkBank({ level: 1 }))).toBe(0.05);
    expect(incomeRate(mkBank({ level: 2, staff: [st("tesoureiro", "mestre")] }))).toBe(0.07);
    expect(incomeRate(mkBank({ level: 3 }))).toBe(0.05);
  });

  it("[R-EXT-15] [R-EXT-32] [R-EXT-35] [R-EXT-10] tesoureiros extraordinários e Vampiro (D-27, D-111, D-116)", () => {
    const lvl3 = (staff) => mkBank({ level: 3, staff });
    // v1.1: Modron tesoureiro 7%; Dao +3% (5% + 3% = 8%); Vampiro +2%. O teto de 8% é da G03.
    expect(incomeRate(lvl3([xo("tesoureiro", "modron-contador")]))).toBe(0.07);
    expect(incomeRate(lvl3([xo("tesoureiro", "dao-contador-de-gemas")]))).toBe(0.08);
    expect(incomeRate(lvl3([xo("tesoureiro", "naga-guardia")]))).toBe(0.06);
    expect(incomeRate(lvl3([xo("tesoureiro", "mimico-domesticado")]))).toBe(0.05);
    // D-138: máximo entre a categoria mais baixa dos normais e os extraordinários
    expect(roleBenefit(lvl3([xo("tesoureiro", "dao-contador-de-gemas"), st("tesoureiro", "mestre")]), "tesoureiro").incomeRate).toBe(0.08);
    expect(incomeRate(lvl3([xo("tesoureiro", "mimico-domesticado"), st("tesoureiro", "mestre")]))).toBe(0.07);
    expect(incomeRate(lvl3([xo("tesoureiro", "naga-guardia"), st("tesoureiro", "mestre")]))).toBe(0.07);
    expect(incomeRate(lvl3([xo("tesoureiro", "naga-guardia"), st("tesoureiro", "comum")]))).toBe(0.06);
    // Vampiro: +2% soma à taxa do tesoureiro (exemplos sem passar de 8%; o teto é da G03)
    expect(incomeRate(lvl3([xo("gerente", "vampiro-banqueiro"), xo("tesoureiro", "naga-guardia")]))).toBe(0.08);
    expect(incomeRate(lvl3([xo("gerente", "vampiro-banqueiro"), st("tesoureiro", "experiente")]))).toBe(0.08);
    // nível 1 sem tesoureiro: 5% + 2%
    expect(incomeRate(mkBank({ level: 1, staff: [xo("gerente", "vampiro-banqueiro")] }))).toBe(0.07);
    // vaga de tesoureiro exigido: nada rende, nem com Vampiro
    expect(incomeRate(lvl3([xo("gerente", "vampiro-banqueiro")]))).toBe(0);
  });

  it("[R-EXT-10] o +2% do Vampiro só soma quando a taxa é maior que 0 (D-132)", () => {
    const catalog = mergeCustom(defaultCatalog(), {
      extraordinary: [{ id: "avarento", name: "Avarento", roles: ["tesoureiro"], effects: { incomeRate: 0 } }]
    });
    const bank = mkBank({ level: 3, staff: [xo("gerente", "vampiro-banqueiro"), xo("tesoureiro", "avarento")] });
    expect(roleBenefit(bank, "tesoureiro", { catalog }).incomeRate).toBe(0);
    expect(incomeRate(bank, { catalog })).toBe(0);
  });

  it("[R-EXT-42] Segurança dos extraordinários fica de fora de guardSecurity (somada pela Segurança, F05)", () => {
    const bank = mkBank({ level: 2, staff: [xo("guarda", "esqueletos-vigias", { count: 2 }), st("guarda", "experiente")] });
    const b = roleBenefit(bank, "guarda");
    expect(b.guardSecurity).toBe(1);
    expect(b.extraordinary).toEqual([expect.objectContaining({ id: "esqueletos-vigias", count: 2 })]);
    expect(vacancies(bank).guarda).toBe(0);
  });

  it("[R-EQP-15] função desconhecida", () => {
    expect(code(() => roleBenefit(mkBank(), "cozinheiro"))).toBe("UNKNOWN_ROLE");
  });
});

describe("staff — folha", () => {
  it("[R-EQP-09] a folha soma os salários dos funcionários ativos (quem procura não recebe)", () => {
    const bank = mkBank({
      level: 2,
      staff: [
        st("gerente", "experiente"), st("escriba"), st("avaliador", "mestre"),
        st("guarda"), st("guarda"), st("guarda", "mestre"),
        st("tesoureiro", "mestre", { status: "procurando", readyAtRest: 15 })
      ]
    });
    expect(payroll(bank)).toBe(50 + 5 + 60 + 5 + 5 + 25);
    expect(payrollLines(bank)).toHaveLength(6);
    expect(payroll(mkBank({ staff: [] }))).toBe(0);
  });

  it("[R-EXT-52] folha dos extraordinários: tabela × quantidade; \"sem folha\" = 0", () => {
    const bank = mkBank({
      level: 3,
      staff: [
        xo("gerente", "esfinge-aposentada"), xo("escriba", "fantasma-do-antigo-notario"),
        xo("guarda", "esqueletos-vigias", { count: 3 }), xo("guarda", "ogro-porteiro"), st("guarda", "experiente", { count: 2 })
      ]
    });
    expect(payroll(bank)).toBe(150 + 0 + 0 + 100 + 20);
    expect(payrollLines(bank)[2]).toMatchObject({ amount: 0 });
  });

  it("[R-EXT-51] a folha do Mímico (\"20 po em carne\") conta 20 po (D-114)", () => {
    expect(payroll(mkBank({ level: 3, staff: [xo("tesoureiro", "mimico-domesticado")] }))).toBe(20);
  });

  it("[R-EXT-52] extraordinário fora do catálogo dá erro claro", () => {
    expect(code(() => payroll(mkBank({ staff: [xo("gerente", "lich")] })))).toBe("UNKNOWN_EXTRAORDINARY");
  });
});

describe("staff — contratação", () => {
  it("[R-EQP-10] [R-EQP-11] Experiente custa 10× o salário e leva 2 descansos de procura", () => {
    const bank = mkBank({ founder: 1000 });
    const r = hireStaff(bank, { role: "escriba", tier: "experiente" });
    expect(r.bank.funds.founder).toBe(1000 - 150);
    expect(r.staff).toMatchObject({ id: "escriba", role: "escriba", tier: "experiente", status: "procurando", readyAtRest: 12, name: "Escriba experiente" });
    expect(r.item).toMatchObject({ kind: "hire", targetId: "escriba", readyAtRest: 12, cost: 150 });
    expect(r.events.map((e) => e.type)).toEqual(["payment", "construction-started", "staff-searching"]);
    expect(roleBenefit(r.bank, "escriba").lowestTier).toBe("comum");
    let b = rests(r.bank, 1);
    expect(b.staff.find((s) => s.id === "escriba").status).toBe("procurando");
    b = rests(b, 1);
    expect(b.staff.find((s) => s.id === "escriba")).toMatchObject({ status: "ativo", readyAtRest: null });
    expect(b.construction).toHaveLength(0);
  });

  it("[R-EQP-11] Mestre leva 5 descansos e custa 10× o salário", () => {
    const r = hireStaff(mkBank({ level: 3 }), { role: "tesoureiro", tier: "mestre", name: "Dona Ilsa" });
    expect(r.item.cost).toBe(1200);
    expect(r.staff).toMatchObject({ readyAtRest: 15, name: "Dona Ilsa" });
    expect(hireQuote({ role: "guarda", tier: "mestre" })).toMatchObject({ cost: 250, rests: 5, narrative: false });
  });

  it("[R-VAG-02] repor um Comum leva 1 descanso e custa 10× o salário", () => {
    const vacated = removeStaff(mkBank(), "gerente-1", "morte").bank;
    const r = hireStaff(vacated, { role: "gerente", tier: "comum" });
    expect(r.item).toMatchObject({ cost: 150, readyAtRest: 11 });
    expect(vacancies(r.bank).gerente).toBe(1); // quem está chegando não ocupa
    const b = rests(r.bank, 1);
    expect(vacancies(b).gerente).toBe(0);
    expect(managerTestBonus(b)).toBe(4);
  });

  it("[R-EQP-10] payOpts: null não paga; external registra por fora; saldo insuficiente bloqueia", () => {
    const bank = mkBank({ founder: 10 });
    expect(hireStaff(bank, { role: "guarda", tier: "mestre" }, undefined, null).bank.funds.founder).toBe(10);
    const ext = hireStaff(bank, { role: "guarda", tier: "mestre" }, undefined, { source: "external" });
    expect(ext.bank.funds.founder).toBe(10);
    expect(ext.bank.ledger.at(-1)).toMatchObject({ amount: -250, source: "external", type: "contratacao" });
    expect(code(() => hireStaff(bank, { role: "guarda", tier: "mestre" }))).toBe("INSUFFICIENT_FUNDS");
  });

  it("[R-EQP-10] função e categoria inválidas", () => {
    expect(code(() => hireStaff(mkBank(), { role: "bardo", tier: "comum" }))).toBe("UNKNOWN_ROLE");
    expect(code(() => hireStaff(mkBank(), { role: "guarda", tier: "lendario" }))).toBe("UNKNOWN_TIER");
    expect(code(() => hireQuote(undefined))).toBe("UNKNOWN_ROLE");
  });

  it("[R-EQP-14] gerente Mestre só aceita banco de nível 2 ou superior", () => {
    expect(code(() => hireStaff(mkBank({ level: 1 }), { role: "gerente", tier: "mestre" }))).toBe("LEVEL_TOO_LOW");
    const r = hireStaff(mkBank({ level: 2 }), { role: "gerente", tier: "mestre" });
    expect(r.staff.readyAtRest).toBe(15);
    expect(hireStaff(mkBank({ level: 1 }), { role: "escriba", tier: "mestre" }).staff.tier).toBe("mestre");
  });

  it("[R-EQP-13] recomenda gerente Experiente no nível 2 e Mestre no nível 3 (só aviso)", () => {
    let r = hireStaff(mkBank({ level: 3 }), { role: "gerente", tier: "experiente" });
    expect(r.events.at(-1)).toMatchObject({ type: "staff-warning" });
    expect(r.events.at(-1).text).toContain("Mestre");
    r = hireStaff(mkBank({ level: 2 }), { role: "gerente", tier: "experiente" });
    expect(r.events.some((e) => e.type === "staff-warning")).toBe(false);
    r = hireStaff(mkBank({ level: 1 }), { role: "gerente", tier: "comum" });
    expect(r.events.some((e) => e.type === "staff-warning")).toBe(false);

    expect(managerRecommendation(mkBank({ level: 1 }))).toMatchObject({ recommended: null, current: "comum", ok: true });
    const lvl2 = managerRecommendation(mkBank({ level: 2 }));
    expect(lvl2).toMatchObject({ recommended: "experiente", current: "comum", ok: false });
    expect(lvl2.text).toContain("+6");
    expect(managerRecommendation(mkBank({ level: 3, staff: [xo("gerente", "diabo-contratual")] })))
      .toMatchObject({ recommended: "mestre", current: "extraordinario", ok: true, text: "" });
    expect(managerRecommendation(mkBank({ level: 2, staff: [] }))).toMatchObject({ current: null, ok: false });
  });

  it("[R-EQP-16] pode contratar além do exigido", () => {
    const r = hireStaff(mkBank(), { role: "guarda", tier: "comum" });
    const b = rests(r.bank, 1);
    expect(activeStaff(b, "guarda")).toHaveLength(2);
    expect(b.staff.find((s) => s.id === "guarda")).toBeDefined();
    expect(vacancies(b).guarda).toBe(0);
  });

  it("[R-EQP-17] promoção: o Comum segue trabalhando até o novo chegar, então sai (D-26, D-137)", () => {
    const bank = mkBank({ level: 2 });
    const r = hireStaff(bank, { role: "gerente", tier: "experiente", replacesId: "gerente-1" });
    expect(r.events.at(-1).text).toContain("segue trabalhando");
    expect(r.events.at(-1).replaced).toBe("gerente-1");
    // o promovido ainda não está na equipe: a vaga não conta duas vezes (countStaff / D-124)
    expect(r.bank.staff.map((s) => s.id)).not.toContain("gerente");
    expect(countStaff(r.bank, "gerente")).toBe(1);
    expect(r.item.data.member).toMatchObject({ id: "gerente", status: "procurando" });
    expect(managerTestBonus(r.bank)).toBe(4);
    expect(payroll(r.bank)).toBe(payroll(bank));
    // não pode haver duas promoções para o mesmo funcionário
    expect(code(() => hireStaff(r.bank, { role: "gerente", tier: "mestre", replacesId: "gerente-1" }))).toBe("ALREADY_REPLACING");
    // novo id não colide com a promoção pendente
    expect(hireStaff(r.bank, { role: "gerente", tier: "comum" }).staff.id).toBe("gerente-2");
    const b = rests(r.bank, 2);
    expect(activeStaff(b, "gerente").map((s) => s.id)).toEqual(["gerente"]);
    expect(managerTestBonus(b)).toBe(6);
    expect(vacancies(b).gerente).toBe(0);
  });

  it("[R-EQP-17] promoção: completeHire emite chegada e saída do substituído", () => {
    const r = hireStaff(mkBank({ level: 2 }), { role: "escriba", tier: "mestre", replacesId: "escriba-1" });
    const done = completeHire(r.bank, r.item);
    expect(done.events.map((e) => e.type)).toEqual(["staff-arrived", "staff-replaced"]);
    expect(done.bank.construction).toHaveLength(0);
    expect(activeStaff(done.bank, "escriba").map((s) => s.tier)).toEqual(["mestre"]);
  });

  it("[R-EQP-17] se o substituído sai antes, a promoção vira contratação comum em andamento", () => {
    const r = hireStaff(mkBank({ level: 2 }), { role: "gerente", tier: "experiente", replacesId: "gerente-1" });
    const gone = removeStaff(r.bank, "gerente-1", "morte");
    expect(gone.opensVacancy).toBe(1);
    expect(gone.bank.staff.find((s) => s.id === "gerente")).toMatchObject({ status: "procurando" });
    expect(gone.bank.construction[0].data).toMatchObject({ replacesId: null, member: null });
    expect(countStaff(gone.bank, "gerente")).toBe(1);
    const b = rests(gone.bank, 2);
    expect(managerTestBonus(b)).toBe(6);
    expect(vacancies(b).gerente).toBe(0);
  });

  it("[R-EQP-17] cancelHire de promoção pendente: só a obra sai, o Comum continua", () => {
    const r = hireStaff(mkBank({ level: 2, founder: 1000 }), { role: "gerente", tier: "experiente", replacesId: "gerente-1" });
    const c = cancelHire(r.bank, r.item.id);
    expect(activeStaff(c.bank, "gerente").map((s) => s.id)).toEqual(["gerente-1"]);
    expect(c.bank.construction).toHaveLength(0);
    expect(c.bank.funds.founder).toBe(500);
    expect(c.events.map((e) => e.type)).toEqual(["construction-cancelled"]);
    expect(c.item.id).toBe(r.item.id);
    // a obra genérica também funciona (nada em bank.staff para limpar)
    expect(activeStaff(cancelConstruction(r.bank, r.item.id).bank, "gerente")).toHaveLength(1);
  });

  it("[R-VAG-02] cancelHire de contratação normal tira a obra e o funcionário procurando, sem reembolso (D-123)", () => {
    const r = hireStaff(mkBank({ founder: 1000 }), { role: "guarda", tier: "mestre" });
    const c = cancelHire(r.bank, r.item.id);
    expect(c.bank.construction).toHaveLength(0);
    expect(c.bank.staff.map((s) => s.id)).not.toContain("guarda");
    expect(c.bank.funds.founder).toBe(750);
    expect(c.events.map((e) => e.type)).toEqual(["construction-cancelled", "staff-hire-cancelled"]);
    // obra antiga sem data: usa targetId; funcionário já ausente: só a obra sai
    const legacy = mkBank();
    legacy.construction.push({ id: "hire-x", kind: "hire", targetId: "x", readyAtRest: 12, cost: 0 });
    expect(cancelHire(legacy, "hire-x").events).toHaveLength(1);
    expect(code(() => cancelHire(mkBank(), "nada"))).toBe("NOT_FOUND");
    const lvl = mkBank();
    lvl.construction.push({ id: "level-2", kind: "level", targetId: 2, readyAtRest: 12, cost: 0, data: {} });
    expect(code(() => cancelHire(lvl, "level-2"))).toBe("NOT_FOUND");
  });

  it("[R-EQP-17] substituído precisa ser ativo da mesma função", () => {
    const bank = mkBank();
    expect(code(() => hireStaff(bank, { role: "gerente", tier: "experiente", replacesId: "guarda-1" }))).toBe("NOT_FOUND");
    expect(code(() => hireStaff(bank, { role: "gerente", tier: "experiente", replacesId: "nada" }))).toBe("NOT_FOUND");
    const searching = hireStaff(bank, { role: "gerente", tier: "experiente" }).bank;
    expect(code(() => hireStaff(searching, { role: "gerente", tier: "experiente", replacesId: "gerente" }))).toBe("NOT_FOUND");
  });

  it("[R-VAG-01] demitir quem ainda está procurando cancela a contratação sem reembolso", () => {
    const r = hireStaff(mkBank({ founder: 1000 }), { role: "guarda", tier: "mestre" });
    const gone = removeStaff(r.bank, "guarda", "saida");
    expect(gone.bank.construction).toHaveLength(0);
    expect(gone.bank.funds.founder).toBe(750);
    expect(gone.events.map((e) => e.type)).toEqual(["construction-cancelled", "staff-removed"]);
    expect(gone.opensVacancy).toBe(0);
    // obra de contratação antiga, sem data.staffId (usa targetId) e funcionário sem `count`
    const legacy = mkBank({ staff: [{ id: "g", role: "guarda", tier: "comum", status: "procurando" }] });
    legacy.construction.push({ id: "hire-g", kind: "hire", targetId: "g", readyAtRest: 12, cost: 50, data: {} });
    const out = removeStaff(legacy, "g", "saida");
    expect(out.bank.construction).toHaveLength(0);
    expect(out.events.at(-1).count).toBe(1);
  });

  it("[R-EQP-11] completeHire valida a obra e o funcionário", () => {
    const bank = mkBank();
    expect(code(() => completeHire(bank, { kind: "level" }))).toBe("INVALID_CONSTRUCTION");
    expect(code(() => completeHire(bank, undefined))).toBe("INVALID_CONSTRUCTION");
    expect(code(() => completeHire(bank, { id: "x", kind: "hire", targetId: "fantasma" }))).toBe("NOT_FOUND");
    const searching = mkBank({ staff: [st("guarda", "mestre", { id: "g", status: "procurando", readyAtRest: 3 })] });
    const done = completeHire(searching, { id: "hire-g", kind: "hire", targetId: "g" });
    expect(done.bank.staff[0].status).toBe("ativo");
    expect(done.events).toHaveLength(1);
  });

  it("[R-EQP-18] contratações e conclusão de nível convivem (equipe do nível não duplica a promoção)", () => {
    // nível 1 → 2 com gerente Comum em promoção: o nível não contrata outro gerente
    const r = hireStaff(mkBank({ level: 1 }), { role: "escriba", tier: "experiente", replacesId: "escriba-1" });
    const lvl = completeLevel(r.bank, { id: "level-2", kind: "level", targetId: 2 });
    expect(lvl.bank.staff.filter((s) => s.role === "escriba")).toHaveLength(1);
  });

  it("[R-EQP-17] equipe do nível criada durante a promoção não colide com o id do promovido (D-137)", () => {
    // nível 2 → 3 com escriba-1 em promoção (id reservado "escriba" só na obra): o nível cria
    // "escriba" e "escriba-2"; o promovido não pode ser confundido com eles.
    const r = hireStaff(mkBank({ level: 2 }), { role: "escriba", tier: "mestre", replacesId: "escriba-1" });
    expect(r.item.data.member.id).toBe("escriba");
    const lvl = completeLevel(r.bank, { id: "level-3", kind: "level", targetId: 3 });
    expect(lvl.bank.staff.filter((s) => s.role === "escriba").map((s) => s.id)).toEqual(["escriba-1", "escriba", "escriba-2"]);
    // demitir o Comum "escriba" do nível não cancela a promoção de escriba-1
    expect(removeStaff(lvl.bank, "escriba", "saida").bank.construction).toHaveLength(1);
    const done = completeHire(lvl.bank, r.item);
    const escribas = activeStaff(done.bank, "escriba");
    expect(escribas.map((s) => s.tier).sort()).toEqual(["comum", "comum", "mestre"]);
    expect(new Set(escribas.map((s) => s.id)).size).toBe(3);
    expect(done.events.at(-1)).toMatchObject({ type: "staff-replaced", by: escribas.find((s) => s.tier === "mestre").id });
    expect(vacancies(done.bank).escriba).toBe(0);
    // se escriba-1 sai antes, a promoção vira contratação "procurando" com id próprio e chega normalmente
    const gone = removeStaff(lvl.bank, "escriba-1", "morte");
    const ids = gone.bank.staff.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    const b = rests(gone.bank, 5);
    expect(activeStaff(b, "escriba").map((s) => s.tier).sort()).toEqual(["comum", "comum", "mestre"]);
  });
});

describe("staff — extraordinários", () => {
  it("[R-EXT-02] [R-EXT-52] extraordinário chega na hora pagando o valor da tabela (D-130)", () => {
    const r = hireStaff(mkBank({ founder: 5000 }), { extraordinaryId: "vampiro-banqueiro" });
    expect(r.item).toBeNull();
    expect(r.bank.funds.founder).toBe(3000);
    expect(r.staff).toMatchObject({ id: "vampiro-banqueiro", role: "gerente", tier: null, status: "ativo", name: "Vampiro banqueiro" });
    expect(r.events.map((e) => e.type)).toEqual(["payment", "staff-hired"]);
    expect(hasExtraordinary(r.bank, "vampiro-banqueiro")).toBe(true);
    expect(hasExtraordinary(r.bank, "bruxa")).toBe(false);
    expect(extraordinaryOf(r.bank)).toEqual([expect.objectContaining({ staffId: "vampiro-banqueiro", role: "gerente" })]);
  });

  it("[R-EXT-02] condição narrativa: custo 0 e nota para o Mestre", () => {
    const r = hireStaff(mkBank({ founder: 0 }), { extraordinaryId: "diabo-contratual", name: "Mefisto" });
    expect(r.bank.ledger).toHaveLength(0);
    expect(r.events).toHaveLength(1);
    expect(r.events[0]).toMatchObject({ narrative: true });
    expect(r.events[0].text).toContain("Um contrato assinado");
    expect(r.staff.name).toBe("Mefisto");
    expect(hireQuote({ extraordinaryId: "esfinge-aposentada" })).toMatchObject({ cost: 0, rests: 0, narrative: true });
  });

  it("[R-EXT-02] payOpts null: extraordinário sem pagamento", () => {
    const r = hireStaff(mkBank({ founder: 0 }), { extraordinaryId: "bruxa" }, undefined, null);
    expect(r.bank.funds.founder).toBe(0);
    expect(r.staff.role).toBe("avaliador");
  });

  it("[R-EXT-01] extraordinário pode substituir um funcionário na hora", () => {
    const r = hireStaff(mkBank(), { extraordinaryId: "diabo-contratual", replacesId: "gerente-1" });
    expect(activeStaff(r.bank, "gerente").map((s) => s.id)).toEqual(["diabo-contratual"]);
    expect(r.events.at(-1).replaced).toBe("gerente-1");
    expect(r.events.at(-1).text).toContain("deixa a vaga");
  });

  it("[R-EXT-12] Modron só como escriba ou tesoureiro", () => {
    expect(code(() => hireStaff(mkBank(), { extraordinaryId: "modron-contador", role: "gerente" }))).toBe("ROLE_NOT_ALLOWED");
    expect(hireStaff(mkBank(), { extraordinaryId: "modron-contador", role: "tesoureiro" }).staff.role).toBe("tesoureiro");
    expect(hireStaff(mkBank(), { extraordinaryId: "modron-contador" }).staff.role).toBe("escriba");
    expect(code(() => hireStaff(mkBank(), { extraordinaryId: "modron-contador", role: "bardo" }))).toBe("UNKNOWN_ROLE");
    expect(code(() => hireStaff(mkBank(), { extraordinaryId: "lich" }))).toBe("UNKNOWN_EXTRAORDINARY");
  });

  it("[R-EXT-46] Ogro porteiro exige nível 3 e lembra do portão", () => {
    expect(code(() => hireStaff(mkBank({ level: 2 }), { extraordinaryId: "ogro-porteiro" }))).toBe("LEVEL_TOO_LOW");
    const r = hireStaff(mkBank({ level: 3 }), { extraordinaryId: "ogro-porteiro" });
    expect(r.staff.count).toBe(1);
    expect(r.events.at(-1).text).toContain("portão");
    expect(staffReminders(r.bank)).toEqual([{ staffId: "ogro-porteiro", text: "Ogro porteiro: exige um portão à sua altura." }]);
  });

  it("[R-EXT-21] Fantasma do antigo notário não pode sair do prédio (lembrete)", () => {
    const r = hireStaff(mkBank(), { extraordinaryId: "fantasma-do-antigo-notario" });
    expect(r.events.at(-1).text).toContain("não pode sair do prédio");
    expect(staffReminders(r.bank)).toEqual([
      { staffId: "fantasma-do-antigo-notario", text: "Fantasma do antigo notário: não pode sair do prédio." }
    ]);
    expect(staffReminders(mkBank())).toEqual([]);
  });

  it("[R-EXT-52] [R-EXT-42] Esqueletos: 100 po cada, cada um ocupa uma vaga de guarda (D-25)", () => {
    const bank = removeStaff(mkBank({ level: 2 }), "guarda-1", "morte").bank;
    expect(vacancies(bank).guarda).toBe(1);
    const r = hireStaff(bank, { extraordinaryId: "esqueletos-vigias", count: 3 }, undefined, { source: "vault" });
    expect(r.bank.funds.founder).toBe(100000 - 300);
    expect(r.staff.count).toBe(3);
    expect(vacancies(r.bank).guarda).toBe(0);
    expect(payroll(r.bank)).toBe(payroll(bank));
    // um esqueleto destruído: sobram 2, sem abrir vaga (havia 4 guardas para 3 vagas)
    const one = removeStaff(r.bank, "esqueletos-vigias", "morte", { count: 1 });
    expect(one.bank.staff.find((s) => s.id === "esqueletos-vigias").count).toBe(2);
    expect(one.opensVacancy).toBe(0);
    expect(one.events.at(-1).text).toContain("1 de Esqueletos vigias");
    expect(removeStaff(one.bank, "esqueletos-vigias", "morte").opensVacancy).toBe(1);
    expect(code(() => hireStaff(bank, { extraordinaryId: "esqueletos-vigias", count: 0 }))).toBe("INVALID_COUNT");
    expect(code(() => hireStaff(bank, { extraordinaryId: "esqueletos-vigias", count: 1.5 }))).toBe("INVALID_COUNT");
    expect(code(() => hireStaff(bank, { extraordinaryId: "ogro-porteiro", count: 2 }))).toBe("INVALID_COUNT");
  });

  it("[R-EXT-50] [R-EQP-19] extraordinário personalizado funciona em contratação, benefício e folha (D-31)", () => {
    const catalog = mergeCustom(defaultCatalog(), {
      extraordinary: [
        { id: "golem-de-bronze", name: "Golem de bronze", roles: ["gerente"], hireCost: 700, payroll: 12, effects: { managerBonus: 7 } },
        { id: "anjo-caido", name: "Anjo caído", roles: ["tesoureiro"], effects: { depositIncomeBonus: 0.03 } },
        { id: "gato-guardiao", name: "Gato guardião", roles: ["guarda"], hireCost: 50, perUnit: true, effects: { securityBonus: 1 } }
      ]
    });
    const ctx = { catalog };
    let bank = mkBank({ level: 3, staff: [st("escriba")], founder: 1000 });
    let r = hireStaff(bank, { extraordinaryId: "golem-de-bronze" }, ctx);
    expect(r.bank.funds.founder).toBe(300);
    r = hireStaff(r.bank, { extraordinaryId: "anjo-caido" }, ctx);
    expect(r.events[0].text).toContain("condição narrativa");
    r = hireStaff(r.bank, { extraordinaryId: "gato-guardiao", count: 2 }, ctx);
    bank = r.bank;
    expect(managerTestBonus(bank, ctx)).toBe(7);
    expect(incomeRate(bank, ctx)).toBe(0.08);
    expect(payroll(bank, ctx)).toBe(12 + 0 + 0 + 5);
    expect(vacancies(bank, ctx).guarda).toBe(4);
    expect(extraordinaryOf(bank, ctx).map((e) => [e.id, e.custom])).toEqual([
      ["golem-de-bronze", true], ["anjo-caido", true], ["gato-guardiao", true]
    ]);
    // sem o catálogo personalizado: erro claro
    expect(code(() => payroll(bank))).toBe("UNKNOWN_EXTRAORDINARY");
    // gerente personalizado sem bônus definido e sem normais: 0
    const plain = mergeCustom(defaultCatalog(), { extraordinary: [{ id: "sapo-sabio", name: "Sapo sábio", roles: ["gerente"] }] });
    expect(managerTestBonus(mkBank({ staff: [xo("gerente", "sapo-sabio", { name: "" })] }), { catalog: plain })).toBe(0);
    expect(extraordinaryOf(mkBank({ staff: [xo("gerente", "sapo-sabio", { name: "" })] }), { catalog: plain })[0].name).toBe("Sapo sábio");
  });
});

describe("staff — suspeita", () => {
  it("funcionário suspeito é só aviso, sem efeito mecânico (D-29)", () => {
    const r = setSuspect(mkBank(), "gerente-1", true);
    expect(r.bank.staff[0].suspect).toBe(true);
    expect(r.events[0]).toMatchObject({ type: "staff-suspect", suspect: true });
    expect(r.events[0].text).toContain("sob suspeita");
    expect(managerTestBonus(r.bank)).toBe(4);
    const back = setSuspect(r.bank, "gerente-1", false);
    expect(back.bank.staff[0].suspect).toBe(false);
    expect(back.events[0].text).toContain("não está mais");
    expect(code(() => setSuspect(mkBank(), "x", true))).toBe("NOT_FOUND");
  });
});

describe("staff — G03: investigador, regras dos extraordinários e renda até 8%", () => {
  it("[R-INV-01] o investigador é opcional: fora da equipe exigida, nunca abre vaga nem gera consequência", () => {
    for (const level of [0, 1, 2, 3]) expect(requiredStaff(mkBank({ level })).investigador).toBe(0);
    const bank = mkBank({ level: 3 });
    expect(vacancies(bank).investigador).toBe(0);
    expect(vacancyEffects(bank).list.map((v) => v.role)).not.toContain("investigador");
    expect(vacancyEffects(bank).total).toBe(0);
    // sem investigador: os casos só avançam pelo fundador (consulta para a G05)
    expect(investigatorInfo(bank)).toMatchObject({ present: false, casesOnlyByFounder: true, bonus: null, category: null, members: [] });
    expect(investigatorBonus(bank)).toBeNull();
    // contratar um investigador é extra (D-22): não muda as vagas
    const withInv = mkBank({ level: 1, staff: [...mkBank({ level: 1 }).staff, st("investigador", "comum")] });
    expect(vacancies(withInv)).toEqual(vacancies(mkBank({ level: 1 })));
  });

  it("[R-INV-03] [R-EQP-20] contratar investigador: Comum 100 po/1, Experiente 300/2, Mestre 600/5; folha 10/30/60", () => {
    expect(hireQuote({ role: "investigador", tier: "comum" })).toMatchObject({ cost: 100, rests: 1 });
    expect(hireQuote({ role: "investigador", tier: "experiente" })).toMatchObject({ cost: 300, rests: 2 });
    expect(hireQuote({ role: "investigador", tier: "mestre" })).toMatchObject({ cost: 600, rests: 5 });
    const r = hireStaff(mkBank({ level: 1, founder: 1000 }), { role: "investigador", tier: "mestre" });
    expect(r.bank.funds.founder).toBe(400);
    expect(r.staff).toMatchObject({ role: "investigador", tier: "mestre", status: "procurando", readyAtRest: 15 });
    expect(investigatorInfo(r.bank).present).toBe(false); // ainda procurando
    const arrived = rests(r.bank, 5);
    expect(investigatorInfo(arrived)).toMatchObject({ present: true, casesOnlyByFounder: false, bonus: 7 });
    const base = payroll(mkBank({ level: 1 }));
    for (const [tier, pay] of [["comum", 10], ["experiente", 30], ["mestre", 60]]) {
      expect(payroll(mkBank({ level: 1, staff: [...mkBank({ level: 1 }).staff, st("investigador", tier)] })) - base).toBe(pay);
    }
  });

  it("[R-INV-03] [R-FUN-12] bônus do investigador +3/+5/+7; Exp./Mestre descartam inocente; Mestre: falha por 5+ vira comum", () => {
    const inv = (...staff) => mkBank({ level: 2, staff });
    expect(investigatorInfo(inv(st("investigador", "comum")))).toMatchObject({
      bonus: 3, category: "comum", extraordinary: false, discardInnocentOnOpen: false, failByFiveAsFail: false
    });
    expect(investigatorInfo(inv(st("investigador", "experiente")))).toMatchObject({ bonus: 5, discardInnocentOnOpen: true, failByFiveAsFail: false });
    expect(investigatorInfo(inv(st("investigador", "mestre")))).toMatchObject({ bonus: 7, discardInnocentOnOpen: true, failByFiveAsFail: true });
    // vários na função: vale a categoria mais baixa (R-EQP-15)
    expect(investigatorBonus(inv(st("investigador", "mestre"), st("investigador", "comum")))).toBe(3);
    // suspeito do caso não investiga: excluído da consulta
    const two = inv(st("investigador", "mestre", { id: "m" }), st("investigador", "comum", { id: "c", suspect: true }));
    expect(investigatorBonus(two, undefined, { excludeStaffIds: ["c"] })).toBe(7);
    expect(investigatorInfo(two, undefined, { excludeStaffIds: ["m", "c"] })).toMatchObject({ present: false, casesOnlyByFounder: true });
    const info = investigatorInfo(two);
    expect(info.members.map((m) => [m.staffId, m.category, m.bonus, m.suspect])).toEqual([["m", "mestre", 7, false], ["c", "comum", 3, true]]);
  });

  it("[R-EXT-73] investigadores extraordinários: Sabujo +5, Doppelgänger +5, Oráculo +4, cada um com o seu efeito", () => {
    const one = (id) => investigatorInfo(mkBank({ level: 3, staff: [xo("investigador", id)] }));
    expect(one("sabujo-espectral")).toMatchObject({ bonus: 5, category: "extraordinario", extraordinary: true, discardInnocentOnOpen: false });
    expect(one("sabujo-espectral").members[0]).toMatchObject({ category: "extraordinario", tier: null, extraordinaryId: "sabujo-espectral", effects: { clueOnOpen: true } });
    expect(one("doppelganger-infiltrado").members[0].effects).toMatchObject({ discardInnocentOncePerCase: true, costPerSolvedCase: 100 });
    expect(one("oraculo-cego")).toMatchObject({ bonus: 4 });
    expect(one("oraculo-cego").members[0].effects).toMatchObject({ askCulpritOncePerCase: true, visionsOncePer: 15 });
    // benefício substitui (D-138: máximo): Oráculo +4 com Mestre +7 → 7 e o Mestre mantém o descarte; categoria = a dos normais
    const mixed = investigatorInfo(mkBank({ level: 3, staff: [xo("investigador", "oraculo-cego"), st("investigador", "mestre")] }));
    expect(mixed).toMatchObject({ bonus: 7, category: "mestre", extraordinary: true, failByFiveAsFail: true });
    // folhas: 25 (carne), 60, 80
    expect(payroll(mkBank({ staff: [xo("investigador", "sabujo-espectral"), xo("investigador", "doppelganger-infiltrado"), xo("investigador", "oraculo-cego")] }))).toBe(165);
    // roleBenefit de outra função não tem bônus de investigação
    expect(roleBenefit(mkBank(), "gerente").investigationBonus).toBeNull();
    // investigador personalizado sem bônus (D-31): +0
    const catalog = mergeCustom(defaultCatalog(), { extraordinary: [{ id: "corvo", name: "Corvo", roles: ["investigador"] }] });
    const corvo = investigatorInfo(mkBank({ staff: [xo("investigador", "corvo")] }), { catalog });
    expect(corvo).toMatchObject({ present: true, bonus: 0 });
    expect(corvo.members[0].bonus).toBe(0);
  });

  it("[R-EXT-73] [R-EXT-15] Modron: só o efeito da função ocupada (escriba x tesoureiro — D-313)", () => {
    const def = defaultCatalog().extraordinary["modron-contador"];
    expect(extraordinaryEffects(def, "escriba")).toEqual({ refusesHighRisk: true, ignoreFraud: true, fiscalLossReduction: 0.5 });
    expect(extraordinaryEffects(def, "tesoureiro")).toEqual({ refusesHighRisk: true, incomeRate: 0.07 });
    expect(extraordinaryEffects(def, "guarda")).toEqual({ refusesHighRisk: true });
    const plain = defaultCatalog().extraordinary["bruxa"];
    expect(extraordinaryEffects(plain, "avaliador")).toEqual(plain.effects);
    expect(extraordinaryEffects({ id: "x" }, "gerente")).toEqual({});
    const asTreasurer = mkBank({ level: 3, staff: [xo("tesoureiro", "modron-contador")] });
    expect(extraordinaryOf(asTreasurer)[0].effects.ignoreFraud).toBeUndefined();
    expect(roleBenefit(asTreasurer, "tesoureiro").fiscalLossReduction).toBe(0);
    expect(incomeRate(asTreasurer)).toBe(0.07);
    const asScribe = mkBank({ level: 3, staff: [xo("escriba", "modron-contador"), st("tesoureiro")] });
    expect(roleBenefit(asScribe, "escriba").fiscalLossReduction).toBe(0.5);
    expect(extraordinaryOf(asScribe)[0].effects).toMatchObject({ ignoreFraud: true, refusesHighRisk: true });
    expect(incomeRate(asScribe)).toBe(0.05);
    // preço e folha sempre valem: Modron sem folha
    expect(payroll(asScribe)).toBe(30);
  });

  it("[R-EXT-75] [R-DEP-17] [R-EXT-10] [R-EXT-32] [R-EXT-64] renda: aumentos em % somam à base de 5% até 8%", () => {
    const lvl3 = (...staff) => mkBank({ level: 3, staff });
    expect(incomeRate(lvl3(xo("tesoureiro", "anjo-contador")))).toBe(0.06);
    expect(incomeRate(lvl3(xo("tesoureiro", "anjo-contador"), xo("gerente", "vampiro-banqueiro")))).toBe(0.08);
    // tesoureiro Mestre 7% + Vampiro 2% = 9% → 8%
    const capped = incomeRateInfo(lvl3(st("tesoureiro", "mestre"), xo("gerente", "vampiro-banqueiro")));
    expect(capped).toMatchObject({ rate: 0.08, uncapped: 0.09, max: 0.08, base: 0.05, bonusPoints: 3 });
    expect(capped.parts).toEqual([
      { source: "tesoureiro", label: "Tesoureiro", value: 0.07 },
      { source: "vampiro-banqueiro", label: "vampiro-banqueiro", value: 0.02 }
    ]);
    // Dao (8%) + Vampiro → 8%
    expect(incomeRate(lvl3(xo("tesoureiro", "dao-contador-de-gemas"), xo("gerente", "vampiro-banqueiro")))).toBe(0.08);
    // tesoureiro Experiente 6%, Mestre 7%, Modron 7%
    expect(incomeRateInfo(lvl3(st("tesoureiro", "experiente"))).bonusPoints).toBe(1);
    expect(incomeRateInfo(lvl3(xo("tesoureiro", "modron-contador"))).bonusPoints).toBe(2);
    // sem tesoureiro (níveis 1–2): renda base
    expect(incomeRateInfo(mkBank({ level: 1 }))).toMatchObject({ rate: 0.05, bonusPoints: 0, parts: [{ source: "tesoureiro", label: "Sem tesoureiro (renda base)", value: 0.05 }] });
    // vaga de tesoureiro exigido: 0
    expect(incomeRateInfo(lvl3())).toMatchObject({ rate: 0, uncapped: 0, bonusPoints: 0, parts: [{ source: "vaga" }] });
  });

  it("[R-EXT-74] guardas: um bônus de Segurança por função — o maior entre normais e extraordinários (D-138)", () => {
    const b = roleBenefit(mkBank({ level: 2, staff: [xo("guarda", "esqueletos-vigias", { count: 2 }), st("guarda", "experiente")] }), "guarda");
    expect(b).toMatchObject({ guardSecurity: 1, securityBonus: 1, securityFrom: { kind: "categoria", name: "Experiente" }, category: "experiente" });
    const ogro = roleBenefit(mkBank({ level: 3, staff: [xo("guarda", "ogro-porteiro"), xo("guarda", "gargulas-de-fachada"), st("guarda", "mestre")] }), "guarda");
    expect(ogro).toMatchObject({ securityBonus: 3, securityFrom: { kind: "extraordinario", name: "ogro-porteiro" }, guardSecurity: 2 });
    expect(roleBenefit(mkBank({ staff: [] }), "guarda")).toMatchObject({ staffed: false, securityBonus: 0, securityFrom: null, category: null });
    expect(roleBenefit(mkBank({ level: 3, staff: [xo("tesoureiro", "naga-guardia")] }), "tesoureiro")).toMatchObject({ securityBonus: 1, category: "extraordinario" });
  });

  it("[R-EXT-62] quem assusta clientes: Sentinela e Sabujo", () => {
    const bank = mkBank({ level: 3, staff: [xo("guarda", "sentinela-de-olhos-multiplos", { id: "s" }), xo("investigador", "sabujo-espectral", { id: "h", name: "Rex" }), xo("guarda", "ogro-porteiro")] });
    expect(clientScarers(bank)).toEqual([
      { staffId: "s", id: "sentinela-de-olhos-multiplos", name: "sentinela-de-olhos-multiplos", faces: [1] },
      { staffId: "h", id: "sabujo-espectral", name: "Rex", faces: [1] }
    ]);
    expect(clientScarers(mkBank())).toEqual([]);
  });

  it("[R-EXT-54] Esfinge: vantagem uma vez a cada 7 descansos (janelas da abertura — D-120)", () => {
    const bank = mkBank({ rest: 3, staff: [xo("gerente", "esfinge-aposentada", { id: "esf" }), xo("gerente", "diabo-contratual")] });
    expect(extraAdvantages(bank)).toEqual([{ staffId: "esf", id: "esfinge-aposentada", name: "esfinge-aposentada", role: "gerente", period: 7, available: true }]);
    const used = useExtraAdvantage(bank, "esf");
    expect(used.bank.cooldowns[extraAdvantageKey("esf")]).toBe(3);
    expect(used.events[0].type).toBe("extra-advantage-used");
    expect(extraAdvantages(used.bank)[0].available).toBe(false);
    expect(code(() => useExtraAdvantage(used.bank, "esf"))).toBe("PERK_UNAVAILABLE");
    expect(extraAdvantages({ ...used.bank, clock: { ...used.bank.clock, rest: 7 } })[0].available).toBe(true);
    expect(code(() => useExtraAdvantage(bank, "nao-existe"))).toBe("NOT_FOUND");
    expect(extraAdvantages(mkBank({ level: 0, staff: [xo("gerente", "esfinge-aposentada")] }))[0].available).toBe(false);
  });

  it("[R-EXT-73] [R-EXT-66] [R-EXT-08] restrições sempre valem: contratar com conflito gera aviso (D-331)", () => {
    const bank = mkBank({ level: 3 });
    bank.clients = [{ id: "o", clientId: "ouro-sem-nome", name: "Ouro sem nome", amount: 0 }];
    bank.businesses = [
      { id: "m", businessId: "mercadoria-sem-procedencia", name: "Mercadoria sem procedência", risk: "alto" },
      { id: "e", businessId: "expedicao-a-ruinas", name: "Expedição a ruínas", risk: "alto" },
      { id: "p", businessId: "penhores", name: "Penhores", risk: "baixo" }
    ];
    const anjo = hireStaff(bank, { extraordinaryId: "anjo-contador" });
    const warn = anjo.events.find((e) => e.type === "staff-warning");
    expect(warn.conflicts).toEqual([
      "recusa o cliente Ouro sem nome, que já está no banco",
      "recusa o negócio Mercadoria sem procedência, que está em andamento"
    ]);
    const modron = hireStaff(bank, { extraordinaryId: "modron-contador", role: "escriba" });
    expect(modron.events.find((e) => e.type === "staff-warning").conflicts).toEqual([
      "não aceita negócios de risco alto (Mercadoria sem procedência está em andamento)",
      "não aceita negócios de risco alto (Expedição a ruínas está em andamento)"
    ]);
    expect(hireStaff(mkBank({ level: 3 }), { extraordinaryId: "anjo-contador" }).events.some((e) => e.type === "staff-warning")).toBe(false);
  });

  it("[R-EQP-14] promoção a gerente Mestre também exige banco de nível 2+", () => {
    const bank = mkBank({ level: 1 });
    expect(code(() => hireStaff(bank, { role: "gerente", tier: "mestre", replacesId: "gerente-1" }))).toBe("LEVEL_TOO_LOW");
    expect(hireStaff(mkBank({ level: 2 }), { role: "gerente", tier: "mestre", replacesId: "gerente-1" }).item.data.replacesId).toBe("gerente-1");
  });
});
