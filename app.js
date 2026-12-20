(() => {
  'use strict';
  const M = window.Music;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const h = (tag, props = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else e.setAttribute(k, v);
    }
    kids.flat().forEach((c) => e.append(c));
    return e;
  };
  const toast = (msg) => {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2600);
  };

  /* ---------- 저장소 (IndexedDB) ---------- */
  const DB = {
    db: null,
    open() {
      return new Promise((res, rej) => {
        const r = indexedDB.open('guitar-score', 2);
        r.onupgradeneeded = () => {
          const d = r.result;
          if (!d.objectStoreNames.contains('songs')) d.createObjectStore('songs', { keyPath: 'id' });
          if (!d.objectStoreNames.contains('lib')) d.createObjectStore('lib', { keyPath: 'key' });
        };
        r.onsuccess = () => { this.db = r.result; res(); };
        r.onerror = () => rej(r.error);
      });
    },
    tx(mode, fn, store = 'songs') {
      return new Promise((res, rej) => {
        const t = this.db.transaction(store, mode);
        const out = fn(t.objectStore(store));
        t.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
        t.onerror = () => rej(t.error);
      });
    },
    libGet(key) { return this.tx('readonly', (s) => s.get(key), 'lib'); },
    libPut(key, value) { return this.tx('readwrite', (s) => s.put({ key, value }), 'lib'); },
    all() { return this.tx('readonly', (s) => s.getAll()); },
    get(id) { return this.tx('readonly', (s) => s.get(id)); },
    put(song) { song.updated = Date.now(); const p = this.tx('readwrite', (s) => s.put(song)); if (song.type === 'text') p.then(() => window.__syncSoon && window.__syncSoon()); return p; },
    async del(id) {
      await this.tx('readwrite', (s) => s.delete(id));
      const t = (await this.libGet('deleted'))?.value || {}; t[id] = Date.now(); await this.libPut('deleted', t);
      window.__syncSoon && window.__syncSoon();
    },
  };

  const pref = {
    get(k, d) { try { const v = localStorage.getItem('gs.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('gs.' + k, JSON.stringify(v)); } catch {} },
  };

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const newSong = (o = {}) => ({ id: uid(), title: '', artist: '', key: '', capo: 0, tempo: 0, type: 'text', content: '', tr: 0, updated: Date.now(), ...o });

  const SEED = newSong({ id: 'seed-amazing-grace', updated: 1,
    title: 'Amazing Grace (예시)', artist: 'John Newton', key: 'G',
    content: `{key: G}
[Verse 1]
[G]<D4>A<G4>ma[G7]<B4>zing <G4>grace, how [C]<B4>sweet the [G]<A4>sound
That saved a wretch like [Em]me[D]
I [G]once was lost but [G7]now am [C]found
Was [G]blind but [D]now I [G]see

{soc Chorus}
[C]연습용 [G]후렴 줄입니다. 코드·멜로디 위치를 [Em]눌러서 [D]바꿔 보세요
{eoc}

{comment: 기타 인트로}
{sot: 기타}
e|-----3-----|-----------|
B|---0---0---|-----------|
G|-0-------0-|-0---------|
D|-----------|-----0-----|
A|-----------|-----------|
E|-3---------|-----------|
{eot}
{sot: 베이스}
G|-----------|-----------|
D|-----------|-----------|
A|-----------|-----2-----|
E|-3-----3---|-----------|
{eot}
`,
  });

  /* ---------- 화면 전환 ---------- */
  const views = { lib: $('#v-lib'), read: $('#v-read'), edit: $('#v-edit') };
  function show(name) {
    for (const [k, v] of Object.entries(views)) v.hidden = k !== name;
    if (name !== 'read') { stopScroll(); releaseWake(); }
  }

  /* ---------- 목록 ---------- */
  let songs = [];
  async function loadList() {
    songs = (await DB.all()).sort((a, b) => (a.title || '').localeCompare(b.title || '', 'ko'));
    renderList();
  }
  function renderList() {
    const q = $('#q').value.trim().toLowerCase();
    const ul = $('#list'); ul.innerHTML = '';
    const rows = songs.filter((s) => !q || (s.title + ' ' + s.artist).toLowerCase().includes(q));
    $('#empty').hidden = songs.length > 0;
    for (const s of rows) {
      const tags = [];
      if (s.type !== 'text') tags.push(s.type === 'pdf' ? 'PDF' : '이미지');
      if (s.key) tags.push(s.key);
      if (s.capo) tags.push('카포 ' + s.capo);
      const li = h('li', {},
        h('div', { class: 'info' }, h('div', { class: 'nm', text: s.title || '(제목 없음)' }), h('div', { class: 'muted s', text: s.artist || '' })),
        ...tags.map((t) => h('span', { class: 'tag', text: t })),
        h('button', { class: 'btn', text: '편집' }));
      li.addEventListener('click', (e) => { if (e.target.tagName === 'BUTTON') openEdit(s.id); else openRead(s.id); });
      ul.append(li);
    }
  }
  $('#q').addEventListener('input', renderList);
  $('#b-new').onclick = async () => { const s = newSong({ title: '새 곡' }); await DB.put(s); await loadList(); openEdit(s.id); };
  $('#b-menu').onclick = () => ($('#menu').hidden = false);
  $('#m-close').onclick = () => ($('#menu').hidden = true);

  /* ---------- 불러오기 ---------- */
  $('#b-import').onclick = () => { $('#file').value = ''; $('#file').click(); };
  $('#m-restore').onclick = () => { $('#menu').hidden = true; $('#file').value = ''; $('#file').click(); };
  $('#file').addEventListener('change', async (e) => {
    let n = 0;
    for (const f of e.target.files) {
      try {
        const name = f.name.replace(/\.[^.]+$/, '');
        const ext = (f.name.split('.').pop() || '').toLowerCase();
        if (ext === 'json') { n += await restoreBackup(await f.text()); }
        else if (ext === 'pdf' || f.type === 'application/pdf') { await DB.put(newSong({ title: name, type: 'pdf', blob: f })); n++; }
        else if (f.type.startsWith('image/')) { await DB.put(newSong({ title: name, type: 'image', blob: f })); n++; }
        else if (['txt', 'cho', 'crd', 'chopro', 'chordpro', 'pro'].includes(ext) || f.type.startsWith('text/')) {
          const text = await f.text();
          const m = M.parse(text).meta;
          await DB.put(newSong({ title: m.title || name, artist: m.artist || '', key: m.key || '', capo: m.capo || 0, tempo: m.tempo || 0, content: text }));
          n++;
        } else toast(`지원하지 않는 형식: ${f.name} (Guitar Pro·MusicXML은 아직 불러올 수 없어요)`);
      } catch (err) { console.error(err); toast('불러오기 실패: ' + f.name); }
    }
    if (n) toast(`${n}곡을 불러왔습니다`);
    await loadList();
  });

  /* ---------- 백업 ---------- */
  const b2d = (b) => new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });
  async function restoreBackup(text) {
    const data = JSON.parse(text);
    if (!data || !Array.isArray(data.songs)) throw new Error('bad backup');
    for (const s of data.songs) {
      if (s.blobData) { s.blob = await (await fetch(s.blobData)).blob(); delete s.blobData; }
      await DB.put(s);
    }
    if (data.lib) {
      Object.assign(window.Score.LIB.chords, data.lib.chords || {});
      Object.assign(window.Score.LIB.patterns, data.lib.patterns || {});
      await DB.libPut('chords', window.Score.LIB.chords); await DB.libPut('patterns', window.Score.LIB.patterns);
    }
    return data.songs.length;
  }
  $('#m-export').onclick = async () => {
    $('#menu').hidden = true;
    const all = await DB.all();
    for (const s of all) if (s.blob) { s.blobData = await b2d(s.blob); delete s.blob; }
    const blob = new Blob([JSON.stringify({ app: 'guitar-score', v: 2, songs: all, lib: window.Score.LIB })], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `기타악보-백업-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a); a.click(); a.remove();
    toast('백업 파일을 저장했습니다 (파일 앱 > 다운로드)');
  };

  /* ---------- 악보 그리기 ---------- */
  const NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs = {}, text) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text !== undefined) e.textContent = text;
    return e;
  };

  // 글자로 된 TAB → 인쇄 악보 같은 6선 TAB 보표(SVG). 해석이 안 되면 null
  function tabSVG(lines) {
    const p = parseTabLines(lines);
    if (!p) return null;
    const { strs, cells } = p;
    const n = strs.length;
    let last = cells[0].length - 1;
    while (last > 0 && cells.every((r) => !r[last])) last--;
    const W = 720, X0 = 38, LS = 12, TOP = 17, CW = 26, BW = 12, MAXX = W - 10, GAP = 14;
    const H = TOP * 2 + LS * (n - 1);
    const isBar = (c) => cells.every((r) => r[c] === '|');
    const wOf = (c) => (isBar(c) ? BW : CW);
    // 한 줄(시스템)에 들어갈 칸 나누기: 마디선에서 끊는다
    const systems = [];
    let sys = [], x = X0;
    for (let c = 0; c <= last; c++) {
      if (x + wOf(c) > MAXX && sys.length) {
        let k = sys.length - 1;
        while (k > 0 && !isBar(sys[k])) k--;
        if (k > sys.length * 0.35) { const rest = sys.splice(k + 1); systems.push(sys); sys = rest; } else { systems.push(sys); sys = []; }
        x = X0 + sys.reduce((a, cc) => a + wOf(cc), 0);
      }
      sys.push(c); x += wOf(c);
    }
    if (sys.length) systems.push(sys);

    const svg = sv('svg', { class: 'tabsvg', viewBox: `0 0 ${W} ${systems.length * (H + GAP) - GAP}`, role: 'img', 'aria-label': 'TAB 악보' });
    systems.forEach((cols, si) => {
      const y0 = si * (H + GAP);
      const lastSys = si === systems.length - 1;
      const plain = cols.filter((c) => !isBar(c)).length || 1;
      const base = cols.reduce((a, c) => a + wOf(c), 0);
      const full = (MAXX - X0 - base) / plain;
      const extra = lastSys && base < (MAXX - X0) * 0.35 ? 6 : Math.min(18, Math.max(0, full));
      const xEnd = X0 + base + extra * plain;
      const yl = (i) => y0 + TOP + i * LS;
      for (let i = 0; i < n; i++) svg.append(sv('line', { x1: X0 - 12, x2: xEnd, y1: yl(i), y2: yl(i) }));
      svg.append(sv('line', { x1: X0 - 12, x2: X0 - 12, y1: yl(0), y2: yl(n - 1) }));
      const ym = (yl(0) + yl(n - 1)) / 2;
      ['T', 'A', 'B'].forEach((ch, k) => svg.append(sv('text', { class: 'clef', x: 14, y: ym + (k - 1) * 15 + 5 }, ch)));
      let cx = X0;
      for (const c of cols) {
        const w = wOf(c) + (isBar(c) ? 0 : extra);
        if (isBar(c)) {
          svg.append(sv('line', { x1: cx + w / 2, x2: cx + w / 2, y1: yl(0), y2: yl(n - 1) }));
        } else {
          for (let r = 0; r < n; r++) {
            const v = cells[r][c];
            if (!v) continue;
            const isNum = /^\d+$/.test(v) || v === 'x';
            const bw = isNum ? Math.max(11, v.length * 7.6 + 3) : 10;
            svg.append(sv('rect', { x: cx + w / 2 - bw / 2, y: yl(r) - 6.5, width: bw, height: 13 }));
            svg.append(sv('text', { class: isNum ? '' : 'tq', x: cx + w / 2, y: yl(r) + (isNum ? 4.4 : 3.8) }, v));
          }
        }
        cx += w;
      }
      if (lastSys) {
        svg.append(sv('line', { x1: xEnd - 4, x2: xEnd - 4, y1: yl(0), y2: yl(n - 1) }));
        svg.append(sv('line', { class: 'th', x1: xEnd - 0.5, x2: xEnd - 0.5, y1: yl(0), y2: yl(n - 1) }));
      } else svg.append(sv('line', { x1: xEnd, x2: xEnd, y1: yl(0), y2: yl(n - 1) }));
    });
    return svg;
  }

  function titleBlock(song, keyText, shiftNote) {
    const meta = [keyText && 'Key ' + keyText, song.capo ? 'Capo ' + song.capo : '', song.tempo ? '♩ = ' + song.tempo : '', shiftNote].filter(Boolean);
    return h('header', { class: 'tb' },
      h('div', { class: 'tl' }, ...meta.map((m) => h('div', { text: m }))),
      h('h2', { class: 'tt', text: song.title || '(제목 없음)' }),
      h('div', { class: 'ta', text: song.artist || '' }));
  }

  function renderSheet(container, content, shift, useFlat, head) {
    container.innerHTML = '';
    if (head) container.append(head);
    const { blocks } = M.parse(content);
    const T = (c) => M.transposeChord(c, shift, useFlat);
    for (const b of blocks) {
      let node;
      if (b.t === 'blank') node = h('div', { class: 'blank' });
      else if (b.t === 'section') node = h('div', { class: 'sec', text: b.text });
      else if (b.t === 'text') node = h('p', { class: 'txt', text: b.text });
      else if (b.t === 'chords') node = h('pre', { class: 'chordline', text: shift ? M.transposeChordLine(b.text, shift, useFlat) : b.text });
      else if (b.t === 'forms') node = window.Score.formsDiv((b.names || [...new Set(M.chordsOf(blocks))]).map(T));
      else if (b.t === 'play') node = window.Score.playSVG(b, shift, useFlat);
      else if (b.t === 'tab') {
        const g = tabSVG(b.lines);
        node = h('div', { class: 'tabwrap' }, ...(b.label ? [h('div', { class: 'tablabel', text: b.label })] : []), g || h('pre', { class: 'tab', text: b.lines.join('\n') }));
      } else if (b.t === 'line') {
        const notes = b.segs.some((s) => s.n);
        node = h('p', { class: 'ln' }, b.segs.map((s, i) => {
          const nx = b.segs[i + 1];
          const mid = s.l && !/\s$/.test(s.l) && nx && nx.l && !/^\s/.test(nx.l);
          const ly = h('span', { class: 'ly', text: s.l || ' ' });
          if (mid) ly.dataset.mid = '1';
          return h('span', { class: 'seg' },
            h('span', { class: 'ch', text: s.c ? T(s.c) : ' ' }),
            ...(notes ? [h('span', { class: 'nt', text: s.n ? M.transposeNote(s.n, shift, useFlat) : ' ' })] : []),
            ly);
        }));
      }
      if (b.chorus && node && b.t !== 'section') node.classList.add('is-chorus');
      if (node && b.ln !== undefined) node.dataset.ln = b.ln;
      container.append(node);
    }
    fixHyphens(container);
  }

  // 단어 중간에서 코드/음이 가사보다 넓어 벌어진 곳에 하이픈 표시
  function fixHyphens(container) {
    for (const ly of container.querySelectorAll('.ly[data-mid]')) {
      const seg = ly.parentElement;
      if (!seg.offsetWidth) return;
      const r = document.createRange(); r.selectNodeContents(ly);
      if (seg.offsetWidth - r.getBoundingClientRect().width > 4) ly.classList.add('hy');
    }
  }

  /* ---------- 보기 화면 ---------- */
  let cur = null;           // 현재 곡
  let accMode = pref.get('acc', 'auto'); // auto | sharp | flat
  let shapeMode = false;
  let pdfUrl = null;

  function useFlatFor(song, shift) {
    if (accMode === 'flat') return true;
    if (accMode === 'sharp') return false;
    if (song.key) return M.keyIsFlat(M.transposeChord(song.key, shift, M.keyIsFlat(song.key)));
    return M.detectFlat(M.parse(song.content).blocks);
  }

  async function openRead(id) {
    cur = await DB.get(id);
    if (!cur) return;
    shapeMode = false; qmode = false;
    show('read');
    $('#r-bar').classList.remove('min');
    await drawRead();
    $('#scroller').scrollTop = 0;
    scrollPos = 0;
    requestWake();
  }

  async function drawRead() {
    const s = cur, isText = s.type === 'text';
    $('#r-title').textContent = s.title || '(제목 없음)';
    $('#r-tools').classList.toggle('filemode', !isText);
    for (const id of ['r-qedit', 'r-down', 'r-tr', 'r-up', 'r-capo-grp', 'r-shape', 'r-acc', 'r-fs-dn', 'r-fs-up']) $('#' + id).hidden = !isText;
    $('#r-qedit').classList.toggle('on', qmode);
    $('#sheet').classList.toggle('qmode', qmode && isText);
    $('#sheet').style.setProperty('--fs', pref.get('fs', 20) + 'px');
    $('#sheet').innerHTML = '';
    if (!isText) { $('#r-sub').textContent = s.artist || ''; return drawFile(s); }

    const shift = (s.tr || 0) - (shapeMode ? s.capo || 0 : 0);
    const flat = useFlatFor(s, shift);
    $('#r-tr').textContent = s.tr ? (s.tr > 0 ? '+' : '') + s.tr : '원키';
    $('#r-capo').textContent = '카포 ' + (s.capo || 0);
    $('#r-shape').classList.toggle('on', shapeMode);
    $('#r-shape').hidden = !s.capo;
    $('#r-acc').textContent = { auto: '♯♭', sharp: '♯', flat: '♭' }[accMode];
    const keyNow = s.key ? M.transposeChord(s.key.replace(/m$/, '') + '', shift, flat) + (/m$/.test(s.key) ? 'm' : '') : '';
    $('#r-sub').textContent = [s.artist, keyNow && 'Key ' + keyNow, s.tempo && s.tempo + ' BPM', shapeMode && '폼 표시'].filter(Boolean).join(' · ');
    renderSheet($('#sheet'), s.content, shift, flat, titleBlock(s, keyNow, s.tr ? `키 변경 ${s.tr > 0 ? '+' : ''}${s.tr}` : ''));
    if (qmode) {
      $('#sheet').append(h('div', { class: 'qadd' },
        h('button', { class: 'btn', text: '＋ 맨 아래에 줄 추가' }),
        h('button', { class: 'btn', text: '＋ 맨 아래에 TAB 추가' }),
        h('button', { class: 'btn', text: '＋ 맨 아래에 연주(코드+주법) 추가' })));
      const [a, t, pl] = $('#sheet .qadd').children;
      pl.onclick = () => openPlay({ insertAt: cur.content.split('\n').length, onSave: saveRange });
      a.onclick = () => openQuick(cur.content.split('\n').length);
      t.onclick = () => openTab({ insertAt: cur.content.split('\n').length, onSave: saveRange });
    }
  }

  async function drawFile(s) {
    const box = $('#sheet');
    if (s.type === 'image') {
      if (pdfUrl) URL.revokeObjectURL(pdfUrl);
      pdfUrl = URL.createObjectURL(s.blob);
      box.append(h('img', { class: 'imgpage', src: pdfUrl }));
      return;
    }
    box.append(h('p', { class: 'muted center', text: 'PDF 불러오는 중…' }));
    try {
      await loadPdfJs();
      const pdf = await pdfjsLib.getDocument({ data: await s.blob.arrayBuffer() }).promise;
      box.innerHTML = '';
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const vp0 = page.getViewport({ scale: 1 });
        const scale = (Math.min(box.clientWidth, 1000) / vp0.width) * dpr;
        const vp = page.getViewport({ scale });
        const cv = h('canvas', { class: 'pdfpage' });
        cv.width = vp.width; cv.height = vp.height;
        box.append(cv);
        await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
      }
    } catch (e) { console.error(e); box.innerHTML = ''; box.append(h('p', { class: 'muted center', text: 'PDF를 열 수 없습니다.' })); }
  }
  let pdfReady = null;
  function loadPdfJs() {
    if (window.pdfjsLib && pdfjsLib.GlobalWorkerOptions.workerSrc) return Promise.resolve();
    if (pdfReady) return pdfReady;
    pdfReady = new Promise((res, rej) => {
      const sc = h('script', { src: 'vendor/pdf.min.js' });
      sc.onload = async () => {
        try {
          const code = await (await fetch('vendor/pdf.worker.min.js')).text();
          pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
          res();
        } catch (e) { rej(e); }
      };
      sc.onerror = rej;
      document.head.append(sc);
    });
    return pdfReady;
  }

  const saveCur = () => DB.put(cur);
  const setTr = (d) => { cur.tr = Math.max(-11, Math.min(11, (cur.tr || 0) + d)); saveCur(); drawRead(); };
  $('#r-up').onclick = () => setTr(1);
  $('#r-down').onclick = () => setTr(-1);
  $('#r-tr').onclick = () => { cur.tr = 0; saveCur(); drawRead(); };
  $('#r-capo-up').onclick = () => { cur.capo = Math.min(12, (cur.capo || 0) + 1); saveCur(); drawRead(); };
  $('#r-capo-dn').onclick = () => { cur.capo = Math.max(0, (cur.capo || 0) - 1); if (!cur.capo) shapeMode = false; saveCur(); drawRead(); };
  $('#r-shape').onclick = () => { shapeMode = !shapeMode; drawRead(); };
  $('#r-acc').onclick = () => { accMode = { auto: 'sharp', sharp: 'flat', flat: 'auto' }[accMode]; pref.set('acc', accMode); drawRead(); };
  $('#r-fs-up').onclick = () => { pref.set('fs', Math.min(40, pref.get('fs', 20) + 2)); drawRead(); };
  $('#r-fs-dn').onclick = () => { pref.set('fs', Math.max(12, pref.get('fs', 20) - 2)); drawRead(); };
  $('#r-back').onclick = async () => { show('lib'); await loadList(); };
  $('#r-edit').onclick = () => openEdit(cur.id);
  $('#r-theme').onclick = () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  $('#sheet').addEventListener('dblclick', () => $('#r-bar').classList.toggle('min'));

  function applyTheme(t) { document.documentElement.dataset.theme = t; pref.set('theme', t); }
  applyTheme(pref.get('theme', matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));

  /* ---------- 자동 스크롤 ---------- */
  let playing = false, raf = 0, scrollPos = 0, lastT = 0, lastSet = 0;
  const speedPx = () => Number($('#r-speed').value) * 6; // px/초
  $('#r-speed').value = pref.get('speed', 6);
  $('#r-speedv').textContent = $('#r-speed').value;
  $('#r-speed').oninput = (e) => { pref.set('speed', Number(e.target.value)); $('#r-speedv').textContent = e.target.value; };
  function tick(t) {
    if (!playing) return;
    const sc = $('#scroller');
    if (Math.abs(sc.scrollTop - lastSet) > 2) scrollPos = sc.scrollTop; // 손으로 움직이면 그 위치에서 이어서
    scrollPos += (speedPx() * (t - lastT)) / 1000;
    lastT = t;
    sc.scrollTop = scrollPos;
    lastSet = sc.scrollTop;
    const max = sc.scrollHeight - sc.clientHeight - 2;
    if (sc.scrollTop >= max) return stopScroll();
    raf = requestAnimationFrame(tick);
  }
  function startScroll() {
    const sc = $('#scroller');
    scrollPos = lastSet = sc.scrollTop; playing = true; lastT = performance.now();
    $('#r-play').textContent = '❚❚ 멈춤';
    raf = requestAnimationFrame(tick);
  }
  function stopScroll() { playing = false; cancelAnimationFrame(raf); $('#r-play').textContent = '▶ 자동 스크롤'; }
  $('#r-play').onclick = () => (playing ? stopScroll() : startScroll());

  let wake = null;
  async function requestWake() { try { wake = await navigator.wakeLock?.request('screen'); } catch {} }
  function releaseWake() { try { wake?.release(); } catch {} wake = null; }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !views.read.hidden) requestWake(); });

  // prompt()는 데스크톱 앱(Electron)에서 지원되지 않아 직접 만든 입력창 사용
  function ask(msg, def = '') {
    return new Promise((res) => {
      const inp = h('input', { value: def, style: 'width:100%' });
      const ok = h('button', { class: 'btn primary', text: '확인' });
      const no = h('button', { class: 'btn', text: '취소' });
      const m = h('div', { class: 'modal' }, h('div', { class: 'card small' }, h('strong', { text: msg }), inp, h('div', { class: 'row' }, no, ok)));
      const done = (v) => { m.remove(); res(v); };
      ok.onclick = () => done(inp.value); no.onclick = () => done(null);
      inp.onkeydown = (e) => { if (e.key === 'Enter') done(inp.value); };
      document.body.append(m); inp.focus(); inp.select();
    });
  }

  /* ---------- 공용: 코드·멜로디 입력 도구 ---------- */
  const ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  const QUALS = ['', 'm', '7', 'maj7', 'm7', 'sus4', 'sus2', 'add9', '6', 'dim', 'aug', '9'];
  const KEYS = ['', ...ROOTS.flatMap((r) => [r, r + 'm'])];

  function buildTools(host, ta, getKey, hd = {}) {
    const st = { root: 'C', acc: '', oct: 4 };
    host.onpointerdown = (e) => { if (e.target.closest('button')) e.preventDefault(); }; // 키보드 포커스 유지
    const ins = (s) => { ta.setRangeText(s, ta.selectionStart, ta.selectionEnd, 'end'); ta.focus(); ta.dispatchEvent(new Event('input')); };
    const btn = (text, fn, cls = '') => { const b = h('button', { class: 'btn ' + cls, text }); b.onclick = fn; return b; };
    const row = (label, ...kids) => h('div', { class: 'row' }, h('span', { class: 'lbl2', text: label }), ...kids);
    const draw = () => {
      const key = getKey();
      const dia = M.diatonic(key, M.keyIsFlat(key));
      const accTxt = { '': '♮', '#': '♯', b: '♭' }[st.acc];
      host.replaceChildren(
        row('코드', ...ROOTS.map((r) => btn(r, () => { st.root = r; draw(); }, r === st.root ? 'on' : ''))),
        row('', ...QUALS.map((q) => btn(st.root + q, () => ins(`[${st.root}${q}]`)))),
        ...(dia.length ? [row(key + '키', ...dia.map((c) => btn(c, () => ins(`[${c}]`), 'primary')))] : []),
        row('멜로디', ...['C', 'D', 'E', 'F', 'G', 'A', 'B'].map((n) => btn(n + (st.acc === '#' ? '♯' : st.acc === 'b' ? '♭' : ''), () => { ins(`<${n}${st.acc}${st.oct}>`); st.acc = ''; draw(); }, 'note')),
          btn(accTxt, () => { st.acc = { '': '#', '#': 'b', b: '' }[st.acc]; draw(); }),
          btn('−', () => { st.oct = Math.max(1, st.oct - 1); draw(); }), h('span', { class: 'lbl', text: '옥타브 ' + st.oct }), btn('+', () => { st.oct = Math.min(7, st.oct + 1); draw(); })),
        row('', btn('[섹션]', () => ins('[Verse]\n')), btn('{후렴 시작}', () => ins('{soc}\n')), btn('{후렴 끝}', () => ins('{eoc}\n')), btn('코드폼 표시', () => ins('{chordforms}\n'))),
        row('만들기', ...(hd.onTab ? [btn('TAB 입력', hd.onTab, 'primary')] : []), ...(hd.onPlay ? [btn('코드+주법 연주 블록', hd.onPlay, 'primary')] : []), btn('코드폼 편집', () => openChordEd('')), btn('주법 편집', () => openPatEd(''))));
    };
    draw();
    return { redraw: draw };
  }

  const replaceLines = (text, ln, end, nl) => { const a = text.split('\n'); a.splice(ln, end - ln + 1, ...nl); return a.join('\n'); };

  /* ---------- 편집 화면 ---------- */
  let saveTimer = 0, eTools = null;
  const txt = $('#e-text');
  $('#e-key').append(...KEYS.map((k) => h('option', { value: k, text: k ? 'Key ' + k : 'Key 없음' })));
  $('#e-capo').append(...Array.from({ length: 13 }, (_, i) => h('option', { value: i, text: i ? '카포 ' + i : '카포 없음' })));

  function onEdit() {
    cur.title = $('#e-title').value; cur.artist = $('#e-artist').value;
    cur.key = $('#e-key').value; cur.capo = Number($('#e-capo').value);
    cur.tempo = Number($('#e-tempo').value) || 0; cur.content = txt.value;
    renderSheet($('#e-preview'), cur.content, 0, M.detectFlat(M.parse(cur.content).blocks), titleBlock(cur, cur.key, ''));
    $('#e-saved').textContent = '저장 중…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => { await DB.put(cur); $('#e-saved').textContent = '저장됨'; }, 400);
  }
  ['#e-title', '#e-artist', '#e-tempo', '#e-text'].forEach((s) => $(s).addEventListener('input', onEdit));
  ['#e-key', '#e-capo'].forEach((s) => $(s).addEventListener('change', () => { eTools.redraw(); onEdit(); }));

  async function openEdit(id) {
    cur = await DB.get(id);
    if (!cur) return;
    if (cur.type !== 'text') {
      const t = await ask('제목 수정', cur.title);
      if (t !== null) { cur.title = t; await DB.put(cur); await loadList(); }
      return;
    }
    show('edit');
    $('#e-title').value = cur.title; $('#e-artist').value = cur.artist || '';
    $('#e-key').value = cur.key || ''; $('#e-capo').value = cur.capo || 0;
    $('#e-tempo').value = cur.tempo || ''; txt.value = cur.content;
    $('#e-saved').textContent = '';
    eTools = buildTools($('#e-tools'), txt, () => $('#e-key').value, { onTab: openTabFromEditor, onPlay: openPlayFromEditor });
    renderSheet($('#e-preview'), cur.content, 0, M.detectFlat(M.parse(cur.content).blocks), titleBlock(cur, cur.key, ''));
  }
  $('#e-back').onclick = async () => { clearTimeout(saveTimer); await DB.put(cur); await openRead(cur.id); };
  $('#e-del').onclick = async () => {
    if (!confirm(`“${cur.title || '이 곡'}”을 삭제할까요? 되돌릴 수 없습니다.`)) return;
    await DB.del(cur.id); show('lib'); await loadList();
  };

  function openTabFromEditor() {
    const cl = txt.value.slice(0, txt.selectionStart).split('\n').length - 1;
    const blk = M.parse(txt.value).blocks.find((b) => b.t === 'tab' && b.ln <= cl && cl <= b.end);
    const onSave = (nl, range) => { txt.value = replaceLines(txt.value, range.ln, range.end, nl); onEdit(); };
    if (blk) openTab({ block: blk, onSave });
    else openTab({ insertAt: cl + 1, onSave });
  }

  /* ---------- 빠른 수정 (보기 화면에서 바로 고치기) ---------- */
  let qmode = false, qln = -1;
  const qtext = $('#qe-text');
  let qTools = null;
  $('#r-qedit').onclick = () => { qmode = !qmode; drawRead(); };
  $('#sheet').addEventListener('click', (e) => {
    if (!qmode) { const cd = e.target.closest('svg.cd'); if (cd) openChordEd(cd.dataset.name); return; }
    if (e.target.closest('.qadd')) return;
    const n = e.target.closest('[data-ln]');
    if (!n) return;
    const ln = Number(n.dataset.ln);
    const blk = M.parse(cur.content).blocks.find((b) => b.ln === ln);
    if (blk && blk.t === 'tab') return openTab({ block: blk, onSave: saveRange });
    if (blk && blk.t === 'play') return openPlay({ block: blk, onSave: saveRange });
    openQuick(ln);
  });
  function saveRange(nl, range) { cur.content = replaceLines(cur.content, range.ln, range.end, nl); saveCur(); drawRead(); }
  function openQuick(ln) {
    qln = ln;
    const lines = cur.content.split('\n');
    qtext.value = lines[ln] ?? '';
    $('#qe-title').textContent = ln >= lines.length ? '새 줄 추가' : `${ln + 1}번째 줄 수정`;
    qTools = buildTools($('#qe-tools'), qtext, () => cur.key);
    $('#qe').hidden = false;
    setTimeout(() => qtext.focus(), 50);
  }
  const closeQuick = () => ($('#qe').hidden = true);
  $('#qe-cancel').onclick = closeQuick;
  $('#qe-ok').onclick = () => {
    const len = cur.content.split('\n').length;
    saveRange(qtext.value.split('\n'), qln >= len ? { ln: len, end: len - 1 } : { ln: qln, end: qln });
    closeQuick();
  };
  $('#qe-del').onclick = () => { const L = cur.content.split('\n'); if (qln < L.length) { L.splice(qln, 1); cur.content = L.join('\n'); saveCur(); drawRead(); } closeQuick(); };
  $('#qe-next').onclick = () => {
    const L = cur.content.split('\n');
    const nl = qtext.value.split('\n');
    if (qln >= L.length) L.push(...nl, ''); else L.splice(qln, 1, ...nl, '');
    cur.content = L.join('\n'); saveCur(); drawRead();
    openQuick(qln + nl.length);
  };

  /* ---------- TAB 입력기 ---------- */
  const INST = {
    '기타 6현': ['e', 'B', 'G', 'D', 'A', 'E'], '기타 7현': ['e', 'B', 'G', 'D', 'A', 'E', 'B'], '드롭D 기타': ['e', 'B', 'G', 'D', 'A', 'D'],
    '베이스 4현': ['G', 'D', 'A', 'E'], '베이스 5현': ['G', 'D', 'A', 'E', 'B'], '우쿨렐레': ['A', 'E', 'C', 'G'],
  };
  $('#t-inst').append(...Object.keys(INST).map((k) => h('option', { value: k, text: k })));
  const TQUALS = ['', 'm', '7', 'm7', 'maj7', 'sus4'];

  let T = null; // TAB 편집 상태
  const isBar = (c) => T.cells.every((r) => r[c] === '|');
  const colHas = (c) => T.cells.some((r) => r[c]);
  const snap = () => { T.hist.push(JSON.stringify({ cells: T.cells, c: T.c })); if (T.hist.length > 60) T.hist.shift(); };
  function addCols(n) { T.cells.forEach((r) => r.push(...Array(n).fill(''))); }

  function parseTabLines(lines) {
    const rows = lines.filter((l) => l.trim());
    if (rows.length < 2 || rows.length > 8) return null;
    const strs = [], bodies = [];
    for (const l of rows) {
      const m = /^\s*([A-Ga-g][#b]?)\s*\|(.*)$/.exec(l);
      if (!m) return null;
      strs.push(m[1]); bodies.push(m[2].replace(/\|\s*$/, ''));
    }
    // 글자 위치로 칸을 맞춤: 어느 줄이든 음이 시작하는 위치가 한 칸
    const toks = bodies.map((b) => { const t = []; const re = /\||\d+|[^\s-]/g; let x; while ((x = re.exec(b))) t.push({ p: x.index, v: x[0] }); return t; });
    const pos = [...new Set(toks.flat().map((t) => t.p))].sort((a, b) => a - b);
    const cells = bodies.map(() => Array(Math.max(pos.length, 8)).fill(''));
    toks.forEach((ts, r) => ts.forEach((t) => { cells[r][pos.indexOf(t.p)] = t.v; }));
    return { strs, cells };
  }
  const tabLines = (strs, cells) => strs.map((s, r) => s + '|' + cells[r].map((v, c) => (cells.every((row) => row[c] === '|') ? '|' : '-' + (v || '').padEnd(2, '-'))).join('') + '|');

  // opts: { block, insertAt, onSave(newLines, range) }
  let openTab = function (opts) {
    let strs = INST['기타 6현'], cells = null, label = '', range;
    if (opts.block) {
      const p = parseTabLines(opts.block.lines);
      if (!p) return toast('인식할 수 없는 모양의 TAB이에요. 글자로 직접 수정해 주세요.');
      strs = p.strs; cells = p.cells; label = opts.block.label || ''; range = { ln: opts.block.ln, end: opts.block.end };
    } else range = { ln: opts.insertAt, end: opts.insertAt - 1 };
    if (!cells) cells = strs.map(() => Array(16).fill(''));
    T = { strs, cells, c: 0, r: 0, lastRow: 0, lastAt: 0, auto: true, hi: false, root: 'C', hist: [], label, range, onSave: opts.onSave };
    const inst = Object.entries(INST).find(([, v]) => v.join() === strs.join());
    $('#t-inst').value = inst ? inst[0] : '기타 6현';
    if (!inst) { // 직접 지정된 튜닝은 목록에 임시 추가
      const name = '현재 튜닝 ' + strs.join('');
      INST[name] = strs; $('#t-inst').append(h('option', { value: name, text: name })); $('#t-inst').value = name;
    }
    $('#t-label').value = label;
    drawTab();
    $('#tabm').hidden = false;
  };

  function drawTab() {
    const g = $('#t-grid'); g.innerHTML = '';
    const cols = T.cells[0].length;
    T.strs.forEach((s, r) => {
      const tr = h('tr', {}, h('td', { class: 'nm', text: s }));
      for (let c = 0; c < cols; c++) {
        const bar = isBar(c);
        const td = h('td', { class: [bar ? 'bar' : '', c % 4 === 0 && !bar ? 'beat' : '', c === T.c ? 'col' : '', r === T.r && c === T.c ? 'sel' : ''].join(' '), text: T.cells[r][c] });
        td.onclick = () => { T.r = r; T.c = c; T.lastRow = r; T.lastAt = 0; drawTab(); };
        tr.append(td);
      }
      g.append(tr);
    });
    // 지판
    const f = $('#t-fret'); f.innerHTML = '';
    const base = T.hi ? 12 : 0;
    const dots = [3, 5, 7, 9, 12, 15, 17, 19, 21, 24];
    T.strs.forEach((s, r) => {
      const tr = h('tr', {}, h('td', { class: 'nm', text: s }));
      const vals = [...(T.hi ? [] : ['x']), ...Array.from({ length: 13 }, (_, i) => String(base + i))];
      for (const v of vals) {
        const td = h('td', { class: (dots.includes(Number(v)) && v !== 'x' ? 'dot ' : '') + (T.cells[r][T.c] === v ? 'on' : ''), text: v });
        td.onclick = () => fretTap(r, v);
        tr.append(td);
      }
      f.append(tr);
    });
  }

  function goNext() {
    T.c++;
    while (T.c < T.cells[0].length && isBar(T.c)) T.c++;
    if (T.c >= T.cells[0].length) addCols(4);
  }
  function fretTap(r, v) {
    snap();
    const now = performance.now();
    if (isBar(T.c) || (T.auto && colHas(T.c) && now - T.lastAt > 700)) goNext();
    T.cells[r][T.c] = T.cells[r][T.c] === v ? '' : v;
    T.r = T.lastRow = r; T.lastAt = now;
    drawTab();
  }
  function techTap(sym) {
    snap(); goNext();
    T.cells[T.lastRow][T.c] = sym; T.r = T.lastRow; T.lastAt = 0;
    drawTab();
  }
  function stamp(q) {
    const fr = (SC.formFor(T.root + q) || {}).frets;
    if (T.strs.length !== 6 || T.strs.join() !== 'e,B,G,D,A,E') return toast('코드 채우기는 기타 6현 표준 튜닝에서만 됩니다');
    if (!fr || fr.some((x) => x !== null && x > 24)) return toast('이 코드는 자동으로 만들 수 없어요');
    snap();
    if (colHas(T.c) || isBar(T.c)) goNext();
    fr.forEach((x, i) => { T.cells[5 - i][T.c] = x === null ? '' : String(x); });
    T.lastAt = 0; drawTab();
  }

  function stampName(n) { const f = LIBR.chords[n]; if (!f) return; const q = n; const keep = T.root; T.root = ''; stamp(q); T.root = keep; }

  function buildTabControls() {
    const b = (text, fn, cls = '') => { const e = h('button', { class: 'btn ' + cls, text }); e.onclick = fn; return e; };
    const move = (d) => { T.c = Math.max(0, Math.min(T.cells[0].length - 1, T.c + d)); T.lastAt = 0; drawTab(); };
    const nav = $('#t-nav');
    const autoBtn = b('자동 이동 ' + (T && T.auto ? '켬' : ''), () => { T.auto = !T.auto; refresh(); });
    const hiBtn = b('고음 프렛 12–24', () => { T.hi = !T.hi; refresh(); });
    const refresh = () => { autoBtn.textContent = '자동 이동 ' + (T.auto ? '켬' : '끔'); autoBtn.classList.toggle('on', T.auto); hiBtn.classList.toggle('on', T.hi); drawTab(); };
    nav.replaceChildren(
      b('◀', () => move(-1)), b('▶', () => move(1)),
      b('⧉ 칸 복제', () => { snap(); T.cells.forEach((r) => r.splice(T.c + 1, 0, r[T.c])); T.c++; drawTab(); }),
      b('＋ 칸 삽입', () => { snap(); T.cells.forEach((r) => r.splice(T.c + 1, 0, '')); T.c++; drawTab(); }),
      b('마디선', () => { snap(); T.cells.forEach((r) => r.splice(T.c + 1, 0, '|')); T.c++; drawTab(); }),
      b('칸 지움', () => { snap(); T.cells.forEach((r) => (r[T.c] = r[T.c] === '|' ? '|' : '')); drawTab(); }),
      b('칸 삭제', () => { if (T.cells[0].length <= 1) return; snap(); T.cells.forEach((r) => r.splice(T.c, 1)); T.c = Math.min(T.c, T.cells[0].length - 1); drawTab(); }),
      b('칸 +4', () => { addCols(4); drawTab(); }),
      autoBtn, hiBtn);
    T._refresh = refresh;
    $('#t-tech').replaceChildren(h('span', { class: 'muted s', text: '기법(다음 칸에 입력):' }), ...['h', 'p', 'b', '/', '\\', '~', '(', ')', 'x'].map((k) => b(k, () => techTap(k))));
    $('#t-roots').replaceChildren(...ROOTS.map((r) => b(r, () => { T.root = r; buildQual(); }, r === T.root ? 'on' : '')));
    buildQual();
    function buildQual() {
      $('#t-roots').replaceChildren(...ROOTS.map((r) => b(r, () => { T.root = r; buildQual(); }, r === T.root ? 'on' : '')));
      $('#t-quals').replaceChildren(...TQUALS.map((q) => b(T.root + q, () => stamp(q), 'primary')), ...Object.keys(LIBR.chords).sort().map((n) => b(n, () => stampName(n))));
    }
    refresh();
  }
  const _openTab = openTab;
  openTab = function (o) { _openTab(o); if (T) buildTabControls(); };

  $('#t-label').addEventListener('input', (e) => { if (T) T.label = e.target.value; });
  $('#t-inst').addEventListener('change', (e) => {
    const strs = INST[e.target.value], cols = T.cells[0].length;
    T.cells = strs.map((_, i) => T.cells[i] || Array(cols).fill(''));
    T.strs = strs; T.r = Math.min(T.r, strs.length - 1); T.lastRow = Math.min(T.lastRow, strs.length - 1);
    drawTab();
  });
  $('#t-undo').onclick = () => { const s = T.hist.pop(); if (!s) return toast('되돌릴 내용이 없어요'); const o = JSON.parse(s); T.cells = o.cells; T.c = o.c; drawTab(); };
  $('#t-cancel').onclick = () => ($('#tabm').hidden = true);
  $('#t-ok').onclick = () => {
    // 끝의 빈 칸은 정리
    let last = T.cells[0].length - 1;
    while (last > 0 && !colHas(last)) last--;
    const cells = T.cells.map((r) => r.slice(0, last + 1));
    const lines = [`{sot${T.label.trim() ? ': ' + T.label.trim() : ''}}`, ...tabLines(T.strs, cells), '{eot}'];
    $('#tabm').hidden = true;
    T.onSave(lines, T.range);
  };

  /* ---------- 라이브러리(코드폼·주법) ---------- */
  const SC = window.Score;
  const LIBR = SC.LIB;
  const BUILTIN = {
    '8비트 아르페지오': { ts: '4/4', steps: [[0], [3], [4], [5], [4], [3], [4], [3]].map((r) => ({ u: 2, k: 'n', rows: r })) },
    '포크 알터네이팅 베이스': { ts: '4/4', steps: [[0], [3, 4, 5], [1], [3, 4, 5]].map((r) => ({ u: 4, k: 'n', rows: r })) },
    '스트럼 ↓ ↓↑ ↑↓↑': { ts: '4/4', steps: [['s', 'D'], ['r'], ['s', 'D'], ['s', 'U'], ['r'], ['s', 'U'], ['s', 'D'], ['s', 'U']].map(([k, d]) => (k === 's' ? { u: 2, k: 's', dir: d, rows: [] } : { u: 2, k: 'r', rows: [] })) },
    '3/4 왈츠 아르페지오': { ts: '3/4', steps: [[0], [3, 4, 5], [3, 4, 5]].map((r) => ({ u: 4, k: 'n', rows: r })) },
    '6/8 아르페지오': { ts: '6/8', steps: [[0], [3], [4], [5], [4], [3]].map((r) => ({ u: 2, k: 'n', rows: r })) },
  };
  async function loadLib() {
    const c = await DB.libGet('chords'), p = await DB.libGet('patterns');
    Object.assign(LIBR.chords, (c && c.value) || {});
    Object.assign(LIBR.patterns, (p && p.value) || {});
    if (!pref.get('patSeed', false)) {
      for (const [k, v] of Object.entries(BUILTIN)) if (!LIBR.patterns[k]) LIBR.patterns[k] = v;
      pref.set('patSeed', true);
      await saveLib();
    }
  }
  const saveLib = async () => { await DB.libPut('chords', LIBR.chords); await DB.libPut('patterns', LIBR.patterns); };
  function redrawAll() {
    if (!views.read.hidden) drawRead();
    if (!views.edit.hidden) renderSheet($('#e-preview'), cur.content, 0, M.detectFlat(M.parse(cur.content).blocks), titleBlock(cur, cur.key, ''));
    if (!$('#plm').hidden) plDraw();
  }

  /* ---------- 코드폼 편집기 ---------- */
  const STRN = ['E', 'A', 'D', 'G', 'B', 'e'];
  let CF = null;
  function cfAbs() { return CF.barre ? { fret: CF.base + CF.barre.rel - 1, from: CF.barre.from, to: CF.barre.to } : null; }
  function openChordEd(name) {
    const f = name ? SC.formFor(name) : null;
    CF = { frets: f ? [...f.frets] : Array(6).fill(null), base: f ? f.base : 1,
      barre: f && f.barre ? { rel: f.barre.fret - f.base + 1, from: f.barre.from, to: f.barre.to } : null };
    $('#cf-name').value = name || '';
    cfDraw(); cfList();
    $('#cfm').hidden = false;
  }
  function cfDraw() {
    const g = h('table', { class: 'cfgrid' });
    const mk = h('tr', {}, h('td', { class: 'nm' }));
    CF.frets.forEach((v, i) => {
      const td = h('td', { class: 'mk', text: v === null ? '×' : v === 0 ? '○' : '' });
      td.onclick = () => { CF.frets[i] = v > 0 ? null : v === 0 ? null : 0; cfDraw(); };
      mk.append(td);
    });
    g.append(mk);
    for (let rel = 1; rel <= 5; rel++) {
      const tr = h('tr', {}, h('td', { class: 'nm', text: String(CF.base + rel - 1) }));
      CF.frets.forEach((v, i) => {
        const inBarre = CF.barre && CF.barre.rel === rel && i >= CF.barre.from && i <= CF.barre.to;
        const td = h('td', { class: (v === CF.base + rel - 1 ? 'on ' : '') + (inBarre ? 'bar' : '') });
        td.onclick = () => { const fr = CF.base + rel - 1; CF.frets[i] = CF.frets[i] === fr ? null : fr; cfDraw(); };
        tr.append(td);
      });
      g.append(tr);
    }
    g.append(h('tr', {}, h('td', { class: 'nm' }), ...STRN.map((s) => h('td', { class: 'nm', text: s }))));
    $('#cf-edit').replaceChildren(g);
    $('#cf-prev').replaceChildren(SC.diagram($('#cf-name').value || '?', { frets: CF.frets, base: CF.base, barre: cfAbs() }));
    // 옵션: 시작 프렛 / 바레
    const sel = (opts, val, fn) => { const s = h('select', {}, ...opts.map(([v, t]) => h('option', { value: v, text: t }))); s.value = String(val); s.onchange = () => fn(s.value); return s; };
    const baseSel = sel(Array.from({ length: 15 }, (_, i) => [i + 1, `${i + 1}프렛부터`]), CF.base, (v) => { CF.base = Number(v); if (CF.barre) CF.barre.rel = Math.min(CF.barre.rel, 5); cfDraw(); });
    const bOn = h('button', { class: 'btn' + (CF.barre ? ' on' : ''), text: '바레' });
    bOn.onclick = () => { CF.barre = CF.barre ? null : { rel: 1, from: 0, to: 5 }; cfDraw(); };
    const opts = [h('span', { class: 'muted s', text: '시작' }), baseSel, bOn];
    if (CF.barre) {
      opts.push(sel([1, 2, 3, 4, 5].map((n) => [n, `${n}번째 칸`]), CF.barre.rel, (v) => { CF.barre.rel = Number(v); cfDraw(); }));
      opts.push(sel(STRN.map((s, i) => [i, `${s}줄부터`]), CF.barre.from, (v) => { CF.barre.from = Number(v); cfDraw(); }));
      opts.push(sel(STRN.map((s, i) => [i, `${s}줄까지`]), CF.barre.to, (v) => { CF.barre.to = Number(v); cfDraw(); }));
    }
    $('#cf-opts').replaceChildren(...opts);
  }
  function cfList() {
    const names = Object.keys(LIBR.chords).sort();
    $('#cf-list').replaceChildren(...(names.length ? names.map((n) => { const d = SC.diagram(n, SC.formFor(n)); d.onclick = () => openChordEd(n); return d; }) : [h('span', { class: 'muted s', text: '아직 없습니다' })]));
  }
  $('#cf-name').addEventListener('input', cfDraw);
  $('#cf-auto').onclick = () => {
    const name = $('#cf-name').value.trim();
    const fr = SC.genFrets(name);
    if (!fr) return toast('이 이름은 자동으로 만들 수 없어요. 직접 눌러서 만들어 주세요.');
    CF.frets = fr; CF.base = SC.autoBase(fr);
    const b = SC.autoBarre(fr); CF.barre = b ? { rel: b.fret - CF.base + 1, from: b.from, to: b.to } : null;
    cfDraw();
  };
  $('#cf-save').onclick = async () => {
    const name = $('#cf-name').value.trim();
    if (!name) return toast('코드 이름을 입력해 주세요');
    LIBR.chords[name] = { frets: [...CF.frets], base: CF.base, barre: cfAbs() };
    await saveLib(); cfList(); redrawAll(); toast(`“${name}” 코드폼을 저장했습니다`);
  };
  $('#cf-del').onclick = async () => {
    const name = $('#cf-name').value.trim();
    if (!LIBR.chords[name]) return toast('저장된 코드폼이 아니에요');
    if (!confirm(`“${name}” 코드폼을 삭제할까요?`)) return;
    delete LIBR.chords[name]; await saveLib(); cfList(); redrawAll(); openChordEd('');
  };
  $('#cf-close').onclick = () => ($('#cfm').hidden = true);

  /* ---------- 주법 편집기 ---------- */
  const DURS = [1, 2, 3, 4, 6, 8, 12, 16];
  let PT = null;
  $('#pt-ts').append(...Object.keys(SC.TS).map((k) => h('option', { value: k, text: k })));
  $('#pt-chord').append(...['Am', 'C', 'G', 'D', 'E', 'Dm', 'Em', 'F'].map((c) => h('option', { value: c, text: c })));
  function openPatEd(name) {
    const p = name && LIBR.patterns[name];
    PT = p ? { ...JSON.parse(JSON.stringify(p)), name, sel: 0 } : { name: '', ts: '4/4', sel: 0, steps: Array.from({ length: 8 }, () => ({ u: 2, k: 'n', rows: [] })) };
    $('#pt-name').value = PT.name; $('#pt-ts').value = PT.ts;
    ptDraw(); ptList();
    $('#ptm').hidden = false;
  }
  function ptDraw() {
    const g = $('#pt-grid'); g.innerHTML = '';
    const st = PT.steps;
    g.append(h('tr', {}, h('td', { class: 'nm', text: '길이' }), ...st.map((s, i) => {
      const td = h('td', { class: 'hd' + (i === PT.sel ? ' sel' : ''), text: (s.k === 'r' ? '쉼 ' : '') + SC.DUR[s.u] });
      td.onclick = () => { PT.sel = i; ptDraw(); };
      return td;
    })));
    g.append(h('tr', {}, h('td', { class: 'nm', text: '스트럼' }), ...st.map((s) => {
      const td = h('td', { class: s.k === 's' ? 'on' : '', text: s.k === 's' ? (s.dir === 'U' ? '↑' : '↓') : '' });
      td.onclick = () => {
        if (s.k !== 's') { s.k = 's'; s.dir = 'D'; } else if (s.dir === 'D') s.dir = 'U'; else { s.k = 'n'; delete s.dir; }
        ptDraw();
      };
      return td;
    })));
    SC.ROWS.forEach((name, r) => {
      g.append(h('tr', {}, h('td', { class: 'nm', text: name }), ...st.map((s) => {
        const on = s.k === 'n' && s.rows.includes(r);
        const td = h('td', { class: (on ? 'on' : '') + (s.k === 's' || s.k === 'r' ? ' dis' : ''), text: on ? '●' : '' });
        td.onclick = () => {
          if (s.k !== 'n') { s.k = 'n'; delete s.dir; s.rows = []; }
          s.rows = s.rows.includes(r) ? s.rows.filter((x) => x !== r) : [...s.rows, r].sort();
          ptDraw();
        };
        return td;
      })));
    });
    const b = (text, fn, cls = '') => { const e = h('button', { class: 'btn ' + cls, text }); e.onclick = fn; return e; };
    const s = st[PT.sel];
    $('#pt-ctl').replaceChildren(
      h('span', { class: 'muted s', text: `${PT.sel + 1}번째 칸 길이` }),
      ...DURS.map((u) => b(SC.DUR[u], () => { s.u = u; ptDraw(); }, s.u === u ? 'on' : '')),
      b('쉼표', () => { s.k = s.k === 'r' ? 'n' : 'r'; delete s.dir; s.rows = []; ptDraw(); }, s.k === 'r' ? 'on' : ''),
      b('＋ 칸 추가', () => { st.splice(PT.sel + 1, 0, { u: s.u, k: 'n', rows: [] }); PT.sel++; ptDraw(); }),
      b('⧉ 복제', () => { st.splice(PT.sel + 1, 0, JSON.parse(JSON.stringify(s))); PT.sel++; ptDraw(); }),
      b('칸 삭제', () => { if (st.length > 1) { st.splice(PT.sel, 1); PT.sel = Math.min(PT.sel, st.length - 1); ptDraw(); } }));
    const sum = SC.patLen(PT), len = SC.TS[PT.ts].len;
    $('#pt-sum').textContent = `길이 합계 ${sum} / ${len} (16분음표 단위)` + (sum === len ? ' ✓' : sum < len ? ' — 부족해요' : ' — 넘쳐요');
    $('#pt-sum').style.color = sum === len ? '' : 'var(--danger)';
    const chord = $('#pt-chord').value || 'Am';
    LIBR.patterns.__pt = { ts: PT.ts, steps: PT.steps };
    $('#pt-prev').replaceChildren(SC.playSVG({ pattern: '__pt', bars: [[chord], [chord]] }, 0, false));
    delete LIBR.patterns.__pt;
  }
  function ptList() {
    const names = Object.keys(LIBR.patterns).sort();
    $('#pt-list').replaceChildren(...names.map((n) => { const e = h('button', { class: 'btn', text: n }); e.onclick = () => openPatEd(n); return e; }));
  }
  $('#pt-ts').onchange = (e) => { PT.ts = e.target.value; ptDraw(); };
  $('#pt-chord').onchange = ptDraw;
  $('#pt-save').onclick = async () => {
    const name = $('#pt-name').value.trim();
    if (!name) return toast('주법 이름을 입력해 주세요');
    if (SC.patLen(PT) !== SC.TS[PT.ts].len) return toast('길이 합계를 마디 길이와 맞춰 주세요 (쉼표로 채울 수 있어요)');
    LIBR.patterns[name] = { ts: PT.ts, steps: PT.steps.map((s) => ({ u: s.u, k: s.k, ...(s.dir ? { dir: s.dir } : {}), rows: s.rows || [] })) };
    await saveLib(); ptList(); redrawAll(); toast(`“${name}” 주법을 저장했습니다`);
  };
  $('#pt-del').onclick = async () => {
    const name = $('#pt-name').value.trim();
    if (!LIBR.patterns[name]) return toast('저장된 주법이 아니에요');
    if (!confirm(`“${name}” 주법을 삭제할까요? 이 주법을 쓰는 곡은 경고가 표시됩니다.`)) return;
    delete LIBR.patterns[name]; await saveLib(); ptList(); redrawAll(); openPatEd('');
  };
  $('#pt-close').onclick = () => { $('#ptm').hidden = true; if (!$('#plm').hidden) plFillPats(); };

  /* ---------- 연주(코드+주법) 블록 편집기 ---------- */
  let PL = null;
  function openPlay(opts) {
    const names = Object.keys(LIBR.patterns).sort();
    let range;
    if (opts.block) range = { ln: opts.block.ln, end: opts.block.end };
    else range = { ln: opts.insertAt, end: opts.insertAt - 1 };
    PL = {
      pattern: opts.block ? opts.block.pattern : (names.includes('8비트 아르페지오') ? '8비트 아르페지오' : names[0] || ''),
      bars: opts.block ? opts.block.bars.map((b) => [...b]) : [['C'], ['G'], ['Am'], ['F']],
      bi: 0, ci: 0, range, onSave: opts.onSave, root: 'C',
    };
    plFillPats();
    plDraw();
    $('#plm').hidden = false;
  }
  function plFillPats() {
    const names = Object.keys(LIBR.patterns).sort();
    if (PL.pattern && !names.includes(PL.pattern)) names.push(PL.pattern);
    $('#pl-pat').replaceChildren(...names.map((n) => h('option', { value: n, text: n })));
    $('#pl-pat').value = PL.pattern;
    if (!PL.pattern && names[0]) PL.pattern = names[0];
  }
  function plDraw() {
    const b = (text, fn, cls = '') => { const e = h('button', { class: 'btn ' + cls, text }); e.onclick = fn; return e; };
    const cur1 = PL.bars[PL.bi];
    $('#pl-bars').replaceChildren(...PL.bars.map((bar, bi) => h('div', { class: 'barbox' },
      h('span', { class: 'no', text: String(bi + 1) }),
      ...bar.map((c, ci) => b(c, () => { PL.bi = bi; PL.ci = ci; plDraw(); }, bi === PL.bi && ci === PL.ci ? 'on' : '')))));
    $('#pl-ctl').replaceChildren(
      b('＋ 마디', () => { PL.bars.splice(PL.bi + 1, 0, [cur1[0] === '%' ? '%' : cur1[0]]); PL.bi++; PL.ci = 0; plDraw(); }),
      b('⧉ 마디 복제', () => { PL.bars.splice(PL.bi + 1, 0, [...cur1]); PL.bi++; PL.ci = 0; plDraw(); }),
      b('앞 마디 반복(%)', () => { PL.bars[PL.bi] = ['%']; PL.ci = 0; plDraw(); }),
      b('마디 나누기 +', () => { if (cur1.length < 4 && cur1[0] !== '%') { cur1.push(cur1[cur1.length - 1]); PL.ci = cur1.length - 1; plDraw(); } }),
      b('나누기 −', () => { if (cur1.length > 1) { cur1.pop(); PL.ci = Math.min(PL.ci, cur1.length - 1); plDraw(); } }),
      b('←', () => { if (PL.bi > 0) { const [x] = PL.bars.splice(PL.bi, 1); PL.bars.splice(--PL.bi, 0, x); plDraw(); } }),
      b('→', () => { if (PL.bi < PL.bars.length - 1) { const [x] = PL.bars.splice(PL.bi, 1); PL.bars.splice(++PL.bi, 0, x); plDraw(); } }),
      b('마디 삭제', () => { if (PL.bars.length > 1) { PL.bars.splice(PL.bi, 1); PL.bi = Math.min(PL.bi, PL.bars.length - 1); PL.ci = 0; plDraw(); } }, 'danger'));
    // 코드 칩
    const setChord = (c) => { const bar = PL.bars[PL.bi]; if (bar[0] === '%') PL.bars[PL.bi] = [c]; else bar[Math.min(PL.ci, bar.length - 1)] = c; plDraw(); };
    const key = cur && cur.key ? cur.key : '';
    const dia = M.diatonic(key, M.keyIsFlat(key));
    const row = (label, ...kids) => h('div', { class: 'row' }, h('span', { class: 'lbl2', text: label }), ...kids);
    const libNames = Object.keys(LIBR.chords).sort();
    $('#pl-tools').replaceChildren(
      row('코드', ...ROOTS.map((r) => b(r, () => { PL.root = r; plDraw(); }, r === PL.root ? 'on' : ''))),
      row('', ...['', 'm', '7', 'maj7', 'm7', 'sus4', 'sus2', 'add9', '6'].map((q) => b(PL.root + q, () => setChord(PL.root + q), 'primary'))),
      ...(dia.length ? [row(key + '키', ...dia.map((c) => b(c, () => setChord(c))))] : []),
      ...(libNames.length ? [row('내 코드폼', ...libNames.map((c) => b(c, () => setChord(c))))] : []));
    const flat = M.detectFlat([{ t: 'play', bars: PL.bars }]);
    $('#pl-prev').replaceChildren(SC.playSVG({ pattern: PL.pattern, bars: PL.bars }, 0, flat));
  }
  $('#pl-pat').onchange = (e) => { PL.pattern = e.target.value; plDraw(); };
  $('#pl-editpat').onclick = () => openPatEd(PL.pattern);
  $('#pl-cancel').onclick = () => ($('#plm').hidden = true);
  $('#pl-ok').onclick = () => {
    if (!PL.pattern) return toast('주법을 먼저 만들어 주세요');
    const rows = [];
    for (let i = 0; i < PL.bars.length; i += 4) rows.push('| ' + PL.bars.slice(i, i + 4).map((b) => b.join(' ')).join(' | ') + ' |');
    $('#plm').hidden = true;
    PL.onSave([`{play: ${PL.pattern}}`, ...rows, '{end_play}'], PL.range);
  };
  function openPlayFromEditor() {
    const cl = txt.value.slice(0, txt.selectionStart).split('\n').length - 1;
    const blk = M.parse(txt.value).blocks.find((b) => b.t === 'play' && b.ln <= cl && cl <= b.end);
    const onSave = (nl, range) => { txt.value = replaceLines(txt.value, range.ln, range.end, nl); onEdit(); };
    if (blk) openPlay({ block: blk, onSave });
    else openPlay({ insertAt: cl + 1, onSave });
  }
  $('#m-chords').onclick = () => { $('#menu').hidden = true; openChordEd(''); };
  $('#m-pats').onclick = () => { $('#menu').hidden = true; openPatEd(''); };


  /* ---------- 동기화 (GitHub 비공개 저장소) ---------- */
  const SYNC_FILE = 'guitar-score-data.json';
  const syncCfg = () => pref.get('sync', null);
  const b64e = (s) => { const u = new TextEncoder().encode(s); let t = ''; u.forEach((c) => (t += String.fromCharCode(c))); return btoa(t); };
  const b64d = (s) => { const t = atob(s.replace(/\s/g, '')); return new TextDecoder().decode(Uint8Array.from(t, (c) => c.charCodeAt(0))); };
  let syncing = false, syncTimer = 0;
  async function gh(cfg, method, body) {
    const r = await fetch(`https://api.github.com/repos/${cfg.repo}/contents/${SYNC_FILE}` + (method === 'GET' ? '?t=' + Date.now() : ''), {
      method, cache: 'no-store',
      headers: { Authorization: `Bearer ${cfg.token}`, Accept: 'application/vnd.github+json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return r;
  }
  async function syncNow(silent) {
    const cfg = syncCfg();
    if (!cfg || !cfg.repo || !cfg.token) { if (!silent) toast('먼저 동기화 설정을 해 주세요'); return; }
    if (syncing) return;
    syncing = true;
    const st = $('#sy-state'); if (st) st.textContent = '동기화 중…';
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const r = await gh(cfg, 'GET');
        let sha, remote = { songs: {}, deleted: {}, lib: { chords: {}, patterns: {} } };
        if (r.status === 200) { const j = await r.json(); sha = j.sha; remote = { ...remote, ...JSON.parse(b64d(j.content)) }; }
        else if (r.status !== 404) throw new Error(r.status === 401 ? '토큰이 올바르지 않아요' : r.status === 403 || r.status === 404 ? '저장소 권한을 확인해 주세요' : '서버 오류 ' + r.status);
        const locals = (await DB.all()).filter((s) => s.type === 'text');
        const tomb = (await DB.libGet('deleted'))?.value || {};
        const merged = { songs: { ...remote.songs }, deleted: { ...remote.deleted, ...tomb }, lib: { chords: {}, patterns: {} } };
        for (const id of Object.keys(tomb)) if ((remote.deleted[id] || 0) > tomb[id]) merged.deleted[id] = remote.deleted[id];
        for (const s of locals) { const o = merged.songs[s.id]; if (!o || (s.updated || 0) > (o.updated || 0)) merged.songs[s.id] = s; }
        for (const id of Object.keys(merged.deleted)) {
          const s = merged.songs[id];
          if (s && (s.updated || 0) <= merged.deleted[id]) delete merged.songs[id];
        }
        for (const k of ['chords', 'patterns']) merged.lib[k] = { ...(remote.lib || {})[k], ...LIBR[k] };
        // 로컬 반영
        let pulled = 0;
        const localMap = new Map(locals.map((s) => [s.id, s]));
        for (const [id, s] of Object.entries(merged.songs)) {
          const l = localMap.get(id);
          if (!l || (s.updated || 0) > (l.updated || 0)) { await DB.tx('readwrite', (x) => x.put(s)); pulled++; }
        }
        for (const l of locals) if (!merged.songs[l.id]) { await DB.tx('readwrite', (x) => x.delete(l.id)); pulled++; }
        await DB.libPut('deleted', merged.deleted);
        for (const k of ['chords', 'patterns']) { Object.assign(LIBR[k], merged.lib[k]); }
        await saveLib();
        // 원격 반영
        const out = JSON.stringify({ v: 1, songs: merged.songs, deleted: merged.deleted, lib: merged.lib });
        if (out !== JSON.stringify({ v: 1, songs: remote.songs, deleted: remote.deleted, lib: remote.lib || { chords: {}, patterns: {} } })) {
          const w = await gh(cfg, 'PUT', { message: 'sync', content: b64e(out), ...(sha ? { sha } : {}) });
          if (w.status === 409 || w.status === 422) continue;
          if (!w.ok) throw new Error(w.status === 403 || w.status === 404 ? '저장소에 쓸 권한이 없어요 (토큰 권한: Contents 읽기/쓰기)' : '업로드 실패 ' + w.status);
        }
        if (pulled) { await loadList(); if (!views.read.hidden) { /* 열려 있는 곡은 그대로 둠 */ } }
        const msg = '동기화 완료 ' + new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
        if (st) st.textContent = msg;
        if (!silent) toast(msg);
        pref.set('syncAt', Date.now());
        return;
      }
      throw new Error('동기화가 충돌했어요. 다시 눌러 주세요');
    } catch (e) {
      const m = e.message && !/Failed to fetch|Load failed/.test(e.message) ? e.message : '인터넷에 연결되지 않았어요';
      if (st) st.textContent = '실패: ' + m;
      if (!silent) toast('동기화 실패: ' + m);
    } finally { syncing = false; }
  }
  const syncSoon = () => { if (!syncCfg()) return; clearTimeout(syncTimer); syncTimer = setTimeout(() => syncNow(true), 6000); };
  function openSyncSet() {
    const c = syncCfg() || {};
    $('#sy-repo').value = c.repo || ''; $('#sy-token').value = c.token || '';
    $('#sy-state').textContent = c.repo ? '' : '아직 설정 전';
    $('#sym').hidden = false;
  }
  $('#m-sync').onclick = () => { $('#menu').hidden = true; openSyncSet(); };
  $('#sy-close').onclick = () => ($('#sym').hidden = true);
  $('#sy-save').onclick = async () => {
    const repo = $('#sy-repo').value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, '');
    const token = $('#sy-token').value.trim();
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !token) return toast('저장소(이름/저장소명)와 토큰을 입력해 주세요');
    pref.set('sync', { repo, token });
    await syncNow(false);
  };
  $('#sy-off').onclick = () => { pref.set('sync', null); $('#sy-token').value = ''; $('#sy-state').textContent = '동기화를 껐어요 (기기 안 곡은 그대로)'; };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(true); });
  window.addEventListener('online', () => syncNow(true));

  window.__syncSoon = syncSoon;

  /* ---------- 시작 ---------- */
  async function init() {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
    navigator.storage?.persist?.().catch(() => {});
    await DB.open();
    await loadLib();
    if (!(await DB.all()).length && !pref.get('seeded', false)) { await DB.put(SEED); pref.set('seeded', true); }
    await loadList();
    show('lib');
    syncNow(true);
  }
  init().catch((e) => { console.error(e); toast('저장소를 열 수 없습니다. 사생활 보호 모드인지 확인해 주세요.'); });
  window.__app = { DB, openRead, openEdit };
})();
