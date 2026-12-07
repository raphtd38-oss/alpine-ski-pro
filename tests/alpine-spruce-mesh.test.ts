import { describe,expect,it } from "vitest";
import { appendSnowSpruce, type TreeMesh } from "../src/render/alpine-tree-geometry";
const sample=()=>{let seed=123456;return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}};
describe("alpine spruce geometry",()=>{
  it("creates deterministic bounded mesh geometry at all five detail levels",()=>{
    for(let detail=1;detail<=5;detail++){
      const m:TreeMesh={p:[],i:[],colors:[]};
      appendSnowSpruce(m,20,-90,300,12,sample(),detail);
      expect(m.p.length%3).toBe(0);
      expect(m.i.length%3).toBe(0);
      expect(m.colors.length).toBe(m.p.length/3*4);
      expect(m.p.every(Number.isFinite)).toBe(true);
      expect(m.i.every(i=>Number.isInteger(i)&&i>=0&&i<m.p.length/3)).toBe(true);
      expect(m.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1)).toBe(true);
      const ys=m.p.filter((_,i)=>i%3===1);
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(-90.1);
      expect(Math.max(...ys)).toBeLessThan(-77);
      const n:TreeMesh={p:[],i:[],colors:[]};
      appendSnowSpruce(n,20,-90,300,12,sample(),detail);
      expect(n).toEqual(m);
    }
  });
});
it("varies pine and spruce crowns without invalid indices",()=>{
  const spruce:TreeMesh={p:[],i:[],colors:[]},pine:TreeMesh={p:[],i:[],colors:[]};
  appendSnowSpruce(spruce,0,0,0,12,sample(),4);
  appendSnowSpruce(pine,0,0,0,12,sample(),4,false,true);
  expect(pine.p).not.toEqual(spruce.p);
  for(const tree of [spruce,pine]){
    expect(tree.colors.length).toBe(tree.p.length/3*4);
    expect(tree.i.every(i=>i>=0&&i<tree.p.length/3)).toBe(true);
  }
});
