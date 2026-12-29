import sys; sys.path.insert(0,'songs/test'); sys.path.insert(0,'.'); sys.dont_write_bytecode=True
from prep import *; import align
n=sys.argv[1]; x=load(n); y=align.resample(x,16000,44100); v=align.only_vocals(np.stack([y,y]).astype(np.float32),lambda p:None).mean(0); v=align.resample(v,44100,16000)[:len(x)]
v=v*.9+x[:len(v)]*.1        # a stage mic always hears a bit of the band too
(np.clip(v,-1,1)*32767).astype('<i2').tofile(T+n[:-4]+'mic-cut.pcm'); np.save(T+n[:-4]+'mic-cut.truth.npy',np.load(T+n+'.truth.npy')); np.save(T+n[:-4]+'mic-cut.chroma.npy',np.load(T+n+'.chroma.npy')); print('voice isolated')
