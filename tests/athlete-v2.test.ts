import {describe,it,expect} from "vitest";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {AthleteV2Motion} from "../src/render/athlete-v2/motion";
import {SuperGCompetitionPose} from "../src/render/superg-carve-kinematics";
import type {Frame} from "../src/game/types";

function frame(t:number,edge:number,height=0):Frame{
  return {t,x:0,z:100+t*29,heading:edge*.2,edge,height,tuck:.65,fallen:0,
    vx:0,vz:29,pressure:height?0:1.35,lateralAcceleration:height?0:edge*17,
    load:.5+.4*edge,skid:.02,startPhase:12,edgeLeft:edge,edgeRight:edge};
}
describe("independent athlete V2 motion",()=>{
  it("banks symmetrically, preserves contacts and stands up between carves",()=>{
    for(const direction of [-1,1]){
      const raw=new SuperGCompetitionPose(),v2=new AthleteV2Motion();
      let t=0;
      const sample=(edge:number,height=0)=>{t+=1/120;const f=frame(t,edge,height);
        const a=raw.sample(f,1/120),b=v2.sample(a,f,1/120);
        expect(b.leftFoot).toBe(a.leftFoot);expect(b.rightFoot).toBe(a.rightFoot);
        return b;};
      let p=sample(direction*.95);
      for(let i=0;i<180;i++)p=sample(direction*.95);
      expect(Math.sign(p.bankDeg)).toBe(-direction);
      expect(Math.abs(p.bankDeg)).toBeGreaterThan(25);
      const hip=p.pelvisHeightM;
      for(let i=0;i<120;i++)p=sample(0);
      expect(Math.abs(p.bankDeg)).toBeLessThan(3);
      expect(p.pelvisHeightM).toBeGreaterThan(hip);
    }
  });
  it("keeps angular velocity and all body channels finite through edge switches and flight",()=>{
    for(const fps of [30,60,120,144]){
      const raw=new SuperGCompetitionPose(),v2=new AthleteV2Motion();
      let prev:number|undefined;
      for(let i=0;i<fps*6;i++){
        const t=i/fps,f=frame(t,.95*Math.sin(t*3),t>3&&t<3.8?.5:0);
        const p=v2.sample(raw.sample(f,1/fps),f,1/fps);
        for(const x of [p.bankDeg,p.pelvisHeightM,p.pelvisShiftM,p.spinePitchDeg,p.headPitchDeg])
          expect(Number.isFinite(x)).toBe(true);
        if(prev!==undefined)expect(Math.abs(p.bankDeg-prev)*fps).toBeLessThanOrEqual(220.001);
        expect(p.pelvisHeightM).toBeGreaterThanOrEqual(.805);
        expect(p.pelvisHeightM).toBeLessThanOrEqual(1.045);
        prev=p.bankDeg;
      }
    }
  });
  it("does not blend a previous run after a replay seek",()=>{
    const raw=new SuperGCompetitionPose(),v2=new AthleteV2Motion();
    const f=frame(5,.9);v2.sample(raw.sample(f,1/60),f,1/60);
    const restart=frame(0,0),a=raw.sample(restart,1/60);
    expect(v2.sample(a,restart,1/60).bankDeg).toBeCloseTo(new AthleteV2Motion().sample(a,restart,1/60).bankDeg,10);
  });
});
describe.each(["mobile","full"])("independently generated athlete %s",(lod)=>{
  const old=readFileSync("public/assets/racer/athlete-"+lod+".glb");
  const next=readFileSync("public/assets/racer/athlete-v2-"+lod+".glb");
  const parse=(b:Buffer)=>JSON.parse(b.toString("utf8",20,20+b.readUInt32LE(12)));
  const a=parse(old),b=parse(next);
  it("preserves original asset, skeleton, animations and changes the real vertex surface",()=>{
    expect(b.asset.extras.athleteVersion).toBe(2);
    expect(b.asset.extras.sourceSHA256).toBe(createHash("sha256").update(old).digest("hex"));
    expect(b.asset.extras.changedVertices).toBeGreaterThan(100);
    expect(b.asset.extras.maxSurfaceDisplacementM).toBeGreaterThan(.001);
    expect(b.asset.extras.maxSurfaceDisplacementM).toBeLessThan(.04);
    expect(b.skins).toEqual(a.skins);expect(b.nodes).toEqual(a.nodes);
    expect(b.animations).toEqual(a.animations);
    expect(b.meshes[0].extras.targetNames).toEqual(a.meshes[0].extras.targetNames);
    const i=a.meshes[0].primitives[0].attributes.POSITION;
    const position=(buf:Buffer,doc:any)=>{
      const ac=doc.accessors[i],view=doc.bufferViews[ac.bufferView];
      const start=28+buf.readUInt32LE(12)+(view.byteOffset??0)+(ac.byteOffset??0);
      return buf.subarray(start,start+view.byteLength);
    };
    expect(position(old,a).equals(position(next,b))).toBe(false);
  });
});
