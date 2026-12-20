(() => {
  'use strict';
  const G = window.GS;
  const $ = (s) => document.querySelector(s);
  const KEY = 'gs.songs';
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); if (Array.isArray(v)) return v; } catch (e) {} return []; };
  let songs = load(), cur = null, sel = 0;
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(songs)); } catch (e) { G.toast('저장 공간이 부족해요'); } };
  const newSong = () => ({ id: uid(), title: '', artist: '', capo: 0, defPat: null, bars: [] });
  const chords = () => G.getChords();
  const pats = () => G.patsRef();
  const chordOf = (id) => chords().find((c) => c.id === id);
  const patOf = (id) => pats().find((p) => p.id === id);
  const EMPTY_CH = { name: '?', frets: Array(6).fill(null), base: 1, barre: null };
  const REST_PAT = { name: '(없음)', ts: '4/4', steps: [{ u: 16, k: 'r', rows: [] }] };
  const opt = (v, t) => { const o = document.createElement('option'); o.value = v; o.textContent = t; return o; };
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };

  function ensure() {
    if (!cur) cur = songs[0] || null;
    if (!cur) { cur = newSong(); cur.title = '새 곡'; songs.push(cur); persist(); }
    if (!cur.defPat || !patOf(cur.defPat)) cur.defPat = (pats()[0] || {}).id || null;
    if (sel >= cur.bars.length) sel = Math.max(0, cur.bars.length - 1);
  }
  function fillTop() {
    $('#ssel').replaceChildren(...songs.map((s) => opt(s.id, s.title || '(제목 없음)')));
    $('#ssel').value = cur.id;
    if (document.activeElement !== $('#stitle')) $('#stitle').value = cur.title;
    if (document.activeElement !== $('#sartist')) $('#sartist').value = cur.artist;
    if (document.activeElement !== $('#scapo')) $('#scapo').value = cur.capo || '';
    $('#sdefpat').replaceChildren(...pats().map((p) => opt(p.id, `${p.name} (${p.ts})`)));
    if (cur.defPat) $('#sdefpat').value = cur.defPat;
  }
  function drawBars() {
    const box = $('#sbars'); box.replaceChildren();
    if (!cur.bars.length) { box.append(mk('span', 'hint', '아직 마디가 없어요. 위에 코드 진행을 입력하거나 “＋ 마디”를 눌러 주세요.')); }
    cur.bars.forEach((b, i) => {
      const c = chordOf(b.chord), p = patOf(b.pat);
      const d = mk('button', 'barchip' + (i === sel ? ' on' : '') + (!c || !p ? ' bad' : ''));
      const c2 = b.chord2 ? chordOf(b.chord2) : null;
      const nm = mk('b', b.chord2 ? 'two' : '', c ? c.name + (b.chord2 ? ' ' + (c2 ? c2.name : '?') : '') : '코드?');
      d.append(mk('i', '', String(i + 1)), nm, mk('small', '', p ? p.name : '주법?'));
      d.onclick = () => { sel = i; render(false); };
      box.append(d);
    });
    // 선택한 마디 편집
    const ctl = $('#sbar'); ctl.replaceChildren();
    if (!cur.bars.length) return;
    const b = cur.bars[sel];
    const btn = (txt, fn, cls = '') => { const e = mk('button', cls, txt); e.onclick = fn; return e; };
    const r1 = mk('div', 'row'); r1.append(mk('span', 'hint', `${sel + 1}번째 마디 코드`));
    chords().forEach((c) => r1.append(btn(c.name || '?', () => { b.chord = c.id; render(); }, b.chord === c.id ? 'on' : '')));
    if (!chords().length) r1.append(mk('span', 'hint', '먼저 “코드폼” 탭에서 코드를 저장해 주세요'));
    const r1b = mk('div', 'row'); r1b.append(mk('span', 'hint', '마디 뒤쪽 코드'));
    r1b.append(btn('없음', () => { delete b.chord2; render(); }, !b.chord2 ? 'on' : ''));
    chords().forEach((c) => r1b.append(btn(c.name || '?', () => { b.chord2 = c.id; render(); }, b.chord2 === c.id ? 'on' : '')));
    const r2 = mk('div', 'row'); r2.append(mk('span', 'hint', '주법'));
    const ps = mk('select'); ps.append(...pats().map((p) => opt(p.id, `${p.name} (${p.ts})`))); ps.value = b.pat; ps.onchange = () => { b.pat = ps.value; render(); };
    const lab = mk('input'); lab.placeholder = '구절 이름 (예: Verse, 후렴)'; lab.value = b.label || ''; lab.oninput = () => { b.label = lab.value; persist(); drawPrev(); };
    r2.append(ps, lab);
    const r3 = mk('div', 'row');
    r3.append(
      btn('＋ 마디 추가', () => { cur.bars.splice(sel + 1, 0, { chord: b.chord, ...(b.chord2 ? { chord2: b.chord2 } : {}), pat: b.pat, label: '' }); sel++; render(); }),
      btn('⧉ 복제', () => { cur.bars.splice(sel + 1, 0, clone(b)); sel++; render(); }),
      btn('←', () => { if (sel > 0) { const [x] = cur.bars.splice(sel, 1); cur.bars.splice(--sel, 0, x); render(); } }),
      btn('→', () => { if (sel < cur.bars.length - 1) { const [x] = cur.bars.splice(sel, 1); cur.bars.splice(++sel, 0, x); render(); } }),
      btn('이 주법을 모든 마디에', () => { cur.bars.forEach((x) => (x.pat = b.pat)); render(); }),
      btn('마디 삭제', () => { cur.bars.splice(sel, 1); sel = Math.min(sel, cur.bars.length - 1); render(); }, 'danger'));
    ctl.append(r1, r1b, r2, r3);
  }
  function drawPrev() {
    const box = $('#sprev'); box.replaceChildren();
    const head = mk('div', 'shead');
    head.append(mk('h2', '', cur.title || '(제목 없음)'));
    const meta = [cur.artist, cur.capo ? `Capo ${cur.capo}` : ''].filter(Boolean).join('  ·  ');
    if (meta) head.append(mk('div', 'smeta', meta));
    box.append(head);
    if (!cur.bars.length) return;
    let prevTs = null;
    const bars = cur.bars.map((b, i) => {
      const p = patOf(b.pat) || REST_PAT, ch = chordOf(b.chord) || EMPTY_CH;
      const showTS = i === 0 || p.ts !== prevTs; prevTs = p.ts;
      return { p, ch, ch2: b.chord2 ? (chordOf(b.chord2) || EMPTY_CH) : null, no: i + 1, label: b.label || '', showTS };
    });
    G.systems(bars).forEach((svg) => { const w = mk('div', 'sys'); w.append(svg); box.append(w); });
  }
  function render(redrawTop = true) {
    ensure(); if (redrawTop) fillTop(); drawBars(); drawPrev(); persist();
  }
  $('#ssel').onchange = (e) => { cur = songs.find((s) => s.id === e.target.value); sel = 0; render(); };
  $('#snew').onclick = () => { const s = newSong(); s.title = '새 곡'; songs.push(s); cur = s; sel = 0; render(); };
  $('#sdel').onclick = () => {
    if (!confirm(`“${cur.title || '이 곡'}”을 삭제할까요?`)) return;
    songs = songs.filter((s) => s.id !== cur.id); cur = null; sel = 0; persist(); render(); G.toast('삭제했습니다');
  };
  $('#stitle').oninput = (e) => { cur.title = e.target.value; persist(); drawPrev(); $('#ssel').selectedOptions[0].textContent = cur.title || '(제목 없음)'; };
  $('#sartist').oninput = (e) => { cur.artist = e.target.value; persist(); drawPrev(); };
  $('#scapo').oninput = (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 2); cur.capo = Number(e.target.value) || 0; persist(); drawPrev(); };
  $('#sdefpat').onchange = (e) => { cur.defPat = e.target.value; persist(); };
  $('#sprint').onclick = () => window.print();
  $('#sclear').onclick = () => { if (!cur.bars.length || confirm('이 곡의 마디를 모두 지울까요?')) { cur.bars = []; sel = 0; render(); } };
  $('#sprogbtn').onclick = () => {
    const toks = $('#sprog').value.split(/[\s|,]+/).filter(Boolean);
    if (!toks.length) return G.toast('코드 진행을 입력해 주세요 (예: Am F+G C)');
    const all = chords(), miss = [];
    const find = (t) => all.find((c) => c.name === t) || all.find((c) => (c.name || '').toLowerCase() === t.toLowerCase());
    const parsed = toks.map((t) => {
      const whole = find(t);
      if (whole) return [whole];
      const parts = t.split('+').filter(Boolean).slice(0, 2).map(find);
      return parts.length && t.includes('+') ? parts : [null];
    });
    toks.forEach((t, i) => parsed[i].forEach((c, k) => { if (!c) { const nm = t.includes('+') ? t.split('+')[k] : t; if (nm && !miss.includes(nm)) miss.push(nm); } }));
    if (miss.length) return G.toast(`저장된 코드폼이 없어요: ${miss.join(', ')} — 코드폼 탭에서 먼저 만들어 주세요`);
    if (!cur.defPat) return G.toast('주법을 먼저 만들어 주세요');
    parsed.forEach(([c1, c2]) => cur.bars.push({ chord: c1.id, ...(c2 ? { chord2: c2.id } : {}), pat: cur.defPat, label: '' }));
    sel = cur.bars.length - 1; $('#sprog').value = ''; render();
  };
  $('#sprog').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#sprogbtn').click(); });
  G.onSongs = () => { render(); };
})();
