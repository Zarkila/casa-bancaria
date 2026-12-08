# DECISÕES

Formato: ID · decisão · motivo. D-01…D-51 = respostas do usuário na Fase 1 ("ok para todas", 2026-12-08),
numeradas como em `docs/PERGUNTAS.md`. Novas decisões da Fase 3 começam em D-100.

## Preparação
- D-01 Node 26.14, npm, gh, zip instalados pelo usuário. Verificado 2026-12-08.
- D-02 gh autenticado como `Zarkila` (escopos repo, workflow).
- D-03 Repositório `Zarkila/casa-bancaria`, id `casa-bancaria`, título "A Casa Bancária".
- D-04 Commits como `Zarkila <205813487+Zarkila@users.noreply.github.com>` (config local do repo).
- D-05 Usuário mantém o Foundry fechado durante a Fase 3.
- D-06 Copiar dnd5e e Plutonium para a pasta de teste (só cópia).
- D-07 Compat: Foundry min 14 / verified 14.371; dnd5e min 6.0.6 / verified 6.1.2.

## Interface
- D-08 Abrir por ícone na barra da esquerda + botão na aba Atores.
- D-09 Abas: Resumo, Equipe, Cofre e Defesas, Negócios, Clientes, Módulos, Obras, Histórico.
- D-10 Só o mestre vê; botão "mostrar resumo no chat".
- D-11 Rolagens automáticas com Roll do Foundry, sussurradas ao mestre.
- D-12 Somente português.

## Tempo e ouro
- D-13 Descanso longo: automático pelo descanso da ficha do fundador (com confirmação) + botão manual.
- D-14 Vários bancos por mundo, um por personagem fundador.
- D-15 Saldo do fundador registrado no módulo (ouro dele no cofre); transferências com a ficha; aliados contribuem.
- D-16 Gemas/objetos: nome + valor em po, contam na capacidade; Relíquia sob custódia = 0 po.
- D-17 Arredondar para o po inteiro mais próximo (0,5 arredonda para cima).
- D-18 Cofre cheio: depósitos (cidade/clientes) têm prioridade; ouro do fundador excedente vai para a ficha com aviso. (Nível 1: arca 2.000 po cheia só com depósitos — aceito pelo usuário.)
- D-19 Todas as obras correm em paralelo.
- D-20 Renda, d6 de assalto aleatório e recargas de 7 contam a partir da abertura (fim da montagem do nível 1), no mesmo momento.
- D-21 Saque do Grande Banco quitado por lucros de negócios e pela renda dos depósitos.

## Equipe
- D-22 Pode contratar funcionários além do exigido.
- D-23 Guardas: Segurança = bônus da categoria mais baixa entre guardas normais (não soma).
- D-24 Extraordinários sempre aplicam sua vantagem; "categoria mais baixa" só entre normais.
- D-25 Esqueletos vigias: +1 por esqueleto, cada um ocupa uma vaga de guarda.
- D-26 Promoção: o Comum trabalha até o novo chegar.
- D-27 Modron como tesoureiro: renda 5%.
- D-28 Esfinge: desonesto = "Mercadoria sem procedência" + negócios marcados pelo mestre.
- D-29 "Gerente suspeito": só aviso.
- D-30 Equipe de ampliação chega ao fim da obra.
- D-31 Mestre pode criar funcionários, negócios e clientes personalizados.

## Negócios e complicações
- D-32 Fundador presente: rola a perícia do negócio na ficha dnd5e.
- D-33 Nível 3 com 2 negócios: folha paga ao iniciar cada um.
- D-34 Folha não paga: negócio não começa + Revolta média nos negócios em andamento.
- D-35 Perdas descontadas na conclusão, com opção de pagar na hora.
- D-36 Calote grave: negócio continua até o fim, sem lucro.
- D-37 Grande assalto: mesma rolagem, perdas 20% (falha) / 50% (falha por 5+).
- D-38 Revolta média/grave afeta todos os negócios; Corrida média só o negócio afetado.
- D-39 "Um grau mais grave" pode ultrapassar a gravidade máxima do risco.
- D-40 "Um grau menos grave" sobre leve = ignorada.
- D-41 Reduções de perda multiplicam.
- D-42 Negócios de níveis inferiores permitidos.
- D-43 Recusar favor do Diabo: negócio cancelado, capital volta menos perdas, sem lucro; vaga de gerente aberta.
- D-44 Catálogo mostra tudo do nível; mestre marca o que está em oferta.

## Cofre, assaltos e depósitos
- D-45 Mímico + Abóbada: 3/4 protegidos (somam).
- D-46 Capital misto: perdas proporcionais entre fundador e depositantes.
- D-47 Limite +10 vale para tudo (inclusive Mendigo +3).
- D-48 Assalto narrado: ficha da cena + valor levado digitado + botão de recuperação.

## Clientes
- D-49 Renda do cliente = valor da tabela, proporcional à parte no cofre; tesoureiro não altera.
- D-50 Particularidades narrativas = lembretes + botões.
- D-51 Encantamento grátis do Arquimago escolhido pelo fundador; some quando o cliente sai.

## Decisões técnicas (Fase 2)
- D-100 JS puro sem bundler; regras em `src/rules` sem Foundry; Vitest + Playwright. Motivo: menos ferramentas, regras testáveis.
- D-101 Dados em setting de mundo, não em flags de atores. Motivo: evita qualquer interferência com Plutonium/dnd5e.
- D-102 Foundry de teste via `node main.mjs` (sem Electron) na porta 30001 com dataPath temporário.
- D-103 Código em `scripts/` (não `src/`): o zip contém module.json, scripts/, templates/, styles/, lang/. Detalhes em `docs/ARQUITETURA.md`.
- D-104 Foundry de teste: mundo criado pela rota interna `/create` (action createWorld) e aberto por `/setup` (launchWorld), entrando como "Gamemaster". Plutonium exige lib-wrapper, também copiado.
- D-105 Erros de console de OUTROS pacotes (ex.: Plutonium) são registrados mas não falham o E2E; erros que mencionam este módulo falham.
- D-106 Sub-agentes não fazem commit: o coordenador integra, roda tudo e commita após aprovação do revisor.

## Decisões da Fase 3
- D-110 (F01) Vantagens de nível são cumulativas: o Grande Banco mantém a carta de crédito do nível 2 (`LEVEL_PERKS[id].minLevel`). · "Cada nível exige o anterior"; o PDF não diz que a vantagem se perde.
- D-111 (F01) Tesoureiro extraordinário (Modron, Dao, Naga, Mímico) usa a renda base de 5% e soma o bônus da criatura (Dao 7%, Naga 6%); o +1% do Vampiro (gerente) soma à taxa de quem ocupa a vaga de tesoureiro. · O extraordinário "substitui o benefício da função" e o PDF dá 5% como renda padrão; mesma lógica de D-27. (Revisor F01: Mímico incluído — sem isso o tesoureiro Mímico renderia 0%, pior que não ter tesoureiro nos níveis 1–2.)
- D-112 (F01) "Erros nos livros" do Modron não tem efeito mecânico além de ignorar Fraude (`ignoreBookErrors` é só texto). · O PDF não liga "erros nos livros" a nenhuma complicação; tratá-lo como Fiscal seria inventar regra.
- D-113 (F01) Margem = total − CD. Igualar a CD (margem 0) conta como "supera por menos de 2" (risco médio) e como "não supera por 5 ou mais" (risco alto); "superar por 5 ou mais" = margem ≥ 5. · Leitura coerente: se superar por 1 gera complicação no médio, igualar (pior) também gera.
- D-114 (F01) A folha do Mímico ("20 po em carne") conta como 20 po na folha. · O valor está em po no PDF; "em carne" é só a forma de pagamento.
- D-115 (coordenador) "Vaga aberta" = posição da equipe EXIGIDA pelo nível sem ocupante ativo. Funcionário extra (D-22) que sai não abre vaga. Motivo: a tabela de equipe exigida define as vagas.
- D-116 (coordenador) Bônus de renda de extraordinários (Vampiro +1%, Dao, Naga) e a taxa do tesoureiro valem só para os depósitos da cidade; clientes rendem o valor fixo da tabela (D-49).
- D-120 (F02) Recargas "uma vez a cada N descansos" usam janelas alinhadas à abertura: [abertura + k·N, abertura + (k+1)·N); pode usar se não usou na janela atual. Antes da abertura, não pode. · D-20 manda contar recargas a partir da abertura, "no mesmo momento" que renda e d6.
- D-121 (F02) Efeitos temporários: `untilRest` é inclusivo (vale enquanto descanso atual ≤ untilRest); `null` = sem prazo. · Convenção única para todas as áreas.
- D-122 (F02) A fundação (custo do nível 1) é paga por fora do cofre (fichas do fundador/aliados), lançada no ledger com source "external" e `contributors` (padrão: o fundador paga tudo). O núcleo só confere o ouro se receber `available`; a camada Foundry confere as fichas. · O banco ainda não tem cofre ao ser fundado.
- D-123 (F02) Cancelar uma obra não devolve o custo. · O PDF não prevê reembolso; o mestre pode lançar uma receita manual.
- D-124 (F02) Ao concluir um nível, a equipe comum contratada é a que falta para a exigência do novo nível, contando quem já ocupa a função (inclusive extras, extraordinários e quem ainda está chegando; status "vaga"/"saiu" não conta). · "O custo do nível inclui a contratação de uma equipe comum" (D-30: chega no fim da obra).
- D-125 (F02) Prioridade dos depósitos (D-18): para abrir espaço só sai ouro do fundador (para a ficha); gemas/objetos ficam. Se ainda faltar espaço, o excedente de depósitos não entra (R-DEP-06). · D-18 fala só do "ouro do fundador excedente".
- D-126 (revisão F02) A obra de fundação (nível 1) não pode ser cancelada; a abertura usa o readyAtRest da obra. Motivo: sem caminho para recomeçar a fundação; robustez do ciclo D-20.
