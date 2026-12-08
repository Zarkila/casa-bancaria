/**
 * Níveis do banco e regras gerais de fundação.
 * Fonte: PDF p.1 ("Requisitos", "Como montar o banco", "Níveis e equipe", "Equipe exigida"),
 * p.4 ("Assaltos": CD e d6; "Depósitos": tabela; "Clientes especiais": máximo por nível).
 *
 * LEVELS[n] (n = 1..3):
 *   id, level, name ............ identificação ("casa-de-cambio", 1, "Casa de Câmbio")
 *   cost, costText ............. custo em po (níveis 2 e 3: custo da AMPLIAÇÃO a partir do anterior)
 *   buildRests ................. montagem em descansos longos
 *   requiredStaff .............. vagas exigidas por função {gerente, escriba, avaliador, tesoureiro, guarda}
 *   cityDeposits ............... depósitos da cidade (po) quando o nível fica pronto (não somam entre níveis)
 *   tableIncome ................ renda da tabela a cada 7 descansos (cofre cheio, tesoureiro comum)
 *   assaultDc .................. CD do assalto (1d20 + Segurança)
 *   assaultFaces ............... faces do d6 (a cada 7 descansos) que causam assalto aleatório
 *   maxClients ................. máximo de clientes especiais
 *   maxBusinesses .............. máximo de negócios simultâneos
 *   businessesMustDiffer ....... true = negócios simultâneos precisam ser diferentes
 *   includedVault .............. cofre incluso no custo do nível ({material, size}) ou null
 *   perks ...................... ids de LEVEL_PERKS que o nível INTRODUZ (cumulativas — D-110)
 *   text ....................... texto do PDF sobre o nível
 *
 * LEVEL_PERKS[id]: minLevel, name, maxAmount (po), everyRests, + flags, text.
 * BANK_RULES: regras gerais de fundação (requisitos e montagem).
 */
import { deepFreeze } from "./freeze.mjs";

export const LEVELS = deepFreeze({
  1: {
    id: "casa-de-cambio",
    level: 1,
    name: "Casa de Câmbio",
    cost: 4000,
    costText: "4.000 po",
    buildRests: 5,
    requiredStaff: { gerente: 1, escriba: 1, avaliador: 0, tesoureiro: 0, guarda: 1 },
    cityDeposits: 2000,
    tableIncome: 100,
    assaultDc: 13,
    assaultFaces: [1],
    maxClients: 1,
    maxBusinesses: 1,
    businessesMustDiffer: false,
    includedVault: { material: "carvalho-reforcado", size: "arca" },
    perks: [],
    text: "Inclui uma arca de carvalho. O fundador e seus aliados podem guardar moedas e gemas no cofre."
  },
  2: {
    id: "casa-bancaria",
    level: 2,
    name: "Casa Bancária",
    cost: 6500,
    costText: "+6.500 po",
    buildRests: 7,
    requiredStaff: { gerente: 1, escriba: 1, avaliador: 1, tesoureiro: 0, guarda: 3 },
    cityDeposits: 10000,
    tableIncome: 500,
    assaultDc: 15,
    assaultFaces: [1],
    maxClients: 2,
    maxBusinesses: 1,
    businessesMustDiffer: false,
    includedVault: null,
    perks: ["carta-de-credito"],
    text: "Uma vez a cada 7 descansos longos, o fundador pode emitir uma carta de crédito de até 1.000 po, descontada do próprio saldo."
  },
  3: {
    id: "grande-banco",
    level: 3,
    name: "Grande Banco",
    cost: 13000,
    costText: "+13.000 po",
    buildRests: 10,
    requiredStaff: { gerente: 1, escriba: 3, avaliador: 1, tesoureiro: 1, guarda: 6 },
    cityDeposits: 40000,
    tableIncome: 2000,
    assaultDc: 17,
    assaultFaces: [1, 2],
    maxClients: 3,
    maxBusinesses: 2,
    businessesMustDiffer: true,
    includedVault: null,
    perks: ["saque-alem-do-saldo"],
    text: "Permite dois negócios diferentes ao mesmo tempo. Uma vez a cada 15 descansos longos, o fundador pode sacar até 3.000 po além do saldo, quitados com os próximos lucros."
  }
});

export const LEVEL_PERKS = deepFreeze({
  "carta-de-credito": {
    id: "carta-de-credito",
    name: "Carta de crédito",
    minLevel: 2,
    maxAmount: 1000,
    everyRests: 7,
    fromOwnBalance: true,
    text: "Uma vez a cada 7 descansos longos, o fundador pode emitir uma carta de crédito de até 1.000 po, descontada do próprio saldo."
  },
  "saque-alem-do-saldo": {
    id: "saque-alem-do-saldo",
    name: "Saque além do saldo",
    minLevel: 3,
    maxAmount: 3000,
    everyRests: 15,
    repaidFromNextProfits: true,
    text: "Uma vez a cada 15 descansos longos, o fundador pode sacar até 3.000 po além do saldo, quitados com os próximos lucros."
  }
});

export const BANK_RULES = deepFreeze({
  requiresGold: true,
  requiresAuthorization: true,
  authorizationText: "Obter autorização da autoridade local (senhor, conselho ou guilda) em um povoado com comércio regular.",
  timeUnit: "descanso longo",
  progressWhileAway: true,
  oneBankPerCharacter: true,
  alliesMayShareCosts: true,
  pieces: ["nivel", "cofre", "defesas", "modulos"],
  requiredPieces: ["nivel", "cofre"],
  levelRequiresPrevious: true,
  levelCostIncludesCommonStaff: true,
  operatesDuringUpgrade: true,
  maxLevel: 3
});
