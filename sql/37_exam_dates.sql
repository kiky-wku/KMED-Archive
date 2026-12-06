-- 전공 시험 날짜는 누구나 : 고른 과목만 보는 계정도 같은 학년, 학기의 시험 일정은 봄 (과목 내용은 그대로 막힘)
create or replace function public.exam_dates()
returns table (subject_id uuid, subject_name text, range_name text, exam_at timestamptz)
language sql stable security definer set search_path = public as $$
  select s.id, s.name, r.name, r.exam_at
    from ranges r join subjects s on s.id = r.subject_id
   where r.exam_at is not null
     and (s.grade, s.semester) in (select s2.grade, s2.semester from subjects s2 where public.can_view_subject(s2.id))
$$;
revoke all on function public.exam_dates() from public, anon;
grant execute on function public.exam_dates() to authenticated;
