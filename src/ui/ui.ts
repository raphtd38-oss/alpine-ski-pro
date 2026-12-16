import { COURSES, EQUIPMENT } from "../game/course";
const DISCIPLINE_LABEL = { SG: "SUPER-G / SG", SL: "SLALOM / SL", GS: "SLALOM GÉANT / GS", DH: "DESCENTE / DH" } as const;
import { formatTime } from "../game/race";
import type { Progress } from "../game/storage";
import type { Discipline, Quality, Weather, Result } from "../game/types";
import { normalizeAssistLevel, assistLabel, type AssistLevel } from "../game/assist-level";
import rocketboxNotice from "../../docs/licenses/Rocketbox-MIT.txt?url&no-inline";
import playcanvasNotice from "../../docs/licenses/PlayCanvas-MIT.txt?url&no-inline";
import barlowNotice from "../../docs/licenses/Barlow-OFL.txt?url&no-inline";
import condensedNotice from "../../docs/licenses/BarlowCondensed-OFL.txt?url&no-inline";
const launchIcon =
  '<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 19 19 5M5 5h14v14"/></svg>';
const checkIcon =
  '<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="m4 12 5 5L20 6"/></svg>';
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
  suit: string;
  assist?: AssistLevel;
}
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
  constructor(
    public el: HTMLElement,
    public settings: Settings,
    public progress: Progress,
  ) {
    el.innerHTML = `<div class="vignette"></div><header id="header"><a class="brand" href="#" aria-label="Accueil Alpine Ski Pro"><svg viewBox="0 0 48 40"><path d="m2 33 17-27 10 16 6-9 11 20H2Z" fill="none" stroke="currentColor" stroke-width="3"/><path d="m13 16 6 4 5-5" fill="none" stroke="#fa6846" stroke-width="3"/></svg><span>ALPINE <b>SKI PRO</b><small>THE MOUNTAIN IS YOURS</small></span></a><nav><button data-nav="play" class="active">Jouer</button><button data-nav="career">Carrière</button><button data-nav="gear">Skieur</button></nav><button class="icon-button" data-nav="settings" aria-label="Paramètres"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3" fill="#142e3f"/><circle cx="16" cy="17" r="3" fill="#142e3f"/></svg></button></header>
  <main id="menu"><section class="hero"><div class="eyebrow"><i></i> SAISON 01 · LES ALPES</div><h1>LA MONTAGNE.<br>VOTRE <em>LIGNE.</em></h1><p>Le silence au départ. La morsure des carres.<br>Trouvez votre rythme, laissez votre trace. La trajectoire pointillée se règle dans le menu Pause.</p><div class="hero-actions"><button class="primary" id="play">PRENDRE LE DÉPART <span>${launchIcon}</span></button><button class="secondary" id="train">S’entraîner</button></div><nav class="discipline-links" aria-label="Disciplines" style="display:flex;gap:12px;align-items:center;margin-top:12px;flex-wrap:wrap"><a href="?discipline=SG" style="color:#fff">SG · Cortina</a><a href="?discipline=SL" style="color:#fff">SL · Schladming</a><a href="?discipline=GS" style="color:#fff">GS · Adelboden</a><a href="?discipline=DH" style="color:#fff">DH · Wengen</a></nav><div class="hint"><span class="key">A</span><span class="key">D</span> pour carver <span class="separator">/</span> <span class="key">W</span> pour la vitesse</div></section>
  <aside class="course-preview"><div class="preview-top"><span>VOTRE PROCHAINE DESCENTE</span><span class="live-dot">●</span></div><div class="course-title"><div><small id="discipline-label">SUPER-G / SG</small><h2 id="course-name">Cortina · Olympia delle Tofane</h2></div><svg class="route-art" viewBox="0 0 70 105"><path d="M45 5C-5 22 75 30 27 47S70 70 22 90" stroke="#f96c48" fill="none" stroke-width="2" stroke-dasharray="4 3"/><circle cx="45" cy="5" r="4" fill="white"/><circle cx="22" cy="90" r="4" fill="#f96c48"/></svg></div><div class="course-stats"><div><strong id="course-gates">42</strong><small>PORTES</small></div><div><strong id="course-length">2 105 <small>m</small></strong><small>DISTANCE</small></div><div><strong id="course-drop">635 <small>m</small></strong><small>DÉNIVELÉ</small></div></div><div class="course-link">DISCIPLINE SÉLECTIONNÉE</div></aside>
  <footer><span><i class="status-dot"></i> ALPINE SKI PRO · CIRCUIT ALPIN <b>·</b> 100 % NAVIGATEUR</span><a href="./" class="secondary">Menu principal</a><button data-nav="leaderboard">VOS RECORDS <span>${launchIcon}</span></button><span id="renderer-info">PLAYCANVAS ENGINE</span></footer></main>
  <section id="hud" hidden><div class="race-top"><div class="race-brand">ALPINE <b>SKI PRO</b><small id="hud-course">CORTINA · OLYMPIA DELLE TOFANE · SG</small></div><div class="timing"><small>TEMPS DE COURSE</small><strong id="time">00:00.00</strong><span id="split">À vous de tracer la ligne</span></div><div class="race-actions"><button id="change-camera" class="icon-button" aria-label="Changer de caméra" title="Changer de caméra"><svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><rect x="2.5" y="6" width="12" height="12" rx="2"/><path d="m14.5 10 6-3v10l-6-3z"/></svg></button><button id="pause" class="icon-button" aria-label="Pause"><span class="pause-bars"></span></button></div></div><div id="countdown" aria-live="polite"></div><div id="race-message"></div><div class="race-bottom"><div class="speed"><strong id="speed">0</strong><span>KM/H</span><div class="speed-bar"><i id="speed-bar"></i></div></div><div class="race-instruments"><div class="gate-info"><span>PORTES <strong id="gates">0 / 42</strong></span><span id="race-status">EN PISTE</span></div><div class="course-progress"><i id="progress"></i></div><div class="edge-info"><span id="equipment-label">VELOCITY 205</span><span id="edge-label">CARRES 0°</span><span id="surface-label">NEIGE DAMÉE</span><span id="next-gate">PORTE 01 · 55 m</span></div><div class="race-keys"><span id="fps-meter" aria-label="Images par seconde">FPS —</span><span id="pilot-assist-label"></span><span> A / D &nbsp; DIRECTION <b>·</b> W &nbsp; VITESSE <b>·</b> S &nbsp; FREIN <b>·</b> ESPACE &nbsp; IMPULSION <b>·</b> C &nbsp; CAMÉRA <b>·</b> R &nbsp; RECOMMENCER</span></div></div><div class="altitude"><small>RESTANT</small><strong id="remaining">2105</strong><span>MÈTRES</span></div></div><div id="touch-controls" role="group" aria-label="Commandes tactiles">
    <button data-touch="left" aria-label="Tourner à gauche"><svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="m6 12 12-8v16Z"/></svg></button>
    <button data-touch="right" aria-label="Tourner à droite"><svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="m18 12-12-8v16Z"/></svg></button>
    <button data-touch="tuck" aria-label="Schuss, maintenir la position de recherche de vitesse">SCHUSS</button>
    <button data-touch="brake">FREIN</button>
  </div></section>
  <div id="replay-controls" hidden aria-label="Commandes du replay"><span class="replay-title">REPLAY · ANALYSEZ VOTRE TRAJECTOIRE</span><div class="replay-toolbar"><span id="replay-timecode">00:00.00 / 00:00.00</span><input id="replay-seek" aria-label="Position de la vidéo" type="range" min="0" max="1000" value="0"><div class="replay-speeds" aria-label="Vitesse de lecture"><button type="button" data-replay-speed="0.5">0,5×</button><button type="button" data-replay-speed="1" class="active">1×</button><button type="button" data-replay-speed="2">2×</button></div><span>CAMÉRA : C</span></div></div>
  <div id="modal" class="modal-backdrop" hidden></div><div id="toast" role="status"></div>`;
    this.menu = el.querySelector("#menu")!;
    this.hud = el.querySelector("#hud")!;
    this.modal = el.querySelector("#modal")!;
    el.querySelector("#play")!.addEventListener("click", () =>
      this.start(false),
    );
    el.querySelector("#train")!.addEventListener("click", () =>
      this.start(true),
    );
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
        this.el.querySelectorAll("[data-replay-speed]").forEach((b) =>
          b.classList.toggle("active", b === button),
        );
        this.onReplaySpeed(speed);
      }),
    );
    this.el.querySelector<HTMLInputElement>("#replay-seek")?.addEventListener(
      "input",
      (event) => {
        this.onReplaySeek(Number((event.target as HTMLInputElement).value) / 1000);
      },
    );
    this.updateCourse();
  }
  setReplayUI(on: boolean) {
    this.el.querySelector<HTMLElement>("#replay-controls")!.hidden = !on;
    this.el.querySelector<HTMLElement>("#touch-controls")!.hidden = on;
    this.hud.classList.toggle("in-replay", on);
    if (on) {
      this.el.querySelectorAll("[data-replay-speed]").forEach((b) =>
        b.classList.toggle("active", (b as HTMLElement).dataset.replaySpeed === "1"),
      );
    }
  }
  updateReplayTime(time: number, duration: number) {
    this.text("replay-timecode", `${formatTime(time)} / ${formatTime(duration)}`);
    const seek = this.el.querySelector<HTMLInputElement>("#replay-seek");
    if (seek) seek.value = String(Math.round(1000 * Math.max(0, Math.min(1,
      time / Math.max(0.001, duration)))));
  }
  text(id: string, text: string) {
    const el = this.el.querySelector("#" + id);
    if (el) el.textContent = text;
  }
  updateCourse() {
    const c = COURSES[this.settings.course];
    this.text("course-name", c.name);
    this.text("discipline-label", DISCIPLINE_LABEL[c.id]);
    this.text("course-gates", String(c.gates.length));
    this.text("course-length", Math.round(c.length) + " m");
    if(c.id!=="SG" && c.site) {
      this.el.querySelector(".course-link")!.textContent=c.subtitle.toUpperCase();
      const label=this.el.querySelector("#course-length")?.nextElementSibling;
      if(label) label.textContent="PROJECTION HORIZONTALE";
    } else if(c.gates.length===43) {
      this.el.querySelector(".course-link")!.textContent="LIDAR 5 M · AXE ESTIMÉ · FIS 2 105 M";
      const label=this.el.querySelector("#course-length")?.nextElementSibling;
      if(label) label.textContent="PROJECTION HORIZONTALE";
    }
    this.text("course-drop", Math.round(c.length * c.grade) + " m");
    this.text("hud-course", c.name.toUpperCase() + " · " + c.id);
    this.text(
      "equipment-label",
      EQUIPMENT[this.settings.equipment].name.toUpperCase(),
    );
  }
  setRace(on: boolean) {
    this.menu.hidden = on;
    this.el.querySelector<HTMLElement>(".vignette")!.hidden = on;
    this.hud.hidden = !on;
    this.el.querySelector<HTMLElement>("#header")!.hidden = on;
    this.el.classList.toggle("in-race", on);
    if (!on) this.setReplayUI(false);
    this.close();
  }
  close() {
    this.modal.hidden = true;
    this.modal.innerHTML = "";
  }
  panel(title: string, body: string) {
    this.modal.innerHTML = `<section class="panel" role="dialog" aria-modal="true" aria-label="${title}"><div class="panel-header"><div><small>ALPINE SKI PRO</small><h2>${title}</h2></div><button class="close icon-button" aria-label="Fermer">×</button></div>${body}</section>`;
    this.modal.hidden = false;
    this.modal.querySelector(".close")!.addEventListener("click", () => {
      this.close();
      if (!this.hud.hidden) this.resume();
    });
    this.modal.querySelector<HTMLButtonElement>("button")?.focus();
  }
  open(view: string) {
    if (view === "play") {
      this.close();
      return;
    }
    if (view === "settings") {
      this.panel(
        "À votre mesure",
        `<div class="settings-grid"><label>Qualité graphique<select id="quality">${(["low", "medium", "high", "ultra"] as Quality[]).map((q, i) => `<option value="${q}" ${q === this.settings.quality ? "selected" : ""}>${["Faible", "Moyen", "Élevé", "Ultra"][i]}</option>`).join("")}</select></label><label>Conditions<select id="weather">${(["clear", "overcast", "snow"] as Weather[]).map((q, i) => `<option value="${q}" ${q === this.settings.weather ? "selected" : ""}>${["Grand beau", "Ciel couvert", "Brume neigeuse"][i]}</option>`).join("")}</select></label><label class="assist-slider">Assistance au pilotage <output id="assist-value" for="assist">${assistLabel(normalizeAssistLevel(this.settings.assist))}</output><input id="assist" type="range" min="0" max="100" step="1" value="${normalizeAssistLevel(this.settings.assist)}" aria-label="Assistance au pilotage" aria-valuetext="${assistLabel(normalizeAssistLevel(this.settings.assist))}"><span class="assist-endpoints"><small>0 % · Manuel</small><small>100 % · Automatique</small></span></label></div><p class="footnote">Les courses assistées ne modifient pas les records en simulation.</p><div class="toggles">${[
          ["sound", "Ambiance sonore"],
          ["ghost", "Fantôme du meilleur chrono"],
          ["edges", "Télémétrie des carres"],
          ["autoPerformance", "Fluidité automatique (FPS maximum sans sacrifier les décors)"],
        ]
          .map(
            ([id, name]) =>
              `<label>${name}<input type="checkbox" id="${id}" ${this.settings[id as "sound" | "ghost" | "edges" | "autoPerformance"] ? "checked" : ""}></label>`,
          )
          .join(
            "",
          )}</div><p class="footnote">Musique, impacts et public créés avec <a href="https://elevenlabs.io" target="_blank" rel="noopener noreferrer">ElevenLabs</a>. La fluidité automatique ajuste légèrement la résolution et les ombres uniquement si nécessaire, sans limiter les FPS ; les décors et les animations restent visibles. Le choix Élevé ou Ultra détermine le niveau graphique maximal. La brume réduit la visibilité et l’adhérence. Une course en cours recommence si le rendu est reconstruit.</p><p class="footnote">Relief : <a href="https://idt2.regione.veneto.it/nuovo-dtm-derivato-da-dati-lidar/" target="_blank" rel="noopener">Regione del Veneto – L.R. n. 28/76 – Formazione della Carta Tecnica Regionale</a> · <a href="https://www.swisstopo.admin.ch/fr/modele-altimetrique-swissalti3d" target="_blank" rel="noopener">swissALTI3D © swisstopo</a> (Adelboden, Wengen) · <a href="https://www.data.gv.at/katalog/dataset/dgm" target="_blank" rel="noopener">DGM Österreich © geoland.at, CC BY 4.0</a> (Schladming) · <a href="https://esa-worldcover.org" target="_blank" rel="noopener">ESA WorldCover 2021, CC BY 4.0</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors (ODbL)</a>. Tracés et portes estimés, non officiels.</p><p class="footnote">Licences du jeu · <a href="${rocketboxNotice}" target="_blank" rel="noopener">Personnel de piste</a> · <a href="${playcanvasNotice}" target="_blank" rel="noopener">PlayCanvas</a> · <a href="${barlowNotice}" target="_blank" rel="noopener">Barlow</a> · <a href="${condensedNotice}" target="_blank" rel="noopener">Barlow Condensed</a></p><button id="apply" class="primary">APPLIQUER <span>${checkIcon}</span></button>`,
      );
      const assist=this.modal.querySelector<HTMLInputElement>("#assist")!;
      assist.oninput=()=>{const label=assistLabel(normalizeAssistLevel(assist.value));this.modal.querySelector("#assist-value")!.textContent=label;assist.setAttribute("aria-valuetext",label);};
      this.modal.querySelector("#apply")!.addEventListener("click", () => {
        this.settings.quality = (
          this.modal.querySelector("#quality") as HTMLSelectElement
        ).value as Quality;
        this.settings.weather = (
          this.modal.querySelector("#weather") as HTMLSelectElement
        ).value as Weather;
        this.settings.assist = normalizeAssistLevel(assist.value);
        for (const k of ["sound", "ghost", "edges", "autoPerformance"] as const)
          this.settings[k] = (
            this.modal.querySelector("#" + k) as HTMLInputElement
          ).checked;
        this.settingsChanged();
        this.close();
      });
    } else if (view === "gear") {
      this.panel(
        "Votre équipement de compétition",
        `<div class="gear-grid">${Object.values(EQUIPMENT)
          .map(
            (e) =>
              `<div class="gear-card selected"><div class="ski-illustration"><i></i><i></i></div><small>${e.id} / RACE SERIES</small><h3>${e.name}</h3><p>${Math.round(e.length * 100)} cm <b>·</b> Rayon ${e.radius} m</p><label>Accroche <meter min="0" max="1.2" value="${e.grip}"></meter></label><label>Réactivité <meter min="0" max="7" value="${e.response}"></meter></label><label>Stabilité <meter min="0" max="1" value="${e.stability}"></meter></label></div>`,
          )
          .join(
            "",
          )}</div><div class="suit-options">Combinaison ${["#eb552d", "#1688b0", "#e2c95e", "#e9f0ec"].map((hex) => `<button class="swatch" data-color="${hex}" style="background:${hex}" aria-label="Combinaison ${hex}"></button>`).join("")}</div><p class="footnote">Longueur, rayon, rigidité, accroche et réactivité influencent réellement la conduite. Chaque discipline a son ski de course : SL 165 cm, GS 193 cm, SG 212 cm, DH 218 cm. Vous pouvez encore personnaliser la combinaison.</p>`,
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
      this.panel(
        "Vos records",
        `<p class="panel-intro">${COURSES[this.settings.course].name} · Classement local sur ce navigateur, toutes conditions météo.</p><div class="leaderboard">${rows.length ? rows.map((r, i) => `<div><span class="rank">${String(i + 1).padStart(2, "0")}</span><span>${r.equipment}<small>${new Date(r.date).toLocaleDateString("fr-FR")}</small></span><strong>${formatTime(r.time)}</strong></div>`).join("") : '<div class="empty-state">Votre première ligne reste à tracer.<br><small>Terminez une course sans manquer de porte pour inscrire votre temps.</small></div>'}</div>${previousBest === undefined ? "" : `<p class="footnote">Tracé précédent · meilleur temps ${formatTime(previousBest)}</p>`}<p class="footnote">Les performances locales ne sont pas vérifiées par un serveur.</p>`,
      );
    } else if (view === "career") {
      this.panel(
        "Votre ascension",
        `<div class="career-head"><div class="level">${this.progress.level}<small>NIVEAU</small></div><div><h3 id="athlete-name"></h3><p>${this.progress.data.completed} course(s) validée(s) sur ce navigateur · ${this.progress.data.xp} XP</p><progress max="500" value="${this.progress.data.xp % 500}"></progress></div></div><label class="name-label">Nom du skieur<input id="skier-name" maxlength="32" placeholder="Votre nom"></label><button class="secondary" id="save-name">Enregistrer le profil</button><div class="milestones"><div><span>${this.progress.data.completed > 0 ? checkIcon : "01"}</span><h3>La première trace</h3><p>Terminer une course sans porte manquée.</p></div><div><span>${this.progress.data.completed >= 5 ? checkIcon : "02"}</span><h3>Trouver son rythme</h3><p>Terminer 5 courses. +100 XP par course, +50 pour un record.</p></div><div><span>${this.progress.level >= 3 ? checkIcon : "03"}</span><h3>Prendre de l’altitude</h3><p>Atteindre le niveau 3.</p></div></div><p class="footnote">Profil et progression locale fonctionnels. Championnats, récompenses et équipement à débloquer restent à développer.</p>`,
      );
      this.modal.querySelector("#athlete-name")!.textContent =
        this.progress.data.name;
      (this.modal.querySelector("#skier-name") as HTMLInputElement).value =
        this.progress.data.name;
      this.modal.querySelector("#save-name")!.addEventListener("click", () => {
        this.progress.data.name =
          (this.modal.querySelector("#skier-name") as HTMLInputElement).value
            .trim()
            .slice(0, 32) || "Athlète";
        this.progress.save();
        this.open("career");
      });
    }
  }
  paused(guide?: { enabled: boolean; change: (enabled: boolean) => void }) {
    this.panel(
      "Une respiration.",
      `<p class="panel-intro">La montagne peut attendre. Le chronomètre est arrêté.</p>${guide ? `<div class="toggles"><label>Trajectoire pointillée<input type="checkbox" id="race-line" ${guide.enabled ? "checked" : ""}></label></div>` : ""}<div class="pause-buttons"><button id="continue" class="primary">REPRENDRE <span>→</span></button><button id="restart" class="secondary">Recommencer</button><button id="restart-quick" class="secondary">Recommencer sans cinématique</button><button id="home" class="text-button">Retour à la piste</button><a href="./" class="secondary">Menu principal · changer de discipline</a></div>`,
    );
    const line = this.modal.querySelector<HTMLInputElement>("#race-line");
    if (guide && line) line.addEventListener("change", () => guide.change(line.checked));
    this.modal.querySelector("#continue")!.addEventListener("click", () => {
      this.close();
      this.resume();
    });
    this.modal
      .querySelector("#restart")!
      .addEventListener("click", () => this.restart());
    this.modal.querySelector("#restart-quick")!.addEventListener("click", () => this.restartQuick());
    this.modal
      .querySelector("#home")!
      .addEventListener("click", () => this.home());
  }
  results(r: Result, best: boolean, training: boolean, assist: AssistLevel = 0) {
    this.panel(
      r.valid ? "La ligne est à vous." : "Jusqu’au bout.",
      `<div class="result-badge ${r.valid ? "" : "invalid"}">${r.retirement ? "ABANDON · CHUTE (DNF)" : training ? "ENTRAÎNEMENT" : r.valid && assist!==0 ? "COURSE ASSISTÉE" : r.valid ? (best ? "NOUVEAU RECORD PERSONNEL" : "COURSE TERMINÉE") : (r.missed ? "DISQUALIFIÉ · PORTE(S) MANQUÉE(S)" : "DISQUALIFIÉ · ARRIVÉE NON VALIDÉE")}</div><div class="result-time">${formatTime(r.time)}</div><div class="result-stats"><div><strong>${r.passed ?? COURSES[r.course].gates.length - r.missed} / ${COURSES[r.course].gates.length}</strong><small>PORTES VALIDÉES</small></div><div><strong>${EQUIPMENT[r.equipment].name}</strong><small>ÉQUIPEMENT</small></div></div>${r.splits.length ? `<div class="splits">${r.splits.map((t, i) => `<span>INTER ${i + 1}<b>${formatTime(t)}</b></span>`).join("")}</div>` : ""}<p class="footnote">${training ? "Les entraînements ne modifient pas les records." : assist!==0 ? `Assistance ${assistLabel(assist)} · chrono indicatif, hors records simulation.` : r.valid ? (this.progress.available ? "Résultat et progression enregistrés sur ce navigateur." : "Stockage indisponible : résultat conservé uniquement pour cette session.") : "Le temps est affiché à titre indicatif et ne compte pas au classement."}</p><div class="result-actions"><button id="again" class="primary">UNE AUTRE DESCENTE <span>${launchIcon}</span></button><button id="restart-quick" class="secondary">Recommencer sans cinématique</button><button id="replay" class="secondary">Voir le replay</button><button id="home" class="text-button">Menu</button></div>`,
    );
    this.modal
      .querySelector("#again")!
      .addEventListener("click", () => this.restart());
    this.modal.querySelector("#restart-quick")!.addEventListener("click", () => this.restartQuick());
    this.modal.querySelector("#replay")!.addEventListener("click", () => {
      this.close();
      this.replay();
    });
    this.modal
      .querySelector("#home")!
      .addEventListener("click", () => this.home());
  }
  toast(message: string) {
    this.text("toast", message);
    const el = this.el.querySelector("#toast")!;
    el.classList.add("show");
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(
      () => el.classList.remove("show"),
      2600,
    );
  }
}
