/**
 * Cofre: ficha (CA, PV, resistências, encantamentos), compra/ampliação/troca de cofre, cofre de carvalho incluso
 * por nível (crédito), encantamentos e dano no assalto narrado.
 * Fonte: PDF novo p.3 ("Cofres": cofre incluso por nível, crédito, ampliar paga a diferença e mantém os
 * encantamentos, trocar de material paga o preço integral menos o crédito), p.4 ("Pontos de vida e custo por
 * tamanho", resistências, "Encantamentos de cofre": todos se perdem se o MATERIAL for trocado), p.5 (assalto
 * narrado, passo "Cofre"), p.6 (cliente "Cofre de um arquimago": encantamento grátis fora do limite);
 * D-19, D-140..D-147 (revistas), D-300, D-320..D-326.
 *
 * Estado usado (bank.vault):
 *   material, size ......... ids do catálogo (ctx.catalog.materials / sizes)
 *   enchantments ........... [{ id, source: "obra"|"arquimago", clientId }] (D-144; strings antigas = obra)
 *   hp (opcional) .......... PV atuais; ausente = cheio (leitura tolerante `hp ?? maxHp`, D-143)
 *   credit ................. null | { size, value }: crédito do cofre de carvalho incluso no nível ainda não usado
 *                            (D-300, D-321); leitura tolerante `credit ?? null`
 * Capacidade/conteúdo vêm de funds.mjs (vaultCapacity, vaultContents: a capacidade limita só depósitos e clientes).
 *
 * Tipos de troca (vaultQuote.kind):
 *   "upgrade" ......... mesmo material, tamanho maior: paga a diferença de preço entre os tamanhos (menos o
 *                       crédito); encantamentos continuam (R-COF-31, R-COF-32)
 *   "downgrade" ....... mesmo material, tamanho menor: preço integral; encantamentos continuam até o limite do
 *                       novo tamanho, ficam os mais antigos (D-323)
 *   "material-change" . outro material: preço integral menos o crédito; todos os encantamentos se perdem
 *                       (R-COF-02, R-ENC-04)
 *   "accept-included" . o carvalho incluso no nível (tamanho do crédito): custo 0 com o crédito, imediato (D-322)
 *   O crédito vale em qualquer compra de tamanho igual ou maior que o do crédito e é consumido nela.
 *
 * API (consultas devolvem valores; operações devolvem { bank, events, pending, ... }):
 *   vaultStats(bank, ctx) → ficha completa do cofre (ver JSDoc)
 *   vaultSecurity(bank, ctx) → number: Segurança do material + encantamentos (sem o limite +10, que é da F05)
 *   enchantmentSlots(bank, ctx) → { max, installed, inProgress, used, free, outsideLimit }
 *   vaultCredit(bank, ctx) → null | { size, sizeName, value, text }
 *   vaultQuote(bank, { material, size }, ctx) → orçamento da troca (ver JSDoc): kind, cost, credit, ...
 *   buyVault(bank, { material, size }, ctx, payOpts={source:"vault"}) → { ..., item, quote }
 *       (accept-included: aplica na hora, item null)
 *   completeVault(bank, item, ctx)                 aplica o novo cofre (encantamentos conforme o tipo de troca)
 *   acceptIncludedVault(bank, ctx) → { ..., quote } aceita o carvalho incluso no nível usando o crédito
 *   applyLevelVault(bank, level, ctx)              cofre incluso ao concluir um nível (chamado por completeLevel)
 *   buyEnchantment(bank, enchantmentId, ctx, payOpts={source:"vault"}) → { ..., item }
 *   completeEnchantment(bank, item, ctx)
 *   grantClientEnchantment(bank, enchantmentId, { clientId }, ctx)  encantamento grátis do arquimago (fora do limite)
 *   removeClientEnchantment(bank, clientId, ctx)   o cliente saiu: o encantamento dele some
 *   damageVault(bank, amount, damageType, { critical, criticalBonus }, ctx) → { ..., dealt, hp, destroyed }
 *   repairVault(bank, amount?, ctx) → { ..., hp }  sem amount = conserto total
 *   vaultRoundStart(bank, ctx) → { ..., healed }   Pele que se Fecha no início da rodada
 *
 * Códigos de erro: UNKNOWN_VAULT_MATERIAL, UNKNOWN_VAULT_SIZE, UNKNOWN_ENCHANTMENT, UNKNOWN_DAMAGE_TYPE,
 *   SAME_VAULT, VAULT_CHANGE_IN_PROGRESS, VAULT_TOO_SMALL, NO_VAULT_CREDIT, ENCHANTMENT_ALREADY_APPLIED,
 *   ENCHANTMENT_LIMIT, NOT_FOUND, NOT_ELIGIBLE, CLIENT_ENCHANTMENT_EXISTS, INVALID_CONSTRUCTION, INVALID_AMOUNT
 *   (+ os de pay()).
 */
import { RuleError, clone } from "./util.mjs";
import { withDefaults } from "./state.mjs";
import { startConstruction, constructionsOf, constructionLabel } from "./construction.mjs";
import { vaultContents } from "./funds.mjs";

const SOURCE_OBRA = "obra";
const SOURCE_ARQUIMAGO = "arquimago";

function materialOf(catalog, id) {
  const material = catalog.materials[id];
  if (!material) throw new RuleError("UNKNOWN_VAULT_MATERIAL", `Material de cofre desconhecido: ${id}.`);
  return material;
}

function sizeOf(catalog, id) {
  const size = catalog.sizes[id];
  if (!size) throw new RuleError("UNKNOWN_VAULT_SIZE", `Tamanho de cofre desconhecido: ${id}.`);
  return size;
}

function enchantmentOf(catalog, id) {
  const def = catalog.enchantments[id];
  if (!def) throw new RuleError("UNKNOWN_ENCHANTMENT", `Encantamento desconhecido: ${id}.`);
  return def;
}

/** Entrada de encantamento normalizada (aceita o formato antigo: só o id). */
function entryOf(raw) {
  if (typeof raw === "string") return { id: raw, source: SOURCE_OBRA, clientId: null };
  return { source: SOURCE_OBRA, clientId: null, ...raw };
}

const installedOf = (bank) => (bank.vault.enchantments ?? []).map(entryOf);

/** Ordem dos tamanhos pela capacidade (null = sem limite = maior). */
const rankOf = (size) => size.capacity ?? Infinity;

/** Nome do cofre ("Armário de ferro"). */
const vaultName = (material, size) => `${size.name} de ${material.name.toLowerCase()}`;

/**
 * O encantamento fica fora do limite do tamanho? Só o grátis do arquimago, se o cliente do catálogo tiver
 * `freeEnchantmentOutsideLimit` diferente de false (R-ENC-20, D-325; substitui a D-140).
 */
function outsideLimit(bank, entry, catalog) {
  if (entry.source !== SOURCE_ARQUIMAGO) return false;
  const client = bank.clients.find((cl) => cl.id === entry.clientId);
  return catalog.clients[client?.clientId]?.effects?.freeEnchantmentOutsideLimit !== false;
}

/** Obras de cofre em andamento que mantêm o material e não reduzem o tamanho (ampliações). */
function isUpgradeInProgress(bank, catalog) {
  const current = sizeOf(catalog, bank.vault.size);
  return constructionsOf(bank, "vault").every((w) =>
    w.data?.material === bank.vault.material && rankOf(sizeOf(catalog, w.data?.size)) > rankOf(current));
}

/**
 * Destino dos encantamentos instalados se o cofre virar `materialId`/`size`: trocar de material perde todos
 * (R-ENC-04); mantendo o material, os que contam no limite ficam até o limite do novo tamanho (os mais
 * antigos primeiro, D-323) e os de fora do limite ficam sempre.
 */
function enchantmentFate(bank, materialId, size, catalog) {
  const all = installedOf(bank);
  if (materialId !== bank.vault.material) return { kept: [], lost: all };
  const inLimit = all.filter((e) => !outsideLimit(bank, e, catalog));
  const keptInLimit = new Set(inLimit.slice(0, size.maxEnchantments));
  return {
    kept: all.filter((e) => keptInLimit.has(e) || !inLimit.includes(e)),
    lost: inLimit.slice(size.maxEnchantments)
  };
}

/** Grava os PV atuais; cheio = campo ausente (D-143). */
function setHp(vault, hp, maxHp) {
  if (hp >= maxHp) delete vault.hp;
  else vault.hp = Math.max(0, hp);
}

/**
 * Ficha do cofre: material + tamanho + encantamentos instalados (R-COF-22). Obras em andamento não contam.
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{material:string, materialName:string, size:string, sizeName:string, name:string, ac:number,
 *   hp:number, maxHp:number, securityFromMaterial:number, enchantmentSecurity:number, resistances:string[],
 *   vulnerabilities:string[], immunities:string[], criticalsBecomeNormal:boolean, regen:number, regenMinHp:number,
 *   trapDamage:string|null, trapDamageType:string|null, immovable:boolean, founderSees:boolean,
 *   notes:string[], capacity:number, maxEnchantments:number,
 *   enchantments:{id:string, name:string, source:string, clientId:string|null, text:string,
 *     countsTowardLimit:boolean}[]}}
 */
export function vaultStats(bank, ctx) {
  const { catalog } = withDefaults(ctx);
  const material = materialOf(catalog, bank.vault.material);
  const size = sizeOf(catalog, bank.vault.size);
  const grid = catalog.vaultGrid[material.id][size.id];
  let ac = material.ac;
  let hpMultiplier = 1;
  let enchantmentSecurity = 0;
  let regen = 0;
  let regenMinHp = 1;
  let trapDamage = null;
  let trapDamageType = null;
  let immovable = false;
  let founderSees = false;
  const resistances = [...material.resistances];
  let vulnerabilities = [...material.vulnerabilities];
  const immunities = [...new Set([...catalog.vaultImmunities, ...material.immunities])];
  const notes = [];
  const enchantments = [];
  for (const entry of installedOf(bank)) {
    const def = enchantmentOf(catalog, entry.id);
    const ef = def.effect;
    enchantments.push({
      id: def.id, name: def.name, source: entry.source, clientId: entry.clientId, text: def.text,
      countsTowardLimit: !outsideLimit(bank, entry, catalog)
    });
    ac += ef.acBonus ?? 0;
    hpMultiplier *= ef.hpMultiplier ?? 1;
    enchantmentSecurity += ef.securityBonus ?? 0;
    if (ef.immunity) {
      if (!immunities.includes(ef.immunity)) immunities.push(ef.immunity);
      if (ef.removesVulnerability) vulnerabilities = vulnerabilities.filter((t) => t !== ef.immunity);
    }
    if (ef.regen) {
      regen += ef.regen;
      regenMinHp = ef.regenMinHp;
      notes.push(`${def.name}: o cofre recupera ${ef.regen} PV no início de cada rodada, enquanto tiver ao menos ${ef.regenMinHp} PV.`);
    }
    if (ef.trapDamage) {
      trapDamage = ef.trapDamage;
      trapDamageType = ef.trapDamageType;
      notes.push(`${def.name}: quem falha ao arrombar a fechadura sofre ${ef.trapDamage} de dano ${catalog.damageTypes[trapDamageType].name}.`);
    }
    if (ef.immovable) {
      immovable = true;
      notes.push(`${def.name}: o cofre não pode ser movido nem teleportado.`);
    }
    if (ef.founderSees) {
      founderSees = true;
      notes.push(`${def.name}: o fundador vê o invasor.`);
    }
  }
  const resistancesLeft = resistances.filter((t) => !immunities.includes(t));
  if (material.criticalsBecomeNormal) {
    notes.unshift(`${material.name}: acertos críticos contra o cofre se tornam acertos normais.`);
  }
  const maxHp = Math.floor(grid.hp * hpMultiplier); // D-147: PV arredondam para baixo (D&D)
  const hp = Math.min(maxHp, Math.max(0, bank.vault.hp ?? maxHp));
  return {
    material: material.id,
    materialName: material.name,
    size: size.id,
    sizeName: size.name,
    name: `${size.name} de ${material.name.toLowerCase()}`,
    ac,
    hp,
    maxHp,
    securityFromMaterial: material.security,
    enchantmentSecurity,
    resistances: resistancesLeft,
    vulnerabilities: vulnerabilities.filter((t) => !immunities.includes(t)),
    immunities,
    criticalsBecomeNormal: material.criticalsBecomeNormal === true,
    regen,
    regenMinHp,
    trapDamage,
    trapDamageType,
    immovable,
    founderSees,
    notes,
    capacity: size.capacity ?? Infinity,
    maxEnchantments: size.maxEnchantments,
    enchantments
  };
}

/**
 * Parcela de Segurança vinda do cofre: material + bônus dos encantamentos instalados
 * (R-COF-23 / R-ENC-05 / R-ENC-18 — o limite +10 é aplicado na F05).
 * @param {object} bank @param {{catalog?:object}} [ctx] @returns {number}
 */
export function vaultSecurity(bank, ctx) {
  const stats = vaultStats(bank, ctx);
  return stats.securityFromMaterial + stats.enchantmentSecurity;
}

/**
 * Vagas de encantamento do cofre atual: instalados que contam no limite + em obra. O encantamento grátis do
 * arquimago NÃO conta no limite (R-ENC-20, D-325) e aparece em `outsideLimit`.
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{max:number, installed:number, inProgress:number, used:number, free:number, outsideLimit:number}}
 */
export function enchantmentSlots(bank, ctx) {
  const { catalog } = withDefaults(ctx);
  const max = sizeOf(catalog, bank.vault.size).maxEnchantments;
  const all = installedOf(bank);
  const outside = all.filter((e) => outsideLimit(bank, e, catalog)).length;
  const installed = all.length - outside;
  const inProgress = constructionsOf(bank, "enchantment").length;
  const used = installed + inProgress;
  return { max, installed, inProgress, used, free: Math.max(0, max - used), outsideLimit: outside };
}

/** Confere se o encantamento pode entrar no cofre atual (único e, se contar no limite, dentro dele). */
function checkEnchantable(bank, def, catalog, countsLimit = true) {
  const taken = new Set([
    ...installedOf(bank).map((e) => e.id),
    ...constructionsOf(bank, "enchantment").map((c) => c.targetId)
  ]);
  if (taken.has(def.id)) {
    throw new RuleError("ENCHANTMENT_ALREADY_APPLIED", `${def.name} já foi aplicado (ou está sendo aplicado) neste cofre.`);
  }
  const slots = enchantmentSlots(bank, { catalog });
  if (countsLimit && slots.free === 0) {
    const size = catalog.sizes[bank.vault.size];
    throw new RuleError(
      "ENCHANTMENT_LIMIT",
      `Cofre do tamanho ${size.name} aceita no máximo ${slots.max} encantamento(s); não cabe mais nenhum.`
    );
  }
}

/**
 * Crédito do cofre de carvalho incluso no nível ainda não usado (D-300, D-321). Leitura tolerante: bancos sem
 * o campo não têm crédito.
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {null|{size:string, sizeName:string, value:number, text:string}}
 */
export function vaultCredit(bank, ctx) {
  const credit = bank.vault.credit ?? null;
  if (credit === null) return null;
  const { catalog } = withDefaults(ctx);
  const size = sizeOf(catalog, credit.size);
  const oak = materialOf(catalog, catalog.vaultRules.startingVault.material);
  return {
    size: size.id,
    sizeName: size.name,
    value: credit.value,
    text: `Crédito do ${vaultName(oak, size).toLowerCase()} incluso no nível: ${credit.value} po, ` +
      `abatidos de um cofre do tamanho ${size.name} ou maior.`
  };
}

/**
 * Orçamento de uma troca de cofre (R-COF-02, R-COF-30..R-COF-32, R-ENC-04; D-300, D-322, D-323):
 *   upgrade (mesmo material, maior) ....... diferença de preço entre os tamanhos − crédito; mantém encantamentos
 *   downgrade (mesmo material, menor) ..... preço integral; mantém encantamentos até o limite do novo tamanho
 *   material-change ....................... preço integral − crédito; perde todos os encantamentos
 *   accept-included ....................... o carvalho do tamanho do crédito: custo 0, imediato (rests 0)
 * O crédito (vault.credit) é abatido se o novo tamanho for igual ou maior que o do crédito; nunca fica negativo.
 * Não confere saldo nem obras em andamento (buyVault confere).
 * @param {object} bank @param {{material:string, size:string}} spec @param {{catalog?:object}} [ctx]
 * @returns {{material:string, size:string, name:string, kind:string, fullPrice:number, price:number,
 *   credit:number, cost:number, rests:number, keepsEnchantments:boolean, enchantmentsKept:string[],
 *   enchantmentsLost:string[], enchantmentsCancelled:number, fits:boolean, capacity:number, limited:number,
 *   text:string}}
 */
export function vaultQuote(bank, spec, ctx) {
  const c = withDefaults(ctx);
  const material = materialOf(c.catalog, spec?.material);
  const size = sizeOf(c.catalog, spec?.size);
  const current = sizeOf(c.catalog, bank.vault.size);
  if (material.id === bank.vault.material && size.id === current.id) {
    throw new RuleError("SAME_VAULT", "O banco já tem este cofre.");
  }
  const grid = c.catalog.vaultGrid;
  const fullPrice = grid[material.id][size.id].cost;
  const sameMaterial = material.id === bank.vault.material;
  const bigger = rankOf(size) > rankOf(current);
  const credit = bank.vault.credit ?? null;
  const creditApplies = credit !== null && rankOf(size) >= rankOf(sizeOf(c.catalog, credit.size));
  const oakId = c.catalog.vaultRules.startingVault.material;
  let kind = "material-change";
  if (credit !== null && material.id === oakId && size.id === credit.size) kind = "accept-included";
  else if (sameMaterial) kind = bigger ? "upgrade" : "downgrade";
  const price = sameMaterial && bigger ? fullPrice - grid[material.id][current.id].cost : fullPrice;
  const creditValue = creditApplies ? credit.value : 0;
  const cost = Math.max(0, price - creditValue);
  const fate = enchantmentFate(bank, material.id, size, c.catalog);
  const cancelled = sameMaterial ? 0 : constructionsOf(bank, "enchantment").length;
  const contents = vaultContents(bank, c);
  const capacity = size.capacity ?? Infinity;
  const name = vaultName(material, size);
  const parts = [`${name}: ${cost} po`];
  if (sameMaterial && bigger) parts.push(`(diferença de ${price} po entre os tamanhos`);
  else parts.push(`(preço ${price} po`);
  parts[1] += creditValue > 0 ? `, menos o crédito de ${creditValue} po)` : ")";
  if (fate.lost.length > 0 || cancelled > 0) {
    parts.push(sameMaterial
      ? `— perde ${fate.lost.length} encantamento(s) que não cabem no novo tamanho`
      : "— troca de material: todos os encantamentos se perdem");
  } else if (sameMaterial && fate.kept.length > 0) {
    parts.push("— os encantamentos continuam");
  }
  return {
    material: material.id,
    size: size.id,
    name,
    kind,
    fullPrice,
    price,
    credit: creditValue,
    cost,
    rests: kind === "accept-included" ? 0 : material.buildRests,
    keepsEnchantments: sameMaterial,
    enchantmentsKept: fate.kept.map((e) => e.id),
    enchantmentsLost: fate.lost.map((e) => e.id),
    enchantmentsCancelled: cancelled,
    fits: contents.limited <= capacity,
    capacity,
    limited: contents.limited,
    text: `${parts.join(" ")}.`
  };
}

/** Confere se a troca pode começar: uma por vez (D-142) e depósitos + clientes cabem no novo tamanho (D-141). */
function checkVaultChange(bank, quote, catalog) {
  if (constructionsOf(bank, "vault").length > 0) {
    throw new RuleError("VAULT_CHANGE_IN_PROGRESS", "Já há um cofre novo sendo montado.");
  }
  if (!quote.fits) {
    const size = catalog.sizes[quote.size];
    throw new RuleError(
      "VAULT_TOO_SMALL",
      `Cofre do tamanho ${size.name} guarda até ${quote.capacity} po de depósitos, mas os depósitos da cidade e ` +
        `dos clientes somam ${quote.limited} po.`
    );
  }
}

/**
 * Aplica um cofre ao banco (conclusão de obra, carvalho aceito ou incluso no nível): PV cheios (D-143, D-326);
 * mesmo material → encantamentos ficam até o limite do novo tamanho e as obras de encantamento continuam (D-324);
 * outro material → perde todos, cancela as obras de encantamento sem reembolso (D-142) e pede ao arquimago
 * outro encantamento (D-145). Se depósitos + clientes não couberem: aviso + pendência "vault-overfull" (D-141).
 */
function applyVault(bank, material, size, c, completedId = null) {
  const next = clone(bank);
  const sameMaterial = material.id === next.vault.material;
  const fate = enchantmentFate(next, material.id, size, c.catalog);
  const cancelled = sameMaterial ? [] : next.construction.filter((x) => x.kind === "enchantment");
  next.construction = next.construction.filter((x) => x.id !== completedId && !cancelled.includes(x));
  next.vault = { ...next.vault, material: material.id, size: size.id, enchantments: fate.kept };
  delete next.vault.hp;
  const events = [];
  const pending = [];
  if (fate.lost.length > 0) {
    const names = fate.lost.map((e) => enchantmentOf(c.catalog, e.id).name).join(", ");
    events.push({
      type: "vault-enchantments-lost",
      enchantments: fate.lost,
      text: sameMaterial
        ? `Encantamentos que não cabem no cofre menor se perdem: ${names}.`
        : `Encantamentos perdidos com a troca de material: ${names}.`
    });
  }
  for (const obra of cancelled) {
    events.push({
      type: "construction-cancelled",
      item: obra,
      text: `Obra cancelada (sem reembolso): ${constructionLabel(obra)} — o material do cofre foi trocado.`
    });
  }
  for (const clientId of [...new Set(fate.lost.filter((e) => e.source === SOURCE_ARQUIMAGO).map((e) => e.clientId))]) {
    pending.push({
      id: `arquimago-reencantar-${clientId}`,
      kind: "choose-free-enchantment",
      prompt: "O arquimago ainda é cliente: escolha o encantamento gratuito para o cofre novo.",
      options: Object.values(c.catalog.enchantments).map((e) => ({ id: e.id, label: e.name })),
      context: { clientId }
    });
  }
  const capacity = size.capacity ?? Infinity;
  const excess = vaultContents(next, c).limited - capacity;
  if (excess > 0) {
    const text = `O cofre novo está ${excess} po acima da capacidade (depósitos da cidade e clientes). ` +
      "Devolva depósitos ou troque por um cofre maior.";
    events.push({ type: "vault-overfull", shortfall: excess, text });
    pending.push({
      id: "cofre-acima-da-capacidade",
      kind: "vault-overfull",
      prompt: text,
      options: [{ id: "ok", label: "Entendido" }],
      context: { shortfall: excess }
    });
  }
  return { bank: next, events, pending };
}

/**
 * Compra um cofre novo (R-COF-02, R-COF-24, R-COF-30..R-COF-32): paga o valor de vaultQuote (diferença ao
 * ampliar, preço integral ao trocar de material ou reduzir, menos o crédito do carvalho incluso, que é consumido)
 * e inicia a obra de montagem (descansos do material). O cofre antigo continua em uso até a obra terminar.
 * Aceitar o carvalho incluso (accept-included) não tem obra: aplica na hora (acceptIncludedVault, item null).
 * Bloqueia se depósitos da cidade + clientes não couberem no novo tamanho (VAULT_TOO_SMALL, D-141 revista);
 * o ouro e os bens do fundador não bloqueiam.
 * @param {object} bank @param {{material:string, size:string}} spec @param {{catalog?:object}} [ctx]
 * @param {object|null} [payOpts] opções de pay() (funds.mjs); null = não paga aqui
 * @returns {{bank:object, events:object[], pending:object[], item:object|null, quote:object}}
 */
export function buyVault(bank, spec, ctx, payOpts = { source: "vault" }) {
  const c = withDefaults(ctx);
  const quote = vaultQuote(bank, spec, c);
  if (quote.kind === "accept-included") return { ...acceptIncludedVault(bank, c), item: null };
  checkVaultChange(bank, quote, c.catalog);
  const started = startConstruction(
    bank,
    {
      kind: "vault",
      targetId: `${quote.material}-${quote.size}`,
      rests: quote.rests,
      cost: quote.cost,
      data: { name: quote.name, material: quote.material, size: quote.size, change: quote.kind, credit: quote.credit }
    },
    c,
    payOpts ? { type: "cofre", reason: `Cofre novo: ${quote.name}`, ...payOpts } : null
  );
  const next = started.bank;
  const events = [...started.events];
  if (quote.credit > 0) {
    next.vault.credit = null;
    events.push({
      type: "vault-credit-used",
      amount: quote.credit,
      text: `Crédito do cofre de carvalho incluso usado: ${quote.credit} po abatidos do ${quote.name.toLowerCase()}.`
    });
  }
  const lost = quote.enchantmentsLost.length + quote.enchantmentsCancelled;
  if (lost > 0) {
    events.push({
      type: "vault-enchantments-warning",
      text: quote.keepsEnchantments
        ? `O cofre menor aceita menos encantamentos: ${quote.enchantmentsLost.length} se perderão ao concluir.`
        : `Ao trocar o material do cofre, todos os encantamentos se perdem (${lost} instalado(s) ou em obra).`
    });
  }
  return { bank: next, events, pending: [], item: started.item, quote };
}

/**
 * Conclui a montagem de um cofre: aplica material e tamanho com PV cheios. Mantendo o material, os
 * encantamentos continuam (até o limite do novo tamanho) e as obras de encantamento seguem (R-COF-31, D-324);
 * trocando o material, perde todos (R-ENC-04), cancela as obras de encantamento sem reembolso (D-142) e pede
 * outro encantamento ao arquimago (D-145). Depósitos + clientes acima da capacidade: aviso + pendência (D-141).
 * @param {object} bank @param {object} item obra de kind "vault" @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function completeVault(bank, item, ctx) {
  const c = withDefaults(ctx);
  if (item?.kind !== "vault") throw new RuleError("INVALID_CONSTRUCTION", "completeVault só aceita obras de cofre.");
  const material = materialOf(c.catalog, item.data?.material);
  const size = sizeOf(c.catalog, item.data?.size);
  const applied = applyVault(bank, material, size, c, item.id);
  const done = { type: "vault-completed", material: material.id, size: size.id, text: `Cofre novo pronto: ${vaultName(material, size)}.` };
  const events = [done, ...applied.events];
  // D-327: um cofre pronto do tamanho do crédito (ou maior) torna o crédito do carvalho incluso inútil.
  const credit = applied.bank.vault.credit ?? null;
  if (credit !== null && rankOf(size) >= rankOf(sizeOf(c.catalog, credit.size))) {
    applied.bank.vault.credit = null;
    events.push({ type: "vault-credit-expired", text: "O cofre novo já tem o tamanho do nível: o crédito do cofre de carvalho incluso não é mais necessário." });
  }
  return { bank: applied.bank, events, pending: applied.pending };
}

/**
 * Aceita o cofre de carvalho incluso no nível (R-COF-32, D-300, D-322): usa o crédito (custo 0), sem obra.
 * Se o cofre atual for de outro material, os encantamentos se perdem (R-ENC-04).
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], quote:object}}
 */
export function acceptIncludedVault(bank, ctx) {
  const c = withDefaults(ctx);
  const credit = bank.vault.credit ?? null;
  if (credit === null) {
    throw new RuleError("NO_VAULT_CREDIT", "O banco não tem crédito de cofre de carvalho incluso no nível.");
  }
  const quote = vaultQuote(bank, { material: c.catalog.vaultRules.startingVault.material, size: credit.size }, c);
  checkVaultChange(bank, quote, c.catalog);
  const material = materialOf(c.catalog, quote.material);
  const size = sizeOf(c.catalog, quote.size);
  const applied = applyVault(bank, material, size, c);
  applied.bank.vault.credit = null;
  const accepted = {
    type: "vault-included-accepted",
    material: material.id,
    size: size.id,
    text: `O fundador aceita o cofre incluso no nível: ${quote.name} (crédito de ${credit.value} po usado, sem custo).`
  };
  return { bank: applied.bank, events: [accepted, ...applied.events], pending: applied.pending, quote };
}

/**
 * Cofre de carvalho incluso ao concluir um nível (R-COF-29, R-COF-30, R-NIV-15; D-321). Cofre atual do mesmo
 * tamanho ou maior: nada muda. Menor e de carvalho: vira na hora o carvalho do novo tamanho, com os
 * encantamentos. Menor e de outro material: o banco mantém o cofre e ganha `vault.credit = { size, value }`
 * (preço do carvalho daquele tamanho; substitui um crédito anterior), com um evento explicando as opções.
 * @param {object} bank @param {number} level nível concluído @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function applyLevelVault(bank, level, ctx) {
  const c = withDefaults(ctx);
  const included = c.catalog.levels[level]?.includedVault;
  if (!included) return { bank: clone(bank), events: [], pending: [] };
  const material = materialOf(c.catalog, included.material);
  const size = sizeOf(c.catalog, included.size);
  const current = sizeOf(c.catalog, bank.vault.size);
  if (rankOf(current) >= rankOf(size)) return { bank: clone(bank), events: [], pending: [] };
  const name = vaultName(material, size);
  if (bank.vault.material === material.id) {
    const applied = applyVault(bank, material, size, c);
    return {
      bank: applied.bank,
      events: [{
        type: "vault-included-upgraded",
        material: material.id,
        size: size.id,
        text: `O nível inclui um ${name.toLowerCase()}: o cofre de carvalho foi ampliado, com os encantamentos.`
      }, ...applied.events],
      pending: applied.pending
    };
  }
  const next = clone(bank);
  const value = c.catalog.vaultGrid[material.id][size.id].cost;
  next.vault.credit = { size: size.id, value };
  const currentMaterial = materialOf(c.catalog, bank.vault.material);
  const upgrade = vaultQuote(next, { material: currentMaterial.id, size: size.id }, c);
  const text = `O nível inclui um ${name.toLowerCase()}, mas o cofre atual (${vaultName(currentMaterial, current)}) é ` +
    `de outro material: o banco o mantém e ganha um crédito de ${value} po. Opções (Trocar cofre): ` +
    `aceitar o ${name.toLowerCase()} sem custo (troca de material: os encantamentos se perdem); ` +
    `ampliar mantendo o material — ${upgrade.name} por ${upgrade.cost} po, com os encantamentos; ` +
    `ou comprar um cofre de outro material do tamanho ${size.name} (ou maior) pelo preço menos ${value} po.`;
  return {
    bank: next,
    events: [{ type: "vault-credit-granted", size: size.id, value, upgradeCost: upgrade.cost, text }],
    pending: []
  };
}

/**
 * Inicia a aplicação de um encantamento (R-ENC-19): obra com custo e descansos da tabela.
 * Limite por tamanho contando instalados (fora o grátis do arquimago) + em obra (R-ENC-02); cada um só uma
 * vez (R-ENC-03). Durante a montagem de um cofre novo só é permitido se for uma ampliação do mesmo material
 * (os encantamentos continuam); troca de material ou redução: VAULT_CHANGE_IN_PROGRESS (D-142, D-324).
 * @param {object} bank @param {string} enchantmentId @param {{catalog?:object}} [ctx]
 * @param {object|null} [payOpts] opções de pay(); null = não paga aqui
 * @returns {{bank:object, events:object[], pending:object[], item:object}}
 */
export function buyEnchantment(bank, enchantmentId, ctx, payOpts = { source: "vault" }) {
  const c = withDefaults(ctx);
  const def = enchantmentOf(c.catalog, enchantmentId);
  if (!isUpgradeInProgress(bank, c.catalog)) {
    throw new RuleError(
      "VAULT_CHANGE_IN_PROGRESS",
      "Há um cofre novo sendo montado (troca de material ou redução): os encantamentos novos se perderiam. " +
        "Espere a troca terminar."
    );
  }
  checkEnchantable(bank, def, c.catalog);
  return startConstruction(
    bank,
    { kind: "enchantment", targetId: def.id, rests: def.buildRests, cost: def.cost, data: { name: def.name, vault: { material: bank.vault.material, size: bank.vault.size } } },
    c,
    payOpts ? { type: "encantamento", reason: `Encantamento: ${def.name}`, ...payOpts } : null
  );
}

/**
 * Conclui a obra de um encantamento: passa a valer na ficha do cofre. PV atuais não mudam (o máximo pode subir).
 * Se o MATERIAL do cofre mudou desde a encomenda, ou se o cofre (reduzido) não tem mais vaga, o encantamento se
 * perde sem reembolso (R-ENC-04, D-147 revista pela D-324: ampliar mantendo o material não o perde).
 * @param {object} bank @param {object} item obra de kind "enchantment" @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function completeEnchantment(bank, item, ctx) {
  const c = withDefaults(ctx);
  if (item?.kind !== "enchantment") {
    throw new RuleError("INVALID_CONSTRUCTION", "completeEnchantment só aceita obras de encantamento.");
  }
  const def = enchantmentOf(c.catalog, item.targetId);
  const target = item.data?.vault;
  const materialChanged = target !== undefined && target.material !== bank.vault.material;
  const all = installedOf(bank);
  const inLimit = all.filter((e) => !outsideLimit(bank, e, c.catalog)).length;
  const noRoom = inLimit >= sizeOf(c.catalog, bank.vault.size).maxEnchantments;
  if (materialChanged || noRoom) {
    const next = clone(bank);
    next.construction = next.construction.filter((x) => x.id !== item.id);
    const why = materialChanged ? "o material do cofre foi trocado antes da conclusão" : "o cofre não tem mais vaga de encantamento";
    return {
      bank: next,
      events: [{ type: "enchantment-lost", enchantmentId: def.id, text: `${def.name} se perdeu: ${why}.` }],
      pending: []
    };
  }
  if (all.some((e) => e.id === def.id)) {
    throw new RuleError("ENCHANTMENT_ALREADY_APPLIED", `${def.name} já está aplicado neste cofre.`);
  }
  const next = clone(bank);
  next.construction = next.construction.filter((x) => x.id !== item.id);
  next.vault.enchantments = [...installedOf(next), { id: def.id, source: SOURCE_OBRA, clientId: null }];
  return {
    bank: next,
    events: [{ type: "enchantment-completed", enchantmentId: def.id, text: `Encantamento aplicado ao cofre: ${def.name} (${def.text}).` }],
    pending: []
  };
}

/**
 * Encantamento gratuito do cliente "Cofre de um arquimago": escolhido pelo fundador, aplicado na hora, sem
 * custo; NÃO conta no limite do tamanho (R-ENC-20, D-325, substitui D-51/D-140 nesse ponto), não repete um
 * encantamento já aplicado ou em obra, e some quando o cliente sai ou o material do cofre é trocado (D-145).
 * @param {object} bank @param {string} enchantmentId @param {{clientId:string}} opts id da entrada em bank.clients
 * @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function grantClientEnchantment(bank, enchantmentId, opts, ctx) {
  const c = withDefaults(ctx);
  const def = enchantmentOf(c.catalog, enchantmentId);
  const clientId = opts?.clientId;
  const client = bank.clients.find((cl) => cl.id === clientId);
  if (!client) throw new RuleError("NOT_FOUND", `Cliente não encontrado: ${clientId}.`);
  const effects = c.catalog.clients[client.clientId]?.effects;
  if (effects?.freeEnchantment !== true) {
    throw new RuleError("NOT_ELIGIBLE", "Este cliente não concede encantamento gratuito.");
  }
  if (installedOf(bank).some((e) => e.clientId === clientId)) {
    throw new RuleError("CLIENT_ENCHANTMENT_EXISTS", "Este cliente já concedeu um encantamento ao cofre atual.");
  }
  checkEnchantable(bank, def, c.catalog, effects.freeEnchantmentOutsideLimit === false);
  const next = clone(bank);
  next.vault.enchantments = [...installedOf(next), { id: def.id, source: SOURCE_ARQUIMAGO, clientId }];
  return {
    bank: next,
    events: [{
      type: "enchantment-granted",
      enchantmentId: def.id,
      clientId,
      text: `O arquimago encanta o cofre de graça: ${def.name} (${def.text}), enquanto for cliente.`
    }],
    pending: []
  };
}

/**
 * Remove o encantamento gratuito de um cliente que saiu (D-145). Sem encantamento do cliente: nada muda.
 * PV atuais acima do novo máximo são reduzidos ao máximo.
 * @param {object} bank @param {string} clientId id da entrada em bank.clients @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function removeClientEnchantment(bank, clientId, ctx) {
  const c = withDefaults(ctx);
  const all = installedOf(bank);
  const removed = all.filter((e) => e.clientId === clientId);
  if (removed.length === 0) return { bank: clone(bank), events: [], pending: [] };
  const next = clone(bank);
  next.vault.enchantments = all.filter((e) => e.clientId !== clientId);
  const maxHp = vaultStats(next, c).maxHp;
  if (next.vault.hp !== undefined) setHp(next.vault, next.vault.hp, maxHp);
  const events = removed.map((e) => ({
    type: "enchantment-removed",
    enchantmentId: e.id,
    clientId,
    text: `O arquimago deixou de ser cliente: o cofre perde ${enchantmentOf(c.catalog, e.id).name}.`
  }));
  return { bank: next, events, pending: [] };
}

function checkAmount(amount) {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) {
    throw new RuleError("INVALID_AMOUNT", `Valor inválido: ${amount}. Use um número maior ou igual a zero.`);
  }
}

/**
 * Dano ao cofre no assalto narrado (passo "Cofre", R-COF-22). `amount` = dano de um acerto NORMAL;
 * num crítico, o chamador informa `critical: true` e `criticalBonus` = dano extra dos dados do crítico,
 * que é somado — exceto na adamantina (crítico vira acerto normal). Depois: imunidade → 0;
 * resistência → metade (para baixo); vulnerabilidade → dobro (D-146).
 * @param {object} bank @param {number} amount @param {string} damageType id de ctx.catalog.damageTypes
 * @param {{critical?:boolean, criticalBonus?:number}} [opts] @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], dealt:number, hp:number, destroyed:boolean}}
 */
export function damageVault(bank, amount, damageType, opts = {}, ctx) {
  const c = withDefaults(ctx);
  checkAmount(amount);
  const { critical = false, criticalBonus = 0 } = opts;
  checkAmount(criticalBonus);
  const type = c.catalog.damageTypes[damageType];
  if (!type) throw new RuleError("UNKNOWN_DAMAGE_TYPE", `Tipo de dano desconhecido: ${damageType}.`);
  const stats = vaultStats(bank, c);
  const critIgnored = critical && stats.criticalsBecomeNormal;
  let dealt = amount + (critical && !critIgnored ? criticalBonus : 0);
  const notes = [];
  if (critIgnored) notes.push("crítico vira acerto normal (adamantina)");
  if (stats.immunities.includes(type.id)) {
    dealt = 0;
    notes.push("imune");
  } else {
    if (stats.resistances.includes(type.id)) {
      dealt = Math.floor(dealt / 2);
      notes.push("resistente");
    }
    if (stats.vulnerabilities.includes(type.id)) {
      dealt *= 2;
      notes.push("vulnerável");
    }
  }
  const next = clone(bank);
  const hp = Math.max(0, stats.hp - dealt);
  setHp(next.vault, hp, stats.maxHp);
  const extra = notes.length > 0 ? ` (${notes.join(", ")})` : "";
  const events = [{
    type: "vault-damaged",
    amount: dealt,
    damageType: type.id,
    hp,
    text: `O cofre sofre ${dealt} de dano ${type.name}${extra}: ${hp}/${stats.maxHp} PV.`
  }];
  const destroyed = hp === 0;
  if (destroyed && stats.hp > 0) {
    events.push({ type: "vault-destroyed", text: "O cofre foi destruído (0 PV). O barulho alerta qualquer um nas proximidades." });
  }
  return { bank: next, events, pending: [], dealt, hp, destroyed };
}

/**
 * Conserta o cofre (sem custo pelo PDF; o mestre decide). Sem `amount` = PV cheios.
 * @param {object} bank @param {number} [amount] PV recuperados @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], hp:number}}
 */
export function repairVault(bank, amount, ctx) {
  const c = withDefaults(ctx);
  if (amount !== undefined && amount !== null) checkAmount(amount);
  const stats = vaultStats(bank, c);
  const hp = amount === undefined || amount === null ? stats.maxHp : Math.min(stats.maxHp, stats.hp + amount);
  const next = clone(bank);
  setHp(next.vault, hp, stats.maxHp);
  return {
    bank: next,
    events: [{ type: "vault-repaired", amount: hp - stats.hp, hp, text: `Cofre consertado: ${hp}/${stats.maxHp} PV.` }],
    pending: [],
    hp
  };
}

/**
 * Início de rodada no assalto narrado: Pele que se Fecha recupera PV se o cofre tiver ao menos 1 PV (R-ENC-17).
 * Sem o encantamento, com 0 PV ou com PV cheios: nada muda (healed 0, sem eventos).
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[], healed:number}}
 */
export function vaultRoundStart(bank, ctx) {
  const c = withDefaults(ctx);
  const stats = vaultStats(bank, c);
  if (stats.regen === 0 || stats.hp < stats.regenMinHp || stats.hp >= stats.maxHp) {
    return { bank: clone(bank), events: [], pending: [], healed: 0 };
  }
  const hp = Math.min(stats.maxHp, stats.hp + stats.regen);
  const next = clone(bank);
  setHp(next.vault, hp, stats.maxHp);
  const healed = hp - stats.hp;
  return {
    bank: next,
    events: [{ type: "vault-regenerated", amount: healed, hp, text: `O cofre se regenera: +${healed} PV (${hp}/${stats.maxHp}).` }],
    pending: [],
    healed
  };
}
