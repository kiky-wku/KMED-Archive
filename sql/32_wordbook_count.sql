-- kmed-archive 32 : 단어장에서 푼 것도 푼 문제 수로 셈
--  여러 번 실행해도 괜찮음
create or replace function public.wordbook_bump() returns trigger
language plpgsql security definer set search_path = public as $$
declare t timestamp := now() at time zone 'Asia/Seoul';
begin
  if new.result is null then return new; end if;
  insert into study_log (user_id, day, n, hours) values (new.user_id, t::date, 1, 1 << extract(hour from t)::int)
  on conflict (user_id, day) do update set n = study_log.n + 1, hours = study_log.hours | excluded.hours;
  return new;
end $$;
drop trigger if exists trg_study_log_w on public.wordbook;
create trigger trg_study_log_w after insert or update of result on public.wordbook
  for each row execute function public.wordbook_bump();
