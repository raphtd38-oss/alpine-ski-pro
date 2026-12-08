/** Original batched conifer geometry. Open whorls of volumetric branch clusters
 * replace stacked solid cones. No billboards, downloaded textures or per-tree entities. */
export interface TreeMesh { p: number[]; i: number[]; colors: number[] }
export function appendAlpineTree(mesh: TreeMesh, x:number,y:number,z:number,
  height:number, random:()=>number, detail:number, larch=false, includeTrunk=true): void {
  const {p,i,colors}=mesh;
  const vertex=(a:number,b:number,c:number,tint:number[])=>{
    const n=p.length/3;p.push(a,b,c);colors.push(...tint,1);return n;
  };
  const cluster=(cx:number,by:number,cz:number,dx:number,dz:number,length:number,
    width:number,thick:number,tint:number[],snowy:boolean)=>{
    const mx=cx+dx*length*.55,mz=cz+dz*length*.55,my=by-length*.16;
    const start=vertex(cx,by,cz,tint);
    vertex(mx-dz*width,my,mz+dx*width,tint);
    vertex(cx+dx*length,by-length*.22+thick,cz+dz*length,tint);
    vertex(mx+dz*width,my,mz-dx*width,tint);
    vertex(mx,my+thick,mz,snowy?[.83,.89,.92]:tint.map(v=>v*1.25));
    vertex(mx,my-thick,mz,tint.map(v=>v*.65));
    for(let j=0;j<4;j++){
      const k=(j+1)%4;i.push(start+j,start+k,start+4,start+k,start+j,start+5);
    }
  };
  const lean=(random()-.5)*height*.05;
  const yaw=random()*Math.PI*2;
  const bark=[.24,.17,.11];
  if(includeTrunk){
  const n=p.length/3, r=height*.013;
  for(const t of [0,1]) for(let j=0;j<4;j++){
    const a=j*Math.PI/2+yaw;
    vertex(x+Math.cos(a)*r*(1-t*.8)+lean*t,y+height*t,z+Math.sin(a)*r*(1-t*.8),bark);
  }
  for(let j=0;j<4;j++){const k=(j+1)%4;i.push(n+j,n+k,n+4+j,n+k,n+4+k,n+4+j);}
  }
  const tiers=detail+3;
  for(let tier=0;tier<tiers;tier++){
    const t=(tier+1)/(tiers+1), by=y+height*t;
    const branches=detail+2, phase=yaw+tier*2.39996;
    for(let b=0;b<branches;b++){
      if(random()<.12) continue;
      const a=phase+b*Math.PI*2/branches+(random()-.5)*.3;
      const length=height*.24*Math.pow(1-t,.7)*(.65+random()*.6);
      const dx=Math.cos(a),dz=Math.sin(a),cx=x+lean*t;
      const width=length*(larch?.035:detail>=5?.10:.23), thick=height*(larch?.004:.018);
      const tint=larch?[.28,.22,.13]:[.055+random()*.02,.13+random()*.05,.10+random()*.03];
      const snowy=!larch&&random()<.32;
      cluster(cx,by,z,dx,dz,length,width,thick,tint,snowy);
      // Only foreground trees get secondary needle sprays. The thinner main
      // whorl and alternating offshoots break the old diamond-shaped silhouette.
      if(detail>=5 && b%2===0) for(let twig=1;twig<=2;twig++) for(const side of [-1,1]){
        const t=twig*.29, a2=a+side*(.65+random()*.25);
        const twigLength=length*(.44-t*.25)*(.85+random()*.3);
        cluster(cx+dx*length*t,by-length*.16*t,z+dz*length*t,
          Math.cos(a2),Math.sin(a2),twigLength,
          twigLength*(larch?.035:.23),thick*.65,tint,snowy&&twig===1);
      }
    }
  }
}

/** Solid, irregular needle masses with separate shaded undersides. The
 * silhouette stays readable at long distance and in low quality, unlike
 * thin isolated branch diamonds. One indexed mesh, no per-tree draw call. */
export function appendSnowSpruce(mesh:TreeMesh,x:number,y:number,z:number,
  height:number,random:()=>number,detail:number,larch=false,pine=false):void {
  if(larch){appendAlpineTree(mesh,x,y,z,height,random,Math.max(2,detail),true);return;}
  const {p,i,colors}=mesh;
  const add=(a:number,b:number,c:number,rgb:readonly number[])=>{
    const n=p.length/3;p.push(a,b,c);colors.push(rgb[0],rgb[1],rgb[2],1);return n;
  };
  const rotation=random()*Math.PI*2;
  const leanX=(random()-.5)*height*.065,leanZ=(random()-.5)*height*.065;
  const bark=[.19,.13,.09];
  const base=p.length/3;
  for(const t of [0,1])for(let k=0;k<6;k++){
    const a=rotation+k*Math.PI/3,r=height*.015*(1-t*.76);
    add(x+Math.cos(a)*r+leanX*t,y+height*t,z+Math.sin(a)*r+leanZ*t,bark);
  }
  for(let k=0;k<6;k++){const j=(k+1)%6;i.push(base+k,base+6+k,base+j,base+j,base+6+k,base+6+j);}
  const tiers=(pine?4:5)+detail,segments=8+detail*2;
  const crownShift=random()*.10-.05;
  const green=[.055+random()*.045,.15+random()*.07,.095+random()*.06];
  const frost=.20+random()*.25;
  for(let j=0;j<tiers;j++){
    const t=(pine?.30:.14)+j*(pine?.60:.76)/(tiers-1),by=y+height*(t+crownShift*(1-t));
    const cx=x+leanX*t,cz=z+leanZ*t;
    const width=height*(pine?.26:.18+random()*.035)*Math.pow(1-t,pine?.48:.78);
    const top=add(cx,by+height*(.13+.055*(1-t)),cz,green.map(v=>v*1.12));
    const bottom=add(cx,by-height*.035,cz,green.map(v=>v*.60));
    const rim=p.length/3,phase=rotation+j*2.399963;
    const underside:{x:number;y:number;z:number}[]=[];
    for(let k=0;k<segments;k++){
      const a=phase+k*Math.PI*2/segments;
      const r=width*(k%2===0?1:.56)*(.72+random()*.46);
      const tint=green.map(v=>v*(.83+random()*.30));
      // Patches of snow on the tops, dark foliage visible underneath.
      const snowy=random()<frost*(pine?.65:1);
      const px=cx+Math.cos(a)*r,pz=cz+Math.sin(a)*r,py=by-height*(.025+random()*.025);
      add(px,py,pz,snowy?[.70+random()*.14,.78+random()*.12,.81+random()*.12]:tint);
      underside.push({x:px,y:py,z:pz});
    }
    const lower=p.length/3;
    // Keep snow on the illuminated side; avoid white triangles underneath branches.
    for(const v of underside)add(v.x,v.y,v.z,green.map(c=>c*.72));
    for(let k=0;k<segments;k++){
      const a=rim+k,b=rim+(k+1)%segments;
      i.push(top,b,a,bottom,lower+k,lower+(k+1)%segments);
    }
  }
  // Needle sprays interrupt the regular whorl edge in the closest view.
  if(detail>=4)appendAlpineTree(mesh,x,y,z,height,random,detail===5?5:3,false,false);
}

/** Foreground conifer: tapering woody trunk, individually staggered boughs,
 * secondary foliage sprays and small snow caps. Same world-space root as LOD1.
 * No large stacked discs and no extra entity per tree. All vertices are original.
 */
export function appendNaturalConifer(mesh:TreeMesh,x:number,y:number,z:number,
 height:number,random:()=>number,detail:number,larch=false,pine=false):void {
 const {p,i,colors}=mesh;
 const add=(a:number,b:number,c:number,rgb:readonly number[])=>{
   const n=p.length/3;p.push(a,b,c);colors.push(rgb[0],rgb[1],rgb[2],1);return n;
 };
 const angle=random()*Math.PI*2,leanX=(random()-.5)*height*.045,leanZ=(random()-.5)*height*.045;
 const bark=[.22,.16,.11],green=[.055+random()*.035,.135+random()*.055,.08+random()*.035];
 const sides=6, rings=5, trunk=p.length/3;
 for(let j=0;j<=rings;j++){
   const h=j/rings, radius=height*.018*Math.pow(1-h,.8)+height*.0015;
   for(let k=0;k<sides;k++){
     const a=angle+k*Math.PI*2/sides;
     add(x+leanX*h+Math.cos(a)*radius,y+h*height,z+leanZ*h+Math.sin(a)*radius,
       bark.map(v=>v*(.83+.24*(k%2))));
   }
 }
 for(let j=0;j<rings;j++)for(let k=0;k<sides;k++){
   const a=trunk+j*sides+k,b=trunk+j*sides+(k+1)%sides;
   i.push(a,a+sides,b,b,a+sides,b+sides);
 }
 // Closed tapered foliage plume, with independently shaded underside and snow crown.
 const spray=(cx:number,cy:number,cz:number,a:number,len:number,width:number,thick:number,snow:number)=>{
   const dx=Math.cos(a),dz=Math.sin(a),mx=cx+dx*len*.46,mz=cz+dz*len*.46;
   const shade=.83+random()*.24,tint=green.map(v=>v*shade);
   const upper=[add(cx,cy,cz,tint),add(mx-dz*width,cy-len*.11,mz+dx*width,tint),
     add(cx+dx*len,cy-len*.14,cz+dz*len,tint),add(mx+dz*width,cy-len*.11,mz-dx*width,tint)];
   const top=add(mx,cy+thick,mz,snow>.65?[.76,.81,.82]:tint.map(v=>v*1.25));
   const bottom=add(mx,cy-len*.11-thick*.65,mz,tint.map(v=>v*.60));
   for(let k=0;k<4;k++){const a=upper[k],b=upper[(k+1)%4];i.push(a,b,top,b,a,bottom);}
 };
 // Bound foreground geometry: preserve the staggered crown, but avoid
 // six secondary plumes on every Ultra bough.
 const tiers=detail===5?10:8, arms=detail===5?6:5;
 for(let j=0;j<tiers;j++){
   const f=(j+1)/(tiers+1), h=(pine?.26:.12)+f*(pine?.66:.81);
   const cy=y+h*height,cx=x+leanX*h,cz=z+leanZ*h;
   const envelope=height*(pine?.32:.27)*Math.pow(1-h,pine?.55:.88);
   for(let k=0;k<arms;k++){
     if(random()<.13)continue;
     const a=angle+j*2.399963+k*Math.PI*2/arms+(random()-.5)*.45;
     const dx=Math.cos(a),dz=Math.sin(a),len=envelope*(.73+random()*.48);
     // A slender woody branch core is visible through separate needles.
     if(larch){
       const r=height*.0025, n=p.length/3;
       add(cx-dz*r,cy,cz+dx*r,bark);add(cx+dz*r,cy,cz-dx*r,bark);
       add(cx+dx*len,cy-len*.16,cz+dz*len,bark);
       add(cx,cy+r*2,cz,bark);i.push(n,n+1,n+2,n+1,n,n+3,n+3,n,n+2,n+1,n+3,n+2);
       if(detail===5)for(const side of [-1,1]){
         const a2=a+side*.65,xx=cx+dx*len*.5,zz=cz+dz*len*.5;
         const n=p.length/3;add(xx,cy-len*.08,zz,bark);
         add(xx+Math.cos(a2)*len*.42,cy-len*.12,zz+Math.sin(a2)*len*.42,bark);
         add(xx,cy-len*.08+r,zz,bark);i.push(n,n+1,n+2,n+2,n+1,n);
       }
       continue;
     }
     spray(cx,cy,cz,a,len,len*.115,height*.013,random());
     // Smaller alternating needles give a feathered rather than triangular outline.
     for(const side of [-1,1])for(let q=1;q<=2;q++){
       const f=q*.23, a2=a+side*(.66+random()*.35);
       const l=len*(.55-f*.36)*(.8+random()*.25);
       spray(cx+dx*len*f,cy-len*f*.12,cz+dz*len*f,a2,l,l*.23,height*.011,random()*.93);
     }
   }
 }
}
