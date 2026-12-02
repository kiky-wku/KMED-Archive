-- kmed-archive 31 : 리셋해도 푼 기록은 남김
--  리셋은 다시 풀기용으로 지금 상태(item_progress, hanja_progress)만 지우고
--  통계와 진도는 마지막으로 푼 결과(item_ever, hanja_ever)를 함께 봄
--  여러 번 실행해도 괜찮음

create table if not exists public.item_ever (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  kind       text not null,
  item_id    uuid not null,
  status     text not null check (status in ('ok','no')),
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, item_id)
);
create table if not exists public.hanja_ever (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  pool       text not null,
  ch         text not null,
  mode       text not null,
  status     text not null check (status in ('ok','no')),
  updated_at timestamptz not null default now(),
  primary key (user_id, pool, ch, mode)
);
alter table public.item_ever  enable row level security;
alter table public.hanja_ever enable row level security;
drop policy if exists p_own on public.item_ever;
create policy p_own on public.item_ever for select using (user_id = auth.uid());
drop policy if exists p_own on public.hanja_ever;
create policy p_own on public.hanja_ever for select using (user_id = auth.uid());

create or replace function public.item_ever_keep() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is null then return new; end if;
  insert into item_ever (user_id, kind, item_id, status, updated_at) values (new.user_id, new.kind, new.item_id, new.status, now())
  on conflict (user_id, kind, item_id) do update set status = excluded.status, updated_at = now()
  where item_ever.status is distinct from excluded.status;
  return new;
end $$;
drop trigger if exists trg_item_ever on public.item_progress;
create trigger trg_item_ever after insert or update of status on public.item_progress
  for each row execute function public.item_ever_keep();

create or replace function public.hanja_ever_keep() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is null then return new; end if;
  insert into hanja_ever (user_id, pool, ch, mode, status, updated_at) values (new.user_id, new.pool, new.ch, new.mode, new.status, now())
  on conflict (user_id, pool, ch, mode) do update set status = excluded.status, updated_at = now()
  where hanja_ever.status is distinct from excluded.status;
  return new;
end $$;
drop trigger if exists trg_hanja_ever on public.hanja_progress;
create trigger trg_hanja_ever after insert or update of status on public.hanja_progress
  for each row execute function public.hanja_ever_keep();

-- 지금까지의 기록 옮겨 두기
insert into public.item_ever (user_id, kind, item_id, status, updated_at)
select user_id, kind, item_id, status, updated_at from public.item_progress where status is not null
on conflict do nothing;
insert into public.hanja_ever (user_id, pool, ch, mode, status, updated_at)
select user_id, pool, ch, mode, status, updated_at from public.hanja_progress
on conflict do nothing;

grant select on public.item_ever, public.hanja_ever to authenticated;
