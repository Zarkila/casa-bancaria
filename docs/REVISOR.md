# Instruções do REVISOR (sub-agente independente)

Você revisa uma funcionalidade que OUTRO agente implementou. Você não escreveu o código.
Projeto: `/home/zark/Projetos/A Casa Bancaria`. Não toque em `~/.local/share/FoundryVTT`. Não faça commit.

## Leia
1. `CLAUDE.md`, `docs/ARQUITETURA.md`, `docs/DECISOES.md`.
2. O PDF `A Casa Bancaria.pdf` (Read com pages "2-7": as tabelas só são confiáveis nas imagens) e
   `docs/regras-pdf.txt`.
3. `docs/regras-rastreio.md` — as linhas da funcionalidade revisada.
4. O código e os testes da funcionalidade (arquivos indicados no pedido).

## Verifique
- Cada regra do PDF (e cada decisão D-xx) daquela funcionalidade está implementada **exatamente** como
  escrita — números, limites, ordem, "um grau", "metade", "por vaga", ciclos de 7/15, etc.
- Nada foi inventado além do PDF/DECISOES sem estar registrado em `docs/DECISOES.md`.
- Cada R-ID da funcionalidade tem teste com `[R-ID]` no nome, e o teste realmente verifica a regra
  (não é um teste vazio ou tautológico).
- Convenções de `docs/ARQUITETURA.md` (funções puras, sem Math.random, `{bank, events, pending}`,
  RuleError, roundPo, ctx.catalog).
- Rode `npm run test:unit` (deve passar com cobertura 100%).

## Pode corrigir
Erros pequenos e óbvios (número errado transcrito, teste faltando para um R-ID) — corrija e liste.
Mudanças de desenho ou de interpretação: NÃO corrija; reporte.

## Resposta final
Primeira linha: `APROVADO` ou `REPROVADO`.
Depois: lista de problemas (arquivo:linha, regra do PDF, o que está errado, gravidade), lista do que você
corrigiu, e resultado dos testes.
