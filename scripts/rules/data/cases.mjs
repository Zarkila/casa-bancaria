/**
 * Suspeitos e casos (v1.1). Fonte: `A Casa Bancaria2.pdf` p.7–8 ("Suspeitos", "Ecos", "Investigar", "Acusar",
 * "Desfecho") e p.2 ("Investigador (opcional)"). Quantos suspeitos cada complicação gera fica na própria
 * linha da tabela (COMPLICATIONS[...].severities[...].effects.suspects) e em COMPLICATION_RULES.suspects.
 *
 * CASE_RULES:
 *   culprit ........ d6 secreto do Mestre ao abrir o caso: faces sem culpado (1–2: acidente ou engano) e com
 *                    culpado (3–6: o Mestre escolhe um dos suspeitos); `neverCulprit` = extraordinários que nunca
 *                    são culpados (também marcados com effects.neverCulprit)
 *   suspectsKeepWorking  os suspeitos continuam trabalhando normalmente
 *   autoDiscardMinSuspects  descartes automáticos (investigador, extraordinários) nunca deixam menos de 2;
 *                    só sucessos em testes de investigação reduzem a lista a um
 *   investigation .. o fundador dedica 1 descanso longo (`founderRests`) com Inteligência (Investigação) ou
 *                    Sabedoria (Intuição) (`skills`) contra a CD do nível (LEVELS[n].investigationDc: 13/15/17).
 *                    Sucesso: o Mestre revela um suspeito inocente; com um só suspeito, revela a verdade.
 *                    Falha por `failByMargin` (5) ou mais: o culpado foge e a vaga fica aberta; sem culpado, o
 *                    suspeito se ofende e exige uma folha extra para ficar. O fundador pode investigar e também
 *                    testar negócios no mesmo descanso (D-302).
 *   accuse ......... acusar sem investigar: o acusado sai, a vaga fica aberta e ocorre uma Revolta da equipe
 *                    leve; culpado → o caso termina; inocente → o caso continua; sem culpado → termina sem
 *                    recuperação
 *   outcome ........ preso o culpado, o fundador recupera `recoveryFraction` (metade) da perda da complicação de
 *                    origem; sem culpado, não há recuperação, mas os ecos cessam
 * ECHO_RULES: a cada `everyRests` (3) descansos com o caso em aberto o Mestre rola `checkDie`: há eco com as
 *   faces `facesWithCulprit` (1–4) ou `facesWithoutCulprit` (1–2); em um eco, rola `effectDie` na tabela ECHOES.
 * ECHOES[id]: d6, name, effects, text. Chaves de effects:
 *   lossPayroll ............. perde-se o valor de uma folha
 *   nextBusinessTestDisadvantage  o próximo teste de negócio tem desvantagem
 *   lossPct + lossBase ...... perde-se a fração do capital do negócio mais caro em andamento
 *   suspectResigns .......... um suspeito pede demissão, e a vaga fica aberta (a Sentinela protege o vigiado)
 *   nextInvestigationAdvantage  o próximo teste de investigação tem vantagem
 *   (vazio) ................. nada acontece
 * ECHO_ORDER: ids na ordem do d6.
 */
import { deepFreeze } from "./freeze.mjs";

export const CASE_RULES = deepFreeze({
  culprit: {
    die: "1d6",
    secret: true,
    noCulpritFaces: [1, 2],
    culpritFaces: [3, 4, 5, 6],
    chosenByGm: true,
    neverCulprit: ["diabo-contratual", "vampiro-banqueiro"]
  },
  suspectsKeepWorking: true,
  autoDiscardMinSuspects: 2,
  investigation: {
    founderRests: 1,
    skills: ["inv", "ins"],
    dcFrom: "level",
    successRevealsInnocent: true,
    lastSuspectRevealsTruth: true,
    failByMargin: 5,
    failByWithCulprit: { culpritFlees: true, opensVacancy: true },
    failByWithoutCulprit: { suspectDemandsExtraPayroll: true },
    founderMayAlsoTestBusiness: true
  },
  accuse: {
    accusedLeaves: true,
    opensVacancy: true,
    complication: { id: "revolta", severity: "leve" },
    culpritEndsCase: true,
    innocentCaseContinues: true,
    noCulpritEndsWithoutRecovery: true
  },
  outcome: {
    recoveryFraction: 0.5,
    noCulpritNoRecovery: true,
    noCulpritEchoesStop: true
  }
});

export const ECHO_RULES = deepFreeze({
  everyRests: 3,
  checkDie: "1d6",
  facesWithCulprit: [1, 2, 3, 4],
  facesWithoutCulprit: [1, 2],
  rolledByGm: true,
  effectDie: "1d6"
});

export const ECHO_ORDER = deepFreeze([
  "pequeno-desvio", "clima-ruim", "boatos", "pedido-de-demissao", "uma-pista", "nada-acontece"
]);

export const ECHOES = deepFreeze({
  "pequeno-desvio": {
    id: "pequeno-desvio",
    d6: 1,
    name: "Pequeno desvio",
    effects: { lossPayroll: true },
    text: "Pequeno desvio: perde-se o valor de uma folha"
  },
  "clima-ruim": {
    id: "clima-ruim",
    d6: 2,
    name: "Clima ruim",
    effects: { nextBusinessTestDisadvantage: true },
    text: "Clima ruim: o próximo teste de negócio tem desvantagem"
  },
  boatos: {
    id: "boatos",
    d6: 3,
    name: "Boatos",
    effects: { lossPct: 0.03, lossBase: "negocio-mais-caro" }, // D-316
    text: "Boatos: perde-se 3% do capital do negócio mais caro"
  },
  "pedido-de-demissao": {
    id: "pedido-de-demissao",
    d6: 4,
    name: "Pedido de demissão",
    effects: { suspectResigns: true, opensVacancy: true },
    text: "Um suspeito pede demissão, e a vaga fica aberta"
  },
  "uma-pista": {
    id: "uma-pista",
    d6: 5,
    name: "Uma pista",
    effects: { nextInvestigationAdvantage: true },
    text: "Uma pista: o próximo teste de investigação tem vantagem"
  },
  "nada-acontece": {
    id: "nada-acontece",
    d6: 6,
    name: "Nada acontece",
    effects: {},
    text: "Nada acontece"
  }
});
