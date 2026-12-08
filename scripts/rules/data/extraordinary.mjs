/**
 * Funcionários extraordinários (15). Fonte: PDF p.2–3 ("Funcionários extraordinários").
 * Cada um ocupa uma vaga e SUBSTITUI o benefício da função (EXTRAORDINARY_RULES).
 *
 * Campos de EXTRAORDINARY[id]:
 *   id, name, roles ............ funções que pode ocupar (ids de ROLES)
 *   hireCost ................... custo de contratação em po, ou null quando não é ouro
 *   hireText ................... texto da contratação ("Um contrato assinado", "100 po cada"...)
 *   payroll, payrollText ....... folha por negócio em po (0 = "sem folha")
 *   perUnit .................... true = preço e efeito por unidade (Esqueletos: cada um ocupa uma vaga — D-25)
 *   advantageText, priceText ... textos de Vantagem e Preço do PDF
 *   effects .................... efeitos estruturados usados pelo motor (abaixo)
 *
 * Chaves de efeito (todas opcionais):
 *   managerBonus ............ bônus nos testes de negócio quando ocupa a vaga de gerente
 *   ignoreDisadvantage ...... ignora desvantagem nos testes de negócio
 *   refusesDishonest ........ banco não aceita negócios desonestos (D-28)
 *   favorOnGrave ............ cobra um favor em toda complicação grave; recusar encerra o contrato e
 *                              cancela o negócio (D-43)
 *   depositIncomeBonus ...... soma à taxa de renda dos depósitos (0,01 = +1%)
 *   incomeRate .............. taxa base de renda quando ocupa a vaga de tesoureiro (D-27, D-111)
 *   corridaSeverityShift .... +1 = toda Corrida ao balcão um grau mais grave
 *   ignoreFraud ............. ignora complicações de Fraude
 *   ignoreBookErrors ........ "erros nos livros" — sem efeito mecânico próprio (D-112)
 *   refusesHighRisk ......... banco não aceita negócios de risco alto
 *   fiscalLossReduction ..... fração de redução das perdas do Fiscal (0,5 = metade)
 *   onBusinessStartD6 ....... ao iniciar negócio, rola d6: {faces, firstTestDisadvantage?, complication?, text}
 *   ignoreFiscalUpTo ........ ignora Fiscal até esta gravidade ("media" = leve e média)
 *   cannotLeaveBuilding ..... lembrete: não sai do prédio
 *   calotLossReduction ...... fração de redução das perdas de Calote
 *   profitCutPct ............ fração do lucro de cada negócio retida pela criatura
 *   fraudSeverityShift ...... −1 = Fraude um grau menos grave
 *   businessTestBonus ....... soma aos testes de negócio
 *   calotSeverityShift ...... −1 = Calote um grau menos grave
 *   sentimentalObjectPerBusiness lembrete: cobra um objeto de valor sentimental por negócio
 *   securityBonus ........... bônus de Segurança (por unidade quando perUnit)
 *   protectsOnlyCleanMoney .. lembrete: só protege dinheiro de origem limpa
 *   protectedVaultFraction .. fração do conteúdo do cofre a salvo de ladrões (soma com a Abóbada — D-45)
 *   onDiscovered ............ consequência se descobertos: {complication: {id, severity}}
 *   countsAsSingleGuard ..... ocupa uma única vaga de guarda
 *   requiresLevel ........... nível mínimo do banco
 *   requiresGate ............ lembrete: exige portão à sua altura
 *   noPursuitOutside ........ lembrete: não persegue ladrões fora do prédio
 */
import { deepFreeze } from "./freeze.mjs";

export const EXTRAORDINARY_RULES = deepFreeze({
  occupiesSlot: true,
  replacesRoleBenefit: true,
  alwaysApplyAdvantage: true,
  lowestTierOnlyAmongNormal: true,
  acquiredBy: "Encontrado em aventura ou conjurado a critério do Mestre",
  customAllowed: true
});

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
    advantageText: "Bônus +8",
    priceText: "Em toda complicação grave, o diabo cobra um favor. Recusar encerra o contrato e cancela o negócio",
    effects: { managerBonus: 8, favorOnGrave: true }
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
    advantageText: "Bônus +8 e ignora desvantagem nos testes",
    priceText: "Recusa negócios desonestos",
    effects: { managerBonus: 8, ignoreDisadvantage: true, refusesDishonest: true }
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
    advantageText: "Bônus +8 e +1% na renda dos depósitos",
    priceText: "Os boatos tornam toda Corrida ao balcão um grau mais grave",
    effects: { managerBonus: 8, depositIncomeBonus: 0.01, corridaSeverityShift: 1 }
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
    advantageText: "Ignora Fraude e erros nos livros",
    priceText: "Segue as regras à risca: o banco não aceita negócios de risco alto",
    effects: { ignoreFraud: true, ignoreBookErrors: true, refusesHighRisk: true, incomeRate: 0.05 }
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
    priceText: "Guarda para si 5% do lucro de cada negócio",
    effects: { ignoreFraud: true, calotLossReduction: 0.5, profitCutPct: 0.05 }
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
    priceText: "Cobra um objeto de valor sentimental a cada negócio",
    effects: { calotSeverityShift: -1, sentimentalObjectPerBusiness: true }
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
    advantageText: "+2% na renda dos depósitos",
    priceText: "Retém 10% do lucro de cada negócio",
    effects: { incomeRate: 0.05, depositIncomeBonus: 0.02, profitCutPct: 0.1 }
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
  "esqueletos-vigias": {
    id: "esqueletos-vigias",
    name: "Esqueletos vigias",
    roles: ["guarda"],
    hireCost: 100,
    hireText: "100 po cada",
    payroll: 0,
    payrollText: "sem folha",
    perUnit: true,
    advantageText: "Segurança +1, sem descanso nem suborno",
    priceText: "Se descobertos, ocorre uma Corrida ao balcão média",
    effects: { securityBonus: 1, onDiscovered: { complication: { id: "corrida", severity: "media" } } }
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
    advantageText: "Segurança +3; conta como um único guarda",
    priceText: "Exige o nível 3 e um portão à sua altura",
    effects: { securityBonus: 3, countsAsSingleGuard: true, requiresLevel: 3, requiresGate: true }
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
    advantageText: "Segurança +2; nunca dormem",
    priceText: "Não perseguem ladrões fora do prédio",
    effects: { securityBonus: 2, noPursuitOutside: true }
  }
});
