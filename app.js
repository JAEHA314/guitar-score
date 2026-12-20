(() => {
  'use strict';
  /* 이전 버전이 이 기기에 남긴 데이터(곡·설정·캐시)를 한 번만 완전히 삭제 */
  try {
    if (!localStorage.getItem('gs.reset1')) {
      indexedDB.deleteDatabase('guitar-score');
      Object.keys(localStorage).filter((k) => k.startsWith('gs.') && k !== 'gs.chords').forEach((k) => localStorage.removeItem(k));
      if (window.caches) caches.keys().then((ks) => ks.forEach((k) => caches.delete(k)));
      localStorage.setItem('gs.reset1', '1');
    }
  } catch (e) {}
  const $ = (s) => document.querySelector(s);
  const NS = 'http://www.w3.org/2000/svg';
  const STR = ['E', 'A', 'D', 'G', 'B', 'e'];          // 왼쪽부터 6번줄 → 1번줄
  const KEY = 'gs.chords';
  const el = (tag, attrs = {}, text) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const toast = (m) => { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2200); };

  /* 코드폼 데이터: frets[i] = null(비움) | 'x'(뮤트) | 0(개방) | 프렛 번호(절대값) */
  const blank = () => ({ id: null, name: '', frets: Array(6).fill(null), fingers: Array(6).fill(null), base: 1, barre: null });
  const norm = (f) => { const c = JSON.parse(JSON.stringify(f)); if (!Array.isArray(c.fingers)) c.fingers = Array(6).fill(null); return c; };
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } };
  const persist = (a) => localStorage.setItem(KEY, JSON.stringify(a));
  let lib = load();
  let cur = blank();

  /* ---------- 음 이름 ---------- */
  const OPEN = [40, 45, 50, 55, 59, 64];                 // E2 A2 D3 G3 B3 E4 (MIDI)
  const NAMES = { sharp: ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], flat: ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] };
  const KOR = { C: '도', D: '레', E: '미', F: '파', G: '솔', A: '라', B: '시' };
  const np = (() => { try { return { show: true, fing: true, acc: 'sharp', lang: 'en', ...JSON.parse(localStorage.getItem('gs.notes')) }; } catch (e) { return { show: true, fing: true, acc: 'sharp', lang: 'en' }; } })();
  const noteName = (p) => {
    const n = NAMES[np.acc][p % 12];
    return np.lang === 'ko' ? KOR[n[0]] + n.slice(1) : n;
  };
  // 줄별 실제 눌리는 프렛 (바레에 덮인 비어 있는 줄은 바레 프렛)
  const effFret = (f, i) => {
    const v = f.frets[i];
    if (v === null && f.barre && i >= f.barre.from && i <= f.barre.to) return f.barre.fret;
    return v;
  };
  const pitches = (f) => f.frets.map((_, i) => { const v = effFret(f, i); return typeof v === 'number' ? OPEN[i] + v : null; });

  /* ---------- 다이어그램 그리기 ---------- */
  const X0 = 26, DX = 18, Y0 = 42, DY = 22, ROWS = 5;
  const VBW = X0 + 5 * DX + 22;
  const sx = (i) => X0 + i * DX;
  const sy = (r) => Y0 + r * DY;            // r = 0..ROWS (줄 위치)
  const vbH = (edit, fing) => sy(ROWS) + (edit ? (fing ? 34 : 20) : (fing ? 20 : 10));
  // 손가락 번호: 직접 적은 값, 없으면 바레가 덮는 줄은 바레 손가락(기본 1)
  const effFinger = (f, i) => {
    const v = f.fingers && f.fingers[i];
    if (v) return v;
    if (f.barre && i >= f.barre.from && i <= f.barre.to && effFret(f, i) === f.barre.fret) return f.barre.finger || 1;
    return null;
  };
  function diagram(f, { edit = false, title = '', notes = false, fingers = false } = {}) {
    const W = VBW, H = vbH(edit, fingers);
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'cd' });
    if (title) svg.append(el('text', { x: W / 2, y: 14, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700 }, title));
    // 프렛선·줄
    for (let r = 0; r <= ROWS; r++) svg.append(el('line', { class: 'ln', x1: sx(0), x2: sx(5), y1: sy(r), y2: sy(r), 'stroke-width': r === 0 && f.base === 1 ? 3.2 : 1 }));
    for (let i = 0; i < 6; i++) svg.append(el('line', { class: 'ln', x1: sx(i), x2: sx(i), y1: sy(0), y2: sy(ROWS), 'stroke-width': 1 }));
    if (f.base > 1 && !edit) svg.append(el('text', { x: sx(0) - 9, y: sy(0) + DY / 2 + 4, 'text-anchor': 'end', 'font-size': 11, 'font-style': 'italic' }, String(f.base)));
    // 바레
    if (f.barre) {
      const r = f.barre.fret - f.base;
      if (r >= 0 && r < ROWS) svg.append(el('rect', { class: 'dot', x: sx(f.barre.from) - 7, y: sy(r) + DY / 2 - 7, width: (f.barre.to - f.barre.from) * DX + 14, height: 14, rx: 7 }));
    }
    // 점·×·○
    f.frets.forEach((v, i) => {
      if (v === 'x') svg.append(el('text', { x: sx(i), y: Y0 - 10, 'text-anchor': 'middle', 'font-size': 13 }, '×'));
      else if (v === 0) svg.append(el('circle', { cx: sx(i), cy: Y0 - 14, r: notes ? 6.5 : 4, fill: 'none', class: 'ln', 'stroke-width': 1.3 }));
      else if (typeof v === 'number') {
        const r = v - f.base;
        const covered = f.barre && v === f.barre.fret && i >= f.barre.from && i <= f.barre.to;
        if (r >= 0 && r < ROWS && !covered) svg.append(el('circle', { class: 'dot', cx: sx(i), cy: sy(r) + DY / 2, r: 7.2 }));
      }
    });
    if (notes) {
      const ps = pitches(f);
      f.frets.forEach((_, i) => {
        const v = effFret(f, i);
        if (typeof v !== 'number' || ps[i] === null) return;
        if (v === 0) { svg.append(el('text', { x: sx(i), y: Y0 - 14 + 2.8, 'text-anchor': 'middle', 'font-size': 7.5, 'font-weight': 700 }, noteName(ps[i]))); return; }
        const r = v - f.base;
        if (r < 0 || r >= ROWS) return;
        svg.append(el('text', { class: 'dl', x: sx(i), y: sy(r) + DY / 2 + 3, 'text-anchor': 'middle', 'font-size': 8, 'font-weight': 700 }, noteName(ps[i])));
      });
    }
    if (fingers) {
      f.frets.forEach((_, i) => {
        const fg = effFinger(f, i);
        if (fg && typeof effFret(f, i) === 'number' && effFret(f, i) > 0) svg.append(el('text', { x: sx(i), y: sy(ROWS) + 14, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, 'font-family': '-apple-system,system-ui,sans-serif' }, String(fg)));
      });
    }
    if (edit) {
      for (let i = 0; i < 6; i++) {
        const t = el('rect', { class: 'hit', x: sx(i) - DX / 2, y: Y0 - 26, width: DX, height: 22, 'data-s': i, 'data-r': -1 }); svg.append(t);
        for (let r = 0; r < ROWS; r++) svg.append(el('rect', { class: 'hit', x: sx(i) - DX / 2, y: sy(r), width: DX, height: DY, 'data-s': i, 'data-r': r }));
        svg.append(el('text', { x: sx(i), y: sy(ROWS) + (fingers ? 29 : 14), 'text-anchor': 'middle', 'font-size': 9, opacity: .55 }, STR[i]));
      }
    }
    return svg;
  }

  /* ---------- 편집 화면 ---------- */
  const fillSel = (sel, opts) => { sel.replaceChildren(...opts.map(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; return o; })); };
    fillSel($('#bfrom'), STR.map((s, i) => [i, `${6 - i}번줄 (${s})`]));
  fillSel($('#bto'), STR.map((s, i) => [i, `${6 - i}번줄 (${s})`]));

  function place() {
    const H = vbH(true, np.fing);
    $('#name').style.top = (12 / H) * 100 + '%';
    const b = $('#base'); b.style.left = ((X0 - 8) / VBW) * 100 + '%'; b.style.top = ((Y0 + DY / 2) / H) * 100 + '%';
  }
  function sync() {
    if (document.activeElement !== $('#name')) $('#name').value = cur.name;
    if (document.activeElement !== $('#base')) $('#base').value = cur.base;
    $('#barre').checked = !!cur.barre;
    $('#barreOpts').hidden = !cur.barre;
    if (cur.barre) {
      fillSel($('#bfret'), Array.from({ length: ROWS }, (_, r) => [cur.base + r, `${cur.base + r}프렛`]));
      $('#bfret').value = cur.barre.fret; $('#bfrom').value = cur.barre.from; $('#bto').value = cur.barre.to;
    }
    $('#bsvg').replaceChildren(diagram(cur, { edit: true, notes: np.show, fingers: np.fing }));
    place();
    $('#mdot').classList.toggle('on', !fmode); $('#mfin').classList.toggle('on', fmode);
    $('#state').textContent = cur.id ? '저장된 코드폼 수정 중' : '새 코드폼';
    drawList();
  }
  function drawList() {
    $('#count').textContent = lib.length ? `(${lib.length})` : '';
    if (!lib.length) { $('#list').innerHTML = '<span class="empty">아직 없어요. 왼쪽에서 만들어 저장해 보세요.</span>'; return; }
    $('#list').replaceChildren(...lib.map((f) => {
      const d = document.createElement('div'); d.className = 'cardc' + (f.id === cur.id ? ' on' : '');
      d.append(diagram(f, { title: f.name || '(이름 없음)', notes: np.show, fingers: np.fing }));
      d.onclick = () => { cur = norm(f); sync(); };
      return d;
    }));
  }

  $('#board').addEventListener('click', (e) => {
    const t = e.target.closest('.hit'); if (!t) return;
    const i = Number(t.dataset.s), r = Number(t.dataset.r);
    if (fmode) {                                   // 손가락 번호 입력: 점을 누를 때마다 비움→1→2→3→4→비움
      if (r < 0 || effFret(cur, i) !== cur.base + r) return toast('손가락 번호는 점이 찍힌 칸에서 정해요');
      const v = cur.fingers[i];
      cur.fingers[i] = v === null || v === undefined ? 1 : v >= 4 ? null : v + 1;
      if (!np.fing) { np.fing = true; saveNp(); $('#fshow').checked = true; }
      return sync();
    }
    if (r < 0) {                                   // 위쪽 표시: 비움 → × → ○ → 비움
      const v = cur.frets[i];
      cur.frets[i] = v === null ? 'x' : v === 'x' ? 0 : null;
    } else {
      const fret = cur.base + r;
      cur.frets[i] = cur.frets[i] === fret ? null : fret;
    }
    if (typeof cur.frets[i] !== 'number' || cur.frets[i] === 0) cur.fingers[i] = null;
    sync();
  });
  $('#name').addEventListener('input', (e) => { cur.name = e.target.value; drawList(); });
  const setBase = (e) => {
    e.target.value = e.target.value.replace(/\D/g, '');
    const n = Math.round(Number(e.target.value));
    if (!e.target.value || !(n >= 1 && n <= 24)) return;
    if (n === cur.base) return;
    cur.base = n;
    if (cur.barre && (cur.barre.fret < cur.base || cur.barre.fret >= cur.base + ROWS)) cur.barre.fret = cur.base;
    sync();
  };
  $('#base').addEventListener('input', setBase);
  $('#base').addEventListener('change', (e) => { setBase(e); e.target.value = cur.base; });
  $('#base').addEventListener('focus', (e) => e.target.select());
  $('#barre').onchange = (e) => {
    if (!e.target.checked) cur.barre = null;
    else {
      cur.barre = { fret: cur.base, from: 0, to: 5 };
    }
    sync();
  };
  const barreChange = () => {
    let from = Number($('#bfrom').value), to = Number($('#bto').value);
    if (from > to) [from, to] = [to, from];
    cur.barre = { fret: Number($('#bfret').value), from, to };
    sync();
  };
  ['#bfret', '#bfrom', '#bto'].forEach((s) => ($(s).onchange = barreChange));

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  function save(asNew) {
    const name = cur.name.trim();
    if (!name) return toast('코드 이름을 먼저 입력해 주세요');
    if (!cur.frets.some((v) => v !== null)) return toast('손가락 위치나 ×/○를 하나 이상 찍어 주세요');
    const rec = JSON.parse(JSON.stringify({ ...cur, name }));
    const idx = lib.findIndex((f) => f.id === cur.id);
    if (asNew || idx < 0) { rec.id = uid(); lib.push(rec); } else lib[idx] = rec;
    persist(lib); cur = rec; sync(); toast(`“${name}” 저장했습니다`);
  }
  $('#save').onclick = () => save(false);
  $('#saveNew').onclick = () => save(true);
  $('#clear').onclick = () => { cur = blank(); sync(); };
  $('#del').onclick = () => {
    if (!cur.id) return toast('저장된 코드폼이 아니에요');
    if (!confirm(`“${cur.name}” 코드폼을 삭제할까요?`)) return;
    lib = lib.filter((f) => f.id !== cur.id); persist(lib); cur = blank(); sync(); toast('삭제했습니다');
  };
  const isDark = () => (document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches);
  const themeBtn = () => { $('#theme').textContent = isDark() ? '☀︎ 흰색으로' : '☾ 검은색으로'; };
  $('#theme').onclick = () => {
    const t = isDark() ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('gs.theme', t); } catch (e) {}
    themeBtn();
  };
  themeBtn();
  let fmode = false;
  const saveNp = () => localStorage.setItem('gs.notes', JSON.stringify(np));
  $('#fshow').checked = np.fing; $('#fshow').onchange = (e) => { np.fing = e.target.checked; saveNp(); sync(); };
  $('#mdot').onclick = () => { fmode = false; sync(); };
  $('#mfin').onclick = () => { fmode = true; sync(); };
  $('#nshow').checked = np.show; $('#nacc').value = np.acc; $('#nlang').value = np.lang;
  $('#nshow').onchange = (e) => { np.show = e.target.checked; saveNp(); sync(); };
  $('#nacc').onchange = (e) => { np.acc = e.target.value; saveNp(); sync(); };
  $('#nlang').onchange = (e) => { np.lang = e.target.value; saveNp(); sync(); };
  window.GS = { effFret, getChords: () => lib, toast, el, NS, OPEN };
  window.__t = { get lib() { return lib; } };
  sync();
})();
