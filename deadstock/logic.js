// Deadstock: all the rules, no graphics, so a test bot can play it in Node.
(function (root) {
  const MODELS = [
    { id: 'fog', brand: 'Kumo', name: 'Runner Fog', sku: 'KU-104-FOG', base: 90, cost: 54, rep: 0, up: '#c9d2da', ac: '#5d7f9e', so: '#ffffff', hi: 0 },
    { id: 'bone', brand: 'Volt', name: 'Court Bone', sku: 'VO-212-BON', base: 115, cost: 70, rep: 0, up: '#efe6d3', ac: '#c4472f', so: '#f7f1e4', hi: 0 },
    { id: 'moss', brand: 'Ridge', name: 'Trail Moss', sku: 'RI-377-MOS', base: 140, cost: 86, rep: 18, up: '#5f7048', ac: '#e2b04a', so: '#2d2f2a', hi: 0 },
    { id: 'citrus', brand: 'Kumo', name: 'Glide Citrus', sku: 'KU-160-CIT', base: 165, cost: 102, rep: 32, up: '#ff8a2b', ac: '#fff3df', so: '#ffd24a', hi: 0 },
    { id: 'royal', brand: 'Volt', name: 'Court Hi Royal', sku: 'VO-230-ROY', base: 240, lim: 1, up: '#1f47c8', ac: '#ffffff', so: '#ffffff', hi: 1 },
    { id: 'ember', brand: 'Halo', name: 'One Ember', sku: 'HA-001-EMB', base: 340, lim: 1, up: '#b3202a', ac: '#141414', so: '#f4f4f4', hi: 1 },
    { id: 'clay', brand: 'Ridge', name: 'Mori Clay', sku: 'RI-808-CLY', base: 480, lim: 1, up: '#b9795a', ac: '#f1e2cf', so: '#6b4a3a', hi: 0 },
    { id: 'eclipse', brand: 'Halo', name: 'One Eclipse', sku: 'HA-009-ECL', base: 850, lim: 1, up: '#191922', ac: '#f0c54a', so: '#191922', hi: 1 }];
  const M = Object.fromEntries(MODELS.map(m => [m.id, m]));
  const UPS = [
    { id: 'shelf', name: 'Another shelf row', what: '4 more spots on the back wall', cost: [220, 600], max: 2 },
    { id: 'sign', name: 'Neon sign', what: 'More people walk in', cost: [260], max: 1 },
    { id: 'music', name: 'Sound system', what: 'People wait longer in line', cost: [220], max: 1 },
    { id: 'lamp', name: 'Legit-check lamp', what: 'Lights up one thing wrong with a fake', cost: [400], max: 1 },
    { id: 'clerk', name: 'Hire a cashier', what: 'Works the register for you. $70 a day', cost: [600], max: 1 },
    { id: 'gate', name: 'Security gate', what: 'Far fewer people steal', cost: [350], max: 1 }];
  const DAY = 120, GOAL = 5000, CAP = 4, DOOR = [-1.9, 3.7], OUT = [-1.9, 9], SLOTX = [-2.3, -.77, .77, 2.3], PAD = [[1.2, 5.2], [2.2, 5.2], [3.2, 5.2], [1.2, 6.1], [2.2, 6.1], [3.2, 6.1]];
  const FLAWS = ['logo', 'stitch', 'label', 'sole'], MYST = 170;
  function Game(rnd) {
    rnd = rnd || Math.random;
    const pick = a => a[Math.floor(rnd() * a.length)], nrm = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.73, r5 = v => Math.max(5, Math.round(v / 5) * 5);
    const S = { v: 2, day: 1, phase: 'prep', t: 0, cash: 320, rep: 12, won: false, up: {}, slots: [null, null, null, null], price: {}, boxes: [], carry: null, mkt: {}, news: 'Your first delivery is outside. Carry it in and fill the shelf.', drop: null, st: null, st0: { ship: 0 }, shipped: 0, debt: 0, loaned: false, bid: 1, found: {} };
    MODELS.forEach(m => { S.mkt[m.id] = m.base; S.price[m.id] = m.base; });
    const SHIP = 20, CARD = .03, SWIPE = .3, SMOOTH = .15;   // delivery fee, card fees, how fast your name changes
    // How shoppers react to price. 'want' sets how many buy at the going rate, 'touchy' how fast that drops as you go over.
    const REACT = { regular: { want: 2.2, touchy: 18 }, limited: { want: 2.2, touchy: 13 } };
    const staleness = lot => Math.min(.3, Math.max(0, S.day - lot[1] - 3) * .04);
    // The most this shopper would pay. Across many shoppers this is a smooth S curve.
    function limitFor(slot) {
      const k = M[slot.m].lim ? REACT.limited : REACT.regular, u = Math.min(.999, Math.max(.001, rnd()));
      return S.mkt[slot.m] * (1 - staleness(slot.q[0]) + (S.rep - 30) * .001 + (k.want + Math.log(u / (1 - u))) / k.touchy);
    }
    const g = { S, SHIP, cust: [], ev: [], M, MODELS, UPS, DAY, GOAL, CAP, MYST, spawn: 0, sellers: [], uid: 1 };
    const emit = (k, d) => g.ev.push(Object.assign({ k }, d)), rep = d => { S.rep = Math.max(0, Math.min(100, S.rep + d)); };
    const say = (c, s) => { c.say = s; c.sayT = 2.8; };
    const deliver = (m, n, o, cost) => { const u = PAD.find(p => !S.boxes.some(b => Math.hypot(b.x - p[0], b.z - p[1]) < .5)), k = S.boxes.length, p = u || PAD[k % 6]; S.boxes.push(Object.assign({ id: S.bid++, m, n, bad: 0, q: Array.from({ length: n }, () => [cost == null ? M[m].cost || 0 : cost, S.day]), x: p[0], z: p[1], y: u ? 0 : Math.floor(k / 6) * .42 }, o)); };
    g.stars = () => Math.max(.5, Math.round(S.rep / 10) / 2);
    g.unlocked = m => !m.lim && S.rep >= m.rep;
    g.boxCost = id => M[id].cost * CAP + (S.shipped == S.day ? 0 : SHIP);
    g.info = m => { const q = S.slots.filter(s => s && s.m == m).flatMap(s => s.q); return { paid: q.length ? q.reduce((a, l) => a + l[0], 0) / q.length : M[m].cost || M[m].base * .6, off: q.length ? staleness(q[0]) : 0 }; };
    g.order = id => { const c = g.boxCost(id); if (c > S.cash || !g.unlocked(M[id])) return false; S.cash -= c; S.st0.ship += c - M[id].cost * CAP; S.shipped = S.day; deliver(id, CAP); return true; };
    g.buyDrop = () => { const d = S.drop; if (!d || !d.left || d.cost > S.cash) return false; S.cash -= d.cost; d.left--; deliver(d.m, 1, {}, d.cost); return true; };
    g.buyMystery = () => { if (S.cash < MYST) return false; S.cash -= MYST; const r = rnd(), c = MODELS.filter(m => !m.lim); deliver(r < .007 ? 'eclipse' : r < .025 ? 'clay' : r < .07 ? 'ember' : r < .2 ? 'royal' : pick(c).id, 1, { myst: 1 }, MYST); return true; };
    g.take = id => { if (S.carry) return false; const i = S.boxes.findIndex(b => b.id == id); if (i < 0) return false; S.carry = S.boxes.splice(i, 1)[0]; return true; };
    g.put = (x, z) => { if (!S.carry) return; const b = S.carry; b.x = x; b.z = z; b.y = S.boxes.filter(o => Math.hypot(o.x - x, o.z - z) < .4).length * .42; S.boxes.push(b); S.carry = null; };
    g.reveal = () => { const b = S.carry; if (!b || !b.myst) return null; b.myst = 0; const first = !S.found[b.m]; S.found[b.m] = 1; emit('reveal'); return { m: b.m, first }; };
    g.canPlace = i => { const b = S.carry, s = S.slots[i]; return !!b && !b.myst && (!s || !s.n || (s.m == b.m && s.n < CAP)); };
    g.place = i => { if (!g.canPlace(i)) return false; const b = S.carry; let s = S.slots[i]; if (!s || !s.n) s = S.slots[i] = { m: b.m, n: 0, bad: 0, q: [] }; s.n++; s.q.push(b.q.shift()); if (b.bad > 0 && rnd() < b.bad / b.n) { b.bad--; s.bad++; } b.n--; if (!b.n) S.carry = null; emit('place'); return true; };
    g.pull = i => { const s = S.slots[i], b = S.carry; if (!s || !s.n || (b && (b.m != s.m || b.n >= CAP || b.myst))) return false; const bad = rnd() < s.bad / s.n; if (bad) s.bad--; s.n--; const lot = s.q.pop(); if (b) { b.n++; b.bad += bad; b.q.push(lot); } else S.carry = { id: S.bid++, m: s.m, n: 1, bad: +bad, q: [lot] }; return true; };
    g.setPrice = (m, d) => { S.price[m] = Math.max(5, S.price[m] + d); };
    g.upCost = u => (S.up[u.id] || 0) >= u.max ? null : u.cost[S.up[u.id] || 0];
    g.upgrade = id => { const u = UPS.find(x => x.id == id), c = g.upCost(u); if (c == null || c > S.cash) return false; S.cash -= c; S.up[id] = (S.up[id] || 0) + 1; if (id == 'shelf') S.slots.push(null, null, null, null); return true; };
    g.stock = m => S.slots.reduce((a, s) => a + (s && s.m == m ? s.n : 0), 0) + S.boxes.reduce((a, b) => a + (b.m == m && !b.myst ? b.n : 0), 0) + (S.carry && S.carry.m == m && !S.carry.myst ? S.carry.n : 0);
    g.open = () => {
      S.phase = 'open'; S.t = 0; g.spawn = 1.5; g.cust = []; S.st = { sold: 0, rev: 0, bought: 0, lost: 0, empty: 0, pricey: 0, fake: 0, turned: 0, over: 0, cogs: 0, fees: 0, stolen: 0, took: 0 };
      const n = S.day == 1 ? 1 : 1 + (rnd() < .7) + (S.rep > 35 && rnd() < .6); g.sellers = Array.from({ length: n }, (_, i) => (.2 + .55 * (i + rnd() * .8) / n) * DAY); emit('open');
    };
    function deal() {
      const lim = rnd() < (S.day < 3 ? .25 : .62), pool = MODELS.filter(m => lim ? m.lim && m.base < 260 + S.rep * 11 : !m.lim), m = pick(pool), fake = S.day == 1 ? true : rnd() < .42;
      const f = fake ? [...FLAWS].sort(() => rnd() - .5).slice(0, S.day < 4 ? 2 : 1 + (rnd() < .2)) : [];
      return { m: m.id, ask: r5(S.mkt[m.id] * (fake ? .46 + rnd() * .22 : .5 + rnd() * .22)), fake, flaws: f, hint: f[0] };
    }
    function add(kind) {
      const c = { id: g.uid++, kind, x: OUT[0] + (rnd() - .5) * 4, z: OUT[1], path: [[OUT[0], 5.4], DOOR, [DOOR[0], 2.7]], st: 'in', t: 0, look: Math.floor(rnd() * 1e6), pat: 0, tries: 0, rot: Math.PI, step: 0 };
      if (kind == 'sell') { c.deal = deal(); c.next = 'q'; } g.cust.push(c); return c;
    }
    const line = () => g.cust.filter(c => c.st == 'q' || c.st == 'toq'), stocked = () => S.slots.map((s, i) => s && s.n > 0 ? i : -1).filter(i => i >= 0);
    function toSlot(c) { const a = stocked().filter(i => i != c.slot); if (!a.length) { say(c, c.tries ? 'Nah.' : 'Nothing here?'); if (!c.tries) { S.st.empty++; } return leave(c); } let tot = 0; const w = a.map(i => tot += M[S.slots[i].m].lim ? 1.6 : 1), r = rnd() * tot, i = a[w.findIndex(v => r <= v)]; c.slot = i; c.tries++; c.st = 'walk'; c.path = [[SLOTX[i % 4] + (rnd() - .5) * .4, -2.1 + rnd() * .35]]; c.next = 'look'; }
    function toQueue(c) { c.st = 'toq'; c.path = []; c.pat = c.max = S.up.music ? 44 : 28; }
    function leave(c) { c.st = 'out'; c.path = [[DOOR[0] + .4, 2.6], [DOOR[0] + .4, 5.2], [DOOR[0] + (rnd() < .5 ? -8 : 10), 6.8]]; }
    function decide(c) {
      const s = S.slots[c.slot]; if (!s || !(s.n > 0)) return toSlot(c); const p = S.price[s.m];
      const steal = S.day == 1 ? 0 : Math.min(.1, .045 + S.day * .004) * (S.up.gate ? .25 : 1);
      if (rnd() < steal) { take(c, s); c.thief = true; emit('theft'); return leave(c); }
      const will = limitFor(s);
      if (p <= will) { grab(c, s, p); say(c, pick(['These are clean.', 'Say less.', 'Finally.', 'Copping these.'])); }
      else if (p <= will * 1.12 && will > S.mkt[s.m] * .65 && rnd() < .55) { grab(c, s, r5(Math.min(will, p - 5))); c.offer = true; say(c, 'Let me talk to someone.'); }
      else { say(c, pick([`$${p}? Nah.`, 'Too much.', 'Cheaper online.'])); S.st.pricey++; c.tries < 2 && rnd() < .35 ? toSlot(c) : leave(c); }
    }
    function take(c, s) { c.m = s.m; c.fake = rnd() < s.bad / s.n; s.n--; c.lot = s.q.shift(); if (c.fake) s.bad--; }
    function grab(c, s, p) { c.list = S.price[s.m]; c.pay = p; take(c, s); c.cash = rnd() < .5; if (c.cash) { const o = [20, 50, 100].map(b => Math.ceil(p / b) * b).filter(v => v > p); c.gave = o.length ? pick(o) : p; } toQueue(c); emit('grab'); }
    const back = c => { if (!c.m) return; const s = S.slots.find(s => s && s.m == c.m && s.n < CAP) || S.slots[c.slot]; if (s && s.m == c.m && s.n < CAP) { s.n++; s.q.unshift(c.lot); if (c.fake) s.bad++; } else S.boxes.push({ id: S.bid++, m: c.m, n: 1, bad: +c.fake, q: [c.lot], x: .2, z: 2.6, y: 0 }); c.m = null; };
    g.stop = c => { if (!c.thief) return; c.thief = false; back(c); say(c, 'My bad, my bad.'); emit('caught'); };
    g.front = () => { const q = line(); return q.length && q[0].st == 'q' && !q[0].done ? q[0] : null; };
    // the register: scan, then take a card or make change
    g.scan = c => { if (c.step == 0 && !c.offer) { c.step = 1; emit('scan'); } };
    g.agree = (c, yes) => { if (c.done || !c.offer) return; if (yes) c.offer = false; else { c.done = true; back(c); say(c, 'Worth a shot.'); leave(c); emit('pass'); } };
    g.finish = (c, change) => {
      if (c.done || c.step != 1) return; const due = c.cash ? c.gave - c.pay : 0; if (c.cash && (change || 0) < due) return false; c.done = true; const got = c.pay - (c.cash ? change - due : 0); if (c.cash && change > due) S.st.over += change - due;
      S.cash += got; S.st.rev += got; S.st.sold++; S.st.cogs += c.lot[0]; if (!c.cash) S.st.fees += c.pay * CARD + SWIPE; c.bag = true; emit('sale', { c, n: got });
      if (c.fake && rnd() < .85) { S.cash -= c.pay; S.st.rev -= c.pay; S.st.fake++; rep(-9); c.bag = false; say(c, 'These are FAKE.'); emit('fake'); } else say(c, pick(['Appreciate it.', "I'm wearing these out.", 'Best shop in the city.'])); leave(c); return true;
    };
    g.trade = (c, yes) => {
      if (c.done) return; c.done = true; const d = c.deal;
      if (yes && S.cash >= d.ask) { S.cash -= d.ask; S.st.bought++; S.found[d.m] = 1; const b = { id: S.bid++, m: d.m, n: 1, bad: +d.fake, q: [[d.ask, S.day]], x: 2.9, z: 1.9, y: 0 }; if (S.carry) { b.y = S.boxes.filter(o => Math.hypot(o.x - b.x, o.z - b.z) < .4).length * .42; S.boxes.push(b); } else S.carry = b; say(c, 'Pleasure.'); emit('buy'); }
      else { if (d.fake) S.st.turned++; say(c, d.fake ? 'Whatever, man.' : 'Your loss.'); emit('pass'); } leave(c);
    };
    g.step = dt => {
      if (S.phase != 'open') return; S.t += dt;
      if (S.t < DAY) { g.spawn -= dt; if (g.spawn <= 0) { add('buy'); const n = (11 + S.rep * .24) * (S.up.sign ? 1.3 : 1) * (S.drop ? 1.2 : 1) * (1 + .3 * ((g.players || 1) - 1)); const hour = S.t / DAY, rush = .7 + .9 * Math.exp(-Math.pow((hour - .3) / .08, 2)) + 1.1 * Math.exp(-Math.pow((hour - .75) / .1, 2)); g.spawn = DAY / n / rush * (.55 + rnd() * .9); } if (g.sellers.length && S.t > g.sellers[0]) { g.sellers.shift(); add('sell'); } }
      const q = line();
      for (const c of g.cust) {
        c.t += dt; if (c.sayT > 0) c.sayT -= dt; if (c.st == 'toq' || c.st == 'q') { const i = q.indexOf(c); c.path = [[.85 - Math.max(0, i - 3) * .8, .3 + Math.min(i, 3) * .85]]; }
        c.moving = false; if (c.path.length) { const [tx, tz] = c.path[0], dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz), v = (c.thief ? 2.7 : 2.1) * dt; if (d <= v) { c.x = tx; c.z = tz; c.path.shift(); } else { c.x += dx / d * v; c.z += dz / d * v; c.rot = Math.atan2(dx, dz); c.moving = true; } }
        if (c.path.length) continue;
        if (c.st == 'in') c.next == 'q' ? toQueue(c) : toSlot(c);
        else if (c.st == 'walk') { c.st = 'look'; c.t = 0; c.rot = Math.PI; } else if (c.st == 'look') { if (c.t > 1.6) decide(c); }
        else if (c.st == 'toq') { c.st = 'q'; c.t = 0; } else if (c.st == 'out') c.gone = true;
        if (c.st == 'q') { c.rot = Math.PI / 2; if (!c.step) c.pat -= dt; if (S.up.clerk && q[0] == c && c.kind == 'buy' && !c.offer && c.t > 2.4) { c.step = 1; g.finish(c, c.cash ? c.gave - c.pay : 0); } else if (c.pat <= 0) { c.done = true; back(c); say(c, 'Forget it.'); S.st.lost++; emit('angry'); leave(c); } }
      }
      for (const c of g.cust) if (c.gone && c.thief) { S.st.stolen += c.lot[0]; S.st.took++; emit('gotaway'); }
      g.cust = g.cust.filter(c => !c.gone); if (S.t >= DAY && !g.cust.length) close();
    };
    function close() {
      const t = S.st;
      // boxes left on the sidewalk overnight can disappear
      S.boxes = S.boxes.filter(b => {
        if (b.z < 3.9 || rnd() > .4) return true;
        t.took += b.n;
        for (const lot of b.q) t.stolen += lot[0];
        return false;
      });
      t.fees = Math.round(t.fees);
      t.ship = S.st0.ship; S.st0.ship = 0;
      t.rent = Math.round(Math.min(260, 50 + S.day * 10) * (1 + .25 * ((g.players || 1) - 1)));
      t.wages = S.up.clerk ? 70 : 0;
      t.loan = Math.min(S.debt, 60); S.debt -= t.loan;
      S.cash -= t.fees + t.rent + t.wages + t.loan;        // shoes, delivery and theft were already paid for
      t.profit = Math.round(t.rev - t.cogs - t.fees - t.ship - t.stolen - t.rent - t.wages);
      // your name moves a little each day toward how today went, and never drops to nothing
      const unhappy = t.lost * 1.5 + t.empty * .8 + t.pricey * 1.2;
      const score = t.sold + unhappy ? 100 * t.sold / (t.sold + unhappy) : 0;
      S.rep = Math.max(5, Math.min(100, S.rep * (1 - SMOOTH) + score * SMOOTH));
      t.day = S.day; S.phase = 'done';
      if (S.cash - S.debt >= GOAL && !S.won) { S.won = true; t.win = true; }
      t.broke = S.cash < 0 || (S.cash < 236 && !MODELS.some(m => g.stock(m.id)) && !S.boxes.length && !S.carry && !(g.held && g.held()));
      t.gameover = t.broke && S.loaned;
      emit('close');
    }
    g.next = () => {
      const broke = S.st && S.st.broke; if (broke) { S.cash = 300; S.loaned = true; S.debt = 360; }
      S.day++; S.phase = 'prep'; S.news = ''; MODELS.forEach(m => { S.mkt[m.id] = Math.round(S.mkt[m.id] * (1 + nrm() * .03) + (m.base - S.mkt[m.id]) * .18); });
      if (broke) S.news = 'Your uncle lent you $300. You pay back $60 a day. Go broke again and you lose the shop.';
      else if (rnd() < .5) { const m = pick(MODELS), up = rnd() < .62, k = up ? 1.18 + rnd() * .2 : .78 + rnd() * .08; S.mkt[m.id] = Math.round(S.mkt[m.id] * k); S.news = up ? pick([`A rapper wore the ${m.name}. Everybody wants them.`, `The ${m.name} sold out online. Prices are up.`]) : pick([`They restocked the ${m.name}. Prices dropped.`, `Nobody's talking about the ${m.name} anymore.`]); }
      S.drop = null; if (S.day % 3 == 0) { const L = MODELS.filter(m => m.lim), m = L[Math.min(L.length - 1, Math.floor(rnd() * (1 + S.rep / 22)))]; S.drop = { m: m.id, cost: r5(m.base * .62), left: 2 + Math.floor(S.rep / 22) }; if (!S.news) S.news = `Drop day. You can get ${S.drop.left} pairs of the ${m.name}.`; }
      if (!S.news) S.news = 'Quiet morning. Restock and check your prices.';
    };
    g.load = o => { Object.assign(S, o); const fix = b => { if (b && !b.q) b.q = Array.from({ length: b.n }, () => [M[b.m].cost || M[b.m].base * .6, S.day]); }; S.slots.forEach(fix); S.boxes.forEach(fix); fix(S.carry); if (S.phase == 'open') S.phase = 'prep'; };
    if (S.day == 1) { deliver('fog', CAP); deliver('bone', CAP); }
    return g;
  }
  const api = { Game, MODELS, SLOTX, FLAWS }; if (typeof module !== 'undefined') module.exports = api; else root.Deadstock = api;
})(this);
