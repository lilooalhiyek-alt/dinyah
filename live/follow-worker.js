// يشغل نموذج التعرف على التلاوة على جهاز المستخدمة نفسه (بدون سيرفر) ويرسل حالة المتابعة للصفحة.
import * as ort from './vendor/ort.wasm.bundle.min.mjs';
import { FollowSession, Resampler, buildWords, buildFromTokens, QuranIndex, strictMatch, SR } from './follow-core.js?v=15';

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL('./vendor/', import.meta.url).href;

let model = null, sess = null, rs = null, timer = null, gen = 0, sid = 0;

/* ---- «أين تقرأ؟»: إذا سُمعت كلمات لا توافق موضع المتابعة نبحث عنها في المصحف كله ---- */
let QI = null, sessG = null, gToSess = null, hold = 0, locating = null, viewP = 0;
const PRE = new Set(['اعوذ', 'بالله', 'من', 'الشيطن', 'الشيطان', 'الرجيم', 'بسم', 'الله', 'الرحمن', 'الرحيم']);
const isMark = (x) => /^[ۖ-ۜ۞۩]+$/.test(x);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function loadIndex() {
  fetch(new URL('../data/quran.json', import.meta.url).href).then((r) => r.json()).then((q) => { QI = new QuranIndex(q.surahs, isMark); if (sess) mapSession(); }).catch(() => {});
}
function mapSession() { // موضع كل كلمة من كلمات الجلسة في المصحف
  sessG = null; gToSess = null;
  const meta = sess && sess._meta;
  if (!QI || !meta || !meta.s || !meta.raws) return;
  sessG = sess.base0.words.map((x) => (x.ayah > 0 ? QI.gOf(meta.s, x.ayah, meta.raws[x.src]) : -1));
  gToSess = new Map(); sessG.forEach((g, k) => { if (g >= 0 && !gToSess.has(g)) gToSess.set(g, k); });
}
/* ---- فواتح السور (الحروف المقطّعة: «الم»، «يس»، «حم»…) ----
   النموذج يسمع الفاتحة في أول النفَس ثم يُسقطها من قراءته إذا طال الكلام بعدها، فلا تكون ضمن ما «سُمع» ساعة تحديد الموضع،
   فكانت تبقى «لم تُسمع» ولا تظهر. إذا بدأ الموضع الجديد بعد الفاتحة مباشرة، وكانت القراءة الحية قد سمعتها قبل أول كلمة منه
   (منفصلة أو ملتصقة بها)، دخلت معه مقروءةً. وإن لم تُسمع بقيت كما هي: لا تُحسب للقارئة ولا عليها.
   x: {g, heard, t0} كما يعيدها from. prev: الكلمة المسموعة قبل أول كلمة معتمدة (إن وافقت موضعها قبلها مباشرة). tFirst: بداية أول كلمة معتمدة */
const MUQ = new Set([2, 3, 7, 10, 11, 12, 13, 14, 15, 19, 20, 26, 27, 28, 29, 30, 31, 32, 36, 38, 40, 41, 42, 43, 44, 45, 46, 50, 68]);
function opening(x, prev, tFirst, inside) {
  const s = QI.loc[x.g][0]; if (!MUQ.has(s)) return x;
  const g1 = QI.ay.get(s + ':1'), n = s === 42 ? 2 : 1; // الشورى فاتحتها آيتان: «حم» ثم «عسق»
  const can = (g) => !inside || gToSess.has(g);
  let g = x.g, t = tFirst, add = 0;
  /* «يسوالقرءان» كلمة واحدة في المسموع نفسه: الفاتحة والكلمة التي بعدها معاً */
  if (prev && g - g1 >= 2 && g - g1 <= n + 1 && can(g - 1) && can(g - 2)) {
    const pre = QI.w[g - 2];
    if (prev.w.length > pre.length && prev.w.startsWith(pre) && strictMatch(prev.w.slice(pre.length), QI.w[g - 1])) { g -= 2; add = 2; t = prev.t0; }
  }
  while (g > g1 && g - g1 <= n && can(g - 1)) {
    const pre = QI.w[g - 1], at = sess.sawBefore(pre, QI.w[g], t, pre.length < 2 ? 2 : 1); // الحرف الواحد («ص»، «ق»، «ن») يحتاج قراءتين
    if (at == null) break;
    g--; add++; t = at;
  }
  return add ? { g, heard: new Array(add).fill(true).concat(x.heard), t0: x.t0 } : x;
}
function maybeLocate() {
  if (!sess || !QI || !sessG || !sess.tr) return;
  const now = Date.now(); if (now < hold) return;
  if (locating && now - locating.at > 6000) locating = null;
  if (locating) return;
  const tr = sess.tr, N = tr.N, cur = tr.ptr;
  /* كل ما سُمع مؤخراً (لا ما بعد آخر كلمة قُبلت فقط): المتتبع قد يقبل كلمة من موضع آخر بالتسامح فيُخفي الانتقال */
  const all = sess.heard();
  if (all.length < 3) return;
  const gCur = cur < N ? sessG[cur] : (N ? sessG[N - 1] + 1 : -1), gLast = N ? sessG[N - 1] : -1;
  const la = tr.started ? 4 : 6;
  for (let L = Math.min(10, all.length); L >= 3; L--) {
    const part = all.slice(-L), ws = part.map((h) => h.w);
    if (ws.join('').length < 12) return;
    const f = QI.find(ws);
    if (!f || f.score < Math.max(4, L - 1)) {
      /* ثلاث كلمات متتالية تطابق بالضبط موضعاً واحداً فقط في المصحف (١٣ حرفاً فأكثر): دليل كافٍ وأسرع */
      if (!(f && L <= 4 && f.score === L && f.best.length === 1 && ws.join('').length >= 13)) continue;
    }
    /* موضع المتابعة نفسه يفسّر ما سُمع بالقدر نفسه تقريباً: نبقى (خطأ سمع في كلمة أو كلمتين لا يستدعي الانتقال).
       نعدّ فقط كلمات المقطع نفسه: ما بعد نهايته إكمالٌ يُلحق، لا موضعٌ نبقى عليه */
    if (gCur >= 0) {
      const g0 = sessG[0], inP = (g, j) => g + j >= g0 && g + j <= gLast;
      let near = 0;
      for (let g = gCur - 8 - L; g <= gCur + la; g++) { let sc = 0; for (let j = 0; j < L; j++) if (inP(g, j) && QI.w[g + j] != null && strictMatch(ws[j], QI.w[g + j])) sc++; near = Math.max(near, sc); }
      if (near >= f.score - 1) return;
    }
    let g = f.best[0];
    if (f.best.length > 1) { // عبارة متكررة في المصحف: لا ننتقل إلا إذا تعيّن موضع واحد داخل المقطع، أو في الصفحة المعروضة
      const first = (x) => x + QI.flags(ws, x).indexOf(true);
      const inside = f.best.filter((x) => gToSess.has(first(x)));
      const onView = viewP ? f.best.filter((x) => QI.page(first(x)) === viewP) : [];
      if (inside.length === 1) g = inside[0]; else if (onView.length === 1) g = onView[0]; else return;
    }
    /* ما سُمع قبل هذه الكلمات ويوافق ما قبل الموضع نفسه في المصحف يدخل معها (تبدأ النتيجة من أول ما قُرئ هناك).
       نتسامح مع كلمة أو كلمتين لم يلتقطهما السمع الآلي بينها (تُستعاد بإعادة السماع إن بقي صوتها) */
    const pos = ws.map((x, k) => g + k), ok = ws.map((x, k) => QI.w[g + k] != null && strictMatch(x, QI.w[g + k]));
    let st0 = all.length - L, gS = g;
    while (st0 > 0 && gS > 0) {
      const hw = all[st0 - 1].w; let d = 0;
      while (d <= 2 && !(gS - 1 - d >= 0 && strictMatch(hw, QI.w[gS - 1 - d]))) d++;
      if (d > 2) break;
      st0--; gS = gS - 1 - d; pos.unshift(gS); ok.unshift(true);
    }
    const P = all.slice(st0), W = P.map((h) => h.w), LL = P.length;
    const j0 = ok.indexOf(true), kEnd = ok.lastIndexOf(true), matched = W.filter((x, k) => ok[k]);
    if (matched.every((x) => PRE.has(x))) return; // استعاذة أو بسملة فقط
    const gg = pos[j0], gEnd = pos[kEnd];
    /* من أين نبدأ: kS أول كلمة نعتمدها. ما خرج صوته من المخزن يُقبل بما وافق (بترتيب المصحف، وما لم يُلتقط «لم يُسمع»)،
       ونكمل السماع من أول كلمة ما زال صوتها موجوداً */
    /* من أين نبدأ: kS أول كلمة نعتمدها. الكلمات التي دلّت على الموضع تُقبل كما سُمعت (وما لم يُلتقط بينها «لم يُسمع»)،
       ونكمل السماع بعد آخرها مباشرة: إعادة سماعها من منتصف الكلام كانت تُسقط أول كلمة أو اثنتين */
    const from = (kS, inside) => {
      const kE = Math.max(kS, kEnd), gTo = pos[kE] + 1, seen = new Set();
      for (let q = kS; q <= kE; q++) if (ok[q]) seen.add(pos[q]);
      const heard = []; for (let q = pos[kS]; q < gTo; q++) heard.push(seen.has(q));
      const prev = kS > 0 && !ok[kS - 1] && pos[kS - 1] === pos[kS] - 1 ? P[kS - 1] : null;
      return opening({ g: pos[kS], heard, t0: Math.min(sess.now, P[kE].t1 + 0.05) }, prev, P[kS].t0, inside);
    };
    const fl = ok;
    if (gToSess.has(gEnd)) {
      /* آخر ما سُمع داخل المقطع */
      const jE = gToSess.get(gEnd);
      if (jE >= cur - 12 && jE <= cur + 1) return;               // المتتبع على الموضع، أو إعادة لما قُرئ للتو
      let kS = j0; while (kS < kEnd && !(ok[kS] && gToSess.has(pos[kS]))) kS++;
      const x = from(kS, true), j = gToSess.get(x.g);
      sess.jumpTo(j, x.t0, x.heard); sess._fin = false; hold = now + 2500; snapshot(false);
    } else {
      /* خارج المقطع: إكمال بعده مباشرة في السورة نفسها يكفيه أربع كلمات، وموضع آخر من المصحف يحتاج دليلاً أقوى */
      const cont = QI.loc[gEnd][0] === sess._meta.s && gLast >= 0 && gEnd > gLast && gEnd - gLast <= 200;
      if (!cont && !(f.score >= 5 || matched.join('').length >= 18 || (f.best.length === 1 && f.score === L && matched.join('').length >= 13))) continue;
      /* مقطع اختارته القارئة من نموذج التسميع (lock) وأتمّته: نتيجته تبقى له، فلا ننتقل عنه إلى موضع آخر */
      if (!cont && sess._meta.lock && tr.ptr >= sess.cHi) return; // (cHi: نهاية المقطع المختار، قبل أي إلحاق)
      let kS = j0; if (cont) while (kS < kEnd && !(ok[kS] && pos[kS] > gLast)) kS++;
      const x = from(kS), [s2, a, i2] = QI.loc[x.g];
      const fr = cont ? null : sess.finalReport();
      locating = { g: x.g, t0: x.t0, heard: x.heard, at: now, cont };
      /* sum: خلاصة ما قُرئ في المقطع الحالي قبل تركه، لتبقى في التقرير */
      postMessage({ type: 'locate', sid, s: s2, a, i: i2, n: LL - j0, cont, sum: fr && fr.words ? { words: fr.words, reached: fr.reached, omit: fr.omit, sub: fr.sub, skip: fr.skip, a0: fr.a0, a1: fr.a1 } : null });
    }
    return;
  }
}
const SIZES = { wasm: 14848852, model: 36081762 }; // الأحجام الأصلية (التحميل الفعلي أصغر بسبب الضغط)
async function fetchWithProgress(url, what, from, to) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('تعذر تحميل ' + what + ' (' + r.status + ')');
  const total = SIZES[what];
  const report = (got) => postMessage({ type: 'progress', what, p: from + (to - from) * Math.min(1, got / total) });
  if (!r.body || !r.body.getReader) { const b = new Uint8Array(await r.arrayBuffer()); report(total); return b; }
  const reader = r.body.getReader(); const parts = []; let got = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; report(got); }
  const out = new Uint8Array(got); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  report(total);
  return out;
}
async function infer(data, frames) {
  const out = await model.run({ x: new ort.Tensor('float32', data, [1, frames, 80]), x_lens: new ort.Tensor('int64', BigInt64Array.from([BigInt(frames)]), [1]) });
  const lp = out.log_probs;
  return { lp: lp.data, T: Number(out.log_probs_len.data[0]), V: lp.dims[2] };
}
function snapshot(final, S = sess) {
  const t = S.tr;
  postMessage({ type: 'state', sid, final: !!final, ptr: t.ptr, done: t.done, jumps: S.jumps, marks: final ? t.marks.map((m) => [m.st, m.said, m.hes, m.rep]) : S.view(), ms: S.ms, level: S.level, report: final ? S.finalReport() : null,
    heard: S.hyps.map((h) => h.w).join(' '), audioSec: +S.now.toFixed(1) });
}
const wordsMsg = () => postMessage({ type: 'words', sid, words: sess.base0.words.map((w) => ({ disp: w.disp, ayah: w.ayah, last: w.last, srcs: w.srcs })) });
async function loop(g) {
  if (g !== gen || !sess) return;
  try {
    const r = await sess.tick(false);
    if (g !== gen || !sess) return;
    if (r) { snapshot(false); maybeLocate(); }
    /* أتمّت المقطع: نرسل التقرير النهائي ونبقى نسمع؛ فقد تكمل القراءة بعده أو تعيد منه */
    if (sess.base0.done && !sess._fin) { sess._fin = true; sess._replay(true); snapshot(true); }
  } catch (e) { postMessage({ type: 'error', msg: String(e && e.message || e) }); }
  if (g === gen) timer = setTimeout(() => loop(g), 120);
}
/* الرسائل تُعالَج واحدة بعد أخرى: الانتقال والإنهاء قد يصلان معاً، ولا يصح أن يتداخلا */
let queue = Promise.resolve();
onmessage = (ev) => {
  if (ev.data && ev.data.type === 'audio') { if (sess) sess.push(rs.push(ev.data.pcm)); return; } // الصوت فوري، لا ينتظر
  queue = queue.then(() => handle(ev)).catch(() => {});
};
async function handle(ev) {
  const m = ev.data;
  try {
    if (m.type === 'load') {
      const t0 = Date.now();
      const wasm = await fetchWithProgress(new URL('./vendor/ort-wasm-simd-threaded.wasm', import.meta.url).href, 'wasm', 0, 0.42);
      ort.env.wasm.wasmBinary = wasm.buffer;
      const bytes = await fetchWithProgress(new URL('./model/quran-asr-small.int8.onnx', import.meta.url).href, 'model', 0.42, 0.95);
      postMessage({ type: 'progress', what: 'init', p: 0.96 });
      model = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
      postMessage({ type: 'progress', what: 'warm', p: 0.99 });
      // تسخين
      await infer(new Float32Array(100 * 80), 100);
      postMessage({ type: 'ready', ms: Date.now() - t0 });
      loadIndex();
    } else if (m.type === 'start') {
      if (!(m.sampleRate > 0)) throw new Error('start needs sampleRate (AudioContext.sampleRate)');
      const words = m.tokens ? buildFromTokens(m.tokens, m.ayahOf) : buildWords(m.ayahs, m.firstAyah == null ? 1 : m.firstAyah);
      /* انتقال إلى موضع آخر أثناء التسجيل (resume): نكمل بالصوت نفسه من أول الكلمات التي دلّت على الموضع */
      if (m.resume && !sess) return; // انتهت الجلسة قبل وصول طلب الانتقال: لا شيء نكمله
      const old = m.resume ? sess : null, loc = m.resume ? locating : null;
      if (old) while (old.busy) await sleep(20);
      /* نكمل السماع من أول النفَس الذي دلّ على الموضع (حدّ طبيعي قبله سكوت)، لا من منتصف الكلام: النموذج يُسقط أول كلمة
         أو اثنتين إذا بدأ صوته من وسط جملة. وما سُمع قبل loc.t0 لا يُعاد حسابه (jumpTo يكتمه) */
      const b0 = old && loc ? Math.max(old.base / SR, Math.min(old.anchor / SR, loc.t0 - 0.3)) : 0;
      const keep = old && loc ? old.audioFrom(b0) : null;
      gen++; clearTimeout(timer);
      sid = m.sid || 0;
      sess = new FollowSession(words, infer, { free: !!m.free }); sess._meta = { s: m.s, raws: m.raws, lock: !!m.lock };
      if (!(m.resume && rs)) rs = new Resampler(m.sampleRate);
      mapSession();
      if (loc && gToSess && gToSess.has(loc.g)) sess.jumpTo(gToSess.get(loc.g), loc.t0 - b0, loc.heard); // الصوت المنقول يبدأ عند b0
      if (keep && keep.length) sess.push(keep);
      locating = null; viewP = 0; hold = Date.now() + (m.resume ? 2500 : 0);
      wordsMsg();
      if (m.resume) snapshot(false);
      loop(gen);
    } else if (m.type === 'extend') {
      /* أكملت القراءة بعد نهاية المقطع: نُلحق الآيات التالية بالجلسة نفسها */
      if (sess && m.sid === sid) {
        while (sess.busy) await sleep(20);
        const n0 = sess._meta.raws.length;
        const more = buildFromTokens(m.tokens, m.ayahOf).map((x) => ({ ...x, src: x.src + n0, srcs: x.srcs.map((k) => k + n0) }));
        sess._meta.raws = sess._meta.raws.concat(m.raws);
        sess.extend(more); sess._fin = false; mapSession();
        /* الكلمات التي دلّت على الإكمال قد خرج صوتها من المخزن: تُقبل بما وافق، ونكمل السماع من بعدها */
        const loc = locating;
        if (loc && loc.cont && gToSess && gToSess.has(loc.g)) sess.jumpTo(gToSess.get(loc.g), loc.t0, loc.heard);
        locating = null; hold = Date.now() + 1500;
        wordsMsg(); snapshot(false);
      }
    } else if (m.type === 'view') {
      viewP = m.p || 0;
    } else if (m.type === 'hint') {
      if (sess) { sess.hint(m.st, m.n); snapshot(false); }
    } else if (m.type === 'stop') {
      gen++; clearTimeout(timer);
      if (sess) {
        const s = sess; sess = null;
        while (s.busy) await sleep(30);
        try { await s.tick(true); } catch (e) {}
        snapshot(true, s);
      } else postMessage({ type: 'nofinal', sid: m.sid });
    }
  } catch (e) { postMessage({ type: 'error', where: m.type, msg: String(e && e.message || e) }); }
}

self.addEventListener('unhandledrejection', (e) => postMessage({ type: 'error', where: 'worker', msg: String(e.reason && e.reason.message || e.reason) }));
postMessage({ type: 'alive' });
