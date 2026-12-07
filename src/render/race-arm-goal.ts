/** Heading-local, shoulder-anchored arm goals for an alpine racer.
 * +Z travels downhill, +Y up, outward is signed separately for each arm.
 * Reach is expressed as a fraction of actual upper-arm + forearm length.
 * No garment-dependent angles or world-space target lag.
 */
export interface RaceArmInput {
  outward: number; load: number; tuck: number;
  support: number; flight: number; landing: number; release: number;
  finish: number; armLength: number;
}
const sat=(x:number)=>Math.max(0,Math.min(1,x));
export function raceArmGoal(p:RaceArmInput) {
  const tuck=sat(p.tuck), load=sat(p.load), flight=sat(p.flight);
  const landing=sat(p.landing), release=sat(p.release), finish=sat(p.finish);
  const bias=(sat(p.support)-.5)*2*load;
  const open=(1-tuck);
  // Hands extend forward and down; the inner hand stays close enough to
  // clear the gates while the outer arm supplies balance. At release, both
  // arms open progressively rather than flicking on an outside-side flag.
  const x=p.outward*(.10+.09*open+.045*bias*open+.08*flight+.06*landing);
  const y=-.30+.047*open-.03*bias+.025*flight-.12*finish;
  const z=.31+.07*open+.045*bias+.04*release+.15*finish;
  const reach=p.armLength*(.72+.12*open+.04*load+.06*finish);
  const norm=Math.hypot(x,y,z);
  return {
    hand:[x/norm*reach,y/norm*reach,z/norm*reach] as const,
    // Anatomical elbow bend is primarily downward/backward, NOT sideways.
    // The IK projects this pole perpendicular to shoulder-wrist direction.
    elbowPole:[p.outward*(.19+.13*open+.1*flight),-.91,-.30] as const,
  };
}
