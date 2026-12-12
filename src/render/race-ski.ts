import * as pc from "playcanvas";
import { meshEntity } from "./geometry";
import { sectionHeight, sectionRoll, skiWidth, type RaceEquipment } from "../game/athlete/ski";
import { terrainHeight } from "../game/course";
import type { Course } from "../game/types";
import type { PhysicsDiscipline } from "../game/discipline-physics";

/** Closed section. Positions deform around the boot plate with the same basis
 * as the force samples. Vertex colours separate graphite, edge and topsheet. */
export class RaceSki {
  private positions: number[] = [];
  private rest: number[] = [];
  private indices: number[] = [];
  private mesh: pc.Mesh;
  private readonly rowSize:number;
  private lastBend = Infinity;
  private lastTwist = Infinity;
  constructor(app:pc.Application,mount:pc.Entity,material:pc.StandardMaterial,private equipment:RaceEquipment) {
    const colors:number[]=[];
    const stations=36;
    // Duplicate edges per face for a sharp metal/sidewall/base transition.
    const corners=[[-1,0],[1,0],[1,0],[1,.56],[1,.56],[.88,1],[.88,1],[-.88,1],[-.88,1],[-1,.56],[-1,.56],[-1,0]];
    const count=corners.length;
    this.rowSize=count*3;
    for(let i=0;i<=stations;i++) {
      const t=i/stations,z=(t-.5)*equipment.length;
      const half=skiWidth(z,equipment)*.5;
      const thick=.005+.010*Math.cos((t-.5)*Math.PI)**2;
      corners.forEach(([x,y],j)=>{
        this.rest.push(x*half,y*thick,z);
        const top=j===6||j===7;
        colors.push(...(top ? (t>.68 && t<.84 ? [.81,.20,.044,1] : [.052,.23,.29,1])
          : y===0 && j<2 ? [.032,.042,.044,1] : [.46,.49,.5,1]));
      });
      if(i) for(let j=0;j<count;j+=2){
        const a=(i-1)*count+j,b=a+count;
        this.indices.push(a,a+1,b,b,a+1,b+1);
      }
    }
    for(const i of [0,stations]){
      const a=i*count;
      this.indices.push(a,a+1,a+6,a,a+6,a+7);
    }
    this.positions=[...this.rest];
    const entity=meshEntity(app.graphicsDevice,mount,"Laminated ski, edges and base",this.positions,this.indices,material,colors);
    this.mesh=entity.render!.meshInstances[0].mesh!;
    this.deform(0,0);
  }
  deform(bend:number,twist:number) {
    if(Math.abs(this.lastBend-bend)<.00015 && Math.abs(this.lastTwist-twist)<.003) return;
    this.lastBend=bend;this.lastTwist=twist;
    for(let row=0;row<this.rest.length;row+=this.rowSize) {
      const z=this.rest[row+2];
      const angle=sectionRoll(z,this.equipment.length,0,twist);
      const sine=Math.sin(angle),cosine=Math.cos(angle);
      const height=sectionHeight(z,this.equipment.length,bend);
      for(let i=row;i<row+this.rowSize;i+=3){
        const x=this.rest[i],y=this.rest[i+1]+height;
        this.positions[i]=x*cosine+y*sine;
        this.positions[i+1]=y*cosine-x*sine;
      }
    }
    this.mesh.setPositions(this.positions);
    this.mesh.setNormals(pc.calculateNormals(this.positions,this.indices));
    this.mesh.update(pc.PRIMITIVE_TRIANGLES);
  }

  minimumClearance(mount:pc.Entity,course:Course<PhysicsDiscipline>) {
    const transform=mount.getWorldTransform(),point=new pc.Vec3();
    let minimum=Infinity;
    for(let row=0;row<this.positions.length;row+=this.rowSize) {
      for(const i of [row,row+3]) {
        point.set(this.positions[i],this.positions[i+1],this.positions[i+2]);
        transform.transformPoint(point,point);
        minimum=Math.min(minimum,point.y-terrainHeight(point.x,point.z,course));
      }
    }
    return minimum;
  }
}
