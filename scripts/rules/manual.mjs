/**
 * Ferramentas manuais do Mestre (v1.1): bônus manuais (B5) e ajustes manuais dos depósitos (B4).
 * Fonte: pedidos do usuário na v1.1 (PLANO §9, B4 e B5); ARQUITETURA "Versão 1.1"; D-390..D-397.
 *
 * Bônus manual (B5) em `bank.manualBonuses`:
 *   { id, name, target: "security"|"business"|"investigation", value (inteiro, pode ser negativo),
 *     mode: null|"advantage"|"disadvantage", active }
 *   - security ....... soma à Segurança (computeSecurity, parte `source: "manual"`, `manual: true`), DENTRO do
 *                      limite +10 (D-390); o modo vale no teste de assalto (1d20 + Segurança).
 *   - business ....... soma a todo teste de negócio (fundador ou gerente); o modo entra na vantagem/desvantagem.
 *   - investigation .. soma a todo teste de investigação (fundador ou investigador); idem.
 *   Bônus desligados (`active: false`) ficam guardados e não valem. A Esfinge não ignora a desvantagem manual
 *   (é decisão do Mestre — D-391). Vantagem e desvantagem de qualquer origem se anulam (combineMode).
 *
 * Ajuste manual de depósito (B4): `adjustDeposit` soma/subtrai SEM mexer em fichas; nunca deixa saldo negativo;
 *   registra no ledger `{ type: "ajuste-manual", kind, targetId, name, amount (delta), before, after, by, at,
 *   note, source: "manual" }`. `by` (nome do usuário) e `at` (data em texto) vêm da camada Foundry (o núcleo não
 *   usa Date). Passar da capacidade do cofre é permitido (é ajuste do Mestre) com o evento de aviso
 *   "deposit-adjust-over-capacity" (D-392). Ajuste da cidade também desloca o alvo da tabela
 *   (`deposits.cityManual`), para a chegada automática não desfazer o ajuste (D-393).
 *
 * API — consultas
 *   MANUAL_TARGETS · MANUAL_MODES · ADJUST_KINDS
 *   manualBonuses(bank, { target?, active? }?) → lista (cópias)
 *   manualBonusEffects(bank, target) → { parts:[{label, value, manual:true, bonusId}], advantage, disadvantage,
 *       names:[nome dos bônus ativos do alvo] }
 *   depositAdjustments(bank) → linhas "ajuste-manual" do ledger (mais antigas primeiro)
 *
 * API — operações ({ bank, events, pending, ... })
 *   addManualBonus(bank, { id?, name, target, value?, mode?, active? }) → { ..., bonus }
 *   updateManualBonus(bank, id, { name?, target?, value?, mode?, active? }) → { ..., bonus }   (liga/desliga, edita)
 *   removeManualBonus(bank, id) → { ..., bonus }
 *   adjustDeposit(bank, { kind: "city"|"client"|"item"|"founder", id?, delta, by, at, note? }, ctx)
 *       → { ..., adjustment }
 *
 * Códigos de erro: INVALID_BONUS, NOT_FOUND, INVALID_AMOUNT, INVALID_ADJUSTMENT, NEGATIVE_BALANCE.
 */
import { RuleError, clone } from "./util.mjs";
import { withDefaults, uniqueId } from "./state.mjs";
import { vaultCapacity, vaultContents } from "./funds.mjs";

/** Alvos de um bônus manual. */
export const MANUAL_TARGETS = Object.freeze(["security", "business", "investigation"]);
/** Modos de um bônus manual (null = só o valor). */
export const MANUAL_MODES = Object.freeze([null, "advantage", "disadvantage"]);
/** O que um ajuste manual de depósito pode mudar. */
export const ADJUST_KINDS = Object.freeze(["city", "client", "item", "founder"]);

const TARGET_TEXT = Object.freeze({ security: "Segurança", business: "testes de negócio", investigation: "testes de investigação" });
const MODE_TEXT = Object.freeze({ advantage: "vantagem", disadvantage: "desvantagem" });
const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);
const nonEmpty = (v) => typeof v === "string" && v.trim() !== "";

function describe(b) {
  const bits = [];
  if (b.value !== 0) bits.push(signed(b.value));
  if (b.mode) bits.push(MODE_TEXT[b.mode]);
  return `${b.name} (${TARGET_TEXT[b.target]}: ${bits.join(", ")}${b.active ? "" : "; desligado"})`;
}

/** Valida e normaliza um bônus manual completo. */
function checkBonus(b) {
  if (!nonEmpty(b.name)) throw new RuleError("INVALID_BONUS", "Dê um nome ao bônus manual.");
  if (!MANUAL_TARGETS.includes(b.target)) {
    throw new RuleError("INVALID_BONUS", `Alvo inválido: ${b.target} (use security, business ou investigation).`);
  }
  if (!Number.isInteger(b.value)) throw new RuleError("INVALID_BONUS", `Valor inválido: ${b.value} (use um número inteiro).`);
  if (!MANUAL_MODES.includes(b.mode)) {
    throw new RuleError("INVALID_BONUS", `Modo inválido: ${b.mode} (use advantage, disadvantage ou nenhum).`);
  }
  if (typeof b.active !== "boolean") throw new RuleError("INVALID_BONUS", "Ligado/desligado deve ser verdadeiro ou falso.");
  if (b.value === 0 && b.mode === null) {
    throw new RuleError("INVALID_BONUS", "O bônus manual precisa de um valor diferente de zero ou de vantagem/desvantagem.");
  }
  return { id: b.id, name: b.name.trim(), target: b.target, value: b.value, mode: b.mode, active: b.active };
}

function findBonus(bank, id) {
  const b = bank.manualBonuses.find((x) => x.id === id);
  if (!b) throw new RuleError("NOT_FOUND", `Bônus manual não encontrado: ${id}.`);
  return b;
}

/**
 * Bônus manuais do banco, filtrados por alvo e/ou se estão ligados.
 * @param {object} bank @param {{target?:string, active?:boolean}} [filter] @returns {object[]}
 */
export function manualBonuses(bank, filter = {}) {
  return clone(bank.manualBonuses.filter((b) =>
    (filter.target === undefined || b.target === filter.target) && (filter.active === undefined || b.active === filter.active)));
}

/**
 * O que os bônus manuais LIGADOS de um alvo fazem numa rolagem: parcelas (valor ≠ 0, `manual: true`) e se há
 * vantagem/desvantagem manual.
 * @param {object} bank @param {"security"|"business"|"investigation"} target
 * @returns {{parts:{label:string, value:number, manual:true, bonusId:string}[], advantage:boolean,
 *   disadvantage:boolean, names:string[]}}
 */
export function manualBonusEffects(bank, target) {
  const list = bank.manualBonuses.filter((b) => b.active && b.target === target);
  return {
    parts: list.filter((b) => b.value !== 0).map((b) => ({ label: b.name, value: b.value, manual: true, bonusId: b.id })),
    advantage: list.some((b) => b.mode === "advantage"),
    disadvantage: list.some((b) => b.mode === "disadvantage"),
    names: list.map((b) => b.name)
  };
}

/**
 * Cria um bônus manual (B5). Padrões: value 0, mode null, active true.
 * @param {object} bank @param {{id?:string, name:string, target:string, value?:number, mode?:string|null,
 *   active?:boolean}} spec
 * @returns {{bank:object, events:object[], pending:object[], bonus:object}}
 * @throws {RuleError} INVALID_BONUS
 */
export function addManualBonus(bank, spec) {
  const s = spec ?? {};
  const ids = bank.manualBonuses.map((b) => b.id);
  if (s.id !== undefined && (!nonEmpty(s.id) || ids.includes(s.id))) {
    throw new RuleError("INVALID_BONUS", `Id de bônus inválido ou repetido: ${s.id}.`);
  }
  const bonus = checkBonus({
    id: s.id ?? uniqueId(ids, "bonus"), name: s.name, target: s.target, value: s.value ?? 0, mode: s.mode ?? null,
    active: s.active ?? true
  });
  const next = clone(bank);
  next.manualBonuses.push(bonus);
  return {
    bank: next,
    events: [{ type: "manual-bonus-added", bonus: clone(bonus), text: `Bônus manual criado: ${describe(bonus)}.` }],
    pending: [],
    bonus: clone(bonus)
  };
}

/**
 * Edita um bônus manual (nome, alvo, valor, modo) ou liga/desliga (`active`).
 * @param {object} bank @param {string} id @param {{name?:string, target?:string, value?:number,
 *   mode?:string|null, active?:boolean}} changes
 * @returns {{bank:object, events:object[], pending:object[], bonus:object}}
 * @throws {RuleError} NOT_FOUND, INVALID_BONUS
 */
export function updateManualBonus(bank, id, changes) {
  const old = findBonus(bank, id);
  const ch = changes ?? {};
  const pick = (key) => (ch[key] === undefined ? old[key] : ch[key]);
  const bonus = checkBonus({ id, name: pick("name"), target: pick("target"), value: pick("value"), mode: pick("mode"), active: pick("active") });
  const next = clone(bank);
  next.manualBonuses = next.manualBonuses.map((b) => (b.id === id ? bonus : b));
  const onlyToggle = Object.keys(ch).every((k) => k === "active");
  const text = onlyToggle
    ? `Bônus manual ${bonus.active ? "ligado" : "desligado"}: ${describe(bonus)}.`
    : `Bônus manual alterado: ${describe(bonus)}.`;
  return { bank: next, events: [{ type: "manual-bonus-updated", bonus: clone(bonus), text }], pending: [], bonus: clone(bonus) };
}

/**
 * Remove um bônus manual.
 * @param {object} bank @param {string} id
 * @returns {{bank:object, events:object[], pending:object[], bonus:object}}
 * @throws {RuleError} NOT_FOUND
 */
export function removeManualBonus(bank, id) {
  const bonus = clone(findBonus(bank, id));
  const next = clone(bank);
  next.manualBonuses = next.manualBonuses.filter((b) => b.id !== id);
  return { bank: next, events: [{ type: "manual-bonus-removed", bonus, text: `Bônus manual removido: ${bonus.name}.` }], pending: [], bonus };
}

/** Lê e grava o valor ajustado de cada tipo; devolve { name, targetId, get, set }. */
function adjustTarget(bank, kind, id) {
  if (kind === "city") {
    return {
      name: "Depósitos da cidade", targetId: null,
      get: () => bank.deposits.city,
      set: (v, delta) => {
        bank.deposits.city = v;
        bank.deposits.cityManual = (bank.deposits.cityManual ?? 0) + delta;
      }
    };
  }
  if (kind === "founder") {
    return { name: "Ouro do fundador no cofre", targetId: null, get: () => bank.funds.founder, set: (v) => { bank.funds.founder = v; } };
  }
  const list = kind === "client" ? bank.clients : bank.funds.items;
  const entry = list.find((x) => x.id === id);
  if (!entry) throw new RuleError("NOT_FOUND", `${kind === "client" ? "Cliente" : "Item"} não encontrado no cofre: ${id}.`);
  const key = kind === "client" ? "amount" : "value";
  return {
    name: kind === "client" ? `Cliente: ${entry.name}` : `Gema/objeto: ${entry.name}`, targetId: id,
    get: () => entry[key] ?? 0,
    set: (v) => { entry[key] = v; }
  };
}

/**
 * Ajuste manual de um depósito pelo Mestre (B4): soma/subtrai `delta` po da cidade, de um cliente (`amount`, o
 * que está no cofre), de uma gema/objeto (`value`) ou do ouro do fundador no cofre (D-394), sem mexer nas fichas.
 * Nunca deixa negativo (NEGATIVE_BALANCE). Registra no ledger (histórico: data, valor, quem). Passar da
 * capacidade é permitido, com aviso (D-392).
 * @param {object} bank
 * @param {{kind:"city"|"client"|"item"|"founder", id?:string, delta:number, by:string, at:string, note?:string}} spec
 * @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], adjustment:object}}
 * @throws {RuleError} INVALID_ADJUSTMENT, INVALID_AMOUNT, NOT_FOUND, NEGATIVE_BALANCE
 */
export function adjustDeposit(bank, spec, ctx) {
  const c = withDefaults(ctx);
  const { kind, id, delta, by, at, note } = spec ?? {};
  if (!ADJUST_KINDS.includes(kind)) {
    throw new RuleError("INVALID_ADJUSTMENT", `Tipo de ajuste inválido: ${kind} (use city, client, item ou founder).`);
  }
  if (typeof delta !== "number" || !Number.isFinite(delta) || delta === 0) {
    throw new RuleError("INVALID_AMOUNT", `Valor do ajuste inválido: ${delta} (po, diferente de zero).`);
  }
  if (!nonEmpty(by) || !nonEmpty(at)) {
    throw new RuleError("INVALID_ADJUSTMENT", "O ajuste precisa de quem fez (by) e da data (at).");
  }
  if (note !== undefined && note !== null && typeof note !== "string") {
    throw new RuleError("INVALID_ADJUSTMENT", "A observação do ajuste deve ser um texto.");
  }
  const next = clone(bank);
  const t = adjustTarget(next, kind, id);
  const before = t.get();
  const after = before + delta;
  if (after < 0) {
    throw new RuleError("NEGATIVE_BALANCE", `${t.name}: ${before} po ${signed(delta)} ficaria negativo.`);
  }
  t.set(after, delta);
  const memo = nonEmpty(note) ? ` — ${note.trim()}` : "";
  const text = `Ajuste manual (${by}, ${at}): ${t.name} ${before} → ${after} po (${signed(delta)})${memo}.`;
  const adjustment = {
    rest: next.clock.rest, type: "ajuste-manual", source: "manual", kind, targetId: t.targetId, name: t.name,
    amount: delta, before, after, by, at, note: nonEmpty(note) ? note.trim() : null, text
  };
  next.ledger.push(adjustment);
  const events = [{ type: "deposit-adjusted", adjustment: clone(adjustment), text }];
  if (delta > 0 && (kind === "city" || kind === "client")) {
    const excess = vaultContents(next, c).limited - vaultCapacity(next, c);
    if (excess > 0) {
      events.push({
        type: "deposit-adjust-over-capacity", excess,
        text: `Aviso: depósitos da cidade e clientes passam da capacidade do cofre em ${excess} po (ajuste do Mestre, permitido).`
      });
    }
  }
  return { bank: next, events, pending: [], adjustment: clone(adjustment) };
}

/**
 * Histórico dos ajustes manuais de depósitos (linhas "ajuste-manual" do ledger), mais antigos primeiro.
 * @param {object} bank @returns {object[]}
 */
export function depositAdjustments(bank) {
  return clone(bank.ledger.filter((l) => l.type === "ajuste-manual"));
}
