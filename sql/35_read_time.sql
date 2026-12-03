-- kmed-archive 35 : 자습서 보는 시간도 공부 시간으로
--  앱이 실제로 움직이는 5분 칸마다 study_tick() 을 부름
--  문제 풀이와 같은 칸이면 한 번만 셈, 자습서 시간은 하루 3시간까지
--  여러 번 실행해도 괜찮음
alter table public.study_log add column if not exists rmins int not null default 0;

create or replace function public.study_tick() returns void
language plpgsql security definer set search_path = public as $$
declare
  t timestamp := now() at time zone 'Asia/Seoul';
  s int := ((extract(hour from t) * 60 + extract(minute from t)) / 5)::int;
begin
  if auth.uid() is null then return; end if;
  insert into study_log (user_id, day, n, hours, pts, mins, slot, rmins)
  values (auth.uid(), t::date, 0, 1 << extract(hour from t)::int, 0, 5, s, 5)
  on conflict (user_id, day) do update set
    hours = study_log.hours | excluded.hours,
    mins  = study_log.mins + 5,
    rmins = study_log.rmins + 5,
    slot  = excluded.slot
  where study_log.slot <> excluded.slot and study_log.rmins < 180;
end $$;

-- 자습서만 본 날도 공부한 날로
create or replace function public.day_score(l public.study_log) returns int
language sql immutable as $$ select l.pts + l.mins * 2 + case when l.n > 0 or l.mins > 0 then 20 else 0 end $$;

grant execute on function public.study_tick() to authenticated;
