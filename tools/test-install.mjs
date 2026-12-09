// Teste de instalação pelo manifest PUBLICADO (F18).
// Sobe um Foundry de teste (pasta temporária, porta 30001) SEM a cópia local do módulo,
// instala pelo link do manifest como o usuário faria, cria um mundo dnd5e, ativa o módulo
// (com Plutonium e lib-wrapper) e confere que a interface abre sem erros do módulo.
// Uso: npm run test:install   (precisa de internet; o release precisa existir no GitHub)
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import {
  prepareDataPath, startServer, setupPost, createAndLaunchWorld, joinAsGM, enableModules, cleanup, BASE_URL, MODULE_ID
} from "../tests/e2e/foundry-harness.mjs";

const MANIFEST = process.env.CB_MANIFEST ?? "https://github.com/Zarkila/casa-bancaria/releases/latest/download/module.json";

function ok(msg) { console.log(`  ✓ ${msg}`); }

const state = { dataPath: prepareDataPath({ withPlutonium: true, withLocalModule: false }) };
let browser;
try {
  const installed = path.join(state.dataPath, "Data", "modules", MODULE_ID, "module.json");
  if (fs.existsSync(installed)) throw new Error("A pasta de teste já tinha o módulo (deveria estar vazia).");
  const { pid } = await startServer(state.dataPath);
  state.pid = pid;
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await page.goto(`${BASE_URL}/setup`);

  console.log(`Instalando pelo manifest: ${MANIFEST}`);
  const r = await setupPost(page, "/setup", { action: "installPackage", type: "module", manifest: MANIFEST });
  if (r.status !== 200 || r.json?.error) throw new Error(`installPackage falhou: ${JSON.stringify(r)}`);
  const deadline = Date.now() + 120_000;
  while (!fs.existsSync(installed) && Date.now() < deadline) await new Promise((res) => setTimeout(res, 500));
  if (!fs.existsSync(installed)) throw new Error("O módulo não apareceu na pasta de módulos depois de 2 min.");
  await new Promise((res) => setTimeout(res, 2000));
  const manifest = JSON.parse(fs.readFileSync(installed, "utf8"));
  ok(`instalado: ${manifest.title} v${manifest.version}`);
  if (manifest.manifest !== "https://github.com/Zarkila/casa-bancaria/releases/latest/download/module.json") {
    throw new Error(`manifest inesperado no módulo instalado: ${manifest.manifest}`);
  }
  ok("o módulo instalado aponta para o manifest do GitHub (atualizações funcionam)");

  await createAndLaunchWorld(page);
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e?.stack ?? e)));
  await joinAsGM(page);
  await enableModules(page, [MODULE_ID, "lib-wrapper", "plutonium"]);
  const info = await page.evaluate(() => ({
    cb: game.modules.get("casa-bancaria")?.active,
    version: game.modules.get("casa-bancaria")?.version,
    plutonium: game.modules.get("plutonium")?.active,
    api: !!game.modules.get("casa-bancaria")?.api
  }));
  if (!info.cb || !info.api || !info.plutonium) throw new Error(`Módulo não ficou ativo: ${JSON.stringify(info)}`);
  ok(`ativo no mundo dnd5e (v${info.version}), junto com o Plutonium`);

  await page.evaluate(() => foundry.nue?.Tour?.activeTour?.exit?.());
  await page.click("#sidebar [data-tab=actors], #sidebar-tabs [data-tab=actors]").catch(() => {});
  const btn = page.locator("button", { hasText: "Casa Bancária" }).first();
  await btn.waitFor({ state: "visible", timeout: 30_000 });
  await btn.click();
  await page.locator(".cb-bank-list, [id^=casa-bancaria]").first().waitFor({ state: "visible", timeout: 30_000 });
  ok("o botão \"Casa Bancária\" da aba Atores abre a Lista de Bancos");

  const moduleErrors = errors.filter((t) => /casa-bancaria|cb-/i.test(t));
  if (moduleErrors.length) throw new Error(`Erros do módulo no console:\n${moduleErrors.join("\n")}`);
  ok("nenhum erro do módulo no console");
  console.log("\nINSTALAÇÃO PELO MANIFEST: OK");
} catch (err) {
  console.error(`\nINSTALAÇÃO PELO MANIFEST: FALHOU\n${err?.stack ?? err}`);
  process.exitCode = 1;
} finally {
  await browser?.close();
  cleanup(state);
}
