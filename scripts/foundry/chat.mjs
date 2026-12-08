/**
 * Cartões de chat do módulo.
 *
 *   cardHtml({title, lines}) → string ........ HTML do cartão (texto escapado)
 *   postBankCard({title, lines, rolls, whisperGM=true, speaker}) → Promise<ChatMessage>
 *       cartão sussurrado ao(s) mestre(s) (D-10/D-11); `rolls` (Roll[]) vão na mensagem para o
 *       Dice So Nice animar. `lines`: textos ou eventos `{text}` das regras.
 *   summaryLines(bank, ctx) → string[] ....... resumo do banco (sem segredos de cofre)
 *   postSummaryToPlayers(bank) → Promise<ChatMessage>  botão "mostrar resumo no chat" (D-10), público.
 */
import { MODULE_ID } from "./settings.mjs";
import { makeCtx } from "./dice.mjs";
import { computeSecurity } from "../rules/security.mjs";

const esc = (v) => foundry.utils.escapeHTML(String(v ?? ""));

/** Texto de uma linha (string ou evento {text}). @param {string|{text?:string}} line @returns {string} */
export function lineText(line) {
  if (line && typeof line === "object") return String(line.text ?? "");
  return String(line ?? "");
}

/**
 * Monta o HTML do cartão.
 * @param {{title:string, lines?:(string|{text:string})[]}} args @returns {string}
 */
export function cardHtml({ title, lines = [] }) {
  const items = lines.map(lineText).filter((t) => t !== "").map((t) => `<li>${esc(t)}</li>`).join("");
  return `<div class="cb-card"><h3 class="cb-card-title">${esc(title)}</h3>`
    + (items ? `<ul class="cb-card-lines">${items}</ul>` : "")
    + `</div>`;
}

/**
 * Publica um cartão do banco no chat (por padrão sussurrado aos mestres).
 * @param {{title:string, lines?:(string|{text:string})[], rolls?:Roll[], whisperGM?:boolean, speaker?:object}} args
 * @returns {Promise<ChatMessage>}
 */
export async function postBankCard({ title, lines = [], rolls = [], whisperGM = true, speaker } = {}) {
  const data = {
    content: cardHtml({ title, lines }),
    speaker: speaker ?? { alias: game.i18n.localize("CASA_BANCARIA.title") },
    rolls: rolls ?? [],
    flags: { [MODULE_ID]: { card: true } }
  };
  if (rolls?.length && CONFIG.sounds?.dice) data.sound = CONFIG.sounds.dice;
  if (whisperGM) data.whisper = ChatMessage.getWhisperRecipients("GM").map((u) => u.id);
  return ChatMessage.create(data);
}

/**
 * Linhas do resumo público do banco.
 * @param {object} bank @param {{catalog:object}} ctx @returns {string[]}
 */
export function summaryLines(bank, ctx) {
  const t = (key, data) => game.i18n.format(`CASA_BANCARIA.summary.${key}`, data);
  const cat = ctx.catalog;
  const level = bank.level > 0
    ? cat.levels[bank.level]?.name ?? String(bank.level)
    : t("building", { name: cat.levels[1]?.name ?? "" });
  const material = cat.materials[bank.vault.material]?.name ?? bank.vault.material;
  const size = cat.sizes[bank.vault.size]?.name ?? bank.vault.size;
  let security = "?";
  try {
    const total = computeSecurity(bank, ctx).total;
    security = total >= 0 ? `+${total}` : String(total);
  } catch (err) {
    console.warn(`${MODULE_ID} | segurança não calculada para o resumo:`, err);
  }
  const working = bank.staff.filter((s) => s.status === "ativo").length;
  return [
    t("founder", { name: bank.founderName || "—", settlement: bank.settlement }),
    t("level", { level }),
    t("vault", { material, size }),
    t("security", { value: security }),
    t("staff", { count: working }),
    t("clients", { count: bank.clients.length }),
    t("businesses", { count: bank.businesses.length }),
    t("construction", { count: bank.construction.length })
  ];
}

/**
 * Mostra o resumo do banco a todos no chat (D-10).
 * @param {object} bank @returns {Promise<ChatMessage>}
 */
export async function postSummaryToPlayers(bank) {
  const ctx = makeCtx();
  return postBankCard({ title: bank.name, lines: summaryLines(bank, ctx), whisperGM: false });
}
