import type { CourseCorridor } from "./types";
import { MEASURED_SITES, type MeasuredSite, type VenetoTerrain } from "./veneto-terrain";

/** Measured surroundings of the Cortina LiDAR window (see
 * tools/terrain/export-cortina-context.py and public/terrain/NOTICE.txt).
 * Regional relief: Terrain Tiles (EU-DEM/SRTM), 50 m, aligned on every tenth
 * LiDAR node; inside `lidarInner` the nodes ARE native LiDAR heights.
 * Land cover: ESA WorldCover 2021 (10 m) — the measured forest edges. */
export interface CortinaContextMeta {
  version: 1;
  /** Absent in the original Cortina asset. */
  site?: MeasuredSite;
  crs: string;
  spacing: number; columns: number; rows: number;
  east: number; north: number; // centre of the north-west node
  blendM: number;
  /** Regional node indices [i0, j0, i1, j1] of the rendered LiDAR rectangle. */
  lidarInner: [number, number, number, number];
  landcover: { file: string; spacing: number; columns: number; rows: number; east: number; north: number };
  attribution: string;
}

export const TREE_COVER = 10, BUILT_UP = 50, BARE = 60, SNOW_ICE = 70, WATER = 80;

export class CortinaSurroundings {
  constructor(
    public readonly meta: CortinaContextMeta,
    private readonly heights: Uint16Array,
    private readonly trees: Uint8Array,
    private readonly rocks: Uint8Array,
    private readonly classes: Uint8Array,
  ) {
    const m = meta, l = m.landcover;
    const cells = m.columns * m.rows;
    const site = MEASURED_SITES[m.site ?? "cortina"];
    if (m.version !== 1 || !site || m.crs !== site.crs || !(m.spacing > 0) ||
        heights.length !== cells || trees.length !== cells || rocks.length !== cells ||
        classes.length !== l.columns * l.rows || !(l.spacing > 0) ||
        m.lidarInner?.length !== 4 || !m.lidarInner.every(Number.isInteger) ||
        m.lidarInner[0] >= m.lidarInner[2] || m.lidarInner[1] >= m.lidarInner[3] ||
        m.lidarInner[2] >= m.columns || m.lidarInner[3] >= m.rows)
      throw new Error(`Invalid ${m.site ?? "cortina"} surroundings asset`);
  }
  private bilinear(layer: ArrayLike<number>, e: number, n: number, scale: number) {
    const m = this.meta;
    const u = Math.max(0, Math.min(m.columns - 1.000001, (e - m.east) / m.spacing));
    const v = Math.max(0, Math.min(m.rows - 1.000001, (m.north - n) / m.spacing));
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, k = j * m.columns + i;
    return scale * (layer[k] * (1 - fu) * (1 - fv) + layer[k + 1] * fu * (1 - fv) +
      layer[k + m.columns] * (1 - fu) * fv + layer[k + m.columns + 1] * fu * fv);
  }
  get site(): MeasuredSite { return this.meta.site ?? "cortina"; }
  /** Regional surface, metres above sea level. */
  elevation(e: number, n: number) { return this.bilinear(this.heights, e, n, .1); }
  treeFraction(e: number, n: number) { return this.bilinear(this.trees, e, n, 1 / 255); }
  rockFraction(e: number, n: number) { return this.bilinear(this.rocks, e, n, 1 / 255); }
  /** Raw regional node, for mesh building. */
  node(i: number, j: number) {
    const m = this.meta, k = j * m.columns + i;
    return { e: m.east + i * m.spacing, n: m.north - j * m.spacing,
      h: this.heights[k] * .1, tree: this.trees[k] / 255, rock: this.rocks[k] / 255 };
  }
  /** WorldCover class at the nearest 10 m node (0 outside the local grid). */
  landcover(e: number, n: number) {
    const l = this.meta.landcover;
    const i = Math.round((e - l.east) / l.spacing), j = Math.round((l.north - n) / l.spacing);
    if (i < 0 || j < 0 || i >= l.columns || j >= l.rows) return 0;
    return this.classes[j * l.columns + i];
  }
  /** Bilinear share of measured tree cover around a point (0..1). */
  forest(e: number, n: number) {
    const l = this.meta.landcover;
    const u = (e - l.east) / l.spacing, v = (l.north - n) / l.spacing;
    const i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i + 1 >= l.columns || j + 1 >= l.rows) return 0;
    const t = (a: number, b: number) => this.classes[b * l.columns + a] === TREE_COVER ? 1 : 0;
    const fu = u - i, fv = v - j;
    return t(i, j) * (1 - fu) * (1 - fv) + t(i + 1, j) * fu * (1 - fv) +
      t(i, j + 1) * (1 - fu) * fv + t(i + 1, j + 1) * fu * fv;
  }
}

/** FIS-scale bounds of the netted piste, in metres from the centre line.
 * `min` applies to forest edges; a rock wall can bring the nets down to
 * `wallMin`, at its foot. */
export const CORRIDOR_LIMITS = {
  min: 16, max: 36, forestMargin: 5, step: 5,
  /** Lateral grade (rise over run, away from the piste) of a rock wall: 45 deg. */
  wallGrade: 1, wallMargin: 2, wallMin: 6,
} as const;

/** Race envelope from the measured forest edges and rock walls along the
 * OSM axis. On each side, the nets stand `forestMargin` inside the first
 * continuous tree cover, bounded to 16..36 m (a 32..72 m wide piste), or
 * `wallMargin` before the foot of a rock wall (the measured relief rising
 * steeper than 45 deg, as along the Tofane Schuss), down to `wallMin`. The
 * envelope is smoothed so the nets never kink. Open meadows keep the 36 m
 * limit. */
export function measuredCorridor(terrain: Pick<VenetoTerrain, "center" | "finishZ" | "unproject" | "height">,
  surroundings: Pick<CortinaSurroundings, "forest">): CourseCorridor {
  const { min, max, forestMargin, step, wallGrade, wallMargin, wallMin } = CORRIDOR_LIMITS;
  const start = -90, end = terrain.finishZ + 140;
  const count = Math.ceil((end - start) / step) + 1;
  const raw = [[] as number[], [] as number[]];
  for (let k = 0; k < count; k++) {
    const z = start + k * step, x = terrain.center(z);
    const tx = terrain.center(z + 2.5) - terrain.center(z - 2.5), length = Math.hypot(tx, 5);
    const nx = 5 / length, nz = -tx / length; // unit normal towards +x
    for (const [s, side] of [[0, -1], [1, 1]] as const) {
      const at = (r: number): [number, number] => [x + side * nx * r, z + side * nz * r];
      let edge = max + forestMargin;
      // Two consecutive forested samples: a single 10 m pixel is not a forest edge.
      for (let r = 4, run = 0; r <= max + forestMargin; r += 2) {
        run = surroundings.forest(...terrain.unproject(...at(r))) > .5 ? run + 1 : 0;
        if (run >= 2) { edge = r - 2; break; }
      }
      let net = Math.max(min, Math.min(max, edge - forestMargin));
      // Foot of a rock wall: the relief rises steeper than wallGrade over 4 m.
      for (let r = 4; r <= net + wallMargin; r += 2)
        if ((terrain.height(...at(r + 2)) - terrain.height(...at(r - 2))) / 4 > wallGrade) {
          net = Math.max(wallMin, Math.min(net, r - 2 - wallMargin));
          break;
        }
      raw[s].push(net);
    }
  }
  // Minimum filter (nets never cross the forest edge) then a 40 m smoothing.
  const smooth = (values: number[]) => {
    const radius = Math.round(20 / step);
    const eroded = values.map((_, i) => Math.min(...values.slice(Math.max(0, i - 2), i + 3)));
    return eroded.map((_, i) => {
      let sum = 0, weight = 0;
      for (let d = -radius; d <= radius; d++) {
        const w = radius + 1 - Math.abs(d), v = eroded[Math.max(0, Math.min(count - 1, i + d))];
        sum += v * w; weight += w;
      }
      return Math.round(sum / weight * 100) / 100;
    });
  };
  return { start, step, left: smooth(raw[0]), right: smooth(raw[1]) };
}

let active: CortinaSurroundings | undefined;
export const activeCortinaSurroundings = (site?: MeasuredSite) =>
  site === undefined || active?.site === site ? active : undefined;

export async function loadCortinaSurroundings(base: URL, site: MeasuredSite = "cortina"): Promise<CortinaSurroundings> {
  const name = MEASURED_SITES[site].context;
  const metaResponse = await fetch(new URL(`${name}-context.json`, base));
  if (!metaResponse.ok) throw new Error(site === "cortina"
    ? "Environs de Cortina absents : tools/terrain/export-cortina-context.py"
    : `Environs de ${site} absents : tools/terrain/export-site.py ${site}`);
  const meta: CortinaContextMeta = await metaResponse.json();
  if ((meta.site ?? "cortina") !== site) throw new Error(`Context asset ${name} is not ${site}`);
  const [bin, cover] = await Promise.all([
    fetch(new URL(`${name}-context.bin`, base)), fetch(new URL(meta.landcover.file, base)),
  ]);
  if (!bin.ok || !cover.ok) throw new Error(`Environs de ${site} incomplets`);
  const raw = new Uint8Array(await bin.arrayBuffer()), cells = meta.columns * meta.rows;
  if (raw.byteLength !== cells * 4) throw new Error(`Invalid ${site} surroundings length`);
  const heights = new Uint16Array(cells);
  for (let i = 0; i < cells; i++) heights[i] = raw[2 * i] | raw[2 * i + 1] << 8;
  active = new CortinaSurroundings(meta, heights, raw.slice(2 * cells, 3 * cells),
    raw.slice(3 * cells, 4 * cells), new Uint8Array(await cover.arrayBuffer()));
  return active;
}
