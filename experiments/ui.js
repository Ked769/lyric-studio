// Drives the studio page the way a person would. Keeps your own settings safe while it does.
export const $=i=>document.getElementById(i),wait=ms=>new Promise(r=>setTimeout(r,ms)),IDS=['p9DQINKZxWE','DOqLwO_7WaI','Ar48yzjn1PE','DyzXHRL6F4s']; export let K='song:DOqLwO_7WaI';
export const errs=[];addEventListener('error',e=>errs.push(e.message));addEventListener('unhandledrejection',e=>errs.push(String(e.reason?.stack||e.reason).slice(0,300)));
export const until=async(ok,ms=36000)=>{const t=Date.now();while(!ok()&&Date.now()-t<ms)await wait(200);return ok()};
export async function open(id='DOqLwO_7WaI'){K='song:'+id;sessionStorage.backup||=JSON.stringify([Object.fromEntries(IDS.map(i=>['song:'+i,localStorage['song:'+i]??null])),localStorage.tab??null,localStorage.quality??null]);localStorage.removeItem(K);$('url').value='https://www.youtube.com/watch?v='+id;$('get').requestSubmit();await until(()=>/Every word placed/.test($('status').textContent)||$('status').classList.contains('bad'));return [$('status').textContent,[...$('parts').children].map(b=>b.title)]}
export function restore(){const [a,b,c]=JSON.parse(sessionStorage.backup);for(const [k,v] of [...Object.entries(a),['tab',b],['quality',c]])v===null?localStorage.removeItem(k):localStorage[k]=v;return 'restored'}
export const set=(id,v,ev='change')=>{const e=$(id);if(e.type==='checkbox')e.checked=v;else e.value=v;e.dispatchEvent(new Event(ev,{bubbles:true}))};
export const saved=()=>JSON.parse(localStorage[K]);
export const go=t=>{const r=$('track').getBoundingClientRect(),d=Number($('track').getAttribute('aria-valuemax'));for(const e of ['pointerdown','pointerup'])$('track').dispatchEvent(new PointerEvent(e,{clientX:r.left+r.width*t/d,clientY:r.top+5,bubbles:true,pointerId:1,buttons:1}))};

/** Stills from the film as it is on the page, by seeking the real preview. */
export async function stills(n=20,cols=5){const s=$('stage'),c=document.createElement('canvas'),d=Number($('track').getAttribute('aria-valuemax')),w=480,h=270;c.width=cols*w;c.height=Math.ceil(n/cols)*h;const x=c.getContext('2d');for(let i=0;i<n;i++){go(d*(i+.6)/n);await wait(90);x.drawImage(s,i%cols*w,Math.floor(i/cols)*h,w,h)}document.getElementById('S')?.remove();c.id='S';c.style.cssText='position:fixed;inset:0;max-width:100%;max-height:100%;z-index:99;background:#000';document.body.append(c)}
