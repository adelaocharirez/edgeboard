// The hologram: a court in perspective, the last 10 games as columns, the line as a gold ring.
// Plain canvas, no library, so it opens fast on an older phone. It draws only when something moves.
(function () {
  const CY = '99,220,247', GD = '255,192,77', still = matchMedia('(prefers-reduced-motion:reduce)');
  const R = 17, TOP = 17;                                   // ring radius and tallest column, in feet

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
    let cols = [], target = [], ring = 0, ringT = 0, boot = still.matches ? 1 : 0, t0 = 0, scan = 0, labels = [];
    const dust = Array.from({ length: 30 }, (_, i) => [((i * 7.3) % 1.7 + .25) * 13, i * 2.4, (i * .618) % 1, .5 + (i * .37) % .7]);
    function size() { const r = cv.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); if (!r.width) return; W = r.width; H = r.height; cv.width = W * d; cv.height = H * d; cx.setTransform(d, 0, 0, d, 0, 0); f = Math.min(W * 1.62, H * 1.75); }
    let cy_, sy_, ct_, st_;
    function view() { cy_ = Math.cos(yaw); sy_ = Math.sin(yaw); ct_ = Math.cos(tilt); st_ = Math.sin(tilt); }
    // world (x, y on the floor, z up) to screen; [2] is distance from the eye
    function P(x, y, z) { const X = x * cy_ - y * sy_, Y = x * sy_ + y * cy_, D = 92 + Y * ct_ - (z - 7) * st_, V = (z - 7) * ct_ + Y * st_; return [W / 2 + X * f / D, H * .66 - V * f / D, D]; }
    function path(pts, close) { cx.beginPath(); pts.forEach((p, i) => i ? cx.lineTo(p[0], p[1]) : cx.moveTo(p[0], p[1])); if (close) cx.closePath(); }

    function draw() {
      if (!W) size(); if (!W) return; view(); cx.clearRect(0, 0, W, H); cx.lineJoin = 'round';
      const e = 1 - Math.pow(1 - boot, 3);
      for (const l of court) {                              // the floor draws itself in on load
        const n = Math.max(2, Math.ceil(l.length * e)), q = l.slice(0, n).map(p => P(p[0], p[1], 0));
        path(q); cx.strokeStyle = `rgba(${CY},.10)`; cx.lineWidth = 5; cx.stroke(); path(q); cx.strokeStyle = `rgba(${CY},.38)`; cx.lineWidth = 1; cx.stroke();
      }
      for (const s of [-1, 1]) { path(arc(41.75 * s, 0, 1.3, 0, 2 * Math.PI, 16).map(p => P(p[0], p[1], 10)), true); cx.strokeStyle = `rgba(${GD},${.75 * e})`; cx.lineWidth = 1.5; cx.stroke(); }
      // projector rings on the floor, turning against each other
      const flat = (rad, a, b, w, al, c) => { path(arc(0, 0, rad, a, b, Math.max(3, Math.ceil((b - a) * 9))).map(p => P(p[0], p[1], 0))); cx.strokeStyle = `rgba(${c || CY},${al * e})`; cx.lineWidth = w; cx.stroke(); };
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + t0 * .16; flat(23.5, a, a + .86, 6, .16); flat(23.5, a, a + .86, 2, .85); }
      for (let i = 0; i < 3; i++) { const a = i * 2.0944 - t0 * .26; flat(27, a, a + 1.25, 1.2, .6); flat(27, a + 1.4, a + 1.5, 4, .7, GD); }
      for (let i = 0; i < 72; i++) { const a = i * Math.PI / 36 - t0 * .05, p = P(29.5 * Math.cos(a), 29.5 * Math.sin(a), 0), q = P((i % 6 ? 30.4 : 32) * Math.cos(a), (i % 6 ? 30.4 : 32) * Math.sin(a), 0); cx.beginPath(); cx.moveTo(p[0], p[1]); cx.lineTo(q[0], q[1]); cx.strokeStyle = `rgba(${CY},${.5 * e})`; cx.lineWidth = 1; cx.stroke(); }
      // the core and its beam
      const o = P(0, 0, 0), u = P(0, 0, 27), bg = cx.createLinearGradient(0, o[1], 0, u[1]), rw = f * 5 / o[2];
      bg.addColorStop(0, `rgba(${CY},${.34 * e})`); bg.addColorStop(1, `rgba(${CY},0)`); cx.beginPath(); cx.moveTo(o[0] - rw * .55, o[1]); cx.lineTo(u[0] - rw * 1.9, u[1]); cx.lineTo(u[0] + rw * 1.9, u[1]); cx.lineTo(o[0] + rw * .55, o[1]); cx.fillStyle = bg; cx.fill();
      const gl = cx.createRadialGradient(o[0], o[1], 0, o[0], o[1], rw * 1.9); gl.addColorStop(0, `rgba(232,251,255,${.95 * e})`); gl.addColorStop(.28, `rgba(${CY},${.55 * e})`); gl.addColorStop(1, `rgba(${CY},0)`); cx.save(); cx.translate(0, o[1] * (1 - .55)); cx.scale(1, .55); cx.fillStyle = gl; cx.beginPath(); cx.arc(o[0], o[1], rw * 1.9, 0, 7); cx.fill(); cx.restore();
      if (!still.matches) for (const d of dust) { const h = (d[2] + t0 * .05 * d[3]) % 1, p = P(d[0] * Math.cos(d[1] + t0 * .08), d[0] * Math.sin(d[1] + t0 * .08), h * 26); cx.fillStyle = `rgba(${CY},${.7 * Math.sin(h * Math.PI) * e})`; cx.fillRect(p[0], p[1], 1.8, 1.8); }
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
      if (scan > 0) { const h = TOP * 1.1 * (1 - scan), pts = arc(0, 0, R + 3, 0, 2 * Math.PI, 48).map(p => P(p[0], p[1], h)); items.push({ d: -1, go() { path(pts, true); cx.fillStyle = `rgba(${CY},${.16 * scan})`; cx.fill(); cx.strokeStyle = `rgba(232,251,255,${scan})`; cx.lineWidth = 1.5; cx.stroke(); } }); }
      items.sort((a, b) => b.d - a.d).forEach(i => i.go());
      cx.textAlign = 'center'; cx.globalAlpha = Math.max(0, e * 2 - 1);
      for (const [x, y, v, hit] of labels) { cx.font = '600 15px Saira,sans-serif'; cx.lineWidth = 4; cx.strokeStyle = '#04151f'; cx.strokeText(v, x, y); cx.fillStyle = hit ? '#e2f6fc' : '#9dbfcc'; cx.fillText(v, x, y); }
      cx.globalAlpha = 1;
    }
    function tick(t) {
      raf = 0; if (!live) return; const dt = Math.min(t - last, 60); if (dt < 24) { raf = requestAnimationFrame(tick); return; } last = t; let busy = false; t0 += dt / 1000; if (scan > 0) { scan = Math.max(0, scan - dt / 900); busy = true; }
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
        if (fresh && !still.matches) scan = 1;
        if (still.matches) { cols.forEach((c, i) => c.h = target[i]); ring = ringT; } if (live) { wake(); if (still.matches) draw(); }
      },
      run(on) { live = on; if (on) { size(); draw(); wake(); } else { cancelAnimationFrame(raf); raf = 0; } }
    };
  };
})();
