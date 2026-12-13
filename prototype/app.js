/* 腦力存摺 原型：畫面與流程 */
(function () {
  'use strict';
  const M = window.BrainModel;
  const $ = s => document.querySelector(s);
  const SAMPLE_DT = 0.2; // 每 0.2 秒分析一格

  // ── 狀態（存在瀏覽器，失敗也能正常運作）──
  const store = {
    get(k, d) { try { const v = localStorage.getItem('bb_' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem('bb_' + k, JSON.stringify(v)); } catch { /* 忽略 */ } },
  };
  const state = {
    points: store.get('points', 0),
    history: store.get('history', null) || M.demoHistory(),
    quiz: store.get('quiz', null),
    lastResult: null,
    source: null, // {kind:'video'|'demo', duration}
    ch: 'hide',
    marks: [],
    release: 0,
    track: [],
  };

  // ── 分頁 ──
  document.querySelectorAll('.tab').forEach(btn => btn.addEventListener('click', () => go(btn.dataset.view)));
  function go(view) {
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.view === view));
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + view));
    if (view === 'bank') renderBank();
    if (view === 'quiz') startQuiz();
    if (view === 'report') renderReport();
    window.scrollTo(0, 0);
  }

  function addPoints(n) {
    state.points += n; store.set('points', state.points);
    $('#pointsBadge').textContent = state.points + ' 點';
    $('#donateText').textContent = `已累積 ${state.points} 點，可兌換捐贈 ${state.points * 10} 公克飼料給收容所（示範換算：1 點 = 10 公克）。`;
  }
  addPoints(0);
  document.querySelectorAll('input[data-points]').forEach(inp => inp.addEventListener('change', () => {
    if (inp.files.length) { addPoints(+inp.dataset.points); toast(`已記錄${inp.dataset.log}，+${inp.dataset.points} 點`); inp.value = ''; }
  }));

  function toast(msg) {
    const t = document.createElement('div');
    t.textContent = msg;
    Object.assign(t.style, { position: 'fixed', left: '50%', bottom: '84px', transform: 'translateX(-50%)', background: '#3b2f2a', color: '#fff', padding: '8px 14px', borderRadius: '10px', fontSize: '14px', zIndex: 20 });
    document.body.appendChild(t); setTimeout(() => t.remove(), 2200);
  }

  // ── 挑戰選擇 ──
  const CH = M.CHALLENGES;
  function renderChallenge() {
    const c = CH[state.ch];
    $('#chTitle').textContent = `${c.name} ${c.emoji}`;
    $('#chHow').textContent = c.how + ' 錄下過程，AI 幫你剪成可愛短影音！';
    $('#chAbility').textContent = `後台測量：${c.ability}`;
    $('#chPicker').innerHTML = Object.entries(CH).map(([k, v]) => `<button class="chip ${k === state.ch ? 'on' : ''}" data-ch="${k}">${v.emoji} ${v.name}</button>`).join('');
    $('#chPicker').querySelectorAll('.chip').forEach(b => b.onclick = () => { state.ch = b.dataset.ch; state.marks = []; renderChallenge(); if (state.source) drawStage(state.release); });
    $('#eventName').textContent = c.event;
    $('#markHint').textContent = c.marks.length ? `依序點一下：${c.marks.join('、')}。` : '這個挑戰不需要標記位置，只要設定叫名字的時間。';
    $('#demoBtn').hidden = state.ch !== 'hide';
  }
  renderChallenge();

  // ── AI 模型載入（COCO-SSD：可辨識狗、貓）──
  let detector = null;
  async function loadDetector() {
    if (detector) return detector;
    if (!window.cocoSsd) throw new Error('無法載入 AI 模型（需要網路連線）');
    $('#modelStatus').textContent = '正在載入 AI 物件偵測模型（COCO-SSD）…';
    detector = await window.cocoSsd.load({ base: 'lite_mobilenet_v2' });
    $('#modelStatus').textContent = 'AI 模型已載入：COCO-SSD（可辨識狗與貓）';
    return detector;
  }

  // ── 畫面：舞台 ──
  const video = $('#video');
  const stage = $('#stageCanvas');
  const sctx = stage.getContext('2d');
  let demo = null;

  function drawDemoScene(ctx, w, h, t, opts = {}) {
    // 示範影片：用插圖模擬客廳裡的藏零食挑戰
    ctx.fillStyle = '#f6e7d8'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e8d2bd'; ctx.fillRect(0, h * 0.55, w, h * 0.45);
    ctx.font = `${h * 0.12}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🥤', w * 0.74, h * 0.32);
    ctx.fillText('🥤', w * 0.30, h * 0.30);
    const p = demo.at(t);
    ctx.font = `${h * 0.16}px serif`;
    ctx.fillText('🐕', p.x * w, p.y * h);
    if (opts.label !== false) {
      ctx.font = `${Math.round(h * 0.045)}px sans-serif`; ctx.fillStyle = '#8a7a70'; ctx.textAlign = 'left';
      ctx.fillText(`示範影片  ${t.toFixed(1)}s`, 10, h * 0.06);
    }
  }

  function drawStage(t) {
    const w = stage.width, h = stage.height;
    if (state.source.kind === 'video') sctx.drawImage(video, 0, 0, w, h);
    else drawDemoScene(sctx, w, h, t);
    // 軌跡
    const pts = state.track.filter(p => p.t <= t + 1e-6);
    if (pts.length) {
      sctx.strokeStyle = '#ff8a5b'; sctx.lineWidth = 3; sctx.beginPath();
      pts.forEach((p, i) => i ? sctx.lineTo(p.x * w, p.y * h) : sctx.moveTo(p.x * w, p.y * h));
      sctx.stroke();
      const last = pts[pts.length - 1];
      if (Math.abs(last.t - t) < SAMPLE_DT * 1.5) {
        sctx.strokeStyle = '#3aa676'; sctx.lineWidth = 2;
        sctx.strokeRect((last.x - last.w / 2) * w, (last.y - last.h / 2) * h, last.w * w, last.h * h);
      }
    }
    const labels = CH[state.ch].marks;
    state.marks.forEach((m, i) => {
      const col = i === 0 ? '#ffd400' : '#9ad0ff';
      sctx.strokeStyle = col; sctx.lineWidth = 3;
      sctx.beginPath(); sctx.arc(m.x * w, m.y * h, Math.min(w, h) * 0.06, 0, Math.PI * 2); sctx.stroke();
      sctx.fillStyle = col; sctx.font = `${Math.round(h * 0.05)}px sans-serif`; sctx.textAlign = 'center';
      sctx.fillText(labels[i] || '', m.x * w, m.y * h - Math.min(w, h) * 0.08);
    });
  }

  stage.addEventListener('click', e => {
    const need = CH[state.ch].marks.length; if (!need) return;
    const r = stage.getBoundingClientRect();
    const p = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
    if (state.marks.length >= need) state.marks = [];
    state.marks.push(p);
    drawStage(state.release);
  });

  $('#releaseRange').addEventListener('input', async e => {
    state.release = +e.target.value;
    $('#releaseLabel').textContent = state.release.toFixed(1);
    if (state.source.kind === 'video') await seek(state.release);
    drawStage(state.release);
  });

  function setupStage(duration, aspect) {
    stage.width = 640; stage.height = Math.round(640 / aspect);
    state.track = []; state.marks = []; state.lastResult = null;
    const rr = $('#releaseRange'); rr.max = Math.max(0, duration - 0.5).toFixed(1); rr.value = state.release;
    $('#releaseLabel').textContent = state.release.toFixed(1);
    $('#setupCard').hidden = false; $('#resultCard').hidden = true; $('#clipOut').innerHTML = '';
    $('#setupCard').scrollIntoView({ behavior: 'smooth' });
  }

  // 上傳影片或載入網址
  $('#videoInput').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    video.removeAttribute('crossorigin');
    loadVideo(URL.createObjectURL(f)).catch(err => toast(err.message));
  });
  $('#urlBtn').addEventListener('click', () => {
    const u = $('#urlInput').value.trim(); if (!u) return;
    video.crossOrigin = 'anonymous';
    loadVideo(u).catch(err => toast(err.message));
  });
  const qview = new URLSearchParams(location.search).get('view');
  if (qview) setTimeout(() => go(qview), 0);
  const qv = new URLSearchParams(location.search).get('video');
  if (qv) { $('#urlInput').value = qv; video.crossOrigin = 'anonymous'; loadVideo(qv).catch(err => toast(err.message)); }

  async function loadVideo(src) {
    video.src = src;
    await new Promise((res, rej) => { video.onloadeddata = res; video.onerror = () => rej(new Error('影片無法讀取（格式不支援或不允許跨來源讀取）')); });
    state.source = { kind: 'video', duration: video.duration };
    state.release = 0;
    setupStage(video.duration, video.videoWidth / video.videoHeight);
    await seek(0); drawStage(0);
    loadDetector().catch(err => { $('#modelStatus').textContent = err.message; });
  }

  // 示範影片
  $('#demoBtn').addEventListener('click', () => {
    demo = M.demoTrack(true);
    state.source = { kind: 'demo', duration: demo.duration };
    state.release = demo.release;
    setupStage(demo.duration, 16 / 10);
    state.marks = [{ ...demo.target }, { x: 0.30, y: 0.30 }];
    drawStage(state.release);
    $('#modelStatus').textContent = '示範模式：影片是插圖動畫，用模擬的偵測結果展示分析流程。上傳真實影片時才會使用 COCO-SSD 偵測。';
  });

  function seek(t) {
    return new Promise(res => {
      if (Math.abs(video.currentTime - t) < 0.01 && video.readyState >= 2) return res();
      video.onseeked = () => res();
      video.currentTime = Math.min(t, video.duration - 0.01);
    });
  }

  // 偵測一格：挑最像毛孩、且最接近上一個位置的物件
  // 實測：通用模型常把貓認成熊、把狗認成貓，所以狗貓優先，其次接受其他動物類別
  const FALLBACK = new Set(['bear', 'teddy bear', 'sheep', 'cow', 'horse']);
  function pickPet(preds, prev) {
    let pets = preds.filter(p => (p.class === 'dog' || p.class === 'cat') && p.score > 0.3);
    if (!pets.length) pets = preds.filter(p => FALLBACK.has(p.class) && p.score > 0.35);
    if (!pets.length) return null;
    const vw = video.videoWidth, vh = video.videoHeight;
    const toBox = p => ({ x: (p.bbox[0] + p.bbox[2] / 2) / vw, y: (p.bbox[1] + p.bbox[3] / 2) / vh, w: p.bbox[2] / vw, h: p.bbox[3] / vh, score: p.score, cls: p.class });
    const boxes = pets.map(toBox);
    if (!prev) return boxes.sort((a, b) => b.score - a.score)[0];
    return boxes.sort((a, b) => Math.hypot(a.x - prev.x, a.y - prev.y) - Math.hypot(b.x - prev.x, b.y - prev.y))[0];
  }

  $('#analyzeBtn').addEventListener('click', async () => {
    const need = CH[state.ch].marks;
    if (state.marks.length < need.length) { toast(`請依序點一下：${need.join('、')}`); return; }
    const btn = $('#analyzeBtn'); btn.disabled = true;
    $('#progressWrap').hidden = false;
    const bar = $('#progressBar');
    state.track = [];
    const dur = state.source.duration;
    let total = 0;
    try {
      if (state.source.kind === 'demo') {
        for (const p of demo.track) {
          state.track.push(p); drawStage(p.t);
          bar.style.width = (100 * p.t / dur) + '%';
          await new Promise(r => setTimeout(r, 25));
        }
        total = Math.round((dur - state.release) / SAMPLE_DT) + 1;
      } else {
        const det = await loadDetector();
        let prev = null;
        for (let t = 0; t <= dur - 0.05; t += SAMPLE_DT) {
          await seek(t);
          const preds = await det.detect(video, 10, 0.3); // 預設門檻 0.5 太嚴，實測漏掉很多影格
          const box = pickPet(preds, prev);
          if (box) { state.track.push({ t: +t.toFixed(2), ...box }); prev = box; }
          if (t >= state.release) total++;
          drawStage(t);
          bar.style.width = (100 * t / dur) + '%';
        }
      }
      bar.style.width = '100%';
      const target = state.marks[0] || { x: -9, y: -9 };
      const m = M.challengeMetrics(state.track, state.release, target, { totalSamples: total, distractor: state.ch === 'hide' ? state.marks[1] : null });
      state.lastResult = m;
      showResult(m);
    } catch (err) {
      toast('分析失敗：' + err.message);
    } finally {
      btn.disabled = false;
    }
  });

  const fmt = (v, unit, d = 1) => v == null ? '—' : v.toFixed(d) + unit;
  function showResult(m) {
    $('#resultCard').hidden = false;
    const eff = m.efficiency == null ? '—' : Math.round(m.efficiency * 100) + '%';
    const rows = {
      hide: [['找到零食', m.ok ? fmt(m.arrival, ' 秒') : '沒找到'], ['先選的杯子', { correct: '✅ 正確', wrong: '❌ 空杯', null: '—' }[m.firstChoice]], ['路線直接程度', eff], ['途中停頓', m.pauses + ' 次']],
      detour: [['拿到零食', m.ok ? fmt(m.arrival, ' 秒') : '沒拿到'], ['起步反應', fmt(m.latency, ' 秒')], ['路線直接程度', eff], ['卡住停頓', m.pauses + ' 次']],
      name: [['回頭反應', m.latency == null ? '沒有反應' : fmt(m.latency, ' 秒')], ['偵測涵蓋率', m.coverage == null ? '—' : Math.round(m.coverage * 100) + '%']],
      toy: [['靠近玩具', m.ok ? fmt(m.arrival, ' 秒') : '沒靠近'], ['停留時間', fmt(m.stay ?? null, ' 秒')], ['起步反應', fmt(m.latency, ' 秒')], ['途中停頓', m.pauses + ' 次']],
    }[state.ch];
    $('#metrics').innerHTML = rows.map(([k, v]) => `<div class="metric"><div class="v">${v}</div><div class="k">${k}</div></div>`).join('');
    const h = state.history;
    const b = M.baselineDrift(h.latency);
    const cmp = state.ch !== 'hide' ? `${CH[state.ch].name}的結果會存成獨立的趨勢線（原型只示範藏零食挑戰的趨勢）。` : m.ok ? `和牠的基準（${b.median.toFixed(1)} 秒）相比 ${m.arrival > b.band[1] ? '偏慢，超出平常範圍' : '在平常範圍內'}。` : '這次沒有在影片中找到零食，建議下週再挑戰一次。';
    $('#backstageText').innerHTML = `
      <p>偵測到毛孩的影格：${m.samples} 格${m.coverage != null ? `（涵蓋率 ${Math.round(m.coverage * 100)}%）` : ''}。涵蓋率太低時，結果不採計。</p>
      <p>${cmp}</p>
      <p>單次結果只作為一筆紀錄，<b>需要連續好幾週偏離基準才會提醒</b>。</p>`;
    if (!m.ok && m.coverage != null && m.coverage < 0.3) $('#backstageText').innerHTML += '<p>⚠️ 偵測涵蓋率偏低，可能是光線不足或毛孩離鏡頭太遠。</p>';
    addPoints(20);
    $('#resultCard').scrollIntoView({ behavior: 'smooth' });
  }

  $('#addToBankBtn').addEventListener('click', () => {
    const m = state.lastResult; if (!m || !m.ok || state.ch !== 'hide') { toast(state.ch !== 'hide' ? '原型只示範藏零食挑戰的趨勢' : '這次沒有可存入的結果'); return; }
    const h = state.history;
    const last = new Date(h.dates[h.dates.length - 1]); last.setDate(last.getDate() + 7);
    h.dates.push(last.toISOString().slice(0, 10));
    h.latency.push(+m.arrival.toFixed(1));
    h.pacing.push(h.pacing[h.pacing.length - 1]);
    h.resp.push(h.resp[h.resp.length - 1]);
    store.set('history', h);
    toast('已存入腦力存摺'); go('bank');
  });

  // ── 可愛短影音（分析用原始畫面，分享版才加濾鏡；分享版不含任何健康資訊）──
  $('#clipBtn').addEventListener('click', async () => {
    const out = $('#clipOut');
    if (!window.MediaRecorder) { out.textContent = '這個瀏覽器不支援錄製短影音。'; return; }
    const W = 540, H = 960;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    const stream = c.captureStream(30);
    const mime = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)) || '';
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks = []; rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    out.innerHTML = '<p class="hint">剪輯中…</p>';
    const dur = Math.min(state.source.duration, 15);
    const src = document.createElement('canvas');
    const aspect = state.source.kind === 'video' ? video.videoWidth / video.videoHeight : 16 / 10;
    src.width = 640; src.height = Math.round(640 / aspect);
    const sx = src.getContext('2d');
    const name = $('#petName').textContent;

    const frame = t => {
      if (state.source.kind === 'video') sx.drawImage(video, 0, 0, src.width, src.height);
      else drawDemoScene(sx, src.width, src.height, t, { label: false });
      ctx.fillStyle = '#ffe1d1'; ctx.fillRect(0, 0, W, H);
      const vh = W / aspect, vy = (H - vh) / 2;
      ctx.save(); ctx.filter = 'saturate(1.35) brightness(1.08) sepia(0.12)';
      ctx.drawImage(src, 0, vy, W, vh); ctx.restore();
      ctx.fillStyle = '#3b2f2a'; ctx.textAlign = 'center';
      ctx.font = 'bold 40px sans-serif'; ctx.fillText(`${name}的${CH[state.ch].name}`, W / 2, vy - 60);
      ctx.font = '64px serif';
      ['🦴', '💛', '🐾', '✨'].forEach((e, i) => ctx.fillText(e, 70 + i * 133, vy + vh + 90 + 10 * Math.sin(t * 4 + i)));
      if (t > dur - 2.5) { ctx.font = 'bold 48px sans-serif'; ctx.fillStyle = '#ff8a5b'; ctx.fillText('挑戰成功！🎉', W / 2, H - 120); }
      ctx.font = '22px sans-serif'; ctx.fillStyle = '#8a7a70'; ctx.fillText(`#${CH[state.ch].name} #腦力存摺`, W / 2, H - 50);
    };

    rec.start();
    if (state.source.kind === 'video') {
      await seek(0); video.muted = true; await video.play();
      await new Promise(res => {
        const tick = () => { frame(video.currentTime); if (video.currentTime < dur && !video.ended) setTimeout(tick, 33); else { video.pause(); res(); } };
        tick();
      });
    } else {
      const t0 = performance.now();
      await new Promise(res => {
        const tick = () => { const t = (performance.now() - t0) / 1000; frame(Math.min(t, dur)); t < dur ? setTimeout(tick, 33) : res(); };
        tick();
      });
    }
    rec.stop();
    await new Promise(r => rec.onstop = r);
    const blob = new Blob(chunks, { type: rec.mimeType || 'video/webm' });
    const url = URL.createObjectURL(blob);
    const ext = (rec.mimeType || '').includes('mp4') ? 'mp4' : 'webm';
    out.innerHTML = `<video src="${url}" controls playsinline></video>
      <div class="row"><a class="btn primary" href="${url}" download="藏零食挑戰.${ext}">下載短影音</a></div>
      <p class="hint">分享版只有可愛畫面，不含任何健康分析。（原型輸出 ${ext.toUpperCase()}；正式版直接分享到 IG）</p>`;
  });

  // ── 睡眠呼吸測量：框出胸口 → 畫面起伏 → 每分鐘呼吸次數 ──
  const sv = $('#sleepVideo'), sc = $('#sleepCanvas'), sx2 = sc.getContext('2d');
  let roi = null, drag = null;
  async function loadSleep(src, cors) {
    if (cors) sv.crossOrigin = 'anonymous'; else sv.removeAttribute('crossorigin');
    sv.src = src;
    await new Promise((res, rej) => { sv.onloadeddata = res; sv.onerror = () => rej(new Error('影片無法讀取')); });
    sc.width = 640; sc.height = Math.round(640 * sv.videoHeight / sv.videoWidth);
    await new Promise(r => { sv.onseeked = r; sv.currentTime = Math.min(1, sv.duration / 2); });
    roi = null; drawSleep();
    ['#sleepStageWrap', '#sleepHint', '#sleepBtn'].forEach(s => $(s).hidden = false);
    $('#sleepOut').innerHTML = '';
  }
  function drawSleep() {
    sx2.drawImage(sv, 0, 0, sc.width, sc.height);
    const r = roi || drag;
    if (r) { sx2.strokeStyle = '#ffd400'; sx2.lineWidth = 3; sx2.strokeRect(r.x * sc.width, r.y * sc.height, r.w * sc.width, r.h * sc.height); }
  }
  const relPos = e => { const b = sc.getBoundingClientRect(); const p = e.touches ? e.touches[0] : e; return { x: Math.min(1, Math.max(0, (p.clientX - b.left) / b.width)), y: Math.min(1, Math.max(0, (p.clientY - b.top) / b.height)) }; };
  let dragStart = null;
  const onDown = e => { e.preventDefault(); dragStart = relPos(e); roi = null; };
  const onMove = e => { if (!dragStart) return; const p = relPos(e); drag = { x: Math.min(p.x, dragStart.x), y: Math.min(p.y, dragStart.y), w: Math.abs(p.x - dragStart.x), h: Math.abs(p.y - dragStart.y) }; drawSleep(); };
  const onUp = () => { if (drag && drag.w > 0.03 && drag.h > 0.03) roi = drag; drag = null; dragStart = null; drawSleep(); };
  sc.addEventListener('mousedown', onDown); sc.addEventListener('mousemove', onMove); window.addEventListener('mouseup', onUp);
  sc.addEventListener('touchstart', onDown, { passive: false }); sc.addEventListener('touchmove', onMove); sc.addEventListener('touchend', onUp);
  $('#sleepInput').addEventListener('change', e => { const f = e.target.files[0]; if (f) loadSleep(URL.createObjectURL(f), false).catch(err => toast(err.message)); });
  $('#sleepUrlBtn').addEventListener('click', () => { const u = $('#sleepUrl').value.trim(); if (u) loadSleep(u, true).catch(err => toast(err.message)); });

  // 供測試：直接設定框選範圍
  window.__setSleepRoi = r => { roi = r; drawSleep(); };

  $('#sleepBtn').addEventListener('click', async () => {
    if (!roi) { toast('請先在畫面上框出胸口或肚子'); return; }
    const btn = $('#sleepBtn'); btn.disabled = true;
    const prog = $('#sleepProg'), bar = prog.firstElementChild; prog.hidden = false;
    const fps = 10, dur = Math.min(sv.duration, 60);
    const gw = 64, gh = Math.max(16, Math.round(64 * (roi.h * sv.videoHeight) / (roi.w * sv.videoWidth)));
    const g = document.createElement('canvas'); g.width = gw; g.height = gh; const gx = g.getContext('2d', { willReadFrequently: true });
    const frames = [];
    try {
      for (let t = 0; t < dur - 0.05; t += 1 / fps) {
        await new Promise(r => { sv.onseeked = r; sv.currentTime = t; });
        gx.drawImage(sv, roi.x * sv.videoWidth, roi.y * sv.videoHeight, roi.w * sv.videoWidth, roi.h * sv.videoHeight, 0, 0, gw, gh);
        const d = gx.getImageData(0, 0, gw, gh).data, f = new Float32Array(gw * gh);
        for (let i = 0; i < f.length; i++) f[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
        frames.push(f);
        bar.style.width = (100 * t / dur) + '%';
      }
      const sig = M.chestSignals(frames, gw, gh);
      const px = M.pixelSignal(frames, gw, gh, fps);
      const cands = [
        { ...M.estimateRate(sig.bright, fps), src: '亮度變化', s: sig.bright },
        { ...M.estimateRate(sig.shift, fps), src: '垂直位移', s: sig.shift },
        { ...M.estimateRate(px, fps), src: '像素起伏', s: px },
      ];
      const best = cands.sort((x, y) => y.confidence - x.confidence)[0];
      window.__sleepResult = { cands: cands.map(c => ({ src: c.src, bpm: c.bpm, confidence: c.confidence })), seconds: dur };
      showSleep(best, dur);
    } catch (err) { toast('測量失敗：' + err.message); }
    finally { btn.disabled = false; bar.style.width = '100%'; }
  });

  function showSleep(r, dur) {
    const out = $('#sleepOut');
    if (!r.bpm || r.confidence < 0.5) {
      out.innerHTML = `<div class="alert warn">訊號不夠清楚（可信度 ${Math.round(r.confidence * 100)}%），無法判讀。請確認手機固定不動、毛孩在深睡、框選範圍是起伏最明顯的胸口或肚子。</div>`;
      return;
    }
    const bpm = Math.round(r.bpm), high = bpm > 30;
    const s = r.s, n = s.length, lo = Math.min(...s), hi = Math.max(...s), W = 440, H = 90;
    const pts = s.map((v, i) => `${(W * i / (n - 1)).toFixed(1)},${(H - 8 - (H - 16) * (v - lo) / (hi - lo || 1)).toFixed(1)}`).join(' ');
    out.innerHTML = `<div class="metrics" style="margin-top:10px"><div class="metric"><div class="v">${bpm} 次／分</div><div class="k">睡眠呼吸次數</div></div><div class="metric"><div class="v">${Math.round(r.confidence * 100)}%</div><div class="k">訊號可信度（${r.src}）</div></div></div>
      <div class="wave"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="胸口起伏訊號"><polyline fill="none" stroke="#ff8a5b" stroke-width="1.5" points="${pts}"/></svg></div>
      <div class="alert ${high ? 'warn' : 'ok'}">${high ? '高於每分鐘 30 次。若連續幾天都偏高，請聯絡獸醫（可能是心臟問題的早期徵兆）。' : '在睡眠時的正常範圍（每分鐘 15–30 次）內。'}</div>
      <p class="hint">分析了 ${Math.round(dur)} 秒影片。建議同時自己數 30 秒的呼吸次數 × 2 對照，累積幾次後就能確認準不準。</p>`;
  }

  // ── 腦力存摺：圖表 ──
  function chart(el, dates, values, o) {
    const W = 440, H = 190, L = 36, R = 10, T = 12, B = 26;
    const all = values.concat(o.band || [], o.limit != null ? [o.limit] : []);
    let lo = Math.min(...all), hi = Math.max(...all); const pad = (hi - lo) * 0.12 || 1; lo = Math.max(0, lo - pad); hi += pad;
    const x = i => L + (W - L - R) * i / (values.length - 1);
    const y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${o.label}">`;
    if (o.band) s += `<rect x="${L}" y="${y(o.band[1])}" width="${W - L - R}" height="${y(o.band[0]) - y(o.band[1])}" fill="var(--band)"/>`;
    if (o.median != null) s += `<line x1="${L}" x2="${W - R}" y1="${y(o.median)}" y2="${y(o.median)}" stroke="#c9b8aa" stroke-dasharray="4 4"/>`;
    if (o.limit != null) s += `<line x1="${L}" x2="${W - R}" y1="${y(o.limit)}" y2="${y(o.limit)}" stroke="var(--bad)" stroke-dasharray="5 3"/><text x="${W - R}" y="${y(o.limit) - 4}" font-size="11" text-anchor="end" fill="var(--bad)">${o.limit}（異常門檻）</text>`;
    if (o.alertIdx != null) s += `<rect x="${x(o.alertIdx)}" y="${T}" width="${W - R - x(o.alertIdx)}" height="${H - T - B}" fill="#fff1d6" opacity=".7"/><text x="${x(o.alertIdx) + 4}" y="${T + 12}" font-size="11" fill="#b07a12">持續偏離</text>`;
    [lo, (lo + hi) / 2, hi].forEach(v => { s += `<text x="${L - 6}" y="${y(v) + 4}" font-size="11" text-anchor="end" fill="#8a7a70">${v.toFixed(o.dec ?? 1)}</text>`; });
    [0, Math.floor((values.length - 1) / 2), values.length - 1].forEach(i => { s += `<text x="${x(i)}" y="${H - 6}" font-size="11" text-anchor="middle" fill="#8a7a70">${dates[i].slice(5)}</text>`; });
    s += `<polyline fill="none" stroke="#ff8a5b" stroke-width="2.5" points="${values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}"/>`;
    values.forEach((v, i) => { s += `<circle cx="${x(i)}" cy="${y(v)}" r="2.6" fill="${o.alertIdx != null && i >= o.alertIdx ? '#e7a325' : '#ff8a5b'}"/>`; });
    el.innerHTML = s + '</svg>';
  }

  function analyzeHistory() {
    const h = state.history;
    return {
      latency: M.baselineDrift(h.latency),
      pacing: M.baselineDrift(h.pacing),
      resp: M.baselineDrift(h.resp),
      respAbs: M.absoluteThreshold(h.resp, 30),
    };
  }

  function renderBank() {
    const h = state.history, a = analyzeHistory();
    chart($('#chartLatency'), h.dates, h.latency, { label: '找到零食的時間', band: a.latency.band, median: a.latency.median, alertIdx: a.latency.alertIdx });
    chart($('#chartPacing'), h.dates, h.pacing, { label: '夜間踱步次數', band: a.pacing.band, median: a.pacing.median, alertIdx: a.pacing.alertIdx });
    chart($('#chartResp'), h.dates, h.resp, { label: '睡眠呼吸次數', limit: 30, median: a.resp.median, alertIdx: a.respAbs, dec: 0 });
    const flags = [];
    if (a.latency.alertIdx != null) flags.push(`找零食的時間從 ${h.dates[a.latency.alertIdx]} 起持續變慢（近 4 週平均 ${a.latency.recentMean.toFixed(1)} 秒，基準 ${a.latency.median.toFixed(1)} 秒）`);
    if (a.pacing.alertIdx != null) flags.push(`夜間踱步從 ${h.dates[a.pacing.alertIdx]} 起持續增加（近 4 週平均 ${a.pacing.recentMean.toFixed(1)} 次，基準 ${a.pacing.median.toFixed(1)} 次）`);
    if (a.respAbs != null) flags.push(`睡眠呼吸次數從 ${h.dates[a.respAbs]} 起持續高於每分鐘 30 次，請盡快聯絡獸醫`);
    $('#alertBox').innerHTML = flags.length
      ? `<div class="alert warn"><b>腦力存摺發現持續性的變化</b><ul>${flags.map(f => `<li>${f}</li>`).join('')}</ul>這不是診斷，但值得多留意。<div class="row"><button class="btn primary" id="toQuiz">和我聊聊最近的狀況（2 分鐘）</button></div></div>`
      : `<div class="alert ok">目前各項指標都在牠自己的平常範圍內 👍</div>`;
    const tq = $('#toQuiz'); if (tq) tq.onclick = () => go('quiz');
  }

  // ── 腦力小聊聊（對話式問卷）──
  function startQuiz() {
    const chat = $('#chat'), choices = $('#choices');
    chat.innerHTML = ''; choices.innerHTML = '';
    const name = $('#petName').textContent;
    const answers = [];
    const bot = t => { const b = document.createElement('div'); b.className = 'bubble bot'; b.textContent = t; chat.appendChild(b); };
    const me = t => { const b = document.createElement('div'); b.className = 'bubble me'; b.textContent = t; chat.appendChild(b); };
    bot(`嗨！想跟你聊聊${name}最近一個月的狀況，大約 13 題。照實際情況選就好，沒有對錯 🐾`);
    const ask = i => {
      if (i >= M.QUIZ.length) return finish();
      bot(`${i + 1}/${M.QUIZ.length}　${name}最近有沒有：${M.QUIZ[i].q}`);
      choices.innerHTML = '';
      M.FREQ.forEach((f, v) => {
        const b = document.createElement('button'); b.className = 'btn'; b.textContent = f;
        b.onclick = () => { me(f); answers[i] = v; ask(i + 1); b.scrollIntoView({ block: 'nearest' }); };
        choices.appendChild(b);
      });
    };
    const finish = () => {
      choices.innerHTML = '';
      const r = M.scoreQuiz(answers);
      state.quiz = { answers, ...r, date: new Date().toISOString().slice(0, 10) }; store.set('quiz', state.quiz);
      bot(`謝謝你！總分 ${r.total} / ${r.max}。${r.tierText}。`);
      bot('我已經把這次的回答和腦力存摺的趨勢整理成一份獸醫報告。（原型使用自行撰寫的題目與示範門檻；正式版改用 Smith & Mills 2025 的飼主篩檢量表，CC BY 4.0 開放授權）');
      const b = document.createElement('button'); b.className = 'btn primary'; b.textContent = '查看獸醫報告';
      b.onclick = () => go('report'); choices.appendChild(b);
      addPoints(10);
    };
    ask(0);
  }

  // ── 獸醫報告 ──
  function renderReport() {
    const h = state.history, a = analyzeHistory(), q = state.quiz;
    const name = $('#petName').textContent;
    const row = (k, base, recent, unit, alertIdx, better = 'low') => {
      const pct = (recent - base) / base * 100;
      const pill = alertIdx != null ? '<span class="pill warn">持續偏離</span>' : '<span class="pill ok">平常範圍</span>';
      return `<tr><td>${k}</td><td>${base.toFixed(1)} ${unit}</td><td>${recent.toFixed(1)} ${unit}</td><td>${pct >= 0 ? '+' : ''}${pct.toFixed(0)}%</td><td>${pill}${alertIdx != null ? `<br><small>自 ${h.dates[alertIdx]}</small>` : ''}</td></tr>`;
    };
    const quizHtml = q
      ? `<p>填答日期 ${q.date}，總分 <b>${q.total} / ${q.max}</b> <span class="pill ${q.tier}">${{ ok: '低', warn: '中', bad: '高' }[q.tier]}</span></p>
         <table><tr><th>構面</th><th>分數</th></tr>${Object.entries(q.byDomain).map(([d, v]) => `<tr><td>${d}</td><td>${v}</td></tr>`).join('')}</table>`
      : '<p class="hint">尚未填寫腦力小聊聊。</p>';
    $('#report').innerHTML = `
      <h1 style="margin-top:0">腦力存摺｜獸醫參考報告</h1>
      <p class="hint">產生日期 ${new Date().toISOString().slice(0, 10)}　資料期間 ${h.dates[0]} ～ ${h.dates[h.dates.length - 1]}（${h.dates.length} 週）</p>
      <p><b>${name}</b>　12 歲・米克斯・已結紮（示範資料）</p>
      <h2>一、行為指標趨勢（和牠自己的基準相比）</h2>
      <table><tr><th>指標</th><th>基準（前 8 週）</th><th>近 4 週</th><th>變化</th><th>狀態</th></tr>
        ${row('找到零食的時間', a.latency.median, a.latency.recentMean, '秒', a.latency.alertIdx)}
        ${row('夜間踱步次數', a.pacing.median, a.pacing.recentMean, '次／晚', a.pacing.alertIdx)}
        ${row('睡眠呼吸次數', a.resp.median, a.resp.recentMean, '次／分', a.respAbs)}
      </table>
      <p class="hint">「持續偏離」：個體基準（中位數 ± 2 個穩健標準差）之外，經平滑後連續 3 週以上。睡眠呼吸次數使用絕對門檻（持續 > 30 次／分）。</p>
      <h2>二、飼主問卷（DISHAA 構面）</h2>
      ${quizHtml}
      <h2>三、建議獸醫評估與排除</h2>
      <p>以下狀況的症狀可能與認知功能障礙相似：<b>關節炎或疼痛、聽力或視力退化、甲狀腺問題、腎臟疾病、高血壓</b>。</p>
      <h2>四、附件</h2>
      <p class="hint">正式版附上代表性影片片段（例：三月與九月的傍晚踱步對比）與夜間活動時間分布。</p>
      <p class="hint" style="margin-top:14px">本報告由飼主提供的影片與紀錄自動整理，僅供獸醫參考，<b>不構成診斷</b>。</p>`;
  }
})();
