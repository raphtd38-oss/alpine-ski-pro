"""rigs.py <folder of avatars> <out folder> <avatar>… : the free avatars as plain arrays. Metres, Y up, the face to +Z, the left hand at +X."""
import bpy,sys,os,numpy as np
A=sys.argv[sys.argv.index('--')+1:]; src,out,names=A[0],A[1],A[2:]
C=np.array([[1,0,0],[0,0,1],[0,-1,0.]])                       # Blender (Z up, face to -Y) -> the game
KEYS=['AK_25_JawOpen','AK_44_MouthSmileLeft','AK_45_MouthSmileRight','AK_03_BrowInnerUp','AK_04_BrowOuterUpLeft','AK_05_BrowOuterUpRight','AK_19_EyeSquintLeft','AK_20_EyeSquintRight','AK_07_CheekSquintLeft','AK_08_CheekSquintRight','AK_32_MouthFunnel','AK_38_MouthPucker','AA_VI_10_aa','AA_VI_13_O','AK_34_MouthLowerDownLeft','AK_35_MouthLowerDownRight','AK_48_MouthUpperUpLeft','AK_49_MouthUpperUpRight','AK_09_EyeBlinkLeft','AK_10_EyeBlinkRight']
os.makedirs(out,exist_ok=True)
for n in names:
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.wm.fbx_import(filepath=f'{src}/{n}/{n}_facial.fbx')
    me=[o for o in bpy.data.objects if o.type=='MESH'][0]; arm=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]; d=me.data; d.calc_loop_triangles()
    M=np.array(me.matrix_world); V=np.empty(len(d.vertices)*3); (d.shape_keys.key_blocks[0].data if d.shape_keys else d.vertices).foreach_get('co',V); V=(V.reshape(-1,3)@M[:3,:3].T+M[:3,3])@C.T
    T=np.array([t.vertices for t in d.loop_triangles]); L=np.array([t.loops for t in d.loop_triangles]); uv=np.empty(len(d.loops)*2); d.uv_layers[0].data.foreach_get('uv',uv); uv=uv.reshape(-1,2)[L]; uv[...,1]=1-uv[...,1]
    mat=np.array([t.material_index for t in d.loop_triangles]); mats=[m.name for m in d.materials]
    bones=[b.name for b in arm.data.bones]; ix={b:i for i,b in enumerate(bones)}; g={v.index:ix.get(v.name,-1) for v in me.vertex_groups}; W=np.zeros((len(V),len(bones)),np.float32)
    for v in d.vertices:
        for e in v.groups:
            if g.get(e.group,-1)>=0: W[v.index,g[e.group]]+=e.weight
    W/=np.maximum(W.sum(1,keepdims=True),1e-9); AW=np.array(arm.matrix_world); R=np.array([AW@np.array(b.matrix_local) for b in arm.data.bones]); R[:,:3,:3]/=np.linalg.norm(R[:,:3,:3],axis=1,keepdims=True); R[:,:3,:]=C@R[:,:3,:]
    par=np.array([ix[b.parent.name] if b.parent else -1 for b in arm.data.bones]); K={}
    if d.shape_keys:
        for k in KEYS:
            q=d.shape_keys.key_blocks.get(k)
            if q is None: continue
            x=np.empty(len(V)*3); q.data.foreach_get('co',x); K[k]=((x.reshape(-1,3)@M[:3,:3].T+M[:3,3])@C.T-V).astype(np.float32)
    np.savez_compressed(f'{out}/{n}.npz',V=V.astype(np.float32),F=T.astype(np.int32),uv=uv.astype(np.float32),mat=mat.astype(np.int8),mats=mats,bones=bones,parent=par,W=W,R=R.astype(np.float32),keys=list(K),K=np.array([K[k] for k in K]) if K else np.zeros((0,len(V),3)))
    h=lambda b: R[ix[b],:3,3].round(3).tolist(); print(n,'V',len(V),'top',V[:,1].max().round(3),'pelvis',h('Bip01 Pelvis'),'neck',h('Bip01 Neck'),'head',h('Bip01 Head'),'arm',h('Bip01 L UpperArm'),'hand',h('Bip01 L Hand'),'foot',h('Bip01 L Foot'),'sum0',int((W.sum(1)<.5).sum()))
