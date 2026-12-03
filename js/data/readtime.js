import { sb } from '../sb.js';

// ─────────────────────────────────────────────
// 자습서 보는 시간 : 실제로 움직일 때만 5분 칸 단위로 셈
//  쪽 넘김, 스크롤, 필기, 키보드가 2분 안에 있었고 화면이 보이고 있을 때
//  같은 5분 칸은 한 번만 보냄 (서버에서 하루 3시간까지)
// ─────────────────────────────────────────────
const IDLE = 120000;
const slotNow = () => { const d = new Date(); return `${d.toDateString()}:${Math.floor((d.getHours() * 60 + d.getMinutes()) / 5)}`; };
let sent = '';

export function startReading(root) {
  let last = 0;
  const tick = () => {
    if (document.visibilityState !== 'visible' || Date.now() - last > IDLE) return;
    const s = slotNow();
    if (s === sent) return;
    sent = s;
    sb.rpc('study_tick').then(() => {}, () => { sent = ''; });
  };
  const poke = () => { last = Date.now(); tick(); };
  const evs = ['pointerdown', 'wheel', 'touchstart', 'keydown'];
  evs.forEach((e) => root.addEventListener(e, poke, { passive: true, capture: true }));
  root.addEventListener('scroll', poke, { passive: true, capture: true });
  const iv = setInterval(tick, 20000);
  return () => {
    clearInterval(iv);
    evs.forEach((e) => root.removeEventListener(e, poke, { capture: true }));
    root.removeEventListener('scroll', poke, { capture: true });
  };
}
