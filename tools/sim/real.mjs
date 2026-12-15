// تجربة المتابعة على تسجيل حقيقي في Node: العامل الحقيقي (live/follow-worker.js) + المحرك + نموذج السمع الحقيقي (ONNX)،
// مع محاكاة دور التطبيق كما في app.js (onFollow / onLocate / extendAhead / autoFromReport) لنرى ما تراه القارئة على الشاشة.
// الصوت يُغذّى بالزمن الحقيقي (١٠٠ms لكل دفعة)، و slow يمدّ زمن كل قراءة للنموذج لمحاكاة جوال أبطأ.
//
//   node tools/sim/real.mjs <ملف wav 16k mono> [s=2 from=1 to=5] [slow=1] [t0=0 t1=نهاية] [lock=0] [v=1]
//   (المقطع = ما كانت الصفحة عليه عند الضغط على زر التسجيل؛ lock=1 إذا اختير المقطع من النموذج لا من المصحف)
//
// تحويل أي تسجيل: ffmpeg -i in.m4a -ac 1 -ar 16000 out.wav
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const VER = fs.readFileSync(ROOT + '/live/follow-worker.js', 'utf8').match(/follow-core\.js\?v=(\d+)/)[1];
const CORE = 'file://' + ROOT + '/live/follow-core.js?v=' + VER, TMP = path.join(os.tmpdir(), 'mathani-worker-real-' + process.pid + '.mjs');
const realNow = () => Number(process.hrtime.bigint() / 1000n) / 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const core = await import(CORE);
const { FollowSession, SR } = core;
const Q = JSON.parse(fs.readFileSync(ROOT + '/data/quran.json', 'utf8'));
const isMark = (x) => /^[ۖ-ۜ۞۩]+$/.test(x);
globalThis.fetch = async () => ({ ok: true, json: async () => Q });

// ---- النموذج الحقيقي ----
const ort = await import(pathToFileURL(ROOT + '/live/vendor/ort.wasm.bundle.min.mjs').href);
ort.env.wasm.numThreads = 1;
const MODEL = await ort.InferenceSession.create(fs.readFileSync(ROOT + '/live/model/quran-asr-small.int8.onnx'));
export const INF = { n: 0, ms: 0, slow: 1, max: 0 };
globalThis.__infer = async (data, frames) => {
  const t0 = realNow();
  const out = await MODEL.run({ x: new ort.Tensor('float32', data, [1, frames, 80]), x_lens: new ort.Tensor('int64', BigInt64Array.from([BigInt(frames)]), [1]) });
  const dt = realNow() - t0; INF.n++; INF.ms += dt; INF.max = Math.max(INF.max, dt);
  if (INF.slow > 1) await sleep(dt * (INF.slow - 1));
  const lp = out.log_probs; return { lp: lp.data, T: Number(out.log_probs_len.data[0]), V: lp.dims[2] };
};

// ---- مراقبة داخلية (للتشخيص فقط): متى ثُبّت كل مقطع وماذا سُمع فيه، ومتى انتقل المحرك ----
let FEED = 0;                    // عدد العينات المرسلة حتى الآن (الزمن المطلق للتسجيل)
export const DBG = { on: false, lines: [] };
const dbg = (s) => { if (DBG.on) DBG.lines.push(`${(FEED / SR).toFixed(1).padStart(5)}  ${s}`); };
const P0 = FollowSession.prototype.push;
FollowSession.prototype.push = function (pcm) { if (this._abs0 == null) this._abs0 = (FEED - pcm.length) / SR; return P0.call(this, pcm); };
const abs = (S, t) => (t + (S._abs0 || 0)).toFixed(2);
const A0 = FollowSession.prototype._apply;
FollowSession.prototype._apply = function (t, cut, end) {
  const hy = (this._lh || []).map((h) => h.w).join(' ');
  dbg(`ثُبّت [${abs(this, this.anchor / SR)} → ${abs(this, (end || cut) / SR)}] «${hy}» ptr ${this.base0.ptr}→${t.ptr}`);
  return A0.call(this, t, cut, end);
};
for (const name of ['jumpTo', 'relocate']) {
  const f = FollowSession.prototype[name]; if (!f) continue;
  FollowSession.prototype[name] = function (...a) { const r = f.apply(this, a); dbg(`${name}(${a.slice(0, 3).map((x) => (typeof x === 'number' ? +x.toFixed(2) : Array.isArray(x) ? '[' + x.length + ']' : typeof x)).join(', ')}) ← ptr ${this.base0.ptr} anchor ${abs(this, this.anchor / SR)}`); return r; };
}

/* NOPAUSE=1: كأن القارئة لا تقف أبداً (لا وقفة تُعتمد)، لاختبار النافذة المنزلقة على صوت حقيقي */
if (process.env.NOPAUSE) FollowSession.prototype._nextPause = function () { return null; };
// ---- تحميل العامل الحقيقي بعد استبدال تحميل النموذج فقط ----
let src = fs.readFileSync(ROOT + '/live/follow-worker.js', 'utf8');
src = src.replace("import * as ort from './vendor/ort.wasm.bundle.min.mjs';", 'const ort = { env: { wasm: {} } };').replace("'./follow-core.js?v=" + VER + "'", "'" + CORE + "'");
const i0 = src.indexOf('async function infer(data, frames) {'), i1 = src.indexOf('function snapshot(final');
if (i0 < 0 || i1 < 0) throw new Error('worker shape changed');
src = src.slice(0, i0) + 'async function infer(data, frames) { return globalThis.__infer(data, frames); }\n' + src.slice(i1);
src = src.replace(/if \(m\.type === 'load'\) \{[\s\S]*?\} else if \(m\.type === 'start'\)/, "if (m.type === 'load') { postMessage({ type: 'ready' }); loadIndex(); } else if (m.type === 'start')");
/* تشخيص «أين تقرأ؟»: لماذا لم ينتقل في هذه اللحظة (في النسخة المؤقتة فقط) */
if (process.env.ML) {
  globalThis.__ml = (w) => dbg('locate? ' + w);
  src = src.replace("const all = sess.heard();", "const all = sess.heard(); globalThis.__ml('all=«' + all.map((h) => h.w).join(' ') + '» live=«' + sess.hyps.map((h) => h.w + (h.stable ? '' : '?')).join(' ') + '»');")
    .replace("if (near >= f.score - 1) return;", "if (near >= f.score - 1) { globalThis.__ml('near ' + near + ' L=' + L); return; }")
    .replace("if (matched.every((x) => PRE.has(x))) return;", "if (matched.every((x) => PRE.has(x))) { globalThis.__ml('PRE only'); return; }")
    .replace("if (ws.join('').length < 12) return;", "if (ws.join('').length < 12) { globalThis.__ml('short L=' + L); return; }");
}
fs.writeFileSync(TMP, src);
process.on('exit', () => { try { fs.unlinkSync(TMP); } catch { /* */ } });
let onMsg = () => {};
globalThis.self = { addEventListener() {} }; globalThis.onmessage = null;
globalThis.postMessage = (m) => onMsg(m);
await import('file://' + TMP);
const post = (m) => globalThis.onmessage({ data: m });
post({ type: 'load' }); await sleep(300);

// ---- أدوات النص (كما في التطبيق، بلا بسملة: التطبيق يرسل الكلمات بعدها) ----
export const sura = (s) => Q.surahs[s - 1];
export function rangeWords(s, from, to) { const o = []; for (let a = from; a <= to; a++) sura(s).a[a - 1].split(' ').forEach((w, i) => { if (!isMark(w)) o.push({ a, i, w }); }); return o; }
const pageOf = (s, a) => sura(s).p[a - 1];
const pageSpan = (s, p) => { const P = sura(s).p; let f = 0, t = 0; P.forEach((x, k) => { if (x === p) { if (!f) f = k + 1; t = k + 1; } }); return [f, t]; };
/* مقطع الصفحة كما يحدده التطبيق عند الضغط على زر التسجيل (pagePassage): آيات السورة الغالبة فيها */
export function pagePassage(pg) {
  const cnt = {}, all = [];
  Q.surahs.forEach((su, si) => su.p.forEach((p, ai) => { if (p === pg) { cnt[si + 1] = (cnt[si + 1] || 0) + 1; all.push([si + 1, ai + 1]); } }));
  const s0 = +Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a] || b - a)[0], as = all.filter((x) => x[0] === s0).map((x) => x[1]);
  return { s: s0, from: Math.min(...as), to: Math.max(...as) };
}
export function readWav(p) { const b = fs.readFileSync(p); const d = b.indexOf('data', 12); const o = d > 0 ? d + 8 : 44; const i16 = new Int16Array(b.buffer, b.byteOffset + o, (b.length - o) >> 1); return Float32Array.from(i16, (v) => v / 32768); }

const MARK_CLS = { sub: 'err', omit: 'err', fixed: 'fx', skip: 'skip' };
let SID = 0;
/* opt: { pcm, passage:{s,from,to}, lock, slow, stopAt (ثانية يُضغط فيها الإيقاف), debug }
   يعيد: { log:[أحداث التطبيق بأوقاتها], live:{rc, disp, errs}, final:{rc, score, sig, ...}, shows:[متى ظهرت أول كلمة بعد كل انتقال] } */
export async function runReal(opt) {
  INF.slow = opt.slow || 1; INF.n = 0; INF.ms = 0; INF.max = 0; DBG.on = !!opt.debug; DBG.lines = [];
  let sid = ++SID, rc = { ...opt.passage }, ws = rangeWords(rc.s, rc.from, rc.to), W = null;
  let marks = [], pos = 0, wrongAt = -1, jumpSeq = 0, stopped = false, finalMsg = null, moves = [];
  const log = [], shows = [], frames = []; let pendShow = null, lastDisp = '', lastHeard = '';
  const at = () => +(FEED / SR).toFixed(1);
  const tok = (i) => { const w = W && W[i]; return w ? (w.srcs?.[0] ?? i) : ws.length; };
  const disp = () => ws.map((x, j) => (j < pos && marks[j] !== 'skip') ? (marks[j] === 'err' ? 'E' : marks[j] === 'fx' ? 'f' : 'o') : j === wrongAt ? 'W' : (marks[j] === 'skip' && j < pos ? 's' : '.')).join('');
  const start = (extra = {}) => post({ type: 'start', sid, s: rc.s, lock: !!opt.lock, free: !opt.lock, tokens: ws.map((x) => x.w), ayahOf: ws.map((x) => x.a), raws: ws.map((x) => x.i), sampleRate: SR, ...extra });
  const retarget = (s, f, t, why) => {
    rc = { s, from: f, to: t }; ws = rangeWords(s, f, t); W = null; marks = []; pos = 0; wrongAt = -1; jumpSeq = 0; sid = ++SID; finalMsg = null;
    pendShow = { why, at: at() };
    start({ resume: true, free: true });
  };
  const onLocate = (m) => {
    if (stopped) return;
    if (m.s === rc.s && m.a >= rc.from && m.a <= rc.to) return;
    if (m.s === rc.s && m.a > rc.to && pageOf(m.s, m.a) <= pageOf(rc.s, rc.to) + 1) {
      const to2 = pageSpan(m.s, pageOf(m.s, m.a))[1], more = rangeWords(rc.s, rc.to + 1, to2);
      log.push(`${at()}s إلحاق حتى الآية ${to2}`); rc.to = to2; ws = ws.concat(more);
      post({ type: 'extend', sid, tokens: more.map((x) => x.w), ayahOf: more.map((x) => x.a), raws: more.map((x) => x.i) });
      return;
    }
    const [f, t] = pageSpan(m.s, pageOf(m.s, m.a));
    log.push(`${at()}s انتقال إلى ${sura(m.s).name} ${m.a}:${m.i}` + (m.next ? ' (السورة التالية)' : '') + (m.sum ? ` [قبله ${m.sum.reached}/${m.sum.words}]` : ''));
    moves.push({ at: at(), to: [m.s, m.a, m.i] });
    retarget(m.s, f, t, `${sura(m.s).name} ${m.a}:${m.i}`);
  };
  onMsg = (m) => {
    if (m.type === 'error') { log.push(`${at()}s خطأ: ${m.msg}`); return; }
    if (m.sid != null && m.sid !== sid) return;
    if (m.type === 'words') { W = m.words; return; }
    if (m.type === 'locate') return onLocate(m);
    if (m.type !== 'state') return;
    if (m.final) { finalMsg = m; if (stopped) return; }
    else {
      /* onFollow */
      const posN = tok(m.ptr);
      m.marks.forEach((x, i) => { const c = MARK_CLS[x[0]], j = tok(i); if (c) marks[j] = c; else if (x[0] && marks[j] === 'skip') marks[j] = undefined; });
      const jumped = (m.jumps || 0) !== jumpSeq; jumpSeq = m.jumps || 0;
      if (posN > pos || (jumped && posN !== pos)) pos = posN;
      const cur = m.marks[m.ptr]; wrongAt = cur && cur[1].length ? posN : -1;
      const d = disp();
      if (pendShow && /[oEf]/.test(d)) { shows.push({ ...pendShow, shown: at() }); pendShow = null; }
      if (d !== lastDisp || (opt.debug && (m.heard !== lastHeard || opt.debug > 1))) { lastDisp = d; lastHeard = m.heard; frames.push({ at: at(), a: m.audioSec, d, ay: ws.map((x) => x.a), heard: m.heard, ms: Math.round(m.ms) }); }
      /* extendAhead */
      if (!stopped && rc.to < sura(rc.s).p.length) {
        const lastA = ws.findIndex((y) => y.a === rc.to);
        if (pos >= Math.min(lastA, ws.length - 8)) {
          const t2 = pageSpan(rc.s, pageOf(rc.s, rc.to + 1))[1], more = rangeWords(rc.s, rc.to + 1, t2);
          log.push(`${at()}s إلحاق مسبق حتى الآية ${t2}`); rc.to = t2; ws = ws.concat(more);
          post({ type: 'extend', sid, tokens: more.map((y) => y.w), ayahOf: more.map((y) => y.a), raws: more.map((y) => y.i) });
        }
      }
    }
    /* من المصحف: إتمام السورة ينقل للتالية دون وقف التسجيل */
    if (m.final && m.done && m.report && !opt.lock && !stopped && rc.s < 114 && rc.to >= sura(rc.s).a.length) onLocate({ s: rc.s + 1, a: 1, i: 0, next: true, sum: m.report });
  };
  start();
  const pcm = opt.pcm, CH = 1600, total = Math.min(pcm.length, Math.floor((opt.stopAt || 1e9) * SR));
  const T0 = realNow();
  FEED = 0;
  for (let p = 0; p < total; p += CH) {
    FEED = Math.min(total, p + CH); post({ type: 'audio', pcm: pcm.slice(p, FEED) });
    const due = T0 + (FEED / SR) * 1000, w = due - realNow(); if (w > 0) await sleep(w);
  }
  await sleep(300);
  const live = { rc: { ...rc }, disp: disp(), errs: marks.filter((c) => c === 'err').length, words: ws.slice() };
  stopped = true; finalMsg = null; post({ type: 'stop', sid });
  for (let k = 0; k < 600 && !finalMsg; k++) await sleep(50);
  const fin = finalMsg, r = fin?.report, SIG = { ok: 'o', omit: 'X', sub: 'S', fixed: 'f', skip: 's', hint: 'h', man: 'm' };
  const final = { rc: { ...rc }, score: r?.score, words: r?.words, reached: r?.reached, omit: r?.omit, sub: r?.sub, fixed: r?.fixed, skip: r?.skip, hes: r?.hes, a0: r?.a0, a1: r?.a1, lo: r?.lo, hi: r?.hi,
    sig: fin ? fin.marks.map((m) => (SIG[m[0]] || '-') + (m[2] ? '~' : '')).join('') : '', sigA: fin ? fin.marks.map((m) => (SIG[m[0]] || '.') + (m[2] ? '~' : '')) : [], ay: (W || []).map((x) => x.ayah), notes: (r?.notes || []).map((n) => `${n.kind}@${n.ayah}:${n.word}${n.said?.length ? '(' + n.said.join(',') + ')' : ''}`) };
  return { log, live, final, shows, frames, moves, inf: { n: INF.n, avg: Math.round(INF.ms / Math.max(1, INF.n)), max: Math.round(INF.max) }, dbg: DBG.lines.slice() };
}
/* عرض مختصر لنتيجة تجربة */
/* العلامات مجمّعة بالآية (تُحذف الآيات التي لم يُقرأ منها شيء): 13[ooooE] 14[oo] */
export const byAyah = (cs, ay) => { const g = new Map(); cs.forEach((c, j) => { const a = ay[j] ?? '?'; g.set(a, (g.get(a) || '') + c); }); return [...g].filter((x) => /[^.s\-]/.test(x[1])).map((x) => `${x[0]}[${x[1]}]`).join(' ') || '—'; };
export function show(name, R, { frames = false } = {}) {
  const w = R.live.words, lab = (d) => d.replace(/\.+$/, ''), wa = w.map((x) => x.a), A = (d) => byAyah([...d], wa);
  console.log(`\n■ ${name}`);
  for (const l of R.log) console.log('   ' + l);
  for (const s of R.shows) console.log(`   أول كلمة ظهرت بعد الانتقال إلى ${s.why}: ${s.shown}s (الانتقال ${s.at}s)`);
  console.log(`   الشاشة قبل الإيقاف: ${sura(R.live.rc.s).name} ${R.live.rc.from}–${R.live.rc.to} | ${A(R.live.disp)} | أخطاء ظاهرة ${R.live.errs}`);
  const bad = []; [...R.live.disp].forEach((c, j) => { if (c === 'E' || c === 's' || c === 'W' || c === 'f') bad.push(`${c}:${w[j].a}:${w[j].w}`); });
  if (bad.length) console.log('     ' + bad.join('  '));
  console.log(`   النهائي: درجة ${R.final.score} | ${R.final.reached}/${R.final.words} | ناقص ${R.final.omit} مبدل ${R.final.sub} مصحح ${R.final.fixed} لم‌تُسمع ${R.final.skip} تردد ${R.final.hes} | آيات ${R.final.a0}–${R.final.a1} | ${byAyah(R.final.sigA, R.final.ay)}`);
  if (R.final.notes.length) console.log('     ' + R.final.notes.join('  '));
  console.log(`   النموذج: ${R.inf.n} قراءة، متوسط ${R.inf.avg}ms، أقصى ${R.inf.max}ms`);
  if (frames) for (const f of R.frames) console.log(`     ${String(f.at).padStart(5)}s ${(f.ay ? byAyah([...f.d], f.ay) : lab(f.d)).padEnd(34)} «${f.heard.split(' ').slice(-6).join(' ')}» ${f.ms}ms`);
  if (R.dbg.length) console.log(R.dbg.map((l) => '     · ' + l).join('\n'));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = Object.fromEntries(process.argv.slice(3).map((x) => x.split('=')));
  const all = readWav(process.argv[2]), t0 = +(arg.t0 || 0), t1 = +(arg.t1 || all.length / SR);
  const passage = arg.page ? pagePassage(+arg.page) : { s: +(arg.s || 2), from: +(arg.from || 1), to: +(arg.to || 5) };
  const R = await runReal({ pcm: all.subarray(Math.floor(t0 * SR), Math.floor(t1 * SR)), passage, lock: arg.lock === '1', slow: +(arg.slow || 1), debug: +(arg.v || 0) });
  show(`${path.basename(process.argv[2])} [${t0}–${t1.toFixed(1)}s] من ${sura(passage.s).name} ${passage.from}–${passage.to}${arg.slow ? ' · أبطأ ×' + arg.slow : ''}`, R, { frames: arg.f === '1' });
  process.exit(0);
}
