/* 악보 재생: 브라우저(Web Audio)로 기타 소리를 합성해서 재생. 음원 파일이 필요 없어서 오프라인에서도 돼요. */
(function () {
  'use strict';
  const G = (window.GS = window.GS || {});
  let lastEnded = false, ctx = null, master = null, silent = null, st = null, timer = null, distCurve = null;
  const vols = {};   // 파트별 볼륨 { 파트id: 0~2 } — 재생 중에 바꿔도 바로 반영
  G.tone = G.tone || 'ac';   // 기타 소리: 'ac' 어쿠스틱 / 'dist' 거친(디스토션)

  function silentAudio() {   // 아이폰·아이패드: 무음 스위치가 켜져 있어도 소리가 나게 하는 요령
    if (silent) return silent;
    try {
      const n = 4000, buf = new ArrayBuffer(44 + n), v = new DataView(buf), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
      w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
      for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
      silent = new Audio(URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }))); silent.loop = true;
    } catch (e) { silent = { play() { return Promise.resolve(); }, pause() {} }; }
    return silent;
  }
  let softClip = null, act = 0;   // act: 지금 울리고 있는 음(소리 발생기) 수
  function buildMaster() {   // 마스터: 볼륨 → 컴프레서(겹침 눌러줌) → 소프트 클리퍼(마지막 안전장치, 찢어지는 소리 방지) → 스피커
    master = ctx.createGain(); master.gain.value = 0.6;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.knee.value = 12; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.2;
    if (!softClip) { softClip = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = (i / 512 - 1) * 1.2; softClip[i] = Math.tanh(x) / 1.2; } }
    const ws = ctx.createWaveShaper(); ws.curve = softClip;
    master.connect(comp); comp.connect(ws); ws.connect(ctx.destination);
  }
  function ensure() {
    if (!ctx) {
      const C = window.AudioContext || window.webkitAudioContext; ctx = new C();
      buildMaster();
    }
    if (ctx.state !== 'running') ctx.resume();
    try { const p = silentAudio().play(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* noop */ }
    return ctx;
  }
  let buses = {};   // 파트별 디스토션 앰프 { 파트id: { pre, out } } — 볼륨은 앰프 뒤에서 조절해야 줄인 만큼 실제로 작아져요
  function getBus(pid) {
    const k = pid === undefined ? '_' : pid; if (buses[k]) return buses[k].pre;
    if (!distCurve) { distCurve = new Float32Array(2048); for (let i = 0; i < 2048; i++) { const x = i / 1024 - 1; distCurve[i] = Math.tanh(x * 3); } }
    const pre = ctx.createGain(), ws = ctx.createWaveShaper(), cab = ctx.createBiquadFilter(), out = ctx.createGain();
    pre.gain.value = 10; ws.curve = distCurve; ws.oversample = 'none'; cab.type = 'lowpass'; cab.frequency.value = 3400; out.gain.value = 0.18 * (vols[k] !== undefined ? vols[k] : 1);
    pre.connect(ws); ws.connect(cab); cab.connect(out); out.connect(master); buses[k] = { pre, out }; return pre;
  }
  let skipped = 0;
  const waves = {};
  function getWave(kind) {   // 음 하나를 소리 발생기 1개로 내기 위해, 삼각파+톱니파 섞은 파형을 미리 만들어 둠 (CPU 절반)
    if (waves[kind]) return waves[kind];
    const N = 64, re = new Float32Array(N), im = new Float32Array(N), saw = kind === 'dist' ? 1 : kind === 'bass' ? 0.45 : 0.22, tri = kind === 'dist' ? 0 : 1;
    for (let n = 1; n < N; n++) { const t = n % 2 ? ((n - 1) / 2 % 2 ? -1 : 1) * 8 / (Math.PI * Math.PI) / (n * n) : 0; im[n] = tri * t + saw * (2 / Math.PI) / n * (n % 2 ? 1 : -1); }
    return (waves[kind] = ctx.createPeriodicWave(re, im));
  }
  function pluck(ev, when, lvl) {
    if (!isFinite(ev.m) || !isFinite(when)) return;   // 잘못된 음 하나 때문에 재생이 끊기지 않게
    if (act > 140 && !ev.lead) { skipped++; return; }   // 소리가 너무 많이 겹치면 새 음을 건너뜀 (지지직거림 방지)
    const f = 440 * Math.pow(2, (ev.m - 69) / 12), dist = (ev.tn || G.tone) === 'dist' && ev.k === 'g' && !ev.x, bass = ev.k === 'b';
    const o1 = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    o1.setPeriodicWave(getWave(dist ? 'dist' : bass ? 'bass' : 'ac')); o1.frequency.value = f; lp.type = 'lowpass';
    o1.connect(lp);
    lp.connect(g); g.connect(dist ? getBus(ev.p) : master);   // 디스토션은 모든 음을 하나의 앰프(공용 왜곡 장치)로 모아서 찌그러뜨림 → 소리가 겹쳐도 찢어지지 않음
    const pv = ev.p !== undefined && vols[ev.p] !== undefined ? vols[ev.p] : 1;
    const vel = (ev.soft ? 0.5 : 0.9) * lvl * (ev.x ? 0.5 : 1) * (dist ? 1 : pv) * (bass ? 1.5 : 1);
    const ring = (ev.x || ev.pm ? 1 : 0.95) * (ev.x ? 0.07 : ev.pm ? (dist ? 0.16 : 0.24) : ev.strum ? Math.min(dist ? 1.8 : 2.2, ev.d + 0.3) : Math.min(dist ? 2 : 3.6, Math.max(ev.d, 0.9)));   // 울림은 안 들리게 되는 지점에서 끝냄 (동시에 울리는 음 수 줄임)
    if (dist) { lp.frequency.setValueAtTime(Math.min(6000, f * 10), when); lp.frequency.exponentialRampToValueAtTime(Math.max(700, f * 2), when + 0.5); }
    else if (bass) { lp.frequency.setValueAtTime(Math.max(900, f * 9), when); lp.frequency.exponentialRampToValueAtTime(Math.max(420, f * 3), when + 0.35); }   // 베이스: 작은 스피커에서도 들리게 배음을 살림
    else { lp.frequency.setValueAtTime(Math.min(9000, f * (ev.soft ? 4 : ev.x ? 1.2 : 8)), when); lp.frequency.exponentialRampToValueAtTime(Math.max(260, f * 1.4), when + 0.45); }
    g.gain.setValueAtTime(0.0001, when); g.gain.linearRampToValueAtTime(vel * 0.32, when + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, when + ring);
    if (ev.slide) { o1.detune.setValueAtTime(ev.slide * 100, when); o1.detune.linearRampToValueAtTime(0, when + 0.11); }
    if (ev.bend) {   // 벤딩: 고른 폭만큼 올림. 릴리즈가 있으면 그린 위치(bp)에서 내려와 다음 음 자리로 돌아옴
      const B = ev.bend, T = Math.max(0.15, ev.d), t0 = when + 0.03, up = B.fast ? 0.05 : Math.min(0.28, T * (B.rel ? B.bp : 0.6) * 0.8), pk = B.rel ? Math.max(t0 + up, when + T * B.bp) : t0 + up;
      [o1].forEach((o) => { o.detune.setValueAtTime(0, t0); o.detune.linearRampToValueAtTime(B.c, t0 + up); if (B.rel) { o.detune.setValueAtTime(B.c, pk); o.detune.linearRampToValueAtTime(0, when + T * 0.97); } });
    }
    if (ev.vib) {
      const l = ctx.createOscillator(), lg = ctx.createGain(), ts = when + Math.min(0.1, ev.d * 0.25); l.frequency.value = 5.8; lg.gain.setValueAtTime(0, when); lg.gain.setValueAtTime(0, ts); lg.gain.linearRampToValueAtTime(55, ts + 0.18); l.connect(lg); lg.connect(o1.detune);   // 비브라토: 약 ±55센트, 서서히 커짐
      l.start(when); l.stop(when + ring + 0.05);
    }
    act += 1; o1.onended = () => { act = Math.max(0, act - 1); };
    o1.start(when); o1.stop(when + ring + 0.05);
  }
  function click(when, acc) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'square'; o.frequency.value = acc ? 1700 : 1150; o.connect(g); g.connect(master);
    g.gain.setValueAtTime(0.0001, when); g.gain.linearRampToValueAtTime(acc ? 0.16 : 0.1, when + 0.002); g.gain.exponentialRampToValueAtTime(0.0008, when + 0.05);
    o.start(when); o.stop(when + 0.07);
  }
  function stop() {
    if (timer) { clearInterval(timer); timer = null; }
    const s = st; st = null; lastEnded = !!(s && s.ended);
    if (silent && silent.pause) { try { silent.pause(); } catch (e) { /* noop */ } }
    buses = {}; if (ctx && master) { const old = master; buildMaster(); try { old.gain.setTargetAtTime(0, ctx.currentTime, 0.03); } catch (e) { /* noop */ } }
    if (s && s.onEnd) s.onEnd();
  }
  // data = { evs:[{t,m,d,...}], bars:[초], beats:[{t,acc}], total } / o = { from: 시작 마디, rate, metro, onBar, onEnd }
  function play(data, o) {
    stop(); ensure();
    const rate = o.rate || 1, off = o.fromT !== undefined ? o.fromT : (data.bars[o.from || 0] || 0), lead = (o.count || 0) * (o.beatSec || 0.5) / rate, t0 = ctx.currentTime + 0.15 + lead;
    for (let i = 0; i < (o.count || 0); i++) click(ctx.currentTime + 0.15 + i * (o.beatSec || 0.5) / rate, i === 0 || (o.accEvery && i % o.accEvery === 0));
    st = { data, o, off, rate, t0, ie: 0, ib: 0, ibar: 0, onEnd: o.onEnd, ended: false };
    while (st.ie < data.evs.length && data.evs[st.ie].t < off - 0.001) st.ie++;
    while (st.ib < data.beats.length && data.beats[st.ib].t < off - 0.001) st.ib++;
    st.ibar = o.from || 0;
    const T = (x) => t0 + (x - off) / rate;
    const tick = () => {
      if (!st) return;
      const s = st, now = ctx.currentTime;
      while (s.ie < data.evs.length && T(data.evs[s.ie].t) < now + 0.6) { const e = data.evs[s.ie++]; pluck(e, Math.max(now, T(e.t)), 1); }
      if (o.metro) while (s.ib < data.beats.length && T(data.beats[s.ib].t) < now + 0.6) { const b = data.beats[s.ib++]; click(Math.max(now, T(b.t)), b.acc); } else while (s.ib < data.beats.length && T(data.beats[s.ib].t) < now + 0.6) s.ib++;
      while (s.ibar < data.bars.length && T(data.bars[s.ibar]) <= now + 0.02) { if (o.onBar) o.onBar(s.ibar); s.ibar++; }
      if (now > T(data.total) + 1.8) { s.ended = true; stop(); }
    };
    timer = setInterval(tick, 50); tick();
  }
  // setVol: 슬라이더는 귀에 맞춰 제곱 곡선 (25% → 실제 약 6%)
  const pos = () => (st && ctx ? Math.max(st.off, st.off + (ctx.currentTime - st.t0) * st.rate) : null);   // 지금 재생 위치(악보 속 초)
  G.player = { skipped: () => skipped, play, stop, isPlaying: () => !!st, endedNaturally: () => lastEnded, pos, setVol: (id, v0) => { const v = v0 <= 1 ? v0 * v0 : 1 + (v0 - 1) * 1.5; vols[id] = v; if (buses[id]) buses[id].out.gain.value = 0.18 * v; }, getVol: (id) => vols[id] };
})();
