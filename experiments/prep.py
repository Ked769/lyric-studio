import sys; import numpy as np
R=16000; STEP=.05; HOP=800; SIZE=6144; T='songs/test/'
def load(n): return np.fromfile(T+n+'.pcm','<i2').astype(np.float32)/32768
W=np.sin(np.pi/2*np.arange(SIZE)/SIZE)*np.linspace(.3,1,SIZE); fr=np.fft.rfftfreq(SIZE,1/R); U=(fr>80)&(fr<2500); N=np.round(12*np.log2(fr[U]/440)).astype(int)%12; FO=np.zeros((12,U.sum())); FO[N,np.arange(U.sum())]=1
def chroma(x):
    x=np.concatenate([np.zeros(SIZE,np.float32),x]); out=[]; last=np.zeros(12); loud=.02
    for e in range(SIZE+HOP,len(x)+1,HOP):
        s=x[e-SIZE:e]; lv=np.sqrt((s[-HOP:]**2).mean()); loud=max(.002,loud*.9985,lv); p=np.abs(np.fft.rfft(s*W*.12/loud))[U]; t=FO@np.log1p(p*4); f=np.maximum(0,t-last); last=last*.6+t*.4; t=t-t.min()
        out.append(np.concatenate([t/(np.linalg.norm(t)+1e-6),.6*f/(np.linalg.norm(f)+1e-6)]))
    return np.array(out,np.float32)
def dtw(s,l):
    C=1-s@l.T; n,m=C.shape; D=np.full((n+1,m+1),1e9,np.float32); D[0]=0; P=np.zeros((n+1,m+1),np.int8)
    for j in range(1,m+1):
        c=C[:,j-1]; a=np.stack([D[:-1,j-1]+c,np.concatenate([[1e9],D[:-2,j-1]])+c+.02,D[1:,j-1]+c+.02]); k=a.argmin(0); D[1:,j]=a[k,np.arange(n)]; P[1:,j]=k
    i=int(D[n-300:,m].argmin()+n-300); j=m; path=np.zeros(m)
    while j>0 and i>0: path[j-1]=i; i-=[1,2,0][P[i,j]]; j-=1
    return path*STEP
if __name__=='__main__':
    n=sys.argv[1]; x=load(n); c=chroma(x); s=chroma(load('studio')); np.save(T+n+'.chroma.npy',c)
    if n!='studio':
        p=dtw(s,c); np.save(T+n+'.path.npy',p); t=np.arange(len(p))*STEP; ok=(p>20)&(p<170); on=t[ok]; a=np.polyfit(on,p[ok],1); fit=np.mean([s[int(q/STEP)]@v for q,v in zip(p[ok],c[ok])]); print(f'{n:12s} song at {on[0]:.0f}-{on[-1]:.0f}s speed {a[0]:.2f} match {fit:.2f} biggest leap {np.abs(p[ok]-np.polyval(a,on)).max():.1f}s')
    else: print('studio ok')
