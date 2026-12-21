/* 보컬 멜로디 오선 그리기 (TAB 위에 붙는 오선 한 줄)
   마디 데이터: bar.mel = [{ c: 칸(16분음표 단위), d: 길이(칸), dia: 음계 위치(C4=28, 한 계단=1), acc: -1|0|1, r: 1이면 쉼표 }]
   TAB와 같은 가로 위치를 쓰기 위해 TAB 그림의 geo(tx0, tw, x0, w0)를 그대로 받아요. */
(function () {
  const G = (window.GS = window.GS || {});
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs = {}, text) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text !== undefined) e.textContent = text; return e; };
  const NAT = [0, 2, 4, 5, 7, 9, 11];
  const LG = 8, TOPY = 44, BOT = TOPY + 4 * LG, DIA_E4 = 30, HS = LG / 2;
  const pitchOf = (n) => (Math.floor(n.dia / 7) + 1) * 12 + NAT[((n.dia % 7) + 7) % 7] + (n.acc || 0);
  const diaToY = (dia) => BOT - (dia - DIA_E4) * HS;
  const yToDia = (y) => Math.round((BOT - y) / HS) + DIA_E4;
  const midiToNote = (m) => { const pc = ((m % 12) + 12) % 12, oct = Math.floor(m / 12) - 1, SH = [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [3, 0], [3, 1], [4, 0], [4, 1], [5, 0], [5, 1], [6, 0]][pc]; return { dia: oct * 7 + SH[0], acc: SH[1] }; };
  const nameOf = (n) => 'CDEFGAB'[((n.dia % 7) + 7) % 7] + (n.acc === 1 ? '♯' : n.acc === -1 ? '♭' : '') + (Math.floor(n.dia / 7));
  G.mel = { kAlt: (key, dia) => { const L = ((dia % 7) + 7) % 7; return key > 0 ? ([3, 0, 4, 1, 5, 2, 6].slice(0, key).includes(L) ? 1 : 0) : key < 0 ? ([6, 2, 5, 1, 4, 0, 3].slice(0, -key).includes(L) ? -1 : 0) : 0; }, pitchOf, diaToY, yToDia, midiToNote, nameOf, TOPY, BOT, LG, HS, H: 118, HLY: 142 };

  // opts: { W, bars: [{ g(geo), bar, no, ts }], hasLy, sel: {i(마디번호-1), c}, showTS(첫 마디에 박자표), chords: bool, lyEdit }
  G.melSVG = function (opts) {
    const KS = opts.one ? 0 : (opts.key || 0), SH_L = [3, 0, 4, 1, 5, 2, 6], FL_L = [6, 2, 5, 1, 4, 0, 3], SH_D = [38, 35, 39, 36, 33, 37, 34], FL_D = [34, 37, 33, 36, 32, 35, 31];
    const kAlt = (dia) => { const L = ((dia % 7) + 7) % 7; return KS > 0 ? (SH_L.slice(0, KS).includes(L) ? 1 : 0) : KS < 0 ? (FL_L.slice(0, -KS).includes(L) ? -1 : 0) : 0; };
    const ONE = !!opts.one, REF = opts.ref == null ? 34 : opts.ref, MID = TOPY + 2 * LG, Y = (d) => (ONE ? Math.max(8, Math.min(H0 - 12, MID - (d - REF) * HS)) : diaToY(d)), DN = (d) => (ONE ? d > REF : d >= 34);
    const { W, bars } = opts, H = opts.hasLy ? G.mel.HLY : G.mel.H, H0 = G.mel.H;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'melsvg' });
    if (!bars.length) return svg;
    const x0 = bars[0].g.x0, x1 = bars[bars.length - 1].g.x0 + bars[bars.length - 1].g.w0;
    for (let i = 0; i < 5; i++) { if (ONE && i !== 2) continue; svg.append(el('line', { class: 'ln', x1: x0, x2: x1, y1: TOPY + i * LG, y2: TOPY + i * LG, 'stroke-width': 1 })); }
    svg.append(el('line', { class: 'ln', x1: x0, x2: x0, y1: ONE ? TOPY + 2 * LG - 8 : TOPY, y2: ONE ? TOPY + 2 * LG + 8 : BOT, 'stroke-width': 1.4 }));
    if (!ONE) svg.append(el('text', { x: 2, y: BOT + 8, 'font-size': 46, 'font-family': '"Apple Symbols","Noto Music","Bravura","Symbola","Segoe UI Symbol",serif', class: 'clef' }, '\u{1D11E}'));
    bars.forEach((B, bi) => {
      const g = B.g, bar = B.bar, len = g.n, X = (c) => g.tx0 + c * g.tw;
      svg.append(el('line', { class: 'ln', x1: g.x0 + g.w0, x2: g.x0 + g.w0, y1: ONE ? TOPY + 2 * LG - 8 : TOPY, y2: ONE ? TOPY + 2 * LG + 8 : BOT, 'stroke-width': bi === bars.length - 1 && B.last ? 2.6 : 1.2 }));
      svg.append(el('text', { x: g.x0 + 2, y: TOPY - 6, 'font-size': 9.5, 'font-weight': 700, opacity: .85 }, String(B.dno !== undefined ? B.dno : B.no)));
      if (opts.chords && B.chords) B.chords.forEach((c) => svg.append(el('text', { x: c.x, y: TOPY - 22, 'font-size': 16, 'font-weight': 700 }, c.name)));
      if (opts.showTS && B.ts && (bi === 0 || B.showTS)) { const T0 = G.TS[B.ts] || { n: 4, d: 4 }, a = T0.n, b = T0.d; const tx = bi === 0 ? g.x0 + 10 + (KS ? Math.abs(KS) * 7.5 + 4 : 0) : g.x0 + 12; svg.append(el('text', { x: tx, y: TOPY + 15, 'text-anchor': 'middle', 'font-size': 17, 'font-weight': 700 }, a)); svg.append(el('text', { x: tx, y: TOPY + 31, 'text-anchor': 'middle', 'font-size': 17, 'font-weight': 700 }, b)); }
      if (bi === 0 && KS && !ONE) for (let k = 0; k < Math.abs(KS); k++) { const d = (KS > 0 ? SH_D : FL_D)[k]; svg.append(el('text', { x: g.x0 + 6 + k * 7.5, y: Y(d) + 4.5, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 700 }, KS > 0 ? '♯' : '♭')); }
      const accSt = {};
      const notes = (bar.mel || []).slice().sort((a, b) => a.c - b.c);
      const beams = [], S = new Map(); let run = [];
      const flush = () => { if (run.length > 1) beams.push(run); run = []; };
      notes.forEach((n) => {
        const x = X(n.c);
        if (opts.sel && opts.sel.i === B.no - 1 && opts.sel.c === n.c) svg.append(el('rect', { x: x - 11, y: TOPY - 20, width: 22, height: 4 * LG + 40, class: 'melsel', rx: 4 }));
        if (n.r) { rest(svg, x, n.d); flush(); return; }
        const y = Y(n.dia);
        // 보조선
        for (let d = 28; !ONE && d >= n.dia - (n.dia % 2 ? 1 : 0) && n.dia <= 28; d -= 2) svg.append(el('line', { class: 'ln', x1: x - 9, x2: x + 9, y1: Y(d), y2: Y(d), 'stroke-width': 1 }));
        for (let d = 40; !ONE && d <= n.dia; d += 2) svg.append(el('line', { class: 'ln', x1: x - 9, x2: x + 9, y1: Y(d), y2: Y(d), 'stroke-width': 1 }));
        if (!ONE) { const cur0 = accSt[n.dia] !== undefined ? accSt[n.dia] : kAlt(n.dia), a0 = n.acc || 0; if (a0 !== cur0) { svg.append(el('text', { x: x - 13, y: y + 4, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700 }, a0 === 1 ? '♯' : a0 === -1 ? '♭' : '♮')); } accSt[n.dia] = a0; }
        const hollow = n.d >= 8;
        svg.append(el('ellipse', { class: hollow ? 'ln' : 'dot', cx: x, cy: y, rx: 5.3, ry: 3.9, transform: `rotate(-20 ${x} ${y})`, fill: hollow ? 'none' : undefined, 'stroke-width': hollow ? 1.5 : 0 }));
        if (n.d === 16) { svg.append(el('ellipse', { class: 'ln', cx: x, cy: y, rx: 5.6, ry: 3.9, fill: 'none', 'stroke-width': 1.5 })); }
        if ([3, 6, 12].includes(n.d)) svg.append(el('circle', { class: 'dot', cx: x + 9, cy: y + (n.dia % 2 ? 0 : -4), r: 1.8 }));
        if (n.d < 16) {
          const down = DN(n.dia), sx = down ? x - 4.7 : x + 4.7, ey = down ? y + 27 : y - 27;
          S.set(n, { x: sx, y: ey, down });
          svg.append(el('line', { class: 'ln', x1: sx, x2: sx, y1: y, y2: ey, 'stroke-width': 1.3 }));
        }
        const flagged = n.d <= 3 && n.d > 0 && n.d !== 4;
        if (flagged) { const last = run[run.length - 1]; if (last && last.c + last.d === n.c && Math.floor(last.c / 4) === Math.floor(n.c / 4)) run.push(n); else { flush(); run = [n]; } } else flush();
      });
      flush();
      // 붙임줄 (마디 선을 넘어가는 것도 이어서 그림)
      const arc = (x1, x2, y, up) => { if (x2 - x1 < 6) return; const yy = y + (up ? -5 : 5), dy = up ? -9 : 9; svg.append(el('path', { class: 'ln', d: `M${x1} ${yy} Q${(x1 + x2) / 2} ${y + dy * 1.8} ${x2} ${yy}`, fill: 'none', 'stroke-width': 1.3 })); };
      const firstNote = (bb) => ((bb && bb.mel) || []).slice().sort((p, q) => p.c - q.c).find((q) => !q.r);
      notes.forEach((n, k) => {
        if (!n.tie || n.r) return; const nx = notes.slice(k + 1).find((q) => !q.r), x1 = X(n.c) + 6, y = Y(n.dia), up = DN(n.dia);
        if (nx) { if (nx.dia === n.dia) arc(x1, X(nx.c) - 6, y, up); return; }
        const nb = bars[bi + 1], f = nb && firstNote(nb.bar);
        if (nb && f && f.dia === n.dia) arc(x1, nb.g.tx0 + f.c * nb.g.tw - 6, y, up); else arc(x1, g.x0 + g.w0 - 4, y, up);
      });
      if (bi === 0 && B.prevBar) {   // 줄이 바뀌어 앞 줄에서 이어져 온 붙임줄
        const pn = (B.prevBar.mel || []).slice().sort((p, q) => p.c - q.c).filter((q) => !q.r).pop(), f = firstNote(bar);
        if (pn && pn.tie && f && f.dia === pn.dia) arc(g.x0 + 2, X(f.c) - 6, Y(f.dia), DN(f.dia));
      }
      // 이어진 8분·16분음표는 빔으로 묶고, 혼자인 건 꼬리표
      const beamed = new Set(); beams.forEach((r) => r.forEach((n) => beamed.add(n)));
      notes.forEach((n) => {
        if (n.r || !S.has(n) || n.d > 3 || beamed.has(n)) return;
        const fl = n.d === 1 ? 2 : 1, s = S.get(n);
        for (let f = 0; f < fl; f++) svg.append(el('path', { class: 'ln', d: s.down ? `M${s.x} ${s.y - f * 6} q7 -5 4 -13` : `M${s.x} ${s.y + f * 6} q7 5 4 13`, fill: 'none', 'stroke-width': 1.6 }));
      });
      beams.forEach((r) => {
        const down = r.filter((n) => S.get(n).down).length * 2 >= r.length, tip = down ? Math.max(...r.map((n) => S.get(n).y)) : Math.min(...r.map((n) => S.get(n).y));
        r.forEach((n) => { const q = S.get(n); q.down = down; q.x = down ? X(n.c) - 4.7 : X(n.c) + 4.7; });
        const ya = (n) => { const y = Y(n.dia); return down ? Math.max(tip, y + 22) : Math.min(tip, y - 22); };
        r.forEach((n) => { const y = Y(n.dia); svg.append(el('line', { class: 'ln', x1: S.get(n).x, x2: S.get(n).x, y1: y, y2: tip, 'stroke-width': 1.3 })); });
        const xa = S.get(r[0]).x, xb = S.get(r[r.length - 1]).x, dir = down ? -1 : 1;
        svg.append(el('line', { class: 'ln', x1: xa, x2: xb, y1: tip, y2: tip, 'stroke-width': 3.4 }));
        r.forEach((n, k) => { if (n.d === 1) { const nx = r[k + 1] || r[k - 1]; if (!nx) return; const xs = S.get(n).x, nxs = S.get(nx).x, x2 = nx === r[k + 1] ? xs + (nxs - xs) * 0.5 : xs - (xs - nxs) * 0.5; svg.append(el('line', { class: 'ln', x1: xs, x2, y1: tip + dir * 5, y2: tip + dir * 5, 'stroke-width': 3 })); } });
        void ya;
      });
      // 가사 (멜로디 아래)
      if (opts.hasLy && !opts.lyEdit) (bar.ly || []).forEach((w, t) => { if (w) svg.append(el('text', { x: X(t), y: G.mel.HLY - 18, 'font-size': 13, 'text-anchor': 'middle', class: 'lyr' }, w)); });
    });
    return svg;
  };
  function rest(svg, x, d) {
    const cy = TOPY + 2 * LG;
    if (d >= 16) { svg.append(el('rect', { class: 'dot', x: x - 5, y: TOPY + LG, width: 10, height: 4.5 })); }
    else if (d >= 8) { svg.append(el('rect', { class: 'dot', x: x - 5, y: TOPY + 2 * LG - 4.5, width: 10, height: 4.5 })); }
    else if (d >= 4) svg.append(el('path', { class: 'ln', d: `M${x + 2} ${cy - 12} L${x - 2} ${cy - 4} L${x + 2} ${cy} L${x - 2} ${cy + 10}`, fill: 'none', 'stroke-width': 1.7 }));
    else { const n = d >= 2 ? 1 : 2; svg.append(el('path', { class: 'ln', d: `M${x + 3} ${cy - 8} L${x - 2} ${cy + 9}`, fill: 'none', 'stroke-width': 1.5 })); for (let q = 0; q < n; q++) svg.append(el('circle', { class: 'dot', cx: x - 1 - q * 1.6, cy: cy - 5 + q * 5, r: 2 })); }
    if ([3, 6, 12].includes(d)) svg.append(el('circle', { class: 'dot', cx: x + 8, cy: cy - 2, r: 1.6 }));
  }
})();
