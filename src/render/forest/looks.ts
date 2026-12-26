import file from "./trees.json";

/** The trees of public/assets/forest/forest.glb, made by scripts/forest (docs/FORET.md). */
export type ConiferKind = "spruce" | "snowySpruce" | "pine" | "larch";
export interface Look {
  /** Name of its mesh in the file. */
  name: string;
  /** Height of the mesh (m), and its widest reach from the trunk. */
  height: number; radius: number;
  /** What its pictures show: from `foot` to `top`, `width` across (m). */
  foot: number; top: number; width: number;
  /** Its pictures in the atlas (texels; those with a negative height hang upside down), and the side of the tree each shows (radians, from +X towards -Z). */
  w: number; h: number; pictures: { x: number; y: number; turn: number }[];
}
export const ATLAS_SIZE = file.size;
/** What Blender found of the light in the crowns (scripts/forest/light.py). `sky`: light of the sky at a point of a distant tree, from the first
 * number of its light in the sun. `small`: light that a picture loses with its size. */
export const CROWN_LIGHT: { sky: number[]; small: number } = file.light;
export const LOOKS: Look[] = Object.entries(file.trees).map(([name, t]) => ({
  name, height: t.height, radius: t.radius, foot: t.foot, top: t.top, width: t.width, w: t.w, h: t.h,
  pictures: t.looks.map(({ x, y, turn }) => ({ x, y, turn })),
}));
const PREFIX: Record<ConiferKind, string> = { spruce: "spruce", snowySpruce: "snowy", pine: "pine", larch: "larch" };
const BY_KIND = Object.fromEntries(Object.entries(PREFIX).map(([kind, prefix]) =>
  [kind, LOOKS.map((look, k) => look.name.startsWith(prefix + "-") ? k : -1).filter(k => k >= 0)])) as Record<ConiferKind, number[]>;

/** Which of its species' trees one is, and which of its pictures stands for it far away. */
export function lookOf(kind: ConiferKind, seed: number) {
  const own = BY_KIND[kind], pick = seed * own.length, k = own[Math.min(own.length - 1, Math.floor(pick))];
  const n = LOOKS[k].pictures.length;
  return { look: k, picture: Math.min(n - 1, Math.floor((pick % 1) * n)) };
}
