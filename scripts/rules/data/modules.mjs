/**
 * Módulos anti-complicação (10). Fonte: PDF p.6 ("Módulos").
 *
 * MODULE_RULES: independentes; exigem só o nível; instalados uma única vez; recarga padrão 7 descansos.
 * MODULES[id]: name, against (ids de complicações; "Qualquer" = todas), againstText, level, cost (po),
 *   buildRests, item (item exigido, texto) ou null, consumesItem, rechargeRests (descansos entre usos;
 *   null = sem limite de usos), passive (efeito permanente, sem uso), effect (estruturado), text.
 *   Chaves de effect:
 *     severityShift + excludesSeverities .. reduz a gravidade em N graus, exceto nas gravidades listadas
 *                                           (Cobradores: leve reduzida = ignorada — D-40)
 *     rerollAssaultTest ................... pode rolar novamente um teste de assalto
 *     ignoreSeverities .................... gravidades que podem ser ignoradas (Mural: Assalto leve)
 *     ignoreComplication .................. ignora uma complicação de um dos tipos de `against`
 *     founderRemoteTest ................... o fundador testa à distância com o próprio bônus
 *     lossMultiplier ...................... multiplica a perda em ouro (Fundo: 0,5)
 *     protectedVaultFraction .............. fração do conteúdo do cofre fora do alcance de assaltos
 */
import { deepFreeze } from "./freeze.mjs";

const ALL = ["calote", "assalto", "fiscal", "corrida", "revolta", "fraude"];

export const MODULE_RULES = deepFreeze({
  independent: true,
  onlyLevelRequired: true,
  installedOnce: true,
  defaultRechargeRests: 7
});

export const MODULES = deepFreeze({
  "cobradores-de-dividas": {
    id: "cobradores-de-dividas",
    name: "Cobradores de Dívidas",
    against: ["calote"],
    againstText: "Calote",
    level: 1,
    cost: 600,
    buildRests: 2,
    item: null,
    consumesItem: false,
    rechargeRests: 7,
    passive: false,
    effect: { severityShift: -1, excludesSeverities: ["grave"] },
    text: "Reduza a gravidade de um Calote em um grau; um Calote leve é ignorado. Não afeta um Calote grave."
  },
  "mural-dos-procurados": {
    id: "mural-dos-procurados",
    name: "Mural dos Procurados",
    against: ["assalto"],
    againstText: "Assalto",
    level: 1,
    cost: 500,
    buildRests: 1,
    item: null,
    consumesItem: false,
    rechargeRests: 7,
    passive: false,
    effect: { rerollAssaultTest: true, ignoreSeverities: ["leve"] },
    text: "Role novamente um teste de assalto ou ignore um Assalto leve."
  },
  "salao-dos-funcionarios": {
    id: "salao-dos-funcionarios",
    name: "Salão dos Funcionários",
    against: ["revolta"],
    againstText: "Revolta",
    level: 1,
    cost: 750,
    buildRests: 2,
    item: null,
    consumesItem: false,
    rechargeRests: 7,
    passive: false,
    effect: { ignoreComplication: true },
    text: "Ignore uma Revolta da equipe."
  },
  "corvos-mensageiros": {
    id: "corvos-mensageiros",
    name: "Corvos Mensageiros",
    against: ALL,
    againstText: "Qualquer",
    level: 1,
    cost: 500,
    buildRests: 2,
    item: null,
    consumesItem: false,
    rechargeRests: null,
    passive: false,
    effect: { founderRemoteTest: true },
    text: "O fundador pode testar à distância, com o próprio bônus. Sem limite de usos."
  },
  "contador-juramentado": {
    id: "contador-juramentado",
    name: "Contador Juramentado",
    against: ["fiscal"],
    againstText: "Fiscal",
    level: 2,
    cost: 1200,
    buildRests: 3,
    item: null,
    consumesItem: false,
    rechargeRests: 7,
    passive: false,
    effect: { ignoreComplication: true },
    text: "Ignore um Fiscal da Coroa."
  },
  "arauto-da-praca": {
    id: "arauto-da-praca",
    name: "Arauto da Praça",
    against: ["corrida"],
    againstText: "Corrida",
    level: 2,
    cost: 1000,
    buildRests: 2,
    item: null,
    consumesItem: false,
    rechargeRests: 7,
    passive: false,
    effect: { ignoreComplication: true },
    text: "Ignore uma Corrida ao balcão."
  },
  "balanca-da-verdade": {
    id: "balanca-da-verdade",
    name: "Balança da Verdade",
    against: ["fraude"],
    againstText: "Fraude",
    level: 2,
    cost: 2000,
    buildRests: 3,
    item: "Pena de uma esfinge",
    consumesItem: false,
    rechargeRests: 7,
    passive: false,
    effect: { ignoreComplication: true },
    text: "Ignore uma Fraude."
  },
  "fundo-da-guilda": {
    id: "fundo-da-guilda",
    name: "Fundo da Guilda",
    against: ALL,
    againstText: "Qualquer",
    level: 2,
    cost: 2500,
    buildRests: 3,
    item: null,
    consumesItem: false,
    rechargeRests: 15,
    passive: false,
    effect: { lossMultiplier: 0.5 },
    text: "Uma vez a cada 15 descansos longos, reduza à metade a perda em ouro de qualquer complicação."
  },
  "selo-draconico": {
    id: "selo-draconico",
    name: "Selo Dracônico",
    against: ["calote", "fiscal"],
    againstText: "Calote e Fiscal",
    level: 3,
    cost: 3500,
    buildRests: 4,
    item: "Escama de um dragão adulto",
    consumesItem: false,
    rechargeRests: 7,
    passive: false,
    effect: { ignoreComplication: true },
    text: "Poucos ousam enganar quem o ostenta. Ignore um Calote ou um Fiscal da Coroa."
  },
  "abobada-entre-planos": {
    id: "abobada-entre-planos",
    name: "Abóbada Entre Planos",
    against: ["assalto"],
    againstText: "Assalto",
    level: 3,
    cost: 4000,
    buildRests: 5,
    item: "Bag of Holding",
    consumesItem: true,
    rechargeRests: null,
    passive: true,
    effect: { protectedVaultFraction: 0.5 },
    text: "A Bag of Holding é consumida. Metade do conteúdo do cofre fica guardada fora do plano: assaltos calculam suas perdas apenas sobre o restante. Sem limite de usos."
  }
});
