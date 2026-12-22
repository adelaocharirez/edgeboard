// Co-op. The host runs the shop. Friends send what they did and get the shop's state back.
// No database: browsers talk directly, and the save stays with the host.
(function (root) {
  const MAX_FRIENDS = 3, RATE = 100;                       // 4 people total, 10 updates a second
  const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  // Everything a friend may do, and what each input must look like: b box, s slot, m model, c customer, n number, y yes/no, u upgrade
  const ALLOWED = { take: 'b', put: 'nn', reveal: '', place: 's', pull: 's', setPrice: 'md', order: 'm', buyDrop: '', buyMystery: '', upgrade: 'u', open: '', next: '', scan: 'c', agree: 'cy', finish: 'cn', trade: 'cy', stop: 'c' };
  const NEEDS = { open: 'prep', next: 'done' };
  const clean = s => String(s || '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 12) || 'Friend';
  const num = v => typeof v == 'number' && isFinite(v);

  function options() {
    const port = new URLSearchParams(location.search).get('ph');
    return location.hostname == 'localhost' && port ? { host: 'localhost', port: +port, path: '/' } : {};
  }
  function library() {
    if (root.Peer) return Promise.resolve();
    return new Promise((ok, no) => {
      const el = document.createElement('script');
      el.src = 'peerjs.min.js?v=1'; el.onload = ok; el.onerror = no;
      document.head.appendChild(el);
    });
  }

  // hooks: me() -> {x,z,yaw,name}, changed(), status(text), lost(text)
  function Net(g, hooks) {
    const S = g.S, net = { role: '', code: '', people: new Map(), friends: [] };
    const carryKey = c => c ? (c.myst ? '?' : c.m) : '';
    g.held = () => net.friends.some(f => f.carry);

    function readArgs(shape, args) {
      if (!Array.isArray(args) || args.length < shape.length) return null;
      const out = [];
      for (let i = 0; i < shape.length; i++) {
        const v = args[i];
        let ok = false, value = v;
        if (shape[i] == 'b' || shape[i] == 'n') ok = num(v);
        if (shape[i] == 's') ok = Number.isInteger(v) && v >= 0 && v < S.slots.length;
        if (shape[i] == 'm') ok = g.MODELS.some(m => m.id === v);
        if (shape[i] == 'd') ok = v === 5 || v === -5;
        if (shape[i] == 'u') ok = g.UPS.some(u => u.id === v);
        if (shape[i] == 'y') ok = typeof v == 'boolean';
        if (shape[i] == 'c') { value = g.cust.find(c => c.id === v); ok = !!value; }
        if (!ok) return null;
        out.push(value);
      }
      return out;
    }

    // Each person has their own hands, so swap theirs in while their action runs.
    function runFor(friend, name, rawArgs) {
      if (!Object.prototype.hasOwnProperty.call(ALLOWED, name)) return;
      if (NEEDS[name] && S.phase != NEEDS[name]) return;
      const args = readArgs(ALLOWED[name], rawArgs);
      if (!args) return;
      const mine = S.carry;
      S.carry = friend.carry;
      try { g[name](...args); } finally { friend.carry = S.carry; S.carry = mine; }
      hooks.changed();
    }

    function dropCarried(friend) {
      const b = friend.carry;
      if (!b) return;
      const mine = S.carry;
      S.carry = b; g.put(0, 2.4); S.carry = mine; friend.carry = null;
    }

    function broadcast() {
      const here = hooks.me();
      const people = [{ id: 'host', name: clean(here.name), x: here.x, z: here.z, yaw: here.yaw, c: carryKey(S.carry) }];
      for (const f of net.friends) people.push({ id: f.id, name: f.name, x: f.x, z: f.z, yaw: f.yaw, c: carryKey(f.carry) });
      net.people = new Map(people.filter(p => p.id != 'host').map(p => [p.id, p]));
      const cust = g.cust.map(c => Object.assign({}, c, { path: undefined }));
      const live = JSON.stringify({ k: 'live', t: S.t, cust, people });
      for (const f of net.friends) {
        const state = JSON.stringify(Object.assign({}, S, { carry: f.carry, t: 0 }));
        if (state != f.sent) { f.sent = state; f.conn.send('{"k":"state","s":' + state + '}'); }
        f.conn.send(live);
      }
    }
    net.events = list => {
      if (net.role != 'host' || !net.friends.length || !list.length) return;
      broadcast();                                          // the state goes first so a day report has its numbers
      const ev = list.map(e => ({ k: e.k, n: e.n }));
      for (const f of net.friends) f.conn.send(JSON.stringify({ k: 'ev', ev }));
    };

    net.host = async () => {
      if (net.role) return;
      net.role = 'host';
      try { await library(); } catch { net.role = ''; hooks.status('Could not load. Check your internet.'); return; }
      let code = '';
      try { code = localStorage.getItem('deadstock-room') || ''; } catch {}
      const fresh = () => Array.from({ length: 5 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
      let tries = 0;
      const start = () => {
        code = code || fresh();
        const peer = new root.Peer('deadstock-' + code, options());
        peer.on('open', () => { net.code = code; try { localStorage.setItem('deadstock-room', code); } catch {} hooks.status(''); });
        peer.on('disconnected', () => { if (!peer.destroyed) setTimeout(() => { if (!peer.destroyed && peer.disconnected) peer.reconnect(); }, 1500); });
        peer.on('error', e => {
          if (e.type == 'unavailable-id' && tries++ < 5) { peer.destroy(); code = ''; start(); }
          else if (!net.code) { peer.destroy(); net.role = ''; hooks.status('Could not make a link. Try again.'); }
        });
        peer.on('connection', conn => conn.on('open', () => {
          if (net.friends.length >= MAX_FRIENDS) { conn.send('{"k":"full"}'); setTimeout(() => conn.close(), 500); return; }
          const f = { id: 'f' + Math.random().toString(36).slice(2, 9), conn, name: clean(conn.metadata && conn.metadata.name), x: -1.9, z: 6.5, yaw: 0, carry: null, sent: '', seen: Date.now() };
          net.friends.push(f); g.players = net.friends.length + 1;
          conn.send(JSON.stringify({ k: 'hi', id: f.id }));
          const gone = () => {
            const i = net.friends.indexOf(f);
            if (i < 0) return;
            net.friends.splice(i, 1); net.people.delete(f.id); g.players = net.friends.length + 1;
            dropCarried(f); hooks.changed();
          };
          f.gone = () => { conn.close(); gone(); };
          conn.on('close', gone); conn.on('error', gone);
          conn.on('data', raw => {
            let m; try { m = JSON.parse(raw); } catch { return; }
            f.seen = Date.now();
            if (m.k == 'me' && num(m.x) && num(m.z) && num(m.yaw)) { f.x = m.x; f.z = m.z; f.yaw = m.yaw; }
            if (m.k == 'do') runFor(f, m.f, m.a);
          });
          hooks.changed();
        }));
      };
      start();
      if (!net.timer) net.timer = setInterval(() => {
        for (const f of net.friends.slice()) if (Date.now() - f.seen > 12000) f.gone();
        if (net.friends.length) broadcast();
      }, RATE);
    };

    net.join = async (code, name) => {
      net.role = 'guest'; net.code = code;
      let ready = false, ended = false, last = Date.now();
      const end = text => { if (ended) return; ended = true; hooks.lost(text); };
      try { await library(); } catch { return end('Could not load. Check your internet.'); }
      const peer = new root.Peer(options());
      setTimeout(() => { if (!ready) end("Couldn't reach the shop. Ask your friend to keep their game open."); }, 15000);
      peer.on('error', e => { if (!ready) end(e.type == 'peer-unavailable' ? "That shop isn't open. Your friend has to have the game open." : "Couldn't connect. Try again."); });
      peer.on('open', () => {
        const conn = peer.connect('deadstock-' + code, { reliable: true, metadata: { name: clean(name) } });
        const send = o => { if (conn.open) conn.send(JSON.stringify(o)); };
        for (const key of Object.keys(ALLOWED)) {
          const shape = ALLOWED[key];
          g[key] = (...a) => {
            const pair = S.carry;
            send({ k: 'do', f: key, a: a.slice(0, shape.length).map((v, i) => shape[i] == 'c' ? v.id : shape[i] == 'y' ? !!v : v) });
            if (key == 'stop') a[0].thief = false;
            if (key == 'reveal') return pair ? { m: pair.m, first: !S.found[pair.m] } : null;
            return true;
          };
        }
        // between updates, just glide people toward where the host says they are
        g.step = dt => {
          const k = Math.min(1, dt * 9);
          for (const c of g.cust) { c.x += (c.tx - c.x) * k; c.z += (c.tz - c.z) * k; c.t += dt; if (c.sayT > 0) c.sayT -= dt; }
        };
        conn.on('close', () => end('Your friend closed the shop.'));
        conn.on('data', raw => {
          let m; try { m = JSON.parse(raw); } catch { return; }
          last = Date.now();
          if (m.k == 'full') end('That shop is full. It holds 4 people.');
          if (m.k == 'hi') net.id = m.id;
          if (m.k == 'state') { const t = S.t; Object.assign(S, m.s); S.t = t; if (!ready) { ready = true; hooks.ready(); } hooks.changed(); }
          if (m.k == 'ev') g.ev.push(...m.ev);
          if (m.k == 'live') {
            S.t = m.t;
            const old = new Map(g.cust.map(c => [c.id, c]));
            g.cust = m.cust.map(c => {
              const o = old.get(c.id) || { x: c.x, z: c.z }, x = o.x, z = o.z;
              Object.assign(o, c); o.tx = c.x; o.tz = c.z; o.x = x; o.z = z;
              return o;
            });
            net.people = new Map(m.people.filter(p => p.id != net.id).map(p => [p.id, p]));
          }
        });
        setInterval(() => {
          if (ended) return;
          const p = hooks.me(); send({ k: 'me', x: p.x, z: p.z, yaw: p.yaw });
          if (ready && Date.now() - last > 12000) end('Lost the connection.');
        }, RATE);
      });
    };
    return net;
  }
  root.DeadstockNet = { Net, clean };
})(window);
