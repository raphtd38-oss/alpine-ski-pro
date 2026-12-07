import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {describe,it,expect} from "vitest";
const parse=(b:Buffer)=>JSON.parse(b.toString("utf8",20,20+b.readUInt32LE(12)));
describe.each(["mobile","full"])("V4 athlete model %s",lod=>{
  const root="public/assets/racer/athlete-";
  const source=readFileSync(root+lod+".glb"),candidate=readFileSync(root+"v4-"+lod+".glb");
  const a=parse(source),b=parse(candidate);
  const rig=JSON.parse(readFileSync(root+"v4-"+lod+".rig.json","utf8"));
  it("preserves old skeleton, animations, attachment transforms and source provenance",()=>{
    expect(b.asset.extras.athleteVersion).toBe(4);
    expect(b.asset.extras.sourceSHA256).toBe(createHash("sha256").update(source).digest("hex"));
    expect(b.skins).toEqual(a.skins);
    expect(b.nodes.slice(0,a.nodes.length)).toEqual(a.nodes);
    expect(b.animations).toEqual(a.animations);
    expect(rig.joints).toHaveLength(25);
    expect(b.meshes[0].extras).toEqual(a.meshes[0].extras);
  });
  it("actually modifies vertices and creates skinned helmet hardware",()=>{
    expect(b.asset.extras.changedVertices).toBeGreaterThan(100);
    expect(b.asset.extras.maxSurfaceDisplacementM).toBeGreaterThan(.005);
    expect(b.asset.extras.maxSurfaceDisplacementM).toBeLessThan(.04);
    const pos=b.meshes[0].primitives[0].attributes.POSITION;
    const bytes=(buf:Buffer,doc:any)=>{
      const ac=doc.accessors[pos],view=doc.bufferViews[ac.bufferView];
      const start=28+buf.readUInt32LE(12)+(view.byteOffset??0)+(ac.byteOffset??0);
      return buf.subarray(start,start+view.byteLength);
    };
    expect(bytes(source,a).equals(bytes(candidate,b))).toBe(false);
    for(const name of ["V4 helmet chin strap -1","V4 helmet chin strap 1","V4 chin strap adjuster"]){
      const node=b.nodes.find((n:any)=>n.name===name);
      expect(node.skin).toBe(0);
      const p=b.meshes[node.mesh].primitives[0];
      expect(b.accessors[p.attributes.POSITION].count).toBeGreaterThan(8);
      expect(b.accessors[p.attributes.WEIGHTS_0].count).toBe(b.accessors[p.attributes.POSITION].count);
    }
    const suit=b.materials.find((m:any)=>m.name==="One-piece anatomically joined PBR speed suit");
    for(const i of [suit.pbrMetallicRoughness.baseColorTexture.index,suit.normalTexture.index]){
      const image=b.images[b.textures[i].source];
      expect(image.name).toMatch(/^V4 fine/);
      expect(image.mimeType).toBe("image/png");
      expect(b.bufferViews[image.bufferView].byteLength).toBeGreaterThan(100);
    }
    expect(candidate.readUInt32LE(8)).toBe(candidate.length);
  });

  it("uses closed fitted gloves, blended cuffs, normalized normals and unchanged hand joints",()=>{
    const read=(id:number,i:number)=>{
      const ac=b.accessors[id],view=b.bufferViews[ac.bufferView];
      const count=({SCALAR:1,VEC3:3,VEC4:4} as Record<string,number>)[ac.type];
      const size=({5121:1,5123:2,5126:4} as Record<number,number>)[ac.componentType];
      const start=28+candidate.readUInt32LE(12)+(view.byteOffset??0)+(ac.byteOffset??0)+i*(view.byteStride??count*size);
      return Array.from({length:count},(_,k)=>size===4?candidate.readFloatLE(start+k*size):
        size===2?candidate.readUInt16LE(start+k*size):candidate.readUInt8(start+k*size));
    };
    for(const side of ["Left","Right"]){
      const mesh=b.meshes.find((m:any)=>m.name===side+" protective glove physical overlay");
      const p=mesh.primitives[0],at=p.attributes;
      const count=b.accessors[at.POSITION].count;
      expect(count).toBe(lod==="mobile"?842:1850);
      const hand=b.skins[0].joints.findIndex((n:number)=>b.nodes[n].name===side+"Hand");
      const forearm=b.skins[0].joints.findIndex((n:number)=>b.nodes[n].name===side+"ForeArm");
      let grip=0,cuff=0;
      for(let i=0;i<count;i++){
        expect(Math.hypot(...read(at.NORMAL,i))).toBeCloseTo(1,5);
        expect(read(at.JOINTS_0,i)).toEqual([hand,forearm,0,0]);
        const [h,f,z,w]=read(at.WEIGHTS_0,i);
        expect(h+f).toBeCloseTo(1,6);
        expect(h).toBeGreaterThanOrEqual(.24-1e-6);
        expect(f).toBeGreaterThanOrEqual(0);
        expect([z,w]).toEqual([0,0]);
        const position=read(at.POSITION,i);
        if(position[2]<-.54){expect(f).toBe(0);grip++;}
        if(position[2]>-.49){expect(f).toBeGreaterThan(.18);cuff++;}
      }
      expect(grip).toBeGreaterThan(30);
      expect(cuff).toBeGreaterThan(10);
      const edges=new Map<string,number>();
      const indexCount=b.accessors[p.indices].count;
      for(let i=0;i<indexCount;i+=3){
        const tri=[0,1,2].map(k=>read(p.indices,i+k)[0]);
        expect(new Set(tri).size).toBe(3);
        expect(Math.max(...tri)).toBeLessThan(count);
        for(let k=0;k<3;k++){
          const key=[tri[k],tri[(k+1)%3]].sort((a,b)=>a-b).join(":");
          edges.set(key,(edges.get(key)??0)+1);
        }
      }
      expect([...edges.values()].every(n=>n===2)).toBe(true);
      const stats=b.asset.extras.gloves.find((g:any)=>g.side===side);
      expect(stats.donorSamples).toBeGreaterThan(30);
      expect(stats.analyticFitErrorM).toBeLessThan(.001);
      expect(stats.meshFitMinClearanceM).toBeGreaterThanOrEqual(-.0002);
      expect(b.materials[p.material].name).toMatch(/fitted leather/);
    }
    // Real triangle winding, including both caps, must agree with the
    // stored outward normals; double-sided rendering used to mask this.
    const sub=(p:number[],q:number[])=>p.map((x,i)=>x-q[i]);
    const cross=(p:number[],q:number[])=>[p[1]*q[2]-p[2]*q[1],p[2]*q[0]-p[0]*q[2],p[0]*q[1]-p[1]*q[0]];
    const dot=(p:number[],q:number[])=>p.reduce((s,x,i)=>s+x*q[i],0);
    for(const name of ["V4 helmet chin strap -1","V4 helmet chin strap 1","V4 chin strap adjuster"]){
      const m=b.meshes.find((m:any)=>m.name===name),p=m.primitives[0],at=p.attributes;
      expect(b.materials[p.material].doubleSided).toBe(false);
      for(let i=0;i<b.accessors[p.indices].count;i+=3){
        const ids=[0,1,2].map(k=>read(p.indices,i+k)[0]);
        const [a0,a1,a2]=ids.map(id=>read(at.POSITION,id));
        const geometric=cross(sub(a1,a0),sub(a2,a0));
        expect(Math.hypot(...geometric)).toBeGreaterThan(1e-9);
        const averaged=[0,1,2].map(k=>ids.reduce((sum,id)=>sum+read(at.NORMAL,id)[k],0)/3);
        expect(dot(geometric,averaged)).toBeGreaterThan(0);
      }
    }
    const oldFace=a.meshes.find((m:any)=>m.name==="Visage de course");
    const face=b.meshes.find((m:any)=>m.name==="Visage de course");
    expect(face.extras).toEqual(oldFace.extras);
    expect(face.primitives[0].targets).toEqual(oldFace.primitives[0].targets);
    expect(face.primitives[0].attributes.COLOR_0).not.toBe(oldFace.primitives[0].attributes.COLOR_0);
    expect(b.accessors[face.primitives[0].attributes.COLOR_0].count).toBe(
      b.accessors[face.primitives[0].attributes.POSITION].count);
  });
});
