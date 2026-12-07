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
    const expectedNodes=a.nodes.map((n:any)=>{
      if(!/^(Left|Right) SG reinforced knee pad$/.test(n.name))return n;
      const {mesh,skin,...rest}=n;
      return rest;
    });
    expect(b.nodes.slice(0,a.nodes.length)).toEqual(expectedNodes);
    expect(b.animations).toEqual(a.animations);
    expect(rig.joints).toHaveLength(25);
    expect(b.meshes[0].extras).toEqual(a.meshes[0].extras);
  });
  it("removes superseded textile PNG payloads without altering other image or rig bytes",()=>{
    const comp=b.asset.extras.resourceCompaction;
    expect(comp.replacedOriginalTextures).toBe(2);
    expect(comp.replacedOriginalTextureBytes).toBe(2759734);
    expect(comp.savedBinaryBytes).toBeGreaterThan(2700000);
    expect(comp.afterBinaryBytes).toBe(b.buffers[0].byteLength);
    expect(b.images.length).toBe(a.images.length);
    expect(b.textures.length).toBe(a.textures.length);
    const raw=(buf:Buffer,doc:any,index:number)=>{
      const v=doc.bufferViews[index],start=28+buf.readUInt32LE(12)+(v.byteOffset??0);
      return buf.subarray(start,start+v.byteLength);
    };
    for(let i=0;i<a.images.length;i++){
      const old=a.images[i],next=b.images[i];
      if(next.name.startsWith("V4 fine"))continue;
      expect(next.name).toBe(old.name);
      expect(raw(candidate,b,next.bufferView).equals(raw(source,a,old.bufferView))).toBe(true);
    }
    const bind=a.skins[0].inverseBindMatrices;
    expect(raw(candidate,b,b.accessors[bind].bufferView).equals(raw(source,a,a.accessors[bind].bufferView))).toBe(true);
    for(const anim of a.animations)for(const sampler of anim.samplers)
      for(const id of [sampler.input,sampler.output]){
        const v=a.accessors[id].bufferView;
        if(v!==undefined)expect(raw(candidate,b,b.accessors[id].bufferView).equals(raw(source,a,v))).toBe(true);
      }
    for(const v of b.bufferViews){
      expect(v.byteOffset%4).toBe(0);
      expect(v.byteOffset+v.byteLength).toBeLessThanOrEqual(b.buffers[0].byteLength);
    }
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

  it("refines the lower helmet shell and textile collar without moving the goggle interface",()=>{
    const read=(buffer:Buffer,doc:any,id:number,i:number)=>{
      const ac=doc.accessors[id],view=doc.bufferViews[ac.bufferView];
      const start=28+buffer.readUInt32LE(12)+(view.byteOffset??0)+(ac.byteOffset??0)+i*(view.byteStride??12);
      return [0,1,2].map(k=>buffer.readFloatLE(start+k*4));
    };
    for(const name of ["Professional streamlined racing helmet","Helmet protective lower rim","Col montant de la combinaison","Mirrored SG wraparound goggles lens"]){
      const o=a.meshes.find((m:any)=>m.name===name).primitives[0];
      const n=b.meshes.find((m:any)=>m.name===name).primitives[0];
      expect(n.attributes.JOINTS_0).toBe(o.attributes.JOINTS_0);
      expect(n.attributes.WEIGHTS_0).toBe(o.attributes.WEIGHTS_0);
      let changed=0,maximum=0;
      for(let i=0;i<a.accessors[o.attributes.POSITION].count;i++){
        const p=read(source,a,o.attributes.POSITION,i),q=read(candidate,b,n.attributes.POSITION,i);
        const delta=Math.hypot(...p.map((v,k)=>v-q[k]));
        if(delta>.0005)changed++;
        maximum=Math.max(maximum,delta);
        if(name.includes("helmet")||name.includes("rim")){
          if(p[1]>=1.705)expect(delta).toBeLessThan(1e-6);
        }
        expect(Math.hypot(...read(candidate,b,n.attributes.NORMAL,i))).toBeCloseTo(1,4);
      }
      if(name.includes("goggles"))expect(maximum).toBe(0);
      else {expect(changed).toBeGreaterThan(5);expect(maximum).toBeLessThan(.015);}
    }
  });

  it("integrates both knee protection panels into the actual deforming suit",()=>{
    const old=a.meshes[0].primitives[0],next=b.meshes[0].primitives[0];
    const read=(buffer:Buffer,doc:any,id:number,i:number)=>{
      const ac=doc.accessors[id],view=doc.bufferViews[ac.bufferView];
      const size=ac.type==="VEC4"?4:3;
      const start=28+buffer.readUInt32LE(12)+(view.byteOffset??0)+(ac.byteOffset??0)+i*(view.byteStride??size*4);
      return Array.from({length:size},(_,k)=>buffer.readFloatLE(start+k*4));
    };
    expect(next.attributes.JOINTS_0).toBe(old.attributes.JOINTS_0);
    expect(next.attributes.WEIGHTS_0).toBe(old.attributes.WEIGHTS_0);
    expect(next.targets).toEqual(old.targets);
    const counts=[0,0];
    for(let i=0;i<b.accessors[next.attributes.POSITION].count;i++){
      const p=read(candidate,b,next.attributes.POSITION,i);
      const c=read(candidate,b,next.attributes.COLOR_0,i),o=read(source,a,old.attributes.COLOR_0,i);
      if(Math.abs(c[0]-o[0])+Math.abs(c[1]-o[1])+Math.abs(c[2]-o[2])>.015){
        expect(Math.abs(p[0])).toBeLessThan(.27);
        expect(p[1]).toBeGreaterThan(.45);
        expect(p[1]).toBeLessThan(.68);
        expect(p[2]).toBeLessThan(-.2);
        counts[p[0]<0?0:1]++;
      }
      expect(c[3]).toBe(o[3]);
    }
    expect(counts[0]).toBeGreaterThan(20);expect(counts[1]).toBeGreaterThan(20);
    for(const n of b.nodes.filter((n:any)=>/^(Left|Right) SG reinforced knee pad$/.test(n.name))){
      expect(n.mesh).toBeUndefined();expect(n.skin).toBeUndefined();
    }
    expect(b.asset.extras.integratedKnees.vertices.every((n:number)=>n>=20)).toBe(true);
  });

  it("uses closed fitted gloves, blended cuffs, normalized normals and unchanged hand joints",()=>{
    const read=(id:number,i:number)=>{
      const ac=b.accessors[id],view=b.bufferViews[ac.bufferView];
      const count=({SCALAR:1,VEC3:3,VEC4:4,MAT4:16} as Record<string,number>)[ac.type];
      const size=({5121:1,5123:2,5126:4} as Record<number,number>)[ac.componentType];
      const start=28+candidate.readUInt32LE(12)+(view.byteOffset??0)+(ac.byteOffset??0)+i*(view.byteStride??count*size);
      return Array.from({length:count},(_,k)=>{
        const x=size===4?candidate.readFloatLE(start+k*size):
          size===2?candidate.readUInt16LE(start+k*size):candidate.readUInt8(start+k*size);
        return ac.normalized&&size!==4?x/(size===2?65535:255):x;
      });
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
    // Verify a relative wrist rotation on the generated mobile mesh itself:
    // same linear-blend skinning weights and actual inverse-bind pivot.
    if(lod==="mobile"){
      const body=b.meshes[0].primitives[0].attributes;
      let totalSamples=0,minClearance=Infinity;
      for(const [side,name] of [[-1,"Left"],[1,"Right"]] as const){
        const hand=b.skins[0].joints.findIndex((n:number)=>b.nodes[n].name===name+"Hand");
        const forearm=b.skins[0].joints.findIndex((n:number)=>b.nodes[n].name===name+"ForeArm");
        const ib=read(b.skins[0].inverseBindMatrices,hand);
        const pivot=[0,1,2].map(k=>-dot(ib.slice(k*4,k*4+3),ib.slice(12,15)));
        const centre=[side*.263,1.176,-.533];
        const gp=b.meshes.find((m:any)=>m.name===name+" protective glove physical overlay").primitives[0];
        const at=gp.attributes,verts=Array.from({length:b.accessors[at.POSITION].count},(_,i)=>read(at.POSITION,i));
        const weights=verts.map((_,i)=>read(at.WEIGHTS_0,i)[0]);
        const indices=Array.from({length:b.accessors[gp.indices].count},(_,i)=>read(gp.indices,i)[0]);
        const samples:{p:number[],w:number}[]=[];
        for(let i=0;i<b.accessors[body.POSITION].count;i++){
          const p=read(body.POSITION,i),j=read(body.JOINTS_0,i),w=read(body.WEIGHTS_0,i);
          const hw=w[j.indexOf(hand)]??0,fw=w[j.indexOf(forearm)]??0;
          if(p[2]<-.48&&hw>.65&&hw+fw>.98)samples.push({p,w:hw});
        }
        expect(samples.length).toBeGreaterThan(100);
        totalSamples+=samples.length;
        for(const axis of [0,1])for(const deg of [-30,-15,15,30]){
          const angle=deg*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
          const move=(p:number[],w:number)=>{
            const q=sub(p,pivot),v=axis===0?[q[0],c*q[1]-s*q[2],s*q[1]+c*q[2]]:
              [c*q[0]+s*q[2],q[1],-s*q[0]+c*q[2]];
            return p.map((a,i)=>a+w*(v[i]-q[i]));
          };
          const origin=move(centre,1),posed=verts.map((v,i)=>move(v,weights[i]));
          const triangles=[];
          for(let i=0;i<indices.length;i+=3){
            const [a0,a1,a2]=indices.slice(i,i+3).map(k=>posed[k]);
            triangles.push({e1:sub(a1,a0),e2:sub(a2,a0),s:sub(origin,a0)});
          }
          for(const sample of samples){
            const d=sub(move(sample.p,sample.w),origin);let outer=-1;
            for(const tri of triangles){
              const h=cross(d,tri.e2),det=dot(tri.e1,h);
              if(Math.abs(det)<1e-10)continue;
              const inv=1/det,u=dot(tri.s,h)*inv;
              if(u< -1e-8||u>1+1e-8)continue;
              const q=cross(tri.s,tri.e1),v=dot(d,q)*inv;
              if(v< -1e-8||u+v>1+1e-8)continue;
              outer=Math.max(outer,dot(tri.e2,q)*inv);
            }
            minClearance=Math.min(minClearance,(outer-1)*Math.hypot(...d));
          }
        }
      }
      expect(totalSamples).toBeGreaterThan(200);
      expect(minClearance).toBeGreaterThan(-.0002);
    }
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
