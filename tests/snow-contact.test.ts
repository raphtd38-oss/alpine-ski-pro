import { describe, expect, it } from "vitest";
import * as pc from "playcanvas";
import { ACROSS, cutOf, slideRow } from "../src/game/ski-track";
import { SnowCloud, type Patch } from "../src/game/snow-cloud";
import { Outlet, thrownByBody, thrownBySki, type SnowTelemetry } from "../src/game/snow-throw";
import { SkiTracks } from "../src/render/ski-tracks";
import { nullApp } from "./null-app";

/** A left turn at 26 m/s: the ski on the -X side carries most of the load. */
const turn: SnowTelemetry = { vx: 0, vz: 26, height: 0, heading: 0, edge: .95, edgeLeft: .98, edgeRight: .9, normalForceLeft: 1500, normalForceRight: 500, skiYawLeft: .02, skiYawRight: .02 };
const flat: Patch = { x: 0, z: 0, height: 0, slopeX: 0, slopeZ: 0 };
const dice = (seed = 1) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

describe("competition ski-to-snow contact", () => {
  it("leaves two distinct grooves; outside ski displaces more snow", () => {
    const outside = cutOf(turn, 0)!, inside = cutOf(turn, 1)!;
    expect(outside).toBeDefined(); expect(inside).toBeDefined();
    expect(outside.depth).toBeGreaterThan(2 * inside.depth);
    expect(outside.bank).toBeGreaterThan(inside.bank);
    expect(outside.high).toBeGreaterThan(inside.high);
    // Both skis lean into the turn: each pushes its snow to the outside of it.
    expect([outside.side, inside.side]).toEqual([-1, -1]);
  });
  it("snow marks disappear airborne, remain bounded under hard skidding", () => {
    const skid: SnowTelemetry = { ...turn, vx: -9, edgeLeft: 1.1, normalForceLeft: 6000, landingShock: 1 };
    expect(cutOf({ ...skid, height: .3 }, 0)).toBeUndefined();
    const c = cutOf(skid, 0)!;
    expect(c.depth).toBeLessThanOrEqual(.15); expect(c.groove).toBeLessThanOrEqual(.066);
    expect(c.swept).toBeLessThanOrEqual(1.8); expect(c.bank).toBeLessThanOrEqual(.3); expect(c.crumbs).toBeLessThanOrEqual(1);
  });
  it("outer- and inner-ski plumes originate at different boot locations", () => {
    const thrown = ([0, 1] as const).map(ski => {
      const random = dice(5), cloud = new SnowCloud(4000, random), outlet = new Outlet(cloud, random, 1), x = ski ? .3 : -.3, t = thrownBySki(turn, ski);
      for (let k = 0; k < 30; k++) { const z = 26 * k / 60; outlet.throwFromSki(t, { x, y: 0, z: z - .9 }, { x, y: 0, z: z + .8 }, flat, 0, 26, 1 / 60); }
      return { mass: t.mass, count: cloud.count, leaves: Math.max(...Array.from({ length: cloud.count }, (_, i) => cloud.at[i * 3])) };
    });
    expect(thrown[0].mass).toBeGreaterThan(2 * thrown[1].mass);
    expect(thrown[0].count).toBeGreaterThan(thrown[1].count);
    // The snow goes to -X: that of each ski begins under it.
    expect(thrown[0].leaves).toBeLessThan(-.2); expect(thrown[1].leaves).toBeGreaterThan(.2); expect(thrown[1].leaves).toBeLessThan(.5);
  });
  it("fall creates a temporary snow cloud with smooth decay", () => {
    const random = dice(9), cloud = new SnowCloud(4000, random), outlet = new Outlet(cloud, random, 1), dt = 1 / 60, seen: number[] = [];
    // A hip slides from 20 m/s to rest in two seconds, then lies there.
    let z = 0; for (let k = 0; k < 420; k++) { z += Math.max(0, 20 - 10 * k * dt) * dt; outlet.throwFromBody({ x: 0, y: 0, z }, .2, .0015, flat, dt); cloud.step(dt); seen.push(cloud.count); }
    expect(seen[59]).toBeGreaterThan(20); expect(seen[59]).toBeGreaterThan(seen[119]); expect(seen[119]).toBeGreaterThan(seen[180]); expect(seen.at(-1)).toBe(0);
    expect(Math.max(...seen.slice(1).map((n, k) => Math.abs(n - seen[k])))).toBeLessThan(40);
    expect(thrownByBody(.2, .0015, 20)).toBeGreaterThan(thrownByBody(.2, .0015, 10));
    expect(thrownByBody(.2, .0015, 0)).toBe(0); expect(thrownByBody(.2, 0, 20)).toBe(0);
  });
});

describe("fallen body snow displacement",()=>{
  it("uses a broad trace perpendicular to travel instead of torso heading",()=>{
    const [lane]=new SkiTracks(nullApp(),new pc.Entity(),"high",new pc.Vec3(-.5,.55,.67).normalize(),1,1).lanes,snow=(x:number,z:number)=>x*.1-z*.2,p=lane.pieces[0];
    // The trace knows nothing of the racer but where he goes.
    lane.go({x:0,z:0},1,false,slideRow(.6),snow,1,0);lane.go({x:0,z:1},1,false,slideRow(.6),snow,1,0);
    expect(p.rows).toBe(2);
    for(let i=0;i<2;i++){
      const row=Array.from({length:ACROSS},(_,j)=>p.data.subarray((i*ACROSS+j)*12,(i*ACROSS+j)*12+12)),seen=row.filter(v=>v[11]>.5||i===0&&v[8]>0);
      expect(Math.min(...row.map(v=>v[0]))).toBeLessThan(-.3);expect(Math.max(...row.map(v=>v[0]))).toBeGreaterThan(.3);expect(seen.length).toBeGreaterThan(5);
      for(const v of row){expect(v[2]).toBeCloseTo(i,5);const over=v[1]-snow(v[0],v[2]);expect(over).toBeGreaterThan(.0149);expect(over).toBeLessThan(.06);}
    }
    const [still]=new SkiTracks(nullApp(),new pc.Entity(),"high",new pc.Vec3(0,1,0),1,1).lanes;
    for(let k=0;k<3;k++)still.go({x:0,z:0},1,false,slideRow(.6),snow,1,0);
    expect(still.pieces.every(q=>q.rows===0)).toBe(true);
  });
  it("powder trails the slide direction and ceases when stationary",()=>{
    const slide=(vx:number,vz:number)=>{
      const random=dice(3),cloud=new SnowCloud(4000,random),outlet=new Outlet(cloud,random,1);
      for(let k=0;k<30;k++)outlet.throwFromBody({x:vx*k/60,y:0,z:vz*k/60},.3,.004,flat,1/60);
      let x=0,z=0;for(let i=0;i<cloud.count;i++){x+=cloud.speed[i*3];z+=cloud.speed[i*3+2];}
      return{count:cloud.count,x:x/cloud.count,z:z/cloud.count};
    };
    // It goes along with him, slower: he leaves it behind.
    const a=slide(10,0),b=slide(0,-10);
    expect(a.count).toBeGreaterThan(20);expect(a.x).toBeGreaterThan(1);expect(a.x).toBeLessThan(7);expect(Math.abs(a.z)).toBeLessThan(1);
    expect(b.z).toBeLessThan(-1);expect(b.z).toBeGreaterThan(-7);expect(Math.abs(b.x)).toBeLessThan(1);
    expect(slide(0,0).count).toBe(0);
  });
});
