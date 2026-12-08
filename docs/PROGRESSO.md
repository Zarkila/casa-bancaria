# PROGRESSO

Atualizado: 2026-12-08

## Fase atual: 3 — Implementação (aprovada pelo usuário em 2026-12-08)

## Feito
- Fase 1 e 2 concluídas (perguntas → `docs/DECISOES.md`; plano → `docs/PLANO.md`).
- F00 Infraestrutura: git, package.json, Vitest (cobertura 100% em scripts/rules), Playwright,
  module.json, harness do Foundry de teste (`tests/e2e/foundry-harness.mjs`) — smoke E2E passando
  com dnd5e + lib-wrapper + Plutonium ativos. `docs/ARQUITETURA.md` com convenções.

- F01 Tabelas do PDF (scripts/rules/data) + `docs/regras-rastreio.md` (345 R-IDs) + teste de rastreio — APROVADO pelo revisor. Commit 0704fb8.
- Empacotamento (`tools/package.mjs`) e workflows `.github/workflows/{ci,release}.yml` prontos (parte da F17).

- F02 estado/relógio/obras/dinheiro — APROVADO (commit fc9a70d; D-120..D-126).
- F04 cofre — APROVADO (commit 894c088; D-140..D-147).
- F03 equipe — APROVADO após correções (commit de8630b; D-130..D-138).

- F05 segurança — APROVADO (c96da5a; D-150..D-156).
- F06 depósitos — APROVADO; F12 vantagens de nível — APROVADO (9f7eae3).
- F10 módulos — APROVADO (8de20fb). Renda dos depósitos quita o saque (D-184).

- F07 clientes — APROVADO (a82c900). F11 assaltos — APROVADO (94740a1). F08 negócios — APROVADO (1cd8ac1).

- F09 complicações — APROVADO (37de585). F14 integração Foundry — APROVADO (001639f).
- TODAS as regras do PDF implementadas e revisadas (F01–F12).

## Em andamento
- F13 motor do descanso longo + despachante de decisões (scripts/rules/engine.mjs, decisions.mjs).
- F15 interface (scripts/foundry/apps, templates, styles, rest-runner.mjs; E2E tests/e2e/ui*.spec.mjs).

## Próximo passo
- Revisar F13 e F15 → F16 E2E completo → F17 publicação (repo, tag v1.0.0, release) → F18 teste de instalação pelo manifest + MANUAL.md/README.
- Notas para F13 (motor do descanso): processar `advanceRest().completed` NA ORDEM: level→completeLevel (+ syncCityDeposits da F06),
  vault→completeVault, enchantment→completeEnchantment, defense→completeDefense, hire→completeHire, module→(F10).
  Interface: obras "hire" se cancelam com staff.cancelHire (não cancelConstruction).

## Comandos
- `npm run test:unit` (regras) · `npx playwright test` (Foundry de teste) · `npm test` (tudo)
