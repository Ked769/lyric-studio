import sys,glob; sys.path.insert(0,'songs/test'); from prep import *
f=[g for g in glob.glob('songs/heard/*.npz') if abs(len(np.load(g)['letters'])*.02-189.7)<1.5]; print('studio file found',len(f))
def sound(L,cap): # letters without the "nothing" option, softened, in .1 s steps
    x=L[:,4:]/cap; x=np.exp(x-x.max(1,keepdims=True)); x/=x.sum(1,keepdims=True); n=len(x)//5; x=x[:n*5].reshape(n,5,-1).mean(1); return np.sqrt(x)
A=np.load(f[0])['letters'].astype(np.float32); en=np.array([0])
import json; K=json.load(open(T+'key.json',encoding='utf8')); w=np.zeros(1900)
for l in K['words']:
    w[int(l[0][0]*10):int(l[-1][1]*10)]=1
for n in ('live14mic-cut','live14-cut'):
    d=np.load(T+n+'.ears.npz'); B=d['g'].reshape(-1,d['g'].shape[2]); p=np.load(T+n+'.truth.npy'); t0=d['at'][0]-.8
    for cap in (1,2,3):
        s,l=sound(A,cap),sound(B,cap); mu=s.mean(0); s2=s-mu; l2=l-l.mean(0); s2/=np.linalg.norm(s2,axis=1,keepdims=True)+1e-6; l2/=np.linalg.norm(l2,axis=1,keepdims=True)+1e-6; M=l2@s2.T
        for sec in (4,8):
            m=sec*10; hit=[];hit3=[]
            for j in range(m,len(l),5):
                q=np.interp(t0+j*.1,np.arange(len(p))*STEP,p); qb=np.interp(t0+(j-m)*.1,np.arange(len(p))*STEP,p)
                if q<qb or q-qb>m*.1*1.6 or w[int(qb*10):int(q*10)].mean()<.6: continue
                best=np.full(len(s),-9.)
                for v in np.arange(.7,1.45,.05):
                    off=np.round(np.arange(m)*v).astype(int); idx=np.arange(len(s))[:,None]-off[None]; ok=idx[:,-1]>=0; best=np.where(ok,np.maximum(best,M[j-1-np.arange(m)[None],np.maximum(idx,0)].mean(1)),best)
                o=int(best.argmax()); hit.append(abs(o*.1-q)<2); far=best.copy(); 
                r=best[max(0,int(q*10)-10):int(q*10)+11].max(); far[max(0,int(q*10)-20):int(q*10)+21]=-9; hit3.append(r-far.max())
            print(f'{n:14s} soft {cap} last {sec}s: finds the right place {np.mean(hit):.0%} of {len(hit)} tries, lead over best wrong place {np.median(hit3):+.3f}')
