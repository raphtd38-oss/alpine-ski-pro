"""cytex.py : the finished materials of the racer in Blender, for the pictures of the workshop only."""
import bpy, numpy as np, cy
def texmat(name,color,normal=None,orm=None,rough=.5,metal=0.,coat=0.,sheen=0.):
    m=bpy.data.materials.new(name); m.use_nodes=True; t=m.node_tree; b=t.nodes['Principled BSDF']; b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    def im(f,cs): n=t.nodes.new('ShaderNodeTexImage'); n.image=bpy.data.images.load(f,check_existing=True); n.image.colorspace_settings.name=cs; return n
    c=im(color,'sRGB'); t.links.new(c.outputs[0],b.inputs['Base Color'])
    if normal: q=im(normal,'Non-Color'); nm=t.nodes.new('ShaderNodeNormalMap'); t.links.new(q.outputs[0],nm.inputs['Color']); t.links.new(nm.outputs[0],b.inputs['Normal'])
    if orm: o=im(orm,'Non-Color'); s=t.nodes.new('ShaderNodeSeparateColor'); t.links.new(o.outputs[0],s.inputs[0]); t.links.new(s.outputs[1],b.inputs['Roughness']); t.links.new(s.outputs[2],b.inputs['Metallic'])
    b.inputs['Coat Weight'].default_value=coat; b.inputs['Sheen Weight'].default_value=sheen; return m
def uvs(o,F,uv):
    """uv: (faces,3,2) with v down, or per vertex"""
    c=uv if uv.ndim==3 else uv[F]; l=o.data.uv_layers.new(name='UVMap'); q=c.reshape(-1,2).copy(); q[:,1]=1-q[:,1]; l.data.foreach_set('uv',q.astype(np.float32).ravel())
