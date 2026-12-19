// 腦力存摺：分析模型（純函式，不依賴畫面，可在 Node 測試）
(function (root) {
  'use strict';

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  // ── 共用常數（只在這裡定義一次）─────────────────────────
  const BIG_BOX = 0.6;        // 身體框超過畫面面積的 60%：不能用來判斷「有沒有移動」或「碰到目標」
  const BREATH_LIMIT = 30;    // 睡眠呼吸：每分鐘超過 30 次才算偏高
  const NAME_SLOW = 3;        // 叫名字：超過 3 秒才開始移動，報告才會提醒檢查聽力
  const BASE_N = 8;           // 建立個體基準需要的有效紀錄數
  const RECENT_N = 4;         // 「最近」＝最後 4 筆的平均
  const STAMP_N = 8;          // 集滿幾個肉球換一次捐贈
  const QUIZ_DAYS = 7;        // 問卷每幾天計點一次
  const REEL_N = 3;           // 累積幾支新影片就自動剪精華
  const REEL_DAYS = 7;        // 或距離最早那支新影片滿幾天
  const f1 = v => (v == null || !Number.isFinite(+v) ? '—' : (+v).toFixed(1));

  // ── 模型 A：挑戰影片 → 行為指標 ─────────────────────────
  // track: [{t, x, y, w, h}]，座標已正規化為 0–1（偵測到毛孩的影格）
  // release: 放開時間（秒）；target: {x, y} 零食位置；totalSamples: 該時段取樣的影格數
  function challengeMetrics(track, release, target, opts = {}) {
    const moveThresh = opts.moveThresh ?? 0.05;   // 起步：離開起點 5% 畫面寬
    const arriveRadius = opts.arriveRadius ?? 0.12;
    const pauseSpeed = opts.pauseSpeed ?? 0.04;   // 每秒移動 < 4% 畫面寬視為停頓
    const pauseMin = opts.pauseMin ?? 0.6;        // 停頓至少 0.6 秒才算一次

    const pts = track.filter(p => p.t >= release).sort((a, b) => a.t - b.t);
    const out = {
      samples: pts.length,
      coverage: opts.totalSamples ? pts.length / opts.totalSamples : null,
      latency: null, arrival: null, efficiency: null, pauses: 0, pauseTime: 0, ok: false,
    };
    if (pts.length < 3) return out;

    const start = pts[0];
    const moved = pts.find(p => dist(p, start) > moveThresh);
    if (moved) out.latency = moved.t - release;

    // 到達：身體中心夠近，或目標點落在身體框的中央八成範圍內（毛孩在畫面裡很大時，中心離食盆還有半個身長）
    // 身體框蓋住大半個畫面時（毛孩貼著鏡頭、或整個畫面就是牠），「目標在框裡」不代表牠走到了：只看中心距離
    const bigBox = opts.bigBox ?? BIG_BOX, big = p => (p.w || 0) * (p.h || 0) > bigBox;
    const inside = (p, q) => p.w && p.h && !big(p) && Math.abs(p.x - q.x) < p.w * 0.4 && Math.abs(p.y - q.y) < p.h * 0.4;
    const reach = p => (big(p) ? arriveRadius : Math.max(arriveRadius, 0.35 * Math.min(p.w || 0, p.h || 0)));
    const near = p => dist(p, target) < reach(p) || inside(p, target);
    // 另一種到達：身體框碰到目標，而且停在那裡至少 0.6 秒（頭伸過去吃，但身體中心還有一段距離；跑過去不停的不算）
    const touch = p => p.w && p.h && !big(p) && Math.abs(p.x - target.x) < p.w * 0.55 && Math.abs(p.y - target.y) < p.h * 0.55;
    let stayIdx = -1;
    for (let i = 0; i < pts.length && stayIdx < 0; i++) {
      if (!touch(pts[i])) continue; let j = i;
      while (j + 1 < pts.length && touch(pts[j + 1]) && pts[j + 1].t - pts[j].t < 0.5 && dist(pts[j + 1], pts[i]) < 0.06) j++;
      if (pts[j].t - pts[i].t >= 0.6) stayIdx = i;
    }
    let arriveIdx = pts.findIndex(near);
    if (stayIdx >= 0 && (arriveIdx < 0 || stayIdx < arriveIdx)) arriveIdx = stayIdx;
    const endIdx = arriveIdx >= 0 ? arriveIdx : pts.length - 1;
    if (arriveIdx >= 0) { out.arrival = pts[arriveIdx].t - release; out.ok = true; }
    // 放開時牠已經在走或就在目標旁邊：起步時間沒有意義，不給數字
    if (out.ok && out.latency != null && out.latency >= out.arrival) out.latency = null;

    let pathLen = 0;
    let pauseRun = 0;
    for (let i = 1; i <= endIdx; i++) {
      const d = dist(pts[i], pts[i - 1]);
      const dt = pts[i].t - pts[i - 1].t || 1e-6;
      pathLen += d;
      const afterStart = moved && pts[i].t > moved.t;
      if (afterStart && d / dt < pauseSpeed) {
        pauseRun += dt;
      } else {
        if (pauseRun >= pauseMin) { out.pauses++; out.pauseTime += pauseRun; }
        pauseRun = 0;
      }
    }
    if (pauseRun >= pauseMin) { out.pauses++; out.pauseTime += pauseRun; }
    const straight = dist(start, arriveIdx >= 0 ? target : pts[endIdx]);
    out.efficiency = pathLen > 0 ? Math.min(1, straight / pathLen) : null;

    // 藏零食挑戰：先走向哪個杯子（記憶是否正確）
    if (opts.distractor) {
      const nearD = p => dist(p, opts.distractor) < reach(p) || inside(p, opts.distractor);
      const firstT = pts.findIndex(near), firstD = pts.findIndex(nearD);
      // 兩個杯子同時算「靠近」時，看身體中心離哪一個比較近
      const tie = firstT >= 0 && firstT === firstD ? (dist(pts[firstT], target) <= dist(pts[firstT], opts.distractor) ? 'correct' : 'wrong') : null;
      out.firstChoice = firstT < 0 && firstD < 0 ? null : tie || ((firstD < 0 || (firstT >= 0 && firstT < firstD)) ? 'correct' : 'wrong');
    }
    // 新玩具挑戰：靠近後停留多久
    if (arriveIdx >= 0) {
      let stay = 0;
      for (let i = arriveIdx + 1; i < pts.length; i++) if (near(pts[i])) stay += pts[i].t - pts[i - 1].t;
      out.stay = stay;
    }
    return out;
  }

  // ── 模型 D：睡眠呼吸次數（非接觸，從胸口區域的畫面起伏估計）────
  // signal：每格一個數值（亮度或位移）；fps：取樣頻率
  // 方法：去除緩慢漂移 → 自相關 → 在每分鐘 8–70 次的範圍找最強週期
  function estimateRate(signal, fps, opts = {}) {
    const minBpm = opts.minBpm ?? 8, maxBpm = opts.maxBpm ?? 70;
    const n = signal.length;
    if (n < fps * 8) return { bpm: null, confidence: 0 };
    const win = Math.max(3, Math.round(fps * 4));
    const detr = signal.map((v, i) => {
      let s = 0, c = 0;
      for (let j = Math.max(0, i - win); j <= Math.min(n - 1, i + win); j++) { s += signal[j]; c++; }
      return v - s / c;
    });
    const sm = detr.map((v, i) => (detr[i - 1] ?? v) * 0.25 + v * 0.5 + (detr[i + 1] ?? v) * 0.25);
    const mean = sm.reduce((a, b) => a + b, 0) / n;
    const x = sm.map(v => v - mean);
    const var0 = x.reduce((a, b) => a + b * b, 0) || 1e-9;
    const minLag = Math.max(2, Math.floor(fps * 60 / maxBpm)), maxLag = Math.min(n - 2, Math.ceil(fps * 60 / minBpm));
    const acf = [];
    for (let lag = 0; lag <= maxLag; lag++) {
      let s = 0; for (let i = 0; i + lag < n; i++) s += x[i] * x[i + lag];
      acf[lag] = s / var0 * n / (n - lag);
    }
    // 找所有局部高峰；為避免抓到兩倍週期，取「夠高（≥ 最高峰的 85%）」中最短的那個
    const peaks = [];
    for (let lag = minLag; lag <= maxLag; lag++) {
      if (acf[lag] > acf[lag - 1] && acf[lag] >= (acf[lag + 1] ?? -1) && acf[lag] > 0) peaks.push(lag);
    }
    const top = Math.max(-1, ...peaks.map(l => acf[l]));
    const bestLag = peaks.find(l => acf[l] >= 0.85 * top) ?? null;
    const best = bestLag == null ? 0 : acf[bestLag];
    if (bestLag == null) return { bpm: null, confidence: 0 };
    // 拋物線內插讓週期更精確
    const a = acf[bestLag - 1], b = acf[bestLag], c = acf[bestLag + 1] ?? b;
    const off = (a - 2 * b + c) !== 0 ? 0.5 * (a - c) / (a - 2 * b + c) : 0;
    const period = (bestLag + off) / fps;
    const bpm = 60 / period;
    // edge：估計值落在可量測範圍上下限的 10% 以內。這通常是演算法「撞到邊界」而不是真的呼吸，呼叫端應該當成訊號不清楚
    return { bpm, confidence: Math.max(0, Math.min(1, best)), periodSec: period, edge: bpm <= minBpm * 1.1 || bpm >= maxBpm * 0.9, minBpm, maxBpm };
  }

  // 從一連串胸口區域的灰階影像算出兩種訊號：平均亮度、垂直位移
  function chestSignals(frames, w, h) {
    // frames: Array<Uint8ClampedArray | number[]>（灰階，長度 w*h）
    const bright = [], shift = [];
    const prof = f => { const p = new Float32Array(h); for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) s += f[y * w + x]; p[y] = s / w; } return p; };
    const ref = prof(frames[0]);
    const maxS = Math.max(2, Math.round(h * 0.08));
    frames.forEach(f => {
      let s = 0; for (let i = 0; i < f.length; i++) s += f[i]; bright.push(s / f.length);
      const p = prof(f);
      let bestS = 0, bestE = Infinity;
      for (let d = -maxS; d <= maxS; d++) {
        let e = 0, c = 0;
        for (let y = maxS; y < h - maxS; y++) { const yy = y + d; e += Math.abs(p[yy] - ref[y]); c++; }
        e /= c; if (e < bestE) { bestE = e; bestS = d; }
      }
      shift.push(bestS);
    });
    return { bright, shift };
  }

  // ── 模型 B：個體基準線 + 持續偏離偵測 ───────────────────
  // 用前 n 週建立「牠自己」的基準（中位數 + MAD，抗離群值），
  // 之後每週算 z 分數，再用 EWMA 平滑；連續 k 週超過門檻才警示，避免單次誤判。
  function median(a) { if (!a || !a.length) return 0; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }

  // ── 偏離的判斷：全 App 只用這一套（存摺、圖表、報告、照護計畫都讀 seriesState 的結果）──
  // 每一筆讀數先分成「超出」(out) 或「沒超出」：有基準的指標＝比平常範圍的上緣還高（變慢／變多）；睡眠呼吸＝那一天高於門檻。
  // 一段偏離 (episode)＝連續 3 筆以上都超出；start＝那一串的第一筆，end＝最後一筆。
  // 目前的狀態只看最新的幾筆：
  //   alert（持續偏離）：最新 3 筆都超出（＝有一段偏離延續到最新一筆）。↑、建議看獸醫、報告第四節、照護計畫只在這個狀態出現。
  //   watch（留意中）：不是 alert，而且「最新一筆超出」或「最新 4 筆裡有 2 筆以上超出」。
  //                    已經結束、而且後面接著 2 筆沒超出的那一段偏離，不再算進這 4 筆（否則「偏離 3 次後連續 2 次沒超出」永遠回不到 normal）。
  //   normal：其他情況。只有這個狀態可以寫「平常／穩定／已回到平常範圍」。
  // past＝所有已經結束的偏離（不只最後一段），是歷史；k4 / n4＝最新 n4 筆裡有 k4 筆超出（照實數，給「留意中」的句子用）。
  const RUN_N = 3, WATCH_N = 4;
  // brk[i]＝第 i 筆和前一筆之間有中斷（睡眠呼吸：兩個量測日不是相鄰的日曆日），連續的一串到這裡就斷
  function seriesState(out, brk) {
    const n = out.length, eps = []; let s = -1;
    const close = i => { if (s >= 0 && i - s >= RUN_N) eps.push({ start: s, end: i - 1 }); s = -1; };
    for (let i = 0; i <= n; i++) { if (i < n && out[i]) { if (s >= 0 && brk && brk[i]) close(i); if (s < 0) s = i; } else close(i); }
    const now = eps.length && eps[eps.length - 1].end === n - 1 ? eps[eps.length - 1] : null, past = eps.filter(e => e !== now);
    const settled = e => e.end <= n - 3 && !out[e.end + 1] && !out[e.end + 2];
    let k = 0, k4 = 0; const n4 = Math.min(WATCH_N, n);
    for (let i = n - n4; i < n; i++) if (out[i]) { k4++; if (!past.some(e => settled(e) && i >= e.start && i <= e.end)) k++; }
    const state = now ? 'alert' : n && (out[n - 1] || k >= 2) ? 'watch' : 'normal';
    return { state, episodes: eps, now, past, k4, n4, out, alertIdx: now ? now.start : null };
  }
  // 個體基準：前 n 筆有效讀數的中位數 ± BAND_K 個（抗離群的）標準差＝平常範圍。
  // 標準差至少是中位數的 8%；次數型的指標（例如夜間踱步）另外給 minSd，否則基準期剛好都一樣時，多 1 次就會被當成超出。
  const BAND_K = 2;
  function baselineDrift(values, opts = {}) {
    const n = opts.baselineN ?? BASE_N, dir = opts.direction ?? 1; // dir 1：數值越大越差
    const base = values.slice(0, n);
    const med = median(base);
    const mad = median(base.map(v => Math.abs(v - med))) * 1.4826;
    const sd = Math.max(mad, Math.abs(med) * 0.08, opts.minSd || 0, 1e-6);
    const band = [med - BAND_K * sd, med + BAND_K * sd];
    const out = values.map((v, i) => i >= n && (dir > 0 ? v > band[1] : v < band[0])); // 基準期的那幾筆不判斷
    const recent = values.slice(-RECENT_N);
    const recentMean = recent.reduce((s, v) => s + v, 0) / recent.length;
    return { median: med, sd, band, recentMean, last: values[values.length - 1], changePct: med < 0.05 || !Number.isFinite((recentMean - med) / med) ? null : (recentMean - med) / med, ...seriesState(out) };
  }
  // 絕對門檻（睡眠呼吸：一天一個值，高於 limit 就是超出）。狀態的定義同上：連續 3 天超出而且包含最新一天＝alert
  function absoluteThreshold(values, limit, brk) { return { limit, ...seriesState(values.map(v => v > limit), brk) }; }

  // 日彙總保留原始精度；只在顯示時格式化，避免 30.4 變 30 而漏掉門檻。
  function recordDay(at) {
    const d = new Date(at); if (!Number.isFinite(+d)) return null;
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  }
  function dailyBreathing(items) {
    const byDay = {};
    for (const r of items || []) {
      if (r.kind !== 'breath' || r.synthetic || !Number.isFinite(r.bpm) || r.bpm < 5 || r.bpm > 120) continue;
      const day = recordDay(r.at); if (day) (byDay[day] = byDay[day] || []).push(r.bpm);
    }
    const dates = Object.keys(byDay).sort();
    return { dates, values: dates.map(d => median(byDay[d])) };
  }
  // 每個有效紀錄日取最後一次；品質不合格、娛樂片與合成片都不推斷表現。
  // 連續三個紀錄日沒到達只作「留意」，不給失智分數，也不偽造時間值。
  function completionState(items) {
    const byDay = new Map();
    for (const r of [...(items || [])].sort((a, b) => +new Date(a.at) - +new Date(b.at))) {
      if (r.kind !== 'clip' || r.ch !== 'hide' || r.synthetic || !r.q || r.q.bad || !Number.isFinite(r.q.pct) || r.q.pct < 60 || !r.m || !(r.m.samples >= 6) || typeof r.m.ok !== 'boolean') continue;
      const day = recordDay(r.at); if (day) byDay.set(day, { day, missed: keyValue('hide', r.m) == null });
    }
    const days = [...byDay.values()]; let run = 0;
    for (let i = days.length - 1; i >= 0 && days[i].missed; i--) run++;
    return { state: run >= 3 ? 'watch' : 'normal', run, dates: run ? days.slice(-run).map(d => d.day) : [], totalDays: days.length };
  }

  // ── 模型 C：腦力問卷計分 ───────────────────────────────
  // 本原型自編的題目，依 DISHAA 的行為面向分組；分級門檻是示範值，尚未經臨床驗證。正式版將改用已發表並可授權使用的量表
  // 每一題都是一句完整的問句；{n} 會換成毛孩的名字（quizText）
  const QUIZ = [
    { d: '迷失方向', q: '最近，{n}會在熟悉的家裡迷路，或卡在角落、家具後面出不來嗎？' },
    { d: '迷失方向', q: '最近，{n}會盯著牆壁或空處發呆嗎？' },
    { d: '迷失方向', q: '最近，{n}會走到門的另一邊（門軸那一側）等開門嗎？' },
    { d: '社交互動', q: '最近，家人回家時，{n}會沒什麼反應、不過來迎接嗎？' },
    { d: '社交互動', q: '最近，{n}會對家人愛理不理，或是反過來一直黏著、跟前跟後嗎？' },
    { d: '睡眠週期', q: '最近，{n}會白天睡很多、晚上反而醒著嗎？' },
    { d: '睡眠週期', q: '最近，{n}會在半夜叫、哭或來回走動嗎？' },
    { d: '居家習慣', q: '最近，{n}會在不該上廁所的地方大小便嗎（原本已經學會）？' },
    { d: '學習記憶', q: '最近，叫{n}的名字或下熟悉的指令時，牠會反應變慢或沒有反應嗎？' },
    { d: '學習記憶', q: '最近，{n}會認不出熟悉的人或其他寵物嗎？' },
    { d: '活動量', q: '最近，{n}會沒有目的地來回踱步或繞圈嗎？' },
    { d: '活動量', q: '最近，{n}會對玩具或散步提不起興趣嗎？' },
    { d: '焦慮', q: '最近，和你分開時，{n}會特別焦慮，或對聲音變得很敏感嗎？' },
  ];
  const quizText = (i, name, kind) => (QUIZ[i] ? QUIZ[i].q.split('{n}').join(name).split('玩具或散步').join(kind === 'cat' ? '玩具或遊戲' : '玩具或散步') : '');
  // 次數的寫法：單次觀察是整數（cnt）；平均、中位數一律寫一位小數並且寫出「平均／中位數」兩個字（用 f1），不混著寫
  const cnt = v => (v == null || !Number.isFinite(+v) ? '—' : String(Math.round(+v)));
  const FREQ = ['從來沒有', '一個月一次', '一週一次', '一週好幾天', '幾乎每天'];

  function scoreQuiz(answers) {
    const total = answers.reduce((s, v) => s + v, 0);
    const byDomain = {};
    QUIZ.forEach((item, i) => { byDomain[item.d] = (byDomain[item.d] || 0) + (answers[i] || 0); });
    const tier = total >= 25 ? 'bad' : total >= 13 ? 'warn' : 'ok';
    // tierName＝這一級叫什麼；advice＝建議（不重複前面的名稱，畫面上兩個會接在一起）
    const tierName = { ok: '目前穩定', warn: '有一些變化', bad: '變化明顯' }[tier];
    const advice = { ok: '繼續每週挑戰就好', warn: '建議持續觀察，下次看診時和獸醫討論', bad: '建議帶腦力存摺報告就醫評估' }[tier];
    return { total, max: QUIZ.length * 4, byDomain, tier, tierName, advice };
  }

  // ── 示範資料 ───────────────────────────────────────────
  function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }
  function gauss(r) { return Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r()); }

  function demoHistory(weeks = 40) {
    const r = rng(42);
    const start = new Date('2026-03-02');
    const dates = [], latency = [], pacing = [], resp = [];
    for (let i = 0; i < weeks; i++) {
      const d = new Date(start); d.setDate(d.getDate() + 7 * i);
      dates.push(d.toISOString().slice(0, 10));
      latency.push(+(3.2 + 0.35 * gauss(r) + (i > 26 ? 0.38 * (i - 26) : 0)).toFixed(1));
      pacing.push(Math.max(0, +(2 + 0.8 * gauss(r) + (i > 28 ? 0.55 * (i - 28) : 0)).toFixed(1)));
      resp.push(Math.round(20 + 1.6 * gauss(r)));
    }
    return { dates, latency, pacing, resp };
  }

  // 示範影片的移動軌跡（年輕：直接走過去；年長：猶豫、繞路）
  function demoTrack(older = true) {
    const r = rng(older ? 7 : 3);
    const pts = [];
    const start = { x: 0.18, y: 0.78 }, target = { x: 0.74, y: 0.32 };
    const release = 1.0;
    const plan = older
      ? [[0, start], [1.0, start], [2.6, start], [4.2, { x: 0.40, y: 0.70 }], [5.6, { x: 0.42, y: 0.66 }], [6.8, { x: 0.30, y: 0.42 }], [8.6, { x: 0.52, y: 0.30 }], [9.8, { x: 0.53, y: 0.31 }], [11.2, target], [12.5, target]]
      : [[0, start], [1.0, start], [1.6, start], [3.4, { x: 0.50, y: 0.52 }], [4.6, target], [6, target]];
    const lerp = (a, b, f) => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
    const at = t => {
      for (let i = 1; i < plan.length; i++) if (t <= plan[i][0]) {
        const [t0, p0] = plan[i - 1], [t1, p1] = plan[i];
        return lerp(p0, p1, (t - t0) / (t1 - t0 || 1));
      }
      return plan[plan.length - 1][1];
    };
    const dur = plan[plan.length - 1][0];
    for (let t = 0; t <= dur + 1e-9; t += 0.2) {
      if (r() < 0.06) continue; // 模擬偶爾偵測不到
      const p = at(t);
      pts.push({ t: +t.toFixed(2), x: p.x + 0.004 * gauss(r), y: p.y + 0.004 * gauss(r), w: 0.18, h: 0.16 });
    }
    return { track: pts, release, target, duration: dur, at };
  }

  // ── 挑戰定義：名稱、玩法、標記提示、顯示哪些指標、指標叫什麼，全部只寫在這裡 ──
  // 示範動畫、真實影片結果、自動字幕、存摺、報告都讀這一份
  const MISS = '沒到達';
  const CHALLENGES = {
    hide: { name: '藏零食挑戰', chip: '藏零食', emoji: '🥤', ability: '短期記憶',
      short: '把零食藏進杯子，等 20 秒再放開，拍下牠找零食的樣子。',
      steps: nm => ['兩個杯子放在前方約 1.5 公尺，左右相距 1.2 公尺', `讓${nm}看著你把零食藏進其中一個杯子`, '等 20 秒，再放開牠'],
      release: '拖到你放開牠的那一刻', marks: ['有零食的杯子', '空杯'], need: 1,
      key: 'arrival', metrics: ['arrival', 'firstChoice', 'efficiency', 'pauses'],
      labels: { arrival: '找到零食時間', firstChoice: '先選的杯子', efficiency: '路線直接程度', pauses: '途中停頓' },
      caption: (m, t) => (m.ok ? `${t} 秒找到零食！` : '這次沒找到') },
    detour: { name: '繞路挑戰', chip: '繞路', emoji: '🧺', ability: '推理與解決問題',
      short: '零食放在洗衣籃後面，看牠會不會繞過去。',
      steps: nm => ['把洗衣籃或椅子橫放當障礙物', `讓${nm}看到零食放在障礙物後面`, '放開牠，不要用手指引'],
      release: '拖到你放開牠的那一刻', marks: ['零食的位置'], need: 1,
      key: 'arrival', metrics: ['arrival', 'pauses', 'efficiency', 'latency'],
      labels: { arrival: '拿到零食時間', pauses: '途中停頓', efficiency: '路線直接程度', latency: '起步反應' },
      caption: (m, t) => (m.ok ? `繞路成功！${t} 秒` : '這次卡住了') },
    name: { name: '叫名字回頭挑戰', chip: '叫名字', emoji: '📣', ability: '注意力與反應',
      short: '手機先架好，趁牠在做自己的事時叫一次名字，看牠多久開始朝你移動。',
      steps: nm => ['手機靠牆立好或請家人拿著，讓' + nm + '和「你站的位置」都在畫面裡（自己手拿著拍不到，沒辦法量）', `等${nm}在做自己的事，你站到 3 公尺外`, '用平常的語氣叫一次名字，然後站著不動'],
      note: '量的是「聽到名字後多久開始朝你移動」，不是轉頭。牠只轉頭看你、沒有走過來時，這次會記成「無法判定」。',
      release: '拖到你叫牠名字的那一刻', marks: ['你站的位置'], need: 1,
      key: 'latency', metrics: ['latency', 'arrival', 'efficiency', 'pauses'],
      labels: { latency: '反應時間', arrival: '走到你身邊', efficiency: '路線直接程度', pauses: '途中停頓' },
      hint: { latency: '聽到名字後多久開始朝你移動' },
      caption: (m, t) => (m.latency == null ? '聽到了嗎？' : `叫名字 ${t} 秒就出發`) },
    toy: { name: '新玩具挑戰', chip: '新玩具', emoji: '🧸', ability: '好奇心與探索',
      short: '放一個沒玩過的玩具，看牠多久去探索。',
      steps: () => ['準備一個牠沒看過的玩具', '放在牠看得到的地方', '退到旁邊，不要引導'],
      release: '拖到你放下玩具的那一刻', marks: ['玩具的位置'], need: 1,
      key: 'arrival', metrics: ['arrival', 'stay', 'latency', 'pauses'],
      labels: { arrival: '多久靠近', stay: '停留時間', latency: '起步反應', pauses: '途中停頓' },
      caption: () => '新玩具研究員' },
  };
  // 關鍵指標的數值（沒到達／無法判定時是 null，不會進入時間序列）
  function keyValue(ch, m) {
    const c = CHALLENGES[ch] || CHALLENGES.hide;
    if (!m) return null;
    if (c.key === 'latency') return typeof m.latency === 'number' ? m.latency : null;
    return m.ok && typeof m.arrival === 'number' ? m.arrival : null;
  }
  function metricText(k, m) {
    if (k === 'arrival') return m.ok ? (Number.isFinite(m.arrival) ? f1(m.arrival) + ' 秒' : '—') : MISS;
    if (k === 'latency') return typeof m.latency === 'number' ? f1(m.latency) + ' 秒' : '無法判定';
    if (k === 'efficiency') return Number.isFinite(m.efficiency) ? Math.round(m.efficiency * 100) + '%' : '—';
    if (k === 'pauses') return (Number.isFinite(m.pauses) && m.pauses > 0 ? Math.round(m.pauses) : 0) + ' 次';
    if (k === 'firstChoice') return m.firstChoice === 'correct' ? '✓ 選對' : m.firstChoice === 'wrong' ? '✗ 空杯' : '—';
    if (k === 'stay') return m.ok ? f1(Number.isFinite(m.stay) ? m.stay : 0) + ' 秒' : '—';
    return '—';
  }
  // 結果畫面的四格：[[數值文字, 標籤, 指標代號]]
  function metricCells(ch, m) { const c = CHALLENGES[ch] || CHALLENGES.hide; return c.metrics.map(k => [metricText(k, m), c.labels[k], k]); }
  const keyText = (ch, m) => metricText((CHALLENGES[ch] || CHALLENGES.hide).key, m);
  function caption(ch, m) { const c = CHALLENGES[ch] || CHALLENGES.hide, v = keyValue(ch, m); return c.caption(m, f1(v)); }

  // ── 影片品質門檻與「未計入」的說明：示範動畫和真實影片共用 ──────
  const QUALITY = { dark: 55, coverage: 0.6, shake: 6, multi: 0.3, moved: 0.08, minSec: 2, minFrames: 6, maxSec: 45, bigBox: BIG_BOX };
  const REJECT = {
    short: { label: '影片太短', title: () => '影片太短', cap: nm => `${nm}的一瞬間`,
      tips: ['至少拍 2 秒以上，建議從放開前幾秒一路拍到牠停下來', '換一支完整的影片再試一次'] },
    shake: { label: '鏡頭晃動', title: () => '鏡頭一直在動，時間算不準', cap: nm => `${nm}的搖滾現場`,
      tips: ['手機靠牆立著，或放在椅子上', '往後退一步，讓起點和目標都入鏡', '不用跟拍，讓牠自己走進畫面'] },
    dark: { label: '太暗', title: () => '畫面太暗，AI 看不清楚', cap: nm => `${nm}的神祕暗黑風`,
      tips: ['開燈，或改在白天靠窗的位置拍', '不要背對窗戶，逆光時毛孩會變成黑影', '深色毛孩配淺色地板或墊子，比較好辨識'] },
    out: { label: '跑出畫面', title: nm => `${nm}常常不在畫面裡`, cap: nm => `${nm}：我先下班了`,
      tips: ['手機往後退一步，讓起點和終點都在畫面裡', '手機靠牆立著或請家人拿，不要跟著牠移動', '把其他毛孩和玩具先帶開'] },
    atgoal: { label: '放開時已經在零食旁', title: nm => `放開的那一刻，${nm}已經在零食旁邊了`, cap: nm => `${nm}：我早就到了`,
      tips: ['把「放開」拖到你真的放手的那一刻', '或是重新點一次零食的位置', '拍的時候先讓牠在起點等，放開後再讓牠出發'] },
    nopet: { label: '沒興趣', title: nm => `${nm}這次沒有移動`, cap: nm => `${nm}：今天不想上班`,
      tips: ['改在飯前玩，或換一種牠更愛的零食', '換另一個挑戰試試', '沒興趣的次數會記在存摺的「參與度」；連續好幾次也值得告訴獸醫'] },
  };
  // why：這一次實際量到的數字說明，由呼叫端提供
  function reject(kind, nm, why) { const r = REJECT[kind]; return { bad: kind, label: r.label, title: r.title(nm), why, tips: r.tips, cap: r.cap(nm) }; }
  // 藏零食、繞路：放開後不到 AT_GOAL 秒就「到達」＝放開時牠本來就在零食旁，量到的不是找零食的時間 → 不計入（atgoal）
  const AT_GOAL = 0.3, atGoal = (ch, m) => (ch === 'hide' || ch === 'detour') && !!m && m.ok === true && typeof m.arrival === 'number' && m.arrival < AT_GOAL;
  const rejectLabel = kind => (REJECT[kind] ? REJECT[kind].label : '影片品質不足'); // 不認得的原因（舊版或壞掉的紀錄）給一個說得通的標籤

  // 第三種訊號：挑出框內起伏最大的像素，對齊正負號後平均（對細微起伏較敏感）
  function pixelSignal(frames, w, h, fps) {
    const n = frames.length, win = Math.round(fps * 2), series = [];
    for (let p = 0; p < w * h; p++) {
      const s = new Float32Array(n); for (let t = 0; t < n; t++) s[t] = frames[t][p];
      const d = new Float32Array(n); let v = 0;
      for (let t = 0; t < n; t++) { let a = 0, c = 0; for (let j = Math.max(0, t - win); j <= Math.min(n - 1, t + win); j++) { a += s[j]; c++; } d[t] = s[t] - a / c; v += d[t] * d[t]; }
      series.push({ d, v });
    }
    series.sort((a, b) => b.v - a.v);
    const top = series.slice(0, Math.max(10, Math.floor(series.length * 0.2))), ref = top[0].d, agg = new Array(n).fill(0);
    for (const { d } of top) {
      let c = 0; for (let t = 0; t < n; t++) c += d[t] * ref[t];
      const sg = c >= 0 ? 1 : -1, sd = Math.sqrt(d.reduce((a, b) => a + b * b, 0) / n) || 1;
      for (let t = 0; t < n; t++) agg[t] += sg * d[t] / sd;
    }
    return agg;
  }

  const api = { recordDay, dailyBreathing, completionState, AT_GOAL, atGoal, BAND_K, BIG_BOX, BREATH_LIMIT, NAME_SLOW, BASE_N, RECENT_N, STAMP_N, QUIZ_DAYS, REEL_N, REEL_DAYS, f1, MISS, QUALITY, REJECT, reject, rejectLabel, keyValue, keyText, metricCells, metricText, caption, CHALLENGES, estimateRate, chestSignals, pixelSignal, challengeMetrics, baselineDrift, absoluteThreshold, seriesState, scoreQuiz, QUIZ, quizText, cnt, FREQ, demoHistory, demoTrack, median };
  if (typeof module !== 'undefined') module.exports = api; else root.BrainModel = api;
})(this);
