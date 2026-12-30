import sys,json,time,difflib; sys.path[:0]=['.','songs/test']
import numpy as np, align, server
from find_lines import parse
f,title,artist,dur,cap=sys.argv[1:6]; d=np.load(f'songs/heard/{f}.npz'); V=d['voice'].astype(np.float32)/32768
align.listen=lambda pcm:(d['letters'].astype(np.float32),V)
MIX=json.load(open('songs/test/mix.json')); m=MIX.get(f)
align.whole_level=lambda pcm,n:np.interp(np.arange(n)*.02,np.arange(len(m))*2+1,np.array(m)/1000) if m else np.full(n,.3)
import os,pickle
P=f'songs/test/lyr-{title}-{dur}.pkl'
if not os.path.exists(P): pickle.dump(server.find_lyrics(title,artist,float(dur),['A.R. Rahman','Mohit Chauhan','ROCKSTAR'])[0],open(P,'wb'))
v=pickle.load(open(P,'rb')); ls=parse(v['lyrics'],float(dur)); t=time.time(); r=align.align(b'',ls)
print(title,len(ls),'lines',round(time.time()-t,1),'s | shift',r['shift'],'jumps',r['jumps'],'scenes',r['scenes'],'empty',r['empty'])
gone=[i for i,w in enumerate(r['words']) if not w]; print('  left out',[' '.join(ls[i]['words']) for i in gone]); ls=[l for i,l in enumerate(ls) if i not in gone]; r['words']=[w for w in r['words'] if w]; st=[w[0][0] for w in r['words']]
if not ls[0]['anywhere']:
    runs=[]
    for l,s in zip(ls,st):
        o=round(s-l['start'])
        if runs and abs(runs[-1][0]-o)<=1: runs[-1][1]+=1
        else: runs.append([o,1])
    print('  offsets',' '.join(f'{o}x{n}' for o,n in runs))
else: print('  starts',' '.join(f'{s:.0f}' for s in st))
if cap!='-':
    hk=[(server.skeleton(w),t) for t,w,_ in json.load(open(cap,encoding='utf8')) if server.skeleton(w)]; bad=[];n=0
    for l,s in zip(ls,st):
        sk=[server.skeleton(w) for w in l['words'] if server.skeleton(w)]
        if len(sk)<2: continue
        c=[(sum(difflib.SequenceMatcher(None,a,b[0]).ratio() for a,b in zip(sk,hk[j:j+len(sk)]))/len(sk),hk[j][1]) for j in range(len(hk)-len(sk)+1)]; c=[z for z in c if z[0]>.75]
        if len(c)==1: n+=1; bad.append(round(s-c[0][1],2))
    print('  against captions',n,'within .5s',f'{np.mean(np.abs(bad)<np.array(.5)):.0%}',bad)
    print('  words during dialogue:',sum(1 for l in r['words'] for w in l if any(a+1<w[0]<b-1 for a,b in ((40.5,70),(245,290)))))
