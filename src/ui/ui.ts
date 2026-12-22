import { keyLabels, type KeyboardLayout, type MoveKeyLabels } from "../game/input";
import { equipmentWithSetup, type SkiSetup } from "../game/ski-setup";
import { COURSES, EQUIPMENT } from "../game/course";
import { formatClock, formatTime, hundredths } from "../game/timing";
import { compareSectors } from "../game/records";
import { formatGap, sectorLabel, setupLabel, WEATHER_LABEL } from "./records";
import type { Progress } from "../game/storage";
import type { Discipline, Quality, Weather, Result } from "../game/types";
import { ASSIST_LEVELS, normalizeAssistLevel, assistLabel, type AssistLevel } from "../game/assist-level";
import { GAME_PACES, normalizeGamePace, type GamePace } from "../game/game-pace";
import rocketboxNotice from "../../docs/licenses/Rocketbox-MIT.txt?url&no-inline";
import playcanvasNotice from "../../docs/licenses/PlayCanvas-MIT.txt?url&no-inline";
import barlowNotice from "../../docs/licenses/Barlow-OFL.txt?url&no-inline";
import condensedNotice from "../../docs/licenses/BarlowCondensed-OFL.txt?url&no-inline";

const DISCIPLINE_LABEL = { SG: "SUPER-G / SG", SL: "SLALOM / SL", GS: "SLALOM GÉANT / GS", DH: "DESCENTE / DH" } as const;
const DISCIPLINE_NAME = { SG: "Super-G", SL: "Slalom", GS: "Slalom géant", DH: "Descente" } as const;
/** Bib worn by the player's competitor (see render/athlete.ts and the TV start). */
export const PLAYER_BIB = 27;
/** Speed that fills the gauge: above the fastest SG/DH sections of the game. */
const GAUGE_MAX_KMH = 150;
const HINT_SECONDS = 9;

const arrowIcon =
  '<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M5 12h13M13 6l6 6-6 6"/></svg>';
const checkIcon =
  '<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4"><path d="m4 12 5 5L20 6"/></svg>';
const cameraIcon =
  '<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="2.5" y="6" width="12" height="12" rx="1.5"/><path d="m14.5 10 6-3v10l-6-3z"/></svg>';
const gearIcon =
  '<svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.6" fill="currentColor"/><circle cx="15" cy="17" r="2.6" fill="currentColor"/></svg>';
const key = (k: string) => `<kbd>${k}</kbd>`;
/** Movement key: its letter follows the player's keyboard layout. */
const move = (role: keyof MoveKeyLabels) => `<kbd data-move="${role}">${keyLabels(currentLayout)[role]}</kbd>`;
let currentLayout: KeyboardLayout = "qwerty";
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
const signed = (seconds: number) => `${seconds >= 0 ? "+" : "−"}${Math.abs(seconds).toFixed(2)}`;

export interface Settings {
  course: Discipline;
  equipment: Discipline;
  quality: Quality;
  autoPerformance: boolean;
  weather: Weather;
  sound: boolean;
  ghost: boolean;
  raceLine: boolean;
  edges: boolean;
  /** Discreet peripheral blur at speed (src/render/speed-blur.ts). */
  motionBlur?: boolean;
  suit: string;
  assist?: AssistLevel;
  /** Race clock pace and calm feel (src/game/game-pace.ts); "calm" when absent. */
  pace?: GamePace;
  /** Steering device: keys and pad, or the mouse's horizontal position. */
  steering?: "keys" | "mouse";
  /** Workshop setups per discipline (src/game/ski-setup.ts); stock ski when absent. */
  setups?: Partial<Record<Discipline, SkiSetup>>;
}
const steerHint = (steering: Settings["steering"]) => steering === "mouse" ? `<kbd>souris ←→</kbd>` : move("left") + move("right");
export class UI {
  start: (training: boolean) => void = () => {};
  pause: () => void = () => {};
  changeCamera: () => void = () => {};
  resume: () => void = () => {};
  restart: () => void = () => {};
  restartQuick: () => void = () => {};
  home: () => void = () => {};
  replay: (startAt?: number) => void = () => {};
  watchBest: () => void = () => {};
  exitReplay: () => void = () => {};
  onReplayJump: (seconds: number) => void = () => {};
  onReplaySpeed: (speed: number) => void = () => {};
  onReplaySeek: (fraction: number) => void = () => {};
  settingsChanged: () => void = () => {};
  hud: HTMLElement;
  modal: HTMLElement;
  private returnFocus?: HTMLElement;
  menu: HTMLElement;
  toastTimer = 0;
  hintTimer = 0;
  splitTimer = 0;
  shownSplit = -1;
  lastStatus = "";
  /** Shows the movement letters printed on the player's keyboard. */
  /** Shows how to steer (keys or mouse) in the race hints. */
  setSteeringHint(steering: Settings["steering"]) {
    this.el.querySelectorAll<HTMLElement>("[data-steer-hint]").forEach(s => { s.innerHTML = steerHint(steering); });
  }
  setKeyboardLayout(layout: KeyboardLayout) {
    currentLayout = layout;
    const labels = keyLabels(layout);
    this.el.querySelectorAll<HTMLElement>("kbd[data-move]").forEach(k => {
      k.textContent = labels[k.dataset.move as keyof MoveKeyLabels] ?? k.textContent;
    });
  }
  constructor(
    public el: HTMLElement,
    public settings: Settings,
    public progress: Progress,
  ) {
    el.innerHTML = `<div class="vignette"></div>
  <header id="header"><a class="brand" href="#" aria-label="Accueil Alpine Ski Pro"><span class="brand-mark" aria-hidden="true"></span><span>ALPINE <b>SKI PRO</b><small>ALPINE RACING SIMULATION</small></span></a><nav aria-label="Menu de l’épreuve"><button data-nav="play" class="active">Jouer</button><button data-nav="career">Carrière</button><button data-nav="gear">Skieur</button><button data-nav="leaderboard">Records</button></nav><button class="icon-button" data-nav="settings" aria-label="Paramètres">${gearIcon}</button></header>
  <main id="menu">
    <section class="hero">
      <div class="eyebrow"><i></i><span id="discipline-label">SUPER-G / SG</span><span class="eyebrow-sep">·</span><span id="event-round">MANCHE UNIQUE</span></div>
      <h1>PRENEZ <em>VOTRE</em> DÉPART</h1>
      <h2 id="course-name">Cortina · Olympia delle Tofane</h2>
      <p class="course-link" id="course-subtitle"></p>
      <div class="course-stats"><div><strong id="course-gates">42</strong><small>PORTES</small></div><div><strong id="course-length">2 105 m</strong><small id="course-length-label">DISTANCE</small></div><div><strong id="course-drop">635 m</strong><small>DÉNIVELÉ</small></div><div><strong id="course-ski">212 cm</strong><small>SKI · RAYON <span id="course-radius">46</span> M</small></div></div>
      <div class="hero-actions"><button class="primary" id="play">PRENDRE LE DÉPART ${arrowIcon}</button><button class="secondary" id="train">S’entraîner</button></div>
      <div class="hint">${move("left")}${move("right")} carver <span class="separator">·</span> ${move("tuck")} schuss <span class="separator">·</span> ${move("brake")} freiner <span class="separator">·</span> ${key("Échap")} pause</div>
    </section>
    <aside class="course-preview">
      <div class="preview-top"><span>FICHE DE L’ÉPREUVE</span><span class="live-dot" aria-hidden="true"></span></div>
      <dl class="event-facts">
        <div><dt>Votre record</dt><dd id="event-best">—</dd></div>
        <div><dt>Équipement</dt><dd id="event-equipment">—</dd></div>
        <div><dt>Conditions</dt><dd id="event-weather">—</dd></div>
        <div><dt>Assistance</dt><dd id="event-assist">—</dd></div>
      </dl>
      <a class="change-event" href="./">Changer de discipline ${arrowIcon}</a>
    </aside>
    <footer><span><i class="status-dot"></i> ALPINE SKI PRO <b>·</b> 100 % NAVIGATEUR</span><span id="renderer-info">PLAYCANVAS ENGINE</span></footer>
  </main>
  <section id="hud" hidden>
    <div class="race-top">
      <div class="timing" role="timer" aria-label="Chronomètre">
        <div class="tv-head"><span class="tv-bib" id="hud-bib">${PLAYER_BIB}</span><span class="tv-name" id="hud-name">ATHLÈTE</span><span class="tv-disc" id="hud-disc">SG</span></div>
        <strong id="time">00:00.00</strong>
        <div class="tv-split"><span id="split">À vous de tracer la ligne</span><b id="split-delta"></b></div>
        <div class="tv-live" id="live-gap-row" hidden><span>RECORD PERSO</span><b id="live-gap"></b></div>
      </div>
      <div class="race-brand"><span class="bug-live"><i></i>EN COURSE</span><span class="bug-logo">ALPINE <b>SKI PRO</b></span><small id="hud-course">CORTINA · OLYMPIA DELLE TOFANE · SG</small></div>
      <div class="race-actions"><button id="change-camera" class="icon-button" aria-label="Changer de caméra" title="Changer de caméra (C)">${cameraIcon}</button><button id="pause" class="icon-button" aria-label="Pause" title="Pause (Échap)"><span class="pause-bars"></span></button></div>
    </div>
    <div class="course-rail" aria-hidden="true"><span class="rail-cap">DÉPART</span><div class="rail-track"><div class="rail-ticks" id="rail-ticks"></div><i id="progress"></i><span class="rail-skier"></span></div><span class="rail-cap">ARRIVÉE</span></div>
    <div id="countdown" aria-live="polite"></div>
    <div id="race-message"></div>
    <div class="race-bottom">
      <div class="speed"><div class="speed-dial"><strong id="speed">0</strong><span>KM/H</span></div><div class="speed-bar"><i id="speed-bar"></i></div></div>
      <div class="race-instruments">
        <span id="race-status" class="status-pill">EN PISTE</span>
        <div class="gate-info"><span class="gate-label">PORTES</span><strong id="gates">0 / 42</strong><span class="gate-next" id="next-gate">PORTE 01 · 55 m</span></div>
        <div class="race-keys"><span data-steer-hint>${steerHint(settings.steering)}</span> direction ${move("tuck")} schuss ${move("brake")} frein ${key("Espace")} impulsion ${key("C")} caméra ${key("R")} recommencer</div>
      </div>
      <div class="altitude">
        <div class="edge-info"><span id="equipment-label">SUPER-G 212</span><span id="surface-label">NEIGE DAMÉE</span><span id="edge-label"></span><span id="pilot-assist-label"></span><span id="fps-meter" aria-label="Images par seconde">FPS —</span></div>
        <div class="remaining"><small>RESTANT</small><strong id="remaining">2105</strong><span>m</span></div>
        <div class="course-progress"><i></i></div>
      </div>
    </div>
    <div id="touch-controls" role="group" aria-label="Commandes tactiles">
      <button data-touch="left" aria-label="Tourner à gauche"><svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="m6 12 12-8v16Z"/></svg></button>
      <button data-touch="right" aria-label="Tourner à droite"><svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="m18 12-12-8v16Z"/></svg></button>
      <button data-touch="tuck" aria-label="Schuss, maintenir la position de recherche de vitesse">SCHUSS</button>
      <button data-touch="brake">FREIN</button>
    </div>
  </section>
  <div id="replay-controls" hidden aria-label="Commandes du replay">
    <div class="replay-heading">
      <span class="replay-title"><i></i><span id="replay-source">REPLAY</span></span>
      <select id="replay-sector" aria-label="Aller au secteur" hidden></select>
      <button id="replay-exit" type="button">Résultats</button>
    </div><div class="replay-toolbar"><span id="replay-timecode">00:00.00 / 00:00.00</span><input id="replay-seek" aria-label="Position de la vidéo" type="range" min="0" max="1000" value="0"><div class="replay-speeds" aria-label="Vitesse de lecture"><button type="button" data-replay-speed="0.5">0,5×</button><button type="button" data-replay-speed="1" class="active">1×</button><button type="button" data-replay-speed="2">2×</button></div><span class="replay-key">${key("C")} caméra</span></div></div>
  <div id="modal" class="modal-backdrop" hidden></div><div id="toast" role="status"></div>`;
    this.menu = el.querySelector("#menu")!;
    this.hud = el.querySelector("#hud")!;
    this.modal = el.querySelector("#modal")!;
    el.querySelector("#play")!.addEventListener("click", () => this.start(false));
    el.querySelector("#train")!.addEventListener("click", () => this.start(true));
    el.querySelector("#change-camera")!.addEventListener("click", () => this.changeCamera());
    el.querySelector("#pause")!.addEventListener("click", () => this.pause());
    el.querySelector(".brand")!.addEventListener("click", (e) => {
      e.preventDefault();
      this.close();
      this.home();
    });
    el.querySelectorAll<HTMLElement>("[data-nav]").forEach((b) =>
      b.addEventListener("click", () => this.open(b.dataset.nav!)),
    );
    this.el.querySelectorAll<HTMLButtonElement>("[data-replay-speed]").forEach((button) =>
      button.addEventListener("click", () => {
        const speed = Number(button.dataset.replaySpeed);
        this.showReplaySpeed(speed);
        this.onReplaySpeed(speed);
      }),
    );
    el.querySelector("#replay-exit")!.addEventListener("click", () => this.exitReplay());
    const sector = el.querySelector<HTMLSelectElement>("#replay-sector")!;
    sector.addEventListener("change", () => {
      if (sector.value) this.onReplayJump(Number(sector.value));
      sector.selectedIndex = 0;
    });
    this.el.querySelector<HTMLInputElement>("#replay-seek")?.addEventListener("input", (event) => {
      this.onReplaySeek(Number((event.target as HTMLInputElement).value) / 1000);
    });
    this.updateCourse();
  }
  private showReplaySpeed(speed: number) {
    this.el.querySelectorAll<HTMLElement>("[data-replay-speed]").forEach(b => {
      const current = Number(b.dataset.replaySpeed) === speed;
      b.classList.toggle("active", current);
      b.setAttribute("aria-pressed", String(current));
    });
  }
  setReplayUI(on: boolean, result?: Result, saved = false) {
    this.el.querySelector<HTMLElement>("#replay-controls")!.hidden = !on;
    this.el.querySelector<HTMLElement>("#touch-controls")!.hidden = on;
    this.hud.classList.toggle("in-replay", on);
    if (on) {
      this.text("replay-source", saved ? "REPLAY · RECORD PERSONNEL" : "REPLAY · VOTRE MANCHE");
      this.text("replay-exit", saved ? "Records" : "Résultats");
      const sectors = result ? compareSectors(result) : [];
      const picker = this.el.querySelector<HTMLSelectElement>("#replay-sector")!;
      picker.hidden = !sectors.length;
      picker.innerHTML = '<option value="">Aller au secteur</option>' +
        sectors.map((s, i) => `<option value="${s.start}">${sectorLabel(i, sectors.length)}</option>`).join("");
      this.resetSplit();
      this.text("split", "REPLAY");
      this.showReplaySpeed(1);
    }
  }
  updateReplayTime(time: number, duration: number) {
    this.text("replay-timecode", `${formatTime(time)} / ${formatTime(duration)}`);
    const seek = this.el.querySelector<HTMLInputElement>("#replay-seek");
    if (seek) seek.value = String(Math.round(1000 * Math.max(0, Math.min(1, time / Math.max(0.001, duration)))));
  }
  text(id: string, text: string) {
    const el = this.el.querySelector("#" + id);
    if (el && el.textContent !== text) el.textContent = text;
  }
  /** Personal best of the selected course on this browser (valid runs only). */
  bestTime(course: Discipline = this.settings.course) {
    const rows = (this.progress.data.records[course] ?? []).filter((r) => r.valid);
    return rows.length ? Math.min(...rows.map((r) => r.time)) : undefined;
  }
  updateCourse() {
    const c = COURSES[this.settings.course];
    const eq = equipmentWithSetup(EQUIPMENT[this.settings.equipment], this.settings.setups?.[this.settings.equipment]);
    const measured = (c.id !== "SG" && Boolean(c.site)) || c.gates.length === 43;
    this.text("course-name", c.name);
    this.text("discipline-label", DISCIPLINE_LABEL[c.id]);
    this.text("event-round", c.slalomRun ? `MANCHE ${c.slalomRun}` : "MANCHE UNIQUE");
    this.text("course-subtitle", c.id === "SG" && c.gates.length === 43 ? "LiDAR 5 m · axe estimé · FIS 2 105 m" : c.subtitle);
    this.text("course-gates", String(c.gates.length));
    this.text("course-length", Math.round(c.length) + " m");
    this.text("course-length-label", measured ? "PROJECTION HORIZ." : "DISTANCE");
    this.text("course-drop", Math.round(c.length * c.grade) + " m");
    this.text("course-ski", Math.round(eq.length * 100) + " cm");
    this.text("course-radius", eq.radius.toLocaleString("fr-FR"));
    const best = this.bestTime(c.id);
    this.text("event-best", best === undefined ? "Aucun chrono" : formatTime(best));
    this.text("event-equipment", eq.name);
    this.text("event-weather", WEATHER_LABEL[this.settings.weather] ?? "—");
    this.text("event-assist", assistLabel(normalizeAssistLevel(this.settings.assist)));
    this.text("hud-course", c.name.toUpperCase() + " · " + c.id);
    this.text("hud-disc", c.id);
    this.text("hud-name", (this.progress.data.name || "Athlète").toUpperCase());
    this.text("equipment-label", eq.name.toUpperCase());
    this.hud.classList.toggle("telemetry", this.settings.edges);
    this.drawRail();
  }
  /** Gate and split markers of the vertical course rail, by station. */
  drawRail() {
    const c = COURSES[this.settings.course];
    const ticks = this.el.querySelector<HTMLElement>("#rail-ticks");
    if (!ticks || !c.length) return;
    ticks.innerHTML = c.gates
      .map((g) => `<i style="top:${((100 * g.z) / c.length).toFixed(2)}%"></i>`)
      .join("");
  }
  /** Course progress (0–1) and speed (km/h), as CSS custom properties. */
  setGauges(progress: number, speedKmh: number) {
    const p = Math.max(0, Math.min(1, progress));
    const s = Math.max(0, Math.min(1, speedKmh / GAUGE_MAX_KMH));
    this.hud.style.setProperty("--progress", p.toFixed(4));
    this.hud.style.setProperty("--speed", s.toFixed(3));
  }
  /** Race status pill: hidden while everything is normal. */
  setStatus(status: string) {
    if (status === this.lastStatus) return;
    this.lastStatus = status;
    const pill = this.el.querySelector<HTMLElement>("#race-status")!;
    pill.textContent = status;
    pill.dataset.state =
      status === "EN PISTE" ? "ok" : /DISQUALIFIÉ|ABANDON/.test(status) ? "out" : status === "REPLAY" ? "replay" : "warn";
  }
  /** Intermediate time, with its gap to the personal best split when known. */
  setSplit(index: number, time: number, reference?: number) {
    this.text("split", `INTER ${index + 1}  ${formatTime(time)}`);
    const delta = this.el.querySelector<HTMLElement>("#split-delta")!;
    const gap = reference === undefined ? undefined : hundredths(time) - hundredths(reference);
    delta.textContent = gap === undefined ? "" : formatGap(gap);
    delta.className = gap === undefined ? "" : gap <= 0 ? "ahead" : "behind";
    if (index !== this.shownSplit) {
      this.shownSplit = index;
      const timing = this.el.querySelector<HTMLElement>(".timing")!;
      timing.classList.remove("split-flash");
      void timing.offsetWidth;
      timing.classList.add("split-flash");
      clearTimeout(this.splitTimer);
      this.splitTimer = window.setTimeout(() => timing.classList.remove("split-flash"), 5000);
    }
  }
  /** Running gap to the personal-best ghost at the same station. */
  setLiveGap(gap: number | undefined) {
    const row = this.el.querySelector<HTMLElement>("#live-gap-row")!;
    const shown = gap !== undefined && Number.isFinite(gap);
    if (row.hidden === shown) row.hidden = !shown;
    if (!shown) return;
    const value = this.el.querySelector<HTMLElement>("#live-gap")!;
    const text = signed(Math.round(gap * 100) / 100);
    if (value.textContent !== text) {
      value.textContent = text;
      value.className = gap <= 0 ? "ahead" : "behind";
    }
  }
  resetSplit() {
    this.shownSplit = -1;
    const delta = this.el.querySelector<HTMLElement>("#split-delta");
    if (delta) {
      delta.textContent = "";
      delta.className = "";
    }
    this.el.querySelector(".timing")?.classList.remove("split-flash");
  }
  setRace(on: boolean) {
    this.menu.hidden = on;
    this.el.querySelector<HTMLElement>(".vignette")!.hidden = on;
    this.hud.hidden = !on;
    this.el.querySelector<HTMLElement>("#header")!.hidden = on;
    this.el.classList.toggle("in-race", on);
    this.resetSplit();
    this.setLiveGap(undefined);
    this.lastStatus = "";
    this.setStatus("EN PISTE");
    // Controls stay on screen for the first seconds of each run, like a tutorial strip.
    this.hud.classList.remove("hint-done");
    clearTimeout(this.hintTimer);
    if (on) this.hintTimer = window.setTimeout(() => this.hud.classList.add("hint-done"), HINT_SECONDS * 1000);
    if (!on) {
      this.setReplayUI(false);
      this.updateCourse();
    }
    this.close();
  }
  private setBackgroundInert(inert: boolean) {
    this.el.querySelector<HTMLElement>("#header")!.inert = inert;
    this.menu.inert = inert;
    this.hud.inert = inert;
    this.el.querySelector<HTMLElement>("#replay-controls")!.inert = inert;
  }
  close() {
    if (this.modal.hidden) return;
    this.setBackgroundInert(false);
    this.modal.hidden = true;
    this.modal.className = "modal-backdrop";
    this.modal.innerHTML = "";
    if (!this.menu.hidden) {
      this.el.querySelectorAll<HTMLElement>("header [data-nav]").forEach(b =>
        b.classList.toggle("active", b.dataset.nav === "play"));
      this.returnFocus?.focus({ preventScroll: true });
    }
    this.returnFocus = undefined;
  }
  dismiss() {
    // Closing a finished race must leave the player with a usable menu.
    if (this.modal.classList.contains("modal-results")) return this.home();
    this.close();
    if (!this.hud.hidden) this.resume();
  }
  panel(title: string, body: string, variant = "") {
    if (this.modal.hidden && document.activeElement instanceof HTMLElement &&
        document.activeElement.closest("#header, #menu")) this.returnFocus = document.activeElement;
    this.modal.className = "modal-backdrop" + (variant ? " modal-" + variant : "");
    this.modal.innerHTML = `<section class="panel ${variant ? "panel-" + variant : ""}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="panel-header"><div><small>ALPINE SKI PRO</small><h2>${title}</h2></div><button class="close icon-button" aria-label="Fermer">×</button></div>${body}</section>`;
    this.setBackgroundInert(true);
    this.modal.hidden = false;
    this.modal.querySelector(".close")!.addEventListener("click", () => this.dismiss());
    // Enter after a fall must start another run, not switch the assistance on.
    const firstAction = this.modal.querySelector<HTMLButtonElement>(
      variant === "results" ? "#again" : ".panel button:not(.close):enabled",
    );
    (firstAction ?? this.modal.querySelector<HTMLButtonElement>(".close")!).focus({ preventScroll: true });
  }
  open(view: string) {
    this.el.querySelectorAll<HTMLElement>("header [data-nav]").forEach((b) =>
      b.classList.toggle("active", b.dataset.nav === (view === "settings" ? "" : view)),
    );
    if (view === "play") {
      this.close();
      return;
    }
    if (view === "settings") {
      this.panel(
        "Paramètres",
        `<div class="settings-grid"><label>Qualité graphique<select id="quality">${(["low", "medium", "high", "ultra"] as Quality[]).map((q, i) => `<option value="${q}" ${q === this.settings.quality ? "selected" : ""}>${["Faible", "Moyenne", "Élevée", "Ultra"][i]}</option>`).join("")}</select></label><label>Conditions<select id="weather">${(["clear", "overcast", "snow"] as Weather[]).map((q) => `<option value="${q}" ${q === this.settings.weather ? "selected" : ""}>${WEATHER_LABEL[q]}</option>`).join("")}</select></label><label>Assistance au pilotage<select id="assist">${ASSIST_LEVELS.map((l) => `<option value="${l.id}" ${l.id === normalizeAssistLevel(this.settings.assist) ? "selected" : ""}>${l.label}</option>`).join("")}</select></label><label>Rythme de jeu<select id="pace">${GAME_PACES.map((l) => `<option value="${l.id}" ${l.id === normalizeGamePace(this.settings.pace) ? "selected" : ""}>${l.label}</option>`).join("")}</select></label><label>Direction<select id="steering"><option value="keys" ${this.settings.steering !== "mouse" ? "selected" : ""}>Clavier ou manette</option><option value="mouse" ${this.settings.steering === "mouse" ? "selected" : ""}>Souris (gauche-droite)</option></select></label></div><div class="toggles">${[
          ["sound", "Ambiance sonore"],
          ["ghost", "Fantôme du meilleur chrono"],
          ["edges", "Télémétrie (carres, FPS)"],
          ["autoPerformance", "Fluidité automatique"],
          ["motionBlur", "Flou de vitesse en bordure (rythme Course)"],
        ]
          .map(
            ([id, name]) =>
              `<label>${name}<input type="checkbox" id="${id}" ${(id === "motionBlur" ? this.settings.motionBlur !== false : this.settings[id as "sound" | "ghost" | "edges" | "autoPerformance"]) ? "checked" : ""}></label>`,
          )
          .join("")}</div><button id="apply" class="primary">APPLIQUER ${checkIcon}</button><details class="credits"><summary>Notes, sources et licences</summary><p class="footnote">Les courses assistées ne modifient pas les records en simulation. La fluidité automatique ajuste légèrement la résolution et les ombres uniquement si nécessaire. Le rythme Calme ou Détente ralentit l’horloge de course sans changer la physique : vitesses et chronos restent ceux de la course. La brume réduit la visibilité et l’adhérence. Une course en cours recommence si le rendu est reconstruit. Musique, impacts et public créés avec <a href="https://elevenlabs.io" target="_blank" rel="noopener noreferrer">ElevenLabs</a>.</p><p class="footnote">Relief : <a href="https://idt2.regione.veneto.it/nuovo-dtm-derivato-da-dati-lidar/" target="_blank" rel="noopener">Regione del Veneto – L.R. n. 28/76 – Formazione della Carta Tecnica Regionale</a> · <a href="https://www.swisstopo.admin.ch/fr/modele-altimetrique-swissalti3d" target="_blank" rel="noopener">swissALTI3D © swisstopo</a> (Adelboden, Wengen) · <a href="https://www.data.gv.at/katalog/dataset/dgm" target="_blank" rel="noopener">DGM Österreich © geoland.at, CC BY 4.0</a> (Schladming) · <a href="https://esa-worldcover.org" target="_blank" rel="noopener">ESA WorldCover 2021, CC BY 4.0</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors (ODbL)</a>. Tracés et portes estimés, non officiels.</p><p class="footnote">Licences du jeu · <a href="${rocketboxNotice}" target="_blank" rel="noopener">Personnel de piste</a> · <a href="${playcanvasNotice}" target="_blank" rel="noopener">PlayCanvas</a> · <a href="${barlowNotice}" target="_blank" rel="noopener">Barlow</a> · <a href="${condensedNotice}" target="_blank" rel="noopener">Barlow Condensed</a></p></details>`,
      );
      this.modal.querySelector("#apply")!.addEventListener("click", () => {
        this.settings.quality = (this.modal.querySelector("#quality") as HTMLSelectElement).value as Quality;
        this.settings.weather = (this.modal.querySelector("#weather") as HTMLSelectElement).value as Weather;
        this.settings.assist = normalizeAssistLevel((this.modal.querySelector("#assist") as HTMLSelectElement).value);
        this.settings.pace = normalizeGamePace((this.modal.querySelector("#pace") as HTMLSelectElement).value);
        this.settings.steering = (this.modal.querySelector("#steering") as HTMLSelectElement).value === "mouse" ? "mouse" : "keys";
        this.setSteeringHint(this.settings.steering);
        for (const k of ["sound", "ghost", "edges", "autoPerformance", "motionBlur"] as const)
          this.settings[k] = (this.modal.querySelector("#" + k) as HTMLInputElement).checked;
        this.settingsChanged();
        this.updateCourse();
        this.close();
      });
    } else if (view === "gear") {
      const current = EQUIPMENT[this.settings.equipment];
      this.panel(
        "Votre skieur",
        `<div class="gear-grid">${Object.values(EQUIPMENT)
          .map(e => equipmentWithSetup(e, this.settings.setups?.[e.id]))
          .map(
            (e) =>
              `<div class="gear-card ${e.id === current.id ? "selected" : ""}"><small>${e.id} · RACE SERIES</small><h3>${e.name}</h3><p>${Math.round(e.length * 100)} cm <b>·</b> rayon ${e.radius} m</p><label>Accroche <meter min="0" max="1.2" value="${e.grip}"></meter></label><label>Réactivité <meter min="0" max="7" value="${e.response}"></meter></label><label>Stabilité <meter min="0" max="1" value="${e.stability}"></meter></label></div>`,
          )
          .join("")}</div><h3 class="section-title">Combinaison</h3><div class="suit-options">${[
          ["#eb552d", "Rouge course"],
          ["#1688b0", "Bleu glacier"],
          ["#e2c95e", "Jaune or"],
          ["#e9f0ec", "Blanc neige"],
        ]
          .map(
            ([hex, name]) =>
              `<button class="swatch ${this.settings.suit === hex ? "active" : ""}" data-color="${hex}" style="--suit:${hex}" aria-label="Combinaison ${name}"><i></i><span>${name}</span></button>`,
          )
          .join("")}</div><p class="footnote">Pour régler la longueur, le rayon, le flex et l’angle de carre, ouvrez Équipement dans le menu principal.</p>`,
      );
      this.modal.querySelectorAll<HTMLElement>("[data-color]").forEach(
        (b) =>
          (b.onclick = () => {
            this.settings.suit = b.dataset.color!;
            this.settingsChanged();
            this.close();
          }),
      );
    } else if (view === "leaderboard") {
      const rows = this.progress.data.records[this.settings.course] ?? [];
      const previousBest = this.progress.previousLayoutBest(this.settings.course);
      const best = rows[0]?.time;
      this.panel(
        "Vos records",
        `<p class="panel-intro">${esc(COURSES[this.settings.course].name)} · classement local sur ce navigateur.</p><div class="leaderboard">${
          rows.length
            ? rows
                .map(
                  (r, i) =>
                    `<div class="${i === 0 ? "first" : ""}"><span class="rank">${i + 1}</span><span>${esc(r.configuration ? equipmentWithSetup(EQUIPMENT[r.equipment], r.configuration.setup).name : DISCIPLINE_NAME[r.equipment])}<small>${new Date(r.date).toLocaleDateString("fr-FR")}</small></span><strong>${formatTime(r.time)}</strong><em>${i === 0 || best === undefined ? "" : formatGap(hundredths(r.time) - hundredths(best))}</em></div>`,
                )
                .join("")
            : '<div class="empty-state">Votre première ligne reste à tracer.<br><small>Terminez une course sans manquer de porte pour inscrire votre temps.</small></div>'
        }</div>${this.progress.personalReplay(this.settings.course) ? '<button class="secondary watch-best" id="watch-best">Revoir le record</button>' : ""}${previousBest === undefined ? "" : `<p class="footnote">Tracé précédent · meilleur temps ${formatTime(previousBest)}</p>`}<p class="footnote">Les performances locales ne sont pas vérifiées par un serveur.</p>`,
      );
      this.modal.querySelector("#watch-best")?.addEventListener("click", () => this.watchBest());
    } else if (view === "career") {
      const xp = this.progress.data.xp;
      this.panel(
        "Carrière",
        `<div class="career-head"><div class="level">${this.progress.level}<small>NIVEAU</small></div><div><h3 id="athlete-name"></h3><p>${this.progress.data.completed} course(s) validée(s) · ${xp} XP</p><progress max="500" value="${xp % 500}"></progress><small class="xp-next">${500 - (xp % 500)} XP avant le niveau ${this.progress.level + 1}</small></div></div><label class="name-label">Nom du skieur<input id="skier-name" maxlength="32" placeholder="Votre nom"></label><button class="secondary" id="save-name">Enregistrer le profil</button><div class="milestones"><div class="${this.progress.data.completed > 0 ? "done" : ""}"><span>${this.progress.data.completed > 0 ? checkIcon : "01"}</span><h3>La première trace</h3><p>Terminer une course sans porte manquée.</p></div><div class="${this.progress.data.completed >= 5 ? "done" : ""}"><span>${this.progress.data.completed >= 5 ? checkIcon : "02"}</span><h3>Trouver son rythme</h3><p>Terminer 5 courses. +100 XP par course, +50 pour un record.</p></div><div class="${this.progress.level >= 3 ? "done" : ""}"><span>${this.progress.level >= 3 ? checkIcon : "03"}</span><h3>Prendre de l’altitude</h3><p>Atteindre le niveau 3.</p></div></div><p class="footnote">Profil et progression enregistrés sur ce navigateur. Championnats et équipement à débloquer restent à développer.</p>`,
      );
      this.modal.querySelector("#athlete-name")!.textContent = this.progress.data.name;
      (this.modal.querySelector("#skier-name") as HTMLInputElement).value = this.progress.data.name;
      this.modal.querySelector("#save-name")!.addEventListener("click", () => {
        this.progress.data.name =
          (this.modal.querySelector("#skier-name") as HTMLInputElement).value.trim().slice(0, 32) || "Athlète";
        this.progress.save();
        this.updateCourse();
        this.open("career");
      });
    }
  }
  paused(guide?: { enabled: boolean; change: (enabled: boolean) => void }) {
    const c = COURSES[this.settings.course];
    this.panel(
      "Pause",
      `<p class="panel-intro">${DISCIPLINE_NAME[c.id]} · ${esc(c.name)}<br><span>Le chronomètre est arrêté.</span></p><div class="pause-buttons"><button id="continue" class="menu-item primary-item">Reprendre <span>${key("Échap")}</span></button><button id="restart" class="menu-item">Recommencer <span>${key("R")}</span></button><button id="restart-film" class="menu-item">Recommencer avec la cinématique</button>${guide ? `<label class="menu-item menu-toggle">Trajectoire pointillée<input type="checkbox" id="race-line" ${guide.enabled ? "checked" : ""}></label>` : ""}<button id="home" class="menu-item">Menu de l’épreuve</button><a href="./" class="menu-item">Menu principal · changer de discipline</a></div><div class="pause-keys">${steerHint(this.settings.steering)} direction ${move("tuck")} schuss ${move("brake")} frein ${key("Espace")} impulsion ${key("C")} caméra ${key("G")} trajectoire</div>`,
      "pause",
    );
    const line = this.modal.querySelector<HTMLInputElement>("#race-line");
    if (guide && line) line.addEventListener("change", () => guide.change(line.checked));
    this.modal.querySelector("#continue")!.addEventListener("click", () => {
      this.close();
      this.resume();
    });
    this.modal.querySelector("#restart")!.addEventListener("click", () => this.restartQuick());
    this.modal.querySelector("#restart-film")!.addEventListener("click", () => this.restart());
    this.modal.querySelector("#home")!.addEventListener("click", () => this.home());
  }
  results(r: Result, best: boolean, training: boolean, assist: AssistLevel = "simulation") {
    const course = COURSES[r.course];
    const ranked = r.valid && !training && assist === "simulation";
    // A run lost without assistance: offer the level that gets it finished.
    const offerHelp = !r.valid && assist === "simulation";
    const records = (this.progress.data.records[r.course] ?? []).filter((x) => x.valid);
    const mine = records.findIndex((x) => x.date === r.date && x.time === r.time);
    const others = records.filter((_, i) => i !== mine);
    const reference = others.length ? others.reduce((a, b) => (b.time < a.time ? b : a)) : undefined;
    const gap = r.valid && reference ? hundredths(r.time) - hundredths(reference.time) : undefined;
    const sectors = compareSectors(r, reference);
    const sectorReview = sectors.length ? `
      <details class="result-sectors">
        <summary>Revoir un secteur</summary>
        <p class="footnote">Sélectionnez un secteur pour lancer le replay à cet endroit.${sectors[0].delta === undefined ? "" : " Les écarts comparent chaque secteur à votre précédent record."}</p>
        ${sectors.map(({ duration, delta }, i) => `
          <button type="button" data-sector="${i}">
            <span>${sectorLabel(i, sectors.length)}</span>
            <b>${formatClock(duration)}</b>
            <em class="${!delta ? "" : delta < 0 ? "ahead" : "behind"}">${delta === undefined ? "" : formatGap(delta)}</em>
            <span aria-hidden="true">▶</span>
          </button>`).join("")}
      </details>` : "";
    const ski = equipmentWithSetup(EQUIPMENT[r.equipment], r.configuration?.setup);
    const rank = ranked && mine >= 0 ? mine + 1 : undefined;
    const badge = r.retirement
      ? "ABANDON · CHUTE (DNF)"
      : training
        ? "ENTRAÎNEMENT"
        : r.valid && assist !== "simulation"
          ? "COURSE ASSISTÉE"
          : r.valid
            ? best
              ? "NOUVEAU RECORD PERSONNEL"
              : "COURSE TERMINÉE"
            : r.missed
              ? "DISQUALIFIÉ · PORTE(S) MANQUÉE(S)"
              : "DISQUALIFIÉ · ARRIVÉE NON VALIDÉE";
    const status = r.retirement ? "DNF" : !r.valid ? "DSQ" : rank ? String(rank) : "—";
    const splitRows = r.splits
      .map((t, i) => {
        const ref = reference?.splits[i];
        const d = ref === undefined ? "" : formatGap(hundredths(t) - hundredths(ref));
        return `<div><span>INTER ${i + 1}</span><b>${formatTime(t)}</b><em class="${ref === undefined ? "" : t - ref <= 0 ? "ahead" : "behind"}">${d}</em></div>`;
      })
      .join("");
    const board = records
      .slice(0, 5)
      .map(
        (x, i) =>
          `<div class="${i === mine ? "me" : ""}"><span class="rank">${i + 1}</span><span>${esc(this.progress.data.name || "Athlète")}<small>${new Date(x.date).toLocaleDateString("fr-FR")}</small></span><strong>${formatTime(x.time)}</strong></div>`,
      )
      .join("");
    this.panel(
      r.valid ? "Arrivée" : "Course terminée",
      `<div class="result-hero ${r.valid ? "" : "invalid"} ${best && ranked ? "record" : ""}"><div class="result-rank"><small>${ranked ? "RANG PERSO" : "STATUT"}</small><strong>${status}</strong></div><div class="result-main"><div class="result-badge">${badge}</div><div class="result-time">${formatTime(r.time)}</div>${gap === undefined ? "" : `<div class="result-gap ${gap <= 0 ? "ahead" : "behind"}">${formatGap(gap)} <small>vs meilleur temps précédent</small></div>`}</div></div><div class="result-grid"><div><h3 class="section-title">Temps intermédiaires</h3><div class="splits">${splitRows || '<div class="empty-state">Aucun intermédiaire franchi.</div>'}<div class="split-finish"><span>ARRIVÉE</span><b>${formatTime(r.time)}</b><em class="${gap === undefined ? "" : gap <= 0 ? "ahead" : "behind"}">${gap === undefined ? "" : formatGap(gap)}</em></div></div>${sectorReview}</div><div><h3 class="section-title">Vos meilleurs temps · ${r.course}</h3><div class="leaderboard compact">${board || '<div class="empty-state">Aucun temps validé pour l’instant.</div>'}</div><div class="result-stats"><div><strong>${r.passed ?? course.gates.length - r.missed} / ${course.gates.length}</strong><small>PORTES VALIDÉES</small></div><div><strong>${esc(ski.name)}</strong><small>ÉQUIPEMENT</small></div></div>${r.configuration ? `<p class="footnote">${setupLabel(r.configuration.setup)}</p>` : ""}</div></div><p class="footnote">${training ? "Les entraînements ne modifient pas les records." : assist !== "simulation" ? `Assistance ${assistLabel(assist)} · chrono indicatif, hors records simulation.` : r.valid ? (this.progress.available ? "Résultat et progression enregistrés sur ce navigateur." : "Stockage indisponible : résultat conservé uniquement pour cette session.") : "Le temps est affiché à titre indicatif et ne compte pas au classement."}</p>${offerHelp ? '<div class="result-help"><p><b>Envie d’aller au bout ?</b> Avec l’aide « Intermédiaire », le jeu corrige la trajectoire et freine avant les virages serrés. Vous gardez la main ; le temps ne compte pas pour les records.</p><button id="restart-help" class="secondary">Relancer avec l’aide</button></div>' : ""}<div class="result-actions"><button id="again" class="primary">UNE AUTRE DESCENTE ${arrowIcon}</button><button id="restart-quick" class="secondary">Sans cinématique</button><button id="replay" class="secondary">Voir le replay</button><button id="home" class="text-button">Menu</button></div>`,
      "results",
    );
    this.modal.querySelector("#again")!.addEventListener("click", () => this.restart());
    this.modal.querySelector("#restart-quick")!.addEventListener("click", () => this.restartQuick());
    this.modal.querySelector("#restart-help")?.addEventListener("click", () => {
      this.settings.assist = "intermediate";
      this.settingsChanged();
      this.restartQuick();
    });
    this.modal.querySelector("#replay")!.addEventListener("click", () => this.replay());
    this.modal.querySelectorAll<HTMLButtonElement>("[data-sector]").forEach((button, i) =>
      button.addEventListener("click", () => this.replay(sectors[i].start)),
    );
    this.modal.querySelector("#home")!.addEventListener("click", () => this.home());
  }
  toast(message: string) {
    this.text("toast", message);
    const el = this.el.querySelector("#toast")!;
    el.classList.add("show");
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => el.classList.remove("show"), 2600);
  }
}
