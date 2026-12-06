import { h, icon, gradeLabel } from '../ui.js';
import { S, isAdmin, signOut, go, limited } from '../app.js';
import { openGuide } from './guide.js';
import { face } from '../data/group.js';

// 상단 바 + 숨겨진 사이드바(☰)
export function shell({ title, active, left, right, body, tone, fit, logo, head }) {
  const scrim = h('div', { class: 'scrim', onclick: close });
  const nav = (ic, label, hash, key) => h('button', {
    class: 'nav-i' + (active === key ? ' on' : ''),
    onclick: () => { close(); setTimeout(() => go(hash), 180); },
  }, icon(ic), label);

  const side = h('aside', { class: 'side', 'aria-hidden': 'true' },
    h('div', { class: 'side-me' },
      face({ id: S.user?.id, name: S.profile.name || S.profile.email }, 44),
      h('div', {}, h('div', { class: 'n' }, S.profile.name || S.profile.email), h('div', { class: 'm' }, gradeLabel(S.grade))),
    ),
    nav('home', '홈', '#/home', 'home'),
    nav('chart', '내 학습', '#/stats', 'stats'),
    limited() ? null : nav('users', '스터디', '#/study', 'study'),
    nav('cal', '일정', '#/plan', 'plan'),
    nav('gear', '설정', '#/settings', 'settings'),
    isAdmin() ? nav('shield', '관리', '#/admin', 'admin') : null,
    h('button', { class: 'nav-i', onclick: () => { close(); setTimeout(openGuide, 200); } }, icon('book'), '사용법 안내'),
    h('div', { class: 'sp' }),
    h('button', { class: 'nav-i', onclick: () => { close(); signOut(); } }, icon('out'), '로그아웃'),
  );

  function open() { scrim.classList.add('on'); side.classList.add('on'); side.setAttribute('aria-hidden', 'false'); }
  function close() { scrim.classList.remove('on'); side.classList.remove('on'); side.setAttribute('aria-hidden', 'true'); }

  const top = h('header', { class: 'top' },
    // 로고가 있는 탭 화면(홈, 내 학습, 스터디, 일정, 설정)은 메뉴, 나머지는 뒤로
    left || (active === 'home' || logo
      ? h('button', { class: 'ib', 'aria-label': '메뉴', onclick: open }, icon('menu'))
      : h('button', { class: 'ib', 'aria-label': '뒤로', onclick: () => go('#/home') }, icon('back'))),
    logo ? h('button', { class: 'logo-btn', 'aria-label': '홈', onclick: () => go('#/home') }, h('img', { class: 'logo-h', src: 'icons/logo-h.png', alt: '工夫韓醫 YRR STUDY' }))
      : typeof title === 'string' ? h('div', { class: 'ttl' }, title) : title,
    h('div', { class: 'right' }, right),
  );

  const onScroll = () => top.classList.toggle('scrolled', window.scrollY > 4);
  window.addEventListener('scroll', onScroll, { passive: true });
  // 상단 상태 표시줄, 사파리 위쪽 흐림 색을 화면 바탕색과 맞춤 (회색 화면 위에 흰 띠가 생기지 않게)
  const paper = tone === 'gray' ? '#F4F5F7' : '#FFFFFF';
  document.documentElement.style.backgroundColor = paper;
  document.body.style.backgroundColor = paper;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', paper);
  const root = h('div', { class: [tone === 'gray' ? 'tone-gray' : '', fit ? `fit ${fit}` : ''].join(' ').trim() }, top, h('main', { class: 'page' }, logo && head !== false ? h('div', { class: 'page-head' }, h('h1', {}, title)) : null, body), scrim, side);
  root.cleanup = () => window.removeEventListener('scroll', onScroll);
  return root;
}
