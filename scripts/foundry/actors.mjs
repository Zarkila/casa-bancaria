/**
 * Ouro e perícias das fichas dnd5e.
 *
 * Moedas dnd5e: actor.system.currency = { pp, gp, ep, sp, cp } (platina 10 po, ouro 1, electro 0,5,
 * prata 0,1, cobre 0,01). Internamente tudo é contado em PC (peças de cobre, inteiros) para não errar
 * com vírgulas.
 *
 * Troco (D-230): para gastar X po, usa primeiro as peças de ouro; depois platina, electro, prata e
 * cobre (nessa ordem), cada uma só até o valor que ainda falta; se ainda faltar uma fração, quebra a
 * menor moeda disponível que cubra o resto e devolve o troco em ouro/prata/cobre.
 * Crédito: sempre em peças de ouro; frações viram prata e cobre.
 *
 * Funções puras (testáveis sem Foundry): currencyToCp, cpToPo, planDebit, planCredit.
 * Funções com ficha: actorGold, debitGold, creditGold, founderSkillBonus.
 */
import { RuleError } from "../rules/util.mjs";

/** Valor de cada moeda em PC. */
export const COIN_CP = Object.freeze({ pp: 1000, gp: 100, ep: 50, sp: 10, cp: 1 });
const DENOMS = ["pp", "gp", "ep", "sp", "cp"];
/** Ordem de gasto (D-230). */
const SPEND_ORDER = ["gp", "pp", "ep", "sp", "cp"];
/** Moedas usadas para devolver troco/crédito. */
const CHANGE_ORDER = ["gp", "sp", "cp"];

/**
 * Normaliza as moedas da ficha ({pp,gp,ep,sp,cp} inteiros ≥ 0). O dnd5e aceita moedas fracionárias
 * (ex.: 3,7 po): a fração vira peças de cobre, para não perder valor.
 * @param {object} [currency] @returns {object}
 */
export function normalizeCurrency(currency) {
  const out = {};
  let fractionCp = 0;
  for (const d of DENOMS) {
    const n = Number(currency?.[d]);
    const v = Number.isFinite(n) && n > 0 ? n : 0;
    out[d] = Math.floor(v);
    fractionCp += (v - out[d]) * COIN_CP[d];
  }
  out.cp += Math.floor(fractionCp + 1e-6);
  return out;
}

/** Total das moedas em PC. @param {object} currency @returns {number} */
export function currencyToCp(currency) {
  const c = normalizeCurrency(currency);
  return DENOMS.reduce((sum, d) => sum + c[d] * COIN_CP[d], 0);
}

/** Converte PC em po (2 casas). @param {number} cp @returns {number} */
export function cpToPo(cp) {
  return Math.round(cp) / 100;
}

/** Converte po em PC (arredonda ao cobre). @param {number} po @returns {number} */
export function poToCp(po) {
  return Math.round(po * 100);
}

function assertAmount(po) {
  if (typeof po !== "number" || !Number.isFinite(po) || po < 0) {
    throw new RuleError("INVALID_AMOUNT", `Valor inválido: ${po}.`);
  }
}

function addChange(currency, cp) {
  let rest = cp;
  for (const d of CHANGE_ORDER) {
    const n = Math.floor(rest / COIN_CP[d]);
    currency[d] += n;
    rest -= n * COIN_CP[d];
  }
}

/**
 * Calcula as moedas depois de gastar `po` (D-230). Não muta a entrada.
 * @param {object} currency moedas atuais @param {number} po valor a gastar
 * @returns {object} novas moedas {pp,gp,ep,sp,cp}
 * @throws {RuleError} INVALID_AMOUNT, INSUFFICIENT_FUNDS
 */
export function planDebit(currency, po) {
  assertAmount(po);
  const next = normalizeCurrency(currency);
  let rest = poToCp(po);
  const have = currencyToCp(next);
  if (rest > have) {
    throw new RuleError("INSUFFICIENT_FUNDS", `Faltam moedas: precisa de ${cpToPo(rest)} po e só há ${cpToPo(have)} po.`);
  }
  for (const d of SPEND_ORDER) {
    const n = Math.min(next[d], Math.floor(rest / COIN_CP[d]));
    next[d] -= n;
    rest -= n * COIN_CP[d];
  }
  if (rest > 0) {
    // Toda moeda que sobrou vale mais que o resto: quebra a menor delas e devolve o troco.
    const d = [...DENOMS].reverse().find((x) => next[x] > 0);
    next[d] -= 1;
    addChange(next, COIN_CP[d] - rest);
  }
  return next;
}

/**
 * Calcula as moedas depois de receber `po` (em ouro; frações em prata/cobre). Não muta a entrada.
 * @param {object} currency @param {number} po @returns {object}
 * @throws {RuleError} INVALID_AMOUNT
 */
export function planCredit(currency, po) {
  assertAmount(po);
  const next = normalizeCurrency(currency);
  addChange(next, poToCp(po));
  return next;
}

/** Ouro total da ficha em po (todas as moedas convertidas). @param {Actor} actor @returns {number} */
export function actorGold(actor) {
  return cpToPo(currencyToCp(actor?.system?.currency));
}

async function writeCurrency(actor, next) {
  await actor.update({ "system.currency": next });
  return next;
}

/**
 * Tira `po` das moedas da ficha (D-230: ouro primeiro, depois as outras com troco).
 * @param {Actor} actor @param {number} po
 * @returns {Promise<{before:object, after:object, amount:number}>}
 * @throws {RuleError} INSUFFICIENT_FUNDS se a ficha não tiver o valor
 */
export async function debitGold(actor, po) {
  const before = normalizeCurrency(actor.system.currency);
  const after = planDebit(before, po);
  await writeCurrency(actor, after);
  return { before, after, amount: po };
}

/**
 * Põe `po` na ficha, em peças de ouro (frações em prata/cobre).
 * @param {Actor} actor @param {number} po
 * @returns {Promise<{before:object, after:object, amount:number}>}
 */
export async function creditGold(actor, po) {
  const before = normalizeCurrency(actor.system.currency);
  const after = planCredit(before, po);
  await writeCurrency(actor, after);
  return { before, after, amount: po };
}

/**
 * Bônus total da perícia na ficha dnd5e 6.x (`system.skills[abrev].total`: atributo + proficiência + bônus).
 * Com `ability` diferente do atributo da perícia na ficha (B1, D-381): o total que o próprio dnd5e calcula para a
 * perícia com outro atributo (`actor._prepareSkill(abrev, { ability })`, o mesmo das rolagens/passivas com atributo
 * trocado — inclui o bônus de teste do atributo escolhido); sem essa função, total − mod do atributo da perícia +
 * mod do atributo escolhido (`system.abilities[x].mod`), ex.: Intimidação com Inteligência.
 * @param {Actor} actor @param {string} skillAbbr abreviação dnd5e (inv, his, sur, ins, per, dec, itm...)
 * @param {string} [ability] atributo escolhido (str, dex, con, int, wis, cha); omitido = o da perícia
 * @returns {number}
 * @throws {RuleError} UNKNOWN_SKILL
 */
export function founderSkillBonus(actor, skillAbbr, ability) {
  const skill = actor?.system?.skills?.[skillAbbr];
  if (!skill) throw new RuleError("UNKNOWN_SKILL", `A ficha não tem a perícia "${skillAbbr}".`);
  const total = Number(skill.total ?? 0);
  if (!ability || ability === skill.ability) return total;
  if (typeof actor._prepareSkill === "function") {
    const custom = Number(actor._prepareSkill(skillAbbr, { ability })?.total);
    if (Number.isFinite(custom)) return custom;
  }
  const abilities = actor.system.abilities ?? {};
  const mod = (a) => Number(abilities[a]?.mod ?? 0);
  return total - mod(skill.ability) + mod(ability);
}
