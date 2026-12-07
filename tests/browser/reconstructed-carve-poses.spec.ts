import { waitForGameFrame } from "./render-frame";
import {test,expect} from "@playwright/test";
import {writeFileSync} from "node:fs";

/**
 * Full-speed carving on the ACTUAL 25-joint GLB. This uses a controlled
 * render-only Frame through the existing DEV inspectPose API: no hidden
 * gameplay or race physics overrides. Prevent false confidence from the
 * 23 km/h low-edge start-house-only comparison.
 */
test("full-speed left and right ski carve silhouette A/B",async({page})=>{
  test.setTimeout(360000);
  const out:Record<string,any>={};
  const errors:string[]=[];
  page.on("pageerror",e=>errors.push(e.message));
  for(const mode of ["human-v3","rebuild","athlete-v2"]){
    await page.goto("/?quality=low&racer=mobile&renderer=webgl2&pose="+mode);
    await expect(page.locator("#loading")).toHaveCount(0,{timeout:75000});
    await page.locator("#play").click();
    await page.evaluate(()=>{const a=(window as any).__ski;
      a.start();a.freezeSimulation(true);});
    for(const [turn,edge] of [["left",-.94],["right",.94]] as const){
      const f={
        t:14,x:0,z:330,heading:edge*.16,edge,
        height:0,tuck:1,fallen:0,vx:0,vz:29,
        pressure:1.42,lateralAcceleration:edge*17,
        load:edge>0?.88:.12,skid:.02,flex:.7,startPhase:14,
        edgeLeft:edge,edgeRight:edge,
        skiYawLeft:edge*.16,skiYawRight:edge*.16,
      };
      // Static silhouettes must be independent of the previous turn. Advance
      // the actual render/IK controller for a fixed 2 s (20 x 0.1 s),
      // never wait for the asserted angle or overwrite any joint.
      await page.evaluate(async f=>{
        const url=performance.getEntriesByType("resource").find(r=>r.name.includes("/deps/playcanvas.js"))!.name;
        const pc=await import(/* @vite-ignore */ url) as typeof import("playcanvas");
        (window as any).__ski.inspectPose(f,true);
        const app=pc.Application.getApplication()!;
        for(let i=0;i<20;i++) app.fire("update",.1);
      },f);
      await waitForGameFrame(page);
      await page.screenshot({path:"test-results/reconstruction-29mps-"+mode+"-"+turn+".png"});
      const p=await page.evaluate(()=>(window as any).__ski.getAthletePose().competitionPose);
      expect.soft(p.humanMode).toBe(true);
      expect.soft(p.leftSkiBaseClearanceM).toBeCloseTo(.008,2);
      expect.soft(p.rightSkiBaseClearanceM).toBeCloseTo(.008,2);
      expect.soft(p.leftAnkleTargetErrorM).toBeLessThan(.01);
      expect.soft(p.rightAnkleTargetErrorM).toBeLessThan(.01);
      expect.soft(p.headWorld[1]-p.pelvisWorld[1]).toBeGreaterThan(.35);
      if(mode!=="human-v3"){
        // Strong angulation must be visible on the actual mesh in both turns.
        expect.soft(Math.sign(p.bodyBankDeg)).toBe(-Math.sign(edge));
        expect.soft(Math.abs(p.bodyBankDeg)).toBeGreaterThan(25);
        const outer=edge>0?p.rightKneeFlexionDeg:p.leftKneeFlexionDeg;
        const inner=edge>0?p.leftKneeFlexionDeg:p.rightKneeFlexionDeg;
        expect.soft(inner-outer).toBeGreaterThan(15);
        expect.soft(p.leftHumanHandTargetErrorM).toBeLessThan(.12);
        expect.soft(p.rightHumanHandTargetErrorM).toBeLessThan(.12);
        for(const side of ["left","right"]){
          const shoulder=p[side+"ShoulderWorld"], elbow=p[side+"ElbowWorld"],
            hand=p[side+"WristWorld"];
          expect.soft(shoulder[1]-elbow[1]).toBeGreaterThan(.10);
          expect.soft(shoulder[1]-hand[1]).toBeGreaterThan(.12);
          const forward=(hand[0]-shoulder[0])*Math.sin(f.heading)+
            (hand[2]-shoulder[2])*Math.cos(f.heading);
          expect.soft(forward).toBeGreaterThan(.12);
          expect.soft(p[side+"HandGripErrorM"]).toBeLessThan(.015);
        }
      }
      out[mode+"-"+turn]={
        pelvis:p.pelvisWorld,head:p.headWorld,
        knees:[p.leftKneeWorld,p.rightKneeWorld],
        angle:[p.leftKneeFlexionDeg,p.rightKneeFlexionDeg],
        bank:p.bodyBankDeg,hip:p.pelvisHeightM,
        hands:[p.leftHumanHandTargetErrorM,p.rightHumanHandTargetErrorM],
        shoulders:[p.leftShoulderWorld,p.rightShoulderWorld],
        elbows:[p.leftElbowWorld,p.rightElbowWorld],
        wrists:[p.leftWristWorld,p.rightWristWorld],
      };
    }
  }
  writeFileSync("test-results/reconstruction-29mps.json",JSON.stringify(out,null,2));
  console.info("[RECONSTRUCTION_29MPS]",JSON.stringify(out));
  expect(errors).toEqual([]);
});
