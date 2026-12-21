// MusicXML(.musicxml .xml .mxl) → 곡 (파트별 악보, TAB, 멜로디, 코드, 가사)
(() => {
  'use strict';
  const G = window.GS;
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, NM = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const SUF = { major: '', minor: 'm', dominant: '7', 'major-seventh': 'maj7', 'minor-seventh': 'm7', diminished: 'dim', augmented: 'aug', 'suspended-fourth': 'sus4', 'suspended-second': 'sus2', 'major-sixth': '6', 'minor-sixth': 'm6', 'dominant-ninth': '9', 'half-diminished': 'm7♭5', 'diminished-seventh': 'dim7', power: '5' };

  async function unzipFirstXml(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(buf); let e = u8.length - 22; while (e > 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const files = [];
    for (let i = 0; i < n; i++) {
      const method = dv.getUint16(p + 10, true), csz = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      files.push({ name: new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl)), method, csz, off }); p += 46 + nl + xl + cl;
    }
    const read = async (f) => {
      const ln = dv.getUint16(f.off + 26, true), lx = dv.getUint16(f.off + 28, true), s = f.off + 30 + ln + lx, raw = u8.subarray(s, s + f.csz);
      if (f.method === 0) return new TextDecoder().decode(raw);
      const ds = new DecompressionStream('deflate-raw'), w = ds.writable.getWriter(); w.write(raw); w.close();
      return new TextDecoder().decode(await new Response(ds.readable).arrayBuffer());
    };
    let target = null; const cont = files.find((f) => f.name === 'META-INF/container.xml');
    if (cont) { const m = /full-path="([^"]+)"/.exec(await read(cont)); if (m) target = files.find((f) => f.name === m[1]); }
    if (!target) target = files.find((f) => /\.(xml|musicxml)$/i.test(f.name) && !/^META-INF/.test(f.name));
    if (!target) throw new Error('악보 파일을 찾지 못했어요');
    return read(target);
  }

  const q = (el, sel) => el.querySelector(sel), qa = (el, sel) => [...el.querySelectorAll(sel)];
  const num = (el, sel, d) => { const x = q(el, sel); return x ? parseFloat(x.textContent) : d; };
  const guessKind = (name, hasTab, strings) => {
    if (/bass|베이스/i.test(name)) return 'bass'; if (hasTab) return strings && strings <= 4 ? 'bass' : 'guitar';
    if (/drum|perc|드럼/i.test(name)) return 'drum'; if (/guitar|기타/i.test(name)) return 'guitar';
    if (/vocal|voice|vox|sing|soprano|alto|tenor|보컬/i.test(name)) return 'vocal'; return 'keys';
  };

  function convert(xml, title) {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('XML을 읽지 못했어요');
    const root = doc.documentElement; if (!/score-partwise/.test(root.nodeName)) throw new Error('지원하지 않는 MusicXML 형식이에요 (partwise만 가능)');
    const names = {}; qa(doc, 'part-list > score-part').forEach((sp) => { names[sp.getAttribute('id')] = (q(sp, 'part-name') || {}).textContent || ''; });
    const H = G.mhelp, partsEl = qa(root, ':scope > part');
    let tsN = 4, tsD = 4, tempo = 100, got = false;
    const first = partsEl[0]; if (!first) throw new Error('파트가 없어요');
    const t0 = q(first, 'time'); if (t0) { tsN = num(t0, 'beats', 4); tsD = num(t0, 'beat-type', 4); }
    const tp0 = q(root, 'sound[tempo]'); if (tp0) tempo = Math.round(parseFloat(tp0.getAttribute('tempo'))); else { const pm = q(root, 'metronome per-minute'); if (pm) tempo = Math.round(parseFloat(pm.textContent)); } void got;
    const TSD = G.TS[tsN + '/' + tsD] ? tsN + '/' + tsD : '4/4', len = G.TS[TSD].len;
    const nbars = Math.min(300, Math.max(...partsEl.map((p) => qa(p, ':scope > measure').length)));
    const bars = Array.from({ length: nbars }, () => ({ id: uid() + Math.random().toString(36).slice(2, 5), chord: null, pat: null })), harm = Array(nbars).fill(null), weight = Array.from({ length: nbars }, () => Array(12).fill(0));
    const parts = [], blen = Array(nbars).fill(len);
    partsEl.forEach((pe, pi) => {
      let div = 1, hasTab = false, strMax = 0, lyrics = 0; const lastOf = {}, mlen = [], techPend = {}, prevFret = {}, pms = Array.from({ length: nbars }, () => new Set()); let pmOn = false, pmLine = false, pmPend = false; const mel = Array.from({ length: nbars }, () => new Map()), cells = Array.from({ length: nbars }, () => []), lyr = Array.from({ length: nbars }, () => ({}));
      qa(pe, ':scope > measure').slice(0, nbars).forEach((me, bi) => {
        const dv = q(me, 'divisions'); if (dv) div = parseFloat(dv.textContent) || div; const u = div / 4; let pos = 0, lastStart = 0, maxPos = 0, implicit = me.getAttribute('implicit') === 'yes' || me.getAttribute('number') === '0';
        [...me.children].forEach((ch) => {
          maxPos = Math.max(maxPos, pos);
          if (ch.nodeName === 'direction') {
            const words = qa(ch, 'words, rehearsal, other-direction').map((w) => w.textContent).join(' ');
            const dl = qa(ch, 'dashes, bracket'), dst = dl.some((d) => d.getAttribute('type') === 'start');
            if (/(^|[\s(\[])(p\.?\s?m\.?(?=$|[\s\-_.,)\]~—–])|palm\s*mut)/i.test(words)) { pmOn = true; pmLine = dst || pmPend; pmPend = false; } else if (dst) { if (pmOn) pmLine = true; else pmPend = true; }
            dl.forEach((d) => { if (d.getAttribute('type') === 'stop') { pmOn = false; pmPend = false; } });
          } else if (ch.nodeName === 'backup') pos -= num(ch, 'duration', 0); else if (ch.nodeName === 'forward') pos += num(ch, 'duration', 0);
          else if (ch.nodeName === 'harmony' && pi === 0) { const r = q(ch, 'root-step'); if (r && harm[bi] === null) { const pc = (STEP[r.textContent] + num(ch, 'root-alter', 0) + 12) % 12, k = q(ch, 'kind'), kt = k ? k.textContent : 'major'; let suf = k && k.getAttribute('text') != null && k.getAttribute('text') !== '' ? k.getAttribute('text') : (SUF[kt] !== undefined ? SUF[kt] : ''); if (k && k.getAttribute('text') === '' ) suf = SUF[kt] || ''; harm[bi] = NM[pc] + suf; } }
          else if (ch.nodeName === 'note') {
            const dur = num(ch, 'duration', 0), isChord = !!q(ch, 'chord'), grace = !!q(ch, 'grace'); let st = isChord ? lastStart : pos; if (grace) return;
            const c = Math.round(st / u);
            if (!isChord) { lastStart = pos; pos += dur; maxPos = Math.max(maxPos, pos); }
            if (q(ch, 'rest')) return;
            const px = q(ch, 'pitch'); if (!px) return;
            const pc = STEP[(q(px, 'step') || {}).textContent] + num(px, 'alter', 0), midi = (num(px, 'octave', 4) + 1) * 12 + pc, d16 = Math.max(1, Math.round(dur / u));
            const tieStop = qa(ch, 'tie').some((t) => t.getAttribute('type') === 'stop');
            const key = midi, prev = tieStop ? lastOf[key] : null;
            const stp = (q(px, 'step') || {}).textContent, note = { c, d: d16, midi, str: null, fret: null, bi, dia: (num(px, 'octave', 4)) * 7 + 'CDEFGAB'.indexOf(stp), acc: Math.max(-1, Math.min(1, Math.round(num(px, 'alter', 0)))) }; lastOf[key] = note;
            if (prev) { prev.tie = 1; note.cont = 1; }
            const sx = q(ch, 'technical string'), fx = q(ch, 'technical fret');
            if (sx && fx) {
              note.str = parseInt(sx.textContent, 10); note.fret = parseInt(fx.textContent, 10); hasTab = true; strMax = Math.max(strMax, note.str);
              const has = (sel, ty) => qa(ch, sel).some((e) => e.getAttribute('type') === ty), sk = note.str; let tt = '';
              const sl = 'notations slide, notations glissando, technical slide';
              if (has('technical hammer-on', 'stop')) tt = 'h'; else if (has('technical pull-off', 'stop')) tt = 'p'; else if (has(sl, 'stop')) tt = note.fret >= (prevFret[sk] || 0) ? '/' : '\\';
              else if (techPend[sk]) { const k = techPend[sk]; tt = k === 's' ? (note.fret >= (prevFret[sk] || 0) ? '/' : '\\') : k; }
              delete techPend[sk];
              if (has('technical hammer-on', 'start')) techPend[sk] = 'h'; else if (has('technical pull-off', 'start')) techPend[sk] = 'p'; else if (has(sl, 'start')) techPend[sk] = 's';
              let bd = q(ch, 'technical bend'); const ot = qa(ch, 'technical other-technical').map((e) => e.textContent.trim()).find((s) => /^(full|1\/4|1\/2|3\/4|1 1\/2|2)\b/i.test(s));
              if (!bd && ot) { const M = { full: 2, '1/4': 0.5, '1/2': 1, '3/4': 1.5, '1 1/2': 3, '2': 4 }, k = ot.toLowerCase().match(/^(full|1\/4|1\/2|3\/4|1 1\/2|2)/)[1]; bd = { _fake: M[k] }; }
              if (bd) { const al = bd._fake !== undefined ? bd._fake : Math.abs(num(bd, 'bend-alter', 2)), BN = { 0.5: '1/4', 1: '1/2', 2: '1', 3: '1 1/2', 4: '2' }; tt = 'b'; note.bn = BN[al] || (al <= 0.5 ? '1/4' : al <= 1 ? '1/2' : al <= 2 ? '1' : al <= 3 ? '1 1/2' : '2'); if (bd._fake === undefined && q(bd, 'release')) note.br = 1; }
              else if (!tt && q(ch, 'technical vibrato, notations wavy-line')) tt = '~';
              if (note.cont && !tt) tt = 't';
              note.t = tt; prevFret[sk] = note.fret;
              const nh = q(ch, 'notehead'); if (nh && nh.textContent.trim() === 'x') note.dead = 1;
            }
            if (qa(ch, 'technical *, articulations *, play mute').some((e) => /^(palm-mute|mute)$/i.test(e.nodeName) && /palm|^\s*$/i.test(e.textContent) || /\bp\.?\s?m\b|palm/i.test(e.textContent) && /other|text|mute/i.test(e.nodeName)) || pmOn || (note.str && q(ch, 'articulations staccato'))) note.pm = 1;   // 노션은 팜뮤트를 스타카토 기호로 내보냄
            const ly0 = qa(ch, 'lyric').find((e) => qa(e, 'text').some((t) => t.textContent.trim()));
            if (ly0 && c < len && !lyr[bi][c]) { const tx = qa(ly0, 'text').map((t) => t.textContent.trim()).filter(Boolean).join(' '), sy = (q(ly0, 'syllabic') || {}).textContent; lyr[bi][c] = tx + (sy === 'begin' || sy === 'middle' ? '-' : ''); lyrics++; }
            const m = mel[bi].get(c); if (!m || midi > m.midi) mel[bi].set(c, note);
            cells[bi].push(note); weight[bi][midi % 12] += d16;
          }
        });
        if (pmOn && !pmLine) pmOn = false;
        maxPos = Math.max(maxPos, pos); mlen[bi] = { l: Math.round(maxPos / u), implicit };
      });
      if (pi === 0) mlen.forEach((q, bi) => { if (q && q.l > 0 && q.l < len && (q.implicit || bi === 0)) blen[bi] = q.l; });
      const name = names[pe.getAttribute('id')] || ('파트 ' + (pi + 1)), kind = guessKind(name, hasTab, strMax), data = {}, idx = [];
      bars.forEach((b, bi) => {
        const L = blen[bi], tsn = L === len ? TSD : `pk${L}_${TSD}`, o = { free: { ts: tsn, cells: [], pm: [] } }, m = [...mel[bi].values()].filter((n) => n.c < L).sort((a, b2) => a.c - b2.c), arr = []; let p = 0;
        const rest = (f, t) => { let c = f; while (c < t) { const d = H.OK.find((x) => x <= t - c); arr.push({ c, d, r: 1 }); c += d; } };
        m.forEach((n, k) => { if (n.c < p) return; rest(p, n.c); const nx = k + 1 < m.length ? m[k + 1].c : L, d = H.OK.find((x) => x <= Math.max(1, Math.min(n.d, nx - n.c, L - n.c))) || 1; const e = { c: n.c, d, dia: n.dia, acc: n.acc }; if (n.tie) e.tie = 1; arr.push(e); p = n.c + d; });
        rest(p, L); o.mel = arr;
        if (hasTab) {
          const ons = [...new Set(cells[bi].map((n) => n.c))].sort((a, b2) => a - b2), ns = kind === 'bass' ? 4 : 6, pmc = new Set(); let cover = 0;
          ons.forEach((c0) => { const nxt = ons.find((x) => x > c0), grp = cells[bi].filter((n) => n.c === c0 && n.str && c0 < L), want = Math.max(...grp.map((n) => n.d), 1), d = H.OK.find((x) => x <= Math.max(1, Math.min(want, (nxt === undefined ? L : nxt) - c0, L - c0))) || 1;
            if (c0 > cover) { let c = cover; while (c < c0) { const rd = H.OK.find((x) => x <= c0 - c); o.free.cells.push({ c, s: 0, f: 'r', d: rd }); c += rd; } }
            grp.forEach((n) => { const z = { c: c0, s: Math.max(0, ns - n.str), f: n.dead ? 'x' : n.fret, d }; if (n.t) z.t = n.t; if (n.t === 'b') { z.bn = n.bn; if (n.br) z.br = 1; } o.free.cells.push(z); if (n.pm) pmc.add(c0); }); cover = Math.max(cover, c0 + d); });
          let c = cover; while (c < L) { const rd = H.OK.find((x) => x <= L - c); o.free.cells.push({ c, s: 0, f: 'r', d: rd }); c += rd; }
          o.free.pm = [...pmc].sort((a, b2) => a - b2);
        }
        if (lyrics && Object.keys(lyr[bi]).length) { const ly = []; Object.entries(lyr[bi]).forEach(([c, w]) => { ly[c] = w; }); o.ly = ly; }
        data[b.id] = o; idx[bi] = o;
      });
      parts.push({ id: uid() + pi, name, kind, data, idx });
    });
    // 코드: 하모니 표기 우선, 없으면 모든 파트 음에서 추정
    const cset = []; let last = null;
    bars.forEach((b, bi) => {
      const nm = harm[bi] || H.guessChord(weight[bi]) || last; if (!nm) return; last = nm;
      let s = cset.find((c) => c.name === nm); if (!s) { s = { id: 'c' + (cset.length + 1) + Math.random().toString(36).slice(2, 5), name: nm, form: null }; cset.push(s); } b.chord = s.id;
    });
    // 첫 파트를 마디에 펼쳐 놓고 나머지는 보관
    const act = parts[0]; bars.forEach((b) => { const o = act.data[b.id]; if (o) { Object.assign(b, o); } }); act.data = null;
    // 가사는 파트와 무관하게 공유: ly를 가진 첫 파트의 가사를 마디로
    const lyPart = parts.find((p) => p === act ? bars.some((b) => b.ly) : Object.values(p.data).some((o) => o.ly));
    if (lyPart && lyPart !== act) bars.forEach((b) => { const o = lyPart.data[b.id]; if (o && o.ly) b.ly = o.ly; });
    parts.forEach((p) => { if (p.data) Object.values(p.data).forEach((o) => { delete o.ly; }); });
    const kf = q(root, 'key fifths'), key = kf ? Math.max(-7, Math.min(7, parseInt(kf.textContent, 10) || 0)) : 0;
    const out = { id: uid(), title: title || '불러온 곡', artist: '', capo: 0, tempo: tempo > 0 ? tempo : 100, defPat: null, cset, pats: [], bars, parts, ap: act.id, ts: Date.now() };
    if (key) out.key = key; return out;
  }

  const readXml = async (file) => (/\.mxl$/i.test(file.name) ? unzipFirstXml(await file.arrayBuffer()) : file.text());
  // 기존 곡에 넣을 수 있도록 파일 안의 파트 목록만 꺼내기: [{name, kind, idx:[마디별 {free,mel,ly}]}]
  G.partSources = async (file) => {
    if (/\.midi?$/i.test(file.name)) {
      const info = G.midiInfo(await file.arrayBuffer()); if (!info.cand.length) throw new Error('악기 음표가 없는 파일이에요');
      return info.cand.map((c) => ({ name: c.t.name, kind: 'keys', idx: G.midiToSong(info, c.t, '').bars.map((b) => ({ free: b.free, mel: b.mel })) }));
    }
    const s = convert(await readXml(file), ''), nm = (id) => { const c = s.cset.find((x) => x.id === id); return c ? c.name : null; }; return s.parts.map((p) => ({ name: p.name, kind: p.kind, idx: p.idx, chords: s.bars.map((b) => nm(b.chord)), key: s.key, tempo: s.tempo }));
  };
  G.importXml = async (file) => {
    try {
      let xml; if (/\.mxl$/i.test(file.name)) xml = await unzipFirstXml(await file.arrayBuffer()); else xml = await file.text();
      const s = convert(xml, file.name.replace(/\.[^.]+$/, '')); G.importSong(s);
    } catch (e) { G.toast('불러오지 못했어요: ' + e.message); }
  };
})();
