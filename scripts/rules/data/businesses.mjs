/**
 * Negócios (6 por nível) e perícias. Fonte (v1.1): `A Casa Bancaria2.pdf` p.6 ("Negócios", "Negócios de
 * nível 1–3", "Conduzindo um negócio"). Lucros alterados na v1.1: Artesãos 410, Taverna 710, Garimpeiro
 * 2.400, Mercadoria 2.950, Caravana 2.100, Mina 2.600, Ruínas 9.800, Resgate 12.200, Frota 7.000,
 * Colônia 8.600, Mercenários 32.900, Coroa 46.700.
 *
 * SKILLS[abrev dnd5e]: ability (abrev. dnd5e), abilityName, name, text ("Inteligência (Investigação)").
 * BUSINESSES[id]: name, level, risk (id de RISKS em complications.mjs), capital (po), dc, progress
 *   (pontos necessários), profit (lucro em po, além do capital que retorna), skill (abrev. dnd5e),
 *   skillText (texto do PDF).
 * BUSINESS_RULES: progresso por teste e demais regras de condução.
 *   progressOnMeet: igualar ou superar a CD = 1 · progressOnBeatBy: superar por `margin`+ = `progress`.
 */
import { deepFreeze } from "./freeze.mjs";

export const SKILLS = deepFreeze({
  inv: { id: "inv", ability: "int", abilityName: "Inteligência", name: "Investigação", text: "Inteligência (Investigação)" },
  his: { id: "his", ability: "int", abilityName: "Inteligência", name: "História", text: "Inteligência (História)" },
  sur: { id: "sur", ability: "wis", abilityName: "Sabedoria", name: "Sobrevivência", text: "Sabedoria (Sobrevivência)" },
  ins: { id: "ins", ability: "wis", abilityName: "Sabedoria", name: "Intuição", text: "Sabedoria (Intuição)" },
  per: { id: "per", ability: "cha", abilityName: "Carisma", name: "Persuasão", text: "Carisma (Persuasão)" },
  dec: { id: "dec", ability: "cha", abilityName: "Carisma", name: "Enganação", text: "Carisma (Enganação)" },
  itm: { id: "itm", ability: "cha", abilityName: "Carisma", name: "Intimidação", text: "Carisma (Intimidação)" }
});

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
  return { id, name, level, risk, capital, dc, progress, profit, skill, skillText: SKILLS[skill].text };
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
