// Experimental extended deformation rig. Source V4 is never overwritten.
import {readFileSync,writeFileSync} from "node:fs";
const add=(a,b)=>a.map((v,i)=>v+b[i]), sub=(a,b)=>a.map((v,i)=>v-b[i]), mul=(a,s)=>a.map(v=>v*s);
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0), mix=(a,b,t)=>add(a,mul(sub(b,a),t));
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>mul(a,1/(Math.hypot(...a)||1));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function extend(source){
  const jl=source.readUInt32LE(12),d=JSON.parse(source.toString("utf8",20,20+jl));
  let bin=Buffer.from(source.subarray(28+jl));
  const skin=d.skins[0], original=skin.joints.length;
  if(d.skins.length!==1||original!==25)throw Error("unexpected donor rig");
  const lookup=new Map(skin.joints.map((n,i)=>[d.nodes[n].name,i]));
  function read(id,i){
    const a=d.accessors[id],v=d.bufferViews[a.bufferView],n={VEC3:3,VEC4:4,MAT4:16}[a.type];
    const sz={5121:1,5123:2,5126:4}[a.componentType];
    if(!n||!sz||a.sparse)throw Error("unsupported skin accessor");
    const start=(v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??n*sz);
    return Array.from({length:n},(_,k)=>{
      const p=start+k*sz,x=sz===4?bin.readFloatLE(p):sz===2?bin.readUInt16LE(p):bin.readUInt8(p);
      return a.normalized&&sz!==4?x/(sz===2?65535:255):x;
    });
  }
  function acc(values,type,componentType,target){
    const sz=componentType===5126?4:2,n={MAT4:16,VEC4:4}[type],data=Buffer.alloc(values.length*sz);
    values.forEach((v,i)=>sz===4?data.writeFloatLE(v,i*sz):data.writeUInt16LE(v,i*sz));
    const offset=(bin.length+3)&~3;
    bin=Buffer.concat([bin,Buffer.alloc(offset-bin.length),data]);
    const v=d.bufferViews.length;d.bufferViews.push({buffer:0,byteOffset:offset,byteLength:data.length,...(target?{target}:{})});
    const id=d.accessors.length;d.accessors.push({bufferView:v,componentType,count:values.length/n,type});return id;
  }
  const matrices=skin.joints.map((_,i)=>read(skin.inverseBindMatrices,i));
  const point=(m,p)=>[0,1,2].map(k=>m[k]*p[0]+m[k+4]*p[1]+m[k+8]*p[2]+m[k+12]);
  // Solve the affine inverse-bind origin, rather than assuming all bones have identity rotations.
  function origin(m){
    const a=[m[0],m[4],m[8]],b=[m[1],m[5],m[9]],c=[m[2],m[6],m[10]];
    const det=dot(a,cross(b,c));if(Math.abs(det)<1e-8)throw Error("singular joint");
    return mul(add(add(mul(cross(b,c),-m[12]),mul(cross(c,a),-m[13])),mul(cross(a,b),-m[14])),1/det);
  }
  const index=name=>{const i=lookup.get(name);if(i===undefined)throw Error("missing "+name);return i;};
  const center=name=>origin(matrices[index(name)]);
  const controls=[],groups=new Map();
  function joint(name,anchor,parent,p,radius){
    const anchorIndex=index(anchor),parentIndex=index(parent),m=matrices[parentIndex],local=point(m,p);
    const inverse=[...m];for(let k=0;k<3;k++)inverse[12+k]-=local[k];
    const node=d.nodes.length,id=skin.joints.length;
    d.nodes.push({name,translation:local,extras:{role:name,anchor}});
    (d.nodes[skin.joints[parentIndex]].children??=[]).push(node);
    skin.joints.push(node);matrices.push(inverse);lookup.set(name,id);
    const control={name,id,anchor:anchorIndex,p,radius,vertices:0};
    controls.push(control);if(!groups.has(anchorIndex))groups.set(anchorIndex,[]);groups.get(anchorIndex).push(control);
  }
  function strip(side,role,a,b,count,radius){
    const pa=center(a),pb=center(b);
    for(let i=0;i<count;i++){
      const t=(i+1)/(count+1);
      joint("A100_"+side+"_"+role+"_"+i,a,a,mix(pa,pb,t),radius);
    }
  }
  for(const [side,s] of [["Left",-1],["Right",1]]){
    const hand=side+"Hand";
    // Five independent three-link glove chains. Existing mitten topology is
    // retained in this experiment; separate digit topology remains a QA gate.
    for(let finger=0;finger<5;finger++){
      let parent=hand;
      for(let k=0;k<3;k++){
        const thumb=finger===0;
        const p=thumb?[s*(.225-.007*k),1.167-.005*k,-.548-.012*k]:
          [s*(.237+(finger-1)*.018),1.183-.005*k,-.545-.018*k];
        const name="A100_"+side+"_finger"+finger+"_"+k;
        joint(name,hand,parent,p,.024);parent=name;
      }
    }
    for(let i=0;i<4;i++)joint("A100_"+side+"_palm_"+i,hand,hand,[s*(.235+i*.018),1.178,-.524],.027);
    strip(side,"upper",side+"UpperArm",side+"ForeArm",5,.09);
    strip(side,"forearm",side+"ForeArm",hand,5,.075);
    strip(side,"thigh",side+"UpLeg",side+"Leg",5,.105);
    strip(side,"calf",side+"Leg",side+"Ankle",5,.085);
    strip(side,"shoulder",side+"Shoulder",side+"UpperArm",4,.07);
    strip(side,"hip", "Hips",side+"UpLeg",3,.09);
  }
  strip("Mid","lumbar","Hips","Spine",4,.12);
  strip("Mid","thorax","Spine","Chest",4,.14);
  strip("Mid","cervical","Neck","Head",3,.07);
  for(const [side,s] of [["Left",-1],["Right",1]]){
    for(const [role,p] of [["cheek",[s*.05,1.655,-.35]],["lip",[s*.022,1.623,-.365]],["jaw",[s*.044,1.605,-.32]]]){
      joint("A100_"+side+"_"+role+"_0","Head","Head",p,.031);
    }
  }
  skin.inverseBindMatrices=acc(matrices.flat(),"MAT4",5126);
  // Only cloth, skin and glove shells may deform. Hardware stays rigid.
  // Transfer from existing parent weights; use nearest bounded support, retain
  // max four influences and normalized sum for mobile/WebGL compatibility.
  const allowed=new Set([0]);
  d.meshes.forEach((m,i)=>{if(/Race bib overlay front|Visage de course|protective glove phy|Col montant de la combinaison/i.test(m.name??""))allowed.add(i);});
  const seen=new Set();
  for(const mi of allowed)for(const p of d.meshes[mi].primitives){
    const a=p.attributes;if(a.JOINTS_0===undefined||a.WEIGHTS_0===undefined||a.POSITION===undefined||seen.has(p))continue;
    seen.add(p);const js=[],ws=[],count=d.accessors[a.POSITION].count;
    for(let i=0;i<count;i++){
      const pos=read(a.POSITION,i),oldJ=read(a.JOINTS_0,i),oldW=read(a.WEIGHTS_0,i),weights=new Map();
      const push=(j,w)=>weights.set(j,(weights.get(j)??0)+w);
      for(let k=0;k<4;k++){
        const j=oldJ[k],w=oldW[k];if(w<=0)continue;
        const list=(groups.get(j)??[]).map(c=>({c,s:Math.exp(-dot(sub(pos,c.p),sub(pos,c.p))/(c.radius*c.radius))})).sort((a,b)=>b.s-a.s).slice(0,2);
        const strength=list.length?Math.min(.48,list[0].s*.48):0;
        const total=list.reduce((s,x)=>s+x.s,0);
        push(j,w*(1-strength));
        if(total>1e-8)for(const x of list)push(x.c.id,w*strength*x.s/total);
      }
      const sorted=[...weights].filter(x=>x[1]>1e-7).sort((a,b)=>b[1]-a[1]).slice(0,4);
      const sum=sorted.reduce((s,x)=>s+x[1],0);
      if(!Number.isFinite(sum)||sum<=0)throw Error("invalid skin weights");
      while(sorted.length<4)sorted.push([0,0]);
      for(const [j,w] of sorted){js.push(j);ws.push(w/sum);if(j>=original&&w>0)controls[j-original].vertices++;}
    }
    a.JOINTS_0=acc(js,"VEC4",5123,34962);a.WEIGHTS_0=acc(ws,"VEC4",5126,34962);
  }
  if(skin.joints.length<100)throw Error("rig joint count below target");
  const report={joints:skin.joints.length,original,weighted:controls.filter(c=>c.vertices>0).length,
    controls:controls.map(({name,vertices,radius})=>({name,vertices,radius})),unweighted:controls.filter(c=>!c.vertices).map(c=>c.name)};
  d.asset.extras={...d.asset.extras,experimentalAnatomicalRig:report};
  d.buffers[0].byteLength=bin.length;
  const raw=Buffer.from(JSON.stringify(d)),json=Buffer.concat([raw,Buffer.alloc((4-raw.length%4)%4,32)]);
  const header=Buffer.alloc(20),chunk=Buffer.alloc(8);
  header.writeUInt32LE(0x46546c67,0);header.writeUInt32LE(2,4);header.writeUInt32LE(28+json.length+bin.length,8);
  header.writeUInt32LE(json.length,12);header.writeUInt32LE(0x4e4f534a,16);chunk.writeUInt32LE(bin.length,0);chunk.writeUInt32LE(0x004e4942,4);
  return {glb:Buffer.concat([header,json,chunk,bin]),report};
}
for(const lod of ["mobile","full"]){
  const base="public/assets/racer/athlete-v4-";
  const {glb,report}=extend(readFileSync(base+lod+".glb"));
  writeFileSync(base+"a100-"+lod+".glb",glb);
  writeFileSync(base+"a100-"+lod+".rig.json",JSON.stringify(report,null,2));
  console.log("A100",lod,report.joints,"joints;",report.weighted,"new weighted; unweighted:",report.unweighted);
}
