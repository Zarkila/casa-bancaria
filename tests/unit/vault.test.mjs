import { describe, it, expect } from "vitest";
import {
  vaultStats, vaultSecurity, enchantmentSlots, buyVault, completeVault, buyEnchantment, completeEnchantment,
  grantClientEnchantment, removeClientEnchantment, damageVault, repairVault, vaultRoundStart,
  vaultQuote, vaultCredit, acceptIncludedVault, applyLevelVault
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
  b.vault = { material, size, enchantments, credit: null };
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
      { id: "tempera-ana", name: "Têmpera Anã", source: "obra", clientId: null, text: "CA +2", countsTowardLimit: true }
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
  it("[R-COF-02] trocar de material paga o preço integral do novo (não a diferença) e perde os encantamentos", () => {
    const b = bankWith({ material: "pedra", size: "arca", founder: 2000 });
    const r = buyVault(b, { material: "ferro", size: "armario" });
    expect(r.bank.funds.founder).toBe(600);
    expect(r.item).toMatchObject({
      kind: "vault", targetId: "ferro-armario", cost: 1400,
      data: { material: "ferro", size: "armario", change: "material-change", credit: 0 }
    });
    expect(r.quote).toMatchObject({ kind: "material-change", fullPrice: 1400, price: 1400, credit: 0, cost: 1400, keepsEnchantments: false });
    expect(r.bank.ledger.at(-1)).toMatchObject({ type: "cofre", amount: -1400, source: "vault" });
    expect(r.events.map((e) => e.type)).toEqual(["payment", "construction-started"]);
  });

  it("[R-COF-31] ampliar mantendo o material custa só a diferença de preço entre os tamanhos", () => {
    const b = bankWith({ material: "pedra", size: "arca", founder: 1000 });
    const r = buyVault(b, { material: "pedra", size: "armario" });
    expect(r.bank.funds.founder).toBe(600); // 700 − 300
    expect(r.item).toMatchObject({ cost: 400, data: { change: "upgrade" } });
    expect(r.quote).toMatchObject({ kind: "upgrade", fullPrice: 700, price: 400, cost: 400, keepsEnchantments: true });
    expect(vaultQuote(b, { material: "pedra", size: "camara" }).cost).toBe(1200); // 1.500 − 300
  });

  it("[R-COF-31] [R-ENC-04] ao ampliar mantendo o material os encantamentos continuam e os PV voltam cheios", () => {
    const b = bankWith({ material: "ferro", size: "arca", founder: 5000, hp: 3, enchantments: [ench("tempera-ana")] });
    const bought = buyVault(b, { material: "ferro", size: "armario" });
    expect(bought.events.map((e) => e.type)).not.toContain("vault-enchantments-warning");
    expect(bought.quote.enchantmentsKept).toEqual(["tempera-ana"]);
    expect(bought.quote.text).toBe("Armário de ferro: 800 po (diferença de 800 po entre os tamanhos) — os encantamentos continuam.");
    const done = completeVault(bought.bank, bought.item);
    expect(done.bank.vault).toMatchObject({ material: "ferro", size: "armario", enchantments: [ench("tempera-ana")] });
    expect(done.bank.vault.hp).toBeUndefined();
    expect(done.events.map((e) => e.type)).toEqual(["vault-completed"]);
    expect(vaultStats(done.bank).ac).toBe(21);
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
      expect(r.quote.rests).toBe(n);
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
    expect(code(() => vaultQuote(b, { material: "carvalho-reforcado", size: "arca" }))).toBe("SAME_VAULT");
    const started = buyVault(b, { material: "pedra", size: "arca" }).bank;
    expect(code(() => buyVault(started, { material: "ferro", size: "arca" }))).toBe("VAULT_CHANGE_IN_PROGRESS");
  });

  it("[R-COF-15] [R-COF-27] não troca para um cofre menor que os depósitos da cidade + clientes; ouro, gemas e objetos não bloqueiam", () => {
    const b = bankWith({ material: "pedra", size: "armario", founder: 30000 });
    b.deposits.city = 1500;
    b.clients = [{ id: "c", clientId: "x", amount: 1700 }];
    expect(code(() => buyVault(b, { material: "ferro", size: "arca" }))).toBe("VAULT_TOO_SMALL");
    expect(vaultQuote(b, { material: "ferro", size: "arca" })).toMatchObject({ fits: false, capacity: 3000, limited: 3200 });
    b.clients = [];
    b.funds.items = [{ id: "g", name: "Gema", value: 9000 }];
    const r = buyVault(b, { material: "ferro", size: "arca" });
    expect(r.bank.funds.founder).toBe(29400);
    const done = completeVault(r.bank, r.item);
    expect(done.bank.funds).toEqual({ founder: 29400, items: [{ id: "g", name: "Gema", value: 9000 }] });
    expect(done.events.map((e) => e.type)).toEqual(["vault-completed"]);
  });

  it("[R-COF-27] reduzir mantendo o material: preço integral (sem diferença) e o ouro do fundador fica no cofre", () => {
    const b = bankWith({ material: "pedra", size: "armario", founder: 3000 });
    b.deposits.city = 2500;
    const bought = buyVault(b, { material: "pedra", size: "arca" });
    expect(bought.quote).toMatchObject({ kind: "downgrade", price: 300, cost: 300, keepsEnchantments: true });
    const done = rests(bought.bank, 2);
    expect(done.bank.funds.founder).toBe(2700);
    expect(done.bank.vault).toMatchObject({ material: "pedra", size: "arca" });
    expect(done.events.map((e) => e.type)).not.toContain("overflow");
  });

  it("[R-COF-27] [R-ENC-02] reduzir mantendo o material conserva os encantamentos mais antigos até o limite do novo tamanho (D-323)", () => {
    const b = bankWith({ material: "pedra", size: "camara", founder: 5000, enchantments: [ench("tempera-ana"), ench("olho-vigilante"), ench("selo-das-cinzas")] });
    const bought = buyVault(b, { material: "pedra", size: "arca" });
    expect(bought.quote).toMatchObject({ enchantmentsKept: ["tempera-ana"], enchantmentsLost: ["olho-vigilante", "selo-das-cinzas"] });
    expect(bought.quote.text).toBe("Arca de pedra: 300 po (preço 300 po) — perde 2 encantamento(s) que não cabem no novo tamanho.");
    expect(bought.events.at(-1)).toMatchObject({
      type: "vault-enchantments-warning", text: "O cofre menor aceita menos encantamentos: 2 se perderão ao concluir."
    });
    const done = completeVault(bought.bank, bought.item);
    expect(done.bank.vault.enchantments).toEqual([ench("tempera-ana")]);
    expect(done.events[1]).toMatchObject({
      type: "vault-enchantments-lost", text: "Encantamentos que não cabem no cofre menor se perdem: Olho Vigilante, Selo das Cinzas."
    });
  });

  it("[R-COF-27] se depósitos cresceram durante a obra e não cabem, aviso + pendência ao mestre", () => {
    const b = bankWith({ material: "pedra", size: "armario", founder: 600 });
    let x = buyVault(b, { material: "ferro", size: "arca" }).bank;
    x.deposits.city = 3500; // 500 além da arca de 3.000 (v1.1)
    const item = x.construction[0];
    const r = completeVault(x, item);
    expect(r.bank.funds.founder).toBe(0);
    expect(r.bank.deposits.city).toBe(3500);
    expect(r.events.find((e) => e.type === "vault-overfull")).toMatchObject({ shortfall: 500 });
    expect(r.pending[0]).toMatchObject({ kind: "vault-overfull", context: { shortfall: 500 } });
  });

  it("[R-ENC-04] trocar o MATERIAL perde todos os encantamentos; PV voltam cheios; aviso na compra", () => {
    const b = bankWith({ material: "pedra", size: "armario", founder: 5000, hp: 3, enchantments: [ench("tempera-ana"), "olho-vigilante"] });
    const bought = buyVault(b, { material: "ferro", size: "armario" });
    expect(bought.events.at(-1)).toMatchObject({
      type: "vault-enchantments-warning", text: "Ao trocar o material do cofre, todos os encantamentos se perdem (2 instalado(s) ou em obra)."
    });
    expect(bought.quote.text).toBe("Armário de ferro: 1400 po (preço 1400 po) — troca de material: todos os encantamentos se perdem.");
    const r = completeVault(bought.bank, bought.item);
    expect(r.bank.vault.enchantments).toEqual([]);
    expect(r.bank.vault.hp).toBeUndefined();
    expect(vaultStats(r.bank).hp).toBe(60);
    expect(r.events[1]).toMatchObject({ type: "vault-enchantments-lost", text: "Encantamentos perdidos com a troca de material: Têmpera Anã, Olho Vigilante." });
    expect(r.pending).toEqual([]);
  });

  it("[R-ENC-04] [R-ENC-21] trocar o material cancela sem reembolso o encantamento em obra (D-142)", () => {
    let b = bankWith({ material: "pedra", size: "armario", founder: 6000 });
    b = buyEnchantment(b, "olho-vigilante").bank;
    const bought = buyVault(b, { material: "ferro", size: "camara" });
    expect(bought.quote.enchantmentsCancelled).toBe(1);
    expect(bought.events.at(-1).type).toBe("vault-enchantments-warning");
    expect(code(() => buyEnchantment(bought.bank, "tempera-ana"))).toBe("VAULT_CHANGE_IN_PROGRESS");
    const r = completeVault(bought.bank, bought.item);
    expect(r.bank.construction).toEqual([]);
    expect(r.events.find((e) => e.type === "construction-cancelled").text).toMatch(/sem reembolso.*material/);
    expect(r.bank.funds.founder).toBe(6000 - 2000 - 3000);
  });

  it("[R-ENC-21] [R-COF-31] ampliar mantendo o material não cancela o encantamento em obra e permite encomendar outro (D-324)", () => {
    let b = bankWith({ material: "pedra", size: "armario", founder: 5000 });
    b = buyEnchantment(b, "olho-vigilante").bank; // 4 descansos
    const bought = buyVault(b, { material: "pedra", size: "camara" }); // 2 descansos, 800 po
    expect(bought.quote).toMatchObject({ enchantmentsCancelled: 0, cost: 800 });
    const more = buyEnchantment(bought.bank, "tempera-ana"); // vagas pelo tamanho atual (armário: 2)
    expect(code(() => buyEnchantment(more.bank, "selo-das-cinzas"))).toBe("ENCHANTMENT_LIMIT");
    const done = rests(more.bank, 4);
    expect(done.bank.vault).toMatchObject({ material: "pedra", size: "camara" });
    expect(done.bank.vault.enchantments.map((e) => e.id)).toEqual(["tempera-ana", "olho-vigilante"]);
    expect(done.events.map((e) => e.type)).not.toContain("construction-cancelled");
  });

  it("[R-ENC-21] durante uma redução não se encomenda encantamento; o que estava em obra só entra se houver vaga", () => {
    let b = bankWith({ material: "pedra", size: "armario", founder: 5000, enchantments: [ench("tempera-ana")] });
    b = buyEnchantment(b, "olho-vigilante").bank;
    const bought = buyVault(b, { material: "pedra", size: "arca" });
    expect(code(() => buyEnchantment(bought.bank, "selo-das-cinzas"))).toBe("VAULT_CHANGE_IN_PROGRESS");
    const done = rests(bought.bank, 4);
    expect(done.bank.vault.enchantments).toEqual([ench("tempera-ana")]);
    expect(done.events.find((e) => e.type === "enchantment-lost").text).toBe("Olho Vigilante se perdeu: o cofre não tem mais vaga de encantamento.");
  });

  it("[R-ENC-04] [R-ENC-21] encantamento e cofre novo prontos no mesmo descanso: o encantamento se perde (fila em ordem)", () => {
    let b = bankWith({ founder: 1100 });
    b = buyEnchantment(b, "tempera-ana").bank; // pronto em 2 descansos
    b = buyVault(b, { material: "pedra", size: "arca" }).bank; // pronto em 2 descansos
    const done = rests(b, 2);
    expect(done.bank.vault).toMatchObject({ material: "pedra", size: "arca", enchantments: [] });
    expect(done.events.map((e) => e.type)).toEqual(["enchantment-completed", "vault-completed", "vault-enchantments-lost"]);
  });

  it("[R-ENC-04] o encantamento grátis do arquimago se perde na troca de material; pendência para escolher outro (D-145)", () => {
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

  it("[R-ENC-20] o encantamento do arquimago fica fora do limite: continua ao reduzir o cofre mantendo o material", () => {
    const b = bankWith({ material: "pedra", size: "armario", founder: 5000, enchantments: [ench("tempera-ana"), ench("olho-vigilante"), ench("selo-das-cinzas", "arquimago", "cli-1")] });
    b.clients = [ARQ];
    const bought = buyVault(b, { material: "pedra", size: "arca" });
    expect(bought.quote).toMatchObject({ enchantmentsKept: ["tempera-ana", "selo-das-cinzas"], enchantmentsLost: ["olho-vigilante"] });
    const r = completeVault(bought.bank, bought.item);
    expect(r.bank.vault.enchantments.map((e) => e.id)).toEqual(["tempera-ana", "selo-das-cinzas"]);
    expect(r.pending).toEqual([]);
  });

  it("[R-COF-24] completeVault valida a obra", () => {
    const b = bankWith();
    expect(code(() => completeVault(b, { kind: "enchantment" }))).toBe("INVALID_CONSTRUCTION");
    expect(code(() => completeVault(b, null))).toBe("INVALID_CONSTRUCTION");
    expect(code(() => completeVault(b, { kind: "vault", id: "v" }))).toBe("UNKNOWN_VAULT_MATERIAL");
  });
});

describe("vault — cofre de carvalho incluso por nível e crédito (D-300)", () => {
  const credit = (size, value) => ({ size, value });
  function withCredit(opts, c = credit("armario", 200)) {
    const b = bankWith(opts);
    b.vault.credit = c;
    return b;
  }

  it("[R-COF-29] cofre de carvalho menor que o do nível vira o carvalho do novo tamanho, com os encantamentos", () => {
    const b = bankWith({ enchantments: [ench("tempera-ana")], hp: 4 });
    const r = applyLevelVault(b, 2);
    expect(r.bank.vault).toEqual({ material: "carvalho-reforcado", size: "armario", enchantments: [ench("tempera-ana")], credit: null });
    expect(r.events[0]).toMatchObject({
      type: "vault-included-upgraded",
      text: "O nível inclui um armário de carvalho reforçado: o cofre de carvalho foi ampliado, com os encantamentos."
    });
    expect(r.pending).toEqual([]);
    expect(applyLevelVault(r.bank, 3).bank.vault).toMatchObject({ size: "camara", enchantments: [ench("tempera-ana")] });
  });

  it("[R-COF-29] quem já tem cofre do mesmo tamanho ou maior não recebe outro e não perde o que tem", () => {
    for (const [material, size, level] of [["ferro", "armario", 2], ["pedra", "camara", 2], ["carvalho-reforcado", "arca", 1], ["mithral", "camara", 3]]) {
      const b = bankWith({ material, size, enchantments: [ench("tempera-ana")] });
      const r = applyLevelVault(b, level);
      expect(r.bank).toEqual(b);
      expect(r.events).toEqual([]);
    }
    expect(applyLevelVault(bankWith(), 0).events).toEqual([]); // nível sem cofre incluso
  });

  it("[R-COF-30] cofre de outro material menor que o do nível: mantém o cofre e ganha crédito do carvalho do tamanho", () => {
    const b = bankWith({ material: "ferro", size: "arca", enchantments: [ench("tempera-ana")] });
    const r = applyLevelVault(b, 2);
    expect(r.bank.vault).toMatchObject({ material: "ferro", size: "arca", enchantments: [ench("tempera-ana")], credit: { size: "armario", value: 200 } });
    expect(r.events[0]).toMatchObject({ type: "vault-credit-granted", size: "armario", value: 200, upgradeCost: 600 });
    expect(r.events[0].text).toBe(
      "O nível inclui um armário de carvalho reforçado, mas o cofre atual (Arca de ferro) é de outro material: o banco o mantém e " +
      "ganha um crédito de 200 po. Opções (Trocar cofre): aceitar o armário de carvalho reforçado sem custo (troca de material: " +
      "os encantamentos se perdem); ampliar mantendo o material — Armário de ferro por 600 po, com os encantamentos; ou comprar " +
      "um cofre de outro material do tamanho Armário (ou maior) pelo preço menos 200 po."
    );
    const lvl3 = applyLevelVault(r.bank, 3);
    expect(lvl3.bank.vault.credit).toEqual({ size: "camara", value: 600 }); // não acumula: o novo substitui
  });

  it("[R-COF-32] D-300: o crédito vale para ampliar mantendo o material (arca de ferro → armário = 1.400 − 600 − 200)", () => {
    const b = withCredit({ material: "ferro", size: "arca", founder: 1000, enchantments: [ench("tempera-ana")] });
    const q = vaultQuote(b, { material: "ferro", size: "armario" });
    expect(q).toMatchObject({ kind: "upgrade", fullPrice: 1400, price: 800, credit: 200, cost: 600, enchantmentsKept: ["tempera-ana"] });
    expect(q.text).toBe("Armário de ferro: 600 po (diferença de 800 po entre os tamanhos, menos o crédito de 200 po) — os encantamentos continuam.");
    const r = buyVault(b, { material: "ferro", size: "armario" });
    expect(r.bank.funds.founder).toBe(400);
    expect(r.bank.vault.credit).toBeNull();
    expect(r.events.map((e) => e.type)).toEqual(["payment", "construction-started", "vault-credit-used"]);
    expect(r.events.at(-1).text).toBe("Crédito do cofre de carvalho incluso usado: 200 po abatidos do armário de ferro.");
    expect(completeVault(r.bank, r.item).bank.vault.enchantments).toEqual([ench("tempera-ana")]);
  });

  it("[R-COF-30] [R-COF-02] trocar de material no tamanho do nível (ou maior): preço integral menos o crédito", () => {
    const b = withCredit({ material: "ferro", size: "arca", founder: 5000 });
    expect(vaultQuote(b, { material: "mithral", size: "armario" })).toMatchObject({ kind: "material-change", price: 3500, credit: 200, cost: 3300 });
    expect(vaultQuote(b, { material: "mithral", size: "camara" })).toMatchObject({ credit: 200, cost: 6800 });
    expect(vaultQuote(b, { material: "carvalho-reforcado", size: "camara" })).toMatchObject({ kind: "material-change", cost: 400 });
    const small = vaultQuote(b, { material: "mithral", size: "arca" }); // menor que o crédito: não vale
    expect(small).toMatchObject({ credit: 0, cost: 1500 });
    const kept = buyVault(b, { material: "mithral", size: "arca" });
    expect(kept.bank.vault.credit).toEqual({ size: "armario", value: 200 });
    const big = withCredit({ material: "pedra", size: "arca", founder: 0 }, credit("camara", 600));
    expect(vaultQuote(big, { material: "pedra", size: "armario" })).toMatchObject({ credit: 0, cost: 400 });
    expect(vaultQuote(withCredit({ size: "arca" }, credit("armario", 5000)), { material: "pedra", size: "armario" }).cost).toBe(0);
  });

  it("[R-COF-32] aceitar o carvalho do nível: sem custo, na hora, usando o crédito; troca de material perde os encantamentos", () => {
    const b = withCredit({ material: "ferro", size: "arca", founder: 0, enchantments: [ench("tempera-ana")] });
    const q = vaultQuote(b, { material: "carvalho-reforcado", size: "armario" });
    expect(q).toMatchObject({ kind: "accept-included", price: 200, credit: 200, cost: 0, rests: 0, enchantmentsLost: ["tempera-ana"] });
    const r = buyVault(b, { material: "carvalho-reforcado", size: "armario" });
    expect(r.item).toBeNull();
    expect(r.bank.vault).toEqual({ material: "carvalho-reforcado", size: "armario", enchantments: [], credit: null });
    expect(r.bank.construction).toEqual([]);
    expect(r.bank.ledger).toEqual(b.ledger);
    expect(r.events.map((e) => e.type)).toEqual(["vault-included-accepted", "vault-enchantments-lost"]);
    expect(r.events[0].text).toBe("O fundador aceita o cofre incluso no nível: Armário de carvalho reforçado (crédito de 200 po usado, sem custo).");
    expect(acceptIncludedVault(b).bank.vault).toEqual(r.bank.vault);
  });

  it("[R-COF-32] aceitar o carvalho: erros (sem crédito, troca em andamento, depósitos não cabem) e arquimago pede outro", () => {
    expect(code(() => acceptIncludedVault(bankWith()))).toBe("NO_VAULT_CREDIT");
    const busy = withCredit({ material: "ferro", size: "arca", founder: 5000 });
    const started = buyVault(busy, { material: "mithral", size: "arca" }).bank;
    expect(code(() => acceptIncludedVault(started))).toBe("VAULT_CHANGE_IN_PROGRESS");
    const full = withCredit({ material: "ferro", size: "camara" });
    full.deposits.city = 25000;
    expect(code(() => acceptIncludedVault(full))).toBe("VAULT_TOO_SMALL");
    const arq = withCredit({ material: "ferro", size: "arca", enchantments: [ench("tempera-ana", "arquimago", "cli-1")] });
    arq.clients = [ARQ];
    const r = acceptIncludedVault(arq);
    expect(r.pending[0]).toMatchObject({ kind: "choose-free-enchantment", context: { clientId: "cli-1" } });
    expect(r.quote.kind).toBe("accept-included");
  });

  it("[R-COF-32] carvalho menor com crédito guardado: aceitar o carvalho do nível amplia e mantém os encantamentos", () => {
    const b = withCredit({ material: "carvalho-reforcado", size: "arca", enchantments: [ench("tempera-ana")] });
    const r = acceptIncludedVault(b);
    expect(r.quote).toMatchObject({ kind: "accept-included", price: 200, cost: 0, keepsEnchantments: true });
    expect(r.bank.vault).toEqual({ material: "carvalho-reforcado", size: "armario", enchantments: [ench("tempera-ana")], credit: null });
  });

  it("[R-COF-30] D-321: arca de pedra → armário de mithral = 3.500 − 200; cancelar a obra não devolve o crédito", async () => {
    const { cancelConstruction } = await import("../../scripts/rules/construction.mjs");
    const b = withCredit({ material: "pedra", size: "arca", founder: 3300 });
    expect(vaultQuote(b, { material: "mithral", size: "armario" })).toMatchObject({ kind: "material-change", price: 3500, credit: 200, cost: 3300 });
    const r = buyVault(b, { material: "mithral", size: "armario" });
    expect(r.bank.funds.founder).toBe(0);
    const cancelled = cancelConstruction(r.bank, r.item.id).bank;
    expect(cancelled.vault).toMatchObject({ material: "pedra", size: "arca", credit: null });
    expect(cancelled.funds.founder).toBe(0);
  });

  it("[R-COF-30] vaultCredit descreve o crédito guardado (leitura tolerante: sem campo = sem crédito)", () => {
    expect(vaultCredit(bankWith())).toBeNull();
    const b = bankWith();
    delete b.vault.credit;
    expect(vaultCredit(b)).toBeNull();
    expect(vaultCredit(withCredit({ material: "ferro" }))).toEqual({
      size: "armario", sizeName: "Armário", value: 200,
      text: "Crédito do armário de carvalho reforçado incluso no nível: 200 po, abatidos de um cofre do tamanho Armário ou maior."
    });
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
    expect(enchantmentSlots(one)).toEqual({ max: 1, installed: 0, inProgress: 1, used: 1, free: 0, outsideLimit: 0 });
    const armario = bankWith({ size: "armario", founder: 10000, enchantments: [ench("tempera-ana")] });
    const two = buyEnchantment(armario, "selo-das-cinzas").bank;
    expect(code(() => buyEnchantment(two, "olho-vigilante"))).toBe("ENCHANTMENT_LIMIT");
    const camara = bankWith({ size: "camara", founder: 10000, enchantments: [ench("tempera-ana"), ench("selo-das-cinzas")] });
    const three = buyEnchantment(camara, "olho-vigilante").bank;
    expect(code(() => buyEnchantment(three, "peso-da-montanha"))).toBe("ENCHANTMENT_LIMIT");
    expect(enchantmentSlots(camara)).toEqual({ max: 3, installed: 2, inProgress: 0, used: 2, free: 1, outsideLimit: 0 });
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

  it("[R-ENC-02] [R-ENC-20] o encantamento grátis NÃO conta no limite do cofre (D-325) e não pode repetir outro", () => {
    const full = arqBank({ enchantments: [ench("tempera-ana"), ench("selo-das-cinzas"), ench("olho-vigilante")] });
    const granted = grantClientEnchantment(full, "peso-da-montanha", { clientId: "cli-1" }).bank;
    expect(enchantmentSlots(granted)).toEqual({ max: 3, installed: 3, inProgress: 0, used: 3, free: 0, outsideLimit: 1 });
    expect(vaultStats(granted).enchantments.map((e) => e.countsTowardLimit)).toEqual([true, true, true, false]);
    expect(vaultSecurity(granted)).toBe(2); // Olho Vigilante + Peso da Montanha
    const arca = bankWith({ founder: 5000, enchantments: [ench("tempera-ana")] });
    arca.clients = [ARQ];
    const arcaGranted = grantClientEnchantment(arca, "olho-vigilante", { clientId: "cli-1" }).bank;
    expect(enchantmentSlots(arcaGranted).free).toBe(0);
    const empty = bankWith({ founder: 5000 });
    empty.clients = [ARQ];
    const g = grantClientEnchantment(empty, "olho-vigilante", { clientId: "cli-1" }).bank;
    expect(enchantmentSlots(g).free).toBe(1);
    expect(buyEnchantment(g, "tempera-ana").item.targetId).toBe("tempera-ana");
    const b = arqBank({ enchantments: [ench("tempera-ana")] });
    expect(code(() => grantClientEnchantment(b, "tempera-ana", { clientId: "cli-1" }))).toBe("ENCHANTMENT_ALREADY_APPLIED");
    const sel = grantClientEnchantment(b, "selo-das-cinzas", { clientId: "cli-1" }).bank;
    expect(code(() => buyEnchantment({ ...sel, funds: { ...sel.funds, founder: 5000 } }, "selo-das-cinzas"))).toBe("ENCHANTMENT_ALREADY_APPLIED");
  });

  it("[R-ENC-20] cliente personalizado com freeEnchantmentOutsideLimit: false ocupa vaga; cliente que saiu não conta", () => {
    const base = defaultCatalog();
    const catalog = { ...base, clients: { ...base.clients, mago: { ...base.clients["cofre-de-um-arquimago"], id: "mago", effects: { freeEnchantment: true, freeEnchantmentOutsideLimit: false } } } };
    const b = bankWith({ enchantments: [ench("tempera-ana")] });
    b.clients = [{ id: "m1", clientId: "mago", amount: 0 }];
    expect(code(() => grantClientEnchantment(b, "olho-vigilante", { clientId: "m1" }, { catalog }))).toBe("ENCHANTMENT_LIMIT");
    const room = bankWith();
    room.clients = [{ id: "m1", clientId: "mago", amount: 0 }];
    const g = grantClientEnchantment(room, "olho-vigilante", { clientId: "m1" }, { catalog }).bank;
    expect(enchantmentSlots(g, { catalog })).toMatchObject({ installed: 1, free: 0, outsideLimit: 0 });
    const gone = bankWith({ enchantments: [ench("olho-vigilante", "arquimago", "saiu")] });
    expect(enchantmentSlots(gone).outsideLimit).toBe(1);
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

describe("crédito do carvalho incluso e obras de cofre em andamento (D-327)", () => {
  it("[R-COF-30] um cofre pronto do tamanho do crédito (ou maior) apaga o crédito que sobrou", () => {
    const b = bankWith({ material: "ferro", size: "arca" });
    const withCreditBank = applyLevelVault(b, 2).bank;
    const item = { id: "obra-1", kind: "vault", data: { material: "pedra", size: "armario" } };
    const r = completeVault(withCreditBank, item);
    expect(r.bank.vault.credit).toBeNull();
    expect(r.events.at(-1).type).toBe("vault-credit-expired");
    const small = completeVault(withCreditBank, { id: "obra-2", kind: "vault", data: { material: "pedra", size: "arca" } });
    expect(small.bank.vault.credit).toEqual({ size: "armario", value: 200 });
  });
});
