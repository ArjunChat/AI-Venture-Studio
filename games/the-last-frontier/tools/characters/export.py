from person import *; from gear import *; import json, sys, time
OUT=WORK
def tri(Q): return [(vs[0],vs[i],vs[i+1]) for vs,_ in Q for i in range(1,len(vs)-1)]
def head_grain(c):
    def g(p):
        d=p-c; h=np.stack([d[:,0]*1.0,-np.abs(d[:,1])*.2-.05,d[:,2]*1.0],1); top=np.clip(d[:,1]/.09,0,1)[:,None]; fw=np.array([.25,.12,1.0]); h=h/np.linalg.norm(h,axis=1,keepdims=True); h[:,1]-=.9*(1-top[:,0]); return h*(1-top)+fw*top
    return g
def bake_skin(id,p):
    raw=skin(id); a=np.asarray(atlas(raw)).astype(np.float32)/255; b,mo,sc=[np.asarray(Image.open(OUT+'facemask.png').resize((2048,2048),Image.BICUBIC).split()[i]).astype(np.float32)/255 for i in range(3)]
    rng=np.random.default_rng(5); n=rng.random((2048,2048)).astype(np.float32); fine=np.asarray(Image.fromarray((n*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(.9))).astype(np.float32)/255; dots=np.clip((fine-.52)*9,0,1)
    grey=p.get('grey',0); hc=np.array([.055,.045,.04])*(1-grey)+np.array([.42,.41,.40])*grey
    xs=np.zeros((2048,2048),np.float32); xs[:,:1083]=1
    if p['beard']>0: k=(np.clip(b*(1 if p['beard']<.9 else 1.3),0,1)*p['beard']*(.30+.62*dots))*xs; a=a*(1-k[...,None])+hc*k[...,None]
    if p.get('moustache') or p.get('fullbeard'): k=mo*(.45+.4*dots)*xs; a=a*(1-k[...,None])+hc*k[...,None]
    k=sc*(.62+.33*dots)*xs*(.95 if id!='sentry' else .6); a=a*(1-k[...,None])+hc*k[...,None]
    Image.fromarray((np.clip(a,0,1)*255).astype(np.uint8)).save(OUT+id+'_skin.png')
    l=a.mean(2); lo=np.asarray(Image.fromarray((l*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(9))).astype(np.float32)/255; h=(l-lo)*(1-sc*.7)+(fine-.5)*.035; h=np.asarray(Image.fromarray(np.clip(h*255+128,0,255).astype(np.uint8)).resize((1024,1024),Image.LANCZOS)).astype(np.float32)/255
    gx=np.gradient(h,axis=1)*3.2; gy=np.gradient(h,axis=0)*3.2; N=np.stack([-gx,gy,np.ones_like(gx)],2); N/=np.linalg.norm(N,axis=2,keepdims=True); Image.fromarray(((N*.5+.5)*255).astype(np.uint8)).save(OUT+id+'_skin_n.png')
def run(id):
    t0=time.time(); init(); o,R,N,Rw,names,g,p,eyes=build(id); hb=names.index('b_Head')
    bN=vnormals(R['body']['V'],R['body']['Q']); u=R['uniform']; b=R['body']
    # trousers bloused into the boots
    V=u['V']; leg=u['W'][:,[names.index(f'b_{s}{x}') for s in 'LR' for x in('Calf','Foot','Toe0')]].sum(1)>.5
    f=Fit(R,N,eyes); f.bN=bN; parts={}
    sh=shafts(f)
    for i in np.where(leg&(V[:,1]<.36))[0]:
        s='L' if V[i,0]>0 else 'R'; a0,a1=N[f'b_{s}Foot'],N[f'b_{s}Calf']; t=(V[i,1]-a0[1])/(a1[1]-a0[1]); c=a0+(a1-a0)*t; c=np.array([c[0],V[i,1],c[2]+.010*(1-t)]); d=V[i]-c; r=np.linalg.norm(d); d/=r; q=min(f.cast(f.body,c,d,.115) or .05,.075); y=V[i,1]; bul=.017*math.exp(-((y-.275)/.036)**2); k=smooth01(y,.30,.37); tuck=smooth01(y,.215,.245); V[i]=c+d*((max(min(r,q+.045),q+.014+bul)*(1-k)+r*k)*tuck+(q+.003)*(1-tuck)); V[i,1]=max(y,.205)
    u['Q']=[q for q in u['Q'] if not (all(leg[v] for v in q[0]) and all(V[v,1]<=.206 for v in q[0])) and not (region_shoe(q))]
    f=Fit(R,N,eyes); f.bN=bN
    uN=vnormals(V,u['Q']); c=compact(V,dict(N=uN,W=u['W']),u['Q']); parts['uniform']=c
    # body: only what clothing leaves visible
    w=b['W']; keep=[i for i,n in enumerate(names) if any(k in n for k in('Hand','Finger','Forearm'))]; vis=(w[:,hb]+w[:,names.index('b_Neck')]>.02)|(w[:,keep].sum(1)>.9)|((b['V'][:,1]>N['b_Neck'][1]-.125)&(b['V'][:,2]>N['b_Neck'][2])&(np.abs(b['V'][:,0])<.085))
    Q=[]
    for vs,us in b['Q']:
        if all(vis[v] for v in vs):
            r=region(np.mean(us,0),w[vs[0],keep].sum()>.5); Q.append((vs,[remap(x,r) if r is not None else (.98,.95) for x in us]))
    # crew-neck undershirt seen in the open collar
    neck=N['b_Neck']; lim=lambda v:neck[1]-.030-.018*max(0,(v[2]-neck[2])/.08); T0=[q for q in Q if any(b['V'][v,1]<lim(b['V'][v]) for v in q[0]) and all(w[v,keep].sum()<.1 for v in q[0])]; tv=b['V']+bN*.0028; tv[:,1]=np.minimum(tv[:,1],[lim(x) for x in b['V']]); tee=compact(tv,dict(N=bN,W=w),T0); tee['uv']=tee['V'][:,[0,1]]; tee['color']=np.tile([1,WOOL,.36],(len(tee['V']),1)).astype(float); parts['undershirt']=tee
    hand=w[:,keep].sum(1)>.5; Qh=[q for q in Q if not hand[q[0][0]]]; Qa=[q for q in Q if hand[q[0][0]]]
    parts['head']=compact(b['V'],dict(N=bN,W=w,morph=b['morph']),Qh); parts['hands']=compact(b['V'],dict(N=bN,W=w),Qa)
    for k in('brows','lashes','teeth'): r=R[k]; nv=vnormals(r['V'],r['Q']); parts[k]=compact(r['V']+(nv*.0016 if k=='brows' else 0),dict(N=vnormals(r['V'],r['Q']),W=r['W'],morph=r['morph']),r['Q'])
    # the outer cornea shell is transparent in the source; the game's eyes get their gloss from the material instead
    al=np.asarray(Image.open(SYS+'eyes/materials/brown_eye.png').convert('RGBA'))[...,3]; n_=al.shape[0]; R['eyes']['Q']=[q for q in R['eyes']['Q'] if al[min(n_-1,int((1-np.mean([u[1] for u in q[1]]))*n_)),min(n_-1,int(np.mean([u[0] for u in q[1]])*n_))]>120]
    r=R['eyes']; W=np.zeros((len(r['V']),len(names)+2)); L=r['V'][:,0]>0; W[L,len(names)]=1; W[~L,len(names)+1]=1; c=compact(r['V'],dict(N=vnormals(r['V'],r['Q']),W=W),r['Q']); parts['eyes']=c
    EYE[0]=eyes['L'][1]; bake_skin(id,p); mk=[np.asarray(x) for x in Image.open(OUT+'facemask.png').split()]; hv=b['V'][w[:,hb]>.5]; hc=np.array([0,eyes['L'][1]+.02,(hv[:,2].max()+hv[:,2].min())/2]); down=lambda q:np.array([0,-1,.25])*np.ones((len(q),1))+np.stack([q[:,0]*2,0*q[:,0],0*q[:,0]],1)
    ey=eyes['L'][1]; R2=dict(R); R2['body']=dict(b,Q=b['Q'])
    if p['hair']!='bun':
        parts['hair_crop']=cards(R2,1,.017,.0085,5200,1,head_grain(hc),.24,mk[2])
        top=lambda q:.014+.022*np.clip((q[:,1]-hc[1]-.012)/.055,0,1)
        def swept(q):
            d=q-hc; up=np.clip((d[:,1]-.01)/.05,0,1)[:,None]; side=np.stack([d[:,0]*2,-np.ones(len(q))*1.0,-np.ones(len(q))*.55],1); over=np.stack([np.where(d[:,0]>.022,.45,-1.0),0*d[:,0]+.1,-np.ones(len(q))*.75],1); return side/np.linalg.norm(side,axis=1,keepdims=True)*(1-up)+over*up
        parts['hair_a']=cards(R2,1,top,.0105,4600,8,swept,.24,mk[2],.18)
        parts['mous']=cards(R2,1,.011,.0045,520,2,lambda q:np.stack([np.sign(q[:,0])*(.5+np.abs(q[:,0])*22),-np.ones(len(q)),.2*np.ones(len(q))],1),.22,mk[1])
        bm=np.maximum(mk[0],mk[1]); parts['beard']=cards(R2,1,.020,.0068,2600,4,down,.30,bm)
        if id=='sentry': parts['beard_full']=cards(R2,1,.040,.0085,3000,6,down,.34,bm)
    if p['hair']=='bun':
        edge=np.clip(255-np.abs(mk[2].astype(float)-150)*2.4,0,255); edge[:, :]=edge*.8; parts['hair_line']=cards(R2,1,.034,.0075,1500,9,lambda q:np.stack([-(q-hc)[:,0]*.3,.75*np.ones(len(q)),-1.1*np.ones(len(q))],1),.10,edge)
        r=R['hair']; fr=np.clip((r['V'][:,2]-hc[2]-.02)/.055,0,1)*np.clip((r['V'][:,1]-hc[1])/.03,0,1); r['V']=r['V']+np.stack([0*fr,-.013*fr,.0045*fr],1); hn=vnormals(r['V'],r['Q']); parts['hair_a']=compact(r['V']+hn*.0022,dict(N=hn,W=r['W']),r['Q'])
    G=dict(vest_command=lambda:vest_command(f),vest_assault=lambda:vest_assault(f),vest_rig=lambda:vest_rig(f),pack_patrol=lambda:pack(f,'patrol',.050),pack_radio=lambda:pack(f,'radio',.050),pack_day=lambda:pack(f,'day',.050),belt=lambda:belt(f,False),belt_kit=lambda:belt(f),helmet=lambda:helmet(f),cap=lambda:cap(f),beanie=lambda:beanie(f),headset=lambda:headset(f),scarf=lambda:scarf(f),knees=lambda:kneepads(f),shafts=lambda:sh,gloves_full=lambda:gloves(f,True),gloves_half=lambda:gloves(f,False),patch=lambda:patch(f))
    if id=='sentry': G={k:G[k] for k in('vest_assault','belt_kit','shafts','gloves_half','patch','scarf','knees')}|dict(turban=lambda:turban(f))
    if id=='signaller': G={k:G[k] for k in('vest_rig','belt','shafts','gloves_half','patch','scarf','beanie','cap','headset')}
    k_=p.get('kit')
    if k_=='worn': G={k:G[k] for k in('belt','shafts','gloves_half','patch','scarf','beanie')}
    if k_=='patient': G=dict(bandage=lambda:bandage(f),scarf=lambda:scarf(f),shafts=lambda:sh)
    if k_=='villager': G=dict(topi=lambda:topi(f),beanie=lambda:beanie(f),scarf=lambda:scarf(f),shafts=lambda:sh)
    if id=='elder': G=dict(topi=lambda:topi(f),scarf=lambda:scarf(f),shafts=lambda:sh)
    gear={k:v() for k,v in G.items()}; ut=dict(V=V,N=uN,tri=tri(u['Q'])); hd=dict(V=b['V'],N=bN,tri=tri(Qh))
    ao([v for v in gear.values()],[ut,hd],20); parts.update(gear)
    # boots
    r=R['boots']; bt=compact(r['V'],dict(N=vnormals(r['V'],r['Q']),W=r['W']),[q for q in r['Q'] if not sock(q)]); parts['boots']=bt
    # hair visible below headgear
    for k in('hair_crop','hair_a'):
        if k in parts:
            h=parts[k]; lim=ey+.030; vy=h['V'][:,1]; back=h['V'][:,2]-hc[2]; T=h['tri'][(vy[h['tri']]<lim-.02*(back[h['tri']]<0)).all(1)]; used=np.unique(T); ix=np.full(len(vy),-1); ix[used]=np.arange(len(used)); parts[k+'_under']={a:(v[:,used] if a=='morph' else ix[T] if a=='tri' else v[used]) for a,v in h.items() if a not in('src',)}
    # serialise
    bones=[]; WP={}; loc=RB[g]; Rl={}
    for n in loc:
        nm=n['name']
        if nm in names or nm=='b_root':
            par=n['parent']; par=par if (par in names or par=='b_root') else None; P0=N[nm] if nm in names else N['b_Pelvis']; Rm=rest(g)[1][nm][:3,:3]; WP[nm]=(P0,Rm)
            if par: Pp,Rp=WP[par]; tl=Rp.T@(P0-Pp); rl=Rp.T@Rm
            else: tl,rl=P0,Rm
            bones.append(dict(name=nm,parent=par,t=tl.tolist(),r=quat(rl)))
    for s in 'LR': Pp,Rp=WP['b_Head']; bones.append(dict(name=f'b_{s}Eye',parent='b_Head',t=(Rp.T@(eyes[s]-Pp)).tolist(),r=quat(Rp.T)))
    jn=names+['b_LEye','b_REye']; blob=bytearray(); meta={}
    def put(a,ty):
        a=np.ascontiguousarray(a.astype(ty)); q=[len(blob),a.size]; blob.extend(a.tobytes()); blob.extend(b'\0'*(-len(blob)%4)); return q
    for k,m in parts.items():
        W=m['W']; W=np.pad(W,((0,0),(0,len(jn)-W.shape[1]))); J=np.argsort(-W,1)[:,:4]; ww=np.take_along_axis(W,J,1); ww/=ww.sum(1,keepdims=True); J[ww<=0]=0
        uv=m['uv'].copy(); 
        if k not in('head','hands') and k in('uniform','eyes','brows','lashes','teeth','hair_a','hair_a_under','boots'): uv=np.stack([uv[:,0],1-uv[:,1]],1)
        e=dict(pos=put(m['V'],'f4'),nor=put(m['N'],'f4'),uv=put(uv,'f4'),joi=put(J,'u2'),wei=put(ww,'f4'),idx=put(np.asarray(m['tri']),'u4'))
        if 'color' in m: e['col']=put(m['color'],'f4')
        if 'morph' in m: e['morph']=[[UNITS[i]]+put(m['morph'][i],'f4') for i in range(len(UNITS))]
        meta[k]=e
    Lr=rest(g)[1]; an=lambda W_:W_['b_LFoot'][1,3]; info=dict(ankle=float(N['b_LFoot'][1]),refAnkle=float(an(Lr)),leg=float((N['b_Pelvis'][1]-N['b_LFoot'][1])/(Lr['b_Pelvis'][1,3]-an(Lr))),eye=float(ey),height=float(b['V'][:,1].max()),grey=p.get('grey',0))
    open(OUT+id+'.bin','wb').write(blob); json.dump(dict(id=id,bones=bones,joints=jn,parts=meta,info=info,units=UNITS),open(OUT+id+'.json','w'))
    print(id,round(time.time()-t0,1),info,{k:(len(m['V']),len(m['tri'])) for k,m in parts.items()})
def quat(M):
    from mathutils import Matrix; q=Matrix(M.tolist()).to_quaternion(); return [q.x,q.y,q.z,q.w]
def region_shoe(q): x,y=np.mean(q[1],0); return x<.305 and y>.69
def sock(q): x,y=np.mean(q[1],0); return y>.79 and x>.2
if __name__=='__main__':
    if not os.path.exists(OUT+'strands.png'): strands(OUT+'strands.png')
    for id in sys.argv[1:]: run(id)
