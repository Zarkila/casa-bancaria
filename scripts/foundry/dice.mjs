/**
 * Dados do Foundry para o núcleo de regras (D-11).
 *
 *   makeRoller() → roller ......... função `async (formula) → {total, terms, roll}` compatível com ctx.roller;
 *                                   guarda as rolagens em `roller.rolls`; `roller.take()` devolve e limpa
 *                                   (para mostrar no cartão de chat — Dice So Nice anima rolls de mensagens).
 *   foundryRoller ................. um roller compartilhado (prefira makeCtx() por operação).
 *   customItems() → custom ........ itens personalizados da setting `casa-bancaria.custom`.
 *   makeCatalog() → catalog ....... defaultCatalog() + mergeCustom(custom); custom inválido → só o PDF + aviso.
 *   makeCtx({roller?}) → {catalog, roller}
 */
import { MODULE_ID, defaultCustomValue } from "./settings.mjs";
import { defaultCatalog, mergeCustom } from "../rules/data/index.mjs";

/** Resume os dados de uma rolagem: [{faces, results:[n...]}]. @param {Roll} roll @returns {object[]} */
export function rollTerms(roll) {
  return (roll?.dice ?? []).map((d) => ({
    faces: d.faces,
    results: d.results.filter((r) => r.active !== false).map((r) => r.result)
  }));
}

/**
 * Cria um roller (ctx.roller) que rola com `Roll` do Foundry e guarda as rolagens.
 * @returns {((formula:string) => Promise<{total:number, terms:object[], roll:Roll}>) &
 *   {rolls: Roll[], take: () => Roll[]}}
 */
export function makeRoller() {
  const roller = async (formula) => {
    const roll = await new Roll(String(formula)).evaluate();
    roller.rolls.push(roll);
    return { total: roll.total, terms: rollTerms(roll), roll };
  };
  roller.rolls = [];
  roller.take = () => roller.rolls.splice(0, roller.rolls.length);
  return roller;
}

/** Roller compartilhado. */
export const foundryRoller = makeRoller();

/** Itens personalizados do mestre (setting). @returns {{extraordinary:object[], businesses:object[], clients:object[]}} */
export function customItems() {
  const value = game.settings.get(MODULE_ID, "custom");
  return { ...defaultCustomValue(), ...(value && typeof value === "object" ? foundry.utils.deepClone(value) : {}) };
}

/** Catálogo com os itens personalizados (se inválidos, usa só o PDF e avisa). @returns {Readonly<object>} */
export function makeCatalog() {
  const base = defaultCatalog();
  try {
    return mergeCustom(base, customItems());
  } catch (err) {
    console.error(`${MODULE_ID} | itens personalizados ignorados:`, err);
    ui.notifications?.warn(game.i18n.format("CASA_BANCARIA.warn.customInvalid", { error: err.message }));
    return base;
  }
}

/**
 * Contexto das regras para uma operação: catálogo atual + um roller novo (rolagens isoladas).
 * @param {{roller?: Function}} [opts] @returns {{catalog: object, roller: Function}}
 */
export function makeCtx({ roller } = {}) {
  return { catalog: makeCatalog(), roller: roller ?? makeRoller() };
}
