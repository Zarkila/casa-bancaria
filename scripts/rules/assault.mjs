/**
 * Assaltos: d6 de assalto aleatório, teste de assalto (1d20 + Segurança), grande assalto, perdas proporcionais,
 * rolar de novo (Mural dos Procurados, Ogro porteiro), assalto narrado (ficha da cena, valor levado,
 * recuperação) e Esqueletos descobertos.
 * Fonte (v1.1): `A Casa Bancaria2.pdf` p.5 ("Assaltos", "Assaltos narrados", "Depósitos — Perdas"), p.2–3
 * (Mímico, Naga, Esqueletos, Ogro, Gárgulas), p.6 (Moedas do mendigo, Relíquia, Tesouro de um reino exilado),
 * p.7 (Assalto médio/grave), p.9 (Mural dos Procurados; Abóbada Entre Planos); D-20, D-45..D-48, D-152, D-163,
 * D-172, D-173, D-199, D-220..D-227, D-301, D-345, D-346.
 *
 * Teste (R-ASS-01..05, R-ASS-10): 1d20 + Segurança contra a CD do nível (+2 do Tesouro de um reino exilado).
 *   Falha: 10%; falha por 5+: 25% (Gárgulas de fachada: 10% — R-EXT-59). Grande assalto (Assalto grave): o
 *   mesmo teste com a CD +2 e QUALQUER falha leva 25%; as Gárgulas não valem nele (D-301).
 *   O d20 passa por rollCheck (ARQUITETURA v1.1, G06): meta { kind: "check", checkType: "assault", label, dc (já
 *   com +2 no grande), bonusParts (partes da Segurança, bônus manuais com manual: true e, se passar de +10, a
 *   parcela negativa "Limite da Segurança"), mode (vantagem/desvantagem dos bônus manuais de Segurança — B5),
 *   context }. A resposta pode trazer extraBonus (soma ao total). O d6 aleatório leva `meta.table` com as 6 faces.
 *
 * Perdas (D-46, D-223): fração = % do resultado × (1 − proteção) × lossMultiplier, aplicada a cada parte do
 *   cofre: ouro do fundador (funds.founder), depósitos da cidade (deposits.city) e cada cliente
 *   (clients[].amount), cada uma com roundPo. Proteção = Mímico (1/4) + Abóbada (1/2), somadas, até 1 (D-45).
 *   Capital emprestado a negócios não está no cofre e não é exposto (R-ASS-12). A parte da cidade vira dívida
 *   (recordDepositorLoss); a de cada cliente passa por recordClientLoss (dragão ×2, Nove Infernos em favores,
 *   crime da Coroa — D-199). Gemas/objetos: o módulo calcula o valor proporcional e o mestre escolhe os itens
 *   (pendência "assault-items" → takeVaultItems).
 *
 * Rolar de novo (D-222, D-345): após uma FALHA, se o Mural dos Procurados (opção "reroll") ou o Ogro porteiro
 *   (opção "reroll-extra:<staffId>", 1×/7, recarga em cooldowns[ogreRerollKey(staffId)]) estiver disponível,
 *   as perdas ficam suspensas e a pendência "assault-reroll" oferece cada fonte ou "accept"
 *   (acceptAssaultResult). applyAssaultReroll(bank, { ...context, rerollBy: idDaOpção }) usa a fonte e rola
 *   de novo; se falhar outra vez e ainda houver outra fonte, a pendência volta (cada fonte é um uso próprio).
 *
 * API — consultas
 *   assaultDc(bank, ctx) → { dc, base, bonus }                       CD do nível + clientes (reino exilado)
 *   assaultFaces(bank, ctx) → number[]                               faces do d6 aleatório (+ Relíquia)
 *   assaultProtection(bank, ctx) → { mimic, offPlane, total }        fração do cofre a salvo de ladrões
 *   assaultPrompt(bank, { great, source }, ctx) → pendência "resolve-assault" (rolar / mendigo / narrar)
 *   narratedAssaultSheet(bank, ctx) → ficha da cena (etapas, defesas, cofre, guardas, lembretes)
 *
 * API — operações ({ bank, events, pending, ... })
 *   async randomAssaultCheck(bank, ctx) → { ..., d6, assault }       seguro chamar a cada descanso
 *   async resolveAssault(bank, { great, source, useBeggarWarning, reroll, lossMultiplier }, ctx)
 *       → { ..., roll, losses }   losses null enquanto a pendência "assault-reroll" estiver aberta
 *       reroll: undefined = oferecer; true = usar a primeira fonte disponível; id da opção = essa fonte; false = não
 *   async applyAssaultReroll(bank, context, ctx) → { ..., roll, losses }   usa a fonte (context.rerollBy;
 *       padrão: a primeira disponível) e rola de novo
 *   rerollSources(bank, ctx) → [{ id, kind: "module"|"extra", label, ... }]  fontes de "rolar de novo" agora
 *   ogreRerollKey(staffId) → chave da recarga do Ogro porteiro
 *   acceptAssaultResult(bank, context, ctx) → { ..., roll, losses }        aceita o resultado sem rerrolar
 *   takeVaultItems(bank, itemIds, ctx, { reason }) → { ..., items, value }  gemas/objetos levados
 *   applyNarratedTheft(bank, { amount, items }, ctx) → { ..., losses }       assalto narrado: valor digitado
 *   recoverStolen(bank, { amount, items }, ctx) → { ..., toDepositors, toFounder }
 *   skeletonsDiscovered(bank, ctx) → pendência "complication" (Corrida ao balcão média) para a F09
 *
 * Chaves de recarga: RANDOM_ASSAULT_COOLDOWN = "random-assault" (descanso da última rolagem do d6);
 *   ogreRerollKey(staffId) = "extra-reroll-assault:<staffId>".
 * Códigos de erro: NOT_OPEN, INVALID_ASSAULT, INVALID_AMOUNT, PERK_UNAVAILABLE, REROLL_UNAVAILABLE,
 *   EXCEEDS_EXPOSED, NOT_FOUND, NOT_ELIGIBLE (+ os de deposits.mjs, clients.mjs, modules.mjs, funds.mjs).
 */
import { RuleError, clone, roundPo } from "./util.mjs";
import { withDefaults } from "./state.mjs";
import { isCycleBoundary, canUse, markUsed } from "./clock.mjs";
import { computeSecurity, defensesByStage } from "./security.mjs";
import { vaultStats } from "./vault.mjs";
import { moduleOptions, useModule, offPlaneFraction } from "./modules.mjs";
import { recordDepositorLoss, recoverDeposits, depositDebt } from "./deposits.mjs";
import { vaultContents, receive, addItem } from "./funds.mjs";
import { extraordinaryOf, activeStaff } from "./staff.mjs";
import { rollCheck } from "./rolls.mjs";
import {
  extraAssaultFaces, assaultDcBonus, clientPerks, useClientPerk, recordClientLoss, PERKS
} from "./clients.mjs";

/** Chave em bank.cooldowns com o descanso da última rolagem do d6 de assalto aleatório. */
export const RANDOM_ASSAULT_COOLDOWN = "random-assault";

/**
 * Chave de recarga do "refaz uma rolagem de assalto" de um extraordinário (Ogro porteiro, 1×/7 — D-345).
 * @param {string} staffId @returns {string}
 */
export function ogreRerollKey(staffId) {
  return `extra-reroll-assault:${staffId}`;
}

const SOURCES = Object.freeze(["random", "complication", "manual"]);
const SOURCE_TEXT = Object.freeze({
  random: "assalto aleatório",
  complication: "complicação de negócio",
  manual: "assalto criado pelo Mestre"
});
const pct = (f) => `${Math.round(f * 1000) / 10}%`;
const sum = (values) => values.reduce((a, b) => a + b, 0);

function checkAmount(amount) {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) {
    throw new RuleError("INVALID_AMOUNT", `Valor inválido: ${amount}. Use um número de po maior ou igual a zero.`);
  }
}

function levelOf(bank, catalog) {
  const level = catalog.levels[bank.level];
  if (!level || bank.clock.openedAtRest === null) {
    throw new RuleError("NOT_OPEN", "O banco ainda não abriu: não há assaltos antes do fim da montagem do nível 1.");
  }
  return level;
}

/**
 * CD dos assaltos (R-ASS-01, R-ASS-02, R-CLI-36): CD do nível concluído + bônus de clientes (reino exilado +2).
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {{dc:number, base:number, bonus:number}}
 */
export function assaultDc(bank, ctx) {
  const c = withDefaults(ctx);
  const base = levelOf(bank, c.catalog).assaultDc;
  const bonus = assaultDcBonus(bank, c);
  return { dc: base + bonus, base, bonus };
}

/**
 * Faces do d6 que causam assalto aleatório (R-ASS-07, R-ASS-08, R-CLI-30): [1] nos níveis 1–2, [1, 2] no 3;
 * cada Relíquia sob custódia acrescenta o resultado seguinte (D-220).
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {number[]}
 */
export function assaultFaces(bank, ctx) {
  const c = withDefaults(ctx);
  const faces = [...levelOf(bank, c.catalog).assaultFaces];
  const extra = extraAssaultFaces(bank, c);
  for (let i = 0; i < extra; i++) faces.push(Math.max(...faces) + 1);
  return faces.filter((f) => f <= 6);
}

/**
 * Fração do conteúdo do cofre a salvo de ladrões (R-EXT-39, R-MOD-24; D-45): Mímico (1/4) + Abóbada (1/2),
 * somados, no máximo 1.
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {{mimic:number, offPlane:number, total:number}}
 */
export function assaultProtection(bank, ctx) {
  const c = withDefaults(ctx);
  const mimic = sum(extraordinaryOf(bank, c).map((e) => e.effects.protectedVaultFraction ?? 0));
  const offPlane = offPlaneFraction(bank, c);
  return { mimic, offPlane, total: Math.min(1, mimic + offPlane) };
}

function protectionText(prot) {
  const parts = [];
  if (prot.mimic > 0) parts.push(`${pct(prot.mimic)} com o Mímico`);
  if (prot.offPlane > 0) parts.push(`${pct(prot.offPlane)} fora do plano (Abóbada)`);
  return parts.length === 0 ? "" : ` A salvo dos ladrões: ${parts.join(" + ")} (D-45).`;
}

/** Lembretes do assalto: Naga só protege dinheiro limpo (R-EXT-37). */
function assaultReminders(bank, c) {
  return extraordinaryOf(bank, c)
    .filter((e) => e.effects.protectsOnlyCleanMoney)
    .map((e) => ({ type: "assault-reminder", text: `${e.name}: só protege dinheiro de origem limpa.` }));
}

function beggarPerk(bank, c) {
  const warnings = clientPerks(bank, c).filter((p) => p.perk === PERKS.BEGGAR_WARNING && p.available);
  return warnings.find((p) => p.queued) ?? warnings[0] ?? null;
}

/**
 * Pendência para resolver um assalto (aleatório, de complicação ou criado pelo Mestre): rolar a Segurança,
 * rolar com o aviso do mendigo (se disponível — R-CLI-27) ou transformar em cena (R-ASS-13).
 * @param {object} bank @param {{great?:boolean, source?:string}} spec @param {{catalog?:object}} [ctx]
 * @returns {{id:string, kind:string, prompt:string, options:{id:string,label:string}[], context:object}}
 */
export function assaultPrompt(bank, spec = {}, ctx) {
  const c = withDefaults(ctx);
  const { great = false, source = "random" } = spec;
  const beggar = beggarPerk(bank, c);
  const what = great ? "um grande assalto" : "um assalto";
  const warningLabel = beggar && `Rolar com o aviso do mendigo (Segurança +${beggar.value})`;
  const options = [{ id: "roll", label: beggar?.queued ? warningLabel : "Rolar o assalto (1d20 + Segurança)" }];
  if (beggar && !beggar.queued) options.push({ id: "roll-beggar", label: warningLabel });
  options.push({ id: "narrate", label: "Transformar em cena (assalto narrado, sem rolar a Segurança)" });
  return {
    id: `resolve-assault-${bank.clock.rest}-${bank.ledger.length}`,
    kind: "resolve-assault",
    prompt: `O banco sofre ${what} (${SOURCE_TEXT[source] ?? source}). Como resolver?`,
    options,
    context: { great, source, beggarEntryId: beggar?.entryId ?? null }
  };
}

/**
 * d6 de assalto aleatório (R-ASS-07, R-ASS-08, R-CLI-30; D-20, D-220): só no fim de cada ciclo de 7 descansos
 * desde a abertura e uma vez por descanso. Assalto → pendência "resolve-assault" (assaultPrompt).
 * @param {object} bank @param {{catalog?:object, roller:Function}} ctx
 * @returns {Promise<{bank:object, events:object[], pending:object[], d6:number|null, assault:boolean}>}
 */
export async function randomAssaultCheck(bank, ctx) {
  const c = withDefaults(ctx);
  const every = c.catalog.assault.randomCheckEveryRests;
  if (!isCycleBoundary(bank, every) || bank.cooldowns[RANDOM_ASSAULT_COOLDOWN] === bank.clock.rest) {
    return { bank, events: [], pending: [], d6: null, assault: false };
  }
  const faces = assaultFaces(bank, c);
  const meta = {
    kind: "random-assault",
    label: "d6 de assalto aleatório",
    table: {
      title: "Assalto aleatório (d6)",
      rows: [1, 2, 3, 4, 5, 6].map((f) => ({ range: [f, f], label: faces.includes(f) ? "O banco sofre um assalto" : "Nada acontece" }))
    }
  };
  const { total: d6 } = await c.roller(c.catalog.assault.randomDie, meta);
  const next = clone(bank);
  next.cooldowns[RANDOM_ASSAULT_COOLDOWN] = next.clock.rest;
  const assault = faces.includes(d6);
  const text = `d6 de assalto aleatório: ${d6} (assalto em ${faces.join(" ou ")}). ` +
    (assault ? "O banco sofre um assalto!" : "Nenhum assalto neste ciclo.");
  const events = [{ type: "random-assault-check", d6, faces, assault, text }];
  const pending = assault ? [assaultPrompt(next, { great: false, source: "random" }, c)] : [];
  return { bank: next, events, pending, d6, assault };
}

function checkSpec(spec) {
  const { great = false, source = "random", lossMultiplier = 1 } = spec;
  if (!SOURCES.includes(source)) {
    throw new RuleError("INVALID_ASSAULT", `Origem de assalto inválida: ${source} (use random, complication ou manual).`);
  }
  if (typeof lossMultiplier !== "number" || !Number.isFinite(lossMultiplier) || lossMultiplier < 0 || lossMultiplier > 1) {
    throw new RuleError("INVALID_ASSAULT", `Multiplicador de perda inválido: ${lossMultiplier} (entre 0 e 1).`);
  }
  return { great: great === true, source, lossMultiplier };
}

/**
 * Rola 1d20 + Segurança contra a CD e classifica o resultado (D-221). Grande assalto: CD +2 e 25% em qualquer
 * falha (R-ASS-10). Gárgulas de fachada: falha por 5+ leva 10% (R-EXT-59), nunca no grande assalto (D-301).
 */
async function rollTest(bank, c, spec) {
  const rules = c.catalog.assault;
  const security = computeSecurity(bank, c, { extraBonus: spec.extraBonus, extraLabel: spec.extraLabel });
  const base = assaultDc(bank, c).dc;
  const dc = spec.great ? base + rules.great.dcBonus : base;
  const what = spec.great ? "Grande assalto" : "Assalto";
  // As parcelas mostradas somam a Segurança já limitada a +10 (D-390): o excesso vira uma parcela negativa.
  const bonusParts = security.parts.map((p) => (p.manual ? { label: p.label, value: p.value, manual: true } : { label: p.label, value: p.value }));
  if (security.capped) {
    bonusParts.push({ label: `Limite da Segurança (+${security.cap})`, value: security.cap - security.uncapped });
  }
  const check = await rollCheck(c, {
    checkType: "assault",
    label: `${what}: 1d20 + Segurança contra CD ${dc}`,
    dc,
    bonusParts,
    modeSources: security.modeSources,
    context: { great: spec.great, source: spec.source }
  });
  const total = check.total;
  const margin = check.margin;
  const success = check.success;
  const failBy = !success && -margin >= rules.failByMargin;
  const table = spec.great ? rules.great : rules;
  const cut = failBy && !spec.great
    ? extraordinaryOf(bank, c).find((e) => typeof e.effects.assaultFailByLossPct === "number")
    : undefined;
  let lossPct = success ? rules.successLossPct : failBy ? table.failByLossPct : table.failLossPct;
  if (cut) lossPct = Math.min(lossPct, cut.effects.assaultFailByLossPct);
  return {
    d20: check.die, dice: check.dice, mode: check.mode, extraBonus: check.extraBonus, manual: security.manual,
    manualBonuses: security.manualNames,
    security: security.total, dc, total, margin, success, failBy, lossPct, reducedBy: cut ? cut.name : null
  };
}

function rollText(roll, great) {
  const what = great ? "Grande assalto" : "Assalto";
  const how = roll.mode === "advantage" ? " com vantagem" : roll.mode === "disadvantage" ? " com desvantagem" : "";
  const extra = roll.extraBonus ? ` ${roll.extraBonus > 0 ? "+" : "−"} ${Math.abs(roll.extraBonus)} (bônus na hora)` : "";
  const manual = roll.manual ? ` (bônus manuais: ${roll.manualBonuses.join(", ")})` : "";
  const head = `${what}${how}: 1d20 (${roll.d20}) + Segurança ${roll.security}${manual}${extra} = ${roll.total} contra CD ${roll.dc}`;
  if (roll.success) return `${head}. Sucesso: os ladrões fogem de mãos vazias.`;
  const cut = roll.reducedBy ? ` (${roll.reducedBy}: em vez de 25%)` : "";
  return `${head}. Falha${roll.failBy ? " por 5 ou mais" : ""}: os ladrões levam ${pct(roll.lossPct)} do conteúdo do cofre${cut}.`;
}

/** Divide `amount` proporcionalmente às partes, somando exatamente `amount` (maiores restos). */
function splitExact(amount, parts) {
  const base = sum(parts.map((p) => p.value));
  const raw = parts.map((p) => (base === 0 ? 0 : (p.value * amount) / base));
  const out = raw.map((r) => Math.floor(r + 1e-9));
  let left = amount - sum(out);
  const order = raw.map((r, i) => [r - out[i], i]).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (left <= 0) break;
    out[i] += 1;
    left -= 1;
  }
  return out;
}

/**
 * Tira do cofre as perdas por parte e registra dívidas (D-46, D-199). `losses` = { founder, city, clients }.
 * Devolve o novo banco e os eventos/pendências.
 */
function applyLosses(bank, losses, reason, c) {
  let next = clone(bank);
  const events = [];
  const pending = [];
  if (losses.founder > 0) {
    next.funds.founder -= losses.founder;
    const text = `${reason}: ${losses.founder} po do fundador levados do cofre.`;
    events.push({ type: "founder-loss", amount: losses.founder, reason, text });
  }
  if (losses.city > 0) {
    const r = recordDepositorLoss(next, losses.city, { pool: "city", reason, fromVault: true }, c);
    next = r.bank;
    events.push(...r.events);
  }
  for (const [entryId, amount] of Object.entries(losses.clients)) {
    if (amount <= 0) continue;
    const r = recordClientLoss(next, entryId, amount, { reason, fromVault: true }, c);
    next = r.bank;
    events.push(...r.events);
    pending.push(...r.pending);
  }
  const coins = losses.founder + losses.city + sum(Object.values(losses.clients));
  if (coins > 0) {
    const text = `${reason}: ${coins} po em moedas levados do cofre (${lossLines(bank, losses)}).`;
    next.ledger.push({ rest: next.clock.rest, type: "assalto", amount: -coins, source: "vault", text });
  }
  return { bank: next, events, pending };
}

function lossLines(bank, losses) {
  const lines = [`fundador ${losses.founder} po`, `depósitos da cidade ${losses.city} po`];
  for (const entry of bank.clients) lines.push(`${entry.name} ${losses.clients[entry.id]} po`);
  return lines.join("; ");
}

/** Aplica o resultado de um teste de assalto ao banco (perdas, relatório, pendência de itens). */
function applyOutcome(bank, c, roll, spec) {
  const events = [{ type: "assault-roll", great: spec.great, source: spec.source, ...roll, text: rollText(roll, spec.great) }];
  events.push(...assaultReminders(bank, c));
  if (roll.success) {
    events.push({ type: "assault-repelled", great: spec.great, text: "Os ladrões fogem de mãos vazias." });
    return { bank: clone(bank), events, pending: [], roll, losses: null };
  }
  const prot = assaultProtection(bank, c);
  const fraction = roll.lossPct * (1 - prot.total) * spec.lossMultiplier;
  const contents = vaultContents(bank, c);
  const losses = {
    fraction,
    protected: prot.total,
    founder: roundPo(bank.funds.founder * fraction),
    city: roundPo(bank.deposits.city * fraction),
    clients: Object.fromEntries(bank.clients.map((cl) => [cl.id, roundPo((cl.amount ?? 0) * fraction)])),
    items: roundPo(contents.items * fraction)
  };
  losses.total = losses.founder + losses.city + sum(Object.values(losses.clients)) + losses.items;
  const reason = spec.great ? "Grande assalto" : "Assalto";
  const applied = applyLosses(bank, losses, reason, c);
  const multText = spec.lossMultiplier === 1 ? "" : ` Perda multiplicada por ${spec.lossMultiplier} (redução aplicada).`;
  const itemsText = losses.items > 0 ? `; gemas/objetos ${losses.items} po (o Mestre escolhe quais)` : "";
  events.push({
    type: "assault-losses",
    great: spec.great,
    losses,
    text: `${reason}: perda de ${pct(fraction)} de cada parte do cofre.${protectionText(prot)}${multText} ` +
      `Levado: ${lossLines(bank, losses)}${itemsText}. Total: ${losses.total} po. ` +
      "O ouro dos depositantes roubado deve ser reposto pelo fundador ou recuperado."
  }, ...applied.events);
  const pending = [...applied.pending];
  if (losses.items > 0) {
    pending.push({
      id: `assault-items-${bank.clock.rest}-${bank.ledger.length}`,
      kind: "assault-items",
      prompt: `${reason}: os ladrões levam cerca de ${losses.items} po em gemas/objetos. Escolha quais itens foram levados.`,
      options: [{ id: "choose", label: "Escolher os itens levados" }, { id: "none", label: "Nenhum item" }],
      context: { value: losses.items, items: clone(bank.funds.items) }
    });
  }
  return { bank: applied.bank, events, pending, roll, losses };
}

/**
 * Fontes de "rolar de novo um teste de assalto" disponíveis agora (D-222, D-345): Mural dos Procurados (módulo,
 * opção "reroll") e extraordinários com rerollAssaultOncePer (Ogro porteiro, opção "reroll-extra:<staffId>").
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{id:string, kind:"module"|"extra", label:string, name:string, moduleId?:string, staffId?:string, every?:number}[]}
 */
export function rerollSources(bank, ctx) {
  const c = withDefaults(ctx);
  const out = [];
  for (const o of moduleOptions(bank, { context: "assault-roll" }, c).filter((x) => x.action === "reroll")) {
    const name = c.catalog.modules[o.moduleId].name;
    out.push({ id: "reroll", kind: "module", moduleId: o.moduleId, name, label: `Rolar novamente (${name})` });
  }
  for (const e of extraordinaryOf(bank, c)) {
    const every = e.effects.rerollAssaultOncePer;
    if (!every || !canUse(bank, ogreRerollKey(e.staffId), every)) continue;
    out.push({
      id: `reroll-extra:${e.staffId}`, kind: "extra", staffId: e.staffId, name: e.name, every,
      label: `Rolar novamente (${e.name}, uma vez a cada ${every} descansos longos)`
    });
  }
  return out;
}

/** Gasta a fonte de "rolar de novo" (uso do módulo ou recarga do extraordinário). */
function useSource(bank, src, c) {
  if (src.kind === "module") {
    return useModule(bank, { moduleId: src.moduleId, action: "reroll", complication: { context: "assault-roll" } }, c);
  }
  return {
    bank: markUsed(bank, ogreRerollKey(src.staffId)),
    events: [{
      type: "extra-reroll-used", staffId: src.staffId,
      text: `${src.name} refaz a rolagem de assalto (uma vez a cada ${src.every} descansos longos).`
    }],
    pending: []
  };
}

const rollEvent = (roll, spec, extra = {}) => ({ type: "assault-roll", great: spec.great, source: spec.source, ...roll, ...extra });

/**
 * Depois de uma rolagem: aplica o resultado, ou (falha com fonte de "rolar de novo") oferece a pendência
 * "assault-reroll" (mode undefined) ou usa a fonte pedida (true = a primeira; string = id da opção).
 */
async function settle(bank, c, roll, spec, mode, pre) {
  const sources = roll.success || mode === false ? [] : rerollSources(bank, c);
  if (sources.length === 0) {
    const out = applyOutcome(bank, c, roll, spec);
    out.events.unshift(...pre);
    return out;
  }
  const context = {
    great: spec.great, source: spec.source, lossMultiplier: spec.lossMultiplier,
    extraBonus: spec.extraBonus, extraLabel: spec.extraLabel ?? null, roll
  };
  if (mode === undefined) {
    return {
      bank,
      events: [...pre, rollEvent(roll, spec, { text: rollText(roll, spec.great) })],
      pending: [{
        id: `assault-reroll-${bank.clock.rest}-${bank.ledger.length}-${sources.length}`,
        kind: "assault-reroll",
        prompt: `${rollText(roll, spec.great)} Rolar o teste de novo?`,
        options: [...sources.map((s) => ({ id: s.id, label: s.label })), { id: "accept", label: "Aceitar o resultado" }],
        context
      }],
      roll,
      losses: null
    };
  }
  const src = mode === true ? sources[0] : sources.find((s) => s.id === mode);
  if (!src) throw new RuleError("REROLL_UNAVAILABLE", `Não há como rolar de novo com "${mode}" agora.`);
  const superseded = rollEvent(roll, spec, { superseded: true, text: `${rollText(roll, spec.great)} ${src.name}: rola de novo.` });
  return rerollWith(bank, c, spec, src, [...pre, superseded], false);
}

async function rerollWith(bank, c, spec, src, pre, nextMode) {
  const used = useSource(bank, src, c);
  const roll = await rollTest(used.bank, c, spec);
  return settle(used.bank, c, roll, spec, nextMode, [...pre, ...used.events]);
}

/**
 * Resolve um assalto (R-ASS-01, R-ASS-03..R-ASS-05, R-ASS-10..R-ASS-12; D-45, D-46, D-221..D-223, D-301):
 * 1d20 + Segurança contra a CD do nível (+2 com o Tesouro de um reino exilado; +2 no grande assalto).
 * Sucesso: nada é levado. Falha: 10% (25% por 5 ou mais; Gárgulas 10%) do conteúdo exposto; grande assalto:
 * 25% em qualquer falha.
 * - useBeggarWarning: true (primeiro mendigo disponível) ou id da entrada — Segurança +3 neste assalto (D-152).
 * - reroll: undefined = após uma falha, se houver Mural ou Ogro disponível, devolve pendência "assault-reroll"
 *   sem aplicar perdas; true = usa a primeira fonte automaticamente (uma vez); id da opção ("reroll",
 *   "reroll-extra:<staffId>") = essa fonte; false = não oferece.
 * - lossMultiplier: reduções de perda vindas de fora (Fundo da Guilda 0,5 — D-41/D-170); padrão 1.
 * @param {object} bank
 * @param {{great?:boolean, source?:"random"|"complication"|"manual", useBeggarWarning?:boolean|string,
 *   reroll?:boolean|string, lossMultiplier?:number}} opts
 * @param {{catalog?:object, roller:Function}} ctx
 * @returns {Promise<{bank:object, events:object[], pending:object[], roll:object, losses:object|null}>}
 */
export async function resolveAssault(bank, opts = {}, ctx) {
  const c = withDefaults(ctx);
  const spec = checkSpec(opts);
  assaultDc(bank, c); // NOT_OPEN antes de gastar o aviso do mendigo
  let next = bank;
  const pre = [];
  spec.extraBonus = 0;
  const warning = beggarPerk(bank, c);
  if (warning?.queued || opts.useBeggarWarning) {
    const entryId = !warning?.queued && typeof opts.useBeggarWarning === "string" ? opts.useBeggarWarning : warning?.entryId;
    if (!entryId) throw new RuleError("PERK_UNAVAILABLE", "Não há aviso do mendigo disponível.");
    const used = useClientPerk(bank, entryId, PERKS.BEGGAR_WARNING, c);
    next = used.bank;
    pre.push(...used.events);
    spec.extraBonus = used.value;
    spec.extraLabel = "Aviso do mendigo";
  }
  const roll = await rollTest(next, c, spec);
  return settle(next, c, roll, spec, opts.reroll, pre);
}

/**
 * Rolar de novo (R-MOD-17, R-EXT-58; D-173, D-222, D-345): gasta a fonte (`context.rerollBy` = id da opção da
 * pendência; padrão: a primeira disponível — Mural, depois Ogro) e rola o teste de assalto de novo; o novo
 * resultado vale. Se falhar e ainda houver outra fonte, devolve outra pendência "assault-reroll".
 * `context` = context da pendência "assault-reroll" (+ rerollBy).
 * @param {object} bank @param {object} context @param {{catalog?:object, roller:Function}} ctx
 * @returns {Promise<{bank:object, events:object[], pending:object[], roll:object, losses:object|null}>}
 * @throws {RuleError} REROLL_UNAVAILABLE
 */
export async function applyAssaultReroll(bank, context, ctx) {
  const c = withDefaults(ctx);
  const spec = { ...checkSpec(context), extraBonus: context.extraBonus ?? 0, extraLabel: context.extraLabel };
  const sources = rerollSources(bank, c);
  const by = context.rerollBy ?? null;
  const src = by === null ? sources[0] : sources.find((s) => s.id === by);
  if (!src) throw new RuleError("REROLL_UNAVAILABLE", "Não há Mural dos Procurados nem Ogro porteiro disponível para rolar de novo.");
  return rerollWith(bank, c, spec, src, [], undefined);
}

/**
 * Aceita o resultado de um teste de assalto sem rerrolar (pendência "assault-reroll", opção "accept").
 * @param {object} bank @param {object} context @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], roll:object, losses:object|null}}
 */
export function acceptAssaultResult(bank, context, ctx) {
  const c = withDefaults(ctx);
  const spec = checkSpec(context);
  const out = applyOutcome(bank, c, context.roll, spec);
  out.events.shift(); // a rolagem já foi relatada
  return out;
}

/**
 * Gemas/objetos levados por ladrões (pendência "assault-items" ou assalto narrado): saem do cofre.
 * @param {object} bank @param {string[]} itemIds @param {{catalog?:object}} [ctx] @param {{reason?:string}} [opts]
 * @returns {{bank:object, events:object[], pending:object[], items:object[], value:number}}
 */
export function takeVaultItems(bank, itemIds = [], ctx, { reason = "Assalto" } = {}) {
  const next = clone(bank);
  const items = itemIds.map((id) => {
    const index = next.funds.items.findIndex((it) => it.id === id);
    if (index < 0) throw new RuleError("NOT_FOUND", `Item não encontrado no cofre: ${id}.`);
    return next.funds.items.splice(index, 1)[0];
  });
  const value = sum(items.map((it) => it.value));
  const events = items.length === 0 ? [] : [{
    type: "items-stolen",
    items,
    value,
    text: `${reason}: levados ${items.map((it) => `${it.name} (${it.value} po)`).join(", ")} — ${value} po.`
  }];
  return { bank: next, events, pending: [], items, value };
}

function vaultSheet(stats) {
  return {
    name: stats.name,
    ac: stats.ac,
    hp: stats.hp,
    maxHp: stats.maxHp,
    resistances: stats.resistances,
    vulnerabilities: stats.vulnerabilities,
    immunities: stats.immunities,
    criticalsBecomeNormal: stats.criticalsBecomeNormal,
    regen: stats.regen,
    trapDamage: stats.trapDamage,
    trapDamageType: stats.trapDamageType,
    notes: stats.notes
  };
}

/** Quanto do ouro (moedas) do cofre está exposto a ladrões, por parte. */
function exposedCoins(bank, c) {
  const prot = assaultProtection(bank, c);
  const contents = vaultContents(bank, c);
  const coins = contents.founder + contents.cityDeposits + contents.clients;
  return { prot, contents, coins, exposed: roundPo(coins * (1 - prot.total)) };
}

/**
 * Ficha da cena do assalto narrado (R-ASS-13..R-ASS-15, R-ASS-18, R-DEF-04; D-48, D-224): não se rola a
 * Segurança; cada defesa instalada é um obstáculo, nas 5 etapas, com CDs e a ficha do cofre. Inclui os
 * guardas da equipe no Interior e lembretes (Naga, Esqueletos, Gárgulas na fuga, proteção do cofre).
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{noSecurityRoll:boolean, steps:object[], vault:object, contents:object, protection:object,
 *   exposedCoins:number, reminders:string[], text:string}}
 */
export function narratedAssaultSheet(bank, ctx) {
  const c = withDefaults(ctx);
  const byStage = Object.fromEntries(defensesByStage(bank, c).map((s) => [s.id, s]));
  const stats = vaultStats(bank, c);
  const extra = extraordinaryOf(bank, c);
  const guards = activeStaff(bank, "guarda").map((s) => ({
    id: s.id, name: s.name, tier: s.tier, extraordinaryId: s.extraordinaryId, count: s.count ?? 1
  }));
  const steps = c.catalog.narratedSteps.map((step) => {
    const out = {
      id: step.id,
      order: step.order,
      name: step.name,
      text: step.text,
      minutesPerAttempt: step.minutesPerAttempt ?? null,
      defenses: byStage[step.id]?.defenses ?? [],
      notes: []
    };
    if (step.id === "interior") {
      out.guards = guards;
      for (const e of extra) {
        if (e.effects.onDiscovered) out.notes.push(`${e.name}: se descobertos, ocorre uma Corrida ao balcão média.`);
      }
    }
    if (step.id === "porta-do-cofre" && out.defenses.length === 0) out.notes.push("Nenhuma fechadura instalada.");
    if (step.usesVault) {
      out.vault = vaultSheet(stats);
      out.notes.push("O barulho alerta qualquer um nas proximidades.");
    }
    if (step.id === "fuga") {
      for (const e of extra) {
        if (e.effects.noPursuitOutside) out.notes.push(`${e.name}: não perseguem ladrões fora do prédio.`);
      }
      out.notes.push("Ouro recuperado (no mesmo dia ou em aventura posterior): use a recuperação.");
    }
    return out;
  });
  const { prot, contents, exposed } = exposedCoins(bank, c);
  const reminders = assaultReminders(bank, c).map((r) => r.text);
  if (prot.total > 0) reminders.push(`Fora do alcance dos ladrões: ${pct(prot.total)} do conteúdo do cofre.`);
  return {
    noSecurityRoll: true,
    steps,
    vault: vaultSheet(stats),
    contents,
    protection: prot,
    exposedCoins: exposed,
    reminders,
    text: "Assalto narrado: não se rola a Segurança. A quantia levada depende do que os invasores conseguirem carregar."
  };
}

/**
 * Assalto narrado: registra o que os invasores levaram (R-ASS-16, R-ASS-11; D-46, D-224). `amount` (po em
 * moedas, digitado pelo Mestre) é dividido exatamente entre fundador, cidade e clientes, na proporção do que
 * cada um tem no cofre; não pode passar do ouro exposto (EXCEEDS_EXPOSED). `items` = ids de gemas/objetos levados.
 * @param {object} bank @param {{amount?:number, items?:string[]}} args @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], losses:object}}
 */
export function applyNarratedTheft(bank, args = {}, ctx) {
  const c = withDefaults(ctx);
  const { amount = 0, items = [] } = args;
  checkAmount(amount);
  if (!Number.isInteger(amount)) throw new RuleError("INVALID_AMOUNT", "Informe um valor inteiro de po.");
  const { exposed } = exposedCoins(bank, c);
  if (amount > exposed) {
    throw new RuleError("EXCEEDS_EXPOSED", `Só ${exposed} po em moedas estão ao alcance dos ladrões; não dá para levar ${amount} po.`);
  }
  const parts = [
    { key: "founder", value: bank.funds.founder },
    { key: "city", value: bank.deposits.city },
    ...bank.clients.map((cl) => ({ key: cl.id, value: cl.amount ?? 0 }))
  ];
  const split = splitExact(amount, parts);
  const losses = {
    founder: split[0],
    city: split[1],
    clients: Object.fromEntries(bank.clients.map((cl, i) => [cl.id, split[i + 2]])),
    items: 0
  };
  const taken = takeVaultItems(bank, items, c, { reason: "Assalto narrado" });
  losses.items = taken.value;
  losses.total = amount + taken.value;
  const applied = applyLosses(taken.bank, losses, "Assalto narrado", c);
  const events = [{
    type: "narrated-theft",
    losses,
    text: `Assalto narrado: os invasores levam ${amount} po em moedas, divididos na mesma proporção — ` +
      `${lossLines(bank, losses)}.`
  }, ...taken.events, ...applied.events];
  return { bank: applied.bank, events, pending: applied.pending, losses };
}

/**
 * Ouro roubado recuperado, no mesmo dia ou em aventura posterior (R-ASS-17; D-48, D-225): primeiro repõe os
 * depositantes (recoverDeposits: cidade, depois clientes — D-163), até a dívida; o resto volta ao fundador
 * (receive: o que não couber vai para a ficha). `items` = gemas/objetos recuperados ({ name, value }).
 * @param {object} bank @param {{amount?:number, items?:{name:string, value:number}[]}} args
 * @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], toDepositors:number, toFounder:number}}
 */
export function recoverStolen(bank, args = {}, ctx) {
  const c = withDefaults(ctx);
  const { amount = 0, items = [] } = args;
  checkAmount(amount);
  let next = bank;
  const events = [];
  const pending = [];
  const toDepositors = Math.min(amount, depositDebt(bank).total);
  if (toDepositors > 0) {
    const r = recoverDeposits(next, toDepositors, c);
    next = r.bank;
    events.push(...r.events);
    pending.push(...r.pending);
  }
  const toFounder = amount - toDepositors;
  if (toFounder > 0) {
    const r = receive(next, toFounder, { reason: "Ouro roubado recuperado", type: "recuperacao" }, c);
    next = r.bank;
    events.push(...r.events);
  }
  for (const item of items) {
    const r = addItem(next, item, c);
    next = r.bank;
    events.push(...r.events);
  }
  events.unshift({
    type: "stolen-recovered",
    amount,
    toDepositors,
    toFounder,
    items: items.length,
    text: `Ouro roubado recuperado: ${amount} po — ${toDepositors} po repõem os depositantes e ${toFounder} po voltam ao fundador.`
  });
  return { bank: next === bank ? clone(bank) : next, events, pending, toDepositors, toFounder };
}

/**
 * Esqueletos vigias descobertos (R-EXT-43; D-226): devolve a pendência de complicação (Corrida ao balcão média)
 * para a F09 aplicar. NOT_ELIGIBLE se não há esqueletos (ou outro extraordinário com "se descoberto") ativos.
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function skeletonsDiscovered(bank, ctx) {
  const c = withDefaults(ctx);
  const who = extraordinaryOf(bank, c).find((e) => e.effects.onDiscovered);
  if (!who) throw new RuleError("NOT_ELIGIBLE", "Não há Esqueletos vigias na equipe.");
  const comp = who.effects.onDiscovered.complication;
  const severity = c.catalog.severities[comp.severity].name.toLowerCase();
  const name = c.catalog.complications[comp.id].name;
  const text = `${who.name} descobertos: ocorre uma ${name} ${severity}.`;
  return {
    bank: clone(bank),
    events: [{ type: "skeletons-discovered", staffId: who.staffId, text }],
    pending: [{
      id: `complication-${comp.id}-${bank.clock.rest}`,
      kind: "complication",
      prompt: `${text} Aplique a complicação.`,
      options: [{ id: "apply", label: `Aplicar ${name} ${severity}` }],
      context: { complication: { type: comp.id, severity: comp.severity }, cause: who.id, staffId: who.staffId }
    }]
  };
}
