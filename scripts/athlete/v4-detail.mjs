// Original procedural details, no external assets. Bind coordinates in metres.
function smooth(a,b,x){const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);}

function gauss(x,c,w){return Math.exp(-(((x-c)/w)**2));}

function dot(a,b){return a.reduce((s,v,i)=>s+v*b[i],0);}

function norm(a){const n=Math.hypot(...a)||1;return a.map(v=>v/n);}

function sub(a,b){return a.map((v,i)=>v-b[i]);}

function cross(a,b){return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];}

function gloveBodyFit(p){
  const [x,y,z]=p,s=Math.sign(x)||1,a=Math.abs(x);
  const w=smooth(.155,.205,a)*(1-smooth(.34,.38,a))*gauss(y,1.18,.078)*
    smooth(-.65,-.60,z)*(1-smooth(-.485,-.445,z));
  return [s*(a-.18*w*(a-.263)),y-.13*w*(y-1.176),z];
}

function faceShape(p){
  const [x,y,z]=p,ax=Math.abs(x),front=smooth(.28,.35,-z);
  const jaw=gauss(y,1.607,.034)*gauss(ax,.048,.035);
  const nose=gauss(x,0,.020)*gauss(y,1.674,.023)*front;
  const chin=gauss(x,0,.035)*gauss(y,1.595,.026)*front;
  const cheek=gauss(ax,.049,.021)*gauss(y,1.655,.028)*front;
  return [x*(1+.018*jaw),y-.0012*chin,z-.0018*nose+.0013*chin-.0010*cheek];
}

function faceColor(p){
  const [x,y,z]=p,ax=Math.abs(x),front=smooth(.28,.35,-z);
  const cheeks=gauss(ax,.051,.030)*gauss(y,1.651,.034)*front;
  const nose=gauss(x,0,.024)*gauss(y,1.671,.027)*front;
  const lip=gauss(y,1.623,.010)*Math.exp(-((x/.036)**4))*front;
  const crease=gauss(y,1.623,.0025)*gauss(x,0,.032)*front;
  const lower=gauss(y,1.599,.033)*gauss(x,0,.06)*front;
  const noise=.003*Math.sin(379*x+71*y)*Math.sin(313*y-211*z);
  const base=[.54,.346,.255];
  return base.map((v,k)=>Math.max(0,Math.min(1,v+
    cheeks*[.026,-.010,-.014][k]+nose*[.016,-.006,-.010][k]+
    lip*[-.085,-.105,-.077][k]+crease*[-.060,-.047,-.036][k]+
    lower*[-.019,-.016,-.010][k]+noise)));
}

function gloveGeometry(side,points,mobile){
  const center=[side*.263,1.176,-.533],radii=[.055,.049,.078];
  const samples=points.map(p=>{const v=sub(p,center).map((x,i)=>x/radii[i]);
    return {d:norm(v),r:Math.hypot(...v)};}).filter(p=>p.r>.45);
  function details(d){
    const dorsal=smooth(.02,.68,d[1]),front=smooth(-.05,.60,-d[2]);
    const across=[-.62,-.21,.21,.62].map(c=>gauss(d[0],c,.15));
    const knuckles=Math.max(...across)*dorsal*front;
    const thumb=gauss(d[0],-side*.80,.30)*gauss(d[1],.04,.47)*gauss(d[2],-.42,.40);
    const seam=gauss(d[1],-.08,.075)*(1-smooth(.50,.90,d[2]));
    const cuff=smooth(.35,.85,d[2]);
    return {knuckles,thumb,seam,cuff,dorsal,front};
  }
  function radius(d){
    const t=details(d);
    let r=.98+.065*t.knuckles+.11*t.thumb-.09*t.cuff;
    for(const s of samples)r=Math.max(r,s.r+.065-4*(1-dot(s.d,d)));
    // Local rear clearance for wrist articulation, not extra palm bulk.
    // Measured mobile LBS sweep: 3 mm radial allowance avoids penetration
    // in the tested +/-15 and +/-30 degree relative wrist rotations.
    return r+.003/.055*smooth(-.10,.55,d[2]);
  }
  const pos=[],colors=[],idx=[],normal=[],rings=mobile?22:34,slices=mobile?40:56;
  function vertex(d){
    const r=radius(d),t=details(d);
    pos.push(...d.map((v,k)=>center[k]+r*radii[k]*v));
    const armor=t.dorsal*t.front, palm=1-t.dorsal;
    const red=t.knuckles*.33+t.thumb*.13;
    colors.push(.034+.028*armor+.11*red-.013*t.seam,
      .043+.032*armor-.010*t.seam+.008*palm,
      .057+.037*armor-.015*t.seam+.008*palm,1);
    normal.push(0,0,0);
  }
  vertex([0,1,0]);
  for(let i=1;i<rings;i++){const a=Math.PI*i/rings;
    for(let j=0;j<slices;j++){const b=2*Math.PI*j/slices;
      vertex([Math.sin(a)*Math.cos(b),Math.cos(a),Math.sin(a)*Math.sin(b)]);}}
  const bottom=pos.length/3;vertex([0,-1,0]);
  const ring=(i,j)=>1+(i-1)*slices+(j+slices)%slices;
  function tri(a,b,c){
    const p=i=>pos.slice(i*3,i*3+3),pa=p(a),pb=p(b),pc=p(c);
    let n=cross(sub(pb,pa),sub(pc,pa));
    if(dot(n,sub(pa,center))<0){[b,c]=[c,b];n=n.map(v=>-v);}
    idx.push(a,b,c);
    for(const i of [a,b,c])for(let k=0;k<3;k++)normal[3*i+k]+=n[k];
  }
  for(let j=0;j<slices;j++){
    tri(0,ring(1,j),ring(1,j+1));
    for(let i=1;i<rings-1;i++){tri(ring(i,j),ring(i+1,j),ring(i,j+1));
      tri(ring(i,j+1),ring(i+1,j),ring(i+1,j+1));}
    tri(bottom,ring(rings-1,j+1),ring(rings-1,j));
  }
  for(let i=0;i<normal.length;i+=3)normal.splice(i,3,...norm(normal.slice(i,i+3)));
  const maxFitError=Math.max(0,...samples.map(s=>(s.r-radius(s.d))*Math.max(...radii)));
  // Test the generated triangle shell itself, not just the continuous envelope.
  // Ray direction is the original point minus the glove centre; t=1 is skin.
  const triangles=[];
  for(let i=0;i<idx.length;i+=3){
    const [a,b,c]=idx.slice(i,i+3).map(k=>pos.slice(k*3,k*3+3));
    triangles.push({e1:sub(b,a),e2:sub(c,a),s:sub(center,a)});
  }
  let meshFitMinClearanceM=Infinity;
  for(const p of points){
    const d=sub(p,center);
    if(Math.hypot(...d)<1e-8)continue;
    let outer=-1;
    for(const {e1,e2,s} of triangles){
      const h=cross(d,e2),det=dot(e1,h);
      if(Math.abs(det)<1e-10)continue;
      const inv=1/det,u=dot(s,h)*inv;
      if(u< -1e-8||u>1+1e-8)continue;
      const q=cross(s,e1),v=dot(d,q)*inv;
      if(v< -1e-8||u+v>1+1e-8)continue;
      outer=Math.max(outer,dot(e2,q)*inv);
    }
    meshFitMinClearanceM=Math.min(meshFitMinClearanceM,(outer-1)*Math.hypot(...d));
  }
  return {pos,normal,colors,idx,maxFitError,meshFitMinClearanceM,sampleCount:samples.length};
}
function armSculpt(p){
  const [x,y,z]=p,side=Math.sign(x)||1,ax=Math.abs(x);
  if(ax<.17||ax>.48||y<1.10||y>1.60||z<-.59||z>-.025)return p;
  const q=[ax,y,z],knots=[[.224,1.457,-.138],[.285,1.352,-.250],[.343,1.232,-.368],[.261,1.193,-.532]];
  const candidates=[];
  for(let i=0;i<3;i++){
    const a=knots[i],ab=sub(knots[i+1],a);
    const t=Math.max(0,Math.min(1,dot(sub(q,a),ab)/dot(ab,ab)));
    const axis=a.map((v,k)=>v+t*ab[k]),rad=sub(q,axis),d=Math.hypot(...rad);
    const amount=i===0?.12+.11*t:i===1?.26+.035*Math.sin(Math.PI*t):.29*(1-smooth(.56,1,t))+.025;
    candidates.push({axis,rad,d,w:gauss(d,0,.045),amount});
  }
  const total=candidates.reduce((s,c)=>s+c.w,0);
  if(total<1e-10)return p;
  const gate=smooth(.175,.24,ax)*smooth(1.10,1.18,y)*(1-smooth(1.52,1.60,y))*
    smooth(-.59,-.53,z)*(1-smooth(-.08,-.025,z));
  const delta=[0,0,0];
  for(const c of candidates){
    const w=gate*c.w/total*gauss(c.d,0,.145)*c.amount;
    c.rad.forEach((v,k)=>delta[k]-=v*w);
  }
  return [x+side*delta[0],y+delta[1],z+delta[2]];
}

// Shape the actual donor hard-shell ear coverage. The goggle interface
// and crown are untouched; only the lower side/back flaps move inward.
function helmetShape(p){
  const [x,y,z]=p;
  const lower=1-smooth(1.65,1.705,y);
  const side=smooth(.065,.115,Math.abs(x));
  const behind=smooth(-.32,-.25,z);
  const w=lower*side*behind;
  return [x*(1-.085*w),y+.005*w,z-.003*w];
}
// Turn the old uniform cylindrical collar into a softer, anatomically
// sloped textile edge. Rear rises under the helmet, front stays low.
function collarShape(p){
  const [x,y,z]=p,top=smooth(1.54,1.582,y);
  const rear=smooth(-.265,-.165,z);
  return [x*(1-.055*top),y+top*(-.007+.018*rear),-.218+(z+.218)*(1-.035*top)];
}
export {gloveBodyFit,faceShape,faceColor,gloveGeometry,armSculpt,helmetShape,collarShape};
