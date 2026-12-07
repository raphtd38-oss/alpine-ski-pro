import { describe,it,expect } from "vitest";
import { COURSES } from "../src/game/course";
import { initialState } from "../src/game/physics";
import { detectFinishBeam, finishGeometry, finishRunoutControls, finishPoseReach, sweptBeamSphere, beamClearanceLift } from "../src/game/finish-timing";
import { Race, replayAt } from "../src/game/race";
const c=COURSES.SG,g=finishGeometry(c);
describe("V4 finish geometry",()=>{
  for(const speed of [12,24,36,45]) it("swept timing at "+speed+" m/s",()=>{
    const s={...initialState(),x:g.x,z:g.z-2,vz:speed};
    const race=new Race({...c,gates:[]},"SG");race.phase="racing";
    const dt=1/120;
    for(let i=0;i<400 && !race.result;i++){
      const prev={...s};s.z+=speed*dt;race.update(prev,s,dt,false);
    }
    expect(race.result?.valid).toBe(true);
    expect(race.finishBeamTime).not.toBeNull();
    expect(race.finishBeamTriggeredBy).toBe("hand");
    expect(race.result?.time).toBe(race.finishBeamTime);
    expect(race.result!.time).toBeLessThan(2/speed);
    expect(s.z).toBeGreaterThan(g.z);
  });
  it("intersects an offset sphere at its true geometric entry, not its tip",()=>{
    const lo={x:-2,y:0,z:0},hi={x:2,y:0,z:0};
    const hit=sweptBeamSphere({x:0,y:.06,z:-.2},{x:0,y:.06,z:.2},.1,lo,hi);
    expect(hit).toBeCloseTo(.3,8);
    expect(sweptBeamSphere({x:0,y:.11,z:-.2},{x:0,y:.11,z:.2},.1,lo,hi)).toBeNull();
    expect(sweptBeamSphere({x:2.2,y:0,z:-.2},{x:2.2,y:0,z:.2},.1,lo,hi)).toBeNull();
  });
  it("does not lose an overlap when a step boundary is inside the sphere",()=>{
    const lo={x:-1,y:0,z:0},hi={x:1,y:0,z:0};
    expect(sweptBeamSphere({x:0,y:.08,z:-.02},{x:0,y:.08,z:.2},.1,lo,hi)).toBe(0);
  });
  it("rejects lateral misses and airborne reaches",()=>{
    const a={...initialState(),x:g.x+g.half+2,z:g.z-1,vz:32};
    expect(detectFinishBeam(a,{...a,z:g.z+1},c)).toBeNull();
    const jump={...a,x:g.x,height:2};
    expect(detectFinishBeam(jump,{...jump,z:g.z+1},c)).toBeNull();
    expect(finishPoseReach(jump,c)).toBe(0);
  });
  it("raises a straight finish ray above a convex crossfall, not a fictional curved beam",()=>{
    const hill=(x:number)=>.13*x+Math.max(0,.55-.055*Math.abs(x));
    const lift=beamClearanceLift(0,10,hill);
    expect(lift).toBeCloseTo(.55,8);
    for(let x=-10;x<=10;x+=.25){
      const chord=hill(-10)+(hill(10)-hill(-10))*(x+10)/20;
      expect(chord+.30+lift-hill(x)).toBeGreaterThanOrEqual(.299999);
    }
    expect(beamClearanceLift(0,10,x=>.13*x)).toBeCloseTo(0,8);
  });
  it("preserves legacy finish gestures in replay interpolation",()=>{
    const a={t:0,x:0,z:0,heading:0,edge:0,height:0,tuck:0,fallen:0,finishGesture:.2};
    const b={...a,t:1,finishGesture:.8};
    const f=replayAt([a,b],.5)!;
    expect(f.finishReach).toBeUndefined();
    expect(f.finishGesture).toBeCloseTo(.5);
    expect(replayAt([a,{...b,finishReach:1}],.5)!.finishReach).toBeCloseTo(.6);
  });
  it("does not brake abruptly at the timing plane",()=>{
    const s={...initialState(),x:g.x,z:g.z,vz:30};
    expect(finishRunoutControls(s,c,0).brake).toBe(false);
    expect(finishRunoutControls(s,c,.5).brake).toBe(true);
  });
});
