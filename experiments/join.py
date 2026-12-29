import sys; sys.path.insert(0,'songs/test'); from words import *
S=np.load(T+'studio.chroma.npy'); st=np.array([w[0][0] for w in K['words']])
def run(n,lo=.8,hi=1.25,ns=19,change=.02,lost=1e-6,lines=0.,sharp=1.8,words=0.,gate=.8,wk={}):
    c=np.load(T+n+'.chroma.npy'); p0=np.load(T+n+'.path.npy') if not n.endswith('cut') else None
    a=0 if p0 is None else int(np.argmax(p0>1)); b=len(c) if p0 is None else int(np.argmax(p0>=min(178,p0.max()-1))); sp=np.linspace(lo,hi,ns); N=len(S); place=np.arange(N)*STEP
    at0=2 if p0 is None else 1; p=np.exp(-.5*((sp-1)/.1)**2)[:,None]*np.exp(-.5*((place-at0)/1.5)**2)[None]+1e-12; p/=p.sum()
    lead=np.zeros(N)                                   # where a band could plausibly jump to: just before a line starts
    for t in st: lead+=np.exp(-.5*((place-t+.3)/.4)**2)
    lead/=lead.sum(); D=np.load(T+n+'.ears.npz') if words else None; W=Words(**wk) if words else None; k=0; out=[]; w0=np.exp(-.5*((sp-1)/.12)**2); w0/=w0.sum()
    for j in range(a,b):
        q=np.empty_like(p)
        for i,v in enumerate(sp):
            u=int(v); f=v-u; q[i]=np.concatenate([np.zeros(u),p[i,:N-u]])*(1-f)+np.concatenate([np.zeros(u+1),p[i,:N-u-1]])*f
        r=q*(1-2*change); r[1:]+=q[:-1]*change; r[:-1]+=q[1:]*change
        r=r*(1-lost-lines)+lost/p.size+lines*np.outer(w0,lead); r*=np.exp(sharp*(S@c[j]))[None]; r/=r.sum()
        if words:
            while k<len(D['at']) and D['at'][k]+.45<=(j+1)*STEP:        # .45 s to think
                l,cf,tau,P=W.hear(D['g'][k]); old=(j+1)*STEP-(D['at'][k]-.35); h=np.histogram(W.tau+old,np.arange(N+1)*STEP,weights=P)[0]; h=np.convolve(h,np.hanning(41),'same'); h/=h.sum()+1e-12
                near=r.sum(0)[max(0,int((tau+old-2.5)/STEP)):int((tau+old+2.5)/STEP)].sum()
                if words<0:                                      # only speak up when sure, and only to disagree
                    if cf>gate and near<.5: g=np.exp(-.5*((place-tau-old)/1.)**2); r=r*(1+words)-words*np.outer(w0,g/g.sum())
                else: r=r*(1-words)+words*np.outer(w0,h)
                r/=r.sum(); k+=1
        p=r; H=p.sum(0); m=int(H.argmax()); lo_,hi_=max(0,m-6),min(N,m+7); out.append((H[lo_:hi_]*np.arange(lo_,hi_)).sum()/H[lo_:hi_].sum()*STEP)
    t=np.arange(a,b)*STEP; q=truth(n)(t); e=np.abs(np.array(out)-q)[60:]; return (e<.5).mean(),(e<2).mean(),np.array(out)-q,q,t
if __name__=='__main__':
    n=sys.argv[1]; G=dict(lo=.65,hi=1.5,ns=25,change=.03,lines=1e-3,sharp=2.6); V={'sure>.8 w.3':dict(G,words=-.3),'sure>.8 w.7':dict(G,words=-.7),'sure>.9 w.7':dict(G,words=-.7,gate=.9),'sure>.7 w.5':dict(G,words=-.5,gate=.7)}

    for k,v in V.items():
        if v.get('words') and not __import__('os').path.exists(T+n+'.ears.npz'): continue
        a,b,e,q,t=run(n,**v); d=np.abs(np.diff(q)); cuts=[i for i in np.where(d>3)[0]]; rec=[]
        for i in cuts: g=np.abs(e[i+1:])<.6; z=next((x for x in range(len(g)-30) if g[x:x+30].all()),None); rec.append(None if z is None else round(z*STEP,1))
        print(f'{n:12s} {k:15s} <.5s {a:.0%}  <2s {b:.0%}  recovers after cuts: {rec}',flush=True)
