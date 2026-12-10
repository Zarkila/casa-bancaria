/**
 * Settings do módulo (registradas no "init").
 *
 *   casa-bancaria.banks .......... mundo, oculta: { schemaVersion, banks: {id: Bank} } (ARQUITETURA)
 *   casa-bancaria.custom ......... mundo, oculta: itens personalizados do mestre (D-31)
 *                                  { extraordinary: [], businesses: [], clients: [] }
 *   casa-bancaria.autoRestPrompt . mundo, visível: perguntar ao mestre se avança o banco quando o
 *                                  fundador faz descanso longo na ficha (D-13). Padrão: sim.
 *   casa-bancaria.banksBackup .... mundo, oculta: cópia de segurança dos bancos antes de uma migração de formato
 *                                  (D-305): { at, fromVersion, toVersion, banks } ({} = sem cópia). Só do Mestre.
 *   casa-bancaria.restPlans ...... mundo, oculta: escolhas do Mestre para o PRÓXIMO descanso de cada banco
 *                                  (vantagem da Esfinge/guilda, favor da doca, investigação do fundador, Sala de
 *                                  Interrogatórios no teste do investigador — D-396): { [bankId]: plano }.
 *
 * Mudanças em "banks" disparam, em TODOS os clientes, o hook
 *   Hooks.callAll("casa-bancaria.bankUpdated", bank|null, { id, deleted })   — um por banco alterado.
 * Mudanças em "custom" disparam Hooks.callAll("casa-bancaria.customUpdated", custom).
 */
export const MODULE_ID = "casa-bancaria";

/** Valor inicial do armazenamento de bancos. @returns {{schemaVersion:number, banks:object}} */
export function defaultBanksValue() {
  return { schemaVersion: 1, banks: {} };
}

/** Valor inicial dos itens personalizados. @returns {{extraordinary:[], businesses:[], clients:[]}} */
export function defaultCustomValue() {
  return { extraordinary: [], businesses: [], clients: [] };
}

/** Último estado conhecido de cada banco (JSON), para descobrir quais mudaram. */
let lastSnapshot = new Map();

/**
 * Compara dois mapas de bancos e diz quais ids mudaram (puro).
 * @param {Map<string,string>} before id → JSON @param {Record<string,object>} banks
 * @returns {{snapshot: Map<string,string>, changes: {id:string, bank:object|null, deleted:boolean}[]}}
 */
export function diffBanks(before, banks) {
  const snapshot = new Map();
  const changes = [];
  for (const [id, bank] of Object.entries(banks ?? {})) {
    const json = JSON.stringify(bank);
    snapshot.set(id, json);
    if (before.get(id) !== json) changes.push({ id, bank, deleted: false });
  }
  for (const id of before.keys()) {
    if (!snapshot.has(id)) changes.push({ id, bank: null, deleted: true });
  }
  return { snapshot, changes };
}

function onBanksChange(value) {
  const { snapshot, changes } = diffBanks(lastSnapshot, value?.banks);
  lastSnapshot = snapshot;
  for (const { id, bank, deleted } of changes) {
    Hooks.callAll(`${MODULE_ID}.bankUpdated`, bank ? foundry.utils.deepClone(bank) : null, { id, deleted });
  }
}

/** Registra as settings do módulo. Chamar no hook "init". */
export function registerSettings() {
  game.settings.register(MODULE_ID, "banks", {
    name: "CASA_BANCARIA.settings.banks.name",
    scope: "world",
    config: false,
    type: Object,
    default: defaultBanksValue(),
    onChange: onBanksChange
  });
  game.settings.register(MODULE_ID, "custom", {
    name: "CASA_BANCARIA.settings.custom.name",
    scope: "world",
    config: false,
    type: Object,
    default: defaultCustomValue(),
    onChange: (value) => Hooks.callAll(`${MODULE_ID}.customUpdated`, value)
  });
  // Só do Mestre (B3 não deve expor): cópia dos bancos antes da migração (D-305) e plano do próximo descanso.
  game.settings.register(MODULE_ID, "banksBackup", {
    name: "CASA_BANCARIA.settings.banksBackup.name",
    scope: "world",
    config: false,
    type: Object,
    default: {}
  });
  game.settings.register(MODULE_ID, "restPlans", {
    name: "CASA_BANCARIA.settings.restPlans.name",
    scope: "world",
    config: false,
    type: Object,
    default: {}
  });
  game.settings.register(MODULE_ID, "autoRestPrompt", {
    name: "CASA_BANCARIA.settings.autoRestPrompt.name",
    hint: "CASA_BANCARIA.settings.autoRestPrompt.hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });
}

/** Guarda o estado atual como referência para o diff (chamar no "ready"). */
export function primeBankSnapshot() {
  const value = game.settings.get(MODULE_ID, "banks");
  lastSnapshot = diffBanks(new Map(), value?.banks).snapshot;
}
