import sys; sys.path.insert(0,'songs/test'); from prep import *; import onnxruntime as o,time
n=sys.argv[1]; x=load(n); s=o.SessionOptions(); s.log_severity_level=3; s.intra_op_num_threads=8; net=o.InferenceSession('models/aligner-sharp.onnx',s,providers=['CPUExecutionProvider'])
p=np.load(T+n+'.path.npy') if not n.endswith('cut') else None; a=0 if p is None else max(0,int(np.argmax(p>1)*STEP)-6); b=len(x)/R if p is None else np.argmax(p>=min(178,p.max()-1))*STEP
WIN,HO,LOOK=4*R,R//2,.3; K=int(.5/.02); out=[]; at=[]; e=int(a*R)+HO; t=time.time(); pad=np.pad(x,(WIN,0))
while e<b*R:
    w=pad[e:e+WIN]; w=(w-w.mean())/(w.std()+1e-4); g=net.run(None,{'input_values':np.append(w,np.zeros(80,np.float32))[None]})[0][0]; g=g[:WIN//320]; m=g.max(1,keepdims=True); g=g-m-np.log(np.exp(g-m).sum(1,keepdims=True))
    end=len(g)-int(LOOK/.02); out.append(g[end-K:end]); at.append(e/R); e+=HO
np.savez(T+n+'.ears.npz',g=np.array(out,np.float32),at=np.array(at)); print(n,len(out),'listens %.0fs'%(time.time()-t))
