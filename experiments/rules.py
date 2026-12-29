import sys,glob; sys.path.insert(0,'songs/test'); from prep import *; import json
S=np.load(T+'studio.chroma.npy'); K=json.load(open(T+'key.json',encoding='utf8')); st=np.array([w[0][0] for w in K['words']]); N=len(S)
def sound(L):
    x=L[:,4:]/2; x=np.exp(x-x.max(1,keepdims=True)); x/=x.sum(1,keepdims=True); n=len(x)//5; return np.sqrt(x[:n*5].reshape(n,5,-1).mean(1))
g=[f for f in glob.glob('songs/heard/*.npz') if abs(len(np.load(f)['letters'])*.02-189.7)<1.5][0]; A=sound(np.load(g)['letters'].astype(np.float32)); mu=A.mean(0); A=A-mu; A/=np.linalg.norm(A,axis=1,keepdims=True)+1e-6
A=A[np.minimum(np.arange(N)//2,len(A)-1)]                  # one row per .05 s, like the music
def run(n,voice=0.,sharp=2.6,lines=1e-3,change=.03,late=.45,keep=False):
    c=np.load(T+n+'.chroma.npy'); cut=n.endswith('cut'); p0=None if cut else np.load(T+n+'.path.npy'); a=0 if cut else int(np.argmax(p0>1)); b=len(c) if cut else int(np.argmax(p0>=min(178,p0.max()-1))); tr=np.load(T+n+'.truth.npy') if cut else p0
    sp=np.linspace(.65,1.5,25); pl=np.arange(N)*STEP; p=np.exp(-.5*((sp-1)/.1)**2)[:,None]*np.exp(-.5*((pl-(2 if cut else 1))/1.5)**2)[None]+1e-12; p/=p.sum(); lead=sum(np.exp(-.5*((pl-t+.3)/.4)**2) for t in st); lead/=lead.sum(); w0=np.exp(-.5*((sp-1)/.12)**2); w0/=w0.sum(); jump=lines*np.outer(w0,lead)
    ix=np.arange(N); U=[(int(v),v-int(v)) for v in sp]; d=np.load(T+n+'.ears.npz'); k=0; out=[]; sure=[]; m0=np.zeros(A.shape[1]); cnt=0
    while k<len(d['at']) and d['at'][k]<a*STEP: k+=1
    for j in range(a,b):
        q=np.zeros_like(p)
        for i,(u,f) in enumerate(U): q[i,u:]+=p[i,:N-u]*(1-f); q[i,u+1:]+=p[i,:N-u-1]*f
        r=q*(1-2*change); r[1:]+=q[:-1]*change; r[:-1]+=q[1:]*change; r=r*(1-lines)+jump+1e-6/p.size; r*=np.exp(sharp*(S@c[j]))[None]
        while voice and k<len(d['at']) and d['at'][k]+late<=(j+1)*STEP:
            x=sound(d['g'][k]); cnt+=1; m0+=(x.mean(0)-m0)/min(cnt,40); x=x-m0; x/=np.linalg.norm(x,axis=1,keepdims=True)+1e-6; M=x@A.T; end=(j+1)*STEP-(d['at'][k]-.3)
            for i,v in enumerate(sp):
                e=np.zeros(N)
                for h in range(5): o=int(round((end+(4-h)*.1+.05)*v/STEP)); e[o:]+=M[h,:N-o]
                r[i]*=np.exp(voice*e)
            k+=1
        p=r/r.sum(); H=p.sum(0); m=int(H.argmax()); sure.append(H[max(0,m-20):m+21].sum()); u,v=max(0,m-6),min(N,m+7); out.append((H[u:v]*ix[u:v]).sum()/H[u:v].sum()*STEP)
    if keep: return np.array(out),np.array(sure),tr[a:b],cut
    q=tr[a:b]; e=np.array(out)-q; cuts=[i for i in np.where(np.abs(np.diff(q))>3)[0]] if cut else []; rec=[]
    for i in cuts: z=next((x for x in range(i+1,len(e)-30) if (np.abs(e[x:x+30])<.6).all()),None); rec.append(None if z is None else round((z-i)*STEP,1))
    return (np.abs(e[60:])<.5).mean(),(np.abs(e[60:])<2).mean(),rec
if __name__=='__main__':
    n=sys.argv[1]; o,c,q,cut=run(n,.7,keep=True); np.savez(T+n+'.said.npz',o=o,c=c,q=q)
    for need,wait in ((.9,1.5),(.9,.7),(.8,1.),(.8,.6),(.7,.8),(.6,.5),(.95,.3)):
        pl=q[0]; away=0; sh=[]; j=0
        for x,s in zip(o,c):
            pl+=STEP; off=x-pl
            if s>.5 and abs(off)<.8: pl+=off*.2; away=0
            elif s>need and abs(off)>=.8:
                away+=STEP
                if away>wait: pl=x; away=0; j+=1
            else: away=0
            sh.append(pl)
        e=np.array(sh)-q; cuts=[i for i in np.where(np.abs(np.diff(q))>3)[0]] if cut else []; rec=[]
        for i in cuts: z=next((x for x in range(i+1,len(e)-30) if (np.abs(e[x:x+30])<.6).all()),None); rec.append(None if z is None else round(float((z-i)*STEP),1))
        print(f'{n:14s} sure {need} for {wait}s: right {(np.abs(e[60:])<.5).mean():.0%}, <2s {(np.abs(e[60:])<2).mean():.0%}, jumps {j}, recovers {rec}',flush=True)
