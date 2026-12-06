import { raceSpline } from "./race-spline";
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
  nativeWindow?: [number,number,number,number]; // inclusive racing raster bounds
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
    if(m.nativeWindow) {
      const [a,b,c,d]=m.nativeWindow;
      if(!m.nativeWindow.every(Number.isInteger)||a<0||b<0||c>=m.columns||d>=m.rows||a>=c||b>=d)
        throw new Error("Invalid native race window");
    }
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
  *chunks(size = 64, farStep = 8) {
    const m=this.meta;
    const [c0,r0,c1,r1]=m.nativeWindow??[0,0,m.columns-1,m.rows-1];
    const range=(a:number,b:number,step:number)=>{
      const out:number[]=[];
      for(let i=a;i<b;i+=step) out.push(i);
      out.push(b);
      return out;
    };
    const xNear=range(c0,c1,1),yNear=range(r0,r1,1);
    const yTop=range(0,r0,farStep),yBottom=range(r1,m.rows-1,farStep);
    const yAll=[...yTop.slice(0,-1),...yNear,...yBottom.slice(1)];
    // The four outer strips use exactly the same vertices at each shared
    // edge, preventing cracks. No approximate cells inside the racing window.
    const areas=[
      {xs:xNear,ys:yNear,native:true},
      {xs:xNear,ys:yTop,native:false},
      {xs:xNear,ys:yBottom,native:false},
      {xs:range(0,c0,farStep),ys:yAll,native:false},
      {xs:range(c1,m.columns-1,farStep),ys:yAll,native:false},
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

/** Reconstructed (not surveyed) SG gates. Space in piste-axis metres,
 * not uniform Z: diagonal traverses must not compress successive turns.
 * Gate planes are still Z planes, so project their transverse opening. */
export function estimatedVenetoGates(terrain: VenetoTerrain) {
  const end=terrain.finishZ, first=end*.035, last=end*.98;
  const samples:{z:number;s:number}[]=[{z:first,s:0}];
  const count=Math.max(42,Math.ceil((last-first)/4));
  for(let i=1;i<=count;i++) {
    const z=first+(last-first)*i/count, p=samples[i-1];
    samples.push({z,s:p.s+Math.hypot(z-p.z,terrain.center(z)-terrain.center(p.z))});
  }
  const total=samples.at(-1)!.s;
  const at=(s:number)=>{
    let a=0,b=samples.length-1;
    while(b-a>1){const m=(a+b)>>1;if(samples[m].s<=s)a=m;else b=m;}
    const p=samples[a],q=samples[b];
    return p.z+(q.z-p.z)*(s-p.s)/(q.s-p.s);
  };
  const flow=new Set([0,13,28,42]);
  // Modest spacing changes avoid a metronomic slalom. Preserve room for
  // longer GS-style arcs and a clear approach to the finish.
  const weights=Array.from({length:42},(_,i)=>1+.12*Math.sin(i*1.71)+.08*Math.sin(i*.47));
  const sum=weights.reduce((a,b)=>a+b,0);
  let s=0,side=1;
  const gates=Array.from({length:43},(_,id)=>{
    if(id) s+=total*weights[id-1]/sum;
    const z=id===42?last:at(s);
    const turning=!flow.has(id);
    if(turning) side=-side;
    const slope=(terrain.center(Math.min(end,z+8))-terrain.center(Math.max(0,z-8)))/
      Math.max(.001,Math.min(end,z+8)-Math.max(0,z-8));
    const width=18+2*Math.sin(id*.51)**2;
    const offset=turning?side*(width/2+2.1+2.2*Math.sin(id*.8)**2):0;
    return {id,z,x:terrain.center(z)+offset,width,turning,estimated:true};
  });
  return gates.map(g=>({...g,heading:Math.atan(raceSpline(gates,end,g.z).slope)}));
}
