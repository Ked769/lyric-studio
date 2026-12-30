import json,re,sys,numpy as np
sys.path.insert(0,'.')
import align,server
from pathlib import Path
SONGS={'cadaf752a9cad8eb':('Bloodbath','Polyphia',231),'24667411a82991be':('Memento Mori','Polyphia',189),'a7bdfd1b536ac580':('Rains in Heaven','NCT DREAM',245)}
C=Path('songs/test/lrc');C.mkdir(exist_ok=True)
def lines(k):
    f=C/(k+'.lrc')
    if not f.exists(): f.write_text(server.find_lyrics(*SONGS[k])[0],encoding='utf8')
    raw=[(int(m[1])*60+float(m[2]),m[3]) for m in re.finditer(r'^\[(\d+):([\d.]+)\](.*)$',f.read_text(encoding='utf8'),re.M)]
    return [{'words':[w for w in t.split() if re.search(r'\w',w)],'start':s,'limit':raw[i+1][0] if i+1<len(raw) else SONGS[k][2]} for i,(s,t) in enumerate(raw) if re.search(r'\w',t)]
def run(k):
    d=np.load(f'songs/heard/{k}.npz'); L=d['letters'].astype(np.float32),d['voice'].astype(np.float32)/32768
    align.listen=lambda pcm:L
    ls=lines(k); return ls,align.align(b'',ls),L
if __name__=='__main__':
    ls,r,(let,voice)=run('cadaf752a9cad8eb'); print('shift',r['shift'])
    for l,w in zip(ls,r['words']):
        if 'war' in l['words'] : print(l['start'],l['limit'],[(a,*b) for a,b in zip(l['words'],w)])
    v={i:c for c,i in json.loads(open('models/vocab.json').read()).items()}
    for a,b in ((75,84.5),):
        for t in np.arange(a,b,.1):
            i=int(t/.02); seg=np.exp(let[i:i+5]).mean(0); top=np.argsort(-seg)[:4]
            wv=voice[int(t*16000):int(t*16000)+1600]; print(f'{t:.1f} {np.sqrt((wv**2).mean()):.3f}',' '.join(f'{v.get(j,j)}:{seg[j]:.2f}' for j in top), end=' | ' if int(t*10)%2 else '\n')
