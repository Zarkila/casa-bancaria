/**
 * Módulos (complicações, clientes especiais e suspeitos): compra (obra), recargas, usos e consultas.
 * Fonte: `A Casa Bancaria2.pdf` p.8 ("Módulos": "São independentes, exigem apenas o nível indicado e são
 * instalados uma única vez. Salvo indicação contrária, cada um pode ser usado uma vez a cada 7 descansos
 * longos." + tabela + descrições; Sala de Audiências, Corretor de Clientes, Sala de Interrogatórios);
 * D-20, D-40, D-45, D-120, D-156, D-170..D-175, D-334, D-335.
 *
 * Estado usado: bank.modules = ids instalados (ctx.catalog.modules); obras de kind "module" em
 * bank.construction (targetId = id do módulo); recarga em bank.cooldowns["module:<id>"] (clock.mjs).
 *
 * Complicação descrita para moduleOptions/useModule:
 *   { type: "calote"|"assalto"|"fiscal"|"corrida"|"revolta"|"fraude", severity: "leve"|"media"|"grave",
 *     lossAmount?: number (perda em ouro prevista, po), context?: "complication" (padrão) | "assault-roll" }
 *   context "assault-roll" = um teste de assalto acabou de ser rolado (type/severity são ignorados).
 *   context "investigation" = um teste de investigação vai ser rolado (Sala de Interrogatórios; G05).
 *
 * Ações de uso (action) e efeito estruturado devolvido (quem aplica é F09/F11):
 *   "ignore" ........... { ignore: true }                          (Salão, Contador, Arauto, Balança, Selo, Mural)
 *   "reduce-severity" .. { severityShift: -1, severity }            (Cobradores; leve → { ignore: true } — D-40)
 *   "reroll" ........... { reroll: true }                           (Mural, num teste de assalto)
 *   "halve-loss" ....... { lossMultiplier: 0.5, lossAfter? }        (Fundo da Guilda; reduções multiplicam — D-41)
 *   "advantage" ........ { advantage: true }                        (Sala de Interrogatórios, teste de investigação)
 *   Sala de Audiências: passiva (+1 no limite de clientes — clients.maxClients). Corretor de Clientes: ação
 *   própria (useClientBroker); useModule recusa (MODULE_NOT_USABLE).
 *   Mural e Selo têm UM uso compartilhado entre suas ações (D-172).
 *
 * API — consultas
 *   moduleQuote(bank, moduleId, ctx) → { ok, code, reason, module }        pode comprar agora?
 *   installedModules(bank, ctx) → [{ id, name, againstText, text, level, item, passive, unlimited,
 *       rechargeRests, available, lastUsedAtRest, nextAvailableAtRest }]
 *   moduleOptions(bank, complication, ctx) → [{ moduleId, action, label, result }] usos possíveis agora
 *   canRemoteTest(bank, ctx) → boolean     Corvos Mensageiros: fundador testa à distância (sem limite)
 *   offPlaneFraction(bank, ctx) → number   Abóbada: fração do cofre fora do plano (0 ou 0,5); a soma com o
 *                                          Mímico (D-45) é feita por F11
 *   brokerDie(n) → faces do menor dado padrão que cobre n itens (4, 6, 8, 10, 12, 20, 100)
 *   clientBrokerCandidates(bank, level, ctx, { excludeClientIds }) → clientes sorteáveis pelo Corretor
 *   clientBrokerStatus(bank, ctx) → { installed, available, nextAvailableAtRest, levels, blockers }
 *   interrogationRoomStatus(bank, ctx) → { installed, available, nextAvailableAtRest }
 *
 * API — operações ({ bank, events, pending, ... })
 *   buyModule(bank, moduleId, ctx, payOpts={source:"vault"}, opts={}) → { ..., item }   obra "module"
 *       opts.itemConfirmed (ou payOpts.itemConfirmed): a interface confirmou que o fundador tem o item.
 *   completeModule(bank, item, ctx) → { ..., module }    instala; registra o item consumido (Bag of Holding)
 *   useModule(bank, { moduleId, action, complication? }, ctx) → { ..., effect }   gasta o uso (recarga)
 *   async useClientBroker(bank, { level }, ctx) → { ..., clientId, die, rolls, candidates }  pendência "client-offer"
 *   async rerollClientBroker(bank, context, ctx) → idem (Mestre não aprovou a Reserva real; mesmo descanso)
 *
 * Códigos de erro: UNKNOWN_MODULE, LEVEL_TOO_LOW, MODULE_ALREADY_INSTALLED, MODULE_IN_PROGRESS,
 *   ITEM_REQUIRED, INVALID_CONSTRUCTION, MODULE_NOT_INSTALLED, MODULE_NOT_USABLE, MODULE_RECHARGING,
 *   INVALID_MODULE_ACTION, INVALID_COMPLICATION, INVALID_LEVEL, CLIENT_LIMIT, VAULT_FULL, BROKER_NOT_USED
 *   (+ os de pay()).
 */
import { RuleError, clone, roundPo } from "./util.mjs";
import { withDefaults } from "./state.mjs";
import { startConstruction, constructionsOf } from "./construction.mjs";
import { canUse, markUsed, isOpen } from "./clock.mjs";
import { maxClients, clientRoom, clientRefusedBy, presentClient } from "./clients.mjs";

/** Chave de recarga de um módulo em bank.cooldowns. @param {string} moduleId @returns {string} */
export function moduleCooldownKey(moduleId) {
  return `module:${moduleId}`;
}

const CONTEXTS = Object.freeze(["complication", "assault-roll", "investigation"]);

/** Id do módulo Corretor de Clientes (R-MOD-29). */
export const CLIENT_BROKER_ID = "corretor-de-clientes";

const ACTION_LABELS = Object.freeze({
  ignore: "Ignorar a complicação",
  "reduce-severity": "Reduzir a gravidade em um grau",
  reroll: "Rolar novamente o teste de assalto",
  "halve-loss": "Reduzir à metade a perda em ouro",
  advantage: "Vantagem em um teste de investigação"
});

function moduleOf(catalog, id) {
  const mod = catalog.modules[id];
  if (!mod) throw new RuleError("UNKNOWN_MODULE", `Módulo desconhecido: ${id}.`);
  return mod;
}

/** Descansos entre usos (null = sem limite). Padrão da tabela: 7 (R-MOD-02). */
function rechargeOf(catalog, mod) {
  return mod.rechargeRests === undefined ? catalog.moduleRules.defaultRechargeRests : mod.rechargeRests;
}

/** Ações que o módulo oferece (sem olhar a complicação). */
function actionsOf(mod) {
  const e = mod.effect;
  const actions = [];
  if (e.ignoreComplication || e.ignoreSeverities) actions.push("ignore");
  if (e.severityShift) actions.push("reduce-severity");
  if (e.rerollAssaultTest) actions.push("reroll");
  if (e.lossMultiplier !== undefined) actions.push("halve-loss");
  if (e.investigationAdvantage) actions.push("advantage");
  return actions;
}

/**
 * Confere se um módulo pode ser comprado agora (R-MOD-01, R-MOD-14; D-156).
 * @param {object} bank @param {string} moduleId @param {{catalog?:object}} [ctx]
 * @returns {{ok:boolean, code:string|null, reason:string|null, module:object}}
 */
export function moduleQuote(bank, moduleId, ctx) {
  const { catalog } = withDefaults(ctx);
  const mod = moduleOf(catalog, moduleId);
  const fail = (code, reason) => ({ ok: false, code, reason, module: mod });
  // D-156: durante a montagem da fundação (nível 0) vale como nível 1 — obras em paralelo (D-19).
  if (Math.max(bank.level, 1) < mod.level) {
    const current = `atual: ${bank.level < 1 ? "1 em montagem" : bank.level}`;
    return fail("LEVEL_TOO_LOW", `${mod.name} exige o banco no nível ${mod.level} (${current}).`);
  }
  if (bank.modules.includes(mod.id)) {
    return fail("MODULE_ALREADY_INSTALLED", `${mod.name} já está instalado; cada módulo é instalado uma única vez.`);
  }
  if (constructionsOf(bank, "module").some((w) => w.targetId === mod.id)) {
    return fail("MODULE_IN_PROGRESS", `${mod.name} já está em obra.`);
  }
  return { ok: true, code: null, reason: null, module: mod };
}

/**
 * Compra um módulo: obra com o custo e os descansos da tabela (R-MOD-13). Módulos com item exigido
 * (R-MOD-14) só com `itemConfirmed: true` (a interface pergunta ao mestre se o fundador tem o item).
 * @param {object} bank @param {string} moduleId @param {{catalog?:object}} [ctx]
 * @param {object|null} [payOpts] opções de pay() (funds.mjs); null = não paga aqui
 * @param {{itemConfirmed?:boolean}} [opts]
 * @returns {{bank:object, events:object[], pending:object[], item:object}}
 */
export function buyModule(bank, moduleId, ctx, payOpts = { source: "vault" }, opts = {}) {
  const c = withDefaults(ctx);
  const quote = moduleQuote(bank, moduleId, c);
  if (!quote.ok) throw new RuleError(quote.code, quote.reason);
  const mod = quote.module;
  const { itemConfirmed: payConfirmed, ...payRest } = payOpts ?? {};
  const itemConfirmed = opts.itemConfirmed ?? payConfirmed;
  if (mod.item && itemConfirmed !== true) {
    throw new RuleError("ITEM_REQUIRED", `${mod.name} só pode ser instalado com o item exigido: ${mod.item}.`);
  }
  const pay = payOpts ? { type: "modulo", reason: `Módulo: ${mod.name}`, ...payRest } : null;
  const started = startConstruction(
    bank,
    {
      kind: "module",
      targetId: mod.id,
      rests: mod.buildRests,
      cost: mod.cost,
      data: { name: mod.name, item: mod.item, consumesItem: mod.consumesItem === true }
    },
    c,
    pay
  );
  if (mod.item) {
    started.events.push({
      type: "module-item-confirmed",
      moduleId: mod.id,
      itemName: mod.item,
      text: mod.consumesItem
        ? `Item exigido confirmado: ${mod.item} (será consumido ao concluir ${mod.name}).`
        : `Item exigido confirmado: ${mod.item}.`
    });
  }
  return started;
}

/**
 * Conclui a obra de um módulo: instala-o. A Bag of Holding da Abóbada é consumida (registrado no evento).
 * @param {object} bank @param {object} item obra de kind "module" @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], module:object}}
 */
export function completeModule(bank, item, ctx) {
  const { catalog } = withDefaults(ctx);
  if (item?.kind !== "module") {
    throw new RuleError("INVALID_CONSTRUCTION", "completeModule só aceita obras de módulo.");
  }
  const mod = moduleOf(catalog, item.targetId);
  if (bank.modules.includes(mod.id)) {
    throw new RuleError("MODULE_ALREADY_INSTALLED", `${mod.name} já está instalado.`);
  }
  const next = clone(bank);
  next.construction = next.construction.filter((x) => x.id !== item.id);
  next.modules.push(mod.id);
  const itemConsumed = mod.consumesItem ? mod.item : null;
  const consumedText = itemConsumed ? ` ${itemConsumed} foi consumida.` : "";
  return {
    bank: next,
    events: [{
      type: "module-installed",
      moduleId: mod.id,
      itemConsumed,
      text: `Módulo instalado: ${mod.name} (contra ${mod.againstText}).${consumedText}`
    }],
    pending: [],
    module: mod
  };
}

/**
 * Situação de um módulo instalado (recarga atual — D-120).
 * @returns {{available:boolean, lastUsedAtRest:number|null, nextAvailableAtRest:number|null}}
 */
function rechargeState(bank, catalog, mod) {
  const period = rechargeOf(catalog, mod);
  const last = bank.cooldowns[moduleCooldownKey(mod.id)] ?? null;
  const rest = bank.clock.rest;
  if (period === null) return { available: true, lastUsedAtRest: last, nextAvailableAtRest: rest };
  if (!isOpen(bank)) return { available: false, lastUsedAtRest: last, nextAvailableAtRest: null };
  if (canUse(bank, moduleCooldownKey(mod.id), period)) {
    return { available: true, lastUsedAtRest: last, nextAvailableAtRest: rest };
  }
  const opened = bank.clock.openedAtRest;
  const window = Math.floor((last - opened) / period);
  return { available: false, lastUsedAtRest: last, nextAvailableAtRest: opened + (window + 1) * period };
}

/**
 * Módulos instalados, com a recarga atual (R-MOD-02): disponível agora? próximo descanso em que fica
 * disponível (null antes da abertura). Passivos e sem limite estão sempre disponíveis.
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{id:string, name:string, againstText:string, text:string, level:number, item:string|null,
 *   passive:boolean, unlimited:boolean, rechargeRests:number|null, available:boolean,
 *   lastUsedAtRest:number|null, nextAvailableAtRest:number|null}[]}
 */
export function installedModules(bank, ctx) {
  const { catalog } = withDefaults(ctx);
  return bank.modules.map((id) => {
    const mod = moduleOf(catalog, id);
    const rechargeRests = rechargeOf(catalog, mod);
    return {
      id: mod.id,
      name: mod.name,
      againstText: mod.againstText,
      text: mod.text,
      level: mod.level,
      item: mod.item,
      passive: mod.passive === true,
      unlimited: rechargeRests === null,
      rechargeRests,
      ...rechargeState(bank, catalog, mod)
    };
  });
}

function checkComplication(catalog, complication) {
  const comp = complication ?? {};
  const context = comp.context ?? "complication";
  if (!CONTEXTS.includes(context)) {
    throw new RuleError("INVALID_COMPLICATION", `Contexto inválido: ${context} (use "complication", "assault-roll" ou "investigation").`);
  }
  if (context !== "complication") return { context };
  if (!catalog.complications[comp.type]) {
    throw new RuleError("INVALID_COMPLICATION", `Tipo de complicação desconhecido: ${comp.type}.`);
  }
  if (!catalog.severities[comp.severity]) {
    throw new RuleError("INVALID_COMPLICATION", `Gravidade inválida: ${comp.severity} (use leve, media ou grave).`);
  }
  const lossAmount = comp.lossAmount ?? null;
  if (lossAmount !== null && (typeof lossAmount !== "number" || !Number.isFinite(lossAmount) || lossAmount < 0)) {
    throw new RuleError("INVALID_COMPLICATION", `Perda em ouro inválida: ${lossAmount}.`);
  }
  return { context, type: comp.type, severity: comp.severity, lossAmount };
}

/** Chaves de efeito de complicação que geram perda em ouro (D-170). */
const GOLD_LOSS_KEYS = Object.freeze(["lossPct", "lossPayroll", "resolveAssault", "greatAssault", "choicePayPayrollOrLoseProgress"]);

/** A complicação tem perda em ouro? lossAmount informado manda; senão, pelos efeitos da tabela (D-170). */
function hasGoldLoss(catalog, comp) {
  if (comp.lossAmount !== null) return comp.lossAmount > 0;
  const effects = catalog.complications[comp.type].severities[comp.severity].effects;
  return GOLD_LOSS_KEYS.some((k) => effects[k]);
}

/** Opções de um módulo para a complicação (sem olhar a recarga). */
function optionsFor(catalog, mod, comp) {
  const e = mod.effect;
  const out = [];
  const add = (action, result, label = ACTION_LABELS[action]) => out.push({ moduleId: mod.id, action, label: `${mod.name}: ${label}`, result });
  if (comp.context === "assault-roll") {
    if (e.rerollAssaultTest) add("reroll", { reroll: true });
    return out;
  }
  if (comp.context === "investigation") {
    if (e.investigationAdvantage) add("advantage", { advantage: true });
    return out;
  }
  const covers = mod.against.includes(comp.type);
  if (!covers) return out;
  const typeName = catalog.complications[comp.type].name;
  if (e.ignoreComplication || (e.ignoreSeverities ?? []).includes(comp.severity)) {
    add("ignore", { ignore: true }, `ignorar ${typeName} (${catalog.severities[comp.severity].name.toLowerCase()})`);
  }
  if (e.severityShift && !(e.excludesSeverities ?? []).includes(comp.severity)) {
    const order = catalog.severityOrder;
    const target = order.indexOf(comp.severity) + e.severityShift;
    if (target < 0) {
      // D-40: "um grau menos grave" sobre leve = ignorada.
      add("reduce-severity", { severityShift: e.severityShift, ignore: true, severity: null }, `${typeName} leve é ignorado`);
    } else {
      const severity = order[target];
      add("reduce-severity", { severityShift: e.severityShift, severity }, `${typeName} passa a ${catalog.severities[severity].name.toLowerCase()}`);
    }
  }
  if (e.lossMultiplier !== undefined && hasGoldLoss(catalog, comp)) {
    const result = { lossMultiplier: e.lossMultiplier };
    if (comp.lossAmount !== null) result.lossAfter = roundPo(comp.lossAmount * e.lossMultiplier);
    add("halve-loss", result);
  }
  return out;
}

/**
 * Usos de módulos possíveis agora contra uma complicação (ou num teste de assalto), já filtrados pela
 * recarga (R-MOD-02, R-MOD-15..R-MOD-23). Módulos diferentes podem ser combinados (D-174).
 * @param {object} bank
 * @param {{type?:string, severity?:string, lossAmount?:number, context?:"complication"|"assault-roll"}} complication
 * @param {{catalog?:object}} [ctx]
 * @returns {{moduleId:string, action:string, label:string, result:object}[]}
 */
export function moduleOptions(bank, complication, ctx) {
  const { catalog } = withDefaults(ctx);
  const comp = checkComplication(catalog, complication);
  return installedModules(bank, { catalog })
    .filter((m) => !m.passive && m.available)
    .flatMap((m) => optionsFor(catalog, moduleOf(catalog, m.id), comp));
}

/** Efeito genérico de uma ação, sem complicação informada. */
function genericEffect(mod, action) {
  const e = mod.effect;
  if (action === "ignore") return { ignore: true };
  if (action === "reduce-severity") return { severityShift: e.severityShift };
  if (action === "reroll") return { reroll: true };
  if (action === "advantage") return { advantage: true };
  return { lossMultiplier: e.lossMultiplier };
}

/**
 * Usa um módulo: valida, gasta o uso (recarga) e descreve o efeito. Não aplica a complicação (F09/F11).
 * Com `complication`, confere que a ação serve para ela e devolve o efeito exato (ex.: Calote leve →
 * ignorado); sem ela, devolve o efeito genérico da ação.
 * @param {object} bank
 * @param {{moduleId:string, action:string, complication?:object}} args
 * @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], effect:object}}
 */
export function useModule(bank, args, ctx) {
  const { catalog } = withDefaults(ctx);
  const { moduleId, action, complication } = args ?? {};
  const mod = moduleOf(catalog, moduleId);
  if (!bank.modules.includes(mod.id)) {
    throw new RuleError("MODULE_NOT_INSTALLED", `${mod.name} não está instalado.`);
  }
  const actions = actionsOf(mod);
  if (mod.effect.forceClientOffer) {
    throw new RuleError("MODULE_NOT_USABLE", `${mod.name} é usado pela ação própria (escolher o nível do cliente).`);
  }
  if (mod.passive === true || actions.length === 0) {
    throw new RuleError("MODULE_NOT_USABLE", `${mod.name} não tem uso a gastar: o efeito é permanente.`);
  }
  if (!actions.includes(action)) {
    throw new RuleError("INVALID_MODULE_ACTION", `${mod.name} não permite a ação "${action}".`);
  }
  const state = rechargeState(bank, catalog, mod);
  if (!state.available) {
    const when = state.nextAvailableAtRest === null
      ? "o banco ainda não abriu"
      : `disponível de novo no descanso ${state.nextAvailableAtRest}`;
    throw new RuleError("MODULE_RECHARGING", `${mod.name} já foi usado nesta recarga (${when}).`);
  }
  let effect;
  if (complication !== undefined) {
    const comp = checkComplication(catalog, complication);
    const option = optionsFor(catalog, mod, comp).find((o) => o.action === action);
    if (!option) {
      throw new RuleError("INVALID_MODULE_ACTION", `${mod.name} não pode ser usado assim nesta complicação.`);
    }
    effect = option.result;
  } else {
    effect = genericEffect(mod, action);
  }
  const period = rechargeOf(catalog, mod);
  const next = period === null ? clone(bank) : markUsed(bank, moduleCooldownKey(mod.id));
  const recharge = period === null ? "" : ` Próximo uso após ${period} descansos longos (ciclo da abertura).`;
  return {
    bank: next,
    events: [{
      type: "module-used",
      moduleId: mod.id,
      action,
      effect,
      text: `${mod.name} usado: ${ACTION_LABELS[action].toLowerCase()}.${recharge}`
    }],
    pending: [],
    effect
  };
}

/**
 * Corvos Mensageiros (R-MOD-18): o fundador pode testar à distância, com o próprio bônus, sem limite.
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {boolean}
 */
export function canRemoteTest(bank, ctx) {
  const { catalog } = withDefaults(ctx);
  return bank.modules.some((id) => moduleOf(catalog, id).effect.founderRemoteTest === true);
}

/**
 * Abóbada Entre Planos (R-MOD-24): fração do conteúdo do cofre fora do plano (assaltos calculam perdas só
 * sobre o restante). 0 sem o módulo. A soma com o Mímico (D-45: 3/4) é feita por quem calcula o assalto.
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {number} entre 0 e 1
 */
export function offPlaneFraction(bank, ctx) {
  const { catalog } = withDefaults(ctx);
  const total = bank.modules.reduce((sum, id) => sum + (moduleOf(catalog, id).effect.protectedVaultFraction ?? 0), 0);
  return Math.min(total, 1);
}

/** Dados padrão, do menor ao maior (R-MOD-29: "o menor dado que cubra a lista"). */
const STANDARD_DICE = Object.freeze([4, 6, 8, 10, 12, 20, 100]);

/**
 * Menor dado padrão que cubra uma lista de `n` itens (d4, d6, d8, d10, d12, d20; acima de 20, d100; acima de
 * 100, dn). @param {number} n (≥ 1) @returns {number} faces
 */
export function brokerDie(n) {
  return STANDARD_DICE.find((d) => d >= n) ?? n;
}

/**
 * Clientes que o Corretor pode sortear neste nível (R-MOD-29, D-335): do catálogo (inclui personalizados), do
 * nível escolhido, cujo depósito cabe no cofre (a Relíquia é um item e sempre cabe), sem os que o banco já
 * tem, sem os recusados por extraordinários (Anjo) e sem os de `excludeClientIds`. Ordem do catálogo.
 * @param {object} bank @param {number} level @param {{catalog?:object}} [ctx]
 * @param {{excludeClientIds?:string[]}} [opts]
 * @returns {{clientId:string, name:string, deposit:number, depositText:string, income:number}[]}
 */
export function clientBrokerCandidates(bank, level, ctx, opts = {}) {
  const c = withDefaults(ctx);
  const exclude = new Set(opts.excludeClientIds ?? []);
  const room = clientRoom(bank, c);
  return Object.values(c.catalog.clients)
    .filter((def) => def.level === level && def.deposit <= room && !exclude.has(def.id))
    .filter((def) => !bank.clients.some((cl) => cl.clientId === def.id))
    .filter((def) => clientRefusedBy(bank, def.id, c).length === 0)
    .map((def) => ({ clientId: def.id, name: def.name, deposit: def.deposit, depositText: def.depositText, income: def.income }));
}

/**
 * Situação do Corretor de Clientes para a interface (R-MOD-29): instalado? recarga? níveis que pode escolher
 * (1..nível concluído) com quantos clientes cabem em cada um, e o que impede o uso agora.
 * Códigos em `blockers`: MODULE_NOT_INSTALLED, MODULE_RECHARGING, CLIENT_LIMIT.
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{installed:boolean, available:boolean, nextAvailableAtRest:number|null,
 *   levels:{level:number, candidates:number, die:number|null}[], blockers:{code:string, text:string}[]}}
 */
export function clientBrokerStatus(bank, ctx) {
  const c = withDefaults(ctx);
  const mod = moduleOf(c.catalog, CLIENT_BROKER_ID);
  const installed = bank.modules.includes(mod.id);
  const state = rechargeState(bank, c.catalog, mod);
  const blockers = [];
  if (!installed) blockers.push({ code: "MODULE_NOT_INSTALLED", text: `${mod.name} não está instalado.` });
  else if (!state.available) {
    const when = state.nextAvailableAtRest === null ? "o banco ainda não abriu" : `disponível no descanso ${state.nextAvailableAtRest}`;
    blockers.push({ code: "MODULE_RECHARGING", text: `${mod.name} já foi usado nesta recarga (${when}).` });
  }
  const max = maxClients(bank, c);
  if (bank.clients.length >= max) {
    blockers.push({ code: "CLIENT_LIMIT", text: `Não há vaga de cliente especial (máximo ${max}).` });
  }
  const levels = [];
  for (let level = 1; level <= bank.level; level++) {
    const n = clientBrokerCandidates(bank, level, c).length;
    levels.push({ level, candidates: n, die: n > 0 ? brokerDie(n) : null });
  }
  return { installed, available: installed && state.available, nextAvailableAtRest: state.nextAvailableAtRest, levels, blockers };
}

/** Sorteio do Corretor: rola o menor dado que cubra a lista e repete enquanto passar dela. */
async function brokerDraw(bank, level, c, excluded) {
  if (!Number.isInteger(level) || level < 1 || level > bank.level) {
    throw new RuleError("INVALID_LEVEL", `Escolha um nível de cliente entre 1 e o nível do banco (${bank.level}).`);
  }
  const max = maxClients(bank, c);
  if (bank.clients.length >= max) {
    throw new RuleError("CLIENT_LIMIT", `O Corretor exige vaga de cliente especial (o banco já tem ${max}).`);
  }
  const list = clientBrokerCandidates(bank, level, c, { excludeClientIds: excluded });
  if (list.length === 0) {
    throw new RuleError("VAULT_FULL", `Nenhum cliente de nível ${level} cabe no cofre (ou todos já foram considerados).`);
  }
  const die = brokerDie(list.length);
  const table = {
    title: `Corretor de Clientes — nível ${level} (d${die})`,
    rows: [
      ...list.map((cl, i) => ({ range: [i + 1, i + 1], label: cl.name, detail: `${cl.depositText}, renda ${cl.income} po` })),
      ...(die > list.length ? [{ range: [list.length + 1, die], label: "Rolar de novo" }] : [])
    ]
  };
  const rolls = [];
  let roll;
  do {
    roll = (await c.roller(`1d${die}`, { kind: "client-broker", label: table.title, table, context: { level } })).total;
    rolls.push(roll);
  } while (roll > list.length);
  return { list, die, rolls, chosen: list[roll - 1] };
}

/** Pendência "client-offer" do Corretor (presentClient + contexto do sorteio; Reserva real pode ser rerrolada). */
function brokerOffer(bank, draw, level, excluded, c, mod) {
  const offer = presentClient(bank, draw.chosen.clientId, c);
  const p = offer.pending[0];
  const needsGm = mod.effect.forceClientOffer.gmApprovalFor.includes(draw.chosen.clientId);
  const pending = {
    ...p,
    id: `client-broker-${draw.chosen.clientId}-${bank.clock.rest}`,
    prompt: `${mod.name} (d${draw.die}: ${draw.rolls.join(", ")}): ${p.prompt}` +
      (needsGm ? ` ${draw.chosen.name} ainda depende da aprovação do Mestre; se ele não aprovar, rola-se de novo.` : "") +
      " Recusar não tem custo, mas o módulo só volta depois de 7 descansos longos.",
    options: needsGm ? [...p.options, { id: "reroll", label: "O Mestre não aprova: rolar de novo" }] : p.options,
    context: {
      ...p.context,
      broker: {
        level,
        die: draw.die,
        rolls: draw.rolls,
        candidates: draw.list.map((x) => x.clientId),
        excluded: [...excluded],
        needsGmApproval: needsGm
      }
    }
  };
  return { events: offer.events, pending };
}

/**
 * Corretor de Clientes (R-MOD-29, D-334, D-335): uma vez a cada 7 descansos, o fundador escolhe o nível do cliente
 * (1..nível do banco); precisa ter vaga de cliente e espaço no cofre. Lista os clientes daquele nível cujo
 * depósito cabe (clientBrokerCandidates), rola o menor dado padrão que cubra a lista e rola de novo se passar
 * dela. O resultado vira a pendência "client-offer" (aceitar / recusar sem custo; Reserva real: + "reroll"
 * se o Mestre não aprovar — rerollClientBroker). A recarga é gasta no uso, mesmo que o fundador recuse.
 * Códigos: MODULE_NOT_INSTALLED, MODULE_RECHARGING, INVALID_LEVEL, CLIENT_LIMIT, VAULT_FULL.
 * @param {object} bank @param {{level:number}} args @param {{catalog?:object, roller:Function}} ctx
 * @returns {Promise<{bank:object, events:object[], pending:object[], clientId:string, die:number, rolls:number[],
 *   candidates:string[]}>}
 */
export async function useClientBroker(bank, args, ctx) {
  const c = withDefaults(ctx);
  const mod = moduleOf(c.catalog, CLIENT_BROKER_ID);
  if (!bank.modules.includes(mod.id)) throw new RuleError("MODULE_NOT_INSTALLED", `${mod.name} não está instalado.`);
  const state = rechargeState(bank, c.catalog, mod);
  if (!state.available) {
    const when = state.nextAvailableAtRest === null ? "o banco ainda não abriu" : `disponível de novo no descanso ${state.nextAvailableAtRest}`;
    throw new RuleError("MODULE_RECHARGING", `${mod.name} já foi usado nesta recarga (${when}).`);
  }
  const level = args?.level;
  const draw = await brokerDraw(bank, level, c, []);
  const next = markUsed(bank, moduleCooldownKey(mod.id));
  const offer = brokerOffer(next, draw, level, [], c, mod);
  return {
    bank: next,
    events: [{
      type: "module-used",
      moduleId: mod.id,
      action: "client-offer",
      effect: { clientId: draw.chosen.clientId },
      text: `${mod.name} usado: nível ${level}, d${draw.die} (${draw.rolls.join(", ")}) → ${draw.chosen.name}. ` +
        `Próximo uso após ${rechargeOf(c.catalog, mod)} descansos longos (ciclo da abertura).`
    }, ...offer.events],
    pending: [offer.pending],
    clientId: draw.chosen.clientId,
    die: draw.die,
    rolls: draw.rolls,
    candidates: draw.list.map((x) => x.clientId)
  };
}

/**
 * O Mestre não aprovou o cliente sorteado pelo Corretor (Reserva real — R-MOD-29): rola de novo, no mesmo
 * nível, sem o cliente negado (D-334) e sem gastar outra recarga. Só no mesmo descanso em que o Corretor foi
 * usado (BROKER_NOT_USED). `context` = context da pendência "client-offer" do Corretor.
 * @param {object} bank @param {{clientId:string, broker:{level:number, excluded?:string[]}}} context
 * @param {{catalog?:object, roller:Function}} ctx
 * @returns {Promise<{bank:object, events:object[], pending:object[], clientId:string, die:number, rolls:number[],
 *   candidates:string[]}>}
 */
export async function rerollClientBroker(bank, context, ctx) {
  const c = withDefaults(ctx);
  const mod = moduleOf(c.catalog, CLIENT_BROKER_ID);
  const broker = context?.broker;
  if (!broker || bank.cooldowns[moduleCooldownKey(mod.id)] !== bank.clock.rest) {
    throw new RuleError("BROKER_NOT_USED", `${mod.name} não foi usado neste descanso: não há sorteio para refazer.`);
  }
  const excluded = [...(broker.excluded ?? []), context.clientId];
  const denied = c.catalog.clients[context.clientId]?.name ?? context.clientId;
  const draw = await brokerDraw(bank, broker.level, c, excluded);
  const next = clone(bank);
  const offer = brokerOffer(next, draw, broker.level, excluded, c, mod);
  return {
    bank: next,
    events: [{
      type: "client-broker-reroll",
      moduleId: mod.id,
      denied: context.clientId,
      clientId: draw.chosen.clientId,
      text: `O Mestre não aprovou ${denied}: ${mod.name} rola de novo (d${draw.die}: ${draw.rolls.join(", ")}) → ${draw.chosen.name}.`
    }, ...offer.events],
    pending: [offer.pending],
    clientId: draw.chosen.clientId,
    die: draw.die,
    rolls: draw.rolls,
    candidates: draw.list.map((x) => x.clientId)
  };
}

/**
 * Sala de Interrogatórios (R-MOD-27, R-MOD-30 — uso da G05): o módulo está instalado e com o uso disponível
 * (1×/7 descansos, janelas da abertura)? Gastar: useModule(bank, { moduleId: "sala-de-interrogatorios",
 * action: "advantage" }) → effect { advantage: true }.
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{installed:boolean, available:boolean, nextAvailableAtRest:number|null}}
 */
export function interrogationRoomStatus(bank, ctx) {
  const { catalog } = withDefaults(ctx);
  const mod = Object.values(catalog.modules).find((m) => m.effect.investigationAdvantage);
  const installed = bank.modules.includes(mod.id);
  if (!installed) return { installed, available: false, nextAvailableAtRest: null };
  const state = rechargeState(bank, catalog, mod);
  return { installed, available: state.available, nextAvailableAtRest: state.nextAvailableAtRest };
}
