import { chromium } from "@playwright/test";
import { prepareDataPath, startServer, createAndLaunchWorld, joinAsGM, enableModules, writeState, cleanup, MODULE_ID } from "./foundry-harness.mjs";

export default async function globalSetup() {
  const dataPath = prepareDataPath({ withPlutonium: true });
  const state = { dataPath };
  writeState(state);
  try {
    const { pid } = await startServer(dataPath);
    state.pid = pid;
    writeState(state);
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    await createAndLaunchWorld(page);
    await joinAsGM(page);
    await enableModules(page, [MODULE_ID, "lib-wrapper", "plutonium"]);
    await browser.close();
  } catch (err) {
    cleanup(state);
    throw err;
  }
}
