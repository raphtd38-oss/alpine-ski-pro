import { describe,it,expect } from "vitest";
import { SlalomRun } from "../src/game/slalom/session";
import { FIXED_DT } from "../src/game/physics";
import { PLANAI_LENGTH } from "../src/game/slalom/planai";
describe("SL integrated fixed-step session",()=>{
  for(const run of [1,2] as const)for(let style=0;style<5;style++){
    it("finishes or retires deterministically, run "+run+" style "+style,()=>{
      const s=new SlalomRun(run);s.start();
      for(let tick=0;tick<Math.ceil(185/FIXED_DT)&&s.phase!=="finished";tick++){
        const t=tick*FIXED_DT;
        const steer=style===0?0:Math.sin(t*(.7+style*.2))*.18*style;
        s.tick({steer,tuck:style===1,brake:style===4&&Math.sin(t*2)>0.9,jump:false});
        expect(Number.isFinite(s.state.x+s.state.z+s.state.vx+s.state.vz)).toBe(true);
      }
      expect(s.phase).toBe("finished");
      expect(s.result).not.toBeNull();
      if(s.result?.status!=="DNF")expect(s.state.z).toBeGreaterThanOrEqual(PLANAI_LENGTH);
      if(style===0)expect(s.result?.status).toBe("DSQ");
      if(s.result?.status==="OK")expect(s.result.passed).toBe(s.gates.length);
    });
  }
});
