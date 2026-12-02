import { sb } from '../sb.js';
import { S } from '../app.js';
import { loadCards, uniqueCards, loadProgress, readingText } from './hanja.js';
import { loadJung, loadSentences, loadFlashAll, loadItems } from './study.js';
import { fetchAll } from './hanja.js';

// ─────────────────────────────────────────────
// 학습 통계 : 과목 · 범위별로 맞음 / 틀림 / 안 푼 것
// ─────────────────────────────────────────────
// 자료 탭(summary)이 있는 과목은 기출, 예상문제 탭이 붙으니 통계 대상
export const STAT_KINDS = ['hanja_r', 'hanja_h', 'jung_translate', 'um_order', 'flash', 'summary', 'past', 'pred'];
export const hasStats = (kinds) => kinds.some((k) => STAT_KINDS.includes(k));

const part = (key, label, tab, ids, st, qa) => {
  const ok = ids.filter((id) => st(id) === 'ok').length;
  const wrongIds = ids.filter((id) => st(id) === 'no');
  return { key, label, tab, total: ids.length, ok, no: wrongIds.length, wrong: wrongIds.map(qa) };
};

// 리셋해도 남는 마지막 결과 (SQL 31). 지금 상태가 없으면 이걸로 셈
async function everItems(kind) {
  try { return new Map((await fetchAll(() => sb.from('item_ever').select('item_id,status').eq('user_id', S.user.id).eq('kind', kind).order('item_id'))).map((r) => [r.item_id, r.status])); } catch { return new Map(); }
}
async function everHanja(pool) {
  const p = { r: new Map(), h: new Map() };
  try { (await fetchAll(() => sb.from('hanja_ever').select('ch,mode,status').eq('user_id', S.user.id).eq('pool', pool).order('ch'))).forEach((x) => p[x.mode]?.set(x.ch, x.status)); } catch { /* 없음 */ }
  return p;
}
const both = (items, ever) => (id) => items.get(id)?.status || ever.get(id) || null;

export async function rangeStats(sub, range) {
  const kinds = (sub.blocks || []).map((b) => b.kind);
  const pool = sub.progress_pool || sub.id;
  const parts = [];
  const jobs = [];
  if (kinds.includes('hanja_r') || kinds.includes('hanja_h')) {
    jobs.push(Promise.all([loadCards(range.id), loadProgress(pool), everHanja(pool)]).then(([{ cards }, prog, ev]) => {
      const u = uniqueCards(cards);
      const by = new Map(u.map((c) => [c.ch, c]));
      const chs = u.map((c) => c.ch);
      const qa = (ch) => ({ q: ch, a: readingText(by.get(ch)) });
      if (kinds.includes('hanja_r')) parts.push(part('hanja_r', '한자 읽기', 'hanja_r', chs, (ch) => prog.r.get(ch) || ev.r.get(ch), qa));
      if (kinds.includes('hanja_h')) parts.push(part('hanja_h', '한자 쓰기', 'hanja_h', chs, (ch) => prog.h.get(ch) || ev.h.get(ch), qa));
    }));
  }
  if (kinds.includes('jung_translate')) {
    jobs.push(Promise.all([loadJung(range.id), loadItems('jung'), everItems('jung')]).then(([groups, items, ev]) => {
      const by = new Map(groups.map((g) => [g.id, g]));
      parts.push(part('jung', '해석 쓰기', 'jung_translate', groups.map((g) => g.id), both(items, ev),
        (id) => ({ q: by.get(id).lines.map((l) => l.hanja).join(' '), a: by.get(id).lines.map((l) => l.translation).join(' ') })));
    }));
  }
  if (kinds.includes('um_order')) {
    jobs.push(Promise.all([loadSentences(range.id), loadItems('um_order'), everItems('um_order')]).then(([sents, items, ev]) => {
      const by = new Map(sents.map((s) => [s.id, s]));
      parts.push(part('um', '순서 맞추기', 'um_order', sents.map((s) => s.id), both(items, ev),
        (id) => ({ q: by.get(id).sentence, a: by.get(id).translation })));
    }));
  }
  if (kinds.includes('flash')) {
    jobs.push(Promise.all([loadFlashAll(range.id), loadItems('flash_f'), loadItems('flash_b'), everItems('flash_f'), everItems('flash_b')]).then(([cards, f, b, ef, eb]) => {
      const by = new Map(cards.map((c) => [c.id, c]));
      const ids = cards.map((c) => c.id);
      parts.push(part('flash_f', '플래시카드 앞면 먼저', 'flash', ids, both(f, ef), (id) => ({ q: by.get(id).front, a: by.get(id).back })));
      if (ids.some((id) => b.get(id)?.status || eb.get(id))) parts.push(part('flash_b', '플래시카드 뒷면 먼저', 'flash', ids, both(b, eb), (id) => ({ q: by.get(id).back, a: by.get(id).front })));
    }));
  }
  // 기출, 예상문제 : 문제가 들어 있을 때만
  if (kinds.includes('summary') || kinds.includes('past') || kinds.includes('pred')) {
    const ans = (q) => (q.type === 'mc' ? (q.choices || [])[(parseInt(q.answer, 10) || 0) - 1] || q.answer : q.type === 'ox' ? q.answer : q.answer);
    jobs.push(fetchAll(() => sb.from('past_questions').select('id,kind,question,choices,answer,type').eq('range_id', range.id).order('sort'))
      .catch(() => fetchAll(() => sb.from('past_questions').select('id,question,choices,answer,type').eq('range_id', range.id).order('sort')).catch(() => []))
      .then(async (qs) => {
        for (const [qk, label] of [['past', '기출문제'], ['pred', '예상문제']]) {
          const list = qs.filter((q) => (q.kind || 'past') === qk);
          if (!list.length) continue;
          const [items, ev] = await Promise.all([loadItems(qk), everItems(qk)]);
          const by = new Map(list.map((q) => [q.id, q]));
          parts.push(part(qk, label, qk, list.map((q) => q.id), both(items, ev), (id) => ({ q: by.get(id).question, a: ans(by.get(id)) })));
        }
      }));
  }
  await Promise.all(jobs);
  const order = ['jung', 'hanja_r', 'hanja_h', 'um', 'flash_f', 'flash_b', 'past', 'pred'];
  parts.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  return parts;
}

export const sumParts = (parts) => parts.reduce((a, p) => ({ total: a.total + p.total, ok: a.ok + p.ok, no: a.no + p.no }), { total: 0, ok: 0, no: 0 });

// 최근 공부한 날
export async function studyDays(days = 35) {
  const from = new Date(Date.now() - days * 86400e3).toISOString().slice(0, 10);
  const { data } = await sb.from('study_log').select('day,n').eq('user_id', S.user.id).gte('day', from);
  return new Map((data || []).map((r) => [r.day, r.n]));
}
