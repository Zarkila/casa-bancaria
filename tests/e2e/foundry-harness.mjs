/**
 * Foundry de TESTE para os testes E2E.
 *
 * Segurança (ver AGENTS.md):
 *  - Usa SEMPRE uma pasta de dados temporária nova e a porta 30001.
 *  - A pasta real do usuário (~/.local/share/FoundryVTT) é usada SOMENTE como origem de cópia
 *    (license.json, systems/dnd5e, modules/plutonium). Nada é escrito nela.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOME = os.homedir();
export const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const FOUNDRY_APP = process.env.FOUNDRY_APP ?? path.join(HOME, "Downloads/FoundryVTT-Linux-14.371/resources/app");
export const REAL_DATA = fs.realpathSync(process.env.FOUNDRY_REAL_DATA ?? path.join(HOME, ".local/share/FoundryVTT"));
export const PORT = Number(process.env.CB_E2E_PORT ?? 30001);
export const BASE_URL = `http://localhost:${PORT}`;
export const WORLD_ID = "cb-test";
export const MODULE_ID = "casa-bancaria";
/** Arquivos que vão no zip do módulo (o que é testado é o que é entregue). */
export const MODULE_FILES = ["module.json", "scripts", "templates", "styles", "lang"];
const STATE_FILE = path.join(PROJECT_ROOT, ".e2e-tmp", "state.json");

/** Trava de segurança: aborta se algo apontar para o Foundry real. */
export function assertSafe(dataPath, port) {
  if (port === 30000) throw new Error("SEGURANÇA: a porta 30000 é do Foundry do usuário.");
  const real = REAL_DATA;
  const resolved = path.resolve(dataPath);
  if (resolved === real || resolved.startsWith(real + path.sep) || real.startsWith(resolved + path.sep)) {
    throw new Error(`SEGURANÇA: dataPath ${resolved} aponta para a pasta real do Foundry.`);
  }
}

function copyDir(src, dst) {
  fs.cpSync(src, dst, { recursive: true, dereference: true });
}

/** Copia os arquivos do módulo para a pasta de módulos do Foundry de teste. */
export function installLocalModule(dataPath) {
  const dst = path.join(dataPath, "Data", "modules", MODULE_ID);
  fs.rmSync(dst, { recursive: true, force: true });
  fs.mkdirSync(dst, { recursive: true });
  for (const f of MODULE_FILES) {
    const src = path.join(PROJECT_ROOT, f);
    if (fs.existsSync(src)) copyDir(src, path.join(dst, f));
  }
}

/** Prepara a pasta temporária com licença, dnd5e e (opcional) Plutonium. */
export function prepareDataPath({ withPlutonium = true, withLocalModule = true } = {}) {
  const dataPath = fs.mkdtempSync(path.join(os.tmpdir(), "cb-e2e-"));
  assertSafe(dataPath, PORT);
  fs.mkdirSync(path.join(dataPath, "Config"), { recursive: true });
  fs.mkdirSync(path.join(dataPath, "Data", "systems"), { recursive: true });
  fs.mkdirSync(path.join(dataPath, "Data", "modules"), { recursive: true });
  fs.mkdirSync(path.join(dataPath, "Data", "worlds"), { recursive: true });
  fs.copyFileSync(path.join(REAL_DATA, "Config", "license.json"), path.join(dataPath, "Config", "license.json"));
  fs.writeFileSync(path.join(dataPath, "Config", "options.json"), JSON.stringify({
    port: PORT, upnp: false, compressStatic: true, hotReload: false, telemetry: false, language: "en.core"
  }, null, 2));
  copyDir(path.join(REAL_DATA, "Data", "systems", "dnd5e"), path.join(dataPath, "Data", "systems", "dnd5e"));
  if (withPlutonium) {
    // Plutonium exige lib-wrapper.
    for (const id of ["plutonium", "lib-wrapper"]) {
      copyDir(path.join(REAL_DATA, "Data", "modules", id), path.join(dataPath, "Data", "modules", id));
    }
  }
  if (withLocalModule) installLocalModule(dataPath);
  return dataPath;
}

/** Sobe o servidor do Foundry de teste e espera responder. */
export async function startServer(dataPath) {
  assertSafe(dataPath, PORT);
  const logFile = path.join(dataPath, "server.log");
  const out = fs.openSync(logFile, "a");
  const child = spawn(process.execPath, [
    path.join(FOUNDRY_APP, "main.mjs"), `--dataPath=${dataPath}`, `--port=${PORT}`, "--noupdate"
  ], { cwd: FOUNDRY_APP, stdio: ["ignore", out, out], detached: true });
  child.unref();
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${BASE_URL}/`, { redirect: "manual" });
      if (r.status === 302 || r.status === 200) return { pid: child.pid, logFile };
    } catch { /* ainda subindo */ }
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error(`Foundry de teste não respondeu. Log: ${logFile}`);
}

export function stopServer(pid) {
  if (!pid) return;
  try { process.kill(-pid, "SIGTERM"); } catch { /* já parou */ }
  try { process.kill(pid, "SIGTERM"); } catch { /* já parou */ }
}

/** Chamada POST às rotas de setup do Foundry, feita de dentro do navegador (sessão). */
export async function setupPost(page, route, body) {
  return page.evaluate(async ([u, b]) => {
    const r = await fetch(u, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });
    const text = await r.text();
    try { return { status: r.status, json: JSON.parse(text) }; } catch { return { status: r.status, text }; }
  }, [route, body]);
}

/** Entra no mundo como Gamemaster e espera o jogo ficar pronto. */
export async function joinAsGM(page) {
  await page.goto(`${BASE_URL}/join`);
  await page.waitForSelector("select[name=userId] option:not([value=''])", { state: "attached" });
  const value = await page.locator("select[name=userId] option", { hasText: "Gamemaster" }).first().getAttribute("value");
  await page.selectOption("select[name=userId]", value);
  await page.click("button[name=join]");
  await page.waitForFunction(() => window.game?.ready === true, null, { timeout: 90_000 });
}

/**
 * Entra no mundo como um usuário qualquer (ex.: jogador criado pelo teste — B3) e espera o jogo ficar pronto.
 * Use uma página de OUTRO contexto do navegador (browser.newContext()): cada contexto tem a sua sessão.
 * @param {import("@playwright/test").Page} page @param {string} name nome do usuário
 */
export async function joinAsUser(page, name) {
  await page.goto(`${BASE_URL}/join`);
  await page.waitForSelector("select[name=userId] option:not([value=''])", { state: "attached" });
  const value = await page.locator("select[name=userId] option", { hasText: name }).first().getAttribute("value");
  await page.selectOption("select[name=userId]", value);
  await page.click("button[name=join]");
  await page.waitForFunction(() => window.game?.ready === true, null, { timeout: 90_000 });
}

/** Cria o mundo de teste e o abre. */
export async function createAndLaunchWorld(page) {
  await page.goto(`${BASE_URL}/setup`);
  const created = await setupPost(page, "/create", { action: "createWorld", id: WORLD_ID, title: "Casa Bancária — Teste", system: "dnd5e" });
  if (created.status !== 200 || created.json?.error) throw new Error(`createWorld falhou: ${JSON.stringify(created)}`);
  await launchWorld(page);
}

export async function launchWorld(page) {
  await page.goto(`${BASE_URL}/setup`);
  const launched = await setupPost(page, "/setup", { action: "launchWorld", world: WORLD_ID });
  if (launched.status !== 200 || launched.json?.error) throw new Error(`launchWorld falhou: ${JSON.stringify(launched)}`);
}

/** Ativa módulos no mundo (como GM) e recarrega. */
export async function enableModules(page, ids) {
  await page.evaluate(async (ids) => {
    const cfg = foundry.utils.deepClone(game.settings.get("core", "moduleConfiguration"));
    for (const id of ids) cfg[id] = true;
    await game.settings.set("core", "moduleConfiguration", cfg);
  }, ids);
  await page.reload();
  await page.waitForFunction(() => window.game?.ready === true, null, { timeout: 90_000 });
}

export function writeState(state) {
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

export function readState() {
  return JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
}

export function cleanup(state) {
  stopServer(state?.pid);
  if (state?.dataPath) {
    assertSafe(state.dataPath, PORT);
    if (!process.env.CB_E2E_KEEP) fs.rmSync(state.dataPath, { recursive: true, force: true });
  }
}
