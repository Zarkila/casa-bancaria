/**
 * Empacota o módulo: gera dist/module.json (com versão e URLs) e dist/module.zip.
 * Uso: node tools/package.mjs [versão]   (ex.: 1.0.0; padrão = versão do module.json)
 * Repositório: variável GITHUB_REPOSITORY (padrão Zarkila/casa-bancaria).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const MODULE_FILES = ["module.json", "scripts", "templates", "styles", "lang"];

/** Devolve o manifesto com versão e URLs de release corretos (função pura). */
export function buildManifest(manifest, version, repo = "Zarkila/casa-bancaria") {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Versão inválida: ${version}`);
  return {
    ...manifest,
    version,
    url: `https://github.com/${repo}`,
    manifest: `https://github.com/${repo}/releases/latest/download/module.json`,
    download: `https://github.com/${repo}/releases/download/v${version}/module.zip`
  };
}

export function packageModule(version, repo) {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "module.json"), "utf8"));
  const out = buildManifest(manifest, version ?? manifest.version, repo);
  const dist = path.join(ROOT, "dist");
  const stage = path.join(dist, "stage");
  fs.rmSync(dist, { recursive: true, force: true });
  fs.mkdirSync(stage, { recursive: true });
  for (const f of MODULE_FILES.slice(1)) {
    const src = path.join(ROOT, f);
    if (fs.existsSync(src)) fs.cpSync(src, path.join(stage, f), { recursive: true });
  }
  const json = JSON.stringify(out, null, 2) + "\n";
  fs.writeFileSync(path.join(stage, "module.json"), json);
  fs.writeFileSync(path.join(dist, "module.json"), json);
  execFileSync("zip", ["-qr", path.join(dist, "module.zip"), "."], { cwd: stage });
  fs.rmSync(stage, { recursive: true, force: true });
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = packageModule(process.argv[2], process.env.GITHUB_REPOSITORY);
  console.log(`Pacote gerado: dist/module.zip (v${out.version})`);
}
