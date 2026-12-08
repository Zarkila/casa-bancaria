# PLANO — Módulo Foundry "A Casa Bancária"

Status: **aguardando aprovação do usuário** (Fase 2). Fonte da verdade das regras: `A Casa Bancaria.pdf`
(texto extraído em `docs/regras-pdf.txt`). Decisões sobre ambiguidades: `docs/DECISOES.md` (D-01…D-51 = respostas da Fase 1).

## 1. Identidade do pacote

| Campo | Valor |
|---|---|
| id | `casa-bancaria` |
| título | A Casa Bancária |
| repositório | `https://github.com/Zarkila/casa-bancaria` (público) |
| manifest | `https://github.com/Zarkila/casa-bancaria/releases/latest/download/module.json` |
| download | `https://github.com/Zarkila/casa-bancaria/releases/download/vX.Y.Z/module.zip` |
| compatibilidade | Foundry minimum 14, verified 14.371 · dnd5e (relationships.systems) minimum 6.0.6, verified 6.1.2 |
| idioma | pt-BR apenas (`lang/pt-BR.json`, também registrado como `en` para funcionar com Foundry em inglês) |
| autor git | `Zarkila <205813487+Zarkila@users.noreply.github.com>` (configurado só no repositório local) |

Não é publicado na lista oficial de pacotes do Foundry.

## 2. Arquitetura

JavaScript puro (ES modules), **sem bundler**: o Foundry carrega `scripts/main.mjs` direto. Duas camadas:

```
scripts/                      (copiado para o zip como está; D-103)
  rules/                      ← NÚCLEO PURO: zero referência a Foundry/globals. 100% testado.
    data/                     tabelas do PDF transcritas (níveis, equipe, salários, cofres,
                              encantamentos, defesas, depósitos, clientes, negócios,
                              complicações, módulos, extraordinários)
    state.mjs                 forma do estado do banco + criação + validação + migração de versão
    clock.mjs                 descansos longos, ciclos de 7/15, recargas, efeitos temporários
    construction.mjs          fila de obras (nível, cofre, encantamento, defesa, módulo, contratação)
    staff.mjs                 vagas exigidas, categorias, "categoria mais baixa", folha, vagas abertas
    vault.mjs                 capacidade, conteúdo, CA/PV/resistências, transferências
    security.mjs              cálculo da Segurança (limite +10)
    deposits.mjs              depósitos da cidade/clientes, renda, dívida, capital de depósitos
    clients.mjs               clientes especiais e particularidades
    business.mjs              iniciar, testar, progresso, concluir, cancelar
    complications.mjs         gatilho por risco, d6, gravidade, graus, perdas, reduções
    modules.mjs               módulos anti-complicação, usos e recargas
    assault.mjs               assalto aleatório, resolução, grande assalto, assalto narrado, recuperação
    perks.mjs                 carta de crédito (nível 2), saque além do saldo (nível 3)
    engine.mjs                orquestra um "descanso longo" completo e devolve eventos + decisões pendentes
  foundry/                    ← CAMADA FINA de integração (testada pelo E2E)
    main.mjs                  hooks init/ready, registro de settings, API em game.modules.get(id).api
    storage.mjs               lê/grava bancos na setting de mundo `casa-bancaria.banks`
    dice.mjs                  adaptador: rolagens pelo Roll do Foundry (Dice So Nice funciona)
    actors.mjs                ouro da ficha dnd5e (system.currency), perícias do fundador
    chat.mjs                  cartões de chat sussurrados ao mestre
    rest-hook.mjs             `dnd5e.restCompleted` do fundador → pergunta "avançar o banco?"
    apps/                     janelas ApplicationV2 + HandlebarsApplicationMixin
templates/  styles/  lang/  module.json
```

**Determinismo / dados:** as regras nunca chamam `Math.random`. Elas recebem um `roller` assíncrono
(`roll("1d20+6")` → `{total, dice}`). Nos testes é um roller roteirizado; no Foundry é o `Roll` real.

**Decisões do mestre no meio do cálculo** (ex.: Revolta leve "pague folha ou perca progresso", usar
módulo X, favor do Diabo): o motor devolve `pendingDecisions` com opções; a interface pergunta e chama
`applyDecision`. Assim tudo é testável sem interface.

**Onde os dados ficam:** uma setting de mundo (`scope: "world"`, só o mestre grava) com um objeto
`{ schemaVersion, banks: { [id]: Bank } }`. Cada banco liga a um ator fundador (id). Histórico (livro-razão)
dentro do banco, com todas as movimentações em po. Sem flags em atores → nenhum conflito com Plutonium/dnd5e.

**Compatibilidade:** tudo com prefixo `casa-bancaria`/`cb-` (CSS, hooks, settings); nenhuma alteração em
classes do dnd5e ou do core; apenas leitura de `actor.system.currency` e `actor.system.skills` e escrita
em `system.currency` quando o mestre transfere ouro.

## 3. Interface (o que o mestre vê)

- Ícone de moedas na barra de ferramentas da esquerda + botão "Casa Bancária" no topo da aba Atores.
- **Lista de bancos** → criar banco (escolhe o personagem fundador e confirma autorização local).
- **Janela do banco** com abas:
  - *Resumo*: nível, descanso atual, próximos eventos (renda, d6 de assalto, obras), Segurança, saldo,
    alertas (vagas abertas, dívida, folha). Botões grandes: **Avançar descanso longo**, **Iniciar negócio**,
    **Mostrar resumo no chat**, **Fundador presente** (liga/desliga).
  - *Equipe*: vagas exigidas × ocupadas, categoria, salário, contratar/promover/demitir/marcar morto,
    extraordinários e personalizados.
  - *Cofre e Defesas*: material/tamanho, CA/PV/resistências, capacidade (barra), conteúdo (ouro do
    fundador, depósitos, gemas/objetos), encantamentos, defesas, transferência com a ficha.
  - *Negócios*: catálogo por nível (o mestre marca o que está em oferta), negócios em andamento com
    barra de progresso, perdas acumuladas, efeitos ativos.
  - *Clientes*: catálogo, aceitar/remover, particularidades com botões/lembretes.
  - *Módulos*: comprar, recargas, uso.
  - *Obras*: fila com descansos restantes.
  - *Histórico*: livro-razão filtrável.
- Diálogos de decisão (complicações, módulos, assalto narrado) e cartões de chat para o mestre.

## 4. Ordem de construção (funcionalidades = checklist)

Cada item: testes primeiro → código → testes passando → revisão contra o PDF → commit.

- [x] F00 Infraestrutura: git, package.json, Vitest, module.json, estrutura, CLAUDE.md, script `npm test`
- [x] F01 Tabelas do PDF (dados) com teste que confere cada valor
- [x] F02 Estado do banco, fundação (4.000 po, autorização, 5 descansos), relógio de descansos, fila de obras, ampliações de nível
- [ ] F03 Equipe: exigências, categorias, folha, contratação/promoção/reposição, vagas abertas e consequências, extraordinários, personalizados
- [x] F04 Cofre: materiais × tamanhos, capacidade, CA/PV/resistências, encantamentos (1/2/3), troca de cofre, conteúdo e transferências
- [ ] F05 Segurança e defesas: catálogo, uma fechadura, guardiões, guardas, limite +10
- [ ] F06 Depósitos da cidade e renda: chegada, capacidade, renda por tesoureiro, capital de depósitos (metade), dívida, pânico (14 descansos)
- [ ] F07 Clientes especiais: limites por nível, renda, todas as particularidades
- [ ] F08 Negócios: catálogo, disponibilidade, iniciar (capital + folha), teste por descanso, progresso, conclusão/lucro, cortes (Dragonete/Dao), restrições (Modron/Esfinge/Ogro/Gerente Mestre), d6 do Diabrete/Mímico
- [ ] F09 Complicações: gatilho por risco, d6, gravidade, graus (+/−), 18 efeitos, limite ao capital, reduções (escriba/avaliador/extraordinários/Fundo)
- [ ] F10 Módulos anti-complicação: compra, requisitos, recargas 7/15, efeitos, Corvos, Abóbada
- [ ] F11 Assaltos: d6 a cada 7 (nível 3 e Relíquia), resolução 1d20+Seg × CD, grande assalto, proteções (Mímico/Abóbada), perdas proporcionais, assalto narrado, recuperação
- [ ] F12 Vantagens de nível: carta de crédito (nível 2), saque de 3.000 po (nível 3) e quitação
- [ ] F13 Motor do descanso longo completo (ordem dos eventos) + decisões pendentes
- [ ] F14 Integração Foundry: settings/armazenamento, dados, ouro das fichas, hook de descanso, chat
- [ ] F15 Interface: janelas e diálogos
- [ ] F16 Testes E2E no Foundry de teste (inclui Plutonium carregado, zero erros no console)
- [ ] F17 Empacotamento + GitHub Actions + repositório + release v1.0.0
- [ ] F18 Teste de instalação pelo manifest publicado + MANUAL.md/README

## 5. Testes (um comando: `npm test`)

1. **Unitários (Vitest)** sobre `scripts/rules/**`: cada regra do PDF tem ≥1 teste cujo nome cita a regra
   (ex.: `"[PDF p.6 Complicações] Médio: supera a CD por menos de 2 gera complicação"`). Cobertura
   exigida: 100% de linhas/ramos em `scripts/rules` (o comando falha abaixo disso).
2. **Teste de rastreabilidade**: um teste lê `docs/regras-rastreio.md` (lista de todas as regras do PDF,
   cada uma com ID) e falha se alguma regra não tiver teste com aquele ID.
3. **E2E (Playwright + Chromium próprio)**: `tests/e2e/foundry-harness.mjs`
   - cria pasta temporária em `/tmp/claude-1000/...`/`os.tmpdir()`, copia `license.json`, `systems/dnd5e`,
     `modules/plutonium` (somente leitura dos originais), copia os arquivos do módulo;
   - cria um mundo de teste dnd5e (arquivos `world.json`) com o módulo e o Plutonium ativos;
   - sobe `node <foundry>/resources/app/main.mjs --dataPath=<tmp> --port=30001 --world=cb-test --noupdate`;
   - entra como Gamemaster, abre cada janela/aba, cria banco, avança descansos, inicia negócio, provoca
     complicação, verifica valores na tela e **nenhum erro no console**; desliga e apaga a pasta.
   - Recusa-se a rodar se a porta for 30000 ou se o dataPath for a pasta real (trava de segurança).
4. **CI no GitHub**: roda os testes unitários a cada push (E2E só local, pois precisa da licença).

## 6. Publicação

- `npm run package` gera `dist/module.zip` + `dist/module.json` com URLs corretas.
- GitHub Actions `release.yml`: ao criar uma tag `vX.Y.Z`, roda os testes unitários, grava versão/URLs
  no `module.json`, gera o zip e cria a release com `module.json` e `module.zip` anexos.
- Fluxo de atualização futura: subir versão → `git tag vX.Y.Z && git push --tags` → o Foundry mostra
  "atualização disponível".
- Validação final: no Foundry de teste, instalar pelo link do manifest publicado e rodar o E2E de fumaça.

## 7. Método de trabalho (sub-agentes)

- Agente principal = coordenador: divide, entrega briefing com trechos do PDF + decisões, integra, commita.
- **Implementador** (um por funcionalidade, sequencial quando mexem nos mesmos arquivos, em paralelo
  quando independentes): briefing padrão com regras relevantes, arquivos permitidos, TDD obrigatório,
  critério de pronto, proibido inventar regra (dúvida → registrar em `docs/DECISOES.md` como "pendente").
- **Revisor** (separado, sem ter escrito o código): compara código + testes com o PDF e `DECISOES.md`,
  roda os testes, aponta divergências. Funcionalidade só é marcada [x] após "APROVADO" do revisor.
- Após cada funcionalidade: atualizar `docs/PROGRESSO.md`, marcar checklist aqui, commit.

## 8. Segurança operacional

- Nunca escrever em `~/.local/share/FoundryVTT` (nem pelo atalho `~/Foundryvtt Data`); só leitura/cópia.
- Foundry de teste: porta 30001, dataPath temporário. Usuário mantém o Foundry dele fechado na Fase 3.
- Nada de senha/token no repositório; `gh` já autenticado pelo usuário.
