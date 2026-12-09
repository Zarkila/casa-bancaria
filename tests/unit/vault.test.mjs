import { describe, it, expect } from "vitest";
import {
  vaultStats, vaultSecurity, enchantmentSlots, buyVault, completeVault, buyEnchantment, completeEnchantment,
  grantClientEnchantment, removeClientEnchantment, damageVault, repairVault, vaultRoundStart
} from "../../scripts/rules/vault.mjs";
import { advanceRest } from "../../scripts/rules/clock.mjs";
import { createBank } from "../../scripts/rules/state.mjs";
import { constructionsOf } from "../../scripts/rules/construction.mjs";
import { defaultCatalog } from "../../scripts/rules/data/index.mjs";

const ARGS = { id: "b", name: "Banco", founderActorId: "a", settlement: "Vila", authorized: true };
const ARQ = { id: "cli-1", clientId: "cofre-de-um-arquimago", amount: 0 };

function code(fn) {
  try { fn(); } catch (e) { return e.code; }
  return null;
}

/** Banco com cofre, saldo do fundador e encantamentos dados (obras do nível removidas). */
function bankWith({ material = "carvalho-reforcado", size = "arca", enchantments = [], founder = 0, hp } = {}) {
  const b = createBank(ARGS).bank;
  b.construction = [];
  b.vault = { material, size, enchantments };
  if (hp !== undefined) b.vault.hp = hp;
  b.funds.founder = founder;
  return b;
}

/** Avança n descansos aplicando obras de cofre e de encantamento concluídas. */
function rests(bank, n) {
  let b = bank;
  const events = [];
  for (let i = 0; i < n; i++) {
    const r = advanceRest(b);
    b = r.bank;
    for (const item of r.completed) {
      const done = item.kind === "vault" ? completeVault(b, item) : completeEnchantment(b, item);
      b = done.bank;
      events.push(...done.events);
    }
  }
  return { bank: b, events };
}

const ench = (id, source = "obra", clientId = null) => ({ id, source, clientId });

describe("vault — ficha do cofre", () => {
  it("[R-COF-01] o cofre combina um material e um tamanho", () => {
    const s = vaultStats(bankWith({ material: "pedra", size: "armario" }));
    expect(s).toMatchObject({
      material: "pedra", materialName: "Pedra", size: "armario", sizeName: "Armário", name: "Armário de pedra",
      ac: 17, hp: 45, maxHp: 45, securityFromMaterial: 1, capacity: 20000, maxEnchantments: 2, enchantments: []
    });
    expect(vaultStats(bankWith({ size: "camara" })).capacity).toBe(Infinity);
  });

  it("[R-COF-22] ficha com CA, PV, resistências, vulnerabilidades e imunidades (todos imunes a Venenoso e Psíquico)", () => {
    const oak = vaultStats(bankWith());
    expect(oak).toMatchObject({ ac: 15, hp: 18, maxHp: 18, resistances: [], vulnerabilities: ["igneo"] });
    expect(oak.immunities).toEqual(["venenoso", "psiquico"]);
    expect(oak.criticalsBecomeNormal).toBe(false);
    expect(oak.notes).toEqual([]);
    const stone = vaultStats(bankWith({ material: "pedra" }));
    expect(stone.resistances).toEqual(["perfurante", "igneo"]);
    expect(stone.vulnerabilities).toEqual(["trovejante"]);
    const mithral = vaultStats(bankWith({ material: "mithral", size: "camara" }));
    expect(mithral).toMatchObject({ ac: 21, maxHp: 140, resistances: ["concussao", "perfurante", "cortante", "energetico"] });
  });

  it("[R-COF-22] adamantina: críticos viram acertos normais (na ficha)", () => {
    const s = vaultStats(bankWith({ material: "adamantina", size: "arca" }));
    expect(s.criticalsBecomeNormal).toBe(true);
    expect(s.notes[0]).toMatch(/críticos/);
    expect(s.resistances).toEqual(["concussao", "perfurante", "cortante", "igneo", "gelido"]);
  });

  it("[R-COF-22] PV atuais: leitura tolerante (sem campo = cheio) e limitada ao máximo", () => {
    expect(vaultStats(bankWith({ hp: 5 })).hp).toBe(5);
    expect(vaultStats(bankWith({ hp: 999 })).hp).toBe(18);
    expect(vaultStats(bankWith({ hp: -3 })).hp).toBe(0);
  });

  it("[R-COF-22] material, tamanho ou encantamento desconhecido geram erro", () => {
    expect(code(() => vaultStats(bankWith({ material: "vidro" })))).toBe("UNKNOWN_VAULT_MATERIAL");
    expect(code(() => vaultStats(bankWith({ size: "caixa" })))).toBe("UNKNOWN_VAULT_SIZE");
    expect(code(() => vaultStats(bankWith({ enchantments: ["nada"] })))).toBe("UNKNOWN_ENCHANTMENT");
  });

  it("[R-COF-22] aceita encantamentos no formato antigo (só o id) e cofre sem lista de encantamentos", () => {
    const s = vaultStats(bankWith({ enchantments: ["tempera-ana"] }));
    expect(s.enchantments).toEqual([
      { id: "tempera-ana", name: "Têmpera Anã", source: "obra", clientId: null, text: "CA +2" }
    ]);
    const b = bankWith();
    delete b.vault.enchantments;
    expect(vaultStats(b).enchantments).toEqual([]);
  });

  it("[R-ENC-14] Têmpera Anã aplicada: CA +2", () => {
    expect(vaultStats(bankWith({ material: "ferro", enchantments: [ench("tempera-ana")] })).ac).toBe(21);
  });

  it("[R-ENC-15] Veios de Ferro Vivo aplicado: PV +50% (arredondado)", () => {
    const s = vaultStats(bankWith({ material: "carvalho-reforcado", size: "armario", enchantments: [ench("veios-de-ferro-vivo")] }));
    expect(s.maxHp).toBe(40); // 27 × 1,5 = 40,5 → 40 (D-147)
    expect(s.hp).toBe(40);
    expect(vaultStats(bankWith({ material: "adamantina", size: "camara", enchantments: [ench("veios-de-ferro-vivo")] })).maxHp).toBe(270);
  });

  it("[R-ENC-16] Selo das Cinzas: imune a Ígneo, anulando vulnerabilidade (carvalho) e resistência redundante (pedra)", () => {
    const oak = vaultStats(bankWith({ enchantments: [ench("selo-das-cinzas")] }));
    expect(oak.vulnerabilities).toEqual([]);
    expect(oak.immunities).toEqual(["venenoso", "psiquico", "igneo"]);
    const stone = vaultStats(bankWith({ material: "pedra", size: "armario", enchantments: [ench("selo-das-cinzas")] }));
    expect(stone.resistances).toEqual(["perfurante"]);
    expect(stone.immunities).toContain("igneo");
  });

  it("[R-ENC-16] Runa do Silêncio Pétreo: imune a Trovejante, anulando a vulnerabilidade da pedra", () => {
    const s = vaultStats(bankWith({ material: "pedra", enchantments: [ench("runa-do-silencio-petreo")] }));
    expect(s.vulnerabilities).toEqual([]);
    expect(s.immunities).toContain("trovejante");
  });

  it("[R-ENC-16] imunidade repetida não duplica e sem removesVulnerability a vulnerabilidade some só da lista (imune vence)", () => {
    const catalog = { ...defaultCatalog() };
    catalog.enchantments = {
      ...catalog.enchantments,
      "anti-veneno": { id: "anti-veneno", name: "Anti-veneno", cost: 1, buildRests: 1, effect: { immunity: "venenoso" }, text: "x" },
      "anti-fogo": { id: "anti-fogo", name: "Anti-fogo", cost: 1, buildRests: 1, effect: { immunity: "igneo" }, text: "y" }
    };
    const s = vaultStats(bankWith({ size: "camara", enchantments: [ench("anti-veneno"), ench("anti-fogo")] }), { catalog });
    expect(s.immunities).toEqual(["venenoso", "psiquico", "igneo"]);
    expect(s.vulnerabilities).toEqual([]);
  });

  it("[R-ENC-17] Pele que se Fecha e Mordida do Guardião aparecem na ficha para a cena", () => {
    const s = vaultStats(bankWith({ size: "armario", enchantments: [ench("pele-que-se-fecha"), ench("mordida-do-guardiao")] }));
    expect(s.regen).toBe(10);
    expect(s.regenMinHp).toBe(1);
    expect(s.trapDamage).toBe("4d8");
    expect(s.trapDamageType).toBe("energetico");
    expect(s.notes).toEqual([
      "Pele que se Fecha: o cofre recupera 10 PV no início de cada rodada, enquanto tiver ao menos 1 PV.",
      "Mordida do Guardião: quem falha ao arrombar a fechadura sofre 4d8 de dano Energético."
    ]);
  });

  it("[R-ENC-17] Peso da Montanha e Olho Vigilante aparecem na ficha (imóvel; fundador vê o invasor)", () => {
    const s = vaultStats(bankWith({ size: "armario", enchantments: [ench("peso-da-montanha"), ench("olho-vigilante")] }));
    expect(s.immovable).toBe(true);
    expect(s.founderSees).toBe(true);
    expect(s.enchantmentSecurity).toBe(2);
    expect(s.notes).toHaveLength(2);
  });
});

describe("vault — Segurança do cofre", () => {
  it("[R-COF-23] parcela de Segurança do material", () => {
    expect(vaultSecurity(bankWith())).toBe(0);
    expect(vaultSecurity(bankWith({ material: "adamantina" }))).toBe(4);
  });

  it("[R-ENC-18] Peso da Montanha e Olho Vigilante somam +1 cada à parcela do cofre", () => {
    const b = bankWith({ material: "ferro", size: "armario", enchantments: [ench("peso-da-montanha"), ench("olho-vigilante")] });
    expect(vaultSecurity(b)).toBe(4);
    expect(vaultSecurity(bankWith({ material: "ferro", enchantments: [ench("tempera-ana")] }))).toBe(2);
  });
});

describe("vault — troca de cofre", () => {
  it("[R-COF-02] trocar de cofre paga o preço integral do novo (não a diferença)", () => {
    const b = bankWith({ material: "pedra", size: "arca", founder: 1000 });
    const r = buyVault(b, { material: "pedra", size: "armario" });
    expect(r.bank.funds.founder).toBe(300);
    expect(r.item).toMatchObject({ kind: "vault", targetId: "pedra-armario", cost: 700, data: { material: "pedra", size: "armario" } });
    expect(r.bank.ledger.at(-1)).toMatchObject({ type: "cofre", amount: -700, source: "vault" });
    expect(r.events.map((e) => e.type)).toEqual(["payment", "construction-started"]);
  });

  it("[R-COF-02] saldo insuficiente impede a compra; pagamento por fora e sem pagamento também são aceitos", () => {
    const b = bankWith({ founder: 100 });
    expect(code(() => buyVault(b, { material: "ferro", size: "arca" }))).toBe("INSUFFICIENT_FUNDS");
    const ext = buyVault(b, { material: "ferro", size: "arca" }, undefined, { source: "external" });
    expect(ext.bank.funds.founder).toBe(100);
    expect(ext.bank.ledger.at(-1)).toMatchObject({ amount: -600, source: "external" });
    const free = buyVault(b, { material: "ferro", size: "arca" }, undefined, null);
    expect(free.bank.ledger).toEqual(b.ledger);
  });

  it("[R-COF-24] montar o cofre leva os descansos do material; o antigo vale até a obra terminar", () => {
    const b = bankWith({ founder: 20000 });
    for (const [material, n] of [["carvalho-reforcado", 1], ["pedra", 2], ["ferro", 3], ["mithral", 4], ["adamantina", 5]]) {
      const r = buyVault(b, { material, size: "camara" });
      expect(r.item.readyAtRest).toBe(b.clock.rest + n);
    }
    let x = buyVault(b, { material: "ferro", size: "armario" }).bank;
    x = rests(x, 2).bank;
    expect(x.vault).toMatchObject({ material: "carvalho-reforcado", size: "arca" });
    const done = rests(x, 1);
    expect(done.bank.vault).toMatchObject({ material: "ferro", size: "armario", enchantments: [] });
    expect(done.events[0]).toMatchObject({ type: "vault-completed", text: "Cofre novo pronto: Armário de ferro." });
    expect(constructionsOf(done.bank, "vault")).toEqual([]);
  });

  it("[R-COF-02] erros: material/tamanho inválidos, mesmo cofre, troca já em andamento", () => {
    const b = bankWith({ founder: 5000 });
    expect(code(() => buyVault(b, { material: "vidro", size: "arca" }))).toBe("UNKNOWN_VAULT_MATERIAL");
    expect(code(() => buyVault(b, { material: "ferro", size: "caixa" }))).toBe("UNKNOWN_VAULT_SIZE");
    expect(code(() => buyVault(b))).toBe("UNKNOWN_VAULT_MATERIAL");
    expect(code(() => buyVault(b, { material: "carvalho-reforcado", size: "arca" }))).toBe("SAME_VAULT");
    const started = buyVault(b, { material: "pedra", size: "arca" }).bank;
    expect(code(() => buyVault(started, { material: "ferro", size: "arca" }))).toBe("VAULT_CHANGE_IN_PROGRESS");
  });

  it("[R-COF-15] [R-COF-27] não troca para um cofre menor que gemas, objetos e depósitos (D-141); ouro do fundador não bloqueia", () => {
    // arca de 3.000 (v1.1): 1.500 de depósitos + 1.700 de gema/cliente não cabem
    const b = bankWith({ material: "pedra", size: "armario", founder: 3000 });
    b.deposits.city = 1500;
    b.funds.items = [{ id: "g", name: "Gema", value: 1700 }];
    expect(code(() => buyVault(b, { material: "ferro", size: "arca" }))).toBe("VAULT_TOO_SMALL");
    b.funds.items = [];
    b.clients = [{ id: "c", clientId: "x", amount: 1700 }];
    expect(code(() => buyVault(b, { material: "ferro", size: "arca" }))).toBe("VAULT_TOO_SMALL");
    b.clients = [];
    const r = buyVault(b, { material: "ferro", size: "arca" });
    expect(r.bank.funds.founder).toBe(2400);
  });

  it("[R-COF-26] [R-COF-27] ao concluir um cofre menor, o ouro do fundador excedente vai para a ficha", () => {
    const b = bankWith({ material: "pedra", size: "armario", founder: 3000 });
    b.deposits.city = 2500; // arca de 3.000 (v1.1): sobram 500 para o fundador
    let x = buyVault(b, { material: "ferro", size: "arca" }).bank; // fundador fica com 2400
    const done = rests(x, 3);
    expect(done.bank.funds.founder).toBe(500);
    expect(done.events.find((e) => e.type === "overflow")).toMatchObject({ amount: 1900 });
  });

  it("[R-COF-26] se depósitos cresceram durante a obra e não cabem, aviso + pendência ao mestre", () => {
    const b = bankWith({ material: "pedra", size: "armario", founder: 600 });
    let x = buyVault(b, { material: "ferro", size: "arca" }).bank;
    x.deposits.city = 3500; // 500 além da arca de 3.000 (v1.1)
    const item = x.construction[0];
    const r = completeVault(x, item);
    expect(r.bank.funds.founder).toBe(0);
    expect(r.events.find((e) => e.type === "vault-overfull")).toMatchObject({ shortfall: 500 });
    expect(r.pending[0]).toMatchObject({ kind: "vault-overfull", context: { shortfall: 500 } });
  });

  it("[R-ENC-04] todos os encantamentos se perdem ao trocar de cofre; PV voltam cheios; aviso na compra", () => {
    const b = bankWith({ material: "pedra", size: "armario", founder: 5000, hp: 3, enchantments: [ench("tempera-ana"), "olho-vigilante"] });
    const bought = buyVault(b, { material: "ferro", size: "armario" });
    expect(bought.events.at(-1)).toMatchObject({ type: "vault-enchantments-warning" });
    const r = completeVault(bought.bank, bought.item);
    expect(r.bank.vault.enchantments).toEqual([]);
    expect(r.bank.vault.hp).toBeUndefined();
    expect(vaultStats(r.bank).hp).toBe(60);
    expect(r.events[1]).toMatchObject({ type: "vault-enchantments-lost", text: "Encantamentos perdidos com a troca de cofre: Têmpera Anã, Olho Vigilante." });
    expect(r.pending).toEqual([]);
  });

  it("[R-ENC-04] [R-ENC-21] encantamento em obra é cancelado sem reembolso quando o cofre novo fica pronto (D-142)", () => {
    let b = bankWith({ material: "pedra", size: "armario", founder: 5000 });
    b = buyEnchantment(b, "olho-vigilante").bank;
    const bought = buyVault(b, { material: "pedra", size: "camara" });
    expect(bought.events.at(-1).type).toBe("vault-enchantments-warning");
    const r = completeVault(bought.bank, bought.item);
    expect(r.bank.construction).toEqual([]);
    expect(r.events.find((e) => e.type === "construction-cancelled").text).toMatch(/sem reembolso/);
    expect(r.bank.funds.founder).toBe(5000 - 2000 - 1500);
  });

  it("[R-ENC-04] [R-ENC-21] encantamento e cofre novo prontos no mesmo descanso: o encantamento se perde (fila em ordem)", () => {
    let b = bankWith({ founder: 1100 });
    b = buyEnchantment(b, "tempera-ana").bank; // pronto em 2 descansos
    b = buyVault(b, { material: "pedra", size: "arca" }).bank; // pronto em 2 descansos
    const done = rests(b, 2);
    expect(done.bank.vault).toMatchObject({ material: "pedra", size: "arca", enchantments: [] });
    expect(done.events.map((e) => e.type)).toEqual(["enchantment-completed", "vault-completed", "vault-enchantments-lost"]);
  });

  it("[R-ENC-04] o encantamento grátis do arquimago também se perde; pendência para escolher outro (D-145)", () => {
    const b = bankWith({ material: "pedra", size: "camara", founder: 5000, enchantments: [ench("tempera-ana", "arquimago", "cli-1")] });
    b.clients = [ARQ];
    const bought = buyVault(b, { material: "ferro", size: "camara" });
    const r = completeVault(bought.bank, bought.item);
    expect(r.pending).toHaveLength(1);
    expect(r.pending[0]).toMatchObject({ kind: "choose-free-enchantment", context: { clientId: "cli-1" } });
    expect(r.pending[0].options).toHaveLength(8);
    const again = grantClientEnchantment(r.bank, "olho-vigilante", { clientId: "cli-1" });
    expect(vaultStats(again.bank).enchantments[0]).toMatchObject({ id: "olho-vigilante", source: "arquimago" });
  });

  it("[R-COF-24] completeVault valida a obra", () => {
    const b = bankWith();
    expect(code(() => completeVault(b, { kind: "enchantment" }))).toBe("INVALID_CONSTRUCTION");
    expect(code(() => completeVault(b, null))).toBe("INVALID_CONSTRUCTION");
    expect(code(() => completeVault(b, { kind: "vault", id: "v" }))).toBe("UNKNOWN_VAULT_MATERIAL");
  });
});

describe("vault — encantamentos", () => {
  it("[R-ENC-19] aplicar encantamento é uma obra com custo e descansos da tabela", () => {
    const b = bankWith({ size: "camara", founder: 3000 });
    const r = buyEnchantment(b, "olho-vigilante");
    expect(r.item).toMatchObject({ kind: "enchantment", targetId: "olho-vigilante", cost: 2000, readyAtRest: b.clock.rest + 4 });
    expect(r.bank.funds.founder).toBe(1000);
    expect(r.bank.ledger.at(-1)).toMatchObject({ type: "encantamento", amount: -2000 });
    expect(vaultStats(rests(r.bank, 3).bank).enchantments).toEqual([]);
    const done = rests(r.bank, 4);
    expect(done.bank.vault.enchantments).toEqual([ench("olho-vigilante")]);
    expect(done.events[0]).toMatchObject({ type: "enchantment-completed", enchantmentId: "olho-vigilante" });
    const ext = buyEnchantment(b, "tempera-ana", undefined, { source: "external" });
    expect(ext.bank.funds.founder).toBe(3000);
    expect(buyEnchantment(b, "tempera-ana", undefined, null).bank.ledger).toEqual(b.ledger);
  });

  it("[R-ENC-19] concluir a obra direto (ainda na fila) a retira da fila", () => {
    const r = buyEnchantment(bankWith({ founder: 1000 }), "tempera-ana");
    const done = completeEnchantment(r.bank, r.item);
    expect(done.bank.construction).toEqual([]);
    expect(vaultStats(done.bank).ac).toBe(17);
  });

  it("[R-ENC-19] encantamentos de obras diferentes correm em paralelo", () => {
    let b = bankWith({ size: "camara", founder: 5000 });
    b = buyEnchantment(b, "tempera-ana").bank;
    b = buyEnchantment(b, "selo-das-cinzas").bank;
    const done = rests(b, 2).bank;
    expect(done.vault.enchantments.map((e) => e.id)).toEqual(["tempera-ana", "selo-das-cinzas"]);
  });

  it("[R-ENC-02] limite por tamanho conta instalados + em obra (arca 1, armário 2, câmara 3)", () => {
    const arca = bankWith({ founder: 10000 });
    const one = buyEnchantment(arca, "tempera-ana").bank;
    expect(code(() => buyEnchantment(one, "selo-das-cinzas"))).toBe("ENCHANTMENT_LIMIT");
    expect(enchantmentSlots(one)).toEqual({ max: 1, installed: 0, inProgress: 1, used: 1, free: 0 });
    const armario = bankWith({ size: "armario", founder: 10000, enchantments: [ench("tempera-ana")] });
    const two = buyEnchantment(armario, "selo-das-cinzas").bank;
    expect(code(() => buyEnchantment(two, "olho-vigilante"))).toBe("ENCHANTMENT_LIMIT");
    const camara = bankWith({ size: "camara", founder: 10000, enchantments: [ench("tempera-ana"), ench("selo-das-cinzas")] });
    const three = buyEnchantment(camara, "olho-vigilante").bank;
    expect(code(() => buyEnchantment(three, "peso-da-montanha"))).toBe("ENCHANTMENT_LIMIT");
    expect(enchantmentSlots(camara)).toEqual({ max: 3, installed: 2, inProgress: 0, used: 2, free: 1 });
  });

  it("[R-ENC-03] cada encantamento só pode ser aplicado uma vez (instalado ou em obra)", () => {
    const b = bankWith({ size: "camara", founder: 10000, enchantments: [ench("tempera-ana")] });
    expect(code(() => buyEnchantment(b, "tempera-ana"))).toBe("ENCHANTMENT_ALREADY_APPLIED");
    const inProgress = buyEnchantment(b, "selo-das-cinzas").bank;
    expect(code(() => buyEnchantment(inProgress, "selo-das-cinzas"))).toBe("ENCHANTMENT_ALREADY_APPLIED");
    const item = inProgress.construction[0];
    const twice = { ...inProgress, vault: { ...inProgress.vault, enchantments: [...inProgress.vault.enchantments, ench("selo-das-cinzas")] } };
    expect(code(() => completeEnchantment(twice, item))).toBe("ENCHANTMENT_ALREADY_APPLIED");
  });

  it("[R-ENC-21] não se aplica encantamento enquanto o cofre novo está sendo montado (D-142)", () => {
    const b = buyVault(bankWith({ founder: 5000 }), { material: "pedra", size: "camara" }).bank;
    expect(code(() => buyEnchantment(b, "tempera-ana"))).toBe("VAULT_CHANGE_IN_PROGRESS");
  });

  it("[R-ENC-19] erros: encantamento desconhecido e obra de outro tipo", () => {
    const b = bankWith({ founder: 5000 });
    expect(code(() => buyEnchantment(b, "nada"))).toBe("UNKNOWN_ENCHANTMENT");
    expect(code(() => completeEnchantment(b, { kind: "vault" }))).toBe("INVALID_CONSTRUCTION");
    expect(code(() => completeEnchantment(b, undefined))).toBe("INVALID_CONSTRUCTION");
  });

  it("[R-ENC-15] Veios concluído num cofre danificado: PV atuais ficam, o máximo sobe", () => {
    let b = bankWith({ size: "camara", founder: 5000, hp: 10 });
    b = rests(buyEnchantment(b, "veios-de-ferro-vivo").bank, 3).bank;
    expect(vaultStats(b)).toMatchObject({ hp: 10, maxHp: 67 }); // 45 × 1,5 = 67,5 → 67 (D-147)
  });
});

describe("vault — encantamento grátis do arquimago (D-51)", () => {
  function arqBank(opts = {}) {
    const b = bankWith({ size: "camara", ...opts });
    b.clients = [ARQ, { id: "cli-2", clientId: "fundos-do-templo", amount: 0 }];
    return b;
  }

  it("[R-ENC-20] o arquimago concede um encantamento gratuito, na hora, sem obra nem custo", () => {
    const b = arqBank({ founder: 0 });
    const r = grantClientEnchantment(b, "pele-que-se-fecha", { clientId: "cli-1" });
    expect(r.bank.vault.enchantments).toEqual([ench("pele-que-se-fecha", "arquimago", "cli-1")]);
    expect(r.bank.construction).toEqual([]);
    expect(r.bank.ledger).toEqual(b.ledger);
    expect(r.events[0]).toMatchObject({ type: "enchantment-granted", clientId: "cli-1" });
    expect(vaultStats(r.bank).regen).toBe(10);
  });

  it("[R-ENC-02] [R-ENC-20] o encantamento grátis ocupa vaga do tamanho (D-140) e não pode repetir outro", () => {
    const full = arqBank({ enchantments: [ench("tempera-ana"), ench("selo-das-cinzas"), ench("olho-vigilante")] });
    expect(code(() => grantClientEnchantment(full, "peso-da-montanha", { clientId: "cli-1" }))).toBe("ENCHANTMENT_LIMIT");
    const b = arqBank({ enchantments: [ench("tempera-ana")] });
    expect(code(() => grantClientEnchantment(b, "tempera-ana", { clientId: "cli-1" }))).toBe("ENCHANTMENT_ALREADY_APPLIED");
    const granted = grantClientEnchantment(b, "selo-das-cinzas", { clientId: "cli-1" }).bank;
    expect(enchantmentSlots(granted).used).toBe(2);
    expect(code(() => buyEnchantment({ ...granted, funds: { ...granted.funds, founder: 5000 } }, "selo-das-cinzas"))).toBe("ENCHANTMENT_ALREADY_APPLIED");
  });

  it("[R-ENC-03] um encantamento grátis por cliente; só clientes elegíveis", () => {
    const b = grantClientEnchantment(arqBank(), "tempera-ana", { clientId: "cli-1" }).bank;
    expect(code(() => grantClientEnchantment(b, "olho-vigilante", { clientId: "cli-1" }))).toBe("CLIENT_ENCHANTMENT_EXISTS");
    expect(code(() => grantClientEnchantment(b, "olho-vigilante", { clientId: "cli-2" }))).toBe("NOT_ELIGIBLE");
    expect(code(() => grantClientEnchantment(b, "olho-vigilante", { clientId: "zzz" }))).toBe("NOT_FOUND");
    expect(code(() => grantClientEnchantment(b, "olho-vigilante"))).toBe("NOT_FOUND");
    expect(code(() => grantClientEnchantment(b, "nada", { clientId: "cli-1" }))).toBe("UNKNOWN_ENCHANTMENT");
  });

  it("[R-ENC-15] quando o cliente sai, o encantamento some e os PV são limitados ao novo máximo", () => {
    let b = grantClientEnchantment(arqBank({ enchantments: [ench("tempera-ana")] }), "veios-de-ferro-vivo", { clientId: "cli-1" }).bank;
    expect(vaultStats(b).maxHp).toBe(67);
    b = { ...b, vault: { ...b.vault, hp: 60 } };
    const r = removeClientEnchantment(b, "cli-1");
    expect(r.bank.vault.enchantments).toEqual([ench("tempera-ana")]);
    expect(r.bank.vault.hp).toBeUndefined();
    expect(vaultStats(r.bank).hp).toBe(45);
    expect(r.events[0]).toMatchObject({ type: "enchantment-removed", text: "O arquimago deixou de ser cliente: o cofre perde Veios de Ferro Vivo." });
    const hurt = removeClientEnchantment({ ...b, vault: { ...b.vault, hp: 20 } }, "cli-1");
    expect(hurt.bank.vault.hp).toBe(20);
    const full = removeClientEnchantment({ ...b, vault: { ...b.vault, hp: undefined } }, "cli-1");
    expect(vaultStats(full.bank).hp).toBe(45);
  });

  it("[R-ENC-04] remover sem encantamento do cliente não muda nada", () => {
    const b = arqBank({ enchantments: [ench("tempera-ana")] });
    const r = removeClientEnchantment(b, "cli-1");
    expect(r.bank).toEqual(b);
    expect(r.events).toEqual([]);
  });
});

describe("vault — dano e conserto (assalto narrado)", () => {
  it("[R-COF-22] [R-COF-28] dano normal reduz PV; resistência = metade para baixo; vulnerabilidade = dobro; imunidade = 0", () => {
    const stone = bankWith({ material: "pedra" }); // 27 PV
    expect(damageVault(stone, 10, "concussao")).toMatchObject({ dealt: 10, hp: 17, destroyed: false });
    expect(damageVault(stone, 7, "perfurante").dealt).toBe(3);
    expect(damageVault(stone, 7, "trovejante").dealt).toBe(14);
    expect(damageVault(stone, 50, "psiquico").dealt).toBe(0);
    const r = damageVault(stone, 7, "perfurante");
    expect(r.bank.vault.hp).toBe(24);
    expect(r.events[0].text).toBe("O cofre sofre 3 de dano Perfurante (resistente): 24/27 PV.");
    expect(damageVault(stone, 0, "concussao").bank.vault.hp).toBeUndefined();
  });

  it("[R-COF-22] resistência e vulnerabilidade ao mesmo tipo: metade e depois dobro (D-146)", () => {
    const catalog = { ...defaultCatalog() };
    catalog.materials = { ...catalog.materials, vidro: { ...catalog.materials.pedra, id: "vidro", resistances: ["trovejante"] } };
    catalog.vaultGrid = { ...catalog.vaultGrid, vidro: catalog.vaultGrid.pedra };
    expect(damageVault(bankWith({ material: "vidro" }), 7, "trovejante", {}, { catalog }).dealt).toBe(6);
  });

  it("[R-COF-22] crítico soma o dano extra; na adamantina o crítico vira acerto normal", () => {
    const iron = bankWith({ material: "ferro" });
    expect(damageVault(iron, 10, "concussao", { critical: true, criticalBonus: 8 }).dealt).toBe(18);
    expect(damageVault(iron, 10, "concussao", { criticalBonus: 8 }).dealt).toBe(10);
    const ad = bankWith({ material: "adamantina" });
    const r = damageVault(ad, 10, "energetico", { critical: true, criticalBonus: 8 });
    expect(r.dealt).toBe(10);
    expect(r.events[0].text).toMatch(/crítico vira acerto normal/);
    expect(damageVault(ad, 10, "concussao", { critical: true, criticalBonus: 8 }).dealt).toBe(5);
  });

  it("[R-ENC-16] com Selo das Cinzas o fogo não fere nem o carvalho", () => {
    const b = bankWith({ enchantments: [ench("selo-das-cinzas")] });
    expect(damageVault(b, 20, "igneo").dealt).toBe(0);
    expect(damageVault(bankWith(), 20, "igneo")).toMatchObject({ dealt: 40, hp: 0, destroyed: true });
  });

  it("[R-COF-22] [R-COF-28] cofre a 0 PV é destruído (evento só na primeira vez)", () => {
    const r = damageVault(bankWith(), 18, "concussao");
    expect(r.destroyed).toBe(true);
    expect(r.events.map((e) => e.type)).toEqual(["vault-damaged", "vault-destroyed"]);
    const again = damageVault(r.bank, 5, "concussao");
    expect(again.events.map((e) => e.type)).toEqual(["vault-damaged"]);
    expect(again.hp).toBe(0);
  });

  it("[R-COF-22] erros de dano: valor e tipo inválidos", () => {
    const b = bankWith();
    expect(code(() => damageVault(b, -1, "concussao"))).toBe("INVALID_AMOUNT");
    expect(code(() => damageVault(b, "5", "concussao"))).toBe("INVALID_AMOUNT");
    expect(code(() => damageVault(b, 5, "concussao", { critical: true, criticalBonus: NaN }))).toBe("INVALID_AMOUNT");
    expect(code(() => damageVault(b, 5, "luz"))).toBe("UNKNOWN_DAMAGE_TYPE");
    expect(damageVault(b, 5, "concussao", undefined).dealt).toBe(5);
  });

  it("[R-COF-28] conserto parcial e total", () => {
    const b = bankWith({ hp: 4 });
    const part = repairVault(b, 5);
    expect(part.hp).toBe(9);
    expect(part.bank.vault.hp).toBe(9);
    expect(part.events[0]).toMatchObject({ type: "vault-repaired", amount: 5 });
    const over = repairVault(b, 100);
    expect(over.hp).toBe(18);
    expect(over.bank.vault.hp).toBeUndefined();
    expect(repairVault(b).hp).toBe(18);
    expect(repairVault(b, null).hp).toBe(18);
    expect(code(() => repairVault(b, -2))).toBe("INVALID_AMOUNT");
  });

  it("[R-ENC-10] Pele que se Fecha: +10 PV no início da rodada enquanto tiver ao menos 1 PV", () => {
    const pele = [ench("pele-que-se-fecha")];
    const r = vaultRoundStart(bankWith({ size: "armario", enchantments: pele, hp: 5 }));
    expect(r).toMatchObject({ healed: 10 });
    expect(r.bank.vault.hp).toBe(15);
    expect(r.events[0].type).toBe("vault-regenerated");
    const top = vaultRoundStart(bankWith({ size: "armario", enchantments: pele, hp: 22 }));
    expect(top.healed).toBe(5);
    expect(top.bank.vault.hp).toBeUndefined();
    expect(vaultRoundStart(bankWith({ size: "armario", enchantments: pele, hp: 0 })).healed).toBe(0);
    expect(vaultRoundStart(bankWith({ size: "armario", enchantments: pele })).healed).toBe(0);
    const none = vaultRoundStart(bankWith({ hp: 5 }));
    expect(none).toMatchObject({ healed: 0, events: [] });
    expect(none.bank.vault.hp).toBe(5);
  });
});

describe("vault — correções da revisão F04", () => {
  it("[R-ENC-04] encantamento pago para o cofre antigo se perde se o cofre novo for aplicado antes (D-147)", async () => {
    const { createBank } = await import("../../scripts/rules/state.mjs");
    const v = await import("../../scripts/rules/vault.mjs");
    let { bank } = createBank({ id: "b", name: "B", founderActorId: "a", settlement: "V", authorized: true });
    bank = { ...bank, level: 1, funds: { ...bank.funds, founder: 20000 } };
    const ench = v.buyEnchantment(bank, "tempera-ana");
    const swapped = { ...ench.bank, vault: { ...ench.bank.vault, material: "pedra" } };
    const r = v.completeEnchantment(swapped, ench.item);
    expect(r.events[0].type).toBe("enchantment-lost");
    expect(r.bank.vault.enchantments).toEqual([]);
    expect(r.bank.construction.some(x => x.id === ench.item.id)).toBe(false);
  });
});
