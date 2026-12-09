/**
 * Complicações. Fonte (v1.1): `A Casa Bancaria2.pdf` p.7 ("Complicações": gravidade máxima por risco,
 * gravidade pela falha, d8 e os 8 tipos; "Suspeitos": quantos funcionários ficam suspeitos).
 * Regra v1.1: só um teste de negócio que FALHA gera complicação; role 1d8 para o tipo; a gravidade segue a
 * falha (falhou por 1–2 leve, 3–4 média, 5+ grave), limitada à gravidade máxima do risco.
 * "Falhou por" = CD − total do teste (≥ 1). "Margem" (v1.0) = total − CD.
 *
 * SEVERITY_ORDER / SEVERITIES[id]: leve < media < grave (order 0..2).
 * RISKS[id]: name, maxSeverity (baixo leve, médio média, alto grave).
 * SEVERITY_BY_FAILURE: gravidade pela falha, em ordem; a primeira com failBy <= maxFailBy vale
 *   (maxFailBy null = qualquer). Depois limitar à maxSeverity do risco.
 * COMPLICATION_RULES: onlyOnFailure (sucesso não gera complicação), typeDie "1d8", perdas sobre o capital,
 *   teto = capital, suspects (regra geral dos suspeitos: 2 nas médias, 3 nas graves, salvo o número da
 *   própria linha; nível 1 sempre 2; equipe menor = todos; o Mestre escolhe; sempre mais de um).
 * COMPLICATIONS[id]: d8 (face), name, severities {leve, media, grave}: {name, effects, text}.
 *   Chaves de effects:
 *     lossPct ......................... perda = fração do capital do negócio
 *     lossPayroll ..................... perda = valor de uma folha
 *     noProfit ........................ o negócio não gera lucro (continua até o fim — D-36)
 *     progressLoss .................... perde N pontos de progresso
 *     loseAllProgress ................. o negócio perde todo o progresso
 *     resolveAssault .................. resolva um assalto
 *     greatAssault .................... resolva um grande assalto (ASSAULT_RULES.great: CD +2, qualquer falha 25%)
 *     nextTestDisadvantage ............ o próximo teste (deste negócio — D-38) tem desvantagem
 *     depositsNoIncomeRests ........... os depósitos não rendem pelos próximos N descansos
 *     choicePayPayrollOrLoseProgress .. escolha: pagar uma folha extra ou perder 1 ponto de progresso
 *     skipTests ....................... sem teste nos próximos N descansos (todos os negócios — D-38)
 *     suspects ........................ N funcionários passam a ser suspeitos (abre um caso — CASE_RULES)
 *     suspectsInclude ................. um dos suspeitos tem uma destas funções (Fraude grave: gerente;
 *                                       Assalto grave: guarda ou escriba)
 *     disableDefense .................. uma defesa escolhida pelo Mestre fica inutilizada até ser reparada:
 *                                       {chosenBy, repairRests, repairCostFraction (do custo da defesa, D-315)}
 *     noDefenseProgressLossAll ........ sem defesas: cada negócio em andamento perde N pontos de progresso
 *     managerSuspect .................. LEGADO v1.0 (D-29, só aviso); a G05 troca por suspects/suspectsInclude
 * COMPLICATION_ORDER: ids na ordem do d8.
 *
 * LEGADO v1.0 (D-312) — lido por scripts/rules/complications.mjs até a G04 trocar pela regra nova:
 *   RISKS[id].triggerMarginBelow/triggerText (gatilho por risco, também no sucesso), SEVERITY_BY_RESULT
 *   (gravidade pelo resultado) e COMPLICATION_RULES.die ("1d6": com ele o código antigo só sorteia os 6
 *   primeiros tipos).
 */
import { deepFreeze } from "./freeze.mjs";

export const SEVERITY_ORDER = deepFreeze(["leve", "media", "grave"]);

export const SEVERITIES = deepFreeze({
  leve: { id: "leve", name: "Leve", order: 0 },
  media: { id: "media", name: "Média", order: 1 },
  grave: { id: "grave", name: "Grave", order: 2 }
});

export const RISKS = deepFreeze({
  baixo: { id: "baixo", name: "Baixo", maxSeverity: "leve", triggerMarginBelow: 0, triggerText: "falha" },
  medio: { id: "medio", name: "Médio", maxSeverity: "media", triggerMarginBelow: 2, triggerText: "falha ou supera a CD por menos de 2" },
  alto: { id: "alto", name: "Alto", maxSeverity: "grave", triggerMarginBelow: 5, triggerText: "não supera a CD por 5 ou mais" }
});

export const SEVERITY_BY_FAILURE = deepFreeze([
  { severity: "leve", maxFailBy: 2, text: "o teste falhou por 1 ou 2" },
  { severity: "media", maxFailBy: 4, text: "falhou por 3 ou 4" },
  { severity: "grave", maxFailBy: null, text: "falhou por 5 ou mais" }
]);

/** LEGADO v1.0 (gravidade pela margem, inclusive no sucesso). A G04 troca por SEVERITY_BY_FAILURE. */
export const SEVERITY_BY_RESULT = deepFreeze([
  { severity: "leve", minMargin: 0, text: "o teste igualou ou superou a CD" },
  { severity: "media", minMargin: -4, text: "falhou por 4 ou menos" },
  { severity: "grave", minMargin: null, text: "falhou por 5 ou mais" }
]);

export const COMPLICATION_RULES = deepFreeze({
  onlyOnFailure: true,
  successNoComplication: true,
  typeDie: "1d8",
  die: "1d6",
  capByRiskMaxSeverity: true,
  lossBase: "capital",
  lossPaidByFounderOrDeductedAtEnd: true,
  lossCapIsCapital: true,
  severityShiftMayExceedMax: true,
  lessSevereThanLeveIsIgnored: true,
  lossReductionsMultiply: true,
  suspects: {
    bySeverity: { media: 2, grave: 3 },
    level1Always: 2,
    allIfStaffSmaller: true,
    chosenByGm: true,
    alwaysMoreThanOne: true,
    keepWorking: true
  }
});

export const COMPLICATION_ORDER = deepFreeze([
  "calote", "assalto", "fiscal", "corrida", "revolta", "fraude", "sabotagem", "vazamento"
]);

export const COMPLICATIONS = deepFreeze({
  calote: {
    id: "calote",
    d8: 1,
    name: "Calote",
    severities: {
      leve: { name: "Atraso", effects: { lossPct: 0.03 }, text: "Atraso: perde-se 3%" },
      media: { name: "O devedor renegocia", effects: { lossPct: 0.1 }, text: "O devedor renegocia: perde-se 10%" },
      grave: { name: "O devedor some", effects: { lossPct: 0.5, noProfit: true }, text: "O devedor some: perde-se 50%, e o negócio não gera lucro" }
    }
  },
  assalto: {
    id: "assalto",
    d8: 2,
    name: "Assalto",
    severities: {
      leve: { name: "Um batedor ronda o banco", effects: { progressLoss: 1 }, text: "Um batedor ronda o banco: perde-se 1 ponto de progresso" },
      media: { name: "Resolva um assalto", effects: { resolveAssault: true }, text: "Resolva um assalto" },
      grave: {
        name: "Um bando organizado ataca",
        effects: { greatAssault: true, suspects: 2, suspectsInclude: ["guarda", "escriba"] },
        text: "Um bando organizado ataca: resolva um grande assalto (o mesmo teste, com a CD aumentada em 2, e qualquer falha leva 25% do cofre), e dois funcionários passam a ser suspeitos (um deles guarda ou escriba)"
      }
    }
  },
  fiscal: {
    id: "fiscal",
    d8: 3,
    name: "Fiscal",
    severities: {
      leve: { name: "Taxas", effects: { lossPct: 0.03 }, text: "Taxas de 3%" },
      media: { name: "Multa", effects: { lossPct: 0.08 }, text: "Multa de 8%" },
      grave: { name: "Multa", effects: { lossPct: 0.2, loseAllProgress: true }, text: "Multa de 20%, e o negócio perde todo o progresso" }
    }
  },
  corrida: {
    id: "corrida",
    d8: 4,
    name: "Corrida ao balcão",
    severities: {
      leve: { name: "Boatos", effects: { lossPct: 0.03 }, text: "Boatos custam 3%" },
      media: { name: "Corrida", effects: { lossPct: 0.06, nextTestDisadvantage: true }, text: "Perde-se 6%, e o próximo teste tem desvantagem" },
      grave: { name: "Pânico", effects: { lossPct: 0.15, depositsNoIncomeRests: 14 }, text: "Pânico: perde-se 15%, e os depósitos não rendem pelos próximos 14 descansos longos" }
    }
  },
  revolta: {
    id: "revolta",
    d8: 5,
    name: "Revolta da equipe",
    severities: {
      leve: { name: "Folha extra", effects: { choicePayPayrollOrLoseProgress: true }, text: "Pague uma folha extra ou perca 1 ponto de progresso" },
      media: { name: "Operação tartaruga", effects: { lossPct: 0.05, skipTests: 1 }, text: "Operação tartaruga: perde-se 5%, e não há teste no próximo descanso longo" },
      grave: { name: "Greve", effects: { lossPct: 0.1, skipTests: 3 }, text: "Greve: perde-se 10%, e não há teste nos próximos 3 descansos longos" }
    }
  },
  fraude: {
    id: "fraude",
    d8: 6,
    name: "Fraude",
    severities: {
      leve: { name: "Moedas falsas", effects: { lossPayroll: true }, text: "Moedas falsas: perde-se o valor de uma folha" },
      media: {
        name: "Um funcionário desvia fundos",
        effects: { lossPct: 0.1, suspects: 2 },
        text: "Um funcionário desvia fundos: perde-se 10%, e dois funcionários passam a ser suspeitos"
      },
      grave: {
        name: "Golpe elaborado",
        effects: { lossPct: 0.25, suspects: 2, suspectsInclude: ["gerente"], managerSuspect: true },
        text: "Golpe elaborado: perde-se 25%, e dois funcionários, incluindo o gerente, passam a ser suspeitos"
      }
    }
  },
  sabotagem: {
    id: "sabotagem",
    d8: 7,
    name: "Sabotagem",
    severities: {
      leve: { name: "Uma fechadura emperra", effects: { lossPayroll: true }, text: "Uma fechadura emperra: perde-se o valor de uma folha" },
      media: {
        name: "Incêndio no arquivo",
        effects: { lossPct: 0.05, suspects: 2 },
        text: "Incêndio no arquivo: perde-se 5%, e dois funcionários passam a ser suspeitos"
      },
      grave: {
        name: "Fogo no cofre",
        effects: {
          lossPct: 0.12,
          suspects: 3,
          disableDefense: { chosenBy: "gm", repairRests: 1, repairCostFraction: 0.5 },
          noDefenseProgressLossAll: 1
        },
        text: "Fogo no cofre: perde-se 12%, três funcionários passam a ser suspeitos, e uma defesa escolhida pelo Mestre fica inutilizada até ser reparada (1 descanso longo e metade do custo); sem defesas, cada negócio em andamento perde 1 ponto de progresso"
      }
    }
  },
  vazamento: {
    id: "vazamento",
    d8: 8,
    name: "Vazamento",
    severities: {
      leve: { name: "Um rival fareja", effects: { progressLoss: 1 }, text: "Um rival fareja: perde-se 1 ponto de progresso" },
      media: {
        name: "Um concorrente se antecipa",
        effects: { lossPct: 0.06, suspects: 2 },
        text: "Um concorrente se antecipa: perde-se 6%, e dois funcionários passam a ser suspeitos"
      },
      grave: {
        name: "Um rival sabota o contrato",
        effects: { lossPct: 0.15, progressLoss: 1, suspects: 3 },
        text: "Um rival sabota o contrato: perde-se 15% e 1 ponto de progresso, e três funcionários passam a ser suspeitos"
      }
    }
  }
});
