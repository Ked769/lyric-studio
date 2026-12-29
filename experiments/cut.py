import sys; sys.path.insert(0,'songs/test'); from prep import *
def stretch(x,rate):
    if rate==1: return x
    n,h=2048,512; w=np.hanning(n); x=np.pad(x,(n,n)); at=np.arange(0,len(x)-n-h,h*rate); ph=None; out=np.zeros(len(at)*h+n); om=2*np.pi*h*np.arange(n//2+1)/n; nm=np.zeros_like(out)
    for i,a in enumerate(at.astype(int)):
        A=np.fft.rfft(x[a:a+n]*w); B=np.fft.rfft(x[a+h:a+h+n]*w); ph=np.angle(A) if ph is None else ph
        out[i*h:i*h+n]+=np.fft.irfft(np.abs(A)*np.exp(1j*ph))*w; nm[i*h:i*h+n]+=w*w; d=np.angle(B)-np.angle(A)-om; ph=ph+om+d-2*np.pi*np.round(d/2/np.pi)
    return (out/np.maximum(nm,.1))[int(n/rate):len(out)-int(n/rate)].astype(np.float32)
for n in ('live14','ruqNB19bE-s'):
    x,p=load(n),np.load(T+n+'.path.npy'); t=np.arange(len(p))*STEP; X=[];Q=[]
    for a,b,r in ((2,35,1),(75,108,1),(55,85,.85),(115,150,1.2)):
        i,j=int(np.argmax(p>=a)),int(np.argmax(p>=b)); y=stretch(x[i*HOP:j*HOP],r); m=len(y)//HOP; X.append(y[:m*HOP]); Q.append(np.interp(np.linspace(i,j,m),np.arange(len(p)),p))
    np.save(T+n+'-cut.truth.npy',np.concatenate(Q)); (np.clip(np.concatenate(X),-1,1)*32767).astype('<i2').tofile(T+n+'-cut.pcm'); np.save(T+n+'-cut.chroma.npy',chroma(np.concatenate(X))); print(n,'cut length %.0fs'%(sum(map(len,X))/R))
