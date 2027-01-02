/* «الخيط الأبيض»: يومٌ من خمسة مواقف ينسج بساطًا، ثم الرواية، ثم خيطٌ يُشدّ بفعلٍ حقيقي.
   الإجابات تبقى في الجهاز. البساط الكبير يستقبل رقم الخيط وموضعه ونوعه فقط (supabase/khayt.sql). */
(function () {
'use strict';
const $ = s => document.querySelector(s);
const D = JSON.parse($('#data').textContent);
const URL_ = 'https://lilooalhiyek-alt.github.io/dinyah/khayt/';
const API = { u: 'https://gbyudwryjoprrzcbffif.supabase.co/rest/v1/rpc/', k: 'sb_publishable_hnvlK5COp72xZ1p_c4-E5Q_fuMlKyZW' }; // المفتاح العام فقط
const ALL = 1193;                                   // ١٤٤٨ − ٢٥٥
const EVE = '2027-01-22', MAWLID = '2027-01-23';    // ١٤ و١٥ شعبان ١٤٤٨ (أم القرى)
const PER_DAY = 3, B = 13, E = 3;

const ar = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
const day_ = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(t || new Date());
const diff = (a, b) => Math.round((Date.parse(b + 'T00:00Z') - Date.parse(a + 'T00:00Z')) / 864e5);
const rnd = n => Math.floor(Math.random() * n);
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const vib = n => { try { navigator.vibrate && navigator.vibrate(n); } catch (e) {} };
const hex = n => { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map(x => x.toString(16).padStart(2, '0')).join(''); };
const uuid = () => { const h = hex(16); return h.slice(0, 8) + '-' + h.slice(8, 12) + '-4' + h.slice(13, 16) + '-a' + h.slice(17, 20) + '-' + h.slice(20, 32); };
// «خيط» مع العدد: ٣ إلى ١٠ خيوط، وما بعدها خيطًا
const khayt = n => n === 1 ? 'خيطٌ واحد' : n === 2 ? 'خيطان' : n % 100 >= 3 && n % 100 <= 10 ? ar(n) + ' خيوط' : n % 100 >= 11 ? ar(n) + ' خيطًا' : ar(n) + ' خيط';
const days = n => n === 1 ? 'يومٌ واحد' : n === 2 ? 'يومان' : n <= 10 ? ar(n) + ' أيام' : ar(n) + ' يومًا';

/* الحفظ على الجهاز */
const KEY = 'khayt:v1';
let S = { dev: '', seen: [], threads: [], pledge: null, last: null, forty: null, plays: 0 };
try { S = Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
if (!S.dev) { S.dev = hex(16); save(); }

/* حجم الخط */
let fs = 1; try { fs = +localStorage.getItem('khayt-display') || 1; } catch (e) {}
const applyFs = () => { document.documentElement.dataset.fs = fs; $('#aa').setAttribute('aria-label', 'حجم الخط: ' + ['عادي', 'كبير', 'كبير جدًا'][fs - 1] + '. اضغط للتغيير'); };
applyFs(); $('#aa').onclick = () => { fs = fs % 3 + 1; try { localStorage.setItem('khayt-display', fs); } catch (e) {} applyFs(); };
document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });

/* البساط الكبير: الاتصال */
const G = { ok: null, total: 0 };
async function rpc(f, b) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 9000);
  try {
    const r = await fetch(API.u + f, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: API.k }, body: JSON.stringify(b || {}), signal: c.signal });
    if (!r.ok) throw new Error(r.status); return await r.json();
  } finally { clearTimeout(t); }
}
let syncing = null;
function sync() {
  return syncing || (syncing = (async () => {
    try {
      for (const t of S.threads) {
        if (t.n !== undefined) continue;
        const r = await rpc('khayt_add', { p_tid: t.tid, p_place: t.p, p_virtue: t.v, p_dev: S.dev, p_day: t.d });
        if (r.ok) t.n = r.n; else if (r.why === 'busy') break; else t.n = 0; // 0: لم يُحسب (تجاوز حدّ اليوم)
        save();
      }
      const c = await rpc('khayt_count'); G.total = c.total; G.ok = true;
    } catch (e) { if (G.ok === null) G.ok = false; }
  })().finally(() => { syncing = null; }));
}
const mine = () => S.threads.filter(t => t.n > 0).map(t => t.n);
const todayCount = () => S.threads.filter(t => t.d === day_()).length;
const pos = n => (n - 1) % ALL + 1;                 // بعد الاكتمال يُفرش بساط جديد
const filled = () => G.total ? pos(G.total) : 0;

/* العرض */
const R = new Rug($('#rug')), box = $('#rugbox'), tx = $('#tx'), op = $('#op'), ex = $('#ex'), foot = $('#foot');
let view = '';
function put(html, ops, o) {
  o = o || {};
  tx.innerHTML = '<div class="fade">' + html + '</div>'; op.textContent = ''; op.classList.remove('wait'); ex.textContent = '';
  (ops || []).forEach(x => {
    const e = document.createElement(x.href ? 'a' : 'button'); e.className = x.c || 'btn'; e.innerHTML = x.t;
    if (x.href) { e.href = x.href; if (/^https:\/\/wa\.me/.test(x.href)) { e.target = '_blank'; e.rel = 'noopener'; } } else e.type = 'button';
    if (x.f) e.addEventListener('click', () => x.f(e)); op.appendChild(e);
  });
  box.hidden = !!o.norug; box.classList.toggle('tall', !!o.tall); foot.hidden = !!o.nofoot; $('#back').hidden = !o.back;
  if (!o.keep) scrollTo(0, 0);
}
const label = t => $('#rug').setAttribute('aria-label', t);
let depth = 0;
function nav(h) { if (location.hash !== h) { history.pushState({ d: ++depth }, '', h || location.pathname + location.search); } route(); }
function route() {
  const h = location.hash; R.run_++;
  (h === '#bisat' ? big : h === '#arbaeen' ? forty : h === '#ahd' ? ahd : h === '#masadir' ? about : home)();
}
addEventListener('popstate', e => { depth = e.state && e.state.d || 0; $('#sheet').hidden = true; route(); });
$('#back').onclick = () => { if (depth > 0) history.back(); else { history.replaceState(null, '', location.pathname + location.search); route(); } };
foot.innerHTML = '<button type="button" id="fMas">عن التجربة والمصادر</button><br>من إنتاج <b>مجموعات أثر</b><a href="../athar/">تطبيقاتنا الدينية والتواصل معنا</a>';
$('#fMas').onclick = () => nav('#masadir');

/* البداية */
const isMawlid = () => { const t = day_(), h = +new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', hour12: false }).format(new Date()); return t === MAWLID || (t === EVE && h >= 17); };
function home() {
  view = 'home';
  if (S.pledge) return pending();
  R.set([0, 1, 2, 3, 4].map(b => ({ b, v: S.plays % 4 }))).paint(E + 2 * B + 7).show(); label('بساطٌ على النول، نُسج بعضه');
  put('<h1 class="ttl">الخيط الأبيض</h1><p class="q">' + (isMawlid() ? 'متباركين بمولد صاحب الزمان (عج)' : 'هديةُ المولد بساطٌ يُنسج من يومٍ عادي.') + '</p><p class="s">خمسة مواقف. الجواب كما هو، لا كما ينبغي.</p>',
    [{ t: S.plays ? 'بساطُ يومٍ جديد' : 'نبدأ', f: start }]);
  strips();
}
function strips() {
  const draw = () => {
    if (view !== 'home') return; ex.textContent = '';
    const a = document.createElement('button'); a.type = 'button'; a.className = 'big';
    const f = filled();
    a.innerHTML = '<span class="rw"><span>البساط الكبير</span><span>' + (G.ok ? f ? ar(f) + ' من ' + ar(ALL) : 'ينتظر أول خيط' : '') + '</span></span>' +
      (G.ok ? '<span class="tk"><i style="width:' + (f / ALL * 100).toFixed(2) + '%"></i></span>' : '') +
      '<span class="s">' + bigLine() + '</span>';
    a.onclick = () => nav('#bisat'); ex.appendChild(a);
    const b = document.createElement('button'); b.type = 'button'; b.className = 'big'; const n = S.forty ? S.forty.done.length : 0;
    b.innerHTML = '<span class="rw"><span>أربعون صباحًا</span><span>' + (n ? ar(n) + ' من ٤٠' : '') + '</span></span><span class="s">دعاء العهد كل صباح، ومعه خيط.</span>';
    b.onclick = () => nav('#arbaeen'); ex.appendChild(b);
  };
  draw(); if (G.ok === null) sync().then(draw);
}
function bigLine() {
  const left = diff(day_(), EVE);
  if (G.total >= ALL && filled() === ALL) return 'اكتمل البساط، وطلع عليه الفجر.';
  return 'خيطٌ لكل سنةٍ من عمره الشريف.' + (left > 0 ? ' باقي ' + days(left) + ' على ليلة المولد.' : '');
}

/* خيطٌ ينتظر من زيارةٍ سابقة */
const sit = (p, id) => D.places[p].s.find(s => s.id === id);
function pending() {
  const g = S.pledge, s = sit(g.p, g.id); R.set(g.bands).paint(R.H).show(); label('بساطٌ فيه خيطٌ ينتظر الشدّ');
  put('<p class="s">خيطٌ ينتظر الشدّ</p><h1 class="hs">' + s[g.w] + '</h1><p class="s">هديةً لصاحب الزمان (عج)</p>',
    [{ t: 'تمّ الفعل', f: done }, { t: 'لم يتيسّر بعد', c: 'btn sec', f: e => { e.textContent = 'محفوظٌ هنا إلى أن يتمّ'; } }, { t: 'أتركه وأبدأ بساطًا جديدًا', c: 'ln', f: () => { S.pledge = null; save(); home(); } }]);
  strips();
}

/* اليوم: خمسة مواقف */
let day = null;
function start() {
  const pick = D.places.map(p => {
    let pool = p.s.filter(s => !S.seen.includes(s.id));
    if (!pool.length) { S.seen = S.seen.filter(id => !p.s.some(s => s.id === id)); pool = p.s; }
    return pool[rnd(pool.length)];
  });
  day = { i: 0, s: pick, l: [] };
  history.pushState({ d: ++depth }, '', '#yawm'); view = 'day';
  op.textContent = ''; ex.textContent = ''; foot.hidden = true; $('#back').hidden = false; scrollTo({ top: 0, behavior: 'smooth' });
  R.unweave(650, () => { if (view !== 'day') return; R.set(pick.map((s, b) => ({ b, v: D.places[b].s.indexOf(s), l: 0 }))).show(); ask(); });
}
function ask() {
  const i = day.i, s = day.s[i];
  put('<p class="s">' + ar(i + 1) + ' من ٥</p><h1 class="h">' + D.places[i].in + '</h1><p class="q">' + s.q + '</p>',
    shuffle(s.o).map(o => ({ t: o[0], c: 'opt', f: e => choose(e, o[1]) })), { nofoot: 1, back: 1 });
}
function choose(e, l) {
  if (op.classList.contains('wait')) return; op.classList.add('wait'); e.style.boxShadow = 'inset 0 0 0 2px var(--ivory)'; vib(8);
  [...op.children].forEach(b => { if (b !== e) b.style.opacity = .35; });
  const i = day.i; day.l[i] = l; R.bands[i].l = l;
  R.weave(i < 4 ? E + (i + 1) * B : R.H, 950, () => {
    if (view !== 'day') return; vib(14); label('البساط بعد ' + ar(i + 1) + ' من ٥ مواقف'); day.i++; day.i < 5 ? ask() : reveal();
  });
}

/* المفاجأة */
function reveal() {
  S.plays++; day.s.forEach(s => { if (!S.seen.includes(s.id)) S.seen.push(s.id); }); save();
  put('<p class="r">&nbsp;<br>&nbsp;</p>', [], { nofoot: 1, back: 1 });
  R.light(2700, () => {
    if (view !== 'day') return;
    put('<p class="r">«أَنْ يَمْشِيَ فِي أَسْوَاقِهِمْ<br>وَيَطَأَ بُسُطَهُمْ»</p><p class="s">الإمام الصادق (ع) في صاحب هذا الأمر<br>الكافي، ج١، باب في الغيبة، ح٤</p>', [{ t: 'وهذا بساطُ يومي', f: threads }], { nofoot: 1, back: 1 });
  });
}
function threads() {
  const loose = [0, 1, 2, 3, 4].filter(i => day.l[i] > 0).sort((a, b) => day.l[b] - day.l[a]), L = (loose.length ? loose : shuffle([0, 1, 2, 3, 4])).slice(0, 3);
  label('بساط اليوم مكتمل، وفيه خيوطٌ مرتخية بحسب الأجوبة');
  put('<p class="b">شبّهه الإمام (ع) بيوسف: خاطبه إخوته وتاجروه، ولم يعرفوه حتى قال: أنا يوسف.</p><h1 class="hs">' + (loose.length ? 'أيُّ خيطٍ أشدّه هديةً لمولده؟' : 'بساطٌ مشدود. أيُّ خيطٍ أُهديه لمولده؟') + '</h1>',
    L.map(i => ({ t: '<span>خيط ' + D.places[i].th + '<small>' + day.s[i].s + '</small></span>', c: 'opt', f: () => act(i) })), { nofoot: 1, back: 1 });
}
function nahj(v) { const w = D.virtues.map((x, i) => '<i' + (i === v ? ' class="on"' : '') + '>' + x[1] + '</i>'); return '<p class="r m">«أَعِينُونِي ' + w[0] + ' ' + w[1] + '، ' + w[2] + ' ' + w[3] + '»</p><p class="s">أمير المؤمنين (ع)، نهج البلاغة، الكتاب\u00a0٤٥</p>'; }
function act(i) {
  const s = day.s[i], v = D.virtues[s.v];
  const go = w => () => { S.pledge = { p: i, id: s.id, w, at: day_(), bands: R.bands.map(x => ({ b: x.b, v: x.v, l: x.l })) }; save(); w === 'now' ? doing() : later(); };
  put(nahj(s.v) + '<h1 class="hs">خيطُ ' + v[0] + ': ' + v[2] + '</h1>',
    [{ t: '<span><b>الآن</b><br>' + s.now + '</span>', c: 'opt', f: go('now') }, { t: '<span><b>خلال يوم</b><br>' + s.day + '</span>', c: 'opt', f: go('day') }, { t: 'أختار خيطًا آخر', c: 'ln', f: threads }], { nofoot: 1, back: 1 });
}
const wa = t => 'https://wa.me/?text=' + encodeURIComponent(t);
function doing() {
  const g = S.pledge, s = sit(g.p, g.id);
  put('<p class="s">هديةً لصاحب الزمان (عج)</p><h1 class="hs">' + s.now + '</h1><p class="s">البساط ينتظر. الخيط يُشدّ بعد الفعل.</p>', [{ t: 'تمّ الفعل', f: done }, { t: 'أعود إليه لاحقًا', c: 'btn sec', f: () => nav('') }], { nofoot: 1, back: 1 });
}
function later() {
  const g = S.pledge, s = sit(g.p, g.id);
  put('<p class="s">هديةً لصاحب الزمان (عج)</p><h1 class="hs">' + s.day + '</h1><p class="s">محفوظٌ هنا. عند العودة يسأل البساط: هل تمّ؟</p>',
    [{ t: 'أرسل التذكير لنفسي في واتساب', href: wa('خيطي اليوم هديةً لصاحب الزمان (عج):\n' + s.day + '\n\nإذا تمّ، أشدّه هنا:\n' + URL_) }, { t: 'تمّ الفعل', c: 'btn sec', f: done }, { t: 'إلى البداية', c: 'ln', f: () => nav('') }], { nofoot: 1, back: 1 });
}

/* شدّ الخيط وانضمامه */
function done() {
  const g = S.pledge; if (!g) return; const s = sit(g.p, g.id), over = todayCount() >= PER_DAY; view = 'done'; vib(20);
  let t = null; if (!over) { t = { tid: uuid(), p: g.p, v: s.v, d: day_() }; S.threads.push(t); }
  S.last = { bands: g.bands.map(x => ({ b: x.b, v: x.v, l: 0 })), p: g.p, v: s.v, tid: t && t.tid }; S.pledge = null; save();
  if (R.bands.length !== 5 || R.wo < R.H) R.set(g.bands).paint(R.H).show();
  put('<p class="s">يُشدّ الخيط</p>', [], { nofoot: 1, back: 1 }); label('انشدّ الخيط، وطلع فجره في البساط');
  const ready = t ? sync() : Promise.resolve(), wait = new Promise(r => setTimeout(r, 6000));
  R.tighten(g.p, 1100, () => { Promise.race([ready, wait]).then(() => { if (view === 'done') joined(t, over); }); });
}
function joined(t, over) {
  const more = todayCount() < PER_DAY, n = t && t.n > 0 ? t.n : 0, k = n ? pos(n) : 0;
  const ops = [{ t: 'بطاقتي', f: card }, { t: 'أرى البساط الكبير', c: 'btn sec', f: () => nav('#bisat') }];
  if (more) ops.push({ t: 'بساطُ يومٍ جديد', c: 'ln', f: () => { nav(''); } });
  put(n ? '<p class="num"><small>خيطك رقم</small>' + ar(k) + '</p><p class="b">للسنة ' + ar(k) + ' من عمره الشريف، وكانت بدايتها في شعبان ' + ar(254 + k) + ' هـ.</p>'
    : '<h1 class="h">انشدّ الخيط</h1><p class="b">' + (over || (t && t.n === 0) ? 'نُسجت ثلاثة خيوطٍ اليوم في البساط الكبير، وهذا حدّ اليوم. والعمل لا يضيع.' : 'محفوظٌ في جهازك، وينضمّ إلى البساط الكبير عند عودة الاتصال.') + '</p>',
    ops, { back: 1 });
}

/* البساط الكبير */
const TALL = [0, 1, 2, 3, 4, 0, 1, 2, 3, 4].map((b, i) => ({ b, v: i < 5 ? 0 : [1, 1, 3, 1, 1][b] }));
function big() {
  view = 'big'; R.set(TALL, { S: 14, Y: 11.2 }).paint(R.H).show(); label('البساط الكبير');
  const draw = () => {
    if (view !== 'big') return; const f = filled(), full = f === ALL, rugs = Math.ceil(G.total / ALL), m = mine().filter(n => Math.ceil(n / ALL) === rugs).map(pos);
    if (!G.ok) {
      put('<h1 class="h">البساط الكبير</h1><p class="b">' + (G.ok === null ? 'لحظة، يُفرش البساط.' : 'تعذّر الاتصال بالبساط. خيوطك محفوظةٌ في جهازك، وتنضمّ إليه عند عودة الاتصال.') + '</p>', G.ok === null ? [] : [{ t: 'أحاول مرة أخرى', c: 'btn sec', f: () => { G.ok = null; draw(); sync().then(draw); } }], { back: 1, tall: 1 }); return;
    }
    const left = diff(day_(), EVE), rest = ALL - f;
    put(full ? '<h1 class="ttl">طلع الفجر</h1><p class="b">اكتمل البساط: ' + ar(ALL) + ' خيطًا، خيطٌ لكل سنةٍ من عمره الشريف. والخيط القادم يفتح بساطًا جديدًا.</p>'
      : !f ? '<h1 class="h">البساط ينتظر أول خيط</h1><p class="b">' + ar(ALL) + ' خيطًا، خيطٌ لكل سنةٍ من عمره الشريف. كلُّ خيطٍ فعلٌ تمّ، وكلُّ فعلٍ يرفع الفجر قليلًا.' + (left > 0 ? ' باقي ' + days(left) + ' على ليلة المولد.' : '') + '</p>'
      : '<h1 class="num">' + ar(f) + '<small>من ' + ar(ALL) + ' خيطًا' + (rugs > 1 ? ' في البساط ' + ar(rugs) : '') + '</small></h1><p class="b">كلُّ خيطٍ فعلٌ تمّ، وكلُّ فعلٍ يرفع الفجر قليلًا. باقي ' + khayt(rest) + (left > 0 ? '، و' + days(left) + ' على ليلة المولد' : '') + '.</p>' + (m.length ? '<p class="s">خيوطي: ' + m.map(ar).join('، ') + '</p>' : ''),
      [{ t: S.pledge ? 'أشدّ خيطي المنتظر' : 'أنسج خيطًا', f: () => nav('') }, { t: 'أدعو غيري في واتساب', c: 'btn sec', href: wa('بساطٌ لمولد صاحب الزمان (عج) يُنسج من أفعالنا 🤍\n' + (full ? 'اكتمل الأول، وبدأ بساطٌ جديد.' : f ? 'وصل ' + khayt(f) + ' من ' + ar(ALL) + '.' : 'وينتظر أول خيط.') + ' خمسة مواقف من يومٍ عادي، والمفاجأة في آخرها:\n' + URL_) }], { back: 1, tall: 1 });
    label('البساط الكبير: ' + ar(f) + ' من ' + ar(ALL) + ' خيطًا. ما تحت الخيط الأبيض فجر، وما فوقه ليل');
    const to = f / ALL, top = () => R.show().thread().marks(m.map(n => (n - .5) / ALL));
    R.anim(Math.min(2200, 700 + to * 1800), q => { const e = 1 - Math.pow(1 - q, 3); R.dawn(to * e).show().thread(); }, top);
  };
  const was = G.total; if (G.ok) draw(); else { G.ok = null; draw(); }
  const first = G.ok; sync().then(() => { if (!first || G.total !== was) draw(); });
}

/* أربعون صباحًا */
function forty() {
  view = 'forty'; const F = S.forty, n = F ? Math.min(40, F.done.length) : 0, t = day_(), did = F && F.done.includes(t), last = n ? F.done[F.done.length - 1] : null;
  const gap = n && !did ? diff(last, t) - 1 : 0;
  R.set([0, 1, 2, 3, 4].map(b => ({ b, v: 1 }))).paint(R.H).dawn(n / 40).show().thread(); label('بساط الأربعين: ' + ar(n) + ' من ٤٠ صباحًا');
  const hd = '<p class="r m">«مَنْ دَعَا إِلَى اللهِ أَرْبَعِينَ صَبَاحًا بِهَذَا الْعَهْدِ كَانَ مِنْ أَنْصَارِ قَائِمِنَا»</p><p class="s">الإمام الصادق (ع)، بحار الأنوار، ج٥٣، ص٩٥</p>';
  if (n >= 40) return put('<h1 class="ttl">تمّ الأربعون</h1><p class="b">أربعون صباحًا بالعهد، وطلع الفجر على البساط. تقبّل الله.</p>' + hd, [{ t: 'أبدأ أربعين جديدة', c: 'btn sec', f: () => { S.forty = null; save(); forty(); } }], { back: 1 });
  put('<h1 class="h">' + (n ? 'الصباح ' + ar(did ? n : n + 1) + ' من ٤٠' : 'أربعون صباحًا') + '</h1>' + (n ? '<p class="b">' + (did ? 'تمّ صباح اليوم. وخيطٌ واحد يُتمّ العهد بالعمل.' : gap > 0 ? 'فات ' + (gap === 1 ? 'صباح' : gap === 2 ? 'صباحان' : ar(gap) + (gap <= 10 ? ' صباحات' : ' صباحًا')) + '. الخيار: إكمالٌ من حيث وقف العدد، أو بدايةٌ جديدة.' : 'العهد بعد صلاة الفجر، والخيط الأبيض في الأفق.') + '</p>' : hd + '<p class="b">' + plan() + '</p>'),
    did ? [{ t: 'أنسج خيط اليوم', f: () => nav('') }, { t: 'أقرأ الدعاء', c: 'btn sec', f: () => nav('#ahd') }] : [{ t: 'أقرأ دعاء العهد', f: () => nav('#ahd') }].concat(gap > 0 ? [{ t: 'أبدأ من جديد', c: 'btn sec', f: () => { S.forty = null; save(); forty(); } }] : []), { back: 1 });
}
function plan() { return diff(day_(), MAWLID) >= 0 ? 'من يبدأ صباح المولد، السبت ٢٣ يناير، يُتمّها نحو ٢٤ رمضان، بعد ليالي القدر مباشرة. والبداية متاحة من أي صباح.' : 'البداية متاحة من أي صباح.'; }
function ahd() {
  view = 'ahd'; const did = S.forty && S.forty.done.includes(day_());
  put('<h1 class="h">دعاء العهد</h1><div class="ahd">' + D.ahd.map(p => '<p>' + p + '</p>').join('') + '</div><p class="b" style="margin-top:22px">ثم تضرب على فخذك الأيمن بيدك ثلاث مرات، وتقول في كل مرة:</p><p class="r">الْعَجَلَ الْعَجَلَ<br>يَا مَوْلَايَ يَا صَاحِبَ الزَّمَانِ</p><p class="s">مفاتيح الجنان. ومصدره مصباح الزائر، وفي بحار الأنوار ج٩٩ ص١١١.</p>',
    [did ? { t: 'تمّ صباح اليوم', c: 'btn sec', f: () => nav('#arbaeen') } : { t: 'قرأتُه هذا الصباح', f: () => { const F = S.forty || (S.forty = { start: day_(), done: [] }); if (!F.done.includes(day_())) F.done.push(day_()); save(); vib(20); history.replaceState(history.state, '', '#arbaeen'); route(); } }], { back: 1, norug: 1 });
}

/* المصادر */
function about() {
  view = 'about'; const li = (q, s, n) => '<li><p class="r">«' + q + '»</p><p class="s">' + s + '</p>' + (n ? '<p class="s">' + n + '</p>' : '') + '</li>';
  put('<h1 class="h">عن التجربة والمصادر</h1><div class="note b"><p>المواقف والأفعال من إعداد التطبيق، للتفكّر لا للفتوى، ولا حكم فيها على أحد.</p><p>تنقل التجربة الرواية كما وردت، ولا تقول إن الإمام (عج) مرّ بمكانٍ بعينه، ولا تنسب إليه قولًا.</p><p>الأجوبة تبقى في هذا الجهاز. ما يصل إلى البساط الكبير: أن خيطًا تمّ، وموضعه، ونوعه، ورمزٌ عشوائي للجهاز يمنع التكرار. بلا اسمٍ ولا رقم.</p><p>العدد ' + ar(ALL) + ' من سنة ٢٥٥ هـ، وهي المشهور في مولده (ع)، إلى ١٤٤٨ هـ.</p></div><ul class="src" style="margin-top:18px">' +
    li('فَمَا تُنْكِرُ هَذِهِ الْأُمَّةُ أَنْ يَفْعَلَ اللهُ جَلَّ وَعَزَّ بِحُجَّتِهِ كَمَا فَعَلَ بِيُوسُفَ، أَنْ يَمْشِيَ فِي أَسْوَاقِهِمْ وَيَطَأَ بُسُطَهُمْ، حَتَّى يَأْذَنَ اللهُ فِي ذَلِكَ لَهُ كَمَا أَذِنَ لِيُوسُفَ', 'الإمام الصادق (ع) لسدير الصيرفي. الكافي، ج١، كتاب الحجة، باب في الغيبة، ح٤.', 'وفي غيبة النعماني، باب ١٠، ح٤: «ويطأ فرشهم ولا يعرفونه».') +
    li('مَنْ سَرَّهُ أَنْ يَكُونَ مِنْ أَصْحَابِ الْقَائِمِ فَلْيَنْتَظِرْ، وَلْيَعْمَلْ بِالْوَرَعِ وَمَحَاسِنِ الْأَخْلَاقِ وَهُوَ مُنْتَظِرٌ', 'الإمام الصادق (ع). غيبة النعماني، باب ١١، ح١٦.') +
    li('وَلَكِنْ أَعِينُونِي بِوَرَعٍ وَاجْتِهَادٍ، وَعِفَّةٍ وَسَدَادٍ', 'أمير المؤمنين (ع). نهج البلاغة، الكتاب ٤٥.') +
    li('لَا يَرَى أَحَدُكُمْ إِذَا أَدْخَلَ عَلَى مُؤْمِنٍ سُرُورًا أَنَّهُ عَلَيْهِ أَدْخَلَهُ فَقَطْ، بَلْ وَاللهِ عَلَيْنَا، بَلْ وَاللهِ عَلَى رَسُولِ اللهِ', 'الإمام الصادق (ع). الكافي، ج٢، باب إدخال السرور على المؤمنين، ح٦.') +
    li('مَنْ دَعَا إِلَى اللهِ أَرْبَعِينَ صَبَاحًا بِهَذَا الْعَهْدِ كَانَ مِنْ أَنْصَارِ قَائِمِنَا', 'الإمام الصادق (ع). المزار لابن المشهدي، ومصباح الزائر، وعنهما بحار الأنوار ج٥٣ ص٩٥ وج٩٩ ص١١١.') + '</ul>',
    [], { back: 1, norug: 1 });
}

/* البطاقة */
async function card() {
  const L = S.last; if (!L) return; const t = S.threads.find(x => x.tid === L.tid), n = t && t.n > 0 ? pos(t.n) : 0, sh = $('#sheet'), inn = $('#sheetIn');
  inn.innerHTML = '<p class="s" style="text-align:center">لحظة، تُجهّز البطاقة.</p>'; sh.hidden = false; document.body.style.overflow = 'hidden';
  const close = () => { sh.hidden = true; document.body.style.overflow = ''; };
  try { await Promise.race([Promise.all(['700 90px "Reem Kufi"', '500 40px "IBM Plex Sans Arabic"', '400 46px Amiri'].map(f => document.fonts.load(f, 'الخيط الأبيض ١٢٣'))), new Promise(r => setTimeout(r, 3000))]); } catch (e) {}
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1350; const g = c.getContext('2d'); g.fillStyle = '#0b1a19'; g.fillRect(0, 0, 1080, 1350);
  const k = new Rug(document.createElement('canvas')); k.set(L.bands, { S: 11, Y: 9 }).paint(k.H); for (let y = E + L.p * B; y < E + (L.p + 1) * B; y++) { k.d[y] = 1; k.row(y); } k.show();
  g.drawImage(k.cv, 540 - k.cv.width / 2, 262); g.direction = 'rtl'; g.textAlign = 'center';
  const w = (s, y, f, col) => { g.font = f; g.fillStyle = col; g.fillText(s, 540, y); };
  w('الخيط الأبيض', 140, '700 96px "Reem Kufi"', '#f4eee3'); w('هديةُ المولد بساطٌ يُنسج من يومٍ عادي', 214, '500 38px "IBM Plex Sans Arabic"', '#a9bdb6');
  w(n ? 'خيطي رقم ' + ar(n) + ' من ' + ar(ALL) : 'خيطٌ في بساط المولد', 1030, '700 68px "Reem Kufi"', '#e0a93f');
  w('خيطُ ' + D.virtues[L.v][0] + (n ? '، للسنة ' + ar(n) + ' من عمره الشريف' : ''), 1094, '500 36px "IBM Plex Sans Arabic"', '#f4eee3');
  w('«وَلْيَعْمَلْ بِالْوَرَعِ وَمَحَاسِنِ الْأَخْلَاقِ وَهُوَ مُنْتَظِرٌ»', 1186, '400 50px Amiri', '#f3dca8'); w('الإمام الصادق (ع)، غيبة النعماني', 1234, '400 27px "IBM Plex Sans Arabic"', '#a9bdb6');
  w('مولد صاحب الزمان (عج)، ١٥ شعبان ١٤٤٨', 1302, '500 32px "IBM Plex Sans Arabic"', '#f4eee3');
  const blob = await new Promise(r => c.toBlob(r, 'image/png')), src = URL.createObjectURL(blob), file = new File([blob], 'al-khayt.png', { type: 'image/png' });
  const text = 'شددتُ خيطًا في بساط مولد صاحب الزمان (عج) 🤍\nخمسة مواقف من يومٍ عادي، والمفاجأة في آخرها:\n' + URL_;
  inn.textContent = ''; const im = new Image(); im.src = src; im.alt = 'بطاقة الخيط' + (n ? ' رقم ' + ar(n) : ''); inn.appendChild(im);
  const add = (tg, cls, tt, f) => { const e = document.createElement(tg); e.className = cls; e.textContent = tt; if (tg === 'button') e.type = 'button'; if (f) f(e); inn.appendChild(e); return e; };
  let can = false; try { can = navigator.canShare && navigator.canShare({ files: [file] }); } catch (e) {}
  if (can) add('button', 'btn', 'مشاركة البطاقة', e => e.onclick = () => navigator.share({ files: [file], text }).catch(() => {}));
  add('a', can ? 'btn sec' : 'btn', 'حفظ الصورة', e => { e.href = src; e.download = 'al-khayt.png'; });
  add('a', 'btn sec', 'أدعو غيري في واتساب', e => { e.href = wa(text); e.target = '_blank'; e.rel = 'noopener'; });
  add('button', 'ln', 'إغلاق', e => e.onclick = close); add('p', 's', 'أو بالضغط المطوّل على الصورة لحفظها.', e => e.style.textAlign = 'center');
}
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#sheet').hidden) { $('#sheet').hidden = true; document.body.style.overflow = ''; } });

route(); sync();
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.threads.some(t => t.n === undefined)) sync(); });
if ('serviceWorker' in navigator && /^https/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
