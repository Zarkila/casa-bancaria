import { readState, cleanup } from "./foundry-harness.mjs";

export default async function globalTeardown() {
  try { cleanup(readState()); } catch { /* nada a limpar */ }
}
