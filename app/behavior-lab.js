(function () {
  'use strict';
  const $ = s => document.querySelector(s), R = window.BBReal, v = $('#video');
  let objectURL, report, running = false, cancelled = false;
  const text = (id, s) => { $(id).textContent = s; };
  $('#file').onchange = () => {
    if (running) return;
    if (objectURL) URL.revokeObjectURL(objectURL);
    report = null; $('#result').hidden = true; $('#overlay').getContext('2d').clearRect(0, 0, $('#overlay').width, $('#overlay').height);
    const f = $('#file').files[0]; $('#run').disabled = !f;
    if (!f) { v.removeAttribute('src'); v.load(); return; }
    objectURL = URL.createObjectURL(f); v.src = objectURL; v.load(); text('#status', '已選擇影片；請核對拍攝條件後分析。');
  };
  $('#cancel').onclick = () => { cancelled = true; text('#status', '正在取消…'); };
  async function analyze() {
    if (running || !v.src) return;
    running = true; cancelled = false; report = null; $('#result').hidden = true;
    $('#run').disabled = true; $('#file').disabled = true; $('#fixed').disabled = true; $('#cancel').hidden = false; $('#progress').hidden = false;
    try {
      text('#status', '載入模型並逐格分析中…'); v.pause();
      if (v.error) throw new Error('影片無法解碼，請換 MP4 檔');
      if (v.readyState < 2) await new Promise((resolve, reject) => {
        const done = e => { clearTimeout(timer); v.removeEventListener('loadeddata', loaded); v.removeEventListener('error', error); e ? reject(e) : resolve(); };
        const loaded = () => done(), error = () => done(new Error('影片無法解碼，請換 MP4 檔'));
        const timer = setTimeout(() => done(new Error('影片讀取逾時，請重新選擇影片')), 15000);
        v.addEventListener('loadeddata', loaded, { once: true }); v.addEventListener('error', error, { once: true });
      });
      if (!Number.isFinite(v.duration) || v.duration <= 0) throw new Error('無法讀取影片長度，請換一支影片');
      if (cancelled) throw new DOMException('已取消', 'AbortError');
      const a = await R.analyze(v, { base: 'mobilenet_v2', motion: false, abort: () => cancelled, onProgress(p) { $('#progress').value = Math.min(1, p); text('#status', `逐格分析 ${Math.round(Math.min(1, p) * 100)}%`); } });
      const d = BBBehavior.describe(a, $('#fixed').checked);
      report = { createdAt: new Date().toISOString(), source: 'user-selected-local-file', clinicalGroundTruth: null, analysis: a, description: d };
      render(report); await R.seek(v, 0); text('#status', `已完成前 ${a.dur} 秒${a.truncated ? '（原片較長，其餘未分析）' : ''}。本頁不寫入個人健康趨勢。`);
    } catch (e) { text('#status', e.name === 'AbortError' ? '已取消，沒有儲存結果。' : e.message); }
    finally { running = false; $('#run').disabled = false; $('#file').disabled = false; $('#fixed').disabled = false; $('#cancel').hidden = true; $('#progress').hidden = true; }
  }
  function render(r) {
    const a = r.analysis, d = r.description; $('#result').hidden = false;
    text('#verdict', d.conclusion); text('#quality', `狗／貓實際偵測覆蓋 ${Math.round(a.detCoverage * 100)}%；多寵影格 ${Math.round(a.multi * 100)}%；背景變動 ${a.shake}。${d.reasons.join('；')}`);
    const f = d.features; $('#metrics').replaceChildren();
    if (f) for (const s of [`可比較 ${f.observedSeconds.toFixed(1)} 秒`, `畫面內累積轉向 ${f.totalTurnDegrees.toFixed(0)}°（非繞圈次數）`, `最長近似停留 ${f.longestNearlyStillSeconds.toFixed(1)} 秒`]) { const p = document.createElement('p'); p.textContent = s; $('#metrics').append(p); }
    const svg = $('#path'), ns = 'http://www.w3.org/2000/svg', h = 640 * a.h / a.w; svg.setAttribute('viewBox', `0 0 640 ${h}`); svg.replaceChildren();
    for (const seg of d.segments) {
      for (let i = 1; i < seg.length; i++) { const l = document.createElementNS(ns, 'line'), p = seg[i - 1], q = seg[i]; Object.entries({ x1: p.x * 640, y1: p.y * h, x2: q.x * 640, y2: q.y * h, stroke: `hsl(${210 - 180 * q.t / a.dur} 65% 38%)`, 'stroke-width': 3 }).forEach(([k, val]) => l.setAttribute(k, val)); svg.append(l); }
      const c = document.createElementNS(ns, 'circle'); Object.entries({ cx: seg[0].x * 640, cy: seg[0].y * h, r: 5, fill: '#30271f' }).forEach(([k, val]) => c.setAttribute(k, val)); svg.append(c);
    }
    const cv = $('#overlay'); cv.width = a.w; cv.height = a.h; draw();
  }
  function draw() {
    const cv = $('#overlay'), c = cv.getContext('2d'); c.clearRect(0, 0, cv.width, cv.height); if (!report) return;
    c.strokeStyle = '#00e4f2'; c.lineWidth = Math.max(2, cv.width / 300);
    for (const seg of report.description.segments) { c.beginPath(); let first = true; for (const p of seg.filter(p => p.t <= v.currentTime && p.t >= v.currentTime - 8)) { c[first ? 'moveTo' : 'lineTo'](p.x * cv.width, p.y * cv.height); first = false; } c.stroke(); }
  }
  v.addEventListener('timeupdate', draw); $('#run').onclick = analyze;
  $('#download').onclick = () => { if (!report) return; const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = 'pet-path.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 30000); };
  fetch('data/behavior-validation.json').then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(d => {
    const el = $('#cases'); el.replaceChildren();
    for (const x of d.cases) { const p = document.createElement('p'), a = document.createElement('a'); a.href = x.source; a.textContent = x.name; a.target = '_blank'; a.rel = 'noopener noreferrer'; p.append(a, document.createTextNode('：' + x.result)); el.append(p); }
  }).catch(() => text('#cases', '無法讀取案例紀錄；尚不能宣稱已通過臨床驗證。'));
  window.BBBehaviorLab = { analyze, get report() { return report; } };
})();
