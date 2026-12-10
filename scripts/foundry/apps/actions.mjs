/**
 * Ações da Janela do Banco: cada uma abre (se preciso) um diálogo, chama a função do núcleo com
 * dice.makeCtx(), grava (storage.saveBank), mexe nas fichas e posta o cartão de chat — tudo via `act`
 * (common.mjs). Erros de regra aparecem em ui.notifications.warn.
 *
 *   OPS[nome](bankId, dataset, app) → Promise   (nome = data-action do botão; dataset = data-* do botão)
 *   GM_ONLY_OPS ........ ações que são SÓ do Mestre (os jogadores donos não veem nem podem pedir — B3, D-415)
 *
 * Jogadores donos de banco (B3): os diálogos abrem no navegador do jogador (com a parte pública do banco); a
 * EXECUÇÃO vai ao Mestre ativo (remote.mjs → consulta "casa-bancaria.op"), que confere o dono e roda o mesmo
 * executor do núcleo: EXEC[nome](bank, ctx, args, info). O Mestre recalcula preços e bônus (não confia no
 * navegador do jogador), grava, mexe nas fichas e posta o cartão sussurrado ao Mestre.
 *   EXEC ............... executores (args JSON) — os únicos que um jogador pode pedir
 *   runExec(bankId, title, exec, args, {user}) → Promise<resultado|null>   (no Mestre)
 *
 * Plano do próximo descanso (D-396) — escolhas do Mestre que o motor do descanso recebe como opções:
 *   getRestPlan(bankId) → plano gravado ({ forRest, businessOpts, founderInvestigation, investigatorInterrogationCaseId });
 *       vale só para o descanso nº forRest (o parado ou o próximo) — depois vence sozinho
 *   restPlanOptions(bank) → opções prontas para runLongRest/resumeLongRest (só o que ainda vale; o bônus do
 *       fundador na investigação é lido da ficha agora): { businessOpts?, founderInvestigation?,
 *       investigatorInterrogationCaseId? }   — o rest-runner (B6) junta isto a engineOpts.
 *   clearRestPlan(bankId) → Promise   apaga o plano (opcional: o plano já vence sozinho depois do descanso)
 *   editRestPlan(bankId) → Promise<object|null>   diálogo "Preparar o próximo descanso" (também OPS.restPlan)
 */
import { MODULE_ID } from "../settings.mjs";
import * as storage from "../storage.mjs";
import { makeCtx, customItems } from "../dice.mjs";
import { actorGold, founderSkillBonus } from "../actors.mjs";
import { postSummaryToPlayers, postBankCard } from "../chat.mjs";
import { requestOp, requestRest } from "../remote.mjs";
import { runRestHandler } from "../rest-hook.mjs";
import { abortBankRest } from "../rest-runner.mjs";
import { clone, RuleError, roundPo } from "../../rules/util.mjs";
import { uniqueId } from "../../rules/state.mjs";
import { depositToVault, withdrawFromVault, addItem, removeItem, vaultContents } from "../../rules/funds.mjs";
import { startLevelUpgrade, cancelConstruction } from "../../rules/construction.mjs";
import { hireStaff, hireQuote, renameStaff, removeStaff, cancelHire, incomeRateInfo } from "../../rules/staff.mjs";
import {
  buyVault, buyEnchantment, grantClientEnchantment, damageVault, repairVault, vaultStats, vaultQuote, vaultCredit,
  acceptIncludedVault
} from "../../rules/vault.mjs";
import { repairDefense } from "../../rules/complications.mjs";
import {
  investigate, accuse, askOracle, useDoppelganger, watchSuspect, closeCase, setCaseLoss, caseOptions, caseView,
  openCases, investigationDc
} from "../../rules/cases.mjs";
import { addManualBonus, updateManualBonus, removeManualBonus, manualBonuses, adjustDeposit } from "../../rules/manual.mjs";
import { buyDefense, removeDefense, defenseQuote } from "../../rules/security.mjs";
import { repayDepositDebt, depositCapitalAvailable, depositDebt, setDepositIncomeCap } from "../../rules/deposits.mjs";
import {
  acceptClient, declineClient, removeClient, ownerWithdraw, setClientReturnDate, queueClientPerk, clientPerks,
  clientAcceptBlockers, PERKS
} from "../../rules/clients.mjs";
import { creditLetterStatus, issueCreditLetter, overdraftStatus, overdraftWithdraw, repayOverdraft } from "../../rules/perks.mjs";
import { buyModule, moduleQuote, useClientBroker, clientBrokerStatus, interrogationRoomStatus } from "../../rules/modules.mjs";
import {
  setOffer, setDishonest, startQuote, startBusiness, cancelBusiness, availableBusinesses,
  upsertCustomBusiness, removeCustomBusiness, customBusinessUsage
} from "../../rules/business.mjs";
import { checkLabel } from "../../rules/data/businesses.mjs";
import { narratedAssaultSheet, applyNarratedTheft, recoverStolen, skeletonsDiscovered } from "../../rules/assault.mjs";
import { restInProgress } from "../../rules/engine.mjs";
import { fmtPo, signed, restPlanView, MANUAL_TARGET_NAMES } from "./view.mjs";
import {
  act, formDialog, confirmDialog, payOptions, paySourceData, renderHtml, showError, num, t
} from "./common.mjs";

const esc = (v) => foundry.utils.escapeHTML(String(v ?? ""));

/* ---------------------------------- HTML pequeno ---------------------------------- */

const field = (label, input, hint = "") =>
  `<div class="form-group"><label>${esc(label)}</label><div class="form-fields">${input}</div>${hint ? `<p class="hint">${hint}</p>` : ""}</div>`;
const numInput = (name, { value = "", min = 0, max, step = 1 } = {}) =>
  `<input type="number" name="${name}" value="${value}" min="${min}"${max !== undefined ? ` max="${max}"` : ""} step="${step}">`;
const textInput = (name, value = "", placeholder = "") =>
  `<input type="text" name="${name}" value="${esc(value)}" placeholder="${esc(placeholder)}">`;
const select = (name, options, selected) =>
  `<select name="${name}">${options.map((o) => `<option value="${esc(o.value)}"${o.value === selected ? " selected" : ""}${o.attrs ?? ""}>${esc(o.label)}</option>`).join("")}</select>`;
const para = (text, cls = "") => `<p class="${cls}">${text}</p>`;

/** Seletor "Pagar com" (saldo do fundador no cofre ou ficha do fundador — D-281). */
function paySelect(bank) {
  const d = paySourceData(bank);
  const options = [{ value: "cofre", label: `Saldo do fundador no cofre (${fmtPo(d.vault)})` }];
  if (d.hasSheet) options.push({ value: "ficha", label: `Ficha de ${d.founder} (${fmtPo(d.sheet)})` });
  return field("Pagar com", select("source", options, d.preferSheet ? "ficha" : "cofre"));
}

const bankOf = (bankId) => storage.getBank(bankId);

/** Compra com pagamento: chama fn(bank, ctx, payOpts) e acrescenta o débito da ficha, se escolhido. */
function paid(source, cost, fn) {
  return async (bank, ctx) => {
    const { payOpts, sheet } = payOptions(bank, source, cost);
    const out = await fn(bank, ctx, payOpts);
    return { ...out, sheet: [...(out.sheet ?? []), ...sheet] };
  };
}

/* ------------------------------ execução: Mestre aqui ou pedido do jogador dono (B3) ------------------------------ */

const str = (v) => String(v ?? "").trim();
const int = (v, fallback = 0) => Math.round(num(v, fallback));
const isGM = () => game.user?.isGM === true;

/** O usuário (jogador) é dono da ficha? */
function ownsActor(user, actorId) {
  const actor = game.actors.get(actorId);
  return Boolean(actor && user && actor.testUserPermission(user, "OWNER"));
}

/** Pedido de jogador: o personagem tem de ser dele (não mexe na ficha dos outros — D-416). */
function assertOwnActor(info, actorId) {
  if (info?.remote && !ownsActor(info.user, actorId)) {
    throw new RuleError("NOT_YOUR_ACTOR", "Você só pode mexer no ouro das suas próprias fichas.");
  }
}

/** Compra com pagamento ("cofre" ou "ficha" do fundador) com o custo calculado AQUI (no Mestre). */
function paidRun(bank, ctx, source, cost, fn) {
  return paid(source === "ficha" ? "ficha" : "cofre", cost, fn)(bank, ctx);
}

/** Linha "Pagar com" lida do formulário. */
const sourceOf = (r) => (r?.source === "ficha" ? "ficha" : "cofre");

/**
 * Executores das ações que um jogador dono pode pedir (rodam no navegador do Mestre; args vêm em JSON).
 * Cada um: (bank, ctx, args, info:{user, remote}) → resultado do núcleo { bank, events, pending, sheet? } | null.
 */
export const EXEC = Object.freeze({
  toggleFounder: Object.assign((bank) => {
    const next = clone(bank);
    next.founderPresent = !bank.founderPresent;
    const text = next.founderPresent ? `${bank.founderName} está presente no banco.` : `${bank.founderName} saiu do banco (em aventura).`;
    return { bank: next, events: [{ type: "founder-present", value: next.founderPresent, text }], pending: [] };
  }, { card: false }),
  upgradeLevel: (b, c, a) => {
    const next = c.catalog.levels[b.level + 1];
    if (!next) throw new RuleError("MAX_LEVEL", "O banco já está no nível máximo.");
    return paidRun(b, c, a.source, next.cost, (bb, cc, payOpts) => startLevelUpgrade(bb, cc, payOpts));
  },
  creditLetter: (b, c, a) => issueCreditLetter(b, { amount: num(a.amount), beneficiary: str(a.beneficiary) || undefined }, c),
  overdraft: (b, c, a) => overdraftWithdraw(b, { amount: num(a.amount), actorId: b.founderActorId }, c),
  repayOverdraft: (b, c, a) => {
    const amount = num(a.amount);
    return paidRun(b, c, a.source, amount, (bb, cc, payOpts) => repayOverdraft(bb, amount, cc, payOpts));
  },
  repayDebt: (b, c, a) => {
    const amount = num(a.amount);
    return paidRun(b, c, a.source, amount, (bb, cc, payOpts) => repayDepositDebt(bb, amount, cc, payOpts));
  },
  withdraw: (b, c, a, info) => {
    const amount = num(a.amount);
    const actorId = str(a.actorId) || b.founderActorId;
    assertOwnActor(info, actorId);
    return { ...withdrawFromVault(b, amount, { actorId }, c), sheet: [{ actorId, amount, kind: "credit" }] };
  },
  deposit: (b, c, a, info) => {
    const contributors = (Array.isArray(a.contributors) ? a.contributors : [])
      .map((x) => ({ actorId: str(x?.actorId), amount: num(x?.amount) })).filter((x) => x.actorId && x.amount > 0);
    for (const x of contributors) assertOwnActor(info, x.actorId);
    const total = contributors.reduce((sum, x) => sum + x.amount, 0);
    if (total <= 0) throw new RuleError("INVALID_AMOUNT", "Informe quanto cada personagem guarda no cofre.");
    return { ...depositToVault(b, total, { contributors }, c), sheet: contributors.map((x) => ({ ...x, kind: "debit" })) };
  },
  hire: async (b, c, a, info) => {
    const s = a.spec ?? {};
    const spec = { role: str(s.role) };
    if (s.tier) spec.tier = str(s.tier);
    if (s.extraordinaryId) spec.extraordinaryId = str(s.extraordinaryId);
    if (s.count !== undefined) spec.count = int(s.count, 1);
    if (str(s.name)) spec.name = str(s.name);
    if (s.replacesId) spec.replacesId = str(s.replacesId);
    const { cost, narrative, text } = hireQuote(spec, c);
    if (info?.remote && narrative) {
      const confirmed = await confirmDialog({
        title: t("player.approveTitle"),
        html: para(t("player.hirePrompt", { user: esc(info.user.name), bank: esc(b.name), condition: esc(text) })),
        yesLabel: "Aprovar"
      });
      if (!confirmed) throw new RuleError("GM_REFUSED", t("player.refused", { title: "Contratação" }));
    }
    return paidRun(b, c, a.source, cost, (bb, cc, payOpts) => hireStaff(bb, spec, cc, payOpts));
  },
  renameStaff: Object.assign((b, c, a) => renameStaff(b, str(a.staffId), str(a.name)), { card: false }),
  cancelWork: (b, c, a) => (a.kind === "hire" ? cancelHire(b, str(a.workId), c) : cancelConstruction(b, str(a.workId))),
  addItem: (b, c, a) => addItem(b, { name: str(a.name), value: num(a.value) }, c),
  removeItem: (b, c, a) => removeItem(b, str(a.itemId), c),
  buyVault: (b, c, a) => {
    const spec = { material: str(a.material), size: str(a.size) };
    const cost = vaultQuote(b, spec, c).cost;
    return paidRun(b, c, a.source, cost, (bb, cc, payOpts) => buyVault(bb, spec, cc, payOpts));
  },
  acceptIncludedVault: (b, c) => acceptIncludedVault(b, c),
  repairDefense: (b, c, a) => {
    const def = c.catalog.defenses[str(a.defenseId)];
    if (!def) throw new RuleError("NOT_FOUND", "Defesa não encontrada.");
    const rule = c.catalog.complications.sabotagem.severities.grave.effects.disableDefense;
    const cost = roundPo(def.cost * rule.repairCostFraction);
    return paidRun(b, c, a.source, cost, (bb, cc, payOpts) => repairDefense(bb, def.id, cc, payOpts));
  },
  buyEnchantment: (b, c, a) => {
    const def = c.catalog.enchantments[str(a.enchantmentId)];
    if (!def) throw new RuleError("NOT_FOUND", "Encantamento não encontrado.");
    return paidRun(b, c, a.source, def.cost, (bb, cc, payOpts) => buyEnchantment(bb, def.id, cc, payOpts));
  },
  freeEnchantment: (b, c, a) => grantClientEnchantment(b, str(a.enchantmentId), { clientId: str(a.clientId) }, c),
  buyDefense: (b, c, a) => {
    const q = defenseQuote(b, str(a.defenseId), c);
    if (!q.ok) throw new RuleError("DEFENSE_UNAVAILABLE", q.reason);
    return paidRun(b, c, a.source, q.defense.cost, (bb, cc, payOpts) => buyDefense(bb, q.defense.id, cc, payOpts));
  },
  startBusiness: async (b, c, a, info) => {
    const businessId = str(a.businessId);
    const def = c.catalog.businesses[businessId];
    if (!def) throw new RuleError("NOT_FOUND", "Negócio não encontrado.");
    const cap = a.capitalFromDeposits ?? {};
    const capitalFromDeposits = { city: num(cap.city), clients: {} };
    for (const [id, v] of Object.entries(cap.clients ?? {})) if (num(v) > 0) capitalFromDeposits.clients[id] = num(v);
    let gmApproved = a.gmApproved === true;
    if (info?.remote) {
      // Aprovação é do Mestre (D-415): pergunta a ele aqui, nunca vem do jogador.
      gmApproved = false;
      const needs = availableBusinesses(b, c).find((x) => x.id === businessId)?.needsApproval;
      if (needs) {
        gmApproved = await confirmDialog({
          title: t("player.approveTitle"),
          html: para(t("player.approvePrompt", { user: esc(info.user.name), business: esc(def.name), bank: esc(b.name) })),
          yesLabel: "Aprovar"
        });
        if (!gmApproved) throw new RuleError("GM_REFUSED", t("player.refused", { title: def.name }));
      }
    }
    const actor = game.actors.get(b.founderActorId);
    const sheetGold = a.topUp === true && actor ? Math.floor(actorGold(actor)) : 0;
    const out = await startBusiness(b, { businessId, capitalFromDeposits, gmApproved, sheetGold }, c);
    const sheet = out.fromSheet > 0 ? [{ actorId: b.founderActorId, amount: out.fromSheet, kind: "debit" }] : [];
    return { ...out, sheet };
  },
  usePerk: (b, c, a) => queueClientPerk(b, str(a.entryId), str(a.perk), c, { businessId: str(a.businessId) || undefined }),
  buyModule: async (b, c, a, info) => {
    const quote = moduleQuote(b, str(a.moduleId), c);
    if (!quote.ok) throw new RuleError(quote.code, quote.reason);
    const m = quote.module;
    let itemConfirmed = a.itemConfirmed === true;
    if (info?.remote && m.item) {
      const item = `${m.item}${m.consumesItem ? " (será consumido)" : ""}`;
      itemConfirmed = await confirmDialog({
        title: t("player.approveTitle"),
        html: para(t("player.moduleItemPrompt", { user: esc(info.user.name), module: esc(m.name), bank: esc(b.name), item: esc(item) })),
        yesLabel: "Confirmar item"
      });
      if (!itemConfirmed) throw new RuleError("GM_REFUSED", t("player.refused", { title: m.name }));
    }
    return paidRun(b, c, a.source, m.cost, (bb, cc, payOpts) => buyModule(bb, m.id, cc, payOpts, { itemConfirmed }));
  },
  clientBroker: (b, c, a) => useClientBroker(b, { level: int(a.level, 1) }, c),
  accuse: (b, c, a) => accuse(b, { caseId: str(a.caseId), staffId: str(a.staffId) }, c),
  arrest: async (b, c, a, info) => {
    const caseId = str(a.caseId);
    const view = caseView(b, caseId, {}, c);
    const recapture = view.outcome === "fled";
    if (!recapture && (view.status !== "open" || !view.ready || !view.revealedCulpritId)) {
      throw new RuleError("CANNOT_CLOSE", "O fundador pode prender um culpado revelado pela investigação.");
    }
    if (recapture && info.remote) {
      const confirmed = await confirmDialog({
        title: "Confirmar recaptura",
        html: para(`${esc(info.user.name)} informou que o fugitivo de <strong>${esc(view.name)}</strong> foi recapturado em aventura.`),
        yesLabel: "Confirmar recaptura"
      });
      if (!confirmed) throw new RuleError("GM_REFUSED", "O Mestre não confirmou a recaptura.");
    }
    return closeCase(b, caseId, { outcome: "caught" }, c);
  },
  askOracle: (b, c, a) => askOracle(b, { caseId: str(a.caseId), staffId: str(a.staffId), oracleId: str(a.oracleId) }, c),
  watchSuspect: (b, c, a) => watchSuspect(b, { caseId: str(a.caseId), staffId: a.staffId === null ? null : str(a.staffId), sentinelId: str(a.sentinelId) }, c),
  investigate: (b, c, a, info) => {
    const skill = a.skill === "ins" ? "ins" : "inv";
    // Pedido do jogador: o bônus vem da ficha, lido aqui (D-416); o Mestre pode corrigir no diálogo dele.
    const founderBonus = info?.remote || a.founderBonus === null || a.founderBonus === undefined
      ? founderInvestigationBonus(b)?.[skill]
      : num(a.founderBonus);
    if (typeof founderBonus !== "number") throw new RuleError("NO_SHEET", "A ficha do fundador não foi encontrada: digite o bônus.");
    return investigate(b, { caseId: str(a.caseId), by: "founder", skill, founderBonus, useInterrogationRoom: a.useInterrogationRoom === true }, c);
  }
});

/** Depois de gravar (no Mestre): efeitos fora do banco. */
const AFTER = {
  creditLetter: async (out, bank) => {
    const letter = out?.letter;
    const actor = letter && game.actors.get(bank.founderActorId);
    if (!actor) return;
    try {
      const to = letter.beneficiary ? `a ${letter.beneficiary}` : "ao portador";
      await actor.createEmbeddedDocuments("Item", [{
        name: `Carta de crédito — ${letter.amount} po (${letter.bankName})`,
        type: "loot",
        img: "icons/sundries/documents/document-sealed-signatures-red.webp",
        system: { description: { value: `<p>Carta de crédito de <strong>${letter.amount} po</strong> emitida ${esc(to)} por ${esc(letter.bankName)} (${esc(letter.settlement)}), descanso nº ${letter.issuedAtRest}. Resgatável em qualquer banco aliado.</p>` } },
        flags: { [MODULE_ID]: { letter } }
      }]);
    } catch (err) {
      console.warn(`${MODULE_ID} | não foi possível criar a carta na ficha:`, err);
    }
  }
};

/**
 * Executa uma ação de EXEC no navegador do Mestre (pedida aqui mesmo ou por um jogador dono — `user`).
 * @param {string} bankId @param {string} title @param {string} exec @param {object} [args]
 * @param {{user?:User, card?:boolean}} [opts]
 * @returns {Promise<object|null>} resultado (com o banco gravado) ou null (cancelado)
 */
export async function runExec(bankId, title, exec, args = {}, { user = null, card } = {}) {
  const fn = EXEC[exec];
  if (typeof fn !== "function") throw new RuleError("UNKNOWN_ACTION", `Ação desconhecida: ${exec}.`);
  const remote = Boolean(user && !user.isGM);
  const info = { user: user ?? game.user, remote };
  const before = storage.getBank(bankId);
  const out = await act(bankId, title, (b, c) => fn(b, c, args ?? {}, info), {
    card: card ?? fn.card ?? true, throwErrors: remote, quiet: remote
  });
  if (out && AFTER[exec]) await AFTER[exec](out, before ?? out.bank, args);
  return out;
}

/** Ação do botão: o Mestre executa aqui; o jogador dono pede ao Mestre (B3). */
function run(bankId, title, exec, args = {}) {
  if (isGM()) return runExec(bankId, title, exec, args);
  return requestOp(bankId, title, exec, args);
}

/* ---------------------------------- Resumo ---------------------------------- */

async function advanceRest(bankId) {
  const bank = bankOf(bankId);
  if (!bank) return;
  // Jogador dono: pede ao Mestre, que confirma (B3 — "o GM sempre confirma o descanso").
  if (!isGM()) return requestRest(bankId);
  await runRestHandler(bank, { source: "manual", requestedBy: game.user.id });
}

async function abortRest(bankId) {
  const bank = bankOf(bankId);
  const run = bank && restInProgress(bank);
  if (!run) return;
  const ok = await confirmDialog({
    title: "Interromper descanso",
    html: para(`Interromper o descanso longo nº ${run.rest}? O que já foi aplicado fica; as etapas restantes e as decisões abertas são descartadas.`),
    yesLabel: "Interromper", danger: true
  });
  if (ok) await abortBankRest(bankId);
}

async function postSummary(bankId) {
  const bank = bankOf(bankId);
  if (!bank) return;
  try {
    await postSummaryToPlayers(bank);
    ui.notifications.info(t("ui.summaryPosted"));
  } catch (err) {
    showError(err);
  }
}

async function toggleFounder(bankId) {
  await run(bankId, "Fundador", "toggleFounder");
}

async function upgradeLevel(bankId) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const ctx = makeCtx();
  const next = ctx.catalog.levels[bank.level + 1];
  if (!next) return;
  const html = para(`Ampliar para <strong>${esc(next.name)}</strong> (nível ${next.level}): custo <strong>${fmtPo(next.cost)}</strong>, `
    + `obra de ${next.buildRests} descansos longos. O banco continua funcionando durante a obra; a equipe comum exigida chega ao fim.`)
    + para(esc(next.text ?? ""), "cb-muted") + paySelect(bank);
  const r = await formDialog({ title: "Ampliar nível", html, okLabel: "Ampliar", okIcon: "fa-solid fa-arrow-up" });
  if (!r) return;
  await run(bankId, "Ampliação", "upgradeLevel", { source: sourceOf(r) });
}

async function creditLetter(bankId) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const ctx = makeCtx();
  const st = creditLetterStatus(bank, ctx);
  const html = para(`Até ${fmtPo(st.maxAmount)}, descontada do saldo do fundador no cofre (${fmtPo(st.balance)}). Uma vez a cada ${st.everyRests} descansos.`)
    + field("Valor (po)", numInput("amount", { value: st.maxNow, min: 1, max: st.maxNow }))
    + field("Beneficiário", textInput("beneficiary", "", "vazio = ao portador"));
  const r = await formDialog({ title: "Carta de crédito", html, okLabel: "Emitir", okIcon: "fa-solid fa-file-signature" });
  if (!r) return;
  await run(bankId, "Carta de crédito", "creditLetter", { amount: num(r.amount), beneficiary: str(r.beneficiary) });
}

async function overdraft(bankId) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const st = overdraftStatus(bank, makeCtx());
  const html = para(`O fundador recebe na ficha até ${fmtPo(st.maxNow)}: primeiro sai o saldo dele no cofre (${fmtPo(st.balance)}); `
    + `o que passar (até ${fmtPo(st.maxAmount)}) vira dívida, quitada pelos próximos lucros e rendas.`)
    + field("Valor para a ficha (po)", numInput("amount", { value: st.maxNow, min: 1, max: st.maxNow }));
  const r = await formDialog({ title: "Saque além do saldo", html, okLabel: "Sacar", okIcon: "fa-solid fa-hand-holding-dollar" });
  if (!r) return;
  await run(bankId, "Saque além do saldo", "overdraft", { amount: num(r.amount) });
}

async function repayOverdraftOp(bankId) {
  const bank = bankOf(bankId);
  if (!bank || bank.overdraft <= 0) return;
  const html = para(`Dívida do saque além do saldo: <strong>${fmtPo(bank.overdraft)}</strong>.`)
    + field("Quitar (po)", numInput("amount", { value: bank.overdraft, min: 1, max: bank.overdraft })) + paySelect(bank);
  const r = await formDialog({ title: "Quitar saque", html, okLabel: "Quitar" });
  if (!r) return;
  await run(bankId, "Quitação do saque", "repayOverdraft", { amount: num(r.amount), source: sourceOf(r) });
}

async function repayDebt(bankId) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const debt = depositDebt(bank).total;
  if (debt <= 0) return;
  const html = para(`O banco deve <strong>${fmtPo(debt)}</strong> aos depositantes. Enquanto houver dívida, os depósitos não rendem nem servem de capital.`)
    + field("Repor (po)", numInput("amount", { value: debt, min: 1, max: debt })) + paySelect(bank);
  const r = await formDialog({ title: "Repor depositantes", html, okLabel: "Repor" });
  if (!r) return;
  await run(bankId, "Reposição aos depositantes", "repayDebt", { amount: num(r.amount), source: sourceOf(r) });
}

async function transfer(bankId) {
  const bank = bankOf(bankId);
  if (!bank) return;
  // Jogador dono: só as fichas dele (D-416).
  const actors = game.actors.filter((a) => a.type === "character" && (isGM() || a.isOwner))
    .map((a) => ({ id: a.id, name: a.name, gold: fmtPo(actorGold(a)), founder: a.id === bank.founderActorId }))
    .sort((a, b) => Number(b.founder) - Number(a.founder) || a.name.localeCompare(b.name));
  const data = { balance: fmtPo(bank.funds.founder), actors, founderId: bank.founderActorId };
  const r = await formDialog({
    title: "Transferir ouro", template: "dialogs/transfer", data, okLabel: "Transferir", okIcon: "fa-solid fa-right-left", width: 520,
    onRender: (root) => {
      const form = root.querySelector("form");
      const update = () => {
        const dir = form.elements.direction.value;
        form.querySelector(".cb-transfer-in").classList.toggle("cb-hidden", dir !== "in");
        form.querySelector(".cb-transfer-out").classList.toggle("cb-hidden", dir !== "out");
      };
      form.addEventListener("change", update);
      update();
    }
  });
  if (!r) return;
  if (r.direction === "out") {
    await run(bankId, "Saque do cofre", "withdraw", { amount: num(r.outAmount), actorId: r.outActor || bank.founderActorId });
    return;
  }
  const contributors = actors.map((a) => ({ actorId: a.id, amount: num(r[`in-${a.id}`]) })).filter((x) => x.amount > 0);
  const total = contributors.reduce((s, x) => s + x.amount, 0);
  if (total <= 0) {
    ui.notifications.warn("Informe quanto cada personagem guarda no cofre.");
    return;
  }
  await run(bankId, "Depósito no cofre", "deposit", { contributors });
}

async function deleteBank(bankId, _dataset, app) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const ok = await confirmDialog({
    title: "Excluir banco",
    html: para(`Excluir <strong>${esc(bank.name)}</strong> para sempre? Todo o histórico, equipe e cofre do banco serão apagados. O ouro guardado NÃO volta às fichas.`),
    yesLabel: "Excluir", danger: true
  });
  if (!ok) return;
  const release = storage.beginBankOperation(bankId);
  try {
    if (!release) throw new RuleError("BANK_BUSY", t("ui.bankBusy"));
    await storage.deleteBank(bankId);
    ui.notifications.info(t("ui.deleted", { name: bank.name }));
    await app?.close();
  } catch (err) {
    showError(err);
  } finally {
    release?.();
  }
}

/* ---------------------------------- Assalto narrado ---------------------------------- */

async function narratedAssault(bankId) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const ctx = makeCtx();
  let sheet;
  try {
    sheet = narratedAssaultSheet(bank, ctx);
  } catch (err) {
    showError(err);
    return;
  }
  const dmg = (ids) => ids.map((x) => ctx.catalog.damageTypes[x]?.name ?? x).join(", ") || "—";
  const data = {
    sheet,
    vault: { ...sheet.vault, resistances: dmg(sheet.vault.resistances), immunities: dmg(sheet.vault.immunities), vulnerabilities: dmg(sheet.vault.vulnerabilities) },
    exposed: fmtPo(sheet.exposedCoins),
    contents: { founder: fmtPo(sheet.contents.founder), city: fmtPo(sheet.contents.cityDeposits), clients: fmtPo(sheet.contents.clients), items: fmtPo(sheet.contents.items) },
    items: bank.funds.items.map((it) => ({ id: it.id, name: it.name, value: fmtPo(it.value) })),
    max: sheet.exposedCoins
  };
  const r = await formDialog({
    title: `Assalto narrado — ${bank.name}`, template: "dialogs/assault-sheet", data, width: 680,
    okLabel: "Registrar o que foi levado", okIcon: "fa-solid fa-mask",
    extraButtons: [{ action: "recover", label: "Recuperar ouro roubado", icon: "fa-solid fa-sack-dollar", type: "button" }],
    classes: ["cb-assault-dialog"]
  });
  if (r === "recover") return recoverDialog(bankId);
  if (!r) return;
  const items = bank.funds.items.filter((it) => r[`item-${it.id}`] === true).map((it) => it.id);
  const amount = Math.round(num(r.amount));
  if (amount <= 0 && items.length === 0) return;
  await act(bankId, "Assalto narrado", (b, c) => applyNarratedTheft(b, { amount, items }, c));
}

async function recoverDialog(bankId) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const debt = depositDebt(bank).total;
  const html = para(`Ouro recuperado primeiro repõe os depositantes (dívida atual: ${fmtPo(debt)}); o resto volta ao fundador.`)
    + field("Moedas recuperadas (po)", numInput("amount", { value: 0 }))
    + field("Gema/objeto recuperado (nome)", textInput("itemName", "", "opcional"))
    + field("Valor do objeto (po)", numInput("itemValue", { value: 0 }));
  const r = await formDialog({ title: "Recuperar ouro roubado", html, okLabel: "Recuperar", okIcon: "fa-solid fa-sack-dollar" });
  if (!r) return;
  const name = String(r.itemName ?? "").trim();
  const items = name ? [{ name, value: num(r.itemValue) }] : [];
  await act(bankId, "Ouro recuperado", (b, c) => recoverStolen(b, { amount: num(r.amount), items }, c));
}

/* ---------------------------------- Equipe ---------------------------------- */

function tierOptions(cat, min = -1) {
  return Object.values(cat.tiers).filter((x) => x.order > min).map((x) => ({ value: x.id, label: x.name }));
}

function hirePreviewHook(root, specOf) {
  const form = root.querySelector("form");
  const out = form.querySelector(".cb-preview");
  const ctx = makeCtx();
  const update = () => {
    try {
      const q = hireQuote(specOf(form), ctx);
      out.textContent = q.text;
      out.classList.remove("cb-negative");
    } catch (err) {
      out.textContent = err.message;
      out.classList.add("cb-negative");
    }
  };
  form.addEventListener("change", update);
  form.addEventListener("input", update);
  update();
}

async function hire(bankId, dataset) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const cat = makeCtx().catalog;
  const roleOpts = cat.roleOrder.map((r) => ({ value: r, label: cat.roles[r].name }));
  const html = field("Função", select("role", roleOpts, dataset.role ?? "gerente"))
    + field("Categoria", select("tier", tierOptions(cat), "comum"))
    + field("Nome", textInput("name", "", "opcional"))
    + paySelect(bank) + `<p class="cb-preview cb-callout"></p>`;
  const r = await formDialog({
    title: "Contratar funcionário", html, okLabel: "Contratar", okIcon: "fa-solid fa-user-plus", classes: ["cb-hire-dialog"],
    onRender: (root) => hirePreviewHook(root, (f) => ({ role: f.elements.role.value, tier: f.elements.tier.value }))
  });
  if (!r) return;
  const spec = { role: r.role, tier: r.tier, name: str(r.name) || undefined };
  await run(bankId, "Contratação", "hire", { spec, source: sourceOf(r) });
}

async function hireExtra(bankId) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const cat = makeCtx().catalog;
  const roleOpts = cat.roleOrder.map((r) => ({ value: r, label: cat.roles[r].name }));
  const extras = Object.values(cat.extraordinary);
  const extraOpts = extras.map((e) => ({
    value: e.id,
    label: `${e.name}${e.custom ? " (personalizado)" : ""} — ${e.hireText || "sem custo"}; folha ${e.payrollText}`,
    attrs: ` data-roles="${e.roles.join(" ")}"`
  }));
  const html = field("Função", select("role", roleOpts, "gerente"))
    + field("Funcionário extraordinário", select("extraordinaryId", extraOpts, extras.find((e) => e.roles.includes("gerente"))?.id))
    + `<div class="cb-extra-info cb-muted"></div>`
    + field("Quantidade", numInput("count", { value: 1, min: 1 }), "Só para quem é contratado por unidade (Esqueletos vigias).")
    + field("Nome", textInput("name", "", "opcional")) + paySelect(bank) + `<p class="cb-preview cb-callout"></p>`;
  const specOf = (f) => ({ role: f.elements.role.value, extraordinaryId: f.elements.extraordinaryId.value, count: num(f.elements.count.value, 1) });
  const r = await formDialog({
    title: "Contratar extraordinário", html, okLabel: "Contratar", okIcon: "fa-solid fa-dragon", width: 560, classes: ["cb-hire-extra-dialog"],
    onRender: (root) => {
      const form = root.querySelector("form");
      const filter = () => {
        const role = form.elements.role.value;
        const sel = form.elements.extraordinaryId;
        let firstOk = null;
        for (const opt of sel.options) {
          const ok = opt.dataset.roles.split(" ").includes(role);
          opt.hidden = !ok;
          opt.disabled = !ok;
          if (ok && !firstOk) firstOk = opt;
        }
        if (sel.selectedOptions[0]?.disabled && firstOk) sel.value = firstOk.value;
        const def = cat.extraordinary[sel.value];
        form.querySelector(".cb-extra-info").innerHTML = def
          ? `<strong>Vantagem:</strong> ${esc(def.advantageText || "—")}<br><strong>Preço:</strong> ${esc(def.priceText || "—")}` : "";
      };
      form.elements.role.addEventListener("change", filter);
      form.elements.extraordinaryId.addEventListener("change", filter);
      filter();
      hirePreviewHook(root, specOf);
    }
  });
  if (!r) return;
  const spec = { role: r.role, extraordinaryId: r.extraordinaryId, count: num(r.count, 1), name: str(r.name) || undefined };
  await run(bankId, "Contratação", "hire", { spec, source: sourceOf(r) });
}

/** Grava um item personalizado do mestre (D-31) na setting e devolve o id. */
async function saveCustom(kind, item) {
  const custom = customItems();
  const cat = makeCtx().catalog;
  const map = { extraordinary: cat.extraordinary, businesses: cat.businesses, clients: cat.clients }[kind];
  const base = storage.slugify(item.name);
  const id = uniqueId([...Object.keys(map), ...(custom[kind] ?? []).map((x) => x.id)], `personalizado-${base}`);
  const list = [...(custom[kind] ?? []), { ...item, id }];
  const { mergeCustom, defaultCatalog } = await import("../../rules/data/index.mjs");
  mergeCustom(defaultCatalog(), { ...custom, [kind]: list }); // valida antes de gravar (lança CUSTOM_INVALID)
  await game.settings.set(MODULE_ID, "custom", { ...custom, [kind]: list });
  return id;
}

async function hireCustom(bankId) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const cat = makeCtx().catalog;
  const roleOpts = cat.roleOrder.map((r) => ({ value: r, label: cat.roles[r].name }));
  const html = para("Crie um funcionário extraordinário do seu jeito (D-31). Ele fica no catálogo para outras contratações.", "cb-muted")
    + field("Nome", textInput("name", "", "ex.: Golem bibliotecário"))
    + field("Função", select("role", roleOpts, "gerente"))
    + field("Custo de contratação (po)", numInput("hireCost", { value: 0 }))
    + field("Folha por negócio (po)", numInput("payroll", { value: 0 }))
    + field("Bônus de gerente nos testes", numInput("managerBonus", { value: 0, min: 0 }), "Só para gerente (0 = sem bônus).")
    + field("Bônus de Segurança", numInput("securityBonus", { value: 0, min: 0 }))
    + field("Vantagem (texto)", textInput("advantageText"))
    + field("Preço (texto)", textInput("priceText"))
    + paySelect(bank);
  const r = await formDialog({ title: "Funcionário personalizado", html, okLabel: "Criar e contratar", okIcon: "fa-solid fa-wand-magic-sparkles" });
  if (!r) return;
  const name = String(r.name ?? "").trim();
  if (!name) return ui.notifications.warn("Dê um nome ao funcionário.");
  const effects = {};
  if (num(r.managerBonus) > 0) effects.managerBonus = num(r.managerBonus);
  if (num(r.securityBonus) > 0) effects.securityBonus = num(r.securityBonus);
  let id;
  try {
    id = await saveCustom("extraordinary", {
      name, roles: [r.role], hireCost: num(r.hireCost), payroll: num(r.payroll),
      hireText: `${num(r.hireCost)} po`, payrollText: num(r.payroll) ? `${num(r.payroll)} po` : "sem folha",
      advantageText: String(r.advantageText ?? ""), priceText: String(r.priceText ?? ""), effects
    });
  } catch (err) {
    return showError(err);
  }
  const spec = { role: r.role, extraordinaryId: id };
  await act(bankId, "Contratação", paid(r.source, num(r.hireCost), (b, c, payOpts) => hireStaff(b, spec, c, payOpts)));
}

async function promote(bankId, dataset) {
  const bank = bankOf(bankId);
  const member = bank?.staff.find((s) => s.id === dataset.staffId);
  if (!member) return;
  const cat = makeCtx().catalog;
  const html = para(`${esc(member.name || cat.roles[member.role].name)} (${esc(cat.tiers[member.tier]?.name)}) continua trabalhando até o novo chegar.`)
    + field("Nova categoria", select("tier", tierOptions(cat, cat.tiers[member.tier]?.order ?? -1)))
    + field("Nome do substituto", textInput("name", "", "opcional"))
    + paySelect(bank) + `<p class="cb-preview cb-callout"></p>`;
  const r = await formDialog({
    title: "Promover / trocar", html, okLabel: "Contratar substituto", okIcon: "fa-solid fa-arrow-up",
    onRender: (root) => hirePreviewHook(root, (f) => ({ role: member.role, tier: f.elements.tier.value }))
  });
  if (!r) return;
  const spec = { role: member.role, tier: r.tier, replacesId: member.id, name: str(r.name) };
  await run(bankId, "Promoção", "hire", { spec, source: sourceOf(r) });
}

async function renameStaffOp(bankId, dataset) {
  const member = bankOf(bankId)?.staff.find((s) => s.id === dataset.staffId);
  if (!member || member.extraordinaryId) return;
  const r = await formDialog({
    title: "Nome do funcionário", html: field("Nome", textInput("name", member.name)),
    okLabel: "Salvar", okIcon: "fa-solid fa-floppy-disk"
  });
  if (!r) return;
  await run(bankId, "Nome do funcionário", "renameStaff", { staffId: member.id, name: str(r.name) });
}

async function removeStaffOp(bankId, dataset) {
  const bank = bankOf(bankId);
  const member = bank?.staff.find((s) => s.id === dataset.staffId);
  if (!member) return;
  const reasons = [{ value: "saida", label: "Foi embora" }, { value: "morte", label: "Morreu" }, { value: "prisao", label: "Foi preso" }];
  const html = para(`Remover <strong>${esc(member.name || member.role)}</strong> da equipe. Se a função for exigida, a vaga fica aberta.`)
    + field("Motivo", select("reason", reasons, "saida"))
    + ((member.count ?? 1) > 1 ? field("Quantos", numInput("count", { value: 1, min: 1, max: member.count })) : "");
  const r = await formDialog({ title: "Remover funcionário", html, okLabel: "Remover", okIcon: "fa-solid fa-user-minus" });
  if (!r) return;
  const opts = (member.count ?? 1) > 1 ? { count: num(r.count, 1) } : {};
  await act(bankId, "Equipe", (b, c) => removeStaff(b, member.id, r.reason, opts, c));
}

async function cancelWork(bankId, dataset) {
  const ok = await confirmDialog({
    title: "Cancelar obra", html: para("Cancelar esta obra? O custo pago não é devolvido."), yesLabel: "Cancelar obra", danger: true
  });
  if (!ok) return;
  await run(bankId, "Obra cancelada", "cancelWork", { kind: dataset.kind, workId: dataset.workId });
}

async function skeletons(bankId) {
  await act(bankId, "Esqueletos descobertos", (b, c) => skeletonsDiscovered(b, c));
}

/* ---------------------------------- Cofre e Defesas ---------------------------------- */

async function addItemOp(bankId) {
  const html = field("Nome", textInput("name", "", "ex.: Rubi lapidado"))
    + field("Valor (po)", numInput("value", { value: 0 }), "Gemas e objetos do fundador ficam fora do limite de capacidade do cofre (como o ouro dele).");
  const r = await formDialog({ title: "Guardar gema ou objeto", html, okLabel: "Guardar", okIcon: "fa-solid fa-gem" });
  if (!r) return;
  await run(bankId, "Cofre", "addItem", { name: str(r.name), value: num(r.value) });
}

async function removeItemOp(bankId, dataset) {
  const bank = bankOf(bankId);
  const item = bank?.funds.items.find((i) => i.id === dataset.itemId);
  if (!item) return;
  const ok = await confirmDialog({ title: "Retirar do cofre", html: para(`Retirar <strong>${esc(item.name)}</strong> (${fmtPo(item.value)}) do cofre?`), yesLabel: "Retirar" });
  if (ok) await run(bankId, "Cofre", "removeItem", { itemId: item.id });
}

async function changeVault(bankId) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const ctx = makeCtx();
  const cat = ctx.catalog;
  const credit = vaultCredit(bank, ctx);
  const rows = cat.materialOrder.flatMap((m) => cat.sizeOrder.map((s) => {
    const mat = cat.materials[m];
    const size = cat.sizes[s];
    const g = cat.vaultGrid[m][s];
    const current = bank.vault.material === m && bank.vault.size === s;
    let q = null;
    try {
      q = current ? null : vaultQuote(bank, { material: m, size: s }, ctx);
    } catch {
      q = null;
    }
    const kinds = { upgrade: "ampliar (mantém encantamentos)", downgrade: "reduzir", "material-change": "trocar material (perde encantamentos)", "accept-included": "carvalho do nível (grátis)" };
    return {
      value: `${m}|${s}`, current,
      name: `${size.name} de ${mat.name.toLowerCase()}`, ac: mat.ac, hp: g.hp,
      cost: q ? fmtPo(q.cost) : fmtPo(g.cost), costValue: q ? q.cost : g.cost,
      fullPrice: q && q.cost !== g.cost ? fmtPo(g.cost) : null,
      credit: q?.credit > 0 ? fmtPo(q.credit) : null,
      kind: q ? kinds[q.kind] ?? q.kind : "",
      fits: q ? q.fits : true,
      disabled: current || (q && !q.fits),
      capacity: fmtPo(size.capacity ?? Infinity), security: signed(mat.security),
      rests: q?.kind === "accept-included" ? 0 : mat.buildRests, notes: mat.text
    };
  }));
  const contents = vaultContents(bank, ctx);
  const data = {
    rows, current: vaultStats(bank, ctx).name, pay: paySelect(bank), credit,
    limited: fmtPo(contents.limited)
  };
  const extraButtons = credit
    ? [{ action: "acceptIncluded", label: `Aceitar o carvalho do nível (${credit.sizeName}, grátis)`, icon: "fa-solid fa-tree", type: "button" }]
    : [];
  const r = await formDialog({
    title: "Trocar cofre", template: "dialogs/vault-change", data, okLabel: "Encomendar cofre", okIcon: "fa-solid fa-vault",
    width: 1000, extraButtons, classes: ["cb-vault-change-dialog"]
  });
  if (r === "acceptIncluded") return acceptIncludedOp(bankId);
  if (!r?.vault) return;
  const [material, size] = String(r.vault).split("|");
  await run(bankId, "Troca de cofre", "buyVault", { material, size, source: sourceOf(r) });
}

/** Aceitar o cofre de carvalho incluso no nível (D-300, D-322): grátis e na hora. */
async function acceptIncludedOp(bankId) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const ctx = makeCtx();
  const credit = vaultCredit(bank, ctx);
  if (!credit) return ui.notifications.warn("O banco não tem crédito de cofre de carvalho incluso no nível.");
  const sameMaterial = bank.vault.material === ctx.catalog.vaultRules.startingVault.material;
  const ok = await confirmDialog({
    title: "Aceitar o carvalho do nível",
    html: para(`Trocar o cofre atual (${esc(vaultStats(bank, ctx).name)}) pelo <strong>${esc(credit.sizeName)} de carvalho reforçado</strong> incluso no nível, sem custo e na hora.`)
      + (sameMaterial ? "" : para("O material muda: <strong>todos os encantamentos do cofre atual se perdem</strong>.", "cb-negative")),
    yesLabel: "Aceitar o carvalho"
  });
  if (ok) await run(bankId, "Cofre incluso no nível", "acceptIncludedVault");
}

/** Reparo de uma defesa inutilizada pela Sabotagem grave (metade do custo, 1 descanso — D-315). */
async function repairDefenseOp(bankId, dataset) {
  const bank = bankOf(bankId);
  const ctx = makeCtx();
  const def = ctx.catalog.defenses[dataset.defenseId];
  if (!bank || !def) return;
  const rule = ctx.catalog.complications.sabotagem.severities.grave.effects.disableDefense;
  const cost = roundPo(def.cost * rule.repairCostFraction);
  const html = para(`Reparar <strong>${esc(def.name)}</strong>, inutilizada pela Sabotagem: ${fmtPo(cost)} (metade do custo), pronta em ${rule.repairRests} descanso longo. Até lá ela não soma Segurança.`)
    + paySelect(bank);
  const r = await formDialog({ title: "Reparar defesa", html, okLabel: "Reparar", okIcon: "fa-solid fa-screwdriver-wrench", classes: ["cb-repair-dialog"] });
  if (!r) return;
  await run(bankId, "Reparo de defesa", "repairDefense", { defenseId: def.id, source: sourceOf(r) });
}

async function buyEnchantmentOp(bankId, dataset) {
  const bank = bankOf(bankId);
  const def = makeCtx().catalog.enchantments[dataset.enchantmentId];
  if (!bank || !def) return;
  const html = para(`<strong>${esc(def.name)}</strong> — ${esc(def.text)}. Custo ${fmtPo(def.cost)}, obra de ${def.buildRests} descansos. Trocar de cofre perde os encantamentos.`) + paySelect(bank);
  const r = await formDialog({ title: "Encantar o cofre", html, okLabel: "Encomendar", okIcon: "fa-solid fa-wand-sparkles" });
  if (!r) return;
  await run(bankId, "Encantamento", "buyEnchantment", { enchantmentId: def.id, source: sourceOf(r) });
}

async function freeEnchantment(bankId, dataset) {
  const cat = makeCtx().catalog;
  const opts = Object.values(cat.enchantments).map((e) => ({ value: e.id, label: `${e.name} — ${e.text}` }));
  const r = await formDialog({ title: "Encantamento do arquimago", html: field("Encantamento grátis", select("enchantmentId", opts)), okLabel: "Encantar" });
  if (!r) return;
  await run(bankId, "Encantamento do arquimago", "freeEnchantment", { enchantmentId: r.enchantmentId, clientId: dataset.clientId });
}

async function buyDefenseOp(bankId, dataset) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const q = defenseQuote(bank, dataset.defenseId, makeCtx());
  if (!q.ok) return ui.notifications.warn(q.reason);
  const d = q.defense;
  const html = para(`<strong>${esc(d.name)}</strong>: Segurança ${signed(d.security)}, ${fmtPo(d.cost)}, obra de ${d.buildRests} descanso(s). ${esc(d.note ?? "")}`)
    + (q.replaces ? para(`Ao ficar pronta, substitui a fechadura atual (só uma por vez).`, "cb-callout") : "") + paySelect(bank);
  const r = await formDialog({ title: "Comprar defesa", html, okLabel: "Comprar", okIcon: "fa-solid fa-shield-halved", classes: ["cb-defense-dialog"] });
  if (!r) return;
  await run(bankId, "Defesa", "buyDefense", { defenseId: d.id, source: sourceOf(r) });
}

async function removeDefenseOp(bankId, dataset) {
  const ok = await confirmDialog({ title: "Remover defesa", html: para("A defesa foi destruída ou desmontada? Não há reembolso."), yesLabel: "Remover", danger: true });
  if (ok) await act(bankId, "Defesa", (b, c) => removeDefense(b, dataset.defenseId, c));
}

async function damageVaultOp(bankId) {
  const cat = makeCtx().catalog;
  const types = Object.values(cat.damageTypes).map((d) => ({ value: d.id, label: d.name }));
  const html = field("Dano (acerto normal)", numInput("amount", { value: 0 }))
    + field("Tipo", select("type", types))
    + field("Acerto crítico", `<input type="checkbox" name="critical">`)
    + field("Dano extra do crítico", numInput("criticalBonus", { value: 0 }));
  const r = await formDialog({ title: "Dano ao cofre", html, okLabel: "Aplicar dano", okIcon: "fa-solid fa-hammer" });
  if (!r) return;
  await act(bankId, "Dano ao cofre", (b, c) => damageVault(b, num(r.amount), r.type, { critical: r.critical === true, criticalBonus: num(r.criticalBonus) }, c));
}

async function repairVaultOp(bankId) {
  const html = field("PV recuperados", numInput("amount", { value: "" }), "Vazio = conserto total (custo a critério do Mestre).");
  const r = await formDialog({ title: "Consertar cofre", html, okLabel: "Consertar", okIcon: "fa-solid fa-screwdriver-wrench" });
  if (!r) return;
  const amount = r.amount === null || r.amount === "" || r.amount === undefined ? undefined : num(r.amount);
  await act(bankId, "Cofre", (b, c) => repairVault(b, amount, c));
}

/* ---------------------------------- Negócios ---------------------------------- */

async function toggleOffer(bankId, dataset) {
  await act(bankId, "Negócios", (b, c) => setOffer(b, dataset.businessId, !b.offers.includes(dataset.businessId), c), { card: false });
}

async function toggleDishonest(bankId, dataset) {
  await act(bankId, "Negócios", (b, c) => setDishonest(b, dataset.businessId, !b.dishonest.includes(dataset.businessId), c), { card: false });
}

async function chooseBusiness(bank, ctx) {
  const list = availableBusinesses(bank, ctx).filter((b) => b.offered && b.canStart);
  if (list.length === 0) {
    ui.notifications.warn(t("ui.noOffers"));
    return null;
  }
  const opts = list.map((b) => ({ value: b.id, label: `${b.name} — risco ${ctx.catalog.risks[b.risk].name}, CD ${b.dc} (${checkLabel(b.skill, b.ability)}), capital ${fmtPo(b.capital)}, lucro ${fmtPo(b.profit)}` }));
  const r = await formDialog({ title: "Iniciar negócio", html: field("Negócio em oferta", select("businessId", opts)), okLabel: "Continuar", okIcon: "fa-solid fa-arrow-right" });
  return r?.businessId ?? null;
}

async function startBusinessOp(bankId, dataset) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const ctx = makeCtx();
  const businessId = dataset.businessId || (await chooseBusiness(bank, ctx));
  if (!businessId) return;
  const def = ctx.catalog.businesses[businessId];
  if (!def) return;
  const avail = (() => {
    try {
      return depositCapitalAvailable(bank, ctx);
    } catch {
      return { city: 0, clients: {}, total: 0, blocked: [] };
    }
  })();
  const founderActor = game.actors.get(bank.founderActorId);
  // D-289: ouro inteiro da ficha do fundador que pode completar o pagamento.
  const sheetGoldOf = () => {
    const a = game.actors.get(bank.founderActorId);
    return a ? Math.floor(actorGold(a)) : 0;
  };
  const data = {
    def, risk: ctx.catalog.risks[def.risk].name, capital: fmtPo(def.capital), profit: fmtPo(def.profit),
    // Jogador: a aprovação é pedida ao Mestre na hora (D-415); a caixa só aparece para o Mestre.
    needsApproval: isGM() && availableBusinesses(bank, ctx).find((b) => b.id === businessId)?.needsApproval,
    cityMax: Math.min(avail.city ?? 0, def.capital),
    clients: bank.clients.map((cl) => ({ id: cl.id, name: cl.name, max: Math.min(avail.clients?.[cl.id] ?? 0, def.capital) })).filter((c) => c.max > 0),
    blocked: (avail.blocked ?? []).map((b) => b.text ?? b).join(" "),
    sheetGold: founderActor ? fmtPo(actorGold(founderActor)) : null,
    founderName: founderActor?.name ?? bank.founderName
  };
  const readCapital = (f) => {
    const clients = {};
    for (const c of data.clients) {
      const v = num(f.elements[`client-${c.id}`]?.value);
      if (v > 0) clients[c.id] = v;
    }
    return { city: num(f.elements.city?.value), clients };
  };
  const r = await formDialog({
    title: `Iniciar negócio — ${def.name}`, template: "dialogs/start-business", data, okLabel: "Iniciar negócio", okIcon: "fa-solid fa-handshake",
    width: 560, classes: ["cb-start-dialog"],
    onRender: (root) => {
      const form = root.querySelector("form");
      const out = form.querySelector(".cb-quote");
      const update = () => {
        try {
          const useSheet = form.elements.topUp?.checked === true;
          const q = startQuote(bankOf(bankId), { businessId, capitalFromDeposits: readCapital(form), sheetGold: useSheet ? sheetGoldOf() : 0 }, ctx);
          const short = Math.max(0, q.total - q.available);
          out.innerHTML = `Capital ${fmtPo(q.capital)} = depósitos ${fmtPo(q.fromDeposits)} + fundador <strong>${fmtPo(q.founderPart)}</strong>. `
            + `Folha: <strong>${fmtPo(q.payroll)}</strong>. Total do fundador: <strong>${fmtPo(q.total)}</strong> `
            + `(${fmtPo(q.fromVault)} do cofre` + (q.fromSheet > 0 ? ` + ${fmtPo(q.fromSheet)} da ficha` : "") + ")."
            + (short > 0 ? `<br><span class="cb-negative">Faltam ${fmtPo(short)}${useSheet ? "" : ' — marque "completar com a ficha"'}.</span>` : "");
          form.dataset.short = String(short);
        } catch (err) {
          out.innerHTML = `<span class="cb-negative">${esc(err.message)}</span>`;
        }
      };
      form.addEventListener("input", update);
      form.addEventListener("change", update);
      update();
    }
  });
  if (!r) return;
  const capitalFromDeposits = { city: num(r.city), clients: {} };
  for (const c of data.clients) if (num(r[`client-${c.id}`]) > 0) capitalFromDeposits.clients[c.id] = num(r[`client-${c.id}`]);
  await run(bankId, `Negócio: ${def.name}`, "startBusiness", {
    businessId, capitalFromDeposits, topUp: r.topUp === true, gmApproved: r.gmApproved === true
  });
}

async function cancelBusinessOp(bankId, dataset) {
  const bank = bankOf(bankId);
  const entry = bank?.businesses.find((b) => b.id === dataset.entryId);
  if (!entry) return;
  const ok = await confirmDialog({
    title: "Cancelar negócio",
    html: para(`Cancelar <strong>${esc(entry.name)}</strong>? O capital volta menos as perdas acumuladas (${fmtPo(entry.losses?.accrued ?? 0)}), sem lucro.`),
    yesLabel: "Cancelar negócio", danger: true
  });
  if (ok) await act(bankId, "Negócio cancelado", (b, c) => cancelBusiness(b, entry.id, { reason: "Cancelado pelo Mestre" }, c));
}

/**
 * Criar (sem dataset.businessId) ou editar (com ele) um negócio personalizado — B1/B2. Todas as 18 perícias e o
 * atributo do teste (padrão da perícia ao trocar; prévia "Atributo (Perícia)"). Editar não mexe nos negócios já
 * em andamento (D-382).
 */
async function customBusiness(bankId, dataset = {}) {
  const cat = makeCtx().catalog;
  const editId = dataset.businessId || null;
  const old = editId ? (customItems().businesses ?? []).find((x) => x.id === editId) : null;
  if (editId && !old) return ui.notifications.warn("Só negócios personalizados podem ser editados.");
  const d = old ?? { name: "", level: 1, risk: "baixo", capital: 500, dc: 12, progress: 3, profit: 300, skill: "inv" };
  const ability = d.ability ?? cat.skills[d.skill]?.ability ?? "int";
  const skillOpts = Object.values(cat.skills).map((x) => ({ value: x.id, label: `${x.name} (padrão: ${cat.abilities[x.ability].name})` }));
  const abilityOpts = Object.values(cat.abilities).map((a) => ({ value: a.id, label: a.name }));
  const html = para(editId
    ? "Editar negócio personalizado. Negócios dele já em andamento continuam com os dados de quando começaram."
    : "Negócio criado pelo Mestre (D-31). Fica no catálogo do nível escolhido.", "cb-muted")
    + field("Nome", textInput("name", d.name))
    + field("Nível", select("level", [1, 2, 3].map((l) => ({ value: String(l), label: cat.levels[l].name })), String(d.level)))
    + field("Risco", select("risk", Object.values(cat.risks).map((x) => ({ value: x.id, label: x.name })), d.risk))
    + field("Capital (po)", numInput("capital", { value: d.capital }))
    + field("CD", numInput("dc", { value: d.dc }))
    + field("Progresso necessário", numInput("progress", { value: d.progress, min: 1 }))
    + field("Lucro (po)", numInput("profit", { value: d.profit }))
    + field("Perícia", select("skill", skillOpts, d.skill))
    + field("Atributo do teste", select("ability", abilityOpts, ability), "Ao trocar a perícia, o atributo volta ao padrão dela; depois pode escolher outro.")
    + `<p class="cb-check-preview">Teste: <strong>${esc(checkLabel(d.skill, ability))}</strong></p>`;
  const r = await formDialog({
    title: editId ? `Editar negócio — ${d.name}` : "Negócio personalizado", html,
    okLabel: editId ? "Salvar" : "Criar", okIcon: editId ? "fa-solid fa-floppy-disk" : "fa-solid fa-plus",
    classes: ["cb-custom-business-dialog"],
    onRender: (root) => {
      const form = root.querySelector("form");
      const out = root.querySelector(".cb-check-preview strong");
      const show = () => { out.textContent = checkLabel(form.elements.skill.value, form.elements.ability.value); };
      form.elements.skill.addEventListener("change", () => {
        form.elements.ability.value = cat.skills[form.elements.skill.value].ability;
        show();
      });
      form.elements.ability.addEventListener("change", show);
    }
  });
  if (!r) return;
  const item = {
    name: String(r.name ?? "").trim(), level: num(r.level, 1), risk: r.risk, capital: num(r.capital), dc: num(r.dc),
    progress: Math.max(1, Math.round(num(r.progress, 1))), profit: num(r.profit), skill: r.skill, ability: r.ability
  };
  try {
    const custom = customItems();
    let id = editId;
    if (!id) {
      const used = [
        ...Object.keys(cat.businesses), ...(custom.businesses ?? []).map((x) => x.id),
        ...Object.values(storage.getBanks()).flatMap((b) => (b.businesses ?? []).map((e) => e.businessId))
      ];
      id = uniqueId(used, `personalizado-${storage.slugify(item.name)}`);
    }
    const out = upsertCustomBusiness(custom, { ...(old ?? {}), ...item, id });
    await game.settings.set(MODULE_ID, "custom", out.custom);
    ui.notifications.info(editId ? `Negócio personalizado salvo: ${out.item.name} — ${out.item.skillText}.`
      : `Negócio personalizado criado: ${out.item.name} — ${out.item.skillText}.`);
  } catch (err) {
    showError(err);
  }
}

/**
 * Exclui um negócio personalizado (B2): confirmação; se estiver em andamento em algum banco, um segundo aviso
 * lista os bancos. Os em andamento continuam até o fim com os dados da entrada (D-382/D-383).
 */
async function deleteCustomBusiness(bankId, dataset = {}) {
  const id = dataset.businessId;
  const custom = customItems();
  const def = (custom.businesses ?? []).find((x) => x.id === id);
  if (!def) return ui.notifications.warn("Negócios das regras do livro não podem ser excluídos.");
  const ok = await confirmDialog({
    title: "Excluir negócio personalizado",
    html: para(`Excluir <strong>${esc(def.name)}</strong>? Ele sai do catálogo de todos os bancos. Isto não pode ser desfeito.`),
    yesLabel: "Excluir", danger: true
  });
  if (!ok) return;
  const banks = storage.getBanks();
  const usage = customBusinessUsage(banks, id);
  if (usage.length) {
    const list = usage.map((u) => `<li><strong>${esc(u.bankName)}</strong> — progresso ${u.progress}/${u.required}</li>`).join("");
    const sure = await confirmDialog({
      title: "Negócio em andamento",
      html: para(`<strong>${esc(def.name)}</strong> está em andamento em:`, "cb-negative") + `<ul class="cb-in-use">${list}</ul>`
        + para("Se excluir, ele sai do catálogo, mas os negócios em andamento continuam até o fim com os dados de quando começaram (CD, perícia, atributo, capital, lucro e progresso). Excluir mesmo assim?"),
      yesLabel: "Excluir mesmo assim", danger: true
    });
    if (!sure) return;
  }
  try {
    await game.settings.set(MODULE_ID, "custom", removeCustomBusiness(custom, id));
    for (const bank of Object.values(banks)) {
      if (!bank.offers.includes(id) && !bank.dishonest.includes(id)) continue;
      await storage.saveBank({ ...bank, offers: bank.offers.filter((x) => x !== id), dishonest: bank.dishonest.filter((x) => x !== id) });
    }
    ui.notifications.info(`Negócio personalizado excluído: ${def.name}.`);
  } catch (err) {
    showError(err);
  }
}

/* ---------------------------------- Clientes ---------------------------------- */

async function presentClient(bankId, dataset) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const ctx = makeCtx();
  const def = ctx.catalog.clients[dataset.clientId];
  if (!def) return;
  const blockers = clientAcceptBlockers(bank, def.id, ctx);
  let html = para(`<strong>${esc(def.name)}</strong> quer ser cliente: depósito ${esc(def.depositText ?? fmtPo(def.deposit))}, renda ${fmtPo(def.income)} a cada 7 descansos.`)
    + para(esc(def.text ?? ""), "cb-callout");
  if (def.effects?.itemDeposit) html += field("Nome do item sob custódia", textInput("itemName", def.depositText ?? ""));
  if (def.effects?.returnByDate) html += field("Descanso da devolução", numInput("returnAtRest", { value: "" }), `Descanso atual: ${bank.clock.rest}. Pode informar depois.`);
  if (blockers.length) html += para(esc(blockers.map((b) => b.text).join(" ")), "cb-negative");
  const r = await formDialog({
    title: "Cliente especial", html, okLabel: "Aceitar", okIcon: "fa-solid fa-handshake",
    extraButtons: [{ action: "decline", label: "Recusar", icon: "fa-solid fa-ban", type: "button" }],
    classes: ["cb-client-dialog"]
  });
  if (r === "decline") return act(bankId, "Cliente recusado", (b, c) => declineClient(b, def.id, c));
  if (!r) return;
  const opts = {};
  if (def.effects?.itemDeposit && String(r.itemName ?? "").trim()) opts.itemName = String(r.itemName).trim();
  if (def.effects?.returnByDate && r.returnAtRest !== "" && r.returnAtRest !== null && r.returnAtRest !== undefined) opts.returnAtRest = Math.round(num(r.returnAtRest));
  await act(bankId, "Cliente especial", (b, c) => acceptClient(b, def.id, c, opts));
}

async function removeClientOp(bankId, dataset) {
  const bank = bankOf(bankId);
  const entry = bank?.clients.find((c) => c.id === dataset.entryId);
  if (!entry) return;
  const ok = await confirmDialog({
    title: "Cliente sai do banco",
    html: para(`${esc(entry.name)} sai do banco: o que está no cofre (${fmtPo(entry.amount ?? 0)}) volta ao dono.`),
    yesLabel: "Confirmar saída", danger: true
  });
  if (ok) await act(bankId, "Cliente", (b, c) => removeClient(b, entry.id, { reason: "Decisão do Mestre" }, c));
}

async function ownerWithdrawOp(bankId, dataset) {
  const ok = await confirmDialog({ title: "Saque sem aviso", html: para("O dono saca tudo, sem aviso. Confirmar?"), yesLabel: "Sacar tudo", danger: true });
  if (ok) await act(bankId, "Cliente", (b, c) => ownerWithdraw(b, dataset.entryId, c));
}

async function setReturnDate(bankId, dataset) {
  const bank = bankOf(bankId);
  const entry = bank?.clients.find((c) => c.id === dataset.entryId);
  if (!entry) return;
  const html = field("Descanso da devolução", numInput("rest", { value: entry.returnAtRest ?? "" }), `Descanso atual: ${bank.clock.rest}. Vazio = sem data.`);
  const r = await formDialog({ title: "Data da devolução", html, okLabel: "Salvar" });
  if (!r) return;
  const rest = r.rest === "" || r.rest === null || r.rest === undefined ? null : Math.round(num(r.rest));
  await act(bankId, "Cliente", (b, c) => setClientReturnDate(b, entry.id, rest, c), { card: false });
}

async function usePerk(bankId, dataset) {
  const bank = bankOf(bankId);
  if (!bank) return;
  let businessId;
  if (dataset.perk === PERKS.DOCK_FAVOR) {
    const ctx = makeCtx();
    const opts = bank.businesses.filter((b) => clientPerks(bank, ctx, { businessId: b.id }).some((p) =>
      p.entryId === dataset.entryId && p.perk === PERKS.DOCK_FAVOR && p.available && !p.queued
    )).map((b) => ({ value: b.id, label: b.name }));
    if (!opts.length) return ui.notifications.warn("Não há negócio em andamento com favor da doca disponível.");
    const r = await formDialog({
      title: "Favor da doca", html: field("Negócio que recebe +2 no próximo teste", select("businessId", opts)), okLabel: "Preparar favor"
    });
    if (!r) return;
    businessId = r.businessId;
  }
  await run(bankId, "Particularidade de cliente", "usePerk", { entryId: dataset.entryId, perk: dataset.perk, businessId });
}

async function customClient(bankId) {
  const cat = makeCtx().catalog;
  const html = para("Cliente criado pelo Mestre (D-31). Particularidades ficam como texto (lembrete).", "cb-muted")
    + field("Nome", textInput("name"))
    + field("Nível", select("level", [1, 2, 3].map((l) => ({ value: String(l), label: cat.levels[l].name }))))
    + field("Depósito (po)", numInput("deposit", { value: 1000 }))
    + field("Renda a cada 7 descansos (po)", numInput("income", { value: 30 }))
    + field("Particularidade", textInput("text"));
  const r = await formDialog({ title: "Cliente personalizado", html, okLabel: "Criar", okIcon: "fa-solid fa-plus" });
  if (!r) return;
  try {
    await saveCustom("clients", { name: String(r.name ?? "").trim(), level: num(r.level, 1), deposit: num(r.deposit), income: num(r.income), text: String(r.text ?? "") });
    ui.notifications.info("Cliente personalizado criado.");
  } catch (err) {
    showError(err);
  }
}

/* ---------------------------------- Módulos ---------------------------------- */

async function buyModuleOp(bankId, dataset) {
  const bank = bankOf(bankId);
  const m = makeCtx().catalog.modules[dataset.moduleId];
  if (!bank || !m) return;
  let html = para(`<strong>${esc(m.name)}</strong> (contra ${esc(m.againstText)}): ${esc(m.text)}`)
    + para(`Custo ${fmtPo(m.cost)}, obra de ${m.buildRests} descansos.`);
  if (m.item) {
    const item = `${m.item}${m.consumesItem ? " (será consumido)" : ""}`;
    html += isGM()
      ? field(`O fundador tem o item exigido: ${item}`, '<input type="checkbox" name="itemConfirmed">')
      : para(`O Mestre vai confirmar o item exigido: ${esc(item)}.`, "cb-callout");
  }
  html += paySelect(bank);
  const r = await formDialog({ title: "Comprar módulo", html, okLabel: "Comprar", okIcon: "fa-solid fa-puzzle-piece" });
  if (!r) return;
  await run(bankId, "Módulo", "buyModule", { moduleId: m.id, source: sourceOf(r), itemConfirmed: r.itemConfirmed === true });
}

/* ---------------------------------- Corretor de Clientes (G03) ---------------------------------- */

async function clientBroker(bankId) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const ctx = makeCtx();
  const st = clientBrokerStatus(bank, ctx);
  if (!st.available) return ui.notifications.warn(st.blockers.map((b) => b.text).join(" ") || "Corretor de Clientes indisponível.");
  const opts = st.levels.filter((l) => l.candidates > 0).map((l) => ({
    value: String(l.level), label: `Nível ${l.level} (${ctx.catalog.levels[l.level]?.name ?? ""}) — ${l.candidates} cliente(s) possível(is), d${l.die}`
  }));
  if (!opts.length) return ui.notifications.warn("Nenhum cliente cabe no cofre em nenhum nível.");
  const html = para("O Corretor sorteia um cliente especial do nível escolhido que caiba no cofre. Recusar não tem custo, mas o módulo só volta depois de 7 descansos longos.")
    + field("Nível do cliente", select("level", opts, opts[opts.length - 1].value));
  const r = await formDialog({ title: "Corretor de Clientes", html, okLabel: "Sortear", okIcon: "fa-solid fa-dice", classes: ["cb-broker-dialog"] });
  if (!r) return;
  await run(bankId, "Corretor de Clientes", "clientBroker", { level: num(r.level, 1) });
}

/* ---------------------------------- Casos (G05) — só do Mestre ---------------------------------- */

/** Bônus do fundador em Investigação e Intuição, lidos da ficha (null sem ficha). */
export function founderInvestigationBonus(bank) {
  const actor = game.actors.get(bank.founderActorId);
  if (!actor) return null;
  const out = {};
  for (const skill of ["inv", "ins"]) {
    try {
      out[skill] = founderSkillBonus(actor, skill);
    } catch {
      /* ficha sem a perícia */
    }
  }
  return out;
}

const suspectOptions = (view) => view.suspects.filter((x) => x.status === "suspect").map((x) => ({ value: x.staffId, label: x.name }));

async function investigateCase(bankId, dataset) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const ctx = makeCtx();
  const view = caseView(bank, dataset.caseId, {}, ctx);
  const fb = founderInvestigationBonus(bank) ?? {};
  const room = interrogationRoomStatus(bank, ctx);
  const manual = manualBonuses(bank, { target: "investigation", active: true });
  const skillOpts = [
    { value: "inv", label: `Inteligência (Investigação) ${fb.inv === undefined ? "— sem ficha" : signed(fb.inv)}` },
    { value: "ins", label: `Sabedoria (Intuição) ${fb.ins === undefined ? "— sem ficha" : signed(fb.ins)}` }
  ];
  const html = para(`<strong>${esc(view.name)}</strong> — o fundador dedica este descanso longo à investigação (um teste por descanso; ele ainda pode testar negócios). CD ${investigationDc(bank, ctx)}.`)
    + field("Perícia", select("skill", skillOpts, (fb.ins ?? -99) > (fb.inv ?? -99) ? "ins" : "inv"))
    + (isGM() ? field("Bônus (da ficha; pode corrigir)", numInput("bonus", { value: "", min: -20 }), "Vazio = o valor da ficha.") : "")
    + (room.installed ? field("Usar a Sala de Interrogatórios (vantagem)", `<input type="checkbox" name="room" ${room.available ? "" : "disabled"}>`, room.available ? "Gasta o uso do módulo (1× a cada 7 descansos)." : "Em recarga.") : "")
    + (view.nextAdvantage ? para("Eco “Uma pista”: este teste tem vantagem.", "cb-callout") : "")
    + (manual.length ? para(`⚑ Bônus manuais do Mestre ativos em investigação: ${esc(manual.map((b) => b.name).join(", "))}.`, "cb-manual-note") : "");
  const r = await formDialog({ title: "Investigar", html, okLabel: "Rolar investigação", okIcon: "fa-solid fa-magnifying-glass", classes: ["cb-investigate-dialog"] });
  if (!r) return;
  const skill = r.skill === "ins" ? "ins" : "inv";
  const typed = r.bonus === "" || r.bonus === null || r.bonus === undefined ? null : num(r.bonus);
  const founderBonus = typed ?? fb[skill];
  if (typeof founderBonus !== "number") return ui.notifications.warn("A ficha do fundador não foi encontrada: digite o bônus.");
  // O resultado secreto (revelar um inocente) é decisão do Mestre: a pendência aparece no navegador dele.
  await run(bankId, "Investigação", "investigate", { caseId: dataset.caseId, skill, founderBonus, useInterrogationRoom: r.room === true });
}

async function accuseSuspect(bankId, dataset) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const view = caseView(bank, dataset.caseId, {}, makeCtx());
  const html = para(`Acusar sem investigar: o acusado deixa o banco (a vaga fica aberta) e ocorre uma <strong>Revolta da equipe leve</strong>. Se for o culpado, ele é preso e o fundador recupera metade da perda.`)
    + field("Acusado", select("staffId", suspectOptions(view)));
  const r = await formDialog({ title: `Acusar — ${view.name}`, html, okLabel: "Acusar", okIcon: "fa-solid fa-gavel", classes: ["cb-accuse-dialog"] });
  if (!r?.staffId) return;
  await run(bankId, "Acusação", "accuse", { caseId: dataset.caseId, staffId: r.staffId });
}

async function askOracleOp(bankId, dataset) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const ctx = makeCtx();
  const view = caseView(bank, dataset.caseId, {}, ctx);
  const oracle = caseOptions(bank, dataset.caseId, ctx).oracle.find((o) => o.available);
  if (!oracle) return ui.notifications.warn("O Oráculo não pode responder agora.");
  const html = para(`${esc(oracle.name)} responde, com a verdade, se UM suspeito é o culpado (uma pergunta por caso; visões 1× a cada 15 descansos).`)
    + field("Perguntar sobre", select("staffId", suspectOptions(view)));
  const r = await formDialog({ title: "Perguntar ao Oráculo", html, okLabel: "Perguntar", okIcon: "fa-solid fa-eye", classes: ["cb-oracle-dialog"] });
  if (!r?.staffId) return;
  const out = await run(bankId, "Oráculo", "askOracle", { caseId: dataset.caseId, staffId: r.staffId, oracleId: oracle.staffId });
  const text = out?.events?.find((e) => e.type === "case-oracle")?.text;
  if (text) ui.notifications.info(esc(text), { permanent: true });
}

async function doppelgangerOp(bankId, dataset) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const ctx = makeCtx();
  const d = caseOptions(bank, dataset.caseId, ctx).doppelganger.find((x) => x.available);
  if (!d) return ui.notifications.warn("O Doppelgänger não pode agir neste caso agora.");
  const ok = await confirmDialog({
    title: "Doppelgänger",
    html: para(`${esc(d.name)} descarta um suspeito inocente (uma vez por caso). Você escolhe qual, em segredo.`),
    yesLabel: "Descartar um inocente"
  });
  if (ok) await act(bankId, "Doppelgänger", (b, c) => useDoppelganger(b, { caseId: dataset.caseId, doppelgangerId: d.staffId }, c));
}

async function watchSuspectOp(bankId, dataset) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const ctx = makeCtx();
  const view = caseView(bank, dataset.caseId, {}, ctx);
  const sentinel = caseOptions(bank, dataset.caseId, ctx).sentinels[0];
  if (!sentinel) return ui.notifications.warn("Não há Sentinela de olhos múltiplos na equipe.");
  const opts = [{ value: "", label: "Ninguém (parar de vigiar neste caso)" }, ...suspectOptions(view)];
  const html = para(`${esc(sentinel.name)} vigia UM suspeito por vez (entre todos os casos): o vigiado não foge e não pede demissão no eco.`)
    + field("Vigiar", select("staffId", opts, view.watch?.staffId ?? ""));
  const r = await formDialog({ title: "Vigiar suspeito", html, okLabel: "Salvar", okIcon: "fa-solid fa-eye", classes: ["cb-watch-dialog"] });
  if (!r) return;
  await run(bankId, "Sentinela", "watchSuspect", { caseId: dataset.caseId, staffId: r.staffId || null, sentinelId: sentinel.staffId });
}

async function closeCaseOp(bankId, dataset) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const view = caseView(bank, dataset.caseId, {}, makeCtx());
  const ok = await confirmDialog({
    title: "Encerrar caso",
    html: para(`Encerrar <strong>${esc(view.name)}</strong> sem recuperação? Os suspeitos deixam de ser suspeitos.`),
    yesLabel: "Encerrar", danger: true
  });
  if (ok) await act(bankId, "Caso encerrado", (b, c) => closeCase(b, dataset.caseId, { outcome: "dropped" }, c));
}

async function arrestSuspect(bankId, dataset) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const view = caseView(bank, dataset.caseId, {}, makeCtx());
  const recapture = view.outcome === "fled";
  const confirmText = recapture
    ? `Confirmar que o fugitivo de <strong>${esc(view.name)}</strong> foi recapturado em aventura?`
    : `Prender o culpado de <strong>${esc(view.name)}</strong>? Ele sai da equipe e o fundador recupera metade da perda.`;
  const ok = await confirmDialog({
    title: recapture ? "Culpado recapturado" : "Prender culpado",
    html: para(confirmText), yesLabel: recapture ? "Registrar recaptura" : "Prender"
  });
  if (ok) await run(bankId, recapture ? "Recaptura do culpado" : "Prisão do culpado", "arrest", { caseId: dataset.caseId });
}

async function setCaseLossOp(bankId, dataset) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const view = caseView(bank, dataset.caseId, {}, makeCtx());
  const r = await formDialog({
    title: "Perda do caso",
    html: para(`${esc(view.name)}: quanto a complicação de origem levou (po)? A recuperação é metade disso.`) + field("Perda (po)", numInput("loss", { value: 0 })),
    okLabel: "Salvar"
  });
  if (!r) return;
  await act(bankId, "Caso", (b) => setCaseLoss(b, dataset.caseId, Math.max(0, Math.round(num(r.loss)))), { card: false });
}

/* ---------------------------------- Ferramentas do Mestre (B4/B5) ---------------------------------- */

/** Data e hora locais para o histórico dos ajustes ("09/12/2026, 21:30:05"). */
export function nowText() {
  return new Date().toLocaleString("pt-BR");
}

/**
 * Ajuste manual de um depósito (B4): soma (data-sign="1") ou subtrai (data-sign="-1") o valor digitado no campo
 * da linha (data-key), sem mexer em fichas; registra data, valor e quem fez.
 */
async function adjustDepositOp(bankId, dataset, app) {
  const root = app?.element;
  const input = root?.querySelector(`input.cb-adjust-input[data-key="${dataset.key}"]`);
  const raw = num(input?.value, 0);
  const amount = Math.abs(raw);
  if (!amount) return ui.notifications.warn("Digite o valor do ajuste (po) no campo da linha.");
  const delta = (dataset.sign === "-1" ? -1 : 1) * amount;
  const note = String(root?.querySelector("input.cb-adjust-note")?.value ?? "").trim();
  const out = await act(bankId, "Ajuste manual de depósito", (b, c) => adjustDeposit(b, {
    kind: dataset.kind, id: dataset.id || undefined, delta, by: game.user?.name ?? "Mestre", at: nowText(), note: note || undefined
  }, c));
  if (out && input?.isConnected) input.value = "";
}

function bonusForm(b = {}) {
  const targets = Object.entries(MANUAL_TARGET_NAMES).map(([value, label]) => ({ value, label }));
  const modes = [{ value: "", label: "Nenhuma" }, { value: "advantage", label: "Vantagem" }, { value: "disadvantage", label: "Desvantagem" }];
  return field("Nome ou motivo", textInput("name", b.name ?? "", "ex.: Bênção do templo"))
    + field("Vale em", select("target", targets, b.target ?? "security"))
    + field("Bônus fixo", numInput("value", { value: b.value ?? 0, min: -20 }), "Pode ser negativo (penalidade). 0 = só vantagem/desvantagem.")
    + field("Vantagem ou desvantagem", select("mode", modes, b.mode ?? ""))
    + field("Ligado", `<input type="checkbox" name="active" ${b.active === false ? "" : "checked"}>`)
    + para("Na Segurança o bônus conta dentro do limite de +10. Aparece no Resumo e nos cartões das rolagens.", "cb-muted");
}

function readBonus(r) {
  return {
    name: String(r.name ?? "").trim(), target: r.target, value: Math.round(num(r.value)),
    mode: r.mode === "advantage" || r.mode === "disadvantage" ? r.mode : null, active: r.active === true
  };
}

async function addManualBonusOp(bankId) {
  const r = await formDialog({ title: "Novo bônus do Mestre", html: bonusForm(), okLabel: "Criar", okIcon: "fa-solid fa-plus", classes: ["cb-bonus-dialog"] });
  if (!r) return;
  await act(bankId, "Bônus do Mestre", (b) => addManualBonus(b, readBonus(r)), { card: false });
}

async function editManualBonusOp(bankId, dataset) {
  const bank = bankOf(bankId);
  const old = bank?.manualBonuses.find((x) => x.id === dataset.bonusId);
  if (!old) return;
  const r = await formDialog({ title: `Editar bônus — ${old.name}`, html: bonusForm(old), okLabel: "Salvar", okIcon: "fa-solid fa-floppy-disk", classes: ["cb-bonus-dialog"] });
  if (!r) return;
  await act(bankId, "Bônus do Mestre", (b) => updateManualBonus(b, old.id, readBonus(r)), { card: false });
}

async function toggleManualBonusOp(bankId, dataset) {
  await act(bankId, "Bônus do Mestre", (b) => {
    const old = b.manualBonuses.find((x) => x.id === dataset.bonusId);
    return updateManualBonus(b, dataset.bonusId, { active: !(old?.active === true) });
  }, { card: false });
}

async function removeManualBonusOp(bankId, dataset) {
  const bank = bankOf(bankId);
  const old = bank?.manualBonuses.find((x) => x.id === dataset.bonusId);
  if (!old) return;
  const ok = await confirmDialog({ title: "Remover bônus", html: para(`Remover o bônus <strong>${esc(old.name)}</strong>?`), yesLabel: "Remover", danger: true });
  if (ok) await act(bankId, "Bônus do Mestre", (b) => removeManualBonus(b, old.id), { card: false });
}

async function editDepositIncomeCap(bankId) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const ctx = makeCtx();
  const min = ctx.catalog.deposits.maxIncomeRate * 100;
  const value = Math.round(incomeRateInfo(bank, ctx).max * 10000) / 100;
  const r = await formDialog({
    title: "Teto de renda dos depósitos da cidade",
    html: field("Teto (%)", numInput("cap", { value, min, step: 0.01 }), `O teto padrão é ${min}%.`),
    okLabel: "Salvar", okIcon: "fa-solid fa-floppy-disk"
  });
  if (!r) return;
  await act(bankId, "Teto de renda", (b, c) => setDepositIncomeCap(b, num(r.cap) / 100, c), { card: false });
}

/* ---------------------------------- Plano do próximo descanso (D-396) ---------------------------------- */

/** Número do descanso a que um plano novo se refere: o descanso parado, ou o próximo. */
function planTarget(bank) {
  return restInProgress(bank)?.rest ?? bank.clock.rest + 1;
}

/**
 * Plano do Mestre para o próximo descanso do banco (ou vazio). O plano vale para UM descanso (`forRest`): depois
 * que ele termina, o plano vence sozinho (não precisa apagar).
 * @param {string} bankId @returns {object}
 */
export function getRestPlan(bankId) {
  if (!isGM()) return {};
  const all = game.settings.get(MODULE_ID, "restPlans");
  const plan = clone(all?.[bankId] ?? {});
  const bank = storage.getBank(bankId);
  if (!bank || plan.forRest !== planTarget(bank)) return {};
  return plan;
}

async function setRestPlan(bankId, plan) {
  const all = clone(game.settings.get(MODULE_ID, "restPlans") ?? {});
  if (plan) all[bankId] = plan;
  else delete all[bankId];
  await game.settings.set(MODULE_ID, "restPlans", all);
  foundry.applications.instances.get(`cb-bank-${bankId}`)?.render();
}

/** Apaga o plano do próximo descanso (as escolhas valem para um descanso só). @param {string} bankId */
export async function clearRestPlan(bankId) {
  if (!game.user?.isGM) return;
  const all = game.settings.get(MODULE_ID, "restPlans") ?? {};
  if (Object.hasOwn(all, bankId)) await setRestPlan(bankId, null);
}

/**
 * Opções do motor do descanso a partir do plano do Mestre (D-396): só negócios ainda em andamento, a investigação
 * só num caso ainda aberto (bônus do fundador lido da ficha AGORA; sem ficha, a investigação é omitida com aviso)
 * e a Sala no teste do investigador só num caso aberto.
 * @param {object} bank @returns {{businessOpts?:object, founderInvestigation?:object, investigatorInterrogationCaseId?:string}}
 */
export function restPlanOptions(bank) {
  const plan = getRestPlan(bank.id);
  const out = {};
  const entries = new Set(bank.businesses.map((b) => b.id));
  const businessOpts = {};
  for (const [id, o] of Object.entries(plan.businessOpts ?? {})) {
    if (!entries.has(id)) continue;
    const opt = {};
    if (o.useSphinxAdvantage === true) opt.useSphinxAdvantage = true;
    if (o.useGuildAdvantage === true) opt.useGuildAdvantage = true;
    if (o.useDockFavor === true || o.useDockFavor === false) opt.useDockFavor = o.useDockFavor;
    if (Object.keys(opt).length) businessOpts[id] = opt;
  }
  if (Object.keys(businessOpts).length) out.businessOpts = businessOpts;
  const open = new Set(openCases(bank).map((k) => k.id));
  const fi = plan.founderInvestigation;
  if (fi && open.has(fi.caseId)) {
    const skill = fi.skill === "ins" ? "ins" : "inv";
    const bonus = typeof fi.founderBonus === "number" ? fi.founderBonus : founderInvestigationBonus(bank)?.[skill];
    if (typeof bonus === "number") {
      out.founderInvestigation = { caseId: fi.caseId, skill, founderBonus: bonus, useInterrogationRoom: fi.useInterrogationRoom === true };
    } else {
      ui.notifications?.warn("Investigação do fundador no descanso: a ficha do fundador não foi encontrada (investigação omitida).");
    }
  }
  if (plan.investigatorInterrogationCaseId && open.has(plan.investigatorInterrogationCaseId)) {
    out.investigatorInterrogationCaseId = plan.investigatorInterrogationCaseId;
  }
  return out;
}

/**
 * Diálogo "Preparar o próximo descanso": por negócio, vantagem da Esfinge, da guilda e favor da doca; investigação
 * do fundador (caso, perícia, Sala) e a Sala no teste do investigador. Grava o plano (setting restPlans).
 * @param {string} bankId @returns {Promise<object|null>} plano gravado ou null (cancelado)
 */
export async function editRestPlan(bankId) {
  const bank = bankOf(bankId);
  if (!bank || !game.user?.isGM) return null;
  const ctx = makeCtx();
  const plan = getRestPlan(bankId);
  const view = restPlanView(bank, plan, ctx);
  const fb = founderInvestigationBonus(bank) ?? {};
  let html = para("Escolhas que valem para o PRÓXIMO descanso longo deste banco (depois dele, o plano é apagado). Opção indisponível na hora é ignorada com um aviso.", "cb-muted");
  if (view.hasBusinesses) {
    html += `<h4>Testes de negócio</h4>`;
    for (const b of view.businesses) {
      let row = `<div class="cb-plan-business" data-entry-id="${esc(b.id)}"><strong>${esc(b.name)}</strong>`;
      if (b.sphinx) row += field(`Vantagem da ${b.sphinx.name}${b.sphinx.available ? "" : " (em recarga)"}`, `<input type="checkbox" name="sphinx-${esc(b.id)}" ${b.sphinx.checked ? "checked" : ""} ${b.sphinx.available ? "" : "disabled"}>`, "Só quando ela (gerente) testa; 1× a cada 7 descansos.");
      if (b.guild) row += field(`Vantagem da guilda (${b.guild.name})${b.guild.available ? "" : " (em recarga)"}`, `<input type="checkbox" name="guild-${esc(b.id)}" ${b.guild.checked ? "checked" : ""} ${b.guild.available ? "" : "disabled"}>`, "1× a cada 15 descansos.");
      if (b.dock) {
        row += field(`Favor da doca (${b.dock.name}, +2)${b.dock.available ? "" : " — já usado neste negócio"}`, select(`dock-${b.id}`, [
          { value: "auto", label: "Automático (só se o +2 aumentar o progresso)" }, { value: "yes", label: "Usar" }, { value: "no", label: "Não usar" }
        ], b.dock.value));
      }
      row += `<p class="cb-negative cb-both-warning${b.both ? "" : " cb-hidden"}">Esfinge e guilda no mesmo teste: vantagem não soma — uma delas será gasta à toa.</p></div>`;
      html += row;
    }
  }
  if (view.cases.length) {
    const caseOpts = [{ value: "", label: "Não investigar" }, ...view.cases.map((k) => ({ value: k.id, label: k.name }))];
    const fi = plan.founderInvestigation ?? {};
    html += `<h4>Investigação do fundador</h4>`
      + field("Caso", select("fiCase", caseOpts, view.founderInvestigation?.caseId ?? ""))
      + field("Perícia", select("fiSkill", [
        { value: "inv", label: `Inteligência (Investigação) ${fb.inv === undefined ? "" : signed(fb.inv)}` },
        { value: "ins", label: `Sabedoria (Intuição) ${fb.ins === undefined ? "" : signed(fb.ins)}` }
      ], fi.skill === "ins" ? "ins" : "inv"), "O bônus é lido da ficha na hora do descanso.");
    if (view.room) {
      html += field("Sala de Interrogatórios no teste do fundador", `<input type="checkbox" name="fiRoom" ${fi.useInterrogationRoom ? "checked" : ""}>`)
        + field("Sala de Interrogatórios no teste do investigador", select("invRoom", [{ value: "", label: "Não usar" }, ...view.cases.map((k) => ({ value: k.id, label: k.name }))], view.investigatorRoomCaseId ?? ""));
    }
  }
  if (!view.hasBusinesses && !view.cases.length) html += para("Nada a preparar: não há negócio com Esfinge/guilda/doca nem caso aberto.", "cb-muted");
  const r = await formDialog({
    title: `Preparar o próximo descanso — ${bank.name}`, html, okLabel: "Salvar plano", okIcon: "fa-solid fa-clipboard-check",
    width: 560, classes: ["cb-rest-plan-dialog"],
    extraButtons: [{ action: "clearPlan", label: "Limpar plano", icon: "fa-solid fa-eraser", type: "button" }],
    onRender: (root) => {
      const form = root.querySelector("form");
      const update = () => {
        for (const box of form.querySelectorAll(".cb-plan-business")) {
          const id = box.dataset.entryId;
          const both = form.elements[`sphinx-${id}`]?.checked && form.elements[`guild-${id}`]?.checked;
          box.querySelector(".cb-both-warning")?.classList.toggle("cb-hidden", !both);
        }
      };
      form.addEventListener("change", update);
      update();
    }
  });
  if (r === "clearPlan") {
    await setRestPlan(bankId, null);
    return {};
  }
  if (!r) return null;
  const next = { businessOpts: {}, founderInvestigation: null, investigatorInterrogationCaseId: null };
  for (const b of view.businesses) {
    const o = {};
    if (r[`sphinx-${b.id}`] === true) o.useSphinxAdvantage = true;
    if (r[`guild-${b.id}`] === true) o.useGuildAdvantage = true;
    if (r[`dock-${b.id}`] === "yes") o.useDockFavor = true;
    if (r[`dock-${b.id}`] === "no") o.useDockFavor = false;
    if (Object.keys(o).length) next.businessOpts[b.id] = o;
  }
  if (r.fiCase) next.founderInvestigation = { caseId: r.fiCase, skill: r.fiSkill === "ins" ? "ins" : "inv", useInterrogationRoom: r.fiRoom === true };
  if (r.invRoom) next.investigatorInterrogationCaseId = r.invRoom;
  next.forRest = planTarget(bankOf(bankId) ?? bank);
  await setRestPlan(bankId, next);
  ui.notifications.info("Plano do próximo descanso salvo.");
  return next;
}

/** Ações por nome (data-action). */
export const OPS = Object.freeze({
  advanceRest, abortRest, postSummary, toggleFounder, upgradeLevel, creditLetter, overdraft,
  repayOverdraft: repayOverdraftOp, repayDebt, transfer, deleteBank, narratedAssault, recoverStolen: recoverDialog,
  hire, hireExtra, hireCustom, promote, renameStaff: renameStaffOp, removeStaff: removeStaffOp, cancelWork, skeletons,
  addItem: addItemOp, removeItem: removeItemOp, changeVault, buyEnchantment: buyEnchantmentOp, freeEnchantment,
  buyDefense: buyDefenseOp, removeDefense: removeDefenseOp, damageVault: damageVaultOp, repairVault: repairVaultOp,
  toggleOffer, toggleDishonest, startBusiness: startBusinessOp, cancelBusiness: cancelBusinessOp, customBusiness,
  editCustomBusiness: customBusiness, deleteCustomBusiness,
  presentClient, removeClient: removeClientOp, ownerWithdraw: ownerWithdrawOp, setReturnDate, usePerk, customClient,
  buyModule: buyModuleOp,
  // v1.1 (U1)
  acceptIncludedVault: acceptIncludedOp, repairDefense: repairDefenseOp, clientBroker,
  investigateCase, accuseSuspect, arrestSuspect, askOracle: askOracleOp, useDoppelganger: doppelgangerOp, watchSuspect: watchSuspectOp,
  closeCase: closeCaseOp, setCaseLoss: setCaseLossOp,
  adjustDeposit: adjustDepositOp, addManualBonus: addManualBonusOp, editManualBonus: editManualBonusOp,
  toggleManualBonus: toggleManualBonusOp, removeManualBonus: removeManualBonusOp, editDepositIncomeCap,
  restPlan: (bankId) => editRestPlan(bankId)
});

/**
 * Ações que são só do Mestre (B3, D-415): os jogadores donos não veem estes botões e não podem pedi-las. As demais
 * o jogador dono faz no próprio banco (diálogo no navegador dele, execução no Mestre — EXEC), e o descanso longo só
 * com a confirmação do Mestre. Ficam com o Mestre: aceitar ofertas (cliente especial, negócio "em oferta"),
 * aprovações, casos (Doppelgänger, encerrar, perda), ajustes e bônus manuais, plano do
 * descanso, itens personalizados, assalto/dano ao cofre, demitir/cancelar/excluir.
 */
export const GM_ONLY_OPS = Object.freeze([
  "deleteBank", "narratedAssault", "recoverStolen", "skeletons", "damageVault", "repairVault", "removeDefense",
  "toggleOffer", "toggleDishonest", "customBusiness", "editCustomBusiness", "deleteCustomBusiness", "customClient",
  "hireCustom", "removeStaff", "abortRest", "cancelBusiness", "removeClient", "ownerWithdraw", "setReturnDate",
  "presentClient",
  // O fundador decide acusar ou prender. Decisões secretas continuam com o Mestre.
  "useDoppelganger", "closeCase", "setCaseLoss",
  // B4/B5 e plano do descanso
  "adjustDeposit", "addManualBonus", "editManualBonus", "toggleManualBonus", "removeManualBonus", "editDepositIncomeCap", "restPlan"
]);
