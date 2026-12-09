/**
 * Clientes especiais (5 por nível). Fonte (v1.1): `A Casa Bancaria2.pdf` p.5 ("Clientes especiais", tabela de
 * nível 1) e p.6 (tabelas de nível 2–3).
 *
 * CLIENT_RULES: maxByLevel (1/2/3; +1 com o módulo Sala de Audiências — MODULES[...].effect.maxClientsBonus),
 *   lowerLevelsAllowed, addsToCityDeposits, mustFitVault, incomeCycleRests, sameRulesAsDeposits,
 *   incomeProportionalToStored (D-193), extraIncome: os pontos percentuais que o tesoureiro e os
 *   extraordinários somam acima de `aboveRate` (5%) valem para os clientes: cada ponto aumenta a renda do
 *   cliente em `perPoint` (1%) do depósito dele, até `maxPoints` (+3). Substitui a D-49.
 * CLIENTS[id]: name, level, deposit (po; 0 quando é um item), depositText, income (po a cada 7 descansos),
 *   text (particularidade do PDF), effects (estruturados). Chaves de effects:
 *     corridaGraveBecomesMedia ........ Corrida ao balcão grave vira média
 *     ownerCanWithdraw ................ o dono pode sacar tudo sem aviso (botão)
 *     notCapital ...................... não pode ser usado como capital
 *     returnByDate .................... precisa ser devolvido numa data (lembrete)
 *     businessTestBonusOncePerBusiness  bônus em UM teste por negócio (+2)
 *     warnsAssaultOnce ................ uma única vez: {securityBonus: 3} contra um assalto (limite +10 — D-47)
 *     advantageOncePer ................ vantagem em um teste, uma vez a cada N descansos
 *     fullyCapital .................... pode ser usado inteiro como capital
 *     itemDeposit ..................... o depósito é um item (valor 0 — D-16)
 *     extraAssaultFace ................ +1 face no d6 de assalto aleatório
 *     fiscalSeverityShift ............. +1 = Fiscal um grau mais grave
 *     dangerousOwner .................. lembrete: o dono é perigoso
 *     cancelCorridaOncePer ............ anula uma Corrida ao balcão a cada N descansos
 *     crimeIfLost ..................... lembrete: perdê-la é crime contra a Coroa
 *     lossMultiplier .................. perdas deste depósito cobradas multiplicadas (dragão: 2)
 *     freeEnchantment ................. um encantamento de cofre grátis enquanto for cliente
 *     freeEnchantmentOutsideLimit ..... esse encantamento não conta no limite do cofre (substitui D-51/D-140)
 *     assaultDcBonus .................. soma na CD dos assaltos
 *     lossesPaidInFavors .............. perdas cobradas em favores, a critério do Mestre
 */
import { deepFreeze } from "./freeze.mjs";

export const CLIENT_RULES = deepFreeze({
  maxByLevel: { 1: 1, 2: 2, 3: 3 },
  gmPresents: true,
  founderDecides: true,
  lowerLevelsAllowed: true,
  addsToCityDeposits: true,
  mustFitVault: true,
  incomeCycleRests: 7,
  sameRulesAsDeposits: true,
  incomeProportionalToStored: true,
  extraIncome: { aboveRate: 0.05, perPoint: 0.01, maxPoints: 3 }
});

export const CLIENTS = deepFreeze({
  "fundos-do-templo": {
    id: "fundos-do-templo",
    name: "Fundos do templo",
    level: 1,
    deposit: 500,
    depositText: "500 po",
    income: 15,
    text: "Uma Corrida ao balcão grave se torna média",
    effects: { corridaGraveBecomesMedia: true }
  },
  "bau-do-aventureiro": {
    id: "bau-do-aventureiro",
    name: "Baú do aventureiro",
    level: 1,
    deposit: 800,
    depositText: "800 po",
    income: 50,
    text: "O dono pode sacar tudo sem aviso",
    effects: { ownerCanWithdraw: true }
  },
  "dote-de-uma-noiva": {
    id: "dote-de-uma-noiva",
    name: "Dote de uma noiva",
    level: 1,
    deposit: 600,
    depositText: "600 po",
    income: 40,
    text: "Não pode ser usado como capital, e precisa ser devolvido na data do casamento",
    effects: { notCapital: true, returnByDate: true }
  },
  "caixa-dos-pescadores": {
    id: "caixa-dos-pescadores",
    name: "Caixa dos pescadores",
    level: 1,
    deposit: 400,
    depositText: "400 po",
    income: 20,
    text: "A cada negócio, um favor da doca concede +2 em um teste",
    effects: { businessTestBonusOncePerBusiness: 2 }
  },
  "moedas-do-mendigo": {
    id: "moedas-do-mendigo",
    name: "Moedas do mendigo",
    level: 1,
    deposit: 300,
    depositText: "300 po",
    income: 10,
    text: "O mendigo sabe de tudo: uma vez, ele avisa de um assalto, e a Segurança recebe +3",
    effects: { warnsAssaultOnce: { securityBonus: 3 } }
  },
  "tesouro-da-guilda": {
    id: "tesouro-da-guilda",
    name: "Tesouro da guilda",
    level: 2,
    deposit: 5000,
    depositText: "5.000 po",
    income: 200,
    text: "Uma vez a cada 15 descansos longos, a guilda concede vantagem em um teste",
    effects: { advantageOncePer: 15 }
  },
  "heranca-a-prazo": {
    id: "heranca-a-prazo",
    name: "Herança a prazo",
    level: 2,
    deposit: 5000,
    depositText: "5.000 po",
    income: 250,
    text: "Pode ser usada inteira como capital",
    effects: { fullyCapital: true }
  },
  "reliquia-sob-custodia": {
    id: "reliquia-sob-custodia",
    name: "Relíquia sob custódia",
    level: 2,
    deposit: 0,
    depositText: "Um item",
    income: 150,
    text: "Assaltos aleatórios ocorrem também em um resultado a mais no d6",
    effects: { itemDeposit: true, extraAssaultFace: true }
  },
  "ouro-sem-nome": {
    id: "ouro-sem-nome",
    name: "Ouro sem nome",
    level: 2,
    deposit: 5000,
    depositText: "5.000 po",
    income: 500,
    text: "Complicações com o Fiscal ficam um grau mais graves, e o dono é perigoso",
    effects: { fiscalSeverityShift: 1, dangerousOwner: true }
  },
  "companhia-de-bardos": {
    id: "companhia-de-bardos",
    name: "Companhia de bardos",
    level: 2,
    deposit: 2000,
    depositText: "2.000 po",
    income: 100,
    text: "As canções anulam uma Corrida ao balcão a cada 15 descansos longos",
    effects: { cancelCorridaOncePer: 15 }
  },
  "reserva-real": {
    id: "reserva-real",
    name: "Reserva real",
    level: 3,
    deposit: 40000,
    depositText: "40.000 po",
    income: 2400,
    text: "Perdê-la é crime contra a Coroa",
    effects: { crimeIfLost: true }
  },
  "hoard-de-um-dragao": {
    id: "hoard-de-um-dragao",
    name: "Hoard de um dragão",
    level: 3,
    deposit: 30000,
    depositText: "30.000 po",
    income: 2100,
    text: "Não pode ser usado como capital, e o dragão cobra cada moeda perdida em dobro",
    effects: { notCapital: true, lossMultiplier: 2 }
  },
  "cofre-de-um-arquimago": {
    id: "cofre-de-um-arquimago",
    name: "Cofre de um arquimago",
    level: 3,
    deposit: 15000,
    depositText: "15.000 po",
    income: 750,
    text: "O arquimago concede um encantamento de cofre gratuito, que não conta no limite do cofre, enquanto for cliente",
    effects: { freeEnchantment: true, freeEnchantmentOutsideLimit: true }
  },
  "tesouro-de-um-reino-exilado": {
    id: "tesouro-de-um-reino-exilado",
    name: "Tesouro de um reino exilado",
    level: 3,
    deposit: 25000,
    depositText: "25.000 po",
    income: 1750,
    text: "Os usurpadores enviam agentes: assaltos têm a CD aumentada em 2",
    effects: { assaultDcBonus: 2 }
  },
  "contas-de-um-senhor-dos-nove-infernos": {
    id: "contas-de-um-senhor-dos-nove-infernos",
    name: "Contas de um senhor dos Nove Infernos",
    level: 3,
    deposit: 20000,
    depositText: "20.000 po",
    income: 2000,
    text: "Qualquer perda é cobrada em favores, a critério do Mestre",
    effects: { lossesPaidInFavors: true }
  }
});
