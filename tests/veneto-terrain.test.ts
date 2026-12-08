import { buildV4Gates, gateSpacing, steepApexRelief } from "../src/game/course-v4";
import { raceSpline, measuredRacingTargets } from "../src/game/race-spline";
import { gateCrossing, gateLocal, gateWorld } from "../src/game/gate-frame";
import { detectBannerContact } from "../src/game/banner-contact";
import { describe, expect, it } from "vitest";
import { VenetoTerrain, estimatedVenetoGates, type VenetoMeta } from "../src/game/veneto-terrain";

const meta: VenetoMeta = {
  version: 1, crs: "EPSG:7795", spacing: 5, columns: 3, rows: 3,
  east: 0, north: 10, start: [0,10], direction: [1,0],
  startElevation: 2195, finishElevation: 1560, axis: [[0,0],[10,0]],
  attribution: "Synthetic fixture only; not Cortina elevations",
};
const values = new Float32Array([2195,1800,1560,2205,1820,1600,2220,1900,1620]);
describe("Native Veneto geometry",()=>{
  it("preserves the coordinate frame and endpoint elevations",()=>{
    const terrain=new VenetoTerrain(meta,values);
    expect(terrain.height(0,0)).toBe(0);
    expect(terrain.height(0,10)).toBe(-635);
    expect(terrain.unproject(...terrain.project(2.5,7.5))).toEqual([2.5,7.5]);
    expect(terrain.height(1,2)).toBeCloseTo(-156,8);
  });
  it("samples exactly the rendered triangles on both sides of their diagonal",()=>{
    const terrain=new VenetoTerrain(meta,values);
    const chunks=[...terrain.chunks(1)];
    expect(chunks).toHaveLength(4);
    for(const chunk of chunks) for(let i=0;i<chunk.indices.length;i+=3){
      const p=chunk.indices.slice(i,i+3).map(j=>chunk.positions.slice(3*j,3*j+3));
      const [x,y,z]=[0,1,2].map(a=>p.reduce((s,v)=>s+v[a],0)/3);
      expect(terrain.height(x,z)).toBeCloseTo(y,8);
      const [a,b,c]=p;
      expect((b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2])).toBeGreaterThan(0);
    }
  });
  it("keeps measured near triangles and continuous outer strips",()=>{
    const large:VenetoMeta={...meta,columns:9,rows:9,north:40,start:[0,40],nativeWindow:[0,0,4,4]};
    const raster=new Float32Array(81);
    for(let j=0;j<9;j++)for(let i=0;i<9;i++)raster[j*9+i]=2195-i*317.5+j*3;
    // Keep every sample above the loader's 1000 m threshold.
    for(let j=0;j<9;j++)for(let i=3;i<9;i++)raster[j*9+i]=1560-(i-2)*12+j*3;
    const terrain=new VenetoTerrain(large,raster);
    const chunks=[...terrain.chunks(64,3)];
    expect(chunks.filter(c=>c.native)).toHaveLength(1);
    expect(chunks.some(c=>!c.native)).toBe(true);
    for(const chunk of chunks) for(let i=0;i<chunk.positions.length;i+=3) {
      const [x,y,z]=chunk.positions.slice(i,i+3);
      expect(terrain.height(x,z)).toBeCloseTo(y,7);
    }
    const near=chunks.find(c=>c.native)!;
    const far=chunks.filter(c=>!c.native);
    // Shared vertical seam contains every native vertex (no T junctions).
    for(let row=0;row<=4;row++) {
      const [x,z]=terrain.project(20,40-row*5);
      expect(near.positions.some((v,i)=>i%3===0&&v===x&&near.positions[i+2]===z)).toBe(true);
      expect(far.some(c=>c.positions.some((v,i)=>i%3===0&&v===x&&c.positions[i+2]===z))).toBe(true);
    }
  });
  it("aligns the gate plane, scoring, banner contact and spline",()=>{
    const gates=[{id:0,x:12,z:50,width:20},{id:1,x:-9,z:100,width:20},{id:2,x:14,z:150,width:20}];
    const g={...gates[0],heading:Math.atan(raceSpline(gates,200,50).slope)};
    const a=gateWorld(g,0,-2),b=gateWorld(g,0,2);
    expect(gateCrossing(g,a,b)?.valid).toBe(true);
    expect(gateCrossing(g,b,a)).toBeNull();
    expect(gateCrossing(g,gateWorld(g,12,-2),gateWorld(g,12,2))?.valid).toBe(false);
    const local=gateLocal(g,gateWorld(g,10,0));
    expect(local.x).toBeCloseTo(10,8);expect(local.z).toBeCloseTo(0,8);
    expect(detectBannerContact({...a,height:0},{...b,height:0},g)).toBeNull();
    const hit=detectBannerContact({...gateWorld(g,10.7,-2),height:0},{...gateWorld(g,10.7,2),height:0},g);
    expect(hit?.crash).toBe(true);
    expect(raceSpline(gates,200,50).x).toBeCloseTo(g.x,8);
    expect(raceSpline(gates,200,50-.0001).slope).toBeCloseTo(raceSpline(gates,200,50+.0001).slope,4);
  });
  it("smooths the racing line without moving oriented gates or using their pole margins",()=>{
    const centres=[{id:0,x:12,z:45,width:18},{id:1,x:-13,z:90,width:19},
      {id:2,x:14,z:140,width:18},{id:3,x:-12,z:185,width:20}];
    const gates=centres.map(g=>({...g,estimated:true,heading:Math.atan(raceSpline(centres,230,g.z).slope)}));
    const original=JSON.stringify(gates);
    const points=measuredRacingTargets(gates,230);
    expect(points).toHaveLength(gates.length+2);
    expect(JSON.stringify(gates)).toBe(original);
    expect(points.every((p,i)=>!i||p.z>points[i-1].z)).toBe(true);
    for(const [i,g] of gates.entries()){
      const point=points[i+1], local=gateLocal(g,point);
      expect(local.z).toBeCloseTo(0,8);
      expect(Math.abs(local.x)).toBeLessThanOrEqual(g.width*.34+1e-8);
      expect(raceSpline(gates,230,point.z).x).toBeCloseTo(point.x,8);
      const a={x:raceSpline(gates,230,point.z-.05).x,z:point.z-.05};
      const b={x:raceSpline(gates,230,point.z+.05).x,z:point.z+.05};
      expect(gateCrossing(g,a,b)?.valid).toBe(true);
    }
    const before=centres.reduce((sum,g)=>sum+Math.abs(g.x),0);
    const after=points.reduce((sum,p)=>sum+Math.abs(p.x),0);
    expect(after).toBeLessThan(before);
  });
  it("rejects malformed or incomplete grids",()=>{
    expect(()=>new VenetoTerrain(meta,new Float32Array(2))).toThrow();
    const bad=values.slice();bad[4]=NaN;
    expect(()=>new VenetoTerrain(meta,bad)).toThrow();
  });
  it("sets an adaptive number of oriented narrow gates on a schematic 2105m test corridor",()=>{
    const terrain={finishZ:2105,center:(z:number)=>40*Math.sin(z/2105*2*Math.PI),height:(x:number,z:number)=>-z*.30+x*.04};
    const gates=buildV4Gates(terrain);
    expect(gates).toHaveLength(34);
    expect(gates.filter(g=>g.turning)).toHaveLength(gates.length-4);
    expect(gates.every(g=>g.width>=6&&g.width<=8&&Number.isFinite(g.heading))).toBe(true);
    for(const [i,g] of gates.entries()){
      expect(Math.abs(g.x-terrain.center(g.z))).toBeLessThan(25);
      if(i)expect(g.z-gates[i-1].z).toBeGreaterThanOrEqual(43-1e-8);
    }
    expect(gateSpacing(gates).slice(1).every(g=>g.turningPoleDistanceM!>=25)).toBe(true);
    const gaps=gates.slice(1).map((g,i)=>Math.hypot(g.x-gates[i].x,g.z-gates[i].z,terrain.height(g.x,g.z)-terrain.height(gates[i].x,gates[i].z)));
    expect(Math.min(...gaps)).toBeGreaterThan(50);
    expect(gaps.reduce((a,b)=>a+b,0)/gaps.length).toBeGreaterThan(60);
    // Prevent the regression: gate count alone doesn't prove a turning course.
    const offsets=gates.map(g=>g.x-terrain.center(g.z));
    expect(offsets.filter(x=>x>=7).length).toBeGreaterThanOrEqual(10);
    expect(offsets.filter(x=>x<=-7).length).toBeGreaterThanOrEqual(10);
    expect(offsets.slice(1).filter((x,i)=>Math.abs(x-offsets[i])>=15).length).toBeGreaterThanOrEqual(15);
    const slopes=gates.slice(1).map((g,i)=>(g.x-gates[i].x)/(g.z-gates[i].z));
    expect(slopes.slice(1).filter((x,i)=>x*slopes[i]<0&&Math.abs(x-slopes[i])>.2).length).toBeGreaterThanOrEqual(12);
  });
  it("relieves a steep near-right-angle apex without widening or eliminating the turn",()=>{
    const a={id:7,x:-18.65,z:420.81,width:6.77};
    const g={id:8,x:60.24,z:464.78,width:7.17};
    const b={id:9,x:33.67,z:512.76,width:7.46};
    expect(steepApexRelief(a,g,b,54.12,.385)).toBeCloseTo(58.24,8);
    expect(steepApexRelief(a,g,b,54.12,.034)).toBe(g.x);
    expect(g.width).toBe(7.17);
    expect(steepApexRelief(a,g,{...b,x:120},54.12,.385)).toBe(g.x);
  });
  it("reduces gate count on a shorter corridor without sacrificing turn rhythm",()=>{
    const terrain={finishZ:1754,center:(z:number)=>35*Math.sin(z/1754*2*Math.PI),height:(x:number,z:number)=>-z*.36+x*.04};
    const gates=buildV4Gates(terrain);
    expect(gates.length).toBeGreaterThanOrEqual(26);
    expect(gates.length).toBeLessThan(34);
    expect(gates.every((g,i)=>!i||g.z-gates[i-1].z>=43-1e-8)).toBe(true);
    expect(gateSpacing(gates).slice(1).every(g=>g.turningPoleDistanceM!>=25)).toBe(true);
    const offsets=gates.map(g=>g.x-terrain.center(g.z));
    expect(offsets.filter(x=>x>=6).length).toBeGreaterThanOrEqual(8);
    expect(offsets.filter(x=>x<=-6).length).toBeGreaterThanOrEqual(8);
    expect(offsets.slice(1).filter((x,i)=>Math.abs(x-offsets[i])>=12).length).toBeGreaterThanOrEqual(12);
  });
  it("rejects a course too short for the adaptive safe Super-G set",()=>{
    const terrain=new VenetoTerrain(meta,values);
    expect(()=>estimatedVenetoGates(terrain)).toThrow(/too short/);
  });
});
