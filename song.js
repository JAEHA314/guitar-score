(() => {
  'use strict';
  const G = window.GS;
  const $ = (s) => document.querySelector(s);
  const KEY = 'gs.songs';
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); if (Array.isArray(v)) return v; } catch (e) {} return []; };
  const migrate = (s) => {
    if (!Array.isArray(s.pset)) s.pset = [...new Set([...(s.bars || []).map((b) => b.pat), s.defPat].filter(Boolean))];
    if (Array.isArray(s.cset)) return s;
    const forms = G.getChords(); s.cset = []; const map = {};
    const slotFor = (fid) => {
      if (!fid) return fid;
      if (!map[fid]) {
        const f = forms.find((c) => c.id === fid), name = f ? f.name : '?';
        let sl = s.cset.find((x) => x.name === name);
        if (!sl) { sl = { id: uid(), name, form: f ? f.id : null }; s.cset.push(sl); }
        map[fid] = sl.id;
      }
      return map[fid];
    };
    (s.bars || []).forEach((b) => { b.chord = slotFor(b.chord); if (b.chord2) b.chord2 = slotFor(b.chord2); });
    return s;
  };
  let songs = load().map(migrate), cur = null, sel = 0;
  try { localStorage.setItem(KEY, JSON.stringify(songs)); } catch (e) {}
  const persist = () => { if (cur) cur.ts = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(songs)); } catch (e) { G.toast('저장 공간이 부족해요'); } };
  G.songTitle = (id) => ((songs.find((s) => s.id === id) || {}).title || '');
  const newSong = () => ({ id: uid(), title: '', artist: '', capo: 0, defPat: null, cset: [], pset: [], bars: [] });
  const chords = () => G.getChords();
  const pats = () => G.patsRef();
  const slotOf = (id) => cur && cur.cset.find((x) => x.id === id);
  const formOf = (sl) => sl && sl.form ? chords().find((c) => c.id === sl.form) : null;
  const chordOf = (id) => { const sl = slotOf(id); if (!sl) return undefined; const f = formOf(sl); return f ? { ...f, name: sl.name } : { ...EMPTY_CH, name: sl.name }; };
  const patOf = (id) => pats().find((p) => p.id === id);
  const EMPTY_CH = { name: '?', frets: Array(6).fill(null), base: 1, barre: null };
  const REST_PAT = { name: '(없음)', ts: '4/4', steps: [{ u: 16, k: 'r', rows: [] }] };
  const opt = (v, t) => { const o = document.createElement('option'); o.value = v; o.textContent = t; return o; };
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };

  function patOptions() {
    const mine = pats().filter((p) => cur.pset.includes(p.id)), rest = pats().filter((p) => !cur.pset.includes(p.id));
    const o = (p) => opt(p.id, `${p.name} (${p.ts})`);
    if (!mine.length) return rest.map(o);
    const g1 = mk('optgroup'); g1.label = '이 곡 주법'; g1.append(...mine.map(o));
    const g2 = mk('optgroup'); g2.label = '전체 주법'; g2.append(...rest.map(o));
    return [g1, g2];
  }
  function ensure() {
    cur.bars.forEach((b) => { if (b.pat && !cur.pset.includes(b.pat)) cur.pset.push(b.pat); });
    if (!cur.defPat || !patOf(cur.defPat)) cur.defPat = (cur.pset.find(patOf) || (pats()[0] || {}).id) || null;
    if (sel >= cur.bars.length) sel = Math.max(0, cur.bars.length - 1);
  }
  function fillTop() {
    if (document.activeElement !== $('#stitle')) $('#stitle').value = cur.title;
    if (document.activeElement !== $('#sartist')) $('#sartist').value = cur.artist;
    if (document.activeElement !== $('#scapo')) $('#scapo').value = cur.capo || '';
    $('#sdefpat').replaceChildren(...patOptions());
    if (cur.defPat) $('#sdefpat').value = cur.defPat;
  }
  let pickFor = null, pickQ = '';
  const parseNames = (t) => t.split(/[\s,;|]+/).map((x) => x.trim()).filter(Boolean).map((x) => x.slice(0, 14));
  function addSlots(text) {
    const names = parseNames(text); let n = 0, auto = 0;
    names.forEach((nm) => {
      if (cur.cset.some((s) => s.name === nm)) return;
      const same = chords().filter((c) => c.name === nm);
      const sl = { id: uid(), name: nm, form: same.length === 1 ? same[0].id : null };
      if (sl.form) auto++;
      cur.cset.push(sl); n++;
    });
    if (!n) return G.toast(names.length ? '이미 등록된 코드예요' : '코드 이름을 적어 주세요');
    G.toast(`${n}개 추가${auto ? ` · 이름이 같은 코드폼 ${auto}개는 자동 연결` : ''}`);
    render(false);
  }
  G.linkSlot = (songId, slotId, formId) => { const s = songs.find((x) => x.id === songId); const sl = s && s.cset.find((x) => x.id === slotId); if (sl) { sl.form = formId; cur = s; persist(); } };
  let selSlot = null;
  function drawSlots() {
    const box = $('#cslots'); box.replaceChildren();
    if (!cur.cset.length) { box.append(mk('span', 'hint', '아직 등록한 코드가 없어요.')); return; }
    if (!cur.cset.some((s) => s.id === selSlot)) selSlot = null;
    const grid = mk('div', 'slgrid');
    cur.cset.forEach((sl) => {
      const f = formOf(sl);
      const card = mk('button', 'slmini' + (f ? '' : ' no') + (sl.id === selSlot ? ' sel' : ''));
      const m = mk('div', 'mini');
      if (f) m.append(G.diagram(f, '')); else m.append(mk('span', 'nolinktxt', '폼 없음'));
      card.append(mk('b', '', sl.name), m);
      card.onclick = () => { selSlot = selSlot === sl.id ? null : sl.id; if (pickFor !== selSlot) pickFor = null; drawSlots(); };
      grid.append(card);
    });
    box.append(grid);
    const sl = cur.cset.find((s) => s.id === selSlot);
    if (!sl) { box.append(mk('div', 'hint', '코드를 누르면 코드폼 연결·수정 메뉴가 나와요.')); return; }
    const f = formOf(sl);
    const panel = mk('div', 'slpanel');
    panel.append(mk('b', 'slname', sl.name + (f ? '' : '  — 코드폼이 아직 연결되지 않았어요')));
    const act = mk('div', 'slact');
    const btn = (t, fn, cls = '') => { const e = mk('button', cls, t); e.onclick = fn; return e; };
    act.append(
      btn(f ? '다른 폼 고르기' : '더미에서 고르기', () => { pickFor = pickFor === sl.id ? null : sl.id; pickQ = ''; drawSlots(); }),
      btn('이 곡용으로 새로 만들기', () => G.go('chords', { id: cur.id, title: cur.title, slot: sl.id, name: sl.name })),
    );
    if (f) act.append(btn('폼 수정', () => G.go('chords', { id: cur.id, title: cur.title, formId: f.id })), btn('연결 해제', () => { sl.form = null; render(false); }));
    act.append(
      btn('이름 변경', () => { const v = (prompt('코드 이름', sl.name) || '').trim(); if (v && !cur.cset.some((x) => x !== sl && x.name === v)) { sl.name = v.slice(0, 14); render(false); } }),
      btn('삭제', () => { const n = cur.bars.filter((b) => b.chord === sl.id || b.chord2 === sl.id).length; if (n) return G.toast(`마디 ${n}개에서 쓰고 있어요. 먼저 그 마디를 지우거나 다른 코드로 바꿔 주세요`); cur.cset = cur.cset.filter((x) => x !== sl); selSlot = null; render(false); }, 'danger'));
    panel.append(act);
    if (pickFor === sl.id) panel.append(drawPicker(sl));
    box.append(panel);
  }
  // ---- ② 주법 ----
  let selPat = null, rdOpen = false, rdQ = '';
  const previewCh = () => { for (const sl of cur.cset) { const f = formOf(sl); if (f) return { ...f, name: sl.name }; } return { name: 'Am (예시)', frets: ['x', 0, 2, 2, 1, 0], base: 1, barre: null }; };
  G.linkPat = (songId, patId) => { const s = songs.find((x) => x.id === songId); if (!s) return; if (!s.pset.includes(patId)) s.pset.push(patId); if (!s.defPat) s.defPat = patId; cur = s; persist(); };
  function patCard(p, tag) {
    const d = mk('button', 'rcard' + (tag === 'sel' ? ' sel' : ''));
    d.append(mk('b', '', p.name || '(이름 없음)'), mk('small', '', p.ts), G.tabSVG(p, [previewCh()]));
    return d;
  }
  function drawRhythm() {
    const box = $('#rlist'); box.replaceChildren();
    const list = cur.pset.map(patOf).filter(Boolean);
    $('#rdbtn').classList.toggle('on', rdOpen);
    if (!list.length) box.append(mk('span', 'hint', '아직 이 곡의 주법이 없어요. 새로 만들거나 더미에서 불러와 주세요.'));
    if (!list.some((p) => p.id === selPat)) selPat = null;
    list.forEach((p) => {
      const c = patCard(p, p.id === selPat ? 'sel' : '');
      if (p.id === cur.defPat) c.append(mk('span', 'badge', '기본'));
      c.onclick = () => { selPat = selPat === p.id ? null : p.id; drawRhythm(); };
      box.append(c);
    });
    const p = patOf(selPat);
    if (p) {
      const panel = mk('div', 'slpanel rpanel'); panel.append(mk('b', 'slname', p.name));
      const act = mk('div', 'slact');
      const btn = (t, fn, cls = '') => { const e = mk('button', cls, t); e.onclick = fn; return e; };
      act.append(
        btn('편집', () => G.go('pats', { id: cur.id, title: cur.title, patId: p.id })),
        btn('새 마디 기본 주법으로', () => { cur.defPat = p.id; render(false); }),
        btn('이 곡에서 빼기', () => { const n = cur.bars.filter((b) => b.pat === p.id).length; if (n) return G.toast(`마디 ${n}개에서 쓰고 있어요. 먼저 그 마디의 주법을 바꿔 주세요`); cur.pset = cur.pset.filter((x) => x !== p.id); if (cur.defPat === p.id) cur.defPat = null; selPat = null; render(false); }, 'danger'));
      panel.append(act); box.parentNode.querySelector('#rlist').after(panel);
    }
    drawRDump();
  }
  function drawRDump() {
    const box = $('#rdump'); box.hidden = !rdOpen; box.replaceChildren();
    if (!rdOpen) return;
    const pk = mk('div', 'picker');
    const inp = mk('input', 'search'); inp.placeholder = '주법 이름·박자로 찾기'; inp.value = rdQ; inp.autocomplete = 'off';
    const list = mk('div', 'rgrid');
    const fill = () => {
      list.replaceChildren();
      const all = pats().filter((p) => G.matchQ(rdQ, `${p.name} ${p.ts}`));
      if (!all.length) { list.append(mk('span', 'hint', pats().length ? '검색 결과가 없어요.' : '주법 더미가 비어 있어요. “새 주법 만들기”를 눌러 주세요.')); return; }
      all.forEach((p) => {
        const has = cur.pset.includes(p.id);
        const c = patCard(p); if (has) { c.classList.add('added'); c.append(mk('span', 'badge', '✓ 추가됨')); }
        c.onclick = () => { if (has) return; cur.pset.push(p.id); if (!cur.defPat) cur.defPat = p.id; render(false); };
        list.append(c);
      });
    };
    inp.addEventListener('input', () => { rdQ = inp.value; fill(); });
    fill();
    const close = mk('button', '', '닫기'); close.onclick = () => { rdOpen = false; drawRDump(); $('#rdbtn').classList.remove('on'); };
    const hd = mk('div', 'row'); hd.append(inp, close); inp.style.flex = '1'; inp.style.margin = '0';
    pk.append(mk('div', 'lab', '주법을 눌러 이 곡에 추가하세요 (여러 개 가능)'), hd, list);
    box.append(pk);
  }
  let dumpOpen = false, dumpQ = '';
  function drawDump() {
    const box = $('#cdump'); box.hidden = !dumpOpen; box.replaceChildren();
    $('#cdbtn').classList.toggle('on', dumpOpen);
    if (!dumpOpen) return;
    const pk = mk('div', 'picker');
    const inp = mk('input', 'search'); inp.placeholder = '코드 이름으로 찾기'; inp.value = dumpQ; inp.autocomplete = 'off';
    const list = mk('div', 'pklist');
    const fill = () => {
      list.replaceChildren();
      const gs = G.groupedChords(dumpQ);
      if (!gs.length) { list.append(mk('span', 'hint', chords().length ? '검색 결과가 없어요.' : '코드 더미가 비어 있어요. 위 입력칸에 코드 이름을 적어 추가하거나, 코드 탭에서 먼저 만들어 주세요.')); return; }
      gs.forEach((g) => {
        const has = cur.cset.some((s) => s.name === g.name);
        const d = mk('button', 'pkcard' + (has ? ' added' : ''));
        const m = mk('div', 'mini'); m.append(G.diagram(g.forms[0], ''));
        d.append(mk('b', '', g.name), m, mk('small', '', has ? '✓ 추가됨' : g.forms.length > 1 ? `폼 ${g.forms.length}개` : ''));
        d.onclick = () => { if (has) return; cur.cset.push({ id: uid(), name: g.name, form: g.forms[0].id }); render(false); };
        list.append(d);
      });
    };
    inp.addEventListener('input', () => { dumpQ = inp.value; fill(); });
    fill();
    const close = mk('button', '', '닫기'); close.onclick = () => { dumpOpen = false; drawDump(); };
    const hd = mk('div', 'row'); hd.append(inp, close); inp.style.flex = '1'; inp.style.margin = '0';
    pk.append(mk('div', 'lab', '코드를 눌러 이 곡에 추가하세요 (여러 개 가능 · 기본 폼이 연결돼요)'), hd, list);
    box.append(pk);
  }
  function drawPicker(sl) {
    const pk = mk('div', 'picker');
    const inp = mk('input', 'search'); inp.placeholder = `코드폼 더미에서 찾기 (이름·그룹)`; inp.value = pickQ; inp.autocomplete = 'off';
    const list = mk('div', 'pklist');
    const fill = () => {
      list.replaceChildren();
      const all = chords().filter((c) => G.matchQ(pickQ, `${c.name} ${c.group || ''}`)).sort((a, b) => (b.name === sl.name) - (a.name === sl.name));
      if (!all.length) { list.append(mk('span', 'hint', chords().length ? '검색 결과가 없어요.' : '코드폼 더미가 비어 있어요. “이 곡용으로 새로 만들기”를 눌러 주세요.')); return; }
      all.forEach((c) => {
        const d = mk('button', 'pkcard' + (c.name === sl.name ? ' same' : ''));
        const m = mk('div', 'mini'); m.append(G.diagram(c));
        d.append(m, mk('small', '', c.main ? '★ 기본' : c.base > 1 ? `${c.base}프렛~` : ''));
        d.onclick = () => { sl.form = c.id; pickFor = null; render(false); };
        list.append(d);
      });
    };
    inp.addEventListener('input', () => { pickQ = inp.value; fill(); });
    fill();
    const close = mk('button', '', '닫기'); close.onclick = () => { pickFor = null; drawSlots(); };
    const hd = mk('div', 'row'); hd.append(inp, close); inp.style.flex = '1'; inp.style.margin = '0';
    pk.append(mk('div', 'lab', `“${sl.name}”에 연결할 코드폼을 고르세요 (이름이 같은 폼이 먼저 나와요)`), hd, list);
    return pk;
  }
  function drawPalette() {
    const pbox = $('#ppal'); pbox.replaceChildren();
    if (!cur.cset.length) { pbox.append(mk('span', 'hint', '① 코드 탭에서 이 곡의 코드를 먼저 등록해 주세요.')); return; }
    cur.cset.forEach((sl) => {
      const b = mk('button', 'palchip' + (formOf(sl) ? '' : ' nolink'), sl.name);
      b.onclick = () => { if (!cur.defPat) return G.toast('② 주법 탭에서 주법을 먼저 만들어 주세요'); cur.bars.push({ chord: sl.id, pat: cur.defPat, label: '' }); sel = cur.bars.length - 1; render(false); };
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
    cur.cset.forEach((c) => r1.append(btn(c.name, () => { b.chord = c.id; render(); }, b.chord === c.id ? 'on' : '')));
    const r1b = mk('div', 'row'); r1b.append(mk('span', 'lab', '뒤 코드'));
    r1b.append(btn('없음', () => { delete b.chord2; delete b.split; render(); }, !b.chord2 ? 'on' : ''));
    cur.cset.forEach((c) => r1b.append(btn(c.name, () => { b.chord2 = c.id; render(); }, b.chord2 === c.id ? 'on' : '')));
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
    const head = mk('div', 'sh2'); head.textContent = `${sel + 1}번째 마디 고치기`;
    const sec1 = mk('div', 'sec'); sec1.append(r1, r1b); if (rsplit) sec1.append(rsplit);
    const sec2 = mk('div', 'sec'); sec2.append(r2, r3);
    ctl.append(head, sec1, sec2);
  }
  function drawPrev(target) {
    const box = $(typeof target === 'string' ? target : '#sprev'); box.replaceChildren();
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
    ensure(); applyTab(); if (redrawTop) fillTop(); drawSlots(); drawDump(); drawRhythm(); drawPalette(); drawBars(); drawPrev(); persist();
  }
  const openSong = (s) => { cur = s; sel = 0; pickFor = null; vcOpen = false; stab = cur.cset.length ? (cur.pset.length ? 'b' : 'r') : 'c'; G.go('sview'); };
  $('#snew').onclick = () => { const s = newSong(); s.title = '새 곡'; songs.push(s); persist(); cur = s; sel = 0; pickFor = null; stab = 'c'; G.go('songs'); };
  $('#sback').onclick = () => G.go('sview');
  $('#vback').onclick = () => G.go('slist');
  $('#vedit').onclick = () => G.go('songs');
  $('#vprint').onclick = () => window.print();
  let vcOpen = false;
  function drawVCodes() {
    const box = $('#vcodes'); box.hidden = !vcOpen; box.replaceChildren();
    $('#vchords').classList.toggle('on', vcOpen);
    if (!vcOpen) return;
    const t = mk('div', 'vch'); t.append(mk('b', '', `이 곡의 코드 ${cur.cset.length}개`));
    const tg = mk('button', '', G.labelText() + ' ⟳'); tg.onclick = () => { G.nextLabel(); drawVCodes(); };
    t.append(tg);
    const grid = mk('div', 'slgrid vcgrid');
    if (!cur.cset.length) grid.append(mk('span', 'hint', '등록된 코드가 없어요. 수정 화면에서 추가해 주세요.'));
    cur.cset.forEach((sl) => {
      const f = formOf(sl), c = mk('div', 'slmini' + (f ? '' : ' no'));
      const m = mk('div', 'mini');
      if (f) m.append(G.diagram(f, '')); else m.append(mk('span', 'nolinktxt', '폼 없음'));
      c.append(mk('b', '', sl.name), m); grid.append(c);
    });
    box.append(t, grid);
  }
  $('#vchords').onclick = () => { vcOpen = !vcOpen; drawVCodes(); };
  G.onView = () => { if (!cur) return G.go('slist'); ensure(); drawVCodes(); drawPrev('#vprev'); };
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
  $('#rnew').onclick = () => G.go('pats', { id: cur.id, title: cur.title, newPat: true });
  $('#rdbtn').onclick = () => { rdOpen = !rdOpen; rdQ = ''; drawRDump(); $('#rdbtn').classList.toggle('on', rdOpen); };
  const doAdd = () => { const i = $('#cadd'); const t = i.value; i.value = ''; addSlots(t); i.focus(); };
  $('#caddbtn').onclick = doAdd;
  $('#cdbtn').onclick = () => { dumpOpen = !dumpOpen; dumpQ = ''; drawDump(); };
  $('#cadd').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) doAdd(); });
  let stab = 'c';
  function applyTab() {
    document.querySelectorAll('#p-songs [data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== stab; });
    document.querySelectorAll('[data-s]').forEach((b) => b.classList.toggle('on', b.dataset.s === stab));
  }
  const goTab = (t) => { stab = t; applyTab(); window.scrollTo(0, 0); };
  document.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => goTab(b.dataset.s)));
  $('#sclear').onclick = () => { if (!cur.bars.length || confirm('이 곡의 마디를 모두 지울까요?')) { cur.bars = []; sel = 0; render(); } };
  G.onSongs = () => { if (!cur) return G.go('slist'); render(); };
})();
