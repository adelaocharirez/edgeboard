{
const $=i=>document.getElementById(i),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ST=['pts','reb','ast','fg3m','pra'],NAME={pts:'Points',reb:'Rebounds',ast:'Assists',fg3m:'Threes',pra:'PRA'},IX={pts:4,reb:5,ast:6,fg3m:7},POS={G:'guards',W:'wings',B:'centers'};
const word=s=>s=='pra'?'PRA':NAME[s].toLowerCase(),pct=v=>Math.round(v*100),Side=s=>s=='over'?'Over':'Under',money=v=>(v<0?'-$':'$')+Math.abs(v).toFixed(2);
const store={get(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};
const calm=matchMedia('(prefers-reduced-motion:reduce)'),BE=.577;
let B,R,RL,REC,RES={},sel,filt='All',mode='best',mine={},slip=[],kind='power',saved=store.get('eb-entries',[]),holo,radar,view='board';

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
function pool(){let a=[];const any=B.lines.length>0;for(const p of B.players)for(const s of ST){const l=lineFor(p,s);if(any?!l.real||!l.r:l.junk)continue;a.push(calc(p,s))}return a}
// lines you can play on PrizePicks come first; sportsbook-only lines fill in on a thin slate
function playable(a){const pp=a.filter(c=>c.l.r&&c.l.r.src=='PrizePicks');return new Set(pp.map(c=>c.p.id)).size>=10?pp:a}
function best(n,s){const seen=new Set;return playable(pool()).filter(c=>!s||s=='All'||c.s==s).sort((a,b)=>b.pr-a.pr).filter(c=>!seen.has(c.p.id)&&seen.add(c.p.id)).slice(0,n)}
// where the sportsbooks alone say the PrizePicks number is off
function gaps(n,s){return pool().filter(c=>c.l.r&&c.l.r.src=='PrizePicks'&&!c.l.r.solo&&(!s||s=='All'||c.s==s)).map(c=>{const k=c.o.market,sd=k.over>=k.under?'over':'under';return{...calc(c.p,c.s,sd),g:k[sd]}}).sort((a,b)=>b.g-a.g).slice(0,n)}

// ---------- the target ----------
let shown=0,ani=0;
function count(to){cancelAnimationFrame(ani);const put=v=>{$('t-pct').innerHTML=`${v}<small>%</small>`};if(calm.matches){shown=to;put(to);return}const from=shown,t0=performance.now();(function f(t){const k=Math.min(1,Math.max(0,(t-t0)/420)),v=Math.round(from+(to-from)*(1-Math.pow(1-k,3)));shown=v;put(v);if(k<1)ani=requestAnimationFrame(f)})(t0)}
let curveMax=1;
function curve(c){const W=$('curve').clientWidth||358,H=112,s=c.s,kt=B.k[s],mu=Math.max(c.p.mu[s],c.l.mm||0),max=Math.max(4,Math.ceil(Math.max(mu*2.1,c.l.v+1)));curveMax=max;
  const d=Engine.curve(c.p.mu[s],c.l.mm,kt,B.w,max),top=Math.max(...d),w=W/(max+1),x=v=>(v+.5)*w,b0=H-20;let o='';
  d.forEach((v,n)=>{const h=v/top*62,on=c.side=='over'?n>c.l.v:n<c.l.v;o+=`<rect x="${(n*w+Math.min(1,w*.12)).toFixed(1)}" y="${(b0-h).toFixed(1)}" width="${Math.max(w-Math.min(2,w*.24),.8).toFixed(1)}" height="${Math.max(h,1).toFixed(1)}" fill="${on?'#63dcf7':'#1d5063'}"/>`});
  const step=max>50?10:max>22?5:max>10?2:1;for(let n=0;n<=max;n+=step)o+=`<text x="${x(n)}" y="${H-3}" text-anchor="middle" fill="#8bb0bf">${n}</text>`;
  const L=x(c.l.v);o+=`<path d="M${L} 8V${b0}" stroke="#ffc04d" stroke-width="2"/><circle cx="${L}" cy="8" r="7" fill="#ffc04d"/>`;
  const mk=(v,t,y,col)=>{const X=x(v),end=X>W*.62;return`<path d="M${X} ${y+3}V${b0}" stroke="${col}" stroke-dasharray="2 4"/><text x="${end?X-6:X+6}" y="${y+7}" text-anchor="${end?'end':'start'}" fill="${col}" paint-order="stroke" stroke="#062330" stroke-width="4">${t} ${v.toFixed(1)}</text>`};
  if(c.l.mm!=null&&!c.l.r.solo)o+=mk(c.l.mm,'Books expect',2,'#e2f6fc')+mk(c.p.mu[s],'Model expects',19,'#8bb0bf');else o+=mk(c.p.mu[s],'Model expects',2,'#e2f6fc');
  $('curve').setAttribute('viewBox',`0 0 ${W} ${H}`);$('curve').innerHTML=o}
function says(c){const line=(t,v,f)=>`<span class="${f?'':'dim'}">${t}</span><span class="t ${f?'f':''}"><i style="width:${v*100}%"></i>${f?'<s></s>':''}</span><b class="n">${pct(v)}%</b>`;let h='';
  if(c.k==null){h=`<span class="wide gold">Model only. ${c.l.real?'No sportsbook has posted this one, so nothing is checking the model.':'Real lines load around 3:37 PM Central. Until then this is practice.'}</span>`}
  else{h=line('Model',c.m)+line(c.l.r.solo?'PrizePicks':'Sportsbooks',c.k)+line('Combined',c.pr,true);
    if(c.split)h+=`<span class="wide gold">The model is ${pct(Math.abs(c.m-c.k))} points ${c.m>c.k?'higher':'lower'} than the ${c.l.r.solo?'line':'books'}. They see news it can't, so the combined number leans their way.</span>`}
  $('says').innerHTML=h}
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
  $('t-name').textContent=p.n;$('t-sub').textContent=`${p.t} ${p.h?'vs':'at'} ${p.o}, ${tip(game(p.g))}`;count(pct(c.pr));holo.set(v,c.l.v,c.side,fresh);
  $('holo').setAttribute('aria-label',`${NAME[c.s]} in the last ${v.length} games: ${v.join(', ')}. ${Side(c.side)} ${c.l.v} hit ${h} times.`);
  $('t-stats').innerHTML=ST.map(s=>`<button class="chip" data-s="${s}" aria-pressed="${s==c.s}">${NAME[s]}</button>`).join('');
  if(!keep)$('line').value=c.l.v;$('t-src').innerHTML=c.l.post!=null&&c.l.v!=c.l.post?`your line <button id="reset">Use ${c.l.post}</button>`:c.l.real?c.l.src:'<span class="gold">practice line, set yours</span>';
  for(const s of['over','under']){const b=$('s-'+s);b.setAttribute('aria-pressed',s==c.side);b.lastChild.textContent=pct(c.o[s])+'%'}
  curve(c);says(c);facts(c,h);const on=slip.some(x=>x.id==p.id&&x.s==c.s);$('add').textContent=on?'Remove from entry':'Add to entry';$('add').classList.toggle('on',on);list()}

// ---------- the list ----------
const row=(c,i,big,sub)=>`<button class="row" data-id="${c.p.id}" data-s="${c.s}" data-side="${c.side}" aria-current="${!!sel&&sel.p==c.p&&sel.s==c.s}"><span class="rk n">${i}</span><span class="nm">${esc(c.p.n)}${c.p.q?` <span class="gold" style="font-weight:400;font-size:14px">${esc(c.p.q)}</span>`:''}</span><span class="p n">${big}</span><span class="sub"><span class="${c.side=='over'?'cy':'gold'}">${Side(c.side)} ${c.l.v} ${NAME[c.s]}</span>${sub}</span><i style="width:${c.pr*100}%"></i><s></s></button>`;
const both=c=>c.k==null?`, model ${c.p.mu[c.s].toFixed(1)}`:`<br>Model ${pct(c.m)}%, ${c.l.r.solo?'no books':`books ${pct(c.k)}%`}`;
function list(){const g=mode=='gap',t=g?gaps(10,filt):best(10,filt);
  $('mode').hidden=!B.lines.length;for(const b of $('mode').children)b.setAttribute('aria-pressed',b.dataset.m==mode);
  $('toplead').textContent=g?'Where PrizePicks set a number the sportsbooks disagree with. This ignores the model, and it\'s the most dependable edge on the page.':!B.lines.length?'The model against practice lines made from recent averages. Good for a first look, not for betting.':'One pick per player, model and books combined. The gold mark is 58%, what each leg of a standard 2-pick Power Play needs.';
  $('top').innerHTML=t.map((c,i)=>g?row(c,i+1,pct(c.g)+'%',`<br>Books expect ${c.l.mm.toFixed(1)}`):row(c,i+1,pct(c.pr)+'%',both(c))).join('')||`<p class="lead">${B.lines.length?'No lines for that stat yet. Pick another one.':'No practice lines for that stat.'}</p>`}
function call(){const t=best(200),n=t.filter(c=>c.pr>=BE).length,g=gaps(200).filter(c=>c.g>=BE).length;let a,b;
  if(!B.lines.length){a='Practice mode until lines post';b='Projections are live. Real PrizePicks and sportsbook lines load around 3:37 PM Central.'}
  else if(!n){a='Nothing clears the bar right now';b=`The best pick is ${pct(t[0].pr)}%, and a standard 2-pick needs 58% on each. Skipping is a real option.`}
  else{a=n==1?'1 pick clears the bar':`${n} picks clear the bar`;b=`At 58% or better, enough to beat a standard 2-pick Power Play.${g?` The books alone back ${g==1?'one':g} PrizePicks line${g==1?'':'s'} at that level.`:''}`}
  $('call').innerHTML=`${a}<span>${b}</span>`}
function chips(){$('filters').innerHTML=['All',...ST].map(f=>`<button class="chip" data-f="${f}" aria-pressed="${f==filt}">${f=='All'?'All':NAME[f]}</button>`).join('')}

// ---------- radar ----------
function radarView(){const a=playable(pool());radar.set(a,B.games.map(g=>({id:g.id,name:`${g.away} ${g.home}`})));$('radpick').innerHTML='';
  const t=a.filter(c=>c.pr>=BE).sort((x,y)=>y.pr-x.pr).slice(0,25);$('radlist').innerHTML=t.map((c,i)=>row(c,i+1,pct(c.pr)+'%',both(c))).join('')||'<p class="lead">Nothing is inside the circle right now. The closest picks are on the Board.</p>'}

// ---------- players ----------
function players(){const q=$('q').value.trim().toLowerCase();let h='';
  for(const g of B.games){const ps=B.players.filter(p=>p.g==g.id&&(!q||(p.n+' '+p.t).toLowerCase().includes(q)));if(!ps.length)continue;
    h+=`<div class="game"><div class="gh"><h3>${esc(g.away)} at ${esc(g.home)}</h3><span class="dim">${tip(g)}</span></div>${g.out.length?`<div class="outs">Out: ${g.out.map(o=>`${esc(o.n)} (${esc(o.t)})`).join(', ')}</div>`:''}<div class="pt hd"><span>Player</span><span>Min</span><span>Pts</span><span>Reb</span><span>Ast</span><span>3s</span><span>PRA</span></div>`;
    h+=ps.map(p=>`<div class="pt"><button class="nm" data-id="${p.id}" data-s="pts">${esc(p.n)}<small>${esc(p.t)}${p.b2b?', back-to-back':''}${p.q?`, <span class="gold">${esc(p.q)}</span>`:''}</small></button><span class="n dim">${p.min.toFixed(0)}</span>${ST.map(s=>`<button class="n" data-id="${p.id}" data-s="${s}" aria-label="${esc(p.n)} ${NAME[s]} ${p.mu[s].toFixed(1)}">${p.mu[s].toFixed(1)}</button>`).join('')}</div>`).join('')+'</div>'}
  $('plist').innerHTML=h||'<p class="lead" style="margin-top:20px">Nobody by that name is projected tonight. Try a last name or a team code like BOS.</p>'}

// ---------- entry ----------
const num=i=>parseFloat(String($(i).value).replace(',','.'))||0;
const legs=()=>slip.map(x=>({...calc(B.players.find(p=>p.id==x.id),x.s,x.side)}));
const simLeg=c=>({p:c.pr,side:c.side,s:c.s,id:c.p.id,t:c.p.t,g:c.p.g});
function keepSlip(){store.set('eb-slip-'+B.slate,slip)}
function auto(n){const t=best(60),pickd=[];for(const c of t){if(pickd.length==n)break;if(pickd.length==n-1&&n>1&&new Set(pickd.map(x=>x.p.t)).size==1&&c.p.t==pickd[0].p.t)continue;pickd.push(c)}slip=pickd.map(c=>({id:c.p.id,s:c.s,side:c.side}));keepSlip();entry();show()}
function entry(){slip=slip.filter(x=>B.players.some(p=>p.id==x.id));const L=legs(),n=L.length;$('nentry').textContent=n?`Entry (${n})`:'Entry';$('calc').hidden=!n;
  $('legs').innerHTML=L.map((c,i)=>`<div class="leg"><div><b style="font-weight:600">${esc(c.p.n)}</b><div class="dim">${Side(c.side)} ${c.l.v} ${NAME[c.s]}${c.l.real?'':', <span class="gold">practice line</span>'}</div></div><b class="n" style="font-size:26px">${pct(c.pr)}%</b><button class="x" data-i="${i}" aria-label="Remove ${esc(c.p.n)}">×</button></div>`).join('')||'<p class="lead">No picks yet. Use a button above, or open a player on the Board and tap Add to entry.</p>';
  for(const b of $('kind').children)b.setAttribute('aria-pressed',b.dataset.k==kind);const fx=kind=='flex';document.querySelectorAll('.fld.flex').forEach(e=>e.hidden=!fx);$('f2').hidden=!fx||n<5;if(!n)return;
  const D=Engine.simulate(L.map(simLeg),B.corr),all=D[n],solo=L.reduce((a,c)=>a*c.pr,1),stake=num('stake'),pays=[num('pay0'),fx?num('pay1'):0,fx&&n>=5?num('pay2'):0],fake=L.some(c=>!c.l.real),shaky=L.filter(c=>c.split);
  let cls='',v=`<b class="n big">${(all*100).toFixed(all<.1?1:0)}%</b>chance all ${n} hit.`;
  if(fx)v+=` One miss: <b class="n">${pct(D[n-1])}%</b>.${n>=5?` Two misses: <b class="n">${pct(D[n-2])}%</b>.`:''}`;
  else if(all>0)v+=` To break even, $${stake} has to pay at least <b class="n">${money(stake/all)}</b>.`;
  if(pays[0]&&stake&&!fake){const ev=pays[0]*all+pays[1]*(D[n-1]||0)+pays[2]*(D[n-2]||0)-stake;cls=ev>0?'good':'bad';v+=ev>0?`<p><b class="gold">The payout beats the risk.</b> Averages a gain of <b class="n">${money(ev)}</b> per entry, if these percentages are right.</p>`:`<p><b class="red">The payout is too low.</b> Averages a loss of <b class="n">${money(-ev)}</b> per entry.</p>`}
  else if(fx&&!fake)v+='<p class="dim">Type in all the payouts to see if it\'s worth it.</p>';
  if(fake)v+='<p class="gold">Some picks use practice lines. Set the real line on each one to see if the payout is worth it.</p>';
  if(shaky.length)v+=`<p class="gold">The model and the books are far apart here, so check the news first: ${esc(shaky.map(c=>c.p.n).join(', '))}</p>`;
  const df=all/solo-1;if(Math.abs(df)>=.02)v+=`<p class="dim">Some of these are in the same game, which makes all of them hitting ${Math.abs(df*100).toFixed(0)}% ${df>0?'more':'less'} likely than if they were separate. That's counted here.</p>`;
  if(n>1&&new Set(L.map(c=>c.p.t)).size==1)v+='<p class="gold">PrizePicks usually needs players from at least two teams.</p>';
  $('verdict').className='verdict '+cls;$('verdict').innerHTML=v;$('save').textContent='Save this entry';$('save').disabled=fake||!stake}
function saveEntry(){const L=legs(),n=L.length;saved.unshift({at:Date.now(),slate:B.slate,kind,stake:num('stake'),pays:[num('pay0'),num('pay1'),num('pay2')],p:Engine.simulate(L.map(simLeg),B.corr)[n],legs:L.map(c=>({id:c.p.id,g:c.p.g,n:c.p.n,s:c.s,line:c.l.v,side:c.side,p:c.pr})),paid:null});store.set('eb-entries',saved);slip=[];keepSlip();entry();show();record();location.hash='record'}
// graded on the phone from the published box scores; nothing about your entries leaves it
function settle(e){let hit=0,miss=0,vd=0,wait=0;for(const l of e.legs){if(l.r==null){const g=RES[l.g];if(g){const x=g[l.id];if(!x)l.r='void';else{const v=l.s=='pra'?x[1]+x[2]+x[3]:x[{pts:1,reb:2,ast:3,fg3m:4}[l.s]];l.a=v;l.r=v==l.line?'void':(v>l.line)==(l.side=='over')?'hit':'miss'}}}
    l.r==null?wait++:l.r=='hit'?hit++:l.r=='miss'?miss++:vd++}
  e.st=wait?'open':vd&&(e.kind=='flex'||!miss)?'check':'done';if(e.st=='done'&&e.paid==null)e.paid=e.kind=='flex'?(e.pays[miss]||0):miss?0:e.pays[0];return e}

// ---------- record ----------
const bar=(a,w,v,m)=>`<div class="bar"><span>${a}</span><span class="t"><i style="width:${Math.max(0,Math.min(100,w))}%"></i>${m!=null?`<s style="left:${m}%"></s>`:''}</span><b class="n v">${v}</b></div>`;
function record(){let h='';const C=REC;
  h+='<div><h2>Edge Board\'s record</h2>';
  if(C&&C.graded){const hit=C.days.reduce((a,d)=>a+d.hit,0),n=C.days.reduce((a,d)=>a+d.n,0),ex=C.days.reduce((a,d)=>a+d.exp,0);
    h+=`<p class="lead">Every top 10 is saved before the games and graded the next morning against real lines.</p><div class="tot"><div><b class="n">${hit}-${n-hit}</b><span>Top 10 picks</span></div><div><b class="n">${n?pct(hit/n):0}%</b><span>Hit rate</span></div><div><b class="n">${n?pct(ex/n):0}%</b><span>It expected</span></div></div>`;
    if(n<200)h+=`<p class="lead gold">${n} picks is too few to judge. Give it about 200.</p>`;
    h+=C.days.slice(-10).reverse().map(d=>bar(new Date(d.d+'T12:00').toLocaleDateString([],{month:'short',day:'numeric'}),d.hit/d.n*100,`${d.hit} of ${d.n}`)).join('');
    if(C.brier.combined!=null){const b=C.brier,o=Object.entries(b).sort((x,y)=>x[1]-y[1])[0][0];h+=`<p class="lead" style="margin-top:12px">Most accurate so far across ${C.graded.toLocaleString()} props: <b style="color:var(--ink)">${{model:'the model alone',market:'the sportsbooks alone',combined:'the two combined'}[o]}</b>.</p>`}
    h+=`<details><summary>Latest graded picks</summary><div class="facts">${C.recent.map(r=>`<div><span>${esc(r.n)}<br><span class="dim">${Side(r.side)} ${r.line} ${NAME[r.s]}</span></span><span>${r.r=='void'?'<span class="dim">Did not play</span>':r.r=='push'?`Push, ${r.a}`:`<b class="${r.r==r.side?'cy':'red'}">${r.r==r.side?'Hit':'Miss'}</b>, finished with ${r.a}`}</span></div>`).join('')}</div></details>`}
  else h+='<p class="lead">Starts after the first night with real lines. Every top 10 is saved before the games and graded the next morning.</p>';
  h+=`<p class="lead">The books set the number, and the model nudges it. Right now its pull is set to <b style="color:var(--ink)">${pct(B?B.w:.2)}%</b>. Once 150 props are graded, that goes up or down on its own, based on who's been right.</p></div>`;
  saved.forEach(settle);store.set('eb-entries',saved);const D=saved.filter(e=>e.st!='open'&&e.paid!=null),st=D.reduce((a,e)=>a+e.stake,0),pd=D.reduce((a,e)=>a+ +e.paid,0);
  h+=`<div><h2>Your entries</h2><p class="lead">Saved only in this browser, and graded automatically each morning. The site is public, but nobody else can see these.</p>`;
  if(D.length)h+=`<div class="tot"><div><b class="n ${pd-st<0?'red':'cy'}">${money(pd-st)}</b><span>Profit</span></div><div><b class="n">${D.filter(e=>e.paid>e.stake).length} of ${D.length}</b><span>Made money</span></div><div><b class="n">${money(st)}</b><span>Put in</span></div></div>`;
  h+=saved.map((e,i)=>`<div class="ent"><header><b>${new Date(e.slate+'T12:00').toLocaleDateString([],{month:'short',day:'numeric'})}, ${e.legs.length}-pick ${e.kind=='flex'?'Flex':'Power'}, ${money(e.stake)}</b><button class="x" data-del="${i}">Delete</button></header>${e.legs.map(l=>`<div class="dim">${esc(l.n)} ${l.side} ${l.line} ${word(l.s)}${l.r=='hit'?` <b class="cy">Hit (${l.a})</b>`:l.r=='miss'?` <b class="red">Miss (${l.a})</b>`:l.r=='void'?' <b class="gold">Void</b>':''}</div>`).join('')}${e.st=='open'?`<span class="dim">Waiting on results. Had a ${pct(e.p)}% chance to go perfect.</span>`:`<label>${e.st=='check'&&e.paid==null?'<span class="gold">A pick was voided. What did it pay?</span>':'Paid'} $<input data-paid="${i}" inputmode="decimal" value="${e.paid??''}"></label>`}</div>`).join('')||'<p class="lead">Nothing saved yet. Build an entry and tap Save this entry.</p>';
  h+='</div>';
  if(R){h+=`<div><h2>The practice test</h2><p class="lead">${R.props_tested.toLocaleString()} props from 2024-25 and 2025-26, seasons that version never trained on. The lines came from player averages, which are softer than real ones, so real hit rates will be lower.</p>${R.calibration.map(c=>bar('Said '+c.bucket.replace('-',' to '),c.actual*100,pct(c.actual)+'%',c.promised*100)).join('')}<p class="lead" style="margin-top:8px">Bar: how often they hit. Gold mark: what it said.</p>${bar('This model',R.hit_all_model*100,(R.hit_all_model*100).toFixed(1)+'%')}${bar('Last 5 average',R.hit_all_last5_rule*100,(R.hit_all_last5_rule*100).toFixed(1)+'%')}${RL?`<p class="lead" style="margin-top:8px">The version running now, on ${RL.props_tested.toLocaleString()} props from this season: <b style="color:var(--ink)">${(RL.hit_all_model*100).toFixed(1)}%</b>, against ${(RL.hit_all_last5_rule*100).toFixed(1)}% for the last 5 average.</p>`:''}</div>`;
    const G={form:'Recent form',minutes_model:'Projected minutes',lineup:'Teammates out',minutes:'Past minutes',role:'Role and time off',matchup:'Matchup',pace:'Pace',venue:'Home or away',rest:'Rest'},sh=Object.entries((RL||R).shap_share_by_group),mx=sh[0][1];
    h+=`<div><h2>What drives a projection</h2><p class="lead">Share of the model's decision that comes from each kind of information.</p>${sh.map(([k,v])=>bar(G[k]||k,v/mx*100,v<.01?'<1%':pct(v)+'%')).join('')}</div>`}
  $('rec').innerHTML=h}

// ---------- spoken briefing ----------
function brief(){const s=window.speechSynthesis;if(s.speaking){s.cancel();$('brief').classList.remove('on');return}
  const T=best(3),h=new Date().getHours(),n=best(200).filter(c=>c.pr>=BE).length,say=c=>`${c.p.n}, ${c.side} ${c.l.v} ${c.s=='pra'?'points, rebounds and assists':word(c.s)}, ${pct(c.pr)} percent`,o=[`Good ${h<12?'morning':h<18?'afternoon':'evening'}. ${B.games.length==1?'One game':B.games.length+' games'} on the board.`];
  if(!B.lines.length)o.push('Real lines are not in yet, so these are practice numbers.');else o.push(n?`${n==1?'One pick clears':n+' picks clear'} the bar.`:'Nothing clears the bar right now.');
  o.push(`Top of the list: ${T.map(say).join('. ')}.`);const g=gaps(1)[0];if(g&&g.g>=.55)o.push(`Biggest gap between Prize Picks and the sportsbooks: ${g.p.n}, ${g.side} ${g.l.v} ${g.s=='pra'?'points, rebounds and assists':word(g.s)}. The books expect ${g.l.mm.toFixed(1)}.`);
  const b=T.find(c=>c.p.b2b);if(b)o.push(`${b.p.n} is on a back-to-back.`);const w=T.find(c=>c.split);if(w)o.push(`Careful with ${w.p.n}. The model and the books disagree.`);
  const u=new SpeechSynthesisUtterance(o.join(' ')),v=s.getVoices();u.voice=v.find(x=>x.lang=='en-GB'&&/daniel|arthur|male|george|ryan/i.test(x.name))||v.find(x=>x.lang=='en-GB')||null;if(u.voice)u.lang='en-GB';u.rate=1.02;u.onend=u.onerror=()=>$('brief').classList.remove('on');$('brief').classList.add('on');s.speak(u)}

// ---------- moving around ----------
function pick(id,s,side,go){sel={p:B.players.find(p=>p.id==id),s,side};show(true);if(go)location.hash='board';if(innerWidth<900)scrollTo({top:0,behavior:calm.matches?'auto':'smooth'})}
function refresh(k){show(false,k);call();entry()}
function setLine(v,keep){if(!(v>=0&&v<200))return;const k=key(sel.p,sel.s),r=B.real[k];if(r&&r.line==v)delete mine[k];else mine[k]=v;store.set('eb-lines-'+B.slate,mine);refresh(keep)}
function route(){const h=location.hash.slice(1),V=['board','radar','players','entry','record'];view=V.includes(h)?h:'board';for(const x of V)$('v-'+x).hidden=x!=view;
  document.querySelectorAll('nav a').forEach(a=>a.hash=='#'+view?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));scrollTo(0,0);if(!B)return;holo.run(view=='board');radar.run(view=='radar');if(view=='radar')radarView();if(view=='board')curve(calc(sel.p,sel.s,sel.side))}
function bind(){const near=(e,q)=>e.target.closest(q),open=(e,go)=>{const b=near(e,'.row');if(b)pick(+b.dataset.id,b.dataset.s,b.dataset.side,go)};
  $('top').onclick=e=>open(e);$('radlist').onclick=$('radpick').onclick=e=>open(e,true);
  $('plist').onclick=e=>{const b=near(e,'button');if(b)pick(+b.dataset.id,b.dataset.s,null,true)};
  $('t-stats').onclick=e=>{const b=near(e,'.chip');if(b){sel.s=b.dataset.s;sel.side=null;show(true)}};
  $('filters').onclick=e=>{const b=near(e,'.chip');if(b){filt=b.dataset.f;chips();list()}};
  $('mode').onclick=e=>{const b=near(e,'button');if(b){mode=b.dataset.m;list()}};
  $('up').onclick=()=>setLine(lineFor(sel.p,sel.s).v+.5);$('dn').onclick=()=>setLine(Math.max(.5,lineFor(sel.p,sel.s).v-.5));$('t-src').onclick=e=>{if(near(e,'#reset'))setLine(lineFor(sel.p,sel.s).post)};
  $('line').oninput=e=>{const v=parseFloat(e.target.value.replace(',','.'));if(v>0)setLine(v,true)};$('line').onfocus=e=>e.target.select();$('line').onblur=e=>{e.target.value=lineFor(sel.p,sel.s).v};
  let dr=false;const cv=$('curve'),mv=e=>{const r=cv.getBoundingClientRect(),n=(e.clientX-r.left)/r.width*(curveMax+1)-.5,v=Math.min(curveMax-.5,Math.max(.5,Math.floor(n)+.5));if(v!=lineFor(sel.p,sel.s).v)setLine(v)};
  cv.onpointerdown=e=>{dr=true;try{cv.setPointerCapture(e.pointerId)}catch{}mv(e)};cv.onpointermove=e=>{if(dr)mv(e)};cv.onpointerup=cv.onpointercancel=()=>{dr=false};
  for(const s of['over','under'])$('s-'+s).onclick=()=>{sel.side=s;const x=slip.find(x=>x.id==sel.p.id&&x.s==sel.s);if(x){x.side=s;keepSlip();entry()}show()};
  $('add').onclick=()=>{const i=slip.findIndex(x=>x.id==sel.p.id&&x.s==sel.s);i<0?slip.push({id:sel.p.id,s:sel.s,side:sel.side}):slip.splice(i,1);keepSlip();show();entry()};
  $('legs').onclick=e=>{const b=near(e,'.x');if(b){slip.splice(+b.dataset.i,1);keepSlip();entry();show()}};
  $('auto').onclick=e=>{const b=near(e,'button');if(b)auto(+b.dataset.n)};$('kind').onclick=e=>{const b=near(e,'button');if(b){kind=b.dataset.k;entry()}};
  for(const i of['stake','pay0','pay1','pay2'])$(i).oninput=entry;$('save').onclick=saveEntry;$('q').oninput=players;
  $('rec').onclick=e=>{const b=near(e,'[data-del]');if(!b)return;if(b.dataset.sure){saved.splice(+b.dataset.del,1);store.set('eb-entries',saved);record()}else{b.dataset.sure=1;b.textContent='Tap again to delete'}};
  $('rec').onchange=e=>{const i=e.target.dataset.paid;if(i!=null){const v=parseFloat(e.target.value);saved[i].paid=v>=0?v:null;store.set('eb-entries',saved);record()}};
  if('speechSynthesis'in window){speechSynthesis.getVoices();$('brief').hidden=false;$('brief').onclick=brief}
  let t;addEventListener('resize',()=>{clearTimeout(t);t=setTimeout(()=>{if(view=='board')curve(calc(sel.p,sel.s,sel.side))},120)})}

addEventListener('hashchange',route);route();
const load=f=>fetch(f,{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error(r.status);return r.json()}),soft=f=>load(f).catch(()=>null);
const extras=Promise.all(['model/results/report.json','model/results/report_live.json','record.json','results.json'].map(soft)).then(x=>{[R,RL,REC]=x;RES=x[3]||{}});
load('board.json').then(b=>{B=b;B.real=Object.fromEntries(b.lines.map(l=>[l.id+l.s,l]));mine=store.get('eb-lines-'+b.slate,{});slip=store.get('eb-slip-'+b.slate,[]);
  const d=new Date(b.slate+'T12:00'),up=new Date(b.built),N=[],last=Math.max(...b.games.map(g=>+new Date(g.tip)));
  $('slate').innerHTML=`${d.toLocaleDateString([],{weekday:'short',month:'short',day:'numeric'})}, ${b.games.length} game${b.games.length==1?'':'s'}<br>Updated ${up.toLocaleString([],{weekday:'short',hour:'numeric',minute:'2-digit'})}`;
  if(Date.now()>last+36e5*3)N.push('This slate is over. The next one loads after the morning update.');
  if(b.lines.length&&b.odds.games.length<b.games.length)N.push(`Real lines cover ${b.odds.games.length} of ${b.games.length} games. For the others, find the player and type in the line.`);
  if(!b.injuries)N.push('The injury report didn\'t load, so check who is playing.');
  $('notice').innerHTML=N.map(n=>`<p class="notice">${esc(n)}</p>`).join('');
  $('boardgrid').hidden=false;holo=Scene($('holo'));radar=Radar($('rad'),c=>{$('radpick').innerHTML=row(c,'',pct(c.pr)+'%',both(c)+'<br>Tap to open')});
  bind();chips();call();players();const t=best(1)[0]||calc(b.players[0],'pts');sel={p:t.p,s:t.s,side:t.side};if(innerWidth>=900)$('why').open=true;entry();show(true);route();
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>{if(view=='board')holo.run(true)});
  return extras.then(record)}).catch(e=>{console.error(e);if(B)return;$('slate').textContent='No board yet';$('notice').innerHTML='<p class="notice">Tonight\'s board didn\'t load. Check your connection and refresh. If it keeps happening, the daily update may have failed.</p>'});
}
