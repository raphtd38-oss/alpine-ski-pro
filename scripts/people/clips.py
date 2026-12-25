"""clips.py <folder of fbx> <out folder> <clip>… : recorded motions as arrays: turns of the bones in space and place of the pelvis, 30 images a second. Same axes as rigs.py."""
import bpy,sys,os,numpy as np
A=sys.argv[sys.argv.index('--')+1:]; src,out,names=A[0],A[1],A[2:]
C=np.array([[1,0,0],[0,0,1],[0,-1,0.]]); os.makedirs(out,exist_ok=True)
SKIP=('Eye','Jaw','Lip','Tongue','Mouth','Masseter','Caninus','Cheek','eyebrow','MNose','Nub')
for n in names:
    if os.path.exists(f'{out}/{n}.npz'): continue
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.wm.fbx_import(filepath=f'{src}/{n}.fbx')
    arm=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]; sc=bpy.context.scene; a,b=[int(round(x)) for x in bpy.data.actions[0].frame_range]; bones=[p.name for p in arm.pose.bones if not any(k in p.name for k in SKIP)]
    Q=np.empty((b-a+1,len(bones),3,3),np.float32); T=np.empty((b-a+1,len(bones),3),np.float32)
    for f in range(a,b+1):
        sc.frame_set(f); W=np.array(arm.matrix_world)
        for i,k in enumerate(bones):
            m=W@np.array(arm.pose.bones[k].matrix); r=m[:3,:3]; Q[f-a,i]=C@(r/np.linalg.norm(r,axis=0,keepdims=True)); T[f-a,i]=C@m[:3,3]
    np.savez_compressed(f'{out}/{n}.npz',bones=bones,Q=Q,T=T); print(n,b-a+1,'images',len(bones),'bones')
