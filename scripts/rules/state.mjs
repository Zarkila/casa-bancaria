/**
 * Estado do banco (forma canônica), fundação, migração e utilidades de contexto.
 * Fonte: PDF p.1 ("Requisitos", "Como montar o banco", "Níveis e equipe"); D-14, D-15, D-19.
 *
 * API
 *   SCHEMA_VERSION ............................ versão atual do formato do banco (1)
 *   withDefaults(ctx) → ctx ................... devolve { ...ctx, catalog } com defaultCatalog() se faltar
 *   uniqueId(existingIds, prefix) → string .... id determinístico ("prefix", "prefix-2", ...) sem colisão
 *   blankBank() → Bank ........................ banco vazio com TODOS os campos canônicos (sem validação)
 *       `restRun` = cursor do descanso longo em andamento (engine.mjs, D-260); null = nenhum. Bancos
 *       salvos antes dele não têm o campo: leia com `bank.restRun ?? null`.
 *       `vault.credit` = crédito do cofre de carvalho incluso no nível ainda não usado ({size, value} ou null —
 *       G02, D-300, D-321). Bancos salvos antes não têm o campo: leia com `bank.vault.credit ?? null`
 *       (vault.mjs: vaultCredit). A migração v1 → v2 que grava o campo é da G06.
 *   createBank(args, ctx) → {bank, events, pending}
 *       args = { id, name, founderActorId, founderName, settlement, authorized,
 *                contributors?: [{actorId, amount}], available?: number }
 *       - exige authorized === true (NOT_AUTHORIZED) e povoado informado (R-REQ-02);
 *       - se `available` (ouro do fundador + aliados nas fichas) for informado e menor que o custo
 *         do nível 1 → INSUFFICIENT_FUNDS (R-REQ-01). A camada Foundry confere as fichas;
 *       - paga o custo do nível 1 por fora do cofre (ledger source "external"); `contributors`
 *         (aliados dividindo custos, R-REQ-06) precisam somar o custo; padrão = o fundador paga tudo;
 *       - nasce com nível 0, cofre incluso (arca de carvalho reforçado) e a obra do nível 1
 *         (5 descansos). O nível 1 é aplicado por completeLevel() (construction.mjs).
 *   assertOneBankPerFounder(banks, founderActorId) ... RuleError ONE_BANK_PER_FOUNDER (R-REQ-05)
 *       banks = lista de bancos ou mapa {id: Bank}.
 *   migrateBank(bank) → Bank .................. leva qualquer versão antiga até SCHEMA_VERSION
 *       (preenche campos faltantes); versão futura → SCHEMA_TOO_NEW. Para criar a versão 2:
 *       acrescente MIGRATIONS[1] = (bank) => {...} e suba SCHEMA_VERSION.
 *   validateBank(bank) → { ok, errors } ....... checagem básica de forma (não lança).
 *
 * Códigos de erro: INVALID_BANK, NOT_AUTHORIZED, INSUFFICIENT_FUNDS, CONTRIBUTIONS_MISMATCH,
 *   ONE_BANK_PER_FOUNDER, SCHEMA_TOO_NEW.
 */
import { RuleError, clone } from "./util.mjs";
import { defaultCatalog } from "./data/index.mjs";
import { pay } from "./funds.mjs";
import { startConstruction } from "./construction.mjs";

export const SCHEMA_VERSION = 1;

/**
 * Completa o contexto das regras: usa defaultCatalog() quando ctx.catalog falta.
 * @param {object} [ctx] @returns {object} novo contexto (não muta a entrada)
 */
export function withDefaults(ctx) {
  const base = ctx ?? {};
  return base.catalog ? base : { ...base, catalog: defaultCatalog() };
}

/**
 * Gera um id que não colide com os existentes: "prefix", depois "prefix-2", "prefix-3"...
 * @param {Iterable<string>} existingIds @param {string} prefix @returns {string}
 */
export function uniqueId(existingIds, prefix) {
  const used = new Set(existingIds);
  if (!used.has(prefix)) return prefix;
  let n = 2;
  while (used.has(`${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
}

/** Banco vazio com todos os campos canônicos (docs/ARQUITETURA.md). @returns {object} */
export function blankBank() {
  return {
    schemaVersion: SCHEMA_VERSION,
    id: "",
    name: "",
    founderActorId: "",
    founderName: "",
    settlement: "",
    authorized: false,
    level: 0,
    founderPresent: false,
    clock: { rest: 0, openedAtRest: null },
    vault: { material: "carvalho-reforcado", size: "arca", enchantments: [], credit: null },
    funds: { founder: 0, items: [] },
    deposits: { city: 0, debt: 0 },
    staff: [],
    defenses: [],
    modules: [],
    clients: [],
    businesses: [],
    construction: [],
    cooldowns: {},
    effects: [],
    overdraft: 0,
    offers: [],
    dishonest: ["mercadoria-sem-procedencia"],
    ledger: [],
    restRun: null
  };
}

const nonEmpty = (v) => typeof v === "string" && v.trim() !== "";

/**
 * Funda um banco: valida requisitos, paga a fundação por fora e inicia a obra do nível 1.
 * @param {{id:string, name:string, founderActorId:string, founderName?:string, settlement:string,
 *   authorized:boolean, contributors?:{actorId:string, amount:number}[], available?:number}} args
 * @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function createBank(args, ctx) {
  const c = withDefaults(ctx);
  const a = args ?? {};
  for (const key of ["id", "name", "founderActorId"]) {
    if (!nonEmpty(a[key])) throw new RuleError("INVALID_BANK", `Falta o campo "${key}" para fundar o banco.`);
  }
  if (a.authorized !== true) {
    throw new RuleError(
      "NOT_AUTHORIZED",
      "Para fundar o banco é preciso a autorização da autoridade local (senhor, conselho ou guilda)."
    );
  }
  if (!nonEmpty(a.settlement)) {
    throw new RuleError("INVALID_BANK", "Informe o povoado (com comércio regular) onde o banco será fundado.");
  }
  const level1 = c.catalog.levels[1];
  if (a.available !== undefined && a.available < level1.cost) {
    throw new RuleError(
      "INSUFFICIENT_FUNDS",
      `A fundação custa ${level1.cost} po; o fundador e os aliados têm só ${a.available} po.`
    );
  }
  const bank = blankBank();
  Object.assign(bank, {
    id: a.id,
    name: a.name,
    founderActorId: a.founderActorId,
    founderName: a.founderName ?? "",
    settlement: a.settlement,
    authorized: true
  });
  const included = level1.includedVault ?? c.catalog.vaultRules.startingVault;
  bank.vault = { material: included.material, size: included.size, enchantments: [], credit: null };

  const contributors = a.contributors ?? [{ actorId: a.founderActorId, amount: level1.cost }];
  const paid = pay(
    bank,
    level1.cost,
    { source: "external", type: "fundacao", reason: `Fundação: ${level1.name}`, contributors },
    c
  );
  const started = startConstruction(
    paid.bank,
    { kind: "level", targetId: 1, rests: level1.buildRests, cost: level1.cost, data: { name: level1.name } },
    c
  );
  const founded = {
    type: "bank-founded",
    bankId: bank.id,
    text: `${bank.name} foi fundado em ${bank.settlement}. A montagem da ${level1.name} leva ${level1.buildRests} descansos longos.`
  };
  return { bank: started.bank, events: [founded, ...paid.events, ...started.events], pending: [] };
}

/**
 * Garante um banco por personagem fundador (R-REQ-05 / D-14).
 * @param {object[]|Record<string,object>} banks @param {string} founderActorId
 * @throws {RuleError} ONE_BANK_PER_FOUNDER
 */
export function assertOneBankPerFounder(banks, founderActorId) {
  const list = Array.isArray(banks) ? banks : Object.values(banks ?? {});
  const existing = list.find((b) => b?.founderActorId === founderActorId);
  if (existing) {
    throw new RuleError(
      "ONE_BANK_PER_FOUNDER",
      `Este personagem já mantém uma casa bancária (${existing.name}). Cada personagem pode manter apenas uma.`
    );
  }
}

/** Migrações: MIGRATIONS[v](bank) leva da versão v para v + 1 (mutando a cópia). */
const MIGRATIONS = {
  0: (bank) => {
    const blank = blankBank();
    for (const [key, value] of Object.entries(blank)) {
      if (bank[key] === undefined) bank[key] = value;
    }
    bank.clock = { ...blank.clock, ...bank.clock };
    bank.vault = { ...blank.vault, ...bank.vault };
    bank.funds = { ...blank.funds, ...bank.funds };
    bank.deposits = { ...blank.deposits, ...bank.deposits };
  }
};

/**
 * Atualiza um banco salvo para a versão atual do formato (sem mutar a entrada).
 * @param {object} bank @returns {object}
 * @throws {RuleError} SCHEMA_TOO_NEW
 */
export function migrateBank(bank) {
  const next = clone(bank);
  let version = typeof next.schemaVersion === "number" ? next.schemaVersion : 0;
  if (version > SCHEMA_VERSION) {
    throw new RuleError(
      "SCHEMA_TOO_NEW",
      `Este banco foi salvo por uma versão mais nova do módulo (formato ${version}). Atualize o módulo.`
    );
  }
  while (version < SCHEMA_VERSION) {
    MIGRATIONS[version](next);
    version++;
  }
  next.schemaVersion = SCHEMA_VERSION;
  return next;
}

const ARRAY_FIELDS = [
  "staff", "defenses", "modules", "clients", "businesses", "construction", "effects", "offers", "dishonest", "ledger"
];
const isCount = (v) => Number.isInteger(v) && v >= 0;
const isMoney = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;

/**
 * Checagem básica de forma do banco.
 * @param {object} bank @returns {{ok:boolean, errors:string[]}}
 */
export function validateBank(bank) {
  if (!bank || typeof bank !== "object") return { ok: false, errors: ["o banco não é um objeto"] };
  const errors = [];
  if (bank.schemaVersion !== SCHEMA_VERSION) errors.push("schemaVersion diferente da atual");
  for (const key of ["id", "name", "founderActorId"]) {
    if (!nonEmpty(bank[key])) errors.push(`${key} vazio`);
  }
  if (!Number.isInteger(bank.level) || bank.level < 0 || bank.level > 3) errors.push("level fora de 0..3");
  if (!isCount(bank.clock?.rest)) errors.push("clock.rest inválido");
  const opened = bank.clock?.openedAtRest;
  if (opened !== null && !isCount(opened)) errors.push("clock.openedAtRest inválido");
  if (!nonEmpty(bank.vault?.material) || !nonEmpty(bank.vault?.size)) errors.push("vault inválido");
  const credit = bank.vault?.credit ?? null; // G02: ausente = sem crédito (leitura tolerante)
  if (credit !== null && (!nonEmpty(credit.size) || !isMoney(credit.value))) errors.push("vault.credit inválido");
  if (!isMoney(bank.funds?.founder)) errors.push("funds.founder inválido");
  if (!Array.isArray(bank.funds?.items)) errors.push("funds.items não é lista");
  if (!isMoney(bank.deposits?.city) || !isMoney(bank.deposits?.debt)) errors.push("deposits inválido");
  for (const key of ARRAY_FIELDS) {
    if (!Array.isArray(bank[key])) errors.push(`${key} não é lista`);
  }
  if (!bank.cooldowns || typeof bank.cooldowns !== "object") errors.push("cooldowns inválido");
  if (!isMoney(bank.overdraft)) errors.push("overdraft inválido");
  return { ok: errors.length === 0, errors };
}
