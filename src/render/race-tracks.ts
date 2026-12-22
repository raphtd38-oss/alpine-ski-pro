import type { Discipline } from "../game/types";
import type { RacingLine } from "../game/racing-line";
import type { DyePoint } from "./fis-blue-dye";

/**
 * Traces of the racers who started before the player (bib 27).
 *
 * After a few starts the race line shows on the snow: thin parallel cuts,
 * faint on the straights where the skis run flat, deep and polished in the
 * turns where they are edged. The traces follow the same racing line as the
 * reference racer, so they also show the player where the course goes.
 * Visual only: grip and terrain do not change.
 */
const BAND: Record<Discipline, { width: number; stepM: number; loadG: number; speed: number }> = {
  // Usual race speeds, to turn a radius into a lateral load.
  SL: { width: 1.5, stepM: .75, loadG: 1.2, speed: 9 },
  GS: { width: 2.4, stepM: 1.25, loadG: 1.2, speed: 18 },
  SG: { width: 3.4, stepM: 1.5, loadG: 1.0, speed: 26 },
  DH: { width: 4.2, stepM: 1.75, loadG: 1.0, speed: 30 },
};
/** Texture length along the piste, metres. */
export const TRACK_REPEAT_M = 11;

/** Share of the full mark at a point of the line: flat skis hardly scratch. */
export function trackStrength(curvature: number, discipline: Discipline) {
  const { loadG, speed } = BAND[discipline];
  const load = Math.min(1, speed * speed * Math.abs(curvature) / 9.81 / loadG);
  return .28 + .72 * load * load * (3 - 2 * load);
}

/** One ribbon along the racing line, from the start gate to the finish. */
export function raceTrackPoints(line: RacingLine, discipline: Discipline, fromZ: number, toZ: number): DyePoint[] {
  const { width, stepM } = BAND[discipline];
  const points: DyePoint[] = [];
  let last = -Infinity;
  for (const sample of line.samples) {
    if (sample.z < fromZ || sample.z > toZ || sample.s - last < stepM) continue;
    last = sample.s;
    points.push({ x: sample.x, z: sample.z, width, alpha: trackStrength(sample.curvature, discipline) });
  }
  return points;
}

/** Tileable image of 26 pairs of ski cuts. Alpha is the depth of the mark. */
export function paintRaceTracks(ctx: CanvasRenderingContext2D, width: number, height: number, random: () => number) {
  ctx.clearRect(0, 0, width, height);
  // Snow polished by the passages, densest in the middle of the band.
  const polish = ctx.createLinearGradient(0, 0, width, 0);
  for (const [at, a] of [[0, 0], [.22, .05], [.5, .20], [.78, .05], [1, 0]] as const)
    polish.addColorStop(at, `rgba(150,172,196,${a})`);
  ctx.fillStyle = polish; ctx.fillRect(0, 0, width, height);
  const cut = (centre: number, swing: number, phase: number, lineWidth: number, style: string) => {
    ctx.strokeStyle = style; ctx.lineWidth = lineWidth; ctx.beginPath();
    for (let y = -4; y <= height + 4; y += 8)
      ctx.lineTo(centre + swing * Math.sin(2 * Math.PI * y / height + phase), y);
    ctx.stroke();
  };
  for (let racer = 0; racer < 26; racer++) {
    // Most racers pass within a ski length of each other; some are off line.
    const spread = (random() + random() + random()) / 3 - .5;
    const centre = width * (.5 + spread * .95), stance = width * (.05 + random() * .035);
    const swing = width * .018 * (random() - .5) * 2, phase = random() * 6.28, depth = .14 + random() * .38;
    for (const side of [-1, 1]) {
      const x = centre + side * stance;
      cut(x, swing, phase, width * (.004 + random() * .007), `rgba(96,122,152,${depth})`);
      cut(x + width * .009, swing, phase, width * .004, `rgba(250,253,255,${depth * .8})`); // crest of pushed snow
    }
  }
}
