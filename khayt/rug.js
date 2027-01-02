/* البساط: لوحة منسوجة ٦٠ عمودًا، كل شريط ١٣ صفًا، وتُنسج من الأسفل.
   الليل أصل البساط، وكل ما تمّ من الخيوط يصير فجرًا، والخيط الأبيض هو الحدّ بينهما. */
(function () {
'use strict';
const W = 60, B = 13, E = 3;
const IV = [244, 238, 227], GO = [224, 169, 63], RE = [176, 68, 48], N1 = [16, 25, 27], N2 = [21, 33, 36], PL = [92, 32, 62];
const DW = [[214, 138, 58], [201, 104, 70], [163, 72, 84], [104, 62, 110], [52, 58, 112], [24, 38, 74]];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = a => 'rgb(' + Math.round(a[0]) + ',' + Math.round(a[1]) + ',' + Math.round(a[2]) + ')';
const hash = (x, y) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
// بُعد العمود عن أقرب مركز زخرفة، والزخرفة متناظرة حول وسط البساط
const per = (x, n) => { const m = ((x - W / 2 + .5) % n + n) % n; return Math.abs(m > n / 2 ? m - n : m); };
const abs = Math.abs;

/* زخرفة كل موضع بأربع صور. 0 أرضية، 1 عاجي، 2 ذهبي، 3 أحمر. y من 1 إلى 12 */
function motif(b, v, x, y) {
  let p, d;
  if (b === 0) { // البيت: خيام
    if (v === 1) { p = per(x, 20); d = p + y * .95; if (d >= 8.6 && d < 10.6) return 1; if (d < 5.2) return p < 1 && y < 3 ? 0 : 2; p = per(x + 10, 20); return y >= 8 && p + abs(y - 9.5) < 1.9 ? 3 : 0; }
    if (v === 2) { p = per(x, 12); if (y <= 5) return p <= 5.5 - (y - 1) * 1.25 ? 1 : 0; p = per(x + 6, 12); return y >= 7 && p <= 5.5 - (11 - y) * 1.25 ? 2 : 0; }
    if (v === 3) { p = per(x, 30); d = p + y * 1.25; if (d >= 13 && d < 15.2) return 1; if (d >= 9 && d < 10.7) return 2; if (d >= 4.4 && d < 6.6) return 1; if (d < 2.4) return 3; p = per(x + 15, 30); return p + abs(y - 9) < 2 ? 2 : 0; }
    p = per(x, 14); if (y <= 8 && p <= 7 - y * .85) return p <= 1.2 && y <= 4 ? 0 : 1; if (y >= 9 && p < 1) return 2; p = per(x + 7, 14); return y >= 7 && y <= 9 && p + abs(y - 8) < 1.6 ? 2 : 0;
  }
  if (b === 1) { // القروب: أمواج
    if (v === 1) { p = per(x, 20); d = y - p * .72; if (d >= 1 && d < 2.9) return 1; if (d >= 4.3 && d < 5.4) return 2; return d < -1.4 && d > -2.5 ? 3 : 0; }
    if (v === 2) { p = per(x, 12); if (abs(y - 1.4 - p * 1.55) < .95) return 1; if (abs(y - 10.8 + p * 1.55) < .8) return 2; return 0; }
    if (v === 3) { p = per(x, 12); if (y >= 2 && y <= 5 && p <= 3.6) return y === 4 && p < 2 ? 0 : 1; if (y === 6 && p > 2 && p < 3.6) return 1; p = per(x + 6, 12); if (y >= 8 && y <= 11 && p <= 2.6) return 2; return 0; }
    p = per(x, 12); d = y - p * 1.15; if (d >= 1 && d < 3) return 1; if (d >= 4.4 && d < 5.5) return 2; return d < -2.4 && d > -3.6 ? 3 : 0;
  }
  if (b === 2) { // العمل: درج
    if (v === 1) { p = per(x, 12); d = Math.floor(p / 1.5) * 1.9; if (y >= 2.2 + d && y < 4.3 + d) return 1; if (y >= 7 + d && y < 8.3 + d) return 2; p = per(x + 6, 12); return y <= 2 && p < 2 ? 3 : 0; }
    if (v === 2) { p = per(x, 10); if (p < 1) return 1; if (y % 3 === 1 && p < 3.6) return 1; if (y % 3 === 2 && p > 4) return 2; return 0; }
    if (v === 3) { p = per(x, 20); d = Math.floor(p / 2) * 1.15; if (y >= 1.4 + d && y <= 3.4 + d) return 1; if (y >= 5.4 + d && y <= 6.5 + d) return 2; return p < 2.6 && y >= 9 && y <= 11 ? 3 : 0; }
    p = per(x, 20); d = Math.floor(p / 2) * 1.15; if (y <= 10.6 - d && y >= 8.6 - d) return 1; if (y <= 6.6 - d && y >= 5.5 - d) return 2; return p > 8.4 && y >= 7 && y <= 9 ? 3 : 0;
  }
  if (b === 3) { // السوق: كفّتان
    if (v === 1) { p = per(x, 20); d = abs(p * .58 - abs(y - 6)); if (d < .7) return 1; if (p + abs(y - 6) * 1.7 < 2.9) return 2; p = per(x + 10, 20); return p + abs(y - 6) * 1.5 < 3.2 ? 3 : 0; }
    if (v === 2) { p = per(x, 10); if (abs(y - 6) < 1) return p < 1 ? 2 : 1; if (abs(y - 6) <= 4 && p > 3.4) return 1; return abs(y - 6) >= 3 && p < 1.6 && abs(y - 6) < 5 ? 2 : 0; }
    if (v === 3) { p = per(x, 15); d = p + abs(y - 6) * 1.15; if (d >= 5.4 && d < 7.4) return 1; if (d < 2.4) return 3; return p > 6.4 && abs(y - 6) >= 3.9 ? 2 : 0; }
    p = per(x, 12); d = abs(p - abs(y - 6)); if (d < 1) return 1; if (p < 1 && abs(y - 6) >= 4) return 2; p = per(x + 6, 12); return p + abs(y - 6) < 1.6 ? 2 : 0;
  }
  // المجلس: معيّنات متداخلة
  if (v === 1) { p = per(x, 30); d = p + abs(y - 6) * 2.25; if (d >= 12 && d < 14.6) return 1; if (d >= 7.6 && d < 9.4) return 2; if (d >= 3 && d < 5.2) return 1; if (d < 1.6) return 3; p = per(x + 15, 30); return p + abs(y - 6) < 1.7 ? 3 : 0; }
  if (v === 2) { p = per(x, 12); d = p + abs(y - 6); if (d < 1.7) return 3; if (d < 4.4) return 1; p = per(x + 6, 12); return (y === 1 || y === 11) && p < 3 ? 2 : (abs(y - 6) < 1 && p < 1 ? 2 : 0); }
  if (v === 3) { p = per(x, 15); d = Math.max(p * .8, abs(y - 6)); if (d >= 3.6 && d < 4.8) return 1; if (d < 1.4) return 2; return p > 6.4 && abs(y - 6) < 1.5 ? 3 : 0; }
  p = per(x, 20); d = p + abs(y - 6) * 1.55; if (d >= 7.6 && d < 9.6) return 1; if (d >= 4.4 && d < 5.7) return 2; if (d < 1.8) return 1; p = per(x + 10, 20); return p + abs(y - 6) < 1.7 ? 3 : 0;
}

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

class Rug {
  /* bands: [{b: موضع, v: صورة الزخرفة, l: 0 مشدود، 1 رخو، 2 مرتخٍ}] */
  constructor(cv) { this.cv = cv; this.g = cv.getContext('2d'); this.base = document.createElement('canvas'); this.k = this.base.getContext('2d'); this.run_ = 0; }
  set(bands, o) {
    o = o || {};
    this.run_++; this.bands = bands.map(x => ({ b: x.b, v: x.v || 0, l: x.l || 0 }));
    this.H = bands.length * B + 2 * E; this.S = o.S || 16; this.Y = o.Y || 12.8; this.T = Math.round(this.S * 1.5);
    const w = W * this.S, h = Math.round(this.H * this.Y + 2 * this.T);
    for (const c of [this.cv, this.base]) { c.width = w; c.height = h; }
    this.d = new Float32Array(this.H); this.wo = 0; this.warp(); return this;
  }
  top(y) { return this.T + (this.H - 1 - y) * this.Y; }
  // خيوط السَّدى على النول، والشراشيب في الطرفين
  warp() {
    const k = this.k, S = this.S, T = this.T, h = this.H * this.Y;
    k.clearRect(0, 0, this.base.width, this.base.height); k.strokeStyle = '#8f968c'; k.lineCap = 'round';
    for (let x = 0; x < W; x++) {
      const a = 2 + hash(x, 3) * T * .35, z = h + 2 * T - 2 - hash(x, 5) * T * .35, c = x * S + S / 2;
      k.lineWidth = S * .11; k.beginPath(); k.moveTo(c, a); k.lineTo(c, z); k.stroke();
    }
  }
  code(x, y) {
    const e = Math.min(x, W - 1 - x);
    if (e === 0) return 3; if (e === 1) return y % 4 < 2 ? 1 : 0; if (e === 2) return 0;
    if (y < E || y >= this.H - E) { const z = y < E ? y : this.H - 1 - y; return z === 1 ? (x % 6 < 3 ? 1 : 3) : 0; }
    const i = Math.floor((y - E) / B), r = (y - E) % B, q = this.bands[i];
    if (r === 0) return i === 0 ? 0 : (x % 4 < 2 ? 2 : 0);
    const m = motif(q.b, q.v, x, r); if (!m) return 0;
    const z = hash(x, y); if ((q.l === 1 && z < .3) || (q.l === 2 && z < .64)) return -1;
    return m;
  }
  dawnAt(y) { const f = y / (this.H - 1) * 5, i = Math.min(4, Math.floor(f)); return mix(DW[i], DW[i + 1], f - i); }
  cell(x, y) {
    const k = this.k, S = this.S, Y = this.Y, px = x * S, py = this.top(y), t = this.d[y], odd = (x + y) % 2, m = this.code(x, y);
    k.fillStyle = css(mix(odd ? N1 : N2, this.dawnAt(y), t * (odd ? .94 : 1))); k.fillRect(px, py, S + .6, Y + .6);
    if (m > 0) {
      let a = m === 1 ? IV : m === 2 ? GO : RE;
      if (t && m === 3) a = mix(RE, [255, 222, 170], t * .75);
      if (t && m === 2 && y < this.H * .48) a = mix(GO, PL, t);
      if (odd) a = mix(a, N1, .09);
      k.fillStyle = css(a); k.fillRect(px + S * .06, py + Y * .09, S * .88, Y * .8);
    } else if (m < 0) { k.fillStyle = '#4a5a5d'; k.fillRect(px + S * .45, py + Y * .1, S * .1, Y * .8); }
  }
  // صفٌّ أو جزء منه. النسج يمشي ذهابًا وإيابًا، فاتجاه الصفوف يتبدّل
  row(y, a, z) { for (let i = a || 0; i < (z === undefined ? W : z); i++) this.cell(y % 2 ? i : W - 1 - i, y); }
  hang(i) {
    if (this.bands[i].l !== 2) return;
    const k = this.k, S = this.S, Y = this.Y, h0 = this.T + this.H * Y; k.strokeStyle = '#f4eee3'; k.lineWidth = S * .25; k.lineCap = 'round';
    for (let j = 0; j < 6; j++) {
      const lx = (6 + j * 9.3 + hash(j, i) * 4) * S, ly = h0 - (E + i * B + 8 + hash(i, j + 3) * 3) * Y;
      k.beginPath(); k.moveTo(lx, ly); k.bezierCurveTo(lx + S * 1.7, ly + Y * 1.5, lx - S * 1.7, ly + Y * 3.5, lx + S * .7 + hash(j, 9) * S, ly + Y * 5.4); k.stroke();
    }
  }
  paint(wo) { this.wo = wo; for (let y = 0; y < Math.floor(wo); y++) this.row(y); for (let i = 0; i < this.bands.length; i++) if (wo >= E + (i + 1) * B) this.hang(i); return this; }
  show() { this.g.clearRect(0, 0, this.cv.width, this.cv.height); this.g.drawImage(this.base, 0, 0); return this; }
  anim(ms, f, done) {
    const id = ++this.run_; if (still() || document.hidden) { f(1); this.show(); if (done) done(); return; }
    let s = null; const k = t => { if (id !== this.run_) return; if (s === null) s = t; const q = Math.min(1, (t - s) / ms); this.show(); f(q); if (q < 1) requestAnimationFrame(k); else { this.show(); if (done) done(); } };
    requestAnimationFrame(k);
  }
  end(i) { return i >= this.bands.length ? this.H : E + i * B; }
  weave(to, ms, done) {
    const a = this.wo, g = this.g; let y = Math.floor(a), x = 0;
    this.anim(ms, q => {
      const c = a + (to - a) * q;
      while (y < Math.floor(c)) { this.row(y, x, W); y++; x = 0; }
      if (y < to) { const n = Math.floor((c - y) * W); if (n > x) { this.row(y, x, n); x = n; } }
      this.show();
      if (q < 1 && y < to) { // المكوك
        const px = (y % 2 ? x : W - x) * this.S, py = this.top(y) + this.Y / 2, s = this.S; g.fillStyle = '#fffdf5';
        g.beginPath(); g.moveTo(px - s * 1.5, py); g.lineTo(px, py - s * .55); g.lineTo(px + s * 1.5, py); g.lineTo(px, py + s * .55); g.fill();
      }
      if (q >= 1) { this.wo = to; for (let i = 0; i < this.bands.length; i++) if (to >= E + (i + 1) * B) this.hang(i); }
    }, done);
  }
  unweave(ms, done) { const a = this.wo, k = this.k; this.anim(ms, q => { const c = Math.ceil(a * (1 - q)); this.warp(); const b = this.cut || (this.cut = document.createElement('canvas')); if (q < .001 || !this.cutOk) { b.width = this.base.width; b.height = this.base.height; this.cutOk = 1; const r = new Rug(b); r.set(this.bands, { S: this.S, Y: this.Y }); r.paint(a).show(); } const t = this.T + (this.H - c) * this.Y; if (c > 0) k.drawImage(b, 0, t, b.width, b.height - t, 0, t, b.width, b.height - t); }, () => { this.wo = 0; this.cutOk = 0; this.warp(); this.show(); if (done) done(); }); }
  light(ms, done) { const g = this.g; this.anim(ms, q => { const p = -8 + (this.H + 16) * q; for (let y = Math.max(0, Math.ceil(p - 7)); y < Math.min(this.H, p + 7); y++) { g.fillStyle = 'rgba(255,244,214,' + (.62 * (1 - abs(y - p) / 7)).toFixed(3) + ')'; g.fillRect(0, this.top(y), W * this.S, this.Y + .6); } }, done); }
  // شدّ شريط: يُعاد نسجه مشدودًا ويطلع فجره
  tighten(i, ms, done) { this.bands[i].l = 0; for (let y = 0; y < Math.floor(this.wo); y++) this.row(y); for (let j = 0; j < this.bands.length; j++) this.hang(j); const a = E + i * B, z = a + B; this.anim(ms, q => { for (let y = a; y < z; y++) { this.d[y] = Math.min(1, q * 1.3); this.row(y); } }, done); }
  /* الفجر بنسبة f من 0 إلى 1، وعند حدّه الخيط الأبيض */
  dawn(f) {
    f = Math.max(0, Math.min(1, f)); const r = f * this.H, n = Math.floor(r + 1e-6);
    for (let y = 0; y < this.H; y++) { const t = y < n ? 1 : 0; if (this.d[y] !== t) { this.d[y] = t; this.row(y); } }
    this.wl = f < 1 ? { y: n, f: r - n } : null; return this;
  }
  thread() {
    if (!this.wl) return this; const g = this.g, p = this.top(this.wl.y), w = W * this.S, l = Math.max(.012, this.wl.f) * w, h = this.Y;
    g.fillStyle = 'rgba(255,250,235,.28)'; g.fillRect(0, p + h * .92, w, h * .5); g.fillStyle = 'rgba(255,250,235,.9)'; g.fillRect(0, p + h, w, h * .16);
    g.fillStyle = '#fffdf5'; g.fillRect(w - l, p + h * .28, l, h * .72); g.beginPath(); g.arc(w - l, p + h * .64, h * .72, 0, 7); g.fill(); return this;
  }
  // علامات خيوطي على الحافة: f نسبة الخيط من الارتفاع
  marks(fs) { const g = this.g, s = this.S; for (const f of fs) { const p = this.top(Math.min(this.H - 1, Math.floor(f * this.H))) + this.Y / 2; for (const x of [s * 1.5, W * s - s * 1.5]) { g.fillStyle = '#0b1a19'; g.beginPath(); g.moveTo(x - s * 1.5, p); g.lineTo(x, p - s * 1.5); g.lineTo(x + s * 1.5, p); g.lineTo(x, p + s * 1.5); g.fill(); g.fillStyle = '#ffd98a'; g.beginPath(); g.moveTo(x - s, p); g.lineTo(x, p - s); g.lineTo(x + s, p); g.lineTo(x, p + s); g.fill(); } } return this; }
}
window.Rug = Rug; window.Rug.W = W; window.Rug.motif = motif;
})();
