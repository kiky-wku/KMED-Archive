import { h, icon, toast, seg, drawer } from '../ui.js';
import { loadCards } from '../data/hanja.js';
import { loadSentences, loadItems, saveItem, clearItems } from '../data/study.js';
import { unitPicker } from './units.js';
import { hint } from './hint.js';

// ─────────────────────────────────────────────
// 엄한문 순서 맞추기 : 해석 순서대로 카드 누르기 → 채점 → 정답 순서 다시 보기
// ─────────────────────────────────────────────
const KIND = 'um_order';
const SPEED = { slow: 900, mid: 560, fast: 320 };

export function umOrder(ctx, el) {
  let alive = true;
  const offs = [];
  const timers = new Map();
  el.append(h('div', { class: 'q-skel' },
    h('div', { class: 'bar' }, h('i', { class: 'skel', style: { width: '130px' } }), h('i', { class: 'skel', style: { width: '220px' } })),
    h('i', { class: 'skel ox-sk' }), h('i', { class: 'skel ox-sk' })));

  (async () => {
    const [{ units }, sents, items] = await Promise.all([loadCards(ctx.range.id), loadSentences(ctx.range.id), loadItems(KIND)]);
    if (!alive) return;
    el.replaceChildren();
    el.classList.add('q-in');
    if (!sents.length) { el.append(h('div', { class: 'empty' }, '등록된 문장이 없습니다')); return; }

    const selKey = `kmed:units:${ctx.range.id}`;
    let sel = [];
    try { sel = JSON.parse(localStorage.getItem(selKey) || '[]').filter((u) => units.some((x) => x.id === u)); } catch { sel = []; }
    let filter = 'all';
    let speed = localStorage.getItem('kmed:speed') || 'mid';
    let order = null; // 섞은 순서 (id 배열)

    const st = (id) => items.get(id)?.status || null;
    const picksOf = (id) => (Array.isArray(items.get(id)?.data?.picks) ? items.get(id).data.picks : []);
    const scope = () => sents.filter((s) => !sel.length || sel.includes(s.unit_id));

    const counts = h('div', { class: 'q-counts' });
    const list = h('div', { class: 'ox-list' });
    const fSeg = seg([['all', '전체'], ['no', '틀린 문장']], filter, (v) => { filter = v; draw(); });
    el.append(
      h('div', { class: 'q-bar' },
        units.length ? unitPicker(units, sel, (v) => { sel = v; order = null; try { localStorage.setItem(selKey, JSON.stringify(sel)); } catch { /* 무시 */ } draw(); }) : null,
        fSeg, counts, h('div', { class: 'sp' }),
        h('div', { class: 'spd' }, h('span', {}, '속도'), seg([['slow', '느림'], ['mid', '보통'], ['fast', '빠름']], speed, (v) => { speed = v; try { localStorage.setItem('kmed:speed', v); } catch { /* 무시 */ } })),
        h('button', { class: 'tool-ic', title: '섞기', 'aria-label': '섞기', onclick: () => { order = shuffle(scope().map((s) => s.id)); draw(); toast('문장을 섞었습니다'); } }, icon('shuffle')),
        h('button', { class: 'tool-ic', title: '원래 순서', 'aria-label': '원래 순서', onclick: () => { order = null; draw(); toast('원래 순서로 되돌렸습니다'); } }, icon('restore')),
        h('button', { class: 'tool-ic', title: '입력 지우기', 'aria-label': '입력 지우기', onclick: clearAll }, icon('trash')),
        h('button', { class: 'tool-ic rec-btn', title: '기록', 'aria-label': '기록', onclick: () => openRecords() }, icon('list'))),
      list,
      h('div', { class: 'ox-foot' }, h('button', { class: 'btn ink', onclick: gradeAll }, '보이는 문장 모두 채점')));

    function visible() {
      let arr = scope();
      if (order) { const m = new Map(order.map((id, i) => [id, i])); arr = arr.slice().sort((a, b) => (m.get(a.id) ?? 1e9) - (m.get(b.id) ?? 1e9)); }
      if (filter === 'no') arr = arr.filter((s) => st(s.id) === 'no');
      return arr;
    }
    function renderCounts() {
      const sc = scope();
      const ok = sc.filter((s) => st(s.id) === 'ok').length;
      const no = sc.filter((s) => st(s.id) === 'no').length;
      counts.replaceChildren(
        h('span', {}, h('b', {}, sc.length - ok - no), ' 남음'),
        h('span', { class: 'ok' }, h('b', {}, ok), ' 맞음'),
        h('span', { class: 'no' }, h('b', {}, no), ' 틀림'));
    }

    const views = new Map(); // id → { el, row, ans, btn }
    // 문장이 많으면 폰 브라우저가 멈춤 → 20개씩, 내려가면 더 그림
    const STEP = 20;
    let cur = []; let shown = 0;
    const tail = h('div', { class: 'ox-more' });
    const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) more(); }, { rootMargin: '800px 0px' }) : null;
    offs.push(() => io?.disconnect());
    function more(upto = shown + STEP) {
      const end = Math.min(cur.length, upto);
      if (end <= shown) return;
      const frag = document.createDocumentFragment();
      for (let i = shown; i < end; i++) frag.append(item(cur[i], i));
      shown = end;
      tail.before(frag);
      if (shown >= cur.length) io?.unobserve(tail);
    }
    function draw() {
      timers.forEach((t) => t.forEach(clearTimeout)); timers.clear();
      views.clear();
      renderCounts();
      cur = visible(); shown = 0;
      if (!cur.length) { list.replaceChildren(h('div', { class: 'box-empty' }, filter === 'no' ? '틀린 문장이 없습니다' : '문장이 없습니다')); return; }
      list.replaceChildren(tail);
      more();
      if (io) { io.unobserve(tail); if (shown < cur.length) io.observe(tail); } else more(cur.length);
    }

    function item(s, i) {
      const row = h('div', { class: 'ox-cards' });
      const ans = h('div', { class: 'ox-ans' });
      const btn = h('button', { class: 'btn sm ink ox-check' });
      const ta = h('textarea', { class: 'ox-tr', rows: 1, placeholder: '해석 (선택)', spellcheck: 'false' });
      ta.value = items.get(s.id)?.data?.t || '';
      const fit = () => { if (!ta.isConnected || !ta.value) { ta.style.height = ''; return; } ta.style.height = 'auto'; ta.style.height = `${ta.scrollHeight}px`; };
      ta.addEventListener('input', () => { fit(); saveItem(KIND, items, s.id, { data: { t: ta.value } }, 700); });
      requestAnimationFrame(fit);
      const hn = hint(s.hint);
      const node = h('article', { class: 'ox', style: { animationDelay: `${Math.min(i % STEP, 8) * 0.03}s` } },
        h('header', {},
          h('span', { class: 'num' }, i + 1),
          h('div', { class: 'sen' }, s.sentence || s.cards.join('')),
          s.source ? h('span', { class: 'src' }, s.source) : null, hn.btn),
        hn.panel,
        row,
        h('div', { class: 'ox-tools' },
          h('button', { class: 'txt-btn', onclick: () => { saveItem(KIND, items, s.id, { status: null, data: { picks: [] } }); paint(s); renderCounts(); } }, icon('undo', 'icon s'), '다시 고르기')),
        ta, ans, h('div', { class: 'ox-act' }, btn));
      views.set(s.id, { el: node, row, ans, btn });
      paint(s);
      return node;
    }

    // 카드 · 채점 표시
    function paint(s) {
      const v = views.get(s.id); if (!v) return;
      stopAnim(s.id);
      const picks = picksOf(s.id);
      const graded = st(s.id);
      v.row.classList.remove('anim');
      v.row.replaceChildren(...s.cards.map((c, ci) => {
        const p = picks.indexOf(ci);
        let cls = 'oc';
        let badge = p >= 0 ? p + 1 : null;
        if (graded) { cls += p + 1 === s.orders[ci] ? ' good' : ' bad'; badge = s.orders[ci]; }
        else if (p >= 0) cls += ' picked';
        return h('button', { class: cls, onclick: () => pick(s, ci) }, badge != null ? h('i', {}, badge) : null, h('span', {}, c));
      }));
      v.el.classList.toggle('ok', graded === 'ok');
      v.el.classList.toggle('no', graded === 'no');
      if (graded) {
        const seq = s.cards.map((c, ci) => ({ c, o: s.orders[ci] })).sort((a, b) => a.o - b.o);
        v.ans.replaceChildren(
          h('div', { class: 'vd ' + graded }, graded === 'ok' ? '순서 정답' : '순서 오답'),
          h('div', { class: 'tr' }, s.translation),
          h('div', { class: 'seq' }, seq.map((x, n) => h('span', {}, h('b', {}, n + 1), x.c))));
        v.ans.classList.add('on');
        v.btn.replaceChildren(icon('play', 'icon s'), '순서 다시 보기');
        v.btn.onclick = () => play(s);
      } else {
        v.ans.classList.remove('on'); v.ans.replaceChildren();
        v.btn.replaceChildren('채점');
        v.btn.onclick = () => check(s);
      }
    }
    function pick(s, ci) {
      const picks = st(s.id) ? [] : picksOf(s.id).slice();
      const at = picks.indexOf(ci);
      if (at >= 0) picks.splice(at, 1); else picks.push(ci);
      saveItem(KIND, items, s.id, { status: null, data: { picks } });
      paint(s); renderCounts();
      if (picks.length === s.cards.length) setTimeout(() => { if (alive && !st(s.id) && picksOf(s.id).length === s.cards.length) check(s); }, 250);
    }
    function check(s) {
      const picks = picksOf(s.id);
      const ok = s.cards.every((_, ci) => picks.indexOf(ci) + 1 === s.orders[ci]);
      saveItem(KIND, items, s.id, { status: ok ? 'ok' : 'no' }, 0);
      paint(s); renderCounts();
      const v = views.get(s.id);
      v?.el.classList.remove('pulse'); void v?.el.offsetWidth; v?.el.classList.add('pulse');
    }
    function gradeAll() {
      const arr = visible().filter((s) => !st(s.id) && picksOf(s.id).length);
      if (!arr.length) { toast('채점할 문장이 없습니다'); return; }
      arr.forEach(check);
      const ok = arr.filter((s) => st(s.id) === 'ok').length;
      toast(`${arr.length}문장 중 ${ok}개 정답`);
    }

    // 정답 순서대로 하나씩 켜기
    function stopAnim(id) { (timers.get(id) || []).forEach(clearTimeout); timers.delete(id); }
    function play(s) {
      const v = views.get(s.id); if (!v) return;
      stopAnim(s.id);
      const gap = SPEED[speed] || 560;
      const btns = [...v.row.children];
      v.row.classList.add('anim');
      btns.forEach((b) => { b.className = 'oc'; b.querySelector('i')?.remove(); });
      const seq = s.cards.map((_, ci) => ({ ci, o: s.orders[ci] })).sort((a, b) => a.o - b.o);
      v.btn.replaceChildren(icon('skip', 'icon s'), '건너뛰기');
      v.btn.onclick = () => paint(s);
      const t = seq.map((x, n) => setTimeout(() => {
        const b = btns[x.ci]; if (!b) return;
        b.prepend(h('i', {}, n + 1));
        b.classList.add('lit');
      }, 120 + n * gap));
      t.push(setTimeout(() => paint(s), 120 + seq.length * gap + 500));
      timers.set(s.id, t);
    }

    // 지우기 : 지금 화면에 보이는 문장만 (틀린 문장 보기면 틀린 문장만)
    let armed = false;
    function clearAll(e) {
      const btn = e.currentTarget;
      const ids = visible().map((s) => s.id).filter((id) => items.has(id));
      if (!ids.length) { toast('지울 입력이 없습니다'); return; }
      if (!armed) { armed = true; btn.classList.add('armed'); toast(`한 번 더 누르면 ${filter === 'no' ? '틀린 문장' : '보이는 문장'} ${ids.length}개의 입력을 지웁니다`); setTimeout(() => { armed = false; btn.classList.remove('armed'); }, 2500); return; }
      armed = false; btn.classList.remove('armed');
      clearItems(KIND, items, ids);
      draw(); drawRecords(); toast(`${ids.length}문장의 입력을 지웠습니다`);
    }

    // ── 기록 서랍 : 문장 번호 (맞음 초록, 틀림 빨강). 눌러서 고르고 고른 것만 지우기 ──
    let rec = null; let rf = 'all';
    const picked = new Set();
    function openRecords() {
      const body = h('div', { class: 'rec' });
      rec = { body, d: drawer({ title: '기록', body, onClose: () => { rec = null; picked.clear(); } }) };
      drawRecords();
    }
    function drawRecords() {
      if (!rec) return;
      const sc = scope();
      const no = sc.filter((s) => st(s.id) === 'no'); const ok = sc.filter((s) => st(s.id) === 'ok');
      const list = rf === 'no' ? no : rf === 'ok' ? ok : sc;
      [...picked].forEach((id) => { if (!list.some((s) => s.id === id)) picked.delete(id); });
      const tab = (v, label, n) => h('button', { class: v === rf ? 'on' : '', onclick: () => { rf = v; picked.clear(); drawRecords(); } }, label, h('b', {}, n));
      rec.body.replaceChildren(...[
        h('div', { class: 'segc full' }, tab('all', '전체', sc.length), tab('no', '틀림', no.length), tab('ok', '맞음', ok.length)),
        list.length ? h('div', { class: 'jt-rec' }, list.map((s) => h('button', {
          class: 'jr ' + (st(s.id) || '') + (picked.has(s.id) ? ' sel' : ''),
          onclick: () => { picked.has(s.id) ? picked.delete(s.id) : picked.add(s.id); drawRecords(); },
        }, h('b', {}, sc.indexOf(s) + 1), h('span', {}, (s.sentence || s.cards.join('')).slice(0, 4))))) : h('div', { class: 'rec-empty' }, '기록이 없습니다'),
        picked.size ? h('div', { class: 'selbar' }, h('span', {}, `${picked.size}개`),
          picked.size === 1 ? h('button', { onclick: () => goTo([...picked][0]) }, '이 문장으로') : null,
          h('button', { onclick: () => clearPicked() }, '입력 지우기')) : null,
        h('div', { class: 'rec-foot' },
          h('button', { class: 'btn', disabled: !no.length, onclick: () => { rec.d.close(); filter = 'no'; fSeg.set?.('no'); draw(); } }, no.length ? `틀린 ${no.length}문장만 보기` : '틀린 문장 없음'),
          h('button', { class: 'btn ghost', onclick: () => { picked.clear(); list.forEach((s) => picked.add(s.id)); drawRecords(); } }, '모두 고르기')),
      ].filter(Boolean));
    }
    function clearPicked() {
      const ids = [...picked].filter((id) => items.has(id));
      picked.clear();
      if (!ids.length) { drawRecords(); toast('지울 입력이 없습니다'); return; }
      clearItems(KIND, items, ids);
      draw(); drawRecords(); toast(`${ids.length}문장의 입력을 지웠습니다`);
    }
    function goTo(id) {
      rec?.d.close();
      if (!visible().some((s) => s.id === id)) { filter = 'all'; fSeg.set?.('all'); draw(); }
      const at = cur.findIndex((s) => s.id === id);
      if (at >= shown) more(at + 1);
      const v = views.get(id);
      if (v) { v.el.scrollIntoView({ behavior: 'smooth', block: 'center' }); v.el.classList.remove('pulse'); void v.el.offsetWidth; v.el.classList.add('pulse'); }
    }

    draw();
  })();

  return () => { alive = false; timers.forEach((t) => t.forEach(clearTimeout)); offs.forEach((f) => f()); };
}

function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
