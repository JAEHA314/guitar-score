(() => {
  'use strict';
  const G = window.GS;
  const $ = (s) => document.querySelector(s);
  const KEY = 'gs.songs';
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); if (Array.isArray(v)) return v; } catch (e) {} return []; };
  const migrate = (s) => {
    if (!Array.isArray(s.pats)) {
      let old = []; try { const v = JSON.parse(localStorage.getItem('gs.pats')); if (Array.isArray(v)) old = v; } catch (e) {}
      const ids = new Set([...(s.pset || []), ...(s.bars || []).map((b) => b.pat), s.defPat].filter(Boolean));
      s.pats = old.filter((q) => ids.has(q.id)).map((q) => JSON.parse(JSON.stringify(q)));
      delete s.pset;
    }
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
  const migChg = (s) => {
    (s.bars || []).forEach((b) => { // 예전 '중간에 한 번 바뀌는 코드'(chord2/split) → 여러 번 바뀔 수 있는 chg 목록으로
      if (b.chord2) {
        const p = (s.pats || []).find((x) => x.id === b.pat), n = p ? p.steps.length : 0;
        let k = b.split;
        if (!(k >= 1 && k < n)) { k = n; if (p) { let acc = 0; const half = ({ '4/4': 16, '3/4': 12, '2/4': 8, '6/8': 12 }[p.ts] || 16) / 2; for (let i = 0; i < n; i++) { if (acc >= half) { k = i; break; } acc += p.steps[i].u; } } }
        if (k >= 1 && k < n) b.chg = [{ k, c: b.chord2 }];
      }
      delete b.chord2; delete b.split;
    });
    return s;
  };
  let songs = load().map(migrate).map(migChg).map((s) => { (s.cset || []).forEach((sl) => { if (sl.name) sl.name = window.fixChordName(sl.name); }); return s; }), cur = null, sel = 0, msel = new Set(), anc = 0;
  try { localStorage.setItem(KEY, JSON.stringify(songs)); } catch (e) {}
  // ---- 되돌리기(⌘Z) / 다시 실행(⌘⇧Z): 곡을 열어 둔 동안의 변경 기록 ----
  const keyOf = (e) => (/^Key[A-Z]$/.test(e.code || '') ? e.code.slice(3).toLowerCase() : String(e.key || '').toLowerCase());   // 한글 키보드여도 눌린 자판 위치(영문 글자)로 인식
  let hist = null, restoring = false;
  const snapOf = () => { const o = JSON.parse(JSON.stringify(cur)); delete o.ts; return JSON.stringify(o); };
  function histInit() { hist = cur ? { id: cur.id, stack: [snapOf()], idx: 0 } : null; }
  function histPush() {
    if (!cur || restoring) return; if (!hist || hist.id !== cur.id) histInit();
    const j = snapOf(); if (j === hist.stack[hist.idx]) return;
    hist.stack.length = hist.idx + 1; hist.stack.push(j); if (hist.stack.length > 150) hist.stack.shift(); hist.idx = hist.stack.length - 1;
  }
  const persist = () => { histPush(); if (cur) cur.ts = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(songs)); } catch (e) { G.toast('저장 공간이 부족해요'); } };
  G.songTitle = (id) => ((songs.find((s) => s.id === id) || {}).title || '');
  const newSong = () => ({ id: uid(), title: '', artist: '', capo: 0, defPat: null, cset: [], pats: [], bars: [] });
  const chords = () => G.getChords();
  const pats = () => (cur ? cur.pats : []);
  const slotOf = (id) => cur && cur.cset.find((x) => x.id === id);
  const formOf = (sl) => sl && sl.form ? chords().find((c) => c.id === sl.form) : null;
  const chordOf = (id) => { const sl = slotOf(id); if (!sl) return id ? undefined : { ...EMPTY_CH, name: '' }; const f = formOf(sl); return f ? { ...f, name: slLabel(sl) } : { ...EMPTY_CH, name: slLabel(sl) }; };
  const patOf = (id) => pats().find((p) => p.id === id);
  G.getPat = (id) => patOf(id);
  const bpat = (b) => patOf(b.pat) || b.pc || null;   // 주법이 삭제돼 연결이 끊긴 마디는 자기 복사본(pc)으로 그대로 표시
  const EMPTY_CH = { name: '?', frets: Array(6).fill(null), base: 1, barre: null };
  const REST_PAT = { name: '(없음)', ts: '4/4', steps: [{ u: 16, k: 'r', rows: [] }] };
  const opt = (v, t) => { const o = document.createElement('option'); o.value = v; o.textContent = t; return o; };
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };

  function patOptions() { return pats().map((p) => opt(p.id, `${p.name} (${p.ts})`)); }
  function ensure() {
    if (!cur.defPat || !patOf(cur.defPat)) cur.defPat = (cur.pats[0] || {}).id || null;
    if (sel >= cur.bars.length) sel = Math.max(0, cur.bars.length - 1);
  }
  function fillTop() {
    if (document.activeElement !== $('#stitle')) $('#stitle').value = cur.title;
    if (document.activeElement !== $('#sartist')) $('#sartist').value = cur.artist;
    if (document.activeElement !== $('#scapo')) $('#scapo').value = cur.capo || '';
    if (document.activeElement !== $('#stempo')) $('#stempo').value = cur.tempo || ''; syncTempoHint();
    { const k = $('#skey'); if (k) k.value = String(cur.key || 0); }
    $('#bcount').textContent = cur.bars.length ? `· 총 ${cntBars()}마디` : '';
    syncTuning();
    $('#sdefpat').replaceChildren(...patOptions());
    if (cur.defPat) $('#sdefpat').value = cur.defPat;
    $('#rdefrow').hidden = true;
  }
  let pickFor = null, pickQ = '';
  const parseNames = (t) => t.split(/[\s,;|]+/).map((x) => x.trim()).filter(Boolean).map((x) => window.fixChordName(x).slice(0, 14));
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
  const CIRC = '①②③④⑤⑥⑦⑧⑨⑩';
  const slLabel = (sl) => { const same = cur.cset.filter((s) => s.name === sl.name); return same.length > 1 ? sl.name + ' ' + (CIRC[same.indexOf(sl)] || same.indexOf(sl) + 1) : sl.name; };
  function drawSlots() {
    const box = $('#cslots'); box.replaceChildren();
    if (!cur.cset.length) { box.append(mk('span', 'hint', '아직 등록한 코드가 없어요.')); return; }
    if (!cur.cset.some((s) => s.id === selSlot)) selSlot = null;
    const grid = mk('div', 'slgrid');
    const mkCard = (sl, alt) => {
      const f = formOf(sl);
      const card = mk('button', 'slmini' + (f ? '' : ' no') + (sl.id === selSlot ? ' sel' : ''));
      const m = mk('div', 'mini');
      if (f) m.append(G.diagram(f, '')); else m.append(mk('span', 'nolinktxt', '폼 없음'));
      card.append(mk('b', '', alt ? slLabel(sl).slice(sl.name.length).trim() : slLabel(sl)), m);
      card.onclick = () => { selSlot = selSlot === sl.id ? null : sl.id; if (pickFor !== selSlot) pickFor = null; drawSlots(); };
      return card;
    };
    let dragNm = null;
    const dragify = (el, nm) => {   // 끌어서 코드 순서 바꾸기 (이름이 같은 코드는 함께 이동)
      el.draggable = true; el.classList.add('slitem'); el.dataset.nm = nm;
      el.ondragstart = (e) => { dragNm = nm; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', nm); } catch (x) { /* noop */ } setTimeout(() => el.classList.add('drag'), 0); };
      el.ondragend = () => { dragNm = null; grid.querySelectorAll('.slitem').forEach((x) => x.classList.remove('drag', 'drop-l', 'drop-r')); };
      el.ondragover = (e) => { if (dragNm === null || dragNm === nm) return; e.preventDefault(); const r = el.getBoundingClientRect(), left = e.clientX < r.left + r.width / 2; el.classList.toggle('drop-l', left); el.classList.toggle('drop-r', !left); };
      el.ondragleave = () => el.classList.remove('drop-l', 'drop-r');
      const moveTo = (from, left, tn) => {
        const names = [...new Set(cur.cset.map((x) => x.name))].filter((x) => x !== from); names.splice(names.indexOf(tn || nm) + (left ? 0 : 1), 0, from);
        cur.cset = names.flatMap((n) => cur.cset.filter((x) => x.name === n)); render(false);
      };
      el.ondrop = (e) => {
        if (dragNm === null || dragNm === nm) return; e.preventDefault();
        const r = el.getBoundingClientRect(), left = e.clientX < r.left + r.width / 2, from = dragNm; dragNm = null; moveTo(from, left);
      };
      // 손가락(아이패드·아이폰): 길게 누른 뒤 끌기
      let timer = null, on = false, sx = 0, sy = 0, tgt = null, tleft = true;
      const clear = () => { grid.querySelectorAll('.slitem').forEach((x) => x.classList.remove('drag', 'drop-l', 'drop-r')); };
      const finish = () => { clearTimeout(timer); timer = null; el.draggable = true; el.classList.remove('drag'); };
      el.addEventListener('touchstart', (e) => {
        if (e.touches.length !== 1) return; el.draggable = false; on = false; tgt = null; sx = e.touches[0].clientX; sy = e.touches[0].clientY;
        timer = setTimeout(() => { on = true; el.classList.add('drag'); if (navigator.vibrate) navigator.vibrate(8); }, 280);
      }, { passive: true });
      el.addEventListener('touchmove', (e) => {
        const t = e.touches[0];
        if (!on) { if (Math.abs(t.clientX - sx) > 8 || Math.abs(t.clientY - sy) > 8) finish(); return; }
        e.preventDefault();
        const u = document.elementFromPoint(t.clientX, t.clientY), it = u && u.closest ? u.closest('.slitem') : null;
        clear(); el.classList.add('drag'); tgt = null;
        if (it && it !== el && grid.contains(it)) { const r = it.getBoundingClientRect(); tleft = t.clientX < r.left + r.width / 2; it.classList.add(tleft ? 'drop-l' : 'drop-r'); tgt = it; }
      }, { passive: false });
      const end = (e) => {
        const was = on, to = tgt; on = false; tgt = null; finish(); clear();
        if (was) { el._noClick = true; setTimeout(() => { el._noClick = false; }, 400); if (e.type === 'touchend' && to && to.dataset.nm) { moveTo(nm, tleft, to.dataset.nm); } }
      };
      el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
      el.addEventListener('click', (e) => { if (el._noClick) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
      el.addEventListener('contextmenu', (e) => { if (timer || on) e.preventDefault(); });
    };
    [...new Set(cur.cset.map((s) => s.name))].forEach((nm) => {   // 이름이 같은 코드는 한 카드로 묶어서 보여줌
      const grp = cur.cset.filter((s) => s.name === nm);
      if (grp.length === 1) { const c = mkCard(grp[0], false); dragify(c, nm); grid.append(c); return; }
      const w = mk('div', 'slgrp'); w.style.gridColumn = 'span ' + Math.min(grp.length, 4);
      const row = mk('div', 'grow'); grp.forEach((sl) => row.append(mkCard(sl, true)));
      w.append(mk('b', '', nm), row); dragify(w, nm); grid.append(w);
    });
    box.append(grid);
    const sl = cur.cset.find((s) => s.id === selSlot);
    if (!sl) return;
    const f = formOf(sl);
    const panel = mk('div', 'slpanel');
    panel.append(mk('b', 'slname', slLabel(sl) + (f ? '' : '  — 코드폼이 아직 연결되지 않았어요')));
    const act = mk('div', 'slact');
    const btn = (t, fn, cls = '') => { const e = mk('button', cls, t); e.onclick = fn; return e; };
    act.append(
      btn(f ? '다른 폼 고르기' : '더미에서 고르기', () => { pickFor = pickFor === sl.id ? null : sl.id; pickQ = ''; drawSlots(); }),
      btn('이 곡용으로 새로 만들기', () => G.go('chords', { id: cur.id, title: cur.title, slot: sl.id, name: sl.name })),
    );
    act.append(btn('＋ 같은 코드, 다른 폼 추가', () => {
      const n = { id: uid(), name: sl.name, form: null }; cur.cset.splice(cur.cset.indexOf(sl) + 1, 0, n); selSlot = n.id; pickFor = n.id; pickQ = ''; render(false);
    }));
    if (f) act.append(btn('폼 수정', () => G.go('chords', { id: cur.id, title: cur.title, formId: f.id })), btn('연결 해제', () => { sl.form = null; render(false); }));
    act.append(
      btn('이름 변경', () => { const v = window.fixChordName((prompt('코드 이름', sl.name) || '').trim()); if (v && !cur.cset.some((x) => x !== sl && x.name === v)) { sl.name = v.slice(0, 14); render(false); } }),
      btn('삭제', () => { const n = cur.bars.filter((b) => b.chord === sl.id || (b.chg || []).some((x) => x.c === sl.id)).length; if (n) return G.toast(`마디 ${n}개에서 쓰고 있어요. 먼저 그 마디를 지우거나 다른 코드로 바꿔 주세요`); cur.cset = cur.cset.filter((x) => x !== sl); selSlot = null; render(false); }, 'danger'));
    panel.append(act);
    if (pickFor === sl.id) panel.append(drawPicker(sl));
    box.append(panel);
  }
  // ---- ② 주법 (곡 안에서만 존재) ----
  let selPat = null, rdOpen = false;
  const previewCh = () => { for (const sl of cur.cset) { const f = formOf(sl); if (f) return { ...f, name: sl.name }; } return { name: 'Am (예시)', frets: ['x', 0, 2, 2, 1, 0], base: 1, barre: null }; };
  G.savePat = (songId, rec) => { const s = songs.find((x) => x.id === songId); if (!s) return; const i = s.pats.findIndex((x) => x.id === rec.id); if (i >= 0) s.pats[i] = rec; else s.pats.push(rec); if (!s.defPat) { s.defPat = rec.id; s.bars.forEach((b) => { if (!b.pat && !b.free) b.pat = rec.id; }); } cur = s; persist(); };
  G.delPat = (songId, patId) => {
    const s = songs.find((x) => x.id === songId); if (!s) return '';
    const p0 = s.pats.find((x) => x.id === patId);
    s.bars.forEach((b) => { if (b.pat === patId) { if (!b.free && p0) b.pc = JSON.parse(JSON.stringify(p0)); b.pat = null; } });   // 연결만 끊고 악보 모양은 유지
    s.pats = s.pats.filter((x) => x.id !== patId); if (s.defPat === patId) s.defPat = null; cur = s; persist(); return '';
  };
  const loadBase = () => { try { return JSON.parse(localStorage.getItem('gs.basepats') || '[]'); } catch (e) { return []; } };
  const saveBase = (a) => { try { localStorage.setItem('gs.basepats', JSON.stringify(a)); } catch (e) { G.toast('저장하지 못했어요'); } };
  function patCard(p) {
    const d = mk('button', 'rcard');
    d.append(mk('b', '', p.name || '(이름 없음)'), mk('small', '', p.ts), G.tabSVG(p, [previewCh()]));
    return d;
  }
  function drawRhythm() {
    const box = $('#rlist'); box.replaceChildren();
    document.querySelectorAll('#p-songs .rpanel').forEach((x) => x.remove());
    $('#rdbtn').classList.toggle('on', rdOpen);
    const list = cur.pats;
    if (!list.length) box.append(mk('span', 'hint', '아직 이 곡의 주법이 없어요'));
    if (!list.some((p) => p.id === selPat)) selPat = null;
    list.forEach((p) => {
      const c = patCard(p); if (p.id === selPat) c.classList.add('sel');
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
        btn(loadBase().some((x) => x.name === p.name) ? '기본 주법 갱신' : '기본 주법에 등록', () => {
          const a = loadBase(), q = JSON.parse(JSON.stringify(p)); q.id = 'my' + uid(); const i = a.findIndex((x) => x.name === p.name);
          if (i >= 0) a[i] = q; else a.push(q); saveBase(a); G.toast(`“${p.name}” 주법을 기본 주법에 ${i >= 0 ? '갱신' : '등록'}했어요`); drawRhythm();
        }),
        btn('복제', () => { const q = JSON.parse(JSON.stringify(p)); q.id = uid(); q.name = p.name + ' 복사'; cur.pats.push(q); selPat = q.id; render(false); }),
        btn('삭제', () => { if (!confirm(`“${p.name}” 주법을 삭제할까요?`)) return; const err = G.delPat(cur.id, p.id); if (err) return G.toast(err); selPat = null; render(false); }, 'danger'));
      panel.append(act); box.after(panel);
    }
    drawRDump();
  }
  function drawRDump() {
    const box = $('#rdump'); box.hidden = !rdOpen; box.replaceChildren();
    if (!rdOpen) return;
    const pk = mk('div', 'picker');
    const addTo = (list, arr, mine) => arr.forEach((p) => {
      const has = cur.pats.some((x) => x.name === p.name);
      const c = patCard(p); if (has) { c.classList.add('added'); c.append(mk('span', 'badge', '✓ 가져옴')); }
      if (mine) {
        const x = mk('span', 'rmx', '✕'); x.title = '기본 주법에서 빼기';
        x.onclick = (e) => { e.stopPropagation(); if (!confirm(`“${p.name}”을(를) 기본 주법에서 뺄까요? (곡 안의 주법은 그대로예요)`)) return; saveBase(loadBase().filter((y) => y.id !== p.id)); drawRDump(); drawRhythm(); };
        c.append(x);
      }
      c.onclick = () => { if (has) return; const q = JSON.parse(JSON.stringify(p)); q.id = uid(); cur.pats.push(q); if (!cur.defPat) cur.defPat = q.id; render(false); };
      list.append(c);
    });
    const mine = loadBase();
    const list = mk('div', 'rgrid'); addTo(list, G.SEED, false);
    const mylist = mk('div', 'rgrid'); addTo(mylist, mine, true);
    const close = mk('button', '', '닫기'); close.onclick = () => { rdOpen = false; drawRDump(); $('#rdbtn').classList.remove('on'); };
    const hd = mk('div', 'row'); hd.append(mk('div', 'lab', '기본 주법을 눌러 이 곡으로 가져오세요 (가져온 뒤 자유롭게 고칠 수 있어요)'), close); hd.style.justifyContent = 'space-between';
    pk.append(hd, mk('div', 'lab', '내 기본 주법'));
    if (mine.length) pk.append(mylist); else pk.append(mk('span', 'hint', '아직 없어요. 곡 안의 주법을 눌러 “기본 주법에 등록”을 누르면 여기에 쌓여요.'));
    pk.append(mk('div', 'lab', '기본 제공'), list); box.append(pk);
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
    // (코드가 없을 때 안내 문구는 표시하지 않음)
    cur.cset.forEach((sl) => {
      const b = mk('button', 'palchip' + (formOf(sl) ? '' : ' nolink'), slLabel(sl));
      b.onclick = () => { cur.bars.push({ chord: sl.id, pat: null, label: '' }); sel = cur.bars.length - 1; msel.clear(); anc = sel; render(false); };
      pbox.append(b);
    });
    const pe = mk('button', 'palchip nolink paladd', '＋'); pe.title = '코드 정보가 없는 빈 마디 추가'; pe.setAttribute('aria-label', '빈 마디 추가'); pe.onclick = () => { cur.bars.push({ chord: null, pat: null, label: '' }); sel = cur.bars.length - 1; msel.clear(); anc = sel; render(false); }; pbox.append(pe);
  }
  let labOpen = false, dragIdx = null, lbOpen = false, lyDrag = false, lyStart = null, lyR = null;
  let lyPending = false, lyMode = false;
  document.addEventListener('focusout', (e) => { if (!lyPending) return; const n = e.relatedTarget; if (n && n.classList && n.classList.contains('lyov')) return; lyPending = false; setTimeout(() => { if (!document.activeElement || !document.activeElement.classList.contains('lyov')) drawPrev('#bprev', true); }, 0); });
  // 다음/이전 '음표 위치' 칸 (음표 사이 칸은 직접 클릭해서 입력)
  const lyNext = (i, n) => { const a = lyAll(), k = a.indexOf(i); return a.slice(k + 1).filter((x) => x.dataset.note).slice(0, n); };
  const lyPrev = (i) => { const a = lyAll(), k = a.indexOf(i); return a.slice(0, k).reverse().find((x) => x.dataset.note); };
  const lyAll = () => [...document.querySelectorAll('#bprev .lyov')];
  function lyClear() { lyR = null; lyAll().forEach((x) => x.classList.remove('lysel')); const sp = $('#bprev'); if (sp) sp.classList.remove('ranging'); }
  function lySetRange(a, b) {
    lyR = [a, b]; lyAll().forEach((x, k) => x.classList.toggle('lysel', k >= a && k <= b)); $('#bprev').classList.add('ranging');
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); const s = window.getSelection(); if (s) s.removeAllRanges();
  }
  const lyCopyText = () => lyAll().slice(lyR[0], lyR[1] + 1).map((x) => x.value.trim()).filter(Boolean).join(' ');
  document.addEventListener('mousedown', (e) => {
    lyClear(); const t = e.target; const inp = t.classList && t.classList.contains('lyov');
    lyDrag = !!(inp || (t.closest && t.closest('.lyedit'))); lyStart = inp ? t : null;
  });
  document.addEventListener('mouseup', () => { lyDrag = false; });
  document.addEventListener('keydown', (e) => {
    if (!lyR) return; const mod = e.metaKey || e.ctrlKey, k = keyOf(e);
    if (e.key === 'Escape') { lyClear(); return; }
    if (mod && (k === 'c' || k === 'x')) {
      e.preventDefault(); const txt = lyCopyText(), n = lyR[1] - lyR[0] + 1;
      try { navigator.clipboard.writeText(txt); } catch (x) { /* noop */ }
      if (k === 'x') lyAll().slice(lyR[0], lyR[1] + 1).forEach((x) => x._set(''));
      G.toast(`가사 ${n}칸을 ${k === 'x' ? '잘라냈어요' : '복사했어요'}`); if (k === 'x') { lyClear(); drawPrev('#bprev', true); }
    } else if (!mod && (e.key === 'Backspace' || e.key === 'Delete')) {
      e.preventDefault(); const n = lyR[1] - lyR[0] + 1; lyAll().slice(lyR[0], lyR[1] + 1).forEach((x) => x._set('')); lyClear(); drawPrev('#bprev', true); G.toast(`가사 ${n}칸을 지웠어요`);
    }
  });
  document.addEventListener('paste', (e) => {
    if (!lyR) return; const txt = (e.clipboardData && e.clipboardData.getData('text')) || ''; if (!txt.trim()) return; e.preventDefault();
    const ws = txt.trim().split(/\s+/), a = lyAll(), s0 = lyR[0], ns = a.filter((x, k) => k >= s0 && x.dataset.note);
    ws.forEach((x, n) => { if (ns[n]) ns[n]._set(x === '_' ? '' : x); }); lyClear(); drawBars(); drawPrev('#bprev', true); G.toast('가사를 붙여 넣었어요');
  });
  const picked = () => { const a = [...msel].filter((i) => i < cur.bars.length).sort((x, y) => x - y); return a.length ? a : [Math.min(sel, cur.bars.length - 1)]; };
  function moveBars(idxs, t) { // t: 끼워 넣을 위치(원래 배열 기준, 그 앞에 삽입)
    const set = new Set(idxs), moved = idxs.map((i) => cur.bars[i]);
    const before = idxs.filter((i) => i < t).length;
    cur.bars = cur.bars.filter((_, i) => !set.has(i));
    const at = t - before; cur.bars.splice(at, 0, ...moved);
    msel = new Set(moved.map((_, k) => at + k)); sel = at; anc = at; render(false);
  }
  // 악보 위의 마디 영역(투명 버튼)에 선택/드래그 동작 연결
  function bindBar(d, i) {
    d.onclick = (e) => {
      const plain = !(e.shiftKey || e.metaKey || e.ctrlKey);
      if (patMode && pptool && plain) {   // 주법 넣기: 고른 주법을 이 마디(여러 마디를 골랐다면 그 마디들)에 넣기
        const ids = picked().includes(i) && picked().length > 1 ? picked() : [i];
        if (ids.some((n) => cur.bars[n].free) && !confirm('직접 입력한 TAB이 사라져요. 계속할까요?')) return;
        ids.forEach((n) => { cur.bars[n].pat = pptool === 'rest' ? null : pptool; delete cur.bars[n].free; delete cur.bars[n].pc; });
        if (!picked().includes(i)) { msel = new Set(); sel = i; anc = i; }
        render(false); return;
      }
      if (e.shiftKey) { const a = Math.min(anc, i), z = Math.max(anc, i); msel = new Set(); for (let k = a; k <= z; k++) msel.add(k); sel = i; }
      else if (e.metaKey || e.ctrlKey) { const cp = new Set(picked()); if (cp.has(i) && cp.size > 1) cp.delete(i); else cp.add(i); msel = cp; sel = i; anc = i; }
      else { msel = new Set(); sel = i; anc = i; }
      render(false);
    };
    d.draggable = true;
    d.ondragstart = (e) => { if (!picked().includes(i)) { msel = new Set([i]); sel = i; anc = i; } dragIdx = picked(); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', 'bars'); } catch (x) { /* noop */ } setTimeout(() => d.classList.add('drag'), 0); };
    d.ondragend = () => { dragIdx = null; document.querySelectorAll('.bhit').forEach((x) => x.classList.remove('drag', 'drop-l', 'drop-r')); };
    d.ondragover = (e) => { if (!dragIdx) return; e.preventDefault(); const r = d.getBoundingClientRect(), left = e.clientX < r.left + r.width / 2; d.classList.toggle('drop-l', left); d.classList.toggle('drop-r', !left); };
    d.ondragleave = () => d.classList.remove('drop-l', 'drop-r');
    d.ondrop = (e) => { if (!dragIdx) return; e.preventDefault(); const r = d.getBoundingClientRect(), left = e.clientX < r.left + r.width / 2; const idxs = dragIdx; dragIdx = null; moveBars(idxs, left ? i : i + 1); };
  }
  function drawBars() {
    $('#sbars').replaceChildren();
    $('#sbar').replaceChildren();
  }
  // ---- 악보 위에서 바로 고치기: 코드 칸 클릭 / 우클릭·더블클릭 메뉴 ----
  let pmenu = null;
  function closeMenu() { if (pmenu) { pmenu.remove(); pmenu = null; } }
  function showMenu(x, y, build) {
    closeMenu(); const m = mk('div', 'pmenu'); build(m); document.body.append(m); pmenu = m;
    const r = m.getBoundingClientRect(); m.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px'; m.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
  }
  document.addEventListener('mousedown', (e) => { if (pmenu && !pmenu.contains(e.target)) closeMenu(); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });

  /* ---------- TAB 직접 입력 (마디 단위) ---------- */
  // bar.free = { ts, cells: [{ c: 칸(16분음표 단위), s: 줄(0=6번줄 … 5=1번줄), f: 프렛 또는 'x', t: 기법 }], pm: [팜뮤트 칸] }
  function freePat(b) {
    const F = b.free, ts = F.ts || '4/4', len = G.TS[ts].len;
    const cols = [...new Set(F.cells.map((c) => c.c))].sort((x, y) => x - y), steps = [];
    if (!cols.length) return { id: 'free', name: '직접 입력', ts, steps: [{ u: len, k: 'r', rows: [], hide: true }] };
    if (cols[0] > 0) steps.push({ u: cols[0], k: 'r', rows: [], hide: true });
    cols.forEach((c, i) => {
      const nx = i + 1 < cols.length ? cols[i + 1] : len, gap = Math.max(1, nx - c); let cs = F.cells.filter((z) => z.c === c), dm = Math.max(...cs.map((z) => z.d || 0)), d = dm ? Math.min(dm, gap) : gap;
      if (cs.every((z) => z.f === 'r')) { steps.push({ u: d, du: dm || undefined, k: 'r', rows: [] }); if (gap - d > 0) steps.push({ u: gap - d, k: 'r', rows: [], hide: true }); return; }   // 쉼표 칸
      cs = cs.filter((z) => z.f !== 'r');
      steps.push({ u: d, du: dm || undefined, k: 'n', rows: [], fr: cs.sort((x, y) => x.s - y.s).map((z) => ({ str: z.s, fret: z.f, t: z.t || '', bn: z.bn, br: z.br, bp: z.bp, bf: z.bf, rl: z.rl })), pm: (F.pm || []).includes(c), vib: (F.vib || []).includes(c) });
      if (gap - d > 0) steps.push({ u: gap - d, k: 'r', rows: [], hide: true });   // 빈 자리는 쉼표로 그리지 않음 (박 위치만 유지)
    });
    return { id: 'free', name: '직접 입력', ts, steps };
  }
  function materialize(b) {
    const p = bpat(b) || REST_PAT, ch = chordOf(b.chord) || EMPTY_CH, cells = []; let t = 0;
    p.steps.forEach((s, k) => {
      let use = ch; chgOf(b).forEach((x) => { if (k >= x.k) use = chordOf(x.c) || use; });
      G.stepNotes(s, use).forEach((n) => { if (typeof n.fret === 'number') cells.push({ c: t, s: n.str, f: n.fret, d: s.u }); });
      t += s.u;
    });
    return { ts: p.ts, cells, pm: [] };
  }
  function histInit0(s) { hist = { id: s.id, stack: [(() => { const o = JSON.parse(JSON.stringify(s)); delete o.ts; return JSON.stringify(o); })()], idx: 0 }; }
  function histGo(d) {
    if (!cur || !hist || hist.id !== cur.id) return G.toast(d < 0 ? '되돌릴 내용이 없어요' : '다시 실행할 내용이 없어요');
    const n = hist.idx + d; if (n < 0 || n >= hist.stack.length) return G.toast(d < 0 ? '더 이상 되돌릴 수 없어요' : '다시 실행할 내용이 없어요');
    hist.idx = n; const o = JSON.parse(hist.stack[n]); restoring = true;
    try {
      Object.keys(cur).forEach((k) => { if (k !== 'ts') delete cur[k]; }); Object.assign(cur, o);
      if (tcur.i >= cur.bars.length) tcur = { i: Math.max(0, cur.bars.length - 1), c: 0, s: NSTR() - 1 };
      msel = new Set(); sel = Math.min(sel, Math.max(0, cur.bars.length - 1)); selSlot = null; pickFor = null;
      render(true);
    } finally { restoring = false; }
    G.toast(d < 0 ? '되돌렸어요 (⌘⇧Z: 다시 실행)' : '다시 실행했어요');
  }
  document.addEventListener('keydown', (e) => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey || !cur || ($('#p-songs').hidden && $('#p-sview').hidden)) return;
    const k = keyOf(e); if (k !== 'z' && !(k === 'y' && e.ctrlKey)) return;
    const t = e.target; if (t && ((t.tagName === 'INPUT' && !/^(checkbox|radio|button|range)$/.test(t.type)) || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;   // 글자 입력 칸에서는 브라우저 기본 동작
    e.preventDefault(); e.stopPropagation(); histGo(k === 'y' || e.shiftKey ? 1 : -1);
    if (!$('#p-sview').hidden && G.onView) G.onView();   // 악보 보기에서 눌렀다면 보기 화면도 갱신
  }, true);
  /* ---------- 재생 ---------- */
  let lastPlay = null, playTarget = '#vprev', startBar = 0, metroOn = false, playRate = 1, countBars = 1;
  const TUN_OFF = { '하프': [-1, -1, -1, -1, -1, -1], '풀 스텝': [-2, -2, -2, -2, -2, -2], 'Drop D': [-2, 0, 0, 0, 0, 0], 'DADGAD': [-2, 0, 0, 0, -2, -2], 'Open G': [-2, -2, 0, 0, 0, -2], 'Open D': [-2, 0, 0, 1, -2, -2] };
  const tunOff = (t) => { const k = Object.keys(TUN_OFF).find((x) => t && t.includes(x)); return k ? TUN_OFF[k] : [0, 0, 0, 0, 0, 0]; };
  // ---- 템포 변화: cur.tmp = { 마디번호(0부터): { b: BPM, r: 점점 바뀌는 마디 수(없으면 바로) } } ----
  function tempoMap() {
    const base = cur.tempo > 0 ? cur.tempo : 100, tm = cur.tmp || {}, n = cur.bars.length, t = [], lab = {}; let T = base, ramp = null;
    for (let i = 0; i < n; i++) {
      const m = tm[i];
      if (m && m.b > 0) {
        const up = m.b > T, same = m.b === T;
        if (m.r > 1) { ramp = { from: T, to: m.b, s: i, R: m.r }; lab[i] = (same ? '' : up ? 'accel. ' : 'rit. ') + '♩ = ' + m.b; } else { ramp = null; T = m.b; lab[i] = '♩ = ' + m.b; }
      }
      if (ramp) { const j = i - ramp.s; if (j >= ramp.R) { T = ramp.to; ramp = null; t.push(T); } else t.push(ramp.from + (ramp.to - ramp.from) * (j + 0.5) / ramp.R); } else t.push(T);
    }
    return { t, lab };
  }
  // 곡 정보에 보여줄 템포: 템포 변화가 있으면 가장 낮은~가장 높은 값 (예: 79-179)
  function tempoText() {
    const v = []; if (cur.tempo > 0) v.push(cur.tempo); Object.keys(cur.tmp || {}).forEach((k) => { if (Number(k) < cur.bars.length && cur.tmp[k].b > 0) v.push(cur.tmp[k].b); });
    if (!v.length) return ''; const lo = Math.min(...v), hi = Math.max(...v); return lo === hi ? String(lo) : `${lo}-${hi}`;
  }
  function syncTempoHint() { const h = $('#stemporange'); if (!h || !cur) return; const t = tempoText(); h.textContent = cur.tmp && Object.keys(cur.tmp).length && t.includes('-') ? `템포 변화 ${t}` : ''; h.hidden = !h.textContent; }
  function tempoMenu(i, x, y) {
    const tm = tempoMap(), now = Math.round(tm.t[i] || (cur.tempo > 0 ? cur.tempo : 100)), mk0 = (cur.tmp || {})[i];
    showMenu(x, y, (m) => {
      m.append(mk('div', 'pm-t', `${dnoOf(i)}번 마디부터 템포`));
      const row = mk('div', 'pm-new'), inp = mk('input', ''); inp.type = 'text'; inp.inputMode = 'numeric'; inp.maxLength = 3; inp.value = String(mk0 ? mk0.b : now); inp.placeholder = 'BPM'; inp.autocomplete = 'off';
      inp.oninput = () => { inp.value = inp.value.replace(/\D/g, '').slice(0, 3); };
      let ramp = mk0 && mk0.r > 1 ? mk0.r : 0; const chips = mk('div', 'pm-w'), cb = [];
      [[0, '바로 바뀜'], [2, '2마디 동안 점점'], [4, '4마디 동안 점점'], [8, '8마디 동안 점점']].forEach(([v, t]) => { const e = mk('button', ramp === v ? 'on' : '', t); e.onclick = () => { ramp = v; cb.forEach((c) => c[0].classList.toggle('on', c[1] === ramp)); }; cb.push([e, v]); chips.append(e); });
      const go = mk('button', 'primary', '적용');
      const apply = () => { const v = Number(inp.value); if (!(v >= 20 && v <= 300)) return G.toast('템포는 20~300 사이로 적어 주세요'); closeMenu(); cur.tmp = cur.tmp || {}; cur.tmp[i] = ramp > 1 ? { b: v, r: ramp } : { b: v }; persist(); render(false); syncTempoHint(); G.toast(`${dnoOf(i)}번 마디부터 ♩ = ${v}`); };
      go.onclick = apply; inp.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); apply(); } };
      row.append(mk('span', 'tdl', '♩ ='), inp, go); m.append(row, chips);
      if (mk0) { const d = mk('button', 'linkbtn danger', '이 템포 변경 없애기'); d.onclick = () => { closeMenu(); delete cur.tmp[i]; if (!Object.keys(cur.tmp).length) delete cur.tmp; persist(); render(false); syncTempoHint(); }; m.append(d); }
      setTimeout(() => { inp.focus(); inp.select(); }, 30);
    });
  }
  function buildPlay() {
    const ids = playIds(); if (!ids.length || (ids.length === 1 && ids[0] === cur.ap)) return buildPlay1();
    const rs = ids.map((id) => withPart(id, buildPlay1)), base = rs[0];
    rs.slice(1).forEach((r) => { base.evs.push(...r.evs); base.total = Math.max(base.total, r.total); }); base.evs.sort((p, q) => p.t - q.t); return base;
  }
  function buildPlay1() {
    const pid = (curPart() || {}).id, isBass = NSTR() === 4, capo = isBass ? 0 : (cur.capo || 0), tun = isBass ? [0, 0, 0, 0, 0, 0] : tunOff(cur.tuning), evs = [], bars = [], beats = [], last = {}, pend = {};
    let t = 0, melPrev = null; const playMelOn = hasMel() && (tabless() || vmelOn);
    let toneNow = (curPart() || {}).tone || 'ac';
    const tmap = tempoMap().t;
    cur.bars.forEach((b, bi) => {
      const sp = 60 / (tmap[bi] || 100) / 4;
      if (b.tn) toneNow = b.tn;   // 이 마디부터 소리가 바뀜 (거친 ↔ 어쿠스틱)
      const p = b.free ? freePat(b) : (bpat(b) || REST_PAT), ch = chordOf(b.chord) || EMPTY_CH, T = G.TS[p.ts];
      bars.push(t); for (let q = 0; q < T.len; q += T.beat) beats.push({ t: t + q * sp, acc: q === 0 });
      let tp = 0;
      p.steps.forEach((s, k) => {
        let use = ch; chgOf(b).forEach((x) => { if (k >= x.k) use = chordOf(x.c) || use; });
        let ns = G.stepNotes(s, use); const dir = s.k === 'l' || s.k === 's' ? s.dir : s.roll, strum = s.k === 's' || s.k === 'l' || !!s.roll;
        if (dir && ns.length > 1) ns = ns.slice().sort((x, y) => (dir === 'U' ? y.str - x.str : x.str - y.str));
        const stag = s.k === 'l' ? 0.05 : strum ? 0.014 : 0;
        ns.forEach((n, j) => {
          const at = t + tp * sp + j * stag, base = (isBass ? [28, 33, 38, 43][n.str] : G.OPEN[n.str]) + tun[n.str] + capo;
          if (typeof n.fret !== 'number') { evs.push({ t: at, m: base, d: 0.08, x: true, p: pid, k: isBass ? 'b' : 'g', tn: toneNow }); return; }
          const m = base + n.fret;
          if (n.t === 't' && last[n.str]) { const l = last[n.str]; l.d = at + s.u * sp - l.t; l.strum = false; return; }
          const ev = { t: at, m, d: s.u * sp, pm: !!s.pm, strum, vib: !!s.vib, p: pid, k: isBass ? 'b' : 'g', tn: toneNow };
          const pd = pend[n.str]; if (pd) { ev.soft = true; if (pd.from !== undefined) ev.slide = pd.from - m; delete pend[n.str]; }
          if (n.t === 'h' || n.t === 'p') pend[n.str] = { soft: true }; else if (n.t === '/' || n.t === '\\') pend[n.str] = { soft: true, from: m };
          else if (n.t === 'b') ev.bend = { c: ({ '1/4': 50, '1/2': 100, '1': 200, '1 1/2': 300, '2': 400 }[n.bn || '1/2'] || 100), rel: !!n.br, bp: n.bf ? 0.08 : (n.bp === undefined ? 0.5 : n.bp), fast: !!n.bf }; else if (n.t === '~') ev.vib = true;
          last[n.str] = ev; evs.push(ev);
        });
        tp += s.u;
      });
      if (playMelOn) (b.mel || []).slice().sort((x, y) => x.c - y.c).forEach((n) => { if (n.r) { melPrev = null; return; } const m = G.mel.pitchOf(n); if (melPrev && melPrev.tie && (melPrev.m === m || melPrev.dia === n.dia) && t + n.c * sp >= melPrev.end - 0.002) { melPrev.ev.d = t + n.c * sp + n.d * sp - melPrev.ev.t; melPrev.end = melPrev.ev.t + melPrev.ev.d; melPrev.tie = n.tie; return; } const ev = { t: t + n.c * sp, m, d: n.d * sp, lead: true, p: pid }; evs.push(ev); melPrev = { tie: n.tie, m, dia: n.dia, ev, end: ev.t + ev.d }; });
      t += Math.max(T.len, tp) * sp;
    });
    evs.sort((a, c) => a.t - c.t);
    return { evs, bars, beats, total: t };
  }
  function markBar(i, cls, noScroll) {
    document.querySelectorAll('.pbar').forEach((e) => e.remove());
    if (i < 0) return;
    let hit = null;
    document.querySelectorAll(playTarget + ' .sys').forEach((w0) => {
      const useMel = w0.style.display === 'none' && w0._mel, w = useMel ? w0._mel : w0, sv = useMel ? w0._mel._sv : w0._svg, gm = w0._svg && w0._svg._geo, r = gm && sv && gm.bars.find((x) => x.no === i + 1); if (!r) return;
      const wr = w.getBoundingClientRect(), sr = sv.getBoundingClientRect(), k = sr.width / gm.W, d = mk('div', 'pbar' + (cls ? ' ' + cls : ''));
      d.style.left = (sr.left - wr.left + r.x0 * k) + 'px'; d.style.width = (r.w0 * k) + 'px'; d.style.top = (sr.top - wr.top) + 'px'; d.style.height = sr.height + 'px'; w.append(d); hit = d;
    });
    if (hit && !noScroll && document.body.classList.contains('vtwo') && playTarget === '#vprev') { const sc = vsc(), sr = sc.getBoundingClientRect(), r = hit.getBoundingClientRect(), gap = parseFloat(getComputedStyle(sc).columnGap) || 48, step = sc.clientWidth + gap, x = r.left - sr.left + sc.scrollLeft, sp = Math.floor(x / step + 1e-6); if (Math.abs(sc.scrollLeft - sp * step) > 4) sc.scrollTo({ left: sp * step, behavior: 'smooth' }); }
    else if (hit && !noScroll) { const r = hit.getBoundingClientRect(); if (r.top < 70 || r.bottom > innerHeight - 20) hit.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  }
  // ---- 파트별 볼륨 / 기타 소리 / 정지한 자리에서 이어서 재생 ----
  const volOf = (p) => (typeof p.vol === 'number' ? p.vol : 1);
  function syncVols() { (cur.parts || []).forEach((p) => G.player.setVol(p.id, volOf(p))); }
  let volPop = null;
  function closeVol() { if (volPop) { volPop.remove(); volPop = null; document.removeEventListener('pointerdown', volOutside, true); } }
  function volOutside(e) { if (volPop && !volPop.contains(e.target)) closeVol(); }
  function openVol(p, anchor) {
    closeVol();
    const pop = mk('div', 'volpop noprint'), r = document.createElement('input'), val = mk('span', 'vv', ''), upd = () => { val.textContent = r.value + '%'; };
    r.type = 'range'; r.min = 0; r.max = 200; r.step = 5; r.value = Math.round(volOf(p) * 100); upd();
    r.oninput = () => { p.vol = Number(r.value) / 100; upd(); G.player.setVol(p.id, p.vol); };
    r.onchange = () => persist();
    pop.append(mk('b', '', p.name + ' 볼륨'), r, val); document.body.append(pop); volPop = pop;
    const a = anchor.getBoundingClientRect(), w = pop.offsetWidth || 260;
    pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, a.left + a.width / 2 - w / 2)) + 'px'; pop.style.top = (a.bottom + 8) + 'px';
    setTimeout(() => document.addEventListener('pointerdown', volOutside, true), 0);
  }
  function longPress(btn, fn) {   // 길게 누르면 fn, 그때는 원래 클릭이 일어나지 않게 막음
    let tm = null, fired = false, sx = 0, sy = 0;
    btn.addEventListener('pointerdown', (e) => { fired = false; sx = e.clientX; sy = e.clientY; clearTimeout(tm); tm = setTimeout(() => { fired = true; fn(); }, 450); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((n) => btn.addEventListener(n, () => clearTimeout(tm)));
    btn.addEventListener('pointermove', (e) => { if (Math.hypot(e.clientX - sx, e.clientY - sy) > 10) clearTimeout(tm); });
    btn.addEventListener('click', (e) => { if (fired) { e.preventDefault(); e.stopImmediatePropagation(); fired = false; } }, true);
    btn.addEventListener('contextmenu', (e) => { e.preventDefault(); clearTimeout(tm); fired = false; fn(); });
  }
  G.tone = 'ac';   // 기타 소리는 곡의 파트마다 따로 저장 (다른 곡에 영향 없음)
  document.querySelectorAll('[data-count]').forEach((c) => {
    if (c.closest('#vstk, #vfbar')) return;   // 악보 보기 화면에는 넣지 않음 (곡 수정 화면에서만 고름)
    const t = document.createElement('select'); t.setAttribute('data-tone', ''); t.title = '기타 소리 고르기';
    [['ac', '어쿠스틱 기타'], ['dist', '거친 기타 (디스토션)']].forEach(([v, l]) => { const o = document.createElement('option'); o.value = v; o.textContent = l; t.append(o); });
    t.value = G.tone; t.onchange = () => {
      if (cur) { ensureParts(); const pt = curPart(); if (pt) { pt.tone = t.value; persist(); } }
      document.querySelectorAll('[data-tone]').forEach((x) => { x.value = t.value; }); drawPrev('#bprev', true);
    };
    const ly = document.querySelector('#lymode'); if (ly) ly.insertAdjacentElement('beforebegin', t); else c.insertAdjacentElement('afterend', t);
  });
  // ---- 코드 강조(노란 형광) / 마디 표시(형광펜·빨간펜) ----
  const LSG = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v === '1'; } catch (e) { return d; } }, LSS = (k, v) => { try { localStorage.setItem(k, v ? '1' : '0'); } catch (e) { /* noop */ } };
  let chhl = LSG('gs.chhl', false), mkOn = false, mkTool = null; G.hideMk = !LSG('gs.mkshow', true);
  const applyHl = () => { document.body.classList.toggle('chhl', chhl); const b = $('#vchl'); if (b) b.classList.toggle('on', chhl); };
  applyHl();
  (function () {
    const row = $('#vprint') && $('#vprint').parentElement; if (!row) return;
    const hb = mk('button', '', '코드 강조'); hb.id = 'vchl'; hb.title = '코드 이름을 노란 형광으로 강조 (껐다 켰다)'; hb.onclick = () => { chhl = !chhl; LSS('gs.chhl', chhl); applyHl(); }; 
    const mb = mk('button', '', '하이라이트'); mb.id = 'vmk'; mb.title = '자주 틀리는 마디에 형광펜 표시'; 
    $('#vfull').before(hb, mb); applyHl();
    const bar = mk('div', 'mkbar noprint'); bar.hidden = true;
    const tools = [['y', '노랑', 'mk-y'], ['p', '분홍', 'mk-p'], ['x', '지우개', 'mk-x']], chips = {};
    const hl = () => Object.entries(chips).forEach(([k, c]) => c.classList.toggle('on', mkTool === k));
    tools.forEach(([k, l, cl]) => { const c = mk('button', 'mkchip ' + cl + (k === 'x' ? '' : ' mkdot'), k === 'x' ? l : ''); if (k !== 'x') { c.title = l; c.setAttribute('aria-label', l); } c.onclick = () => { mkTool = mkTool === k ? null : k; hl(); }; chips[k] = c; bar.append(c); });
    const sh = mk('button', 'mkchip', ''); const shT = () => { sh.textContent = '표시'; sh.classList.toggle('mkdim', !!G.hideMk); sh.title = G.hideMk ? '표시가 숨겨져 있어요 (누르면 보여요)' : '표시 보이는 중 (누르면 숨겨요)'; };
    sh.onclick = () => { G.hideMk = !G.hideMk; LSS('gs.mkshow', !G.hideMk); shT(); drawPrev('#vprev'); if (!$('#p-songs').hidden) drawPrev('#bprev', true); }; shT(); bar.append(sh);
    const cl = mk('button', 'mkchip', '리셋'); cl.onclick = () => { if (!cur.bars.some((b) => b.mk)) return; if (!window.confirm('이 곡의 모든 표시를 지울까요?')) return; cur.bars.forEach((b) => { delete b.mk; }); persist(); drawPrev('#vprev'); }; bar.append(cl);
    mb.after(bar);
    mb.onclick = () => { mkOn = !mkOn; bar.hidden = !mkOn; mb.classList.toggle('on', mkOn); if (!mkOn) { mkTool = null; hl(); } else if (!mkTool) { mkTool = 'y'; hl(); } };
    $('#vprev').addEventListener('click', (e) => {   // 표시 모드: 마디를 누르면 표시가 칠해짐 (재생 시작 마디 선택보다 먼저 가로챔)
      if (!mkOn || !mkTool) return; const w = e.target.closest && e.target.closest('.sys, .melw'); if (!w) return;
      const sv = w._svg || w._sv, gm = w._svg ? w._svg._geo : w._geo; if (!sv || !gm) return;
      const sr = sv.getBoundingClientRect(), x = (e.clientX - sr.left) / sr.width * gm.W, r = gm.bars.find((q) => x >= q.x0 && x < q.x0 + q.w0); if (!r) return;
      e.stopImmediatePropagation(); e.preventDefault();
      const b = cur.bars[r.no - 1]; if (!b) return;
      if (mkTool === 'x') delete b.mk; else if (b.mk === mkTool) delete b.mk; else b.mk = mkTool;
      persist(); drawPrev('#vprev');
    }, true);
  })();
  const syncToneSel = () => { const pt = curPart(), v = (pt && pt.tone) || 'ac'; document.querySelectorAll('[data-tone]').forEach((x) => { x.hidden = !(pt && pt.kind === 'guitar'); x.value = v; x.title = (pt ? pt.name + ' 파트의 ' : '') + '기타 소리 고르기'; }); };
  let resume = null;   // 정지한 자리 { t: 악보 속 초, bar, target }
  const barAtT = (d, t) => { let i = 0; d.bars.forEach((b, k) => { if (b <= t + 1e-6) i = k; }); return i; };
  function syncPlayBtns(on) { document.querySelectorAll('[data-play]').forEach((b) => { b.textContent = b.id === 'vplay' ? (on ? '■' : '▶') : (on ? '■' : '▶'); if (b.id === 'vplay') { b.title = on ? '정지' : '재생'; b.setAttribute('aria-label', b.title); } b.classList.toggle('on', on); }); }
  function stopPlay() { if (G.player) G.player.stop(); }
  function startPlay(target, from) {
    if (!cur || !cur.bars.length) return G.toast('재생할 마디가 없어요');
    if (G.player.isPlaying()) { const t = G.player.pos(); if (t !== null && lastPlay) { const bi = barAtT(lastPlay, t); resume = { t, bar: bi, target }; stopPlay(); if (target === '#vprev') { startBar = bi; markBar(bi, 'start'); } else if (melMode) { mcur = { i: bi, c: 0 }; sel = bi; anc = bi; melRedraw(); markBar(bi, 'start'); } else if (!tabMode) seekTo(bi, 'edit'); } else stopPlay(); return; }
    syncVols(); playTarget = target; const d = buildPlay(); lastPlay = d;
    if (!d.evs.length) return G.toast('소리를 낼 음이 없어요 (주법과 코드를 넣어 주세요)');
    syncPlayBtns(true);
    const fb = Math.min(from || 0, cur.bars.length - 1), tsn = G.TS[barTs(cur.bars[fb])] || G.TS['4/4'], per = Math.max(1, Math.round((G.TS[/^pk/.test(barTs(cur.bars[fb])) ? barTs(cur.bars[Math.min(fb + 1, cur.bars.length - 1)]) : barTs(cur.bars[fb])] || tsn).len / 4));
    const rz = resume && resume.target === target && resume.bar === fb ? resume : null; resume = null;
    G.player.play(d, { fromT: rz ? rz.t : undefined, count: (rz || target === '#bprev') ? 0 : countBars * per, accEvery: per, beatSec: 60 / (tempoMap().t[fb] || (cur.tempo > 0 ? cur.tempo : 100)), from: fb, rate: playRate, metro: target === '#bprev' ? false : metroOn, onBar: (i) => markBar(i), onEnd: () => { if (G.player.endedNaturally()) resume = null; syncPlayBtns(false); markBar(-1); if (playTarget === '#vprev' && !$('#p-sview').hidden) markBar(startBar, 'start'); } });
  }
  document.querySelectorAll('[data-play]').forEach((b) => (b.onclick = () => { const tb = b.dataset.play === 'tab'; startPlay(tb ? '#bprev' : '#vprev', tb ? (tabMode ? tcur.i : picked()[0]) : startBar); }));
  document.querySelectorAll('[data-met]').forEach((m) => (m.onclick = () => { metroOn = !metroOn; document.querySelectorAll('[data-met]').forEach((x) => x.classList.toggle('on', metroOn)); }));
  document.querySelectorAll('[data-count]').forEach((r) => (r.onclick = () => { countBars = countBars ? 0 : 1; document.querySelectorAll('[data-count]').forEach((x) => { x.classList.toggle('on', !!countBars); }); }));
  { const RATES = [1, 0.5, 0.75, 1.2]; document.querySelectorAll('[data-rate]').forEach((r) => (r.onclick = () => { playRate = RATES[(RATES.indexOf(playRate) + 1) % RATES.length]; document.querySelectorAll('[data-rate]').forEach((x) => { x.textContent = '× ' + playRate; }); })); }
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('#vback,#vedit,[data-s],#sdel')) stopPlay(); }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopPlay(); });
  $('#vprev').addEventListener('click', (e) => {   // 악보 보기에서 마디를 누르면 거기서부터 재생
    const w = e.target.closest && e.target.closest('.sys, .melw'); if (!w) return; const sv = w._svg || w._sv, gm = w._svg ? w._svg._geo : w._geo; if (!sv || !gm) return;
    const sr = sv.getBoundingClientRect(), x = (e.clientX - sr.left) / sr.width * gm.W, r = gm.bars.find((q) => x >= q.x0 && x < q.x0 + q.w0); if (!r) return;
    startBar = r.no - 1; playTarget = '#vprev'; resume = null;
    if (G.player.isPlaying()) { stopPlay(); startPlay('#vprev', startBar); } else { markBar(startBar, 'start', vfOn() && vfPage); G.toast(`${dnoOf(r.no - 1)}번 마디부터 재생해요 (▶ 재생)`); }
  });
  /* ---------- 주법 넣기 (주법을 골라 마디를 누르면 그 마디에 들어감) ---------- */
  let patMode = false, pptool = null;
  function drawPatTools() {
    const box = $('#pattools'); box.replaceChildren();
    const chip = (id, label, cls) => { const e = mk('button', (cls || '') + (pptool === id ? ' on' : ''), label); e.onclick = () => { pptool = pptool === id ? null : id; drawPatTools(); }; box.append(e); };
    cur.pats.forEach((pt) => chip(pt.id, `${pt.name} (${pt.ts})`));
    const nw = mk('button', '', '＋ 새 주법'); nw.onclick = () => G.go('pats', { id: cur.id, title: cur.title, newPat: true }); box.append(nw); placePatPop();
  }
  function placePatPop() {
    const pt = $('#pattools'), pb = $('#patmode'), st = pt && pt.parentElement; if (!pt || !pb || !st || pt.hidden) return; pt.classList.add('patpop'); const r = pb.getBoundingClientRect(), sr = st.getBoundingClientRect(), w = pt.offsetWidth;
    pt.style.top = (r.bottom - sr.top + 8) + 'px'; pt.style.left = Math.max(0, Math.min(r.right - sr.left - w, sr.width - w)) + 'px';
  }
  window.addEventListener('resize', () => { if (patMode) placePatPop(); });
  function setPatMode(v) {
    if (v && lyMode) setLy(false); if (v && tabMode) setTabMode(false); if (v && melMode) setMel(false);
    patMode = v; if (v && (!pptool || (pptool !== 'rest' && !cur.pats.some((p) => p.id === pptool)))) pptool = cur.defPat && cur.pats.some((p) => p.id === cur.defPat) ? cur.defPat : (cur.pats[0] ? cur.pats[0].id : null);
    const b = $('#patmode'); if (b) b.classList.toggle('on', v);
    $('#pattools').hidden = !v; if (v) { drawPatTools(); placePatPop(); } drawPrev('#bprev', true);
  }
  $('#patmode').onclick = () => setPatMode(!patMode);
  // ---- 재생 키보드: Space 재생/멈춤 · ←→ 시작 마디 이동(재생 중이면 그 마디로 점프) · ← 길게 = 맨 첫 마디 ----
  let keyLT = 0;
  function playPlace() { const v = !$('#p-sview').hidden, e = !$('#p-songs').hidden && stab === 'b'; return v ? 'view' : e ? 'edit' : null; }
  function seekTo(i, where) {
    const n = Math.max(0, Math.min(cur.bars.length - 1, i)); if (!cur.bars.length) return; if (!(resume && resume.bar === n)) resume = null;
    const was = G.player.isPlaying(); if (!was) playTarget = where === 'view' ? '#vprev' : '#bprev';
    if (where === 'view') { startBar = n; if (was) { stopPlay(); startPlay('#vprev', n); } else markBar(n, 'start'); }
    else { msel = new Set(); sel = n; anc = n; if (was) { stopPlay(); render(false); startPlay('#bprev', n); } else { render(false); markBar(n, 'start'); } }
  }
  document.addEventListener('keydown', (e) => {
    const where = playPlace(); if (!where || !cur || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target, tag = t && t.tagName; if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
    const tabEdit = where === 'edit' && tabMode;
    if (e.code === 'Space' || e.key === ' ') {
      e.preventDefault(); e.stopPropagation(); if (tag === 'BUTTON' && t.blur) t.blur();
      if (e.repeat) return;
      if (where === 'view') startPlay('#vprev', startBar); else startPlay('#bprev', tabMode ? tcur.i : picked()[0]);
      return;
    }
    if (tabEdit || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;   // TAB 편집 중에는 방향키가 음표 칸 이동
    e.preventDefault(); e.stopPropagation();
    const cur0 = where === 'view' ? startBar : picked()[0];
    const right = e.key === 'ArrowRight';
    if (e.repeat) return;
    seekTo(cur0 + (right ? 1 : -1), where);
    clearTimeout(keyLT); keyLT = setTimeout(() => { keyLT = 0; if (cur && cur.bars.length) seekTo(right ? cur.bars.length - 1 : 0, where); }, 450);
  }, true);
  document.querySelectorAll('[data-skip]').forEach((b) => {
    let lt = 0, done = false;
    const stop = () => { clearTimeout(lt); lt = 0; };
    b.onpointerdown = () => { done = false; stop(); lt = setTimeout(() => { lt = 0; if (!cur || !cur.bars.length) return; done = true; seekTo(+b.dataset.skip < 0 ? 0 : cur.bars.length - 1, b.dataset.where); }, 500); };
    b.onpointerup = b.onpointerleave = b.onpointercancel = stop;
    b.oncontextmenu = (e) => e.preventDefault();
    b.onclick = () => { if (done) { done = false; return; } if (!cur || !cur.bars.length) return; const w = b.dataset.where; seekTo((w === 'view' ? startBar : picked()[0]) + (+b.dataset.skip), w); };
  });
  document.addEventListener('keyup', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { clearTimeout(keyLT); keyLT = 0; } if ((e.code === 'Space') && playPlace()) { const t = e.target; if (t && t.tagName === 'BUTTON') e.preventDefault(); } }, true);
  /* ---------- 악보 위에서 바로 TAB 편집 (도구 막대 + 악보 클릭) ---------- */
  let pencil = false, pfa = 0;
  let tabMode = false, tcur = { i: 0, c: 0, s: 5 }, ttool = 'n', tdur = 2, tdot = false, tlastKey = 0;
  const tDurEff = () => (tdot && [2, 4, 8].includes(tdur) ? tdur * 1.5 : tdur);
  const TNAMES = ['E', 'A', 'D', 'G', 'B', 'e'];
  const hasPk0 = () => !!cur && cur.bars.length > 0 && /^pk/.test(barTs(cur.bars[0]));
  const dnoOf = (i) => (hasPk0() ? i : i + 1), cntBars = () => cur.bars.length - (hasPk0() ? 1 : 0);
  const barTs = (b) => (b.free ? b.free.ts : (bpat(b) || REST_PAT).ts) || '4/4';
  const barLen = (b) => G.TS[barTs(b)].len;
  const tfree = (i) => { const b = cur.bars[i]; if (!b.free) b.free = materialize(b); return b.free; };
  const cellsOf = (b) => (b.free ? b.free.cells : materialize(b).cells);
  const tcell = (i, c, s) => cellsOf(cur.bars[i]).find((z) => z.c === c && z.s === s);
  function prevFret(i, c, s) {   // 같은 줄에서 바로 앞의 음 (앞 마디까지 거슬러 올라감)
    for (let k = i; k >= 0; k--) {
      const cs = cellsOf(cur.bars[k]).filter((z) => z.s === s && typeof z.f === 'number' && (k < i || z.c < c));
      if (cs.length) return cs.sort((x, y) => y.c - x.c)[0].f;
    }
    return null;
  }
  const DNAME = { 1: '1/16', 2: '1/8', 3: '점1/8', 4: '1/4', 6: '점1/4', 8: '1/2', 12: '점1/2', 16: '온음표' };
  function barIssues(b) {   // 직접 입력한 마디의 음표 길이가 안 맞는지 검사만 함 (고치지는 않음)
    if (!b.free) { const p = bpat(b); if (!p) return []; const sum = p.steps.reduce((a, x) => a + x.u, 0), L = G.TS[p.ts].len; return sum === L ? [] : [{ msg: `주법 '${p.name}'의 길이 합이 ${sum}칸이라 마디(${L}칸)와 안 맞아요 — 이 마디의 빈 칸에서 Backspace를 누르면 쉼표가 사라져요` }]; }
    if (!b.free.cells.length) return [];
    const T = G.TS[b.free.ts || '4/4'], len = T.len, g = colD(b.free, len), out = [];
    const sum = g.reduce((a, x) => a + x.d, 0);
    if (hasOverlap(b.free, len)) out.push({ c: g[0].c, msg: `음표 길이를 합치면 ${sum}칸이라 마디(${len}칸)를 넘어요 — 길이를 줄여 주세요` });
    else { let filled = 0, at = 0; g.forEach((x) => { filled += Math.max(0, Math.min(x.c + x.d, len) - Math.max(x.c, at)); at = Math.max(at, Math.min(x.c + x.d, len)); }); if (filled < len) out.push({ c: g[0].c, fill: true, msg: `음표 길이가 모자라요 (16분음표 ${len - filled}칸 비어 있어요)` }); }
    return out;
  }
  const tfree0 = (i) => cur.bars[i].free || materialize(cur.bars[i]);
  const colD = (F, len) => { const cols = [...new Set(F.cells.map((z) => z.c))].sort((x, y) => x - y); return cols.map((c, k) => { const nx = k + 1 < cols.length ? cols[k + 1] : len; return { c, nx, d: Math.max(...F.cells.filter((z) => z.c === c).map((z) => z.d || 0)) || (nx - c) }; }); };
  const hasOverlap = (F, len) => colD(F, len).some((x, k, a) => (k + 1 < a.length ? x.c + x.d > x.nx : x.c + x.d > len));
  function reflowBar(i) {   // 음표 길이는 그대로, 위치만 길이 순서대로 붙임. 마디에 안 들어가면 false
    const F = tfree(i), len = barLen(cur.bars[i]), g = colD(F, len), map = {}; let at = 0;
    g.forEach((x) => { map[x.c] = at; at += x.d; });
    if (at > len) return false;
    F.cells.forEach((z) => { z.c = map[z.c]; }); F.pm = (F.pm || []).map((x) => (map[x] !== undefined ? map[x] : x)); F.vib = (F.vib || []).map((x) => (map[x] !== undefined ? map[x] : x)); return true;
  }
  function autoFit() {   // 길이 합이 마디에 맞는데 위치가 길이와 어긋난(겹친) 마디는 저절로 정리
    const fixed = [];
    cur.bars.forEach((b, i) => { if (b.free && b.free.cells.length && hasOverlap(b.free, barLen(b)) && reflowBar(i)) fixed.push(i + 1); });
    if (fixed.length) G.toast(`${fixed.join(', ')}번 마디의 음표 위치를 길이에 맞춰 정리했어요`);
    return fixed.length;
  }
  function tReflow(i) { if (!reflowBar(i)) return G.toast('음표 길이를 합치면 마디를 넘어요. 길이를 먼저 줄여 주세요'); tredraw(); }
  function tFixOverlap(i, c) {   // 눌렀을 때만: 겹치는 음 뒤의 음들을 오른쪽으로 밀어서 맞춤
    const F = tfree(i), len = barLen(cur.bars[i]), nd = Math.max(...F.cells.filter((z) => z.c === c).map((z) => z.d || 0)), later = F.cells.filter((q) => q.c > c).map((q) => q.c);
    if (!later.length) return; const nx = Math.min(...later), delta = c + nd - nx;
    if (delta <= 0) return;
    if (Math.max(...later) + delta > len - 1) return G.toast('마디 끝을 넘어서 밀 수 없어요. 뒤 음의 길이나 개수를 먼저 줄여 주세요');
    F.cells.forEach((q) => { if (q.c > c) q.c += delta; }); F.pm = (F.pm || []).map((x) => (x > c ? x + delta : x)); F.vib = (F.vib || []).map((x) => (x > c ? x + delta : x)); tredraw();
  }
  function updateWarn() {
    const w = document.querySelector('#tabtools .twarn'); if (!w) return; w.replaceChildren();
    cur.bars.forEach((b, i) => (tcur && tcur.i === i ? [] : barIssues(b)).forEach((it) => {   // 지금 입력 중인 마디는 경고하지 않음
      const row = mk('div', 'twrow'), e = mk('button', 'linkbtn', `⚠ ${i + 1}번 마디 · ${it.msg}`);
      e.onclick = () => { if (it.c === undefined) return setTabMode(true, i); const z = (b.free ? b.free.cells : []).filter((q) => q.c === it.c).sort((x, y) => y.s - x.s)[0]; tsel(i, it.c, z ? z.s : tcur.s); };
      row.append(e);
      if (it.fix || it.fill) { const f = mk('button', '', '길이대로 다시 붙이기'); f.title = '각 음표의 길이(1/8, 1/4 …)를 그대로 두고, 위치만 순서대로 붙여요'; f.onclick = () => tReflow(i); row.append(f); }
      w.append(row);
    }));
    w.hidden = !w.childElementCount;
  }
  function tredraw() { autoFit(); persist(); drawPrev('#bprev', true); syncTools(); }
  function tsel(i, c, s) { tcur = { i, c, s }; const z = tcell(i, c, s); if (z && z.d) { const b0 = [1, 2, 4, 8, 16].includes(z.d) ? z.d : [3, 6, 12].includes(z.d) ? z.d / 1.5 : null; if (b0) { tdur = b0; tdot = ![1, 2, 4, 8, 16].includes(z.d); } } drawPrev('#bprev', true); syncTools(); }
  let bdrag = null, pmd = null, noPmClick = false;
  function pmPos(e) { const h = document.elementsFromPoint(e.clientX, e.clientY).find((x) => x.classList && x.classList.contains('tabhit') && x.dataset.bar !== undefined); if (!h) return null; const bb = h.getBoundingClientRect(), n = Number(h.dataset.n); return { i: Number(h.dataset.bar), c: Math.max(0, Math.min(n - 1, Math.floor((e.clientX - bb.left) / bb.width * n))) }; }
  const pmOrd = () => { const a = pmd.a, b = pmd.e; return a.i < b.i || (a.i === b.i && a.c <= b.c) ? [a, b] : [b, a]; };
  function pmPreview() {
    document.querySelectorAll('.tpmr').forEach((x) => x.remove()); if (!pmd || !pmd.e) return; const [a, b] = pmOrd();
    document.querySelectorAll('.tabhit[data-bar]').forEach((h) => { const i = Number(h.dataset.bar), n = Number(h.dataset.n); if (i < a.i || i > b.i) return; const f = i === a.i ? a.c : 0, t = i === b.i ? b.c : n - 1, d = mk('div', 'tpmr'); d.style.left = (f * 100 / n) + '%'; d.style.width = ((t - f + 1) * 100 / n) + '%'; h.append(d); });
  }
  function pmApply() {   // 시작 칸에서 끝 칸까지 팜뮤트 영역으로 지정 (이미 전부 팜뮤트면 해제)
    const [a, b] = pmOrd(), parts = [];
    for (let i = a.i; i <= b.i; i++) { const F = tfree(i), n = barLen(cur.bars[i]), f = i === a.i ? a.c : 0, t = i === b.i ? b.c : n - 1, cols = [...new Set(F.cells.filter((z) => z.c >= f && z.c <= t).map((z) => z.c))]; if (cols.length) parts.push({ F, cols }); }
    if (!parts.length) return G.toast('이 범위에 음표가 없어요');
    const K = pmd && pmd.key === 'vib' ? 'vib' : 'pm', all = parts.every((p) => p.cols.every((c) => (p.F[K] || []).includes(c)));
    parts.forEach((p) => { const set = new Set(p.F[K] || []); p.cols.forEach((c) => (all ? set.delete(c) : set.add(c))); p.F[K] = [...set].sort((x, y) => x - y); });
    tcur = { i: a.i, c: a.c, s: tcur.s }; tredraw();
  }
  const pmMove = (e) => { if (!pmd) return; const p = pmPos(e); if (!p) return; if (!pmd.moved && (p.i !== pmd.a.i || p.c !== pmd.a.c)) pmd.moved = true; pmd.e = p; if (pmd.moved) pmPreview(); };
  const pmEnd = () => { if (!pmd) return; const d = pmd; pmd = null; document.querySelectorAll('.tpmr').forEach((x) => x.remove()); if (d.moved) { noPmClick = true; setTimeout(() => { noPmClick = false; }, 400); pmd = { a: d.a, e: d.e, key: d.key }; pmApply(); pmd = null; } };
  window.addEventListener('mousemove', (e) => { if (pmd && !pmd.touch) pmMove(e); });
  window.addEventListener('mouseup', () => { if (pmd && !pmd.touch) pmEnd(); });
  window.addEventListener('touchmove', (e) => { if (pmd && pmd.touch && e.touches[0]) { e.preventDefault(); pmMove(e.touches[0]); } }, { passive: false });
  window.addEventListener('touchend', () => { if (pmd && pmd.touch) pmEnd(); });
  function bendMove(e) {   // 벤딩 표시를 잡고 끌어 릴리즈(내려오기 시작하는) 위치 조절
    if (!bdrag) return; const z = tcell(bdrag.i, bdrag.c, bdrag.s); if (!z) return;
    if (bdrag.fast) { if (!bdrag.rel) return; const sx0 = (e.clientX - bdrag.rb.left) / bdrag.rb.width * bdrag.W, v0 = Math.max(0.12, Math.min(1, (sx0 - bdrag.x0) / (bdrag.x1 - bdrag.x0))); if (Math.abs((z.rl === undefined ? 1 : z.rl) - v0) < 0.02) return; bdrag.moved = true; z.rl = Math.round(v0 * 100) / 100; persist(); drawPrev('#bprev', true); return; }
    const sx = (e.clientX - bdrag.rb.left) / bdrag.rb.width * bdrag.W, v = Math.max(z.br ? 0.05 : 0, Math.min(0.95, (sx - bdrag.x0) / (bdrag.x1 - bdrag.x0)));
    if (Math.abs((z.bp === undefined ? (z.br ? 0.5 : 0) : z.bp) - v) < 0.02) return; bdrag.moved = true; z.bp = Math.round(v * 100) / 100; persist(); drawPrev('#bprev', true);
  }
  window.addEventListener('mousemove', (e) => { if (bdrag && !bdrag.touch) bendMove(e); });
  window.addEventListener('mouseup', () => { if (bdrag && !bdrag.touch) { const mv = bdrag.moved; bdrag = null; if (mv) { noBendClick = true; setTimeout(() => { noBendClick = false; }, 60); } } });
  window.addEventListener('touchmove', (e) => { if (bdrag && bdrag.touch && e.touches[0]) { e.preventDefault(); bendMove(e.touches[0]); } }, { passive: false });
  window.addEventListener('touchend', () => { if (bdrag && bdrag.touch) { const mv = bdrag.moved; bdrag = null; if (!mv) return; noBendClick = true; setTimeout(() => { noBendClick = false; }, 400); } });
  let noBendClick = false;
  function shiftFrom(F, c0, delta, len) {   // c0 칸 이후의 음들을 delta칸 밀기/당기기. 마디를 넘으면 false
    const g = colD(F, len).filter((x) => x.c >= c0); if (!g.length) return true;
    if (delta > 0 && Math.max(...g.map((x) => x.c + x.d)) + delta > len) { G.toast('마디 끝을 넘어서 끼워 넣을 수 없어요. 뒤쪽 음 길이를 줄여 주세요'); return false; }
    F.cells.forEach((z) => { if (z.c >= c0) z.c += delta; }); F.pm = (F.pm || []).map((x) => (x >= c0 ? x + delta : x)); F.vib = (F.vib || []).map((x) => (x >= c0 ? x + delta : x)); return true;
  }
  function insGap(i, c, d) {   // 음표 앞의 빈 곳에 넣으면 자리가 모자랄 때 뒤쪽 음을 밀어서 끼워 넣음. 실제로 넣을 칸을 돌려줌(실패하면 -1)
    const F = tfree(i), len = barLen(cur.bars[i]), g = colD(F, len); if (g.some((x) => x.c === c)) return c;   // 이미 음이 있는 칸이면 그 음을 고치거나 화음에 추가
    const cov = g.find((x) => x.c < c && c < x.c + x.d), cc = cov ? cov.c + cov.d : c;   // 앞 음의 길이 안쪽을 누르면 그 음 바로 뒤에 넣음
    if (cc + d > len && !g.some((x) => x.c >= cc)) { G.toast('마디 끝을 넘어요. 음표 길이를 줄여 주세요'); return -1; }
    const nx = g.find((x) => x.c >= cc);
    if (nx && cc + d > nx.c) { if (!shiftFrom(F, nx.c, cc + d - nx.c, len)) return -1; }
    return cc;
  }
  function tMoveGroup(i, a, b) {   // 드래그: a칸의 음(들)을 b칸 위치로 옮기고 나머지 순서를 다시 붙임 (길이·사이 간격은 유지)
    const F = tfree(i), len = barLen(cur.bars[i]), g = colD(F, len); if (g.length < 2) return;
    let fi = g.findIndex((x) => x.c === a); if (fi < 0) fi = g.findIndex((x) => x.c <= a && a < x.c + x.d); if (fi < 0) return;
    const gaps = g.map((x, k) => (k + 1 < g.length ? Math.max(0, g[k + 1].c - (x.c + x.d)) : 0)), lead = g[0].c, from = g[fi], rest = g.filter((_, k) => k !== fi);
    const idx = rest.filter((x) => x.c + x.d / 2 <= b).length;
    const ord = rest.slice(); ord.splice(idx, 0, from);
    if (ord.every((x, k) => x === g[k])) return;
    let pos = lead; const map = new Map(); ord.forEach((x, k) => { map.set(x.c, pos); pos += x.d + gaps[k]; });
    if (pos - gaps[ord.length - 1] > len) return G.toast('옮기면 마디를 넘어서 못 옮겨요');
    const cells = F.cells.map((z) => ({ z, to: map.get(z.c) })); cells.forEach(({ z, to }) => { z.c = to; });
    F.pm = (F.pm || []).map((x) => (map.has(x) ? map.get(x) : x)); F.vib = (F.vib || []).map((x) => (map.has(x) ? map.get(x) : x)); 
    tcur = { i, c: map.get(from.c), s: tcur.s }; tredraw();
  }
  function tSetFret(v) { const { i, s } = tcur; const c = insGap(i, tcur.c, tDurEff()); if (c < 0) return; tcur.c = c; const F = tfree(i); let z = tcell(i, c, s); if (!z) { z = { c, s, f: v, d: tDurEff() }; F.cells.push(z); } else z.f = v; tredraw(); }
  let tsl = [];   // 드래그로 고른 음표들 [{i,c,s}]
  const tslClear = () => { if (tsl.length) { tsl = []; document.querySelectorAll('.tselc').forEach((x) => x.remove()); } };
  function tslDelete() { const n = tsl.length; tsl.forEach((q) => { const F = tfree(q.i); F.cells = F.cells.filter((z) => !(z.c === q.c && z.s === q.s)); }); tsl = []; tredraw(); G.toast(`음표 ${n}개를 지웠어요`); }
  function tDel() {
    if (tsl.length) return tslDelete();
    const { i, c, s } = tcur;
    if (!tcell(i, c, s) && !cur.bars[i].free) { tfree(i); G.toast('이 마디를 TAB 직접 편집 방식으로 바꿔서 쉼표를 없앴어요'); return tredraw(); }
    const F = tfree(i);
    F.cells = F.cells.filter((z) => !(z.c === c && (z.s === s || z.f === 'r'))); tredraw(); }
  function tRest() { const { i } = tcur, d = tDurEff(), c = insGap(i, tcur.c, d); if (c < 0) return; tcur.c = c; const F = tfree(i); F.cells = F.cells.filter((z) => z.c !== c); F.pm = (F.pm || []).filter((x) => x !== c); F.vib = (F.vib || []).filter((x) => x !== c); F.cells.push({ c, s: 0, f: 'r', d }); tredraw(); tMove(d, 0); }
  function tVib() { const { i, c } = tcur, F = tfree(i), a = F.vib || (F.vib = []), k = a.indexOf(c); if (k >= 0) a.splice(k, 1); else a.push(c); tredraw(); }
  function tPM() { const { i, c } = tcur, F = tfree(i), a = F.pm || (F.pm = []), k = a.indexOf(c); if (k >= 0) a.splice(k, 1); else a.push(c); tredraw(); }
  function tTech(t) {
    const { i, c, s } = tcur; let z = tcell(i, c, s);
    if (t === 'x') { const F = tfree(i); z = tcell(i, c, s); if (!z) { z = { c, s, f: 'x', d: tDurEff() }; F.cells.push(z); } else { z.f = z.f === 'x' ? 0 : 'x'; z.t = ''; } return tredraw(); }
    if (t === 't') {
      const pf = prevFret(i, c, s);
      if (!z && pf === null) return G.toast('이어질 앞 음이 없어요');
      const F = tfree(i); z = tcell(i, c, s);
      if (!z) { z = { c, s, f: pf, t: 't', d: tDurEff() }; F.cells.push(z); } else z.t = z.t === 't' ? '' : 't';
      return tredraw();
    }
    if (!z) return G.toast('먼저 숫자를 넣어 주세요');
    const F = tfree(i); z = tcell(i, c, s);
    if (t === 'b') { if (z.t === 'b') { z.t = ''; delete z.bn; delete z.br; delete z.bf; delete z.rl; delete z.bp; } else { z.t = 'b'; z.bn = bnAmt; if (bnRel) z.br = 1; else delete z.br; if (bnFast) z.bf = 1; else delete z.bf; } return tredraw(); }
    z.t = z.t === t ? '' : t; delete z.bn; delete z.br; tredraw();
  }
  function bendOpt(amt, rel, fast) {   // 벤딩 폭·릴리즈 선택: 고른 음이 벤딩이면 바로 바꿔요
    if (amt !== undefined) bnAmt = amt; if (rel !== undefined) bnRel = rel; if (fast !== undefined) bnFast = fast; ttool = 'b';
    const z = tcur && tcell(tcur.i, tcur.c, tcur.s);
    if (z && z.t === 'b') { z.bn = bnAmt; if (bnRel) z.br = 1; else delete z.br; if (bnFast) { z.bf = 1; delete z.bp; } else delete z.bf; return tredraw(); }
    syncTools();
  }
  function tSetDur(d, dot) {
      if (ttool !== 'rest') ttool = 'n';
      if (d !== undefined) tdur = d; if (dot !== undefined) tdot = dot; if (![2, 4, 8].includes(tdur)) tdot = false;
      const z = tcell(tcur.i, tcur.c, tcur.s); if (!z) return syncTools();
      const F = tfree(tcur.i), c = tcur.c, nd = tDurEff(), len = barLen(cur.bars[tcur.i]);   // 길이는 고른 그대로만 저장
      const later = F.cells.filter((q) => q.c > c).map((q) => q.c), nx = later.length ? Math.min(...later) : null, mine = F.cells.filter((q) => q.c === c);
      const od = Math.max(...mine.map((q) => q.d || 0)) || ((nx === null ? len : nx) - c);
      let delta = 0;
      if (nx !== null) { if (nx === c + od) delta = nd - od; else if (c + nd > nx) delta = c + nd - nx; }   // 바로 붙어 있던 뒤 음들은 길이 변화만큼 함께 이동 (악보 프로그램처럼)
      if (delta) {
        if (Math.max(...later) + delta > len - 1) return G.toast('마디 끝을 넘어서 길이를 바꿀 수 없어요');
        F.cells.forEach((q) => { if (q.c > c) q.c += delta; }); F.pm = (F.pm || []).map((x) => (x > c ? x + delta : x)); F.vib = (F.vib || []).map((x) => (x > c ? x + delta : x));
      } else if (nx === null && c + nd > len) return G.toast('마디 끝을 넘어서 길이를 바꿀 수 없어요');
      mine.forEach((q) => { q.d = nd; }); tredraw();
    }
  function tMove(dc, ds) {
    let { i, c, s } = tcur;
    if (dc) { c += dc; while (c < 0 && i > 0) { i--; c += barLen(cur.bars[i]); } while (i < cur.bars.length - 1 && c >= barLen(cur.bars[i])) { c -= barLen(cur.bars[i]); i++; } c = Math.max(0, Math.min(barLen(cur.bars[i]) - 1, c)); }
    s = Math.max(0, Math.min(NSTR() - 1, s + ds)); tsel(i, c, s);
  }
  let bnAmt = '1/2', bnRel = false, bnFast = true;
  function syncTools() {
    document.querySelectorAll('#tabtools [data-bn]').forEach((b) => b.classList.toggle('on', b.dataset.bn === bnAmt));
    const br = document.querySelector('#tabtools [data-brel]'); if (br) br.classList.toggle('on', bnRel); const bf = document.querySelector('#tabtools [data-bfast]'); if (bf) bf.classList.toggle('on', bnFast);
    document.querySelectorAll('#tabtools [data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === ttool));
    { const pop = document.querySelector('#tabtools .bendpop'), bb = document.querySelector('#tabtools [data-tool="b"]'); if (pop && bb) { pop.hidden = ttool !== 'b'; if (!pop.hidden) { pop.style.left = Math.max(0, Math.min(bb.offsetLeft, pop.parentElement.clientWidth - 440)) + 'px'; pop.style.top = (bb.offsetTop + bb.offsetHeight + 8) + 'px'; } } }
    updateWarn();
    document.querySelectorAll('#tabtools [data-dur]').forEach((b) => b.classList.toggle('on', Number(b.dataset.dur) === tdur));
    const dt = document.querySelector('#tabtools [data-dot]'); if (dt) { dt.classList.toggle('on', tdot); dt.disabled = ![2, 4, 8].includes(tdur); }
  }
  function setTabMode(v, at) {
    if (v && lyMode) setLy(false); if (v && patMode) setPatMode(false); if (v && melMode) setMel(false);
    tabMode = v; if (!v && pencil) { pencil = false; document.body.classList.remove('pencil'); } const b = $('#tabmode'); if (b) b.classList.toggle('on', v); { const em = $('#emode'); if (em) em.classList.toggle('on', tabMode || melMode); }
    if (v && at !== undefined && cur.bars[at]) tcur = { i: at, c: 0, s: NSTR() - 1 }; if (tcur.i >= cur.bars.length) tcur = { i: 0, c: 0, s: NSTR() - 1 };
    if (v) { buildTools(); if (autoFit()) persist(); }
    $('#tabtools').hidden = !v; syncTools(); drawPrev('#bprev', true);
  }
  let toolsBuilt = false;
  function buildTools() {
    const box = $('#tabtools'); if (!box || toolsBuilt) return; toolsBuilt = true;
    const rows = toolRows(box, 'tab');
    const tb = (row, k, t, ti, dis) => { const e = mk('button', k === 'del' ? 'danger' : '', ''); e.append(...(typeof t === 'string' ? [document.createTextNode(t)] : t)); e.dataset.tool = k; e.title = ti; if (dis) e.disabled = true; e.onclick = () => { if (k === 'del' && tsl.length) return tslDelete(); if (k !== 'del') tslClear(); ttool = ttool === k ? 'n' : k; syncTools(); }; row.append(e); return e; };
    tb(rows.r1a, 'del', '지우기', '칸 지우기');
    { const pb = mk('button', '', '✏ 펜슬로 수정'); pb.dataset.pencil = '1'; pb.title = '애플펜슬로 쓰기 편하게: 2마디만 크게 고정해서 보여줘요'; const nav = (t, d) => { const e = mk('button', 'pnav', t); e.hidden = true; e.onclick = () => { pfa = Math.max(0, Math.min(cur.bars.length - 1, pfa + d)); tcur = { i: pfa, c: 0, s: 5 }; setPencil(true); }; return e; };
      const pv = nav('◀ 이전 2마디', -2), nx = nav('다음 2마디 ▶', 2), lb = mk('span', 'plab', ''); lb.hidden = true; pv.dataset.pnav = nx.dataset.pnav = lb.dataset.pnav = '1';
      pb.onclick = () => { if (!pencil) pfa = Math.max(0, Math.min(tcur.i, cur.bars.length - 1)); setPencil(!pencil); };
      rows.r1a.append(pb, pv, lb, nx); }
    tb(rows.r1a, 't', '⌒ 이음줄', '앞 음과 이어지는 음 — 앞 마디와도 이어져요');
    tb(rows.r1b, 'rest', '쉼표 (R)', '현재 칸에 선택한 길이의 쉼표 (단축키 R)');
    const setDur = tSetDur;
    [[1, '1/16', 'A'], [2, '1/8', 'S'], [4, '1/4', 'D'], [8, '1/2', 'F'], [16, '1/1', 'G']].forEach(([v, t, kk]) => {
      const e = mk('button', 'durb'); e.append(mk('span', 'dl', t), mk('kbd', '', kk)); e.dataset.dur = v;
      e.title = `음표 길이 ${t} — 단축키 ${kk} (선택한 음도 바뀌고, 다음에 입력할 음도 이 길이로 들어가요)`; e.onclick = () => setDur(v); rows.r1b.append(e); });
    const dd = mk('button', 'durb', '·'); dd.dataset.dot = '1'; dd.title = '점음표 (1.5배) — 단축키 .'; dd.onclick = () => setDur(undefined, !tdot); rows.r1b.append(dd);
    rows.r2.append(mk('span', 'tdl', '일렉기타'));
    [['h', 'h', '해머온'], ['p', 'p', '풀오프'], ['/', '/', '위로 슬라이드'], ['\\', '\\', '아래로 슬라이드'], ['b', 'b ⤴', '벤딩'], ['~', '~', '비브라토'], ['x', 'x', '뮤트'], ['pm', 'P.M.', '팜뮤트 — 시작 칸을 누른 채 끝 칸까지 끌면 팜뮤트 영역이 돼요'], ['vib', '〰 비브라토 구간', '비브라토 구간 — 시작 칸을 누른 채 끝 칸까지 끌면 음 위에 구불구불한 선이 그려져요']].forEach(([k, t, ti]) => tb(rows.r2, k, t, ti));
    rows.r3.append(mk('span', 'tdl', '벤딩 폭'));
    [['1/4', '1/4'], ['1/2', '1/2'], ['1', '1 (full)'], ['1 1/2', '1½'], ['2', '2']].forEach(([v, t]) => { const e = mk('button', 'durb', t); e.dataset.bn = v; e.title = `벤딩 ${t}음 — 고른 음이 벤딩이면 바로 바뀌고, 아니면 다음에 벤딩을 넣을 때 이 폭으로 들어가요`; e.onclick = () => bendOpt(v); rows.r3.append(e); });
    const rl = mk('button', 'durb', '↘ 릴리즈'); rl.dataset.brel = '1'; rl.title = '올렸다가 다음 음으로 내려오는 화살표(벤드 앤 릴리즈)'; rl.onclick = () => bendOpt(undefined, !bnRel); rows.r3.append(rl);
    const fs = mk('button', 'durb', '↑ 곧게'); fs.dataset.bfast = '1'; fs.title = '켜면 벤딩이 음 바로 위로 곧게 빠르게 올라가요. 끄면 곡선으로 천천히 올라가요 (화살표를 끌어 길이 조절)'; fs.onclick = () => bendOpt(undefined, undefined, !bnFast); rows.r3.append(fs);
    rows.r3.classList.add('bendpop'); rows.r3.hidden = true; box.append(rows.r3); box.style.position = 'relative';
    const tw = mk('div', 'twarn'); tw.hidden = true; box.append(tw);
  }
  function setPencil(v) {
    pencil = v; document.body.classList.toggle('pencil', v);
    document.querySelectorAll('#tabtools [data-pencil]').forEach((b) => b.classList.toggle('on', v));
    document.querySelectorAll('#tabtools [data-pnav]').forEach((b) => { b.hidden = !v; });
    const lb = document.querySelector('#tabtools .plab'); if (lb) lb.textContent = `마디 ${pfa + 1}–${Math.min(pfa + 2, cur.bars.length)}`;
    drawPrev('#bprev', true); const zw = $('#bprev') && $('#bprev').closest('.zwrap'); if (zw) { zw.scrollTop = 0; zw.scrollLeft = 0; }
  }
  function tabClick(i, c, s) {   // 악보를 눌렀을 때
    if (tsl.length) { tsl = []; }
    tcur = { i, c, s };
    if (ttool === 'tempo') { const h = document.querySelector(`#bprev .tabhit[data-bar="${i}"]`), r = h ? h.getBoundingClientRect() : { left: 200, bottom: 300 }; ttool = 'n'; syncTools(); return tempoMenu(i, r.left + 20, r.bottom + 6); }
    if (ttool !== 'n') { if (ttool === 'del') tDel(); else if (ttool === 'rest') tRest(); else if (ttool === 'pm') tPM(); else if (ttool === 'vib') tVib(); else tTech(ttool); } else tsel(i, c, s);
  }
  document.addEventListener('keydown', (e) => {
    if (!tabMode || !cur || $('#p-songs').hidden || stab !== 'b' || e.metaKey || e.ctrlKey) return;
    const t = e.target, tag = t && t.tagName; if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
    const k = /^Key[A-Z]$/.test(e.code || '') ? e.code.slice(3).toLowerCase() : e.key; let used = true;
    const DK = { a: 1, s: 2, d: 4, f: 8, g: 16 }, ad = /^Digit([1-5])$/.exec(e.code || '');
    if (e.altKey && ad) tSetDur([1, 2, 4, 8, 16][Number(ad[1]) - 1], false);
    else if (e.altKey) return;
    else if (DK[k.toLowerCase()] && !e.shiftKey) tSetDur(DK[k.toLowerCase()], false);
    else if (k === '.') tSetDur(undefined, !tdot);
    else if (/^[0-9]$/.test(k)) { const z = tcell(tcur.i, tcur.c, tcur.s), now = Date.now(), d = Number(k), comb = z && typeof z.f === 'number' && now - tlastKey < 900 ? z.f * 10 + d : d; tlastKey = now; tSetFret(comb <= 24 ? comb : d); }
    else if (k === 'ArrowLeft') tMove(-1, 0); else if (k === 'ArrowRight') tMove(1, 0); else if (k === 'ArrowUp') tMove(0, 1); else if (k === 'ArrowDown') tMove(0, -1);
    else if (k === 'Enter' || k === 'Tab') tMove(tDurEff(), 0);
    else if (k === '[') { const L = [1, 2, 4, 8, 16], x = L.indexOf(tdur); if (x > 0) { tdur = L[x - 1]; tdot = false; syncTools(); } }
    else if (k === ']') { const L = [1, 2, 4, 8, 16], x = L.indexOf(tdur); if (x < 4) { tdur = L[x + 1]; tdot = false; syncTools(); } }
    else if (k === 'Escape' && tsl.length) { tslClear(); }
    else if (k === 'Backspace' || k === 'Delete') tDel();
    else if (['h', 'p', '/', '\\', 'b', '~', 'x', 't'].includes(k)) tTech(k);
    else if (k === 'm' || k === 'M') tPM();
    else if (k === 'r' || k === 'R') tRest();
    else if (k === 'Escape') setTabMode(false); else used = false;
    if (used) { melKeyOn(); e.preventDefault(); e.stopPropagation(); }
  }, true);
  const chgOf = (b) => (b.chg || []).slice().sort((a, c) => a.k - c.k);
  const setChg = (b, k, c) => { const a = (b.chg || []).filter((x) => x.k !== k); a.push({ k, c }); b.chg = a.sort((p, q) => p.k - q.k); };
  const delChg = (b, k) => { b.chg = (b.chg || []).filter((x) => x.k !== k); if (!b.chg.length) delete b.chg; };
  function chordMenu(i, k, x, y) {
    const b = cur.bars[i];
    showMenu(x, y, (m) => {
      m.append(mk('div', 'pm-t', k === 0 ? '이 마디의 코드' : '여기부터 바뀔 코드'));
      const w = mk('div', 'pm-w');
      cur.cset.forEach((sl) => {
        const on = k === 0 ? b.chord === sl.id : (chgOf(b).find((z) => z.k === k) || {}).c === sl.id;
        const e = mk('button', on ? 'on' : '', slLabel(sl));
        e.onclick = () => { if (k === 0) b.chord = sl.id; else setChg(b, k, sl.id); closeMenu(); render(false); };
        w.append(e);
      });
      m.append(w);
      const nw = mk('button', 'linkbtn', '＋ 새 코드 만들기'), row = mk('div', 'pm-new'); row.hidden = true;
      const inp = mk('input', ''); inp.placeholder = '코드 이름 (예: Am7)'; inp.autocomplete = 'off'; inp.autocapitalize = 'off'; inp.spellcheck = false;
      const go = mk('button', 'primary', '추가'); row.append(inp, go);
      const apply = () => {
        const nm = parseNames(inp.value)[0]; if (!nm) return G.toast('코드 이름을 적어 주세요');
        let sl = cur.cset.find((s) => s.name === nm);
        if (!sl) { const same = chords().filter((c) => c.name === nm); sl = { id: uid(), name: nm, form: same.length === 1 ? same[0].id : null }; cur.cset.push(sl); }
        if (k === 0) b.chord = sl.id; else setChg(b, k, sl.id);
        closeMenu(); render(false);
      };
      go.onclick = apply; inp.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); apply(); } };
      nw.onclick = () => { row.hidden = false; nw.hidden = true; inp.focus(); };
      m.append(nw, row);
      if (k > 0 && chgOf(b).some((z) => z.k === k)) { const e = mk('button', 'linkbtn danger', '이 코드 변경 없애기'); e.onclick = () => { delChg(b, k); closeMenu(); render(false); }; m.append(e); }
    });
  }
  function barMenu(i, x, y) {
    const pk = picked().includes(i) ? picked() : [i];
    if (!picked().includes(i)) { msel = new Set([i]); sel = i; anc = i; render(false); }
    showMenu(x, y, (m) => {
      m.append(mk('div', 'pm-t', pk.length > 1 ? `마디 ${pk.length}개` : `${dnoOf(i)}번 마디`));
      const add = (t, fn, cls = '') => { const e = mk('button', cls, t); e.onclick = () => { closeMenu(); fn(); }; m.append(e); };
      let openFly = null;
      const fly = (title, build) => {   // 버튼 오른쪽에 세부 버튼이 펼쳐지는 메뉴
        const wrap = mk('div', 'pm-fw'), btn = mk('button', 'pm-fb', title + '  ▸'), box = mk('div', 'pm-fly'); box.hidden = true; build(box, () => { closeMenu(); });
        btn.onclick = (ev) => { ev.stopPropagation(); if (openFly && openFly !== box) openFly.hidden = true; box.hidden = !box.hidden; openFly = box.hidden ? null : box;
          if (!box.hidden) { box.style.left = '100%'; box.style.right = 'auto'; box.style.top = '0px'; const r = box.getBoundingClientRect(); if (r.right > innerWidth - 8) { box.style.left = 'auto'; box.style.right = '100%'; } const r2 = box.getBoundingClientRect(); if (r2.bottom > innerHeight - 8) box.style.top = (innerHeight - 8 - r2.bottom) + 'px'; } };
        wrap.append(btn, box); m.append(wrap);
      };
      const chip = (box, t, fn, on) => { const e = mk('button', on ? 'on' : '', t); e.onclick = () => { closeMenu(); fn(); }; box.append(e); };
      if (pk.length === 1) fly('송폼', (box) => {
        const cl = cur.bars[i].label || ''; box.append(mk('div', 'pm-t', '이 마디부터 표시할 구간'));
        ['인트로', '벌스', '프리코러스', '코러스', '브릿지', '간주', '솔로', '아웃트로'].forEach((n) => chip(box, n, () => { cur.bars[i].label = n; persist(); render(false); }, cl === n));
        chip(box, '직접 입력…', () => { const v = prompt('송폼 이름 (예: 후렴1, Verse 2) — 비우면 지워요', cl); if (v !== null) { cur.bars[i].label = v.trim().slice(0, 12); persist(); render(false); } });
        if (cl) chip(box, '지우기', () => { delete cur.bars[i].label; persist(); render(false); });
      });
      if (NSTR() === 6) fly('기타 소리 바꾸기', (box) => {
        const tn = cur.bars[pk[0]].tn; box.append(mk('div', 'pm-t', '이 마디부터'));
        chip(box, '어쿠스틱', () => { cur.bars[pk[0]].tn = 'ac'; persist(); render(false); }, tn === 'ac');
        chip(box, '디스토션', () => { cur.bars[pk[0]].tn = 'dist'; persist(); render(false); }, tn === 'dist');
        if (tn) chip(box, '전환 지우기', () => { delete cur.bars[pk[0]].tn; persist(); render(false); });
      });
      if (pk.length === 1) add('템포 삽입…', () => tempoMenu(i, x, y));
      add('복제', () => { const cl = pk.map((k) => clone(cur.bars[k])); const at = pk[pk.length - 1] + 1; cur.bars.splice(at, 0, ...cl); msel = new Set(cl.map((_, n) => at + n)); sel = at; anc = at; render(); });
      add('삭제', () => { const s = new Set(pk); cur.bars = cur.bars.filter((_, n) => !s.has(n)); sel = Math.max(0, Math.min(pk[0], cur.bars.length - 1)); msel = new Set(); anc = sel; render(); }, 'danger');
    });
  }
  let vnotab = 0; try { vnotab = Number(localStorage.getItem('gs.vnotab')) === 1 ? 1 : 0; } catch (e) { /* noop */ }
  const syncVtab = () => { const b = $('#vtab'); if (b) { b.textContent = vnotab === 1 ? '타브 악보' : '리듬 악보'; b.classList.toggle('on', vnotab === 1); } };
  let vdia = false; try { vdia = localStorage.getItem('gs.vdia') === '1'; } catch (e) { /* noop */ }
  function lyFix(b, p) {
    if (b.lyv === 2) { delete b.lyric; return b.ly || null; }
    const ts = []; let t = 0; p.steps.forEach((s) => { ts.push(t); t += s.u; });
    if (!b.ly && b.lyric) {
      const w = b.lyric.split(/\s+/).filter(Boolean), sl = p.steps.map((s, k) => (s.k === 'r' || (s.k === 'n' && !s.rows.length) ? -1 : k)).filter((k) => k >= 0);
      b.ly = []; w.forEach((x, i) => { if (i < sl.length) b.ly[sl[i]] = x; });
    }
    if (b.ly) { const n = []; b.ly.forEach((w, k) => { if (w && ts[k] !== undefined) n[ts[k]] = w; }); b.ly = n; }
    b.lyv = 2; delete b.lyric; return b.ly || null;
  }
  const lyText = (b) => (b.ly || []).filter(Boolean).join(' ');

  /* ---------- 보컬 멜로디 오선 ---------- */
  G.cursorIcon = () => { const sp = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); sp.setAttribute('viewBox', '0 0 16 16'); sp.setAttribute('width', '16'); sp.setAttribute('height', '16'); sp.innerHTML = '<path d="M3 2l9 4-3.8 1.4L6.6 11z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>'; return sp; };
  function toolRows(box, kind) {
    const r1 = mk('div', 'trow'), r1a = mk('span', 'tgrp'), r1b = mk('span', 'tgrp'), r2 = mk('div', 'trow'), r3 = mk('div', 'trow'); r1.append(r1a, r1b); box.append(r1); if (kind !== 'mel') box.append(r2, r3); return { r1a, r1b, r2, r3 };
  }
  let melMode = false, mcur = { i: 0, c: 0 }, mtool = 'n', macc = 0, melBuilt = false, melHost = null;
  const LS = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v === '1'; } catch (e) { return d; } };
  let vtabOn = LS('gs.vtabon', true), vmelOn = LS('gs.vmelon3', false), mel1On = false;   // 1선 보기 기능 삭제
  const hasMel = () => !!cur && cur.bars.some((b) => b.mel && b.mel.length);
  const melRedraw = () => { persist(); drawPrev('#bprev', true); syncMel(); };
  const melOn = (bar, t) => (bar.mel || []).some((n) => n.c === t && !n.r);
  function melShiftLy(B, from, delta) { if (!B.ly) return; const n = []; B.ly.forEach((w, t) => { if (w) n[t >= from ? t + delta : t] = w; }); B.ly = n; }
  function melPlace(i, c, dia, rest) {
    const B = cur.bars[i], len = barLen(B), arr = B.mel || (B.mel = []), ex = arr.find((n) => n.c === c);
    if (ex) { if (rest) { ex.r = 1; delete ex.dia; delete ex.acc; } else { delete ex.r; ex.dia = dia; ex.acc = accFor(dia); macc = 0; } mcur = { i, c }; return melRedraw(); }
    const cov = arr.find((n) => n.c < c && c < n.c + n.d), cc = cov ? cov.c + cov.d : c, d = tDurEff();
    const nx = arr.filter((n) => n.c >= cc).sort((a, b) => a.c - b.c)[0];
    if (!nx && cc + d > len) return G.toast('마디 끝을 넘어요. 음표 길이를 줄여 주세요');
    if (nx && cc + d > nx.c) {
      const delta = cc + d - nx.c, end = Math.max(...arr.filter((n) => n.c >= nx.c).map((n) => n.c + n.d));
      if (end + delta > len) return G.toast('마디 끝을 넘어서 끼워 넣을 수 없어요. 뒤쪽 음 길이를 줄여 주세요');
      arr.forEach((n) => { if (n.c >= nx.c) n.c += delta; }); melShiftLy(B, nx.c, delta);
    }
    arr.push(rest ? { c: cc, d, r: 1 } : { c: cc, d, dia, acc: accFor(dia) }); macc = 0; mcur = { i, c: cc }; melRedraw();
  }
  const accFor = (dia) => (macc === 9 ? 0 : macc ? macc : G.mel.kAlt(cur.key || 0, dia));
  const melAt = (i, c) => (cur.bars[i].mel || []).find((n) => n.c === c);
  function melDel() { const { i, c } = mcur, B = cur.bars[i]; if (!B.mel) return; B.mel = B.mel.filter((n) => n.c !== c); if (!B.mel.length) delete B.mel; melRedraw(); }
  function melAdvance() { const n = melAt(mcur.i, mcur.c), d = n ? n.d : tDurEff(); let { i, c } = mcur; c += d; if (c >= barLen(cur.bars[i]) && i < cur.bars.length - 1) { i++; c = 0; } mcur = { i, c: Math.min(c, barLen(cur.bars[i]) - 1) }; melRedraw(); }
  function melSetDur(d, dot) {
    if (mtool !== 'rest') mtool = 'n';
    if (d !== undefined) tdur = d; if (dot !== undefined) tdot = dot; if (![2, 4, 8].includes(tdur)) tdot = false;
    const n = melAt(mcur.i, mcur.c); if (!n) return syncMel();
    const B = cur.bars[mcur.i], len = barLen(B), nd = tDurEff(), delta = nd - n.d, arr = B.mel;
    if (delta !== 0) {
      const after = arr.filter((q) => q.c >= n.c + n.d), adj = after.length && Math.min(...after.map((q) => q.c)) === n.c + n.d;
      if (delta > 0 && !adj && after.length && n.c + nd > Math.min(...after.map((q) => q.c))) { /* 겹치면 뒤로 밀기 */ }
      const move = delta > 0 ? after.filter((q) => q.c < n.c + nd) : (adj ? after : []);
      if (adj || delta > 0 && move.length) { const end = Math.max(n.c + nd, ...after.map((q) => q.c + q.d + delta)); if (adj && end > len) return G.toast('마디 끝을 넘어서 길이를 못 늘려요'); if (adj) after.forEach((q) => { q.c += delta; }); else if (move.length) { const sh = n.c + nd - Math.min(...move.map((q) => q.c)); if (Math.max(...after.map((q) => q.c + q.d)) + sh > len) return G.toast('마디 끝을 넘어서 길이를 못 늘려요'); after.forEach((q) => { q.c += sh; }); } }
      else if (n.c + nd > len) return G.toast('마디 끝을 넘어요');
    }
    n.d = nd; melRedraw();
  }
  function melStep(dd) { const n = melAt(mcur.i, mcur.c); if (!n || n.r) return; n.dia = Math.max(21, Math.min(46, n.dia + dd)); n.acc = G.mel.kAlt(cur.key || 0, n.dia); melRedraw(); }
  function melTie() { const n = melAt(mcur.i, mcur.c); if (!n || n.r) return G.toast('이음줄을 걸 음표를 먼저 눌러 주세요'); if (n.tie) delete n.tie; else n.tie = 1; melRedraw(); }
  function melAcc(a) {
    const n = melAt(mcur.i, mcur.c);
    if (n && !n.r) { const v = a === 9 ? 0 : a; n.acc = n.acc === v && a !== 9 ? G.mel.kAlt(cur.key || 0, n.dia) : v; macc = 0; return melRedraw(); }
    macc = macc === a ? 0 : a; syncMel();
  }
  function syncMel() {
    document.querySelectorAll('#meltools [data-mt]').forEach((b) => b.classList.toggle('on', b.dataset.mt === mtool));
    document.querySelectorAll('#meltools [data-acc]').forEach((b) => { const n = melAt(mcur.i, mcur.c), cur2 = n && !n.r ? n.acc : macc, v = Number(b.dataset.acc); b.classList.toggle('on', v === 9 ? macc === 9 : (v === cur2 && cur2 !== 0 && !(n && !n.r && cur2 === G.mel.kAlt(cur.key || 0, n.dia)))); });
    document.querySelectorAll('#meltools [data-dur]').forEach((b) => b.classList.toggle('on', Number(b.dataset.dur) === tdur));
    { const tb = document.querySelector('#meltools [data-tie]'); if (tb) { const n = melAt(mcur.i, mcur.c); tb.classList.toggle('on', !!(n && !n.r && n.tie)); } }
    const dt = document.querySelector('#meltools [data-dot]'); if (dt) { dt.classList.toggle('on', tdot); dt.disabled = ![2, 4, 8].includes(tdur); }
  }
  function buildMelTools() {
    const box = $('#meltools'); if (!box || melBuilt) return; melBuilt = true;
    const rows = toolRows(box, 'mel');
    const mb = (row, k, t, ti, key) => { const e = mk('button', k === 'del' ? 'danger' : '', ''); e.append(...(typeof t === 'string' ? [document.createTextNode(t)] : t)); e.dataset[key || 'mt'] = k; e.title = ti; e.onclick = () => { mtool = mtool === k ? 'n' : k; syncMel(); }; row.append(e); return e; };
    mb(rows.r1a, 'del', '지우기', '누른 칸의 음표 지우기 (Backspace)');
    [[1, '♯ 샵', '반음 올림 — 고른 음에 적용, 없으면 다음에 찍는 음에'], [-1, '♭ 플랫', '반음 내림 — 고른 음에 적용, 없으면 다음에 찍는 음에']].forEach(([a2, t, ti]) => { const e = mk('button', '', t); e.dataset.acc = a2; e.title = ti; e.onclick = () => melAcc(a2); rows.r1a.append(e); });
    { const e = mk('button', '', '⌒ 이음줄'); e.dataset.tie = '1'; e.title = '고른 음을 다음 같은 높이 음과 이어요 (단축키 T)'; e.onclick = () => melTie(); rows.r1a.append(e); }
    mb(rows.r1b, 'rest', '쉼표 (R)', '누른 칸에 쉼표 (단축키 R)');
    [[1, '1/16', 'A'], [2, '1/8', 'S'], [4, '1/4', 'D'], [8, '1/2', 'F'], [16, '1/1', 'G']].forEach(([v, t, kk]) => { const e = mk('button', 'durb'); e.append(mk('span', 'dl', t), mk('kbd', '', kk)); e.dataset.dur = v; e.onclick = () => melSetDur(v); rows.r1b.append(e); });
    const dd = mk('button', 'durb', '·'); dd.dataset.dot = '1'; dd.title = '점음표 (1.5배)'; dd.onclick = () => melSetDur(undefined, !tdot); rows.r1b.append(dd);
  }
  function setMel(v) {
    if (v && lyMode) setLy(false); if (v && patMode) setPatMode(false); if (v && tabMode) setTabMode(false);
    melMode = v; melKeyUntil = 0; const b = $('#melmode'); if (b) b.classList.toggle('on', v); { const em = $('#emode'); if (em) em.classList.toggle('on', tabMode || melMode); }
    if (v) { buildMelTools(); if (mcur.i >= cur.bars.length) mcur = { i: 0, c: 0 }; }
    $('#meltools').hidden = !v; syncMel(); drawPrev('#bprev', true);
  }
  $('#melmode').onclick = () => setMel(!melMode);
  // 멜로디 편집 키보드(↑↓ 음 높이 등)는 악보나 도구를 직접 만진 뒤 20초 동안만 작동 → 화살표로 화면을 스크롤하다가 음이 바뀌는 사고 방지
  let melKeyUntil = 0; const melKeyOn = () => { melKeyUntil = Date.now() + 20000; };
  document.addEventListener('pointerdown', (e) => { if (melMode && e.target.closest && e.target.closest('#bprev, #meltools')) melKeyOn(); }, true);
  document.addEventListener('keydown', (e) => {
    if (!melMode || !cur || $('#p-songs').hidden || stab !== 'b' || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target, tag = t && t.tagName; if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
    if (Date.now() > melKeyUntil) return;   // 한동안 악보를 만진 적이 없으면 키는 평소처럼 (스크롤 등) 동작
    const k = /^Key[A-Z]$/.test(e.code || '') ? e.code.slice(3).toLowerCase() : e.key, DK = { a: 1, s: 2, d: 4, f: 8, g: 16 }; let used = true;
    if (DK[k] && !e.shiftKey) melSetDur(DK[k], false);
    else if (k === '.') melSetDur(undefined, !tdot);
    else if (k === 'ArrowUp') { if (e.shiftKey) melAcc(1); else melStep(1); } else if (k === 'ArrowDown') { if (e.shiftKey) melAcc(-1); else melStep(-1); }
    else if (k === 'ArrowLeft') { let { i, c } = mcur; c--; if (c < 0 && i > 0) { i--; c = barLen(cur.bars[i]) - 1; } mcur = { i, c: Math.max(0, c) }; melRedraw(); }
    else if (k === 'ArrowRight') { let { i, c } = mcur; c++; if (c >= barLen(cur.bars[i]) && i < cur.bars.length - 1) { i++; c = 0; } mcur = { i, c: Math.min(c, barLen(cur.bars[i]) - 1) }; melRedraw(); }
    else if (k === 'Enter' || k === 'Tab') melAdvance();
    else if (k === 'r' || k === 'R') { melPlace(mcur.i, mcur.c, 0, true); melAdvance(); }
    else if (k === 'Backspace' || k === 'Delete') melDel();
    else if (k === 't' || k === 'T') melTie();
    else if (k === 'Escape') setMel(false); else used = false;
    if (used) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  function melOverlay(mw, msvg, gm, bars) {
    const H = msvg.viewBox.baseVal.height, M = G.mel;
    mw.classList.add('meledit');
    gm.bars.forEach((r) => {
      const i = r.no - 1, h = mk('div', 'melhit'); h.dataset.bar = i;
      h.style.left = ((r.tx0 - r.tw / 2) / gm.W * 100) + '%'; h.style.width = (r.tw * r.n / gm.W * 100) + '%'; h.style.top = ((M.TOPY - 36) / H * 100) + '%'; h.style.height = ((M.BOT - M.TOPY + 72) / H * 100) + '%';
      const at = (e) => { const bb = h.getBoundingClientRect(), c = Math.max(0, Math.min(r.n - 1, Math.round((e.clientX - bb.left) / bb.width * r.n - 0.5))), y = M.TOPY - 36 + (e.clientY - bb.top) / bb.height * (M.BOT - M.TOPY + 72); return { c, dia: Math.max(21, Math.min(46, M.yToDia(y))) }; };
      const gh = mk('div', 'melghost'); gh.hidden = true; h.append(gh);
      h.onmousemove = (e) => { const p = at(e); gh.hidden = false; gh.style.left = (p.c * 100 / r.n) + '%'; gh.style.width = (100 / r.n) + '%'; gh.style.top = ((M.diaToY(p.dia) - 5 - (M.TOPY - 36)) / (M.BOT - M.TOPY + 72) * 100) + '%'; gh.style.height = (10 / (M.BOT - M.TOPY + 72) * 100) + '%'; };
      h.onmouseleave = () => { gh.hidden = true; };
      const clickAt = (e) => { const p = at(e); mcur = { i, c: p.c }; if (mtool === 'tempo') { mtool = 'n'; syncMel(); return tempoMenu(i, e.clientX, e.clientY); } if (mtool === 'del') { const n = melAt(i, p.c); if (n) return melDel(); return melRedraw(); } if (mtool === 'rest') return melPlace(i, p.c, 0, true); const ex = melAt(i, p.c); if (ex && !ex.r && ex.dia === p.dia && !macc) { return melRedraw(); } melPlace(i, p.c, p.dia, false); };
      let drag = null, sup = false;
      const noteAt = (e) => { if (mtool === 'del' || mtool === 'rest' || mtool === 'tempo') return null; const p = at(e), n = melAt(i, p.c); return n && !n.r ? n : null; };
      h.addEventListener('touchstart', (e) => { const t = e.touches[0]; if (t && noteAt(t)) e.preventDefault(); }, { passive: false });   // 음표를 잡을 때만 화면 스크롤을 막음
      h.onpointerdown = (e) => { const n = noteAt(e); if (!n) return; drag = { n, x: e.clientX, y: e.clientY, moved: false, id: e.pointerId, touch: e.pointerType === 'touch' }; try { h.setPointerCapture(e.pointerId); } catch (er) { /* noop */ } };
      h.onpointermove = (e) => { if (!drag || e.pointerId !== drag.id) return; if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return; drag.moved = true; const p = at(e); gh.hidden = false; gh.style.left = (p.c * 100 / r.n) + '%'; gh.style.width = (100 / r.n) + '%'; gh.style.top = ((M.diaToY(p.dia) - 5 - (M.TOPY - 36)) / (M.BOT - M.TOPY + 72) * 100) + '%'; gh.style.height = (10 / (M.BOT - M.TOPY + 72) * 100) + '%'; };
      const endDrag = (e, ok) => {
        const d = drag; drag = null; if (!d || e.pointerId !== d.id) return; try { h.releasePointerCapture(e.pointerId); } catch (er) { /* noop */ }
        if (!d.moved) { if (ok && d.touch) clickAt(e); return; }
        sup = true; setTimeout(() => { sup = false; }, 400); gh.hidden = true; if (!ok) return;
        const p = at(e), n = d.n, arr = cur.bars[i].mel;   // 위아래로 끌면 음 높이, 옆으로 끌면 위치(빈 자리일 때)가 바뀜
        n.dia = p.dia; n.acc = G.mel.kAlt(cur.key || 0, n.dia);
        if (p.c !== n.c && p.c + n.d <= barLen(cur.bars[i]) && !arr.some((q) => q !== n && q.c < p.c + n.d && p.c < q.c + q.d)) { const B = cur.bars[i]; if (B.ly && B.ly[n.c]) { B.ly[p.c] = B.ly[n.c]; delete B.ly[n.c]; } n.c = p.c; arr.sort((a, b) => a.c - b.c); }
        mcur = { i, c: n.c }; macc = 0; melRedraw();
      };
      h.onpointerup = (e) => endDrag(e, true); h.onpointercancel = (e) => endDrag(e, false);
      h.onclick = (e) => { e.stopPropagation(); if (sup) { sup = false; return; } clickAt(e); };
      mw.append(h);
    });
    void msvg; void bars;
  }
  let skipHead = false, lastBreaks = null;
  /* 보기 화면: 여러 파트를 한 곡 위에 겹쳐서(마디 줄을 맞춰 위아래로) 보기 / 재생할 파트 고르기 */
  const VKEY = 'gs.partvis';
  const vload = () => { try { return JSON.parse(localStorage.getItem(VKEY)) || {}; } catch (e) { return {}; } };
  const vsave = (o) => { try { localStorage.setItem(VKEY, JSON.stringify(o)); } catch (e) { /* noop */ } };
  const okIds = (a) => (a || []).filter((id) => cur.parts && cur.parts.some((p) => p.id === id));
  const visIds = () => { if (!cur || !cur.parts || !cur.ap) return []; const v = okIds((vload()[cur.id] || {}).v); return v.length ? v : [cur.ap]; };
  const playIds = () => { if (!cur || !cur.parts || $('#p-sview').hidden) return cur && cur.ap ? [cur.ap] : []; const e = vload()[cur.id] || {}, pl = okIds(e.p); return pl.length ? pl : visIds(); };
  function setVisP(kind, id) {
    const o = vload(), e = o[cur.id] || (o[cur.id] = {}), base = kind === 'v' ? visIds() : (okIds(e.p).length ? okIds(e.p) : visIds()), s = new Set(base);
    if (s.has(id)) { if (s.size > 1) s.delete(id); else return; } else s.add(id);
    e[kind] = cur.parts.map((p) => p.id).filter((x) => s.has(x)); vsave(o); drawParts(); drawPrev('#vprev');
  }
  function withPart(id, fn) {
    if (!cur.parts || id === cur.ap) return fn(); const act = curPart(), tgt = cur.parts.find((q) => q.id === id); if (!tgt) return fn();
    ensureIds(); act.data = grab(); putPart(tgt);
    try { return fn(); } finally { tgt.data = grab(); putPart(act); }
  }
  function drawMulti(box) {
    const ids = visIds(), tmps = []; let breaks = null;
    ids.forEach((id, k) => {
      const tmp = mk('div', 'vtmp'); tmp.dataset.v = '1'; box.append(tmp); skipHead = k > 0; G.forceBreaks = k > 0 ? breaks : null;
      try { withPart(id, () => { drawPrev0(tmp, false); if (k === 0) breaks = lastBreaks; }); } finally { skipHead = false; G.forceBreaks = null; }
      tmps.push({ tmp, name: cur.parts.find((q) => q.id === id).name });
    });
    const groups = tmps.map(({ tmp }) => { const gs = []; let g = []; [...tmp.children].forEach((c) => { g.push(c); if (c.classList.contains('sys')) { gs.push(g); g = []; } }); if (g.length) gs.push(g); return gs; });
    box.replaceChildren(); const n = Math.max(...groups.map((g) => g.length));
    for (let r = 0; r < n; r++) { const wrap = mk('div', 'vsysgrp'); tmps.forEach((t, k) => { const g = groups[k][r]; if (!g) return; const lb = mk('div', 'plabel', t.name); if (r === 0 && k === 0) { /* 제목 머리글은 위에 */ } const hd = g.filter((c) => c.classList.contains('shead')); hd.forEach((c) => box.append(c)); const rest = g.filter((c) => !c.classList.contains('shead')); if (tmps.length > 1) wrap.append(lb); rest.forEach((c) => wrap.append(c)); }); box.append(wrap); }
  }

  // 마디 검색: 마디 번호(악보에 적힌 번호) 또는 가사를 입력하면 해당 마디로 이동
  const normQ = (t) => String(t || '').replace(/[\s\-_,.!?'"]/g, '').toLowerCase();
  let findLast = { q: '', i: -1 };
  function findBar(q) {
    const t = q.trim(); if (!t || !cur) return -1;
    if (/^\d+$/.test(t)) { const n = Number(t); for (let i = 0; i < cur.bars.length; i++) if (dnoOf(i) === n) return i; return -1; }
    const nq = normQ(t); if (!nq) return -1;
    const txt = (b) => normQ(((b.ly || []).filter(Boolean).join('')) + (b.label || ''));
    const start = findLast.q === t ? findLast.i + 1 : 0;
    for (let k = 0; k < cur.bars.length; k++) { const i = (start + k) % cur.bars.length; if (txt(cur.bars[i]).includes(nq)) return i; }
    return -1;
  }
  function goBar(box, q, msg) {
    const i = findBar(q);
    if (i < 0) return;
    findLast = { q: q.trim(), i };
    const root = $(box === 'v' ? '#vprev' : '#bprev'); let tgt = null;
    root.querySelectorAll('.sys').forEach((w0) => { if (tgt) return; const gm = w0._svg && w0._svg._geo; if (gm && gm.bars.some((x) => x.no === i + 1)) tgt = (w0.style.display === 'none' && w0._mel) ? w0._mel : w0; });
    if (!tgt) { const an = root.querySelector(`.bnoanc[data-bno="${i + 1}"]`); tgt = an; }
    if (!tgt) return;
    msg.textContent = ''; playTarget = box === 'v' ? '#vprev' : '#bprev'; if (box === 'v') startBar = i; markBar(i, 'start', true);
    const r = tgt.getBoundingClientRect(), st = document.querySelector(box === 'v' ? '#vstk' : '#stk'), off = st ? st.getBoundingClientRect().bottom : 60;
    const vs = box === 'v' ? vsc() : (matchMedia('(min-width:760px)').matches ? $('#bprev').parentElement : null);
    if (vs) { const sr = vs.getBoundingClientRect(); vs.scrollTo({ top: vs.scrollTop + r.top - sr.top - 60, behavior: 'smooth' }); } else window.scrollTo({ top: window.scrollY + r.top - off - 30, behavior: 'smooth' });
    const w = root.querySelector('.zwrap, .zwrap2') ; if (w && w.scrollLeft) w.scrollLeft = 0;
  }
  function mkFind(box) {
    const d = mk('div', 'vfind noprint'), inp = mk('input'), msg = mk('span', 'hint');
    inp.type = 'search'; inp.placeholder = '마디·가사 검색'; inp.enterKeyHint = 'search';
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); goBar(box, inp.value, msg); } });
    inp.addEventListener('input', () => { msg.textContent = ''; findLast = { q: '', i: -1 }; });
    const go = mk('button', 'vfgo'); go.innerHTML = '<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="8.5" cy="8.5" r="5.5"/><path d="M13 13l4 4"/></svg>'; go.type = 'button'; go.title = '검색'; go.onclick = () => goBar(box, inp.value, msg);
    d.append(inp, go, msg); return d;
  }
  (function () { const v = document.querySelector('#vstk .vctl'); if (v && !v.querySelector('.vfind')) v.append(mkFind('v')); const s = document.querySelector('#sctl'); if (s && !s.querySelector('.vfind')) s.append(mkFind('b')); })();
  const vsc = () => { const e = $('#vprev'); return (matchMedia('(min-width:760px)').matches || document.body.classList.contains('vfull')) && e ? (e.parentElement.classList.contains('zwrap') ? e.parentElement : e) : null; };
  function drawPrev(target, mini) {
    const sc = target === '#vprev' ? vsc() : (target === '#bprev' && matchMedia('(min-width:760px)').matches && $('#bprev') ? $('#bprev').parentElement : null), gy = () => (sc ? sc.scrollTop : window.scrollY), sy_ = (y) => { if (sc) sc.scrollTop = y; else window.scrollTo(0, y); };
    if (target === '#vprev' && visIds().length > 1) { const sy0 = gy(); drawMulti($('#vprev')); sy_(sy0); return; }
    const sy = gy(); { const v1 = target === '#vprev' ? visIds() : []; if (v1.length === 1 && v1[0] !== cur.ap) withPart(v1[0], () => drawPrev0(target, mini)); else drawPrev0(target, mini); }
    if (Math.abs(gy() - sy) > 1) sy_(sy); requestAnimationFrame(() => { if (Math.abs(gy() - sy) > 1) sy_(sy); });
  }
  function drawPrev0(target, mini) {
    const edit = target !== undefined && !!mini && lyMode;
    const box = typeof target === 'string' ? $(target) : (target && target.nodeType ? target : $('#sprev')); box.replaceChildren();
    const head = mk('div', 'shead');
    if (mini) { if (!cur.bars.length) { box.append(mk('span', 'hint', '마디를 추가하면 여기에 악보가 보여요')); return; } } else {
    head.append(mk('h2', '', cur.title || '(제목 없음)'));
    const meta = [cur.artist, cur.capo ? `Capo ${cur.capo}` : '', tempoText() ? `♩ = ${tempoText()}` : '', cur.tuning || '', `총 ${cntBars()}마디`].filter(Boolean).join('  ·  ');
    if (meta) head.append(mk('div', 'smeta', meta));
    if (!skipHead) box.append(head); }
    if (!cur.bars.length) return;
    let prevTs = null;
    const tmLab = tempoMap().lab;
    const bars0 = cur.bars.map((b, i) => {
      const p = b.free ? freePat(b) : (bpat(b) || REST_PAT), ch = chordOf(b.chord) || EMPTY_CH;
      const sameSig = (a, c) => a === c || (G.TS[a].n === G.TS[c].n && G.TS[a].d === G.TS[c].d), showTS = i === 0 || !sameSig(p.ts, prevTs); prevTs = p.ts;
      return { p, ch, chs: chgOf(b).filter((x) => x.k >= 1 && x.k < p.steps.length).map((x) => ({ ch: chordOf(x.c) || EMPTY_CH, k: x.k })), no: i + 1, dno: dnoOf(i), label: b.label || '', tp: tmLab[i], ly: lyFix(b, p), showTS, mk: b.mk, tn: b.tn };
    });
    const penOn = pencil && tabMode && box.id === 'bprev', bars = penOn ? bars0.slice(pfa, pfa + 2) : bars0; G.penLH = penOn ? 24 : 0;
    const keepScroll = mini ? box.scrollTop : 0;
    const cw = ((document.body.classList.contains('vtwo') && box.id === 'vprev') ? (box.clientWidth - 48) / 2 : (box.clientWidth || (window.innerWidth - 36))) / (box.closest && box.closest('#vprev,#bprev') ? zoomK : 1), narrow = cw < 1000;   // 좁은 화면(아이폰·아이패드 세로)은 한 줄에 들어갈 마디 수를 줄여서 글자가 작아지지 않게
    const isV = target === '#vprev' || (!!target && !!target.dataset && !!target.dataset.v), tl = tabless(), melShown = tl || ((isV ? vmelOn : melMode) && (hasMel() || melMode)), tabShown = tl ? (tabMode || patMode) : true;
    G.hideLy = melShown; const one1 = isV && mel1On; G.leadX = melShown ? ((cur.key && !one1 ? Math.abs(cur.key) * 7.5 + 4 : 0) + (tl ? 16 : 0)) : 0;
    G.nStr = NSTR(); G.pbk = (isV && cur.pbk && cur.pbk.length) ? new Set(cur.pbk) : null; const sysList = G.systems(bars, penOn ? 700 : (document.body.classList.contains('vtwo') && box.id === 'vprev') ? 1100 : cw >= 700 ? 1100 : narrow ? Math.max(300, cw * 0.97) : 1180, penOn ? 2 : (isV && vnotab === 2) ? (narrow ? 2 : 4) : 5, edit, isV && vdia, (isV && vnotab === 2) ? (narrow ? 1.25 : 1.5) : narrow ? 1 : 1.3, isV ? vnotab : 0);
    const pbSet = G.pbk; G.pbk = null; G.penLH = 0; G.hideLy = false; G.leadX = 0; lastBreaks = sysList.map((s) => s._geo.bars.length);
    sysList.forEach((svg) => {
      const w = mk('div', 'sys'); w.append(svg); w._svg = svg; if (pbSet && svg._geo.bars.length && pbSet.has(svg._geo.bars[0].no - 1)) w.dataset.pb = '1';
      let mw = null;
      if (melShown) {
        const gm0 = svg._geo, vw0 = parseFloat(svg.style.width) || 100;
        const msvg = G.melSVG({ one: one1, ref: (() => { const a = []; cur.bars.forEach((b) => (b.mel || []).forEach((n) => { if (!n.r) a.push(n.dia); })); a.sort((p, q) => p - q); return a.length ? a[a.length >> 1] : 34; })(), key: cur.key || 0, W: gm0.W, hasLy: cur.bars.some((b) => b.ly && b.ly.some(Boolean)) || lyMode, sel: melMode ? mcur : null, showTS: !tabShown, chords: !tabShown, lyEdit: edit,
          bars: gm0.bars.map((g) => ({ g, bar: cur.bars[g.no - 1], prevBar: cur.bars[g.no - 2], no: g.no, dno: dnoOf(g.no - 1), ts: g.ts, showTS: g.showTS, last: g.no === cur.bars.length, chords: g.cz.map((c) => ({ x: c.x, name: c.name })) })) });
        mw = mk('div', 'melw'); mw.append(msvg); mw._geo = gm0; mw._sv = msvg; mw.style.width = vw0 + '%'; msvg.style.width = '100%'; w._mel = mw;
        if (melMode && mini) melOverlay(mw, msvg, gm0, bars);
        box.append(mw); mw._h = msvg.viewBox.baseVal.height;
        if (!tabShown) w.style.display = 'none';
      }
      if (mini && !lyMode && !tabMode) {
        w.classList.add('barsel'); const gm = svg._geo, vw = parseFloat(svg.style.width) || 100;
        w.style.width = vw + '%'; svg.style.width = '100%';
        const pk = picked();
        gm.bars.forEach((r) => {
          const d = mk('div', 'bhit' + (pk.includes(r.no - 1) ? ' on' : '')); d.dataset.i = r.no - 1; d.title = `${dnoOf(r.no - 1)}번 마디`;
          d.style.left = (r.x0 / gm.W * 100) + '%'; d.style.width = (r.w0 / gm.W * 100) + '%';
          bindBar(d, r.no - 1);
          const z = mk('div', 'bchz'); z.style.top = ((gm.TOP - 32) / gm.H * 100) + '%'; z.style.height = (32 / gm.H * 100) + '%'; z.title = '눌러서 코드 바꾸기 (마디 중간 위치를 누르면 거기서 코드가 바뀌어요)';
          const mk2 = mk('div', 'chmark'); mk2.hidden = true; d.append(mk2);
          const nearest = (e) => { const bb = d.getBoundingClientRect(), xv = r.x0 + (e.clientX - bb.left) / bb.width * r.w0; let best = r.steps[0]; r.steps.forEach((s) => { if (Math.abs(s.x - xv) < Math.abs(best.x - xv)) best = s; }); return best; };
          z.onmousemove = (e) => { const s = nearest(e); mk2.hidden = false; mk2.style.left = ((s.x - r.x0) / r.w0 * 100) + '%'; };
          z.onmouseleave = () => { mk2.hidden = true; };
          z.onclick = (e) => { e.stopPropagation(); const s = nearest(e), idx = r.no - 1; if (!picked().includes(idx)) { msel = new Set(); sel = idx; anc = idx; render(false); } chordMenu(idx, s.k, e.clientX, e.clientY); };
          z.ondblclick = (e) => e.stopPropagation(); z.draggable = false; z.onmousedown = (e) => e.stopPropagation();
          d.ondblclick = (e) => barMenu(r.no - 1, e.clientX, e.clientY); d.oncontextmenu = (e) => { e.preventDefault(); barMenu(r.no - 1, e.clientX, e.clientY); };
          d.append(z);
          r.cz.forEach((c) => {
            const l = mk('div', 'bchl'); l.title = '눌러서 이 코드 바꾸기';
            l.style.left = ((c.x - 3 - r.x0) / r.w0 * 100) + '%'; l.style.width = ((c.w + 6) / r.w0 * 100) + '%'; l.style.top = ((gm.TOP - 30) / gm.H * 100) + '%'; l.style.height = (26 / gm.H * 100) + '%';
            l.onclick = (e) => { e.stopPropagation(); const idx = r.no - 1; if (!picked().includes(idx)) { msel = new Set(); sel = idx; anc = idx; render(false); } chordMenu(idx, c.k, e.clientX, e.clientY); };
            l.onmousedown = (e) => e.stopPropagation(); l.ondblclick = (e) => e.stopPropagation(); d.append(l);
          });
          w.append(d);
        });
      }
      if (mini && tabMode && !lyMode) {
        w.classList.add('tabedit'); const gm = svg._geo, vw = parseFloat(svg.style.width) || 100;
        w.style.width = vw + '%'; svg.style.width = '100%';
        gm.bars.forEach((r) => {
          const i = r.no - 1, h = mk('div', 'tabhit'); h.dataset.bar = i; h.dataset.n = r.n;
          h.style.left = ((r.tx0 - r.tw / 2) / gm.W * 100) + '%'; h.style.width = (r.tw * r.n / gm.W * 100) + '%';
          h.style.top = ((r.sy5 - r.lh / 2) / gm.H * 100) + '%'; h.style.height = (r.lh * r.ns / gm.H * 100) + '%';
          const at = (e) => { const bb = h.getBoundingClientRect(); return { c: Math.max(0, Math.min(r.n - 1, Math.floor((e.clientX - bb.left) / bb.width * r.n))), s: r.ns - 1 - Math.max(0, Math.min(r.ns - 1, Math.floor((e.clientY - bb.top) / bb.height * r.ns))) }; };
          const ghost = mk('div', 'tghost'); ghost.hidden = true; ghost.style.width = (100 / r.n) + '%'; ghost.style.height = (100 / r.ns) + '%'; h.append(ghost);
          tsl.forEach((q) => { if (q.i !== i) return; const m = mk('div', 'tselc'); m.style.cssText = `left:${q.c * 100 / r.n}%;top:${(r.ns - 1 - q.s) * 100 / r.ns}%;width:${100 / r.n}%;height:${100 / r.ns}%`; h.append(m); });
          h.onmousemove = (e) => { const p = at(e); ghost.hidden = false; ghost.style.left = (p.c * 100 / r.n) + '%'; ghost.style.top = ((r.ns - 1 - p.s) * 100 / r.ns) + '%'; };
          h.onmouseleave = () => { ghost.hidden = true; };
          let dg = null, noClick = false;
          const gAt = (c) => { const g = colD(tfree0(i), r.n); return g.find((x) => x.c === c) || g.find((x) => x.c <= c && c < x.c + x.d); };
          const bendHit = (e, touch) => { const rb = svg.getBoundingClientRect(), sx = (e.clientX - rb.left) / rb.width * gm.W, sy = (e.clientY - rb.top) / rb.height * gm.H, bh = (r.bends || []).find((q) => Math.abs(sx - q.px) < 13 && Math.abs(sy - q.py) < 11); if (!bh) return false; bdrag = { i, c: bh.t, s: bh.s, x0: bh.x0, x1: bh.x1, rb, W: gm.W, touch, fast: !!bh.fast, rel: !!bh.rel }; return true; };
          const dgStart = (e, touch) => { if (bendHit(e, touch)) return; if (ttool === 'pm' || ttool === 'vib') { const p0 = at(e); pmd = { a: { i, c: p0.c }, e: { i, c: p0.c }, moved: false, touch, key: ttool }; return; } if (ttool !== 'n') return; const p = at(e); if (!touch && !tcell(i, p.c, p.s)) { tmq = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY, on: false }; return; } const g = gAt(p.c); if (!g) return; dg = { a: g.c, x: e.clientX, y: e.clientY, on: false, touch, timer: null }; if (touch) dg.timer = setTimeout(() => { if (dg) { dg.on = true; ghost.hidden = false; ghost.classList.add('drag'); } }, 280); };
          const dgMove = (e) => { if (!dg) return; if (!dg.on && !dg.touch && Math.hypot(e.clientX - dg.x, e.clientY - dg.y) > 6) { dg.on = true; ghost.classList.add('drag'); } if (!dg.on) { if (dg.touch && Math.hypot(e.clientX - dg.x, e.clientY - dg.y) > 8) { clearTimeout(dg.timer); dg = null; } return; } const p = at(e); ghost.hidden = false; ghost.style.left = (p.c * 100 / r.n) + '%'; ghost.style.top = '0'; ghost.style.height = '100%'; ghost.style.width = (100 / r.n) + '%'; dg.b = p.c; };
          const dgEnd = () => { if (!dg) return; clearTimeout(dg.timer); const d = dg; dg = null; ghost.classList.remove('drag'); ghost.style.height = (100 / 6) + '%'; if (d.on) { noClick = true; setTimeout(() => { noClick = false; }, 50); if (d.b !== undefined) tMoveGroup(i, d.a, d.b); } };
          h.addEventListener('mousedown', (e) => { if (e.button === 0) { dgStart(e, false); if (bdrag || pmd || tmq) e.preventDefault(); } });
          window.addEventListener('mousemove', (e) => { if (dg && !dg.touch) dgMove(e); });
          window.addEventListener('mouseup', () => { if (dg && !dg.touch) dgEnd(); });
          h.addEventListener('touchstart', (e) => { if (e.touches.length === 1) dgStart(e.touches[0], true); }, { passive: true });
          h.addEventListener('touchmove', (e) => { if (bdrag && bdrag.touch) { e.preventDefault(); return; } if (pmd && pmd.touch) return; if (dg && dg.touch) { if (dg.on) e.preventDefault(); dgMove(e.touches[0]); } }, { passive: false });
          h.addEventListener('touchend', () => { if (dg && dg.touch) { const was = dg.on; dgEnd(); if (was) noClick = true; setTimeout(() => { noClick = false; }, 400); } });
          h.onclick = (e) => { e.stopPropagation(); if (noClick || noBendClick || noPmClick) return; const p = at(e); tabClick(i, p.c, p.s); };
          if (tcur.i === i) { const m = mk('div', 'tcur'); m.style.width = (100 / r.n) + '%'; m.style.height = (100 / 6) + '%'; m.style.left = (tcur.c * 100 / r.n) + '%'; m.style.top = ((5 - tcur.s) * 100 / 6) + '%'; h.append(m); }
          w.append(h);
        });
      }
      if (edit) {
        const host = w._mel || w, HH = w._mel ? w._mel._h : svg._geo.H; host.classList.add('lyedit'); const gm = svg._geo, vw = parseFloat(svg.style.width) || 100;
        w.style.width = vw + '%'; svg.style.width = '100%';
        const ro = () => host.style.setProperty('--fs', (host.clientWidth / gm.W * 13) + 'px');
        if (window.ResizeObserver) new ResizeObserver(ro).observe(host); setTimeout(ro, 0);
        gm.bars.forEach((r) => {
          const bar = cur.bars[r.no - 1];
          r.slots.forEach((sl) => {
            const i = mk('input', 'lyov'); i.value = (bar.ly && bar.ly[sl.t]) || ''; i.autocomplete = 'off'; i.spellcheck = false; i.setAttribute('aria-label', `${r.no}번 마디 가사`);
            const wd = sl.w;
            i.style.left = (sl.x / gm.W * 100) + '%'; i.style.transform = 'translateX(-50%)'; i.style.width = (wd / gm.W * 100) + '%'; if (w._mel ? melOn(bar, sl.t) : sl.note) i.dataset.note = '1'; i.style.top = ((HH - 30) / HH * 100) + '%'; i.style.height = (26 / HH * 100) + '%';
            const fit = () => { const em = [...i.value].reduce((s, ch) => s + (ch.charCodeAt(0) < 128 ? 0.62 : 1.02), 0.5); i.style.minWidth = em + 'em'; }; fit();
            const all = lyAll;
            const save = () => { if (!bar.ly) bar.ly = []; bar.lyv = 2; bar.ly[sl.t] = i.value.trim(); fit(); persist(); };
            i._set = (v) => { i.value = v; save(); };
            i.onmouseenter = () => {
              if (!lyDrag) return; const a2 = all();
              if (!lyStart) { lyStart = i; return; }
              const s = a2.indexOf(lyStart), e2 = a2.indexOf(i); if (s < 0) return; if (s === e2 && !lyR) return; lySetRange(Math.min(s, e2), Math.max(s, e2));
            };
            i.oninput = () => {
              if (/\s/.test(i.value.trim())) { // 붙여넣기 등으로 여러 단어가 들어오면 다음 칸으로 나눠 넣기
                const ws = i.value.trim().split(/\s+/); i.value = ws[0] === '_' ? '' : ws[0]; save();
                const ns = lyNext(i, ws.length - 1); ws.slice(1).forEach((x, n) => { if (ns[n]) ns[n]._set(x === '_' ? '' : x); });
                const last = ns[Math.min(ns.length, ws.length - 1) - 1]; if (last) last.focus(); return;
              }
              if (/\s$/.test(i.value)) { i.value = i.value.trim(); save(); const nx = lyNext(i, 1)[0]; if (nx) nx.focus(); return; }
              save();
            };
            i.onchange = () => { lyPending = true; };
            i.onkeydown = (e) => {
              if (e.key === 'Enter') { e.preventDefault(); const nx = lyNext(i, 1)[0]; if (nx) nx.focus(); }
              else if (e.key === 'Backspace' && !i.value) { const pv = lyPrev(i); if (pv) { e.preventDefault(); pv.focus(); } }
            };
            host.append(i);
          });
        });
      }
      box.append(w);
    });

  }
  function render(redrawTop = true) {
    const sy = window.scrollY, hold = () => { if (Math.abs(window.scrollY - sy) > 1) window.scrollTo(0, sy); };
    render0(redrawTop); hold(); requestAnimationFrame(hold); setTimeout(hold, 60);
  }
  function render0(redrawTop) {
    ensure(); applyTab(); if (redrawTop) fillTop(); $('#bcount').textContent = cur.bars.length ? `· 총 ${cntBars()}마디` : ''; drawParts(); drawSlots(); drawDump(); drawRhythm(); drawPalette(); drawBars(); drawPrev('#bprev', true); persist();
  }
  let vfFromSet = false, openFromSet = false;
  // ── 애플펜슬: 줄 위에 숫자를 그리면 그 칸에 프렛 번호로 입력 ──
  const penNet = (() => { const n = window.GS_DNET2; if (!n) return null; const dec = (b, sc) => { const r = atob(b), a = new Float32Array(r.length); for (let i = 0; i < r.length; i++) { const v = r.charCodeAt(i); a[i] = (v > 127 ? v - 256 : v) * sc; } return a; }; return { h: n.h, w1: dec(n.w1, n.s1), b1: n.b1, w2: dec(n.w2, n.s2), b2: n.b2 }; })();
  const penRec = (strokes) => {   // 손글씨 숫자 인식: MNIST(사람이 쓴 숫자 6만 장)로 학습한 작은 신경망(digits.js)
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; strokes.forEach((s) => s.forEach((p) => { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }));
    const w = x1 - x0, h = y1 - y0, sc = 20 / Math.max(w, h, 1), c = document.createElement('canvas'); c.width = c.height = 28; const g = c.getContext('2d', { willReadFrequently: true });
    const paint = (dx, dy) => { g.fillStyle = '#000'; g.fillRect(0, 0, 28, 28); g.strokeStyle = '#fff'; g.lineWidth = 2.1; g.lineCap = g.lineJoin = 'round'; const ox = 14 - w * sc / 2 + dx, oy = 14 - h * sc / 2 + dy;
      strokes.forEach((s) => { g.beginPath(); s.forEach((p, i) => { const X = ox + (p.x - x0) * sc, Y = oy + (p.y - y0) * sc; i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); if (s.length === 1) g.lineTo(ox + (s[0].x - x0) * sc + 0.1, oy + (s[0].y - y0) * sc); g.stroke(); }); return g.getImageData(0, 0, 28, 28).data; };
    let im = paint(0, 0), m = 0, mx = 0, my = 0; for (let y = 0; y < 28; y++) for (let x = 0; x < 28; x++) { const v = im[(y * 28 + x) * 4]; m += v; mx += v * x; my += v * y; }
    if (m > 0) im = paint(Math.round(13.5 - mx / m), Math.round(13.5 - my / m));   // MNIST처럼 무게중심을 가운데로
    if (!penNet) return { d: 0 };
    const inp = new Float32Array(784); for (let i = 0; i < 784; i++) inp[i] = im[i * 4] / 255;
    const H = penNet.h, hid = new Float32Array(H); for (let j = 0; j < H; j++) hid[j] = penNet.b1[j];
    for (let i = 0; i < 784; i++) { const v = inp[i]; if (v < 0.01) continue; const o = i * H; for (let j = 0; j < H; j++) hid[j] += v * penNet.w1[o + j]; }
    for (let j = 0; j < H; j++) if (hid[j] < 0) hid[j] = 0;
    const out = penNet.b2.slice(); for (let j = 0; j < H; j++) { const v = hid[j]; if (v === 0) continue; for (let k = 0; k < 10; k++) out[k] += v * penNet.w2[j * 10 + k]; }
    let best = 0; out.forEach((v, k) => { if (v > out[best]) best = k; });
    if (w / Math.max(h, 1) < 0.12) best = 1;
    return { d: best };
  };
  const penSt = { strokes: [], cur: null, timer: 0, cv: null };
  function penCanvas() { if (penSt.cv) return penSt.cv; const c = document.createElement('canvas'); c.style.cssText = `position:fixed;left:0;top:0;width:${innerWidth}px;height:${innerHeight}px;pointer-events:none;z-index:9999`; c.width = innerWidth; c.height = innerHeight; document.body.append(c); penSt.cv = c; return c; }
  function penClear() { penSt.strokes = []; penSt.cur = null; if (penSt.cv) { penSt.cv.remove(); penSt.cv = null; } }
  function penCommit() {
    const ss = penSt.strokes; penSt.strokes = []; clearTimeout(penSt.timer);
    if (penSt.cv) { penSt.cv.remove(); penSt.cv = null; }
    if (!ss.length) return;
    const bb = (s) => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; s.forEach((p) => { a = Math.min(a, p.x); b = Math.max(b, p.x); c = Math.min(c, p.y); d = Math.max(d, p.y); }); return { x0: a, x1: b, y0: c, y1: d }; };
    const digs = []; ss.forEach((s) => { const b = bb(s), m = digs.find((d) => b.x0 < d.b.x1 + 4 && b.x1 > d.b.x0 - 4); if (m) { m.s.push(s); m.b = { x0: Math.min(m.b.x0, b.x0), x1: Math.max(m.b.x1, b.x1), y0: Math.min(m.b.y0, b.y0), y1: Math.max(m.b.y1, b.y1) }; } else digs.push({ s: [s], b }); });
    digs.sort((a, b) => a.b.x0 - b.b.x0);
    const all = bb(ss.flat()); let txt = digs.slice(0, 2).map((d) => penRec(d.s).d).join('');
    let v = parseInt(txt, 10); if (v > 24) v = parseInt(txt[0], 10);
    const cx = (all.x0 + all.x1) / 2, cy = (all.y0 + all.y1) / 2;
    let hit = null, bd = 1e9; document.querySelectorAll('#bprev .tabhit[data-bar]').forEach((e) => { const r = e.getBoundingClientRect(), dx = Math.max(r.left - cx, 0, cx - r.right), dy = Math.max(r.top - cy, 0, cy - r.bottom), d = Math.hypot(dx, dy); if (d < bd && d < 30) { bd = d; hit = e; } });
    if (!hit) return G.toast('줄 위에 써 주세요');
    const i = +hit.dataset.bar, n = +hit.dataset.n, gh = hit.querySelector('.tghost'), ns = gh ? Math.round(100 / parseFloat(gh.style.height)) : 6, hb = hit.getBoundingClientRect();
    const c = Math.max(0, Math.min(n - 1, Math.floor((cx - hb.left) / hb.width * n))), s = ns - 1 - Math.max(0, Math.min(ns - 1, Math.floor((cy - hb.top) / hb.height * ns)));
    ttool = 'n'; syncTools(); tcur = { i, c, s };
    tSetFret(v); tMove(tDurEff(), 0); G.toast(`${v} 입력`);
  }
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'pen' || !pencil || !e.target.closest || !e.target.closest('#bprev')) return;
    e.preventDefault(); e.stopPropagation(); penSt.cur = [{ x: e.clientX, y: e.clientY }]; clearTimeout(penSt.timer); penCanvas(); penSt.t = Date.now(); document.querySelectorAll('#bprev .tghost').forEach((g) => { g.hidden = true; });
  }, { passive: false, capture: true });
  const penBlock = (e) => { if (!pencil) return; const st = e.changedTouches && e.changedTouches[0] && e.changedTouches[0].touchType === 'stylus'; if (st || (penSt.t && Date.now() - penSt.t < 1500 && e.target.closest && e.target.closest('#bprev'))) { e.stopPropagation(); } };
  ['touchstart', 'touchmove', 'touchend', 'mousedown', 'mouseup', 'mousemove'].forEach((t) => document.addEventListener(t, penBlock, true));
  ['touchstart', 'touchmove'].forEach((t) => document.addEventListener(t, (e) => { if (!pencil) return; const x = e.changedTouches && e.changedTouches[0]; if (x && x.touchType === 'stylus' && e.cancelable) e.preventDefault(); }, { passive: false, capture: true }));   // 아이패드: 펜으로 쓸 때 화면이 밀리지 않게
  // 마우스로 쭉 드래그해서 음표 여러 개 고르기
  let tmq = null, tmqEl = null;
  window.addEventListener('mousemove', (e) => {
    if (!tmq) return; tmq.x1 = e.clientX; tmq.y1 = e.clientY;
    if (!tmq.on && Math.hypot(tmq.x1 - tmq.x0, tmq.y1 - tmq.y0) > 6) { tmq.on = true; tmqEl = mk('div', 'tmq'); document.body.append(tmqEl); }
    if (tmq.on) { const l = Math.min(tmq.x0, tmq.x1), t = Math.min(tmq.y0, tmq.y1); tmqEl.style.cssText = `left:${l}px;top:${t}px;width:${Math.abs(tmq.x1 - tmq.x0)}px;height:${Math.abs(tmq.y1 - tmq.y0)}px`; e.preventDefault(); }
  });
  window.addEventListener('mouseup', () => {
    if (!tmq) return; const q = tmq; tmq = null; if (tmqEl) { tmqEl.remove(); tmqEl = null; } if (!q.on) return;
    const L = Math.min(q.x0, q.x1), R = Math.max(q.x0, q.x1), T = Math.min(q.y0, q.y1), B = Math.max(q.y0, q.y1), out = [];
    document.querySelectorAll('#bprev .tabhit[data-bar]').forEach((h) => {
      const rb = h.getBoundingClientRect(); if (rb.right < L || rb.left > R || rb.bottom < T || rb.top > B) return;
      const i = Number(h.dataset.bar), n = Number(h.dataset.n), gh = h.querySelector('.tghost'), ns = gh ? Math.round(100 / parseFloat(gh.style.height)) : 6, cw = rb.width / n, ch = rb.height / ns;
      cellsOf(cur.bars[i]).forEach((z) => { if (z.f === 'r' || z.s === undefined || z.s >= ns) return; const x0 = rb.left + z.c * cw, y0 = rb.top + (ns - 1 - z.s) * ch; if (x0 + cw > L && x0 < R && y0 + ch > T && y0 < B) out.push({ i, c: z.c, s: z.s }); });
    });
    tsl = out; noClickUntil = Date.now() + 120; drawPrev('#bprev', true); if (out.length) G.toast(`음표 ${out.length}개 선택 · Delete로 지우기 · Esc로 해제`);
  });
  let noClickUntil = 0;
  document.addEventListener('click', (e) => { if (Date.now() < noClickUntil) { e.stopPropagation(); e.preventDefault(); } }, true);
  // 아이패드: 마디를 길게 누르면 마우스 오른쪽 클릭 메뉴(마디 삭제·복제 등)가 열림
  { let lp = null, fired = 0;
    document.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || (pencil && e.pointerType === 'pen') || !cur || $('#p-songs').hidden) return;
      const el = e.target.closest && e.target.closest('.bhit[data-i],.tabhit[data-bar]'); if (!el) return;
      const i = Number(el.dataset.i !== undefined ? el.dataset.i : el.dataset.bar), x0 = e.clientX, y0 = e.clientY; clearTimeout(lp && lp.t);
      lp = { x0, y0, t: setTimeout(() => { fired = Date.now(); lp = null; barMenu(i, x0, y0); }, 550) };
    }, true);
    const cancel = (e) => { if (!lp) return; if (e.type === 'pointermove' && Math.hypot(e.clientX - lp.x0, e.clientY - lp.y0) < 10) return; clearTimeout(lp.t); lp = null; };
    ['pointermove', 'pointerup', 'pointercancel'].forEach((t) => document.addEventListener(t, cancel, true));
    document.addEventListener('click', (e) => { if (Date.now() - fired < 900) { e.stopPropagation(); e.preventDefault(); } }, true);
    document.addEventListener('contextmenu', (e) => { if (e.target.closest && e.target.closest('.bhit,.tabhit') && Date.now() - fired < 1500) e.preventDefault(); }, true); }
  // 편집 중에는 화면 위 터치 스크롤을 직접 처리(펜은 글씨 전용이라 화면을 밀지 않음)
  { let ts = null; const scr = (el, ax) => { for (; el && el !== document.body; el = el.parentElement) { const cs = getComputedStyle(el), o = ax === 'y' ? cs.overflowY : cs.overflowX; if ((o === 'auto' || o === 'scroll') && (ax === 'y' ? el.scrollHeight > el.clientHeight : el.scrollWidth > el.clientWidth)) return el; } return null; };
    document.addEventListener('touchstart', (e) => { const t = e.touches[0]; ts = pencil && e.touches.length === 1 && t.touchType !== 'stylus' && e.target.closest && e.target.closest('#bprev') ? { x: t.clientX, y: t.clientY, el: e.target } : null; }, { passive: true });
    document.addEventListener('touchmove', (e) => { if (!ts || e.defaultPrevented) return; const t = e.touches[0], dx = t.clientX - ts.x, dy = t.clientY - ts.y; ts.x = t.clientX; ts.y = t.clientY; const sy = scr(ts.el, 'y'), sx = scr(ts.el, 'x'); if (sy) sy.scrollTop -= dy; else window.scrollBy(0, -dy); if (sx) sx.scrollLeft -= dx; else window.scrollBy(-dx, 0); }, { passive: true });
    document.addEventListener('touchend', () => { ts = null; }, { passive: true }); }
  document.addEventListener('click', (e) => { if (penSt.t && Date.now() - penSt.t < 1500 && pencil) { e.stopPropagation(); e.preventDefault(); } }, true);
  document.addEventListener('pointermove', (e) => {
    if (!penSt.cur || e.pointerType !== 'pen') return; e.preventDefault(); const l = penSt.cur[penSt.cur.length - 1], p = { x: e.clientX, y: e.clientY }; penSt.cur.push(p);
    const cv = penCanvas(), cr = cv.getBoundingClientRect(), x = cv.getContext('2d'); x.strokeStyle = '#6aa0ff'; x.lineWidth = 3; x.lineCap = 'round'; x.beginPath(); x.moveTo(l.x - cr.left, l.y - cr.top); x.lineTo(p.x - cr.left, p.y - cr.top); x.stroke();
  }, { passive: false });
  const penEnd = (e) => { if (!penSt.cur || e.pointerType !== 'pen') return; penSt.t = Date.now(); penSt.strokes.push(penSt.cur); penSt.cur = null; clearTimeout(penSt.timer); penSt.timer = setTimeout(penCommit, 850); };
  document.addEventListener('pointerup', penEnd); document.addEventListener('pointercancel', (e) => { if (e.pointerType === 'pen') { penSt.cur = null; penClear(); } });
  G.__penTest = (strokes) => { penSt.strokes = strokes; penCommit(); };
  const openSong = (s) => { if (!vfKeep) vfFromSet = openFromSet; openFromSet = false; try { localStorage.setItem('gs.song', s.id); } catch (e) { /* noop */ } histInit0(s); lyMode = false; tabMode = false; patMode = false; melMode = false; { const mt = $('#meltools'); if (mt) mt.hidden = true; const mb = $('#melmode'); if (mb) mb.classList.remove('on'); } pptool = null; $('#pattools').hidden = true; const pb = $('#patmode'); if (pb) pb.classList.remove('on'); $('#tabtools').hidden = true; const tm = $('#tabmode'); if (tm) tm.classList.remove('on'); { const em = $('#emode'); if (em) em.classList.remove('on'); } cur = s; sel = 0; msel.clear(); anc = 0; pickFor = null; vcOpen = false; stab = 'b'; G.go('sview'); };

  /* ---------- 파트(악보 여러 개): 기타·베이스·드럼·보컬·건반, 같은 악기 여러 개도 가능 ---------- */
  const PKINDS = [['guitar', 'Guitar'], ['vocal', 'Vocal'], ['bass', 'Bass'], ['drum', 'Drum'], ['keys', 'Keyboard']];
  const PF = ['free', 'pat', 'pc', 'mel', 'tn'];     // 파트마다 따로 가지는 마디 내용 (코드·가사·마디 구성은 모든 파트가 공유)
  const NSTR = () => { const p = curPart(); return p && p.kind === 'bass' ? 4 : 6; };   // 베이스 파트는 4줄 TAB
  const curPart = () => (cur && cur.parts && cur.parts.find((p) => p.id === cur.ap)) || null;
  const tabless = () => { const p = curPart(); return !!p && ['vocal', 'keys', 'drum'].includes(p.kind); };
  function ensureParts() { if (!cur.parts) { cur.parts = [{ id: uid(), name: 'Guitar', kind: 'guitar' }]; cur.ap = cur.parts[0].id; } }
  function ensureIds() {
    const seen = new Set();
    cur.bars.forEach((b) => { if (!b.id || seen.has(b.id)) { const old = b.id; b.id = uid(); if (old) cur.parts.forEach((p) => { if (p.data && p.data[old]) p.data[b.id] = clone(p.data[old]); }); } seen.add(b.id); });
  }
  const grab = () => { const d = {}; cur.bars.forEach((b) => { const o = {}; PF.forEach((k) => { if (b[k] !== undefined) o[k] = clone(b[k]); }); d[b.id] = o; }); return d; };
  function putPart(p) { cur.bars.forEach((b) => { PF.forEach((k) => { delete b[k]; }); const o = p.data && p.data[b.id]; if (o) Object.assign(b, clone(o)); }); p.data = null; cur.ap = p.id; }
  function leaveModes() { if (lyMode) setLy(false); if (tabMode) setTabMode(false); if (patMode) setPatMode(false); if (melMode) setMel(false); }
  function switchPart(id) {
    ensureParts(); if (id === cur.ap) return; leaveModes(); ensureIds();
    const t = cur.parts.find((p) => p.id === id); if (!t) return;
    if (curPart()) curPart().data = grab(); putPart(t); mcur = { i: 0, c: 0 }; persist(); render(false); drawPrev('#vprev'); syncVmel();
  }
  function pickPartFile() { let fi = $('#pfile'); if (!fi) { fi = document.createElement('input'); fi.type = 'file'; fi.id = 'pfile'; fi.accept = '.musicxml,.xml,.mxl,.mid,.midi'; fi.hidden = true; document.body.append(fi); fi.onchange = () => { const f = fi.files[0]; fi.value = ''; if (f) importPartFile(f); }; } fi.click(); }
  function addPart(kind, name, copy) {
    ensureParts(); leaveModes(); ensureIds();
    const act = curPart(), data = copy && act ? grab() : (() => { const d = {}; cur.bars.forEach((b) => { d[b.id] = { free: { ts: barTs(b), cells: [], pm: [] } }; }); return d; })();
    if (act) act.data = grab(); const np = { id: uid(), name, kind, data }; cur.parts.push(np); putPart(np); mcur = { i: 0, c: 0 }; persist(); render(false); drawPrev('#vprev'); syncVmel();
  }
  function partName(kind) { const base = (PKINDS.find((k) => k[0] === kind) || [0, '파트'])[1], names = (cur.parts || []).map((p) => p.name); if (!names.includes(base)) return base; let n = 2; while (names.includes(base + ' ' + n)) n++; return base + ' ' + n; }
  function delPart() {
    ensureParts(); const p = curPart(); if (!p) return;
    if (cur.parts.length < 2) {
      pickModal(`"${p.name}" 파트를 지울까요? 마지막 파트라서 코드·가사·마디까지 악보 내용이 전부 사라져요(제목·조표·템포만 남아요)`, [{ label: '지우기', val: 1 }], () => {
        leaveModes(); cur.bars = []; cur.cset = []; cur.pats = []; cur.parts = []; cur.ap = null; mcur = { i: 0, c: 0 }; persist(); render(false); drawPrev('#vprev'); syncVmel();
      });
      return;
    }
    pickModal(`"${p.name}" 파트를 지울까요? 이 파트의 악보 내용이 사라져요`, [{ label: '지우기', val: 1 }], () => {
      leaveModes(); ensureIds(); const rest = cur.parts.filter((q) => q !== p), nx = rest[0]; cur.parts = rest; putPart(nx); mcur = { i: 0, c: 0 }; persist(); render(false); drawPrev('#vprev'); syncVmel();
    });
  }
  /* 파일에서 파트 하나를 골라 현재 곡에 넣기 (새 파트로 추가 / 지금 파트에 덮어쓰기) */
  function importPartFile(file) {
    G.partSources(file).then((src) => {
      const go = (sv) => {
        if (!curPart()) return applyPartSrc(sv, 'new');
        pickModal(`"${sv.name}" 을(를) 어디에 넣을까요?`, [{ label: '새 파트로 추가', val: 'new', rec: true }, { label: `지금 파트("${(curPart() || { name: '기타' }).name}")에 덮어쓰기`, val: 'over' }], (how) => applyPartSrc(sv, how));
      };
      if (src.length === 1) go(src[0]); else pickModal('어느 파트를 불러올까요?', src.map((s) => ({ label: s.name || '(이름 없음)', val: s })), go);
    }).catch((e) => G.toast('불러오지 못했어요: ' + e.message));
  }
  function applyPartSrc(sv, how) {
    ensureParts(); leaveModes(); ensureIds(); const blank = !cur.bars.length;
    while (cur.bars.length < sv.idx.length && cur.bars.length < 400) cur.bars.push({ id: uid() + Math.random().toString(36).slice(2, 5), chord: cur.bars.length ? cur.bars[cur.bars.length - 1].chord : null, pat: null });
    const empty = (b) => ({ free: { ts: barTs(b), cells: [], pm: [] } });
    if (how === 'new') {
      const act = curPart(), data = {}; cur.bars.forEach((b, i) => { data[b.id] = clone(sv.idx[i] || empty(b)); delete data[b.id].ly; });
      if (act) act.data = grab(); const np = { id: uid(), name: sv.name || partName(sv.kind), kind: sv.kind, data }; cur.parts.push(np); putPart(np);
    } else {
      cur.bars.forEach((b, i) => { PF.forEach((k) => { delete b[k]; }); Object.assign(b, clone(sv.idx[i] || empty(b))); delete b.ly; });
    }
    if (sv.chords) cur.bars.forEach((b, i) => { const nm = sv.chords[i]; if (!nm || (b.chord && !blank)) return; if (!cur.cset) cur.cset = []; let s = cur.cset.find((c) => c.name === nm); if (!s) { s = { id: 'c' + (cur.cset.length + 1) + Math.random().toString(36).slice(2, 5), name: nm, form: null }; cur.cset.push(s); } b.chord = s.id; });
    if (blank) { if (sv.key && !cur.key) cur.key = sv.key; if (sv.tempo > 0) cur.tempo = sv.tempo; }
    cur.bars.forEach((b, i) => { const o = sv.idx[i]; if (o && o.ly && !(b.ly && b.ly.some(Boolean))) b.ly = clone(o.ly); });
    mcur = { i: 0, c: 0 }; persist(); render(false); drawPrev('#vprev'); syncVmel(); G.toast('파트를 불러왔어요');
  }
  function drawParts() {
    ['#parts', '#vparts'].forEach((q) => {
      const box = $(q); if (!box) return; box.innerHTML = ''; if (!cur) return;
      const ps = cur.parts || [{ id: '_', name: 'Guitar', kind: 'guitar' }], act = cur.ap || (ps[0] || {}).id, edit = q === '#parts';
      if (!edit && ps.length < 2) { box.hidden = true; return; } box.hidden = false;
      if (!edit) {
        const vs = visIds(), pls = playIds();
        void 0;
        ps.forEach((p) => {
          const g = mk('span', 'pgrp'), v = mk('button', 'pchip' + (vs.includes(p.id) ? ' on' : ''), p.name); v.title = '눌러서 보이기/숨기기 (여러 개 겹쳐 볼 수 있어요)'; v.onclick = () => setVisP('v', p.id);
          const pl = mk('button', 'pchip pl' + (pls.includes(p.id) ? ' on' : ''), '♪'); pl.title = '재생할 때 이 악보도 같이 연주'; pl.onclick = () => setVisP('p', p.id); pl.title = '눌러서 재생에 넣기/빼기 · 길게 누르면 볼륨 조절'; pl.style.cssText += ';-webkit-touch-callout:none;user-select:none;-webkit-user-select:none'; longPress(pl, () => openVol(p, pl)); g.append(v, pl); box.append(g);
        });
        return;
      }
      if (edit) { box.append(mk('span', 'tdl', '악보 파트')); syncToneSel(); }
      let dragged = false;
      ps.forEach((p) => {
        const b = mk('button', 'pchip' + (p.id === act ? ' on' : ''), p.name); b.dataset.pid = p.id; b.title = '눌러서 선택 · 길게 누르면 이름 수정 · 끌어서 순서 바꾸기'; b.style.touchAction = 'none';
        b.onclick = () => { if (dragged) { dragged = false; return; } switchPart(p.id); };
        b.oncontextmenu = (e) => e.preventDefault();
        b.onpointerdown = (e) => {
          if (edit) {
            const lx = e.clientX, ly = e.clientY; let lt = setTimeout(() => { lt = null; cleanLp(); dragged = true; setTimeout(() => { dragged = false; }, 400); const v = window.prompt('파트 이름', p.name); if (v && v.trim()) { p.name = v.trim(); persist(); drawParts(); } }, 600);
            const lm = (ev) => { if (Math.hypot(ev.clientX - lx, ev.clientY - ly) > 8) cleanLp(); };
            function cleanLp() { if (lt) { clearTimeout(lt); lt = null; } document.removeEventListener('pointermove', lm); document.removeEventListener('pointerup', cleanLp); document.removeEventListener('pointercancel', cleanLp); }
            document.addEventListener('pointermove', lm); document.addEventListener('pointerup', cleanLp); document.addEventListener('pointercancel', cleanLp);
          }
          if (ps.length < 2) return; const sx = e.clientX, sy = e.clientY; let on = false, over = null;
          const mv = (ev) => {
            if (!on && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) { on = true; b.classList.add('dragging'); }
            if (!on) return; ev.preventDefault();
            const t = document.elementFromPoint(ev.clientX, ev.clientY), c = t && t.closest ? t.closest('.pchip[data-pid]') : null;
            box.querySelectorAll('.pchip.dropat').forEach((x) => x.classList.remove('dropat')); over = c && c !== b ? c : null; if (over) over.classList.add('dropat');
          };
          const up = () => {
            document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up); b.classList.remove('dragging');
            box.querySelectorAll('.pchip.dropat').forEach((x) => x.classList.remove('dropat'));
            if (on) { dragged = true; setTimeout(() => { dragged = false; }, 0); if (over) { const a = cur.parts.findIndex((q) => q.id === p.id), z = cur.parts.findIndex((q) => q.id === over.dataset.pid); if (a >= 0 && z >= 0) { const [m] = cur.parts.splice(a, 1); cur.parts.splice(z, 0, m); persist(); drawParts(); drawPrev('#vprev'); } } }
          };
          document.addEventListener('pointermove', mv, { passive: false }); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
        };
        box.append(b);
      });
      if (!edit) return;
      const add = mk('button', 'pchip add', '＋'); add.title = '파트 추가'; add.setAttribute('aria-label', '파트 추가'); add.onclick = () => pickModal('어떤 파트를 추가할까요?', PKINDS.map(([k, l]) => ({ label: l, val: k })).concat([{ label: '파일에서 불러오기', val: '_file' }]), (k) => { if (k === '_file') pickPartFile(); else addPart(k, partName(k), false); }); box.append(add);
      const cp = mk('button', 'pchip', '복제'); cp.title = '이 파트를 그대로 복사해 새 파트로 (기타 2 만들 때)'; cp.onclick = () => { ensureParts(); const p = curPart(); addPart(p.kind, p.name + ' 복사', true); }; box.append(cp);
      if (!ps.length) box.append(mk('span', 'tdl', '파트가 없어요 — ＋ 파트로 새로 만드세요'));
      else { const dl = mk('button', 'pchip del', '삭제'); dl.onclick = delPart; box.append(dl); }
    });
  }
  /* 못갖춘마디(짧은 마디): 마디 길이를 박 단위로 줄이기 */
  const sigOf = (ts) => { const T = G.TS[ts]; return T.n + '/' + T.d; };
  function setBarLen(i, L) {
    const b = cur.bars[i]; if (!b.free) b.free = materialize(b); const f = b.free, base = sigOf(f.ts), full = G.TS[base].len;
    f.ts = L >= full ? base : `pk${L}_${base}`; b.pat = null;
    f.cells = f.cells.filter((c) => c.c < L); f.cells.forEach((c) => { if (c.c + (c.d || 1) > L) c.d = L - c.c; });
    f.pm = (f.pm || []).filter((c) => c < L); f.vib = (f.vib || []).filter((c) => c < L);
    if (b.mel) { b.mel = b.mel.filter((n) => n.c < L); b.mel.forEach((n) => { if (n.c + n.d > L) n.d = [16, 12, 8, 6, 4, 3, 2, 1].find((x) => x <= L - n.c) || 1; }); }
    if (b.ly) b.ly.length = Math.min(b.ly.length, L);
  }
  function pickupMenu(pk) {
    const full = G.TS[sigOf(barTs(cur.bars[pk[0]]))].len, opts = [[2, '1/2박 (8분음표 1개)'], [4, '1박'], [8, '2박'], [12, '3박']].filter((o) => o[0] < full).map(([v, l]) => ({ label: l, val: v }));
    opts.push({ label: '보통 마디로 되돌리기', val: full });
    pickModal('이 마디의 길이를 정해 주세요 (못갖춘마디)', opts, (L) => { pk.forEach((i) => setBarLen(i, L)); persist(); render(false); drawPrev('#vprev'); });
  }
  /* ---------- 악보 파일 불러오기 (MIDI) ---------- */
  function pickModal(title, rows, onPick) {
    const bg = mk('div', 'modalbg'), box = mk('div', 'modalbox'); bg.append(box); box.append(mk('h3', '', title));
    const pm3 = rows.some((r) => r.val === '_file'); if (pm3) box.classList.add('pm3');
    rows.forEach((r) => { const b = mk('button', (r.rec ? 'primary' : '') + (r.val === '_file' ? ' pm-file' : ''), r.label); b.onclick = () => { bg.remove(); onPick(r.val); }; box.append(b); });
    const x = mk('button', pm3 ? 'pm-x' : '', '취소'); x.onclick = () => bg.remove(); box.append(x); bg.onclick = (e) => { if (e.target === bg) bg.remove(); }; document.body.append(bg);
  }
  function addImported(s) { songs.push(s); persist(); cur = s; sel = 0; msel.clear(); anc = 0; pickFor = null; stab = 'b'; G.go('songs'); G.toast(`"${s.title}" 곡을 추가했어요 (${s.bars.length}마디)`); }
  G.importSong = (s) => addImported(s);
  function importMidi(file) {
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const info = G.midiInfo(rd.result); if (!info.cand.length) return G.toast('악기 음표가 없는 파일이에요');
        const rec = info.cand.slice().sort((a, b) => (a.poly > 0.2) - (b.poly > 0.2) || b.mean - a.mean)[0], title = file.name.replace(/\.[^.]+$/, '');
        const fin = (c) => addImported(G.midiToSong(info, c.t, title));
        if (info.cand.length === 1) return fin(rec);
        pickModal('어느 트랙이 보컬 멜로디인가요?', info.cand.map((c) => ({ label: `${c.t.name} · 음 ${c.n}개${c === rec ? ' · 추천' : ''}`, rec: c === rec, val: c })), fin);
      } catch (err) { G.toast('불러오지 못했어요: ' + err.message); }
    };
    rd.readAsArrayBuffer(file);
  }
  { const fi = $('#sfile'); if (fi) { $('#simport').onclick = () => fi.click(); fi.onchange = () => { const f = fi.files[0]; fi.value = ''; if (!f) return; if (/\.midi?$/i.test(f.name)) importMidi(f); else if (/\.(musicxml|xml|mxl)$/i.test(f.name)) G.importXml(f); else if (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)) importPdf(f); else if (/^image\//i.test(f.type) || /\.(jpe?g|png|heic|webp)$/i.test(f.name)) importRef(f); else G.toast('MIDI, PDF, 사진 파일을 골라 주세요'); }; } }
  /* 참고 악보(PDF·사진): 이 기기의 IndexedDB에 보관 */
  const refDB = () => new Promise((ok, no) => { const r = indexedDB.open('gs-refs', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const refPut = async (id, blob) => { const d = await refDB(); return new Promise((ok, no) => { const t = d.transaction('f', 'readwrite'); t.objectStore('f').put(blob, id); t.oncomplete = ok; t.onerror = () => no(t.error); }); };
  const refGet = async (id) => { const d = await refDB(); return new Promise((ok, no) => { const q = d.transaction('f').objectStore('f').get(id); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); };
  async function importRef(file) {
    try {
      const s = newSong(); s.title = file.name.replace(/\.[^.]+$/, ''); const id = uid(); await refPut(id, file);
      s.refs = [{ id, name: file.name, type: file.type || (/pdf$/i.test(file.name) ? 'application/pdf' : 'image/jpeg') }]; addImported(s); showRef();
    } catch (e) { G.toast('파일을 저장하지 못했어요'); }
  }
  /* PDF: 글자·선이 살아 있는 TAB 악보면 음표로 바꾸고, 아니면 참고용 그림으로만 붙이기 */
  async function importPdf(file) {
    G.toast('PDF 악보를 읽는 중이에요…');
    let r = null;
    try {
      const lib = await import('./vendor/pdf.min.mjs?v=1'); lib.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs?v=1', location.href).href;
      r = await G.pdfToXml(lib, await file.arrayBuffer(), file.name.replace(/\.[^.]+$/, ''));
    } catch (e) { r = null; }
    if (!r) return importRef(file);
    try {
      const id = uid(); await refPut(id, file);
      const x = new File([r.xml], file.name.replace(/\.[^.]+$/, '') + '.musicxml', { type: 'application/xml' });
      const extra = { refs: [{ id, name: file.name, type: 'application/pdf' }] }; if (r.capo) extra.capo = r.capo; if (r.tempo) extra.tempo = r.tempo;
      await G.importXml(x, extra); G.toast(`PDF에서 ${r.bars}마디를 읽었어요. 박자는 대략이니 원본 PDF(참고 악보)와 맞춰 보세요`);
    } catch (e) { importRef(file); }
  }
  async function showRef() {
    if (!cur || !cur.refs || !cur.refs.length) return G.toast('이 곡에는 참고 악보가 없어요');
    const bg = mk('div', 'refbg'), bar = mk('div', 'refbar'), body = mk('div', 'refbody'), urls = [];
    const x = mk('button', 'primary', '닫기'); x.onclick = () => { urls.forEach((u) => URL.revokeObjectURL(u)); bg.remove(); }; bar.append(x);
    bg.append(bar, body); document.body.append(bg);
    for (const r of cur.refs) {
      const blob = await refGet(r.id); if (!blob) { body.append(mk('p', 'hint', r.name + ' — 이 기기에는 파일이 없어요 (불러온 기기에서만 볼 수 있어요)')); continue; }
      const u = URL.createObjectURL(blob); urls.push(u);
      if (/pdf/i.test(r.type)) { const f = mk('iframe', 'refpdf'); f.src = u; body.append(f); const a = mk('a', 'hint', 'PDF가 안 보이면 새 탭에서 열기'); a.href = u; a.target = '_blank'; body.append(a); }
      else { const im = mk('img', 'refimg'); im.src = u; body.append(im); }
    }
  }
  $('#vref').onclick = showRef;
  $('#snew').onclick = () => { const s = newSong(); s.title = '새 곡'; songs.push(s); persist(); cur = s; sel = 0; msel.clear(); anc = 0; pickFor = null; stab = 'b'; G.go('songs'); };
  $('#sback').onclick = () => G.go('sview');
  $('#vback').onclick = () => G.go(vfFromSet ? 'setlist' : 'slist');
  $('#vedit').onclick = () => G.go('songs');
  $('#vprint').onclick = () => window.print();
  let vcOpen = false;
  function drawVCodes() {
    const box = $('#vcodes'); box.hidden = !vcOpen; box.replaceChildren();
    $('#vchords').classList.toggle('on', vcOpen);
    if (!vcOpen) return;
    const t = mk('div', 'vch'); t.append(mk('b', '', `이 곡의 코드 ${new Set(cur.cset.map((s) => s.name)).size}개`));
    const tg = mk('button', '', G.labelText()); tg.onclick = () => { G.nextLabel(); drawVCodes(); };
    t.append(tg);
    const grid = mk('div', 'slgrid vcgrid');
    if (!cur.cset.length) grid.append(mk('span', 'hint', '등록된 코드가 없어요. 수정 화면에서 추가해 주세요.'));
    const mkC = (sl, alt) => {
      const f = formOf(sl), c = mk('div', 'slmini' + (f ? '' : ' no'));
      const m = mk('div', 'mini');
      if (f) m.append(G.diagram(f, '')); else m.append(mk('span', 'nolinktxt', '폼 없음'));
      c.append(mk('b', '', alt ? slLabel(sl).slice(sl.name.length).trim() : slLabel(sl)), m); return c;
    };
    [...new Set(cur.cset.map((s) => s.name))].forEach((nm) => {   // 이름이 같은 코드는 한 카드로 묶음
      const grp = cur.cset.filter((s) => s.name === nm);
      if (grp.length === 1) { grid.append(mkC(grp[0], false)); return; }
      const w = mk('div', 'slgrp'); w.style.gridColumn = 'span ' + Math.min(grp.length, 4);
      const row = mk('div', 'grow'); grp.forEach((sl) => row.append(mkC(sl, true))); w.append(mk('b', '', nm), row); grid.append(w);
    });
    box.append(t, grid);
  }
  { const st = $('#stabs'), setStk = () => { if (st && st.offsetHeight) document.documentElement.style.setProperty('--stk', st.offsetHeight + 'px'); }; setStk(); window.addEventListener('resize', setStk); if (window.ResizeObserver && st) new ResizeObserver(setStk).observe(st); }
  /* 악보 확대·축소: ⌘(Ctrl) + 마우스 휠 — 악보 영역만 */
  let zoomK = (() => { try { const v = parseFloat(localStorage.getItem('gs.zoom')); return v >= 0.5 && v <= 3 ? v : 1; } catch (e) { return 1; } })();
  const zwrap = (bx) => { if (bx.parentElement && bx.parentElement.classList.contains('zwrap')) return bx.parentElement; const w = document.createElement('div'); w.className = 'zwrap'; bx.parentElement.insertBefore(w, bx); w.append(bx); return w; };
  const resetZoom = () => { zoomK = 1; try { localStorage.setItem('gs.zoom', '1'); } catch (er) { /* noop */ } applyZoom(); if (!$('#p-sview').hidden) drawPrev('#vprev'); };
  const applyZoom = () => ['#vprev', '#bprev'].forEach((q) => { const bx = $(q); if (!bx) return; const w = zwrap(bx); const host = $(q === '#vprev' ? '#vstk .vctl' : '#stk') || w.parentElement; let zb = host.querySelector(':scope > .zbar'); if (!zb) { zb = document.createElement('div'); zb.className = 'zbar noprint'; const bt = document.createElement('button'); bt.type = 'button'; bt.onclick = resetZoom; zb.append(bt); host.append(zb); }
      { const fz = $('#vfzoom'); if (fz) { fz.hidden = zoomK === 1; fz.onclick = resetZoom; fz.textContent = Math.round(zoomK * 100) + '% · 원래 크기'; } } zb.hidden = zoomK === 1; zb.firstChild.textContent = '🔍 ' + Math.round(zoomK * 100) + '% · 원래 크기로'; bx.style.width = zoomK === 1 ? '' : (zoomK * 100).toFixed(1) + '%'; w.style.overflowX = zoomK > 1 ? 'auto' : ''; if (w.clientWidth) document.documentElement.style.setProperty('--zw', w.clientWidth + 'px'); });
  applyZoom();
  document.addEventListener('wheel', (e) => {
    if (!(e.ctrlKey || e.metaKey)) return; const bx = e.target.closest && e.target.closest('#vprev, #bprev'); if (!bx) return;
    e.preventDefault(); const old = zoomK; zoomK = Math.max(0.5, Math.min(3, zoomK * Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.004))); if (Math.abs(zoomK - 1) < 0.03) zoomK = 1;
    if (zoomK === old) return; try { localStorage.setItem('gs.zoom', zoomK.toFixed(3)); } catch (er) { /* noop */ }
    const r = bx.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width; applyZoom();
    const par = bx.parentElement; if (par && zoomK > 1) { const nr = bx.getBoundingClientRect(); par.scrollLeft += (nr.left + fx * nr.width) - e.clientX; }
    if (!$('#p-sview').hidden) drawPrev('#vprev');
  }, { passive: false });
  /* 아이패드·아이폰: 악보 위에서 두 손가락으로 벌리거나 오므려 확대·축소 (페이지 전체는 확대되지 않음) */
  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false });
  { let p = null;
    const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    document.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 2) return; const bx = e.target.closest && e.target.closest('#vprev, #bprev'); if (!bx) { p = null; return; }
      p = { bx, d0: dist(e.touches), z0: zoomK, cx: (e.touches[0].clientX + e.touches[1].clientX) / 2 }; const r = bx.getBoundingClientRect(); p.fx = (p.cx - r.left) / r.width;
    }, { passive: true });
    document.addEventListener('touchmove', (e) => {
      if (!p || e.touches.length !== 2) return; e.preventDefault();
      zoomK = Math.max(0.5, Math.min(3, p.z0 * dist(e.touches) / p.d0)); applyZoom();
      const par = p.bx.parentElement; if (par && zoomK > 1) { const nr = p.bx.getBoundingClientRect(); par.scrollLeft += (nr.left + p.fx * nr.width) - p.cx; }
    }, { passive: false });
    const end = () => { if (!p) return; p = null; if (Math.abs(zoomK - 1) < 0.05) { zoomK = 1; applyZoom(); } try { localStorage.setItem('gs.zoom', zoomK.toFixed(3)); } catch (er) { /* noop */ } if (!$('#p-sview').hidden) drawPrev('#vprev'); };
    document.addEventListener('touchend', (e) => { if (e.touches.length < 2) end(); }, { passive: true }); document.addEventListener('touchcancel', end, { passive: true });
  }
  const setVm = (m) => { vnotab = vnotab === m ? 0 : m; try { localStorage.setItem('gs.vnotab', String(vnotab)); } catch (e) { /* noop */ } syncVtab(); drawPrev('#vprev'); };
  $('#vtab').onclick = () => setVm(1);
  const syncVmel = () => { { const b1 = $('#v1line'); if (b1) { b1.hidden = !(tabless() || (vmelOn && hasMel())); b1.classList.toggle('on', mel1On); } } $('#vref').hidden = !(cur && cur.refs && cur.refs.length); ['#vtabon', '#vmelon'].forEach((q) => { const b = $(q); if (b) b.hidden = true; }); vmelOn = false; vtabOn = true; $('#vtabon').classList.toggle('on', vtabOn || !vmelOn); $('#vmelon').classList.toggle('on', vmelOn); };
  const setVis = (k, v) => { if (k === 'tab') vtabOn = v; else vmelOn = v; if (!vtabOn && !vmelOn) { if (k === 'tab') vmelOn = true; else vtabOn = true; } try { localStorage.setItem('gs.vtabon', vtabOn ? '1' : '0'); localStorage.setItem('gs.vmelon3', vmelOn ? '1' : '0'); } catch (e) { /* noop */ } syncVmel(); drawPrev('#vprev'); };
  $('#vtabon').onclick = () => setVis('tab', !vtabOn); $('#vmelon').onclick = () => setVis('mel', !vmelOn);
  $('#vdia').onclick = () => { vdia = !vdia; try { localStorage.setItem('gs.vdia', vdia ? '1' : '0'); } catch (e) { /* noop */ } $('#vdia').classList.toggle('on', vdia); drawPrev('#vprev'); };
  $('#vchords').onclick = () => { vcOpen = !vcOpen; drawVCodes(); };
  let lastW = window.innerWidth;
  window.addEventListener('resize', () => { if (Math.abs(window.innerWidth - lastW) < 40) return; lastW = window.innerWidth; clearTimeout(window._rz); window._rz = setTimeout(() => { if (!cur) return; if (!$('#p-sview').hidden) drawPrev('#vprev'); else if (!$('#p-songs').hidden && stab === 'b') drawPrev('#bprev', true); }, 200); });
  let vfPage = (() => { try { return localStorage.getItem('gs.vfpage') === '1'; } catch (e) { return false; } })(), vfOrder = [], vfKeep = false;
  const vfOn = () => document.body.classList.contains('vfull');
  const vfSys = () => { const sc = vsc(); if (!sc) return []; const base = sc.getBoundingClientRect().top - sc.scrollTop; return [...$('#vprev').querySelectorAll('.sys')].map((e) => { const r = e.getBoundingClientRect(); return { top: r.top - base, bot: r.bottom - base, pb: !!e.dataset.pb }; }); };
  // 페이지 시작 위치 목록: 마디(줄)가 잘리지 않게 줄 단위로 끊는다
  const vhead = () => { const h = $('#vprev .shead'); return h ? Math.round(h.getBoundingClientRect().height) : 0; };
  const voff = () => Math.max(50, vhead() + 6);   // 2쪽부터는 고정된 제목 줄만큼 비워 둔다
  const vfPages = () => {
    const sc = vsc(); if (!sc) return [0]; const OFF = voff(), H = sc.clientHeight, max = Math.max(0, sc.scrollHeight - H), sys = vfSys(), tops = [0]; let t = 0;
    for (let g = 0; g < 400; g++) {
      let nx = sys.find((x) => x.bot > t + H - 2); const pbx = sys.find((x) => x.pb && x.top > t + OFF + 12); if (pbx && (!nx || pbx.top <= nx.top)) nx = pbx; if (!nx) break;
      let nt = nx.top - 8 - OFF; if (nt <= t + 1) nt = t + Math.round(H * 0.9);
      if (nt >= max) { if (max > t + 1) tops.push(max); break; }
      tops.push(nt); t = nt;
    }
    return tops;
  };
  const vfCur = (tops, st) => { let c = 0; tops.forEach((v, i) => { if (v <= st + 3) c = i; }); return c; };
  // 페이지 아래쪽에 걸쳐 보이는 반쪽짜리 줄은 가려서 마디가 잘려 보이지 않게 한다
  const vfMask = (sc, tops, c) => {
    let v = '';
    if (vfPage && vfOn() && c < tops.length - 1) {
      const st = sc.scrollTop, H = sc.clientHeight, nxt = tops[c + 1] + voff() + 4, full = vfSys().filter((x) => x.bot <= st + H + 1 && x.top >= st - 2 && x.top < nxt);
      if (full.length) { const cut = Math.max(40, Math.round(full[full.length - 1].bot - st + 6)); if (cut < H - 1) v = `linear-gradient(#000 0,#000 ${cut}px,transparent ${cut}px)`; }
    }
    if (vfPage && vfOn() && sc.scrollTop > 3) {
      const st = sc.scrollTop, hh = vhead(), vo = voff(), fs = vfSys().find((x) => x.top >= st + vo - 2), ct = fs ? Math.max(vo, Math.round(fs.top - st - 4)) : vo;
      const top = `linear-gradient(#000 0,#000 ${hh}px,transparent ${hh}px,transparent ${ct}px,#000 ${ct}px)`;
      v = v ? `${top},${v}` : top; if (v.includes('),linear')) { /* 두 마스크를 곱해서 적용 */ }
      sc.style.webkitMaskComposite = 'source-in'; sc.style.maskComposite = 'intersect';
    }
    sc.style.webkitMaskImage = v; sc.style.maskImage = v;
  };
  const vfInfo = () => { const sc = vsc(), pg = $('#vfpg'); if (!sc) return; if (vtw()) { const g = twStep(), n = twCols(), c = Math.round(sc.scrollLeft / g.step), a = 2 * c + 1, b = Math.min(2 * c + 2, n), pt = a >= n ? `${n} / ${n}` : `${a}–${b} / ${n}`; if (pg) pg.textContent = pt; const em = $('#vfset .on em'); if (em) em.textContent = pt; sc.style.webkitMaskImage = ''; sc.style.maskImage = ''; return; } const tops = vfPages(), c = vfCur(tops, sc.scrollTop); const pt = `${c + 1} / ${tops.length}`; if (pg) pg.textContent = pt; const em = $('#vfset .on em'); if (em) em.textContent = vfPage ? pt : ''; vfMask(sc, tops, c); };
  const vfNeighbor = (d) => { const i = vfOrder.indexOf(cur && cur.id), s = songs.find((x) => x.id === vfOrder[i + d]); return s || null; };
  let vfTwoPref = (() => { try { return localStorage.getItem('gs.vftwo') !== '0'; } catch (e) { return true; } })();
  const vtwOK = () => innerWidth >= 900 && innerWidth > innerHeight;
  const vtw = () => vfPage && vfOn() && vfTwoPref && vtwOK();
  const twStep = () => { const sc = vsc(); if (!sc) return { sc: null }; const gap = parseFloat(getComputedStyle(sc).columnGap) || 48, W = sc.clientWidth, cw = (W - gap) / 2; return { sc, gap, W, cw, step: W + gap }; };
  const twCols = () => { const g = twStep(); if (!g.sc) return 0; const ss = [...$('#vprev').querySelectorAll('.sys')]; if (!ss.length) return 1; const l = ss[ss.length - 1].getBoundingClientRect(), sr = g.sc.getBoundingClientRect(); return Math.max(1, Math.floor((l.left - sr.left + g.sc.scrollLeft + 2) / (g.cw + g.gap)) + 1); };
  let vfBrk = false;
  const twPad = () => {
    const sc = vsc(); if (!sc || !vtw()) return; sc.querySelectorAll('.vpad').forEach((e) => e.remove());
    // 내가 정한 쪽 나눔: 그 마디가 항상 새 펼침면의 왼쪽 쪽에서 시작하도록 맞춘다
    sc.querySelectorAll('.pbk').forEach((e) => e.classList.remove('pbk'));
    const units = [...$('#vprev').querySelectorAll('.sys[data-pb]')].map((e) => e.closest('.vsysgrp') || e); const g = twStep();
    units.forEach((u) => { u.classList.add('pbk'); const sr = sc.getBoundingClientRect(), r = u.getBoundingClientRect(), ci = Math.round((r.left - sr.left + sc.scrollLeft) / (g.cw + g.gap)); if (ci % 2 === 1) { const d = mk('div', 'vpad'); u.before(d); } });
    for (let i = 0; i < 2; i++) { const d = mk('div', 'vpad'); sc.append(d); }
  };
  const vfSetDraw = () => {
    const box = $('#vfset'); if (!box) return; const on = vfOn() && vfOrder.length > 0; box.hidden = !on; box.replaceChildren(); if (!on) return;
    vfOrder.forEach((id, i) => { const s = songs.find((x) => x.id === id); if (!s) return; const b = mk('button', 'vfchip' + (cur && cur.id === id ? ' on' : '')); b.append(mk('i', '', String(i + 1)), mk('b', '', s.title || '(제목 없음)')); if (cur && cur.id === id) b.append(mk('em', '', '')); b.title = s.title || ''; b.onclick = () => { if (cur && cur.id === id) return; vfOpen(s); }; box.append(b); });
    const on1 = box.querySelector('.on'); if (on1 && on1.scrollIntoView) on1.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  const vfSyncBtns = () => {
    const t2 = vtw(); if (t2 !== document.body.classList.contains('vtwo')) { document.body.classList.toggle('vtwo', t2); const sc0 = vsc(); if (sc0) { sc0.scrollLeft = 0; } setTimeout(() => { try { drawPrev('#vprev'); } catch (e) { /* noop */ } twPad(); vfInfo(); }, 40); }
    { const b2 = $('#vftwo'); if (b2) { b2.hidden = !(vfPage && vfOn() && vtwOK()); b2.classList.toggle('on', vfTwoPref); } }
    if (!(vfPage && vfOn())) vfBrk = false; document.body.classList.toggle('vbrk', vfBrk); { const bb = $('#vfbrk'); if (bb) { bb.hidden = !(vfPage && vfOn()); bb.classList.toggle('on', vfBrk); } brkBtns(); }
    const m = $('#vfmode'); if (m) m.textContent = vfPage ? '스크롤' : '페이지'; $('#vfprev').disabled = !vfNeighbor(-1); $('#vfnext').disabled = !vfNeighbor(1); $('#vfpg').hidden = !vfPage || (vfOn() && vfOrder.length > 0); document.body.classList.toggle('vpage', vfPage && vfOn()); vfSetDraw(); };
  const vfOpen = (s, msg) => { vfKeep = true; stopPlay(); openSong(s); if (msg) G.toast(msg + (s.title || '(제목 없음)')); setTimeout(() => { const sc = vsc(); if (sc) { sc.scrollTop = 0; sc.scrollLeft = 0; } vfSyncBtns(); twPad(); vfInfo(); }, 80); };
  const vfGoSong = (d) => { const s = vfNeighbor(d); if (!s) { if (vfOrder.length) G.toast(d > 0 ? '셋리스트의 마지막 곡이에요' : '셋리스트의 첫 곡이에요'); return; } vfOpen(s, d > 0 ? '다음 곡: ' : '이전 곡: '); };
  const vfStep = (d) => {
    const sc = vsc(); if (!sc) return;
    if (vtw()) { const g = twStep(), ns = Math.ceil(twCols() / 2), n = Math.round(sc.scrollLeft / g.step) + d; if (n >= ns) return vfGoSong(1); if (n < 0) return vfGoSong(-1); sc.scrollTo({ left: n * g.step }); setTimeout(vfInfo, 30); return; } const tops = vfPages(), c = vfCur(tops, sc.scrollTop), n = c + d;
    if (n >= tops.length) return vfGoSong(1);
    if (n < 0) return vfGoSong(-1);
    sc.scrollTo({ top: tops[n] });
    setTimeout(vfInfo, 30);
  };
  const setVFull = (v) => {
    document.body.classList.toggle('vfull', v); const b = $('#vfbar'); if (b) b.hidden = !v;
    try { localStorage.setItem('gs.vf', v ? (vfFromSet ? 's' : 'v') : ''); } catch (e) { /* noop */ }
    if (v) { vfOrder = vfFromSet ? stIds() : []; }
    else if (vfFromSet) { vfSyncBtns(); G.go('setlist'); return; }
    vfSyncBtns(); setTimeout(() => { try { drawPrev('#vprev'); } catch (e) { /* noop */ } twPad(); vfInfo(); document.documentElement.removeAttribute('data-bootvf'); }, 60);
  };
  window.addEventListener('resize', () => { clearTimeout(window._vfrz); window._vfrz = setTimeout(() => { if (vfOn()) { vfSyncBtns(); vfInfo(); } }, 400); });
  $('#vfull').onclick = () => setVFull(true); $('#vfullx').onclick = () => setVFull(false);
  $('#vfprev').onclick = () => vfGoSong(-1); $('#vfnext').onclick = () => vfGoSong(1);
  { let mk0 = true; try { mk0 = localStorage.getItem('gs.vfmark') !== '0'; } catch (e) { /* noop */ }
    const applyMark = () => { document.body.classList.toggle('vfnomark', !mk0); $('#vfmark').classList.toggle('on', mk0); };
    $('#vfmark').onclick = () => { mk0 = !mk0; try { localStorage.setItem('gs.vfmark', mk0 ? '1' : '0'); } catch (e) { /* noop */ } applyMark(); };
    applyMark(); }
  $('#vftwo').onclick = () => { vfTwoPref = !vfTwoPref; try { localStorage.setItem('gs.vftwo', vfTwoPref ? '1' : '0'); } catch (e) { /* noop */ } vfSyncBtns(); setTimeout(vfInfo, 120); };
  $('#vfmode').onclick = () => { vfPage = !vfPage; try { localStorage.setItem('gs.vfpage', vfPage ? '1' : '0'); } catch (e) { /* noop */ } vfSyncBtns(); vfInfo(); };
  const brkHist = [];
  const brkApply = (arr, msg) => { const sc = vsc(), c0 = sc ? vfCur(vfPages(), sc.scrollTop) : 0, l0 = sc ? sc.scrollLeft : 0; if (arr.length) cur.pbk = arr; else delete cur.pbk; persist(); drawPrev('#vprev'); twPad(); G.toast(msg); setTimeout(() => { const s2 = vsc(); if (s2) { if (vtw()) s2.scrollLeft = l0; else { const t = vfPages(); s2.scrollTop = t[Math.min(c0, t.length - 1)] || 0; } } vfInfo(); brkBtns(); }, 30); };
  const brkBtns = () => { const u = $('#vfbrkundo'), c = $('#vfbrkclr'); if (!u || !c) return; const has = !!(cur && cur.pbk && cur.pbk.length); u.hidden = !(vfBrk && brkHist.some((h) => cur && h.id === cur.id)); c.hidden = !(vfBrk && has); };
  const toggleBrk = (e) => {
    const w = e.target.closest && e.target.closest('.sys, .melw'); if (!w || !cur) return; const sv = w._svg || w._sv, gm = w._svg ? w._svg._geo : w._geo; if (!sv || !gm) return;
    const sr = sv.getBoundingClientRect(), x = (e.clientX - sr.left) / sr.width * gm.W, r = gm.bars.find((q) => x >= q.x0 && x < q.x0 + q.w0); if (!r) return;
    const i = r.no - 1; if (i < 1) { G.toast('첫 마디는 항상 첫 페이지예요'); return; }
    brkHist.push({ id: cur.id, pbk: (cur.pbk || []).slice() }); const sc = vsc(), c0 = sc ? vfCur(vfPages(), sc.scrollTop) : 0, l0 = sc ? sc.scrollLeft : 0, set = new Set(cur.pbk || []);
    if (set.has(i)) { set.delete(i); G.toast(`${dnoOf(i)}번 마디 쪽 나눔을 지웠어요`); } else { set.add(i); G.toast(`${dnoOf(i)}번 마디부터 새 페이지`); }
    cur.pbk = [...set].sort((a, b) => a - b); if (!cur.pbk.length) delete cur.pbk; persist(); drawPrev('#vprev'); twPad();
    setTimeout(() => { const s2 = vsc(); if (s2) { if (vtw()) s2.scrollLeft = l0; else { const t = vfPages(); s2.scrollTop = t[Math.min(c0, t.length - 1)] || 0; } } vfInfo(); brkBtns(); }, 30);
  };
  $('#vfbrkundo').onclick = () => { let h; while ((h = brkHist.pop())) { if (cur && h.id === cur.id) break; h = null; } if (h) brkApply(h.pbk, '되돌렸어요'); else brkBtns(); };
  $('#vfbrkclr').onclick = () => { if (!cur || !(cur.pbk && cur.pbk.length)) return; brkHist.push({ id: cur.id, pbk: cur.pbk.slice() }); brkApply([], '쪽 나눔을 모두 지웠어요'); };
  $('#vfbrk').onclick = () => { vfBrk = !vfBrk; vfSyncBtns(); if (vfBrk) G.toast('페이지를 넘기고 싶은 마디를 누르세요 (다시 누르면 취소)'); };
  window.addEventListener('keydown', (e) => {
    if (!vfOn()) return;
    if (e.key === 'Escape') { e.preventDefault(); setVFull(false); return; }
    if (!vfPage || e.metaKey || e.ctrlKey || e.altKey) return;
    const nx = ['ArrowRight', 'ArrowDown', 'PageDown'].includes(e.key), pv = ['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key);
    if (!nx && !pv) return; e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) vfStep(nx ? 1 : -1);
  }, true);
  { let tx = 0, ty = 0, tt = 0, swiped = false; const host = () => $('#vprev') && $('#vprev').closest('section');
    document.addEventListener('touchstart', (e) => { if (!vfOn() || !vfPage || e.touches.length !== 1) return; tx = e.touches[0].clientX; ty = e.touches[0].clientY; tt = Date.now(); swiped = false; }, { passive: true });
    document.addEventListener('touchend', (e) => { if (!vfOn() || !vfPage || !e.changedTouches.length) return; const dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - tt < 800) { swiped = true; vfStep(dx < 0 ? 1 : -1); setTimeout(() => { swiped = false; }, 400); } }, { passive: true });
    document.addEventListener('click', (e) => {
      if (!vfOn() || !vfPage) return; const h = host(); if (!h || !h.contains(e.target) || e.target.closest('#vfbar') || e.target.closest('#vfset')) return;
      if (!vfBrk && !swiped) { const w = e.target.closest && e.target.closest('.sys, .melw'), sv = w && (w._svg || w._sv), gm = w && (w._svg ? w._svg._geo : w._geo); if (sv && gm) { const sr = sv.getBoundingClientRect(), x = (e.clientX - sr.left) / sr.width * gm.W; if (gm.bars.some((q) => x >= q.x0 && x < q.x0 + q.w0)) return; } }   // 마디를 누르면 그 마디로 이동(재생 위치), 빈 곳을 누르면 페이지 넘김
      e.preventDefault(); e.stopPropagation(); if (swiped) return;
      if (vfBrk) { toggleBrk(e); return; }
      vfStep(e.clientX < innerWidth * 0.3 ? -1 : 1);
    }, true);
    const sc0 = () => vsc(); document.addEventListener('scroll', () => { if (vfOn()) vfInfo(); }, true); void sc0; }
  G.onView = () => { if (vfKeep) { vfKeep = false; vfSyncBtns(); } else if (vfOn()) { document.body.classList.remove('vfull', 'vpage'); $('#vfbar').hidden = true; } if (!cur) return G.go('slist'); ensure(); startBar = Math.min(startBar, Math.max(0, cur.bars.length - 1)); syncVtab(); drawParts(); syncVmel(); $('#vdia').classList.toggle('on', vdia); drawVCodes(); drawPrev('#vprev'); };
  let lq = '';
  $('#slsearch').addEventListener('input', (e) => { lq = e.target.value; drawList(); });
  function drawList() {
    $('#slcount').textContent = `(${songs.length})`;
    const items = songs.filter((s) => G.matchQ(lq, `${s.title} ${s.artist}`)).sort((a, b) => (b.ts || 0) - (a.ts || 0));
    const box = $('#sllist'); box.replaceChildren();
    if (!items.length) { box.append(mk('span', 'empty', songs.length ? '검색 결과가 없어요.' : '아직 곡이 없어요. “＋ 새 곡”으로 시작해 보세요.')); return; }
    items.forEach((s) => {
      const d = mk('button', 'songcard');
      const t = mk('b', '', s.title || '(제목 없음)'); const a = mk('span', 'sa', s.artist || '');
      const m = mk('small', '', `마디 ${s.bars.length}개${s.capo ? ' · 카포 ' + s.capo : ''}`);
      const pb = mk('span', 'pbadges'), LET = { guitar: 'G', bass: 'B', vocal: 'V', keys: 'K', drum: 'D' }, cnt = {};
      (s.parts && s.parts.length ? s.parts : (s.bars.length ? [{ kind: 'guitar' }] : [])).forEach((p) => { cnt[p.kind] = (cnt[p.kind] || 0) + 1; });
      ['guitar', 'bass', 'vocal', 'keys', 'drum'].forEach((k) => { for (let n = 1; n <= (cnt[k] || 0); n++) { const e = mk('i', 'pbd pbd-' + k, LET[k] + (cnt[k] > 1 ? n : '')); e.title = { guitar: '기타', bass: '베이스', vocal: '보컬', keys: '건반', drum: '드럼' }[k] + (cnt[k] > 1 ? ' ' + n : ''); pb.append(e); } });   // 같은 악기가 여러 개면 G1 G2처럼 따로 표시
      d.append(t, a, m, pb); d.onclick = () => openSong(s); box.append(d);
    });
  }
  G.onList = drawList;
  /* ---------- 셋리스트 ---------- */
  const stAll = () => { let a = null; try { a = JSON.parse(localStorage.getItem('gs.setlists')); } catch (e) { /* noop */ }
    if (!Array.isArray(a)) { let old = []; try { old = JSON.parse(localStorage.getItem('gs.setlist') || '[]'); } catch (e) { /* noop */ } a = old.length ? [{ id: 'sl' + Date.now().toString(36), name: '셋리스트 1', songs: old, ts: Date.now() }] : []; if (a.length) stWrite(a); }
    return a.filter((x) => x && x.id); };
  const stWrite = (a) => { try { localStorage.setItem('gs.setlists', JSON.stringify(a)); } catch (e) { G.toast('저장하지 못했어요'); } };
  const stCurId = () => { let id = ''; try { id = localStorage.getItem('gs.setlistcur') || ''; } catch (e) { /* noop */ } const a = stAll(); return a.some((x) => x.id === id) ? id : (a[0] ? a[0].id : ''); };
  const stCur = () => stAll().find((x) => x.id === stCurId()) || null;
  const stSave = (ids) => { const a = stAll(), c = a.find((x) => x.id === stCurId()); if (!c) return; c.songs = ids; c.ts = Date.now(); stWrite(a); };
  function stIds() { const c = stCur(); return c ? c.songs.filter((id) => songs.some((x) => x.id === id)) : []; }
  G.fromSet = () => vfFromSet;
  let stq = '';
  function drawSet() {
    const all = stAll(), cid = stCurId(), c = stCur(), ids = stIds(); if (c && ids.length !== c.songs.length) stSave(ids);
    const bar = $('#stsets'); bar.replaceChildren();
    const rename = (x) => { const nm = window.prompt('셋리스트 이름 바꾸기', x.name); if (nm === null || !nm.trim()) return; const a = stAll(), t = a.find((y) => y.id === x.id); if (!t) return; t.name = nm.trim(); t.ts = Date.now(); stWrite(a); drawSet(); };
    all.forEach((x) => {
      const b = mk('button', 'chip' + (x.id === cid ? ' on' : ''), x.name || '셋리스트'); b.title = '눌러서 보기 · 두 번 누르거나 길게 눌러서 이름 바꾸기';
      let lt = 0, lp = false;
      b.onpointerdown = () => { lp = false; clearTimeout(lt); lt = setTimeout(() => { lp = true; rename(x); }, 700); };
      b.onpointerup = b.onpointerleave = b.onpointercancel = () => clearTimeout(lt);
      b.oncontextmenu = (e) => e.preventDefault();
      b.ondblclick = () => rename(x);
      b.onclick = () => { if (lp) { lp = false; return; } try { localStorage.setItem('gs.setlistcur', x.id); } catch (e) { /* noop */ } drawSet(); if (!$('#stpick').hidden) drawPick(); };
      bar.append(b);
    });
    const nw = mk('button', 'chip stnew', '＋'); nw.title = '새 셋리스트'; nw.setAttribute('aria-label', '새 셋리스트');
    nw.onclick = () => { const nm = window.prompt('셋리스트 이름', `셋리스트 ${all.length + 1}`); if (nm === null) return; const id = 'sl' + Date.now().toString(36); const a = stAll(); a.push({ id, name: nm.trim() || `셋리스트 ${all.length + 1}`, songs: [], ts: Date.now() }); stWrite(a); try { localStorage.setItem('gs.setlistcur', id); } catch (e) { /* noop */ } drawSet(); }; bar.append(nw);
    $('#stdel').hidden = !c; $('#stfull').disabled = !ids.length;
    const box = $('#stlist'); box.replaceChildren();
    if (!c) { $('#stpick').hidden = true; box.append(mk('span', 'empty', '“＋”를 눌러 공연·연습별 셋리스트를 만들어 보세요.')); return; }
    ids.forEach((id, i) => {
      const s = songs.find((x) => x.id === id), r = mk('div', 'strow'); r.dataset.i = i;
      const n = mk('i', 'stn', String(i + 1)), t = mk('button', 'stt'); t.append(mk('b', '', s.title || '(제목 없음)'), mk('span', 'sa', s.artist || ''));
      t.onclick = () => { if (r.dataset.drag) return; openFromSet = true; openSong(s); };
      const rm = mk('button', 'sti', '✕'); rm.title = '셋리스트에서 빼기'; rm.onclick = () => { stSave(stIds().filter((x) => x !== id)); drawSet(); drawPick(); };
      r.append(n, t, rm); box.append(r); stDrag(r, box);
    });
    const ad = mk('button', 'strow stadd'); ad.append(mk('i', 'stn', '＋'), mk('b', '', '곡 담기')); ad.title = '곡 목록에서 곡 담기';
    ad.onclick = () => { const p = $('#stpick'); p.hidden = !p.hidden; if (!p.hidden) { drawPick(); p.scrollIntoView({ block: 'nearest' }); } }; box.append(ad);
  }
  // 곡 카드를 끌어서 순서 바꾸기 (마우스는 바로, 터치는 꾹 눌러서)
  function stDrag(r, box) {
    let lt = 0, on = false, sx = 0, sy = 0, over = null, ghost = null;
    const cards = () => [...box.querySelectorAll('.strow:not(.stadd)')];
    const start = (e) => { on = true; r.dataset.drag = '1'; r.classList.add('dragging'); try { r.setPointerCapture(e.pointerId); } catch (x) { /* noop */ } };
    r.onpointerdown = (e) => {
      if (e.target.closest('.sti') || e.button > 0) return; sx = e.clientX; sy = e.clientY; over = null;
      clearTimeout(lt); if (e.pointerType === 'mouse') lt = 0; else lt = setTimeout(() => { lt = 0; start(e); if (navigator.vibrate) navigator.vibrate(8); }, 350);
      r._pid = e.pointerId;
    };
    r.onpointermove = (e) => {
      if (!on) { if (e.pointerType === 'mouse') { if (e.buttons && Math.hypot(e.clientX - sx, e.clientY - sy) > 6) start(e); } else if (lt && Math.hypot(e.clientX - sx, e.clientY - sy) > 8) { clearTimeout(lt); lt = 0; } if (!on) return; }
      e.preventDefault(); r.style.transform = `translate(${e.clientX - sx}px,${e.clientY - sy}px)`;
      const el = document.elementsFromPoint(e.clientX, e.clientY).find((q) => q !== r && q.classList && q.classList.contains('strow') && !q.classList.contains('stadd'));
      cards().forEach((q) => q.classList.remove('dropbefore', 'dropafter')); over = null;
      if (el) { const b = el.getBoundingClientRect(), after = e.clientX > b.left + b.width / 2; el.classList.add(after ? 'dropafter' : 'dropbefore'); over = { el, after }; }
    };
    const end = (e) => {
      clearTimeout(lt); lt = 0; if (!on) return; on = false; r.style.transform = ''; r.classList.remove('dragging'); cards().forEach((q) => q.classList.remove('dropbefore', 'dropafter'));
      if (e.type !== 'pointercancel' && over) { const a = stIds(), from = +r.dataset.i; let to = +over.el.dataset.i + (over.after ? 1 : 0); const [m] = a.splice(from, 1); if (from < to) to--; a.splice(to, 0, m); stSave(a); setTimeout(drawSet, 0); }
      setTimeout(() => { delete r.dataset.drag; }, 50);
    };
    r.onpointerup = r.onpointercancel = end;
    r.addEventListener('touchmove', (e) => { if (on) e.preventDefault(); }, { passive: false });
  }
  function drawPick() {
    const have = new Set(stIds()), box = $('#stpl'); box.replaceChildren();
    const items = songs.filter((s) => G.matchQ(stq, `${s.title} ${s.artist}`)).sort((a, b) => (b.ts || 0) - (a.ts || 0));
    if (!items.length) { box.append(mk('span', 'empty', '곡이 없어요.')); return; }
    items.forEach((s) => {
      const r = mk('button', 'strow stpick' + (have.has(s.id) ? ' on' : '')); r.append(mk('i', 'stn', have.has(s.id) ? '✓' : '＋'), (() => { const t = mk('span', 'stt'); t.append(mk('b', '', s.title || '(제목 없음)'), mk('span', 'sa', s.artist || '')); return t; })());
      r.onclick = () => { const a = stIds(); if (have.has(s.id)) stSave(a.filter((x) => x !== s.id)); else { a.push(s.id); stSave(a); } drawSet(); drawPick(); };
      box.append(r);
    });
  }
  $('#stdel').onclick = () => { const c = stCur(); if (!c || !window.confirm(`“${c.name}” 셋리스트를 삭제할까요? (곡은 그대로 남아요)`)) return; stWrite(stAll().filter((x) => x.id !== c.id)); drawSet(); };
  $('#stdone').onclick = () => { $('#stpick').hidden = true; stq = ''; $('#stsearch').value = ''; window.scrollTo({ top: 0, behavior: 'smooth' }); };
  $('#stsearch').addEventListener('input', (e) => { stq = e.target.value; drawPick(); });
  $('#stfull').onclick = () => { const a = stIds(); const s = songs.find((x) => x.id === a[0]); if (!s) return; openFromSet = true; openSong(s); setTimeout(() => setVFull(true), 120); };
  G.onSetlist = () => { drawSet(); if (!$('#stpick').hidden) drawPick(); };
  $('#sdel').onclick = () => {
    if (!confirm(`“${cur.title || '이 곡'}”을 삭제할까요?`)) return;
    songs = songs.filter((s) => s.id !== cur.id); cur = null; sel = 0; persist(); G.go('slist'); G.toast('삭제했습니다');
  };
  $('#stitle').oninput = (e) => { cur.title = e.target.value; persist(); };
  $('#sartist').oninput = (e) => { cur.artist = e.target.value; persist(); };
  const TUNINGS = ['', '하프 스텝 다운 (E♭ A♭ D♭ G♭ B♭ E♭)', '풀 스텝 다운 (D G C F A D)', 'Drop D (D A D G B E)', 'DADGAD', 'Open G (D G D G B D)', 'Open D (D A D F# A D)'];
  function syncTuning() {
    const s = $('#stuning'); s.replaceChildren();
    const list = TUNINGS.slice(); if (cur.tuning && !list.includes(cur.tuning)) list.push(cur.tuning);
    list.forEach((t) => s.append(opt(t, t || '정튜닝 (E A D G B E)')));
    s.append(opt('__custom', '직접 입력…')); s.value = cur.tuning || '';
  }
  $('#stuning').onchange = (e) => {
    let v = e.target.value;
    if (v === '__custom') { v = (prompt('튜닝을 적어 주세요 (예: D A D G A D)', cur.tuning || '') || '').trim().slice(0, 40); if (!v) { syncTuning(); return; } }
    cur.tuning = v; persist(); syncTuning();
  };
  { const k = $('#skey'); if (k) { const N = { 0: 'C / Am (없음)', 1: 'G / Em (♯1)', 2: 'D / Bm (♯2)', 3: 'A / F♯m (♯3)', 4: 'E / C♯m (♯4)', 5: 'B / G♯m (♯5)', 6: 'F♯ / D♯m (♯6)', 7: 'C♯ / A♯m (♯7)', '-1': 'F / Dm (♭1)', '-2': 'B♭ / Gm (♭2)', '-3': 'E♭ / Cm (♭3)', '-4': 'A♭ / Fm (♭4)', '-5': 'D♭ / B♭m (♭5)', '-6': 'G♭ / E♭m (♭6)', '-7': 'C♭ / A♭m (♭7)' };
    Object.keys(N).sort((a, b) => a - b).forEach((v) => { const o = document.createElement('option'); o.value = v; o.textContent = N[v]; k.append(o); });
    k.onchange = () => { cur.key = Number(k.value) || 0; if (!cur.key) delete cur.key; persist(); render(false); drawPrev('#vprev'); }; } }
  $('#stempo').oninput = (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 3); cur.tempo = Number(e.target.value) || 0; persist(); };
  $('#scapo').oninput = (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 2); cur.capo = Number(e.target.value) || 0; persist(); };
  $('#sdefpat').onchange = (e) => { cur.defPat = e.target.value; persist(); };
  $('#rnew').onclick = () => G.go('pats', { id: cur.id, title: cur.title, newPat: true });
  $('#rdbtn').onclick = () => { rdOpen = !rdOpen; drawRDump(); $('#rdbtn').classList.toggle('on', rdOpen); };
  const doAdd = () => { const i = $('#cadd'); const t = i.value; i.value = ''; addSlots(t); i.focus(); };
  $('#caddbtn').onclick = doAdd;
  $('#cdbtn').onclick = () => { dumpOpen = !dumpOpen; dumpQ = ''; drawDump(); };
  $('#cadd').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) doAdd(); });
  let stab = 'c';
  function applyTab() {
    try { localStorage.setItem('gs.stab', stab); } catch (e) { /* noop */ }
    document.querySelectorAll('#p-songs [data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== stab; });
    document.querySelectorAll('[data-s]').forEach((b) => b.classList.toggle('on', b.dataset.s === stab));
  }
  function setLy(v) {
    if (v && patMode) setPatMode(false); if (v && tabMode) setTabMode(false); if (v && melMode) setMel(false);
    lyMode = v; lyClear(); const b = $('#lymode'); if (b) b.classList.toggle('on', v);
    $('#lyhint').hidden = true; drawPrev('#bprev', true);
  }
  $('#lymode').onclick = () => setLy(!lyMode);
  $('#tabmode').onclick = () => setTabMode(!tabMode);
  $('#emode').onclick = () => { if (tabMode) setTabMode(false); else if (melMode) setMel(false); else if (tabless()) setMel(true); else setTabMode(true); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && lyMode && !lyR && !$('#p-songs').hidden) { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); setLy(false); } });
  document.addEventListener('keydown', (e) => { // T: 가사 입력 켜기/끄기 (⌘T는 브라우저가 새 탭으로 쓰는 키라 Safari에서는 막을 수 없어요)
    if (tabMode || keyOf(e) !== 't' || e.altKey || e.shiftKey || !cur || $('#p-songs').hidden || stab !== 'b') return;
    const t = e.target, tag = t && t.tagName; if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
    e.preventDefault(); setLy(!lyMode);
  });
  const goTab = (t) => { if (t === stab && t !== 'b') t = 'b'; stab = t; if (lyMode) setLy(false); if (patMode) setPatMode(false); if (tabMode) setTabMode(false); if (melMode) setMel(false); applyTab(); window.scrollTo(0, 0); };
  document.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => goTab(b.dataset.s)));
  // ---- 마디 목록 단축키: ⌘/Ctrl+C 복사, ⌘/Ctrl+V 붙여넣기, Backspace/Delete 삭제 ----
  let barClip = null;
  document.addEventListener('keydown', (e) => {
    if (!cur || $('#p-songs').hidden || stab !== 'b' || !cur.bars || lyMode || tabMode) return;
    const t = e.target, tag = t && t.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
    const mod = e.metaKey || e.ctrlKey, k = keyOf(e);
    if (!cur.bars.length && k !== 'v') return;
    if (mod && k === 'c') {
      e.preventDefault(); const pk = picked();
      barClip = { song: cur.id, bars: pk.map((i) => { const b = clone(cur.bars[i]); b._cn = (chordOf(b.chord) || {}).name; b._cns = (b.chg || []).map((x) => (chordOf(x.c) || {}).name); b._pn = (bpat(b) || {}).name; return b; }) };
      G.toast(`마디 ${pk.length}개를 복사했어요`);
    } else if (mod && k === 'v') {
      if (!barClip || !barClip.bars.length) return; e.preventDefault();
      const slotFor = (id, name) => { if (cur.cset.some((s) => s.id === id)) return id; const m = cur.cset.find((s) => s.name === name); if (m) return m.id; if (!name) return id; const n = { id: uid(), name, form: null }; cur.cset.push(n); return n.id; };
      const news = barClip.bars.map((o) => {
        const b = clone(o);
        b.chord = slotFor(b.chord, b._cn); if (b.chg) b.chg = b.chg.map((x, j) => ({ k: x.k, c: slotFor(x.c, (b._cns || [])[j]) }));
        if (!cur.pats.some((p) => p.id === b.pat)) { const m = cur.pats.find((p) => p.name === b._pn); b.pat = m ? m.id : (cur.defPat || (cur.pats[0] || {}).id); }
        delete b._cn; delete b._cns; delete b._pn; return b;
      });
      const at = cur.bars.length ? picked()[picked().length - 1] + 1 : 0;
      cur.bars.splice(at, 0, ...news); msel = new Set(news.map((_, i) => at + i)); sel = at; anc = at; render(); G.toast(`마디 ${news.length}개를 붙여 넣었어요`);
    } else if (!mod && (e.key === 'Backspace' || e.key === 'Delete')) {
      e.preventDefault(); const pk = picked(), s = new Set(pk);
      cur.bars = cur.bars.filter((_, i) => !s.has(i)); sel = Math.max(0, Math.min(pk[0], cur.bars.length - 1)); msel = new Set(); anc = sel; render(); G.toast(`마디 ${pk.length}개를 지웠어요`);
    }
  });
  G.restoreSong = (id, page, st) => {   // 새로고침하면 켜 두었던 곡·화면으로 돌아오기
    const s = songs.find((x) => x.id === id); if (!s) return false;
    let vf = ''; try { vf = localStorage.getItem('gs.vf') || ''; } catch (e) { /* noop */ }
    if (page === 'sview' && vf) openFromSet = vf === 's';
    openSong(s);
    if (page === 'sview' && vf) setTimeout(() => setVFull(true), 150);
    if (page === 'songs') { if (['c', 'r', 'b'].includes(st)) stab = st; G.go('songs'); }
    return true;
  };
  G.onSongs = () => { if (!cur) return G.go('slist'); render(); };
})();
