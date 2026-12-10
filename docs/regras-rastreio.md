# Rastreio das regras

Lista de cada regra atômica de `A Casa Bancaria2.pdf` (fonte desde a v1.1; texto em `docs/regras-pdf.txt`) e
das decisões de `docs/DECISOES.md` que viram regra, com o identificador citado nos testes (`[R-ID]` no nome do
teste) e a funcionalidade do checklist (`docs/PLANO.md`) que a implementa. `tests/unit/rastreio.test.mjs` falha
se um R-ID de uma funcionalidade concluída (lista em `tests/unit/rastreio-features.json`) não aparecer em nenhum
`tests/unit/*.test.mjs`.

- **Página** = número impresso no rodapé do PDF NOVO (p. 1 = 2ª página do arquivo, após a capa).
  `D-xx` = regra vinda de uma decisão.
- **F01** / **G01** = o valor/estrutura está na tabela de dados (`scripts/rules/data/`), conferida em
  `tests/unit/data.test.mjs` (G01 = linhas de dados revistas ou criadas na v1.1).
- **G02..G06** = regras novas ou alteradas na v1.1, a implementar nessas etapas (PLANO §9): G02 cofre e fundos ·
  G03 equipe, extraordinários, clientes e módulos · G04 complicações e assaltos · G05 suspeitos e casos ·
  G06 motor e migração. Linhas F02..F16 = regra igual à da v1.0, já implementada.
- Prefixos: REQ requisitos/tempo · NIV níveis · EQP equipe/contratação · FUN funções · VAG vagas abertas ·
  INV investigador · EXT extraordinários · COF cofre · ENC encantamentos · DEF defesas/Segurança · ASS assaltos ·
  DEP depósitos · CLI clientes · NEG negócios · COM complicações · SUS suspeitos/casos/ecos · MOD módulos.
- IDs nunca são renumerados; regras novas recebem o próximo número do prefixo. Regras que deixaram de existir
  saem da tabela e ficam listadas em "Removidas na v1.1", no fim.

| R-ID | Regra (resumo fiel ao PDF) | Página | Funcionalidade |
|---|---|---|---|
| R-REQ-01 | Para fundar, o personagem precisa ter o ouro necessário para a fundação. | 1 | F02 |
| R-REQ-02 | Para fundar, é preciso autorização da autoridade local (senhor, conselho ou guilda) em um povoado com comércio regular. | 1 | F02 |
| R-REQ-03 | Os prazos são medidos em descansos longos do fundador. | 1 | F02 |
| R-REQ-04 | Obras e negócios avançam mesmo que o fundador esteja longe, em aventura. | 1 | F13 |
| R-REQ-05 | Cada personagem pode manter apenas uma casa bancária (vários bancos por mundo, um por fundador — D-14). | 1 | F02 |
| R-REQ-06 | Aliados podem dividir os custos. | 1 | F02 |
| R-REQ-07 | O banco é montado em peças (nível, cofre, defesas, módulos); apenas o nível e um cofre são obrigatórios, as demais peças são compradas quando o fundador quiser. | 1 | F02 |
| R-REQ-08 | Todas as obras correm em paralelo. | D-19 | F02 |
| R-REQ-09 | Renda, d6 de assalto aleatório e recargas de 7 descansos contam a partir da abertura (fim da montagem do nível 1), no mesmo momento. | D-20 | F02 |
| R-REQ-10 | Saldo do fundador = ouro dele guardado no cofre; transferências com a ficha; aliados podem contribuir. | D-15 | F02 |
| R-REQ-11 | Um descanso longo processa, em ordem: obras, ciclos de 7/15 (renda, d6 de assalto, recargas) e testes dos negócios, devolvendo eventos e decisões pendentes. | D-20 | F13 |
| R-NIV-01 | Tabela de níveis — nível 1: Casa de Câmbio, 4.000 po, montagem 5 descansos longos. | 1 | F01 |
| R-NIV-02 | Tabela de níveis — nível 2: Casa Bancária, +6.500 po, montagem 7 descansos longos. | 1 | F01 |
| R-NIV-03 | Tabela de níveis — nível 3: Grande Banco, +13.000 po, montagem 10 descansos longos. | 1 | F01 |
| R-NIV-04 | Cada nível exige o anterior. | 1 | F02 |
| R-NIV-05 | O custo do nível inclui terreno, obras, licenças e a contratação de uma equipe comum. | 1 | F02 |
| R-NIV-06 | Durante uma ampliação, o banco continua operando. | 1 | F02 |
| R-NIV-07 | Casa de Câmbio inclui uma arca de carvalho (reforçado). | 1 | F02 |
| R-NIV-08 | O fundador e seus aliados podem guardar moedas e gemas no cofre. | 1 | F02 |
| R-NIV-09 | Casa Bancária: uma vez a cada 7 descansos longos, o fundador pode emitir carta de crédito de até 1.000 po, descontada do próprio saldo. | 1 | F12 |
| R-NIV-10 | Grande Banco: permite dois negócios diferentes ao mesmo tempo (níveis 1 e 2: um negócio). | 1 | F08 |
| R-NIV-11 | Grande Banco: uma vez a cada 15 descansos longos, o fundador pode sacar até 3.000 po além do saldo. | 1 | F12 |
| R-NIV-12 | O saque além do saldo é quitado com os próximos lucros de negócios e com a renda dos depósitos. | D-21 | F12 |
| R-NIV-13 | Dados das vantagens de nível: carta de crédito 1.000 po / 7 descansos (nível ≥2); saque 3.000 po / 15 descansos (nível 3); máximo de negócios simultâneos 1/1/2; cofre de carvalho incluso por nível: arca (1), armário (2), câmara (3). | 1 | G01 |
| R-NIV-14 | Vantagens de nível são cumulativas: o Grande Banco mantém a carta de crédito. | D-110 | F12 |
| R-NIV-15 | Casa Bancária inclui um armário de carvalho; Grande Banco inclui uma câmara de carvalho. | 1 | G02 |
| R-EQP-01 | Equipe exigida no nível 1: Gerente 1, Escriba 1, Avaliador 0, Tesoureiro 0, Guarda 1, Investigador (opcional) 0. | 1 | G01 |
| R-EQP-02 | Equipe exigida no nível 2: Gerente 1, Escriba 1, Avaliador 1, Tesoureiro 0, Guarda 3, Investigador (opcional) 0. | 1 | G01 |
| R-EQP-03 | Equipe exigida no nível 3: Gerente 1, Escriba 3, Avaliador 1, Tesoureiro 1, Guarda 6, Investigador (opcional) 0. | 1 | G01 |
| R-EQP-04 | Salário do Gerente: Comum 15 po, Experiente 50 po, Mestre 120 po. | 1 | F01 |
| R-EQP-05 | Salário do Escriba: Comum 5 po, Experiente 15 po, Mestre 30 po. | 1 | F01 |
| R-EQP-06 | Salário do Avaliador: Comum 10 po, Experiente 30 po, Mestre 60 po. | 1 | F01 |
| R-EQP-07 | Salário do Tesoureiro: Comum 30 po, Experiente 60 po, Mestre 120 po. | 1 | F01 |
| R-EQP-08 | Salário do Guarda: Comum 5 po, Experiente 10 po, Mestre 25 po. | 1 | F01 |
| R-EQP-09 | Os salários (por funcionário) formam a folha, paga ao iniciar cada negócio. | 1 | F03 |
| R-EQP-10 | Contratar um funcionário Experiente ou Mestre custa dez vezes o salário dele. | 1 | F03 |
| R-EQP-11 | A procura leva 2 descansos longos (Experiente) ou 5 (Mestre). | 1 | F03 |
| R-EQP-12 | Dados de contratação: custo = 10× salário; procura Experiente 2 / Mestre 5 descansos; repor Comum 10× salário e 1 descanso; gerente Mestre só no nível ≥2. | 1 | F01 |
| R-EQP-13 | Recomenda-se gerente Experiente no nível 2 e Mestre no nível 3 (aviso, não proibição). | 1 | F03 |
| R-EQP-14 | Um gerente Mestre só aceita trabalhar em um banco de nível 2 ou superior. | 1 | F03 |
| R-EQP-15 | Quando há vários funcionários na mesma função, vale o benefício da categoria mais baixa entre eles. | 1 | F03 |
| R-EQP-16 | Pode-se contratar funcionários além do exigido. | D-22 | F03 |
| R-EQP-17 | Promoção a Experiente/Mestre: o Comum segue trabalhando até o novo chegar. | D-26 | F03 |
| R-EQP-18 | A equipe contratada por ampliação de nível chega quando a obra termina. | D-30 | F02 |
| R-EQP-19 | O mestre pode criar funcionários, negócios e clientes personalizados, que entram no catálogo. | D-31 | F01 |
| R-EQP-20 | Salário do Investigador: Comum 10 po, Experiente 30 po, Mestre 60 po. | 1 | G01 |
| R-FUN-01 | Dados do Gerente (faz os testes de negócio): Comum bônus +4, Experiente +6, Mestre +8. | 1 | F01 |
| R-FUN-02 | O gerente faz os testes de negócio usando o próprio bônus. | 1 | F08 |
| R-FUN-03 | Dados do Escriba: Comum sem bônus; Experiente perdas com o Fiscal reduzidas em um quarto; Mestre reduzidas à metade. | 1 | F01 |
| R-FUN-04 | A redução do escriba se aplica às perdas das complicações de Fiscal. | 1 | F09 |
| R-FUN-05 | Dados do Avaliador: Comum sem bônus; Experiente perdas com Calote e Fraude reduzidas em um quarto; Mestre à metade. | 1 | F01 |
| R-FUN-06 | A redução do avaliador se aplica às perdas de Calote e de Fraude. | 1 | F09 |
| R-FUN-07 | Dados do Tesoureiro: renda de 5% (Comum), 6% (Experiente), 7% (Mestre). | 2 | F01 |
| R-FUN-08 | A taxa do tesoureiro define a renda dos depósitos. | 2 | F06 |
| R-FUN-09 | Dados do Guarda: Segurança +0 (Comum), +1 (Experiente), +2 (Mestre). | 2 | F01 |
| R-FUN-10 | O bônus de Segurança dos guardas conta para o limite de +10. | 2 | F05 |
| R-FUN-11 | Guardas: o bônus de Segurança é um só por função, não um por guarda — vale o da categoria mais baixa entre os guardas normais. | 2, D-23 | F05 |
| R-FUN-12 | Dados do Investigador (investiga os casos em aberto): Comum bônus +3; Experiente +5 e, ao abrir um caso, o Mestre descarta de imediato um suspeito inocente; Mestre +7, descarta como o Experiente, e uma falha por 5 ou mais conta como falha comum. | 2 | G01 |
| R-VAG-01 | Uma vaga fica aberta quando um funcionário morre, é preso ou vai embora. | 2 | F03 |
| R-VAG-02 | Repor um funcionário Comum leva 1 descanso longo e custa dez vezes o salário. | 2 | F03 |
| R-VAG-03 | Dados da tabela de vagas abertas (Gerente, Escriba, Avaliador, Tesoureiro, Guarda, Folha não paga, Investigador) com consequências estruturadas. | 2 | G01 |
| R-VAG-04 | Vaga de Gerente: nenhum teste de negócio, a menos que o fundador esteja presente. | 2 | F08 |
| R-VAG-05 | Vaga de Escriba: desvantagem nos testes de negócio. | 2 | F08 |
| R-VAG-06 | Vaga de Avaliador: Calote e Fraude são um grau mais graves. | 2 | F09 |
| R-VAG-07 | Vaga de Tesoureiro: os depósitos não rendem nem podem ser usados como capital. | 2 | F06 |
| R-VAG-08 | Vaga de Guarda: Segurança −1 por vaga. | 2 | F05 |
| R-VAG-09 | Folha não paga: nenhum negócio novo, e ocorre uma Revolta da equipe média (nos negócios em andamento — D-34). | 2 | F08 |
| R-INV-01 | O investigador é opcional: não faz parte da equipe exigida (0 em todos os níveis). | 1–2 | G03 |
| R-INV-02 | Dados de contratação do investigador: Comum 100 po e 1 descanso longo; Experiente 300 po e 2; Mestre 600 po e 5. | 2 | G01 |
| R-INV-03 | Contratar um investigador custa e demora o da tabela (Comum 100 po/1, Experiente 300 po/2, Mestre 600 po/5). | 2 | G03 |
| R-INV-04 | Ao fim de cada descanso longo, o investigador faz sozinho um teste de investigação contra a CD do nível (13, 15 ou 17) em cada caso em aberto, sem gastar o descanso do fundador. | 2 | G05 |
| R-INV-05 | O fundador também pode investigar, e os sucessos de ambos contam. | 2 | G05 |
| R-INV-06 | Um investigador que seja suspeito em um caso não pode investigá-lo. | 2 | G05 |
| R-INV-07 | O bônus do investigador se soma aos seus testes de investigação. | 2 | G05 |
| R-INV-08 | Investigador Experiente ou Mestre: ao abrir um caso, o Mestre descarta de imediato um suspeito inocente. | 2 | G05 |
| R-INV-09 | Investigador Mestre: uma falha por 5 ou mais conta como falha comum. | 2 | G05 |
| R-INV-10 | Descartes automáticos de suspeitos (do investigador ou de extraordinários) nunca deixam menos de 2 suspeitos; só os sucessos em testes de investigação reduzem a lista a um. | 2 | G05 |
| R-INV-11 | Vaga de investigador: os casos só avançam pelas investigações do fundador. | 2 | G05 |
| R-EXT-01 | Funcionário extraordinário ocupa uma vaga e substitui o benefício da função. | 2 | F03 |
| R-EXT-02 | Extraordinários são encontrados em aventura ou conjurados a critério do Mestre (contratação manual pelo mestre). | 2 | F03 |
| R-EXT-03 | Extraordinários sempre aplicam sua vantagem; a regra da categoria mais baixa vale só entre os normais. | 3, D-24 | F03 |
| R-EXT-04 | Dados — Diabo contratual (Gerente): contratação um contrato assinado; folha 100 po; bônus +9 e um Calote grave se torna médio; cobra favor em complicação grave; nunca é culpado. | 2 | G01 |
| R-EXT-05 | Diabo contratual: em toda complicação grave, cobra um favor; recusar encerra o contrato e cancela o negócio (capital volta menos perdas, sem lucro; vaga de gerente aberta — D-43). | 2 | F09 |
| R-EXT-06 | Dados — Esfinge aposentada (Gerente): responder a um enigma; folha 150 po; bônus +8; ignora desvantagem; vantagem em um teste uma vez a cada 7 descansos; recusa Mercadoria sem procedência e Companhia de mercenários. | 2 | G01 |
| R-EXT-07 | Esfinge aposentada: ignora desvantagem nos testes de negócio. | 2 | F08 |
| R-EXT-08 | Esfinge aposentada: recusa negócios desonestos — Mercadoria sem procedência e Companhia de mercenários (substitui a D-28). | 2 | G03 |
| R-EXT-09 | Dados — Vampiro banqueiro (Gerente): 2.000 po; folha 120 po; bônus +8; +2% na renda; Calote um grau menos grave; Corrida média vira grave e a grave dura 28 descansos; nunca é culpado. | 2 | G01 |
| R-EXT-10 | Vampiro banqueiro: +2% na renda dos depósitos (soma à base de 5%, até 8%). | 2 | G03 |
| R-EXT-11 | Vampiro banqueiro: os boatos pioram a Corrida ao balcão — a média se torna grave, e a grave (pânico) dura 28 descansos longos. | 2 | G04 |
| R-EXT-12 | Dados — Modron contador (Escriba ou Tesoureiro): 2.000 po; sem folha; como escriba ignora Fraude e reduz o Fiscal à metade; como tesoureiro, renda de 7%; não aceita risco alto. | 2 | G01 |
| R-EXT-13 | Modron contador como escriba: ignora Fraude. | 2 | G04 |
| R-EXT-14 | Modron contador: o banco não aceita negócios de risco alto. | 2 | F08 |
| R-EXT-15 | Modron como tesoureiro: renda de 7% (taxa própria, não 5% + 2%; substitui a D-27). | 2, D-313 | G03 |
| R-EXT-16 | Dados — Diabrete arquivista (Escriba): 800 po; folha 30 po; perdas com o Fiscal à metade; d6 ao iniciar negócio. | 2 | F01 |
| R-EXT-17 | Diabrete arquivista: perdas com o Fiscal reduzidas à metade. | 2 | F09 |
| R-EXT-18 | Diabrete arquivista: ao iniciar um negócio, role um d6; com 1, o primeiro teste tem desvantagem. | 2 | F08 |
| R-EXT-19 | Dados — Fantasma do antigo notário (Escriba): resolver seu assunto pendente; sem folha; ignora Fiscal leve e médio; não pode sair do prédio. | 2 | F01 |
| R-EXT-20 | Fantasma do antigo notário: ignora complicações leves e médias do Fiscal. | 2 | F09 |
| R-EXT-21 | Fantasma do antigo notário: não pode sair do prédio (lembrete). | 2 | F03 |
| R-EXT-22 | Dados — Dragonete avaliador (Avaliador): 1.500 po; folha 80 po; ignora Fraude, Calote à metade; guarda 3% do lucro. | 2 | G01 |
| R-EXT-23 | Dragonete avaliador: ignora Fraude e reduz as perdas de Calote à metade. | 2 | F09 |
| R-EXT-24 | Dragonete avaliador: guarda para si 3% do lucro de cada negócio. | 2 | G01 |
| R-EXT-25 | Dados — Automato das lentes (Avaliador): 1.000 po; folha 90 po; Fraude um grau menos grave; +1 nos testes. | 2 | F01 |
| R-EXT-26 | Automato das lentes: Fraude um grau menos grave. | 2 | F09 |
| R-EXT-27 | Automato das lentes: +1 nos testes de negócio. | 2 | F08 |
| R-EXT-28 | Dados — Bruxa (Avaliador): 500 po; folha 40 po; Calote um grau menos grave; cobra objeto sentimental em toda complicação média ou grave. | 2 | G01 |
| R-EXT-29 | Bruxa: Calote um grau menos grave. | 2 | F09 |
| R-EXT-30 | Bruxa: cobra um objeto de valor sentimental em toda complicação média ou grave (lembrete). | 2 | G04 |
| R-EXT-31 | Dados — Dao contador de gemas (Tesoureiro): 3.000 po; folha 100 po; +3% na renda; retém 5% do lucro. | 3 | G01 |
| R-EXT-32 | Dao contador de gemas: +3% na renda dos depósitos (soma à base de 5%, até 8%). | 3 | G03 |
| R-EXT-33 | Dao contador de gemas: retém 5% do lucro de cada negócio. | 3 | G01 |
| R-EXT-34 | Dados — Naga guardiã (Tesoureiro): 2.500 po; folha 90 po; +1% na renda e Segurança +1; só protege dinheiro limpo. | 3 | F01 |
| R-EXT-35 | Naga guardiã: +1% na renda dos depósitos. | 3 | F06 |
| R-EXT-36 | Naga guardiã: Segurança +1. | 3 | F05 |
| R-EXT-37 | Naga guardiã: só protege dinheiro de origem limpa (lembrete no assalto). | 3 | F11 |
| R-EXT-38 | Dados — Mímico domesticado (Tesoureiro): 1.200 po; folha 20 po em carne; 1/4 do cofre a salvo; d6 ao iniciar negócio. | 3 | F01 |
| R-EXT-39 | Mímico domesticado: um quarto do conteúdo do cofre fica a salvo de ladrões (soma com a Abóbada: 3/4 — D-45). | 3 | F11 |
| R-EXT-40 | Mímico domesticado: ao iniciar um negócio, role um d6; com 1, ocorre uma Corrida ao balcão leve. | 3 | F08 |
| R-EXT-41 | Dados — Esqueletos vigias (Guarda): 100 po cada; sem folha; Segurança +1; uma vez a cada 7 descansos ignora um Assalto leve; Corrida média se descobertos. | 3 | G01 |
| R-EXT-42 | Esqueletos vigias: Segurança +1 (entre guardas extraordinários conta só o maior bônus; substitui a D-25); cada um ocupa uma vaga de guarda. | 3, D-25 | G03 |
| R-EXT-43 | Esqueletos vigias: se descobertos, ocorre uma Corrida ao balcão média. | 3 | F09 |
| R-EXT-44 | Dados — Ogro porteiro (Guarda): 3.000 po; folha 100 po; Segurança +3; conta como um único guarda; refaz uma rolagem de assalto uma vez a cada 7 descansos; exige nível 3 e portão. | 3 | G01 |
| R-EXT-45 | Ogro porteiro: Segurança +3; conta como um único guarda. | 3 | F05 |
| R-EXT-46 | Ogro porteiro: exige o nível 3 e um portão à sua altura. | 3 | F03 |
| R-EXT-47 | Dados — Gárgulas de fachada (Guarda): 1.500 po; sem folha; Segurança +2; assalto falho por 5 ou mais leva 10% em vez de 25%; não perseguem ladrões fora do prédio. | 3 | G01 |
| R-EXT-48 | Gárgulas de fachada: Segurança +2. | 3 | F05 |
| R-EXT-49 | Gárgulas de fachada: não perseguem ladrões fora do prédio (lembrete na fuga do assalto narrado). | 3 | F11 |
| R-EXT-50 | Outras criaturas podem ocupar vagas com funções, preços e bônus combinados com o Mestre (funcionário personalizado). | 2, D-31 | F01 |
| R-EXT-51 | A folha do Mímico ("20 po em carne") conta como 20 po na folha. | D-114 | F03 |
| R-EXT-52 | Contratar um extraordinário custa o valor de contratação da tabela (ou a condição narrativa, cumprida a critério do Mestre) e a folha dele entra na folha paga ao iniciar cada negócio ("sem folha" = 0; Esqueletos: 100 po cada). | 2 | F03 |
| R-EXT-53 | Diabo contratual: um Calote grave se torna médio. | 2 | G04 |
| R-EXT-54 | Esfinge aposentada: uma vez a cada 7 descansos longos, tem vantagem em um teste. | 2 | G03 |
| R-EXT-55 | Vampiro banqueiro: Calote um grau menos grave. | 2 | G04 |
| R-EXT-56 | Modron contador como escriba: reduz as perdas com o Fiscal à metade. | 2 | G04 |
| R-EXT-57 | Esqueletos vigias: uma vez a cada 7 descansos longos, ignoram um Assalto leve. | 3 | G04 |
| R-EXT-58 | Ogro porteiro: uma vez a cada 7 descansos longos, refaz uma rolagem de assalto. | 3 | G04 |
| R-EXT-59 | Gárgulas de fachada: um assalto falho por 5 ou mais leva 10% do cofre, em vez de 25% (não vale no grande assalto — D-301). | 3, D-301 | G04 |
| R-EXT-60 | Dados — Sentinela de olhos múltiplos (Guarda): 2.500 po; sem folha; Segurança +2; vigia um suspeito por vez (não foge, o eco de demissão não o atinge); assusta clientes (d6, com 1 o cliente vai embora). | 3 | G01 |
| R-EXT-61 | Sentinela de olhos múltiplos: vigia um suspeito por vez; o vigiado não pode fugir, e o eco de pedido de demissão não o atinge. | 3 | G05 |
| R-EXT-62 | Sentinela de olhos múltiplos e Sabujo espectral assustam clientes: ao receber um cliente especial, role um d6; com 1, ele vai embora. | 3 | G03 |
| R-EXT-63 | Dados — Anjo contador (Tesoureiro): 3.000 po; folha 90 po; +1% na renda; perdas de Fraude e Sabotagem à metade; recusa Ouro sem nome, Contas de um senhor dos Nove Infernos e Mercadoria sem procedência. | 3 | G01 |
| R-EXT-64 | Anjo contador: +1% na renda dos depósitos. | 3 | G03 |
| R-EXT-65 | Anjo contador: as perdas de Fraude e Sabotagem caem à metade. | 3 | G04 |
| R-EXT-66 | Anjo contador: recusa clientes e negócios de origem duvidosa (Ouro sem nome, Contas de um senhor dos Nove Infernos, Mercadoria sem procedência). | 3 | G03 |
| R-EXT-67 | Dados — Sabujo espectral (Investigador): 600 po; folha 25 po em carne; bônus +5; pista vaga ao abrir um caso; assusta clientes. | 3 | G01 |
| R-EXT-68 | Sabujo espectral: ao abrir um caso, o Mestre dá uma pista vaga sobre o culpado (uma função ou um traço dele); se não houver culpado, a pista é inconclusiva. | 3 | G05 |
| R-EXT-69 | Dados — Doppelgänger infiltrado (Investigador): 1.500 po; folha 60 po; bônus +5; descarta um inocente uma vez por caso; cobra 100 po por caso resolvido. | 3 | G01 |
| R-EXT-70 | Doppelgänger infiltrado: uma vez por caso, descarta um suspeito inocente; cobra 100 po de despesas de disfarce por caso resolvido. | 3 | G05 |
| R-EXT-71 | Dados — Oráculo cego (Investigador): 2.000 po; folha 80 po; bônus +4; uma pergunta verdadeira por caso; visões só uma vez a cada 15 descansos. | 3 | G01 |
| R-EXT-72 | Oráculo cego: uma vez por caso, o fundador pergunta se um suspeito específico é o culpado, e a resposta é verdadeira; só pode ter visões uma vez a cada 15 descansos longos. | 3 | G05 |
| R-EXT-73 | Regras dos extraordinários: não pertencem a nenhuma categoria; seu benefício substitui o da categoria da função, em vez de somar a ele; o preço, a folha e as restrições sempre valem. | 3 | G03 |
| R-EXT-74 | Entre guardas extraordinários, conta apenas o maior bônus de Segurança, e cada um mantém o seu efeito próprio. | 3 | G03 |
| R-EXT-75 | Efeitos de funções diferentes somam, e um aumento de renda em porcentagem soma à renda base de 5%, até o máximo de 8%. | 3 | G03 |
| R-EXT-76 | Dados das regras dos extraordinários: categoria própria, substitui o benefício, preço e folha sempre valem, guardas extraordinários só o maior bônus, funções diferentes somam; renda até 8% (DEPOSIT_RULES). | 3 | G01 |
| R-COF-01 | O cofre combina um material e um tamanho. | 3 | F04 |
| R-COF-02 | Trocar de material exige pagar o preço integral do novo cofre, descontado o crédito do cofre de carvalho incluso no nível, quando houver. | 3 | G02 |
| R-COF-03 | Material Carvalho reforçado: CA 15, Segurança +0, montagem 1 descanso longo. | 3 | F01 |
| R-COF-04 | Material Pedra: CA 17, Segurança +1, montagem 2 descansos longos. | 3 | F01 |
| R-COF-05 | Material Ferro: CA 19, Segurança +2, montagem 3 descansos longos. | 3 | F01 |
| R-COF-06 | Material Mithral: CA 21, Segurança +3, montagem 4 descansos longos. | 3 | F01 |
| R-COF-07 | Material Adamantina: CA 23, Segurança +4, montagem 5 descansos longos. | 3 | F01 |
| R-COF-08 | Tamanhos: Arca até 3.000 po, Armário até 20.000 po, Câmara sem limite. | 4 | G01 |
| R-COF-09 | PV e custo — Carvalho reforçado: Arca 18 PV (inclusa), Armário 27 PV / 200 po, Câmara 45 PV / 600 po. | 4 | F01 |
| R-COF-10 | PV e custo — Pedra: Arca 27 PV / 300 po, Armário 45 PV / 700 po, Câmara 80 PV / 1.500 po. | 4 | F01 |
| R-COF-11 | PV e custo — Ferro: Arca 36 PV / 600 po, Armário 60 PV / 1.400 po, Câmara 110 PV / 3.000 po. | 4 | F01 |
| R-COF-12 | PV e custo — Mithral: Arca 45 PV / 1.500 po, Armário 75 PV / 3.500 po, Câmara 140 PV / 7.000 po. | 4 | F01 |
| R-COF-13 | PV e custo — Adamantina: Arca 60 PV / 3.000 po, Armário 100 PV / 7.000 po, Câmara 180 PV / 14.000 po. | 4 | F01 |
| R-COF-14 | A arca de carvalho reforçado vem inclusa (custo 0) com o nível 1. | 4 | F01 |
| R-COF-15 | A capacidade do cofre limita só os depósitos da cidade e os clientes especiais; o ouro do fundador pode ficar no cofre em qualquer quantidade (e continua exposto a assaltos). | 3 | G02 |
| R-COF-16 | Todos os cofres são imunes a dano Venenoso e Psíquico. | 4 | F01 |
| R-COF-17 | Carvalho reforçado: vulnerável a Ígneo. | 4 | F01 |
| R-COF-18 | Pedra: resistente a Perfurante e Ígneo; vulnerável a Trovejante. | 4 | F01 |
| R-COF-19 | Ferro: resistente a Perfurante, Cortante e Ígneo. | 4 | F01 |
| R-COF-20 | Mithral: resistente a Concussão, Perfurante, Cortante e Energético. | 4 | F01 |
| R-COF-21 | Adamantina: resistente a Concussão, Perfurante, Cortante, Ígneo e Gélido; acertos críticos contra o cofre se tornam acertos normais. | 4 | F01 |
| R-COF-22 | Ficha do cofre: CA, PV, resistências, vulnerabilidades e imunidades efetivas (material + encantamentos), incluindo a regra de críticos da adamantina. | 4 | F04 |
| R-COF-23 | A Segurança do material do cofre soma na Segurança do banco (limite +10). | 4 | F05 |
| R-COF-24 | Montar/trocar o cofre leva os descansos longos do material (coluna Montagem). | 3 | F04 |
| R-COF-25 | Gemas e objetos guardados têm nome e valor em po; como bens do fundador, não contam na capacidade (D-310, substitui o trecho da D-16). | D-16, D-310 | G02 |
| R-COF-27 | Troca para um cofre menor: bloqueada se os depósitos da cidade e os clientes não couberem; o ouro do fundador não bloqueia nem sai do cofre. | D-141, D-310 | G02 |
| R-COF-28 | Dano ao cofre (assalto narrado): imunidade anula, resistência divide por 2 (para baixo), vulnerabilidade dobra; 0 PV = destruído; conserto restaura PV. | 5, D-143, D-146 | F04 |
| R-COF-29 | Cada nível inclui um cofre de carvalho (arca no nível 1, armário no 2, câmara no 3); quem já possui um cofre do mesmo tamanho ou maior não recebe outro e não perde o que tem. | 3 | G02 |
| R-COF-30 | Se o cofre atual é menor que o do nível, o fundador pode, em vez de ampliar, comprar um cofre de outro material do tamanho do nível: o carvalho incluso vale como crédito (abate-se o preço do cofre de carvalho do mesmo tamanho). | 3 | G02 |
| R-COF-31 | Ampliar o tamanho mantendo o material custa só a diferença de preço entre os dois tamanhos, e os encantamentos continuam, dentro do limite do novo tamanho. | 3 | G02 |
| R-COF-32 | O crédito do cofre de carvalho incluso vale também para ampliar mantendo o material; o fundador pode também simplesmente aceitar o carvalho do nível. | D-300 | G02 |
| R-COF-33 | Dados: cofre de carvalho incluso por nível (arca, armário, câmara), capacidade só para depósitos e clientes, ampliar paga a diferença e mantém encantamentos, trocar de material paga o preço integral menos o crédito. | 3–4 | G01 |
| R-ENC-01 | Limite de encantamentos por tamanho: Arca 1, Armário 2, Câmara 3. | 4 | F01 |
| R-ENC-02 | Não se pode aplicar mais encantamentos do que o tamanho do cofre aceita. | 4 | F04 |
| R-ENC-03 | Cada encantamento só pode ser aplicado uma vez. | 4 | F04 |
| R-ENC-04 | Todos os encantamentos se perdem se o MATERIAL do cofre for trocado (ampliar mantendo o material os conserva — R-COF-31). | 4 | G02 |
| R-ENC-05 | O bônus de Segurança dos encantamentos conta para o limite de +10. | 4 | F05 |
| R-ENC-06 | Têmpera Anã: 800 po, 2 descansos, CA +2. | 4 | F01 |
| R-ENC-07 | Veios de Ferro Vivo: 1.000 po, 3 descansos, PV +50%. | 4 | F01 |
| R-ENC-08 | Selo das Cinzas: 700 po, 2 descansos, imunidade a Ígneo, anulando a vulnerabilidade. | 4 | F01 |
| R-ENC-09 | Runa do Silêncio Pétreo: 700 po, 2 descansos, imunidade a Trovejante, anulando a vulnerabilidade. | 4 | F01 |
| R-ENC-10 | Pele que se Fecha: 1.500 po, 3 descansos, o cofre recupera 10 PV no início de cada rodada, enquanto tiver ao menos 1 PV. | 4 | F01 |
| R-ENC-11 | Mordida do Guardião: 1.800 po, 3 descansos, quem falha ao arrombar a fechadura sofre 4d8 de dano Energético. | 4 | F01 |
| R-ENC-12 | Peso da Montanha: 1.200 po, 3 descansos, o cofre não pode ser movido nem teleportado; Segurança +1. | 4 | F01 |
| R-ENC-13 | Olho Vigilante: 2.000 po, 4 descansos, o fundador vê o invasor; Segurança +1. | 4 | F01 |
| R-ENC-14 | Têmpera Anã aplicada: CA do cofre +2. | 4 | F04 |
| R-ENC-15 | Veios de Ferro Vivo aplicado: PV do cofre +50%. | 4 | F04 |
| R-ENC-16 | Selo das Cinzas / Runa do Silêncio Pétreo aplicados: imunidade ao tipo e remoção da vulnerabilidade correspondente. | 4 | F04 |
| R-ENC-17 | Pele que se Fecha e Mordida do Guardião aparecem na ficha do cofre para a cena. | 4 | F04 |
| R-ENC-18 | Peso da Montanha e Olho Vigilante somam +1 de Segurança cada. | 4 | F05 |
| R-ENC-19 | Aplicar encantamento é uma obra com custo e descansos da tabela. | 4 | F04 |
| R-ENC-20 | O encantamento grátis do arquimago é aplicado na hora, sem custo, não conta no limite do cofre e não repete outro encantamento. | 6, D-145 | G02 |
| R-ENC-21 | Trocar o material do cofre cancela (sem reembolso) os encantamentos em obra; não se inicia encantamento durante a montagem de um cofre novo (rever a D-142 para a ampliação que mantém o material). | D-142 | G02 |
| R-DEF-01 | Cada defesa é instalada separadamente e soma seu valor à Segurança do banco. | 4 | F05 |
| R-DEF-02 | A Segurança do banco tem máximo de +10 (vale para tudo, inclusive o +3 do Mendigo). | 4, D-47 | F05 |
| R-DEF-03 | Apenas uma fechadura pode ser usada por vez. | 4 | F05 |
| R-DEF-04 | As CDs das defesas valem quando os personagens jogam a cena do assalto. | 4 | F11 |
| R-DEF-05 | Fechadura de ferro: nível 1, 100 po, 1 descanso, Segurança +1, CD 15 para arrombar. | 4 | F01 |
| R-DEF-06 | Fechadura anã: nível 2, 600 po, 2 descansos, Segurança +2, CD 20 para arrombar. | 4 | F01 |
| R-DEF-07 | Selo da Tranca Arcana: nível 2, 1.000 po, 2 descansos, Segurança +3, CD 25 para arrombar. | 4 | G01 |
| R-DEF-08 | Sinos e fios: nível 1, 150 po, 1 descanso, Segurança +1, CD 13 de Percepção para notar. | 4 | F01 |
| R-DEF-09 | Gansos de vigia: nível 1, 200 po, 1 descanso, Segurança +1, Percepção Passiva 15. | 4 | F01 |
| R-DEF-10 | Círculo de Alarme: nível 2, 800 po, 2 descansos, Segurança +1, avisa o gerente e o fundador. | 4 | G01 |
| R-DEF-11 | Glifo de Proteção: nível 2, 1.200 po, 3 descansos, Segurança +2, 5d8 de dano, salvaguarda de Destreza CD 15. | 4 | G01 |
| R-DEF-12 | Piso do Silêncio Quebrado: nível 2, 1.500 po, 3 descansos, Segurança +1, anula silêncio e invisibilidade no corredor do cofre. | 4 | F01 |
| R-DEF-13 | Selo de Ancoragem: nível 3, 3.000 po, 4 descansos, Segurança +2, impede teleporte para dentro do cofre e a partir do interior dele. | 4 | F01 |
| R-DEF-14 | Mastins de guarda: nível 1, 300 po, 1 descanso, Segurança +1, 2 mastins. | 5 | F01 |
| R-DEF-15 | Guarda veterano: nível 2, 900 po, 2 descansos, Segurança +2, 2 veteranos. | 5 | F01 |
| R-DEF-16 | Armadura animada: nível 3, 2.500 po, 3 descansos, Segurança +2, 2 armaduras animadas. | 5 | F01 |
| R-DEF-17 | Só se instala uma defesa se o banco tiver o nível exigido. | 4 | F05 |
| R-DEF-18 | Instalar uma defesa é uma obra com custo e descansos longos (coluna Montagem). | 5 | F05 |
| R-DEF-19 | Guardiões da tabela de defesas não ocupam vagas da equipe e têm o sustento incluído no custo. | 5 | F05 |
| R-DEF-20 | Dados: categorias Fechadura (uma por vez), Alarme, Proteção arcana, Guardião; limite de Segurança +10; guardiões marcados "não ocupa vaga". | 4–5 | F01 |
| R-DEF-21 | Segurança do banco = soma do material do cofre, defesas instaladas, encantamentos, guardas e funcionários extraordinários, até +10; sem nada disso, +0; é usada nos assaltos resolvidos por rolagem. | 4 | G03 |
| R-DEF-22 | Os guardiões da tabela de defesas somam com os guardas da equipe. | 4 | G03 |
| R-ASS-01 | Um assalto é resolvido com 1d20 + Segurança contra a CD do nível do banco. | 5 | F11 |
| R-ASS-02 | CD de assalto por nível: 13, 15 ou 17. | 5 | F01 |
| R-ASS-03 | Em um sucesso, os ladrões fogem de mãos vazias. | 5 | F11 |
| R-ASS-04 | Em uma falha, os ladrões levam 10% do conteúdo do cofre. | 5 | F11 |
| R-ASS-05 | Em uma falha por 5 ou mais, levam 25% do conteúdo do cofre. | 5 | F11 |
| R-ASS-06 | Dados de perdas: falha 10%, falha por 5+ 25%; grande assalto com a CD +2 e 25% em qualquer falha. | 5, 7 | G01 |
| R-ASS-07 | Além das complicações, role um d6 a cada 7 descansos longos; com 1, o banco sofre um assalto. | 5 | F11 |
| R-ASS-08 | No nível 3, o assalto aleatório ocorre com resultado 1 ou 2 no d6. | 5 | F11 |
| R-ASS-09 | Dados das faces do d6 de assalto aleatório: níveis 1–2 [1], nível 3 [1, 2]. | 5 | F01 |
| R-ASS-10 | Grande assalto: o mesmo teste, com a CD aumentada em 2, e qualquer falha leva 25% do cofre (substitui a D-37; as Gárgulas não valem nele — D-301). | 7, D-301 | G04 |
| R-ASS-11 | Em um assalto, o ouro do fundador e o dos depositantes são perdidos na mesma proporção. | 5 | F11 |
| R-ASS-12 | O capital que está em um negócio não fica exposto a assaltos. | 5 | F11 |
| R-ASS-13 | O Mestre pode transformar qualquer assalto em uma cena; nesse caso não se rola a Segurança. | 5 | F11 |
| R-ASS-14 | Dados do assalto narrado: ordem Aproximação (alarmes), Interior (guardiões e proteções arcanas), Porta do cofre (fechadura; cada tentativa consome 1 minuto), Cofre (CA, PV, resistências; barulho alerta), Fuga (ouro pode ser perseguido e recuperado). | 5 | F01 |
| R-ASS-15 | Assalto narrado: a ficha da cena lista cada defesa instalada como obstáculo, na ordem das etapas, com CDs e a ficha do cofre. | 5, D-48 | F11 |
| R-ASS-16 | Assalto narrado: a quantia levada depende do que os invasores conseguirem carregar (valor digitado pelo mestre). | 5, D-48 | F11 |
| R-ASS-17 | O ouro roubado pode ser perseguido e recuperado, no mesmo dia ou em aventura posterior (botão de recuperação). | 5, D-48 | F11 |
| R-ASS-18 | O Mestre pode criar um assalto narrado como parte da aventura, fora do d6 aleatório e das complicações. | 5 | F11 |
| R-DEP-01 | Depósitos da cidade acontecem automaticamente, sem teste, custo ou ação do fundador. | 5 | F06 |
| R-DEP-02 | O dinheiro dos depósitos fica no cofre, junto com o do fundador, mas pertence aos moradores. | 5 | F06 |
| R-DEP-03 | Tabela de depósitos: nível 1 2.000 po (renda 100 po), nível 2 10.000 po (500 po), nível 3 40.000 po (2.000 po), renda a cada 7 descansos. | 5 | F01 |
| R-DEP-04 | Assim que a montagem do nível 1 termina, o valor da tabela é depositado no cofre. | 5 | F06 |
| R-DEP-05 | Ao concluir uma ampliação, o total sobe para o valor do novo nível (os valores não se somam). | 5 | F06 |
| R-DEP-06 | Os depósitos não podem exceder a capacidade do cofre; o excedente só é aceito quando houver um cofre maior. | 5 | F06 |
| R-DEP-07 | A cada 7 descansos longos desde a abertura, o fundador recebe 5% dos depósitos guardados no cofre, ou mais com um tesoureiro melhor. | 5 | F06 |
| R-DEP-08 | A renda pertence ao fundador e pode ser gasta livremente. | 5 | F06 |
| R-DEP-09 | Dados numéricos: renda base 5% (até 8% com aumentos), ciclo de 7 descansos, capital de depósitos até a metade, pânico de 14 descansos sem renda. | 5, 7 | G01 |
| R-DEP-10 | Capital dos depósitos: ao iniciar um negócio, o fundador pode usar até metade dos depósitos como capital, somando todos os negócios em andamento. | 5 | F06 |
| R-DEP-11 | O valor usado como capital deixa o cofre até o fim do negócio, sem render nem ficar exposto a assaltos. | 5 | F06 |
| R-DEP-12 | A folha é paga pelo fundador; o dinheiro dos depositantes não pode ser gasto com mais nada. | 5 | F06 |
| R-DEP-13 | Ouro dos depositantes roubado ou perdido em um negócio deve ser reposto pelo fundador ou recuperado (vira dívida). | 5 | F06 |
| R-DEP-14 | Enquanto a dívida existir, o banco não recebe a renda dos depósitos nem pode usá-los como capital. | 5 | F06 |
| R-DEP-15 | Quitada a dívida, tudo volta ao normal no próximo pagamento. | 5 | F06 |
| R-DEP-16 | Capital misto (fundador + depositantes): perdas divididas na proporção. | D-46 | F09 |
| R-DEP-17 | Tesoureiro extraordinário sem taxa própria (Dao, Naga, Mímico, Anjo) usa a renda base de 5%, somando o bônus da criatura, até 8% (o Modron tem renda própria de 7%). | 3, D-111 | G03 |
| R-DEP-18 | Valores calculados por porcentagem são arredondados ao po inteiro mais próximo (0,5 para cima). | D-17 | F06 |
| R-DEP-19 | A renda não é somada aos depósitos e não rende juros; o ouro do fundador guardado no cofre também não rende. | 5 | G02 |
| R-CLI-01 | O Mestre apresenta clientes especiais; o fundador decide se aceita. | 5 | F07 |
| R-CLI-02 | Dados: máximo de clientes especiais 1 (nível 1), 2 (nível 2), 3 (nível 3). | 5 | F01 |
| R-CLI-03 | O banco não pode ter mais clientes especiais que o máximo do nível, mais 1 com o módulo Sala de Audiências. | 5 | G03 |
| R-CLI-04 | Um banco pode receber clientes de níveis inferiores. | 5 | F07 |
| R-CLI-05 | O valor do cliente se soma aos depósitos da cidade e precisa caber no cofre. | 5 | F07 |
| R-CLI-06 | A renda do cliente é paga a cada 7 descansos longos: valor da tabela, proporcional à parte no cofre (D-193), mais os pontos acima de 5% (R-CLI-39; substitui a D-49). | 5, D-193 | G03 |
| R-CLI-07 | Salvo indicação contrária, valem as regras dos demais depósitos: até metade como capital e obrigação de repor perdas. | 5 | F07 |
| R-CLI-08 | Fundos do templo (nível 1): depósito 500 po, renda 15 po; uma Corrida ao balcão grave se torna média. | 5 | F01 |
| R-CLI-09 | Baú do aventureiro (nível 1): depósito 800 po, renda 50 po; o dono pode sacar tudo sem aviso. | 5 | F01 |
| R-CLI-10 | Dote de uma noiva (nível 1): depósito 600 po, renda 40 po; não pode ser usado como capital e precisa ser devolvido na data do casamento. | 5 | F01 |
| R-CLI-11 | Caixa dos pescadores (nível 1): depósito 400 po, renda 20 po; a cada negócio, um favor da doca concede +2 em um teste. | 5 | F01 |
| R-CLI-12 | Moedas do mendigo (nível 1): depósito 300 po, renda 10 po; uma vez, ele avisa de um assalto, e a Segurança recebe +3. | 5 | F01 |
| R-CLI-13 | Tesouro da guilda (nível 2): depósito 5.000 po, renda 200 po; uma vez a cada 15 descansos, vantagem em um teste. | 6 | F01 |
| R-CLI-14 | Herança a prazo (nível 2): depósito 5.000 po, renda 250 po; pode ser usada inteira como capital. | 6 | F01 |
| R-CLI-15 | Relíquia sob custódia (nível 2): depósito um item (0 po — D-16), renda 150 po; assaltos aleatórios ocorrem também em um resultado a mais no d6. | 6 | F01 |
| R-CLI-16 | Ouro sem nome (nível 2): depósito 5.000 po, renda 500 po; complicações com o Fiscal um grau mais graves; o dono é perigoso. | 6 | F01 |
| R-CLI-17 | Companhia de bardos (nível 2): depósito 2.000 po, renda 100 po; as canções anulam uma Corrida ao balcão a cada 15 descansos. | 6 | F01 |
| R-CLI-18 | Reserva real (nível 3): depósito 40.000 po, renda 2.400 po; perdê-la é crime contra a Coroa. | 6 | F01 |
| R-CLI-19 | Hoard de um dragão (nível 3): depósito 30.000 po, renda 2.100 po; não pode ser capital, e o dragão cobra cada moeda perdida em dobro. | 6 | F01 |
| R-CLI-20 | Cofre de um arquimago (nível 3): depósito 15.000 po, renda 750 po; encantamento de cofre gratuito, que não conta no limite do cofre, enquanto for cliente. | 6 | G01 |
| R-CLI-21 | Tesouro de um reino exilado (nível 3): depósito 25.000 po, renda 1.750 po; assaltos têm a CD aumentada em 2. | 6 | F01 |
| R-CLI-22 | Contas de um senhor dos Nove Infernos (nível 3): depósito 20.000 po, renda 2.000 po; qualquer perda é cobrada em favores. | 6 | F01 |
| R-CLI-23 | Fundos do templo: uma Corrida ao balcão grave se torna média. | 5 | F09 |
| R-CLI-24 | Baú do aventureiro: o dono pode sacar tudo sem aviso (botão). | 5, D-50 | F07 |
| R-CLI-25 | Dote de uma noiva: não pode ser usado como capital; lembrete de devolução na data do casamento. | 5, D-50 | F07 |
| R-CLI-26 | Caixa dos pescadores: +2 em um teste, uma vez por negócio. | 5 | F08 |
| R-CLI-27 | Moedas do mendigo: uma única vez, aviso de assalto dá Segurança +3 (respeitando o limite +10). | 5, D-47 | F11 |
| R-CLI-28 | Tesouro da guilda: vantagem em um teste uma vez a cada 15 descansos longos. | 6 | F08 |
| R-CLI-29 | Herança a prazo: pode ser usada inteira como capital. | 6 | F07 |
| R-CLI-30 | Relíquia sob custódia: o d6 de assalto aleatório ganha uma face a mais. | 6 | F11 |
| R-CLI-31 | Ouro sem nome: complicações com o Fiscal um grau mais graves; lembrete de que o dono é perigoso. | 6 | F09 |
| R-CLI-32 | Companhia de bardos: anula uma Corrida ao balcão a cada 15 descansos longos. | 6 | F09 |
| R-CLI-33 | Reserva real: lembrete de que perdê-la é crime contra a Coroa. | 6, D-50 | F07 |
| R-CLI-34 | Hoard de um dragão: não pode ser capital; cada moeda perdida é cobrada em dobro. | 6, D-50 | F07 |
| R-CLI-35 | Cofre de um arquimago: encantamento grátis escolhido pelo fundador, que some quando o cliente sai. | 6, D-51 | F07 |
| R-CLI-36 | Tesouro de um reino exilado: CD dos assaltos +2. | 6 | F11 |
| R-CLI-37 | Senhor dos Nove Infernos: perdas cobradas em favores, a critério do Mestre (lembrete). | 6, D-50 | F07 |
| R-CLI-38 | Clientes personalizados do mestre entram no catálogo. | D-31 | F01 |
| R-CLI-39 | Os pontos percentuais que o tesoureiro e os extraordinários somam acima de 5% valem também para os clientes: cada ponto aumenta a renda do cliente em 1% do depósito dele, até +3 pontos. | 5 | G03 |
| R-CLI-40 | Dados: renda extra dos clientes (acima de 5%, 1% do depósito por ponto, até +3 pontos) e limite +1 com a Sala de Audiências. | 5, 8 | G01 |
| R-NEG-01 | O fundador escolhe um negócio, paga o capital e a folha, e acumula pontos de progresso até concluí-lo. | 6 | F08 |
| R-NEG-02 | Disponibilidade: o Mestre decide quais contratos estão em oferta (catálogo mostra tudo do nível; o mestre marca as ofertas — D-44). | 6, D-44 | F08 |
| R-NEG-03 | Negócios de risco alto e de nível 3 podem exigir aprovação do Mestre para serem iniciados. | 6 | F08 |
| R-NEG-04 | Penhores: nível 1, risco Baixo, capital 300 po, CD 10, progresso 2, lucro 200 po, Inteligência (Investigação). | 6 | F01 |
| R-NEG-05 | Guarda de colheitas: nível 1, Baixo, 400 po, CD 11, progresso 2, lucro 230 po, Sabedoria (Sobrevivência). | 6 | F01 |
| R-NEG-06 | Empréstimo a artesãos: nível 1, Médio, 500 po, CD 12, progresso 2, lucro 410 po, Sabedoria (Intuição). | 6 | G01 |
| R-NEG-07 | Reforma de uma taverna: nível 1, Médio, 700 po, CD 13, progresso 3, lucro 710 po, Carisma (Persuasão). | 6 | G01 |
| R-NEG-08 | Aposta em um garimpeiro: nível 1, Alto, 800 po, CD 15, progresso 3, lucro 2.400 po, Sabedoria (Sobrevivência). | 6 | G01 |
| R-NEG-09 | Mercadoria sem procedência: nível 1, Alto, 1.000 po, CD 16, progresso 3, lucro 2.950 po, Carisma (Enganação). | 6 | G01 |
| R-NEG-10 | Câmbio de moedas: nível 2, Baixo, 1.000 po, CD 12, progresso 2, lucro 600 po, Inteligência (Investigação). | 6 | F01 |
| R-NEG-11 | Crédito a guildas: nível 2, Baixo, 1.500 po, CD 13, progresso 3, lucro 1.000 po, Carisma (Persuasão). | 6 | F01 |
| R-NEG-12 | Financiamento de caravana: nível 2, Médio, 2.000 po, CD 15, progresso 3, lucro 2.100 po, Sabedoria (Intuição). | 6 | G01 |
| R-NEG-13 | Concessão de uma mina: nível 2, Médio, 2.500 po, CD 16, progresso 3, lucro 2.600 po, Inteligência (Investigação). | 6 | G01 |
| R-NEG-14 | Expedição a ruínas: nível 2, Alto, 3.000 po, CD 17, progresso 4, lucro 9.800 po, Inteligência (História). | 6 | G01 |
| R-NEG-15 | Resgate de um nobre cativo: nível 2, Alto, 4.000 po, CD 18, progresso 4, lucro 12.200 po, Carisma (Persuasão). | 6 | G01 |
| R-NEG-16 | Hipotecas de terras: nível 3, Baixo, 4.000 po, CD 14, progresso 3, lucro 2.600 po, Inteligência (Investigação). | 6 | F01 |
| R-NEG-17 | Títulos da cidade: nível 3, Baixo, 5.000 po, CD 15, progresso 3, lucro 2.800 po, Inteligência (História). | 6 | F01 |
| R-NEG-18 | Frota mercante: nível 3, Médio, 6.000 po, CD 17, progresso 4, lucro 7.000 po, Inteligência (Investigação). | 6 | G01 |
| R-NEG-19 | Fundação de uma colônia: nível 3, Médio, 8.000 po, CD 18, progresso 4, lucro 8.600 po, Sabedoria (Sobrevivência). | 6 | G01 |
| R-NEG-20 | Companhia de mercenários: nível 3, Alto, 10.000 po, CD 20, progresso 5, lucro 32.900 po, Carisma (Intimidação). | 6 | G01 |
| R-NEG-21 | Empréstimo à Coroa: nível 3, Alto, 15.000 po, CD 21, progresso 6, lucro 46.700 po, Carisma (Persuasão). | 6 | G01 |
| R-NEG-22 | Ao fim de cada descanso longo, faça um teste para cada negócio em andamento. | 6 | F08 |
| R-NEG-23 | O gerente usa o próprio bônus; um fundador presente pode testar em seu lugar, com a perícia do negócio na ficha. | 6, D-32 | F08 |
| R-NEG-24 | Igualar ou superar a CD concede 1 ponto de progresso. | 6 | F08 |
| R-NEG-25 | Superar a CD por 5 ou mais concede 2 pontos de progresso. | 6 | F08 |
| R-NEG-26 | Ao completar o progresso, o capital retorna ao cofre com o lucro. | 6 | F08 |
| R-NEG-27 | Negócios de níveis inferiores podem ser feitos em banco de nível maior; negócios de nível acima do banco, não. | D-42 | F08 |
| R-NEG-28 | Nível 3 com dois negócios: a folha é paga ao iniciar cada um. | D-33 | F08 |
| R-NEG-29 | Perdas são descontadas na conclusão, com opção de pagar na hora. | D-35 | F09 |
| R-NEG-30 | Negócios personalizados do mestre entram no catálogo. | D-31 | F01 |
| R-NEG-31 | Dados de perícias: Inteligência (Investigação) inv, Inteligência (História) his, Sabedoria (Sobrevivência) sur, Sabedoria (Intuição) ins, Carisma (Persuasão) per, Carisma (Enganação) dec, Carisma (Intimidação) itm. | 6 | F01 |
| R-COM-02 | Gravidade máxima por risco: Baixo Leve, Médio Média, Alto Grave. | 7 | F01 |
| R-COM-03 | Uma complicação ocorre sempre que um teste de negócio falha; um teste bem-sucedido não gera complicação. | 7 | G04 |
| R-COM-04 | Ocorrendo, role um d8 para o tipo de complicação. | 7 | G04 |
| R-COM-05 | Dados da gravidade pela falha: leve se falhou por 1 ou 2; média se falhou por 3 ou 4; grave se falhou por 5 ou mais. | 7 | G01 |
| R-COM-06 | A gravidade pela falha respeita a gravidade máxima do risco. | 7 | G04 |
| R-COM-08 | As perdas em porcentagem se referem ao capital do negócio e são pagas pelo fundador ou descontadas na conclusão. | 7 | F09 |
| R-COM-09 | A soma das perdas de um negócio nunca ultrapassa o capital investido nele. | 7 | F09 |
| R-COM-10 | Tabela d8, 1 Calote — Leve: atraso, perde-se 3%; Média: renegocia, 10%; Grave: o devedor some, 50% e o negócio não gera lucro. | 7 | G01 |
| R-COM-11 | Tabela d8, 2 Assalto — Leve: um batedor ronda o banco, perde-se 1 ponto de progresso; Média: resolva um assalto; Grave: um bando organizado ataca, resolva um grande assalto (CD +2, qualquer falha 25%), e dois funcionários passam a ser suspeitos (um deles guarda ou escriba). | 7 | G01 |
| R-COM-12 | Tabela d8, 3 Fiscal — Leve: taxas de 3%; Média: multa de 8%; Grave: multa de 20% e o negócio perde todo o progresso. | 7 | G01 |
| R-COM-13 | Tabela d8, 4 Corrida ao balcão — Leve: boatos custam 3%; Média: perde-se 6% e o próximo teste tem desvantagem; Grave: pânico, 15% e os depósitos não rendem pelos próximos 14 descansos. | 7 | G01 |
| R-COM-14 | Tabela d8, 5 Revolta da equipe — Leve: pague uma folha extra ou perca 1 ponto de progresso; Média: operação tartaruga, 5% e sem teste no próximo descanso; Grave: greve, 10% e sem teste nos próximos 3 descansos. | 7 | G01 |
| R-COM-15 | Tabela d8, 6 Fraude — Leve: moedas falsas, perde-se o valor de uma folha; Média: um funcionário desvia fundos, 10% e dois funcionários passam a ser suspeitos; Grave: golpe elaborado, 25% e dois funcionários, incluindo o gerente, passam a ser suspeitos. | 7 | G01 |
| R-COM-16 | Calote leve: perde-se 3%; Calote médio: perde-se 10%. | 7 | F09 |
| R-COM-17 | Calote grave: perde-se 50%, e o negócio não gera lucro (continua até o fim — D-36). | 7, D-36 | F09 |
| R-COM-18 | Assalto leve: o negócio perde 1 ponto de progresso. | 7 | F09 |
| R-COM-19 | Assalto médio: resolva um assalto. | 7 | F11 |
| R-COM-20 | Assalto grave: resolva um grande assalto (CD +2, qualquer falha leva 25% do cofre), e dois funcionários passam a ser suspeitos (um deles guarda ou escriba). | 7, D-301 | G04 |
| R-COM-21 | Fiscal leve: 3%; Fiscal médio: 8%. | 7 | F09 |
| R-COM-22 | Fiscal grave: 20%, e o negócio perde todo o progresso. | 7 | F09 |
| R-COM-23 | Corrida ao balcão leve: 3%. | 7 | F09 |
| R-COM-24 | Corrida ao balcão média: 6%, e o próximo teste (só do negócio afetado — D-38) tem desvantagem. | 7, D-38 | F09 |
| R-COM-25 | Corrida ao balcão grave: 15%, e os depósitos não rendem pelos próximos 14 descansos longos. | 7 | F09 |
| R-COM-26 | Revolta leve: pague uma folha extra ou perca 1 ponto de progresso (decisão do mestre). | 7 | F09 |
| R-COM-27 | Revolta média: 5%, e não há teste no próximo descanso longo (todos os negócios — D-38). | 7, D-38 | F09 |
| R-COM-28 | Revolta grave: 10%, e não há teste nos próximos 3 descansos longos (todos os negócios — D-38). | 7, D-38 | F09 |
| R-COM-29 | Fraude leve: perde-se o valor de uma folha. | 7 | F09 |
| R-COM-30 | Fraude média: perde-se 10% (e dois funcionários passam a ser suspeitos — R-SUS-01). | 7 | F09 |
| R-COM-31 | Fraude grave: perde-se 25%, e dois funcionários, incluindo o gerente, passam a ser suspeitos (abre um caso — substitui a D-29). | 7, D-29 | G05 |
| R-COM-32 | "Um grau mais grave" pode ultrapassar a gravidade máxima do risco. | D-39 | F09 |
| R-COM-33 | "Um grau menos grave" aplicado a uma complicação leve a anula. | D-40 | F09 |
| R-COM-34 | Reduções de perda se multiplicam (metade de metade = um quarto). | D-41 | F09 |
| R-COM-36 | Tabela d8, 7 Sabotagem — Leve: uma fechadura emperra, perde-se o valor de uma folha; Média: incêndio no arquivo, 5% e dois suspeitos; Grave: fogo no cofre, 12%, três suspeitos, e uma defesa escolhida pelo Mestre fica inutilizada até ser reparada (1 descanso longo e metade do custo); sem defesas, cada negócio em andamento perde 1 ponto de progresso. | 7 | G01 |
| R-COM-37 | Tabela d8, 8 Vazamento — Leve: um rival fareja, perde-se 1 ponto de progresso; Média: um concorrente se antecipa, 6% e dois suspeitos; Grave: um rival sabota o contrato, 15% e 1 ponto de progresso, e três suspeitos. | 7 | G01 |
| R-COM-38 | Sabotagem leve: perde-se o valor de uma folha. | 7 | G04 |
| R-COM-39 | Sabotagem média: perde-se 5% (e dois funcionários passam a ser suspeitos — R-SUS-01). | 7 | G04 |
| R-COM-40 | Sabotagem grave: perde-se 12%, e uma defesa escolhida pelo Mestre fica inutilizada (não soma Segurança) até ser reparada com 1 descanso longo e metade do custo; sem defesas, cada negócio em andamento perde 1 ponto de progresso (e três suspeitos — R-SUS-01). | 7 | G04 |
| R-COM-41 | Vazamento leve: perde-se 1 ponto de progresso. | 7 | G04 |
| R-COM-42 | Vazamento médio: perde-se 6% (e dois funcionários passam a ser suspeitos — R-SUS-01). | 7 | G04 |
| R-COM-43 | Vazamento grave: perde-se 15% e 1 ponto de progresso (e três funcionários passam a ser suspeitos — R-SUS-01). | 7 | G04 |
| R-COM-44 | Dados das regras: só um teste que falha gera complicação; o tipo é rolado em 1d8 (8 linhas); suspeitos por gravidade (2 nas médias, 3 nas graves, salvo a linha; nível 1 sempre 2). | 7 | G01 |
| R-SUS-01 | Quando a complicação indica suspeitos, o Mestre escolhe os funcionários, sempre mais de um: 2 nas complicações médias, na Fraude grave e no Assalto grave, e 3 nas demais complicações graves. | 7 | G05 |
| R-SUS-02 | Em um banco de nível 1, são sempre 2 suspeitos. | 7 | G05 |
| R-SUS-03 | Se a equipe for menor que o número indicado, todos são suspeitos. | 7 | G05 |
| R-SUS-04 | A partir daí existe um caso em aberto, e os suspeitos continuam trabalhando normalmente. | 7 | G05 |
| R-SUS-05 | O Mestre rola em segredo um d6: com 1 ou 2 não há culpado (acidente ou engano); com 3 a 6, ele escolhe um dos suspeitos como culpado. | 7 | G05 |
| R-SUS-06 | O diabo contratual e o vampiro banqueiro nunca são culpados. | 7 | G05 |
| R-SUS-07 | Ecos: a cada 3 descansos longos com o caso em aberto, o Mestre rola um d6; havendo culpado, ocorre um eco com 1 a 4; não havendo, só com 1 ou 2. | 7 | G05 |
| R-SUS-08 | Dados da tabela de ecos (d6): 1 pequeno desvio (uma folha); 2 clima ruim (próximo teste de negócio com desvantagem); 3 boatos (3% do capital do negócio mais caro); 4 um suspeito pede demissão (vaga aberta); 5 uma pista (próximo teste de investigação com vantagem); 6 nada acontece. | 7 | G01 |
| R-SUS-09 | Em um eco, role um d6 na tabela de ecos e aplique o resultado. | 7 | G05 |
| R-SUS-10 | Investigar: o fundador pode dedicar 1 descanso longo à investigação, com Inteligência (Investigação) ou Sabedoria (Intuição) contra a CD do nível (13, 15 ou 17). | 7 | G05 |
| R-SUS-11 | Cada sucesso na investigação faz o Mestre revelar um suspeito inocente. | 7 | G05 |
| R-SUS-12 | Quando resta só um suspeito, o sucesso revela a verdade: ele é o culpado, ou é inocente e nunca houve culpado. | 7 | G05 |
| R-SUS-13 | Uma falha por 5 ou mais faz o culpado fugir, deixando a vaga aberta (gancho para recuperá-lo em aventura); se não havia culpado, o suspeito se ofende e exige uma folha extra para ficar. | 7 | G05 |
| R-SUS-14 | Acusar: o fundador pode acusar um suspeito sem investigar; o acusado deixa o banco, a vaga fica aberta e ocorre uma Revolta da equipe leve. Culpado: o caso termina. Inocente: o caso continua. Sem culpado: termina sem recuperação. | 7 | G05 |
| R-SUS-15 | Desfecho: preso o culpado, o fundador recupera metade da perda causada pela complicação que originou o caso; se nunca houve culpado, não há recuperação, mas os ecos cessam. | 7–8 | G05 |
| R-SUS-16 | Dados das regras dos casos: d6 secreto do culpado (1–2 sem culpado, 3–6 com), nunca culpados (Diabo, Vampiro), ecos a cada 3 descansos (faces 1–4 / 1–2), investigação com Investigação ou Intuição contra a CD do nível (13/15/17), falha por 5+, acusar (Revolta leve), recuperação de metade, descartes automáticos nunca abaixo de 2. | 2, 7–8 | G01 |
| R-SUS-17 | O fundador pode investigar e também testar negócios no mesmo descanso longo. | D-302 | G05 |
| R-SUS-18 | Dados dos suspeitos por linha: Assalto grave 2 (um guarda ou escriba), Fraude média 2, Fraude grave 2 (incluindo o gerente), Sabotagem média 2 e grave 3, Vazamento médio 2 e grave 3. | 7 | G01 |
| R-MOD-01 | Módulos são independentes, exigem apenas o nível indicado e são instalados uma única vez. | 8 | F10 |
| R-MOD-02 | Salvo indicação contrária, cada módulo pode ser usado uma vez a cada 7 descansos longos. | 8 | F10 |
| R-MOD-03 | Cobradores de Dívidas: contra Calote, nível 1, 600 po, montagem 2. | 8 | F01 |
| R-MOD-04 | Mural dos Procurados: contra Assalto, nível 1, 500 po, montagem 1. | 8 | F01 |
| R-MOD-05 | Salão dos Funcionários: contra Revolta, nível 1, 750 po, montagem 2. | 8 | F01 |
| R-MOD-06 | Corvos Mensageiros: contra Qualquer, nível 1, 500 po, montagem 2; sem limite de usos. | 8 | F01 |
| R-MOD-07 | Contador Juramentado: contra Fiscal, nível 2, 1.200 po, montagem 3. | 8 | F01 |
| R-MOD-08 | Arauto da Praça: contra Corrida, nível 2, 1.000 po, montagem 2. | 8 | F01 |
| R-MOD-09 | Balança da Verdade: contra Fraude, nível 2, 2.000 po, montagem 3; item: Pena de uma esfinge. | 8 | F01 |
| R-MOD-10 | Fundo da Guilda: contra Qualquer, nível 2, 2.500 po, montagem 3; uma vez a cada 15 descansos. | 8 | F01 |
| R-MOD-11 | Selo Dracônico: contra Calote e Fiscal, nível 3, 3.500 po, montagem 4; item: Escama de um dragão adulto. | 8 | F01 |
| R-MOD-12 | Abóbada Entre Planos: contra Assalto, nível 3, 4.000 po, montagem 5; item: Bag of Holding (consumida); sem limite de usos. | 8 | F01 |
| R-MOD-13 | Instalar um módulo é uma obra com custo e descansos longos (coluna Montagem). | 8 | F10 |
| R-MOD-14 | Módulos com item exigido só podem ser instalados com o item. | 8 | F10 |
| R-MOD-15 | Cobradores de Dívidas: reduz a gravidade de um Calote em um grau; um Calote leve é ignorado; não afeta um Calote grave. | 8 | F10 |
| R-MOD-16 | Mural dos Procurados: role novamente um teste de assalto ou ignore um Assalto leve. | 8 | F10 |
| R-MOD-17 | Salão dos Funcionários: ignore uma Revolta da equipe. | 8 | F10 |
| R-MOD-18 | Corvos Mensageiros: o fundador pode testar à distância, com o próprio bônus; sem limite de usos. | 8 | F10 |
| R-MOD-19 | Contador Juramentado: ignore um Fiscal da Coroa. | 8 | F10 |
| R-MOD-20 | Arauto da Praça: ignore uma Corrida ao balcão. | 8 | F10 |
| R-MOD-21 | Balança da Verdade: ignore uma Fraude. | 8 | F10 |
| R-MOD-22 | Fundo da Guilda: uma vez a cada 15 descansos longos, reduza à metade a perda em ouro de qualquer complicação. | 8 | F10 |
| R-MOD-23 | Selo Dracônico: ignore um Calote ou um Fiscal da Coroa. | 8 | F10 |
| R-MOD-24 | Abóbada Entre Planos: a Bag of Holding é consumida; metade do conteúdo do cofre fica fora do plano e os assaltos calculam perdas só sobre o restante; sem limite de usos (com o Mímico: 3/4 — D-45). | 8, D-45 | F10 |
| R-MOD-25 | Sala de Audiências: contra Clientes, nível 2, 2.500 po, montagem 3; efeito permanente (limite de clientes +1). | 8 | G01 |
| R-MOD-26 | Corretor de Clientes: contra Clientes, nível 2, 1.500 po, montagem 2; uma vez a cada 7 descansos. | 8 | G01 |
| R-MOD-27 | Sala de Interrogatórios: contra Suspeitos, nível 2, 1.800 po, montagem 2; uma vez a cada 7 descansos. | 8 | G01 |
| R-MOD-28 | Sala de Audiências: o limite de clientes especiais do banco aumenta em 1. | 8 | G03 |
| R-MOD-29 | Corretor de Clientes: uma vez a cada 7 descansos, o fundador exige que o Mestre ofereça um cliente especial de nível igual ou inferior ao do banco (precisa ter vaga e espaço no cofre); lista os clientes desse nível cujo depósito cabe no cofre, rola o menor dado que cubra a lista (d4, d6, d8...) e repete se passar; pode recusar sem custo, mas o módulo só volta depois de 7 descansos; a Reserva real ainda depende do Mestre (se sair, pode-se rolar de novo). | 8 | G03 |
| R-MOD-30 | Sala de Interrogatórios: uma vez a cada 7 descansos longos, o fundador ou o investigador faz um teste de investigação com vantagem. | 8 | G05 |
| R-MOD-31 | Os módulos existem para lidar com complicações e com clientes especiais; os módulos "contra Qualquer" valem para os 8 tipos do d8. | 8 | G01 |

## Motor e migração na v1.1 (G06)

Regras do motor e do formato dos dados que vêm do PDF novo (casos no descanso, D-302) e da arquitetura v1.1.

| R-ID | Regra | Página | Funcionalidade |
|---|---|---|---|
| R-G06-01 | Bancos salvos pela v1.0 (formato 1) migram sozinhos para o formato 2 sem perder nada: campos novos (casos, defesas inutilizadas, bônus manuais, crédito do cofre), marca antiga de suspeito zerada, cofre incluso nos níveis 2/3 e depósitos da cidade que esperavam espaço. | D-305, D-360 | G06 |
| R-G06-02 | No descanso longo, os casos vêm antes dos testes de negócio: suspeitos que deixaram a equipe são atualizados e os ecos são rolados. | 7, D-361 | G06 |
| R-G06-03 | O eco "Clima ruim" dá desvantagem ao próximo teste de negócio que for de fato rolado, e só então é gasto. | 7, D-354, D-361 | G06 |
| R-G06-04 | O fundador pode dedicar o descanso a uma investigação e ainda testar os negócios; o investigador testa sozinho no fim do descanso. | 2, 7, D-302, D-361 | G06 |
| R-G06-05 | Todo teste d20 (negócio, assalto, investigação) passa pelo contrato de rolagem v2 (tipo do teste, CD, parcelas de bônus e modo); toda rolagem de tabela leva a tabela inteira. | D-359, D-365 | G06 |
| R-G06-06 | O motor avisa a interface a cada etapa do descanso, com os eventos e as decisões daquela etapa. | D-362 | G06 |
| R-G06-07 | Escolhas por negócio (vantagem da Esfinge, vantagem da guilda, favor da doca) chegam ao teste do descanso; se não estiverem disponíveis, o teste segue sem elas, com aviso. | D-336, D-364 | G06 |

## Pedidos do usuário na v1.1 (B1, B2, B4, B5)

Regras que vêm de pedidos do usuário (não do PDF). Página = "pedido v1.1".

| R-ID | Regra | Página | Funcionalidade |
|---|---|---|---|
| R-B1-01 | As 18 perícias do D&D 5.5 estão no catálogo, cada uma com o atributo padrão (abreviações dnd5e: acr, ani, arc, ath, prf, dec, ste, his, itm, ins, inv, med, nat, prc, per, slt, rel, sur; atributos str, dex, con, int, wis, cha). | pedido v1.1 | B1 |
| R-B1-02 | Todo negócio tem o atributo do teste (`ability`); sem escolha, vale o padrão da perícia. Os negócios do livro usam o atributo do PDF. | pedido v1.1, D-380 | B1 |
| R-B1-03 | O teste aparece no formato "Atributo (Perícia)" com o atributo escolhido (ex.: Inteligência (Intimidação)) em todo lugar: catálogo, negócios em andamento, diálogos, cartões e descanso. | pedido v1.1 | B1 |
| R-B1-04 | Negócio personalizado só é aceito com perícia e atributo válidos. | pedido v1.1 | B1 |
| R-B1-05 | O fundador testa com o bônus do par (perícia, atributo), calculado como o dnd5e calcula a perícia com outro atributo (inclui bônus de teste do atributo escolhido); o gerente usa o próprio bônus. | pedido v1.1, D-381 | B1 |
| R-B1-06 | A entrada do negócio em andamento guarda perícia, atributo e o texto do teste; entradas antigas sem atributo usam o padrão. | pedido v1.1, D-380 | B1 |
| R-B2-01 | Negócio personalizado pode ser criado, editado e excluído (com confirmação); negócios do livro não podem ser editados nem excluídos. | pedido v1.1 | B2 |
| R-B2-02 | Excluir ou editar um negócio personalizado não mexe nos que já estão em andamento: eles vão até o fim com os dados guardados na entrada do banco. | pedido v1.1, D-382 | B2 |
| R-B2-03 | Antes de excluir um negócio em andamento, o aviso lista os bancos em que ele está e pede confirmação extra. | pedido v1.1, D-383 | B2 |
| R-B4-01 | O Mestre ajusta à mão o valor de cada depósito — cidade, cada cliente, cada gema/objeto (e o ouro do fundador no cofre) —, somando ou subtraindo, sem mexer nas fichas. | pedido v1.1, D-394 | B4 |
| R-B4-02 | O ajuste manual nunca deixa um valor negativo. | pedido v1.1 | B4 |
| R-B4-03 | Cada ajuste fica no histórico com a data, o valor (antes e depois) e quem fez. | pedido v1.1 | B4 |
| R-B4-04 | Passar da capacidade do cofre com um ajuste é permitido, com aviso. | pedido v1.1, D-392 | B4 |
| R-B4-05 | O ajuste dos depósitos da cidade não é desfeito pela chegada automática dos depósitos. | pedido v1.1, D-393 | B4 |
| R-B5-01 | Bônus manual: nome, alvo (Segurança, testes de negócio ou de investigação), valor e/ou vantagem/desvantagem; pode ser criado, editado, ligado/desligado e removido. | pedido v1.1, D-395 | B5 |
| R-B5-02 | Bônus manuais de Segurança ligados somam à Segurança, dentro do limite +10; a vantagem/desvantagem deles vale no teste de assalto. | pedido v1.1, D-390 | B5 |
| R-B5-03 | Bônus manuais de negócio e de investigação ligados somam a todo teste desse tipo e trazem vantagem/desvantagem, que se anula com a de outras fontes. | pedido v1.1, D-391 | B5 |
| R-B5-04 | As rolagens e os eventos mostram os bônus manuais usados (marcados como manuais). | pedido v1.1 | B5 |
| R-B5-05 | Bônus manuais desligados ficam guardados e não valem. | pedido v1.1 | B5 |

## Removidas na v1.1

| R-ID | Motivo |
|---|---|
| R-COF-26 | D-18 substituída (D-304): o ouro do fundador não tem limite de capacidade, então nunca transborda para a ficha por causa dos depósitos (ver R-COF-15). |
| R-COM-01 | O gatilho por risco deixou de existir: só a falha gera complicação (R-COM-03). |
| R-COM-07 | "Um teste bem-sucedido ainda concede seu progresso" saiu do PDF: o sucesso não gera complicação (R-COM-03). |
| R-COM-35 | D-113 substituída (D-304): sem complicação no sucesso, a margem deixa de importar para o gatilho; a gravidade segue a falha (R-COM-05). |
