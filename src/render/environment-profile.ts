import type { Quality } from "../game/types";

/** Renderer-only environment budget. Distances are metres, not simulation units.
 * `forestShare`: part of the trees that is drawn. */
export const ENVIRONMENT_PROFILES = {
  low:    { snowSize: 256, skyWidth: 768, anisotropy: 2, shadowDistance: 85,  treeDetail: 2, forestShare: .31 },
  medium: { snowSize: 512, skyWidth: 1024, anisotropy: 4, shadowDistance: 130, treeDetail: 3, forestShare: .51 },
  high:   { snowSize: 512, skyWidth: 1536, anisotropy: 8, shadowDistance: 180, treeDetail: 4, forestShare: .8 },
  ultra:  { snowSize: 1024, skyWidth: 2048, anisotropy: 12, shadowDistance: 240, treeDetail: 5, forestShare: 1 },
} as const satisfies Record<Quality, Record<string, number>>;
/** Anisotropy of the two procedural maps of the terrain shader. A rock pixel
 * reads them up to 27 times, so each extra sample costs 27 fetches, and their
 * soft noise gains nothing visible from it (docs/COUT_IMAGE.md). */
export const TERRAIN_MAP_ANISOTROPY = { low: 1, medium: 1, high: 2, ultra: 4 } as const satisfies Record<Quality, number>;

export type WinterSurface = "groomed" | "powder" | "ice" | "rock";
/** Majority face classification; never edits the DEM, gates or friction.
 * `rockFromM`: how far beyond the nets exposed rock may start. Measured
 * terrain flags only true walls (> 51 deg), which are never groomed, so it
 * lets them start just past the nets. */
export function winterSurface(edgeM: number, ice: number, rockVotes: number, rockFromM = 18): WinterSurface {
  if (rockVotes >= 2 && edgeM > rockFromM) return "rock";
  if (edgeM > 5) return "powder";
  if (edgeM < -5 && ice > .72) return "ice";
  return "groomed";
}

const clamp = (x: number) => Math.max(0, Math.min(1, x));
/** Bare share of a slope (tangent of its angle). Walls steeper than about 40 degrees hold no snow; bare ground
 * in the land cover (`rock`, 0..1) lowers that threshold: couloirs, scree under the walls. */
export function reliefBareness(slope: number, rock: number) {
  const threshold = .95 - .25 * clamp(rock), t = clamp((slope - threshold + .32) / .68);
  return t * t * (3 - 2 * t);
}
/** Continuous altitude bands and slope-dependent competition between species. */
export function forestEcology(elevation: number, slope: number, patch: number) {
  const treeline = clamp((2280 - elevation) / 240);
  const density = treeline * clamp(.38 + patch * .78) * (slope > .65 ? .67 : 1);
  const larch = .10 + .30 * clamp((elevation - 1700) / 500);
  const pine = .06 + .26 * clamp((elevation - 1950) / 300);
  return { treeline, density, larch, pine };
}

/** World-aligned limestone strata, with broad erosion and fine fractured beds. */
export function limestoneTint(x: number, y: number, z: number, broad: number, fine: number) {
  const bed = y * .19 + x * .034 + z * .012 + .8 * Math.sin(x * .045);
  const seam = Math.pow(.5 + .5 * Math.cos(bed), 12);
  const fracture = Math.pow(.5 + .5 * Math.sin(x * .082 + z * .063 + y * .021), 18);
  const stone = .46 + .19 * broad + .08 * fine + .10 * Math.sin(bed) - .13 * seam - .09 * fracture;
  return [clamp(stone * 1.03), clamp(stone * .96), clamp(stone * .88)] as const;
}

/** Soft visual exposure mask; the geometry and collision raster remain untouched. */
export function rockExposure(edgeM: number, slope: number, relativeHeight: number, noise: number) {
  const threshold = relativeHeight > -160 ? .47 + noise * .29 : .60 + noise * .32;
  const v=clamp((slope-threshold+.12)/.24);
  return clamp((edgeM-18)/20)*v*v*(3-2*v);
}
