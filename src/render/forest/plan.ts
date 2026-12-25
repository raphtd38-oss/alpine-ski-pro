import type { Course, Quality } from "../../game/types";
import { courseEdgeDistance } from "../../game/course";
import { activeCortinaSurroundings } from "../../game/cortina-surroundings";
import { activeVenetoTerrain } from "../../game/veneto-terrain";
import { ENVIRONMENT_PROFILES, forestEcology } from "../environment-profile";
import { rng } from "../geometry";
import { LOOKS, lookOf, type ConiferKind } from "./looks";

/** One tree of a measured course: its foot on the snow, its species, its size. */
export interface Tree { x: number; y: number; z: number; kind: ConiferKind; height: number; seed: number }

/** Metres between two trees: 400 to the hectare in the best quality, as in the
 * managed spruce forests of the region; fewer on small machines. */
const SPACING: Record<Quality, number> = { low: 9, medium: 7, high: 5.6, ultra: 5 };

/** Where the trees stand: the measured tree cover (ESA WorldCover, 10 m) says
 * where there is forest, no stand is invented; species and size follow the
 * altitude. They stand on the exact 5 m surface, outside the nets. `folk`: the
 * people along the nets, who do not stand in the branches. */
export function plantForest(course: Course, quality: Quality, folk: readonly { x: number; z: number }[] = []): Tree[] {
  const measured = activeVenetoTerrain();
  if (!measured) return [];
  const trees: Tree[] = [], land = activeCortinaSurroundings(), random = rng(406), spacing = SPACING[quality];
  const beside = new Map<number, { x: number; z: number }[]>(), STRETCH = 8;
  for (const p of folk) for (const k of [-1, 0, 1]) { const key = Math.floor(p.z / STRETCH) + k; beside.set(key, [...beside.get(key) ?? [], p]); }
  const reach = ENVIRONMENT_PROFILES[quality].forestReach, m = measured.meta, w = m.nativeWindow ?? [0, 0, m.columns - 1, m.rows - 1];
  for (let zz = -200; zz < course.length + 260; zz += spacing) for (let off = -reach; off <= reach; off += spacing) {
    const z = zz + (random() - .5) * spacing * .9, x = measured.center(z) + off + (random() - .5) * spacing * .9;
    const roll = random(), pick = random(), grow = random(), seed = random();
    if (!measured.contains(x, z) || courseEdgeDistance(x, z, course) < 3) continue;
    // Clear the start and finish compounds.
    if ((z < 30 || z > course.length - 55) && Math.abs(x - measured.center(z)) < 90) continue;
    const [east, north] = measured.unproject(x, z), u = (east - m.east) / 5, v = (m.north - north) / 5;
    if (u < w[0] + 1 || u > w[2] - 1 || v < w[1] + 1 || v > w[3] - 1) continue;
    const slope = Math.hypot((measured.height(x + 3, z) - measured.height(x - 3, z)) / 6, (measured.height(x, z + 3) - measured.height(x, z - 3)) / 6);
    if (slope > .95) continue;
    const y = measured.height(x, z), life = forestEcology(y + m.startElevation, slope, .6);
    if (roll >= (land ? land.forest(east, north) : life.density) * .94) continue;
    const kind: ConiferKind = pick < life.larch ? "larch" : pick < life.larch + life.pine ? "pine" : pick < .62 ? "spruce" : "snowySpruce";
    // Norway spruce in the Ampezzo forests: 18-32 m, shorter near the tree line; one tree out of six is young.
    const height = (kind === "pine" ? 9 : kind === "larch" ? 14 : 16) * (grow < 1 / 6 ? .3 + 2.4 * grow : 1 + (grow - 1 / 6) * .9) * (.55 + .45 * life.treeline);
    const look = LOOKS[lookOf(kind, seed).look], crown = look.radius * height / look.height;
    if (beside.get(Math.floor(z / STRETCH))?.some(p => Math.hypot(p.x - x, p.z - z) < crown + .5)) continue;
    trees.push({ x, y, z, kind, height, seed });
  }
  return trees;
}
