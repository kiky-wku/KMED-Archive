-- kmed-archive 36 : 고른 과목만 보는 제한 계정
--  열람 범위 : own 자기 학년 / all 전체 / pick 관리자가 고른 과목만
--  pick 계정은 스터디, 아이디 검색, 건의에서 빠지고 고른 과목 소식만 받음
--  여러 번 실행해도 괜찮음

alter table public.profiles drop constraint if exists profiles_scope_check;
alter table public.profiles add constraint profiles_scope_check check (scope in ('all', 'own', 'pick'));

create table if not exists public.profile_subjects (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  primary key (user_id, subject_id)
);
alter table public.profile_subjects enable row level security;
drop policy if exists p_sel on public.profile_subjects;
create policy p_sel on public.profile_subjects for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists p_adm on public.profile_subjects;
create policy p_adm on public.profile_subjects for all using (public.is_admin()) with check (public.is_admin());

-- 이 사람이 이 과목을 볼 수 있나
create or replace function public.user_sees_subject(uid uuid, sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p, subjects s
    where p.id = uid and s.id = sid
      and (p.role = 'admin' or p.scope = 'all'
           or (p.scope = 'own' and s.grade = public.effective_grade(p.student_no, p.grade_override, p.grade_set_year))
           or (p.scope = 'pick' and exists (select 1 from profile_subjects ps where ps.user_id = p.id and ps.subject_id = s.id)))
  )
$$;

create or replace function public.can_view_subject(sid uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select public.user_sees_subject(auth.uid(), sid) $$;

create or replace function public.is_limited() returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from profiles where id = auth.uid() and scope = 'pick' and role <> 'admin') $$;

-- 새 자료 알림 : 그 과목을 볼 수 있는 사람만
create or replace function public.files_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare s record; who text;
begin
  if tg_op = 'UPDATE' and new.key is not distinct from old.key then return new; end if;
  select * into s from subjects where id = new.subject_id;
  select name into who from profiles where id = auth.uid();
  insert into notifications (user_id, kind, title, body, link, ref, actor)
  select p.id, 'upload',
         s.name || case when tg_op = 'INSERT' then ' 새 자료' else ' 자료 업데이트' end,
         coalesce(nullif(new.series, ''), new.filename) || case when new.mode = 'weekly' and new.week is not null then ' ' || new.week || '주차' else '' end,
         '#/s/' || new.subject_id || '?r=' || coalesce(new.range_id::text, '') || '&b=summary',
         new.id, who
  from profiles p
  where p.id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000')
    and public.user_sees_subject(p.id, s.id)
    and not exists (select 1 from notifications n where n.user_id = p.id and n.ref = new.id and n.read_at is null);
  return new;
end $$;

-- 전공 시험 알림도 볼 수 있는 과목만
create or replace function public.event_targets()
returns table (ref uuid, kind text, title text, at timestamptz, user_id uuid)
language sql stable security definer set search_path = public as $$
  select e.id, e.kind, e.title, e.at, e.user_id from events e where e.scope = 'me' and e.at > now()
  union all
  select e.id, e.kind, e.title, e.at, p.id from events e
    join profiles p on public.effective_grade(p.student_no, p.grade_override, p.grade_set_year) = e.grade
   where e.scope = 'grade' and e.at > now() and p.scope <> 'pick'
  union all
  select r.id, 'major', s.name || ' ' || r.name || case when r.name in ('중간', '기말') then '고사' else '' end, r.exam_at, p.id
    from ranges r join subjects s on s.id = r.subject_id
    join profiles p on public.user_sees_subject(p.id, s.id) and (p.scope = 'pick' or public.effective_grade(p.student_no, p.grade_override, p.grade_set_year) = s.grade)
   where r.exam_at is not null and r.exam_at > now()
$$;
revoke all on function public.event_targets() from public, anon, authenticated;

-- 아이디 검색 : 제한 계정은 찾지도, 찾아지지도 않음
create or replace function public.find_user(p_username text) returns table (id uuid, name text, username text, grade int, avatar text)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.username, public.effective_grade(p.student_no, p.grade_override, p.grade_set_year), a.img
  from profiles p left join avatars a on a.user_id = p.id
  where auth.uid() is not null and not public.is_limited() and p.scope <> 'pick'
    and lower(p.username) = lower(trim(p_username)) and p.id <> auth.uid()
  limit 1
$$;

-- 스터디 : 제한 계정은 만들 수 없음
create or replace function public.create_group(p_name text, p_emoji text, p_tint text, p_goal int) returns uuid
language plpgsql security definer set search_path = public as $$
declare gid uuid;
begin
  if auth.uid() is null then raise exception 'login'; end if;
  if public.is_limited() then raise exception '이 계정은 스터디를 쓸 수 없습니다'; end if;
  if (select count(*) from group_members where user_id = auth.uid()) >= 5 then raise exception '스터디는 5개까지 들어갈 수 있습니다'; end if;
  insert into study_groups (name, emoji, tint, goal, owner)
  values (trim(p_name), coalesce(nullif(p_emoji, ''), '🌿'), coalesce(nullif(p_tint, ''), '#FFE7A3'), coalesce(p_goal, 1000), auth.uid())
  returning id into gid;
  insert into group_members (group_id, user_id, color) values (gid, auth.uid(), 0);
  return gid;
end $$;

-- 건의 : 제한 계정은 건의(suggest)를 못 씀 (오타 제보는 됨)
do $$ begin
  if exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'reports') then
    drop policy if exists p_nolimit on public.reports;
    create policy p_nolimit on public.reports as restrictive for insert with check (kind <> 'suggest' or not public.is_limited());
  end if;
end $$;

grant select, insert, delete on public.profile_subjects to authenticated;
grant execute on function public.is_limited(), public.user_sees_subject(uuid, uuid) to authenticated;
