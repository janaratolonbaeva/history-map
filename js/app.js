// Данные загружаются из data/*.json — правьте их, а не этот файл.
const get=p=>fetch(p).then(r=>{if(!r.ok)throw new Error(p+": "+r.status);return r.json()});
const [RG,EV,ER,TH,CN]=await Promise.all([get("data/regions.json"),get("data/events.json"),get("data/eras.json"),get("data/themes.json"),get("data/countries.json").catch(()=>[])]);
const THN=Object.fromEntries(TH.map(t=>[t.id,t]));
const themeOn=new Set();
let focus=null;   // null — весь мир; 'ca' — регион; 'c:kg' — страна
const inFocus=e=>!focus||(focus.startsWith('c:')?e.c.includes(focus.slice(2)):e.r===focus);
const vis=e=>inFocus(e)&&(!themeOn.size||e.themes.some(t=>themeOn.has(t)));
const R=RG.map(r=>({id:r.id,n:r.name,c:r.color}));
const RI=Object.fromEntries(R.map((r,i)=>[r.id,i]));
let LN=R,LI=RI;   // видимые дорожки: все или одна (режим региона)
const E=EV.map(e=>({id:e.id,y:e.year,r:e.region,t:e.title,d:e.date,s:e.text,imp:e.impact.includes("world")?R.map(x=>x.id):e.impact,eff:e.effects,conf:e.confidence,src:e.sources||[],themes:e.themes||[],pl:e.place||'',c:e.countries||[]}));
const EI=Object.fromEntries(E.map(e=>[e.id,e]));
E.forEach(e=>e.cause=[]);E.forEach(e=>e.eff.forEach(i=>EI[i]&&EI[i].cause.push(e.id)));
const CONF={approximate:'дата приблизительна',disputed:'есть разные версии'};
const ERAS=ER.map(e=>[e.name,e.from,e.to]);
const L0=Math.log10(12050),L1=Math.log10(24);
const U=y=>(L0-Math.log10(2050-y))/(L0-L1);
const $=s=>document.querySelector(s);
const cv=$('#cv'),ctx=cv.getContext('2d'),pop=$('#pop'),pc=$('#pc');
let curYear=window.hmYear??null,W=0,H=0,dpr=1,v={a:-.01,b:1.01},sel=null,showLinks=true,pos={};
const TOP=58;
const X=y=>(U(y)-v.a)/(v.b-v.a)*W;
const fmt=y=>y<0?`${-y} до н.э.`:`${y}`;
const isDark=()=>{const t=document.documentElement.dataset.theme;return t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches)};

function ticks(){
  const r=(a,b,s)=>{const o=[];for(let y=a;y<=b;y+=s)o.push(y);return o};
  const lv=[[-10000,-8000,-6000,-4000,-3000,-2000,-1000,0,500,1000,1500,1800,1900,1950,2000],
    [...r(-3000,2000,500),...r(1500,2000,50)],[...r(-1000,2000,100),...r(1800,2020,10)],[...r(0,2000,50),...r(1900,2025,5)]];
  const got=[];
  for(const L of lv)for(const y of L){const x=X(y);if(x<-40||x>W+40)continue;if(got.every(g=>Math.abs(g.x-x)>=72))got.push({y,x})}
  return got;
}

function draw(){
  if(!W)return;
  const dk=isDark(),ink=dk?'#eef1f8':'#141824',mut=dk?'#9aa3b8':'#5b6172',ln=dk?'#27304a':'#d9d4c8',bg=dk?'#0d1220':'#f4f1ea',alt=dk?'#111829':'#ece8de';
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);
  const lh=(H-TOP)/LN.length,S=sel&&EI[sel],NR=focus?Math.max(3,Math.min(8,Math.floor(lh/26))):3;
  // дорожки
  LN.forEach((r,i)=>{ctx.fillStyle=i%2?alt:bg;ctx.fillRect(0,TOP+i*lh,W,lh);
    if(S&&S.imp.includes(r.id)){ctx.fillStyle=S?R[RI[S.r]].c+'26':'';ctx.fillRect(0,TOP+i*lh,W,lh)}});
  // шкала
  ctx.font='600 11px Manrope,sans-serif';ctx.textBaseline='middle';
  for(const t of ticks()){ctx.strokeStyle=ln;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(t.x,TOP);ctx.lineTo(t.x,H);ctx.stroke();
    ctx.fillStyle=mut;ctx.textAlign='center';ctx.fillText(fmt(t.y),t.x,12)}
  // эпохи
  ERAS.forEach(([n,a,b],i)=>{const x0=Math.max(X(a),0),x1=Math.min(X(b),W);if(x1<=x0)return;
    ctx.fillStyle=i%2?(dk?'#2a3553':'#ddd6c6'):(dk?'#1d2640':'#e7e1d3');ctx.fillRect(x0,26,x1-x0,24);
    ctx.fillStyle=ink;ctx.textAlign='center';ctx.font='600 12px Manrope,sans-serif';
    const tw=ctx.measureText(n).width;if(tw+10<x1-x0)ctx.fillText(n,(x0+x1)/2,38)});
  // события: раскладка по рядам
  pos={};
  const rows=LN.map(()=>Array(NR).fill(-1e9));
  ctx.font='600 12px Manrope,sans-serif';
  const sorted=E.filter(vis).sort((a,b)=>a.y-b.y),lab={};
  for(const e of sorted){const li=LI[e.r],x=X(e.y),rw=rows[li];
    const tw=ctx.measureText(e.t).width;
    let k=rw.findIndex(end=>x>end);let label=k>=0;
    if(k<0)k=rw.indexOf(Math.min(...rw));
    const y=TOP+li*lh+lh*(.28+k*.72/NR);
    pos[e.id]={x,y};lab[e.id]=label&&x+12+tw<W+200;
    rw[k]=label?x+14+tw+8:Math.max(rw[k],x+9)}
  // связи
  const rel=S?new Set([S.id,...S.eff,...S.cause]):null;
  if(showLinks||S){for(const e of sorted)for(const t of e.eff){if(!pos[t])continue;
    const on=S&&(e.id===S.id||t===S.id);if(S&&!on)continue;
    const p=pos[e.id],q=pos[t];if((p.x<0&&q.x<0)||(p.x>W&&q.x>W))continue;
    ctx.strokeStyle=on?(e.id===S.id?R[RI[S.r]].c:R[RI[e.r]].c):(dk?'#ffffff22':'#00000020');
    ctx.lineWidth=on?2.4:1.2;
    const mx=(p.x+q.x)/2;ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.bezierCurveTo(mx,p.y,mx,q.y,q.x,q.y);ctx.stroke();
    if(on){const a=Math.atan2(q.y-q.y,q.x-mx)||0;ctx.fillStyle=ctx.strokeStyle;ctx.beginPath();
      ctx.moveTo(q.x-8*Math.cos(a),q.y);ctx.lineTo(q.x-15*Math.cos(a)-5*Math.sin(a),q.y-5);ctx.lineTo(q.x-15*Math.cos(a)+5*Math.sin(a),q.y+5);ctx.fill()}}}
  // точки и подписи
  for(const e of sorted){const {x,y}=pos[e.id];if(x<-200||x>W+20)continue;const c=R[RI[e.r]].c;
    const dim=rel&&!rel.has(e.id);ctx.globalAlpha=dim?.28:1;
    ctx.beginPath();ctx.arc(x,y,e.id===sel?8:6,0,7);ctx.fillStyle=c;ctx.fill();ctx.lineWidth=2;ctx.strokeStyle=bg;ctx.stroke();
    if(e.id===sel){ctx.beginPath();ctx.arc(x,y,12,0,7);ctx.strokeStyle=c;ctx.stroke()}
    if(lab[e.id]||(rel&&rel.has(e.id))){ctx.fillStyle=ink;ctx.textAlign='left';ctx.font=(e.id===sel?'700 ':'600 ')+'12px Manrope,sans-serif';ctx.fillText(e.t,x+11,y)}
    ctx.globalAlpha=1}
  // текущий год карты
  if(curYear!=null){const x=X(curYear);if(x>=0&&x<=W){ctx.strokeStyle=dk?'#ffb454':'#c2410c';ctx.lineWidth=2;ctx.setLineDash([5,4]);ctx.beginPath();ctx.moveTo(x,26);ctx.lineTo(x,H);ctx.stroke();ctx.setLineDash([])}}
  // названия регионов
  ctx.font='700 12px Manrope,sans-serif';ctx.textAlign='left';
  LN.forEach((r,i)=>{const y=TOP+i*lh+12,tw=ctx.measureText(r.n).width;
    ctx.fillStyle=dk?'#0d1220e0':'#f4f1eae6';ctx.fillRect(4,y-9,tw+22,18);
    ctx.fillStyle=r.c;ctx.beginPath();ctx.arc(13,y,4,0,7);ctx.fill();ctx.fillStyle=ink;ctx.fillText(r.n,22,y)});
}

function size(){const r=cv.getBoundingClientRect();dpr=devicePixelRatio||1;W=r.width;H=r.height;cv.width=W*dpr;cv.height=H*dpr;draw();if(sel)place()}
const ro=new ResizeObserver(size);ro.observe(cv);
const mo=new MutationObserver(draw);mo.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change',draw);
document.fonts&&document.fonts.ready.then(draw);

function clamp(){let s=v.b-v.a;s=Math.min(Math.max(s,.003),1.02);if(v.a<-.01)v.a=-.01;v.b=v.a+s;if(v.b>1.01){v.b=1.01;v.a=v.b-s}}
function zoomAt(f,px){const u=v.a+px/W*(v.b-v.a),s=(v.b-v.a)*f;v.a=u-px/W*s;v.b=v.a+s;clamp();draw();if(sel)place()}

function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function select(id,center){if(id&&focus&&!inFocus(EI[id])){setFocus(null);dispatchEvent(new CustomEvent('hm:region',{detail:{id:null,from:'timeline'}}))}sel=id;if(!id){pop.classList.remove('on');draw();emit('hm:select',{id:null});return}
  const e=EI[id],u=U(e.y);
  if(center||u<v.a||u>v.b){const s=v.b-v.a;v.a=u-s*.45;v.b=v.a+s;clamp()}
  const chip=r=>`<span class="chip" style="background:${R[RI[r]].c}">${esc(R[RI[r]].n)}</span>`;
  const rel=(arr,t)=>arr.length?`<div class="t">${t}</div><div class="rel">${arr.map(i=>`<button data-id="${i}"><b>${esc(EI[i].d)}</b> · ${esc(EI[i].t)}</button>`).join('')}</div>`:'';
  pc.innerHTML=`<div class="d">${esc(e.d)} · ${esc(R[RI[e.r]].n)}${CONF[e.conf]?` · ${CONF[e.conf]}`:''}</div><h2>${esc(e.t)}</h2>${e.pl?`<div class="pl">Место: ${esc(e.pl)}</div>`:''}<div class="th">${e.themes.map(t=>`<span>${esc(THN[t]?.name||t)}</span>`).join('')}</div><p>${esc(e.s)}</p>
   <div class="t">Затронуло</div><div class="chips">${e.imp.length===R.length?'<span class="chip" style="background:var(--acc)">Весь мир</span>':e.imp.map(chip).join('')}</div>
   ${rel(e.cause,'Причины и предпосылки')}${rel(e.eff,'Повлияло на')}
   <div class="t">Источники</div>${e.src.length?`<ul class="src">${e.src.map(x=>`<li><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a></li>`).join('')}</ul>`:'<div class="nos">Источник ещё не добавлен</div>'}`;
  pop.classList.add('on');curYear=e.y;draw();place();emit('hm:select',{id,year:e.y})}
function emit(n,d){dispatchEvent(new CustomEvent(n,{detail:{...d,from:'timeline'}}))}
const yearAt=x=>{const u=v.a+x/W*(v.b-v.a);return Math.round(2050-10**(L0-u*(L0-L1)))};
addEventListener('hm:year',e=>{if(e.detail.from==='timeline')return;curYear=e.detail.year;draw()});
addEventListener('hm:pick',e=>select(e.detail.id,true));
// режим «регион»: одна дорожка во всю высоту, только события региона
function setFocus(id){focus=id||null;LN=!focus?R:focus.startsWith('c:')?R.filter(r=>E.some(e=>e.r===r.id&&inFocus(e))):R.filter(r=>r.id===focus);if(!LN.length)LN=R;LI=Object.fromEntries(LN.map((r,i)=>[r.id,i]));
  if(focus){const ys=E.filter(vis).map(e=>U(e.y));if(ys.length){const a=Math.min(...ys),b=Math.max(...ys),m=(b-a)*.05+.01;v={a:a-m,b:b+m};clamp()}}
  if(sel&&!vis(EI[sel]))select(null);renderRegs();draw();if(sel)place()}
const rbox=$('#regs');
const cCount=id=>E.filter(e=>e.c.includes(id)).length;
const CS=[...CN].sort((a,b)=>a.name.localeCompare(b.name,'ru'));
function renderRegs(){const fc=focus&&focus.startsWith('c:')?CN.find(c=>'c:'+c.id===focus):null;
  rbox.innerHTML=`<button data-r="" aria-pressed="${!focus}">Весь мир</button>`+R.map(r=>`<button data-r="${r.id}" aria-pressed="${focus===r.id}"><i style="background:${r.c}"></i>${esc(r.n)}</button>`).join('')
  +(CN.length?`<button class="cpick" aria-haspopup="listbox" aria-expanded="${cp.classList.contains('on')}" aria-pressed="${!!fc}">${fc?esc(fc.name)+` <small>${cCount(fc.id)}</small>`:'Страна'} <b aria-hidden="true">▾</b></button>`:'')}
const cp=document.createElement('div');cp.id='cpick';cp.setAttribute('role','dialog');cp.setAttribute('aria-label','Выбор страны');
cp.innerHTML=`<input type="search" placeholder="Найти страну…" aria-label="Найти страну" autocomplete="off"><ul role="listbox"></ul>`;document.body.append(cp);
const cpi=cp.querySelector('input'),cpl=cp.querySelector('ul');
function cpList(){const q=cpi.value.trim().toLowerCase();const L=CS.filter(c=>!q||c.name.toLowerCase().includes(q));
  cpl.innerHTML=L.length?L.map((c,i)=>`<li role="option" data-r="c:${c.id}" aria-selected="${focus==='c:'+c.id}"${i===0&&q?' class="hi"':''}>${esc(c.name)}<small>${cCount(c.id)}</small></li>`).join(''):'<li class="none">Пока нет такой страны</li>'}
function cpOpen(){const b=rbox.querySelector('.cpick');const r=b.getBoundingClientRect();cpi.value='';cpList();cp.classList.add('on');
  if(innerWidth>640){cp.style.left=Math.min(r.left,innerWidth-cp.offsetWidth-8)+'px';cp.style.top=(r.bottom+6)+'px'}else{cp.style.left='';cp.style.top=''}
  b.setAttribute('aria-expanded','true');if(innerWidth>640)cpi.focus()}
function cpClose(){cp.classList.remove('on');const b=rbox.querySelector('.cpick');if(b)b.setAttribute('aria-expanded','false')}
function cpPick(r){cpClose();if(r!==focus){setFocus(r);dispatchEvent(new CustomEvent('hm:region',{detail:{id:r,from:'timeline'}}))}}
cpi.addEventListener('input',cpList);
cpi.addEventListener('keydown',ev=>{if(ev.key==='Escape'){cpClose();rbox.querySelector('.cpick').focus()}if(ev.key==='Enter'){const f=cpl.querySelector('li[data-r]');if(f)cpPick(f.dataset.r)}});
cpl.addEventListener('click',ev=>{const li=ev.target.closest('li[data-r]');if(li)cpPick(li.dataset.r)});
document.addEventListener('pointerdown',ev=>{if(cp.classList.contains('on')&&!cp.contains(ev.target)&&!ev.target.closest('.cpick'))cpClose()});
addEventListener('resize',cpClose);
rbox.addEventListener('click',ev=>{const b=ev.target.closest('button');if(!b)return;if(b.classList.contains('cpick')){cp.classList.contains('on')?cpClose():cpOpen();return}const r=b.dataset.r||null;cpClose();if(r===focus)return;setFocus(r);dispatchEvent(new CustomEvent('hm:region',{detail:{id:r,from:'timeline'}}))});
renderRegs();
function place(){const p=pos[sel];if(!p)return;const pw=pop.offsetWidth,ph=pop.offsetHeight;
  let x=p.x+16,y=p.y-20;if(x+pw>W-10)x=p.x-pw-16;if(x<10)x=10;if(y+ph>H-10)y=H-ph-10;if(y<TOP)y=TOP;
  pop.style.left=x+'px';pop.style.top=y+'px'}
pc.addEventListener('click',e=>{const b=e.target.closest('button[data-id]');if(b)select(b.dataset.id,true)});
$('#x').onclick=()=>select(null);

// жесты
const pts=new Map();let g=null;
cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);pts.set(e.pointerId,{x:e.offsetX,y:e.offsetY});start(e)});
function start(e){const P=[...pts.values()];
  if(P.length===1)g={t:'pan',x:P[0].x,y:P[0].y,a:v.a,b:v.b,moved:false};
  else if(P.length===2){const d=Math.abs(P[0].x-P[1].x)||1,mx=(P[0].x+P[1].x)/2;g={t:'pinch',d,u:v.a+mx/W*(v.b-v.a),s:v.b-v.a,moved:true}}}
cv.addEventListener('pointermove',e=>{if(!pts.has(e.pointerId)||!g)return;pts.set(e.pointerId,{x:e.offsetX,y:e.offsetY});const P=[...pts.values()];
  if(g.t==='pan'&&P.length===1){const dx=P[0].x-g.x;if(Math.abs(dx)+Math.abs(P[0].y-g.y)>6)g.moved=true;
    if(g.moved){const s=g.b-g.a;v.a=g.a-dx/W*s;v.b=v.a+s;clamp();draw();if(sel)place()}}
  else if(g.t==='pinch'&&P.length===2){const d=Math.abs(P[0].x-P[1].x)||1,mx=(P[0].x+P[1].x)/2,s=g.s*g.d/d;v.a=g.u-mx/W*s;v.b=v.a+s;clamp();draw();if(sel)place()}});
function end(e){if(!pts.has(e.pointerId))return;const was=g;pts.delete(e.pointerId);
  if(was&&was.t==='pan'&&!was.moved)tap(e.offsetX,e.offsetY);
  g=null;if(pts.size===1){start(e);g.moved=true}}
cv.addEventListener('pointerup',end);cv.addEventListener('pointercancel',end);
cv.addEventListener('wheel',e=>{e.preventDefault();if(Math.abs(e.deltaX)>Math.abs(e.deltaY)){const s=v.b-v.a;v.a+=e.deltaX/W*s;v.b=v.a+s;clamp();draw();if(sel)place()}else zoomAt(Math.exp(e.deltaY*.0015),e.offsetX)},{passive:false});
function tap(x,y){
  if(y<26){curYear=yearAt(x);draw();emit('hm:year',{year:curYear});return}
  if(y>=26&&y<=50){for(const [,a,b] of ERAS)if(x>=X(a)&&x<=X(b)){const ua=U(a),ub=U(b),m=(ub-ua)*.04;v.a=ua-m;v.b=ub+m;clamp();draw();if(sel)place();return}}
  let best=null,bd=22*22;for(const e of E){const p=pos[e.id];if(!p)continue;const d=(p.x-x)**2+(p.y-y)**2;if(d<bd){bd=d;best=e.id}}
  select(best===sel?null:best)}

$('#zi').onclick=()=>zoomAt(.6,W/2);$('#zo').onclick=()=>zoomAt(1/.6,W/2);
$('#all').onclick=()=>{v={a:-.01,b:1.01};draw();if(sel)place()};
$('#links').onclick=e=>{showLinks=!showLinks;e.currentTarget.setAttribute('aria-pressed',showLinks);draw()};
$('#q').addEventListener('keydown',e=>{if(e.key!=='Enter')return;const q=e.target.value.trim().toLowerCase();if(!q)return;
  const hit=E.find(x=>x.t.toLowerCase().includes(q)||x.s.toLowerCase().includes(q)||x.d.includes(q));if(hit){const s=Math.min(v.b-v.a,.25);v.b=v.a+s;select(hit.id,true)}});
addEventListener('keydown',e=>{if(e.target.tagName==='INPUT')return;if(e.key==='Escape')select(null);
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){const s=v.b-v.a,d=(e.key==='ArrowLeft'?-.1:.1)*s;v.a+=d;v.b+=d;clamp();draw();if(sel)place()}});

const tbox=$('#themes');
function renderThemes(){tbox.innerHTML=TH.map(t=>`<button data-t="${t.id}" aria-pressed="${themeOn.has(t.id)}"><i style="background:${t.color}"></i>${esc(t.name)}</button>`).join('')+(themeOn.size?'<button class="reset" data-t="">Все темы</button>':'')}
tbox.addEventListener('click',ev=>{const b=ev.target.closest('button');if(!b)return;const t=b.dataset.t;
  if(!t)themeOn.clear();else themeOn.has(t)?themeOn.delete(t):themeOn.add(t);
  renderThemes();if(sel&&!vis(EI[sel]))select(null);draw();dispatchEvent(new CustomEvent('hm:filter',{detail:{themes:[...themeOn]}}))});
renderThemes();
const h=window.claude?.hot;
h?.snapshot?.(()=>({a:v.a,b:v.b,sel,showLinks}));
const boot=d=>{if(d&&typeof d.a==='number'){v={a:d.a,b:d.b};showLinks=d.showLinks!==false;$('#links').setAttribute('aria-pressed',showLinks);size();if(d.sel&&EI[d.sel])select(d.sel)}};
h?.ready?h.ready(boot):boot(h?.data);
