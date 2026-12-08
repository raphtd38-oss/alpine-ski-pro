import {readFileSync} from "node:fs";
import {describe,it,expect} from "vitest";
describe.each(["mobile","full"])("A100 %s",lod=>{
  it("uses a real extended glTF skin, normalized weights and reports unused controls",()=>{
    const root="public/assets/racer/athlete-v4-a100-"+lod;
    const b=readFileSync(root+".glb"),len=b.readUInt32LE(12),d=JSON.parse(b.toString("utf8",20,20+len));
    const report=JSON.parse(readFileSync(root+".rig.json","utf8"));
    const skin=d.skins[0];expect(skin.joints.length).toBeGreaterThanOrEqual(100);
    expect(new Set(skin.joints).size).toBe(skin.joints.length);
    expect(d.accessors[skin.inverseBindMatrices].count).toBe(skin.joints.length);
    expect(report.weighted).toBeGreaterThan(30);
    expect(report.weighted+report.unweighted.length).toBe(skin.joints.length-25);
    for(const p of d.meshes[0].primitives){
      const a=d.accessors[p.attributes.WEIGHTS_0],j=d.accessors[p.attributes.JOINTS_0];
      expect(a.count).toBe(j.count);
      const offset=(ac:any)=>28+len+(d.bufferViews[ac.bufferView].byteOffset??0)+(ac.byteOffset??0);
      for(let i=0;i<a.count;i++){
        let sum=0;for(let k=0;k<4;k++){
          const weight=b.readFloatLE(offset(a)+16*i+4*k),id=b.readUInt16LE(offset(j)+8*i+2*k);
          expect(weight).toBeGreaterThanOrEqual(0);expect(id).toBeLessThan(skin.joints.length);sum+=weight;
        }expect(sum).toBeCloseTo(1,5);
      }
    }
  });
});

import * as pc from "playcanvas";
import {AnatomicalSecondary} from "../src/render/anatomical-secondary";
import type {Frame} from "../src/game/types";
it("moves different body regions independently without moving the parent or equipment socket",()=>{
  const rig=new pc.GraphNode("Rig"), hand=new pc.GraphNode("LeftHand"), socket=new pc.GraphNode("Pole");
  rig.addChild(hand);hand.addChild(socket);
  const names=["A100_Left_thigh_3","A100_Right_thigh_3","A100_Left_calf_3","A100_Left_finger1_0","A100_Left_finger4_0","A100_Mid_lumbar_2","A100_Mid_thorax_2"];
  const nodes=names.map(name=>{const n=new pc.GraphNode(name);(name.includes("finger")?hand:rig).addChild(n);return n;});
  const controller=new AnatomicalSecondary(rig);
  expect(controller.count).toBe(names.length);
  const f:Frame={t:0,x:0,z:0,heading:0,edge:.85,height:0,tuck:.75,fallen:0,pressure:.8,startPush:.4};
  for(let i=0;i<60;i++)controller.update(f,1/60);
  const rotations=nodes.map(n=>n.getLocalRotation().clone());
  expect(rotations[0].equals(rotations[1])).toBe(false);
  expect(rotations[0].equals(rotations[2])).toBe(false);
  expect(rotations[3].equals(rotations[4])).toBe(false);
  expect(rotations[5].equals(rotations[6])).toBe(false);
  expect(hand.getLocalRotation().equals(new pc.Quat())).toBe(true);
  expect(socket.getLocalRotation().equals(new pc.Quat())).toBe(true);
  controller.reset();
  for(const n of nodes)expect(n.getLocalRotation().equals(new pc.Quat())).toBe(true);
});
