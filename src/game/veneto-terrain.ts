/** Native 5 m terrain: one triangular surface for drawing and contact.
 * Coordinates are metres, rigidly rotated from EPSG:7795 (no length scaling).
 * The OSM axis is a piste proxy, not the Olympic survey. */
export interface VenetoMeta {
  version: 1;
  crs: "EPSG:7795";
  columns: number; rows: number; spacing: 5;
  east: number; north: number; // centre of north-west raster cell
  start: [number, number]; direction: [number, number];
  startElevation: number; finishElevation: number;
  axis: [number, number][]; // [z,x] in game metres
  attribution: string;
}

export class VenetoTerrain {
  constructor(public readonly meta: VenetoMeta, private readonly data: Float32Array) {
    const m = meta;
    if (m.version !== 1 || m.crs !== "EPSG:7795" || m.spacing !== 5 ||
        !Number.isInteger(m.columns) || !Number.isInteger(m.rows) ||
        m.columns < 2 || m.rows < 2 || m.columns > 1200 || m.rows > 800 ||
        data.length !== m.columns * m.rows ||
        ![m.east,m.north,...m.start,...m.direction,m.startElevation,m.finishElevation].every(Number.isFinite) ||
        Math.abs(Math.hypot(...m.direction)-1) > 1e-6 ||
        Math.abs(m.startElevation-2195) > .1 || Math.abs(m.finishElevation-1560) > .1 ||
        m.axis.length < 2 || m.axis.some(([z,x],i) =>
          !Number.isFinite(z) || !Number.isFinite(x) || (i > 0 && z <= m.axis[i-1][0])) ||
        Math.abs(m.axis[0][0]) > 1e-6 || Math.abs(m.axis[0][1]) > 1e-6 ||
        Math.abs(m.axis.at(-1)![1]) > 1e-5 ||
        data.some(h => !Number.isFinite(h) || h < 1000 || h > 4000))
      throw new Error("Invalid Cortina Veneto terrain asset");
    if (Math.abs(this.height(0,0)) > .1 ||
        Math.abs(this.height(0,this.finishZ)+635) > .1)
      throw new Error("Terrain does not match the start and finish elevations");
  }
  get finishZ() { return this.meta.axis.at(-1)![0]; }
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
  center(z: number): number {
    const axis = this.meta.axis;
    if (z <= 0 || z >= this.finishZ) return 0;
    let lo = 0, hi = axis.length-1;
    while (hi-lo > 1) { const mid = (lo+hi)>>1; if(axis[mid][0] <= z) lo=mid; else hi=mid; }
    const [a,x] = axis[lo], [b,y] = axis[hi];
    return x+(y-x)*(z-a)/(b-a);
  }
  *chunks(size = 64) {
    const m = this.meta;
    for(let j=0;j<m.rows-1;j+=size) for(let i=0;i<m.columns-1;i+=size) {
      const w=Math.min(size,m.columns-1-i), h=Math.min(size,m.rows-1-j);
      const positions:number[]=[], indices:number[]=[], uvs:number[]=[];
      for(let v=0;v<=h;v++) for(let u=0;u<=w;u++) {
        const [x,z]=this.project(m.east+5*(i+u),m.north-5*(j+v));
        positions.push(x,this.data[(j+v)*m.columns+i+u]-m.startElevation,z);
        uvs.push(x/2,z/3);
      }
      for(let v=0;v<h;v++) for(let u=0;u<w;u++) {
        const a=v*(w+1)+u,b=a+1,c=a+w+1,d=c+1;
        indices.push(a,b,c,b,d,c);
      }
      yield {positions,indices,uvs};
    }
  }
}

let active: VenetoTerrain | undefined;
export const activeVenetoTerrain = () => active;
export async function loadVenetoTerrain(base: URL): Promise<VenetoTerrain> {
  const [meta,bin] = await Promise.all([
    fetch(new URL("cortina-veneto.json",base)), fetch(new URL("cortina-veneto.f32",base)),
  ]);
  if(!meta.ok || !bin.ok) throw new Error("MNT Veneto absent : générer les actifs avec tools/terrain/export-cortina-veneto.py");
  const buffer=await bin.arrayBuffer();
  if(buffer.byteLength%4) throw new Error("Invalid Veneto binary length");
  const view=new DataView(buffer), values=new Float32Array(buffer.byteLength/4);
  for(let i=0;i<values.length;i++) values[i]=view.getFloat32(i*4,true);
  const candidate=new VenetoTerrain(await meta.json(),values);
  // Never start the measured experiment with a truncated racing corridor.
  for(let z=-90;z<=candidate.finishZ+130;z+=5) for(const offset of [-70,70])
    if(!candidate.contains(candidate.center(z)+offset,z)) throw new Error("MNT Veneto : couverture insuffisante du corridor");
  active=candidate;
  return candidate;
}

/** All 43 placements are estimates, not FIS coordinates. Four are flow gates.
 * The actual racing line and jump clearances require video/field verification. */
export function estimatedVenetoGates(terrain: VenetoTerrain) {
  let side=1;
  const flow = new Set([0,13,28,42]);
  return Array.from({length:43},(_,id)=>{
    const z=terrain.finishZ*(.035+.945*id/42);
    const turning=!flow.has(id);
    if(turning) side=-side;
    return {id,z,x:terrain.center(z)+(turning?side*8:0),width:11,turning,estimated:true};
  });
}
