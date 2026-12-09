/**
 * Funcionários extraordinários (20). Fonte (v1.1): `A Casa Bancaria2.pdf` p.2–3 ("Funcionários
 * extraordinários", "Regras dos extraordinários").
 * Cada um ocupa uma vaga e SUBSTITUI o benefício da categoria da função (EXTRAORDINARY_RULES). Aumentos de
 * renda em porcentagem somam à base de 5% até 8% (DEPOSIT_RULES.baseIncomeRate/maxIncomeRate).
 *
 * Campos de EXTRAORDINARY[id]:
 *   id, name, roles ............ funções que pode ocupar (ids de ROLES)
 *   hireCost ................... custo de contratação em po, ou null quando não é ouro
 *   hireText ................... texto da contratação ("Um contrato assinado", "100 po cada"...)
 *   payroll, payrollText ....... folha por negócio em po (0 = "sem folha")
 *   perUnit .................... true = preço por unidade (Esqueletos: "100 po cada")
 *   advantageText, priceText ... textos de Vantagem e Preço do PDF
 *   effects .................... efeitos estruturados (abaixo)
 *   byRole ..................... (opcional, D-313) efeitos que só valem numa função: {função: efeitos}. Hoje só o
 *                                Modron (escriba: ignora Fraude e Fiscal à metade; tesoureiro: renda 7%).
 *                                `effects` traz a união, para o código da v1.0 (ver "LEGADO" abaixo).
 *
 * Chaves de efeito (todas opcionais):
 *   managerBonus ............ bônus nos testes de negócio quando ocupa a vaga de gerente
 *   ignoreDisadvantage ...... ignora desvantagem nos testes de negócio
 *   advantageOncePer ........ uma vez a cada N descansos longos, vantagem em um teste (Esfinge: 7)
 *   refusesDishonest ........ recusa negócios desonestos (lista em refusesBusinesses)
 *   refusesBusinesses ....... ids de negócios que o banco não aceita com ele
 *   refusesClients .......... ids de clientes especiais que o banco não aceita com ele
 *   favorOnGrave ............ cobra um favor em toda complicação grave; recusar encerra o contrato e
 *                              cancela o negócio (D-43)
 *   severityChanges ......... mudanças de gravidade por tipo: [{type, from, to}] (ex.: Calote grave → média;
 *                              Corrida média → grave). Valem só para aquele grau.
 *   panicRests .............. a Corrida ao balcão grave (pânico) dura N descansos (Vampiro: 28)
 *   neverCulprit ............ nunca é o culpado de um caso de suspeitos (Diabo, Vampiro)
 *   depositIncomeBonus ...... soma à taxa de renda dos depósitos (0,02 = +2%; total até 8% — regras)
 *   incomeRate .............. taxa base de renda quando ocupa a vaga de tesoureiro (D-111)
 *   calotSeverityShift ...... −1 = Calote um grau menos grave
 *   fraudSeverityShift ...... −1 = Fraude um grau menos grave
 *   ignoreFraud ............. ignora complicações de Fraude
 *   refusesHighRisk ......... banco não aceita negócios de risco alto
 *   fiscalLossReduction ..... fração de redução das perdas do Fiscal (0,5 = metade)
 *   calotLossReduction ...... fração de redução das perdas de Calote
 *   fraudLossReduction ...... fração de redução das perdas de Fraude
 *   sabotageLossReduction ... fração de redução das perdas de Sabotagem
 *   onBusinessStartD6 ....... ao iniciar negócio, rola d6: {faces, firstTestDisadvantage?, complication?, text}
 *   ignoreFiscalUpTo ........ ignora Fiscal até esta gravidade ("media" = leve e média)
 *   cannotLeaveBuilding ..... lembrete: não sai do prédio
 *   profitCutPct ............ fração do lucro de cada negócio retida pela criatura
 *   businessTestBonus ....... soma aos testes de negócio
 *   sentimentalObjectOn ..... gravidades em que cobra um objeto de valor sentimental (Bruxa: média e grave)
 *   securityBonus ........... bônus de Segurança (entre guardas extraordinários vale só o maior)
 *   protectsOnlyCleanMoney .. lembrete: só protege dinheiro de origem limpa
 *   protectedVaultFraction .. fração do conteúdo do cofre a salvo de ladrões (soma com a Abóbada — D-45)
 *   onDiscovered ............ consequência se descobertos: {complication: {id, severity}}
 *   ignoreAssaultOncePer .... {severity, everyRests}: ignora uma complicação de Assalto desse grau
 *   rerollAssaultOncePer .... uma vez a cada N descansos, refaz uma rolagem de assalto
 *   countsAsSingleGuard ..... ocupa uma única vaga de guarda
 *   requiresLevel ........... nível mínimo do banco
 *   requiresGate ............ lembrete: exige portão à sua altura
 *   noPursuitOutside ........ lembrete: não persegue ladrões fora do prédio
 *   assaultFailByLossPct .... assalto falho por 5 ou mais leva esta fração (Gárgulas: 10% em vez de 25%)
 *   notInGreatAssault ....... o efeito acima não vale no grande assalto (D-301)
 *   watchesSuspect .......... vigia um suspeito por vez: ele não pode fugir e o eco de pedido de demissão
 *                              não o atinge
 *   scaresClientsD6 ......... ao receber um cliente especial, rola d6: {faces}; com essas faces ele vai embora
 *   investigationBonus ...... bônus nos testes de investigação (investigador extraordinário)
 *   clueOnOpen .............. ao abrir um caso, o Mestre dá uma pista vaga (função ou traço); sem culpado,
 *                              a pista é inconclusiva
 *   discardInnocentOncePerCase uma vez por caso, descarta um suspeito inocente
 *   costPerSolvedCase ....... po cobrados por caso resolvido (despesas de disfarce)
 *   askCulpritOncePerCase ... uma vez por caso, o fundador pergunta se um suspeito é o culpado (resposta
 *                              verdadeira), limitado por visionsOncePer
 *   visionsOncePer .......... só tem visões uma vez a cada N descansos longos
 *
 * LEGADO v1.0 (D-312; lido pelo código antigo até a etapa indicada; a regra nova está na chave nova ao lado):
 *   sentimentalObjectPerBusiness (Bruxa; a G04 já usa sentimentalObjectOn nas complicações, mas
 *   scripts/rules/business.mjs — G03 — ainda lê esta chave ao iniciar negócio; sai quando aquele trecho sair) ·
 *   effects.ignoreFraud/fiscalLossReduction/incomeRate do Modron (G03/G04 passam a ler byRole).
 */
import { deepFreeze } from "./freeze.mjs";

export const EXTRAORDINARY_RULES = deepFreeze({
  occupiesSlot: true,
  replacesRoleBenefit: true,
  ownCategory: true,
  alwaysApplyAdvantage: true,
  priceAndPayrollAlwaysApply: true,
  lowestTierOnlyAmongNormal: true,
  guardSecurityOnlyHighest: true,
  eachKeepsOwnEffect: true,
  differentRolesStack: true,
  autoDiscardMinSuspects: 2,
  acquiredBy: "Encontrado em aventura ou conjurado a critério do Mestre",
  customAllowed: true,
  text: "Os funcionários extraordinários não pertencem a nenhuma categoria (Comum, Experiente ou Mestre): têm categoria própria, e seu benefício substitui o da categoria da função, em vez de somar a ele. O preço, a folha e as restrições sempre valem. A regra da categoria mais baixa vale só entre funcionários normais: um extraordinário não é afetado por ela nem a afeta. Entre guardas extraordinários, conta apenas o maior bônus de Segurança, e cada um mantém o seu efeito próprio. Efeitos de funções diferentes somam, e um aumento de renda em porcentagem soma à renda base de 5%, até o máximo de 8%."
});

const DISHONEST_SPHINX = ["mercadoria-sem-procedencia", "companhia-de-mercenarios"];

export const EXTRAORDINARY = deepFreeze({
  "diabo-contratual": {
    id: "diabo-contratual",
    name: "Diabo contratual",
    roles: ["gerente"],
    hireCost: null,
    hireText: "Um contrato assinado",
    payroll: 100,
    payrollText: "100 po",
    perUnit: false,
    advantageText: "Bônus +9 e um Calote grave se torna médio",
    priceText: "Em toda complicação grave, o diabo cobra um favor. Recusar encerra o contrato e cancela o negócio",
    effects: {
      managerBonus: 9,
      severityChanges: [{ type: "calote", from: "grave", to: "media" }],
      favorOnGrave: true,
      neverCulprit: true
    }
  },
  "esfinge-aposentada": {
    id: "esfinge-aposentada",
    name: "Esfinge aposentada",
    roles: ["gerente"],
    hireCost: null,
    hireText: "Responder a um enigma",
    payroll: 150,
    payrollText: "150 po",
    perUnit: false,
    advantageText: "Bônus +8, ignora desvantagem nos testes e, uma vez a cada 7 descansos longos, tem vantagem em um teste",
    priceText: "Recusa negócios desonestos (Mercadoria sem procedência e Companhia de mercenários)",
    effects: {
      managerBonus: 8,
      ignoreDisadvantage: true,
      advantageOncePer: 7,
      refusesDishonest: true,
      refusesBusinesses: DISHONEST_SPHINX
    }
  },
  "vampiro-banqueiro": {
    id: "vampiro-banqueiro",
    name: "Vampiro banqueiro",
    roles: ["gerente"],
    hireCost: 2000,
    hireText: "2.000 po",
    payroll: 120,
    payrollText: "120 po",
    perUnit: false,
    advantageText: "Bônus +8, +2% na renda dos depósitos e Calote um grau menos grave",
    priceText: "Os boatos pioram a Corrida ao balcão: a média se torna grave, e a grave dura 28 descansos longos",
    effects: {
      managerBonus: 8,
      depositIncomeBonus: 0.02,
      calotSeverityShift: -1,
      severityChanges: [{ type: "corrida", from: "media", to: "grave" }],
      panicRests: 28,
      neverCulprit: true
    }
  },
  "modron-contador": {
    id: "modron-contador",
    name: "Modron contador",
    roles: ["escriba", "tesoureiro"],
    hireCost: 2000,
    hireText: "2.000 po",
    payroll: 0,
    payrollText: "sem folha",
    perUnit: false,
    advantageText: "Como escriba, ignora Fraude e reduz as perdas com o Fiscal à metade; como tesoureiro, renda de 7%",
    priceText: "Segue as regras à risca: o banco não aceita negócios de risco alto",
    effects: { refusesHighRisk: true, ignoreFraud: true, fiscalLossReduction: 0.5, incomeRate: 0.07 },
    byRole: {
      escriba: { ignoreFraud: true, fiscalLossReduction: 0.5 },
      tesoureiro: { incomeRate: 0.07 }
    }
  },
  "diabrete-arquivista": {
    id: "diabrete-arquivista",
    name: "Diabrete arquivista",
    roles: ["escriba"],
    hireCost: 800,
    hireText: "800 po",
    payroll: 30,
    payrollText: "30 po",
    perUnit: false,
    advantageText: "Perdas com o Fiscal reduzidas à metade",
    priceText: "Ao iniciar um negócio, role um d6: com 1, ele vendeu um segredo do banco, e o primeiro teste tem desvantagem",
    effects: {
      fiscalLossReduction: 0.5,
      onBusinessStartD6: {
        faces: [1],
        firstTestDisadvantage: true,
        text: "Ele vendeu um segredo do banco, e o primeiro teste tem desvantagem"
      }
    }
  },
  "fantasma-do-antigo-notario": {
    id: "fantasma-do-antigo-notario",
    name: "Fantasma do antigo notário",
    roles: ["escriba"],
    hireCost: null,
    hireText: "Resolver seu assunto pendente",
    payroll: 0,
    payrollText: "sem folha",
    perUnit: false,
    advantageText: "Ignora complicações leves e médias do Fiscal",
    priceText: "Não pode sair do prédio",
    effects: { ignoreFiscalUpTo: "media", cannotLeaveBuilding: true }
  },
  "dragonete-avaliador": {
    id: "dragonete-avaliador",
    name: "Dragonete avaliador",
    roles: ["avaliador"],
    hireCost: 1500,
    hireText: "1.500 po",
    payroll: 80,
    payrollText: "80 po",
    perUnit: false,
    advantageText: "Ignora Fraude e reduz Calote à metade",
    priceText: "Guarda para si 3% do lucro de cada negócio",
    effects: { ignoreFraud: true, calotLossReduction: 0.5, profitCutPct: 0.03 }
  },
  "automato-das-lentes": {
    id: "automato-das-lentes",
    name: "Automato das lentes",
    roles: ["avaliador"],
    hireCost: 1000,
    hireText: "1.000 po",
    payroll: 90,
    payrollText: "90 po",
    perUnit: false,
    advantageText: "Fraude um grau menos grave e +1 nos testes de negócio",
    priceText: "Apenas a folha elevada",
    effects: { fraudSeverityShift: -1, businessTestBonus: 1 }
  },
  bruxa: {
    id: "bruxa",
    name: "Bruxa",
    roles: ["avaliador"],
    hireCost: 500,
    hireText: "500 po",
    payroll: 40,
    payrollText: "40 po",
    perUnit: false,
    advantageText: "Calote um grau menos grave",
    priceText: "Cobra um objeto de valor sentimental em toda complicação média ou grave",
    effects: { calotSeverityShift: -1, sentimentalObjectOn: ["media", "grave"], sentimentalObjectPerBusiness: true }
  },
  "dao-contador-de-gemas": {
    id: "dao-contador-de-gemas",
    name: "Dao contador de gemas",
    roles: ["tesoureiro"],
    hireCost: 3000,
    hireText: "3.000 po",
    payroll: 100,
    payrollText: "100 po",
    perUnit: false,
    advantageText: "+3% na renda dos depósitos",
    priceText: "Retém 5% do lucro de cada negócio",
    effects: { incomeRate: 0.05, depositIncomeBonus: 0.03, profitCutPct: 0.05 }
  },
  "naga-guardia": {
    id: "naga-guardia",
    name: "Naga guardiã",
    roles: ["tesoureiro"],
    hireCost: 2500,
    hireText: "2.500 po",
    payroll: 90,
    payrollText: "90 po",
    perUnit: false,
    advantageText: "+1% na renda dos depósitos e Segurança +1",
    priceText: "Só protege dinheiro de origem limpa",
    effects: { incomeRate: 0.05, depositIncomeBonus: 0.01, securityBonus: 1, protectsOnlyCleanMoney: true }
  },
  "mimico-domesticado": {
    id: "mimico-domesticado",
    name: "Mímico domesticado",
    roles: ["tesoureiro"],
    hireCost: 1200,
    hireText: "1.200 po",
    payroll: 20,
    payrollText: "20 po em carne",
    perUnit: false,
    advantageText: "Um quarto do conteúdo do cofre fica a salvo de ladrões",
    priceText: "Ao iniciar um negócio, role um d6: com 1, ele morde um cliente, e ocorre uma Corrida ao balcão leve",
    effects: {
      incomeRate: 0.05,
      protectedVaultFraction: 0.25,
      onBusinessStartD6: {
        faces: [1],
        complication: { id: "corrida", severity: "leve" },
        text: "Ele morde um cliente, e ocorre uma Corrida ao balcão leve"
      }
    }
  },
  "anjo-contador": {
    id: "anjo-contador",
    name: "Anjo contador",
    roles: ["tesoureiro"],
    hireCost: 3000,
    hireText: "3.000 po",
    payroll: 90,
    payrollText: "90 po",
    perUnit: false,
    advantageText: "+1% na renda dos depósitos; as perdas de Fraude e Sabotagem caem à metade",
    priceText: "Recusa clientes e negócios de origem duvidosa: Ouro sem nome, Contas de um senhor dos Nove Infernos e Mercadoria sem procedência",
    effects: {
      incomeRate: 0.05, // D-314: 5% + 1% = 6%
      depositIncomeBonus: 0.01,
      fraudLossReduction: 0.5,
      sabotageLossReduction: 0.5,
      refusesClients: ["ouro-sem-nome", "contas-de-um-senhor-dos-nove-infernos"],
      refusesBusinesses: ["mercadoria-sem-procedencia"]
    }
  },
  "esqueletos-vigias": {
    id: "esqueletos-vigias",
    name: "Esqueletos vigias",
    roles: ["guarda"],
    hireCost: 100,
    hireText: "100 po cada",
    payroll: 0,
    payrollText: "sem folha",
    perUnit: true,
    advantageText: "Segurança +1, sem descanso nem suborno; uma vez a cada 7 descansos longos, ignora um Assalto leve",
    priceText: "Se descobertos, ocorre uma Corrida ao balcão média",
    effects: {
      securityBonus: 1,
      ignoreAssaultOncePer: { severity: "leve", everyRests: 7 },
      onDiscovered: { complication: { id: "corrida", severity: "media" } }
    }
  },
  "ogro-porteiro": {
    id: "ogro-porteiro",
    name: "Ogro porteiro",
    roles: ["guarda"],
    hireCost: 3000,
    hireText: "3.000 po",
    payroll: 100,
    payrollText: "100 po",
    perUnit: false,
    advantageText: "Segurança +3; conta como um único guarda; uma vez a cada 7 descansos longos, refaz uma rolagem de assalto",
    priceText: "Exige o nível 3 e um portão à sua altura",
    effects: {
      securityBonus: 3,
      countsAsSingleGuard: true,
      rerollAssaultOncePer: 7,
      requiresLevel: 3,
      requiresGate: true
    }
  },
  "gargulas-de-fachada": {
    id: "gargulas-de-fachada",
    name: "Gárgulas de fachada",
    roles: ["guarda"],
    hireCost: 1500,
    hireText: "1.500 po",
    payroll: 0,
    payrollText: "sem folha",
    perUnit: false,
    advantageText: "Segurança +2, nunca dormem; um assalto falho por 5 ou mais leva 10% do cofre, em vez de 25%",
    priceText: "Não perseguem ladrões fora do prédio",
    effects: { securityBonus: 2, assaultFailByLossPct: 0.1, notInGreatAssault: true, noPursuitOutside: true }
  },
  "sentinela-de-olhos-multiplos": {
    id: "sentinela-de-olhos-multiplos",
    name: "Sentinela de olhos múltiplos",
    roles: ["guarda"],
    hireCost: 2500,
    hireText: "2.500 po",
    payroll: 0,
    payrollText: "sem folha",
    perUnit: false,
    advantageText: "Segurança +2. Um suspeito sob vigilância não pode fugir, e o eco de pedido de demissão não o atinge",
    priceText: "Vigia um suspeito por vez e assusta clientes: ao receber um cliente especial, role um d6, e com 1 ele vai embora",
    effects: { securityBonus: 2, watchesSuspect: true, scaresClientsD6: { faces: [1] } }
  },
  "sabujo-espectral": {
    id: "sabujo-espectral",
    name: "Sabujo espectral",
    roles: ["investigador"],
    hireCost: 600,
    hireText: "600 po",
    payroll: 25,
    payrollText: "25 po em carne",
    perUnit: false,
    advantageText: "Bônus +5. Ao abrir um caso, o Mestre dá uma pista vaga sobre o culpado (uma função ou um traço dele); se não houver culpado, a pista é inconclusiva",
    priceText: "Assusta clientes: ao receber um cliente especial, role um d6, e com 1 ele vai embora",
    effects: { investigationBonus: 5, clueOnOpen: true, scaresClientsD6: { faces: [1] } }
  },
  "doppelganger-infiltrado": {
    id: "doppelganger-infiltrado",
    name: "Doppelgänger infiltrado",
    roles: ["investigador"],
    hireCost: 1500,
    hireText: "1.500 po",
    payroll: 60,
    payrollText: "60 po",
    perUnit: false,
    advantageText: "Bônus +5. Uma vez por caso, descarta um suspeito inocente",
    priceText: "Cobra 100 po de despesas de disfarce por caso resolvido",
    effects: { investigationBonus: 5, discardInnocentOncePerCase: true, costPerSolvedCase: 100 }
  },
  "oraculo-cego": {
    id: "oraculo-cego",
    name: "Oráculo cego",
    roles: ["investigador"],
    hireCost: 2000,
    hireText: "2.000 po",
    payroll: 80,
    payrollText: "80 po",
    perUnit: false,
    advantageText: "Bônus +4. Uma vez por caso, o fundador pergunta se um suspeito específico é o culpado, e a resposta é verdadeira",
    priceText: "Só pode ter visões uma vez a cada 15 descansos longos",
    effects: { investigationBonus: 4, askCulpritOncePerCase: true, visionsOncePer: 15 }
  }
});
