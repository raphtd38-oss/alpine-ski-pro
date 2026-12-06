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
  it("rejects malformed or incomplete grids",()=>{
    expect(()=>new VenetoTerrain(meta,new Float32Array(2))).toThrow();
    const bad=values.slice();bad[4]=NaN;
    expect(()=>new VenetoTerrain(meta,bad)).toThrow();
  });
  it("keeps all 43 estimated gate groups distinct, 39 directional",()=>{
    const terrain=new VenetoTerrain(meta,values), gates=estimatedVenetoGates(terrain);
    expect(gates).toHaveLength(43);
    expect(gates.filter(g=>g.turning)).toHaveLength(39);
    expect(gates.every(g=>g.estimated)).toBe(true);
    expect(gates.every((g,i)=>!i||g.z>gates[i-1].z)).toBe(true);
    expect(gates.filter(g=>g.turning).every(g=>Math.abs(g.x-terrain.center(g.z))>g.width/2)).toBe(true);
  });
});
