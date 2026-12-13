// 腦力存摺：分析模型（純函式，不依賴畫面，可在 Node 測試）
(function (root) {
  'use strict';

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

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

    const near = p => {
      const r = Math.max(arriveRadius, 0.35 * Math.min(p.w || 0, p.h || 0));
      return dist(p, target) < r;
    };
    const arriveIdx = pts.findIndex(near);
    const endIdx = arriveIdx >= 0 ? arriveIdx : pts.length - 1;
    if (arriveIdx >= 0) { out.arrival = pts[arriveIdx].t - release; out.ok = true; }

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
      const nearD = p => dist(p, opts.distractor) < Math.max(arriveRadius, 0.35 * Math.min(p.w || 0, p.h || 0));
      const firstT = pts.findIndex(near), firstD = pts.findIndex(nearD);
      out.firstChoice = firstT < 0 && firstD < 0 ? null : (firstD < 0 || (firstT >= 0 && firstT <= firstD)) ? 'correct' : 'wrong';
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
    return { bpm: 60 / period, confidence: Math.max(0, Math.min(1, best)), periodSec: period };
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
  function median(a) { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }

  function baselineDrift(values, opts = {}) {
    const n = opts.baselineN ?? 8, lambda = opts.lambda ?? 0.3, zLimit = opts.zLimit ?? 2, k = opts.k ?? 3;
    const dir = opts.direction ?? 1; // 1：數值越大越差
    const base = values.slice(0, n);
    const med = median(base);
    const mad = median(base.map(v => Math.abs(v - med))) * 1.4826;
    const sd = Math.max(mad, Math.abs(med) * 0.08, 1e-6);
    let ewma = 0, run = 0, alertIdx = null;
    const z = [], e = [];
    values.forEach((v, i) => {
      const zi = dir * (v - med) / sd;
      z.push(zi);
      ewma = i < n ? 0 : lambda * zi + (1 - lambda) * ewma;
      e.push(ewma);
      if (i >= n && ewma > zLimit) { run++; if (run >= k && alertIdx === null) alertIdx = i - k + 1; }
      else run = 0;
    });
    const recent = values.slice(-4);
    const recentMean = recent.reduce((s, v) => s + v, 0) / recent.length;
    return { median: med, sd, band: [med - 2 * sd, med + 2 * sd], z, ewma: e, alertIdx, recentMean, changePct: (recentMean - med) / med };
  }

  // 絕對門檻（例：睡眠呼吸次數持續 > 30 次／分）
  function absoluteThreshold(values, limit, k = 3) {
    let run = 0;
    for (let i = 0; i < values.length; i++) {
      if (values[i] > limit) { run++; if (run >= k) return i - k + 1; } else run = 0;
    }
    return null;
  }

  // ── 模型 C：腦力問卷計分 ───────────────────────────────
  // 自行撰寫的題目，參考 DISHAA 六大構面；門檻為示範用，正式版改用經驗證量表（如 CADES 飼主版）
  const QUIZ = [
    { d: '迷失方向', q: '在熟悉的家裡，好像迷路、卡在角落或家具後面出不來？' },
    { d: '迷失方向', q: '盯著牆壁或空處發呆？' },
    { d: '迷失方向', q: '走到門錯的那一邊（門軸那側）等開門？' },
    { d: '社交互動', q: '家人回家時，牠的反應比以前少？' },
    { d: '社交互動', q: '和家人的互動方式明顯改變（變冷淡或異常黏人）？' },
    { d: '睡眠週期', q: '白天睡很多，晚上反而醒著？' },
    { d: '睡眠週期', q: '半夜叫、哭或來回走動？' },
    { d: '居家習慣', q: '在不該的地方大小便（原本已經學會）？' },
    { d: '學習記憶', q: '叫名字或熟悉的指令，反應變慢或沒反應？' },
    { d: '學習記憶', q: '認不出熟悉的人或其他寵物？' },
    { d: '活動量', q: '沒有目的地來回踱步或繞圈？' },
    { d: '活動量', q: '對玩具、散步的興趣變少？' },
    { d: '焦慮', q: '和你分開時更焦慮，或對聲音變得很敏感？' },
  ];
  const FREQ = ['從來沒有', '一個月一次', '一週一次', '一週好幾天', '幾乎每天'];

  function scoreQuiz(answers) {
    const total = answers.reduce((s, v) => s + v, 0);
    const byDomain = {};
    QUIZ.forEach((item, i) => { byDomain[item.d] = (byDomain[item.d] || 0) + (answers[i] || 0); });
    const tier = total >= 25 ? 'bad' : total >= 13 ? 'warn' : 'ok';
    const tierText = { ok: '目前沒有明顯變化，繼續每週挑戰', warn: '有一些變化，建議持續觀察並在下次看診時和獸醫討論', bad: '變化明顯，建議帶腦力存摺報告就醫評估' }[tier];
    return { total, max: QUIZ.length * 4, byDomain, tier, tierText };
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

  const CHALLENGES = {
    hide: { name: '藏零食挑戰', emoji: '🥤', ability: '短期記憶', event: '放開時間', marks: ['零食的杯子', '空杯子'], how: '兩個杯子放在前方約 1.5 公尺、左右各 60 公分。讓毛孩看著你把零食藏進其中一個，等 20 秒再放開（參考 Dog Aging Project 的在家測驗）。' },
    detour: { name: '繞路挑戰', emoji: '🧺', ability: '推理與解決問題', event: '放開時間', marks: ['零食位置'], how: '把零食放在透明障礙物（洗衣籃、椅子）後面，毛孩必須繞過去才拿得到。' },
    name: { name: '叫名字回頭挑戰', emoji: '📣', ability: '注意力與反應', event: '叫名字的時間', marks: [], how: '毛孩背對你、在做自己的事時，在 3 公尺外叫牠的名字一次。' },
    toy: { name: '新玩具挑戰', emoji: '🧸', ability: '好奇心與探索', event: '放下玩具的時間', marks: ['玩具位置'], how: '在牠看得到的地方放一個從沒玩過的玩具，不要引導牠。' },
  };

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

  const api = { CHALLENGES, estimateRate, chestSignals, pixelSignal, challengeMetrics, baselineDrift, absoluteThreshold, scoreQuiz, QUIZ, FREQ, demoHistory, demoTrack, median };
  if (typeof module !== 'undefined') module.exports = api; else root.BrainModel = api;
})(this);
