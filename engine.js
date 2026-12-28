// The math behind every percentage. Steps mirror model/market.py: change one, change both.
(function (root) {
  const clamp = p => Math.min(.995, Math.max(.005, p));
  const logit = p => Math.log(clamp(p) / (1 - clamp(p)));
  const expit = x => 1 / (1 + Math.exp(-x));
  function interp(x, X, Y) {
    if (x <= X[0]) return Y[0];
    for (let i = 1; i < X.length; i++) if (x <= X[i]) {
      const w = X[i] - X[i - 1];
      return w ? Y[i - 1] + (Y[i] - Y[i - 1]) * (x - X[i - 1]) / w : Y[i];
    }
    return Y[Y.length - 1];
  }
  // chance of n or fewer, from a negative binomial with mean mu and spread k
  function atMost(n, mu, k) {
    if (n < 0) return 0;
    const p = k / (k + mu); let t = Math.pow(p, k), c = t;
    for (let i = 1; i <= n; i++) { t *= (k + i - 1) / i * (1 - p); c += t; }
    return Math.min(c, 1);
  }
  const mean = mu => Math.max(mu, .05);
  function raw(mu, line, kt) {
    mu = mean(mu); const k = interp(mu, kt.mu, kt.k);
    return { over: 1 - atMost(Math.floor(line), mu, k), under: atMost(Math.ceil(line) - 1, mu, k) };
  }
  function modelProbs(mu, line, kt, iso) {
    const r = raw(mu, line, kt), cal = v => interp(v, iso.x, iso.y);
    return { over: cal(r.over), under: 1 - cal(1 - r.under) };
  }
  const CAP = 1; // the most the model may lean from the market, on the log-odds scale
  const blend = (model, market, w) => expit(logit(market) + w * Math.max(-CAP, Math.min(CAP, logit(model) - logit(market))));

  // one prop, fully priced. mm is what the sportsbooks expect; null when there are no books to check
  function price(mu, mm, line, kt, iso, w) {
    // a push drops the leg instead of losing it, so compare the two sides without it
    const noPush = r => { const t = Math.max(r.over + r.under, 1e-9); return { over: r.over / t, under: r.under / t }; };
    const model = noPush(modelProbs(mu, line, kt, iso));
    if (mm == null) return { over: model.over, under: model.under, model, market: null };
    const market = noPush(raw(mm, line, kt));
    return { over: blend(model.over, market.over, w), under: blend(model.under, market.under, w), model, market };
  }
  // chance of each exact outcome, for the curve
  function curve(mu, mm, kt, w, max) {
    const S = n => { if (n < 0) return 1; const a = raw(mu, n + .5, kt).over; return mm == null ? a : blend(a, raw(mm, n + .5, kt).over, w); };
    const out = []; let prev = 1;
    for (let n = 0; n <= max; n++) { const s = S(n); out.push(Math.max(prev - s, 0)); prev = s; }
    return out;
  }

  // inverse normal (Acklam)
  function qnorm(p) {
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239],
      b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572],
      c = [-.007784894002430293, -.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783],
      d = [.007784695709041462, .3224671290700398, 2.445134137142996, 3.754408661907416];
    if (p < .02425) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    if (p > .97575) return -qnorm(1 - p);
    const q = p - .5, r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  // legs: [{p, side, s, id, t, g}]. Returns the chance of exactly 0..n hits, counting how props in
  // the same game rise and fall together. Seeded, so the same entry always shows the same number.
  function simulate(legs, corr, draws) {
    const n = legs.length, N = draws || 40000, ix = s => corr.stats.indexOf(s);
    const rho = (a, b) => a.g !== b.g ? 0 : (a.id === b.id ? corr.same : a.t === b.t ? corr.mate : corr.opp)[ix(a.s)][ix(b.s)];
    let L = null;
    for (let shrink = 1; !L && shrink > 0; shrink -= .1) {
      const M = legs.map((a, i) => legs.map((b, j) => i === j ? 1 : rho(a, b) * shrink));
      const T = legs.map(() => new Array(n).fill(0)); let ok = true;
      for (let i = 0; i < n && ok; i++) for (let j = 0; j <= i; j++) {
        let s = M[i][j]; for (let k = 0; k < j; k++) s -= T[i][k] * T[j][k];
        if (i === j) { if (s <= 1e-6) { ok = false; break; } T[i][i] = Math.sqrt(s); } else T[i][j] = s / T[j][j];
      }
      if (ok) L = T;
    }
    let seed = 20261221; const rnd = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const q = legs.map(l => qnorm(clamp(l.p))), hits = new Array(n + 1).fill(0), z = new Array(n);
    for (let d = 0; d < N; d += 2) {
      for (let i = 0; i < n; i++) z[i] = Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(6.283185307 * rnd());
      let h1 = 0, h2 = 0;
      for (let i = 0; i < n; i++) {
        let v = 0; for (let k = 0; k <= i; k++) v += L[i][k] * z[k];
        if (legs[i].side === 'under') v = -v;
        if (v > -q[i]) h1++; if (-v > -q[i]) h2++;
      }
      hits[h1]++; hits[h2]++;
    }
    return hits.map(h => h / N);
  }
  const E = { price, curve, simulate, raw, modelProbs, interp, qnorm, blend };
  if (typeof module !== 'undefined') module.exports = E; else root.Engine = E;
})(this);
