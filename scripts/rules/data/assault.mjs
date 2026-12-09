/**
 * Assaltos (dados). Fonte (v1.1): `A Casa Bancaria2.pdf` p.5 ("Assaltos", "Assaltos narrados") e p.7
 * (Assalto grave: grande assalto; D-301).
 * A CD por nível e as faces do d6 aleatório ficam em LEVELS (levels.mjs).
 *
 * ASSAULT_RULES:
 *   roll ................. "1d20" (+ Segurança) contra a CD do nível
 *   failLossPct .......... falha: os ladrões levam 10% do conteúdo do cofre
 *   failByLossPct ........ falha por `failByMargin` ou mais: 25%
 *   failByMargin ......... 5
 *   great ................ grande assalto: o mesmo teste com a CD aumentada em `dcBonus` (2), e qualquer falha
 *                          leva 25% do cofre (failLossPct = failByLossPct = 0,25). As Gárgulas não valem nele
 *                          (D-301). Substitui a D-37 (20%/50%).
 *   randomCheckEveryRests  d6 de assalto aleatório a cada 7 descansos (da abertura — D-20)
 *   randomDie ............ "1d6"
 *   proportionalLoss ..... ouro do fundador e dos depositantes perdidos na mesma proporção
 *   capitalInBusinessSafe  capital em negócio não fica exposto
 * NARRATED_RULES: noSecurityRoll, amountTakenByGm (D-48), recoveryAllowed.
 * NARRATED_STEPS: as 5 etapas do assalto narrado, em ordem: {id, order, name, defenseCategories,
 *   usesVault, text}.
 */
import { deepFreeze } from "./freeze.mjs";

export const ASSAULT_RULES = deepFreeze({
  roll: "1d20",
  addsSecurity: true,
  successLossPct: 0,
  failLossPct: 0.1,
  failByLossPct: 0.25,
  failByMargin: 5,
  great: { dcBonus: 2, failLossPct: 0.25, failByLossPct: 0.25 },
  lossBase: "conteudo-do-cofre",
  randomCheckEveryRests: 7,
  randomDie: "1d6",
  proportionalLoss: true,
  capitalInBusinessSafe: true
});

export const NARRATED_RULES = deepFreeze({
  gmMayNarrateAnyAssault: true,
  noSecurityRoll: true,
  amountTakenByGm: true,
  recoveryAllowed: true,
  text: "A quantia levada em uma cena depende do que os invasores conseguirem carregar."
});

export const NARRATED_STEPS = deepFreeze([
  {
    id: "aproximacao",
    order: 1,
    name: "Aproximação",
    defenseCategories: ["alarme"],
    usesVault: false,
    text: "Os alarmes determinam se os invasores são notados e quanto tempo os defensores têm para reagir."
  },
  {
    id: "interior",
    order: 2,
    name: "Interior",
    defenseCategories: ["guardiao", "protecao-arcana"],
    usesVault: false,
    text: "Os guardiões e as proteções arcanas enfrentam ou atrasam o bando."
  },
  {
    id: "porta-do-cofre",
    order: 3,
    name: "Porta do cofre",
    defenseCategories: ["fechadura"],
    usesVault: false,
    minutesPerAttempt: 1,
    text: "A fechadura precisa ser arrombada contra a CD indicada. Cada tentativa consome 1 minuto."
  },
  {
    id: "cofre",
    order: 4,
    name: "Cofre",
    defenseCategories: [],
    usesVault: true,
    text: "Sem abrir a fechadura, resta destruir o cofre, usando sua CA, seus PV e suas resistências. O barulho alerta qualquer um nas proximidades."
  },
  {
    id: "fuga",
    order: 5,
    name: "Fuga",
    defenseCategories: [],
    usesVault: false,
    text: "O ouro roubado pode ser perseguido e recuperado, no mesmo dia ou em uma aventura posterior."
  }
]);
