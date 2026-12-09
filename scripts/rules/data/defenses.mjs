/**
 * Defesas e Segurança. Fonte (v1.1): `A Casa Bancaria2.pdf` p.4 ("Defesas", "Segurança": Fechadura, Alarme,
 * Proteção arcana) e p.5 (Guardião).
 * Ids mantidos da v1.0 (os nomes foram traduzidos): "selo-de-arcane-lock" = Selo da Tranca Arcana,
 * "circulo-de-alarm" = Círculo de Alarme, "glyph-of-warding" = Glifo de Proteção.
 *
 * SECURITY_RULES: cap (máximo +10, vale para tudo — D-47); base 0 (sem nada, +0); sources (o que soma:
 *   material do cofre, defesas, encantamentos, guardas e extraordinários); usedInRolledAssaults;
 *   perOpenGuardVacancy (−1 por vaga de guarda aberta); guardiansStackWithStaffGuards (os guardiões da tabela
 *   somam com os guardas da equipe).
 * DEFENSE_CATEGORIES[id]: name, maxInstalled (null = sem limite; fechadura = 1 por vez),
 *   narratedStep (etapa do assalto narrado em que a defesa age — ver assault.mjs).
 * DEFENSES[id]: name, category, level (nível exigido), cost (po), buildRests, security, note (texto do PDF),
 *   notStaffSlot (guardiões: não ocupam vaga e têm sustento incluído no custo), e dados da cena:
 *   lockDc (CD para arrombar), perceptionDc (CD de Percepção para notar), passivePerception,
 *   damage + saveAbility + saveDc (Glifo), count (quantos guardiões).
 */
import { deepFreeze } from "./freeze.mjs";

export const SECURITY_RULES = deepFreeze({
  cap: 10,
  base: 0,
  sources: ["material", "defesas", "encantamentos", "guardas", "extraordinarios"],
  usedInRolledAssaults: true,
  perOpenGuardVacancy: -1,
  guardiansStackWithStaffGuards: true
});

export const DEFENSE_CATEGORIES = deepFreeze({
  fechadura: { id: "fechadura", name: "Fechadura", maxInstalled: 1, narratedStep: "porta-do-cofre" },
  alarme: { id: "alarme", name: "Alarme", maxInstalled: null, narratedStep: "aproximacao" },
  "protecao-arcana": { id: "protecao-arcana", name: "Proteção arcana", maxInstalled: null, narratedStep: "interior" },
  guardiao: { id: "guardiao", name: "Guardião", maxInstalled: null, narratedStep: "interior" }
});

export const DEFENSES = deepFreeze({
  "fechadura-de-ferro": {
    id: "fechadura-de-ferro",
    name: "Fechadura de ferro",
    category: "fechadura",
    level: 1,
    cost: 100,
    buildRests: 1,
    security: 1,
    note: "CD 15 para arrombar",
    lockDc: 15,
    notStaffSlot: false
  },
  "fechadura-ana": {
    id: "fechadura-ana",
    name: "Fechadura anã",
    category: "fechadura",
    level: 2,
    cost: 600,
    buildRests: 2,
    security: 2,
    note: "CD 20 para arrombar",
    lockDc: 20,
    notStaffSlot: false
  },
  "selo-de-arcane-lock": {
    id: "selo-de-arcane-lock",
    name: "Selo da Tranca Arcana",
    category: "fechadura",
    level: 2,
    cost: 1000,
    buildRests: 2,
    security: 3,
    note: "CD 25 para arrombar",
    lockDc: 25,
    notStaffSlot: false
  },
  "sinos-e-fios": {
    id: "sinos-e-fios",
    name: "Sinos e fios",
    category: "alarme",
    level: 1,
    cost: 150,
    buildRests: 1,
    security: 1,
    note: "CD 13 de Percepção para notar",
    perceptionDc: 13,
    notStaffSlot: false
  },
  "gansos-de-vigia": {
    id: "gansos-de-vigia",
    name: "Gansos de vigia",
    category: "alarme",
    level: 1,
    cost: 200,
    buildRests: 1,
    security: 1,
    note: "Percepção Passiva 15",
    passivePerception: 15,
    notStaffSlot: false
  },
  "circulo-de-alarm": {
    id: "circulo-de-alarm",
    name: "Círculo de Alarme",
    category: "alarme",
    level: 2,
    cost: 800,
    buildRests: 2,
    security: 1,
    note: "Avisa o gerente e o fundador",
    notStaffSlot: false
  },
  "glyph-of-warding": {
    id: "glyph-of-warding",
    name: "Glifo de Proteção",
    category: "protecao-arcana",
    level: 2,
    cost: 1200,
    buildRests: 3,
    security: 2,
    note: "5d8 de dano, salvaguarda de Destreza CD 15",
    damage: "5d8",
    saveAbility: "dex",
    saveDc: 15,
    notStaffSlot: false
  },
  "piso-do-silencio-quebrado": {
    id: "piso-do-silencio-quebrado",
    name: "Piso do Silêncio Quebrado",
    category: "protecao-arcana",
    level: 2,
    cost: 1500,
    buildRests: 3,
    security: 1,
    note: "Anula silêncio e invisibilidade no corredor do cofre",
    notStaffSlot: false
  },
  "selo-de-ancoragem": {
    id: "selo-de-ancoragem",
    name: "Selo de Ancoragem",
    category: "protecao-arcana",
    level: 3,
    cost: 3000,
    buildRests: 4,
    security: 2,
    note: "Impede teleporte para dentro do cofre e a partir do interior dele",
    notStaffSlot: false
  },
  "mastins-de-guarda": {
    id: "mastins-de-guarda",
    name: "Mastins de guarda",
    category: "guardiao",
    level: 1,
    cost: 300,
    buildRests: 1,
    security: 1,
    note: "2 mastins",
    count: 2,
    notStaffSlot: true
  },
  "guarda-veterano": {
    id: "guarda-veterano",
    name: "Guarda veterano",
    category: "guardiao",
    level: 2,
    cost: 900,
    buildRests: 2,
    security: 2,
    note: "2 veteranos",
    count: 2,
    notStaffSlot: true
  },
  "armadura-animada": {
    id: "armadura-animada",
    name: "Armadura animada",
    category: "guardiao",
    level: 3,
    cost: 2500,
    buildRests: 3,
    security: 2,
    note: "2 armaduras animadas",
    count: 2,
    notStaffSlot: true
  }
});
