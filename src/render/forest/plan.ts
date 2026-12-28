import type { Course, Quality } from "../../game/types";
import { courseEdgeDistance } from "../../game/course";
import { NET_LANE } from "../../game/soft-net";
import { activeCortinaSurroundings } from "../../game/cortina-surroundings";
import { activeVenetoTerrain, type VenetoTerrain } from "../../game/veneto-terrain";
import { ENVIRONMENT_PROFILES, forestEcology } from "../environment-profile";
import { rng } from "../geometry";
import { LOOKS, lookOf, type ConiferKind } from "./looks";

/** One tree of a measured course: its foot on the snow, its species, its size. */
export interface Tree { x: number; y: number; z: number; kind: ConiferKind; height: number; seed: number }

/** Metres between two trees: 400 to the hectare, as in the managed spruce forests of the region. */
const SPACING = 5;
/** Metres from the axis of the piste: up to there each tree stands on its own. Further on they are
 * painted with the mountains (scripts/mountains); over the last stretch both are mixed. */
export const WOODS_REACH = 1300, WOODS_FADE = 200;
/** Room for a trunk and for a racer's body beyond the lane that the nets need to stop him (m). */
const BARK = .8;
/** Metres kept between those trees and the end of the measured ground they stand on. */
const MARGIN = 20;

/** Part of the forest that stands tree by tree at a place, 1 near the piste, 0 where it is painted. */
export function woodsShare(terrain: VenetoTerrain, x: number, z: number) {
  const m = terrain.meta, end = terrain.finishZ, along = Math.max(0, Math.min(end, z));
  const [east, north] = terrain.unproject(x, z), smooth = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  const border = Math.min(east - m.east, m.north - north, m.east + m.spacing * (m.columns - 1) - east, north - m.north + m.spacing * (m.rows - 1));
  return Math.min(smooth((WOODS_REACH - Math.hypot(x - terrain.center(along), z - along)) / WOODS_FADE), smooth((border - MARGIN) / WOODS_FADE));
}

interface Planted extends Tree { rank: number; near: boolean }
const plans = new WeakMap<Course, { terrain: VenetoTerrain; trees: Planted[] }>();

/** Every tree of the best quality, near the piste and beyond. The measured tree cover (ESA WorldCover, 10 m) says
 * where there is forest, no stand is invented; species and size follow the altitude. They stand on the measured 5 m surface. */
function wholeForest(course: Course) {
  const terrain = activeVenetoTerrain(), land = activeCortinaSurroundings();
  if (!terrain || !land) return [];
  const known = plans.get(course);
  if (known?.terrain === terrain) return known.trees;
  const trees: Planted[] = [], random = rng(406), m = terrain.meta, w = m.nativeWindow ?? [0, 0, m.columns - 1, m.rows - 1];
  for (let zz = -WOODS_REACH; zz < terrain.finishZ + WOODS_REACH; zz += SPACING) for (let off = -WOODS_REACH; off <= WOODS_REACH; off += SPACING) {
    const z = zz + (random() - .5) * SPACING * .9, x = terrain.center(Math.max(0, Math.min(terrain.finishZ, z))) + off + (random() - .5) * SPACING * .9;
    const roll = random(), pick = random(), grow = random(), seed = random(), rank = random(), stay = random();
    if (!terrain.contains(x, z)) continue;
    const [east, north] = terrain.unproject(x, z);
    if (roll >= land.forest(east, north) * .94 || stay >= woodsShare(terrain, x, z)) continue;
    const u = (east - m.east) / m.spacing, v = (m.north - north) / m.spacing, near = u > w[0] + 1 && u < w[2] - 1 && v > w[1] + 1 && v < w[3] - 1;
    const slope = Math.hypot((terrain.height(x + 3, z) - terrain.height(x - 3, z)) / 6, (terrain.height(x, z + 3) - terrain.height(x, z - 3)) / 6);
    // Beside the piste nothing hides the foot of a tree on a cliff; further off, the steep forests of the valleys are left whole.
    if (slope > (near ? .95 : 1.3)) continue;
    if (near) {
      if (courseEdgeDistance(x, z, course) < NET_LANE + BARK) continue;
      // Clear the start and finish compounds.
      if ((z < 30 || z > course.length - 55) && Math.abs(x - terrain.center(z)) < 90) continue;
    }
    const y = terrain.height(x, z), life = forestEcology(y + m.startElevation, slope, .6);
    const kind: ConiferKind = pick < life.larch ? "larch" : pick < life.larch + life.pine ? "pine" : pick < .62 ? "spruce" : "snowySpruce";
    // Norway spruce in the Ampezzo forests: 18-32 m, shorter near the tree line; one tree out of six is young.
    const height = (kind === "pine" ? 9 : kind === "larch" ? 14 : 16) * (grow < 1 / 6 ? .3 + 2.4 * grow : 1 + (grow - 1 / 6) * .9) * (.55 + .45 * life.treeline);
    trees.push({ x, y, z, kind, height, seed, rank, near });
  }
  plans.set(course, { terrain, trees });
  return trees;
}

/** The trees around the piste, outside the nets, on the ground that the racers' camera draws. The other qualities
 * draw a part of the same forest. `folk`: the people along the nets, who do not stand in the branches. */
export function plantForest(course: Course, quality: Quality, folk: readonly { x: number; z: number }[] = []): Tree[] {
  const beside = new Map<number, { x: number; z: number }[]>(), STRETCH = 8, share = ENVIRONMENT_PROFILES[quality].forestShare;
  for (const p of folk) for (const k of [-1, 0, 1]) { const key = Math.floor(p.z / STRETCH) + k; beside.set(key, [...beside.get(key) ?? [], p]); }
  return wholeForest(course).filter(tree => {
    if (!tree.near || tree.rank >= share) return false;
    const look = LOOKS[lookOf(tree.kind, tree.seed).look], crown = look.radius * tree.height / look.height;
    return !beside.get(Math.floor(tree.z / STRETCH))?.some(p => Math.hypot(p.x - tree.x, p.z - tree.z) < crown + .5);
  });
}

/** The trees that stand further off, on the painted ground: up to WOODS_REACH from the axis. */
export function plantBeyond(course: Course, quality: Quality): Tree[] {
  const share = ENVIRONMENT_PROFILES[quality].forestShare;
  return wholeForest(course).filter(tree => !tree.near && tree.rank < share);
}
