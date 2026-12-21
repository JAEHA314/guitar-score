// 기기 간 자동 동기화 (비공개 GitHub 저장소의 JSON 파일 1개 사용)
// 토큰은 이 기기의 localStorage에만 저장되고 코드/저장소에는 올라가지 않습니다.
(() => {
  'use strict';
  const KINDS = { chords: 'gs.chords', songs: 'gs.songs', basepats: 'gs.basepats' };
  const CFG = 'gs.sync', BASE = 'gs.syncbase', META = 'gs.syncmeta';
  const rawSet = Storage.prototype.setItem.bind(localStorage);
  const $ = (s) => document.querySelector(s);
  const toast = (m) => { try { window.GS.toast(m); } catch (e) { /* noop */ } };
  const jget = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const cfg = () => jget(CFG, null);
  const hash = (o) => { const x = o && typeof o === 'object' && !Array.isArray(o) ? { ...o, ts: undefined } : o; const s = JSON.stringify(x); let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return String(h) + ':' + s.length; };
  const b64e = (s) => btoa(unescape(encodeURIComponent(s)));
  const b64d = (s) => decodeURIComponent(escape(atob(s.replace(/\n/g, ''))));
  const localDoc = () => { const d = {}; Object.keys(KINDS).forEach((k) => { const v = jget(KINDS[k], []); d[k] = Array.isArray(v) ? v.filter((x) => x && x.id) : []; }); return d; };
  const safe = () => !document.querySelector('#p-songs:not([hidden]), #p-pats:not([hidden]), #cmodal:not([hidden])') && !(document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));

  // 3-way 병합: 마지막 동기화 때의 해시(base)와 비교해 어느 쪽이 바뀌었는지 판단
  function mergeKind(kind, L, R, B) {
    const lm = new Map(L.map((x) => [x.id, x])), rm = new Map(R.map((x) => [x.id, x]));
    const out = [], seen = new Set();
    const take = (id, v) => { if (v && !seen.has(id)) { seen.add(id); out.push(v); } };
    const decide = (id) => {
      const l = lm.get(id), r = rm.get(id), b = B[id];
      if (l && r) {
        const hl = hash(l), hr = hash(r);
        if (hl === hr) return l;
        if (b === hr) return l;
        if (b === hl) return r;
        return kind === 'songs' ? ((l.ts || 0) >= (r.ts || 0) ? l : r) : r;
      }
      if (l) return b && hash(l) === b ? null : l;      // 원격에서 지워짐(로컬은 그대로) → 삭제 / 로컬에서 고쳤으면 유지
      if (r) return b && hash(r) === b ? null : r;      // 로컬에서 지움(원격은 그대로) → 삭제 / 원격에서 고쳤으면 유지
      return null;
    };
    L.forEach((x) => take(x.id, decide(x.id)));
    R.forEach((x) => take(x.id, decide(x.id)));
    return out;
  }
  const sig = (arr) => arr.map((x) => x.id + '=' + hash(x)).join('|');

  let busy = false, again = false, timer = null;
  const setState = (cls, title) => { const b = $('#syncbtn'); if (!b) return; b.dataset.st = cls; b.title = title || ''; };
  const api = async (c, method, body) => {
    const url = `https://api.github.com/repos/${c.repo}/contents/${c.path || 'guitar-data.json'}` + (method === 'GET' ? `?t=${Date.now()}` : '');
    const r = await fetch(url, { method, cache: 'no-store', headers: { Authorization: `Bearer ${c.token}`, Accept: 'application/vnd.github+json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return r;
  };

  async function sync(manual) {
    const c = cfg(); if (!c || !c.repo || !c.token) return;
    if (busy) { again = true; return; }
    busy = true; setState('busy', '동기화 중…');
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        const gr = await api(c, 'GET');
        let remote = { chords: [], songs: [], basepats: [] }, sha;
        if (gr.status === 404) sha = undefined;
        else if (gr.ok) { const j = await gr.json(); sha = j.sha; try { const d = JSON.parse(b64d(j.content || '')); Object.keys(KINDS).forEach((k) => { if (Array.isArray(d[k])) remote[k] = d[k].filter((x) => x && x.id); }); } catch (e) { throw new Error('저장소의 데이터 파일을 읽지 못했어요'); } }
        else if (gr.status === 401 || gr.status === 403) throw new Error('토큰 권한을 확인해 주세요 (저장소 Contents 읽기/쓰기)');
        else throw new Error('저장소를 찾지 못했어요 (' + gr.status + ')');
        const local = localDoc(), base = jget(BASE, {}), merged = {}, nb = {};
        let localChanged = false, remoteChanged = false;
        Object.keys(KINDS).forEach((k) => {
          merged[k] = mergeKind(k, local[k], remote[k], base[k] || {});
          if (sig(merged[k]) !== sig(local[k])) localChanged = true;
          if (sig(merged[k]) !== sig(remote[k])) remoteChanged = true;
          nb[k] = {}; merged[k].forEach((x) => { nb[k][x.id] = hash(x); });
        });
        if (localChanged && !safe()) { setState('wait', '다른 기기의 변경이 있어요. 편집을 마치면 반영돼요'); toast('다른 기기에서 바뀐 내용이 있어요 · 편집을 마치면 반영돼요'); return; }
        if (remoteChanged) {
          const body = { message: `sync ${new Date().toISOString()}`, content: b64e(JSON.stringify({ v: 1, at: Date.now(), ...merged })) };
          if (sha) body.sha = sha;
          const pr = await api(c, 'PUT', body);
          if (pr.status === 409 || pr.status === 422) continue;     // 그 사이 원격이 바뀜 → 다시 시도
          if (!pr.ok) throw new Error('저장소에 쓰지 못했어요 (' + pr.status + ')');
        }
        rawSet(BASE, JSON.stringify(nb)); rawSet(META, JSON.stringify({ at: Date.now() }));
        if (localChanged) { Object.keys(KINDS).forEach((k) => rawSet(KINDS[k], JSON.stringify(merged[k]))); setState('ok', '동기화됨 · 새 내용을 불러옵니다'); location.reload(); return; }
        setState('ok', '동기화됨 ' + new Date().toLocaleTimeString('ko-KR')); if (manual) toast('동기화했어요'); renderPanel();
        return;
      }
      throw new Error('다른 기기와 동시에 저장되어 실패했어요. 다시 눌러 주세요');
    } catch (e) { setState('err', String(e.message || e)); if (manual || !navigator.onLine === false) toast('동기화 실패: ' + (e.message || e)); renderPanel(); }
    finally { busy = false; if (again) { again = false; schedule(1500); } }
  }
  const schedule = (ms) => { clearTimeout(timer); timer = setTimeout(() => sync(false), ms); };

  // 데이터가 바뀌면 자동으로 올리기
  Storage.prototype.setItem = function (k, v) { rawSet.call(this, k, v); if (this === localStorage && Object.values(KINDS).includes(k) && cfg()) schedule(4000); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && cfg()) schedule(300); });
  window.addEventListener('online', () => schedule(500));
  window.addEventListener('focus', () => { if (cfg()) schedule(800); });

  // ---- 설정 창 ----
  let panel;
  function renderPanel() {
    if (!panel || panel.hidden) return;
    const c = cfg() || {}, m = jget(META, null);
    panel.querySelector('#sy-repo').value = c.repo || '';
    panel.querySelector('#sy-token').value = '';
    panel.querySelector('#sy-token').placeholder = c.token ? '저장됨 (바꾸려면 새로 입력)' : 'github_pat_…';
    panel.querySelector('#sy-stat').textContent = c.token ? (m ? `마지막 동기화: ${new Date(m.at).toLocaleString('ko-KR')}` : '아직 동기화 전이에요') + ((($('#syncbtn') || {}).dataset || {}).st === 'err' ? ' · ' + $('#syncbtn').title : '') : '연결되지 않았어요';
    panel.querySelector('#sy-off').hidden = !c.token;
  }
  function openPanel() {
    if (!panel) {
      panel = document.createElement('div'); panel.id = 'syncm'; panel.className = 'syncm'; panel.hidden = true;
      panel.innerHTML = `<div class="syncbox"><b>기기 간 동기화</b>
        <label>저장소<input id="sy-repo" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="아이디/저장소이름"></label>
        <label>토큰 (이 기기에만 저장돼요)<input id="sy-token" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…"></label>
        <div class="syncfoot"><div id="sy-stat" class="hint"></div><div class="syncact"><button id="sy-go" class="primary">저장 후 지금 동기화</button><button id="sy-off" class="danger">연결 끊기</button><button id="sy-x">닫기</button></div></div>
        <details class="synchelp"><summary>연결 방법</summary><p class="hint">맥북과 아이패드에서 <u>같은 저장소</u>를 연결하면 코드·곡·기본 주법이 자동으로 같아져요. 저장소는 꼭 <b>비공개(Private)</b>로 만들어 주세요. 예: JAEHA314/guitar-data</p><div class="hint">토큰은 GitHub → Settings → Developer settings → Fine-grained tokens에서 위 저장소 하나만 선택하고 <b>Contents: Read and write</b> 권한으로 만들어요. 채팅에는 붙여넣지 마세요.</div></details></div>`;
      document.body.append(panel);
      panel.onclick = (e) => { if (e.target === panel) panel.hidden = true; };
      panel.querySelector('#sy-x').onclick = () => { panel.hidden = true; };
      panel.querySelector('#sy-go').onclick = () => {
        const old = cfg() || {}, repo = panel.querySelector('#sy-repo').value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, ''), tk = panel.querySelector('#sy-token').value.trim() || old.token;
        if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return toast('저장소를 "아이디/이름" 형태로 적어 주세요');
        if (!tk) return toast('토큰을 입력해 주세요');
        if (repo !== old.repo) { rawSet(BASE, '{}'); }
        rawSet(CFG, JSON.stringify({ repo, token: tk, path: 'guitar-data.json' })); sync(true); renderPanel();
      };
      panel.querySelector('#sy-off').onclick = () => { if (!confirm('이 기기의 동기화 연결을 끊을까요? (저장소와 기기 안의 데이터는 그대로예요)')) return; localStorage.removeItem(CFG); rawSet(BASE, '{}'); setState('off', '동기화 꺼짐'); renderPanel(); };
    }
    panel.hidden = false; renderPanel();
  }
  const btn = document.createElement('button'); btn.id = 'syncbtn'; btn.className = 'syncbtn'; btn.textContent = '⟳ 동기화'; btn.onclick = openPanel;
  const th = $('#theme'); if (th) th.before(btn); else $('header').append(btn);
  setState(cfg() ? 'ok' : 'off', cfg() ? '동기화 연결됨' : '동기화 꺼짐');
  if (cfg()) schedule(700);
  window.GS_SYNC = { sync, mergeKind, hash };
})();
