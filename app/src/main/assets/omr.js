/* OMR answer sheet */
const OPTS=['A','B','C','D'];
let OMR={count:50,marks:{},key:{},step:1,scroll:0};
try{OMR=TPStore.sanitizeOmr(JSON.parse(TPStore.read('deskO','null')))}catch(e){OMR=TPStore.sanitizeOmr(null)}
function saveO(){TPStore.write('deskO',JSON.stringify({count:OMR.count,marks:OMR.marks,key:OMR.key,step:OMR.step}))}
const omrSrc=()=>OMR.step===3?OMR.key:OMR.marks;
function renderCell(cell,q,v){
 cell.textContent='';
 const b=document.createElement('b');b.textContent=String(q);cell.appendChild(b);
 const row=document.createElement('div');row.className='obub';
 for(const o of OPTS){const btn=document.createElement('button');btn.className='ob';btn.dataset.o=o;btn.setAttribute('aria-pressed',v===o?'true':'false');btn.textContent=o;row.appendChild(btn)}
 cell.appendChild(row)}
const secList=n=>{const o=[];for(let s=1;s<=n;s+=50)o.push([s,Math.min(n,s+49)]);return o};
const bubHtml=v=>`<div class="obub">${OPTS.map(o=>`<button class="ob" data-o="${o}" aria-pressed="${v===o}">${o}</button>`).join('')}</div>`;
function secCounts(a){const src=omrSrc();let n=0;for(let q=a;q<=Math.min(OMR.count,a+49);q++)if(src[q])n++;return n+' marked'}
function secGridHtml(){return secList(OMR.count).map(([a,b])=>`<section class="osec" data-a="${a}"><div class="osech"><span>Questions ${a}–${b}</span><span>0 marked</span></div><div class="ogrid" data-a="${a}"></div></section>`).join('')}
function fillSection(el){if(!el||el.dataset.done)return;const a=+el.dataset.a,grid=el.querySelector('.ogrid'),src=omrSrc();
 grid.textContent='';
 for(let q=a;q<=Math.min(OMR.count,a+49);q++){const cell=document.createElement('div');cell.className='oq';cell.dataset.q=String(q);renderCell(cell,q,src[q]||'');grid.appendChild(cell)}
 el.dataset.done='1';const sp=el.querySelector('.osech span:last-child');if(sp)sp.textContent=secCounts(a)}
function fillVisible(){const box=$('#obody').getBoundingClientRect();document.querySelectorAll('#obody .osec').forEach(el=>{const r=el.getBoundingClientRect();if(r.bottom>box.top-700&&r.top<box.bottom+700)fillSection(el)})}
/* bubbles sized for a finger: the phone gets 2 columns, wide screens up to 5 */
(function(){const st=document.createElement('style');st.textContent=`#obody .ogrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(168px,1fr));gap:8px}
#obody .oq{padding:10px 4px 8px;gap:7px;border-radius:16px}
#obody .oq b{font-size:14px}
#obody .obub{gap:7px}
#obody .ob{width:32px;height:32px;font-size:14px;border-width:2px;border-color:rgba(255,255,255,.4)}
#obody .ob[aria-pressed=true]{box-shadow:0 0 0 2px rgba(139,92,246,.3)}
@media (max-width:560px){#obody .ogrid{grid-template-columns:repeat(2,minmax(0,1fr))}#obody .oq{padding:12px 4px 10px}#obody .obub{gap:10px}#obody .ob{width:36px;height:36px;font-size:16px}}`;document.head.appendChild(st)})();
function omrChrome(){const st=OMR.step,$c=$('#ocount');
 $('#otitle').textContent=st===3?'Answer key':st===4?'Result':'Answer sheet';
 $('#osub').textContent=st===1?'Step 1 of 4 · Question count':st===2?'Step 2 of 4 · Fill your answers':st===3?'Step 3 of 4 · Fill the answer key':'Step 4 of 4 · Your score';
 let n=0;const src=omrSrc();for(const q of Object.keys(src))if(+q<=OMR.count)n++;
 $c.textContent=st===2||st===3?n+' of '+OMR.count+' bubbled':st===4?Math.round(acc()*10)/10+'%':'0 of '+OMR.count}
const acc=()=>score().acc;
function score(){return TPStore.omrScore(OMR)}
function stepBody(){const c=OMR.count;
 if(OMR.step===1)return `<div class="ohero"><h1>Answer sheet</h1><p>Choose how many questions your paper has.</p></div><div class="obig" id="opreview">${c}</div><div class="chips" id="opresets">${[25,50,100,150,200].map(n=>`<button data-n="${n}" aria-pressed="${n===c}">${n}</button>`).join('')}</div><div class="ofield"><input id="oexact" inputmode="numeric" value="${c}" aria-label="Exact count" placeholder="Exact count"></div>`;
 if(OMR.step===2||OMR.step===3)return `<div class="chips" id="osecchips">${secList(c).map(([a])=>`<button data-sec="${a}" aria-pressed="${a===1}">${a}–${Math.min(c,a+49)}</button>`).join('')}<button data-sec="blank">First blank</button></div>${secGridHtml()}`;
 const r=score();
 return `<div class="stats"><div class="stat"><b>${r.c}</b><span>Total</span></div><div class="stat"><b>${r.att}</b><span>Attempted</span></div><div class="stat"><b>${r.cor}</b><span>Correct</span></div><div class="stat"><b>${r.wr}</b><span>Wrong</span></div><div class="stat"><b>${r.blank}</b><span>Blank</span></div><div class="stat"><b>${Math.round(r.acc*10)/10}%</b><span>Accuracy</span></div></div><div class="rbar"><i style="width:${r.att?Math.max(2,r.cor/r.att*100):0}%"></i></div><div class="rgrid">${r.rows.map(o=>`<button class="rc ${o.cls}" data-q="${o.q}"><b>${o.q}</b><span>${o.lab}</span></button>`).join('')}</div>`}
function stepFoot(){const s=OMR.step;
 if(s===1)return `<button class="pri" data-oact="start">Start bubbling</button>`;
 if(s===2)return `<button class="sec" data-oact="clear">Clear</button><button class="pri" data-oact="done">Done - start checking</button>`;
 if(s===3)return `<button class="sec" data-oact="clear">Clear</button><button class="sec" data-oact="backfill">Back</button><button class="pri" data-oact="check">Check answers</button>`;
 return `<button class="sec" data-oact="back">Back to filling</button><button class="sec" data-oact="reset" style="color:#ff453a">Reset</button>`}
function renderOmr(){$('#obody').innerHTML=stepBody();const ft=$('#ofoot');ft.innerHTML=stepFoot();ft.hidden=false;omrChrome();
 if(OMR.step===2||OMR.step===3){fillVisible();const ex=$('#obody');ex.scrollTop=OMR.scroll||0;setTimeout(fillVisible,80)}
 if(OMR.step===1){const inp=$('#oexact');if(inp)inp.oninput=()=>{const v=clamp(parseInt(inp.value)||0,1,500);$('#opreview').textContent=v||'—';document.querySelectorAll('#opresets button').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.n===v))}}}
function openOmr(){$('#omr').hidden=false;renderOmr();sync()}
function closeOmr(){OMR.scroll=$('#obody').scrollTop;saveO();$('#omr').hidden=true;closeUpop();dock.classList.remove('away');sync()}
function jumpTo(q){const a=Math.floor((q-1)/50)*50+1;OMR.step=2;OMR.scroll=0;renderOmr();const body=$('#obody');
 requestAnimationFrame(()=>{const sec=body.querySelector(`.osec[data-a="${a}"]`);if(sec){sec.scrollIntoView({block:'start'});setTimeout(()=>{const el=body.querySelector(`.oq[data-q="${q}"]`);if(el){el.scrollIntoView({block:'center'});el.classList.add('hit');setTimeout(()=>el.classList.remove('hit'),1200)}},60)}})}
$('#omr').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 if(d.oact){hap();const a=d.oact;
  if(a==='close'){
   if(OMR.step===2){OMR.step=1;OMR.scroll=0;saveO();renderOmr();return}
   if(OMR.step===3){OMR.step=2;OMR.scroll=0;saveO();renderOmr();return}
   closeOmr()}
  if(a==='start'){const v=parseInt($('#oexact').value)||OMR.count;OMR.count=clamp(v,1,500);OMR.step=2;OMR.scroll=0;saveO();renderOmr()}
  if(a==='done'){OMR.step=3;OMR.scroll=0;saveO();renderOmr()}
  if(a==='check'){OMR.step=4;OMR.scroll=0;saveO();renderOmr()}
  if(a==='back'||a==='backfill'){OMR.step=2;OMR.scroll=0;saveO();renderOmr()}
  if(a==='clear'){const isKey=OMR.step===3,src=isKey?OMR.key:OMR.marks,bak={...src};
   if(!Object.keys(src).length){toast(isKey?'Nothing to clear yet':'No answers marked yet');return}
   for(const k in src)delete src[k];saveO();renderOmr();
   toast(isKey?'Answer key cleared':'Answers cleared','Undo',()=>{Object.assign(isKey?OMR.key:OMR.marks,bak);saveO();renderOmr()})}
  if(a==='reset'){OMR.marks={};OMR.key={};OMR.step=2;OMR.scroll=0;saveO();renderOmr();toast('Sheet cleared')}
  return}
 if(d.n){const n=+d.n;if(![25,50,100,150,200].includes(n))return;OMR.count=n;OMR.marks={};OMR.key={};document.querySelectorAll('#opresets button').forEach(x=>x.setAttribute('aria-pressed',+x.dataset.n===OMR.count));const pr=$('#opreview');if(pr)pr.textContent=OMR.count;const inp=$('#oexact');if(inp)inp.value=OMR.count;saveO();return}
 if(d.sec){const body=$('#obody');if(d.sec==='blank'){let q=0;for(let i=1;i<=OMR.count;i++)if(!OMR.marks[i]){q=i;break}if(q)jumpTo(q);else toast('All questions are marked');return}
  document.querySelectorAll('#osecchips button').forEach(x=>x.setAttribute('aria-pressed',x.dataset.sec===d.sec));const sec=body.querySelector(`.osec[data-a="${d.sec}"]`);if(sec){fillSection(sec);sec.scrollIntoView({block:'start'})}return}
 if(b.classList.contains('ob')){const q=+b.closest('.oq').dataset.q,o=d.o,src=omrSrc();if(!(q>=1&&q<=OMR.count)||!OPTS.includes(o))return;if(src[q]===o)delete src[q];else src[q]=o;hap();
  const cell=b.closest('.oq');const keep=b.closest('.osec');const scroll=$('#obody').scrollTop;
  renderCell(cell,q,src[q]||'');
  const sp=keep.querySelector('.osech span:last-child');if(sp)sp.textContent=secCounts(+keep.dataset.a);
  saveO();omrChrome();$('#obody').scrollTop=scroll;return}
 if(d.q&&b.classList.contains('rc')){jumpTo(+d.q);return}});
$('#obody').addEventListener('scroll',()=>{if(OMR.step===2||OMR.step===3)fillVisible()});
/* android back bridge */
window.AndroidBack=()=>{
 if($('#upop').classList.contains('open')){closeUpop();return true}
 if(!$('#omr').hidden){
  if(OMR.step===2){OMR.step=1;OMR.scroll=0;saveO();renderOmr();return true}
  if(OMR.step===3){OMR.step=2;OMR.scroll=0;saveO();renderOmr();return true}
  if(OMR.step===4){OMR.step=2;OMR.scroll=0;saveO();renderOmr();return true}
  closeOmr();return true}
 if(document.querySelector('.pop.open')){closePops();return true}
 if(sel.size){setSel(new Set());return true}
 if(!$('#calc').hidden){$('#calc').hidden=true;sync();return true}
 return false};

/* load the AI page */
(function(){var s=document.createElement("script");s.src="ai.js";document.body.appendChild(s)})();
