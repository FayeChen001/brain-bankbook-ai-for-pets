(function () {
  'use strict';
  const $ = s => document.querySelector(s); let objectURL;
  async function run() {
    $('#go').disabled = true; const results = [], row = (name, status, detail = '') => { results.push({ name, status, detail }); $('#results').textContent = JSON.stringify(results, null, 2); };
    $('#status').textContent = '檢查中…';
    const name = 'bb-device-check-' + Date.now(); let db;
    const open = () => new Promise((resolve, reject) => { const req = indexedDB.open(name, 1); req.onupgradeneeded = () => req.result.createObjectStore('test'); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
    const tx = (mode, fn) => new Promise((resolve, reject) => { const t = db.transaction('test', mode), r = fn(t.objectStore('test')); t.oncomplete = () => resolve(r?.result); t.onerror = t.onabort = () => reject(t.error || new Error('transaction_aborted')); });
    try { db = await open(); await tx('readwrite', s => s.put(new Blob(['pet-check'], { type: 'text/plain' }), 'clip')); db.close(); db = await open(); const blob = await tx('readonly', s => s.get('clip')); if (await blob.text() !== 'pet-check') throw new Error('read_mismatch'); row('IndexedDB 寫入、關閉、重開與讀取', 'passed');
      try { await tx('readwrite', s => { const t = s.transaction; s.put('must-not-persist', 'aborted'); t.abort(); }); row('中止交易', 'failed'); } catch { row('中止交易', (await tx('readonly', s => s.get('aborted'))) === undefined ? 'passed' : 'failed', '模擬中止；不等同實機磁碟已滿測試'); }
    } catch (e) { row('IndexedDB', 'failed', e.name); } finally { if (db) db.close(); indexedDB.deleteDatabase(name); }
    try {
      const mime = ['video/mp4', 'video/webm;codecs=vp8', 'video/webm'].find(m => window.MediaRecorder?.isTypeSupported(m)); if (!mime) throw new Error('MediaRecorder 不支援');
      const cv = document.createElement('canvas'); cv.width = 160; cv.height = 120; const c = cv.getContext('2d'), stream = cv.captureStream(10), chunks = [], rec = new MediaRecorder(stream, { mimeType: mime });
      const stopped = new Promise((resolve, reject) => { rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); }; rec.onstop = resolve; rec.onerror = reject; }); rec.start();
      for (let i = 0; i < 12; i++) { c.fillStyle = i % 2 ? '#ffce79' : '#37251f'; c.fillRect(0, 0, 160, 120); await new Promise(r => setTimeout(r, 100)); }
      rec.stop(); await stopped; stream.getTracks().forEach(t => t.stop()); const b = new Blob(chunks, { type: mime }); if (!b.size) throw new Error('錄製結果為空'); const u = URL.createObjectURL(b); try { const v = await BBReal.openVideo(u); if (!(v.videoWidth > 0)) throw new Error('無法解碼'); v.pause(); row('Canvas 錄製與解碼', 'passed', `${mime}, ${b.size} bytes；非相機測試`); } finally { URL.revokeObjectURL(u); }
    } catch (e) { row('Canvas 錄製與解碼', 'failed', e.message); }
    row('原生檔案分享', 'manual_required', navigator.canShare ? 'API 存在，仍需實際操作系統面板' : '此環境未提供檔案分享 API，App 會下載檔案');
    row('實體相機與真正空間不足', 'manual_required');
    window.__deviceResults = results; $('#go').disabled = false; $('#status').textContent = '檢查完成；需要人工操作的項目不計為通過。'; return results;
  }
  $('#go').onclick = run;
  $('#file').onchange = () => { if (objectURL) URL.revokeObjectURL(objectURL); const f = $('#file').files[0]; if (!f) return; objectURL = URL.createObjectURL(f); $('#video').src = objectURL; $('#decode').textContent = '讀取影片…'; };
  $('#video').onloadeddata = () => { $('#decode').textContent = `可解碼：${$('#video').videoWidth} × ${$('#video').videoHeight}，請播放核對聲畫。`; };
  $('#video').onerror = () => { $('#decode').textContent = '此瀏覽器無法解碼這支影片，請換 MP4。'; };
  window.BBDeviceCheck = { run };
})();
