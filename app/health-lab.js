(function () {
  'use strict';
  const cases = [
    { file: 'tests/sleep_test_24.mp4', reference: 24, roi: { x: .2, y: .33, w: .55, h: .38 } },
    { file: 'tests/sleep_test_36.mp4', reference: 36, roi: { x: .2, y: .33, w: .55, h: .38 } },
    { file: 'tests/cat_accelerated_4x.mp4', reference: null, roi: { x: .1, y: .24, w: .3, h: .4 } },
  ];
  const $ = s => document.querySelector(s), R = window.BBReal, rows = new Map();
  const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const packet = () => ({ updatedAt: new Date().toISOString(), pipeline: 'app/real.js BBReal.breath', threshold: 30, minimumSeconds: R.BTH.minSec, results: [...rows.values()] });
  function render() {
    $('#results').innerHTML = [...rows.values()].map(r => {
      const accepted = !r.reject && r.bpm && r.confidence >= .5;
      return `<tr><td>${esc(r.file)}</td><td>${r.reference == null ? '未有人工真值' : r.reference + '（合成）'}</td><td>${r.bpm ? r.bpm.toFixed(1) : '—'}</td><td>${accepted ? (r.bpm > 30 ? '採用・高於 30' : '採用・未高於 30') : '不採用'}</td><td>${esc(r.reject || '僅週期校正通過')}・${r.seconds} 秒</td></tr>`;
    }).join('');
    $('#raw').textContent = JSON.stringify(packet(), null, 2);
  }
  let running = false;
  document.querySelectorAll('[data-run]').forEach(b => b.addEventListener('click', async () => {
    if (running) return; running = true; const c = cases[+b.dataset.run];
    document.querySelectorAll('[data-run]').forEach(x => x.disabled = true);
    document.querySelectorAll('video').forEach(v => v.pause());
    const progress = $('#progress'); progress.hidden = false; progress.value = 0; $('#status').textContent = '逐格量測中，請保持本頁開啟…';
    let v;
    try { v = await R.openVideo('videos/' + c.file); const r = await R.breath(v, c.roi, p => progress.value = p); rows.set(c.file, { ...c, ...r, signal: undefined }); render(); $('#status').textContent = '量測完成；成功與不採用結果都保留。'; }
    catch (e) { $('#status').textContent = '量測未完成：' + (e.message || '請重新載入再試'); }
    finally { if (v) v.pause(); running = false; progress.hidden = true; document.querySelectorAll('[data-run]').forEach(x => x.disabled = false); }
  }));
  $('#download').addEventListener('click', () => { const url = URL.createObjectURL(new Blob([JSON.stringify(packet(), null, 2)], { type: 'application/json' })), a = document.createElement('a'); a.href = url; a.download = 'pet-breath-results.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); });
  fetch('data/health-validation.json').then(r => r.ok ? r.json() : null).then(j => { if (!j || running) return; for (const r of j.results || []) rows.set(r.file, r); render(); }).catch(() => { $('#status').textContent = '尚無已儲存實測結果，可按按鈕在這支裝置重跑。'; });
})();
