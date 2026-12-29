import sys,json; sys.path.insert(0,'songs/test'); sys.path.insert(0,'.'); sys.dont_write_bytecode=True
from prep import *; import align
voc=json.load(open('models/vocab.json')); K=json.load(open(T+'key.json',encoding='utf8'))
class Words:
    """Where in the lyrics is the singer? Any line may follow any other, at any tempo."""
    def __init__(s,jump=9.,end=4.,cap=.5,rest=-1.0):
        s.cap,s.rest=cap,rest; tok=[];tau=[];kind=[];line=[];s.first=[];s.last=[]
        for n,(l,w) in enumerate(zip(K['lines'],K['words'])):
            s.first.append(len(tok)); tok.append(-1); tau.append(w[0][0]-.1); kind.append(2); line.append(n)   # rest before the line: anything goes
            for word,(a,b,_) in zip(l['words'],w):
                q=align.spell(word) or ''
                for i,c in enumerate(q):
                    tok.append(voc[c]); tau.append(a+(b-a)*i/len(q)); kind.append(1); line.append(n)
                    tok.append(0); tau.append(a+(b-a)*(i+.5)/len(q)); kind.append(0); line.append(n)
            s.last.append(len(tok)-1)
        s.tok,s.tau,s.kind,s.line=map(np.array,(tok,tau,kind,line)); s.first=np.array(s.first); s.last=np.array(s.last)
        s.jump,s.end=jump,end; N=len(tok); s.p=np.full(N,-1e9); s.p[0]=0
        dbl=np.zeros(N,bool); dbl[2:]=(s.kind[2:]==1)&(s.kind[:-2]==1)&(s.tok[2:]!=s.tok[:-2]); s.skip=dbl
        s.isfirst=np.zeros(N,bool); s.isfirst[s.first]=True
    def hear(s,g):
        for f in g:
            f=f.copy(); f[0]=min(f[0],np.log(np.exp(f[4:]).sum()+1e-12)+s.cap); hum=max(f[0],f[4:].max())+s.rest
            em=np.where(s.kind==2,hum,f[np.maximum(s.tok,0)]); p=s.p
            a=p+np.where(s.kind==1,-.1,0); b=np.concatenate([[-1e9],p[:-1]]); b[s.isfirst]=-1e9; c=np.where(s.skip,np.concatenate([[-1e9]*2,p[:-2]]),-1e9)
            q=np.logaddexp(np.logaddexp(a,b),c)
            ends=np.logaddexp(p[s.last],p[s.last-1]); tot=np.logaddexp.reduce(p); lv=np.logaddexp.reduce(ends)
            into=np.logaddexp(tot-s.jump,lv-s.end)-np.log(len(s.first)); into=np.full(len(s.first),into); into[1:]=np.logaddexp(into[1:],ends[:-1]-.05)
            q[s.first]=np.logaddexp(q[s.first],into); q[s.first+1]=np.logaddexp(q[s.first+1],into)
            q=q+em; s.p=q-np.logaddexp.reduce(q)
        P=np.exp(s.p); by=np.bincount(s.line,P); n=int(by.argmax()); k=s.line==n; return n,float(by[n]),float((P[k]*s.tau[k]).sum()/P[k].sum()),P
def truth(n):
    p=np.load(T+n+'.truth.npy') if n.endswith('cut') else np.load(T+n+'.path.npy'); return lambda t:np.interp(t,np.arange(len(p))*STEP,p)
if __name__=='__main__':
    n=sys.argv[1]; d=np.load(T+n+'.ears.npz'); st=np.array([w[0][0] for w in K['words']]); en=np.array([w[-1][1] for w in K['words']]); tr=truth(n)
    same=[' '.join(l['words']).lower() for l in K['lines']]
    for kw in (dict(),dict(jump=7.),dict(jump=12.),dict(rest=-.6),dict(rest=-1.6),dict(cap=2.)):
        W=Words(**kw); r=[]
        for g,at in zip(d['g'],d['at']):
            l,c,tau,_=W.hear(g); q=float(tr(at-.35)); sung=((q>st+.6)&(q<en)).any()
            if sung: r.append((abs(tau-q)<2.5, same[l]==same[int(np.argmax((q>st+.6)&(q<en)))], c))
        r=np.array(r,float); sure=r[:,2]>.8; print(f"{n} {kw}: right place {r[:,0].mean():.0%}, right words {r[:,1].mean():.0%} | when sure ({sure.mean():.0%} of the time) place {r[sure,0].mean():.0%} words {r[sure,1].mean():.0%}")
