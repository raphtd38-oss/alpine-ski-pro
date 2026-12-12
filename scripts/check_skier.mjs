import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const bytes=readFileSync("public/assets/racer/competitor.glb");
assert.equal(bytes.toString("ascii",0,4),"glTF");
assert.equal(bytes.readUInt32LE(4),2);
assert.equal(bytes.readUInt32LE(8),bytes.length);
const jsonEnd=20+bytes.readUInt32LE(12);
const g=JSON.parse(bytes.toString("utf8",20,jsonEnd));
assert.equal(bytes.readUInt32LE(jsonEnd+4),0x004e4942);
const binary=bytes.subarray(jsonEnd+8);
assert.equal(bytes.readUInt32LE(jsonEnd),binary.length);
assert.equal(g.animations?.length??0,0);
assert.equal(g.skins.length,1);
function accessor(id) {
  const a=g.accessors[id],v=g.bufferViews[a.bufferView];
  const Type=({5126:Float32Array,5123:Uint16Array,5125:Uint32Array,5121:Uint8Array})[a.componentType];
  const components=({SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16})[a.type];
  const byteStart=(v.byteOffset??0)+(a.byteOffset??0);
  assert.ok(Type && components && !v.byteStride);
  assert.ok((a.byteOffset??0)+components*a.count*Type.BYTES_PER_ELEMENT<=v.byteLength);
  return new Type(binary.buffer,binary.byteOffset+byteStart,a.count*components);
}
const nodes=g.nodes,skin=g.skins[0],parents=new Map(),used=new Set();
for(const [i,n] of nodes.entries()) for(const child of n.children??[]) {
  assert.ok(nodes[child] && !parents.has(child));parents.set(child,i);
}
for(let i=0;i<nodes.length;i++){
  const path=new Set();let parent=i;
  while(parents.has(parent)){assert.ok(!path.has(parent));path.add(parent);parent=parents.get(parent);}
  assert.ok(g.scenes[g.scene].nodes.includes(parent));
}
const bind=accessor(skin.inverseBindMatrices);
assert.equal(bind.length,skin.joints.length*16);
assert.ok(bind.every(Number.isFinite));
const index=name=>{const i=nodes.findIndex(n=>n.name===name);assert.notEqual(i,-1,name);return i;};
for(const side of ["minus","plus"]) {
  const mount=index("Ski mount "+side);
  for(const name of ["Binding","Boot shell","Cuff"])assert.equal(parents.get(index(name+" "+side)),mount);
  assert.notEqual(parents.get(index("Pole "+side)),mount);
}
let triangles=0,skinnedVertices=0;
for(const n of nodes.filter(n=>n.mesh!==undefined)) for(const p of g.meshes[n.mesh].primitives) {
  const a=p.attributes,pos=accessor(a.POSITION),ids=accessor(p.indices);
  assert.ok(pos.every(Number.isFinite));assert.ok(ids.every(i=>i<pos.length/3));
  assert.equal(ids.length%3,0);triangles+=ids.length/3;
  if(n.skin===undefined)continue;
  const joints=accessor(a.JOINTS_0),weights=accessor(a.WEIGHTS_0);
  assert.equal(joints.length,weights.length);assert.equal(joints.length/4,pos.length/3);
  for(let i=0;i<weights.length;i+=4) {
    let sum=0;
    for(let k=i;k<i+4;k++) {
      assert.ok(joints[k]<skin.joints.length && weights[k]>=0);
      if(weights[k]>0)used.add(joints[k]);
      sum+=weights[k];
    }
    assert.ok(Math.abs(sum-1)<1e-5);
  }
  skinnedVertices+=pos.length/3;
}
for(const side of ["L","R"])for(let finger=1;finger<=5;finger++)for(let joint=1;joint<=3;joint++) {
  assert.ok(used.has(skin.joints.indexOf(index("finger"+finger+"-"+joint+"."+side))));
}
console.log(JSON.stringify({bytes:bytes.length,palette:skin.joints.length,weighted:used.size,
  unweighted:skin.joints.filter((_,i)=>!used.has(i)).map(i=>nodes[i].name),
  skinnedVertices,rigidAndSkinnedTriangles:triangles,materials:g.materials.length,clips:g.animations?.length??0}));
