// 獨立「影片」分頁：素材靈感、主題分類、餵食互動；不寫入健康紀錄。
// 按讚＝餵一口，按鈕下方的犬貓跳起接零食，滿 5 口吃飽。
// 影片來自 Mixkit（Mixkit Stock Video Free License，可免費商用），來源見 videos/來源與授權.md。
// 個人餵食次數只存在這支裝置（localStorage：bb_feed），不影響點數、肉球與存摺。
(window.__bbExt = window.__bbExt || []).push(function (bb) {
  'use strict';
  const esc = bb.esc;
  const MK = id => ({ src: `https://assets.mixkit.co/videos/${id}/${id}-360.mp4`, poster: `https://assets.mixkit.co/videos/${id}/${id}-thumb-360-0.jpg` });

  // 主題連到對應的拍攝挑戰，觀看素材不會產生量測紀錄。
  const THEMES = {
    hide: { tag: '#藏零食大作戰', ch: 'hide' },
    toy: { tag: '#新玩具開箱', ch: 'toy' },
    name: { tag: '#叫名字回頭', ch: 'name' },
    ball: { tag: '#接球高手', ch: 'toy' },
    peek: { tag: '#躲貓貓', ch: 'hide' },
  };
  // kind：dog／cat；不將素材的示範數字當成社群人氣。
  const CLIPS = [
    [1212, 'hide', 'dog', '法鬥', '零食到嘴邊的那 0.5 秒（慢動作）'],
    [48932, 'hide', 'cat', '灰灰', '聞到飯香，一路直線衝向碗'],
    [50653, 'hide', 'dog', '邊牧阿布', '坐好、等等、好——開動！'],
    [45168, 'toy', 'cat', '咪咪', '新來的玩具老鼠，先拍兩下再說'],
    [50676, 'toy', 'dog', '比比', '第一次見到泰迪熊：這是我的了'],
    [45873, 'toy', 'dog', '柯基饅頭', '新玩具到貨，短腿全速出動'],
    [48909, 'toy', 'cat', '黑糖', '眼睛一路跟著逗貓棒轉'],
    [6827, 'toy', 'cat', '虎斑', '沙發底下的羽毛，誰都別想拿走'],
    [50662, 'toy', 'dog', '邊牧阿布', '消防栓造型玩具，咬住不放'],
    [10365, 'name', 'dog', '臘腸香腸', '叫一聲名字，整隻飛奔回來'],
    [45869, 'name', 'dog', '柯基饅頭', '主人跑到哪就跟到哪'],
    [50682, 'name', 'dog', '邊牧阿布', '叫名字的瞬間，耳朵立刻豎起來'],
    [50686, 'name', 'dog', '邊牧阿布', '叫名字還附贈擊掌'],
    [47281, 'ball', 'dog', '小白', '網球接殺，零失誤'],
    [45868, 'ball', 'dog', '柯基饅頭', '追網球的短腿衝刺'],
    [1557, 'ball', 'dog', '阿福', '飛盤空中接住！'],
    [50684, 'ball', 'dog', '邊牧阿布', '球放鼻子上，等口令才能吃'],
    [49056, 'peek', 'cat', '灰灰', '紙箱就是貓的城堡'],
    [4103, 'peek', 'cat', '暹羅奶茶', '帽子裡藏了一隻貓'],
  ].map(([id, th, kind, who, t]) => ({ id: String(id), th, kind, who, t, ...MK(id) }));
  const FULL = 5; // 每支影片你最多餵 5 口就吃飽

  // ── 存檔（只在這支裝置）──
  const KEY = 'bb_feed';
  const st = (() => { try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && typeof o === 'object') return { fed: o.fed && typeof o.fed === 'object' ? o.fed : {}, category: window.BBTrends.categories[o.category] ? o.category : 'all', kind: ['dog', 'cat'].includes(o.kind) ? o.kind : 'all' }; } catch (e) { /* 忽略 */ } return { fed: {}, category: 'all', kind: 'all' }; })();
  const categoryOf = c => ({ hide: 'cute', toy: 'play', ball: 'play', name: 'bond', peek: 'bond' }[c.th]);
  const visible = c => (st.kind === 'all' || c.kind === st.kind) && (st.category === 'all' || categoryOf(c) === st.category);
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* 存不進去也不影響觀看 */ } };
  const fed = id => Math.max(0, Math.min(FULL, Math.floor(+st.fed[id]) || 0));
  const face = c => (c.kind === 'cat' ? '🐱' : '🐶');
  const meter = n => Array.from({ length: FULL }, (_, i) => `<i class="${i < n ? 'on' : ''}">🦴</i>`).join('');
  const mood = (c, n) => (n >= FULL ? `${c.who}吃飽了，謝謝你 💛` : n ? `${c.who}：還要還要！（${n}/${FULL}）` : `餵${c.who}一口，就是按讚`);

  function cardHTML(c) {
    const n = fed(c.id), th = THEMES[c.th], hidden = !visible(c);
    return `<div class="fv-card" data-id="${c.id}" data-th="${c.th}" data-kind="${c.kind}" data-category="${categoryOf(c)}"${hidden ? ' hidden' : ''}>
      <div class="fv-media" data-fv="media">
        <video src="${c.src}" poster="${c.poster}" muted loop playsinline preload="none" aria-label="${esc(c.t)}"></video>
        <span class="fv-tag">${th.tag}</span>
        <button class="fv-shoot" data-act="feedShoot:${c.id}" aria-label="換我拍：開始${esc(th.tag)}挑戰">📸 換我拍</button>
        <button class="fv-play" data-act="feedPlay:${c.id}" aria-label="暫停影片" aria-pressed="false">暫停</button>
        <span class="fv-pop" aria-hidden="true"></span>
      </div>
      <div class="fv-foot">
        <div class="fv-who"><span class="fv-ava${n >= FULL ? ' full' : ''}" aria-hidden="true">${face(c)}</span><div><b>${esc(c.who)}</b><small>${esc(c.t)}</small></div></div>
        <div class="fv-feeding"><button class="fv-feed${n ? ' on' : ''}${n >= FULL ? ' full' : ''}" data-act="feedLike:${c.id}" aria-label="餵${esc(c.who)}一口，已餵 ${n}/${FULL} 口" ${n >= FULL ? 'disabled' : ''}><span class="b" aria-hidden="true">🦴</span><span class="n">${n >= FULL ? '吃飽了' : '餵一口'}</span></button>
        <div class="fv-catch" aria-hidden="true"><span class="fv-treat">🦴</span><span class="fv-pet">${face(c)}</span><span class="fv-ground"></span></div></div>
      </div>
      <div class="fv-meter"><span class="fv-m">${meter(n)}</span><span class="say" role="status">${esc(mood(c, n))}</span></div>
    </div>`;
  }
  function section() {
    const chips = Object.entries(window.BBTrends.categories);
    return `<div class="fv">
      <div class="fv-hd"><div><div class="h">🎞 毛孩影片</div><div class="sub">看可愛瞬間，餵一口讓牠跳起來接！</div></div><span class="tag lt">示範內容</span></div>
      <div class="trend-filters fv-species" role="group" aria-label="影片物種">${[['all', '全部毛孩'], ['dog', '🐶 狗狗'], ['cat', '🐱 貓咪']].map(([k,l]) => `<button class="${st.kind === k ? 'on' : ''}" data-act="feedKind:${k}" aria-pressed="${st.kind === k}">${l}</button>`).join('')}</div>
      <div class="fv-th" role="group" aria-label="影片分類">${chips.map(([k, l]) => `<button class="${st.category === k ? 'on' : ''}" data-act="feedTheme:${k}" aria-pressed="${st.category === k}">${l}</button>`).join('')}</div>
      <div class="fv-row"${CLIPS.some(visible) ? '' : ' hidden'} tabindex="0" aria-label="寵物影片，可用左右方向鍵切換">${CLIPS.map(cardHTML).join('')}</div>
      <div class="fv-nav"${CLIPS.some(visible) ? '' : ' hidden'}><button data-act="feedNav:-1" aria-label="上一支">‹</button><span class="fv-dots"></span><button data-act="feedNav:1" aria-label="下一支">›</button></div>
      <div class="sub fv-credit">上方輪播為 Mixkit 授權素材，非用戶貼文。餵食是動畫互動，只記錄你餵的 0–5 口，不扣點數、不計入健康趨勢。</div>
      <div id="feed-sources">${window.BBTrendUI.socialHTML(st.kind, st.category)}</div>
      <div class="card fv-own"><div class="h">下一支主角，換你家毛孩</div><div class="sub">拍下自己的可愛日常，到回憶冊剪成精華、儲存或分享。分享影片不含健康數值。</div><button class="btn sm" data-act="tab:album">去看我的精華影片</button></div>
    </div>`;
  }

  bb.views.feed = () => bb.hd() + section();

  // ── 互動 ──
  const row = () => document.querySelector('.fv-row');
  const cards = () => [...document.querySelectorAll('.fv-card:not([hidden])')];
  const cardOf = id => document.querySelector(`.fv-card[data-id="${id}"]`);
  const clipOf = id => CLIPS.find(c => c.id === id);
  function feed(id, at) {
    const c = clipOf(id), el = cardOf(id); if (!c || !el) return;
    const n0 = fed(id);
    if (n0 >= FULL) { pop(el, '😋', at); bb.toast(`${c.who}已經吃飽了，看下一支吧`); return; }
    const n = n0 + 1; st.fed[id] = n; keep();
    const btn = el.querySelector('.fv-feed'), ava = el.querySelector('.fv-ava'), stage = el.querySelector('.fv-catch');
    stage.classList.remove('catching'); void stage.offsetWidth; stage.classList.add('catching');
    ava.classList.toggle('full', n >= FULL);
    el.querySelector('.fv-meter .fv-m').innerHTML = meter(n);
    el.querySelector('.fv-meter .say').textContent = mood(c, n);
    btn.classList.add('on'); btn.classList.toggle('full', n >= FULL);
    btn.querySelector('.n').textContent = n >= FULL ? '吃飽了' : '餵一口';
    btn.disabled = n >= FULL;
    btn.setAttribute('aria-label', `餵${c.who}一口，已餵 ${n}/${FULL} 口`);
    pop(el, n >= FULL ? '💛' : '🦴', at);
  }
  // 影片上冒出的大圖示（雙擊或按讚時）
  function pop(el, ch, at) {
    const p = el.querySelector('.fv-pop'); if (!p) return;
    const m = el.querySelector('.fv-media').getBoundingClientRect();
    p.textContent = ch; p.style.left = (at ? at.x - m.left : m.width / 2) + 'px'; p.style.top = (at ? at.y - m.top : m.height / 2) + 'px';
    p.classList.remove('go'); void p.offsetWidth; p.classList.add('go');
  }
  function setFilter(key, value) {
    if (key === 'kind' && !['all', 'dog', 'cat'].includes(value)) return;
    if (key === 'category' && !window.BBTrends.categories[value]) return;
    st[key] = value; keep();
    document.querySelectorAll('.fv-th button,.fv-species button').forEach(b => { const on = b.dataset.act === 'feedTheme:' + st.category || b.dataset.act === 'feedKind:' + st.kind; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    document.querySelectorAll('.fv-card').forEach(el => { const c = clipOf(el.dataset.id); el.hidden = !visible(c); });
    const r = row(), has = CLIPS.some(visible); if (r) { r.hidden = !has; r.scrollTo({ left: 0, behavior: 'auto' }); }
    const nav = document.querySelector('.fv-nav'); if (nav) nav.hidden = !has;
    const sources = document.getElementById('feed-sources'); if (sources) sources.innerHTML = window.BBTrendUI.socialHTML(st.kind, st.category);
    sync();
  }
  // 目前置中的那張卡
  function current() {
    const r = row(); if (!r) return -1;
    const mid = r.scrollLeft + r.clientWidth / 2, cs = cards();
    let best = -1, d = Infinity;
    cs.forEach((el, i) => { const x = el.offsetLeft + el.offsetWidth / 2, dd = Math.abs(x - mid); if (dd < d) { d = dd; best = i; } });
    return best;
  }
  function go(step) {
    const r = row(), cs = cards(), i = current(); if (!r || i < 0) return;
    const el = cs[Math.max(0, Math.min(cs.length - 1, i + step))];
    r.scrollTo({ left: el.offsetLeft - (r.clientWidth - el.offsetWidth) / 2, behavior: 'smooth' });
  }
  // 只播放置中的那支，其他暫停；同步下方小圓點
  function sync() {
    const cs = cards(), i = current(), dots = document.querySelector('.fv-dots');
    document.querySelectorAll('.fv-card video').forEach(v => {
      const on = !document.hidden && cs[i] && cs[i].contains(v) && !v.dataset.userPaused;
      if (on) { if (v.preload !== 'auto') v.preload = 'auto'; const p = v.play(); if (p && p.catch) p.catch(() => { /* 自動播放被擋：留封面圖 */ }); } else if (!v.paused) v.pause();
    });
    if (dots) dots.innerHTML = cs.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('');
  }
  let raf = 0, drag = null;
  const onScroll = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(sync); };
  // 分頁每次重畫都會換掉 DOM：看到新的影片列就接上捲動事件
  function wire() {
    const r = row(); if (!r || r.dataset.wired) return;
    r.dataset.wired = '1';
    r.addEventListener('scroll', onScroll, { passive: true });
    r.addEventListener('keydown', e => { if (e.key === 'ArrowRight') { e.preventDefault(); go(1); } if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); } });
    // 桌面版：滑鼠按住拖曳也能左右滑
    r.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.target.closest('button')) return; drag = { row: r, x: e.clientX, l: r.scrollLeft, moved: false }; r.classList.add('drag'); });
    sync();
  }
  window.addEventListener('pointermove', e => { if (!drag) return; const r = drag.row; const dx = e.clientX - drag.x; if (Math.abs(dx) > 4) drag.moved = true; r.scrollLeft = drag.l - dx; });
  window.addEventListener('pointercancel', () => { if (drag) drag.row.classList.remove('drag'); drag = null; });
  window.addEventListener('pointerup', () => { if (!drag) return; const r = drag.row; const moved = drag.moved; drag = null; r.classList.remove('drag');
      if (moved) { r.dataset.dragged = '1'; setTimeout(() => delete r.dataset.dragged, 50); go(0); } });
  const view = document.getElementById('view');
  if (view) new MutationObserver(wire).observe(view, { childList: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) document.querySelectorAll('.fv-card video').forEach(v => v.pause()); else sync(); });

  // 雙擊影片＝餵一口
  let last = { t: 0, id: null };
  document.addEventListener('click', e => {
    const m = e.target.closest('.fv-media'); if (!m || e.target.closest('button')) return;
    const r = row(); if (r && r.dataset.dragged) return;
    const id = m.closest('.fv-card').dataset.id, now = Date.now();
    if (last.id === id && now - last.t < 320) { feed(id, { x: e.clientX, y: e.clientY }); last = { t: 0, id: null }; return; }
    last = { t: now, id };
  });

  Object.assign(bb.act, {
    feedLike(id) { feed(id, null); },
    feedPlay(id) {
      const el = cardOf(id); if (!el) return;
      const v = el.querySelector('video'), btn = el.querySelector('.fv-play');
      if (v.dataset.userPaused || v.paused) { delete v.dataset.userPaused; const p = v.play(); if (p) p.catch(() => bb.toast('影片暫時無法播放，請稍後再試')); btn.textContent = '暫停'; btn.setAttribute('aria-pressed', 'false'); btn.setAttribute('aria-label', '暫停影片'); }
      else { v.dataset.userPaused = '1'; v.pause(); btn.textContent = '播放'; btn.setAttribute('aria-pressed', 'true'); btn.setAttribute('aria-label', '播放影片'); }
    },
    feedTheme(k) { setFilter('category', k); },
    feedKind(k) { setFilter('kind', k); },
    feedNav(d) { go(+d < 0 ? -1 : 1); },
    feedShoot(id) {
      const c = clipOf(id); if (!c) return;
      document.querySelectorAll('.fv-card video').forEach(v => v.pause());
      bb.act.tab('home'); bb.act.trendGuide(({hide:'sniff',toy:'toy',name:'name',ball:'toy',peek:'peek'})[c.th]);
      bb.toast(`換你拍！${THEMES[c.th].tag}`);
    },
  });
});
