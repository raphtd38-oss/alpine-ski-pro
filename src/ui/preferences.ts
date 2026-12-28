import {
  actions,
  keys,
  normalizeControls,
  type Action,
} from "../game/bindings";
import {
  normalizeGraphics,
  qualities,
  rates,
  scales,
  shadows,
} from "../game/graphics";
import { writeSettings } from "../game/settings";
import type { Quality } from "../game/types";
import type { Settings } from "./ui";
import { translator } from "./i18n";

const tiers = ["Faible", "Moyenne", "Élevée", "Ultra"];
const select = (
  name: string,
  label: string,
  values: readonly (string | number)[],
  chosen: string | number,
  labels: string[] = values.map(String),
) =>
  `<label>${label}<select name="${name}">${values.map((v, i) => `<option value="${v}" ${chosen === v ? "selected" : ""}>${labels[i]}</option>`).join("")}</select></label>`;

export function graphicsMenu(s: Settings) {
  const t = translator(s.language),
    g = s.graphics;
  const tier = (key: string, label: string, q: Quality = s.quality) =>
    select(key, t(label), qualities, q, tiers.map(t));
  return (
    select(
      "quality",
      t("Qualité graphique"),
      ["minimum", ...qualities, "custom"],
      g?.preset ?? s.quality,
      ["Très faible", ...tiers, "Personnalisé"].map(t),
    ) +
    select("limit", t("Limite d’images/s"), rates, s.fpsLimit ?? 0, [
      t("Libre"),
      ...rates.slice(1).map(String),
    ]) +
    `<div id="asp-custom" ${g?.preset === "custom" ? "" : "hidden"}>
      ${tier("base", "Qualité de base")}${select(
        "scale",
        t("Échelle de rendu"),
        scales,
        g?.scale ?? 100,
        scales.map((n) => n + " %"),
      )}
      ${select("shadows", t("Ombres"), shadows, g?.shadows ?? 2048)}
      ${tier("snow", "Neige", g?.snow)}${tier("vegetation", "Forêt", g?.vegetation)}${tier("detail", "Détail des arbres et textures", g?.detail)}
      <label class="asp-toggle">${t("Anticrénelage")}<input type="checkbox" name="aa" ${g?.aa === false ? "" : "checked"}></label>
    </div>`
  );
}
export function readGraphics(s: Settings, data: FormData) {
  const preset = data.get("quality");
  s.fpsLimit = Number(data.get("limit"));
  const tier = (id: string) => data.get(id) as Quality;
  s.quality =
    preset === "custom"
      ? tier("base")
      : preset === "minimum"
        ? "low"
        : tier("quality");
  s.graphics = normalizeGraphics(
    preset === "custom"
      ? {
          preset,
          aa: data.has("aa"),
          scale: Number(data.get("scale")),
          shadows: Number(data.get("shadows")),
          snow: tier("snow"),
          vegetation: tier("vegetation"),
          detail: tier("detail"),
        }
      : preset === "minimum"
        ? { preset }
        : undefined,
  );
}
export async function desktopMenu(container: HTMLElement, s: Settings) {
  const api = window.desktop;
  if (!api) return;
  const t = translator(s.language),
    { mode, size, sizes } = await api.display();
  container.insertAdjacentHTML(
    "beforeend",
    `<h2 class="asp-subtitle">${t("Écran")}</h2><form class="asp-form">
    ${select("mode", t("Écran"), ["windowed", "borderless", "fullscreen"], mode, ["Fenêtré", "Sans bordure", "Plein écran"].map(t))}
    ${select("size", t("Taille de la fenêtre"), sizes, size)}
    <button class="asp-secondary">${t("Appliquer")}</button><output role="status"></output></form>`,
  );
  const form = container.querySelector("form")!;
  const update = () => {
    form.querySelector<HTMLSelectElement>(
      "[name=size]",
    )!.parentElement!.hidden =
      form.querySelector<HTMLSelectElement>("[name=mode]")!.value !==
      "windowed";
  };
  form.onchange = update;
  update();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const data = new FormData(form);
    try {
      if (
        await api.apply({
          mode: String(data.get("mode")),
          size: String(data.get("size")),
        })
      )
        return;
    } catch {}
    form.querySelector("output")!.textContent = t("Stockage indisponible");
  };
}
const labels: Record<Action, string> = {
  left: "Tourner à gauche",
  right: "Tourner à droite",
  tuck: "Schuss",
  brake: "Freiner",
  jump: "Impulsion",
  camera: "Caméra",
  guide: "Trajectoire",
  restart: "Recommencer",
  pause: "Pause",
  start: "Départ",
};
export function controlMenu(
  container: HTMLElement,
  s: Settings,
  abort: AbortController,
) {
  const t = translator(s.language);
  const c = normalizeControls(s.controls);
  const label = (a: Action) => c.bindings[a] ?? keys[a].join(" / ");
  const slider = (
    key: "sensitivity" | "deadZone",
    name: string,
    min: number,
    max: number,
  ) => `<label>${t(name)}
    <output>${c[key]} %</output><input type="range" name="${key}" min="${min}" max="${max}" value="${c[key]}"></label>`;
  container.innerHTML = `<form class="asp-form asp-control">
  <fieldset><legend>${t("Régler le clavier")}</legend>${actions.map((a) => `<label class="asp-toggle">${t(labels[a])}<button type="button" data-action="${a}">${label(a)}</button></label>`).join("")}</fieldset>
  <fieldset><legend>${t("Direction")}</legend>
    ${select("steering", t("Direction"), ["keys", "mouse"], s.steering ?? "keys", [t("Clavier et manette"), t("Souris")])}
    ${select("edge", t("Prise de carre"), ["racer", "player", "manual"], s.edge ?? "racer", [t("Dosée"), t("Directe"), t("Manuelle sans anticipation")])}
    ${slider("sensitivity", "Sensibilité", 50, 200)}${slider("deadZone", "Zone morte", 0, 40)}
    <small>${t("Appuyez sur un bouton pour connecter la manette.")}</small><output id="asp-pad"></output>
    <button class="asp-primary">${t("Enregistrer")}</button><button type="reset" class="asp-secondary">${t("Réinitialiser")}</button>
    <output role="status" id="asp-controls-status"></output>
  </fieldset></form>`;
  const form = container.querySelector("form")!;
  const status = form.querySelector("#asp-controls-status")!;
  const device = () => {
    const pad = Array.from(navigator.getGamepads?.() ?? []).find(
      (p) => p?.connected && p.mapping === "standard",
    );
    form.querySelector("#asp-pad")!.textContent = pad
      ? t("Manette connectée") + " · " + pad.id
      : t("Aucune manette");
  };
  for (const name of ["gamepadconnected", "gamepaddisconnected"])
    window.addEventListener(name, device, { signal: abort.signal });
  device();
  form.querySelectorAll<HTMLInputElement>("input[type=range]").forEach(
    (el) =>
      (el.oninput = () => {
        el.previousElementSibling!.textContent = el.value + " %";
      }),
  );
  form.querySelectorAll<HTMLButtonElement>("[data-action]").forEach((b) => {
    const action = b.dataset.action as Action;
    b.onclick = () => {
      b.textContent = t("Appuyez sur une touche");
      b.onblur = () => {
        b.onkeydown = null;
        b.textContent = label(action);
      };
      b.onkeydown = (e) => {
        if (e.code === "Tab") return;
        e.preventDefault();
        e.stopPropagation();
        const draft = normalizeControls({
          ...c,
          bindings: { ...c.bindings, [action]: e.code },
        });
        if (!draft.bindings[action])
          status.textContent = t("Touche réservée ou déjà utilisée");
        else {
          c.bindings = draft.bindings;
          status.textContent = "";
        }
        b.blur();
      };
    };
  });
  form.onreset = (e) => {
    e.preventDefault();
    s.controls = normalizeControls();
    s.steering = "keys";
    s.edge = "racer";
    const ok = writeSettings(s);
    Object.assign(c, s.controls);
    form
      .querySelectorAll<HTMLButtonElement>("[data-action]")
      .forEach((b) => (b.textContent = label(b.dataset.action as Action)));
    form
      .querySelectorAll<HTMLInputElement>("input[type=range]")
      .forEach((el) => {
        el.value = String(el.name === "deadZone" ? c.deadZone : c.sensitivity);
        el.dispatchEvent(new Event("input"));
      });
    for (const id of ["steering", "edge"])
      form.querySelector<HTMLSelectElement>(
        "[name=" + id + "]",
      )!.selectedIndex = 0;
    container.querySelector("#asp-controls-status")!.textContent = t(
      ok ? "Préférences enregistrées." : "Stockage indisponible",
    );
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const data = new FormData(form);
    s.controls = normalizeControls({
      ...c,
      sensitivity: Number(data.get("sensitivity")),
      deadZone: Number(data.get("deadZone")),
    });
    s.steering = data.get("steering") === "mouse" ? "mouse" : "keys";
    s.edge =
      data.get("edge") === "manual"
        ? "manual"
        : data.get("edge") === "player"
          ? "player"
          : "racer";
    status.textContent = t(
      writeSettings(s) ? "Préférences enregistrées." : "Stockage indisponible",
    );
  };
}
