/**
 * Cofre: ficha (CA, PV, resistências, encantamentos), troca de cofre, encantamentos e dano no assalto narrado.
 * Fonte: PDF p.3 ("Cofres", "Pontos de vida e custo por tamanho", resistências, "Encantamentos de cofre"),
 * p.4 (assalto narrado, passo "Cofre"; cliente "Cofre de um arquimago"); D-19, D-51, D-140..D-146.
 *
 * Estado usado (bank.vault):
 *   material, size ......... ids do catálogo (ctx.catalog.materials / sizes)
 *   enchantments ........... [{ id, source: "obra"|"arquimago", clientId }] (D-144; strings antigas = obra)
 *   hp (opcional) .......... PV atuais; ausente = cheio (leitura tolerante `hp ?? maxHp`, D-143)
 * Capacidade/conteúdo vêm de funds.mjs (vaultCapacity, vaultContents).
 *
 * API (consultas devolvem valores; operações devolvem { bank, events, pending, ... }):
 *   vaultStats(bank, ctx) → ficha completa do cofre (ver JSDoc)
 *   vaultSecurity(bank, ctx) → number: Segurança do material + encantamentos (sem o limite +10, que é da F05)
 *   enchantmentSlots(bank, ctx) → { max, installed, inProgress, used, free }
 *   buyVault(bank, { material, size }, ctx, payOpts={source:"vault"}) → { ..., item }
 *   completeVault(bank, item, ctx)                 aplica o novo cofre; perde todos os encantamentos
 *   buyEnchantment(bank, enchantmentId, ctx, payOpts={source:"vault"}) → { ..., item }
 *   completeEnchantment(bank, item, ctx)
 *   grantClientEnchantment(bank, enchantmentId, { clientId }, ctx)  encantamento grátis do arquimago (D-51)
 *   removeClientEnchantment(bank, clientId, ctx)   o cliente saiu: o encantamento dele some
 *   damageVault(bank, amount, damageType, { critical, criticalBonus }, ctx) → { ..., dealt, hp, destroyed }
 *   repairVault(bank, amount?, ctx) → { ..., hp }  sem amount = conserto total
 *   vaultRoundStart(bank, ctx) → { ..., healed }   Pele que se Fecha no início da rodada
 *
 * Códigos de erro: UNKNOWN_VAULT_MATERIAL, UNKNOWN_VAULT_SIZE, UNKNOWN_ENCHANTMENT, UNKNOWN_DAMAGE_TYPE,
 *   SAME_VAULT, VAULT_CHANGE_IN_PROGRESS, VAULT_TOO_SMALL, ENCHANTMENT_ALREADY_APPLIED, ENCHANTMENT_LIMIT,
 *   NOT_FOUND, NOT_ELIGIBLE, CLIENT_ENCHANTMENT_EXISTS, INVALID_CONSTRUCTION, INVALID_AMOUNT (+ os de pay()).
 */
import { RuleError, clone, roundPo } from "./util.mjs";
import { withDefaults } from "./state.mjs";
import { startConstruction, constructionsOf, constructionLabel } from "./construction.mjs";
import { vaultContents, makeRoom } from "./funds.mjs";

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
 *   enchantments:{id:string, name:string, source:string, clientId:string|null, text:string}[]}}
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
    enchantments.push({ id: def.id, name: def.name, source: entry.source, clientId: entry.clientId, text: def.text });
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
 * Vagas de encantamento do cofre atual: instalados (inclusive o grátis do arquimago, D-140) + em obra.
 * @param {object} bank @param {{catalog?:object}} [ctx]
 * @returns {{max:number, installed:number, inProgress:number, used:number, free:number}}
 */
export function enchantmentSlots(bank, ctx) {
  const { catalog } = withDefaults(ctx);
  const max = sizeOf(catalog, bank.vault.size).maxEnchantments;
  const installed = installedOf(bank).length;
  const inProgress = constructionsOf(bank, "enchantment").length;
  const used = installed + inProgress;
  return { max, installed, inProgress, used, free: Math.max(0, max - used) };
}

/** Confere se o encantamento pode entrar no cofre atual (único e dentro do limite do tamanho). */
function checkEnchantable(bank, def, catalog) {
  const taken = new Set([
    ...installedOf(bank).map((e) => e.id),
    ...constructionsOf(bank, "enchantment").map((c) => c.targetId)
  ]);
  if (taken.has(def.id)) {
    throw new RuleError("ENCHANTMENT_ALREADY_APPLIED", `${def.name} já foi aplicado (ou está sendo aplicado) neste cofre.`);
  }
  const slots = enchantmentSlots(bank, { catalog });
  if (slots.free === 0) {
    const size = catalog.sizes[bank.vault.size];
    throw new RuleError(
      "ENCHANTMENT_LIMIT",
      `Cofre do tamanho ${size.name} aceita no máximo ${slots.max} encantamento(s); não cabe mais nenhum.`
    );
  }
}

/**
 * Compra um cofre novo (R-COF-02, R-COF-24): paga o preço INTEGRAL da grade material × tamanho e inicia a
 * obra de montagem (descansos do material). O cofre antigo continua em uso até a obra terminar.
 * Bloqueia se gemas/objetos + depósitos da cidade e de clientes não couberem no novo tamanho (D-141).
 * @param {object} bank @param {{material:string, size:string}} spec @param {{catalog?:object}} [ctx]
 * @param {object|null} [payOpts] opções de pay() (funds.mjs); null = não paga aqui
 * @returns {{bank:object, events:object[], pending:object[], item:object}}
 */
export function buyVault(bank, spec, ctx, payOpts = { source: "vault" }) {
  const c = withDefaults(ctx);
  const material = materialOf(c.catalog, spec?.material);
  const size = sizeOf(c.catalog, spec?.size);
  if (material.id === bank.vault.material && size.id === bank.vault.size) {
    throw new RuleError("SAME_VAULT", "O banco já tem este cofre.");
  }
  if (constructionsOf(bank, "vault").length > 0) {
    throw new RuleError("VAULT_CHANGE_IN_PROGRESS", "Já há um cofre novo sendo montado.");
  }
  const contents = vaultContents(bank, c);
  const protectedTotal = contents.items + contents.cityDeposits + contents.clients;
  const capacity = size.capacity ?? Infinity;
  if (protectedTotal > capacity) {
    throw new RuleError(
      "VAULT_TOO_SMALL",
      `Cofre do tamanho ${size.name} guarda até ${capacity} po, mas gemas, objetos e depósitos somam ${protectedTotal} po.`
    );
  }
  const grid = c.catalog.vaultGrid[material.id][size.id];
  const name = `${size.name} de ${material.name.toLowerCase()}`;
  const started = startConstruction(
    bank,
    {
      kind: "vault",
      targetId: `${material.id}-${size.id}`,
      rests: material.buildRests,
      cost: grid.cost,
      data: { name, material: material.id, size: size.id }
    },
    c,
    payOpts ? { type: "cofre", reason: `Cofre novo: ${name}`, ...payOpts } : null
  );
  const events = [...started.events];
  const lost = installedOf(bank).length + constructionsOf(bank, "enchantment").length;
  if (lost > 0) {
    events.push({
      type: "vault-enchantments-warning",
      text: `Ao trocar de cofre, todos os encantamentos se perdem (${lost} instalado(s) ou em obra).`
    });
  }
  return { bank: started.bank, events, pending: [], item: started.item };
}

/**
 * Conclui a montagem de um cofre: aplica material e tamanho, PV cheios, e PERDE todos os encantamentos
 * (R-ENC-04), inclusive os em obra (canceladas sem reembolso, D-142) e o grátis do arquimago (D-145).
 * Se o conteúdo não couber: ouro do fundador sai para a ficha; se ainda faltar, aviso + pendência (D-141).
 * @param {object} bank @param {object} item obra de kind "vault" @param {{catalog?:object}} [ctx]
 * @returns {{bank:object, events:object[], pending:object[]}}
 */
export function completeVault(bank, item, ctx) {
  const c = withDefaults(ctx);
  if (item?.kind !== "vault") throw new RuleError("INVALID_CONSTRUCTION", "completeVault só aceita obras de cofre.");
  const material = materialOf(c.catalog, item.data?.material);
  const size = sizeOf(c.catalog, item.data?.size);
  let next = clone(bank);
  const lost = installedOf(next);
  const cancelled = next.construction.filter((x) => x.kind === "enchantment");
  next.construction = next.construction.filter((x) => x.id !== item.id && x.kind !== "enchantment");
  next.vault = { ...next.vault, material: material.id, size: size.id, enchantments: [] };
  delete next.vault.hp;
  const name = `${size.name} de ${material.name.toLowerCase()}`;
  const events = [{ type: "vault-completed", material: material.id, size: size.id, text: `Cofre novo pronto: ${name}.` }];
  const pending = [];
  if (lost.length > 0) {
    const names = lost.map((e) => enchantmentOf(c.catalog, e.id).name).join(", ");
    events.push({ type: "vault-enchantments-lost", enchantments: lost, text: `Encantamentos perdidos com a troca de cofre: ${names}.` });
  }
  for (const obra of cancelled) {
    events.push({
      type: "construction-cancelled",
      item: obra,
      text: `Obra cancelada (sem reembolso): ${constructionLabel(obra)} — o cofre foi trocado.`
    });
  }
  for (const clientId of [...new Set(lost.filter((e) => e.source === SOURCE_ARQUIMAGO).map((e) => e.clientId))]) {
    pending.push({
      id: `arquimago-reencantar-${clientId}`,
      kind: "choose-free-enchantment",
      prompt: "O arquimago ainda é cliente: escolha o encantamento gratuito para o cofre novo.",
      options: Object.values(c.catalog.enchantments).map((e) => ({ id: e.id, label: e.name })),
      context: { clientId }
    });
  }
  const capacity = size.capacity ?? Infinity;
  const excess = vaultContents(next, c).total - capacity;
  if (excess > 0) {
    const room = makeRoom(next, excess, c);
    next = room.bank;
    events.push(...room.events);
    if (room.shortfall > 0) {
      const text = `O cofre novo está ${room.shortfall} po acima da capacidade (gemas, objetos e depósitos). Retire itens ou devolva depósitos.`;
      events.push({ type: "vault-overfull", shortfall: room.shortfall, text });
      pending.push({
        id: "cofre-acima-da-capacidade",
        kind: "vault-overfull",
        prompt: text,
        options: [{ id: "ok", label: "Entendido" }],
        context: { shortfall: room.shortfall }
      });
    }
  }
  return { bank: next, events, pending };
}

/**
 * Inicia a aplicação de um encantamento (R-ENC-19): obra com custo e descansos da tabela.
 * Limite por tamanho contando instalados + em obra (R-ENC-02); cada um só uma vez (R-ENC-03).
 * Não é permitido durante a montagem de um cofre novo (ele se perderia — D-142).
 * @param {object} bank @param {string} enchantmentId @param {{catalog?:object}} [ctx]
 * @param {object|null} [payOpts] opções de pay(); null = não paga aqui
 * @returns {{bank:object, events:object[], pending:object[], item:object}}
 */
export function buyEnchantment(bank, enchantmentId, ctx, payOpts = { source: "vault" }) {
  const c = withDefaults(ctx);
  const def = enchantmentOf(c.catalog, enchantmentId);
  if (constructionsOf(bank, "vault").length > 0) {
    throw new RuleError(
      "VAULT_CHANGE_IN_PROGRESS",
      "Há um cofre novo sendo montado: os encantamentos do cofre atual se perderiam. Espere a troca terminar."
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
  if (target && (target.material !== bank.vault.material || target.size !== bank.vault.size)) {
    // D-147: obra paga para um cofre que já foi trocado — o encantamento se perde (R-ENC-04).
    const next = clone(bank);
    next.construction = next.construction.filter((x) => x.id !== item.id);
    return {
      bank: next,
      events: [{ type: "enchantment-lost", enchantmentId: def.id, text: `${def.name} se perdeu: o cofre foi trocado antes da conclusão.` }],
      pending: []
    };
  }
  if (installedOf(bank).some((e) => e.id === def.id)) {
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
 * Encantamento gratuito do cliente "Cofre de um arquimago" (D-51): escolhido pelo fundador, aplicado na hora,
 * sem custo; ocupa vaga do tamanho (D-140) e some quando o cliente sai ou o cofre é trocado (D-145).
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
  if (c.catalog.clients[client.clientId]?.effects?.freeEnchantment !== true) {
    throw new RuleError("NOT_ELIGIBLE", "Este cliente não concede encantamento gratuito.");
  }
  if (installedOf(bank).some((e) => e.clientId === clientId)) {
    throw new RuleError("CLIENT_ENCHANTMENT_EXISTS", "Este cliente já concedeu um encantamento ao cofre atual.");
  }
  checkEnchantable(bank, def, c.catalog);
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
 * Remove o encantamento gratuito de um cliente que saiu (D-51). Sem encantamento do cliente: nada muda.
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
