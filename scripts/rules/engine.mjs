/**
 * Motor do descanso longo: avança o relógio e processa, em ordem, obras, ciclos de 7/15 (renda, d6 de assalto,
 * recargas) e testes dos negócios (R-REQ-11), parando quando surge uma decisão que precisa do Mestre e
 * retomando depois. Obras e negócios avançam mesmo com o fundador longe (R-REQ-04).
 * Fonte: PDF p.1 ("Requisitos"), p.4–6; D-19, D-20, D-206, D-245, D-260..D-269.
 *
 * Etapas (D-261), na ordem:
 *   1. advanceRest (clock.mjs): descanso + 1, efeitos vencidos.
 *   2. obras prontas, NA ORDEM da fila: level → completeLevel + syncCityDeposits; vault → completeVault +
 *      syncCityDeposits; enchantment → completeEnchantment; defense → completeDefenseWork (complications.mjs:
 *      instala, ou conclui o reparo de defesa inutilizada); module → completeModule;
 *      hire → completeHire. Obra que não pode ser aplicada (RuleError) vira evento "construction-failed" (D-264).
 *   3. renda: eventos de fim de ciclo de 7/15 (recargas renovadas), collectDepositIncome e collectClientIncome
 *      (ambas quitam antes o saque do Grande Banco).
 *   4. clientes: clientRestCheck (data de devolução).
 *   5. d6 de assalto aleatório: randomAssaultCheck (só no fim do ciclo de 7); assalto → "resolve-assault".
 *   6. negócios (os em andamento no início da etapa, na ordem): businessTest (founderPresent do banco,
 *      founderSkillBonus, remote) → checkAndResolve (complicação só se o teste FALHOU — R-COM-03; suspeitos →
 *      pendência "open-case", que bloqueia) → se o negócio ainda existe e o progresso está completo,
 *      completeBusiness (D-206, D-265).
 *
 * Cursor (D-260): `bank.restRun` = { rest, step, queue, businessIds, businessIdx, phase, open, opts } | null,
 *   JSON puro. step ∈ "constructions" | "income" | "clients" | "assault" | "businesses" | "done";
 *   queue = obras prontas ainda não aplicadas; phase ∈ "test" | "check" (negócio da vez); open = pendências que
 *   BLOQUEIAM (decisions.isBlockingPending) aguardando resposta; opts = { founderSkillBonus, remote }.
 *   Pendências que não bloqueiam (lembretes) não param o motor: são devolvidas na chamada que as criou.
 *
 * API
 *   restInProgress(bank) → cursor | null
 *   async runLongRest(bank, ctx, { founderSkillBonus?, remote? }) → { bank, events, pending, done }
 *       inicia um descanso (REST_IN_PROGRESS se já houver um em andamento) e processa até terminar ou parar.
 *   async resumeLongRest(bank, answers, ctx, opts?) → { bank, events, pending, done }
 *       answers = { [pendingId]: resposta } (ou lista [{ id, answer }]) — respostas das pendências abertas,
 *       aplicadas por decisions.applyDecision; opts (opcional) substitui os do início. Continua o processamento
 *       quando não há mais pendência aberta.
 *   abortLongRest(bank) → { bank, events, pending, done }   o Mestre interrompe: etapas restantes não são feitas.
 *   Retorno: events = eventos DESTA chamada; pending = pendências abertas (que bloqueiam) + lembretes criados
 *   nesta chamada; done = true quando o descanso terminou (restRun volta a null).
 *
 * Códigos de erro: REST_IN_PROGRESS, NO_REST_IN_PROGRESS, PENDING_NOT_FOUND, INVALID_ANSWER (+ os das áreas).
 */
import { RuleError, clone } from "./util.mjs";
import { withDefaults } from "./state.mjs";
import { advanceRest, isCycleBoundary } from "./clock.mjs";
import { completeLevel } from "./construction.mjs";
import { completeVault, completeEnchantment } from "./vault.mjs";
import { completeModule } from "./modules.mjs";
import { completeHire } from "./staff.mjs";
import { syncCityDeposits, collectDepositIncome } from "./deposits.mjs";
import { collectClientIncome, clientRestCheck } from "./clients.mjs";
import { randomAssaultCheck } from "./assault.mjs";
import { businessTest, completeBusiness } from "./business.mjs";
import { checkAndResolve, completeDefenseWork } from "./complications.mjs";
import { applyDecision, isBlockingPending } from "./decisions.mjs";

/** Ciclos com recargas avisadas no fim do ciclo (D-20, D-268). */
const CYCLES = [7, 15];

/** Aplica uma operação e, em seguida, a sincronização dos depósitos da cidade (D-160). */
const thenSync = (complete) => (bank, item, c) => {
  const a = complete(bank, item, c);
  const b = syncCityDeposits(a.bank, c);
  return { bank: b.bank, events: [...a.events, ...b.events], pending: [...a.pending, ...b.pending] };
};

const COMPLETERS = {
  level: thenSync(completeLevel),
  vault: thenSync(completeVault),
  enchantment: completeEnchantment,
  defense: completeDefenseWork, // instala a defesa, ou conclui o reparo da Sabotagem grave (G04)
  module: completeModule,
  hire: completeHire
};

/**
 * Cursor do descanso em andamento (D-260), ou null.
 * @param {object} bank @returns {object|null}
 */
export function restInProgress(bank) {
  return bank.restRun ?? null;
}

function pickOpts(opts) {
  return { founderSkillBonus: opts?.founderSkillBonus ?? null, remote: opts?.remote === true };
}

/** Acumulador de uma chamada: eventos e lembretes; o banco carrega o cursor (com as pendências abertas). */
function makeState(bank) {
  const state = { bank, events: [], notices: [] };
  state.merge = (r) => {
    state.bank = r.bank;
    state.events.push(...r.events);
    for (const p of r.pending) {
      if (isBlockingPending(p)) state.bank.restRun.open.push(p);
      else state.notices.push(p);
    }
    return r;
  };
  state.out = (done) => ({
    bank: state.bank,
    events: state.events,
    pending: [...(state.bank.restRun?.open ?? []), ...state.notices],
    done
  });
  return state;
}

function applyConstruction(state, item, c) {
  try {
    const complete = COMPLETERS[item.kind];
    if (!complete) throw new RuleError("INVALID_CONSTRUCTION", `Tipo de obra desconhecido: ${item.kind}.`);
    state.merge(complete(state.bank, item, c));
  } catch (err) {
    if (!(err instanceof RuleError)) throw err;
    state.events.push({
      type: "construction-failed", item: clone(item), code: err.code,
      text: `Obra não aplicada (${item.data?.name ?? item.kind}): ${err.message}`
    });
  }
}

function cycleEvents(bank) {
  return CYCLES.filter((n) => isCycleBoundary(bank, n)).map((n) => ({
    type: "cycle-closed",
    period: n,
    text: n === 7
      ? "Fim de um ciclo de 7 descansos desde a abertura: renda, d6 de assalto e usos de 7 descansos renovados."
      : "Fim de um ciclo de 15 descansos desde a abertura: usos de 15 descansos renovados."
  }));
}

/** Um passo da etapa de negócios. */
async function businessStep(state, c) {
  const run = state.bank.restRun;
  if (run.businessIds === null) run.businessIds = state.bank.businesses.map((b) => b.id);
  if (run.businessIdx >= run.businessIds.length) {
    run.step = "done";
    return;
  }
  const id = run.businessIds[run.businessIdx];
  const entry = state.bank.businesses.find((b) => b.id === id);
  if (!entry) {
    run.businessIdx += 1;
    run.phase = "test";
    return;
  }
  if (run.phase === "test") {
    run.phase = "check";
    const { founderSkillBonus, remote } = run.opts;
    const t = state.merge(await businessTest(state.bank, id, c, { founderPresent: state.bank.founderPresent, founderSkillBonus, remote }));
    if (state.bank.restRun.open.length > 0) return;
    state.merge(await checkAndResolve(state.bank, id, t.test, c));
    return;
  }
  run.businessIdx += 1;
  run.phase = "test";
  if (entry.progress >= entry.required) state.merge(completeBusiness(state.bank, id, c));
}

/** Processa as etapas até terminar ou até haver pendência aberta. */
async function drive(state, c) {
  for (;;) {
    const run = state.bank.restRun;
    if (run.open.length > 0) return state.out(false);
    switch (run.step) {
      case "constructions":
        if (run.queue.length === 0) run.step = "income";
        else applyConstruction(state, run.queue.shift(), c);
        break;
      case "income":
        run.step = "clients";
        state.events.push(...cycleEvents(state.bank));
        state.merge(collectDepositIncome(state.bank, c));
        state.merge(collectClientIncome(state.bank, c));
        break;
      case "clients":
        run.step = "assault";
        state.merge(clientRestCheck(state.bank, c));
        break;
      case "assault":
        run.step = "businesses";
        state.merge(await randomAssaultCheck(state.bank, c));
        break;
      case "businesses":
        await businessStep(state, c);
        break;
      default: {
        const rest = run.rest;
        state.bank.restRun = null;
        state.events.push({ type: "rest-completed", rest, text: `Descanso longo nº ${rest} processado.` });
        return state.out(true);
      }
    }
  }
}

/**
 * Inicia e processa um descanso longo do fundador (R-REQ-11). Para na primeira decisão que bloqueia; continue
 * com resumeLongRest. Obras e negócios avançam mesmo com o fundador ausente (R-REQ-04).
 * @param {object} bank @param {{catalog?:object, roller:Function}} ctx
 * @param {{founderSkillBonus?:number|Record<string,number>|null, remote?:boolean}} [opts]
 * @returns {Promise<{bank:object, events:object[], pending:object[], done:boolean}>}
 * @throws {RuleError} REST_IN_PROGRESS
 */
export async function runLongRest(bank, ctx, opts = {}) {
  const c = withDefaults(ctx);
  if (restInProgress(bank) !== null) {
    throw new RuleError("REST_IN_PROGRESS", "Há um descanso longo em andamento: responda as decisões pendentes antes de outro.");
  }
  const adv = advanceRest(bank);
  const next = adv.bank;
  next.restRun = {
    rest: next.clock.rest,
    step: "constructions",
    queue: clone(adv.completed),
    businessIds: null,
    businessIdx: 0,
    phase: "test",
    open: [],
    opts: pickOpts(opts)
  };
  const state = makeState(next);
  state.events.push(...adv.events);
  return drive(state, c);
}

function answerList(answers) {
  if (Array.isArray(answers)) return answers.map((x) => [x?.id, x?.answer]);
  if (answers === null || typeof answers !== "object") {
    throw new RuleError("INVALID_ANSWER", "Respostas inválidas: use { idDaPendência: resposta }.");
  }
  return Object.entries(answers);
}

/**
 * Continua o descanso em andamento depois de o Mestre responder as pendências abertas.
 * @param {object} bank @param {Record<string,*>|{id:string, answer:*}[]} answers
 * @param {{catalog?:object, roller:Function}} ctx
 * @param {{founderSkillBonus?:number|Record<string,number>|null, remote?:boolean}} [opts] substitui os do início
 * @returns {Promise<{bank:object, events:object[], pending:object[], done:boolean}>}
 * @throws {RuleError} NO_REST_IN_PROGRESS, PENDING_NOT_FOUND, INVALID_ANSWER
 */
export async function resumeLongRest(bank, answers, ctx, opts) {
  const c = withDefaults(ctx);
  if (restInProgress(bank) === null) {
    throw new RuleError("NO_REST_IN_PROGRESS", "Não há descanso longo em andamento.");
  }
  const next = clone(bank);
  if (opts !== undefined) next.restRun.opts = pickOpts(opts);
  const todo = new Map(answerList(answers));
  const state = makeState(next);
  for (;;) {
    const open = state.bank.restRun.open;
    const index = open.findIndex((p) => todo.has(p.id));
    if (index < 0) break;
    const [p] = open.splice(index, 1);
    const answer = todo.get(p.id);
    todo.delete(p.id);
    state.merge(await applyDecision(state.bank, p, answer, c, state.bank.restRun.opts));
  }
  if (todo.size > 0) {
    throw new RuleError("PENDING_NOT_FOUND", `Pendência não está aberta neste descanso: ${[...todo.keys()].join(", ")}.`);
  }
  return drive(state, c);
}

/**
 * O Mestre interrompe o descanso em andamento: o que já foi aplicado fica; as etapas restantes e as
 * pendências abertas são descartadas (D-267).
 * @param {object} bank @returns {{bank:object, events:object[], pending:object[], done:boolean}}
 * @throws {RuleError} NO_REST_IN_PROGRESS
 */
export function abortLongRest(bank) {
  const run = restInProgress(bank);
  if (run === null) throw new RuleError("NO_REST_IN_PROGRESS", "Não há descanso longo em andamento.");
  const next = clone(bank);
  next.restRun = null;
  return {
    bank: next,
    events: [{
      type: "rest-aborted", rest: run.rest, step: run.step, discarded: run.open.map((p) => p.id),
      text: `Descanso longo nº ${run.rest} interrompido pelo Mestre: as etapas restantes não foram processadas.`
    }],
    pending: [],
    done: true
  };
}
