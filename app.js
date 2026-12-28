{
const $=i=>document.getElementById(i),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ST=['pts','reb','ast','fg3m','pra'],NAME={pts:'Points',reb:'Rebounds',ast:'Assists',fg3m:'Threes',pra:'PRA'},IX={pts:4,reb:5,ast:6,fg3m:7},POS={G:'guards',W:'wings',B:'centers'};
const word=s=>s=='pra'?'PRA':NAME[s].toLowerCase(),pct=v=>Math.round(v*100),Side=s=>s=='over'?'Over':'Under',money=v=>(v<0?'-$':'$')+Math.abs(v).toFixed(2);
const store={get(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};
const calm=matchMedia('(prefers-reduced-motion:reduce)'),BE=.55,PAYS={2:3,3:6,4:10,5:20,6:37.5},need=n=>PAYS[n]?Math.pow(1/PAYS[n],1/n):BE; // standard Power Play payouts; BE is the 3-pick bar

let B,R,RL,REC,RES={},sel,mine={},slip=[],kind='power',saved=store.get('eb-entries',[]),holo,view='picks';

// ---------- the mark: six plates around a core. The gauge is the same shape, lit by the chance ----------
const pol=(a,q)=>`${(q*Math.cos(a)).toFixed(2)} ${(q*Math.sin(a)).toFixed(2)}`,RAD=Math.PI/180;
function mark(boot){let o='';for(let i=0;i<6;i++){const m=(i*60-90)*RAD,h=25.5*RAD;o+=`<path class="pl" style="animation-delay:${i*.07}s" d="M${pol(m-h,48)}L${pol(m+h,48)}L${pol(m+h*.86,31)}L${pol(m-h*.86,31)}Z" fill="${i==0?'#ffc04d':'#63dcf7'}"/>`}
  return`<svg viewBox="-50 -50 100 100" aria-hidden="true"><defs><radialGradient id="cg${boot?1:0}"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="#b9f1ff"/><stop offset=".6" stop-color="#63dcf7" stop-opacity=".55"/><stop offset="1" stop-color="#63dcf7" stop-opacity="0"/></radialGradient></defs>${o}<circle class="ha" r="24" fill="none" stroke="#63dcf7" stroke-width="1.500" stroke-dasharray="9 3.570"/><circle class="co" r="22" fill="url(#cg${boot?1:0})"/></svg>`}
const plate=(a,b,r0,r1)=>`M${pol(a,r1)}A${r1} ${r1} 0 0 1 ${pol(b,r1)}L${pol(b,r0)}A${r0} ${r0} 0 0 0 ${pol(a,r0)}Z`;
function gauge(p,big,real){const on=real&&strong(p),c=on?'#ffc04d':'#63dcf7',end=-90+p*360;let o='';
  for(let i=0;i<6;i++){const a=-90+i*60+3,b=a+54;o+=`<path d="${plate(a*RAD,b*RAD,36,47)}" fill="#0b3345"/>`;if(end>a)o+=`<path d="${plate(a*RAD,Math.min(b,end)*RAD,36,47)}" fill="${c}"/>`}
  const t=(-90+BE*360)*RAD;o+=`<path d="M${pol(t,33)}L${pol(t,50)}" stroke="#fff" stroke-width="${big?1.4:2.4}"/>`;
  if(big)o+=`<circle r="32" fill="#02141dcc" stroke="${c}" stroke-opacity=".5" stroke-dasharray="1.500 3.200"/>`;
  return`<svg viewBox="-50 -50 100 100" aria-hidden="true">${o}<text y="${big?10:10}" font-size="${big?31:30}">${pct(p)}${big?'<tspan font-size="14" dy="-9">%</tspan>':''}</text></svg>`}

// ---------- lines and prices ----------
const key=(p,s)=>p.id+s;
function lineFor(p,s){const r=B.real[key(p,s)],m=mine[key(p,s)];
  if(r)return{v:m??r.line,src:m!=null&&m!=r.line?'your line':r.src=='PrizePicks'?'PrizePicks line':'sportsbook line',real:true,post:r.line,r,mm:r.mm};
  if(m!=null)return{v:m,src:'your line',real:true,mm:null};
  const e=Math.round(.6*p.a10[s]+.4*p.szn[s]);return{v:Math.max(.5,e-.5),src:'practice line',real:false,mm:null,junk:e<2||p.min10<24}}
function calc(p,s,side){const l=lineFor(p,s),o=Engine.price(p.mu[s],l.mm,l.v,B.k[s],B.iso,B.w);side=side||(o.over>=o.under?'over':'under');
  const m=o.model[side],k=o.market?o.market[side]:null,opp=side=='over'?'under':'over';
  return{p,s,side,l,o,pr:o[side],m,k,agree:!!o.market&&m>=o.model[opp]&&k>=o.market[opp]-.005,split:k!=null&&Math.abs(m-k)>=.15}}
const val=(g,s)=>s=='pra'?g[4]+g[5]+g[6]:g[IX[s]],game=id=>B.games.find(g=>g.id==id),tip=g=>g?new Date(g.tip).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):'';
function pool(){let a=[];const any=B.lines.length>0;for(const p of B.players)for(const s of ST){if(!p.fav)continue;const l=lineFor(p,s);if(any?!l.real||!l.r||l.r.alt||l.r.solo||l.r.books<3:l.junk)continue;a.push(calc(p,s))}return a}
// only players from model/roster.json are ever recommended; search still finds anyone
function playable(a){return B.lines.length?a.filter(c=>c.l.r&&c.l.r.src=='PrizePicks'):a}   // sportsbook-only lines can't be bet on PrizePicks
const started=g=>Date.now()>+new Date(game(g).tip);
let allOn=false;
const strong=p=>pct(p)>=55;   // colors the ring; judged on the number shown
// one 3-pick every night. Whether it is worth playing is said in words, never hidden
function trio(t){const a=t.slice(0,3);if(a.length==3&&new Set(a.map(c=>c.p.t)).size==1){const o=t.find(c=>c.p.t!=a[0].p.t);if(o)a[2]=o}return a}
function verdict(t){if(!B.lines.length||allOn)return{yes:[],ok:false,all:0};const yes=trio(t),all=yes.length==3?Engine.simulate(yes.map(simLeg),B.corr)[3]:0;return{yes,all,ok:all*PAYS[3]>=1}}
const early=()=>B.lines.length&&!allOn&&Date.now()<dropAt()&&+new Date(B.lines_at||B.built)<dropAt();
function best(n){const seen=new Set;return playable(pool().filter(c=>allOn||!started(c.p.g))).sort((a,b)=>pct(b.pr)-pct(a.pr)||b.m-a.m).filter(c=>!seen.has(c.p.id)&&seen.add(c.p.id)).slice(0,n)}

// ---------- the target ----------
let shown=0,ani=0;
function count(to,real){cancelAnimationFrame(ani);const put=v=>{$('t-gauge').innerHTML=gauge(v,true,real)};if(calm.matches){shown=to;put(to);return}const from=shown,t0=performance.now();(function f(t){const k=Math.min(1,Math.max(0,(t-t0)/650)),v=from+(to-from)*(1-Math.pow(1-k,3));shown=v;put(v);if(k<1)ani=requestAnimationFrame(f)})(t0)}
let curveMax=1;
function curve(c){const W=$('curve').clientWidth||358,H=112,s=c.s,kt=B.k[s],mu=Math.max(c.p.mu[s],c.l.mm||0),max=Math.max(4,Math.ceil(Math.max(mu*2.1,c.l.v+1)));curveMax=max;
  const d=Engine.curve(c.p.mu[s],c.l.mm,kt,B.w,max),top=Math.max(...d),w=W/(max+1),x=v=>(v+.5)*w,b0=H-20;let o='';
  d.forEach((v,n)=>{const h=v/top*62,on=c.side=='over'?n>c.l.v:n<c.l.v;o+=`<rect x="${(n*w+Math.min(1,w*.12)).toFixed(1)}" y="${(b0-h).toFixed(1)}" width="${Math.max(w-Math.min(2,w*.24),.8).toFixed(1)}" height="${Math.max(h,1).toFixed(1)}" fill="${on?'#63dcf7':'#1d5063'}"/>`});
  const step=max>50?10:max>22?5:max>10?2:1;for(let n=0;n<=max;n+=step)o+=`<text x="${x(n)}" y="${H-3}" text-anchor="middle" fill="#8bb0bf">${n}</text>`;
  const L=x(c.l.v);o+=`<path d="M${L} 8V${b0}" stroke="#ffc04d" stroke-width="2"/><circle cx="${L}" cy="8" r="7" fill="#ffc04d"/>`;
  const mk=(v,t,y,col)=>{const X=x(v),end=X>W*.62;return`<path d="M${X} ${y+3}V${b0}" stroke="${col}" stroke-dasharray="2 4"/><text x="${end?X-6:X+6}" y="${y+7}" text-anchor="${end?'end':'start'}" fill="${col}" paint-order="stroke" stroke="#062330" stroke-width="4">${t} ${v.toFixed(1)}</text>`};
  if(c.l.mm!=null&&!c.l.r.solo)o+=mk(c.l.mm,'Books expect',2,'#e2f6fc')+mk(c.p.mu[s],'Model expects',19,'#8bb0bf');else o+=mk(c.p.mu[s],'Model expects',2,'#e2f6fc');
  $('curve').setAttribute('viewBox',`0 0 ${W} ${H}`);$('curve').innerHTML=o}
function says(c){let h='';
  $('t-reads').innerHTML=c.k!=null&&!B.w?'':c.k==null?`<span class="gold">${c.l.real?'Model only':'Practice line'}</span>`:`<span>Model<b class="n">${pct(c.m)}%</b></span><span>${c.l.r.solo?'PrizePicks':'Sportsbooks'}<b class="n">${pct(c.k)}%</b></span>`;
  if(c.k==null)h=c.l.real?'No sportsbook has posted this one, so nothing is checking the model.':'This is a practice line made from his recent average. Set the real one to get a real number.';
  else if(c.l.r&&c.l.r.alt&&c.l.v==c.l.post)h='This looks like a discounted or boosted line. It pays differently, so a high percentage here is not a better bet.';
  else if(c.split&&B.w)h=`The model and the ${c.l.r.solo?'line':'sportsbooks'} are ${pct(Math.abs(c.m-c.k))} points apart. They see news it can't, so the number shown is theirs.`;
  $('says').innerHTML=h;$('says').className='note gold';$('says').hidden=!h}
function facts(c,h){const p=c.p,s=c.s,f=[],d=p.min-p.min10,G=game(p.g),o=p.opp[s]-1;
  f.push([`Last ${p.log.length} games`,`hit <b class="n">${h}</b>, average <b class="n">${p.a10[s].toFixed(1)}</b>`]);
  if(c.l.r&&!c.l.r.solo)f.push(['Sportsbook lines',`${c.l.r.lo==c.l.r.hi?c.l.r.lo:`${c.l.r.lo} to ${c.l.r.hi}`} at ${c.l.r.books} book${c.l.r.books==1?'':'s'}`]);
  f.push(['Minutes',`<b class="n">${p.min.toFixed(0)}</b> projected, ${Math.abs(d)<1?'same as usual':`<span class="${d<0?'red':'cy'}">${Math.abs(d).toFixed(0)} ${d<0?'fewer':'more'} than usual</span>`}`]);
  if(p.last!=null&&p.last<p.min10*.6)f.push(['Last game',`<span class="red">Only ${p.last.toFixed(0)} minutes</span>`]);
  f.push(['Rest',p.b2b?'<span class="red">Back-to-back</span>':p.off>=8?`<span class="red">First game in ${p.off>=30?'a while':p.off+' days'}</span>`:p.rest>=4?'4 or more days':`${p.rest-1} day${p.rest==2?'':'s'} off`]);
  if(p.new&&p.gpt<15)f.push(['New team',p.gpt?`${p.gpt} game${p.gpt==1?'':'s'} with ${esc(p.t)}`:`First game with ${esc(p.t)}`]);
  if(p.opp[s]!=null)f.push([`${esc(p.o)} vs ${POS[p.pos]}`,Math.abs(o)<.03?'About league average':`Allows <b class="n">${Math.abs(o*100).toFixed(0)}%</b> ${o>0?'more':'less'} than average`]);
  const mates=((G||{}).out||[]).filter(x=>x.t==p.t).map(x=>x.n);if(mates.length)f.push(['Teammates out',esc(mates.slice(0,5).join(', '))+(mates.length>5?` and ${mates.length-5} more`:'')]);
  if(p.q)f.push(['Status',`<span class="gold">${esc(p.q)}</span>`]);
  $('facts').innerHTML=f.map(([a,b])=>`<div><span class="dim">${a}</span><span>${b}</span></div>`).join('')}
function show(fresh,keep){const c=calc(sel.p,sel.s,sel.side),p=c.p;sel.side=c.side;const v=p.log.map(g=>val(g,c.s)),h=v.filter(x=>c.side=='over'?x>c.l.v:x<c.l.v).length;
  $('t-name').textContent=p.n;$('t-sub').textContent=`${p.t} ${p.h?'vs':'at'} ${p.o}, ${tip(game(p.g))}`;$('t-pick').textContent=`${Side(c.side)} ${c.l.v} ${word(c.s)}`;count(c.pr,c.l.real);holo.set(v,c.l.v,c.side,fresh);
  $('holo').setAttribute('aria-label',`${NAME[c.s]} in the last ${v.length} games: ${v.join(', ')}. ${Side(c.side)} ${c.l.v} hit ${h} times.`);
  $('t-stats').innerHTML=ST.map(s=>`<button class="chip" data-s="${s}" aria-pressed="${s==c.s}">${NAME[s]}</button>`).join('');
  if(!keep)$('line').value=c.l.v;$('t-src').innerHTML=c.l.post!=null&&c.l.v!=c.l.post?`your line <button id="reset">Use ${c.l.post}</button>`:c.l.real?c.l.src:'<span class="gold">practice line, set yours</span>';
  for(const s of['over','under']){const b=$('s-'+s);b.setAttribute('aria-pressed',s==c.side);b.setAttribute('aria-label',`${p.n}, ${s} ${c.l.v} ${word(c.s)}, ${pct(c.o[s])}%`);b.lastChild.textContent=pct(c.o[s])+'%'}
  if(!$('details').hidden)curve(c);says(c);facts(c,h);const on=slip.some(x=>x.id==p.id&&x.s==c.s);$('add').textContent=on?'In your entry. Tap to remove':'Add to entry';$('add').classList.toggle('on',on);list()}

// ---------- the list ----------
const inSlip=c=>slip.some(x=>x.id==c.p.id&&x.s==c.s);
const row=c=>`<div class="row ${sel&&sel.p==c.p&&sel.s==c.s?'sel':''}"><button class="go" data-id="${c.p.id}" data-s="${c.s}" data-side="${c.side}" aria-label="${esc(c.p.n)}, ${c.side} ${c.l.v} ${word(c.s)}, ${pct(c.pr)}%"><span class="rx">${gauge(c.pr,false,c.l.real)}</span><span><span class="nm">${esc(c.p.n)}</span><span class="bet">${Side(c.side)} ${c.l.v} ${word(c.s)}</span><span class="sub">${c.p.t} ${c.p.h?'vs':'at'} ${c.p.o}, ${started(c.p.g)?'started':tip(game(c.p.g))}${c.p.q?`, <span class="gold">${esc(c.p.q)}</span>`:''}${B.lines.length&&!c.l.real?', <span class="gold">practice line</span>':''}</span></span></button><button class="plus ${inSlip(c)?'on':''}" data-id="${c.p.id}" data-s="${c.s}" data-side="${c.side}" aria-label="${inSlip(c)?'Remove from':'Add to'} entry">${inSlip(c)?'✓':'+'}</button></div>`;
// lines load once the first game is under 5 hours away; allow an hour for the job to start
const dropAt=()=>Math.min(...B.games.map(g=>+new Date(g.tip)))-4*36e5;
function drop(){const t=dropAt(),m=Math.round((t-Date.now())/6e4),at=new Date(t).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
  return m<=0?{big:'Picks are on the way',sub:'The update is running late. Refresh in a few minutes.'}:{big:m<90?`Picks drop in ${m} min`:`Picks drop in ${Math.round(m/60)} hours`,sub:`Real lines load around ${at}, and this turns into the list to take. Below is an early look using practice lines.`}}
function list(){const t=best(10),live=B.lines.length>0,V=verdict(t),yes=V.yes,no=t.filter(c=>!yes.includes(c));let a,b;
  if(!live){const d=drop();a=allOn?'Tonight\'s games are on':d.big;b=allOn?'Tomorrow\'s picks load in the morning.':d.sub}
  else if(allOn){a='Tonight\'s games are on';b='Results show up in Record tomorrow morning.'}
  else if(!t.length){a='None of your players tonight';b='Nobody you\'ve played before has a line. You can still check anyone below.'}
  else if(yes.length<3){a=`Only ${yes.length} of your players tonight`;b='A 3-pick needs three, so there isn\'t one from your list.'}
  else{a=`Tonight\'s 3-pick: ${V.ok?'strong':'thin'}`;b=`About ${pct(V.all)}% to hit all three. A 6x payout needs 17%. ${V.ok?'The odds are on your side.':'It loses a little over time, so keep it small or sit out.'}`}
  if(early())b+=` These are early lines. They update around ${new Date(dropAt()).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}.`;
  $('call').innerHTML=`${a}<span>${b}</span>`;$('takes').innerHTML=yes.map(row).join('')+(yes.length==3?'<button class="cta" id="all3" style="width:100%;margin:14px 0 4px">Add all 3</button>':'');
  $('rest').innerHTML=no.length?`<div class="gt">${!live?'Early look at your players':allOn?'Tonight\'s picks':'Next best'}</div><div>${no.map(row).join('')}</div>`:''}
function find(){const q=$('q').value.trim().toLowerCase();if(q.length<2){$('found').innerHTML='';return}
  const h=B.players.filter(p=>(p.n+' '+p.t).toLowerCase().includes(q)).slice(0,8).map(p=>{const a=ST.map(s=>calc(p,s)).sort((a,b)=>b.pr-a.pr);return a.find(c=>c.l.r)||a.find(c=>c.l.real)||a.find(c=>!c.l.junk)||calc(p,'pts')});
  $('found').innerHTML=h.map(row).join('')||'<p class="lead">He isn\'t projected for this slate. Check the spelling, or he may be out.</p>'}

// ---------- entry ----------
const num=i=>parseFloat(String($(i).value).replace(',','.'))||0;
const legs=()=>slip.map(x=>({...calc(B.players.find(p=>p.id==x.id),x.s,x.side)}));
const simLeg=c=>({p:c.pr,side:c.side,s:c.s,id:c.p.id,t:c.p.t,g:c.p.g});
function keepSlip(){store.set('eb-slip-'+B.slate,slip)}
function auto(n){const t=best(60).filter(c=>B.lines.length?1:!c.l.junk),pickd=[];if(n==3)pickd.push(...trio(t));for(const c of t){if(pickd.length==n)break;if(pickd.length==n-1&&n>1&&new Set(pickd.map(x=>x.p.t)).size==1&&c.p.t==pickd[0].p.t)continue;pickd.push(c)}slip=pickd.map(c=>({id:c.p.id,s:c.s,side:c.side}));keepSlip();entry();show()}
function entry(){slip=slip.filter(x=>B.players.some(p=>p.id==x.id));const L=legs(),n=L.length;$('nentry').textContent=n?`Entry (${n})`:'Entry';$('calc').hidden=!n;
  $('legs').innerHTML=L.map((c,i)=>`<div class="leg"><div><b style="font-weight:600">${esc(c.p.n)}</b><div class="dim">${Side(c.side)} ${c.l.v} ${NAME[c.s]}${c.l.real?'':', <span class="gold">practice line</span>'}</div></div><b class="n" style="font-size:26px">${pct(c.pr)}%</b><button class="x" data-i="${i}" aria-label="Remove ${esc(c.p.n)}">×</button></div>`).join('')||'<p class="lead">Empty. Tap a button above, or tap + next to any pick.</p>';
  for(const b of $('kind').children)b.setAttribute('aria-pressed',b.dataset.k==kind);const fx=kind=='flex';document.querySelectorAll('.fld.flex').forEach(e=>e.hidden=!fx);$('f2').hidden=!fx||n<5;if(!n)return;
  const std=L.every(c=>c.l.post!=null&&c.l.v==c.l.post&&c.l.r.src=='PrizePicks')&&PAYS[n];$('pay0').placeholder=std&&!fx&&num('stake')?`Usually ${+(num('stake')*std).toFixed(2)}`:'From PrizePicks';
  const D=Engine.simulate(L.map(simLeg),B.corr),all=D[n],solo=L.reduce((a,c)=>a*c.pr,1),stake=num('stake'),pays=[num('pay0'),fx?num('pay1'):0,fx&&n>=5?num('pay2'):0],fake=L.some(c=>!c.l.real),shaky=L.filter(c=>c.split);
  let cls='',v=`<b class="n big">${(all*100).toFixed(all<.1?1:0)}%</b>chance all ${n} hit.`;
  if(fx)v+=` One miss: <b class="n">${pct(D[n-1])}%</b>.${n>=5?` Two misses: <b class="n">${pct(D[n-2])}%</b>.`:''}`;
  else if(all>0)v+=` To break even, $${stake} has to pay at least <b class="n">${money(stake/all)}</b>.`;
  if(pays[0]&&stake&&!fake){const ev=pays[0]*all+pays[1]*(D[n-1]||0)+pays[2]*(D[n-2]||0)-stake;cls=ev>0?'good':'bad';v+=ev>0?`<p><b class="gold">The payout beats the risk.</b> Averages a gain of <b class="n">${money(ev)}</b> per entry, if these percentages are right.</p>`:`<p><b class="red">The payout is too low.</b> Averages a loss of <b class="n">${money(-ev)}</b> per entry.</p>`}
  else if(fx&&!fake)v+='<p class="dim">Type in all the payouts to see if it\'s worth it.</p>';
  if(fake)v+='<p class="gold">Some picks use practice lines. Wait for the real lines, or set them yourself in Details.</p>';
  const weak=L.filter(c=>c.l.real&&pct(c.pr)<pct(need(n)));if(weak.length)v+=`<p class="gold">A ${n}-pick needs about ${pct(need(n))}% on each, and these are under it: ${esc(weak.map(c=>c.p.n).join(', '))}</p>`;
  if(shaky.length)v+=`<p class="gold">The model and the books are far apart here, so check the news first: ${esc(shaky.map(c=>c.p.n).join(', '))}</p>`;
  const df=all/solo-1;if(Math.abs(df)>=.02)v+=`<p class="dim">Some of these are in the same game, which makes all of them hitting ${Math.abs(df*100).toFixed(0)}% ${df>0?'more':'less'} likely than if they were separate. That's counted here.</p>`;
  if(n>1&&new Set(L.map(c=>c.p.t)).size==1)v+='<p class="gold">PrizePicks usually needs players from at least two teams.</p>';
  if(!cls&&!fake&&!fx)v+='<p class="dim">Type in what PrizePicks pays to see if it\'s worth it.</p>';$('verdict').className='verdict '+cls;$('verdict').innerHTML=v;const ok=!fake&&stake>0&&pays[0]>0&&(!fx||pays[1]>0||n<3);$('save').disabled=!ok;$('save').textContent=ok?'Save this entry':fake?'Set real lines to save':fx&&pays[0]>0&&stake>0?'Add the 1-miss payout to save':'Add the entry and payout to save'}
function saveEntry(){const L=legs(),n=L.length;saved.unshift({at:Date.now(),slate:B.slate,kind,stake:num('stake'),pays:[num('pay0'),num('pay1'),num('pay2')],p:Engine.simulate(L.map(simLeg),B.corr)[n],legs:L.map(c=>({id:c.p.id,g:c.p.g,n:c.p.n,s:c.s,line:c.l.v,side:c.side,p:c.pr})),paid:null});store.set('eb-entries',saved);slip=[];keepSlip();entry();show();record();location.hash='record'}
// graded on the phone from the published box scores; nothing about your entries leaves it
function settle(e){let hit=0,miss=0,vd=0,wait=0;for(const l of e.legs){if(l.r==null){const g=RES[l.g];if(g){const x=g[l.id];if(!x)l.r='void';else{const v=l.s=='pra'?x[1]+x[2]+x[3]:x[{pts:1,reb:2,ast:3,fg3m:4}[l.s]];l.a=v;l.r=v==l.line?'void':(v>l.line)==(l.side=='over')?'hit':'miss'}}}
    l.r==null?wait++:l.r=='hit'?hit++:l.r=='miss'?miss++:vd++}
  e.st=wait?'open':vd&&(e.kind=='flex'||!miss)?'check':'done';if(e.st=='done'&&e.paid==null)e.paid=e.kind=='flex'?(e.pays[miss]||0):miss?0:e.pays[0];return e}

// ---------- record ----------
const bar=(a,w,v,m)=>`<div class="bar"><span>${a}</span><span class="t"><i style="width:${Math.max(0,Math.min(100,w))}%"></i>${m!=null?`<s style="left:${m}%"></s>`:''}</span><b class="n v">${v}</b></div>`;
function record(){let h='';const C=REC;
  h+='<div><h2>Sixth Man\'s record</h2>';
  if(C&&C.graded){const k=C.take||{hit:0,n:0,exp:0},hit=k.hit,n=k.n,ex=k.exp,A=C.all;
    h+=`<p class="lead">Only counts picks at 55% or better, the ones it says to take. They're saved before the games and graded the next morning.</p><div class="tot"><div><b class="n">${hit}-${n-hit}</b><span>Strong picks</span></div><div><b class="n">${n?pct(hit/n):0}%</b><span>Hit rate</span></div><div><b class="n">${n?pct(ex/n):0}%</b><span>It expected</span></div></div>`;
    const T3=C.three||[],w3=T3.filter(x=>x.hit==3&&x.n==3).length;if(T3.length)h+=`<p class="lead">Nightly 3-pick: <b class="n">${w3} of ${T3.length}</b> hit all three. Legs: ${T3.reduce((a,x)=>a+x.hit,0)} of ${T3.reduce((a,x)=>a+x.n,0)}.</p>`;
    const cl=C.close||{n:0},bf=C.before;h+=`<p class="lead">${cl.n?`Lines moved our way after the pick on <b class="n">${cl.ours} of ${cl.n}</b>, and against us on ${cl.against}. More with us than against means the gaps are real.`:'Each pick\'s line gets checked again before tip-off, to see if it moved our way. None checked yet.'}</p>`;
    if(bf&&bf.n)h+=`<p class="lead">This count started over when the picks switched to PrizePicks gaps. The old way went ${bf.hit} of ${bf.n}.</p>`;
    if(n<200)h+=`<p class="lead gold">${n} picks is too few to judge. Give it about 200.</p>`;
    if(A&&A.n>n)h+=`<p class="lead">Everything it listed, including the passes: ${A.hit} of ${A.n}. By night:</p>`;
    h+=C.days.slice(-10).reverse().map(d=>bar(new Date(d.d+'T12:00').toLocaleDateString([],{month:'short',day:'numeric'}),d.hit/d.n*100,`${d.hit} of ${d.n}`)).join('');
    h+=`<details><summary>Latest graded picks</summary><div class="facts">${C.recent.map(r=>`<div><span>${esc(r.n)}<br><span class="dim">${Side(r.side)} ${r.line} ${NAME[r.s]}</span></span><span>${r.r=='void'?'<span class="dim">Did not play</span>':r.r=='push'?`Push, ${r.a}`:`<b class="${r.r==r.side?'cy':'red'}">${r.r==r.side?'Hit':'Miss'}</b>, finished with ${r.a}`}</span></div>`).join('')}</div></details>`}
  else h+='<p class="lead">Starts after the first night with real lines. The top picks are saved before the games and graded the next morning.</p>';
  h+='</div>';
  saved.forEach(settle);store.set('eb-entries',saved);const D=saved.filter(e=>e.st!='open'&&e.paid!=null),st=D.reduce((a,e)=>a+e.stake,0),pd=D.reduce((a,e)=>a+ +e.paid,0);
  h+=`<div><h2>Your entries</h2><p class="lead">Saved on this phone only, and graded every morning.</p>`;
  if(D.length)h+=`<div class="tot"><div><b class="n ${pd-st<0?'red':'cy'}">${money(pd-st)}</b><span>Profit</span></div><div><b class="n">${D.filter(e=>e.paid>e.stake).length} of ${D.length}</b><span>Made money</span></div><div><b class="n">${money(st)}</b><span>Put in</span></div></div>`;
  h+=saved.map((e,i)=>`<div class="ent"><header><b>${new Date(e.slate+'T12:00').toLocaleDateString([],{month:'short',day:'numeric'})}, ${e.legs.length}-pick ${e.kind=='flex'?'Flex':'Power'}, ${money(e.stake)}</b><button class="x" data-del="${i}">Delete</button></header>${e.legs.map(l=>`<div class="dim">${esc(l.n)} ${l.side} ${l.line} ${word(l.s)}${l.r=='hit'?` <b class="cy">Hit (${l.a})</b>`:l.r=='miss'?` <b class="red">Miss (${l.a})</b>`:l.r=='void'?' <b class="gold">Void</b>':''}</div>`).join('')}${e.st=='open'?`<span class="dim">Waiting on results. Had a ${pct(e.p)}% chance to go perfect.</span>`:`<label>${e.st=='check'&&e.paid==null?'<span class="gold">A pick was voided. What did it pay?</span>':'Paid'} $<input data-paid="${i}" inputmode="decimal" value="${e.paid??''}"></label>`}</div>`).join('')||'<p class="lead">Nothing saved yet. Build an entry and tap Save this entry.</p>';
  h+='</div>';
  if(R&&RL)h+=`<div><details><summary>How good is the model?</summary><p class="lead">On ${RL.props_tested.toLocaleString()} props from this season it never trained on, it picked the right side <b style="color:var(--ink)">${(RL.hit_all_model*100).toFixed(1)}%</b> of the time. Going by the last 5 games gets ${(RL.hit_all_last5_rule*100).toFixed(1)}%. Those lines were made from averages, so expect less against real ones.</p>${RL.calibration.map(c=>bar('Said '+c.bucket.replace('-',' to '),c.actual*100,pct(c.actual)+'%',c.promised*100)).join('')}<p class="lead" style="margin-top:8px">Bar: how often they hit. Gold mark: what it said.</p><p class="lead">Against real lines it was less accurate than the sportsbooks. So picks come from the gap between PrizePicks and the books, and the model only breaks ties.</p></details></div>`;
  $('rec').innerHTML=h}

// ---------- spoken briefing ----------
function brief(){const s=window.speechSynthesis;if(s.speaking){s.cancel();$('brief').classList.remove('on');return}
  const live=B.lines.length>0,T=best(10),V=verdict(T),Y=V.yes,h=new Date().getHours(),full=x=>x=='pra'?'points, rebounds and assists':word(x),say=c=>`${c.p.n}, ${c.side} ${c.l.v} ${full(c.s)}, ${pct(c.pr)} percent`;
  if(!T.length)return;const o=[`Good ${h<12?'morning':h<18?'afternoon':'evening'}. Sixth Man here. ${B.games.length==1?'One game':B.games.length+' games'} on the slate.`];
  if(allOn)o.push('Tonight\'s games have started. I\'ll have your results in the morning.');
  else if(!live)o.push(`${drop().big}. Early on, I'm watching ${T.slice(0,3).map(c=>c.p.n).join(', ')}.`);
  else if(Y.length<3)o.push('Not enough of your players have lines for a 3-pick.');
  else if(!V.ok)o.push(`Tonight's best three are ${Y.map(say).join('. And ')}. It's a thin one, so keep it small or sit out.`);
  else{o.push(`I like ${Y.length==1?'one pick':Y.length+' picks'}. ${Y.slice(0,4).map(say).join('. ')}.`);const b=Y.find(c=>c.p.b2b);if(b)o.push(`Note, ${b.p.n} is on a back-to-back.`);const w=Y.find(c=>c.split);if(w)o.push(`Check the news on ${w.p.n} first. The sportsbooks and I disagree.`)}
  const u=new SpeechSynthesisUtterance(o.join(' ')),v=s.getVoices();u.voice=v.find(x=>x.lang=='en-GB'&&/daniel|arthur|male|george|ryan/i.test(x.name))||v.find(x=>x.lang=='en-GB')||null;if(u.voice)u.lang='en-GB';u.rate=1.02;u.onend=u.onerror=()=>$('brief').classList.remove('on');$('brief').classList.add('on');s.speak(u)}

// ---------- moving around ----------
function details(on){$('details').hidden=!on;$('more').setAttribute('aria-expanded',on);$('more').textContent=on?'Close':'Details';if(on)curve(calc(sel.p,sel.s,sel.side))}
function toggle(id,s,side){const i=slip.findIndex(x=>x.id==id&&x.s==s);i<0?slip.push({id,s,side}):slip.splice(i,1);keepSlip();show();find();entry()}
function pick(id,s,side){sel={p:B.players.find(p=>p.id==id),s,side};show(true);if(innerWidth<900)scrollTo({top:0,behavior:calm.matches?'auto':'smooth'})}
function refresh(k){show(false,k);entry()}
function setLine(v,keep){if(!(v>=0&&v<200))return;const k=key(sel.p,sel.s),r=B.real[k];if(r&&r.line==v)delete mine[k];else mine[k]=v;store.set('eb-lines-'+B.slate,mine);refresh(keep)}
function route(){const h=location.hash.slice(1),V=['picks','entry','record'];view=V.includes(h)?h:'picks';for(const x of V)$('v-'+x).hidden=x!=view;
  document.querySelectorAll('nav a').forEach(a=>a.hash=='#'+view?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));scrollTo(0,0);if(!B)return;holo.run(view=='picks');if(view=='picks'&&!$('details').hidden)curve(calc(sel.p,sel.s,sel.side))}
function bind(){const near=(e,q)=>e.target.closest(q);
  document.querySelector('.list').onclick=e=>{const b=near(e,'button');if(!b||!b.dataset.id)return;const d=b.dataset;b.classList.contains('plus')?toggle(+d.id,d.s,d.side):pick(+d.id,d.s,d.side)};
  $('more').onclick=()=>details($('details').hidden);
  $('t-stats').onclick=e=>{const b=near(e,'.chip');if(b){sel.s=b.dataset.s;sel.side=null;show(true)}};
  $('up').onclick=()=>setLine(lineFor(sel.p,sel.s).v+.5);$('dn').onclick=()=>setLine(Math.max(.5,lineFor(sel.p,sel.s).v-.5));$('t-src').onclick=e=>{if(near(e,'#reset'))setLine(lineFor(sel.p,sel.s).post)};
  $('line').oninput=e=>{const v=parseFloat(e.target.value.replace(',','.'));if(v>0)setLine(v,true)};$('line').onfocus=e=>e.target.select();$('line').onblur=e=>{e.target.value=lineFor(sel.p,sel.s).v};
  let dr=false;const cv=$('curve'),mv=e=>{const r=cv.getBoundingClientRect(),n=(e.clientX-r.left)/r.width*(curveMax+1)-.5,v=Math.min(curveMax-.5,Math.max(.5,Math.floor(n)+.5));if(v!=lineFor(sel.p,sel.s).v)setLine(v)};
  cv.onpointerdown=e=>{dr=true;try{cv.setPointerCapture(e.pointerId)}catch{}mv(e)};cv.onpointermove=e=>{if(dr)mv(e)};cv.onpointerup=cv.onpointercancel=()=>{dr=false};
  for(const s of['over','under'])$('s-'+s).onclick=()=>{sel.side=s;const x=slip.find(x=>x.id==sel.p.id&&x.s==sel.s);if(x){x.side=s;keepSlip();entry()}show()};
  $('add').onclick=()=>toggle(sel.p.id,sel.s,sel.side);
  $('legs').onclick=e=>{const b=near(e,'.x');if(b){slip.splice(+b.dataset.i,1);keepSlip();entry();show()}};
  $('takes').addEventListener('click',e=>{if(near(e,'#all3')){auto(3);location.hash='entry'}});$('auto').onclick=e=>{const b=near(e,'button');if(b)auto(+b.dataset.n)};$('kind').onclick=e=>{const b=near(e,'button');if(b){kind=b.dataset.k;entry()}};
  for(const i of['stake','pay0','pay1','pay2'])$(i).oninput=entry;$('save').onclick=saveEntry;$('q').oninput=find;
  $('rec').onclick=e=>{const b=near(e,'[data-del]');if(!b)return;if(b.dataset.sure){saved.splice(+b.dataset.del,1);store.set('eb-entries',saved);record()}else{b.dataset.sure=1;b.textContent='Tap again to delete'}};
  $('rec').onchange=e=>{const i=e.target.dataset.paid;if(i!=null){const v=parseFloat(e.target.value);saved[i].paid=v>=0?v:null;store.set('eb-entries',saved);record()}};
  if('speechSynthesis'in window){speechSynthesis.getVoices();$('brief').hidden=false;$('brief').onclick=brief}
  let t;addEventListener('resize',()=>{clearTimeout(t);t=setTimeout(()=>{if(view=='picks'&&!$('details').hidden)curve(calc(sel.p,sel.s,sel.side))},120)})}

document.querySelectorAll('.mark').forEach((m,i)=>{m.innerHTML=mark(!i)});
{let seen=calm.matches;try{seen=seen||sessionStorage.getItem('sm-boot');sessionStorage.setItem('sm-boot',1)}catch{}if(!seen){const b=$('boot');b.hidden=false;const end=()=>{b.hidden=true};b.onclick=end;setTimeout(end,2250)}}
const slow=setTimeout(()=>{if(!B)$('slate').textContent='Still loading. Check your connection.'},7000);
addEventListener('hashchange',route);route();
const load=f=>fetch(f,{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error(r.status);return r.json()}),soft=f=>load(f).catch(()=>null);
const extras=Promise.all(['model/results/report.json','model/results/report_live.json','record.json','results.json'].map(soft)).then(x=>{[R,RL,REC]=x;RES=x[3]||{}});
load('board.json').then(b=>{B=b;B.real=Object.fromEntries(b.lines.map(l=>[l.id+l.s,l]));mine=store.get('eb-lines-'+b.slate,{});slip=store.get('eb-slip-'+b.slate,[]);
  const d=new Date(b.slate+'T12:00'),up=new Date(b.built),N=[],last=Math.max(...b.games.map(g=>+new Date(g.tip)));allOn=Date.now()>last;clearTimeout(slow);
  $('slate').innerHTML=`${d.toLocaleDateString([],{weekday:'short',month:'short',day:'numeric'})}, ${b.games.length} game${b.games.length==1?'':'s'}${b.lines.length?`<br>Lines from ${new Date(b.lines_at||b.built).toLocaleString([],{weekday:'short',hour:'numeric',minute:'2-digit'})}`:''}`;
  if(Date.now()>last+36e5*3)N.push('These games are over. The next ones load after the morning update.');
  if(b.lines.length&&b.odds.games.length<b.games.length)N.push(`Real lines cover ${b.odds.games.length} of ${b.games.length} games. For the others, search the player and set the line in Details.`);
  if(!b.injuries)N.push('The injury report didn\'t load, so check who is playing.');
  $('notice').innerHTML=N.map(n=>`<p class="notice">${esc(n)}</p>`).join('');
  $('boardgrid').hidden=false;holo=Scene($('holo'));
  bind();const t=best(1)[0]||calc(b.players[0],'pts');sel={p:t.p,s:t.s,side:t.side};entry();show(true);if(innerWidth>=900)details(true);route();setInterval(()=>{if(!document.hidden&&view=='picks'&&document.activeElement!=$('q'))list()},6e4);
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>{if(view=='picks')holo.run(true)});
  return extras.then(record)}).catch(e=>{console.error(e);if(B)return;$('slate').textContent='No board yet';$('notice').innerHTML='<p class="notice">Tonight\'s board didn\'t load. Check your connection and refresh. If it keeps happening, the daily update may have failed.</p>'});
}
