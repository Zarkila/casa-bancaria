# A Casa Bancária — manual

Módulo para **Foundry VTT 14** com o sistema **D&D 5e (dnd5e 6.x)**. Ele aplica as regras do suplemento *A Casa Bancária*. O módulo calcula sozinho a renda, os testes de negócio, as complicações, os assaltos, as obras e a folha de pagamento. O mestre só clica em botões, sem macros e sem comandos.

As regras completas estão no arquivo [A Casa Bancaria2.pdf](../A%20Casa%20Bancaria2.pdf). Essa é a versão das regras usada a partir do módulo 1.1. As mudanças de cada versão estão em [CHANGELOG.md](../CHANGELOG.md).

---

## 1. Instalar

1. Abra o Foundry e vá na tela inicial (**Configuração**). Abra a aba **Módulos complementares** (*Add-on Modules*).
2. Clique em **Instalar módulo** (*Install Module*).
3. No campo **URL do manifesto** (*Manifest URL*), na parte de baixo da janela, cole:

   ```
   https://github.com/Zarkila/casa-bancaria/releases/latest/download/module.json
   ```

4. Clique em **Instalar**. O módulo aparece na lista como **A Casa Bancária**.

## 2. Ativar no mundo

1. Entre no seu mundo de D&D 5e como mestre.
2. Abra **Configurações do jogo → Gerenciar módulos**.
3. Marque **A Casa Bancária** e clique em **Salvar módulos**. O Foundry recarrega a página.

O módulo funciona junto com o Plutonium e o dnd5e, sem precisar de outros módulos.

## 3. Atualizar

Quando sair uma versão nova, vá na tela inicial do Foundry e abra **Módulos complementares**. Depois, clique em **Buscar atualizações** (*Check for Updates*) e em **Atualizar** ao lado de *A Casa Bancária*. Os bancos do seu mundo continuam salvos, porque ficam guardados no mundo e não no módulo.

**Da versão 1.0 para a 1.1.** Ao abrir o mundo como mestre, o módulo guarda uma **cópia de segurança** dos bancos no mundo antes de atualizá-los. Se algum banco tiver dados inválidos, ele fica como estava e o mestre recebe um aviso.

- A arca agora guarda até 3.000 po em depósitos. Se havia depósitos da cidade esperando espaço, eles entram até o valor previsto para o nível do banco e dentro do espaço livre.
- Nos níveis 2 e 3, um cofre de carvalho menor dá lugar ao carvalho incluso no nível. Se o material for outro e o cofre for menor, o banco recebe o crédito do carvalho.
- A marca manual de suspeito da versão 1.0 sai da ficha da equipe. As marcas novas vêm dos **casos** (seção 8).

---

## 4. Abrir a Casa Bancária

O mestre vê estes botões:

- o **ícone de moedas** na barra de ferramentas da esquerda (controles da cena);
- o botão **Casa Bancária** no topo da aba **Atores**.

Os dois abrem a **Lista de Bancos**. Um mundo pode ter vários bancos, mas cada personagem só pode fundar um.

### Jogadores donos de banco

O jogador que é **dono da ficha do fundador** também vê o botão **Casa Bancária** na aba Atores e na barra da esquerda. Se ele tiver um banco, a janela abre direto. Se tiver mais de um, pode escolher entre os bancos dos personagens dele.

- O jogador pode contratar, comprar melhorias, iniciar negócios em oferta e transferir ouro com as próprias fichas. O mestre ativo recebe o pedido, e o jogador recebe a confirmação ou o motivo da recusa. Sem mestre conectado, o jogador ainda pode consultar o banco e mostrar o resumo no chat.
- O dono pode consultar o **Oráculo** e escolher quem a **Sentinela** vigia. A resposta específica do Oráculo aparece na aba **Casos**.
- O mestre apresenta clientes, oferece e aprova negócios, escolhe suspeitos e culpado e usa a aba **Mestre**. O dono pode aceitar uma oferta de cliente que apareça na janela do descanso. Também cabe a ele confirmar o item exigido por um módulo ou a condição narrativa de uma contratação.
- **Pedir descanso longo ao Mestre**: o mestre recebe o pedido e confirma. A janela abre para os dois. O jogador pode clicar em **Rolar** nos dados públicos e escolher módulos e favores. Se acrescentar bônus, vantagem ou desvantagem, clique em **Enviar ajustes ao Mestre**. O mestre revisa e clica em **Confirmar e rolar**. O mestre confirma e envia o resumo ao chat.
- Os dados secretos e a escolha do culpado ficam na visão do mestre. Pistas e revelações do caso aparecem para o jogador conforme as regras.

## 5. Fundar um banco

1. Na Lista de Bancos, clique em **Fundar banco**.
2. Escolha o **personagem fundador**, o **nome do banco** e o **povoado**.
3. Marque **autorização da autoridade local obtida**. Sem ela, o banco não pode ser fundado.
4. Se outros personagens ajudam a pagar, acrescente os **aliados** e quanto cada um paga. A janela mostra o custo (4.000 po) e o ouro de cada ficha.
5. Clique em **Fundar**. O ouro sai das fichas automaticamente.

A obra da fundação leva **5 descansos longos**. Quando ela termina, o banco abre no nível 1, **Casa de Câmbio**.

## 6. A janela do banco

Clique em **Abrir** ao lado do banco. A janela tem abas.

### Resumo
Mostra o nível, o descanso atual, a Segurança (com cada parte explicada), o ouro do fundador no cofre, os depósitos, as dívidas, o espaço do cofre e os **alertas**. Os alertas incluem vagas abertas e suas consequências, lembretes de clientes e a data do dote.

Botões:
- **Avançar descanso longo**: abre a janela do descanso (veja a seção 7).
- Selo **⚑ bônus manuais ativos** (leva à aba Mestre) e lembrete do **crédito do cofre**, quando houver.
- **Iniciar negócio**.
- **Mostrar resumo no chat**: mostra aos jogadores um resumo sem os valores secretos.
- **Fundador presente** indica quem conduz o negócio. Com o fundador longe, o gerente faz os testes, a menos que o banco tenha **Corvos Mensageiros** para o fundador testar à distância.
- **Ampliar nível**: paga a obra do próximo nível.
- **Carta de crédito** (nível 2 ou mais) e **Saque além do saldo** / **Quitar saque** (nível 3).
- **Transferir ouro** entre a ficha e o cofre (também com aliados).
- **Repor depositantes** paga a dívida criada por perdas em assaltos ou negócios.
- **Assalto narrado**: abre a ficha do assalto para jogar a cena (veja a seção 9).
- **Excluir banco** (pede confirmação; o ouro não volta).

### Equipe
Mostra quantos funcionários cada função exige e quantos o banco tem, além da folha de pagamento.
- **Contratar**: um funcionário comum, experiente ou mestre.
- **Contratar extraordinário**: só aparecem os que servem para a função.
- **Funcionário personalizado**: um funcionário criado por você.
- Use **Editar nome** para nomear funcionários comuns, incluindo os que ainda estão sendo contratados. A equipe também tem opções de promoção e remoção. Suspeitos aparecem marcados quando há um caso aberto.
- Cartões do **Investigador** (bônus e o que ele faz) e da **Taxa de renda** (cada parcela e o teto atual, que começa em 8%).
- Contratações em andamento aparecem com o botão de cancelar.

### Cofre e Defesas
Mostra a ficha do cofre (material, tamanho, CA, PV, resistências), o que está guardado e o espaço livre.
- **Trocar cofre**: mostra o custo, o tipo de troca (ampliar mantém os encantamentos) e o **crédito do cofre de carvalho** do nível, que abate do preço.
- **Aceitar o carvalho do nível**: o cofre de carvalho que vem incluído ao subir de nível.
- **Encantamentos**: comprar e ver as vagas.
- **Dano** / **Consertar** o cofre.
- **Guardar gema/objeto** e retirar itens.
- **Defesas**: comprar (mostra o custo e o bônus de Segurança) e remover.
- Uma defesa inutilizada por complicação mostra o botão **Reparar defesa**.

### Negócios
- O catálogo do nível, com risco, capital, CD, progresso, lucro e o teste no formato **Atributo (Perícia)**, por exemplo "Inteligência (Intimidação)".
- Marque **em oferta** os negócios que apareceram na história. Marque **desonesto** os que o fundador recusa.
- **Iniciar**: a janela mostra quanto sai dos depósitos, do cofre e da ficha. Se faltar ouro no cofre, deixe marcado **Completar com a ficha**: o que faltar sai da ficha do fundador. Negócios de risco alto ou de nível 3 pedem a sua aprovação.
- Negócios em andamento: barra de progresso, perdas acumuladas e efeitos, com o botão **Cancelar**.
- **Negócio personalizado**: crie seus próprios negócios. Escolha qualquer uma das 18 perícias e o atributo que quiser (por exemplo, Intimidação com Inteligência); a rolagem usa esse atributo.
- Nos negócios personalizados: **✎ Editar** e **🗑 Excluir**. Excluir pede confirmação; se o negócio estiver em andamento em algum banco, aparece um segundo aviso. Quem está em andamento continua até o fim com os dados que já tinha. Os negócios do livro não podem ser excluídos.

### Clientes
- **Apresentar** um cliente que apareceu na história: o módulo confere as exigências (nível, espaço no cofre) e você **aceita** ou **recusa**.
- O limite de clientes é 1, 2 ou 3 conforme o nível, com mais uma vaga se houver **Sala de Audiências**. O Arquimago ocupa uma vaga de cliente. O encantamento que ele concede fica fora do limite de encantamentos do cofre.
- Cada cliente mostra a renda base e a renda extra do tesoureiro.
- **Corretor de Clientes**: se o banco tem esse módulo, sorteia um cliente do nível que você escolher.
- Nos clientes atuais: **Saque do baú**, **Data do dote**, **Preparar favor** e o botão de saída do cliente. Um favor preparado entra no próximo teste ou evento em que se aplica e só então gasta o uso.
- **Cliente personalizado**.

### Módulos
Comprar módulos do banco e ver os instalados e a recarga de cada um. Quando um módulo pode ajudar numa complicação, o módulo oferece essa opção na hora.

### Obras
Mostra a fila de obras (nível, cofre, encantamentos, defesas, módulos, contratações) e quantos descansos faltam. As obras podem ser canceladas, sem reembolso, exceto a fundação.

### Casos
A aba **Casos** mostra os casos abertos e encerrados, os suspeitos restantes, os descartados e a data do próximo eco. Na visão do mestre, os dados secretos aparecem com a indicação **Só você vê**.

Botões de cada caso:
- **Investigar**: o fundador testa Inteligência (Investigação) ou Sabedoria (Intuição) contra a CD do nível. O bônus é lido da ficha. Dá para usar a **Sala de Interrogatórios** (vantagem, 1 vez a cada 7 descansos).
- **Acusar**: o dono escolhe o suspeito. O acusado sai do banco e há uma Revolta da equipe leve.
- **Oráculo**, **Doppelgänger** e **Vigiar (Sentinela)**, se o banco tiver esses funcionários.
- **Prender culpado** aparece para o dono quando a investigação revela o culpado. Se o culpado fugiu, o dono pode registrar a recaptura em aventura com confirmação do mestre. **Informar perda** e **Encerrar caso** ficam com o mestre.
- **Preparar o próximo descanso**: escolhas que valem no próximo descanso (vantagem da Esfinge, da guilda, favor da doca, investigação do fundador e Sala de Interrogatórios).

### Mestre
Ferramentas só do mestre, que **não mexem nas fichas** dos personagens:
- **Bônus do Mestre**: bônus fixo (positivo ou negativo) e/ou vantagem ou desvantagem na **Segurança**, nos **testes de negócio** ou na **investigação**. Cada um tem nome, pode ser ligado, desligado, editado e removido. Quando há algum ativo, o Resumo mostra o selo **⚑ N bônus manuais ativos**, e as rolagens mostram a linha **⚑ Bônus manuais do Mestre aplicados**.
- **Ajustar depósitos**: para os depósitos da cidade, o ouro do fundador, cada cliente e cada gema ou objeto. Digite o valor e clique em **+** ou **−**. Cada ajuste fica no **histórico** com data, valor, antes → depois e quem fez.
- **Alterar teto** ajusta o máximo da renda dos depósitos da cidade. O padrão é 8%. A renda extra dos clientes especiais continua limitada a três pontos percentuais.

### Histórico
O livro-razão mostra as entradas e saídas de ouro e permite filtrar por tipo. O motivo anotado pelo mestre em um ajuste manual fica na visão dele.

---

## 7. O descanso longo

Quando o fundador faz um descanso longo pela ficha, o módulo pergunta ao mestre se o banco deve avançar. Esse aviso pode ser desligado nas configurações do módulo. Na janela do banco, o mestre pode clicar em **Avançar descanso longo**, e o jogador dono pode pedir a confirmação do mestre.

Abre-se a **janela do descanso**, que guia você passo a passo. **Nada rola sozinho**: cada rolagem mostra antes o que vai ser rolado (bônus, CD e a tabela inteira, quando houver) e espera você clicar em **Rolar**. Nos testes de d20, os efeitos obrigatórios aparecem no cartão. Você pode acrescentar **vantagem**, **desvantagem** e um **bônus**, com motivo opcional. Se o jogador propuser ajustes, o mestre confirma antes de rolar. Vantagem e desvantagem juntas resultam em uma rolagem normal. Depois de rolar, a janela mostra o dado, o total, a CD, sucesso ou falha, a **linha da tabela destacada** e o efeito aplicado.

O módulo faz, nesta ordem:
1. Avança as **obras** e aplica as que ficaram prontas.
2. Paga a **renda** dos depósitos e dos clientes, a cada 7 descansos.
3. Confere os prazos e os lembretes dos **clientes**.
4. Rola o **d6 de assalto** ao fim de cada ciclo de 7 descansos.
5. Cuida dos **casos**: a cada 3 descansos com um caso aberto, rola o d6 secreto do **eco**.
6. Faz o **teste de cada negócio** com o bônus do gerente ou do fundador, conforme a escolha no cartão. O fundador pode testar se estiver presente ou à distância com os **Corvos Mensageiros**. Só numa **falha** pode haver **complicação**: o d8 escolhe o tipo, e a margem da falha decide a gravidade (falha por 1–2 leve, 3–4 média, 5+ grave, limitada pelo risco do negócio). Por fim, conclui os negócios prontos e paga o lucro.
7. Faz a **investigação** do fundador (se você preparou) e a do **investigador**.

Quando um módulo ou favor pode ajudar, o dono pode escolher **dentro da janela**. O mestre pode responder se o jogador estiver ausente. O mestre escolhe os suspeitos e decide se um assalto vira cena. As rolagens e escolhas secretas aparecem só para o mestre.

No fim, a janela mostra um **resumo** do que mudou (ouro, depósitos, progresso, casos e suspeitos, vagas abertas). Clique em **Confirmar e enviar ao chat** para postar um cartão visível ao mestre ou em **Fechar sem enviar**. Se fechar antes da primeira gravação, o descanso começa de novo mais tarde. Se já houver uma decisão gravada, o botão **Continuar descanso** retoma a partir dela. Uma rolagem feita depois da última gravação será refeita.

## 8. Suspeitos e casos

Algumas complicações indicam **suspeitos**. O mestre escolhe os funcionários conforme a complicação e o nível do banco. No nível 1 são dois, ou todos se a equipe for menor. O d6 secreto determina o próximo passo. Em 1 ou 2, o caso começa sem culpado. Em 3 a 6, o mestre escolhe um suspeito elegível, se houver. O Diabo contratual e o Vampiro banqueiro podem ser suspeitos, mas nunca culpados. Investigadores ficam fora da lista de suspeitos. Os suspeitos continuam trabalhando normalmente. Se um suspeito se ofender, ele cobra o próprio salário para ficar.

A partir daí:
- a cada 3 descansos pode haver um **eco** (pequeno desvio, clima ruim, um suspeito pede demissão, uma pista…);
- cada **investigação** bem-sucedida faz você revelar um suspeito inocente; quando resta um só, o sucesso revela a verdade. Uma falha por 5 ou mais pode fazer o culpado fugir;
- **acusar** tira o acusado do banco;
- com o **culpado preso**, o fundador recupera metade da perda.

## 9. Assaltos

- **Assalto do d6** (ou de uma complicação). O teste usa 1d20 + Segurança contra a CD do nível. Em um grande assalto, a CD aumenta em 2 e qualquer falha tem uma perda base de 25% do cofre, sujeita às proteções e reduções aplicáveis.
- **Assalto narrado**: quando os ladrões entram de verdade na história, abra **Assalto narrado** para ver a ficha do cofre e das defesas. No fim, informe **quanto foi levado**. O **Histórico** mostra o total de moedas roubadas do fundador, da cidade e dos clientes. Se os personagens recuperarem o ouro, use **Recuperar ouro**.

## 10. Conteúdo personalizado

Você pode criar negócios, clientes e funcionários próprios nas abas correspondentes. Eles ficam salvos no mundo e funcionam com as mesmas regras.

## 11. Onde ficam os dados

Os bancos ficam guardados **no próprio mundo**, numa configuração do módulo. A cópia anterior à migração também fica no mundo. Na ficha do personagem, pagamentos e transferências movimentam moedas, e a emissão de carta de crédito cria um item na ficha do fundador. Desativar o módulo preserva os bancos salvos.

**Segredos do mestre.** Os resultados secretos dos dados, a escolha do culpado, os detalhes das decisões pendentes e o plano do próximo descanso ficam na visão do mestre. O jogador acompanha os efeitos públicos e pode pedir a retomada de um descanso parado.

## 12. Limitações conhecidas

- Excluir um banco não devolve o ouro gasto.
- O módulo está só em português.
- Os dados dos bancos ficam numa configuração do mundo que chega a todos os navegadores: um jogador que saiba usar o console do navegador consegue lê-los, inclusive os segredos. As telas dos jogadores não mostram nada secreto.
- A versão 1.0 não abre bancos que já passaram para o formato da 1.1. Os bancos continuam guardados e voltam a aparecer ao reinstalar a 1.1.
- Se dois mestres mexerem no mesmo banco ao mesmo tempo, vale a última alteração salva.
