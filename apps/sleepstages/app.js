/* Sleep Stages: records the night and scores it, all on the watch.

While recording, each 30 s epoch becomes 14 bytes in REC, stored signal by signal:
  0 movement        25*ln(mg), SD of wrist acceleration over the epoch
  1 fidgeting       25*ln(mg), geometric mean of the SDs of six 5 s pieces
  2 posture change  degrees between this epoch's mean arm angle and the last one's
  3 heart rate      2*(bpm-30)
  4 good beats      count
  5 HR spread       25*ln(0.01 bpm)
  6 RMSSD           25*ln(ms)
  7 pNN50           1 + % of beat to beat changes over 50 ms
  8-11 HR swings    25*ln(0.001 bpm) at 0.008-0.02, 0.02-0.1, 0.04-0.12, 0.12-0.45 Hz
  12 breathing regularity, % of the 0.12-0.45 Hz power within 0.03 Hz of its peak
  13 breathing rate 3*breaths/min
8-13 come from the last 256 s of beats. 0 = couldn't be measured, 255 = no recording. */
const S = require("Storage");
const REC = "sleepstages.rec", RES = "sleepstages.json";
const NSIG = 14, MAXEP = 1920; // 16 h

// ---------------------------------------------------------------- recording
let T0;            // start of the night, s
let nEp;           // epoch being filled
let rows, nRows;   // finished epochs not yet in flash
// 0.65-3.6 Hz linear phase band-pass for 25 Hz, upside down as more blood means less light
const FIR = new Float32Array([85,0,-88,-104,18,257,462,433,127,-192,-66,781,2070,2992,2781,1473,203,573,3359,7451,10023,8102,685,-10076,-19628,-23440,
  -19628,-10076,685,8102,10023,7451,3359,573,203,1473,2781,2992,2070,781,-66,-192,127,433,462,257,18,-104,-88,0,85]);
let ring = new Float32Array(51), rp = 0;
let pend = [], pendT = 0;       // samples that arrived together
let lt = 0, lv = 0, ng = 0;     // last sample, next 25 Hz grid point
let offs = 0, badT = 0;         // LED level steps spoil the next 3 s
let py = 0, pk = 0, pt = 0, pa = 0, pb = 0, pf = 0, up = 0, mn = 0, am = 100;
let lb = 0, ib = new Float32Array(15), tb = new Float32Array(15), bp = 0, pok = 0, pib = 0, pbt = 0;
let hg = new Float32Array(512), hp = 0, ht = 0, lh = 60; // heart rate at 2 Hz
let n = 0, sI = 0, sH = 0, sH2 = 0, nd = 0, sD = 0, n50 = 0; // this epoch's beats
let ax = new Int16Array(420), ay = new Int16Array(420), az = new Int16Array(420), na = 0;
let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0, gx = 0, gy = 0, gz = 0;

// 0.04% to 100x of anything fits a byte, in 4% steps
function lg(x) { return x > 1.05 ? Math.min(250, Math.round(25 * Math.log(x))) : 1; }

// a beat at time t. Its neighbours are needed to judge it, so score the one 7 beats back
function beat(t) {
  "ram";
  let i = t - lb;
  lb = t;
  ib[bp] = i; tb[bp] = t;
  bp = (bp + 1) % 15;
  let c = (bp + 7) % 15;
  i = ib[c]; t = tb[c];
  let m = new Float32Array(ib).sort()[7];
  let ok = i > 0.4 && i < 1.7 && Math.abs(i - m) < 0.25 * m && t > badT;
  if (ok) {
    let h = 60 / i;
    n++; sI += i; sH += h; sH2 += h * h;
    if (pok) {
      let d = Math.abs(i - pib);
      nd++; sD += d * d;
      if (d > 0.05) n50++;
    }
    if (t - ht > 256) ht = t - 256;
    let k = (h - lh) / (t - pbt);
    while (ht < t) {
      hg[hp] = h - k * (t - ht);
      hp = (hp + 1) & 511;
      ht += 0.5;
    }
    lh = h; pbt = t; pib = i;
  }
  pok = ok;
}

// one 25 Hz sample: filter it, then a peak is a maximum followed by a big enough fall
function grid(t, v) {
  "ram";
  ring[rp] = v;
  rp = (rp + 1) % 51;
  let y = E.convolve(FIR, ring, rp), a = Math.abs(y);
  am += (Math.min(a, 4 * am) - am) * 0.004;
  if (up) {
    if (y > pk) { pk = y; pt = t; pa = py; pf = 1; }
    else {
      if (pf) { pb = y; pf = 0; }
      if (y < pk - am) {
        up = 0; mn = y;
        beat(pt + 0.02 * (pa - pb) / (pa - 2 * pk + pb));
      }
    }
  } else if (y < mn) mn = y;
  else if (y > mn + am) { up = 1; pk = y; pt = t; pa = py; pf = 1; }
  py = y;
}

function sample(t, v) {
  "ram";
  let dt = t - lt;
  if (dt > 2 || dt <= 0) { // gap: start again
    ring.fill(v);
    ng = Math.ceil(t * 25);
    up = pok = 0; mn = py = 0;
  }
  let g = ng * 0.04;
  while (g <= t) {
    grid(g, v - (v - lv) * (t - g) / dt);
    g = ++ng * 0.04;
  }
  lt = t; lv = v;
}

function onPPG(h) {
  "ram";
  let t = getTime() - T0;
  if (h.vcPPGoffs !== offs) { offs = h.vcPPGoffs; badT = t + 3; }
  // samples from the sensor's FIFO can arrive several at once: space them out backwards
  if (t - pendT > 0.012 || pend.length > 9) {
    let m = pend.length, d = Math.min(0.041, (pendT - lt) / m);
    pend.forEach((v, i) => sample(pendT - (m - 1 - i) * d, v));
    pend = [];
  }
  pendT = t;
  if (h.isWearing) pend.push(h.raw);
}

function onAccel(a) {
  "ram";
  let t = getTime() - T0;
  if (t >= nEp * 30 + 30) closeEpoch(Math.floor(t / 30));
  if (na > 419) return;
  // median of 3, as the accelerometer has single sample spikes while the HRM is on
  let x = a.x * 4096, y = a.y * 4096, z = a.z * 4096;
  ax[na] = Math.max(Math.min(x, x1), Math.min(Math.max(x, x1), x2));
  ay[na] = Math.max(Math.min(y, y1), Math.min(Math.max(y, y1), y2));
  az[na] = Math.max(Math.min(z, z1), Math.min(Math.max(z, z1), z2));
  na++;
  x2 = x1; x1 = x; y2 = y1; y1 = y; z2 = z1; z1 = z;
}

function spread(a, b) { // SD in mg of samples a to b
  let v = 0;
  [ax, ay, az].forEach(q => {
    q = q.subarray(a, b);
    v += E.variance(q, E.sum(q) / (b - a));
  });
  return Math.sqrt(v / (b - a)) / 4.096;
}

// swings in heart rate from FFT bins a to b, in 0.001 bpm
function band(f, a, b) { return Math.sqrt(2 * E.variance(f.subarray(a, b), 0)) * 1000; }

// The watch only keeps the newest sensor sample while JS is busy, so the slow part (the spectrum) is
// done in short steps with time for samples in between
function closeEpoch(next) {
  "ram";
  if (nRows > 9) saveRows(1);
  let r = new Uint8Array(NSIG);
  if (na > 100) {
    r[0] = lg(spread(0, na));
    let p = 0, w = Math.floor(na / 6);
    for (let i = 0; i < 6; i++) p += Math.log(Math.max(1, spread(i * w, i * w + w)));
    r[1] = lg(Math.exp(p / 6));
    let x = E.sum(ax.subarray(0, na)), y = E.sum(ay.subarray(0, na)), z = E.sum(az.subarray(0, na));
    let l = Math.sqrt(x * x + y * y + z * z);
    x /= l; y /= l; z /= l;
    r[2] = Math.round(Math.acos(Math.min(1, x * gx + y * gy + z * gz)) * 57.3);
    gx = x; gy = y; gz = z;
  }
  if (n > 9) {
    r[3] = Math.min(250, Math.round(2 * (60 * n / sI - 30)));
    r[4] = n;
    r[5] = lg(100 * Math.sqrt(Math.max(0, sH2 / n - sH * sH / n / n)));
    if (nd > 7) {
      r[6] = lg(1000 * Math.sqrt(sD / nd));
      r[7] = 1 + Math.round(100 * n50 / nd);
    }
    let u = new Float32Array(512);
    u.set(hg.subarray(hp, 512), 0);
    u.set(hg.subarray(0, hp), 512 - hp);
    setTimeout(spectrum, 50, u, nRows);
  }
  r.forEach((v, i) => { rows[i * 10 + nRows] = v; });
  nRows++;
  if (next > nEp + 1) saveRows();
  else if (nRows > 9) setTimeout(saveRows, 2000, 1);
  na = n = sI = sH = sH2 = nd = sD = n50 = 0;
  nEp = next;
}

// signals 8-13 of finished epoch e, from the last 256 s of heart rate. Tapered at both ends, but after
// the FFT, where it's just a mix of neighbouring bins, as that's far less work
function spectrum(u, e) {
  let w = new Float32Array(512), f = new Float32Array(116), k = 31, i = 2;
  let bins = () => {
    "ram";
    for (let j = 0; j < 38; j++, i++) {
      let a = u[i] - (u[i - 1] + u[i + 1]) / 2, b = w[i] - (w[i - 1] + w[i + 1]) / 2;
      f[i] = Math.sqrt(a * a + b * b);
      if (i > k && f[i] > f[k]) k = i;
    }
    setTimeout(i < 116 ? bins : bands, 50);
  };
  let bands = () => {
    let h = band(f, 31, 116);
    [lg(band(f, 2, 6)), lg(band(f, 5, 27)), lg(band(f, 10, 31)), lg(h),
      Math.min(100, Math.round(100 * Math.pow(band(f, k - 7, k + 8) / h, 2))), Math.round(k * 45 / 64)].forEach((v, j) => { rows[80 + j * 10 + e] = v; });
  };
  E.FFT(u, w);
  setTimeout(bins, 50);
}

// done: nEp is still being filled, rather than just finished
function saveRows(done) {
  let e = nEp - nRows + (done ? 0 : 1);
  if (nRows && e + nRows <= MAXEP) for (let i = 0; i < NSIG; i++) S.write(REC, rows.subarray(i * 10, i * 10 + nRows), 8 + i * MAXEP + e);
  nRows = 0;
}

function record(resume) {
  if (resume) {
    let d = nightRows();
    T0 = d.t;
    nEp = Math.floor((getTime() - T0) / 30);
  } else {
    T0 = Math.floor(getTime());
    S.write(REC, new Uint32Array([T0, 0]).buffer, 0, 8 + MAXEP * NSIG);
    nEp = 0;
  }
  nRows = 0;
  rows = new Uint8Array(10 * NSIG);
  let oldOpts = Bangle.getOptions();
  Bangle.setOptions({ wakeOnTwist: false, wakeOnTouch: false, wakeOnDoubleTap: false, wakeOnFaceUp: false });
  Bangle.setPollInterval(80);  // also stops the accelerometer slowing down when still
  Bangle.setLCDBrightness(0);
  Bangle.setHRMPower(1, "sleepstages");
  Bangle.on("HRM-raw", onPPG);
  Bangle.on("accel", onAccel);
  let restore = () => { // also runs if an alarm or a long button press loads something else
    saveRows(1);
    Bangle.setHRMPower(0, "sleepstages");
    Bangle.setOptions(oldOpts);
    let b = (S.readJSON("setting.json", 1) || {}).brightness;
    Bangle.setLCDBrightness(b === undefined ? 1 : b);
  };
  E.on("kill", restore);
  let clock;
  let draw = () => {
    if (clock) clearTimeout(clock);
    clock = setTimeout(draw, 60000 - Date.now() % 60000);
    let r = Bangle.appRect, x = r.x + r.w / 2;
    g.reset().clearRect(r).setFontAlign(0, 0);
    g.setFont("Vector", 50).drawString(time(getTime()), x, r.y + 48);
    g.setFont("6x15").drawString("Recording since " + time(T0), x, r.y + 92);
    g.drawString("Press the button to finish", x, r.y + 132);
  };
  let show = () => {
    draw();
    Bangle.setUI({ mode: "custom", btn: ask });
  };
  let finish = () => {
    clearTimeout(clock);
    Bangle.removeListener("HRM-raw", onPPG);
    Bangle.removeListener("accel", onAccel);
    Bangle.removeListener("charging", onCharge);
    E.removeListener("kill", restore);
    restore();
    analyse();
  };
  let onCharge = c => { if (c) finish(); };
  let ask = () => {
    clearTimeout(clock);
    clock = setTimeout(show, 15000);
    E.showPrompt("Finish the night?").then(yes => {
      clearTimeout(clock);
      if (yes) finish(); else show();
    });
  };
  Bangle.on("charging", onCharge);
  show();
}

// ---------------------------------------------------------------- scoring
function nightRows() {
  let b = S.readArrayBuffer(REC);
  if (!b) return;
  let d = new Uint8Array(b, 8), n = MAXEP;
  while (n && d[n - 1] == 255) n--;
  return { t: new Uint32Array(b, 0, 1)[0], n: n & ~1, d: d };
}

// one signal for the whole night, 0 where nothing was recorded. lag: how many epochs late it is
function column(r, c, lag) {
  let a = new Uint8Array(r.n);
  E.mapInPlace(r.d.subarray(c * MAXEP + lag, c * MAXEP + r.n), a, new Uint8Array(256).map((v, i) => i % 255));
  return a;
}

// how often each value comes up in a[i] to a[j-1], added to h, and from that the value a fraction p of
// the way up the measured ones
function count(h, a, i, j, d) {
  "ram";
  for (; i < j; i++) if (a[i]) h[a[i]] += d;
  return h;
}
function at(h, p) {
  "ram";
  let k = Math.floor(E.sum(h) * p), v = 0;
  while (k >= 0 && v < 255) k -= h[++v];
  return v;
}
function tally(a, i, j) { return count(new Uint16Array(256), a, i, j, 1); }

/* WEIGHTS: made by logistic regression on lab-scored nights, see the README. [bias, [weights]] */
const WSPANS = [[0, 0], [-2, 2], [-5, 5], [-10, 10], [-20, 20]]; // epochs
const WAKE = [-4.059, [-.092,-1.497,-1.15,-.892,1.59,1.418,2.44,3.002,3.178,5.496,.028,.747,.895,.281,.203,.616,1.55,0,0,0]];
const WAKECUT = -0.8;
const SPANS = [[-2, 3], [-10, 11], [-24, -7], [8, 25]]; // epochs
const DEEP = [-.006, [.279,.371,-.563,.079,-.84,.043,.294,.249,.22,-.158,.083,-.114,-.04,.194,-.114,.092,.165,-.988,-1.268,-.293,.294,.015,.346,.304,-.161,-.303,-.053,.14,.028,.006,-.13,.024,-.04,-.003,.117,-.271,.094,-.097,.253,-.065,-.246,-.297,-.355,-.236,-.693,-.132,-.525,.109]];
const REM = [-1.439, [.382,.331,-.324,-.035,.11,.413,.634,-.057,-.053,.008,.326,.267,-.058,.118,.092,.021,.582,.831,.156,.873,-.668,-1.128,-.702,-.459,.202,.09,.196,.034,-.008,-.434,-.348,-.174,-.16,-.09,-.226,-.131,.06,.012,.002,-.086,.158,1.005,.628,.543,-.065,.618,.438,.442]];
const STAY = 3;
// end of weights

// Both models add up log-odds: each signal's means over some spans around each epoch, each with its own
// weight. This adds in signal x, the k'th, for every step'th epoch. Its spans and weights make one
// filter, from 24 epochs before to 25 after
function weigh(o, model, spans, step, x, k) {
  "ram";
  let f = new Float32Array(50);
  spans.forEach((s, i) => {
    let w = model[1][k * spans.length + i] / (s[1] - s[0] + 1);
    for (let j = s[0]; j <= s[1]; j++) f[24 + j] += w;
  });
  for (let i = 0; i < o.length; i++) o[i] += E.convolve(f, x, i * step);
}

// run bytes through a table, leaving room for the filter at both ends
function lookup(v, table) {
  let o = new Float32Array(v.length + 50);
  E.mapInPlace(v, o.subarray(24), table);
  return o;
}

// log-odds of being awake for each epoch, from how much the watch moves
function awakeOdds(r) {
  "ram";
  let a = column(r, 0, 0), b = column(r, 1, 0), c = column(r, 2, 0), m = new Uint8Array(r.n);
  let q = at(tally(b, 0, r.n), 0.5); // how much the accelerometer reads when still
  let t = new Float32Array(256).map((v, i) => Math.min(Math.max(i - q, 0), 100) / 25);
  for (let i = 0; i < r.n; i++) if (a[i] > q + 23 || c[i] > 5) m[i] = 1;
  let o = new Float32Array(r.n).fill(WAKE[0]), add = (x, k) => weigh(o, WAKE, WSPANS, 1, x, k);
  add(lookup(a, t), 0);
  add(lookup(b, t), 1);
  add(lookup(m, [0, 1]), 2);
  add(lookup(c, t.map((v, i) => Math.sqrt(Math.min(i, 60)) / 4)), 3);
  return o;
}

// log-odds of deep and REM against light for each minute, from 12 heart signals scaled by the night's own spread
function stageOdds(r, on, off) {
  "ram";
  let n = r.n, D = new Float32Array(n / 2).fill(DEEP[0]), R = new Float32Array(n / 2).fill(REM[0]), k = 0;
  let add = v => {
    let w = tally(v, on, off), q = at(w, 0.5), z = Math.max((at(w, 0.84) - at(w, 0.16)) / 2, 0.5);
    let t = new Float32Array(256).fill(4), e = Math.min(256, q + 4 * z);
    for (let i = 1; i < e; i++) t[i] = Math.max(-4, (i - q) / z);
    t[0] = 0;
    w = lookup(v, t);
    weigh(D, DEEP, SPANS, 2, w, k);
    weigh(R, REM, SPANS, 2, w, k++);
  };
  let hr = column(r, 3, 0), a = new Uint8Array(n), b = new Uint8Array(n), c = new Uint8Array(n);
  let h = tally(hr, 0, Math.min(n, 230));
  for (let i = 0; i < n; i += 20) { // heart rate above the 10th percentile of the 4 h around
    count(h, hr, Math.max(0, i - 250), i - 230, -1);
    count(h, hr, Math.min(n, i + 230), Math.min(n, i + 250), 1);
    let f = at(h, 0.1) - 100;
    for (let j = i; j < Math.min(n, i + 20); j++) if (hr[j]) a[j] = Math.max(1, Math.min(255, hr[j] - f));
  }
  add(a);
  [5, 6, 7].forEach(i => add(column(r, i, 0)));
  // the spectrum covers the last 256 s, so its middle is about 4 epochs back
  let s8 = column(r, 8, 4), s10 = column(r, 10, 4), s11 = column(r, 11, 4), s13 = column(r, 13, 4), ph = hr[0], pb = s13[0];
  for (let i = 0; i < n; i++) {
    let h = hr[i], v = s13[i];
    a[i] = 0;
    if (s8[i]) {
      a[i] = Math.max(1, Math.min(255, s10[i] - s11[i] + 128));
      b[i] = 1 + Math.min(20, Math.abs(v - pb));
    }
    if (h) c[i] = 1 + Math.min(20, Math.abs(h - ph));
    ph = h; pb = v;
  }
  [s8, column(r, 9, 4), a, s11, column(r, 12, 4), s13, b, c].forEach(v => add(v));
  return [D, R];
}

// light / deep / REM (0, 1, 2) for each minute: the likeliest sequence if stages tend to last
function stages(r, on, off) {
  "ram";
  let o = stageOdds(r, on, off), D = o[0], R = o[1], n = r.n, a = (on + 1) >> 1, b = off >> 1;
  let from = [new Uint8Array(n / 2), new Uint8Array(n / 2), new Uint8Array(n / 2)], s = [0, 0, 0], st = new Uint8Array(n / 2), i, j;
  for (i = a; i < b; i++) {
    let best = s.indexOf(Math.max(s[0], s[1], s[2])), sw = s[best] - STAY;
    for (j = 0; j < 3; j++) {
      from[j][i] = j;
      if (sw > s[j]) { s[j] = sw; from[j][i] = best; }
    }
    // REM comes and goes every 90 min or so, so it's judged against the 3 h around: heart signals also
    // drift through the night, which has nothing to do with REM
    let w = R.subarray(Math.max(a, i - 90), Math.min(b, i + 91));
    s[1] += D[i];
    s[2] += R[i] - E.sum(w) / w.length + REM[0];
  }
  j = s.indexOf(Math.max(s[0], s[1], s[2]));
  while (--i >= a) {
    st[i] = j;
    j = from[j][i];
  }
  return st;
}

// 0 awake, 1 light, 2 deep, 3 REM for each epoch from falling asleep to the last waking
function score(r) {
  "ram";
  let n = r.n, wake = awakeOdds(r), hr = column(r, 3, 0), up = new Uint8Array(n), on, off, i, run = 0;
  // 5 min without a pulse is a watch that's not being worn
  for (i = 0; i < n; i++) {
    up[i] = wake[i] > 0;
    run = hr[i] ? 0 : run + 1;
    if (run == 10) up.fill(1, i - 9, i);
    if (run >= 10) up[i] = 1;
  }
  // asleep = 20 min without waking, at both ends
  for (i = run = 0; i < n; i++) {
    run = up[i] ? 0 : run + 1;
    if (run == 40 && on === undefined) on = i - 39;
    if (run >= 40) off = i + 1;
  }
  if (on === undefined) return;
  let st = stages(r, on, off), out = new Uint8Array(off - on);
  for (i = on; i < off; i++) out[i - on] = up[i] || wake[i] > WAKECUT ? 0 : 1 + st[Math.min(i >> 1, st.length - 1)];
  return { on: on, off: off, st: out };
}

function analyse() {
  E.showMessage("Working it out.\nThis can take\na minute.", "Sleep Stages");
  setTimeout(() => {
    let r = nightRows(), s = score(r);
    if (!s) return E.showAlert("No sleep found in this recording").then(menu);
    // shorten to [stage + 4*epochs, ...]
    let h = [], m = [0, 0, 0, 0], last;
    s.st.forEach(v => {
      m[v] += 0.5;
      if (v === last) h[h.length - 1] += 4; else h.push(v + 4);
      last = v;
    });
    // lowest average heart rate over half an hour
    let hr = column(r, 3, 0), low = 999;
    for (let i = s.on; i + 60 <= s.off; i += 10) {
      let k = E.sum(tally(hr, i, i + 60));
      if (k > 30) low = Math.min(low, E.sum(hr.subarray(i, i + 60)) / k / 2 + 30);
    }
    let N = S.readJSON(RES, 1) || [];
    N = N.filter(x => x.rec != r.t);
    N.push({ rec: r.t, t: r.t + s.on * 30, m: m, hr: Math.round(low), h: h });
    N = N.slice(-30);
    S.writeJSON(RES, N);
    showNight(N.length - 1);
  }, 50);
}

// ---------------------------------------------------------------- screens
function time(t) { return require("locale").time(new Date(t * 1000), 1); }
function hm(m) { m = Math.round(m); return Math.floor(m / 60) + "h " + ("0" + m % 60).substr(-2) + "m"; }
function sleepMin(n) { return n.m[1] + n.m[2] + n.m[3]; }
function day(n) { // named after the morning
  let d = new Date((n.t + 30 * E.sum(n.h.map(v => v >> 2))) * 1000);
  return require("locale").dow(d, 1) + " " + d.getDate() + " " + require("locale").month(d, 1);
}

function showNight(i) {
  E.showMenu();
  let N = S.readJSON(RES, 1), n = N[i], r = Bangle.appRect, y = r.y, len = E.sum(n.h.map(v => v >> 2));
  // awake, light, deep, REM: colour and height in the chart
  const COL = ["#f00", g.theme.dark ? "#0ff" : "#0af", "#00f", "#f0f"], ROWY = [0, 2, 3, 1], NAME = ["Awake", "Light", "Deep", "REM"];
  g.reset().clearRect(r);
  g.setFont("6x15").setFontAlign(-1, -1).drawString(day(n), 4, y + 2);
  g.setFontAlign(1, -1).drawString(time(n.t) + " - " + time(n.t + len * 30), 172, y + 2);
  g.setFont("Vector", 22).setFontAlign(0, -1).drawString(hm(sleepMin(n)) + " asleep", 88, y + 22);
  let x = 0, py;
  n.h.forEach(v => {
    let w = v >> 2, s = v & 3, a = 4 + Math.round(x * 168 / len), b = 4 + Math.round((x + w) * 168 / len), t = y + 48 + ROWY[s] * 10;
    x += w;
    g.setColor(COL[s]).fillRect(a, t, Math.max(a, b - 1), t + 9);
    if (py !== undefined) g.setColor(g.theme.fg).drawLine(a, Math.min(t, py) + 9, a, Math.max(t, py));
    py = t;
  });
  [1, 2, 3, 0].forEach((s, k) => {
    let a = k & 1 ? 93 : 4, t = y + 92 + (k >> 1) * 17;
    g.setColor(COL[s]).fillRect(a, t + 4, a + 6, t + 10).setColor(g.theme.fg).setFont("6x15").setFontAlign(-1, -1);
    g.drawString(NAME[s], a + 10, t).setFontAlign(1, -1).drawString(hm(n.m[s]).replace("0h ", ""), a + 79, t);
  });
  g.setFontAlign(-1, -1).drawString("Resting heart rate " + n.hr, 4, y + 126);
  Bangle.setUI({
    mode: "custom", back: menu,
    swipe: d => { if (d && N[i - d]) showNight(i - d); }
  });
}

function menu() {
  let N = S.readJSON(RES, 1) || [], r = nightRows(), m = { "": { title: "Sleep Stages", back: () => load() } };
  // a recording that something else (an alarm, a flat battery) stopped
  if (r && r.n && !N.some(x => x.rec == r.t)) {
    m["Finish " + time(r.t) + " night"] = analyse;
    if (getTime() < r.t + (MAXEP - 60) * 30) m["Carry on recording"] = () => record(1);
  }
  m["Start recording"] = () => record();
  for (let i = N.length - 1; i >= 0; i--) m[day(N[i]) + ": " + hm(sleepMin(N[i]))] = () => showNight(i);
  E.showMenu(m);
}

Bangle.loadWidgets();
Bangle.drawWidgets();
menu();
