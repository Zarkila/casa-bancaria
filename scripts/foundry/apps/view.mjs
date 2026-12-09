/**
 * Monta os dados que as janelas mostram (contexto dos templates), a partir do banco e do catálogo.
 * Puro: não usa globais do Foundry (os dados das fichas chegam em `env`). Todo número de ouro já vem
 * formatado em pt-BR ("4.000 po").
 *
 *   fmtPo(n) → "1.234 po" · fmtNum(n) · signed(n) → "+2" / "−1"
 *   bankListRow(bank, ctx) → linha da Lista de Bancos
 *   bankView(bank, ctx, env) → contexto completo da Janela do Banco (todas as abas)
 *     env = { actorGold(actorId) → number|null, actors: [{id, name, gold}] (personagens), founderGold }
 */
import { isOpen, activeEffects } from "../../rules/clock.mjs";
import { vaultCapacity, vaultContents, freeSpace } from "../../rules/funds.mjs";
import { constructionLabel } from "../../rules/construction.mjs";
import {
  requiredStaff, vacancies, vacancyEffects, payrollLines, payroll, staffReminders, managerRecommendation,
  activeStaff, incomeRate, hireQuote
} from "../../rules/staff.mjs";
import { vaultStats, enchantmentSlots } from "../../rules/vault.mjs";
import { computeSecurity, defenseQuote } from "../../rules/security.mjs";
import {
  cityDepositStatus, depositDebt, nextPaymentRest, depositBlockers, depositIncome, depositCapitalAvailable
} from "../../rules/deposits.mjs";
import {
  maxClients, clientAcceptBlockers, clientIncomeDetails, clientPerks, clientReminders
} from "../../rules/clients.mjs";
import { creditLetterStatus, overdraftStatus } from "../../rules/perks.mjs";
import { moduleQuote, installedModules } from "../../rules/modules.mjs";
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

const pct = (x) => `${fmtNum(Math.round(x * 1000) / 10)}%`;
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
  for (const s of bank.staff.filter((m) => m.suspect)) add("warn", `${staffName(s, ctx.catalog)} está sob suspeita (só aviso).`);
  for (const r of staffReminders(bank, ctx)) add("info", r.text);
  for (const r of clientReminders(bank, ctx)) add("info", r.text);
  const stats = vaultStats(bank, ctx);
  if (stats.hp < stats.maxHp) add("warn", `Cofre danificado: ${stats.hp}/${stats.maxHp} PV.`);
  const contents = vaultContents(bank, ctx);
  const cap = vaultCapacity(bank, ctx);
  if (cap !== Infinity && contents.total > cap) add("danger", `O cofre está acima da capacidade (${fmtPo(contents.total)} de ${fmtPo(cap)}).`);
  for (const b of bank.businesses) {
    const f = b.flags ?? {};
    if (f.skipTestsUntilRest != null && f.skipTestsUntilRest >= bank.clock.rest) {
      add("warn", `${b.name}: sem testes até o descanso ${f.skipTestsUntilRest} (Revolta).`);
    }
  }
  return out;
}

function securityView(bank, ctx) {
  const sec = computeSecurity(bank, ctx);
  return {
    total: signed(sec.total),
    uncapped: signed(sec.uncapped),
    capped: sec.capped,
    cap: sec.cap,
    parts: sec.parts.map((p) => ({ label: p.label, value: signed(p.value), negative: p.value < 0 }))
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
  const used = Math.min(100, cap === Infinity ? 0 : Math.round((contents.total / Math.max(1, cap)) * 100));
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
      used: fmtPo(contents.total),
      max: fmtPo(cap),
      free: fmtPo(freeSpace(bank, ctx)),
      unlimited: cap === Infinity,
      percent: used,
      full: cap !== Infinity && contents.total >= cap
    },
    income: {
      rate: pct(incomeRate(bank, ctx)),
      city: fmtPo(depositIncome(bank, ctx)),
      next: nextPaymentRest(bank, ctx)
    },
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
  return { roles, members, hires, payroll: fmtPo(payroll(bank, ctx)), empty: members.length === 0 };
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
  const categories = Object.values(cat.defenseCategories).map((category) => ({
    id: category.id,
    name: category.name,
    single: category.maxInstalled === 1,
    defenses: Object.values(cat.defenses).filter((d) => d.category === category.id).map((d) => {
      const installed = bank.defenses.includes(d.id);
      const building = bank.construction.some((w) => w.kind === "defense" && w.targetId === d.id);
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
      total: fmtPo(contents.total)
    },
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
  const incomes = new Map(clientIncomeDetails(bank, ctx).map((d) => [d.entryId, d.income]));
  const perks = clientPerks(bank, ctx);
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
      income: fmtPo(incomes.get(cl.id) ?? 0),
      tableIncome: fmtPo(cl.income),
      acceptedAtRest: cl.acceptedAtRest,
      returnAtRest: cl.returnAtRest ?? null,
      hasReturnDate: !!effects.returnByDate,
      ownerCanWithdraw: !!effects.ownerCanWithdraw,
      perks: perks.filter((p) => p.entryId === cl.id).map((p) => ({
        perk: p.perk,
        text: p.text,
        available: p.perk === "dock-favor" ? bank.businesses.length > 0 : p.available
      })),
      reminders: reminders.filter((r) => r.entryId === cl.id).map((r) => r.text)
    };
  });
  return { catalog, current, max: maxClients(bank, ctx), count: bank.clients.length, hasCurrent: current.length > 0 };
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
  "deposito-fundador": "Depósito do fundador", "saque-fundador": "Saque do fundador"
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

/**
 * Contexto completo da Janela do Banco.
 * @param {object} bank @param {{catalog:object}} ctx
 * @param {{founderGold:number|null, actors?:object[]}} env
 * @returns {object}
 */
export function bankView(bank, ctx, env = { founderGold: null }) {
  return {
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
