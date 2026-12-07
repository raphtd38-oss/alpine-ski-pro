import * as pc from "playcanvas";
import type { Frame } from "../game/types";
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));
type Control={node:pc.GraphNode,side:number,role:string,i:number,rest:pc.Quat;position:pc.Vec3};
/** Local secondary deformation only. Main IK, boots and pole sockets remain authoritative. */
export class AnatomicalSecondary {
  private controls:Control[]=[];
  private rotation=new pc.Quat(); private result=new pc.Quat();
  private edge=0; private load=0; private tuck=0; private shock=0; private grip=0;
  constructor(root:pc.GraphNode){
    const visit=(node:pc.GraphNode)=>{
      const m=/^A(?:100|250)_(Left|Right|Mid)_([a-z0-9]+)_(\d+)$/.exec(node.name);
      if(m)this.controls.push({node,side:m[1]==="Left"?-1:m[1]==="Right"?1:0,role:m[2],i:Number(m[3]),rest:node.getLocalRotation().clone(),position:node.getLocalPosition().clone()});
      node.children.forEach(visit);
    };visit(root);
  }
  get count(){return this.controls.length;}
  reset(){this.edge=this.load=this.tuck=this.shock=this.grip=0;for(const c of this.controls){c.node.setLocalRotation(c.rest);c.node.setLocalPosition(c.position);}}
  update(f:Frame,dt:number){
    const step=clamp(Number.isFinite(dt)?dt:0,0,.1),ease=(a:number,b:number,k:number)=>a+(b-a)*(1-Math.exp(-step*k));
    this.edge=ease(this.edge,clamp(f.edge,-1,1),13);
    this.load=ease(this.load,clamp(f.pressure??.5,0,1),9);
    this.tuck=ease(this.tuck,clamp(f.tuck,0,1),8);
    this.shock=ease(this.shock,clamp(f.landingShock??0,0,1),15);
    this.grip=ease(this.grip,clamp(.45+.35*(f.startPush??0)+.2*this.shock,0,1),14);
    for(const c of this.controls){
      const {side,role,i}=c,outer=clamp(.5-side*this.edge*.5,0,1),t=(i+1)/6;
      let x=0,y=0,z=0,dx=0,dy=0,dz=0;
      if(role.startsWith("finger")){const digit=Number(role.slice(6));x=-(digit===0?2:4+digit*.6)*this.grip*(i===0?1:i===1?.7:.45);z=side*(digit-2)*.5*this.grip;}
      else if(role==="palm"){x=-this.grip*(1+i*.25);z=side*(i-1.5)*.8*this.grip;}
      else if(role==="upper"){y=side*this.edge*(1+2*t);z=side*(1-outer)*2*t;}
      else if(role==="forearm"){x=(this.tuck*2+this.grip)*t;y=side*this.edge*3*t;}
      else if(role==="shoulder"){x=this.tuck*(1+i*.35);z=side*this.edge*(1+i*.3);}
      else if(role==="thigh"){x=(1-outer)*3*t+this.shock*2;y=side*this.edge*2*t;}
      else if(role==="calf"){x=(outer*this.load*2+this.shock*3)*t;z=side*this.edge*t;}
      else if(role==="hip"){x=this.tuck*2*t;z=this.edge*2*t;}
      else if(role==="lumbar"){x=this.tuck*2*t;z=-this.edge*2*t;}
      else if(role==="thorax"){x=this.tuck*t;y=-this.edge*2*t;}
      else if(role==="cervical"){x=-this.tuck*t;z=this.edge*t;}
      else if(role==="jaw"){x=this.shock*1.5;}
      else if(role==="cheek"||role==="lip"){z=side*(this.load-.5)*.8;}
      // Correctives use small bounded offsets in parent-local coordinates.
      // No independent bone length changes, no equipment socket offsets.
      else if(role==="quadriceps"){x=outer*this.load*(1+i*.25);dz=-.003*outer*this.load;}
      else if(role==="hamstrings"){x=-(1-outer)*this.tuck*(1+i*.25);dz=.003*this.tuck;}
      else if(role==="gastrocnemius"){x=-outer*this.load*(1+i*.3);dz=.0025*outer*this.load;}
      else if(role==="tibialis"){x=(1-outer)*(1+i*.3);dz=-.0018*(1-outer);}
      else if(role==="patella"){x=(this.tuck+this.shock)*(i<2?1.5:-1.5);dz=-.002*this.tuck;}
      else if(role==="anklecloth"){x=(this.tuck+this.shock)*(1+i*.25);dy=-.001*this.shock;}
      else if(role==="deltoid"){z=side*this.edge*(1+i*.3);dx=side*.002*this.tuck;}
      else if(role==="scapula"){y=side*this.tuck*(1+i*.3);dz=.002*this.tuck;}
      else if(role==="biceps"){x=-this.grip*(1+i*.35);dz=-.0025*this.grip;}
      else if(role==="triceps"){x=this.tuck*(1+i*.3);dz=.0018*this.tuck;}
      else if(role==="flexors"){x=-this.grip*(1+i*.35);dy=-.0015*this.grip;}
      else if(role==="extensors"){y=side*this.edge*(1+i*.35);dy=.001*this.grip;}
      else if(role==="thenar"){z=side*this.grip*(1+i*.3);dx=-side*.001*this.grip;}
      else if(role==="hypothenar"){x=-this.grip*(1+i*.3);dx=side*.001*this.grip;}
      else if(role==="gluteal"){x=this.tuck*(1+i*.2);dz=.002*outer*this.load;}
      else if(role==="nasolabial"){dy=.0007*this.load;dz=-.0005*this.load;}
      else if(role==="masseter"){dx=side*.001*this.grip;}
      else if(role==="mouthcorner"){dy=-.0007*this.shock;dx=side*.0005*this.grip;}
      else if(role==="chin"){x=.8*this.shock;dy=-.0008*this.shock;}
      else if(role==="cheeklift"){dy=.0009*this.grip;}
      this.rotation.setFromEulerAngles(clamp(x,-8,8),clamp(y,-8,8),clamp(z,-8,8));
      c.node.setLocalRotation(this.result.mul2(c.rest,this.rotation));
      if(c.node.name.startsWith("A250_"))c.node.setLocalPosition(c.position.x+dx,c.position.y+dy,c.position.z+dz);
    }
  }
}
