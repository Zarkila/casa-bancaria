# A Casa Bancária — módulo Foundry VTT (uso pessoal)

Módulo para Foundry VTT 14 + dnd5e 6.x que implementa as regras de `A Casa Bancaria.pdf` (escrito pelo usuário).
O usuário é mestre de D&D 5.5, **não programa**, fala português: responda sempre em português simples.

## Para retomar o trabalho, leia nesta ordem
1. `docs/PROGRESSO.md` — fase atual, o que foi feito, próximo passo.
2. `docs/PLANO.md` — plano aprovado, arquitetura e checklist de funcionalidades.
3. `docs/DECISOES.md` — decisões sobre ambiguidades do PDF (não reabrir) e técnicas.
4. `A Casa Bancaria.pdf` / `docs/regras-pdf.txt` — fonte da verdade das regras.

## Regras de segurança (obrigatórias)
- NUNCA escrever em `~/.local/share/FoundryVTT` (= `~/Foundryvtt Data`). Só ler/copiar (license.json, systems/dnd5e, modules/plutonium).
- Foundry de teste: `node ~/Downloads/FoundryVTT-Linux-14.371/resources/app/main.mjs --dataPath=<tmp> --port=30001`. Nunca porta 30000.
- Não instalar o módulo no Foundry do usuário. Não publicar na lista oficial de pacotes.
- Não inventar regras: ambiguidade nova → decisão razoável registrada em `docs/DECISOES.md` (Fase 3 é autônoma).

## Método
- TDD; regras puras em `src/rules` (sem Foundry); `npm test` roda tudo (unit + E2E).
- Sub-agentes implementadores por funcionalidade + revisor independente comparando com o PDF.
- Commit por funcionalidade concluída; atualizar `docs/PROGRESSO.md` e checklist do plano.
- Git author local: `Zarkila <205813487+Zarkila@users.noreply.github.com>`.
