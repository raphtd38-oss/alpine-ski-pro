"""show.py <in.pkl> <out.jpg> W H : a picture of a baked set in the light of the workshop (Blender). in: dict(m=bake(...), eye, to, wide=metres across, only=names or None, move={name: (3x3, 3)})"""
import os,sys; sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'../people'))
import pickle,numpy as np,bpy,cy; from PIL import Image
d=pickle.load(open(sys.argv[1],'rb')); W,H=int(sys.argv[3]),int(sys.argv[4]); cy.reset(); z=lambda v: (float(v[0]),-float(v[2]),float(v[1]))
for k,m in enumerate(d['sets']):
    t=m['tex']; f=os.path.abspath(f'show_{k}_'); srgb=lambda a:(np.clip(a,0,1)**(1/2.2)*255+.5).astype(np.uint8); Image.fromarray(srgb(t['color']*(.6+.4*t['orm'][...,:1]))).save(f+'c.png'); Image.fromarray(((t['normal']*.5+.5)*255+.5).clip(0,255).astype(np.uint8)).save(f+'n.png'); Image.fromarray((t['orm']*255+.5).clip(0,255).astype(np.uint8)).save(f+'o.png')
    M=bpy.data.materials.new(f'm{k}'); M.use_nodes=True; n=M.node_tree; b=n.nodes['Principled BSDF']; b.inputs['Specular IOR Level'].default_value=.4
    def im(q,cs): i=n.nodes.new('ShaderNodeTexImage'); i.image=bpy.data.images.load(f+q+'.png'); i.image.colorspace_settings.name=cs; return i
    n.links.new(im('c','sRGB').outputs[0],b.inputs['Base Color']); o=im('o','Non-Color'); s=n.nodes.new('ShaderNodeSeparateColor'); n.links.new(o.outputs[0],s.inputs[0]); n.links.new(s.outputs[1],b.inputs['Roughness']); n.links.new(s.outputs[2],b.inputs['Metallic']); nm=n.nodes.new('ShaderNodeNormalMap'); n.links.new(im('n','Non-Color').outputs[0],nm.inputs['Color']); n.links.new(nm.outputs[0],b.inputs['Normal'])
    P,F,N,uv=m['P'].copy(),m['F'],m['N'].copy(),m['uv'].copy()
    for name,(R,T) in d.get('move',{}).items():
        if name in m['span']: a0,a1=m['span'][name][:2]; P[a0:a1]=P[a0:a1]@np.array(R).T+T; N[a0:a1]=N[a0:a1]@np.array(R).T
    me=bpy.data.meshes.new('m'); me.from_pydata([z(p) for p in P],[],F.tolist()); l=me.uv_layers.new(name='UVMap'); u=uv[F].reshape(-1,2).copy(); u[:,1]=1-u[:,1]; l.data.foreach_set('uv',u.astype(np.float32).ravel()); me.normals_split_custom_set_from_vertices([z(v) for v in N]); me.validate(); ob=bpy.data.objects.new('m',me); bpy.context.scene.collection.objects.link(ob); ob.data.materials.append(M)
eye,to=np.array(d['eye'],float),np.array(d['to'],float); wide=d['wide']
if d.get('floor',True): bpy.ops.mesh.primitive_plane_add(size=30,location=(0,0,0)); g=bpy.data.materials.new('snow'); g.use_nodes=True; g.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(.8,.84,.9,1); bpy.context.object.data.materials.append(g)
c=z(to); r=max(wide,.4); cy.light('AREA',(c[0]-1.2*r,c[1]-1.4*r,c[2]+1.6*r),130*r*r,.8*r,c); cy.light('AREA',(c[0]+1.7*r,c[1]-.6*r,c[2]+.9*r),45*r*r,1.2*r,c); w=bpy.data.worlds.new('w'); bpy.context.scene.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.62,.70,.82,1); w.node_tree.nodes['Background'].inputs[1].default_value=.55
dist=np.linalg.norm(eye-to); cy.camera(z(eye),c,float(np.degrees(2*np.arctan(wide/2/dist)))); cy.render(sys.argv[2],W,H,d.get('samples',24))
