/**
 * Cofres: materiais, tamanhos, grade de PV/custo, resistências e encantamentos.
 * Fonte: PDF p.3 ("Cofres", "Pontos de vida e custo por tamanho", tabela de resistências,
 * "Encantamentos de cofre").
 *
 * DAMAGE_TYPES[id]: name (pt), dnd5e (chave do tipo de dano no sistema dnd5e).
 * MATERIALS[id]: name, ac, security, buildRests (montagem do cofre), resistances, vulnerabilities,
 *   immunities (além das comuns), criticalsBecomeNormal (adamantina), text (linha da tabela).
 * SIZES[id]: name, capacity (po; null = sem limite), maxEnchantments.
 * VAULT_GRID[material][size]: hp, cost (po), included (true = vem com o nível 1, custo 0).
 * VAULT_COMMON_IMMUNITIES: imunidades de todos os cofres.
 * VAULT_RULES: troca de cofre, encantamentos, cofre inicial.
 * ENCHANTMENTS[id]: name, cost, buildRests, effect (estruturado), text. Chaves de effect:
 *   acBonus (soma na CA) · hpMultiplier (1,5 = +50%) · immunity (tipo de dano) +
 *   removesVulnerability · regen (PV no início de cada rodada) + regenMinHp · trapDamage (dados) +
 *   trapDamageType · immovable · securityBonus · founderSees.
 */
import { deepFreeze } from "./freeze.mjs";

export const DAMAGE_TYPES = deepFreeze({
  concussao: { id: "concussao", name: "Concussão", dnd5e: "bludgeoning" },
  perfurante: { id: "perfurante", name: "Perfurante", dnd5e: "piercing" },
  cortante: { id: "cortante", name: "Cortante", dnd5e: "slashing" },
  igneo: { id: "igneo", name: "Ígneo", dnd5e: "fire" },
  gelido: { id: "gelido", name: "Gélido", dnd5e: "cold" },
  trovejante: { id: "trovejante", name: "Trovejante", dnd5e: "thunder" },
  energetico: { id: "energetico", name: "Energético", dnd5e: "force" },
  venenoso: { id: "venenoso", name: "Venenoso", dnd5e: "poison" },
  psiquico: { id: "psiquico", name: "Psíquico", dnd5e: "psychic" }
});

export const MATERIAL_ORDER = deepFreeze(["carvalho-reforcado", "pedra", "ferro", "mithral", "adamantina"]);

export const MATERIALS = deepFreeze({
  "carvalho-reforcado": {
    id: "carvalho-reforcado",
    name: "Carvalho reforçado",
    ac: 15,
    security: 0,
    buildRests: 1,
    resistances: [],
    vulnerabilities: ["igneo"],
    immunities: [],
    criticalsBecomeNormal: false,
    text: "Vulnerável a Ígneo"
  },
  pedra: {
    id: "pedra",
    name: "Pedra",
    ac: 17,
    security: 1,
    buildRests: 2,
    resistances: ["perfurante", "igneo"],
    vulnerabilities: ["trovejante"],
    immunities: [],
    criticalsBecomeNormal: false,
    text: "Resistente a Perfurante e Ígneo; vulnerável a Trovejante"
  },
  ferro: {
    id: "ferro",
    name: "Ferro",
    ac: 19,
    security: 2,
    buildRests: 3,
    resistances: ["perfurante", "cortante", "igneo"],
    vulnerabilities: [],
    immunities: [],
    criticalsBecomeNormal: false,
    text: "Resistente a Perfurante, Cortante e Ígneo"
  },
  mithral: {
    id: "mithral",
    name: "Mithral",
    ac: 21,
    security: 3,
    buildRests: 4,
    resistances: ["concussao", "perfurante", "cortante", "energetico"],
    vulnerabilities: [],
    immunities: [],
    criticalsBecomeNormal: false,
    text: "Resistente a Concussão, Perfurante, Cortante e Energético"
  },
  adamantina: {
    id: "adamantina",
    name: "Adamantina",
    ac: 23,
    security: 4,
    buildRests: 5,
    resistances: ["concussao", "perfurante", "cortante", "igneo", "gelido"],
    vulnerabilities: [],
    immunities: [],
    criticalsBecomeNormal: true,
    text: "Resistente a Concussão, Perfurante, Cortante, Ígneo e Gélido; acertos críticos contra o cofre se tornam acertos normais"
  }
});

export const SIZE_ORDER = deepFreeze(["arca", "armario", "camara"]);

export const SIZES = deepFreeze({
  arca: { id: "arca", name: "Arca", capacity: 2000, maxEnchantments: 1 },
  armario: { id: "armario", name: "Armário", capacity: 20000, maxEnchantments: 2 },
  camara: { id: "camara", name: "Câmara", capacity: null, maxEnchantments: 3 }
});

export const VAULT_GRID = deepFreeze({
  "carvalho-reforcado": {
    arca: { hp: 18, cost: 0, included: true },
    armario: { hp: 27, cost: 200, included: false },
    camara: { hp: 45, cost: 600, included: false }
  },
  pedra: {
    arca: { hp: 27, cost: 300, included: false },
    armario: { hp: 45, cost: 700, included: false },
    camara: { hp: 80, cost: 1500, included: false }
  },
  ferro: {
    arca: { hp: 36, cost: 600, included: false },
    armario: { hp: 60, cost: 1400, included: false },
    camara: { hp: 110, cost: 3000, included: false }
  },
  mithral: {
    arca: { hp: 45, cost: 1500, included: false },
    armario: { hp: 75, cost: 3500, included: false },
    camara: { hp: 140, cost: 7000, included: false }
  },
  adamantina: {
    arca: { hp: 60, cost: 3000, included: false },
    armario: { hp: 100, cost: 7000, included: false },
    camara: { hp: 180, cost: 14000, included: false }
  }
});

export const VAULT_COMMON_IMMUNITIES = deepFreeze(["venenoso", "psiquico"]);

export const VAULT_RULES = deepFreeze({
  startingVault: { material: "carvalho-reforcado", size: "arca" },
  changeRequiresFullPrice: true,
  buildRestsFrom: "material",
  enchantmentOncePerVault: true,
  enchantmentsLostOnChange: true,
  securityCountsTowardCap: true
});

export const ENCHANTMENTS = deepFreeze({
  "tempera-ana": {
    id: "tempera-ana",
    name: "Têmpera Anã",
    cost: 800,
    buildRests: 2,
    effect: { acBonus: 2 },
    text: "CA +2"
  },
  "veios-de-ferro-vivo": {
    id: "veios-de-ferro-vivo",
    name: "Veios de Ferro Vivo",
    cost: 1000,
    buildRests: 3,
    effect: { hpMultiplier: 1.5 },
    text: "PV +50%"
  },
  "selo-das-cinzas": {
    id: "selo-das-cinzas",
    name: "Selo das Cinzas",
    cost: 700,
    buildRests: 2,
    effect: { immunity: "igneo", removesVulnerability: true },
    text: "Imunidade a Ígneo, anulando a vulnerabilidade"
  },
  "runa-do-silencio-petreo": {
    id: "runa-do-silencio-petreo",
    name: "Runa do Silêncio Pétreo",
    cost: 700,
    buildRests: 2,
    effect: { immunity: "trovejante", removesVulnerability: true },
    text: "Imunidade a Trovejante, anulando a vulnerabilidade"
  },
  "pele-que-se-fecha": {
    id: "pele-que-se-fecha",
    name: "Pele que se Fecha",
    cost: 1500,
    buildRests: 3,
    effect: { regen: 10, regenMinHp: 1 },
    text: "O cofre recupera 10 PV no início de cada rodada, enquanto tiver ao menos 1 PV"
  },
  "mordida-do-guardiao": {
    id: "mordida-do-guardiao",
    name: "Mordida do Guardião",
    cost: 1800,
    buildRests: 3,
    effect: { trapDamage: "4d8", trapDamageType: "energetico" },
    text: "Quem falha ao arrombar a fechadura sofre 4d8 de dano Energético"
  },
  "peso-da-montanha": {
    id: "peso-da-montanha",
    name: "Peso da Montanha",
    cost: 1200,
    buildRests: 3,
    effect: { immovable: true, securityBonus: 1 },
    text: "O cofre não pode ser movido nem teleportado; Segurança +1"
  },
  "olho-vigilante": {
    id: "olho-vigilante",
    name: "Olho Vigilante",
    cost: 2000,
    buildRests: 4,
    effect: { founderSees: true, securityBonus: 1 },
    text: "O fundador vê o invasor; Segurança +1"
  }
});
