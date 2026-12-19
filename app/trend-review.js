(async function () {
  'use strict';
  const $ = s => document.querySelector(s), add = (el, text) => { const p = document.createElement('p'); p.textContent = text; el.append(p); };
  try {
    const load = async url => { const r = await fetch(url); if (!r.ok) throw new Error(); return r.json(); };
    const [d, h] = await Promise.all([load('data/trend-candidates.json'), load('data/source-health.json')]);
    const stale = Date.now() - +new Date(d.checkedAt) > 8 * 86400000;
    $('#status').textContent = `${new Date(d.checkedAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}（台北）・${d.candidates.length} 支待審${stale ? '・資料已超過 8 天，請更新' : ''}`;
    for (const f of d.feeds) add($('#feeds'), `${f.creator}：${f.state === 'checked' ? `已讀取 ${f.found} 支` : '目前無法檢查；保留先前候選'}`);
    for (const c of d.candidates) {
      const a = document.createElement('a'); if (!/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(c.url)) continue;
      a.href = c.url; a.textContent = c.title; a.target = '_blank'; a.rel = 'noopener noreferrer';
      const p = document.createElement('p'); p.append(a, document.createTextNode(` · ${c.creator} · ${c.published.slice(0, 10)} · 待審`)); $('#candidates').append(p);
    }
    if (!d.candidates.length) add($('#candidates'), '目前沒有新候選影片。');
    const states = { reachable: '頁面可連線／播放未核對', blocked: '平台限制檢查', unavailable: '來源目前無法使用', unknown: '無法確認' };
    for (const c of h.sources) add($('#checks'), `${c.id}：${states[c.state] || states.unknown}（${c.checkedAt.slice(0, 10)}）`);
  } catch { $('#status').textContent = '目前讀不到來源檢查紀錄，請稍後重試。'; }
})();
