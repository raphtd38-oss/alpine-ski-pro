import {readFileSync} from "node:fs";
import {describe,it,expect} from "vitest";
import * as pc from "playcanvas";
import {AnatomicalSecondary} from "../src/render/anatomical-secondary";
import type {Frame} from "../src/game/types";
function glb(path:string){
 const b=readFileSync(path),len=b.readUInt32LE(12),d=JSON.parse(b.toString("utf8",20,20+len));
 const offset=(id:number)=>28+len+(d.bufferViews[d.accessors[id].bufferView].byteOffset??0)+(d.accessors[id].byteOffset??0);
 return {b,d,offset};
}
describe.each(["mobile","full"])("A250 %s",lod=>{
 it("has 250 distinct skin joints, bounded normalized influences and unchanged rigid mesh attributes",()=>{
  const base="public/assets/racer/athlete-v4-",old=glb(base+lod+".glb"),next=glb(base+"a250-"+lod+".glb");
  const {d,b,offset}=next,skin=d.skins[0],source=old.d.skins[0];
  const report=JSON.parse(readFileSync(base+"a250-"+lod+".rig.json","utf8"));
  expect(skin.joints).toHaveLength(250);
  expect(new Set(skin.joints).size).toBe(250);
  expect(skin.joints.slice(0,25)).toEqual(source.joints);
  expect(d.accessors[skin.inverseBindMatrices].count).toBe(250);
  expect(b.subarray(offset(skin.inverseBindMatrices),offset(skin.inverseBindMatrices)+1600).equals(old.b.subarray(old.offset(source.inverseBindMatrices),old.offset(source.inverseBindMatrices)+1600))).toBe(true);
  expect(d.animations).toEqual(old.d.animations);
  expect(report.controls).toHaveLength(225);
  expect(report.controls.filter((c:any)=>c.name.startsWith("A250_"))).toHaveLength(116);
  expect(report.weighted).toBeGreaterThan(30);
  expect(report.controls.filter((c:any)=>c.name.startsWith("A250_")&&c.mass>0)).not.toHaveLength(0);
  expect(report.weighted+report.unweighted.length).toBe(225);
  const a=d.meshes[0].primitives[0].attributes;
  let maxError=0;
  for(let i=0;i<d.accessors[a.WEIGHTS_0].count;i++){
    let sum=0;for(let k=0;k<4;k++){
     const w=b.readFloatLE(offset(a.WEIGHTS_0)+16*i+4*k),j=b.readUInt16LE(offset(a.JOINTS_0)+8*i+2*k);
     if(!Number.isFinite(w)||w<0||j>=250)throw Error("bad weight "+i);sum+=w;
    }maxError=Math.max(maxError,Math.abs(sum-1));
  }expect(maxError).toBeLessThan(1e-5);
  for(const [i,m] of old.d.meshes.entries()){
   if(i===0||/Race bib overlay front|Visage de course|protective glove phy|Col montant de la combinaison/i.test(m.name??""))continue;
   expect(d.meshes[i].primitives).toEqual(m.primitives);
  }
 });
});
it("drives separate A250 local soft-tissue corrections and resets without moving rigid parent",()=>{
 const root=new pc.GraphNode("Rig"),parent=new pc.GraphNode("LeftUpLeg");root.addChild(parent);
 const nodes=["A250_Left_quadriceps_2","A250_Right_quadriceps_2","A250_Left_hamstrings_2","A250_Left_masseter_1"].map(name=>{const n=new pc.GraphNode(name);parent.addChild(n);return n;});
 const ctrl=new AnatomicalSecondary(root);
 const f:Frame={t:0,x:0,z:0,heading:0,edge:.8,height:0,tuck:.8,fallen:0,pressure:.9,startPush:.4};
 for(let i=0;i<60;i++)ctrl.update(f,1/60);
 expect(ctrl.count).toBe(4);
 expect(nodes[0].getLocalRotation().equals(nodes[1].getLocalRotation())).toBe(false);
 expect(nodes[0].getLocalPosition().z).toBeLessThan(0);
 expect(nodes[2].getLocalPosition().z).toBeGreaterThan(0);
 expect(parent.getLocalPosition().length()).toBe(0);
 ctrl.reset();for(const n of nodes){expect(n.getLocalPosition().length()).toBe(0);expect(n.getLocalRotation().equals(new pc.Quat())).toBe(true);}
});

describe.each(["mobile","full"])("A250 donor motion preservation %s",lod=>{
 it("preserves every original anchor weight and has no face influences on clothing",()=>{
  const base="public/assets/racer/athlete-v4-",old=glb(base+lod+".glb"),next=glb(base+"a250-"+lod+".glb");
  const report=JSON.parse(readFileSync(base+"a250-"+lod+".rig.json","utf8"));
  expect(report.weighting).toBe("anchor-mass-preserving");
  const read=(g:ReturnType<typeof glb>,id:number,i:number)=>{
    const a=g.d.accessors[id],v=g.d.bufferViews[a.bufferView],s=({5121:1,5123:2,5126:4} as Record<number,number>)[a.componentType];
    const off=g.offset(id)+i*(v.byteStride??4*s);
    return Array.from({length:4},(_,k)=>{
      const p=off+s*k,x=s===1?g.b.readUInt8(p):s===2?g.b.readUInt16LE(p):g.b.readFloatLE(p);
      return a.normalized&&s!==4?x/(s===1?255:65535):x;
    });
  };
  let max=0,affected=0;
  for(const [mi,mesh] of old.d.meshes.entries())for(const [pi,p] of mesh.primitives.entries()){
    const n=next.d.meshes[mi].primitives[pi],a=p.attributes,b=n.attributes;
    if(a.JOINTS_0===undefined||a.JOINTS_0===b.JOINTS_0)continue;
    for(let i=0;i<old.d.accessors[a.WEIGHTS_0].count;i++){
      const oj=read(old,a.JOINTS_0,i),ow=read(old,a.WEIGHTS_0,i),nj=read(next,b.JOINTS_0,i),nw=read(next,b.WEIGHTS_0,i);
      const oldMass=Array(25).fill(0),newMass=Array(25).fill(0),total=ow.reduce((s,x)=>s+x,0);
      for(let k=0;k<4;k++){
        if(ow[k]>0)oldMass[oj[k]]+=ow[k]/total;
        if(nw[k]<=0)continue;
        const j=nj[k],c=j>=25?report.controls[j-25]:null;
        if(c){
          affected++;
          if(mesh.name!=="Visage de course"&&/_(cheek|lip|jaw|nasolabial|masseter|mouthcorner|chin|cheeklift)_/.test(c.name))throw Error("face deformer on "+mesh.name);
        }
        newMass[c?c.anchor:j]+=nw[k];
      }
      for(let k=0;k<25;k++)max=Math.max(max,Math.abs(oldMass[k]-newMass[k]));
    }
  }
  expect(affected).toBeGreaterThan(100);
  expect(max).toBeLessThan(1e-5);
  console.log("A250 COVERAGE",lod,JSON.stringify({weighted:report.weighted,meaningful:report.meaningful,unweighted:report.unweighted,maxAnchorMassError:max}));
 });
});

describe.each(["mobile","full"])("A250 differentiated glove shell %s",lod=>{
 it("has actual reshaped glove vertices, valid normals and all five digit chains weighted on each hand",()=>{
  const base="public/assets/racer/athlete-v4-",old=glb(base+lod+".glb"),next=glb(base+"a250-"+lod+".glb");
  const report=JSON.parse(readFileSync(base+"a250-"+lod+".rig.json","utf8"));
  expect(report.gloveReports).toHaveLength(2);
  for(const side of ["Left","Right"]){
   const mi=old.d.meshes.findIndex((m:any)=>m.name===side+" protective glove physical overlay");
   const a=old.d.meshes[mi].primitives[0].attributes,b=next.d.meshes[mi].primitives[0].attributes;
   const count=next.d.accessors[b.POSITION].count;
   expect(count).toBe(old.d.accessors[a.POSITION].count);
   let changed=0,max=0;
   for(let i=0;i<count;i++){
    const v=(g:ReturnType<typeof glb>,id:number)=>[0,1,2].map(k=>g.b.readFloatLE(g.offset(id)+12*i+4*k));
    const p=v(old,a.POSITION),q=v(next,b.POSITION),n=v(next,b.NORMAL);
    const delta=Math.hypot(...p.map((x,k)=>x-q[k]));
    if(delta>.0002)changed++;max=Math.max(max,delta);
    if(Math.abs(Math.hypot(...n)-1)>1e-5)throw Error("bad glove normal");
   }
   expect(changed).toBeGreaterThan(15);expect(max).toBeLessThan(.008);
   for(let f=0;f<5;f++){
    const chain=report.controls.filter((c:any)=>c.name.startsWith("A100_"+side+"_finger"+f+"_"));
    expect(chain).toHaveLength(3);
    expect(chain.reduce((sum:number,c:any)=>sum+c.vertices,0)).toBeGreaterThan(4);
   }
  }
 });
});
describe.each(["mobile","full"])("A250 palm corrective coverage %s",lod=>{
 it("weights proximal and distal thenar and hypothenar pads on both gloves",()=>{
  const base="public/assets/racer/athlete-v4-a250-",report=JSON.parse(readFileSync(base+lod+".rig.json","utf8"));
  for(const side of ["Left","Right"])for(const role of ["thenar","hypothenar"])for(const i of [0,1]){
   const c=report.controls.find((c:any)=>c.name==="A250_"+side+"_"+role+"_"+i);
   expect(c.vertices).toBeGreaterThanOrEqual(4);
   expect(c.mass).toBeGreaterThanOrEqual(.1);
  }
  expect(report.unweighted).toEqual([]);
 });
});
