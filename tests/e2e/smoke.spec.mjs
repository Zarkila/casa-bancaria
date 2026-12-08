import { test, expect } from "./fixtures.mjs";

test("[E2E] o módulo carrega no Foundry de teste com dnd5e e Plutonium ativos", async ({ gm }) => {
  const info = await gm.evaluate(() => ({
    core: game.release.generation,
    system: game.system.id,
    cb: game.modules.get("casa-bancaria")?.active,
    plutonium: game.modules.get("plutonium")?.active,
    api: !!game.modules.get("casa-bancaria")?.api
  }));
  expect(info).toEqual({ core: 14, system: "dnd5e", cb: true, plutonium: true, api: true });
  expect(gm.moduleErrors()).toEqual([]);
});
