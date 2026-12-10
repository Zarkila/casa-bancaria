# ARQUITETURA — convenções obrigatórias para todos os agentes

Leia junto com `AGENTS.md`, `docs/PLANO.md`, `docs/DECISOES.md` e `docs/regras-pdf.txt` (texto do PDF NOVO,
`A Casa Bancaria2.pdf`, que é a fonte das regras desde a v1.1; o antigo ficou em `docs/regras-pdf-v1.txt`).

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
  schemaVersion: 2,            // v1.1 (G06); migrateBank leva bancos v1 → v2
  id, name, founderActorId, founderName, settlement, authorized: true,
  level: 0,                    // 0 = nível 1 em montagem; 1..3
  founderPresent: false,
  clock: { rest: 0, openedAtRest: null },
  vault: { material: "carvalho-reforcado", size: "arca", enchantments: [], credit: null },
  funds: { founder: 0, items: [] },          // ouro do fundador no cofre; itens {id,name,value}
  deposits: { city: 0, debt: 0, cityManual: 0 }, // cidade no cofre; dívida; soma dos ajustes manuais (B4, D-393)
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
  restRun: null,                             // cursor do descanso em andamento (engine.mjs, D-260)
  cases: [],                                 // casos de suspeitos (G05)
  disabledDefenses: [],                      // defesas inutilizadas pela Sabotagem grave (G04)
  manualBonuses: []                          // bônus manuais do Mestre (B5, manual.mjs)
}
```

## Camada Foundry

- Armazenamento: setting de mundo `casa-bancaria.banks` = `{ schemaVersion, banks: {id: Bank} }`.
- B3 (D-420, confiança nos jogadores): o banco fica inteiro às claras na setting; o segredo é só na interface.
  Para quem não é Mestre, `storage.getBank(s)` devolve `playerView(bank)` (`scripts/rules/secrets.mjs`: sem culpado,
  sem os d6 de eco, descanso parado resumido) — toda tela de jogador lê só isso. Só o Mestre grava.
- Jogador dono (B3): ações passam por `remote.mjs` (consultas `user.query` ao Mestre ativo; o Mestre confere dono e
  ação, roda `actions.runExec` e grava). Ação nova de jogador: entrar em `EXEC` (actions.mjs) com argumentos
  validados no Mestre; ação só do Mestre: entrar em `GM_ONLY_OPS`. Janela do descanso espelhada no jogador:
  `rest-window.mjs` (`mirrorState`, consultas `restMirror`/`restRoll`/`restDecision`). O dono aciona os dados
  públicos e responde às escolhas públicas. O Mestre confirma os ajustes propostos pelo jogador (D-423).
  O jogador escolhe o suspeito para o
  Oráculo e para a Sentinela, e recebe a resposta pública do Oráculo (D-357). As duas rolagens de eco ficam
  reservadas ao Mestre. O efeito do eco aparece na janela do jogador sem o número sorteado.
- No navegador do Mestre, as ações e os descansos reservam o banco durante a execução. As gravações na
  configuração de bancos são feitas em sequência, lendo o valor mais recente antes de cada gravação.
- Janelas: `foundry.applications.api.ApplicationV2` + `HandlebarsApplicationMixin`, templates em `templates/`.
- Rolagens: `new Roll(formula).evaluate()`; cartões de chat sussurrados ao GM (`ChatMessage.getWhisperRecipients("GM")`).
- Ouro das fichas dnd5e: `actor.system.currency.{pp,gp,ep,sp,cp}` (converter para po).
- Perícias do fundador: `actor.system.skills[abrev].total` (as 18 do 5.5); com atributo escolhido diferente do da perícia, `founderSkillBonus(actor, skill, ability)` = total − mod do atributo da perícia + mod do escolhido (`system.abilities[x].mod`, D-381).
- Hook de descanso: `dnd5e.restCompleted(actor, result, config)` com `result.longRest`.

## Versão 1.1 — acréscimos obrigatórios

### Contrato de rolagem v2 (para a janela interativa do descanso, B6)
- `ctx.roller(formula, meta?)` → `Promise<{ total, terms?, dice?, advantage?, disadvantage?, extraBonus? }>`. O `meta` descreve o que
  está sendo rolado, para a interface mostrar ANTES de rolar:
  `{ kind, label, secret?, dc?, bonusParts?: [{label, value, manual?}], mode?, modeSources?,
     table?: { title, rows: [{ range:[min,max], label, detail? }] }, context? }`.
- Testes d20 (negócio, investigação, assalto) passam pelo ajudante único `rollCheck(c, spec)` de
  `scripts/rules/rolls.mjs` (G06). Ele chama o roller uma vez com `meta.kind = "check"`; se a resposta trouxer
  `dice` (a interface já resolveu vantagem/desvantagem) usa esses dados; senão, com vantagem/desvantagem, pede
  um segundo `1d20` (é o que `scriptedRoller` faz nos testes). As fontes adicionais de vantagem e desvantagem
  se somam às fontes das regras (`modeSources`). `extraBonus` soma ao total. Devolve
  `{ dice, die, bonus, extraBonus, total, dc, margin, success, mode, parts }`.
- `meta.kind` dos testes d20 é sempre `"check"`; o tipo do teste vai em `meta.checkType`
  (`"investigation"` | `"business"` | `"assault"`), passado a `rollCheck` como `spec.checkType` (G05, D-359).
- Rolagens de tabela (d8 de complicação, d6 de ecos, d6 de assalto aleatório, d6 secreto do culpado) mandam
  `meta.table` com TODAS as linhas; rolagens secretas mandam `meta.secret = true`.
- Roller que só devolve `{ total }` continua válido (compatibilidade com os testes).

### Motor do descanso v1.1 (G06 — engine.mjs)
- Etapas: obras → renda → clientes → d6 de assalto → casos (refreshCases + caseEchoes) → negócios (com o eco "Clima
  ruim" e as escolhas por negócio) → investigação do fundador → investigador (D-361).
- Opções (`runLongRest(bank, ctx, opts)` / `resumeLongRest(bank, answers, ctx, opts)`): `founderSkillBonus`, `remote`,
  `businessOpts: { [entryId]: { useSphinxAdvantage, useGuildAdvantage, useDockFavor } }` (D-364),
  `founderInvestigation: { caseId, skill: "inv"|"ins", founderBonus, useInterrogationRoom }` (D-302, D-361),
  `investigatorInterrogationCaseId` (Sala de Interrogatórios no teste do investigador).
- Acompanhamento (D-362): `ctx.onStep?.(info)` depois de cada etapa que produziu algo, com
  `info = { step, rest, entryId?, events, pending, bank }`; step ∈ constructions | income | clients | assault | cases |
  businesses | founder-investigation | investigations | decisions (`pendingId`) | done. O avanço do relógio só vem no
  retorno da chamada.

### Ferramentas do Mestre (B4/B5 — manual.mjs)
- Bônus manuais: `addManualBonus(bank, { name, target, value?, mode?, active? })`, `updateManualBonus(bank, id, changes)`,
  `removeManualBonus(bank, id)`, `manualBonuses(bank, { target?, active? })`, `manualBonusEffects(bank, target)`.
  Aplicados pelo próprio núcleo: computeSecurity (dentro do +10 — D-390), businessTest e investigate (D-391).
- Ajustes de depósitos: `adjustDeposit(bank, { kind: "city"|"client"|"item"|"founder", id?, delta, by, at, note? }, ctx)` e
  `depositAdjustments(bank)` (ledger `type: "ajuste-manual"` — D-392..D-394).

### Estado do banco v2 (schemaVersion 2; `migrateBank(bank, ctx?)` leva v1 → v2 sem perder nada — D-360)
Campos novos (todos existem desde `createBank` e são criados pela migração; o núcleo os lê direto, sem `?? valor`):
- `cases: []` — casos de suspeitos (G05).
- `disabledDefenses: []` — defesas inutilizadas pela Sabotagem grave até o reparo (G04).
- `vault.credit: null | { size, value }` — crédito do cofre de carvalho incluso no nível (G02, D-300).
- `manualBonuses: []` — `{ id, name, target: "security"|"business"|"investigation", value, mode: null|"advantage"|"disadvantage", active }` (B5).
- Ajustes manuais de depósitos (B4) entram no `ledger` com `type: "ajuste-manual"`, `by` (nome do usuário) e
  `at` (data em texto, fornecida pela camada Foundry — o núcleo continua sem `Date`).
