-- kmed-archive 30 : 프로필 사진 · 스터디 그룹
--  여러 번 실행해도 괜찮음

-- =========================================================
-- 공부 기록에 시간대 표시 (얼리버드 · 올빼미 배지용)
--  hours : 한국 시간 몇 시에 풀었는지 비트로 (0시 = 1, 1시 = 2, …)
-- =========================================================
alter table public.study_log add column if not exists hours int not null default 0;

create or replace function public.study_log_bump() returns trigger
language plpgsql security definer set search_path = public as $$
declare t timestamp := now() at time zone 'Asia/Seoul';
begin
  if new.status is null then return new; end if;
  if tg_op = 'UPDATE' and new.status is not distinct from old.status and new.updated_at - old.updated_at < interval '1 minute' then return new; end if;
  insert into study_log (user_id, day, n, hours) values (new.user_id, t::date, 1, 1 << extract(hour from t)::int)
  on conflict (user_id, day) do update set n = study_log.n + 1, hours = study_log.hours | excluded.hours;
  return new;
end $$;

-- =========================================================
-- 표
-- =========================================================
create table if not exists public.avatars (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  img        text not null check (length(img) < 90000),
  updated_at timestamptz not null default now()
);

create table if not exists public.study_groups (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 20),
  emoji      text not null default '🌿',
  tint       text not null default '#FFE7A3',
  photo      text check (photo is null or length(photo) < 90000),
  goal       int  not null default 1000 check (goal between 10 and 100000),
  owner      uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id  uuid not null references public.study_groups(id) on delete cascade,
  user_id   uuid not null references public.profiles(id) on delete cascade,
  color     int  not null default 0,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists group_members_user on public.group_members (user_id);

create table if not exists public.group_invites (
  group_id   uuid not null references public.study_groups(id) on delete cascade,
  to_user    uuid not null references public.profiles(id) on delete cascade,
  from_user  uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (group_id, to_user)
);
create index if not exists group_invites_to on public.group_invites (to_user);

-- 소식 : join 참여 / pass 추월 / streak 연속 / hundred 하루 100문제 / goal 목표 달성 / poke 콕
create table if not exists public.group_events (
  id         bigserial primary key,
  group_id   uuid not null references public.study_groups(id) on delete cascade,
  kind       text not null,
  actor      uuid references public.profiles(id) on delete cascade,
  target     uuid references public.profiles(id) on delete cascade,
  n          int,
  created_at timestamptz not null default now()
);
create index if not exists group_events_g on public.group_events (group_id, created_at desc);

create table if not exists public.group_reacts (
  event_id bigint not null references public.group_events(id) on delete cascade,
  user_id  uuid   not null references public.profiles(id) on delete cascade,
  emoji    text   not null check (emoji in ('😱','👏','🔥','😂')),
  primary key (event_id, user_id, emoji)
);

-- 과목별 진도 (각자 앱이 계산해서 올림)
create table if not exists public.progress_snap (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  range_id   uuid references public.ranges(id) on delete set null,
  pct        int  not null check (pct between 0 and 100),
  updated_at timestamptz not null default now(),
  primary key (user_id, subject_id)
);

-- =========================================================
-- 권한
-- =========================================================
create or replace function public.is_member(g uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from group_members where group_id = g and user_id = auth.uid()) $$;

create or replace function public.is_groupmate(u uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select u = auth.uid() or exists (select 1 from group_members a join group_members b on a.group_id = b.group_id
                                    where a.user_id = auth.uid() and b.user_id = u) $$;

alter table public.avatars        enable row level security;
alter table public.study_groups   enable row level security;
alter table public.group_members  enable row level security;
alter table public.group_invites  enable row level security;
alter table public.group_events   enable row level security;
alter table public.group_reacts   enable row level security;
alter table public.progress_snap  enable row level security;

drop policy if exists p_sel on public.avatars;
create policy p_sel on public.avatars for select using (public.is_groupmate(user_id));
drop policy if exists p_sel on public.study_groups;
create policy p_sel on public.study_groups for select using (public.is_member(id) or exists (select 1 from group_invites i where i.group_id = id and i.to_user = auth.uid()));
drop policy if exists p_sel on public.group_members;
create policy p_sel on public.group_members for select using (public.is_member(group_id));
drop policy if exists p_sel on public.group_invites;
create policy p_sel on public.group_invites for select using (to_user = auth.uid() or public.is_member(group_id));
drop policy if exists p_sel on public.group_events;
create policy p_sel on public.group_events for select using (public.is_member(group_id));
drop policy if exists p_sel on public.group_reacts;
create policy p_sel on public.group_reacts for select using (exists (select 1 from group_events e where e.id = event_id and public.is_member(e.group_id)));
drop policy if exists p_sel on public.progress_snap;
create policy p_sel on public.progress_snap for select using (public.is_groupmate(user_id));

-- =========================================================
-- 내 사진
-- =========================================================
create or replace function public.set_avatar(p_img text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'login'; end if;
  if p_img is null or p_img = '' then delete from avatars where user_id = auth.uid(); return; end if;
  if p_img not like 'data:image/%' then raise exception '사진 형식이 아닙니다'; end if;
  insert into avatars (user_id, img) values (auth.uid(), p_img)
  on conflict (user_id) do update set img = excluded.img, updated_at = now();
end $$;

-- 과목별 진도 올리기 : [{subject_id, range_id, pct}]
create or replace function public.set_progress(p_items jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  insert into progress_snap (user_id, subject_id, range_id, pct)
  select auth.uid(), (x->>'subject_id')::uuid, nullif(x->>'range_id', '')::uuid, greatest(0, least(100, (x->>'pct')::int))
  from jsonb_array_elements(p_items) x
  where exists (select 1 from subjects s where s.id = (x->>'subject_id')::uuid)
  on conflict (user_id, subject_id) do update set range_id = excluded.range_id, pct = excluded.pct, updated_at = now()
  where progress_snap.pct is distinct from excluded.pct or progress_snap.range_id is distinct from excluded.range_id;
end $$;

-- =========================================================
-- 그룹 만들기 · 바꾸기 · 나가기
-- =========================================================
create or replace function public.group_free_color(g uuid) returns int
language sql stable security definer set search_path = public as
$$ select coalesce(min(c), 0) from generate_series(0, 9) c where c not in (select color from group_members where group_id = g) $$;

create or replace function public.create_group(p_name text, p_emoji text, p_tint text, p_goal int) returns uuid
language plpgsql security definer set search_path = public as $$
declare gid uuid;
begin
  if auth.uid() is null then raise exception 'login'; end if;
  if (select count(*) from group_members where user_id = auth.uid()) >= 5 then raise exception '스터디는 5개까지 들어갈 수 있습니다'; end if;
  insert into study_groups (name, emoji, tint, goal, owner)
  values (trim(p_name), coalesce(nullif(p_emoji, ''), '🌿'), coalesce(nullif(p_tint, ''), '#FFE7A3'), coalesce(p_goal, 1000), auth.uid())
  returning id into gid;
  insert into group_members (group_id, user_id, color) values (gid, auth.uid(), 0);
  return gid;
end $$;

create or replace function public.update_group(p_group uuid, p_name text, p_emoji text, p_tint text, p_photo text, p_goal int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_member(p_group) then raise exception '스터디 멤버가 아닙니다'; end if;
  if p_photo is not null and p_photo <> '' and p_photo not like 'data:image/%' then raise exception '사진 형식이 아닙니다'; end if;
  update study_groups set
    name  = coalesce(nullif(trim(p_name), ''), name),
    emoji = coalesce(nullif(p_emoji, ''), emoji),
    tint  = coalesce(nullif(p_tint, ''), tint),
    photo = case when p_photo is null then photo when p_photo = '' then null else p_photo end,
    goal  = coalesce(p_goal, goal)
  where id = p_group;
end $$;

create or replace function public.leave_group(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
declare nxt uuid;
begin
  delete from group_members where group_id = p_group and user_id = auth.uid();
  if not exists (select 1 from group_members where group_id = p_group) then
    delete from study_groups where id = p_group; return;
  end if;
  if (select owner from study_groups where id = p_group) is not distinct from auth.uid() then
    select user_id into nxt from group_members where group_id = p_group order by joined_at limit 1;
    update study_groups set owner = nxt where id = p_group;
  end if;
end $$;

create or replace function public.kick_member(p_group uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if (select owner from study_groups where id = p_group) is distinct from auth.uid() then raise exception '만든 사람만 내보낼 수 있습니다'; end if;
  if p_user = auth.uid() then raise exception '자기 자신은 내보낼 수 없습니다'; end if;
  delete from group_members where group_id = p_group and user_id = p_user;
end $$;

-- =========================================================
-- 초대
-- =========================================================
-- 아이디를 정확히 입력한 경우에만 찾음
create or replace function public.find_user(p_username text) returns table (id uuid, name text, username text, grade int, avatar text)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.username, public.effective_grade(p.student_no, p.grade_override, p.grade_set_year), a.img
  from profiles p left join avatars a on a.user_id = p.id
  where auth.uid() is not null and lower(p.username) = lower(trim(p_username)) and p.id <> auth.uid()
  limit 1
$$;

create or replace function public.invite_user(p_group uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g record; who text;
begin
  if not is_member(p_group) then raise exception '스터디 멤버가 아닙니다'; end if;
  if exists (select 1 from group_members where group_id = p_group and user_id = p_user) then raise exception '이미 함께하고 있습니다'; end if;
  if (select count(*) from group_members where group_id = p_group) + (select count(*) from group_invites where group_id = p_group) >= 10 then
    raise exception '스터디는 10명까지입니다'; end if;
  select * into g from study_groups where id = p_group;
  select coalesce(nullif(name, ''), username) into who from profiles where id = auth.uid();
  insert into group_invites (group_id, to_user, from_user) values (p_group, p_user, auth.uid())
  on conflict (group_id, to_user) do nothing;
  if found then
    insert into notifications (user_id, kind, title, body, link, ref, actor)
    values (p_user, 'study', '스터디 초대', who || '님이 ' || g.name || '에 초대했습니다', '#/study', p_group, who);
  end if;
end $$;

create or replace function public.cancel_invite(p_group uuid, p_user uuid) returns void
language sql security definer set search_path = public as
$$ delete from group_invites where group_id = p_group and to_user = p_user and public.is_member(p_group) $$;

create or replace function public.answer_invite(p_group uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from group_invites where group_id = p_group and to_user = auth.uid()) then raise exception '초대가 없습니다'; end if;
  delete from group_invites where group_id = p_group and to_user = auth.uid();
  if not p_accept then return; end if;
  if (select count(*) from group_members where user_id = auth.uid()) >= 5 then raise exception '스터디는 5개까지 들어갈 수 있습니다'; end if;
  insert into group_members (group_id, user_id, color) values (p_group, auth.uid(), group_free_color(p_group))
  on conflict do nothing;
  insert into group_events (group_id, kind, actor) values (p_group, 'join', auth.uid());
end $$;

-- =========================================================
-- 콕 찌르기 (같은 사람은 하루 한 번)
-- =========================================================
create or replace function public.poke(p_group uuid, p_user uuid, p_line text) returns void
language plpgsql security definer set search_path = public as $$
declare who text; today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if not is_member(p_group) or not exists (select 1 from group_members where group_id = p_group and user_id = p_user) then raise exception '스터디 멤버가 아닙니다'; end if;
  if p_user = auth.uid() then raise exception '자기 자신은 찌를 수 없습니다'; end if;
  if exists (select 1 from group_events where group_id = p_group and kind = 'poke' and actor = auth.uid() and target = p_user
             and (created_at at time zone 'Asia/Seoul')::date = today) then raise exception '오늘은 이미 찔렀습니다'; end if;
  select coalesce(nullif(name, ''), username) into who from profiles where id = auth.uid();
  insert into group_events (group_id, kind, actor, target) values (p_group, 'poke', auth.uid(), p_user);
  insert into notifications (user_id, kind, title, body, link, ref, actor)
  values (p_user, 'study', '콕', coalesce(nullif(left(p_line, 80), ''), who || '님이 콕 찔렀습니다'), '#/study/' || p_group, p_group, who);
end $$;

create or replace function public.react_event(p_event bigint, p_emoji text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from group_events e where e.id = p_event and is_member(e.group_id)) then raise exception '스터디 멤버가 아닙니다'; end if;
  delete from group_reacts where event_id = p_event and user_id = auth.uid() and emoji = p_emoji;
  if not found then insert into group_reacts (event_id, user_id, emoji) values (p_event, auth.uid(), p_emoji); end if;
end $$;

-- =========================================================
-- 보기 : 내 스터디 목록 · 스터디 한 곳의 모든 정보
-- =========================================================
create or replace function public.my_groups() returns jsonb
language sql stable security definer set search_path = public as $$
  with ws as (select date_trunc('week', (now() at time zone 'Asia/Seoul')::date)::date d)
  select jsonb_build_object(
    'groups', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'emoji', g.emoji, 'tint', g.tint, 'photo', g.photo, 'goal', g.goal,
        'members', (select jsonb_agg(jsonb_build_object('id', p.id, 'name', coalesce(nullif(p.name, ''), p.username), 'color', m.color, 'avatar', a.img,
                      'week', (select coalesce(sum(l.n), 0) from study_log l, ws where l.user_id = m.user_id and l.day >= ws.d)) order by m.joined_at)
                    from group_members m join profiles p on p.id = m.user_id left join avatars a on a.user_id = m.user_id
                    where m.group_id = g.id)) order by mm.joined_at)
      from group_members mm join study_groups g on g.id = mm.group_id where mm.user_id = auth.uid()), '[]'::jsonb),
    'invites', coalesce((
      select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'emoji', g.emoji, 'tint', g.tint, 'photo', g.photo,
        'from', (select coalesce(nullif(name, ''), username) from profiles where id = i.from_user),
        'count', (select count(*) from group_members where group_id = g.id)) order by i.created_at desc)
      from group_invites i join study_groups g on g.id = i.group_id where i.to_user = auth.uid()), '[]'::jsonb))
$$;

create or replace function public.group_board(p_group uuid, p_from date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_group) then return null; end if;
  return jsonb_build_object(
    'group', (select to_jsonb(g) from study_groups g where g.id = p_group),
    'members', (select jsonb_agg(jsonb_build_object('id', p.id, 'name', coalesce(nullif(p.name, ''), p.username), 'username', p.username,
                  'color', m.color, 'joined_at', m.joined_at, 'avatar', a.img) order by m.joined_at)
                from group_members m join profiles p on p.id = m.user_id left join avatars a on a.user_id = m.user_id
                where m.group_id = p_group),
    'days', coalesce((select jsonb_agg(jsonb_build_object('u', l.user_id, 'd', l.day, 'n', l.n, 'h', l.hours))
                from study_log l join group_members m on m.user_id = l.user_id and m.group_id = p_group
                where l.day >= p_from), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(x order by x->>'at' desc) from (
                select jsonb_build_object('id', e.id, 'kind', e.kind, 'actor', e.actor, 'target', e.target, 'n', e.n, 'at', e.created_at,
                  'reacts', coalesce((select jsonb_agg(jsonb_build_object('e', r.emoji, 'u', r.user_id)) from group_reacts r where r.event_id = e.id), '[]'::jsonb)) x
                from group_events e where e.group_id = p_group and e.created_at > now() - interval '14 days'
                order by e.created_at desc limit 30) t), '[]'::jsonb),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', coalesce(nullif(p.name, ''), p.username), 'avatar', a.img))
                from group_invites i join profiles p on p.id = i.to_user left join avatars a on a.user_id = p.id
                where i.group_id = p_group), '[]'::jsonb),
    'progress', coalesce((select jsonb_agg(jsonb_build_object('u', s.user_id, 's', s.subject_id, 'p', s.pct))
                from progress_snap s join group_members m on m.user_id = s.user_id and m.group_id = p_group), '[]'::jsonb));
end $$;

-- =========================================================
-- 소식 자동 기록 : 공부 기록이 늘 때 추월 · 연속 · 100문제 · 목표 달성
-- =========================================================
create or replace function public.study_log_events() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  delta int := new.n - coalesce(case when tg_op = 'UPDATE' then old.n end, 0);
  ws date := date_trunc('week', new.day)::date;
  mine int; before int; r record; streak int := 0; gtot int; goal int;
begin
  if delta <= 0 or not exists (select 1 from group_members where user_id = new.user_id) then return new; end if;
  select coalesce(sum(n), 0) into mine from study_log where user_id = new.user_id and day >= ws and day <= new.day;
  before := mine - delta;

  -- 연속 (그날 첫 공부일 때 한 번)
  if coalesce(case when tg_op = 'UPDATE' then old.n end, 0) = 0 then
    select count(*) into streak from (
      select new.day - day as gap, row_number() over (order by day desc) - 1 as rn
      from study_log where user_id = new.user_id and n > 0 and day <= new.day) s
    where gap = rn;
  end if;

  for r in select group_id from group_members where user_id = new.user_id loop
    -- 추월
    insert into group_events (group_id, kind, actor, target, n)
    select r.group_id, 'pass', new.user_id, o.user_id,
           1 + (select count(*) from group_members m2 where m2.group_id = r.group_id and m2.user_id <> new.user_id
                and (select coalesce(sum(n), 0) from study_log where user_id = m2.user_id and day >= ws) > mine)
    from (select m.user_id, (select coalesce(sum(n), 0) from study_log l where l.user_id = m.user_id and l.day >= ws) w
          from group_members m where m.group_id = r.group_id and m.user_id <> new.user_id) o
    where o.w > 0 and o.w >= before and o.w < mine
      and not exists (select 1 from group_events e where e.group_id = r.group_id and e.kind = 'pass' and e.actor = new.user_id
                      and e.target = o.user_id and e.created_at > now() - interval '3 hours');

    if streak >= 3 then
      insert into group_events (group_id, kind, actor, n) values (r.group_id, 'streak', new.user_id, streak);
    end if;
    if new.n >= 100 and new.n - delta < 100 then
      insert into group_events (group_id, kind, actor, n) values (r.group_id, 'hundred', new.user_id, new.n);
    end if;
    select g.goal into goal from study_groups g where g.id = r.group_id;
    select coalesce(sum(l.n), 0) into gtot from study_log l join group_members m on m.user_id = l.user_id and m.group_id = r.group_id where l.day >= ws;
    if gtot >= goal and gtot - delta < goal then
      insert into group_events (group_id, kind, actor, n) values (r.group_id, 'goal', new.user_id, goal);
    end if;
  end loop;
  return new;
end $$;
drop trigger if exists trg_study_log_events on public.study_log;
create trigger trg_study_log_events after insert or update of n on public.study_log
  for each row execute function public.study_log_events();

-- 오래된 소식 정리
create or replace function public.group_events_cleanup() returns void
language sql security definer set search_path = public as
$$ delete from group_events where created_at < now() - interval '60 days' $$;
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'group_events_cleanup';
    perform cron.schedule('group_events_cleanup', '30 19 * * *', 'select public.group_events_cleanup()');
  end if;
end $$;

-- =========================================================
grant select on public.avatars, public.study_groups, public.group_members, public.group_invites,
  public.group_events, public.group_reacts, public.progress_snap to authenticated;
grant execute on function public.set_avatar(text), public.set_progress(jsonb), public.create_group(text, text, text, int),
  public.update_group(uuid, text, text, text, text, int), public.leave_group(uuid), public.kick_member(uuid, uuid),
  public.find_user(text), public.invite_user(uuid, uuid), public.cancel_invite(uuid, uuid), public.answer_invite(uuid, boolean),
  public.poke(uuid, uuid, text), public.react_event(bigint, text), public.my_groups(), public.group_board(uuid, date) to authenticated;
