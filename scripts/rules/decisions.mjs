/**
 * Despachante de decisões: um ponto único para responder qualquer pendência criada pelo núcleo, a forma
 * normalizada que a interface mostra e o descarte de lembretes.
 * Fonte: ARQUITETURA ("pending: decisões que o mestre precisa tomar"); D-245, D-260..D-269.
 *
 * Pendências do núcleo (kind → quem cria → como responder; "bloqueia" = o motor do descanso para até haver
 * resposta, D-262):
 *   complication .............. business.startBusiness (folha não paga), assault.skeletonsDiscovered
 *                               → resolvePendingComplication; pode virar "complication-choice".  bloqueia
 *   complication-choice ....... complications (checkAndResolve, complicationOptions)
 *                               → resposta = as escolhas `{ modules, bards, skeletons, revoltaLeve, devilFavor,
 *                                 assault, assaultReroll, disableDefense, payNow }` (D-245).       bloqueia
 *   open-case ................. complications (complicação com suspeitos — R-SUS-01) → `{ suspects: [staffIds] }`
 *                               (exatamente `count`, com mustInclude) → cases.openCase.            bloqueia
 *   case-setup (secreta) ...... cases.openCase → `{ culprit, discard, doppelganger, clue }` (setupCase).  bloqueia
 *   case-reveal (secreta) ..... cases.investigate → choice = inocente (revealInnocent).          bloqueia
 *   case-resign (secreta) ..... cases.caseEchoes (eco 4) → choice = suspeito (resignSuspect).    bloqueia
 *   case-discard (secreta) .... cases.useDoppelganger → choice = inocente (useDoppelganger).     bloqueia
 *   case-offended ............. cases.investigate (falha por 5+ sem culpado) → `{ suspect, choice:
 *                               "pay-vault"|"pay-external"|"leave" }` (resolveOffended).          bloqueia
 *   case-fee .................. cases (caso resolvido com Doppelgänger) → "vault" | "external" (payCaseFee).  bloqueia
 *   case-recovery ............. cases (culpado preso com perda pendente) → `{ loss }` (recoverCaseLoss).  bloqueia
 *   Pendências com `secret: true` são só do Mestre (describePending repassa `secret`).
 *   resolve-assault ........... assault.randomAssaultCheck / assaultPrompt
 *                               → "roll" | "roll-beggar" (resolveAssault) | "narrate" (evento).   bloqueia
 *   assault-reroll ............ assault.resolveAssault (Mural/Ogro) → "reroll" | "reroll-extra:<staffId>"
 *                               (applyAssaultReroll com rerollBy) | "accept".                     bloqueia
 *   assault-items ............. assault (perdas em gemas/objetos) → `{ items: [ids] }` (takeVaultItems).  bloqueia
 *   business-founder-test ..... business.businessTest (gerente vago, fundador sem bônus)
 *                               → `{ bonus: n }` testa (businessTest + checkAndResolve); sem bônus = sem teste.  bloqueia
 *   client-offer .............. clients.presentClient, modules.useClientBroker → "accept" (acceptClient, assíncrona:
 *                               Sentinela/Sabujo podem assustar o cliente; aceita também itemName, returnAtRest,
 *                               enchantmentId, id) | "decline" | "reroll" (só Corretor + Reserva real:
 *                               rerollClientBroker).                                             não bloqueia
 *   choose-free-enchantment ... clients.acceptClient, vault.completeVault → `{ enchantmentId }` ou o id
 *                               como `choice` (grantClientEnchantment).                           não bloqueia
 *   client-return-due ......... clients.clientRestCheck → "return" (removeClient) | "later".    não bloqueia
 *   sentimental-object, client-favor, crown-crime, vault-overfull ... lembretes ("ok").           não bloqueia
 *   Kind desconhecido: não bloqueia (não pode travar o descanso); applyDecision recusa (UNKNOWN_PENDING) e
 *   dismissPending descarta.
 *
 * Resposta (`answer`, D-263): objeto com as chaves dos grupos de describePending; para pendências de opção
 *   simples a chave é `choice` (ex.: `{ choice: "roll" }`). Atalho: uma string vale `{ choice: string }`.
 *
 * API
 *   PENDING_KINDS ......................... { [kind]: { blocking, title } }
 *   isBlockingPending(pending) → boolean
 *   describePending(pending, ctx) → { id, kind, title, text, blocking, secret, groups:[{ key, label, multiple,
 *       required, input?, count?, options:[{ id, label, value }] }] }   forma única para a interface (grupos de escolha;
 *       `count` = quantas opções escolher num grupo múltiplo, ex.: suspeitos)
 *   async applyDecision(bank, pending, answer, ctx, opts?) → { bank, events, pending, ... }
 *       opts = { remote } (business-founder-test). Extras repassados da função de área (result, roll, losses, test…).
 *   dismissPending(bank, pending) → { bank, events, pending }   só pendências que não bloqueiam (NOT_DISMISSABLE)
 *   async runBusinessTest(bank, entryId, ctx, opts) → { bank, events, pending, test }   businessTest com o eco
 *       "Clima ruim" (G06, D-361): passa `echoDisadvantage` quando há o efeito e só o gasta se o teste foi rolado.
 *       Usado pelo motor e pela resposta "business-founder-test".
 *
 * Códigos de erro: UNKNOWN_PENDING, INVALID_ANSWER, NOT_DISMISSABLE (+ os das funções de cada área).
 */
import { RuleError, clone } from "./util.mjs";
import { withDefaults } from "./state.mjs";
import { resolvePendingComplication, checkAndResolve } from "./complications.mjs";
import { resolveAssault, applyAssaultReroll, acceptAssaultResult, takeVaultItems } from "./assault.mjs";
import { businessTest } from "./business.mjs";
import { acceptClient, declineClient, removeClient } from "./clients.mjs";
import { grantClientEnchantment } from "./vault.mjs";
import { rerollClientBroker } from "./modules.mjs";
import {
  openCase, openCaseGroups, setupCase, revealInnocent, resignSuspect, useDoppelganger, resolveOffended, payCaseFee,
  recoverCaseLoss, hasEchoBusinessDisadvantage, consumeEchoBusinessDisadvantage
} from "./cases.mjs";

/** Tipos de pendência conhecidos: se bloqueiam o motor do descanso (D-262) e o título para a interface. */
export const PENDING_KINDS = Object.freeze({
  "complication": { blocking: true, title: "Complicação" },
  "complication-choice": { blocking: true, title: "Complicação: escolhas do Mestre" },
  "open-case": { blocking: true, title: "Suspeitos: abrir um caso" },
  "case-setup": { blocking: true, title: "Caso: escolhas secretas do Mestre" },
  "case-reveal": { blocking: true, title: "Caso: revelar um inocente" },
  "case-resign": { blocking: true, title: "Caso: um suspeito pede demissão" },
  "case-discard": { blocking: true, title: "Caso: descarte do Doppelgänger" },
  "case-offended": { blocking: true, title: "Caso: suspeito ofendido" },
  "case-fee": { blocking: true, title: "Caso: despesas do Doppelgänger" },
  "case-recovery": { blocking: true, title: "Caso: perda a recuperar" },
  "resolve-assault": { blocking: true, title: "Assalto" },
  "assault-reroll": { blocking: true, title: "Rolar o assalto de novo (Mural/Ogro)" },
  "assault-items": { blocking: true, title: "Gemas e objetos levados" },
  "business-founder-test": { blocking: true, title: "Teste do fundador" },
  "client-offer": { blocking: false, title: "Cliente especial" },
  "choose-free-enchantment": { blocking: false, title: "Encantamento do arquimago" },
  "client-return-due": { blocking: false, title: "Devolução de depósito" },
  "sentimental-object": { blocking: false, title: "Objeto de valor sentimental" },
  "client-favor": { blocking: false, title: "Favor ao cliente" },
  "crown-crime": { blocking: false, title: "Crime contra a Coroa" },
  "vault-overfull": { blocking: false, title: "Cofre acima da capacidade" }
});

/**
 * A pendência precisa de resposta antes de o descanso continuar? (D-262; kind desconhecido = não)
 * @param {{kind:string}} pending @returns {boolean}
 */
export function isBlockingPending(pending) {
  return PENDING_KINDS[pending?.kind]?.blocking === true;
}

const optionGroup = (pending, label = "Decisão") => ({
  key: "choice",
  label,
  multiple: false,
  required: true,
  options: (pending.options ?? []).map((o) => ({ id: o.id, label: o.label, value: o.id }))
});

function groupsOf(pending, ctx) {
  const context = pending.context ?? {};
  switch (pending.kind) {
    case "complication-choice":
    case "case-setup":
    case "case-offended":
    case "case-recovery":
      return clone(context.groups ?? []);
    case "open-case":
      return openCaseGroups(context, ctx);
    case "assault-items":
      return [{
        key: "items",
        label: `Itens levados (cerca de ${context.value} po)`,
        multiple: true,
        required: false,
        options: (context.items ?? []).map((it) => ({ id: it.id, label: `${it.name} (${it.value} po)`, value: it.id }))
      }];
    case "business-founder-test":
      return [{
        key: "bonus",
        label: `Bônus do fundador em ${context.skillText ?? context.skill}; vazio = sem teste neste descanso`,
        multiple: false,
        required: false,
        input: "number",
        options: []
      }];
    case "choose-free-enchantment":
      return [optionGroup(pending, "Encantamento")];
    default:
      return [optionGroup(pending)];
  }
}

/**
 * Forma normalizada de uma pendência para a interface: grupos de escolha (as `options` simples viram um
 * grupo `choice`; "complication-choice" já traz os seus).
 * @param {object} pending @param {{catalog?:object}} [ctx] (reservado; os textos já vêm na pendência)
 * @returns {{id:string, kind:string, title:string, text:string, blocking:boolean, groups:object[]}}
 */
export function describePending(pending, ctx) {
  if (!pending || typeof pending !== "object") throw new RuleError("UNKNOWN_PENDING", "Pendência inválida.");
  return {
    id: pending.id,
    kind: pending.kind,
    title: PENDING_KINDS[pending.kind]?.title ?? "Aviso",
    text: pending.prompt ?? "",
    blocking: isBlockingPending(pending),
    secret: pending.secret === true,
    groups: groupsOf(pending, ctx)
  };
}

function normalizeAnswer(answer) {
  if (typeof answer === "string") return { choice: answer };
  if (answer === undefined || answer === null) return {};
  if (typeof answer !== "object" || Array.isArray(answer)) {
    throw new RuleError("INVALID_ANSWER", "A resposta deve ser um objeto com as escolhas (ou o id de uma opção).");
  }
  return answer;
}

function choiceOf(pending, answer) {
  const ids = (pending.options ?? []).map((o) => o.id);
  if (!ids.includes(answer.choice)) {
    throw new RuleError("INVALID_ANSWER", `Escolha inválida para "${pending.prompt}": ${answer.choice} (opções: ${ids.join(", ")}).`);
  }
  return answer.choice;
}

const nothing = (bank) => ({ bank: clone(bank), events: [], pending: [] });

/**
 * Descarta uma pendência que não bloqueia (lembrete ou decisão adiada). Não muda o banco; registra o evento.
 * @param {object} bank @param {object} pending @returns {{bank:object, events:object[], pending:object[]}}
 * @throws {RuleError} NOT_DISMISSABLE (pendência que bloqueia o descanso)
 */
export function dismissPending(bank, pending) {
  if (isBlockingPending(pending)) {
    throw new RuleError("NOT_DISMISSABLE", `Esta decisão precisa de resposta: ${pending.prompt}`);
  }
  return {
    bank: clone(bank),
    events: [{ type: "pending-dismissed", pendingId: pending?.id ?? null, kind: pending?.kind ?? null, text: `Visto: ${pending?.prompt ?? "aviso"}` }],
    pending: []
  };
}

/**
 * Teste de negócio com a desvantagem do eco "Clima ruim" (D-354, D-361): se o efeito existe, o teste recebe
 * `echoDisadvantage` e, se foi de fato rolado, o efeito é gasto (consumeEchoBusinessDisadvantage).
 * @param {object} bank @param {string} entryId @param {{catalog?:object, roller:Function}} ctx
 * @param {object} [opts] opções de businessTest (founderPresent, founderSkillBonus, remote, use*)
 * @returns {Promise<{bank:object, events:object[], pending:object[], test:object}>}
 */
export async function runBusinessTest(bank, entryId, ctx, opts = {}) {
  const c = withDefaults(ctx);
  const echo = hasEchoBusinessDisadvantage(bank);
  const t = await businessTest(bank, entryId, c, { ...opts, echoDisadvantage: echo });
  if (!echo || !t.test.tested) return t;
  const used = consumeEchoBusinessDisadvantage(t.bank);
  return { ...t, bank: used.bank, events: [...used.events, ...t.events] };
}

async function founderTest(bank, pending, answer, c, opts) {
  const entryId = pending.context.entryId;
  const bonus = answer.bonus;
  if (bonus === undefined || bonus === null || bonus === "") {
    return {
      bank: clone(bank),
      events: [{ type: "business-test-skipped", entryId, reason: "founder-skipped", text: "O fundador não testa o negócio neste descanso." }],
      pending: []
    };
  }
  if (typeof bonus !== "number" || !Number.isFinite(bonus)) {
    throw new RuleError("INVALID_ANSWER", `Bônus inválido: ${bonus}. Informe um número.`);
  }
  const perks = Object.fromEntries(["useSphinxAdvantage", "useGuildAdvantage", "useDockFavor"]
    .filter((k) => opts.businessOpts?.[entryId]?.[k] !== undefined)
    .map((k) => [k, opts.businessOpts[entryId][k]]));
  const base = { founderPresent: true, founderSkillBonus: bonus, remote: opts.remote === true };
  const skipped = [];
  let t;
  try {
    t = await runBusinessTest(bank, entryId, c, { ...base, ...perks });
  } catch (err) {
    // D-364: opção do negócio indisponível vira aviso e o teste segue sem ela (como no motor).
    if (!(err instanceof RuleError) || err.code !== "PERK_UNAVAILABLE" || Object.keys(perks).length === 0) throw err;
    skipped.push({
      type: "business-option-unavailable", entryId, code: err.code, options: Object.keys(perks),
      text: `Opção do negócio indisponível (${err.message}); o teste segue sem ela.`
    });
    t = await runBusinessTest(bank, entryId, c, base);
  }
  const comp = await checkAndResolve(t.bank, entryId, t.test, c);
  return {
    bank: comp.bank,
    events: [...skipped, ...t.events, ...comp.events],
    pending: [...t.pending, ...comp.pending],
    test: t.test,
    complication: comp.complication,
    result: comp.result
  };
}

/**
 * Responde uma pendência do núcleo chamando a função da área certa (lista no cabeçalho).
 * @param {object} bank @param {object} pending @param {object|string} [answer] escolhas (D-263)
 * @param {{catalog?:object, roller?:Function}} ctx @param {{remote?:boolean}} [opts]
 * @returns {Promise<{bank:object, events:object[], pending:object[]}>}
 */
export async function applyDecision(bank, pending, answer, ctx, opts = {}) {
  const c = withDefaults(ctx);
  const a = normalizeAnswer(answer);
  const context = pending?.context ?? {};
  switch (pending?.kind) {
    case "complication": {
      const { choice, ...choices } = a;
      return resolvePendingComplication(bank, pending, Object.keys(choices).length > 0 ? choices : undefined, c);
    }
    case "complication-choice": {
      const { choice, ...choices } = a;
      return resolvePendingComplication(bank, pending, choices, c);
    }
    case "resolve-assault": {
      const choice = choiceOf(pending, a);
      if (choice === "narrate") {
        const what = context.great ? "o grande assalto" : "o assalto";
        return {
          bank: clone(bank),
          events: [{
            type: "assault-narrate", great: context.great === true, source: context.source, lossMultiplier: 1,
            text: `Transforme ${what} em cena (ficha do assalto narrado).`
          }],
          pending: []
        };
      }
      return resolveAssault(bank, {
        great: context.great === true,
        source: context.source,
        useBeggarWarning: choice === "roll-beggar" ? (context.beggarEntryId ?? true) : false,
        reroll: a.reroll
      }, c);
    }
    case "assault-reroll": {
      const choice = choiceOf(pending, a);
      return choice === "accept"
        ? acceptAssaultResult(bank, context, c)
        : applyAssaultReroll(bank, { ...context, rerollBy: choice }, c);
    }
    case "open-case":
      return openCase(bank, { context, suspects: a.suspects, pendingId: pending.id }, c);
    case "case-setup":
      return setupCase(bank, context.caseId, a, c);
    case "case-reveal":
      return revealInnocent(bank, context.caseId, choiceOf(pending, a), c);
    case "case-resign":
      return resignSuspect(bank, context.caseId, choiceOf(pending, a), c);
    case "case-discard":
      return useDoppelganger(bank, { caseId: context.caseId, staffId: choiceOf(pending, a), doppelgangerId: context.doppelgangerId }, c);
    case "case-offended":
      return resolveOffended(bank, context.caseId, { staffId: a.suspect, choice: a.choice }, c);
    case "case-fee":
      return payCaseFee(bank, context, choiceOf(pending, a), c);
    case "case-recovery":
      return recoverCaseLoss(bank, context.caseId, a.loss, c);
    case "assault-items": {
      const items = a.items ?? [];
      if (!Array.isArray(items)) throw new RuleError("INVALID_ANSWER", "Informe a lista de itens levados.");
      const out = takeVaultItems(bank, items, c);
      if (items.length === 0) {
        out.events.push({ type: "assault-items-none", text: "Nenhuma gema ou objeto foi levado (decisão do Mestre)." });
      }
      return out;
    }
    case "business-founder-test":
      return founderTest(bank, pending, a, c, opts);
    case "client-offer": {
      const choice = choiceOf(pending, a);
      if (choice === "accept") {
        return acceptClient(bank, context.clientId, c, {
          id: a.id, itemName: a.itemName, returnAtRest: a.returnAtRest, enchantmentId: a.enchantmentId
        });
      }
      return choice === "reroll" ? rerollClientBroker(bank, context, c) : declineClient(bank, context.clientId, c);
    }
    case "choose-free-enchantment": {
      const enchantmentId = a.enchantmentId ?? a.choice;
      if (typeof enchantmentId !== "string") throw new RuleError("INVALID_ANSWER", "Escolha o encantamento.");
      return grantClientEnchantment(bank, enchantmentId, { clientId: context.clientId }, c);
    }
    case "client-return-due":
      return choiceOf(pending, a) === "return"
        ? removeClient(bank, context.entryId, { reason: "Devolução do depósito (data combinada)" }, c)
        : nothing(bank);
    case "sentimental-object":
    case "client-favor":
    case "crown-crime":
    case "vault-overfull":
      return dismissPending(bank, pending);
    default:
      throw new RuleError("UNKNOWN_PENDING", `Tipo de pendência desconhecido: ${pending?.kind}.`);
  }
}
