/**
 * Utilidades das janelas: diálogos (DialogV2), execução de ações do núcleo com gravação e cartão de chat,
 * movimentos de ouro nas fichas e o laço de decisões pendentes.
 *
 *   TEMPLATE(name) → caminho do template do módulo
 *   renderHtml(name, data) → Promise<string>
 *   formDialog({title, template, data, html, okLabel, okIcon, width, onRender, extraButtons}) → Promise<object|string|null>
 *       devolve os campos do formulário (FormDataExtended) ou null se cancelado; botão extra → seu action.
 *   confirmDialog({title, html, yesLabel, danger}) → Promise<boolean>
 *   act(bankId, title, fn, {card, throwErrors, quiet}) → Promise<object|null>
 *       fn(bank, ctx) → { bank, events, pending, sheet?: [{actorId, amount, kind:"debit"|"credit"}], card? } | null
 *       Resolve pendências (diálogo de decisão), mexe nas fichas, grava (storage.saveBank), posta o cartão de
 *       chat (sussurrado ao mestre) e mostra RuleError em ui.notifications.warn.
 *       Pedido de jogador (B3): throwErrors = o erro volta a quem pediu (não aparece na tela do Mestre);
 *       quiet = os avisos (warnEvents) não aparecem no Mestre — vão no resultado (`warnings`) para o jogador.
 *   resolvePendings(bank, pending, ctx) → Promise<{bank, events}|null>   null = o mestre cancelou uma decisão obrigatória
 *   sheetEffects(bank, events) → movimentos automáticos (cofre cheio → ficha do fundador; saque além do saldo)
 *   payOptions(bank, source, cost) → { payOpts, sheet }   "cofre" (saldo do fundador) | "ficha" (ficha do fundador)
 *   manualBonusNotes(events) → string[]   linhas "⚑ Bônus manuais aplicados: …" para os cartões de chat (B5)
 *   warnEvents(events) .................. avisos do núcleo que o Mestre precisa ver na hora (ui.notifications.warn)
 */
import { MODULE_ID } from "../settings.mjs";
import * as storage from "../storage.mjs";
import { makeCtx } from "../dice.mjs";
import { actorGold, debitGold, creditGold } from "../actors.mjs";
import { postBankCard } from "../chat.mjs";
import { RuleError } from "../../rules/util.mjs";
import { applyDecision, dismissPending, isBlockingPending } from "../../rules/decisions.mjs";
import { askDecision, describeForUi } from "./decision-dialog.mjs";

/** Caminho de um template do módulo. @param {string} name ex.: "bank/summary" @returns {string} */
export const TEMPLATE = (name) => `modules/${MODULE_ID}/templates/${name}.hbs`;

/** Renderiza um template do módulo. @returns {Promise<string>} */
export async function renderHtml(name, data) {
  return foundry.applications.handlebars.renderTemplate(TEMPLATE(name), data);
}

/** Texto localizado do módulo. */
export const t = (key, data) => (data ? game.i18n.format(`CASA_BANCARIA.${key}`, data) : game.i18n.localize(`CASA_BANCARIA.${key}`));

/** Conteúdo seguro para o DialogV2 (div sem atributos: o HTML vai direto, sem cleanHTML). */
function contentDiv(html) {
  const div = document.createElement("div");
  div.innerHTML = html;
  return div;
}

/**
 * Diálogo com formulário.
 * @returns {Promise<object|string|null>} objeto com os campos (botão OK), action do botão extra, ou null.
 */
export async function formDialog({
  title, template, data = {}, html, okLabel = "Confirmar", okIcon = "fa-solid fa-check", width = 480,
  onRender, extraButtons = [], classes = []
}) {
  const body = html ?? (await renderHtml(template, data));
  const result = await foundry.applications.api.DialogV2.wait({
    window: { title, icon: "fa-solid fa-coins" },
    classes: ["cb-dialog", ...classes],
    position: { width },
    content: contentDiv(`<div class="cb-form">${body}</div>`),
    buttons: [
      {
        action: "ok", label: okLabel, icon: okIcon, default: true,
        callback: (_event, button) => ({ __ok: true, ...new foundry.applications.ux.FormDataExtended(button.form).object })
      },
      ...extraButtons,
      { action: "cancel", label: "Cancelar", icon: "fa-solid fa-xmark", type: "button" }
    ],
    render: (_event, dialog) => onRender?.(dialog.element, dialog),
    rejectClose: false
  });
  if (result && typeof result === "object" && result.__ok) {
    delete result.__ok;
    return result;
  }
  if (typeof result === "string" && result !== "cancel" && result !== "ok") return result;
  return null;
}

/** Diálogo Sim/Não. @returns {Promise<boolean>} */
export async function confirmDialog({ title, html, yesLabel = "Confirmar", danger = false }) {
  const ok = await foundry.applications.api.DialogV2.confirm({
    window: { title, icon: "fa-solid fa-coins" },
    classes: ["cb-dialog", ...(danger ? ["cb-danger"] : [])],
    content: contentDiv(`<div class="cb-form">${html}</div>`),
    yes: { label: yesLabel, icon: danger ? "fa-solid fa-trash" : "fa-solid fa-check", default: true },
    no: { label: "Cancelar", default: false },
    rejectClose: false
  });
  return ok === true;
}

/** Mostra o erro ao mestre: RuleError = aviso com a mensagem do PDF; outros = erro no console. */
export function showError(err) {
  if (err instanceof RuleError || err?.name === "RuleError") {
    ui.notifications.warn(err.message);
    return;
  }
  console.error(`${MODULE_ID} |`, err);
  ui.notifications.error(t("ui.error", { error: err?.message ?? String(err) }));
}

/**
 * Movimentos de ouro nas fichas implicados pelos eventos do núcleo (D-280): ouro do fundador que não coube
 * no cofre ("overflow") vai para a ficha do fundador; o saque além do saldo ("overdraft-withdrawn") vai para
 * a ficha de quem sacou.
 * @param {object} bank @param {object[]} events @returns {{actorId:string, amount:number, kind:string}[]}
 */
export function sheetEffects(bank, events) {
  const out = [];
  for (const e of events ?? []) {
    if (e.type === "overflow" && e.amount > 0) out.push({ actorId: bank.founderActorId, amount: e.amount, kind: "credit" });
    if (e.type === "overdraft-withdrawn" && e.amount > 0) out.push({ actorId: e.actorId ?? bank.founderActorId, amount: e.amount, kind: "credit" });
  }
  return out;
}

/**
 * Aplica movimentos nas fichas: primeiro confere todos os débitos (nada é tirado se faltar), depois debita e credita.
 * @param {{actorId:string, amount:number, kind:string}[]} ops
 * @returns {Promise<string[]>} linhas para o cartão de chat
 */
export async function applySheetOps(ops) {
  const lines = [];
  const debits = new Map();
  for (const op of ops.filter((o) => o.kind === "debit" && o.amount > 0)) {
    debits.set(op.actorId, (debits.get(op.actorId) ?? 0) + op.amount);
  }
  for (const [actorId, amount] of debits) {
    const actor = game.actors.get(actorId);
    if (!actor) throw new RuleError("UNKNOWN_ACTOR", "A ficha do personagem não foi encontrada.");
    const gold = actorGold(actor);
    if (gold < amount) throw new RuleError("INSUFFICIENT_FUNDS", `${actor.name} tem só ${gold} po na ficha; precisa de ${amount} po.`);
  }
  for (const [actorId, amount] of debits) {
    const actor = game.actors.get(actorId);
    await debitGold(actor, amount);
    lines.push(`Ficha de ${actor.name}: −${amount} po.`);
  }
  for (const op of ops.filter((o) => o.kind === "credit" && o.amount > 0)) {
    const actor = game.actors.get(op.actorId);
    if (!actor) {
      ui.notifications.warn(`A ficha do personagem não foi encontrada: ${op.amount} po não puderam ser creditados.`);
      continue;
    }
    await creditGold(actor, op.amount);
    lines.push(`Ficha de ${actor.name}: +${op.amount} po.`);
  }
  return lines;
}

/**
 * Opções de pagamento de uma compra: do saldo do fundador no cofre ou direto da ficha do fundador (D-281).
 * @param {object} bank @param {"cofre"|"ficha"} source @param {number} cost
 * @returns {{payOpts:object, sheet:object[]}}
 */
export function payOptions(bank, source, cost) {
  if (source === "ficha") {
    return {
      payOpts: { source: "external", contributors: [{ actorId: bank.founderActorId, amount: cost }] },
      sheet: cost > 0 ? [{ actorId: bank.founderActorId, amount: cost, kind: "debit" }] : []
    };
  }
  return { payOpts: { source: "vault" }, sheet: [] };
}

/** Dados do seletor "pagar com" para os templates. */
export function paySourceData(bank) {
  const actor = game.actors.get(bank.founderActorId);
  const sheet = actor ? actorGold(actor) : null;
  return {
    vault: bank.funds.founder,
    sheet,
    hasSheet: sheet !== null,
    founder: actor?.name ?? bank.founderName,
    preferSheet: sheet !== null && sheet > bank.funds.founder
  };
}

/**
 * Pergunta ao mestre cada pendência e aplica a resposta (applyDecision). Lembretes (não bloqueiam) podem ser
 * dispensados; uma decisão obrigatória sem resposta cancela a ação inteira (nada é gravado).
 * @param {object} bank @param {object[]} pending @param {object} ctx
 * @returns {Promise<{bank:object, events:object[]}|null>}
 */
export async function resolvePendings(bank, pending, ctx) {
  let current = bank;
  const events = [];
  const queue = [...(pending ?? [])];
  let guard = 0;
  while (queue.length > 0 && guard++ < 50) {
    const p = queue.shift();
    const described = describeForUi(p, ctx, { bank: current });
    for (;;) {
      const answer = await askDecision(described, { bankName: current.name });
      if (answer === null) {
        if (isBlockingPending(p)) {
          ui.notifications.warn(t("ui.decisionRequired"));
          return null;
        }
        const r = dismissPending(current, p);
        current = r.bank;
        events.push(...r.events);
        break;
      }
      try {
        const r = await applyDecision(current, p, answer, ctx);
        current = r.bank;
        events.push(...r.events);
        queue.push(...(r.pending ?? []));
        break;
      } catch (err) {
        if (!(err instanceof RuleError || err?.name === "RuleError")) throw err;
        ui.notifications.warn(err.message); // pergunta de novo
      }
    }
  }
  return { bank: current, events };
}

/**
 * Executa uma ação do núcleo sobre o banco: lê o banco atual, chama fn(bank, ctx), resolve pendências,
 * mexe nas fichas, grava e posta o cartão de chat.
 * @param {string} bankId @param {string} title título do cartão
 * @param {(bank:object, ctx:object) => Promise<object|null>|object|null} fn
 * @param {{card?:boolean}} [opts] card false = sem cartão de chat (ações simples)
 * @returns {Promise<object|null>} o resultado de fn (com bank gravado) ou null
 */
export async function act(bankId, title, fn, { card = true, throwErrors = false, quiet = false } = {}) {
  const release = storage.beginBankOperation(bankId);
  try {
    if (!release) throw new RuleError("BANK_BUSY", t("ui.bankBusy"));
    const bank = storage.getBank(bankId);
    if (!bank) throw new RuleError("NOT_FOUND", t("ui.bankNotFound"));
    const ctx = makeCtx();
    const out = await fn(bank, ctx);
    if (!out) return null;
    const events = [...(out.events ?? [])];
    let next = out.bank;
    if (out.pending?.length) {
      const resolved = await resolvePendings(next, out.pending, ctx);
      if (!resolved) return null;
      next = resolved.bank;
      events.push(...resolved.events);
    }
    const ops = [...(out.sheet ?? []), ...sheetEffects(next, events)];
    const sheetLines = await applySheetOps(ops);
    const saved = await storage.saveBank(next);
    const rolls = ctx.roller.take?.() ?? [];
    if (!quiet) warnEvents(events);
    if ((out.card ?? card) && (events.length > 0 || sheetLines.length > 0)) {
      await postBankCard({ title: `${saved.name} — ${title}`, lines: [...events, ...manualBonusNotes(events), ...sheetLines], rolls });
    }
    const warnings = events.filter((e) => WARN_EVENT_TYPES.includes(e?.type) && e.text && e.secret !== true).map((e) => e.text);
    return { ...out, bank: saved, events, sheetLines, warnings };
  } catch (err) {
    if (throwErrors) throw err;
    showError(err);
    return null;
  } finally {
    release?.();
  }
}

/** Eventos do núcleo que viram aviso na tela (além do cartão de chat). */
export const WARN_EVENT_TYPES = Object.freeze([
  "staff-warning", "deposit-adjust-over-capacity", "business-option-unavailable", "founder-investigation-failed",
  "client-scared", "vault-overfull"
]);

/** Mostra ao Mestre, na hora, os avisos importantes do núcleo (staff-warning, cofre acima da capacidade…). */
export function warnEvents(events) {
  for (const e of events ?? []) {
    if (WARN_EVENT_TYPES.includes(e?.type) && e.text) ui.notifications.warn(e.text);
  }
}

/**
 * Nomes dos bônus manuais do Mestre (B5) usados nas rolagens destes eventos: `manualBonuses` (investigação),
 * `test.manualBonuses` (negócio) ou parcelas `manual: true` da rolagem (assalto, Segurança).
 * @param {object[]} events @returns {string[]} linhas para o cartão de chat (vazio = nenhum)
 */
export function manualBonusNotes(events) {
  const names = new Set();
  for (const e of events ?? []) {
    for (const n of e?.manualBonuses ?? []) names.add(n);
    for (const n of e?.test?.manualBonuses ?? []) names.add(n);
    for (const p of [...(e?.roll?.parts ?? []), ...(e?.test?.parts ?? []), ...(e?.roll?.bonusParts ?? [])]) {
      if (p?.manual) names.add(p.label);
    }
  }
  return names.size ? [`⚑ Bônus manuais do Mestre aplicados: ${[...names].join(", ")}.`] : [];
}

/** Número de um campo de formulário (vazio/inválido → fallback). */
export function num(value, fallback = 0) {
  if (value === "" || value === null || value === undefined) return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}
