import type { RaceEquipment } from "../../game/athlete/ski";
import type { Stage } from "./body";
import { bodyCapsules } from "./clear";
import type { Figure } from "./figure";
import { add, turned, type Place, type V3 } from "./space";

/* What of the racer is on the snow: it is thrown and marked from there
 * (docs/NEIGE_PROJETEE.md). */

export interface Point { x: number; y: number; z: number }
/** A part of a fallen racer: its lowest point, its width, how deep it digs into
 * the piste (m) and whether it is on it. */
export interface Part extends Point { width: number; digs: number; touches: boolean }

/** What lies lower than this over the snow (m) slides on it: a fall keeps its
 * parts a centimetre off. */
const ON_SNOW = .025;
/** How deep (m) a fallen racer digs: the piste is hard, and the smooth suit
 * slides over it where the edge of a ski ploughs. */
const DIGS = { suit: .0015, ski: .006 } as const;
const inWorld = (stage: Stage, p: V3): Point => { const [x, y, z] = stage.toWorld(p); return { x, y, z }; };

/** Running edge of each ski as drawn, tail then tip: right then left. */
export function edgesOf(f: Figure, stage: Stage, e: RaceEquipment): [Point, Point][] {
  return f.mounts.map((m: Place) => {
    const at = (x: number, share: number) => add(m.at, turned(m.turn, [x, 0, share * e.length / 2])), x = at(-.032, 0)[1] < at(.032, 0)[1] ? -.032 : .032;
    return [inWorld(stage, at(x, -.94)), inWorld(stage, at(x, .86))];
  });
}
/** The parts of a fallen racer, in the same order at every drawing. */
export function partsOf(f: Figure, stage: Stage, e: RaceEquipment): Part[] {
  const ball = (p: V3, r: number, width: number, digs: number): Part => {
    const low: V3 = [p[0], p[1] - r, p[2]]; return { ...inWorld(stage, low), width, digs, touches: low[1] - stage.ground(p[0], p[2]) < ON_SNOW };
  };
  return [...bodyCapsules(f).flatMap(c => [ball(c.a, c.ra, 1.6 * c.ra, DIGS.suit), ball(c.b, c.rb, 1.6 * c.rb, DIGS.suit)]),
    ...f.mounts.flatMap(m => [-.9, 0, .8].map(share => ball(add(m.at, turned(m.turn, [0, .01, share * e.length / 2])), .01, .10, DIGS.ski)))];
}
