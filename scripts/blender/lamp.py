"""lamp.py <job.npz> <result.npz> : Blender's path tracer (Cycles) works on a sheet that is already unfolded.
`bevel`: the normals of the objects as if every sharp edge had been rounded off by a few millimetres.
`light`: the light that the sky and the sunlit snow round an object bring to each texel, after its bounces between the parts, as a share
of what the same surface would get alone in the open. The sun itself is not in it: the game draws it, with its shadows. It has its own process: Blender
and the ray caster of the workshop cannot be loaded together. Places in metres, game axes (Y up)."""
import sys,time,math; import numpy as np
SKY=(.50,.72,1.); SUN=4.5; SNOW=(.86,.89,.92)          # light of the sky; that of the sun on level snow, in times that of the sky; what snow sends back
lum=lambda c: np.asarray(c,float)@np.array([.2126,.7152,.0722])
def ground(): a=np.array(SKY); return np.array(SNOW)*(a+SUN*lum(a)*np.array([1.06,1.,.88]))
def open_(n):
    """light on a surface that faces n, alone over sunlit snow"""
    k=(1+n[...,1:2])/2; return k*np.array(SKY)+(1-k)*ground()
def run(job,out):
    import bpy; from mathutils import Vector; t0=time.time(); size=int(job['size']); what=str(job['what']); bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene
    S.render.engine='CYCLES'; S.cycles.device='CPU'; S.cycles.use_adaptive_sampling=False; S.render.use_persistent_data=True
    up=lambda p: np.stack([p[:,0],-p[:,2],p[:,1]],1)
    def mesh(name,P,F,uv=None,N=None,mats=None,which=None):
        me=bpy.data.meshes.new(name); me.vertices.add(len(P)); me.vertices.foreach_set('co',up(P).astype(np.float32).ravel()); me.loops.add(len(F)*3); me.loops.foreach_set('vertex_index',F.astype(np.int32).ravel()); me.polygons.add(len(F)); me.polygons.foreach_set('loop_start',np.arange(0,len(F)*3,3,dtype=np.int32))
        for m in mats or (): me.materials.append(m)
        if which is not None: me.polygons.foreach_set('material_index',which.astype(np.int32))
        if uv is not None: l=me.uv_layers.new(name='uv'); q=uv[F.ravel()]; l.data.foreach_set('uv',np.stack([q[:,0],1-q[:,1]],1).astype(np.float32).ravel())
        me.update(calc_edges=True); me.validate(clean_customdata=False)
        if N is not None: me.normals_split_custom_set(up(N)[F.ravel()].astype(np.float32).tolist())
        o=bpy.data.objects.new(name,me); S.collection.objects.link(o); return o
    def mat(name): m=bpy.data.materials.new(name); m.use_nodes=True; m.node_tree.nodes.clear(); return m,m.node_tree.nodes,m.node_tree.links
    def picture(nodes,name,data=None):
        im=bpy.data.images.new(name,size,size,alpha=False,float_buffer=True); im.colorspace_settings.name='Non-Color'
        if data is not None: im.pixels.foreach_set(np.concatenate([data[::-1],np.ones((size,size,1),np.float32)],2).astype(np.float32).ravel()); im.update()
        n=nodes.new('ShaderNodeTexImage'); n.image=im; return n,im
    target=bpy.data.images.new('result',size,size,alpha=False,float_buffer=True); target.colorspace_settings.name='Non-Color'
    def aim(nodes): n=nodes.new('ShaderNodeTexImage'); n.image=target; nodes.active=n
    def read(): a=np.empty(size*size*4,np.float32); target.pixels.foreach_get(a); return a.reshape(size,size,4)[::-1,:,:3].copy()
    def bake(o,spp,**k): S.cycles.samples=spp; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o; bpy.ops.object.bake(margin=0,use_clear=True,target='IMAGE_TEXTURES',**k); return read()
    P,F,N,uv=[job[k] for k in ('P','F','N','uv')]
    if what=='bevel':
        m,n,l=mat('edges'); b=n.new('ShaderNodeBevel'); b.samples=8; b.inputs['Radius'].default_value=float(job['radius']); d=n.new('ShaderNodeBsdfDiffuse'); e=n.new('ShaderNodeOutputMaterial'); l.new(b.outputs[0],d.inputs['Normal']); l.new(d.outputs[0],e.inputs[0]); aim(n)
        q=bake(mesh('all',P,F,uv,N,[m]),10,type='NORMAL',normal_space='OBJECT')*2-1; np.savez(out,normal=np.stack([q[...,0],q[...,2],-q[...,1]],-1).astype(np.float16)); print('bevel',round(time.time()-t0),'s',flush=True); return
    mats=[]
    for k in range(3):
        m,n,l=mat(('solid','cloth','glass')[k]); e=n.new('ShaderNodeOutputMaterial'); mats.append(m)
        if k==2: last=n.new('ShaderNodeBsdfTransparent'); last.inputs[0].default_value=(.92,.95,.95,1)
        else:
            if k==0: c,im=picture(n,'colour',job['color'])
            else: c=n.new('ShaderNodeTexImage'); c.image=im
            last=d=n.new('ShaderNodeBsdfDiffuse'); l.new(c.outputs[0],d.inputs['Color'])
        # a fifth of the light goes through the white canvas of a tent
        if k==1: t=n.new('ShaderNodeBsdfTranslucent'); t.inputs['Color'].default_value=(.80,.80,.78,1); x=n.new('ShaderNodeMixShader'); x.inputs[0].default_value=.22; l.new(d.outputs[0],x.inputs[1]); l.new(t.outputs[0],x.inputs[2]); last=x
        l.new(last.outputs[0],e.inputs[0]); aim(n)
    o=mesh('all',P,F,uv,N,mats,job['thin']); m,n,l=mat('snow'); d=n.new('ShaderNodeBsdfDiffuse'); d.inputs['Color'].default_value=(*SNOW,1); e=n.new('ShaderNodeOutputMaterial'); l.new(d.outputs[0],e.inputs[0]); mesh('ground',job['gP'],job['gF'],mats=[m])
    w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; n,l=w.node_tree.nodes,w.node_tree.links; bg=n['Background']; co=n.new('ShaderNodeTexCoord'); se=n.new('ShaderNodeSeparateXYZ'); gt=n.new('ShaderNodeMath'); gt.operation='GREATER_THAN'; gt.inputs[1].default_value=0.; mx=n.new('ShaderNodeMix'); mx.data_type='RGBA'; g=ground()
    l.new(co.outputs['Generated'],se.inputs[0]); l.new(se.outputs[2],gt.inputs[0]); l.new(gt.outputs[0],mx.inputs[0]); cs=[i for i in mx.inputs if i.type=='RGBA']; cs[0].default_value=(*g,1); cs[1].default_value=(*SKY,1); l.new([q for q in mx.outputs if q.type=='RGBA'][0],bg.inputs[0]); w.cycles.sampling_method='MANUAL'; w.cycles.sample_map_resolution=64
    S.cycles.max_bounces=6; S.cycles.diffuse_bounces=5; S.cycles.sample_clamp_indirect=30.
    # the sun turns round the object: a copy may stand any way
    suns=[]; k_=12; el=math.radians(32)
    for k in range(k_):
        s=bpy.data.lights.new('sun','SUN'); s.angle=.05; s.color=(1.06,1.,.88); s.energy=SUN*lum(SKY)*math.pi/k_/math.sin(el); a=2*math.pi*(k+.5)/k_; q=bpy.data.objects.new('sun',s); q.rotation_euler=Vector((math.cos(a)*math.cos(el),math.sin(a)*math.cos(el),math.sin(el))).to_track_quat('Z','Y').to_euler(); S.collection.objects.link(q); suns.append(q)
    spp=int(job['spp'])
    for q in suns: q.hide_render=True
    a=bake(o,max(8,spp//2),type='DIFFUSE',pass_filter={'DIRECT'}); t1=time.time()-t0
    for q in suns: q.hide_render=False
    b=bake(o,spp,type='DIFFUSE',pass_filter={'INDIRECT'}); np.savez(out,light=(a+b).astype(np.float32)); print('light',round(t1),'+',round(time.time()-t0-t1),'s',flush=True)
if __name__=='__main__': run(np.load(sys.argv[1],allow_pickle=False),sys.argv[2])
