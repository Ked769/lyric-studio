# Repeated lines should be sung with roughly the same spacing. How far apart are they?
import sys;sys.path.insert(0,'songs/test')
from held_notes import *
k=sys.argv[1]; out=[]
for h in (0,.015,.03,.06,.1):
    align.HELD=h; ls,r,_=run(k); gaps=[]; seen={}
    for l,w in zip(ls,r['words']):
        rel=np.array([x[0] for x in w])-w[0][0]; ws=[x.lower().strip('.,?!()') for x in l['words']]
        for ws2,rel2 in seen.get(len(ws),[]):
            if len(ws)>2 and sum(a==b for a,b in zip(ws,ws2))>=.6*len(ws): gaps+=list(abs(rel-rel2)[1:])
        seen.setdefault(len(ws),[]).append((ws,rel))
    g=np.array(gaps); out.append(f'  {h}: pairs {len(g)}  median {np.median(g):.3f}  mean {np.minimum(g,2).mean():.3f}  within .15s {np.mean(g<.15):.0%}  off by >.5s {np.mean(g>.5):.0%}')
    if k.startswith('cadaf') and h in (0,.03): out+= ['     '+' '.join(f"{a}@{b[0]:.2f}" for a,b in zip(l['words'],w)) for l,w in zip(ls,r['words']) if 'way' in l['words'] or 'war' in l['words']]
print(SONGS[k][0]+'\n'+'\n'.join(out))
