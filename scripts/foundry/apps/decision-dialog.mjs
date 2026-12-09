/**
 * Diálogo genérico de decisão: mostra uma pendência descrita por decisions.describePending
 *   { id, kind, title, text, blocking, groups:[{ key, label, multiple, required, input?, options:[{id,label,value}] }] }
 * com um grupo de rádio (escolha única), caixas (várias) ou campo numérico (input "number") por grupo.
 * O botão Confirmar só libera quando todos os grupos obrigatórios têm resposta.
 *
 *   askDecision(described, {bankName}) → Promise<object|null>
 *       resposta no formato de applyDecision: { [group.key]: value | value[] | number }; null = fechado sem
 *       responder (ou "Depois", em pendências que não bloqueiam).
 *   decisionHtml(described) → string   (HTML do corpo; exportado para testes)
 */
const esc = (v) => foundry.utils.escapeHTML(String(v ?? ""));

/** HTML do corpo do diálogo. @param {object} d pendência descrita @returns {string} */
export function decisionHtml(d) {
  const groups = (d.groups ?? []).map((g, gi) => {
    const req = g.required ? `<span class="cb-required" title="obrigatório">*</span>` : "";
    let body;
    if (g.input === "number") {
      body = `<input type="number" step="1" name="g${gi}" class="cb-decision-number" data-group="${gi}">`;
    } else if (!g.options?.length) {
      body = `<p class="cb-muted">Nenhuma opção disponível.</p>`;
    } else {
      const type = g.multiple ? "checkbox" : "radio";
      body = g.options.map((o, oi) => `
        <label class="cb-choice">
          <input type="${type}" name="g${gi}" value="${oi}" data-group="${gi}">
          <span>${esc(o.label)}</span>
        </label>`).join("");
    }
    return `<fieldset class="cb-decision-group" data-group="${gi}" data-required="${g.required ? 1 : 0}"
      data-multiple="${g.multiple ? 1 : 0}"><legend>${esc(g.label)} ${req}</legend>${body}</fieldset>`;
  }).join("");
  const note = d.blocking
    ? `<p class="cb-note"><i class="fa-solid fa-circle-exclamation"></i> Decisão obrigatória.</p>`
    : `<p class="cb-note cb-muted">Aviso: pode responder agora ou deixar para depois.</p>`;
  return `<div class="cb-decision" data-kind="${esc(d.kind)}" data-pending="${esc(d.id)}">
    <p class="cb-decision-text">${esc(d.text)}</p>${groups}${note}</div>`;
}

function readAnswer(form, d) {
  const answer = {};
  (d.groups ?? []).forEach((g, gi) => {
    if (g.input === "number") {
      const raw = form.querySelector(`[name="g${gi}"]`)?.value;
      if (raw !== undefined && raw !== "") answer[g.key] = Number(raw);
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

function complete(form, d) {
  return (d.groups ?? []).every((g, gi) => {
    if (!g.required) return true;
    if (g.input === "number") return form.querySelector(`[name="g${gi}"]`)?.value !== "";
    return form.querySelectorAll(`[name="g${gi}"]:checked`).length > 0;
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
