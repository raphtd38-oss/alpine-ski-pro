import { coverUnderpasses, groomV4Raster, smoothPiste } from "./course-v4";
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

/** Finer snow over whole cells of the raster, `split` steps per 5 m cell. Its
 * border repeats the raster's triangles, so both surfaces meet without a step. */
export interface TerrainPatch {
  column: number; row: number; columns: number; rows: number; split: number;
  data: Float64Array; // elevations, (columns*split+1) x (rows*split+1)
}
/** The groomed piste: a smooth surface through the raster, on cells cut into
 * `split` steps. `cell` gives the block of each raster cell, -1 where the raster
 * keeps its two flat triangles; a block holds (split+1)² elevations, not rounded:
 * those on its edge lie on the flat triangles next to it. */
export interface SmoothPiste { split: number; cell: Int32Array; data: Float64Array }
type Field = (x: number, z: number) => number;
/** Affine fields whose whole-number level sets are the edges of the terrain
 * triangles; `finer` gives those of the finer snow around a point on it. */
export type CreaseFields = Field[] & { finer?: (x: number, z: number) => Field[] | undefined };

export class VenetoTerrain {
  /** `startToleranceM`: how far z = 0 may lie from the 2195 m start altitude.
   * The raw asset must match to 0.1 m; the prepared surface carries the
   * start deck, dug up to ~2 m into the slope (see startDeck). */
  constructor(public readonly meta: VenetoMeta, private readonly data: Float32Array, startToleranceM = .1,
    private readonly patch?: TerrainPatch, private readonly piste?: SmoothPiste) {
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
    if (patch) this.checkPatch(patch);
    if (Math.abs(this.height(0,0)) > startToleranceM ||
        Math.abs(this.height(0,this.finishZ)+m.startElevation-m.finishElevation) > .1)
      throw new Error("Terrain does not match the start and finish elevations");
  }
  private checkPatch(p: TerrainPatch) {
    const m=this.meta, w=p.columns*p.split+1, h=p.rows*p.split+1;
    if(![p.column,p.row,p.columns,p.rows,p.split].every(Number.isInteger)||p.split<1||p.columns<1||p.rows<1||
      p.column<0||p.row<0||p.column+p.columns>m.columns-1||p.row+p.rows>m.rows-1||p.data.length!==w*h)
      throw new Error("Invalid terrain patch");
    for(let j=0;j<h;j++) for(let i=0;i<w;i+=j===0||j===h-1?1:w-1) {
      const u=p.column+i/p.split, v=p.row+j/p.split;
      if(!(Math.abs(p.data[j*w+i]-this.elevation(u,v))<.002)) throw new Error("Terrain patch does not meet the snow around it");
    }
  }
  /** Whether raster coordinates lie on the finer patch. */
  private onPatch(u: number,v: number): boolean {
    const p=this.patch;
    return !!p&&u>=p.column&&v>=p.row&&u<=p.column+p.columns&&v<=p.row+p.rows;
  }
  get site(): MeasuredSite { return this.meta.site ?? "cortina"; }
  get finishZ() { return this.meta.axis.at(-1)![0]; }
  /** Heading (skier convention: 0 = +z, negative towards -x) at which the
   * measured piste leaves the start: the axis over its first 20 m, one
   * straight segment of the OSM way (41.6 deg). The start house faces it. */
  get startHeading() { return Math.atan2(this.center(20), 20); }
  /** A vector east/north, or a gradient, turned to the axes of the game: +z
   * runs from the start to the finish and +x to the LEFT of who looks that way.
   * The axes of the engine are right-handed with y up; with +x to the right,
   * piste and mountains would be their own mirror image (docs/ENDROIT.md). */
  turn(east: number, north: number): [number,number] {
    const [de,dn] = this.meta.direction;
    return [north*de-east*dn, east*de+north*dn];
  }
  /** A vector of the game turned back to east/north. */
  compass(x: number, z: number): [number,number] {
    const [de,dn] = this.meta.direction;
    return [z*de-x*dn, x*de+z*dn];
  }
  project(e: number, n: number): [number,number] {
    return this.turn(e-this.meta.start[0], n-this.meta.start[1]);
  }
  unproject(x: number,z: number): [number,number] {
    const [e,n] = this.compass(x,z);
    return [this.meta.start[0]+e, this.meta.start[1]+n];
  }
  private grid(x: number,z: number): [number,number] {
    const [e,n] = this.unproject(x,z);
    return [(e-this.meta.east)/5,(this.meta.north-n)/5];
  }
  contains(x: number,z: number) {
    const [u,v] = this.grid(x,z);
    return u >= 0 && v >= 0 && u <= this.meta.columns-1 && v <= this.meta.rows-1;
  }
  /** Block of the smooth piste under raster coordinates, or -1. */
  private block(u: number,v: number): number {
    const m=this.meta;
    return this.piste&&u>=0&&v>=0&&u<m.columns-1&&v<m.rows-1 ? this.piste.cell[Math.floor(v)*m.columns+Math.floor(u)] : -1;
  }
  /** Index of the B–C triangle under a contact. An affine ground plane can
   * be reused while the moving ski stays inside this triangle. */
  triangleId(x:number,z:number) {
    const [u,v]=this.grid(x,z),m=this.meta,p=this.patch;
    let first=m.columns*m.rows;
    if(p) {
      const w=p.columns*p.split;
      if(this.onPatch(u,v)) {
        const fu=(u-p.column)*p.split,fv=(v-p.row)*p.split;
        const fi=Math.min(w-1,Math.floor(fu)),fj=Math.min(p.rows*p.split-1,Math.floor(fv));
        return 2*(first+fj*w+fi)+(fu-fi+fv-fj>1?1:0);
      }
      first+=w*p.rows*p.split;
    }
    const i=Math.min(m.columns-2,Math.max(0,Math.floor(u)));
    const j=Math.min(m.rows-2,Math.max(0,Math.floor(v))), block=this.block(u,v);
    if(block>=0) {
      const n=this.piste!.split,fu=(u-i)*n,fv=(v-j)*n,fi=Math.floor(fu),fj=Math.floor(fv);
      return 2*(first+(block*n+fj)*n+fi)+(fu-fi+fv-fj>1?1:0);
    }
    return 2*(j*m.columns+i)+(u-i+v-j>1?1:0);
  }
  height(x: number,z: number): number {
    const [u,v] = this.grid(x,z);
    return this.elevation(u,v,this.patch)-this.meta.startElevation;
  }
  /** Elevation of the snow at raster coordinates; without the start deck `p`,
   * that of the snow it is dug into. */
  private elevation(u: number,v: number,p?: TerrainPatch): number {
    const block = p&&this.onPatch(u,v) ? -1 : this.block(u,v);
    let fu=u,fv=v,w=0,first=0,last=0,data:Float32Array|Float64Array=this.data;
    if(block>=0) {
      const s=this.piste!; last=s.split-1; w=s.split+1; first=block*w*w; data=s.data;
      fu=(u-Math.floor(u))*s.split; fv=(v-Math.floor(v))*s.split;
    } else if(p&&this.onPatch(u,v)) {
      last=p.columns*p.split-1; w=last+2; data=p.data;
      fu=(u-p.column)*p.split; fv=(v-p.row)*p.split;
    } else return this.coarse(u,v);
    const i=Math.min(last,Math.floor(fu)),j=Math.min((block>=0?last:p!.rows*p!.split-1),Math.floor(fv));
    fu-=i; fv-=j;
    const k=first+j*w+i,a=data[k],b=data[k+1],c=data[k+w],d=data[k+w+1];
    return fu+fv<=1 ? a+fu*(b-a)+fv*(c-a) : d+(1-fu)*(c-d)+(1-fv)*(b-d);
  }
  /** Elevation of the 5 m raster at raster coordinates. */
  private coarse(u: number,v: number): number {
    const m = this.meta;
    // Edge clamp is solely a guard for cameras/off-map queries, not measured land.
    u = Math.max(0,Math.min(m.columns-1,u));
    v = Math.max(0,Math.min(m.rows-1,v));
    const i = Math.min(m.columns-2,Math.floor(u)), j = Math.min(m.rows-2,Math.floor(v));
    u -= i; v -= j;
    const k = j*m.columns+i, a = this.data[k], b = this.data[k+1],
      c = this.data[k+m.columns], d = this.data[k+m.columns+1];
    // Exactly the same diagonal used by chunks(): B-C.
    return u+v <= 1 ? a+u*(b-a)+v*(c-a) : d+(1-u)*(c-d)+(1-v)*(b-d);
  }
  /** Affine fields of the ground in game X/Z whose whole-number level sets
   * are the edges of the B-C triangulation (lines u, v and u+v at whole
   * cells): a polygon that no level set crosses lies on one triangle. */
  creaseFields(): CreaseFields {
    const fields=(k:number):Field[]=>[(x,z)=>k*this.grid(x,z)[0],(x,z)=>k*this.grid(x,z)[1],
      (x,z)=>{const [u,v]=this.grid(x,z);return k*(u+v);}];
    const all:CreaseFields=fields(1),p=this.patch,s=this.piste;
    const patch=p&&fields(p.split), piste=s&&fields(s.split);
    if(p||s) all.finer=(x,z)=>{
      const [u,v]=this.grid(x,z);
      return this.onPatch(u,v) ? patch : this.block(u,v)>=0 ? piste : undefined;
    };
    return all;
  }
  /** Exact gradient of the rendered B-C triangle in game X/Z coordinates. */
  slope(x:number,z:number): [number,number] {
    const m=this.meta,p=this.patch;
    let [u,v]=this.grid(x,z), data:Float32Array|Float64Array=this.data, w=m.columns, rows=m.rows, spacing:number=m.spacing, first=0;
    if(p&&this.onPatch(u,v)) {
      u=(u-p.column)*p.split; v=(v-p.row)*p.split;
      data=p.data; w=p.columns*p.split+1; rows=p.rows*p.split+1; spacing/=p.split;
    } else {
      const block=this.block(u,v),s=this.piste!;
      if(block>=0) {
        u=(u-Math.floor(u))*s.split; v=(v-Math.floor(v))*s.split;
        data=s.data; w=rows=s.split+1; spacing/=s.split; first=block*w*w;
      }
    }
    const i=Math.min(w-2,Math.max(0,Math.floor(u)));
    const j=Math.min(rows-2,Math.max(0,Math.floor(v)));
    const k=first+j*w+i, far=u-i+v-j>1;
    const du=far ? data[k+w+1]-data[k+w] : data[k+1]-data[k];
    const dv=far ? data[k+w+1]-data[k+1] : data[k+w]-data[k];
    return this.turn(du/spacing,-dv/spacing);
  }
  center(z: number): number {
    const axis = this.meta.axis;
    if (z <= 0 || z >= this.finishZ) return 0;
    let lo = 0, hi = axis.length-1;
    while (hi-lo > 1) { const mid = (lo+hi)>>1; if(axis[mid][0] <= z) lo=mid; else hi=mid; }
    const [a,x] = axis[lo], [b,y] = axis[hi];
    return x+(y-x)*(z-a)/(b-a);
  }
  /** A corner of the finer snow in a chunk: that of the smooth piste around a cell of the raster, `i`, `j` steps
   * from its corner, or that of the patch, counted from the corner of the patch (`on`). Cells next to each other
   * share it (`known`, by position on both fine grids). */
  private finePoint(chunk:TerrainChunk,known:Map<number,number>,on:"piste"|"patch",column:number,row:number,i:number,j:number) {
    const m=this.meta,p=this.patch!,n=on==="patch"?p.split:this.piste!.split;
    const key=on==="patch" ? -1-j*(p.columns*n+1)-i : (row*n+j)*(m.columns*n+1)+column*n+i;
    let k=known.get(key);
    if(k===undefined) {
      const {positions,uvs,reach}=chunk;
      k=positions.length/3; known.set(key,k);
      while(reach!.length<k) reach!.push(m.spacing);
      const [x,z]=on==="patch" ? this.project(m.east+5*p.column+m.spacing/n*i,m.north-5*p.row-m.spacing/n*j) : this.project(m.east+5*(column+i/n),m.north-5*(row+j/n));
      const height=on==="patch" ? p.data[j*(p.columns*n+1)+i] : this.piste!.data[(this.piste!.cell[row*m.columns+column]*(n+1)+j)*(n+1)+i];
      positions.push(x,height-m.startElevation,z);
      uvs.push(x/2,z/3);
      // On the edge of the patch, the slope is that of the raster around it.
      reach!.push(on==="patch" ? m.spacing : m.spacing/2);
    }
    return k;
  }
  /** Corners of the finer snow that lie on a side of a cell of the raster, between its shares `from` and `to`:
   * those of its neighbour. Without them the edge of the cell would run past them, and through the rounding of the
   * screen the sky would show between both. Sides: west, north, east, south, from the north-west on each. */
  private onSide(chunk:TerrainChunk,known:Map<number,number>,column:number,row:number,side:number,from=0,to=1) {
    const next=[column-(side===0?1:0)+(side===2?1:0),row-(side===1?1:0)+(side===3?1:0)] as const, p=this.patch, out:number[]=[];
    const patch=!!p&&this.onPatch(next[0]+.5,next[1]+.5), n=patch ? p.split : this.block(...next)>=0 ? this.piste!.split : 1;
    for(let k=1;k<n;k++) if(k/n>from+1e-9&&k/n<to-1e-9) {
      if(patch) {
        const i=(column+(side===2?1:0)-p.column)*n,j=(row+(side===3?1:0)-p.row)*n;
        out.push(this.finePoint(chunk,known,"patch",0,0,side%2?i+k:i,side%2?j:j+k));
      } else out.push(side%2 ? this.finePoint(chunk,known,"piste",...next,k,side===1?n:0) : this.finePoint(chunk,known,"piste",...next,side===0?n:0,k));
    }
    return out;
  }
  /** Adds the triangle a, c, b, whose sides a-c and a-b may hold more corners, in order from a. */
  private static cut(indices:number[],a:number,c:number,b:number,ac:number[],ab:number[]) {
    const down=[a,...ac,c], across=[a,...ab,b];
    let i=1,j=1;
    indices.push(a,down[1],across[1]);
    while(i<down.length-1||j<across.length-1) {
      if(j===across.length-1||(i<down.length-1&&i/(down.length-1)<=j/(across.length-1))) { indices.push(down[i],down[i+1],across[j]); i++; }
      else { indices.push(down[i],across[j+1],across[j]); j++; }
    }
  }
  /** Adds a cell of the raster to a chunk, in `n` steps each way: `at` gives its corners. */
  private drawCell(chunk:TerrainChunk,known:Map<number,number>,column:number,row:number,n:number,at:(i:number,j:number)=>number) {
    const side=(which:number,k:number)=>this.onSide(chunk,known,column,row,which,k/n,(k+1)/n);
    for(let j=0;j<n;j++) for(let i=0;i<n;i++) {
      const a=at(i,j),b=at(i+1,j),c=at(i,j+1),d=at(i+1,j+1);
      VenetoTerrain.cut(chunk.indices,a,c,b,i===0?side(0,j):[],j===0?side(1,i):[]);
      VenetoTerrain.cut(chunk.indices,d,b,c,i===n-1?side(2,j).reverse():[],j===n-1?side(3,i).reverse():[]);
    }
  }
  /** Render chunks. `extent` crops the outer strips to [lastColumn, lastRow]
   * so that they end on whole cells of the regional relief (50 m). */
  *chunks(size = 64, farStep = 8, extent?: [number, number]): Generator<TerrainChunk> {
    const m=this.meta, p=this.patch;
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
        const w=Math.min(size,xs.length-1-i),h=Math.min(size,ys.length-1-j),known=new Map<number,number>();
        const positions:number[]=[],indices:number[]=[],uvs:number[]=[],reach:number[]=[],chunk:TerrainChunk={positions,indices,uvs,native,reach};
        for(let v=0;v<=h;v++) for(let u=0;u<=w;u++) {
          const col=xs[i+u],row=ys[j+v];
          const [x,z]=this.project(m.east+5*col,m.north-5*row);
          positions.push(x,this.data[row*m.columns+col]-m.startElevation,z);
          uvs.push(x/2,z/3);
        }
        for(let v=0;v<h;v++) for(let u=0;u<w;u++) {
          if(native&&p&&this.onPatch(xs[i+u]+.5,ys[j+v]+.5)) continue; // drawn finer below
          const a=v*(w+1)+u,column=xs[i+u],row=ys[j+v];
          if(!native) indices.push(a,a+w+1,a+1,a+1,a+w+1,a+w+2);
          else if(this.block(column,row)>=0) this.drawCell(chunk,known,column,row,this.piste!.split,(q,r)=>this.finePoint(chunk,known,"piste",column,row,q,r));
          else this.drawCell(chunk,known,column,row,1,(q,r)=>a+q+r*(w+1));
        }
        yield {positions,indices,uvs,native,reach:reach.length?reach:undefined};
      }
    if(!p) return;
    const w=p.columns*p.split, h=p.rows*p.split, step=m.spacing/p.split, known=new Map<number,number>();
    const positions:number[]=[],indices:number[]=[],uvs:number[]=[],reach:number[]=[],chunk:TerrainChunk={positions,indices,uvs,native:true,reach};
    for(let v=0;v<=h;v++) for(let u=0;u<=w;u++) {
      const [x,z]=this.project(m.east+5*p.column+step*u,m.north-5*p.row-step*v);
      positions.push(x,p.data[v*(w+1)+u]-m.startElevation,z);
      uvs.push(x/2,z/3);
      reach.push(Math.max(1.5*step,m.spacing-step*Math.min(u,v,w-u,h-v)));
    }
    for(let row=0;row<p.rows;row++) for(let column=0;column<p.columns;column++)
      this.drawCell(chunk,known,p.column+column,p.row+row,p.split,(i,j)=>(row*p.split+j)*(w+1)+column*p.split+i);
    yield chunk;
  }
}
/** Triangles of a part of the terrain. `reach`: half-width in metres over
 * which each vertex averages its slope (5 m, the raster, when absent). */
export interface TerrainChunk { positions: number[]; indices: number[]; uvs: number[]; native: boolean; reach?: number[] }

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
  const piste = smoothPiste(new VenetoTerrain(metadata, groomed), groomed);
  const deck = startDeck(new VenetoTerrain(metadata, groomed, START_PLATFORM.maxCutM, undefined, piste));
  const candidate = new VenetoTerrain(metadata, groomed, START_PLATFORM.maxCutM, deck, piste);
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

/** Level snow deck of the start house, dug into the measured slope, and the
 * start ramp in front of it. They are laid out in the start frame (see
 * start-gate.ts): `backZ` and `edgeZ` run along the start axis, which faces the
 * piste (`startHeading`), and `halfWidth` across it. The deck stops at `edgeZ`,
 * just past the start wand (4.05 m), flush with the measured snow there: the
 * racer stands level and drops into the slope at once ("Start ramp", ICR
 * 613.2). The edge is rounded over `roundM`. Around the deck, the earthwork
 * offset (deck minus measured snow at its nearest point) fades out
 * quadratically over `bankM`. */
export const START_PLATFORM = Object.freeze({
  backZ: -9.6, edgeZ: 4.3, halfWidth: 11.1, roundM: 1.5, bankM: 8, maxCutM: 2.5, split: 12,
});

/** The deck and its ramp on a patch of 0.42 m cells, three to a cell of the
 * smooth piste, so that their edges are the same: on the 5 m raster the deck had to
 * run on level 3 m past the wand, and racers crawled there for 3 to 4 s. */
export function startDeck(terrain: VenetoTerrain): TerrainPatch {
  const p = START_PLATFORM, m = terrain.meta, heading = terrain.startHeading;
  const c = Math.cos(heading), s = Math.sin(heading);
  const world = (lateral: number, along: number): [number, number] =>
    [lateral * c + along * s, -lateral * s + along * c];
  const level = terrain.height(...world(0, p.edgeZ));
  if (-level > p.maxCutM) throw new Error("Start deck deeper than the documented cut");
  const grade = Math.max(0, (level - terrain.height(...world(0, p.edgeZ + 6))) / 6);
  /** Rounding of the edge: from level to the measured slope over `roundM`. */
  const lip = (t: number) => t <= 0 ? 0 : t < p.roundM ? t - t * t / (2 * p.roundM)
    : p.roundM / 2 * Math.max(0, 1 - (t - p.roundM) / (p.bankM - p.roundM)) ** 2;
  const surface = (x: number, z: number) => {
    const lateral = x * c - z * s, along = x * s + z * c, natural = terrain.height(x, z);
    const an = Math.max(p.backZ, Math.min(p.edgeZ, along));
    const ln = Math.max(-p.halfWidth, Math.min(p.halfWidth, lateral));
    const d = Math.hypot(lateral - ln, along - an);
    if (d === 0) return level;
    if (d >= p.bankM) return natural;
    return natural + (level - terrain.height(...world(ln, an))) * (1 - d / p.bankM) ** 2
      + grade * lip(along - p.edgeZ) * Math.max(0, 1 - Math.abs(lateral - ln) / p.bankM) ** 2;
  };
  // Whole raster cells around everything the earthwork touches.
  const corners = [-1, 1].flatMap(a => [p.backZ - p.bankM, p.edgeZ + p.bankM].map(b => {
    const [e, n] = terrain.unproject(...world(a * (p.halfWidth + p.bankM), b));
    return [(e - m.east) / m.spacing, (m.north - n) / m.spacing];
  }));
  const [u, v] = [0, 1].map(k => corners.map(q => q[k]));
  const column = Math.floor(Math.min(...u)), row = Math.floor(Math.min(...v));
  const columns = Math.ceil(Math.max(...u)) - column, rows = Math.ceil(Math.max(...v)) - row;
  const w = columns * p.split + 1, h = rows * p.split + 1, data = new Float64Array(w * h), step = m.spacing / p.split;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++)
    data[j * w + i] = m.startElevation + surface(...terrain.project(
      m.east + m.spacing * column + step * i, m.north - m.spacing * row - step * j));
  return { column, row, columns, rows, split: p.split, data };
}
