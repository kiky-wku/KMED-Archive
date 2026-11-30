-- kmed-archive 29 : 문제(기출, 예상문제)에 그림
--  img : 붙인 그림 (R2 열쇠, 비면 그림 없음)
--  fig : Claude 가 적어 준 그림 위치 ("5주차 소화기계 12장"). 앱에서 이 위치를 열어 오려 붙임
--  여러 번 실행해도 괜찮음
alter table public.past_questions add column if not exists img text not null default '';
alter table public.past_questions add column if not exists fig text not null default '';
