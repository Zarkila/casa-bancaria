/**
 * Diálogo genérico de decisão: mostra uma pendência descrita por decisions.describePending
 *   { id, kind, title, text, blocking, groups:[{ key, label, multiple, required, input?, options:[{id,label,value}] }] }
 * com um grupo de rádio (escolha única), caixas (várias) ou campo numérico (input "number") por grupo.
 * O botão Confirmar só libera quando todos os grupos obrigatórios têm resposta.
 *
 *   askDecision(described, {bankName}) → Promise<object|null>
 *       resposta no formato de applyDecision: { [group.key]: value | value[] | number }; null = fechado sem
 *       responder (ou "Depois", em pendências que não bloqueiam).
 *   decisionHtml(described) → string   (HTML do corpo; também usado pela janela do descanso)
 *   describeForUi(pending, ctx, {bank}) → described   describePending + sugestão pré-marcada + sem "reroll" vencido
 *   readAnswer(form, described) / complete(form, described)   leitura e validação do formulário
 * v1.1 (U1): grupos de texto (`input: "text"`, ex.: pista do Sabujo), grupos múltiplos com `count` (exatamente N —
 * suspeitos), opção sugerida pré-marcada (`option.checked`) e selo "Segredo do Mestre" nas pendências secretas.
 */
import { describePending } from "../../rules/decisions.mjs";
import { moduleCooldownKey, CLIENT_BROKER_ID } from "../../rules/modules.mjs";

const esc = (v) => foundry.utils.escapeHTML(String(v ?? ""));

/**
 * describePending + o que a interface v1.1 precisa (U1): `context.suggested` vira a opção pré-marcada
 * (`option.checked`, case-reveal/case-resign — D-359) e, no Corretor de Clientes, a opção "reroll" some quando o
 * sorteio não foi feito NESTE descanso (rerollClientBroker recusaria — D-334). Use no lugar de describePending
 * sempre que for mostrar uma pendência (diálogo solto ou janela do descanso).
 * @param {object} pending @param {object} ctx @param {{bank?:object}} [opts]
 * @returns {object} pendência descrita (mesma forma de describePending)
 */
export function describeForUi(pending, ctx, { bank } = {}) {
  const d = describePending(pending, ctx);
  const suggested = pending?.context?.suggested;
  if (suggested !== undefined && suggested !== null) {
    for (const g of d.groups) {
      if (g.multiple || g.input) continue;
      for (const o of g.options ?? []) if (o.value === suggested) o.checked = true;
    }
    d.suggested = suggested;
  }
  if (pending?.kind === "client-offer" && pending.context?.broker && bank) {
    const usedNow = bank.cooldowns?.[moduleCooldownKey(CLIENT_BROKER_ID)] === bank.clock?.rest;
    if (!usedNow) {
      for (const g of d.groups) g.options = (g.options ?? []).filter((o) => o.value !== "reroll");
    }
  }
  return d;
}

/** Quantas opções o grupo exige (grupo múltiplo com `count`); null = livre. */
function exactCount(g) {
  if (!g.multiple || typeof g.count !== "number") return null;
  return Math.min(g.count, g.options?.length ?? 0);
}

/** HTML do corpo do diálogo. @param {object} d pendência descrita @returns {string} */
export function decisionHtml(d) {
  const groups = (d.groups ?? []).map((g, gi) => {
    const req = g.required ? `<span class="cb-required" title="obrigatório">*</span>` : "";
    const n = exactCount(g);
    let body;
    if (g.input === "number") {
      body = `<input type="number" step="1" name="g${gi}" class="cb-decision-number" data-group="${gi}">`;
    } else if (g.input === "text") {
      body = `<input type="text" name="g${gi}" class="cb-decision-text-input" data-group="${gi}" placeholder="${g.required ? "" : "opcional"}">`;
    } else if (!g.options?.length) {
      body = `<p class="cb-muted">Nenhuma opção disponível.</p>`;
    } else {
      const type = g.multiple ? "checkbox" : "radio";
      body = g.options.map((o, oi) => `
        <label class="cb-choice${o.checked ? " cb-suggested" : ""}">
          <input type="${type}" name="g${gi}" value="${oi}" data-group="${gi}"${o.checked ? " checked" : ""}>
          <span>${esc(o.label)}${o.checked ? ' <em class="cb-muted">(sugerido)</em>' : ""}</span>
        </label>`).join("");
      if (n !== null) body = `<p class="cb-count-hint cb-muted">Escolha exatamente ${n}.</p>${body}`;
    }
    return `<fieldset class="cb-decision-group" data-group="${gi}" data-required="${g.required ? 1 : 0}"
      data-multiple="${g.multiple ? 1 : 0}"${n !== null ? ` data-count="${n}"` : ""}><legend>${esc(g.label)} ${req}</legend>${body}</fieldset>`;
  }).join("");
  const note = d.blocking
    ? `<p class="cb-note"><i class="fa-solid fa-circle-exclamation"></i> Decisão obrigatória.</p>`
    : `<p class="cb-note cb-muted">Aviso: pode responder agora ou deixar para depois.</p>`;
  const secret = d.secret
    ? `<p class="cb-secret-badge"><i class="fa-solid fa-eye-slash"></i> Segredo do Mestre — só você vê.</p>` : "";
  return `<div class="cb-decision${d.secret ? " cb-secret" : ""}" data-kind="${esc(d.kind)}" data-pending="${esc(d.id)}">
    ${secret}<p class="cb-decision-text">${esc(d.text)}</p>${groups}${note}</div>`;
}

/**
 * Lê a resposta do formulário no formato de applyDecision.
 * @param {HTMLElement} form @param {object} d pendência descrita @returns {object}
 */
export function readAnswer(form, d) {
  const answer = {};
  (d.groups ?? []).forEach((g, gi) => {
    if (g.input === "number" || g.input === "text") {
      const raw = form.querySelector(`[name="g${gi}"]`)?.value;
      if (raw !== undefined && raw.trim() !== "") answer[g.key] = g.input === "number" ? Number(raw) : raw.trim();
      return;
    }
    const checked = [...form.querySelectorAll(`[name="g${gi}"]:checked`)].map((el) => g.options[Number(el.value)].value);
    if (g.multiple) {
      if (checked.length || g.required) answer[g.key] = checked;
    } else if (checked.length) {
      answer[g.key] = checked[0];
    }
  });
  return answer;
}

/**
 * Todos os grupos obrigatórios respondidos (e os de `count` com exatamente esse número)?
 * @param {HTMLElement} form @param {object} d @returns {boolean}
 */
export function complete(form, d) {
  return (d.groups ?? []).every((g, gi) => {
    const n = exactCount(g);
    const checked = form.querySelectorAll(`[name="g${gi}"]:checked`).length;
    if (n !== null && n > 0 && (g.required || checked > 0)) return checked === n;
    if (!g.required) return true;
    if (g.input === "number" || g.input === "text") return (form.querySelector(`[name="g${gi}"]`)?.value ?? "").trim() !== "";
    return checked > 0;
  });
}

/**
 * Pergunta ao mestre uma decisão pendente.
 * @param {object} described saída de describePending @param {{bankName?:string}} [opts]
 * @returns {Promise<object|null>}
 */
export async function askDecision(described, { bankName } = {}) {
  const div = document.createElement("div");
  div.innerHTML = decisionHtml(described);
  const buttons = [{
    action: "ok", label: "Confirmar", icon: "fa-solid fa-check", default: true,
    callback: (_event, button) => {
      const answer = readAnswer(button.form, described);
      // Respondido: marca o diálogo e trava os botões enquanto ele fecha (evita responder duas vezes com o
      // descanso ainda processando).
      const root = button.closest("dialog, .application");
      root?.classList.add("cb-answered");
      for (const b of root?.querySelectorAll("button[data-action]") ?? []) b.disabled = true;
      return { __answer: answer };
    }
  }];
  if (!described.blocking) buttons.push({ action: "later", label: "Depois", icon: "fa-solid fa-clock", type: "button" });
  const title = bankName ? `${described.title} — ${bankName}` : described.title;
  const result = await foundry.applications.api.DialogV2.wait({
    window: { title, icon: "fa-solid fa-scale-balanced" },
    classes: ["cb-dialog", "cb-decision-dialog"],
    position: { width: 520 },
    content: div,
    buttons,
    rejectClose: false,
    render: (_event, dialog) => {
      const form = dialog.element.querySelector("form");
      const ok = dialog.element.querySelector('button[data-action="ok"]');
      const update = () => { ok.disabled = !complete(form, described); };
      form.addEventListener("change", update);
      form.addEventListener("input", update);
      update();
    }
  });
  if (result && typeof result === "object" && result.__answer) return result.__answer;
  return null;
}
