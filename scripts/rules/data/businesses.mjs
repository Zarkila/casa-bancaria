/**
 * Negócios (6 por nível) e perícias. Fonte (v1.1): `A Casa Bancaria2.pdf` p.6 ("Negócios", "Negócios de
 * nível 1–3", "Conduzindo um negócio"). Lucros alterados na v1.1: Artesãos 410, Taverna 710, Garimpeiro
 * 2.400, Mercadoria 2.950, Caravana 2.100, Mina 2.600, Ruínas 9.800, Resgate 12.200, Frota 7.000,
 * Colônia 8.600, Mercenários 32.900, Coroa 46.700.
 *
 * ABILITIES[abrev dnd5e]: name ("Inteligência"), short ("Int").
 * SKILLS[abrev dnd5e]: as 18 perícias do 5.5 — ability (atributo padrão), abilityName, name, text
 *   ("Inteligência (Investigação)"). checkAbility/checkLabel/checkKey: atributo escolhido (B1, D-380/D-381).
 * BUSINESSES[id]: name, level, risk (id de RISKS em complications.mjs), capital (po), dc, progress
 *   (pontos necessários), profit (lucro em po, além do capital que retorna), skill (abrev. dnd5e),
 *   ability (atributo do teste; nos do PDF = o padrão da perícia), skillText (checkLabel — texto do PDF).
 * BUSINESS_RULES: progresso por teste e demais regras de condução.
 *   progressOnMeet: igualar ou superar a CD = 1 · progressOnBeatBy: superar por `margin`+ = `progress`.
 */
import { deepFreeze } from "./freeze.mjs";

/** Atributos (abreviações dnd5e) — B1 (pedido v1.1, D-380). */
export const ABILITIES = deepFreeze({
  str: { id: "str", name: "Força", short: "For" },
  dex: { id: "dex", name: "Destreza", short: "Des" },
  con: { id: "con", name: "Constituição", short: "Con" },
  int: { id: "int", name: "Inteligência", short: "Int" },
  wis: { id: "wis", name: "Sabedoria", short: "Sab" },
  cha: { id: "cha", name: "Carisma", short: "Car" }
});

/** @param {string} id @param {string} name @param {string} ability */
function sk(id, name, ability) {
  const abilityName = ABILITIES[ability].name;
  return { id, ability, abilityName, name, text: `${abilityName} (${name})` };
}

/** As 18 perícias do D&D 5.5 (ordem alfabética em português) com o atributo padrão — B1 (D-380). */
export const SKILLS = deepFreeze(Object.fromEntries([
  sk("acr", "Acrobacia", "dex"),
  sk("ani", "Adestrar Animais", "wis"),
  sk("arc", "Arcanismo", "int"),
  sk("ath", "Atletismo", "str"),
  sk("prf", "Atuação", "cha"),
  sk("dec", "Enganação", "cha"),
  sk("ste", "Furtividade", "dex"),
  sk("his", "História", "int"),
  sk("itm", "Intimidação", "cha"),
  sk("ins", "Intuição", "wis"),
  sk("inv", "Investigação", "int"),
  sk("med", "Medicina", "wis"),
  sk("nat", "Natureza", "int"),
  sk("prc", "Percepção", "wis"),
  sk("per", "Persuasão", "cha"),
  sk("slt", "Prestidigitação", "dex"),
  sk("rel", "Religião", "int"),
  sk("sur", "Sobrevivência", "wis")
].map((x) => [x.id, x])));

/**
 * Atributo efetivo do teste: o escolhido, se válido; senão o padrão da perícia (B1, D-380).
 * @param {string} skill abreviação dnd5e @param {string|null} [ability] @returns {string|null}
 */
export function checkAbility(skill, ability) {
  if (ability && Object.hasOwn(ABILITIES, ability)) return ability;
  return Object.hasOwn(SKILLS, skill) ? SKILLS[skill].ability : null;
}

/**
 * Texto do teste no formato "Atributo (Perícia)", ex.: checkLabel("itm", "int") → "Inteligência (Intimidação)".
 * Sem atributo (ou inválido) usa o padrão da perícia; perícia desconhecida → a própria abreviação.
 * @param {string} skill @param {string|null} [ability] @returns {string}
 */
export function checkLabel(skill, ability) {
  if (!Object.hasOwn(SKILLS, skill)) return String(skill ?? "");
  return `${ABILITIES[checkAbility(skill, ability)].name} (${SKILLS[skill].name})`;
}

/**
 * Chave do bônus do fundador no mapa `founderSkillBonus` (D-381): a própria perícia quando o atributo é o
 * padrão (ou não informado); "perícia:atributo" quando é outro (ex.: "itm:int").
 * @param {string} skill @param {string|null} [ability] @returns {string}
 */
export function checkKey(skill, ability) {
  if (!Object.hasOwn(SKILLS, skill)) return skill;
  const a = checkAbility(skill, ability);
  return a === SKILLS[skill].ability ? skill : `${skill}:${a}`;
}

export const BUSINESS_RULES = deepFreeze({
  payCapitalAndPayrollAtStart: true,
  testEveryLongRest: true,
  managerUsesOwnBonus: true,
  founderPresentMayTest: true,
  progressOnMeet: 1,
  progressOnBeatBy: { margin: 5, progress: 2 },
  capitalReturnsWithProfit: true,
  gmDecidesOffers: true,
  gmApprovalMayBeRequired: { risks: ["alto"], levels: [3] },
  lowerLevelsAllowed: true,
  payrollPerBusinessStart: true
});

/** @param {string} id @param {string} name @param {number} level @param {string} risk @param {number} capital @param {number} dc @param {number} progress @param {number} profit @param {string} skill */
function b(id, name, level, risk, capital, dc, progress, profit, skill) {
  return { id, name, level, risk, capital, dc, progress, profit, skill, ability: SKILLS[skill].ability, skillText: SKILLS[skill].text };
}

export const BUSINESSES = deepFreeze(Object.fromEntries([
  b("penhores", "Penhores", 1, "baixo", 300, 10, 2, 200, "inv"),
  b("guarda-de-colheitas", "Guarda de colheitas", 1, "baixo", 400, 11, 2, 230, "sur"),
  b("emprestimo-a-artesaos", "Empréstimo a artesãos", 1, "medio", 500, 12, 2, 410, "ins"),
  b("reforma-de-uma-taverna", "Reforma de uma taverna", 1, "medio", 700, 13, 3, 710, "per"),
  b("aposta-em-um-garimpeiro", "Aposta em um garimpeiro", 1, "alto", 800, 15, 3, 2400, "sur"),
  b("mercadoria-sem-procedencia", "Mercadoria sem procedência", 1, "alto", 1000, 16, 3, 2950, "dec"),
  b("cambio-de-moedas", "Câmbio de moedas", 2, "baixo", 1000, 12, 2, 600, "inv"),
  b("credito-a-guildas", "Crédito a guildas", 2, "baixo", 1500, 13, 3, 1000, "per"),
  b("financiamento-de-caravana", "Financiamento de caravana", 2, "medio", 2000, 15, 3, 2100, "ins"),
  b("concessao-de-uma-mina", "Concessão de uma mina", 2, "medio", 2500, 16, 3, 2600, "inv"),
  b("expedicao-a-ruinas", "Expedição a ruínas", 2, "alto", 3000, 17, 4, 9800, "his"),
  b("resgate-de-um-nobre-cativo", "Resgate de um nobre cativo", 2, "alto", 4000, 18, 4, 12200, "per"),
  b("hipotecas-de-terras", "Hipotecas de terras", 3, "baixo", 4000, 14, 3, 2600, "inv"),
  b("titulos-da-cidade", "Títulos da cidade", 3, "baixo", 5000, 15, 3, 2800, "his"),
  b("frota-mercante", "Frota mercante", 3, "medio", 6000, 17, 4, 7000, "inv"),
  b("fundacao-de-uma-colonia", "Fundação de uma colônia", 3, "medio", 8000, 18, 4, 8600, "sur"),
  b("companhia-de-mercenarios", "Companhia de mercenários", 3, "alto", 10000, 20, 5, 32900, "itm"),
  b("emprestimo-a-coroa", "Empréstimo à Coroa", 3, "alto", 15000, 21, 6, 46700, "per")
].map((x) => [x.id, x])));
