// يعيد تشغيل تسجيل حقيقي على المحرك الحقيقي والنموذج الحقيقي (كما في الجوال) ويطبع أثر المتابعة والنتيجة.
// يفيد عند بلاغ «خطأ في المتابعة»: نحوّل التسجيل ثم نرى ما سمعه المحرك كلمةً كلمة، قبل التعديل وبعده.
//   ffmpeg -i rec.m4a -ac 1 -ar 16000 -f f32le rec.f32
//   SPEED=1 node tools/sim/replay.mjs rec.f32 <سورة المقطع> <من آية> <إلى آية> [lock]
// المقطع = ما كان معروضاً عند بدء التسجيل (مثلاً البقرة ١–٥: 2 1 5). lock = مقطع مختار من نموذج التسميع (الافتراضي: من صفحة المصحف).
// SPEED=1 يشغّله بالزمن الحقيقي، وهو الأصدق لأن زمن النموذج هنا حقيقي. التسجيلات لا تُرفع إلى المستودع (خصوصية).
import fs from 'fs';
const [file, s, from, to, mode] = process.argv.slice(2);
if (!file || !to) { console.error('الاستعمال: SPEED=1 node tools/sim/replay.mjs rec.f32 <سورة> <من> <إلى> [lock]'); process.exit(1); }
const { run, rangeWords } = await import('./real.mjs');
const buf = fs.readFileSync(file);
const pcm = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
const r = await run('replay', { s: +s, from: +from, to: +to }, [], { mushaf: mode !== 'lock', pcm });
let last = '';
for (const x of run.trace) {
  const line = `ptr=${String(x.ptr).padStart(3)} التالية ${x.w} | سُمع: ${x.heard}${x.bad ? ' | ' + x.bad : ''}`;
  if (line !== last) console.log(`${String(x.a).padStart(6)}ث ${line}`);
  last = line;
}
const ws = rangeWords(r.rc.s, r.rc.from, r.rc.to);
console.log(`\nمقطع ${r.rc.s}:${r.rc.from}-${r.rc.to} | ${r.log.join(' , ') || 'بلا انتقال'} | قفزات ${r.jumps} | درجة ${r.score} | كلمات ${r.reached}/${r.words} | ناقص ${r.omit} مبدل ${r.sub} مصحح ${r.fixed} لم‌تُسمع ${r.skip} | آيات ${r.a0}-${r.a1}${r.errs.length ? ' | أخطاء: ' + r.errs.join('; ') : ''}`);
console.log([...r.sig.replace(/~/g, '')].map((c, i) => (ws[i] && c !== '-' ? `${ws[i].a}:${ws[i].w}=${c}` : null)).filter(Boolean).join('  '));
process.exit(0);
