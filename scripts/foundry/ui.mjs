/**
 * Botões de acesso (D-08, só o mestre): ícone de moedas na barra de controles da cena (ferramenta-botão no
 * grupo "Tokens", formato record do v13/v14) e botão "Casa Bancária" no topo da aba Atores. Ambos abrem a
 * Lista de Bancos.
 *
 *   registerUI() ....... chamar no "init"
 *   TOOL_NAME .......... nome da ferramenta na barra de controles ("casa-bancaria")
 *   openBankList, openBank (reexportados para a API)
 */
import { MODULE_ID } from "./settings.mjs";
import { openBankList } from "./apps/bank-list.mjs";
import { openBank } from "./apps/bank-app.mjs";

export const TOOL_NAME = "casa-bancaria";
export { openBankList, openBank };

function onGetSceneControlButtons(controls) {
  if (!game.user?.isGM) return;
  const group = controls.tokens ?? Object.values(controls)[0];
  if (!group) return;
  group.tools ??= {};
  group.tools[TOOL_NAME] = {
    name: TOOL_NAME,
    title: "CASA_BANCARIA.ui.open",
    icon: "fa-solid fa-coins",
    order: Object.keys(group.tools).length + 100,
    button: true,
    visible: game.user.isGM,
    onChange: () => openBankList()
  };
}

/** Sem cena ativa (canvas não pronto) o v14 ignora os cliques das ferramentas: abrimos direto. */
function onRenderSceneControls(app, element) {
  if (!game.user?.isGM) return;
  const root = element instanceof HTMLElement ? element : app.element;
  const button = root?.querySelector?.(`button[data-tool="${TOOL_NAME}"]`);
  if (!button || button.dataset.cbBound) return;
  button.dataset.cbBound = "1";
  button.classList.add("cb-scene-tool");
  button.addEventListener("click", (event) => {
    if (globalThis.canvas?.ready) return;
    event.preventDefault();
    event.stopPropagation();
    openBankList();
  }, { capture: true });
}

function onRenderActorDirectory(app, element) {
  if (!game.user?.isGM) return;
  const root = element instanceof HTMLElement ? element : app.element;
  const header = root?.querySelector?.(".directory-header");
  if (!header || header.querySelector(".cb-directory-button")) return;
  const row = document.createElement("div");
  row.className = "cb-directory-row action-buttons flexrow";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "cb-directory-button";
  button.innerHTML = `<i class="fa-solid fa-coins" inert></i> <span>${game.i18n.localize("CASA_BANCARIA.title")}</span>`;
  button.addEventListener("click", (event) => {
    event.preventDefault();
    openBankList();
  });
  row.append(button);
  header.prepend(row);
}

/** Registra os ganchos da interface. Chamar no "init". */
export function registerUI() {
  Hooks.on("getSceneControlButtons", onGetSceneControlButtons);
  Hooks.on("renderSceneControls", onRenderSceneControls);
  Hooks.on("renderActorDirectory", onRenderActorDirectory);
  console.log(`${MODULE_ID} | interface registrada`);
}
