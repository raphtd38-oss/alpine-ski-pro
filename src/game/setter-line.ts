import type { CourseCorridor } from "./types";

/** Terrain-following helpers shared by the course setter (course-setter.ts):
 * the expected speed along the piste and the smoothed "glide line" a setter
 * starts from. Moved unchanged from cortina-superg-set.ts. */
/** Speed model used to time the gates: gravity, snow friction with turning
 * losses (`mu`) and drag (rho 1.0 kg/m3, `cda` m2, 75 kg), capped at `vMax`.
 * Super-G default (mu 0.08, CdA 0.35) matched to the simulated skier
 * (95-115 km/h on the lower Cortina piste). */
export interface GlideModel { mu: number; cda: number; vMax: number }
export const SUPER_G_GLIDE: GlideModel = Object.freeze({ mu: .08, cda: .35, vMax: 36 });
export function glideSpeed(drops: readonly { ds: number; dh: number }[], v0 = 4, model: GlideModel = SUPER_G_GLIDE) {
  const g = 9.81, mu = model.mu, k = .5 * 1.0 * model.cda / 75;
  let v2 = v0 * v0;
  return drops.map(({ ds, dh }) => {
    v2 = Math.max(16, v2 + 2 * (g * dh - mu * g * ds - k * v2 * ds));
    return Math.sqrt(Math.min(v2, model.vMax * model.vMax));
  });
}

export type Terrain = { finishZ: number; startHeading?: number; center(z: number): number; height(x: number, z: number): number };
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export function halfWidthAt(corridor: CourseCorridor | undefined, z: number, side: number, fallback = 36) {
  if (!corridor) return fallback;
  const values = side < 0 ? corridor.left : corridor.right;
  const u = clamp((z - corridor.start) / corridor.step, 0, values.length - 1.000001);
  const i = Math.floor(u), t = u - i;
  return values[i] * (1 - t) + values[i + 1] * t;
}

/** Smoothed piste line: Gaussian over `sigma` m of ARC LENGTH (a traverse
 * moves little in z), kept `inset` m inside the nets; start and finish on
 * the axis. Super-G: 50 m and 12 m. */
export function glideLine(terrain: Terrain, corridor?: CourseCorridor, sigma = 50, inset = 12) {
  const end = terrain.finishZ;
  const raw: { z: number; x: number; s: number }[] = [];
  for (let z = -60; z <= end + 60 + 1e-6; z += 1) {
    const x = terrain.center(clamp(z, 0, end)), p = raw.at(-1);
    raw.push({ z, x, s: p ? p.s + Math.hypot(z - p.z, x - p.x) : 0 });
  }
  const smooth = raw.map(p => {
    let sz = 0, sx = 0, w = 0;
    for (let j = 0; j < raw.length; j++) {
      const d = raw[j].s - p.s;
      if (Math.abs(d) > 3 * sigma) continue;
      const k = Math.exp(-(d * d) / (2 * sigma * sigma)); sz += raw[j].z * k; sx += raw[j].x * k; w += k;
    }
    return { z: sz / w, x: sx / w };
  });
  const step = 2, xs: number[] = [];
  for (let z = 0, j = 1; z <= end + 1e-6; z += step) {
    while (j < smooth.length - 1 && smooth[j].z < z) j++;
    const a = smooth[j - 1], b = smooth[j], t = clamp((z - a.z) / Math.max(1e-9, b.z - a.z), 0, 1);
    let x = a.x + (b.x - a.x) * t;
    const centre = terrain.center(z), m = Math.hypot(1, (terrain.center(z + 1) - terrain.center(z - 1)) / 2);
    const lo = centre - (halfWidthAt(corridor, z, -1) - inset) * m, hi = centre + (halfWidthAt(corridor, z, 1) - inset) * m;
    // Where a rock wall brings one net close to the axis, the line moves away
    // from it; on a piste narrower than 2 x inset it keeps to the middle.
    x = lo <= hi ? clamp(x, lo, hi) : (lo + hi) / 2;
    // Start and finish stay on the measured axis (start wand and finish beam).
    const f = clamp(Math.min(z / 40, (end - z) / 40), 0, 1), k = f * f * (3 - 2 * f);
    xs.push(centre * (1 - k) + x * k);
  }
  return (z: number) => {
    const u = clamp(z / step, 0, xs.length - 1.000001), i = Math.floor(u), t = u - i;
    return xs[i] * (1 - t) + xs[i + 1] * t;
  };
}

