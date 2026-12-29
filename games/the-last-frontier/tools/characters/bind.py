"""Shared maths: MakeHuman mesh -> pose and skeleton of the shared motion-capture rig (glTF space, metres, +Z forward)."""
import os, json, gzip, numpy as np
RB=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'rig-rest.json')))
def bl2g(v): v=np.asarray(v,dtype=np.float64); return np.stack([v[...,0],v[...,2],-v[...,1]],-1)
def g2bl(v): v=np.asarray(v); return np.stack([v[...,0],-v[...,2],v[...,1]],-1)
F={'0':'thumb','1':'index','2':'middle','3':'ring','4':'pinky'}
MAP={'b_Pelvis':'pelvis','b_Spine':'spine_01','b_Spine1':'spine_02','b_Spine2':'spine_03','b_Neck':'neck_01','b_Head':'head'}
for S,s in (('L','l'),('R','r')):
    MAP.update({f'b_{S}Clavicle':f'clavicle_{s}',f'b_{S}UpperArm':f'upperarm_{s}',f'b_{S}Forearm':f'lowerarm_{s}',f'b_{S}Hand':f'hand_{s}',f'b_{S}Thigh':f'thigh_{s}',f'b_{S}Calf':f'calf_{s}',f'b_{S}Foot':f'foot_{s}',f'b_{S}Toe0':f'ball_{s}'})
    for k,n in F.items():
        for i,x in enumerate(('','1','2')): MAP[f'b_{S}Finger{k}{x}']=f'{n}_0{i+1}_{s}'
INV={v:k for k,v in MAP.items()}
def rest(g):
    L={n['name']:n for n in RB[g]}; W={}
    for n in RB[g]: W[n['name']]=np.array(n['wm']).reshape(4,4).T
    return L,W
def unit(v): return v/np.linalg.norm(v)
def rmin(a,b):
    a,b=unit(a),unit(b); v=np.cross(a,b); c=a@b; K=np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]]); return np.eye(3)+K+K@K/(1+c)
def basis(d,s): x=unit(d); z=unit(np.cross(x,s)); return np.stack([x,np.cross(z,x),z],1)
def solve(J,g):
    """J: joint positions by rig bone name. Returns posed joints, per-bone rotation deltas and world bind rotations."""
    L,W=rest(g); P={n:W[n][:3,3] for n in W}; D={}; N={}
    order=[n['name'] for n in RB[g] if n['name'] in MAP]
    for b in order:
        par=L[b]['parent']
        while par and par not in MAP: par=L[par]['parent']
        Dp=D.get(par,np.eye(3)); N[b]=J[b].copy() if par is None else N[par]+Dp@(J[b]-J[par])
        d=np.eye(3); s=b[2:]; side=s[0]
        def to(ch,Dq=Dp): return rmin(Dq@(J[ch]-J[b]),P[ch]-P[b])@Dq
        if s.endswith('UpperArm'): d=to(f'b_{side}Forearm',np.eye(3))
        elif s.endswith('Forearm'): d=to(f'b_{side}Hand')
        elif s.endswith('Hand'):
            m,i,k=(f'b_{side}Finger{x}' for x in '214'); d=basis(P[m]-P[b],P[i]-P[k])@basis(J[m]-J[b],J[i]-J[k]).T
        elif 'Finger' in s:
            ch=b+'1' if len(s)==len('LFinger1') else b[:-1]+'2' if b[-1]=='1' else None
            d=to(ch) if ch and ch in P and ch!=b else Dp
        elif s.endswith('Thigh'): d=to(f'b_{side}Calf',np.eye(3))
        elif s.endswith('Calf'): d=to(f'b_{side}Foot')
        elif s.endswith('Foot'):
            a,c=J[f'b_{side}Toe0']-J[b],P[f'b_{side}Toe0']-P[b]; a=a*[1,0,1]; c=c*[1,0,1]; d=rmin(a,c)
        elif s.endswith('Toe0'): d=Dp
        D[b]=d
    return N,D,{n:W[n][:3,:3] for n in W}
def lbs(V,WT,names,J,N,D):
    """V (n,3), WT (n,b): linear blend into the new bind pose. Returns posed vertices and per-vertex 3x3."""
    M=np.stack([D[b] for b in names]); T=np.stack([N[b]-D[b]@J[b] for b in names])
    A=np.einsum('vb,bij->vij',WT,M); t=WT@T
    return np.einsum('vij,vj->vi',A,V)+t, A
def target(path):
    op=gzip.open if path.endswith('.gz') else open; I=[];X=[]
    for l in op(path,'rt'):
        l=l.split()
        if len(l)==4 and l[0].isdigit(): I.append(int(l[0])); X.append([float(x) for x in l[1:]])
    return np.array(I),np.array(X)*.1
def mhclo(path):
    """vertex -> (3 base indices, 3 weights)"""
    I=[];W=[];on=False
    for l in open(path):
        s=l.split()
        if not s or s[0].startswith('#'): continue
        if s[0]=='verts': on=True; continue
        if on:
            if not s[0].isdigit():
                if I: break
                continue
            if len(s)==1: I.append([int(s[0])]*3); W.append([1,0,0])
            else: I.append([int(x) for x in s[:3]]); W.append([float(x) for x in s[3:6]])
    return np.array(I),np.array(W)
