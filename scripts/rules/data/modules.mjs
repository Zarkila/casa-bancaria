/**
 * Módulos (13). Fonte (v1.1): `A Casa Bancaria2.pdf` p.8 ("Módulos": "existem para lidar com complicações e
 * com clientes especiais"). Novos na v1.1: Sala de Audiências, Corretor de Clientes, Sala de Interrogatórios.
 *
 * MODULE_RULES: independentes; exigem só o nível; instalados uma única vez; recarga padrão 7 descansos.
 * MODULES[id]: name, scope ("complicacoes" | "clientes" | "suspeitos"), against (ids de complicações;
 *   "Qualquer" = todas as 8; vazio para clientes/suspeitos), againstText, level, cost (po),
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
 *     maxClientsBonus ..................... soma ao limite de clientes especiais (Sala de Audiências: +1)
 *     forceClientOffer .................... o fundador exige que o Mestre ofereça um cliente especial:
 *                                           {levelUpToBank, needsSlotAndVaultSpace, listFitsVault, smallestDie
 *                                           (d4, d6, d8...), rerollIfOver, mayRefuse, cooldownEvenIfRefused,
 *                                           gmApprovalFor (ids que ainda dependem do Mestre; se sair, pode rolar
 *                                           de novo)}
 *     investigationAdvantage .............. o fundador ou o investigador faz um teste de investigação com
 *                                           vantagem (`by`: quem pode usar)
 */
import { deepFreeze } from "./freeze.mjs";

const ALL = ["calote", "assalto", "fiscal", "corrida", "revolta", "fraude", "sabotagem", "vazamento"];

export const MODULE_RULES = deepFreeze({
  independent: true,
  onlyLevelRequired: true,
  installedOnce: true,
  defaultRechargeRests: 7
});

export const MODULES = deepFreeze({
  "cobradores-de-dividas": {
    id: "cobradores-de-dividas",
    scope: "complicacoes",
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
    scope: "complicacoes",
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
    scope: "complicacoes",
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
    scope: "complicacoes",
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
    scope: "complicacoes",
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
    scope: "complicacoes",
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
    scope: "complicacoes",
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
    scope: "complicacoes",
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
    scope: "complicacoes",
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
    scope: "complicacoes",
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
  },
  "sala-de-audiencias": {
    id: "sala-de-audiencias",
    scope: "clientes",
    name: "Sala de Audiências",
    against: [],
    againstText: "Clientes",
    level: 2,
    cost: 2500,
    buildRests: 3,
    item: null,
    consumesItem: false,
    rechargeRests: null,
    passive: true,
    effect: { maxClientsBonus: 1 },
    text: "O limite de clientes especiais do banco aumenta em 1."
  },
  "corretor-de-clientes": {
    id: "corretor-de-clientes",
    scope: "clientes",
    name: "Corretor de Clientes",
    against: [],
    againstText: "Clientes",
    level: 2,
    cost: 1500,
    buildRests: 2,
    item: null,
    consumesItem: false,
    rechargeRests: 7,
    passive: false,
    effect: {
      forceClientOffer: {
        levelUpToBank: true,
        needsSlotAndVaultSpace: true,
        listFitsVault: true,
        smallestDie: true,
        rerollIfOver: true,
        mayRefuse: true,
        cooldownEvenIfRefused: true,
        gmApprovalFor: ["reserva-real"]
      }
    },
    text: "Uma vez a cada 7 descansos longos, o fundador pode exigir que o Mestre ofereça um cliente especial. Ele escolhe o nível do cliente (igual ou inferior ao do banco) e precisa ter vaga e espaço no cofre. Liste os clientes desse nível cujo depósito caiba no cofre, role o menor dado que cubra a lista (d4, d6, d8...) e repita se o resultado passar do tamanho dela. O resultado é o cliente que o Mestre deve oferecer. O fundador pode recusá-lo, sem custo, mas o módulo só pode ser usado de novo depois de 7 descansos longos. A Reserva real ainda depende da aprovação do Mestre; se ela sair, o Mestre pode mandar rolar de novo."
  },
  "sala-de-interrogatorios": {
    id: "sala-de-interrogatorios",
    scope: "suspeitos",
    name: "Sala de Interrogatórios",
    against: [],
    againstText: "Suspeitos",
    level: 2,
    cost: 1800,
    buildRests: 2,
    item: null,
    consumesItem: false,
    rechargeRests: 7,
    passive: false,
    effect: { investigationAdvantage: true, by: ["fundador", "investigador"] },
    text: "Uma vez a cada 7 descansos longos, o fundador ou o investigador faz um teste de investigação com vantagem."
  }
});
