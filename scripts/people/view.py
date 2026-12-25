"""view.py <in.pkl> <out.jpg> [W H] : pictures of the workshop. in: dict(items=[dict(P,F,color,rough,at=(x,y),turn)], look=(centre height), span=metres across, uv/tex optional)"""
import sys,pickle,numpy as np,bpy,cy
d=pickle.load(open(sys.argv[1],'rb')); W,H=int(sys.argv[3]),int(sys.argv[4]); cy.reset()
def tex(name,q):
    m=bpy.data.materials.new(name); m.use_nodes=True; t=m.node_tree; b=t.nodes['Principled BSDF']; b.inputs['Roughness'].default_value=q.get('rough',.6); b.inputs['Specular IOR Level'].default_value=q.get('spec',.35)
    def im(f,cs): n=t.nodes.new('ShaderNodeTexImage'); n.image=bpy.data.images.load(f,check_existing=True); n.image.colorspace_settings.name=cs; return n
    if q.get('tex'): i=im(q['tex'],'sRGB'); t.links.new(i.outputs[0],b.inputs['Base Color']); q.get('alpha') and t.links.new(i.outputs[1],b.inputs['Alpha'])
    else: b.inputs['Base Color'].default_value=(*q.get('color',(.6,.55,.5)),1)
    if q.get('vcol') is not None: a=t.nodes.new('ShaderNodeVertexColor'); a.layer_name='c'; t.links.new(a.outputs[0],b.inputs['Base Color'])
    if q.get('nrm'): i=im(q['nrm'],'Non-Color'); n=t.nodes.new('ShaderNodeNormalMap'); t.links.new(i.outputs[0],n.inputs['Color']); t.links.new(n.outputs[0],b.inputs['Normal'])
    return m
for k,q in enumerate(d['items']):
    P=np.asarray(q['P'],float); F=np.asarray(q['F']); me=bpy.data.meshes.new('m'); me.vertices.add(len(P)); me.vertices.foreach_set('co',np.stack([P[:,0],-P[:,2],P[:,1]],1).ravel()); n=F.shape[1]; me.loops.add(F.size); me.loops.foreach_set('vertex_index',F.ravel().astype(np.int32)); me.polygons.add(len(F)); me.polygons.foreach_set('loop_start',np.arange(0,F.size,n,dtype=np.int32)); me.update(); me.polygons.foreach_set('use_smooth',[not q.get('flat',False)]*len(F))
    if q.get('uv') is not None: l=me.uv_layers.new(name='UVMap'); u=q['uv'] if q['uv'].ndim==3 else q['uv'][F]; u=u.reshape(-1,2).copy(); u[:,1]=1-u[:,1]; l.data.foreach_set('uv',u.astype(np.float32).ravel())
    if q.get('vcol') is not None: c=me.color_attributes.new(name='c',type='FLOAT_COLOR',domain='POINT'); c.data.foreach_set('color',np.c_[q['vcol'],np.ones(len(P))].astype(np.float32).ravel())
    if q.get('N') is not None: N=np.asarray(q['N'],float); me.normals_split_custom_set_from_vertices(np.stack([N[:,0],-N[:,2],N[:,1]],1))
    me.validate(); o=bpy.data.objects.new('m',me); bpy.context.scene.collection.objects.link(o); o.data.materials.append(tex(f'm{k}',q)); at=q.get('at',(0,0)); o.location=(at[0],0,at[1]); o.rotation_euler[2]=np.radians(q.get('turn',0))
c=d.get('look',(0,.9)); sp=d.get('span',2.); r=max(sp,1.); s=d.get('sun',1.)
cy.light('AREA',(c[0]-1.1*r,-1.6*r,c[1]+1.5*r),210*r*r*s,.7*r,(c[0],0,c[1])); cy.light('AREA',(c[0]+1.6*r,-.8*r,c[1]+.3*r),38*r*r,1.2*r,(c[0],0,c[1])); cy.light('AREA',(c[0]+.6*r,1.5*r,c[1]+1.2*r),90*r*r,.8*r,(c[0],0,c[1]))
w=bpy.data.worlds.new('w'); bpy.context.scene.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.62,.68,.76,1); w.node_tree.nodes['Background'].inputs[1].default_value=.55
cy.camera((c[0],-12,c[1]+d.get('rise',1.2)),(c[0],0,c[1]),20,ortho=sp if W>=H else sp*H/W); cy.render(sys.argv[2],W,H,d.get('samples',14))
