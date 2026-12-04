import { h, icon, toast, shake, busy, modal, popover, ago } from '../ui.js';
import { S, go } from '../app.js';
import { shell } from './shell.js';
import { loadSubjects, loadExamProgress } from '../data/home.js';
import {
  TINTS, EMOJIS, colorOf, face, line, dkey, addDays, weekStart, squareImage,
  myGroups, groupBoard, createGroup, updateGroup, leaveGroup, kickMember, findUser, inviteUser, cancelInvite,
  answerInvite, poke, react,
} from '../data/group.js';

// ─────────────────────────────────────────────
// 스터디 : 목록(#/study) · 그룹 한 곳(#/study/<id>)
// ─────────────────────────────────────────────
const put = (el, ...k) => el.replaceChildren(...k.flat().filter((x) => x != null && x !== false));
const DAY = ['월', '화', '수', '목', '금', '토', '일'];
const fmt = (n) => n.toLocaleString('ko-KR');
const hm = (m) => (m < 60 ? `${m}분` : `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}`);
const info = (x) => `${fmt(x.cnt)}문제${x.min ? `, ${hm(x.min)}` : ''}`;
const nameOf = (m) => m?.name || '?';
const safeName = (m) => String(nameOf(m)).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function groupPic(g, size = 56, cls = '') {
  const el = h('span', { class: `gr-gp ${cls}`.trim(), style: { width: `${size}px`, height: `${size}px`, background: g.tint || TINTS[0], fontSize: `${Math.round(size / 2)}px`, borderRadius: `${Math.round(size * 0.3)}px` } });
  if (g.photo) el.append(h('img', { src: g.photo, alt: '' })); else el.append(g.emoji || '🌿');
  return el;
}
const stack = (members, size = 24) => h('span', { class: 'gr-stack' }, members.slice(0, 6).map((m) => face(m, size)));

// ── 목록 ──
export function studyView() {
  const list = h('div', { class: 'gr-list' }, h('i', { class: 'skel', style: { height: '86px' } }));
  const inv = h('div', { class: 'gr-list-inv' });
  const body = h('div', { class: 'gr-home' },
    h('h1', { class: 'pg-h1' }, '스터디'),
    list, inv,
    h('button', { class: 'btn gr-new', onclick: () => openCreate() }, icon('plus', 'icon s'), '새 스터디 만들기'));

  async function load() {
    let d;
    try { d = await myGroups(); } catch { put(list, h('p', { class: 'gr-none' }, navigator.onLine ? 'SQL 30을 실행하면 쓸 수 있습니다.' : '인터넷에 연결되면 보입니다.')); return; }
    const gs = d?.groups || [];
    put(list, gs.length ? h('div', { class: 'gr-box' }, gs.map((g) => {
      const ms = [...(g.members || [])].sort((a, b) => b.week - a.week);
      const my = ms.findIndex((m) => m.id === S.user.id) + 1;
      const left = 7 - ((new Date().getDay() + 6) % 7);
      return h('button', { class: 'gr-gc', onclick: () => go(`#/study/${g.id}`) },
        groupPic(g, 54),
        h('span', { class: 'gr-gc-tx' }, h('b', {}, g.name), h('span', {}, `${ms.length}명, 이번 주 ${left}일 남음`), stack(g.members || [], 22)),
        h('span', { class: 'gr-gc-rk' }, h('b', {}, String(my || '-')), h('small', {}, '위')));
    })) : h('p', { class: 'gr-none' }, '아직 들어간 스터디가 없습니다. 새로 만들거나 친구에게 초대를 받아 보세요.'));
    const ivs = d?.invites || [];
    put(inv, ...(ivs.length ? [h('h2', { class: 'gr-k' }, '받은 초대'), h('div', { class: 'gr-box' }, ivs.map((g) => {
      const no = h('button', { class: 'gr-txt' }, '거절');
      const yes = h('button', { class: 'gr-txt on' }, '참여');
      no.onclick = async () => { try { await answerInvite(g.id, false); load(); } catch (e) { toast(e.message); } };
      yes.onclick = async () => { try { await answerInvite(g.id, true); go(`#/study/${g.id}`); } catch (e) { toast(e.message); } };
      return h('div', { class: 'gr-gc' }, groupPic(g, 54),
        h('span', { class: 'gr-gc-tx' }, h('b', {}, g.name), h('span', {}, `${g.from || '친구'}님이 초대했습니다, ${g.count}명`)),
        h('span', { class: 'gr-gc-act' }, no, yes));
    }))] : []));
  }
  load();
  return shell({ title: '스터디', logo: true, head: false, active: 'study', body, tone: 'gray' });
}

// 새 스터디
function openCreate() {
  let emoji = EMOJIS[0]; let tint = TINTS[0];
  const name = h('input', { class: 'st-in', maxlength: 20, placeholder: '스터디 이름' });
  const goal = h('input', { class: 'st-in', inputmode: 'numeric', value: '1000' });
  const pic = h('div', { class: 'gr-pick' });
  const paint = () => put(pic, 
    h('div', { class: 'gr-emo' }, EMOJIS.map((e) => h('button', { class: e === emoji ? 'on' : '', onclick: () => { emoji = e; paint(); } }, e))),
    h('div', { class: 'gr-tints' }, TINTS.map((t) => h('button', { class: t === tint ? 'on' : '', style: { background: t }, 'aria-label': '색', onclick: () => { tint = t; paint(); } }))));
  paint();
  const err = h('div', { class: 'err' });
  const ok = h('button', { class: 'btn' }, '만들기');
  const m = modal({ title: '새 스터디', body: h('div', { class: 'gr-form' },
    h('label', {}, '이름'), name, h('label', {}, '사진'), pic, h('label', {}, '이번 주 목표 (모두 합쳐 몇 문제)'), goal, err), actions: [ok] });
  goal.addEventListener('input', () => { goal.value = goal.value.replace(/\D/g, ''); });
  ok.onclick = async () => {
    const n = name.value.trim(); const gl = parseInt(goal.value, 10);
    if (!n) { shake(name); return; }
    if (!(gl >= 10)) { shake(goal); err.textContent = '목표는 10문제 이상으로 정해 주세요.'; return; }
    busy(ok, true);
    try { const id = await createGroup(n, emoji, tint, gl); m.close(); go(`#/study/${id}`); } catch (e) { busy(ok, false, '만들기'); err.textContent = e.message; }
  };
  setTimeout(() => name.focus(), 50);
}

// ── 스터디 한 곳 ──
export function groupView(id) {
  const today = new Date(); const tk = dkey(today);
  const ws = weekStart(today); const wsk = dkey(ws);
  const ms0 = new Date(today.getFullYear(), today.getMonth(), 1);
  const from = dkey(new Date(Math.min(ms0, addDays(ws, -7))));
  const di = (today.getDay() + 6) % 7;           // 월 0 … 일 6
  let B = null; let tab = 'rank'; let period = 'week';
  let subjects = []; let myProg = new Map();

  const head = h('div', { class: 'gr-pn gr-head' }, h('i', { class: 'skel', style: { height: '220px' } }));
  const meCard = h('div', { class: 'gr-pn gr-me' });
  const tabsBar = h('div', { class: 'gr-h2' });
  const main = h('div', { class: 'gr-main' });
  const side = h('aside', { class: 'gr-side' });
  const body = h('div', { class: 'gr' },
    h('div', { class: 'gr-r1' }, head), h('div', { class: 'gr-r1s' }, meCard),
    h('section', { class: 'gr-col' }, tabsBar, main), side);

  // 기간별 합계
  // 순위는 점수 (문제 종류별 점수 + 공부 시간 + 공부한 날), 목표와 요일 그래프는 문제 수
  const scoreOf = (x) => x.s ?? x.n;
  const sumBy = (f) => (u, a, b = tk) => B.days.reduce((s, x) => (x.u === u && x.d >= a && x.d <= b ? s + (f(x) || 0) : s), 0);
  const sumOf = sumBy(scoreOf); const cntOf = sumBy((x) => x.n); const minOf = sumBy((x) => x.m);
  const dayOf = (u, d) => B.days.find((x) => x.u === u && x.d === d) || null;
  const pStart = (p) => (p === 'today' ? tk : p === 'month' ? dkey(ms0) : wsk);
  function ranked(p, upto = tk) {
    const a = pStart(p);
    const rows = B.members.map((m) => ({ m, v: sumOf(m.id, a, upto), cnt: cntOf(m.id, a, upto), min: minOf(m.id, a, upto) }));
    rows.sort((x, y) => y.v - x.v || x.m.name.localeCompare(y.m.name));
    rows.forEach((r, i) => { r.rank = i > 0 && rows[i - 1].v === r.v ? rows[i - 1].rank : i + 1; });
    return rows;
  }
  function withChange(p) {
    const now = ranked(p);
    if (p === 'today' || pStart(p) === tk) return now;
    const y = ranked(p, dkey(addDays(today, -1)));
    const before = new Map(y.map((r) => [r.m.id, r.rank]));
    now.forEach((r) => { r.chg = (before.get(r.m.id) ?? r.rank) - r.rank; });
    return now;
  }

  async function load() {
    try { B = await groupBoard(id, from); } catch { B = null; }
    if (!B) { put(main, h('p', { class: 'gr-none' }, '스터디를 찾을 수 없습니다.')); put(head); return; }
    B.members = (B.members || []).map((m) => (m.id === S.user.id ? { ...m, avatar: m.avatar ?? S.avatar } : m));
    paint();
  }
  // 내 과목 진도 (과목별 진도 탭) : 홈과 같은 계산, 끝나면 올려 둠
  (async () => {
    try {
      subjects = await loadSubjects(S.grade || 1, S.sem || 1);
      const cur = (sub) => sub.ranges.filter((r) => r.exam_at && new Date(r.exam_at) >= new Date(new Date().toDateString())).sort((a, b) => new Date(a.exam_at) - new Date(b.exam_at))[0] || sub.ranges[sub.ranges.length - 1];
      myProg = await loadExamProgress(subjects, cur);
      if (B && tab === 'subj') paintMain();
    } catch { /* 진도 없이 */ }
  })();

  function paint() { paintHead(); paintMe(); paintTabs(); paintMain(); paintSide(); }

  // ── 위 : 그룹 + 이번 주 목표 + 요일별 ──
  function paintHead() {
    const g = B.group;
    const total = B.members.reduce((s, m) => s + cntOf(m.id, wsk), 0);
    const left = 7 - di;
    const need = Math.max(0, g.goal - total);
    const segs = B.members.map((m) => ({ c: colorOf(m), v: cntOf(m.id, wsk) })).filter((x) => x.v > 0);
    const dayTot = DAY.map((_, i) => B.members.reduce((s, m) => s + (dayOf(m.id, dkey(addDays(ws, i)))?.n || 0), 0));
    const max = Math.max(1, ...dayTot);
    put(head, 
      h('div', { class: 'gr-ht' },
        groupPic(g, 72, 'tilt'),
        h('div', { class: 'gr-ht-tx' }, h('h1', {}, g.name), h('p', {}, stack(B.members), `${B.members.length}명이 함께 공부 중`)),
        h('button', { class: 'gr-btn', onclick: () => openSettings() }, icon('gear', 'icon s'), '그룹 설정'),
        h('button', { class: 'gr-btn warm', onclick: () => openInvite() }, icon('userplus', 'icon s'), '초대')),
      h('div', { class: 'gr-league' },
        h('div', { class: 'gr-lg-l' },
          h('div', { class: 'gr-lg-k' }, '이번 주 목표', h('span', {}, di === 6 ? 'D-DAY' : `D-${6 - di}`)),
          h('div', { class: 'gr-lg-v' }, h('b', {}, fmt(total)), h('span', {}, `/ ${fmt(g.goal)}문제`)),
          h('div', { class: 'gr-lg-bar' }, segs.map((x) => h('i', { style: { width: `${Math.min(100, (x.v / g.goal) * 100)}%`, background: x.c } }))),
          h('p', { class: 'gr-lg-p' }, need ? ['남은 ', `${left}일 동안 하루 `, h('b', {}, `${fmt(Math.ceil(need / left))}문제`), '면 달성 🎯'] : ['목표 달성 🎉 ', left > 1 ? `남은 ${left - 1}일은 보너스` : '다 같이 박수'])),
        h('div', { class: 'gr-lg-w' }, DAY.map((d, i) => {
          const k = dkey(addDays(ws, i));
          const off = i > di;
          return h('div', { class: 'gr-wd' + (i === di ? ' now' : '') + (off ? ' off' : '') },
            h('span', { class: 'gr-wv' }, off ? ' ' : fmt(dayTot[i])),
            h('div', { class: 'gr-wb' }, off ? null : B.members.map((m) => {
              const n = dayOf(m.id, k)?.n || 0;
              return n ? h('i', { style: { height: `calc((100% - ${2 * B.members.length}px) * ${n / max})`, background: colorOf(m) }, title: `${m.name} ${n}문제` }) : null;
            })),
            h('span', { class: 'gr-wl' }, d, i === di ? h('i') : null));
        }))));
  }

  // ── 내 기록 ──
  function paintMe() {
    const r = withChange('week');
    const mi = r.findIndex((x) => x.m.id === S.user.id);
    if (mi < 0) { put(meCard); return; }
    const me = r[mi]; const above = r.slice(0, mi).reverse().find((x) => x.v > me.v);
    const todayMine = dayOf(S.user.id, tk)?.n || 0;
    let msg; let a = me; let b = above;
    if (!todayMine) msg = line('zero', S.user.id);
    else if (!above) {
      const nx = r.find((x) => x.m.id !== S.user.id);
      msg = nx ? line('top', S.user.id, { b: safeName(nx.m), n: fmt(me.v - nx.v) }) : line('alone', S.user.id);
      if (nx) { a = nx; b = me; }
    } else msg = line(above.v - me.v <= 200 ? 'chase' : 'far', S.user.id, { b: safeName(above.m), n: fmt(above.v - me.v) });
    const big = h('div', { class: 'gr-me-big' }, h('b', {}, String(me.rank)), h('span', {}, '위'), chg(me.chg, true));
    const race = b && a !== b ? (() => {
      const lo = a === me ? me : a; const hi = b;
      const w = hi.v ? Math.max(4, Math.min(100, (lo.v / hi.v) * 100)) : 0;
      return [h('div', { class: 'gr-race' }, h('i', { style: { width: `${w}%`, background: `linear-gradient(90deg, ${colorOf(lo.m)}, ${colorOf(hi.m)})` } }),
        h('span', { class: 'gr-race-a', style: { left: `${w}%` } }, face(lo.m, 28)), h('span', { class: 'gr-race-b' }, face(hi.m, 28))),
      h('div', { class: 'gr-race-l' }, h('span', {}, `${lo === me ? '나' : nameOf(lo.m)} ${fmt(lo.v)}점`), h('span', {}, `${hi === me ? '나' : nameOf(hi.m)} ${fmt(hi.v)}점`))];
    })() : [];
    put(meCard, h('div', { class: 'gr-cap' }, '내 기록'), big, h('p', { class: 'gr-me-p', html: msg.replace(/(\d[\d,]*점)/, '<em>$1</em>') }), ...race);
  }
  function chg(c, text) {
    if (!c) return text ? null : h('span', { class: 'gr-chg eq' }, '유지');
    return h('span', { class: `gr-chg ${c > 0 ? 'up' : 'dn'}` }, `${c > 0 ? '▲' : '▼'} ${Math.abs(c)}${text ? (c > 0 ? ' 올라감' : ' 밀림') : ''}`);
  }

  // ── 탭 ──
  function paintTabs() {
    const t = (v, label) => h('button', { class: tab === v ? 'on' : '', onclick: () => { if (tab === v) return; tab = v; paintTabs(); paintMain(); } }, label);
    const p = (v, label) => h('button', { class: period === v ? 'on' : '', onclick: () => { if (period === v) return; period = v; paintTabs(); paintMain(); } }, label);
    put(tabsBar, h('div', { class: 'gr-tabs big' }, t('rank', '순위'), t('subj', '과목별 진도')), h('span', { class: 'g' }),
      ...(tab === 'rank' ? [h('div', { class: 'gr-tabs' }, p('week', '이번 주'), p('today', '오늘'), p('month', '이번 달'))] : []));
  }

  function tagOf(r, all) {
    const todayN = dayOf(r.m.id, tk)?.n || 0;
    const seed = r.m.id;
    if (r.rank <= 3 && r.v > 0) {
      if (r.chg < 0) return line('down', seed);
      if (r.chg > 0 && r.rank > 1) return line('up', seed);
      return line(r.rank === 1 ? 'first' : r.rank === 2 ? 'second' : 'third', seed);
    }
    if (!todayN) return line('idle', seed);
    if (r === all[all.length - 1] && all.length > 3) return line('last', seed);
    return line('warm', seed);
  }
  const poked = new Set();
  function pokeBtn(m) {
    if (m.id === S.user.id) return h('span', { class: 'gr-poke none' });
    const done = poked.has(m.id) || B.events.some((e) => e.kind === 'poke' && e.actor === S.user.id && e.target === m.id && dkey(new Date(e.at)) === tk);
    const b = h('button', { class: 'gr-poke' + (done ? ' gone' : ''), disabled: done }, done ? '찔렀음' : '👉 콕');
    b.onclick = async () => {
      try {
        await poke(id, m.id, line('poke', `${S.user.id}:${m.id}`, { a: nameOf(B.members.find((x) => x.id === S.user.id)) }));
        poked.add(m.id); b.textContent = '찔렀음'; b.classList.add('gone'); b.disabled = true; toast(`${m.name}님을 콕 찔렀습니다`);
      } catch (e) { toast(e.message); }
    };
    return b;
  }

  function paintMain() {
    if (tab === 'subj') { put(main, matrix()); return; }
    const r = withChange(period);
    const top = r.slice(0, 3); const rest = r.slice(3);
    const max = Math.max(1, r[0]?.v || 0);
    const STK = (x) => (x.rank === 1 && x.v ? '👑' : x.chg > 0 ? '🚀' : x.chg < 0 ? '😵‍💫' : x.rank === 2 ? '🥈' : x.rank === 3 ? '🥉' : null);
    const cards = top.map((x, i) => {
      const me = x.m.id === S.user.id; const c = colorOf(x.m);
      const spark = [3, 2, 1, 0].map((k) => { const d = dayOf(x.m.id, dkey(addDays(today, -k))); return d ? scoreOf(d) : 0; });
      const sm = Math.max(1, ...spark);
      const s = STK(x);
      return h('div', { class: 'gr-tc' + (x.rank === 1 && x.v ? ' t1' : '') + (me ? ' me' : ''), style: { color: c, animationDelay: `${i * 0.04}s` } },
        s ? h('span', { class: 'gr-stk', style: { transform: `rotate(${[14, -12, 10][i]}deg)` } }, s) : null,
        h('div', { class: 'gr-tc-h' }, h('span', { class: 'gr-r' }, String(x.rank), h('small', {}, '위')), period === 'today' ? null : chg(x.chg)),
        face(x.m, 64),
        h('div', { class: 'gr-tn' }, nameOf(x.m), me ? h('em', {}, '나') : null),
        h('div', { class: 'gr-tag' }, tagOf(x, r)),
        h('div', { class: 'gr-tv' }, h('b', {}, fmt(x.v)), h('span', {}, '점')),
        h('div', { class: 'gr-ts' }, info(x)),
        h('div', { class: 'gr-spark' }, spark.map((n, k) => h('i', { class: k === 3 ? 't' : '', style: { height: `${Math.max(12, (n / sm) * 100)}%` } }))),
        h('div', { class: 'gr-td' }, `오늘 +${fmt(spark[3])}점`));
    });
    put(main, 
      h('div', { class: 'gr-tops', style: { gridTemplateColumns: `repeat(${Math.max(1, top.length)}, minmax(0, 1fr))` } }, cards),
      rest.length ? h('div', { class: 'gr-pn gr-rk' }, rest.map((x) => h('div', { class: 'gr-row' },
        h('span', { class: 'gr-no' }, String(x.rank)), face(x.m, 42),
        h('div', { class: 'gr-nm' }, nameOf(x.m), h('small', {}, tagOf(x, r))),
        h('div', { class: 'gr-bar' }, h('i', { style: { width: `${(x.v / max) * 100}%`, background: colorOf(x.m) } })),
        h('span', { class: 'gr-v' }, fmt(x.v), h('small', {}, '점'), h('em', {}, info(x))), pokeBtn(x.m)))) : null,
      B.members.length < 2 ? h('button', { class: 'gr-pn gr-alone', onclick: () => openInvite() }, icon('userplus', 'icon s'), '친구를 초대하면 순위 경쟁이 시작됩니다') : null);
  }

  // 과목별 진도 : 사람 × 과목. 숫자는 작게, 내 줄과 과목 1등만 진하게
  function matrix() {
    const subs = subjects.filter((s) => myProg.has(s.id) || B.progress.some((p) => p.s === s.id));
    if (!subs.length) return h('div', { class: 'gr-pn gr-mx' }, h('p', { class: 'gr-none' }, subjects.length ? '진도를 불러오는 중입니다.' : '과목이 없습니다.'));
    const val = (u, s) => (u === S.user.id && myProg.has(s) ? myProg.get(s).pct : B.progress.find((p) => p.u === u && p.s === s)?.p ?? null);
    const best = new Map(subs.map((s) => [s.id, Math.max(0, ...B.members.map((m) => val(m.id, s.id) ?? 0))]));
    const cols = `var(--who) repeat(${subs.length}, minmax(0, 1fr))`;
    const dd = (s) => {
      const r = myProg.get(s.id)?.range || s.ranges.find((x) => x.exam_at && new Date(x.exam_at) >= addDays(today, -1));
      if (!r?.exam_at) return r?.name || '';
      const n = Math.round((new Date(new Date(r.exam_at).toDateString()) - new Date(today.toDateString())) / 864e5);
      return n < 0 ? r.name : `${r.name} ${n === 0 ? 'D-DAY' : `D-${n}`}`;
    };
    return h('div', { class: 'gr-pn gr-mx' }, h('div', { class: 'gr-mx-in', style: { '--n': subs.length } },
      h('div', { class: 'gr-mx-h', style: { gridTemplateColumns: cols } }, h('span', { class: 'gr-who' }),
        subs.map((s) => h('span', { class: 'gr-sh' }, h('i', {}, s.icon || s.name.slice(0, 1)), h('b', {}, s.name), h('small', {}, dd(s))))),
      B.members.map((m) => {
        const me = m.id === S.user.id;
        const vs = subs.map((s) => val(m.id, s.id));
        const has = vs.filter((v) => v !== null);
        const avg = has.length ? Math.round(has.reduce((a, b) => a + b, 0) / has.length) : null;
        return h('div', { class: 'gr-mx-r' + (me ? ' me' : ''), style: { gridTemplateColumns: cols } },
          h('span', { class: 'gr-who' }, face(m, 38), h('span', {}, h('b', {}, nameOf(m), me ? h('em', {}, '나') : null), h('small', {}, avg === null ? '기록 없음' : `평균 ${avg}%`))),
          subs.map((s, i) => {
            const v = vs[i]; const win = v !== null && v > 0 && v === best.get(s.id);
            return h('span', { class: 'gr-cl' + (me ? ' show' : '') + (win ? ' h' : '') },
              win ? h('b', { class: 'gr-cr' }, '👑') : null,
              v ? h('em', {}, String(v), h('small', {}, '%')) : h('em', { class: 'z' }, '🫠'),
              h('span', { class: 'gr-tr' }, h('i', { style: { width: `${v || 0}%`, background: colorOf(m) } })));
          }));
      })));
  }

  // ── 오른쪽 ──
  function paintSide() {
    const sec = (title, extra, ...kids) => h('section', { class: 'gr-sd' }, h('div', { class: 'gr-h2' }, h('h2', {}, title), h('span', { class: 'g' }), extra), h('div', { class: 'gr-pn' }, ...kids));
    // 오늘 공부한 사람
    const todayBox = h('div', { class: 'gr-today', style: { gridTemplateColumns: `repeat(${Math.min(5, Math.max(4, B.members.length))}, 1fr)` } }, B.members.map((m) => {
      const td = dayOf(m.id, tk); const n = td?.n || 0; const on = n || td?.m; const me = m.id === S.user.id;
      const f = face(m, 50, on ? '' : 'off');
      f.append(on ? h('span', { class: 'gr-chk' }, icon('check')) : h('span', { class: 'gr-zz' }, '💤'));
      return h(me || on ? 'div' : 'button', { class: 'gr-tdy', title: on ? `오늘 ${n}문제` : me ? '' : '눌러서 콕 찌르기', onclick: !on && !me ? () => pokeBtn(m).click() : null }, f, nameOf(m));
    }));
    // 배지
    const bs = badges();
    const got = bs.filter((b) => b.on).length;
    const badgeBox = h('div', { class: 'gr-badges' }, bs.map((b) => h('div', { class: 'gr-bd' + (b.on ? '' : ' lock') }, h('i', { style: { background: b.bg } }, b.e), h('b', {}, b.t), h('small', {}, b.d))));
    put(side, sec('오늘 공부한 사람', null, todayBox), sec('이번 주 배지', h('span', { class: 'gr-bc' }, `${got} / ${bs.length}`), badgeBox));
    paintFeed();
  }

  // ── 소식 : 위 종 버튼을 누르면 옆에서 밀려 나옴 ──
  const seenKey = `kmed:gr-seen:${id}`;
  const bell = h('button', { class: 'ib gr-bell', 'aria-label': '소식', onclick: () => openFeed() }, icon('bell'), h('i', { class: 'gr-dot' }));
  const feedList = h('div', { class: 'gr-feed' });
  const drawer = h('aside', { class: 'gr-drawer', 'aria-hidden': 'true' },
    h('div', { class: 'gr-dr-h' }, h('h2', {}, '소식'), h('button', { class: 'ib', 'aria-label': '닫기', onclick: () => closeFeed() }, icon('x'))),
    feedList);
  const dscrim = h('div', { class: 'gr-dscrim', onclick: () => closeFeed() });
  function paintFeed() {
    const evs = (B?.events || []).slice(0, 30);
    put(feedList, evs.length ? evs.map(feedRow) : h('p', { class: 'gr-none' }, '아직 소식이 없습니다. 공부를 시작하면 여기에 쌓입니다.'));
    let seen = 0; try { seen = +localStorage.getItem(seenKey) || 0; } catch { /* 무시 */ }
    bell.classList.toggle('new', evs.some((e) => e.id > seen && e.actor !== S.user.id));
  }
  function openFeed() {
    drawer.classList.add('on'); dscrim.classList.add('on'); drawer.setAttribute('aria-hidden', 'false');
    const top = B?.events?.[0]?.id; if (top) { try { localStorage.setItem(seenKey, String(top)); } catch { /* 무시 */ } }
    bell.classList.remove('new');
    document.addEventListener('keydown', escFeed);
  }
  function closeFeed() { drawer.classList.remove('on'); dscrim.classList.remove('on'); drawer.setAttribute('aria-hidden', 'true'); document.removeEventListener('keydown', escFeed); }
  const escFeed = (e) => { if (e.key === 'Escape') closeFeed(); };

  function badges() {
    const me = S.user.id;
    const week = B.days.filter((x) => x.u === me && x.d >= wsk && x.n > 0);
    const days = new Set(week.map((x) => x.d));
    let run = 0; let best = 0;
    for (let i = 0; i <= di; i++) { if (days.has(dkey(addDays(ws, i)))) { run++; best = Math.max(best, run); } else run = 0; }
    // 지난주부터 이어진 연속도 셈
    let streak = 0; for (let i = 0; i < 30; i++) { const k = dkey(addDays(today, -i)); if (B.days.some((x) => x.u === me && x.d === k && x.n > 0)) streak++; else if (i) break; }
    const bit = (x, a, b) => { for (let i = a; i <= b; i++) if (x.h & (1 << i)) return true; return false; };
    const pokes = B.events.filter((e) => e.kind === 'poke' && e.target === me && dkey(new Date(e.at)) >= wsk);
    const revived = pokes.some((e) => {
      const t = new Date(e.at); const k = dkey(t);
      return week.some((x) => x.d > k || (x.d === k && bit(x, t.getHours() + 1, 23)));
    });
    const r = ranked('week');
    return [
      { e: '🐣', t: '첫발', d: '첫 문제', bg: '#FFF4D6', on: week.length > 0 },
      { e: '🔥', t: '3일 불꽃', d: '3일 연속', bg: '#FFE7E0', on: best >= 3 || streak >= 3 },
      { e: '📅', t: '개근', d: '이번 주 7일 다', bg: '#E5F0FF', on: days.size >= 7 },
      { e: '💯', t: '백 문제', d: '하루 100문제', bg: '#E2F7EF', on: week.some((x) => x.n >= 100) },
      { e: '🌅', t: '얼리버드', d: '아침 8시 전', bg: '#FFF0D9', on: week.some((x) => bit(x, 5, 7)) },
      { e: '🦉', t: '올빼미', d: '밤 12시 넘어', bg: '#ECE6FF', on: week.some((x) => bit(x, 0, 3)) },
      { e: '🧟', t: '부활', d: '콕 찔리고 공부', bg: '#E6F4EA', on: revived },
      { e: '🏆', t: '주간 우승', d: '이번 주 1위', bg: '#FFF4D6', on: B.members.length > 1 && r[0]?.m.id === me && r[0].v > 0 && r[1]?.v < r[0].v },
    ];
  }

  function feedRow(e) {
    const mem = (u) => B.members.find((m) => m.id === u) || { name: '누군가' };
    const a = safe(nameOf(mem(e.actor))); const b = safe(nameOf(mem(e.target)));
    const seed = String(e.id);
    const T = {
      pass: ['💥', '#FFEEF0', line('pass', seed, { a: `<b>${a}</b>`, b: `<b>${b}</b>`, n: e.n })],
      streak: ['🔥', '#FFF1D6', line('streak', seed, { a: `<b>${a}</b>`, n: e.n })],
      hundred: ['💯', '#E2F7EF', line('hundred', seed, { a: `<b>${a}</b>`, n: e.n })],
      goal: ['🎉', '#FFF4D6', line('goal', seed, { n: fmt(e.n || 0) })],
      poke: ['👉', '#F1E8FF', `<b>${a}</b>님이 <b>${b}</b>님을 콕 찔렀어요`],
      join: ['👋', '#E5F0FF', line('join', seed, { a: `<b>${a}</b>` })],
    }[e.kind] || ['📌', '#F2F4F6', ''];
    const counts = {}; const mine = new Set();
    for (const r of e.reacts || []) { counts[r.e] = (counts[r.e] || 0) + 1; if (r.u === S.user.id) mine.add(r.e); }
    const rx = h('span', { class: 'gr-rx' }, Object.entries(counts).map(([k, n]) => h('span', { class: mine.has(k) ? 'on' : '' }, `${k} ${n}`)));
    const row = h('button', { class: 'gr-it' },
      h('span', { class: 'gr-e', style: { background: T[1] } }, T[0]),
      h('span', { class: 'gr-it-tx' }, h('span', { html: esc(T[2]) }), rx),
      h('small', {}, ago(e.at)));
    row.onclick = () => {
      const pop = popover(row, h('div', { class: 'gr-rxpick' }, ['😱', '👏', '🔥', '😂'].map((k) => h('button', { class: mine.has(k) ? 'on' : '', onclick: async () => {
        pop.close();
        try {
          await react(e.id, k);
          e.reacts = mine.has(k) ? e.reacts.filter((r) => !(r.u === S.user.id && r.e === k)) : [...(e.reacts || []), { e: k, u: S.user.id }];
          row.replaceWith(feedRow(e));
        } catch (er) { toast(er.message); }
      } }, k))), { align: 'right' });
    };
    return row;
  }

  // ── 초대 ──
  function openInvite() {
    const inp = h('input', { class: 'st-in', placeholder: '아이디', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false' });
    const sbtn = h('button', { class: 'btn sm' }, '검색');
    const hit = h('div', { class: 'gr-hit-w' });
    const wait = h('div', { class: 'gr-chips' });
    const paintWait = () => put(wait, ...(B.invites || []).map((p) => {
      const x = h('button', { class: 'gr-chip-x', 'aria-label': '초대 취소' }, icon('x', 'icon s'));
      x.onclick = async () => { try { await cancelInvite(id, p.id); B.invites = B.invites.filter((q) => q.id !== p.id); paintWait(); } catch (e) { toast(e.message); } };
      return h('span', { class: 'gr-chip' }, face({ ...p, color: 9 }, 26), p.name, h('span', { class: 'w' }, '대기 중'), x);
    }));
    paintWait();
    async function search() {
      const v = inp.value.trim();
      if (!v) { shake(inp); return; }
      busy(sbtn, true);
      let u = null; try { u = await findUser(v); } catch { /* 없음 */ }
      busy(sbtn, false, '검색');
      if (!u) { put(hit, h('p', { class: 'gr-none' }, '그 아이디를 가진 사람이 없습니다.')); return; }
      const inGroup = B.members.some((m) => m.id === u.id); const waiting = (B.invites || []).some((p) => p.id === u.id);
      const add = h('button', { class: 'btn sm', disabled: inGroup || waiting }, inGroup ? '함께하는 중' : waiting ? '대기 중' : '초대');
      add.onclick = async () => {
        busy(add, true);
        try { await inviteUser(id, u.id); B.invites = [...(B.invites || []), { id: u.id, name: u.name || u.username, avatar: u.avatar }]; paintWait(); busy(add, false, '대기 중'); add.disabled = true; toast(`${u.name || u.username}님에게 초대를 보냈습니다`); } catch (e) { busy(add, false, '초대'); toast(e.message); }
      };
      const g = u.grade ? (u.grade <= 2 ? `예과 ${u.grade}학년` : `본과 ${u.grade - 2}학년`) : '';
      put(hit, h('div', { class: 'gr-hit' }, face({ ...u, name: u.name || u.username, color: 3 }, 44), h('div', {}, h('b', {}, u.name || u.username), h('p', {}, [u.username, g].filter(Boolean).join(', '))), add));
    }
    sbtn.onclick = search;
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') search(); });
    inp.addEventListener('input', () => put(hit));
    modal({ title: '친구 초대', body: h('div', { class: 'gr-form' }, h('p', { class: 'gr-sub' }, '상대의 공부하니 아이디를 정확히 입력하고 검색하세요.'), h('div', { class: 'gr-srch' }, inp, sbtn), hit, wait) });
    setTimeout(() => inp.focus(), 50);
  }

  // ── 그룹 설정 ──
  function openSettings() {
    const g = B.group;
    let emoji = g.emoji; let tint = g.tint; let photo = g.photo;
    const name = h('input', { class: 'st-in', maxlength: 20, value: g.name });
    const goal = h('input', { class: 'st-in', inputmode: 'numeric', value: String(g.goal) });
    goal.addEventListener('input', () => { goal.value = goal.value.replace(/\D/g, ''); });
    const file = h('input', { type: 'file', accept: 'image/*', hidden: true });
    const pic = h('div', { class: 'gr-pick' });
    const paint = () => put(pic, 
      h('div', { class: 'gr-pick-top' }, groupPic({ emoji, tint, photo }, 64),
        h('button', { class: 'gr-txt', onclick: () => file.click() }, photo ? '다른 사진' : '사진 올리기'),
        photo ? h('button', { class: 'gr-txt', onclick: () => { photo = ''; paint(); } }, '사진 빼기') : null),
      photo ? null : h('div', { class: 'gr-emo' }, EMOJIS.map((e) => h('button', { class: e === emoji ? 'on' : '', onclick: () => { emoji = e; paint(); } }, e))),
      photo ? null : h('div', { class: 'gr-tints' }, TINTS.map((t) => h('button', { class: t === tint ? 'on' : '', style: { background: t }, 'aria-label': '색', onclick: () => { tint = t; paint(); } }))));
    file.onchange = async () => { const f = file.files[0]; file.value = ''; if (!f) return; try { photo = await squareImage(f, 200); paint(); } catch (e) { toast(e.message); } };
    paint();
    const owner = g.owner === S.user.id;
    const mem = h('div', { class: 'gr-mem' }, B.members.map((m) => {
      const out = owner && m.id !== S.user.id ? h('button', { class: 'gr-txt danger' }, '내보내기') : null;
      if (out) {
        let armed = 0;
        out.onclick = async () => {
          if (Date.now() - armed > 2500) { armed = Date.now(); out.textContent = '한 번 더'; setTimeout(() => { if (out.isConnected) out.textContent = '내보내기'; }, 2500); return; }
          try { await kickMember(id, m.id); out.closest('.gr-mem-r').remove(); load(); } catch (e) { toast(e.message); }
        };
      }
      return h('div', { class: 'gr-mem-r' }, face(m, 32), h('span', { class: 'nm' }, m.name, g.owner === m.id ? h('small', {}, '만든 사람') : null), out);
    }));
    const err = h('div', { class: 'err' });
    const leave = h('button', { class: 'btn danger' }, '나가기');
    let armed = 0;
    leave.onclick = async () => {
      if (Date.now() - armed > 2500) { armed = Date.now(); leave.textContent = '한 번 더 누르면 나갑니다'; setTimeout(() => { if (leave.isConnected) leave.textContent = '나가기'; }, 2500); return; }
      try { await leaveGroup(id); m.close(); go('#/study'); } catch (e) { toast(e.message); }
    };
    const save = h('button', { class: 'btn' }, '저장');
    const m = modal({ title: '그룹 설정', body: h('div', { class: 'gr-form' },
      h('label', {}, '이름'), name, h('label', {}, '사진'), pic, file,
      h('label', {}, '이번 주 목표 (모두 합쳐 몇 문제)'), goal,
      h('label', {}, `멤버 ${B.members.length}명`), mem, err), actions: [leave, save] });
    save.onclick = async () => {
      const gl = parseInt(goal.value, 10);
      if (!name.value.trim()) { shake(name); return; }
      if (!(gl >= 10)) { shake(goal); err.textContent = '목표는 10문제 이상으로 정해 주세요.'; return; }
      busy(save, true);
      try { await updateGroup(id, { name: name.value.trim(), emoji, tint, photo: photo === g.photo ? null : photo, goal: gl }); m.close(); load(); toast('저장했습니다'); } catch (e) { busy(save, false, '저장'); err.textContent = e.message; }
    };
  }

  load();
  const root = shell({ title: '스터디', logo: true, head: false, active: 'study', body, tone: 'gray', right: bell, left: h('button', { class: 'ib', 'aria-label': '뒤로', onclick: () => go('#/study') }, icon('back')) });
  root.append(dscrim, drawer);
  const prevClean = root.cleanup;
  root.cleanup = () => { prevClean?.(); document.removeEventListener('keydown', escFeed); };
  return root;
}

const esc = (s) => s;
const safe = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
