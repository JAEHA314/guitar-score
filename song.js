(() => {
  'use strict';
  const G = window.GS;
  const $ = (s) => document.querySelector(s);
  const KEY = 'gs.songs';
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); if (Array.isArray(v)) return v; } catch (e) {} return []; };
  let songs = load(), cur = null, sel = 0;
  const persist = () => { if (cur) cur.ts = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(songs)); } catch (e) { G.toast('저장 공간이 부족해요'); } };
  G.songTitle = (id) => ((songs.find((s) => s.id === id) || {}).title || '');
  const newSong = () => ({ id: uid(), title: '', artist: '', capo: 0, defPat: null, bars: [] });
  const chords = () => G.getChords();
  const pats = () => G.patsRef();
  const chordOf = (id) => chords().find((c) => c.id === id);
  const patOf = (id) => pats().find((p) => p.id === id);
  const EMPTY_CH = { name: '?', frets: Array(6).fill(null), base: 1, barre: null };
  const REST_PAT = { name: '(없음)', ts: '4/4', steps: [{ u: 16, k: 'r', rows: [] }] };
  const opt = (v, t) => { const o = document.createElement('option'); o.value = v; o.textContent = t; return o; };
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };

  function patOptions() {
    const mine = pats().filter((p) => p.songId === cur.id), rest = pats().filter((p) => p.songId !== cur.id);
    const o = (p) => opt(p.id, `${p.name} (${p.ts})`);
    if (!mine.length) return rest.map(o);
    const g1 = mk('optgroup'); g1.label = '이 곡 주법'; g1.append(...mine.map(o));
    const g2 = mk('optgroup'); g2.label = '전체 주법'; g2.append(...rest.map(o));
    return [g1, g2];
  }
  function ensure() {
    if (!cur.defPat || !patOf(cur.defPat)) cur.defPat = (pats()[0] || {}).id || null;
    if (sel >= cur.bars.length) sel = Math.max(0, cur.bars.length - 1);
  }
  function fillTop() {
    if (document.activeElement !== $('#stitle')) $('#stitle').value = cur.title;
    if (document.activeElement !== $('#sartist')) $('#sartist').value = cur.artist;
    if (document.activeElement !== $('#scapo')) $('#scapo').value = cur.capo || '';
    $('#sdefpat').replaceChildren(...patOptions());
    if (cur.defPat) $('#sdefpat').value = cur.defPat;
  }
  let pgf = null, pq = '';
  const usedIds = () => new Set(cur.bars.flatMap((b) => [b.chord, b.chord2].filter(Boolean)));
  const ofSong = (c) => c.songId === cur.id || usedIds().has(c.id);
  function drawPalette() {
    const gbox = $('#pgroups'), pbox = $('#ppal'); gbox.replaceChildren(); pbox.replaceChildren();
    const all = chords(), groups = G.getGroups();
    if (pgf === null) pgf = all.some(ofSong) ? 'song' : 'all';
    const chip = (v, t) => { const b = mk('button', 'gchip' + (pgf === v ? ' on' : ''), t); b.onclick = () => { pgf = v; drawPalette(); }; gbox.append(b); };
    chip('song', `이 곡 ${all.filter(ofSong).length}`); chip('all', '전체'); groups.forEach((g) => chip(g, g)); if (all.some((c) => !c.group)) chip('', '미분류');
    const list = all.filter((c) => (pgf === 'all' || (pgf === 'song' ? ofSong(c) : (c.group || '') === pgf)) && G.matchQ(pq, `${c.name} ${c.group || ''}`));
    if (!list.length) pbox.append(mk('span', 'hint', pq ? '검색 결과가 없어요' : pgf === 'song' ? '이 곡에서 쓰는 코드가 아직 없어요 — 아래 “코드폼 만들기”를 누르거나 다른 그룹에서 골라 주세요' : all.length ? '이 그룹에는 코드폼이 없어요' : '아직 코드폼이 없어요 — “코드폼 만들기”를 눌러 주세요'));
    list.forEach((c) => {
      const b = mk('button', 'palchip', c.name || '?');
      b.onclick = () => { if (!cur.defPat) return G.toast('주법을 먼저 만들어 주세요'); cur.bars.push({ chord: c.id, pat: cur.defPat, label: '' }); sel = cur.bars.length - 1; render(false); };
      pbox.append(b);
    });
  }
  function drawBars() {
    const box = $('#sbars'); box.replaceChildren();
    if (!cur.bars.length) { box.append(mk('span', 'hint', '아직 마디가 없어요. 위에서 코드를 눌러 마디를 추가해 주세요.')); }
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
    const r1 = mk('div', 'row'); r1.append(mk('span', 'lab', `앞 코드`));
    chords().forEach((c) => r1.append(btn(c.name || '?', () => { b.chord = c.id; render(); }, b.chord === c.id ? 'on' : '')));
    if (!chords().length) r1.append(mk('span', 'hint', '먼저 “코드폼” 탭에서 코드를 저장해 주세요'));
    const r1b = mk('div', 'row'); r1b.append(mk('span', 'lab', '뒤 코드'));
    r1b.append(btn('없음', () => { delete b.chord2; delete b.split; render(); }, !b.chord2 ? 'on' : ''));
    chords().forEach((c) => r1b.append(btn(c.name || '?', () => { b.chord2 = c.id; render(); }, b.chord2 === c.id ? 'on' : '')));
    // 코드 바뀌는 칸 선택 (주법의 칸 단위)
    const pat = patOf(b.pat);
    let rsplit = null;
    if (pat) {
      rsplit = mk('div', 'splitbox');
      const nm1 = (chordOf(b.chord) || {}).name || '?', nm2 = b.chord2 ? (chordOf(b.chord2) || {}).name || '?' : '';
      rsplit.append(mk('div', 'lab', '코드가 바뀌는 칸'));
      const lg = mk('div', 'legend'); lg.innerHTML = '<i class="sw one"></i><span></span><i class="sw two"></i><span></span>';
      lg.children[1].textContent = '앞 코드 ' + nm1; lg.children[3].textContent = b.chord2 ? '뒤 코드 ' + nm2 : '뒤 코드 (칸을 누르면 정해져요)';
      rsplit.append(lg, mk('div', 'hint', '바꾸고 싶은 칸을 누르세요. 그 칸부터 뒤 코드가 나와요. 같은 칸을 다시 누르면 해제돼요.'));
      const strip = mk('div', 'strip');
      const half = G.TS[pat.ts].len / 2;
      let acc = 0, def = pat.steps.length;
      for (let k = 0; k < pat.steps.length; k++) { if (acc >= half) { def = k; break; } acc += pat.steps[k].u; }
      const cs = b.chord2 ? (b.split >= 1 && b.split < pat.steps.length ? b.split : def) : pat.steps.length;
      pat.steps.forEach((st, k) => {
        const txt = st.k === 's' ? (st.dir === 'U' ? '↑' : '↓') : st.k === 'r' || !st.rows.length ? '쉼' : st.rows.map((r) => G.ROWS[r].replace('번줄', '')).join('·');
        const cell = mk('button', 'cell ' + (k >= cs ? 'two' : 'one') + (k === cs && b.chord2 ? ' at' : ''));
        cell.append(mk('b', '', txt), mk('small', '', G.DUR[st.u]));
        cell.onclick = () => {
          if (k === 0) return G.toast('첫 칸은 앞 코드예요. 두 번째 칸부터 고를 수 있어요');
          if (b.chord2 && k === cs) { delete b.chord2; delete b.split; }
          else { if (!b.chord2) b.chord2 = b.chord; b.split = k; }
          render(false);
        };
        strip.append(cell);
      });
      rsplit.append(strip);
    }
    const r2 = mk('div', 'row'); r2.append(mk('span', 'lab', '주법'));
    const ps = mk('select'); ps.append(...patOptions()); ps.value = b.pat; ps.onchange = () => { b.pat = ps.value; render(); };
    const lab = mk('input'); lab.placeholder = '구절 이름 (예: Verse, 후렴)'; lab.value = b.label || ''; lab.oninput = () => { b.label = lab.value; persist(); drawPrev(); };
    r2.append(ps, lab);
    const r3 = mk('div', 'row');
    r3.append(
      btn('＋ 마디 추가', () => { cur.bars.splice(sel + 1, 0, { chord: b.chord, ...(b.chord2 ? { chord2: b.chord2, split: b.split } : {}), pat: b.pat, label: '' }); sel++; render(); }),
      btn('⧉ 복제', () => { cur.bars.splice(sel + 1, 0, clone(b)); sel++; render(); }),
      btn('←', () => { if (sel > 0) { const [x] = cur.bars.splice(sel, 1); cur.bars.splice(--sel, 0, x); render(); } }),
      btn('→', () => { if (sel < cur.bars.length - 1) { const [x] = cur.bars.splice(sel, 1); cur.bars.splice(++sel, 0, x); render(); } }),
      btn('이 주법을 모든 마디에', () => { cur.bars.forEach((x) => (x.pat = b.pat)); render(); }),
      btn('마디 삭제', () => { cur.bars.splice(sel, 1); sel = Math.min(sel, cur.bars.length - 1); render(); }, 'danger'));
    const head = mk('div', 'sh2'); head.textContent = `② ${sel + 1}번째 마디 고치기`;
    const sec1 = mk('div', 'sec'); sec1.append(r1, r1b); if (rsplit) sec1.append(rsplit);
    const sec2 = mk('div', 'sec'); sec2.append(r2, r3);
    ctl.append(head, sec1, sec2);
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
      return { p, ch, ch2: b.chord2 ? (chordOf(b.chord2) || EMPTY_CH) : null, split: b.split, no: i + 1, label: b.label || '', showTS };
    });
    G.systems(bars).forEach((svg) => { const w = mk('div', 'sys'); w.append(svg); box.append(w); });
  }
  function render(redrawTop = true) {
    ensure(); if (redrawTop) fillTop(); drawPalette(); drawBars(); drawPrev(); persist();
  }
  const openSong = (s) => { cur = s; sel = 0; pgf = null; G.go('songs'); };
  $('#snew').onclick = () => { const s = newSong(); s.title = '새 곡'; songs.push(s); persist(); openSong(s); };
  $('#sback').onclick = () => G.go('slist');
  let lq = '';
  $('#slsearch').addEventListener('input', (e) => { lq = e.target.value; drawList(); });
  function drawList() {
    $('#slcount').textContent = songs.length ? `(${songs.length})` : '';
    const items = songs.filter((s) => G.matchQ(lq, `${s.title} ${s.artist}`)).sort((a, b) => (b.ts || 0) - (a.ts || 0));
    const box = $('#sllist'); box.replaceChildren();
    if (!items.length) { box.append(mk('span', 'empty', songs.length ? '검색 결과가 없어요.' : '아직 곡이 없어요. “＋ 새 곡”으로 시작해 보세요.')); return; }
    items.forEach((s) => {
      const d = mk('button', 'songcard');
      const t = mk('b', '', s.title || '(제목 없음)'); const a = mk('span', 'sa', s.artist || '');
      const m = mk('small', '', `마디 ${s.bars.length}개${s.capo ? ' · 카포 ' + s.capo : ''}`);
      d.append(t, a, m); d.onclick = () => openSong(s); box.append(d);
    });
  }
  G.onList = drawList;
  $('#sdel').onclick = () => {
    if (!confirm(`“${cur.title || '이 곡'}”을 삭제할까요?`)) return;
    songs = songs.filter((s) => s.id !== cur.id); cur = null; sel = 0; persist(); G.go('slist'); G.toast('삭제했습니다');
  };
  $('#stitle').oninput = (e) => { cur.title = e.target.value; persist(); drawPrev(); };
  $('#sartist').oninput = (e) => { cur.artist = e.target.value; persist(); drawPrev(); };
  $('#scapo').oninput = (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 2); cur.capo = Number(e.target.value) || 0; persist(); drawPrev(); };
  $('#sdefpat').onchange = (e) => { cur.defPat = e.target.value; persist(); };
  $('#psearchS').addEventListener('input', (e) => { pq = e.target.value; drawPalette(); });
  $('#mkchord').onclick = () => G.go('chords', { id: cur.id, title: cur.title });
  $('#mkpat').onclick = () => G.go('pats', { id: cur.id, title: cur.title });
  $('#sprint').onclick = () => window.print();
  $('#sclear').onclick = () => { if (!cur.bars.length || confirm('이 곡의 마디를 모두 지울까요?')) { cur.bars = []; sel = 0; render(); } };
  G.onSongs = () => { if (!cur) return G.go('slist'); render(); };
})();
