(window.__bbExt = window.__bbExt || []).push(function (bb) {
  'use strict';
  const T = window.BBTrends, esc = bb.esc;
  const find = id => T.trends.find(t => t.id === id);
  const source = id => T.sources.find(s => s.id === id);
  const platform = k => ({ instagram: 'Instagram', facebook: 'Facebook', youtube: 'YouTube' }[k] || k);
  let libraryKind = 'all', libraryCat = 'all';
  let sourceHealth = null;
  fetch('data/source-health.json').then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(d => { sourceHealth = d; if (bb.S().tab === 'feed' && !bb.getOv() && document.getElementById('sheet').hidden) bb.render(true); }).catch(() => {});
  function tiles(list, completed = new Set()) {
    return `<div class="trend-grid">${list.map(t => `<button class="trend-tile${t.id === 'sleep' ? ' sleep' : ''}" data-act="trendGuide:${t.id}"><span class="trend-emoji" aria-hidden="true">${t.emoji}</span><b>${esc(t.title)}</b><small>${completed.has(t.id) ? '✓ 本週已記錄' : t.seconds + ' 秒'}・${t.id === 'sleep' ? '固定照護' : '可愛紀錄'}</small><span class="trend-start">${t.id === 'sleep' ? '錄睡眠呼吸' : '看玩法，換我拍'} →</span></button>`).join('')}</div>`;
  }
  function home() {
    const w = T.weekly(bb.U().pet.kind), range = `${w.key.slice(5).replace('-', '/')}–${w.end.slice(5).replace('-', '/')}`;
    const from = +new Date(w.key + 'T00:00:00+08:00'), until = from + 7 * 86400000;
    const completed = new Set((window.__real ? window.__real.items() : []).filter(i => +new Date(i.at) >= from && +new Date(i.at) < until && !i.synthetic).map(i => i.kind === 'moment' ? i.trendId : i.kind === 'breath' ? 'sleep' : null));
    return `<section class="weekly-trends" aria-label="本週四個挑戰"><div class="trend-heading"><div><span class="tag">每週新靈感・${range}</span><h2>這週，拍點不一樣的</h2><p class="sub">三個可愛挑戰＋一分鐘睡眠紀錄。想拍哪個就拍哪個。</p></div><span class="trend-count">4</span></div>${tiles(w.items, completed)}<button class="btn ghost sm" data-act="trendLibrary">更多靈感・${T.trends.filter(t => t.species.includes(bb.U().pet.kind)).length} 個適合我的題目</button><p class="sub trend-weeknote">每週一更新，同週重新整理不換題。不想配合也沒關係。</p></section>`;
  }
  function library() {
    const list = T.trends.filter(t => (libraryKind === 'all' || t.species.includes(libraryKind)) && (libraryCat === 'all' || t.category === libraryCat));
    bb.sheet(`<button class="back" data-act="closeSheet">‹ 關閉</button><div class="ovt">拍攝靈感庫</div><p class="sub">${T.trends.length} 個題目持續輪選。社群改編和居家靈感分別標示，不以流行代表健康效果。</p><div class="trend-filters" role="group" aria-label="靈感物種">${[['all', '全部'], ['dog', '狗狗'], ['cat', '貓咪']].map(([k, l]) => `<button data-act="trendKind:${k}" aria-pressed="${k === libraryKind}" class="${k === libraryKind ? 'on' : ''}">${l}</button>`).join('')}</div><div class="trend-filters" role="group" aria-label="靈感分類">${Object.entries(T.categories).filter(([k]) => k !== 'observe').map(([k, l]) => `<button data-act="trendCategory:${k}" aria-pressed="${k === libraryCat}" class="${k === libraryCat ? 'on' : ''}">${l}</button>`).join('')}</div>${tiles(list)}${!list.length ? '<p class="sub">這個分類還沒有題目，試試其他分類。</p>' : ''}`);
  }
  function sourceHTML(s) {
    const check = sourceHealth?.sources?.find(x => x.id === s.id), states = { reachable: '頁面可連線；播放尚未核對', blocked: '平台限制自動檢查；請開原貼文', unavailable: '來源目前無法使用', unknown: '目前無法確認連線' };
    return `<article class="source-card"><span class="tag lt">${platform(s.platform)}・${esc(T.categories[s.category])}</span><h3>${esc(s.title)}</h3><p class="sub">${esc(s.creator)}<br>${esc(s.status)}${check ? '<br>' + esc(check.checkedAt.slice(0, 10)) + ' 檢查：' + esc(states[check.state] || states.unknown) : ''}</p><div class="two"><button class="btn sm" data-act="sourceWatch:${s.id}">觀看原影片</button>${s.trend ? `<button class="btn sm ghost" data-act="trendGuide:${s.trend}">換我拍</button>` : ''}</div><a class="source-link" href="${esc(s.evidence)}" target="_blank" rel="noopener noreferrer">來源與說明 ↗</a></article>`;
  }
  function socialHTML(kind = 'all', category = 'all') {
    const list = T.sources.filter(s => (kind === 'all' || s.species.includes(kind)) && (category === 'all' || s.category === category));
    return `<section class="social-library"><a class="source-link" href="behavior-lab.html">行進路線回看：選影片實測 ↗</a><br><a class="source-link" href="health-lab.html" target="_blank" rel="noopener noreferrer">呼吸與高齡行為：看實測結果 ↗</a><div class="h">社群靈感與照護影片</div><p class="sub">開啟原作者影片，不轉存到你的回憶冊。IG 可能需要登入，無法播放時可開原貼文。</p><div class="source-list">${list.map(sourceHTML).join('') || '<p class="sub">這個分類暫無外部原片；上方可看授權示範素材。</p>'}</div><a class="source-link" href="trend-review.html">新發現的影片與來源檢查 ↗</a></section>`;
  }
  window.BBTrendUI = { home, socialHTML, sourceHTML };
  let currentWeek = T.week().key;
  const refreshWeek = () => { const key = T.week().key; if (key === currentWeek || document.hidden || bb.S().tab !== 'home' || bb.getOv() || !document.getElementById('sheet').hidden) return; currentWeek = key; bb.render(true); };
  setInterval(refreshWeek, 60000); document.addEventListener('visibilitychange', refreshWeek);
  Object.assign(bb.act, {
    trendLibrary() { library(); },
    trendKind(k) { if (!['all', 'dog', 'cat'].includes(k)) return; libraryKind = k; library(); },
    trendCategory(k) { if (!T.categories[k]) return; libraryCat = k; library(); },
    trendGuide(id) {
      const t = find(id); if (!t) return;
      bb.closeSheet(); bb.setOv({ type: 'trendGuide', id });
    },
    sourceWatch(id) {
      const s = source(id); if (!s) return;
      const embed = T.embed(s);
      bb.sheet(`<button class="back" data-act="closeSheet">‹ 關閉影片</button><div class="h">${esc(s.title)}</div><p class="sub">${esc(s.creator)}・${esc(s.status)}</p>${embed ? `<iframe class="source-embed" src="${esc(embed)}" title="${esc(s.title)}" loading="lazy" allow="encrypted-media; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>` : ''}<a class="btn ghost sm" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">開啟 ${platform(s.platform)} 原貼文 ↗</a><p class="sub">平台可能要求登入或限制嵌入；無法播放不代表影片已授權轉載。</p>`);
    },
    trendSleep() { bb.setOv(null); bb.act.rsleepPick(); },
  });
  bb.ov.trendGuide = o => {
    const t = find(o.id); if (!t) return '';
    const mine = t.species.includes(bb.U().pet.kind);
    return `<div class="ov"><button class="back" data-act="rquit">‹ 返回</button><span class="tag lt">${esc(t.origin)}</span><div class="ovt">${t.emoji} ${esc(t.title)}</div><p class="sub">${mine ? '' : '這個題目適合其他物種；可回到靈感庫挑適合自己的玩法。<br>'}建議拍 ${t.seconds} 秒${t.id === 'sleep' ? '，至少 30 秒' : '，拍到自然反應就好'}。</p><div class="card">${t.steps.map((s, i) => `<div class="step"><b>${i + 1}</b>${esc(s)}</div>`).join('')}<p class="sub">${esc(t.note)}</p></div>${t.id === 'sleep' ? '<button class="btn" data-act="trendSleep">拍攝／選擇睡覺影片並量測</button>' : '<div class="bub good"><b>這支只記可愛，不評健康</b>影片收進回憶冊，也能加入精華；不比較不同題目的反應時間，不會產生失智風險分數。</div>' + (mine ? `<button class="btn" data-act="trendPick:${t.id}">🎥 拍攝或選擇影片</button>` : '')}${t.sourceIds.length ? `<div class="sec">看看原影片</div>${t.sourceIds.map(source).filter(Boolean).map(sourceHTML).join('')}` : '<p class="sub" style="margin-top:12px">這是居家拍攝靈感，尚未收錄可核實的原社群影片。</p>'}</div>`;
  };
});
