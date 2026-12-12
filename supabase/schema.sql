-- دينيه: جداول قاعدة البيانات (Supabase)
-- كل الجداول تبدأ بـ dn_ عشان ما تتداخل مع أي شي ثاني في نفس المشروع.
-- الدخول بدون إيميل: Supabase Anonymous Sign-ins (لازم تتفعل من Authentication > Sign In / Providers).

create table if not exists public.dn_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null default 'hifz_tajweed' check (kind in ('hifz','hifz_tajweed')),
  code text not null unique check (code ~ '^[0-9]{4}$'),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  wird jsonb not null default '{"s":1,"from":1,"to":7}',
  question text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.dn_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  role text not null default 'student' check (role in ('student','teacher')),
  group_id uuid references public.dn_groups(id) on delete set null,
  telegram_chat_id bigint,
  created_at timestamptz not null default now()
);

create table if not exists public.dn_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  group_id uuid references public.dn_groups(id) on delete set null,
  type smallint not null check (type between 0 and 3),
  surah smallint not null, from_ayah smallint not null, to_ayah smallint not null,
  audio_path text,
  status text not null default 'pending' check (status in ('pending','graded')),
  grade jsonb,
  created_at timestamptz not null default now(),
  graded_at timestamptz
);

create table if not exists public.dn_user_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  memorized jsonb not null default '{}',   -- {"1:2": timestamp}
  reflections jsonb not null default '{}', -- خاصة بالحافظة
  activity jsonb not null default '{}',    -- {"2026-12-10": 3}
  updated_at timestamptz not null default now()
);

alter table public.dn_groups enable row level security;
alter table public.dn_profiles enable row level security;
alter table public.dn_submissions enable row level security;
alter table public.dn_user_data enable row level security;

-- مساعد: هل المستخدمة معلمة هذي الحلقة؟
create or replace function public.dn_is_teacher(g uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists(select 1 from dn_groups where id = g and teacher_id = auth.uid()) $$;

create or replace function public.dn_my_group() returns uuid
language sql stable security definer set search_path = public as
$$ select group_id from dn_profiles where id = auth.uid() $$;

-- الحلقات
create policy dn_groups_read on public.dn_groups for select using (teacher_id = auth.uid() or id = public.dn_my_group());
create policy dn_groups_insert on public.dn_groups for insert with check (teacher_id = auth.uid());
create policy dn_groups_update on public.dn_groups for update using (teacher_id = auth.uid());
create policy dn_groups_delete on public.dn_groups for delete using (teacher_id = auth.uid());

-- الملفات الشخصية: الحافظة تشوف نفسها، والمعلمة تشوف حافظات حلقتها
create policy dn_profiles_read on public.dn_profiles for select using (id = auth.uid() or public.dn_is_teacher(group_id));
create policy dn_profiles_insert on public.dn_profiles for insert with check (id = auth.uid());
create policy dn_profiles_update on public.dn_profiles for update using (id = auth.uid());

-- التسميعات
create policy dn_subs_read on public.dn_submissions for select using (user_id = auth.uid() or public.dn_is_teacher(group_id));
create policy dn_subs_insert on public.dn_submissions for insert with check (user_id = auth.uid());
create policy dn_subs_grade on public.dn_submissions for update using (public.dn_is_teacher(group_id));

-- بيانات الحافظة الخاصة
create policy dn_ud_all on public.dn_user_data for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- الانضمام برمز الحلقة (٤ أرقام) بدون ما تنكشف قائمة الحلقات
create or replace function public.dn_join_group(p_code text) returns uuid
language plpgsql security definer set search_path = public as
$$
declare g uuid;
begin
  select id into g from dn_groups where code = p_code;
  if g is null then return null; end if;
  update dn_profiles set group_id = g where id = auth.uid();
  return g;
end $$;
grant execute on function public.dn_join_group(text) to authenticated;

-- إنشاء رمز فريد لحلقة جديدة
create or replace function public.dn_new_code() returns text
language plpgsql security definer set search_path = public as
$$
declare c text;
begin
  loop
    c := lpad((floor(random()*9000)+1000)::int::text, 4, '0');
    exit when not exists(select 1 from dn_groups where code = c);
  end loop;
  return c;
end $$;
grant execute on function public.dn_new_code() to authenticated;

-- تخزين التسجيلات الصوتية (خاص). تنحذف بعد ١٤ يوم من التقييم عشان ما يمتلئ الحد المجاني (١ قيقا).
insert into storage.buckets (id, name, public) values ('dn-audio', 'dn-audio', false) on conflict do nothing;
create policy dn_audio_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'dn-audio' and (storage.foldername(name))[1] = auth.uid()::text);
create policy dn_audio_read on storage.objects for select to authenticated
  using (bucket_id = 'dn-audio' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists(select 1 from public.dn_submissions s where s.audio_path = name and public.dn_is_teacher(s.group_id))
  ));

-- صلاحيات الوصول عبر الـAPI (الإتاحة التلقائية للجداول مقفلة في هذا المشروع، والحماية الفعلية من سياسات RLS فوق)
grant usage on schema public to anon, authenticated;
grant select, insert, update on public.dn_groups, public.dn_profiles, public.dn_submissions to authenticated;
grant select, insert, update, delete on public.dn_user_data to authenticated;
grant execute on function public.dn_is_teacher(uuid), public.dn_my_group() to authenticated;

-- إضافة ١٠ ديسمبر: اسم المعلمة يظهر للحافظات
alter table public.dn_groups add column if not exists teacher_name text not null default '';

-- تلميحات أثناء التسميع (١٠ ديسمبر)
alter table public.dn_submissions add column if not exists hints jsonb not null default '[]'::jsonb;
alter table public.dn_submissions add column if not exists meta jsonb not null default '{}'::jsonb;

-- رقم الجوال (١٠ ديسمبر): خاص بصاحبته فقط، والبوت يقرؤه بمفتاح الخدمة لربط تيليجرام
create table if not exists public.dn_contacts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  phone text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.dn_contacts enable row level security;
drop policy if exists dn_contacts_self on public.dn_contacts;
create policy dn_contacts_self on public.dn_contacts for all using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update on public.dn_contacts to authenticated;

-- المنافسات (١٠ ديسمبر)
create table if not exists public.dn_competitions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.dn_groups(id) on delete cascade,
  title text not null,
  period text not null check (period in ('day','week','month','year')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  members uuid[] not null default '{}',
  criteria jsonb not null default '{"progress":true,"sessions":true,"duration":true}',
  created_at timestamptz not null default now()
);
alter table public.dn_competitions enable row level security;
create policy dn_comp_read on public.dn_competitions for select using (group_id = public.dn_my_group() or public.dn_is_teacher(group_id));
create policy dn_comp_insert on public.dn_competitions for insert with check (public.dn_is_teacher(group_id));
create policy dn_comp_update on public.dn_competitions for update using (public.dn_is_teacher(group_id));
grant select, insert, update on public.dn_competitions to authenticated;
create or replace function public.dn_comp_stats(p_id uuid)
returns table(user_id uuid, name text, sessions int, practice int, ayat numeric, dur int)
language sql stable security definer set search_path = public as $$
  with c as (select * from dn_competitions where id = p_id and (group_id = dn_my_group() or dn_is_teacher(group_id)))
  select p.id, p.name,
    count(s.id)::int,
    coalesce(sum(coalesce((s.meta->>'practice')::int, 0)), 0)::int,
    coalesce(sum((s.to_ayah - s.from_ayah + 1) * coalesce((s.grade->>'score')::numeric, 0) / 100), 0),
    coalesce(sum(coalesce((s.meta->>'dur')::int, 0)), 0)::int
  from c
  join dn_groups g on g.id = c.group_id
  join dn_profiles p on p.group_id = c.group_id and p.id <> g.teacher_id and (cardinality(c.members) = 0 or p.id = any(c.members))
  left join dn_submissions s on s.user_id = p.id and s.group_id = c.group_id and s.created_at >= c.starts_at and s.created_at < c.ends_at
  group by p.id, p.name
$$;
revoke all on function public.dn_comp_stats(uuid) from public, anon;
grant execute on function public.dn_comp_stats(uuid) to authenticated;
grant select, insert, update, delete on public.dn_competitions, public.dn_contacts to service_role;
