import { coverUnderpasses, groomV4Raster } from "./course-v4";
/** Measured race sites. Each one is a 5 m elevation raster plus the piste
 * axis, exported by tools/terrain (Cortina: export-cortina-veneto.py; the
 * others: export-site.py). The expected elevations are the documented start
 * and finish of the modelled race; an asset that does not match is refused.
 * `files` is the base name of the raster, `context` of the regional relief. */
export const MEASURED_SITES = Object.freeze({
  cortina: { crs: "EPSG:7795", startElevation: 2195, finishElevation: 1560, files: "cortina-veneto", context: "cortina" },
  planai: { crs: "EPSG:32633", startElevation: 963.9, finishElevation: 749.9, files: "planai", context: "planai" },
  adelboden: { crs: "EPSG:2056", startElevation: 1729.1, finishElevation: 1309.1, files: "adelboden", context: "adelboden" },
  wengen: { crs: "EPSG:2056", startElevation: 1814, finishElevation: 1287, files: "wengen", context: "wengen" },
});
export type MeasuredSite = keyof typeof MEASURED_SITES;
/** Where a path passes under the race piste in a tunnel, in metres down the
 * course (OpenStreetMap: tunnel of the Mendelssohnweg under the Lauberhorn
 * piste). The summer survey dips there; the winter piste does not. */
export const UNDERPASSES: Readonly<Partial<Record<MeasuredSite, readonly number[]>>> = Object.freeze({ wengen: [770] });
export const isMeasuredSite = (s: unknown): s is MeasuredSite =>
  typeof s === "string" && Object.prototype.hasOwnProperty.call(MEASURED_SITES, s);

/** Native 5 m terrain: one triangular surface for drawing and contact.
 * Coordinates are metres, rigidly rotated from the site CRS (no length
 * scaling). The OSM axis is a piste proxy, not the race survey. */
export interface VenetoMeta {
  version: 1;
  /** Absent in the original Cortina asset. */
  site?: MeasuredSite;
  crs: string;
  columns: number; rows: number; spacing: 5;
  east: number; north: number; // centre of north-west raster cell
  start: [number, number]; direction: [number, number];
  startElevation: number; finishElevation: number;
  axis: [number, number][]; // [z,x] in game metres
  attribution: string;
  nativeWindow?: [number,number,number,number]; // inclusive racing raster bounds
}

export class VenetoTerrain {
  /** `startToleranceM`: how far z = 0 may lie from the 2195 m start altitude.
   * The raw asset must match to 0.1 m; the prepared surface carries the
   * start deck, dug up to ~2 m into the slope (see carveStartPlatform). */
  constructor(public readonly meta: VenetoMeta, private readonly data: Float32Array, startToleranceM = .1) {
    const m = meta, site = m.site ?? "cortina";
    if (!isMeasuredSite(site)) throw new Error(`Unknown measured site ${String(site)}`);
    const expected = MEASURED_SITES[site];
    if (m.version !== 1 || m.crs !== expected.crs || m.spacing !== 5 ||
        !Number.isInteger(m.columns) || !Number.isInteger(m.rows) ||
        m.columns < 2 || m.rows < 2 || m.columns > 1200 || m.rows > 1200 ||
        data.length !== m.columns * m.rows ||
        ![m.east,m.north,...m.start,...m.direction,m.startElevation,m.finishElevation].every(Number.isFinite) ||
        Math.abs(Math.hypot(...m.direction)-1) > 1e-6 ||
        Math.abs(m.startElevation-expected.startElevation) > .1 ||
        Math.abs(m.finishElevation-expected.finishElevation) > .1 ||
        m.axis.length < 2 || m.axis.some(([z,x],i) =>
          !Number.isFinite(z) || !Number.isFinite(x) || (i > 0 && z <= m.axis[i-1][0])) ||
        Math.abs(m.axis[0][0]) > 1e-6 || Math.abs(m.axis[0][1]) > 1e-6 ||
        Math.abs(m.axis.at(-1)![1]) > 1e-5 ||
        data.some(h => !Number.isFinite(h) || h < 300 || h > 4500))
      throw new Error(`Invalid ${site} terrain asset`);
    if(m.nativeWindow) {
      const [a,b,c,d]=m.nativeWindow;
      if(!m.nativeWindow.every(Number.isInteger)||a<0||b<0||c>=m.columns||d>=m.rows||a>=c||b>=d)
        throw new Error("Invalid native race window");
    }
    if (Math.abs(this.height(0,0)) > startToleranceM ||
        Math.abs(this.height(0,this.finishZ)+m.startElevation-m.finishElevation) > .1)
      throw new Error("Terrain does not match the start and finish elevations");
  }
  get site(): MeasuredSite { return this.meta.site ?? "cortina"; }
  get finishZ() { return this.meta.axis.at(-1)![0]; }
  /** Heading (skier convention: 0 = +z, negative towards -x) at which the
   * measured piste leaves the start: the axis over its first 20 m, one
   * straight segment of the OSM way (-41.6 deg). The start house faces it. */
  get startHeading() { return Math.atan2(this.center(20), 20); }
  project(e: number, n: number): [number,number] {
    const [de,dn] = this.meta.direction;
    e -= this.meta.start[0]; n -= this.meta.start[1];
    return [e*dn-n*de, e*de+n*dn];
  }
  unproject(x: number,z: number): [number,number] {
    const [de,dn] = this.meta.direction;
    return [this.meta.start[0]+x*dn+z*de, this.meta.start[1]-x*de+z*dn];
  }
  private grid(x: number,z: number): [number,number] {
    const [e,n] = this.unproject(x,z);
    return [(e-this.meta.east)/5,(this.meta.north-n)/5];
  }
  contains(x: number,z: number) {
    const [u,v] = this.grid(x,z);
    return u >= 0 && v >= 0 && u <= this.meta.columns-1 && v <= this.meta.rows-1;
  }
  /** Index of the B–C triangle under a contact. An affine ground plane can
   * be reused while the moving ski stays inside this triangle. */
  triangleId(x:number,z:number) {
    const [u,v]=this.grid(x,z),m=this.meta;
    const i=Math.min(m.columns-2,Math.max(0,Math.floor(u)));
    const j=Math.min(m.rows-2,Math.max(0,Math.floor(v)));
    return 2*(j*m.columns+i)+(u-i+v-j>1?1:0);
  }
  height(x: number,z: number): number {
    const m = this.meta;
    let [u,v] = this.grid(x,z);
    // Edge clamp is solely a guard for cameras/off-map queries, not measured land.
    u = Math.max(0,Math.min(m.columns-1,u));
    v = Math.max(0,Math.min(m.rows-1,v));
    const i = Math.min(m.columns-2,Math.floor(u)), j = Math.min(m.rows-2,Math.floor(v));
    u -= i; v -= j;
    const k = j*m.columns+i, a = this.data[k], b = this.data[k+1],
      c = this.data[k+m.columns], d = this.data[k+m.columns+1];
    // Exactly the same diagonal used by chunks(): B-C.
    return (u+v <= 1 ? a+u*(b-a)+v*(c-a) :
      d+(1-u)*(c-d)+(1-v)*(b-d))-m.startElevation;
  }
  /** Affine fields of the ground in game X/Z whose whole-number level sets
   * are the edges of the B-C triangulation (lines u, v and u+v at whole
   * cells): a polygon that no level set crosses lies on one triangle. */
  creaseFields(): ((x:number,z:number)=>number)[] {
    return [(x,z)=>this.grid(x,z)[0],(x,z)=>this.grid(x,z)[1],(x,z)=>{const [u,v]=this.grid(x,z);return u+v;}];
  }
  /** Exact gradient of the rendered B-C triangle in game X/Z coordinates. */
  slope(x:number,z:number): [number,number] {
    const m=this.meta;
    const [u,v]=this.grid(x,z);
    const i=Math.min(m.columns-2,Math.max(0,Math.floor(u)));
    const j=Math.min(m.rows-2,Math.max(0,Math.floor(v)));
    const k=j*m.columns+i, far=u-i+v-j>1;
    const du=far ? this.data[k+m.columns+1]-this.data[k+m.columns] : this.data[k+1]-this.data[k];
    const dv=far ? this.data[k+m.columns+1]-this.data[k+1] : this.data[k+m.columns]-this.data[k];
    const [de,dn]=m.direction;
    return [(du*dn+dv*de)/m.spacing,(du*de-dv*dn)/m.spacing];
  }
  center(z: number): number {
    const axis = this.meta.axis;
    if (z <= 0 || z >= this.finishZ) return 0;
    let lo = 0, hi = axis.length-1;
    while (hi-lo > 1) { const mid = (lo+hi)>>1; if(axis[mid][0] <= z) lo=mid; else hi=mid; }
    const [a,x] = axis[lo], [b,y] = axis[hi];
    return x+(y-x)*(z-a)/(b-a);
  }
  /** Render chunks. `extent` crops the outer strips to [lastColumn, lastRow]
   * so that they end on whole cells of the regional relief (50 m). */
  *chunks(size = 64, farStep = 8, extent?: [number, number]) {
    const m=this.meta;
    const [c0,r0,c1,r1]=m.nativeWindow??[0,0,m.columns-1,m.rows-1];
    const lastColumn=Math.min(m.columns-1,extent?.[0]??m.columns-1);
    const lastRow=Math.min(m.rows-1,extent?.[1]??m.rows-1);
    if(lastColumn<c1||lastRow<r1) throw new Error("Render extent crops the native race window");
    const range=(a:number,b:number,step:number)=>{
      const out:number[]=[];
      for(let i=a;i<b;i+=step) out.push(i);
      out.push(b);
      return out;
    };
    const xNear=range(c0,c1,1),yNear=range(r0,r1,1);
    const yTop=range(0,r0,farStep),yBottom=range(r1,lastRow,farStep);
    const yAll=[...yTop.slice(0,-1),...yNear,...yBottom.slice(1)];
    // The four outer strips use exactly the same vertices at each shared
    // edge, preventing cracks. No approximate cells inside the racing window.
    const areas=[
      {xs:xNear,ys:yNear,native:true},
      {xs:xNear,ys:yTop,native:false},
      {xs:xNear,ys:yBottom,native:false},
      {xs:range(0,c0,farStep),ys:yAll,native:false},
      {xs:range(c1,lastColumn,farStep),ys:yAll,native:false},
    ];
    for(const {xs,ys,native} of areas)
      for(let j=0;j<ys.length-1;j+=size) for(let i=0;i<xs.length-1;i+=size) {
        const w=Math.min(size,xs.length-1-i),h=Math.min(size,ys.length-1-j);
        const positions:number[]=[],indices:number[]=[],uvs:number[]=[];
        for(let v=0;v<=h;v++) for(let u=0;u<=w;u++) {
          const col=xs[i+u],row=ys[j+v];
          const [x,z]=this.project(m.east+5*col,m.north-5*row);
          positions.push(x,this.data[row*m.columns+col]-m.startElevation,z);
          uvs.push(x/2,z/3);
        }
        for(let v=0;v<h;v++) for(let u=0;u<w;u++) {
          const a=v*(w+1)+u,b=a+1,c=a+w+1,d=c+1;
          indices.push(a,b,c,b,d,c);
        }
        yield {positions,indices,uvs,native};
      }
  }
}

let active: VenetoTerrain | undefined;
/** The measured site loaded last. Pass `site` to read it only when it is
 * that site: the game draws and simulates one site at a time. */
export const activeVenetoTerrain = (site?: MeasuredSite) =>
  site === undefined || active?.site === site ? active : undefined;
export async function loadVenetoTerrain(base: URL, site: MeasuredSite = "cortina"): Promise<VenetoTerrain> {
  const name = MEASURED_SITES[site].files;
  const [meta,bin] = await Promise.all([
    fetch(new URL(`${name}.json`,base)), fetch(new URL(`${name}.f32`,base)),
  ]);
  if(!meta.ok || !bin.ok) throw new Error(site === "cortina"
    ? "MNT Veneto absent : générer les actifs avec tools/terrain/export-cortina-veneto.py"
    : `MNT ${site} absent : générer les actifs avec tools/terrain/export-site.py ${site}`);
  const buffer=await bin.arrayBuffer();
  if(buffer.byteLength%4) throw new Error("Invalid Veneto binary length");
  const view=new DataView(buffer), values=new Float32Array(buffer.byteLength/4);
  for(let i=0;i<values.length;i++) values[i]=view.getFloat32(i*4,true);
  const metadata: VenetoMeta = await meta.json();
  if((metadata.site ?? "cortina") !== site) throw new Error(`Terrain asset ${name} is not ${site}`);
  const raw = new VenetoTerrain(metadata, values);
  const prepared = groomV4Raster(raw, values), under = UNDERPASSES[site];
  const groomed = under ? coverUnderpasses(new VenetoTerrain(metadata, prepared), prepared, under) : prepared;
  const candidate = new VenetoTerrain(metadata,
    carveStartPlatform(new VenetoTerrain(metadata, groomed), groomed), START_PLATFORM.maxCutM);
  // Never start the measured experiment with a truncated racing corridor.
  for(let z=-90;z<=candidate.finishZ+130;z+=5) for(const offset of [-70,70])
    if(!candidate.contains(candidate.center(z)+offset,z)) throw new Error(`MNT ${site} : couverture insuffisante du corridor`);
  if(candidate.meta.nativeWindow) {
    const [c0,r0,c1,r1]=candidate.meta.nativeWindow;
    for(let z=-90;z<=candidate.finishZ+130;z+=5) for(const offset of [-60,60]) {
      const [e,n]=candidate.unproject(candidate.center(z)+offset,z);
      const u=(e-candidate.meta.east)/5,v=(candidate.meta.north-n)/5;
      if(u<c0||u>c1||v<r0||v>r1) throw new Error("Race outside native LiDAR window");
    }
  }
  active=candidate;
  return candidate;
}

/** Level snow deck of the start house, dug into the measured slope. It is
 * laid out in the start frame (see start-gate.ts): `backZ`/`frontZ` run along
 * the start axis, which faces the piste (`startHeading`), and `halfWidth`
 * across it. The deck is flush with the measured snow just past the start
 * wand (`levelAtZ`; wand at 4.05 m). It covers the house (-1.12..3.33 m deep,
 * +/-4.05 m wide) plus about one raster cell diagonal (7 m) behind and beside
 * it, because the 5 m raster is interpolated between nodes and a deck turned
 * across the grid would otherwise tilt; in front, 4 m past the wand, where
 * the start ramp begins (measured: house floor level within 0.15 m, then
 * 5 %, 25 % and the natural 40-48 % at 6, 7 and 8+ m).
 * Built into the one raster used for drawing and contact, so both stay
 * identical. Around the deck, the earthwork offset (deck minus measured snow
 * at its nearest point) fades out quadratically over `bankM`. */
export const START_PLATFORM = Object.freeze({
  backZ: -9.6, frontZ: 8.3, halfWidth: 11.1, levelAtZ: 4.3, bankM: 8, maxCutM: 2.5,
});

export function carveStartPlatform(terrain: VenetoTerrain, original: Float32Array): Float32Array {
  const { columns, rows, east, north } = terrain.meta;
  const p = START_PLATFORM, output = original.slice(), heading = terrain.startHeading;
  const c = Math.cos(heading), s = Math.sin(heading);
  const world = (lateral: number, along: number): [number, number] =>
    [lateral * c + along * s, -lateral * s + along * c];
  const level = terrain.height(...world(0, p.levelAtZ));
  if (-level > p.maxCutM) throw new Error("Start deck deeper than the documented cut");
  const reach = Math.hypot(Math.max(-p.backZ, p.frontZ), p.halfWidth) + p.bankM + 5;
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
    const [x, z] = terrain.project(east + i * 5, north - j * 5);
    if (Math.abs(x) > reach || Math.abs(z) > reach) continue;
    const lateral = x * c - z * s, along = x * s + z * c;
    const an = Math.max(p.backZ, Math.min(p.frontZ, along));
    const ln = Math.max(-p.halfWidth, Math.min(p.halfWidth, lateral));
    const d = Math.hypot(lateral - ln, along - an);
    if (d >= p.bankM) continue;
    const k = j * columns + i;
    output[k] = d === 0 ? level + terrain.meta.startElevation
      : original[k] + (level - terrain.height(...world(ln, an))) * (1 - d / p.bankM) ** 2;
  }
  return output;
}
