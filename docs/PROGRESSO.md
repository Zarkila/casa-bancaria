# PROGRESSO

Atualizado: 2026-12-08

## Fase atual: 3 — Implementação (aprovada pelo usuário em 2026-12-08)

## Feito
- Fase 1 e 2 concluídas (perguntas → `docs/DECISOES.md`; plano → `docs/PLANO.md`).
- F00 Infraestrutura: git, package.json, Vitest (cobertura 100% em scripts/rules), Playwright,
  module.json, harness do Foundry de teste (`tests/e2e/foundry-harness.mjs`) — smoke E2E passando
  com dnd5e + lib-wrapper + Plutonium ativos. `docs/ARQUITETURA.md` com convenções.

## Em andamento
- F01 Tabelas do PDF + `docs/regras-rastreio.md`.

## Próximo passo
- F01 → F02 (estado/relógio/obras) → F03–F07 em paralelo → F08 → F09 → F10–F12 → F13 → F14–F16 → F17–F18.

## Comandos
- `npm run test:unit` (regras) · `npx playwright test` (Foundry de teste) · `npm test` (tudo)
