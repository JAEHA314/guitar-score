/* 코드 파싱 / 트랜스포즈 / 악보 구조 분석 (브라우저 + node 겸용) */
(function (root) {
  const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const IDX = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11, Cb: 11, 'E#': 5, Fb: 4, 'B#': 0 };
  const CHORD_RE = /^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/;
  const QUAL = /^(?:maj|min|m|M|dim|aug|sus|add|no|\/\d+|[#b]?\d+|[+°ø()-])*$/;
  const NEUTRAL = /^(?:\||\/|-|%|x\d+|\d+x|N\.?C\.?)$/i;

  const mod12 = (n) => ((n % 12) + 12) % 12;

  function isChord(s) {
    const m = CHORD_RE.exec(s);
    return !!m && QUAL.test(m[2]);
  }

  function transposeChord(ch, n, useFlat) {
    const m = CHORD_RE.exec(ch);
    if (!m || !QUAL.test(m[2])) return ch;
    const names = useFlat ? FLAT : SHARP;
    let out = names[mod12(IDX[m[1]] + n)] + m[2];
    if (m[3]) out += '/' + names[mod12(IDX[m[3]] + n)];
    return out;
  }

  function isChordLine(raw) {
    const toks = raw.trim().split(/\s+/);
    if (!toks[0]) return false;
    let n = 0;
    for (const t of toks) {
      if (isChord(t)) n++;
      else if (!NEUTRAL.test(t)) return false;
    }
    return n > 0;
  }

  // 코드만 있는 줄 변환: 글자 수가 달라져도 뒤 공백을 조절해서 정렬을 유지
  function transposeChordLine(raw, n, useFlat) {
    return raw.replace(/(\S+)(\s*)/g, (_, tok, sp) => {
      if (!isChord(tok)) return tok + sp;
      const t = transposeChord(tok, n, useFlat);
      const diff = t.length - tok.length;
      let ws = sp;
      if (sp.length) {
        ws = diff > 0 ? ' '.repeat(Math.max(1, sp.length - diff)) : sp + ' '.repeat(-diff);
      }
      return t + ws;
    });
  }

  const TAB_LINE = /^\s*[A-Ga-g][#b]?\|/;
  const TOKEN = /\[([^\]]*)\]|<([A-G][#b]?\d?)>/g;
  const HAS_TOKEN = /\[[^\]]*\]|<[A-G][#b]?\d?>/;

  // 음 이름 이동: E4 + 2 => F#4 (옥탑 숫자가 있으면 같이 계산)
  function transposeNote(note, n, useFlat) {
    const m = /^([A-G][#b]?)(\d?)$/.exec(note);
    if (!m) return note;
    const v = IDX[m[1]] + n;
    const name = (useFlat ? FLAT : SHARP)[mod12(v)];
    return m[2] === '' ? name : name + (parseInt(m[2], 10) + Math.floor(v / 12));
  }

  function parse(text) {
    const meta = {};
    const blocks = [];
    const lines = String(text || '').replace(/\r/g, '').split('\n');
    let chorus = false;
    let tab = null;
    let play = null;
    const push = (b, i) => { b.ln = i; if (chorus) b.chorus = true; blocks.push(b); };
    const closePlay = (endLn) => { if (play) blocks.push({ t: 'play', pattern: play.pattern, bars: play.bars, ln: play.start, end: endLn }); play = null; };
    const flush = (endLn) => {
      if (tab && tab.lines.length) blocks.push({ t: 'tab', lines: tab.lines, label: tab.label, ln: tab.start, end: endLn });
      tab = null;
    };

    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i];
      const d = /^\s*\{\s*([A-Za-z_]+)(?:\s*:\s*|\s+)?(.*?)\s*\}\s*$/.exec(raw);
      if (d) {
        const k = d[1].toLowerCase();
        const v = (d[2] || '').trim();
        if (k === 'title' || k === 't') meta.title = v;
        else if (k === 'artist' || k === 'subtitle' || k === 'st') meta.artist = v;
        else if (k === 'key') meta.key = v;
        else if (k === 'capo') meta.capo = parseInt(v, 10) || 0;
        else if (k === 'tempo') meta.tempo = parseInt(v, 10) || 0;
        else if (k === 'play' || k === 'start_of_play' || k === 'sop') { flush(i - 1); closePlay(i - 1); play = { pattern: v, start: i, bars: [] }; }
        else if (k === 'end_play' || k === 'eop') closePlay(i);
        else if (k === 'chordforms' || k === 'forms') push({ t: 'forms', names: v ? v.split(/[\s,]+/).filter(Boolean) : null }, i);
        else if (k === 'start_of_tab' || k === 'sot') { flush(i - 1); tab = { label: v, start: i, lines: [] }; }
        else if (k === 'end_of_tab' || k === 'eot') flush(i);
        else if (k === 'start_of_chorus' || k === 'soc') { chorus = true; if (v) push({ t: 'section', text: v }, i); }
        else if (k === 'end_of_chorus' || k === 'eoc') chorus = false;
        else if (k === 'comment' || k === 'c' || k === 'ci' || k === 'comment_italic') push({ t: 'section', text: v }, i);
        else push({ t: 'blank' }, i);
        continue;
      }
      if (tab) { tab.lines.push(raw); continue; }
      if (play) {
        if (raw.trim()) for (const cell of raw.split('|').map((x) => x.trim()).filter(Boolean)) play.bars.push(cell.split(/\s+/));
        continue;
      }

      // 지시어 없이 붙여 넣은 TAB 자동 인식 (연속 4줄 이상)
      if (TAB_LINE.test(raw)) {
        let j = i;
        while (j < lines.length && TAB_LINE.test(lines[j])) j++;
        if (j - i >= 4) {
          blocks.push({ t: 'tab', lines: lines.slice(i, j), label: '', ln: i, end: j - 1 });
          i = j - 1;
          continue;
        }
      }

      if (!raw.trim()) { blocks.push({ t: 'blank', ln: i }); continue; }
      const sec = /^\s*\[([^\]]+)\]\s*:?\s*$/.exec(raw);
      if (sec && !isChord(sec[1])) { push({ t: 'section', text: sec[1] }, i); continue; }
      if (isChordLine(raw)) { push({ t: 'chords', text: raw }, i); continue; }
      if (HAS_TOKEN.test(raw)) {
        const re = new RegExp(TOKEN.source, 'g');
        const segs = [];
        let cur = { c: null, n: null, l: '' };
        let last = 0;
        let m;
        while ((m = re.exec(raw))) {
          cur.l += raw.slice(last, m.index);
          last = m.index + m[0].length;
          if (m[1] !== undefined) {
            if (!isChord(m[1])) { cur.l += m[0]; continue; }
            if (cur.l === '' && cur.c === null) cur.c = m[1];
            else { segs.push(cur); cur = { c: m[1], n: null, l: '' }; }
          } else if (cur.l === '' && cur.n === null) cur.n = m[2];
          else { segs.push(cur); cur = { c: null, n: m[2], l: '' }; }
        }
        cur.l += raw.slice(last);
        segs.push(cur);
        push({ t: 'line', segs: segs.filter((s) => s.c || s.n || s.l) }, i);
        continue;
      }
      push({ t: 'text', text: raw }, i);
    }
    flush(lines.length - 1);
    closePlay(lines.length - 1);
    return { meta, blocks };
  }

  function chordsOf(blocks) {
    const out = [];
    for (const b of blocks) {
      if (b.t === 'line') b.segs.forEach((s) => s.c && out.push(s.c));
      else if (b.t === 'chords') b.text.split(/\s+/).forEach((t) => isChord(t) && out.push(t));
      else if (b.t === 'play') b.bars.forEach((bar) => bar.forEach((t) => isChord(t) && out.push(t)));
    }
    return out;
  }

  function detectFlat(blocks) {
    return chordsOf(blocks).some((c) => /^[A-G]b/.test(c));
  }

  function keyIsFlat(key) {
    const m = /^([A-G][#b]?)(m|min)?/.exec(key || '');
    if (!m) return false;
    const major = m[2] ? mod12(IDX[m[1]] + 3) : IDX[m[1]];
    return [5, 10, 3, 8, 1, 6].includes(major);
  }

  function diatonic(key, useFlat) {
    const m = /^([A-G][#b]?)(m|min)?/.exec(key || '');
    if (!m) return [];
    const r = IDX[m[1]];
    const nm = useFlat ? FLAT : SHARP;
    const at = (n, suf) => nm[mod12(r + n)] + suf;
    if (m[2]) return [at(0, 'm'), at(5, 'm'), at(7, 'm'), at(3, ''), at(8, ''), at(10, ''), at(7, ''), at(7, '7')];
    return [at(0, ''), at(2, 'm'), at(4, 'm'), at(5, ''), at(7, ''), at(9, 'm'), at(7, '7'), at(11, 'dim')];
  }

  const api = { SHARP, FLAT, IDX, transposeNote, isChord, transposeChord, transposeChordLine, isChordLine, parse, chordsOf, detectFlat, keyIsFlat, diatonic };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Music = api;
})(typeof self !== 'undefined' ? self : this);
