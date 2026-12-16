import "@fontsource/barlow/latin-400.css";
import "@fontsource/barlow/latin-600.css";
import "@fontsource/barlow/latin-700.css";
import "@fontsource/barlow-condensed/latin-700.css";
import "./ui/style.css";
import "./ui/lobby.css";
import { readSettings, writeSettings } from "./game/settings";
import { assistLabel, normalizeAssistLevel } from "./game/assist-level";
import type { Discipline, Quality, Weather } from "./game/types";

const params = new URLSearchParams(location.search);
const courses = [
  { id:"SL", title:"Slalom", place:"Schladming", country:"AUT", piste:"Planai", tag:"TECHNIQUE", desc:"Enchaînez les changements de carres, les portes serrées et les combinaisons.", ski:"165 cm", color:"#e3a34d" },
  { id:"GS", title:"Géant", place:"Adelboden", country:"SUI", piste:"Chuenisbärgli", tag:"PRÉCISION", desc:"Maîtrisez la pression et les grandes courbes sur un relief exigeant.", ski:"193 cm", color:"#83c3df" },
  { id:"SG", title:"Super-G", place:"Cortina", country:"ITA", piste:"Olympia delle Tofane", tag:"VITESSE", desc:"Anticipez les compressions, les sauts et les trajectoires à haute vitesse.", ski:"212 cm", color:"#f18c76" },
  { id:"DH", title:"Descente", place:"Wengen", country:"SUI", piste:"Lauberhorn", tag:"ENGAGEMENT", desc:"Cherchez la vitesse et la stabilité sur les longues sections de glisse.", ski:"218 cm", color:"#b2c7a0" },
] as const;
type CourseCard = (typeof courses)[number];
const validDiscipline = (id: string | null): id is Discipline => courses.some(c=>c.id===id);

// Explicit deep links and developer inspection routes keep their original behavior.
if (validDiscipline(params.get("discipline")) || ["terrain","anatomie","quality"].some(k=>params.has(k))) {
  void import("./main");
} else {
  lobby();
}

function lobby() {
  const root = document.querySelector<HTMLElement>("#app")!;
  const settings = readSettings();
  let selected: CourseCard | undefined;
  let view = "race";
  root.classList.add("asp-lobby");
  document.querySelector<HTMLElement>("#game")!.hidden=true;
  document.querySelector("#loading")?.remove();
  root.innerHTML = `
  <div class="asp-scene" aria-hidden="true">
    <div class="asp-sky"></div>
    <svg class="asp-mountains" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="asp-far" x2="0" y2="1"><stop stop-color="#c8e1ef"/><stop offset="1" stop-color="#607c95"/></linearGradient>
        <linearGradient id="asp-near" x2="0.3" y2="1"><stop stop-color="#e9f1f4"/><stop offset="1" stop-color="#708da2"/></linearGradient>
        <linearGradient id="asp-shadow" x2=".6" y2="1"><stop stop-color="#465e75"/><stop offset="1" stop-color="#213d55"/></linearGradient>
        <linearGradient id="asp-slope" x2="0" y2="1"><stop stop-color="#92afc1"/><stop offset="1" stop-color="#182e43"/></linearGradient>
        <pattern id="asp-trees" width="26" height="46" patternUnits="userSpaceOnUse"><path fill="#183747" d="M13 0 4 20h5L0 35h10v11h6V35h10L17 20h5z"/></pattern>
      </defs>
      <path fill="url(#asp-far)" d="M0 480 90 360 155 389 260 208 302 255 355 179 421 260 492 219 558 335 651 251 700 330 803 155 885 232 948 189 1082 331 1154 265 1264 367 1393 217 1600 438V900H0Z"/>
      <path fill="url(#asp-near)" d="M0 630 137 460 200 482 330 290 386 342 432 314 512 467 585 398 683 533 795 413 918 205 978 281 1036 238 1168 420 1251 335 1342 456 1480 290 1600 439V900H0Z"/>
      <path fill="url(#asp-shadow)" d="m330 290 56 52 46-28 80 153-96-64-26 72-34-83-40 143-54 44zM918 205l60 76 58-43 132 182-105-71-17 105-49-103-32 40-47-89-36 137-87 75zM1480 290l120 149v151l-82-90-32-123-43 87-101 47z"/>
      <path fill="#f0f6f8" opacity=".65" d="m918 205 60 76 58-43 52 72-55-24-36 63-32-65-39 66-20-39-54 70zM330 290l56 52 46-28 41 79-50-37-31 36-40-44-54 72z"/>
      <path fill="url(#asp-slope)" d="M0 710Q300 555 620 670T1160 620Q1380 540 1600 650V900H0Z"/>
      <path fill="url(#asp-trees)" opacity=".7" d="M0 665 160 612 290 633 440 696 630 732 805 720 990 672 1160 624 1370 578 1600 635V900H0Z"/>
      <path fill="#b8cbd5" opacity=".8" d="M1170 627Q1060 710 1185 766T1510 900H1130Q1080 810 1034 774T1170 627Z"/>
    </svg>
    <div class="asp-mist"></div><div class="asp-shade"></div>
  </div>
  <div class="asp-shell">
    <header class="asp-header"><a href="./" class="asp-logo" aria-label="Accueil"><span class="asp-mark">△</span><span>ALPINE <b>SKI PRO</b><small>ALPINE RACING SIMULATION</small></span></a>
    <nav aria-label="Menu principal"><button data-view="race" aria-pressed="true">Jouer</button><button data-view="gear">Équipement</button><button data-view="records">Records</button><button data-view="settings">Paramètres</button><button data-view="help">Commandes</button></nav>
    <span class="asp-edition">ALPINE SERIES <i></i></span></header>
    <main class="asp-main" id="asp-content"></main>
    <footer class="asp-footer"><span>● &nbsp; SIMULATION ALPINE · 4 DISCIPLINES</span><span>PROGRESSION LOCALE · PLAYCANVAS</span></footer>
  </div>`;
  const content = root.querySelector<HTMLElement>("#asp-content")!;
  const esc = (s:string) => s.replace(/[&<>"']/g,c=>(({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"} as Record<string,string>)[c] ?? c));
  function launch(mode:"race"|"training") {
    if(!selected) return;
    const url=new URL(location.href);
    url.searchParams.set("discipline",selected.id);
    url.searchParams.set("launch",mode);
    location.assign(url.toString());
  }
  function open(next:string) {
    view=next;
    root.querySelectorAll<HTMLButtonElement>("[data-view]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.view===view)));
    render();
  }
  function render() {
    if(view==="race") {
      content.innerHTML=`<section class="asp-intro"><div class="asp-kicker">01 / CIRCUIT ALPIN</div><h1>La montagne.<br><em>Votre ligne.</em></h1><p>Quatre disciplines. Quatre terrains. Un seul objectif : maîtriser la descente.</p></section>
      <div class="asp-heading"><h2>Choisissez votre discipline</h2><span>01 — 04</span></div>
      <div class="asp-cards">${courses.map((c,i)=>`<button class="asp-card" data-course="${c.id}" aria-pressed="${selected?.id===c.id}" style="--accent:${c.color}"><span class="asp-card-top"><span>0${i+1} / ${c.country}</span><b>${c.id}</b></span><span class="asp-card-art" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span class="asp-card-name">${c.title}</span><span class="asp-card-place">${c.place} · ${c.piste}</span><span class="asp-card-tag">${c.tag} <b>↗</b></span></button>`).join("")}</div>
      <section class="asp-selection" aria-live="polite"><div><small>${selected ? selected.country+" / "+selected.place : "AUCUNE PISTE CHARGÉE"}</small><h2>${selected ? selected.title+" · "+selected.piste : "À vous de choisir"}</h2><p>${selected?.desc ?? "Sélectionnez une discipline pour préparer votre départ."}</p></div><div class="asp-actions"><button class="asp-primary" id="asp-race" ${selected?"":"disabled"}>COURSE CHRONOMÉTRÉE ↗</button><button class="asp-secondary" id="asp-training" ${selected?"":"disabled"}>ENTRAÎNEMENT</button></div></section>`;
      content.querySelectorAll<HTMLButtonElement>("[data-course]").forEach(b=>b.onclick=()=>{selected=courses.find(c=>c.id===b.dataset.course);render();content.querySelector<HTMLButtonElement>('[data-course="'+selected?.id+'"]')?.focus({preventScroll:true});});
      content.querySelector<HTMLButtonElement>("#asp-race")!.onclick=()=>launch("race");
      content.querySelector<HTMLButtonElement>("#asp-training")!.onclick=()=>launch("training");
    } else if(view==="settings") {
      content.innerHTML=`<div class="asp-page"><div class="asp-kicker">02 / CONFIGURATION</div><h1>Paramètres</h1><p>Personnalisez le rendu et les aides avant le chargement de la piste.</p><form id="asp-settings" class="asp-form"><label class="asp-assist">Assistance au pilotage <output id="asp-assist-value" for="asp-assist">${assistLabel(normalizeAssistLevel(settings.assist))}</output><input id="asp-assist" type="range" name="assist" min="0" max="100" step="1" value="${normalizeAssistLevel(settings.assist)}" aria-label="Assistance au pilotage" aria-valuetext="${assistLabel(normalizeAssistLevel(settings.assist))}"><span class="asp-assist-endpoints"><small>0 % · Manuel</small><small>100 % · Automatique</small></span><small>1 à 99 % : aide proportionnelle. Chronos assistés hors records simulation.</small></label><label>Qualité graphique<select name="quality">${["low","medium","high","ultra"].map((q,i)=>`<option value="${q}" ${settings.quality===q?"selected":""}>${["Faible","Moyenne","Élevée","Ultra"][i]}</option>`).join("")}</select></label><label>Météo<select name="weather">${["clear","overcast","snow"].map((q,i)=>`<option value="${q}" ${settings.weather===q?"selected":""}>${["Grand beau","Couvert","Neige / brume"][i]}</option>`).join("")}</select></label>${(["autoPerformance","sound","ghost","raceLine","edges"] as const).map((k,i)=>`<label class="asp-toggle">${["Fluidité automatique","Ambiance sonore","Fantôme personnel","Trajectoire assistée","Télémétrie des carres"][i]}<input type="checkbox" name="${k}" ${settings[k]?"checked":""}></label>`).join("")}<button class="asp-primary" type="submit">ENREGISTRER</button><p id="asp-save" role="status"></p></form></div>`;
      const form=content.querySelector<HTMLFormElement>("form")!;
      const assist=form.querySelector<HTMLInputElement>("#asp-assist")!;
      assist.oninput=()=>{const label=assistLabel(normalizeAssistLevel(assist.value));form.querySelector("#asp-assist-value")!.textContent=label;assist.setAttribute("aria-valuetext",label);};
      form.onsubmit=e=>{e.preventDefault();const data=new FormData(form);settings.assist=normalizeAssistLevel(data.get("assist"));settings.quality=data.get("quality") as Quality;settings.weather=data.get("weather") as Weather;for(const k of ["autoPerformance","sound","ghost","raceLine","edges"] as const)settings[k]=data.has(k);content.querySelector("#asp-save")!.textContent=writeSettings(settings)?"Préférences enregistrées.":"Stockage indisponible : les préférences ne seront pas conservées.";};
    } else if(view==="gear") {
      content.innerHTML=`<div class="asp-page"><div class="asp-kicker">03 / RACE DEPARTMENT</div><h1>Équipement</h1><p>Le ski est adapté automatiquement à la discipline sélectionnée.</p><div class="asp-gear">${courses.map(c=>`<div><span class="asp-ski" style="--accent:${c.color}"></span><h2>${c.title}</h2><p>${c.ski} · Ski de compétition</p></div>`).join("")}</div><h2>Combinaison</h2><div class="asp-swatches">${["#b71d38","#1688b0","#e2c95e","#e9f0ec"].map((color,i)=>`<button aria-label="${["Rouge","Bleue","Jaune","Blanche"][i]}" aria-pressed="${settings.suit===color}" data-suit="${color}" style="--suit:${color}"></button>`).join("")}</div><p role="status" id="asp-save"></p></div>`;
      content.querySelectorAll<HTMLButtonElement>("[data-suit]").forEach(b=>b.onclick=()=>{settings.suit=b.dataset.suit!;const ok=writeSettings(settings);render();content.querySelector("#asp-save")!.textContent=ok?"Combinaison enregistrée.":"Impossible d’enregistrer la combinaison.";content.querySelector<HTMLButtonElement>('[data-suit="'+settings.suit+'"]')?.focus();});
    } else if(view==="records") {
      const keys={SL:"alpine-ski-pro:sl-measured:v1:finish-v4",GS:"alpine-ski-pro:gs-measured:v1:finish-v4",SG:"alpine-ski-pro:cortina-2026:veneto-lidar-v4",DH:"alpine-ski-pro:dh-measured:v1:finish-v4"};
      const rows=courses.map(c=>{let best="—";let count=0;let name="";try{const save=JSON.parse(localStorage.getItem(keys[c.id])??"null");const times=(Array.isArray(save?.records?.[c.id])?save.records[c.id]:[]).filter((r:{valid?:boolean;time?:number;course?:string})=>r?.valid===true&&r.course===c.id&&Number.isFinite(r.time)&&Number(r.time)>0).map((r:{time:number})=>r.time);count=times.length;if(count){const cs=Math.round(Math.min(...times)*100);best=Math.floor(cs/6000)+":"+String(Math.floor(cs/100)%60).padStart(2,"0")+"."+String(cs%100).padStart(2,"0");}if(typeof save?.name==="string")name=save.name.slice(0,32);}catch{/* unavailable */}return `<div><span>${c.id} · ${c.place}<small>${esc(name)} · ${count} chrono(s) conservé(s)</small></span><strong>${best}</strong></div>`;}).join("");
      content.innerHTML=`<div class="asp-page"><div class="asp-kicker">04 / CHRONOMÉTRAGE</div><h1>Vos records</h1><p>Meilleurs temps validés dans ce navigateur, pour les tracés mesurés actuels. Pas de classement en ligne.</p><div class="asp-records">${rows}</div></div>`;
    } else {
      content.innerHTML=`<div class="asp-page"><div class="asp-kicker">05 / GUIDE DE PILOTAGE</div><h1>Commandes</h1><div class="asp-records">${[["A / D","Changer de direction"],["W","Schuss"],["S","Freiner"],["ESPACE","Impulsion"],["C","Changer de caméra"],["G","Afficher / masquer la trajectoire"],["R","Recommencer"],["ÉCHAP","Pause"]].map(([k,v])=>`<div><strong>${k}</strong><span>${v}</span></div>`).join("")}</div></div>`;
    }
  }
  root.querySelectorAll<HTMLButtonElement>("[data-view]").forEach(b=>b.onclick=()=>open(b.dataset.view!));
  render();
}
