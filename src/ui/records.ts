import type { Discipline, Result, Weather } from "../game/types";
import { gamePace } from "../game/game-pace";
import { bestSectors, compareSectors, type Sector } from "../game/records";
import { formatClock, formatTime, hundredths, SPLIT_INTERVAL } from "../game/timing";
import { isStockSetup, type SkiSetup } from "../game/ski-setup";

export const WEATHER_LABEL: Record<Weather, string> = {
  clear: "Grand beau", overcast: "Ciel couvert", snow: "Brume neigeuse",
};

export function sectorLabel(i: number, count: number) {
  const from = i === 0 ? "Départ" : `P${i * SPLIT_INTERVAL}`;
  const to = i === count - 1 ? "Arrivée" : `P${(i + 1) * SPLIT_INTERVAL}`;
  return `${from} → ${to}`;
}

export function formatGap(cs: number) {
  return `${cs < 0 ? "−" : cs > 0 ? "+" : ""}${(Math.abs(cs) / 100).toFixed(2)}`;
}

export function setupLabel(s: SkiSetup) {
  const decimal = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: 1 });
  return `${Math.round(s.length * 100)} cm · R ${decimal(s.radius)} m · Flex ${s.flex} % · Carre ${decimal(s.edgeAngle)}°`;
}

function dateLabel(date: string) {
  const d = new Date(date);
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString("fr-FR") : "Date inconnue";
}

function gapClass(delta: number) {
  return delta === 0 ? "" : delta < 0 ? "faster" : "slower";
}

function sectorTable(sectors: Sector[], againstIdeal: boolean) {
  if (!sectors.length) return '<p class="asp-note">Aucun temps intermédiaire exploitable pour cette manche.</p>';
  const compared = sectors[0].delta !== undefined;
  const scale = Math.max(1, ...sectors.map(s => Math.abs(s.delta ?? 0)));
  const loss = Math.max(0, ...sectors.map(s => s.delta ?? 0));
  const worst = sectors.findIndex(s => s.delta === loss);
  const rows = sectors.map(({ duration, delta }, i) => {
    const width = Math.abs(delta ?? 0) * 50 / scale;
    return `<tr>
      <th scope="row">${sectorLabel(i, sectors.length)}</th>
      <td>${formatClock(duration)}</td>
      ${delta === undefined ? "" : `<td class="${gapClass(delta)}">
        <span class="asp-gap-axis" aria-hidden="true"><i style="width:${width}%"></i></span>
        ${formatGap(delta)}</td>`}
    </tr>`;
  }).join("");
  return `${loss > 0 ? `<div class="asp-sector-focus" role="status">Plus grande perte
      <strong>${sectorLabel(worst, sectors.length)} · ${formatGap(loss)} s</strong></div>` : ""}
    <table class="asp-sectors">
    <thead><tr><th scope="col">Secteur</th><th scope="col">Durée</th>
      ${compared ? '<th scope="col">Écart (s)</th>' : ""}</tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <p class="asp-note">P${SPLIT_INTERVAL} = porte ${SPLIT_INTERVAL}.${!compared ? " Il faut une autre manche avec les mêmes intermédiaires pour comparer." :
    againstIdeal ? " Le temps idéal additionne vos meilleurs secteurs. Il ne compte pas au classement." :
    " Un écart négatif indique du temps gagné sur ce secteur."}</p>`;
}

interface EventCard {
  id: Discipline;
  title: string;
  place: string;
  color: string;
}

export type Rankings = Partial<Record<Discipline, { runs: Result[]; hasReplay: boolean }>>;

/** The lobby displays a lightweight summary. No terrain, physics or replay frames. */
export function showRecords(
  root: HTMLElement,
  events: readonly EventCard[],
  rankings: Rankings,
  selected: Discipline | undefined,
  loadSetup: (d: Discipline, s: SkiSetup) => void,
  watchBest: (d: Discipline) => void,
) {
  root.innerHTML = `<div class="asp-page asp-times">
    <div class="asp-kicker">CHRONOMÉTRAGE</div><h1>Vos records</h1>
    <p>Vos dix meilleurs temps en simulation par tracé, sur ce navigateur.</p>
    <div class="asp-times-events" role="group" aria-label="Choisir une discipline">
      ${events.map(c => {
        const first = rankings[c.id]?.runs[0];
        return `<button data-event="${c.id}" style="--event:${c.color}">
          <span>${c.title}</span><b>${first ? formatTime(first.time) : "—"}</b>
          <small>${c.place}</small></button>`;
      }).join("")}
    </div>
    <div id="asp-timing-detail"></div>
  </div>`;
  const detail = root.querySelector<HTMLElement>("#asp-timing-detail")!;
  const buttons = root.querySelectorAll<HTMLButtonElement>("[data-event]");

  function chooseEvent(c: EventCard) {
    buttons.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.event === c.id)));
    detail.style.setProperty("--event", c.color);
    const runs = rankings[c.id]?.runs ?? [];
    if (!runs.length) {
      detail.innerHTML = `<div class="asp-times-empty" role="status"><h2>${c.title} · ${c.place}</h2>
        <p>Terminez une course chronométrée en mode Simulation sans manquer de porte pour inscrire un temps.</p></div>`;
      return;
    }
    const option = (r: Result, i: number) => `<option value="${i}">N° ${i + 1} · ${formatTime(r.time)} · ${dateLabel(r.date)}</option>`;
    detail.innerHTML = `<div class="asp-times-columns">
      <section class="asp-times-run">
        <h2>${c.title} · ${c.place}</h2>
        <label>Manche à analyser<select id="asp-run">${runs.map(option).join("")}</select></label>
        <div id="asp-run-setup"></div>
      </section>
      <section class="asp-times-report">
        <h2>Analyse par secteur</h2>
        <label id="asp-ref-label">Comparer avec<select id="asp-reference"></select></label>
        <div id="asp-report"></div>
      </section>
    </div>`;
    const picker = detail.querySelector<HTMLSelectElement>("#asp-run")!;
    const reference = detail.querySelector<HTMLSelectElement>("#asp-reference")!;
    const setup = detail.querySelector<HTMLElement>("#asp-run-setup")!;
    const report = detail.querySelector<HTMLElement>("#asp-report")!;

    function chooseRun() {
      const current = runs[Number(picker.value)];
      const config = current.configuration;
      const gap = hundredths(current.time) - hundredths(runs[0].time);
      setup.innerHTML = `<div class="asp-run-clock"><strong>${formatTime(current.time)}</strong>
        <span>${current === runs[0] ? "Record personnel" : `${formatGap(gap)} s du record`}</span></div>
        ${current === runs[0] && rankings[c.id]?.hasReplay
          ? '<button class="asp-secondary" id="asp-watch-best">Revoir le record</button>' : ""}
        ${config ? `<p>${WEATHER_LABEL[config.weather]} · ${gamePace(config.pace).label}</p>
          <h3>Ski ${isStockSetup(c.id, config.setup) ? "de série" : "personnalisé"}</h3>
          <p>${setupLabel(config.setup)}</p>
          <button class="asp-secondary" id="asp-copy-setup">Ouvrir dans l’atelier</button>
          <p class="asp-note">Vous pourrez ajuster le ski avant d’enregistrer le réglage.</p>`
          : '<p class="asp-note">Les réglages de cette manche ne sont pas disponibles.</p>'}`;
      const copy = setup.querySelector<HTMLButtonElement>("#asp-copy-setup");
      if (copy && config) copy.onclick = () => loadSetup(c.id, { ...config.setup });
      setup.querySelector("#asp-watch-best")?.addEventListener("click", () => watchBest(c.id));

      const compatible = runs.map((r, i) => r !== current && current.splits.length &&
        current.splits.length === r.splits.length ? option(r, i) : "").join("");
      const ideal = bestSectors(runs, current);
      reference.innerHTML = compatible ? compatible +
        `<option value="ideal">Temps idéal · ${formatClock(ideal.reduce((sum, t) => sum + t, 0))}</option>` : "";
      detail.querySelector<HTMLElement>("#asp-ref-label")!.hidden = !compatible;

      function compare() {
        const againstIdeal = reference.value === "ideal";
        const other = !againstIdeal && compatible ? runs[Number(reference.value)] : undefined;
        const sectors = compareSectors(current, other);
        if (againstIdeal) sectors.forEach((s, i) => { s.delta = s.duration - ideal[i]; });
        report.innerHTML = sectorTable(sectors, againstIdeal);
      }
      reference.onchange = compare;
      compare();
    }
    picker.onchange = chooseRun;
    chooseRun();
  }

  buttons.forEach((button, i) => { button.onclick = () => chooseEvent(events[i]); });
  chooseEvent(events.find(c => c.id === selected) ?? events.find(c => rankings[c.id]?.runs.length) ?? events[0]);
}
