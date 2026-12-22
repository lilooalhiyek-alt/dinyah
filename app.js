/* مثاني — تطبيق حفظ القرآن (نسخة الويب الأولى)
   البيانات حالياً محفوظة على الجهاز نفسه. ربط Supabase وبوت تيليجرام يجي في الخطوة الجاية من CONFIG تحت. */
{
const CONFIG = {
  appName: 'مثاني',
  supabaseUrl: 'https://gbyudwryjoprrzcbffif.supabase.co',
  supabaseAnonKey: 'sb_publishable_hnvlK5COp72xZ1p_c4-E5Q_fuMlKyZW',  // المفتاح العام فقط، مو مفتاح الخدمة
  telegramBot: 'mathani_quran_bot',  // بوت التنبيهات والتقارير
  loginDomain: 'lilooalhiyek-alt.github.io'  // بريد داخلي للدخول برقم الجوال (لا تُرسل له رسائل)
};

/* ---------- أدوات صغيرة ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const AR = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const ymd = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const QS = [21, 27, 34, 42];          // أحجام خط الآيات
const UIS = [18, 19, 21, 23];         // حجم خط الواجهة المرافق
const SIZE_NAMES = ['عادي', 'كبير', 'أكبر', 'كبير جداً'];
const DAYNAMES = ['سبت', 'أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة'];

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ---------- التخزين على الجهاز ---------- */
const LS = {
  get(k, d) { try { const v = localStorage.getItem('dn_' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('dn_' + k, JSON.stringify(v)); } catch { /* التخزين غير متاح */ } }
};
const fresh = () => ({
  v: 1, profile: null,
  settings: { size: 1, hc: false, taj: false, mode: 'show', lines: false, vib: 1, errSnd: true },
  groups: {}, subs: [], refl: {}, act: {}, mem: {}, page: 1
});
let S = Object.assign(fresh(), LS.get('state', {}));
S.settings = Object.assign(fresh().settings, S.settings);
const save = () => LS.set(Remote.on ? 'state_r' : 'state', S);
const touchDay = () => { S.act[ymd()] = (S.act[ymd()] || 0) + 1; save(); Remote.pushUD(); };

/* تسجيلات الصوت في IndexedDB (وبالذاكرة لو ما توفر) */
const memAudio = new Map();
const AudioStore = {
  db: null,
  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      try {
        const r = indexedDB.open('dinyah', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('audio');
        r.onsuccess = () => { this.db = r.result; res(this.db); };
        r.onerror = () => rej(r.error);
      } catch (e) { rej(e); }
    });
  },
  async put(k, blob) {
    memAudio.set(k, blob);
    try { const db = await this.open(); await new Promise((res, rej) => { const tx = db.transaction('audio', 'readwrite'); tx.objectStore('audio').put(blob, k); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); } catch { /* يبقى بالذاكرة */ }
  },
  async get(k) {
    if (memAudio.has(k)) return memAudio.get(k);
    try { const db = await this.open(); return await new Promise((res) => { const r = db.transaction('audio').objectStore('audio').get(k); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); }); } catch { return null; }
  },
  async del(k) {
    memAudio.delete(k);
    try { const db = await this.open(); db.transaction('audio', 'readwrite').objectStore('audio').delete(k); } catch { /* لا شيء */ }
  }
};

/* ---------- الاتصال بقاعدة البيانات (Supabase) بدون مكتبات ---------- */
const Remote = {
  on: false, auth: null, lastPull: 0, udTimer: null,
  async ping() {
    if (!CONFIG.supabaseUrl) return false;
    try {
      const c = new AbortController(); const t = setTimeout(() => c.abort(), 6000);
      const r = await fetch(CONFIG.supabaseUrl + '/auth/v1/settings', { headers: { apikey: CONFIG.supabaseAnonKey }, signal: c.signal });
      clearTimeout(t); return r.ok;
    } catch { return false; }
  },
  raw(path, method = 'GET', body, noAuth, extra = {}) {
    const h = { apikey: CONFIG.supabaseAnonKey, ...extra };
    if (!noAuth && this.auth) h.Authorization = 'Bearer ' + this.auth.access_token;
    let b = body;
    if (body !== undefined && !(body instanceof Blob)) { h['Content-Type'] = 'application/json'; b = JSON.stringify(body); }
    return fetch(CONFIG.supabaseUrl + path, { method, headers: h, body: b });
  },
  setAuth(a) { if (!a.expires_at) a.expires_at = Math.floor(Date.now() / 1000) + (a.expires_in || 3600); this.auth = a; LS.set('auth', a); },
  async session() {
    let a = this.auth || LS.get('auth', null);
    if (a && a.expires_at * 1000 - 60000 > Date.now()) { this.auth = a; return a; }
    if (a?.refresh_token) {
      const r = await this.raw('/auth/v1/token?grant_type=refresh_token', 'POST', { refresh_token: a.refresh_token }, true);
      if (r.ok) { a = await r.json(); this.setAuth(a); return a; }
    }
    const r = await this.raw('/auth/v1/signup', 'POST', {}, true);
    if (!r.ok) throw new Error('auth ' + r.status);
    a = await r.json(); this.setAuth(a); return a;
  },
  get uid() { return this.auth?.user?.id; },
  /* الدخول برقم الجوال + رمز سري من ٦ أرقام: يُحوَّل الرقم إلى بريد داخلي، والرمز هو كلمة المرور */
  loginEmail: (ph) => ph.replace(/\D/g, '') + '@' + CONFIG.loginDomain,
  get hasLogin() { const e = (this.auth || LS.get('auth', null))?.user?.email; return !!e && e.endsWith('@' + CONFIG.loginDomain); },
  async setLogin(ph, pin) {
    await this.session();
    const r = await this.raw('/auth/v1/user', 'PUT', { email: this.loginEmail(ph), password: pin });
    const t = await r.text(); if (!r.ok) throw new Error(t);
    const u = JSON.parse(t); this.setAuth({ ...this.auth, user: u });
    if (!this.hasLogin) throw new Error('confirm');
  },
  async login(ph, pin) {
    const r = await this.raw('/auth/v1/token?grant_type=password', 'POST', { email: this.loginEmail(ph), password: pin }, true);
    if (!r.ok) throw new Error(r.status === 400 ? 'bad' : 'net');
    this.setAuth(await r.json());
  },
  async q(path, method = 'GET', body, prefer = 'return=representation') {
    await this.session();
    const r = await this.raw('/rest/v1/' + path, method, body, false, { Prefer: prefer });
    const t = await r.text();
    if (!r.ok) throw new Error(t);
    return t ? JSON.parse(t) : null;
  },
  mapGroup: (g) => ({ id: g.id, name: g.name, kind: g.kind, code: g.code, teacher: g.teacher_name || '', wird: g.wird, question: g.question || '', remindHour: g.remind_hour ?? 17, members: [] }),
  mapSub: (x, names) => ({ id: x.id, uid: x.user_id, name: names[x.user_id] || '', gid: x.group_id, type: x.type, s: x.surah, from: x.from_ayah, to: x.to_ayah, at: Date.parse(x.created_at), status: x.status, grade: x.grade || undefined, audio: x.audio_path, hints: x.hints || [], meta: x.meta || {} }),
  async pull() {
    await this.session();
    const [p] = await this.q(`dn_profiles?id=eq.${this.uid}&select=*`);
    if (!p) { S.profile = null; save(); return; }
    S.profile = { id: p.id, name: p.name, role: p.role, gid: p.group_id };
    if (p.role === 'teacher' && p.group_id) { const [gt] = await this.q(`dn_group_teachers?user_id=eq.${p.id}&group_id=eq.${p.group_id}&select=subject`).catch(() => []); if (gt) S.profile.subj = gt.subject; }
    S.groups = {};
    const names = { [p.id]: p.name };
    if (p.group_id) {
      const [g] = await this.q(`dn_groups?id=eq.${p.group_id}&select=*`);
      if (g) {
        S.groups[g.id] = this.mapGroup(g);
        S.comps = (await this.q(`dn_competitions?group_id=eq.${g.id}&select=*&order=created_at.desc`).catch(() => [])).map(this.mapComp);
        if (g.teacher_id === p.id) {
          const ms = await this.q(`dn_profiles?group_id=eq.${g.id}&select=id,name`);
          ms.forEach((m) => { names[m.id] = m.name; });
          S.groups[g.id].members = ms.filter((m) => m.id !== p.id);
        }
      }
    }
    const subs = await this.q('dn_submissions?select=*&order=created_at.asc');
    S.subs = subs.map((x) => this.mapSub(x, names));
    const [ud] = await this.q(`dn_user_data?user_id=eq.${p.id}&select=*`);
    if (ud) {
      S.mem = { ...ud.memorized, ...S.mem }; S.refl = { ...ud.reflections, ...S.refl };
      const act = { ...ud.activity }; Object.entries(S.act).forEach(([k, v]) => { act[k] = Math.max(act[k] || 0, v); }); S.act = act;
    }
    this.lastPull = Date.now(); save();
  },
  pushUD() {
    if (!this.on || !S.profile) return;
    clearTimeout(this.udTimer);
    this.udTimer = setTimeout(() => {
      this.q('dn_user_data?on_conflict=user_id', 'POST', { user_id: S.profile.id, memorized: S.mem, reflections: S.refl, activity: S.act, updated_at: new Date().toISOString() }, 'resolution=merge-duplicates,return=minimal').catch(() => {});
    }, 1500);
  },
  mapComp: (c) => ({ id: c.id, gid: c.group_id, title: c.title, period: c.period, start: Date.parse(c.starts_at), end: Date.parse(c.ends_at), members: c.members || [], crit: c.criteria || {} }),
  async createComp(c) {
    const [r] = await this.q('dn_competitions', 'POST', { id: c.id, group_id: c.gid, title: c.title, period: c.period, starts_at: new Date(c.start).toISOString(), ends_at: new Date(c.end).toISOString(), members: c.members, criteria: c.crit }, 'return=representation');
    return this.mapComp(r);
  },
  async endComp(id) { await this.q(`dn_competitions?id=eq.${id}`, 'PATCH', { ends_at: new Date().toISOString() }, 'return=minimal'); },
  async compStats(id) { return await this.q('rpc/dn_comp_stats', 'POST', { p_id: id }); },
  async tgToken() { const r = await this.q('rpc/dn_tg_link_token', 'POST', {}); return typeof r === 'string' ? r : r?.token || ''; },
  async tgLinked() { return (await this.q('rpc/dn_tg_linked', 'POST', {})) === true; },
  async savePhone(phone) {
    await this.session();
    await this.q('dn_contacts?on_conflict=user_id', 'POST', { user_id: this.uid, phone, updated_at: new Date().toISOString() }, 'resolution=merge-duplicates,return=minimal');
  },
  async saveProfile(patch) {
    await this.session();
    const row = { id: this.uid, ...patch };
    await this.q('dn_profiles?on_conflict=id', 'POST', row, 'resolution=merge-duplicates,return=minimal');
  },
  async createGroup(name, kind, teacherName) {
    await this.saveProfile({ name: teacherName, role: 'teacher' });
    const code = await this.q('rpc/dn_new_code', 'POST', {});
    const [g] = await this.q('dn_groups', 'POST', { name, kind, code, teacher_id: this.uid, teacher_name: teacherName });
    await this.saveProfile({ name: teacherName, role: 'teacher', group_id: g.id });
    return g.id;
  },
  async join(code) { return await this.q('rpc/dn_join_group', 'POST', { p_code: code }); },
  async sendSub(sub, blob) {
    await this.session();
    const ext = /mp4|m4a|aac/.test(blob.type) ? 'm4a' : /ogg/.test(blob.type) ? 'ogg' : /mpeg|mp3/.test(blob.type) ? 'mp3' : /wav/.test(blob.type) ? 'wav' : 'webm';
    const path = `${this.uid}/${sub.id}.${ext}`;
    const r = await this.raw(`/storage/v1/object/dn-audio/${path}`, 'POST', blob, false, { 'Content-Type': blob.type || 'audio/webm', 'x-upsert': 'true' });
    if (!r.ok) throw new Error('upload ' + r.status);
    await this.q('dn_submissions', 'POST', { id: sub.id, user_id: this.uid, group_id: sub.gid, type: sub.type, surah: sub.s, from_ayah: sub.from, to_ayah: sub.to, audio_path: path, hints: sub.hints || [], meta: sub.meta || {} }, 'return=minimal');
    sub.audio = path;
  },
  async audio(path) {
    await this.session();
    const r = await this.raw(`/storage/v1/object/authenticated/dn-audio/${path}`);
    return r.ok ? await r.blob() : null;
  },
  async grade(id, grade) { await this.q(`dn_submissions?id=eq.${id}`, 'PATCH', { grade, status: 'graded', graded_at: new Date().toISOString() }, 'return=minimal'); },
  async saveGroup(id, patch) { await this.q(`dn_groups?id=eq.${id}`, 'PATCH', patch, 'return=minimal'); },
  /* حذف الحلقة: تخرج الحافظات منها تلقائياً (group_id يصبح فارغاً) وتبقى تسميعاتهن */
  async deleteGroup(id) {
    const rows = await this.q(`dn_groups?id=eq.${id}&teacher_id=eq.${this.uid}`, 'DELETE', undefined, 'return=representation');
    if (!rows || !rows.length) throw new Error('policy');
  }
};
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : uid());
const netErr = () => toast('تعذّر الاتصال بالخادم. تأكدي من اتصال الإنترنت وحاولي مرة أخرى.');

/* ---------- بيانات القرآن ---------- */
let Q = null, TJ = null;
async function loadQuran() {
  let d;
  try { const r = await fetch('data/quran.json'); if (!r.ok) throw new Error(r.status); d = await r.json(); }
  catch {
    /* نسخة المصحف المخزّنة في الجهاز قد تكون ناقصة أو تالفة: تُحذف ويُعاد تنزيله من الشبكة مباشرة */
    try { for (const k of await caches.keys()) { const c = await caches.open(k); for (const q of await c.keys()) if (/data\/quran\.json/.test(q.url)) await c.delete(q); } } catch { /* */ }
    const r = await fetch('data/quran.json?fresh=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status);
    d = await r.json();
  }
  const pages = {}, juz = {};
  d.surahs.forEach((s) => s.a.forEach((_, i) => {
    const p = s.p[i], j = s.j[i];
    (pages[p] = pages[p] || []).push([s.n, i + 1]);
    if (!juz[j]) juz[j] = [s.n, i + 1, p];
  }));
  Q = { surahs: d.surahs, pages, juz };
}
let tjLoading = null;
function loadTajweed() {
  if (TJ) return Promise.resolve(TJ);
  if (!tjLoading) tjLoading = fetch('data/tajweed.json').then((r) => r.json()).then((d) => (TJ = d)).catch(() => null);
  return tjLoading;
}
const sura = (n) => Q.surahs[n - 1];
/* البسملة جزء من التسميع في أول كل سورة (عدا الفاتحة التي هي آيتها الأولى، والتوبة). تُرقَّم داخلياً آية 0 */
const BASMALA = 'بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِیمِ';
const hasBasmala = (s) => s !== 1 && s !== 9;
const firstA = (s, from) => (from === 1 && hasBasmala(s) ? 0 : from);
const ayahText = (s, a) => (a === 0 ? BASMALA : sura(s).a[a - 1]);
const ayahPage = (s, a) => sura(s).p[a - 1];

/* أحكام التجويد */
const RULE_INFO = {
  hamzat_wasl: ['همزة الوصل', 'silent', 'تُنطق إذا ابتدأتِ بها، وتسقط في النطق عند وصل الكلام بما قبلها.'],
  lam_shamsiyyah: ['اللام الشمسية', 'silent', 'لام «ال» لا تُنطق، وتُدغم في الحرف الشمسي الذي بعدها فيُشدَّد.'],
  silent: ['حرف لا يُنطق', 'silent', 'حرف مكتوب في الرسم العثماني ولا يُقرأ.'],
  madd_2: ['المد الطبيعي', 'madd2', 'يُمد بمقدار حركتين بلا زيادة.'],
  madd_246: ['المد العارض للسكون / مد اللين', 'madd4', 'عند الوقف يجوز مدّه حركتين أو أربع أو ست.'],
  madd_muttasil: ['المد المتصل', 'maddw', 'حرف مد بعده همزة في نفس الكلمة، يُمد أربع أو خمس حركات.'],
  madd_munfasil: ['المد المنفصل', 'maddw', 'حرف مد في آخر كلمة وبعده همزة في أول الكلمة التالية، يُمد أربع أو خمس حركات.'],
  madd_6: ['المد اللازم', 'madd6', 'حرف مد بعده سكون أصلي، يُمد ست حركات لزوماً.'],
  qalqalah: ['القلقلة', 'qal', 'اضطراب الصوت في حروف (قطب جد) إذا كانت ساكنة.'],
  ghunnah: ['الغنة', 'ghun', 'النون والميم المشددتان، تُغن بمقدار حركتين.'],
  ikhfa: ['الإخفاء', 'ghun', 'النون الساكنة أو التنوين قبل أحد حروف الإخفاء، تُنطق بين الإظهار والإدغام مع غنة.'],
  ikhfa_shafawi: ['الإخفاء الشفوي', 'ghun', 'الميم الساكنة قبل الباء، تُخفى مع غنة.'],
  idghaam_ghunnah: ['الإدغام بغنة', 'ghun', 'النون الساكنة أو التنوين قبل أحد حروف (ينمو)، تُدغم مع غنة.'],
  idghaam_no_ghunnah: ['الإدغام بلا غنة', 'idg', 'النون الساكنة أو التنوين قبل اللام أو الراء، تُدغم بلا غنة.'],
  idghaam_shafawi: ['الإدغام الشفوي', 'ghun', 'ميم ساكنة بعدها ميم، تُدغم مع غنة.'],
  idghaam_mutajaanisain: ['إدغام المتجانسين', 'idg', 'حرفان اتفقا في المخرج واختلفا في الصفة، يُدغم الأول في الثاني.'],
  idghaam_mutaqaaribain: ['إدغام المتقاربين', 'idg', 'حرفان تقاربا في المخرج والصفة، يُدغم الأول في الثاني.'],
  iqlab: ['الإقلاب', 'ghun', 'النون الساكنة أو التنوين قبل الباء، تُقلب ميماً مخفاة مع غنة.']
};
const LEGEND = [['ghun', 'غنة وإخفاء وإقلاب'], ['madd2', 'مد حركتين'], ['madd4', 'مد جائز ٢/٤/٦'], ['maddw', 'مد ٤–٥'], ['madd6', 'مد ٦'], ['qal', 'قلقلة'], ['idg', 'إدغام بلا غنة'], ['silent', 'لا يُنطق']];
function anns(s, a) {
  if (!TJ) return [];
  return (TJ.a[`${s}:${a}`] || []).map(([r, st, en]) => ({ rule: TJ.rules[r], st, en }));
}
function colorize(text, list) {
  const L = [...list].sort((x, y) => x.st - y.st);
  let out = '', pos = 0;
  for (const x of L) {
    if (x.st < pos || x.en > text.length) continue;
    out += esc(text.slice(pos, x.st)) + `<span class="tj-${RULE_INFO[x.rule]?.[1] || 'idg'}">${esc(text.slice(x.st, x.en))}</span>`;
    pos = x.en;
  }
  return out + esc(text.slice(pos));
}
function wordsAround(text, st, en) {
  let a = text.lastIndexOf(' ', st - 1) + 1;
  let b = text.indexOf(' ', Math.max(st, en - 1));
  if (b < 0) b = text.length;
  return text.slice(a, b);
}
const isMark = (w) => /^[ۖ-ۜ۞۩]+$/.test(w);
function initials(w) {
  if (isMark(w)) return w;
  const m = w.match(/^.[ً-ٰٟۖ-ࣰۭ-ࣲ]*/u);
  return (m ? m[0] : w[0]) + '…';
}

/* ---------- أنواع التقييم ---------- */
const CATS = {
  forget: ['نسيان أو تجاوز كلمة', 4], sub: ['إبدال كلمة بكلمة', 3], hes: ['تردد وتوقف', 1], mutash: ['خلط بين المتشابهات', 3],
  pron: ['خطأ في نطق كلمة', 2], lahn: ['لحن في الحركات', 3],
  madd: ['المدود', 1], ghunna: ['الغنة والإدغام والإخفاء', 1], tafkhim: ['التفخيم والترقيق', 1],
  makharij: ['مخارج الحروف وصفاتها', 1], waqf: ['الوقف والابتداء', 1], hint: ['نسيان (أُظهرت الكلمة التالية)', 1]
};
const TYPES = [
  { l: 'تلاوة فقط', sub: 'تقرئين من المصحف', cats: ['pron', 'lahn'], who: 'المعلمة' },
  { l: 'حفظ بدون تجويد', sub: 'غيباً، والتركيز على الحفظ', cats: ['forget', 'sub', 'hes', 'mutash', 'hint'], who: 'المعلمة (والذكاء الاصطناعي لاحقاً)' },
  { l: 'حفظ مع تجويد أساسي', sub: 'الحفظ + الأحكام الظاهرة', cats: ['forget', 'sub', 'hes', 'mutash', 'hint', 'madd', 'ghunna', 'tafkhim'], who: 'المعلمة' },
  { l: 'تجويد دقيق', sub: 'كل حكم في كل آية', cats: ['forget', 'sub', 'hes', 'mutash', 'hint', 'lahn', 'makharij', 'waqf'], rules: true, who: 'معلمة تجويد' }
];
const gradeWord = (s) => (s >= 90 ? 'ممتاز' : s >= 80 ? 'جيد جداً' : s >= 70 ? 'جيد' : 'يحتاج مراجعة');

/* ---------- التفاسير (الخانات فاضية لين توصل الملفات المعتمدة) ---------- */
const TAFSIRS = [
  { id: 'mizan', name: 'الميزان', kind: 'تفسير تحليلي' },
  { id: 'majma', name: 'مجمع البيان', kind: 'تفسير جامع' },
  { id: 'burhan', name: 'البرهان', kind: 'تفسير روائي عن أهل البيت' },
  { id: 'amthal', name: 'الأمثل', kind: 'تفسير معاصر' },
  { id: 'noor', name: 'النور', kind: 'تفسير معاصر' },
  { id: 'irfani', name: 'تفسير عرفاني', kind: 'تفسير عرفاني' }
];
const tafsirCache = {};
let tafsirList = null;
async function loadTafsir(id) {
  if (id in tafsirCache) return tafsirCache[id];
  if (!tafsirList) { try { tafsirList = (await (await fetch('data/tafsir/index.json')).json()).available || []; } catch { tafsirList = []; } }
  if (!tafsirList.includes(id)) return (tafsirCache[id] = null);
  try { const r = await fetch(`data/tafsir/${id}.json`); tafsirCache[id] = r.ok ? await r.json() : null; } catch { tafsirCache[id] = null; }
  return tafsirCache[id];
}

/* ---------- المظهر ---------- */
function applyLook() {
  const st = S.settings;
  document.documentElement.classList.toggle('hc', !!st.hc);
  document.documentElement.classList.toggle('dark', !!st.dark && !st.hc);
  document.documentElement.style.setProperty('--q', QS[st.size] + 'px');
  document.documentElement.style.setProperty('--ui', UIS[st.size] + 'px');
  const m = $('meta[name="theme-color"]'); if (m) m.content = st.hc ? '#000000' : st.dark ? '#0C1714' : '#0F5C50';
}

/* ---------- الحلقة والورد ---------- */
const me = () => S.profile;
const myGroup = () => (me()?.gid ? S.groups[me().gid] : null);
const isTeacher = () => me()?.role === 'teacher' && !me()?.subj; // المعلمة الأساسية (معلمة المادة لها subj)
const wird = () => myGroup()?.wird || { s: 1, from: 1, to: 7 };
const newCode = () => { let c; do { c = String(1000 + Math.floor(Math.random() * 9000)); } while (Object.values(S.groups).some((g) => g.code === c)); return c; };
function streak() {
  let n = 0; const d = new Date();
  if (!S.act[ymd(d)]) d.setDate(d.getDate() - 1);
  while (S.act[ymd(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function weekDays() {
  const d = new Date(); const dow = (d.getDay() + 1) % 7; // السبت = 0
  const start = new Date(d); start.setDate(d.getDate() - dow);
  return DAYNAMES.map((n, i) => { const x = new Date(start); x.setDate(start.getDate() + i); const k = ymd(x); return { n, on: !!S.act[k], today: k === ymd() }; });
}
const memCount = () => Object.keys(S.mem).length;
const mySubs = () => S.subs.filter((x) => x.uid === me()?.id);
function mastery(subs) {
  const g = subs.filter((x) => x.grade).slice(-10);
  return g.length ? Math.round(g.reduce((t, x) => t + x.grade.score, 0) / g.length) : null;
}
const rangeLabel = (s, f, t) => `سورة ${sura(s).name} · ${f === t ? 'الآية ' + AR(f) : 'الآيات ' + AR(f) + ' – ' + AR(t)}`;

/* ---------- التوجيه ---------- */
const ROUTES = { home: renderHome, mushaf: renderMushaf, recite: renderRecite, halaqa: renderHalaqa, settings: renderSettings, comps: () => renderSub('comps'), reports: () => renderSub('reports'), invite: () => renderSub('invite'), about: renderAbout, recs: renderRecs };
function route() {
  if (!Q) return;
  closeSheet();
  if (!me()) { $('#tabs').hidden = true; $('#btnMenu').hidden = true; renderOnboard(); return; }
  $('#tabs').hidden = true; $('#btnMenu').hidden = false;
  let r = (location.hash || '#mushaf').slice(1);
  if (!ROUTES[r]) r = 'mushaf';
  $$('#tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === r));
  stopRec(true);
  if (r !== 'lesson' && typeof stopLesson === 'function') { stopLesson(); }
  ROUTES[r]();
  if (Remote.on && (r === 'home' || r === 'halaqa') && Date.now() - Remote.lastPull > 15000) {
    Remote.pull().then(() => { if ((location.hash || '#mushaf').slice(1) === r && $('#sheet').hidden) ROUTES[r](); }).catch(() => {});
  }
  window.scrollTo(0, 0);
}
const go = (r) => { if (location.hash === '#' + r) route(); else location.hash = r; };
const view = (html) => { $('#view').innerHTML = html; };

/* ---------- القائمة الجانبية (☰) ----------
   كل الخيارات الثانوية هنا، وتبقى الشاشات لمحتواها الأساسي وزر أو زرّين فقط.
   أي شاشة تقدر تضيف قسماً خاصاً بها عبر DRAWER_EXTRA[اسم الشاشة] = () => html */
const DRAWER_EXTRA = {};
const curRoute = () => (location.hash || '#mushaf').slice(1);
const ICON = {
  home: 'M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  mushaf: 'M12 6c-2-1.5-5-2-8-1.5V19c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V4.5c-3-.5-6 0-8 1.5Zm0 0v14.5',
  recite: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Zm-7 9a7 7 0 0 0 14 0M12 19v3',
  halaqa: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6 9c0-3.3 2.7-6 6-6s6 2.7 6 6M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5c2 .8 3 2.8 3 5.5',
  comps: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 21h8M9 17h6v4H9z',
  reports: 'M5 3h10l4 4v14H5zM9 12h6M9 16h6M9 8h3',
  invite: 'M16 11a4 4 0 1 0-8 0M4 21c0-3.5 3.6-6 8-6M19 14v6M16 17h6',
  settings: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM4 12h2M18 12h2M12 4v2M12 18v2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4',
  tg: 'M21 4 3 11l6 2 2 6 3-4 5 4z',
  about: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v6M12 7.5v.5',
  moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  athar: 'M12 3.2 14.6 9l6.2.9-4.5 4.4 1.1 6.2-5.4-2.9-5.4 2.9 1.1-6.2L3.2 9.9 9.4 9z',
};
const ico = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k]}"/></svg>`;
function drawerHTML() {
  const r = curRoute(), st = S.settings, t = isTeacher(), g = myGroup();
  const link = (h, k, l, extra = '') => `<a href="#${h}" class="ditem ${r === h ? 'on' : ''}">${ico(k)}<span class="grow">${l}</span>${extra}</a>`;
  const sw = (act, k, l, on) => `<button class="ditem" data-act="${act}" role="switch" aria-checked="${!!on}">${ico(k)}<span class="grow">${l}</span><i class="sw ${on ? 'on' : ''}"></i></button>`;
  const tgNeed = Remote.on && CONFIG.telegramBot && tgState.linked === false;
  return `<div class="dhead"><div><b>${esc(me()?.name || '')}</b><br><span class="small muted">${t ? 'معلمة' : 'حافظة'}${g ? ' · ' + esc(g.name) : ''}</span></div>
      <button class="icon-btn" data-act="drawerClose" aria-label="إغلاق القائمة">✕</button></div>
    ${DRAWER_EXTRA[r] ? `<div class="dsec">${DRAWER_EXTRA[r]()}</div>` : ''}
    <nav class="dsec">
      ${link('mushaf', 'mushaf', 'المصحف')}${link('home', 'home', 'معلوماتي')}${link('recs', 'recite', 'تسجيلاتي')}${link('halaqa', 'halaqa', t ? 'الحلقة والتقييم' : 'حلقتي')}
      ${g ? link('lessons', 'list', 'دروس الحلقة') : ''}
      ${g ? link('comps', 'comps', 'المنافسات') : ''}
      ${t && g ? link('reports', 'reports', 'تقارير الحافظات') + link('invite', 'invite', 'دعوة الحافظات') : ''}
    </nav>
    <div class="dsec">
      ${sw('dark', 'moon', 'الوضع الليلي', st.dark && !st.hc)}
      ${sw('hc', 'eye', 'تباين عالٍ (لضعف النظر)', st.hc)}
      <div class="dsize"><span>حجم الخط</span><button class="sizebtn" data-act="fs" data-d="-1" aria-label="تصغير الخط">أ−</button><b>${SIZE_NAMES[st.size]}</b><button class="sizebtn" data-act="fs" data-d="1" aria-label="تكبير الخط">أ+</button></div>
    </div>
    <div class="dsec">
      ${link('settings', 'settings', 'الإعدادات')}
      ${Remote.on && CONFIG.telegramBot ? (tgNeed ? `<button class="ditem" data-act="tgLink">${ico('tg')}<span class="grow">ربط تيليجرام</span><i class="dot"></i></button>` : `<a href="#settings" class="ditem">${ico('tg')}<span class="grow">تيليجرام</span><span class="small muted">${tgState.linked ? 'مربوط ✅' : ''}</span></a>`) : ''}
      ${link('about', 'about', 'عن مَثَانِي')}
      <a href="athar/" class="ditem">${ico('athar')}<span class="grow">تواصل معنا · مجموعات أثر</span></a>
    </div>`;
}
function renderDrawer() { const d = $('#drawer'); if (!d.hidden) d.innerHTML = drawerHTML(); }
function openDrawer() {
  if (!me()) return;
  const d = $('#drawer'); d.innerHTML = drawerHTML(); d.hidden = false; $('#drawerBg').hidden = false;
  requestAnimationFrame(() => { d.classList.add('open'); $('#drawerBg').classList.add('open'); });
  $('#btnMenu').setAttribute('aria-expanded', 'true'); d.querySelector('.ditem')?.focus({ preventScroll: true });
  refreshTg(() => { renderDrawer(); updMenuDot(); });
}
function closeDrawer() {
  const d = $('#drawer'); if (d.hidden) return;
  d.classList.remove('open'); $('#drawerBg').classList.remove('open'); $('#btnMenu').setAttribute('aria-expanded', 'false');
  setTimeout(() => { if (!d.classList.contains('open')) { d.hidden = true; $('#drawerBg').hidden = true; } }, 220);
}
const updMenuDot = () => { const dot = $('#menuDot'); if (dot) dot.hidden = !(Remote.on && CONFIG.telegramBot && tgState.linked === false); };
/* عنوان الصفحات الفرعية (المنافسات/التقارير/الدعوة) */
function renderSub(kind) {
  const g = myGroup();
  if (!g) { go('halaqa'); return; }
  const titles = { comps: 'المنافسات', reports: 'تقارير الحافظات', invite: 'دعوة الحافظات' };
  if (kind !== 'comps' && !isTeacher()) { go('halaqa'); return; }
  view(`<h1>${titles[kind]}</h1><p class="muted">${esc(g.name)}</p>${halaqaBody(kind, g)}`);
}

/* ---------- التسجيل السهل ---------- */
let onb = { step: 1, name: '', phone: '', role: 'student', err: '' };
/* رقم الجوال: اختياري وخاص (جدول dn_contacts لا يقرؤه إلا صاحبه). يُستخدم لربط حسابها ببوت تيليجرام لإرسال التقارير */
function normPhone(v) {
  let d = String(v || '').replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('00')) d = d.slice(2);
  if (/^05\d{8}$/.test(d)) d = '966' + d.slice(1);
  else if (/^5\d{8}$/.test(d)) d = '966' + d;
  return d.length >= 9 && d.length <= 15 ? '+' + d : null;
}
const showPhone = (p) => (p && p.startsWith('+9665') ? '0' + p.slice(4) : p || '');
function renderOnboard() {
  const st = S.settings, o = onb;
  const dots = [1, 2, 3].map((n) => `<i class="${n <= o.step ? 'on' : ''}"></i>`).join('');
  let body = '';
  if (o.step === 1) {
    body = `<h1>حيّاكِ الله في ${esc(CONFIG.appName)}</h1>
    <p class="muted">اختاري حجم الخط المريح لعينيكِ، ويمكنكِ تغييره في أي وقت.</p>
    <div class="preview" style="font-size:${QS[st.size]}px">ٱلۡحَمۡدُ لِلَّهِ رَبِّ ٱلۡعَٰلَمِینَ</div>
    <div class="sizes">${SIZE_NAMES.map((n, i) => `<button data-act="size" data-v="${i}" class="${st.size === i ? 'on' : ''}" style="font-size:${14 + i * 3}px">${n}</button>`).join('')}</div>
    <button class="toggle ${st.hc ? 'on' : ''}" data-act="hc" style="min-height:60px">${st.hc ? '✓ ' : ''}تباين عالي (أبيض على أسود)</button>
    <p class="onb-basmala">بسم الله، توكلتُ على الله</p>
    <p class="small muted" style="text-align:center">مَثاني تطبيق مجاني وغير ربحي لحلقات التحفيظ النسائية · <a href="privacy.html">الخصوصية</a></p>
    ${Remote.on ? '<button class="btn ghost block" data-act="onbLogin" style="margin-top:14px">عندي حساب في مَثاني، أريد الدخول</button>' : ''}`;
  } else if (o.step === 'login') {
    body = `<h1>الدخول إلى حسابكِ</h1>
    <p class="muted">اكتبي رقم جوالكِ والرمز السري (٦ أرقام) الذي حفظتِه في الإعدادات.</p>
    <label class="lbl" for="lph">رقم الجوال</label>
    <input id="lph" class="inp" type="tel" inputmode="tel" autocomplete="tel" dir="ltr" style="text-align:right" value="${esc(o.phone)}" placeholder="05xxxxxxxx">
    <label class="lbl" for="lpin" style="margin-top:14px">الرمز السري</label>
    <input id="lpin" class="inp code" type="password" inputmode="numeric" maxlength="6" autocomplete="current-password" aria-label="الرمز السري">
    ${o.err ? `<p style="color:var(--bad)">${esc(o.err)}</p>` : ''}
    <button class="btn block" data-act="doLogin">ادخلي</button>
    <p class="small muted" style="margin-top:10px">نسيتِ الرمز؟ اطلبي من معلمتكِ التواصل مع إدارة مَثاني.</p>
    <p class="small muted">الرمز السري خاص بمَثاني فقط. لا نطلب أبداً كلمة مرور بريدكِ أو أي حساب آخر، ولا بيانات بنكية. <a href="privacy.html">الخصوصية</a></p>`;
  } else if (o.step === 2) {
    body = `<h1>اسمكِ الكريم</h1>
    <p class="muted">لا نحتاج بريداً إلكترونياً ولا كلمة مرور.</p>
    <label class="lbl" for="nm">الاسم</label>
    <input id="nm" class="inp" autocomplete="given-name" value="${esc(o.name)}" placeholder="مثلاً: زهراء">
    <label class="lbl" for="ph" style="margin-top:14px">رقم الجوال <span class="muted small">(اختياري، ويُستحسن)</span></label>
    <input id="ph" class="inp" type="tel" inputmode="tel" autocomplete="tel" dir="ltr" style="text-align:right" value="${esc(o.phone)}" placeholder="05xxxxxxxx">
    <p class="small muted" style="margin-top:6px">لنرسل لكِ التقارير والتنبيهات عبر تيليجرام. لا يظهر رقمكِ لأحد.</p>
    ${o.err ? `<p style="color:var(--bad)">${esc(o.err)}</p>` : ''}`;
  } else {
    body = `<div class="seg" role="tablist">
      <button class="${o.role === 'student' ? 'on' : ''}" data-act="onbRole" data-v="student">أنا حافظة</button>
      <button class="${o.role === 'teacher' ? 'on' : ''}" data-act="onbRole" data-v="teacher">أنا معلمة</button></div>`;
    if (o.role === 'student') {
      body += `<h1>انضمّي إلى حلقتكِ</h1>
      <p class="muted">اكتبي رمز الحلقة الذي أرسلته لكِ المعلمة (٤ أرقام)، أو افتحي رابط الحلقة الذي وصلكِ في تيليجرام.</p>
      <input id="code" class="inp code" inputmode="numeric" maxlength="4" autocomplete="one-time-code" aria-label="رمز الحلقة">
      ${o.err ? `<p style="color:var(--bad)">${esc(o.err)}</p>` : ''}
      <button class="btn block" data-act="join">انضمّي إلى الحلقة</button>
      <button class="btn ghost block" data-act="finish">تابعي الآن بدون حلقة</button>`;
    } else if (o.staff) {
      body += `<div class="seg"><button data-act="onbStaffMode" data-v="0">حلقة جديدة</button><button class="on" data-act="onbStaffMode" data-v="1">معلمة مادة في حلقة قائمة</button></div>
      <h1>انضمّي معلمةَ مادة</h1>
      <p class="muted">اطلبي «رمز المعلمات» (٦ أرقام) من المعلمة الأساسية للحلقة، ثم اختاري مادتكِ لترفعي دروسها.</p>
      <input id="scode" class="inp code" inputmode="numeric" maxlength="6" aria-label="رمز المعلمات">
      <label class="lbl" for="ssubj">مادتكِ</label>
      <input id="ssubj" class="inp" list="ssubjL" placeholder="مثلاً: تجويد"><datalist id="ssubjL">${SUBJECTS.map((x) => `<option value="${x}">`).join('')}</datalist>
      ${o.err ? `<p style="color:var(--bad)">${esc(o.err)}</p>` : ''}
      <button class="btn block" data-act="onbStaff">انضمّي</button>`;
    } else {
      body += `<div class="seg"><button class="on" data-act="onbStaffMode" data-v="0">حلقة جديدة</button><button data-act="onbStaffMode" data-v="1">معلمة مادة في حلقة قائمة</button></div>
      <h1>أنشئي حلقتك</h1>
      <label class="lbl" for="gname">اسم الحلقة</label>
      <input id="gname" class="inp" placeholder="مثلاً: حلقة نور الولاية">
      <label class="lbl">نوع المجتمع</label>
      <div class="seg"><button class="on" data-act="gkind" data-v="hifz_tajweed">حفظ وتجويد</button><button data-act="gkind" data-v="hifz">حفظ</button></div>
      ${o.err ? `<p style="color:var(--bad)">${esc(o.err)}</p>` : ''}
      <button class="btn block" data-act="createGroup">أنشئي الحلقة</button>`;
    }
  }
  view(`<section class="onb">
    ${o.step === 'login' ? '' : `<div class="row between"><span class="muted small">الخطوة ${AR(o.step)} من ٣</span></div>
    <div class="steps">${dots}</div>`}
    ${body}
    <div class="foot">
      ${o.step === 'login' ? '<button class="btn ghost" data-act="onbHome">رجوع</button>' : o.step > 1 ? '<button class="btn ghost" data-act="onbBack">رجوع</button>' : ''}
      ${o.step !== 'login' && o.step < 3 ? '<button class="btn" data-act="onbNext">التالي</button>' : ''}
    </div></section>`);
  const n = $('#nm'); if (n) { n.focus(); n.addEventListener('keydown', (e) => { if (e.key === 'Enter') ACT.onbNext(); }); }
}
async function finishOnboard(gid, role) {
  const ph = normPhone(onb.phone); if (ph) S.phone = ph;
  if (Remote.on) {
    try { if (!gid) await Remote.saveProfile({ name: onb.name.trim(), role: role || 'student' }); await Remote.pull(); } catch { netErr(); return; }
    if (ph) Remote.savePhone(ph).catch(() => {});
    save();
    onb = { step: 1, name: '', phone: '', role: 'student', err: '' }; location.hash = 'mushaf'; route(); return;
  }
  S.profile = { id: uid(), name: onb.name.trim(), role: role || 'student', gid: gid || null, at: Date.now() };
  if (gid && S.groups[gid] && role !== 'teacher') S.groups[gid].members.push({ id: S.profile.id, name: S.profile.name });
  save(); onb = { step: 1, name: '', phone: '', role: 'student', err: '' };
  location.hash = 'mushaf'; route();
}

/* ---------- الرئيسية ---------- */
function renderHome() {
  refreshTg(updMenuDot);
  const p = me(), g = myGroup(), w = wird();
  const h = new Date().getHours();
  const hi = h < 12 ? 'صباح الخير' : 'مساء الخير';
  let done = 0; for (let a = w.from; a <= w.to; a++) if (S.mem[`${w.s}:${a}`]) done++;
  const total = w.to - w.from + 1, pct = Math.round((done / total) * 100);
  const ms = mastery(mySubs()), last = mySubs().filter((x) => x.grade).slice(-1)[0];
  let teacherCard = '';
  if (isTeacher() && g) {
    const pend = S.subs.filter((x) => x.gid === g.id && x.status === 'pending').length;
    teacherCard = `<a class="card item" href="#halaqa" style="border-color:var(--gold)">
      <span class="num">${AR(pend)}</span><span class="grow"><b>تسميعات تنتظر تقييمك</b><br><span class="muted small">${esc(g.name)} · الرمز ${AR(g.code)}</span></span><span aria-hidden="true">‹</span></a>`;
  }
  view(`
  <div style="margin-bottom:12px"><div class="muted small">${hi}</div><h1 style="margin:0">${esc(p.name)}</h1></div>
  ${teacherCard}
  <section class="card pri">
    <div class="row between"><b>ورد اليوم</b><span class="small muted">${g ? esc(g.kind === 'hifz' ? 'مجتمع حفظ' : 'حفظ وتجويد') : 'ورد افتراضي'}</span></div>
    <h2 style="margin:8px 0 10px;font-size:1.3rem">${rangeLabel(w.s, w.from, w.to)}</h2>
    <div class="bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>
    <p class="small muted" style="margin:8px 0 14px">حفظتِ ${AR(done)} من ${AR(total)} آيات</p>
    <div class="grid2"><button class="btn light" data-act="startWird">أكملي الحفظ</button><button class="btn light" data-act="useWird" style="background:transparent;color:var(--on-pri)">سمّعي الآن</button></div>
  </section>
  <section class="card">
    <div class="grid3 flat">
      <div class="stat"><b>${AR(streak())}</b><span>يوم مداومة</span></div>
      <div class="stat"><b>${ms == null ? '—' : AR(ms) + '٪'}</b><span>نسبة الإتقان</span></div>
      <div class="stat"><b>${AR(memCount())}</b><span>آية محفوظة</span></div>
    </div>
    <div class="days" aria-label="أيام هذا الأسبوع">${weekDays().map((d) => `<div><i class="${d.on ? 'on' : ''} ${d.today ? 'today' : ''}">${d.on ? '✓' : ''}</i>${d.n}</div>`).join('')}</div>
  </section>
  ${last ? `<a class="card item" href="#halaqa"><span class="num">${AR(last.grade.score)}</span><span class="grow"><b>آخر تقييم: ${gradeWord(last.grade.score)}</b><br><span class="muted small">${rangeLabel(last.s, last.from, last.to)}</span></span><span aria-hidden="true">‹</span></a>` : ''}
  ${!g ? `<section class="card"><h3>لم تنضمّي إلى حلقة بعد</h3><p class="muted small">اكتبي رمز الحلقة من المعلمة.</p>
    <div class="row"><input id="code" class="inp code" inputmode="numeric" maxlength="4" style="flex:1" aria-label="رمز الحلقة"><button class="btn" data-act="joinLater">انضمي</button></div></section>` : ''}
  `);
}

/* ---------- المصحف ---------- */
let peek = new Set();
const MODES = [['show', 'كامل'], ['first', 'أول كلمة'], ['init', 'أوائل الكلمات'], ['hide', 'إخفاء']];
function ayahInner(s, a, mode, open) {
  const t = ayahText(s, a);
  if (mode === 'show' || open) return S.settings.taj && TJ ? colorize(t, anns(s, a)) : esc(t);
  const words = t.split(' ');
  /* الكلمة المخفية تأخذ مكانها نفسه (نص شفاف بخط منقّط تحته)، فيبقى ترتيب الأسطر والآيات كما في الصفحة الظاهرة */
  const hw = (w) => `<span class="hw" aria-hidden="true">${esc(w)}</span>`;
  if (mode === 'first') return esc(words[0]) + ' ' + words.slice(1).map(hw).join(' ');
  if (mode === 'init') return words.map((w) => esc(initials(w))).join(' ');
  return words.map(hw).join(' ');
}
function mushafPageHTML(pg) {
  const st = S.settings, list = Q.pages[pg], w = myGroup() ? wird() : null;
  let html = '', cur = 0;
  for (const [s, a] of list) {
    if (s !== cur) {
      if (cur) html += '</div>';
      cur = s;
      if (a === 1) html += `<div class="shead">سورة ${esc(sura(s).name)} · ${sura(s).mk ? 'مكية' : 'مدنية'} · ${AR(sura(s).a.length)} آية</div>` + (hasBasmala(s) ? (() => { const bk = `${s}:0`, bo = peek.has(bk), bh = st.mode !== 'show' && !bo; return `<div class="basmala"><span class="ayah ${bh ? 'hid' : ''} ${bo && st.mode !== 'show' ? 'peek' : ''}" data-act="ayah" data-k="${bk}">${ayahInner(s, 0, st.mode, bo)}</span></div>`; })() : '');
      html += `<div class="ayat ${st.lines ? 'lines flow' : ''}">`;
    }
    const k = `${s}:${a}`, open = peek.has(k), hidden = st.mode !== 'show' && !open;
    const inW = w && s === w.s && a >= w.from && a <= w.to;
    html += `<span class="ayah ${hidden ? 'hid' : ''} ${open && st.mode !== 'show' ? 'peek' : ''}" data-act="ayah" data-k="${k}" ${inW ? 'style="box-shadow:inset 0 -3px 0 var(--gold)"' : ''}>${ayahInner(s, a, st.mode, open)} <button class="anum" data-act="card" data-k="${k}" aria-label="بطاقة الآية ${a}">${AR(a)}</button></span> `;
  }
  html += '</div>';
  return html;
}
function renderMushaf() {
  if (rc.state === 'idle' && S.settings.rtype != null) rc.type = S.settings.rtype;
  const st = S.settings, pg = S.page = Math.min(604, Math.max(1, S.page || 1));
  const list = Q.pages[pg];
  const s0 = list[0][0], j = sura(s0).j[list[0][1] - 1];
  const names = [...new Set(list.map((x) => sura(x[0]).name))].join(' · ');
  const html = mushafPageHTML(pg);
  const ic = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const hid = st.mode !== 'show';
  const EYE = hid ? '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.8 9.8 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>' : '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>';
  view(`<div class="mfs${calm ? ' calm' : ''}">
    <div class="rf-top">
      <button class="rbtn sm" data-act="drawerOpen" aria-label="القائمة">${ic('<path d="M4 7h16M4 12h16M4 17h16"/>')}</button>
      <button class="mf-title" data-act="index"><b>${esc(names)}</b><span>صفحة ${AR(pg)} · جزء ${AR(j)} ▾</span></button>
      <button class="rbtn sm" data-act="search" aria-label="بحث">${ic('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>')}</button>
      <button class="rbtn sm" data-act="dark" aria-label="الوضع الليلي" aria-pressed="${!!st.dark}">${ic('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/>')}</button>
    </div>
    <article class="page mf-page" id="page" data-act="calm">${html}
      ${st.taj ? `<div class="legend">${LEGEND.map(([c, l]) => `<span class="tj-${c}">${l}</span>`).join('')}</div>` : ''}
    </article>
    <div class="rf-bar">
      ${rc.state === 'review' && rc.blob ? `<button class="mf-result" data-act="openReview"><b>انتهى التسميع</b><span>${rc.type === 0 ? '' : errCount() ? `⚠ ${AR(errCount())} ملاحظة · ` : '✓ بلا ملاحظات · '}راجعي وأرسلي ‹</span></button>` : ''}
      <div class="rf-mic idle"><button class="mic-fab" data-act="recPage" aria-label="سمّعي هذه الصفحة">${ic('<path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Zm-7 9a7 7 0 0 0 14 0M12 19v3"/>')}</button><span>سمّعي</span></div>
      <div class="rf-tools">
        <div class="rt"><button class="rbtn" data-act="index" aria-label="الفهرس">${ic('<path d="M12 6c-2-1.5-5-2-8-1.5V19c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V4.5c-3-.5-6 0-8 1.5Zm0 0v14.5"/>')}</button><span>الفهرس</span></div>
        <div class="rt"><button class="rbtn${hid ? ' on' : ''}" data-act="eye" aria-pressed="${hid}" aria-label="${hid ? 'إظهار الآيات' : 'إخفاء الآيات'}">${ic(EYE)}</button><span>${hid ? 'إظهار' : 'إخفاء'}</span></div>
        <div class="rt"><button class="rbtn" data-act="pg" data-d="-1" aria-label="الصفحة السابقة" ${pg <= 1 ? 'disabled' : ''}>${ic('<path d="m9 5 7 7-7 7"/>')}</button><span>السابقة</span></div>
        <div class="rt"><button class="rbtn" data-act="pg" data-d="1" aria-label="الصفحة التالية" ${pg >= 604 ? 'disabled' : ''}>${ic('<path d="m15 5-7 7 7 7"/>')}</button><span>التالية</span></div>
        <div class="rt"><button class="rbtn" data-act="evalOpts" aria-label="نوع التقييم ومعاييره">${ic('<path d="M9 4h6v3H9zM9 5.5H6a1 1 0 0 0-1 1V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6.5a1 1 0 0 0-1-1h-3"/><path d="m8.5 13.5 2.5 2.5 4.5-5"/>')}</button><span>التقييم</span></div>
      </div>
    </div>
  </div>`);
  save();
  if (rc.type !== 0) Follow.load();
  if (st.taj && !TJ) loadTajweed().then(() => location.hash === '#mushaf' && renderMushaf());
  closeAyahMenu(); bindLongPress($('#page')); if (myGroup() && Remote.on) lessonsLoad().catch(() => {}); if (calm) { fitCalm(); document.fonts?.ready.then(() => calm && fitCalm()); }
  bindBook($('#page'), (d) => { const n = S.page + d; return n >= 1 && n <= 604 ? mushafPageHTML(n) : null; }, (d) => turnPage(d, true));
}
DRAWER_EXTRA.mushaf = () => { const st = S.settings, hm = st.hideMode || 'hide'; return `<div class="dlabel">خيارات المصحف</div>
  <div class="dlabel" style="font-size:.8rem;margin-top:4px">عند الإخفاء أظهري:</div>
  <div class="seg" style="margin:0 4px 8px">${MODES.slice(1).map(([id, l]) => `<button class="${hm === id ? 'on' : ''}" data-act="hideMode" data-v="${id}">${id === 'hide' ? 'لا شيء' : l}</button>`).join('')}</div>
  <button class="ditem" data-act="taj" role="switch" aria-checked="${!!st.taj}">${ico('mushaf')}<span class="grow">ألوان التجويد</span><i class="sw ${st.taj ? 'on' : ''}"></i></button>
  <button class="ditem" data-act="lines" role="switch" aria-checked="${!!st.lines}">${ico('reports')}<span class="grow">آية في كل سطر</span><i class="sw ${st.lines ? 'on' : ''}"></i></button>
  <button class="ditem" data-act="index">${ico('list')}<span class="grow">فهرس السور والأجزاء</span></button>`; };
/* نوع التقييم ومعاييره: من زر أسفل يسار المصحف */
function openEvalOpts() {
  const T = TYPES[rc.type];
  openSheet(`<div id="evalSheet"><h3 style="margin:0 0 10px">نوع التقييم</h3>
    <div class="types">${TYPES.map((t, i) => `<button class="type ${rc.type === i ? 'on' : ''}" data-act="rtype" data-v="${i}" aria-pressed="${rc.type === i}"><b>${t.l}</b><span>${t.sub}</span></button>`).join('')}</div>
    <section class="card" style="margin-top:12px">
      <div class="row between"><b>معايير التقييم</b><span class="small muted">يقيّمكِ: ${T.who}</span></div>
      <ul class="crit">${T.cats.map((c) => `<li>${CATS[c][0]}</li>`).join('')}${T.rules ? '<li>قائمة أحكام كل آية حكماً حكماً</li>' : ''}</ul>
      ${rc.type >= 2 ? '<button class="btn ghost sm" style="margin-top:10px" data-act="reviewTaj">راجعي أحكام التجويد للآيات قبل أن تبدئي</button>' : ''}
    </section>
    ${myGroup() ? `<button class="btn ghost block" data-act="useWird">ورد اليوم: ${esc(rangeLabel(wird().s, wird().from, wird().to))}</button>` : ''}
    <button class="btn block" style="margin-top:8px" data-act="close">تم</button></div>`);
}
/* ---------- قراءة بلا أزرار، وقائمة الآية بالضغط المطوّل ---------- */
let calm = false, amenuK = null, lpFired = 0;
function toggleCalm(v) { calm = v ?? !calm; $('.mfs')?.classList.toggle('calm', calm); requestAnimationFrame(fitCalm); }
/* عند إخفاء الأزرار تملأ الصفحة الشاشة: يُكبَّر الخط حتى تقارب الصفحة ارتفاع الشاشة دون تمرير */
function fitCalm() {
  const pg = $('#page'); if (!pg) return;
  pg.style.removeProperty('--q'); pg.classList.remove('fill');
  if (!calm) return;
  pg.classList.add('fill');
  const H = pg.clientHeight, base = parseFloat(getComputedStyle(pg).getPropertyValue('--q')) || 27;
  const over = (q) => { pg.style.setProperty('--q', q + 'px'); return pg.scrollHeight > H + 1; };
  if (over(base)) { pg.style.removeProperty('--q'); return; } // الصفحة أطول من الشاشة أصلاً: تبقى كما هي
  let lo = base, hi = base * 1.8;
  if (!over(hi)) lo = hi; else for (let k = 0; k < 9; k++) { const m = (lo + hi) / 2; if (over(m)) hi = m; else lo = m; }
  pg.style.setProperty('--q', Math.floor(lo * 10) / 10 + 'px');
}
addEventListener('resize', () => calm && fitCalm());
function closeAyahMenu() { $('#amenu')?.remove(); document.querySelectorAll('.ayah.sel').forEach((x) => x.classList.remove('sel')); amenuK = null; }
function openAyahMenu(sp) {
  closeAyahMenu();
  const k = sp.dataset.k, [s, a] = k.split(':').map(Number); if (!a) return;
  amenuK = k; sp.classList.add('sel'); navigator.vibrate?.(12);
  const has = !!S.mem[k], I = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const items = [
    ['tafsir', 'التفسير', '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11M9 8h6"/>'],
    ['tadabbur', 'التدبر', '<path d="M12 3a6 6 0 0 0-3.5 10.9V17h7v-3.1A6 6 0 0 0 12 3zM9.5 20h5"/>'],
    ['tajweed', 'التجويد', '<circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="7" r="2.5"/><circle cx="12" cy="16" r="2.5"/><path d="M9 8.5l2 5M15 8.5l-2 5"/>'],
    ...(lessonsForAyah(s, a).length ? [['lesson', 'درس الحلقة', '<path d="M8 5v14l11-7z"/>']] : []),
    ['memo', has ? 'محفوظة ✓' : 'حفظتها', '<path d="M6 3h12v18l-6-4-6 4z"/>'],
    ['copy', 'نسخ', '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>'],
    ['share', 'مشاركة', '<path d="M12 3v12M7 8l5-5 5 5M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6"/>'],
  ];
  const m = document.createElement('div'); m.id = 'amenu'; m.setAttribute('role', 'menu');
  m.innerHTML = `<div class="am-h">${esc(sura(s).name)} · آية ${AR(a)}</div><div class="am-g">${items.map(([v, l, d]) => `<button role="menuitem" data-act="amenu" data-v="${v}">${I(d)}<span>${l}</span></button>`).join('')}</div><i class="am-arrow"></i>`;
  document.body.appendChild(m);
  /* فوق الآية إن اتسع المكان، وإلا تحتها */
  const R = sp.getClientRects(), first = R[0] || sp.getBoundingClientRect(), last = R[R.length - 1] || first, H = m.offsetHeight, vw = innerWidth;
  const above = first.top - H - 14 > 10, top = above ? first.top - H - 12 : Math.min(innerHeight - H - 10, last.bottom + 12);
  m.style.top = top + 'px'; m.classList.add(above ? 'up' : 'down');
  const cx = above ? (first.left + first.right) / 2 : (last.left + last.right) / 2, W = m.offsetWidth;
  const left = Math.max(10, Math.min(vw - W - 10, cx - W / 2)); m.style.left = left + 'px';
  m.querySelector('.am-arrow').style.left = Math.max(18, Math.min(W - 18, cx - left)) + 'px';
}
async function ayahMenuAct(v) {
  const k = amenuK; if (!k) return; const [s, a] = k.split(':').map(Number), t = ayahText(s, a);
  const ref = `﴿${t}﴾ [${sura(s).name}: ${a}]`;
  closeAyahMenu();
  if (v === 'tafsir' || v === 'tadabbur' || v === 'tajweed') return openAyah(s, a, v);
  if (v === 'lesson') {
    const ls = lessonsForAyah(s, a); if (ls.length === 1) return openLesson(ls[0].id);
    openSheet(`<h2>دروس هذه الآية</h2><div class="list">${ls.map((l) => `<button class="item" data-act="lsnOpen" data-id="${l.id}"><span class="grow"><b>${esc(l.title)}</b><br><span class="small muted">${esc(l.subject)} · ${esc(l.author_name)}</span></span></button>`).join('')}</div><button class="btn ghost block" data-act="close">إغلاق</button>`);
    return;
  }
  if (v === 'memo') { if (S.mem[k]) { delete S.mem[k]; toast('أُلغي تعليمها محفوظة'); } else { S.mem[k] = Date.now(); touchDay(); toast('✓ عُلّمت محفوظة'); } save(); Remote.pushUD(); return; }
  if (v === 'copy') { try { await navigator.clipboard.writeText(ref); toast('نُسخت الآية'); } catch { toast('تعذّر النسخ'); } return; }
  if (v === 'share') { try { if (navigator.share) await navigator.share({ text: ref }); else { await navigator.clipboard.writeText(ref); toast('نُسخت الآية للمشاركة'); } } catch {} }
}
function bindLongPress(el) {
  if (!el) return; let tm = null, x0 = 0, y0 = 0;
  const cancel = () => { clearTimeout(tm); tm = null; };
  el.addEventListener('touchstart', (e) => {
    const sp = e.target.closest('.ayah'); if (!sp || e.touches.length > 1) return;
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; cancel();
    tm = setTimeout(() => { tm = null; lpFired = Date.now(); openAyahMenu(sp); }, 480);
  }, { passive: true });
  el.addEventListener('touchmove', (e) => { if (tm && Math.hypot(e.touches[0].clientX - x0, e.touches[0].clientY - y0) > 10) cancel(); }, { passive: true });
  el.addEventListener('touchend', cancel); el.addEventListener('touchcancel', cancel);
  el.addEventListener('contextmenu', (e) => { const sp = e.target.closest('.ayah'); if (!sp) return; e.preventDefault(); lpFired = Date.now(); openAyahMenu(sp); });
  el.addEventListener('scroll', closeAyahMenu, { passive: true });
}
/* ---------- تقليب كالكتاب: الصفحة تتبع الإصبع، والصفحة المجاورة تظهر بجانبها يفصل بينهما فاصل ----------
   d = +1 الصفحة التالية (تأتي من اليسار كالمصحف)، d = -1 السابقة */
const GUT = 14;
function bookGhost(el, html, cls) {
  const g = document.createElement('div');
  g.className = el.className.replace(/\bflip[NP]\b/g, '') + ' pg-ghost ' + (cls || '');
  g.setAttribute('aria-hidden', 'true');
  g.style.cssText = `position:absolute;top:${el.offsetTop}px;left:${el.offsetLeft}px;width:${el.offsetWidth}px;height:${el.offsetHeight}px;overflow:hidden;margin:0`;
  g.innerHTML = html.replace(/ id="(rv|page)"/g, '');
  const gut = document.createElement('i'); gut.className = 'pg-gutter'; gut.setAttribute('aria-hidden', 'true');
  gut.style.cssText = `position:absolute;top:${el.offsetTop}px;left:${el.offsetLeft}px;height:${el.offsetHeight}px;width:${GUT}px`;
  el.parentNode.appendChild(g); el.parentNode.appendChild(gut); g._gut = gut; return g;
}
/* الفاصل بين الصفحتين: side = جهة الصفحة المجاورة من الحالية (-1 يسار، +1 يمين) */
const gutAt = (el, g, x, side) => { if (g?._gut) g._gut.style.transform = `translateX(${side < 0 ? x - GUT : x + el.offsetWidth}px)`; };
const gutT = (g, t) => { if (g?._gut) g._gut.style.transition = t; };
const ghostRm = (g) => { g?._gut?.remove(); g?.remove(); };
const bookPos = (el, g, d, x) => {
  const W = el.offsetWidth + GUT;
  el.style.transform = `translateX(${x}px)`;
  if (g) { g.style.transform = `translateX(${x - d * W}px)`; gutAt(el, g, x, -d); }
};
/* حركة جاهزة (للأزرار والتقليب التلقائي): الصفحة الجديدة في el، والقديمة تخرج */
function bookSlide(el, oldHTML, d) {
  if (!el || !oldHTML || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const g = bookGhost(el, oldHTML), W = el.offsetWidth + GUT;
  /* الصفحة القديمة في مكانها، والجديدة بجانبها من جهة القدوم */
  el.style.transition = g.style.transition = 'none'; gutT(g, 'none');
  el.style.transform = `translateX(${-d * W}px)`; g.style.transform = 'translateX(0)'; gutAt(el, g, -d * W, d);
  void el.offsetWidth;
  const T = 'transform .38s cubic-bezier(.2,.7,.2,1)';
  el.style.transition = g.style.transition = T; gutT(g, T);
  el.style.transform = 'translateX(0)'; g.style.transform = `translateX(${d * W}px)`; gutAt(el, g, 0, d);
  setTimeout(() => { ghostRm(g); el.style.transition = el.style.transform = ''; }, 420);
}
/* السحب بالإصبع. neighbor(d) يعيد HTML الصفحة المجاورة أو null، وcommit(d) ينفّذ التقليب */
function bindBook(el, neighbor, commit) {
  if (!el) return;
  let x0 = null, y0 = null, t0 = 0, mode = 0, d = 0, g = null, dx = 0;
  const reset = () => { ghostRm(g); g = null; el.style.transition = el.style.transform = ''; mode = 0; x0 = null; };
  el.addEventListener('touchstart', (e) => { if (e.touches.length > 1) return; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now(); mode = 0; dx = 0; }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (x0 == null) return;
    dx = e.touches[0].clientX - x0; const dy = e.touches[0].clientY - y0;
    if (!mode) { if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return; mode = Math.abs(dx) > Math.abs(dy) * 1.2 ? 1 : 2; }
    if (mode !== 1) return;
    if (e.cancelable) e.preventDefault();
    const nd = dx > 0 ? 1 : -1;
    if (nd !== d || !g) { ghostRm(g); d = nd; const h = neighbor(d); g = h ? bookGhost(el, h) : null; el.style.transition = 'none'; if (g) { g.style.transition = 'none'; gutT(g, 'none'); } }
    bookPos(el, g, d, g ? dx : dx / 4); /* لا صفحة بعدها: مقاومة خفيفة */
  }, { passive: false });
  el.addEventListener('touchend', () => {
    if (x0 == null || mode !== 1) { x0 = null; mode = 0; return; }
    const W = el.offsetWidth + GUT, fast = Math.abs(dx) > 40 && Date.now() - t0 < 280, go = g && (Math.abs(dx) > W * 0.28 || fast);
    const T = 'transform .3s cubic-bezier(.2,.7,.2,1)';
    el.style.transition = T; if (g) { g.style.transition = T; gutT(g, T); }
    if (go) {
      bookPos(el, g, d, d * W); const dd = d, gg = g; g = null;
      setTimeout(() => { el.style.transition = 'none'; commit(dd); ghostRm(gg); el.style.transform = ''; }, 300);
    } else { bookPos(el, g, d, 0); const gg = g; g = null; setTimeout(() => { ghostRm(gg); el.style.transition = el.style.transform = ''; }, 300); }
    x0 = null; mode = 0;
  });
  el.addEventListener('touchcancel', reset);
}
function bindSwipe(el) {
  if (!el) return; let x0 = null, y0 = null;
  el.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) turnPage(dx > 0 ? 1 : -1);
  });
}
/* ---------- البحث: اسم سورة أو كلمات من آية ---------- */
const normAr = (t) => String(t || '').replace(/وٰ/g, 'ا').replace(/[ؐ-ًؚ-ٰٟۖ-ۭ࣓-ࣿـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/[ىیۍې]/g, 'ي').replace(/ک/g, 'ك').replace(/[ہۀەة]/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/[^ء-ي\s]/g, '').replace(/\s+/g, ' ').trim();
const noAlef = (t) => t.replace(/[اء]/g, '');
let SIDX = null;
function searchIdx() {
  if (!SIDX) { SIDX = []; for (let n = 1; n <= 114; n++) sura(n).a.forEach((t, i) => { const x = normAr(t); SIDX.push([n, i + 1, x, noAlef(x)]); }); }
  return SIDX;
}
function openSearch() {
  closeDrawer();
  openSheet(`<div class="srch"><h3 style="margin:0 0 10px">البحث في المصحف</h3>
    <input id="sq" class="inp" type="search" enterkeyhint="search" placeholder="اسم سورة أو كلمات من آية" autocomplete="off">
    <div id="sres" class="sres"><p class="small muted">مثلاً: «الكهف» أو «ولقد يسرنا القرآن».</p></div></div>`);
  const i = $('#sq'); if (!i) return;
  setTimeout(() => i.focus(), 50);
  i.addEventListener('input', () => { clearTimeout(openSearch.t); openSearch.t = setTimeout(() => doSearch(i.value), 180); });
}
function doSearch(q) {
  const el = $('#sres'); if (!el) return;
  const n = normAr(q), n2 = noAlef(n);
  if (n.length < 2) { el.innerHTML = '<p class="small muted">اكتبي حرفين أو أكثر.</p>'; return; }
  const surs = []; for (let x = 1; x <= 114; x++) { const nm = normAr(sura(x).name); if (nm.includes(n) || noAlef(nm).includes(n2)) surs.push(x); }
  const ays = []; let total = 0;
  for (const [x, a, t, t2] of searchIdx()) if (t.includes(n) || (n2.length > 1 && t2.includes(n2))) { total++; if (ays.length < 60) ays.push([x, a]); }
  const cut = (t) => { const w = t.split(' '); return w.slice(0, 9).join(' ') + (w.length > 9 ? ' …' : ''); };
  el.innerHTML = (surs.length ? '<div class="slabel">سورة</div>' + surs.map((x) => `<button class="sitem" data-act="goAyah" data-k="${x}:1"><b>سورة ${esc(sura(x).name)}</b><span class="muted small">${AR(sura(x).a.length)} آية · صفحة ${AR(ayahPage(x, 1))}</span></button>`).join('') : '')
    + (ays.length ? `<div class="slabel">نص الآية <span class="muted small">(${AR(total)} نتيجة)</span></div>` + ays.map(([x, a]) => `<button class="sitem" data-act="goAyah" data-k="${x}:${a}"><b>${esc(sura(x).name)} · الآية ${AR(a)}</b><span class="sq">${esc(cut(sura(x).a[a - 1]))}</span></button>`).join('') : '')
    || '<p class="small muted">لا توجد نتائج. جرّبي كلمة أخرى.</p>';
}
function turnPage(d, dragged) { const n = S.page + d; if (n < 1 || n > 604) return; const oldH = dragged ? null : $('#page')?.innerHTML; S.page = n; peek = new Set(); renderMushaf(); window.scrollTo(0, 0); const pe = $('.mf-page'); if (pe) pe.scrollTop = 0; if (oldH) bookSlide(pe, oldH, d); }

/* فهرس المصحف */
let idxTab = 'surah';
function openIndex() {
  const body = () => {
    if (idxTab === 'surah') return `<div class="surah-search"><input id="sq" class="inp" placeholder="ابحثي باسم السورة" aria-label="بحث"></div>
      <div class="list" id="slist">${Q.surahs.map((s) => `<button class="item" data-act="goSurah" data-v="${s.n}" data-name="${esc(s.name)}"><span class="num">${AR(s.n)}</span><span class="grow"><b>${esc(s.name)}</b><br><span class="muted small">${s.mk ? 'مكية' : 'مدنية'} · ${AR(s.a.length)} آية</span></span><span class="muted small">ص ${AR(s.p[0])}</span></button>`).join('')}</div>`;
    if (idxTab === 'juz') return `<div class="grid3">${Array.from({ length: 30 }, (_, i) => i + 1).map((j) => `<button class="btn ghost" data-act="goPage" data-v="${Q.juz[j][2]}">الجزء ${AR(j)}</button>`).join('')}</div>`;
    return `<label class="lbl" for="pgi">رقم الصفحة (١ – ٦٠٤)</label><div class="row"><input id="pgi" class="inp" type="number" min="1" max="604" inputmode="numeric" style="flex:1;direction:ltr" value="${S.page}"><button class="btn" data-act="goPageInput">اذهبي</button></div>`;
  };
  const draw = () => {
    openSheet(`<div class="seg" style="margin-bottom:12px">${[['surah', 'السور'], ['juz', 'الأجزاء'], ['page', 'صفحة']].map(([id, l]) => `<button class="${idxTab === id ? 'on' : ''}" data-act="idxTab" data-v="${id}">${l}</button>`).join('')}</div>${body()}`);
    const q = $('#sq');
    if (q) q.addEventListener('input', () => { const v = q.value.trim(); $$('#slist .item').forEach((b) => { b.hidden = v && !b.dataset.name.includes(v); }); });
  };
  openIndex.draw = draw; draw();
}

/* ---------- بطاقة الآية ---------- */
let card = { s: 1, a: 1, tab: 'tafsir', book: 'mizan' };
async function openAyah(s, a, tab) {
  card.s = s; card.a = a; if (tab) card.tab = tab;
  if (!TJ && card.tab === 'tajweed') await loadTajweed();
  const k = `${s}:${a}`, t = ayahText(s, a), tabs = [['tafsir', 'التفسير'], ['tadabbur', 'التدبر'], ['tajweed', 'التجويد']];
  let body = '';
  if (card.tab === 'tafsir') {
    const b = TAFSIRS.find((x) => x.id === card.book) || TAFSIRS[0];
    body = `<div class="row" style="gap:8px;margin:12px 0">${TAFSIRS.map((x) => `<button class="chip ${x.id === b.id ? 'on' : ''}" data-act="book" data-v="${x.id}">${esc(x.name)}</button>`).join('')}</div>
      <div class="card"><div class="muted small">${esc(b.kind)}</div><h3>${esc(b.name)}</h3><div id="tafsirBody"><p class="muted">جاري التحميل…</p></div></div>`;
  } else if (card.tab === 'tadabbur') {
    const g = myGroup(), w = wird();
    const q = g && g.question && s === w.s && a >= w.from && a <= w.to ? g.question : '';
    body = `<div class="card" style="margin-top:12px">${q ? `<div class="muted small">سؤال التدبر من المعلمة</div><h3>${esc(q)}</h3>` : `<h3>وقفة تدبر</h3><p class="muted small">ما الذي استوقفكِ في هذه الآية؟ وماذا تودّين أن تطبّقي منها اليوم؟</p>`}
      <label class="lbl" for="refl">تأمّلكِ الخاص (يظهر لكِ وحدكِ)</label>
      <textarea id="refl" class="inp">${esc(S.refl[k] || '')}</textarea>
      <button class="btn block" style="margin-top:10px" data-act="saveRefl" data-k="${k}">احفظي التأمل</button></div>`;
  } else {
    const L = anns(s, a), seen = new Set(), rows = [];
    for (const x of L) {
      const word = wordsAround(t, x.st, x.en), key = x.rule + '|' + word;
      if (seen.has(key) || !RULE_INFO[x.rule]) continue; seen.add(key);
      const [n, c, why] = RULE_INFO[x.rule];
      rows.push(`<div class="rule tj-${c}"><b>${n}</b><span class="word">${esc(word)}</span><p>${why}</p></div>`);
    }
    body = `<p class="muted small" style="margin:12px 0 8px">أحكام هذه الآية، راجعيها قبل التسميع.</p>
      <div class="stack">${rows.join('') || '<div class="slot">لا توجد أحكام ملوّنة مسجّلة لهذه الآية.</div>'}</div>
      <p class="muted small" style="margin-top:10px">الأحكام مولّدة آلياً من بيانات تجويد مفتوحة، وتراجعها المعلمة. أحكام الإظهار والتفخيم والترقيق غير ملوّنة حالياً.</p>`;
  }
  const big = card.tab === 'tajweed' ? colorize(t, anns(s, a)) : esc(t);
  const has = !!S.mem[k];
  openSheet(`
    <div class="row between"><b>سورة ${esc(sura(s).name)} · آية ${AR(a)}</b><button class="icon-btn" data-act="close" aria-label="إغلاق">✕</button></div>
    <div class="ayahbig">${big} <span class="anum" style="font-size:.5em">${AR(a)}</span></div>
    <div class="grid3" style="margin:10px 0">
      <button class="btn ghost sm" data-act="ayahNav" data-d="-1" ${a <= 1 ? 'disabled' : ''}>السابقة</button>
      <button class="btn sm ${has ? '' : 'ghost'}" data-act="memo" data-k="${k}">${has ? '✓ محفوظة' : 'حفظتها'}</button>
      <button class="btn ghost sm" data-act="ayahNav" data-d="1" ${a >= sura(s).a.length ? 'disabled' : ''}>التالية</button>
    </div>
    <div class="seg">${tabs.map(([id, l]) => `<button class="${card.tab === id ? 'on' : ''}" data-act="cardTab" data-v="${id}">${l}</button>`).join('')}</div>
    ${body}`);
  if (card.tab === 'tafsir') {
    const d = await loadTafsir(card.book), el = $('#tafsirBody');
    if (!el) return;
    const txt = d && (d[k] || d.ayat?.[k]);
    el.innerHTML = txt ? `<div class="tafsir-text">${esc(txt)}</div>` : '<div class="slot">لم يُضَف نص هذا التفسير بعد.<br>سيُضاف هنا مقسّماً على الآيات فور وصول الملفات المعتمدة.</div>';
  }
}

/* ---------- الطبقة المنبثقة ---------- */
function openSheet(html) {
  const sh = $('#sheet');
  sh.innerHTML = `<div class="panel" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
  sh.hidden = false; document.body.style.overflow = 'hidden';
}
function closeSheet() {
  const sh = $('#sheet'); if (sh.hidden) return;
  sh.hidden = true; sh.innerHTML = ''; document.body.style.overflow = '';
  if (gradeUrl) { URL.revokeObjectURL(gradeUrl); gradeUrl = null; }
}

/* ---------- التسميع ---------- */
let rc = { type: 2, s: null, from: null, to: null, state: 'idle', blob: null, url: null, t0: 0, err: '', pos: 0, hints: [] };
/* كلمات المقطع كقائمة واحدة: {a, i, w} بدون علامات الوقف */
function rangeWords(s, from, to) {
  const out = [];
  for (let a = firstA(s, from); a <= to; a++) ayahText(s, a).split(' ').forEach((w, i) => { if (!isMark(w)) out.push({ a, i, w }); });
  return out;
}
/* لوحة الآيات أثناء التسميع: صفحة مصحف مدني بأسطرها الحقيقية (data/lines.json)، والمخفي مكانه محفوظ بعرض الكلمة نفسها */
let LINES = null, linesP = null;
function loadLines() {
  if (LINES || linesP) return linesP;
  return (linesP = fetch('data/lines.json').then((r) => r.json()).then((d) => { LINES = d; if ((rc.state === 'rec' || rc.state === 'ready') || rc.state === 'review') renderRecite(); }).catch(() => { linesP = null; }));
}
/* كلمات المصحف بالتتابع من موضع: {s, a, i, w, mk (علامات الوقف بعدها), end (آخر كلمة في الآية)} */
function* quranWords(s, a, skip) {
  for (; s <= 114; s++, a = 1) {
    const n = sura(s).a.length;
    for (; a <= n; a++) {
      const parts = ayahText(s, a).split(' '), idx = [];
      parts.forEach((w, i) => { if (!isMark(w)) idx.push(i); });
      for (let k = skip; k < idx.length; k++) {
        const i = idx[k]; let mk = '';
        for (let m = i + 1; m < parts.length && isMark(parts[m]); m++) mk += ' ' + parts[m];
        yield { s, a, i, w: parts[i], mk, end: k === idx.length - 1 };
      }
      skip = 0;
    }
  }
}
/* أسطر الصفحات التي يقع فيها المقطع، مقصوصة من أول سطر فيه إلى آخر سطر */
function recLines() {
  if (!LINES) return null;
  const s = rc.s, from = Math.max(1, rc.from), to = rc.to, p0 = ayahPage(s, from), p1 = ayahPage(s, to), all = [];
  for (let p = p0; p <= p1; p++) {
    const P = LINES[p]; if (!P) return null;
    const it = quranWords(...P.f), pl = [];
    P.l.forEach((L) => {
      if (typeof L === 'number') { const items = []; for (let n = 0; n < L; n++) { const x = it.next().value; if (x) items.push(x); } pl.push({ t: 'w', items, p }); }
      else pl.push(L === 'b' ? { t: 'b', p } : { t: 'h', s: +L.slice(1), p });
    });
    /* سطر البسملة يتبع سورة السطر الذي بعده */
    pl.forEach((l, k) => { if (l.t === 'b') l.s = pl.slice(k + 1).find((x) => x.t === 'w')?.items[0]?.s ?? s; });
    all.push(...pl);
  }
  const inR = (l) => (l.t === 'w' ? l.items.some((x) => x.s === s && x.a >= from && x.a <= to) : l.s === s && from === 1);
  const a = all.findIndex(inR), b = all.length - 1 - [...all].reverse().findIndex(inR);
  if (a < 0) return null;
  const out = all.slice(a, b + 1);
  /* ترويسة السورة قد تقع آخر الصفحة السابقة */
  if (from === 1 && out[0].t !== 'h') out.unshift({ t: 'h', s, p: out[0].p });
  return out;
}
/* ---- شاشة التسميع صفحةً صفحة كالمصحف ---- */
const PL = new Map();
/* أسطر صفحة واحدة من المصحف بترتيبها الحقيقي */
function pageLines(p) {
  if (!LINES || !LINES[p]) return null;
  if (PL.has(p)) return PL.get(p);
  const P = LINES[p], it = quranWords(...P.f), pl = [];
  P.l.forEach((L) => {
    if (typeof L === 'number') { const items = []; for (let n = 0; n < L; n++) { const x = it.next().value; if (x) items.push(x); } pl.push({ t: 'w', items, p }); }
    else pl.push(L === 'b' ? { t: 'b', p } : { t: 'h', s: +L.slice(1), p });
  });
  pl.forEach((l, k) => { if (l.t === 'b') l.s = pl.slice(k + 1).find((x) => x.t === 'w')?.items[0]?.s; });
  PL.set(p, pl); return pl;
}
/* في أي صفحة تقع هذه الكلمة (الآية الطويلة قد تمتد إلى الصفحة التالية) */
function wordPage(s, a, i) {
  const p0 = ayahPage(s, Math.max(1, a));
  if (!LINES) return p0;
  if (a < 1) { for (const p of [p0, p0 - 1]) if (pageLines(p)?.some((l) => l.t === 'b' && l.s === s)) return p; return p0; }
  for (let p = p0; p <= Math.min(604, p0 + 2); p++) if (pageLines(p)?.some((l) => l.t === 'w' && l.items.some((x) => x.s === s && x.a === a && x.i === i))) return p;
  return p0;
}
/* صفحة موضع القراءة الحالي، والصفحة المعروضة (قد تكون غيرها إذا قلّبت القارئة بيدها) */
function followPage() {
  const ws = rangeWords(rc.s, rc.from, rc.to), x = ws[Math.min(rc.pos || 0, ws.length - 1)];
  return x ? wordPage(rc.s, x.a, x.i) : ayahPage(rc.s, Math.max(1, rc.from));
}
const viewPage = () => rc.vp || followPage();
/* مقطع الصفحة: آيات السورة الغالبة فيها */
function pagePassage(pg) {
  const list = Q.pages[pg], cnt = {};
  list.forEach((x) => { cnt[x[0]] = (cnt[x[0]] || 0) + 1; });
  const s0 = +Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a] || b - a)[0], as = list.filter((x) => x[0] === s0).map((x) => x[1]);
  return { s: s0, from: Math.min(...as), to: Math.max(...as) };
}
/* تقليب الصفحة باليد في شاشة التسميع */
function recTurn(d) {
  if (!LINES || (rc.state !== 'rec' && rc.state !== 'ready')) return;
  const n = viewPage() + d; if (n < 1 || n > 604) return;
  if (rc.state === 'ready') {
    /* قبل بدء التسجيل: الصفحة التي تقلّبين إليها تصير هي المقطع */
    const pp = pagePassage(n); rc.s = pp.s; rc.from = pp.from; rc.to = pp.to; rc.err = '';
    rc.pos = rangeWords(rc.s, rc.from, rc.to).filter((x) => x.a === 0).length; rc.hints = []; rc.marks = []; rc.vp = null; rc.fit = null; rc.flip = d;
    if (rc.fromMushaf) S.page = n;
    renderRecite(); return;
  }
  /* أثناء التسجيل: تقليب للنظر فقط، والمتابعة تنتقل حين تسمع القراءة من الموضع الجديد */
  rc.vp = n === followPage() ? null : n; rc.vpAt = Date.now(); Follow.view(rc.vp);
  refreshPanel();
}
function bindRecSwipe(el) {
  if (!el) return;
  return bindBook(el, (d) => {
    if (!LINES || (rc.state !== 'rec' && rc.state !== 'ready')) return null;
    const n = viewPage() + d; if (n < 1 || n > 604) return null;
    const keep = [rc.vp, rc.s, rc.from, rc.to, rc.pos, rc.marks, rc.hints];
    if (rc.state === 'ready') { const pp = pagePassage(n); rc.s = pp.s; rc.from = pp.from; rc.to = pp.to; rc.pos = 0; rc.marks = []; rc.hints = []; } else rc.vp = n;
    const h = recitePanel(false);
    [rc.vp, rc.s, rc.from, rc.to, rc.pos, rc.marks, rc.hints] = keep;
    return h;
  }, (d) => { rc.noFx = true; recTurn(d); rc.noFx = false; $('.rf-page')?.classList.remove('flipN', 'flipP'); });
}
function turnFx(d, oldHTML) { const box = $('.rf-page'); if (!box || rc.noFx) return; box.scrollTop = 0; box.classList.remove('flipN', 'flipP'); if (oldHTML) bookSlide(box, oldHTML, d); else { void box.offsetWidth; box.classList.add(d > 0 ? 'flipN' : 'flipP'); } }
function pageMeta(p) {
  const x = Q.pages[p]?.[0], el = $('#rfMeta'), nm = $('#rfSura');
  if (el) el.textContent = `ص ${AR(p)}${x ? ' · ج ' + AR(sura(x[0]).j[x[1] - 1]) : ''}`;
  if (nm) nm.textContent = sura(rc.vp && x ? pagePassage(p).s : rc.s).name;
}
/* تهيئة النص لخط المجمع: التنوين المتتابع بحركات التنوين العادية */
const qf = (w) => w.replace(/[\u08F0-\u08F2]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x08F0 + 0x064B))
  /* الياء: منقوطة وسط الكلمة، وغير منقوطة في آخرها كما في المصحف */
  .replace(/\u06CC(?=[\u064B-\u065F\u0670\u06D6-\u06ED]*[\u0620-\u064A\u066E-\u06D3])/g, '\u064A').replace(/\u06CC/g, '\u0649')
  .replace(/\u06DF/g, '\u06E0').replace(/\u0305/g, '').replace(/\u08F3/g, '\u06E5');
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5l2.6 4.1 4.8-.9-.9 4.8 4.1 2.6-4.1 2.6.9 4.8-4.8-.9L12 22.5l-2.6-4.1-4.8.9.9-4.8L1.4 12l4.1-2.6-.9-4.8 4.8.9z"/><circle cx="12" cy="12" r="4.2"/></svg>';
function recitePanel(done) {
  const ws = rangeWords(rc.s, rc.from, rc.to), hk = new Set(rc.hints.map((h) => h.k)), all = rc.type === 0;
  const J = new Map(ws.map((x, j) => [`${x.a}:${x.i}`, j]));
  /* أثناء التسميع نعرض صفحة مصحف واحدة (تُقلَّب كالكتاب)، وما ليس من المقطع فيها يبقى مخفياً كغيره */
  const paged = !done && !!LINES && (rc.state === 'rec' || rc.state === 'ready');
  const word = (x, j) => {
    const txt = esc(qf(x.w)) + (x.mk ? `<span class="wm">${esc(x.mk)}</span>` : '');
    if (j == null) return paged && !all ? (rc.peek ? `<span class="w peek">${txt}</span>` : `<span class="hw" aria-hidden="true">${txt}</span>`) : `<span class="ctx">${txt}</span>`;
    const k = `${rc.s}:${x.a}:${x.i}`;
    if (all || done || (j < rc.pos && rc.marks?.[j] !== 'skip')) return `<span class="w ${hk.has(k) ? 'hint' : rc.marks?.[j] || ''}${!done && !all && j === rc.pos - 1 ? ' now' : ''}">${txt}</span>`;
    /* سُمعت كلمة خاطئة مكان هذه: تظهر بالأحمر فوراً، وتكمل القارئة بما بعدها */
    if (!done && !all && j === rc.wrongAt) return `<span class="w err now">${txt}</span>`;
    return rc.peek && !done ? `<span class="w peek">${txt}</span>` : `<span class="hw" aria-hidden="true">${txt}</span>`;
  };
  const med = (a) => `<span class="am">${AR(a)}</span>`;
  const lines = paged ? pageLines(viewPage()) : recLines();
  if (!lines) {
    /* احتياط قبل تحميل ترتيب الأسطر: نص منساب */
    let html = '';
    ws.forEach((x, j) => { html += (x.a === 0 && x.i === 0 ? '<div class="mb">' : '') + word({ ...x, mk: '' }, j) + (ws[j + 1]?.a !== x.a ? (x.a ? ' ' + med(x.a) : '</div>') : '') + ' '; });
    return `<div class="mp flow" id="rv">${html}</div>`;
  }
  let html = '', lastP = lines[0].p;
  lines.forEach((l) => {
    if (l.p !== lastP) { html += `<div class="pgsep"><span>${AR(lastP)}</span></div>`; lastP = l.p; }
    if (l.t === 'h') html += `<div class="sh"><span>${STAR}<b>سورة ${esc(sura(l.s).name)}</b>${STAR}</span></div>`;
    else if (l.t === 'b') {
      const bw = !paged || l.s === rc.s ? ws.filter((x) => x.a === 0) : [];
      html += `<div class="ml mb">${bw.length ? bw.map((x) => word(x, J.get(`0:${x.i}`))).join(' ') : `<span class="ctx">${esc(qf(BASMALA))}</span>`}</div>`;
    } else {
      const last = l.items[l.items.length - 1], c = l.p <= 2 || (last.end && last.a === sura(last.s).a.length);
      html += `<div class="ml ${c ? 'c' : 'j'}">${l.items.map((x) => {
        const j = x.s === rc.s ? J.get(`${x.a}:${x.i}`) : undefined;
        return x.end ? `<span class="g">${word(x, j)}${med(x.a)}</span>` : word(x, j);
      }).join(' ')}</div>`;
    }
  });
  const f = rc.fit || {};
  return `<div class="mp${f.flow ? ' flow' : ''}" id="rv"${f.fs ? ` style="font-size:${f.fs}px"` : ''}>${html}<div class="pgsep end"><span>${AR(lastP)}</span></div></div>`;
}
/* نصغّر الخط حتى يتسع أطول سطر لعرض الشاشة؛ ومع الخط الكبير جداً نترك الآيات تنساب بدل التصغير */
function fitPanel() {
  const pg = $('#rv'); if (!pg || !LINES) return;
  pg.classList.remove('flow'); pg.style.fontSize = '';
  const base = parseFloat(getComputedStyle(pg).fontSize), ls = [...pg.querySelectorAll('.ml.j,.ml.c')];
  const ratio = () => ls.reduce((r, l) => (l.scrollWidth > l.clientWidth ? Math.min(r, l.clientWidth / l.scrollWidth) : r), 1);
  let fs = base;
  for (let k = 0; k < 6; k++) { const r = ratio(); if (r >= 1) break; fs = Math.min(fs - 0.5, fs * r * 0.98); pg.style.fontSize = fs + 'px'; }
  const flow = S.settings.size >= 2 ? fs < base * 0.9 : fs < 17;
  fs = Math.round(fs * 10) / 10; rc.fit = flow ? { flow: true } : fs < base ? { fs } : {};
  if (flow) { pg.classList.add('flow'); pg.style.fontSize = ''; }
}
document.fonts?.addEventListener?.('loadingdone', () => { if ((rc.state === 'rec' || rc.state === 'ready') || rc.state === 'review') fitPanel(); });
window.addEventListener('resize', () => { if ((rc.state === 'rec' || rc.state === 'ready') || rc.state === 'review') fitPanel(); });
let recorder = null, recStream = null, recTimer = null;

/* ---------- المتابعة التلقائية: مستمع يعمل على جهاز الحافظة نفسه (live/) ويكشف الكلمات وهي تقرأ ---------- */
const Follow = {
  w: null, ready: false, p: 0, err: '', on: false, off: 0, lvl: 0, ctx: null, src: null, node: null, words: null, lastFinal: null, waiters: [],
  ok() { return typeof Worker !== 'undefined' && !!(window.AudioContext || window.webkitAudioContext) && !!window.WebAssembly; },
  load() {
    if (this.w || this.err || !this.ok()) { if (!this.ok()) this.err = 'unsupported'; return; }
    try { this.w = new Worker('live/follow-worker.js?v=16', { type: 'module' }); } catch { this.err = 'unsupported'; this.ui(); return; }
    this.w.onmessage = (e) => this.msg(e.data);
    this.w.onerror = () => { if (!this.ready) { this.err = 'load'; this.ui(); } };
    this.w.postMessage({ type: 'load' });
  },
  msg(m) {
    if (m.sid != null && m.sid !== this.sid) return; // رسالة من جلسة سابقة (قبل الانتقال إلى موضع آخر)
    if (m.type === 'progress') { this.p = m.p; this.ui(); }
    else if (m.type === 'ready') {
      this.ready = true; this.ui();
      /* بدأت التسجيل قبل اكتمال التحميل: نشغّل المتابعة الآن من حيث وصلت */
      if (rc.state === 'rec' && recStream && rc.type !== 0 && !this.on) {
        const ws = rangeWords(rc.s, rc.from, rc.to);
        this.start(recStream, ws, rc.pos).then((ok) => { if (ok) renderRecite(); });
      }
    }
    else if (m.type === 'error') {
      if (!this.ready) { this.err = 'load'; this.ui(); }
      else if (this.on) { this.halt(); const n = $('#liveNote'); if (n) { n.textContent = 'توقفت المتابعة التلقائية بسبب خطأ، أكملي بالأزرار. (' + String(m.msg || '').slice(0, 60) + ')'; n.className = 'livenote bad'; } }
    }
    else if (m.type === 'words') this.words = m.words;
    else if (m.type === 'locate') onLocate(m);
    else if (m.type === 'nofinal') { const ws = this.waiters; this.waiters = []; ws.forEach((f) => f(null)); }
    else if (m.type === 'state') {
      if (m.final) { this.lastFinal = m; const ws = this.waiters; this.waiters = []; ws.forEach((f) => f(m)); }
      else onFollow(m);
    }
  },
  /* تبدأ مع التسجيل وعلى نفس المايك (فتح المايك مرتين يتعارض في الآيفون) */
  /* مسار الصوت إلى المحرك. يبقى قائماً بين التسميعات ما دام الميكروفون نفسه مفتوحاً
     (في الآيفون: مصدر جديد من ميكروفون سبق ربطه بسياق أُغلق قد يصل صامتاً) */
  async wire(stream, fresh) {
    if (!fresh && this.ctx && this.ctx.state !== 'closed' && this.wStream === stream && this.node) { await this.ctx.resume(); return; }
    this.unwire();
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC(); await this.ctx.resume(); this.wStream = stream;
    this.src = this.ctx.createMediaStreamSource(stream);
    const send = (pcm) => { this.pcmN = (this.pcmN || 0) + 1; if (this.on && !rc.paused) this.w.postMessage({ type: 'audio', pcm }, [pcm.buffer]); };
    try {
      await this.ctx.audioWorklet.addModule('live/pcm-worklet.js?v=5');
      this.node = new AudioWorkletNode(this.ctx, 'pcm-tap', { numberOfInputs: 1, numberOfOutputs: 0 });
      this.node.port.onmessage = (e) => send(e.data);
      this.src.connect(this.node);
    } catch {
      this.node = this.ctx.createScriptProcessor(4096, 1, 1);
      this.node.onaudioprocess = (e) => send(new Float32Array(e.inputBuffer.getChannelData(0)));
      const mute = this.ctx.createGain(); mute.gain.value = 0; this.src.connect(this.node); this.node.connect(mute); mute.connect(this.ctx.destination);
    }
  },
  unwire() {
    try { this.node?.disconnect(); this.src?.disconnect(); } catch { /* لا شيء */ }
    try { this.ctx?.close(); } catch { /* لا شيء */ }
    this.ctx = this.src = this.node = this.wStream = null;
  },
  /* حارس: إن لم يصل صوت إلى المحرك خلال ثوانٍ من البدء نعيد بناء المسار مرة */
  guard() {
    clearTimeout(this.gT); const n0 = this.pcmN || 0, sid = this.sid;
    this.gT = setTimeout(async () => {
      if (!this.on || this.sid !== sid || rc.paused || (this.pcmN || 0) > n0) return;
      try { await this.wire(this.wStream, true); } catch { /* */ }
      const n1 = this.pcmN || 0;
      setTimeout(() => { if (this.on && this.sid === sid && (this.pcmN || 0) === n1) { const n = $('#liveNote'); if (n) { n.textContent = 'لا يصل الصوت إلى المتابعة. أوقفي التسجيل وابدئي من جديد.'; n.className = 'livenote warn'; } } }, 3500);
    }, 3000);
  },
  async start(stream, ws, off = 0) {
    if (!this.ready || !stream) return false;
    this.off = off; this.lvl = 0; ws = ws.slice(off);
    try {
      await this.wire(stream);
      this.words = null; this.lastFinal = null; this.on = true; this.sid = (this.sid || 0) + 1;
      /* lock: المقطع اختارته من نموذج التسميع (وردها مثلاً)، فإذا أتمّته بقيت النتيجة له. ومن صفحة المصحف تتابعها المتابعة أينما قرأت */
      /* من صفحة المصحف (free): لا مقطع مختار، فالنتيجة لما قُرئ فعلاً فقط، لا لآيات الصفحة كلها */
      this.w.postMessage({ type: 'start', sid: this.sid, s: rc.s, lock: !rc.fromMushaf, free: !!rc.fromMushaf, tokens: ws.map((x) => x.w), ayahOf: ws.map((x) => x.a), raws: ws.map((x) => x.i), sampleRate: this.ctx.sampleRate });
      this.guard();
      return true;
    } catch { this.halt(); this.unwire(); return false; }
  },
  hint(n) { if (this.on) this.w.postMessage(n ? { type: 'hint', st: 'man', n } : { type: 'hint' }); },
  /* أثناء التسجيل: القارئة تقرأ من موضع آخر في المصحف، فالمقطع صار ذلك الموضع. نكمل بالميكروفون نفسه */
  retarget(ws, off) {
    if (!this.on) return;
    this.off = off; this.words = null; this.lastFinal = null; this.sid++; ws = ws.slice(off);
    this.w.postMessage({ type: 'start', sid: this.sid, s: rc.s, tokens: ws.map((x) => x.w), ayahOf: ws.map((x) => x.a), raws: ws.map((x) => x.i), sampleRate: this.ctx.sampleRate, resume: true, free: true });
  },
  /* أكملت القراءة بعد نهاية المقطع: نُلحق الآيات التالية بالجلسة نفسها */
  extend(more) { if (!this.on) return; this.lastFinal = null; this.w.postMessage({ type: 'extend', sid: this.sid, tokens: more.map((x) => x.w), ayahOf: more.map((x) => x.a), raws: more.map((x) => x.i) }); },
  /* الصفحة التي قلّبت إليها بيدها (ترجّح موضعها إذا تكررت العبارة في المصحف) */
  view(p) { if (this.on) this.w.postMessage({ type: 'view', p: p || 0 }); },
  halt() { this.on = false; clearTimeout(this.gT); if (!micLive()) this.unwire(); },
  /* تنهي الجلسة وتعيد التقرير النهائي. المحرك يبقى يسمع بعد إتمام المقطع، فنطلب التقرير منه دائماً عند الإنهاء؛
     وإن لم يُجب خلال ١٥ ثانية نكتفي بآخر تقرير وصل */
  stop() {
    if (!this.on) return Promise.resolve(null);
    const lf = this.lastFinal, sid = this.sid; this.halt();
    return new Promise((res) => {
      const t = setTimeout(() => { this.waiters = []; res(lf); }, 15000);
      this.waiters.push((m) => { clearTimeout(t); res(m || lf); });
      this.w.postMessage({ type: 'stop', sid });
    });
  },
  /* رقم كلمة المحرك ← رقم الكلمة في المقطع */
  tok(i, n) { const w = this.words?.[i]; return w ? this.off + (w.srcs?.[0] ?? i) : n; },
  ui() {
    const el = $('#follow'); if (!el) return;
    el.innerHTML = followText();
  }
};
function followText() {
  if (rc.type === 0) return '';
  if (Follow.err) return '<span class="muted">المتابعة التلقائية غير متاحة على هذا الجهاز، فاستعيني بزرّي «الآية» و«التالية».</span>';
  if (Follow.ready) return '<b style="color:var(--ok)">✓ المتابعة التلقائية جاهزة</b><br><span class="muted">ستظهر الكلمات أمامكِ وحدها كلما قرأتِها.</span>';
  return `<b>جاري تجهيز المتابعة التلقائية… ${AR(Math.round(Follow.p * 100))}٪</b><br><span class="muted">في المرة الأولى فقط: انتظري حتى يكتمل العدّ إلى ١٠٠٪ ثم ابدئي (نحو ٣٥ ميجا، ويُفضَّل الواي فاي). بعدها يعمل فوراً في كل مرة.</span>`;
}
const MARK_CLS = { sub: 'err', omit: 'err', fixed: 'fx', skip: 'skip' };
/* تحديث حي من المستمع أثناء التسجيل */
const Fx = {
  ctx: null, sw: null,
  /* يُستدعى عند ضغط زر التسجيل (لمسة المستخدمة) حتى يُسمح بالصوت في الآيفون */
  unlock() { try { if (!this.ctx) { const AC = window.AudioContext || window.webkitAudioContext; this.ctx = new AC(); } this.ctx.resume(); } catch { /* لا صوت */ } },
  haptic() {
    const v = S.settings.vib ?? 1; if (!v) return;
    if (navigator.vibrate) { navigator.vibrate(v === 2 ? [80, 60, 80] : 40); return; }
    /* آيفون (iOS 18+): مفتاح التبديل الأصلي يعطي اهتزازاً خفيفاً */
    try {
      if (!this.sw) { const l = document.createElement('label'); l.setAttribute('aria-hidden', 'true'); l.style.cssText = 'position:fixed;left:-50px;top:0;width:1px;height:1px;overflow:hidden;opacity:0'; const i = document.createElement('input'); i.type = 'checkbox'; i.setAttribute('switch', ''); i.tabIndex = -1; l.appendChild(i); document.body.appendChild(l); this.sw = l; }
      this.sw.click(); if (v === 2) setTimeout(() => this.sw.click(), 130);
    } catch { /* غير متاح */ }
  },
  beep() {
    if (S.settings.errSnd === false || !this.ctx) return;
    try {
      const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(392, t); o.frequency.exponentialRampToValueAtTime(247, t + 0.16);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + 0.22);
    } catch { /* لا صوت */ }
  },
  /* نقرة قصيرة: عالية عند البدء، منخفضة عند الإنهاء */
  click(start) {
    if (S.settings.errSnd === false || !this.ctx) return;
    try {
      const c = this.ctx, t = c.currentTime + 0.01, o = c.createOscillator(), g = c.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(start ? 1320 : 660, t); if (!start) o.frequency.exponentialRampToValueAtTime(440, t + 0.06);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
      o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + 0.08);
    } catch { /* لا صوت */ }
  },
  err() {
    this.haptic(); this.beep();
    const f = $('.recfs'); if (f) { f.classList.remove('errflash'); void f.offsetWidth; f.classList.add('errflash'); }
    const p = $('.pill.er'); if (p) { p.classList.remove('bump'); void p.offsetWidth; p.classList.add('bump'); }
  }
};
function onFollow(m) {
  if (rc.state !== 'rec' || !Follow.on) return;
  const ws = rangeWords(rc.s, rc.from, rc.to), pos = Follow.tok(m.ptr, ws.length);
  rc.marks = rc.marks || [];
  const errs0 = rc.marks.filter((c) => c === 'err').length;
  m.marks.forEach((x, i) => { const c = MARK_CLS[x[0]], j = Follow.tok(i, ws.length); if (c) rc.marks[j] = c; else if (x[0] && rc.marks[j] === 'skip') rc.marks[j] = undefined; /* قُرئت الآن بعد أن كانت متروكة */ });
  if (rc.marks.filter((c) => c === 'err').length > errs0) Fx.err();
  if (m.heard !== rc.lastHeard || m.ptr !== rc.lastPtr) { rc.lastHeard = m.heard; rc.lastPtr = m.ptr; (rc.dbg = rc.dbg || []).push([m.audioSec, m.ptr, m.heard, m.ms]); if (rc.dbg.length > 1500) rc.dbg.splice(0, 300); }
  /* jumps: المحرك انتقل إلى موضع آخر داخل المقطع (للأمام أو للخلف)، فنتبعه ولو رجع */
  const jumped = (m.jumps || 0) !== (rc.jumpSeq || 0); rc.jumpSeq = m.jumps || 0;
  if (pos > rc.pos || (jumped && pos !== rc.pos)) {
    rc.pos = pos;
    /* الصفحة المعروضة تتبع موضع القراءة، إلا إذا قلّبت بيدها قبل لحظات إلى صفحة أخرى */
    if (rc.vp && (jumped || Date.now() - (rc.vpAt || 0) > 8000 || followPage() === rc.vp)) { rc.vp = null; Follow.view(0); }
    refreshPanel();
  }
  const en = $('#errN'); if (en) en.textContent = nb(errCount());
  const cur = m.marks[m.ptr], note = $('#liveNote');
  const wa = cur && cur[1].length ? pos : -1; if (wa !== rc.wrongAt) { if (wa >= 0) Fx.err(); rc.wrongAt = wa; refreshPanel(); }
  Follow.lvl = Math.max(Follow.lvl, m.level || 0);
  if (note) {
    if (!Follow.lvl && !rc.paused && Date.now() - rc.t0 > 4000) { note.textContent = 'لا يصل أي صوت من الميكروفون. تأكدي أن الميكروفون الصحيح مختار في إعدادات جهازكِ، ثم أعيدي المحاولة.'; note.className = 'livenote bad'; }
    else if (cur && cur[1].length) { note.textContent = `سُمعت «${cur[1][cur[1].length - 1]}» مكان الكلمة الحمراء. أكملي، أو صحّحيها إن أردتِ.`; note.className = 'livenote bad'; }
    else if (cur && cur[2]) { note.textContent = 'خذي وقتكِ للتذكّر… وإن نسيتِ فاضغطي «التالية» تظهر الكلمة.'; note.className = 'livenote gold'; }
    else { note.textContent = rc.pos ? 'أسمعكِ… أكملي' : 'أسمعكِ… ابدئي'; note.className = 'livenote'; }
  }
  extendAhead();
  if (m.done && !rc.autoEnd && rc.to >= sura(rc.s).a.length) { rc.autoEnd = true; }
  /* من صفحة المصحف: التسجيل لا يقف عند نهاية السورة. نجهّز السورة التالية لتكمل القارئة بلا انتظار،
     وتبقى خلاصة السورة المتمّة في التقرير. ولا يقف التسجيل إلا بالزر */
  if (m.final && m.done && m.report && rc.fromMushaf && rc.s < 114 && rc.to >= sura(rc.s).a.length) {
    const R = m.report;
    return onLocate({ s: rc.s + 1, a: 1, i: 0, next: true, sum: { words: R.words, reached: R.reached, omit: R.omit, sub: R.sub, skip: R.skip, a0: R.a0, a1: R.a1 } });
  }
  if (rc.autoEnd && note) { note.textContent = `أتممتِ سورة ${sura(rc.s).name} ✓`; note.className = 'livenote ok'; }
}
/* القراءة تمضي حسب القارئة: إذا بلغت آخر آية في المقطع أُلحقت الصفحة التالية من السورة قبل أن تصلها،
   فلا تقف المتابعة عند نهاية الصفحة. ما لم تقرأه من الملحق لا يدخل في النتيجة */
function extendAhead() {
  if (rc.state !== 'rec' || !Follow.on || rc.type === 0) return;
  const P = sura(rc.s).p; if (rc.to >= P.length) return; // آخر السورة
  const ws = rangeWords(rc.s, rc.from, rc.to), lastA = ws.findIndex((x) => x.a === rc.to);
  if (rc.pos < Math.min(lastA, ws.length - 8)) return;
  const pg = P[rc.to]; let to2 = rc.to + 1; while (to2 < P.length && P[to2] === pg) to2++;
  const more = rangeWords(rc.s, rc.to + 1, to2);
  rc.to = to2; rc.autoEnd = false;
  Follow.extend(more); refreshPanel();
}
/* المتابعة سمعت القارئة تقرأ من موضع خارج المقطع الحالي (m: السورة والآية والكلمة) */
function onLocate(m) {
  if (rc.state !== 'rec' || !Follow.on || rc.type === 0) return;
  if (m.s === rc.s && m.a >= rc.from && m.a <= rc.to) return; // صار داخل المقطع بعد الإلحاق: المحرك يتكفل به
  const P = sura(m.s).p, pg = P[m.a - 1];
  if (m.s === rc.s && m.a > rc.to && pg <= ayahPage(rc.s, rc.to) + 1) {
    /* أكملت بعد نهاية المقطع: نُلحق ما بعده حتى آخر صفحة الموضع الجديد، والنتيجة تبقى واحدة متصلة */
    let to2 = m.a; while (to2 < P.length && P[to2] <= pg) to2++;
    const more = rangeWords(rc.s, rc.to + 1, to2);
    rc.to = to2; rc.autoEnd = false;
    Follow.extend(more); refreshPanel();
    return;
  }
  /* موضع آخر من المصحف: المقطع يصير آيات تلك الصفحة من تلك السورة، ونسجّل الانتقال ليظهر في التقرير */
  const ws0 = rangeWords(rc.s, rc.from, rc.to), cur = ws0[Math.min(rc.pos, ws0.length - 1)];
  (rc.moves = rc.moves || []).push({ t: Math.round((Date.now() - rc.t0) / 1000), from: [rc.s, Math.max(1, cur ? cur.a : rc.from)], to: [m.s, m.a], ...(m.sum ? { leg: { s: rc.s, ...m.sum } } : {}) });
  let f = m.a, t = m.a; while (f > 1 && P[f - 2] === pg) f--; while (t < P.length && P[t] === pg) t++;
  rc.s = m.s; rc.from = f; rc.to = t;
  const ws = rangeWords(rc.s, rc.from, rc.to), off = ws.filter((x) => x.a === 0).length;
  rc.pos = off; rc.hints = []; rc.marks = []; rc.wrongAt = -1; rc.auto = null; rc.autoEnd = false; rc.jumpSeq = 0; rc.vp = null; rc.fit = null; rc.flip = 1;
  Follow.retarget(ws, off);
  renderRecite();
  toast(m.next ? `أتممتِ سورة ${sura(rc.s - 1).name} ✓ أكملي سورة ${sura(m.s).name}` : `انتقلنا إلى سورة ${sura(m.s).name}، الآية ${AR(m.a)}`);
}
const moveText = (v) => `من سورة ${sura(v.from[0]).name} (الآية ${AR(v.from[1])}) إلى سورة ${sura(v.to[0]).name} (الآية ${AR(v.to[1])})`;
/* خلاصة ما قُرئ في موضع قبل الانتقال عنه */
const legText = (g) => `سورة ${sura(g.s).name} (${AR(g.a0)}${g.a1 !== g.a0 ? ' – ' + AR(g.a1) : ''}): سُمع ${AR(g.reached)} من ${AR(g.words)} كلمة، ناقصة ${AR(g.omit)}، مُبدلة ${AR(g.sub)}`;
const legsOf = (mv) => (mv || []).filter((v) => v.leg && v.leg.reached >= 3).map((v) => legText(v.leg));
/* التقرير النهائي ← meta.auto بمفاتيح "سورة:آية:كلمة" التي تقرؤها شاشة التقييم */
function autoFromReport(m) {
  const r = m?.report; if (!r || !r.words) return null;
  const ws = rangeWords(rc.s, rc.from, rc.to), at = (i) => ws[Follow.tok(i, ws.length)], K = (x) => `${rc.s}:${x.a}:${x.i}`;
  const au = { omit: [], sub: [], hes: [], score: r.score, reached: r.reached, words: r.words }, cls = new Map();
  r.notes.forEach((n) => {
    const x = at(n.i); if (!x) return; const k = K(x);
    if (n.kind === 'omit') { au.omit.push(k); cls.set(k, 'err'); }
    else if (n.kind === 'sub' || n.kind === 'fixed') { au.sub.push({ k, said: (n.said || []).join(' ') }); cls.set(k, n.kind === 'sub' ? 'err' : 'fx'); }
    else if (n.kind === 'skip') { (au.skip = au.skip || []).push(k); cls.set(k, 'skip'); }
    else if (n.kind === 'hes') au.hes.push(k);
  });
  /* المقطع الذي حُدّد أو أُلحق تلقائياً يُقصر على ما قُرئ فعلاً (r.lo..r.hi)، وما قبله وبعده في آيتيه «لم يُقرأ» بلا حساب */
  if (r.total != null && r.hi > r.lo && (r.lo > 0 || r.hi < r.total)) {
    const jLo = Follow.tok(r.lo, ws.length), jHi = Follow.tok(r.hi - 1, ws.length), x0 = ws[jLo], x1 = ws[jHi];
    if (x0 && x1) {
      const a0 = Math.max(1, x0.a), a1 = x1.a;
      ws.forEach((x, j) => { if (x.a >= a0 && x.a <= a1 && (j < jLo || j > jHi)) cls.set(K(x), 'skip'); });
      rc.from = a0; rc.to = a1;
    }
  }
  if (rc.moves?.length) au.moves = rc.moves.slice();
  rc.marks = [];
  rangeWords(rc.s, rc.from, rc.to).forEach((x, j) => { const c = cls.get(K(x)); if (c) rc.marks[j] = c; });
  return au;
}
/* محاولات التدريب: خاصة بالحافظة، تُحفظ على جهازها فقط ولا تُرسل */
const pracKey = () => `${rc.s}:${rc.from}-${rc.to}`;
const pracCount = () => (S.practice || []).filter((x) => x.k === pracKey() && !x.done).length;
const fmtDur = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function renderRecite() {
  if (rc.s == null) { const w = wird(); rc.s = w.s; rc.from = w.from; rc.to = w.to; }
  /* لا توجد صفحة لتحديد الآيات: التسميع يبدأ من صفحة المصحف، وهي الصفحة الرئيسية */
  if (rc.state === 'idle') { document.body.classList.remove('rfs'); history.replaceState(null, '', '#mushaf'); renderMushaf(); return; }
  const T = TYPES[rc.type], sur = sura(rc.s);
  let recBox = '';
  if (rc.state === 'idle') {
    recBox = `<button class="mic" data-act="rec" aria-label="ابدئي التسجيل"><svg viewBox="0 0 24 24"><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Zm-7 9a7 7 0 0 0 14 0M12 19v3"/></svg></button>
      <p style="text-align:center;font-weight:700">اضغطي وابدئي التسميع</p>
      ${rc.type === 0 ? '' : `<p class="small" style="text-align:center" id="follow">${followText()}</p>`}
      ${pracCount() ? `<p class="small muted" style="text-align:center">تدرّبتِ على هذا المقطع ${AR(pracCount())} ${pracCount() === 1 ? 'مرة' : 'مرات'}.</p>` : '<p class="small muted" style="text-align:center">بعد التسجيل تختارين: حفظه تدريباً خاصاً بكِ، أو اعتماده وإرساله للمعلمة.</p>'}
      ${rc.err ? `<div class="card" style="border-color:var(--warn)"><b>${esc(rc.err)}</b>
        <p class="small muted" style="margin-top:6px">حلول بديلة:</p>
        <ol class="small" style="margin:0;padding-inline-start:20px"><li>تأكدي من السماح للموقع باستخدام الميكروفون (في الآيفون: الإعدادات ← Safari ← الميكروفون ← سماح)، ثم حاولي مرة أخرى.</li><li>أو أرسلي تسميعك كرسالة صوتية لبوت الحلقة في تيليجرام${CONFIG.telegramBot ? '' : ' (يتفعّل قريباً)'}.</li></ol></div>` : ''}`;
  } else if (rc.state === 'rec' || rc.state === 'ready') {
    const RDY = rc.state === 'ready';
    /* شاشة التسجيل بكامل الصفحة: الآيات كصفحة مصحف، والأدوات في شريط سفلي، وزر الإنهاء يمين الأسفل */
    const ic = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
    const EYE = rc.peek ? '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>' : '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.8 9.8 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>';
    const pg0 = ayahPage(rc.s, Math.max(1, rc.from)), jz = sura(rc.s).j[Math.max(1, rc.from) - 1];
    const PAUSE = `<div class="rt"><button class="rbtn${rc.paused ? ' on' : ''}" data-act="pause" aria-label="${rc.paused ? 'متابعة التسجيل' : 'إيقاف مؤقت'}">${ic(rc.paused ? '<path d="M8 5.5v13l10.5-6.5Z" fill="currentColor"/>' : '<path d="M9 5v14M15 5v14" stroke-width="3"/>')}</button><span>${rc.paused ? 'متابعة' : 'إيقاف مؤقت'}</span></div>`;
    const MOON = '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/>';
    recBox = `<div class="recfs" role="dialog" aria-modal="true" aria-label="التسميع">
      <div class="rf-top">
        <b class="rf-sura" id="rfSura">${esc(sur.name)}</b>
        ${RDY ? '<span class="pill"><span id="timer">0:00</span></span>' : `<span class="pill rec${rc.paused ? ' paused' : ''}"><i></i><span id="timer">${fmtDur(((rc.paused ? rc.pauseAt : Date.now()) - rc.t0) / 1000)}</span></span>`}
        ${rc.type === 0 ? '' : `<span class="pill er" title="ملاحظات المتابعة">⚠ <b id="errN">${nb(errCount())}</b></span>`}
        <span class="rf-meta" id="rfMeta">ص ${AR(pg0)} · ج ${AR(jz)}</span>
        <button class="rbtn sm" data-act="dark" aria-label="الوضع الليلي" aria-pressed="${!!S.settings.dark}">${ic(MOON)}</button>
        ${RDY ? `<button class="rbtn sm" data-act="readyBack" aria-label="رجوع">${ic('<path d="M6 6l12 12M18 6 6 18"/>')}</button>` : ''}
      </div>
      <div class="rf-page">${recitePanel(false)}</div>
      ${rc.paused ? `<button class="livenote done-chip" data-act="finishRec"><b>انتهى التسميع</b><span>${rc.type === 0 ? '' : nb(errCount()) + ' ملاحظة · '}راجعي وأرسلي ›</span></button>` : RDY ? '<p class="livenote" id="liveNote">اضغطي الزر الأخضر وابدئي التسميع<br><small style="font-weight:500;opacity:.75">اسحبي الصفحة يميناً أو يساراً لتقليبها</small></p>' : rc.type === 0 ? '' : Follow.on ? '<p class="livenote" id="liveNote">أسمعكِ… ابدئي</p>' : `<p class="livenote" id="follow">${followText()}</p>`}
      <div class="rf-bar">
        ${RDY ? `<div class="rf-mic idle"><button class="rf-stop" data-act="rec" aria-label="ابدئي التسجيل"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z"/><path d="M5 12a7 7 0 0 0 14 0M12 19v3"/></svg></button><span>ابدئي</span></div>` : `<div class="rf-mic${rc.paused ? ' paused' : ''}"><button class="rf-stop" data-act="recStop" aria-label="${rc.paused ? 'أكملي التسجيل' : 'أوقفي التسجيل'}">${rc.paused ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z"/><path d="M5 12a7 7 0 0 0 14 0M12 19v3"/></svg>' : '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2.5"/></svg><em class="live" aria-hidden="true"></em>'}</button><span>${rc.paused ? 'أكملي' : 'إيقاف'}</span></div>`}
        ${rc.type === 0 ? '<div class="rf-tools"></div>' : `<div class="rf-tools">
          <div class="rt"><button class="rbtn ${rc.peek ? 'on' : ''}" data-act="peek" aria-pressed="${!!rc.peek}" aria-label="${rc.peek ? 'إخفاء الآيات' : 'إظهار الآيات'}">${ic(EYE)}</button><span>${rc.peek ? (rc.state === 'rec' || rc.paused ? 'من جديد' : 'إخفاء') : 'إظهار'}</span></div>
          <div class="rt"><button class="rbtn forget" data-act="hint" aria-label="نسيتُ: أظهري الكلمة التالية"${RDY ? ' disabled' : ''}>${ic('<path d="M15 6l-6 6 6 6"/>')}<em id="hintN">${nb(rc.hints.length)}</em></button><span>التالية</span></div>
          <div class="rt"><button class="rbtn" data-act="ayahDone" aria-label="كشف بقية الآية"${RDY ? ' disabled' : ''}>${ic('<path d="M18 6l-6 6 6 6M11 6l-6 6 6 6"/>')}</button><span>الآية</span></div>
        </div>`}
      </div>
    </div>`;
  } else if (rc.state === 'review') {
    recBox = `<h3>اسمعي تسميعك قبل الإرسال</h3><audio controls src="${rc.url}"></audio>
      ${rc.type === 0 ? '' : `${recitePanel(true)}${autoSummary()}<p class="small muted">${rc.hints.length ? `نسيتِ ${AR(rc.hints.length)} كلمة فأظهرتِها (الملوّنة بالبني)، وتُحسب من الدرجة وستطّلع عليها المعلمة.` : 'لم تنسَي أي كلمة، أحسنتِ 👏'}</p>`}
      <h3 style="margin-top:14px">ماذا تريدين أن تفعلي بهذا التسميع؟</h3>
      <div class="stack">
        <button class="btn block" data-act="confirmSend">اعتماده تسميعاً نهائياً وإرساله للمعلمة</button>
        <button class="btn ghost block" data-act="practice">حفظه تدريباً (خاص بكِ ولا يُرسل)</button>
        <button class="btn ghost block sm" data-act="recAgain">حذفه والتسجيل من جديد</button>
      </div>`;
  } else if (rc.state === 'practiced') {
    recBox = `<div style="text-align:center;padding:10px 0"><div style="font-size:2.4rem" aria-hidden="true">✓</div><h2>حُفظت محاولة التدريب</h2>
      <p class="muted">هذه محاولتكِ رقم ${AR(pracCount())} على هذا المقطع. التدريب خاص بكِ ولا يصل إلى المعلمة.</p>
      <div class="stack"><button class="btn block" data-act="recAgain">ابدئي التسميع النهائي</button><button class="btn ghost block" data-act="recAgain">تدرّبي مرة أخرى</button></div></div>`;
  } else {
    recBox = `<div style="text-align:center;padding:10px 0"><div style="font-size:3rem" aria-hidden="true">✓</div><h2>اعتُمد تسميعكِ وأُرسل تقريره للمعلمة</h2>
      </div>
      <div class="card" style="margin:6px 0 0">
        <b>كيف تطّلعين على تقييمكِ في التطبيق؟</b>
        <ol class="small" style="margin:8px 0;padding-inline-start:22px;line-height:1.9;list-style:arabic-indic">
          <li>افتحي القائمة ☰ ثم «حلقتي».</li>
          <li>في «تسميعاتي» تجدين هذا التسميع مكتوباً عليه «بانتظار التقييم»، وتظهر الدرجة مكانها حين تقيّمه المعلمة.</li>
          <li>اضغطي عليه لتري التقييم كاملاً: الكلمات التي عليها ملاحظة، وملاحظة المعلمة، وتسجيلكِ.</li>
        </ol>
        <a class="btn block" href="#halaqa">افتحي «حلقتي»</a>
      </div>
      ${CONFIG.telegramBot ? `<div class="card" style="margin:10px 0 0">
        <b>ويمكنكِ المتابعة عبر تيليجرام أيضاً</b>
        <p class="small" style="margin:6px 0">يصلكِ فيه إشعار فور صدور التقييم بالدرجة، ونسخة دائمة من تسجيلكِ.</p>
        <p class="small muted" style="margin:0"><b>الفرق:</b> في التطبيق التقييم كاملاً بالتفصيل كلمةً كلمة مع ملاحظة المعلمة. وفي تيليجرام تنبيه سريع بالدرجة دون أن تفتحي التطبيق.</p>
        ${tgState.linked === false ? '<button class="btn ghost block sm" style="margin-top:10px" data-act="tgLink">اربطي تيليجرام</button>' : ''}
      </div>` : ''}
      <div style="text-align:center;margin-top:12px"><button class="btn ghost" data-act="recAgain">تسميع جديد</button></div>`;
  }
  /* بعد الإنهاء: نعرض النتيجة وحدها (الاستماع والإرسال)، بلا نموذج اختيار المقطع */
  if (rc.state === 'review' || rc.state === 'sent') {
    view(`<div class="row between" style="align-items:center"><h1>نتيجة التسميع</h1><a class="btn ghost sm" href="#mushaf">المصحف ‹</a></div>
    <p class="small" style="margin:-4px 0 8px">✓ حُفظ هذا التسجيل في <a href="#recs">تسجيلاتي</a>.</p>
    <p class="muted" style="margin-top:-6px">${esc(rangeLabel(rc.s, Math.max(1, rc.from), rc.to))}</p>
    <section class="card">${recBox}</section>`);
    if (rc.state === 'review') { if (!LINES) loadLines(); else { fitPanel(); document.fonts?.ready.then(() => fitPanel()); } }
    document.body.classList.remove('rfs');
    return;
  }
  view(`
  <h1>التسميع</h1>
  <section class="card">
    <h3>ماذا ستسمّعين؟</h3>
    <label class="lbl" for="rs">السورة</label>
    <select id="rs" class="inp">${Q.surahs.map((s) => `<option value="${s.n}" ${s.n === rc.s ? 'selected' : ''}>${AR(s.n)}. ${esc(s.name)}</option>`).join('')}</select>
    <div class="grid2"><div><label class="lbl" for="rf">من آية</label><input id="rf" class="inp" type="number" inputmode="numeric" min="1" max="${sur.a.length}" value="${rc.from}"></div>
    <div><label class="lbl" for="rt">إلى آية</label><input id="rt" class="inp" type="number" inputmode="numeric" min="1" max="${sur.a.length}" value="${rc.to}"></div></div>
    <button class="btn ghost sm" style="margin-top:10px" data-act="useWird">ورد اليوم</button>
  </section>
  <h3>اختاري نوع التقييم</h3>
  <div class="types">${TYPES.map((t, i) => `<button class="type ${rc.type === i ? 'on' : ''}" data-act="rtype" data-v="${i}" aria-pressed="${rc.type === i}"><b>${t.l}</b><span>${t.sub}</span></button>`).join('')}</div>
  <section class="card" style="margin-top:12px">
    <div class="row between"><b>معايير التقييم</b><span class="small muted">يقيّمك: ${T.who}</span></div>
    <ul class="crit">${T.cats.map((c) => `<li>${CATS[c][0]}</li>`).join('')}${T.rules ? '<li>قائمة أحكام كل آية حكماً حكماً</li>' : ''}</ul>
    ${rc.type >= 2 ? '<button class="btn ghost sm" style="margin-top:10px" data-act="reviewTaj">راجعي أحكام التجويد للآيات قبل أن تبدئي</button>' : ''}
  </section>
  <section class="card">${recBox}</section>`);
  const fix = () => {
    const s = +$('#rs').value, max = sura(s).a.length;
    if (s !== rc.s) { rc.s = s; rc.from = 1; rc.to = Math.min(max, 5); renderRecite(); return; }
    rc.from = Math.min(max, Math.max(1, +$('#rf').value || 1));
    rc.to = Math.min(max, Math.max(rc.from, +$('#rt').value || rc.from));
  };
  $('#rs').addEventListener('change', fix); $('#rf').addEventListener('change', fix); $('#rt').addEventListener('change', fix);
  if (rc.state === 'rec' && !rc.paused) tick();
  if (rc.type !== 0) Follow.load();
  if (rc.state === 'rec' || rc.state === 'ready' || rc.state === 'review') { if (!LINES) loadLines(); else { fitPanel(); document.fonts?.ready.then(() => fitPanel()); } }
  document.body.classList.toggle('rfs', rc.state === 'rec' || rc.state === 'ready');
  if (rc.state === 'rec' || rc.state === 'ready') {
    bindRecSwipe($('.rf-page'));
    if (LINES) { rc.shown = viewPage(); pageMeta(rc.shown); if (rc.flip) turnFx(rc.flip); }
    rc.flip = 0;
  }
}
const nb = (n) => (n ? AR(n) : '');
const errCount = () => (rc.marks || []).filter((c) => c && c !== 'skip').length;
function autoSummary() {
  const au = rc.auto; if (!au) return '';
  const n = au.omit.length + au.sub.length, sk = (au.skip || []).length, mv = au.moves || [];
  return `<div class="card" style="padding:10px;border-color:var(--blue)"><b>ملاحظات المتابعة التلقائية</b>
    <p class="small" style="margin:4px 0">${n || au.hes.length || sk ? `كلمات ناقصة: ${AR(au.omit.length)} · كلمات مُبدلة: ${AR(au.sub.length)} · تردد: ${AR(au.hes.length)}${sk ? ` · لم تُسمع: ${AR(sk)}` : ''}` : 'لم تُلحَظ كلمات ناقصة ولا مُبدلة، ما شاء الله.'}</p>
    ${sk ? '<p class="small muted" style="margin:4px 0">«لم تُسمع»: كلمات انتقلتِ عنها إلى موضع آخر فلم تُسمع منكِ. لا تُعدّ أخطاء، وتظهر باهتة في الآيات.</p>' : ''}
    ${mv.length ? `<p class="small" style="margin:4px 0">تنقّلتِ أثناء التسميع ${mv.map(moveText).join('، ثم ')}. هذه النتيجة لآخر موضع، والتسجيل الصوتي فيه كل ما قرأتِ.</p>${legsOf(mv).length ? `<p class="small muted" style="margin:4px 0">قبل الانتقال: ${legsOf(mv).join('؛ ')}.</p>` : ''}` : ''}
    <p class="small muted" style="margin:0">تسمع الحروف فقط، لا الحركات ولا أحكام التجويد، والمعلمة تراجعها بالاستماع.</p></div>`;
}
const RECS_MAX = 30;
async function keepRec(b) {
  const id = 'r_' + newId();
  const item = { id, s: rc.s, from: rc.from, to: rc.to, type: rc.type, at: Date.now(), dur: rc.dur || 0, marks: (rc.marks || []).slice(), hints: (rc.hints || []).map((h) => h.k), errs: errCount(), ...(rc.moves?.length ? { moves: rc.moves.slice() } : {}), mime: b.type || 'audio/webm', size: b.size, dbg: (rc.dbg || []).slice(-1500) };
  rc.dbg = []; rc.lastHeard = null; rc.lastPtr = null;
  S.recs = (S.recs || []).concat([{ ...item, dbg: undefined }]);
  try { await AudioStore.put(id, b); await AudioStore.put(id + ':log', new Blob([JSON.stringify(item)], { type: 'application/json' })); } catch { /* مساحة الجهاز */ }
  while (S.recs.length > RECS_MAX) { const old = S.recs.shift(); AudioStore.del(old.id); AudioStore.del(old.id + ':log'); }
  save();
  recToTg(item, b);
}
/* نسخة دائمة من التسجيل في تيليجرام الحافظة (إن كانت رابطة تيليجرام ولم تُطفئ الخيار) */
async function recToTg(item, b) {
  if (!Remote.on || !CONFIG.telegramBot || S.settings.tgRecs === false || tgState.linked === false) return;
  try {
    await Remote.session();
    const fd = new FormData();
    const ext = /mp4|m4a|aac/.test(b.type) ? 'm4a' : /ogg/.test(b.type) ? 'ogg' : 'webm';
    fd.append('audio', b, `rec.${ext}`);
    ['s', 'from', 'to', 'type', 'dur', 'errs', 'at'].forEach((k) => fd.append(k, String(item[k] ?? 0)));
    if (rc.auto && item.type !== 0) {
      const a = rc.auto, parts = [];
      if (a.omit?.length) parts.push(`كلمات ناقصة: ${AR(a.omit.length)}`);
      if (a.sub?.length) parts.push(`كلمات مُبدلة: ${AR(a.sub.length)}`);
      if (a.hes?.length) parts.push(`تردد: ${AR(a.hes.length)}`);
      if (parts.length) fd.append('notes', parts.join(' · '));
    }
    const r = await fetch(CONFIG.supabaseUrl + '/functions/v1/tg-bot', { method: 'POST', headers: { apikey: CONFIG.supabaseAnonKey, Authorization: 'Bearer ' + Remote.auth.access_token, 'x-dn-job': 'rec' }, body: fd });
    const j = await r.json().catch(() => ({}));
    if (j.ok) { const x = (S.recs || []).find((y) => y.id === item.id); if (x) { x.tg = true; save(); } }
    else if (j.why === 'unlinked') tgState.linked = false;
  } catch { /* يبقى على الجهاز */ }
}
function setBlob(b) { keepRec(b); if (rc.cut) { rc.cut = false; toast('أوقف الجهاز الميكروفون (مكالمة أو قفل الشاشة). حُفظ ما سجّلتِه.'); } if (rc.url) URL.revokeObjectURL(rc.url); rc.blob = b; rc.url = URL.createObjectURL(b); rc.state = 'review'; rc.err = '';
  if (rc.reviewNow) { rc.reviewNow = false; rc.fromMushaf = false; history.replaceState(null, '', '#recite'); renderRecite(); return; }
  if (rc.fromMushaf) { rc.fromMushaf = false; S.page = rc.shown || ayahPage(rc.s, Math.max(1, rc.from)); /* تبقى على آخر صفحة وصلت لها */ history.replaceState(null, '', '#mushaf'); renderMushaf(); } else renderRecite(); }
/* الميكروفون: يُفتح مرة ويُعاد استخدامه، ويُغلق إذا خرجت من التطبيق أو مرت ٤ دقائق بلا تسجيل */
let micKeep = null, micIdle = 0;
const micLive = () => !!micKeep && micKeep.getAudioTracks().some((t) => t.readyState === 'live');
function micRelease() { if (recorder) return; Follow.unwire(); micKeep?.getTracks().forEach((t) => t.stop()); micKeep = null; }
document.addEventListener('visibilitychange', () => { if (document.hidden && !recorder) micRelease(); });
async function startRec() {
  rc.err = ''; Fx.unlock(); Fx.click(true); rc.starting = true;
  const note0 = $('#liveNote'); if (note0) { note0.textContent = 'لحظة… يجهَّز الميكروفون'; note0.className = 'livenote gold'; }
  const fail = (msg) => {
    rc.starting = false; rc.err = ''; rc.state = 'idle'; history.replaceState(null, '', '#mushaf'); renderMushaf();
    openSheet(`<h3>${esc(msg)}</h3><p class="small muted" style="margin-top:6px">حلول بديلة:</p>
      <ol class="small" style="margin:0;padding-inline-start:20px"><li>تأكدي من السماح للموقع باستخدام الميكروفون (في الآيفون: الإعدادات ← Safari ← الميكروفون ← سماح)، ثم حاولي مرة أخرى.</li><li>أو أرسلي تسميعك كرسالة صوتية لبوت الحلقة في تيليجرام${CONFIG.telegramBot ? '' : ' (يتفعّل قريباً)'}.</li></ol>
      <button class="btn block" style="margin-top:12px" data-act="close">حسناً</button>`);
  };
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { fail('هذا المتصفح لا يدعم التسجيل.'); return; }
  clearTimeout(micIdle);
  try { recStream = micLive() ? micKeep : await navigator.mediaDevices.getUserMedia({ audio: true }); micKeep = recStream; } catch { fail('تعذّر تشغيل الميكروفون. تأكدي من السماح للموقع باستخدامه.'); return; }
  /* بعض الأجهزة يكون ميكروفونها الافتراضي جهازاً وهمياً (مغيّر صوت ونحوه) لا يلتقط شيئاً: نختار الميكروفون الحقيقي */
  try {
    const fake = (l) => /virtual|voice ?changer|vb-audio|cable|voicemeeter|stereo mix|soundflower|blackhole/i.test(l || '');
    if (fake(recStream.getAudioTracks()[0]?.label)) {
      const real = (await navigator.mediaDevices.enumerateDevices()).find((d) => d.kind === 'audioinput' && d.label && !fake(d.label) && !['default', 'communications'].includes(d.deviceId));
      if (real) { const s2 = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: real.deviceId } } }); recStream.getTracks().forEach((t) => t.stop()); recStream = s2; }
    }
  } catch { /* نكمل بالميكروفون الافتراضي */ }
  const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
  const chunks = [];
  try { recorder = new MediaRecorder(recStream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 48000 }); } catch { try { recorder = new MediaRecorder(recStream, mime ? { mimeType: mime } : undefined); } catch { recorder = new MediaRecorder(recStream); } }
  /* الجهاز نفسه قطع الميكروفون (مكالمة، قفل الشاشة، تطبيق آخر): نحفظ ما سُجّل ونخبرها بالسبب */
  recStream.getAudioTracks().forEach((t) => { t.onended = () => { if (rc.state === 'rec' && recorder && !recorder._cancel) { rc.cut = true; stopRec(false); } }; });
  recorder.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
  recorder.onstop = () => {
    recStream = null; clearInterval(recTimer); micIdle = setTimeout(micRelease, 4 * 60 * 1000); /* يبقى مفتوحاً قليلاً لتسميع آخر بلا سؤال جديد عن الإذن */
    if (recorder._cancel) { recorder = null; Follow.stop(); return; }
    recorder = null;
    if (!chunks.length) { rc.state = 'idle'; history.replaceState(null, '', '#mushaf'); renderMushaf(); toast('التسجيل فارغ، حاولي مرة أخرى.'); return; }
    rc.dur = Math.round((Date.now() - rc.t0) / 1000);
    const blob = new Blob(chunks, { type: chunks[0].type || mime || 'audio/webm' });
    Follow.stop().then((m) => { rc.auto = autoFromReport(m); setBlob(blob); });
  };
  /* البسملة مكتوبة ظاهرة في أول السورة ولا يُشترط قولها (قرار ليلى ١٠ ديسمبر) */
  const ws0 = rangeWords(rc.s, rc.from, rc.to), off = ws0.filter((x) => x.a === 0).length;
  try { rc.wake = await navigator.wakeLock?.request('screen'); } catch { rc.wake = null; }
  recorder.start(1000); rc.peek = false; rc.peeks = 0; rc.t0 = Date.now(); rc.pos = off; rc.hints = []; rc.marks = []; rc.wrongAt = -1; rc.auto = null; rc.autoEnd = false; rc.paused = false; rc.cut = false; rc.moves = []; rc.jumpSeq = 0; rc.vp = null;
  if (rc.type !== 0) await Follow.start(recStream, ws0, off);
  rc.starting = false; rc.state = 'rec'; renderRecite();
}
function refreshPanel() {
  const old = $('#rv'); if (!old) return;
  const vp = LINES && (rc.state === 'rec' || rc.state === 'ready') ? viewPage() : null, turned = vp != null && rc.shown != null && vp !== rc.shown;
  if (turned) rc.fit = null;
  const oldH = turned ? old.outerHTML : null;
  const t = document.createElement('div'); t.innerHTML = recitePanel(false); old.replaceWith(t.firstElementChild);
  if (turned) turnFx(vp > rc.shown ? 1 : -1, oldH);
  if (vp != null) { rc.shown = vp; pageMeta(vp); }
  if (!rc.fit) fitPanel();
  const n = $('#hintN'); if (n) n.textContent = nb(rc.hints.length);
  const e = $('#errN'); if (e) e.textContent = nb(errCount());
  const last = [...document.querySelectorAll('#rv .w')].pop(); if (last && !turned) last.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function tick() {
  clearInterval(recTimer);
  recTimer = setInterval(() => {
    const s = Math.floor((Date.now() - rc.t0) / 1000), el = $('#timer');
    if (el) el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (s >= 7200) recorder?.stop(); // حد ساعتين (حماية لذاكرة الجهاز فقط)
  }, 500);
}
function stopRec(cancel) {
  try { rc.wake?.release(); } catch { /* */ } rc.wake = null;
  if (rc.paused) { rc.t0 += Date.now() - rc.pauseAt; rc.paused = false; }
  if (recorder && recorder.state !== 'inactive') { if (cancel) { recorder._cancel = true; rc.state = 'idle'; } recorder.stop(); }
}
async function sendRec() {
  const p = me(), id = newId();
  const sub = { id, uid: p.id, name: p.name, gid: p.gid, type: rc.type, s: rc.s, from: rc.from, to: rc.to, at: Date.now(), status: 'pending', hints: rc.type === 0 ? [] : rc.hints.slice(), meta: { practice: pracCount(), dur: rc.dur || 0, ...(rc.peeks ? { peeks: rc.peeks } : {}), ...(rc.auto && rc.type !== 0 ? { auto: rc.auto } : {}) } };
  if (Remote.on) {
    const b = $('[data-act="send"]'); if (b) { b.disabled = true; b.textContent = 'جاري الإرسال…'; }
    try { await Remote.sendSub(sub, rc.blob); } catch { netErr(); if (b) { b.disabled = false; b.textContent = 'نعم، اعتمدي وأرسلي'; } return; }
  }
  await AudioStore.put(id, rc.blob);
  S.subs.push(sub);
  (S.practice || []).forEach((x) => { if (x.k === pracKey()) x.done = true; });
  closeSheet();
  touchDay(); save();
  rc.state = 'sent'; if (rc.url) URL.revokeObjectURL(rc.url); rc.url = null; rc.blob = null;
  renderRecite();
}
async function reviewTaj() {
  await loadTajweed();
  const rows = [];
  for (let a = rc.from; a <= rc.to; a++) {
    const t = ayahText(rc.s, a), seen = new Set();
    const items = anns(rc.s, a).filter((x) => RULE_INFO[x.rule]).map((x) => { const w = wordsAround(t, x.st, x.en), k = x.rule + w; if (seen.has(k)) return ''; seen.add(k); const [n, c] = RULE_INFO[x.rule]; return `<span class="badge tj-${c}" style="background:var(--soft);margin:2px">${n}: <span style="font-family:'Amiri Quran',serif;color:var(--ink)">${esc(w)}</span></span>`; }).join('');
    rows.push(`<div class="card"><div class="ayahbig" style="font-size:calc(var(--q) * .9)">${colorize(t, anns(rc.s, a))} <span class="anum">${AR(a)}</span></div><div style="margin-top:8px">${items || '<span class="muted small">لا توجد أحكام ملوّنة.</span>'}</div></div>`);
  }
  openSheet(`<div class="row between"><b>أحكام التجويد · ${esc(sura(rc.s).name)}</b><button class="icon-btn" data-act="close" aria-label="إغلاق">✕</button></div>
    <div class="legend" style="margin-bottom:10px">${LEGEND.map(([c, l]) => `<span class="tj-${c}">${l}</span>`).join('')}</div>${rows.join('')}`);
}

/* ---------- الحلقة ---------- */
let hTab = 'subs';
function subCard(x, teacher) {
  const g = x.grade;
  return `<button class="item" data-act="${teacher ? 'grade' : 'mySub'}" data-v="${x.id}">
    <span class="num">${g ? AR(g.score) : '…'}</span>
    <span class="grow"><b>${teacher ? esc(x.name) + ' · ' : ''}${TYPES[x.type].l}</b><br><span class="muted small">${rangeLabel(x.s, x.from, x.to)} · ${new Date(x.at).toLocaleDateString('ar-SA', { weekday: 'long', day: 'numeric', month: 'long' })}${x.meta?.practice ? ` · تدرّبت ${AR(x.meta.practice)} ${x.meta.practice === 1 ? 'مرة' : 'مرات'}` : ''}${x.hints?.length ? ` · ${AR(x.hints.length)} تلميح` : ''}${x.meta?.source === 'telegram' ? ' · عبر تيليجرام' : ''}</span></span>
    <span class="badge ${g ? 'ok' : 'wait'}">${g ? gradeWord(g.score) : 'بانتظار التقييم'}</span></button>`;
}
/* ---------- ربط تيليجرام ---------- */
let tgState = { linked: null, at: 0 };
function refreshTg(rerender) {
  if (!Remote.on || !CONFIG.telegramBot || Date.now() - tgState.at < 15000) return;
  tgState.at = Date.now();
  Remote.tgLinked().then((v) => { const ch = v !== tgState.linked; tgState.linked = v; if (ch && rerender) rerender(); }).catch(() => {});
}
function tgCard(compact) {
  if (!Remote.on || !CONFIG.telegramBot) return '';
  if (tgState.linked) return compact ? '' : `<section class="card"><h3>تيليجرام</h3><p style="margin:0"><b>مربوط ✅</b> ستصلكِ التذكيرات والتقارير في تيليجرام بإذن الله.</p></section>`;
  if (tgState.linked == null && compact) return '';
  return `<section class="card tgcard"><h3>استلمي التذكيرات والتقارير في تيليجرام</h3>
    <p class="small muted">ضغطة واحدة: يفتح تيليجرام، ثم اضغطي «ابدأ» (Start) ويُربط حسابكِ.</p>
    <button class="btn block" data-act="tgLink">ربط تيليجرام</button>
    <p class="small muted" style="margin-top:8px">أو افتحي البوت @${CONFIG.telegramBot} وشاركي رقم جوالكِ المسجّل هنا.</p></section>`;
}

/* ---------- المنافسات ---------- */
const PERIODS = { day: ['يومية', 1], week: ['أسبوعية', 7], month: ['شهرية', 30], year: ['سنوية', 365] };
const CRIT = { progress: ['التقدّم في الحفظ', '١٠ نقاط لكل آية متقنة (حسب درجة التقييم)'], sessions: ['مرات التسميع', '٣ نقاط لكل محاولة تدريب أو تسميع نهائي'], duration: ['مدة التسميع', 'نقطة لكل دقيقة تسميع'] };
let compBoards = {}, compDraft = null;
function compEnd(period) {
  const d = new Date();
  if (period === 'day') { d.setHours(23, 59, 59, 0); return d.getTime(); }
  return Date.now() + PERIODS[period][1] * 864e5;
}
const compPts = (r, c) => (c.crit.progress ? Math.round(r.ayat * 10) : 0) + (c.crit.sessions ? (r.sessions + r.practice) * 3 : 0) + (c.crit.duration ? Math.floor(r.dur / 60) : 0);
function compLocalStats(c) {
  const g = S.groups[c.gid]; if (!g) return [];
  return members(g).filter((m) => !c.members.length || c.members.includes(m.id)).map((m) => {
    const ss = S.subs.filter((x) => x.uid === m.id && x.gid === c.gid && x.at >= c.start && x.at < c.end);
    return { user_id: m.id, name: m.name, sessions: ss.length, practice: ss.reduce((t, x) => t + (x.meta?.practice || 0), 0),
      ayat: ss.reduce((t, x) => t + (x.to - x.from + 1) * ((x.grade?.score || 0) / 100), 0), dur: ss.reduce((t, x) => t + (x.meta?.dur || 0), 0) };
  });
}
async function loadBoards(list) {
  const need = list.filter((c) => !compBoards[c.id] || Date.now() - compBoards[c.id].at > 20000);
  if (!need.length) return false;
  for (const c of need) {
    let rows = [];
    if (Remote.on) { try { rows = await Remote.compStats(c.id); } catch { rows = compBoards[c.id]?.rows || []; } } else rows = compLocalStats(c);
    compBoards[c.id] = boardOf(c, rows);
  }
  return true;
}
function timeLeft(c) {
  const ms = c.end - Date.now(); if (ms <= 0) return 'انتهت';
  const d = Math.round(ms / 864e5), h = Math.ceil(ms / 36e5);
  return ms >= 864e5 ? `تنتهي بعد ${AR(d)} ${d === 1 ? 'يوم' : d === 2 ? 'يومين' : d <= 10 ? 'أيام' : 'يوماً'}` : h >= 1 ? `تنتهي بعد ${AR(h)} ساعة` : 'تنتهي خلال أقل من ساعة';
}
function compCard(c, teacher) {
  const b = compBoards[c.id], ended = c.end <= Date.now(), myId = me()?.id;
  const medal = (i) => ['🥇', '🥈', '🥉'][i] || AR(i + 1);
  const rows = b ? b.rows.map((r, i) => `<div class="crow ${r.user_id === myId ? 'me' : ''}"><span class="rank">${medal(i)}</span><span class="grow"><b>${esc(r.name)}</b><br><span class="small muted">${c.crit.progress ? `${AR(Math.round(r.ayat))} آية متقنة · ` : ''}${c.crit.sessions ? `${AR(r.sessions + r.practice)} تسميع · ` : ''}${c.crit.duration ? `${AR(Math.floor(r.dur / 60))} دقيقة` : ''}</span></span><b class="pts">${AR(r.pts)}<small> نقطة</small></b></div>`).join('') || '<p class="muted small">لا توجد مشاركات بعد.</p>' : '<p class="muted small">جاري حساب النقاط…</p>';
  const winner = ended && b?.rows[0]?.pts ? `<p class="winner">🏆 الفائزة: ${esc(b.rows[0].name)}، بارك الله فيها</p>` : '';
  return `<section class="card comp ${ended ? 'ended' : ''}"><div class="row between"><b>${esc(c.title)}</b><span class="badge ${ended ? '' : 'ok'}">${PERIODS[c.period][0]}</span></div>
    <p class="small muted" style="margin:4px 0 8px">${timeLeft(c)} · ${Object.keys(CRIT).filter((k) => c.crit[k]).map((k) => CRIT[k][0]).join('، ')}</p>
    ${winner}<div class="board">${rows}</div>
    ${teacher && !ended ? `<button class="btn ghost sm" style="margin-top:10px" data-act="endComp" data-v="${c.id}">إنهاء المنافسة الآن</button>` : ''}</section>`;
}
function compsFor(g, teacher) {
  const all = (S.comps || []).filter((c) => c.gid === g.id);
  return teacher ? all : all.filter((c) => !c.members.length || c.members.includes(me().id));
}
const boardOf = (c, rows) => ({ at: Date.now(), rows: rows.map((r) => ({ ...r, ayat: +r.ayat || 0, pts: compPts({ ...r, ayat: +r.ayat || 0 }, c) })).sort((a, b) => b.pts - a.pts) });
function renderCompsInto(list, teacher) {
  if (!Remote.on) list.forEach((c) => { compBoards[c.id] = boardOf(c, compLocalStats(c)); });
  else loadBoards(list).then((ch) => { if (ch && (location.hash || '#mushaf').slice(1) === 'halaqa' && $('#sheet').hidden) renderHalaqa(); });
  const act = list.filter((c) => c.end > Date.now()), old = list.filter((c) => c.end <= Date.now()).slice(0, 5);
  return act.map((c) => compCard(c, teacher)).join('') + (old.length ? `<h3 style="margin-top:16px">منافسات منتهية</h3>${old.map((c) => compCard(c, teacher)).join('')}` : '');
}
function openNewComp() {
  const g = myGroup(), ms = members(g);
  compDraft = compDraft || { title: 'منافسة الأسبوع', period: 'week', members: ms.map((m) => m.id), crit: { progress: true, sessions: true, duration: true } };
  const d = compDraft;
  openSheet(`<div class="row between"><b>منافسة جديدة</b><button class="icon-btn" data-act="close" aria-label="إغلاق">✕</button></div>
    <label class="lbl" for="ctitle">اسم المنافسة</label><input id="ctitle" class="inp" value="${esc(d.title)}">
    <label class="lbl">المدة</label><div class="seg">${Object.entries(PERIODS).map(([k, [l]]) => `<button class="${d.period === k ? 'on' : ''}" data-act="compPer" data-v="${k}">${l}</button>`).join('')}</div>
    <label class="lbl" style="margin-top:12px">طريقة احتساب النقاط</label>
    ${Object.entries(CRIT).map(([k, [l, h]]) => `<label class="check"><input type="checkbox" data-crit="${k}" ${d.crit[k] ? 'checked' : ''}><span><b>${l}</b><br><span class="small muted">${h}</span></span></label>`).join('')}
    <label class="lbl" style="margin-top:12px">المشاركات (${AR(ms.length)})</label>
    ${ms.length ? ms.map((m) => `<label class="check"><input type="checkbox" data-mem="${m.id}" ${d.members.includes(m.id) ? 'checked' : ''}><span>${esc(m.name)}</span></label>`).join('') : '<p class="muted small">لم تنضمّ أي حافظة بعد. ستشمل المنافسة كل من تنضم لاحقاً.</p>'}
    <button class="btn block" style="margin-top:14px" data-act="saveComp">ابدئي المنافسة</button>`);
  $('#ctitle').addEventListener('input', (e) => { d.title = e.target.value; });
  $$('#sheet [data-crit]').forEach((x) => x.addEventListener('change', () => { d.crit[x.dataset.crit] = x.checked; }));
  $$('#sheet [data-mem]').forEach((x) => x.addEventListener('change', () => { const id = x.dataset.mem; d.members = x.checked ? [...new Set([...d.members, id])] : d.members.filter((y) => y !== id); }));
}
const hourLabel = (h) => `${AR(h % 12 === 0 ? 12 : h % 12)}:٠٠ ${h < 12 ? (h < 5 ? 'فجراً' : 'صباحاً') : h < 15 ? 'ظهراً' : h < 18 ? 'عصراً' : 'مساءً'}`;
function renderHalaqa() {
  const g = myGroup();
  if (!g) {
    view(`<h1>الحلقة</h1><section class="card"><h3>انضمّي إلى حلقتكِ</h3><p class="muted">اكتبي رمز الحلقة الذي أرسلته لكِ المعلمة.</p>
      <input id="code" class="inp code" inputmode="numeric" maxlength="4" aria-label="رمز الحلقة"><button class="btn block" style="margin-top:10px" data-act="joinLater">انضمي</button></section>
      <section class="card"><h3>أنتِ معلمة؟</h3><p class="muted small">أنشئي حلقة وشاركي رمزها مع الحافظات.</p><button class="btn ghost block" data-act="becomeTeacher">أنشئي حلقة</button></section>`);
    return;
  }
  if (me().subj) { go('lessons'); return; }
  if (!isTeacher()) {
    const subs = mySubs().slice().reverse(), rep = report(me().id);
    view(`<h1>${esc(g.name)}</h1><p class="muted">${g.kind === 'hifz' ? 'مجتمع حفظ' : 'مجتمع حفظ وتجويد'} · المعلمة ${esc(g.teacher)}</p>
      <section class="card pri"><b>الورد الحالي</b><h2 style="margin:6px 0">${rangeLabel(g.wird.s, g.wird.from, g.wird.to)}</h2>
      ${g.question ? `<p class="small" style="margin:0">سؤال التدبر: ${esc(g.question)}</p>` : ''}</section>
      ${(() => { const cs = compsFor(g, false); return cs.length ? `<a class="card item" href="#comps"><span class="num">🏆</span><span class="grow"><b>${cs.length === 1 ? esc(cs[0].title) : 'منافسات جارية: ' + AR(cs.length)}</b><br><span class="muted small">اطّلعي على ترتيبكِ</span></span><span aria-hidden="true">‹</span></a>` : ''; })()}
      ${reportCard(rep, 'تقريرك هذا الأسبوع')}
      <h3>تسميعاتي</h3><div class="list">${subs.map((x) => subCard(x, false)).join('') || '<div class="empty">لم تسمّعي بعد. ابدئي من صفحة التسميع.</div>'}</div>`);
    return;
  }
  const tabs = [['subs', 'التسميعات'], ['members', 'الحافظات'], ['wird', 'الورد']];
  if (!tabs.some(([id]) => id === hTab)) hTab = 'subs';
  const body = halaqaBody(hTab, g);
  view(`<h1>${esc(g.name)}</h1><p class="muted">${g.kind === 'hifz' ? 'مجتمع حفظ' : 'مجتمع حفظ وتجويد'} · الرمز ${AR(g.code)}</p>
    <div class="seg" style="margin-bottom:14px">${tabs.map(([id, l]) => `<button class="${hTab === id ? 'on' : ''}" data-act="hTab" data-v="${id}">${l}</button>`).join('')}</div>${body}`);
}
function halaqaBody(kind, g) {
  const subs = S.subs.filter((x) => x.gid === g.id);
  let body = '';
  if (kind === 'subs') {
    const pend = subs.filter((x) => x.status === 'pending'), done = subs.filter((x) => x.status !== 'pending').reverse();
    body = `<h3>بانتظار تقييمك (${AR(pend.length)})</h3><div class="list">${pend.map((x) => subCard(x, true)).join('') || '<div class="empty">لا توجد تسميعات جديدة.</div>'}</div>
      ${done.length ? `<h3 style="margin-top:16px">تم تقييمها</h3><div class="list">${done.map((x) => subCard(x, true)).join('')}</div>` : ''}`;
  } else if (kind === 'members') {
    const ms = members(g);
    body = `<p class="muted small">الترتيب بحسب الإتقان والمداومة، لا بحسب الكمية.</p><div class="list">${ms.map((m) => `<div class="item"><span class="num">${esc(m.name.slice(0, 1))}</span><span class="grow"><b>${esc(m.name)}</b><br><span class="muted small">${AR(m.count)} تسميع</span></span><b>${m.ms == null ? '—' : AR(m.ms) + '٪'}</b></div>`).join('') || '<div class="empty">لم تنضمّ أي حافظة بعد. شاركي رمز الحلقة من تبويب «الدعوة».</div>'}</div>`;
  } else if (kind === 'wird') {
    const w = g.wird;
    body = `<section class="card"><h3>ورد الحلقة</h3>
      <label class="lbl" for="ws">السورة</label><select id="ws" class="inp">${Q.surahs.map((s) => `<option value="${s.n}" ${s.n === w.s ? 'selected' : ''}>${AR(s.n)}. ${esc(s.name)}</option>`).join('')}</select>
      <div class="grid2"><div><label class="lbl" for="wf">من آية</label><input id="wf" class="inp" type="number" min="1" value="${w.from}"></div><div><label class="lbl" for="wt">إلى آية</label><input id="wt" class="inp" type="number" min="1" value="${w.to}"></div></div>
      <label class="lbl" for="wh">وقت تذكير الورد اليومي في تيليجرام</label>
      <select id="wh" class="inp">${Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${h === (g.remindHour ?? 17) ? 'selected' : ''}>${hourLabel(h)}</option>`).join('')}</select>
      <label class="lbl" for="wq">سؤال التدبر للورد (اختياري)</label><textarea id="wq" class="inp" placeholder="سؤال يظهر للحافظات في تبويب التدبر لآيات الورد">${esc(g.question || '')}</textarea>
      <button class="btn block" style="margin-top:12px" data-act="saveWird">احفظي الورد</button></section>
      <details class="card more"><summary>حذف الحلقة</summary>
        <p class="small muted">يُلغى رمز الحلقة وتخرج منها كل الحافظات، وتبقى تسميعاتهن وحفظهن محفوظة في حساباتهن.</p>
        <button class="btn warn block" data-act="delGroup">حذف حلقة «${esc(g.name)}»</button></details>`;
  } else if (kind === 'comps' && !isTeacher()) {
    const cs = compsFor(g, false);
    body = cs.length ? renderCompsInto(cs, false) : '<div class="empty">لا توجد منافسات حالياً. ستظهر هنا حين تبدأ المعلمة منافسة.</div>';
  } else if (kind === 'comps') {
    const cs = compsFor(g, true);
    body = `<button class="btn block" data-act="newComp">+ منافسة جديدة</button>
      <p class="small muted" style="margin:8px 0 12px">تختارين المدة والمشاركات وطريقة احتساب النقاط، ويظهر الترتيب للحافظات المشاركات مباشرة.</p>
      ${cs.length ? renderCompsInto(cs, true) : '<div class="empty">لا توجد منافسات بعد.</div>'}`;
  } else if (kind === 'reports') {
    const ms = members(g);
    body = gradesCard(g) + `<p class="muted small">تقرير أولي محسوب من تقييمات آخر ٧ أيام. التقرير الذكي بأسلوب الحفظ المتقن يتفعّل بعد ربط الذكاء الاصطناعي.</p>
      ${ms.map((m) => reportCard(report(m.id), m.name)).join('') || '<div class="empty">تظهر التقارير بعد أول تقييم.</div>'}`;
  } else if (kind === 'invite') {
    const link = CONFIG.telegramBot ? `https://t.me/${CONFIG.telegramBot}?start=${g.code}` : '';
    const msg = `السلام عليكم ورحمة الله، انضمّي إلى ${g.name} في تطبيق ${CONFIG.appName}.\nرمز الحلقة: ${g.code}${link ? '\n' + link : ''}`;
    body = `<section class="card" style="text-align:center"><p class="muted">رمز الحلقة</p><div class="bigcode">${esc(g.code)}</div>
      <p class="small muted">تكتب الحافظة هذا الرمز عند التسجيل، دون الحاجة إلى بريد إلكتروني أو كلمة مرور.</p>
      <button class="btn block" data-act="copy" data-v="${esc(msg)}">انسخي رسالة الدعوة</button>
      <p class="small muted" style="margin-top:10px">${link ? 'رابط تيليجرام: ' + esc(link) : 'رابط الدعوة عبر تيليجرام يتفعّل بعد إنشاء البوت.'}</p></section>
      <h3>معاينة رسائل البوت في تيليجرام</h3>
      <div class="tg"><small>للحافظة · قبل موعد الورد</small>تذكير بوردك اليوم: ${rangeLabel(g.wird.s, g.wird.from, g.wird.to)}.</div>
      <div class="tg"><small>للحافظة · بعد التقييم</small>صدر تقييم تسميعكِ، افتحي التطبيق للاطلاع على الملاحظات.</div>
      <div class="tg"><small>للمعلمة · كل خميس</small>ملخص الأسبوع جاهز: عدد الحافظات اللاتي سمّعن، ومن تحتاج إلى متابعة.</div>
      <div class="tg"><small>لصاحبة المشروع · قبل ٣٠ يوماً و٧ أيام من أي سداد سنوي</small>تذكير سداد سنوي: الاشتراك يتجدد قريباً.</div>`;
  }
  return body;
}
/* تقرير الدرجات النهائية لكل حافظة: نص واحد للنسخ أو المشاركة في واتساب */
let rpPeriod = 7;
function gradesText(g) {
  const since = rpPeriod ? Date.now() - rpPeriod * 864e5 : 0;
  const fmt = (d) => new Date(d).toLocaleDateString('ar-SA', { day: 'numeric', month: 'long' });
  const rows = members(g).map((m) => {
    const ss = S.subs.filter((x) => x.uid === m.id && x.gid === g.id && x.at >= since);
    const sc = ss.filter((x) => typeof x.grade?.score === 'number').map((x) => x.grade.score);
    return { name: m.name, n: ss.length, avg: sc.length ? Math.round(sc.reduce((a, b) => a + b, 0) / sc.length) : null };
  });
  const graded = rows.filter((r) => r.avg !== null).sort((a, b) => b.avg - a.avg);
  const waiting = rows.filter((r) => r.avg === null && r.n);
  const none = rows.filter((r) => !r.n);
  const L = [`📊 تقرير درجات «${g.name}»`, rpPeriod ? `الفترة: ${fmt(since)} – ${fmt(Date.now())}` : 'الفترة: منذ بداية الحلقة', ''];
  graded.forEach((r, i) => L.push(`${AR(i + 1)}. ${r.name} — ${AR(r.avg)} (${gradeWord(r.avg)}) · ${AR(r.n)} ${r.n === 1 ? 'تسميع' : 'تسميعات'}`));
  if (waiting.length) L.push('', `بانتظار التقييم: ${waiting.map((r) => r.name).join('، ')}`);
  if (none.length) L.push('', `لم تُسمّع في هذه الفترة: ${none.map((r) => r.name).join('، ')}`);
  if (graded.length) L.push('', `متوسط الحلقة: ${AR(Math.round(graded.reduce((a, r) => a + r.avg, 0) / graded.length))}`);
  L.push('', `— ${CONFIG.appName}`);
  return L.join('\n');
}
function gradesCard(g) {
  const txt = gradesText(g);
  return `<section class="card"><h3>تقرير الدرجات النهائية</h3>
    <div class="seg">${[[7, 'أسبوع'], [30, 'شهر'], [0, 'الكل']].map(([v, l]) => `<button class="${rpPeriod === v ? 'on' : ''}" data-act="rpPeriod" data-v="${v}">${l}</button>`).join('')}</div>
    <pre class="rp-pre">${esc(txt)}</pre>
    <div class="grid2"><a class="btn" href="https://wa.me/?text=${encodeURIComponent(txt)}" target="_blank" rel="noopener">مشاركة في واتساب</a><button class="btn ghost" data-act="rpShare">نسخ أو مشاركة</button></div></section>`;
}
function members(g) {
  const map = new Map();
  (g.members || []).forEach((m) => map.set(m.id, { id: m.id, name: m.name }));
  S.subs.filter((x) => x.gid === g.id).forEach((x) => { if (!map.has(x.uid)) map.set(x.uid, { id: x.uid, name: x.name }); });
  return [...map.values()].map((m) => { const ss = S.subs.filter((x) => x.uid === m.id && x.gid === g.id); return { ...m, count: ss.length, ms: mastery(ss) }; })
    .sort((a, b) => (b.ms ?? -1) - (a.ms ?? -1));
}
function report(userId) {
  const since = Date.now() - 7 * 864e5;
  const ss = S.subs.filter((x) => x.uid === userId && x.at >= since);
  const graded = ss.filter((x) => x.grade);
  const days = new Set(ss.map((x) => ymd(new Date(x.at)))).size;
  const cats = {}, weak = {};
  graded.forEach((x) => {
    Object.entries(x.grade.counts || {}).forEach(([c, n]) => { cats[c] = (cats[c] || 0) + n; });
    (x.grade.words || []).forEach((w) => { const k = w.split(':').slice(0, 2).join(':'); weak[k] = (weak[k] || 0) + 1; });
    (x.grade.rules || []).forEach((r) => { const k = r.split('|')[0]; weak[k] = (weak[k] || 0) + 1; });
  });
  const topCats = Object.entries(cats).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const weakAyat = Object.entries(weak).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k.split(':').map(Number));
  const plan = [];
  if (weakAyat.length) plan.push(`كرري ${weakAyat.map(([s, a]) => `${sura(s).name} ${a ? AR(a) : '(البسملة)'}`).join('، ')} ثلاث مرات قبل النوم لمدة ٣ أيام، ثم سمّعيها موصولةً بالآية التي قبلها.`);
  if (cats.mutash) plan.push('اكتبي المواضع المتشابهة التي تخلطين بينها متجاورةً، وقارني الفرق قبل كل تسميع.');
  if ((cats.madd || 0) + (cats.ghunna || 0) + (cats.tafkhim || 0) + (cats.makharij || 0) > 0) plan.push('راجعي بطاقة التجويد لآيات الورد قبل التسميع القادم.');
  if (cats.hes) plan.push('اقرئي الورد بصوت مسموع مرتين يومياً حتى تتقنيه دون توقف.');
  if (!plan.length && graded.length) plan.push('حفظكِ ثابت ما شاء الله. أكملي الورد الجديد وراجعي القديم مرة في الأسبوع.');
  return { count: ss.length, graded: graded.length, days, avg: mastery(graded), topCats, weakAyat, plan };
}
function reportCard(r, title) {
  if (!r.count) return `<section class="card"><h3>${esc(title)}</h3><p class="muted small">لا توجد تسميعات هذا الأسبوع حتى الآن.</p></section>`;
  return `<section class="card"><div class="row between"><h3 style="margin:0">${esc(title)}</h3><span class="badge">آخر ٧ أيام</span></div>
    <div class="grid3" style="margin:12px 0"><div class="stat"><b>${r.avg == null ? '—' : AR(r.avg) + '٪'}</b><span>إتقان</span></div><div class="stat"><b>${AR(r.days)} / ٧</b><span>أيام تسميع</span></div><div class="stat"><b>${AR(r.topCats.reduce((t, [, n]) => t + n, 0))}</b><span>ملاحظة</span></div></div>
    ${r.topCats.length ? `<p class="small"><b>أكثر الملاحظات:</b> ${r.topCats.map(([c, n]) => `${CATS[c][0]} (${AR(n)})`).join('، ')}</p>` : ''}
    ${r.weakAyat.length ? `<p class="small"><b>مواضع تحتاج إلى تثبيت:</b> ${r.weakAyat.map(([s, a]) => `${esc(sura(s).name)} ${a ? AR(a) : '(البسملة)'}`).join('، ')}</p>` : ''}
    ${r.plan.length ? `<p class="small"><b>خطة المراجعة:</b> ${r.plan.map(esc).join(' ')}</p>` : `<p class="small muted">${AR(r.count - r.graded)} تسميع بانتظار التقييم.</p>`}</section>`;
}

/* ---------- شاشة التقييم (للمعلمة) ---------- */
let gr = null, gradeUrl = null;
/* نتائج المستمع الآلي (إن وُجدت) تُعبّأ مبدئياً، والمعلمة تراجعها وتعدّلها */
function autoCounts(x) {
  const c = {}, au = x.meta?.auto;
  if (x.hints?.length) c.hint = x.hints.length;
  if (au) { if (au.omit?.length) c.forget = au.omit.length; if (au.sub?.length) c.sub = au.sub.length; if (au.hes?.length) c.hes = au.hes.length; }
  return c;
}
async function openGrade(id, readonly) {
  const x = S.subs.find((y) => y.id === id); if (!x) return;
  const au = x.meta?.auto, auK = au ? [...(au.omit || []), ...(au.sub || []).map((y) => y.k)] : [];
  if (!gr || gr.id !== id) gr = { id, counts: { ...(x.grade?.counts || autoCounts(x)) }, words: new Set(x.grade?.words || auK), rules: new Set(x.grade?.rules || []), note: x.grade?.note || '' };
  const T = TYPES[x.type];
  if (T.rules) await loadTajweed();
  let blob = await AudioStore.get(id);
  if (!blob && Remote.on && x.audio) blob = await Remote.audio(x.audio).catch(() => null);
  if (gradeUrl) URL.revokeObjectURL(gradeUrl);
  gradeUrl = blob ? URL.createObjectURL(blob) : null;
  drawGrade(x, readonly);
}
function scoreOf(x) {
  const T = TYPES[x.type];
  let d = T.cats.reduce((t, c) => t + (gr.counts[c] || 0) * CATS[c][1], 0);
  if (T.rules) d += gr.rules.size;
  return Math.max(0, 100 - d);
}
function drawGrade(x, ro) {
  const T = TYPES[x.type], hints = x.hints || [], hk = new Set(hints.map((h) => h.k));
  let ayat = '';
  for (let a = firstA(x.s, x.from); a <= x.to; a++) {
    const words = ayahText(x.s, a).split(' ');
    ayat += words.map((w, i) => { const k = `${x.s}:${a}:${i}`; return isMark(w) ? esc(w) : `<span class="w ${ro ? '' : 'tap'} ${gr.words.has(k) ? 'err' : ''} ${hk.has(k) ? 'hint' : ''}" ${ro ? '' : `data-act="word" data-k="${k}"`}>${esc(w)}</span>`; }).join(' ') + (a ? ` <span class="anum">${AR(a)}</span> ` : '<br>');
  }
  let rules = '';
  if (T.rules) {
    for (let a = x.from; a <= x.to; a++) {
      const t = ayahText(x.s, a), seen = new Set();
      anns(x.s, a).forEach((r) => {
        if (!RULE_INFO[r.rule]) return; const w = wordsAround(t, r.st, r.en), k = `${x.s}:${a}|${r.rule}|${r.st}`, dk = r.rule + w; if (seen.has(dk)) return; seen.add(dk);
        rules += `<label class="check"><input type="checkbox" ${gr.rules.has(k) ? 'checked' : ''} ${ro ? 'disabled' : ''} data-rule="${esc(k)}"><span><b class="tj-${RULE_INFO[r.rule][1]}">${RULE_INFO[r.rule][0]}</b> · آية ${AR(a)}<br><span class="word">${esc(w)}</span></span></label>`;
      });
    }
  }
  const sc = scoreOf(x);
  openSheet(`
    <div class="ghead"><div class="grow"><b>${ro ? 'تقييمك' : 'تقييم ' + esc(x.name)}</b></div><div class="gscore"><span id="score">${AR(sc)}</span><small id="scoreW">${gradeWord(sc)}</small></div><button class="icon-btn" data-act="close" aria-label="إغلاق">✕</button></div>
    <p class="muted small">${TYPES[x.type].l} · ${rangeLabel(x.s, x.from, x.to)}${x.meta?.dur ? ` · المدة ${fmtDur(x.meta.dur)}` : ''}${x.meta?.practice ? ` · تدرّبت قبله ${AR(x.meta.practice)} ${x.meta.practice === 1 ? 'مرة' : 'مرات'}` : ''}</p>
    ${gradeUrl ? `<audio controls id="gaud" src="${gradeUrl}"></audio>` : '<p class="muted small">التسجيل الصوتي غير متوفر على هذا الجهاز.</p>'}
    ${x.meta?.auto && !ro && ((x.meta.auto.omit || []).length + (x.meta.auto.sub || []).length) ? `<details class="gnote" style="border-color:var(--blue)"><summary>ملاحظات المستمع الآلي (${AR((x.meta.auto.omit || []).length + (x.meta.auto.sub || []).length)})</summary><p class="small muted" style="margin:4px 0">علّم المستمع ${AR((x.meta.auto.omit || []).length)} كلمة ناقصة و${AR((x.meta.auto.sub || []).length)} كلمة مُبدلة، وهي مظلّلة أدناه ومحسوبة مبدئياً. راجعيها بالاستماع وعدّلي ما يلزم؛ فهو لا يسمع الحركات ولا أحكام التجويد.</p>${(x.meta.auto.sub || []).length ? `<p class="small" style="margin:0">${x.meta.auto.sub.map((y) => `سُمعت «${esc(y.said)}»`).join('، ')}</p>` : ''}</details>` : ''}
    ${x.meta?.auto?.skip?.length && !ro ? `<p class="small" style="margin:6px 0">لم يسمع المستمع الآلي ${AR(x.meta.auto.skip.length)} كلمة: انتقلت القارئة عنها إلى موضع آخر من المقطع. ليست محسوبة أخطاء، فراجعيها بالاستماع.</p>` : ''}
    ${x.meta?.auto?.moves?.length ? `<p class="small" style="margin:6px 0">تنقّلت القارئة أثناء التسميع ${x.meta.auto.moves.map(moveText).join('، ثم ')}. التقرير الآلي لآخر موضع، والتسجيل فيه كل ما قرأت.${legsOf(x.meta.auto.moves).length ? ' قبل الانتقال: ' + legsOf(x.meta.auto.moves).join('؛ ') + '.' : ''}</p>` : ''}
    ${x.meta?.source === 'telegram' ? '<p class="small muted">وصل هذا التسميع رسالةً صوتية عبر تيليجرام. إن لم يعمل الصوت هنا (بعض أجهزة الآيفون)، فاستمعي إليه في محادثة البوت.</p>' : ''}
    ${hints.length ? `<details class="gnote"><summary>نسيت ${AR(hints.length)} كلمة أثناء التسميع (أظهرتها بزر «التالية»)</summary><p class="small muted" style="margin:4px 0">اضغطي على الكلمة لسماع المقطع الذي قبلها.</p>
      <div class="row" style="flex-wrap:wrap;gap:6px">${hints.map((h) => `<button class="btn ghost sm" data-act="seek" data-t="${h.t}"><span class="word">${esc(h.w)}</span> · ${Math.floor(h.t / 60)}:${String(Math.floor(h.t % 60)).padStart(2, '0')}</button>`).join('')}</div></details>` : ''}
    ${ro ? '' : '<p class="small muted" style="margin:10px 0 4px">اضغطي على الكلمة التي فيها خطأ لتظهر ملوّنةً للحافظة.</p>'}
    <div class="ayahbig" style="text-align:right;font-size:calc(var(--q) * .95)">${ayat}</div>
    <h3 style="margin-top:14px">الأخطاء</h3>
    ${T.cats.map((c) => `<div class="counter"><span class="grow">${CATS[c][0]}<br><span class="small muted">−${AR(CATS[c][1])} لكل مرة</span></span>
      ${ro ? '' : `<button data-act="cnt" data-c="${c}" data-d="-1" aria-label="أقل">−</button>`}<output id="c_${c}">${AR(gr.counts[c] || 0)}</output>${ro ? '' : `<button data-act="cnt" data-c="${c}" data-d="1" aria-label="أكثر">+</button>`}</div>`).join('')}
    ${T.rules ? `<details class="gnote" style="margin-top:14px" ${gr.rules.size ? 'open' : ''}><summary>أحكام التجويد في الآيات</summary><p class="small muted">حدّدي الحكم الذي لم يُضبط (−١ لكل حكم).</p>${rules || '<p class="muted small">لا توجد أحكام مسجّلة.</p>'}</details>` : ''}
    <label class="lbl" for="gnote">ملاحظة للحافظة</label>
    <textarea id="gnote" class="inp" ${ro ? 'readonly' : ''}>${esc(gr.note)}</textarea>
    ${ro ? '' : '<button class="btn block" style="margin-top:12px" data-act="saveGrade">اعتمدي التقييم</button>'}`);
  $$('#sheet [data-rule]').forEach((c) => c.addEventListener('change', () => { c.checked ? gr.rules.add(c.dataset.rule) : gr.rules.delete(c.dataset.rule); updScore(x); }));
  const n = $('#gnote'); if (n && !ro) n.addEventListener('input', () => { gr.note = n.value; });
}
function updScore(x) { const sc = scoreOf(x); $('#score').textContent = AR(sc); $('#scoreW').textContent = gradeWord(sc); }

/* ---------- الإعدادات ---------- */
function renderSettings() {
  refreshTg(() => { if (curRoute() === 'settings') renderSettings(); });
  const st = S.settings, p = me();
  $$('#tabs a').forEach((a) => a.classList.remove('on'));
  view(`<h1>الإعدادات</h1>
  <section class="card"><h3>القراءة</h3>
    <div class="preview" style="font-size:${QS[st.size]}px;margin-bottom:10px">ٱلۡحَمۡدُ لِلَّهِ رَبِّ ٱلۡعَٰلَمِینَ</div>
    <div class="sizes">${SIZE_NAMES.map((n, i) => `<button data-act="size" data-v="${i}" class="${st.size === i ? 'on' : ''}">${n}</button>`).join('')}</div>
    <div class="seg" style="margin-top:10px"><button class="${!st.dark && !st.hc ? 'on' : ''}" data-act="look" data-v="light">فاتح</button><button class="${st.dark && !st.hc ? 'on' : ''}" data-act="look" data-v="dark">ليلي</button><button class="${st.hc ? 'on' : ''}" data-act="look" data-v="hc">تباين عالٍ</button></div></section>
  <section class="card"><h3>بياناتي</h3>
    <label class="lbl" for="pname">الاسم</label><input id="pname" class="inp" value="${esc(p.name)}">
    <label class="lbl" for="pphone">رقم الجوال (اختياري، لا يظهر لأحد)</label><input id="pphone" class="inp" style="text-align:right" type="tel" inputmode="tel" dir="ltr" value="${esc(showPhone(S.phone))}" placeholder="05xxxxxxxx">
    <button class="btn block" style="margin-top:12px" data-act="saveMe">احفظي</button></section>
  <section class="card"><h3>تنبيه الخطأ أثناء التسميع</h3>
    <label class="lbl">الاهتزاز</label>
    <div class="seg">${[['0', 'بدون'], ['1', 'خفيف'], ['2', 'قوي']].map(([v, l]) => `<button class="${String(st.vib ?? 1) === v ? 'on' : ''}" data-act="vib" data-v="${v}">${l}</button>`).join('')}</div>
    <label class="lbl" style="margin-top:12px">صوت التنبيه</label>
    <div class="seg"><button class="${st.errSnd !== false ? 'on' : ''}" data-act="errSnd" data-v="1">مفعّل</button><button class="${st.errSnd === false ? 'on' : ''}" data-act="errSnd" data-v="0">بدون صوت</button></div>
    <p class="small muted" style="margin-top:8px">تظهر الكلمة الخاطئة بالأحمر دائماً. وفي الآيفون يعمل الاهتزاز في الإصدارات الحديثة فقط.</p></section>
  ${tgCard(false)}
  ${Remote.on && CONFIG.telegramBot ? `<section class="card"><h3>حفظ تسجيلاتي في تيليجرام</h3>
    <p class="small muted">بعد كل تسميع يرسل بوت مَثاني التسجيل إلى محادثتكِ في تيليجرام، فيبقى محفوظاً حتى لو غيّرتِ جوالكِ، ولا يُحذف إلا إذا حذفتِه أنتِ.</p>
    <div class="seg"><button class="${st.tgRecs !== false ? 'on' : ''}" data-act="tgRecs" data-v="1">مفعّل</button><button class="${st.tgRecs === false ? 'on' : ''}" data-act="tgRecs" data-v="0">على الجهاز فقط</button></div>
    ${tgState.linked === false ? '<p class="small" style="margin-top:8px;color:var(--gold)">يحتاج ربط تيليجرام أولاً (البطاقة التي فوق).</p>' : ''}</section>` : ''}
  ${Remote.on ? '' : `<section class="card"><h3>تجربة التطبيق</h3><p class="small muted">البيانات محفوظة في هذا الجهاز مؤقتاً. بدّلي بين الواجهتين لتجربة الدورة كاملة.</p>
    <div class="seg"><button class="${!isTeacher() ? 'on' : ''}" data-act="role" data-v="student">واجهة الحافظة</button><button class="${isTeacher() ? 'on' : ''}" data-act="role" data-v="teacher">واجهة المعلمة</button></div></section>`}
  ${Remote.on ? loginCard() : ''}
  <details class="card more"><summary>الحساب على هذا الجهاز</summary>
    ${Remote.on ? (Remote.hasLogin ? '<p class="small muted">يمكنكِ الخروج والرجوع في أي وقت ومن أي جهاز برقم جوالكِ ورمزكِ السري، وتبقى تسميعاتكِ وحفظكِ كما هي.</p>' : '<p class="small" style="color:var(--bad)">لم تحفظي رمز الدخول بعد. احفظيه أولاً من «الدخول من أي جهاز» حتى تستطيعي الرجوع إلى حسابكِ.</p>') : ''}
    <button class="btn ghost block" data-act="reset" style="border-color:var(--bad);color:var(--bad)">${Remote.on ? 'اخرجي من الحساب على هذا الجهاز' : 'امسحي بيانات هذا الجهاز'}</button>
    <div id="resetBox"></div></details>`);
}
function loginCard() {
  const ph = ((Remote.auth || LS.get('auth', null))?.user?.email || '').split('@')[0];
  if (Remote.hasLogin) return `<section class="card"><h3>الدخول من أي جهاز</h3><p class="small muted">✓ حسابكِ محمي. ادخلي من أي جهاز برقم <b dir="ltr">${esc(showPhone('+' + ph))}</b> ورمزكِ السري.</p>
    <details><summary class="small">تغيير الرمز السري</summary><input id="pin1" class="inp code" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password" aria-label="الرمز السري الجديد"><button class="btn block" style="margin-top:10px" data-act="saveLogin" data-v="change">غيّري الرمز</button></details></section>`;
  return `<section class="card" style="border-color:var(--gold)"><h3>الدخول من أي جهاز</h3>
    <p class="small muted">احفظي رقم جوالكِ ورمزاً سرياً من ٦ أرقام، لتدخلي إلى حسابكِ إن غيّرتِ جوالكِ أو خرجتِ منه.</p>
    <label class="lbl" for="lgph">رقم الجوال</label><input id="lgph" class="inp" type="tel" inputmode="tel" dir="ltr" style="text-align:right" value="${esc(showPhone(S.phone))}" placeholder="05xxxxxxxx">
    <label class="lbl" for="pin1">رمز سري (٦ أرقام)</label><input id="pin1" class="inp code" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password">
    <label class="lbl" for="pin2">أعيدي كتابة الرمز</label><input id="pin2" class="inp code" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password">
    <button class="btn block" style="margin-top:12px" data-act="saveLogin">احفظي رمز الدخول</button></section>`;
}
const digits = (v) => String(v || '').replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/\D/g, '');
let recOpen = null, recUrl = null;
function renderRecs() {
  if (recUrl) { URL.revokeObjectURL(recUrl); recUrl = null; }
  const list = (S.recs || []).slice().reverse();
  if (recOpen) { const it = list.find((x) => x.id === recOpen); if (it) return renderRecOne(it); recOpen = null; }
  view(`<h1>تسجيلاتي</h1><p class="muted" style="margin-top:-6px">كل تسميع تنهينه يُحفظ هنا تلقائياً على جهازكِ (آخر ${AR(RECS_MAX)} تسجيلاً)${Remote.on && CONFIG.telegramBot && S.settings.tgRecs !== false ? '، وتصلكِ نسخة دائمة منه في تيليجرام' : ''}.</p>
    ${list.length ? list.map((x) => `<button class="card item sitem" data-act="recOpen" data-v="${x.id}" style="width:100%">
      <b>${esc(rangeLabel(x.s, Math.max(1, x.from), x.to))}</b>
      <span class="small muted">${new Date(x.at).toLocaleString('ar-SA', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })} · ${fmtDur(x.dur)}${x.type === 0 ? '' : ` · ${x.errs ? `⚠ ${AR(x.errs)} ملاحظة` : '✓ بلا ملاحظات'}`}${x.tg ? ' · في تيليجرام ✈️' : ''}</span></button>`).join('')
      : '<div class="empty">لا توجد تسجيلات بعد. اضغطي «سمّعي» في صفحة المصحف وابدئي.</div>'}`);
}
async function renderRecOne(it) {
  const keep = { s: rc.s, from: rc.from, to: rc.to, marks: rc.marks, hints: rc.hints, type: rc.type, pos: rc.pos, peek: rc.peek };
  Object.assign(rc, { s: it.s, from: it.from, to: it.to, marks: it.marks || [], hints: (it.hints || []).map((k) => ({ k })), type: it.type, pos: 1e9, peek: false });
  const panel = recitePanel(true);
  Object.assign(rc, keep);
  view(`<div class="row between" style="align-items:center"><h1 style="margin:0">${esc(sura(it.s).name)}</h1><button class="btn ghost sm" data-act="recBack">‹ تسجيلاتي</button></div>
    <p class="muted">${esc(rangeLabel(it.s, Math.max(1, it.from), it.to))} · ${new Date(it.at).toLocaleString('ar-SA', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })}</p>
    <section class="card"><audio id="recAu" controls style="width:100%"></audio><p class="small muted" id="recMiss" hidden>تعذّر العثور على الصوت في هذا الجهاز.</p></section>
    <section class="card">${panel}</section>
    <div class="grid2"><button class="btn ghost" data-act="recDl" data-v="${it.id}">تنزيل التسجيل</button><button class="btn ghost" data-act="recDel" data-v="${it.id}">حذف</button></div>
    ${Remote.on && it.type !== 0 ? `<button class="btn block" style="margin-top:10px" data-act="repOpen" data-v="${it.id}">${it.reported ? '✓ أُرسل البلاغ — إرسال بلاغ آخر' : 'أبلغي عن خطأ في المتابعة'}</button>
    <p class="small muted" style="margin-top:6px">إذا تأخرت المتابعة، أو حسبت كلمة خطأ وهي صحيحة، أو كشفت آيات لم تقوليها، أرسلي البلاغ ليُصلَح.</p>` : '<p class="small muted" style="margin-top:10px">إذا لاحظتِ خطأً في المتابعة التلقائية، نزّلي التسجيل وأرسليه للمطوّرة مع الملاحظة.</p>'}`);
  if (!LINES) loadLines(); else { fitPanel(); document.fonts?.ready.then(() => fitPanel()); }
  const b = await AudioStore.get(it.id), au = $('#recAu');
  if (!au) return;
  if (b) { recUrl = URL.createObjectURL(b); au.src = recUrl; } else { au.hidden = true; $('#recMiss').hidden = false; }
}
function renderAbout() {
  $$('#tabs a').forEach((a) => a.classList.remove('on'));
  view(`<section class="card dua">
    <div class="dua-title">عن مَثَانِي</div>
    <p class="dua-basmala">بسم الله، توكلتُ على الله، ولا حول ولا قوة إلا بالله</p>
    <div class="dua-sep" aria-hidden="true">۞</div>
    <p>اللهم إنا نسألك علماً نافعاً، ورزقاً طيباً، وعملاً متقبلاً.</p>
    <p>يا ربِّ اجعل هذا المحتوى شاهداً لنا لا علينا، بحقّ محمدٍ وآله.</p>
    <div class="dua-sep" aria-hidden="true">۞</div>
    <p class="dua-ask">لا تنسوني من الدعاء</p>
  </section>
  <section class="card"><h3>أضيفيه إلى الشاشة الرئيسية</h3>
    <p class="small"><b>آيفون:</b> افتحي الرابط في Safari ← زر المشاركة ← «إضافة إلى الشاشة الرئيسية».</p>
    <p class="small" style="margin:0"><b>أندرويد:</b> افتحي الرابط في Chrome ← القائمة ⋮ ← «تثبيت التطبيق».</p></section>
  <details class="card more"><summary>المصادر والتراخيص</summary>
    <p class="small">نص المصحف: الرسم العثماني برواية حفص، وترقيم صفحات المصحف المدني (٦٠٤ صفحة).</p>
    <p class="small">بيانات التجويد الملونة: مشروع quran-tajweed المفتوح (رخصة CC BY 4.0)، ومولّدة آلياً فتراجعها المعلمة.</p>
    <p class="small" style="margin:0">التفاسير: تُضاف من الملفات المعتمدة بعد التأكد من الأذونات.</p></details>`);
}

/* ---------- الأحداث ---------- */
const ACT = {
  size: (el) => { S.settings.size = +el.dataset.v; save(); applyLook(); me() ? route() : renderOnboard(); },
  dark: () => {
    S.settings.dark = !S.settings.dark; save(); applyLook();
    if ((rc.state === 'rec' || rc.state === 'ready')) { const b = $('[data-act="dark"].rbtn'); if (b) b.setAttribute('aria-pressed', !!S.settings.dark); return; }
    me() ? route() : renderOnboard();
  },
  look: (el) => { const v = el.dataset.v; S.settings.dark = v === 'dark'; S.settings.hc = v === 'hc'; save(); applyLook(); route(); },
  drawerOpen: () => openDrawer(),
  drawerClose: () => closeDrawer(),
  saveMe: async () => { if (normPhone($('#pphone').value.trim()) === null) { toast('رقم الجوال غير صحيح. اكتبيه هكذا: 05xxxxxxxx'); return; } await ACT.savePhone(); await ACT.saveName(); toast('حُفظت بياناتكِ'); },
  hc: () => { S.settings.hc = !S.settings.hc; save(); applyLook(); me() ? (location.hash === '#mushaf' ? renderMushaf() : route()) : renderOnboard(); },
  onbNext: () => {
    if (onb.step === 2) { const v = ($('#nm')?.value || '').trim(); onb.name = v; onb.phone = ($('#ph')?.value || '').trim(); if (!v) { onb.err = 'فضلاً اكتبي اسمكِ لتتعرّف عليكِ المعلمة.'; renderOnboard(); return; } if (normPhone(onb.phone) === null) { onb.err = 'رقم الجوال غير صحيح. اكتبيه هكذا: 05xxxxxxxx، أو اتركيه فارغاً.'; renderOnboard(); return; } }
    onb.err = ''; onb.step++; renderOnboard();
  },
  onbBack: () => { onb.err = ''; onb.step--; renderOnboard(); },
  onbLogin: () => { onb.err = ''; onb.step = 'login'; renderOnboard(); },
  onbHome: () => { onb.err = ''; onb.step = 1; renderOnboard(); },
  doLogin: async (el) => {
    onb.phone = $('#lph').value.trim(); const ph = normPhone(onb.phone), pin = digits($('#lpin').value);
    if (!ph) { onb.err = 'اكتبي رقم الجوال هكذا: 05xxxxxxxx'; renderOnboard(); return; }
    if (pin.length !== 6) { onb.err = 'الرمز السري ٦ أرقام.'; renderOnboard(); return; }
    el.disabled = true;
    try { await Remote.login(ph, pin); await Remote.pull(); }
    catch (e) { onb.err = e.message === 'bad' ? 'الرقم أو الرمز غير صحيح.' : 'تعذّر الاتصال. تأكدي من الإنترنت وحاولي مرة أخرى.'; renderOnboard(); return; }
    if (!S.profile) { onb.err = 'لم نجد بيانات لهذا الحساب.'; renderOnboard(); return; }
    S.phone = ph; save(); onb = { step: 1, name: '', phone: '', role: 'student', err: '' }; toast('أهلاً بعودتكِ يا ' + S.profile.name); location.hash = 'mushaf'; route();
  },
  saveLogin: async (el) => {
    const change = el.dataset.v === 'change';
    const ph = change ? '+' + (Remote.auth || LS.get('auth', null)).user.email.split('@')[0] : normPhone($('#lgph').value.trim());
    const pin = digits($('#pin1').value);
    if (!ph) { toast('اكتبي رقم الجوال هكذا: 05xxxxxxxx'); return; }
    if (pin.length !== 6) { toast('الرمز السري ٦ أرقام.'); return; }
    if (!change && pin !== digits($('#pin2').value)) { toast('الرمزان غير متطابقين.'); return; }
    if (/^(\d)\1{5}$|^123456$|^654321$/.test(pin)) { toast('اختاري رمزاً أصعب من هذا.'); return; }
    el.disabled = true;
    try { await Remote.setLogin(ph, pin); }
    catch (e) {
      el.disabled = false;
      const m = String(e.message);
      toast(/already|registered|exists/i.test(m) ? 'هذا الرقم مربوط بحساب آخر. ادخلي به من «عندي حساب» بعد الخروج.' : m === 'confirm' ? 'الحفظ يحتاج تفعيلاً من إدارة مَثاني.' : 'تعذّر الحفظ. حاولي مرة أخرى.');
      return;
    }
    if (!S.phone) { S.phone = ph; save(); Remote.savePhone(ph).catch(() => {}); }
    toast(change ? 'تغيّر الرمز السري' : 'حُفظ رمز الدخول. احفظيه في مكان آمن'); renderSettings();
  },
  onbRole: (el) => { onb.role = el.dataset.v; onb.err = ''; renderOnboard(); },
  gkind: (el) => { $$('[data-act="gkind"]').forEach((b) => b.classList.toggle('on', b === el)); },
  join: async (el) => {
    const c = ($('#code')?.value || '').trim();
    if (!/^\d{4}$/.test(c)) { onb.err = 'الرمز ٤ أرقام.'; renderOnboard(); return; }
    if (Remote.on) {
      el.disabled = true;
      try { await Remote.saveProfile({ name: onb.name.trim(), role: 'student' }); const gid = await Remote.join(c); if (!gid) { onb.err = 'لم نجد حلقة بهذا الرمز، تأكدي منه مع المعلمة.'; renderOnboard(); return; } finishOnboard(gid, 'student'); } catch { el.disabled = false; netErr(); }
      return;
    }
    const g = Object.values(S.groups).find((x) => x.code === c);
    if (!g) { onb.err = 'لم نجد حلقة بهذا الرمز، تأكدي منه مع المعلمة.'; renderOnboard(); return; }
    finishOnboard(g.id, 'student');
  },
  finish: () => finishOnboard(null, 'student'),
  createGroup: async () => {
    const name = ($('#gname')?.value || '').trim();
    if (!name) { onb.err = 'اكتبي اسم الحلقة.'; renderOnboard(); return; }
    const kind = $('[data-act="gkind"].on')?.dataset.v || 'hifz_tajweed';
    if (Remote.on) { try { const gid = await Remote.createGroup(name, kind, onb.name.trim()); finishOnboard(gid, 'teacher'); } catch { netErr(); } return; }
    const id = uid();
    S.groups[id] = { id, name, kind, code: newCode(), teacher: onb.name.trim(), wird: { s: 1, from: 1, to: 7 }, question: '', members: [] };
    finishOnboard(id, 'teacher');
  },
  joinLater: async () => {
    const c = ($('#code')?.value || '').trim();
    if (Remote.on) {
      try { const gid = await Remote.join(c); if (!gid) { toast('لم نجد حلقة بهذا الرمز'); return; } await Remote.pull(); toast('انضممتِ إلى ' + (myGroup()?.name || 'الحلقة')); route(); } catch { netErr(); }
      return;
    }
    const g = Object.values(S.groups).find((x) => x.code === c);
    if (!g) { toast('لم نجد حلقة بهذا الرمز'); return; }
    S.profile.gid = g.id; if (!g.members.some((m) => m.id === me().id)) g.members.push({ id: me().id, name: me().name });
    save(); toast('انضممتِ إلى ' + g.name); route();
  },
  becomeTeacher: () => {
    openSheet(`<h2>أنشئي حلقة</h2><label class="lbl" for="gname">اسم الحلقة</label><input id="gname" class="inp">
      <label class="lbl">نوع المجتمع</label><div class="seg"><button class="on" data-act="gkind" data-v="hifz_tajweed">حفظ وتجويد</button><button data-act="gkind" data-v="hifz">حفظ</button></div>
      <button class="btn block" style="margin-top:12px" data-act="createGroup2">أنشئي</button>`);
  },
  createGroup2: async () => {
    const name = ($('#gname')?.value || '').trim(); if (!name) { toast('اكتبي اسم الحلقة'); return; }
    const id = uid(), kind = $('#sheet [data-act="gkind"].on')?.dataset.v || 'hifz_tajweed';
    if (Remote.on) { try { await Remote.createGroup(name, kind, me().name); await Remote.pull(); closeSheet(); go('invite'); } catch { netErr(); } return; }
    S.groups[id] = { id, name, kind, code: newCode(), teacher: me().name, wird: { s: 1, from: 1, to: 7 }, question: '', members: [] };
    S.profile.gid = id; S.profile.role = 'teacher'; save(); closeSheet(); go('invite');
  },
  startWird: () => { const w = wird(); S.page = ayahPage(w.s, w.from); S.settings.mode = 'first'; peek = new Set(); save(); go('mushaf'); },
  pg: (el) => turnPage(+el.dataset.d),
  search: () => openSearch(),
  recOpen: (el) => { recOpen = el.dataset.v; renderRecs(); window.scrollTo(0, 0); },
  recBack: () => { recOpen = null; renderRecs(); },
  repOpen: (el) => openSheet(`<h3>بلاغ عن خطأ في المتابعة</h3>
    <p class="small muted">يُرسل هذا التسجيل مع سجل المتابعة إلى إدارة مَثاني فقط، لتحسين دقة المتابعة.</p>
    <div class="seg" style="flex-wrap:wrap">${['تأخرت المتابعة', 'حسبت خطأً وأنا صحيحة', 'كشفت آيات لم أقلها', 'لم تتابع أبداً'].map((t) => `<button data-act="repTag" data-v="${t}">${t}</button>`).join('')}</div>
    <label class="lbl" for="repNote" style="margin-top:10px">اكتبي ما حدث (اختياري)</label>
    <textarea id="repNote" class="inp" rows="3" placeholder="مثلاً: عند الآية ٥ كشفت باقي الآية وأنا متوقفة"></textarea>
    <button class="btn block" style="margin-top:12px" data-act="repSend" data-v="${el.dataset.v}">أرسلي البلاغ</button>`),
  repTag: (el) => { el.classList.toggle('on'); },
  repSend: async (el) => {
    const id = el.dataset.v, it = (S.recs || []).find((x) => x.id === id);
    const b = await AudioStore.get(id), log = await AudioStore.get(id + ':log');
    if (!it || !b) { toast('الصوت غير موجود في هذا الجهاز'); return; }
    el.disabled = true; el.textContent = 'جارٍ الإرسال…';
    try {
      await Remote.session();
      const tags = $$('.sheet .seg button.on').map((x) => x.dataset.v);
      const ext = /mp4|m4a|aac/.test(b.type) ? 'm4a' : /ogg/.test(b.type) ? 'ogg' : 'webm';
      const base = `${Remote.uid}/reports/${new Date().toISOString().replace(/[:.]/g, '-')}-${it.s}-${Math.max(1, it.from)}-${it.to}`;
      const meta = { note: ($('#repNote')?.value || '').slice(0, 1000), tags, ua: navigator.userAgent, app: CONFIG.appName, rec: log ? JSON.parse(await log.text()) : { ...it } };
      const up = async (path, blob, type) => { const r = await Remote.raw(`/storage/v1/object/dn-audio/${path}`, 'POST', blob, false, { 'Content-Type': type, 'x-upsert': 'true' }); if (!r.ok) throw new Error(await r.text()); };
      await up(`${base}.${ext}`, b, b.type || 'audio/webm');
      await up(`${base}.json`, new Blob([JSON.stringify(meta)], { type: 'application/json' }), 'application/json');
      it.reported = true; save(); closeSheet(); toast('وصل البلاغ، جزاكِ الله خيراً'); renderRecs();
    } catch { el.disabled = false; el.textContent = 'أرسلي البلاغ'; toast('تعذّر الإرسال. تأكدي من الإنترنت وحاولي مرة أخرى.'); }
  },
  recDl: async (el) => {
    const id = el.dataset.v, it = (S.recs || []).find((x) => x.id === id), b = await AudioStore.get(id);
    if (!b || !it) { toast('الصوت غير موجود في هذا الجهاز'); return; }
    const ext = /mp4|m4a|aac/.test(b.type) ? 'm4a' : /ogg/.test(b.type) ? 'ogg' : 'webm';
    const name = `mathani-${it.s}-${Math.max(1, it.from)}-${it.to}-${new Date(it.at).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.${ext}`;
    const log = await AudioStore.get(id + ':log');
    const files = [new File([b], name, { type: b.type })].concat(log ? [new File([log], name.replace(/\.\w+$/, '.json'), { type: 'application/json' })] : []);
    try { if (navigator.canShare && navigator.canShare({ files })) { await navigator.share({ files, title: 'تسجيل من مَثاني' }); return; } } catch (e) { if (e.name === 'AbortError') return; }
    files.forEach((f) => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); });
  },
  recDel: async (el) => {
    const id = el.dataset.v; S.recs = (S.recs || []).filter((x) => x.id !== id); save();
    AudioStore.del(id); AudioStore.del(id + ':log'); recOpen = null; toast('حُذف التسجيل'); renderRecs();
  },
  openReview: () => go('recite'),
  goAyah: (el) => {
    const [x, a] = el.dataset.k.split(':').map(Number);
    closeSheet(); S.page = ayahPage(x, a); peek = new Set();
    if (curRoute() !== 'mushaf') go('mushaf'); else renderMushaf();
    setTimeout(() => { const e = $(`.ayah[data-k="${x}:${a}"]`); if (e) { e.scrollIntoView({ block: 'center' }); e.classList.add('flash'); } }, 60);
  },
  eye: () => { const st = S.settings; st.mode = st.mode === 'show' ? (st.hideMode || 'hide') : 'show'; peek = new Set(); save(); renderMushaf(); },
  hideMode: (el) => { S.settings.hideMode = el.dataset.v; if (S.settings.mode !== 'show') S.settings.mode = el.dataset.v; peek = new Set(); save(); renderMushaf(); },
  mode: (el) => { S.settings.mode = el.dataset.v; peek = new Set(); save(); renderMushaf(); },
  fs: (el) => { S.settings.size = Math.max(0, Math.min(3, S.settings.size + +el.dataset.d)); save(); applyLook(); curRoute() === 'mushaf' ? renderMushaf() : route(); },
  taj: () => { S.settings.taj = !S.settings.taj; save(); renderMushaf(); },
  lines: () => { S.settings.lines = !S.settings.lines; save(); renderMushaf(); },
  ayah: (el) => {
    const k = el.dataset.k, [s, a] = k.split(':').map(Number);
    /* في وضع الإظهار، أو على آية ظاهرة: النقرة تُخفي الأزرار لقراءة الصفحة كاملة */
    if (S.settings.mode === 'show') { toggleCalm(); return; }
    peek.has(k) ? peek.delete(k) : peek.add(k);
    if (!S.act[ymd()]) touchDay();
    const sp = $(`.ayah[data-k="${k}"]`), open = peek.has(k);
    sp.classList.toggle('hid', !open); sp.classList.toggle('peek', open);
    sp.innerHTML = a === 0 ? ayahInner(s, 0, S.settings.mode, open) : `${ayahInner(s, a, S.settings.mode, open)} <button class="anum" data-act="card" data-k="${k}" aria-label="بطاقة الآية ${a}">${AR(a)}</button>`;
  },
  calm: () => toggleCalm(),
  amenu: (el) => ayahMenuAct(el.dataset.v),
  card: (el) => { const [s, a] = el.dataset.k.split(':').map(Number); openAyah(s, a); },
  index: () => { closeDrawer(); openIndex(); },
  idxTab: (el) => { idxTab = el.dataset.v; openIndex.draw(); },
  goSurah: (el) => { S.page = sura(+el.dataset.v).p[0]; peek = new Set(); closeSheet(); go('mushaf'); },
  goPage: (el) => { S.page = +el.dataset.v; peek = new Set(); closeSheet(); go('mushaf'); },
  goPageInput: () => { const v = +$('#pgi').value; if (v >= 1 && v <= 604) { S.page = v; peek = new Set(); closeSheet(); go('mushaf'); } else toast('من ١ إلى ٦٠٤'); },
  close: () => closeSheet(),
  cardTab: (el) => openAyah(card.s, card.a, el.dataset.v),
  book: (el) => { card.book = el.dataset.v; openAyah(card.s, card.a); },
  ayahNav: (el) => openAyah(card.s, card.a + +el.dataset.d),
  memo: (el) => { const k = el.dataset.k; if (S.mem[k]) delete S.mem[k]; else { S.mem[k] = Date.now(); touchDay(); } save(); Remote.pushUD(); openAyah(card.s, card.a); },
  saveRefl: (el) => { S.refl[el.dataset.k] = $('#refl').value; save(); Remote.pushUD(); toast('حُفظ تأمّلكِ'); },
  evalOpts: () => openEvalOpts(),
  rtype: (el) => { rc.type = +el.dataset.v; S.settings.rtype = rc.type; save(); if (curRoute() === 'mushaf') renderMushaf(); if (!$('#sheet').hidden && $('#evalSheet')) openEvalOpts(); },
  /* ورد اليوم: تفتح صفحته في المصحف، ثم تسمّع منها */
  useWird: () => { const w = wird(); S.page = ayahPage(w.s, w.from); peek = new Set(); closeDrawer(); closeSheet(); go('mushaf'); if (curRoute() === 'mushaf') renderMushaf(); },
  reviewTaj: () => reviewTaj(),
  rec: () => { if (rc.starting || rc.state === 'rec') return; startRec(); },
  /* من صفحة المصحف: تسميع آيات السورة الأولى في الصفحة الظاهرة */
  recPage: () => {
    const pp = pagePassage(S.page || 1);
    rc.s = pp.s; rc.from = pp.from; rc.to = pp.to; rc.state = 'idle'; rc.err = ''; rc.vp = null; rc.shown = null; rc.fit = null;
    rc.fromMushaf = true;
    /* الزر في صفحة المصحف يبدأ التسجيل مباشرة، والمتابعة تذهب حيث تقرأ، ولا يتوقف إلا بالضغط عليه */
    if (rc.starting || recorder?.state === 'recording') return;
    const mb = $('[data-act=recPage]'); if (mb) { mb.closest('.rf-mic')?.classList.add('arming'); mb.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2.5"/></svg>'; }
    history.replaceState(null, '', '#recite');
    startRec();
  },
  readyBack: () => { rc.state = 'idle'; if (rc.fromMushaf) { rc.fromMushaf = false; history.replaceState(null, '', '#mushaf'); renderMushaf(); } else renderRecite(); },
  /* الزر: نقرة توقف التسجيل، ونقرة أخرى تكمله من حيث وقف. والإرسال من «انتهى التسميع» */
  recStop: () => { if (Date.now() - rc.t0 < 1200 && !rc.paused) return; /* نقرة مزدوجة غير مقصودة لحظة البدء */ Fx.click(!!rc.paused); ACT.pause(); },
  finishRec: () => { if (!recorder) return; rc.reviewNow = true; stopRec(false); },
  /* إيقاف مؤقت ومتابعة: لا يُحسب وقت التوقف ولا يسمع المستمع شيئاً أثناءه */
  pause: () => {
    if (rc.state !== 'rec' || !recorder) return;
    if (!rc.paused) { try { recorder.pause(); } catch { return; } rc.paused = true; rc.pauseAt = Date.now(); clearInterval(recTimer); }
    else { try { recorder.resume(); } catch { return; } rc.t0 += Date.now() - rc.pauseAt; rc.paused = false; }
    renderRecite();
    if (!rc.paused) { tick(); try { navigator.wakeLock?.request('screen').then((w) => { rc.wake = w; }).catch(() => {}); } catch { /* */ } }
  },
  hint: () => {
    const ws = rangeWords(rc.s, rc.from, rc.to); if (rc.pos >= ws.length) { toast('أتممتِ المقطع كاملاً'); return; }
    const x = ws[rc.pos];
    rc.hints.push({ k: `${rc.s}:${x.a}:${x.i}`, w: x.w, t: Math.round((Date.now() - rc.t0) / 100) / 10 });
    rc.pos++; Follow.hint(); if (rc.vp) { rc.vp = null; Follow.view(0); } refreshPanel();
  },
  /* العين أثناء التسميع (طلب ليلى): نقرة تُظهر آيات الصفحة كاملة، ونقرة ثانية تمسح التسميع الجاري
     تلقائياً وتُخفي الآيات وتبدأ تسجيلاً جديداً من الصفحة نفسها */
  peek: () => {
    const live = recorder && recorder.state !== 'inactive' && (rc.state === 'rec' || rc.paused);
    if (rc.peek && live) {
      if (rc.resetting) return; rc.resetting = true;
      const pg = rc.shown || S.page || ayahPage(rc.s, Math.max(1, rc.from));
      rc.peek = false; stopRec(true);
      let n = 0; const go2 = () => {
        if (recorder && n++ < 40) return setTimeout(go2, 50);
        rc.resetting = false; S.page = pg; toast('مُسح التسميع السابق، ابدئي من جديد'); ACT.recPage();
      };
      go2(); return;
    }
    rc.peek = !rc.peek; if (rc.peek) rc.peeks = (rc.peeks || 0) + 1; renderRecite();
  },
  ayahDone: () => {
    const ws = rangeWords(rc.s, rc.from, rc.to); if (rc.pos >= ws.length) { toast('أتممتِ المقطع كاملاً'); return; }
    const a = ws[rc.pos].a, p0 = rc.pos; while (rc.pos < ws.length && ws[rc.pos].a === a) rc.pos++;
    Follow.hint(rc.pos - p0); if (rc.vp) { rc.vp = null; Follow.view(0); } refreshPanel();
  },
  seek: (el) => { const au = $('#gaud'); if (!au) return; au.currentTime = Math.max(0, +el.dataset.t - 4); au.play(); },
  recAgain: () => { if (rc.url) URL.revokeObjectURL(rc.url); rc.url = null; rc.blob = null; rc.state = 'idle'; rc.err = ''; go('mushaf'); },
  send: () => sendRec(),
  confirmSend: () => {
    const n = pracCount();
    openSheet(`<h3>اعتماد التسميع النهائي</h3>
      <p>هل تريدين اعتماد هذا التسميع وإرسال تقريره إلى المعلمة؟</p>
      <div class="card" style="padding:10px"><p class="small" style="margin:0">${TYPES[rc.type].l} · ${rangeLabel(rc.s, rc.from, rc.to)}<br>مدة التسميع: ${fmtDur(rc.dur || 0)}${rc.type === 0 ? '' : ` · التلميحات: ${AR(rc.hints.length)}`}${n ? `<br>محاولات التدريب قبله: ${AR(n)}` : ''}</p></div>
      <p class="small muted">بعد الاعتماد لا يمكن تعديل التسميع${CONFIG.telegramBot ? '، ويصل تنبيه للمعلمة في تيليجرام' : ''}.</p>
      <div class="grid2"><button class="btn ghost" data-act="close">ليس بعد</button><button class="btn" data-act="send">نعم، اعتمدي وأرسلي</button></div>`);
  },
  practice: () => {
    S.practice = (S.practice || []).slice(-49);
    S.practice.push({ k: pracKey(), type: rc.type, at: Date.now(), hints: rc.hints.length, dur: rc.dur || 0 });
    touchDay(); save();
    if (rc.url) URL.revokeObjectURL(rc.url); rc.url = null; rc.blob = null; rc.state = 'practiced'; renderRecite();
  },
  hTab: (el) => { hTab = el.dataset.v; renderHalaqa(); },
  newComp: () => { compDraft = null; openNewComp(); },
  compPer: (el) => { compDraft.period = el.dataset.v; compDraft.title = compDraft.title.replace(/(اليوم|الأسبوع|الشهر|السنة)$/, { day: 'اليوم', week: 'الأسبوع', month: 'الشهر', year: 'السنة' }[el.dataset.v]); openNewComp(); },
  saveComp: async () => {
    const d = compDraft, g = myGroup(); if (!d.title.trim()) { toast('اكتبي اسم المنافسة'); return; }
    if (!Object.values(d.crit).some(Boolean)) { toast('اختاري معياراً واحداً على الأقل'); return; }
    const all = members(g).map((m) => m.id), mem = d.members.length === all.length ? [] : d.members;
    if (all.length && !d.members.length) { toast('اختاري مشاركة واحدة على الأقل'); return; }
    let c = { id: newId(), gid: g.id, title: d.title.trim(), period: d.period, start: Date.now(), end: compEnd(d.period), members: mem, crit: d.crit };
    if (Remote.on) { try { c = await Remote.createComp(c); } catch { netErr(); return; } }
    S.comps = [c, ...(S.comps || [])]; save(); compDraft = null; closeSheet(); toast('بدأت المنافسة، بالتوفيق للجميع'); go('comps');
  },
  endComp: async (el) => {
    const c = (S.comps || []).find((x) => x.id === el.dataset.v); if (!c) return;
    if (Remote.on) { try { await Remote.endComp(c.id); } catch { netErr(); return; } }
    c.end = Date.now(); delete compBoards[c.id]; save(); toast('انتهت المنافسة'); renderHalaqa();
  },
  grade: (el) => { gr = null; openGrade(el.dataset.v, false); },
  mySub: (el) => { const x = S.subs.find((y) => y.id === el.dataset.v); if (!x?.grade) { toast('بانتظار تقييم المعلمة'); return; } gr = null; openGrade(x.id, true); },
  word: (el) => { const k = el.dataset.k; gr.words.has(k) ? gr.words.delete(k) : gr.words.add(k); el.classList.toggle('err'); },
  cnt: (el) => { const c = el.dataset.c, x = S.subs.find((y) => y.id === gr.id); gr.counts[c] = Math.max(0, (gr.counts[c] || 0) + +el.dataset.d); $('#c_' + c).textContent = AR(gr.counts[c]); updScore(x); },
  saveGrade: async () => {
    const x = S.subs.find((y) => y.id === gr.id);
    const grade = { score: scoreOf(x), counts: gr.counts, words: [...gr.words], rules: [...gr.rules], note: gr.note, at: Date.now() };
    if (Remote.on) { try { await Remote.grade(x.id, grade); } catch { netErr(); return; } }
    x.grade = grade; x.status = 'graded'; save(); closeSheet(); toast('اعتمدتِ التقييم'); renderHalaqa();
  },
  delGroup: () => {
    const g = myGroup(); if (!g) return;
    openSheet(`<h3>حذف حلقة «${esc(g.name)}»؟</h3><p class="muted">لا يمكن التراجع عن الحذف. ستخرج كل الحافظات من الحلقة ويتوقف رمزها <b>${esc(g.code || '')}</b>.</p>
      <div class="grid2"><button class="btn ghost" data-act="close">لا</button><button class="btn warn" data-act="delGroupYes">نعم، احذفيها</button></div>`);
  },
  delGroupYes: async (el) => {
    const g = myGroup(); if (!g) return; el.disabled = true;
    if (Remote.on) {
      try { await Remote.deleteGroup(g.id); }
      catch (e) { el.disabled = false; toast(e.message === 'policy' ? 'الحذف يحتاج تفعيلاً من إدارة مَثاني.' : 'تعذّر الحذف. حاولي مرة أخرى.'); return; }
      Remote.saveProfile({ group_id: null }).catch(() => {});
    }
    delete S.groups[g.id]; me().gid = null; save(); closeSheet(); toast('حُذفت الحلقة'); go('halaqa');
  },
  saveWird: async () => {
    const g = myGroup(), s = +$('#ws').value, max = sura(s).a.length;
    const f = Math.min(max, Math.max(1, +$('#wf').value || 1)), t = Math.min(max, Math.max(f, +$('#wt').value || f));
    const wirdV = { s, from: f, to: t }, q = $('#wq').value.trim();
    const rh = +($('#wh')?.value ?? g.remindHour ?? 17);
    if (Remote.on) { try { await Remote.saveGroup(g.id, { wird: wirdV, question: q, remind_hour: rh }); } catch { netErr(); return; } }
    g.wird = wirdV; g.question = q; g.remindHour = rh; save(); toast('حُفظ الورد'); renderHalaqa();
  },
  rpPeriod: (el) => { rpPeriod = +el.dataset.v; renderSub('reports'); },
  rpShare: async () => {
    const g = myGroup(); if (!g) return; const txt = gradesText(g);
    try { if (navigator.share) { await navigator.share({ text: txt }); return; } } catch (e) { if (e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(txt); toast('نُسخ التقرير'); } catch { openSheet(`<h3>انسخي التقرير</h3><textarea class="inp" readonly rows="12">${esc(txt)}</textarea><button class="btn block" style="margin-top:10px" data-act="close">تم</button>`); }
  },
  copy: async (el) => { try { await navigator.clipboard.writeText(el.dataset.v); toast('نُسخت الرسالة'); } catch { openSheet(`<h3>انسخي الرسالة</h3><textarea class="inp" readonly>${esc(el.dataset.v)}</textarea><button class="btn block" style="margin-top:10px" data-act="close">تم</button>`); } },
  tgLink: async (el) => {
    el.disabled = true; el.textContent = 'جاري فتح تيليجرام…';
    try { const t = await Remote.tgToken(); if (!t) throw 0; tgState.at = 0; location.href = `https://t.me/${CONFIG.telegramBot}?start=${t}`; }
    catch { netErr(); }
    setTimeout(() => { el.disabled = false; el.textContent = 'ربط تيليجرام'; }, 2500);
  },
  savePhone: async () => {
    const v = $('#pphone').value.trim(), ph = normPhone(v);
    if (ph === null) { toast('رقم الجوال غير صحيح. اكتبيه هكذا: 05xxxxxxxx'); return; }
    if (Remote.on) { try { await Remote.savePhone(ph); } catch { netErr(); return; } }
    S.phone = ph; save(); toast(ph ? 'حُفظ رقم الجوال' : 'حُذف رقم الجوال');
  },
  saveName: async () => { const v = $('#pname').value.trim(); if (!v) return; if (Remote.on) { try { await Remote.saveProfile({ name: v }); } catch { netErr(); return; } } S.profile.name = v; save(); toast('حُفظ الاسم'); },
  role: (el) => {
    const r = el.dataset.v;
    if (r === 'teacher' && !myGroup()) { ACT.becomeTeacher(); return; }
    S.profile.role = r; const g = myGroup();
    if (r === 'student' && g && !g.members.some((m) => m.id === me().id)) g.members.push({ id: me().id, name: me().name });
    save(); toast(r === 'teacher' ? 'انتقلتِ إلى واجهة المعلمة' : 'انتقلتِ إلى واجهة الحافظة'); renderSettings();
  },
  reset: () => {
    const msg = !Remote.on ? '<b>متأكدة؟</b> سيُحذف كل ما في هذا الجهاز: الاسم والحلقة والتسميعات.'
      : Remote.hasLogin ? '<b>تخرجين من الحساب؟</b> تبقى تسميعاتكِ وحفظكِ محفوظة، وترجعين إليها برقم جوالكِ ورمزكِ السري.'
      : '<b>انتبهي:</b> لم تحفظي رمز الدخول، فلن تستطيعي الرجوع إلى هذا الحساب بعد الخروج.';
    $('#resetBox').innerHTML = `<div class="card" style="margin-top:10px;border-color:var(--bad)"><p>${msg}</p><div class="grid2"><button class="btn ghost" data-act="resetNo">لا</button><button class="btn warn" data-act="resetYes">${Remote.on ? 'اخرجي' : 'امسحي'}</button></div></div>`;
  },
  tgRecs: (el) => { S.settings.tgRecs = el.dataset.v === '1'; save(); renderSettings(); },
  vib: (el) => { S.settings.vib = +el.dataset.v; save(); Fx.haptic(); renderSettings(); },
  errSnd: (el) => { S.settings.errSnd = el.dataset.v === '1'; save(); if (S.settings.errSnd) { Fx.unlock(); Fx.beep(); } renderSettings(); },
  resetNo: () => { $('#resetBox').innerHTML = ''; },
  resetYes: async () => { const keepLook = S.settings; if (!Remote.on || !Remote.hasLogin) for (const x of S.subs) await AudioStore.del(x.id); const keepRecs = Remote.on && Remote.hasLogin ? S.recs : null; S = fresh(); S.settings = keepLook; if (keepRecs) S.recs = keepRecs; save(); if (Remote.on) { LS.set('auth', null); Remote.auth = null; } applyLook(); onb = { step: 1, name: '', phone: '', role: 'student', err: '' }; location.hash = ''; route(); }
};
const BUSY = new Set();
document.addEventListener('click', (e) => {
  /* بعد الضغط المطوّل لا تُحسب النقرة، والنقر خارج قائمة الآية يغلقها */
  if (Date.now() - lpFired < 700 && !e.target.closest('#amenu')) { e.preventDefault(); return; }
  if ($('#amenu') && !e.target.closest('#amenu')) { e.preventDefault(); closeAyahMenu(); return; }
  const el = e.target.closest('[data-act]');
  if (el) {
    if (el.disabled) return; e.preventDefault();
    /* منع الضغط المكرر: الأمر الذي ما زال يعمل (مثل إنشاء الحلقة) لا يُنفَّذ مرة ثانية حتى ينتهي */
    const a = el.dataset.act; if (BUSY.has(a)) return;
    const r = ACT[a]?.(el, e);
    if (r && typeof r.then === 'function') { BUSY.add(a); el.classList.add('busy'); el.setAttribute('aria-busy', 'true'); r.finally(() => { BUSY.delete(a); el.classList.remove('busy'); el.removeAttribute('aria-busy'); }); }
    return;
  }
  if (e.target.id === 'sheet') closeSheet();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeSheet(); closeDrawer(); }
  if ((rc.state === 'rec' || rc.state === 'ready') && location.hash === '#recite') { if (e.key === 'ArrowLeft') recTurn(1); if (e.key === 'ArrowRight') recTurn(-1); return; }
  if (location.hash === '#mushaf' && $('#sheet').hidden && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) {
    if (e.key === 'ArrowLeft') turnPage(1); if (e.key === 'ArrowRight') turnPage(-1);
  }
});
$('#btnMenu').addEventListener('click', () => ($('#drawer').hidden ? openDrawer() : closeDrawer()));
$('#drawerBg').addEventListener('click', closeDrawer);
$('#drawer').addEventListener('click', (e) => { const a = e.target.closest('a[href^="#"]'); if (a && a.getAttribute('href') === location.hash) closeDrawer(); else if (e.target.closest('[data-act]') && !e.target.closest('[data-act="drawerClose"],[data-act="tgLink"],[data-act="index"]')) setTimeout(renderDrawer, 0); }, true);
window.addEventListener('hashchange', () => {
  /* أثناء التسجيل: زر الرجوع أو أي تنقل لا يُضيع التسجيل، يبقى مستمراً حتى تضغط ■ */
  if (rc.state === 'rec' && recorder && recorder.state !== 'inactive') { if (location.hash !== '#recite') { history.replaceState(null, '', '#recite'); toast('التسجيل مستمر. اضغطي ■ لإنهائه.'); } return; }
  if (rc.state === 'ready' && location.hash !== '#recite') { rc.state = 'idle'; rc.fromMushaf = false; }
  closeDrawer(); route();
});

/* ---------- دروس الحلقة (٢١ ديسمبر) ----------
   كل معلمة (الأساسية أو معلمة مادة دخلت برمز المعلمات) ترفع دروسها في خانة مادتها.
   لكل مادة مسار: الدرس التالي لا ينفتح إلا بعد سماع ٩٠٪ من الدرس والنجاح في أسئلته (إن وُجدت).
   الدروس والملفات خاصة بأعضاء الحلقة (سياسات Supabase في supabase/lessons.sql). */
const SUBJECTS = ['تجويد', 'تفسير', 'تلاوة', 'تدبّر', 'حفظ'];
const LSN_MAX = 50 * 1024 * 1024;
let L = { gid: null, lessons: [], prog: {}, teachers: [], members: [], at: 0, subj: null, err: '' };
const isStaff = () => me()?.role === 'teacher' && !!myGroup();
const mySubj = () => me()?.subj || null;
const mmss = (t) => { t = Math.max(0, Math.round(t || 0)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60; return AR((h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0')); };
const ytId = (u) => { const m = String(u || '').match(/(?:youtu\.be\/|v=|embed\/|shorts\/|live\/)([\w-]{11})/); return m ? m[1] : null; };

Object.assign(Remote, {
  async lessonsPull(gid) {
    const [ls, gt] = await Promise.all([
      this.q(`dn_lessons?group_id=eq.${gid}&select=*&order=seq.asc,created_at.asc`),
      this.q(`dn_group_teachers?group_id=eq.${gid}&select=user_id,subject,name`).catch(() => []),
    ]);
    const prog = await this.q(isStaff() ? `dn_lesson_progress?group_id=eq.${gid}&select=*` : `dn_lesson_progress?user_id=eq.${this.uid}&select=*`);
    return { ls, gt, prog };
  },
  async lessonMembers(gid) { return await this.q('rpc/dn_group_members', 'POST', { p_group: gid }); },
  async staffCode(gid) { return await this.q('rpc/dn_staff_code', 'POST', { p_group: gid }); },
  async joinStaff(code, subject, name) { return await this.q('rpc/dn_join_staff', 'POST', { p_code: code, p_subject: subject, p_name: name }); },
  async lessonUpload(path, blob) {
    await this.session();
    const r = await this.raw(`/storage/v1/object/dn-lessons/${path}`, 'POST', blob, false, { 'Content-Type': blob.type || 'audio/mp4', 'x-upsert': 'true' });
    if (!r.ok) throw new Error('upload ' + r.status + ' ' + (await r.text()));
  },
  async lessonUrl(path) {
    await this.session();
    const r = await this.raw(`/storage/v1/object/sign/dn-lessons/${path}`, 'POST', { expiresIn: 4 * 3600 });
    if (!r.ok) return null;
    const j = await r.json(); return CONFIG.supabaseUrl + '/storage/v1' + (j.signedURL || j.signedUrl);
  },
  async lessonSave(row, quiz) {
    const [x] = await this.q('dn_lessons', 'POST', row);
    if (quiz && quiz.length) await this.q('dn_lesson_quiz?on_conflict=lesson_id', 'POST', { lesson_id: x.id, group_id: x.group_id, items: quiz }, 'resolution=merge-duplicates,return=minimal');
    return x;
  },
  async lessonDelete(l) {
    if (l.audio_path) await this.raw(`/storage/v1/object/dn-lessons/${l.audio_path}`, 'DELETE').catch(() => {});
    await this.q(`dn_lessons?id=eq.${l.id}`, 'DELETE', undefined, 'return=minimal');
  },
  async lessonQuestions(id) { return await this.q('rpc/dn_lesson_questions', 'POST', { p_lesson: id }); },
  async lessonQuiz(id) { const [z] = await this.q(`dn_lesson_quiz?lesson_id=eq.${id}&select=items`); return z?.items || []; },
  async submitQuiz(id, answers) { return await this.q('rpc/dn_submit_quiz', 'POST', { p_lesson: id, p_answers: answers }); },
  async quizStats(id) { return await this.q('rpc/dn_quiz_stats', 'POST', { p_lesson: id }); },
  async progSave(row) { await this.q('dn_lesson_progress?on_conflict=lesson_id,user_id', 'POST', { ...row, updated_at: new Date().toISOString() }, 'resolution=merge-duplicates,return=minimal'); },
});

async function lessonsLoad(force) {
  const g = myGroup(); if (!g || !Remote.on) return;
  if (!force && L.gid === g.id && Date.now() - L.at < 20000) return;
  const { ls, gt, prog } = await Remote.lessonsPull(g.id);
  L.gid = g.id; L.lessons = ls; L.teachers = gt; L.at = Date.now();
  L.prog = {}; prog.forEach((p) => { (L.prog[p.lesson_id] = L.prog[p.lesson_id] || {})[p.user_id] = p; });
  if (isStaff()) L.members = await Remote.lessonMembers(g.id).catch(() => []);
}
const myProg = (id) => L.prog[id]?.[Remote.uid] || null;
const lsnDone = (l, p = myProg(l.id)) => !!p && (p.unlocked || (p.listened && (!l.qcount || p.passed)));
const subjects = () => {
  const set = new Set(L.lessons.map((l) => l.subject));
  L.teachers.forEach((t) => set.add(t.subject));
  if (mySubj()) set.add(mySubj());
  return [...set];
};
const subjLessons = (sj) => L.lessons.filter((l) => l.subject === sj).sort((a, b) => a.seq - b.seq || Date.parse(a.created_at) - Date.parse(b.created_at));
/* حالة كل درس للحافظة: done / now / locked / open */
function pathStates(list) {
  let gate = true; // هل الدرس التالي في السلسلة متاح؟
  return list.map((l) => {
    const p = myProg(l.id), done = lsnDone(l, p);
    if (l.open) return { l, p, st: done ? 'done' : 'open' };
    const st = done ? 'done' : (gate || p?.unlocked) ? 'now' : 'locked';
    if (!done) gate = false;
    return { l, p, st };
  });
}
const canEditLesson = (l) => l.author_id === Remote.uid || isTeacher();

/* الشاشة الرئيسية للدروس */
async function renderLessons() {
  const g = myGroup();
  if (!g) { go('halaqa'); return; }
  if (!Remote.on) { view('<h1>دروس الحلقة</h1><div class="empty">الدروس تحتاج اتصالاً بالإنترنت.</div>'); return; }
  if (L.gid !== g.id) view('<h1>دروس الحلقة</h1><div class="empty">يُحمَّل…</div>');
  try { await lessonsLoad(); } catch (e) {
    view(`<h1>دروس الحلقة</h1><div class="empty">${/dn_lessons|relation|schema/i.test(String(e.message)) ? 'قسم الدروس لم يُفعَّل بعد في قاعدة البيانات.' : 'تعذّر التحميل. تأكدي من الاتصال وحاولي مرة أخرى.'}</div>`);
    return;
  }
  if (curRoute() !== 'lessons') return;
  const subs = subjects(), staff = isStaff();
  if (!L.subj || !subs.includes(L.subj)) L.subj = mySubj() && subs.includes(mySubj()) ? mySubj() : subs[0] || null;
  const list = L.subj ? subjLessons(L.subj) : [];
  const states = staff ? list.map((l) => ({ l, st: 'staff' })) : pathStates(list);
  const teacherOf = (sj) => L.teachers.filter((t) => t.subject === sj).map((t) => t.name).filter(Boolean).join('، ');
  const nM = L.members.length;
  const stIcon = { done: '✓', now: '▶', locked: '🔒', open: '◆', staff: '' };
  const stLbl = { done: 'تمّ', now: 'عليكِ الدور', locked: 'يُفتح بعد ما قبله', open: 'مفتوح', staff: '' };
  const rows = states.map(({ l, st }, i) => {
    let side = '';
    if (staff) {
      const ps = Object.values(L.prog[l.id] || {});
      const heard = ps.filter((p) => p.listened || p.unlocked).length, passed = ps.filter((p) => lsnDone(l, p)).length;
      side = `<br><span class="small" style="color:var(--pri)">سمعته ${AR(heard)} من ${AR(nM)}${l.qcount ? ` · نجحت ${AR(passed)}` : ''}</span>`;
    } else side = `<span class="small muted">${stLbl[st]}</span>`;
    return `<button class="lsn-st ${st}" data-act="lsnOpen" data-id="${l.id}" ${st === 'locked' ? 'aria-disabled="true"' : ''}>
      <i class="lsn-dot">${staff ? AR(i + 1) : stIcon[st]}</i>
      <span class="grow"><b>${esc(l.title)}</b><br><span class="small muted">${l.kind === 'video' ? 'فيديو' : 'صوت'}${l.duration_sec ? ' · ' + mmss(l.duration_sec) : ''}${l.qcount ? ` · ${AR(l.qcount)} أسئلة` : ''} · ${esc(l.author_name)}</span>${staff ? side : ''}</span>${staff ? '' : side}</button>`;
  }).join('');
  view(`<h1>دروس الحلقة</h1><p class="muted">${esc(g.name)}${mySubj() ? ' · أنتِ معلمة ' + esc(mySubj()) : ''}</p>
    ${subs.length > 1 ? `<div class="seg lsn-tabs" role="tablist">${subs.map((sj) => `<button class="${sj === L.subj ? 'on' : ''}" data-act="lsnSubj" data-v="${esc(sj)}">${esc(sj)}</button>`).join('')}</div>` : ''}
    ${L.subj && teacherOf(L.subj) ? `<p class="small muted">معلمة ${esc(L.subj)}: ${esc(teacherOf(L.subj))}</p>` : ''}
    ${staff ? `<button class="btn block" data-act="lsnNew">＋ درس جديد${L.subj ? ' في ' + esc(L.subj) : ''}</button>` : ''}
    <div class="lsn-path">${rows || `<div class="empty">${staff ? 'لا دروس بعد. ابدئي بأول درس.' : 'لا دروس في هذه المادة بعد.'}</div>`}</div>
    ${isTeacher() ? `<section class="card"><h3>معلمات المواد</h3><p class="small muted">شاركي «رمز المعلمات» مع معلمة التجويد أو التفسير أو غيرها، فتدخل به وترفع دروس مادتها. هذا الرمز للمعلمات فقط، غير رمز الحافظات.</p>
      <button class="btn ghost block" data-act="lsnStaffCode">إظهار رمز المعلمات</button>
      ${L.teachers.length ? `<div class="list" style="margin-top:8px">${L.teachers.map((t) => `<div class="item"><span class="grow">${esc(t.name || '—')}</span><span class="small muted">${esc(t.subject)}</span></div>`).join('')}</div>` : ''}</section>` : ''}`);
}

/* صفحة الدرس */
let LP = null; // { l, url, heard:Set, dur, last, saveT, quiz, yt }
const heardKey = (id) => 'lh_' + id;
async function openLesson(id) {
  const l = L.lessons.find((x) => x.id === id); if (!l) return;
  if (!isStaff()) {
    const all = pathStates(subjLessons(l.subject)), me1 = all.find((x) => x.l.id === id);
    if (me1?.st === 'locked') { toast('هذا الدرس يُفتح بعد إتمام الدرس الذي قبله'); return; }
  }
  stopLesson();
  const arr = LS.get(heardKey(id), []);
  LP = { l, heard: new Set(arr), dur: l.duration_sec || 0, last: -1, quiz: null };
  go('lesson');
}
function stopLesson() {
  if (!LP) return;
  const a = $('#lsnAudio'); if (a) { try { a.pause(); } catch { /* */ } }
  if (LP.ytT) clearInterval(LP.ytT);
  flushLesson(true);
}
function heardPct() { return LP && LP.dur ? Math.min(100, Math.round((LP.heard.size / Math.max(1, Math.floor(LP.dur))) * 100)) : 0; }
function markHeard(t) {
  if (!LP) return;
  const s = Math.floor(t);
  if (LP.last >= 0 && s - LP.last >= 0 && s - LP.last <= 2) for (let k = LP.last; k <= s; k++) LP.heard.add(k);
  LP.last = s;
  const pct = heardPct(), bar = $('#lsnHeard'); if (bar) { bar.style.width = pct + '%'; $('#lsnHeardT').textContent = `سمعتِ ${AR(pct)}٪`; }
  if (pct >= 90 && !LP.listenedNow) { LP.listenedNow = true; flushLesson(true); renderLessonFoot(); }
  clearTimeout(LP.saveT); LP.saveT = setTimeout(() => flushLesson(false), 8000);
}
function flushLesson(now) {
  if (!LP || isStaff()) return;
  const id = LP.l.id, a = $('#lsnAudio'), pos = a ? Math.floor(a.currentTime || 0) : (LP.pos || 0);
  LS.set(heardKey(id), [...LP.heard]);
  const p = myProg(id) || {}, listened = p.listened || heardPct() >= 90;
  const row = { lesson_id: id, user_id: Remote.uid, group_id: LP.l.group_id, pos, heard: Math.max(p.heard || 0, LP.heard.size), listened };
  (L.prog[id] = L.prog[id] || {})[Remote.uid] = { ...p, ...row };
  Remote.progSave(row).catch(() => {});
}
async function renderLesson() {
  if (!LP) { go('lessons'); return; }
  const l = LP.l, staff = isStaff(), p = myProg(l.id);
  const ayat = (l.ayat || []).map((r) => `<button class="chip" data-act="lsnAyat" data-s="${r.s}" data-a="${r.from}">${rangeLabel(r.s, r.from, r.to)}</button>`).join('');
  const media = l.kind === 'video'
    ? `<div class="lsn-video"><div id="lsnYt"></div></div>`
    : `<div class="lsn-player"><audio id="lsnAudio" preload="metadata" playsinline></audio>
        <div class="row" style="gap:10px;align-items:center"><button class="mic-fab sm" data-act="lsnPlay" id="lsnPlayB" aria-label="تشغيل">▶</button>
        <div class="grow"><input type="range" id="lsnSeek" min="0" max="${Math.max(1, l.duration_sec)}" value="${p?.pos || 0}" step="1" aria-label="موضع الدرس"><div class="row between small muted"><span id="lsnCur">${mmss(p?.pos || 0)}</span><span id="lsnDur">${mmss(l.duration_sec)}</span></div></div></div>
        <div class="seg lsn-speed">${[1, 1.25, 1.5, 2].map((v) => `<button class="${v === (S.lsnRate || 1) ? 'on' : ''}" data-act="lsnRate" data-v="${v}">×${AR(v)}</button>`).join('')}</div></div>`;
  view(`<button class="btn ghost sm" data-act="lsnBack">‹ الدروس</button>
    <h1 style="margin-top:8px">${esc(l.title)}</h1><p class="muted">${esc(l.subject)} · ${esc(l.author_name)}</p>
    ${l.note ? `<p>${esc(l.note).replace(/\n/g, '<br>')}</p>` : ''}
    ${ayat ? `<div class="chips">${ayat}</div>` : ''}
    ${media}
    ${staff ? '' : `<div class="lsn-heard"><i id="lsnHeard" style="width:${heardPct()}%"></i></div><p class="small muted" id="lsnHeardT">سمعتِ ${AR(heardPct())}٪</p>`}
    <div id="lsnFoot"></div>`);
  renderLessonFoot();
  if (l.kind === 'video') return mountYt(l);
  const a = $('#lsnAudio');
  const url = await Remote.lessonUrl(l.audio_path);
  if (!url || !LP || LP.l.id !== l.id) { if (!url) toast('تعذّر تحميل الدرس'); return; }
  a.src = url; a.playbackRate = S.lsnRate || 1;
  a.addEventListener('loadedmetadata', () => {
    if (isFinite(a.duration) && a.duration > 0) { LP.dur = a.duration; $('#lsnSeek').max = Math.floor(a.duration); $('#lsnDur').textContent = mmss(a.duration); }
    if (p?.pos && p.pos < (LP.dur - 3)) a.currentTime = p.pos;
  });
  a.addEventListener('timeupdate', () => { if (!a.paused) markHeard(a.currentTime); $('#lsnSeek').value = Math.floor(a.currentTime); $('#lsnCur').textContent = mmss(a.currentTime); });
  a.addEventListener('seeking', () => { LP.last = -1; });
  a.addEventListener('play', () => { $('#lsnPlayB').textContent = '❚❚'; LP.last = Math.floor(a.currentTime); });
  a.addEventListener('pause', () => { $('#lsnPlayB').textContent = '▶'; flushLesson(true); });
  a.addEventListener('ended', () => flushLesson(true));
  $('#lsnSeek').addEventListener('input', (e) => { a.currentTime = +e.target.value; });
}
function mountYt(l) {
  const id = ytId(l.video_url); if (!id) { $('#lsnYt').innerHTML = '<div class="empty">رابط الفيديو غير صالح.</div>'; return; }
  const make = () => {
    LP.yt = new YT.Player('lsnYt', { videoId: id, playerVars: { rel: 0, modestbranding: 1, playsinline: 1 }, host: 'https://www.youtube-nocookie.com',
      events: { onReady: (e) => { const d = e.target.getDuration(); if (d) LP.dur = d; const p = myProg(l.id); if (p?.pos) e.target.seekTo(p.pos, true); },
        onStateChange: (e) => { if (e.data === 2 || e.data === 0) flushLesson(true); } } });
    LP.ytT = setInterval(() => { try { if (LP?.yt?.getPlayerState?.() === 1) { LP.pos = LP.yt.getCurrentTime(); markHeard(LP.pos); } } catch { /* */ } }, 1000);
  };
  if (window.YT?.Player) make();
  else { window.onYouTubeIframeAPIReady = make; if (!$('#ytapi')) { const s = document.createElement('script'); s.id = 'ytapi'; s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s); } }
}
function renderLessonFoot() {
  const f = $('#lsnFoot'); if (!f || !LP) return;
  const l = LP.l, p = myProg(l.id);
  if (isStaff()) {
    f.innerHTML = `<div class="row" style="gap:8px;margin-top:14px"><button class="btn block" data-act="lsnBoard">من سمعت ومن نجحت</button>${canEditLesson(l) ? '<button class="btn ghost" data-act="lsnDel">حذف</button>' : ''}</div>`;
    return;
  }
  const listened = p?.listened || heardPct() >= 90;
  if (lsnDone(l, p)) { f.innerHTML = `<section class="card pri" style="margin-top:14px"><b>✓ أتممتِ هذا الدرس</b>${l.qcount && p?.score != null ? `<p class="small" style="margin:4px 0 0">أجبتِ ${AR(p.score)} من ${AR(l.qcount)}</p>` : ''}${nextLessonBtn(l)}</section>`; return; }
  if (!listened) { f.innerHTML = `<p class="small muted" style="margin-top:12px">${l.qcount ? 'تظهر أسئلة الدرس بعد سماع ٩٠٪ منه.' : 'يُفتح الدرس التالي بعد سماع ٩٠٪ من هذا الدرس.'}</p>`; return; }
  if (!l.qcount) { f.innerHTML = `<section class="card pri" style="margin-top:14px"><b>✓ أتممتِ هذا الدرس</b>${nextLessonBtn(l)}</section>`; return; }
  f.innerHTML = `<button class="btn block" style="margin-top:14px" data-act="lsnQuiz">أجيبي عن أسئلة الدرس (${AR(l.qcount)})</button>`;
}
function nextLessonBtn(l) {
  const list = pathStates(subjLessons(l.subject)), i = list.findIndex((x) => x.l.id === l.id), nx = list.slice(i + 1).find((x) => x.st !== 'done');
  return nx && nx.st !== 'locked' ? `<button class="btn block" style="margin-top:10px" data-act="lsnOpen" data-id="${nx.l.id}">الدرس التالي: ${esc(nx.l.title)} ‹</button>` : '';
}
async function openQuiz() {
  const l = LP.l;
  let qs; try { qs = await Remote.lessonQuestions(l.id); } catch { netErr(); return; }
  LP.quiz = { qs, ans: qs.map(() => -1) };
  drawQuiz();
}
function drawQuiz(res) {
  const { qs, ans } = LP.quiz;
  openSheet(`<h2>أسئلة الدرس</h2><p class="small muted">تحتاجين ${AR(Math.max(1, Math.ceil(qs.length * 2 / 3)))} إجابات صحيحة من ${AR(qs.length)} ليُفتح الدرس التالي.</p>
    ${qs.map((q, i) => `<div class="card lsn-q ${res && res.wrong.includes(i) ? 'bad' : ''}"><b>${AR(i + 1)}. ${esc(q.q)}</b>
      <div class="lsn-opts">${q.o.map((o, j) => `<button class="${ans[i] === j ? 'on' : ''}" data-act="lsnAns" data-i="${i}" data-j="${j}">${esc(o)}</button>`).join('')}</div>
      ${res && res.wrong.includes(i) && q.at != null ? `<button class="btn ghost sm" data-act="lsnSeekTo" data-t="${q.at}">اسمعي الشرح عند ${mmss(q.at)}</button>` : ''}</div>`).join('')}
    ${res ? `<p style="color:var(--bad)">أصبتِ ${AR(res.ok)} من ${AR(res.n)}. راجعي الأسئلة المظللة وحاولي مرة أخرى.</p>` : ''}
    <button class="btn block" data-act="lsnSubmit">أرسلي الإجابات</button><button class="btn ghost block" data-act="close">لاحقاً</button>`);
}
async function submitQuiz(el) {
  const { ans } = LP.quiz; if (ans.some((x) => x < 0)) { toast('أجيبي عن كل الأسئلة'); return; }
  el.disabled = true;
  let r; try { r = await Remote.submitQuiz(LP.l.id, ans); } catch { el.disabled = false; netErr(); return; }
  const id = LP.l.id, p = myProg(id) || {};
  (L.prog[id] = L.prog[id] || {})[Remote.uid] = { ...p, passed: p.passed || r.pass, score: Math.max(p.score || 0, r.ok), attempts: (p.attempts || 0) + 1, answers: ans };
  if (r.pass) { closeSheet(); toast('أحسنتِ! انفتح الدرس التالي'); renderLessonFoot(); return; }
  drawQuiz(r);
}

/* لوحة المعلمة للدرس */
async function openBoard() {
  const l = LP.l;
  let stats = []; if (l.qcount) stats = await Remote.quizStats(l.id).catch(() => []);
  let qs = []; if (l.qcount) qs = await Remote.lessonQuiz(l.id).catch(() => []);
  await lessonsLoad(true).catch(() => {});
  const ps = L.prog[l.id] || {};
  const rows = L.members.map((m) => {
    const p = ps[m.id], pct = p && LP.dur ? Math.min(100, Math.round((p.heard / LP.dur) * 100)) : 0;
    const st = !p ? 'لم تبدأ' : lsnDone(l, p) ? (l.qcount && p.score != null ? `✓ نجحت (${AR(p.score)}/${AR(l.qcount)})` : '✓ أتمّت') : p.listened ? (l.qcount ? `سمعت · محاولات ${AR(p.attempts || 0)}` : 'سمعت') : `تسمع ${AR(pct)}٪`;
    return `<div class="item"><span class="grow">${esc(m.name)}</span><span class="small muted">${st}</span>${!lsnDone(l, p) && !l.open ? `<button class="btn ghost sm" data-act="lsnUnlock" data-u="${m.id}">افتحي لها</button>` : ''}</div>`;
  }).join('');
  openSheet(`<h2>${esc(l.title)}</h2>
    <div class="list">${rows || '<div class="empty">لا حافظات في الحلقة بعد.</div>'}</div>
    ${stats.length ? `<h3>صحة الإجابات</h3>${stats.map((s) => `<div class="item"><span class="grow small">${AR(s.i + 1)}. ${esc(qs[s.i]?.q || '')}</span><span class="small ${s.total && s.right / s.total < 0.5 ? 'bad' : 'muted'}">${AR(s.right)}/${AR(s.total)}</span></div>`).join('')}<p class="small muted">السؤال الذي يخطئ فيه أكثر من النصف يحتاج غالباً إعادة شرح.</p>` : ''}
    <button class="btn ghost block" data-act="close">إغلاق</button>`);
}

/* إنشاء درس */
let LN = null; // { subj, kind:'rec'|'file'|'video', blob, dur, rec, t0, quiz:[] }
function newLesson() {
  LN = { subj: mySubj() || L.subj || SUBJECTS[0], kind: 'rec', blob: null, dur: 0, quiz: [], open: false, ayat: null };
  drawNewLesson();
}
function drawNewLesson() {
  const n = LN, fixed = !!mySubj(), keepY = $('#sheet .panel')?.scrollTop || 0;
  const src = n.kind === 'rec'
    ? `<div class="lsn-rec">${n.rec ? `<button class="mic-fab rec" data-act="lsnRecStop" aria-label="إيقاف">■</button><b id="lsnRecT">${mmss((Date.now() - n.t0) / 1000)}</b>` : n.blob ? `<audio controls src="${n.url}" style="width:100%"></audio><button class="btn ghost sm" data-act="lsnRecStart">إعادة التسجيل</button>` : '<button class="mic-fab" data-act="lsnRecStart" aria-label="ابدئي التسجيل">●</button><span class="small muted">اضغطي وابدئي الشرح</span>'}</div>`
    : n.kind === 'file' ? `<input type="file" id="lsnFile" accept="audio/*" class="inp">${n.blob ? `<p class="small muted">${esc(n.fname)} · ${AR((n.blob.size / 1048576).toFixed(1))} ميجا</p>` : ''}<p class="small muted">الحد ٥٠ ميجا للملف.</p>`
    : `<input id="lsnVid" class="inp" dir="ltr" placeholder="https://youtu.be/..." value="${esc(n.video || '')}"><p class="small muted">ارفعي الفيديو على يوتيوب «غير مدرج» وألصقي رابطه. يظهر داخل التطبيق لأعضاء الحلقة فقط، لكن من يملك الرابط يستطيع فتحه.</p>`;
  const surOpts = (v) => Q.surahs.map((s) => `<option value="${s.n}" ${s.n === v ? 'selected' : ''}>${s.n}. ${esc(s.name)}</option>`).join('');
  openSheet(`<h2>درس جديد</h2>
    <label class="lbl">المادة</label>
    ${fixed ? `<p><b>${esc(n.subj)}</b></p>` : `<div class="seg wrap">${[...new Set([...SUBJECTS, ...subjects()])].map((sj) => `<button class="${sj === n.subj ? 'on' : ''}" data-act="lnSubj" data-v="${esc(sj)}">${esc(sj)}</button>`).join('')}</div>`}
    <label class="lbl" for="lnTitle">عنوان الدرس</label><input id="lnTitle" class="inp" value="${esc(n.title || '')}" placeholder="مثلاً: أحكام النون الساكنة والتنوين">
    <label class="lbl" for="lnNote">ملاحظة للحافظات <span class="small muted">(اختياري)</span></label><textarea id="lnNote" class="inp" rows="2">${esc(n.note || '')}</textarea>
    <label class="lbl">الدرس</label>
    <div class="seg"><button class="${n.kind === 'rec' ? 'on' : ''}" data-act="lnKind" data-v="rec">سجّلي الآن</button><button class="${n.kind === 'file' ? 'on' : ''}" data-act="lnKind" data-v="file">ملف صوتي</button><button class="${n.kind === 'video' ? 'on' : ''}" data-act="lnKind" data-v="video">فيديو</button></div>
    ${src}
    <label class="lbl">آيات الدرس <span class="small muted">(اختياري: يظهر الدرس عند الضغط المطوّل على هذه الآيات في المصحف)</span></label>
    ${n.ayat ? `<div class="row" style="gap:6px;flex-wrap:wrap"><select id="lnS" class="inp" style="flex:2">${surOpts(n.ayat.s)}</select><input id="lnF" class="inp" type="number" min="1" value="${n.ayat.from}" style="flex:1" aria-label="من آية"><input id="lnT" class="inp" type="number" min="1" value="${n.ayat.to}" style="flex:1" aria-label="إلى آية"></div><button class="btn ghost sm" data-act="lnAyatOff">بلا آيات</button>` : '<button class="btn ghost sm" data-act="lnAyatOn">＋ اربطي الدرس بآيات</button>'}
    <label class="lbl">أسئلة الفهم <span class="small muted">(اختياري، حتى ٥ أسئلة؛ تنجح الحافظة بإجابة ثلثيها)</span></label>
    <div id="lnQs">${n.quiz.map((q, i) => quizEditor(q, i)).join('')}</div>
    ${n.quiz.length < 5 ? '<button class="btn ghost sm" data-act="lnQAdd">＋ سؤال</button>' : ''}
    <button class="toggle ${n.open ? 'on' : ''}" data-act="lnOpen" style="margin-top:12px">${n.open ? '✓ ' : ''}درس مفتوح للكل (لا يشترط ما قبله ولا يوقف ما بعده)</button>
    <p class="small" id="lnErr" style="color:var(--bad)"></p>
    <button class="btn block" data-act="lnSave">انشري الدرس</button><button class="btn ghost block" data-act="lnCancel">إلغاء</button>`);
  const pn = $('#sheet .panel'); if (pn) pn.scrollTop = keepY;
  const f = $('#lsnFile'); if (f) f.addEventListener('change', () => pickLessonFile(f.files[0]));
  if (n.rec) { clearInterval(n.tick); n.tick = setInterval(() => { const t = $('#lsnRecT'); if (t && LN?.rec) t.textContent = mmss((Date.now() - LN.t0) / 1000); else clearInterval(n.tick); }, 500); }
}
function quizEditor(q, i) {
  return `<div class="card lsn-qe" data-i="${i}"><div class="row between"><b>سؤال ${AR(i + 1)}</b><button class="icon-btn" data-act="lnQDel" data-i="${i}" aria-label="حذف السؤال">✕</button></div>
    <input class="inp lnQ" value="${esc(q.q)}" placeholder="نص السؤال">
    ${q.o.map((o, j) => `<div class="lsn-orow"><button class="radio ${q.a === j ? 'on' : ''}" data-act="lnQA" data-i="${i}" data-j="${j}" aria-label="الإجابة الصحيحة">${q.a === j ? '✓' : ''}</button><input class="inp lnO" data-j="${j}" value="${esc(o)}" placeholder="خيار ${AR(j + 1)}"></div>`).join('')}
    <div class="row" style="gap:6px;margin-top:6px;align-items:center"><span class="small muted">الشرح عند الدقيقة</span><input class="inp lnAt" inputmode="numeric" style="width:90px" placeholder="٢:٣٠" value="${q.at != null ? Math.floor(q.at / 60) + ':' + String(q.at % 60).padStart(2, '0') : ''}"><span class="small muted">(اختياري)</span></div></div>`;
}
/* قراءة ما كُتب في النموذج قبل أي إعادة رسم */
function readNewLesson() {
  if (!LN) return;
  LN.title = $('#lnTitle')?.value ?? LN.title; LN.note = $('#lnNote')?.value ?? LN.note;
  if ($('#lsnVid')) LN.video = $('#lsnVid').value.trim();
  if (LN.ayat && $('#lnS')) LN.ayat = { s: +$('#lnS').value, from: +$('#lnF').value || 1, to: +$('#lnT').value || 1 };
  $$('.lsn-qe').forEach((el) => {
    const q = LN.quiz[+el.dataset.i]; if (!q) return;
    q.q = el.querySelector('.lnQ').value; el.querySelectorAll('.lnO').forEach((o) => { q.o[+o.dataset.j] = o.value; });
    const at = el.querySelector('.lnAt').value.replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).trim();
    const m = at.match(/^(\d+)(?::(\d{1,2}))?$/); q.at = m ? (m[2] != null ? +m[1] * 60 + +m[2] : +m[1] * 60) : null;
  });
}
async function pickLessonFile(f) {
  if (!f) return;
  if (f.size > LSN_MAX) { toast('الملف أكبر من ٥٠ ميجا. سجّلي الدرس من التطبيق أو قسّميه.'); return; }
  readNewLesson();
  LN.blob = f; LN.fname = f.name; LN.dur = await new Promise((res) => { const a = new Audio(); a.preload = 'metadata'; a.onloadedmetadata = () => res(isFinite(a.duration) ? a.duration : 0); a.onerror = () => res(0); a.src = URL.createObjectURL(f); });
  drawNewLesson();
}
async function lessonRecStart() {
  readNewLesson();
  let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } }); } catch { toast('لم يُسمح باستخدام الميكروفون'); return; }
  const types = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'], mime = types.find((t) => window.MediaRecorder?.isTypeSupported?.(t)) || '';
  const r = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 48000 });
  const chunks = []; r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  r.onstop = () => {
    stream.getTracks().forEach((t) => t.stop());
    if (!LN) return;
    LN.blob = new Blob(chunks, { type: r.mimeType || mime || 'audio/webm' }); LN.dur = (Date.now() - LN.t0) / 1000; LN.rec = null;
    if (LN.url) URL.revokeObjectURL(LN.url); LN.url = URL.createObjectURL(LN.blob);
    drawNewLesson();
  };
  r.start(1000); LN.rec = r; LN.t0 = Date.now(); LN.blob = null;
  drawNewLesson();
}
async function saveLesson(el) {
  readNewLesson();
  const n = LN, err = (m) => { $('#lnErr').textContent = m; };
  if (n.rec) return err('أوقفي التسجيل أولاً.');
  if (!n.title?.trim()) return err('اكتبي عنوان الدرس.');
  if (n.kind === 'video' ? !ytId(n.video) : !n.blob) return err(n.kind === 'video' ? 'ألصقي رابط يوتيوب صحيحاً.' : 'سجّلي الدرس أو اختاري ملفاً.');
  if (n.blob && n.blob.size > LSN_MAX) return err('الملف أكبر من ٥٠ ميجا.');
  const quiz = n.quiz.filter((q) => q.q.trim());
  for (const q of quiz) { if (q.o.filter((o) => o.trim()).length < 2) return err('كل سؤال يحتاج خيارين على الأقل.'); if (!q.o[q.a]?.trim()) return err('حدّدي الإجابة الصحيحة لكل سؤال.'); }
  const items = quiz.map((q) => { const o = q.o.map((x) => x.trim()), keep = o.map((x, j) => [x, j]).filter(([x]) => x); return { q: q.q.trim(), o: keep.map(([x]) => x), a: keep.findIndex(([, j]) => j === q.a), at: q.at }; });
  if (n.ayat && (n.ayat.from < 1 || n.ayat.to < n.ayat.from || n.ayat.to > sura(n.ayat.s).a.length)) return err('تأكدي من أرقام الآيات.');
  el.disabled = true; el.textContent = 'يُرفع الدرس…';
  const g = myGroup(), id = newId();
  try {
    let audio_path = null;
    if (n.blob) {
      const ext = /mp4|m4a|aac/.test(n.blob.type) ? 'm4a' : /mpeg|mp3/.test(n.blob.type) ? 'mp3' : /ogg/.test(n.blob.type) ? 'ogg' : /wav/.test(n.blob.type) ? 'wav' : 'webm';
      audio_path = `${g.id}/${id}.${ext}`;
      await Remote.lessonUpload(audio_path, n.blob);
    }
    const seq = Math.max(0, ...L.lessons.filter((l) => l.subject === n.subj).map((l) => l.seq)) + 1;
    await Remote.lessonSave({ id, group_id: g.id, author_id: Remote.uid, author_name: me().name, subject: n.subj, title: n.title.trim(), note: (n.note || '').trim(),
      kind: n.kind === 'video' ? 'video' : 'audio', audio_path, video_url: n.kind === 'video' ? n.video : null, duration_sec: Math.round(n.dur || 0),
      ayat: n.ayat ? [n.ayat] : [], open: !!n.open, seq, qcount: items.length }, items);
  } catch (e) { el.disabled = false; el.textContent = 'انشري الدرس'; err(/413|size|too large/i.test(String(e.message)) ? 'الملف كبير على التخزين.' : 'تعذّر الرفع. تأكدي من الاتصال وحاولي مرة أخرى.'); return; }
  if (LN.url) URL.revokeObjectURL(LN.url);
  L.subj = n.subj; LN = null; closeSheet(); toast('نُشر الدرس للحلقة'); L.at = 0; renderLessons();
}

/* الدروس المرتبطة بآية (لقائمة الضغط المطوّل) */
const lessonsForAyah = (s, a) => L.gid === myGroup()?.id ? L.lessons.filter((l) => (l.ayat || []).some((r) => r.s === s && a >= r.from && a <= r.to)) : [];

Object.assign(ACT, {
  lsnSubj: (el) => { L.subj = el.dataset.v; renderLessons(); },
  lsnOpen: (el) => { closeSheet(); openLesson(el.dataset.id); },
  lsnBack: () => { stopLesson(); LP = null; go('lessons'); },
  lsnPlay: () => { const a = $('#lsnAudio'); if (!a) return; if (a.paused) a.play().catch(() => toast('تعذّر التشغيل')); else a.pause(); },
  lsnRate: (el) => { S.lsnRate = +el.dataset.v; save(); const a = $('#lsnAudio'); if (a) a.playbackRate = S.lsnRate; $$('.lsn-speed button').forEach((b) => b.classList.toggle('on', b === el)); },
  lsnAyat: (el) => { stopLesson(); S.page = ayahPage(+el.dataset.s, +el.dataset.a); go('mushaf'); },
  lsnQuiz: () => openQuiz(),
  lsnAns: (el) => { LP.quiz.ans[+el.dataset.i] = +el.dataset.j; el.parentNode.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el)); },
  lsnSubmit: (el) => submitQuiz(el),
  lsnSeekTo: (el) => { closeSheet(); const t = +el.dataset.t, a = $('#lsnAudio'); if (a) { a.currentTime = t; a.play().catch(() => {}); } else if (LP?.yt) { LP.yt.seekTo(t, true); LP.yt.playVideo(); } },
  lsnBoard: () => openBoard().catch(() => netErr()),
  lsnUnlock: async (el) => { try { await Remote.progSave({ lesson_id: LP.l.id, user_id: el.dataset.u, group_id: LP.l.group_id, unlocked: true }); toast('فُتح الدرس لها'); openBoard(); } catch { netErr(); } },
  lsnDel: async () => { if (!confirm('حذف الدرس نهائياً من الحلقة؟')) return; try { await Remote.lessonDelete(LP.l); LP = null; L.at = 0; toast('حُذف الدرس'); go('lessons'); } catch { netErr(); } },
  lsnNew: () => newLesson(),
  lsnStaffCode: async (el) => { try { const c = await Remote.staffCode(myGroup().id); el.outerHTML = `<div class="card" style="text-align:center"><span class="small muted">رمز المعلمات</span><h2 dir="ltr" style="letter-spacing:.2em;margin:4px 0">${AR(c)}</h2><button class="btn ghost sm" data-act="lsnShareCode" data-c="${c}">مشاركة</button></div>`; } catch { netErr(); } },
  lsnShareCode: (el) => { const t = `انضمّي معلمةً في حلقة «${myGroup().name}» على مَثاني:\n${location.origin + location.pathname}\nاختاري «أنا معلمة» ثم «معلمة مادة»، ورمز المعلمات: ${el.dataset.c}`; if (navigator.share) navigator.share({ text: t }).catch(() => {}); else { navigator.clipboard?.writeText(t); toast('نُسخت الدعوة'); } },
  lnSubj: (el) => { readNewLesson(); LN.subj = el.dataset.v; drawNewLesson(); },
  lnKind: (el) => { readNewLesson(); LN.kind = el.dataset.v; LN.blob = null; drawNewLesson(); },
  lnAyatOn: () => { readNewLesson(); const w = myGroup()?.wird; LN.ayat = w ? { s: w.s, from: w.from, to: w.to } : { s: 1, from: 1, to: 7 }; drawNewLesson(); },
  lnAyatOff: () => { readNewLesson(); LN.ayat = null; drawNewLesson(); },
  lnQAdd: () => { readNewLesson(); LN.quiz.push({ q: '', o: ['', '', ''], a: 0, at: null }); drawNewLesson(); },
  lnQDel: (el) => { readNewLesson(); LN.quiz.splice(+el.dataset.i, 1); drawNewLesson(); },
  lnQA: (el) => { readNewLesson(); LN.quiz[+el.dataset.i].a = +el.dataset.j; drawNewLesson(); },
  lnOpen: () => { readNewLesson(); LN.open = !LN.open; drawNewLesson(); },
  lsnRecStart: () => lessonRecStart(),
  lsnRecStop: () => { LN?.rec?.stop(); },
  lnSave: (el) => saveLesson(el),
  lnCancel: () => { if (LN?.rec) LN.rec.stop(); LN = null; closeSheet(); },
  onbStaff: async (el) => {
    const c = ($('#scode')?.value || '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim(), sj = ($('#ssubj')?.value || '').trim();
    if (!/^\d{6}$/.test(c)) { onb.err = 'رمز المعلمات ٦ أرقام.'; renderOnboard(); return; }
    if (!sj) { onb.err = 'اختاري مادتكِ.'; renderOnboard(); return; }
    if (!Remote.on) { netErr(); return; }
    el.disabled = true;
    try {
      await Remote.saveProfile({ name: onb.name.trim(), role: 'teacher' });
      const gid = await Remote.joinStaff(c, sj, onb.name.trim());
      if (!gid) { el.disabled = false; onb.err = 'لم نجد حلقة بهذا الرمز. تأكدي منه مع المعلمة الأساسية.'; renderOnboard(); return; }
      onb.staff = false; await finishOnboard(gid, 'teacher'); go('lessons');
    } catch { el.disabled = false; netErr(); }
  },
  onbStaffMode: (el) => { onb.staff = el.dataset.v === '1'; onb.err = ''; renderOnboard(); },
});
ROUTES.lessons = renderLessons;
ROUTES.lesson = renderLesson;

/* ---------- التشغيل ---------- */
applyLook();
(async () => {
  try { await loadQuran(); } catch { view('<div class="empty">تعذّر تحميل المصحف. تأكدي من الاتصال بالإنترنت ثم اضغطي «حاولي مرة أخرى».<br><br><button class="btn" onclick="location.reload()">حاولي مرة أخرى</button></div>'); return; }
  if (await Remote.ping()) {
    Remote.on = true;
    const saved = LS.get('state_r', null), look = S.settings;
    S = Object.assign(fresh(), saved || {}); S.settings = Object.assign(fresh().settings, saved?.settings || look);
    applyLook();
    if (LS.get('auth', null)) { try { await Remote.pull(); } catch { /* نكمل بالنسخة المحفوظة */ } }
    else S.profile = null;
  }
  /* أول ما يفتح التطبيق: المصحف دائماً (الأيقونات المثبّتة قديماً تفتح على #home) */
  if (!location.hash || location.hash === '#home') history.replaceState(null, '', '#mushaf');
  route();
})();
if ('serviceWorker' in navigator) { try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch { /* غير متاح هنا */ } }
/* عند الرجوع من تيليجرام: حدّثي حالة الربط */
document.addEventListener('visibilitychange', async () => {
  if (!document.hidden && rc.state === 'rec') { try { rc.wake = await navigator.wakeLock?.request('screen'); } catch { /* */ } try { Follow.ctx?.resume(); } catch { /* */ } }
}); 
document.addEventListener('visibilitychange', () => { if (!document.hidden && Remote.on && tgState.linked === false) { tgState.at = 0; const r = (location.hash || '#mushaf').slice(1); if (r === 'home' || r === 'settings') refreshTg(() => ROUTES[r]()); } });

}
