-- kmed-archive 34 : 스터디 순위 점수
--  점수 = 문제 종류별 점수 + 공부 시간 1분당 2점 + 공부한 날 20점
--  문제 종류 : 한자, 플래시카드, 단어장 1 / 순서 맞추기 2 / 기출, 예상문제 3 / 해석 쓰기 4
--  공부 시간 : 문제를 하나라도 푼 5분 칸마다 5분
--  푼 문제 수(n)는 그대로 셈
--  여러 번 실행해도 괜찮음

alter table public.study_log add column if not exists pts  int not null default 0;
alter table public.study_log add column if not exists mins int not null default 0;
alter table public.study_log add column if not exists slot int not null default -1;

-- 예전 기록은 종류를 몰라서 1문제 1점으로
update public.study_log set pts = n where pts = 0 and n > 0;

create or replace function public.study_log_bump() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  t timestamp := now() at time zone 'Asia/Seoul';
  s int := ((extract(hour from t) * 60 + extract(minute from t)) / 5)::int;
  k text := to_jsonb(new)->>'kind';
  w int := case when tg_table_name = 'hanja_progress' then 1
                when k = 'um_order' then 2
                when k in ('past', 'pred') then 3
                when k = 'jung' then 4
                else 1 end;
begin
  if new.status is null then return new; end if;
  if tg_op = 'UPDATE' and new.status is not distinct from old.status and new.updated_at - old.updated_at < interval '1 minute' then return new; end if;
  insert into study_log (user_id, day, n, hours, pts, mins, slot)
  values (new.user_id, t::date, 1, 1 << extract(hour from t)::int, w, 5, s)
  on conflict (user_id, day) do update set
    n     = study_log.n + 1,
    hours = study_log.hours | excluded.hours,
    pts   = study_log.pts + excluded.pts,
    mins  = study_log.mins + case when study_log.slot = excluded.slot then 0 else 5 end,
    slot  = excluded.slot;
  return new;
end $$;

-- 하루 점수
create or replace function public.day_score(l public.study_log) returns int
language sql immutable as $$ select l.pts + l.mins * 2 + case when l.n > 0 then 20 else 0 end $$;

-- 목록 : 이번 주 점수
create or replace function public.my_groups() returns jsonb
language sql stable security definer set search_path = public as $$
  with ws as (select date_trunc('week', (now() at time zone 'Asia/Seoul')::date)::date d)
  select jsonb_build_object(
    'groups', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'emoji', g.emoji, 'tint', g.tint, 'photo', g.photo, 'goal', g.goal,
        'members', (select jsonb_agg(jsonb_build_object('id', p.id, 'name', coalesce(nullif(p.name, ''), p.username), 'color', m.color, 'avatar', a.img,
                      'week', (select coalesce(sum(public.day_score(l)), 0) from study_log l, ws where l.user_id = m.user_id and l.day >= ws.d)) order by m.joined_at)
                    from group_members m join profiles p on p.id = m.user_id left join avatars a on a.user_id = m.user_id
                    where m.group_id = g.id)) order by mm.joined_at)
      from group_members mm join study_groups g on g.id = mm.group_id where mm.user_id = auth.uid()), '[]'::jsonb),
    'invites', coalesce((
      select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'emoji', g.emoji, 'tint', g.tint, 'photo', g.photo,
        'from', (select coalesce(nullif(name, ''), username) from profiles where id = i.from_user),
        'count', (select count(*) from group_members where group_id = g.id)) order by i.created_at desc)
      from group_invites i join study_groups g on g.id = i.group_id where i.to_user = auth.uid()), '[]'::jsonb))
$$;

-- 스터디 한 곳 : 날마다 점수와 시간도 보냄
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
    'days', coalesce((select jsonb_agg(jsonb_build_object('u', l.user_id, 'd', l.day, 'n', l.n, 'h', l.hours, 's', public.day_score(l), 'm', l.mins))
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

-- 추월 소식도 점수로 (목표 달성, 100문제는 문제 수 그대로)
create or replace function public.study_log_events() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  delta int := new.n - coalesce(case when tg_op = 'UPDATE' then old.n end, 0);
  sdelta int := public.day_score(new) - coalesce(case when tg_op = 'UPDATE' then public.day_score(old) end, 0);
  ws date := date_trunc('week', new.day)::date;
  mine int; before int; r record; streak int := 0; gtot int; goal int;
begin
  if delta <= 0 or not exists (select 1 from group_members where user_id = new.user_id) then return new; end if;
  select coalesce(sum(public.day_score(l)), 0) into mine from study_log l where l.user_id = new.user_id and l.day >= ws and l.day <= new.day;
  before := mine - sdelta;

  if coalesce(case when tg_op = 'UPDATE' then old.n end, 0) = 0 then
    select count(*) into streak from (
      select new.day - day as gap, row_number() over (order by day desc) - 1 as rn
      from study_log where user_id = new.user_id and n > 0 and day <= new.day) s
    where gap = rn;
  end if;

  for r in select group_id from group_members where user_id = new.user_id loop
    insert into group_events (group_id, kind, actor, target, n)
    select r.group_id, 'pass', new.user_id, o.user_id,
           1 + (select count(*) from group_members m2 where m2.group_id = r.group_id and m2.user_id <> new.user_id
                and (select coalesce(sum(public.day_score(l)), 0) from study_log l where l.user_id = m2.user_id and l.day >= ws) > mine)
    from (select m.user_id, (select coalesce(sum(public.day_score(l)), 0) from study_log l where l.user_id = m.user_id and l.day >= ws) w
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
