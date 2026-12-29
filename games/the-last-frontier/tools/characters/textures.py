"""Shared character textures. Camouflage, webbing, strands and emblem are original and procedural; garment shading, normals,
eyes, teeth, brows, lashes and hair come from MakeHuman CC0 packs (see docs/ASSETS.md)."""
import sys, os, glob, numpy as np
from PIL import Image, ImageFilter, ImageDraw, ImageFont
from lib import P, SYS, WORK
OUT=sys.argv[1]; os.makedirs(OUT,exist_ok=True)
def save(a,name,q=82,size=None):
    im=a if isinstance(a,Image.Image) else Image.fromarray((np.clip(a,0,1)*255).astype(np.uint8)); im=im.resize((size,size),Image.LANCZOS) if size else im; im.save(f'{OUT}/{name}.webp',quality=q,method=6); print(name,im.size,os.path.getsize(f'{OUT}/{name}.webp')//1024,'KB')
def noise(n,a,b,seed):
    """Tileable value noise."""
    g=np.random.default_rng(seed).random((b,a)).astype(np.float32); g=np.pad(g,2,mode='wrap'); k=4; im=Image.fromarray(g,'F').resize((round((a+4)*n/a),round((b+4)*n/b)),Image.BICUBIC); x,y=round(2*n/a),round(2*n/b); return np.asarray(im)[y:y+n,x:x+n]
def step(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def camo(pal,seed):
    n=1024; f=lambda s:noise(n,11,19,s)+.42*noise(n,29,47,s+1)+.17*noise(n,83,121,s+2); img=np.ones((n,n,3),np.float32)*np.array(pal[0])/255
    for i,(col,cov) in enumerate(zip(pal[1:],(.36,.33,.28,.12))):
        v=f(seed+i*10); t=np.quantile(v,1-cov); img=np.where(0,0,img)*(1-(m:=step(t-.012,t+.012,v)[...,None]))+np.array(col)/255*m
    return img
CAMO=dict(highland=[(92,91,68),(108,101,77),(76,65,50),(58,63,47),(43,44,36)],forest=[(66,75,51),(84,88,62),(58,50,38),(43,53,38),(32,36,29)],arid=[(138,123,96),(154,141,114),(114,97,74),(100,94,72),(82,71,57)],slate=[(92,97,97),(110,114,112),(74,79,81),(60,65,68),(46,50,53)])
for i,(k,p) in enumerate(CAMO.items()): save(camo(p,40+i*50),f'camo_{k}',80)
D=SYS+'clothes/male_casualsuit01/male_casualsuit01_'; g=lambda f:np.asarray(Image.open(f).convert('RGB')).astype(np.float32)/255
dif=g(D+'diffuse.png'); ao=g(D+'ao.png')[...,0]; l=dif.mean(2); bl=lambda a,r:np.asarray(Image.fromarray((np.clip(a,0,1)*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(np.float32)/255
fold=bl(l,2.5)/np.maximum(bl(l,38),.04); sh=np.clip(ao**.8*np.clip(.5+.5*fold,.55,1.2)*.86,0,1); save(np.repeat(sh[...,None],3,2),'uniform_shade',80,1024)
nm=Image.open(D+'normal.png').convert('RGB'); a=np.asarray(nm).astype(np.float32)/255; bad=(a[...,2]<.35)|(a[...,1]>.85); a[bad]=(.5,.5,1); a[:110,:560]=(.5,.5,1); save(a,'uniform_n',88,1024)
# webbing: RG = normal, B = albedo variation
n=256; y,x=np.mgrid[0:n,0:n]/n*2*np.pi; k=20; w=np.sin(x*k)*.5+.5; h=np.where((np.floor(x/np.pi*k)+np.floor(y/np.pi*k))%2>0,np.abs(np.sin(x*k)),np.abs(np.sin(y*k)))**.7; gx=(np.roll(h,-1,1)-np.roll(h,1,1))*.55; gy=(np.roll(h,-1,0)-np.roll(h,1,0))*.55; al=.72+.28*h+(noise(n,40,40,3)-.5)*.18; save(np.stack([.5-gx,.5+gy,al],2),'weave',88)
dirt=np.clip(noise(512,5,5,1)*.5+noise(512,17,17,2)*.3+noise(512,60,60,3)*.2,0,1); save(np.repeat(dirt[...,None],3,2),'dirt',70)
save(Image.open(WORK+'strands.png'),'strands',80); save(Image.open(SYS+'eyes/materials/brown_eye.png').convert('RGB'),'eye',88,512); save(Image.open(SYS+'teeth/teeth_base/teeth.png').convert('RGB'),'teeth',80,512)
for i in ('009','011','012'): save(Image.open(SYS+f'eyebrows/eyebrow{i}/eyebrow{i}.png').convert('RGBA'),f'brow_{i}',85,512)
for i in ('01','04'): save(Image.open(SYS+f'eyelashes/eyelashes{i}/eyelashes{i}.png').convert('RGBA'),f'lash_{i}',85,256)
from people import PEOPLE, HAIR
for h in ('short02','short04'): save(Image.open(max([f for f in glob.glob(SYS+f'hair/{h}/*.png')],key=os.path.getsize)).convert('RGBA'),f'hair_{h}',82,1024)
save(Image.open(max(glob.glob(P+os.path.dirname(HAIR['bun'])+'/*.png'),key=os.path.getsize)).convert('RGBA'),'hair_bun',82,1024)
b=np.asarray(Image.open(SYS+'clothes/shoes03/shoes03_diffuse.png').convert('RGB')).astype(np.float32).mean(2)/255; save(np.repeat(np.clip(.30+b*2.6,0,1)[...,None],3,2),'boots',82,512)
# fictional task force emblem: a ridge line under a lantern star
im=Image.new('RGB',(512,512),(66,66,45)); d=ImageDraw.Draw(im); d.rounded_rectangle([14,14,498,498],36,outline=(30,31,24),width=14); d.polygon([(60,372),(190,190),(244,268),(306,150),(452,372)],fill=(34,37,28)); d.polygon([(306,150),(342,205),(312,226),(286,196)],fill=(140,132,100)); d.polygon([(190,190),(214,226),(190,236),(170,219)],fill=(140,132,100)); d.line([(60,396),(452,396)],fill=(140,132,100),width=9)
for i in range(8): r=30 if i%2==0 else 9; a_=i*np.pi/4; d.line([(140,108),(140+r*np.cos(a_),108+r*np.sin(a_))],fill=(150,120,62),width=6)
fo=glob.glob('/usr/share/fonts/**/*Bold.ttf',recursive=True); d.text((256,444),'VAJRADHAR',font=ImageFont.truetype(fo[0],46) if fo else None,fill=(140,132,100),anchor='mm'); a=np.asarray(im).astype(np.float32)/255; a*=np.tile(.86+.14*np.abs(np.sin(np.arange(512)/512*np.pi*110)),(512,1))[...,None]; save(a,'patch',84,256)
