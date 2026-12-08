// A250 glove surface refinement. Four knuckle lobes and an opposed thumb,
// with disjoint digit weight regions. The shell is still continuous; this is
// not yet a five-finger retopology. Bind space is metres, forward -Z.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
const g=(x,c,w)=>Math.exp(-(((x-c)/w)**2));
export function gloveDigitWeights(p,side){
  const [x,y,z]=p,ax=side*x;
  const depth=-z;
  const thumb=ax<.227 && depth>.515;
  const digit=thumb?0:1+clamp(Math.round((ax-.237)/.018),0,3);
  const reach=thumb?smooth(.517,.545,depth):smooth(.532,.55,depth);
  const tip=thumb?clamp((depth-.542)/.036,0,1):clamp((depth-.542)/.061,0,1);
  const t=tip*2,k=Math.min(1,Math.floor(t)),f=t-k;
  const palm=clamp(Math.round((ax-.235)/.018),0,3);
  // Smooth transition from the palm to proximal phalanx. The grip is
  // already in a bent bind pose: transfer only part of the hand influence.
  const palmAmount=.28*(1-smooth(.05,.70,reach))*smooth(.485,.52,depth);
  const amount=.62*reach;
  const candidates=[{role:"palm_"+palm,w:palmAmount},
    {role:"finger"+digit+"_"+k,w:amount*(1-f)},
    {role:"finger"+digit+"_"+(k+1),w:amount*f}];
  return candidates.filter(q=>q.w>1e-6);
}
export function gloveRelief(p,side){
  const [x,y,z]=p,ax=side*x,depth=-z;
  const distal=smooth(.528,.548,depth)*(1-smooth(.608,.625,depth));
  const dorsal=smooth(1.171,1.20,y);
  const lobes=[.237,.255,.273,.291].reduce((v,c)=>Math.max(v,g(ax,c,.0065)),0);
  const thumb=g(ax,.218,.009)*g(depth,.558,.025);
  const crease=g(depth,.568,.0035)+.6*g(depth,.588,.0035);
  // Raised padded knuckles rather than cutting into the enclosed donor hand.
  const relief=.004*lobes*distal*dorsal*(1-.38*crease)+.003*thumb;
  const cx=side*.263,cy=1.176,cz=-.533;
  const dir=[(x-cx)/.055,(y-cy)/.049,(z-cz)/.078],len=Math.hypot(...dir)||1;
  return p.map((v,k)=>v+relief*dir[k]/len);
}
