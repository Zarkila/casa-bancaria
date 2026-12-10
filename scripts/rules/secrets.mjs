/**
 * Visão do jogador (B3): o banco sem os segredos do Mestre, para as telas dos jogadores donos.
 *
 * Confiança nos jogadores (D-420): o banco fica gravado inteiro na setting de mundo (um jogador curioso acharia
 * tudo pelo console). O segredo é só na INTERFACE: toda tela do jogador (janela do banco, aba Casos, janela do
 * descanso espelhada, resumo) lê esta visão, e assim nada secreto aparece por engano.
 *
 * O que é segredo:
 *   cases[].culprit ........ o d6 secreto do culpado e quem é o culpado (G05, D-359)
 *   cases[].echoes ......... os d6 de eco (só os ecos que aconteceram ficam visíveis, sem os dados)
 *   restRun ................ o cursor do descanso parado: decisões abertas (inclusive as secretas), opções do motor
 *   ledger ................. motivos livres de ajustes manuais, sem esconder a movimentação
 * A visão tem a MESMA forma de um banco: o culpado vira o valor de um caso recém-aberto
 * ({ roll: null, exists: false, staffId: null, ineligible: false }), os ecos viram { rest, echoId } e o cursor vira
 * um resumo { rest, redacted: true, open: [{ id }] } (número de decisões abertas, sem o conteúdo).
 *
 *   playerView(bank) → bank   cópia sem os segredos (puro; não muda a entrada)
 */
import { clone } from "./util.mjs";

/** Culpado de um caso recém-aberto (o valor que a visão do jogador mostra). */
export const HIDDEN_CULPRIT = Object.freeze({ roll: null, exists: false, staffId: null, ineligible: false });

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/**
 * O banco sem os segredos do Mestre.
 * @param {object} bank @returns {object}
 */
export function playerView(bank) {
  const out = clone(bank);
  for (const k of Array.isArray(out.cases) ? out.cases : []) {
    if (!isObject(k)) continue;
    if (k.culprit !== undefined) k.culprit = { ...HIDDEN_CULPRIT };
    if (Array.isArray(k.echoes)) {
      k.echoes = k.echoes.filter((e) => isObject(e) && e.echoId != null).map((e) => ({ rest: e.rest, echoId: e.echoId }));
    }
  }
  const run = out.restRun;
  if (isObject(run) && run.redacted !== true) {
    out.restRun = { rest: run.rest, redacted: true, open: (Array.isArray(run.open) ? run.open : []).map((_, i) => ({ id: `oculta-${i + 1}` })) };
  }
  for (const entry of Array.isArray(out.ledger) ? out.ledger : []) {
    if (entry?.type !== "ajuste-manual" || !entry.note) continue;
    entry.note = null;
    entry.text = `Ajuste manual: ${entry.name} ${entry.before} → ${entry.after} po.`;
  }
  return out;
}
