import type { SkiLoads } from "../game/ski-loads";
import { translator } from "./i18n";
import { available, retail } from "../edition";
import { PLAYER_BIB } from "../game/bib";
import { keyLabels, type KeyboardLayout, type MoveKeyLabels } from "../game/input";
import type { SkiSetup } from "../game/ski-setup";
import { COURSES, EQUIPMENT, remainingOnSnow } from "../game/course";
import { formatTime, SPLIT_GATES } from "../game/race";
import { CIRCUITS, racedCircuit, type Circuit } from "../game/circuits";
import { excerpt, officialGap, ordinal, PODIUM, startList, type Chase, type Field } from "../game/rivals";
import type { Progress } from "../game/storage";
import type { Discipline, Quality, Weather, Result } from "../game/types";
import { ASSIST_LEVELS, normalizeAssistLevel, assistLabel, type AssistLevel } from "../game/assist-level";
import { GAME_PACES, normalizeGamePace, type GamePace } from "../game/game-pace";
import type { EdgeControl } from "../game/player-steer";
import rocketboxNotice from "../../docs/licenses/Rocketbox-MIT.txt?url&no-inline";
import playcanvasNotice from "../../docs/licenses/PlayCanvas-MIT.txt?url&no-inline";
import barlowNotice from "../../docs/licenses/Barlow-OFL.txt?url&no-inline";
import condensedNotice from "../../docs/licenses/BarlowCondensed-OFL.txt?url&no-inline";
import racerNotice from "../../docs/licenses/MHR-Apache-2.0.txt?url&no-inline";

const DISCIPLINE_LABEL = { SG: "SUPER-G / SG", SL: "SLALOM / SL", GS: "SLALOM GÉANT / GS", DH: "DESCENTE / DH" } as const;
const DISCIPLINE_NAME = { SG: "Super-G", SL: "Slalom", GS: "Slalom géant", DH: "Descente" } as const;
const WEATHER_LABEL: Record<Weather, string> = { clear: "Grand beau", overcast: "Ciel couvert", snow: "Brume neigeuse" };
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
const command={C:"camera",G:"guide",R:"restart",Espace:"jump",Échap:"pause"} as const;
/** Movement key: its letter follows the player's keyboard layout. */
const move = (role: keyof MoveKeyLabels) => `<kbd data-move="${role}">${keyLabels(currentLayout)[role]}</kbd>`;
let currentLayout: KeyboardLayout = "qwerty";
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
/** Options of the circuits open to the skier. */
const circuitOptions = (open: Circuit, raced: Circuit) =>
  CIRCUITS.slice(0, open + 1).map((c, i) => `<option value="${i}" ${i === raced ? "selected" : ""}>${c.name}</option>`).join("");
const signed = (seconds: number) => `${seconds >= 0 ? "+" : "−"}${Math.abs(seconds).toFixed(2)}`;

export interface Settings {
  course: Discipline;
  equipment: Discipline;
  quality: Quality;
  graphics?: import("../game/graphics").Graphics;
  fpsLimit?: number;
  controls?: import("../game/bindings").ControlsConfig;
  language?: "fr"|"en";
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
  /** Race clock (src/game/game-pace.ts); real time when absent. */
  pace?: GamePace;
  /** Steering device: keys and pad, or the mouse's horizontal position. */
  steering?: "keys" | "mouse";
  /** Who sets the edge under a pressed arrow (src/game/player-steer.ts). */
  edge?: EdgeControl;
  /** Workshop setups per discipline (src/game/ski-setup.ts); stock ski when absent. */
  setups?: Partial<Record<Discipline, SkiSetup>>;
  /** Circuit raced per discipline, when the skier wants one below the highest open. */
  circuits?: Partial<Record<Discipline, Circuit>>;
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
  replay: () => void = () => {};
  onReplaySpeed: (speed: number) => void = () => {};
  onReplaySeek: (fraction: number) => void = () => {};
  settingsChanged: () => void = () => {};
  hud: HTMLElement;
  modal: HTMLElement;
  menu: HTMLElement;
  toastTimer = 0;
  hintTimer = 0;
  splitTimer = 0;
  shownSplit = -1;
  callTimer = 0;
  shownRank = 0;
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
      k.textContent = this.settings.controls?.bindings[k.dataset.move as keyof MoveKeyLabels]?.replace(/^Key/, "") ?? labels[k.dataset.move as keyof MoveKeyLabels] ?? k.textContent;
    });
  }
  private key(k:keyof typeof command) {
    return `<kbd>${this.settings.controls?.bindings[command[k]]?.replace(/^Key/,"")??k}</kbd>`;
  }
  constructor(
    public el: HTMLElement,
    public settings: Settings,
    public progress: Progress,
  ) {
    const t = translator(settings.language);
    el.innerHTML = `<div class="vignette"></div>
  <header id="header"><a class="brand" href="#" aria-label="Accueil Alpine Ski Pro"><span class="brand-mark" aria-hidden="true"></span><span>ALPINE <b>SKI PRO</b><small>ALPINE RACING SIMULATION</small></span></a><nav aria-label="Menu de l’épreuve"><button data-nav="play" class="active">Jouer</button><button data-nav="career">Carrière</button><button data-nav="gear">Skieur</button><button data-nav="leaderboard">Records</button></nav><button class="icon-button" data-nav="settings" aria-label="Paramètres">${gearIcon}</button></header>
  <main id="menu">
    <section class="hero">
      <div class="eyebrow"><i></i><span id="discipline-label">SUPER-G / SG</span><span class="eyebrow-sep">·</span><span id="event-round">MANCHE UNIQUE</span></div>
      <h1>PRENEZ <em>VOTRE</em> DÉPART</h1>
      <h2 id="course-name">Cortina · Olympia delle Tofane</h2>
      <p class="course-link" id="course-subtitle"></p>
      <div class="course-stats"><div><strong id="course-gates">42</strong><small>PORTES</small></div><div><strong id="course-length">2 105 m</strong><small>LONGUEUR</small></div><div><strong id="course-drop">635 m</strong><small>DÉNIVELÉ</small></div><div><strong id="course-ski">212 cm</strong><small>SKI · RAYON <span id="course-radius">46</span> M</small></div></div>
      <div class="hero-actions"><button class="primary" id="play">PRENDRE LE DÉPART ${arrowIcon}</button><button class="secondary" id="train">S’entraîner</button></div>
      <div class="hint">${move("left")}${move("right")} carver <span class="separator">·</span> ${move("tuck")} schuss <span class="separator">·</span> ${move("brake")} freiner <span class="separator">·</span> ${this.key("Échap")} pause</div>
    </section>
    <aside class="course-preview">
      <div class="preview-top"><span>FICHE DE L’ÉPREUVE</span><span class="live-dot" aria-hidden="true"></span></div>
      <dl class="event-facts">
        <div><dt>Votre record</dt><dd id="event-best">—</dd></div>
        <div><dt>Circuit</dt><dd id="event-circuit">—</dd></div>
        <div><dt>À battre</dt><dd id="event-target">—</dd></div>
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
      <div class="timing">
        <div class="tv-head"><span class="tv-bib" id="hud-bib">${PLAYER_BIB}</span><span class="tv-name" id="hud-name">ATHLÈTE</span><span class="tv-disc" id="hud-disc">SG</span></div>
        <strong id="time" role="timer" aria-label="Chronomètre">00:00.00</strong>
        <div class="tv-split"><span id="split">À vous de tracer la ligne</span><b id="split-delta"></b></div>
        <div class="tv-chase" id="chase-row" hidden><b id="chase-rank"></b><span id="chase-name"></span><em id="chase-gap"></em></div>
        <div class="tv-live" id="live-gap-row" hidden><span>RECORD PERSO</span><b id="live-gap"></b></div>
        <div id="ski-loads" hidden>
          <div class="load-side">${t("GAUCHE")}<b id="load-left"></b></div>
          <div class="load-sum">${t("APPUIS")}<b id="load-total"></b></div>
          <div class="load-side">${t("DROITE")}<b id="load-right"></b></div>
          <div class="load-bars" aria-hidden="true"><i></i><i></i></div>
        </div>
      </div>
      <div class="race-brand"><span class="bug-live"><i></i>EN COURSE</span><span class="bug-logo">ALPINE <b>SKI PRO</b></span><small id="hud-course">CORTINA · OLYMPIA DELLE TOFANE · SG</small></div>
      <div class="race-actions"><button id="change-camera" class="icon-button" aria-label="Changer de caméra" title="Changer de caméra (C)">${cameraIcon}</button><button id="pause" class="icon-button" aria-label="Pause" title="Pause (Échap)"><span class="pause-bars"></span></button></div>
    </div>
    <div class="course-rail" aria-hidden="true"><span class="rail-cap">DÉPART</span><div class="rail-track"><div class="rail-ticks" id="rail-ticks"></div><i id="progress"></i><span class="rail-skier"></span></div><span class="rail-cap">ARRIVÉE</span></div>
    <div id="split-call" aria-hidden="true"><span id="split-call-name"></span><b id="split-call-rank"></b><em id="split-call-gap"></em></div>
    <div id="countdown" aria-live="polite"></div>
    <div id="race-message"></div>
    <div class="race-bottom">
      <div class="speed"><div class="speed-dial"><strong id="speed">0</strong><span>KM/H</span></div><div class="speed-bar"><i id="speed-bar"></i></div></div>
      <div class="race-instruments">
        <span id="race-status" class="status-pill">EN PISTE</span>
        <div class="gate-info"><span class="gate-label">PORTES</span><strong id="gates">0 / 42</strong><span class="gate-next" id="next-gate">PORTE 01 · 55 m</span></div>
        <div class="race-keys"><span data-steer-hint>${steerHint(settings.steering)}</span> direction ${move("tuck")} schuss ${move("brake")} frein ${this.key("Espace")} impulsion ${this.key("C")} caméra ${this.key("R")} recommencer</div>
      </div>
      <div class="altitude">
        <div class="edge-info"><span id="equipment-label">SUPER-G 212</span><span id="surface-label">NEIGE DAMÉE</span><span id="edge-label"></span><span id="gate-clearance"></span><span id="pilot-assist-label"></span><span id="fps-meter" aria-label="Images par seconde">FPS —</span></div>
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
  <div id="replay-controls" hidden aria-label="Commandes du replay"><span class="replay-title"><i></i>REPLAY · ANALYSE DE LA TRAJECTOIRE</span><div class="replay-toolbar"><span id="replay-timecode">00:00.00 / 00:00.00</span><input id="replay-seek" aria-label="Position de la vidéo" type="range" min="0" max="1000" value="0"><div class="replay-speeds" aria-label="Vitesse de lecture"><button type="button" data-replay-speed="0.5">0,5×</button><button type="button" data-replay-speed="1" class="active">1×</button><button type="button" data-replay-speed="2">2×</button></div><span class="replay-key">${this.key("C")} caméra</span></div></div>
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
        this.el.querySelectorAll("[data-replay-speed]").forEach((b) => b.classList.toggle("active", b === button));
        this.onReplaySpeed(speed);
      }),
    );
    this.el.querySelector<HTMLInputElement>("#replay-seek")?.addEventListener("input", (event) => {
      this.onReplaySeek(Number((event.target as HTMLInputElement).value) / 1000);
    });
    this.updateCourse();
  }
  setReplayUI(on: boolean) {
    this.el.querySelector<HTMLElement>("#replay-controls")!.hidden = !on;
    this.el.querySelector<HTMLElement>("#touch-controls")!.hidden = on;
    this.hud.classList.toggle("in-replay", on);
    if (on) {
      this.resetSplit();
      this.el.querySelectorAll("[data-replay-speed]").forEach((b) =>
        b.classList.toggle("active", (b as HTMLElement).dataset.replaySpeed === "1"),
      );
    }
  }
  updateReplayTime(time: number, duration: number) {
    this.text("replay-timecode", `${formatTime(time)} / ${formatTime(duration)}`);
    const seek = this.el.querySelector<HTMLInputElement>("#replay-seek");
    if (seek) seek.value = String(Math.round(1000 * Math.max(0, Math.min(1, time / Math.max(0.001, duration)))));
  }
  showLoads(loads?: SkiLoads) {
    const panel = this.el.querySelector<HTMLElement>("#ski-loads")!;
    if (panel.hidden !== !loads) panel.hidden = !loads;
    if (!loads) return;
    const contact = typeof loads === "object";
    const left = contact ? loads.left : 0, right = contact ? loads.right : 0;
    this.text("load-left", contact ? left + " %" : "—");
    this.text("load-right", contact ? right + " %" : "—");
    this.text("load-total", contact ? loads.newtons + " N" :
      translator(this.settings.language)(loads === "air" ? "EN VOL" : "SANS APPUI"));
    panel.style.setProperty("--left", left + "%");
    panel.style.setProperty("--right", right + "%");
    panel.dataset.dominant = left > 55 ? "left" : right > 55 ? "right" : "";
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
    const eq = EQUIPMENT[this.settings.equipment];
    const measured = Boolean(c.site);
    this.text("course-name", c.name);
    this.text("discipline-label", DISCIPLINE_LABEL[c.id]);
    this.text("event-round", c.slalomRun ? `MANCHE ${c.slalomRun}` : "MANCHE UNIQUE");
    this.text("course-subtitle", c.id === "SG" && measured ? (retail ? "LiDAR 5 m · axe estimé" : "LiDAR 5 m · axe estimé · FIS 2 105 m") : c.subtitle);
    this.text("course-gates", String(c.gates.length));
    this.text("course-length", Math.round(remainingOnSnow(0, c)) + " m");
    this.text("course-drop", Math.round(c.length * c.grade) + " m");
    this.text("course-ski", Math.round(eq.length * 100) + " cm");
    this.text("course-radius", String(eq.radius));
    const best = this.bestTime(c.id);
    this.text("event-best", best === undefined ? "Aucun chrono" : formatTime(best));
    const open = this.progress.data.circuits[c.id] ?? 0, circuit = racedCircuit(open, this.settings.circuits?.[c.id]);
    const leader = startList(c, circuit, this.settings.weather)?.leader;
    const place = this.el.querySelector<HTMLElement>("#event-circuit")!;
    place.innerHTML = open ? `<select aria-label="Circuit">${circuitOptions(open, circuit)}</select>` : CIRCUITS[circuit].name;
    place.querySelector("select")?.addEventListener("change", (e) => {
      (this.settings.circuits ??= {})[c.id] = Number((e.target as HTMLSelectElement).value) as Circuit;
      this.settingsChanged();
    });
    this.text("event-target", leader ? `${leader.name} ${formatTime(leader.time)}` : "—");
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
  /** Gate markers of the vertical course rail, by distance skied. */
  drawRail() {
    const c = COURSES[this.settings.course];
    const ticks = this.el.querySelector<HTMLElement>("#rail-ticks");
    if (!ticks || !c.length) return;
    const length = remainingOnSnow(0, c);
    ticks.innerHTML = c.gates
      .map((g) => `<i style="top:${(100 - (100 * remainingOnSnow(g.z, c)) / length).toFixed(2)}%"></i>`)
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
  /** Rank at the last gate, and the gap to the closest racer ahead. */
  setChase(chase: Chase | undefined) {
    const row = this.el.querySelector<HTMLElement>("#chase-row")!, last = this.shownRank;
    row.hidden = !chase;
    this.shownRank = chase?.rank ?? 0;
    if (!chase) return;
    this.text("chase-rank", ordinal(chase.rank));
    this.text("chase-name", chase.name);
    this.gap("chase-gap", chase.gap);
    // The rank lights up when a place is won or lost.
    row.classList.remove("up", "down");
    if (last && last !== chase.rank) {
      void row.offsetWidth;
      row.classList.add(chase.rank < last ? "up" : "down");
    }
  }
  /** Rank and gap to the best time, large for a moment. */
  callOut(name: string, chase: Chase) {
    const call = this.el.querySelector<HTMLElement>("#split-call")!;
    this.text("split-call-name", name);
    this.text("split-call-rank", ordinal(chase.rank));
    this.gap("split-call-gap", chase.lead);
    call.classList.toggle("first", chase.rank === 1);
    call.classList.add("show");
    clearTimeout(this.callTimer);
    this.callTimer = window.setTimeout(() => call.classList.remove("show"), 2800);
  }
  /** Past the finish line, the result takes the place of the instruments. */
  finished(chase: Chase) {
    this.setChase(chase);
    this.callOut("ARRIVÉE", chase);
    this.hud.classList.add("finished");
  }
  private gap(id: string, seconds: number) {
    this.text(id, signed(seconds));
    this.el.querySelector("#" + id)!.className = seconds <= 0 ? "ahead" : "behind";
  }
  /** Intermediate time, with its gap to the best one: of the racers to beat, or
   * of the skier on a course they did not race. */
  setSplit(index: number, time: number, gap?: number, chase?: Chase) {
    this.text("split", `INTER ${index + 1}  ${formatTime(time)}`);
    const delta = this.el.querySelector<HTMLElement>("#split-delta")!;
    delta.textContent = gap === undefined ? "" : signed(gap);
    delta.className = gap === undefined ? "" : gap <= 0 ? "ahead" : "behind";
    if (index !== this.shownSplit) {
      this.shownSplit = index;
      if (chase) this.callOut(`INTER ${index + 1}`, chase);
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
    this.setChase(undefined);
    this.el.querySelector("#split-call")!.classList.remove("show");
    this.hud.classList.remove("finished");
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
  close() {
    this.modal.hidden = true;
    this.modal.className = "modal-backdrop";
    this.modal.innerHTML = "";
  }
  panel(title: string, body: string, variant = "") {
    this.modal.className = "modal-backdrop" + (variant ? " modal-" + variant : "");
    this.modal.innerHTML = `<section class="panel ${variant ? "panel-" + variant : ""}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="panel-header"><div><small>ALPINE SKI PRO</small><h2>${title}</h2></div><button class="close icon-button" aria-label="Fermer">×</button></div>${body}</section>`;
    this.modal.hidden = false;
    this.modal.querySelector(".close")!.addEventListener("click", () => {
      this.close();
      if (!this.hud.hidden) this.resume();
    });
    // Enter after a fall must start another run, not switch the assistance on.
    this.modal.querySelector<HTMLButtonElement>(".panel button:not(.close):not(#restart-help)")?.focus({ preventScroll: true });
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
        `<div class="settings-grid"><label>Qualité graphique<select id="quality">${(["low", "medium", "high", "ultra"] as Quality[]).map((q, i) => `<option value="${q}" ${q === this.settings.quality ? "selected" : ""}>${["Faible", "Moyenne", "Élevée", "Ultra"][i]}</option>`).join("")}</select></label><label>Conditions<select id="weather">${(["clear", "overcast", "snow"] as Weather[]).map((q) => `<option value="${q}" ${q === this.settings.weather ? "selected" : ""}>${WEATHER_LABEL[q]}</option>`).join("")}</select></label><label>Assistance au pilotage<select id="assist">${ASSIST_LEVELS.map((l) => `<option value="${l.id}" ${l.id === normalizeAssistLevel(this.settings.assist) ? "selected" : ""}>${l.label}</option>`).join("")}</select></label><label>Rythme de jeu<select id="pace">${GAME_PACES.map((l) => `<option value="${l.id}" ${l.id === normalizeGamePace(this.settings.pace) ? "selected" : ""}>${l.label}</option>`).join("")}</select></label><label>Direction<select id="steering"><option value="keys" ${this.settings.steering !== "mouse" ? "selected" : ""}>Clavier ou manette</option><option value="mouse" ${this.settings.steering === "mouse" ? "selected" : ""}>Souris (gauche-droite)</option></select></label><label>Prise de carre<select id="edge"><option value="racer" ${this.settings.edge !== "player" && this.settings.edge !== "manual" ? "selected" : ""}>Dosée par le skieur</option><option value="player" ${this.settings.edge === "player" ? "selected" : ""}>Directe : flèche = carre à fond</option><option value="manual" ${this.settings.edge === "manual" ? "selected" : ""}>Manuelle sans anticipation</option></select></label></div><div class="toggles">${[
          ["sound", "Ambiance sonore"],
          ["ghost", "Fantôme du meilleur chrono"],
          ["edges", translator(this.settings.language)("Télémétrie (carres, appuis, FPS)")],
          ["autoPerformance", "Fluidité automatique"],
          ["motionBlur", "Flou de vitesse en bordure (rythme Course)"],
        ]
          .map(
            ([id, name]) =>
              `<label>${name}<input type="checkbox" id="${id}" ${(id === "motionBlur" ? this.settings.motionBlur !== false : this.settings[id as "sound" | "ghost" | "edges" | "autoPerformance"]) ? "checked" : ""}></label>`,
          )
          .join("")}</div><button id="apply" class="primary">APPLIQUER ${checkIcon}</button><details class="credits"><summary>Notes, sources et licences</summary><p class="footnote">Les courses assistées ne modifient pas les records en simulation. La fluidité automatique ajuste légèrement la résolution et les ombres uniquement si nécessaire. Le rythme Calme ou Détente ralentit l’horloge de course sans changer la physique : vitesses et chronos restent ceux de la course. La brume réduit la visibilité et l’adhérence. Une course en cours recommence si le rendu est reconstruit. ${retail ? "Effets de jeu synthétisés en temps réel. Données © OpenStreetMap contributors et Overture Maps Foundation (ODbL), © swisstopo, geoland.at et Regione del Veneto. Consultez Crédits au menu principal pour les licences et les données ouvertes." : `Musique, impacts et public créés avec <a href="https://elevenlabs.io" target="_blank" rel="noopener noreferrer">ElevenLabs</a>.</p><p class="footnote">Relief : <a href="https://idt2.regione.veneto.it/nuovo-dtm-derivato-da-dati-lidar/" target="_blank" rel="noopener">Regione del Veneto – L.R. n. 28/76 – Formazione della Carta Tecnica Regionale</a> · <a href="https://www.swisstopo.admin.ch/fr/modele-altimetrique-swissalti3d" target="_blank" rel="noopener">swissALTI3D © swisstopo</a> (Adelboden, Wengen) · <a href="https://www.data.gv.at/katalog/dataset/dgm" target="_blank" rel="noopener">DGM Österreich © offene Daten Österreichs, CC BY 3.0 AT</a> (Schladming) · <a href="https://esa-worldcover.org" target="_blank" rel="noopener">ESA WorldCover 2021, CC BY 4.0</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors (ODbL)</a>. Tracés et portes estimés, non officiels. Montagnes et villages : <a href="https://github.com/mapterhorn/mapterhorn" target="_blank" rel="noopener">Mapterhorn</a> (swissALTI3D © swisstopo, BEV, Land Salzburg, geoland.at, Provincia autonoma di Bolzano, Provincia autonoma di Trento, TINITALY © INGV) · contient des données Copernicus Sentinel modifiées (2021 et 2023) · <a href="https://docs.overturemaps.org/attribution/" target="_blank" rel="noopener">Overture Maps Foundation, © OpenStreetMap contributors (ODbL)</a>.</p><p class="footnote">Skieur : corps adapté du <a href="https://github.com/facebookresearch/MHR" target="_blank" rel="noopener">Momentum Human Rig © Meta</a> (<a href="${racerNotice}" target="_blank" rel="noopener">Apache 2.0</a>), visage d’après les <a href="https://www.blender.org/download/demo-files/" target="_blank" rel="noopener">Human Base Meshes de Blender Studio</a> (CC0). Personnage inventé.</p><p class="footnote">Licences du jeu · <a href="${rocketboxNotice}" target="_blank" rel="noopener">Personnel de piste</a> · <a href="${playcanvasNotice}" target="_blank" rel="noopener">PlayCanvas</a> · <a href="${barlowNotice}" target="_blank" rel="noopener">Barlow</a> · <a href="${condensedNotice}" target="_blank" rel="noopener">Barlow Condensed</a>`}</p></details>`,
      );
      this.modal.querySelector("#apply")!.addEventListener("click", () => {
        const quality = (this.modal.querySelector("#quality") as HTMLSelectElement).value as Quality;
        if(quality!==this.settings.quality)delete this.settings.graphics;
        this.settings.quality=quality;
        this.settings.weather = (this.modal.querySelector("#weather") as HTMLSelectElement).value as Weather;
        this.settings.assist = normalizeAssistLevel((this.modal.querySelector("#assist") as HTMLSelectElement).value);
        this.settings.pace = normalizeGamePace((this.modal.querySelector("#pace") as HTMLSelectElement).value);
        this.settings.steering = (this.modal.querySelector("#steering") as HTMLSelectElement).value === "mouse" ? "mouse" : "keys";
        this.settings.edge = (this.modal.querySelector("#edge") as HTMLSelectElement).value as EdgeControl;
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
        `<div class="gear-grid">${Object.values(EQUIPMENT).filter(e=>available(e.id))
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
          .join("")}</div><p class="footnote">Chaque discipline a son ski de course : SL 165 cm, GS 193 cm, SG 212 cm, DH 218 cm. Longueur, rayon, rigidité, accroche et réactivité influencent réellement la conduite.</p>`,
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
                    `<div class="${i === 0 ? "first" : ""}"><span class="rank">${i + 1}</span><span>${esc(EQUIPMENT[r.equipment]?.name ?? r.equipment)}<small>${new Date(r.date).toLocaleDateString("fr-FR")}</small></span><strong>${formatTime(r.time)}</strong><em>${i === 0 || best === undefined ? "" : signed(r.time - best)}</em></div>`,
                )
                .join("")
            : '<div class="empty-state">Votre première ligne reste à tracer.<br><small>Terminez une course sans manquer de porte pour inscrire votre temps.</small></div>'
        }</div>${previousBest === undefined ? "" : `<p class="footnote">Tracé précédent · meilleur temps ${formatTime(previousBest)}</p>`}<p class="footnote">Les performances locales ne sont pas vérifiées par un serveur.</p>`,
      );
    } else if (view === "career") {
      const xp = this.progress.data.xp;
      this.panel(
        "Carrière",
        `<div class="career-head"><div class="level">${this.progress.level}<small>NIVEAU</small></div><div><h3 id="athlete-name"></h3><p>${this.progress.data.completed} course(s) validée(s) · ${xp} XP</p><progress max="500" value="${xp % 500}"></progress><small class="xp-next">${500 - (xp % 500)} XP avant le niveau ${this.progress.level + 1}</small></div></div><label class="name-label">Nom du skieur<input id="skier-name" maxlength="32" placeholder="Votre nom"></label><button class="secondary" id="save-name">Enregistrer le profil</button><div class="milestones"><div class="${this.progress.data.completed > 0 ? "done" : ""}"><span>${this.progress.data.completed > 0 ? checkIcon : "01"}</span><h3>La première trace</h3><p>Terminer une course sans porte manquée.</p></div><div class="${this.progress.data.completed >= 5 ? "done" : ""}"><span>${this.progress.data.completed >= 5 ? checkIcon : "02"}</span><h3>Trouver son rythme</h3><p>Terminer 5 courses. +100 XP par course, +50 pour un record.</p></div><div class="${this.progress.level >= 3 ? "done" : ""}"><span>${this.progress.level >= 3 ? checkIcon : "03"}</span><h3>Prendre de l’altitude</h3><p>Atteindre le niveau 3.</p></div>${CIRCUITS.slice(1)
          .map((next, i) => {
            const done = (this.progress.data.circuits[this.settings.course] ?? 0) > i;
            return `<div class="${done ? "done" : ""}"><span>${done ? checkIcon : `0${i + 4}`}</span><h3>Circuit ${next.name}</h3><p>${DISCIPLINE_NAME[this.settings.course]} : un podium sur le circuit ${CIRCUITS[i].name}.</p></div>`;
          })
          .join("")}</div><p class="footnote">Profil et progression enregistrés sur ce navigateur. Championnats et équipement à débloquer restent à développer.</p>`,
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
      `<p class="panel-intro">${DISCIPLINE_NAME[c.id]} · ${esc(c.name)}<br><span>Le chronomètre est arrêté.</span></p><div class="pause-buttons"><button id="continue" class="menu-item primary-item">Reprendre <span>${this.key("Échap")}</span></button><button id="restart" class="menu-item">Recommencer <span>${this.key("R")}</span></button><button id="restart-film" class="menu-item">Recommencer avec la cinématique</button>${guide ? `<label class="menu-item menu-toggle">Trajectoire pointillée<input type="checkbox" id="race-line" ${guide.enabled ? "checked" : ""}></label>` : ""}<button id="home" class="menu-item">Menu de l’épreuve</button><a href="./" class="menu-item">Menu principal · changer de discipline</a></div><div class="pause-keys">${steerHint(this.settings.steering)} direction ${move("tuck")} schuss ${move("brake")} frein ${this.key("Espace")} impulsion ${this.key("C")} caméra ${this.key("G")} trajectoire</div>`,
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
  /** `field` holds the racers to beat, `opened` the circuit this run opens. */
  results(r: Result, best: boolean, training: boolean, assist: AssistLevel = "simulation", field?: Field, opened?: Circuit) {
    const course = COURSES[r.course];
    const ranked = r.valid && !training && assist === "simulation";
    // A run lost without assistance: offer the level that gets it finished.
    const offerHelp = !r.valid && assist === "simulation";
    const records = (this.progress.data.records[r.course] ?? []).filter((x) => x.valid);
    const mine = records.findIndex((x) => x.date === r.date && x.time === r.time);
    const others = records.filter((_, i) => i !== mine);
    const reference = others.length ? others.reduce((a, b) => (b.time < a.time ? b : a)) : undefined;
    const gap = r.valid && reference ? r.time - reference.time : undefined;
    const place = r.valid ? field?.finish(r.time) : undefined;
    const podium = place !== undefined && place.rank <= PODIUM;
    const badge = r.retirement
      ? "ABANDON · CHUTE (DNF)"
      : training
        ? "ENTRAÎNEMENT"
        : !r.valid
          ? r.missed
            ? "DISQUALIFIÉ · PORTE(S) MANQUÉE(S)"
            : "DISQUALIFIÉ · ARRIVÉE NON VALIDÉE"
          : assist !== "simulation"
            ? "COURSE ASSISTÉE"
            : [podium && (place.rank === 1 ? "VICTOIRE" : "PODIUM"), best && "NOUVEAU RECORD PERSONNEL"].filter(Boolean).join(" · ") || "COURSE TERMINÉE";
    const out = r.retirement ? "DNF" : r.valid ? "" : "DSQ";
    const rank = place?.rank ?? (ranked && mine >= 0 ? mine + 1 : undefined);
    const rankLabel = out ? "STATUT" : place ? (ranked ? "RANG" : "RANG INDICATIF") : ranked ? "RANG PERSO" : "STATUT";
    const gapCell = (d: number | undefined) => `<em class="${d === undefined ? "" : d <= 0 ? "ahead" : "behind"}">${d === undefined ? "" : signed(d)}</em>`;
    const gapLine = (d: number, note: string) => `<div class="result-gap ${d <= 0 ? "ahead" : "behind"}">${signed(d)} <small>${note}</small></div>`;
    const splitRows = r.splits
      .map((t, i) => {
        const at = r.missed ? undefined : field?.chase(SPLIT_GATES * (i + 1) - 1, t), ref = reference?.splits[i];
        return `<div><span>INTER ${i + 1}${at ? `<i>${ordinal(at.rank)}</i>` : ""}</span><b>${formatTime(t)}</b>${gapCell(at?.lead ?? (ref === undefined ? undefined : t - ref))}</div>`;
      })
      .join("");
    const splits = `<h3 class="section-title">Temps intermédiaires</h3><div class="splits">${splitRows || '<div class="empty-state">Aucun intermédiaire franchi.</div>'}<div class="split-finish"><span>${r.retirement ? "ABANDON" : "ARRIVÉE"}${place ? `<i>${ordinal(place.rank)}</i>` : ""}</span><b>${formatTime(r.time)}</b>${gapCell(place?.lead ?? gap)}</div></div>`;
    const stats = `<div class="result-stats"><div><strong>${r.passed ?? course.gates.length - r.missed} / ${course.gates.length}</strong><small>PORTES VALIDÉES</small></div><div><strong>${esc(EQUIPMENT[r.equipment].name)}</strong><small>ÉQUIPEMENT</small></div></div>`;
    const grid = field
      ? `<div>${this.ranking(r, field, out)}</div><div>${splits}${stats}</div>`
      : `<div>${splits}</div><div><h3 class="section-title">Vos meilleurs temps · ${r.course}</h3><div class="leaderboard compact">${
          records
            .slice(0, 5)
            .map(
              (x, i) =>
                `<div class="${i === mine ? "me" : ""}"><span class="rank">${i + 1}</span><span>${esc(this.progress.data.name || "Athlète")}<small>${new Date(x.date).toLocaleDateString("fr-FR")}</small></span><strong>${formatTime(x.time)}</strong></div>`,
            )
            .join("") || '<div class="empty-state">Aucun temps validé pour l’instant.</div>'
        }</div>${stats}</div>`;
    const footnote = training
      ? "Les entraînements ne modifient pas les records."
      : assist !== "simulation"
        ? `Assistance ${assistLabel(assist)} · chrono et rang indicatifs, hors records simulation.`
        : !r.valid
          ? "Le temps est affiché à titre indicatif et ne compte pas au classement."
          : this.progress.available
            ? "Résultat et progression enregistrés sur ce navigateur."
            : "Stockage indisponible : résultat conservé uniquement pour cette session.";
    this.panel(
      r.valid ? "Arrivée" : "Course terminée",
      `<div class="result-hero ${r.valid ? "" : "invalid"} ${ranked && (best || podium) ? "record" : ""}"><div class="result-rank"><small>${rankLabel}</small><strong>${out || (rank ?? "—")}</strong></div><div class="result-main"><div class="result-badge">${badge}</div><div class="result-time">${formatTime(r.time)}</div>${
        place && field ? gapLine(place.lead, place.rank === 1 ? `sur ${field.leader.name}` : `sur ${field.leader.name}, 1er`) : ""
      }${gap === undefined ? "" : gapLine(gap, "vs meilleur temps précédent")}</div>${field && ranked ? this.nextCircuit(r, field, opened) : ""}</div>${offerHelp ? '<div class="result-help"><p><b>Envie d’aller au bout ?</b> Avec l’aide « Intermédiaire », le jeu corrige la trajectoire et freine avant les virages serrés. Vous gardez la main ; le temps ne compte pas pour les records.</p><button id="restart-help" class="secondary">Relancer avec l’aide</button></div>' : ""}<div class="result-grid">${grid}</div><p class="footnote">${footnote}${field ? " Adversaires inventés, temps calculés par la physique du jeu." : ""}</p><div class="result-actions"><button id="again" class="primary">UNE AUTRE DESCENTE ${arrowIcon}</button><button id="restart-quick" class="secondary">Sans cinématique</button><button id="replay" class="secondary">Voir le replay</button><button id="home" class="text-button">Menu</button></div>`,
      "results",
    );
    this.modal.querySelector("#again")!.addEventListener("click", () => this.restart());
    this.modal.querySelector("#restart-quick")!.addEventListener("click", () => this.restartQuick());
    this.modal.querySelector("#restart-help")?.addEventListener("click", () => {
      this.settings.assist = "intermediate";
      this.settingsChanged();
      this.restartQuick();
    });
    this.modal.querySelector("#replay")!.addEventListener("click", () => {
      this.close();
      this.replay();
    });
    this.modal.querySelector("#home")!.addEventListener("click", () => this.home());
  }
  /** The podium and the lines around the skier. `out` replaces the rank and
   * the time of a run that does not count. */
  private ranking(r: Result, field: Field, out: string) {
    const lines = excerpt(field.standing(out ? Infinity : r.time, this.progress.data.name || "Athlète"), 8);
    const stopped = field.racers.filter((x) => x.time === undefined).map((x) => `${x.name} (porte ${x.gates.length + 1})`);
    return `<h3 class="section-title">Classement · circuit ${field.name}</h3><div class="leaderboard compact ranking">${lines
      .map((p, i) => {
        const none = p.player && out, skip = i === PODIUM && p.rank > PODIUM + 1;
        return `<div class="${i === 0 ? "first" : ""} ${p.player ? "me" : ""} ${skip ? "skip" : ""}"><span class="rank">${none ? out : p.rank}</span><span>${esc(p.name)} <small>${p.nation}</small></span><strong>${none ? "—" : formatTime(p.time)}</strong><em>${none || i === 0 ? "" : signed(officialGap(p.time, lines[0].time))}</em></div>`;
      })
      .join("")}</div>${stopped.length ? `<p class="ranking-out">Non classés : ${stopped.join(", ")}</p>` : ""}`;
  }
  /** The circuit this run opened, or what is missing for the podium that opens
   * the next one. */
  private nextCircuit(r: Result, field: Field, opened: Circuit | undefined) {
    const next = field.circuit + 1, short = officialGap(r.time, field.ranked[PODIUM - 1].time);
    if (opened !== undefined)
      return `<div class="result-next open"><b>Circuit ${CIRCUITS[opened].name} ouvert</b><p>Vos prochaines courses s’y disputent, contre des skieurs plus rapides.</p></div>`;
    if (next >= CIRCUITS.length || (this.progress.data.circuits[r.course] ?? 0) >= next || short <= 0) return "";
    return `<div class="result-next"><b>Podium à ${short.toFixed(2)} s</b><p>Il ouvre le circuit ${CIRCUITS[next].name}.</p></div>`;
  }
  toast(message: string) {
    this.text("toast", message);
    const el = this.el.querySelector("#toast")!;
    el.classList.add("show");
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => el.classList.remove("show"), 2600);
  }
}
