"""Builds one person: extracts, repacks UVs, computes expression morphs, binds to the mocap skeleton, grows hair cards."""
from faces import *; from bind import *; import re
from PIL import ImageFilter, ImageDraw
UNITS=['eyeBlink','eyeSquint','eyeWide','eyeLookUp','eyeLookDown','browDown','browOuterUp','browInnerUp','cheekSquint','cheekPuff','noseSneer','jawOpen','mouthSmile','mouthFrown','mouthPress','mouthStretch','mouthFunnel','mouthPucker','mouthUpperUp','mouthLowerDown','mouthRollLower','mouthShrugUpper']
FU=P+'faceunits01/targets/faceunits/'
# source rect in MakeHuman UV space (y down) -> destination in the 0..1 face/hand atlas
REG=[((.630,.170,1.0,.870),(0,0,.5286,1.0)),((.355,.795,.770,.995),(.5386,0,.9950,.22)),((.235,.015,.530,.205),(.5386,.24,.9950,.5339)),((0,.355,.160,.465),(.5386,.55,.74,.6885)),((.750,.855,.935,.995),(.5386,.70,.7735,.8778)),((0,.120,.13,.215),(.78,.55,.92,.6523)),((.63,.120,.77,.215),(.78,.70,.93,.8018))]
def region(uv,arm=False):
    y=1-uv[1]
    for i in (1,5,6) if arm else (3,4,2,0):
        a=REG[i][0]
        if a[0]<=uv[0]<=a[2] and a[1]<=y<=a[3]: return i
    return None
def remap(uv,i):
    a,b=REG[i]; return (b[0]+(uv[0]-a[0])/(a[2]-a[0])*(b[2]-b[0]), b[1]+((1-uv[1])-a[1])/(a[3]-a[1])*(b[3]-b[1]))
def atlas(img,size=2048):
    im=Image.open(img).convert('RGB'); out=Image.new('RGB',(size,size),im.getpixel((900,700))); s=im.width
    for a,b in REG:
        c=im.crop(tuple(int(v*s) for v in a)); w,h=round((b[2]-b[0])*size),round((b[3]-b[1])*size); out.paste(c.resize((w,h),Image.LANCZOS),(round(b[0]*size),round(b[1]*size)))
    return out
def arrays(o,nmax=None):
    me=o.data; ks=me.shape_keys
    if ks: o.shape_key_add(name='_mix',from_mix=True); co=np.array([k.co for k in ks.key_blocks['_mix'].data]); o.shape_key_remove(ks.key_blocks['_mix'])
    else: co=np.array([v.co for v in me.vertices])
    gi={g.index:INV[g.name] for g in o.vertex_groups if g.name in INV}; names=list(MAP); idx={n:i for i,n in enumerate(names)}; W=np.zeros((len(co),len(names)))
    for v in me.vertices:
        for g in v.groups:
            if g.group in gi: W[v.index,idx[gi[g.group]]]+=g.weight
    s=W.sum(1); W[s==0,idx['b_Head']]=1; W/=W.sum(1,keepdims=True)
    uv=me.uv_layers[0].data; polys=[(tuple(p.vertices),[tuple(uv[l].uv) for l in p.loop_indices]) for p in me.polygons]
    return bl2g(co),W,polys
def compact(V,A,polys,uvf=lambda u,i:u):
    """Splits vertices on UV seams. A: dict of per-vertex arrays."""
    key={};src=[];uvs=[];tri=[]
    for vs,us in polys:
        ids=[]
        for v,u in zip(vs,us):
            k=(v,round(u[0],5),round(u[1],5))
            if k not in key: key[k]=len(src); src.append(v); uvs.append(u)
            ids.append(key[k])
        for i in range(1,len(ids)-1): tri.append((ids[0],ids[i],ids[i+1]))
    src=np.array(src); return dict(V=V[src],uv=np.array(uvs),tri=np.array(tri),src=src,**{k:(a[:,src] if k=='morph' else a[src]) for k,a in A.items()})
def vnormals(V,polys):
    N=np.zeros_like(V)
    for vs,_ in polys:
        for i in range(1,len(vs)-1): n=np.cross(V[vs[i]]-V[vs[0]],V[vs[i+1]]-V[vs[0]]); N[list((vs[0],vs[i],vs[i+1]))]+=n
    return N/np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-12)
CL={'uniform':SYS+'clothes/male_casualsuit01/male_casualsuit01.mhclo','boots':SYS+'clothes/shoes03/shoes03.mhclo'}
def build(id,clothes=CL):
    p=PEOPLE[id]; g='f' if p['macro']['gender']<.5 else 'm'; o=make(id,clothes); rig=o['rig']
    J={INV[b.name]:bl2g(b.head_local) for b in rig.data.bones if b.name in INV}
    N,D,Rw=solve(J,g); names=list(MAP); R={}
    Vb,Wb,Pb=arrays(o['body'])
    base={}
    for u in UNITS:
        d=np.zeros_like(Vb)
        for sfx in ('Left','Right',''):
            f=FU+u+sfx+'.target'
            if os.path.exists(f): i,x=target(f); d[i]+=x
        base[u]=d
    M=np.stack([base[u] for u in UNITS])
    head=J['b_Head']; eyes={}
    for k in ('body','eyes','brows','lashes','teeth','hair','uniform','boots','extra'):
        if k not in o: continue
        V,W,Q=(Vb,Wb,Pb) if k=='body' else arrays(o[k]); m=None
        if k in('brows','lashes','teeth'): I,w=mhclo(o[k]['mhclo']); m=np.einsum('kviC,vi->kvC',M[:,I],w)
        if k in('brows','lashes','teeth','hair','eyes'): W=np.zeros_like(W); W[:,names.index('b_Head')]=1
        if k=='body': m=M
        if k=='eyes':
            for s,sg in (('L',1),('R',-1)): e=V[V[:,0]*sg>0]; eyes[s]=(e.max(0)+e.min(0))/2
        V2,A=lbs(V,W,names,J,N,D)
        if m is not None: m=np.einsum('vij,kvj->kvi',A,m)
        R[k]=dict(V=V2,W=W,Q=Q,morph=m)
    R['body']['Q']=[q for q in R['body']['Q'] if max(q[0])<13380]
    gy=R['boots']['V'][:,1].min() if 'boots' in R else R['body']['V'][:,1].min()
    for r in R.values(): r['V'][:,1]-=gy
    for n in N: N[n][1]-=gy
    k=p['tall']/R['body']['V'][:,1].max()
    for r in R.values():
        r['V']*=k
        if r['morph'] is not None: r['morph']=r['morph']*k
    for n in N: N[n]=N[n]*k
    Dh=D['b_Head']; off=N['b_Head']/k-Dh@J['b_Head']; eyes={q:(Dh@v+off)*k for q,v in eyes.items()}
    o['eyes3d']=eyes
    return o,R,N,Rw,names,g,p,eyes
def smooth(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def facemask(size=1024):
    """R beard area, G moustache area, B scalp. Drawn in MakeHuman UV space (face up = -x), then packed like the skin."""
    n=2048; k=n/1000; L=[]
    def poly(ps,blur,cut=()):
        im=Image.new('L',(n,n)); d=ImageDraw.Draw(im); d.polygon([(x*k,y*k) for x,y in ps],fill=255)
        for (x0,y0,x1,y1) in cut: d.ellipse([x0*k,y0*k,x1*k,y1*k],fill=0)
        return im.filter(ImageFilter.GaussianBlur(blur*k))
    mir=lambda ps:ps+[(x,1032-y) for x,y in ps[::-1]]
    lips=[(901,494,921,538)]
    beard=poly(mir([(897,516),(894,500),(897,488),(906,478),(903,463),(890,440),(872,418),(845,399),(822,392),(815,384),(838,381),(866,388),(884,392),(905,398),(930,420),(955,455),(968,490),(972,516)]),5,lips)
    mous=poly(mir([(889,516),(889,503),(893,492),(903,484),(913,481),(914,486),(905,493),(901,504),(901,516)]),1.6)
    scalp=poly(mir([(765,516),(766,480),(772,455),(790,430),(805,405),(822,392),(838,381),(850,352),(872,338),(888,300),(893,255),(893,190),(640,150),(600,340),(690,516)]),5)
    ims=[]
    for im in (beard,mous,scalp): im.convert('RGB').save(WORK+'_t.png'); ims.append(atlas(WORK+'_t.png',size).convert('L'))
    return ims
HB=list(MAP).index('b_Head'); EYE=[0] # eye height of the person being built
def cards(R,density,length,width,count,seed,grain,lift=.35,mask=None,curl=0,pick_mask=None):
    """Grows alpha strand cards on the head where the mask says hair grows. Follows expressions through its root triangle."""
    b=R['body']; rng=np.random.default_rng(seed); V=b['V']; T=[];U=[]
    for vs,us in b['Q']:
        if b['W'][vs[0],HB]<.4 or region(np.mean(us,0))!=0: continue
        us=[remap(u,0) for u in us]
        for i in range(1,len(vs)-1): T.append((vs[0],vs[i],vs[i+1])); U.append((us[0],us[i],us[i+1]))
    T=np.array(T);U=np.array(U); m=np.asarray(mask).astype(float)/255; c=U.mean(1); s=m.shape[0]; dm=m[np.clip((c[:,1]*s).astype(int),0,s-1),np.clip((c[:,0]*s).astype(int),0,s-1)]
    A=np.linalg.norm(np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]]),axis=1)/2*dm; A=A/A.sum(); pick=rng.choice(len(T),count,p=A); r1,r2=np.sqrt(rng.random(count)),rng.random(count); bc=np.stack([1-r1,r1*(1-r2),r1*r2],1)
    N=vnormals(V,b['Q']); pos=np.einsum('cij,ci->cj',V[T[pick]],bc); nr=np.einsum('cij,ci->cj',N[T[pick]],bc); uu=np.einsum('cij,ci->cj',U[pick],bc)
    dens=m[np.clip((uu[:,1]*s).astype(int),0,s-1),np.clip((uu[:,0]*s).astype(int),0,s-1)]; E=np.abs(V[b['W'][:,HB]>.5,0]).max();
    ear=(np.abs(pos[:,0])>E-.021)&(pos[:,1]<EYE[0]+.046); ok=(dens>rng.random(count)*.6+.12)&~ear; pos,nr,pick,bc=pos[ok],nr[ok],pick[ok],bc[ok]; n=len(pos)
    d=grain(pos)+rng.normal(0,.22,(n,3)); d-=nr*np.einsum('ij,ij->i',d,nr)[:,None]; d/=np.linalg.norm(d,axis=1,keepdims=True); side=np.cross(nr,d)
    ln=(length(pos) if callable(length) else length)*rng.uniform(.7,1.25,n); ln=ln[:,None]; w=width*rng.uniform(.7,1.2,n)[:,None]
    root=pos-nr*.0006; mid=root+(d*(1-lift*.6)+nr*lift)*ln*.55; tip=mid+(d-nr*(lift*.35+curl))*ln*.5
    P_=np.stack([root-side*w/2,root+side*w/2,mid-side*w/2,mid+side*w/2,tip-side*w*.35,tip+side*w*.35],1).reshape(-1,3)
    col=rng.integers(0,4,n)[:,None]*.25; uv=np.stack([np.stack([col[:,0]+a*.25,np.full(n,v)],1) for v in (0,.55,1) for a in (.02,.98)],1).reshape(-1,2)
    tri=(np.arange(n)[:,None,None]*6+np.array([[0,1,3],[0,3,2],[2,3,5],[2,5,4]])[None]).reshape(-1,3)
    nn=np.repeat(nr*.85+d*.15,6,0); nn/=np.linalg.norm(nn,axis=1,keepdims=True)
    mo=np.einsum('kcij,ci->kcj',b['morph'][:,T[pick]],bc); W=np.zeros((n*6,b['W'].shape[1])); W[:,list(MAP).index('b_Head')]=1
    return dict(V=P_,uv=uv,tri=tri,N=nn,W=W,morph=np.repeat(mo,6,1))
def strands(path,size=512):
    rng=np.random.default_rng(3); im=Image.new('LA',(size,size),(150,0)); a=np.zeros((size,size),np.float32); l=np.zeros((size,size),np.float32)+.6
    for c in range(4):
        x0=c*size//4
        for _ in range(46):
            u=rng.uniform(.06,.94); w=rng.uniform(.8,2.0); bend=rng.normal(0,.07); top=rng.uniform(.55,1); br=rng.uniform(.4,1)
            for y in range(int(top*size)):
                t=y/size; x=x0+(u+(0.5-u)*.35*t*t+bend*t*t)*size/4; ww=w*(1-.75*(t/top)**2)
                for xi in range(int(x-ww-1),int(x+ww+2)):
                    if x0+2<=xi<x0+size//4-2:
                        k=np.clip(ww+.5-abs(xi-x),0,1)
                        if k>a[y,xi]*.6: l[y,xi]=l[y,xi]*(1-k)+br*k
                        a[y,xi]=max(a[y,xi],k)
    Image.merge('RGBA',[Image.fromarray((l*255).astype(np.uint8))]*3+[Image.fromarray((a*255).astype(np.uint8))]).save(path)
