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
  // 코드 이름: 소문자 b는 플랫(♭)으로 자동 변환 (맨 앞·슬래시 뒤의 b는 B 음이름이므로 대문자로)
  window.fixChordName = (s) => {
    let t = String(s || '').replace(/b/g, (m, i, str) => (i === 0 || str[i - 1] === '/' ? m : '♭'));
    return t.replace(/^[a-g]/, (c) => c.toUpperCase()).replace(/\/([a-g])/g, (m, c) => '/' + c.toUpperCase());
  };
  const KEY = 'gs.chords';
  const el = (tag, attrs = {}, text) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const toast = (m) => { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2200); };

  /* 코드폼 데이터: frets[i] = null(비움) | 'x'(뮤트) | 0(개방) | 프렛 번호(절대값) */
  const blank = () => ({ id: null, name: '', group: '', frets: Array(6).fill(null), fingers: Array(6).fill(null), base: 1, barre: null });
  const norm = (f) => { const c = JSON.parse(JSON.stringify(f)); if (!Array.isArray(c.fingers)) c.fingers = Array(6).fill(null); if (typeof c.group !== 'string') c.group = ''; return c; };
  const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY)) || []; v.forEach((f) => { if (f && f.name) f.name = window.fixChordName(f.name); }); return v; } catch (e) { return []; } };
  const persist = (a) => localStorage.setItem(KEY, JSON.stringify(a));
  let lib = load();
  let cur = blank();

  /* ---------- 음 이름 ---------- */
  const OPEN = [40, 45, 50, 55, 59, 64];                 // E2 A2 D3 G3 B3 E4 (MIDI)
  const NAMES = { sharp: ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], flat: ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'] };
  const KOR = { C: '도', D: '레', E: '미', F: '파', G: '솔', A: '라', B: '시' };
  const np = (() => { try { return { label: 'note', acc: 'sharp', lang: 'en', ...JSON.parse(localStorage.getItem('gs.notes')) }; } catch (e) { return { label: 'note', acc: 'sharp', lang: 'en' }; } })();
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
  const vbH = (edit) => sy(ROWS) + (edit ? 20 : 10);
  // 손가락 번호: 직접 적은 값, 없으면 바레가 덮는 줄은 바레 손가락(기본 1)
  const effFinger = (f, i) => {
    const v = f.fingers && f.fingers[i];
    if (v) return v;
    if (f.barre && i >= f.barre.from && i <= f.barre.to && effFret(f, i) === f.barre.fret) return f.barre.finger || 1;
    return null;
  };
  function diagram(f, { edit = false, title = '', label = 'off' } = {}) {
    const notes = label === 'note', W = VBW, H = vbH(edit);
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
    if (label !== 'off') {
      const ps = pitches(f);
      f.frets.forEach((_, i) => {
        const v = effFret(f, i);
        if (typeof v !== 'number') return;
        let txt;
        if (label === 'note') txt = noteName(ps[i]);
        else { if (v === 0) return; const fg = effFinger(f, i); if (!fg) return; txt = String(fg); }
        if (v === 0) { svg.append(el('text', { x: sx(i), y: Y0 - 14 + 2.8, 'text-anchor': 'middle', 'font-size': 7.5, 'font-weight': 700 }, txt)); return; }
        const r = v - f.base;
        if (r < 0 || r >= ROWS) return;
        svg.append(el('text', { class: 'dl', x: sx(i), y: sy(r) + DY / 2 + 3.5, 'text-anchor': 'middle', 'font-size': label === 'note' ? 8 : 10, 'font-weight': 700 }, txt));
      });
    }
    if (edit) {
      for (let i = 0; i < 6; i++) {
        const t = el('rect', { class: 'hit', x: sx(i) - DX / 2, y: Y0 - 26, width: DX, height: 22, 'data-s': i, 'data-r': -1 }); svg.append(t);
        for (let r = 0; r < ROWS; r++) svg.append(el('rect', { class: 'hit', x: sx(i) - DX / 2, y: sy(r), width: DX, height: DY, 'data-s': i, 'data-r': r }));
        svg.append(el('text', { x: sx(i), y: sy(ROWS) + 14, 'text-anchor': 'middle', 'font-size': 9, opacity: .55 }, STR[i]));
      }
    }
    return svg;
  }

  /* ---------- 편집 화면 ---------- */
  const fillSel = (sel, opts) => { sel.replaceChildren(...opts.map(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; return o; })); };
    fillSel($('#bfrom'), STR.map((s, i) => [i, `${6 - i}번줄 (${s})`]));
  fillSel($('#bto'), STR.map((s, i) => [i, `${6 - i}번줄 (${s})`]));


  // ---- 구성음으로 코드 이름 찾기 ----
  const TPL = [['', [0,4,7]], ['m', [0,3,7]], ['7', [0,4,7,10]], ['maj7', [0,4,7,11]], ['m7', [0,3,7,10]], ['sus4', [0,5,7]], ['sus2', [0,2,7]], ['add9', [0,2,4,7]], ['6', [0,4,7,9]], ['m6', [0,3,7,9]], ['madd9', [0,2,3,7]], ['7sus4', [0,5,7,10]], ['dim', [0,3,6]], ['m7b5', [0,3,6,10]], ['dim7', [0,3,6,9]], ['aug', [0,4,8]], ['9', [0,2,4,7,10]], ['maj9', [0,2,4,7,11]], ['m9', [0,2,3,7,10]], ['5', [0,7]], ['7', [0,4,10]], ['maj7', [0,4,11]], ['m7', [0,3,10]]];
  const SH = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], FL = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
  function suggest(f) {
    const ps = pitches(f).filter((v) => v !== null);
    if (ps.length < 2) return [];
    const nm = np.acc === 'flat' ? FL : SH, bass = Math.min(...ps) % 12, set = new Set(ps.map((v) => v % 12)), out = [];
    for (let r = 0; r < 12; r++) {
      if (!set.has(r)) continue;
      TPL.forEach(([suf, iv], ti) => {
        const t = new Set(iv.map((x) => (x + r) % 12));
        if (t.size !== set.size || [...set].some((x) => !t.has(x))) return;
        const slash = bass !== r;
        out.push({ name: nm[r] + suf + (slash ? '/' + nm[bass] : ''), sc: (slash ? 100 : 0) + ti + (iv.length === 3 && ti > 18 ? 30 : 0) });
      });
    }
    const seen = new Set();
    return out.sort((a, b) => a.sc - b.sc).filter((o) => !seen.has(o.name) && seen.add(o.name)).slice(0, 4).map((o) => o.name);
  }

  // ---- 코드 이름으로 코드폼 찾기 (이름 → 추천 폼) ----
  const PCN = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const QALIAS = { '': '', maj: '', M: '', min: 'm', '-': 'm', M7: 'maj7', '△7': 'maj7', Δ7: 'maj7', maj7: 'maj7', min7: 'm7', '-7': 'm7', m7b5: 'm7b5', 'ø': 'm7b5', 'ø7': 'm7b5', 'o': 'dim', 'o7': 'dim7', '+': 'aug', dom7: '7' };
  function parseChord(name) {
    const m = /^([A-G])([#♯♭b]?)([^/]*)(?:\/([A-G])([#♯♭b]?))?$/.exec(String(name || '').trim().replace(/♭/g, 'b').replace(/♯/g, '#').replace(/^([A-G])b(?=[^a-z]|$)/, '$1b'));
    if (!m) return null;
    const acc = (a) => (a === '#' ? 1 : a === 'b' ? -1 : 0), root = (PCN[m[1]] + acc(m[2]) + 12) % 12;
    let q = m[3].replace(/\(|\)/g, ''); if (q in QALIAS) q = QALIAS[q];
    const t = TPL.find(([suf]) => suf === q); if (!t) return null;
    return { root, iv: t[1], q, bass: m[4] ? (PCN[m[4]] + acc(m[5]) + 12) % 12 : null };
  }
  function findShapes(name) {
    const P = parseChord(name); if (!P) return [];
    const tones = new Set(P.iv.map((x) => (x + P.root) % 12)), need = new Set(), bassPc = P.bass === null ? P.root : P.bass;
    P.iv.forEach((x) => { if (x !== 7 || P.iv.length <= 3 || P.q === '5') need.add((x + P.root) % 12); });   // 5도는 4음 이상 코드에서 생략 가능
    if (P.q === '5') need.delete((4 + P.root) % 12);
    const out = [], seen = new Set();
    for (let p = 0; p <= 12; p++) {
      const opts = []; for (let i = 0; i < 6; i++) { const o = ['x']; if (p <= 3) o.push(0); for (let f = Math.max(1, p); f <= p + 3 && f <= 15; f++) o.push(f); opts.push(o); }
      const cur6 = Array(6);
      const rec = (i) => {
        if (i === 6) { const sh = evalShape(cur6.slice(), p); if (sh) { const k = sh.frets.join(','); if (!seen.has(k)) { seen.add(k); out.push(sh); } } return; }
        for (const v of opts[i]) { cur6[i] = v; rec(i + 1); }
      };
      rec(0);
    }
    function evalShape(fr, p) {
      const played = fr.map((v, i) => (v === 'x' ? -1 : i)).filter((i) => i >= 0); if (played.length < (P.q === '5' ? 2 : 3)) return null;
      const lo = played[0], hi = played[played.length - 1]; for (let i = lo; i <= hi; i++) if (fr[i] === 'x') return null;
      const pcs = fr.map((v, i) => (v === 'x' ? null : (OPEN[i] + v) % 12)), got = new Set(pcs.filter((v) => v !== null));
      if ([...got].some((v) => !tones.has(v))) return null; if ([...need].some((v) => !got.has(v))) return null;
      if (pcs[lo] !== bassPc) return null;
      const fretted = fr.map((v, i) => [v, i]).filter(([v]) => typeof v === 'number' && v > 0); if (!fretted.length) return null;
      const f0 = Math.min(...fretted.map(([v]) => v)), fmax = Math.max(...fretted.map(([v]) => v)); if (fmax - f0 > 3) return null;
      if (p > 0 && f0 !== p) return null;   // 같은 모양이 여러 포지션에서 중복되지 않게 가장 낮은 프렛 기준으로만
      // 바레: 가장 낮은 프렛을 여러 줄이 누르고, 그 사이에 열린 줄·뮤트 줄이 없을 때
      const at0 = fretted.filter(([v]) => v === f0).map(([, i]) => i); let barre = null;
      if (at0.length >= 2) { const a = Math.min(...at0), b = Math.max(...at0); let ok = true; for (let i = a; i <= b; i++) if (fr[i] === 'x' || fr[i] === 0 || (typeof fr[i] === 'number' && fr[i] < f0)) ok = false; if (ok) barre = { fret: f0, from: a, to: b, finger: 1 }; }
      const others = fretted.filter(([v, i]) => !(barre && v === f0 && i >= barre.from && i <= barre.to));
      const nf = (barre ? 1 : 0) + others.length; if (nf > 4) return null;
      const opens = fr.filter((v) => v === 0).length, xs = fr.filter((v) => v === 'x').length, n = played.length;
      const score = nf * 2 + xs * 1.5 + p * 0.6 - n * 0.6 + (pcs[lo] === P.root ? 0 : 2) + (barre ? 1 : 0) - (opens && p === 0 ? 2.5 : 0) + (fmax - f0) * 0.3 + (got.size < tones.size ? 1.5 : 0);
      // 손가락 번호: 바레=1, 나머지는 낮은 프렛·낮은 줄 순
      const fingers = Array(6).fill(null); let fg = barre ? 2 : 1; others.sort((a, b) => a[0] - b[0] || a[1] - b[1]).forEach(([, i]) => { fingers[i] = Math.min(4, fg++); });
      const frets = fr.map((v, i) => (barre && typeof v === 'number' && v === f0 && i >= barre.from && i <= barre.to ? null : v));
      return { frets, fingers, barre, base: fmax <= 5 ? 1 : f0, score, kind: barre ? 'barre' : opens ? 'open' : 'close', pos: f0 };
    }
    out.sort((a, b) => a.score - b.score);
    const pick = [], add = (arr, n) => arr.slice(0, n).forEach((x) => { if (!pick.includes(x)) pick.push(x); });
    const best = out.length ? out[0].score : 0, per = {}, lim = (arr, n, each) => arr.filter((x) => (per[x.kind + x.pos] = (per[x.kind + x.pos] || 0) + 1) <= each).slice(0, n);
    add(lim(out.filter((x) => x.kind === 'open' && x.score <= best + 3), 2, 2), 2); add(lim(out.filter((x) => x.kind === 'barre'), 4, 1), 4); add(lim(out.filter((x) => x.kind === 'close'), 2, 1), 2);
    return pick.sort((a, b) => (a.kind === 'open' ? -1 : 0) - (b.kind === 'open' ? -1 : 0) || a.pos - b.pos || a.score - b.score);
  }
  let shapeTimer = 0;
  function drawShapes() {
    const box = $('#shapes'); if (!box) return; clearTimeout(shapeTimer);
    shapeTimer = setTimeout(() => {
      box.replaceChildren(); const name = window.fixChordName((cur.name || '').trim());
      if (!name) { const h = document.createElement('span'); h.className = 'hint'; h.textContent = '코드 이름을 입력하면 추천 코드폼을 보여 줘요'; box.append(h); return; }
      const list = findShapes(name);
      if (!list.length) { const h = document.createElement('span'); h.className = 'hint'; h.textContent = '이 이름의 추천 폼을 찾지 못했어요'; box.append(h); return; }
      list.forEach((sh) => {
        const f = { name, frets: sh.frets, fingers: sh.fingers, base: sh.base, barre: sh.barre }, b = document.createElement('button'); b.className = 'shp';
        const cap = document.createElement('small'); cap.textContent = sh.kind === 'open' ? '오픈' : sh.barre ? `바레 ${sh.barre.fret}프렛` : `${sh.pos}프렛`;
        b.append(diagram(f, { label: 'finger' }), cap); b.title = '누르면 이 폼이 찍혀요';
        b.onclick = () => { cur.frets = sh.frets.slice(); cur.fingers = sh.fingers.slice(); cur.base = sh.base; cur.barre = sh.barre ? { ...sh.barre } : null; if (np.label !== 'finger') { np.label = 'finger'; saveNp(); } sync(); };
        box.append(b);
      });
    }, 60);
  }
  let autoName = '';
  function drawSuggest() {
    const list = suggest(cur), box = $('#sug');
    box.replaceChildren();
    if (list.length && (!cur.name || cur.name === autoName)) { cur.name = autoName = list[0]; if (document.activeElement !== $('#name')) $('#name').value = cur.name; }
    if (!list.length) { if (cur.name === autoName) { cur.name = ''; $('#name').value = ''; } autoName = ''; const h = document.createElement('span'); h.className = 'hint'; h.textContent = '음을 2개 이상 찍으면 코드 이름을 찾아 줘요'; box.append(h); return; }
    list.forEach((n) => { const b = document.createElement('button'); b.className = 'gchip' + (n === cur.name ? ' on' : ''); b.textContent = n; b.onclick = () => { cur.name = n; autoName = n; $('#name').value = n; drawSuggest(); }; box.append(b); });
  }
  function place() {
    const H = vbH(true);
    $('#name').style.top = (12 / H) * 100 + '%';
    const b = $('#base'); b.style.left = ((X0 - 8) / VBW) * 100 + '%'; b.style.top = ((Y0 + DY / 2) / H) * 100 + '%';
  }
  function openEd() { const sb = $('#srcbar'); $('#msrc').textContent = sb && !sb.hidden ? $('#srctxt').textContent : ''; $('#cmodal').hidden = false; $('#cmodal').scrollTop = 0; if (!matchMedia('(min-width:1000px)').matches) document.body.style.overflow = 'hidden'; }
  function closeEd() { $('#cmodal').hidden = true; document.body.style.overflow = ''; }
  $('#cnew').onclick = () => { cur = blank(); sync(); openEd(); };
  $('#mclose').onclick = closeEd;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#cmodal').hidden) closeEd(); });
  function sync() {
    $('#mtitle').textContent = cur.id ? '코드 수정' : '코드 만들기';
    if (document.activeElement !== $('#name')) $('#name').value = cur.name;
    if (document.activeElement !== $('#base')) $('#base').value = cur.base;
    $('#barre').checked = !!cur.barre;
    $('#barreOpts').hidden = !cur.barre;
    if (cur.barre) {
      fillSel($('#bfret'), Array.from({ length: ROWS }, (_, r) => [cur.base + r, `${cur.base + r}프렛`]));
      $('#bfret').value = cur.barre.fret; $('#bfrom').value = cur.barre.from; $('#bto').value = cur.barre.to;
    }
    $('#bsvg').replaceChildren(diagram(cur, { edit: true, label: np.label }));
    place();
    drawSuggest(); drawShapes();
    document.querySelectorAll('#lbl button').forEach((b) => b.classList.toggle('on', b.dataset.l === np.label));
    $('#mdot').classList.toggle('on', !fmode); $('#mfin').classList.toggle('on', fmode);
    drawList();
  }
  let cq = '';
  const matchQ = (q, hay) => window.fixChordName(q).toLowerCase().split(/\s+/).filter(Boolean).every((t) => hay.toLowerCase().includes(t));
  // 코드 종류(마이너, 7 …)로 묶기
  const QS = ['메이저', '마이너', '7', 'maj7', 'm7', 'sus', 'dim', 'aug', 'add·6', '슬래시', '기타'];
  function quality(name) {
    const n = (name || '').trim(); if (n.includes('/')) return '슬래시';
    const s = n.replace(/^[A-Ga-g][#b♯♭]?/, '');
    if (s === '') return '메이저';
    if (/^(m|min|-)$/.test(s)) return '마이너';
    if (/^(dim|°|o|m7b5|m7♭5|ø)/.test(s)) return 'dim';
    if (/^(aug|\+)/.test(s)) return 'aug';
    if (/sus/.test(s)) return 'sus';
    if (/^(maj|M|Δ)/.test(s)) return 'maj7';
    if (/^(m|min|-)(7|9|11|13)/.test(s)) return 'm7';
    if (/^(7|9|11|13)/.test(s)) return '7';
    if (/^(add|6|m6|madd|m\(add|69)/.test(s)) return 'add·6';
    return '기타';
  }
  let qf = 'all';
  const shown = () => lib.filter((f) => (qf === 'all' || quality(f.name) === qf) && matchQ(cq, f.name || ''));
  function drawQual() {
    const bar = $('#cqbar'); bar.replaceChildren();
    const cnt = {}; new Set(lib.map((f) => f.name || '(이름 없음)')).forEach((n) => { const q = quality(n); cnt[q] = (cnt[q] || 0) + 1; });
    const chip = (v, t) => { const b = document.createElement('button'); b.textContent = t; b.className = 'gchip' + (qf === v ? ' on' : ''); b.onclick = () => { qf = v; drawList(); }; bar.append(b); };
    if (qf !== 'all' && !cnt[qf]) qf = 'all';
    chip('all', `전체 ${Object.values(cnt).reduce((x, y) => x + y, 0)}`);
    QS.forEach((q) => { if (cnt[q]) chip(q, `${q} ${cnt[q]}`); });
  }
  const LBLTXT = { note: '구성음', finger: '손가락 번호', off: '끔' }, NEXTL = { note: 'finger', finger: 'off', off: 'note' };
  let openName = null;
  const maxFret = (f) => Math.max(0, ...f.frets.map((_, i) => { const v = effFret(f, i); return typeof v === 'number' ? v : 0; }));
  const rank = (f, i) => (f.main ? -1000 : 0) + (f.barre ? 100 : 0) + maxFret(f) + i / 1000;
  const groupLib = (items) => { const m = new Map(); items.forEach((f) => { const k = f.name || '(이름 없음)'; if (!m.has(k)) m.set(k, []); m.get(k).push(f); }); return [...m.keys()].sort((x, y) => x.localeCompare(y)).map((k) => ({ name: k, forms: m.get(k).map((f) => [f, rank(f, lib.indexOf(f))]).sort((p, q) => p[1] - q[1]).map((p) => p[0]) })); };
  function drawList() {
    drawQual();
    $('#llbl').textContent = LBLTXT[np.label] || LBLTXT.note;
    const items = shown();
    const byName = new Map();
    items.forEach((f) => { const k = f.name || '(이름 없음)'; if (!byName.has(k)) byName.set(k, []); byName.get(k).push(f); });
    const names = [...byName.keys()].sort((x, y) => x.localeCompare(y));
    $('#count').textContent = lib.length ? `(${names.length}개 코드 · 폼 ${items.length}개)` : '';
    const box = $('#list'), panel = $('#lpanel'); panel.replaceChildren();
    if (!items.length) { box.innerHTML = `<span class="empty">${lib.length ? '검색 결과가 없어요.' : '아직 없어요. 오른쪽 위 “＋”로 만들어 보세요.'}</span>`; return; }
    if (!byName.has(openName)) openName = null;
    const sorted = (k) => byName.get(k).map((f, i) => [f, rank(f, lib.indexOf(f))]).sort((p, q) => p[1] - q[1]).map((p) => p[0]);
    const cards = names.map((k) => {
      const forms = sorted(k);
      const d = document.createElement('div'); d.className = 'cardc' + (k === openName ? ' sel' : '');
      d.append(diagram(forms[0], { title: k, label: np.label }));
      if (forms.length > 1) { const n = document.createElement('div'); n.className = 'origin'; n.textContent = `폼 ${forms.length}개`; d.append(n); }
      d.onclick = () => { if (forms.length === 1) { cur = norm(forms[0]); sync(); openEd(); return; } openName = openName === k ? null : k; drawList(); };
      return d;
    });
    box.replaceChildren(...cards);
    if (openName) {
      const forms = sorted(openName);
      const wrap = document.createElement('div'); wrap.className = 'lpwrap';
      const h = document.createElement('div'); h.className = 'lphead';
      const t = document.createElement('b'); t.textContent = `${openName} 코드폼 ${forms.length}개`;
      const add = document.createElement('button'); add.textContent = `＋ ${openName} 폼 추가`; add.onclick = () => { cur = blank(); cur.name = openName === '(이름 없음)' ? '' : openName; autoName = ''; sync(); openEd(); };
      h.append(t, add);
      const grid = document.createElement('div'); grid.className = 'lpgrid';
      forms.forEach((f, i) => {
        const c = document.createElement('div'); c.className = 'cardc';
        c.append(diagram(f, { title: openName, label: np.label }));
        if (i > 0) { const b = document.createElement('button'); b.className = 'mainbtn'; b.textContent = '기본으로'; b.onclick = (ev) => { ev.stopPropagation(); lib.forEach((x) => { if (x.name === f.name) delete x.main; }); f.main = true; persist(lib); drawList(); }; c.append(b); }
        c.onclick = () => { cur = norm(f); sync(); openEd(); };
        grid.append(c);
      });
      wrap.append(h, grid);
      // 눌린 코드가 있는 줄 바로 뒤(= 그 코드 바로 아래)에 끼워 넣는다
      const cols = Math.max(1, getComputedStyle(box).gridTemplateColumns.split(' ').filter(Boolean).length);
      const idx = names.indexOf(openName);
      const endIdx = Math.min(cards.length - 1, (Math.floor(idx / cols) + 1) * cols - 1);
      cards[endIdx].after(wrap);
    }
  }
  let lastCols = 0;
  window.addEventListener('resize', () => { if (!openName) return; const c = getComputedStyle($('#list')).gridTemplateColumns.split(' ').length; if (c !== lastCols) { lastCols = c; drawList(); } });
  $('#csearch').addEventListener('input', (e) => { cq = e.target.value; drawList(); });

  $('#board').addEventListener('click', (e) => {
    const t = e.target.closest('.hit'); if (!t) return;
    const i = Number(t.dataset.s), r = Number(t.dataset.r);
    if (fmode) {                                   // 손가락 번호 입력: 점을 누를 때마다 비움→1→2→3→4→비움
      if (r < 0 || effFret(cur, i) !== cur.base + r) return toast('손가락 번호는 점이 찍힌 칸에서 정해요');
      const v = cur.fingers[i];
      cur.fingers[i] = v === null || v === undefined ? 1 : v >= 4 ? null : v + 1;
      if (np.label !== 'finger') { np.label = 'finger'; saveNp(); }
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
  $('#name').addEventListener('input', (e) => { const el = e.target, v = window.fixChordName(el.value); if (v !== el.value) { const c = el.selectionStart; el.value = v; try { el.setSelectionRange(c, c); } catch (x) { /* noop */ } } cur.name = v; drawList(); drawShapes(); });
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
    const name = window.fixChordName(cur.name.trim());
    if (!name) return toast('코드 이름을 먼저 입력해 주세요');
    if (!cur.frets.some((v) => v !== null)) return toast('손가락 위치나 ×/○를 하나 이상 찍어 주세요');
    const rec = JSON.parse(JSON.stringify({ ...cur, name }));
    const idx = lib.findIndex((f) => f.id === cur.id);
    if (asNew || idx < 0) { rec.id = uid(); if (!rec.songId && window.GS && window.GS.fromSong) rec.songId = window.GS.fromSong.id; lib.push(rec); } else lib[idx] = rec;
    persist(lib); cur = rec; sync(); closeEd(); toast(`“${name}” 저장했습니다`);
    const GG = window.GS;
    if (GG.fromSong && GG.fromSong.slot && GG.linkSlot) { GG.linkSlot(GG.fromSong.id, GG.fromSong.slot, rec.id); GG.go('songs'); }
  }
  $('#save').onclick = () => save(false);
  $('#saveNew').onclick = () => save(true);
  $('#clear').onclick = () => { cur = blank(); sync(); };
  $('#del').onclick = () => {
    if (!cur.id) return toast('저장된 코드폼이 아니에요');
    if (!confirm(`“${cur.name}” 코드폼을 삭제할까요?`)) return;
    lib = lib.filter((f) => f.id !== cur.id); persist(lib); cur = blank(); sync(); closeEd(); toast('삭제했습니다');
  };
  const isDark = () => (document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches);
  const themeBtn = () => { const d = isDark(); $('#theme').textContent = d ? '☀︎' : '☾'; $('#theme').title = d ? '흰색 화면으로 바꾸기' : '검은색 화면으로 바꾸기'; $('#theme').setAttribute('aria-label', $('#theme').title); };
  $('#theme').onclick = () => {
    const t = isDark() ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('gs.theme', t); } catch (e) {}
    themeBtn();
  };
  themeBtn();
  let fmode = false;
  const saveNp = () => localStorage.setItem('gs.notes', JSON.stringify(np));
  $('#mdot').onclick = () => { fmode = false; sync(); };
  $('#mfin').onclick = () => { fmode = true; sync(); };
  document.querySelectorAll('#lbl button').forEach((b) => (b.onclick = () => { np.label = b.dataset.l; saveNp(); sync(); })); $('#nacc').value = np.acc; $('#nlang').value = np.lang;
  $('#llbl').onclick = () => { np.label = NEXTL[np.label] || 'note'; saveNp(); sync(); };
  $('#nacc').onchange = (e) => { np.acc = e.target.value; saveNp(); sync(); };
  $('#nlang').onchange = (e) => { np.lang = e.target.value; saveNp(); sync(); };
  window.GS = {
    diagram: (f, t) => diagram(f, { title: t === undefined ? f.name || '' : t, label: np.label }),
    closeEd,
    startNew: (name) => { cur = blank(); cur.name = name || ''; autoName = ''; sync(); openEd(); },
    edit: (id) => { const f = lib.find((x) => x.id === id); if (f) { cur = norm(f); sync(); openEd(); } },
    getLabel: () => np.label, nextLabel: () => { np.label = NEXTL[np.label] || 'note'; saveNp(); sync(); }, labelText: () => LBLTXT[np.label] || LBLTXT.note,
    setLabel: (l) => { np.label = l; saveNp(); sync(); },
    groupedChords: (q) => groupLib(lib.filter((f) => matchQ(q || '', f.name || ''))),
    matchQ, effFret, getChords: () => lib, toast, el, NS, OPEN };
  window.__t = { get lib() { return lib; } };
  sync();
})();
