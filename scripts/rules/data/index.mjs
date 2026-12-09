/**
 * Ponto único das tabelas do PDF (v1.1: `A Casa Bancaria2.pdf`) + catálogo usado pelas regras (`ctx.catalog`).
 *
 * defaultCatalog() → catálogo congelado com mapas por id:
 *   levels, levelPerks, bankRules · tiers, roles, roleOrder, hiring, vacancyCauses, vacancies ·
 *   extraordinary, extraordinaryRules · damageTypes, materials, materialOrder, sizes, sizeOrder,
 *   vaultGrid, vaultImmunities, vaultRules, enchantments · defenseCategories, defenses, security ·
 *   deposits · clients, clientRules · abilities, skills, businesses, businessRules · risks, severities,
 *   severityOrder, complications, complicationOrder, complicationRules ·
 *   severityByFailure (v1.1) · cases, echoRules, echoes, echoOrder ·
 *   modules, moduleRules · assault, narratedRules, narratedSteps.
 *
 * mergeCustom(catalog, custom) → novo catálogo com itens personalizados do mestre (D-31):
 *   custom = { extraordinary?: [...], businesses?: [...], clients?: [...] }.
 *   Itens recebem `custom: true`. Id de item do PDF não pode ser reutilizado (CUSTOM_ID_CONFLICT);
 *   id de item personalizado já existente é substituído. Dados inválidos → RuleError CUSTOM_INVALID.
 */
import { RuleError } from "../util.mjs";
import { deepFreeze } from "./freeze.mjs";
import { LEVELS, LEVEL_PERKS, BANK_RULES } from "./levels.mjs";
import { TIERS, ROLES, ROLE_ORDER, HIRING_RULES, VACANCY_CAUSES, VACANCIES } from "./staff.mjs";
import { EXTRAORDINARY, EXTRAORDINARY_RULES } from "./extraordinary.mjs";
import {
  DAMAGE_TYPES, MATERIALS, MATERIAL_ORDER, SIZES, SIZE_ORDER, VAULT_GRID,
  VAULT_COMMON_IMMUNITIES, VAULT_RULES, ENCHANTMENTS
} from "./vault.mjs";
import { DEFENSE_CATEGORIES, DEFENSES, SECURITY_RULES } from "./defenses.mjs";
import { DEPOSIT_RULES } from "./deposits.mjs";
import { CLIENTS, CLIENT_RULES } from "./clients.mjs";
import { ABILITIES, SKILLS, BUSINESSES, BUSINESS_RULES, checkLabel } from "./businesses.mjs";
import {
  RISKS, SEVERITIES, SEVERITY_ORDER, SEVERITY_BY_FAILURE, COMPLICATIONS,
  COMPLICATION_ORDER, COMPLICATION_RULES
} from "./complications.mjs";
import { CASE_RULES, ECHO_RULES, ECHOES, ECHO_ORDER } from "./cases.mjs";
import { MODULES, MODULE_RULES } from "./modules.mjs";
import { ASSAULT_RULES, NARRATED_RULES, NARRATED_STEPS } from "./assault.mjs";

export * from "./freeze.mjs";
export * from "./levels.mjs";
export * from "./staff.mjs";
export * from "./extraordinary.mjs";
export * from "./vault.mjs";
export * from "./defenses.mjs";
export * from "./deposits.mjs";
export * from "./clients.mjs";
export * from "./businesses.mjs";
export * from "./complications.mjs";
export * from "./cases.mjs";
export * from "./modules.mjs";
export * from "./assault.mjs";

/** Catálogo padrão (somente tabelas do PDF). @returns {Readonly<object>} */
export function defaultCatalog() {
  return Object.freeze({
    levels: LEVELS,
    levelPerks: LEVEL_PERKS,
    bankRules: BANK_RULES,
    tiers: TIERS,
    roles: ROLES,
    roleOrder: ROLE_ORDER,
    hiring: HIRING_RULES,
    vacancyCauses: VACANCY_CAUSES,
    vacancies: VACANCIES,
    extraordinary: EXTRAORDINARY,
    extraordinaryRules: EXTRAORDINARY_RULES,
    damageTypes: DAMAGE_TYPES,
    materials: MATERIALS,
    materialOrder: MATERIAL_ORDER,
    sizes: SIZES,
    sizeOrder: SIZE_ORDER,
    vaultGrid: VAULT_GRID,
    vaultImmunities: VAULT_COMMON_IMMUNITIES,
    vaultRules: VAULT_RULES,
    enchantments: ENCHANTMENTS,
    defenseCategories: DEFENSE_CATEGORIES,
    defenses: DEFENSES,
    security: SECURITY_RULES,
    deposits: DEPOSIT_RULES,
    clients: CLIENTS,
    clientRules: CLIENT_RULES,
    abilities: ABILITIES,
    skills: SKILLS,
    businesses: BUSINESSES,
    businessRules: BUSINESS_RULES,
    risks: RISKS,
    severities: SEVERITIES,
    severityOrder: SEVERITY_ORDER,
    severityByFailure: SEVERITY_BY_FAILURE,
    complications: COMPLICATIONS,
    complicationOrder: COMPLICATION_ORDER,
    complicationRules: COMPLICATION_RULES,
    cases: CASE_RULES,
    echoRules: ECHO_RULES,
    echoes: ECHOES,
    echoOrder: ECHO_ORDER,
    modules: MODULES,
    moduleRules: MODULE_RULES,
    assault: ASSAULT_RULES,
    narratedRules: NARRATED_RULES,
    narratedSteps: NARRATED_STEPS
  });
}

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function invalid(kind, item, why) {
  const label = item && typeof item === "object" && typeof item.id === "string" ? `"${item.id}"` : "sem id";
  return new RuleError("CUSTOM_INVALID", `Item personalizado inválido (${kind} ${label}): ${why}.`);
}

const has = (map, key) => Object.hasOwn(map, key);
const isNum = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** Valida campos comuns e devolve o mapa (do catálogo) onde o item vai. */
function checkBase(kind, item, map) {
  if (!item || typeof item !== "object") throw invalid(kind, item, "não é um objeto");
  if (typeof item.id !== "string" || !KEBAB.test(item.id)) {
    throw invalid(kind, item, "id precisa ser kebab-case sem acento (ex.: meu-item)");
  }
  if (typeof item.name !== "string" || item.name.trim() === "") throw invalid(kind, item, "falta o nome");
  if (Object.hasOwn(map, item.id) && !map[item.id].custom) {
    throw new RuleError("CUSTOM_ID_CONFLICT", `O id "${item.id}" já pertence a um item do PDF; escolha outro.`);
  }
}

function normalizeExtraordinary(item, catalog) {
  checkBase("funcionário", item, catalog.extraordinary);
  if (!Array.isArray(item.roles) || item.roles.length === 0 || !item.roles.every((r) => has(catalog.roles, r))) {
    throw invalid("funcionário", item, "funções inválidas (use gerente, escriba, avaliador, tesoureiro, guarda ou investigador)");
  }
  const hireCost = item.hireCost ?? null;
  if (hireCost !== null && !isNum(hireCost)) throw invalid("funcionário", item, "custo de contratação inválido");
  const payroll = item.payroll ?? 0;
  if (!isNum(payroll)) throw invalid("funcionário", item, "folha inválida");
  return {
    hireText: hireCost === null ? "" : `${hireCost} po`,
    payrollText: payroll === 0 ? "sem folha" : `${payroll} po`,
    perUnit: false,
    advantageText: "",
    priceText: "",
    effects: {},
    ...item,
    hireCost,
    payroll,
    custom: true
  };
}

function normalizeBusiness(item, catalog) {
  checkBase("negócio", item, catalog.businesses);
  if (!has(catalog.levels, item.level)) throw invalid("negócio", item, "nível deve ser 1, 2 ou 3");
  if (!has(catalog.risks, item.risk)) throw invalid("negócio", item, "risco deve ser baixo, medio ou alto");
  for (const key of ["capital", "dc", "profit"]) {
    if (!isNum(item[key])) throw invalid("negócio", item, `${key} precisa ser um número ≥ 0`);
  }
  if (!Number.isInteger(item.progress) || item.progress < 1) {
    throw invalid("negócio", item, "progresso precisa ser um inteiro ≥ 1");
  }
  if (!has(catalog.skills, item.skill)) throw invalid("negócio", item, "perícia inválida");
  // B1 (D-380): atributo opcional; padrão = o da perícia. O texto do teste é sempre recalculado.
  const ability = item.ability ?? catalog.skills[item.skill].ability;
  if (!has(catalog.abilities, ability)) throw invalid("negócio", item, "atributo inválido (use str, dex, con, int, wis ou cha)");
  return { ...item, ability, skillText: checkLabel(item.skill, ability), custom: true };
}

function normalizeClient(item, catalog) {
  checkBase("cliente", item, catalog.clients);
  if (!has(catalog.levels, item.level)) throw invalid("cliente", item, "nível deve ser 1, 2 ou 3");
  if (!isNum(item.deposit)) throw invalid("cliente", item, "depósito precisa ser um número ≥ 0");
  if (!isNum(item.income)) throw invalid("cliente", item, "renda precisa ser um número ≥ 0");
  return { depositText: `${item.deposit} po`, text: "", effects: {}, ...item, custom: true };
}

const MERGERS = {
  extraordinary: normalizeExtraordinary,
  businesses: normalizeBusiness,
  clients: normalizeClient
};

/**
 * Junta itens personalizados do mestre ao catálogo, sem mutar a entrada (D-31).
 * @param {object} catalog catálogo de origem (ex.: defaultCatalog())
 * @param {{extraordinary?: object[], businesses?: object[], clients?: object[]}} [custom]
 * @returns {Readonly<object>} novo catálogo congelado
 */
export function mergeCustom(catalog, custom = {}) {
  const next = { ...catalog };
  for (const [key, normalize] of Object.entries(MERGERS)) {
    const list = custom?.[key];
    if (list === undefined || list === null) continue;
    if (!Array.isArray(list)) {
      throw new RuleError("CUSTOM_INVALID", `Itens personalizados "${key}" precisam ser uma lista.`);
    }
    const map = { ...catalog[key] };
    for (const item of list) {
      const view = { ...next, [key]: map };
      const normalized = normalize(structuredClone(item), view);
      map[normalized.id] = normalized;
    }
    next[key] = deepFreeze(map);
  }
  return Object.freeze(next);
}
