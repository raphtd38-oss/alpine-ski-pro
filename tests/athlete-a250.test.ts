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