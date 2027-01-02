# Makes the practice sheets for the handwriting reader: small pictures of words, numbers and letters, 32 px tall.
import gzip, json, glob, random, re, sys, io, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from fontTools.ttLib import TTFont
from skimage.morphology import skeletonize
from multiprocessing import Pool
HW='/home/user/hw/'; NM=HW+'fontpk/node_modules/'; AB='0123456789abcdefghijklmnopqrstuvwxyz'; ALL='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
HOLD={'patrick-hand','indie-flower','handlee','coming-soon','gochi-hand','reenie-beanie','over-the-rainbow','comic-neue'}; HOLDS={'EMSNixish','EMSElfin'}
def idx(p,off): return np.frombuffer(gzip.open(HW+'data/'+p).read(),np.uint8,offset=off)
def emnist(part):
    y=idx(f'byclass-{part}-labels-idx1.gz',8); X=idx(f'byclass-{part}-images-idx3.gz',16).reshape(-1,28,28); rng=np.random.default_rng(1); out={}
    for c in range(62):
        i=np.where(y==c)[0]; out[ALL[c]]=X[rng.permutation(i)[:3500 if part=='train' else 600]].transpose(0,2,1).copy()
    return out
def words():
    o=[]
    for k,w in ((10,5),(20,3),(35,1)):
        l=[x for x in json.load(open(NM+f'wordlist-english/english-words-{k}.json')) if re.fullmatch('[a-z]{2,11}',x)]; random.Random(k).shuffle(l); o+=l[:6000]*w
    return o
def strokes():
    F={}
    for p in glob.glob(NM+'hersheytext/svg_fonts/EMS*.svg')+[NM+'hersheytext/svg_fonts/HersheySans1.svg',NM+'hersheytext/svg_fonts/HersheyScript1.svg']:
        t=open(p).read(); g={}
        for m in re.finditer(r'<glyph\b([^>]*)>',t):
            a=dict(re.findall(r'([\w-]+)="([^"]*)"',m[1])); u=a.get('unicode','')
            if len(u)==1 and u in ALL:
                s=[]; q=re.findall(r'([ML])\s*(-?[\d.]+)[ ,]+(-?[\d.]+)',a.get('d',''))
                for c,x,y in q:
                    if c=='M': s.append([])
                    s[-1].append((float(x),-float(y)))
                if s: g[u]=(s,float(a.get('horiz-adv-x',500)))
        if len(g)>=60: F[os.path.basename(p)[:-4]]=g
    return F
def text(r,W):
    k=r.random()
    if k<.58: s=r.choice(W)
    elif k<.66: s=''.join(r.choice(AB[10:]) for _ in range(r.randint(2,7)))
    elif k<.84: s=''.join(r.choice(AB[:10]) for _ in range(min(7,1+int(r.expovariate(.5)))))
    elif k<.98: s=r.choice(AB)
    else: s=r.choice(W)[:5]+r.choice(AB[:10])
    c=r.random(); return s if c<.55 else s.capitalize() if c<.72 else s.upper()
def fit(a):
    # the same rule the page uses: crop to the ink, then 28 px tall, or as wide as fits
    ys,xs=np.where(a>60)
    if len(ys)==0: return None
    im=Image.fromarray(a[ys.min():ys.max()+1,xs.min():xs.max()+1]); w,h=im.size; s=min(28/h,312/w); w2,h2=max(1,round(w*s)),max(1,round(h*s))
    im=im.resize((w2,h2),Image.BOX if s<1 else Image.BILINEAR); o=np.zeros((32,w2+8),np.uint8); y=(32-h2)//2; o[y:y+h2,4:4+w2]=np.asarray(im); return o
def pen(polys,r,width=None):
    # draw pen strokes the way the page does: even width, round ends
    P=np.concatenate([np.array(p,float) for p in polys]); lo,hi=P.min(0),P.max(0); w,h=np.maximum(hi-lo,1e-3); lw=width or r.uniform(1.9,3.5); s=min((28-lw)/h,(312-lw)/w); s=min(s,28/ max(w,h) if max(w,h)<1e-2 else s)
    W=int(np.ceil(w*s+lw))+8; H=h*s+lw; K=4; im=Image.new('L',(W*K,32*K)); d=ImageDraw.Draw(im); oy=(32-H)/2+lw/2; q=lw*K/2
    for p in polys:
        a=[(((x-lo[0])*s+4+lw/2)*K,((y-lo[1])*s+oy)*K) for x,y in p]
        if len(a)>1: d.line(a,fill=255,width=max(1,round(lw*K)),joint='curve')
        for x,y in (a[0],a[-1]): d.ellipse((x-q,y-q,x+q,y+q),fill=255)
    return np.asarray(im.resize((W,32),Image.BOX))
def wob(r):
    # a slow, smooth wobble, so that no two copies of a letter are alike
    f=[(r.gauss(0,1),r.uniform(.4,1.8),r.uniform(0,6.3),r.uniform(.4,1.8)) for _ in range(6)]
    return lambda x,y,a:(x+a*sum(g*np.sin(u*x+p+v*y) for g,u,p,v in f[:3]),y+a*sum(g*np.sin(u*x+p+v*y) for g,u,p,v in f[3:]))
def by_strokes(s,F,r):
    if r.random()<.15: f=None
    else: f=F[r.choice(list(F))]
    out=[]; X=0; sl=r.uniform(-.15,.35); amp=r.uniform(.0,.06); gap=r.uniform(-.03,.22); rise=r.uniform(-.08,.08)
    for ch in s:
        g=(f or F[r.choice(list(F))]).get(ch)
        if not g: return None
        ks=r.uniform(.85,1.15); kw=r.uniform(.8,1.25); wb=wob(r); dy=r.gauss(0,.03); rot=r.gauss(0,.05); mn=min(x for st in g[0] for x,_ in st); mx=max(x for st in g[0] for x,_ in st)
        for st in g[0]:
            pts=[]
            for (x0,y0),(x1,y1) in zip(st,st[1:] or st):
                n=max(1,int(np.hypot(x1-x0,y1-y0)/60))
                for i in range(n): pts.append((x0+(x1-x0)*i/n,y0+(y1-y0)*i/n))
            pts.append(st[-1]); q=[]
            for x,y in pts:
                x=(x-mn)/1000*kw*ks; y=y/1000*ks; x,y=wb(x*4,y*4,amp*4); x/=4; y/=4; x,y=x-rot*y,y+rot*x; q.append((X+x-sl*y,y+dy+rise*X))
            if len(q)>5 and r.random()<.3: q=q[r.randint(0,1):len(q)-r.randint(0,1)]
            out.append(q)
        X+=max(.06,(mx-mn)/1000*kw*ks)+gap*r.uniform(.6,1.4)+.06
    return pen(out,r)
def by_font(s,fonts,r):
    f=r.choice(fonts)
    if any(ord(c) not in f[1] for c in s): return None
    font=ImageFont.truetype(io.BytesIO(f[0]),r.choice((44,52,60))); sp=r.uniform(-1,9); X=30.; im=Image.new('L',(int(font.getlength(s)+len(s)*10+90),150)); d=ImageDraw.Draw(im); L=None
    for i,c in enumerate(s):
        y=30+r.gauss(0,1.3); d.text((X,y),c,font=font,fill=255); X+=(font.getlength(s[:i+1])-font.getlength(s[:i]))+sp*r.uniform(.6,1.4)
    k=r.uniform(-.12,.3); ro=r.uniform(-.06,.06); im=im.transform(im.size,Image.AFFINE,(1,k,-k*75,ro,1,-ro*im.size[0]/2),Image.BILINEAR); a=np.asarray(im)
    if r.random()<.5: # keep only the middle of each line, then draw it again with an even pen
        sk=skeletonize(a>110); ys,xs=np.where(sk)
        if len(ys)==0: return None
        w=max(2,round((ys.max()-ys.min()+1)/28*r.uniform(1.9,3.3))); a=np.asarray(Image.fromarray((sk*255).astype(np.uint8)).resize(im.size)); d=Image.new('L',im.size); D=ImageDraw.Draw(d)
        for y,x in zip(ys,xs): D.ellipse((x-w/2,y-w/2,x+w/2,y+w/2),fill=255)
        a=np.asarray(d)
    return fit(a)
ASC=set('bdfhklijt'); DES=set('gpqy')
def by_emnist(s,E,r):
    X=6.; H=150; items=[]; x_h=r.uniform(.5,.68); gap=r.uniform(-3,13); cap=60
    for c in s:
        a=E[c][r.randrange(len(E[c]))]; ys,xs=np.where(a>80)
        if len(ys)==0: return None
        a=a[ys.min():ys.max()+1,xs.min():xs.max()+1]; h=cap*r.uniform(.9,1.1); b=0
        if c.islower():
            if c in DES: h=cap*x_h*1.5*r.uniform(.9,1.1); b=.33
            elif c not in ASC: h=cap*x_h*r.uniform(.9,1.12)
            elif c=='t': h=cap*r.uniform(.75,1)
        w=max(3,int(a.shape[1]*h/a.shape[0]*r.uniform(.85,1.15)))
        if a.shape[1]/a.shape[0]>1.6 or w>cap*1.4: w=int(min(w,cap*1.2))
        items.append((Image.fromarray(a).resize((w,int(h)),Image.BILINEAR),X,75+b*h-h+r.gauss(0,2.5)+25)); X+=w+gap*r.uniform(.5,1.5)+2
    im=np.zeros((H,int(X)+70),np.uint8)
    for g,x,y in items:
        x,y=int(max(0,x)),int(max(0,y)); g=np.asarray(g); p=im[y:y+g.shape[0],x:x+g.shape[1]]; np.maximum(p,g[:p.shape[0],:p.shape[1]],out=p)
    I=Image.fromarray(im); k=r.uniform(-.1,.25); a=np.asarray(I.transform(I.size,Image.AFFINE,(1,k,-k*75,0,1,0),Image.BILINEAR))
    if r.random()<.6: # as above: an even pen line
        sk=skeletonize(a>100); ys,xs=np.where(sk)
        if len(ys)==0: return None
        w=max(2,round((ys.max()-ys.min()+1)/28*r.uniform(1.9,3.3))); d=Image.new('L',I.size); D=ImageDraw.Draw(d)
        for y,x in zip(ys,xs): D.ellipse((x-w/2,y-w/2,x+w/2,y+w/2),fill=255)
        a=np.asarray(d)
    return fit(a)
def load(test):
    G['W']=words(); G['S']={k:v for k,v in strokes().items() if (k in HOLDS)==test}; G['E']=emnist('test' if test else 'train'); G['F']=[]
    for d in sorted(glob.glob(NM+'@fontsource/*')):
        n=os.path.basename(d)
        if (n in HOLD)!=test: continue
        for p in sorted(glob.glob(d+f'/files/{n}-latin-[47]00-normal.woff2')):
            f=TTFont(p); f.flavor=None; b=io.BytesIO(); f.save(b); G['F'].append((b.getvalue(),set(f.getBestCmap())))
G={}
def job(a):
    seed,n,kind=a; r=random.Random(seed); np.random.seed(seed); out=[]
    while len(out)<n:
        s=text(r,G['W']); k=kind or r.choices('sfe',(.38,.34,.28))[0]
        try: a=by_strokes(s,G['S'],r) if k=='s' else by_font(s,G['F'],r) if k=='f' else by_emnist(s,G['E'],r)
        except Exception as e: 
            if seed==0: print(k,s,repr(e)); 
            continue
        if a is None or a.shape[1]>320 or a.shape[1]<8: continue
        out.append((s,k,a))
    return out
def main():
    test=sys.argv[1]=='test'; total=int(sys.argv[2]); load(test); print('fonts',len(G['F']),'stroke fonts',list(G['S']),'words',len(set(G['W'])),flush=True)
    with Pool(4) as p: R=[x for l in p.imap_unordered(job,[((10**6 if test else 0)+i,200,'') for i in range(total//200)]) for x in l]
    off=np.cumsum([0]+[a.shape[1] for _,_,a in R]); np.savez(HW+f'data/{sys.argv[1]}.npz',px=np.concatenate([a for *_,a in R],1),off=off,txt=np.array([s for s,*_ in R]),kind=np.array([k for _,k,_ in R])); print(len(R),'pictures, mean width',off[-1]/len(R))
if __name__=='__main__': main()
