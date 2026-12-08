/**
 * Complicações. Fonte: PDF p.6 ("Complicações": tabela de risco, gravidade, d6 e os 6 tipos).
 * "Margem" = total do teste − CD (0 = igualou; −3 = falhou por 3; +4 = superou por 4).
 *
 * SEVERITY_ORDER / SEVERITIES[id]: leve < media < grave (order 0..2).
 * RISKS[id]: name, maxSeverity, triggerText (texto do PDF) e triggerMarginBelow: ocorre complicação
 *   quando margem < este valor (baixo 0 = falha; médio 2 = falha ou supera por menos de 2;
 *   alto 5 = não supera por 5 ou mais).
 * SEVERITY_BY_RESULT: gravidade pela margem, em ordem; a primeira com margem >= minMargin vale
 *   (minMargin null = qualquer). Depois limitar à maxSeverity do risco.
 * COMPLICATION_RULES: die, sucesso ainda dá progresso, perdas sobre o capital, teto = capital etc.
 * COMPLICATIONS[id]: d6 (face), name, severities {leve, media, grave}: {name, effects, text}.
 *   Chaves de effects:
 *     lossPct ......................... perda = fração do capital do negócio
 *     lossPayroll ..................... perda = valor de uma folha
 *     noProfit ........................ o negócio não gera lucro (continua até o fim — D-36)
 *     progressLoss .................... perde N pontos de progresso
 *     loseAllProgress ................. o negócio perde todo o progresso
 *     resolveAssault .................. resolva um assalto
 *     greatAssault .................... resolva um grande assalto (D-37)
 *     nextTestDisadvantage ............ o próximo teste (deste negócio — D-38) tem desvantagem
 *     depositsNoIncomeRests ........... os depósitos não rendem pelos próximos N descansos
 *     choicePayPayrollOrLoseProgress .. escolha: pagar uma folha extra ou perder 1 ponto de progresso
 *     skipTests ....................... sem teste nos próximos N descansos (todos os negócios — D-38)
 *     managerSuspect .................. o gerente se torna suspeito (aviso — D-29)
 * COMPLICATION_ORDER: ids na ordem do d6.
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

export const SEVERITY_BY_RESULT = deepFreeze([
  { severity: "leve", minMargin: 0, text: "o teste igualou ou superou a CD" },
  { severity: "media", minMargin: -4, text: "falhou por 4 ou menos" },
  { severity: "grave", minMargin: null, text: "falhou por 5 ou mais" }
]);

export const COMPLICATION_RULES = deepFreeze({
  die: "1d6",
  capByRiskMaxSeverity: true,
  successStillGivesProgress: true,
  lossBase: "capital",
  lossPaidByFounderOrDeductedAtEnd: true,
  lossCapIsCapital: true,
  severityShiftMayExceedMax: true,
  lessSevereThanLeveIsIgnored: true,
  lossReductionsMultiply: true
});

export const COMPLICATION_ORDER = deepFreeze(["calote", "assalto", "fiscal", "corrida", "revolta", "fraude"]);

export const COMPLICATIONS = deepFreeze({
  calote: {
    id: "calote",
    d6: 1,
    name: "Calote",
    severities: {
      leve: { name: "Atraso", effects: { lossPct: 0.03 }, text: "Atraso: perde-se 3%" },
      media: { name: "O devedor renegocia", effects: { lossPct: 0.1 }, text: "O devedor renegocia: perde-se 10%" },
      grave: { name: "O devedor some", effects: { lossPct: 0.5, noProfit: true }, text: "O devedor some: perde-se 50%, e o negócio não gera lucro" }
    }
  },
  assalto: {
    id: "assalto",
    d6: 2,
    name: "Assalto",
    severities: {
      leve: { name: "Um batedor ronda o banco", effects: { progressLoss: 1 }, text: "Um batedor ronda o banco: perde-se 1 ponto de progresso" },
      media: { name: "Resolva um assalto", effects: { resolveAssault: true }, text: "Resolva um assalto" },
      grave: { name: "Um bando organizado ataca", effects: { greatAssault: true }, text: "Um bando organizado ataca: resolva um grande assalto" }
    }
  },
  fiscal: {
    id: "fiscal",
    d6: 3,
    name: "Fiscal",
    severities: {
      leve: { name: "Taxas", effects: { lossPct: 0.03 }, text: "Taxas de 3%" },
      media: { name: "Multa", effects: { lossPct: 0.08 }, text: "Multa de 8%" },
      grave: { name: "Multa", effects: { lossPct: 0.2, loseAllProgress: true }, text: "Multa de 20%, e o negócio perde todo o progresso" }
    }
  },
  corrida: {
    id: "corrida",
    d6: 4,
    name: "Corrida ao balcão",
    severities: {
      leve: { name: "Boatos", effects: { lossPct: 0.03 }, text: "Boatos custam 3%" },
      media: { name: "Corrida", effects: { lossPct: 0.06, nextTestDisadvantage: true }, text: "Perde-se 6%, e o próximo teste tem desvantagem" },
      grave: { name: "Pânico", effects: { lossPct: 0.15, depositsNoIncomeRests: 14 }, text: "Pânico: perde-se 15%, e os depósitos não rendem pelos próximos 14 descansos longos" }
    }
  },
  revolta: {
    id: "revolta",
    d6: 5,
    name: "Revolta da equipe",
    severities: {
      leve: { name: "Folha extra", effects: { choicePayPayrollOrLoseProgress: true }, text: "Pague uma folha extra ou perca 1 ponto de progresso" },
      media: { name: "Operação tartaruga", effects: { lossPct: 0.05, skipTests: 1 }, text: "Operação tartaruga: perde-se 5%, e não há teste no próximo descanso longo" },
      grave: { name: "Greve", effects: { lossPct: 0.1, skipTests: 3 }, text: "Greve: perde-se 10%, e não há teste nos próximos 3 descansos longos" }
    }
  },
  fraude: {
    id: "fraude",
    d6: 6,
    name: "Fraude",
    severities: {
      leve: { name: "Moedas falsas", effects: { lossPayroll: true }, text: "Moedas falsas: perde-se o valor de uma folha" },
      media: { name: "Um funcionário desvia fundos", effects: { lossPct: 0.1 }, text: "Um funcionário desvia fundos: perde-se 10%" },
      grave: { name: "Golpe elaborado", effects: { lossPct: 0.25, managerSuspect: true }, text: "Golpe elaborado: perde-se 25%, e o gerente se torna suspeito" }
    }
  }
});
