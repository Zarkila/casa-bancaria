# A Casa Bancária — módulo Foundry VTT (uso pessoal)

Módulo para Foundry VTT 14 + dnd5e 6.x que implementa as regras de `A Casa Bancaria2.pdf` (escrito pelo usuário).
O usuário é mestre de D&D 5.5, **não programa**, fala português: responda sempre em português simples.

## Para retomar o trabalho, leia nesta ordem
1. `docs/PROGRESSO.md` — fase atual, o que foi feito, próximo passo.
2. `docs/PLANO.md` — plano aprovado, arquitetura e checklist de funcionalidades.
3. `docs/DECISOES.md` — decisões sobre ambiguidades do PDF (não reabrir) e técnicas.
4. `A Casa Bancaria2.pdf` / `docs/regras-pdf.txt` — fonte da verdade das regras.

## Regras de segurança (obrigatórias)
- NUNCA escrever em `~/.local/share/FoundryVTT` (= `~/Foundryvtt Data`). Só ler/copiar (license.json, systems/dnd5e, modules/plutonium).
- Foundry de teste: `node ~/Downloads/FoundryVTT-Linux-14.371/resources/app/main.mjs --dataPath=<tmp> --port=30001`. Nunca porta 30000.
- Não instalar o módulo no Foundry do usuário. Não publicar na lista oficial de pacotes.
- Não inventar regras: ambiguidade nova → decisão razoável registrada em `docs/DECISOES.md` (Fase 3 é autônoma).

## Método
- TDD; regras puras em `scripts/rules` (sem Foundry); `npm test` roda tudo (unit + E2E).
- Sub-agentes implementadores por funcionalidade + revisor independente comparando com o PDF.
- Commit por funcionalidade concluída; atualizar `docs/PROGRESSO.md` e checklist do plano.
- Git author local: `Zarkila <205813487+Zarkila@users.noreply.github.com>`.

## Autoria dos commits
- Não incluir trailers Co-Authored-By ou atribuições ao Claude, Codex ou outras IAs nas mensagens de commit.
- Preservar o autor Git local definido neste documento.

## Autonomia e continuidade
- Decidir detalhes técnicos autonomamente, sem fazer perguntas técnicas ao usuário.
- Consultar o usuário apenas diante de ambiguidades relevantes nas regras do jogo, agrupando todas as dúvidas em uma única mensagem.
- Assumir confiança nos jogadores: segredo pela interface, sem criptografia ou proteção excessiva contra consultas pelo console, conforme D-420.
- Consultar docs/IMPLEMENTADOR.md e docs/REVISOR.md para implementação e revisão.
- Não publicar novas versões sem autorização do usuário.
