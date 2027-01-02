-- «الخيط الأبيض»: عدّاد البساط الكبير (١١٩٣ خيطًا).
-- جدول واحد ودالتان، كلها تبدأ بـ khayt_ ولا تمسّ جداول مثاني (dn_*).
-- لا أسماء ولا أرقام ولا عناوين: رقم الخيط، وموضعه، ونوعه، ويومه، وبصمة عشوائية للجهاز
-- (رمز يولّده المتصفح ثم يُحفظ md5 منه فقط) لتطبيق حدّ الثلاثة خيوط في اليوم.
-- الملف آمن للتكرار.

create table if not exists public.khayt_threads (
  n bigint primary key,                    -- رقم الخيط في البساط، متتابع بلا فجوات
  tid uuid not null unique,                -- معرّف الخيط من الجهاز: إعادة الإرسال لا تكرّر الخيط
  place smallint not null check (place between 0 and 4),   -- البيت، القروب، العمل، السوق، المجلس
  virtue smallint not null check (virtue between 0 and 3), -- ورع، اجتهاد، عفّة، سداد
  dev text not null,
  day date not null,
  created_at timestamptz not null default now()
);
create index if not exists khayt_threads_dev_day on public.khayt_threads (dev, day);
create index if not exists khayt_threads_created on public.khayt_threads (created_at);

-- لا وصول مباشر إلى الجدول: لا سياسات، ولا صلاحيات. الدالتان هما الباب الوحيد.
alter table public.khayt_threads enable row level security;
revoke all on public.khayt_threads from anon, authenticated;

create or replace function public.khayt_add(p_tid uuid, p_place int, p_virtue int, p_dev text, p_day date)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Riyadh')::date;
  v_day date;
  v_dev text;
  v_n bigint;
begin
  if p_tid is null or p_dev is null or length(p_dev) not between 16 and 80
     or p_place is null or p_place not between 0 and 4
     or p_virtue is null or p_virtue not between 0 and 3 then
    return json_build_object('ok', false, 'why', 'bad');
  end if;

  perform pg_catalog.pg_advisory_xact_lock(2551193);

  select t.n into v_n from public.khayt_threads t where t.tid = p_tid;
  if found then
    return json_build_object('ok', true, 'n', v_n, 'total', (select count(*) from public.khayt_threads));
  end if;

  -- خيط حُفظ في الجهاز قبل اليوم يُحسب على يومه
  v_day := least(v_today, greatest(coalesce(p_day, v_today), date '2027-01-02'));
  v_dev := md5('khayt:' || p_dev);

  if (select count(*) from public.khayt_threads t where t.dev = v_dev and t.day = v_day) >= 3 then
    return json_build_object('ok', false, 'why', 'day', 'total', (select count(*) from public.khayt_threads));
  end if;
  if (select count(*) from public.khayt_threads t where t.created_at > now() - interval '1 minute') >= 90 then
    return json_build_object('ok', false, 'why', 'busy', 'total', (select count(*) from public.khayt_threads));
  end if;

  select coalesce(max(t.n), 0) + 1 into v_n from public.khayt_threads t;
  insert into public.khayt_threads (n, tid, place, virtue, dev, day)
  values (v_n, p_tid, p_place, p_virtue, v_dev, v_day);

  return json_build_object('ok', true, 'n', v_n, 'total', (select count(*) from public.khayt_threads));
end $$;

create or replace function public.khayt_count()
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'total', count(*),
    'today', count(*) filter (where day = (now() at time zone 'Asia/Riyadh')::date)
  ) from public.khayt_threads
$$;

revoke all on function public.khayt_add(uuid, int, int, text, date) from public;
revoke all on function public.khayt_count() from public;
grant execute on function public.khayt_add(uuid, int, int, text, date) to anon, authenticated;
grant execute on function public.khayt_count() to anon, authenticated;

notify pgrst, 'reload schema';
