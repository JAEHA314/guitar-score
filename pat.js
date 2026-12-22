(() => {
  'use strict';
  const G = window.GS;
  const $ = (s) => document.querySelector(s);
  const el = G.el;
  const TS0 = { '4/4': { len: 16, beat: 4, n: 4, d: 4 }, '3/4': { len: 12, beat: 4, n: 3, d: 4 }, '2/4': { len: 8, beat: 4, n: 2, d: 4 }, '6/8': { len: 12, beat: 6, n: 6, d: 8 } };
  // 못갖춘마디: 'pk{16분음표 길이}_{박자}' 이름이면 그 길이의 짧은 마디(박자표는 원래 박자 그대로)
  const TS = new Proxy(TS0, { get(t, k) { if (typeof k === 'string' && !(k in t)) { const m = /^pk(\d+)_(\d+)\/(\d+)$/.exec(k); if (m) t[k] = { len: +m[1], beat: Math.min(4, +m[1]), n: +m[2], d: +m[3], pk: 1 }; } return t[k]; }, ownKeys(t) { return Reflect.ownKeys(t); } });
  // 음표 모양 아이콘 (u: 16분음표 단위 길이, rest: 쉼표 여부)
  const SV = 'http://www.w3.org/2000/svg';
  function durIcon(u, rest) {
    const s = document.createElementNS(SV, 'svg'); s.setAttribute('viewBox', '0 0 26 28'); s.setAttribute('class', 'dicon'); s.setAttribute('aria-hidden', 'true');
    const add = (tag, a) => { const e = document.createElementNS(SV, tag); Object.entries(a).forEach(([k, v]) => e.setAttribute(k, v)); s.append(e); return e; };
    if (rest) {
      add('path', { d: 'M10 3 L16 10 L10 15 L16 21 Q11 20 11 24 Q11 26 14 26', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
      return s;
    }
    const hollow = u >= 8, whole = u === 16, dot = [3, 6, 12].includes(u);
    add('ellipse', { cx: whole ? 12 : 9, cy: 22, rx: whole ? 6.2 : 5, ry: whole ? 4 : 3.6, transform: whole ? '' : 'rotate(-22 9 22)', fill: hollow ? 'none' : 'currentColor', stroke: 'currentColor', 'stroke-width': hollow ? 2 : 0 });
    if (!whole) {
      add('line', { x1: 13.4, y1: 20.5, x2: 13.4, y2: 4, stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' });
      const flags = u === 1 ? 2 : u === 2 || u === 3 ? 1 : 0;
      for (let k = 0; k < flags; k++) add('path', { d: `M13.4 ${4 + k * 5.5} Q21 ${8 + k * 5.5} 19 ${15 + k * 5.5}`, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' });
    }
    if (dot) add('circle', { cx: whole ? 21 : 19.5, cy: 22, r: 1.9, fill: 'currentColor' });
    return s;
  }
  const DUR = { 1: '16분', 2: '8분', 3: '점8분', 4: '4분', 6: '점4분', 8: '2분', 12: '점2분', 16: '온' };
  const DURS = [1, 2, 3, 4, 6, 8, 12, 16];
  const ROWS = ['저음', '2저음', '4번줄', '3번줄', '2번줄', '1번줄'];
  const ROW_STR = [null, null, 2, 3, 4, 5];
  const n = (u, rows) => ({ u, k: 'n', rows });
  const sD = (u) => ({ u, k: 's', dir: 'D', rows: [] }), sU = (u) => ({ u, k: 's', dir: 'U', rows: [] }), rs = (u) => ({ u, k: 'r', rows: [] });
  const SEED = [
    { name: '다운 스트럼 4번', ts: '4/4', steps: [sD(4), sD(4), sD(4), sD(4)] },
    { name: '8비트 아르페지오', ts: '4/4', steps: [[0], [3], [4], [5], [4], [3], [4], [3]].map((r) => n(2, r)) },
    { name: '포크 알터네이팅 베이스', ts: '4/4', steps: [n(4, [0]), n(4, [3, 4, 5]), n(4, [1]), n(4, [3, 4, 5])] },
    { name: '스트럼 ↓ ↓↑ ↑↓↑', ts: '4/4', steps: [sD(2), rs(2), sD(2), sU(2), rs(2), sU(2), sD(2), sU(2)] },
    { name: '3/4 왈츠', ts: '3/4', steps: [n(4, [0]), n(4, [3, 4, 5]), n(4, [3, 4, 5])] },
    { name: '6/8 아르페지오', ts: '6/8', steps: [[0], [3], [4], [5], [4], [3]].map((r) => n(2, r)) },
  ].map((p, i) => ({ id: 'seed' + i, ...p }));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const blank = () => ({ id: null, name: '', ts: '4/4', steps: Array.from({ length: 8 }, () => n(2, [])) });
  let cur = blank(), sel = 0, multi = false, msel = new Set();
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const patLen = (p) => p.steps.reduce((a, s) => a + s.u, 0);

  /* ---------- 코드 → 친 줄/프렛 ---------- */
  const EXAMPLE = { name: 'Am (예시)', frets: ['x', 0, 2, 2, 1, 0], base: 1, barre: null };
  function sounding(f) { const o = []; f.frets.forEach((_, i) => { if (typeof G.effFret(f, i) === 'number') o.push(i); }); return o; }
  function stepNotes(s, f) {
    if (s.fr) return s.fr.map((x) => ({ str: x.str, fret: x.fret, t: x.t, bn: x.bn, br: x.br, bp: x.bp, bf: x.bf, rl: x.rl }));   // 직접 입력한 마디
    const snd = sounding(f);
    if (s.k === 'r' || !snd.length) return [];
    const fr = (i) => G.effFret(f, i);
    if (s.k === 'l') return snd.map((i) => ({ str: i, fret: fr(i) }));
    if (s.k === 's') return (s.dir === 'U' ? snd.filter((i) => i >= 2) : snd).map((i) => ({ str: i, fret: fr(i) }));
    const m = new Map();
    for (const r of s.rows) {
      const i = r === 0 ? snd[0] : r === 1 ? snd[1] : ROW_STR[r];
      if (i !== undefined && snd.includes(i)) m.set(i, { str: i, fret: fr(i) });
    }
    return [...m.values()];
  }

  /* ---------- TAB + 음표 기둥 그리기 ---------- */
  const UX = 13, LM = 46, TOP = 50, LH = 11, STEM0 = TOP + 5 * LH + 10, TSX = 22;
  // 가사가 길면 그 마디의 음표 간격을 넓혀서 겹치지 않게
  const LYF = 13; let LYS = 1; let LYT = 15;   // LYT: TAB 악보의 가사 글자 크기
    // LYS: '코드·가사만' 보기에서 가사 글자·여백을 줄이는 배율
  const lyW = (w) => [...w].reduce((s, c) => s + (c.charCodeAt(0) < 128 ? 0.52 : 1.0), 0) * (G.__lyNotab ? LYF : LYT) * LYS + (LYS < 1 ? 3 : 7);
  function barScale(bar) {
    if (!bar.ly || !bar.p) return 1;
    let f = 1, prev = null;
    bar.ly.forEach((w, t) => {
      if (!w) return; const cw = lyW(w);
      if (prev) f = Math.max(f, ((prev.w + cw) / 2) / ((t - prev.t) * UX)); prev = { t, w: cw };
    });
    if (prev) f = Math.max(f, (prev.w / 2 + 2) / ((TS[bar.p.ts].len - prev.t) * UX + 6));
    return Math.min(f, 2.2);
  }
  const barWidth = (p, showTS, first, f = 1) => TS[p.ts].len * UX * f + 26 + (showTS && !first ? TSX : 0) + (first ? (G.leadX || 0) : 0);
  // bars: [{ p: 패턴, ch: 코드폼, no: 마디번호, label: 구절 이름, showTS: 박자표 표시 }]
  function drawSystem(bars, isFirstSystem, edit, dia, notab, fitW, fs) {
    const LMs = (!isFirstSystem && !notab) ? LM - 33 : LM;   // TAB 글자가 없는 둘째 줄부터는 TAB 자리만큼 왼쪽으로 넓힘
    const LO = notab === 2; G.__lyNotab = !!notab; LYS = fitW ? (fs || 12) / 13 : 1;
    const NS = G.nStr || 6, lh = notab ? 4 : (G.penLH || LH), OFF = notab ? 14 : 0, LY = TOP + 24, S0 = notab ? LY : TOP + (NS - 1) * lh + 7;   // NS: 줄 수 (베이스 4, 기타 6)
    const scl = bars.map(barScale); let widths = bars.map((b, i) => barWidth(b.p, b.showTS, i === 0, scl[i]));
    if (fitW) {   // 마디 폭을 모두 같게 해서 줄 전체 길이를 맞춤
      const wb = (fitW - LMs - 2) / bars.length;
      for (let i = 0; i < scl.length; i++) scl[i] = Math.max(1, (wb - 26 - (bars[i].showTS && i > 0 ? TSX : 0) - (i === 0 ? (G.leadX || 0) : 0)) / (TS[bars[i].p.ts].len * UX));
      widths = bars.map((b, i) => barWidth(b.p, b.showTS, i === 0, scl[i]));
    }
    const total = LMs + widths.reduce((a, w) => a + w, 0);
    const hasLy = LO || (edit && !G.hideLy) || (!G.hideLy && bars.some((b) => b.ly && b.ly.some(Boolean))), W = total + 2, lyY = LO ? TOP + 19 : notab ? LY + 34 : S0 + 43, H = LO ? TOP + 28 : hasLy ? lyY + 6 : notab ? LY + 22 : S0 + 42;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}` });
    const sy = (i) => TOP + OFF + (NS - 1 - i) * lh, bt = LO ? TOP - 22 : notab ? LY - 12 : sy(NS - 1), bb = LO ? TOP + 24 : notab ? LY + 12 : sy(0);
    if (LO) svg.append(el('line', { class: 'ln', x1: LMs - 8, x2: total - 8, y1: TOP + 3, y2: TOP + 3, 'stroke-width': 1.2 }));
    else if (notab) svg.append(el('line', { class: 'ln', x1: LMs - 8, x2: total - 8, y1: sy(2.5), y2: sy(2.5), 'stroke-width': 1 }));
    else for (let i = 0; i < NS; i++) svg.append(el('line', { class: 'ln', x1: LMs - 8, x2: total - 8, y1: sy(i), y2: sy(i), 'stroke-width': 1 }));
    svg.append(el('line', { class: 'ln', x1: LMs - 8, x2: LMs - 8, y1: bt, y2: bb, 'stroke-width': 1.4 }));
    if (!notab && isFirstSystem) ['T', 'A', 'B'].forEach((c, i) => svg.append(el('text', { x: 12, y: TOP + 14 + i * 16, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 700 }, c)));
    const drawTS = (t, x) => {
      svg.append(el('text', { x, y: notab ? LY - 2 : TOP + 20, 'text-anchor': 'middle', 'font-size': notab ? 11 : 17, 'font-weight': 700 }, String(t.n)));
      svg.append(el('text', { x, y: notab ? LY + 10 : TOP + 38, 'text-anchor': 'middle', 'font-size': notab ? 11 : 17, 'font-weight': 700 }, String(t.d)));
    };
    const realStep = (s) => !s.hide && s.k !== 'r', edgePm = (bar, last) => { const st = bar.p.steps.filter(realStep), s0 = last ? st[st.length - 1] : st[0]; return !!(s0 && s0.pm); };
    const endCh = (bar) => (bar.chs && bar.chs.length ? bar.chs.slice().sort((a, c) => a.k - c.k)[bar.chs.length - 1].ch : bar.ch);
    const chordTxt = (x, name) => {   // 코드 이름 (코드 강조를 켜면 노란 형광 바탕이 깔림)
      const g = el('g', { class: 'chg' }), fs = LO ? 20 : 18, cy = LO ? 17 : 23;
      g.append(el('rect', { class: 'chbg', x: x - 4, y: TOP - cy - fs + 2, width: [...name].length * 10.8 + 8, height: fs + 6, rx: 4 }));
      g.append(el('text', { class: 'chn', x, y: TOP - cy, 'font-size': fs, 'font-weight': 700 }, name)); svg.append(g);
    };
    let bx = LMs; const geo = [], dpts = [], lastOn = {};
    bars.forEach((bar, b) => {
      const p = bar.p, ch = bar.ch, t = TS[p.ts], barW = widths[b];
      if (bar.tp) svg.append(el('text', { class: 'tpt', x: bx + 4 + (bar.label ? [...bar.label].length * 7 + 14 : 0), y: TOP - 40, 'font-size': 11, 'font-weight': 800, style: 'font-family:-apple-system,system-ui,sans-serif' }, bar.tp));
      if (bar.tn) svg.append(el('text', { class: 'tpt', x: bx + 4 + (bar.label ? [...bar.label].length * 7 + 14 : 0) + (bar.tp ? [...bar.tp].length * 6.5 + 12 : 0), y: TOP - 40, 'font-size': 11, 'font-weight': 800, 'font-style': 'italic', style: 'font-family:-apple-system,system-ui,sans-serif;font-style:italic' }, bar.tn === 'dist' ? 'Distortion' : 'Acoustic'));
      if (bar.mk && !G.hideMk) {   // 자주 틀리는 마디 표시: 형광펜(y 노랑·g 초록·p 분홍) / 빨간펜(r)
        const my1 = TOP - 28, my2 = (LO ? TOP + 30 : notab ? LY + 24 : bb + 32), mx = bx - 7, mw = barW - 2;
        if (bar.mk === 'r') svg.append(el('rect', { class: 'mkr', x: mx + 1, y: my1, width: mw - 2, height: my2 - my1, rx: 7, fill: '#ff3b30', 'fill-opacity': .07, stroke: '#ff3b30', 'stroke-width': 2.8 }));
        else svg.append(el('rect', { class: 'mkr', x: mx, y: my1, width: mw, height: my2 - my1, rx: 5, fill: { y: '#ffe14d', g: '#5be37d', p: '#ff7eb6' }[bar.mk] || '#ffe14d', 'fill-opacity': .38 }));
      }
      const shift = (bar.showTS && b > 0 ? TSX : 0) + (b === 0 ? (G.leadX || 0) : 0);
      if (bar.showTS && !LO) drawTS(t, b === 0 ? 30 : bx + 12);
      const px = (u) => bx + shift + 8 + u * UX * scl[b] + 6;
      svg.append(el('line', { class: 'ln', x1: bx + barW - 8, x2: bx + barW - 8, y1: bt, y2: bb, 'stroke-width': b === bars.length - 1 && bar.last ? 2.6 : LO ? 1.8 : 1.2 }));
      if (bar.label) {
        const w = bar.label.length * 7.5 + 10;
        svg.append(el('rect', { x: bx - 2, y: 3, width: w, height: 15, fill: 'none', class: 'ln', 'stroke-width': 1 }));
        svg.append(el('text', { x: bx + 3, y: 14.5, 'font-size': 10.5, 'font-weight': 700 }, bar.label));
      }
      const held = (x) => x.p.steps.filter((q) => q.k !== 'r').length <= 2;   // 길게 늘이는 마디(음 1~2개)인지
      const sameCh = b > 0 && endCh(bars[b - 1]).name === ch.name && held(bars[b - 1]) === held(bar);   // 같은 코드가 이어져도 늘이던 마디 → 연주하는 마디로 바뀌면 이름을 한 번 더 적음   // 앞 마디와 같은 코드가 이어지면 이름은 첫 마디에만
      if (!sameCh) chordTxt(bx + shift, ch.name.replace(' (예시)', ''));
      dpts.push({ f: ch, x: bx + shift });
      const cz = [{ x: bx + shift, w: [...ch.name.replace(' (예시)', '')].length * 10.8 + 6, k: 0, name: ch.name.replace(' (예시)', '') }];
      svg.append(el('text', { x: bx - 6, y: TOP - (notab ? 6 : 4), 'font-size': 9.5, 'font-weight': 700, opacity: .85 }, String(bar.dno !== undefined ? bar.dno : bar.no)));   // 마디 시작 선에 붙여서 표시
      let tpos = 0; const items = [], half = t.len / 2, bends = [];
      const chs = (bar.chs || []).filter((x) => x.k >= 1 && x.k < p.steps.length).sort((x, y) => x.k - y.k);
      p.steps.forEach((s, k) => { let use = ch; chs.forEach((x) => { if (k >= x.k) use = x.ch; }); items.push({ s, t: tpos, x: px(tpos), notes: stepNotes(s, use) }); tpos += s.u; });
      chs.forEach((x) => {
        const f2 = items[x.k], nm = x.ch.name.replace(' (예시)', ''); dpts.push({ f: x.ch, x: f2.x - 6 }); cz.push({ x: f2.x - 6, w: [...nm].length * 10.8 + 6, k: x.k, name: nm });
        chordTxt(f2.x - 6, nm);
      });
      const prevOn = Object.assign({}, lastOn); for (const it of items) for (const nt of it.notes) lastOn[nt.str] = it.x;
      if (!notab) for (const it of items) for (const nt of it.notes) {
        const tie = nt.t === 't', hw = tie ? 10.5 : 6.5;
        svg.append(el('rect', { class: 'bg', x: it.x - hw, y: sy(nt.str) - 6, width: hw * 2, height: 12 }));
        svg.append(el('text', { class: 'fn', x: it.x, y: sy(nt.str) + 4, 'text-anchor': 'middle', 'font-size': 11 }, tie ? `(${nt.fret})` : String(nt.fret)));
      }
      if (!notab) {   // 해머온·풀오프·슬라이드·벤딩·비브라토 / 팜뮤트 표기
        items.forEach((it, ii) => it.notes.forEach((nt) => {
          if (!nt.t) return;
          if (nt.t === 't') {   // 이음줄(타이): 앞 음에서 이어지는 곡선
            const y = sy(nt.str), pv = items.slice(0, ii).reverse().find((o) => o.notes.some((m) => m.str === nt.str)), xa = (pv ? pv.x : prevOn[nt.str] !== undefined ? prevOn[nt.str] : it.x - 22) + 5, xb = it.x - 9;
            svg.append(el('path', { class: 'ln', d: `M${xa} ${y + 6} Q${(xa + xb) / 2} ${y + 15} ${xb} ${y + 6}`, fill: 'none', 'stroke-width': 1.2 }));
            return;
          }
          const y = sy(nt.str), nx = items.slice(ii + 1).find((o) => o.notes.some((m) => m.str === nt.str)), x2 = nx ? nx.x : it.x + 26;
          if (nt.t === 'h' || nt.t === 'p') {
            const xa = it.x + 6, xb = x2 - 6;
            svg.append(el('path', { class: 'ln', d: `M${xa} ${y - 7} Q${(xa + xb) / 2} ${y - 15} ${xb} ${y - 7}`, fill: 'none', 'stroke-width': 1 }));
            svg.append(el('text', { x: (xa + xb) / 2, y: y - 12, 'text-anchor': 'middle', 'font-size': 9, 'font-style': 'italic', 'font-weight': 700 }, nt.t));
          } else if (nt.t === '/' || nt.t === '\\') {
            const gp = nx ? x2 - it.x : 99, pd = gp >= 26 ? 7 : Math.max(3, (gp - 6) / 2), xa = it.x + pd, xb = nx ? x2 - pd : it.x + 20, hy = gp >= 26 ? 4 : 5;   // 16분음표처럼 음이 바짝 붙어 있어도 슬라이드 선이 보이게
            svg.append(el('line', { class: 'ln', x1: xa, x2: xb, y1: nt.t === '/' ? y + hy : y - hy, y2: nt.t === '/' ? y - hy : y + hy, 'stroke-width': gp >= 26 ? 1.3 : 1.6 }));
          } else if (nt.t === 'b' && nt.bf) {   // 일직선(빠른) 벤딩: 음 바로 위로 곧게 올라가는 화살표, 릴리즈는 길게 곡선으로 다음 음까지
            const b0 = it.x + 1, lab = { '1': 'Full', '1 1/2': '1 1/2', '1/2': '1/2', '1/4': '1/4' }[nt.bn || '1/2'] || nt.bn, xe = nx ? x2 - 6 : it.x + 47, ex = b0 + Math.max(10, (xe - b0)) * Math.min(1, Math.max(0.12, nt.rl === undefined ? 1 : nt.rl));
            svg.append(el('path', { class: 'ln', d: `M${b0} ${y - 6} V${y - 19}`, fill: 'none', 'stroke-width': 1.3 }));
            svg.append(el('path', { class: 'dot', d: `M${b0} ${y - 24} l-3 6 l6 0 z` }));
            svg.append(el('text', { x: b0, y: y - 28, 'text-anchor': 'middle', 'font-size': 9, 'font-weight': 700 }, lab));
            if (nt.br) {
              svg.append(el('path', { class: 'ln', d: `M${b0 + 3} ${y - 21} C${b0 + 3 + (ex - b0) * 0.45} ${y - 36} ${ex} ${y - 32} ${ex} ${y - 8}`, fill: 'none', 'stroke-width': 1.3 }));
              svg.append(el('path', { class: 'dot', d: `M${ex} ${y - 4} l-3 -6 l6 0 z` }));
            }
            bends.push({ t: it.t, s: nt.str, px: b0, py: y - 27, x0: b0 + 8, x1: xe - 3, rel: !!nt.br, fast: true });
          } else if (nt.t === 'b') {
            const x = it.x + 7, lab = { '1': 'full', '1 1/2': '1 1/2' }[nt.bn || '1/2'] || nt.bn, xe = nx ? x2 - 6 : x + 40;
            const px = x + 9 + Math.max(0, (xe - x - 12)) * Math.min(1, Math.max(0, nt.bp === undefined ? (nt.br ? 0.5 : 0) : nt.bp));   // 벤딩 화살표 위치(bp, 길이)를 끌어서 조절 (릴리즈면 꼭대기 위치)
            svg.append(el('path', { class: 'ln', d: `M${x} ${y + 3} q${px - x} 0 ${px - x} -10`, fill: 'none', 'stroke-width': 1.3 }));
            svg.append(el('path', { class: 'dot', d: `M${px} ${y - 11} l-3 5 l6 0 z` }));
            svg.append(el('text', { x: px, y: y - 15, 'text-anchor': 'middle', 'font-size': 9, 'font-weight': 700 }, lab));
            if (nt.br) {   // 릴리즈: 꼭대기에서 다음 음으로 내려오는 화살표
              svg.append(el('path', { class: 'ln', d: `M${px + 2} ${y - 12} C${px + 2 + (xe - px) * 0.45} ${y - 19} ${xe} ${y - 22} ${xe} ${y - 5}`, fill: 'none', 'stroke-width': 1.3 }));
              svg.append(el('path', { class: 'dot', d: `M${xe} ${y - 2} l-3 -5 l6 0 z` }));
            }
            bends.push({ t: it.t, s: nt.str, px, py: y - 15, x0: x + 9, x1: xe - 3, rel: !!nt.br });
          } else if (nt.t === '~') {
            let d = `M${it.x + 7} ${y}`; for (let q = 0; q < 4; q++) d += ` q2.5 ${q % 2 ? 3 : -3} 5 0`;
            svg.append(el('path', { class: 'ln', d, fill: 'none', 'stroke-width': 1.2 }));
          }
        }));
        const pmi = items.filter((it) => it.s.pm);
        if (pmi.length) {
          const on = items.map((it, q) => (it.notes.length ? q : -1)).filter((q) => q >= 0), firstOn = on[0], lastOnI = on[on.length - 1];
          const contPrev = b > 0 && edgePm(bars[b - 1], true) && edgePm(bar, false), contNext = b < bars.length - 1 && edgePm(bar, true) && edgePm(bars[b + 1], false);
          let k = 0;
          while (k < items.length) {
            if (!items[k].s.pm) { k++; continue; }
            let j = k; while (j + 1 < items.length && items[j + 1].s.pm) j++;
            const cp = contPrev && k <= firstOn, cn = contNext && j >= lastOnI;   // 이어지는 팜뮤트: P.M. 글자는 첫 마디에만, 점선은 마디선까지 이어서
            const xa = cp ? bx + 8 : Math.max(items[k].x - 6, bx + 16), xb = cn ? bx + barW - 8 : items[j].x + 6;
            if (!cp) svg.append(el('text', { x: xa, y: TOP - 6, 'font-size': 10, 'font-style': 'italic', 'font-weight': 700 }, 'P.M.'));
            svg.append(el('path', { class: 'ln', d: `M${cp ? xa : xa + 26} ${TOP - 9} H${xb}${cn ? '' : ' v5'}`, fill: 'none', 'stroke-width': 1, 'stroke-dasharray': '3 2' }));
            k = j + 1;
          }
        }
      }
      if (items.some((it) => it.s.vib)) {   // 비브라토 구간: 음 위에 구불구불한 선
        let k = 0; while (k < items.length) {
          if (!items[k].s.vib) { k++; continue; } let j = k; while (j + 1 < items.length && items[j + 1].s.vib) j++;
          const xa = Math.max(items[k].x - 6, bx + 8), xb = Math.min(items[j].x + 14, bx + barW - 6); const vy = items.some((it) => it.s.pm) ? TOP - 17 : TOP - 9; let d = `M${xa} ${vy}`; const wv = 5; for (let q = 0, x = xa; x + wv <= xb; q++, x += wv) d += ` q${wv / 2} ${q % 2 ? 3 : -3} ${wv} 0`;
          svg.append(el('path', { class: 'ln', d, fill: 'none', 'stroke-width': 1.2 })); k = j + 1;
        }
      }
      const BY = notab ? LY - 17 : S0 + 15, YH = LY + 11;
      for (const it of items) { // 2분음표 이상: 숫자를 타원으로 묶음 / 롤 코드: 물결 화살표
        if (!it.notes.length || LO) continue;
        const ys = it.notes.map((n) => sy(n.str)), y1 = notab ? LY - 9 : Math.min(...ys) - 6, y2 = notab ? LY + 11 : Math.max(...ys) + 6;
        if ((it.s.du||it.s.u) >= 8 && !notab) svg.append(el('rect', { class: 'ln', x: it.x - 9, y: y1 - 1, width: 18, height: y2 - y1 + 2, rx: 9, ry: 9, fill: 'none', 'stroke-width': 1.1 }));
        if (!(it.s.k === 'l' || it.s.roll) || it.notes.length < 2) continue;
        const ax = it.x - ((it.s.du||it.s.u) >= 8 ? 15 : 11), up = (it.s.k === 'l' ? it.s.dir : it.s.roll) === 'U';
        const n = Math.max(1, Math.round((y2 - y1) / 6)), seg = (y2 - y1) / n; let d = `M${ax} ${y1}`;
        for (let q = 0; q < n; q++) d += ` q${q % 2 ? -2.6 : 2.6} ${seg / 2} 0 ${seg}`;
        svg.append(el('path', { class: 'ln', d, fill: 'none', 'stroke-width': 1.2 }));
        svg.append(el('path', { class: 'dot', d: up ? `M${ax} ${y1 - 3} l-3.6 6.5 l7.2 0 z` : `M${ax} ${y2 + 3} l-3.6 -6.5 l7.2 0 z` }));
      }
      for (const it of items) {
        const u = (it.s.du||it.s.u);
        if (LO) continue;
        if (!it.notes.length) {
          if (it.s.hide) continue;
          const x = it.x, cy = notab ? LY : S0 + 14;
          if (u >= 16) { svg.append(el('line', { class: 'ln', x1: x - 7, x2: x + 7, y1: cy - 3, y2: cy - 3, 'stroke-width': 1.1 })); svg.append(el('rect', { class: 'dot', x: x - 5, y: cy - 3, width: 10, height: 4.5 })); }   // 온쉼표
          else if (u >= 8) { svg.append(el('line', { class: 'ln', x1: x - 7, x2: x + 7, y1: cy + 3, y2: cy + 3, 'stroke-width': 1.1 })); svg.append(el('rect', { class: 'dot', x: x - 5, y: cy - 1.5, width: 10, height: 4.5 })); }   // 2분쉼표
          else if (u >= 4) svg.append(el('path', { class: 'ln', d: `M${x + 2} ${cy - 10} L${x - 2} ${cy - 2} L${x + 2} ${cy} L${x - 2} ${cy + 10}`, fill: 'none', 'stroke-width': 1.7 }));   // 4분쉼표
          else {   // 8분·16분쉼표
            const n = u >= 2 ? 1 : 2;
            svg.append(el('path', { class: 'ln', d: `M${x + 3} ${cy - 8} L${x - 2} ${cy + 9}`, fill: 'none', 'stroke-width': 1.5 }));
            for (let q = 0; q < n; q++) svg.append(el('circle', { class: 'dot', cx: x - 1 - q * 1.6, cy: cy - 5 + q * 5, r: 2 }));
          }
          if ([3, 6, 12].includes(u)) svg.append(el('circle', { class: 'dot', cx: x + 8, cy: cy - 2, r: 1.6 }));
          continue;
        }
        if (notab) {
          const hollow = u >= 8;
          if (u === 16) svg.append(el('ellipse', { class: 'ln', cx: it.x, cy: YH - 1, rx: 5.5, ry: 3.6, fill: 'none', 'stroke-width': 1.6 }));
          else {
            svg.append(el('path', { class: hollow ? 'ln' : 'dot', d: `M${it.x - 6} ${YH + 4} L${it.x - 1.5} ${YH + 4} L${it.x + 5} ${YH - 4} L${it.x + .5} ${YH - 4} z`, fill: hollow ? 'none' : undefined, 'stroke-width': hollow ? 1.2 : 0 }));
            svg.append(el('line', { class: 'ln', x1: it.x + 4.3, x2: it.x + 4.3, y1: BY, y2: YH - 3, 'stroke-width': 1.4 }));
          }
          if ([3, 6, 12].includes(u)) svg.append(el('circle', { class: 'dot', cx: it.x + 10, cy: YH, r: 1.8 }));
          continue;
        }
        if (u === 16) svg.append(el('circle', { class: 'ln', cx: it.x, cy: S0 + 10, r: 4.5, fill: 'none', 'stroke-width': 1.6 }));
        else svg.append(el('line', { class: 'ln', x1: it.x, x2: it.x, y1: S0, y2: BY, 'stroke-width': 1.5 }));
        if ([3, 6, 12].includes(u)) svg.append(el('circle', { class: 'dot', cx: it.x + 9, cy: BY - 4, r: 1.8 }));
        if (it.s.k === 's' && !notab) svg.append(el('text', { x: it.x, y: BY + 17, 'text-anchor': 'middle', 'font-size': 15 }, it.s.dir === 'U' ? '↑' : '↓'));
      }
      const SX = notab ? 4.3 : 0;
      const small = (it) => !LO && it.notes.length && (it.s.du||it.s.u) <= 3;
      let i = 0;
      while (i < items.length) {
        const it = items[i];
        if (!small(it)) { i++; continue; }
        const beat = Math.floor(it.t / t.beat); const grp = [it];
        let j = i + 1;
        while (j < items.length && small(items[j]) && Math.floor(items[j].t / t.beat) === beat) grp.push(items[j++]);
        if (grp.length >= 2) {
          svg.append(el('rect', { class: 'dot', x: grp[0].x - .75 + SX, y: notab ? BY : BY - 3, width: grp[grp.length - 1].x - grp[0].x + 1.5, height: 3.2 }));
          grp.forEach((g, k) => {
            if ((g.s.du||g.s.u) !== 1) return;
            const nx = grp[k + 1], pv = grp[k - 1];
            if (nx && (nx.s.du||nx.s.u) === 1) svg.append(el('rect', { class: 'dot', x: g.x - .75 + SX, y: notab ? BY + 5 : BY - 8, width: nx.x - g.x + 1.5, height: 3 }));
            else if (!(pv && (pv.s.du||pv.s.u) === 1)) { const dir = pv ? -1 : 1; svg.append(el('rect', { class: 'dot', x: (dir > 0 ? g.x : g.x - 6) + SX, y: notab ? BY + 5 : BY - 8, width: 6, height: 3 })); }
          });
        } else {
          const flags = (it.s.du||it.s.u) === 1 ? 2 : 1;
          for (let f = 0; f < flags; f++) svg.append(el('path', { class: 'ln', d: notab ? `M${it.x + SX} ${BY + f * 6} q8 4 5 12` : `M${it.x} ${BY - f * 6} q8 4 5 12`, fill: 'none', 'stroke-width': 1.6 }));
        }
        i = j;
      }
      const gb = { no: bar.no, slots: [], x0: bx - 8, w0: barW, steps: [], cz, ts: p.ts, showTS: !!bar.showTS, tx0: px(0), tw: UX * scl[b], n: t.len, sy5: sy(NS - 1), ns: NS, lh, bends }; geo.push(gb);
      svg.append(el('rect', { class: 'bnoanc', 'data-bno': bar.no, x: bx - 8, y: 0, width: 2, height: 2, fill: 'none', 'pointer-events': 'none' }));
      items.forEach((it, k) => gb.steps.push({ k, x: it.x }));
      const onset = new Set(items.filter((it) => !(it.s.k === 'r' || (it.s.k === 'n' && !it.s.rows.length))).map((it) => it.t));
      for (let tt = 0; tt < t.len; tt++) {
        gb.slots.push({ t: tt, x: px(tt), w: UX * scl[b], note: onset.has(tt) });
        const w = bar.ly && bar.ly[tt];
        if (w && !edit && !G.hideLy) svg.append(el('text', { x: px(tt), y: lyY, 'font-size': (notab ? LYF : LYT) * LYS, 'text-anchor': 'middle', class: 'lyr' }, w));
      }
      bx += barW;
    });
    let Hf = H;
    if (dia && window.GS.diagram) {
      const made = dpts.filter((d) => d.f && d.f.frets && d.f.frets.some((v) => v !== null && v !== undefined)).map((d) => { const s = window.GS.diagram(d.f, ''); const [, , vw, vh] = s.getAttribute('viewBox').split(' ').map(Number); const dw = 115; s.removeAttribute('class'); s.setAttribute('width', dw); s.setAttribute('height', dw * vh / vw); s.setAttribute("x", d.x - 12); return { s, dh: dw * vh / vw }; });
      if (made.length) {
        const DH = Math.max(...made.map((m) => m.dh)) + 4, g = el('g', { transform: `translate(0 ${DH})` });
        while (svg.firstChild) g.append(svg.firstChild);
        svg.append(g); made.forEach((m) => { m.s.setAttribute('y', 2); svg.append(m.s); });
        Hf = H + DH; svg.setAttribute('viewBox', `0 0 ${W} ${Hf}`);
      }
    }
    svg._geo = { W, H: Hf, TOP, bars: geo };
    return svg;
  }
  // '코드·가사만' 보기: 한 줄 4마디(마디 폭 동일). 가사가 겹치면 글자를 줄이고, 너무 작아지면 한 줄 마디 수를 줄임
  function lyricSystems(bars0, maxW, dia, mode, edit) {
    const MAXF = 12, MINF = 10.5, bars = bars0.map((b) => ({ ...b, showTS: mode === 2 ? false : b.showTS })), out = [];
    const fits = (grp, fs) => { LYS = fs / 13; const wb = (maxW - LM - 2) / grp.length; return grp.every((b, j) => TS[b.p.ts].len * UX * barScale(b) + 26 + (b.showTS && j > 0 ? TSX : 0) <= wb + 0.5); };
    for (let i = 0; i < bars.length;) {
      let pick = null;
      let lim = Math.min(4, bars.length - i); if (G.pbk) for (let k = i + 1; k < i + lim; k++) if (G.pbk.has(k)) { lim = k - i; break; }
      for (let n = lim; n >= 1 && !pick; n--) {
        const grp = bars.slice(i, i + n);
        for (let fs = MAXF; fs >= MINF - 0.01; fs -= 0.5) if (fits(grp, fs)) { pick = { n, fs }; break; }
      }
      if (!pick) pick = { n: 1, fs: MINF };
      const grp = bars.slice(i, i + pick.n).map((b) => ({ ...b })); grp[grp.length - 1].last = false; i += pick.n;
      out.push({ grp, fs: pick.fs });
    }
    if (out.length) out[out.length - 1].grp[out[out.length - 1].grp.length - 1].last = true;
    return out.map((o, k) => { const svg = drawSystem(o.grp, k === 0, !!edit, dia, mode, maxW, o.fs); svg.style.width = '100%'; return svg; });
  }
  function tabSVG(p, chords) {
    return drawSystem(chords.map((ch, i) => ({ p, ch, no: i + 1, showTS: i === 0, last: i === chords.length - 1 })), true);
  }
  // 곡 전체: 한 줄 폭을 넘으면 다음 줄로
  function systems(bars, maxW = 1180, perLine = 4, edit = false, dia = false, fit = 1.3, notab = false) {
    LYS = notab === 2 ? 12 / 13 : 1;
    if (notab !== false) return lyricSystems(bars, maxW, dia, notab, edit);
    const out = []; let cur = [], w = LM;
    const flush = () => { if (cur.length) { cur[cur.length - 1].last = false; out.push(cur); cur = []; w = LM; } };
    bars.forEach((b) => {
      const bw = barWidth(b.p, b.showTS, cur.length === 0, barScale(b));
      if (cur.length && G.pbk && G.pbk.has(b.no - 1)) flush();
      if (cur.length && (G.forceBreaks ? cur.length >= (G.forceBreaks[out.length] || perLine) : (cur.length >= perLine || w + bw > maxW * fit))) flush();
      cur.push({ ...b }); w += bw;
    });
    if (cur.length) { cur[cur.length - 1].last = true; out.push(cur); }
    return out.map((sys, k) => { const svg = drawSystem(sys, k === 0, edit, dia, notab, notab === 2 ? maxW : 0); const vw = Number(svg.getAttribute('viewBox').split(' ')[2]); svg.style.width = notab === 2 ? '100%' : (sys.length >= perLine && vw >= maxW * 0.6 ? 100 : Math.min(100, (vw / maxW) * 100)) + '%'; return svg; });
  }

  /* ---------- 화면: 탭 전환 ---------- */
  const show = (p) => {
    if (G.closeEd) G.closeEd();
    if (p !== 'pats' && typeof pstop === 'function' && pplaying) pstop();
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.p === (p === 'sview' && G.fromSet && G.fromSet() ? 'setlist' : p === 'songs' || p === 'sview' ? 'slist' : p)));
    ['chords', 'pats', 'songs', 'slist', 'setlist', 'sview'].forEach((k) => { const m = $('#p-' + k); if (m) m.hidden = p !== k; });
    $('#state').textContent = p === 'pats' ? (cur.id ? '저장된 주법 수정 중' : '새 주법') : '';
    if (p === 'pats') { fillChords(); draw(); }
    if (p === 'slist') { G.fromSong = null; if (G.onList) G.onList(); }
    if (p === 'setlist') { G.fromSong = null; if (G.onSetlist) G.onSetlist(); }
    if (p === 'sview') { G.fromSong = null; if (G.onView) G.onView(); }
    if (p === 'songs') { G.fromSong = null; if (G.onSongs) G.onSongs(); }
    const sb = $('#srcbar');
    sb.hidden = !(G.fromSong && (p === 'chords' || p === 'pats'));
    if (!sb.hidden) {
      const fs = G.fromSong, tt = `♪ “${fs.title || '새 곡'}”`;
      $('#srctxt').textContent = fs.newPat ? `${tt} — 이 곡의 주법을 만드는 중 · 저장하면 이 곡에만 추가돼요` : fs.patId ? `${tt} — 주법을 고치는 중 · 저장하면 곡으로 돌아가요` : fs.slot ? `${tt} — “${fs.name}” 코드폼을 만드는 중 · 저장하면 이 곡의 “${fs.name}”에 자동으로 연결돼요` : fs.formId ? `${tt} — 코드폼을 고치는 중 · 끝나면 곡으로 돌아가세요` : `${tt} 곡에서 만드는 중 — 저장하면 코드폼 더미에도 쌓여요`;
    }
    try { localStorage.setItem('gs.tab', p); } catch (e) {}
  };
  document.querySelectorAll('#tabs button').forEach((b) => (b.onclick = () => show(b.dataset.p)));
  G.go = (page, song) => { G.fromSong = song || null; show(page); if (page === 'chords' && song && song.slot && G.startNew) G.startNew(song.name); if (page === 'chords' && song && song.formId && G.edit) G.edit(song.formId); if (page === 'pats' && song && song.newPat) G.startNewPat(); if (page === 'pats' && song && song.patId) G.editPat(song.patId); };
  $('#srcback').onclick = () => show('songs');

  /* ---------- 주법 편집 ---------- */
  $('#pts').replaceChildren(...Object.keys(TS).filter((k) => !/^pk/.test(k)).map((k) => { const o = document.createElement('option'); o.value = k; o.textContent = k + ' 박자'; return o; }));
  function fillChords() {
    const keep = $('#pchord').value;
    const list = [EXAMPLE, ...G.getChords()];
    $('#pchord').replaceChildren(...list.map((c, i) => { const o = document.createElement('option'); o.value = i; o.textContent = c.name || '(이름 없음)'; return o; }));
    if (keep && list[keep]) $('#pchord').value = keep;
  }
  const chosen = () => [EXAMPLE, ...G.getChords()][Number($('#pchord').value) || 0] || EXAMPLE;

  function draw() {
    const g = $('#pgrid'); g.replaceChildren();
    const tr = () => document.createElement('tr');
    const td = (txt, cls, fn) => { const c = document.createElement('td'); if (txt instanceof Node) c.append(txt); else c.textContent = txt; if (cls) c.className = cls; if (fn) c.onclick = fn; return c; };
    const r0 = tr(); r0.append(td('길이', 'nm lead'));
    const N = cur.steps.length; msel = new Set([...msel].filter((i) => i < N));
    const isPicked = (i) => (multi ? msel.has(i) || (!msel.size && i === sel) : i === sel);
    const picked = () => cur.steps.map((_, i) => i).filter(isPicked);
    const hdrs = [];
    cur.steps.forEach((s, i) => { const c = td(durIcon(s.u, s.k === 'r'), 'hd' + (isPicked(i) ? ' sel' : '')); c.onclick = null; c.title = '눌러서 선택 · 끌어서 순서 바꾸기'; hdrs.push(c); r0.append(c);
      c.onpointerdown = (e) => {
        if (e.button > 0) return; e.preventDefault(); c.setPointerCapture(e.pointerId);
        if (e.metaKey || e.ctrlKey || e.shiftKey) {   // ⌘/Ctrl 클릭: 하나씩 추가·해제 · Shift 클릭: 범위 선택
          if (!multi || !msel.size) { msel = new Set(multi ? [] : [sel]); } multi = true;
          if (e.shiftKey && !(e.metaKey || e.ctrlKey)) { const a = Math.min(sel, i), z = Math.max(sel, i); msel = new Set(); for (let k = a; k <= z; k++) msel.add(k); }
          else { if (msel.has(i)) msel.delete(i); else msel.add(i); sel = i; }
          if (!msel.size) msel.add(i); draw(); return;
        }
        const x0 = e.clientX; let moved = false, ins = -1;
        const grp = () => (isPicked(i) ? picked() : [i]);
        const calc = (x) => { let t = 0; hdrs.forEach((h, k) => { const r = h.getBoundingClientRect(); if (x > r.left + r.width / 2) t = k + 1; }); return t; };
        c.onpointermove = (ev) => {
          const dx = ev.clientX - x0; if (!moved && Math.abs(dx) < 8) return; moved = true;
          c.style.transform = `translateX(${dx}px)`; c.style.zIndex = 3; c.style.opacity = '.75';
          ins = calc(ev.clientX); hdrs.forEach((h, k) => { h.classList.toggle('dropL', k === ins && ins < N); h.classList.toggle('dropR', ins === N && k === N - 1); });
        };
        c.onpointerup = () => {
          c.onpointermove = c.onpointerup = null;
          if (!moved) { if (multi) { if (!msel.size) msel.add(sel); if (msel.has(i)) msel.delete(i); else msel.add(i); if (msel.size) sel = [...msel][msel.size - 1]; } else sel = i; draw(); return; }
          const gi = grp(), set = new Set(gi), items = gi.map((k) => cur.steps[k]);
          const before = gi.filter((k) => k < ins).length, rest = cur.steps.filter((_, k) => !set.has(k));
          const pos = ins - before; rest.splice(pos, 0, ...items); cur.steps = rest;
          sel = pos; if (multi) msel = new Set(items.map((_, k) => pos + k)); draw();
        };
        c.onpointercancel = () => { c.onpointermove = c.onpointerup = null; draw(); };
      };
    });
    g.append(r0);
    const r1 = tr(); r1.append(td('스트럼', 'nm'));
    cur.steps.forEach((s) => r1.append(td(s.k === 's' ? (s.dir === 'U' ? '↑' : '↓') : '', s.k === 's' ? 'on' : '', () => {
      if (s.k !== 's') { s.k = 's'; s.dir = 'D'; s.rows = []; delete s.roll; } else if (s.dir === 'D') s.dir = 'U'; else { s.k = 'n'; delete s.dir; }
      draw();
    })));
    g.append(r1);
    const rr = tr(); rr.append(td('롤 코드', 'nm'));
    cur.steps.forEach((s) => rr.append(td(s.k === 'l' ? (s.dir === 'U' ? '↑' : '↓') : '', s.k === 'l' ? 'on' : '', () => {
      if (s.k !== 'l') { s.k = 'l'; s.dir = 'U'; s.rows = []; delete s.roll; } else if (s.dir === 'U') s.dir = 'D'; else { s.k = 'n'; delete s.dir; }
      draw();
    })));
    g.append(rr);
    ROWS.forEach((nm, r) => {
      const row = tr(); row.append(td(nm, 'nm'));
      cur.steps.forEach((s) => {
        const on = s.k === 'n' && s.rows.includes(r);
        row.append(td(on ? '●' : '', (on ? 'on' : '') + (s.k !== 'n' ? ' dis' : ''), () => {
          if (s.k !== 'n') { s.k = 'n'; delete s.dir; s.rows = []; }
          s.rows = s.rows.includes(r) ? s.rows.filter((x) => x !== r) : [...s.rows, r].sort();
          draw();
        }));
      });
      g.append(row);
    });
    { let acc = 0; const bt = TS[cur.ts].beat || 4; const starts = cur.steps.map((st) => { const b = acc % bt === 0; acc += st.u; return b; });
      [...g.rows].forEach((r, ri) => { if (ri === 3) r.classList.add('rsep'); [...r.cells].slice(1).forEach((c, i) => { c.dataset.col = i; if (starts[i] && i > 0) c.classList.add('bs'); if (isPicked(i)) c.classList.add('csel'); }); }); }
    const s = cur.steps[sel];
    const btn = (txt, fn, cls = '', title = '') => { const b = document.createElement('button'); if (txt instanceof Node) { b.append(txt); b.classList.add('ico'); } else b.textContent = txt; if (cls) b.classList.add(...cls.split(' ')); if (title) { b.title = title; b.setAttribute('aria-label', title); } b.onclick = fn; return b; };
    const lab = document.createElement('span'); lab.className = 'hint'; lab.textContent = `${sel + 1}번째 칸 길이`;
    const pk = picked(), many = multi && pk.length > 1;
    if (many) lab.textContent = `${pk.length}칸 선택됨 · 길이`;
    const setU = (u) => pk.forEach((k) => { cur.steps[k].u = u; });
    $('#pctl').replaceChildren(lab, ...DURS.map((u) => btn(durIcon(u), () => { setU(u); draw(); }, s.u === u && s.k !== 'r' ? 'on' : '', DUR[u])),
      btn(durIcon(4, true),  () => { pk.forEach((k) => { const t = cur.steps[k]; t.k = s.k === 'r' ? 'n' : 'r'; delete t.dir; delete t.roll; t.rows = []; }); draw(); }, s.k === 'r' ? 'on' : '', '쉼표'),
      btn('＋ 칸 추가', () => { cur.steps.splice(pk[pk.length - 1] + 1, 0, n(s.u, [])); sel = pk[pk.length - 1] + 1; msel = new Set([sel]); draw(); }),
      btn(many ? `⧉ ${pk.length}칸 복제` : '⧉ 복제', () => { const cp = pk.map((k) => clone(cur.steps[k])); const at = pk[pk.length - 1] + 1; cur.steps.splice(at, 0, ...cp); sel = at; if (multi) msel = new Set(cp.map((_, k) => at + k)); draw(); }),
      btn(many ? `${pk.length}칸 삭제` : '칸 삭제', () => { if (cur.steps.length - pk.length < 1) { G.toast('칸이 최소 1개는 있어야 해요'); return; } const ps = new Set(pk); cur.steps = cur.steps.filter((_, k) => !ps.has(k)); sel = Math.min(pk[0], cur.steps.length - 1); msel = new Set(); draw(); }),
      btn('☑ 여러 칸 선택', () => { multi = !multi; msel = multi ? new Set([sel]) : new Set(); draw(); }, multi ? 'on' : '', '여러 칸을 눌러 함께 복사·삭제'),
      ...(multi ? [btn('전체 선택', () => { msel = new Set(cur.steps.map((_, k) => k)); draw(); })] : []));
    const hintEl = $('#phint2') || (() => { const h = document.createElement('div'); h.id = 'phint2'; h.className = 'hint'; h.style.cssText = 'text-align:center;margin-top:6px'; $('#pctl').after(h); return h; })();
    hintEl.textContent = multi ? '⌘/Ctrl+클릭으로 추가 선택 · Shift+클릭은 범위 · 빈 곳을 끌면 영역 선택 · ⌘C/⌘V 복사·붙여넣기 · Delete 삭제' : '“길이” 칸을 끌면 순서 변경 · ⌘/Ctrl+클릭으로 여러 칸 선택 · 빈 곳을 끌면 영역 선택 · Delete 삭제';
    const sum = patLen(cur), len = TS[cur.ts].len;
    $('#psum').textContent = `길이 합계 ${sum} / ${len}` + (sum === len ? ' ✓ 마디에 딱 맞아요' : sum < len ? ` — ${len - sum}만큼 부족해요 (쉼표로 채우거나 칸을 늘려 주세요)` : ` — ${sum - len}만큼 넘쳐요`);
    $('#psum').style.color = sum === len ? '' : 'var(--danger)';
    $('#pname').value === cur.name || document.activeElement === $('#pname') || ($('#pname').value = cur.name);
    $('#pts').value = cur.ts;
    $('#pprev').replaceChildren(tabSVG(cur, [chosen()]));
  }

  /* ---------- 만든 리듬 들어보기 ---------- */
  const OPEN = [40, 45, 50, 55, 59, 64];
  let pbpm = 100, ploop = false, pplaying = false, praf = 0;
  const unitSec = () => 60 / pbpm / 4;
  function patData(loops) {
    const f = chosen(), u = unitSec(), evs = []; let t = 0;
    const len = TS[cur.ts].len, bt = TS[cur.ts].beat || 4;
    for (let L = 0; L < loops; L++) {
      cur.steps.forEach((st) => {
        const ns = stepNotes(st, f).filter((x) => typeof x.fret === 'number').sort((a, b) => a.str - b.str);
        const strum = st.k === 's' || st.k === 'l';
        const order = st.k === 's' && st.dir === 'U' || st.k === 'l' && st.dir === 'D' ? ns.slice().reverse() : ns;
        order.forEach((x, k) => evs.push({ t: t + (strum ? k * (st.k === 'l' ? 0.045 : 0.016) : 0), m: OPEN[x.str] + x.fret, d: st.u * u, k: 'g', p: 'pat', tn: G.tone, strum }));
        t += st.u * u;
      });
    }
    const beats = []; for (let k = 0; k * bt * u < loops * len * u - 1e-6; k++) beats.push({ t: k * bt * u, acc: (k * bt) % len === 0 });
    return { evs, bars: Array.from({ length: loops }, (_, i) => i * len * u), beats, total: loops * len * u };
  }
  function markPlaying() {
    cancelAnimationFrame(praf);
    const step = () => {
      document.querySelectorAll('#pgrid .playing').forEach((e) => e.classList.remove('playing'));
      if (!pplaying || !G.player || !G.player.isPlaying()) return;
      const p = G.player.pos(); if (p !== null) { const q = (p / unitSec()) % patLen(cur); let acc = 0, col = 0; for (let i = 0; i < cur.steps.length; i++) { if (q >= acc) col = i; acc += cur.steps[i].u; } document.querySelectorAll(`#pgrid [data-col="${col}"]`).forEach((e) => e.classList.add('playing')); }
      praf = requestAnimationFrame(step);
    };
    praf = requestAnimationFrame(step);
  }
  function pstop() { pplaying = false; if (G.player) G.player.stop(); cancelAnimationFrame(praf); document.querySelectorAll('#pgrid .playing').forEach((e) => e.classList.remove('playing')); const b = $('#pplay'); if (b) b.textContent = '▶ 들어보기'; }
  function pstart() {
    if (!G.player) return G.toast('재생 기능을 불러오지 못했어요');
    pplaying = true; $('#pplay').textContent = '■ 멈추기';
    G.player.play(patData(ploop ? 8 : 2), { from: 0, rate: 1, metro: true, count: 0, onEnd: () => { if (pplaying && ploop) pstart(); else pstop(); } });
    markPlaying();
  }
  (function mountPlay() {
    const bar = document.createElement('div'); bar.id = 'pbar'; bar.className = 'row';
    bar.innerHTML = '<button id="pplay" class="primary big">▶ 들어보기</button><label class="pf">빠르기 <input id="pbpm" type="number" min="40" max="220" value="100"> BPM</label><label class="pf"><input id="ploop" type="checkbox"> 계속 반복</label><span class="hint">아래 “미리보기 코드”로 소리가 납니다</span>';
    $('#pgrid').parentNode.before(bar);
    $('#pplay').onclick = () => (pplaying ? pstop() : pstart());
    $('#pbpm').onchange = (e) => { pbpm = Math.max(40, Math.min(220, Number(e.target.value) || 100)); e.target.value = pbpm; if (pplaying) { pstop(); pstart(); } };
    $('#ploop').onchange = (e) => { ploop = e.target.checked; };
  })();

  /* ---------- 마우스로 끌어서 여러 칸 선택 · 단축키 ---------- */
  (function mountSel() {
    const wrap = document.querySelector('#p-pats .gridwrap'); wrap.style.position = 'relative';
    wrap.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      const t = e.target.closest('td'); const mod = e.shiftKey || e.metaKey || e.ctrlKey;
      if (t && !t.classList.contains('nm') && !mod) return;   // 일반 칸·길이 칸은 기존 동작(점 찍기·순서 끌기)
      if (t && t.classList.contains('hd') && mod) return;
      e.preventDefault(); wrap.setPointerCapture(e.pointerId);
      const x0 = e.clientX, y0 = e.clientY; let moved = false; const box = document.createElement('div'); box.className = 'mbox'; document.body.append(box);
      const base = mod && multi ? new Set(msel) : new Set();
      const calc = (x1, x2) => { const o = new Set(base); document.querySelectorAll('#pgrid tr:first-child td.hd').forEach((h, k) => { const r = h.getBoundingClientRect(); if (r.right >= x1 && r.left <= x2) o.add(k); }); return o; };
      wrap.onpointermove = (ev) => {
        if (!moved && Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) < 6) return; moved = true;
        const l = Math.min(x0, ev.clientX), tp = Math.min(y0, ev.clientY), w = Math.abs(ev.clientX - x0), h = Math.abs(ev.clientY - y0);
        Object.assign(box.style, { left: l + 'px', top: tp + 'px', width: w + 'px', height: h + 'px' });
        const o = calc(l, l + w); document.querySelectorAll('#pgrid [data-col]').forEach((c) => c.classList.toggle('csel', o.has(Number(c.dataset.col))));
      };
      wrap.onpointerup = (ev) => {
        wrap.onpointermove = wrap.onpointerup = null; box.remove();
        if (moved) { const l = Math.min(x0, ev.clientX); const o = calc(l, l + Math.abs(ev.clientX - x0)); if (o.size) { multi = true; msel = o; sel = [...o][o.size - 1]; } }
        else if (!mod) { multi = false; msel = new Set(); }
        draw();
      };
    });
    let clip = null;
    document.addEventListener('keydown', (e) => {
      if ($('#p-pats').hidden || /^(INPUT|SELECT|TEXTAREA)$/.test((document.activeElement || {}).tagName)) return;
      const cmd = e.metaKey || e.ctrlKey, pk = multi && msel.size ? [...msel].sort((a, b) => a - b) : [sel];
      if (cmd && e.key.toLowerCase() === 'a') { e.preventDefault(); multi = true; msel = new Set(cur.steps.map((_, k) => k)); draw(); }
      else if (cmd && e.key.toLowerCase() === 'c') { e.preventDefault(); clip = pk.map((k) => clone(cur.steps[k])); G.toast(`${clip.length}칸 복사했어요`); }
      else if (cmd && e.key.toLowerCase() === 'v' && clip) { e.preventDefault(); const at = pk[pk.length - 1] + 1; cur.steps.splice(at, 0, ...clip.map(clone)); sel = at; if (multi) msel = new Set(clip.map((_, k) => at + k)); draw(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && cur.steps.length - pk.length >= 1) { e.preventDefault(); const ps = new Set(pk); cur.steps = cur.steps.filter((_, k) => !ps.has(k)); sel = Math.min(pk[0], cur.steps.length - 1); msel = new Set(); draw(); }
    });
  })();
  $('#pname').addEventListener('input', (e) => { cur.name = e.target.value; });
  $('#pts').onchange = (e) => { cur.ts = e.target.value; draw(); };
  $('#pchord').onchange = draw;
  function save(asNew) {
    const name = cur.name.trim();
    if (!name) return G.toast('주법 이름을 입력해 주세요');
    if (patLen(cur) !== TS[cur.ts].len) return G.toast('칸 길이 합계를 마디 길이와 맞춰 주세요');
    if (!cur.steps.some((s) => s.k === 's' || s.k === 'l' || s.rows.length)) return G.toast('칠 줄, 스트럼, 롤 코드를 하나 이상 찍어 주세요');
    const fs = G.fromSong;
    if (!fs || !fs.id) return G.toast('곡 안에서만 주법을 만들 수 있어요');
    const rec = clone({ ...cur, name });
    if (asNew || !rec.id) rec.id = uid();
    G.savePat(fs.id, rec);
    cur = clone(rec); G.toast(`“${name}” 저장했습니다`); G.go('songs');
  }
  $('#psave').onclick = () => save(false);
  $('#psaveNew').onclick = () => save(true);
  $('#pclear').onclick = () => { cur = blank(); sel = 0; $('#pname').value = ''; show('pats'); };
  $('#pdel').onclick = () => {
    if (!cur.id) return G.toast('저장된 주법이 아니에요');
    if (!confirm(`“${cur.name}” 주법을 삭제할까요?`)) return;
    const fs = G.fromSong; const err = fs && G.delPat ? G.delPat(fs.id, cur.id) : '';
    if (err) return G.toast(err);
    cur = blank(); sel = 0; $('#pname').value = ''; G.toast('삭제했습니다'); G.go('songs');
  };
  G.startNewPat = () => { cur = blank(); sel = 0; multi = false; msel = new Set(); $('#pname').value = ''; draw(); };
  G.editPat = (id) => { const q = G.getPat && G.getPat(id); if (q) { cur = clone(q); sel = 0; multi = false; msel = new Set(); $('#pname').value = cur.name; draw(); } };
  window.GS.tabSVG = tabSVG; window.GS.stepNotes = stepNotes; window.GS.systems = systems; window.GS.TS = TS; window.GS.DUR = DUR; window.GS.durIcon = durIcon; window.GS.ROWS = ROWS; window.GS.SEED = SEED;
  let t0 = 'chords'; try { t0 = localStorage.getItem('gs.tab') || 'chords'; } catch (e) {}
  let sid = null, sst = null; try { sid = localStorage.getItem('gs.song'); sst = localStorage.getItem('gs.stab'); } catch (e) {}
  if (['songs', 'sview'].includes(t0) && sid && G.restoreSong && G.restoreSong(sid, t0, sst)) { /* 켜 두었던 곡 화면으로 복원 */ }
  else show(['songs', 'slist', 'sview'].includes(t0) ? 'slist' : t0 === 'pats' ? 'pats' : t0 === 'setlist' ? 'setlist' : 'chords');
})();
