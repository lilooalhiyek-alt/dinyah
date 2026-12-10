-- مثاني: بوت تيليجرام (١٠ ديسمبر ٢٠٢٦)
-- التوكن لا يُكتب هنا أبداً؛ هو سر في Edge Functions باسم TELEGRAM_BOT_TOKEN.

-- رموز الربط لمرة واحدة: التطبيق يطلب رمزاً ويفتح t.me/<البوت>?start=<الرمز>
create table if not exists public.dn_tg_links (
  token text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.dn_tg_links enable row level security;  -- لا سياسات: لا يصل إليه إلا مفتاح الخدمة

create or replace function public.dn_tg_link_token() returns text
language plpgsql security definer set search_path = public as
$$
declare t text;
begin
  if auth.uid() is null then return null; end if;
  delete from dn_tg_links where user_id = auth.uid() or created_at < now() - interval '1 day';
  t := 'L' || replace(gen_random_uuid()::text, '-', '');
  insert into dn_tg_links(token, user_id) values (t, auth.uid());
  return t;
end $$;
grant execute on function public.dn_tg_link_token() to authenticated;

-- هل حسابي مربوط بتيليجرام؟ (بدون كشف رقم المحادثة)
create or replace function public.dn_tg_linked() returns boolean
language sql stable security definer set search_path = public as
$$ select telegram_chat_id is not null from dn_profiles where id = auth.uid() $$;
grant execute on function public.dn_tg_linked() to authenticated;

-- رقم المحادثة يكتبه البوت فقط (المستخدمة لا تستطيع تغييره من التطبيق)
create or replace function public.dn_keep_chat_id() returns trigger
language plpgsql as
$$
begin
  if current_user in ('authenticated','anon') then
    new.telegram_chat_id := case when tg_op = 'UPDATE' then old.telegram_chat_id else null end;
  end if;
  return new;
end $$;
drop trigger if exists dn_keep_chat_id on public.dn_profiles;
create trigger dn_keep_chat_id before insert or update on public.dn_profiles
  for each row execute function public.dn_keep_chat_id();

-- وقت تذكير الورد لكل حلقة (بتوقيت الرياض، ساعة ٠–٢٣)
alter table public.dn_groups add column if not exists remind_hour smallint not null default 17 check (remind_hour between 0 and 23);

-- إعدادات خاصة (السر المشترك، رقم محادثة صاحبة المشروع) — بلا أي صلاحية للعامة
create table if not exists public.dn_private (key text primary key, value text not null);
alter table public.dn_private enable row level security;
revoke all on public.dn_private from anon, authenticated;

-- اشتراكات سنوية للتذكير قبل السداد
create table if not exists public.dn_renewals (
  id serial primary key,
  name text not null,
  due_date date not null,
  amount text not null default '',
  note text not null default ''
);
alter table public.dn_renewals enable row level security;
revoke all on public.dn_renewals from anon, authenticated;

-- استدعاء البوت من قاعدة البيانات
create extension if not exists pg_net;
create extension if not exists pg_cron;

create or replace function public.dn_tg_call(payload jsonb) returns void
language plpgsql security definer set search_path = public as
$$
begin
  perform net.http_post(
    url := 'https://gbyudwryjoprrzcbffif.supabase.co/functions/v1/tg-bot',
    headers := jsonb_build_object('Content-Type','application/json','x-dn-secret',(select value from dn_private where key='hook_secret')),
    body := payload,
    timeout_milliseconds := 10000);
end $$;
revoke all on function public.dn_tg_call(jsonb) from public, anon, authenticated;

-- عند اعتماد تسميع نهائي ← تنبيه المعلمة. عند التقييم ← تنبيه الحافظة.
create or replace function public.dn_sub_notify() returns trigger
language plpgsql security definer set search_path = public as
$$
begin
  if tg_op = 'INSERT' then
    if coalesce(new.meta->>'source','') <> 'telegram' then
      perform dn_tg_call(jsonb_build_object('job','submitted','id',new.id));
    end if;
  elsif new.status = 'graded' and old.status is distinct from 'graded' then
    perform dn_tg_call(jsonb_build_object('job','graded','id',new.id));
  end if;
  return new;
end $$;
drop trigger if exists dn_sub_notify on public.dn_submissions;
create trigger dn_sub_notify after insert or update of status on public.dn_submissions
  for each row execute function public.dn_sub_notify();

-- كل ساعة: تذكير الورد للحلقات التي حان وقتها، وملخص الخميس، وتذكير السداد
select cron.unschedule(jobname) from cron.job where jobname = 'dn-tg-hourly';
select cron.schedule('dn-tg-hourly', '0 * * * *', $$select public.dn_tg_call('{"job":"hourly"}'::jsonb)$$);

-- رقم الجوال (طلب ليلى ١٠ ديسمبر): التطبيق يحفظه في dn_contacts، والبوت يربط به عند مشاركة الرقم.
create or replace function public.dn_phone_key(p text) returns text language sql immutable as
$$ select nullif(right(regexp_replace(translate(coalesce(p,''), '٠١٢٣٤٥٦٧٨٩', '0123456789'), '\D', '', 'g'), 9), '') $$;
alter table public.dn_contacts add column if not exists phone_key text generated always as (public.dn_phone_key(phone)) stored;
create index if not exists dn_contacts_phone_key on public.dn_contacts(phone_key);

-- الإتاحة التلقائية مقفلة في المشروع، فالبوت (service_role) يحتاج صلاحيات صريحة
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- إعلان نتائج المنافسات عند انتهائها (البوت يستدعيها بمفتاح الخدمة)
alter table public.dn_competitions add column if not exists announced_at timestamptz;
create or replace function public.dn_comp_results(p_id uuid)
returns table(user_id uuid, name text, chat bigint, sessions int, practice int, ayat numeric, dur int)
language sql stable security definer set search_path = public as $$
  with c as (select * from dn_competitions where id = p_id)
  select p.id, p.name, p.telegram_chat_id,
    count(s.id)::int,
    coalesce(sum(coalesce((s.meta->>'practice')::int, 0)), 0)::int,
    coalesce(sum((s.to_ayah - s.from_ayah + 1) * coalesce((s.grade->>'score')::numeric, 0) / 100), 0),
    coalesce(sum(coalesce((s.meta->>'dur')::int, 0)), 0)::int
  from c
  join dn_groups g on g.id = c.group_id
  join dn_profiles p on p.group_id = c.group_id and p.id <> g.teacher_id and (cardinality(c.members) = 0 or p.id = any(c.members))
  left join dn_submissions s on s.user_id = p.id and s.group_id = c.group_id and s.created_at >= c.starts_at and s.created_at < c.ends_at
  group by p.id, p.name, p.telegram_chat_id
$$;
revoke all on function public.dn_comp_results(uuid) from public, anon, authenticated;
grant execute on function public.dn_comp_results(uuid) to service_role;
