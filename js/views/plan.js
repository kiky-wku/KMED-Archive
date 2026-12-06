import { h, icon } from '../ui.js';
import { S, limited } from '../app.js';
import { shell } from './shell.js';
import { loadSubjects, loadEvents, loadEventsBetween, loadExamDates } from '../data/home.js';
import { openPlan } from './home.js';

// ─────────────────────────────────────────────
// 일정 : 달력 + 고른 날의 일정
//  전공 시험(범위의 시험 날짜), 학과 일정, 개인 일정을 한 달력에
//  넓은 화면은 달력 옆에 그날 목록, 좁은 화면은 달력 아래에
// ─────────────────────────────────────────────
const DAY = ['일', '월', '화', '수', '목', '금', '토'];
const WEEK = [1, 2, 3, 4, 5, 6, 0];           // 월요일부터
const lead = (d) => (d.getDay() + 6) % 7;       // 그 주 월요일에서 며칠째
const dayStart = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const key = (d) => { const x = new Date(d); return `${x.getFullYear()}-${x.getMonth() + 1}-${x.getDate()}`; };
const dDays = (t) => Math.round((dayStart(t) - dayStart(new Date())) / 86400e3);
const hm = (t) => {
  const d = new Date(t); const H = d.getHours(); const M = d.getMinutes();
  if (H === 0 && M === 0) return '';
  if (H === 23 && M === 59) return '밤 11시 59분';
  return `${H < 12 ? '오전' : '오후'} ${H % 12 || 12}시${M ? ` ${M}분` : ''}`;
};
const KIND = { exam: '시험', task: '과제', etc: '일정' };

export function planView(q) {
  const g = parseInt(q.get('g'), 10) || S.grade || 1;
  const s = parseInt(q.get('s'), 10) || S.sem || 1;
  const now = new Date();
  let ym = new Date(now.getFullYear(), now.getMonth(), 1);
  let pick = dayStart(now);
  let subjects = [];
  let items = [];          // { at, title, kind, tag }
  let upcoming = null;     // 오늘부터의 일정 (달과 상관없이)
  let upItems = [];

  const title = h('h1', { class: 'cl-title' });
  const grid = h('div', { class: 'cl-grid' });
  const dayHead = h('h2', { class: 'cl-h' });
  const dayList = h('div', { class: 'cl-list' });
  const upList = h('div', { class: 'cl-list cl-up' });
  const prev = h('button', { class: 'hm-ic', 'aria-label': '이전 달', onclick: () => move(-1) }, icon('left'));
  const next = h('button', { class: 'hm-ic', 'aria-label': '다음 달', onclick: () => move(1) }, icon('right'));
  const todayBtn = h('button', { class: 'cl-today', onclick: () => { ym = new Date(now.getFullYear(), now.getMonth(), 1); pick = dayStart(now); load(); } }, '오늘');
  const edit = h('button', { class: 'hm-ic', 'aria-label': '일정 넣기', title: '일정 넣기', onclick: () => openPlan(g, s, limited() ? [] : subjects, () => { upcoming = null; load(); }) }, icon('pen'));

  const body = h('div', { class: 'cl' },
    h('section', { class: 'cl-main' },
      h('div', { class: 'cl-bar' }, title, h('span', { class: 'g' }), todayBtn, prev, next),
      h('div', { class: 'cl-cal' },
        h('div', { class: 'cl-wk' }, WEEK.map((i) => h('span', { class: i === 0 ? 'sun' : i === 6 ? 'sat' : '' }, DAY[i]))),
        grid)),
    h('section', { class: 'cl-side' },
      h('div', { class: 'cl-bar' }, h('h2', { class: 'cl-h' }, '다가오는 일정'), h('span', { class: 'g' }), edit),
      h('div', { class: 'cl-pn cl-pn-up' }, upList),
      h('div', { class: 'cl-bar' }, dayHead),
      h('div', { class: 'cl-pn' }, dayList)));

  // 다가오는 일정 : 아래로 더 있으면 끝을 흐리게
  const fade = () => upList.classList.toggle('more', upList.scrollHeight - upList.scrollTop - upList.clientHeight > 4);
  upList.addEventListener('scroll', fade, { passive: true });
  new ResizeObserver(fade).observe(upList);

  function move(d) { ym = new Date(ym.getFullYear(), ym.getMonth() + d, 1); load(); }

  // 제한 계정 : 시험 날짜만 과목 모양으로
  const examSubs = (list) => {
    const m = new Map();
    for (const x of list || []) { if (!m.has(x.sub.id)) m.set(x.sub.id, { name: x.sub.name, ranges: [] }); m.get(x.sub.id).ranges.push(x.range); }
    return [...m.values()];
  };

  async function load() {
    title.textContent = `${ym.getFullYear()}년 ${ym.getMonth() + 1}월`;
    const from = new Date(ym.getFullYear(), ym.getMonth(), 1 - lead(ym));
    const to = new Date(from); to.setDate(to.getDate() + 42);
    paint(); // 먼저 빈 달력
    const [subs, evs, up] = await Promise.all([
      subjects.length ? subjects : (limited() ? loadExamDates().then(examSubs) : loadSubjects(g, s)).catch(() => []),
      loadEventsBetween(g, from, to),
      upcoming || loadEvents(g),
    ]);
    upcoming = up;
    subjects = subs;
    items = [];
    const majors = [];
    for (const sub of subjects) for (const r of sub.ranges || []) if (r.exam_at) {
      majors.push({ at: r.exam_at, title: sub.name, kind: /^(중간|기말)$/.test(r.name) ? `${r.name}고사` : `${r.name} 시험`, tag: 'major' });
    }
    const asItem = (e) => ({ at: e.at, title: e.title, kind: `${e.scope === 'grade' ? '학과 ' : ''}${KIND[e.kind] || '일정'}`, tag: e.kind });
    const byAt = (a, b) => new Date(a.at) - new Date(b.at);
    items = [...majors, ...evs.map(asItem)].sort(byAt);
    upItems = [...majors.filter((x) => dDays(x.at) >= 0), ...upcoming.map(asItem)].sort(byAt);
    paint();
  }

  function paint() {
    const by = new Map();
    for (const x of items) { const k = key(x.at); if (!by.has(k)) by.set(k, []); by.get(k).push(x); }
    const first = new Date(ym.getFullYear(), ym.getMonth(), 1 - lead(ym));
    const weeks = Math.ceil((lead(ym) + new Date(ym.getFullYear(), ym.getMonth() + 1, 0).getDate()) / 7);
    grid.style.setProperty('--rows', weeks);
    const cells = [];
    for (let i = 0; i < weeks * 7; i++) {
      const d = new Date(first); d.setDate(first.getDate() + i);
      const list = by.get(key(d)) || [];
      const cls = ['cl-d',
        d.getMonth() !== ym.getMonth() ? 'out' : '',
        key(d) === key(now) ? 'now' : '',
        key(d) === key(pick) ? 'on' : '',
        d.getDay() === 0 ? 'sun' : '', d.getDay() === 0 || d.getDay() === 6 ? 'we' : ''].filter(Boolean).join(' ');
      const first1 = d.getDate() === 1;
      cells.push(h('button', { class: cls, onclick: () => { pick = d; if (d.getMonth() !== ym.getMonth()) { ym = new Date(d.getFullYear(), d.getMonth(), 1); load(); } else paint(); } },
        h('span', { class: 'n' + (first1 ? ' m1' : '') }, first1 ? `${d.getMonth() + 1}월 1일` : String(d.getDate())),
        h('span', { class: 'ev' },
          list.slice(0, 3).map((x) => h('i', { class: `t-${x.tag}` }, h('b', {}, x.title), h('small', {}, x.kind))),
          list.length > 3 ? h('em', {}, `${list.length - 3}개 더`) : null),
        list.length ? h('span', { class: 'dots' }, list.slice(0, 3).map((x) => h('i', { class: `t-${x.tag}` }))) : null));
    }
    grid.replaceChildren(...cells);

    // 고른 날
    const isToday = key(pick) === key(now);
    dayHead.textContent = isToday ? '오늘의 일정' : `${pick.getMonth() + 1}월 ${pick.getDate()}일 ${DAY[pick.getDay()]}요일`;
    const list = by.get(key(pick)) || [];
    dayList.replaceChildren(...(list.length ? list.map((x) => row(x, false))
      : [h('div', { class: 'hm-empty' }, isToday ? '오늘은 일정이 없습니다' : '이날은 일정이 없습니다')]));

    // 다가오는 일정 (칸 안에서 스크롤)
    requestAnimationFrame(fade);
    upList.replaceChildren(...(upItems.length ? upItems.map((x, i) => row(x, true, i === 0))
      : [h('div', { class: 'hm-empty' }, '다가오는 일정이 없습니다')]));
  }

  // 한 줄 : 날짜 + 이름 + D-day
  function row(x, withDate, hot) {
    const d = new Date(x.at); const n = dDays(x.at);
    return h('button', { class: 'cl-row' + (hot ? ' hot' : ''), onclick: () => { pick = dayStart(d); if (d.getMonth() !== ym.getMonth() || d.getFullYear() !== ym.getFullYear()) { ym = new Date(d.getFullYear(), d.getMonth(), 1); load(); } else paint(); } },
      withDate ? h('span', { class: 'hm-dt' }, h('b', {}, String(d.getDate())), h('span', {}, `${d.getMonth() + 1}월 ${DAY[d.getDay()]}`)) : null,
      h('span', { class: 'hm-tx' }, h('b', {}, x.title), h('span', {}, [x.kind, hm(x.at)].filter(Boolean).join(', '))),
      h('span', { class: 'hm-left' + (n >= 0 && n <= 3 ? ' r' : '') }, n === 0 ? 'D-DAY' : n > 0 ? `D-${n}` : `${-n}일 전`));
  }

  load();
  return shell({ title: '일정', logo: true, head: false, active: 'plan', tone: 'gray', body });
}
