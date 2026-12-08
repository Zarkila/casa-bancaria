# Rastreio das regras

Lista de cada regra atômica de `A Casa Bancaria.pdf` (e das decisões de `docs/DECISOES.md` que viram regra),
com o identificador citado nos testes (`[R-ID]` no nome do teste) e a funcionalidade do checklist
(`docs/PLANO.md`) que a implementa. `tests/unit/rastreio.test.mjs` falha se um R-ID de uma funcionalidade
concluída (lista em `tests/unit/rastreio-features.json`) não aparecer em nenhum `tests/unit/*.test.mjs`.

- **Página** = número impresso no rodapé do PDF (p. 1 = 2ª página do arquivo, após a capa).
  `D-xx` = regra vinda de uma decisão.
- **F01** = o valor/estrutura está na tabela de dados (`scripts/rules/data/`), conferida em `tests/unit/data.test.mjs`.
- Prefixos: REQ requisitos/tempo · NIV níveis · EQP equipe/contratação · FUN funções · VAG vagas abertas ·
  EXT extraordinários · COF cofre · ENC encantamentos · DEF defesas/Segurança · ASS assaltos · DEP depósitos ·
  CLI clientes · NEG negócios · COM complicações · MOD módulos.
- IDs nunca são renumerados; regras novas recebem o próximo número do prefixo.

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
| R-NIV-13 | Dados das vantagens de nível: carta de crédito 1.000 po / 7 descansos (nível ≥2); saque 3.000 po / 15 descansos (nível 3); máximo de negócios simultâneos 1/1/2; arca de carvalho inclusa no nível 1. | 1 | F01 |
| R-NIV-14 | Vantagens de nível são cumulativas: o Grande Banco mantém a carta de crédito. | D-110 | F12 |
| R-EQP-01 | Equipe exigida no nível 1: Gerente 1, Escriba 1, Avaliador 0, Tesoureiro 0, Guarda 1. | 1 | F01 |
| R-EQP-02 | Equipe exigida no nível 2: Gerente 1, Escriba 1, Avaliador 1, Tesoureiro 0, Guarda 3. | 1 | F01 |
| R-EQP-03 | Equipe exigida no nível 3: Gerente 1, Escriba 3, Avaliador 1, Tesoureiro 1, Guarda 6. | 1 | F01 |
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
| R-FUN-01 | Dados do Gerente (faz os testes de negócio): Comum bônus +4, Experiente +6, Mestre +8. | 1 | F01 |
| R-FUN-02 | O gerente faz os testes de negócio usando o próprio bônus. | 1 | F08 |
| R-FUN-03 | Dados do Escriba: Comum sem bônus; Experiente perdas com o Fiscal reduzidas em um quarto; Mestre reduzidas à metade. | 1 | F01 |
| R-FUN-04 | A redução do escriba se aplica às perdas das complicações de Fiscal. | 1 | F09 |
| R-FUN-05 | Dados do Avaliador: Comum sem bônus; Experiente perdas com Calote e Fraude reduzidas em um quarto; Mestre à metade. | 1 | F01 |
| R-FUN-06 | A redução do avaliador se aplica às perdas de Calote e de Fraude. | 1 | F09 |
| R-FUN-07 | Dados do Tesoureiro: renda de 5% (Comum), 6% (Experiente), 7% (Mestre). | 1 | F01 |
| R-FUN-08 | A taxa do tesoureiro define a renda dos depósitos. | 1 | F06 |
| R-FUN-09 | Dados do Guarda: Segurança +0 (Comum), +1 (Experiente), +2 (Mestre). | 2 | F01 |
| R-FUN-10 | O bônus de Segurança dos guardas conta para o limite de +10. | 2 | F05 |
| R-FUN-11 | Guardas: a Segurança é o bônus da categoria mais baixa entre os guardas normais (não soma por guarda). | D-23 | F05 |
| R-VAG-01 | Uma vaga fica aberta quando um funcionário morre, é preso ou vai embora. | 2 | F03 |
| R-VAG-02 | Repor um funcionário Comum leva 1 descanso longo e custa dez vezes o salário. | 2 | F03 |
| R-VAG-03 | Dados da tabela de vagas abertas (Gerente, Escriba, Avaliador, Tesoureiro, Guarda, Folha não paga) com consequências estruturadas. | 2 | F01 |
| R-VAG-04 | Vaga de Gerente: nenhum teste de negócio, a menos que o fundador esteja presente. | 2 | F08 |
| R-VAG-05 | Vaga de Escriba: desvantagem nos testes de negócio. | 2 | F08 |
| R-VAG-06 | Vaga de Avaliador: Calote e Fraude são um grau mais graves. | 2 | F09 |
| R-VAG-07 | Vaga de Tesoureiro: os depósitos não rendem nem podem ser usados como capital. | 2 | F06 |
| R-VAG-08 | Vaga de Guarda: Segurança −1 por vaga. | 2 | F05 |
| R-VAG-09 | Folha não paga: nenhum negócio novo, e ocorre uma Revolta da equipe média (nos negócios em andamento — D-34). | 2 | F08 |
| R-EXT-01 | Funcionário extraordinário ocupa uma vaga e substitui o benefício da função. | 2 | F03 |
| R-EXT-02 | Extraordinários são encontrados em aventura ou conjurados a critério do Mestre (contratação manual pelo mestre). | 2 | F03 |
| R-EXT-03 | Extraordinários sempre aplicam sua vantagem; a regra da categoria mais baixa vale só entre os normais. | D-24 | F03 |
| R-EXT-04 | Dados — Diabo contratual (Gerente): contratação um contrato assinado; folha 100 po; bônus +8; cobra favor em complicação grave. | 2 | F01 |
| R-EXT-05 | Diabo contratual: em toda complicação grave, cobra um favor; recusar encerra o contrato e cancela o negócio (capital volta menos perdas, sem lucro; vaga de gerente aberta — D-43). | 2 | F09 |
| R-EXT-06 | Dados — Esfinge aposentada (Gerente): responder a um enigma; folha 150 po; bônus +8; ignora desvantagem; recusa negócios desonestos. | 2 | F01 |
| R-EXT-07 | Esfinge aposentada: ignora desvantagem nos testes de negócio. | 2 | F08 |
| R-EXT-08 | Esfinge aposentada: recusa negócios desonestos ("Mercadoria sem procedência" + negócios marcados pelo mestre — D-28). | 2 | F08 |
| R-EXT-09 | Dados — Vampiro banqueiro (Gerente): 2.000 po; folha 120 po; bônus +8; +1% na renda; Corrida um grau mais grave. | 2 | F01 |
| R-EXT-10 | Vampiro banqueiro: +1% na renda dos depósitos. | 2 | F06 |
| R-EXT-11 | Vampiro banqueiro: os boatos tornam toda Corrida ao balcão um grau mais grave. | 2 | F09 |
| R-EXT-12 | Dados — Modron contador (Escriba ou Tesoureiro): 2.000 po; sem folha; ignora Fraude e erros nos livros; não aceita risco alto. | 2 | F01 |
| R-EXT-13 | Modron contador: ignora Fraude. | 2 | F09 |
| R-EXT-14 | Modron contador: o banco não aceita negócios de risco alto. | 2 | F08 |
| R-EXT-15 | Modron como tesoureiro: renda de 5%. | D-27 | F06 |
| R-EXT-16 | Dados — Diabrete arquivista (Escriba): 800 po; folha 30 po; perdas com o Fiscal à metade; d6 ao iniciar negócio. | 2 | F01 |
| R-EXT-17 | Diabrete arquivista: perdas com o Fiscal reduzidas à metade. | 2 | F09 |
| R-EXT-18 | Diabrete arquivista: ao iniciar um negócio, role um d6; com 1, o primeiro teste tem desvantagem. | 2 | F08 |
| R-EXT-19 | Dados — Fantasma do antigo notário (Escriba): resolver seu assunto pendente; sem folha; ignora Fiscal leve e médio; não pode sair do prédio. | 2 | F01 |
| R-EXT-20 | Fantasma do antigo notário: ignora complicações leves e médias do Fiscal. | 2 | F09 |
| R-EXT-21 | Fantasma do antigo notário: não pode sair do prédio (lembrete). | 2 | F03 |
| R-EXT-22 | Dados — Dragonete avaliador (Avaliador): 1.500 po; folha 80 po; ignora Fraude, Calote à metade; guarda 5% do lucro. | 2 | F01 |
| R-EXT-23 | Dragonete avaliador: ignora Fraude e reduz as perdas de Calote à metade. | 2 | F09 |
| R-EXT-24 | Dragonete avaliador: guarda para si 5% do lucro de cada negócio. | 2 | F08 |
| R-EXT-25 | Dados — Automato das lentes (Avaliador): 1.000 po; folha 90 po; Fraude um grau menos grave; +1 nos testes. | 2 | F01 |
| R-EXT-26 | Automato das lentes: Fraude um grau menos grave. | 2 | F09 |
| R-EXT-27 | Automato das lentes: +1 nos testes de negócio. | 2 | F08 |
| R-EXT-28 | Dados — Bruxa (Avaliador): 500 po; folha 40 po; Calote um grau menos grave; cobra objeto sentimental. | 2 | F01 |
| R-EXT-29 | Bruxa: Calote um grau menos grave. | 2 | F09 |
| R-EXT-30 | Bruxa: cobra um objeto de valor sentimental a cada negócio (lembrete). | 2 | F08 |
| R-EXT-31 | Dados — Dao contador de gemas (Tesoureiro): 3.000 po; folha 100 po; +2% na renda; retém 10% do lucro. | 2 | F01 |
| R-EXT-32 | Dao contador de gemas: +2% na renda dos depósitos. | 2 | F06 |
| R-EXT-33 | Dao contador de gemas: retém 10% do lucro de cada negócio. | 2 | F08 |
| R-EXT-34 | Dados — Naga guardiã (Tesoureiro): 2.500 po; folha 90 po; +1% na renda e Segurança +1; só protege dinheiro limpo. | 2 | F01 |
| R-EXT-35 | Naga guardiã: +1% na renda dos depósitos. | 2 | F06 |
| R-EXT-36 | Naga guardiã: Segurança +1. | 2 | F05 |
| R-EXT-37 | Naga guardiã: só protege dinheiro de origem limpa (lembrete no assalto). | 2 | F11 |
| R-EXT-38 | Dados — Mímico domesticado (Tesoureiro): 1.200 po; folha 20 po em carne; 1/4 do cofre a salvo; d6 ao iniciar negócio. | 2 | F01 |
| R-EXT-39 | Mímico domesticado: um quarto do conteúdo do cofre fica a salvo de ladrões (soma com a Abóbada: 3/4 — D-45). | 2 | F11 |
| R-EXT-40 | Mímico domesticado: ao iniciar um negócio, role um d6; com 1, ocorre uma Corrida ao balcão leve. | 2 | F08 |
| R-EXT-41 | Dados — Esqueletos vigias (Guarda): 100 po cada; sem folha; Segurança +1; Corrida média se descobertos. | 2 | F01 |
| R-EXT-42 | Esqueletos vigias: Segurança +1 por esqueleto, cada um ocupa uma vaga de guarda. | 2, D-25 | F05 |
| R-EXT-43 | Esqueletos vigias: se descobertos, ocorre uma Corrida ao balcão média. | 2 | F09 |
| R-EXT-44 | Dados — Ogro porteiro (Guarda): 3.000 po; folha 100 po; Segurança +3; exige nível 3 e portão. | 2 | F01 |
| R-EXT-45 | Ogro porteiro: Segurança +3; conta como um único guarda. | 2 | F05 |
| R-EXT-46 | Ogro porteiro: exige o nível 3 e um portão à sua altura. | 2 | F03 |
| R-EXT-47 | Dados — Gárgulas de fachada (Guarda): 1.500 po; sem folha; Segurança +2; não perseguem ladrões fora do prédio. | 3 | F01 |
| R-EXT-48 | Gárgulas de fachada: Segurança +2. | 3 | F05 |
| R-EXT-49 | Gárgulas de fachada: não perseguem ladrões fora do prédio (lembrete na fuga do assalto narrado). | 3 | F11 |
| R-EXT-50 | Outras criaturas podem ocupar vagas com funções, preços e bônus combinados com o Mestre (funcionário personalizado). | 2, D-31 | F01 |
| R-EXT-51 | A folha do Mímico ("20 po em carne") conta como 20 po na folha. | D-114 | F03 |
| R-EXT-52 | Contratar um extraordinário custa o valor de contratação da tabela (ou a condição narrativa, cumprida a critério do Mestre) e a folha dele entra na folha paga ao iniciar cada negócio ("sem folha" = 0; Esqueletos: 100 po cada). | 2 | F03 |
| R-COF-01 | O cofre combina um material e um tamanho. | 3 | F04 |
| R-COF-02 | Trocar de cofre exige pagar o preço integral do novo. | 3 | F04 |
| R-COF-03 | Material Carvalho reforçado: CA 15, Segurança +0, montagem 1 descanso longo. | 3 | F01 |
| R-COF-04 | Material Pedra: CA 17, Segurança +1, montagem 2 descansos longos. | 3 | F01 |
| R-COF-05 | Material Ferro: CA 19, Segurança +2, montagem 3 descansos longos. | 3 | F01 |
| R-COF-06 | Material Mithral: CA 21, Segurança +3, montagem 4 descansos longos. | 3 | F01 |
| R-COF-07 | Material Adamantina: CA 23, Segurança +4, montagem 5 descansos longos. | 3 | F01 |
| R-COF-08 | Tamanhos: Arca até 2.000 po, Armário até 20.000 po, Câmara sem limite. | 3 | F01 |
| R-COF-09 | PV e custo — Carvalho reforçado: Arca 18 PV (inclusa), Armário 27 PV / 200 po, Câmara 45 PV / 600 po. | 3 | F01 |
| R-COF-10 | PV e custo — Pedra: Arca 27 PV / 300 po, Armário 45 PV / 700 po, Câmara 80 PV / 1.500 po. | 3 | F01 |
| R-COF-11 | PV e custo — Ferro: Arca 36 PV / 600 po, Armário 60 PV / 1.400 po, Câmara 110 PV / 3.000 po. | 3 | F01 |
| R-COF-12 | PV e custo — Mithral: Arca 45 PV / 1.500 po, Armário 75 PV / 3.500 po, Câmara 140 PV / 7.000 po. | 3 | F01 |
| R-COF-13 | PV e custo — Adamantina: Arca 60 PV / 3.000 po, Armário 100 PV / 7.000 po, Câmara 180 PV / 14.000 po. | 3 | F01 |
| R-COF-14 | A arca de carvalho reforçado vem inclusa (custo 0) com o nível 1. | 3 | F01 |
| R-COF-15 | O conteúdo do cofre não pode exceder a capacidade do tamanho. | 3 | F02 |
| R-COF-16 | Todos os cofres são imunes a dano Venenoso e Psíquico. | 3 | F01 |
| R-COF-17 | Carvalho reforçado: vulnerável a Ígneo. | 3 | F01 |
| R-COF-18 | Pedra: resistente a Perfurante e Ígneo; vulnerável a Trovejante. | 3 | F01 |
| R-COF-19 | Ferro: resistente a Perfurante, Cortante e Ígneo. | 3 | F01 |
| R-COF-20 | Mithral: resistente a Concussão, Perfurante, Cortante e Energético. | 3 | F01 |
| R-COF-21 | Adamantina: resistente a Concussão, Perfurante, Cortante, Ígneo e Gélido; acertos críticos contra o cofre se tornam acertos normais. | 3 | F01 |
| R-COF-22 | Ficha do cofre: CA, PV, resistências, vulnerabilidades e imunidades efetivas (material + encantamentos), incluindo a regra de críticos da adamantina. | 3 | F04 |
| R-COF-23 | A Segurança do material do cofre soma na Segurança do banco (limite +10). | 3 | F05 |
| R-COF-24 | Montar/trocar o cofre leva os descansos longos do material (coluna Montagem). | 3 | F04 |
| R-COF-25 | Gemas e objetos guardados têm nome e valor em po e contam na capacidade. | D-16 | F02 |
| R-COF-26 | Cofre cheio: depósitos da cidade e de clientes têm prioridade; ouro do fundador excedente vai para a ficha dele, com aviso. | D-18 | F02 |
| R-COF-27 | Troca para um cofre menor: bloqueada se gemas, objetos e depósitos não couberem; o ouro do fundador que sobrar vai para a ficha ao concluir. | D-141 | F04 |
| R-COF-28 | Dano ao cofre (assalto narrado): imunidade anula, resistência divide por 2 (para baixo), vulnerabilidade dobra; 0 PV = destruído; conserto restaura PV. | 4, D-143, D-146 | F04 |
| R-ENC-01 | Limite de encantamentos por tamanho: Arca 1, Armário 2, Câmara 3. | 3 | F01 |
| R-ENC-02 | Não se pode aplicar mais encantamentos do que o tamanho do cofre aceita. | 3 | F04 |
| R-ENC-03 | Cada encantamento só pode ser aplicado uma vez. | 3 | F04 |
| R-ENC-04 | Todos os encantamentos se perdem se o cofre for trocado. | 3 | F04 |
| R-ENC-05 | O bônus de Segurança dos encantamentos conta para o limite de +10. | 3 | F05 |
| R-ENC-06 | Têmpera Anã: 800 po, 2 descansos, CA +2. | 3 | F01 |
| R-ENC-07 | Veios de Ferro Vivo: 1.000 po, 3 descansos, PV +50%. | 3 | F01 |
| R-ENC-08 | Selo das Cinzas: 700 po, 2 descansos, imunidade a Ígneo, anulando a vulnerabilidade. | 3 | F01 |
| R-ENC-09 | Runa do Silêncio Pétreo: 700 po, 2 descansos, imunidade a Trovejante, anulando a vulnerabilidade. | 3 | F01 |
| R-ENC-10 | Pele que se Fecha: 1.500 po, 3 descansos, o cofre recupera 10 PV no início de cada rodada, enquanto tiver ao menos 1 PV. | 3 | F01 |
| R-ENC-11 | Mordida do Guardião: 1.800 po, 3 descansos, quem falha ao arrombar a fechadura sofre 4d8 de dano Energético. | 3 | F01 |
| R-ENC-12 | Peso da Montanha: 1.200 po, 3 descansos, o cofre não pode ser movido nem teleportado; Segurança +1. | 3 | F01 |
| R-ENC-13 | Olho Vigilante: 2.000 po, 4 descansos, o fundador vê o invasor; Segurança +1. | 3 | F01 |
| R-ENC-14 | Têmpera Anã aplicada: CA do cofre +2. | 3 | F04 |
| R-ENC-15 | Veios de Ferro Vivo aplicado: PV do cofre +50%. | 3 | F04 |
| R-ENC-16 | Selo das Cinzas / Runa do Silêncio Pétreo aplicados: imunidade ao tipo e remoção da vulnerabilidade correspondente. | 3 | F04 |
| R-ENC-17 | Pele que se Fecha e Mordida do Guardião aparecem na ficha do cofre para a cena. | 3 | F04 |
| R-ENC-18 | Peso da Montanha e Olho Vigilante somam +1 de Segurança cada. | 3 | F05 |
| R-ENC-19 | Aplicar encantamento é uma obra com custo e descansos da tabela. | 3 | F04 |
| R-ENC-20 | O encantamento grátis do arquimago é aplicado na hora, sem custo, ocupa vaga do tamanho e não repete outro encantamento. | D-51, D-140, D-145 | F04 |
| R-ENC-21 | Trocar de cofre cancela (sem reembolso) os encantamentos em obra; não se inicia encantamento durante a montagem de um cofre novo. | D-142 | F04 |
| R-DEF-01 | Cada defesa é instalada separadamente e soma seu valor à Segurança do banco. | 3 | F05 |
| R-DEF-02 | A Segurança do banco tem máximo de +10 (vale para tudo, inclusive o +3 do Mendigo). | 3, D-47 | F05 |
| R-DEF-03 | Apenas uma fechadura pode ser usada por vez. | 3 | F05 |
| R-DEF-04 | As CDs das defesas valem quando os personagens jogam a cena do assalto. | 3 | F11 |
| R-DEF-05 | Fechadura de ferro: nível 1, 100 po, 1 descanso, Segurança +1, CD 15 para arrombar. | 3 | F01 |
| R-DEF-06 | Fechadura anã: nível 2, 600 po, 2 descansos, Segurança +2, CD 20 para arrombar. | 3 | F01 |
| R-DEF-07 | Selo de Arcane Lock: nível 2, 1.000 po, 2 descansos, Segurança +3, CD 25 para arrombar. | 3 | F01 |
| R-DEF-08 | Sinos e fios: nível 1, 150 po, 1 descanso, Segurança +1, CD 13 de Percepção para notar. | 3 | F01 |
| R-DEF-09 | Gansos de vigia: nível 1, 200 po, 1 descanso, Segurança +1, Percepção Passiva 15. | 3 | F01 |
| R-DEF-10 | Círculo de Alarm: nível 2, 800 po, 2 descansos, Segurança +1, avisa o gerente e o fundador. | 3 | F01 |
| R-DEF-11 | Glyph of Warding: nível 2, 1.200 po, 3 descansos, Segurança +2, 5d8 de dano, salvaguarda de Destreza CD 15. | 4 | F01 |
| R-DEF-12 | Piso do Silêncio Quebrado: nível 2, 1.500 po, 3 descansos, Segurança +1, anula silêncio e invisibilidade no corredor do cofre. | 4 | F01 |
| R-DEF-13 | Selo de Ancoragem: nível 3, 3.000 po, 4 descansos, Segurança +2, impede teleporte para dentro do cofre e a partir do interior dele. | 4 | F01 |
| R-DEF-14 | Mastins de guarda: nível 1, 300 po, 1 descanso, Segurança +1, 2 mastins. | 4 | F01 |
| R-DEF-15 | Guarda veterano: nível 2, 900 po, 2 descansos, Segurança +2, 2 veteranos. | 4 | F01 |
| R-DEF-16 | Armadura animada: nível 3, 2.500 po, 3 descansos, Segurança +2, 2 armaduras animadas. | 4 | F01 |
| R-DEF-17 | Só se instala uma defesa se o banco tiver o nível exigido. | 3 | F05 |
| R-DEF-18 | Instalar uma defesa é uma obra com custo e descansos longos (coluna Montagem). | 4 | F05 |
| R-DEF-19 | Guardiões da tabela de defesas não ocupam vagas da equipe e têm o sustento incluído no custo. | 4 | F05 |
| R-DEF-20 | Dados: categorias Fechadura (uma por vez), Alarme, Proteção arcana, Guardião; limite de Segurança +10; guardiões marcados "não ocupa vaga". | 3–4 | F01 |
| R-ASS-01 | Um assalto é resolvido com 1d20 + Segurança contra a CD do nível do banco. | 4 | F11 |
| R-ASS-02 | CD de assalto por nível: 13, 15 ou 17. | 4 | F01 |
| R-ASS-03 | Em um sucesso, os ladrões fogem de mãos vazias. | 4 | F11 |
| R-ASS-04 | Em uma falha, os ladrões levam 10% do conteúdo do cofre. | 4 | F11 |
| R-ASS-05 | Em uma falha por 5 ou mais, levam 25% do conteúdo do cofre. | 4 | F11 |
| R-ASS-06 | Dados de perdas: falha 10%, falha por 5+ 25%; grande assalto 20% / 50%. | 4, D-37 | F01 |
| R-ASS-07 | Além das complicações, role um d6 a cada 7 descansos longos; com 1, o banco sofre um assalto. | 4 | F11 |
| R-ASS-08 | No nível 3, o assalto aleatório ocorre com resultado 1 ou 2 no d6. | 4 | F11 |
| R-ASS-09 | Dados das faces do d6 de assalto aleatório: níveis 1–2 [1], nível 3 [1, 2]. | 4 | F01 |
| R-ASS-10 | Grande assalto: mesma rolagem, perdas de 20% (falha) e 50% (falha por 5 ou mais). | D-37 | F11 |
| R-ASS-11 | Em um assalto, o ouro do fundador e o dos depositantes são perdidos na mesma proporção. | 4 | F11 |
| R-ASS-12 | O capital que está em um negócio não fica exposto a assaltos. | 4 | F11 |
| R-ASS-13 | O Mestre pode transformar qualquer assalto em uma cena; nesse caso não se rola a Segurança. | 4 | F11 |
| R-ASS-14 | Dados do assalto narrado: ordem Aproximação (alarmes), Interior (guardiões e proteções arcanas), Porta do cofre (fechadura; cada tentativa consome 1 minuto), Cofre (CA, PV, resistências; barulho alerta), Fuga (ouro pode ser perseguido e recuperado). | 4 | F01 |
| R-ASS-15 | Assalto narrado: a ficha da cena lista cada defesa instalada como obstáculo, na ordem das etapas, com CDs e a ficha do cofre. | 4, D-48 | F11 |
| R-ASS-16 | Assalto narrado: a quantia levada depende do que os invasores conseguirem carregar (valor digitado pelo mestre). | 4, D-48 | F11 |
| R-ASS-17 | O ouro roubado pode ser perseguido e recuperado, no mesmo dia ou em aventura posterior (botão de recuperação). | 4, D-48 | F11 |
| R-ASS-18 | O Mestre pode criar um assalto narrado como parte da aventura, fora do d6 aleatório e das complicações. | 4 | F11 |
| R-DEP-01 | Depósitos da cidade acontecem automaticamente, sem teste, custo ou ação do fundador. | 4 | F06 |
| R-DEP-02 | O dinheiro dos depósitos fica no cofre, junto com o do fundador, mas pertence aos moradores. | 4 | F06 |
| R-DEP-03 | Tabela de depósitos: nível 1 2.000 po (renda 100 po), nível 2 10.000 po (500 po), nível 3 40.000 po (2.000 po), renda a cada 7 descansos. | 4 | F01 |
| R-DEP-04 | Assim que a montagem do nível 1 termina, o valor da tabela é depositado no cofre. | 4 | F06 |
| R-DEP-05 | Ao concluir uma ampliação, o total sobe para o valor do novo nível (os valores não se somam). | 4 | F06 |
| R-DEP-06 | Os depósitos não podem exceder a capacidade do cofre; o excedente só é aceito quando houver um cofre maior. | 4 | F06 |
| R-DEP-07 | A cada 7 descansos longos desde a abertura, o fundador recebe 5% dos depósitos guardados no cofre, ou mais com um tesoureiro melhor. | 4 | F06 |
| R-DEP-08 | A renda pertence ao fundador e pode ser gasta livremente. | 4 | F06 |
| R-DEP-09 | Dados numéricos: renda base 5%, ciclo de 7 descansos, capital de depósitos até a metade, pânico de 14 descansos sem renda. | 4, 6 | F01 |
| R-DEP-10 | Capital dos depósitos: ao iniciar um negócio, o fundador pode usar até metade dos depósitos como capital, somando todos os negócios em andamento. | 4 | F06 |
| R-DEP-11 | O valor usado como capital deixa o cofre até o fim do negócio, sem render nem ficar exposto a assaltos. | 4 | F06 |
| R-DEP-12 | A folha é paga pelo fundador; o dinheiro dos depositantes não pode ser gasto com mais nada. | 4 | F06 |
| R-DEP-13 | Ouro dos depositantes roubado ou perdido em um negócio deve ser reposto pelo fundador ou recuperado (vira dívida). | 4 | F06 |
| R-DEP-14 | Enquanto a dívida existir, o banco não recebe a renda dos depósitos nem pode usá-los como capital. | 4 | F06 |
| R-DEP-15 | Quitada a dívida, tudo volta ao normal no próximo pagamento. | 4 | F06 |
| R-DEP-16 | Capital misto (fundador + depositantes): perdas divididas na proporção. | D-46 | F09 |
| R-DEP-17 | Tesoureiro extraordinário sem taxa própria (Dao, Naga, Modron, Mímico) usa a renda base de 5%, somando o bônus da criatura. | D-111 | F06 |
| R-DEP-18 | Valores calculados por porcentagem são arredondados ao po inteiro mais próximo (0,5 para cima). | D-17 | F06 |
| R-CLI-01 | O Mestre apresenta clientes especiais; o fundador decide se aceita. | 4 | F07 |
| R-CLI-02 | Dados: máximo de clientes especiais 1 (nível 1), 2 (nível 2), 3 (nível 3). | 4 | F01 |
| R-CLI-03 | O banco não pode ter mais clientes especiais que o máximo do nível. | 4 | F07 |
| R-CLI-04 | Um banco pode receber clientes de níveis inferiores. | 4 | F07 |
| R-CLI-05 | O valor do cliente se soma aos depósitos da cidade e precisa caber no cofre. | 4 | F07 |
| R-CLI-06 | A renda do cliente é paga a cada 7 descansos longos: valor da tabela, proporcional à parte no cofre; tesoureiro não altera. | 4, D-49 | F07 |
| R-CLI-07 | Salvo indicação contrária, valem as regras dos demais depósitos: até metade como capital e obrigação de repor perdas. | 4 | F07 |
| R-CLI-08 | Fundos do templo (nível 1): depósito 500 po, renda 15 po; uma Corrida ao balcão grave se torna média. | 5 | F01 |
| R-CLI-09 | Baú do aventureiro (nível 1): depósito 800 po, renda 50 po; o dono pode sacar tudo sem aviso. | 5 | F01 |
| R-CLI-10 | Dote de uma noiva (nível 1): depósito 600 po, renda 40 po; não pode ser usado como capital e precisa ser devolvido na data do casamento. | 5 | F01 |
| R-CLI-11 | Caixa dos pescadores (nível 1): depósito 400 po, renda 20 po; a cada negócio, um favor da doca concede +2 em um teste. | 5 | F01 |
| R-CLI-12 | Moedas do mendigo (nível 1): depósito 300 po, renda 10 po; uma vez, ele avisa de um assalto, e a Segurança recebe +3. | 5 | F01 |
| R-CLI-13 | Tesouro da guilda (nível 2): depósito 5.000 po, renda 200 po; uma vez a cada 15 descansos, vantagem em um teste. | 5 | F01 |
| R-CLI-14 | Herança a prazo (nível 2): depósito 5.000 po, renda 250 po; pode ser usada inteira como capital. | 5 | F01 |
| R-CLI-15 | Relíquia sob custódia (nível 2): depósito um item (0 po — D-16), renda 150 po; assaltos aleatórios ocorrem também em um resultado a mais no d6. | 5 | F01 |
| R-CLI-16 | Ouro sem nome (nível 2): depósito 5.000 po, renda 500 po; complicações com o Fiscal um grau mais graves; o dono é perigoso. | 5 | F01 |
| R-CLI-17 | Companhia de bardos (nível 2): depósito 2.000 po, renda 100 po; as canções anulam uma Corrida ao balcão a cada 15 descansos. | 5 | F01 |
| R-CLI-18 | Reserva real (nível 3): depósito 40.000 po, renda 2.400 po; perdê-la é crime contra a Coroa. | 5 | F01 |
| R-CLI-19 | Hoard de um dragão (nível 3): depósito 30.000 po, renda 2.100 po; não pode ser capital, e o dragão cobra cada moeda perdida em dobro. | 5 | F01 |
| R-CLI-20 | Cofre de um arquimago (nível 3): depósito 15.000 po, renda 750 po; encantamento de cofre gratuito enquanto for cliente. | 5 | F01 |
| R-CLI-21 | Tesouro de um reino exilado (nível 3): depósito 25.000 po, renda 1.750 po; assaltos têm a CD aumentada em 2. | 5 | F01 |
| R-CLI-22 | Contas de um senhor dos Nove Infernos (nível 3): depósito 20.000 po, renda 2.000 po; qualquer perda é cobrada em favores. | 5 | F01 |
| R-CLI-23 | Fundos do templo: uma Corrida ao balcão grave se torna média. | 5 | F09 |
| R-CLI-24 | Baú do aventureiro: o dono pode sacar tudo sem aviso (botão). | 5, D-50 | F07 |
| R-CLI-25 | Dote de uma noiva: não pode ser usado como capital; lembrete de devolução na data do casamento. | 5, D-50 | F07 |
| R-CLI-26 | Caixa dos pescadores: +2 em um teste, uma vez por negócio. | 5 | F08 |
| R-CLI-27 | Moedas do mendigo: uma única vez, aviso de assalto dá Segurança +3 (respeitando o limite +10). | 5, D-47 | F11 |
| R-CLI-28 | Tesouro da guilda: vantagem em um teste uma vez a cada 15 descansos longos. | 5 | F08 |
| R-CLI-29 | Herança a prazo: pode ser usada inteira como capital. | 5 | F07 |
| R-CLI-30 | Relíquia sob custódia: o d6 de assalto aleatório ganha uma face a mais. | 5 | F11 |
| R-CLI-31 | Ouro sem nome: complicações com o Fiscal um grau mais graves; lembrete de que o dono é perigoso. | 5 | F09 |
| R-CLI-32 | Companhia de bardos: anula uma Corrida ao balcão a cada 15 descansos longos. | 5 | F09 |
| R-CLI-33 | Reserva real: lembrete de que perdê-la é crime contra a Coroa. | 5, D-50 | F07 |
| R-CLI-34 | Hoard de um dragão: não pode ser capital; cada moeda perdida é cobrada em dobro. | 5, D-50 | F07 |
| R-CLI-35 | Cofre de um arquimago: encantamento grátis escolhido pelo fundador, que some quando o cliente sai. | 5, D-51 | F07 |
| R-CLI-36 | Tesouro de um reino exilado: CD dos assaltos +2. | 5 | F11 |
| R-CLI-37 | Senhor dos Nove Infernos: perdas cobradas em favores, a critério do Mestre (lembrete). | 5, D-50 | F07 |
| R-CLI-38 | Clientes personalizados do mestre entram no catálogo. | D-31 | F01 |
| R-NEG-01 | O fundador escolhe um negócio, paga o capital e a folha, e acumula pontos de progresso até concluí-lo. | 5 | F08 |
| R-NEG-02 | Disponibilidade: o Mestre decide quais contratos estão em oferta (catálogo mostra tudo do nível; o mestre marca as ofertas — D-44). | 5, D-44 | F08 |
| R-NEG-03 | Negócios de risco alto e de nível 3 podem exigir aprovação do Mestre para serem iniciados. | 5 | F08 |
| R-NEG-04 | Penhores: nível 1, risco Baixo, capital 300 po, CD 10, progresso 2, lucro 200 po, Inteligência (Investigação). | 5 | F01 |
| R-NEG-05 | Guarda de colheitas: nível 1, Baixo, 400 po, CD 11, progresso 2, lucro 230 po, Sabedoria (Sobrevivência). | 5 | F01 |
| R-NEG-06 | Empréstimo a artesãos: nível 1, Médio, 500 po, CD 12, progresso 2, lucro 450 po, Sabedoria (Intuição). | 5 | F01 |
| R-NEG-07 | Reforma de uma taverna: nível 1, Médio, 700 po, CD 13, progresso 3, lucro 780 po, Carisma (Persuasão). | 5 | F01 |
| R-NEG-08 | Aposta em um garimpeiro: nível 1, Alto, 800 po, CD 15, progresso 3, lucro 2.900 po, Sabedoria (Sobrevivência). | 5 | F01 |
| R-NEG-09 | Mercadoria sem procedência: nível 1, Alto, 1.000 po, CD 16, progresso 3, lucro 3.600 po, Carisma (Enganação). | 5 | F01 |
| R-NEG-10 | Câmbio de moedas: nível 2, Baixo, 1.000 po, CD 12, progresso 2, lucro 600 po, Inteligência (Investigação). | 5 | F01 |
| R-NEG-11 | Crédito a guildas: nível 2, Baixo, 1.500 po, CD 13, progresso 3, lucro 1.000 po, Carisma (Persuasão). | 5 | F01 |
| R-NEG-12 | Financiamento de caravana: nível 2, Médio, 2.000 po, CD 15, progresso 3, lucro 2.300 po, Sabedoria (Intuição). | 5 | F01 |
| R-NEG-13 | Concessão de uma mina: nível 2, Médio, 2.500 po, CD 16, progresso 3, lucro 2.900 po, Inteligência (Investigação). | 5 | F01 |
| R-NEG-14 | Expedição a ruínas: nível 2, Alto, 3.000 po, CD 17, progresso 4, lucro 11.900 po, Inteligência (História). | 5 | F01 |
| R-NEG-15 | Resgate de um nobre cativo: nível 2, Alto, 4.000 po, CD 18, progresso 4, lucro 15.500 po, Carisma (Persuasão). | 5 | F01 |
| R-NEG-16 | Hipotecas de terras: nível 3, Baixo, 4.000 po, CD 14, progresso 3, lucro 2.600 po, Inteligência (Investigação). | 5 | F01 |
| R-NEG-17 | Títulos da cidade: nível 3, Baixo, 5.000 po, CD 15, progresso 3, lucro 2.800 po, Inteligência (História). | 5 | F01 |
| R-NEG-18 | Frota mercante: nível 3, Médio, 6.000 po, CD 17, progresso 4, lucro 7.800 po, Inteligência (Investigação). | 5 | F01 |
| R-NEG-19 | Fundação de uma colônia: nível 3, Médio, 8.000 po, CD 18, progresso 4, lucro 9.600 po, Sabedoria (Sobrevivência). | 5 | F01 |
| R-NEG-20 | Companhia de mercenários: nível 3, Alto, 10.000 po, CD 20, progresso 5, lucro 44.700 po, Carisma (Intimidação). | 5 | F01 |
| R-NEG-21 | Empréstimo à Coroa: nível 3, Alto, 15.000 po, CD 21, progresso 6, lucro 69.000 po, Carisma (Persuasão). | 5 | F01 |
| R-NEG-22 | Ao fim de cada descanso longo, faça um teste para cada negócio em andamento. | 5 | F08 |
| R-NEG-23 | O gerente usa o próprio bônus; um fundador presente pode testar em seu lugar, com a perícia do negócio na ficha. | 5, D-32 | F08 |
| R-NEG-24 | Igualar ou superar a CD concede 1 ponto de progresso. | 5 | F08 |
| R-NEG-25 | Superar a CD por 5 ou mais concede 2 pontos de progresso. | 5 | F08 |
| R-NEG-26 | Ao completar o progresso, o capital retorna ao cofre com o lucro. | 5 | F08 |
| R-NEG-27 | Negócios de níveis inferiores podem ser feitos em banco de nível maior; negócios de nível acima do banco, não. | D-42 | F08 |
| R-NEG-28 | Nível 3 com dois negócios: a folha é paga ao iniciar cada um. | D-33 | F08 |
| R-NEG-29 | Perdas são descontadas na conclusão, com opção de pagar na hora. | D-35 | F09 |
| R-NEG-30 | Negócios personalizados do mestre entram no catálogo. | D-31 | F01 |
| R-NEG-31 | Dados de perícias: Inteligência (Investigação) inv, Inteligência (História) his, Sabedoria (Sobrevivência) sur, Sabedoria (Intuição) ins, Carisma (Persuasão) per, Carisma (Enganação) dec, Carisma (Intimidação) itm. | 5 | F01 |
| R-COM-01 | Gatilho por risco: Baixo — falha; Médio — falha ou supera a CD por menos de 2; Alto — não supera a CD por 5 ou mais. | 6 | F01 |
| R-COM-02 | Gravidade máxima por risco: Baixo Leve, Médio Média, Alto Grave. | 6 | F01 |
| R-COM-03 | Uma complicação ocorre quando o resultado do teste atende ao gatilho do risco do negócio. | 6 | F09 |
| R-COM-04 | Ocorrendo, role um d6 para o tipo de complicação. | 6 | F09 |
| R-COM-05 | Dados da gravidade pelo resultado: leve se igualou ou superou a CD; média se falhou por 4 ou menos; grave se falhou por 5 ou mais. | 6 | F01 |
| R-COM-06 | A gravidade pelo resultado respeita a gravidade máxima do risco. | 6 | F09 |
| R-COM-07 | Um teste bem-sucedido ainda concede seu progresso, mesmo com complicação. | 6 | F09 |
| R-COM-08 | As perdas em porcentagem se referem ao capital do negócio e são pagas pelo fundador ou descontadas na conclusão. | 6 | F09 |
| R-COM-09 | A soma das perdas de um negócio nunca ultrapassa o capital investido nele. | 6 | F09 |
| R-COM-10 | Tabela d6, 1 Calote — Leve: atraso, perde-se 3%; Média: renegocia, 10%; Grave: o devedor some, 50% e o negócio não gera lucro. | 6 | F01 |
| R-COM-11 | Tabela d6, 2 Assalto — Leve: um batedor ronda o banco, perde-se 1 ponto de progresso; Média: resolva um assalto; Grave: um bando organizado ataca, resolva um grande assalto. | 6 | F01 |
| R-COM-12 | Tabela d6, 3 Fiscal — Leve: taxas de 3%; Média: multa de 8%; Grave: multa de 20% e o negócio perde todo o progresso. | 6 | F01 |
| R-COM-13 | Tabela d6, 4 Corrida ao balcão — Leve: boatos custam 3%; Média: perde-se 6% e o próximo teste tem desvantagem; Grave: pânico, 15% e os depósitos não rendem pelos próximos 14 descansos. | 6 | F01 |
| R-COM-14 | Tabela d6, 5 Revolta da equipe — Leve: pague uma folha extra ou perca 1 ponto de progresso; Média: operação tartaruga, 5% e sem teste no próximo descanso; Grave: greve, 10% e sem teste nos próximos 3 descansos. | 6 | F01 |
| R-COM-15 | Tabela d6, 6 Fraude — Leve: moedas falsas, perde-se o valor de uma folha; Média: um funcionário desvia fundos, 10%; Grave: golpe elaborado, 25% e o gerente se torna suspeito. | 6 | F01 |
| R-COM-16 | Calote leve: perde-se 3%; Calote médio: perde-se 10%. | 6 | F09 |
| R-COM-17 | Calote grave: perde-se 50%, e o negócio não gera lucro (continua até o fim — D-36). | 6, D-36 | F09 |
| R-COM-18 | Assalto leve: o negócio perde 1 ponto de progresso. | 6 | F09 |
| R-COM-19 | Assalto médio: resolva um assalto. | 6 | F11 |
| R-COM-20 | Assalto grave: resolva um grande assalto. | 6, D-37 | F11 |
| R-COM-21 | Fiscal leve: 3%; Fiscal médio: 8%. | 6 | F09 |
| R-COM-22 | Fiscal grave: 20%, e o negócio perde todo o progresso. | 6 | F09 |
| R-COM-23 | Corrida ao balcão leve: 3%. | 6 | F09 |
| R-COM-24 | Corrida ao balcão média: 6%, e o próximo teste (só do negócio afetado — D-38) tem desvantagem. | 6, D-38 | F09 |
| R-COM-25 | Corrida ao balcão grave: 15%, e os depósitos não rendem pelos próximos 14 descansos longos. | 6 | F09 |
| R-COM-26 | Revolta leve: pague uma folha extra ou perca 1 ponto de progresso (decisão do mestre). | 6 | F09 |
| R-COM-27 | Revolta média: 5%, e não há teste no próximo descanso longo (todos os negócios — D-38). | 6, D-38 | F09 |
| R-COM-28 | Revolta grave: 10%, e não há teste nos próximos 3 descansos longos (todos os negócios — D-38). | 6, D-38 | F09 |
| R-COM-29 | Fraude leve: perde-se o valor de uma folha. | 6 | F09 |
| R-COM-30 | Fraude média: perde-se 10%. | 6 | F09 |
| R-COM-31 | Fraude grave: 25%, e o gerente se torna suspeito (apenas aviso — D-29). | 6, D-29 | F09 |
| R-COM-32 | "Um grau mais grave" pode ultrapassar a gravidade máxima do risco. | D-39 | F09 |
| R-COM-33 | "Um grau menos grave" aplicado a uma complicação leve a anula. | D-40 | F09 |
| R-COM-34 | Reduções de perda se multiplicam (metade de metade = um quarto). | D-41 | F09 |
| R-COM-35 | Margem = total − CD; igualar a CD conta como "supera por menos de 2" (médio) e "não supera por 5 ou mais" (alto); superar por 5 ou mais = margem ≥ 5. | D-113 | F09 |
| R-MOD-01 | Módulos são independentes, exigem apenas o nível indicado e são instalados uma única vez. | 6 | F10 |
| R-MOD-02 | Salvo indicação contrária, cada módulo pode ser usado uma vez a cada 7 descansos longos. | 6 | F10 |
| R-MOD-03 | Cobradores de Dívidas: contra Calote, nível 1, 600 po, montagem 2. | 6 | F01 |
| R-MOD-04 | Mural dos Procurados: contra Assalto, nível 1, 500 po, montagem 1. | 6 | F01 |
| R-MOD-05 | Salão dos Funcionários: contra Revolta, nível 1, 750 po, montagem 2. | 6 | F01 |
| R-MOD-06 | Corvos Mensageiros: contra Qualquer, nível 1, 500 po, montagem 2; sem limite de usos. | 6 | F01 |
| R-MOD-07 | Contador Juramentado: contra Fiscal, nível 2, 1.200 po, montagem 3. | 6 | F01 |
| R-MOD-08 | Arauto da Praça: contra Corrida, nível 2, 1.000 po, montagem 2. | 6 | F01 |
| R-MOD-09 | Balança da Verdade: contra Fraude, nível 2, 2.000 po, montagem 3; item: Pena de uma esfinge. | 6 | F01 |
| R-MOD-10 | Fundo da Guilda: contra Qualquer, nível 2, 2.500 po, montagem 3; uma vez a cada 15 descansos. | 6 | F01 |
| R-MOD-11 | Selo Dracônico: contra Calote e Fiscal, nível 3, 3.500 po, montagem 4; item: Escama de um dragão adulto. | 6 | F01 |
| R-MOD-12 | Abóbada Entre Planos: contra Assalto, nível 3, 4.000 po, montagem 5; item: Bag of Holding (consumida); sem limite de usos. | 6 | F01 |
| R-MOD-13 | Instalar um módulo é uma obra com custo e descansos longos (coluna Montagem). | 6 | F10 |
| R-MOD-14 | Módulos com item exigido só podem ser instalados com o item. | 6 | F10 |
| R-MOD-15 | Cobradores de Dívidas: reduz a gravidade de um Calote em um grau; um Calote leve é ignorado; não afeta um Calote grave. | 6 | F10 |
| R-MOD-16 | Mural dos Procurados: role novamente um teste de assalto ou ignore um Assalto leve. | 6 | F10 |
| R-MOD-17 | Salão dos Funcionários: ignore uma Revolta da equipe. | 6 | F10 |
| R-MOD-18 | Corvos Mensageiros: o fundador pode testar à distância, com o próprio bônus; sem limite de usos. | 6 | F10 |
| R-MOD-19 | Contador Juramentado: ignore um Fiscal da Coroa. | 6 | F10 |
| R-MOD-20 | Arauto da Praça: ignore uma Corrida ao balcão. | 6 | F10 |
| R-MOD-21 | Balança da Verdade: ignore uma Fraude. | 6 | F10 |
| R-MOD-22 | Fundo da Guilda: uma vez a cada 15 descansos longos, reduza à metade a perda em ouro de qualquer complicação. | 6 | F10 |
| R-MOD-23 | Selo Dracônico: ignore um Calote ou um Fiscal da Coroa. | 6 | F10 |
| R-MOD-24 | Abóbada Entre Planos: a Bag of Holding é consumida; metade do conteúdo do cofre fica fora do plano e os assaltos calculam perdas só sobre o restante; sem limite de usos (com o Mímico: 3/4 — D-45). | 6, D-45 | F10 |
