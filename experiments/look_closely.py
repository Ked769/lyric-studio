import sys,json; sys.path[:0]=['.','songs/test']; sys.argv=['x','7b8725e04037a8a3','Sadda Haq','','408','-']
import contextlib,io
b=io.StringIO()
with contextlib.redirect_stdout(b): exec(open('songs/test/check_align.py',encoding='utf8').read())
A,B=float(sys.stdin.readline()),float(sys.stdin.readline())
for l,w in zip(ls,r['words']):
    if A<w[0][0]<B: print(f"sheet {l['start']:6.1f} -> {w[0][0]:6.1f}-{w[-1][1]:6.1f}",' '.join(f"{q}@{x[0]:.1f}({x[2]:.2f})" for q,x in zip(l['words'],w)))
L=d['letters'].astype(np.float32); voc={i:c for c,i in json.load(open('models/vocab.json')).items()}
print('what the aligner hears, half seconds: loudness, letters')
row=[]
for t in np.arange(A,B,.5):
    i=int(t*50); seg=np.exp(L[i:i+25,4:]).max(0); k=[int(x) for x in np.exp(L[i:i+25,4:]).max(1).argsort()[-0:]]
    s='';last=-1
    for f in range(i,i+25):
        k=int(L[f,4:].argmax())+4
        if L[f,k]>np.log(.12) and k!=last: s+=voc[k]
        last=k if L[f,k]>np.log(.12) else -1
    v=V[int(t*16000):int(t*16000)+8000]; row.append(f"{t:.1f}:{np.sqrt((v**2).mean())*100:.0f}:{s}")
for i in range(0,len(row),10): print('  '.join(row[i:i+10]))
