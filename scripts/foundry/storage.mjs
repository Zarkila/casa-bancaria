/**
 * Armazenamento dos bancos na setting de mundo `casa-bancaria.banks` = { schemaVersion, banks: {id: Bank} }.
 *
 *   getBanks() → {id: Bank} ............ cópia; cada banco já migrado (migrateBank). Jogador (B3): a visão sem os
 *                                        segredos do Mestre (rules/secrets.mjs playerView — segredo só na interface, D-420)
 *   getBank(id) → Bank|null
 *   bankForActor(actorId) → Bank|null .. banco cujo fundador é o ator
 *   saveBank(bank) → Promise<Bank> ..... migra + valida e grava (só o mestre)
 *   deleteBank(id) → Promise<boolean> .. apaga (só o mestre)
 *   createBankFor(actor, {name, settlement, authorized, contributors}) → Promise<{bank, events, pending}>
 *       um banco por fundador + createBank (state.mjs) + débito do custo nas fichas + gravação.
 *   outdatedBanks() → [{id, name, version}] .. bancos gravados num formato antigo (schemaVersion < atual)
 *   migrateStoredBanks({at}) → Promise<{migrated, failed, backup}>  (só o Mestre — D-305)
 *       antes de migrar, guarda a cópia `casa-bancaria.banksBackup` = { at, fromVersion, toVersion, banks }
 *       (não sobrescreve uma cópia já feita da mesma versão de origem; só acrescenta bancos que faltam nela); depois migrateBank(bank, ctx) e grava.
 *   getBackup() → { at, fromVersion, toVersion, banks } | null
 *
 * Todo save/delete dispara, em todos os clientes, Hooks "casa-bancaria.bankUpdated" (ver settings.mjs).
 */
import { MODULE_ID, defaultBanksValue } from "./settings.mjs";
import { actorGold, debitGold } from "./actors.mjs";
import { makeCtx, makeCatalog } from "./dice.mjs";
import { RuleError } from "../rules/util.mjs";
import { playerView } from "../rules/secrets.mjs";
import {
  SCHEMA_VERSION, migrateBank, validateBank, createBank, assertOneBankPerFounder, uniqueId
} from "../rules/state.mjs";

const bankOperations = new Map();
let bankWrites = Promise.resolve();

/** Operação em andamento neste navegador, ou undefined. A promessa termina quando o banco fica livre. */
export function pendingBankOperation(bankId) {
  return bankOperations.get(bankId);
}

/** Reserva o banco até o fim de uma alteração ou descanso. Devolve a função de liberação, ou null se ocupado. */
export function beginBankOperation(bankId) {
  if (bankOperations.has(bankId)) return null;
  const { promise, resolve } = Promise.withResolvers();
  bankOperations.set(bankId, promise);
  return () => {
    bankOperations.delete(bankId);
    resolve();
  };
}

/** Cada gravação relê a setting inteira depois da anterior, inclusive para bancos diferentes. */
function writeBanks(update) {
  const write = bankWrites.then(async () => {
    const store = readStore();
    if (update(store)) await game.settings.set(MODULE_ID, "banks", store);
    else return false;
    return true;
  });
  bankWrites = write.catch(() => {});
  return write;
}

function readStore() {
  const raw = game.settings.get(MODULE_ID, "banks");
  const value = raw && typeof raw === "object" ? foundry.utils.deepClone(raw) : defaultBanksValue();
  if (!value.banks || typeof value.banks !== "object") value.banks = {};
  return value;
}

function assertGM() {
  if (!game.user?.isGM) throw new RuleError("GM_ONLY", "Só o mestre pode alterar os bancos.");
}

/** Todos os bancos do mundo (cópias migradas). @returns {Record<string, object>} */
export function getBanks() {
  const { banks } = readStore();
  const out = {};
  for (const [id, bank] of Object.entries(banks)) {
    try {
      // Catálogo do mundo (com os personalizados) só quando o banco ainda está num formato antigo.
      const old = typeof bank?.schemaVersion !== "number" || bank.schemaVersion < SCHEMA_VERSION;
      const full = migrateBank(bank, old ? { catalog: makeCatalog() } : undefined);
      out[id] = game.user?.isGM ? full : playerView(full);
    } catch (err) {
      console.error(`${MODULE_ID} | banco "${id}" não pôde ser lido:`, err);
    }
  }
  return out;
}

/** Um banco pelo id (cópia) ou null. @param {string} id @returns {object|null} */
export function getBank(id) {
  return getBanks()[id] ?? null;
}

/** Banco fundado pelo ator (D-14: no máximo um) ou null. @param {string} actorId @returns {object|null} */
export function bankForActor(actorId) {
  if (!actorId) return null;
  return Object.values(getBanks()).find((b) => b.founderActorId === actorId) ?? null;
}

/**
 * Grava um banco (migra e valida antes). Só o mestre.
 * @param {object} bank @returns {Promise<object>} banco gravado
 * @throws {RuleError} GM_ONLY, INVALID_BANK
 */
export async function saveBank(bank) {
  assertGM();
  const next = migrateBank(bank, bank?.schemaVersion < SCHEMA_VERSION ? { catalog: makeCatalog() } : undefined);
  const { ok, errors } = validateBank(next);
  if (!ok) throw new RuleError("INVALID_BANK", `O banco tem dados inválidos: ${errors.join("; ")}.`);
  await writeBanks((store) => {
    store.schemaVersion = SCHEMA_VERSION;
    store.banks[next.id] = next;
    return true;
  });
  return foundry.utils.deepClone(next);
}

/**
 * Apaga um banco. Só o mestre.
 * @param {string} id @returns {Promise<boolean>} true se existia
 */
export async function deleteBank(id) {
  assertGM();
  return writeBanks((store) => {
    if (!Object.hasOwn(store.banks, id)) return false;
    delete store.banks[id];
    return true;
  });
}

/**
 * Id legível a partir do nome ("Banco do Porto" → "banco-do-porto"), sem acento.
 * @param {string} name @returns {string}
 */
export function slugify(name) {
  const slug = String(name ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "banco";
}

/**
 * Funda um banco para o ator: confere um banco por fundador (R-REQ-05), o ouro nas fichas (R-REQ-01),
 * chama createBank (state.mjs), tira o custo das fichas de quem paga e grava.
 * @param {Actor} actor fundador
 * @param {{name:string, settlement:string, authorized:boolean,
 *   contributors?:{actorId:string, amount:number}[]}} args contributors = aliados dividindo o custo
 *   (R-REQ-06); padrão: o fundador paga tudo.
 * @returns {Promise<{bank:object, events:object[], pending:object[], debits:object[]}>}
 * @throws {RuleError} GM_ONLY, ONE_BANK_PER_FOUNDER, NOT_AUTHORIZED, INSUFFICIENT_FUNDS, UNKNOWN_ACTOR...
 */
export async function createBankFor(actor, { name, settlement, authorized, contributors } = {}) {
  assertGM();
  if (!actor?.id) throw new RuleError("UNKNOWN_ACTOR", "Escolha o personagem fundador.");
  const banks = getBanks();
  assertOneBankPerFounder(banks, actor.id);

  const payers = (contributors?.length ? contributors : null)?.map((c) => ({ ...c }));
  const involved = new Map([[actor.id, actor]]);
  for (const c of payers ?? []) {
    const a = game.actors.get(c.actorId);
    if (!a) throw new RuleError("UNKNOWN_ACTOR", `Personagem não encontrado: ${c.actorId}.`);
    involved.set(a.id, a);
  }
  const available = [...involved.values()].reduce((sum, a) => sum + actorGold(a), 0);
  // Ids já gravados (inclusive bancos ilegíveis, para nunca sobrescrever): mesmo nome → "-2", "-3"...
  const id = uniqueId(Object.keys(readStore().banks), slugify(name));
  const ctx = makeCtx();
  const result = createBank(
    { id, name, founderActorId: actor.id, founderName: actor.name, settlement, authorized,
      contributors: payers ?? undefined, available },
    ctx
  );

  // Cada um precisa ter a sua parte (createBank só confere a soma). Mesmo aliado repetido → partes somadas.
  const byActor = new Map();
  for (const s of payers ?? [{ actorId: actor.id, amount: ctx.catalog.levels[1].cost }]) {
    byActor.set(s.actorId, (byActor.get(s.actorId) ?? 0) + s.amount);
  }
  const shares = [...byActor].map(([actorId, amount]) => ({ actorId, amount }));
  for (const s of shares) {
    const a = involved.get(s.actorId);
    if (actorGold(a) < s.amount) {
      throw new RuleError("INSUFFICIENT_FUNDS", `${a.name} tem só ${actorGold(a)} po; a parte dele é ${s.amount} po.`);
    }
  }
  const debits = [];
  for (const s of shares) {
    const a = involved.get(s.actorId);
    if (s.amount > 0) debits.push({ actorId: a.id, actorName: a.name, ...(await debitGold(a, s.amount)) });
  }
  const bank = await saveBank(result.bank);
  return { ...result, bank, debits };
}

/* ------------------------------------------------------------------ migração com cópia de segurança (D-305) */

const versionOf = (bank) => (typeof bank?.schemaVersion === "number" ? bank.schemaVersion : 0);

/** Bancos gravados num formato antigo. @returns {{id:string, name:string, version:number}[]} */
export function outdatedBanks() {
  const { banks } = readStore();
  return Object.entries(banks)
    .filter(([, b]) => versionOf(b) < SCHEMA_VERSION)
    .map(([id, b]) => ({ id, name: b?.name ?? id, version: versionOf(b) }));
}

/** Cópia de segurança guardada antes da última migração (ou null). */
export function getBackup() {
  const value = game.settings.get(MODULE_ID, "banksBackup");
  return value && typeof value === "object" && value.banks ? foundry.utils.deepClone(value) : null;
}

/**
 * Migra para o formato atual os bancos gravados num formato antigo, guardando antes uma cópia de segurança de
 * TODOS os bancos na setting `casa-bancaria.banksBackup` (D-305). Uma cópia já existente da mesma versão de
 * origem não é sobrescrita (a primeira cópia é a que vale); só ganha os bancos antigos que ainda não estão nela
 * (backup = true quando a cópia foi gravada ou completada agora). Bancos que não puderem ser migrados ficam como
 * estão (e aparecem em `failed`). Só o Mestre.
 * @param {{at?:string}} [opts] at = data/hora local já formatada
 * @returns {Promise<{migrated:{id:string,name:string,from:number}[], failed:{id:string,name:string,error:string}[],
 *   backup:boolean}>}
 */
export async function migrateStoredBanks({ at } = {}) {
  assertGM();
  const store = readStore();
  const old = Object.entries(store.banks).filter(([, b]) => versionOf(b) < SCHEMA_VERSION);
  if (old.length === 0) return { migrated: [], failed: [], backup: false };
  const fromVersion = Math.min(...old.map(([, b]) => versionOf(b)));
  const existing = getBackup();
  let backup = false;
  if (!existing || existing.fromVersion !== fromVersion) {
    await game.settings.set(MODULE_ID, "banksBackup", {
      at: at ?? new Date().toLocaleString("pt-BR"),
      fromVersion,
      toVersion: SCHEMA_VERSION,
      banks: foundry.utils.deepClone(store.banks)
    });
    backup = true;
  } else {
    // A primeira cópia vale (não sobrescreve), mas um banco antigo que ainda não está nela (ex.: importado depois)
    // entra na cópia ANTES de ser migrado — nenhum banco é migrado sem cópia (D-305/D-397).
    const missing = old.filter(([id]) => !Object.hasOwn(existing.banks, id));
    if (missing.length > 0) {
      for (const [id, bank] of missing) existing.banks[id] = foundry.utils.deepClone(bank);
      await game.settings.set(MODULE_ID, "banksBackup", existing);
      backup = true;
    }
  }
  const ctx = { catalog: makeCatalog() };
  const migrated = [];
  const failed = [];
  for (const [id, bank] of old) {
    try {
      const next = migrateBank(bank, ctx);
      const { ok, errors } = validateBank(next);
      if (!ok) throw new Error(errors.join("; "));
      store.banks[id] = next;
      migrated.push({ id, name: next.name, from: versionOf(bank) });
    } catch (err) {
      console.error(`${MODULE_ID} | banco "${id}" não pôde ser migrado:`, err);
      failed.push({ id, name: bank?.name ?? id, error: err?.message ?? String(err) });
    }
  }
  if (migrated.length > 0) {
    await writeBanks((latest) => {
      for (const { id } of migrated) {
        if (Object.hasOwn(latest.banks, id) && versionOf(latest.banks[id]) < SCHEMA_VERSION) {
          latest.banks[id] = store.banks[id];
        }
      }
      latest.schemaVersion = SCHEMA_VERSION;
      return true;
    });
  }
  return { migrated, failed, backup };
}
