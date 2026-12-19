// 腦力存摺：真實影片流程的畫面（挑戰分析、睡眠呼吸、回憶冊、自動精華、臨床報告）
// 這裡存下來的東西永遠屬於「我的資料」：就算正在看示範資料，影片、點數、肉球也是記在使用者自己那一份。
(window.__bbExt = window.__bbExt || []).push(function (bb) {
  'use strict';
  const R = window.BBReal, M = window.BrainModel, $ = s => document.querySelector(s), S = () => bb.S(), U = () => bb.U();
  const esc = bb.esc, UNVER = bb.UNVER;
  // 通用模型常把狗認成貓、貓認成熊：畫面上不印模型的類別，一律寫使用者自己的毛孩（狗／貓）；靠畫面變化補上的影格寫「動態追蹤」
  const boxLabel = b => (b.src === 'motion' || b.src === 'hold' ? '動態追蹤' : `${bb.kindZh()} ${b.score}`);
  const f1 = M.f1, SAVE_FAIL = bb.SAVE_FAIL;
  let items = [], samples = [], norms = null;
  let live = null;      // 目前流程用到的 <video> 等物件
  let runTok = 0;       // 每次分析一個編號；編號過期的結果一律丟掉
  let reeling = null;   // 進行中的自動剪輯
  // IndexedDB 的寫入、刪除一律走這兩個：失敗時提示，不讓錯誤往外丟
  // 影片庫（IndexedDB）有變動時通知其他分頁重新讀取
  const tell = () => bb.tell(1);
  const put = async o => { try { await R.put(o); tell(); return true; } catch (e) { console.warn('put', e); bb.toast(SAVE_FAIL); return false; } };
  const del = async id => { try { await R.del(id); tell(); return true; } catch (e) { console.warn('del', e); bb.toast('刪除失敗，請再試一次'); return false; } };
  // 讀出來的紀錄先整理過：缺欄位或壞掉的那幾筆不能讓回憶冊、存摺、報告整頁壞掉
  // 每個存下來的數字都要是有限、而且在合理範圍內的數；不是的話變成 null（畫面寫「—」），不讓 NaN、Infinity、負數出現在存摺、圖表和報告
  const rng = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
  const KINDS = ['clip', 'breath', 'reel', 'note', 'photo', 'moment'];
  const tidy = i => { if (!i || typeof i !== 'object' || typeof i.id !== 'string' || !KINDS.includes(i.kind)) return null;
    // 時間：只收有限的數字、或解析得出日期的字串；2020 年以前（例如 null 變成的 1970）一律當成壞掉的紀錄
    const at = typeof i.at === 'number' || typeof i.at === 'string' ? new Date(i.at) : null, yr = at && Number.isFinite(+at) ? at.getFullYear() : 0;
    if (yr < 2020 || yr > new Date().getFullYear() + 1) return null; // 1970、1e300、2100 年這類一律丟掉
    i.at = at.toISOString(); // 統一成 ISO 字串：所有地方的先後順序都照時間排
    if (i.thumb != null && typeof i.thumb !== 'string') i.thumb = '';
    ['caption', 'dateLabel', 'credit', 'sticker'].forEach(k => { if (i[k] != null && typeof i[k] !== 'string') i[k] = ''; });
    if (i.kind === 'clip') { const o = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : null); i.q = o(i.q) || { bad: null, pct: 0, warn: [] }; i.q.pct = Math.round(rng(+i.q.pct, 0, 100) || 0); if (!Array.isArray(i.q.warn)) i.q.warn = []; if (i.q.bad != null && typeof i.q.bad !== 'string') i.q.bad = 'out';
      i.m = o(i.m) || { ok: false }; i.a = o(i.a) || {}; if (!Array.isArray(i.track)) i.track = []; if (!Array.isArray(i.marks)) i.marks = []; if (!M.CHALLENGES[i.ch]) i.ch = 'hide';
      const m = i.m; ['latency', 'arrival', 'stay', 'pauseTime'].forEach(k => { if (m[k] != null) m[k] = rng(m[k], 0, 120); });
      if (m.efficiency != null) m.efficiency = rng(m.efficiency, 0, 1); if (m.coverage != null) m.coverage = rng(m.coverage, 0, 1);
      m.pauses = Math.round(rng(m.pauses, 0, 999) || 0); m.samples = Math.round(rng(m.samples, 0, 1e6) || 0); m.ok = m.ok === true && m.arrival != null;
      i.release = rng(i.release, 0, 3600) || 0; i.track = i.track.filter(p => p && [p.t, p.x, p.y].every(Number.isFinite)); i.marks = i.marks.filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.y)); }
    if (i.kind === 'moment' && !R.srcOf(i)) return null;
    if (i.kind === 'breath') { i.bpm = rng(i.bpm, 5, 120); if (i.bpm == null) return null; if (i.confidence != null) i.confidence = rng(i.confidence, 0, 1); if (i.seconds != null) i.seconds = rng(i.seconds, 0, 3600); }
    if (i.kind === 'photo' && !(typeof i.thumb === 'string' && i.thumb)) return null;
    if (i.kind === 'reel' && !R.srcOf(i)) return null; // 沒有可以播放的檔案的精華：不列出來（不然回憶分頁會整頁壞掉）
    if (i.kind === 'reel') { const num = v => (Number.isFinite(+v) && +v > 0 ? +v : 0); i.title = typeof i.title === 'string' && i.title ? i.title : '精華短影音'; i.clips = Math.round(num(i.clips)); i.dur = Math.round(num(i.dur)); }
    if (i.kind === 'note') { if (typeof i.text !== 'string' || !i.text.trim()) return null; }
    return i; };
  const reload = async () => { try { items = (await R.all()).map(tidy).filter(Boolean).sort((a, b) => (a.at < b.at ? 1 : -1)); } catch (e) { console.warn('all', e); items = []; } };
  const refresh = async keep => { await reload(); bb.render(keep !== false); };
  // 範例清單：連不上時記下來（選影片的畫面會說明），下次打開選單再試一次
  let samplesNet = false;
  const loadSamples = () => fetch('videos/manifest.json').then(r => (r.ok ? r.json() : [])).then(j => { samples = Array.isArray(j) ? j : []; samplesNet = false; }).catch(() => { samplesNet = true; });
  loadSamples();
  fetch('data/norms.json').then(r => (r.ok ? r.json() : null)).then(j => { norms = j; }).catch(() => {});
  reload().then(() => {
    const u = U();
    if (u.migrate) { u.stamps = items.filter(i => i.kind === 'clip').length; u.donated = Math.floor(u.stamps / M.STAMP_N); u.reelN = items.filter(i => i.kind === 'reel').length; delete u.migrate; bb.save(true); }
    bb.render(true);
  });
  const clips = () => items.filter(i => i.kind === 'clip');
  const dl = d => { const x = new Date(d); return `${x.getMonth() + 1}/${x.getDate()}`; };
  const CH = k => M.CHALLENGES[k] || M.CHALLENGES.hide;
  const CHN = k => CH(k).chip;
  bb.items = () => items;
  const sig = () => items.map(i => i.id + (i.reeled ? '*' : '')).join('|');
  bb.reload = async () => { const before = sig(); await reload(); return sig() !== before; }; // 回傳：影片庫是不是被別的分頁改過
  // 精華的說明：缺片段數或秒數的舊紀錄就不寫那一段（不會出現 undefined）
  const reelMeta = r => [dl(r.at), r.clips ? `${r.clips} 個片段` : '', r.dur ? `${r.dur} 秒` : ''].filter(Boolean).join('・');

  // 離開真實影片流程（返回、切換分頁、切換示範資料或毛孩種類）：中止分析、放掉影片
  const FLOW = new Set(['rmark', 'rrun', 'rres', 'rview', 'rsleep', 'rmoment']);
  let openTok = 0, opening = false; // 正在開啟的影片；編號過期就不會再跳出畫面
  function drop() { runTok++; if (live && live.v) { try { live.v.pause(); } catch (e) { /* 忽略 */ } } live = null; }
  bb.sync = o => {
    if (live && !(o && FLOW.has(o.type))) drop();
    if (opening && !(o && o.type === 'rload')) { openTok++; opening = false; } // 影片還在載入時使用者離開了：載好也不要跳出來
    if (reeling && !(o && o.type === 'reeling')) reeling.gone = true;
  };
  bb.ov.rload = () => `<div class="ov"><button class="back" data-act="rquit">‹ 返回</button><div class="center" style="margin-top:70px">${bb.face(110, 'wink')}<div class="ovt" style="margin-top:8px" id="rloading">載入影片中…</div><div class="sub">影片只在這支裝置上讀取，不會上傳</div></div></div>`;

  // ── 選影片來源 ──
  function pickSheet(kind) {
    const sp = U().pet.kind, zh = k => (k === 'cat' ? '貓咪' : '狗狗');
    const sleep = kind === 'sleep';
    if (samplesNet) { loadSamples().then(() => { if (!samplesNet && samples.length && $('#netnote')) pickSheet(kind); }); }
    const netNote = samplesNet ? '<div class="sub" id="netnote" style="margin:6px 0 8px">網路連不上，範例影片的清單還沒下載過。你還是可以用自己的影片。</div>' : '';
    // 睡覺影片：不到 BTH.minSec 秒的範例一定量不出來，不列在這裡；合成加速片只作測試，不能存進健康紀錄
    const list = samples.filter(s => (sleep ? s.scenario === 'D' && (s.duration_s || 0) >= R.BTH.minSec : s.scenario !== 'D'));
    const same = list.filter(s => s.species === sp), other = list.filter(s => s.species !== sp);
    const row = s => `<div class="sitem" data-act="rsample:${kind}:${esc(s.file)}"><img src="videos/${esc(s.thumb)}" alt=""><div><b>${s.synthetic ? '<span class="pill w">合成／改速測試</span> ' : ''}${s.hard_zh ? `<span class="pill w">${esc(s.hard_zh)}</span> ` : ''}${esc(s.notes_zh || s.title)}</b><small>${s.duration_s ? Math.round(s.duration_s) + ' 秒・' : ''}${esc(s.author || '')}・${esc(s.license || '')}</small></div></div>`;
    if (sleep) { const best = 'sleep_test_36.mp4', ord = list.slice().sort((a, b) => (b.file === best) - (a.file === best));
      return bb.sheet(`<div class="h">選一支睡覺影片</div>
        <label class="btn"><input type="file" accept="video/*" hidden data-file="sleep">🎥 拍攝，或從相簿選影片</label>
        <div class="sub" style="margin:4px 0 8px">影片只在這支裝置上分析，不會上傳。手機固定不動、從側面拍、建議錄滿 60 秒、至少 30 秒；一次胸腹起伏是一口呼吸。</div>
        ${ord.length ? `<div class="sec" style="margin-top:4px">或用公開授權的範例影片</div>
          <div class="bub" id="sleepnote" style="margin-bottom:8px;font-size:12px">公開的睡覺影片大多不符合拍攝條件（手機固定、側面、60 秒最佳），量不出數字是正常的：App 寧可不給數字。<b style="display:inline;font-size:12px">真正的測試是你自己拍的影片。</b></div>
          <div class="slist">${ord.map(row).join('')}</div>` : ''}
        ${netNote}<button class="btn ghost sm" data-act="closeSheet">取消</button>`); }
    bb.sheet(`<div class="h">${kind === 'sleep' ? '選一支睡覺影片' : '選一支影片來分析'}</div>
      <label class="btn"><input type="file" accept="video/*" hidden data-file="${kind}">🎥 拍攝，或從相簿選影片</label>
      <div class="sub" style="margin:4px 0 8px">影片只在這支裝置上分析，不會上傳。${kind === 'sleep' ? '' : `超過 ${R.TH.maxSec} 秒的影片只會分析前 ${R.TH.maxSec} 秒。`}</div>
      ${list.length ? `<div class="sec" style="margin-top:4px">或用公開授權的範例影片</div><div class="slist">
        ${same.length ? `<div class="sdiv">${zh(sp)}的影片</div>${same.map(row).join('')}` : ''}
        ${other.length ? `<div class="sdiv">其他毛孩（${zh(sp === 'cat' ? 'dog' : 'cat')}）的影片</div>${other.map(row).join('')}` : ''}</div>` : ''}
      ${netNote}<button class="btn ghost sm" data-act="closeSheet">取消</button>`);
  }
  // 開始載入一支影片：先換成「載入影片中…」的畫面。回傳這次的編號；載好時編號已經過期（使用者離開了）就什麼都不做
  function loading() { bb.closeSheet(); const tok = ++openTok; bb.setOv({ type: 'rload' }); opening = true; return tok; }
  async function begin(kind, src, meta) {
    const ch = S().ch, tok = loading();
    try {
      const v = await R.openVideo(src.url);
      if (tok !== openTok) return;
      opening = false;
      if (!(v.duration > 0) || !v.videoWidth) throw new Error('這支影片無法讀取，請換一支（建議 MP4）');
      drop();
      live = { kind, v, src, meta: meta || null, marks: [], prefilled: false, release: 0, hat: 0, ai: true, ch };
      const gt = meta && meta.ground_truth;
      if (kind === 'ch') {
        if (gt && gt.target_xy) { live.marks = [{ x: gt.target_xy[0], y: gt.target_xy[1] }]; live.prefilled = true; }
        if (gt && gt.start_s != null) live.release = Math.max(0, +(gt.start_s - 0.4).toFixed(1));
        bb.setOv({ type: 'rmark' });
      } else if (kind === 'moment') { live.trendId = meta.trendId; live.caption = ''; bb.setOv({ type: 'rmoment' });
      } else { live.roi = gt && gt.roi ? { ...gt.roi } : null; bb.setOv({ type: 'rsleep' }); }
    } catch (e) { if (tok !== openTok) return; opening = false; bb.setOv(null); bb.toast(e.message || '這支影片無法讀取'); }
  }
  document.addEventListener('change', e => {
    const k = e.target && e.target.dataset && e.target.dataset.file; if (!k) return;
    const f = e.target.files && e.target.files[0]; if (!f) return;
    if (k === 'photo') { addPhoto(f).catch(() => bb.toast(SAVE_FAIL)); return; }
    if (k.startsWith('trend:')) { const id = k.slice(6); if (!window.BBTrends.trends.some(t => t.id === id && t.id !== 'sleep' && t.species.includes(U().pet.kind))) return; if (f.size > 150 * 1024 * 1024) return bb.toast('影片請小於 150 MB'); begin('moment', { url: URL.createObjectURL(f), blob: f }, { trendId: id }); return; }
    if (k !== 'ch' && k !== 'sleep') return;
    begin(k === 'sleep' ? 'sleep' : 'ch', { url: URL.createObjectURL(f), blob: f });
  });

  // 把活的 <video> 放回畫面（畫面重繪時不重新載入影片）
  function mount(sel, controls) { const slot = $(sel); if (!slot || !live) return; live.v.controls = !!controls; live.v.className = 'rvid'; slot.prepend(live.v); }
  function drawMarks() { const w = $('#rwrap'); if (!w || !live) return; w.querySelectorAll('.mk').forEach(e => e.remove()); live.marks.forEach((m, i) => w.insertAdjacentHTML('beforeend', `<span class="mk m${i}" style="left:${m.x * 100}%;top:${m.y * 100}%">${i ? '空' : '🎯'}</span>`)); }
  // 標記提示：畫面上寫的就是下一次點擊會發生的事
  function markHint() {
    const mk = CH(live.ch).marks, n = live.marks.length;
    if (live.prefilled) return `已帶入範例影片的參考位置（🎯 ${mk[0]}）。點一下畫面，會改成你點的位置${mk[1] ? `；之後再點一下可標出${mk[1]}（可略過）` : ''}`;
    if (!n) return `還沒標記。點一下：${mk[0]}`;
    if (n < mk.length) return `已標記${mk[0]}。再點一下可標出${mk[n]}（可略過）`;
    return '已標記完成。再點一下會清掉，從' + mk[0] + '重新標記';
  }

  // ── 全螢幕流程 ──
  bb.ov.rmark = () => {
    const c = CH(live.ch), full = live.v.duration, long = full > R.TH.maxSec + 0.5;
    return `<div class="ov"><button class="back" data-act="rback">‹ 返回</button><span class="tag lt">真實影片分析</span><div class="ovt">${c.emoji} ${c.name}</div>
      ${c.note ? `<div class="sub" style="margin-bottom:10px">手機要先架好（或請家人拿），讓毛孩和「${c.marks[0]}」都在畫面裡。${c.note}</div>` : ''}
      <div class="rwrap" id="rwrap"></div>
      ${long ? `<div class="bub" style="margin-bottom:13px">這支影片長 ${Math.round(full)} 秒，只會分析前 ${R.TH.maxSec} 秒。</div>` : ''}
      <div class="card"><div class="step"><b>1</b><span>${c.release}<br><input type="range" id="rrel" min="0" max="${Math.max(0.1, Math.min(full, R.TH.maxSec) - 0.5).toFixed(1)}" step="0.1" value="${live.release}" style="width:100%"><small id="rrelt">第 ${live.release.toFixed(1)} 秒</small></span></div>
        <div class="step"><b>2</b><span>在畫面上點一下：${c.marks[0]}${c.marks[1] ? `；再點一下：${c.marks[1]}（可略過）` : ''}<br><small id="rmk">${markHint()}</small></span></div></div>
      <button class="btn" data-act="rgo">🤖 開始分析</button>
      <div class="sub center">在這支裝置上用開源偵測模型逐格分析，影片不會上傳</div></div>`;
  };
  bb.after.rmark = () => {
    mount('#rwrap'); drawMarks(); live.v.pause(); live.v.loop = false; R.seek(live.v, live.release);
    $('#rrel').addEventListener('input', e => { if (!live) return; live.release = +e.target.value; $('#rrelt').textContent = `第 ${live.release.toFixed(1)} 秒`; live.v.currentTime = live.release; });
    $('#rwrap').addEventListener('click', e => { if (!live) return; const b = live.v.getBoundingClientRect(), max = CH(live.ch).marks.length; if (!b.width || !b.height) return;
      const p = { x: Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), y: Math.min(1, Math.max(0, (e.clientY - b.top) / b.height)) };
      // 範例影片帶入的參考位置：第一次點擊就換成使用者點的位置；標滿之後再點＝重新標記
      if (live.prefilled || live.marks.length >= max) { live.marks = []; live.prefilled = false; }
      live.marks.push(p); drawMarks(); $('#rmk').textContent = markHint(); });
  };
  bb.ov.rrun = () => `<div class="ov"><div class="ovt">AI 正在看影片…</div><div class="sub" style="margin-bottom:10px">${R.modelName()}・每秒取 5 格</div>
    <canvas id="rcv" class="rcv"></canvas><div class="card"><div class="prog"><i id="rpg"></i></div><div class="sub" id="rst">載入偵測模型…</div></div>
    <button class="btn ghost sm" data-act="rcancel">取消</button></div>`;
  // 一支影片同時只會有一個分析在跑：畫面重繪時不會再開一個
  bb.after.rrun = () => { const my = live; if (!my || my.running) return; my.running = true; analyzeRun(my, ++runTok); };
  async function analyzeRun(my, tok) {
    const stale = () => tok !== runTok || live !== my, v = my.v; let seen = 0;
    try {
      v.pause(); v.loop = false;
      const t0 = performance.now();
      const a = await R.analyze(v, { base: 'lite_mobilenet_v2', abort: stale, onProgress: (p, s) => {
        const cv = $('#rcv'); if (stale() || !cv) return; const c = cv.getContext('2d'), h = Math.round(480 * v.videoHeight / v.videoWidth);
        if (cv.width !== 480 || cv.height !== h) { cv.width = 480; cv.height = h; }
        c.drawImage(v, 0, 0, cv.width, cv.height); if (s.box) { seen++; c.strokeStyle = '#19c37d'; c.lineWidth = 3; c.strokeRect((s.box.x - s.box.w / 2) * cv.width, (s.box.y - s.box.h / 2) * cv.height, s.box.w * cv.width, s.box.h * cv.height); }
        const pg = $('#rpg'), st = $('#rst'); if (pg) pg.style.width = Math.min(100, p * 100) + '%'; if (st) st.textContent = `第 ${s.n + 1} 格・${s.box ? `偵測到${bb.kindZh()} ${s.box.score}` : '這一格沒有偵測到'}・已追蹤 ${seen} 格`; } });
      if (stale()) return;
      a.elapsed = +((performance.now() - t0) / 1000).toFixed(1);
      const tg = my.marks[0] || { x: -9, y: -9 }, nm = U().pet.name;
      const m = R.metrics(a, my.release, tg, my.ch === 'hide' ? my.marks[1] : null), q = R.judge(a, m, my.release, nm, my.ch);
      const thumb = await R.thumb(v, Math.max(0, Math.min(a.dur - 0.1, my.release + (m.arrival || 1))));
      if (stale()) return; // 這段期間使用者已經離開：不要把結果畫面叫出來
      Object.assign(my, { a, m, q, thumb, running: false, caption: q.bad ? q.cap : M.caption(my.ch, m) });
      bb.setOv({ type: 'rres' });
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      if (stale()) return;
      my.running = false; bb.toast(e && e.message === R.MODEL_FAIL ? e.message : '分析失敗：' + (e && e.message ? e.message : '請換一支影片'), 5000); bb.setOv({ type: 'rmark' });
    }
  }
  const HATS = ['', '好棒！', '太可愛', '哎呀！'];
  const ALREADY = '今天這個挑戰已經蓋過肉球了，影片照樣收進回憶冊';
  function resultHTML(o, saved) {
    const a = o.a, m = o.m, q = o.q, nm = bb.pname(), c = CH(o.ch), TH = R.TH;
    const warn = (q.warn || []).filter(w => !(q.bad === 'shake' && /晃動/.test(w))); // 已經因為晃動不計入時，不再重複同一句
    const hint = c.hint ? Object.keys(c.hint).map(k => `${c.labels[k]}＝${c.hint[k]}`).join('；') : '';
    return `<div class="rwrap" id="rwrap"><canvas id="rov" class="rov"></canvas></div>
      <div class="stkrow"><button class="aibtn ${o.ai ? 'on' : ''}" data-act="rai">🤖 AI 視角</button></div>
      ${saved || q.bad === 'short' ? '' : `<div class="stkrow" id="rstk"><span>貼紙</span>${HATS.map((h, i) => `<button class="txt ${(o.hat || 0) === i ? 'on' : ''}" data-act="rhat:${i}">${h || '🚫'}</button>`).join('')}</div>`}
      ${q.bad ? `<div class="bub" style="margin-bottom:13px"><b>這次未計入存摺：${esc(q.title || M.rejectLabel(q.bad))}</b>${esc(q.why || '')}${(q.tips || []).map(t => `<div style="margin-top:5px;padding-left:1em;text-indent:-1em">・${esc(t)}</div>`).join('')}</div>` : ''}
      ${warn.length ? `<div class="bub" style="margin-bottom:13px">${warn.map(w => '⚠️ ' + esc(w)).join('<br>')}</div>` : ''}
      ${q.bad ? '' : `${M.keyValue(o.ch, m) == null ? `<div class="bub good" style="margin-bottom:13px"><b>有參與，但這次${c.key === 'latency' ? '量不到反應時間' : M.MISS + '目標'}</b>會留下一筆參與紀錄，不會產生時間數值，也不會影響趨勢。</div>` : ''}
        <div class="grid">${M.metricCells(o.ch, m).map(x => `<div class="m"><b>${x[0]}</b><span>${x[1]}</span></div>`).join('')}</div>${hint ? `<div class="sub" style="margin:-6px 0 13px">${hint}</div>` : ''}`}
      ${![a.n, a.brightness, a.shake, a.multi].every(Number.isFinite) ? `<div class="card" id="noqual"><div class="h">影片品質</div><div class="sub">這筆紀錄沒有留下品質量測的數字（可能是舊版存的）。</div></div>` : `<div class="card"><div class="h">影片品質（實際量測）</div>
        <div class="li"><span>追蹤到${nm}的畫面</span><b class="${q.pct >= TH.coverage * 100 ? 'ok' : 'up'}">${q.pct}%</b></div>
        <div class="li"><span>畫面亮度（0–255）</span><b class="${a.brightness >= TH.dark ? 'ok' : 'up'}">${a.brightness}</b></div>
        <div class="li"><span>鏡頭晃動</span><b class="${a.shake <= TH.shake ? 'ok' : 'up'}">${a.shake <= TH.shake ? '穩定' : '有晃動'}（${a.shake}）</b></div>
        <div class="li"><span>同時出現兩隻以上</span><b class="${a.multi <= TH.multi ? 'ok' : 'up'}">${Math.round(a.multi * 100)}% 的畫面</b></div>
        <div class="sub" style="margin-top:6px">${esc(a.model)}・分析 ${a.n} 格（${f1(a.dur)} 秒）${a.elapsed ? `・花了 ${a.elapsed} 秒` : ''}${a.msPerFrame ? `・每格約 ${a.msPerFrame} 毫秒` : ''}</div></div>`}`;
  }
  bb.ov.rres = () => {
    const q = live.q, short = q.bad === 'short', demo = bb.mode() === 'demo', due = bb.clipDue(live.ch), top = !q.bad && bb.clipTop(live.ch);
    return `<div class="ov"><button class="back" data-act="rleave">‹ 返回</button>${resultHTML(live)}
      ${short ? `<button class="btn" data-act="rswap">🎥 換一支影片</button>` : `<div class="card"><div class="h">幫這支影片寫一句話</div><input class="field" id="rcap" maxlength="14" value="${esc(live.caption)}" style="margin:0"><div class="sub" style="margin-top:6px">會顯示在回憶冊和自動剪輯的短影音裡</div></div>
      <button class="btn" data-act="rsave">${q.bad ? '💛 只存進回憶冊（花絮）' : '📒 存入存摺和回憶冊'}${due ? `　🦴 +${q.bad ? 10 : 20}` : top ? '　🦴 補 +10' : ''}</button>
      ${q.bad === 'atgoal' ? '<button class="btn ghost sm" data-act="rremark" id="rremark">📍 重新標記（調整放開時間或零食位置）</button>' : ''}<button class="btn ghost sm" data-act="rswap">🎥 換一支影片</button>
      <div class="sub center" id="rsavenote" style="margin-top:8px">${due ? '存下後蓋一個肉球（每個挑戰每天第一支）。' : top ? '今天這個挑戰的第一支是花絮（+10）；這支有效，存下後補 +10（不再蓋肉球）。' : `${ALREADY}。`}${demo ? '會存進<b>你自己的</b>回憶冊與存摺，不是示範資料。' : ''}</div>`}
      ${live.meta ? `<div class="sub center">範例影片：${esc(live.meta.author || '')}，${esc(live.meta.license || '')}</div>` : ''}</div>`;
  };
  function overlayLoop(o) {
    mount('#rwrap', true); const v = live.v, cv = $('#rov'); if (!cv) return; const c = cv.getContext('2d');
    v.loop = true; v.currentTime = Math.max(0, (o.release || 0) - 0.3); v.play().catch(() => {});
    bb.every(() => {
      if (!document.body.contains(cv)) return; const w = v.clientWidth, h = v.clientHeight; if (!w) return;
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } c.clearRect(0, 0, w, h); if (!o.ai) { if (o.hat) sticker(c, w, HATS[o.hat]); return; } // 貼紙在兩種視角都畫（AI 視角時畫在最上層）
      const tr = o.a.track, t = v.currentTime, past = tr.filter(p => p.t <= t && p.t >= (o.release || 0));
      c.strokeStyle = '#ff7a3d'; c.lineWidth = 3; c.lineJoin = 'round'; c.beginPath(); past.forEach((p, i) => (i ? c.lineTo(p.x * w, p.y * h) : c.moveTo(p.x * w, p.y * h))); c.stroke();
      const b = R.boxAt(tr, t); if (b) { c.strokeStyle = '#19c37d'; c.lineWidth = 2.5; c.strokeRect((b.x - b.w / 2) * w, (b.y - b.h / 2) * h, b.w * w, b.h * h); c.fillStyle = '#19c37d'; c.font = '700 11px ui-monospace,monospace'; const lb = boxLabel(b); const tw = c.measureText(lb).width + 8, by = (b.y - b.h / 2) * h, lx = Math.max(0, Math.min(w - tw, (b.x - b.w / 2) * w - 1)), ly = by - 15 < 0 ? Math.max(0, by) : by - 15; /* 框貼到畫面上緣時，標籤改畫在框內 */ c.fillRect(lx, ly, tw, 15); c.fillStyle = '#fff'; c.fillText(lb, lx + 4, ly + 11); }
      (o.marks || []).forEach((m, i) => { c.strokeStyle = i ? '#fff' : '#FFD977'; c.lineWidth = 3; c.beginPath(); c.arc(m.x * w, m.y * h, 13, 0, 7); c.stroke(); });
      if (o.hat) sticker(c, w, HATS[o.hat]);
    }, 80);
  }
  function sticker(c, w, txt) { c.save(); c.translate(w - 58, 30); c.rotate(0.12); c.font = '900 14px "Yuanti TC",sans-serif'; const tw = c.measureText(txt).width + 18; c.fillStyle = '#FFD977'; c.strokeStyle = '#4A3426'; c.lineWidth = 2.5; c.beginPath(); c.roundRect(-tw / 2, -13, tw, 26, 10); c.fill(); c.stroke(); c.fillStyle = '#4A3426'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, 0, 1); c.restore(); }
  bb.after.rres = () => overlayLoop(live);

  // 已存影片的檢視
  bb.ov.rview = o => { const it = items.find(i => i.id === o.id); if (!it || !live) return `<div class="ov"><button class="back" data-act="rquit">‹ 返回</button><div class="sub">找不到這支影片</div></div>`;
    return `<div class="ov"><button class="back" data-act="rquit">‹ 返回</button><span class="tag lt">${dl(it.at)}・${CHN(it.ch)}</span><div class="ovt">${esc(it.caption || '')}</div>${resultHTML(live, true)}
      ${it.credit ? `<div class="sub center">範例影片：${esc(it.credit)}</div>` : ''}<button class="btn ghost sm" data-act="rdel:${esc(it.id)}">從回憶冊刪除</button></div>`; };
  bb.after.rview = () => { if (live && live.a) overlayLoop(live); };

  // 娛樂趨勢影片：只進回憶與精華，不送入行為指標／個體基準。
  bb.ov.rmoment = () => {
    const t = window.BBTrends.trends.find(t => t.id === live.trendId), it = live.saved;
    return `<div class="ov"><button class="back" data-act="rquit">‹ 返回</button><span class="tag lt">${it ? '我的回憶' : '可愛紀錄・不評健康'}</span><div class="ovt">${esc(t ? t.title : '毛孩的日常')}</div><div id="rmoment-video"></div><p class="sub">這支影片不計算反應時間或失智風險，只收進回憶冊與精華。</p>${it ? `<div class="h" style="margin-top:12px">${esc(it.caption || '')}</div><button class="btn" data-act="momentShare:${esc(it.id)}">分享這支影片</button><button class="btn ghost sm" data-act="rdel:${esc(it.id)}">從回憶冊刪除</button>` : '<label for="moment-cap" class="sub">幫這個瞬間寫一句話</label><input class="field" id="moment-cap" maxlength="24" placeholder="今天也被你可愛到"><button class="btn" data-act="momentSave">存進回憶冊</button><div class="trend-status" role="status" id="moment-status"></div>'}</div>`;
  };
  bb.after.rmoment = () => { mount('#rmoment-video', true); if (live) live.v.classList.add('trend-video'); };

  // 睡眠呼吸（真實影片）
  bb.ov.rsleep = () => `<div class="ov"><button class="back" data-act="rquit">‹ 返回</button><span class="tag lt">${live.meta && live.meta.synthetic ? '合成／改速測試・不存健康紀錄' : '真實影片分析'}</span><div class="ovt">😴 睡眠呼吸</div>
    <div class="sub" style="margin-bottom:10px">在畫面上拖曳，框出胸口或肚子起伏最明顯的地方。這個量測方法的<b>${UNVER}</b>，數字只供參考。</div>
    <div class="rwrap" id="rwrap" style="touch-action:none"><div id="rroi" class="rroi" hidden></div></div>
    <details class="roi-controls"><summary>用鍵盤調整量測範圍</summary><p class="sub">用方向鍵調整滑桿，把框對準胸腹；也可直接在影片上拖曳。</p>${[['x','左側',0,95],['y','上方',0,95],['w','寬度',5,100],['h','高度',5,100]].map(([k,l,min,max]) => `<label>${l}<input type="range" data-roi="${k}" min="${min}" max="${max}" value="${Math.round((live.roi || {x:.2,y:.25,w:.6,h:.5})[k]*100)}"><output data-roi-out="${k}">${Math.round((live.roi || {x:.2,y:.25,w:.6,h:.5})[k]*100)}%</output></label>`).join('')}<button class="btn ghost sm" data-act="rroiApply">套用上方量測框</button></details>
    <div id="rsout"><button class="btn" data-act="rbreath">開始量測</button></div>
    ${live.meta ? `<div class="sub center">範例影片：${esc(live.meta.author || '')}，${esc(live.meta.license || '')}</div>` : ''}</div>`;
  bb.after.rsleep = () => {
    mount('#rwrap'); const w = $('#rwrap'), box = $('#rroi'); w.style.maxWidth = (340 * live.v.videoWidth / live.v.videoHeight + 6) + 'px'; w.style.marginInline = 'auto'; live.v.pause(); R.seek(live.v, Math.min(1, live.v.duration / 2));
    const show = r => { if (!r) { box.hidden = true; return; } box.hidden = false; box.style.cssText = `left:${r.x * 100}%;top:${r.y * 100}%;width:${r.w * 100}%;height:${r.h * 100}%`; };
    show(live.roi); let st = null;
    const controls = () => { if (!live || !live.roi) return; document.querySelectorAll('[data-roi]').forEach(e => { e.value = Math.round(live.roi[e.dataset.roi] * 100); const o = document.querySelector('[data-roi-out="' + e.dataset.roi + '"]'); if (o) o.textContent = e.value + '%'; }); };
    document.querySelectorAll('[data-roi]').forEach(input => input.addEventListener('input', () => {
      if (!live || live.measuring) return; const r = { x: .2, y: .25, w: .6, h: .5 };
      document.querySelectorAll('[data-roi]').forEach(e => { r[e.dataset.roi] = +e.value / 100; });
      r.x = Math.min(r.x, 1 - r.w); r.y = Math.min(r.y, 1 - r.h); live.roi = r; show(r); controls();
    }));
    const pos = e => { const b = live.v.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), y: Math.min(1, Math.max(0, (e.clientY - b.top) / b.height)) }; };
    w.addEventListener('pointerdown', e => { if (!live || live.measuring) return; st = pos(e); live.roi = null; try { w.setPointerCapture(e.pointerId); } catch (x) { /* 忽略 */ } });
    w.addEventListener('pointermove', e => { if (!st || !live) return; const p = pos(e); show({ x: Math.min(p.x, st.x), y: Math.min(p.y, st.y), w: Math.abs(p.x - st.x), h: Math.abs(p.y - st.y) }); live.drag = { x: Math.min(p.x, st.x), y: Math.min(p.y, st.y), w: Math.abs(p.x - st.x), h: Math.abs(p.y - st.y) }; });
    w.addEventListener('pointerup', () => { if (!live) return; if (live.drag && live.drag.w > 0.04 && live.drag.h > 0.04) live.roi = live.drag; st = null; live.drag = null; show(live.roi); controls(); });
  };

  // ── 回憶冊 ──
  function vAlbum() {
    const u = U(), nm = bb.pname(), cl = clips(), moments = items.filter(i => i.kind === 'moment'), reels = items.filter(i => i.kind === 'reel'), due = R.reelDue(items), shown = items.filter(i => i.kind !== 'reel' && i.kind !== 'breath');
    const first = items.length ? Math.min(...items.map(i => +new Date(i.at))) : null, days = first == null ? 0 : Math.max(1, Math.ceil((Date.now() - first) / 86400000));
    const ms = [];
    if (cl.length >= 1) ms.push('🎬 第一支挑戰影片'); if (cl.filter(c => !c.q.bad).length >= 3) ms.push('🏅 三次有效紀錄'); /* 里程碑自己的門檻，和自動剪輯的 REEL_N 無關 */ if (reels.length) ms.push('🎞 第一支精華'); if (items.some(i => i.kind === 'note')) ms.push('✍️ 第一篇日記'); if (new Set(cl.map(c => c.ch)).size >= 3) ms.push('🧩 玩過三種挑戰');
    const groups = {}; shown.forEach(i => { const d = new Date(i.at), k = `${d.getFullYear()} 年 ${d.getMonth() + 1} 月`; (groups[k] = groups[k] || []).push(i); });
    const cell = i => i.kind === 'note' ? `<div class="anote" data-act="ndel:${esc(i.id)}"><small>${dl(i.at)}</small>${esc(i.text)}</div>`
      : `<div class="ath" data-act="${i.kind === 'clip' ? 'rview' : i.kind === 'moment' ? 'momentView' : 'pview'}:${esc(i.id)}"><img src="${esc(i.thumb)}" alt=""><span>${dl(i.at)}${i.kind === 'clip' ? '・' + CHN(i.ch) : i.kind === 'moment' ? '・可愛紀錄' : ''}</span>${i.kind === 'clip' && i.q.bad ? '<em>花絮</em>' : ''}</div>`;
    return `${bb.hd()}
    <div class="hero"><span class="tag">回憶冊</span><h3>${nm}的每一天</h3><p>${cl.length + moments.length} 支影片・${reels.length} 支精華・${items.filter(i => i.kind === 'photo').length} 張照片<br>${days ? `一起記錄了 ${days} 天` : '還沒有紀錄，從第一支影片開始吧'}</p><div class="masc">${bb.face(92, 'wink')}</div></div>
    ${bb.mode() === 'demo' ? `<div class="sub" style="margin:-4px 4px 12px">回憶冊裡永遠是你自己存下來的影片、照片和日記，不含示範資料。</div>` : ''}
    <div class="card"><div class="h">🎞 自動精華短影音</div>
      <div class="sub" id="reelrule">${due.due ? `有 ${due.clips.length} 支新影片可以剪成短影音了，按下面的按鈕開始${autoOK() ? '；下次點開「回憶」分頁時也會自動開始' : '（今天的自動剪輯已經跑過或被取消，不會再自動開始）'}。`
        : due.clips.length ? `再存 ${due.need} 支影片，存下的那一刻就會自動剪成短影音；沒湊滿的話，${Math.max(1, due.days)} 天後再存任何一支影片、或點開「回憶」分頁時，也會自動剪（分頁那一種一天最多一次）。`
          : `每存滿 ${M.REEL_N} 支影片，就會自動剪成一支短影音；影片放了 ${M.REEL_DAYS} 天還沒湊滿，之後再存任何一支影片、或點開「回憶」分頁時，也會自動剪（分頁那一種一天最多一次）。App 會挑出精彩片段、裁成直式、配上音樂。`}</div>
      <div class="paws fix" style="margin:8px 0">${Array.from({ length: M.REEL_N }, (_, i) => `<span class="${i < Math.min(M.REEL_N, due.clips.length) ? '' : 'off'}">${bb.paw(18)}</span>`).join('')}<span class="gift">🎞</span></div>
      <div class="sub">配樂風格</div><div class="chips" style="margin:6px 0 10px">${Object.keys(R.MOODS).map(k => `<div class="chip ${(u.mood || 'happy') === k ? 'on' : ''}" style="padding:8px 0" data-act="mood:${k}">${R.MOODS[k].name}</div>`).join('')}</div>
      <button class="btn ${due.clips.length ? '' : 'ghost'}" ${due.clips.length ? '' : 'disabled'} data-act="reel">${due.due ? '現在就剪' : '不等了，現在就剪'}</button></div>
    ${reels.filter((r, i) => i === 0 || r.id === openReel).map(reelCard).join('')}
    ${reels.length > 1 ? `<div class="card" id="oldreels"><div class="h">之前的精華</div>${reels.slice(1).map(r => `<div class="li" data-act="reelOpen:${esc(r.id)}"><span>🎞 ${esc(r.title)}<small>${reelMeta(r)}</small></span><span class="go">${r.id === openReel ? '收起' : '展開'}</span></div>`).join('')}</div>` : ''}
    ${ms.length ? `<div class="sec">里程碑</div><div class="card" style="display:flex;flex-wrap:wrap;gap:6px">${ms.map(m => `<span class="pill">${m}</span>`).join('')}</div>` : ''}
    <div class="two" style="margin-bottom:13px"><button class="btn sm ghost" style="margin:0" data-act="note">✍️ 寫一句話</button><label class="btn sm ghost" style="margin:0;text-align:center"><input type="file" accept="image/*" hidden data-file="photo">📷 加照片</label></div>
    ${Object.keys(groups).length ? Object.keys(groups).map(k => `<div class="sec">${k}</div><div class="agrid">${groups[k].map(cell).join('')}</div>`).join('')
      : `<div class="saybox">${bb.face(60, 'happy')}<div class="bub good"><b>這裡還是空的</b>去「挑戰」拍第一支影片吧！就算拍壞了，也會留在這裡變成花絮。</div></div>`}`;
  }
  // 精華短影音：只展開最新的一支；之前的收成一列，點了才展開
  let openReel = null;
  const reelCard = r => `<div class="card reel"><div class="h">${esc(r.title)}</div><div class="sub">${reelMeta(r)}${R.MOODS[r.mood] ? `・${R.MOODS[r.mood].name}配樂` : ''}</div>
      <video class="reelv" controls playsinline preload="metadata" poster="${esc(r.thumb)}" src="${esc(R.srcOf(r))}"></video>
      <div class="two"><button class="btn sm" style="margin:0" data-act="rshare:${esc(r.id)}">分享到社群</button><button class="btn sm ghost" style="margin:0" data-act="rdel:${esc(r.id)}">刪除</button></div></div>`;
  async function addPhoto(f) {
    let url = null;
    try {
      url = URL.createObjectURL(f);
      const img = new Image(); await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('decode')); img.src = url; });
      if (!img.naturalWidth) throw new Error('decode');
      const c = document.createElement('canvas'), w = Math.min(900, img.naturalWidth); c.width = w; c.height = Math.max(1, Math.round(w * img.naturalHeight / img.naturalWidth)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const thumb = c.toDataURL('image/jpeg', 0.8);
      if (!(await put({ id: R.uid(), kind: 'photo', at: new Date().toISOString(), thumb }))) return;
      const due = !bb.doneMine('photo'), got = bb.earnMineDaily('photo', 5, '新增照片'); bb.toast(got ? '已加入回憶冊 📷 +5' : due ? bb.PART_FAIL : '已加入回憶冊 📷'); await refresh();
    } catch (e) { bb.toast(e && e.message === 'decode' ? '這張照片無法讀取，請換一張' : SAVE_FAIL); }
    finally { if (url) URL.revokeObjectURL(url); }
  }
  // 自動剪輯的規則（畫面上的說明都照這裡寫）：
  //   1. 存下影片的那一刻，沒剪過的影片滿 REEL_N 支（或最舊的一支已經放了 REEL_DAYS 天）就自動剪；
  //   2. 點開「回憶」分頁時，符合同樣條件也自動剪，一天最多一次；
  //   3. 使用者今天取消過自動剪輯，當天就不再自動開始（按鈕隨時可以手動剪）。
  const autoOK = () => !bb.claimed(U().daily.reelStop) && !bb.claimed(U().daily.reelOpen);
  const flag = k => { U().daily[k] = bb.today(); bb.save(true); };
  // auto：false＝使用者自己按的；'count'／'days'＝自動開始的原因。note：剛存好的那支影片的確認訊息（存檔觸發時）
  async function makeReel(auto, note) {
    if (reeling) return false;
    const due = R.reelDue(items), use = due.clips.slice().sort((a, b) => (a.at < b.at ? -1 : 1)).slice(-6); if (!use.length) return false;
    const u = U(), n = (u.reelN || 0) + 1, title = `${u.pet.name}的第 ${n} 支精華`, my = reeling = { gone: false, auto, note };
    bb.setOv({ type: 'reeling', auto, note });
    try {
      const out = await R.makeReel({ clips: use, mood: u.mood || 'happy', title, subtitle: dl(use[0].at) === dl(use[use.length - 1].at) ? dl(use[0].at) : `${dl(use[0].at)} – ${dl(use[use.length - 1].at)}`, endTitle: '下次見！', endSub: '#腦力存摺挑戰', faceSVG: bb.face(200, 'happy'), seed: n * 7, abort: () => my.gone,
        onProgress: p => { const e = $('#reelpg'); if (e) e.style.width = Math.min(100, p * 100) + '%'; } });
      if (my.gone) { reeling = null; return 'aborted'; }
      if (!(await put({ id: R.uid(), kind: 'reel', at: new Date().toISOString(), title, blob: out.blob, thumb: out.thumb, dur: out.dur, clips: out.clips, mood: out.mood, ext: out.ext, clipIds: use.map(k => k.id) }))) { reeling = null; bb.setOv(null); return false; }
      u.reelN = n; // 編號只增不減：刪掉舊的精華，新的也不會撞名
      for (const k of use) { k.reeled = true; await put(k); }
      const due = !bb.doneMine('reel'), got = bb.earnMineDaily('reel', 10, '精華短影音'); u.tab = 'album'; bb.save(true); reeling = null; openReel = null; bb.setOv(null); await refresh(false); if (!got && due) bb.toast(bb.PART_FAIL, 5000); else bb.toast((note ? note + '；' : '') + (got ? '精華短影音剪好了 🎞 +10' : '精華短影音剪好了 🎞'), note ? 4200 : 0); // 每天計點一次，刪掉重剪不會重複拿；note＝觸發這次剪輯的那支影片的存檔確認
      return true;
    } catch (e) {
      const quiet = (e && e.name === 'AbortError') || my.gone; reeling = null;
      if (!quiet) { bb.setOv(null); bb.toast((note ? note + '；' : '') + '剪輯失敗：' + (e && e.message ? e.message : '請再試一次'), note ? 4200 : 0); }
      return quiet ? 'aborted' : false;
    }
  }
  bb.ov.reeling = o => `<div class="ov"><div class="center" style="margin-top:70px">${bb.face(120, 'wink')}<div class="ovt" style="margin-top:8px">${o.auto === 'days' ? `影片放了 ${M.REEL_DAYS} 天，自動剪輯中…` : o.auto ? `集滿 ${M.REEL_N} 支了，自動剪輯中…` : '正在剪輯…'}</div></div>
    ${o.note ? `<div class="bub good" id="reelnote" style="margin-top:14px"><b>剛剛那支影片存好了</b>${esc(o.note)}</div>` : ''}
    <div class="card" style="margin-top:18px"><div class="prog"><i id="reelpg"></i></div><div class="sub">挑出每支影片裡動得最多的幾秒 → 依毛孩位置裁成直式 → 對拍剪接 → 合成配樂</div></div>
    <div class="sub center">影片是即時錄製的，請停留在這個畫面</div>
    <button class="btn ghost sm" data-act="reelCancel">取消剪輯</button><div class="sub center" style="margin-top:6px">取消不會留下半支精華，也不計精華的點數${o.note ? '；剛剛存好的影片不受影響' : ''}。之後可以在回憶冊重新剪。</div></div>`;
  bb.ov.pview = o => { const it = items.find(i => i.id === o.id); return `<div class="ov"><button class="back" data-act="close">‹ 返回</button>${it ? `<img src="${esc(it.thumb)}" style="width:100%;border-radius:18px;border:2.5px solid #4A3426"><div class="sub center" style="margin:10px 0">${dl(it.at)}</div><button class="btn ghost sm" data-act="rdel:${esc(it.id)}">刪除</button>` : '<div class="sub">找不到這張照片</div>'}</div>`; };

  // ── 臨床報告（給獸醫）──
  function vReport() {
    const a = bb.A(), s = S(), u = U(), nm = bb.pname(), cat = u.pet.kind === 'cat', mine = a.mine, demo = !mine, C = M.CHALLENGES;
    const cl = clips().filter(c => !(c.q && c.q.bad));
    const qz = s.quiz && s.quiz.ans.length === M.QUIZ.length ? M.scoreQuiz(s.quiz.ans) : null, mx = bb.quizMax();
    const qAt = qz && s.quiz.at ? `${bb.md(bb.dkey(s.quiz.at))} 填寫` : '';
    const dom = d => (qz ? `${qz.byDomain[d] ?? 0} / ${mx[d]}` : `未填<br><small>滿分 ${mx[d]}</small>`);
    // 狀態、第四節的列、要不要看獸醫，全部來自 bb.insight（和存摺同一份）
    const I = bb.insight(a), met = k => a.mets.find(m => m.k === k), needsVet = I.needsVet;
    const pill = m => (!m ? '' : m.state === 'alert' ? ` <span class="pill w" data-st="alert">${m.k === 'resp' ? '持續偏高' : '持續偏離'}</span>` : m.state === 'watch' ? ' <span class="pill u" data-st="watch">留意中</span>' : m.k === 'resp' ? '<span data-st="normal"></span>' : ' <span class="pill" data-st="normal">平常範圍</span>')
      + (m && m.state === 'alert' ? `<br><small>${m.alertS.replace(m.name, '')}</small>` : m && m.watchS ? `<br><small>${m.watchS.replace(m.name, '').replace(/^：/, '')}</small>` : '') + (m && m.histS ? `<br><small class="rephist">${m.histS.replace(m.name, '')}</small>` : '');
    const none = '<span class="nc">尚無紀錄</span>', ownerOnly = '<span class="nc">沒有客觀量測，只有飼主回報</span>';
    const realBy = k => cl.filter(c => c.ch === k);
    const tagD = demo ? '<small>（示範資料）</small>' : '';
    // 一組數字怎麼寫：只有 1 筆就寫那一筆（不說中位數）；2 筆以上寫中位數，一律一位小數
    const medT = (v, unit, one) => (v.length === 1 ? `1 ${one}：${unit === '次' ? M.cnt(v[0]) : f1(v[0])} ${unit}` : `${v.length} ${one}的中位數 ${f1(M.median(v))} ${unit}`);
    // 示範資料：模擬存入的加碼挑戰也列在那個挑戰的那一列
    const dep = k => { if (!demo) return ''; const e = bb.D().extra.filter(x => x && x.ch === k && !x.invalid && !x.last && typeof x.v === 'number');
      return e.length ? `<br><span class="repdep">示範存入・${C[k].labels[C[k].key]}：${medT(e.map(x => x.v), '秒', '次')}</span>${tagD}` : ''; };
    // 每個挑戰一列：寫它的關鍵指標（和結果畫面同一個標籤），量不到的那幾支明講。
    // 原則：第四節會拿來提出建議的數字，一定也出現在這一節的那一列
    const keyRow = k => { const c = C[k], r = realBy(k), lab = `${c.chip}・${c.labels[c.key]}`, missT = c.key === 'arrival' ? M.MISS : '無法判定';
      const v = r.map(x => M.keyValue(k, x.m)).filter(x => typeof x === 'number'), miss = r.length - v.length;
      return { v, n: r.length, miss, txt: !r.length ? `${lab}：${none}` : `${lab}：${v.length ? medT(v, '秒', '支') : missT}<small>（真實影片 ${r.length} 支${miss ? `，${missT} ${miss} 支` : ''}）</small>` }; };
    const nameR = keyRow('name'), slowN = nameR.v.filter(x => x > M.NAME_SLOW).length;
    const nameTxt = nameR.txt + (nameR.v.length ? `<br><span id="repname">${I.nameEnough ? `${slowN} / ${nameR.v.length} 支超過 ${M.NAME_SLOW} 秒（示範門檻；最長 ${f1(Math.max(...nameR.v))} 秒）` : `只有 ${nameR.v.length} 支，還不足以判斷（至少 ${bb.NAME_MIN} 支；示範門檻 ${M.NAME_SLOW} 秒）`}</span>${I.slowName ? ` <span class="pill w">中位數超過 ${M.NAME_SLOW} 秒</span>` : ''}` : '') + dep('name');
    const detR = keyRow('detour'), detP = realBy('detour').map(c => c.m.pauses).filter(x => typeof x === 'number');
    const detTxt = detR.txt + (detP.length ? `<br>${C.detour.labels.pauses}：${medT(detP, '次', '支')}` : '') + dep('detour');
    // 基準（前 8 次的中位數）與最近 4 次的平均都寫一位小數並標明是中位數／平均；最新一次是單一觀察（次數寫整數）
    // 狀態是 normal 時只寫最新一次；最近 4 次的平均只有落在平常範圍裡才一起寫（剛結束一段偏離時，平均還很高，不能和「平常範圍」擺在一起）
    const ch = (d, cntUnit) => { if (!d) return '—'; const b = f1(d.median), r = f1(d.recentMean), z = cntUnit ? M.cnt(d.last) : f1(d.last);
      if (d.state === 'normal') return `基準中位數 ${b}，最新一次 ${z}${d.recentMean <= d.band[1] ? `（近 ${M.RECENT_N} 次平均 ${r}）` : ''}`;
      return `基準中位數 ${b} → 近 ${M.RECENT_N} 次平均 ${r}（最新一次 ${z}）`; };
    // 睡眠呼吸：一天一個值；「持續」＝連續 3 天
    const mr = met('resp'), nd = a.resp.length, lastN = Math.min(M.RECENT_N, nd), respLast = nd ? a.resp[nd - 1] : null, respAvg = lastN ? a.resp.slice(-lastN).reduce((x, y) => x + y, 0) / lastN : null;
    const rU = a.respU, rUn = rU === '天' ? '個量測日' : rU, respAvgT = nd === 1 ? `最近 1 ${rUn}每分鐘 ${respLast} 次` : `最新一${rU}每分鐘 ${respLast} 次，最近 ${lastN} ${rUn}平均 ${f1(respAvg)} 次`;
    const respTxt = nd ? `睡眠呼吸：${respAvgT}<small>（${demo ? '示範資料・' : ''}${UNVER}）</small><span id="represp">${pill(mr)}</span>` : `睡眠呼吸：${none}`;
    const hideLab = `${C.hide.chip}・${C.hide.labels.arrival}`, hideMiss = a.miss.length ? `，${M.MISS} ${a.miss.length} 支` : '';
    const hideTxt0 = mine
      ? (a.dl ? `${hideLab}（秒）：${ch(a.dl)}<small>（${a.lat.length} 次有效${hideMiss}）</small>${pill(met('lat'))}` : a.lat.length ? `${hideLab}：${medT(a.lat, '秒', '支')}<small>（${a.lat.length} 次有效${hideMiss}，基準建立中）</small>` : a.n ? `${hideLab}：${a.miss.length ? M.MISS : '沒有有效紀錄'}<small>（真實影片 ${a.n} 支）</small>` : `${hideLab}：${none}`)
      : `${hideLab}（秒）：${ch(a.dl)}${tagD}${pill(met('lat'))}<br>你的${keyRow('hide').txt}`;
    const hideTxt = hideTxt0 + (mine && met('completion') ? `<br><span id="repcompletion">${pill(met('completion'))}</span>` : '');
    const rows = [
      ['D 定向與空間', detTxt, dom('迷失方向')],
      ['I 社交互動', nameTxt, dom('社交互動')],
      ['S 睡眠與夜間', (mine ? '夜間踱步：<span class="nc">需要連接寵物攝影機，尚未開放</span>' : `夜間踱步（次／晚）：${ch(a.dp, true)}${tagD}${pill(met('pac'))}`) + '<br>' + respTxt, dom('睡眠週期')],
      ['H 居家習慣', ownerOnly, dom('居家習慣')],
      ['A 活動量', `${keyRow('toy').txt}${dep('toy')}<br><span id="reppart">參與度：請假 ${a.rests} 次・沒興趣 ${a.nopet} 次${demo ? `（${a.n} 週）${tagD}` : ''}</span>`, dom('活動量')],
      ['A 焦慮', ownerOnly, dom('焦慮')],
      ['L 學習與記憶', hideTxt, dom('學習記憶')],
    ];
    const qWarn = I.qWarn, qT = qz ? qz.tierName : '', ddx = I.ddx;
    const NK = ['memory_delay_threshold', 'detour_correct', 'gait_speed_off_leash', 'ccdr_item_pacing_weekly', 'ccdr_item_stuck_any'];
    const nm_ = !cat && norms && norms.measures && norms.measures.length ? norms : null, srcs = new Set();
    const band = nm_ ? NK.map(k => nm_.measures.find(x => x.key === k)).filter(Boolean).map(me => {
      const b = me.bands.find(x => u.pet.age >= x.age_min && (x.age_max == null || u.pet.age < x.age_max)) || (u.pet.age < me.bands[0].age_min ? null : me.bands[me.bands.length - 1]); if (!b) return '';
      srcs.add(me.source); const rng = `${b.age_min}${b.age_max == null ? ' 歲以上' : '–' + b.age_max + ' 歲'}，n=${b.n}`;
      const v = me.kind === 'prevalence' || /盛行率/.test(me.unit || '') ? `${f1(b.mean)}%<small>的狗有這個情況</small>` : `${f1(b.p50)}${(u0 => (u0 === '%' ? '%' : ' ' + esc(u0)))((me.unit || '').split(' ')[0])}<small>中位數（P25–P75：${f1(b.p25)}–${f1(b.p75)}）</small>`;
      return `<div class="li"><span>${esc(me.label_zh)}<small>${rng}</small></span><b style="text-align:right">${v}</b></div>`; }).join('') : '';
    // 資料來源與樣本所在地：只列這一頁實際用到的來源，從 norms.json 的 citation（作者 (年份). 題目. 期刊）整理出來
    const srcOf = k => { const x = nm_.source[k] || {}, c = String(x.citation || ''), mm = c.match(/^(.*?)\s*\((\d{4})\)\.\s*(.*)$/); if (!mm) return { txt: esc(c || k), where: x.where_zh || '' };
      const au = mm[1].split(',').map(t => t.trim()).filter(Boolean), rest = mm[3].split(/\.\s+/).map(t => t.trim()).filter(Boolean), jr = rest.length > 1 ? rest[1].replace(/\.$/, '') : '';
      return { txt: `${esc(au[0])}${au.length > 1 ? ' 等' : ''}（${mm[2]}）${jr ? '，' + esc(jr) : ''}（${esc(x.license || '授權未標示')}）`, where: x.where_zh || '' }; };
    const srcL = [...srcs].map(srcOf), cite = srcL.map(x => x.txt).join('；'), where = [...new Set(srcL.map(x => x.where).filter(Boolean))].join('；');
    const empty = mine && !items.some(i => i.kind === 'clip' || i.kind === 'breath') && !qz;
    const sent = l => l.filter(Boolean).map(t => t + '。').join('');
    const alertT = sent(I.alert.map(m => m.alertS)), watchT = sent(I.watch.map(m => m.watchS)), histT = sent(I.hist.map(m => m.histS));
    const otherT = sent(ddx.filter(d => /^(叫名字|飼主問卷)/.test(d[0])).map(d => d[0]));
    const qTxt = qz ? `小聊聊問卷 ${qz.total} / ${qz.max} 分（${qT}）：${qz.advice}。` : '';
    const building = `影片的基準還在建立（${a.lat.length} / ${M.BASE_N} 次有效紀錄）。`;
    const bubble = empty ? '還沒有紀錄。存下第一支挑戰影片、或填一次小聊聊，這份報告就會開始有內容。'
      : needsVet ? `${alertT}${otherT}${watchT}${I.restNormal && a.ready ? '其他有基準的指標都在平常範圍。' : ''}${a.ready ? '' : building}${qWarn && !I.qVet ? qTxt : ''}建議帶下面這份報告去看獸醫。`
        : I.watch.length ? `${watchT}${histT}${a.ready ? '' : building}先繼續紀錄，下次再看看。${qz ? qTxt : ''}`
          : !a.ready ? `還在建立基準（${a.lat.length} / ${M.BASE_N} 次有效紀錄）。下面的報告會隨著紀錄變完整。${qz ? qTxt : ''}`
            : `${histT}${histT ? '目前' : ''}每一項都在平常範圍，繼續每週一起玩就好。${qz ? qTxt : ''}`;
    const period = demo ? `${bb.ymd(a.dates[0])} ～ ${bb.ymd(a.dates[a.n - 1])}（${a.n} 週）・居家環境・飼主手機與攝影機紀錄` : a.first ? `${bb.ymd(bb.dkey(a.first))} ～ ${bb.ymd(bb.dkey(Date.now()))}（第 ${a.weekNo} 週）・居家環境・飼主手機影片` : '尚無紀錄';
    const base = a.mets.filter(m => m.k !== 'resp'), baseAl = base.filter(m => m.state === 'alert'), baseW = base.filter(m => m.state === 'watch'), baseH = base.filter(m => m.histS);
    const dTag = `（${demo ? '示範資料；' : ''}${UNVER}）`;
    const findings = (a.ready ? sent(baseAl.map(m => `${m.alertS}（${Number.isFinite(m.d.changePct) ? `${m.d.changePct >= 0 ? '+' : ''}${Math.round(m.d.changePct * 100)}%；` : ''}前者是前 ${M.BASE_N} 次的中位數，後者是最近 ${M.RECENT_N} 次的平均）`)) + sent(baseW.map(m => m.watchS)) + sent(baseH.map(m => m.histS))
        + (baseAl.length || baseW.length ? '' : `${baseH.length ? '目前' : ''}有基準的指標均在個體基準範圍內，無持續偏離。`) : `個體基準尚未建立（有效的藏零食紀錄 ${a.lat.length} / ${M.BASE_N} 次）。` + sent(baseW.filter(m => m.k === 'completion').map(m => m.watchS)))
      + (nd ? (mr.state === 'alert' ? `${mr.alertS.replace(`（${UNVER}）`, '')}${dTag}。` : mr.state === 'watch' ? `${mr.watchS}${dTag}。` : `睡眠呼吸：${respAvgT}，未連續高於 ${M.BREATH_LIMIT} 次${dTag}。${mr.histS ? mr.histS + '。' : ''}`) : '尚無睡眠呼吸紀錄。')
      + (I.slowName ? ddx.find(d => /^叫名字/.test(d[0]))[0] + '。' : '')
      + (I.qVet ? `飼主問卷 ${qz.total} / ${qz.max} 分（${qT}；自編題目、示範門檻）：${qz.advice}。` : qWarn ? `<span id="repqwarn">問卷顯示有一些變化，建議下次看診時和獸醫討論（飼主問卷 ${qz.total} / ${qz.max} 分；自編題目、示範門檻）。</span>` : '');
    const hmm = needsVet;
    return `${bb.hd()}
    <div class="saybox">${bb.face(60, hmm ? 'hmm' : I.watch.length ? 'smile' : 'happy')}<div class="bub ${hmm || I.watch.length ? '' : 'good'}" id="repbub"><b>${nm}的目前摘要</b>${bubble}</div></div>
    <div class="card" id="vetrep"><span class="tag lt">給獸醫的觀察報告</span>${demo ? ' <span class="tag demo" id="repdemo">示範資料</span>' : ''}
      <div class="h">${nm}・${cat ? '貓' : '犬'}${u.pet.breed ? '・' + esc(u.pet.breed) : ''}・${u.pet.age} 歲</div>
      <div class="sub">觀察期間 ${period}${demo ? '・<b>以下為模擬的示範資料，不是真實病例</b>' : ''}</div>
      <div class="h" style="margin-top:12px">一、主要發現</div>
      <div class="sub">${findings}</div>
      <div class="h" style="margin-top:12px">二、依行為面向整理（DISHAA＋學習記憶）</div>
      <table class="dis" id="reptable"><tr><th>面向</th><th>客觀量測</th><th>飼主問卷</th></tr>${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td class="qd">${r[2]}</td></tr>`).join('')}
        <tr><td colspan="2" style="text-align:right">七個面向合計</td><td class="qd" id="reptotal">${qz ? `${qz.total} / ${qz.max}${qAt ? `<br><small>${qAt}</small>` : ''}${qWarn ? `<br><span class="pill ${I.qVet ? 'w' : 'u'}">${qT}</span>` : ''}` : `未填<br><small>滿分 ${M.QUIZ.length * 4}</small>`}</td></tr></table>
      <div class="sub" id="repquiz">${qz ? `問卷總分 ${qz.total} / ${qz.max}（${qT}${qAt ? '，' + qAt : ''}）：${qz.advice}。${s.quizDraft ? '新的一份還在作答中，答完才會更新這裡。' : ''}` : `飼主問卷尚未填寫。<span class="lnk noprint" data-act="tab:quiz">現在去小聊聊</span>`}<br><span id="repqdisc">問卷為本原型自編題目，分級門檻為示範值，尚未經臨床驗證。</span></div>
      ${cl.length ? `<div class="h" style="margin-top:12px">三、影片證據（真實影片 ${cl.length} 支）</div><div class="agrid">${cl.slice(0, 6).map(i => `<div class="ath" data-act="rview:${esc(i.id)}"><img src="${esc(i.thumb)}" alt=""><span>${dl(i.at)}・${CHN(i.ch)}</span></div>`).join('')}</div><div class="sub noprint">點開可看 AI 追蹤的路線與每支影片的品質量測。</div>` : `<div class="h" style="margin-top:12px">三、影片證據</div><div class="sub">尚無真實影片。完成挑戰後，影片會附在這裡。</div>`}
      <div class="h" style="margin-top:12px">四、建議評估方向</div>
      <div class="sub">認知功能障礙是排除性診斷。下表只列出這份紀錄裡實際量到、或飼主問卷回報的變化，以及常見需要先排除的狀況，供獸醫參考：</div>
      ${ddx.length ? `<table class="dis"><tr><th>紀錄到的變化</th><th>建議先評估</th></tr>${ddx.map(d => `<tr><td style="white-space:normal">${d[0]}</td><td>${d[1]}</td></tr>`).join('')}</table>` : '<div class="sub">目前的紀錄裡沒有需要特別評估的變化。熟齡毛孩建議每半年健檢一次。</div>'}
      <div class="h" style="margin-top:12px">五、追蹤建議</div>
      <div class="sub" id="repfollow">${hmm ? '調整照護或開始治療後，持續每週紀錄；4–8 週後回診時，可以對照介入前後的紀錄。' : I.watch.length ? `有指標正在留意中：維持每週紀錄；若變成連續 3 次${mine ? '（睡眠呼吸為連續 3 天）' : ''}超出，存摺頁會出現提醒。` : '維持每週紀錄；若出現持續偏離，存摺頁會出現提醒。'}</div>
      ${band ? `<div class="h" style="margin-top:12px">六、同年齡參考值（公開研究資料）</div>${band}<div class="sub">資料來源：${cite}。由公開資料集重新計算；實驗室測驗與本 App 的居家挑戰做法不同，${where ? `樣本／研究地點：${esc(where)}；` : ''}僅供獸醫參考量級，不用於判定。</div>` : cat ? `<div class="h" style="margin-top:12px">六、同年齡參考值</div><div class="sub">目前找不到可用的貓公開參考資料，這一節先不提供。</div>` : ''}
      <div class="h" style="margin-top:12px">資料品質與限制</div>
      <div class="sub">${mine ? '藏零食影片' : '挑戰影片'} ${a.n} ${a.unit}中 ${a.lat.length} 次有效${a.skipped.length ? `，${a.skipped.length} 次未計入（${[...new Set(a.skipped.map(x => x.why))].map(k => `${esc(M.rejectLabel(k))} ${a.skipped.filter(x => x.why === k).length}`).join('・')}）` : ''}${a.miss.length ? `，${a.miss.length} 次${M.MISS}（有參與、無時間數值）` : ''}。指標為居家手機影片的相對量測，非標準化測驗；睡眠呼吸${mine ? '一天取一個值（同日多次取中位數）' : '在示範資料裡每週一個值'}，${UNVER}。持續偏離的定義：連續 3 次（${mine ? '睡眠呼吸為連續 3 天' : '示範資料的睡眠呼吸為連續 3 次'}）超出個體平常範圍（基準中位數 ± ${M.BAND_K} 個穩健標準差）。<span id="repqlimit">問卷為本原型自編題目，分級門檻為示範值，尚未經臨床驗證；正式版將改用已發表並可授權使用的量表。</span>叫名字的 ${M.NAME_SLOW} 秒為示範門檻。${demo ? '<b>本頁的趨勢與數字是示範資料（模擬紀錄），僅用來展示報告格式；</b>標示「真實影片」者才是實際分析的影片。' : '所有數值都來自飼主自己存下的影片與問卷，由裝置上的開源模型自動量測。'}本報告<b>不構成診斷</b>。</div>
      <div class="two" style="margin-top:10px"><button class="btn" style="margin:0" data-act="print">列印／存成 PDF</button><button class="btn ghost" style="margin:0" data-act="share">給獸醫 QR</button></div></div>
    ${hmm ? `<div class="sec">照護計畫</div><div class="card" id="careplan">${bb.CARE.map(c => `<div class="chk ${s.care[c[0]] ? 'on' : ''}" data-act="care:${c[0]}"><b>${s.care[c[0]] ? '✓' : ''}</b><span>${c[0] === 'routine' && cat ? '固定吃飯、遊戲、睡覺的時間' : c[1]}</span></div>`).join('')}</div>` : ''}`;
  }
  bb.views.album = vAlbum; bb.views.report = vReport;
  // 示範資料的存摺裡，另外用一格列出使用者自己的真實影片
  bb.bankExtra = () => { const cl = clips(); return `<div class="card"><div class="h">真實影片紀錄<small class="demo-tag" style="background:var(--c1)">我的資料</small></div>${cl.length ? cl.slice(0, 6).map(c => `<div class="li" data-act="rview:${esc(c.id)}"><span>${dl(c.at)}　${CHN(c.ch)}</span>${c.q.bad ? `<span class="nc">未計入・${esc(M.rejectLabel(c.q.bad))}</span>` : `<span>${M.keyText(c.ch, c.m)}　<i class="stampmark">存</i></span>`}</div>`).join('') : '<div class="sub">還沒有真實影片。到「挑戰」選一支影片，App 會在這支裝置上實際分析。</div>'}
    <div class="sub" style="margin-top:8px">這一頁其他的圖表都是示範資料（模擬的第 ${bb.D().week} 週）；只有這一格是你實際分析過的影片，它們存在「我的資料」。</div></div>`; };

  // ── 動作 ──
  const delWhat = { clip: '這支影片', reel: '這支精華短影音', photo: '這張照片', note: '這則日記', breath: '這筆呼吸紀錄' };
  Object.assign(bb.act, {
    rpick() { pickSheet('ch'); }, rsleepPick() { bb.setOv(null); pickSheet('sleep'); },
    rsample(arg) { const i = arg.indexOf(':'), kind = arg.slice(0, i), file = arg.slice(i + 1), s = samples.find(x => x.file === file); if (s) begin(kind === 'sleep' ? 'sleep' : 'ch', { url: 'videos/' + s.file, src: 'videos/' + s.file }, s); },
    rquit() { drop(); bb.setOv(null); },
    rhome() { drop(); U().tab = 'home'; bb.save(true); bb.setOv(null); bb.render(); },
    reelOpen(id) { openReel = openReel === id ? null : id; bb.render(true); },
    // 取消剪輯：錄到一半的東西直接丟掉，不存、不計點
    reelCancel() { const r = reeling; if (r) r.gone = true; if (r && r.auto) flag('reelStop'); bb.setOv(null);
      bb.toast(r && r.note ? `已取消剪輯。剛剛那支影片已經存好了：${r.note}` : '已取消剪輯，沒有留下精華；影片都還在回憶冊', 4200); },
    // 標記畫面的返回：回到玩法說明
    rback() { drop(); bb.setOv({ type: 'guide' }); },
    // 結果畫面的返回：回首頁，並說清楚沒有存
    rleave() { drop(); bb.setOv(null); bb.toast('這次沒有儲存'); },
    // 換一支影片：回到同一個挑戰的選片畫面
    rswap() { drop(); bb.setOv({ type: 'guide' }); pickSheet('ch'); },
    rremark() { if (!live || !live.v) return; live.running = false; bb.setOv({ type: 'rmark' }); }, // 同一支影片回到標記畫面
    rcancel() { if (!live) return bb.setOv(null); runTok++; live.running = false; bb.setOv({ type: 'rmark' }); },
    rgo() { if (!live) return; if (!live.marks.length) return bb.toast(`請先在畫面上點一下${CH(live.ch).marks[0]}`); if (live.running) return; bb.setOv({ type: 'rrun' }); },
    rhat(i) { if (!live) return; live.hat = +i; live.caption = ($('#rcap') || {}).value || live.caption; bb.setOv({ type: bb.getOv().type, id: bb.getOv().id }); },
    rai() { if (!live) return; live.ai = !live.ai; if ($('#rcap')) live.caption = $('#rcap').value; bb.setOv({ type: bb.getOv().type, id: bb.getOv().id }); },
    trendPick(id) {
      const t = window.BBTrends.trends.find(t => t.id === id && t.id !== 'sleep'); if (!t || !t.species.includes(U().pet.kind)) return;
      bb.sheet(`<div class="h">拍下${esc(t.title)}</div><label class="btn"><input type="file" accept="video/*" capture="environment" hidden data-file="trend:${t.id}">🎥 開相機拍攝</label><label class="btn ghost"><input type="file" accept="video/*" hidden data-file="trend:${t.id}">從相簿選擇</label><p class="sub">建議 ${t.seconds} 秒、小於 150 MB。影片只存在這支裝置，存檔後才算完成；不影響健康趨勢。</p><button class="btn ghost sm" data-act="closeSheet">取消</button>`);
    },
    async momentSave() {
      const my = live; if (!my || my.kind !== 'moment' || my.saved || my.saving) return;
      my.saving = true; const btn = document.querySelector('[data-act="momentSave"]'); if (btn) btn.disabled = true;
      const status = $('#moment-status'); if (status) status.textContent = '正在儲存影片…';
      try {
        const t = window.BBTrends.trends.find(t => t.id === my.trendId), caption = (($('#moment-cap') || {}).value || '').trim().slice(0, 24) || t.title;
        const thumb = await R.thumb(my.v, Math.min(1, my.v.duration / 2));
        if (live !== my) return;
        const it = { id: R.uid(), kind: 'moment', at: new Date().toISOString(), trendId: my.trendId, caption, thumb, dateLabel: dl(new Date()), duration: my.v.duration, blob: my.src.blob };
        if (!(await put(it))) { my.saving = false; if (btn) btn.disabled = false; if (status) status.textContent = '沒有存成功，預覽仍保留。可重試；若使用私密分頁或空間不足，請改用一般分頁並確認裝置空間。'; return; }
        drop(); await reload(); U().tab = 'album'; bb.save(true); bb.setOv(null); bb.toast('可愛瞬間存好了，可加入精華 🎞');
      } catch (e) { my.saving = false; if (btn) btn.disabled = false; if (status) status.textContent = '儲存失敗，請再試一次。'; bb.toast(SAVE_FAIL); }
    },
    async momentView(id) {
      const it = items.find(i => i.id === id && i.kind === 'moment'); if (!it) return bb.toast('找不到這支影片');
      const tok = loading();
      try { const v = await R.openVideo(R.srcOf(it)); if (tok !== openTok) return; opening = false; drop(); live = { kind: 'moment', v, trendId: it.trendId, saved: it }; bb.setOv({ type: 'rmoment' }); }
      catch (e) { if (tok !== openTok) return; opening = false; bb.setOv(null); bb.toast('影片暫時無法讀取'); }
    },
    async momentShare(id) {
      const it = items.find(i => i.id === id && i.kind === 'moment'); if (!it || !(it.blob instanceof Blob)) return bb.toast('找不到影片檔案');
      const ext = /mp4/.test(it.blob.type) ? 'mp4' : /quicktime/.test(it.blob.type) ? 'mov' : 'webm';
      try { const result = await R.share(it.blob, `${U().pet.name}-日常.${ext}`, it.caption + ' #腦力存摺'); if (result !== 'cancel') bb.toast(result === 'shared' ? '已分享可愛瞬間' : '已下載影片，可以分享給朋友'); }
      catch (e) { bb.toast('分享失敗，請再試一次'); }
    },
    async rsave() {
      const my = live; if (!my || !my.a || my.saving || my.q.bad === 'short') return;
      my.saving = true;
      const u = U(), cap = (($('#rcap') || {}).value || '').trim(), bad = !!my.q.bad;
      const it = { id: R.uid(), kind: 'clip', at: new Date().toISOString(), ch: my.ch, thumb: my.thumb, track: my.a.track, a: { ...my.a, track: undefined }, marks: my.marks, release: my.release, m: my.m, q: my.q, caption: cap, sticker: HATS[my.hat] || '', dateLabel: dl(new Date()), credit: my.meta ? `${my.meta.author || ''}，${my.meta.license || ''}` : '' };
      if (my.src.blob) it.blob = my.src.blob; else it.src = my.src.src;
      if (!(await put(it))) { my.saving = false; return; }
      // 影片存好之後才給點數、蓋肉球（都記在我的資料）；每個挑戰每天只有第一支有
      const rw = bb.clipReward(my.ch, bad), full = rw.full;
      if (live === my) drop();
      await reload();
      const where = bad ? '已存進回憶冊 💛' : '已存入存摺和回憶冊 🐾';
      const msg = !rw.ok ? bb.PART_FAIL : rw.first ? `${where} +${rw.got}` + (bb.mode() === 'demo' ? '（記在我的資料）' : '') : rw.topup ? `${where} 補 +${rw.got}（今天第一支是花絮，不再蓋肉球）` : ALREADY;
      const rd = R.reelDue(items);
      if (rd.due && !bb.claimed(u.daily.reelStop)) { u.tab = 'album'; bb.save(true); // 這支影片觸發自動剪輯：剪輯畫面、剪完或取消之後，都要再說一次「影片存好了、拿到什麼」
        const ok = await makeReel(rd.why, msg); if (ok === false && !bb.getOv()) bb.render(); if (full) bb.celebrate(); return; }
      u.tab = 'album'; bb.save(true); bb.setOv(null); bb.render();
      if (full) bb.celebrate(); else bb.toast(msg, rw.ok ? 0 : 5000);
    },
    async rview(id) { const it = items.find(i => i.id === id); if (!it) return;
      if (!R.srcOf(it)) { bb.toast('這支影片的檔案已經不在這台裝置上', 4000); // 檔案不見了：還是把存下來的數字給使用者看
        return bb.sheet(`<div class="h">${dl(it.at)}　${CHN(it.ch)}</div><div class="sub" id="gonenote" style="margin-bottom:6px">這支影片的檔案已經不在這台裝置上，下面是當時存下來的數字。</div>${it.q.bad ? `<div class="li"><span>這支沒有計入</span><span class="nc">${esc(M.rejectLabel(it.q.bad))}</span></div>` : M.metricCells(it.ch, it.m).map(c => `<div class="li"><span>${c[1]}</span><b>${c[0]}</b></div>`).join('')}<button class="btn ghost sm" data-act="rdel:${esc(it.id)}">刪除這筆紀錄</button><button class="btn sm" data-act="closeSheet">關閉</button>`); }
      const tok = loading();
      try { const v = await R.openVideo(R.srcOf(it)); if (tok !== openTok) return; opening = false; drop(); live = { v, a: { ...it.a, track: it.track || [] }, m: it.m, q: it.q, marks: it.marks, release: it.release, ch: it.ch, ai: true, hat: Math.max(0, HATS.indexOf(it.sticker || '')) /* 存下來的貼紙 */ }; bb.setOv({ type: 'rview', id }); }
      catch (e) { if (tok !== openTok) return; opening = false; bb.setOv(null); bb.toast(e.message || '這支影片無法讀取'); } },
    pview(id) { bb.setOv({ type: 'pview', id }); },
    // 刪除：先在同一張底部選單裡再確認一次
    rdel(id) { const it = items.find(i => i.id === id); if (!it) return bb.toast('找不到這筆紀錄');
      const extra = it.kind === 'clip' ? '存摺的趨勢會少掉這一筆。' : it.kind === 'reel' ? '裡面的影片不會被刪除，可以重新剪一支。' : it.kind === 'breath' ? '存摺的呼吸紀錄會少掉這一筆。' : '';
      bb.sheet(`<div class="center">${bb.face(72, 'hmm')}</div><div class="h center">確定要刪除${delWhat[it.kind] || '這筆紀錄'}嗎？</div>
        <div class="sub center" style="margin-bottom:10px">刪除後無法復原。${extra}<br>已經拿到的點數和肉球會保留，不會扣回。</div>
        <button class="btn danger" data-act="rdelGo:${esc(id)}">確定刪除</button><button class="btn ghost sm" data-act="closeSheet">取消</button>`); },
    async rdelGo(id) {
      const gone = items.find(i => i.id === id); bb.closeSheet(); if (!gone) return;
      if (gone.kind === 'reel') for (const k of items) if ((k.kind === 'clip' || k.kind === 'moment') && k.reeled && (!gone.clipIds || gone.clipIds.includes(k.id))) { k.reeled = false; await put(k); } /* 刪掉精華，裡面的影片可以重新剪 */
      if (!(await del(id))) return;
      const o = bb.getOv(); if (o && o.id === id) { drop(); bb.setOv(null); } // 正在顯示這一筆的畫面一起關掉
      await refresh(); bb.toast('已刪除（點數和肉球保留）');
    },
    ndel(id) { const it = items.find(i => i.id === id); if (!it) return; bb.sheet(`<div class="h">${dl(it.at)}</div><div class="sub" style="font-size:15px;color:#4A3426">${esc(it.text)}</div><button class="btn ghost sm" data-act="rdel:${esc(id)}">刪除這則</button><button class="btn ghost sm" data-act="closeSheet">關閉</button>`); },
    bview(id) { const it = items.find(i => i.id === id); if (!it) return; bb.sheet(`<div class="h">${dl(it.at)}　睡眠呼吸</div><div class="sub" style="font-size:15px;color:#4A3426">每分鐘 ${f1(it.bpm)} 次・週期訊號分數 ${Math.round((it.confidence || 0) * 100)}%・分析 ${f1(it.seconds)} 秒<br><small>${UNVER}</small></div><button class="btn ghost sm" data-act="rdel:${esc(id)}">刪除這筆</button><button class="btn ghost sm" data-act="closeSheet">關閉</button>`); },
    mood(k) { if (!R.MOODS[k]) return; U().mood = k; bb.save(true); try { R.previewMusic(k, 3); } catch (e) { /* 無聲 */ } bb.render(true); },
    reel() { makeReel(false); },
    async rshare(id) { const r = items.find(i => i.id === id); if (!r) return;
      let res; try { res = await R.share(r.blob, `${U().pet.name}-精華.${r.ext || 'webm'}`, `${r.title} #腦力存摺挑戰`); } catch (e) { return bb.toast('分享失敗，請再試一次'); }
      if (res === 'downloaded') bb.toast('已下載影片，可以上傳到 IG 或 LINE'); else if (res === 'shared') { const got = bb.earnMineDaily('share', 5, '分享短影音'); bb.toast(got ? '分享成功 🎉 +5' : '分享成功 🎉（今天已領過分享點數）'); bb.render(true); } },
    note() { bb.closeSheet(); bb.sheet(`<div class="h">今天想記下什麼？</div><textarea class="field" id="ntext" rows="3" maxlength="80" placeholder="例如：今天第一次自己繞過洗衣籃！" style="height:auto"></textarea><button class="btn" data-act="noteSave">存進回憶冊${bb.doneMine('note') ? '' : '　🦴 +3'}</button><button class="btn ghost sm" data-act="closeSheet">取消</button>`); },
    async noteSave() { const t = (($('#ntext') || {}).value || '').trim(); if (!t) return bb.toast('先寫一句話吧');
      if (!(await put({ id: R.uid(), kind: 'note', at: new Date().toISOString(), text: t }))) return;
      bb.closeSheet(); const due = !bb.doneMine('note'), got = bb.earnMineDaily('note', 3, '寫日記'); await refresh(); bb.toast(got ? '已存進回憶冊 ✍️ +3' : due ? bb.PART_FAIL : '已存進回憶冊 ✍️（今天已領過日記點數）'); },
    rroiApply() { if (!live || live.measuring) return; const r = {}; document.querySelectorAll('[data-roi]').forEach(e => { r[e.dataset.roi] = +e.value / 100; }); r.x = Math.min(r.x, 1-r.w); r.y = Math.min(r.y, 1-r.h); live.roi = r; bb.setOv({ type: 'rsleep' }); },
    async rbreath() {
      const my = live; if (!my || my.measuring) return;
      if (!my.roi) return bb.toast('請先在畫面上拖曳框出胸口或肚子');
      const out = $('#rsout'); out.innerHTML = `<div class="card"><div class="prog"><i id="rbp"></i></div><div class="sub">逐格讀取框內像素的起伏…</div></div>`;
      my.measuring = true; const tok = ++runTok, stale = () => tok !== runTok || live !== my;
      try {
        const r = await R.breath(my.v, my.roi, p => { const e = $('#rbp'); if (e) e.style.width = p * 100 + '%'; }, stale);
        if (stale()) return; my.measuring = false;
        const ok = !!(r.bpm && r.confidence >= 0.5), bpm = +(r.bpm || 0).toFixed(1), sg = r.signal, lo = Math.min(...sg), hi = Math.max(...sg), W = 330, H = 70, LIM = M.BREATH_LIMIT;
        const pts = sg.map((v, i) => `${(W * i / Math.max(1, sg.length - 1)).toFixed(1)},${(H - 6 - (H - 12) * (v - lo) / (hi - lo || 1)).toFixed(1)}`).join(' ');
        const gt = my.meta && my.meta.ground_truth && my.meta.ground_truth.breaths_per_min;
        if (!$('#rsout')) return;
        const synthetic = !!(my.meta && my.meta.synthetic);
        my.breath = ok && !synthetic ? { bpm: r.bpm, confidence: r.confidence, src: r.src, seconds: r.seconds } : null;
        const due = !bb.doneMine('sleep');
        $('#rsout').innerHTML = `<div class="card"><svg viewBox="0 0 ${W} ${H}" width="100%"><polyline fill="none" stroke="#35B5D9" stroke-width="2" points="${pts}"/></svg>
          ${ok ? `<div class="h">每分鐘 ${bpm} 次　<span class="pill u">${UNVER}</span></div><div class="sub">${bpm > LIM ? `<b id="rbhigh">高於 ${LIM}，建議再量一次並留意。</b>` : ''}週期訊號分數 ${Math.round(r.confidence * 100)}%（${esc(r.src)}）・分析 ${r.seconds} 秒${gt ? `・${synthetic ? '測試參考' : '來源標註'}約 ${gt} 次／分` : ''}。深睡時高於 ${LIM} 次請再量一次；持續偏高請聯絡獸醫。呼吸費力、張口或明顯不適時請立即就醫，不要等待連續紀錄。這個方法還沒有和獸醫的實際計數比對過，${UNVER}。</div>`
            : `<div class="h">訊號不夠清楚，這次不判讀</div><div class="sub">週期訊號分數只有 ${Math.round(r.confidence * 100)}%${r.reject === 'short' ? `，而且影片不到 ${R.BTH.minSec} 秒` : r.reject === 'moving' ? '，而且鏡頭在移動' : r.reject === 'edge' ? `：估出來的數字貼在這個方法量得到的上下限（每分鐘 ${r.range[0]}–${r.range[1]} 次）邊緣，多半不是真的呼吸` : ''}。請確認手機固定不動、${bb.pname()}在深睡，並框選起伏最明顯的位置。寧可不給數字，也不給錯的數字。</div>`}</div>
          ${ok && synthetic ? `<div class="bub"><b>合成／加速測試片，不是真實病患</b>只驗證計數與超過 30 的提示；不存入個人存摺、不給點數。</div><button class="btn ghost" data-act="rsleepPick">換自己的影片</button>` : ok ? `<div class="two"><button class="btn ghost" style="margin:0" data-act="rsleepAgain">重新框選</button><button class="btn" style="margin:0" data-act="rbsave">📒 存入存摺${due ? '　🦴 +10' : ''}</button></div>`
            : `<button class="btn" data-act="rsleepAgain">重新框選，再量一次</button><div class="two" id="rrefused"><button class="btn ghost" style="margin:0" data-act="rsleepPick">換一支影片</button><button class="btn ghost" style="margin:0" data-act="rhome">回首頁</button></div>`}`;
      } catch (e) { if ((e && e.name === 'AbortError') || stale()) return; my.measuring = false; bb.toast('量測失敗：' + (e && e.message ? e.message : '請換一支影片')); const o2 = $('#rsout'); if (o2) o2.innerHTML = `<button class="btn" data-act="rbreath">再量一次</button>`; }
    },
    // 呼吸量測存成一筆看得到的紀錄（存摺的睡眠呼吸圖與「最近存入」）
    async rbsave() {
      const my = live; if (!my || !my.breath || my.saving || (my.meta && my.meta.synthetic)) return; my.saving = true;
      if (!(await put({ id: R.uid(), kind: 'breath', at: new Date().toISOString(), ...my.breath }))) { my.saving = false; return; }
      const due = !bb.doneMine('sleep'), got = bb.earnMineDaily('sleep', 10, '錄睡覺影片'); drop(); await reload();
      U().tab = 'bank'; bb.save(true); bb.setOv(null); bb.render();
      if (!got && due) bb.toast(bb.PART_FAIL, 5000); else bb.toast((got ? '已存入存摺 😴 +10' : '已存入存摺 😴（今天已領過點數）') + (bb.mode() === 'demo' ? '・記在我的資料' : ''));
    },
    rsleepAgain() { if (!live) return; runTok++; live.measuring = false; live.roi = null; live.breath = null; bb.setOv({ type: 'rsleep' }); },
    print() { window.print(); },
  });
  // 點開「回憶」分頁：符合自動剪輯的條件，而且今天還沒自動剪過、也沒取消過，就開始剪（規則見 makeReel 上方）
  const tab0 = bb.act.tab;
  bb.act.tab = t => { tab0(t); if (t !== 'album' || reeling || bb.getOv()) return; const d = R.reelDue(items); if (!d.due || !autoOK()) return; flag('reelOpen'); makeReel(d.why); };
  window.__real = { items: () => items, live: () => live, samples: () => samples, refresh, runTok: () => runTok };
});
