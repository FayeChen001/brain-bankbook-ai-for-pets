// 畫面座標的探索性描述；不是失智分類器，門檻未經臨床驗證。
(function (root) {
  'use strict';
  function describe(a, fixedCamera = false) {
    const reasons = [];
    if (!fixedCamera) reasons.push('尚未確認全程固定鏡頭、單一連續片段');
    if (!(a.dur >= 10)) reasons.push('影片不足 10 秒');
    if (!Number.isFinite(a.shake) || a.shake > 6) reasons.push('背景變動過大或無法量測');
    if (!Array.isArray(a.sceneChanges) || a.sceneChanges.some(p => p.change > 22)) reasons.push('疑似剪接、鏡頭移動，或缺少逐格背景檢查');
    if (!(a.detCoverage >= .8)) reasons.push('物件偵測覆蓋不足 80%');
    if (!Number.isFinite(a.multi) || a.multi > .05) reasons.push('無法可靠維持單一寵物身份');
    const points = (a.track || []).filter(p => p.src === 'det' && ['dog', 'cat'].includes(p.cls) && [p.t, p.x, p.y].every(Number.isFinite) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1).sort((p, q) => p.t - q.t);
    if (points.length < a.n * .8 || points.length < 10) reasons.push('有效狗／貓偵測點不足；不以動態補點計算行為');
    const segments = []; let prev;
    for (const p of points) {
      if (!prev || p.t - prev.t > .65 || p.t <= prev.t || Math.hypot(p.x - prev.x, p.y - prev.y) > .2 || (a.sceneChanges || []).some(c => c.t > prev.t && c.t <= p.t && c.change > 22)) segments.push([]);
      segments[segments.length - 1].push(p); prev = p;
    }
    // 每秒一點降低框抖動；不跨追蹤缺口、剪接或身份跳躍計算。
    const sampled = segments.map(s => s.filter((p, i) => i === 0 || Math.floor(p.t) > Math.floor(s[i - 1].t))).filter(s => s.length > 1);
    let length = 0, displacement = 0, signedTurn = 0, totalTurn = 0, observedSeconds = 0, longestStill = 0;
    const aspect = a.w > 0 && a.h > 0 ? a.h / a.w : 1;
    for (const s of sampled) {
      let heading = null, still = 0;
      displacement += Math.hypot(s.at(-1).x - s[0].x, (s.at(-1).y - s[0].y) * aspect);
      for (let i = 1; i < s.length; i++) {
        const dx = s[i].x - s[i - 1].x, dy = (s[i].y - s[i - 1].y) * aspect, d = Math.hypot(dx, dy), dt = s[i].t - s[i - 1].t;
        length += d; observedSeconds += dt;
        still = d < .01 ? still + dt : 0; longestStill = Math.max(longestStill, still);
        if (d < .01) { heading = null; continue; }
        const h = Math.atan2(dy, dx);
        if (heading !== null) { const turn = Math.atan2(Math.sin(h - heading), Math.cos(h - heading)); signedTurn += turn; totalTurn += Math.abs(turn); }
        heading = h;
      }
    }
    if (observedSeconds < 8) reasons.push('可連續比較的軌跡不足 8 秒');
    const valid = reasons.length === 0;
    return { version: 1, valid, reasons, segments, sampleSeconds: 1, coordinateSystem: 'image-plane; y-down; not ground-plane',
      features: valid ? { observedSeconds, imageWidthsTravelled: length, displacementRatio: length > .02 ? displacement / length : null, signedTurnDegrees: signedTurn * 180 / Math.PI, totalTurnDegrees: totalTurn * 180 / Math.PI, longestNearlyStillSeconds: longestStill } : null,
      conclusion: valid ? '僅供回看路線與整理行為紀錄；無法由本結果確認或排除失智。' : '畫面或追蹤條件不足，無法採用行進路線指標。',
      dementiaDiagnosis: null, diseaseProbability: null };
  }
  const api = { describe };
  if (typeof module !== 'undefined') module.exports = api; else root.BBBehavior = api;
})(typeof window === 'undefined' ? globalThis : window);
