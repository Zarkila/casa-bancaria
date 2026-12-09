/**
 * Funções da equipe, salários, benefícios, contratação e vagas abertas.
 * Fonte (v1.1): `A Casa Bancaria2.pdf` p.1 ("Equipe exigida", "Salários", "Funções") e p.2 ("Tesoureiro",
 * "Guarda", "Investigador", "Investigador (opcional)", "Falta de funcionários").
 *
 * TIERS[id]: id, name, order (0 = Comum, 1 = Experiente, 2 = Mestre — "mais baixa" = menor order).
 * ROLES[id]: id, name, description, optional (true = fora da equipe exigida: investigador),
 *   salary {comum, experiente, mestre} (po por funcionário, por negócio),
 *   benefits {tier: efeitos}, benefitText {tier: texto}. Chaves de efeito dos benefícios:
 *     managerBonus ........ bônus do gerente nos testes de negócio
 *     fiscalLossReduction . fração de redução das perdas do Fiscal (0,25 = um quarto)
 *     calotLossReduction .. fração de redução das perdas de Calote
 *     fraudLossReduction .. fração de redução das perdas de Fraude
 *     incomeRate .......... taxa de renda dos depósitos (0,05 = 5%)
 *     securityBonus ....... bônus de Segurança (conta para o limite +10; um só por função, não por guarda)
 *     investigationBonus .. bônus do investigador nos testes de investigação dos casos
 *     discardInnocentOnOpen  ao abrir um caso, o Mestre descarta de imediato um suspeito inocente
 *                            (descartes automáticos nunca deixam menos de 2 suspeitos — CASE_RULES)
 *     failByFiveAsFail .... uma falha por 5 ou mais na investigação conta como falha comum
 * ROLE_ORDER: ordem de exibição das funções.
 * HIRING_RULES: contratação/promoção/reposição. optionalRoles/investigatorHire: o investigador não é
 *   exigido; contratar Comum 100 po/1 descanso, Experiente 300 po/2, Mestre 600 po/5 (= 10× o salário e os
 *   prazos de procura/reposição da regra geral). investigatorEachRest: ao fim de cada descanso longo testa
 *   sozinho cada caso em aberto (não gasta o descanso do fundador; sucessos de ambos contam; suspeito não
 *   investiga o próprio caso).
 * VACANCIES[id]: consequência de vaga aberta (efeitos estruturados + text). Chaves:
 *     noBusinessTests, unlessFounderPresent, businessTestDisadvantage, calotSeverityShift,
 *     fraudSeverityShift, depositsNoIncome, depositsNotCapital, securityPerVacancy,
 *     noNewBusiness, complication {id, severity}, casesOnlyByFounder (vaga de investigador: os casos só
 *     avançam pelas investigações do fundador).
 */
import { deepFreeze } from "./freeze.mjs";

export const TIERS = deepFreeze({
  comum: { id: "comum", name: "Comum", order: 0 },
  experiente: { id: "experiente", name: "Experiente", order: 1 },
  mestre: { id: "mestre", name: "Mestre", order: 2 }
});

export const ROLE_ORDER = deepFreeze(["gerente", "escriba", "avaliador", "tesoureiro", "guarda", "investigador"]);

export const ROLES = deepFreeze({
  gerente: {
    id: "gerente",
    name: "Gerente",
    description: "Faz os testes de negócio",
    salary: { comum: 15, experiente: 50, mestre: 120 },
    benefits: { comum: { managerBonus: 4 }, experiente: { managerBonus: 6 }, mestre: { managerBonus: 8 } },
    benefitText: { comum: "Bônus +4", experiente: "Bônus +6", mestre: "Bônus +8" }
  },
  escriba: {
    id: "escriba",
    name: "Escriba",
    description: "Cuida dos livros e das licenças",
    salary: { comum: 5, experiente: 15, mestre: 30 },
    benefits: {
      comum: { fiscalLossReduction: 0 },
      experiente: { fiscalLossReduction: 0.25 },
      mestre: { fiscalLossReduction: 0.5 }
    },
    benefitText: {
      comum: "Sem bônus",
      experiente: "Perdas com o Fiscal reduzidas em um quarto",
      mestre: "Perdas com o Fiscal reduzidas à metade"
    }
  },
  avaliador: {
    id: "avaliador",
    name: "Avaliador",
    description: "Examina garantias e moedas",
    salary: { comum: 10, experiente: 30, mestre: 60 },
    benefits: {
      comum: { calotLossReduction: 0, fraudLossReduction: 0 },
      experiente: { calotLossReduction: 0.25, fraudLossReduction: 0.25 },
      mestre: { calotLossReduction: 0.5, fraudLossReduction: 0.5 }
    },
    benefitText: {
      comum: "Sem bônus",
      experiente: "Perdas com Calote e Fraude reduzidas em um quarto",
      mestre: "Perdas com Calote e Fraude reduzidas à metade"
    }
  },
  tesoureiro: {
    id: "tesoureiro",
    name: "Tesoureiro",
    description: "Administra os depósitos",
    salary: { comum: 30, experiente: 60, mestre: 120 },
    benefits: { comum: { incomeRate: 0.05 }, experiente: { incomeRate: 0.06 }, mestre: { incomeRate: 0.07 } },
    benefitText: { comum: "Renda de 5%", experiente: "Renda de 6%", mestre: "Renda de 7%" }
  },
  guarda: {
    id: "guarda",
    name: "Guarda",
    description: "Protege o prédio e o cofre",
    salary: { comum: 5, experiente: 10, mestre: 25 },
    benefits: { comum: { securityBonus: 0 }, experiente: { securityBonus: 1 }, mestre: { securityBonus: 2 } },
    benefitText: { comum: "Segurança +0", experiente: "Segurança +1", mestre: "Segurança +2" }
  },
  investigador: {
    id: "investigador",
    name: "Investigador",
    description: "Investiga os casos em aberto",
    optional: true,
    salary: { comum: 10, experiente: 30, mestre: 60 },
    benefits: {
      comum: { investigationBonus: 3 },
      experiente: { investigationBonus: 5, discardInnocentOnOpen: true },
      mestre: { investigationBonus: 7, discardInnocentOnOpen: true, failByFiveAsFail: true }
    },
    benefitText: {
      comum: "Bônus +3",
      experiente: "Bônus +5; ao abrir um caso, o Mestre descarta de imediato um suspeito inocente",
      mestre: "Bônus +7; descarta um inocente como o Experiente, e uma falha por 5 ou mais conta como falha comum"
    }
  }
});

export const HIRING_RULES = deepFreeze({
  levelIncludesCommonStaff: true,
  hireCostMultiplier: 10,
  searchRests: { experiente: 2, mestre: 5 },
  replaceCommon: { costMultiplier: 10, rests: 1 },
  minBankLevel: { gerente: { mestre: 2 } },
  recommendedManagerTier: { 2: "experiente", 3: "mestre" },
  lowestTierApplies: true,
  extraStaffAllowed: true,
  commonWorksUntilPromotionArrives: true,
  guardSecurityCountsTowardCap: true,
  guardSecurityOnePerRole: true,
  optionalRoles: ["investigador"],
  investigatorHire: {
    comum: { cost: 100, rests: 1 },
    experiente: { cost: 300, rests: 2 },
    mestre: { cost: 600, rests: 5 }
  },
  investigatorEachRest: {
    testsEachOpenCase: true,
    usesFounderRest: false,
    successesOfBothCount: true,
    suspectCannotInvestigateOwnCase: true,
    bonusAddsToTests: true
  },
  text: "Contratar um funcionário Experiente ou Mestre custa dez vezes o salário dele e leva 2 ou 5 descansos longos de procura, respectivamente. Recomenda-se um gerente Experiente no nível 2 e um Mestre no nível 3, pois as CDs dos negócios consideram esses bônus. Um gerente Mestre só aceita trabalhar em um banco de nível 2 ou superior."
});

export const VACANCY_CAUSES = deepFreeze([
  { id: "morte", name: "Morreu" },
  { id: "prisao", name: "Foi preso" },
  { id: "saida", name: "Foi embora" }
]);

export const VACANCIES = deepFreeze({
  gerente: {
    id: "gerente",
    name: "Gerente",
    effects: { noBusinessTests: true, unlessFounderPresent: true },
    text: "Nenhum teste de negócio, a menos que o fundador esteja presente"
  },
  escriba: {
    id: "escriba",
    name: "Escriba",
    effects: { businessTestDisadvantage: true },
    text: "Desvantagem nos testes de negócio"
  },
  avaliador: {
    id: "avaliador",
    name: "Avaliador",
    effects: { calotSeverityShift: 1, fraudSeverityShift: 1 },
    text: "Calote e Fraude são um grau mais graves"
  },
  tesoureiro: {
    id: "tesoureiro",
    name: "Tesoureiro",
    effects: { depositsNoIncome: true, depositsNotCapital: true },
    text: "Os depósitos não rendem nem podem ser usados como capital"
  },
  guarda: {
    id: "guarda",
    name: "Guarda",
    effects: { securityPerVacancy: -1 },
    text: "Segurança −1 por vaga"
  },
  "folha-nao-paga": {
    id: "folha-nao-paga",
    name: "Folha não paga",
    effects: { noNewBusiness: true, complication: { id: "revolta", severity: "media" } },
    text: "Nenhum negócio novo, e ocorre uma Revolta da equipe média"
  },
  investigador: {
    id: "investigador",
    name: "Investigador",
    effects: { casesOnlyByFounder: true },
    text: "Os casos só avançam pelas investigações do fundador"
  }
});
