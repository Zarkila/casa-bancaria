/**
 * Segurança do banco e defesas (fechaduras, alarmes, proteções arcanas, guardiões).
 * Fonte: PDF p.2 (guardas: "O bônus de Segurança dos guardas conta para o limite de +10"; vaga de guarda
 * −1; extraordinários Naga, Esqueletos, Ogro, Gárgulas), p.3 (material e encantamentos do cofre; "Defesas":
 * "Cada defesa é instalada separadamente e soma seu valor à Segurança do banco, até o máximo de +10.
 * Apenas uma fechadura pode ser usada por vez."), p.4 (coluna Montagem; guardiões não ocupam vagas e têm
 * o sustento incluído; etapas do assalto narrado); v1.1 (`A Casa Bancaria2.pdf` p.3 "Regras dos extraordinários",
 * p.4 "Segurança"): entre guardas extraordinários só o maior bônus; D-23, D-47, D-138, D-150..D-155.
 *
 * Estado usado: bank.defenses = ids das defesas instaladas (ctx.catalog.defenses); obras de kind
 * "defense" em bank.construction (targetId = id da defesa).
 *
 * Bônus temporário de Segurança (D-152): efeito de clock.mjs
 *   { kind: "security-bonus", untilRest, data: { value, name, source? } }
 *   (use addSecurityBonus). Para um bônus de uma única rolagem (ex.: aviso do Mendigo, +3 contra UM
 *   assalto), passe `extraBonus` a computeSecurity em vez de criar efeito.
 *
 * API — consultas
 *   computeSecurity(bank, ctx, { extraBonus, extraLabel }={}) → { total, uncapped, cap, capped, parts, mode,
 *       manual }
 *       parts: [{ source, label, value, manual? }] — source ∈ "material" | "encantamentos" | "defesa" | "guardas" |
 *       "extraordinario" | "vagas" | "efeito" | "manual" (bônus manuais ligados do Mestre, B5, `manual: true`) |
 *       "extra". total = min(uncapped, cap) — o limite +10 vale também com os bônus manuais (D-390); sem piso
 *       (D-153). mode = vantagem/desvantagem manual para o teste de assalto (combineMode); manual = há bônus
 *       manual de Segurança ligado; manualNames = nomes desses bônus (para o texto do assalto — R-B5-04).
 *   installedDefenses(bank, ctx) → dados de exibição de cada defesa instalada (ver defenseView)
 *   defensesByStage(bank, ctx) → etapas do assalto narrado com defesas: Aproximação, Interior, Porta do cofre
 *       (sem as defesas inutilizadas pela Sabotagem grave — elas não funcionam até o reparo, D-362)
 *   defenseQuote(bank, defenseId, ctx) → { ok, code, reason, defense, replaces } (pode comprar agora?)
 *
 * API — operações ({ bank, events, pending, ... })
 *   buyDefense(bank, defenseId, ctx, payOpts={source:"vault"}) → { ..., item }   obra "defense"
 *   completeDefense(bank, item, ctx) → { ..., replaced }   instala; fechadura nova substitui a antiga (D-151)
 *   removeDefense(bank, defenseId, ctx) → { ..., defense }  defesa destruída/desmontada, sem reembolso (sai também
 *       da lista de inutilizadas)
 *   addSecurityBonus(bank, { value, name, untilRest, source, id }) → { ..., effect }
 *
 * Códigos de erro: UNKNOWN_DEFENSE, LEVEL_TOO_LOW, DEFENSE_ALREADY_INSTALLED, DEFENSE_IN_PROGRESS,
 *   CATEGORY_IN_PROGRESS, INVALID_CONSTRUCTION, NOT_FOUND, INVALID_AMOUNT (+ os de pay()).
 */
import { RuleError, clone } from "./util.mjs";
import { withDefaults } from "./state.mjs";
import { startConstruction, constructionsOf } from "./construction.mjs";
import { addEffect, activeEffects } from "./clock.mjs";
import { vaultStats } from "./vault.mjs";
import { roleBenefit, vacancyEffects } from "./staff.mjs";
import { manualBonusEffects } from "./manual.mjs";
import { combineMode } from "./rolls.mjs";

/** Tipo do efeito temporário de bônus de Segurança (D-152). */
export const SECURITY_EFFECT_KIND = "security-bonus";

const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);

function defenseOf(catalog, id) {
  const def = catalog.defenses[id];
  if (!def) throw new RuleError("UNKNOWN_DEFENSE", `Defesa desconhecida: ${id}.`);
  return def;
}

/** Máximo de defesas instaladas da categoria (null = sem limite). */
function maxOfCategory(catalog, category) {
  return catalog.defenseCategories[category]?.maxInstalled ?? null;
}

/**
 * Dados de exibição de uma defesa do catálogo.
 * @returns {{id:string, name:string, category:string, categoryName:string, level:number, cost:number,
 *   buildRests:number, security:number, note:string, lockDc:number|null, perceptionDc:number|null,
 *   passivePerception:number|null, damage:string|null, saveAbility:string|null, saveDc:number|null,
 *   count:number|null, notStaffSlot:boolean, upkeepIncluded:boolean, narratedStep:string|null}}
 */
function defenseView(catalog, def) {
  const category = catalog.defenseCategories[def.category];
  const guardian = def.notStaffSlot === true;
  return {
    id: def.id,
    name: def.name,
    category: def.category,
    categoryName: category?.name ?? def.category,
    level: def.level,
    cost: def.cost,
    buildRests: def.buildRests,
    security: def.security,
    note: def.note ?? "",
    lockDc: def.lockDc ?? null,
    perceptionDc: def.perceptionDc ?? null,
    passivePerception: def.passivePerception ?? null,
    damage: def.damage ?? null,
    saveAbility: def.saveAbility ?? null,
    saveDc: def.saveDc ?? null,
    count: def.count ?? null,
    notStaffSlot: guardian,
    upkeepIncluded: guardian,
    narratedStep: category?.narratedStep ?? null
  };
}

/**
 * Defesas instaladas, com dados de exibição (nota, CD de arrombar, CD de Percepção, dano...).
 * Obras em andamento não contam.
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {object[]}
 */
export function installedDefenses(bank, ctx) {
  const { catalog } = withDefaults(ctx);
  return bank.defenses.map((id) => defenseView(catalog, defenseOf(catalog, id)));
}

/**
 * Segurança do banco (R-DEF-01, R-DEF-02, R-DEF-21, R-DEF-22; D-47): material + encantamentos do cofre +
 * defesas instaladas (os guardiões da tabela somam com os guardas da equipe) + UM bônus por função da equipe
 * (guardas: o maior entre a categoria mais baixa dos normais e os guardas extraordinários — R-EXT-74, D-138;
 * outras funções: extraordinário com Segurança, ex.: Naga +1) + penalidade das vagas de guarda + bônus
 * temporários ativos + bônus manuais ligados do Mestre (B5) + extraBonus. O limite +10 vale para a soma de tudo,
 * inclusive os bônus manuais (D-390); não há piso (D-153).
 * Defesas inutilizadas pela Sabotagem grave (`bank.disabledDefenses`, G04 — R-COM-40) não somam até o reparo.
 * Partes: "guardas" (função guarda, mostrada mesmo com +0) e "extraordinario" (outras funções).
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @param {{extraBonus?:number, extraLabel?:string}} [opts] bônus de uma rolagem só (ex.: Mendigo +3)
 * @returns {{total:number, uncapped:number, cap:number, capped:boolean,
 *   parts:{source:string, label:string, value:number, manual?:boolean}[],
 *   mode:"advantage"|"disadvantage"|null, manual:boolean, manualNames:string[]}}
 */
export function computeSecurity(bank, ctx, opts = {}) {
  const c = withDefaults(ctx);
  const { extraBonus = 0, extraLabel = "Bônus extra" } = opts;
  if (typeof extraBonus !== "number" || !Number.isFinite(extraBonus)) {
    throw new RuleError("INVALID_AMOUNT", `Bônus de Segurança inválido: ${extraBonus}.`);
  }
  const parts = [];
  const stats = vaultStats(bank, c);
  parts.push({ source: "material", label: `Material do cofre (${stats.materialName})`, value: stats.securityFromMaterial });
  if (stats.enchantmentSecurity !== 0) {
    parts.push({ source: "encantamentos", label: "Encantamentos do cofre", value: stats.enchantmentSecurity });
  }
  for (const d of installedDefenses(bank, c)) {
    if (bank.disabledDefenses.includes(d.id)) continue; // G04: inutilizada pela Sabotagem grave até o reparo
    parts.push({ source: "defesa", label: `${d.categoryName}: ${d.name}`, value: d.security });
  }
  // R-EXT-74, R-FUN-11, D-138: um bônus de Segurança só por função — o maior entre a categoria mais baixa dos
  // guardas normais e os guardas extraordinários (Esqueletos não somam por unidade). Funções diferentes somam
  // (R-EXT-75): a Naga (tesoureira) soma o seu +1 à parte.
  for (const role of c.catalog.roleOrder) {
    const rb = roleBenefit(bank, role, c);
    if (!rb.staffed || rb.securityFrom === null) continue;
    if (role === "guarda") {
      const label = rb.securityFrom.kind === "extraordinario"
        ? `Guardas (maior bônus: ${rb.securityFrom.name})`
        : `Guardas (categoria mais baixa: ${rb.securityFrom.name})`;
      parts.push({ source: "guardas", label, value: rb.securityBonus });
    } else if (rb.securityFrom.kind === "extraordinario") {
      parts.push({ source: "extraordinario", label: rb.securityFrom.name, value: rb.securityBonus });
    }
  }
  const penalty = vacancyEffects(bank, c).securityPenalty;
  if (penalty !== 0) {
    parts.push({ source: "vagas", label: "Vagas de guarda abertas", value: penalty });
  }
  for (const e of activeEffects(bank, SECURITY_EFFECT_KIND)) {
    const value = Number(e.data.value) || 0;
    parts.push({ source: "efeito", label: e.data.name ?? "Bônus temporário", value });
  }
  const manual = manualBonusEffects(bank, "security");
  for (const p of manual.parts) parts.push({ source: "manual", label: p.label, value: p.value, manual: true });
  if (extraBonus !== 0) parts.push({ source: "extra", label: extraLabel, value: extraBonus });
  const cap = c.catalog.security.cap;
  const uncapped = parts.reduce((sum, p) => sum + p.value, 0);
  const total = Math.min(uncapped, cap);
  return {
    total, uncapped, cap, capped: uncapped > cap, parts,
    mode: combineMode(manual.advantage, manual.disadvantage), manual: manual.names.length > 0,
    modeSources: { advantage: manual.advantage, disadvantage: manual.disadvantage },
    manualNames: manual.names
  };
}

/**
 * Defesas instaladas agrupadas nas etapas do assalto narrado que usam defesas (p.4):
 * Aproximação (alarmes), Interior (guardiões e proteções arcanas), Porta do cofre (fechadura + CD).
 * Para uso da ficha do assalto narrado (F11).
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{id:string, order:number, name:string, text:string, minutesPerAttempt:number|null,
 *   defenses:object[]}[]}
 */
export function defensesByStage(bank, ctx) {
  const c = withDefaults(ctx);
  const installed = installedDefenses(bank, c).filter((d) => !bank.disabledDefenses.includes(d.id));
  return c.catalog.narratedSteps
    .filter((step) => step.defenseCategories.length > 0)
    .map((step) => ({
      id: step.id,
      order: step.order,
      name: step.name,
      text: step.text,
      minutesPerAttempt: step.minutesPerAttempt ?? null,
      defenses: step.defenseCategories.flatMap((cat) => installed.filter((d) => d.category === cat))
    }));
}

/**
 * Confere se uma defesa pode ser comprada agora (R-DEF-03, R-DEF-17; D-150, D-151).
 * @param {object} bank @param {string} defenseId @param {{catalog?:object}} [ctx]
 * @returns {{ok:boolean, code:string|null, reason:string|null, defense:object, replaces:string|null}}
 */
export function defenseQuote(bank, defenseId, ctx) {
  const { catalog } = withDefaults(ctx);
  const def = defenseOf(catalog, defenseId);
  const defense = defenseView(catalog, def);
  const fail = (code, reason) => ({ ok: false, code, reason, defense, replaces: null });
  // D-156: durante a montagem da fundação (nível 0) vale como nível 1 — obras em paralelo (D-19).
  if (Math.max(bank.level, 1) < def.level) {
    const current = `atual: ${bank.level < 1 ? "1 em montagem" : bank.level}`;
    return fail("LEVEL_TOO_LOW", `${def.name} exige o banco no nível ${def.level} (${current}).`);
  }
  if (bank.defenses.includes(def.id)) {
    return fail("DEFENSE_ALREADY_INSTALLED", `${def.name} já está instalada; cada defesa é instalada uma vez.`);
  }
  // O reparo de uma defesa inutilizada (G04) não é uma defesa nova: não ocupa a vaga de fechadura em obra (D-363).
  const building = constructionsOf(bank, "defense").filter((w) => w.data?.repair !== true);
  if (building.some((w) => w.targetId === def.id)) {
    return fail("DEFENSE_IN_PROGRESS", `${def.name} já está em obra.`);
  }
  const max = maxOfCategory(catalog, def.category);
  let replaces = null;
  if (max !== null) {
    const sameCategory = (id) => catalog.defenses[id].category === def.category;
    if (building.filter((w) => sameCategory(w.targetId)).length >= max) {
      const name = catalog.defenseCategories[def.category].name;
      return fail("CATEGORY_IN_PROGRESS", `Já há ${name.toLowerCase()} em obra; só ${max} pode ser usada por vez.`);
    }
    const current = bank.defenses.filter(sameCategory);
    if (current.length >= max) replaces = current[0];
  }
  return { ok: true, code: null, reason: null, defense, replaces };
}

/**
 * Compra uma defesa: obra com o custo e os descansos da tabela (R-DEF-17, R-DEF-18).
 * Fechadura com outra já instalada: a nova substitui a antiga ao concluir (D-151).
 * @param {object} bank @param {string} defenseId @param {{catalog?:object}} [ctx]
 * @param {object|null} [payOpts] opções de pay() (funds.mjs); null = não paga aqui
 * @returns {{bank:object, events:object[], pending:object[], item:object}}
 */
export function buyDefense(bank, defenseId, ctx, payOpts = { source: "vault" }) {
  const c = withDefaults(ctx);
  const quote = defenseQuote(bank, defenseId, c);
  if (!quote.ok) throw new RuleError(quote.code, quote.reason);
  const def = quote.defense;
  const pay = payOpts ? { type: "defesa", reason: `Defesa: ${def.name}`, ...payOpts } : null;
  const started = startConstruction(
    bank,
    { kind: "defense", targetId: def.id, rests: def.buildRests, cost: def.cost, data: { name: def.name, category: def.category } },
    c,
    pay
  );
  if (quote.replaces) {
    const old = defenseOf(c.catalog, quote.replaces);
    started.events.push({
      type: "defense-replacement-planned",
      defenseId: def.id,
      replaces: old.id,
      text: `Ao concluir, ${def.name} substitui ${old.name} (apenas uma fechadura por vez).`
    });
  }
  return started;
}

/**
 * Conclui a obra de uma defesa: instala-a. Se a categoria tem limite (fechadura: uma por vez), a mais
 * antiga da categoria é retirada, sem reembolso (D-151).
 * @param {object} bank @param {object} item obra de kind "defense" @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], replaced:string|null}}
 */
export function completeDefense(bank, item, ctx) {
  const { catalog } = withDefaults(ctx);
  if (item?.kind !== "defense") {
    throw new RuleError("INVALID_CONSTRUCTION", "completeDefense só aceita obras de defesa.");
  }
  const def = defenseOf(catalog, item.targetId);
  const next = clone(bank);
  next.construction = next.construction.filter((x) => x.id !== item.id);
  if (next.defenses.includes(def.id)) {
    throw new RuleError("DEFENSE_ALREADY_INSTALLED", `${def.name} já está instalada.`);
  }
  const events = [];
  let replaced = null;
  const max = maxOfCategory(catalog, def.category);
  if (max !== null) {
    const same = next.defenses.filter((id) => catalog.defenses[id].category === def.category);
    if (same.length >= max) {
      replaced = same[0];
      next.defenses = next.defenses.filter((id) => id !== replaced);
      next.disabledDefenses = next.disabledDefenses.filter((id) => id !== replaced);
      const oldName = catalog.defenses[replaced].name;
      events.push({
        type: "defense-removed",
        defenseId: replaced,
        text: `${oldName} foi retirada: ${def.name} toma o lugar (apenas uma fechadura por vez).`
      });
    }
  }
  next.defenses.push(def.id);
  events.push({
    type: "defense-installed",
    defenseId: def.id,
    text: `Defesa instalada: ${def.name} (Segurança ${signed(def.security)}).`
  });
  return { bank: next, events, pending: [], replaced };
}

/**
 * Retira uma defesa instalada (destruída, desmontada ou perdida), sem reembolso (D-123).
 * @param {object} bank @param {string} defenseId @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], defense:object}}
 */
export function removeDefense(bank, defenseId, ctx) {
  const { catalog } = withDefaults(ctx);
  if (!bank.defenses.includes(defenseId)) {
    throw new RuleError("NOT_FOUND", `Defesa não instalada: ${defenseId}.`);
  }
  const defense = defenseView(catalog, defenseOf(catalog, defenseId));
  const next = clone(bank);
  next.defenses = next.defenses.filter((id) => id !== defenseId);
  next.disabledDefenses = next.disabledDefenses.filter((id) => id !== defenseId);
  return {
    bank: next,
    events: [{ type: "defense-removed", defenseId, text: `Defesa retirada: ${defense.name}.` }],
    pending: [],
    defense
  };
}

/**
 * Registra um bônus temporário de Segurança (efeito "security-bonus", D-152). Conta no limite +10.
 * untilRest inclusivo (D-121); null/ausente = até ser removido (removeEffect de clock.mjs).
 * @param {object} bank
 * @param {{value:number, name?:string, untilRest?:number|null, source?:string, id?:string}} spec
 * @returns {{bank:object, events:object[], pending:object[], effect:object}}
 */
export function addSecurityBonus(bank, spec) {
  const { value, name = "Bônus temporário", untilRest = null, source = null, id } = spec ?? {};
  if (typeof value !== "number" || !Number.isFinite(value) || value === 0) {
    throw new RuleError("INVALID_AMOUNT", `Bônus de Segurança inválido: ${value}.`);
  }
  const next = addEffect(bank, { id, kind: SECURITY_EFFECT_KIND, untilRest, data: { value, name, source } });
  const effect = next.effects[next.effects.length - 1];
  const until = untilRest === null ? "" : ` até o descanso ${untilRest}`;
  return {
    bank: next,
    events: [{ type: "security-bonus-added", effect, text: `${name}: Segurança ${signed(value)}${until}.` }],
    pending: [],
    effect
  };
}
