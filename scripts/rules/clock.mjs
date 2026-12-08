/**
 * Relógio do banco: tempo medido em descansos longos do fundador (R-REQ-03), ciclos de 7/15,
 * recargas e efeitos temporários. Fonte: PDF p.1; D-19, D-20.
 *
 * Convenções
 *   bank.clock.rest ........ descansos longos do fundador desde a fundação (começa em 0).
 *   bank.clock.openedAtRest  descanso em que o nível 1 ficou pronto (abertura); null antes disso.
 *   Ciclos (renda, d6 de assalto, recargas) contam a partir da abertura, todos no mesmo momento (D-20):
 *     o ciclo k termina no descanso openedAtRest + k·N. Antes da abertura não há ciclos.
 *   Recargas "uma vez a cada N descansos" (D-120): janelas alinhadas à abertura,
 *     [openedAtRest + k·N, openedAtRest + (k+1)·N). Pode usar se ainda não usou na janela atual.
 *   Efeitos: { id, kind, untilRest, data }. untilRest é INCLUSIVO (D-121): o efeito vale enquanto
 *     rest ≤ untilRest e é removido pelo advanceRest que leva rest acima de untilRest.
 *     untilRest null = sem prazo (até ser removido).
 *
 * API
 *   advanceRest(bank) → { bank, events, pending, completed }
 *       rest + 1; tira da fila `construction` as obras com readyAtRest ≤ rest (devolvidas em
 *       `completed`, na ordem da fila — quem chama aplica cada uma, ex.: completeLevel); remove
 *       efeitos vencidos. Eventos: "rest-advanced", "construction-completed", "effect-expired".
 *   isOpen(bank) → boolean
 *   cyclesDue(bank, period) → número de ciclos completos desde a abertura (0 antes dela)
 *   isCycleBoundary(bank, period) → true se o descanso atual fecha um ciclo
 *   canUse(bank, key, period) → boolean (period null = sem limite)
 *   markUsed(bank, key) → Bank                 (grava cooldowns[key] = rest atual)
 *   addEffect(bank, { id?, kind, untilRest?, data? }) → Bank
 *   removeEffect(bank, id) → Bank
 *   activeEffects(bank, kind?) → efeitos válidos agora
 *   hasEffect(bank, kind) → boolean
 *   (markUsed/addEffect/removeEffect são auxiliares de baixo nível: devolvem só o novo banco.)
 *
 * Códigos de erro: INVALID_PERIOD, INVALID_EFFECT, NOT_FOUND.
 */
import { RuleError, clone } from "./util.mjs";
import { uniqueId } from "./state.mjs";
import { constructionLabel } from "./construction.mjs";

/**
 * Avança um descanso longo do fundador: conclui obras prontas e expira efeitos.
 * @param {object} bank
 * @returns {{bank:object, events:object[], pending:object[], completed:object[]}}
 */
export function advanceRest(bank) {
  const next = clone(bank);
  const rest = next.clock.rest + 1;
  next.clock.rest = rest;
  const events = [{ type: "rest-advanced", rest, text: `Descanso longo nº ${rest} do fundador.` }];
  const completed = next.construction.filter((item) => item.readyAtRest <= rest);
  next.construction = next.construction.filter((item) => item.readyAtRest > rest);
  for (const item of completed) {
    events.push({ type: "construction-completed", item, text: `Obra concluída: ${constructionLabel(item)}.` });
  }
  const expired = next.effects.filter((e) => e.untilRest !== null && e.untilRest < rest);
  next.effects = next.effects.filter((e) => e.untilRest === null || e.untilRest >= rest);
  for (const effect of expired) {
    events.push({ type: "effect-expired", effect, text: `Efeito encerrado: ${effect.data?.name ?? effect.kind}.` });
  }
  return { bank: next, events, pending: [], completed };
}

/** O banco já abriu (nível 1 concluído)? @param {object} bank @returns {boolean} */
export function isOpen(bank) {
  return bank.clock.openedAtRest !== null;
}

function checkPeriod(period) {
  if (!Number.isInteger(period) || period < 1) {
    throw new RuleError("INVALID_PERIOD", `Período inválido: ${period}. Use um número inteiro de descansos ≥ 1.`);
  }
}

/**
 * Ciclos completos de `period` descansos desde a abertura (D-20). Antes da abertura: 0.
 * @param {object} bank @param {number} period @returns {number}
 */
export function cyclesDue(bank, period) {
  checkPeriod(period);
  if (!isOpen(bank)) return 0;
  return Math.floor((bank.clock.rest - bank.clock.openedAtRest) / period);
}

/**
 * O descanso atual fecha um ciclo de `period` contado da abertura? (nunca antes nem no próprio descanso de abertura)
 * @param {object} bank @param {number} period @returns {boolean}
 */
export function isCycleBoundary(bank, period) {
  checkPeriod(period);
  if (!isOpen(bank)) return false;
  const elapsed = bank.clock.rest - bank.clock.openedAtRest;
  return elapsed > 0 && elapsed % period === 0;
}

/**
 * Pode usar uma habilidade com recarga agora? Janelas alinhadas à abertura (D-20, D-120).
 * @param {object} bank @param {string} key @param {number|null} period null = sem limite
 * @returns {boolean}
 */
export function canUse(bank, key, period) {
  if (period === null) return true;
  checkPeriod(period);
  if (!isOpen(bank)) return false;
  const last = bank.cooldowns[key];
  if (last === undefined || last === null) return true;
  const opened = bank.clock.openedAtRest;
  const windowOf = (rest) => Math.floor((rest - opened) / period);
  return windowOf(last) < windowOf(bank.clock.rest);
}

/**
 * Registra o uso de uma recarga no descanso atual.
 * @param {object} bank @param {string} key @returns {object} novo banco
 */
export function markUsed(bank, key) {
  const next = clone(bank);
  next.cooldowns[key] = next.clock.rest;
  return next;
}

/**
 * Acrescenta um efeito temporário. untilRest inclusivo; null = sem prazo.
 * @param {object} bank @param {{id?:string, kind:string, untilRest?:number|null, data?:object}} effect
 * @returns {object} novo banco
 */
export function addEffect(bank, effect) {
  if (!effect || typeof effect.kind !== "string" || effect.kind === "") {
    throw new RuleError("INVALID_EFFECT", "O efeito precisa de um tipo (kind).");
  }
  const untilRest = effect.untilRest ?? null;
  if (untilRest !== null && !Number.isInteger(untilRest)) {
    throw new RuleError("INVALID_EFFECT", `Prazo do efeito inválido: ${untilRest}.`);
  }
  const next = clone(bank);
  const id = effect.id ?? uniqueId(next.effects.map((e) => e.id), effect.kind);
  next.effects.push({ id, kind: effect.kind, untilRest, data: clone(effect.data ?? {}) });
  return next;
}

/**
 * Remove um efeito pelo id.
 * @param {object} bank @param {string} id @returns {object} novo banco
 */
export function removeEffect(bank, id) {
  if (!bank.effects.some((e) => e.id === id)) throw new RuleError("NOT_FOUND", `Efeito não encontrado: ${id}.`);
  const next = clone(bank);
  next.effects = next.effects.filter((e) => e.id !== id);
  return next;
}

/**
 * Efeitos válidos no descanso atual (opcionalmente só de um tipo).
 * @param {object} bank @param {string} [kind] @returns {object[]}
 */
export function activeEffects(bank, kind) {
  const rest = bank.clock.rest;
  return bank.effects.filter(
    (e) => (kind === undefined || e.kind === kind) && (e.untilRest === null || rest <= e.untilRest)
  );
}

/** Há efeito ativo deste tipo? @param {object} bank @param {string} kind @returns {boolean} */
export function hasEffect(bank, kind) {
  return activeEffects(bank, kind).length > 0;
}
