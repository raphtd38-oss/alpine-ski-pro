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
// Head gear never enters the head: every helmet, strap and goggle vertex
// keeps a gap to the bind-pose skin triangles; the hard shell keeps its liner.
function world(i){const t=[0,0,0];for(let n=i;n!==undefined;n=parents.get(n)){
  const node=nodes[n];assert.ok(!node.rotation&&!node.scale&&!node.matrix,node.name);
  (node.translation??[0,0,0]).forEach((v,k)=>t[k]+=v);}return t;}
function closest(p,a,b,c){
  const sub=(u,v)=>[u[0]-v[0],u[1]-v[1],u[2]-v[2]],dot=(u,v)=>u[0]*v[0]+u[1]*v[1]+u[2]*v[2];
  const at=(u,s,v,t)=>[a[0]+u[0]*s+v[0]*t,a[1]+u[1]*s+v[1]*t,a[2]+u[2]*s+v[2]*t];
  const ab=sub(b,a),ac=sub(c,a),ap=sub(p,a),d1=dot(ab,ap),d2=dot(ac,ap);
  if(d1<=0&&d2<=0)return a;
  const bp=sub(p,b),d3=dot(ab,bp),d4=dot(ac,bp);if(d3>=0&&d4<=d3)return b;
  const vc=d1*d4-d3*d2;if(vc<=0&&d1>=0&&d3<=0)return at(ab,d1/(d1-d3),ac,0);
  const cp=sub(p,c),d5=dot(ab,cp),d6=dot(ac,cp);if(d6>=0&&d5<=d6)return c;
  const vb=d5*d2-d1*d6;if(vb<=0&&d2>=0&&d6<=0)return at(ab,0,ac,d2/(d2-d6));
  const va=d3*d6-d5*d4;if(va<=0&&d4-d3>=0&&d5-d6>=0){const w=(d4-d3)/((d4-d3)+(d5-d6));
    return [b[0]+(c[0]-b[0])*w,b[1]+(c[1]-b[1])*w,b[2]+(c[2]-b[2])*w];}
  const den=1/(va+vb+vc);return at(ab,vb*den,ac,vc*den);
}
function meshTriangles(mesh,keep){
  const node=nodes[index(mesh)],base=world(index(mesh)),out=[];
  for(const p of g.meshes[node.mesh].primitives){
    const pos=accessor(p.attributes.POSITION),ids=accessor(p.indices);
    const v=i=>[pos[3*i]+base[0],pos[3*i+1]+base[1],pos[3*i+2]+base[2]];
    for(let i=0;i<ids.length;i+=3){const t=[v(ids[i]),v(ids[i+1]),v(ids[i+2])];if(t.some(keep))out.push(t);}
  }
  return out;
}
const headTris=meshTriangles("skin",q=>q[1]>1.50);
assert.ok(headTris.length>500);
const gaps={};
// Slalom shin guards stand off the suit over the shins in the bind pose.
for(const side of ["L","R"]){
  const n=index("Slalom shin guard "+side),base=world(n),tris=meshTriangles("suit",q=>q[1]>.05&&q[1]<.65);
  let all=Infinity;
  for(const p of g.meshes[nodes[n].mesh].primitives){
    const pos=accessor(p.attributes.POSITION);
    for(let i=0;i<pos.length;i+=3){
      const q=[pos[i]+base[0],pos[i+1]+base[1],pos[i+2]+base[2]];
      for(const [a,b,c] of tris){if(Math.abs(a[1]-q[1])>.05)continue;const r=closest(q,a,b,c);all=Math.min(all,Math.hypot(q[0]-r[0],q[1]-r[1],q[2]-r[2]));}
    }
  }
  gaps["Slalom shin guard "+side]={minimumGapMm:+(all*1000).toFixed(1)};
  assert.ok(all>.002,"shin guard "+side+" enters the suit");
}
for(const name of ["Race helmet","Goggles frame lens and band"]){
  const n=index(name),base=world(n);let all=Infinity,shell=Infinity;
  for(const p of g.meshes[nodes[n].mesh].primitives){
    const pos=accessor(p.attributes.POSITION),hard=g.materials[p.material].name==="Lacquered composite";
    for(let i=0;i<pos.length;i+=3){
      const q=[pos[i]+base[0],pos[i+1]+base[1],pos[i+2]+base[2]];let best=Infinity;
      for(const [a,b,c] of headTris){
        if(Math.abs(a[1]-q[1])>.05&&Math.abs(b[1]-q[1])>.05)continue;
        const r=closest(q,a,b,c);best=Math.min(best,Math.hypot(q[0]-r[0],q[1]-r[1],q[2]-r[2]));
      }
      all=Math.min(all,best);if(hard)shell=Math.min(shell,best);
    }
  }
  gaps[name]={minimumGapMm:+(all*1000).toFixed(1),shellGapMm:Number.isFinite(shell)?+(shell*1000).toFixed(1):null};
  assert.ok(all>.0008,name+" enters the head");
  if(Number.isFinite(shell))assert.ok(shell>.008,name+" shell liner thinner than 8 mm");
}
console.info(JSON.stringify({headGear:gaps}));
console.log(JSON.stringify({bytes:bytes.length,palette:skin.joints.length,weighted:used.size,
  unweighted:skin.joints.filter((_,i)=>!used.has(i)).map(i=>nodes[i].name),
  skinnedVertices,rigidAndSkinnedTriangles:triangles,materials:g.materials.length,clips:g.animations?.length??0}));
