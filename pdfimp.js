// PDF 악보(글자·선이 살아 있는 TAB 악보) → MusicXML 문자열
// 사용: GS.pdfToXml(pdfjsLib, ArrayBuffer, 제목) → { xml, bars, notes, parts }
(() => {
  'use strict';
  const root = typeof window !== 'undefined' ? window : globalThis;
  const G = root.GS || (root.GS = {});

  const OPEN = [64, 59, 55, 50, 45, 40]; // 1번줄(고음 E)부터
  const STEPS = [['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0]];
  const CHORD = /^[A-G][b#♭♯]?(?:maj|min|dim|aug|sus|add|m|M|\+)?[0-9]*(?:sus[24]?|add[0-9]+|b5|#5|\(.*\))?(?:\/[A-G][b#♭♯]?)?$/;
  const SLASH = /^\/[A-G][b#♭♯]?$/;

  async function readPage(pdfjs, doc, no) {
    const page = await doc.getPage(no), vp = page.getViewport({ scale: 1 }), H = vp.height;
    const tc = await page.getTextContent();
    const items = tc.items.filter((i) => i.str !== undefined && i.str !== '').map((i) => ({ s: i.str, x: i.transform[4], y: H - i.transform[5], w: i.width, fs: Math.hypot(i.transform[0], i.transform[1]) || 8 }));
    const ol = await page.getOperatorList(), O = pdfjs.OPS, segs = [];
    let ctm = [1, 0, 0, 1, 0, 0]; const st = [];
    const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
    const T = (x, y) => [ctm[0] * x + ctm[2] * y + ctm[4], H - (ctm[1] * x + ctm[3] * y + ctm[5])];
    for (let k = 0; k < ol.fnArray.length; k++) {
      const fn = ol.fnArray[k], a = ol.argsArray[k];
      if (fn === O.save) st.push(ctm.slice()); else if (fn === O.restore) ctm = st.pop() || ctm; else if (fn === O.transform) ctm = mul(a, ctm);
      else if (fn === O.constructPath) {
        const ops = a[0], co = a[1]; let ci = 0, cx = 0, cy = 0;
        for (const op of ops) {
          if (op === O.moveTo) { cx = co[ci++]; cy = co[ci++]; }
          else if (op === O.lineTo) { const nx = co[ci++], ny = co[ci++], p = T(cx, cy), q = T(nx, ny); segs.push({ x0: p[0], y0: p[1], x1: q[0], y1: q[1] }); cx = nx; cy = ny; }
          else if (op === O.rectangle) { const x = co[ci++], y = co[ci++], w = co[ci++], h = co[ci++], p = T(x, y), q = T(x + w, y + h); segs.push({ r: 1, x0: Math.min(p[0], q[0]), y0: Math.min(p[1], q[1]), x1: Math.max(p[0], q[0]), y1: Math.max(p[1], q[1]) }); }
          else if (op === O.curveTo) ci += 6; else if (op === O.curveTo2 || op === O.curveTo3) ci += 4;
        }
      }
    }
    return { W: vp.width, H, items, segs };
  }

  // 가로선(오선·TAB 줄)과 세로선(마디선) 뽑기
  function lines(segs) {
    const hs = [], vs = [];
    segs.forEach((s) => {
      const w = s.x1 - s.x0, h = Math.abs(s.y1 - s.y0);
      if (s.r) { if (h < 1.4 && w > 6) hs.push({ y: (s.y0 + s.y1) / 2, x0: s.x0, x1: s.x1 }); else if (w < 1.8 && h > 10) vs.push({ x: (s.x0 + s.x1) / 2, y0: s.y0, y1: s.y1 }); }
      else if (h < 0.25 && Math.abs(w) > 6) hs.push({ y: s.y0, x0: Math.min(s.x0, s.x1), x1: Math.max(s.x0, s.x1) });
      else if (Math.abs(w) < 0.25 && h > 10) vs.push({ x: s.x0, y0: Math.min(s.y0, s.y1), y1: Math.max(s.y0, s.y1) });
    });
    // 같은 높이의 조각을 이어 붙이기
    hs.sort((a, b) => a.y - b.y || a.x0 - b.x0);
    const ln = [];
    hs.forEach((s) => {
      const l = ln.find((q) => Math.abs(q.y - s.y) < 0.4 && s.x0 <= q.x1 + 3 && s.x1 >= q.x0 - 3);
      if (l) { l.x0 = Math.min(l.x0, s.x0); l.x1 = Math.max(l.x1, s.x1); } else ln.push({ y: s.y, x0: s.x0, x1: s.x1 });
    });
    return { ln: ln.sort((a, b) => a.y - b.y), vs };
  }

  // 줄 묶음(5줄=오선, 6줄=TAB)
  function staves(ln) {
    const out = []; let g = [];
    const flush = () => { if (g.length >= 4) out.push({ n: g.length, ys: g.map((l) => l.y), top: g[0].y, bot: g[g.length - 1].y, x0: Math.min(...g.map((l) => l.x0)), x1: Math.max(...g.map((l) => l.x1)) }); g = []; };
    ln.forEach((l) => {
      if (!g.length) { g.push(l); return; }
      const last = g[g.length - 1], gap = l.y - last.y, sp = g.length > 1 ? (last.y - g[0].y) / (g.length - 1) : 0;
      const ok = gap > 2.5 && gap < 9 && (!sp || Math.abs(gap - sp) < sp * 0.3) && Math.abs(l.x0 - g[0].x0) < 4 && Math.abs(l.x1 - g[0].x1) < 4;
      if (ok) g.push(l); else { flush(); g.push(l); }
    });
    flush();
    return out;
  }

  const median = (a) => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };

  // 마디 경계 x 목록
  function barXs(st, vs) {
    const xs = [st.x0, st.x1];
    vs.forEach((v) => { const full = v.y0 <= st.top + 2 && v.y1 >= st.bot - 2, own = Math.abs(v.y0 - st.top) < 2.2 && Math.abs(v.y1 - st.bot) < 2.2; if (full && (own || v.y1 - v.y0 > (st.bot - st.top) + 12) || own) xs.push(v.x); });
    xs.sort((a, b) => a - b); const out = [];
    xs.forEach((x) => { if (!out.length || x - out[out.length - 1] > 8) out.push(x); else if (x === st.x1 || Math.abs(x - st.x1) < 2) out[out.length - 1] = x; });
    if (out[out.length - 1] < st.x1 - 8) out.push(st.x1);
    return out;
  }

  function chordFix(s, prev) {
    let t = s.replace(/\s+/g, '').replace(/♭/g, 'b').replace(/♯/g, '#');
    if (SLASH.test(t)) { if (!prev) return null; return prev.replace(/\/.*$/, '') + t; }
    return CHORD.test(t) ? t : null;
  }

  // 한 TAB 줄의 마디별 음 → [{bars:[{x0,x1,on:[{cx, notes:[{s,f}]}]}]}]
  function tabNotes(st, vs, items) {
    const xs = barXs(st, vs), sp = (st.bot - st.top) / (st.n - 1), toks = [];
    items.forEach((it) => {
      if (!/^\d{1,6}$/.test(it.s)) return;
      const cy = it.y - it.fs * 0.36;
      if (cy < st.top - sp * 0.6 || cy > st.bot + sp * 0.6) return;
      let bi = 0, bd = 1e9; st.ys.forEach((y, i) => { const d = Math.abs(y - cy); if (d < bd) { bd = d; bi = i; } });
      if (bd > sp * 0.5) return;
      let parts = [it.s]; if (it.s.length > 2) { parts = []; const pair = it.s.length % 2 === 0 && [...it.s.matchAll(/../g)].every((m) => +m[0] <= 24 && +m[0] >= 10); if (pair) for (let i = 0; i < it.s.length; i += 2) parts.push(it.s.substr(i, 2)); else parts = it.s.split(''); }
      const cw = it.w / it.s.length; let off = 0;
      parts.forEach((p) => { const f = +p; if (f <= 24) toks.push({ cx: it.x + off * cw + (p.length * cw) / 2, s: bi, f }); off += p.length; });
    });
    toks.sort((a, b) => a.cx - b.cx);
    const bars = [];
    for (let i = 0; i + 1 < xs.length; i++) {
      const b = { x0: xs[i], x1: xs[i + 1], on: [] };
      toks.filter((t) => t.cx > b.x0 && t.cx <= b.x1).forEach((t) => {
        const o = b.on.find((q) => Math.abs(q.cx - t.cx) < 2.6);
        if (o) { if (!o.notes.some((n) => n.s === t.s)) o.notes.push({ s: t.s, f: t.f }); } else b.on.push({ cx: t.cx, notes: [{ s: t.s, f: t.f }] });
      });
      b.on.sort((a, c) => a.cx - c.cx); bars.push(b);
    }
    return bars;
  }

  // 마디 안에서 x 위치 → 16분음표 자리 (음표 간격이 박자에 비례한다는 가정, 마디 앞뒤 여백은 음표 1칸)
  function place(b, L, first, medW) {
    const on = b.on; if (!on.length) return [];
    const cands = [1, 2, 4, 8, 16, 32].filter((s) => L % s === 0 || s === 32);
    let x0e = b.x0;
    if (first) { // 음자리표·조표 때문에 시작이 불분명한 첫 마디: 음표 간격에서 거꾸로 계산
      const gs = []; for (let i = 1; i < on.length; i++) { const g = on[i].cx - on[i - 1].cx; if (g > 3) gs.push(g); }
      if (gs.length) {
        const gmin = Math.min(...gs); let bw = null;
        [1, 2, 3, 4].forEach((m) => { const ww = gmin / m; cands.forEach((S) => { const d = Math.abs(Math.log(((S + 1) * ww) / medW)); if (!bw || d < bw.d) bw = { d, S, ww }; }); });
        x0e = b.x1 - (bw.S + 1) * bw.ww;
      } else x0e = on[0].cx - (b.x1 - on[0].cx) / Math.max(1, 1) * 0 - 0; // 음표 1개: 아래에서 첫 자리로 처리
    }
    const W = b.x1 - x0e;
    if (first && on.length === 1 && W >= 0) { /* 음표 하나 */ }
    let best = null;
    for (const S of cands) {
      const w = W / (S + 1); let err = 0;
      on.forEach((o) => { const t = (o.cx - x0e) / w - 1; err = Math.max(err, Math.abs(t - Math.round(t))); });
      const slots = new Set(on.map((o) => Math.round((o.cx - x0e) / w - 1)));
      if (slots.size < on.length) err += 1; // 서로 다른 음이 같은 자리에 겹치면 탈락
      if (!best || err < best.err - 1e-6) best = { S, err, w };
      if (err < 0.22) { best = { S, err, w }; break; }
    }
    const u = L / best.S, seen = new Map();
    on.forEach((o) => { let t = Math.round((o.cx - x0e) / best.w - 1); t = Math.max(0, Math.min(best.S - 1, t)); const p = Math.min(L - 1, Math.round(t * u)); if (!seen.has(p)) seen.set(p, { p, notes: [] }); o.notes.forEach((n) => { const g = seen.get(p); if (!g.notes.some((m) => m.s === n.s)) g.notes.push(n); }); });
    return [...seen.values()].sort((a, b) => a.p - b.p);
  }

  const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  function pitch(str, fret) {
    const m = OPEN[str] + fret, [st, al] = STEPS[m % 12];
    return `<pitch><step>${st}</step>${al ? '<alter>1</alter>' : ''}<octave>${Math.floor(m / 12) - 1}</octave></pitch>`;
  }
  function harmony(name) {
    const m = /^([A-G])([b#]?)(.*)$/.exec(name); if (!m) return '';
    const alter = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
    return `<harmony><root><root-step>${m[1]}</root-step>${alter ? `<root-alter>${alter}</root-alter>` : ''}</root><kind text="${xmlEsc(m[3])}">other</kind></harmony>`;
  }

  async function pdfToXml(pdfjs, buf, title) {
    const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), disableFontFace: true, useSystemFonts: false }).promise;
    const L = 16, partBars = []; let tempo = 0, capo = 0;
    const sysList = [];
    for (let no = 1; no <= doc.numPages; no++) {
      const pg = await readPage(pdfjs, doc, no);
      if (!tempo) pg.items.forEach((it, i) => { if (tempo) return; let m = /^[q♩]?\s*=\s*(\d{2,3})$/.exec(it.s.trim()); if (!m && /^[q♩]?\s*=$/.test(it.s.trim())) { const n = pg.items.slice(i + 1, i + 4).find((q) => q.s.trim()); if (n && /^\d{2,3}$/.test(n.s.trim()) && Math.abs(n.y - it.y) < 3) m = [0, n.s.trim()]; } if (m) tempo = +m[1]; });
      if (!capo) pg.items.forEach((it) => { const m = /^capo\s*(\d{1,2}|[IVX]+)\.?$/i.exec(it.s.trim()); if (m && !capo) capo = /^\d/.test(m[1]) ? +m[1] : ({ I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 })[m[1].toUpperCase()] || 0; });
      const { ln, vs } = lines(pg.segs), all = staves(ln), tabs = all.filter((s) => s.n === 6);
      const used = new Set();
      tabs.forEach((t, i) => {
        if (used.has(i)) return;
        // 같은 왼쪽 세로선으로 이어진 TAB 줄은 한 단(기타 1·2)
        let top = t.top, bot = t.bot;
        vs.forEach((v) => { if (Math.abs(v.x - t.x0) < 4 && v.y0 <= t.top + 2 && v.y1 >= t.bot - 2 && v.y1 - v.y0 > bot - top) { top = Math.min(top, v.y0); bot = Math.max(bot, v.y1); } });
        const grp = []; tabs.forEach((u, j) => { if (!used.has(j) && u.top >= top - 2 && u.bot <= bot + 2) { used.add(j); grp.push(u); } });
        sysList.push({ pg, vs, tabs: grp, std: all.filter((s) => s.n === 5 && s.top >= top - 2 && s.bot <= bot + 2), page: no });
      });
      // 코드 이름이 TAB 위에 있는지 아래에 있는지 가늠
      sysList.filter((s) => s.pg === pg).forEach((s) => {
        const f = s.tabs[0], l = s.tabs[s.tabs.length - 1];
      });
    }
    // 마디 폭 중앙값으로 단의 첫 마디(음자리표 자리) 보정
    const allW = []; const sysBars = sysList.map((s) => { const parts = s.tabs.map((t) => tabNotes(t, s.vs, s.pg.items)); parts[0].forEach((b, i) => { if (i > 0 || parts[0].length === 1) allW.push(b.x1 - b.x0); }); return parts; });
    const medW = median(allW) || 120;
    const chords = [], nparts = Math.max(1, ...sysBars.map((p) => p.length)); for (let i = 0; i < nparts; i++) partBars.push([]);
    let prevChord = null, notes = 0;
    sysList.forEach((s, si) => {
      const parts = sysBars[si], nb = parts[0].length, f = s.tabs[0], l = s.tabs[s.tabs.length - 1];
      for (let bi = 0; bi < nb; bi++) {
        // 코드: 이 마디 안, 해당 높이 띠에 있는 첫 코드 이름
        const b0 = parts[0][bi];
        const top = Math.min(f.top, ...s.std.map((q) => q.top)), cs = s.pg.items.filter((it) => it.x >= b0.x0 - 2 && it.x < b0.x1 && it.y < top - 2 && it.y > top - 26).sort((a, c) => a.x - c.x);
        let nm = null; for (const c of cs) { let raw = c.s; const ac = cs.find((q) => q !== c && /^[♯♭#]$/.test(q.s.trim()) && q.x >= c.x + c.w - 2 && q.x < c.x + c.w + 5 && Math.abs(q.y - c.y) < 6); if (ac && !/[♯♭#]$/.test(raw.trim())) raw = raw.trim() + ac.s.trim(); const t = chordFix(raw, prevChord); if (t) { nm = t; break; } }
        if (nm) prevChord = nm; chords.push(nm);
        parts.forEach((bars, pi) => {
          const b = bars[bi]; if (!b) { partBars[pi].push([]); return; }
          const pl = place(b, L, bi === 0 && b.x1 - b.x0 > medW * 1.15, medW); notes += pl.reduce((n, g) => n + g.notes.length, 0); partBars[pi].push(pl);
        });
      }
      for (let pi = parts.length; pi < nparts; pi++) for (let bi = 0; bi < nb; bi++) partBars[pi].push([]);
    });
    if (!notes) throw new Error('읽을 수 있는 TAB 숫자를 찾지 못했어요');
    const nbar = partBars[0].length;
    let x = `<?xml version="1.0" encoding="UTF-8"?>\n<score-partwise version="3.1"><work><work-title>${xmlEsc(title || '')}</work-title></work><part-list>`;
    for (let p = 0; p < nparts; p++) x += `<score-part id="P${p + 1}"><part-name>Guitar ${p + 1}</part-name></score-part>`;
    x += '</part-list>';
    for (let p = 0; p < nparts; p++) {
      x += `<part id="P${p + 1}">`;
      for (let bi = 0; bi < nbar; bi++) {
        x += `<measure number="${bi + 1}">`;
        if (bi === 0) x += `<attributes><divisions>4</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>${tempo ? `<direction><sound tempo="${tempo}"/></direction>` : ''}`;
        if (p === 0 && chords[bi]) x += harmony(chords[bi]);
        const pl = partBars[p][bi] || []; let pos = 0;
        const rest = (d) => { while (d > 0) { const q = d >= 16 ? 16 : d >= 8 ? 8 : d >= 4 ? 4 : d >= 2 ? 2 : 1; x += `<note><rest/><duration>${q}</duration></note>`; d -= q; } };
        pl.forEach((g, gi) => {
          if (g.p > pos) rest(g.p - pos);
          const end = gi + 1 < pl.length ? pl[gi + 1].p : L, dur = Math.max(1, end - g.p);
          g.notes.sort((a, c) => a.s - c.s).forEach((n, k) => { x += `<note>${k ? '<chord/>' : ''}${pitch(n.s, n.f)}<duration>${dur}</duration><notations><technical><string>${n.s + 1}</string><fret>${n.f}</fret></technical></notations></note>`; });
          pos = end;
        });
        if (!pl.length) rest(L); else if (pos < L) rest(L - pos);
        x += '</measure>';
      }
      x += '</part>';
    }
    x += '</score-partwise>';
    return { xml: x, bars: nbar, notes, parts: nparts, chords: chords.filter(Boolean).length, tempo, capo };
  }

  G.pdfToXml = pdfToXml; G._internals = { readPage, lines, staves, barXs, tabNotes, place };
})();
