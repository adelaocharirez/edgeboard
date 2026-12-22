// The hologram: a court in perspective, the last 10 games as columns, the line as a gold ring.
// Plain canvas, no library, so it opens fast on an older phone. It draws only when something moves.
(function () {
  const CY = '99,220,247', GD = '255,192,77', still = matchMedia('(prefers-reduced-motion:reduce)');
  const R = 17, TOP = 25;                                   // ring radius and tallest column, in feet

  // ---------- court lines, in feet from center court ----------
  function arc(cx, cy, r, a, b, n) { const o = []; for (let i = 0; i <= n; i++) { const t = a + (b - a) * i / n; o.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); } return o; }
  const court = [[[-47, -25], [47, -25], [47, 25], [-47, 25], [-47, -25]], [[0, -25], [0, 25]], arc(0, 0, 6, 0, 2 * Math.PI, 36)];
  for (const s of [-1, 1]) {
    court.push([[47 * s, -8], [28 * s, -8], [28 * s, 8], [47 * s, 8]]);
    court.push(arc(28 * s, 0, 6, 0, 2 * Math.PI, 28));
    const a = Math.asin(22 / 23.75), A = arc(41.75 * s, 0, 23.75, s > 0 ? Math.PI - a : -a, s > 0 ? Math.PI + a : a, 30);
    court.push([[47 * s, A[0][1]], ...A, [47 * s, A[A.length - 1][1]]]);
  }

  window.Scene = function (cv) {
    const cx = cv.getContext('2d'); let W = 0, H = 0, f = 1, yaw = -.5, tilt = .5, spin = .0022, drag = null, live = false, raf = 0, last = 0;
    let cols = [], target = [], ring = 0, ringT = 0, boot = still.matches ? 1 : 0, lit = false, labels = [];
    function size() { const r = cv.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); if (!r.width) return; W = r.width; H = r.height; cv.width = W * d; cv.height = H * d; cx.setTransform(d, 0, 0, d, 0, 0); f = Math.min(W * 1.75, H * 2.25); }
    let cy_, sy_, ct_, st_;
    function view() { cy_ = Math.cos(yaw); sy_ = Math.sin(yaw); ct_ = Math.cos(tilt); st_ = Math.sin(tilt); }
    // world (x, y on the floor, z up) to screen; [2] is distance from the eye
    function P(x, y, z) { const X = x * cy_ - y * sy_, Y = x * sy_ + y * cy_, D = 92 + Y * ct_ - (z - 7) * st_, V = (z - 7) * ct_ + Y * st_; return [W / 2 + X * f / D, H * .53 - V * f / D, D]; }
    function path(pts, close) { cx.beginPath(); pts.forEach((p, i) => i ? cx.lineTo(p[0], p[1]) : cx.moveTo(p[0], p[1])); if (close) cx.closePath(); }

    function draw() {
      if (!W) size(); if (!W) return; view(); cx.clearRect(0, 0, W, H); cx.lineJoin = 'round';
      const e = 1 - Math.pow(1 - boot, 3);
      for (const l of court) {                              // the floor draws itself in on load
        const n = Math.max(2, Math.ceil(l.length * e)), q = l.slice(0, n).map(p => P(p[0], p[1], 0));
        path(q); cx.strokeStyle = `rgba(${CY},.10)`; cx.lineWidth = 5; cx.stroke(); path(q); cx.strokeStyle = `rgba(${CY},.38)`; cx.lineWidth = 1; cx.stroke();
      }
      for (const s of [-1, 1]) { path(arc(41.75 * s, 0, 1.3, 0, 2 * Math.PI, 16).map(p => P(p[0], p[1], 10)), true); cx.strokeStyle = `rgba(${GD},${.75 * e})`; cx.lineWidth = 1.5; cx.stroke(); }
      const items = [], N = cols.length || 1; labels = [];
      cols.forEach((c, i) => {
        const a = Math.PI / 2 + (i + .5) / N * 2 * Math.PI, h = Math.max(c.h * e, .25), w = Math.min(3, 26 / N), ca = Math.cos(a), sa = Math.sin(a);
        const k = [[-w, -1.7], [w, -1.7], [w, 1.7], [-w, 1.7]].map(([u, v]) => [(R + v) * ca - u * sa, (R + v) * sa + u * ca]);
        const lo = k.map(p => P(p[0], p[1], 0)), hi = k.map(p => P(p[0], p[1], h)), m = P(R * ca, R * sa, h / 2);
        items.push({ d: m[2], go() {
          const rgb = c.hit ? CY : '74,122,140', on = c.hit ? 1 : .55;
          const sides = [0, 1, 2, 3].map(j => ({ q: [lo[j], lo[(j + 1) % 4], hi[(j + 1) % 4], hi[j]], d: lo[j][2] + lo[(j + 1) % 4][2] })).sort((x, y) => y.d - x.d);
          for (const s of sides) { const g = cx.createLinearGradient(0, s.q[0][1], 0, s.q[3][1]); g.addColorStop(0, `rgba(${rgb},${.10 * on})`); g.addColorStop(1, `rgba(${rgb},${.50 * on})`); path(s.q, true); cx.fillStyle = g; cx.fill(); cx.strokeStyle = `rgba(${rgb},${.6 * on})`; cx.lineWidth = .8; cx.stroke(); }
          path(hi, true); cx.fillStyle = `rgba(${rgb},${.95 * on})`; cx.fill();
          const t = P(R * ca, R * sa, h + 2.2); labels.push([t[0], t[1], c.v, c.hit, m[2]]);
        } });
      });
      const seg = 48, z = ring * e;                         // the ring is sorted with the columns so it passes through them
      if (cols.length) for (let i = 0; i < seg; i++) {
        const a = i / seg * 2 * Math.PI, b = (i + 1) / seg * 2 * Math.PI, p = P(R * Math.cos(a), R * Math.sin(a), z), q = P(R * Math.cos(b), R * Math.sin(b), z);
        items.push({ d: (p[2] + q[2]) / 2 - .4, go() { cx.beginPath(); cx.moveTo(p[0], p[1]); cx.lineTo(q[0], q[1]); cx.strokeStyle = `rgba(${GD},.22)`; cx.lineWidth = 7; cx.stroke(); cx.strokeStyle = `rgba(${GD},1)`; cx.lineWidth = 2; cx.stroke(); } });
      }
      items.sort((a, b) => b.d - a.d).forEach(i => i.go());
      cx.textAlign = 'center'; cx.globalAlpha = Math.max(0, e * 2 - 1);
      for (const [x, y, v, hit] of labels) { cx.font = '600 15px Saira,sans-serif'; cx.lineWidth = 4; cx.strokeStyle = '#04151f'; cx.strokeText(v, x, y); cx.fillStyle = hit ? '#e2f6fc' : '#9dbfcc'; cx.fillText(v, x, y); }
      cx.globalAlpha = 1;
    }
    function tick(t) {
      raf = 0; if (!live) return; const dt = Math.min(t - last, 60); if (dt < 24) { raf = requestAnimationFrame(tick); return; } last = t; let busy = false;
      if (boot < 1) { boot = Math.min(1, boot + dt / 1300); busy = true; }
      cols.forEach((c, i) => { const g = target[i] - c.h; if (Math.abs(g) > .03) { c.h += g * Math.min(1, dt / 110); busy = true; } else c.h = target[i]; });
      const g = ringT - ring; if (Math.abs(g) > .02) { ring += g * Math.min(1, dt / 80); busy = true; } else ring = ringT;
      if (!drag && !still.matches) { yaw += spin * dt / 16; busy = true; }
      draw(); if (busy || drag) raf = requestAnimationFrame(tick);
    }
    const wake = () => { if (live && !raf) { last = performance.now() - 30; raf = requestAnimationFrame(tick); } };
    cv.addEventListener('pointerdown', e => { drag = [e.clientX, yaw]; try { cv.setPointerCapture(e.pointerId); } catch (_) {} wake(); });
    cv.addEventListener('pointermove', e => { if (drag) yaw = drag[1] + (e.clientX - drag[0]) * .009; });
    for (const k of ['pointerup', 'pointercancel']) cv.addEventListener(k, () => { drag = null; wake(); });
    let ro = 0; addEventListener('resize', () => { clearTimeout(ro); ro = setTimeout(() => { size(); draw(); }, 80); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else wake(); });
    return {
      set(vals, line, side, fresh) {
        const hi = Math.max(line * 1.7, ...vals, 1), sc = TOP / hi; target = vals.map(v => v * sc); ringT = line * sc;
        cols = vals.map((v, i) => ({ v, hit: side === 'over' ? v > line : v < line, h: fresh || !cols[i] ? 0 : cols[i].h }));
        if (still.matches) { cols.forEach((c, i) => c.h = target[i]); ring = ringT; } if (live) { wake(); if (still.matches) draw(); }
      },
      run(on) { live = on; if (on) { size(); draw(); wake(); } else { cancelAnimationFrame(raf); raf = 0; } }
    };
  };

  // ---------- radar: direction is the game, distance is the chance ----------
  window.Radar = function (cv, onpick) {
    const cx = cv.getContext('2d'); let W = 0, blips = [], games = [], a = 0, live = false, raf = 0, last = 0, sel = null;
    const LO = .5, HI = .66, rad = p => (1 - Math.min(Math.max((p - LO) / (HI - LO), 0), 1)) * .84 + .07;
    function size() { const r = cv.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); if (!r.width) return; W = r.width; cv.width = cv.height = W * d; cx.setTransform(d, 0, 0, d, 0, 0); }
    function draw() {
      if (!W) size(); if (!W) return; const c = W / 2, M = c - 38; cx.clearRect(0, 0, W, W); cx.font = '500 13px Saira,sans-serif'; cx.textAlign = 'center';
      for (const [p, t] of [[.5, ''], [.55, '55%'], [.577, '58%'], [.62, '62%']]) { const r = rad(p) * M, k = p === .577; cx.beginPath(); cx.arc(c, c, r, 0, 7); if (k) { cx.fillStyle = `rgba(${GD},.05)`; cx.fill(); } cx.strokeStyle = k ? `rgba(${GD},.9)` : `rgba(${CY},.28)`; cx.lineWidth = k ? 1.6 : 1; cx.stroke(); }
      const n = games.length || 1;
      games.forEach((g, i) => { const t = -Math.PI / 2 + i / n * 2 * Math.PI, m = t + Math.PI / n; if (n > 1) { cx.beginPath(); cx.moveTo(c + .07 * M * Math.cos(t), c + .07 * M * Math.sin(t)); cx.lineTo(c + .91 * M * Math.cos(t), c + .91 * M * Math.sin(t)); cx.strokeStyle = `rgba(${CY},.16)`; cx.lineWidth = 1; cx.stroke(); } cx.fillStyle = '#8bb0bf'; const x = c + (M + 8) * Math.cos(m), y = c + (M + 8) * Math.sin(m) + 4; cx.fillText(g, Math.min(Math.max(x, 34), W - 34), Math.min(Math.max(y, 12), W - 4)); });
      if (!still.matches) for (let i = 0; i < 22; i++) { cx.beginPath(); cx.moveTo(c, c); cx.arc(c, c, .91 * M, a - (i + 1) * .035, a - i * .035); cx.closePath(); cx.fillStyle = `rgba(${CY},${.15 * (1 - i / 22)})`; cx.fill(); }
      for (const b of blips) {
        const r = rad(b.p) * M; b.x = c + r * Math.cos(b.a); b.y = c + r * Math.sin(b.a); let d = ((a - b.a) % 6.2832 + 6.2832) % 6.2832; const hot = still.matches ? .35 : Math.max(0, 1 - d / 2.4), z = b.p >= .577 ? 5 : 3.4, col = b.agree ? CY : GD;
        if (hot > .05) { cx.beginPath(); cx.arc(b.x, b.y, z + 7 * hot, 0, 7); cx.fillStyle = `rgba(${col},${.22 * hot})`; cx.fill(); }
        cx.beginPath(); cx.arc(b.x, b.y, z, 0, 7); if (b.agree) { cx.fillStyle = `rgba(${col},${.6 + .4 * hot})`; cx.fill(); } else { cx.strokeStyle = `rgba(${col},${.65 + .35 * hot})`; cx.lineWidth = 1.5; cx.stroke(); }
        if (b === sel) { cx.beginPath(); cx.arc(b.x, b.y, z + 6, 0, 7); cx.strokeStyle = '#e2f6fc'; cx.lineWidth = 1.5; cx.stroke(); }
      }
      cx.fillStyle = `rgba(${GD},1)`; cx.fillText('58%', c, c - rad(.577) * M - 5); cx.fillStyle = '#8bb0bf'; cx.fillText('55%', c, c - rad(.55) * M - 5);
    }
    function tick(t) { raf = 0; if (!live) return; if (t - last > 30) { a += Math.min(t - last, 60) * .0011; last = t; draw(); } if (!still.matches) raf = requestAnimationFrame(tick); }
    cv.addEventListener('click', e => { const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; let best = null, d = 30; for (const b of blips) { const q = Math.hypot(b.x - x, b.y - y); if (q < d) { d = q; best = b; } } if (best) { sel = best; draw(); onpick(best.c); } });
    addEventListener('resize', () => { if (live) { size(); draw(); } });
    return {
      set(list, gs) { games = gs.map(g => g.name); const by = {}; sel = null; blips = list.map(c => { const i = gs.findIndex(g => g.id === c.p.g), k = by[c.p.g] = (by[c.p.g] || 0) + 1, u = (k * .618034) % 1; return { c, p: c.pr, agree: c.agree, a: -Math.PI / 2 + (i + .06 + .88 * u) / gs.length * 2 * Math.PI }; }); if (live) draw(); },
      run(on) { live = on; if (on) { size(); last = performance.now(); draw(); if (!raf && !still.matches) raf = requestAnimationFrame(tick); } else { cancelAnimationFrame(raf); raf = 0; } }
    };
  };
})();
