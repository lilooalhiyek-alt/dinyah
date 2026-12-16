// يشغل نموذج التعرف على التلاوة على جهاز المستخدمة نفسه (بدون سيرفر) ويرسل حالة المتابعة للصفحة.
import * as ort from './vendor/ort.wasm.bundle.min.mjs';
import { FollowSession, Resampler, buildWords, buildFromTokens, QuranIndex, strictMatch, MUQATTAAT } from './follow-core.js?v=16';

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
const gOfWords = (words, meta) => words.map((x) => (x.ayah > 0 ? QI.gOf(meta.s, x.ayah, meta.raws[x.src]) : -1)); // موضع كل كلمة في المصحف
function mapSession() {
  sessG = null; gToSess = null;
  const meta = sess && sess._meta;
  if (!QI || !meta || !meta.s || !meta.raws) return;
  sessG = gOfWords(sess.base0.words, meta);
  gToSess = new Map(); sessG.forEach((g, k) => { if (g >= 0 && !gToSess.has(g)) gToSess.set(g, k); });
}
function maybeLocate() {
  if (!sess || !QI || !sessG || !sess.tr) return;
  const now = Date.now(); if (now < hold) return;
  if (locating && now - locating.at > 6000) locating = null;
  if (locating) return;
  const tr = sess.tr, N = tr.N, cur = tr.ptr;
  /* كل ما سُمع مؤخراً (لا ما بعد آخر كلمة قُبلت فقط): المتتبع قد يقبل كلمة من موضع آخر بالتسامح فيُخفي الانتقال */
  let all = sess.heard(true);
  /* ما قبل سكوت طويل (٤ث فأكثر) قراءةٌ سابقة: لا يُربط بما بعده (ختام آية قبل الوقفة + بداية آية بعدها ليسا مقطعاً واحداً) */
  for (let k = all.length - 1; k > 0; k--) if (all[k].t0 - all[k - 1].t1 >= 4) { if (all.length - k >= 3) all = all.slice(k); break; }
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
      /* انزلاق في متشابه: أول ما سُمع هو نفسه ما في موضع المتابعة (كلمتان فأكثر)، ثم اختلف في كلمتين على الأكثر
         («ألا إنهم هم المفسدون ولكن لا يشعرون» وهي في «…هم السفهاء ولكن لا يعلمون»): خطأ في موضعها، لا انتقال */
      for (let g = gCur - 3; g <= gCur + 1; g++) {
        let sc = 0, pre = 0, preL = 0, run = true;
        for (let j = 0; j < L; j++) { const m = inP(g, j) && QI.w[g + j] != null && strictMatch(ws[j], QI.w[g + j]); if (m) sc++; if (run && m) { pre++; preL += ws[j].length; } else run = false; }
        if (pre >= 2 && preL >= 6 && sc >= L - 2) return;
      }
    }
    let g = f.best[0];
    if (f.best.length > 1) { // عبارة متكررة في المصحف: لا ننتقل إلا إذا تعيّن موضع واحد داخل المقطع، أو في الصفحة المعروضة
      const first = (x) => x + QI.flags(ws, x).indexOf(true);
      const inside = f.best.filter((x) => gToSess.has(first(x)));
      const onView = viewP ? f.best.filter((x) => QI.page(first(x)) === viewP) : [];
      if (inside.length === 1) g = inside[0]; else if (onView.length === 1) g = onView[0]; else return;
    }
    /* ما سُمع قبل هذه الكلمات ويوافق ما قبل الموضع نفسه في المصحف يدخل معها (تبدأ النتيجة من أول ما قُرئ هناك).
       نتسامح مع كلمة أو كلمتين لم يلتقطهما السمع الآلي بينها */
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
    const gEnd = pos[kEnd];
    /* الأحرف المقطّعة في أول السورة (يس، الم…) قبل أول كلمة مسموعة: النموذج كثيراً لا يكتبها.
       إن كان قبل الكلمة كلام لم يُفهم فقد قُرئت، فتُحسب مقروءة ويبدأ الموضع منها */
    const opening = (g, t) => { const s0 = QI.loc[g][0], w0 = g - QI.ay.get(s0 + ':1'); return w0 >= 1 && w0 <= (MUQATTAAT[s0] || 0) && sess.spokeBefore(t, w0) ? w0 : 0; };
    if (gToSess.has(gEnd)) {
      /* آخر ما سُمع داخل المقطع */
      const jE = gToSess.get(gEnd);
      if (jE >= cur - 12 && jE <= cur + 1) return;               // المتتبع على الموضع، أو إعادة لما قُرئ للتو
      if (jE < cur && tr.replay >= 0 && Math.abs(tr.replay - (jE + 1)) <= 2) return; // المتتبع نفسه يتابع إعادتها لما سبق (يُعاد تقييمه)
      let kS = j0; while (kS < kEnd && !(ok[kS] && gToSess.has(pos[kS]))) kS++;
      const j = gToSess.get(pos[kS]);
      sess.relocate(j, P[kS].t0, { lead: Math.min(j, opening(pos[kS], P[kS].t0)) }); sess._fin = false; hold = now + 2500; snapshot(false);
    } else {
      /* خارج المقطع: إكمال بعده مباشرة في السورة نفسها يكفيه أربع كلمات، وموضع آخر من المصحف يحتاج دليلاً أقوى */
      const cont = QI.loc[gEnd][0] === sess._meta.s && gLast >= 0 && gEnd > gLast && gEnd - gLast <= 200;
      if (!cont && !(f.score >= 5 || matched.join('').length >= 18 || (f.best.length === 1 && f.score === L && matched.join('').length >= 13))) continue;
      /* مقطع اختارته القارئة من نموذج التسميع (lock) وأتمّته: نتيجته تبقى له، فلا ننتقل عنه إلى موضع آخر */
      if (!cont && sess._meta.lock && tr.ptr >= sess.cHi) return; // (cHi: نهاية المقطع المختار، قبل أي إلحاق)
      let kS = j0; if (cont) while (kS < kEnd && !(ok[kS] && pos[kS] > gLast)) kS++;
      const g1 = pos[kS], t1 = P[kS].t0, lead = cont ? 0 : opening(g1, t1), [s2, a, i2] = QI.loc[g1 - lead];
      /* sum: خلاصة ما قُرئ في المقطع الحالي قبل تركه، لتبقى في التقرير (بلا ما سُمع من الموضع الجديد) */
      /* (ما وافق الموضعين معاً وقبله المتتبع في الموضع القديم يبقى في خلاصته: متشابه انزلقت منه إلى موضع آخر) */
      const fr = cont ? null : sess.finalReport(sess.before(Math.max(t1, Math.min(P[kEnd].t1, tr.okT || 0) + 0.05)));
      locating = { g: g1, lead, t0: t1, at: now, cont };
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
      /* انتقال إلى موضع آخر أثناء التسجيل (resume): الجلسة نفسها تكمل (الصوت وما سُمع كما هما)، ويتبدّل المقطع وموضع المتتبع.
         ما سُمع من الموضع الجديد قبل الآن يُحسب له كما سُمع */
      if (m.resume) {
        if (!sess) return; // انتهت الجلسة قبل وصول طلب الانتقال: لا شيء نكمله
        while (sess.busy) await sleep(20);
        const loc = locating, meta = { s: m.s, raws: m.raws, lock: !!m.lock };
        const j = loc && QI ? gOfWords(words, meta).indexOf(loc.g) : -1;
        /* بلا موضع محدد (السورة التالية بعد إتمام السورة): من أول المقطع، بعد آخر ما قُرئ */
        if (j >= 0) sess.relocate(j, loc.t0, { words, free: !!m.free, lead: Math.min(j, loc.lead || 0) });
        else sess.relocate(0, Math.max(sess.cEnd, sess.tr.okT || 0) + 0.1, { words, free: !!m.free });
        sid = m.sid || 0; sess._meta = meta; sess._fin = false;
        mapSession();
        locating = null; viewP = 0; hold = Date.now() + 2500;
        wordsMsg(); snapshot(false);
        return;
      }
      gen++; clearTimeout(timer);
      sid = m.sid || 0;
      sess = new FollowSession(words, infer, { free: !!m.free }); sess._meta = { s: m.s, raws: m.raws, lock: !!m.lock };
      rs = new Resampler(m.sampleRate);
      mapSession();
      locating = null; viewP = 0; hold = 0;
      wordsMsg();
      loop(gen);
    } else if (m.type === 'extend') {
      /* أكملت القراءة بعد نهاية المقطع: نُلحق الآيات التالية بالجلسة نفسها */
      if (sess && m.sid === sid) {
        while (sess.busy) await sleep(20);
        const n0 = sess._meta.raws.length;
        const more = buildFromTokens(m.tokens, m.ayahOf).map((x) => ({ ...x, src: x.src + n0, srcs: x.srcs.map((k) => k + n0) }));
        sess._meta.raws = sess._meta.raws.concat(m.raws);
        sess.extend(more); sess._fin = false; mapSession();
        /* الكلمات التي دلّت على الإكمال تُحسب له كما سُمعت */
        const loc = locating;
        if (loc && loc.cont && gToSess && gToSess.has(loc.g)) sess.relocate(gToSess.get(loc.g), loc.t0);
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
