import { GRAVITY } from "./anatomy";

/**
 * Where the racer takes his body over the coming moments.
 *
 * His body does not run over his skis: inside the turn it takes a shorter and
 * smoother way, and crosses over them from one turn to the next. Nothing holds
 * it there but the push of the snow, which goes through it: it is a pendulum
 * standing on the skis. At height z above them and d beside them, pushed up by
 * g + z″, it goes
 *
 *     d″ = (g + z″)·d/z − a          (a: side acceleration of the skis)
 *
 * and falls over, unless it was already on its way when the skis turn. A racer
 * knows the turns ahead: he lets go of his balance before each of them. The
 * only motion that never falls over is d′ = q − p·d, where p and q come from
 * the moments ahead, the nearest counting most (« capture point » of a walking
 * machine). With the heights below, this pendulum on the skis' arcs of real
 * gate sets gives the push of the snow measured on World Cup racers over a
 * whole turn within a tenth of their weight (docs/VRAIS_VIRAGES.md).
 */
const tune=(k:string,d:number)=>+(((globalThis as any).process?.env?.[k])??d);

/** Steps (s) of what the racer expects ahead (Controls.ahead). */
export const AHEAD_STEP_S=.04;
/** How far the body stands from the feet, and the hips of the leg chain (m). */
export const BODY_LEVER=.92, HIP_LEVER=.80;
/** Share of his weight he moves to the outside leg, per sine of his lean. */
export const OUTSIDE_SHARE=.43;
/** Standing mostly on the outside leg, he is farther from what holds him up
 * than from the middle of his feet: by this factor (feet .384 m apart). */
const OUTER=tune("OUTER",1+OUTSIDE_SHARE*.384/BODY_LEVER);
/** Most he leans (rad), and the side acceleration it holds in a long turn. */
export const MOST_LEAN=tune("LEAN",1.12), MOST_ARC=GRAVITY*Math.tan(MOST_LEAN);
/** How closely (1/s) his body follows the height each lean calls for: the
 * lower, the less effort and the smoother. */
const EFFORT=tune("OM",5);
/** Height (m) of the even pendulum that foresees how the body will slant. */
const EVEN_HEIGHT=.62;
/** Moments ahead he moves his hips for. */
export const LOOKS=20;
/** Weight of each of these moments: the least-effort way (sum of squared
 * accelerations) of keeping near a height known in advance. */
const WEIGHTS=(()=>{
  const a=EFFORT/Math.SQRT2, done=(t:number)=>1-Math.exp(-a*t)*(Math.sin(a*t)+Math.cos(a*t));
  return Array.from({length:LOOKS+1},(_,k)=>(k===LOOKS?1:done((k+.5)*AHEAD_STEP_S))-(k?done((k-.5)*AHEAD_STEP_S):0));
})();

export interface BodyPlan {
  /** Height (m) of the hips over the skis at each of the moments ahead, and
   * what pushes the body up then (m/s²). */
  high:number[]; push:number[];
  /** The body's way across: d′ = q − p·d, now and at each moment ahead. */
  p:number[]; q:number[];
  /** Vertical acceleration (m/s²) he gives his hips now. */
  wanted:number;
}

/** Plans the body's way. `arcs`: side accelerations of the skis (m/s²) from now
 * on; `d`: where the body is beside the feet (m); `high`, `rate`: height of the
 * hips over the skis (m) and its rate (m/s); `snow`: height of the snow ahead
 * from the present one (m); `aim`: height of the hips a slant of the body calls
 * for (side distance over height), once balanced on it; `reach`: the lowest and
 * highest his legs allow at a side distance; `gravity`: what holds the body up
 * on this slope (m/s²). */
export function planBody(before:BodyPlan|undefined,arcs:readonly number[],d:number,high:number,rate:number,
  snow:readonly number[],aim:(slant:number)=>number,reach:(d:number)=>readonly [number,number],gravity:number):BodyPlan {
  const n=Math.max(arcs.length,2), h=AHEAD_STEP_S, last=n-1;
  const arc=(k:number)=>Math.max(-MOST_ARC,Math.min(MOST_ARC,arcs[Math.min(k,arcs.length-1)]));
  const plan=before ?? {high:[high],push:[gravity],p:[],q:[],wanted:0};
  // The body above the hips on the same line from the feet.
  const stiff=(k:number)=>OUTER*Math.max(2,plan.push[Math.min(k,plan.push.length-1)])/Math.max(.3,plan.high[Math.min(k,plan.high.length-1)]*BODY_LEVER/HIP_LEVER);
  const p=new Array<number>(n), q=new Array<number>(n);
  let P=Math.sqrt(stiff(last)), Q=arc(last)/P;
  p[last]=P; q[last]=Q;
  for(let k=last-1;k>=0;k--) {
    const c=.5*(stiff(k)+stiff(k+1)), w=Math.sqrt(c), t=Math.tanh(w*h), was=P;
    P=w*(P+w*t)/(w+P*t);
    const mean=.5*(was+P), keep=Math.exp(-mean*h);
    Q=Q*keep+.5*(arc(k)+arc(k+1))/mean*(1-keep);
    p[k]=P; q[k]=Q;
  }
  // How the body will slant, from the turns alone (a pendulum of even height).
  // The heights follow from it. Taking them from the side distance itself went
  // round in circles, for the lower the hips, the nearer the body has to be:
  // he bobbed up and down through a long turn.
  const even=Math.sqrt(OUTER*gravity/EVEN_HEIGHT), fades=Math.exp(-even*h), ways=new Array<number>(n);
  ways[last]=arc(last)/even;
  for(let k=last-1;k>=0;k--) ways[k]=ways[k+1]*fades+.5*(arc(k)+arc(k+1))/even*(1-fades);
  let slant=d/Math.max(.3,high*BODY_LEVER/HIP_LEVER)*EVEN_HEIGHT;
  const most=BODY_LEVER*Math.sin(MOST_LEAN), heights:number[]=[], low:number[]=[], top:number[]=[], sides:number[]=[];
  // On an even slope the way goes down at a steady rate, which costs nothing.
  const slope=snow.length>1 ? (snow.at(-1)!-snow[0])/((snow.length-1)*h) : 0;
  const ground=(k:number)=>snow.length ? snow[Math.min(k,snow.length-1)]-slope*h*Math.min(k,snow.length-1) : 0;
  let side=d;
  for(let k=0;k<n;k++) {
    const seek=aim(slant/EVEN_HEIGHT), [least,longest]=reach(Math.max(-most,Math.min(most,side))), under=ground(k);
    sides.push(side); heights.push(under+seek); low.push(under+least); top.push(under+longest);
    if(k<last) {
      const m=.5*(p[k]+p[k+1]), keep=Math.exp(-m*h); side=side*keep+.5*(q[k]+q[k+1])/m*(1-keep);
      slant=slant*fades+.5*(ways[k]+ways[k+1])/even*(1-fades);
    }
  }
  const sought=(k:number)=>{ let y=0; for(let j=0;j<=LOOKS;j++) y+=WEIGHTS[j]*heights[Math.min(k+j,last)]; return y; };
  let y=high, v=rate-slope, wanted=0, lift=0, drop=0;
  const highs:number[]=[], push:number[]=[];
  for(let k=0;k<n;k++) {
    const pull=EFFORT*EFFORT*(sought(k)-y)-Math.SQRT2*EFFORT*v;
    if(!k) wanted=pull;
    // Where this way would fold or stretch his legs past their stops, he starts
    // now to go lower or higher: a crest, a hollow, a lean that comes fast.
    else if(k<=LOOKS) { const t=(k+.5)*h; lift=Math.max(lift,2*(low[k]-y)/(t*t)); drop=Math.min(drop,2*(top[k]-y)/(t*t)); }
    highs.push(y-ground(k)); push.push(gravity+pull);
    // Implicit in the rate: steady at this step.
    v+=h*pull/(1+Math.SQRT2*EFFORT*h/2); y+=h*v;
  }
  wanted+=lift+drop;
  return {high:highs,push,p,q,wanted,...({sides,aims:heights.map((v,k)=>v-ground(k)),lift,drop} as object)};
}
