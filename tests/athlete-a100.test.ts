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