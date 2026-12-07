// Generate separate athlete V2 GLBs from the licensed continuous anatomical
// topology. Never overwrite the old athlete, rig, equipment, animation or textures.
// Resculpt the suit with a smooth spatial deformation, including the fitted bib.
import {readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
const exp=Math.exp;
function shape([x,y,z]){
  const shoulder=exp(-(((y-1.42)/.10)**2)-(((Math.abs(x)-.245)/.105)**2));
  const waist=exp(-(((y-1.12)/.12)**2)-((x/.22)**2));
  const thigh=exp(-(((y-.76)/.15)**2)-(((Math.abs(x)-.16)/.10)**2));
  const forearm=exp(-(((y-1.08)/.19)**2)-(((Math.abs(x)-.36)/.12)**2));
  // Taper shoulder fabric and waist; slightly fuller thighs; slim sleeves.
  // Displacement is small (millimetres), continuous and shared with vest.
  return [x*(1-.036*shoulder-.034*waist-.017*forearm),
    y,z*(1+.035*thigh-.035*forearm-.018*waist)];
}
function generate(source,dest){
  const original=readFileSync(source), digest=createHash("sha256").update(original).digest("hex");
  const jsonLen=original.readUInt32LE(12);
  const doc=JSON.parse(original.toString("utf8",20,20+jsonLen));
  const bin=Buffer.from(original.subarray(28+jsonLen));
  function accessor(index){
    const a=doc.accessors[index];
    if(a.componentType!==5126||a.type!=="VEC3")throw Error("unsupported V2 vector accessor");
    if(a.sparse){
      const sp=a.sparse,ix=sp.indices,values=sp.values;
      if(a.bufferView!==undefined)throw Error("unexpected dense+sparse V2 morph");
      const io=(doc.bufferViews[ix.bufferView].byteOffset??0)+(ix.byteOffset??0);
      const vo=(doc.bufferViews[values.bufferView].byteOffset??0)+(values.byteOffset??0);
      const offsets=new Map();
      for(let j=0;j<sp.count;j++){
        const idx=ix.componentType===5123?bin.readUInt16LE(io+j*2):
          ix.componentType===5125?bin.readUInt32LE(io+j*4):bin.readUInt8(io+j);
        offsets.set(idx,vo+j*12);
      }
      return {a,read:i=>offsets.has(i)?[0,1,2].map(k=>bin.readFloatLE(offsets.get(i)+k*4)):[0,0,0],
        write:(i,p)=>{if(offsets.has(i))p.forEach((v,k)=>bin.writeFloatLE(v,offsets.get(i)+k*4));}};
    }
    const v=doc.bufferViews[a.bufferView];
    const start=(v.byteOffset??0)+(a.byteOffset??0),stride=v.byteStride??12;
    return {a,read:i=>[0,1,2].map(k=>bin.readFloatLE(start+i*stride+4*k)),
      write:(i,p)=>p.forEach((value,k)=>bin.writeFloatLE(value,start+i*stride+4*k))};
  }
  let changed=0, maximum=0;
  const done=new Set();
  for(const [index,mesh] of doc.meshes.entries()){
    if(index!==0 && mesh.name!=="Race bib overlay front")continue;
    for(const primitive of mesh.primitives){
      const id=primitive.attributes.POSITION;
      if(done.has(id))continue;
      done.add(id);
      const pos=accessor(id), normal=accessor(primitive.attributes.NORMAL);
      const morphs=(primitive.targets??[]).filter(t=>t.POSITION!==undefined).map(t=>accessor(t.POSITION));
      const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
      for(let i=0;i<pos.a.count;i++){
        const old=pos.read(i),next=shape(old),n=normal.read(i);
        const delta=Math.hypot(...next.map((v,k)=>v-old[k]));
        if(delta>1e-6)changed++;maximum=Math.max(maximum,delta);
        // Transform tangents by a numerical Jacobian; cofactor normal stays
        // perpendicular to the resculpted surface even at UV seams.
        const h=1e-4,columns=[0,1,2].map(k=>{const q=[...old];q[k]+=h;
          return shape(q).map((v,j)=>(v-next[j])/h);});
        const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
        const cof=[cross(columns[1],columns[2]),cross(columns[2],columns[0]),cross(columns[0],columns[1])];
        const nn=[0,1,2].map(k=>cof.reduce((sum,c,j)=>sum+c[k]*n[j],0));
        const norm=Math.hypot(...nn)||1;
        normal.write(i,nn.map(v=>v/norm));
        for(const m of morphs){
          const d=m.read(i),morphed=shape(old.map((v,k)=>v+d[k]));
          m.write(i,morphed.map((v,k)=>v-next[k]));
          // Bounds on optional delta accessors must not remain stale.
          // Recomputed below after all sparse or dense deltas are transformed.
        }
        pos.write(i,next);
        next.forEach((v,k)=>{lo[k]=Math.min(lo[k],v);hi[k]=Math.max(hi[k],v);});
      }
      pos.a.min=lo;pos.a.max=hi;
      for(const m of morphs){
        const min=[0,0,0],max=[0,0,0];
        for(let i=0;i<m.a.count;i++)m.read(i).forEach((v,k)=>{min[k]=Math.min(min[k],v);max[k]=Math.max(max[k],v);});
        m.a.min=min;m.a.max=max;
      }
    }
  }
  if(changed<100||maximum>.04)throw Error("invalid V2 garment deformation");
  doc.asset.extras={...doc.asset.extras,athleteVersion:2,sourceSHA256:digest,
    changedVertices:changed,maxSurfaceDisplacementM:maximum};
  doc.asset.generator="Alpine Ski Pro Athlete V2 / original compatible rig, resculpted suit";
  const text=Buffer.from(JSON.stringify(doc),"utf8"),pad=(4-text.length%4)%4;
  const json=Buffer.concat([text,Buffer.alloc(pad,32)]);
  const header=Buffer.alloc(20),chunk=Buffer.alloc(8);
  header.writeUInt32LE(0x46546c67,0);header.writeUInt32LE(2,4);
  header.writeUInt32LE(28+json.length+bin.length,8);
  header.writeUInt32LE(json.length,12);header.writeUInt32LE(0x4e4f534a,16);
  chunk.writeUInt32LE(bin.length,0);chunk.writeUInt32LE(0x004e4942,4);
  writeFileSync(dest,Buffer.concat([header,json,chunk,bin]));
  console.log("ATHLETE_V2",dest,changed,maximum,digest);
}
for(const lod of ["mobile","full"])generate("public/assets/racer/athlete-"+lod+".glb","public/assets/racer/athlete-v2-"+lod+".glb");
