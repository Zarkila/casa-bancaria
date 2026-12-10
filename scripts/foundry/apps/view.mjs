/**
 * Monta os dados que as janelas mostram (contexto dos templates), a partir do banco e do catálogo.
 * Puro: não usa globais do Foundry (os dados das fichas chegam em `env`). Todo número de ouro já vem
 * formatado em pt-BR ("4.000 po").
 *
 *   fmtPo(n) → "1.234 po" · fmtNum(n) · signed(n) → "+2" / "−1"
 *   bankListRow(bank, ctx) → linha da Lista de Bancos
 *   bankView(bank, ctx, env) → contexto completo da Janela do Banco (todas as abas)
 *     env = { founderGold, founderBonus?: {inv, ins} (ficha do fundador), restPlan?: plano do próximo descanso,
 *             isGM? (false = jogador dono — B3: sem aba Mestre nem segredos), gmOnline?, needGM? (texto do aviso) }
 *   restPlanView(bank, plan, ctx) → escolhas do próximo descanso por negócio/caso (Esfinge, guilda, doca, investigação)
 *   MANUAL_TARGET_NAMES / MANUAL_MODE_NAMES · manualBonusRows(bank) · adjustRows(bank, ctx)
 * v1.1 (U1): capacidade só de depósitos (`limited`), crédito do cofre incluso, investigador, taxa de renda com
 * parcelas, clientes com renda base/extra, Corretor de Clientes, defesas inutilizadas, aba Casos (visão do Mestre)
 * e a aba "Mestre" (B4 ajustes de depósitos, B5 bônus manuais) — tudo marcado como só do Mestre.
 */
import { isOpen, activeEffects } from "../../rules/clock.mjs";
import { vaultCapacity, vaultContents, freeSpace } from "../../rules/funds.mjs";
import { constructionLabel } from "../../rules/construction.mjs";
import {
  requiredStaff, vacancies, vacancyEffects, payrollLines, payroll, staffReminders, managerRecommendation,
  activeStaff, incomeRate, incomeRateInfo, hireQuote, investigatorInfo, extraAdvantages
} from "../../rules/staff.mjs";
import { vaultStats, enchantmentSlots, vaultCredit } from "../../rules/vault.mjs";
import { computeSecurity, defenseQuote } from "../../rules/security.mjs";
import {
  cityDepositStatus, depositDebt, nextPaymentRest, depositBlockers, depositIncome, depositCapitalAvailable
} from "../../rules/deposits.mjs";
import {
  maxClients, clientAcceptBlockers, clientIncomeDetails, clientPerks, clientReminders, PERKS
} from "../../rules/clients.mjs";
import { creditLetterStatus, overdraftStatus } from "../../rules/perks.mjs";
import { moduleQuote, installedModules, clientBrokerStatus, interrogationRoomStatus } from "../../rules/modules.mjs";
import { disabledDefenses } from "../../rules/complications.mjs";
import { casesView, caseOptions, openCases } from "../../rules/cases.mjs";
import { manualBonuses, depositAdjustments, MANUAL_TARGETS } from "../../rules/manual.mjs";
import { roundPo } from "../../rules/util.mjs";
import { checkLabel } from "../../rules/data/businesses.mjs";
import { availableBusinesses } from "../../rules/business.mjs";
import { assaultDc, assaultFaces } from "../../rules/assault.mjs";
import { restInProgress } from "../../rules/engine.mjs";

const NBSP = " ";

/** Número em pt-BR (1.234; Infinity = "sem limite"). @param {number} n @returns {string} */
export function fmtNum(n) {
  if (n === Infinity) return "sem limite";
  if (typeof n !== "number" || !Number.isFinite(n)) return "—";
  return n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

/** Ouro formatado ("1.234 po"). @param {number} n @returns {string} */
export function fmtPo(n) {
  if (n === Infinity) return "sem limite";
  return `${fmtNum(n)}${NBSP}po`;
}

/** Número com sinal ("+2", "−1", "+0"). @param {number} n @returns {string} */
export function signed(n) {
  const v = Number(n) || 0;
  return v < 0 ? `−${Math.abs(v)}` : `+${v}`;
}

const pct = (x) => `${fmtNum(x * 100)}%`;
const safe = (fn, fallback) => {
  try {
    return fn();
  } catch {
    return fallback;
  }
};

/** Nome do nível ("Casa de Câmbio" ou "em montagem"). */
function levelName(bank, cat) {
  if (bank.level > 0) return cat.levels[bank.level]?.name ?? String(bank.level);
  return `Em montagem (${cat.levels[1]?.name ?? "nível 1"})`;
}

/**
 * Linha da Lista de Bancos.
 * @param {object} bank @param {{catalog:object}} ctx
 * @returns {{id:string, name:string, founder:string, settlement:string, level:string, rest:number, alerts:number, open:boolean}}
 */
export function bankListRow(bank, ctx) {
  const cat = ctx.catalog;
  const vac = safe(() => vacancyEffects(bank, ctx).total, 0);
  const debt = safe(() => depositDebt(bank).total, 0);
  const pendingRest = restInProgress(bank) ? 1 : 0;
  const alerts = vac + (debt > 0 ? 1 : 0) + (bank.overdraft > 0 ? 1 : 0) + pendingRest;
  return {
    id: bank.id,
    name: bank.name,
    founder: bank.founderName || "—",
    settlement: bank.settlement,
    level: levelName(bank, cat),
    rest: bank.clock.rest,
    alerts,
    open: isOpen(bank)
  };
}

function staffName(s, cat) {
  if (s.extraordinaryId) return s.name || cat.extraordinary[s.extraordinaryId]?.name || s.extraordinaryId;
  return s.name || cat.roles[s.role]?.name || s.role;
}

function nextEvents(bank, ctx) {
  const cat = ctx.catalog;
  const rest = bank.clock.rest;
  const out = [];
  const pay = nextPaymentRest(bank, ctx);
  if (pay !== null) {
    out.push({ rest: pay, inRests: pay - rest, text: "Renda dos depósitos e d6 de assalto aleatório (fim do ciclo de 7)" });
  } else {
    const found = bank.construction.find((w) => w.kind === "level" && bank.level === 0);
    if (found) out.push({ rest: found.readyAtRest, inRests: found.readyAtRest - rest, text: `Abertura do banco (${cat.levels[1].name})` });
  }
  for (const w of bank.construction) {
    if (w.kind === "level" && bank.level === 0) continue;
    out.push({ rest: w.readyAtRest, inRests: w.readyAtRest - rest, text: `Obra pronta: ${constructionLabel(w)}` });
  }
  for (const b of bank.businesses) {
    out.push({ rest: rest + 1, inRests: 1, text: `Teste do negócio ${b.name} (${b.progress}/${b.required})` });
  }
  return out.sort((a, b) => a.rest - b.rest).map((e) => ({
    ...e,
    when: e.inRests <= 0 ? "agora" : e.inRests === 1 ? "no próximo descanso" : `em ${e.inRests} descansos (nº ${e.rest})`
  }));
}

function alertsOf(bank, ctx) {
  const out = [];
  const add = (level, text) => out.push({ level, text, cls: `cb-alert-${level}` });
  const run = restInProgress(bank);
  if (run) add("danger", `Descanso longo nº ${run.rest} em andamento: ${run.open.length} decisão(ões) aguardando o Mestre. Use "Continuar descanso".`);
  const vac = vacancyEffects(bank, ctx);
  for (const v of vac.list) {
    add("danger", `Vaga aberta: ${v.count} × ${ctx.catalog.roles[v.role].name} — ${v.text}.`);
  }
  if (vac.managerVacant && vac.founderCovers) add("info", "O fundador está presente e cobre a vaga de gerente nos testes.");
  const debt = depositDebt(bank);
  if (debt.total > 0) add("danger", `Dívida com os depositantes: ${fmtPo(debt.total)} (bloqueia a renda e o capital dos depósitos).`);
  if (bank.overdraft > 0) add("warn", `Saque além do saldo a quitar: ${fmtPo(bank.overdraft)} (quitado pelos próximos lucros e rendas).`);
  if (isOpen(bank)) {
    const blockers = depositBlockers(bank, ctx);
    for (const b of blockers.income) if (b.code === "PANIC") add("warn", b.text);
    for (const b of blockers.capital) if (b.code === "AFTER_DEBT") add("info", b.text);
  }
  const rec = managerRecommendation(bank, ctx);
  if (!rec.ok && rec.text) add("info", rec.text);
  for (const r of staffReminders(bank, ctx)) add("info", r.text);
  for (const r of clientReminders(bank, ctx)) add("info", r.text);
  const stats = vaultStats(bank, ctx);
  if (stats.hp < stats.maxHp) add("warn", `Cofre danificado: ${stats.hp}/${stats.maxHp} PV.`);
  const contents = vaultContents(bank, ctx);
  const cap = vaultCapacity(bank, ctx);
  if (cap !== Infinity && contents.limited > cap) {
    add("danger", `Depósitos da cidade e clientes acima da capacidade do cofre (${fmtPo(contents.limited)} de ${fmtPo(cap)}).`);
  }
  const credit = safe(() => vaultCredit(bank, ctx), null);
  if (credit) add("info", `${credit.text} Use "Trocar cofre" na aba Cofre (ou aceite o carvalho do nível).`);
  for (const id of safe(() => disabledDefenses(bank), [])) {
    const repairing = bank.construction.some((w) => w.kind === "defense" && w.targetId === id && w.data?.repair);
    add("warn", `Defesa inutilizada (Sabotagem): ${ctx.catalog.defenses[id]?.name ?? id} — não soma Segurança ${repairing ? "até o reparo terminar" : "até ser reparada (aba Cofre)"}.`);
  }
  const open = safe(() => openCases(bank), []);
  if (open.length) add("warn", `${open.length} caso(s) de suspeitos aberto(s) — veja a aba Casos.`);
  for (const b of bank.businesses) {
    const f = b.flags ?? {};
    if (f.skipTestsUntilRest != null && f.skipTestsUntilRest >= bank.clock.rest) {
      add("warn", `${b.name}: sem testes até o descanso ${f.skipTestsUntilRest} (Revolta).`);
    }
  }
  return out;
}

const MODE_TEXT = { advantage: "vantagem", disadvantage: "desvantagem" };

function securityView(bank, ctx) {
  const sec = computeSecurity(bank, ctx);
  const modeNames = manualBonuses(bank, { target: "security", active: true }).filter((b) => b.mode).map((b) => `${b.name} (${MODE_TEXT[b.mode]})`);
  return {
    total: signed(sec.total),
    uncapped: signed(sec.uncapped),
    capped: sec.capped,
    cap: sec.cap,
    parts: sec.parts.map((p) => ({ label: p.label, value: signed(p.value), negative: p.value < 0, manual: p.manual === true })),
    manual: sec.manual === true,
    mode: sec.mode ? MODE_TEXT[sec.mode] : null,
    modeNames
  };
}

function summaryView(bank, ctx, env) {
  const cat = ctx.catalog;
  const contents = vaultContents(bank, ctx);
  const cap = vaultCapacity(bank, ctx);
  const city = cityDepositStatus(bank, ctx);
  const debt = depositDebt(bank);
  const letter = creditLetterStatus(bank, ctx);
  const overdraft = overdraftStatus(bank, ctx);
  const nextLevel = bank.level >= 1 && bank.level < 3 ? cat.levels[bank.level + 1] : null;
  const upgrading = bank.construction.some((w) => w.kind === "level");
  const used = Math.min(100, cap === Infinity ? 0 : Math.round((contents.limited / Math.max(1, cap)) * 100));
  const rateInfo = incomeRateInfo(bank, ctx);
  const active = manualBonuses(bank, { active: true });
  const run = restInProgress(bank);
  return {
    levelNumber: bank.level,
    levelName: levelName(bank, cat),
    open: isOpen(bank),
    rest: bank.clock.rest,
    openedAtRest: bank.clock.openedAtRest,
    openedText: bank.clock.openedAtRest === null ? "ainda não abriu" : `abriu no descanso nº ${bank.clock.openedAtRest}`,
    founderPresent: bank.founderPresent === true,
    founderBalance: fmtPo(bank.funds.founder),
    founderSheetGold: env.founderGold === null ? "—" : fmtPo(env.founderGold),
    cityDeposits: fmtPo(bank.deposits.city),
    cityTarget: fmtPo(city.target),
    cityWaiting: city.waiting > 0 ? fmtPo(city.waiting) : null,
    cityLent: city.lent > 0 ? fmtPo(city.lent) : null,
    clientsDeposits: fmtPo(contents.clients),
    items: fmtPo(contents.items),
    debt: debt.total > 0 ? fmtPo(debt.total) : null,
    debtValue: debt.total,
    overdraft: bank.overdraft > 0 ? fmtPo(bank.overdraft) : null,
    overdraftValue: bank.overdraft,
    capacity: {
      used: fmtPo(contents.limited),
      max: fmtPo(cap),
      free: fmtPo(freeSpace(bank, ctx)),
      unlimited: cap === Infinity,
      percent: used,
      full: cap !== Infinity && contents.limited >= cap,
      over: cap !== Infinity && contents.limited > cap,
      outside: fmtPo(contents.founder + contents.items)
    },
    vaultCredit: safe(() => vaultCredit(bank, ctx), null),
    income: {
      rate: pct(incomeRate(bank, ctx)),
      city: fmtPo(depositIncome(bank, ctx)),
      next: nextPaymentRest(bank, ctx),
      parts: rateInfo.parts.map((p) => ({ label: p.label, value: pct(p.value) })),
      capped: rateInfo.uncapped > rateInfo.rate,
      uncapped: pct(rateInfo.uncapped),
      max: pct(rateInfo.max),
      points: rateInfo.bonusPoints
    },
    manual: {
      count: active.length,
      any: active.length > 0,
      names: active.map((b) => b.name).join(", "),
      badge: active.length === 1 ? "⚑ 1 bônus manual ativo" : `⚑ ${active.length} bônus manuais ativos`
    },
    openCases: safe(() => openCases(bank).length, 0),
    nextEvents: nextEvents(bank, ctx),
    alerts: alertsOf(bank, ctx),
    security: securityView(bank, ctx),
    assault: {
      dc: safe(() => assaultDc(bank, ctx).dc, "—"),
      faces: safe(() => assaultFaces(bank, ctx).join(" ou "), "—")
    },
    nextLevel: nextLevel && !upgrading ? { name: nextLevel.name, cost: fmtPo(nextLevel.cost), rests: nextLevel.buildRests } : null,
    upgrading,
    creditLetter: bank.level >= letter.minLevel ? {
      available: letter.available,
      maxNow: letter.maxNow,
      reason: letter.available ? "" : perkReason(letter)
    } : null,
    overdraftPerk: bank.level >= overdraft.minLevel ? {
      available: overdraft.available,
      maxNow: overdraft.maxNow,
      reason: overdraft.available ? "" : perkReason(overdraft)
    } : null,
    restRun: run ? { rest: run.rest, open: run.open.length } : null,
    effects: activeEffects(bank).map((e) => ({
      text: `${e.data?.name ?? e.kind}${e.untilRest === null ? "" : ` (até o descanso ${e.untilRest})`}`
    }))
  };
}

function perkReason(status) {
  switch (status.reason) {
    case "NOT_OPEN": return "O banco ainda não abriu.";
    case "PERK_COOLDOWN": return `Recarga: disponível no descanso nº ${status.nextAtRest}.`;
    case "INSUFFICIENT_FUNDS": return "Sem saldo do fundador no cofre.";
    case "OVERDRAFT_OUTSTANDING": return `Quite antes o saque anterior (${fmtPo(status.debt)}).`;
    case "LEVEL_TOO_LOW": return `Exige o nível ${status.minLevel}.`;
    default: return "";
  }
}

function staffView(bank, ctx) {
  const cat = ctx.catalog;
  const req = requiredStaff(bank, ctx);
  const open = vacancies(bank, ctx);
  const lines = new Map(payrollLines(bank, ctx).map((l) => [l.staffId, l.amount]));
  const roles = cat.roleOrder.map((role) => {
    const active = activeStaff(bank, role).reduce((n, s) => n + (s.count ?? 1), 0);
    return {
      id: role,
      name: cat.roles[role].name,
      description: cat.roles[role].description,
      required: req[role],
      active,
      open: open[role],
      ok: open[role] === 0
    };
  });
  const promotions = new Map(
    bank.construction.filter((w) => w.kind === "hire" && w.data?.replacesId).map((w) => [w.data.replacesId, w])
  );
  const members = bank.staff.map((s) => {
    const extra = s.extraordinaryId ? cat.extraordinary[s.extraordinaryId] : null;
    const promo = promotions.get(s.id);
    const searching = s.status !== "ativo";
    return {
      id: s.id,
      name: staffName(s, cat),
      role: cat.roles[s.role]?.name ?? s.role,
      roleId: s.role,
      category: extra ? `Extraordinário: ${extra.name}${extra.custom ? " (personalizado)" : ""}` : cat.tiers[s.tier]?.name ?? s.tier,
      extraordinary: !!extra,
      canRename: !s.extraordinaryId,
      count: (s.count ?? 1) > 1 ? s.count : null,
      perUnit: extra?.perUnit === true,
      salary: searching ? "—" : fmtPo(lines.get(s.id) ?? 0),
      status: searching ? `Procurando (chega no descanso nº ${s.readyAtRest})` : "Ativo",
      active: !searching,
      suspect: s.suspect === true,
      canPromote: !extra && !searching && s.tier !== "mestre" && !promo,
      promotion: promo ? `Promoção a ${cat.tiers[promo.data.member?.tier]?.name ?? "?"} chega no descanso nº ${promo.readyAtRest}` : null,
      discoverable: !!extra?.effects?.onDiscovered && !searching,
      advantage: extra?.advantageText ?? cat.roles[s.role]?.benefitText?.[s.tier] ?? ""
    };
  });
  const hires = bank.construction.filter((w) => w.kind === "hire").map((w) => ({
    id: w.id,
    label: constructionLabel(w),
    readyAtRest: w.readyAtRest,
    remaining: Math.max(0, w.readyAtRest - bank.clock.rest)
  }));
  const inv = investigatorInfo(bank, ctx);
  const tierName = (id) => (id === "extraordinario" ? "extraordinário" : cat.tiers[id]?.name ?? id);
  const investigator = {
    present: inv.present,
    bonus: inv.bonus === null ? "—" : signed(inv.bonus),
    category: inv.category ? tierName(inv.category) : "—",
    founderOnly: inv.casesOnlyByFounder,
    discard: inv.discardInnocentOnOpen,
    softFail: inv.failByFiveAsFail,
    members: inv.members.map((m) => ({ name: m.name || cat.roles.investigador?.name, category: tierName(m.category), bonus: signed(m.bonus), suspect: m.suspect }))
  };
  const ri = incomeRateInfo(bank, ctx);
  const rate = {
    total: pct(ri.rate),
    parts: ri.parts.map((p) => ({ label: p.label, value: pct(p.value) })),
    capped: ri.uncapped > ri.rate,
    uncapped: pct(ri.uncapped),
    max: pct(ri.max),
    points: ri.bonusPoints
  };
  return { roles, members, hires, payroll: fmtPo(payroll(bank, ctx)), empty: members.length === 0, investigator, rate };
}

function vaultView(bank, ctx) {
  const cat = ctx.catalog;
  const stats = vaultStats(bank, ctx);
  const dmg = (ids) => ids.map((t) => cat.damageTypes[t]?.name ?? t).join(", ") || "—";
  const slots = enchantmentSlots(bank, ctx);
  const changing = bank.construction.some((w) => w.kind === "vault");
  const installedIds = new Set(stats.enchantments.map((e) => e.id));
  const buildingIds = new Set(bank.construction.filter((w) => w.kind === "enchantment").map((w) => w.targetId));
  const enchantments = Object.values(cat.enchantments).map((e) => ({
    id: e.id,
    name: e.name,
    cost: fmtPo(e.cost),
    rests: e.buildRests,
    text: e.text,
    installed: installedIds.has(e.id),
    building: buildingIds.has(e.id),
    canBuy: !installedIds.has(e.id) && !buildingIds.has(e.id) && slots.free > 0 && !changing,
    reason: changing ? "Há um cofre novo em obra: os encantamentos do cofre atual se perdem."
      : slots.free <= 0 ? "Sem vagas de encantamento neste cofre." : ""
  }));
  const contents = vaultContents(bank, ctx);
  const off = new Set(safe(() => disabledDefenses(bank), []));
  const repairFraction = cat.complications?.sabotagem?.severities?.grave?.effects?.disableDefense?.repairCostFraction ?? 0.5;
  const cap = vaultCapacity(bank, ctx);
  const credit = safe(() => vaultCredit(bank, ctx), null);
  const categories = Object.values(cat.defenseCategories).map((category) => ({
    id: category.id,
    name: category.name,
    single: category.maxInstalled === 1,
    defenses: Object.values(cat.defenses).filter((d) => d.category === category.id).map((d) => {
      const installed = bank.defenses.includes(d.id);
      const works = bank.construction.filter((w) => w.kind === "defense" && w.targetId === d.id);
      const repairing = works.some((w) => w.data?.repair);
      const building = works.some((w) => !w.data?.repair);
      const disabled = installed && off.has(d.id);
      const quote = installed || building ? null : defenseQuote(bank, d.id, ctx);
      return {
        id: d.id,
        name: d.name,
        level: d.level,
        cost: fmtPo(d.cost),
        rests: d.buildRests,
        security: signed(d.security),
        note: d.note ?? "",
        installed,
        building,
        disabled,
        repairing,
        canRepair: disabled && !repairing,
        repairCost: fmtPo(roundPo(d.cost * repairFraction)),
        canBuy: quote?.ok === true,
        reason: quote && !quote.ok ? quote.reason : "",
        replaces: quote?.replaces ? cat.defenses[quote.replaces]?.name : null
      };
    })
  }));
  const freeEnchantmentClients = clientReminders(bank, ctx).filter((r) => r.kind === "choose-enchantment").map((r) => r.entryId);
  return {
    name: stats.name,
    materialName: stats.materialName,
    sizeName: stats.sizeName,
    ac: stats.ac,
    hp: stats.hp,
    maxHp: stats.maxHp,
    damaged: stats.hp < stats.maxHp,
    hpPercent: Math.round((stats.hp / Math.max(1, stats.maxHp)) * 100),
    resistances: dmg(stats.resistances),
    vulnerabilities: dmg(stats.vulnerabilities),
    immunities: dmg(stats.immunities),
    notes: stats.notes,
    securityFromVault: signed(stats.securityFromMaterial + stats.enchantmentSecurity),
    capacity: fmtPo(stats.capacity),
    installedEnchantments: stats.enchantments.map((e) => ({
      ...e, sourceText: e.source === "arquimago" ? "grátis (cliente arquimago)" : "obra"
    })),
    slots: { ...slots },
    changing,
    enchantments,
    contents: {
      founder: fmtPo(contents.founder),
      city: fmtPo(contents.cityDeposits),
      clients: fmtPo(contents.clients),
      items: fmtPo(contents.items),
      total: fmtPo(contents.total),
      limited: fmtPo(contents.limited),
      outside: fmtPo(contents.founder + contents.items),
      over: cap !== Infinity && contents.limited > cap,
      percent: cap === Infinity ? 0 : Math.min(100, Math.round((contents.limited / Math.max(1, cap)) * 100))
    },
    credit,
    clientParts: bank.clients.map((cl) => ({ name: cl.name, amount: fmtPo(cl.amount ?? 0), item: cl.item?.name ?? null })),
    items: bank.funds.items.map((it) => ({ id: it.id, name: it.name, value: fmtPo(it.value) })),
    categories,
    freeEnchantment: freeEnchantmentClients.length > 0 ? freeEnchantmentClients[0] : null,
    damageTypes: Object.values(cat.damageTypes).map((d) => ({ id: d.id, name: d.name }))
  };
}

function businessView(bank, ctx) {
  const cat = ctx.catalog;
  const all = availableBusinesses(bank, ctx);
  const levels = [...new Set(all.map((b) => b.level))].sort();
  const catalog = levels.map((level) => ({
    level,
    name: cat.levels[level]?.name ?? `Nível ${level}`,
    items: all.filter((b) => b.level === level).map((b) => ({
      id: b.id,
      name: b.name,
      custom: b.custom === true,
      risk: cat.risks[b.risk]?.name ?? b.risk,
      riskId: b.risk,
      capital: fmtPo(b.capital),
      dc: b.dc,
      progress: b.progress,
      profit: fmtPo(b.profit),
      skill: checkLabel(b.skill, b.ability),
      offered: b.offered,
      dishonest: b.dishonest,
      needsApproval: b.needsApproval,
      running: b.running,
      canStart: b.canStart && b.offered,
      blockers: [...b.blockers.map((x) => x.text), ...(b.offered ? [] : ["Marque como “em oferta” para poder iniciar."])].join(" ")
    }))
  }));
  const running = bank.businesses.map((b) => {
    const f = b.flags ?? {};
    const effects = [];
    if (f.firstTestDisadvantage) effects.push("Desvantagem no primeiro teste (Diabrete)");
    if (f.nextTestDisadvantage) effects.push("Desvantagem no próximo teste (Corrida ao balcão)");
    if (f.skipTestsUntilRest != null && f.skipTestsUntilRest >= bank.clock.rest) effects.push(`Sem testes até o descanso ${f.skipTestsUntilRest} (Revolta)`);
    if (b.noProfit) effects.push("Sem lucro (Calote grave)");
    const src = b.capitalSources ?? {};
    const fromClients = Object.values(src.clients ?? {}).reduce((a, v) => a + v, 0);
    return {
      id: b.id,
      name: b.name,
      risk: cat.risks[b.risk]?.name ?? b.risk,
      dc: b.dc,
      skill: checkLabel(b.skill, b.ability),
      progress: b.progress,
      required: b.required,
      percent: Math.round((b.progress / Math.max(1, b.required)) * 100),
      capital: fmtPo(b.capital),
      capitalFrom: `fundador ${fmtPo(src.founder ?? 0)} · cidade ${fmtPo(src.city ?? 0)} · clientes ${fmtPo(fromClients)}`,
      profit: fmtPo(b.profit),
      losses: fmtPo(b.losses?.accrued ?? 0),
      lossesPaid: fmtPo(b.losses?.paid ?? 0),
      hasLosses: (b.losses?.accrued ?? 0) > 0,
      startedAtRest: b.startedAtRest,
      lastTested: b.lastTestedAtRest ?? "—",
      effects
    };
  });
  const cap = safe(() => depositCapitalAvailable(bank, ctx), { total: 0, blocked: [] });
  return {
    catalog,
    running,
    hasRunning: running.length > 0,
    max: cat.levels[Math.max(1, bank.level)]?.maxBusinesses ?? 1,
    payroll: fmtPo(payroll(bank, ctx)),
    depositCapital: fmtPo(cap.total ?? 0),
    open: isOpen(bank)
  };
}

function clientView(bank, ctx) {
  const cat = ctx.catalog;
  const top = Math.max(1, bank.level);
  const details = new Map(clientIncomeDetails(bank, ctx).map((d) => [d.entryId, d]));
  const perks = clientPerks(bank, ctx);
  const dockBusinessPerks = bank.businesses.flatMap((business) => clientPerks(bank, ctx, { businessId: business.id })
    .filter((p) => p.perk === PERKS.DOCK_FAVOR).map((p) => ({ ...p, businessName: business.name })));
  const reminders = clientReminders(bank, ctx);
  const levels = [...new Set(Object.values(cat.clients).map((c) => c.level))].filter((l) => l <= top).sort();
  const catalog = levels.map((level) => ({
    level,
    name: cat.levels[level]?.name ?? `Nível ${level}`,
    items: Object.values(cat.clients).filter((c) => c.level === level).map((c) => {
      const blockers = clientAcceptBlockers(bank, c.id, ctx);
      const accepted = bank.clients.some((e) => e.clientId === c.id);
      return {
        id: c.id,
        name: c.name,
        custom: c.custom === true,
        deposit: c.depositText ?? fmtPo(c.deposit),
        income: fmtPo(c.income),
        text: c.text,
        accepted,
        canPresent: blockers.length === 0,
        blockers: blockers.map((b) => b.text).join(" ")
      };
    })
  }));
  const current = bank.clients.map((cl) => {
    const def = cat.clients[cl.clientId] ?? {};
    const effects = cl.effects ?? def.effects ?? {};
    return {
      id: cl.id,
      name: cl.name,
      text: def.text ?? "",
      amount: fmtPo(cl.amount ?? 0),
      deposit: cl.item ? `Item: ${cl.item.name}` : fmtPo(cl.deposit),
      income: fmtPo(details.get(cl.id)?.income ?? 0),
      incomeBase: fmtPo(details.get(cl.id)?.base ?? 0),
      incomeExtra: fmtPo(details.get(cl.id)?.extra ?? 0),
      incomePoints: details.get(cl.id)?.points ?? 0,
      hasExtra: (details.get(cl.id)?.extra ?? 0) > 0,
      tableIncome: fmtPo(cl.income),
      acceptedAtRest: cl.acceptedAtRest,
      returnAtRest: cl.returnAtRest ?? null,
      hasReturnDate: !!effects.returnByDate,
      ownerCanWithdraw: !!effects.ownerCanWithdraw,
      perks: perks.filter((p) => p.entryId === cl.id).map((p) => {
        const dock = p.perk === PERKS.DOCK_FAVOR ? dockBusinessPerks.filter((d) => d.entryId === cl.id) : null;
        const queuedBusinesses = dock?.filter((d) => d.queued).map((d) => d.businessName).join(", ");
        return {
          perk: p.perk,
          text: p.text,
          available: dock ? dock.some((d) => d.available && !d.queued) : p.available && !p.queued,
          queuedText: queuedBusinesses ? `Favor preparado para ${queuedBusinesses}.` : p.queued ? "Favor preparado." : ""
        };
      }),
      reminders: reminders.filter((r) => r.entryId === cl.id).map((r) => r.text)
    };
  });
  const broker = safe(() => clientBrokerStatus(bank, ctx), null);
  const brokerView = broker?.installed ? {
    available: broker.available,
    reason: broker.blockers.map((b) => b.text).join(" "),
    levels: broker.levels.map((l) => ({ level: l.level, name: cat.levels[l.level]?.name ?? `Nível ${l.level}`, candidates: l.candidates, die: l.die }))
  } : null;
  return { catalog, current, max: maxClients(bank, ctx), count: bank.clients.length, hasCurrent: current.length > 0, broker: brokerView };
}

function moduleView(bank, ctx) {
  const cat = ctx.catalog;
  const installed = installedModules(bank, ctx).map((m) => ({
    ...m,
    recharge: m.passive ? "Passivo (sempre ativo)" : m.unlimited ? "Sem limite de usos"
      : m.available ? "Disponível" : m.nextAvailableAtRest === null ? "Disponível após a abertura" : `Recarga: disponível no descanso nº ${m.nextAvailableAtRest}`
  }));
  const building = new Set(bank.construction.filter((w) => w.kind === "module").map((w) => w.targetId));
  const catalog = Object.values(cat.modules).map((m) => {
    const q = moduleQuote(bank, m.id, ctx);
    const isInstalled = bank.modules.includes(m.id);
    return {
      id: m.id,
      name: m.name,
      against: m.againstText,
      level: m.level,
      cost: fmtPo(m.cost),
      rests: m.buildRests,
      item: m.item,
      text: m.text,
      recharge: m.passive ? "passivo" : m.rechargeRests === null ? "sem limite" : `1× a cada ${m.rechargeRests} descansos`,
      installed: isInstalled,
      building: building.has(m.id),
      canBuy: q.ok === true || q.code === "ITEM_REQUIRED",
      reason: q.ok || q.code === "ITEM_REQUIRED" ? "" : q.reason
    };
  });
  return { installed, catalog, hasInstalled: installed.length > 0 };
}

function worksView(bank, ctx) {
  return bank.construction.map((w) => ({
    id: w.id,
    kind: w.kind,
    label: constructionLabel(w),
    readyAtRest: w.readyAtRest,
    remaining: Math.max(0, w.readyAtRest - bank.clock.rest),
    cost: fmtPo(w.cost ?? 0),
    canCancel: !(w.kind === "level" && bank.level === 0),
    isFoundation: w.kind === "level" && bank.level === 0
  })).sort((a, b) => a.readyAtRest - b.readyAtRest);
}

const LEDGER_NAMES = {
  "fundacao": "Fundação", "pagamento": "Pagamento", "receita": "Receita", "overflow": "Cofre cheio",
  "deposito-fundador": "Depósito do fundador", "saque-fundador": "Saque do fundador",
  "ajuste-manual": "Ajuste manual (Mestre)", "recuperacao": "Recuperação (caso)", "reparo": "Reparo de defesa",
  "despesa-caso": "Despesa de caso", "assalto": "Assalto"
};

function historyView(bank) {
  const rows = [...bank.ledger].reverse().map((e, i) => ({
    index: bank.ledger.length - i,
    rest: e.rest,
    type: e.type,
    typeName: LEDGER_NAMES[e.type] ?? String(e.type ?? "").replace(/-/g, " "),
    amount: typeof e.amount === "number" ? (e.amount > 0 ? `+${fmtPo(e.amount)}` : e.amount < 0 ? `−${fmtPo(-e.amount)}` : fmtPo(0)) : "",
    positive: e.amount > 0,
    negative: e.amount < 0,
    source: e.source === "external" ? "fichas" : e.source === "vault" ? "cofre" : e.source ?? "",
    text: e.text ?? ""
  }));
  const types = [...new Set(rows.map((r) => r.type))].sort().map((t) => ({
    id: t, name: LEDGER_NAMES[t] ?? String(t).replace(/-/g, " ")
  }));
  return { rows, types, empty: rows.length === 0 };
}

/* ------------------------------------------------------------------------------------------- Casos (G05) */

const OUTCOME_NAMES = {
  caught: "Culpado preso", "no-culprit": "Encerrado sem culpado", fled: "O culpado fugiu", dropped: "Encerrado pelo Mestre"
};
const REASON_NAMES = {
  "discard-investigator": "descartado pelo investigador", "discard-doppelganger": "descartado pelo Doppelgänger",
  investigation: "inocentado pela investigação", caught: "preso", fled: "fugiu", offended: "ofendido, foi embora",
  resigned: "pediu demissão", accused: "acusado, deixou o banco", gone: "não está mais no banco"
};

function caseRow(bank, k, ctx, env) {
  const cat = ctx.catalog;
  const roleName = (r) => cat.roles[r]?.name ?? r;
  const nameOf = (id) => k.suspects.find((x) => x.staffId === id)?.name ?? id;
  const open = k.status === "open";
  const opts = open ? safe(() => caseOptions(bank, k.id, ctx), null) : null;
  const secret = k.secret ?? null;
  let secretText = null;
  if (secret) {
    secretText = secret.hasCulprit
      ? (secret.culpritName ? `Culpado: ${secret.culpritName}` : "Há culpado (ainda não escolhido — confirme a abertura do caso)")
      : secret.ineligible ? "Sem culpado (nenhum suspeito podia ser culpado)" : "Sem culpado (acidente ou engano)";
    secretText += ` · d6 secreto: ${secret.culpritRoll ?? "—"}`;
  }
  const remaining = k.suspects.filter((x) => x.status === "suspect").map((x) => ({
    staffId: x.staffId, name: x.name, role: roleName(x.role), watched: x.watched,
    culprit: k.revealedCulpritId === x.staffId || secret?.culpritStaffId === x.staffId,
    revealed: k.revealedCulpritId === x.staffId
  }));
  const gone = k.suspects.filter((x) => x.status !== "suspect").map((x) => ({
    name: x.name, role: roleName(x.role), status: x.status === "cleared" ? "descartado" : "saiu",
    reason: REASON_NAMES[x.reason] ?? x.reason ?? ""
  }));
  const fb = env.founderBonus ?? {};
  const oracle = (opts?.oracle ?? []).filter((o) => o.available);
  const dopp = (opts?.doppelganger ?? []).filter((d) => d.available);
  const comp = k.complication ?? {};
  return {
    id: k.id,
    name: k.name,
    open,
    ready: k.ready,
    status: open ? (k.ready ? "Aberto" : "Aberto — falta confirmar a abertura") : OUTCOME_NAMES[k.outcome] ?? k.outcome,
    origin: [cat.complications[comp.type]?.name, cat.severities[comp.severity]?.name?.toLowerCase()].filter(Boolean).join(" "),
    openedAtRest: k.openedAtRest,
    closedAtRest: k.closedAtRest,
    dc: k.dc,
    loss: k.lossPending ? "a informar" : fmtPo(k.loss ?? 0),
    lossPending: open && k.lossPending,
    successes: k.successes,
    remaining,
    gone,
    hasGone: gone.length > 0,
    nextEcho: open && k.nextEchoAtRest !== null ? `descanso nº ${k.nextEchoAtRest}` : null,
    echoes: k.echoes.map((e) => `nº ${e.rest}: ${e.name}`),
    clue: k.nextAdvantage ? "Uma pista: vantagem no próximo teste deste caso." : null,
    clues: (k.clues ?? []).filter((c) => c.text).map((c) => c.text),
    oracle: k.oracle ? `Oráculo: ${nameOf(k.oracle.staffId)} ${k.oracle.answer ? "É" : "NÃO é"} o culpado.` : null,
    tests: (k.tests ?? []).map((t) => `nº ${t.rest} — ${t.by === "founder" ? "fundador" : "investigador"}: ${t.total} contra CD ${t.dc} (${t.success ? "sucesso" : `falha por ${-t.margin}`})`),
    recovery: k.recovery ? `Recuperado: ${fmtPo(k.recovery.amount ?? 0)} (metade da perda de ${fmtPo(k.recovery.loss ?? 0)}).` : null,
    secretText,
    canInvestigate: !!opts?.founderCanInvestigate,
    investigateReason: k.revealedCulpritId ? "A investigação já revelou o culpado." : !open ? "" : !k.ready ? "Confirme antes a abertura do caso." : opts?.founderCanInvestigate ? "" : "O fundador já investigou neste descanso longo (um teste por descanso).",
    investigator: opts && !k.revealedCulpritId ? (opts.investigator.present
      ? `Investigador (${opts.investigator.category === "extraordinario" ? "extraordinário" : cat.tiers[opts.investigator.category]?.name ?? "—"}, ${signed(opts.investigator.bonus ?? 0)}) testa sozinho no fim de cada descanso${opts.investigator.testedThisRest ? " — já testou neste" : ""}.`
      : "Sem investigador que possa investigar este caso: só o fundador.") : null,
    founderBonus: `Investigação ${fb.inv === undefined ? "—" : signed(fb.inv)} · Intuição ${fb.ins === undefined ? "—" : signed(fb.ins)}`,
    canAccuse: !!opts?.canAccuse && remaining.length > 0,
    oracleAvailable: oracle.length > 0,
    oracleNames: (opts?.oracle ?? []).map((o) => o.name).join(", "),
    hasOracle: (opts?.oracle ?? []).length > 0,
    doppelAvailable: dopp.length > 0,
    hasDoppel: (opts?.doppelganger ?? []).length > 0,
    canWatch: !!opts && opts.ready && opts.sentinels.length > 0,
    canCatch: open ? !!k.revealedCulpritId && k.ready : k.outcome === "fled",
    canDrop: open
  };
}

/**
 * Aba Casos (visão do MESTRE — mostra o segredo): casos abertos e encerrados, suspeitos restantes, descartados,
 * próximo eco e o que dá para fazer agora (caseOptions).
 * @param {object} bank @param {object} ctx @param {{founderBonus?:{inv?:number, ins?:number}}} env
 */
export function casesTabView(bank, ctx, env = {}) {
  // Jogador dono (B3): visão sem segredos (caseView sem forGM).
  const list = safe(() => casesView(bank, { forGM: env.isGM !== false }, ctx), []);
  const rows = list.map((k) => caseRow(bank, k, ctx, env));
  const room = safe(() => interrogationRoomStatus(bank, ctx), { installed: false, available: false });
  return {
    open: rows.filter((r) => r.open),
    closed: rows.filter((r) => !r.open).reverse(),
    hasOpen: rows.some((r) => r.open),
    hasClosed: rows.some((r) => !r.open),
    room: room.installed ? (room.available ? "Sala de Interrogatórios disponível (vantagem em um teste)." : `Sala de Interrogatórios em recarga${room.nextAvailableAtRest ? ` (disponível no descanso nº ${room.nextAvailableAtRest})` : ""}.`) : null
  };
}

/* --------------------------------------------------------------------------- Ferramentas do Mestre (B4/B5) */

/** Nomes dos alvos dos bônus manuais (B5). */
export const MANUAL_TARGET_NAMES = Object.freeze({
  security: "Segurança do banco", business: "Testes de negócio (gerente ou fundador)", investigation: "Testes de investigação"
});
/** Nomes dos modos dos bônus manuais (B5). */
export const MANUAL_MODE_NAMES = Object.freeze({ "": "Nenhuma", advantage: "Vantagem", disadvantage: "Desvantagem" });

/** Linhas da lista de bônus manuais. @param {object} bank @returns {object[]} */
export function manualBonusRows(bank) {
  return manualBonuses(bank).map((b) => ({
    id: b.id, name: b.name, targetId: b.target, target: MANUAL_TARGET_NAMES[b.target] ?? b.target,
    value: b.value === 0 ? "—" : signed(b.value), mode: b.mode ? MANUAL_MODE_NAMES[b.mode] : "—", active: b.active
  }));
}

/**
 * Linhas dos ajustes manuais de depósito (B4): cidade, ouro do fundador, cada cliente, cada gema/objeto.
 * @param {object} bank @returns {{kind:string, id:string, key:string, name:string, value:string, note:string}[]}
 */
export function adjustRows(bank) {
  const rows = [
    { kind: "city", id: "", key: "city", name: "Depósitos da cidade", value: fmtPo(bank.deposits.city), note: "ocupa a capacidade do cofre" },
    { kind: "founder", id: "", key: "founder", name: "Ouro do fundador no cofre", value: fmtPo(bank.funds.founder), note: "fora do limite" }
  ];
  for (const cl of bank.clients) {
    rows.push({ kind: "client", id: cl.id, key: `client-${cl.id}`, name: `Cliente: ${cl.name}`, value: fmtPo(cl.amount ?? 0), note: "ocupa a capacidade do cofre" });
  }
  for (const it of bank.funds.items) {
    rows.push({ kind: "item", id: it.id, key: `item-${it.id}`, name: `Gema/objeto: ${it.name}`, value: fmtPo(it.value), note: "fora do limite" });
  }
  return rows;
}

function masterView(bank, ctx) {
  const history = depositAdjustments(bank).reverse().map((a) => ({
    at: a.at, by: a.by, name: a.name,
    amount: a.amount > 0 ? `+${fmtPo(a.amount)}` : `−${fmtPo(-a.amount)}`, positive: a.amount > 0,
    change: `${fmtPo(a.before)} → ${fmtPo(a.after)}`, note: a.note ?? "", rest: a.rest
  }));
  const bonuses = manualBonusRows(bank);
  return {
    bonuses,
    depositIncomeCap: pct(incomeRateInfo(bank, ctx).max),
    hasBonuses: bonuses.length > 0,
    activeCount: bonuses.filter((b) => b.active).length,
    targets: MANUAL_TARGETS.map((t) => ({ id: t, name: MANUAL_TARGET_NAMES[t] })),
    adjust: adjustRows(bank),
    history,
    hasHistory: history.length > 0
  };
}

/* --------------------------------------------------------------------- escolhas do próximo descanso (D-396) */

/**
 * Escolhas do Mestre para o próximo descanso (Esfinge, guilda, doca por negócio; investigação do fundador; Sala de
 * Interrogatórios no teste do investigador), com o que está disponível agora.
 * @param {object} bank @param {object|null} plan plano gravado (setting restPlans) @param {object} ctx
 * @returns {{businesses:object[], founderInvestigation:object|null, investigatorRoomCaseId:string|null,
 *   cases:object[], room:boolean}}
 */
export function restPlanView(bank, plan, ctx) {
  const p = plan ?? {};
  const sphinx = safe(() => extraAdvantages(bank, ctx).filter((a) => a.role === "gerente"), []);
  const guild = safe(() => clientPerks(bank, ctx).filter((x) => x.perk === "guild-advantage"), []);
  const businesses = bank.businesses.map((b) => {
    const o = p.businessOpts?.[b.id] ?? {};
    const dock = safe(() => clientPerks(bank, ctx, { businessId: b.id }).find((x) => x.perk === "dock-favor"), null);
    const dockValue = o.useDockFavor === true ? "yes" : o.useDockFavor === false ? "no" : "auto";
    return {
      id: b.id, name: b.name,
      sphinx: sphinx.length ? { name: sphinx[0].name, available: sphinx.some((a) => a.available), checked: o.useSphinxAdvantage === true } : null,
      guild: guild.length ? { name: guild[0].name, available: guild.some((g) => g.available), checked: o.useGuildAdvantage === true } : null,
      dock: dock ? { name: dock.name, available: dock.available, value: dockValue, auto: dockValue === "auto", yes: dockValue === "yes", no: dockValue === "no" } : null,
      both: o.useSphinxAdvantage === true && o.useGuildAdvantage === true
    };
  }).filter((b) => b.sphinx || b.guild || b.dock);
  const open = safe(() => openCases(bank).filter((k) => !k.revealedCulpritId), []);
  const fi = p.founderInvestigation ?? null;
  const validFi = fi && open.some((k) => k.id === fi.caseId) ? fi : null;
  const room = safe(() => interrogationRoomStatus(bank, ctx), { installed: false });
  return {
    businesses,
    hasBusinesses: businesses.length > 0,
    founderInvestigation: validFi ? {
      caseId: validFi.caseId, caseName: open.find((k) => k.id === validFi.caseId)?.name,
      skill: validFi.skill === "ins" ? "Intuição" : "Investigação", room: validFi.useInterrogationRoom === true
    } : null,
    investigatorRoomCaseId: open.some((k) => k.id === p.investigatorInterrogationCaseId) ? p.investigatorInterrogationCaseId : null,
    cases: open.map((k) => ({ id: k.id, name: k.name })),
    room: room.installed === true
  };
}

/**
 * Contexto completo da Janela do Banco.
 * @param {object} bank @param {{catalog:object}} ctx
 * @param {{founderGold:number|null, actors?:object[]}} env
 * @returns {object}
 */
export function bankView(bank, ctx, env = { founderGold: null }) {
  const gm = env.isGM !== false;
  return {
    // B3: o jogador dono recebe isGM=false — sem a aba Mestre, sem plano do descanso e sem segredos dos casos.
    player: { isGM: gm, gmOnline: env.gmOnline !== false, needGM: env.needGM ?? "" },
    cases: casesTabView(bank, ctx, env),
    master: gm ? masterView(bank, ctx) : null,
    restPlan: restPlanView(bank, gm ? (env.restPlan ?? null) : null, ctx),
    bank: { id: bank.id, name: bank.name, founder: bank.founderName || "—", settlement: bank.settlement },
    summary: summaryView(bank, ctx, env),
    staff: staffView(bank, ctx),
    vault: vaultView(bank, ctx),
    business: businessView(bank, ctx),
    clients: clientView(bank, ctx),
    modules: moduleView(bank, ctx),
    works: worksView(bank, ctx),
    history: historyView(bank)
  };
}

/** Preço de contratação para a prévia (sem lançar). @returns {{text:string, cost:number}|null} */
export function hirePreview(spec, ctx) {
  return safe(() => hireQuote(spec, ctx), null);
}
