import * as pc from "playcanvas";
import type { Frame } from "../game/types";
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));
type Control={node:pc.GraphNode,side:number,role:string,i:number,rest:pc.Quat};
/** Local secondary deformation only. Main IK, boots and pole sockets remain authoritative. */
export class AnatomicalSecondary {
  private controls:Control[]=[];
  private edge=0; private load=0; private tuck=0; private shock=0; private grip=0;
  constructor(root:pc.GraphNode){
    const visit=(node:pc.GraphNode)=>{
      const m=/^A100_(Left|Right|Mid)_([a-z0-9]+)_(\d+)$/.exec(node.name);
      if(m)this.controls.push({node,side:m[1]==="Left"?-1:m[1]==="Right"?1:0,role:m[2],i:Number(m[3]),rest:node.getLocalRotation().clone()});
      node.children.forEach(visit);
    };visit(root);
  }
  get count(){return this.controls.length;}
  reset(){this.edge=this.load=this.tuck=this.shock=this.grip=0;for(const c of this.controls)c.node.setLocalRotation(c.rest);}
  update(f:Frame,dt:number){
    const step=clamp(Number.isFinite(dt)?dt:0,0,.1),ease=(a:number,b:number,k:number)=>a+(b-a)*(1-Math.exp(-step*k));
    this.edge=ease(this.edge,clamp(f.edge,-1,1),13);
    this.load=ease(this.load,clamp(f.pressure??.5,0,1),9);
    this.tuck=ease(this.tuck,clamp(f.tuck,0,1),8);
    this.shock=ease(this.shock,clamp(f.landingShock??0,0,1),15);
    this.grip=ease(this.grip,clamp(.45+.35*(f.startPush??0)+.2*this.shock,0,1),14);
    for(const c of this.controls){
      const {side,role,i}=c,outer=clamp(.5-side*this.edge*.5,0,1),t=(i+1)/6;
      let x=0,y=0,z=0;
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
      const q=new pc.Quat().setFromEulerAngles(x,y,z);
      c.node.setLocalRotation(new pc.Quat().mul2(c.rest,q));
    }
  }
}
