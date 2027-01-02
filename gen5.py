# Fourth round: the reader follows the pen. A sample is what the page has: strokes in the order they were drawn. Lines of one to three words, spaces and all.
import json, random, re, sys, glob, collections
import numpy as np
from multiprocessing import Pool
HW='/home/user/hw/'; P=HW+'ps/'; AB='0123456789abcdefghijklmnopqrstuvwxyz'; OUT=AB+' '   # 0 is "nothing here", then these
NMAX=420; G={}
def split(p,sid,n=None):
    n=len(sid) if n is None else n; p,sid=p[:n],sid[:n]; cut=np.flatnonzero(np.diff(sid))+1
    return [s.astype(np.float32) for s in np.split(p,cut) if len(s)]
def chars(part):
    """every writer's own letters and digits: {writer: {char: [strokes, ...]}}. Baseline 0, capitals 700 tall"""
    d=np.load(P+'dataset.npz'); m=json.load(open(P+'meta.json')); X=json.load(open(P+'excluded.json')); bad={(b['writer'],b['char'],b['rep']) for k,v in X.items() if isinstance(v,list) and k!='kept_on_review' for b in v if isinstance(b,dict)}
    W=collections.defaultdict(lambda:collections.defaultdict(list)); pts,sid=d['pts'],d['stroke_ids']
    for i,x in enumerate(m):
        if (x['writer'],x['char'],x['rep']) in bad or not(x['char'].isascii() and x['char'].isalnum()) or (x['split']=='test')!=(part=='test') : continue
        W[x['writer']][x['char']].append(split(pts[i],sid[i],x['n_points']))
    e=np.load(P+'v2_extra.npz'); j=json.load(open(P+'v2_extra.json')); pts,sid,n=e['pts'],e['sids'],e['n']; cs,ws=j['chars'],j['writers']
    CS=[cs[k] for k in e['char']]; WS=[ws[k] for k in e['writer']]
    for i in range(len(n)):
        c=CS[i]; w=WS[i]
        if not(c.isascii() and c.isalnum()): continue
        held=w.startswith('omg_latin') and int(w[-2:])>14 or not w.startswith('omg') and j['split'].get(w)!='train'
        if held==(part=='test'): W[w][c].append(split(pts[i],sid[i],n[i]))
    if part!='test':
        sys.path.insert(0,HW); import gen
        for k,f in gen.strokes().items():
            for c,(s,_) in f.items(): W['f_'+k][c].append([np.array(q,np.float32) for q in s])
    return {w:dict(v) for w,v in W.items()}
def words(part):
    d=np.load(P+'words_plucoll.npz'); j=json.load(open(P+'words_plucoll.json'))['words']; W=collections.defaultdict(list); pts,sid=d['pts'],d['stroke_ids']
    for i,x in enumerate(j):
        t=x['text']
        if not re.fullmatch('[A-Za-z0-9]{2,14}',t) or (x['split']!='train')!=(part=='test'): continue
        W[x['writer']].append((t,split(pts[i],sid[i],x['n_points']),x['style']))
    return dict(W)
def load(part):
    G['C']=chars(part); G['W']=words(part); G['cw']=[w for w in G['C'] if len(G['C'][w])>=20]; G['dw']=[w for w in G['C'] if '7' in G['C'][w]]; G['ww']=list(G['W'])
    import gen; G['L']=gen.words()
def box(S): q=np.concatenate(S); return q.min(0),q.max(0)
def text(r):
    k=r.random(); L=G['L']
    if k<.30: s=r.choice(L)
    elif k<.48: a,b=r.choice(L),r.choice(L); s=(a[:r.randint(1,4)]+b[-r.randint(1,4):])[:9]
    elif k<.63: s=''.join(r.choice(AB[10:]) for _ in range(r.randint(1,6)))
    elif k<.79: s=''.join(r.choice(AB[:10]) for _ in range(r.randint(1,6)))
    elif k<.82: s=''.join(r.choice(AB) for _ in range(r.randint(2,5)))
    else: s=r.choice(AB)
    c=r.random(); return s if c<.66 else s.capitalize() if c<.8 else s.upper()
def smooth(rng,n,k):
    k=max(2,min(int(n/k)+2,n+2)); return np.interp(np.linspace(0,k-1,n),np.arange(k),rng.standard_normal(k))
def dense(s,step):
    if len(s)<2: return s
    l=np.hypot(*np.diff(s,axis=0).T); c=np.concatenate([[0],np.cumsum(l)])
    if c[-1]<1e-6: return s[:1]
    n=max(2,int(round(c[-1]/step))+1); t=np.linspace(0,c[-1],n); return np.stack([np.interp(t,c,s[:,0]),np.interp(t,c,s[:,1])],1).astype(np.float32)
def shape(S,r,rng,hard):
    """one letter, written a little differently: turned, stretched, bent"""
    lo,hi=box(S); mid=(lo+hi)/2; a=r.gauss(0,.05+.08*hard); sx,sy=np.exp(r.gauss(0,.07+.1*hard)),np.exp(r.gauss(0,.06+.09*hard)); k=r.gauss(0,.06+.08*hard); c,s=np.cos(a),np.sin(a)
    M=np.array([[c,-s],[s,c]])@np.array([[sx,k],[0,sy]]); w=[(rng.standard_normal(2)*r.uniform(0,34)*hard,rng.standard_normal(2)*2.6/700,r.uniform(0,6.3)) for _ in range(2)]; o=[]
    for q in S:
        q=(q-mid)@M.T
        for amp,f,p in w: q=q+amp*np.sin(q@f+p)[:,None]
        o.append(q+mid)
    return o
def hand(s,r,rng,hard):
    """what a mouse does to a line: it wanders, cuts corners, skips and lands on whole pixels"""
    s=dense(s,30)
    if len(s)>3:
        n=len(s); A=hard*r.uniform(0,34); s=s+np.stack([smooth(rng,n,r.uniform(3,9)),smooth(rng,n,r.uniform(3,9))],1)*A
        if hard and r.random()<.35:
            for _ in range(r.randint(1,4)): s=np.concatenate([s[:1],(s[:-2]+2*s[1:-1]+s[2:])/4,s[-1:]])
        if r.random()<.3*hard: k=r.randint(2,5); s=np.concatenate([s[:-1:k],s[-1:]])
        if r.random()<.15*hard and len(s)>6: a=r.randint(0,2); s=s[a:len(s)-r.randint(0,2)]
        if r.random()<.12*hard: d=s[-1]-s[-2]; s=np.concatenate([s,s[-1:]+d*r.uniform(.5,3)])
    return s
def line(r,rng,real=None,hard=None):
    """strokes in the order they were drawn, and what they say"""
    hard=r.choice((0,.35,.7,1,1.3)) if hard is None else hard; nw=r.choices((1,2,3),(.46,.36,.18))[0]; T=[]; Z=[]; X=0.; dr=r.gauss(0,.03+.03*hard); sl=r.gauss(.02,.12); g0=r.choice((r.uniform(-60,90),r.uniform(-20,180),r.uniform(60,260))); biggest=60.; cw=r.choice(G['cw']); ww=r.choice(G['ww']); late=[]
    for k in range(nw):
        if real if real is not None else r.random()<.4:
            t,S,_=r.choice(G['W'][ww]); S=shape(S,r,rng,hard*.6); z=r.uniform(.85,1.15); S=[q*z for q in S]; lo,hi=box(S)
            if k: X+=max(biggest*1.35+r.uniform(70,380),r.uniform(230,1000))
            Z+=[q+[X-lo[0],0] for q in S]; X+=hi[0]-lo[0]; T.append(t); continue
        t=text(r); w=cw; C=G['C'][w]; mix=r.random()<.35
        if k: X+=max(biggest*1.35+r.uniform(70,380),r.uniform(230,1000))
        got=''
        for i,ch in enumerate(t):
            v=G['C'][r.choice(G['cw'])] if mix else C
            if ch.isdigit() and (ch not in v or r.random()<.5): v=G['C'][r.choice(G['dw'])]
            if ch not in v: v=next((G['C'][x] for x in r.sample(G['cw'],len(G['cw'])) if ch in G['C'][x]),None)
            if v is None: continue
            S=shape(r.choice(v[ch]),r,rng,hard); z=np.exp(r.gauss(0,.05+.07*hard)); dy=r.gauss(0,18+36*hard); S=[q*z+[0,dy] for q in S]; lo,hi=box(S)
            if got: g=g0*r.uniform(.5,1.5)+r.gauss(0,30); g=min(max(g,-.35*min(hi[0]-lo[0],300)),320); biggest=max(biggest,g); X+=g
            S=[q+[X-lo[0],0] for q in S]; X+=hi[0]-lo[0]; got+=ch
            if len(S)>1 and r.random()<.12: late.append(S.pop())                      # the cross of a t or the dot of an i, done at the end
            if r.random()<.05*(1+hard): q=S[r.randrange(len(S))]; q=hand(q,r,rng,hard)+rng.standard_normal(2)*22; a=r.randint(0,len(q)//3); (late if r.random()<.5 else S).append(q[a:] if r.random()<.5 else q)   # gone over again
            if len(S)>1 and r.random()<.07*hard: a=S.pop(0); b=S.pop(0); S.insert(0,np.concatenate([a,b]))   # the button stayed down
            elif r.random()<.05*hard:
                b=S.pop(); 
                if len(b)>8: m=r.randint(3,len(b)-4); S+=[b[:m],b[m+r.randint(0,1):]]                        # or let go halfway
                else: S.append(b)
            Z+=S
        if not got: return None
        T.append(got); Z+=late; late=[]
    px=r.uniform(38,95)/700; o=[]
    for q in Z:
        q=hand(q,r,rng,hard); q=np.stack([q[:,0]-sl*q[:,1],q[:,1]+dr*q[:,0]],1)*px; o.append(np.round(q) if r.random()<.7 else q)
    return ' '.join(T).lower(),o
def steady(s):
    """the page does the same: even steps, then each point leans toward its neighbours"""
    if len(s)<4: return s
    q=dense(np.asarray(s,np.float32),2.5)
    for _ in range(3): q=np.concatenate([q[:1],(q[:-2]+2*q[1:-1]+q[2:])/4,q[-1:]]) if len(q)>2 else q
    return q
def prep(S):
    """strokes to a row of points: scaled by how tall the writing is, and every stroke filed with the letter it touches, however late it was drawn"""
    S=[steady(np.asarray(s,np.float32)[:,:2]) for s in S if len(s)]; B=[(q[:,0].min(),q[:,1].min(),q[:,0].max(),q[:,1].max()) for q in S]
    A=(min(b[0] for b in B),min(b[1] for b in B),max(b[2] for b in B),max(b[3] for b in B)); hh=max(A[3]-A[1],12.)
    if len(S)>1:
        big=[max(b[2]-b[0],b[3]-b[1])>5 for b in B]
        if any(big):
            a1=min(b[1] for b,g in zip(B,big) if g); a3=max(b[3] for b,g in zip(B,big) if g); keep=[g or b[1]<a1+(a3-a1)*.45 for b,g in zip(B,big)]; S=[s for s,k in zip(S,keep) if k]; B=[b for b,k in zip(B,keep) if k]
    C=[]   # letters so far: [x0,y0,x1,y1,[strokes]]
    m=hh*.08
    for i,b in enumerate(B):
        best=None; bv=0
        for c in C:
            ov=min(b[2],c[2])-max(b[0],c[0])+m; w=min(b[2]-b[0],c[2]-c[0])+m
            if ov>.4*w and ov/w>bv: bv=ov/w; best=c
        if best is None: C.append([*b,[i]])
        else: best[0]=min(best[0],b[0]); best[1]=min(best[1],b[1]); best[2]=max(best[2],b[2]); best[3]=max(best[3],b[3]); best[4].append(i)
    C.sort(key=lambda c:c[0]+c[2]); H=sorted((c[3]-c[1] for c in C),reverse=True); k=(len(H)+1)//2; h=max(sum(H[:k])/k,hh*.35,12.)
    pts=[];sid=[];cid=[];gap=[]; right=None; n=0
    for ci,c in enumerate(C):
        g=0. if right is None else (c[0]-right)/h; right=c[2] if right is None else max(right,c[2])
        for i in c[4]:
            q=dense(S[i],h/11); q=q[:120]; pts.append(q); sid+=[n]*len(q); cid+=[ci]*len(q); gap+=[g]*len(q); n+=1
    q=np.concatenate(pts); y=q[:,1]; x=q[:,0]
    if x.max()-x.min()>2.5*h:   # a line of writing that climbs or sinks is set level
        X=x-x.mean(); k=float(np.clip((X*(y-y.mean())).sum()/max((X*X).sum(),1e-6),-.25,.25)); y=y-k*X
    y0=(y.min()+y.max())/2; return np.stack([(x-x.min())/h,(y-y0)/h,np.array(sid),np.array(cid),np.array(gap)],1).astype(np.float32)
def job(a):
    seed,n,part,hard,real=a; r=random.Random(seed); rng=np.random.default_rng(seed); o=[]
    while len(o)<n:
        l=line(r,rng,real,hard)
        if not l: continue
        q=prep(l[1])
        if len(q)<=NMAX and len(q)>=2*len(l[0]): o.append((l[0],q))
    return o
if __name__=='__main__':
    part=sys.argv[1]; total=int(sys.argv[2]); out=sys.argv[3]; seed0=int(sys.argv[4]) if len(sys.argv)>4 else 0; hard=float(sys.argv[5]) if len(sys.argv)>5 else None; real={'real':True,'made':False}.get(sys.argv[6]) if len(sys.argv)>6 else None
    load(part)
    with Pool(4) as p: R=[x for l in p.imap_unordered(job,[(seed0*10**6+i,100,part,hard,real) for i in range(total//100)]) for x in l]
    off=np.cumsum([0]+[len(q) for _,q in R]); np.savez(HW+'p4/'+out,q=np.concatenate([q for _,q in R]).astype(np.float16),off=off,txt=np.array([t for t,_ in R])); print(len(R),'lines',off[-1]/len(R),'points each', [t for t,_ in R[:12]])
