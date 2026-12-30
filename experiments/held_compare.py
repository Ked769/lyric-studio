import sys;sys.path.insert(0,'songs/test')
from held_notes import *
for k in sys.argv[1:]:
    base=None
    for h in (0,.02):
        align.HELD=h; ls,r,(let,voice)=run(k)
        if not r: print('none');continue
        st=np.array([w[0] for l in r['words'] for w in l]); names=[(l['start'],w) for l in ls for w in l['words']]
        if base is None: base=st;print(SONGS[k][0],len(st),'words'); 
        d=st-base; print(' HELD',h,'moved>.1s:',(abs(d)>.1).sum(),'earlier>.5:',(d<-.5).sum(),'later>.5:',(d>.5).sum())
        if k.startswith('cadaf'): print('   war',[round(s,2) for s,n in zip(st,names) if n[1]=='war'],'own',[round(s,2) for s,n in zip(st,names) if n[1]=='own'])
        if h==.02: print('   ',[(names[i][1],round(base[i],2),round(st[i],2)) for i in np.argsort(-abs(d))[:22] if abs(d[i])>.1])
