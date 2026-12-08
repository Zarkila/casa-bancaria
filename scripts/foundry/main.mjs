/** Ponto de entrada do módulo A Casa Bancária no Foundry. */
export const MODULE_ID = "casa-bancaria";

Hooks.once("init", () => {
  console.log(`${MODULE_ID} | inicializando`);
});

Hooks.once("ready", () => {
  const mod = game.modules.get(MODULE_ID);
  mod.api = { version: mod.version };
  console.log(`${MODULE_ID} | pronto`);
});
