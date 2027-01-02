import { gateSpacing } from "../src/game/course-v4";
import { buildCortinaSuperG, CORTINA_SG_SET, glideLine } from "../src/game/cortina-superg-set";
import { SPEED_POLE_CLEARANCE_M, raceSpline, measuredRacingTargets } from "../src/game/race-spline";
import { gateCrossing, gateLocal, gateWorld } from "../src/game/gate-frame";
import { detectBannerContact } from "../src/game/banner-contact";
import { describe, expect, it } from "vitest";
import { VenetoTerrain, type VenetoMeta } from "../src/game/veneto-terrain";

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
    // Looking east down this course, the south is on the right: toward -x.
    expect(terrain.height(-1,2)).toBeCloseTo(-156,8);
    expect(terrain.project(2,9)).toEqual([-1,2]);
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
      // The line may use the whole gate but the room kept beside its poles: with
      // turns as wide as real ones it passes close to the pole, not two metres off.
      expect(Math.abs(local.x)).toBeLessThanOrEqual(g.width/2-SPEED_POLE_CLEARANCE_M);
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
  // Replaces the V4 builder tests (26-34 game gates, removed with buildV4Gates):
  // the measured course now follows the 2026 Olympic set (FIS codex 5183).
  it("sets the spec's FIS gates and direction changes on a schematic 2105m test corridor",()=>{
    const terrain={finishZ:2105,center:(z:number)=>40*Math.sin(z/2105*2*Math.PI),height:(x:number,z:number)=>-z*.30+x*.04};
    const gates=buildCortinaSuperG(terrain);
    expect(gates).toHaveLength(CORTINA_SG_SET.gates);
    expect(gates.filter(g=>g.turning)).toHaveLength(CORTINA_SG_SET.directionChanges);
    // The first gate leaves the start straight. (Until the PR 97 review the
    // set came from an equal-time builder: last gate gliding too, turning
    // gates alternating by id parity around the glide line, every interval
    // within half to twice the mean. The review asked for a World Cup
    // setter instead: gates are not spaced evenly, a delayed gate keeps the
    // turn direction, so those three checks are replaced by the FIS rules.)
    expect(gates[0].turning).toBe(false);
    expect(gates.every(g=>g.width>=6&&g.width<=8&&Number.isFinite(g.heading))).toBe(true);
    expect(gates.every((g,i)=>!i||g.z>gates[i-1].z)).toBe(true);
    // ICR 1001.3.4 and 1003.1.1: 25 m between turning poles, 15 m before a delayed gate.
    expect(gateSpacing(gates).slice(1).every((g,i)=>g.turningPoleDistanceM!>=(gates[i+1].combination?.kind==="delay"?15:25))).toBe(true);
    // Turning gates alternate their turning pole: a direction change at each one.
    const turns=gates.filter(g=>g.turning);
    for(let i=1;i<turns.length;i++){
      const between=gates.slice(gates.indexOf(turns[i-1])+1,gates.indexOf(turns[i]));
      const sideOf=(g:typeof gates[number])=>{const p=gateWorld(g,(g.turnSide??1)*g.width/2,0),q=gateWorld(g,-(g.turnSide??1)*g.width/2,0);return Math.sign(p.x-q.x);};
      if(!between.some(g=>g.combination?.kind==="delay"))expect(sideOf(turns[i]),`gates ${turns[i-1].id + 1}-${turns[i].id + 1}`).toBe(-sideOf(turns[i-1]));
    }
    // ICR 1003.1.2: a variety of long and medium turns, not an even rhythm.
    const gaps=gateSpacing(gates).slice(1).map(g=>g.turningPoleDistanceM!);
    const mean=gaps.reduce((a,b)=>a+b,0)/gaps.length;
    const sd=Math.sqrt(gaps.reduce((a,b)=>a+(b-mean)**2,0)/gaps.length);
    // Part of the variety comes from the slope, which is even on this corridor.
    // On the measured slope the spread is .11, as on real courses (trace-fis).
    expect(sd/mean).toBeGreaterThan(.07);
    expect(Math.max(...gaps)).toBeLessThan(mean*3);
  });
  it("keeps every gate inside a measured corridor",()=>{
    const terrain={finishZ:1754,center:(z:number)=>35*Math.sin(z/1754*2*Math.PI),height:(x:number,z:number)=>-z*.36+x*.04};
    const corridor={start:-90,step:5,left:Array(420).fill(18),right:Array(420).fill(30)};
    const gates=buildCortinaSuperG(terrain,corridor);
    expect(gates).toHaveLength(CORTINA_SG_SET.gates);
    for(const g of gates)for(const side of [-1,1]){
      const pole=g.x+side*g.width/2*Math.cos(g.heading!)-terrain.center(g.z);
      expect(pole).toBeGreaterThan(-18+CORTINA_SG_SET.netClearanceM-1);
      expect(pole).toBeLessThan(30-CORTINA_SG_SET.netClearanceM+1);
    }
  });
  it("rejects a course too short for the Super-G",()=>{
    const terrain=new VenetoTerrain(meta,values);
    expect(()=>buildCortinaSuperG(terrain)).toThrow(/too short/);
  });
});
