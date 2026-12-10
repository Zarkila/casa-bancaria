/**
 * Rolagens com descrição — contrato de rolagem v2 (docs/ARQUITETURA.md, "Versão 1.1").
 * Fonte: ARQUITETURA v1.1 (janela interativa do descanso, B6); D-349.
 *
 * `ctx.roller(formula, meta?)` → Promise<{ total, terms?, dice?, mode?, extraBonus? }>. O `meta` descreve a
 * rolagem para a interface mostrar ANTES de rolar: { kind, label, secret?, dc?, bonusParts?, mode?, table?, context? }.
 *
 * Teste d20 (negócio, investigação, assalto) — `rollCheck(c, spec)`:
 *   - chama o roller UMA vez com "1d20" e `meta.kind = "check"`; o tipo do teste vai em `meta.checkType`
 *     ("investigation" | "business" | "assault"; null se não informado);
 *   - a resposta pode trazer fontes adicionais de `advantage` e `disadvantage`,
 *     `dice` (os d20 já rolados pela interface, ex.: os dois da vantagem) e `extraBonus` (bônus dado na hora
 *     pelo Mestre, soma ao total);
 *   - sem `dice`, o d20 é `total`; com vantagem/desvantagem e só um dado, pede um segundo "1d20"
 *     (meta igual, com `second: true`) — é o que `scriptedRoller` faz nos testes;
 *   - vantagem = maior d20; desvantagem = menor; sem modo = o primeiro.
 *   Bônus: `bonusParts` (fixos) + `extraBonusParts` (manuais, ex.: bônus manuais da B5; marcados manual: true).
 *   Sem CD (`dc` null/ausente): margin e success = null.
 *
 * API
 *   ROLL_MODES ............................ ["advantage", "disadvantage"]
 *   combineMode(advantage, disadvantage) → "advantage" | "disadvantage" | null (as duas se anulam — 5e)
 *   async rollCheck(c, spec) → { dice, die, bonus, extraBonus, total, dc, margin, success, mode, parts }
 *     spec = { checkType?, label, dc?, bonusParts?: [{label, value, manual?}], extraBonusParts?, mode?, secret?, context? }
 *
 * Códigos de erro: INVALID_MODE, INVALID_BONUS, INVALID_ROLL.
 */
import { RuleError } from "./util.mjs";

/** Modos válidos de um teste d20 (null = normal). */
export const ROLL_MODES = Object.freeze(["advantage", "disadvantage"]);

/**
 * Junta fontes de vantagem e desvantagem: as duas juntas se anulam (regra do D&D 5.5).
 * @param {boolean} advantage @param {boolean} disadvantage @returns {"advantage"|"disadvantage"|null}
 */
export function combineMode(advantage, disadvantage) {
  if (advantage && !disadvantage) return "advantage";
  if (disadvantage && !advantage) return "disadvantage";
  return null;
}

/** Soma os ajustes às fontes das regras, preservando as que já se anulam. */
export function adjustedMode(rules, adjustments) {
  return combineMode(
    rules.advantage || adjustments.advantage === true,
    rules.disadvantage || adjustments.disadvantage === true
  );
}

function checkMode(mode) {
  if (mode === undefined || mode === null) return null;
  if (!ROLL_MODES.includes(mode)) {
    throw new RuleError("INVALID_MODE", `Modo de rolagem inválido: ${mode} (use advantage, disadvantage ou null).`);
  }
  return mode;
}

function checkParts(parts, manual) {
  if (parts === undefined || parts === null) return [];
  if (!Array.isArray(parts)) throw new RuleError("INVALID_BONUS", "As parcelas de bônus devem ser uma lista.");
  return parts.map((p) => {
    if (!p || typeof p.value !== "number" || !Number.isFinite(p.value)) {
      throw new RuleError("INVALID_BONUS", `Bônus inválido: ${p?.label ?? "sem nome"} = ${p?.value}.`);
    }
    const part = { label: String(p.label ?? "Bônus"), value: p.value };
    if (manual || p.manual === true) part.manual = true;
    return part;
  });
}

function checkDie(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new RuleError("INVALID_ROLL", `Resultado de d20 inválido: ${value}.`);
  }
  return value;
}

/**
 * Teste d20 com descrição (contrato v2): rola, aplica vantagem/desvantagem, soma bônus e compara com a CD.
 * @param {{roller:Function}} c contexto com o roller
 * @param {{checkType?:string, label:string, dc?:number|null, bonusParts?:object[], extraBonusParts?:object[],
 *   mode?:"advantage"|"disadvantage"|null, modeSources?:object, secret?:boolean, context?:object}} spec
 * @returns {Promise<{dice:number[], die:number, bonus:number, extraBonus:number, total:number, dc:number|null,
 *   margin:number|null, success:boolean|null, mode:"advantage"|"disadvantage"|null, parts:object[]}>}
 */
export async function rollCheck(c, spec) {
  const parts = [...checkParts(spec.bonusParts, false), ...checkParts(spec.extraBonusParts, true)];
  const dc = typeof spec.dc === "number" ? spec.dc : null;
  const base = checkMode(spec.mode);
  const modeSources = {
    advantage: base === "advantage" || spec.modeSources?.advantage === true,
    disadvantage: base === "disadvantage" || spec.modeSources?.disadvantage === true
  };
  const meta = {
    kind: "check",
    checkType: spec.checkType ?? null,
    label: spec.label,
    secret: spec.secret === true,
    dc,
    bonusParts: parts.map((p) => ({ ...p })),
    modeSources,
    mode: combineMode(modeSources.advantage, modeSources.disadvantage),
    context: spec.context ?? null
  };
  const r = await c.roller("1d20", meta);
  // A forma antiga "mode" ainda pode acrescentar uma fonte, e nunca apaga uma que já se aplica.
  const extraMode = checkMode(r.mode);
  const mode = adjustedMode(modeSources, {
    advantage: r.advantage === true || extraMode === "advantage",
    disadvantage: r.disadvantage === true || extraMode === "disadvantage"
  });
  const dice = Array.isArray(r.dice) && r.dice.length > 0 ? r.dice.map(checkDie) : [checkDie(r.total)];
  if (mode !== null && dice.length < 2) {
    const second = await c.roller("1d20", { ...meta, mode, second: true, label: `${meta.label} (segundo d20)` });
    dice.push(checkDie(second.total));
  }
  let die = dice[0];
  if (mode === "advantage") die = Math.max(...dice);
  if (mode === "disadvantage") die = Math.min(...dice);
  const bonus = parts.reduce((s, p) => s + p.value, 0);
  const extraBonus = typeof r.extraBonus === "number" && Number.isFinite(r.extraBonus) ? r.extraBonus : 0;
  const total = die + bonus + extraBonus;
  const margin = dc === null ? null : total - dc;
  return { dice, die, bonus, extraBonus, total, dc, margin, success: margin === null ? null : margin >= 0, mode, parts };
}
