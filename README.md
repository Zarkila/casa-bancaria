# A Casa Bancária — manual

Módulo para **Foundry VTT 14** com o sistema **D&D 5e (dnd5e 6.x)**. Ele aplica as regras do suplemento *A Casa Bancária*. O módulo calcula sozinho a renda, os testes de negócio, as complicações, os assaltos, as obras e a folha de pagamento. O mestre só clica em botões, sem macros e sem comandos.

As regras completas estão no arquivo [A Casa Bancaria.pdf](A%20Casa%20Bancaria.pdf).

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

---

## 4. Abrir a Casa Bancária

Só o mestre vê estes botões:

- o **ícone de moedas** na barra de ferramentas da esquerda (controles da cena);
- o botão **Casa Bancária** no topo da aba **Atores**.

Os dois abrem a **Lista de Bancos**. Um mundo pode ter vários bancos, mas cada personagem só pode fundar um.

## 5. Fundar um banco

1. Na Lista de Bancos, clique em **Fundar banco**.
2. Escolha o **personagem fundador**, o **nome do banco** e o **povoado**.
3. Marque **autorização da autoridade local obtida**. Sem ela, o banco não pode ser fundado.
4. Se outros personagens ajudam a pagar, acrescente os **aliados** e quanto cada um paga. A janela mostra o custo (4.000 po) e o ouro de cada ficha.
5. Clique em **Fundar**. O ouro sai das fichas automaticamente.

A obra da fundação leva alguns descansos longos. O banco **abre** quando ela termina.

## 6. A janela do banco

Clique em **Abrir** ao lado do banco. A janela tem abas.

### Resumo
Mostra o nível, o descanso atual, a Segurança (com cada parte explicada), o ouro do fundador no cofre, os depósitos, as dívidas, o espaço do cofre e os **alertas**. Os alertas incluem vagas abertas e suas consequências, lembretes de clientes e a data do dote.

Botões:
- **Avançar descanso longo**: faz tudo o que acontece no fim de um descanso longo (veja a seção 7).
- **Iniciar negócio**.
- **Mostrar resumo no chat**: mostra aos jogadores um resumo sem os valores secretos.
- **Fundador presente**: liga e desliga. Com o fundador longe, o gerente faz os testes.
- **Ampliar nível**: paga a obra do próximo nível.
- **Carta de crédito** (nível 2 ou mais) e **Saque além do saldo** / **Quitar saque** (nível 3).
- **Transferir ouro** entre a ficha e o cofre (também com aliados).
- **Repor depositantes**: paga a dívida com os depositantes depois de um assalto ou pânico.
- **Assalto narrado**: abre a ficha do assalto para jogar a cena (veja a seção 8).
- **Excluir banco** (pede confirmação; o ouro não volta).

### Equipe
Mostra quantos funcionários cada função exige e quantos o banco tem, além da folha de pagamento.
- **Contratar**: um funcionário comum, experiente ou mestre.
- **Contratar extraordinário**: só aparecem os que servem para a função.
- **Funcionário personalizado**: um funcionário criado por você.
- Em cada funcionário: **promover/trocar**, **marcar suspeito** e **remover** (morte, prisão, saída).
- Contratações em andamento aparecem com o botão de cancelar.

### Cofre e Defesas
Mostra a ficha do cofre (material, tamanho, CA, PV, resistências), o que está guardado e o espaço livre.
- **Trocar cofre**: mostra o custo e a capacidade antes de confirmar.
- **Encantamentos**: comprar e ver as vagas.
- **Dano** / **Consertar** o cofre.
- **Guardar gema/objeto** e retirar itens.
- **Defesas**: comprar (mostra o custo e o bônus de Segurança) e remover.

### Negócios
- O catálogo do nível, com risco, capital, CD, progresso, lucro e perícia.
- Marque **em oferta** os negócios que apareceram na história. Marque **desonesto** os que o fundador recusa.
- **Iniciar**: a janela mostra quanto sai dos depósitos, do cofre e da ficha. Se faltar ouro no cofre, deixe marcado **Completar com a ficha**: o que faltar sai da ficha do fundador. Negócios de risco alto ou de nível 3 pedem a sua aprovação.
- Negócios em andamento: barra de progresso, perdas acumuladas e efeitos, com o botão **Cancelar**.
- **Negócio personalizado**: crie seus próprios negócios.

### Clientes
- **Apresentar** um cliente que apareceu na história: o módulo confere as exigências (nível, espaço no cofre) e você **aceita** ou **recusa**.
- Nos clientes atuais: **Saque do baú**, **Data do dote**, **Usar favor** e o botão de saída do cliente.
- **Cliente personalizado**.

### Módulos
Comprar módulos do banco e ver os instalados e a recarga de cada um. Quando um módulo pode ajudar numa complicação, o módulo oferece essa opção na hora.

### Obras
Mostra a fila de obras (nível, cofre, encantamentos, defesas, módulos, contratações) e quantos descansos faltam. As obras podem ser canceladas, sem reembolso, exceto a fundação.

### Histórico
É o livro-razão: cada entrada e saída de ouro, com o descanso e o motivo. Dá para filtrar por tipo.

---

## 7. O descanso longo

Quando o grupo faz um descanso longo, o módulo pergunta ao mestre se o banco deve avançar. Isso pode ser desligado nas configurações do módulo. Também dá para clicar em **Avançar descanso longo** na janela do banco.

O módulo faz, nesta ordem:
1. Avança as **obras** e aplica as que ficaram prontas.
2. Paga a **renda** dos depósitos e dos clientes, a cada 7 descansos.
3. Confere os prazos e os lembretes dos **clientes**.
4. Rola o **d6 de assalto** ao fim de cada ciclo de 7 descansos.
5. Faz o **teste de cada negócio** com a perícia do fundador, lida da ficha, ou com a do gerente. Depois verifica se houve **complicação**, rola o tipo e a gravidade e aplica as perdas. Por fim, conclui os negócios prontos e paga o lucro.

Quando algo precisa de você, abre-se uma janela de **decisão**. Exemplos: usar um módulo contra a complicação, o favor do Diabo, como resolver um assalto, quais gemas foram levadas. Escolha e clique em **Confirmar**. Se fechar a janela, o descanso fica parado. O botão vira **Continuar decisões** / **Interromper descanso**.

Todas as rolagens e resultados vão para o chat, visíveis só para o mestre.

## 8. Assaltos

- **Assalto do d6** (ou de uma complicação): o módulo rola contra a Segurança do banco e calcula as perdas.
- **Assalto narrado**: quando os ladrões entram de verdade na história, abra **Assalto narrado** para ver a ficha do cofre e das defesas. No fim, informe **quanto foi levado**. Se os personagens recuperarem o ouro, use **Recuperar ouro**.

## 9. Conteúdo personalizado

Você pode criar negócios, clientes e funcionários próprios nas abas correspondentes. Eles ficam salvos no mundo e funcionam com as mesmas regras.

## 10. Onde ficam os dados

Os bancos ficam guardados **no próprio mundo**, numa configuração do módulo. O módulo não altera as fichas, a não ser o **ouro**, quando você paga ou recebe algo. Desativar o módulo não apaga nada. Reative quando quiser.

## 11. Limitações conhecidas

- Excluir um banco não devolve o ouro gasto.
- O módulo está só em português.
- Os dados dos bancos ficam numa configuração do mundo. Um jogador que saiba usar o console do navegador poderia lê-los.
- Se dois mestres mexerem no mesmo banco ao mesmo tempo, vale a última alteração salva.
