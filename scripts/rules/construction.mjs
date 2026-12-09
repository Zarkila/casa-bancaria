/**
 * Fila de obras e ampliações de nível.
 * Fonte: PDF p.1 ("Níveis e equipe": cada nível exige o anterior; o custo inclui terreno, obras, licenças
 * e a contratação de uma equipe comum; durante uma ampliação o banco continua operando), p.3 ("Cofres": cada
 * nível inclui um cofre de carvalho); D-19, D-30, D-321.
 *
 * Obra: { id, kind, targetId, readyAtRest, cost, data }.
 *   kind ∈ CONSTRUCTION_KINDS: "level" | "vault" | "enchantment" | "defense" | "module" | "hire".
 *   Todas as obras correm em paralelo (D-19). Fica pronta no descanso `readyAtRest` (advanceRest em
 *   clock.mjs as tira da fila e as devolve em `completed`; quem chama aplica cada uma).
 *   data.name (opcional) é usado nos textos.
 *
 * API
 *   startConstruction(bank, { kind, targetId, rests, cost=0, data={} }, ctx, payOpts=null)
 *       → { bank, events, pending, item }. rests inteiro ≥ 1. Se payOpts vier, paga `cost` com
 *       pay() de funds.mjs (ex.: { source: "vault" } ou { source: "external", contributors }).
 *   constructionsOf(bank, kind?) → obras na fila (todas, ou só de um tipo)
 *   cancelConstruction(bank, id) → { bank, events, pending, item } — sem reembolso (D-123)
 *   startLevelUpgrade(bank, ctx, payOpts={source:"vault"}) → { bank, events, pending, item }
 *       próximo nível: exige o anterior concluído (PREVIOUS_LEVEL_INCOMPLETE), uma ampliação por vez
 *       (UPGRADE_IN_PROGRESS), máximo 3 (MAX_LEVEL); paga o custo; bank.level só muda ao concluir.
 *   completeLevel(bank, item, ctx) → { bank, events, pending }
 *       aplica o nível; no nível 1 grava clock.openedAtRest (abertura, D-20); contrata a equipe
 *       COMUM que faltar para o novo nível (D-30); aplica o cofre de carvalho incluso no nível
 *       (applyLevelVault de vault.mjs: amplia o carvalho menor ou dá o crédito — R-COF-29, D-321);
 *       emite "level-completed" com `level` — os depósitos da cidade (F06) reagem a esse evento.
 *   countStaff(bank, role) → vagas ocupadas na função (entradas fora de STAFF_VACANT_STATUSES,
 *       somando `count`, padrão 1; inclui quem ainda está chegando).
 *
 * Códigos de erro: INVALID_CONSTRUCTION, NOT_FOUND, PREVIOUS_LEVEL_INCOMPLETE, UPGRADE_IN_PROGRESS,
 *   MAX_LEVEL, LEVEL_MISMATCH (+ os de pay()).
 */
import { RuleError, clone } from "./util.mjs";
import { withDefaults, uniqueId } from "./state.mjs";
import { pay } from "./funds.mjs";
import { applyLevelVault } from "./vault.mjs";

export const CONSTRUCTION_KINDS = Object.freeze(["level", "vault", "enchantment", "defense", "module", "hire"]);

const KIND_NAMES = Object.freeze({
  level: "Nível",
  vault: "Cofre",
  enchantment: "Encantamento",
  defense: "Defesa",
  module: "Módulo",
  hire: "Contratação"
});

/** Status de funcionário que NÃO ocupam vaga (para contar equipe exigida). */
export const STAFF_VACANT_STATUSES = Object.freeze(["vaga", "saiu"]);

/** Texto curto de uma obra ("Nível (Casa de Câmbio)"). @param {object} item @returns {string} */
export function constructionLabel(item) {
  return `${KIND_NAMES[item.kind] ?? item.kind} (${item.data?.name ?? item.targetId})`;
}

/**
 * Coloca uma obra na fila (em paralelo às demais). Paga o custo se payOpts vier.
 * @param {object} bank
 * @param {{kind:string, targetId:string|number, rests:number, cost?:number, data?:object}} spec
 * @param {{catalog?:object}} [ctx]
 * @param {object|null} [payOpts] opções de pay() (funds.mjs); null = não paga aqui
 * @returns {{bank:object, events:object[], pending:object[], item:object}}
 */
export function startConstruction(bank, spec, ctx, payOpts = null) {
  const { kind, targetId, rests, cost = 0, data = {} } = spec ?? {};
  if (!CONSTRUCTION_KINDS.includes(kind)) {
    throw new RuleError("INVALID_CONSTRUCTION", `Tipo de obra inválido: ${kind}.`);
  }
  if (!Number.isInteger(rests) || rests < 1) {
    throw new RuleError("INVALID_CONSTRUCTION", `Prazo de obra inválido: ${rests}. Use um inteiro de descansos ≥ 1.`);
  }
  let events = [];
  let next = bank;
  if (payOpts) {
    const paid = pay(bank, cost, { type: `obra-${kind}`, reason: `Obra: ${data.name ?? targetId}`, ...payOpts }, ctx);
    next = paid.bank;
    events = paid.events;
  } else {
    next = clone(bank);
  }
  const id = uniqueId(next.construction.map((c) => c.id), `${kind}-${targetId}`);
  const item = { id, kind, targetId, readyAtRest: next.clock.rest + rests, cost, data: clone(data) };
  next.construction.push(item);
  events.push({
    type: "construction-started",
    item,
    text: `Obra iniciada: ${constructionLabel(item)}, pronta em ${rests} descanso(s) longo(s).`
  });
  return { bank: next, events, pending: [], item };
}

/**
 * Obras na fila, opcionalmente filtradas por tipo.
 * @param {object} bank @param {string} [kind] @returns {object[]}
 */
export function constructionsOf(bank, kind) {
  return bank.construction.filter((c) => kind === undefined || c.kind === kind);
}

/**
 * Cancela uma obra (sem reembolso — D-123).
 * @param {object} bank @param {string} id @returns {{bank:object, events:object[], pending:object[], item:object}}
 */
export function cancelConstruction(bank, id) {
  const index = bank.construction.findIndex((c) => c.id === id);
  if (index < 0) throw new RuleError("NOT_FOUND", `Obra não encontrada: ${id}.`);
  if (bank.construction[index].kind === "level" && bank.level === 0) {
    throw new RuleError("CANNOT_CANCEL_FOUNDATION", "A montagem da Casa de Câmbio (fundação) não pode ser cancelada.");
  }
  const next = clone(bank);
  const [item] = next.construction.splice(index, 1);
  return {
    bank: next,
    events: [{ type: "construction-cancelled", item, text: `Obra cancelada: ${constructionLabel(item)}.` }],
    pending: [],
    item
  };
}

/**
 * Inicia a ampliação para o próximo nível (R-NIV-04, R-NIV-06).
 * @param {object} bank @param {{catalog?:object}} [ctx] @param {object} [payOpts] opções de pay()
 * @returns {{bank:object, events:object[], pending:object[], item:object}}
 */
export function startLevelUpgrade(bank, ctx, payOpts = { source: "vault" }) {
  const c = withDefaults(ctx);
  if (bank.level < 1) {
    throw new RuleError("PREVIOUS_LEVEL_INCOMPLETE", "Cada nível exige o anterior: a Casa de Câmbio ainda está em montagem.");
  }
  if (constructionsOf(bank, "level").length > 0) {
    throw new RuleError("UPGRADE_IN_PROGRESS", "Já há uma ampliação de nível em andamento.");
  }
  const target = bank.level + 1;
  const maxLevel = c.catalog.bankRules.maxLevel;
  if (target > maxLevel) {
    throw new RuleError("MAX_LEVEL", `O banco já está no nível máximo (${maxLevel}).`);
  }
  const level = c.catalog.levels[target];
  return startConstruction(
    bank,
    { kind: "level", targetId: target, rests: level.buildRests, cost: level.cost, data: { name: level.name } },
    c,
    { type: "ampliacao", reason: `Ampliação: ${level.name}`, ...payOpts }
  );
}

/**
 * Vagas ocupadas numa função (soma `count`, padrão 1; ignora STAFF_VACANT_STATUSES).
 * @param {object} bank @param {string} role @returns {number}
 */
export function countStaff(bank, role) {
  return bank.staff
    .filter((s) => s.role === role && !STAFF_VACANT_STATUSES.includes(s.status))
    .reduce((sum, s) => sum + (s.count ?? 1), 0);
}

/**
 * Conclui uma obra de nível: aplica o nível, abre o banco (nível 1), contrata a equipe comum que falta e
 * aplica o cofre de carvalho incluso no nível (R-COF-29, R-NIV-15).
 * @param {object} bank @param {object} item obra de kind "level" (já fora da fila ou não)
 * @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function completeLevel(bank, item, ctx) {
  const c = withDefaults(ctx);
  if (item?.kind !== "level") {
    throw new RuleError("INVALID_CONSTRUCTION", "completeLevel só aceita obras de nível.");
  }
  if (item.targetId !== bank.level + 1) {
    throw new RuleError(
      "LEVEL_MISMATCH",
      `A obra é do nível ${item.targetId}, mas o banco está no nível ${bank.level}.`
    );
  }
  const level = c.catalog.levels[item.targetId];
  const next = clone(bank);
  next.construction = next.construction.filter((x) => x.id !== item.id);
  next.level = item.targetId;
  const events = [];
  if (next.level === 1 && next.clock.openedAtRest === null) {
    next.clock.openedAtRest = item.readyAtRest ?? next.clock.rest;
  }
  events.push({
    type: "level-completed",
    level: next.level,
    name: level.name,
    text: next.level === 1
      ? `${level.name} pronta: o banco abre as portas (descanso ${next.clock.rest}).`
      : `Ampliação concluída: o banco agora é ${level.name} (nível ${next.level}).`
  });
  for (const role of c.catalog.roleOrder) {
    const missing = (level.requiredStaff[role] ?? 0) - countStaff(next, role);
    const roleName = c.catalog.roles[role].name;
    for (let i = 0; i < missing; i++) {
      const id = uniqueId(next.staff.map((s) => s.id), role);
      const member = {
        id,
        role,
        tier: "comum",
        extraordinaryId: null,
        name: `${roleName} comum`,
        status: "ativo",
        readyAtRest: null,
        suspect: false,
        count: 1
      };
      next.staff.push(member);
      events.push({ type: "staff-hired", staff: member, text: `${roleName} comum contratado com o nível.` });
    }
  }
  const vault = applyLevelVault(next, next.level, c);
  return { bank: vault.bank, events: [...events, ...vault.events], pending: vault.pending };
}
