# ARQUITETURA — convenções obrigatórias para todos os agentes

Leia junto com `CLAUDE.md`, `docs/PLANO.md`, `docs/DECISOES.md` e `docs/regras-pdf.txt` (texto do PDF;
as tabelas ficam mais legíveis no próprio PDF `A Casa Bancaria.pdf`, páginas 1–6).

## Pastas

```
module.json                 manifesto do Foundry
scripts/rules/              NÚCLEO PURO (sem Foundry, sem globals, sem Math.random, sem Date)
scripts/rules/data/         tabelas do PDF (objetos congelados)
scripts/foundry/            integração com Foundry (hooks, settings, janelas)
templates/  styles/  lang/  arquivos de interface (Handlebars, CSS prefixado .cb-, pt-BR)
tests/unit/                 Vitest — um arquivo por área: <area>.test.mjs
tests/e2e/                  Playwright + Foundry de teste (ver foundry-harness.mjs)
```

## Regras de código (núcleo `scripts/rules`)

1. JavaScript ES modules (`.mjs`), sem dependências externas, sem TypeScript. JSDoc nas funções exportadas.
2. **Funções puras.** Nunca mutar a entrada. Padrão de retorno das operações:
   `op(bank, args, ctx) → { bank, events, pending }`
   - `bank`: novo estado (use `clone()` de `scripts/rules/util.mjs`).
   - `events`: lista de `{ type, ...dados, text }` em português, para histórico/chat.
   - `pending`: decisões que o mestre precisa tomar `{ id, kind, prompt, options:[{id,label}] , context }`.
   Operações assíncronas só quando precisam rolar dados: `async op(bank, args, ctx)`.
   Consultas (sem mudança) retornam valores simples: `computeSecurity(bank, ctx) → number`.
3. **Erros de regra** (ação proibida pelo PDF): `throw new RuleError(code, mensagemPt)` de `util.mjs`.
   A interface mostra a mensagem. Testes verificam o `code`.
4. **Dados:** `ctx.roller(formula)` → `Promise<{ total, terms? }>` (assíncrono). Nos testes use
   `scriptedRoller([valores])` de `tests/unit/helpers.mjs`. Nunca `Math.random`.
5. **Dinheiro:** tudo em po (número). Arredondar com `roundPo()` (D-17: inteiro mais próximo, .5 para cima)
   apenas no momento de aplicar um valor calculado por porcentagem.
6. **Tempo:** `bank.clock.rest` = número de descansos longos do fundador desde a criação do banco.
   Prazos guardados como "descanso em que fica pronto" (`readyAtRest`). Ciclos de 7/15 contam a partir de
   `bank.clock.openedAtRest` (D-20).
7. **Catálogo:** `ctx.catalog` (padrão: `defaultCatalog()` de `scripts/rules/data/index.mjs`) — junta tabelas
   do PDF + itens personalizados do mestre (`bank.custom` / setting). Nunca importar tabelas direto dentro
   de lógica que precisa aceitar itens personalizados; use `ctx.catalog`.
8. IDs de catálogo em kebab-case sem acento (ex.: `fechadura-de-ferro`, `diabo-contratual`).
   Textos exibidos em português com acento.
9. Cada arquivo do núcleo tem seu teste com **cobertura 100%** (linhas e ramos).

## Testes

- Nome de cada teste cita a regra: `"[R-ID] descrição"`, onde R-ID é o identificador em
  `docs/regras-rastreio.md` (ex.: `[R-NEG-05] superar a CD por 5 ou mais concede 2 de progresso`).
- `tests/unit/rastreio.test.mjs` garante que todo R-ID do rastreio aparece em algum teste.
- Rodar só a sua área: `npx vitest run tests/unit/<area>.test.mjs`. Tudo: `npm run test:unit`.
- E2E: `npx playwright test` (sobe Foundry de teste na porta 30001 em pasta temporária).

## Estado do banco (forma canônica — definida em F02, `scripts/rules/state.mjs`)

Todos os campos existem desde `createBank()`; agentes de outras áreas **não** adicionam campos de topo
sem registrar em `docs/DECISOES.md` e atualizar `createBank` + migração.

```js
{
  schemaVersion: 1,
  id, name, founderActorId, founderName, settlement, authorized: true,
  level: 0,                    // 0 = nível 1 em montagem; 1..3
  founderPresent: false,
  clock: { rest: 0, openedAtRest: null },
  vault: { material: "carvalho-reforcado", size: "arca", enchantments: [] },
  funds: { founder: 0, items: [] },          // ouro do fundador no cofre; itens {id,name,value}
  deposits: { city: 0, debt: 0 },           // depósitos da cidade no cofre; dívida com depositantes
  staff: [],                                 // {id, role, tier, extraordinaryId, name, status, readyAtRest, suspect, count}
  defenses: [],                              // ids instalados
  modules: [],                               // ids instalados
  clients: [],                               // {id, clientId, amount, ...}
  businesses: [],                            // negócios em andamento
  construction: [],                          // {id, kind, targetId, readyAtRest, cost, data}
  cooldowns: {},                             // chave → descanso do último uso
  effects: [],                               // efeitos temporários {id, kind, untilRest, data}
  overdraft: 0,                              // saque do Grande Banco a quitar
  offers: [],                                // negócios marcados "em oferta" (D-44)
  dishonest: ["mercadoria-sem-procedencia"], // D-28
  ledger: [],                                // {rest, type, amount, text}
  restRun: null                              // cursor do descanso em andamento (engine.mjs, D-260); ler com ?? null
}
```

## Camada Foundry

- Armazenamento: setting de mundo `casa-bancaria.banks` = `{ schemaVersion, banks: {id: Bank} }`.
- Janelas: `foundry.applications.api.ApplicationV2` + `HandlebarsApplicationMixin`, templates em `templates/`.
- Rolagens: `new Roll(formula).evaluate()`; cartões de chat sussurrados ao GM (`ChatMessage.getWhisperRecipients("GM")`).
- Ouro das fichas dnd5e: `actor.system.currency.{pp,gp,ep,sp,cp}` (converter para po).
- Perícias do fundador: `actor.system.skills[abrev].total` (inv, his, sur, ins, per, dec, itm).
- Hook de descanso: `dnd5e.restCompleted(actor, result, config)` com `result.longRest`.
