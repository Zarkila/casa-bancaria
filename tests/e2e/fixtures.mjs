import { test as base, expect } from "@playwright/test";
import { joinAsGM } from "./foundry-harness.mjs";

/** Página logada como Gamemaster, registrando erros do console. */
export const test = base.extend({
  gm: async ({ browser }, use) => {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    const errors = [];
    page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
    page.on("pageerror", e => errors.push(`pageerror: ${e.message}\n${e.stack ?? ""}`));
    page.consoleErrors = errors;
    /** Erros que envolvem este módulo (erros de outros pacotes são só registrados). */
    page.moduleErrors = () => errors.filter(e => /casa-bancaria|cb-/i.test(e));
    await joinAsGM(page);
    await use(page);
    await page.close();
  }
});
export { expect };
