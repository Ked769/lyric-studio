import sys,json,re,time; sys.path[:0]=['.','experiments']
import numpy as np, align, server
from speech import measure
def regions(m,L):
    """talk: (start,end) list; quiet mask per letter frame"""
    n=len(L); T=np.arange(0,m['n']-4,1.); talk=np.zeros(n,bool)
    for t in T:
        a,b=int(t*100),int((t+6)*100); q=m['clear'][int(t*50):int((t+6)*50)]; vo=m['voiced'][a:b]
        on=(q>.5)&(np.concatenate(([0],q[:-1]))<=.5)
        if m['held'][a:b].sum()<.25*max(1,vo.sum()) and on.sum()/6>1.9: talk[int((t+1)*50):int((t+5)*50)]=True
    rms=np.sqrt(np.convolve(m['rms']**2,np.ones(100)/100,'same'))[::2][:n]; rms=np.pad(rms,(0,n-len(rms)))
    return talk,rms/np.percentile(rms,90)
def emissions(letters,lines,vocab,penalty):
    """best score of singing line i when it starts at frame s, against 'some other sound'"""
    T=len(letters); anyl=np.maximum(letters[:,4:].max(1),letters[:,0]); star=letters.shape[1]
    tok=[];first=[];last=[]
    for l in lines:
        t=[vocab.get(c,-1) for w in l['words'] for c in (align.spell(w) or '')]; t=[x for x in t if x>=0] or [4]
        first.append(len(tok)); tok+=t; last.append(len(tok)-1)
    tok=np.array(tok);first=np.array(first);last=np.array(last);n=len(tok)
    E=np.full((len(lines),T),-1e9,np.float32)
    # backwards in time; state k: letter k being sung, gap k: silence right after letter k
    on=np.full(n,-1e9,np.float32); gap=np.full(n,-1e9,np.float32); B=2.6
    isl=np.zeros(n,bool); isl[last]=True
    for t in range(T-1,-1,-1):
        em=letters[t,tok]-anyl[t]-penalty[t]; bl=letters[t,0]-anyl[t]-.12-penalty[t]*.3
        nxt=np.append(on[1:],-1e9); nxt[last]=-1e9; ng=np.append(gap[:-1],-1e9)
        enter=np.where(isl,0,np.maximum(nxt,gap))
        new_on=np.maximum(on,enter+B)+em
        new_gap=np.maximum(gap,np.where(isl,-1e9,nxt))+bl
        on,gap=new_on.astype(np.float32),new_gap.astype(np.float32)
        E[:,t]=on[first]
    return E
def place(E,lines,step=5,C=14.,k=1.5,whole=False):
    """choose a start for every line. lines keep their distance from the sheet unless a jump pays off"""
    T=E.shape[1]//step; e=E[:,:T*step].reshape(len(E),T,step).max(2); e=e-np.median(e,1)[:,None]; W=30
    score=e[0]-0.; back=[]
    timed=not lines[0].get('anywhere'); dt=step*.02
    for i in range(1,len(lines)):
        gap=(lines[i]['start']-lines[i-1]['start']) if timed else max(1.,.42*len(lines[i-1]['words']))
        g=int(round(gap/dt)); low=max(1,int(.13*len(lines[i-1]['words'])/dt))
        pm=np.maximum.accumulate(score); arg=np.where(score==pm,np.arange(T),0); arg=np.maximum.accumulate(arg)
        best=np.full(T,-1e9);frm=np.zeros(T,int); best[low:]=pm[:T-low]-C; frm[low:]=arg[:T-low]
        for d in range(-W,W+1):
            s=g+d
            if s<low or s>=T: continue
            c=score[:T-s]-(k*(abs(d)*dt) if timed else .35*k*abs(d)*dt); b=c>best[s:]; best[s:][b]=c[b]; frm[s:][b]=np.arange(T-s)[b]
        back.append(frm); score=best+e[i]
    total=float(score.max()); at=int(score.argmax()); out=[at]
    for f in reversed(back): at=int(f[at]); out.append(at)
    return np.array(out[::-1])*dt,total
def parse(text,dur):
    raw=[]
    for l in text.splitlines():
        m=re.match(r'^\[(\d+):([\d.]+)\](.*)',l); t=float(m[1])*60+float(m[2]) if m else None; raw.append((t,[x for x in (m[3] if m else l).split() if re.search(r'\w',x)]))
    timed=raw[0][0] is not None
    return [{'words':w,'start':t if timed else 0,'limit':(raw[i+1][0] if i+1<len(raw) else dur) if timed else dur,'anywhere':not timed} for i,(t,w) in enumerate(raw) if w]
if __name__=='__main__':
    f,title,artist,dur,cap=sys.argv[1:6]; dur=float(dur); d=np.load(f'songs/heard/{f}.npz'); L=d['letters'].astype(np.float32); m=measure(f'songs/heard/{f}.npz'); vocab=json.loads(open('models/vocab.json',encoding='utf8').read())
    vs=server.find_lyrics(title,artist,dur,['A.R. Rahman','Mohit Chauhan','ROCKSTAR']); v=vs[0]; ls=parse(v['lyrics'],dur); talk,q=regions(m,L)
    e=np.flatnonzero(np.diff(np.concatenate(([0],talk,[0])))).reshape(-1,2)*.02; print(title,v['source'],v['script'],len(ls),'lines; talk',[(int(a),int(b)) for a,b in e])
    quiet=np.clip((.35-q)/.2,0,1)
    import difflib
    E=emissions(L,ls,vocab,3*talk+1.2*quiet); timed=not ls[0]['anywhere']; sheet=np.array([l['start'] for l in ls])
    if cap!='-':
        h=json.load(open(cap,encoding='utf8')); hk=[(server.skeleton(w),t) for t,w,_ in h if server.skeleton(w)]; truth={}
        for n,l in enumerate(ls):
            sk=[server.skeleton(w) for w in l['words'] if server.skeleton(w)]
            if len(sk)<2: continue
            c=[(sum(difflib.SequenceMatcher(None,a,b[0]).ratio() for a,b in zip(sk,hk[j:j+len(sk)]))/len(sk),hk[j][1]) for j in range(len(hk)-len(sk)+1)]; c=[z for z in c if z[0]>.75]
            if len(c)==1: truth[n]=c[0][1]
    for C,k in ((14,1.5),(20,5),(30,5),(30,10),(1e6,10)):
        s,tot=place(E,ls,C=C,k=k if timed else 1.5); off=s-sheet; r=np.round(off).astype(int); runs=[]
        for o in r:
            if runs and abs(runs[-1][0]-o)<=1: runs[-1][1]+=1
            else: runs.append([o,1])
        a='' if cap=='-' else f" captions {np.mean([abs(s[n]-t)<1 for n,t in truth.items()]):.0%} of {len(truth)}"
        print(f'  C{C:g} k{k}: total {tot:.0f}{a}',' '.join(f'{o}x{n}' for o,n in runs) if timed else ' '.join(f'{x:.0f}' for x in s))
