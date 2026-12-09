/**
 * Ações da Janela do Banco: cada uma abre (se preciso) um diálogo, chama a função do núcleo com
 * dice.makeCtx(), grava (storage.saveBank), mexe nas fichas e posta o cartão de chat — tudo via `act`
 * (common.mjs). Erros de regra aparecem em ui.notifications.warn.
 *
 *   OPS[nome](bankId, dataset, app) → Promise   (nome = data-action do botão; dataset = data-* do botão)
 */
import { MODULE_ID } from "../settings.mjs";
import * as storage from "../storage.mjs";
import { makeCtx, customItems } from "../dice.mjs";
import { actorGold } from "../actors.mjs";
import { postSummaryToPlayers, postBankCard } from "../chat.mjs";
import { runRestHandler } from "../rest-hook.mjs";
import { abortBankRest } from "../rest-runner.mjs";
import { clone, RuleError } from "../../rules/util.mjs";
import { uniqueId } from "../../rules/state.mjs";
import { depositToVault, withdrawFromVault, addItem, removeItem } from "../../rules/funds.mjs";
import { startLevelUpgrade, cancelConstruction } from "../../rules/construction.mjs";
import { hireStaff, hireQuote, removeStaff, cancelHire, setSuspect } from "../../rules/staff.mjs";
import { buyVault, buyEnchantment, grantClientEnchantment, damageVault, repairVault, vaultStats } from "../../rules/vault.mjs";
import { buyDefense, removeDefense, defenseQuote } from "../../rules/security.mjs";
import { repayDepositDebt, depositCapitalAvailable, depositDebt } from "../../rules/deposits.mjs";
import {
  acceptClient, declineClient, removeClient, ownerWithdraw, setClientReturnDate, useClientPerk, clientAcceptBlockers
} from "../../rules/clients.mjs";
import { creditLetterStatus, issueCreditLetter, overdraftStatus, overdraftWithdraw, repayOverdraft } from "../../rules/perks.mjs";
import { buyModule } from "../../rules/modules.mjs";
import {
  setOffer, setDishonest, startQuote, startBusiness, cancelBusiness, availableBusinesses,
  upsertCustomBusiness, removeCustomBusiness, customBusinessUsage
} from "../../rules/business.mjs";
import { checkLabel } from "../../rules/data/businesses.mjs";
import { narratedAssaultSheet, applyNarratedTheft, recoverStolen, skeletonsDiscovered } from "../../rules/assault.mjs";
import { restInProgress } from "../../rules/engine.mjs";
import { fmtPo, signed } from "./view.mjs";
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

/* ---------------------------------- Resumo ---------------------------------- */

async function advanceRest(bankId) {
  const bank = bankOf(bankId);
  if (!bank) return;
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
  await act(bankId, "Fundador", (bank) => {
    const next = clone(bank);
    next.founderPresent = !bank.founderPresent;
    const text = next.founderPresent ? `${bank.founderName} está presente no banco.` : `${bank.founderName} saiu do banco (em aventura).`;
    return { bank: next, events: [{ type: "founder-present", value: next.founderPresent, text }], pending: [] };
  }, { card: false });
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
  await act(bankId, "Ampliação", paid(r.source, next.cost, (b, c, payOpts) => startLevelUpgrade(b, c, payOpts)));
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
  const out = await act(bankId, "Carta de crédito", (b, c) =>
    issueCreditLetter(b, { amount: num(r.amount), beneficiary: String(r.beneficiary ?? "").trim() || undefined }, c));
  const letter = out?.letter;
  const actor = letter && game.actors.get(bank.founderActorId);
  if (actor) {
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
  await act(bankId, "Saque além do saldo", (b, c) => overdraftWithdraw(b, { amount: num(r.amount), actorId: b.founderActorId }, c));
}

async function repayOverdraftOp(bankId) {
  const bank = bankOf(bankId);
  if (!bank || bank.overdraft <= 0) return;
  const html = para(`Dívida do saque além do saldo: <strong>${fmtPo(bank.overdraft)}</strong>.`)
    + field("Quitar (po)", numInput("amount", { value: bank.overdraft, min: 1, max: bank.overdraft })) + paySelect(bank);
  const r = await formDialog({ title: "Quitar saque", html, okLabel: "Quitar" });
  if (!r) return;
  const amount = num(r.amount);
  await act(bankId, "Quitação do saque", paid(r.source, amount, (b, c, payOpts) => repayOverdraft(b, amount, c, payOpts)));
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
  const amount = num(r.amount);
  await act(bankId, "Reposição aos depositantes", paid(r.source, amount, (b, c, payOpts) => repayDepositDebt(b, amount, c, payOpts)));
}

async function transfer(bankId) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const actors = game.actors.filter((a) => a.type === "character")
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
    const amount = num(r.outAmount);
    const actorId = r.outActor || bank.founderActorId;
    await act(bankId, "Saque do cofre", (b, c) => ({
      ...withdrawFromVault(b, amount, { actorId }, c),
      sheet: [{ actorId, amount, kind: "credit" }]
    }));
    return;
  }
  const contributors = actors.map((a) => ({ actorId: a.id, amount: num(r[`in-${a.id}`]) })).filter((x) => x.amount > 0);
  const total = contributors.reduce((s, x) => s + x.amount, 0);
  if (total <= 0) {
    ui.notifications.warn("Informe quanto cada personagem guarda no cofre.");
    return;
  }
  await act(bankId, "Depósito no cofre", (b, c) => ({
    ...depositToVault(b, total, { contributors }, c),
    sheet: contributors.map((x) => ({ ...x, kind: "debit" }))
  }));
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
  try {
    await storage.deleteBank(bankId);
    ui.notifications.info(t("ui.deleted", { name: bank.name }));
    await app?.close();
  } catch (err) {
    showError(err);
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
  const spec = { role: r.role, tier: r.tier, name: String(r.name ?? "").trim() || undefined };
  const cost = hireQuote(spec, makeCtx()).cost;
  await act(bankId, "Contratação", paid(r.source, cost, (b, c, payOpts) => hireStaff(b, spec, c, payOpts)));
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
  const spec = { role: r.role, extraordinaryId: r.extraordinaryId, count: num(r.count, 1), name: String(r.name ?? "").trim() || undefined };
  const cost = hireQuote(spec, makeCtx()).cost;
  await act(bankId, "Contratação", paid(r.source, cost, (b, c, payOpts) => hireStaff(b, spec, c, payOpts)));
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
    + paySelect(bank) + `<p class="cb-preview cb-callout"></p>`;
  const r = await formDialog({
    title: "Promover / trocar", html, okLabel: "Contratar substituto", okIcon: "fa-solid fa-arrow-up",
    onRender: (root) => hirePreviewHook(root, (f) => ({ role: member.role, tier: f.elements.tier.value }))
  });
  if (!r) return;
  const spec = { role: member.role, tier: r.tier, replacesId: member.id };
  const cost = hireQuote(spec, makeCtx()).cost;
  await act(bankId, "Promoção", paid(r.source, cost, (b, c, payOpts) => hireStaff(b, spec, c, payOpts)));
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

async function toggleSuspect(bankId, dataset) {
  await act(bankId, "Equipe", (b) => {
    const m = b.staff.find((s) => s.id === dataset.staffId);
    return setSuspect(b, dataset.staffId, !(m?.suspect === true));
  }, { card: false });
}

async function cancelWork(bankId, dataset) {
  const ok = await confirmDialog({
    title: "Cancelar obra", html: para("Cancelar esta obra? O custo pago não é devolvido."), yesLabel: "Cancelar obra", danger: true
  });
  if (!ok) return;
  await act(bankId, "Obra cancelada", (b, c) => (dataset.kind === "hire" ? cancelHire(b, dataset.workId, c) : cancelConstruction(b, dataset.workId)));
}

async function skeletons(bankId) {
  await act(bankId, "Esqueletos descobertos", (b, c) => skeletonsDiscovered(b, c));
}

/* ---------------------------------- Cofre e Defesas ---------------------------------- */

async function addItemOp(bankId) {
  const html = field("Nome", textInput("name", "", "ex.: Rubi lapidado"))
    + field("Valor (po)", numInput("value", { value: 0 }), "Gemas e objetos contam na capacidade do cofre.");
  const r = await formDialog({ title: "Guardar gema ou objeto", html, okLabel: "Guardar", okIcon: "fa-solid fa-gem" });
  if (!r) return;
  await act(bankId, "Cofre", (b, c) => addItem(b, { name: String(r.name ?? "").trim(), value: num(r.value) }, c));
}

async function removeItemOp(bankId, dataset) {
  const bank = bankOf(bankId);
  const item = bank?.funds.items.find((i) => i.id === dataset.itemId);
  if (!item) return;
  const ok = await confirmDialog({ title: "Retirar do cofre", html: para(`Retirar <strong>${esc(item.name)}</strong> (${fmtPo(item.value)}) do cofre?`), yesLabel: "Retirar" });
  if (ok) await act(bankId, "Cofre", (b, c) => removeItem(b, item.id, c));
}

async function changeVault(bankId) {
  const bank = bankOf(bankId);
  if (!bank) return;
  const ctx = makeCtx();
  const cat = ctx.catalog;
  const rows = cat.materialOrder.flatMap((m) => cat.sizeOrder.map((s) => {
    const mat = cat.materials[m];
    const size = cat.sizes[s];
    const g = cat.vaultGrid[m][s];
    return {
      value: `${m}|${s}`, current: bank.vault.material === m && bank.vault.size === s,
      name: `${size.name} de ${mat.name.toLowerCase()}`, ac: mat.ac, hp: g.hp, cost: fmtPo(g.cost), costValue: g.cost,
      capacity: fmtPo(size.capacity ?? Infinity), security: signed(mat.security), rests: mat.buildRests, notes: mat.text
    };
  }));
  const data = { rows, current: vaultStats(bank, ctx).name, pay: paySelect(bank) };
  const r = await formDialog({ title: "Trocar cofre", template: "dialogs/vault-change", data, okLabel: "Encomendar cofre", okIcon: "fa-solid fa-vault", width: 680 });
  if (!r?.vault) return;
  const [material, size] = String(r.vault).split("|");
  const cost = cat.vaultGrid[material]?.[size]?.cost ?? 0;
  await act(bankId, "Troca de cofre", paid(r.source, cost, (b, c, payOpts) => buyVault(b, { material, size }, c, payOpts)));
}

async function buyEnchantmentOp(bankId, dataset) {
  const bank = bankOf(bankId);
  const def = makeCtx().catalog.enchantments[dataset.enchantmentId];
  if (!bank || !def) return;
  const html = para(`<strong>${esc(def.name)}</strong> — ${esc(def.text)}. Custo ${fmtPo(def.cost)}, obra de ${def.buildRests} descansos. Trocar de cofre perde os encantamentos.`) + paySelect(bank);
  const r = await formDialog({ title: "Encantar o cofre", html, okLabel: "Encomendar", okIcon: "fa-solid fa-wand-sparkles" });
  if (!r) return;
  await act(bankId, "Encantamento", paid(r.source, def.cost, (b, c, payOpts) => buyEnchantment(b, def.id, c, payOpts)));
}

async function freeEnchantment(bankId, dataset) {
  const cat = makeCtx().catalog;
  const opts = Object.values(cat.enchantments).map((e) => ({ value: e.id, label: `${e.name} — ${e.text}` }));
  const r = await formDialog({ title: "Encantamento do arquimago", html: field("Encantamento grátis", select("enchantmentId", opts)), okLabel: "Encantar" });
  if (!r) return;
  await act(bankId, "Encantamento do arquimago", (b, c) => grantClientEnchantment(b, r.enchantmentId, { clientId: dataset.clientId }, c));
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
  await act(bankId, "Defesa", paid(r.source, d.cost, (b, c, payOpts) => buyDefense(b, d.id, c, payOpts)));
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
    needsApproval: availableBusinesses(bank, ctx).find((b) => b.id === businessId)?.needsApproval,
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
  await act(bankId, `Negócio: ${def.name}`, async (b, c) => {
    const sheetGold = r.topUp === true ? sheetGoldOf() : 0;
    const out = await startBusiness(b, { businessId, capitalFromDeposits, gmApproved: r.gmApproved === true, sheetGold }, c);
    const sheet = out.fromSheet > 0 ? [{ actorId: b.founderActorId, amount: out.fromSheet, kind: "debit" }] : [];
    return { ...out, sheet };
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
  if (dataset.perk === "dock-favor") {
    const opts = bank.businesses.map((b) => ({ value: b.id, label: b.name }));
    if (!opts.length) return ui.notifications.warn("Não há negócio em andamento.");
    const r = await formDialog({ title: "Favor da doca", html: field("Negócio", select("businessId", opts)), okLabel: "Usar" });
    if (!r) return;
    businessId = r.businessId;
  }
  await act(bankId, "Particularidade de cliente", (b, c) => useClientPerk(b, dataset.entryId, dataset.perk, c, { businessId }));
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
  if (m.item) html += field(`O fundador tem o item exigido: ${m.item}${m.consumesItem ? " (será consumido)" : ""}`, `<input type="checkbox" name="itemConfirmed">`);
  html += paySelect(bank);
  const r = await formDialog({ title: "Comprar módulo", html, okLabel: "Comprar", okIcon: "fa-solid fa-puzzle-piece" });
  if (!r) return;
  await act(bankId, "Módulo", paid(r.source, m.cost, (b, c, payOpts) => buyModule(b, m.id, c, payOpts, { itemConfirmed: r.itemConfirmed === true })));
}

/** Ações por nome (data-action). */
export const OPS = Object.freeze({
  advanceRest, abortRest, postSummary, toggleFounder, upgradeLevel, creditLetter, overdraft,
  repayOverdraft: repayOverdraftOp, repayDebt, transfer, deleteBank, narratedAssault, recoverStolen: recoverDialog,
  hire, hireExtra, hireCustom, promote, removeStaff: removeStaffOp, toggleSuspect, cancelWork, skeletons,
  addItem: addItemOp, removeItem: removeItemOp, changeVault, buyEnchantment: buyEnchantmentOp, freeEnchantment,
  buyDefense: buyDefenseOp, removeDefense: removeDefenseOp, damageVault: damageVaultOp, repairVault: repairVaultOp,
  toggleOffer, toggleDishonest, startBusiness: startBusinessOp, cancelBusiness: cancelBusinessOp, customBusiness,
  editCustomBusiness: customBusiness, deleteCustomBusiness,
  presentClient, removeClient: removeClientOp, ownerWithdraw: ownerWithdrawOp, setReturnDate, usePerk, customClient,
  buyModule: buyModuleOp
});

