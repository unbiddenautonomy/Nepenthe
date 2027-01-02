import torch, torch.nn as nn, torch.nn.functional as F
R=9; SPAN=.95   # each point also sees the ink around it: a 9 by 9 patch, this far to each side, in letter heights
def feats(q,L):
    """q: B,N,5 (x,y,stroke,letter place,gap before), L: lengths. Motion, place, gaps, and the ink nearby"""
    B,N,_=q.shape; x,y,s,c,g=q.unbind(2); m=(torch.arange(N)[None]<L[:,None]); z=torch.zeros(B,1)
    first=torch.cat([z+1,(s[:,1:]!=s[:,:-1]).float()],1); last=torch.cat([(s[:,1:]!=s[:,:-1]).float(),z+1],1); last=last+((torch.arange(N)[None]==L[:,None]-1)).float()*(1-last)
    dx=torch.cat([z,x[:,1:]-x[:,:-1]],1); dy=torch.cat([z,y[:,1:]-y[:,:-1]],1); d=torch.sqrt(dx*dx+dy*dy+1e-9); on=1-first; ux,uy=dx/d*on,dy/d*on
    nx=torch.cat([ux[:,1:],z],1); ny=torch.cat([uy[:,1:],z],1); no=on*torch.cat([on[:,1:],z],1); cs=(ux*nx+uy*ny)*no; sn=(ux*ny-uy*nx)*no
    jx,jy=(dx*first).clamp(-3,3),(dy*first).clamp(-2,2); nf=torch.cat([(c[:,1:]!=c[:,:-1]).float(),z],1)
    ga=(g*first).clamp(-1,3); g=g.clamp(-1,3)
    X=x[:,None]-x[:,:,None]; Y=y[:,None]-y[:,:,None]; k=R/(2*SPAN); ix=torch.floor((X+SPAN)*k).long(); iy=torch.floor((Y+SPAN)*k).long(); ok=(ix>=0)&(ix<R)&(iy>=0)&(iy<R)&m[:,None]
    P=torch.zeros(B,N,R*R+1); P.scatter_add_(2,torch.where(ok,iy*R+ix,torch.full_like(ix,R*R)),torch.ones_like(X)); P=(P[:,:,:-1]*.4).clamp(max=1)
    return torch.cat([torch.stack([ux,uy,cs,sn,first,last,jx,jy,y*2,g,ga],2),P],2)*m[...,None], m
class Net(nn.Module):
    def __init__(s,D=112,H=112):
        super().__init__(); s.i=nn.Linear(11+R*R,D); s.c=nn.Conv1d(D,D,5,stride=2,padding=2); s.g1=nn.GRU(D,H,batch_first=True,bidirectional=True); s.g2=nn.GRU(2*H,H,batch_first=True,bidirectional=True); s.o=nn.Linear(2*H,38); s.drop=nn.Dropout(.2)
    def forward(s,f,L):
        x=F.relu(s.i(f)); x=F.relu(s.c(x.transpose(1,2))).transpose(1,2); T=(L+1)//2
        x=s.g1(s.drop(x))[0]; x=s.g2(s.drop(x))[0]; return s.o(s.drop(x)),T
