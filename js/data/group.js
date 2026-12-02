import { sb } from '../sb.js';
import { h } from '../ui.js';
import { S } from '../app.js';

// ─────────────────────────────────────────────
// 스터디 그룹 · 프로필 사진
// ─────────────────────────────────────────────
export const COLORS = ['#FF8A5B', '#5B8CFF', '#2EC4A6', '#B57BFF', '#FFC93C', '#FF6B9A', '#36B5E8', '#8BC34A', '#F5A524', '#7C83FD'];
export const TINTS = ['#FFE7A3', '#DDE8FF', '#D3F4EA', '#FFE0EC', '#EADFFF', '#FFE3D3'];
export const EMOJIS = ['🌿', '📜', '🧠', '🫀', '🦴', '💊', '🔥', '🐣', '🦉', '🍀', '⚡', '🐯', '🍵', '🌙', '🎯', '🚀'];
export const colorOf = (m) => COLORS[(m?.color ?? 0) % COLORS.length];
export const dark = (c) => c === '#FFC93C' || c === '#F5A524';

async function rpc(fn, args) {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error(/[가-힣]/.test(error.message) ? error.message : '처리하지 못했습니다');
  return data;
}

export const myGroups = () => rpc('my_groups');
export const groupBoard = (id, from) => rpc('group_board', { p_group: id, p_from: from });
export const createGroup = (name, emoji, tint, goal) => rpc('create_group', { p_name: name, p_emoji: emoji, p_tint: tint, p_goal: goal });
export const updateGroup = (id, v) => rpc('update_group', { p_group: id, p_name: v.name ?? null, p_emoji: v.emoji ?? null, p_tint: v.tint ?? null, p_photo: v.photo ?? null, p_goal: v.goal ?? null });
export const leaveGroup = (id) => rpc('leave_group', { p_group: id });
export const kickMember = (id, u) => rpc('kick_member', { p_group: id, p_user: u });
export const findUser = async (name) => (await rpc('find_user', { p_username: name }))?.[0] || null;
export const inviteUser = (id, u) => rpc('invite_user', { p_group: id, p_user: u });
export const cancelInvite = (id, u) => rpc('cancel_invite', { p_group: id, p_user: u });
export const answerInvite = (id, yes) => rpc('answer_invite', { p_group: id, p_accept: yes });
export const poke = (id, u, line) => rpc('poke', { p_group: id, p_user: u, p_line: line });
export const react = (ev, e) => rpc('react_event', { p_event: ev, p_emoji: e });

// 내 과목별 진도를 올려 둠 (스터디 과목별 진도 탭용). 실패해도 조용히
export function shareProgress(prog) {
  const items = [...prog].map(([sid, p]) => ({ subject_id: sid, range_id: p.range?.id || null, pct: p.pct }));
  if (items.length) sb.rpc('set_progress', { p_items: items }).then(() => {}, () => {});
}

// ── 프로필 사진 ──
// 가운데를 정사각형으로 잘라 작게 (기본 240px)
export async function squareImage(file, size = 240) {
  let src;
  try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch {
    const u = URL.createObjectURL(file);
    try { src = new Image(); src.src = u; await src.decode(); } catch { throw new Error('사진을 읽을 수 없습니다'); } finally { setTimeout(() => URL.revokeObjectURL(u), 1000); }
  }
  const w = src.width || src.naturalWidth; const hh = src.height || src.naturalHeight;
  const s = Math.min(w, hh);
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const c = cv.getContext('2d');
  c.fillStyle = '#fff'; c.fillRect(0, 0, size, size);
  c.imageSmoothingQuality = 'high';
  c.drawImage(src, (w - s) / 2, (hh - s) / 2, s, s, 0, 0, size, size);
  src.close?.();
  return cv.toDataURL('image/jpeg', 0.82);
}
export async function setAvatar(dataUrl) {
  await rpc('set_avatar', { p_img: dataUrl || '' });
  S.avatar = dataUrl || null;
  try { localStorage.setItem('kmed:avatar', JSON.stringify({ id: S.user?.id, img: S.avatar })); } catch { /* 가득 참 */ }
}
export async function loadMyAvatar() {
  try { const c = JSON.parse(localStorage.getItem('kmed:avatar') || 'null'); if (c?.id === S.user?.id) S.avatar = c.img; } catch { /* 무시 */ }
  const { data, error } = await sb.from('avatars').select('img').eq('user_id', S.user.id).maybeSingle();
  if (error) return S.avatar || null;
  S.avatar = data?.img || null;
  try { localStorage.setItem('kmed:avatar', JSON.stringify({ id: S.user.id, img: S.avatar })); } catch { /* 가득 참 */ }
  return S.avatar;
}

// 동그란 얼굴 : 사진이 있으면 사진, 없으면 이름 첫 글자
export function face(m, size = 40, cls = '') {
  const c = m.color === undefined && m.id === S.user?.id ? null : colorOf(m);
  const el = h('span', { class: `uface ${cls}`.trim(), style: { width: `${size}px`, height: `${size}px`, fontSize: `${Math.round(size * 0.38)}px`, background: c || undefined, color: c && dark(c) ? '#5A4300' : undefined } });
  const img = m.avatar ?? (m.id === S.user?.id ? S.avatar : null);
  if (img) el.append(h('img', { src: img, alt: '' }));
  else el.append((m.name || '?').slice(0, 1));
  if (!c && !img) el.classList.add('plain');
  return el;
}

// ── 날짜 ──
const pad = (n) => String(n).padStart(2, '0');
export const dkey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
export function weekStart(d = new Date()) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }

// ── 멘트 : 상황별로 모아 두고, 날짜와 사람으로 섞어 하나 고름 (같은 날엔 같은 문구) ──
export const LINES = {
  first: ['공부 괴물', '이 구역의 왕', '책상이랑 결혼함', '손가락에 불남', '혼자 다른 학기 사는 중', '문제 학살자', '도서관 지박령', '잠은 사치', '1등은 원래 외로움', '숨 쉬듯 공부', '왕관이 무거움', '적수가 없음'],
  second: ['무섭게 추격 중', '1등 뒤통수 보임', '은메달 거부함', '칼 가는 중', '조용히 쫓아가는 중', '역전 시나리오 작성 중', '1등 자리 찜해 둠'],
  third: ['동메달도 메달임', '시상대는 탔음', '아슬아슬 줄타기', '여기서 멈출 순 없다', '3등도 잘한 거 맞음', '시상대 끝자리 사수'],
  down: ['방금 털림', '뒤통수 맞음', '왕좌에서 미끄러짐', '멘탈 수습 중', '이게 무슨 일이야', '등 뒤가 서늘함', '잠깐 한눈판 사이에'],
  up: ['떡상 중', '역전의 명수', '날아오르는 중', '오늘 폼 미쳤다', '기세 좋다', '올라가는 중'],
  idle: ['잠수 중 🫧', '행방불명', '이불 밖은 위험해', '침대랑 계약함', '실종 신고 접수', '오늘은 쉬는 날인가 봄', '앱 지운 거 아니죠', '연락 두절'],
  warm: ['슬슬 시동 중 🛵', '워밍업 중', '발만 담가 봄', '아직 본 게임 아님', '몸 푸는 중', '천천히 가는 중'],
  last: ['숨은 실력자 (아마도)', '다음 주엔 다를 예정', '겸손 모드', '바닥은 단단함', '올라갈 일만 남음', '뒤에서 지켜보는 중'],
  streak: ['{a}님 {n}일 연속. 아무도 못 말림', '{a}님 {n}일째 출석 중. 슬슬 무서움', '{a}님 {n}일 연속 공부. 사람 맞나요', '{a}님 연속 기록 {n}일. 불붙었다'],
  pass: ['{a}님이 {b}님을 밀어내고 {n}위 탈환', '{a}님이 {b}님을 제쳤어요. {b}님 정신 차려요', '{b}님, {a}님한테 방금 따라잡혔어요', '{a}님 {n}위 등극. 순위표 흔들림'],
  chase: ['{b}님까지 {n}문제. 오늘 안에 역전 가능 🔥', '{b}님이랑 {n}문제 차이. 거의 다 왔어요', '{b}님 바로 앞이에요. {n}문제만 더'],
  far: ['{b}님까지 {n}문제. 꿈은 크게', '{b}님까지 {n}문제. 천 리 길도 한 문제부터'],
  top: ['지금 1등이에요. 뒤에서 {b}님이 쫓아오는 중', '1등 지키는 중. {b}님과 {n}문제 차이', '왕좌 사수 중. {b}님이 {n}문제 뒤에 있어요'],
  alone: ['지금 1등이에요. 아무도 못 따라옴', '혼자 달리는 중'],
  zero: ['오늘 0문제. 순위표가 기다리는 중', '오늘은 아직 0문제. 한 문제만 풀어 봐요'],
  poke: ['{a}님이 콕 찔렀어요 👉 오늘 공부 안 하면 소문남', '{a}님이 찔렀어요. 일어나요 공부해야죠', '👉 {a}님: 거기 누구 없어요?', '{a}님이 당신을 찾고 있어요 🔎'],
  hundred: ['{a}님 오늘 {n}문제 돌파', '{a}님 하루 {n}문제. 손 괜찮아요?'],
  goal: ['이번 주 목표 {n}문제 달성. 다 같이 박수', '목표 {n}문제 깼어요. 남은 날은 보너스'],
  join: ['{a}님이 들어왔어요. 환영해요', '{a}님 합류. 경쟁자 추가'],
};
function hash(s) { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; }
export function line(kind, seed, vars = {}) {
  const list = LINES[kind] || [''];
  const t = list[hash(`${dkey(new Date())}:${kind}:${seed}`) % list.length];
  return t.replace(/\{(\w)\}/g, (_, k) => vars[k] ?? '');
}
