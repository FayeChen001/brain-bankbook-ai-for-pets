// 腦力存摺：真實影片管線（不是模擬）
// 1) 瀏覽器內物件偵測（COCO-SSD, Apache-2.0）→ 追蹤 → 行為指標
// 2) 用畫面像素實際量測亮度、晃動、幾隻毛孩 → 品質把關
// 3) 依追蹤結果挑精華片段、自動置中裁成直式、合成配樂 → 輸出短影音檔
// 4) IndexedDB 回憶冊：影片、精華、照片、日記
(function () {
  'use strict';
  const M = window.BrainModel;
  const R = {};
  const median = M.median, f1 = M.f1; // 共用 model.js 的那一份
  const wait = ms => new Promise(r => setTimeout(r, ms));
  // 流程被使用者中斷（返回、切換分頁）時丟出這個錯誤；呼叫端看到 name === 'AbortError' 就安靜結束
  const aborted = () => { const e = new Error('已取消'); e.name = 'AbortError'; return e; };
  R.median = median;

  // ── 回憶冊儲存（IndexedDB，可存影片檔）──────────────
  const DB = 'bb_real', ST = 'items';
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ST, { keyPath: 'id' });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => {
    const t = d.transaction(ST, mode); let q, cause;
    t.oncomplete = () => res(q && q.result);
    t.onerror = t.onabort = () => rej(t.error || cause || new DOMException('儲存交易已中止', 'AbortError'));
    try { q = fn(t.objectStore(ST)); if (q) q.addEventListener('error', () => { cause = q.error; }); }
    catch (e) { try { t.abort(); } catch {} rej(e); }
  }); };
  R.put = o => tx('readwrite', s => s.put(o)).then(() => o);
  R.del = id => tx('readwrite', s => s.delete(id));
  R.clear = () => tx('readwrite', s => s.clear());
  R.all = async () => ((await tx('readonly', s => s.getAll())) || []).sort((a, b) => (a.at < b.at ? 1 : -1));
  R.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const urls = new Map();
  R.srcOf = it => { try { if (!it) return ''; if (typeof it.src === 'string' && it.src) return it.src; if (!(it.blob instanceof Blob)) return ''; if (!urls.has(it.id)) urls.set(it.id, URL.createObjectURL(it.blob)); return urls.get(it.id); } catch (e) { return ''; } };

  // ── 影片工具 ──────────────────────────────────────
  // 靜態伺服器不一定支援分段讀取（Range），會讓影片無法跳格；先整支抓下來變成本機 Blob 就一定能跳
  const blobCache = new Map();
  async function seekable(src) {
    if (/^(blob:|data:)/.test(src)) return src;
    if (blobCache.has(src)) return blobCache.get(src);
    let r; try { r = await fetch(src); } catch (e) { throw new Error(R.NET_FAIL); } // 連不上（離線、伺服器沒開）：和「檔案壞掉」分開講
    try { if (!r.ok) throw 0; const u = URL.createObjectURL(await r.blob()); blobCache.set(src, u); return u; } catch (e) { return src; }
  }
  R.NET_FAIL = '網路連不上，這支範例還沒下載過';
  R.MODEL_FAIL = '網路連不上，AI 偵測模型還沒下載過，連上網路後再試一次';
  R.openVideo = async src0 => { const src = await seekable(src0); return new Promise((res, rej) => {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = src;
    // 手機 Safari 要先播一下才會解出畫面；播不了也照樣往下走
    let ok = false; const go = async () => { if (ok) return; ok = true; try { await v.play(); v.pause(); v.currentTime = 0; } catch (e) {} res(v); };
    v.onloadeddata = go; v.onloadedmetadata = () => setTimeout(go, 1500); v.load(); v.onerror = () => rej(new Error('這支影片無法讀取，請換一支（建議 MP4）'));
  }); };
  // 跳到指定時間，並等到「新的一格真的畫出來」才回傳（只等 seeked 偶爾會拿到舊畫面）
  R.seek = (v, t) => new Promise(res => {
    t = Math.max(0, Math.min(t, (v.duration || t) - 0.02));
    if (Math.abs(v.currentTime - t) < 0.005 && v.readyState >= 2) return res();
    let sk = false, fr = !v.requestVideoFrameCallback, fin = false, tm = null;
    const done = () => { if (fin) return; fin = true; clearTimeout(tm); v.removeEventListener('seeked', onS); res(); };
    const check = () => { if (sk && fr) done(); };
    const onS = () => { sk = true; if (fr) done(); else tm = setTimeout(done, 200); };
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(() => { fr = true; check(); });
    v.addEventListener('seeked', onS); v.currentTime = t; setTimeout(done, 2000);
  });
  R.thumb = async (v, t, w = 360) => {
    await R.seek(v, t);
    const c = document.createElement('canvas'); c.width = w; c.height = Math.round(w * v.videoHeight / v.videoWidth);
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.72);
  };

  // ── 偵測模型 ──────────────────────────────────────
  let det = null, detBase = null, libP = null;
  // TensorFlow.js 和 COCO-SSD 很大：第一次真的要分析影片時才載入（lab.html 仍然直接用 <script> 載入，這裡就直接通過）
  const addScript = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => { s.remove(); rej(new Error(R.MODEL_FAIL)); }; document.head.appendChild(s); });
  function ensureLib() { if (window.tf && window.cocoSsd) return Promise.resolve();
    if (!libP) libP = (async () => { if (!window.tf) await addScript('vendor/tf.min.js'); if (!window.cocoSsd) await addScript('vendor/coco-ssd.min.js'); })().catch(e => { libP = null; throw e; });
    return libP; }
  R.ensureLib = ensureLib;
  R.modelName = () => (detBase === 'mobilenet_v2' ? 'COCO-SSD MobileNet v2' : 'COCO-SSD Lite');
  R.loadDetector = async (base = 'lite_mobilenet_v2') => {
    if (det && detBase === base) return det;
    await ensureLib();
    if (!window.cocoSsd || !window.tf) throw new Error(R.MODEL_FAIL);
    await window.tf.ready();
    try { det = await window.cocoSsd.load({ base, modelUrl: `vendor/${base}/model.json` }); } catch (e) { throw new Error(R.MODEL_FAIL); }
    detBase = base; return det;
  };
  // 通用模型常把狗認成貓、貓認成熊：只追「這一隻毛孩」，物種標籤不重要
  const FALLBACK = new Set(['bear', 'teddy bear', 'sheep', 'cow', 'horse']);
  function pickPet(preds, prev, vw, vh) {
    let pets = preds.filter(p => (p.class === 'dog' || p.class === 'cat') && p.score > 0.3);
    if (!pets.length) pets = preds.filter(p => FALLBACK.has(p.class) && p.score > 0.35);
    if (!pets.length) return null;
    const boxes = pets.map(p => ({ x: (p.bbox[0] + p.bbox[2] / 2) / vw, y: (p.bbox[1] + p.bbox[3] / 2) / vh, w: p.bbox[2] / vw, h: p.bbox[3] / vh, score: +p.score.toFixed(2), cls: p.class }));
    if (!prev) return boxes.sort((a, b) => b.score - a.score)[0];
    return boxes.sort((a, b) => Math.hypot(a.x - prev.x, a.y - prev.y) - Math.hypot(b.x - prev.x, b.y - prev.y))[0];
  }

  // ── 分析一支影片：逐格偵測 + 像素量測 ──────────────
  R.analyze = async (v, o = {}) => {
    const dt = o.dt || 0.2, dur = Math.min(v.duration, o.maxDur || R.TH.maxSec);
    const stop = () => { if (o.abort && o.abort()) throw aborted(); };
    const d = await R.loadDetector(o.base); stop();
    const W = 96, H = Math.max(36, Math.round(96 * v.videoHeight / v.videoWidth));
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const cx = c.getContext('2d', { willReadFrequently: true });
    const track = [], lum = [], shakes = [], counts = [], ms = [], frames = [], persons = [], times = [], sceneChanges = [];
    let prev = null, prevF = null, n = 0;
    for (let t = 0; t <= dur - 0.05; t += dt) {
      stop(); await R.seek(v, t); stop();
      cx.drawImage(v, 0, 0, W, H);
      const px = cx.getImageData(0, 0, W, H).data, f = new Float32Array(W * H); let s = 0;
      for (let i = 0; i < f.length; i++) { f[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]; s += f[i]; }
      lum.push(s / f.length);
      const t0 = performance.now();
      const preds = await d.detect(v, 10, 0.3); stop();
      ms.push(performance.now() - t0);
      counts.push(preds.filter(p => (p.class === 'dog' || p.class === 'cat') && p.score > 0.45).length);
      frames.push(f); times.push(+t.toFixed(2));
      persons.push(preds.filter(p => p.class === 'person' && p.score > 0.4).map(p => [p.bbox[0] / v.videoWidth, p.bbox[1] / v.videoHeight, (p.bbox[0] + p.bbox[2]) / v.videoWidth, (p.bbox[1] + p.bbox[3]) / v.videoHeight]));
      const box = pickPet(preds, prev, v.videoWidth, v.videoHeight);
      if (box) { track.push({ t: +t.toFixed(2), ...box, src: 'det' }); prev = box; }
      // 晃動：毛孩框以外的背景，前後兩格的平均亮度差（固定鏡頭時背景幾乎不變）
      if (prevF) {
        let a = 0, k = 0;
        const bx0 = box ? (box.x - box.w * 0.7) * W : -1, bx1 = box ? (box.x + box.w * 0.7) * W : -1, by0 = box ? (box.y - box.h * 0.7) * H : -1, by1 = box ? (box.y + box.h * 0.7) * H : -1;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (x >= bx0 && x <= bx1 && y >= by0 && y <= by1) continue; const i = y * W + x; a += Math.abs(f[i] - prevF[i]); k++; }
        if (k) { shakes.push(a / k); sceneChanges.push({ t: +t.toFixed(2), change: +(a / k).toFixed(2) }); }
      }
      prevF = f; n++;
      if (o.onProgress) o.onProgress((t + dt) / dur, { t, box, n });
    }
    const shake = +median(shakes).toFixed(2), detCoverage = n ? +(track.length / n).toFixed(2) : 0;
    // 固定鏡頭時，用「畫面哪裡在動」補上偵測模型看不到的影格（背對鏡頭、俯拍、紅外線、低解析度）
    let fused = track, src = { det: track.length, motion: 0, hold: 0 };
    const bright = Math.round(median(lum));
    if (o.motion !== false && shake <= R.TH.shake && bright >= R.TH.dark && n >= 6) { // 太暗時畫面雜訊多，不用動態補
      const mb = motionBoxes(frames, W, H, persons), byT = new Map(track.map(p => [p.t, p]));
      let lastSeen = -1; for (let i = 0; i < n; i++) if (byT.has(times[i]) || mb[i]) lastSeen = i;
      fused = []; src = { det: 0, motion: 0, hold: 0 }; let last = null;
      for (let i = 0; i < n; i++) {
        const d = byT.get(times[i]), m = mb[i];
        if (d) { fused.push(d); last = { ...d, edge: false }; src.det++; }
        else if (m) { const p = { t: times[i], x: m.x, y: m.y, w: m.w, h: m.h, score: 0, cls: '移動', src: 'motion' }; fused.push(p); last = { ...p, edge: m.edge }; src.motion++; }
        else if (last && !last.edge && i < lastSeen) { fused.push({ ...last, t: times[i], src: 'hold', edge: undefined }); src.hold++; }
      }
    }
    return { track: fused, n, dt, sceneChanges, dur: +dur.toFixed(2), fullDur: +(+v.duration).toFixed(1), truncated: v.duration > dur + 0.5, w: v.videoWidth, h: v.videoHeight, brightness: Math.round(median(lum)), shake, src, detCoverage,
      multi: n ? +(counts.filter(x => x >= 2).length / n).toFixed(2) : 0, coverage: n ? +(fused.length / n).toFixed(2) : 0, msPerFrame: Math.round(median(ms)), model: R.modelName() };
  };

  // 三格差分：和前、後 0.4 秒都不一樣的像素，就是這一刻正在移動的東西；排除偵測到的人
  function motionBoxes(frames, W, H, persons, k = 2, thr = 18) {
    const n = frames.length, out = new Array(n).fill(null), mask = new Uint8Array(W * H), lab = new Int32Array(W * H), q = new Int32Array(W * H);
    for (let t = 0; t < n; t++) {
      const a = frames[t - k] || frames[t + k], b = frames[t + k] || frames[t - k], c = frames[t]; let cnt = 0; if (!a || !b) continue; // 頭尾兩格只和單邊比
      for (let i = 0; i < mask.length; i++) { mask[i] = Math.abs(c[i] - a[i]) > thr && Math.abs(c[i] - b[i]) > thr ? 1 : 0; }
      for (const pb of persons[t]) { const x0 = Math.max(0, Math.floor((pb[0] - 0.03) * W)), x1 = Math.min(W - 1, Math.ceil((pb[2] + 0.03) * W)), y0 = Math.max(0, Math.floor((pb[1] - 0.03) * H)), y1 = Math.min(H - 1, Math.ceil((pb[3] + 0.03) * H)); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) mask[y * W + x] = 0; }
      for (let i = 0; i < mask.length; i++) cnt += mask[i];
      if (cnt < 6 || cnt > mask.length * 0.4) continue;
      lab.fill(0); let best = 0, bb = null, id = 0;
      for (let s0 = 0; s0 < mask.length; s0++) {
        if (!mask[s0] || lab[s0]) continue; id++; let h = 0, tl = 0, size = 0, x0 = W, x1 = 0, y0 = H, y1 = 0; q[tl++] = s0; lab[s0] = id;
        while (h < tl) { const i = q[h++], x = i % W, y = (i / W) | 0; size++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
          for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const j = yy * W + xx; if (mask[j] && !lab[j]) { lab[j] = id; q[tl++] = j; } } }
        if (size > best) { best = size; bb = [x0, y0, x1, y1]; }
      }
      if (best < 6) continue;
      const [x0, y0, x1, y1] = bb; out[t] = { x: (x0 + x1 + 1) / 2 / W, y: (y0 + y1 + 1) / 2 / H, w: (x1 - x0 + 1) / W, h: (y1 - y0 + 1) / H, edge: x0 <= 1 || y0 <= 1 || x1 >= W - 2 || y1 >= H - 2 };
    }
    return out;
  }

  // ── 品質把關（門檻值由實測影片校正，見 實測紀錄）──
  // 門檻與說明文字定義在 model.js（M.QUALITY / M.REJECT），示範動畫用的是同一份
  R.TH = M.QUALITY;
  const med3 = (arr, i, k, w) => { const lo = Math.max(0, i - w), hi = Math.min(arr.length - 1, i + w), v = []; for (let j = lo; j <= hi; j++) v.push(arr[j][k]); return median(v); };
  // 毛孩實際移動了多遠：
  //   1) 只看偵測模型框到、而且沒有蓋住大半畫面（面積 ≤ bigBox）的影格；中心點先做 5 格中位數平滑。
  //      睡覺時框的抖動、呼吸造成的畫面變化（動態補點）、整個畫面都是牠的大框，都不會被當成「有移動」。
  //   2) 偵測模型幾乎看不到牠的影片（紅外線、俯拍、背對鏡頭）才退而用動態補點，而且路線必須連貫：
  //      雜訊造成的補點會在畫面上亂跳（相鄰兩格距離很大），這種一律視為沒有移動。hold（沿用上一格）永遠不算。
  R.movedOf = after => {
    const small = p => (p.w || 0) * (p.h || 0) <= R.TH.bigBox;
    const sm = pts => { const q = pts.map((p, i) => ({ x: med3(pts, i, 'x', 2), y: med3(pts, i, 'y', 2) })), s0 = q[0]; return Math.max(0, ...q.map(p => Math.hypot(p.x - s0.x, p.y - s0.y))); };
    const det = after.filter(p => (p.src || 'det') === 'det' && small(p));
    if (det.length >= Math.max(5, after.length * 0.25)) return { moved: sm(det), used: det.length, by: 'det' };
    const mot = after.filter(p => p.src !== 'hold' && small(p));
    if (mot.length < 3) return { moved: 0, used: mot.length, by: 'none' };
    const steps = []; for (let i = 1; i < mot.length; i++) steps.push(Math.hypot(mot[i].x - mot[i - 1].x, mot[i].y - mot[i - 1].y));
    steps.sort((a, b) => a - b);
    if (steps[Math.floor(steps.length * 0.75)] > 0.2) return { moved: 0, used: mot.length, by: 'noise' };
    return { moved: sm(mot), used: mot.length, by: 'motion' };
  };
  R.judge = (a, metrics, release, name = '毛孩', ch) => {
    const TH = R.TH, after = a.track.filter(p => p.t >= release), total = Math.max(1, Math.round((a.dur - release) / a.dt));
    const cov = Math.min(1, after.length / total), pct = Math.round(cov * 100);
    const mv = R.movedOf(after), moved = mv.moved;
    const warn = [];
    if (a.shake > TH.shake && a.shake <= TH.shake * 2) warn.push('手機有晃動，路線可能有誤差');
    if (a.multi > TH.multi) warn.push('畫面裡不只一隻毛孩，可能追錯對象');
    if (a.truncated) warn.push(`影片長 ${Math.round(a.fullDur)} 秒，只分析了前 ${TH.maxSec} 秒`);
    const base = { pct, moved: +moved.toFixed(2), movedFrames: mv.used, movedBy: mv.by, warn, bad: null };
    const rj = (k, why) => ({ ...base, ...M.reject(k, name, why) });
    if (a.dur < TH.minSec || a.n < TH.minFrames) return rj('short', `這支影片只有 ${f1(a.dur)} 秒（取樣 ${a.n} 格），至少要 ${TH.minSec} 秒才量得出時間。這次不計點、也不蓋肉球。`);
    if (a.shake > TH.shake * 2) return rj('shake', `鏡頭晃動量 ${a.shake}（穩定時小於 ${TH.shake}）。手機跟著${name}移動時，起點和目標在畫面上的位置會跑掉。`);
    if (cov < TH.coverage && a.brightness < TH.dark) return rj('dark', `畫面亮度只有 ${a.brightness}（滿分 255），只有 ${pct}% 的畫面追蹤得到${name}。`);
    if (cov < TH.coverage) return rj('out', `只有 ${pct}% 的畫面追蹤得到${name}，路線接不起來。`);
    // 放開時就在零食旁（藏零食、繞路）：要排在「沒有移動」之前——待在零食旁不動不是沒興趣
    if (M.atGoal(ch, metrics)) return rj('atgoal', `放開後 ${f1(metrics.arrival)} 秒就算到達了：放開的那一刻${name}已經在零食旁邊，量到的不是找零食的時間，所以這次不算進趨勢。`);
    if (moved < TH.moved) return rj('nopet', '牠幾乎沒有離開原地（睡覺、趴著不動都算）。沒興趣不等於變慢，所以這次不算進趨勢。');
    return base;
  };
  R.metrics = (a, release, target, distractor) => {
    const total = Math.max(1, Math.round((a.dur - release) / a.dt));
    return M.challengeMetrics(a.track, release, target, { totalSamples: total, distractor: distractor || null, bigBox: R.TH.bigBox });
  };
  R.boxAt = (track, t) => {
    if (!track.length) return null;
    let i = track.findIndex(p => p.t >= t);
    if (i < 0) return track[track.length - 1]; if (i === 0) return track[0];
    const a = track[i - 1], b = track[i]; if (b.t - a.t > 0.8) return Math.abs(t - a.t) < 0.3 ? a : Math.abs(b.t - t) < 0.3 ? b : null;
    const f = (t - a.t) / (b.t - a.t || 1), L = k => a[k] + (b[k] - a[k]) * f;
    return { x: L('x'), y: L('y'), w: L('w'), h: L('h'), score: b.score, cls: b.cls, src: b.src };
  };
  // 精華片段：毛孩移動最多的那幾秒
  R.highlight = (track, dur, len = 3.2) => {
    len = Math.min(len, dur); if (track.length < 3) return { start: Math.max(0, (dur - len) / 2), len };
    let best = 0, bs = 0;
    for (let s = 0; s <= dur - len + 1e-6; s += 0.2) {
      const p = track.filter(q => q.t >= s && q.t <= s + len); let d = 0;
      for (let i = 1; i < p.length; i++) d += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
      d += p.length * 0.002; if (d > best) { best = d; bs = s; }
    }
    return { start: +bs.toFixed(2), len };
  };

  R.BTH = { minSec: 30, recommendedSec: 60, move: 1.2 };
  // ── 睡眠呼吸：框選區域的像素起伏 → 自相關 ──────────
  R.breath = async (v, roi, onProgress, abort) => {
    const fps = 10, dur = Math.min(v.duration, 60);
    const gw = 64, gh = Math.max(16, Math.round(64 * (roi.h * v.videoHeight) / (roi.w * v.videoWidth)));
    const g = document.createElement('canvas'); g.width = gw; g.height = gh; const gx = g.getContext('2d', { willReadFrequently: true });
    const frames = [], bg = document.createElement('canvas'); bg.width = 48; bg.height = Math.max(18, Math.round(48 * v.videoHeight / v.videoWidth)); const bx = bg.getContext('2d', { willReadFrequently: true }); let pb = null; const mv = [];
    for (let t = 0; t < dur - 0.05; t += 1 / fps) {
      if (abort && abort()) throw aborted();
      await R.seek(v, t);
      bx.drawImage(v, 0, 0, bg.width, bg.height); { const d = bx.getImageData(0, 0, bg.width, bg.height).data, f = new Float32Array(bg.width * bg.height); let a = 0, k = 0; for (let i = 0; i < f.length; i++) { f[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]; const x = (i % bg.width) / bg.width, y = ((i / bg.width) | 0) / bg.height; if (pb && !(x >= roi.x && x <= roi.x + roi.w && y >= roi.y && y <= roi.y + roi.h)) { a += Math.abs(f[i] - pb[i]); k++; } } if (pb && k) mv.push(a / k); pb = f; }
      gx.drawImage(v, roi.x * v.videoWidth, roi.y * v.videoHeight, roi.w * v.videoWidth, roi.h * v.videoHeight, 0, 0, gw, gh);
      const d = gx.getImageData(0, 0, gw, gh).data, f = new Float32Array(gw * gh);
      for (let i = 0; i < f.length; i++) f[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
      frames.push(f); if (onProgress) onProgress(t / dur);
    }
    const sig = M.chestSignals(frames, gw, gh), px = M.pixelSignal(frames, gw, gh, fps);
    const cands = [{ ...M.estimateRate(sig.bright, fps), src: '亮度變化', s: sig.bright }, { ...M.estimateRate(sig.shift, fps), src: '垂直位移', s: sig.shift }, { ...M.estimateRate(px, fps), src: '像素起伏', s: Array.from(px) }];
    const best = cands.sort((x, y) => y.confidence - x.confidence)[0], camMove = +median(mv).toFixed(2);
    // 至少要 30 秒，建議 60 秒（低速呼吸也有足夠週期），而且鏡頭不能動，否則寧可不給數字
    // 估計值貼在演算法上下限（edge）時也一樣：那多半是撞到邊界，不是呼吸
    const reject = dur < R.BTH.minSec ? 'short' : camMove > R.BTH.move ? 'moving' : best.edge ? 'edge' : null; if (reject) best.confidence = Math.min(best.confidence, 0.3);
    return { reject, camMove, range: [best.minBpm || 8, best.maxBpm || 70], bpm: best.bpm, confidence: best.confidence, src: best.src, signal: Array.from(best.s), seconds: +dur.toFixed(1), cands: cands.map(c => ({ src: c.src, bpm: c.bpm, confidence: +c.confidence.toFixed(2) })) };
  };

  // ── 配樂：用程式即時合成（原創，沒有版權問題）──────
  const MOODS = {
    happy: { name: '輕快', bpm: 116, wave: 'triangle', scale: [0, 2, 4, 7, 9, 12, 14, 16], prog: [0, 7, 9, 5], root: 60 },
    soft: { name: '溫柔', bpm: 80, wave: 'sine', scale: [0, 2, 4, 7, 9, 12], prog: [0, 9, 5, 7], root: 57 },
    funny: { name: '搞笑', bpm: 138, wave: 'square', scale: [0, 3, 5, 7, 10, 12, 15], prog: [0, 5, 0, 7], root: 62 },
  };
  R.MOODS = MOODS;
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  function scheduleMusic(ac, out, mood, total, seed = 7) {
    const md = MOODS[mood] || MOODS.happy, beat = 60 / md.bpm, t0 = ac.currentTime + 0.08;
    let s = seed; const rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
    const master = ac.createGain(); master.gain.value = 0.5; master.connect(out);
    master.gain.setValueAtTime(0.5, t0 + Math.max(0, total - 1.2)); master.gain.linearRampToValueAtTime(0.0001, t0 + total);
    const note = (m, at, len, type, vol) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = hz(m); g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(vol, at + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, at + len); o.connect(g); g.connect(master); o.start(at); o.stop(at + len + 0.05); };
    const hat = at => { const b = ac.createBuffer(1, 1200, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length); const n = ac.createBufferSource(), g = ac.createGain(); n.buffer = b; g.gain.value = 0.07; n.connect(g); g.connect(master); n.start(at); };
    const beats = Math.ceil(total / beat); let last = 4;
    for (let b = 0; b < beats; b++) {
      const at = t0 + b * beat, ch = md.root + md.prog[Math.floor(b / 4) % md.prog.length];
      if (b % 2 === 0) note(ch - 24, at, beat * 1.6, 'sine', 0.32);
      if (b % 4 === 2 || mood !== 'soft') [0, 4, 7].forEach((iv, k) => note(ch - 12 + iv, at + (mood === 'soft' ? k * 0.06 : beat / 2), beat * 0.5, 'triangle', 0.07));
      if (mood !== 'soft') { hat(at + beat / 2); if (mood === 'funny') hat(at + beat * 0.75); }
      const sub = mood === 'soft' ? 1 : 2;
      for (let k = 0; k < sub; k++) { if (rnd() < 0.22) continue; last = Math.max(0, Math.min(md.scale.length - 1, last + Math.round(rnd() * 4 - 2))); note(md.root + md.scale[last], at + k * beat / sub, beat / sub * 0.9, md.wave, mood === 'funny' ? 0.09 : 0.16); }
    }
    return { beat };
  }
  R.previewMusic = (mood, secs = 4) => { const AC = window.AudioContext || window.webkitAudioContext; const ac = new AC(); scheduleMusic(ac, ac.destination, mood, secs); setTimeout(() => ac.close(), secs * 1000 + 300); };

  // ── 自動剪輯：精華片段 + 自動置中直式裁切 + 字幕 + 配樂 → 影片檔 ──
  // 當成圖片載入的 SVG 一定要有 xmlns，否則瀏覽器不會畫（頁面裡的行內 SVG 不需要，所以 App 傳進來的常常沒有）
  const loadImg = svg => new Promise((res, rej) => { if (!/<svg[^>]*\sxmlns=/.test(svg)) svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'); const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  R.makeReel = async (o) => {
    const W = 540, H = 960, FPS = 30, INK = '#4A3426', FONT = '"Yuanti TC","PingFang TC","Noto Sans TC",sans-serif';
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
    const md = MOODS[o.mood] ? o.mood : 'happy', beat = 60 / MOODS[md].bpm;
    const segLen = Math.round(3.2 / beat) * beat, intro = Math.round(1.8 / beat) * beat, outro = Math.round(2.4 / beat) * beat;
    const clips = o.clips.slice(0, 6), total = intro + clips.length * segLen + outro;
    const vids = [];
    for (const k of clips) { const v = await R.openVideo(R.srcOf(k)); const hd = Math.min(v.duration, 45), hLen = Math.min(segLen, v.duration);
      // 有效影片：精華取「抵達目標」前後那幾秒；其餘取動得最多的幾秒
      const hl = k.m && k.m.ok && !(k.q && k.q.bad) ? { start: +Math.max(0, Math.min(hd - hLen, (k.release || 0) + k.m.arrival + 0.7 - hLen)).toFixed(2), len: hLen } : R.highlight(k.track || [], hd, hLen); vids.push({ v, hl, k }); }
    const face = o.faceSVG ? await loadImg(o.faceSVG).catch(() => null) : null;
    const AC = window.AudioContext || window.webkitAudioContext; const ac = new AC(); if (ac.state === 'suspended') { try { await ac.resume(); } catch (e) { /* 沒有聲音也繼續 */ } }
    const dest = ac.createMediaStreamDestination();
    const stream = cv.captureStream(FPS); dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
    const mime = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
    if (!mime) { ac.close(); throw new Error('這個瀏覽器不支援影片輸出'); }
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2600000 }); const chunks = [];
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    const stopped = new Promise(r => { rec.onstop = r; });

    const bg = () => { c.fillStyle = '#FFF3D1'; c.fillRect(0, 0, W, H); c.fillStyle = '#FFE4A3'; for (let y = 20; y < H; y += 44) for (let x = 20 + ((y / 44) % 2) * 22; x < W; x += 44) { c.beginPath(); c.arc(x, y, 3, 0, 7); c.fill(); } };
    const pill = (txt, x, y, size, fill, color = INK, align = 'center') => { c.font = `800 ${size}px ${FONT}`; const w = c.measureText(txt).width + size * 1.3, h = size * 1.75, x0 = align === 'center' ? x - w / 2 : x; c.fillStyle = INK; rr(c, x0 + 4, y + 4, w, h, h / 2); c.fill(); c.fillStyle = fill; rr(c, x0, y, w, h, h / 2); c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke(); c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, x0 + w / 2, y + h / 2 + 1); };
    const card = (t, title, sub) => { bg(); const pop = Math.min(1, t / 0.35), sc = 0.6 + 0.4 * (1 - Math.pow(1 - pop, 3)), bob = Math.sin(t * 6) * 6; if (face) { const s = 250 * sc; c.drawImage(face, W / 2 - s / 2, 250 - s / 2 + bob, s, s); } c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `900 46px ${FONT}`; c.fillText(title, W / 2, 470); pill(sub, W / 2, 520, 24, '#FFD977'); };
    const drawClip = (seg, t, idx) => {
      const { v, k } = seg, vw = v.videoWidth, vh = v.videoHeight;
      c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
      // 自動置中：依追蹤到的毛孩位置，把橫式影片裁成直式
      const b = R.boxAt(k.track || [], v.currentTime), ar = W / H; let cw = vh * ar, chh = vh; if (cw > vw) { cw = vw; chh = vw / ar; }
      const zoom = b ? Math.min(1, Math.max(0.62, (b.h * vh * 2.6) / chh)) : 1; cw *= zoom; chh *= zoom;
      const tx_ = (b ? b.x : 0.5) * vw, ty_ = (b ? b.y : 0.5) * vh;
      seg.cx = seg.cx == null ? tx_ : seg.cx + (tx_ - seg.cx) * 0.12; seg.cy = seg.cy == null ? ty_ : seg.cy + (ty_ - seg.cy) * 0.12; seg.cw = seg.cw == null ? cw : seg.cw + (cw - seg.cw) * 0.08;
      const w2 = seg.cw, h2 = w2 / ar, sx = Math.max(0, Math.min(vw - w2, seg.cx - w2 / 2)), sy = Math.max(0, Math.min(vh - h2, seg.cy - h2 / 2));
      try { c.drawImage(v, sx, sy, w2, h2, 0, 0, W, H); } catch (e) { /* 影格還沒準備好 */ }
      const gr = c.createLinearGradient(0, H - 300, 0, H); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.55)'); c.fillStyle = gr; c.fillRect(0, H - 300, W, 300);
      pill(k.dateLabel || '', 24, 28, 20, '#fff', INK, 'left');
      if (k.caption) pill(k.caption, W / 2, H - 150, 26, '#fff');
      if (k.sticker) { c.save(); c.translate(W - 86, 96); c.rotate(0.14 + Math.sin(t * 5) * 0.05); pill(k.sticker, 0, -22, 24, '#FFD977'); c.restore(); }
      const n = vids.length; for (let i = 0; i < n; i++) { c.fillStyle = i === idx ? '#FF9A3D' : 'rgba(255,255,255,.7)'; rr(c, W / 2 - (n * 26) / 2 + i * 26, H - 60, 18, 8, 4); c.fill(); }
      if (t < 0.14) { c.fillStyle = `rgba(255,255,255,${1 - t / 0.14})`; c.fillRect(0, 0, W, H); }
    };

    scheduleMusic(ac, dest, md, total, (o.seed || 7));
    rec.start(250);
    const start = performance.now(); let cur = -1, gone = false, poster = null;
    await new Promise(resolve => {
      const iv = setInterval(() => {
        const t = (performance.now() - start) / 1000;
        if (o.abort && o.abort()) { clearInterval(iv); gone = true; resolve(); return; }
        if (t >= total) { clearInterval(iv); resolve(); return; }
        if (t < intro) card(t, o.title || '本週精華', o.subtitle || '');
        else if (t < intro + vids.length * segLen) {
          const idx = Math.floor((t - intro) / segLen), seg = vids[idx], lt = t - intro - idx * segLen;
          if (idx !== cur) { cur = idx; vids.forEach((s, i) => { if (i !== idx) s.v.pause(); }); seg.v.currentTime = seg.hl.start; seg.v.playbackRate = 1; seg.v.play().catch(() => {}); }
          drawClip(seg, lt, idx);
          if (!poster && idx === 0 && lt > Math.min(1.2, segLen / 2)) { try { poster = cv.toDataURL('image/jpeg', 0.7); } catch (e) { /* 用片尾當封面 */ } } // 封面：第一個片段的畫面
        } else { if (cur !== 99) { cur = 99; vids.forEach(s => s.v.pause()); } card(t - intro - vids.length * segLen, o.endTitle || '下週見！', o.endSub || '#腦力存摺挑戰'); }
        if (o.onProgress) o.onProgress(t / total);
      }, 1000 / FPS);
    });
    rec.stop(); await stopped; await wait(60); ac.close(); stream.getTracks().forEach(t => t.stop()); vids.forEach(s => s.v.pause());
    if (gone) throw aborted();
    const blob = new Blob(chunks, { type: mime.split(';')[0] });
    const thumb = poster || cv.toDataURL('image/jpeg', 0.7);
    return { blob, mime: mime.split(';')[0], ext: mime.startsWith('video/mp4') ? 'mp4' : 'webm', dur: +total.toFixed(1), thumb, clips: clips.length, mood: md };
  };
  // 自動剪輯的時機：累積 REEL_N 支新影片，或距離最早那支已滿 REEL_DAYS 天
  R.reelDue = items => {
    const clips = items.filter(i => (i.kind === 'clip' || i.kind === 'moment') && !i.reeled);
    if (!clips.length) return { due: false, clips, need: M.REEL_N, days: M.REEL_DAYS, why: null };
    // days＝還要幾天才滿 REEL_DAYS。時鐘被往回調（影片的日期在未來）時當成 0 天前，倒數不會超過 REEL_DAYS
    const oldest = Math.min(...clips.map(c => +new Date(c.at))), days = Math.max(0, Math.floor((Date.now() - oldest) / 86400000));
    const full = clips.length >= M.REEL_N, aged = days >= M.REEL_DAYS;
    return { due: full || aged, why: full ? 'count' : aged ? 'days' : null, clips, need: Math.max(0, M.REEL_N - clips.length), days: Math.max(0, Math.min(M.REEL_DAYS, M.REEL_DAYS - days)) };
  };
  R.share = async (blob, name, text) => {
    const file = new File([blob], name, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], text }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'cancel'; } }
    const a = document.createElement('a'), url = URL.createObjectURL(blob); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000); return 'downloaded';
  };

  window.BBReal = R;
})();
