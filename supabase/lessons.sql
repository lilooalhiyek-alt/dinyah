-- مَثاني: دروس الحلقة (٢١ ديسمبر ٢٠٢٦)
-- معلمات مواد داخل الحلقة برمز خاص، ودروس صوتية/فيديو محفوظة للحلقة، ومسار لكل مادة
-- لا ينفتح فيه الدرس التالي إلا بعد السماع والنجاح في أسئلة الدرس.
-- يُشغَّل مرة واحدة في SQL Editor. آمن للتكرار.

-- ١) رمز المعلمات (٦ أرقام) لكل حلقة
alter table public.dn_groups add column if not exists staff_code text unique;

-- ٢) معلمات المواد
create table if not exists public.dn_group_teachers (
  group_id uuid not null references public.dn_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  subject text not null,
  name text not null default '',
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
alter table public.dn_group_teachers enable row level security;

-- هل المستخدمة من معلمات الحلقة (الأساسية أو معلمة مادة)؟
create or replace function public.dn_is_staff(g uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists(select 1 from dn_groups where id = g and teacher_id = auth.uid())
       or exists(select 1 from dn_group_teachers where group_id = g and user_id = auth.uid()) $$;
-- هل هي عضوة في الحلقة (حافظة أو معلمة)؟
create or replace function public.dn_in_group(g uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce(g = (select group_id from dn_profiles where id = auth.uid()), false) or public.dn_is_staff(g) $$;

drop policy if exists dn_gt_read on public.dn_group_teachers;
create policy dn_gt_read on public.dn_group_teachers for select using (public.dn_in_group(group_id));
drop policy if exists dn_gt_delete on public.dn_group_teachers;
create policy dn_gt_delete on public.dn_group_teachers for delete using (user_id = auth.uid() or public.dn_is_teacher(group_id));

-- المعلمة الأساسية: إنشاء/عرض رمز المعلمات
create or replace function public.dn_staff_code(p_group uuid) returns text
language plpgsql security definer set search_path = public as
$$
declare c text;
begin
  if not public.dn_is_teacher(p_group) then return null; end if;
  select staff_code into c from dn_groups where id = p_group;
  if c is null then
    loop
      c := lpad((floor(random()*900000)+100000)::int::text, 6, '0');
      exit when not exists(select 1 from dn_groups where staff_code = c);
    end loop;
    update dn_groups set staff_code = c where id = p_group;
  end if;
  return c;
end $$;

-- معلمة مادة تنضم برمز المعلمات
create or replace function public.dn_join_staff(p_code text, p_subject text, p_name text) returns uuid
language plpgsql security definer set search_path = public as
$$
declare g uuid;
begin
  if p_code !~ '^[0-9]{6}$' or coalesce(trim(p_subject), '') = '' then return null; end if;
  select id into g from dn_groups where staff_code = p_code;
  if g is null then return null; end if;
  insert into dn_group_teachers (group_id, user_id, subject, name) values (g, auth.uid(), trim(p_subject), coalesce(p_name, ''))
    on conflict (group_id, user_id) do update set subject = excluded.subject, name = excluded.name;
  update dn_profiles set group_id = g, role = 'teacher' where id = auth.uid();
  return g;
end $$;

-- ٣) الدروس
create table if not exists public.dn_lessons (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.dn_groups(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null default '',
  subject text not null,
  title text not null,
  note text not null default '',
  kind text not null default 'audio' check (kind in ('audio','video')),
  audio_path text,
  video_url text,
  duration_sec int not null default 0,
  ayat jsonb not null default '[]',     -- [{"s":2,"from":1,"to":5}]
  open boolean not null default false,   -- مفتوح للكل بلا شرط
  seq int not null default 0,            -- ترتيبه في مسار المادة
  qcount smallint not null default 0,    -- عدد الأسئلة (الأسئلة نفسها في جدول خاص)
  created_at timestamptz not null default now()
);
create index if not exists dn_lessons_group on public.dn_lessons (group_id, subject, seq);
alter table public.dn_lessons enable row level security;
drop policy if exists dn_lessons_read on public.dn_lessons;
create policy dn_lessons_read on public.dn_lessons for select using (public.dn_in_group(group_id));
drop policy if exists dn_lessons_insert on public.dn_lessons;
create policy dn_lessons_insert on public.dn_lessons for insert with check (author_id = auth.uid() and public.dn_is_staff(group_id));
drop policy if exists dn_lessons_update on public.dn_lessons;
create policy dn_lessons_update on public.dn_lessons for update using (author_id = auth.uid() or public.dn_is_teacher(group_id));
drop policy if exists dn_lessons_delete on public.dn_lessons;
create policy dn_lessons_delete on public.dn_lessons for delete using (author_id = auth.uid() or public.dn_is_teacher(group_id));

-- أسئلة الدرس: الإجابات الصحيحة لا تراها إلا المعلمات
create table if not exists public.dn_lesson_quiz (
  lesson_id uuid primary key references public.dn_lessons(id) on delete cascade,
  group_id uuid not null references public.dn_groups(id) on delete cascade,
  items jsonb not null default '[]'      -- [{"q":"...","o":["أ","ب","ج"],"a":1,"at":120}]
);
alter table public.dn_lesson_quiz enable row level security;
drop policy if exists dn_quiz_staff on public.dn_lesson_quiz;
create policy dn_quiz_staff on public.dn_lesson_quiz for all using (public.dn_is_staff(group_id)) with check (public.dn_is_staff(group_id));

-- الحافظة: الأسئلة بلا إجابات
create or replace function public.dn_lesson_questions(p_lesson uuid) returns jsonb
language sql stable security definer set search_path = public as
$$ select coalesce(jsonb_agg(jsonb_build_object('q', x->>'q', 'o', x->'o', 'at', x->'at') order by n), '[]'::jsonb)
   from dn_lesson_quiz z cross join lateral jsonb_array_elements(z.items) with ordinality as t(x, n)
   where z.lesson_id = p_lesson and public.dn_in_group(z.group_id) $$;

-- ٤) تقدّم الحافظات
create table if not exists public.dn_lesson_progress (
  lesson_id uuid not null references public.dn_lessons(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  group_id uuid not null references public.dn_groups(id) on delete cascade,
  pos int not null default 0,            -- آخر موضع (ثانية)
  heard int not null default 0,          -- ثوانٍ مسموعة فعلاً (بلا تقديم)
  listened boolean not null default false,
  passed boolean not null default false,
  score smallint,
  attempts smallint not null default 0,
  answers jsonb,                         -- آخر إجابات [1,0,2]
  unlocked boolean not null default false, -- فتحته المعلمة يدوياً
  updated_at timestamptz not null default now(),
  primary key (lesson_id, user_id)
);
alter table public.dn_lesson_progress enable row level security;
drop policy if exists dn_lp_self on public.dn_lesson_progress;
create policy dn_lp_self on public.dn_lesson_progress for select using (user_id = auth.uid() or public.dn_is_staff(group_id));
drop policy if exists dn_lp_ins on public.dn_lesson_progress;
create policy dn_lp_ins on public.dn_lesson_progress for insert with check ((user_id = auth.uid() and public.dn_in_group(group_id)) or public.dn_is_staff(group_id));
drop policy if exists dn_lp_upd on public.dn_lesson_progress;
create policy dn_lp_upd on public.dn_lesson_progress for update using (user_id = auth.uid() or public.dn_is_staff(group_id));

-- الحافظة لا تكتب النجاح أو الفتح بنفسها: النجاح من dn_submit_quiz فقط، والفتح من المعلمات فقط
create or replace function public.dn_lp_guard() returns trigger
language plpgsql security definer set search_path = public as
$$
begin
  if current_setting('dn.quiz', true) = '1' or public.dn_is_staff(new.group_id) then return new; end if;
  if tg_op = 'INSERT' then
    new.passed := false; new.score := null; new.attempts := 0; new.answers := null; new.unlocked := false;
  else
    new.passed := old.passed; new.score := old.score; new.attempts := old.attempts; new.answers := old.answers; new.unlocked := old.unlocked;
    new.group_id := old.group_id; new.lesson_id := old.lesson_id; new.user_id := old.user_id;
  end if;
  return new;
end $$;
drop trigger if exists dn_lp_guard on public.dn_lesson_progress;
create trigger dn_lp_guard before insert or update on public.dn_lesson_progress for each row execute function public.dn_lp_guard();

-- التصحيح في الخادم
create or replace function public.dn_submit_quiz(p_lesson uuid, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as
$$
declare z record; n int; ok int := 0; i int; wrong jsonb := '[]'::jsonb; need int; pass boolean;
begin
  select q.items, l.group_id into z from dn_lesson_quiz q join dn_lessons l on l.id = q.lesson_id where q.lesson_id = p_lesson;
  if not found or not public.dn_in_group(z.group_id) then return null; end if;
  n := jsonb_array_length(z.items);
  for i in 0 .. n - 1 loop
    if (p_answers->>i)::int = (z.items->i->>'a')::int then ok := ok + 1;
    else wrong := wrong || jsonb_build_array(i); end if;
  end loop;
  need := greatest(1, ceil(n * 2.0 / 3));
  perform set_config('dn.quiz', '1', true);
  pass := ok >= need;
  insert into dn_lesson_progress (lesson_id, user_id, group_id, passed, score, attempts, answers, updated_at)
    values (p_lesson, auth.uid(), z.group_id, pass, ok, 1, p_answers, now())
    on conflict (lesson_id, user_id) do update set
      passed = dn_lesson_progress.passed or excluded.passed,
      score = greatest(coalesce(dn_lesson_progress.score, 0), excluded.score),
      attempts = dn_lesson_progress.attempts + 1, answers = excluded.answers, updated_at = now();
  perform set_config('dn.quiz', '', true);
  return jsonb_build_object('ok', ok, 'n', n, 'pass', pass, 'wrong', wrong);
end $$;

-- لوحة المعلمة: صحة الإجابات لكل سؤال
create or replace function public.dn_quiz_stats(p_lesson uuid) returns jsonb
language sql stable security definer set search_path = public as
$$ select coalesce(jsonb_agg(jsonb_build_object('i', n - 1, 'right', r, 'total', t) order by n), '[]'::jsonb) from (
     select n, count(*) filter (where (p.answers->>(n - 1)::int)::int = (x->>'a')::int) r, count(p.answers) t
     from dn_lesson_quiz z cross join lateral jsonb_array_elements(z.items) with ordinality as e(x, n)
     left join dn_lesson_progress p on p.lesson_id = z.lesson_id and p.answers is not null
     where z.lesson_id = p_lesson and public.dn_is_staff(z.group_id) group by n) s $$;

-- قائمة الحافظات للمعلمات (أسماء فقط) ولوحة الدرس
create or replace function public.dn_group_members(p_group uuid) returns table (id uuid, name text)
language sql stable security definer set search_path = public as
$$ select p.id, p.name from dn_profiles p
   where p.group_id = p_group and public.dn_is_staff(p_group)
     and p.id not in (select teacher_id from dn_groups where id = p_group)
     and p.id not in (select user_id from dn_group_teachers where group_id = p_group) $$;

-- نسخ نصية للتخزين (اسم المجلد نص؛ لا نحوّله إلى uuid داخل السياسة)
create or replace function public.dn_staff_t(t text) returns boolean
language sql stable security definer set search_path = public as
$$ select exists(select 1 from dn_groups g where g.id::text = t and public.dn_is_staff(g.id)) $$;
create or replace function public.dn_member_t(t text) returns boolean
language sql stable security definer set search_path = public as
$$ select exists(select 1 from dn_groups g where g.id::text = t and public.dn_in_group(g.id)) $$;

-- ٥) تخزين الدروس (خاص بالحلقة): المسار group_id/lesson_id.ext
insert into storage.buckets (id, name, public, file_size_limit) values ('dn-lessons', 'dn-lessons', false, 52428800)
  on conflict (id) do update set file_size_limit = 52428800;
drop policy if exists dn_lessons_upload on storage.objects;
create policy dn_lessons_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'dn-lessons' and public.dn_staff_t((storage.foldername(name))[1]));
drop policy if exists dn_lessons_get on storage.objects;
create policy dn_lessons_get on storage.objects for select to authenticated
  using (bucket_id = 'dn-lessons' and public.dn_member_t((storage.foldername(name))[1]));
drop policy if exists dn_lessons_del on storage.objects;
create policy dn_lessons_del on storage.objects for delete to authenticated
  using (bucket_id = 'dn-lessons' and public.dn_staff_t((storage.foldername(name))[1]));

-- ٦) الصلاحيات
grant select, insert, update, delete on public.dn_lessons, public.dn_lesson_quiz to authenticated;
grant select, insert, update on public.dn_lesson_progress to authenticated;
grant select, delete on public.dn_group_teachers to authenticated;
grant execute on function public.dn_is_staff(uuid), public.dn_in_group(uuid), public.dn_staff_code(uuid),
  public.dn_join_staff(text, text, text), public.dn_lesson_questions(uuid), public.dn_submit_quiz(uuid, jsonb),
  public.dn_quiz_stats(uuid), public.dn_group_members(uuid), public.dn_staff_t(text), public.dn_member_t(text) to authenticated;
