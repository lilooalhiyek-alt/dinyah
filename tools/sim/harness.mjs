// محاكاة كاملة لعامل المتابعة (live/follow-worker.js) والمحرك في Node، بلا متصفح ولا ميكروفون:
// كلام مكتوب بتوقيته ← مخرجات نموذج وهمية (CTC) ← المتابعة والانتقال والتقرير النهائي.
// النموذج الصوتي وحده هو المستبدَل؛ كل ما عداه هو الكود الحقيقي. التشغيل: node tools/sim/suite.mjs [أرقام السيناريوهات]
// هذه المحاكاة تختبر المنطق، لا السمع: أي تعديل على المحرك يُجرَّب بعدها على تسجيلات حقيقية.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const VER = fs.readFileSync(ROOT + '/live/follow-worker.js', 'utf8').match(/follow-core\.js\?v=(\d+)/)[1];
const CORE = 'file://' + ROOT + '/live/follow-core.js?v=' + VER, TMP = path.join(os.tmpdir(), 'mathani-worker-sim.mjs');
const SPEED = +(process.env.SPEED || 25);
const realNow = () => Number(process.hrtime.bigint() / 1000n) / 1000;
const R0 = realNow(), D0 = Date.now();
Date.now = () => D0 + (realNow() - R0) * SPEED;
const st = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => st(f, (ms || 0) / SPEED, ...a);
const vsleep = (ms) => new Promise((r) => globalThis.setTimeout(r, ms));
const core = await import(CORE);
const { FollowSession, SR, LETTERS, SEP, normWord } = core;
const Q = JSON.parse(fs.readFileSync(ROOT + '/data/quran.json', 'utf8'));
const isMark = (x) => /^[ۖ-ۜ۞۩]+$/.test(x);
globalThis.fetch = async () => ({ ok: true, json: async () => Q });
// ---- نموذج وهمي: يحوّل الكلام المكتوب إلى مخرجات CTC حسب نافذة القراءة ----
const WIN = { start: 0 }; let SCRIPT = [], INFER_MS = 0, MIDDROP = false;
const D = FollowSession.prototype._decode;
let FEED = 0; // عدد العينات التي أُرسلت للعامل حتى الآن (الزمن المطلق)
const P = FollowSession.prototype.push;
FollowSession.prototype.push = function (pcm) { if (this._abs0 == null) this._abs0 = (FEED - pcm.length) / SR; return P.call(this, pcm); };
FollowSession.prototype._decode = async function (a, b) { WIN.start = (Math.max(0, a - this.base) + this.base) / SR + (this._abs0 || 0); return D.call(this, a, b); };
globalThis.__infer = async (data, frames) => {
  const ws = WIN.start;
  if (INFER_MS) await vsleep(INFER_MS * (frames / 100)); // جهاز بطيء: زمن يتناسب مع طول النافذة
  const T = Math.floor(frames / 4), V = 31, lp = new Float32Array(T * V).fill(-14);
  const put = (f, v) => { if (f >= 0 && f < T) { for (let k = 0; k < V; k++) lp[f * V + k] = -14; lp[f * V + v] = -0.01; } };
  for (let f = 0; f < T; f++) lp[f * V] = -0.01;
  /* سلوك النموذج الحقيقي كما ظهر في تسجيلات فعلية (خيارات، معطّلة افتراضاً):
     fade: فاتحة السورة («يس») تُسمع في أول النفَس ثم تسقط من القراءة إذا امتدت النافذة بعدها أكثر من fade ثانية.
     glue: الكلمة تلتصق بالتي بعدها («يسوالقرءان»).
     midDrop: إذا بدأت النافذة من وسط الكلام (بلا سكوت قبلها) ضاعت الكلمات التي تبدأ في ثانيتها الأولى */
  const wEnd = ws + T * 0.04, mid = MIDDROP && SCRIPT.some((w) => w.t0 < ws - 0.02 && ws - w.t1 < 0.2);
  for (const w of SCRIPT) {
    if (w.t1 < ws - 0.1 || w.t0 > ws + T * 0.04) continue;
    if (w.fade && wEnd - w.t0 > w.fade) continue;
    if (mid && w.t0 >= ws - 0.02 && w.t0 < ws + 1) continue;
    const f0 = Math.round((w.t0 - ws) / 0.04);
    [...w.h].forEach((ch, k) => put(f0 + 2 * k, LETTERS.indexOf(ch) + 1));
    if (!w.glue) put(f0 + 2 * w.h.length, SEP);
  }
  return { lp, T, V };
};
// ---- تحميل العامل الحقيقي بعد استبدال النموذج فقط ----
let src = fs.readFileSync(ROOT + '/live/follow-worker.js', 'utf8');
src = src.replace("import * as ort from './vendor/ort.wasm.bundle.min.mjs';", "const ort = { env: { wasm: {} } };")
  .replace("'./follow-core.js?v=" + VER + "'", "'" + CORE + "'");
const i0 = src.indexOf('async function infer(data, frames) {'), i1 = src.indexOf('function snapshot(final');
if (i0 < 0 || i1 < 0) throw new Error('worker shape changed');
src = src.slice(0, i0) + 'async function infer(data, frames) { return globalThis.__infer(data, frames); }\n' + src.slice(i1);
src = src.replace(/if \(m\.type === 'load'\) \{[\s\S]*?\} else if \(m\.type === 'start'\)/, "if (m.type === 'load') { postMessage({ type: 'ready' }); loadIndex(); } else if (m.type === 'start')");
fs.writeFileSync(TMP, src);
const OUT = []; let onMsg = () => {};
globalThis.self = { addEventListener() {} }; globalThis.onmessage = null;
globalThis.postMessage = (m) => { OUT.push(m); onMsg(m); };
await import('file://' + TMP);
const post = (m) => globalThis.onmessage({ data: m });
post({ type: 'load' }); await vsleep(600);

// ---- أدوات النص ----
export const sura = (s) => Q.surahs[s - 1];
export function rangeWords(s, from, to) { const o = []; for (let a = from; a <= to; a++) sura(s).a[a - 1].split(' ').forEach((w, i) => { if (!isMark(w)) o.push({ a, i, w }); }); return o; }
const pageOf = (s, a) => sura(s).p[a - 1];
const pageSpan = (s, p) => { const P = sura(s).p; let f = 0, t = 0; P.forEach((x, k) => { if (x === p) { if (!f) f = k + 1; t = k + 1; } }); return [f, t]; };
// كلام: قائمة عناصر: نص قرآني {s, from, to, drop:[أرقام كلمات تُحذف], swap:{رقم: 'كلمة'}} أو {say:'كلام'} أو {pause: ثوانٍ}
// وللنص القرآني أيضاً: fade:{'آية:كلمة': ثوانٍ} و glue:{'آية:كلمة': true} (انظر النموذج الوهمي أعلاه)
export function speak(items, t = 0.6, opt = {}) {
  const out = []; let n = 0;
  const add = (h, x) => { const d = Math.max(0.3, 0.08 * h.length + 0.06); out.push({ h, t0: t, t1: t + d, ...(x || {}) }); t += d + (opt.gap ?? 0.1); n++; if (opt.breath && n % opt.breath === 0) t += opt.breathPause ?? 0.7; };
  for (const it of items) {
    if (it.pause != null) { t += it.pause; continue; }
    if (it.say != null) { it.say.split(' ').map(normWord).filter(Boolean).forEach((h) => add(h)); t += it.after ?? 0.8; continue; }
    for (let a = it.from; a <= it.to; a++) {
      const ws = rangeWords(it.s, a, a); let h = ws.map((x) => normWord(x.w));
      // دمج الجزيئات كما يفعل المحرك (كلمة «يا» ونحوها تلتصق بما قبلها) غير مهم هنا: النموذج الوهمي ينطقها منفصلة
      h = h.map((x, k) => ({ h: (it.swap && it.swap[a + ':' + k]) || x, fade: it.fade && it.fade[a + ':' + k], glue: it.glue && it.glue[a + ':' + k] })).filter((x, k) => !(it.drop || []).includes(a + ':' + k)).filter((x) => x.h);
      if (it.cut && it.cut.a === a) h = h.slice(it.cut.from || 0, it.cut.to ?? h.length);
      h.forEach((x) => add(x.h, { ...(x.fade ? { fade: x.fade } : {}), ...(x.glue ? { glue: true } : {}) })); t += it.ayahPause ?? 0.9;
    }
  }
  return { words: out, end: t + 1.5 };
}
// ---- تشغيل سيناريو: يحاكي دور التطبيق (onLocate: إلحاق أو انتقال) ----
export async function run(name, passage, items, opt = {}) {
  const sp = speak(items, 0.6, opt); SCRIPT = sp.words; INFER_MS = opt.inferMs || 0; MIDDROP = !!opt.midDrop; OUT.length = 0;
  let sid = (run.sid = (run.sid || 0) + 1), rc = { ...passage }, ws = rangeWords(rc.s, rc.from, rc.to), log = [];
  let finalMsg = null, lastState = null, stopped = false; // بعد الإنهاء التطبيق يُهمل طلبات الانتقال
  const start = (extra = {}) => post({ type: 'start', sid, s: rc.s, lock: !opt.mushaf, tokens: ws.map((x) => x.w), ayahOf: ws.map((x) => x.a), raws: ws.map((x) => x.i), sampleRate: SR, ...extra });
  onMsg = (m) => {
    if (m.sid != null && m.sid !== sid) return;
    if (m.type === 'state') { if (m.final) finalMsg = m; else lastState = m; }
    /* كالتطبيق: من صفحة المصحف، إتمام السورة ينقل للسورة التالية دون وقف التسجيل */
    if (m.type === 'state' && m.final && m.done && m.report && opt.mushaf && !stopped && rc.s < 114 && rc.to >= sura(rc.s).a.length) {
      const [f, t] = pageSpan(rc.s + 1, pageOf(rc.s + 1, 1));
      log.push(`next→${rc.s + 1}:1 [قبله ${m.report.reached}/${m.report.words}]`); rc = { s: rc.s + 1, from: f, to: t }; ws = rangeWords(rc.s, rc.from, rc.to);
      sid = ++run.sid; finalMsg = null; start({ resume: true, free: true, lock: false }); return;
    }
    /* كالتطبيق: إذا بلغت آخر آية من المقطع أُلحقت الصفحة التالية من السورة (opt.noAhead يعطّله) */
    if (m.type === 'state' && !m.final && !stopped && !opt.noAhead && rc.to < sura(rc.s).p.length) {
      const lastA = ws.findIndex((y) => y.a === rc.to);
      if (m.ptr >= Math.min(lastA, ws.length - 8)) {
        const t2 = pageSpan(rc.s, pageOf(rc.s, rc.to + 1))[1], more = rangeWords(rc.s, rc.to + 1, t2);
        log.push(`ahead→${t2}`); rc.to = t2; ws = ws.concat(more);
        post({ type: 'extend', sid, tokens: more.map((y) => y.w), ayahOf: more.map((y) => y.a), raws: more.map((y) => y.i) });
      }
    }
    if (m.type === 'locate' && !stopped && !(m.s === rc.s && m.a >= rc.from && m.a <= rc.to)) {
      if (m.s === rc.s && m.a > rc.to && pageOf(m.s, m.a) <= pageOf(rc.s, rc.to) + 1) {
        const to2 = pageSpan(m.s, pageOf(m.s, m.a))[1], more = rangeWords(rc.s, rc.to + 1, to2);
        log.push(`extend→${to2}`); rc.to = to2; ws = ws.concat(more);
        post({ type: 'extend', sid, tokens: more.map((x) => x.w), ayahOf: more.map((x) => x.a), raws: more.map((x) => x.i) });
      } else {
        const [f, t] = pageSpan(m.s, pageOf(m.s, m.a));
        log.push(`retarget→${m.s}:${m.a}:${m.i}` + (m.sum ? ` [قبله ${m.sum.reached}/${m.sum.words} ناقص ${m.sum.omit} مبدل ${m.sum.sub} آيات ${m.sum.a0}-${m.sum.a1}]` : '')); rc = { s: m.s, from: f, to: t }; ws = rangeWords(rc.s, f, t); sid = ++run.sid; finalMsg = null;
        start({ resume: true, free: true, lock: false });
      }
    }
  };
  start();
  const total = Math.ceil(sp.end * SR), CH = 1600, pcm = (from) => { const b = new Float32Array(CH); for (let i = 0; i < CH; i++) { const tt = (from + i) / SR; b[i] = SCRIPT.some((w) => tt >= w.t0 && tt < w.t1) ? Math.sin((from + i) / 5) * 0.2 : 0; } return b; };
  FEED = 0; for (let p = 0; p < total; p += CH) { FEED = p + CH; post({ type: 'audio', pcm: pcm(p) }); await vsleep(100); }
  await vsleep(400);
  stopped = true; post({ type: 'stop', sid }); for (let k = 0; k < 200 && !OUT.some((m) => m.type === 'state' && m.final && m.sid === sid && OUT.indexOf(m) > OUT.indexOf(lastState)); k++) await vsleep(50);
  const fin = [...OUT].reverse().find((m) => m.type === 'state' && m.final && m.sid === sid);
  const errs = OUT.filter((m) => m.type === 'error').map((m) => m.msg);
  const r = fin?.report, SIG = { ok: 'o', omit: 'X', sub: 'S', fixed: 'f', skip: 's', hint: 'h', man: 'm' }, sig = fin ? fin.marks.map((m) => (SIG[m[0]] || '-') + (m[2] ? '~' : '')).join('') : '';
  const res = { name, rc, log, errs, jumps: fin?.jumps, score: r?.score, words: r?.words, reached: r?.reached, omit: r?.omit, sub: r?.sub, fixed: r?.fixed, skip: r?.skip, hes: r?.hes, a0: r?.a0, a1: r?.a1, sig };
  return res;
}
export { vsleep };
