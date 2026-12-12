// مثاني — بوت تيليجرام (Supabase Edge Function: tg-bot)
// الأسرار (لا تُكتب في الكود): TELEGRAM_BOT_TOKEN, HOOK_SECRET
// SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY تأتي تلقائياً من Supabase.
const TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
const HOOK = Deno.env.get("HOOK_SECRET") ?? "";
const SB = Deno.env.get("SUPABASE_URL") ?? "";
// مفتاح الخدمة: المفاتيح الجديدة (sb_secret) إن وُجدت، وإلا القديم
const KEY = (() => { try { const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); const v = Object.values(k)[0]; if (typeof v === "string" && v) return v; } catch { /* */ } return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""; })();
const AUTH: Record<string, string> = KEY.startsWith("eyJ") ? { apikey: KEY, Authorization: `Bearer ${KEY}` } : { apikey: KEY };
const APP = "https://lilooalhiyek-alt.github.io/dinyah/";
const TG = "https://api.telegram.org/bot" + TOKEN;

const SURAHS: string[] = ["الفاتحة", "البقرة", "آل عمران", "النساء", "المائدة", "الأنعام", "الأعراف", "الأنفال", "التوبة", "يونس", "هود", "يوسف", "الرعد", "إبراهيم", "الحجر", "النحل", "الإسراء", "الكهف", "مريم", "طه", "الأنبياء", "الحج", "المؤمنون", "النور", "الفرقان", "الشعراء", "النمل", "القصص", "العنكبوت", "الروم", "لقمان", "السجدة", "الأحزاب", "سبأ", "فاطر", "يس", "الصافات", "ص", "الزمر", "غافر", "فصلت", "الشورى", "الزخرف", "الدخان", "الجاثية", "الأحقاف", "محمد", "الفتح", "الحجرات", "ق", "الذاريات", "الطور", "النجم", "القمر", "الرحمن", "الواقعة", "الحديد", "المجادلة", "الحشر", "الممتحنة", "الصف", "الجمعة", "المنافقون", "التغابن", "الطلاق", "التحريم", "الملك", "القلم", "الحاقة", "المعارج", "نوح", "الجن", "المزمل", "المدثر", "القيامة", "الإنسان", "المرسلات", "النبأ", "النازعات", "عبس", "التكوير", "الانفطار", "المطففين", "الانشقاق", "البروج", "الطارق", "الأعلى", "الغاشية", "الفجر", "البلد", "الشمس", "الليل", "الضحى", "الشرح", "التين", "العلق", "القدر", "البينة", "الزلزلة", "العاديات", "القارعة", "التكاثر", "العصر", "الهمزة", "الفيل", "قريش", "الماعون", "الكوثر", "الكافرون", "النصر", "المسد", "الإخلاص", "الفلق", "الناس"];
const TYPES = ["تلاوة فقط", "حفظ بدون تجويد", "حفظ مع تجويد أساسي", "تجويد دقيق"];
const AR = (n: number | string) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[+d]);
const range = (s: number, f: number, t: number) =>
  `سورة ${SURAHS[s - 1] ?? s}، ${f === t ? "الآية " + AR(f) : "الآيات " + AR(f) + " – " + AR(t)}`;
const durTxt = (sec: number) => (sec < 60 ? `${AR(Math.max(1, Math.round(sec)))} ثانية` : `${AR(Math.round(sec / 60))} دقيقة`);
const gradeWord = (s: number) => (s >= 90 ? "ممتاز" : s >= 80 ? "جيد جداً" : s >= 70 ? "جيد" : "يحتاج مراجعة");
const esc = (v: unknown) => String(v ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]!));
const openBtn = (text = "افتحي تطبيق مثاني") => ({ inline_keyboard: [[{ text, url: APP }]] });
const shareBtn = { keyboard: [[{ text: "📱 مشاركة رقم جوالي لربط حسابي", request_contact: true }]], resize_keyboard: true, one_time_keyboard: true };
const noKb = { remove_keyboard: true };
// آخر ٩ أرقام تكفي للمطابقة (٠٥xxxxxxxx = 9665xxxxxxxx = +9665xxxxxxxx)
const phoneKey = (v: string) => String(v ?? "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/\D/g, "").slice(-9);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, x-dn-secret, x-dn-job, authorization, apikey, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };

// ---------- أدوات ----------
async function tg(method: string, body: Record<string, unknown>) {
  const r = await fetch(`${TG}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) console.error("tg", method, JSON.stringify(j));
  return j;
}
const send = (chat_id: number | string, text: string, reply_markup?: unknown) =>
  tg("sendMessage", { chat_id, text, parse_mode: "HTML", disable_web_page_preview: true, ...(reply_markup ? { reply_markup } : {}) });

async function db(path: string, method = "GET", body?: unknown, prefer = "return=representation") {
  const r = await fetch(`${SB}/rest/v1/${path}`, {
    method,
    headers: { ...AUTH, "Content-Type": "application/json", Prefer: prefer },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`db ${path.split("?")[0]} ${r.status} ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : null;
}
const one = async (path: string) => (await db(path))?.[0] ?? null;

// توقيت الرياض (UTC+3 بلا توقيت صيفي)
const riyadh = (d = new Date()) => new Date(d.getTime() + 3 * 3600_000);
const riyadhDayStartUTC = () => { const r = riyadh(); r.setUTCHours(0, 0, 0, 0); return new Date(r.getTime() - 3 * 3600_000); };

// ---------- رسائل تيليجرام الواردة ----------
async function onUpdate(u: any) {
  const m = u.message;
  if (!m || m.chat?.type !== "private") return;
  const chat = m.chat.id;
  const prof = await one(`dn_profiles?telegram_chat_id=eq.${chat}&select=id,name,role,group_id`);

  const text: string = m.text ?? "";
  if (text.startsWith("/start")) {
    const arg = text.split(/\s+/)[1] ?? "";
    if (arg.startsWith("L")) return link(chat, arg);
    if (/^\d{4}$/.test(arg))
      return send(chat, `أهلاً بكِ في <b>مثاني</b> 🌿\n\nللانضمام إلى الحلقة افتحي التطبيق واكتبي رمز الحلقة: <b>${AR(arg)}</b> مع رقم جوالكِ.\nثم عودي هنا واضغطي «📱 مشاركة رقم جوالي» لتصلكِ التذكيرات.`, openBtn());
    if (prof) return send(chat, `أهلاً بكِ يا ${esc(prof.name)} 🌿\nحسابكِ مربوط، وستصلكِ التذكيرات هنا بإذن الله.`, openBtn());
    return send(chat, "أهلاً بكِ في <b>مثاني</b> 🌿\n\nلربط حسابكِ اضغطي الزر في الأسفل «📱 مشاركة رقم جوالي»، وسنطابقه مع الرقم الذي سجّلتِ به في التطبيق.", shareBtn);
  }

  if (m.contact) return onContact(chat, m);

  const media = m.voice ?? m.audio;
  if (media) return onVoice(chat, prof, m, media);

  if (!prof) return send(chat, "حسابكِ غير مربوط بعد. اضغطي الزر في الأسفل «📱 مشاركة رقم جوالي» لربطه.", shareBtn);
  return send(chat, "يمكنكِ هنا إرسال تسميعكِ <b>رسالةً صوتية</b> إن تعذّر التسجيل في التطبيق، وسيصل إلى معلمتكِ مباشرة.", openBtn());
}

async function link(chat: number, token: string) {
  const row = await one(`dn_tg_links?token=eq.${encodeURIComponent(token)}&select=user_id,created_at`);
  if (!row || Date.now() - Date.parse(row.created_at) > 86400_000)
    return send(chat, "انتهت صلاحية رابط الربط. افتحي التطبيق واضغطي «ربط تيليجرام» مرة أخرى.", openBtn());
  await db(`dn_profiles?telegram_chat_id=eq.${chat}`, "PATCH", { telegram_chat_id: null }, "return=minimal"); // حساب واحد لكل محادثة
  const [p] = await db(`dn_profiles?id=eq.${row.user_id}`, "PATCH", { telegram_chat_id: chat });
  await db(`dn_tg_links?user_id=eq.${row.user_id}`, "DELETE", undefined, "return=minimal");
  if (!p) return send(chat, "لم نجد حسابكِ. أكملي التسجيل في التطبيق ثم حاولي مرة أخرى.", openBtn());
  return linked(chat, p);
}

// الربط برقم الجوال: تشارك رقمها بزر تيليجرام، ونطابقه مع رقمها في التطبيق
async function onContact(chat: number, m: any) {
  const c = m.contact;
  if (!c || c.user_id !== m.from?.id) return send(chat, "فضلاً شاركي رقمكِ أنتِ بالضغط على الزر في الأسفل.", shareBtn);
  const key = phoneKey(c.phone_number);
  if (key.length < 9) return send(chat, "لم نتمكن من قراءة الرقم، حاولي مرة أخرى.", shareBtn);
  const cs = await db(`dn_contacts?phone_key=eq.${key}&select=user_id&order=updated_at.desc`);
  const rows = cs.length ? await db(`dn_profiles?id=in.(${cs.map((c: any) => c.user_id).join(",")})&select=id,name,role&order=created_at.desc`) : [];
  if (!rows.length)
    return send(chat, `لم نجد حساباً في مثاني بهذا الرقم.\nتأكدي أنكِ كتبتِ رقم جوالكِ نفسه عند التسجيل في التطبيق، ثم اضغطي الزر مرة أخرى.`, shareBtn);
  const p = rows[0];
  await db(`dn_profiles?telegram_chat_id=eq.${chat}`, "PATCH", { telegram_chat_id: null }, "return=minimal");
  await db(`dn_profiles?id=eq.${p.id}`, "PATCH", { telegram_chat_id: chat }, "return=minimal");
  return linked(chat, p);
}

function linked(chat: number, p: any) {
  const extra = p.role === "teacher"
    ? "سيصلكِ هنا تنبيه عند كل تسميع تعتمده حافظة، وملخص أسبوعي مساء كل خميس."
    : "سيصلكِ هنا تذكير بوردكِ اليومي، وتنبيه عند صدور تقييمكِ.\nوإن تعذّر التسجيل في التطبيق يوماً، أرسلي تسميعكِ هنا رسالةً صوتية 🎙️";
  return send(chat, `تمّ الربط بنجاح يا ${esc(p.name)} ✅\n\n${extra}`, noKb);
}

// تسميع برسالة صوتية (بديل عند تعذّر التسجيل في التطبيق)
async function onVoice(chat: number, prof: any, m: any, media: any) {
  if (!prof) return send(chat, "لاستقبال تسميعكِ يجب ربط حسابكِ أولاً: اضغطي الزر في الأسفل «📱 مشاركة رقم جوالي».", shareBtn);
  if (!prof.group_id) return send(chat, "لم تنضمّي إلى حلقة بعد. انضمّي من التطبيق برمز الحلقة ثم أرسلي تسميعكِ.", openBtn());
  const g = await one(`dn_groups?id=eq.${prof.group_id}&select=name,wird,teacher_id,kind`);
  const w = g?.wird ?? { s: 1, from: 1, to: 7 };
  const type = g?.kind === "hifz" ? 1 : 2;
  const id = crypto.randomUUID();

  // نحفظ نسخة في التخزين ليستمع إليها من التطبيق (يُحذف بعد ١٤ يوماً من التقييم)
  let audio_path: string | null = null;
  try {
    const f = await tg("getFile", { file_id: media.file_id });
    if (f.ok && (media.file_size ?? 0) < 20_000_000) {
      const bin = await (await fetch(`https://api.telegram.org/file/bot${TOKEN}/${f.result.file_path}`)).arrayBuffer();
      const mime = media.mime_type || "audio/ogg";
      const ext = /mp4|m4a|aac/.test(mime) ? "m4a" : /mpeg|mp3/.test(mime) ? "mp3" : "ogg";
      const path = `${prof.id}/${id}.${ext}`;
      const up = await fetch(`${SB}/storage/v1/object/dn-audio/${path}`, {
        method: "POST", headers: { ...AUTH, "Content-Type": mime, "x-upsert": "true" }, body: bin,
      });
      if (up.ok) audio_path = path; else console.error("upload", up.status, await up.text());
    }
  } catch (e) { console.error("voice copy", e); }

  await db("dn_submissions", "POST", {
    id, user_id: prof.id, group_id: prof.group_id, type, surah: w.s, from_ayah: w.from, to_ayah: w.to, audio_path,
    meta: { source: "telegram", dur: media.duration ?? 0 },
  }, "return=minimal");

  const t = await one(`dn_profiles?id=eq.${g?.teacher_id}&select=telegram_chat_id`);
  if (t?.telegram_chat_id) {
    await tg("sendVoice", {
      chat_id: t.telegram_chat_id, voice: media.file_id, parse_mode: "HTML",
      caption: `🎙️ تسميع من <b>${esc(prof.name)}</b> عبر تيليجرام\n${range(w.s, w.from, w.to)} · ${TYPES[type]}\nالمدة: ${durTxt(media.duration ?? 0)}`,
      reply_markup: openBtn("قيّميه في التطبيق"),
    }).then((r) => r.ok ? r : tg("forwardMessage", { chat_id: t.telegram_chat_id, from_chat_id: chat, message_id: m.message_id }));
  }
  return send(chat, `وصل تسميعكِ ✅ جزاكِ الله خيراً\n${range(w.s, w.from, w.to)}\nسيصلكِ تنبيه هنا عند صدور التقييم بإذن الله.`);
}

// ---------- أحداث من قاعدة البيانات ----------
async function onSubmitted(id: string) {
  const s = await one(`dn_submissions?id=eq.${id}&select=*`);
  if (!s?.group_id) return;
  const [p, g] = await Promise.all([
    one(`dn_profiles?id=eq.${s.user_id}&select=name`),
    one(`dn_groups?id=eq.${s.group_id}&select=name,teacher_id`),
  ]);
  const t = await one(`dn_profiles?id=eq.${g?.teacher_id}&select=telegram_chat_id`);
  if (!t?.telegram_chat_id) return;
  const meta = s.meta ?? {}, hints = (s.hints ?? []).length;
  const lines = [
    `📥 <b>${esc(p?.name)}</b> اعتمدت تسميعاً جديداً`,
    range(s.surah, s.from_ayah, s.to_ayah),
    `النوع: ${TYPES[s.type]}`,
    meta.dur ? `المدة: ${durTxt(meta.dur)}` : "",
    meta.practice ? `تدرّبت قبله ${AR(meta.practice)} ${meta.practice === 1 ? "مرة" : "مرات"}` : "تدرّبت قبله: لا",
    `التلميحات: ${hints ? AR(hints) : "لا شيء"}`,
    autoLine(meta.auto),
  ].filter(Boolean);
  // التسجيل نفسه مع التقرير، حتى تستمع المعلمة من تيليجرام مباشرة
  if (s.audio_path) {
    try {
      const a = await fetch(`${SB}/storage/v1/object/dn-audio/${s.audio_path}`, { headers: AUTH });
      if (a.ok) {
        const mime = a.headers.get("content-type") || "audio/webm";
        const blob = await a.blob();
        if (blob.size && blob.size < 45_000_000) {
          const voiceOk = /ogg|mp4|m4a|aac|mpeg|mp3/.test(mime);
          const ext = /mp4|m4a|aac/.test(mime) ? "m4a" : /ogg/.test(mime) ? "ogg" : /mpeg|mp3/.test(mime) ? "mp3" : "webm";
          const out = new FormData();
          out.append("chat_id", String(t.telegram_chat_id));
          out.append("caption", lines.join("\n").slice(0, 1000));
          out.append("parse_mode", "HTML");
          out.append("reply_markup", JSON.stringify(openBtn("قيّمي في التطبيق")));
          if (meta.dur) out.append("duration", String(Math.round(meta.dur)));
          out.append(voiceOk ? "voice" : "document", new Blob([await blob.arrayBuffer()], { type: mime }), `${(p?.name ?? "tasmee").replace(/\s+/g, "-")}-${s.surah}-${s.from_ayah}-${s.to_ayah}.${ext}`);
          const r = await (await fetch(`${TG}/${voiceOk ? "sendVoice" : "sendDocument"}`, { method: "POST", body: out })).json().catch(() => ({ ok: false }));
          if (r.ok) return;
          console.error("teacher audio", JSON.stringify(r));
        }
      } else console.error("teacher audio fetch", a.status);
    } catch (e) { console.error("teacher audio", e); }
  }
  await send(t.telegram_chat_id, lines.join("\n"), openBtn("استمعي وقيّمي"));
}

// سطر تقرير المتابعة التلقائية (إن وُجد)
function autoLine(au: any) {
  if (!au) return "";
  const n = (x: unknown) => (Array.isArray(x) ? x.length : 0);
  const parts = [
    typeof au.score === "number" ? `الدقة التقريبية ${AR(Math.round(au.score))}٪` : "",
    `ناقصة ${AR(n(au.omit))}`, `مُبدلة ${AR(n(au.sub))}`, `تردد ${AR(n(au.hes))}`,
  ].filter(Boolean);
  return `🤖 المتابعة التلقائية: ${parts.join(" · ")}`;
}

async function onGraded(id: string) {
  const s = await one(`dn_submissions?id=eq.${id}&select=user_id,surah,from_ayah,to_ayah,grade`);
  const p = s && await one(`dn_profiles?id=eq.${s.user_id}&select=telegram_chat_id`);
  if (!p?.telegram_chat_id) return;
  const sc = s.grade?.score;
  await send(p.telegram_chat_id,
    `صدر تقييم تسميعكِ 🌿\n${range(s.surah, s.from_ayah, s.to_ayah)}${typeof sc === "number" ? `\nالدرجة: <b>${AR(sc)}</b> (${gradeWord(sc)})` : ""}\nافتحي التطبيق للاطلاع على ملاحظات المعلمة.`, openBtn());
}

// ---------- كل ساعة ----------
async function hourly(force?: string) {
  const now = riyadh(), h = now.getUTCHours(), dow = now.getUTCDay(); // 4 = الخميس
  const out: Record<string, number> = {};
  out.reminders = await reminders(force === "reminders" ? null : h);
  if ((dow === 4 && h === 20) || force === "weekly") out.weekly = await weekly();
  if (h === 9 || force === "renewals") out.renewals = await renewals();
  if ((now.getUTCDate() === 1 && h === 9) || force === "monthly") out.monthly = await monthly();
  out.competitions = await competitions();
  return out;
}

async function reminders(h: number | null) {
  const groups = await db(`dn_groups?select=id,name,wird${h === null ? "" : `&remind_hour=eq.${h}`}`);
  let n = 0;
  const since = riyadhDayStartUTC().toISOString();
  for (const g of groups) {
    const ms = await db(`dn_profiles?group_id=eq.${g.id}&role=eq.student&telegram_chat_id=not.is.null&select=id,name,telegram_chat_id`);
    if (!ms.length) continue;
    const done = new Set((await db(`dn_submissions?group_id=eq.${g.id}&created_at=gte.${since}&select=user_id`)).map((x: any) => x.user_id));
    for (const p of ms) {
      if (done.has(p.id)) continue;
      const w = g.wird;
      await send(p.telegram_chat_id, `السلام عليكم يا ${esc(p.name)} 🌿\nتذكير بوردكِ اليوم:\n<b>${range(w.s, w.from, w.to)}</b>\n\n﴿وَرَتِّلِ الْقُرْآنَ تَرْتِيلًا﴾`, openBtn("ابدئي التسميع"));
      n++;
    }
  }
  return n;
}

async function weekly() {
  const since = new Date(Date.now() - 7 * 86400_000).toISOString();
  const groups = await db("dn_groups?select=id,name,teacher_id");
  let n = 0;
  for (const g of groups) {
    const t = await one(`dn_profiles?id=eq.${g.teacher_id}&select=telegram_chat_id`);
    if (!t?.telegram_chat_id) continue;
    const ms = await db(`dn_profiles?group_id=eq.${g.id}&role=eq.student&select=id,name`);
    const subs = await db(`dn_submissions?group_id=eq.${g.id}&created_at=gte.${since}&select=user_id,status,grade`);
    const by = new Map<string, any[]>();
    for (const s of subs) by.set(s.user_id, [...(by.get(s.user_id) ?? []), s]);
    const active = ms.filter((p: any) => by.has(p.id));
    const idle = ms.filter((p: any) => !by.has(p.id));
    const pending = subs.filter((s: any) => s.status === "pending").length;
    const scores = subs.map((s: any) => s.grade?.score).filter((x: any) => typeof x === "number");
    const avg = scores.length ? Math.round(scores.reduce((a: number, b: number) => a + b, 0) / scores.length) : null;
    const low = ms.filter((p: any) => {
      const sc = (by.get(p.id) ?? []).map((s: any) => s.grade?.score).filter((x: any) => typeof x === "number");
      return sc.length && sc.reduce((a: number, b: number) => a + b, 0) / sc.length < 70;
    });
    const top = [...active].sort((a: any, b: any) => by.get(b.id)!.length - by.get(a.id)!.length).slice(0, 3);
    const L = [
      `📊 <b>ملخص الأسبوع — ${esc(g.name)}</b>`,
      `الحافظات اللاتي سمّعن: ${AR(active.length)} من ${AR(ms.length)}\nعدد التسميعات: ${AR(subs.length)}`,
      avg !== null ? `متوسط الدرجات: ${AR(avg)} (${gradeWord(avg)})` : "",
      pending ? `بانتظار تقييمكِ: ${AR(pending)}` : "لا تسميعات بانتظار التقييم ✅",
      top.length ? `الأكثر مداومة: ${top.map((p: any) => esc(p.name)).join("، ")}` : "",
      low.length ? `تحتاج إلى متابعة في الحفظ: ${low.map((p: any) => esc(p.name)).join("، ")}` : "",
      idle.length ? `لم تُسمّع هذا الأسبوع: ${idle.map((p: any) => esc(p.name)).join("، ")}` : "",
      gradesList(ms, subs),
    ].filter(Boolean);
    await send(t.telegram_chat_id, L.join("\n").slice(0, 4000), openBtn("افتحي الحلقة"));
    n++;
  }
  return n;
}

// قائمة درجات كل حافظة مرتبة (متوسط التقييمات في الفترة)
function gradesList(ms: any[], subs: any[]) {
  const rows = ms.map((p: any) => {
    const mine = subs.filter((s: any) => s.user_id === p.id);
    const sc = mine.map((s: any) => s.grade?.score).filter((x: any) => typeof x === "number");
    return { name: p.name, n: mine.length, avg: sc.length ? Math.round(sc.reduce((a: number, b: number) => a + b, 0) / sc.length) : null };
  }).filter((r) => r.avg !== null).sort((a, b) => b.avg! - a.avg!);
  if (!rows.length) return "";
  return "\n<b>درجات الحافظات:</b>\n" + rows.map((r, i) => `${AR(i + 1)}. ${esc(r.name)} — ${AR(r.avg!)} (${gradeWord(r.avg!)}) · ${AR(r.n)} ${r.n === 1 ? "تسميع" : "تسميعات"}`).join("\n");
}

// تقرير شهري بدرجات كل الحافظات (يُرسل صباح أول يوم من الشهر عن الشهر الماضي)
async function monthly() {
  const r = riyadh(); const end = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth(), 1) - 3 * 3600_000);
  const startR = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() - 1, 1)); const start = new Date(startR.getTime() - 3 * 3600_000);
  const monthName = startR.toLocaleDateString("ar-SA", { month: "long", year: "numeric", timeZone: "UTC" });
  const groups = await db("dn_groups?select=id,name,teacher_id");
  let n = 0;
  for (const g of groups) {
    const t = await one(`dn_profiles?id=eq.${g.teacher_id}&select=telegram_chat_id`);
    if (!t?.telegram_chat_id) continue;
    const ms = await db(`dn_profiles?group_id=eq.${g.id}&role=eq.student&select=id,name`);
    const subs = await db(`dn_submissions?group_id=eq.${g.id}&created_at=gte.${start.toISOString()}&created_at=lt.${end.toISOString()}&select=user_id,status,grade`);
    const by = new Set(subs.map((s: any) => s.user_id));
    const idle = ms.filter((p: any) => !by.has(p.id));
    const waiting = ms.filter((p: any) => by.has(p.id) && !subs.some((s: any) => s.user_id === p.id && typeof s.grade?.score === "number"));
    const scores = subs.map((s: any) => s.grade?.score).filter((x: any) => typeof x === "number");
    const avg = scores.length ? Math.round(scores.reduce((a: number, b: number) => a + b, 0) / scores.length) : null;
    const L = [
      `📅 <b>التقرير الشهري — ${esc(g.name)}</b>`,
      `شهر ${monthName}`,
      `عدد التسميعات: ${AR(subs.length)}${avg !== null ? ` · متوسط الحلقة: ${AR(avg)} (${gradeWord(avg)})` : ""}`,
      gradesList(ms, subs) || "\nلا توجد تقييمات في هذا الشهر.",
      waiting.length ? `\nبانتظار التقييم: ${waiting.map((p: any) => esc(p.name)).join("، ")}` : "",
      idle.length ? `\nلم تُسمّع هذا الشهر: ${idle.map((p: any) => esc(p.name)).join("، ")}` : "",
      "\nيمكنكِ إعادة توجيه هذه الرسالة إلى مجموعة الحلقة 🌿",
    ].filter(Boolean);
    await send(t.telegram_chat_id, L.join("\n").slice(0, 4000), openBtn("افتحي التقارير"));
    n++;
  }
  return n;
}

async function renewals() {
  const owner = await one("dn_private?key=eq.owner_chat_id&select=value");
  if (!owner) return 0;
  const rows = await db("dn_renewals?select=*");
  const today = riyadh(); today.setUTCHours(0, 0, 0, 0);
  let n = 0;
  for (const r of rows) {
    const days = Math.round((Date.parse(r.due_date) - today.getTime()) / 86400_000);
    if (![30, 7, 1].includes(days)) continue;
    await send(owner.value, `🔔 تذكير سداد سنوي\n<b>${esc(r.name)}</b> يتجدّد بعد ${AR(days)} ${days === 1 ? "يوم" : "يوماً"} (${r.due_date})${r.amount ? `\nالمبلغ: ${esc(r.amount)}` : ""}${r.note ? `\n${esc(r.note)}` : ""}`);
    n++;
  }
  return n;
}

// إعلان نتائج المنافسات التي انتهت ولم تُعلن
const PERIOD: Record<string, string> = { day: "اليومية", week: "الأسبوعية", month: "الشهرية", year: "السنوية" };
async function competitions() {
  const now = new Date().toISOString();
  const list = await db(`dn_competitions?ends_at=lte.${now}&announced_at=is.null&select=id,title,period,criteria,group_id`);
  let n = 0;
  for (const c of list) {
    await db(`dn_competitions?id=eq.${c.id}`, "PATCH", { announced_at: now }, "return=minimal");
    const cr = c.criteria ?? {};
    const rows = (await db("rpc/dn_comp_results", "POST", { p_id: c.id })).map((r: any) => ({
      ...r,
      pts: (cr.progress ? 10 * Number(r.ayat) : 0) + (cr.sessions ? 3 * (r.sessions + r.practice) : 0) + (cr.duration ? Math.floor(r.dur / 60) : 0),
    })).sort((a: any, b: any) => b.pts - a.pts);
    if (!rows.length) continue;
    const medal = ["🥇", "🥈", "🥉"];
    const top = rows.slice(0, 3).filter((r: any) => r.pts > 0)
      .map((r: any, i: number) => `${medal[i]} ${esc(r.name)} — ${AR(Math.round(r.pts))} نقطة`).join("\n");
    const head = `🏆 <b>نتائج المنافسة ${PERIOD[c.period] ?? ""}: ${esc(c.title)}</b>\n\n${top || "لم تُسجَّل نقاط في هذه المنافسة."}`;
    const g = await one(`dn_groups?id=eq.${c.group_id}&select=teacher_id`);
    const t = g && await one(`dn_profiles?id=eq.${g.teacher_id}&select=telegram_chat_id`);
    if (t?.telegram_chat_id) {
      const all = rows.map((r: any, i: number) => `${AR(i + 1)}. ${esc(r.name)} — ${AR(Math.round(r.pts))}`).join("\n");
      await send(t.telegram_chat_id, `${head}\n\n<b>الترتيب الكامل:</b>\n${all}`, openBtn("افتحي الحلقة"));
    }
    for (const [i, r] of rows.entries()) {
      if (!r.chat) continue;
      await send(r.chat, `${head}\n\nترتيبكِ: <b>${AR(i + 1)}</b> من ${AR(rows.length)} (${AR(Math.round(r.pts))} نقطة)\nبارك الله في جهدكِ 🌿`, openBtn());
    }
    n++;
  }
  return n;
}

// ---------- تسجيلات الحافظة: نسخة دائمة في تيليجرام ----------
// التطبيق يرسل التسجيل بعد كل تسميع، ومعه توكن الحافظة نفسها (لا أسرار في التطبيق).
async function onRecording(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const ur = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: req.headers.get("apikey") ?? KEY, Authorization: auth } });
  if (!ur.ok) return Response.json({ ok: false, why: "auth" }, { status: 401, headers: CORS });
  const user = await ur.json();
  const prof = await one(`dn_profiles?id=eq.${user.id}&select=name,telegram_chat_id`);
  if (!prof?.telegram_chat_id) return Response.json({ ok: false, why: "unlinked" }, { headers: CORS });
  const fd = await req.formData();
  const file = fd.get("audio") as File | null;
  if (!file || !file.size) return Response.json({ ok: false, why: "empty" }, { headers: CORS });
  if (file.size > 45_000_000) return Response.json({ ok: false, why: "big" }, { headers: CORS });
  const n = (k: string) => Number(fd.get(k) ?? 0);
  const s = n("s"), f = Math.max(1, n("from")), t = n("to"), type = n("type"), dur = n("dur"), errs = n("errs");
  const when = riyadh(new Date(n("at") || Date.now()));
  const day = when.toLocaleDateString("ar-SA", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const hm = `${AR(when.getUTCHours() % 12 || 12)}:${AR(String(when.getUTCMinutes()).padStart(2, "0"))} ${when.getUTCHours() < 12 ? "ص" : "م"}`;
  const notes = String(fd.get("notes") ?? "").slice(0, 600);
  const caption = [
    `🎙️ <b>تسميعكِ</b> — ${range(s, f, t)}`,
    `${TYPES[type] ?? ""} · ${durTxt(dur)} · ${day} ${hm}`,
    type === 0 ? "" : errs ? `ملاحظات المتابعة التلقائية: ${AR(errs)}` : "لم تُلحَظ أخطاء في المتابعة التلقائية ✓",
    notes ? esc(notes) : "",
  ].filter(Boolean).join("\n");
  const mime = file.type || "audio/webm";
  const voiceOk = /ogg|mp4|m4a|aac|mpeg|mp3/.test(mime);
  const ext = /mp4|m4a|aac/.test(mime) ? "m4a" : /ogg/.test(mime) ? "ogg" : /mpeg|mp3/.test(mime) ? "mp3" : "webm";
  const out = new FormData();
  out.append("chat_id", String(prof.telegram_chat_id));
  out.append("caption", caption.slice(0, 1000));
  out.append("parse_mode", "HTML");
  if (dur) out.append("duration", String(Math.round(dur)));
  out.append(voiceOk ? "voice" : "document", new Blob([await file.arrayBuffer()], { type: mime }), `mathani-${s}-${f}-${t}.${ext}`);
  const r = await (await fetch(`${TG}/${voiceOk ? "sendVoice" : "sendDocument"}`, { method: "POST", body: out })).json().catch(() => ({ ok: false }));
  if (!r.ok) console.error("rec send", JSON.stringify(r));
  return Response.json({ ok: !!r.ok }, { headers: CORS });
}

// ---------- نقطة الدخول ----------
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return new Response("ok");
  try {
    if (req.headers.get("x-dn-job") === "rec") return await onRecording(req);
    if (HOOK && req.headers.get("x-telegram-bot-api-secret-token") === HOOK) {
      await onUpdate(await req.json());
      return new Response("ok");
    }
    if (HOOK && req.headers.get("x-dn-secret") === HOOK) {
      const b = await req.json();
      let res: unknown = "ok";
      if (b.job === "submitted") await onSubmitted(b.id);
      else if (b.job === "graded") await onGraded(b.id);
      else if (b.job === "hourly") res = await hourly(b.force);
      else if (b.job === "setup") res = await tg("setWebhook", { url: `${SB}/functions/v1/tg-bot`, secret_token: HOOK, allowed_updates: ["message"], drop_pending_updates: true });
      else if (b.job === "me") res = await tg("getMe", {});
      else if (b.job === "photo") { // صورة البوت من أيقونة التطبيق
        const fd = new FormData();
        fd.append("photo", JSON.stringify({ type: "static", photo: "attach://p" }));
        fd.append("p", new Blob([await (await fetch(b.url)).arrayBuffer()], { type: "image/png" }), "p.png");
        res = await (await fetch(`${TG}/setMyProfilePhoto`, { method: "POST", body: fd })).json();
      }
      else if (b.job === "update") { await onUpdate(b.update); } // اختبار
      else if (b.job === "call") res = await tg(b.method, b.params ?? {}); // إعداد البوت من لوحة التحكم
      return Response.json(res, { headers: CORS });
    }
    return new Response("forbidden", { status: 403 });
  } catch (e) {
    console.error(e);
    return new Response("error: " + String((e as Error)?.message ?? e).slice(0, 300), { status: 200, headers: CORS }); // لا نجعل تيليجرام يعيد المحاولة بلا نهاية
  }
});
