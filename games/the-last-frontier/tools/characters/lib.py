import os, sys, math, numpy as np
try:
    import bpy, addon_utils
    from mathutils import Vector, Matrix, Quaternion
except ImportError: pass # texture baking does not need Blender
# offline sources: see docs/ASSET_PIPELINE.md
MH=os.environ.get('MH_DIR','/home/user/mh')
P=MH+'/packs/'
WORK=os.environ.get('CHAR_WORK',MH+'/out')+'/'
SYS=P+'makehuman_system_assets/'
def init():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    addon_utils.enable('bl_ext.user_default.mpfb',default_set=True)
def svc():
    from bl_ext.user_default.mpfb.services import HumanService, TargetService
    return HumanService, TargetService
def setup_render(samples=24,res=(500,700)):
    s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.samples=samples; s.cycles.use_denoising=True; s.cycles.device='CPU'
    s.render.resolution_x,s.render.resolution_y=res; s.view_settings.view_transform='AgX' 
    w=bpy.data.worlds.new('w'); s.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.45,.55,.7,1); w.node_tree.nodes['Background'].inputs[1].default_value=.6
    for n,rot,e,c in (('sun',(math.radians(55),0,math.radians(35)),3.2,(1,.9,.78)),('rim',(math.radians(60),0,math.radians(200)),1.5,(.8,.9,1))):
        l=bpy.data.lights.new(n,'SUN'); l.energy=e; l.color=c; l.angle=.1; o=bpy.data.objects.new(n,l); o.rotation_euler=rot; s.collection.objects.link(o)
def shot(path,target,dist,az=0,el=0,lens=70):
    s=bpy.context.scene; c=bpy.data.objects.get('cam') or bpy.data.objects.new('cam',bpy.data.cameras.new('cam'))
    if c.name not in s.collection.objects: s.collection.objects.link(c)
    c.data.lens=lens; t=Vector(target); a=math.radians(az); e=math.radians(el)
    c.location=t+Vector((math.sin(a)*math.cos(e),-math.cos(a)*math.cos(e),math.sin(e)))*dist
    c.rotation_euler=(t-c.location).to_track_quat('-Z','Y').to_euler(); s.camera=c; s.render.filepath=path; bpy.ops.render.render(write_still=True)
