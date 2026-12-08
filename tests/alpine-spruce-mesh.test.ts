import { describe,expect,it } from "vitest";
import { appendSnowSpruce, appendNaturalConifer, type TreeMesh } from "../src/render/alpine-tree-geometry";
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

it("creates bounded repeatable foreground conifers for all three species",()=>{
 for(const [larch,pine] of [[false,false],[true,false],[false,true]])for(const detail of [3,4,5]){
  const a:TreeMesh={p:[],i:[],colors:[]},b:TreeMesh={p:[],i:[],colors:[]};
  appendNaturalConifer(a,20,-90,300,12,sample(),detail,larch,pine);
  appendNaturalConifer(b,20,-90,300,12,sample(),detail,larch,pine);
  expect(a).toEqual(b);
  expect(a.p.every(Number.isFinite)).toBe(true);
  expect(a.i.every(i=>Number.isInteger(i)&&i>=0&&i<a.p.length/3)).toBe(true);
  expect(a.colors.length).toBe(a.p.length/3*4);
  expect(a.colors.every(v=>v>=0&&v<=1)).toBe(true);
  expect(a.i.length/3).toBeLessThan(4000);
 }
});

it("bounds foreground Ultra triangle cost even with every bough present",()=>{
 for(const pine of [false,true]){
  const m:TreeMesh={p:[],i:[],colors:[]};
  appendNaturalConifer(m,0,0,0,12,()=>.5,5,false,pine);
  expect(m.i.length/3).toBeLessThanOrEqual(2460);
  expect(m.i.length/3).toBeGreaterThan(2000);
 }
});
