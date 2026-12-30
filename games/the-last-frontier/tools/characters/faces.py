from lib import *; import glob
from people import *; from PIL import Image
S=WORK
def make(id,clothes=()):
    p=PEOPLE[id]; H,T=svc(); m=T.get_default_macro_info_dict(); m.update(p['macro']); m['race']=p['race']
    b=H.create_human(macro_detail_dict=m)
    for t,w in p['t'].items(): T.load_target(b,MH+'/mpfb/data/targets/'+t+'.target.gz',weight=w)
    r=H.add_builtin_rig(b,'game_engine')
    A={'eyes':SYS+'eyes/high-poly/high-poly.mhclo','brows':SYS+f"eyebrows/{p['brow']}/{p['brow']}.mhclo",'lashes':SYS+'eyelashes/eyelashes0%d/eyelashes0%d.mhclo'%((1,1) if p['macro']['gender']>.5 else (4,4)),'teeth':SYS+'teeth/teeth_base/teeth_base.mhclo'}
    if p['hair']: A['hair']=glob.glob(P+HAIR[p['hair']])[0] if p['hair'] in HAIR else SYS+f"hair/{p['hair']}/{p['hair']}.mhclo"
    A.update(clothes); kind=dict(eyes='Eyes',brows='Eyebrows',lashes='Eyelashes',teeth='Teeth',hair='Hair'); out={'body':b,'rig':r}
    for k,f in A.items():
        before=set(bpy.data.objects); H.add_mhclo_asset(f,b,asset_type=kind.get(k,'Clothes'),subdiv_levels=0); out[k]=[o for o in bpy.data.objects if o not in before and o.type=='MESH'][0]; out[k]['mhclo']=f
    return out
def p_grey(id): return PEOPLE[id].get('grey',0)
def skin(id):
    p=PEOPLE[id]; f=max([x for x in glob.glob(P+(p['skin'] if p['skin'].startswith('skins') else p['skin'])+'/*.png')],key=os.path.getsize)
    a=np.asarray(Image.open(f).convert('RGB')).astype(np.float32)/255; m=a[200:1000,900:1024].reshape(-1,3).mean(0) # chest average
    g=np.clip(a/m,.02,3)**p['con']; 
    lin=np.array(p['tone'])*( m if id=='nandita' else 1)
    a=np.clip(g*lin,0,1); o=WORK+f'{id}_skin_raw.png'; Image.fromarray((a*255).astype(np.uint8)).save(o,compress_level=1); return o
def mat(o,img,rough=.55,alpha=False,tint=None):
    m=bpy.data.materials.new('m'); m.use_nodes=True; n=m.node_tree.nodes; l=m.node_tree.links; bs=n['Principled BSDF']; t=n.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(img); bs.inputs['Roughness'].default_value=rough
    c=t.outputs[0]
    if tint: x=n.new('ShaderNodeMix'); x.data_type='RGBA'; x.blend_type='MULTIPLY'; x.inputs[0].default_value=1; x.inputs[7].default_value=(*tint,1); l.new(c,x.inputs[6]); c=x.outputs[2]
    l.new(c,bs.inputs['Base Color']); 
    if alpha: l.new(t.outputs[1],bs.inputs['Alpha'])
    o.data.materials.clear(); o.data.materials.append(m); return bs
if __name__=='__main__':
    for id in sys.argv[1:]:
        init(); o=make(id); bs=mat(o['body'],skin(id),.5); bs.inputs['Subsurface Weight'].default_value=.12; bs.inputs['Subsurface Radius'].default_value=(.01,.004,.002)
        for x in o['body'].modifiers: pass
        z=max(v.co.z for v in o['body'].data.vertices); o['body'].select_set(False)
        for k in ('hair','brows'):
            if k in o:
                for s in o[k].material_slots: 
                    im=[n for n in s.material.node_tree.nodes if n.type=='TEX_IMAGE'][0].image.filepath
                mat(o[k],bpy.path.abspath(im),.6,True,(.16,.13,.11) if k=='hair' and p_grey(id)<.5 else (.4,.35,.3))
        setup_render(16,(420,520)); h=o['rig'].data.bones['head'].head_local
        shot(S+f'f_{id}_a.png',(0,-.03,h.z+.10),.95,28,2,85); shot(S+f'f_{id}_b.png',(0,-.03,h.z+.10),.95,0,0,85)
