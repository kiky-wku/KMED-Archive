-- kmed-archive 33 : 단어장 결과는 한자 진도(hanja_progress)로 저장되고 거기서 푼 문제 수도 셈
--  32에서 만든 단어장 따로 세기는 겹치므로 끔
drop trigger if exists trg_study_log_w on public.wordbook;
