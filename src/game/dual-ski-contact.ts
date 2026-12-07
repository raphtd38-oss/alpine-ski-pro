/**
 * Two independent ski/snow contacts at the fixed 120 Hz physics rate.
 * Forces are in m/s² relative to total athlete mass; edges/yaws in radians.
 * This is a reduced-order contact model, not a rigid-body FEM ski solver.
 */
export interface DualSkiInput {
  speed: number;
  edgeLeft: number;
  edgeRight: number;
  leftLoad: number;
  normalPressure: number;
  stiffness: number;
  radius: number;
  flex: number;
  gripBudget: number;
  sideVelocity: number;
  alignmentGain: number;
  grounded: boolean;
}
const clamp = (x:number,a:number,b:number) => Math.min(b,Math.max(a,x));
export function solveDualSkiContact(p:DualSkiInput) {
  const support=p.grounded ? clamp(p.normalPressure/.55,0,1) : 0;
  const leftLoad=clamp(p.leftLoad,0,1);
  const budget=Math.max(0,p.gripBudget)*support;
  const solve=(edge:number,weight:number)=>{
    const limit=budget*weight;
    const curvature=Math.sin(edge)*(.5+.5*p.stiffness)
      /Math.max(4,p.radius*Math.cos(edge)/(1+p.flex*.12));
    const demand=p.speed*p.speed*curvature*weight;
    if(limit===0) return {limit,demand,carve:0,lateral:0};
    const carveLimit=limit*(.82+.13*Math.min(1,Math.abs(edge)));
    const carve=clamp(demand,-carveLimit,carveLimit);
    const alignment=-p.sideVelocity*p.alignmentGain*weight;
    const lateral=clamp(carve+alignment,-limit,limit);
    return {limit,demand,carve,lateral};
  };
  const left=solve(p.edgeLeft,leftLoad);
  const right=solve(p.edgeRight,1-leftLoad);
  return {left,right,limit:budget,
    demand:left.demand+right.demand,
    carve:left.carve+right.carve,
    lateral:left.lateral+right.lateral};
}
