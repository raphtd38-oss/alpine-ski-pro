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
