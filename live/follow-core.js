// محرك المتابعة الحية للتسميع: تجهيز الصوت، قراءة مخرجات النموذج، ومطابقة الكلمات مع الآيات.
// ملف منطق صرف بدون واجهة، يشتغل في المتصفح (Worker) وفي Node للاختبار.

export const SR = 16000;
export const FRAME_SEC = 0.04; // النموذج يطلع إطار كل 40 مللي ثانية
export const LETTERS = 'ءابتثجحخدذرزسشصضطظعغفقكلمنهوي';
export const BLANK = 0;
export const SEP = 30;

// ---------- تطبيع النص (نفس تطبيع النموذج: حروف بدون تشكيل) ----------
const FOLD = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ٲ': 'ا', 'ٳ': 'ا', 'ى': 'ي', 'ئ': 'ي', 'ے': 'ي', 'ی': 'ي', 'ؤ': 'و', 'ة': 'ه', 'ک': 'ك' };
export function normWord(w) {
  let out = '';
  for (const ch of w) {
    const c = FOLD[ch] || ch;
    if (LETTERS.includes(c)) out += c;
  }
  return out;
}

// يحول آيات (نص عثماني) إلى قائمة كلمات: {disp, norm, ayah, last}
export function buildWords(ayahs, firstAyahNo = 1) {
  const words = [];
  ayahs.forEach((text, k) => {
    const start = words.length;
    for (const tok of text.replace(/ /g, ' ').split(/\s+/).filter(Boolean)) {
      const n = normWord(tok);
      if ((!n || n === 'ا' || n === 'ي') && words.length > start) {
        // علامة وقف أو ألف تنوين منفصلة: تلحق الكلمة اللي قبلها
        const p = words[words.length - 1];
        p.disp += ' ' + tok; p.norm += n;
      } else if (n) words.push({ disp: tok, norm: n, ayah: firstAyahNo + k, last: false });
    }
    if (words.length > start) words[words.length - 1].last = true;
  });
  return words;
}

// كلمات جاهزة من التطبيق (بدون علامات الوقف): tokens = [نص الكلمة]. src = موضعها في القائمة الأصلية.
export function buildFromTokens(tokens, ayahOf) {
  const words = [];
  tokens.forEach((tok, k) => {
    const n = normWord(tok), ay = ayahOf ? ayahOf[k] : 0, p = words[words.length - 1];
    if ((!n || n === 'ا' || n === 'ي') && p && p.ayah === ay) { p.norm += n; p.srcs.push(k); }
    else if (n) words.push({ disp: tok, norm: n, ayah: ay, last: false, src: k, srcs: [k] });
  });
  words.forEach((w, i) => { w.last = i === words.length - 1 || words[i + 1].ayah !== w.ayah; });
  return words;
}

// ---------- خصائص الصوت: 80 mel fbank بنفس وصفة Kaldi اللي تدرب عليها النموذج ----------
const NFFT = 512, WIN = 400, SHIFT = 160, NBINS = 80;
let _win = null, _banks = null, _cos = null, _sin = null, _rev = null;
function initFbank() {
  _win = new Float32Array(WIN);
  for (let i = 0; i < WIN; i++) _win[i] = Math.pow(0.5 - 0.5 * Math.cos(2 * Math.PI * i / (WIN - 1)), 0.85);
  const mel = (f) => 1127 * Math.log(1 + f / 700);
  const lo = mel(20), hi = mel(SR / 2 - 400), d = (hi - lo) / (NBINS + 1), width = SR / NFFT;
  _banks = [];
  for (let b = 0; b < NBINS; b++) {
    const L = lo + b * d, C = lo + (b + 1) * d, R = lo + (b + 2) * d;
    let first = -1; const ws = [];
    for (let i = 0; i < NFFT / 2; i++) {
      const m = mel(width * i);
      if (m > L && m < R) { if (first < 0) first = i; ws.push(m <= C ? (m - L) / (C - L) : (R - m) / (R - C)); }
    }
    _banks.push({ first: Math.max(first, 0), w: Float32Array.from(ws) });
  }
  _cos = new Float64Array(NFFT / 2); _sin = new Float64Array(NFFT / 2);
  for (let i = 0; i < NFFT / 2; i++) { _cos[i] = Math.cos(-2 * Math.PI * i / NFFT); _sin[i] = Math.sin(-2 * Math.PI * i / NFFT); }
  _rev = new Uint16Array(NFFT);
  for (let i = 0; i < NFFT; i++) { let r = 0; for (let b = 0; b < 9; b++) r |= ((i >> b) & 1) << (8 - b); _rev[i] = r; }
}
function fft(re, im) {
  for (let i = 0; i < NFFT; i++) { const j = _rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let size = 2; size <= NFFT; size <<= 1) {
    const half = size >> 1, step = NFFT / size;
    for (let s = 0; s < NFFT; s += size) {
      for (let k = 0; k < half; k++) {
        const c = _cos[k * step], sn = _sin[k * step], a = s + k, b = a + half;
        const tr = re[b] * c - im[b] * sn, ti = re[b] * sn + im[b] * c;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
}
export function numFrames(n) { return Math.floor((n + SHIFT / 2) / SHIFT); }
export function fbank(wave) {
  if (!_win) initFbank();
  const n = wave.length, T = numFrames(n), out = new Float32Array(T * NBINS);
  const fr = new Float64Array(WIN), re = new Float64Array(NFFT), im = new Float64Array(NFFT);
  const EPS = 1.1920929e-7;
  for (let t = 0; t < T; t++) {
    const s0 = t * SHIFT + SHIFT / 2 - WIN / 2;
    let mean = 0;
    for (let i = 0; i < WIN; i++) {
      let idx = s0 + i;
      if (idx < 0) idx = -idx - 1;
      if (idx >= n) idx = 2 * n - 1 - idx;
      if (idx < 0) idx = 0; else if (idx >= n) idx = n - 1;
      fr[i] = wave[idx]; mean += fr[i];
    }
    mean /= WIN;
    re.fill(0); im.fill(0);
    let prev = fr[0] - mean;
    re[0] = prev * (1 - 0.97) * _win[0];
    for (let i = 1; i < WIN; i++) { const cur = fr[i] - mean; re[i] = (cur - 0.97 * prev) * _win[i]; prev = cur; }
    fft(re, im);
    for (let b = 0; b < NBINS; b++) {
      const { first, w } = _banks[b]; let e = 0;
      for (let i = 0; i < w.length; i++) { const k = first + i; e += (re[k] * re[k] + im[k] * im[k]) * w[i]; }
      out[t * NBINS + b] = Math.log(Math.max(e, EPS));
    }
  }
  return { data: out, frames: T };
}

// ---------- قراءة مخرجات النموذج (CTC) إلى كلمات مع أوقاتها ----------
// lp: Float32Array [T*V]. يرجع كلمات: {w, f0, f1} (f1 حصري).
export function greedyWords(lp, T, V) {
  const words = []; let cur = null, prev = -1;
  for (let t = 0; t < T; t++) {
    let best = 0, bv = -Infinity; const o = t * V;
    for (let v = 0; v < V; v++) if (lp[o + v] > bv) { bv = lp[o + v]; best = v; }
    if (best !== prev) {
      if (best === SEP) { if (cur) { words.push(cur); cur = null; } }
      else if (best !== BLANK) {
        if (!cur) cur = { w: '', f0: t, f1: t + 1 };
        cur.w += LETTERS[best - 1]; cur.f1 = t + 1;
      }
    } else if (best !== BLANK && best !== SEP && cur) cur.f1 = t + 1;
    prev = best;
  }
  if (cur) words.push(cur);
  return words;
}

// فرق اللوغاريتم لكل إطار بين أفضل مسار حر ومسار مفروض لكلمة معينة على مقطع [f0,f1).
// كل ما صغر الرقم، كل ما كان الصوت متوافق مع الكلمة المتوقعة.
export function forcedGap(lp, T, V, f0, f1, word) {
  f0 = Math.max(0, f0); f1 = Math.min(T, f1);
  const n = f1 - f0; if (n <= 0 || !word) return Infinity;
  const ids = []; for (const c of word) ids.push(LETTERS.indexOf(c) + 1);
  const S = ids.length * 2 + 1; // blank, l1, blank, l2 ... blank ؛ والفاصل ▁ يعامل كفراغ
  if (ids.length > n) return Infinity;
  let a = new Float64Array(S).fill(-Infinity), b = new Float64Array(S);
  let free = 0;
  const gap = (o) => Math.max(lp[o + BLANK], lp[o + SEP]);
  for (let t = 0; t < n; t++) {
    const o = (f0 + t) * V;
    let mx = -Infinity; for (let v = 0; v < V; v++) if (lp[o + v] > mx) mx = lp[o + v];
    free += mx;
    if (t === 0) { a[0] = gap(o); a[1] = lp[o + ids[0]]; continue; }
    for (let s = 0; s < S; s++) {
      let m = a[s];
      if (s > 0 && a[s - 1] > m) m = a[s - 1];
      if (s > 1 && (s & 1) && ids[s >> 1] !== ids[(s >> 1) - 1] && a[s - 2] > m) m = a[s - 2];
      b[s] = m === -Infinity ? -Infinity : m + ((s & 1) ? lp[o + ids[s >> 1]] : gap(o));
    }
    const tmp = a; a = b; b = tmp;
  }
  const forced = Math.max(a[S - 1], a[S - 2]);
  return (free - forced) / n;
}

// ---------- تشابه الكلمات ----------
export function lev(a, b) {
  if (a === b) return 0;
  let prev = new Array(b.length + 1); for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + (a[i - 1] !== b[j - 1] ? 1 : 0));
    prev = cur;
  }
  return prev[b.length];
}
const skel = (w) => w.replace(/[اء]/g, '') || w;
const allowed = (len) => (len <= 2 ? 0 : len <= 4 ? 1 : len <= 7 ? 2 : 3);
// هل الكلمة المسموعة h تطابق المتوقعة e (مع تسامح بسيط لأخطاء السمع الآلي)
export function wordMatch(h, e) {
  if (h === e) return true;
  const hs = skel(h), es = skel(e);
  if (hs === es) return true;
  return Math.min(lev(h, e), lev(hs, es) + 0) <= allowed(Math.max(e.length, 1)) && Math.abs(h.length - e.length) <= allowed(e.length);
}
export function strictMatch(h, e) { // مطابقة أقوى، للقفز للأمام أو الرجوع
  if (h === e || skel(h) === skel(e)) return true;
  return e.length >= 5 && lev(h, e) <= 1;
}

const PRE = new Set(['اعوذ', 'بالله', 'من', 'الشيطن', 'الشيطان', 'الرجيم', 'بسم', 'الله', 'الرحمن', 'الرحيم']);

// ---------- فهرس المصحف كاملاً: أين تُقرأ هذه الكلمات؟ ----------
// يُبنى مرة واحدة من data/quran.json. الموضع العام g = رقم الكلمة في المصحف كله.
export class QuranIndex {
  constructor(surahs, isMark) {
    this.w = []; this.loc = []; this.ay = new Map(); this.tri = new Map(); this.pg = surahs.map((su) => su.p);
    surahs.forEach((su, si) => su.a.forEach((txt, ai) => {
      const toks = [], idx = [];
      txt.split(' ').forEach((x, i) => { if (!isMark(x)) { toks.push(x); idx.push(i); } });
      this.ay.set((si + 1) + ':' + (ai + 1), this.w.length);
      buildFromTokens(toks, toks.map(() => ai + 1)).forEach((x) => { this.w.push(x.norm); this.loc.push([si + 1, ai + 1, idx[x.src], x.srcs.map((k) => idx[k])]); });
    }));
    /* مفاتيح البحث بهيكل الكلمة (بلا ألف ولا همزة): النموذج يكتب «وبالاخره» والمصحف «وبالءاخره»، والمطابقة المشدَّدة تعدّهما واحدة */
    this.k = this.w.map(skel);
    for (let g = 0; g + 2 < this.k.length; g++) { const k = this.k[g] + ' ' + this.k[g + 1] + ' ' + this.k[g + 2], a = this.tri.get(k); if (a) a.push(g); else this.tri.set(k, [g]); }
  }
  // الموضع العام لكلمة (سورة، آية، رقم الكلمة الخام في نص الآية)
  gOf(s, a, raw) {
    const g0 = this.ay.get(s + ':' + a); if (g0 == null) return -1;
    for (let g = g0; g < this.w.length && this.loc[g][0] === s && this.loc[g][1] === a; g++) if (this.loc[g][3].includes(raw)) return g;
    return g0;
  }
  page(g) { const l = this.loc[g]; return l ? this.pg[l[0] - 1][l[1] - 1] : 0; }
  // كم كلمة من tail توافق المصحف لو بدأت المحاذاة من g (قد يكون g سالباً: ما قبل أول المصحف لا يوافق)
  /* المطابقة هنا مشدَّدة (strictMatch): التسامح المقبول مع الكلمة المنتظَرة يُحدث تطابقات وهمية إذا بُحث به في المصحف كله */
  scoreAt(tail, g) { let sc = 0; for (let j = 0; j < tail.length; j++) { const x = this.w[g + j]; if (x != null && strictMatch(tail[j], x)) sc++; } return sc; }
  // لكل كلمة من tail: هل توافق المصحف في المحاذاة g
  flags(tail, g) { return tail.map((h, j) => { const x = this.w[g + j]; return x != null && strictMatch(h, x); }); }
  // tail: كلمات مسموعة متتالية. يعيد {score, best:[بدايات المحاذاة المتعادلة في أعلى تطابق]} أو null
  find(tail) {
    const n = tail.length, seen = new Set(), tk = tail.map(skel); let score = 0, best = [];
    for (let i = 0; i + 2 < n; i++) {
      const ps = this.tri.get(tk[i] + ' ' + tk[i + 1] + ' ' + tk[i + 2]); if (!ps) continue;
      for (const p of ps) {
        const g = p - i; if (seen.has(g)) continue; seen.add(g);
        const sc = this.scoreAt(tail, g);
        if (sc > score) { score = sc; best = [g]; } else if (sc === score) best.push(g);
      }
    }
    return best.length ? { score, best } : null;
  }
}

// ---------- المتتبع ----------
// الحالات لكل كلمة: null (ما وصلت) | ok | fixed (صححتها بعد خطأ) | sub (أبدلتها) | omit (نسيتها) | hint (تلميح)
//   | skip (لم تُسمع: تُركت بانتقال القارئة إلى موضع آخر، لا تُعدّ خطأً ولا تُعرض)
// المتتبع "يعاد تشغيله" على كل قراءة جديدة للنفَس الحالي من لقطة محفوظة عند بداية النفَس،
// فما يتأثر بتغيّر القراءة الجزئية بين لحظة ولحظة.
export class Tracker {
  constructor(words, opts = {}) {
    this.words = words;
    this.N = words.length;
    this.o = Object.assign({ gapOk: 1.2, hesitate: 5, hesitateAyah: 9, stableSec: 0.45, confirmSec: 0.6, lookahead: 4, lookback: 8 }, opts);
    this.marks = words.map(() => ({ st: null, said: [], hes: false, rep: false, t: null }));
    this.ptr = 0; this.replay = -1; this.lastProgress = null; this.started = false; this.done = false;
    this.carry = []; // كلمات مسموعة قبل الوقفة ولسه ما انحسمت
  }
  clone() {
    const t = Object.create(Tracker.prototype);
    Object.assign(t, this);
    t.marks = this.marks.map((m) => ({ st: m.st, said: m.said.slice(), hes: m.hes, rep: m.rep, t: m.t }));
    t.carry = this.carry.slice();
    return t;
  }
  E(i) { return i >= 0 && i < this.N ? this.words[i].norm : null; }
  _set(i, st, t) { const m = this.marks[i]; m.st = st; m.t = t; }
  _gapCheck(t) { // تردد: سكوت طويل قبل الكلمة الحالية
    if (!this.started || this.done || this.lastProgress == null) return;
    const lim = this.ptr > 0 && this.words[this.ptr - 1].last ? this.o.hesitateAyah : this.o.hesitate;
    if (t - this.lastProgress > lim) this.marks[this.ptr].hes = true;
  }
  _ok(h) {
    const i = this.ptr, m = this.marks[i], prev = m.st;
    this._gapCheck(h.t0);
    /* prev لا تكون موجودة إلا عند إعادة قراءة موضع سبق المرور عليه (رجوع بعيد): التلميح يبقى تلميحاً،
       والخطأ السابق يصير «صُحّح»، وما تُرك بانتقال يُحسب صحيحاً الآن */
    this._set(i, prev === 'hint' || prev === 'man' ? prev : (m.said.length || prev === 'omit' || prev === 'sub' || prev === 'fixed') ? 'fixed' : 'ok', h.t1);
    this.ptr++; this.replay = -1; this.lastProgress = h.t1; this.started = true; this.okT = h.t1;
    if (this.ptr >= this.N) this.done = true;
  }
  hint(t, st) { // st: hint (تلميح) أو man (تقديم يدوي بدون احتساب)
    if (this.done) return;
    this._set(this.ptr, st || 'hint', t);
    this.ptr++; this.replay = -1; this.lastProgress = t; this.started = true; this.okT = t;
    if (this.ptr >= this.N) this.done = true;
  }

  // list: [{w, t0, t1, f0, f1, stable, old}] مرتبة بالوقت. hints: أوقات التلميحات. ctx: {lp,T,V, now, flush}
  // يرجع عدد الكلمات اللي انحسمت من القائمة.
  process(list, hints, ctx) {
    const o = this.o; let hi = 0, k = 0;
    let lastF = 0; // آخر إطار صوتي انحسم في هذه القراءة (لفحص ما بين الكلمات)
    const okF = (h) => { if (!h.old && h.f1 != null) lastF = h.f1; };
    hints = hints || [];
    for (; k < list.length && !this.done; k++) {
      const h = list[k], next = list[k + 1];
      if (this.mute != null && !h.old && h.t1 <= this.mute + 0.08) continue; // بقايا صوت ما قبل الانتقال
      while (hi < hints.length && hints[hi].t <= h.t1 - 0.2) { this.hint(hints[hi].t, hints[hi].st); hi++; }
      if (this.done) break;
      const e = this.E(this.ptr), e2 = this.E(this.ptr + 1);
      const stable = h.old || h.stable || ctx.flush;
      const la = this.started ? o.lookahead : Math.max(o.lookahead, 6);

      // المسموع يطابق حرفياً كلمة قريبة قدام وما يطابق الحالية إلا تقريباً (مثل «ولم» و«لم»): نفحص القفز أولاً
      let ahead = false;
      if (h.w !== e && skel(h.w) !== skel(e)) for (let j = this.ptr + 1; j <= Math.min(this.N - 1, this.ptr + la); j++) if (this.E(j) === h.w) { ahead = true; break; }
      // 1) الكلمة المتوقعة (تنقبل فوراً)
      /* أثناء النطق: الكلمة الأخيرة المسموعة قد تكون نصف كلمة («الرحـ») والمطابقة متسامحة، فلا نُظهرها حتى تكتمل حرفياً أو تثبت.
         (لا يمس الحكم النهائي: فيه كل الكلمات ثابتة) */
      const whole = (w) => w === e || skel(w) === skel(e);
      if (!ahead && wordMatch(h.w, e)) { if (!stable && !whole(h.w)) break; this._ok(h); okF(h); continue; }
      // كلمتين مسموعة = كلمة واحدة متوقعة، أو العكس
      if (next && e.length >= 4 && wordMatch(h.w + next.w, e) && !wordMatch(next.w, e2 || '')) { if (!(stable && (next.old || next.stable || ctx.flush)) && !whole(h.w + next.w)) break; this._ok({ ...h, t1: next.t1 }); okF(next); k++; continue; }
      if (e2 && stable && e.length + e2.length >= 5 && lev(h.w, e + e2) <= 1) { this._ok(h); if (!this.done) this._ok(h); okF(h); continue; }
      if (!stable) break; // الكلمة لسه تتغير، ننتظر

      // 2) تكملة إعادة (رجعت كم كلمة ورا وتعيد)
      if (this.replay >= 0 && this.replay < this.ptr && wordMatch(h.w, this.E(this.replay))) { this.replay++; this.lastProgress = h.t1; okF(h); continue; }

      // 3) قبل ما نحكم بخطأ: هل الصوت نفسه متوافق مع الكلمة المتوقعة؟
      if (ctx.lp && !h.old && !ahead) {
        const g = forcedGap(ctx.lp, ctx.T, ctx.V, h.f0 - 1, h.f1 + 1, e);
        if (g <= o.gapOk * (e.length <= 2 ? 0.6 : 1)) { this._ok(h); okF(h); continue; }
      }

      // 5) قفزت كلمة أو أكثر؟ (لازم كلمتين ورا بعض يتطابقون)
      let jumped = false;
      for (let j = this.ptr + 1; j <= Math.min(this.N - 1, this.ptr + la); j++) {
        if (!strictMatch(h.w, this.E(j))) continue;
        const lastWord = j === this.N - 1;
        /* سُمعت كلمة خاطئة مكان الحالية ثم جاءت التي بعدها مباشرة بالضبط: الخطأ محسوم، نكمل معها دون انتظار كلمة ثانية */
        const quick = j === this.ptr + 1 && this.marks[this.ptr].said.length > 0;
        if (!lastWord && !next && !quick) { jumped = 'wait'; break; }
        if (quick || (lastWord ? (ctx.flush || ctx.now - h.t1 > 1.5) : wordMatch(next.w, this.E(j + 1)))) {
          this._gapCheck(h.t0);
          /* قبل الحكم بالنقص: هل الصوت بين آخر كلمة محسومة وهذه الكلمة يوافق الكلمات «الناقصة»؟
             (النموذج قد يخطئ قراءتها في النفَس الطويل وهي مقروءة فعلاً) */
          let present = false;
          if (ctx.lp && !h.old && h.f0 != null && h.f0 - lastF >= 2) {
            let skipped = ''; for (let s = this.ptr; s < j; s++) skipped += this.E(s);
            present = forcedGap(ctx.lp, ctx.T, ctx.V, lastF, h.f0, skipped) <= o.gapOk;
          }
          for (let s = this.ptr; s < j; s++) this._set(s, present ? (this.marks[s].said.length ? 'fixed' : 'ok') : (this.marks[s].said.length ? 'sub' : 'omit'), h.t0);
          this.ptr = j; this._ok(h); okF(h); jumped = true; break;
        }
      }
      if (jumped === 'wait') { if (!this.started || ctx.now - h.t1 < (ahead ? 1.2 : 4)) break; jumped = false; }
      if (jumped) continue;
      if (ahead && wordMatch(h.w, e)) { this._ok(h); okF(h); continue; }

      // استعاذة قبل البداية
      if (!this.started && PRE.has(h.w)) continue;

      // 6) رجعت ورا تعيد؟
      let back = -1;
      for (let j = this.ptr - 1; j >= Math.max(0, this.ptr - o.lookback); j--) {
        if (strictMatch(h.w, this.E(j))) { back = j; break; }
      }
      if (back >= 0) {
        this.replay = back + 1; this.lastProgress = h.t1;
        if (this.marks[back].st !== 'hint' && this.marks[back].st !== 'man' && this.ptr - back > 1) this.marks[this.ptr].rep = true;
        continue;
      }

      // 7) كلمة غلط (أي صوت قبل أول كلمة صحيحة ما ينحسب: نحنحة، بسملة، كلام جانبي)
      if (h.w.length >= 2 && this.started) {
        const m = this.marks[this.ptr];
        this._gapCheck(h.t0);
        if (m.said[m.said.length - 1] !== h.w && m.said.length < 4) m.said.push(h.w);
        this.started = true; this.lastProgress = h.t1;
      }
    }
    while (hi < hints.length && !this.done) { this.hint(hints[hi].t, hints[hi].st); hi++; }
    if (k >= list.length) this._gapCheck(ctx.now);
    return k;
  }

  // lo..hi: مدى الكلمات الداخلة في التقرير (كله افتراضاً). ما لم يُقرأ داخل المدى يُحسب ناقصاً من الدرجة
  report(lo = 0, hi = this.N) {
    const r = { words: hi - lo, reached: 0, ok: 0, man: 0, omit: 0, sub: 0, fixed: 0, hint: 0, skip: 0, hes: 0, rep: 0, notes: [] };
    let none = 0;
    for (let i = lo; i < hi; i++) {
      const m = this.marks[i], w = this.words[i];
      if (m.st) { r[m.st]++; if (m.st !== 'skip') r.reached++; } else none++;
      if (m.hes) r.hes++;
      if (m.rep) r.rep++;
      const where = { i, ayah: w.ayah, word: w.disp };
      if (m.st === 'omit') r.notes.push({ ...where, kind: 'omit' });
      else if (m.st === 'sub') r.notes.push({ ...where, kind: 'sub', said: m.said.slice() });
      else if (m.st === 'fixed') r.notes.push({ ...where, kind: 'fixed', said: m.said.slice() });
      else if (m.st === 'hint') r.notes.push({ ...where, kind: 'hint', said: m.said.slice() });
      else if (m.st === 'skip') r.notes.push({ ...where, kind: 'skip' });
      if (m.hes && m.st !== 'hint') r.notes.push({ ...where, kind: 'hes' });
    }
    const lost = r.omit + r.sub + r.hint + 0.5 * r.fixed + 0.25 * r.hes + r.skip + none;
    r.score = Math.max(0, Math.round(100 * (1 - lost / Math.max(1, hi - lo))));
    return r;
  }
}

// ---------- إعادة ترميز الصوت إلى 16 كيلو ----------
export class Resampler {
  constructor(inRate) { this.ratio = inRate / SR; this.pos = 0; this.tail = new Float32Array(0); this.inRate = inRate; }
  push(chunk) {
    if (this.inRate === SR) return chunk;
    const buf = new Float32Array(this.tail.length + chunk.length); buf.set(this.tail); buf.set(chunk, this.tail.length);
    const r = this.ratio, half = Math.max(1, Math.floor(r / 2));
    const out = [];
    let p = this.pos;
    while (p + r + half < buf.length) {
      const c = Math.floor(p); let s = 0, n = 0;
      for (let i = Math.max(0, c - half); i <= c + half && i < buf.length; i++) { s += buf[i]; n++; }
      out.push(s / n); p += r;
    }
    const keep = Math.max(0, Math.floor(p) - half);
    this.tail = buf.slice(keep); this.pos = p - keep;
    return Float32Array.from(out);
  }
}

// ---------- الجلسة: تجمع الصوت وتشغل النموذج على "النفَس" الحالي ----------
// النموذج متدرب على مقاطع تبدأ بسكوت وفيها جملة كاملة، فنقطع الصوت عند الوقفات (السكتات)
// ونعيد قراءة النفَس الحالي كل ما زاد الصوت.
const VF = 320; // إطار كشف الصوت: 20 مللي ثانية
const LIVE_SEC = 7, LIVE_EDGE = 1.2; // نافذة القراءة الحية وهامش التداخل (ثوانٍ)
export class FollowSession {
  // infer(feats Float32Array, frames) => Promise<{lp, T, V}>
  constructor(words, infer, opts = {}) {
    this.base0 = new Tracker(words, opts.tracker); // اللقطة عند بداية النفَس
    this.tr = this.base0.clone();                  // الحالة المعروضة
    /* المدى المضمون في التقرير: المقطع الذي اختارته القارئة يُحسب كله. أما المقطع الذي حُدّد تلقائياً (free)
       أو أُلحق لاحقاً فلا يُحسب منه إلا ما قُرئ فعلاً */
    this.cLo = opts.free ? words.length : 0; this.cHi = opts.free ? 0 : words.length; this.free = !!opts.free;
    this.log = []; this.jumps = 0; // log: ما سُمع في المقاطع المثبَّتة (لمعرفة أين تقرأ)
    this.infer = infer;
    this.maxSec = opts.maxSec || 16; this.pauseSec = opts.pauseSec || 0.45;
    this.buf = new Float32Array(SR * 40); this.len = 0; this.base = 0; // base: رقم أول عينة في المخزن
    this.anchor = 0; // عينة بداية النفَس الحالي (مطلقة)
    this.vad = []; this.vAcc = 0; this.vN = 0; this.floor = 0.002; this.level = 0;
    this.busy = false; this.lastRun = 0; this.ms = 0; this.hyps = []; this.hints = []; this.lastCtx = null; this.skip = null; this.merged = [];
    this.trail = []; // أثر القراءات الحية الأخيرة كما سُمعت: [كلمة، بدايتها، نهايتها] لكل قراءة (انظر sawBefore)
  }
  get total() { return this.base + this.len; }
  get now() { return this.total / SR; }
  push(pcm) {
    if (this.len + pcm.length > this.buf.length) {
      const keep = Math.min(this.len, Math.max(SR * 2, this.total - this.anchor + SR));
      this.buf.copyWithin(0, this.len - keep, this.len); this.base += this.len - keep; this.len = keep;
      if (this.len + pcm.length > this.buf.length) { const nb = new Float32Array(Math.max(this.buf.length * 2, this.len + pcm.length + SR)); nb.set(this.buf.subarray(0, this.len)); this.buf = nb; } // جهاز بطيء تراكم عليه الصوت: نكبّر المخزن بدل أن نفقده
    }
    this.buf.set(pcm, this.len); this.len += pcm.length;
    for (let i = 0; i < pcm.length; i++) {
      this.vAcc += pcm[i] * pcm[i];
      if (++this.vN === VF) {
        const rms = Math.sqrt(this.vAcc / VF); this.vAcc = 0; this.vN = 0; this.level = rms;
        // أرضية الضجيج: تنزل بسرعة وتطلع ببطء
        this.floor = rms < this.floor ? this.floor * 0.9 + rms * 0.1 : this.floor * 1.002 + 1e-7;
        this.peak = Math.max(rms, (this.peak || 0) * 0.9985);
        this.vad.push(rms > Math.max(this.floor * 3.2, 0.004, this.peak * 0.16) ? 1 : 0);
      }
    }
  }
  hint(st, n) { for (let i = 0; i < (n || 1); i++) this.hints.push({ t: this.now, st: st || 'hint' }); this._replay(); }
  // آخر وقفة [بدايتها، نهايتها) بالعينات داخل المدى
  _lastPause(from, to) {
    const need = Math.round(this.pauseSec * SR / VF);
    const end = Math.min(this.vad.length, Math.floor(to / VF)) - 1, lo = Math.max(0, Math.floor(from / VF));
    let run = 0, runEnd = -1;
    for (let i = end; i >= lo; i--) {
      if (!this.vad[i]) { if (run === 0) runEnd = i + 1; run++; }
      else { if (run >= need) return [(i + 1) * VF, runEnd * VF]; run = 0; }
    }
    if (run >= need) return [lo * VF, runEnd * VF];
    return null;
  }
  _hasSpeech(from, to) {
    let c = 0; for (let i = Math.floor(from / VF); i < Math.min(this.vad.length, Math.ceil(to / VF)); i++) c += this.vad[i];
    return c >= 4;
  }
  _replay(flush) {
    const t = this.base0.clone();
    /* «الآن» = آخر ما قرأه النموذج من الصوت، لا آخر ما وصل من المايك */
    const ctx = Object.assign({}, this.lastCtx || { lp: null }, { now: this.lastCtx && !flush ? Math.min(this.now, this.lastCtx.winEnd) : this.now, flush: !!flush });
    const list = t.carry.map((h) => ({ ...h, old: true })).concat(this.hyps);
    const used = t.process(list, this.hints, ctx);
    this.tr = t; this._used = used; this._list = list;
    return t;
  }
  /* ====== التثبيت الحتمي ======
     الحكم المثبَّت (base0) لا يعتمد على سرعة الجهاز ولا على توقيت القراءات الحية:
     حدود المقاطع تُحدَّد من الصوت وحده (الوقفات بالترتيب)، وكل مقطع يُقرأ مرة واحدة بحدوده نفسها ثم يُحسم.
     القراءة الحية بين ذلك للعرض فقط. */
  _wrongs(t) { let n = 0; for (let i = 0; i < t.N; i++) { const m = t.marks[i]; n += m.said.length + (m.st === 'omit' || m.st === 'sub' ? 1 : 0) + (m.rep ? 1 : 0); } return n; }
  // أول وقفة (سكوت ≥ pauseSec) بعد كلام، ابتداءً من عينة from. ترجع {p0, len, ended} بالعينات أو null
  _nextPause(from, upto) {
    const need = Math.round(this.pauseSec * SR / VF), hi = Math.min(this.vad.length, Math.floor(upto / VF));
    let i = Math.max(0, Math.ceil(from / VF)), seen = false;
    for (; i < hi; i++) {
      if (this.vad[i]) { seen = true; continue; }
      if (!seen) continue;
      let k = i; while (k < hi && !this.vad[k]) k++;
      if (k - i >= need) return { p0: i * VF, len: (k - i) * VF, ended: k < hi };
      i = k - 1;
    }
    return null;
  }
  // أطول سكتة قصيرة (≥ ٠٫١٢ث) في المدى: ترجع منتصفها أو 0
  _bestGap(from, to) {
    const lo = Math.max(0, Math.floor(from / VF)), hi = Math.min(this.vad.length, Math.floor(to / VF));
    let best = 0, at = 0, run = 0;
    for (let i = lo; i <= hi; i++) {
      if (i < hi && !this.vad[i]) { run++; continue; }
      if (run >= 6 && run > best) { best = run; at = Math.floor((i - run / 2) * VF); }
      run = 0;
    }
    return at;
  }
  async _decode(fromAbs, toAbs) {
    const start = Math.max(0, fromAbs - this.base), end = Math.min(this.len, toAbs - this.base), n = end - start;
    const winStart = (this.base + start) / SR, winEnd = (this.base + end) / SR;
    if (n < SR * 0.3 || !this._hasSpeech(this.base + start, this.base + end)) return { hyps: [], ctx: { lp: null, winStart, winEnd } };
    const { data, frames } = fbank(this.buf.subarray(start, end));
    const { lp, T, V } = await this.infer(data, frames);
    const scale = (n / SR) / T;
    const hyps = greedyWords(lp, T, V).map((w) => ({ w: w.w, f0: w.f0, f1: w.f1, t0: winStart + w.f0 * scale, t1: winStart + w.f1 * scale }));
    return { hyps, ctx: { lp, T, V, winStart, winEnd } };
  }
  // يقرأ المقطع [anchor, cut) بحدوده ويحسمه. clean = لم يظهر فيه خطأ ولا كلمة معلّقة
  async _close(cut) {
    const cs = cut / SR, { hyps, ctx } = await this._decode(this.anchor, cut);
    const t = this.base0.clone();
    const list = t.carry.map((h) => ({ ...h, old: true })).concat(hyps);
    const used = t.process(list, this.hints.filter((x) => x.t <= cs), Object.assign({}, ctx, { now: cs, flush: true }));
    t.carry = list.slice(used).map((h) => ({ w: h.w, t0: h.t0, t1: h.t1 }));
    if (t.done) t.carry = []; // بعد إتمام المقطع نبقى نسمع (قد تكمل القراءة بعده)، ولا يتراكم شيء
    this._lh = hyps;
    return { t, clean: this._wrongs(t) === this._wrongs(this.base0) && !t.carry.length };
  }
  _apply(t, cut, end) {
    const cs = cut / SR, es = (end || cut) / SR;
    this.base0 = t; this.anchor = cut; this.skip = cut; this.merged = [];
    if (this._lh) { for (const h of this._lh) this.log.push({ w: h.w, t0: h.t0, t1: h.t1 }); if (this.log.length > 80) this.log.splice(0, this.log.length - 80); this._lh = null; }
    this.hints = this.hints.filter((x) => x.t > es);
    this.hyps = this.hyps.filter((h) => h.t0 >= cs - 0.05); this.seen = this.hyps; this.lastCtx = null;
  }
  // خطوة تثبيت واحدة. ترجع true إذا تقدّم شيء (ثُبّت مقطع أو دُمجت وقفة)، false إذا لا جديد أو ننتظر
  async _step(final) {
    const total = this.total;
    if (this.skip == null || this.skip < this.anchor) { this.skip = this.anchor; this.merged = []; }
    // سكوت طويل في أول المقطع: نقدّم البداية إلى ما قبل أول كلام بقليل
    if (this.skip === this.anchor) {
      let f = Math.ceil(this.anchor / VF); const hi = this.vad.length;
      while (f < hi && !this.vad[f]) f++;
      if (f < hi && f * VF - this.anchor > 0.4 * SR) { this.anchor = this.skip = f * VF - Math.floor(0.3 * SR); this.lastCtx = null; }
      else if (f >= hi && !final) return false;
    }
    const limit = this.anchor + this.maxSec * SR;
    const p = this._nextPause(this.skip, total);
    if (p && p.p0 <= limit) {
      const long = p.len >= SR;
      if (!(long || p.ended || final)) return false;   // ننتظر حتى يُعرف طول الوقفة (ثانية على الأكثر) ليكون القطع واحداً على كل الأجهزة
      /* نقرأ المقطع مع سكوت الوقفة كله (حتى ثانية): النموذج يُخرج آخر كلمة متأخراً قليلاً فيحتاج سكوتاً بعدها.
         والمقطع التالي يبدأ قبل نهاية ذلك السكوت بـ٠٫٣ث */
      const end = p.p0 + Math.min(p.len, SR), cut = end - Math.floor(0.3 * SR);
      const c = await this._close(end);
      if (c.clean || long) { this._apply(c.t, cut, end); return true; }
      this.merged.push([end, cut]); this.skip = p.p0 + p.len;  // وقفة قصيرة غير نظيفة (قد تكون وسط كلمة): ندمجها مع ما بعدها
      return true;
    }
    // لا وقفة صالحة داخل الحد الأقصى للمقطع
    if (total > limit + SR || (final && total > limit)) {
      const m = this.merged.length ? this.merged[this.merged.length - 1] : null, g = m ? 0 : (this._bestGap(this.anchor + 2.5 * SR, limit) || limit);
      const c = await this._close(m ? m[0] : g); this._apply(c.t, m ? m[1] : g, m ? m[0] : g); return true;
    }
    if (final && total - this.anchor > 0) { const c = await this._close(total); this._apply(c.t, total); this.base0.carry = []; return false; }
    return false;
  }
  async tick(force) {
    if (this.busy) return null;
    if (!force && this.total - this.lastRun < SR * 0.3) return null;
    this.busy = true;
    try {
      const t0 = Date.now();
      if (force) { // نهاية التسجيل: نحسم كل ما بقي
        for (let g = 0; g < 400 && !this.base0.done && await this._step(true); g++);
        this.hyps = []; this.lastCtx = null; this._replay(true);
        this.ms = Date.now() - t0; return this.tr;
      }
      for (let g = 0; g < 2 && await this._step(false); g++);
      // قراءة حية للعرض: من بداية المقطع الحالي إلى الآن
      const total = this.total; this.lastRun = total;
      let sf = 0; for (let i = this.vad.length - 1; i >= 0 && !this.vad[i]; i--) sf++;
      const silentFor = sf * VF / SR;
      if (total - this.anchor >= SR * 0.3 && this._hasSpeech(this.anchor, total)) {
        /* العرض الحي يقرأ آخر LIVE_SEC ثوانٍ فقط، وما قبلها يبقى كما قُرئ في المرات السابقة (كان ثابتاً).
           في النفَس الطويل كانت كل قراءة تعيد المقطع كله (حتى ١٦ث) فيتأخر الجوال ويتجمّد العرض.
           الحكم النهائي لا يتغير: المقطع يُقرأ كاملاً بحدوده عند إغلاقه (_close) */
        const from = Math.max(this.anchor, total - LIVE_SEC * SR), cut = from > this.anchor ? from / SR + LIVE_EDGE : -1;
        const dec = await this._decode(from, total), ctx = dec.ctx;
        const hyps = cut < 0 ? dec.hyps : (this.seen || []).filter((h) => h.t0 < cut && h.t0 >= this.anchor / SR - 0.05).concat(dec.hyps.filter((h) => h.t0 >= cut));
        const prev = this.seen || [], conf = this.base0.o.confirmSec, stab = this.base0.o.stableSec, winEnd = ctx.winEnd;
        hyps.forEach((h, i) => {
          const q = prev.find((x) => x.w === h.w && Math.abs(x.t0 - h.t0) < 0.25);
          h.since = q ? q.since : winEnd;
          h.stable = winEnd - h.since >= conf && (i < hyps.length - 1 || silentFor >= stab);
        });
        this.seen = hyps; this.hyps = hyps; this.lastCtx = ctx.lp ? ctx : null;
        if (cut < 0 && dec.hyps.length) { this.trail.push(dec.hyps.map((h) => [h.w, h.t0, h.t1])); if (this.trail.length > 30) this.trail.shift(); }
      } else if (this.lastCtx == null) this.hyps = [];
      this._replay();
      this.ms = Date.now() - t0;
      return this.tr;
    } finally { this.busy = false; }
  }
  /* ---- الانتقال والإلحاق ---- */
  /* انتقال داخل المقطع إلى الكلمة j (قرأت من موضع بعيد عن موضع المتابعة):
     ما بين الموضعين يصير «لم تُسمع» (skip) لا خطأً، والرجوع للخلف إعادة تُقيَّم من جديد */
  jumpTo(j, tSec, heard = []) {
    const b = this.tr.clone(), p0 = b.ptr;
    if (p0 < b.N) { b.marks[p0].said = []; b.marks[p0].hes = false; }
    for (let s = p0; s < j; s++) if (!b.marks[s].st) b._set(s, 'skip', tSec);
    b.ptr = j; b.replay = -1; b.carry = []; b.started = false; b.lastProgress = tSec; b.okT = tSec; b.done = false; b.mute = tSec;
    /* heard: كلمات من الموضع الجديد سُمعت قبل tSec وخرج صوتها من المخزن: الموافِقة منها تُقبل، وغيرها «لم تُسمع» */
    for (const ok of heard) {
      if (b.ptr >= b.N) break;
      if (ok) b._ok({ t0: tSec, t1: tSec }); else { if (!b.marks[b.ptr].st) b._set(b.ptr, 'skip', tSec); b.ptr++; }
    }
    if (b.ptr >= b.N) b.done = true;
    /* السماع يكمل من أول النفَس الحالي (حدّ طبيعي قبله سكوت) إن كان الانتقال في أثنائه، لا من منتصف الكلام:
       النموذج يُسقط أول كلمة أو اثنتين إذا بدأ صوته من وسط جملة، فكانت الكلمة التالية للانتقال تُحسب ناقصة وهي مقروءة.
       وما قبل tSec من هذا النفَس لا يُعاد حسابه (mute) */
    const cut = Math.min(this.anchor, Math.max(this.base, Math.floor(tSec * SR) - Math.floor(0.3 * SR)));
    this.base0 = b; this.anchor = cut; this.skip = cut; this.merged = []; this._lh = null;
    this.log = this.log.filter((h) => h.t0 < tSec - 0.05);
    this.hyps = []; this.seen = []; this.lastCtx = null; this.hints = this.hints.filter((x) => x.t > tSec);
    this.jumps++; this.lastRun = 0;
    this._replay();
  }
  /* إلحاق كلمات بآخر المقطع (أكملت القراءة بعد نهايته) */
  extend(more) {
    const b = this.base0, W = b.words.concat(more);
    b.words = W; b.N = W.length; b.done = b.ptr >= b.N;
    while (b.marks.length < b.N) b.marks.push({ st: null, said: [], hes: false, rep: false, t: null });
    this._replay();
  }
  // الصوت المخزَّن من الثانية tSec إلى الآن (لإكمال الاستماع في جلسة جديدة دون فقدان ما قيل)
  audioFrom(tSec) {
    const a = Math.max(0, Math.floor(tSec * SR) - this.base);
    return this.buf.slice(Math.min(a, this.len), this.len);
  }
  /* هل سمعت القراءة الحية الكلمة pre قبل الكلمة word مباشرةً (word تبدأ عند الثانية t0 تقريباً)؟
     منفصلةً («يس» ثم «والقرءان») أو ملتصقةً بها («يسوالقرءان»). need: في كم قراءة على الأقل. تعيد وقت بداية pre أو null.
     النموذج يسمع فواتح السور (الحروف المقطّعة) في أول النفَس ثم يُسقطها من قراءته إذا طال الكلام بعدها،
     فلا تبقى في آخر قراءة؛ وهذا الأثر يحفظ أنها سُمعت */
  sawBefore(pre, word, t0, need = 1) {
    let n = 0, at = null;
    for (const L of this.trail) {
      for (let i = 0; i < L.length; i++) {
        const [w, a, b] = L[i];
        const glued = w.length > pre.length && w.startsWith(pre) && a < t0 && b > t0 && strictMatch(w.slice(pre.length), word);
        const apart = i > 0 && L[i - 1][0] === pre && Math.abs(a - t0) <= 0.5 && strictMatch(w, word);
        if (!glued && !apart) continue;
        const s = glued ? a : L[i - 1][1]; n++; if (at == null || s < at) at = s;
        break;
      }
    }
    return n >= need ? at : null;
  }
  // كل ما سُمع منذ بداية الجلسة أو آخر انتقال: المثبَّت ثم الثابت من القراءة الحية
  heard() { return this.log.concat(this.hyps.filter((h) => h.stable && h.t0 >= this.anchor / SR - 0.05)); }
  // مدى التقرير [lo, hi): المضمون + ما قُرئ فعلاً
  span(t = this.tr) {
    let first = -1, last = -1;
    for (let i = 0; i < t.N; i++) { const st = t.marks[i].st; if (st && st !== 'skip') { if (first < 0) first = i; last = i; } }
    let lo = this.cLo, hi = this.cHi;
    if (first >= 0) { lo = Math.min(lo, first); hi = Math.max(hi, last + 1); }
    return lo < hi ? [lo, hi] : [0, 0];
  }
  finalReport() {
    const t = this.tr, [lo, hi] = this.span(t), r = t.report(lo, hi);
    r.lo = lo; r.hi = hi; r.total = t.N;
    if (hi > lo) { r.a0 = t.words[lo].ayah; r.a1 = t.words[hi - 1].ayah; }
    return r;
  }
  /* ما يُعرض حياً: التقدّم من القراءة الحية، أما علامات الخطأ فلا تظهر إلا بعد تثبيتها (لا إنذار عابر ثم يختفي) */
  view() {
    const b = this.base0.marks;
    return this.tr.marks.map((m, i) => { const firm = b[i].st === m.st; const st = (m.st === 'omit' || m.st === 'sub') && !firm ? 'pend' : (m.st === 'fixed' && !firm ? 'ok' : m.st); return [st, m.said, i === this.tr.ptr ? m.hes : (m.hes && b[i].hes), m.rep && b[i].rep]; });
  }
}
