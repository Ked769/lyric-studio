// every transition, forced by tag, as a contact sheet and with timings against ordinary frames
const [{listen},{makeDemoSong},{readLyrics,buildTimeline},{createFilm},{profileOf},{CUTS}]=await Promise.all(['audio','demo','lyrics','film','profile','cuts'].map(m=>import(`/js/${m}.js`)));
const a=await listen(await makeDemoSong());
export const make=(name,tone,shuffle=0)=>{const r=readLyrics(`[00:06.00] {${name}} carry me over the wire\n[00:09.00] nobody answers\n[00:12.00]`,58),p=profileOf(a,r.lines,'x',shuffle,tone);return createFilm({audio:a,timeline:buildTimeline(r,a,p),profile:p,title:'x'})};
export function run(tones){
  const names=Object.keys(CUTS),c=document.createElement('canvas');c.id='S';const w=384,h=216;c.width=w*8;c.height=h*names.length/2;const x=c.getContext('2d'),o=document.createElement('canvas');o.width=960;o.height=540;const g=o.getContext('2d',{alpha:false}),err=[],out={};
  const time=(f,t)=>{const s=performance.now();f.draw(g,960,540,t);return performance.now()-s};
  names.forEach((n,i)=>{const f=make(n,tones[i%tones.length],i),l=f.items.find(q=>q.kind==='line');if(!l.cut)return err.push('no cut '+n);
    try{const at=l.cut.from;[.12,.38,.62,.88].forEach((k,j)=>{f.draw(g,960,540,at+k*1.3);x.drawImage(o,(i%2*4+j)*w,Math.floor(i/2)*h,w,h)});
      f.draw(g,960,540,at+.01);let s=performance.now();for(let j=0;j<30;j++)f.draw(g,960,540,at+j/30);g.getImageData(0,0,1,1);const cut=(performance.now()-s)/30;s=performance.now();for(let j=0;j<30;j++)f.draw(g,960,540,at+2.1+j/60);g.getImageData(0,0,1,1);out[n]=[+cut.toFixed(1),+((performance.now()-s)/30).toFixed(1)];
    }catch(e){err.push(n+e.stack.slice(0,250))}});
  document.getElementById('S')?.remove();c.style.cssText='position:fixed;inset:0;max-width:100%;max-height:100%;z-index:9;background:#000';document.body.append(c);return{err,out}
}
