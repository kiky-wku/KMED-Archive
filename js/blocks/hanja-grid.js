import { h, seg, icon, toast } from '../ui.js';
import { unitPicker } from './units.js';
import { loadCards, loadProgress, uniqueCards } from '../data/hanja.js';
import { loadWordbook, wbAdd } from '../data/study.js';

// ─────────────────────────────────────────────
// 한자 목록 : 맞음 초록 · 틀림 빨강 · 안 함 회색, 검색하면 해당 칸 확대
// ─────────────────────────────────────────────
export function hanjaGrid(ctx, el) {
  let alive = true;
  const sk = h('div', { class: 'g-skel' },
    h('div', { class: 'bar' }, h('i', { class: 'skel', style: { width: '130px' } }), h('i', { class: 'skel', style: { width: '290px' } })),
    h('div', { class: 'hg' }, Array.from({ length: 40 }, () => h('i', { class: 'skel' }))));
  el.append(sk);
  (async () => {
    const [{ cards, units }, prog, , wb] = await Promise.all([loadCards(ctx.range.id), loadProgress(ctx.pool), document.fonts?.ready, ctx.subject?.id ? loadWordbook(ctx.subject.id).catch(() => null) : null]);
    if (!alive) return;
    if (!cards.length) { el.replaceChildren(h('div', { class: 'empty' }, '등록된 한자가 없습니다')); return; }

    let mode = 'r';
    let sel = [];
    const search = h('input', { type: 'search', placeholder: '한자 · 훈 · 음 검색' });
    const legend = h('div', { class: 'q-counts' });
    // 단어장에 담기 : 칸을 눌러 고르거나 '틀린 것 고르기'로 한 번에
    const picked = new Set();
    const pickWrong = h('button', { class: 'txt-btn hg-pw', onclick: () => {
      const wrong = [...grid.querySelectorAll('.hc.no')].map((c) => c.dataset.c);
      const all = wrong.every((c) => picked.has(c));
      wrong.forEach((c) => (all ? picked.delete(c) : picked.add(c)));
      paintPick();
    } }, icon('bookmark', 'icon s'), '틀린 것 고르기');
    const selN = h('span', { class: 'hg-sn' });
    const addBtn = h('button', { class: 'btn ink', onclick: () => {
      const list = [...picked]; if (!list.length || !wb) return;
      const before = wb.size; wbAdd(ctx.subject.id, wb, list);
      const n = wb.size - before;
      toast(n ? `${n}자를 단어장에 담았습니다` : '이미 단어장에 있는 한자입니다');
      picked.clear(); paintPick();
    } }, '단어장에 담기');
    const selBar = h('div', { class: 'hg-selbar' }, selN,
      h('button', { class: 'txt-btn', onclick: () => { picked.clear(); paintPick(); } }, '고르기 취소'), addBtn);
    function paintPick() {
      grid.querySelectorAll('.hc').forEach((c) => {
        c.classList.toggle('pick', picked.has(c.dataset.c));
        c.classList.toggle('inwb', !!wb?.has(c.dataset.c));
      });
      selN.textContent = `${picked.size}자 고름`;
      selBar.classList.toggle('on', picked.size > 0);
      const wrong = [...grid.querySelectorAll('.hc.no')].map((c) => c.dataset.c);
      pickWrong.style.display = wb && wrong.length ? '' : 'none';
      pickWrong.lastChild.textContent = wrong.length && wrong.every((c) => picked.has(c)) ? '틀린 것 고르기 취소' : `틀린 ${wrong.length}자 고르기`;
    }
    const result = h('div', { class: 'g-result' });
    const grid = h('div', { class: 'hg' });
    const wrap = h('div', { class: 'g-wrap' },
      h('div', { class: 'q-bar hg-bar' },
        h('div', { class: 'hg-top' },
          seg([['r', '한자 읽기'], ['h', '한자 쓰기']], mode, (v) => { mode = v; draw(); }),
          legend, pickWrong),
        h('div', { class: 'hg-find' },
          units.length ? unitPicker(units, sel, (v) => { sel = v; draw(); }) : null,
          h('label', { class: 'srch' }, icon('search', 'icon s'), search))),
      result, grid, selBar,
    );
    grid.addEventListener('click', (e) => {
      const c = e.target.closest('.hc'); if (!c || !wb) return;
      picked.has(c.dataset.c) ? picked.delete(c.dataset.c) : picked.add(c.dataset.c);
      paintPick();
    });

    function draw() {
      const list = uniqueCards(cards, sel);
      const st = prog[mode];
      let ok = 0, no = 0;
      grid.replaceChildren(...list.map((c, i) => {
        const s = st.get(c.ch); if (s === 'ok') ok++; else if (s === 'no') no++;
        return h('div', { class: 'hc ' + (s || '') + '', 'data-c': c.ch, 'data-r': c.readings.join(' ') },
          h('div', { class: 'h' }, c.ch), h('div', { class: 'u' }, c.readings.join(' / ')));
      }));
      legend.replaceChildren(
        h('span', { class: 'ok' }, h('b', {}, ok), ' 맞음'),
        h('span', { class: 'no' }, h('b', {}, no), ' 틀림'),
        h('span', {}, h('b', {}, list.length - ok - no), ' 남음'));
      paintPick();
      find();
    }
    function find() {
      const q = search.value.trim();
      const nq = q.replace(/\s+/g, '');
      let n = 0, first = null;
      grid.querySelectorAll('.hc').forEach((c) => {
        const hit = !!q && (c.dataset.c.includes(q) || c.dataset.r.replace(/\s+/g, '').includes(nq));
        c.classList.toggle('hit', hit);
        if (hit) { n++; first = first || c; }
      });
      grid.classList.toggle('searching', !!q);
      result.textContent = q ? (n ? `${n}개 찾음` : '결과가 없습니다') : '';
      first?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    search.addEventListener('input', find);
    draw();
    // 다 그린 뒤 레이아웃까지 끝나면 한 번에 등장
    sk.classList.add('out');
    await new Promise((r) => setTimeout(r, 120));
    if (!alive) return;
    el.replaceChildren(wrap);
    // 화면에 보이는 줄만 위에서부터 차례로 (나머지는 그대로 → 버벅임 없음)
    const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length || 1;
    const rows = Math.ceil(innerHeight / 80) + 1;
    [...grid.children].slice(0, cols * rows).forEach((c, i) => {
      c.classList.add('rw'); c.style.setProperty('--d', `${Math.floor(i / cols) * 0.03 + (i % cols) * 0.006}s`);
    });
    void wrap.offsetHeight;
    requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('ready')));
  })();
  return () => { alive = false; };
}
