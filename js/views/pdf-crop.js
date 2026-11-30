import { h, icon, toast } from '../ui.js';
import { listFiles } from '../data/files.js';
import { getPdf } from '../data/offline.js';
import { pdfjs } from './pdf-viewer.js';

// ─────────────────────────────────────────────
// PDF 에서 그림 오리기 (문제 그림용)
//  과목 자료 탭의 PDF 를 열고, 네모로 고른 부분을 크게 다시 그려서 PNG 로 돌려줌
//  hint : Claude 가 적어 준 위치 ("5주차 소화기계 12장") → 가장 비슷한 파일, 그 장으로 바로
//  반환 : Promise<Blob | null> (닫으면 null)
// ─────────────────────────────────────────────
const MAXW = 1600;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const norm = (s) => String(s || '').normalize('NFC').toLowerCase().replace(/\.pdf$/i, '')
  .replace(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[_\-\s]*/, '').replace(/[\s_\-.()[\]]/g, '');

// "5주차 소화기계 12장" → { file: '5주차 소화기계', page: 12 }
export function parseFig(fig) {
  const m = String(fig || '').trim().match(/^(.*?)[\s,]*(?:p\.?\s*)?(\d+)\s*(?:장|쪽|p|페이지)?\s*$/i);
  return m ? { file: m[1].trim(), page: +m[2] } : { file: String(fig || '').trim(), page: 1 };
}

export function openPdfCrop({ sub, rangeId = null, hint = '' }) {
  return new Promise((resolve) => {
    let done = false;
    const want = parseFig(hint);
    const root = h('div', { class: 'oe pc' });
    const stageWrap = h('div', { class: 'oe-main' });
    root.append(h('div', { class: 'oe-body' }, stageWrap));
    document.body.append(root);
    document.documentElement.classList.add('pv-open');
    requestAnimationFrame(() => root.classList.add('on'));
    stageWrap.replaceChildren(h('div', { class: 'oe-busy' }, h('i', { class: 'oe-spin' }), h('span', {}, '자료를 불러오는 중')));

    let doc = null; let file = null; let files = []; let pageNo = Math.max(1, want.page || 1);
    let rect = null; let view = null; let pageObj = null;

    function finish(blob) {
      if (done) return; done = true;
      document.removeEventListener('keydown', onKey, true);
      doc?.destroy?.();
      document.documentElement.classList.remove('pv-open');
      root.classList.remove('on'); setTimeout(() => root.remove(), 260);
      resolve(blob || null);
    }
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); finish(null); }
      if (e.key === 'Enter' && rect && (e.target.tagName || '') !== 'INPUT') { e.preventDefault(); cut(); }
    };
    document.addEventListener('keydown', onKey, true);

    (async () => {
      try { files = (await listFiles(sub.id)).filter((f) => /\.pdf$/i.test(f.filename || '') || f.key); } catch { files = []; }
      if (!files.length) { toast('이 과목에 올라온 PDF가 없습니다'); finish(null); return; }
      const w = norm(want.file);
      const score = (f) => {
        if (!w) return f.range_id === rangeId ? 1 : 0;
        const fn = norm(f.filename || ''); const n = norm(`${f.series || ''}${f.week ? `${f.week}주차` : ''}${f.filename || ''}`);
        if (fn && (fn === w || n.includes(w) || w.includes(fn))) return 3;
        return [...w].filter((c) => n.includes(c)).length / w.length + (f.range_id === rangeId ? 0.1 : 0);
      };
      file = files.slice().sort((a, b) => score(b) - score(a))[0];
      build();
    })();

    function build() {
      const sel = h('select', { class: 'input sel oe-file' }, files.map((f) => h('option', { value: f.id, selected: f.id === file.id }, `${f.series || f.filename}${f.week ? ` ${f.week}주차` : ''}`)));
      const pgIn = h('input', { class: 'oe-pg', type: 'number', min: 1, value: pageNo });
      const pgN = h('span', { class: 'oe-pgn' });
      const canvas = h('canvas', { class: 'oe-pdf' });
      const band = h('i', { class: 'oe-crop', hidden: true });
      const holder = h('div', { class: 'oe-pdfbox' }, canvas, band);
      const scroller = h('div', { class: 'oe-pdfscroll' }, holder);
      const cutBtn = h('button', { class: 'btn ink sm oe-cut', disabled: true, title: '그림 부분을 쭉 그어서 네모로 고른 뒤 누르세요', onclick: () => cut() }, icon('check', 'icon s'), '오리기', h('kbd', { class: 'k' }, 'Enter'));
      const bar = h('div', { class: 'oe-cbar' },
        h('button', { class: 'tool-ic', 'aria-label': '닫기', title: '닫기', onclick: () => finish(null) }, icon('back')),
        sel,
        h('div', { class: 'oe-pgs' },
          h('button', { class: 'tool-ic', 'aria-label': '이전 장', onclick: () => go(pageNo - 1) }, icon('back', 'icon s')),
          pgIn, pgN,
          h('button', { class: 'tool-ic', 'aria-label': '다음 장', onclick: () => go(pageNo + 1) }, icon('right', 'icon s'))),
        h('div', { class: 'sp' }),
        h('button', { class: 'btn ghost sm', onclick: () => { rect = { x: 0, y: 0, w: 1, h: 1 }; drawBand(); } }, '장 전체'),
        cutBtn);
      stageWrap.replaceChildren(h('div', { class: 'oe-cropper' }, bar, scroller));

      async function load() {
        holder.classList.add('ld');
        try {
          const L = await pdfjs();
          const data = await getPdf(file, null);
          doc = await L.getDocument({ data, isEvalSupported: false, isOffscreenCanvasSupported: false, maxImageSize: 4096 * 4096 }).promise;
          pgN.textContent = `/ ${doc.numPages}`;
          await go(Math.min(pageNo, doc.numPages));
        } catch (e) { toast(e.message || 'PDF를 열지 못했습니다'); holder.classList.remove('ld'); }
      }
      async function go(n) {
        if (!doc) return;
        n = Math.max(1, Math.min(doc.numPages, n | 0 || 1));
        pageNo = n; pgIn.value = n; rect = null; drawBand();
        holder.classList.add('ld');
        pageObj = await doc.getPage(n);
        const base = pageObj.getViewport({ scale: 1 });
        const W = Math.max(280, scroller.clientWidth - 32); const H = Math.max(280, scroller.clientHeight - 32);
        view = pageObj.getViewport({ scale: Math.min(W / base.width, H / base.height) });
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.round(view.width * dpr); canvas.height = Math.round(view.height * dpr);
        canvas.style.width = `${view.width}px`; canvas.style.height = `${view.height}px`;
        holder.style.width = `${view.width}px`; holder.style.height = `${view.height}px`;
        await pageObj.render({ canvasContext: canvas.getContext('2d'), viewport: view, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null }).promise;
        holder.classList.remove('ld');
      }
      build.go = go;
      pgIn.addEventListener('change', () => go(+pgIn.value));
      sel.addEventListener('change', async () => { file = files.find((f) => f.id === sel.value); doc?.destroy?.(); doc = null; pageNo = 1; await load(); });
      function drawBand() {
        cutBtn.disabled = !rect; band.hidden = !rect;
        if (rect) Object.assign(band.style, { left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.w * 100}%`, height: `${rect.h * 100}%` });
      }
      build.drawBand = drawBand;
      let st = null;
      holder.addEventListener('pointerdown', (e) => {
        if (st || !view) return;
        const r = holder.getBoundingClientRect();
        st = { id: e.pointerId, x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
        holder.setPointerCapture(e.pointerId); e.preventDefault();
      });
      holder.addEventListener('pointermove', (e) => {
        if (!st || e.pointerId !== st.id) return;
        const r = holder.getBoundingClientRect();
        const x = clamp((e.clientX - r.left) / r.width); const y = clamp((e.clientY - r.top) / r.height);
        rect = { x: Math.min(st.x, x), y: Math.min(st.y, y), w: Math.abs(x - st.x), h: Math.abs(y - st.y) };
        if (!st.raf) st.raf = requestAnimationFrame(() => { if (st) st.raf = 0; drawBand(); });
      });
      const up = (e) => { if (!st || e.pointerId !== st.id) return; if (st.raf) cancelAnimationFrame(st.raf); st = null; if (rect && (rect.w < 0.03 || rect.h < 0.03)) rect = null; drawBand(); };
      holder.addEventListener('pointerup', up); holder.addEventListener('pointercancel', up);
      requestAnimationFrame(load);
    }

    // 고른 부분만 크게 다시 그려서 돌려줌
    let cutting = false;
    async function cut() {
      if (!rect || !pageObj || cutting) return;
      cutting = true;
      try {
        const base = pageObj.getViewport({ scale: 1 });
        const cw = rect.w * base.width; const ch = rect.h * base.height;
        const sc = Math.min(4, Math.max(1.5, MAXW / Math.max(cw, ch)));
        const vp = pageObj.getViewport({ scale: sc });
        const out = document.createElement('canvas');
        out.width = Math.round(cw * sc); out.height = Math.round(ch * sc);
        const c = out.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, out.width, out.height);
        await pageObj.render({ canvasContext: c, viewport: vp, transform: [1, 0, 0, 1, -rect.x * vp.width, -rect.y * vp.height] }).promise;
        const blob = await new Promise((ok) => out.toBlob(ok, 'image/png'));
        finish(blob);
      } catch (e) { toast(e.message || '오리지 못했습니다'); }
      cutting = false;
    }
  });
}
