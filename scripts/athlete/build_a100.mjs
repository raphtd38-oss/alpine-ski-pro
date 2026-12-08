// Experimental extended deformation rig. Source V4 is never overwritten.
import {readFileSync,writeFileSync} from "node:fs";
import {gloveDigitWeights,gloveRelief} from "./a250-glove.mjs";
const add=(a,b)=>a.map((v,i)=>v+b[i]), sub=(a,b)=>a.map((v,i)=>v-b[i]), mul=(a,s)=>a.map(v=>v*s);
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0), mix=(a,b,t)=>add(a,mul(sub(b,a),t));
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>mul(a,1/(Math.hypot(...a)||1));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function extend(source,advanced=false){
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
  function acc(values,type,componentType,target,bounds=false){
    const sz=componentType===5126?4:2,n={MAT4:16,VEC4:4,VEC3:3}[type],data=Buffer.alloc(values.length*sz);
    values.forEach((v,i)=>sz===4?data.writeFloatLE(v,i*sz):data.writeUInt16LE(v,i*sz));
    const offset=(bin.length+3)&~3;
    bin=Buffer.concat([bin,Buffer.alloc(offset-bin.length),data]);
    const v=d.bufferViews.length;d.bufferViews.push({buffer:0,byteOffset:offset,byteLength:data.length,...(target?{target}:{})});
    const id=d.accessors.length;const accessor={bufferView:v,componentType,count:values.length/n,type};
    if(bounds){accessor.min=Array(n).fill(Infinity);accessor.max=Array(n).fill(-Infinity);
      values.forEach((v,i)=>{const k=i%n;accessor.min[k]=Math.min(accessor.min[k],v);accessor.max[k]=Math.max(accessor.max[k],v);});}
    d.accessors.push(accessor);return id;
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
    const control={name,id,anchor:anchorIndex,p,radius,vertices:0,mass:0};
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
  // A250 adds targeted soft-tissue correctives, NOT fictitious anatomical hinges.
  // Hardware/rigid boots are excluded. The suit ankle controls only deform cloth.
  if(advanced){
    const cloud=new Map();
    const samples=(meshType,anchor)=>{
      const key=meshType+":"+anchor;if(cloud.has(key))return cloud.get(key);
      const id=index(anchor),out=[];
      for(const [mi,mesh] of d.meshes.entries()){
        if(meshType==="body"?mi!==0:meshType==="face"?mesh.name!=="Visage de course":!(/protective glove phy/i.test(mesh.name??"")))continue;
        for(const p of mesh.primitives){
          const a=p.attributes;if(a.JOINTS_0===undefined||a.WEIGHTS_0===undefined)continue;
          for(let i=0;i<d.accessors[a.POSITION].count;i++){
            const js=read(a.JOINTS_0,i),ws=read(a.WEIGHTS_0,i);
            const w=ws.reduce((sum,v,k)=>sum+(js[k]===id?v:0),0);
            if(w>.12)out.push({p:read(a.POSITION,i),w});
          }
        }
      }
      cloud.set(key,out);return out;
    };
    const used=new Map();
    const put=(side,role,i,anchor,target,radius,kind="body")=>{
      const key=kind+":"+anchor,previous=used.get(key)??[];
      let best=null,score=Infinity;
      const sign=side==="Left"?-1:1;
      for(const v of samples(kind,anchor)){
        if(v.p[0]*sign<-.008)continue;
        if(previous.some(p=>Math.hypot(...sub(p,v.p))<radius*.18))continue;
        const delta=sub(v.p,target),dist=dot(delta,delta)/(.35+v.w);
        if(dist<score){score=dist;best=v.p;}
      }
      const p=best??target;
      if(best){previous.push(best);used.set(key,previous);}
      const name="A250_"+side+"_"+role+"_"+i;
      joint(name,anchor,anchor,p,radius);
      controls.at(-1).sampled=!!best;
    };
    const segment=(side,role,a,b,count,offset,radius)=>{
      const pa=center(a),pb=center(b);
      for(let i=0;i<count;i++)put(side,role,i,a,add(mix(pa,pb,(i+1)/(count+1)),offset),radius);
    };
    for(const [side,s] of [["Left",-1],["Right",1]]){
      const U=side+"UpLeg",K=side+"Leg",A=side+"Ankle",S=side+"Shoulder",B=side+"UpperArm",E=side+"ForeArm",H=side+"Hand";
      segment(side,"quadriceps",U,K,4,[s*.025,0,-.075],.055);
      segment(side,"hamstrings",U,K,4,[-s*.02,0,.065],.052);
      segment(side,"gastrocnemius",K,A,3,[s*.018,0,.055],.047);
      segment(side,"tibialis",K,A,3,[-s*.018,0,-.05],.044);
      for(let i=0;i<4;i++)put(side,"patella",i,i<2?U:K,add(center(K),[s*(i%2===0?.033:-.033),i<2?.04:-.032,-.055]),.044);
      for(let i=0;i<4;i++)put(side,"anklecloth",i,K,add(mix(center(K),center(A),.79+i*.045),[s*(i%2?.028:-.028),0,-.035]),.041);
      segment(side,"deltoid",B,E,3,[s*.06,.025,0],.052);
      segment(side,"scapula",S,B,3,[-s*.035,.015,.045],.051);
      segment(side,"biceps",B,E,3,[0,0,-.055],.043);
      segment(side,"triceps",B,E,3,[0,0,.055],.043);
      segment(side,"flexors",E,H,3,[-s*.025,-.025,-.02],.035);
      segment(side,"extensors",E,H,3,[s*.025,.025,.02],.035);
      for(let i=0;i<2;i++){
        put(side,"thenar",i,H,[s*(.225+i*.01),1.166,-.503-i*.023],.022,"glove");
        put(side,"hypothenar",i,H,[s*(.296-i*.009),1.16,-.503-i*.023],.022,"glove");
      }
      for(let i=0;i<4;i++)put(side,"gluteal",i,i<2?"Hips":U,add(center(U),[s*(.035+(i%2)*.025),i<2?.045:-.025,.07]),.061);
      const features=[
        ["nasolabial",0,[s*.027,1.644,-.362]],["nasolabial",1,[s*.037,1.633,-.355]],
        ["masseter",0,[s*.061,1.631,-.315]],["masseter",1,[s*.056,1.61,-.32]],
        ["mouthcorner",0,[s*.035,1.623,-.365]],["mouthcorner",1,[s*.04,1.619,-.357]],
        ["chin",0,[s*.018,1.596,-.345]],["chin",1,[s*.027,1.603,-.343]],
        ["cheeklift",0,[s*.052,1.655,-.348]],["cheeklift",1,[s*.061,1.647,-.337]]
      ];
      for(const [role,i,p] of features)put(side,role,i,"Head",p,.014,"face");
    }
    if(skin.joints.length!==250)throw Error("A250 count "+skin.joints.length);
  }
  // Refit legacy surface correctives to the actual donor mesh. Keep finger
  // chains untouched: their hierarchical bind transforms must stay coherent.
  if(advanced){
    const clouds=new Map();
    for(const [mi,mesh] of d.meshes.entries()){
      if(mi!==0&&!/Race bib overlay front|Col montant de la combinaison/i.test(mesh.name??""))continue;
      for(const prim of mesh.primitives){
        const a=prim.attributes;if(a.JOINTS_0===undefined||a.WEIGHTS_0===undefined)continue;
        for(let i=0;i<d.accessors[a.POSITION].count;i++){
          const p=read(a.POSITION,i),js=read(a.JOINTS_0,i),ws=read(a.WEIGHTS_0,i);
          const occupied=ws.filter(w=>w>0).length;
          for(let k=0;k<4;k++){
            if(ws[k]<.08)continue;
            if(occupied===4&&(ws[k]>.22||ws[k]===Math.max(...ws)))continue;
            if(!clouds.has(js[k]))clouds.set(js[k],[]);
            clouds.get(js[k]).push({p,w:ws[k]});
          }
        }
      }
    }
    const selected=new Map();
    for(const c of controls){
      const [,side,role]=c.name.split("_");
      if(!/^(upper|forearm|thigh|calf|shoulder|hip|lumbar|thorax|cervical|quadriceps|hamstrings|gastrocnemius|tibialis|patella|anklecloth|deltoid|scapula|biceps|triceps|flexors|extensors|gluteal)$/.test(role))continue;
      const prev=selected.get(c.anchor)??[];
      let best=null,score=Infinity;
      for(const v of clouds.get(c.anchor)??[]){
        if(side==="Left"&&v.p[0]>.008||side==="Right"&&v.p[0]<-.008)continue;
        if(prev.some(p=>Math.hypot(...sub(p,v.p))<Math.min(.018,c.radius*.35)))continue;
        const delta=sub(v.p,c.p),cost=dot(delta,delta)/(.2+v.w);
        if(cost<score){score=cost;best=v.p;}
      }
      if(!best)continue;
      prev.push(best);selected.set(c.anchor,prev);
      const m=matrices[c.anchor],local=point(m,best),inverse=[...m];
      for(let k=0;k<3;k++)inverse[12+k]-=local[k];
      d.nodes[skin.joints[c.id]].translation=local;
      matrices[c.id]=inverse;c.p=best;c.sampled=true;
    }
  }
  skin.inverseBindMatrices=acc(matrices.flat(),"MAT4",5126);
  // Only cloth, skin and glove shells may deform. Hardware stays rigid.
  // Transfer from existing parent weights; use nearest bounded support, retain
  // max four influences and normalized sum for mobile/WebGL compatibility.
  const allowed=new Set([0]);
  d.meshes.forEach((m,i)=>{if(/Race bib overlay front|Visage de course|protective glove phy|Col montant de la combinaison/i.test(m.name??""))allowed.add(i);});
  const seen=new Set(),gloveReports=[];
  for(const mi of allowed)for(const p of d.meshes[mi].primitives){
    const a=p.attributes;if(a.JOINTS_0===undefined||a.WEIGHTS_0===undefined||a.POSITION===undefined||seen.has(p))continue;
    seen.add(p);const js=[],ws=[],count=d.accessors[a.POSITION].count;
    const gloveSide=advanced&&/^(Left|Right) protective glove phy/i.test(d.meshes[mi].name??"")?(d.meshes[mi].name.startsWith("Left")?-1:1):0;
    for(let i=0;i<count;i++){
      const pos=read(a.POSITION,i),oldJ=read(a.JOINTS_0,i),oldW=read(a.WEIGHTS_0,i),weights=new Map();
      const push=(j,w)=>weights.set(j,(weights.get(j)??0)+w);
      if(advanced){
        // Keep the donor influence mass of EVERY original anchor exactly.
        // Never drop a primary bone just to make space for a corrective.
        const initial=new Map();
        for(let k=0;k<4;k++)if(oldW[k]>0)initial.set(oldJ[k],(initial.get(oldJ[k])??0)+oldW[k]);
        const meshName=d.meshes[mi].name??"";
        const face=meshName==="Visage de course",glove=/protective glove phy/i.test(meshName);
        const permitted=c=>{
          const role=c.name.split("_")[2],side=c.name.split("_")[1];
          if(side==="Left"&&pos[0]>.008||side==="Right"&&pos[0]<-.008)return false;
          const facial=/^(cheek|lip|jaw|nasolabial|masseter|mouthcorner|chin|cheeklift)$/.test(role);
          const digit=/^(finger[0-4]|palm|thenar|hypothenar)$/.test(role);
          if(facial)return face;
          if(digit)return glove||mi===0;
          return !face&&!glove;
        };
        let spare=4-initial.size;
        if(gloveSide){
          const side=gloveSide<0?"Left":"Right",hand=index(side+"Hand");
          for(const [j,w] of initial)push(j,w);
          const handMass=initial.get(hand)??0;
          const candidates=gloveDigitWeights(pos,gloveSide).flatMap(q=>{
            // The palm pads occupy the proximal and distal halves of
            // the actual palm, not the already digit-dominated tip.
            const role=q.role.startsWith("palm")&&pos[1]<1.175?
              (Math.abs(pos[0])<.24?"thenar":Math.abs(pos[0])>.283?"hypothenar":null):null;
            if(role){
              const t=clamp((-pos[2]-.505)/.022,0,1),blend=t*t*(3-2*t);
              return [{role:role+"_0",w:q.w*(1-blend),prefix:"A250_"},
                      {role:role+"_1",w:q.w*blend,prefix:"A250_"}];
            }
            return [{...q,prefix:"A100_"}];
          }).filter(q=>q.w>1e-6).sort((a,b)=>b.w-a.w).slice(0,Math.max(0,spare));
          if(handMass>0)for(const q of candidates){
            const id=index(q.prefix+side+"_"+q.role),v=handMass*q.w;
            weights.set(hand,weights.get(hand)-v);push(id,v);
          }
          spare=0;
        }else{
        const proposals=[];
        for(const [j,w] of initial){
          push(j,w);
          for(const c of groups.get(j)??[]){
            if(!permitted(c))continue;
            const delta=sub(pos,c.p),d2=dot(delta,delta)/(c.radius*c.radius);
            if(d2>2.25)continue;
            const influence=.42*Math.exp(-d2);
            if(w*influence>.008)proposals.push({j,w,c,influence,score:w*influence});
          }
        }
        proposals.sort((a,b)=>b.score-a.score);
        const split=new Set();
        for(const q of proposals){
          if(spare<=0)break;
          if(split.has(q.j))continue;
          const transfer=q.w*q.influence;
          weights.set(q.j,q.w-transfer);push(q.c.id,transfer);
          split.add(q.j);spare--;
        }
        // Fully occupied vertices keep their original four influences unless a
        // small secondary anchor can be substituted by its own direct child.
        // This is exact at bind pose and leaves the dominant anchor unchanged.
        if(initial.size===4){
          const dominant=[...initial].sort((a,b)=>b[1]-a[1])[0][0];
          const q=proposals.find(q=>q.j!==dominant&&q.w<=.22&&q.influence>.24&&
            d.nodes[skin.joints[q.j]].children?.includes(skin.joints[q.c.id]));
          if(q){weights.delete(q.j);push(q.c.id,q.w);}
        }
        }
      }else{
      for(let k=0;k<4;k++){
        const j=oldJ[k],w=oldW[k];if(w<=0)continue;
        const list=[];
        for(const c of groups.get(j)??[]){
          const delta=sub(pos,c.p),d2=dot(delta,delta)/(c.radius*c.radius);
          if(d2>9)continue;
          const item={c,s:Math.exp(-d2)};
          if(!list[0]||item.s>list[0].s){list[1]=list[0];list[0]=item;}
          else if(!list[1]||item.s>list[1].s)list[1]=item;
        }
        if(!list[1])list.length=list[0]?1:0;
        const strength=list.length?Math.min(.48,list[0].s*.48):0;
        const total=list.reduce((s,x)=>s+x.s,0);
        push(j,w*(1-strength));
        if(total>1e-8)for(const x of list)push(x.c.id,w*strength*x.s/total);
      }
      }
      const sorted=[...weights].filter(x=>x[1]>1e-7).sort((a,b)=>b[1]-a[1]).slice(0,4);
      const sum=sorted.reduce((s,x)=>s+x[1],0);
      if(!Number.isFinite(sum)||sum<=0)throw Error("invalid skin weights");
      while(sorted.length<4)sorted.push([0,0]);
      for(const [j,w] of sorted){js.push(j);ws.push(w/sum);if(j>=original&&w>0){controls[j-original].vertices++;controls[j-original].mass+=w/sum;}}
    }
    a.JOINTS_0=acc(js,"VEC4",5123,34962);a.WEIGHTS_0=acc(ws,"VEC4",5126,34962);
    if(gloveSide){
      const ps=[],ns=Array(count*3).fill(0);let changed=0,maxDelta=0;
      for(let i=0;i<count;i++){
        const old=read(a.POSITION,i),next=gloveRelief(old,gloveSide),delta=Math.hypot(...sub(next,old));
        ps.push(...next);if(delta>.0002)changed++;maxDelta=Math.max(maxDelta,delta);
      }
      const ia=d.accessors[p.indices],iv=d.bufferViews[ia.bufferView];
      const size=ia.componentType===5123?2:ia.componentType===5125?4:1;
      const off=(iv.byteOffset??0)+(ia.byteOffset??0);
      const ix=i=>size===2?bin.readUInt16LE(off+i*size):size===4?bin.readUInt32LE(off+i*size):bin.readUInt8(off+i);
      const at=i=>ps.slice(i*3,i*3+3);
      for(let i=0;i<ia.count;i+=3){
        const ids=[ix(i),ix(i+1),ix(i+2)],n=cross(sub(at(ids[1]),at(ids[0])),sub(at(ids[2]),at(ids[0])));
        for(const id of ids)for(let k=0;k<3;k++)ns[id*3+k]+=n[k];
      }
      for(let i=0;i<count;i++){const n=norm(ns.slice(i*3,i*3+3));if(Math.hypot(...n)<.5)throw Error("degenerate glove normal");ns.splice(i*3,3,...n);}
      a.POSITION=acc(ps,"VEC3",5126,34962,true);a.NORMAL=acc(ns,"VEC3",5126,34962);
      gloveReports.push({side:gloveSide<0?"Left":"Right",vertices:count,changed,maxDelta});
    }
  }
  if(skin.joints.length<100)throw Error("rig joint count below target");
  const report={joints:skin.joints.length,original,gloveReports,weighting:advanced?"anchor-mass-preserving":"legacy-a100",meaningful:controls.filter(c=>c.vertices>=4&&c.mass>=.10).length,weighted:controls.filter(c=>c.vertices>0).length,
    controls:controls.map(({name,vertices,radius,mass,sampled,anchor})=>({name,vertices,radius,mass,sampled,anchor})),unweighted:controls.filter(c=>!c.vertices).map(c=>c.name)};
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
  const source=readFileSync(base+lod+".glb");
  for(const advanced of [false,true]){
    const tag=advanced?"a250-":"a100-";
    const {glb,report}=extend(source,advanced);
    writeFileSync(base+tag+lod+".glb",glb);
    writeFileSync(base+tag+lod+".rig.json",JSON.stringify(report,null,2));
    console.log(tag,lod,report.joints,"joints;",report.weighted,"new weighted; unweighted:",report.unweighted);
  }
}
