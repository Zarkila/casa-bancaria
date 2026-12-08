# Fase 1 — Investigação e perguntas

Estado: **respondido** — "ok para todas" (2026-12-08). Ver docs/DECISOES.md.

## Ambiente encontrado (somente leitura, nada foi alterado)

| Item | Encontrado |
|---|---|
| Foundry VTT | 14.371 (build 14), em `~/Downloads/FoundryVTT-Linux-14.371/` |
| Pasta de dados real | `~/.local/share/FoundryVTT` (`~/Foundryvtt Data` é um atalho para ela). Porta 30000 |
| Sistema dnd5e | 6.1.2 (mundos usam 6.0.6 e 6.1.2) |
| Plutonium | 2.20.7.v14 |
| Foundry exige Node | >=24.22.3 <25 ou >=26.13.1 <27 |
| Node.js / npm | **não instalados** (pacote `nodejs` 26.14 disponível no pacman) |
| git | 2.56.1 instalado, sem nome/e-mail configurados |
| GitHub CLI (`gh`) | **não instalado** |
| zip | **não instalado** (necessário para empacotar o módulo localmente) |
| Navegador p/ testes | Firefox 161 do sistema; Playwright baixa o próprio Chromium em `~/.cache` |

Plano de teste do Foundry: rodar `node main.mjs --dataPath=<pasta temporária> --port=30001` (sem abrir a janela),
copiando para a pasta temporária: `license.json`, o sistema dnd5e e (se aprovado) o Plutonium. Originais intactos.

## Perguntas

Respostas do usuário: todas as sugestões aceitas.

### A. Preparação
1. Instalar Node.js, npm, GitHub CLI e zip: `sudo pacman -S --needed nodejs npm github-cli zip`. Padrão: usuário roda.
2. Login no GitHub: `gh auth login` (GitHub.com → HTTPS → Yes → Login with a web browser) e depois `gh auth setup-git`.
3. Nome do repositório: padrão `casa-bancaria` (id do módulo `casa-bancaria`, título "A Casa Bancária").
4. Nome/e-mail nos commits (repo público): padrão = nome de usuário do GitHub + e-mail "noreply" do GitHub.
5. Foundry fechado durante a Fase 3? Padrão: sim, por precaução com a licença.
6. Copiar dnd5e e Plutonium para a pasta de teste (só cópia)? Padrão: sim.
7. Versões: mínimo Foundry 14 / verificado 14.371; dnd5e mínimo 6.0.6 / verificado 6.1.2.

### B. Interface
8. Abrir pela barra de ferramentas da esquerda (ícone de moedas) + botão na aba Atores. Padrão: sim.
9. Janela com abas: Resumo, Equipe, Cofre e Defesas, Negócios, Clientes, Módulos, Obras, Histórico. Padrão: sim.
10. Só o mestre vê; botão "mostrar resumo no chat". Padrão: sim.
11. Rolagens automáticas com dados do Foundry, sussurradas ao mestre. Padrão: sim.
12. Tudo em português, sem tradução. Padrão: sim.

### C. Tempo e ouro
13. Descanso longo: automático quando a ficha do fundador descansa (com confirmação) + botão manual. Padrão: os dois.
14. Vários bancos no mesmo mundo (um por personagem). Padrão: sim.
15. Saldo do fundador = ouro dele dentro do cofre (registrado no módulo); botões para transferir de/para a ficha; aliados podem contribuir. Padrão: sim.
16. Gemas e objetos: lista nome + valor em po, contam na capacidade. Relíquia sob custódia conta 0. Padrão: sim.
17. Arredondamento: para o po inteiro mais próximo. Padrão: sim.
18. Cofre cheio: depósitos da cidade/clientes têm prioridade; ouro do fundador que não cabe (ex.: lucro) vai para a ficha dele com aviso. Padrão: sim. (Obs.: no nível 1 a arca de 2.000 po fica cheia só com os depósitos.)
19. Obras (nível, cofre, encantamentos, defesas, módulos, contratações) andam todas ao mesmo tempo. Padrão: sim.
20. Renda, d6 de assalto aleatório e recargas "a cada 7 descansos" contam a partir da abertura, no mesmo momento. Padrão: sim.
21. Saque do Grande Banco (até 3.000 po) é quitado com lucros de negócios e com a renda dos depósitos. Padrão: sim.

### D. Equipe
22. Pode contratar funcionários extras além dos exigidos (ex.: tesoureiro no nível 1)? Padrão: sim.
23. Guardas: Segurança = bônus da categoria mais baixa (não soma por guarda). Padrão: sim.
24. Extraordinários sempre dão a vantagem deles; a regra "categoria mais baixa" vale só entre os normais. Padrão: sim.
25. Esqueletos vigias: +1 por esqueleto (cada um ocupa uma vaga). Padrão: sim.
26. Promoção a Experiente/Mestre: o Comum segue trabalhando até o novo chegar. Padrão: sim.
27. Modron como tesoureiro: renda de 5%. Padrão: sim.
28. Esfinge recusa negócios desonestos: só "Mercadoria sem procedência"; mestre pode marcar outros. Padrão: sim.
29. "Gerente se torna suspeito" (Fraude grave): só um aviso na ficha do gerente. Padrão: sim.
30. Contratados por ampliação de nível chegam quando a obra termina. Padrão: sim.
31. Funcionários/negócios/clientes personalizados criados pelo mestre. Padrão: sim.

### E. Negócios e complicações
32. Fundador presente: o módulo rola a perícia da ficha do fundador. Padrão: sim.
33. Com 2 negócios (nível 3), a folha é paga ao iniciar cada um. Padrão: sim.
34. Folha não paga: o negócio não começa e ocorre Revolta média nos negócios em andamento. Padrão: sim.
35. Perdas: descontadas na conclusão, com opção de pagar na hora. Padrão: sim.
36. Calote grave: o negócio continua até o fim, sem lucro. Padrão: sim.
37. "Grande assalto": mesma rolagem, perdas 20% (falha) e 50% (falha por 5+). Padrão: sim.
38. Revolta média/grave (sem teste) afeta todos os negócios; Corrida média (desvantagem) só o negócio da complicação. Padrão: sim.
39. "Um grau mais grave" pode ultrapassar a gravidade máxima do risco. Padrão: sim.
40. "Um grau menos grave" em uma leve = ignorada. Padrão: sim.
41. Reduções de perda se multiplicam (metade de metade = um quarto). Padrão: sim.
42. Negócios de níveis inferiores podem ser feitos em banco de nível maior. Padrão: sim.
43. Diabo recusado: o negócio é cancelado e o capital volta, menos as perdas, sem lucro; vaga de gerente aberta. Padrão: sim.
44. Catálogo mostra todos os negócios do nível; o mestre escolhe. Padrão: sim.

### F. Cofre, assaltos e depósitos
45. Mímico (1/4) + Abóbada (1/2) somam: 3/4 protegido. Padrão: sim.
46. Capital com parte do fundador e parte dos depósitos: perdas divididas na proporção. Padrão: sim.
47. Limite de Segurança +10 vale para tudo, inclusive o +3 do Mendigo. Padrão: sim.
48. Assalto narrado: ficha da cena (obstáculos, CDs, CA/PV/resistências) + valor levado digitado pelo mestre; botão de recuperar ouro. Padrão: sim.

### G. Clientes especiais
49. Renda do cliente proporcional à parte que está no cofre. Tesoureiro não altera a renda fixa do cliente. Padrão: sim.
50. Particularidades narrativas (baú sacado, dote, dívida em favores, crime contra a Coroa, dragão em dobro) viram lembretes + botões. Padrão: sim.
51. Encantamento grátis do Arquimago é escolhido pelo fundador e some quando o cliente sai. Padrão: sim.
