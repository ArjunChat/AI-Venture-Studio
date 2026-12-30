"""Parametric field equipment, fitted by ray casts to each person's own body in bind pose. Original designs, no real insignia.
Vertex colour: R = ambient occlusion, G = surface (0 webbing, .25 camouflage cloth, .5 rubber/polymer, .75 metal, 1 wool), B = shade."""
import numpy as np, math
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from bind import MAP
NAMES=list(MAP); WEB,CAMO,LEATHER,POLY,METAL,WOOL=0,.25,.375,.5,.75,1.
U=lambda v:np.asarray(v,float)/max(np.linalg.norm(v),1e-9)
class Mesh:
    def __init__(s): s.V=[];s.T=[];s.uv=[];s.C=[];s.W=[];s.n=0
    def add(s,V,T,uv,mat,shade,W):
        V=np.asarray(V,float); k=len(V); s.V.append(V); s.T.append(np.asarray(T,int)+s.n); s.uv.append(np.asarray(uv,float)); s.C.append(np.tile([1,mat,shade],(k,1)).astype(float)); s.W.append(np.broadcast_to(W,(k,len(NAMES))).copy()); s.n+=k
    def out(s):
        V=np.concatenate(s.V);T=np.concatenate(s.T); N=np.zeros_like(V); f=np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]])
        for i in range(3): np.add.at(N,T[:,i],f)
        # weld normals of coincident vertices so rounded shapes stay smooth
        _,inv=np.unique(np.round(V*5000).astype(int),axis=0,return_inverse=True); inv=inv.ravel(); G=np.zeros((inv.max()+1,3)); np.add.at(G,inv,N); fl=np.linalg.norm(f,axis=1)>0; N=G[inv]; N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-12)
        return dict(V=V,tri=T[fl],uv=np.concatenate(s.uv),color=np.concatenate(s.C),W=np.concatenate(s.W),N=N)
def grid_tris(n,m,flip=False,wrap=False):
    T=[]
    for i in range(n-1):
        for j in range(m if wrap else m-1):
            a,b,c,d=i*m+j,i*m+(j+1)%m,(i+1)*m+j,(i+1)*m+(j+1)%m; T+= [(a,c,b),(b,c,d)] if flip else [(a,b,c),(b,d,c)]
    return T
class Fit:
    def __init__(s,R,N,eyes):
        s.R,s.N,s.eyes=R,N,eyes; u=R['uniform']; b=R['body']; ar=[i for i,n in enumerate(NAMES) if any(k in n for k in('Arm','Forearm','Hand','Finger'))]
        tris=lambda r,ok:[(vs[0],vs[i],vs[i+1]) for vs,_ in r['Q'] if all(ok[v] for v in vs) for i in range(1,len(vs)-1)]
        bv=lambda V,t:BVHTree.FromPolygons([Vector(x) for x in V],t)
        s.torso=bv(u['V'],tris(u,u['W'][:,ar].sum(1)<.55)); s.all=bv(u['V'],tris(u,np.ones(len(u['V']),bool))); s.body=bv(b['V'],tris(b,np.ones(len(b['V']),bool)))
        hw=b['W'][:,NAMES.index('b_Head')]; s.headv=b['V'][hw>.5]; s.head=bv(b['V'],tris(b,hw>.3)); s.uW=u['W']; s.uKD=__import__('scipy.spatial',fromlist=['x']).cKDTree(u['V']); s.bKD=__import__('scipy.spatial',fromlist=['x']).cKDTree(b['V']); s.bW=b['W']
        s.T=N['b_LUpperArm'][1]; s.zc=.5*(N['b_Spine2'][2]+N['b_Spine1'][2]); s.bone={n:np.eye(len(NAMES))[i] for i,n in enumerate(NAMES)}
        t=np.array([s.bone[n]>0 for n in ('b_Pelvis','b_Spine','b_Spine1','b_Spine2','b_LClavicle','b_RClavicle')]).any(0); s.tm=t.astype(float)
    def cast(s,tree,c,d,far=1.2):
        d=U(d); h=tree.ray_cast(Vector(np.asarray(c)+d*far),Vector(-d),far*1.05); return None if h[0] is None else far-h[3]
    def w_torso(s,P,k=6,soft=.6):
        dd,i=s.uKD.query(np.atleast_2d(P),k=k); w=(s.uW[i]/(dd[...,None]+.004)).sum(1)*s.tm; c=[NAMES.index('b_LClavicle'),NAMES.index('b_RClavicle')]; w[:,c]*=soft; return w/np.maximum(w.sum(1,keepdims=True),1e-9)
    def w_body(s,P,k=5):
        dd,i=s.bKD.query(np.atleast_2d(P),k=k); w=(s.bW[i]/(dd[...,None]+.003)).sum(1); return w/w.sum(1,keepdims=True)
    def ring(s,th,y,tree=None,zc=None):
        c=(0,y,s.zc if zc is None else zc); r=s.cast(tree or s.torso,c,(math.sin(th),0,math.cos(th))); return .12 if r is None else r
def blur(A,k,wrap=False):
    for _ in range(k):
        P=np.pad(A,((1,1),(0,0)),mode='edge'); A=(P[:-2]+2*P[1:-1]+P[2:])/4; P=np.pad(A,((0,0),(1,1)),mode='wrap' if wrap else 'edge'); A=(P[:,:-2]+2*P[:,1:-1]+P[:,2:])/4
    return A
def slab(m,P,D,th,mat,shade,W,r=.006,wrap=False,back=True):
    """P (n,m,3) base surface, D outward directions, th thickness; soft rounded rim."""
    n,k,_=P.shape; du=np.linalg.norm(np.diff(P,axis=1,append=P[:,-1:]),axis=2).cumsum(1); dv=np.linalg.norm(np.diff(P,axis=0,append=P[-1:]),axis=2).cumsum(0)
    eu=np.minimum(np.roll(du,1,1)*(np.arange(k)>0),du[:,-1:]-np.roll(du,1,1)*(np.arange(k)>0)) if not wrap else np.full((n,k),9.); ev=np.minimum(np.roll(dv,1,0)*(np.arange(n)>0)[:,None],dv[-1:]-np.roll(dv,1,0)*(np.arange(n)>0)[:,None])
    e=np.clip(np.minimum(eu,ev)/r,0,1); prof=np.sqrt(np.clip(1-(1-e)**2,0,1)); O=P+D*(th*prof)[...,None]; uv=np.stack([du,dv],-1).reshape(-1,2)
    A=np.cross(P[0,min(1,k-1)]-P[0,0],P[min(1,n-1),0]-P[0,0])@D[0,0]<0
    m.add(O.reshape(-1,3),grid_tris(n,k,A,wrap),uv,mat,shade,W.reshape(-1,W.shape[-1]) if W.ndim>1 else W)
def panel(f,m,x0,x1,y0,y1,off,th,mat=WEB,shade=.5,front=True,nx=11,ny=11,flat=.55,smooth=5,r=.008,taper=0,rmin=None):
    """Panel wrapped round the torso. x in metres of arc measured from the centre line."""
    ys=np.linspace(y1,y0,ny); s0=0 if front else math.pi; R0=.13; Rr=np.zeros((ny,nx)); X=np.linspace(x0,x1,nx)
    for i,y in enumerate(ys):
        for j,x in enumerate(X): Rr[i,j]=f.ring(s0+(x if front else -x)/R0,y)
    Rr=blur(Rr,smooth); P=np.zeros((ny,nx,3)); D=np.zeros((ny,nx,3))
    for i,y in enumerate(ys):
        tk=1-taper*max(0,1-i/(ny*.45))
        for j,x in enumerate(X):
            a=s0+(x*tk if front else -x*tk)/R0; P[i,j]=(math.sin(a)*Rr[i,j],y,f.zc+math.cos(a)*Rr[i,j]); D[i,j]=(math.sin(a),0,math.cos(a))
    if flat: # plates resist bending: pull towards the best-fitting smooth sheet
        z=P[...,2]; q=np.stack([np.ones(z.size),P[...,0].ravel()**2,P[...,1].ravel(),P[...,1].ravel()**2],1); c,*_=np.linalg.lstsq(q,z.ravel(),rcond=None); fit=(q@c).reshape(z.shape); sg=1 if front else -1; lift=np.max(sg*(z-fit)); P[...,2]=z*(1-flat)+(fit+sg*lift*.75)*flat; D=D*(1-flat)+np.array([0,0,sg])*flat; D/=np.linalg.norm(D,axis=2,keepdims=True)
    P=P+D*off; W=f.w_torso(P.reshape(-1,3)); slab(m,P,D,th,mat,shade,W,r); return P+D*th,D
def rbox(m,c,right,up,w,h,d,mat,shade,W,r=.008,bulge=.0,seg=3,taper=0,uvs=1):
    """Rounded, slightly pillowed box. c is the centre of the face touching the body, outward = right x up."""
    right,up=U(right),U(up); out=U(np.cross(right,up)); up=np.cross(out,right); L=np.array([w,h,d])/2; r=min(r,min(L)*.98)
    for ax in range(3):
        for sg in(-1,1):
            if ax==2 and sg<0: continue
            a,b=(ax+1)%3,(ax+2)%3; g=lambda i:np.concatenate([[-L[i]],np.linspace(-L[i]+r*.35,L[i]-r*.35,seg+2),[L[i]]]); A,B=np.meshgrid(g(a),g(b),indexing='ij'); Q=np.zeros(A.shape+(3,)); Q[...,ax]=sg*L[ax]; Q[...,a]=A; Q[...,b]=B
            C=np.clip(Q,-(L-r),L-r); v=Q-C; n=np.linalg.norm(v,axis=-1,keepdims=True); q=C+v/np.maximum(n,1e-9)*r; e=(1-(q[...,0]/L[0])**2)*(1-(q[...,1]/L[1])**2); q[...,2]+=np.where(q[...,2]>0,bulge*np.clip(e,0,1),0); tt=1-taper*(q[...,2]/L[2]*.5+.5); q[...,0]*=tt
            X=np.asarray(c)+q[...,0:1]*right+q[...,1:2]*up+(q[...,2:3]+L[2])*out; k=Q.shape[1]; m.add(X.reshape(-1,3),grid_tris(Q.shape[0],k),np.stack([A,B],-1).reshape(-1,2)*uvs,mat,shade,W)
def tube(m,pts,rad,mat,shade,W,seg=8,cap=True):
    pts=np.asarray(pts,float); n=len(pts); rad=np.broadcast_to(rad,n); t=np.gradient(pts,axis=0); t/=np.linalg.norm(t,axis=1,keepdims=True); ref=np.array([0,1,0]) if abs(t[0][1])<.9 else np.array([1,0,0]); P=[]
    s=U(np.cross(t[0],ref))
    for i in range(n):
        s=U(s-t[i]*(s@t[i])); b=np.cross(t[i],s); P+= [pts[i]+rad[i]*(math.cos(a)*s+math.sin(a)*b) for a in np.linspace(0,2*math.pi,seg,endpoint=False)]
    uv=[(j/seg*.1,i*.02) for i in range(n) for j in range(seg)]; W=np.asarray(W); m.add(P,grid_tris(n,seg,False,True),uv,mat,shade,np.repeat(W,seg,0) if W.ndim>1 else W)
    if cap:
        for i,fl in((0,0),(n-1,1)): c=[pts[i]]+P[i*seg:(i+1)*seg]; m.add(c,[((0,1+j,1+(j+1)%seg) if fl else (0,1+(j+1)%seg,1+j)) for j in range(seg)],np.zeros((seg+1,2)),mat,shade,W[i] if W.ndim>1 else W)
def pouch(f,m,c,n,up,w,h,d,flap=True,shade=.5,mat=WEB,W=None,tab=True):
    n=U(n); right=U(np.cross(up,n)); W=f.w_torso(c)[0] if W is None else W; c=np.asarray(c,float); upv=np.cross(n,right)
    rbox(m,c,right,upv,w,h,d,mat,shade,W,min(.009,d*.35),d*.10)
    if flap:
        rbox(m,c+upv*(h*.27)+n*(d*.12),right,upv,w*1.05,h*.50,d*.98,mat,shade*.9,W,.007,d*.10); 
        if tab: rbox(m,c+upv*(h*.03)+n*(d*1.12),right,upv,w*.26,h*.17,.004,mat,shade*.55,W,.0018)
def on(P,D,i,j): i=int(round(i*(P.shape[0]-1))); j=int(round(j*(P.shape[1]-1))); return P[i,j],D[i,j]
UP=np.array([0,1,0.])
def rows(f,m,P,D,i0,i1,n,shade=.38):
    """Woven attachment rows on a panel."""
    k=P.shape[0]-1
    for q in np.linspace(i0,i1,n):
        a=q*k; i=min(int(a),k-1); t=a-i; A=P[i]*(1-t)+P[i+1]*t; b=min(a+.5,k-.001); i=min(int(b),k-1); t=b-i; B=P[i]*(1-t)+P[i+1]*t; dd=D[min(i,k)]; X=np.stack([A,B])[:,1:-1]; X=np.concatenate([X[:1],X[:1]*.7+X[1:]*.3,X[:1]*.3+X[1:]*.7,X[1:]]); DD=np.stack([dd[1:-1]]*4); slab(m,X-DD*.001,DD,.0032,WEB,shade,f.w_torso(X.reshape(-1,3)),.004)
def straps(f,m,ytop_f,ytop_b,x,w,off,th,shade=.5,mat=WEB,n=17,a0=14,a1=166,soft=.6,xb=None):
    for sg in(-1,1):
        c0=f.T-.13; P=np.zeros((n,5,3)); D=np.zeros((n,5,3)); A=np.radians(np.linspace(a0,a1,n)); r=np.zeros((n,5))
        for i,a in enumerate(A):
            xc=x+((xb or x)-x)*i/(n-1)
            for j in range(5):
                xx=sg*(xc+(j/4-.5)*w); d=np.array([0,math.sin(a),math.cos(a)]); q=f.cast(f.torso,(xx,c0,f.zc),d); r[i,j]=.13 if q is None else q; P[i,j]=(xx,c0,f.zc); D[i,j]=d
        r=blur(r,3); P=P+D*(r+off)[...,None]; slab(m,P,D,th,mat,shade,f.w_torso(P.reshape(-1,3),soft=soft),.006)
        yield P+D*th,D
def band(f,m,y0,y1,off,th,mat=WEB,shade=.5,n=40,ny=5,a0=0,a1=2*math.pi,smooth=3,tilt=0,wrap=True,cloth=None):
    ys=np.linspace(y1,y0,ny); A=np.linspace(a0,a1,n,endpoint=not wrap); r=np.array([[f.ring(a,y+tilt*math.cos(a)) for a in A] for y in ys]); r=blur(r,smooth,wrap); D=np.tile(np.stack([np.sin(A),0*A,np.cos(A)],1),(ny,1,1)); P=D*(r+off)[...,None]+np.array([0,0,f.zc]); P[...,1]=ys[:,None]+tilt*np.cos(A)
    slab(m,P,D,th,mat,shade,f.w_torso(P.reshape(-1,3)),.006,wrap); return P+D*th,D,A
# --- vests -------------------------------------------------------------------------------------------------
def carrier(f,m,shade=.5):
    top,bot=f.T-.030,f.T-.345; F=panel(f,m,-.150,.150,bot,top,.010,.026,shade=shade,taper=.24,nx=13,ny=12); B=panel(f,m,-.155,.155,bot,top+.02,.010,.026,shade=shade,front=False,taper=.2,nx=13,ny=12)
    for _ in straps(f,m,0,0,.088,.056,.008,.014,shade*.95,a0=22,a1=158): pass
    for a in(math.radians(48),math.radians(228)):
        band(f,m,bot+.025,bot+.165,.006,.013,shade=shade*.92,n=12,ny=6,a0=a,a1=a+math.radians(84),wrap=False)
    rows(f,m,*F,.30,.86,4,shade*.72); rows(f,m,*B,.18,.86,5,shade*.72); return F,B,bot,top
def vest_assault(f):
    m=Mesh(); F,B,bot,top=carrier(f,m)
    for j in(.17,.39,.61,.83): c,n=on(*F,.68,j); pouch(f,m,c,n,UP,.066,.150,.034,shade=.47)
    c,n=on(*F,.24,.68); pouch(f,m,c,n,UP,.085,.070,.022,shade=.45); c,n=on(*F,.20,.24); rbox(m,c,np.cross(UP,n),UP,.055,.032,.008,POLY,.3,f.w_torso(c)[0],.004)
    for a,w in((74,.075),(-74,.075)): y=bot+.09; r=f.ring(math.radians(a),y)+.018; d=np.array([math.sin(math.radians(a)),0,math.cos(math.radians(a))]); pouch(f,m,d*r+[0,y,f.zc],d,UP,.085,.125,.045,shade=.46)
    return m.out()
def radio(f,m,c,n,W,ant=.26):
    n=U(n); r=U(np.cross(UP,n)); c=np.asarray(c,float); rbox(m,c,r,UP,.062,.125,.034,WEB,.42,W,.007); rbox(m,c+UP*.048+n*.003,r,UP,.054,.075,.028,POLY,.20,W,.004); k=c+UP*.088+n*.016
    tube(m,[k+r*.018,k+r*.018+UP*.016],.006,POLY,.3,W); a=k-r*.016; tube(m,[a,a+UP*.03,a+UP*ant*.6+n*.004,a+UP*ant+n*.012],[.0055,.004,.0028,.0022],POLY,.15,W,6)
def vest_command(f):
    m=Mesh(); F,B,bot,top=carrier(f,m,.52)
    for j in(.22,.50): c,n=on(*F,.70,j); pouch(f,m,c,n,UP,.070,.145,.032,shade=.48)
    c,n=on(*F,.70,.80); pouch(f,m,c,n,UP,.088,.120,.040,shade=.5); c,n=on(*F,.27,.52); pouch(f,m,c,n,UP,.150,.092,.024,shade=.46); rbox(m,c+n*.027+UP*.012,np.cross(UP,n),UP,.030,.012,.007,POLY,.2,f.w_torso(c)[0],.003)
    a=math.radians(62); y=bot+.13; r=f.ring(a,y)+.02; d=np.array([math.sin(a),0,math.cos(a)]); radio(f,m,d*r+[0,y,f.zc],d,f.w_torso(d*r+[0,y,f.zc])[0])
    P=np.array([d*(r+.02)+[-.012,y+.10,f.zc],[.125,top-.05,f.zc+.155],[.105,top-.005,f.zc+.135]]); P[1][2]=P[2][2]=on(*F,.05,.85)[0][2]+.016; t=np.linspace(0,1,9)[:,None]; Q=(1-t)**2*P[0]+2*t*(1-t)*P[1]+t*t*P[2]; tube(m,Q,.0035,POLY,.15,f.w_torso(Q),6); rbox(m,Q[-1],[1,0,0],UP,.036,.048,.018,POLY,.2,f.w_torso(Q[-1])[0],.006)
    return m.out()
def vest_rig(f):
    m=Mesh(); bot=f.T-.315; F=panel(f,m,-.165,.165,bot,bot+.150,.007,.010,shade=.55,flat=.25,nx=15,ny=7); 
    for j in(.10,.30,.50,.70,.90): c,n=on(*F,.5,j); pouch(f,m,c,n,UP,.062 if .2<j<.8 else .058,.140 if .2<j<.8 else .110,.030,shade=.52)
    for _ in straps(f,m,0,0,.095,.042,.004,.007,.5,a0=-2,a1=172,xb=.055): pass
    band(f,m,bot+.05,bot+.078,.004,.005,shade=.42,n=26,ny=4,a0=math.radians(70),a1=math.radians(290),wrap=False); return m.out()
# --- packs -------------------------------------------------------------------------------------------------
def back_at(f,y,off): return np.array([0,y,f.zc-max(f.ring(math.pi+a,y) for a in(-.35,0,.35))-off])
def pack(f,kind,off):
    m=Mesh(); big=kind=='patrol'; h=.50 if big else .40; w=.31 if big else .275; d=.175 if big else .135; y=f.T-.235 if big else f.T-.215; c=back_at(f,y+.05,off); W=f.w_torso(c)[0]; n=np.array([0,-.03,-1.]); n/=np.linalg.norm(n); r=np.array([-1.,0,0]); up=np.cross(n,r)
    rbox(m,c,r,up,w,h,d,WEB,.5,W,.045,.012,6,taper=.06); rbox(m,c+up*(h*.40)+n*.004,r,up,w*1.02,h*.26,d*1.02,WEB,.46,W,.040,.010,5)
    if kind=='radio':
        q=c+up*(h*.5)+r*-.05; rbox(m,c+up*(h*.48)+n*.02,r,up,w*.75,.07,d*.7,POLY,.22,W,.010); tube(m,[q+n*.05,q+n*.05+UP*.10],[.010,.008],POLY,.25,W); tube(m,[q+n*.05+UP*.10,q+n*.055+UP*.35,q+n*.075+UP*.62],[.0045,.0032,.002],METAL,.25,W,6); pouch(f,m,c+n*d-up*.05,n,UP,w*.80,h*.48,.045,shade=.47,W=W)
    else: rbox(m,c+n*d*.96-up*(h*.12),r,up,w*.78,h*.50,.055,WEB,.47,W,.022,.010,4); rbox(m,c+n*(d*.96+.045)-up*(h*.02),r,up,w*.72,.010,.014,POLY,.2,W,.003)
    for s in(-1,1): 
        q=c+r*s*(w*.5-.004)-up*(h*.20)+n*(d*.5); rbox(m,q,-n if s>0 else n,up,d*.72,h*.42,.050,WEB,.48,W,.018,.006,4); 
        for k in(.10,-.28): z=c+n*(d*.5)+up*h*k; tube(m,[z+r*s*(w*.5+.010)-n*d*.46,z+r*s*(w*.5+.012),z+r*s*(w*.46)+n*d*.52,z+r*s*(w*.30)+n*(d*.56)],.0045,WEB,.25,W,5,False)
    if big:
        z=c-up*(h*.5+.055)+n*(d*.45); X=np.linspace(-.185,.185,9); tube(m,[z+r*x for x in X],[.052,.060,.062,.062,.062,.062,.062,.060,.052],CAMO,.45,W,14)
        for x in(-.1,.1): tube(m,[z+r*(x-.013),z+r*(x+.013)],.0645,WEB,.3,W,14,False)
    for P,D in straps(f,m,0,0,.100,.058,off*.55+.004,.013,.46,a0=-16,a1=160,soft=.5,xb=.085): pass
    return m.out()
# --- belt ---------------------------------------------------------------------------------------------------
def belt(f,kit=True):
    m=Mesh(); y=f.N['b_Pelvis'][1]+.075; P,D,A=band(f,m,y-.024,y+.024,.006,.006,shade=.42,n=44,ny=5,smooth=6); c=P[2,0]; rbox(m,c,[1,0,0],UP,.062,.050,.010,POLY,.22,f.w_torso(c)[0],.006)
    if kit:
        for a,w,h,d in((205,.10,.13,.055),(155,.10,.13,.055),(118,.075,.12,.045)):
            i=int(round(a/360*44))%44; c=P[2,i]-[0,.035,0]; W=f.w_torso(c)[0]; pouch(f,m,c,D[2,i],UP,w,h,d,shade=.47,W=W)
        i=int(round(242/360*44)); c=P[2,i]-[0,.045,0]; n=D[2,i]; W=f.w_torso(c)[0]; q=c+n*.045; tube(m,[q-[0,.075,0],q-[0,.068,0],q+[0,.055,0],q+[0,.072,0],q+[0,.076,0]],[.034,.041,.041,.026,.018],CAMO,.5,W,14); tube(m,[q+[0,.076,0],q+[0,.094,0]],.017,POLY,.2,W,12)
    return m.out()
# --- headgear -------------------------------------------------------------------------------------------------
class Head:
    def __init__(s,f):
        V=f.headv; e=(f.eyes['L']+f.eyes['R'])/2; top=V[:,1].max(); s.top=top; s.eye=e; up=V[V[:,1]>e[1]+.025]; s.c=np.array([0,e[1]+.020,(up[:,2].max()+up[:,2].min())/2]); s.f=f; s.W=f.bone['b_Head']; s.A=np.linspace(0,2*math.pi,40,endpoint=False)
        s.rx=np.abs(up[:,0]).max(); s.rz=(up[:,2].max()-up[:,2].min())/2; s.ry=top-s.c[1]
    def dome(s,m,off,rim,mat,shade,n=13,pw=2.25,lift=0,th=.004,bump=None,flat=0):
        """Superellipsoid shell from crown to a rim height that depends on direction."""
        P=np.zeros((n,40,3)); D=np.zeros((n,40,3)); rx,rz,ry=s.rx+off,s.rz+off,s.ry+off+lift
        for j,a in enumerate(s.A):
            y1=rim(a)-s.c[1]; q1=np.clip(y1/ry,-.95,1); p1=math.acos(q1**((pw+flat)/2) if q1>0 else q1)
            for i in range(n):
                t=i/(n-1); p=p1*t; q=max(math.sin(min(p,math.pi/2)),0)**(2/pw) if p<math.pi/2 else 1-.10*(p-math.pi/2)**2; h=math.cos(p); h=h if h<0 else h**(2/(pw+flat)); d=np.array([math.sin(a),0,math.cos(a)]); b=bump(a,t) if bump else 0; P[i,j]=s.c+[d[0]*(rx+b)*q,ry*h+b*max(h,0),d[2]*(rz+b)*q]; D[i,j]=U([d[0]*q,max(h,0),d[2]*q] if i else [0,1,0])
        du=np.tile(np.arange(40)/40*.62,(n,1)); dv=np.tile(np.arange(n)/(n-1)*.24,(40,1)).T; T=grid_tris(n,40,True,True); A=np.cross(P[2,1]-P[2,0],P[3,0]-P[2,0])@D[2,0]; T=grid_tris(n,40,A<0,True)
        m.add(P.reshape(-1,3),T,np.stack([du,dv],-1).reshape(-1,2),mat,shade,s.W)
        if th: I=np.stack([P[-1],P[-1]-D[-1]*th-[0,-.001,0],P[-2]-D[-2]*(th+.006)]); m.add(I.reshape(-1,3),grid_tris(3,40,A<0,True),np.zeros((120,2)),WEB,shade*.6,s.W)
        return P,D
def rimf(front,side,back,k=1.0):
    return lambda a:(lambda c:front*max(c,0)**k+back*max(-c,0)**k+side*(1-abs(c)**k))(math.cos(a))
def helmet(f):
    m=Mesh(); h=Head(f); e=h.eye[1]; rim=lambda a:e+.036*smooth01(math.cos(a),.35,.8)-.010*(1-smooth01(math.cos(a),.35,.8))-.012*smooth01(-math.cos(a),.2,.9)
    wr=lambda a,t:.0016*math.sin(a*9+t*7)*math.sin(t*11+a*3)*min(1,t*3); P,D=h.dome(m,.022,rim,CAMO,.5,15,2.35,.004,.010,wr)
    B=P[-4:-1]; slab(m,np.stack([P[-4]*.55+P[-3]*.45,P[-3],P[-3]*.4+P[-2]*.6]),D[-4:-1],.0035,WEB,.32,h.W,.003,True)
    for sg in(-1,1):
        j=int(round((90 if sg>0 else 270)/9)); c,d=P[-3,j],D[-3,j]; d=U(d*[1,0,1]); rbox(m,c-d*.002+[0,.006,0],[0,0,-sg],UP,.095,.020,.009,POLY,.25,h.W,.004)
    c,d=P[8,0],D[8,0]; rbox(m,c-d*.003,[1,0,0],np.cross(d,[1,0,0]),.040,.046,.008,POLY,.22,h.W,.004)
    for sg in(-1,1): # retention strap follows the cheek to the chin
        q=[]; 
        for t in np.linspace(0,1,10):
            y=e-.012-t*.098; a=sg*math.radians(100-t*88); r=f.cast(f.head,(0,y,h.c[2]),(math.sin(a),0,math.cos(a)),.4) or .07; q.append([math.sin(a)*(r+.0025),y,h.c[2]+math.cos(a)*(r+.0025)])
        q=np.array(q); d=U(q[4]-[0,q[4][1],h.c[2]]); D2=np.array([U(x-[0,x[1],h.c[2]]) for x in q]); S=np.array([U(np.cross(D2[i],np.gradient(q,axis=0)[i])) for i in range(10)]); X=np.stack([q-S*.007,q,q+S*.007],1); slab(m,X,np.stack([D2]*3,1),.0025,WEB,.25,h.W,.002)
    return m.out()
def smooth01(x,a,b): t=min(max((x-a)/(b-a),0),1); return t*t*(3-2*t)
def cap(f):
    m=Mesh(); h=Head(f); e=h.eye[1]; rim=rimf(e+.050,e+.040,e+.022); P,D=h.dome(m,.0065,rim,CAMO,.5,14,2.35,.006,.003,lambda a,t:.0010*math.sin(a*6+t*9),flat=.9)
    slab(m,np.stack([P[-3]*.4+P[-2]*.6,P[-2]*.5+P[-1]*.5,P[-1]]),np.stack([D[-2]]*3),.0022,CAMO,.42,h.W,.002,True)
    n=15; A=np.radians(np.linspace(-62,62,n)); X=[]
    for t in np.linspace(0,1,6):
        row=[]
        for a in A: b=np.array([math.sin(a)*(h.rx+.0075),rim(a)+.012,h.c[2]+math.cos(a)*(h.rz+.0060)]); ex=.070*math.cos(a*1.42)**.62 if abs(a*1.42)<1.57 else 0; row.append(b+np.array([math.sin(a)*.25,-.30-.12*t,1.0])*ex*t-[0,.010*(math.sin(a)**2)*t,0])
        X.append(row)
    X=np.array(X); up=np.tile([0,.95,.3],(6,n,1)); slab(m,X-up*.002,up,.004,CAMO,.46,h.W,.003); slab(m,X-up*.002,-up,.001,WEB,.35,h.W,.003); return m.out()
def beanie(f):
    m=Mesh(); h=Head(f); e=h.eye[1]; rim=rimf(e+.045,e+.012,e-.005); P,D=h.dome(m,.008,rim,WOOL,.4,14,2.2,.010,.004,lambda a,t:.0008*math.sin(a*20)); slab(m,np.stack([P[-5],P[-4],P[-3],P[-2],P[-1]]),np.stack([U3(D[-3])]*5),.0065,WOOL,.36,h.W,.006,True); return m.out()
def U3(D): D=D*[1,.15,1]; return D/np.linalg.norm(D,axis=-1,keepdims=True)
def turban(f):
    m=Mesh(); h=Head(f); e=h.eye[1]; rim=rimf(e+.042,e+.004,e+.002)
    def b(a,t): v=t*7.0+1.9*abs(math.sin(a*.5+.0))*(1 if math.sin(a)>0 else .86); s=v-math.floor(v); return .024*math.sin(math.pi*min(1,t*.96))**.8+.0065*(s**.55)*min(1,t*4)*min(1,(1-t)*5+.25)
    h.dome(m,.0065,rim,WOOL,.5,44,2.3,.012,.010,b); return m.out()
def topi(f):
    m=Mesh(); h=Head(f); e=h.eye[1]; rim=rimf(e+.055,e+.040,e+.028); P,D=h.dome(m,.007,rim,WOOL,.55,14,3.6,.016,.003,flat=3); Q=np.stack([P[-6],P[-5],P[-4],P[-3],P[-2],P[-1]])[:, [(j-9)%40 for j in range(19)]]; DD=np.stack([U3(D[-3])]*6)[:, [(j-9)%40 for j in range(19)]]; slab(m,Q,DD,.004,WOOL,.95,h.W,.004); return m.out()
def bandage(f):
    m=Mesh(); h=Head(f); e=h.eye[1]; rim=rimf(e+.030,e+.022,e+.004); P,D=h.dome(Mesh(),.0055,rim,WOOL,.9,24,2.2,.004,0,lambda a,t:.0016*math.sin(t*46+a*.7)); k=slice(-11,None); slab(m,P[k],np.stack([U3(D[-4])]*11),.0035,WOOL,.92,h.W,.004,True); return m.out()
def headset(f,over=.022):
    m=Mesh(); h=Head(f); e=h.eye[1]; Z=h.c[2]-.004; E=[]
    for sg in(-1,1):
        r=f.cast(f.head,(0,e-.012,Z),(sg,0,0),.4) or .08; c=np.array([sg*(r-.004),e-.012,Z]); E.append(c); o=np.array([sg,0,0]); 
        tube(m,[c,c+o*.006,c+o*.022,c+o*.030,c+o*.033],[.030,.034,.034,.028,.018],POLY,.22,h.W,18); tube(m,[c-o*.002,c+o*.008],[.036,.037],WEB,.2,h.W,18)
    n=17; A=np.linspace(-1.42,1.42,n); q=np.array([[math.sin(a)*(h.rx+over),h.c[1]+math.cos(a)**.8*(h.ry+over+.003)-.01,Z] for a in A]); D=np.array([U([math.sin(a),math.cos(a),0]) for a in A]); slab(m,np.stack([q+[0,0,-.013],q,q+[0,0,.013]],1),np.stack([D]*3,1),.005,POLY,.22,h.W,.003)
    c=E[1]+[.024,-.020,.012]; mo=np.array([.022,e-.072,h.eye[2]+.030]); t=np.linspace(0,1,9)[:,None]; mid=np.array([c[0]+.004,mo[1]-.004,(c[2]+mo[2])/2+.01]); Q=(1-t)**2*c+2*t*(1-t)*mid+t*t*mo; tube(m,Q,.0022,POLY,.2,h.W,6); tube(m,[mo-[.010,0,0],mo+[.006,0,0]],.0065,WEB,.15,h.W,8); return m.out()
# --- limbs and neck ---------------------------------------------------------------------------------------------
def scarf(f):
    m=Mesh(); y=f.N['b_Neck'][1]; n=40; A=np.linspace(0,2*math.pi,n,endpoint=False); L=11; c=f.N['b_Neck'].copy(); c[2]=.5*(f.N['b_Neck'][2]+f.N['b_Head'][2])-.005; P=np.zeros((L,n,3)); D=np.zeros((L,n,3))
    for i in range(L):
        t=i/(L-1)
        for j,a in enumerate(A):
            d=np.array([math.sin(a),0,math.cos(a)]); yy=y+.050-t*.105-.034*max(d[2],0)**2*(1-t*.4)+.008*math.sin(a+.6); r=max(f.cast(f.body,(0,yy,c[2]),d,.5) or .06,.055); r=min(r,.105)+.014+.012*math.sin(math.pi*t)+.0065*math.sin(t*15+a*2.0+1.2*math.sin(a*3)); P[i,j]=(d[0]*r,yy,c[2]+d[2]*r); D[i,j]=d
    P[...,0]=blur(P[...,0],1,True); W=f.w_torso(P.reshape(-1,3),soft=.3)*.0+f.bone['b_Neck']*.55+f.bone['b_Spine2']*.45; slab(m,P,D,.006,WOOL,.6,W,.012,True); return m.out()
def kneepads(f):
    m=Mesh()
    for s,sg in(('L',1),('R',-1)):
        k=f.N[f'b_{s}Calf']; H=f.N[f'b_{s}Foot']; K=np.linspace(.085,-.085,9); A=np.linspace(-1.25,1.25,11); P=np.zeros((9,11,3)); D=np.zeros((9,11,3)); r=np.zeros((9,11)); ax=U(k-H)
        for i,y in enumerate(K):
            c=k+ax*y
            for j,a in enumerate(A): d=np.array([math.sin(a),0,math.cos(a)]); d=U(d-ax*(d@ax)); q=f.cast(f.all,c,d,.115); r[i,j]=min(.085 if q is None else q,.10); P[i,j]=c; D[i,j]=d
        r=blur(r,3); P=P+D*(r+.003)[...,None]; w=np.clip(K/.12+.5,0,1)[:,None]; W=(w[...,None]*f.bone[f'b_{s}Thigh']+(1-w[...,None])*f.bone[f'b_{s}Calf']); W=np.repeat(W,11,1); slab(m,P,D,.010,WEB,.4,W.reshape(-1,W.shape[-1]),.010); slab(m,(P+D*.008)[2:-2,2:-2],D[2:-2,2:-2],.012,POLY,.24,W[2:-2,2:-2].reshape(-1,W.shape[-1]),.014)
        for y in(.060,-.062):
            c=k+ax*y; B=np.linspace(1.1,2*math.pi-1.1,16); d=np.stack([np.sin(B),0*B,np.cos(B)],1); q=np.array([min(f.cast(f.all,c,x,.115) or .07,.10) for x in d])+.0025; X=c+d*q[:,None]; w=min(max(y/.12+.5,0),1); slab(m,np.stack([X+ax*.012,X,X-ax*.012]),np.stack([d]*3),.003,WEB,.3,w*f.bone[f'b_{s}Thigh']+(1-w)*f.bone[f'b_{s}Calf'],.002)
    return m.out()
def shafts(f,top=.236):
    """Boot shafts with padded collar and crossed laces; trousers are bloused over them."""
    m=Mesh()
    for s in 'LR':
        a0,a1=f.N[f'b_{s}Foot'],f.N[f'b_{s}Calf']; n=24; A=np.linspace(0,2*math.pi,n,endpoint=False); Y=np.linspace(top,.075,13); P=np.zeros((13,n,3)); D=np.zeros((13,n,3)); r=np.zeros((13,n))
        for i,y in enumerate(Y):
            t=(y-a0[1])/(a1[1]-a0[1]); c=a0+(a1-a0)*t; c[1]=y; c=c+[0,0,.010*(1-t)] if y>.09 else c+[0,0,.022]
            for j,a in enumerate(A): d=np.array([math.sin(a),0,math.cos(a)]); r[i,j]=min(f.cast(f.body,c,d,.115) or .045,.075); P[i,j]=c; D[i,j]=d
        r=blur(r,2,True); pad=.010+.005*np.exp(-((Y-top+.018)/.014)**2)+.0025*np.sin(np.arange(13)*2.1); P=P+D*(r+pad[:,None])[...,None]; q=np.clip((Y-.085)/.05,0,1)[:,None,None]; W=np.repeat(q*f.bone[f'b_{s}Calf']+(1-q)*f.bone[f'b_{s}Foot'],n,1); slab(m,P,D,.0035,LEATHER,.5,W.reshape(-1,W.shape[-1]),.006,True)
        for i in range(2,12):
            for x in(-1,1): j0,j1=(-2,2) if x>0 else (2,-2); p0,p1=P[i,j0]+D[i,j0]*.005,P[min(i+1,12),j1]+D[i,j1]*.005; mid=(p0+p1)/2+[0,0,.007]; tube(m,[p0,mid,p1],.0019,WEB,.18,W[i,0],5,False)
    return m.out()
def gloves(f,tips):
    m=Mesh(); b=f.R['body']; N=f.bN; hand=[i for i,n in enumerate(NAMES) if 'Hand' in n or 'Finger' in n]; fore=[i for i,n in enumerate(NAMES) if 'Forearm' in n]; tip=[i for i,n in enumerate(NAMES) if 'Finger' in n and (n[-1]=='2' and len(n)==len('b_LFinger12') or (n[-1]=='1' and len(n)==len('b_LFinger11') and n[-2]!='0'))]
    w=b['W']; ok=(w[:,hand].sum(1)>.5)|((w[:,fore].sum(1)>.5)&np.array([min(np.linalg.norm(v-f.N['b_LHand']),np.linalg.norm(v-f.N['b_RHand']))<.055 for v in b['V']])); 
    if not tips: ok&=w[:,tip].sum(1)<.55
    Q=[q for q in b['Q'] if all(ok[v] for v in q[0])]; ids=sorted({v for q in Q for v in q[0]}); ix={v:i for i,v in enumerate(ids)}; V=b['V'][ids]+N[ids]*.0017; c=np.array([f.N['b_LHand'] if v[0]>0 else f.N['b_RHand'] for v in V]); T=[(ix[q[0][0]],ix[q[0][i]],ix[q[0][i+1]]) for q in Q for i in range(1,len(q[0])-1)]
    m.add(V,T,(V-c)[:,[0,2]]*[1,1]+(V-c)[:,[1,1]]*[.6,.3],WEB,.30,w[ids]); 
    for s in 'LR': # a padded knuckle on each finger, lying on the surface it covers, and a wrist strap
        k=[f.N[f'b_{s}Finger{x}'] for x in '1234']; h=f.N[f'b_{s}Hand']; ac=U(k[0]-k[3]); fw=U((k[1]+k[2])/2-h); out=U(np.cross(ac,fw)); out=out if out[0]*(1 if s=='L' else -1)>0 else -out; W=f.bone[f'b_{s}Hand']
        for i,p in enumerate(k):
            hit=f.body.ray_cast(Vector(p-fw*.006+out*.05),Vector(-out),.08)
            if hit[0] is None: continue
            n=U(U(np.array(hit[1]))+out*.6); up=U(fw-n*(fw@n)); rt=np.cross(up,n); rbox(m,np.array(hit[0])+n*.0006,rt,up,.0145 if i<3 else .0125,.019,.0042,LEATHER,.20,W,.0036,.0012)
        fa=f.N[f'b_{s}Forearm']; ax=U(h-fa); c=h-ax*.012; a1=U(np.cross(ax,out)); a2=np.cross(ax,a1); n=22; R=np.zeros((3,n)); D=np.zeros((3,n,3)); P=np.zeros((3,n,3))
        for r in range(3):
            for q in range(n): d=a1*math.cos(q*2*math.pi/n)+a2*math.sin(q*2*math.pi/n); o=c+ax*(r-1)*.009; R[r,q]=f.cast(f.body,o,d,.07) or .03; D[r,q]=d; P[r,q]=o
        slab(m,P+D*(blur(R,1,True)+.0026)[...,None],D,.0022,WEB,.22,np.repeat(W[None],3*n,0),.002,True)
    return m.out()
def ao(parts,occ,rays=28,dist=.16):
    """Bakes ambient occlusion into vertex colour red."""
    rng=np.random.default_rng(1); d=rng.normal(size=(rays,3)); d/=np.linalg.norm(d,axis=1,keepdims=True)
    for m in parts:
        V=[];T=[];k=0
        for o in occ+[m]: V+= [Vector(v) for v in o['V']]; T+=[tuple(int(x)+k for x in t) for t in o['tri']]; k+=len(o['V'])
        bv=BVHTree.FromPolygons(V,T); a=np.zeros(len(m['V']))
        for i,(v,n) in enumerate(zip(m['V'],m['N'])):
            s=0; p=Vector(v+n*.0025)
            for x in d:
                q=x if x@n>0 else -x; h=bv.ray_cast(p,Vector(q),dist); s+=(1 if h[0] is None else .25+.75*h[3]/dist if h[3]<dist else 1)*(q@n)
            a[i]=s/max(sum(abs(d@n)),1e-6)
        m['color'][:,0]=np.clip(a,.12,1)

def patch(f):
    """Shoulder patch blank; the fictional mountain emblem is painted on it at run time."""
    m=Mesh(); a,b=f.N['b_LUpperArm'],f.N['b_LForearm']; ax=U(b-a); out=U(np.array([1,.35,0])-ax*(np.array([1,.35,0])@ax)); fw=np.cross(out,ax); c=a+ax*.105; n=7; V=[];uv=[]
    for i in range(n):
        for j in range(n):
            u,v=j/(n-1)-.5,i/(n-1)-.5; p=c+ax*v*.066; d=U(out+fw*u*1.0); r=f.cast(f.all,p,d,.2) or .06; V.append(p+d*(r+.0028)); uv.append((u+.5,v+.5))
    V=np.array(V); A=np.cross(V[1]-V[0],V[n]-V[0])@out<0; m.add(V,grid_tris(n,n,A),uv,WEB,.5,f.bone['b_LUpperArm']); return m.out()
