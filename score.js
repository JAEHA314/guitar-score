/* 코드폼(다이어그램)·주법(패턴)·연주 TAB 그리기. window.Score */
(function (root) {
  'use strict';
  const M = root.Music;
  const NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs = {}, text) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

  // 저장된 사용자 코드폼/주법 (app.js 가 채움)
  const LIB = { chords: {}, patterns: {} };
  // 주법 칸의 줄: 저음/2저음은 코드에서 실제로 누르는 가장 낮은 줄 기준
  const ROWS = ['저음', '2저음', '4번', '3번', '2번', '1번'];
  const ROW_STR = [null, null, 2, 3, 4, 5]; // 줄 번호(0=6번줄) — 4·3·2·1번줄
  const TS = { '4/4': { len: 16, beat: 4 }, '3/4': { len: 12, beat: 4 }, '2/4': { len: 8, beat: 4 }, '6/8': { len: 12, beat: 6 } };
  const DUR = { 1: '16분', 2: '8분', 3: '점8분', 4: '4분', 6: '점4분', 8: '2분', 12: '점2분', 16: '온' };

  /* ---------- 코드폼 자동 생성 ---------- */
  const OPEN = { C: 'x32010', Cmaj7: 'x32000', C7: 'x32310', D: 'xx0232', Dm: 'xx0231', D7: 'xx0212', Dm7: 'xx0211', Dmaj7: 'xx0222', Dsus4: 'xx0233', Dsus2: 'xx0230',
    E: '022100', Em: '022000', E7: '020100', Em7: '022030', Emaj7: '021100', G: '320003', G7: '320001', A: 'x02220', Am: 'x02210', A7: 'x02020', Am7: 'x02010', Amaj7: 'x02120',
    Asus4: 'x02230', Asus2: 'x02200', B7: 'x21202', Aadd9: 'x02420', Cadd9: 'x32030', Gadd9: '320203', Fmaj7: 'xx3210', Em9: '022032' };
  const SHAPE = {
    '': [[0, 2, 2, 1, 0, 0], [null, 0, 2, 2, 2, 0]], m: [[0, 2, 2, 0, 0, 0], [null, 0, 2, 2, 1, 0]],
    7: [[0, 2, 0, 1, 0, 0], [null, 0, 2, 0, 2, 0]], m7: [[0, 2, 0, 0, 0, 0], [null, 0, 2, 0, 1, 0]],
    maj7: [[0, 2, 1, 1, 0, 0], [null, 0, 2, 1, 2, 0]], sus4: [[0, 2, 2, 2, 0, 0], [null, 0, 2, 2, 3, 0]],
    sus2: [[0, 2, 4, 4, 0, 0], [null, 0, 2, 2, 0, 0]], 6: [[0, 2, 2, 1, 2, 0], [null, 0, 2, 2, 2, 2]],
    m6: [[0, 2, 2, 0, 2, 0], [null, 0, 2, 2, 1, 2]], 5: [[0, 2, 2, null, null, null], [null, 0, 2, 2, null, null]],
  };
  function genFrets(name) {
    const m = /^([A-G][#b]?)([^/]*)(?:\/.*)?$/.exec(name || '');
    if (!m || M.IDX[m[1]] === undefined) return null;
    const root = m[1], q = m[2];
    if (OPEN[root + q]) return [...OPEN[root + q]].map((c) => (c === 'x' ? null : Number(c)));
    const sh = SHAPE[q];
    if (!sh) return null;
    const idx = M.IDX[root];
    const fE = (idx - 4 + 12) % 12, fA = (idx - 9 + 12) % 12;
    const [shape, f] = fE <= fA ? [sh[0], fE] : [sh[1], fA];
    return shape.map((o) => (o === null ? null : f + o));
  }
  function autoBase(frets) {
    const pos = frets.filter((f) => f > 0);
    if (!pos.length) return 1;
    return Math.max(...pos) > 4 ? Math.min(...pos) : 1;
  }
  function autoBarre(frets) {
    const pos = frets.filter((f) => f > 0);
    if (pos.length < 3) return null;
    const mn = Math.min(...pos);
    const idx = frets.map((f, i) => (f === mn ? i : -1)).filter((i) => i >= 0);
    if (idx.length < 2) return null;
    const a = idx[0], b = idx[idx.length - 1];
    if (b - a + 1 < 4) return null;
    for (let i = a; i <= b; i++) if (frets[i] == null || frets[i] < mn) return null;
    return { fret: mn, from: a, to: b };
  }
  // 이름 → {frets(저음→고음), base, barre} (내가 저장한 것이 우선)
  function formFor(name) {
    const c = LIB.chords[name];
    if (c) return { frets: c.frets, base: c.base || autoBase(c.frets), barre: c.barre || null, custom: true };
    const g = genFrets(name);
    return g ? { frets: g, base: autoBase(g), barre: autoBarre(g), custom: false } : null;
  }

  /* ---------- 코드 다이어그램 ---------- */
  function diagram(name, form) {
    const svg = sv('svg', { class: 'cd', viewBox: '0 0 74 92' });
    svg.dataset.name = name;
    svg.append(sv('text', { class: 'cdn', x: 37, y: 12 }, name));
    if (!form) { svg.append(sv('text', { class: 'cdq', x: 37, y: 56 }, '?')); return svg; }
    const f = form.frets, base = form.base || 1, gx = 16, gs = 8.4, gy = 32, fs = 11, nf = 5;
    const sx = (i) => gx + i * gs;
    f.forEach((v, i) => {
      if (v == null) svg.append(sv('text', { class: 'cdm', x: sx(i), y: 26.5 }, '×'));
      else if (v === 0) svg.append(sv('circle', { class: 'cdo', cx: sx(i), cy: 22.8, r: 2.7 }));
    });
    for (let j = 0; j <= nf; j++) svg.append(sv('line', { class: j === 0 && base === 1 ? 'cdnut' : '', x1: gx, x2: gx + 5 * gs, y1: gy + j * fs, y2: gy + j * fs }));
    for (let i = 0; i < 6; i++) svg.append(sv('line', { x1: sx(i), x2: sx(i), y1: gy, y2: gy + nf * fs }));
    if (base > 1) svg.append(sv('text', { class: 'cdb', x: gx - 5, y: gy + fs * 0.5 + 3.5 }, String(base)));
    if (form.barre) {
      const r = form.barre.fret - base;
      if (r >= 0 && r < nf) svg.append(sv('rect', { class: 'cdd', x: sx(form.barre.from) - 3.6, y: gy + r * fs + fs / 2 - 3.6, width: sx(form.barre.to) - sx(form.barre.from) + 7.2, height: 7.2, rx: 3.6 }));
    }
    f.forEach((v, i) => {
      const r = v - base;
      if (v > 0 && r >= 0 && r < nf) svg.append(sv('circle', { class: 'cdd', cx: sx(i), cy: gy + r * fs + fs / 2, r: 3.6 }));
    });
    return svg;
  }
  function formsDiv(names) {
    const d = el('div', 'forms');
    const seen = new Set();
    for (const n of names) {
      if (seen.has(n)) continue;
      seen.add(n);
      d.append(diagram(n, formFor(n)));
    }
    return d;
  }

  /* ---------- 주법 → 음표 ---------- */
  function stepNotes(st, frets) {
    if (st.k === 'r') return [];
    const played = [];
    frets.forEach((f, i) => { if (f != null) played.push(i); });
    if (st.k === 's') return st.dir === 'U' ? played.slice(-4) : played;
    const out = new Set();
    for (const r of st.rows || []) {
      let i;
      if (r === 0) i = played[0];
      else if (r === 1) i = played[1];
      else { i = ROW_STR[r]; if (frets[i] == null) i = undefined; }
      if (i !== undefined) out.add(i);
    }
    return [...out].sort((a, b) => a - b);
  }
  const patLen = (p) => p.steps.reduce((a, s) => a + s.u, 0);

  /* ---------- 연주(코드 + 주법) TAB ---------- */
  function playSVG(block, shift, useFlat) {
    const box = el('div', 'tabwrap');
    const pat = LIB.patterns[block.pattern];
    if (!pat) { box.append(el('div', 'warn', `주법 “${block.pattern || ''}”을(를) 찾을 수 없어요. 주법 편집에서 만들거나 이름을 확인하세요.`)); return box; }
    const ts = TS[pat.ts] || TS['4/4'];
    const len = ts.len;
    let prev = [];
    const bars = block.bars.map((b) => { const c = b.length === 1 && b[0] === '%' ? prev : b; prev = c; return c; }).filter((c) => c.length);
    if (!bars.length) { box.append(el('div', 'warn', '마디가 없습니다.')); return box; }
    const W = 720, X0 = 46, MAXX = 712, LS = 11, STAFF = 5 * LS, TOPPAD = 34, GAP = 8;
    const hasStrum = pat.steps.some((s) => s.k === 's');
    const RHY = hasStrum ? 58 : 40;
    const SYSH = TOPPAD + STAFF + RHY;
    const tsw = 26;
    const minBar = Math.max(150, pat.steps.length * 21 + 20);
    const perSys = Math.max(1, Math.floor((MAXX - X0 - tsw) / minBar));
    const bw0 = (MAXX - X0 - tsw) / perSys, bw1 = (MAXX - X0) / perSys;
    const nSys = Math.ceil(bars.length / perSys);
    const svg = sv('svg', { class: 'tabsvg play', viewBox: `0 0 ${W} ${nSys * (SYSH + GAP) - GAP}`, role: 'img', 'aria-label': '연주 TAB' });
    const bu = ts.beat;

    for (let si = 0; si < nSys; si++) {
      const y0 = si * (SYSH + GAP), top = y0 + TOPPAD, bot = top + STAFF;
      const yl = (i) => top + i * LS;
      const here = bars.slice(si * perSys, (si + 1) * perSys);
      const bw = si === 0 ? bw0 : bw1;
      const xs = X0 + (si === 0 ? tsw : 0);
      const xEnd = xs + here.length * bw;
      for (let i = 0; i < 6; i++) svg.append(sv('line', { x1: X0 - 10, x2: xEnd, y1: yl(i), y2: yl(i) }));
      svg.append(sv('line', { x1: X0 - 10, x2: X0 - 10, y1: top, y2: bot }));
      ['T', 'A', 'B'].forEach((ch, k) => svg.append(sv('text', { class: 'clef', x: 16, y: top + STAFF / 2 + (k - 1) * 15 + 5 }, ch)));
      if (si === 0) {
        const [n, d] = (pat.ts || '4/4').split('/');
        svg.append(sv('text', { class: 'tsn', x: X0 + 12, y: top + STAFF / 2 - 3 }, n));
        svg.append(sv('text', { class: 'tsn', x: X0 + 12, y: top + STAFF / 2 + 15 }, d));
      }
      here.forEach((chs, k) => {
        const barNo = si * perSys + k;
        const bx = xs + k * bw;
        const names = chs.map((c) => M.transposeChord(c, shift, useFlat));
        const forms = names.map((n) => formFor(n));
        svg.append(sv('text', { class: 'mno', x: bx + 3, y: top - 5 }, String(barNo + 1)));
        const last = barNo === bars.length - 1;
        if (last) {
          svg.append(sv('line', { x1: bx + bw - 4, x2: bx + bw - 4, y1: top, y2: bot }));
          svg.append(sv('line', { class: 'th', x1: bx + bw - 0.5, x2: bx + bw - 0.5, y1: top, y2: bot }));
        } else svg.append(sv('line', { x1: bx + bw, x2: bx + bw, y1: top, y2: bot }));

        let t = 0, lastChord = -1;
        const placed = [];
        pat.steps.forEach((st) => {
          const x = bx + 14 + (t / len) * (bw - 28);
          const ci = Math.min(names.length - 1, Math.floor((t * names.length) / len));
          if (ci !== lastChord) {
            lastChord = ci;
            svg.append(sv('text', { class: forms[ci] ? 'cname' : 'cname bad', x: x - 4, y: top - 16 }, names[ci] + (forms[ci] ? '' : '?')));
          }
          const fr = forms[ci] ? forms[ci].frets : null;
          if (fr) {
            for (const si2 of stepNotes(st, fr)) {
              const v = String(fr[si2]);
              const rw = Math.max(11, v.length * 7.6 + 3);
              svg.append(sv('rect', { x: x - rw / 2, y: yl(5 - si2) - 6.5, width: rw, height: 13 }));
              svg.append(sv('text', { x, y: yl(5 - si2) + 4.4 }, v));
            }
          }
          placed.push({ x, u: st.u, k: st.k, dir: st.dir, t });
          t += st.u;
        });

        // 리듬 표기 (줄 아래): 기둥·빔·점·쉼표·스트럼 화살표
        const s0 = bot + 9, s1 = s0 + 18;
        const sw = { 'stroke-width': 1.2 };
        const groups = [];
        let g = [];
        placed.forEach((p) => {
          const beamable = p.k !== 'r' && p.u <= 3;
          if (beamable && (!g.length || Math.floor(g[0].t / bu) === Math.floor(p.t / bu))) g.push(p);
          else { if (g.length) groups.push(g); g = beamable ? [p] : []; }
        });
        if (g.length) groups.push(g);
        const solo = new Set(groups.filter((q) => q.length === 1).map((q) => q[0]));
        placed.forEach((p) => {
          if (p.k === 'r') { svg.append(sv('line', { class: 'rest', x1: p.x - 3, x2: p.x + 3, y1: s0 + 10, y2: s0 + 10 })); return; }
          if (p.u < 16) svg.append(sv('line', { class: 'stem', x1: p.x, x2: p.x, y1: s0, y2: s1, ...sw }));
          if ([3, 6, 12].includes(p.u)) svg.append(sv('circle', { class: 'dotc', cx: p.x + 4.5, cy: s1 - 3, r: 1.5 }));
          if (solo.has(p)) {
            svg.append(sv('path', { class: 'flag', d: `M${p.x} ${s1} q 1 -5 6 -8` }));
            if (p.u === 1) svg.append(sv('path', { class: 'flag', d: `M${p.x} ${s1 - 4} q 1 -5 6 -8` }));
          }
          if (p.k === 's') svg.append(sv('text', { class: 'arr', x: p.x, y: s1 + 16 }, p.dir === 'U' ? '↑' : '↓'));
        });
        groups.forEach((gr) => {
          if (gr.length < 2) return;
          svg.append(sv('line', { class: 'beam', x1: gr[0].x, x2: gr[gr.length - 1].x, y1: s1, y2: s1 }));
          gr.forEach((p, i) => {
            if (p.u !== 1) return;
            const nx = gr[i + 1], pv = gr[i - 1];
            if (nx && nx.u === 1) svg.append(sv('line', { class: 'beam', x1: p.x, x2: nx.x, y1: s1 - 4, y2: s1 - 4 }));
            else if (!(pv && pv.u === 1)) svg.append(sv('line', { class: 'beam', x1: p.x, x2: p.x + (nx ? 6 : -6), y1: s1 - 4, y2: s1 - 4 }));
          });
        });
      });
    }
    box.append(svg);
    return box;
  }

  root.Score = { LIB, ROWS, ROW_STR, TS, DUR, genFrets, formFor, autoBase, autoBarre, diagram, formsDiv, stepNotes, patLen, playSVG };
})(typeof self !== 'undefined' ? self : this);
