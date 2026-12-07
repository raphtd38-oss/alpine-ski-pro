import { describe,it,expect } from "vitest";
import { COURSES } from "../src/game/course";
import { initialState } from "../src/game/physics";
import { detectFinishBeam, finishGeometry, finishRunoutControls, finishPoseReach } from "../src/game/finish-timing";
import { Race } from "../src/game/race";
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
    expect(race.result?.time).toBe(race.finishBeamTime);
    expect(race.result!.time).toBeLessThan(2/speed);
    expect(s.z).toBeGreaterThan(g.z);
  });
  it("rejects lateral misses and airborne reaches",()=>{
    const a={...initialState(),x:g.x+g.half+2,z:g.z-1,vz:32};
    expect(detectFinishBeam(a,{...a,z:g.z+1},c)).toBeNull();
    const jump={...a,x:g.x,height:2};
    expect(detectFinishBeam(jump,{...jump,z:g.z+1},c)).toBeNull();
    expect(finishPoseReach(jump,c)).toBe(0);
  });
  it("does not brake abruptly at the timing plane",()=>{
    const s={...initialState(),x:g.x,z:g.z,vz:30};
    expect(finishRunoutControls(s,c,0).brake).toBe(false);
    expect(finishRunoutControls(s,c,.5).brake).toBe(true);
  });
});
