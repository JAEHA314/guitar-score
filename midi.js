// MIDI 파일 → 곡 데이터 변환 (멜로디 오선 + 마디별 코드 추정)
(() => {
  'use strict';
  const G = window.GS;
  const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const STEP = [0, 0, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6], SHARP = [0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0], FLAT = { 3: 1, 8: 1, 10: 1 };
  const OK = [16, 12, 8, 6, 4, 3, 2, 1];
  const TPL = [['', [0, 4, 7]], ['m', [0, 3, 7]], ['7', [0, 4, 7, 10]], ['m7', [0, 3, 7, 10]], ['maj7', [0, 4, 7, 11]]];

  function parse(buf) {
    const d = new DataView(buf), u8 = new Uint8Array(buf); let p = 0;
    const str = (n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(u8[p++]); return s; };
    if (str(4) !== 'MThd') throw new Error('MIDI 파일이 아니에요');
    p += 4; const fmt = d.getUint16(p); p += 2; const nt = d.getUint16(p); p += 2; const div = d.getUint16(p); p += 2;
    if (div & 0x8000) throw new Error('지원하지 않는 시간 방식이에요');
    const tracks = [], tempos = [], tsigs = []; void fmt;
    for (let t = 0; t < nt && p < u8.length; t++) {
      if (str(4) !== 'MTrk') throw new Error('트랙을 읽을 수 없어요');
      const len = d.getUint32(p); p += 4; const end = p + len; let tick = 0, run = 0, name = '';
      const notes = [], on = new Map(), prog = {};
      const vl = () => { let v = 0, b; do { b = u8[p++]; v = (v << 7) | (b & 127); } while (b & 128); return v; };
      while (p < end) {
        tick += vl(); let st = u8[p];
        if (st === 0xff) {
          p++; const ty = u8[p++], l = vl();
          if (ty === 0x03) { let s = ''; for (let i = 0; i < l; i++) s += String.fromCharCode(u8[p + i]); name = s; }
          if (ty === 0x51) tempos.push({ tick, mpq: (u8[p] << 16) | (u8[p + 1] << 8) | u8[p + 2] });
          if (ty === 0x58) tsigs.push({ tick, n: u8[p], d: 1 << u8[p + 1] });
          p += l; continue;
        }
        if (st === 0xf0 || st === 0xf7) { p++; p += vl(); continue; }
        if (st & 0x80) { run = st; p++; } else st = run;
        const ty = st & 0xf0, ch = st & 15;
        if (ty === 0xc0 || ty === 0xd0) { if (ty === 0xc0) prog[ch] = u8[p]; p++; continue; }
        const a = u8[p++], b = u8[p++];
        if (ty === 0x90 && b > 0) { on.set(ch * 128 + a, tick); }
        else if (ty === 0x80 || ty === 0x90) { const k = ch * 128 + a, s = on.get(k); if (s !== undefined) { notes.push({ s, e: Math.max(tick, s + 1), p: a, ch }); on.delete(k); } }
      }
      p = end; if (notes.length) tracks.push({ name: name || '트랙 ' + (tracks.length + 1), notes, drum: notes.every((n) => n.ch === 9) });
    }
    return { div, tracks, tempos, tsigs };
  }

  const toDia = (pitch) => { const pc = pitch % 12, oct = Math.floor(pitch / 12) - 1; return { dia: oct * 7 + STEP[pc], acc: SHARP[pc] ? 1 : FLAT[pc] ? -1 : 0 }; };
  function guessChord(w) {
    const tot = w.reduce((a, b) => a + b, 0); if (!tot) return null; let best = null, bs = 0.25 * tot;
    for (let r = 0; r < 12; r++) TPL.forEach(([suf, iv]) => {
      const set = iv.map((x) => (x + r) % 12); let sc = 0; w.forEach((v, pc) => { sc += set.includes(pc) ? v : -0.6 * v; });
      sc += w[r] * 0.3 - (suf.length ? 0.04 * tot : 0);
      if (sc > bs) { bs = sc; best = NAMES[r] + suf; }
    });
    return best;
  }

  G.mhelp = { guessChord, toDia, OK };
  G.midiInfo = (buf) => {
    const m = parse(buf);
    const cand = m.tracks.filter((t) => !t.drum).map((t, i) => {
      const mean = t.notes.reduce((a, n) => a + n.p, 0) / t.notes.length; const sorted = [...t.notes].sort((a, b) => a.s - b.s); let poly = 0;
      for (let i2 = 1; i2 < sorted.length; i2++) if (sorted[i2].s < sorted[i2 - 1].e - 1) poly++;
      return { t, i, mean, poly: poly / t.notes.length, n: t.notes.length };
    });
    return { m, cand };
  };

  // opts: {mel: track, title}
  G.midiToSong = (info, melTrack, title) => {
    const { m } = info, ppq = m.div, ts0 = m.tsigs[0] || { n: 4, d: 4 };
    const tsName = ts0.n + '/' + ts0.d, TSD = G.TS[tsName] ? tsName : '4/4', len = G.TS[TSD].len, barTicks = len * ppq / 4, u = ppq / 4;
    const mpq = (m.tempos[0] && m.tempos[0].mpq) || 500000, tempo = Math.round(60000000 / mpq * (ts0.d === 8 ? 1 : 1));
    const all = m.tracks.filter((t) => !t.drum), harm = all.filter((t) => t !== melTrack).length ? all.filter((t) => t !== melTrack) : all, endT = Math.max(...all.flatMap((t) => t.notes.map((n) => n.e)));
    const nb = Math.min(200, Math.max(1, Math.ceil(endT / barTicks)));
    const cset = [], bars = []; let last = null;
    const slot = (name) => { let s = cset.find((c) => c.name === name); if (!s) { s = { id: 'c' + (cset.length + 1) + Math.random().toString(36).slice(2, 5), name, form: null }; cset.push(s); } return s; };
    // 멜로디: 시작 시각마다 가장 높은 음
    const mel = new Map(); melTrack.notes.forEach((n) => { const c = Math.round(n.s / u); const o = mel.get(c); if (!o || n.p > o.p) mel.set(c, { ...n, c }); });
    const ons = [...mel.values()].sort((a, b) => a.c - b.c);
    for (let b = 0; b < nb; b++) {
      const t0 = b * barTicks, bar = { chord: null, pat: null, free: { ts: TSD, cells: [], pm: [] } };
      const w = Array(12).fill(0);
      harm.forEach((t) => t.notes.forEach((n) => { const o = Math.min(n.e, t0 + barTicks) - Math.max(n.s, t0); if (o > 0) w[n.p % 12] += o; }));
      const nm = guessChord(w) || last; if (nm) { bar.chord = slot(nm).id; last = nm; }
      const base = b * len, items = ons.filter((n) => n.c >= base && n.c < base + len); const arr = []; let pos = 0;
      const addRest = (from, to) => { let c = from; while (c < to) { const d = OK.find((x) => x <= to - c); arr.push({ c, d, r: 1 }); c += d; } };
      items.forEach((n, k) => {
        const c = n.c - base, nxt = k + 1 < items.length ? items[k + 1].c - base : len; if (c < pos) return;
        addRest(pos, c);
        const want = Math.max(1, Math.min(nxt, Math.max(c + 1, Math.round(n.e / u) - base)) - c); let d = OK.find((x) => x <= want) || 1;
        const { dia, acc } = toDia(n.p); arr.push({ c, d, dia, acc }); pos = c + d;
      });
      if (arr.length) bar.mel = arr;
      bars.push(bar);
    }
    return { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title: title || '불러온 곡', artist: '', capo: 0, tempo, defPat: null, cset, pats: [], bars, ts: Date.now() };
  };
})();
