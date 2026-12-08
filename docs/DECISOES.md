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
- D-140 (F04) O encantamento grátis do arquimago ocupa uma vaga do limite do tamanho (arca 1, armário 2, câmara 3) e não pode repetir um encantamento já aplicado ou em obra. · "Uma arca aceita 1 encantamento" é limite do cofre, sem exceção no PDF.
- D-141 (F04) Trocar para um cofre menor é bloqueado (VAULT_TOO_SMALL) se gemas/objetos + depósitos da cidade + clientes não couberem no novo tamanho; o ouro do fundador não bloqueia — ao concluir, o excedente vai para a ficha (makeRoom, D-18). Se depósitos crescerem durante a obra e não couberem, a conclusão aplica o cofre e gera aviso + pendência "vault-overfull" para o mestre. · Depósitos têm prioridade (D-18) e não podem exceder a capacidade (R-DEP).
- D-142 (F04) Ao concluir um cofre novo, encantamentos em obra são cancelados sem reembolso (seriam perdidos, R-ENC-04; D-123). Não se pode iniciar encantamento enquanto um cofre novo está sendo montado (VAULT_CHANGE_IN_PROGRESS); só uma troca de cofre por vez. · Evita gastar ouro em algo que se perde.
- D-143 (F04) PV atuais do cofre ficam em `bank.vault.hp` (campo novo dentro de vault; ausente = cheio, leitura `hp ?? maxHp`, limitado a 0..maxHp). O cofre novo começa cheio. Concluir Veios de Ferro Vivo mantém os PV atuais (só o máximo sobe); perder um encantamento reduz os PV ao novo máximo. Conserto (repairVault) não tem custo no PDF: fica a critério do mestre. · createBank não muda; leitura tolerante.
- D-144 (F04) `bank.vault.enchantments` guarda objetos `{ id, source: "obra"|"arquimago", clientId }`; entradas antigas como string são lidas como `source: "obra"`. Outras áreas devem usar vaultStats/vaultSecurity (vault.mjs), não ler a lista direto. · Precisa marcar o encantamento do cliente para removê-lo quando ele sai.
- D-145 (F04) O encantamento grátis do arquimago é aplicado na hora (sem obra nem custo), um por cliente, e some quando o cliente sai (removeClientEnchantment) ou quando o cofre é trocado (R-ENC-04); neste caso a conclusão do cofre gera pendência "choose-free-enchantment" para o fundador escolher outro, pois o cliente continua. · "Concede um encantamento gratuito enquanto for cliente" (D-51).
- D-146 (F04) Dano ao cofre: `damageVault(bank, amount, tipo, { critical, criticalBonus })` — `amount` é o dano de acerto normal e `criticalBonus` o extra dos dados do crítico, somado só se o cofre não for de adamantina. Ordem: imunidade → 0; resistência → metade arredondada para baixo; vulnerabilidade → dobro (regras do D&D 5.5). Imunidade dada por encantamento também tira o tipo da lista de resistências. · Regras padrão do D&D; o PDF manda usar "CA, PV e resistências".
- D-130 (F03) Extraordinário contratado chega na hora (0 descansos, sem obra): paga o valor da tabela (× quantidade nos Esqueletos) do saldo no cofre; condição narrativa (Diabo, Esfinge, Fantasma, personalizado sem custo) = 0 po, cumprida a critério do Mestre. · O PDF diz "encontrado em aventura ou conjurado a critério do Mestre", sem prazo de procura.
- D-131 (F03) Benefício efetivo de uma função: entre os normais ativos vale a categoria mais baixa; cada chave de benefício (bônus do gerente, reduções de perda, taxa do tesoureiro) que um extraordinário ativo da função define SUBSTITUI o valor dos normais (o melhor, se houver vários extraordinários); chaves que ele não define continuam vindo dos normais. Gerente extraordinário sem bônus definido e sem normais = +0. Segurança dos guardas extraordinários (Esqueletos, Ogro, Gárgulas) e da Naga não entra em `guardSecurity` (só normais, D-23): é somada pela Segurança (F05). · "Substitui o benefício da função" (PDF) + D-24.
- D-132 (F03) Taxa de renda dos depósitos da cidade: vaga de tesoureiro EXIGIDO → 0; tesoureiro ativo → taxa dele (D-131); sem tesoureiro e sem exigência (níveis 1–2) → 5% (taxa do Comum: "o fundador recebe 5% dos depósitos"). Tesoureiro extraordinário personalizado sem `incomeRate` usa 5% + seu bônus (generaliza D-111). Bônus de renda de extraordinários de outras funções (Vampiro +1%) soma em qualquer caso com renda > 0.
- D-133 (F03) Promoção/troca: `hireStaff` com `replacesId`; o antigo segue ativo (ocupa a vaga, recebe folha e dá o benefício) até o novo chegar e então sai sem abrir vaga. Extraordinário com `replacesId` troca na hora. Só uma substituição pendente por funcionário (ALREADY_REPLACING).
- D-134 (F03) Funcionário que morre/é preso/vai embora sai da lista `bank.staff` (o histórico fica nos eventos); quem ainda estava "procurando" tem a contratação cancelada sem reembolso (D-123). Esqueletos podem perder unidades (`count`) sem sair todos.
- D-135 (F03) Comum (repor vaga ou extra) custa 10× o salário e chega em 1 descanso (status "procurando"). Para vagas (D-115) só ocupa quem está "ativo": quem está procurando não ocupa.
- D-136 (F03) A folha conta só funcionários "ativos" (quem está procurando ainda não recebe; o Comum que aguarda o promovido recebe). Extraordinário: folha da tabela × `count`.
- D-137 (F03) Para não contar a mesma vaga duas vezes (countStaff/D-124), o promovido NÃO entra em `bank.staff` até chegar: fica em `construction[].data.member` da obra "hire"; `completeHire` o insere. Se o substituído sair antes, a promoção vira contratação comum "procurando" (entra em `bank.staff`). Cancelar a promoção = `cancelConstruction`. · Aviso do revisor da F02; evita mudar construction.mjs.
- D-147 (revisão F04) PV do cofre com Veios de Ferro Vivo arredondam para baixo (regra do D&D; D-17 é só para po). A obra de encantamento guarda o cofre-alvo; se o cofre mudou antes de concluir, o encantamento se perde. Motivo: consistência com D-146 e R-ENC-04.
- D-150 (F05) Cada defesa da tabela é instalada no máximo uma vez: não se compra a mesma de novo nem enquanto ela está em obra (DEFENSE_ALREADY_INSTALLED / DEFENSE_IN_PROGRESS). Defesas diferentes da mesma categoria (exceto fechadura) somam. `bank.defenses` guarda os ids instalados. · "Cada defesa é instalada separadamente"; os guardiões já vêm em grupo ("2 mastins").
- D-151 (F05) Fechadura (e qualquer categoria com `maxInstalled`): pode-se comprar outra com uma já instalada; a antiga continua valendo durante a obra e é retirada, sem reembolso, quando a nova fica pronta (completeDefense). Só uma obra de fechadura por vez (CATEGORY_IN_PROGRESS). · "Apenas uma fechadura pode ser usada por vez"; trocar é o caminho natural para melhorar a fechadura.
- D-152 (F05) Bônus temporário de Segurança = efeito de clock.mjs `{ kind: "security-bonus", untilRest, data: { value, name, source } }` (criar com `addSecurityBonus` de security.mjs); entra no limite +10. Bônus de uma única rolagem — aviso do Mendigo (+3 contra UM assalto, R-CLI-27) — passa por `computeSecurity(bank, ctx, { extraBonus: 3, extraLabel })`, sem efeito gravado. · Formato único para F09/F11.
- D-153 (F05) A Segurança não tem piso: pode ficar negativa (ex.: vagas de guarda com cofre de carvalho). O limite +10 vale para a soma de tudo (D-47); `uncapped` fica disponível para exibição. · O PDF só limita por cima.
- D-154 (F05) O nível exigido de uma defesa é comparado com o nível CONCLUÍDO do banco (`bank.level`): durante a montagem do nível 1 (nível 0) ou de uma ampliação, defesas do nível em obra ainda não podem ser compradas. Defesas de níveis inferiores são permitidas. · "Só se instala se o banco tiver o nível exigido."
- D-155 (F05) Defesas em obra não somam Segurança; `removeDefense` (defesa destruída/desmontada) não reembolsa (D-123). Extraordinários somam `securityBonus × count` (qualquer função: Naga é tesoureira); guardas normais entram com o bônus da categoria mais baixa (D-23), mostrado mesmo quando é +0.
- D-138 (F03, revisor) Benefício de função com extraordinários: para cada chave (bônus do gerente, reduções de perda, taxa de renda), valor efetivo = MÁXIMO entre a categoria mais baixa dos normais ativos e os valores definidos pelos extraordinários ativos da função. Tesoureiro: taxa = máx(taxa da categoria mais baixa dos normais, 5% + bônus de cada tesoureiro extraordinário — D-111). Ex.: Mímico + Mestre = 7%; Naga + Mestre = 7%; Dao sozinho = 7%; Diabo + gerente Comum = +8. Revoga o trecho da D-131 em que o valor do extraordinário "substitui" o dos normais. · PDF p.4 "ou mais com um tesoureiro melhor" e D-24 (o extraordinário sempre aplica sua vantagem e nunca piora a função).
- D-156 (coordenador, revoga parte da D-154) Durante a montagem da fundação (nível 0), peças de nível 1 (defesas e, por coerência, módulos de nível 1) podem ser compradas: D-19 (obras em paralelo, aprovada pelo usuário). Peças de nível maior seguem exigindo o nível concluído.
- D-160 (F06) Depósitos da cidade "em circulação" = no cofre (`deposits.city`) + emprestados como capital a negócios em andamento (`businesses[].capitalSources.city`) + dívida da cidade. O que falta até a tabela do nível ("esperando cofre maior") NÃO é guardado: é calculado (alvo − circulação) e entra quando `syncCityDeposits` é chamada com espaço (após `level-completed` e após troca de cofre). A dívida não é coberta por novos depósitos: é obrigação do fundador. · "O total sobe para o valor do novo nível"; sem campo novo para manter em sincronia.
- D-161 (F06) Qualquer dívida com depositantes (cidade ou cliente) bloqueia a renda e o uso como capital de TODOS os depósitos (cidade e clientes). · "Enquanto a dívida existir, o banco não recebe a renda dos depósitos nem pode usá-los como capital."
- D-162 (F06) Capital dos depósitos por "pool": limite = roundPo(fração × (no cofre + já emprestado aos negócios em andamento)) − já emprestado. Cidade: metade. Cliente: fração própria (notCapital 0, fullyCapital 1, padrão metade). `bank.businesses` = só negócios em andamento. · "Até metade dos depósitos, somando todos os negócios em andamento"; R-CLI-07.
- D-163 (F06) Dívida por origem: `deposits.debt` = total; `deposits.clientDebt` = `{ clientEntryId: po }` (parte de cada cliente); a parte da cidade é a diferença. Reposição/recuperação sem origem informada: cidade primeiro, depois clientes na ordem. Leitura tolerante (`?? {}`). · Repor devolve o ouro ao depositante certo.
- D-164 (F06) "Quitada a dívida, tudo volta ao normal no próximo pagamento": a renda volta no próximo fim de ciclo, sem pagamento retroativo dos ciclos perdidos; o uso como capital fica bloqueado até esse descanso (`deposits.normalAtRest`; se a dívida é quitada no próprio descanso de pagamento antes da renda, é ele mesmo). · Leitura literal de "tudo volta ao normal no próximo pagamento".
- D-165 (F06) Pânico (Corrida grave) = efeito `deposits-no-income` até rest + 14 (inclusivo, D-121); bloqueia só a renda (não o capital). Novo pânico durante outro estende o prazo (não acumula). Vale também para os clientes (F07 deve consultar `depositBlockers`). · "Os depósitos não rendem pelos próximos 14 descansos longos".
- D-166 (F06) Dinheiro de depositantes que volta ao cofre (fim de negócio, reposição, recuperação) tem prioridade (D-18: o ouro do fundador sai para a ficha). Se ainda não couber: cidade → fica "esperando cofre maior" (D-160); cliente → entra todo, com aviso e pendência "vault-overfull" (como D-141); cliente que já saiu → o valor é devolvido ao dono (evento). · Depósitos não podem exceder o cofre, mas o dinheiro de um cliente não pode sumir.
- D-167 (F06) `collectDepositIncome` pode ser chamada a cada descanso: paga só no fim de ciclo (7 desde a abertura) e uma vez por descanso (`cooldowns["deposit-income"]`). Ciclo bloqueado (dívida, pânico, vaga de tesoureiro) conta como pago: evento "deposit-income-blocked", sem renda. · Evita renda dobrada e pagamentos atrasados.
- D-168 (F06) Perdas de depositantes: `recordDepositorLoss` tira o valor do cofre (assalto, `fromVault: true`) ou só registra a dívida (`fromVault: false`). A perda num negócio é registrada por `returnDepositCapital(..., { lossFraction })`, arredondada por origem (roundPo), conforme D-46. O dobro do dragão (lossMultiplier) fica para F07/F09.
- D-180 (F12) Vantagens de nível exigem o nível CONCLUÍDO (`bank.level`) e o banco aberto; durante a ampliação vale a vantagem do nível já pronto (como D-154). Recarga com chave = id da vantagem em `cooldowns` (D-120). Carta e saque têm recargas independentes. · "Cada nível exige o anterior" + D-110.
- D-181 (F12) Carta de crédito: o valor (até 1.000 po) sai na emissão do saldo do fundador no cofre (`funds.founder`; gemas/objetos não contam); sem saldo suficiente, não emite (INSUFFICIENT_FUNDS). Beneficiário opcional (vazio = ao portador). A carta é devolvida no evento "credit-letter-issued" para a interface gerar a nota/item; o resgate é narrativo. · "Descontada do próprio saldo".
- D-182 (F12) Saque além do saldo: `amount` = total que vai para a ficha; o saldo do fundador no cofre é usado primeiro (esvazia) e só o que passar dele vira dívida (`bank.overdraft`, até 3.000 po). Se o saldo cobre tudo, use o saque normal (WITHIN_BALANCE; a recarga não é gasta). A parte além do saldo é um adiantamento do banco: não mexe nos depósitos nem no cofre (ledger com source "overdraft"). · "Sacar até 3.000 po além do saldo" = saldo + 3.000; não faz sentido dever tendo ouro no cofre.
- D-183 (F12) Não há novo saque além do saldo enquanto houver dívida do anterior (OVERDRAFT_OUTSTANDING), mesmo com a recarga pronta. · "Quitados com os próximos lucros" pressupõe quitar antes de repetir.
- D-184 (F12) Quitação (D-21): 100% de cada lucro de negócio e de cada renda dos depósitos que iria ao fundador vai para a dívida até zerá-la (`applyToOverdraft`, chamado antes de `receive`); o resto segue para o fundador. O fundador também pode quitar quando quiser, do saldo no cofre ou das fichas (`repayOverdraft`), sem pagar mais que a dívida. A dívida não tem juros nem prazo. · O PDF não fixa fração nem juros.
- D-170 (F10) Fundo da Guilda só é oferecido quando a complicação tem perda em ouro: se `lossAmount` vier, quando > 0; se não vier, quando os efeitos da gravidade na tabela têm perda em ouro (lossPct, lossPayroll, assalto/grande assalto, e a folha extra da Revolta leve). Assalto leve (só progresso) não. O efeito é `{ lossMultiplier: 0.5 }` (+ `lossAfter` informativo, roundPo); quem aplica multiplica com outras reduções (D-41). · "Reduza à metade a perda em ouro de qualquer complicação."
- D-171 (F10) Item exigido: a interface pergunta ao mestre e passa `itemConfirmed: true` (em `opts` ou em `payOpts`) na compra; sem isso, ITEM_REQUIRED. Só a Bag of Holding é consumida (ao concluir a obra, registrado em `module-installed.itemConsumed`); a Pena de esfinge e a Escama de dragão não são consumidas (o PDF não diz), e o núcleo não controla esses itens (são da ficha). · O PDF só diz "Item:" e "a Bag of Holding é consumida".
- D-172 (F10) Recarga em `cooldowns["module:<id>"]`, janelas da D-120. Mural (rerrolar OU ignorar Assalto leve) e Selo (Calote OU Fiscal) têm um único uso compartilhado. Antes da abertura nenhum módulo com recarga pode ser usado. Corvos e Abóbada não gastam uso (useModule recusa com MODULE_NOT_USABLE; use `canRemoteTest`/`offPlaneFraction`). · "Cada um pode ser usado uma vez a cada 7 descansos".
- D-173 (F10) Mural: "ignorar" vale só para Assalto leve; "rolar novamente um teste de assalto" vale para qualquer teste de assalto (inclusive grande assalto), pedido com `moduleOptions(bank, { context: "assault-roll" })` logo após a rolagem (F11 chama). · Texto do PDF.
- D-174 (F10) Módulos diferentes podem ser usados contra a mesma complicação, cada um gastando o próprio uso; `moduleOptions` lista todas as opções e F09 decide a ordem (ignorar torna as demais desnecessárias). Cobradores sobre Calote leve = ignorado (D-40); sobre grave não é oferecido. · Módulos são independentes (R-MOD-01).
- D-175 (F10) Nível exigido de módulo segue a D-156 (nível 0 em montagem conta como 1). Módulos instalados não são removidos (o PDF não prevê destruição); não há reembolso de obra cancelada (D-123). · Coerência com defesas.
- D-190 (F07) Entrada de cliente em `bank.clients`: `{ id, clientId, name, level, deposit, income, amount (no cofre), item ({name}|null), acceptedAtRest, returnAtRest, flags:{ returnNotified, warningUsed, dockFavorUsedIn } }`. Nome/renda/depósito copiados no aceite; efeitos lidos do catálogo (`entry.effects` só se existir). O mesmo cliente do catálogo não pode estar duas vezes no banco (CLIENT_ALREADY_ACCEPTED). · Cada cliente do PDF é uma pessoa/entidade única.
- D-191 (F07) Aceite: máximo pelo nível CONCLUÍDO (`levels[bank.level].maxClients`; montagem = 0); cliente de nível ≤ nível concluído. "Precisa caber no cofre": o ouro do fundador cede lugar (makeRoom, D-18/D-125); se nem assim couber (gemas/objetos + depósitos), VAULT_FULL. · D-18 dá prioridade aos depósitos de clientes.
- D-192 (F07) Relíquia sob custódia: o item fica na própria entrada (`item.name`), não em `funds.items`; amount 0 (D-16); renda inteira enquanto estiver sob custódia. · Não é bem do fundador.
- D-193 (F07) Renda de clientes: roundPo(renda da tabela × mín(1, no cofre / depósito)) por cliente (D-49); paga no mesmo fim de ciclo dos depósitos (D-20), recarga `cooldowns["client-income"]`, inteira mesmo se o cliente entrou no meio do ciclo; bloqueios = `depositBlockers().income` (banco fechado, dívida, pânico, vaga de tesoureiro — "mesmas regras dos demais depósitos"); ciclo bloqueado conta como pago (D-167). Antes de ir ao fundador, quita o saque além do saldo (D-184).
- D-194 (F07) Saída (`removeClient`): devolve ao dono o que está no cofre e remove o encantamento do arquimago. Com capital do cliente emprestado a negócio em andamento: bloqueado (CLIENT_CAPITAL_LENT), salvo `force`/Baú do aventureiro ("saca tudo sem aviso"): aí o emprestado volta ao dono no fim do negócio (D-166). A dívida com o cliente que saiu continua sendo obrigação do fundador (e segue bloqueando, D-161).
- D-195 (F07) Dote: o mestre informa o descanso do casamento (`returnAtRest`, no aceite ou por `setClientReturnDate`); `clientRestCheck` (a cada descanso) gera UMA vez o evento e a pendência "client-return-due"; devolver = `removeClient`. Sem data: lembrete "data não informada".
- D-196 (F07) Particularidades de uso: favor da doca guardado por negócio em `flags.dockFavorUsedIn`; vantagem da guilda e canções dos bardos em `cooldowns["client-<perk>:<entryId>"]` com janelas da D-120 (só com o banco aberto); aviso do mendigo = `flags.warningUsed` (uma vez para sempre), devolve +3 para `computeSecurity(..., { extraBonus })` (D-152).
- D-197 (F07) Hoard do dragão: perda de X po → dívida de 2X com o dragão (`recordClientLoss`); repor/recuperar devolve o valor ao tesouro do dragão no cofre (pode ficar acima do depósito original; a renda continua limitada ao valor da tabela). · "Cobra cada moeda perdida em dobro"; o dinheiro é dele.
- D-198 (F07) Senhor dos Nove Infernos: perdas não viram dívida em ouro (não bloqueiam renda/capital); o valor sai do cofre e gera pendência "client-favor" (favores a critério do Mestre); a renda fica proporcional ao que restou. Perdas desse cliente em negócios devem passar por `recordClientLoss(..., { fromVault:false })`, não por `lossFraction` de returnDepositCapital.
- D-199 (F07) Reserva real: qualquer perda gera evento e pendência "crown-crime" (consequências a critério do Mestre); Ouro sem nome: lembrete "o dono é perigoso". Assaltos que tiram ouro de clientes devem chamar `recordClientLoss` por cliente para aplicar dragão/infernos/Coroa.
- D-117 (revisão F07) Fundos do templo: enquanto o cliente estiver no banco, TODA Corrida ao balcão grave vira média (efeito permanente, não de uso único). Motivo: leitura natural do texto, sem limite de usos.
