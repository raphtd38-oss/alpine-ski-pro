import { test,expect } from "@playwright/test";

// The lower leg stays in its boot while the slalom racer moves: the drawn
// rig is traced tick by tick (src/main.ts traceBootFit) through linked
// turns, a right turn and a landing. The sole stays on its binding (ankle
// bone on its target, at the cuff pivot) and the tibia passes through the
// cuff mouth: its offset across the boot, in the cuff frame, stays small
// while the skis are on edge. A parent check in the model cannot see this.
test("the slalom shin stays in its boot cuff through turns and a landing", async({page})=>{
  test.setTimeout(180000);
  const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto("/?discipline=SL&quality=low&renderer=webgl2");
  await expect(page.locator("#loading")).toHaveCount(0,{timeout:120000});
  type Row={edge:number;height:number;landingShock:number;segmentErrorM:number;ankleM:number[];shinInCuff:{pivotM:number;acrossM:number}[]};
  const runs:{linked:Row[];right:Row[];landing:Row[]}=await page.evaluate(()=>{
    const api=(window as any).__ski;
    api.start(true,true);api.freezeSimulation(true);
    const z=api.getCourse().gates[2].z-6,go=(n:number,steer:number)=>api.traceBootFit(n,{steer,tuck:false,brake:false,jump:false});
    // Turns of .6 to .9 s: held longer at full lock, the first one slows the
    // racer to 6.6 m/s, too slow to lean past 1 rad in the next.
    api.prepareAthleteTrial(z,12);go(60,0);const linked=[...go(70,-1),...go(80,1),...go(110,-1)];
    api.prepareAthleteTrial(z,12);go(60,0);const right=go(110,1);
    api.prepareAthleteTrial(z,12,.7);const landing=go(150,0);
    return {linked,right,landing};
  });
  const median=(v:number[])=>{const s=[...v].sort((a,b)=>a-b);return s[Math.floor((s.length-1)/2)];};
  for(const [name,rows] of Object.entries(runs)) {
    for(const r of rows) {
      expect(Math.max(...r.ankleM),`${name}: ankle bone off its target`).toBeLessThan(.003);
      expect(Math.max(...r.shinInCuff.map(c=>c.pivotM)),`${name}: ankle off the cuff pivot`).toBeLessThan(.003);
      expect(r.segmentErrorM,`${name}: leg segment length`).toBeLessThan(.0005);
    }
  }
  const across=(rows:Row[])=>rows.filter(r=>Math.abs(r.edge)>.8).flatMap(r=>r.shinInCuff.map(c=>Math.abs(c.acrossM)));
  // Both edges are reached, and held long enough to measure.
  expect(Math.min(...runs.linked.map(r=>r.edge))).toBeLessThan(-1);
  expect(Math.max(...runs.linked.map(r=>r.edge))).toBeGreaterThan(1);
  expect(Math.max(...runs.right.map(r=>r.edge))).toBeGreaterThan(1);
  expect(across(runs.linked).length).toBeGreaterThan(200);
  expect(across(runs.right).length).toBeGreaterThan(60);
  // Before the fix: median 4.5 cm, the shin through the cuff shell.
  expect(median(across(runs.linked)),"linked turns: median shin offset across the cuff").toBeLessThan(.02);
  expect(median(across(runs.right)),"right turn: median shin offset across the cuff").toBeLessThan(.02);
  // The landing: airborne, then a shock, then on the snow, shin in the cuff.
  expect(Math.max(...runs.landing.map(r=>r.height))).toBeGreaterThan(.2);
  expect(Math.max(...runs.landing.map(r=>r.landingShock))).toBeGreaterThan(0);
  expect(runs.landing.at(-1)!.height).toBe(0);
  expect(Math.max(...runs.landing.flatMap(r=>r.shinInCuff.map(c=>Math.abs(c.acrossM))))).toBeLessThan(.015);
  expect(errors).toEqual([]);
});
