// F01/G01 — confere cada número das tabelas de scripts/rules/data contra o PDF NOVO (`A Casa Bancaria2.pdf`,
// páginas impressas 1–8). Os valores esperados abaixo foram transcritos direto das imagens do PDF (v1.1).
import { describe, it, expect } from "vitest";
import * as data from "../../scripts/rules/data/index.mjs";
import {
  deepFreeze, defaultCatalog, mergeCustom,
  LEVELS, LEVEL_PERKS, BANK_RULES,
  TIERS, ROLES, ROLE_ORDER, HIRING_RULES, VACANCIES, VACANCY_CAUSES,
  EXTRAORDINARY, EXTRAORDINARY_RULES,
  DAMAGE_TYPES, MATERIALS, MATERIAL_ORDER, SIZES, SIZE_ORDER, VAULT_GRID, VAULT_COMMON_IMMUNITIES,
  VAULT_RULES, ENCHANTMENTS,
  DEFENSE_CATEGORIES, DEFENSES, SECURITY_RULES,
  DEPOSIT_RULES, CLIENTS, CLIENT_RULES,
  SKILLS, ABILITIES, BUSINESSES, BUSINESS_RULES, checkLabel, checkKey, checkAbility,
  RISKS, SEVERITIES, SEVERITY_ORDER, COMPLICATIONS, COMPLICATION_ORDER,
  COMPLICATION_RULES, SEVERITY_BY_FAILURE, MODULES, MODULE_RULES,
  ASSAULT_RULES, NARRATED_RULES, NARRATED_STEPS,
  CASE_RULES, ECHO_RULES, ECHOES, ECHO_ORDER
} from "../../scripts/rules/data/index.mjs";

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// ---------------------------------------------------------------- Níveis (p.1, p.4)
describe("níveis", () => {
  const rows = [
    ["[R-NIV-01]", 1, "casa-de-cambio", "Casa de Câmbio", 4000, 5],
    ["[R-NIV-02]", 2, "casa-bancaria", "Casa Bancária", 6500, 7],
    ["[R-NIV-03]", 3, "grande-banco", "Grande Banco", 13000, 10]
  ];
  for (const [rid, n, id, name, cost, rests] of rows) {
    it(`${rid} nível ${n}: ${name}, ${cost} po, ${rests} descansos`, () => {
      const l = LEVELS[n];
      expect([l.level, l.id, l.name, l.cost, l.buildRests]).toEqual([n, id, name, cost, rests]);
    });
  }

  it("[R-NIV-13] vantagens de nível, máximo de negócios e cofre de carvalho incluso por nível", () => {
    expect(LEVEL_PERKS["carta-de-credito"]).toMatchObject({ minLevel: 2, maxAmount: 1000, everyRests: 7, fromOwnBalance: true });
    expect(LEVEL_PERKS["saque-alem-do-saldo"]).toMatchObject({ minLevel: 3, maxAmount: 3000, everyRests: 15, repaidFromNextProfits: true });
    expect([1, 2, 3].map((n) => LEVELS[n].maxBusinesses)).toEqual([1, 1, 2]);
    expect([1, 2, 3].map((n) => LEVELS[n].businessesMustDiffer)).toEqual([false, false, true]);
    expect(LEVELS[1].perks).toEqual([]);
    expect(LEVELS[2].perks).toEqual(["carta-de-credito"]);
    expect(LEVELS[3].perks).toEqual(["saque-alem-do-saldo"]);
    expect(LEVELS[1].includedVault).toEqual({ material: "carvalho-reforcado", size: "arca" });
    expect(LEVELS[2].includedVault).toEqual({ material: "carvalho-reforcado", size: "armario" });
    expect(LEVELS[3].includedVault).toEqual({ material: "carvalho-reforcado", size: "camara" });
    expect(LEVELS[1].text).toMatch(/Inclui uma arca de carvalho/);
    expect(LEVELS[2].text).toMatch(/Inclui um armário de carvalho\.$/);
    expect(LEVELS[3].text).toMatch(/Inclui uma câmara de carvalho\.$/);
  });

  it("regras gerais de fundação registradas (dados; comportamento em F02)", () => {
    expect(BANK_RULES).toMatchObject({
      requiresGold: true, requiresAuthorization: true, oneBankPerCharacter: true, alliesMayShareCosts: true,
      requiredPieces: ["nivel", "cofre"], levelRequiresPrevious: true, operatesDuringUpgrade: true, maxLevel: 3
    });
  });
});

// ---------------------------------------------------------------- Equipe exigida e salários (p.1)
describe("equipe", () => {
  const required = [
    ["[R-EQP-01]", 1, [1, 1, 0, 0, 1, 0]],
    ["[R-EQP-02]", 2, [1, 1, 1, 0, 3, 0]],
    ["[R-EQP-03]", 3, [1, 3, 1, 1, 6, 0]]
  ];
  for (const [rid, n, counts] of required) {
    it(`${rid} equipe exigida no nível ${n} (investigador opcional: 0)`, () => {
      const r = LEVELS[n].requiredStaff;
      expect([r.gerente, r.escriba, r.avaliador, r.tesoureiro, r.guarda, r.investigador]).toEqual(counts);
      expect(Object.keys(r)).toEqual([...ROLE_ORDER]);
    });
  }

  const salaries = [
    ["[R-EQP-04]", "gerente", "Gerente", [15, 50, 120]],
    ["[R-EQP-05]", "escriba", "Escriba", [5, 15, 30]],
    ["[R-EQP-06]", "avaliador", "Avaliador", [10, 30, 60]],
    ["[R-EQP-07]", "tesoureiro", "Tesoureiro", [30, 60, 120]],
    ["[R-EQP-08]", "guarda", "Guarda", [5, 10, 25]],
    ["[R-EQP-20]", "investigador", "Investigador", [10, 30, 60]]
  ];
  for (const [rid, id, name, [c, e, m]] of salaries) {
    it(`${rid} salário do ${name}: ${c}/${e}/${m} po`, () => {
      expect(ROLES[id].name).toBe(name);
      expect(ROLES[id].salary).toEqual({ comum: c, experiente: e, mestre: m });
    });
  }

  it("categorias Comum < Experiente < Mestre", () => {
    expect(Object.values(TIERS).map((t) => [t.id, t.name, t.order])).toEqual([
      ["comum", "Comum", 0], ["experiente", "Experiente", 1], ["mestre", "Mestre", 2]
    ]);
    expect(ROLE_ORDER).toEqual(["gerente", "escriba", "avaliador", "tesoureiro", "guarda", "investigador"]);
    expect(Object.keys(ROLES)).toEqual([...ROLE_ORDER]);
  });

  it("[R-EQP-12] regras de contratação", () => {
    expect(HIRING_RULES.hireCostMultiplier).toBe(10);
    expect(HIRING_RULES.searchRests).toEqual({ experiente: 2, mestre: 5 });
    expect(HIRING_RULES.replaceCommon).toEqual({ costMultiplier: 10, rests: 1 });
    expect(HIRING_RULES.minBankLevel).toEqual({ gerente: { mestre: 2 } });
    expect(HIRING_RULES.recommendedManagerTier).toEqual({ 2: "experiente", 3: "mestre" });
    expect(HIRING_RULES.lowestTierApplies).toBe(true);
  });

  it("[R-INV-02] investigador opcional: contratar Comum 100 po/1, Experiente 300 po/2, Mestre 600 po/5", () => {
    expect(ROLES.investigador.optional).toBe(true);
    expect(Object.values(ROLES).filter((r) => r.optional).map((r) => r.id)).toEqual(["investigador"]);
    expect(HIRING_RULES.optionalRoles).toEqual(["investigador"]);
    expect(HIRING_RULES.investigatorHire).toEqual({
      comum: { cost: 100, rests: 1 }, experiente: { cost: 300, rests: 2 }, mestre: { cost: 600, rests: 5 }
    });
    // confere com a regra geral: 10× o salário; procura 2/5; repor Comum em 1 descanso
    const sal = ROLES.investigador.salary;
    expect(HIRING_RULES.investigatorHire.comum).toEqual({ cost: sal.comum * HIRING_RULES.replaceCommon.costMultiplier, rests: HIRING_RULES.replaceCommon.rests });
    for (const t of ["experiente", "mestre"]) {
      expect(HIRING_RULES.investigatorHire[t]).toEqual({ cost: sal[t] * HIRING_RULES.hireCostMultiplier, rests: HIRING_RULES.searchRests[t] });
    }
    expect(HIRING_RULES.investigatorEachRest).toEqual({
      testsEachOpenCase: true, usesFounderRest: false, successesOfBothCount: true,
      suspectCannotInvestigateOwnCase: true, bonusAddsToTests: true
    });
  });
});

// ---------------------------------------------------------------- Funções (p.1–2)
describe("benefícios das funções", () => {
  const benefit = (role, key) => ["comum", "experiente", "mestre"].map((t) => ROLES[role].benefits[t][key]);

  it("[R-FUN-01] Gerente: bônus +4/+6/+8", () => {
    expect(ROLES.gerente.description).toBe("Faz os testes de negócio");
    expect(benefit("gerente", "managerBonus")).toEqual([4, 6, 8]);
  });
  it("[R-FUN-03] Escriba: perdas do Fiscal reduzidas 0 / um quarto / metade", () => {
    expect(benefit("escriba", "fiscalLossReduction")).toEqual([0, 0.25, 0.5]);
    expect(ROLES.escriba.benefitText.experiente).toBe("Perdas com o Fiscal reduzidas em um quarto");
  });
  it("[R-FUN-05] Avaliador: perdas de Calote e Fraude reduzidas 0 / um quarto / metade", () => {
    expect(benefit("avaliador", "calotLossReduction")).toEqual([0, 0.25, 0.5]);
    expect(benefit("avaliador", "fraudLossReduction")).toEqual([0, 0.25, 0.5]);
  });
  it("[R-FUN-07] Tesoureiro: renda de 5% / 6% / 7%", () => {
    expect(benefit("tesoureiro", "incomeRate")).toEqual([0.05, 0.06, 0.07]);
  });
  it("[R-FUN-09] Guarda: Segurança +0 / +1 / +2 (um só por função)", () => {
    expect(benefit("guarda", "securityBonus")).toEqual([0, 1, 2]);
    expect(HIRING_RULES.guardSecurityCountsTowardCap).toBe(true);
    expect(HIRING_RULES.guardSecurityOnePerRole).toBe(true);
  });
  it("[R-FUN-12] Investigador: bônus +3 / +5 / +7; descarta inocente (Exp., Mestre); Mestre: falha por 5+ = falha comum", () => {
    expect(ROLES.investigador.description).toBe("Investiga os casos em aberto");
    expect(benefit("investigador", "investigationBonus")).toEqual([3, 5, 7]);
    expect(ROLES.investigador.benefits).toEqual({
      comum: { investigationBonus: 3 },
      experiente: { investigationBonus: 5, discardInnocentOnOpen: true },
      mestre: { investigationBonus: 7, discardInnocentOnOpen: true, failByFiveAsFail: true }
    });
    expect(ROLES.investigador.benefitText.mestre).toBe("Bônus +7; descarta um inocente como o Experiente, e uma falha por 5 ou mais conta como falha comum");
  });
});

// ---------------------------------------------------------------- Vagas abertas (p.2)
describe("vagas abertas", () => {
  it("[R-VAG-03] tabela de consequências estruturada", () => {
    expect(VACANCIES.gerente.effects).toEqual({ noBusinessTests: true, unlessFounderPresent: true });
    expect(VACANCIES.escriba.effects).toEqual({ businessTestDisadvantage: true });
    expect(VACANCIES.avaliador.effects).toEqual({ calotSeverityShift: 1, fraudSeverityShift: 1 });
    expect(VACANCIES.tesoureiro.effects).toEqual({ depositsNoIncome: true, depositsNotCapital: true });
    expect(VACANCIES.guarda.effects).toEqual({ securityPerVacancy: -1 });
    expect(VACANCIES["folha-nao-paga"].effects).toEqual({
      noNewBusiness: true, complication: { id: "revolta", severity: "media" }
    });
    expect(VACANCIES.gerente.text).toBe("Nenhum teste de negócio, a menos que o fundador esteja presente");
    expect(VACANCIES.tesoureiro.text).toBe("Os depósitos não rendem nem podem ser usados como capital");
    expect(VACANCIES["folha-nao-paga"].text).toBe("Nenhum negócio novo, e ocorre uma Revolta da equipe média");
    expect(VACANCIES.investigador.effects).toEqual({ casesOnlyByFounder: true });
    expect(VACANCIES.investigador.text).toBe("Os casos só avançam pelas investigações do fundador");
  });
  it("causas de vaga: morte, prisão, saída (dados; comportamento em F03)", () => {
    expect(VACANCY_CAUSES.map((c) => c.id)).toEqual(["morte", "prisao", "saida"]);
  });
});

// ---------------------------------------------------------------- Extraordinários (p.2–3)
describe("funcionários extraordinários", () => {
  // [rid, id, nome, funções, custo (po|null), texto de contratação, folha, texto da folha, efeitos esperados]
  // Chaves marcadas "legado" são lidas pelo código da v1.0 até a etapa indicada (ver extraordinary.mjs).
  const rows = [
    ["[R-EXT-04]", "diabo-contratual", "Diabo contratual", ["gerente"], null, "Um contrato assinado", 100, "100 po",
      { managerBonus: 9, severityChanges: [{ type: "calote", from: "grave", to: "media" }], favorOnGrave: true, neverCulprit: true }],
    ["[R-EXT-06]", "esfinge-aposentada", "Esfinge aposentada", ["gerente"], null, "Responder a um enigma", 150, "150 po",
      { managerBonus: 8, ignoreDisadvantage: true, advantageOncePer: 7, refusesDishonest: true,
        refusesBusinesses: ["mercadoria-sem-procedencia", "companhia-de-mercenarios"] }],
    ["[R-EXT-09]", "vampiro-banqueiro", "Vampiro banqueiro", ["gerente"], 2000, "2.000 po", 120, "120 po",
      { managerBonus: 8, depositIncomeBonus: 0.02, calotSeverityShift: -1,
        severityChanges: [{ type: "corrida", from: "media", to: "grave" }], panicRests: 28, neverCulprit: true }],
    ["[R-EXT-12]", "modron-contador", "Modron contador", ["escriba", "tesoureiro"], 2000, "2.000 po", 0, "sem folha",
      { refusesHighRisk: true, ignoreFraud: true, fiscalLossReduction: 0.5, incomeRate: 0.07 }],
    ["[R-EXT-16]", "diabrete-arquivista", "Diabrete arquivista", ["escriba"], 800, "800 po", 30, "30 po",
      { fiscalLossReduction: 0.5, onBusinessStartD6: { faces: [1], firstTestDisadvantage: true, text: expect.any(String) } }],
    ["[R-EXT-19]", "fantasma-do-antigo-notario", "Fantasma do antigo notário", ["escriba"], null, "Resolver seu assunto pendente", 0, "sem folha",
      { ignoreFiscalUpTo: "media", cannotLeaveBuilding: true }],
    ["[R-EXT-22]", "dragonete-avaliador", "Dragonete avaliador", ["avaliador"], 1500, "1.500 po", 80, "80 po",
      { ignoreFraud: true, calotLossReduction: 0.5, profitCutPct: 0.03 }],
    ["[R-EXT-25]", "automato-das-lentes", "Automato das lentes", ["avaliador"], 1000, "1.000 po", 90, "90 po",
      { fraudSeverityShift: -1, businessTestBonus: 1 }],
    ["[R-EXT-28]", "bruxa", "Bruxa", ["avaliador"], 500, "500 po", 40, "40 po",
      { calotSeverityShift: -1, sentimentalObjectOn: ["media", "grave"], sentimentalObjectPerBusiness: true /* legado: ainda lido por business.mjs (G03) */ }],
    ["[R-EXT-31]", "dao-contador-de-gemas", "Dao contador de gemas", ["tesoureiro"], 3000, "3.000 po", 100, "100 po",
      { incomeRate: 0.05, depositIncomeBonus: 0.03, profitCutPct: 0.05 }],
    ["[R-EXT-34]", "naga-guardia", "Naga guardiã", ["tesoureiro"], 2500, "2.500 po", 90, "90 po",
      { incomeRate: 0.05, depositIncomeBonus: 0.01, securityBonus: 1, protectsOnlyCleanMoney: true }],
    ["[R-EXT-38]", "mimico-domesticado", "Mímico domesticado", ["tesoureiro"], 1200, "1.200 po", 20, "20 po em carne",
      { incomeRate: 0.05, protectedVaultFraction: 0.25, onBusinessStartD6: { faces: [1], complication: { id: "corrida", severity: "leve" }, text: expect.any(String) } }],
    ["[R-EXT-63]", "anjo-contador", "Anjo contador", ["tesoureiro"], 3000, "3.000 po", 90, "90 po",
      { incomeRate: 0.05, depositIncomeBonus: 0.01, fraudLossReduction: 0.5, sabotageLossReduction: 0.5,
        refusesClients: ["ouro-sem-nome", "contas-de-um-senhor-dos-nove-infernos"], refusesBusinesses: ["mercadoria-sem-procedencia"] }],
    ["[R-EXT-41]", "esqueletos-vigias", "Esqueletos vigias", ["guarda"], 100, "100 po cada", 0, "sem folha",
      { securityBonus: 1, ignoreAssaultOncePer: { severity: "leve", everyRests: 7 }, onDiscovered: { complication: { id: "corrida", severity: "media" } } }],
    ["[R-EXT-44]", "ogro-porteiro", "Ogro porteiro", ["guarda"], 3000, "3.000 po", 100, "100 po",
      { securityBonus: 3, countsAsSingleGuard: true, rerollAssaultOncePer: 7, requiresLevel: 3, requiresGate: true }],
    ["[R-EXT-47]", "gargulas-de-fachada", "Gárgulas de fachada", ["guarda"], 1500, "1.500 po", 0, "sem folha",
      { securityBonus: 2, assaultFailByLossPct: 0.1, notInGreatAssault: true, noPursuitOutside: true }],
    ["[R-EXT-60]", "sentinela-de-olhos-multiplos", "Sentinela de olhos múltiplos", ["guarda"], 2500, "2.500 po", 0, "sem folha",
      { securityBonus: 2, watchesSuspect: true, scaresClientsD6: { faces: [1] } }],
    ["[R-EXT-67]", "sabujo-espectral", "Sabujo espectral", ["investigador"], 600, "600 po", 25, "25 po em carne",
      { investigationBonus: 5, clueOnOpen: true, scaresClientsD6: { faces: [1] } }],
    ["[R-EXT-69]", "doppelganger-infiltrado", "Doppelgänger infiltrado", ["investigador"], 1500, "1.500 po", 60, "60 po",
      { investigationBonus: 5, discardInnocentOncePerCase: true, costPerSolvedCase: 100 }],
    ["[R-EXT-71]", "oraculo-cego", "Oráculo cego", ["investigador"], 2000, "2.000 po", 80, "80 po",
      { investigationBonus: 4, askCulpritOncePerCase: true, visionsOncePer: 15 }]
  ];

  it("há exatamente os 20 extraordinários do PDF (15 da v1.0 + Sentinela, Anjo, Sabujo, Doppelgänger, Oráculo)", () => {
    expect(Object.keys(EXTRAORDINARY)).toEqual(rows.map((r) => r[1]));
  });

  for (const [rid, id, name, roles, hireCost, hireText, payroll, payrollText, effects] of rows) {
    it(`${rid} ${name}`, () => {
      const x = EXTRAORDINARY[id];
      expect(x).toMatchObject({ id, name, roles, hireCost, hireText, payroll, payrollText });
      expect(x.effects).toEqual(effects);
      expect(x.advantageText.length).toBeGreaterThan(0);
      expect(x.priceText.length).toBeGreaterThan(0);
    });
  }

  it("[R-EXT-12] Modron: efeitos por função (escriba: ignora Fraude e Fiscal à metade; tesoureiro: renda 7%)", () => {
    expect(EXTRAORDINARY["modron-contador"].byRole).toEqual({
      escriba: { ignoreFraud: true, fiscalLossReduction: 0.5 },
      tesoureiro: { incomeRate: 0.07 }
    });
    expect(Object.values(EXTRAORDINARY).filter((x) => x.byRole).map((x) => x.id)).toEqual(["modron-contador"]);
  });

  it("[R-EXT-41] só os esqueletos têm preço por unidade", () => {
    expect(Object.values(EXTRAORDINARY).filter((x) => x.perUnit).map((x) => x.id)).toEqual(["esqueletos-vigias"]);
  });

  it("[R-EXT-04] [R-EXT-09] Diabo e Vampiro nunca são culpados (iguais à lista dos casos)", () => {
    const never = Object.values(EXTRAORDINARY).filter((x) => x.effects.neverCulprit).map((x) => x.id);
    expect(never).toEqual(["diabo-contratual", "vampiro-banqueiro"]);
    expect(CASE_RULES.culprit.neverCulprit).toEqual(never);
  });

  it("textos de vantagem e preço conferem com o PDF", () => {
    const x = (id) => EXTRAORDINARY[id];
    expect(x("diabo-contratual").advantageText).toBe("Bônus +9 e um Calote grave se torna médio");
    expect(x("diabo-contratual").priceText).toBe("Em toda complicação grave, o diabo cobra um favor. Recusar encerra o contrato e cancela o negócio");
    expect(x("esfinge-aposentada").advantageText).toBe("Bônus +8, ignora desvantagem nos testes e, uma vez a cada 7 descansos longos, tem vantagem em um teste");
    expect(x("esfinge-aposentada").priceText).toBe("Recusa negócios desonestos (Mercadoria sem procedência e Companhia de mercenários)");
    expect(x("vampiro-banqueiro").advantageText).toBe("Bônus +8, +2% na renda dos depósitos e Calote um grau menos grave");
    expect(x("vampiro-banqueiro").priceText).toBe("Os boatos pioram a Corrida ao balcão: a média se torna grave, e a grave dura 28 descansos longos");
    expect(x("modron-contador").advantageText).toBe("Como escriba, ignora Fraude e reduz as perdas com o Fiscal à metade; como tesoureiro, renda de 7%");
    expect(x("modron-contador").priceText).toBe("Segue as regras à risca: o banco não aceita negócios de risco alto");
    expect(x("diabrete-arquivista").priceText).toBe("Ao iniciar um negócio, role um d6: com 1, ele vendeu um segredo do banco, e o primeiro teste tem desvantagem");
    expect(x("dragonete-avaliador").priceText).toBe("Guarda para si 3% do lucro de cada negócio");
    expect(x("bruxa").priceText).toBe("Cobra um objeto de valor sentimental em toda complicação média ou grave");
    expect(x("dao-contador-de-gemas").advantageText).toBe("+3% na renda dos depósitos");
    expect(x("dao-contador-de-gemas").priceText).toBe("Retém 5% do lucro de cada negócio");
    expect(x("mimico-domesticado").advantageText).toBe("Um quarto do conteúdo do cofre fica a salvo de ladrões");
    expect(x("esqueletos-vigias").advantageText).toBe("Segurança +1, sem descanso nem suborno; uma vez a cada 7 descansos longos, ignora um Assalto leve");
    expect(x("ogro-porteiro").advantageText).toBe("Segurança +3; conta como um único guarda; uma vez a cada 7 descansos longos, refaz uma rolagem de assalto");
    expect(x("ogro-porteiro").priceText).toBe("Exige o nível 3 e um portão à sua altura");
    expect(x("gargulas-de-fachada").advantageText).toBe("Segurança +2, nunca dormem; um assalto falho por 5 ou mais leva 10% do cofre, em vez de 25%");
    expect(x("sentinela-de-olhos-multiplos").advantageText).toBe("Segurança +2. Um suspeito sob vigilância não pode fugir, e o eco de pedido de demissão não o atinge");
    expect(x("sentinela-de-olhos-multiplos").priceText).toBe("Vigia um suspeito por vez e assusta clientes: ao receber um cliente especial, role um d6, e com 1 ele vai embora");
    expect(x("anjo-contador").advantageText).toBe("+1% na renda dos depósitos; as perdas de Fraude e Sabotagem caem à metade");
    expect(x("anjo-contador").priceText).toBe("Recusa clientes e negócios de origem duvidosa: Ouro sem nome, Contas de um senhor dos Nove Infernos e Mercadoria sem procedência");
    expect(x("sabujo-espectral").advantageText).toBe("Bônus +5. Ao abrir um caso, o Mestre dá uma pista vaga sobre o culpado (uma função ou um traço dele); se não houver culpado, a pista é inconclusiva");
    expect(x("sabujo-espectral").priceText).toBe("Assusta clientes: ao receber um cliente especial, role um d6, e com 1 ele vai embora");
    expect(x("doppelganger-infiltrado").advantageText).toBe("Bônus +5. Uma vez por caso, descarta um suspeito inocente");
    expect(x("doppelganger-infiltrado").priceText).toBe("Cobra 100 po de despesas de disfarce por caso resolvido");
    expect(x("oraculo-cego").advantageText).toBe("Bônus +4. Uma vez por caso, o fundador pergunta se um suspeito específico é o culpado, e a resposta é verdadeira");
    expect(x("oraculo-cego").priceText).toBe("Só pode ter visões uma vez a cada 15 descansos longos");
  });

  it("[R-EXT-76] regras dos extraordinários registradas (dados; comportamento em G03)", () => {
    expect(EXTRAORDINARY_RULES).toMatchObject({
      occupiesSlot: true, replacesRoleBenefit: true, ownCategory: true, alwaysApplyAdvantage: true,
      priceAndPayrollAlwaysApply: true, lowestTierOnlyAmongNormal: true, guardSecurityOnlyHighest: true,
      eachKeepsOwnEffect: true, differentRolesStack: true, autoDiscardMinSuspects: 2
    });
    expect(EXTRAORDINARY_RULES.text).toMatch(/até o máximo de 8%\.$/);
    expect(DEPOSIT_RULES).toMatchObject({ baseIncomeRate: 0.05, maxIncomeRate: 0.08 });
    expect(CASE_RULES.autoDiscardMinSuspects).toBe(EXTRAORDINARY_RULES.autoDiscardMinSuspects);
  });
});

// ---------------------------------------------------------------- Cofres (p.3–4)
describe("cofres", () => {
  const materials = [
    ["[R-COF-03]", "carvalho-reforcado", "Carvalho reforçado", 15, 0, 1],
    ["[R-COF-04]", "pedra", "Pedra", 17, 1, 2],
    ["[R-COF-05]", "ferro", "Ferro", 19, 2, 3],
    ["[R-COF-06]", "mithral", "Mithral", 21, 3, 4],
    ["[R-COF-07]", "adamantina", "Adamantina", 23, 4, 5]
  ];
  for (const [rid, id, name, ac, sec, rests] of materials) {
    it(`${rid} ${name}: CA ${ac}, Segurança +${sec}, ${rests} descanso(s)`, () => {
      const m = MATERIALS[id];
      expect([m.name, m.ac, m.security, m.buildRests]).toEqual([name, ac, sec, rests]);
    });
  }
  it("ordem dos materiais e tamanhos", () => {
    expect(MATERIAL_ORDER).toEqual(materials.map((m) => m[1]));
    expect(Object.keys(MATERIALS)).toEqual(materials.map((m) => m[1]));
    expect(SIZE_ORDER).toEqual(["arca", "armario", "camara"]);
  });

  it("[R-COF-08] tamanhos: Arca até 3.000, Armário até 20.000, Câmara sem limite", () => {
    expect(Object.values(SIZES).map((s) => [s.name, s.capacity])).toEqual([
      ["Arca", 3000], ["Armário", 20000], ["Câmara", null]
    ]);
  });

  const grid = [
    ["[R-COF-09]", "carvalho-reforcado", [[18, 0], [27, 200], [45, 600]]],
    ["[R-COF-10]", "pedra", [[27, 300], [45, 700], [80, 1500]]],
    ["[R-COF-11]", "ferro", [[36, 600], [60, 1400], [110, 3000]]],
    ["[R-COF-12]", "mithral", [[45, 1500], [75, 3500], [140, 7000]]],
    ["[R-COF-13]", "adamantina", [[60, 3000], [100, 7000], [180, 14000]]]
  ];
  for (const [rid, mat, cells] of grid) {
    it(`${rid} PV e custo por tamanho — ${mat}`, () => {
      expect(SIZE_ORDER.map((s) => [VAULT_GRID[mat][s].hp, VAULT_GRID[mat][s].cost])).toEqual(cells);
    });
  }

  it("[R-COF-14] arca de carvalho reforçado inclusa (custo 0); nenhuma outra célula é inclusa", () => {
    const included = [];
    for (const m of MATERIAL_ORDER) for (const s of SIZE_ORDER) if (VAULT_GRID[m][s].included) included.push(`${m}/${s}`);
    expect(included).toEqual(["carvalho-reforcado/arca"]);
    expect(VAULT_RULES.startingVault).toEqual(LEVELS[1].includedVault);
  });

  it("[R-COF-16] todos os cofres são imunes a Venenoso e Psíquico", () => {
    expect(VAULT_COMMON_IMMUNITIES).toEqual(["venenoso", "psiquico"]);
  });

  const resist = [
    ["[R-COF-17]", "carvalho-reforcado", [], ["igneo"], false],
    ["[R-COF-18]", "pedra", ["perfurante", "igneo"], ["trovejante"], false],
    ["[R-COF-19]", "ferro", ["perfurante", "cortante", "igneo"], [], false],
    ["[R-COF-20]", "mithral", ["concussao", "perfurante", "cortante", "energetico"], [], false],
    ["[R-COF-21]", "adamantina", ["concussao", "perfurante", "cortante", "igneo", "gelido"], [], true]
  ];
  for (const [rid, mat, res, vuln, crit] of resist) {
    it(`${rid} resistências e vulnerabilidades — ${mat}`, () => {
      const m = MATERIALS[mat];
      expect(m.resistances).toEqual(res);
      expect(m.vulnerabilities).toEqual(vuln);
      expect(m.immunities).toEqual([]);
      expect(m.criticalsBecomeNormal).toBe(crit);
    });
  }

  it("tipos de dano usados existem e mapeiam para o dnd5e", () => {
    const used = new Set([...VAULT_COMMON_IMMUNITIES]);
    for (const m of Object.values(MATERIALS)) for (const t of [...m.resistances, ...m.vulnerabilities]) used.add(t);
    for (const e of Object.values(ENCHANTMENTS)) {
      if (e.effect.immunity) used.add(e.effect.immunity);
      if (e.effect.trapDamageType) used.add(e.effect.trapDamageType);
    }
    for (const t of used) expect(DAMAGE_TYPES[t]).toBeDefined();
    expect(DAMAGE_TYPES.igneo).toEqual({ id: "igneo", name: "Ígneo", dnd5e: "fire" });
    expect(DAMAGE_TYPES.energetico.dnd5e).toBe("force");
    expect(DAMAGE_TYPES.concussao.dnd5e).toBe("bludgeoning");
  });

  it("[R-COF-33] cofre de carvalho incluso por nível, capacidade, ampliar e trocar (dados; comportamento em G02)", () => {
    expect(SIZE_ORDER.map((s) => SIZES[s].includedAtLevel)).toEqual([1, 2, 3]);
    for (const n of [1, 2, 3]) {
      expect(LEVELS[n].includedVault).toEqual({ material: "carvalho-reforcado", size: SIZE_ORDER[n - 1] });
    }
    // o crédito do carvalho incluso = preço do carvalho do mesmo tamanho (arca 0, armário 200, câmara 600)
    expect(SIZE_ORDER.map((s) => VAULT_GRID["carvalho-reforcado"][s].cost)).toEqual([0, 200, 600]);
    expect(VAULT_RULES).toEqual({
      startingVault: { material: "carvalho-reforcado", size: "arca" },
      capacityLimits: ["depositos-da-cidade", "clientes-especiais"],
      founderGoldUnlimited: true,
      levelIncludesOakVault: true,
      keepIfSameOrLarger: true,
      includedVaultIsCredit: true,
      upgradeSizePaysDifference: true,
      upgradeKeepsEnchantments: true,
      materialChangeFullPrice: true,
      enchantmentsLostOnMaterialChange: true,
      buildRestsFrom: "material",
      enchantmentOncePerVault: true,
      securityCountsTowardCap: true
    });
  });
});

// ---------------------------------------------------------------- Encantamentos (p.4)
describe("encantamentos de cofre", () => {
  it("[R-ENC-01] limite por tamanho: Arca 1, Armário 2, Câmara 3", () => {
    expect(SIZE_ORDER.map((s) => SIZES[s].maxEnchantments)).toEqual([1, 2, 3]);
  });

  const rows = [
    ["[R-ENC-06]", "tempera-ana", "Têmpera Anã", 800, 2, { acBonus: 2 }],
    ["[R-ENC-07]", "veios-de-ferro-vivo", "Veios de Ferro Vivo", 1000, 3, { hpMultiplier: 1.5 }],
    ["[R-ENC-08]", "selo-das-cinzas", "Selo das Cinzas", 700, 2, { immunity: "igneo", removesVulnerability: true }],
    ["[R-ENC-09]", "runa-do-silencio-petreo", "Runa do Silêncio Pétreo", 700, 2, { immunity: "trovejante", removesVulnerability: true }],
    ["[R-ENC-10]", "pele-que-se-fecha", "Pele que se Fecha", 1500, 3, { regen: 10, regenMinHp: 1 }],
    ["[R-ENC-11]", "mordida-do-guardiao", "Mordida do Guardião", 1800, 3, { trapDamage: "4d8", trapDamageType: "energetico" }],
    ["[R-ENC-12]", "peso-da-montanha", "Peso da Montanha", 1200, 3, { immovable: true, securityBonus: 1 }],
    ["[R-ENC-13]", "olho-vigilante", "Olho Vigilante", 2000, 4, { founderSees: true, securityBonus: 1 }]
  ];
  it("há exatamente os 8 encantamentos", () => {
    expect(Object.keys(ENCHANTMENTS)).toEqual(rows.map((r) => r[1]));
  });
  for (const [rid, id, name, cost, rests, effect] of rows) {
    it(`${rid} ${name}: ${cost} po, ${rests} descansos`, () => {
      const e = ENCHANTMENTS[id];
      expect([e.name, e.cost, e.buildRests]).toEqual([name, cost, rests]);
      expect(e.effect).toEqual(effect);
    });
  }
});

// ---------------------------------------------------------------- Defesas (p.4–5)
describe("defesas", () => {
  const rows = [
    ["[R-DEF-05]", "fechadura-de-ferro", "Fechadura de ferro", "fechadura", 1, 100, 1, 1, "CD 15 para arrombar", { lockDc: 15 }],
    ["[R-DEF-06]", "fechadura-ana", "Fechadura anã", "fechadura", 2, 600, 2, 2, "CD 20 para arrombar", { lockDc: 20 }],
    ["[R-DEF-07]", "selo-de-arcane-lock", "Selo da Tranca Arcana", "fechadura", 2, 1000, 2, 3, "CD 25 para arrombar", { lockDc: 25 }],
    ["[R-DEF-08]", "sinos-e-fios", "Sinos e fios", "alarme", 1, 150, 1, 1, "CD 13 de Percepção para notar", { perceptionDc: 13 }],
    ["[R-DEF-09]", "gansos-de-vigia", "Gansos de vigia", "alarme", 1, 200, 1, 1, "Percepção Passiva 15", { passivePerception: 15 }],
    ["[R-DEF-10]", "circulo-de-alarm", "Círculo de Alarme", "alarme", 2, 800, 2, 1, "Avisa o gerente e o fundador", {}],
    ["[R-DEF-11]", "glyph-of-warding", "Glifo de Proteção", "protecao-arcana", 2, 1200, 3, 2, "5d8 de dano, salvaguarda de Destreza CD 15",
      { damage: "5d8", saveAbility: "dex", saveDc: 15 }],
    ["[R-DEF-12]", "piso-do-silencio-quebrado", "Piso do Silêncio Quebrado", "protecao-arcana", 2, 1500, 3, 1,
      "Anula silêncio e invisibilidade no corredor do cofre", {}],
    ["[R-DEF-13]", "selo-de-ancoragem", "Selo de Ancoragem", "protecao-arcana", 3, 3000, 4, 2,
      "Impede teleporte para dentro do cofre e a partir do interior dele", {}],
    ["[R-DEF-14]", "mastins-de-guarda", "Mastins de guarda", "guardiao", 1, 300, 1, 1, "2 mastins", { count: 2 }],
    ["[R-DEF-15]", "guarda-veterano", "Guarda veterano", "guardiao", 2, 900, 2, 2, "2 veteranos", { count: 2 }],
    ["[R-DEF-16]", "armadura-animada", "Armadura animada", "guardiao", 3, 2500, 3, 2, "2 armaduras animadas", { count: 2 }]
  ];
  it("há exatamente as 12 defesas", () => {
    expect(Object.keys(DEFENSES)).toEqual(rows.map((r) => r[1]));
  });
  for (const [rid, id, name, category, level, cost, rests, security, note, extra] of rows) {
    it(`${rid} ${name}: nível ${level}, ${cost} po, ${rests} desc., Segurança +${security}`, () => {
      const d = DEFENSES[id];
      expect(d).toMatchObject({ name, category, level, cost, buildRests: rests, security, note, ...extra });
      expect(d.notStaffSlot).toBe(category === "guardiao");
    });
  }
  it("[R-DEF-20] categorias, uma fechadura por vez, guardiões fora das vagas, limite +10", () => {
    expect(Object.values(DEFENSE_CATEGORIES).map((c) => [c.id, c.name, c.maxInstalled])).toEqual([
      ["fechadura", "Fechadura", 1], ["alarme", "Alarme", null],
      ["protecao-arcana", "Proteção arcana", null], ["guardiao", "Guardião", null]
    ]);
    expect(SECURITY_RULES).toEqual({
      cap: 10, base: 0, sources: ["material", "defesas", "encantamentos", "guardas", "extraordinarios"],
      usedInRolledAssaults: true, perOpenGuardVacancy: -1, guardiansStackWithStaffGuards: true
    });
    for (const c of Object.values(DEFENSE_CATEGORIES)) {
      expect(NARRATED_STEPS.some((s) => s.id === c.narratedStep && s.defenseCategories.includes(c.id))).toBe(true);
    }
  });
});

// ---------------------------------------------------------------- Assaltos (p.5, p.7)
describe("assaltos", () => {
  it("[R-ASS-02] CD do assalto por nível: 13, 15, 17", () => {
    expect([1, 2, 3].map((n) => LEVELS[n].assaultDc)).toEqual([13, 15, 17]);
  });
  it("[R-ASS-06] perdas: falha 10%, falha por 5+ 25%; grande assalto: CD +2 e 25% em qualquer falha", () => {
    expect(ASSAULT_RULES).toMatchObject({
      roll: "1d20", addsSecurity: true, successLossPct: 0, failLossPct: 0.1, failByLossPct: 0.25, failByMargin: 5,
      great: { dcBonus: 2, failLossPct: 0.25, failByLossPct: 0.25 }, proportionalLoss: true, capitalInBusinessSafe: true
    });
    // Gárgulas: falha por 5+ leva 10% em vez de 25%, mas não no grande assalto (D-301)
    expect(EXTRAORDINARY["gargulas-de-fachada"].effects).toMatchObject({ assaultFailByLossPct: 0.1, notInGreatAssault: true });
  });
  it("[R-ASS-09] d6 de assalto aleatório a cada 7 descansos: faces [1], [1], [1, 2]", () => {
    expect([1, 2, 3].map((n) => LEVELS[n].assaultFaces)).toEqual([[1], [1], [1, 2]]);
    expect(ASSAULT_RULES.randomCheckEveryRests).toBe(7);
    expect(ASSAULT_RULES.randomDie).toBe("1d6");
  });
  it("[R-ASS-14] assalto narrado: 5 etapas na ordem do PDF", () => {
    expect(NARRATED_STEPS.map((s) => [s.order, s.id, s.name])).toEqual([
      [1, "aproximacao", "Aproximação"], [2, "interior", "Interior"], [3, "porta-do-cofre", "Porta do cofre"],
      [4, "cofre", "Cofre"], [5, "fuga", "Fuga"]
    ]);
    expect(NARRATED_STEPS[0].defenseCategories).toEqual(["alarme"]);
    expect(NARRATED_STEPS[1].defenseCategories).toEqual(["guardiao", "protecao-arcana"]);
    expect(NARRATED_STEPS[2]).toMatchObject({ defenseCategories: ["fechadura"], minutesPerAttempt: 1 });
    expect(NARRATED_STEPS[3].usesVault).toBe(true);
    expect(NARRATED_STEPS[4].text).toMatch(/perseguido e recuperado/);
    expect(NARRATED_RULES).toMatchObject({ noSecurityRoll: true, amountTakenByGm: true, recoveryAllowed: true });
  });
});

// ---------------------------------------------------------------- Depósitos (p.5)
describe("depósitos", () => {
  it("[R-DEP-03] depósitos da cidade 2.000/10.000/40.000 e renda 100/500/2.000", () => {
    expect([1, 2, 3].map((n) => [LEVELS[n].cityDeposits, LEVELS[n].tableIncome])).toEqual([
      [2000, 100], [10000, 500], [40000, 2000]
    ]);
    // a tabela mostra a renda com o cofre cheio e um tesoureiro comum (5%)
    for (const n of [1, 2, 3]) expect(LEVELS[n].cityDeposits * DEPOSIT_RULES.baseIncomeRate).toBe(LEVELS[n].tableIncome);
  });
  it("[R-DEP-09] renda 5% (até 8%), ciclo de 7, capital até a metade, pânico de 14 descansos", () => {
    expect(DEPOSIT_RULES).toMatchObject({
      baseIncomeRate: 0.05, maxIncomeRate: 0.08, incomeCycleRests: 7, capitalMaxFraction: 0.5, panicNoIncomeRests: 14,
      upgradeReplacesNotAdds: true, limitedByVaultCapacity: true, debtBlocksIncomeAndCapital: true,
      incomeNotAddedToDeposits: true, founderGoldEarnsNothing: true
    });
    expect(COMPLICATIONS.corrida.severities.grave.effects.depositsNoIncomeRests).toBe(DEPOSIT_RULES.panicNoIncomeRests);
  });
});

// ---------------------------------------------------------------- Clientes (p.5–6)
describe("clientes especiais", () => {
  it("[R-CLI-02] máximo de clientes especiais 1/2/3", () => {
    expect([1, 2, 3].map((n) => LEVELS[n].maxClients)).toEqual([1, 2, 3]);
    expect(CLIENT_RULES.maxByLevel).toEqual({ 1: 1, 2: 2, 3: 3 });
    expect(CLIENT_RULES).toMatchObject({ lowerLevelsAllowed: true, incomeCycleRests: 7, sameRulesAsDeposits: true });
  });
  it("[R-CLI-40] renda extra dos clientes (acima de 5%, 1% por ponto, até +3) e +1 cliente com a Sala de Audiências", () => {
    expect(CLIENT_RULES.extraIncome).toEqual({ aboveRate: 0.05, perPoint: 0.01, maxPoints: 3 });
    expect(CLIENT_RULES.extraIncome.aboveRate).toBe(DEPOSIT_RULES.baseIncomeRate);
    expect(CLIENT_RULES.treasurerDoesNotChangeIncome).toBeUndefined();
    expect(MODULES["sala-de-audiencias"].effect).toEqual({ maxClientsBonus: 1 });
  });

  // [rid, id, nome, nível, depósito, texto do depósito, renda, efeitos]
  const rows = [
    ["[R-CLI-08]", "fundos-do-templo", "Fundos do templo", 1, 500, "500 po", 15, { corridaGraveBecomesMedia: true }],
    ["[R-CLI-09]", "bau-do-aventureiro", "Baú do aventureiro", 1, 800, "800 po", 50, { ownerCanWithdraw: true }],
    ["[R-CLI-10]", "dote-de-uma-noiva", "Dote de uma noiva", 1, 600, "600 po", 40, { notCapital: true, returnByDate: true }],
    ["[R-CLI-11]", "caixa-dos-pescadores", "Caixa dos pescadores", 1, 400, "400 po", 20, { businessTestBonusOncePerBusiness: 2 }],
    ["[R-CLI-12]", "moedas-do-mendigo", "Moedas do mendigo", 1, 300, "300 po", 10, { warnsAssaultOnce: { securityBonus: 3 } }],
    ["[R-CLI-13]", "tesouro-da-guilda", "Tesouro da guilda", 2, 5000, "5.000 po", 200, { advantageOncePer: 15 }],
    ["[R-CLI-14]", "heranca-a-prazo", "Herança a prazo", 2, 5000, "5.000 po", 250, { fullyCapital: true }],
    ["[R-CLI-15]", "reliquia-sob-custodia", "Relíquia sob custódia", 2, 0, "Um item", 150, { itemDeposit: true, extraAssaultFace: true }],
    ["[R-CLI-16]", "ouro-sem-nome", "Ouro sem nome", 2, 5000, "5.000 po", 500, { fiscalSeverityShift: 1, dangerousOwner: true }],
    ["[R-CLI-17]", "companhia-de-bardos", "Companhia de bardos", 2, 2000, "2.000 po", 100, { cancelCorridaOncePer: 15 }],
    ["[R-CLI-18]", "reserva-real", "Reserva real", 3, 40000, "40.000 po", 2400, { crimeIfLost: true }],
    ["[R-CLI-19]", "hoard-de-um-dragao", "Hoard de um dragão", 3, 30000, "30.000 po", 2100, { notCapital: true, lossMultiplier: 2 }],
    ["[R-CLI-20]", "cofre-de-um-arquimago", "Cofre de um arquimago", 3, 15000, "15.000 po", 750, { freeEnchantment: true, freeEnchantmentOutsideLimit: true }],
    ["[R-CLI-21]", "tesouro-de-um-reino-exilado", "Tesouro de um reino exilado", 3, 25000, "25.000 po", 1750, { assaultDcBonus: 2 }],
    ["[R-CLI-22]", "contas-de-um-senhor-dos-nove-infernos", "Contas de um senhor dos Nove Infernos", 3, 20000, "20.000 po", 2000,
      { lossesPaidInFavors: true }]
  ];
  it("há exatamente os 15 clientes (5 por nível)", () => {
    expect(Object.keys(CLIENTS)).toEqual(rows.map((r) => r[1]));
  });
  for (const [rid, id, name, level, deposit, depositText, income, effects] of rows) {
    it(`${rid} ${name}: nível ${level}, depósito ${depositText}, renda ${income} po`, () => {
      const c = CLIENTS[id];
      expect(c).toMatchObject({ id, name, level, deposit, depositText, income });
      expect(c.effects).toEqual(effects);
      expect(c.text.length).toBeGreaterThan(0);
    });
  }
  it("particularidades em texto conferem com o PDF", () => {
    expect(CLIENTS["moedas-do-mendigo"].text).toBe("O mendigo sabe de tudo: uma vez, ele avisa de um assalto, e a Segurança recebe +3");
    expect(CLIENTS["tesouro-de-um-reino-exilado"].text).toBe("Os usurpadores enviam agentes: assaltos têm a CD aumentada em 2");
    expect(CLIENTS["hoard-de-um-dragao"].text).toBe("Não pode ser usado como capital, e o dragão cobra cada moeda perdida em dobro");
    expect(CLIENTS["cofre-de-um-arquimago"].text).toBe("O arquimago concede um encantamento de cofre gratuito, que não conta no limite do cofre, enquanto for cliente");
  });
});

// ---------------------------------------------------------------- Negócios (p.6)
describe("negócios", () => {
  // [rid, id, nome, nível, risco, capital, CD, progresso, lucro, perícia]
  const rows = [
    ["[R-NEG-04]", "penhores", "Penhores", 1, "baixo", 300, 10, 2, 200, "inv"],
    ["[R-NEG-05]", "guarda-de-colheitas", "Guarda de colheitas", 1, "baixo", 400, 11, 2, 230, "sur"],
    ["[R-NEG-06]", "emprestimo-a-artesaos", "Empréstimo a artesãos", 1, "medio", 500, 12, 2, 410, "ins"],
    ["[R-NEG-07]", "reforma-de-uma-taverna", "Reforma de uma taverna", 1, "medio", 700, 13, 3, 710, "per"],
    ["[R-NEG-08]", "aposta-em-um-garimpeiro", "Aposta em um garimpeiro", 1, "alto", 800, 15, 3, 2400, "sur"],
    ["[R-NEG-09]", "mercadoria-sem-procedencia", "Mercadoria sem procedência", 1, "alto", 1000, 16, 3, 2950, "dec"],
    ["[R-NEG-10]", "cambio-de-moedas", "Câmbio de moedas", 2, "baixo", 1000, 12, 2, 600, "inv"],
    ["[R-NEG-11]", "credito-a-guildas", "Crédito a guildas", 2, "baixo", 1500, 13, 3, 1000, "per"],
    ["[R-NEG-12]", "financiamento-de-caravana", "Financiamento de caravana", 2, "medio", 2000, 15, 3, 2100, "ins"],
    ["[R-NEG-13]", "concessao-de-uma-mina", "Concessão de uma mina", 2, "medio", 2500, 16, 3, 2600, "inv"],
    ["[R-NEG-14]", "expedicao-a-ruinas", "Expedição a ruínas", 2, "alto", 3000, 17, 4, 9800, "his"],
    ["[R-NEG-15]", "resgate-de-um-nobre-cativo", "Resgate de um nobre cativo", 2, "alto", 4000, 18, 4, 12200, "per"],
    ["[R-NEG-16]", "hipotecas-de-terras", "Hipotecas de terras", 3, "baixo", 4000, 14, 3, 2600, "inv"],
    ["[R-NEG-17]", "titulos-da-cidade", "Títulos da cidade", 3, "baixo", 5000, 15, 3, 2800, "his"],
    ["[R-NEG-18]", "frota-mercante", "Frota mercante", 3, "medio", 6000, 17, 4, 7000, "inv"],
    ["[R-NEG-19]", "fundacao-de-uma-colonia", "Fundação de uma colônia", 3, "medio", 8000, 18, 4, 8600, "sur"],
    ["[R-NEG-20]", "companhia-de-mercenarios", "Companhia de mercenários", 3, "alto", 10000, 20, 5, 32900, "itm"],
    ["[R-NEG-21]", "emprestimo-a-coroa", "Empréstimo à Coroa", 3, "alto", 15000, 21, 6, 46700, "per"]
  ];
  it("há exatamente os 18 negócios, 6 por nível", () => {
    expect(Object.keys(BUSINESSES)).toEqual(rows.map((r) => r[1]));
    for (const n of [1, 2, 3]) expect(Object.values(BUSINESSES).filter((x) => x.level === n)).toHaveLength(6);
  });
  for (const [rid, id, name, level, risk, capital, dc, progress, profit, skill] of rows) {
    it(`${rid} ${name}: nível ${level}, ${risk}, ${capital} po, CD ${dc}, prog. ${progress}, lucro ${profit} po`, () => {
      const x = BUSINESSES[id];
      expect(x).toEqual({ id, name, level, risk, capital, dc, progress, profit, skill, ability: SKILLS[skill].ability, skillText: SKILLS[skill].text });
    });
  }
  it("[R-NEG-31] perícias do PDF: habilidade, nome em português e abreviação dnd5e", () => {
    expect(["inv", "his", "sur", "ins", "per", "dec", "itm"].map((k) => [k, SKILLS[k].ability, SKILLS[k].text])).toEqual([
      ["inv", "int", "Inteligência (Investigação)"],
      ["his", "int", "Inteligência (História)"],
      ["sur", "wis", "Sabedoria (Sobrevivência)"],
      ["ins", "wis", "Sabedoria (Intuição)"],
      ["per", "cha", "Carisma (Persuasão)"],
      ["dec", "cha", "Carisma (Enganação)"],
      ["itm", "cha", "Carisma (Intimidação)"]
    ]);
  });
  it("[R-B1-01] as 18 perícias do D&D 5.5 com o atributo padrão (abreviações dnd5e), em ordem alfabética", () => {
    expect(Object.values(SKILLS).map((s) => [s.id, s.ability, s.name])).toEqual([
      ["acr", "dex", "Acrobacia"], ["ani", "wis", "Adestrar Animais"], ["arc", "int", "Arcanismo"],
      ["ath", "str", "Atletismo"], ["prf", "cha", "Atuação"], ["dec", "cha", "Enganação"],
      ["ste", "dex", "Furtividade"], ["his", "int", "História"], ["itm", "cha", "Intimidação"],
      ["ins", "wis", "Intuição"], ["inv", "int", "Investigação"], ["med", "wis", "Medicina"],
      ["nat", "int", "Natureza"], ["prc", "wis", "Percepção"], ["per", "cha", "Persuasão"],
      ["slt", "dex", "Prestidigitação"], ["rel", "int", "Religião"], ["sur", "wis", "Sobrevivência"]
    ]);
    for (const s of Object.values(SKILLS)) {
      expect(s.abilityName).toBe(ABILITIES[s.ability].name);
      expect(s.text).toBe(`${s.abilityName} (${s.name})`);
    }
    expect(Object.values(ABILITIES).map((a) => [a.id, a.name, a.short])).toEqual([
      ["str", "Força", "For"], ["dex", "Destreza", "Des"], ["con", "Constituição", "Con"],
      ["int", "Inteligência", "Int"], ["wis", "Sabedoria", "Sab"], ["cha", "Carisma", "Car"]
    ]);
    expect(defaultCatalog().abilities).toBe(ABILITIES);
    expect(defaultCatalog().skills).toBe(SKILLS);
  });
  it("[R-B1-02] negócios do livro usam o atributo padrão da perícia, igual ao texto do PDF", () => {
    for (const x of Object.values(BUSINESSES)) {
      expect(x.ability).toBe(SKILLS[x.skill].ability);
      expect(x.skillText).toBe(checkLabel(x.skill, x.ability));
    }
    expect(BUSINESSES["companhia-de-mercenarios"].skillText).toBe("Carisma (Intimidação)");
  });
  it("[R-B1-03] checkLabel mostra \"Atributo (Perícia)\" com o atributo escolhido; checkKey/checkAbility", () => {
    expect(checkLabel("itm", "int")).toBe("Inteligência (Intimidação)");
    expect(checkLabel("itm")).toBe("Carisma (Intimidação)");
    expect(checkLabel("ath", "xyz")).toBe("Força (Atletismo)");
    expect(checkLabel("xyz", "int")).toBe("xyz");
    expect(checkLabel(undefined)).toBe("");
    expect(checkAbility("itm", "int")).toBe("int");
    expect(checkAbility("itm", null)).toBe("cha");
    expect(checkAbility("xyz")).toBeNull();
    expect(checkKey("itm", "int")).toBe("itm:int");
    expect(checkKey("itm", "cha")).toBe("itm");
    expect(checkKey("itm")).toBe("itm");
    expect(checkKey("xyz", "int")).toBe("xyz");
  });
  it("dados de progresso: igualar a CD = 1; superar por 5+ = 2 (comportamento em F08)", () => {
    expect(BUSINESS_RULES.progressOnMeet).toBe(1);
    expect(BUSINESS_RULES.progressOnBeatBy).toEqual({ margin: 5, progress: 2 });
    expect(BUSINESS_RULES.gmApprovalMayBeRequired).toEqual({ risks: ["alto"], levels: [3] });
  });
});

// ---------------------------------------------------------------- Complicações (p.7)
describe("complicações", () => {
  it("[R-COM-02] gravidade máxima: Baixo leve, Médio média, Alto grave", () => {
    expect(Object.values(RISKS).map((r) => [r.name, r.maxSeverity])).toEqual([["Baixo", "leve"], ["Médio", "media"], ["Alto", "grave"]]);
    expect(SEVERITY_ORDER).toEqual(["leve", "media", "grave"]);
    expect(Object.values(SEVERITIES).map((s) => [s.name, s.order])).toEqual([["Leve", 0], ["Média", 1], ["Grave", 2]]);
  });
  it("[R-COM-05] gravidade pela falha: 1–2 leve, 3–4 média, 5+ grave", () => {
    expect(SEVERITY_BY_FAILURE.map((s) => [s.severity, s.maxFailBy])).toEqual([["leve", 2], ["media", 4], ["grave", null]]);
    const sev = (failBy) => SEVERITY_BY_FAILURE.find((r) => r.maxFailBy === null || failBy <= r.maxFailBy).severity;
    expect([1, 2, 3, 4, 5, 9].map(sev)).toEqual(["leve", "leve", "media", "media", "grave", "grave"]);
    expect(defaultCatalog().severityByFailure).toBe(SEVERITY_BY_FAILURE);
  });
  it("[R-COM-44] só a falha gera complicação; tipo em 1d8; perdas sobre o capital; suspeitos por gravidade", () => {
    expect(COMPLICATION_RULES).toMatchObject({
      onlyOnFailure: true, successNoComplication: true, typeDie: "1d8", lossBase: "capital", lossCapIsCapital: true,
      capByRiskMaxSeverity: true
    });
    expect(COMPLICATION_RULES.successStillGivesProgress).toBeUndefined();
    expect(COMPLICATION_RULES.suspects).toEqual({
      bySeverity: { media: 2, grave: 3 }, level1Always: 2, allIfStaffSmaller: true, chosenByGm: true,
      alwaysMoreThanOne: true, keepWorking: true
    });
  });
  it("a G04 removeu os dados legados da v1.0 (gatilho no sucesso, gravidade pela margem, d6 — D-312)", () => {
    expect(Object.values(RISKS).map((r) => r.triggerMarginBelow)).toEqual([undefined, undefined, undefined]);
    expect(COMPLICATION_RULES.die).toBeUndefined();
  });

  it("d8: 1 Calote, 2 Assalto, 3 Fiscal, 4 Corrida, 5 Revolta, 6 Fraude, 7 Sabotagem, 8 Vazamento", () => {
    expect(COMPLICATION_ORDER.map((id) => [COMPLICATIONS[id].d8, COMPLICATIONS[id].name])).toEqual([
      [1, "Calote"], [2, "Assalto"], [3, "Fiscal"], [4, "Corrida ao balcão"], [5, "Revolta da equipe"], [6, "Fraude"],
      [7, "Sabotagem"], [8, "Vazamento"]
    ]);
    expect(Object.keys(COMPLICATIONS)).toEqual([...COMPLICATION_ORDER]);
  });

  const eff = (id) => SEVERITY_ORDER.map((s) => COMPLICATIONS[id].severities[s].effects);
  it("[R-COM-10] Calote: 3% / 10% / 50% sem lucro", () => {
    expect(eff("calote")).toEqual([{ lossPct: 0.03 }, { lossPct: 0.1 }, { lossPct: 0.5, noProfit: true }]);
  });
  it("[R-COM-11] Assalto: −1 progresso / resolva um assalto / grande assalto e 2 suspeitos (guarda ou escriba)", () => {
    expect(eff("assalto")).toEqual([
      { progressLoss: 1 }, { resolveAssault: true }, { greatAssault: true, suspects: 2, suspectsInclude: ["guarda", "escriba"] }
    ]);
  });
  it("[R-COM-12] Fiscal: 3% / 8% / 20% e perde todo o progresso", () => {
    expect(eff("fiscal")).toEqual([{ lossPct: 0.03 }, { lossPct: 0.08 }, { lossPct: 0.2, loseAllProgress: true }]);
  });
  it("[R-COM-13] Corrida ao balcão: 3% / 6% e desvantagem / 15% e 14 descansos sem renda", () => {
    expect(eff("corrida")).toEqual([
      { lossPct: 0.03 }, { lossPct: 0.06, nextTestDisadvantage: true }, { lossPct: 0.15, depositsNoIncomeRests: 14 }
    ]);
  });
  it("[R-COM-14] Revolta da equipe: folha extra ou −1 progresso / 5% e 1 sem teste / 10% e 3 sem teste", () => {
    expect(eff("revolta")).toEqual([
      { choicePayPayrollOrLoseProgress: true }, { lossPct: 0.05, skipTests: 1 }, { lossPct: 0.1, skipTests: 3 }
    ]);
  });
  it("[R-COM-15] Fraude: uma folha / 10% e 2 suspeitos / 25% e 2 suspeitos incluindo o gerente", () => {
    expect(eff("fraude")).toEqual([
      { lossPayroll: true },
      { lossPct: 0.1, suspects: 2 },
      { lossPct: 0.25, suspects: 2, suspectsInclude: ["gerente"], managerSuspect: true /* legado até a G05 */ }
    ]);
  });
  it("[R-COM-36] Sabotagem: uma folha / 5% e 2 suspeitos / 12%, 3 suspeitos, defesa inutilizada (reparo 1 descanso e metade do custo)", () => {
    expect(eff("sabotagem")).toEqual([
      { lossPayroll: true },
      { lossPct: 0.05, suspects: 2 },
      { lossPct: 0.12, suspects: 3, disableDefense: { chosenBy: "gm", repairRests: 1, repairCostFraction: 0.5 }, noDefenseProgressLossAll: 1 }
    ]);
  });
  it("[R-COM-37] Vazamento: −1 progresso / 6% e 2 suspeitos / 15%, −1 progresso e 3 suspeitos", () => {
    expect(eff("vazamento")).toEqual([
      { progressLoss: 1 }, { lossPct: 0.06, suspects: 2 }, { lossPct: 0.15, progressLoss: 1, suspects: 3 }
    ]);
  });
  it("[R-SUS-18] suspeitos por linha: 2 nas médias, 2 na Fraude grave e no Assalto grave, 3 nas demais graves", () => {
    const withSuspects = [];
    for (const id of COMPLICATION_ORDER) {
      for (const sev of SEVERITY_ORDER) {
        const n = COMPLICATIONS[id].severities[sev].effects.suspects;
        if (n !== undefined) withSuspects.push([id, sev, n]);
      }
    }
    expect(withSuspects).toEqual([
      ["assalto", "grave", 2], ["fraude", "media", 2], ["fraude", "grave", 2],
      ["sabotagem", "media", 2], ["sabotagem", "grave", 3], ["vazamento", "media", 2], ["vazamento", "grave", 3]
    ]);
    // regra geral: médias = 2; graves = 3, exceto Fraude grave e Assalto grave (2)
    for (const [id, sev, n] of withSuspects) {
      const expected = sev === "grave" && ["fraude", "assalto"].includes(id) ? 2 : COMPLICATION_RULES.suspects.bySeverity[sev];
      expect(n).toBe(expected);
    }
  });
  it("textos dos graus conferem com o PDF", () => {
    const t = (id, sev) => COMPLICATIONS[id].severities[sev].text;
    expect(t("calote", "grave")).toBe("O devedor some: perde-se 50%, e o negócio não gera lucro");
    expect(t("assalto", "grave")).toBe("Um bando organizado ataca: resolva um grande assalto (o mesmo teste, com a CD aumentada em 2, e qualquer falha leva 25% do cofre), e dois funcionários passam a ser suspeitos (um deles guarda ou escriba)");
    expect(t("fiscal", "grave")).toBe("Multa de 20%, e o negócio perde todo o progresso");
    expect(t("corrida", "grave")).toBe("Pânico: perde-se 15%, e os depósitos não rendem pelos próximos 14 descansos longos");
    expect(t("revolta", "leve")).toBe("Pague uma folha extra ou perca 1 ponto de progresso");
    expect(t("fraude", "media")).toBe("Um funcionário desvia fundos: perde-se 10%, e dois funcionários passam a ser suspeitos");
    expect(t("fraude", "grave")).toBe("Golpe elaborado: perde-se 25%, e dois funcionários, incluindo o gerente, passam a ser suspeitos");
    expect(t("sabotagem", "leve")).toBe("Uma fechadura emperra: perde-se o valor de uma folha");
    expect(t("sabotagem", "grave")).toBe("Fogo no cofre: perde-se 12%, três funcionários passam a ser suspeitos, e uma defesa escolhida pelo Mestre fica inutilizada até ser reparada (1 descanso longo e metade do custo); sem defesas, cada negócio em andamento perde 1 ponto de progresso");
    expect(t("vazamento", "media")).toBe("Um concorrente se antecipa: perde-se 6%, e dois funcionários passam a ser suspeitos");
    expect(t("vazamento", "grave")).toBe("Um rival sabota o contrato: perde-se 15% e 1 ponto de progresso, e três funcionários passam a ser suspeitos");
  });
});

// ---------------------------------------------------------------- Suspeitos, casos e ecos (p.2, p.7–8)
describe("suspeitos e casos", () => {
  it("[R-SUS-16] regras dos casos: culpado no d6 secreto, nunca culpados, investigar, acusar, desfecho", () => {
    expect(CASE_RULES.culprit).toEqual({
      die: "1d6", secret: true, noCulpritFaces: [1, 2], culpritFaces: [3, 4, 5, 6], chosenByGm: true,
      neverCulprit: ["diabo-contratual", "vampiro-banqueiro"]
    });
    expect(CASE_RULES).toMatchObject({ suspectsKeepWorking: true, autoDiscardMinSuspects: 2 });
    expect(CASE_RULES.investigation).toEqual({
      founderRests: 1, skills: ["inv", "ins"], dcFrom: "level", successRevealsInnocent: true, lastSuspectRevealsTruth: true,
      failByMargin: 5, failByWithCulprit: { culpritFlees: true, opensVacancy: true },
      failByWithoutCulprit: { suspectDemandsExtraPayroll: true }, founderMayAlsoTestBusiness: true
    });
    expect(CASE_RULES.investigation.skills.map((k) => SKILLS[k].text)).toEqual(["Inteligência (Investigação)", "Sabedoria (Intuição)"]);
    // CD da investigação = CD do nível: 13, 15, 17 (iguais às do assalto)
    expect([1, 2, 3].map((n) => LEVELS[n].investigationDc)).toEqual([13, 15, 17]);
    for (const n of [1, 2, 3]) expect(LEVELS[n].investigationDc).toBe(LEVELS[n].assaultDc);
    expect(CASE_RULES.accuse).toEqual({
      accusedLeaves: true, opensVacancy: true, complication: { id: "revolta", severity: "leve" },
      culpritEndsCase: true, innocentCaseContinues: true, noCulpritEndsWithoutRecovery: true
    });
    expect(COMPLICATIONS[CASE_RULES.accuse.complication.id].severities[CASE_RULES.accuse.complication.severity]).toBeDefined();
    expect(CASE_RULES.outcome).toEqual({ recoveryFraction: 0.5, noCulpritNoRecovery: true, noCulpritEchoesStop: true });
    expect(ECHO_RULES).toEqual({
      everyRests: 3, checkDie: "1d6", facesWithCulprit: [1, 2, 3, 4], facesWithoutCulprit: [1, 2], rolledByGm: true, effectDie: "1d6"
    });
  });

  it("[R-SUS-08] tabela de ecos (d6)", () => {
    expect(ECHO_ORDER.map((id) => [ECHOES[id].d6, ECHOES[id].name, ECHOES[id].effects])).toEqual([
      [1, "Pequeno desvio", { lossPayroll: true }],
      [2, "Clima ruim", { nextBusinessTestDisadvantage: true }],
      [3, "Boatos", { lossPct: 0.03, lossBase: "negocio-mais-caro" }],
      [4, "Pedido de demissão", { suspectResigns: true, opensVacancy: true }],
      [5, "Uma pista", { nextInvestigationAdvantage: true }],
      [6, "Nada acontece", {}]
    ]);
    expect(Object.keys(ECHOES)).toEqual([...ECHO_ORDER]);
    expect(ECHOES.boatos.text).toBe("Boatos: perde-se 3% do capital do negócio mais caro");
    expect(ECHOES["pedido-de-demissao"].text).toBe("Um suspeito pede demissão, e a vaga fica aberta");
    expect(ECHOES["clima-ruim"].text).toBe("Clima ruim: o próximo teste de negócio tem desvantagem");
    const c = defaultCatalog();
    expect([c.cases, c.echoRules, c.echoes, c.echoOrder]).toEqual([CASE_RULES, ECHO_RULES, ECHOES, ECHO_ORDER]);
  });
});

// ---------------------------------------------------------------- Módulos (p.8)
describe("módulos", () => {
  const ALL = ["calote", "assalto", "fiscal", "corrida", "revolta", "fraude", "sabotagem", "vazamento"];
  // [rid, id, nome, contra, nível, custo, montagem, item, recarga]
  const rows = [
    ["[R-MOD-03]", "cobradores-de-dividas", "Cobradores de Dívidas", ["calote"], 1, 600, 2, null, 7],
    ["[R-MOD-04]", "mural-dos-procurados", "Mural dos Procurados", ["assalto"], 1, 500, 1, null, 7],
    ["[R-MOD-05]", "salao-dos-funcionarios", "Salão dos Funcionários", ["revolta"], 1, 750, 2, null, 7],
    ["[R-MOD-06]", "corvos-mensageiros", "Corvos Mensageiros", ALL, 1, 500, 2, null, null],
    ["[R-MOD-07]", "contador-juramentado", "Contador Juramentado", ["fiscal"], 2, 1200, 3, null, 7],
    ["[R-MOD-08]", "arauto-da-praca", "Arauto da Praça", ["corrida"], 2, 1000, 2, null, 7],
    ["[R-MOD-09]", "balanca-da-verdade", "Balança da Verdade", ["fraude"], 2, 2000, 3, "Pena de uma esfinge", 7],
    ["[R-MOD-10]", "fundo-da-guilda", "Fundo da Guilda", ALL, 2, 2500, 3, null, 15],
    ["[R-MOD-11]", "selo-draconico", "Selo Dracônico", ["calote", "fiscal"], 3, 3500, 4, "Escama de um dragão adulto", 7],
    ["[R-MOD-12]", "abobada-entre-planos", "Abóbada Entre Planos", ["assalto"], 3, 4000, 5, "Bag of Holding", null],
    ["[R-MOD-25]", "sala-de-audiencias", "Sala de Audiências", [], 2, 2500, 3, null, null],
    ["[R-MOD-26]", "corretor-de-clientes", "Corretor de Clientes", [], 2, 1500, 2, null, 7],
    ["[R-MOD-27]", "sala-de-interrogatorios", "Sala de Interrogatórios", [], 2, 1800, 2, null, 7]
  ];
  it("há exatamente os 13 módulos; recarga padrão 7", () => {
    expect(Object.keys(MODULES)).toEqual(rows.map((r) => r[1]));
    expect(MODULE_RULES).toMatchObject({ defaultRechargeRests: 7, installedOnce: true, onlyLevelRequired: true });
  });
  for (const [rid, id, name, against, level, cost, rests, item, recharge] of rows) {
    it(`${rid} ${name}: nível ${level}, ${cost} po, montagem ${rests}`, () => {
      expect(MODULES[id]).toMatchObject({ name, against, level, cost, buildRests: rests, item, rechargeRests: recharge });
    });
  }
  it("efeitos estruturados dos módulos", () => {
    expect(MODULES["cobradores-de-dividas"].effect).toEqual({ severityShift: -1, excludesSeverities: ["grave"] });
    expect(MODULES["mural-dos-procurados"].effect).toEqual({ rerollAssaultTest: true, ignoreSeverities: ["leve"] });
    for (const id of ["salao-dos-funcionarios", "contador-juramentado", "arauto-da-praca", "balanca-da-verdade", "selo-draconico"]) {
      expect(MODULES[id].effect).toEqual({ ignoreComplication: true });
    }
    expect(MODULES["corvos-mensageiros"].effect).toEqual({ founderRemoteTest: true });
    expect(MODULES["fundo-da-guilda"].effect).toEqual({ lossMultiplier: 0.5 });
    expect(MODULES["abobada-entre-planos"]).toMatchObject({
      effect: { protectedVaultFraction: 0.5 }, consumesItem: true, passive: true
    });
    expect(Object.values(MODULES).filter((m) => m.consumesItem).map((m) => m.id)).toEqual(["abobada-entre-planos"]);
    expect(MODULES["corvos-mensageiros"].againstText).toBe("Qualquer");
    expect(MODULES["selo-draconico"].againstText).toBe("Calote e Fiscal");
  });
  it("[R-MOD-31] [R-MOD-25] [R-MOD-26] [R-MOD-27] escopo: complicações (Qualquer = os 8 tipos), clientes e suspeitos", () => {
    expect(Object.values(MODULES).map((m) => [m.id, m.scope, m.againstText]).slice(10)).toEqual([
      ["sala-de-audiencias", "clientes", "Clientes"],
      ["corretor-de-clientes", "clientes", "Clientes"],
      ["sala-de-interrogatorios", "suspeitos", "Suspeitos"]
    ]);
    expect(Object.values(MODULES).slice(0, 10).every((m) => m.scope === "complicacoes" && m.against.length > 0)).toBe(true);
    expect(MODULES["corvos-mensageiros"].against).toEqual([...COMPLICATION_ORDER]);
    expect(MODULES["fundo-da-guilda"].against).toEqual([...COMPLICATION_ORDER]);
    expect(MODULES["sala-de-audiencias"]).toMatchObject({ passive: true, rechargeRests: null, effect: { maxClientsBonus: 1 } });
    expect(MODULES["corretor-de-clientes"]).toMatchObject({ passive: false, rechargeRests: 7 });
    expect(MODULES["corretor-de-clientes"].effect).toEqual({
      forceClientOffer: {
        levelUpToBank: true, needsSlotAndVaultSpace: true, listFitsVault: true, smallestDie: true, rerollIfOver: true,
        mayRefuse: true, cooldownEvenIfRefused: true, gmApprovalFor: ["reserva-real"]
      }
    });
    expect(CLIENTS[MODULES["corretor-de-clientes"].effect.forceClientOffer.gmApprovalFor[0]]).toBeDefined();
    expect(MODULES["sala-de-interrogatorios"]).toMatchObject({ passive: false, rechargeRests: 7 });
    expect(MODULES["sala-de-interrogatorios"].effect).toEqual({ investigationAdvantage: true, by: ["fundador", "investigador"] });
    expect(MODULES["sala-de-audiencias"].text).toBe("O limite de clientes especiais do banco aumenta em 1.");
    expect(MODULES["sala-de-interrogatorios"].text).toBe("Uma vez a cada 7 descansos longos, o fundador ou o investigador faz um teste de investigação com vantagem.");
    expect(MODULES["corretor-de-clientes"].text).toMatch(/^Uma vez a cada 7 descansos longos, o fundador pode exigir que o Mestre ofereça um cliente especial\..*rolar de novo\.$/);
  });
});

// ---------------------------------------------------------------- Integridade
/** Percorre um valor e devolve os caminhos de objetos não congelados. */
function unfrozen(value, path = "") {
  if (value === null || typeof value !== "object") return [];
  const out = Object.isFrozen(value) ? [] : [path || "(raiz)"];
  for (const [k, v] of Object.entries(value)) out.push(...unfrozen(v, `${path}.${k}`));
  return out;
}

describe("integridade dos dados", () => {
  it("tudo exportado está congelado em profundidade", () => {
    const exported = Object.entries(data).filter(([, v]) => typeof v === "object");
    expect(exported.length).toBeGreaterThan(30);
    for (const [name, v] of exported) expect(unfrozen(v, name)).toEqual([]);
    expect(unfrozen(defaultCatalog())).toEqual([]);
  });

  it("IDs únicos, kebab-case sem acento e iguais à chave do mapa", () => {
    const maps = [ROLES, TIERS, VACANCIES, EXTRAORDINARY, MATERIALS, SIZES, ENCHANTMENTS, DEFENSES, DEFENSE_CATEGORIES,
      CLIENTS, BUSINESSES, RISKS, SEVERITIES, COMPLICATIONS, MODULES, LEVEL_PERKS, DAMAGE_TYPES, ECHOES];
    const all = [];
    for (const m of maps) {
      for (const [key, item] of Object.entries(m)) {
        expect(item.id).toBe(key);
        expect(item.id).toMatch(KEBAB);
        all.push(item.id);
      }
    }
    for (const n of [1, 2, 3]) all.push(LEVELS[n].id);
    // ids de itens compráveis/selecionáveis não se repetem entre catálogos
    const buyables = [EXTRAORDINARY, MATERIALS, ENCHANTMENTS, DEFENSES, CLIENTS, BUSINESSES, MODULES].flatMap((m) => Object.keys(m));
    expect(new Set(buyables).size).toBe(buyables.length);
    expect(all.length).toBeGreaterThan(100);
  });

  it("referências entre tabelas existem", () => {
    for (const x of Object.values(EXTRAORDINARY)) for (const r of x.roles) expect(ROLES[r]).toBeDefined();
    for (const b of Object.values(BUSINESSES)) {
      expect(RISKS[b.risk]).toBeDefined();
      expect(SKILLS[b.skill]).toBeDefined();
    }
    for (const d of Object.values(DEFENSES)) expect(DEFENSE_CATEGORIES[d.category]).toBeDefined();
    for (const m of Object.values(MODULES)) for (const c of m.against) expect(COMPLICATIONS[c]).toBeDefined();
    for (const n of [1, 2, 3]) for (const p of LEVELS[n].perks) expect(LEVEL_PERKS[p].minLevel).toBe(n);
    for (const id of Object.keys(ROLES)) expect(VACANCIES[id]).toBeDefined();
    expect(COMPLICATIONS[VACANCIES["folha-nao-paga"].effects.complication.id]).toBeDefined();
    for (const x of Object.values(EXTRAORDINARY)) {
      for (const b of x.effects.refusesBusinesses ?? []) expect(BUSINESSES[b]).toBeDefined();
      for (const cl of x.effects.refusesClients ?? []) expect(CLIENTS[cl]).toBeDefined();
      for (const ch of x.effects.severityChanges ?? []) {
        expect(COMPLICATIONS[ch.type]).toBeDefined();
        expect([SEVERITIES[ch.from], SEVERITIES[ch.to]].every(Boolean)).toBe(true);
      }
      for (const r of Object.keys(x.byRole ?? {})) expect(x.roles).toContain(r);
    }
    for (const id of CASE_RULES.culprit.neverCulprit) expect(EXTRAORDINARY[id]).toBeDefined();
    for (const c of Object.values(COMPLICATIONS)) {
      for (const sev of Object.values(c.severities)) {
        for (const r of sev.effects.suspectsInclude ?? []) expect(ROLES[r]).toBeDefined();
      }
    }
  });

  it("deepFreeze congela recursivamente e aceita primitivos e objetos já congelados", () => {
    const o = deepFreeze({ a: { b: [1, { c: 2 }] }, n: null });
    expect(unfrozen(o)).toEqual([]);
    expect(deepFreeze(5)).toBe(5);
    expect(deepFreeze(null)).toBeNull();
    const frozen = Object.freeze({ x: 1 });
    expect(deepFreeze(frozen)).toBe(frozen);
  });
});

// ---------------------------------------------------------------- Catálogo e personalizados (D-31)
describe("catálogo", () => {
  it("defaultCatalog expõe os mapas por id e é congelado", () => {
    const c = defaultCatalog();
    expect(Object.isFrozen(c)).toBe(true);
    expect(c.levels).toBe(LEVELS);
    expect(c.roles).toBe(ROLES);
    expect(c.extraordinary).toBe(EXTRAORDINARY);
    expect(c.materials).toBe(MATERIALS);
    expect(c.sizes).toBe(SIZES);
    expect(c.vaultGrid).toBe(VAULT_GRID);
    expect(c.enchantments).toBe(ENCHANTMENTS);
    expect(c.defenses).toBe(DEFENSES);
    expect(c.clients).toBe(CLIENTS);
    expect(c.businesses).toBe(BUSINESSES);
    expect(c.complications).toBe(COMPLICATIONS);
    expect(c.modules).toBe(MODULES);
    expect(c.security.cap).toBe(10);
    expect(c.deposits).toBe(DEPOSIT_RULES);
    expect(c.assault).toBe(ASSAULT_RULES);
    expect(c.narratedSteps).toBe(NARRATED_STEPS);
  });

  const customStaff = { id: "golem-de-ferro", name: "Golem de ferro", roles: ["guarda"], hireCost: 2000, payroll: 0,
    effects: { securityBonus: 2 } };
  const customBusiness = { id: "feira-de-gado", name: "Feira de gado", level: 1, risk: "baixo", capital: 350, dc: 11,
    progress: 2, profit: 210, skill: "sur" };
  const customClient = { id: "cofre-do-ferreiro", name: "Cofre do ferreiro", level: 1, deposit: 450, income: 18 };

  it("[R-EQP-19] [R-EXT-50] [R-NEG-30] [R-CLI-38] mergeCustom junta personalizados sem mutar o catálogo", () => {
    const base = defaultCatalog();
    const merged = mergeCustom(base, { extraordinary: [customStaff], businesses: [customBusiness], clients: [customClient] });
    expect(merged).not.toBe(base);
    expect(Object.isFrozen(merged)).toBe(true);
    expect(unfrozen(merged)).toEqual([]);
    expect(base.extraordinary["golem-de-ferro"]).toBeUndefined();
    expect(EXTRAORDINARY["golem-de-ferro"]).toBeUndefined();
    expect(merged.extraordinary["diabo-contratual"]).toBe(EXTRAORDINARY["diabo-contratual"]);
    expect(merged.extraordinary["golem-de-ferro"]).toEqual({
      id: "golem-de-ferro", name: "Golem de ferro", roles: ["guarda"], hireCost: 2000, hireText: "2000 po",
      payroll: 0, payrollText: "sem folha", perUnit: false, advantageText: "", priceText: "",
      effects: { securityBonus: 2 }, custom: true
    });
    expect(merged.businesses["feira-de-gado"]).toEqual({ ...customBusiness, ability: "wis", skillText: "Sabedoria (Sobrevivência)", custom: true });
    expect(merged.clients["cofre-do-ferreiro"]).toEqual({
      ...customClient, depositText: "450 po", text: "", effects: {}, custom: true
    });
    expect(merged.materials).toBe(base.materials);
    // a entrada personalizada não é congelada nem alterada
    expect(Object.isFrozen(customStaff)).toBe(false);
    expect(customStaff.custom).toBeUndefined();
  });

  it("[R-EQP-19] personalizado sem custo em ouro e com folha; substituir personalizado existente", () => {
    const a = mergeCustom(defaultCatalog(), { extraordinary: [{ id: "espirito", name: "Espírito", roles: ["escriba"], payroll: 10 }] });
    expect(a.extraordinary.espirito).toMatchObject({ hireCost: null, hireText: "", payroll: 10, payrollText: "10 po" });
    const b = mergeCustom(a, { extraordinary: [{ id: "espirito", name: "Espírito velho", roles: ["escriba"] }] });
    expect(b.extraordinary.espirito).toMatchObject({ name: "Espírito velho", payroll: 0 });
    expect(a.extraordinary.espirito.name).toBe("Espírito");
  });

  it("[R-EQP-19] mergeCustom sem personalizados devolve cópia equivalente", () => {
    const base = defaultCatalog();
    for (const custom of [undefined, {}, null, { businesses: null }]) {
      const m = mergeCustom(base, custom);
      expect(m).not.toBe(base);
      expect(m.businesses).toBe(base.businesses);
    }
  });

  it("[R-B1-02] [R-B1-04] negócio personalizado com atributo escolhido: texto \"Atributo (Perícia)\" recalculado", () => {
    const m = mergeCustom(defaultCatalog(), { businesses: [
      { ...customBusiness, skill: "itm", ability: "int", skillText: "texto velho" },
      { ...customBusiness, id: "corrida", skill: "ath", ability: null }
    ] });
    expect(m.businesses["feira-de-gado"]).toMatchObject({ skill: "itm", ability: "int", skillText: "Inteligência (Intimidação)", custom: true });
    expect(m.businesses.corrida).toMatchObject({ skill: "ath", ability: "str", skillText: "Força (Atletismo)" });
  });

  const bad = [
    ["lista não é array", { clients: { id: "x" } }, "CUSTOM_INVALID"],
    ["item não é objeto", { clients: ["x"] }, "CUSTOM_INVALID"],
    ["item nulo", { businesses: [null] }, "CUSTOM_INVALID"],
    ["id com acento", { clients: [{ ...customClient, id: "cofre-do-ferreiro-ç" }] }, "CUSTOM_INVALID"],
    ["id ausente", { clients: [{ ...customClient, id: undefined }] }, "CUSTOM_INVALID"],
    ["nome vazio", { clients: [{ ...customClient, name: "  " }] }, "CUSTOM_INVALID"],
    ["nome ausente", { clients: [{ ...customClient, name: undefined }] }, "CUSTOM_INVALID"],
    ["id do PDF", { businesses: [{ ...customBusiness, id: "penhores" }] }, "CUSTOM_ID_CONFLICT"],
    ["função inválida", { extraordinary: [{ ...customStaff, roles: ["cozinheiro"] }] }, "CUSTOM_INVALID"],
    ["id de extraordinário novo do PDF", { extraordinary: [{ ...customStaff, id: "anjo-contador" }] }, "CUSTOM_ID_CONFLICT"],
    ["funções vazias", { extraordinary: [{ ...customStaff, roles: [] }] }, "CUSTOM_INVALID"],
    ["funções ausentes", { extraordinary: [{ ...customStaff, roles: undefined }] }, "CUSTOM_INVALID"],
    ["função herdada de Object", { extraordinary: [{ ...customStaff, roles: ["toString"] }] }, "CUSTOM_INVALID"],
    ["custo negativo", { extraordinary: [{ ...customStaff, hireCost: -1 }] }, "CUSTOM_INVALID"],
    ["folha texto", { extraordinary: [{ ...customStaff, payroll: "10" }] }, "CUSTOM_INVALID"],
    ["nível 4", { businesses: [{ ...customBusiness, level: 4 }] }, "CUSTOM_INVALID"],
    ["risco inválido", { businesses: [{ ...customBusiness, risk: "extremo" }] }, "CUSTOM_INVALID"],
    ["capital inválido", { businesses: [{ ...customBusiness, capital: Number.NaN }] }, "CUSTOM_INVALID"],
    ["CD ausente", { businesses: [{ ...customBusiness, dc: undefined }] }, "CUSTOM_INVALID"],
    ["lucro negativo", { businesses: [{ ...customBusiness, profit: -5 }] }, "CUSTOM_INVALID"],
    ["progresso 0", { businesses: [{ ...customBusiness, progress: 0 }] }, "CUSTOM_INVALID"],
    ["progresso fracionário", { businesses: [{ ...customBusiness, progress: 1.5 }] }, "CUSTOM_INVALID"],
    ["perícia inválida", { businesses: [{ ...customBusiness, skill: "xyz" }] }, "CUSTOM_INVALID"],
    ["[R-B1-04] atributo inválido", { businesses: [{ ...customBusiness, ability: "sorte" }] }, "CUSTOM_INVALID"],
    ["[R-B1-04] atributo herdado de Object", { businesses: [{ ...customBusiness, ability: "toString" }] }, "CUSTOM_INVALID"],
    ["cliente nível 0", { clients: [{ ...customClient, level: 0 }] }, "CUSTOM_INVALID"],
    ["depósito negativo", { clients: [{ ...customClient, deposit: -1 }] }, "CUSTOM_INVALID"],
    ["renda ausente", { clients: [{ ...customClient, income: undefined }] }, "CUSTOM_INVALID"],
    ["id de cliente do PDF", { clients: [{ ...customClient, id: "reserva-real" }] }, "CUSTOM_ID_CONFLICT"],
    ["id de extraordinário do PDF", { extraordinary: [{ ...customStaff, id: "bruxa" }] }, "CUSTOM_ID_CONFLICT"]
  ];
  for (const [label, custom, code] of bad) {
    it(`[R-EQP-19] mergeCustom recusa: ${label} (${code})`, () => {
      let err;
      try { mergeCustom(defaultCatalog(), custom); } catch (e) { err = e; }
      expect(err?.name).toBe("RuleError");
      expect(err.code).toBe(code);
      expect(err.message.length).toBeGreaterThan(0);
    });
  }
});
