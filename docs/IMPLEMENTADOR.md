# Instruções do IMPLEMENTADOR (sub-agente por funcionalidade)

Projeto: `/home/zark/Projetos/A Casa Bancaria`. Não toque em `~/.local/share/FoundryVTT` nem
`~/Foundryvtt Data`. Não faça git commit (o coordenador faz). Outros agentes podem estar trabalhando em
paralelo em OUTROS arquivos: mexa só nos arquivos da sua funcionalidade (listados no pedido). Se precisar
mudar um arquivo de outra área, não mude: descreva a necessidade na resposta final.

## Leia primeiro
1. `AGENTS.md`, `docs/ARQUITETURA.md` (convenções obrigatórias), `docs/DECISOES.md`.
2. `docs/regras-rastreio.md` — as linhas cuja coluna Funcionalidade é a sua. Elas são o escopo.
3. O PDF NOVO `A Casa Bancaria2.pdf` (Read, pages "2-9") nas seções relevantes; `docs/regras-pdf.txt` (texto dele).
4. `scripts/rules/data/*.mjs` (tabelas prontas; use via `ctx.catalog`/`defaultCatalog()`), `scripts/rules/util.mjs`,
   `tests/unit/helpers.mjs`, e os módulos já prontos de que você depende.

## Como trabalhar (TDD)
1. Escreva os testes primeiro em `tests/unit/<area>.test.mjs`, um ou mais por R-ID, com `[R-ID]` no nome.
2. Rode-os e veja falhar. Implemente. Rode até passar: `npx vitest run tests/unit/<area>.test.mjs`.
3. Cobertura 100% (linhas e ramos) dos SEUS arquivos:
   `npx vitest run tests/unit/<area>.test.mjs --coverage --coverage.include=scripts/rules/<seu-arquivo>.mjs`
4. Adicione sua funcionalidade (ex.: "F03") a `tests/unit/rastreio-features.json` quando todos os seus R-IDs
   tiverem teste, e rode `npx vitest run tests/unit/rastreio.test.mjs`. (Se outro agente editou o json ao mesmo
   tempo, apenas acrescente o seu item sem remover os outros.)
5. Regra nova descoberta no PDF que não está no rastreio: acrescente uma linha com o próximo número do
   prefixo. Ambiguidade não coberta por DECISOES: escolha o mais razoável e acrescente
   `- D-xxx (Fnn) decisão · motivo` no fim de `docs/DECISOES.md` (use a faixa de números indicada no pedido).
6. Funções exportadas com JSDoc curto em português. Sem dependências novas.

## Resposta final (curta)
Arquivos criados/alterados; API exportada (assinaturas); nº de testes; saída do vitest dos seus testes e
cobertura dos seus arquivos; decisões novas; necessidades para outras áreas.
