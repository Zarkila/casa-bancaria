# PROGRESSO

Atualizado: 2026-12-10

## Fase atual: v1.1.1 publicada e instalação confirmada no Foundry de teste

A fase 4 terminou com a publicação da v1.0.0 em 2026-12-09. O usuário confirmou que a versão publicada funciona no Foundry dele.

## Correções da v1.1.1

O teste de mesa com jogador em 2026-12-10 gerou as correções D-421 a D-427. A janela de descanso deixa o dono escolher quem testa o negócio, rolar dados públicos, usar módulos e favores e propor ajustes para o Mestre confirmar. Os favores seguem até o evento elegível, o Mestre pode elevar o teto de renda da cidade e o dono pode nomear funcionários comuns. O Histórico soma as moedas roubadas e os casos aplicam a exclusão de investigadores, o salário individual do suspeito ofendido e a escolha do dono de acusar ou prender.

A revisão independente aprovou as regras e a integração. Passaram 1.012 testes unitários com 100% de cobertura das regras. Dos 35 cenários no Foundry, 34 passaram na primeira execução. O cenário de equipe, renda e histórico passou após ajustar a preparação dos navegadores automatizados. A repetição focada também confirmou a rolagem com aprovação do Mestre, a escolha de módulo pelo jogador e os favores da doca e da guilda.

A v1.1.1 foi publicada com autorização do usuário em 2026-12-10. A tag aponta para `84aba61`. O manifesto e todos os arquivos do ZIP publicados conferem com o conteúdo validado localmente. A instalação pelo manifesto público carregou a v1.1.1 junto com dnd5e e Plutonium e abriu a Lista de Bancos sem erros do módulo. [Versão 1.1.1](https://github.com/Zarkila/casa-bancaria/releases/tag/v1.1.1) · [Execução do GitHub Actions](https://github.com/Zarkila/casa-bancaria/actions/runs/48663707895)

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

- F13 motor do descanso — APROVADO (080d055). F15 interface — APROVADO (feb0fd8; D-289 pagar negócio com a ficha).
- F16 E2E completo (9d94487): campanha pela interface, recarga, sem conflito com Plutonium/dnd5e.
- F17 publicado: repo público https://github.com/Zarkila/casa-bancaria, tag v1.0.0, release com module.json + module.zip
  (GitHub Action `release.yml` cria o release a cada tag vX.Y.Z). O usuário escolheu publicar também o PDF.
- F18 instalação pelo manifest publicado testada no Foundry de teste (`npm run test:install`); manual em docs/MANUAL.md = README.md.

- v1.1: G01 a G06 e B1, B2, B4, B5 e B6 concluídas. A janela interativa, as abas Casos e Mestre e a integração da cópia de segurança estão no commit d25062c.
- B3 (v1.1) jogadores donos de banco aprovada na revisão independente. O jogador gerencia o próprio banco, consulta o Oráculo e escolhe a vigilância da Sentinela. O Mestre confirma cada descanso e trata as decisões reservadas a ele. O segredo é preservado na interface (D-420). Passaram 991 testes unitários com 100% de cobertura do núcleo e os quatro cenários em `tests/e2e/b3.spec.mjs` com dois navegadores.
- V11: manual, README, changelog e metadados da versão 1.1.0 preparados. Pacote gerado em `dist/v1.1.0/` e instalado pelo manifesto local no Foundry de teste, com dnd5e e Plutonium ativos.
- V11: validação local aprovada na revisão independente. Passaram 991 testes unitários com 100% de cobertura do núcleo e os 31 cenários de regressão no Foundry, incluindo a migração de dados da v1.0 com cópia de segurança. O novo cenário `tests/e2e/v11.spec.mjs` passou na repetição focada após um ajuste na espera da gravação da oferta. Ele acompanha os três níveis com Mestre e jogador, incluindo carta de crédito, saque e quitação parcial com dois negócios simultâneos.
- V11: v1.1.0 publicada em 2026-12-10 com a tag apontando para `78b656b`. O fluxo automático falhou antes do empacotamento, então foram publicados os dois arquivos verificados localmente contra a tag. O manifesto e o ZIP públicos são idênticos aos arquivos validados. [Release v1.1.0](https://github.com/Zarkila/casa-bancaria/releases/tag/v1.1.0) · [Execução do GitHub Actions](https://github.com/Zarkila/casa-bancaria/actions/runs/48601241478)
- V11: `npm run test:install` confirmou a instalação da v1.1.0 pelo manifesto público no Foundry de teste. O módulo abriu a Lista de Bancos com dnd5e e Plutonium ativos, sem erros do módulo.

## Versão disponível
- O manifesto público oferece a versão 1.1.1 para instalação e atualização. [Manifesto público](https://github.com/Zarkila/casa-bancaria/releases/latest/download/module.json)

## Como lançar uma versão nova
1. Atualizar `version` e o `download` (vX.Y.Z) em module.json; `npm test`.
2. Commit, `git tag vX.Y.Z`, `git push origin main vX.Y.Z` → a Action publica o release.
3. `npm run test:install` confere a instalação pelo manifest.

## Pendências conhecidas (pequenas, não bloqueiam)
- Excluir banco não devolve ouro (D-287). Dados ficam numa setting de mundo legível por jogadores via console (D-101) — mantido por decisão do usuário (D-420: confiança; segredo só na interface).
- Dois mestres gravando ao mesmo tempo: vale o último.

## Comandos
- `npm run test:unit` (regras) · `npx playwright test` (Foundry de teste) · `npm test` (tudo) · `npm run test:install` (instalação pelo manifest publicado)

## Notas históricas da integração da interface v1.1

Estas anotações acompanharam a integração das regras à interface até o commit d25062c. O estado atual de cada funcionalidade está no checklist da v1.1 em `docs/PLANO.md`.
- G02 cofre: barra/avisos de capacidade usam `vaultContents().limited` (não `total`); ouro e bens do fundador "fora do limite"; lembrete fixo enquanto `vaultCredit(bank)` ≠ null; diálogo de troca de cofre usa `vaultQuote` (custo, tipo, crédito, `fits`), opção "Aceitar o carvalho do nível" (`acceptIncludedVault`); `buyVault` pode devolver `item: null`; eventos "overflow" não existem mais.
- G06 migração: `vault.credit: null`; bancos v1 nível 2/3 com cofre menor → `applyLevelVault(bank, bank.level)`.
- G03: mostrar cliente que se assustou (`acceptClient` → `scared`); botão do Corretor de Clientes (`clientBrokerStatus`, escolher nível, `useClientBroker`, pendência client-offer com "reroll"); opção "vantagem da Esfinge" no teste (`useSphinxAdvantage`, G06 repassa no motor); Equipe mostra investigador (`investigatorInfo`) e taxa de renda com parcelas/teto (`incomeRateInfo`); Clientes mostram `base`/`extra`/`points` (`clientIncomeDetails`); aviso `staff-warning` ao contratar com restrição.
- Revisão G03: esconder a opção "reroll" do Corretor se a pendência client-offer for respondida em outro descanso; avisar se usar vantagem da guilda e da Esfinge no mesmo teste.
- G04 pendências para outras áreas: (G03/coordenador, após B1) tirar lembrete da Bruxa "a cada negócio" em business.mjs (~374) + teste business.test:295 + chave `sentimentalObjectPerBusiness`; `defensesByStage` esconder defesa inutilizada; `removeDefense`/troca de fechadura tiram o id de `disabledDefenses`; reparo de fechadura vs `CATEGORY_IN_PROGRESS`. (G05) substituir tratamento provisório de `open-case`; remover `managerSuspect`; `lossPending`. (G06) `disabledDefenses: []` em createBank/migração (+ teste do `?? []`); assalto via `rollCheck`; opção de duração em `startPanic` (28 do Vampiro). (Interface) pendência `open-case`; grupos `skeletons`/`disableDefense`; `reroll-extra:<staffId>`; botão "Reparar defesa" (`repairDefense`); mostrar `meta` das rolagens.
- G05 para G06: `cases: []` em createBank/migração (zerar marca antiga de suspeito D-29); motor: `refreshCases` + `caseEchoes` antes dos testes de negócio, `investigatorRestTests` no fim, `investigate` do fundador oferecido no descanso (bônus Int/Sab), `consumeEchoBusinessDisadvantage` antes de cada teste de negócio; adotar `rollCheck` (scripts/rules/rolls.mjs) em negócio e assalto. Interface: esconder `secret: true` dos jogadores; `caseView` sem forGM para jogadores; open-case = seleção múltipla com `count`; botões via `caseOptions` (Investigar, Acusar, Oráculo, Doppelgänger, Vigiar, Encerrar/recapturado); `meta.table` nos d6 de eco/culpado; B5 passa `extraBonusParts`/`advantage`/`disadvantage`.
- G06/B4/B5 (núcleo pronto): (1) storage/backup: antes de migrar, guardar cópia em `casa-bancaria.banksBackup` (D-305) — `migrateBank(bank, ctx?)` já leva v1 → v2; default da setting `banks` ainda diz `schemaVersion: 1` (inofensivo). (2) Descanso: passar `businessOpts[entryId]` (Esfinge/guilda/doca, avisar "business-option-unavailable"), `founderInvestigation` (caso, Investigação/Intuição, bônus da ficha, Sala) — pode mudar na retomada se o caso abriu neste descanso — e `investigatorInterrogationCaseId`; mostrar "founder-investigation-failed". (3) Fora do descanso: botão "Investigar" do fundador = `cases.investigate` (mesma recarga do descanso). (4) `ctx.onStep` (D-362) já usado pela B6; o avanço do relógio não passa por ele. (5) B5: tela "Bônus do Mestre" (criar/editar/ligar/desligar/remover — `addManualBonus`/`updateManualBonus`/`removeManualBonus`), mostrar na Segurança as partes `source: "manual"` e `computeSecurity().mode`; rolagens já trazem `manual: true` nas parcelas e eventos com `manualBonuses`. (6) B4: botão "Ajustar" em cada depósito (cidade, cliente, gema/objeto, ouro do fundador) → `adjustDeposit({ kind, id, delta, by: game.user.name, at: data local, note })`; histórico = `depositAdjustments(bank)`; mostrar o aviso "deposit-adjust-over-capacity"; só GM. (7) Ficha do assalto narrado já esconde defesas inutilizadas; evento novo "defense-repair-moot".
- B1: decisions.mjs ~132 (pedido de bônus do fundador com gerente vago) usar `${context.skillText ?? context.skill}` no rótulo.
