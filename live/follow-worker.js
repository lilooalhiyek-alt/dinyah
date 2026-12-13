// يشغل نموذج التعرف على التلاوة على جهاز المستخدمة نفسه (بدون سيرفر) ويرسل حالة المتابعة للصفحة.
import * as ort from './vendor/ort.wasm.bundle.min.mjs';
import { FollowSession, Resampler, buildWords, buildFromTokens } from './follow-core.js?v=10';

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL('./vendor/', import.meta.url).href;

let model = null, sess = null, rs = null, timer = null;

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
function snapshot(final) {
  const t = sess.tr;
  postMessage({ type: 'state', final: !!final, ptr: t.ptr, done: t.done, marks: final ? t.marks.map((m) => [m.st, m.said, m.hes, m.rep]) : sess.view(), ms: sess.ms, level: sess.level, report: final ? t.report() : null,
    heard: sess.hyps.map((h) => h.w).join(' '), audioSec: +sess.now.toFixed(1) });
}
async function loop() {
  if (!sess) return;
  try { const r = await sess.tick(false); if (r && sess) snapshot(false); if (sess && sess.base0.done) { sess._replay(true); snapshot(true); sess = null; return; } }
  catch (e) { postMessage({ type: 'error', msg: String(e && e.message || e) }); }
  timer = setTimeout(loop, 120);
}
onmessage = async (ev) => {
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
    } else if (m.type === 'start') {
      if (!(m.sampleRate > 0)) throw new Error('start needs sampleRate (AudioContext.sampleRate)');
      const words = m.tokens ? buildFromTokens(m.tokens, m.ayahOf) : buildWords(m.ayahs, m.firstAyah == null ? 1 : m.firstAyah);
      sess = new FollowSession(words, infer);
      rs = new Resampler(m.sampleRate);
      postMessage({ type: 'words', words: words.map((w) => ({ disp: w.disp, ayah: w.ayah, last: w.last, srcs: w.srcs })) });
      clearTimeout(timer); loop();
    } else if (m.type === 'audio') {
      if (sess) sess.push(rs.push(m.pcm));
    } else if (m.type === 'hint') {
      if (sess) { sess.hint(m.st, m.n); snapshot(false); }
    } else if (m.type === 'stop') {
      clearTimeout(timer);
      if (sess) {
        const s = sess; sess = null;
        while (s.busy) await new Promise((r) => setTimeout(r, 30));
        try { await s.tick(true); } catch (e) {}
        sess = s; snapshot(true); sess = null;
      }
    }
  } catch (e) { postMessage({ type: 'error', where: m.type, msg: String(e && e.message || e) }); }
};

self.addEventListener('unhandledrejection', (e) => postMessage({ type: 'error', where: 'worker', msg: String(e.reason && e.reason.message || e.reason) }));
postMessage({ type: 'alive' });
