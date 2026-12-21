// 腦力存摺：App 主程式
// 兩種資料模式：
//   我的資料（預設）：畫面上的一切都來自使用者自己存下來的紀錄（真實影片、問卷、日記）。
//   示範資料：模擬的 40 週紀錄，只能從設定／時光機進入，畫面上方固定顯示「示範資料」橫幅。
// 兩邊的點數、肉球、問卷各存一份（localStorage：bb_app＝我的、bb_demo＝示範），互不影響。
// 示範動畫、相機、攝影機是模擬畫面；指標計算、基準線、問卷計分、呼吸估計用的是 model.js 的真實演算法。
(function () {
  'use strict';
  const M = window.BrainModel;
  const H = M.demoHistory(40);
  const $ = s => document.querySelector(s);
  const O = '#4A3426';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad2 = n => String(n).padStart(2, '0');
  const dkey = d => { const x = new Date(d); return `${x.getFullYear()}-${pad2(x.getMonth() + 1)}-${pad2(x.getDate())}`; };
  const today = () => dkey(Date.now());
  const DAY = 86400000;

  // ── 狀態 ─────────────────────────────────────────────
  const DEF_U = { v: 2, onboarded: false, pet: { name: '小麥', kind: 'dog', age: 12, breed: '' }, points: 0, log: [], quiz: null, quizDraft: null, quizPaidAt: null, daily: {},
    donated: 0, stamps: 0, pick: null, tab: 'home', care: {}, rests: [], reelN: 0, mood: 'happy' };
  const DEF_D = { week: 6, over: {}, extra: [], quiz: null, quizDraft: null, quizPaidAt: null, daily: {}, points: 120, log: [], redeemed: 0, care: {}, rests: [], cond: 'good' };
  const clone = o => JSON.parse(JSON.stringify(o));
  const TAB_KEYS = ['home', 'feed', 'album', 'bank', 'quiz', 'report', 'points'];
  function cleanPet(p) {
    p = p && typeof p === 'object' ? p : {};
    const name = (typeof p.name === 'string' ? p.name : '').trim().slice(0, 8) || DEF_U.pet.name;
    const a = Math.round(+p.age), age = Number.isFinite(a) && a > 0 ? Math.max(1, Math.min(25, a)) : DEF_U.pet.age;
    return { name, kind: p.kind === 'cat' ? 'cat' : 'dog', age, breed: (typeof p.breed === 'string' ? p.breed : '').trim().slice(0, 12) };
  }
  const rd = key => { try { return localStorage.getItem(key); } catch (e) { return null; } };
  function raw(key) { let o = null; try { o = JSON.parse(rd(key) || 'null'); } catch (e) { o = null; } return o && typeof o === 'object' && !Array.isArray(o) ? o : null; }
  const seen = { bb_app: rd('bb_app'), bb_demo: rd('bb_demo') }; // 這個分頁最後一次讀到（或寫入）的內容：用來發現「另一個分頁寫過了」
  function load(key, def) { return Object.assign(clone(def), raw(key) || {}); }
  const OLD = (o => !!o && o.v !== 2)(raw('bb_app')); // 有存檔但不是這一版的格式
  let U = load('bb_app', DEF_U), D = load('bb_demo', DEF_D), mode = 'mine';
  if (OLD) { // 舊版把示範資料和使用者資料混在一起：只留下毛孩資料，點數從真實紀錄重新算起
    const old = U; U = clone(DEF_U); U.onboarded = !!old.onboarded; U.pet = old.pet; U.mood = old.mood || 'happy'; U.migrate = true;
  }
  // 存檔可能被舊版、手動修改或寫到一半弄壞：讀進來一律整理成畫面用得了的形狀，任何分頁都不該因此壞掉
  const MIN_T = +new Date('2020-01-01T00:00:00Z'); // 比這更早的時間一定是壞掉的紀錄（null 會變成 1970）
  function sanitize(keepPick) {
    const obj = v => !!v && typeof v === 'object' && !Array.isArray(v), int = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(+v) || 0));
    // quiz＝最近一份「答完」的問卷（重新作答時保留到新的一份答完為止）；quizDraft＝作答到一半的那一份
    const ansOf = q => q.ans.slice(0, M.QUIZ.length).map(v => int(v, 0, M.FREQ.length - 1));
    const quiz = q => (obj(q) && Array.isArray(q.ans) && q.ans.length >= M.QUIZ.length ? { ans: ansOf(q), at: Number.isFinite(+q.at) ? +q.at : null } : null);
    const draft = q => (obj(q) && Array.isArray(q.ans) && q.ans.length < M.QUIZ.length ? { ans: ansOf(q) } : null);
    const log = l => (Array.isArray(l) ? l : []).filter(x => obj(x) && Number.isFinite(+x.n)).map(x => ({ why: (typeof x.why === 'string' ? x.why : '').slice(0, 30), n: Math.round(+x.n), at: +x.at || 0 })).slice(0, 12);
    const rests = l => (Array.isArray(l) ? l : []).filter(x => obj(x) && typeof x.at === 'string' && +new Date(x.at) >= MIN_T && new Date(x.at).getFullYear() <= new Date().getFullYear() + 1).map(x => ({ ...x, at: new Date(x.at).toISOString() }));
    const flat = (o, ok) => { const r = {}; if (obj(o)) Object.keys(o).forEach(k => { if (ok(o[k])) r[k] = o[k]; }); return r; };
    [U, D].forEach(st => { st.quizDraft = draft(st.quizDraft) || draft(st.quiz); st.quiz = quiz(st.quiz); st.log = log(st.log); st.rests = rests(st.rests); st.daily = flat(st.daily, v => typeof v === 'string'); st.care = flat(st.care, v => typeof v === 'boolean');
      st.quizPaidAt = Number.isFinite(+st.quizPaidAt) && +st.quizPaidAt > 0 ? +st.quizPaidAt : null; st.points = Math.round(+st.points) || 0; });
    U.pet = cleanPet(U.pet); U.onboarded = !!U.onboarded; U.v = 2;
    if (!keepPick) U.pick = null; // 每次打開 App 都從本週挑戰（藏零食）開始；加碼挑戰是當下選的
    if (!TAB_KEYS.includes(U.tab)) U.tab = 'home';
    if (typeof U.mood !== 'string') U.mood = 'happy';
    ['points', 'stamps', 'donated', 'reelN'].forEach(k => { U[k] = Number.isFinite(+U[k]) ? Math.max(0, Math.round(+U[k])) : 0; });
    D.extra = (Array.isArray(D.extra) ? D.extra : []).filter(obj); D.over = flat(D.over, v => typeof v === 'number' && Number.isFinite(v));
    D.week = int(Math.round(+D.week) || 6, 1, 40); D.redeemed = Math.max(0, Math.round(+D.redeemed) || 0);
    if (!['good', 'dark', 'out', 'nopet'].includes(D.cond)) D.cond = 'good';
  }
  sanitize();
  const cur = () => (mode === 'demo' ? D : U);
  // S：舊程式沿用的狀態入口。毛孩資料與版面永遠讀「我的」；時光機相關讀「示範」；點數、問卷等讀目前模式那一份
  const S = {};
  const via = (keys, src) => keys.forEach(k => Object.defineProperty(S, k, { get: () => src()[k], set: v => { src()[k] = v; }, enumerable: true }));
  via(['onboarded', 'pet', 'tab', 'mood', 'stamps', 'reelN'], () => U);
  via(['week', 'over', 'extra', 'cond'], () => D);
  via(['points', 'log', 'quiz', 'quizDraft', 'quizPaidAt', 'daily', 'care', 'rests'], cur);
  // 存檔：寫不進去（空間不足、無痕模式）時回傳 false 並提示。quiet＝只是記住版面（分頁、選到哪個挑戰），失敗不用吵使用者
  const SAVE_FAIL = '無法儲存，可能是空間不足或瀏覽器限制';
  let failAt = 0;
  // 兩個分頁同時開著：每次寫入前先看 localStorage 是不是被另一個分頁改過；改過就先把對方的變更併進來再寫，
  // 不會用這個分頁的舊狀態整份蓋掉對方剛拿到的點數、肉球、問卷、今日任務。
  // 三方合併（base＝上次看到的內容）：只有一邊改過的欄位用改過的那邊；兩邊都改過時，數字加總差額、清單取聯集、問卷取較新的一份。
  const KEYS = { bb_app: () => U, bb_demo: () => D }, J = JSON.stringify;
  const ADD = ['points', 'stamps', 'donated', 'reelN', 'redeemed'], LOCAL = ['tab', 'pick']; // LOCAL：每個分頁自己的版面，不跟著別的分頁跳
  function merge3(base, mine, theirs) {
    const out = {}, arr = a => (Array.isArray(a) ? a : []), uni = (a, b) => { const m = new Map(); [...arr(a), ...arr(b)].forEach(x => m.set(J(x), x)); return [...m.values()]; };
    new Set([...Object.keys(mine), ...Object.keys(theirs)]).forEach(k => {
      const b = J(base[k]), m = J(mine[k]), t = J(theirs[k]); let v;
      if (LOCAL.includes(k) || m === t || t === b) v = mine[k];
      else if (m === b) v = theirs[k];
      else if (ADD.includes(k)) v = (+theirs[k] || 0) + (+mine[k] || 0) - (+base[k] || 0);
      else if (k === 'log') v = uni(mine[k], theirs[k]).sort((x, y) => ((y && y.at) || 0) - ((x && x.at) || 0)).slice(0, 12);
      else if (k === 'rests' || k === 'extra') v = uni(theirs[k], mine[k]);
      else if (k === 'daily') { v = { ...theirs[k] }; Object.keys(mine[k] || {}).forEach(d => { if (!(v[d] > mine[k][d])) v[d] = mine[k][d]; }); }
      else if (k === 'care' || k === 'over') v = { ...theirs[k], ...mine[k] };
      else if (k === 'quiz') v = ((theirs[k] && theirs[k].at) || 0) > ((mine[k] && mine[k].at) || 0) ? theirs[k] : mine[k];
      else if (k === 'quizPaidAt') v = Math.max(+theirs[k] || 0, +mine[k] || 0) || null;
      else v = mine[k];
      if (v !== undefined) out[k] = v;
    });
    return out;
  }
  function pull(key) { // 回傳：有沒有併入別的分頁的變更
    const st = KEYS[key](), now = rd(key); if (now == null || now === seen[key]) return false;
    let theirs = null, base = null; try { theirs = JSON.parse(now); base = JSON.parse(seen[key] || '{}'); } catch (e) { return false; }
    if (!theirs || typeof theirs !== 'object' || Array.isArray(theirs)) return false;
    const out = merge3(base && typeof base === 'object' ? base : {}, st, theirs);
    Object.keys(st).forEach(k => delete st[k]); Object.assign(st, out); seen[key] = now; return true;
  }
  const pullAll = () => { let ch = false; Object.keys(KEYS).forEach(k => { if (pull(k)) ch = true; }); if (ch) sanitize(true); return ch; };
  const write = () => Object.keys(KEYS).forEach(k => { const j = J(KEYS[k]()); localStorage.setItem(k, j); seen[k] = j; });
  function save(quiet) {
    try { pullAll(); write(); return true; }
    catch (e) { if (!quiet) { toast(SAVE_FAIL); failAt = Date.now(); } return false; }
  }
  // 分頁之間的通知：影片庫有變動（重新讀取）或另一個分頁按了「全部重來」（整頁重新載入）
  let chan = null; try { chan = new BroadcastChannel('bb_items'); chan.onmessage = e => { if (e.data === 'reset') location.reload(); else syncTabs(); }; } catch (e) { chan = null; }
  const tell = msg => { try { if (chan) chan.postMessage(msg || 1); } catch (e) { /* 忽略 */ } };
  // 另一個分頁寫過資料（storage 事件、回到這個分頁、或影片庫有變）：讀進來、重畫。正在流程或選單裡就先不重畫，免得打斷輸入
  let syncing = false;
  async function syncTabs() {
    if (syncing) return; syncing = true;
    try { let ch = false; try { ch = pullAll(); } catch (e) { /* 忽略 */ }
      if (EXT.reload) { try { if (await EXT.reload()) ch = true; } catch (e) { /* 忽略 */ } }
      if (ch && !ov && $('#sheet').hidden) render(true);
    } finally { syncing = false; }
  }
  // 要算數的變更（點數、肉球、問卷、毛孩資料）一律走這裡：寫不進去就整個還原，畫面上不會出現沒存到的點數
  // 先把別的分頁的變更併進來，再記下還原點：寫入失敗時只退回「這個分頁這一步」，不會連別的分頁剛併進來的變更一起丟掉
  function commit(fn) {
    try { pullAll(); } catch (e) { /* 讀不到就用手上的狀態 */ }
    const su = J(U), sd = J(D), back = (o, j) => { Object.keys(o).forEach(k => delete o[k]); Object.assign(o, JSON.parse(j)); };
    fn();
    try { write(); return true; } catch (e) { toast(SAVE_FAIL); failAt = Date.now(); back(U, su); back(D, sd); return false; }
  }
  let ov = null;          // 目前的全螢幕流程
  let timers = [];
  const later = (f, ms) => { const t = setTimeout(f, ms); timers.push(t); return t; };
  const every = (f, ms) => { const t = setInterval(f, ms); timers.push(t); return t; };
  const stopAll = () => { timers.forEach(t => { clearTimeout(t); clearInterval(t); }); timers = []; };
  const pname = () => esc(U.pet.name);     // 放進 HTML 的毛孩名字一律跳脫

  // ── 角色 ─────────────────────────────────────────────
  function faceInner(kind, mood) {
    const eyeOpen = (x) => `<circle cx="${x}" cy="46" r="4.5" fill="${O}"/><circle cx="${x + 1.5}" cy="44.5" r="1.5" fill="#fff"/>`;
    const eyeShut = (x) => `<path d="M${x - 6} 47q6 5 12 0" stroke="${O}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
    const eyeWink = (x) => `<path d="M${x - 6} 47q6-6 12 0" stroke="${O}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
    const eyes = mood === 'sleep' ? eyeShut(34) + eyeShut(66) : mood === 'wink' ? eyeWink(34) + eyeOpen(66) : eyeOpen(34) + eyeOpen(66);
    const blush = `<ellipse cx="25" cy="60" rx="6" ry="4" fill="#FF9FB2" opacity=".75"/><ellipse cx="75" cy="60" rx="6" ry="4" fill="#FF9FB2" opacity=".75"/>`;
    const g = `stroke="${O}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"`;
    if (kind === 'cat') {
      const mouth = mood === 'hmm' ? '<path d="M44 68h12" fill="none"/>' : '<path d="M50 62q-5 7-10 2M50 62q5 7 10 2" fill="none"/>';
      return `<g ${g}><path d="M18 44L15 12l27 15z" fill="#B8B8C8"/><path d="M82 44l3-32-27 15z" fill="#B8B8C8"/>
        <ellipse cx="50" cy="54" rx="36" ry="33" fill="#DDDDEA"/><path d="M50 62l-4-5h8z" fill="#FF8FA3"/>${mouth}
        <path d="M19 56H5M20 63L7 68M81 56h14M80 63l13 5" fill="none"/></g>${eyes}${blush}`;
    }
    const tongue = (mood === 'happy' || mood === 'wink') ? '<path d="M45 73q0 11 5 11t5-11z" fill="#FF8FA3"/>' : '';
    const mouth = mood === 'hmm' ? '<path d="M50 63v5M43 71h14" fill="none"/>' : '<path d="M50 63v6M42 70q8 7 16 0" fill="none"/>';
    return `<g ${g}><ellipse cx="17" cy="48" rx="13" ry="24" fill="#B9763C" transform="rotate(14 17 48)"/><ellipse cx="83" cy="48" rx="13" ry="24" fill="#B9763C" transform="rotate(-14 83 48)"/>
      <circle cx="50" cy="52" r="36" fill="#F5C582"/><ellipse cx="50" cy="66" rx="19" ry="15" fill="#FFF6E6"/>
      <ellipse cx="50" cy="58" rx="6.5" ry="5" fill="${O}"/>${tongue}${mouth}</g>${eyes}${blush}`;
  }
  const face = (s, mood = 'smile', kind = S.pet.kind) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100">${faceInner(kind, mood)}</svg>`;
  function body(s, mood = 'smile', kind = S.pet.kind) {
    const fur = kind === 'cat' ? '#DDDDEA' : '#F5C582', dark = kind === 'cat' ? '#B8B8C8' : '#B9763C';
    const g = `stroke="${O}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"`;
    return `<svg width="${s}" height="${s * 1.3}" viewBox="0 0 100 130"><g ${g}>
      <path d="M74 104q20-4 16-24" fill="none" stroke-width="7" stroke="${dark}"/>
      <ellipse cx="50" cy="101" rx="25" ry="23" fill="${fur}"/><ellipse cx="50" cy="106" rx="12" ry="13" fill="#FFF6E6" stroke="none"/>
      <ellipse cx="36" cy="122" rx="10" ry="6" fill="#FFF6E6"/><ellipse cx="64" cy="122" rx="10" ry="6" fill="#FFF6E6"/></g>
      <g transform="translate(8 0) scale(.84)">${faceInner(kind, mood)}</g></svg>`;
  }
  function sleeper(w, bpm) {
    const kind = S.pet.kind, fur = kind === 'cat' ? '#DDDDEA' : '#F5C582', dark = kind === 'cat' ? '#B8B8C8' : '#B9763C';
    const g = `stroke="${O}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;
    return `<svg class="sleeper" width="${w}" height="${w * 0.55}" viewBox="0 0 200 110" style="--bp:${(60 / bpm).toFixed(2)}s"><g ${g}>
      <path d="M168 84q26 2 22-22" fill="none" stroke-width="8" stroke="${dark}"/>
      <ellipse class="body" cx="118" cy="72" rx="62" ry="30" fill="${fur}"/>
      <ellipse cx="78" cy="98" rx="16" ry="7" fill="#FFF6E6"/></g>
      <g transform="translate(4 30) scale(.72)">${faceInner(kind, 'sleep')}</g>
      <text x="74" y="26" font-size="18" font-weight="800" fill="#fff">z</text><text x="88" y="14" font-size="13" font-weight="800" fill="#fff">z</text></svg>`;
  }
  const paw = (s, c) => `<svg width="${s}" height="${s}" viewBox="0 0 40 40" fill="${c || O}"><ellipse cx="20" cy="27" rx="10" ry="8"/><ellipse cx="8" cy="17" rx="4" ry="5"/><ellipse cx="16" cy="9" rx="4" ry="5.5"/><ellipse cx="25" cy="9" rx="4" ry="5.5"/><ellipse cx="32" cy="17" rx="4" ry="5"/></svg>`;

  // ── 資料與分析 ───────────────────────────────────────
  const EXT = { ov: {}, after: {}, bankExtra: null, items: () => [], sync: null, reload: null };
  // 示範資料中「沒拍好或沒參與」的週次：不計入趨勢（真實使用一定會發生）
  const INV = { 3: 'dark', 10: 'out', 15: 'nopet', 23: 'dark', 30: 'nopet', 35: 'out' };
  const BASE_N = M.BASE_N, RECENT_N = M.RECENT_N;
  // 每個指標一個物件（lat 找到零食時間、pac 夜間踱步、resp 睡眠呼吸），狀態一律來自 M.seriesState：
  //   state：alert（持續偏離）／watch（留意中）／normal；since、len：目前這一段從哪天開始、連續幾筆；eps：已經結束的每一段（M/D–M/D）。
  //   alertS／watchS／histS：存摺和報告共用的句子（兩邊不各寫各的，才不會互相矛盾）。「已回到…」只在 normal 才寫。
  const spanT = (a, b) => (a === b ? md(a) : `${md(a)}–${md(b)}`);
  const PAC_MIN_SD = 1; // 夜間踱步是次數（示範資料的基準幾乎都是 2 次，離散度是 0）：平常範圍至少是中位數 ±2 次，偶爾多 1–2 次不算超出
  function buildMets(o) {
    const mets = [], L = M.BREATH_LIMIT;
    const add = (k, name, d, ds, t) => { if (!d || !d.out.length) return;
      const n = d.out.length, lastP = d.past[d.past.length - 1], fresh = d.state === 'watch' && !!lastP && lastP.end === n - 2 && !d.out[n - 1]; // 剛結束的一段：只隔了 1 筆沒超出
      const eps = d.past.filter(e => !(fresh && e === lastP)).map(e => spanT(ds[e.start], ds[e.end]));
      const m = { k, name, d, state: d.state, unit: t.unit, since: d.now ? ds[d.now.start] : null, len: d.now ? d.now.end - d.now.start + 1 : 0, eps, say: t.say };
      m.alertS = d.now ? t.alert(m) : '';
      m.watchS = d.state !== 'watch' ? '' : fresh ? `${name}於 ${spanT(ds[lastP.start], ds[lastP.end])} 連續 ${lastP.end - lastP.start + 1} ${t.u}${t.over}，之後 ${n - 1 - lastP.end} ${t.u}沒有超出，還要再${t.again}一次才能確定`
        : t.day && n === 1 ? `${name}最近 1 個量測日：每分鐘 ${o.resp[0]} 次（高於 ${L}）`
          : t.day && n >= 3 && d.out[n - 1] && d.out[n - 2] && d.out[n - 3] ? `${name}最近 3 個量測日都高於 ${L} 次，但不是連續 3 天，還不算持續`
            : `${name}最近 ${d.n4} ${t.day ? '個量測日' : t.u}有 ${d.k4} ${t.u}${t.over}，還不算持續，下次再${t.again === '看' ? '看看' : '量量看'}`;
      m.histS = eps.length ? `${name}曾於 ${eps.join('、')} ${t.hist}${d.state === 'normal' ? `，目前${t.back}` : ''}` : '';
      mets.push(m); };
    const drift = (unit, say, more) => ({ unit, say, u: '次', over: '超出平常範圍', again: '看', hist: '持續偏離', back: '已回到平常範圍',
      alert: m => `${m.name}自 ${md(m.since)} 起連續 ${m.len} 次超出平常範圍（基準中位數 ${f1(m.d.median)} ${unit} → 近 ${RECENT_N} 次平均 ${f1(m.d.recentMean)} ${unit}）` });
    add('lat', '找到零食時間', o.dl, o.latDates, drift('秒', '找零食變慢'));
    add('pac', '夜間踱步', o.dp, o.dates, drift('次', '夜間踱步變多'));
    add('resp', '睡眠呼吸', o.respAbs, o.respDates, { unit: '次', say: '睡覺時呼吸比較快', day: (o.respU || '天') === '天', u: o.respU || '天', over: `高於每分鐘 ${L} 次`, again: '量', hist: `連續高於每分鐘 ${L} 次`, back: `已回到 ${L} 次以下`,
      alert: m => `睡眠呼吸自 ${md(m.since)} 起連續 ${m.len} ${o.respU || '天'}高於每分鐘 ${L} 次（${UNVER}）` });
    return mets;
  }
  // 存摺和報告共用的結論：第四節的列（ddx）、要不要建議看獸醫（needsVet＝第四節至少有一列）、問卷與叫名字的判斷。
  // 表情、摘要、「其他都在平常範圍」、第五節的寫法、照護計畫，全部只看 needsVet 這一個旗標。
  const NAME_MIN = 3; // 叫名字至少要 3 支有時間的影片才下判斷
  function insight(a) {
    const C = M.CHALLENGES, cat = U.pet.kind === 'cat', by = k => a.mets.find(m => m.k === k), al = k => { const m = by(k); return m && m.state === 'alert' ? m : null; };
    const real = (EXT.items() || []).filter(i => i.kind === 'clip' && !(i.q && i.q.bad));
    const nameV = real.filter(c => c.ch === 'name').map(c => M.keyValue('name', c.m)).filter(x => typeof x === 'number');
    const nameMed = nameV.length ? M.median(nameV) : null, nameEnough = nameV.length >= NAME_MIN, slowName = nameEnough && nameMed > M.NAME_SLOW;
    const qz = S.quiz && S.quiz.ans.length === M.QUIZ.length ? M.scoreQuiz(S.quiz.ans) : null, qWarn = !!(qz && qz.tier !== 'ok'), qVet = !!(qz && qz.tier === 'bad'); // 只有最高一級會建議就醫；「有一些變化」只提醒下次看診時討論
    const ddx = [], pac = al('pac'), lat = al('lat'), resp = al('resp');
    if (pac) ddx.push([`夜間踱步增加：自 ${md(pac.since)} 起連續 ${pac.len} 次超出平常範圍`, `疼痛與骨關節評估、血壓、${cat ? '甲狀腺（T4）、' : ''}腎功能與尿液檢查（夜尿）、視力`]);
    if (lat) ddx.push([`${C.hide.labels.arrival}變長：自 ${md(lat.since)} 起連續 ${lat.len} 次超出平常範圍`, '視力與嗅覺、口腔疼痛與食慾、骨關節活動度']);
    if (slowName) ddx.push([`叫名字的${C.name.labels.latency}：${nameV.length} 支的中位數 ${f1(nameMed)} 秒，超過 ${M.NAME_SLOW} 秒（示範門檻）`, '聽力與耳道檢查']);
    if (resp) ddx.push([`睡眠呼吸自 ${md(resp.since)} 起連續 ${resp.len} ${a.respU}高於每分鐘 ${M.BREATH_LIMIT} 次（${UNVER}）`, '心臟評估（聽診、胸腔 X 光或心臟超音波）']);
    if (qVet) ddx.push([`飼主問卷 ${qz.total} / ${qz.max} 分（${qz.tierName}；自編題目、示範門檻）`, '神經學檢查；基礎血檢、生化、尿檢']);
    const alert = a.mets.filter(m => m.state === 'alert'), watch = a.mets.filter(m => m.state === 'watch'), hist = a.mets.filter(m => m.histS);
    const rest = a.mets.filter(m => m.state !== 'alert'); // 第四節以外的指標
    return { ddx, needsVet: ddx.length > 0, qz, qWarn, qVet, nameV, nameMed, nameEnough, slowName, alert, watch, hist,
      allNormal: a.mets.every(m => m.state === 'normal'), restNormal: rest.length > 0 && rest.every(m => m.state === 'normal') };
  }
  function demoA() {
    const n = D.week;
    const latAll = H.latency.slice(0, n).map((v, i) => D.over[i] ?? v);
    const pac = H.pacing.slice(0, n).map(v => Math.round(v)) /* 一晚幾次：整數 */, resp = H.resp.slice(0, n), dates = H.dates.slice(0, n);
    const skip = i => !!INV[i] && D.over[i] == null;
    const vi = latAll.map((_, i) => i).filter(i => !skip(i));
    const lat = vi.map(i => latAll[i]), latDates = vi.map(i => dates[i]);
    const skipped = latAll.map((_, i) => i).filter(skip).map(i => ({ i, why: INV[i] }));
    const ready = n >= BASE_N && lat.length >= BASE_N;
    const dl = ready ? M.baselineDrift(lat) : null, dp = ready ? M.baselineDrift(pac, { minSd: PAC_MIN_SD }) : null;
    const respAbs = M.absoluteThreshold(resp, M.BREATH_LIMIT);
    const mets = buildMets({ dl, dp, respAbs, latDates, dates, respDates: dates, respU: '次', resp }); // 示範資料一週量一次，單位是「次」
    return { mine: false, n, unit: '週', lat, latAll, latDates, vi, skipped, miss: [], skip, pac, resp, respDates: dates, respU: '次', dates, ready, dl, dp, respAbs, mets, alerts: mets.filter(m => m.state === 'alert'),
      older: n >= 28, weekNo: n, rests: D.rests.length, nopet: skipped.filter(x => x.why === 'nopet').length + D.extra.filter(x => x.invalid === 'nopet').length };
  }
  // 我的資料：同樣的形狀，但每個數字都來自使用者存下來的真實影片
  //   找到零食時間＝有效的「藏零食」影片（依日期排序）的到達時間；品質不合格的影片是 skipped（附原因）；
  //   毛孩沒走到目標的影片是有效的參與紀錄（miss），但不產生數值。有效數值滿 8 筆才有基準與偏離判斷。
  // 「週」只有一種算法：從第一筆紀錄（影片、照片、日記、量測或請假）那一刻起，每 7 天一週；還沒有紀錄就是第 1 週。
  // 「第 N 週」和「本週已完成／本週已請假」都用這裡的 weekNo 與 start（這一週開始的時間）
  function mineWeek(all) { const ts = [...(all || []).map(i => +new Date(i.at)), ...U.rests.map(r => +new Date(r.at))].filter(t => Number.isFinite(t) && t >= MIN_T && t <= Date.now() + DAY);
    const first = ts.length ? Math.min(...ts) : null, weekNo = first == null ? 1 : Math.max(1, Math.floor((Date.now() - first) / (7 * DAY)) + 1);
    return { first, weekNo, start: first == null ? null : first + (weekNo - 1) * 7 * DAY }; }
  // 這一週請過假了嗎（我的資料：上面那種週；示範資料：示範的第幾週）。一週只能請一次
  const restedThisWeek = () => (mode === 'demo' ? D.rests.some(r => r.wk === D.week) : (w => w.start != null && U.rests.some(r => +new Date(r.at) >= w.start))(mineWeek(EXT.items())));
  function mineA() {
    const all = EXT.items() || [], asc = (x, y) => (x.at < y.at ? -1 : 1);
    const clips = all.filter(i => i.kind === 'clip').sort(asc), hide = clips.filter(c => c.ch === 'hide');
    const n = hide.length, idx = hide.map((_, i) => i), dates = hide.map(c => dkey(c.at));
    const skip = i => !!(hide[i] && hide[i].q && hide[i].q.bad);
    const latAll = hide.map((c, i) => { const v = skip(i) ? null : M.keyValue('hide', c.m); return v == null ? null : +v.toFixed(1); });
    const vi = idx.filter(i => latAll[i] != null), lat = vi.map(i => latAll[i]), latDates = vi.map(i => dates[i]);
    const skipped = idx.filter(skip).map(i => ({ i, why: hide[i].q.bad })), miss = idx.filter(i => !skip(i) && latAll[i] == null).map(i => ({ i }));
    const ready = lat.length >= BASE_N, dl = ready ? M.baselineDrift(lat) : null;
    // 睡眠呼吸：同一天量幾次都只算一天（取中位數）。「持續」看的是連續幾天，不是連續幾次
    const daily = M.dailyBreathing(all), respDates = daily.dates, resp = daily.values;
    // 「連續 3 天」＝相鄰的日曆日：兩個量測日中間隔了一天以上，連續就斷了
    const dayNo = k => { const p = k.split('-'); return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / DAY); };
    const respAbs = M.absoluteThreshold(resp, M.BREATH_LIMIT, respDates.map((k, i) => i > 0 && dayNo(k) - dayNo(respDates[i - 1]) > 1));
    const mets = buildMets({ dl, dp: null, respAbs, latDates, dates, respDates, resp }), completion = M.completionState(all);
    if (completion.state === 'watch') mets.push({ k: 'completion', name: '藏零食完成情況', state: 'watch', say: '連續未找到目標', watchS: `最近 ${completion.run} 個有效紀錄日都未找到零食（${md(completion.dates[0])} 起）。請先核對拍攝與遊戲條件，並把這段變化記下來與獸醫討論；這不等同失智`, histS: '', d: completion });
    const { first, weekNo, start } = mineWeek(all);
    return { mine: true, n, unit: '次', lat, latAll, latDates, vi, skipped, miss, skip, pac: [], resp, respDates, respU: '天', dates, ready, dl, dp: null, respAbs, mets, alerts: mets.filter(m => m.state === 'alert'),
      older: false, completion, weekNo, first, weekStart: start, clips, hide, rests: U.rests.length, nopet: clips.filter(c => c.q && c.q.bad === 'nopet').length };
  }
  const A = () => (mode === 'demo' ? demoA() : mineA());
  const f1 = M.f1;
  // 日期一律寫成 M/D（不補零）；需要年份的地方（報告的觀察期間）寫成 Y/M/D
  const md = k => { const p = String(k).split('-'); return `${+p[1]}/${+p[2]}`; };
  const ymd = k => { const p = String(k).split('-'); return `${+p[0]}/${+p[1]}/${+p[2]}`; };
  // 本週挑戰永遠是藏零食（只有它進存摺的基準與趨勢）；繞路、叫名字、新玩具是隨時可選的「加碼挑戰」
  const CORE = 'hide';
  Object.defineProperty(S, 'ch', { enumerable: true,
    get: () => (U.pick && U.pick.k !== CORE && M.CHALLENGES[U.pick.k] ? U.pick.k : CORE),
    set: k => { U.pick = k === CORE || !M.CHALLENGES[k] ? null : { k }; } });

  // ── 點數與肉球 ───────────────────────────────────────
  // 點數只在「動作完成」時給；note / photo / share / sleep 等每天每種最多一次
  // 回傳實際拿到幾點：存檔失敗時是 0，而且狀態會還原
  const credit = (st, n, why) => { st.points += n; st.log.unshift({ why, n, at: Date.now() }); st.log = st.log.slice(0, 12); };
  function earn(n, why, st) { st = st || cur(); return commit(() => credit(st, n, why)) ? n : 0; }
  // 今天領過了嗎：存的日期是今天，或比今天還晚（時鐘被往回調）都算領過，不會再給一次
  const claimed = v => typeof v === 'string' && v >= today();
  function earnDaily(type, n, why, st) { st = st || cur(); if (claimed(st.daily[type])) return 0; return commit(() => { st.daily[type] = today(); credit(st, n, why); }) ? n : 0; }
  const doneToday = (type, st) => claimed((st || cur()).daily[type]);
  const quizDue = st => { st = st || cur(); return !st.quizPaidAt || Date.now() - st.quizPaidAt >= M.QUIZ_DAYS * DAY; };
  // 肉球：我的資料用一個只增不減的計數器；示範資料由週數推算。兩邊都是每滿 STAMP_N 個捐 1 公斤、卡片重新開始
  const STAMP_N = M.STAMP_N;
  // 真實影片的獎勵（永遠記在「我的資料」）：每個挑戰每天第一支存下的影片才有點數和肉球，之後的照樣存進回憶冊
  const clipDue = ch => !claimed(U.daily['clip:' + ch]);
  // 今天這個挑戰的第一支是花絮（+10），之後存了一支有效的：補 +10（不再蓋肉球），一天一次
  const clipTop = ch => !clipDue(ch) && claimed(U.daily['clipbad:' + ch]);
  function clipReward(ch, bad) {
    if (!bad && clipTop(ch)) { const ok = commit(() => { delete U.daily['clipbad:' + ch]; credit(U, 10, (M.CHALLENGES[ch] || M.CHALLENGES.hide).name + '（補有效影片）'); }); return { ok, first: false, topup: ok, got: ok ? 10 : 0, full: false }; }
    if (!clipDue(ch)) return { ok: true, first: false, got: 0, full: false };
    const n = bad ? 10 : 20; let full = false;
    const ok = commit(() => { U.daily['clip:' + ch] = today(); if (bad) U.daily['clipbad:' + ch] = today(); else delete U.daily['clipbad:' + ch]; credit(U, n, (M.CHALLENGES[ch] || M.CHALLENGES.hide).name + (bad ? '（花絮）' : '')); U.stamps++; full = U.stamps % STAMP_N === 0; if (full) U.donated++; });
    return { ok, first: true, got: ok ? n : 0, full: ok && full };
  }
  const card = () => { const t = mode === 'demo' ? D.week + D.extra.length : U.stamps; return { total: t, on: t % STAMP_N, cards: Math.floor(t / STAMP_N), donated: mode === 'demo' ? Math.floor(t / STAMP_N) + D.redeemed : U.donated }; };
  function celebrate() {
    sheet(`<div class="center" style="font-size:54px;line-height:1.2">🎉</div><div class="h center">集滿 ${STAMP_N} 個肉球！</div>
      <div class="sub center" style="font-size:13.5px;color:${O};margin-bottom:6px">已替浪浪捐出 1 公斤飼料<br><small style="color:var(--mute)">（示範：合作對象洽談中）</small></div>
      <div class="sub center">累計捐出 ${card().donated} 公斤。集點卡重新開始，繼續一起玩！</div><button class="btn" data-act="closeSheet">太棒了</button>`);
  }
  function pawCard() { const c = card(); return `<div class="paws">${Array.from({ length: STAMP_N - 1 }, (_, i) => `<span class="${i < c.on ? '' : 'off'}">${paw(18)}</span>`).join('')}<span class="gift">🎁</span></div>`; }

  // 示範動畫的場景：年輕（直接、快）與年長（猶豫、繞路）兩種軌跡
  function mk(plan, release, target) {
    const lerp = (a, b, f) => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
    const at = t => {
      for (let i = 1; i < plan.length; i++) if (t <= plan[i][0]) {
        const [t0, p0] = plan[i - 1], [t1, p1] = plan[i];
        return lerp(p0, p1, (t - t0) / (t1 - t0 || 1));
      }
      return plan[plan.length - 1][1];
    };
    const duration = plan[plan.length - 1][0], track = [];
    for (let t = 0; t <= duration + 1e-9; t += 0.2) { const p = at(t); track.push({ t: +t.toFixed(2), x: p.x, y: p.y, w: 0.18, h: 0.16 }); }
    return { track, at, duration, release, target };
  }
  const P = (x, y) => ({ x, y });
  function sceneFor(ch, older) {
    const nm = U.pet.name; // 這裡的文字用 textContent 顯示，不需要跳脫
    if (ch === 'hide') {
      const tr = M.demoTrack(older), dis = P(0.30, 0.30);
      return { tr, opts: { distractor: dis }, items: [{ ...tr.target, e: '🥤', l: '有零食' }, { ...dis, e: '🥤', l: '空杯' }], pre: '看好囉，零食藏進右邊！等 20 秒…（示範快轉）', go: '放開！去找零食' };
    }
    if (ch === 'detour') {
      const s = P(0.18, 0.82), t = P(0.5, 0.2);
      const tr = older
        ? mk([[0, s], [1, s], [2.4, s], [4.5, P(0.45, 0.66)], [7.6, P(0.46, 0.65)], [9.6, P(0.2, 0.5)], [11.6, P(0.26, 0.24)], [12.8, t], [14, t]], 1, t)
        : mk([[0, s], [1, s], [1.5, s], [3, P(0.8, 0.58)], [4.2, P(0.76, 0.26)], [5, t], [6.5, t]], 1, t);
      return { tr, opts: {}, items: [{ ...t, e: '🦴', l: '零食' }, { x: 0.5, y: 0.5, e: '🧺🧺', l: '障礙物' }], pre: '零食放在洗衣籃後面…', go: '放開！要繞過去才拿得到' };
    }
    if (ch === 'name') {
      const p = P(0.7, 0.36), o = P(0.24, 0.82);
      const tr = older ? mk([[0, p], [1.5, p], [4.7, p], [8.5, o], [10, o]], 1.5, o) : mk([[0, p], [1.5, p], [2.1, p], [4, o], [5.5, o]], 1.5, o);
      return { tr, opts: {}, items: [{ ...o, e: '🧍', l: '你' }], pre: `${nm}正在做自己的事…（手機架在旁邊拍）`, go: `「${nm}！」` };
    }
    const s = P(0.2, 0.8), t = P(0.72, 0.42);
    const tr = older ? mk([[0, s], [1, s], [5.6, s], [9, t], [10.6, t], [12.4, P(0.4, 0.74)], [13.4, P(0.4, 0.74)]], 1, t) : mk([[0, s], [1, s], [1.8, s], [4, t], [9, t]], 1, t);
    return { tr, opts: {}, items: [{ ...t, e: '🧸', l: '新玩具' }], pre: '放下一個沒玩過的玩具…', go: '不引導，看牠自己的反應' };
  }

  // 拍攝狀況（示範控制可切換）：順利／太暗／跑出畫面／不想玩
  function buildScene(cond) {
    const sc = sceneFor(S.ch, demoA().older), tr = sc.tr, s = tr.at(0), r = tr.release;
    sc.ch = S.ch;
    if (cond === 'dark') sc.dark = true;
    if (cond === 'out') sc.tr = mk([[0, s], [r, s], [r + 0.8, s], [r + 3.2, P(1.22, 0.62)], [r + 6, P(1.22, 0.62)]], r, tr.target);
    if (cond === 'nopet') { sc.tr = mk([[0, s], [r, s], [r + 6.5, s]], r, tr.target); sc.mood = 'sleep'; sc.go = '……（沒有要動的意思）'; }
    return sc;
  }
  // 實際送進演算法的軌跡：太暗時多數畫面偵測不到，跑出畫面後就沒有座標
  function measure(sc) {
    const tr = sc.tr, total = tr.track.filter(p => p.t >= tr.release).length;
    let track = tr.track;
    if (sc.dark) track = track.filter((p, i) => i % 4 === 0);
    track = track.filter(p => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1);
    return M.challengeMetrics(track, tr.release, tr.target, { totalSamples: total, ...sc.opts });
  }
  // 品質把關（示範動畫）：門檻與說明文字和真實影片共用 M.QUALITY / M.REJECT
  function quality(sc, m) {
    const nm = U.pet.name, tr = sc.tr, s = tr.at(0), cov = m.coverage == null ? 1 : m.coverage, pct = Math.round(cov * 100), TH = M.QUALITY;
    const moved = Math.max(...tr.track.map(p => Math.hypot(p.x - s.x, p.y - s.y)));
    if (cov < TH.coverage && sc.dark) return { pct, ...M.reject('dark', nm, `只有 ${pct}% 的畫面追蹤得到${nm}，算出來的數字不可靠。`) };
    if (cov < TH.coverage) return { pct, ...M.reject('out', nm, `只有 ${pct}% 的畫面裡有${nm}，路線接不起來。`) };
    if (moved < TH.moved) return { pct, ...M.reject('nopet', nm, '牠沒有離開起點。沒興趣不等於變慢，所以這次不算進趨勢。') };
    return { bad: null, pct };
  }
  const capOf = o => (o.q && o.q.bad ? o.q.cap : M.caption(o.sc.ch, o.m)); // 未跳脫的文字

  // 場景播放器（用 setInterval，分頁在背景也不會停）
  function sceneHTML(sc, o = {}) {
    return `<div class="scene ${o.cls || ''}" id="${o.id || 'sc'}">
      ${sc.items.map(i => `<div class="it" style="left:${i.x * 100}%;top:${i.y * 100}%">${i.e}<small>${i.l}</small></div>`).join('')}
      <svg class="trk" viewBox="0 0 100 100" preserveAspectRatio="none"><polyline fill="none" stroke="#ff7a3d" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>
      <div class="bbox" data-l="${kindZh()} 0.97" style="width:74px;height:84px"></div>
      <div class="actor">${o.hat ? `<span class="hat">${o.hat}</span>` : ''}${body(58, o.mood || 'happy')}</div>
      <div class="hud">${o.hud || ''}</div>${o.extra || ''}
      <div class="say"></div></div>`;
  }
  function play(id, sc, o = {}) {
    const root = document.getElementById(id); if (!root) return;
    const actor = root.querySelector('.actor'), bbox = root.querySelector('.bbox'), line = root.querySelector('polyline'), say = root.querySelector('.say'), clock = root.querySelector('.clock');
    const speed = o.speed || 2, tr = sc.tr; let t = 0, pts = [], last = tr.at(0);
    const place = p => { actor.style.left = bbox.style.left = p.x * 100 + '%'; actor.style.top = bbox.style.top = p.y * 100 + '%'; };
    place(last); say.textContent = sc.pre;
    const iv = every(() => {
      t += 0.05 * speed;
      const p = tr.at(Math.min(t, tr.duration));
      actor.classList.toggle('walk', Math.hypot(p.x - last.x, p.y - last.y) > 0.002); last = p;
      place(p);
      if (t >= tr.release) { pts.push(`${(p.x * 100).toFixed(1)},${(p.y * 100).toFixed(1)}`); line.setAttribute('points', pts.join(' ')); if (!o.keepSay) say.textContent = sc.go; }
      if (clock) clock.textContent = '00:' + String(Math.floor(Math.min(t, tr.duration))).padStart(2, '0');
      if (o.onTick) o.onTick(t);
      if (t >= tr.duration + 0.4) {
        clearInterval(iv); actor.classList.remove('walk');
        if (o.loop) { later(() => { pts = []; line.setAttribute('points', ''); play(id, sc, o); }, 900); }
        if (o.onDone) o.onDone();
      }
    }, 50);
  }

  // ── 共用元件 ─────────────────────────────────────────
  const hd = () => `<div class="hd"><div class="logo" data-act="settings" aria-label="設定">${paw(22)} 腦力存摺<span class="gear">⚙︎</span></div><div class="pts" data-act="tab:points">🦴 ${S.points}</div></div>`;
  const PART_FAIL = '已存進回憶冊，但點數沒有記上（裝置空間可能不足）'; // 影片／日記／照片存好了，但點數那一步沒寫進去
  function toast(msg, ms) { if (msg !== SAVE_FAIL && msg !== PART_FAIL && Date.now() - failAt < 1500) return; /* 剛提示過儲存失敗：不要被後面的「成功」訊息蓋掉 */ const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, ms || 2300); }
  let sheetOpener = null;
  function sheet(html) {
    const s = $('#sheet'), active = document.activeElement, action = s.contains(active) && active.dataset.act;
    if (s.hidden) sheetOpener = active;
    s.innerHTML = `<div class="sh" role="dialog" aria-modal="true" aria-label="選單" tabindex="-1">${html}</div>`; s.hidden = false;
    queueMicrotask(() => { if (s.hidden) return; const same = action && [...s.querySelectorAll('[data-act]')].find(e => e.dataset.act === action); (same || s.querySelector('button,a[href],input:not([hidden]),[tabindex="0"]') || s.firstElementChild).focus(); });
  }
  function closeSheet() { const s = $('#sheet'), wasOpen = !s.hidden; s.hidden = true; s.innerHTML = ''; if (wasOpen) { const e = sheetOpener && sheetOpener !== document.body && sheetOpener.isConnected && sheetOpener.getClientRects().length ? sheetOpener : $('#tab button.on'); if (e) e.focus(); sheetOpener = null; } }
  document.addEventListener('keydown', e => {
    const s = $('#sheet'); if (s.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); closeSheet(); return; }
    if (e.key !== 'Tab') return;
    const nodes = [...s.querySelectorAll('button,a[href],input:not([type="hidden"]),select,textarea,summary,iframe,[tabindex="0"]')].filter(x => !x.disabled && x.getClientRects().length);
    if (!nodes.length) { e.preventDefault(); s.firstElementChild.focus(); return; }
    const first = nodes[0], last = nodes[nodes.length - 1];
    if (e.shiftKey && (document.activeElement === first || !s.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (document.activeElement === last || !s.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
  });
  // 趨勢圖：0 筆時回傳空狀態，1 筆時只畫一個點
  // sh：要畫底色的偏離（預設用 d）：每一段偏離各塗自己的範圍；目前還在持續的那一段塗到最右邊。o.int＝縱軸是次數（不寫小數）
  function chart(vals, dates, d, color = '#FF9A3D', g, sh) {
    vals = (vals || []).filter(v => typeof v === 'number' && Number.isFinite(v));
    if (!vals.length || !dates || !dates.length) return `<div class="empty">還沒有可以畫成圖的紀錄</div>`;
    const W = 330, Ht = 130, l = 30, r = 10, t = 12, b = 20;
    const lo0 = Math.max(0, Math.min(...vals, d ? d.band[0] : Infinity)), hi0 = Math.max(...vals, d ? d.band[1] : -Infinity);
    const padv = (hi0 - lo0) * 0.12 || 1, lo = Math.max(0, lo0 - padv), hi = hi0 + padv;
    const xo = k => l + (W - l - r) * (g ? (g.total < 2 ? 0.5 : k / (g.total - 1)) : (vals.length < 2 ? 0.5 : k / (vals.length - 1)));
    const x = i => xo(g ? g.vi[i] : i), y = v => t + (Ht - t - b) * (1 - (v - lo) / (hi - lo));
    const band = d ? `<rect x="${l}" y="${y(d.band[1])}" width="${W - l - r}" height="${Math.max(2, y(Math.max(lo, d.band[0])) - y(d.band[1]))}" rx="6" fill="#D6F3E2"/>` : '';
    sh = sh || d || {}; const word = sh.word || '偏離', ax = v => (sh.int ? String(Math.round(v)) : v.toFixed(1));
    const al = (sh.episodes || []).map(ep => { const live = ep === sh.now, x0 = x(ep.start) - 4, x1 = live ? W - r + 4 : x(ep.end) + 4;
      return `<rect class="${live ? 'epnow' : 'eppast'}" x="${x0.toFixed(1)}" y="${t - 6}" width="${Math.max(8, x1 - x0).toFixed(1)}" height="${Ht - t - b + 10}" rx="8" fill="${live ? '#FFD2DE' : '#FFE7C2'}" opacity=".6"/><text x="${Math.min(x(ep.start), W - r - 48).toFixed(1)}" y="${t + 4}" style="fill:${live ? '#B3261E' : '#7A5520'};font-weight:800">${live ? '持續' + word : '曾' + word}</text>`; }).join('');
    const ptsS = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    const mark = (list, s) => (list || []).map(k => `<text x="${xo(k.i)}" y="${Ht - b - 3}" text-anchor="middle" style="fill:#6B5743;font-weight:800">${s}</text>`).join('');
    return `<svg class="chart" viewBox="0 0 ${W} ${Ht}" width="100%">${al}${band}
      ${vals.length > 1 ? `<polyline fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" points="${ptsS}"/>` : ''}
      ${vals.map((v, i) => (i === vals.length - 1 || vals.length < 4 ? `<circle cx="${x(i)}" cy="${y(v)}" r="${i === vals.length - 1 ? 5.5 : 3.5}" fill="#fff" stroke="${color}" stroke-width="3"/>` : '')).join('')}
      ${g ? mark(g.skipped, '×') + mark(g.miss, '○') : ''}
      <text x="2" y="${y(hi0) + 3}">${ax(hi0)}</text>${hi0 > lo0 ? `<text x="2" y="${y(lo0) + 3}">${ax(lo0)}</text>` : ''}
      <text x="${l}" y="${Ht - 4}">${md(dates[0])}</text>${dates.length > 1 ? `<text x="${W - r}" y="${Ht - 4}" text-anchor="end">${md(dates[dates.length - 1])}</text>` : ''}</svg>`;
  }
  const UNVER = '準確度尚未驗證';
  const kindZh = () => (U.pet.kind === 'cat' ? '貓' : '狗');

  // ── 分頁 ─────────────────────────────────────────────
  const TABS = [['home', '🐾', '挑戰'], ['feed', '🎞', '影片'], ['album', '📔', '回憶'], ['bank', '📒', '存摺'], ['quiz', '💬', '小聊聊'], ['report', '🩺', '報告']];
  function renderTab() { $('#tab').innerHTML = TABS.map(t => `<button class="${S.tab === t[0] ? 'on' : ''}" data-act="tab:${t[0]}"${S.tab === t[0] ? ' aria-current="page"' : ''}><i>${t[1]}</i>${t[2]}</button>`).join(''); }

  function vHome() {
    const C = M.CHALLENGES, c = C[S.ch], k = card(), a = A(), demo = mode === 'demo', nm = pname(), own = S.ch !== CORE, care = insight(a);
    // 本週＝mineWeek 的那一週。只有「有效」的藏零食影片才算本週已完成；被退回的花絮、請假各有自己的說法
    const inWk = x => a.weekStart != null && +new Date(x.at) >= a.weekStart && +new Date(x.at) <= Date.now() + DAY;
    const wkHide = !demo && !own ? (a.hide || []).filter(inWk) : [], doneC = wkHide.filter(x => !(x.q && x.q.bad)).pop() || null, rej = doneC ? [] : wkHide.filter(x => x.q && x.q.bad);
    const rested = !own && restedThisWeek();
    const doneDay = doneC ? `週${'日一二三四五六'[new Date(doneC.at).getDay()]}（${md(dkey(doneC.at))}）` : '', again = clipDue(CORE) ? '再玩一次' : '再玩一次（今天不重複蓋肉球）';
    const rejNote = rej.length ? `本週拍過 ${rej.length} 次，但沒有計入（${[...new Set(rej.map(x => M.rejectLabel(x.q.bad)))].map(esc).join('、')}）——可以再拍一次` : '';
    const heroNote = doneC ? `${doneDay}已完成本週的${C[CORE].chip}。想再玩也可以：${clipDue(CORE) ? '今天第一支照樣蓋肉球' : '影片照樣收進回憶冊，今天不重複蓋肉球'}。`
      : rested ? `本週已請假。想玩還是可以玩，影片照樣會存進存摺。${rej.length ? `<br>${rejNote}` : ''}`
        : rej.length ? rejNote : `每週一次${C[CORE].chip}，是存摺趨勢的主要依據`;
    // 今天做過的任務打勾（每天歸零）；真實任務做完還可以再做一次，只是不再計點
    const task = (key, e, name, pts, inner, again) => `<div class="li"><span>${e} ${name}</span>${doneToday(key) ? `<span class="done">✓ 今天完成</span>${again ? inner('再一次', 'go again') : ''}` : inner(`🦴 +${pts}`, 'go')}</div>`;
    const go = act => (t, cls) => `<span class="${cls}" data-act="${act}">${t}</span>`;
    const tasks = demo
      ? task('bowl', '📷', '拍飯碗', 5, go('photo:bowl')) + task('poop', '💩', '便便打卡', 5, go('photo:poop')) + task('sleep', '😴', '錄 1 分鐘睡覺', 10, go('sleep'))
      : task('sleep', '😴', '錄 1 分鐘睡覺（量呼吸）', 10, go('sleep'), true) + task('note', '✍️', '寫一句今天的日記', 3, go('note'), true) + task('photo', '📷', '加一張照片', 5, (t, cls) => `<label class="${cls}"><input type="file" accept="image/*" hidden data-file="photo">${t}</label>`, true);
    return `${hd()}
    ${window.BBTrendUI ? window.BBTrendUI.home() : ''}
    <details class="baseline-track"><summary>固定健康追蹤・藏零食與加碼量測</summary><div class="sub">每週娛樂題目會更換；固定追蹤須維持相同拍法，才能和自己的舊紀錄比較。</div>
<div class="hero ears"><span class="tag" id="herotag">${own ? '加碼挑戰' : doneC ? '本週已完成 ✓' : rested ? '本週已請假' : '本週挑戰'}・第 ${a.weekNo} 週</span><h3>${c.name}</h3><p>${c.short}</p>
      <div class="hb">${own ? '想玩再玩！' : doneC ? '這週玩過了！' : rested ? '這週先休息' : rej.length ? '再試一次？' : '今天玩這個！'}</div><div class="masc">${face(104, 'happy')}</div>
      <button class="btn" data-act="guide" id="herobtn">${paw(16, 'currentColor')} ${doneC ? again : rej.length ? '再拍一次' : '開始挑戰'}</button>
      <div class="sub center" id="heronote" style="margin-top:8px;color:var(--ink)"${own ? ` data-act="ch:${CORE}"` : ''}>${own ? `加碼挑戰不算進趨勢。<u>回到本週挑戰：${C[CORE].chip}</u>` : heroNote}</div></div>
    <div class="chips">${Object.keys(C).map(x => `<div class="chip ${x === S.ch ? 'on' : ''}" data-act="ch:${x}">${x === CORE ? '' : '<em>加碼</em>'}<i>${C[x].emoji}</i>${C[x].chip}</div>`).join('')}</div></details>
    <div class="card"><div class="h">可愛值得分享，變化值得留下</div><div class="sub">把${nm}的日常剪成精華，留住每一次小成就。健康數值只留在存摺與報告，分享影片不附上。</div><button class="btn sm ghost" data-act="tab:album">看看我的精華與回憶</button></div>
    <div class="card" id="care-progress"><div class="h">${care.needsVet ? '有變化，看看觀察報告' : care.watch.length ? '最近有幾次不太一樣' : '照護紀錄進度'}${demo ? '<small class="demo-tag">示範資料</small>' : ''}</div><div class="sub">${care.needsVet ? '有紀錄需要進一步評估，可把報告帶給獸醫討論。<br>' : care.watch.length ? '有指標正在留意中，請到存摺查看日期與變化。<br>' : ''}${a.ready ? '已建立自己的藏零食基準，持續記錄才能比較變化。' : `有效藏零食紀錄 ${a.lat.length} / ${BASE_N} 次；藏零食基準建立前，無法判定這項表現是否持續偏離。`}<br>追蹤的是已存下的挑戰表現與睡眠呼吸，並非全天候監控。觀察到的其他變化可補進日記或小聊聊。</div><div class="two"><button class="btn sm" data-act="tab:${care.needsVet ? 'report' : 'bank'}">${care.needsVet ? '看觀察報告' : '看趨勢與變化'}</button><button class="btn sm ghost" data-act="tab:quiz">補充日常觀察</button></div></div>
    <div class="card"><div class="h">已經集到 ${k.on} 個肉球 ${k.on ? '🔥' : '🐾'}</div><div class="sub">${demo ? '每完成一次挑戰蓋一個。' : '每個挑戰每天第一支存下的影片蓋一個。'}集滿 ${STAMP_N} 個，就替浪浪捐 1 公斤飼料（示範：合作對象洽談中）。${k.cards ? `已集滿 ${k.cards} 張、捐出 ${k.donated} 公斤。` : ''}</div>
      ${pawCard()}</div>
    <div class="card"><div class="h">今日小任務</div>${tasks}<div class="sub" style="margin-top:6px">每種任務每天計點一次，隔天重新開始。</div></div>
    ${demo ? `<div class="card"><div class="h">📹 客廳攝影機</div><div class="sub">不在家也能丟一顆零食，順便記錄${nm}的反應。</div>
      <div class="two"><button class="btn sm ghost" data-act="cam">遠端餵零食</button><button class="btn sm ghost" data-act="night">昨晚紀錄</button></div></div>`
    : `<div class="card"><span class="tag lt">示範功能</span><div class="h">還沒開放的功能，先看示範</div><div class="sub">下面四項是模擬畫面：需要連接寵物攝影機或尚未完成，不會寫進你的存摺，也不計點。</div>
      <div class="two"><button class="btn sm ghost" data-act="cam">📹 客廳攝影機<small class="demo-tag">示範</small></button><button class="btn sm ghost" data-act="night">🌙 昨晚紀錄<small class="demo-tag">示範</small></button></div>
      <div class="two"><button class="btn sm ghost" data-act="photo:bowl">📷 拍飯碗<small class="demo-tag">示範</small></button><button class="btn sm ghost" data-act="photo:poop">💩 便便打卡<small class="demo-tag">示範</small></button></div></div>`}`;
  }

  // 存摺「最近存入」的一列（我的資料：真實影片與呼吸量測）
  function realRow(i) {
    const dt = md(dkey(i.at));
    if (i.kind === 'breath') return `<div class="li" data-act="bview:${esc(i.id)}"><span>${dt}　睡眠呼吸<small>${UNVER}</small></span><span>${f1(i.bpm)} 次／分　<i class="stampmark">存</i></span></div>`;
    const c = M.CHALLENGES[i.ch] || M.CHALLENGES.hide, bad = i.q && i.q.bad;
    return `<div class="li" data-act="rview:${esc(i.id)}"><span>${dt}　${c.chip}</span>${bad ? `<span class="nc">未計入・${esc(M.rejectLabel(bad))}</span>` : `<span>${M.keyText(i.ch, i.m)}　<i class="stampmark">存</i></span>`}</div>`;
  }
  function vBank() {
    const a = A(), nm = pname(), mine = a.mine, left = Math.max(1, BASE_N - a.lat.length), I = insight(a), met = k => a.mets.find(m => m.k === k);
    const watchT = I.watch.map(m => m.watchS).join('；'), histT = I.hist.map(m => m.histS).join('；');
    const repBtn = `<button class="btn sm" data-act="tab:report" style="margin-top:8px">看給獸醫的報告</button>`;
    // 提示只有幾種，從上到下取第一個符合的；「穩定／回到平常」只在每個指標都是 normal 而且報告第四節沒有任何一列時才說
    const bubble = mine && !a.clips.length && !a.resp.length && !I.needsVet
      ? `<div class="bub good"><b>我的存摺還是空的</b>去「挑戰」拍第一支影片吧！這裡只會出現你自己存下來的紀錄。<button class="btn sm" data-act="tab:home" style="margin-top:8px">去玩第一個挑戰</button></div>`
      : I.alert.length ? `<div class="bub" id="bankalert"><b>最近我${I.alert.map(m => m.say).join('、')}了</b>${I.alert.map(m => m.alertS).join('；')}。${watchT ? watchT + '。' : ''}這不是診斷，建議帶報告去看獸醫。${repBtn}</div>`
        : I.needsVet ? `<div class="bub" id="bankvet"><b>報告裡有想請獸醫看的項目</b>${I.ddx.map(d => d[0]).join('；')}。${watchT ? watchT + '。' : ''}這不是診斷，建議帶報告去看獸醫。${repBtn}</div>`
          : I.watch.length ? `<div class="bub" id="bankwatch"><b>有幾次不太一樣，我們留意中</b>${watchT}。${histT ? histT + '。' : ''}${a.ready ? '' : `找零食的基準還在建立（${a.lat.length} / ${BASE_N} 次）。`}</div>`
            : !a.ready ? `<div class="bub good"><b>正在認識我的日常</b>再 ${left} 次有效的藏零食紀錄，就能建立我自己的基準。拍不好或我不想玩的那幾次不算，慢慢來就好！</div>`
              : histT ? `<div class="bub good" id="bankwas"><b>我最近回到平常了</b>${histT}。這段紀錄會留在報告裡，繼續每週一起玩就好。</div>`
                : `<div class="bub good"><b>我最近都很穩定！</b>每一項都在我自己的平常範圍裡。</div>`;
    // 每一列：最新一筆讀數＋目前的狀態。「平常」兩個字只在 normal 出現；睡眠呼吸尚未驗證，normal 時不下評語
    const row = (label, v, unit, m, note) => { const st = m ? m.state : '', tag = st === 'alert' ? (m.k === 'resp' ? '持續偏高' : '↑ 持續偏離') : st === 'watch' ? '留意中' : st === 'normal' && m.k !== 'resp' ? '平常' : '';
      return `<div class="li"><span>${label}${note ? `<small>${note}</small>` : ''}</span><b class="${st === 'alert' ? 'up' : st === 'watch' ? 'wt' : 'ok'}" data-st="${st}">${v} ${unit}${tag ? ' ' + tag : ''}</b></div>`; };
    const cnt = k => a.skipped.filter(x => x.why === k).length, kinds = [...new Set(a.skipped.map(x => x.why))];
    const qual = `<div class="card"><div class="h">紀錄品質</div>
      <div class="li"><span>🎬 ${mine ? '藏零食影片' : '挑戰影片'}</span><b class="ok">${a.lat.length} 次有效 / ${a.n} ${a.unit}</b></div>
      ${a.skipped.length ? `<div class="li"><span>未計入 ${a.skipped.length} 次</span><span class="nc">${kinds.map(k => `${esc(M.rejectLabel(k))} ${cnt(k)}`).join('・')}</span></div>` : ''}
      ${a.miss.length ? `<div class="li"><span>${M.MISS} ${a.miss.length} 次</span><span class="nc">有參與，但沒有時間可以記</span></div>` : ''}
      <div class="li" id="partline"><span>🙋 參與度</span><span class="nc">請假 ${a.rests} 次・沒興趣 ${a.nopet} 次</span></div>
      <div class="sub" style="margin-top:8px">沒拍好、或${nm}不想玩的那幾次，不會算進趨勢，也不會被當成退步；連續三個有效紀錄日未找到目標會另列留意提醒，不換算成時間數值；請假和沒興趣另外記在「參與度」。圖上的 × 是未計入${mine ? '、○ 是沒到達' : '的週次。夜間踱步和睡眠呼吸不需要牠配合，所以每週都有資料'}。</div></div>`;
    const latCard = `<div class="card"><div class="h">${M.CHALLENGES.hide.labels.arrival}（秒）</div><div class="sub">${a.ready ? '綠色帶是牠自己的平常範圍；× 是未計入的紀錄；淡色底是連續 3 次以上超出的那幾段' : mine ? `每一點是一支有效的藏零食影片；累積 ${BASE_N} 次後，會出現牠自己的平常範圍` : `累積 ${BASE_N} 次有效紀錄後，會出現牠自己的平常範圍`}</div>
      ${a.lat.length ? chart(a.lat, a.dates, a.dl, '#FF9A3D', { vi: a.vi, total: a.n, skipped: a.skipped, miss: a.miss }) : `<div class="empty">${a.n ? '還沒有有效的藏零食紀錄' : '還沒有藏零食影片。存下第一支之後，這裡會開始畫出趨勢。'}</div>`}</div>`;
    const pacCard = mine
      ? `<div class="card"><div class="h">夜間踱步（次／晚）</div><div class="empty">需要連接寵物攝影機，尚未開放<br><span class="lnk" data-act="demo:40">看示範資料長什麼樣子</span></div></div>`
      : `<div class="card"><div class="h">夜間踱步（次／晚）</div><div class="sub">攝影機在 22:00–06:00 記錄到的來回走動</div>${chart(a.pac, a.dates, a.dp, '#8C7BFF', null, { ...(a.dp || {}), int: true })}
      <button class="btn sm ghost" data-act="night">看昨晚的紀錄</button></div>`;
    const respCard = `<div class="card"><div class="h">睡眠呼吸（次／分）</div><div class="sub">${mine ? `每天一個值（同一天量幾次取中位數）；連續 3 天高於 ${M.BREATH_LIMIT} 次才算持續偏高` : `示範資料每週量一次；連續 3 次高於 ${M.BREATH_LIMIT} 次才算持續偏高`}・<b>${UNVER}</b></div>
      ${a.resp.length ? chart(a.resp, a.respDates, null, '#35B5D9', null, { ...a.respAbs, word: '偏高' }) : `<div class="empty">還沒有量過。${nm}熟睡時錄 60 秒（至少 30 秒），再圈選胸腹量測。</div>`}
      <button class="btn sm ghost" data-act="sleep">${mine ? '用睡覺影片量一次' : '現在量一次'}</button></div>`;
    const sum = [], lastOf = v => v[v.length - 1];
    if (a.lat.length) sum.push(row('🥤 ' + M.CHALLENGES.hide.labels.arrival, f1(lastOf(a.lat)), '秒', met('lat'), '最新一次'));
    if (a.pac.length) sum.push(row('🌙 夜間踱步', M.cnt(lastOf(a.pac)), '次', met('pac'), '最新一晚'));
    if (a.resp.length) sum.push(row('😴 睡眠呼吸', f1(lastOf(a.resp)), '次', met('resp'), `最新一${mine ? '天' : '次'}・${UNVER}`));
    let led;
    if (mine) { const rec = (EXT.items() || []).filter(i => i.kind === 'clip' || i.kind === 'breath').slice(0, 6); led = rec.length ? rec.map(realRow).join('') : '<div class="sub">還沒有紀錄。存下第一支挑戰影片後，會列在這裡。</div>'; }
    else led = D.extra.filter(x => !x.last).slice(-3).reverse().map(x => { const c = M.CHALLENGES[x.ch] || M.CHALLENGES.hide, dt = x.at ? md(dkey(x.at)) : '剛剛';
        return `<div class="li dep"><span>${dt}　${c.chip}${x.ch === CORE ? '' : '<small class="demo-tag">加碼</small>'}</span>${x.invalid ? `<span class="nc">未計入・${esc(M.rejectLabel(x.invalid))}</span>` : `<span>${esc(x.txt || (typeof x.v === 'number' ? f1(x.v) + ' 秒' : '已完成'))}　<i class="stampmark">存</i></span>`}</div>`; }).join('')
      + Array.from({ length: Math.min(5, a.n) }, (_, k) => { const idx = a.n - 1 - k, dt = md(a.dates[idx]);
      return a.skip(idx) ? `<div class="li"><span>${dt}　藏零食</span><span class="nc">未計入・${esc(M.rejectLabel(INV[idx]))}</span></div>`
        : `<div class="li"><span>${dt}　藏零食</span><span>${a.latAll[idx].toFixed(1)} 秒　<i class="stampmark">存</i></span></div>`; }).join('');
    return `${hd()}
    <div class="card"><div class="pet"><div class="ava">${face(54)}</div><div><div class="h" style="margin:0">${nm}的存摺</div>
      <div class="sub">${S.pet.age} 歲・${kindZh()}${U.pet.breed ? '・' + esc(U.pet.breed) : ''}・${mine ? `已存 ${a.clips.length} 支影片` : `已存 ${a.n} 週`}</div></div></div>
      ${a.ready ? '' : `<div class="prog"><i style="width:${Math.min(1, a.lat.length / BASE_N) * 100}%"></i></div><div class="sub" id="baseprog">建立基準中　${a.lat.length} / ${BASE_N} 次<br>只算有效的「${M.CHALLENGES.hide.chip}」影片；加碼挑戰（繞路、叫名字、新玩具）另外記錄，不算在這裡。</div>`}</div>
    <div class="saybox">${face(52, I.needsVet ? 'hmm' : I.watch.length ? 'smile' : 'happy')}${bubble}</div>
    ${latCard}${pacCard}${respCard}
    ${sum.length ? `<div class="card" id="banksum">${sum.join('')}</div>` : ''}
    ${!mine && EXT.bankExtra ? EXT.bankExtra() : ''}
    ${qual}
    <div class="sec">最近存入</div><div class="card led">${led}</div>`;
  }

  function vQuiz() {
    const dr = S.quizDraft, done = S.quiz, nm = pname(), demo = mode === 'demo';
    const auto = demo ? `<button class="btn ghost sm" data-act="quizAuto">一鍵示範作答</button>` : '';
    const when = done && done.at ? md(dkey(done.at)) : '';
    if (!dr && !done) return `${hd()}<div class="saybox">${face(70, 'happy')}<div class="bub good"><b>來聊聊我最近的樣子吧</b>${M.QUIZ.length} 個小問題，大約 2 分鐘。想到什麼答什麼就好，沒有標準答案。</div></div>
      <div class="card"><div class="h">腦力小聊聊</div><div class="sub">問題涵蓋迷失方向、社交互動、睡眠、居家習慣、學習記憶、活動量和焦慮七個面向。結果只是提醒，不是診斷。</div>
      <button class="btn" data-act="quizStart">開始聊聊${quizDue() ? '　🦴 +15' : ''}</button>${auto}
      <div class="sub center" style="margin-top:8px">${quizDue() ? `答完 ${M.QUIZ.length} 題才會拿到點數；每 ${M.QUIZ_DAYS} 天計點一次。` : `這 ${M.QUIZ_DAYS} 天已經領過點數了，還是可以再答一次更新結果。`}</div></div>`;
    if (dr) {
      const n = dr.ans.length, msgs = [];
      for (let i = 0; i < Math.min(n + 1, M.QUIZ.length); i++) {
        if (i < n - 2) continue;
        msgs.push(`<div class="msg a"><small>${M.QUIZ[i].d}　${i + 1} / ${M.QUIZ.length}</small>${M.quizText(i, nm, U.pet.kind)}</div>`);
        if (i < n) msgs.push(`<div class="msg u">${M.FREQ[dr.ans[i]]}</div>`);
      }
      return `${hd()}<div class="prog"><i style="width:${n / M.QUIZ.length * 100}%"></i></div><div class="chat">${msgs.join('')}</div>
      <div class="opts">${M.FREQ.map((f, i) => `<button data-act="ans:${i}">${f}</button>`).join('')}</div>
      <div class="sub center" id="quizfoot" style="margin-top:14px"><span class="lnk" data-act="quizStart">重新開始</span>　·　<span class="lnk" data-act="quizCancel">${done ? `先不答了（保留${when ? ' ' + when + ' ' : '上次'}的結果）` : '先不答了'}</span>${demo ? `　·　<span class="lnk" data-act="quizAuto">一鍵示範作答</span>` : ''}</div>`;
    }
    const r = M.scoreQuiz(done.ans), mx = quizMax();
    const col = { ok: 'good', warn: '', bad: '' }[r.tier], tl = { ok: '🟢 ', warn: '🟡 ', bad: '🔴 ' }[r.tier] + r.tierName;
    return `${hd()}<div class="saybox">${face(64, r.tier === 'ok' ? 'happy' : 'hmm')}<div class="bub ${col}" id="quizres"><b>${tl}（${r.total} / ${r.max} 分）</b>${r.advice}。</div></div>
      <div class="card"><div class="h">各面向${when ? `<small id="quizwhen" style="font-weight:600;color:var(--mute)">　${when} 填寫</small>` : ''}</div>${Object.keys(r.byDomain).map(d => `<div class="dom"><span>${d}</span><div><i style="width:${r.byDomain[d] / mx[d] * 100}%"></i></div><em>${r.byDomain[d]} / ${mx[d]}</em></div>`).join('')}
      <div class="sub" id="quizdisc" style="margin-top:8px">問卷為本原型自編題目，分級門檻為示範值，尚未經臨床驗證；正式版將改用已發表並可授權使用的量表。</div></div>
      <button class="btn" data-act="tab:report">看完整報告</button><button class="btn ghost sm" data-act="quizStart">重新作答</button>
      <div class="sub center">重新作答時，這一份結果會保留到新的一份答完為止。</div>`;
  }
  const quizMax = () => { const mx = {}; M.QUIZ.forEach(x => { mx[x.d] = (mx[x.d] || 0) + 4; }); return mx; };

  function vPoints() {
    const k = card(), demo = mode === 'demo';
    const rw = (key, e, name, sub, cost) => `<div class="li"><span>${e} ${name}<small>${sub}</small></span><span class="go" data-act="redeem:${key}:${cost}">🦴 ${cost}</span></div>`;
    return `${hd()}
    <div class="hero"><span class="tag">${demo ? '示範點數' : '我的點數'}</span><h3>🦴 ${S.points}</h3><p>${demo ? '這是示範資料的點數，和你自己的點數分開計算。' : '存下挑戰影片、做小任務、分享短影音，完成時才會拿到骨頭點數。'}</p><div class="masc">${face(92, 'wink')}</div></div>
    <div class="card"><div class="h">肉球集點卡　${k.on} / ${STAMP_N}</div>${pawCard()}
      <div class="sub" style="margin-top:8px">累計 ${k.total} 個肉球・集滿 ${k.cards} 張・已捐出 ${k.donated} 公斤飼料（示範：合作對象洽談中）。</div></div>
    <div class="sec">兌換<small>（示範：合作對象洽談中，目前不會真的寄出或捐出）</small></div>
    <div class="card">${rw('donate', '🏠', '捐 1 公斤飼料給收容所', '由合作收容所代收', 100)}${rw('consult', '🥣', '熟齡營養諮詢', '依年齡與體型給飲食建議', 150)}${rw('sticker', '✨', `${pname()}專屬貼圖包`, '用在短影音與 IG 限動', 60)}</div>
    <div class="sec">最近獲得</div>
    <div class="card">${S.log.length ? S.log.slice(0, 6).map(l => `<div class="li"><span>${esc(l.why)}</span><b class="${l.n > 0 ? 'ok' : 'up'}">${l.n > 0 ? '+' : ''}${l.n}</b></div>`).join('') : '<div class="sub">還沒有紀錄，先去玩一個挑戰吧。</div>'}</div>`;
  }

  const VIEWS = { home: vHome, bank: vBank, quiz: vQuiz, points: vPoints };

  // ── 全螢幕流程 ───────────────────────────────────────
  function vOverlay() {
    const o = ov, nm = pname(), back = `<button class="back" data-act="close">‹ 返回</button>`, demo = mode === 'demo';
    const simTag = `<span class="tag lt">示範動畫${demo ? '' : '・不會存入你的存摺'}</span>`;
    if (EXT.ov[o.type]) return EXT.ov[o.type](o);
    if (o.type === 'guide') {
      const c = M.CHALLENGES[S.ch];
      return `<div class="ov">${back}<span class="tag lt">觀察面向：${c.ability}</span><div class="ovt">${c.emoji} ${c.name}</div>
        <div class="card" style="margin-top:12px"><div class="h">怎麼玩</div>${c.steps(nm).map((s, i) => `<div class="step"><b>${i + 1}</b>${s}</div>`).join('')}${c.note ? `<div class="sub" style="margin-top:8px">${c.note}</div>` : ''}</div>
        <div class="card"><div class="h">拍攝小提醒</div><div class="step"><b>💡</b>白天靠窗或開燈，不要背對窗戶</div><div class="step"><b>📱</b>手機靠牆立著或請家人拿，起點和終點都要入鏡</div><div class="step"><b>🧹</b>地板淨空，其他毛孩先帶開</div>
          <div class="sub" style="margin-top:8px">${(cat => (S.ch === 'name' ? '挑牠沒有在看你、周圍安靜的時候叫一次就好。' : S.ch === 'toy' ? '用牠沒看過的東西，放下後先不要逗牠。' : cat ? '貓咪版：零食可換成肉泥或逗貓棒。' : '零食挑牠最愛的，飯前玩最有動力。') + (cat ? '貓不配合很正常，一週成功一次就夠。' : ''))(S.pet.kind === 'cat')}拍不好也沒關係，品質不夠的影片不會算進存摺。</div>
          <div class="sub" id="guidedisc" style="margin-top:6px">這是居家觀察，不是經過臨床驗證的測驗。</div></div>
        <button class="btn" data-act="rpick">🎥 拍攝或選影片（真實分析）</button><button class="btn ghost sm" data-act="rec">${demo ? '看示範動畫' : '先看示範動畫（預覽流程）'}</button><div class="sub center" style="margin-top:10px"><span class="lnk" data-act="rest">${nm}今天不想玩？</span>　·　示範動畫是模擬畫面</div></div>`;
    }
    if (o.type === 'check') return `<div class="ov">${back}${simTag}<div class="ovt">拍攝前檢查</div><div class="sub" style="margin-bottom:12px">手機架好後，App 先幫你看一下畫面。</div>
      ${sceneHTML(o.sc, { id: 'sc0', cls: o.sc.dark ? 'dark' : '', mood: 'smile', hud: '<span>預覽</span>' })}
      <div class="card"><div class="astep" id="ck0">💡 光線足夠</div><div class="astep" id="ck1">🐾 ${nm}全身入鏡</div><div class="astep" id="ck2">📱 手機沒有晃動</div><div class="astep" id="ck3">☝️ 畫面裡只有一隻毛孩</div></div><div id="ckout"></div></div>`;
    if (o.type === 'rec') return `<div class="ov">${simTag}<div class="ovt">錄影中…</div><div class="sub" style="margin-bottom:12px">${M.CHALLENGES[S.ch].name}</div>
      ${sceneHTML(o.sc, { cls: o.sc.dark ? 'dark' : '', mood: o.sc.mood, hud: '<span class="rec clock">00:00</span>' })}
      <div class="sub center" id="recnote">${demo ? '示範動畫：畫面是模擬的，錄完會接著示範 AI 分析' : '這是流程預覽，畫面是模擬的。實際拍攝時，錄完會在手機上分析你的影片'}</div></div>`;
    if (o.type === 'analyze') return `<div class="ov"><div class="center" style="margin-top:60px">${face(120, 'wink')}<div class="ovt" style="margin-top:8px">AI 正在看影片…</div></div>
      <div class="card" style="margin-top:18px"><div class="prog"><i id="pg"></i></div>
      <div class="astep" id="as0">🔍 找到${nm}在哪裡</div><div class="astep" id="as1">🐾 追蹤移動路線</div><div class="astep" id="as2">📏 檢查影片品質、計算表現</div><div class="astep" id="as3">🎬 整理結果</div></div></div>`;
    if (o.type === 'result') {
      const m = o.m, sc = o.sc, q = o.q, hats = ['', '👑', '🎀', '🕶️'];
      const scene = sceneHTML(sc, { id: 'sc2', cls: (o.bs ? 'bs ' : '') + (sc.dark ? 'dark' : ''), mood: sc.mood, hat: hats[o.hat || 0], extra: `<div class="stk">${q.bad ? '哎呀！' : '好棒！'}</div><span class="deco" style="left:16px;top:44px">⭐</span><span class="deco" style="right:70px;top:54px;font-size:14px">✨</span>
          <div class="bsinfo">追蹤影格：${m.samples} 格<br>追蹤比例：${q.pct}%<br>起步：${m.latency == null ? '—' : f1(m.latency) + ' 秒'}<br>到達：${m.arrival == null ? '—' : f1(m.arrival) + ' 秒'}<br>路線直接程度：${Math.round((m.efficiency || 0) * 100)}%<br>停頓：${m.pauses || 0} 次</div>` });
      // 貼紙只有存得下來的結果才有（示範資料）；我的資料裡的示範動畫不會存，只留 AI 視角
      const tools = `<div class="stkrow">${demo ? `貼紙 ${hats.map((h, i) => `<button class="${(o.hat || 0) === i ? 'on' : ''}" data-act="hat:${i}">${h || '🚫'}</button>`).join('')}` : ''}
          <button class="aibtn ${o.bs ? 'on' : ''}" data-act="bs">🤖 AI 視角</button></div>`;
      const share = demo ? `<div class="two" style="margin-bottom:13px"><button class="btn" style="margin:0" data-act="ig">分享到 IG</button><button class="btn ghost" style="margin:0" data-act="saveVid">儲存影片</button></div>` : '';
      const mineEnd = `<div class="bub good" style="margin:13px 0"><b>這是示範動畫</b>畫面是模擬的，所以不會存進你的存摺，也沒有點數。用真實影片才會留下紀錄。</div>
        <div class="two"><button class="btn" style="margin:0" data-act="rpick">🎥 改用真實影片</button><button class="btn ghost" style="margin:0" data-act="close">完成</button></div>`;
      if (q.bad) return `<div class="ov">${back}${simTag}${scene}${tools}
        <div class="bub" style="margin-bottom:13px"><b>這次未計入存摺：${esc(q.title)}</b>${esc(q.why)}${q.tips.map(t => `<div style="margin-top:5px;padding-left:1em;text-indent:-1em">・${t}</div>`).join('')}</div>
        ${demo ? `<div class="two" style="margin-bottom:13px"><button class="btn" style="margin:0" data-act="retry">再拍一次</button><button class="btn ghost" style="margin:0" data-act="skipSave">今天先這樣　🦴 +10</button></div>
        <div class="h">參加獎：按「今天先這樣」拿 🦴 +10，肉球照蓋 ${paw(16)}</div><div class="sub" style="margin-bottom:10px">影片還是可以留著或分享，可愛不用及格。</div>${share}` : mineEnd}</div>`;
      return `<div class="ov">${back}${simTag}${scene}${tools}
        ${o.bs ? `<div class="bub" style="margin-bottom:13px"><b>其實，每一支影片都在記錄牠的腦力</b>綠框是 AI 偵測到的${nm}，橘線是移動路線。${demo ? '這些數字只存進存摺，不會出現在分享的影片裡。' : '用真實影片時，這些數字只會存進存摺，不會出現在分享的影片裡；現在看到的是示範動畫的模擬數字。'}</div>` : ''}
        ${share}
        <div class="h">挑戰成功${demo ? `，存入後蓋一個肉球 ${paw(16)}　🦴 +20` : ''}</div>
        <div class="sub" style="margin-bottom:8px">影片品質良好・${q.pct}% 的畫面追蹤得到${nm}</div>
        <div class="grid">${M.metricCells(sc.ch, m).map(x => `<div class="m"><b>${x[0]}</b><span>${x[1]}</span></div>`).join('')}</div>
        ${demo ? `<button class="btn" data-act="deposit">${sc.ch === CORE ? '📒 存入腦力存摺' : '🐾 蓋肉球（加碼，不算進趨勢）'}　🦴 +20</button>` : mineEnd}</div>`;
    }
    if (o.type === 'sleep') return `<div class="ov">${back}${simTag}<div class="ovt">😴 睡眠呼吸</div><div class="sub" style="margin-bottom:12px">手機固定、從側面拍，${nm}熟睡時錄 30 秒。要看得到胸口起伏；蓋著被子、縮成一團或太暗時，改天再錄。</div>
      <div class="scene night" style="height:210px"><div style="position:absolute;left:50%;top:52%;transform:translate(-50%,-50%)">${sleeper(250, o.bpm)}</div>
        <div class="roi" style="left:46%;top:40%;width:34%;height:34%"></div><div class="hud"><span class="rec" id="slc">00:00</span><span>示範快轉</span></div></div>
      <canvas class="wave" id="wave" width="660" height="140"></canvas>
      <div id="slout" class="sub center">正在分析胸口的起伏…</div><button class="btn ghost sm" data-act="rsleepPick" style="margin-top:10px">這是示範動畫。改用真實影片量測</button></div>`;
    if (o.type === 'cam') return `<div class="ov">${back}${simTag}<div class="ovt">📹 客廳攝影機${demo ? '' : '（示範）'}</div><div class="sub" style="margin-bottom:12px">每次都是同樣的聲音、距離和零食，所以每次的反應可以互相比較。${demo ? '' : '需要連接寵物攝影機，尚未開放；下面是模擬畫面。'}</div>
      ${sceneHTML(o.sc, { id: 'sc3', mood: 'smile', hud: '<span class="rec">LIVE</span><span>客廳（示範）</span>' })}
      <div id="camout"><button class="btn" data-act="toss">🦴 丟一顆零食</button></div></div>`;
    if (o.type === 'night') {
      const a = demoA(), tot = Math.round(a.pac[a.n - 1]), hrs = ['22', '23', '00', '01', '02', '03', '04', '05'], w = [0.5, 0.6, 0.9, 1.4, 1.8, 1.6, 0.8, 0.4];
      const sw = w.reduce((x, y) => x + y, 0); let left = tot; const cnt = w.map((x, i) => { const c = i === 7 ? left : Math.min(left, Math.round(tot * x / sw)); left -= c; return c; });
      const mxc = Math.max(1, ...cnt), clips = []; cnt.forEach((c, i) => { if (c >= 1 && clips.length < 3 && i > 1) clips.push(`${hrs[i]}:${14 + i * 5}　來回踱步 ${c + 1} 分鐘`); });
      return `<div class="ov">${back}${simTag}<div class="ovt">🌙 昨晚的紀錄${demo ? '' : '（示範）'}</div><div class="sub" style="margin-bottom:12px">攝影機用夜視模式在 22:00–06:00 自動記錄來回走動和繞圈，不用開燈，也不用牠配合。${demo ? '' : '<b>需要連接寵物攝影機，尚未開放；下面的數字是示範資料，不是你家的紀錄。</b>'}</div>
        <div class="card"><div class="h">共 ${tot} 次踱步<small class="demo-tag">示範</small></div><div class="sub">${a.dp ? `示範毛孩平常是 ${M.cnt(a.dp.median)} 次` : '基準建立中'}</div>
          <div class="bars">${cnt.map((c, i) => `<div><i style="height:${c / mxc * 100}%"></i>${hrs[i]}</div>`).join('')}</div></div>
        <div class="card"><div class="h">片段</div>${clips.length ? clips.map(c => `<div class="li"><span>🎞️ ${c}</span><span class="go" data-act="clip">播放</span></div>`).join('') : `<div class="sub">昨晚睡得很安穩，沒有需要看的片段。</div>`}</div>
        <div class="sub center">夜間偵測為示範資料，正式版串接寵物攝影機</div></div>`;
    }
    if (o.type === 'photo') {
      const b = o.kind === 'bowl';
      return `<div class="ov">${back}${simTag}<div class="ovt">${b ? '📷 拍飯碗' : '💩 便便打卡'}${demo ? '' : '（示範）'}</div><div class="sub">${b ? '吃完拍一張，記錄食慾。' : '清理前拍一張，記錄排便狀況。'}${demo ? '' : '這個功能還沒開放，下面是模擬畫面：不會開相機、不會留下紀錄，也不計點。'}</div>
        <div class="finder">${b ? '🥣' : '💩'}${o.shot ? '<div class="flash"></div>' : ''}</div>
        ${o.shot ? `<div class="card"><div class="h">${demo ? `已記錄 ✓${o.got ? `　🦴 +${o.got}` : ''}` : '示範結果（沒有存下任何東西）'}</div><div class="sub">${b ? '今天吃了大約八成，和平常差不多。' : '形狀和顏色看起來和平常一樣。'}（示範結果）</div></div><button class="btn" data-act="close">完成</button>`
          : `<button class="shutter" data-act="shot" aria-label="拍照"></button><div class="sub center">示範畫面不會開啟相機</div>`}</div>`;
    }
    if (o.type === 'onb') return `<div class="ov onb"><div class="center">${body(150, 'happy', o.kind)}<div class="ovt" style="margin-top:6px">歡迎來到腦力存摺</div>
      <div class="sub" style="margin-bottom:16px">每週和毛孩玩一個小挑戰，<br>拍成可愛短影音，順便存下牠的腦力。</div></div>
      <div class="card"><div class="h">毛孩的名字</div><input class="field" id="pn" value="${esc(o.name)}" maxlength="8">
        <div class="h">牠是</div><div class="two" style="margin-bottom:12px"><button class="btn sm ${o.kind === 'dog' ? '' : 'ghost'}" style="margin:0" data-act="kind:dog">🐶 狗狗</button><button class="btn sm ${o.kind === 'cat' ? '' : 'ghost'}" style="margin:0" data-act="kind:cat">🐱 貓咪</button></div>
        <div class="h">年齡（1–25 歲）</div><input class="field" id="pa" type="number" inputmode="numeric" min="1" max="25" step="1" placeholder="例如 12" value="${esc(o.age)}">
        <div class="sub">之後點左上角的「腦力存摺」可以修改。資料只存在這支裝置上。</div></div>
      <button class="btn" data-act="onbDone">開始</button></div>`;
    return '';
  }

  // ── 繪製 ─────────────────────────────────────────────
  function renderMode() {
    const demo = mode === 'demo', ph = $('#phone'); ph.classList.toggle('demo', demo);
    const bar = $('#demobar'); bar.hidden = !demo;
    bar.innerHTML = demo ? `<span>🧪 <b>示範資料</b>・第 ${D.week} 週<i class="wide">（模擬紀錄）</i></span><button data-act="mine">回<i class="wide">到</i>我的資料</button>` : '';
    const bd = document.querySelector('.demo-badge'); if (bd) bd.textContent = demo ? '示範資料' : '我的資料';
  }
  // 任何一個畫面丟出錯誤，都不能變成一片空白：改顯示復原畫面
  function crash(err) {
    console.warn('render failed', err); stopAll(); ov = null;
    try { const el = $('#overlay'); el.hidden = true; el.innerHTML = ''; closeSheet();
      $('#view').innerHTML = `<div class="card" id="crash" style="margin-top:40px"><div class="center" style="font-size:54px;line-height:1.3">🩹</div><div class="h center">這個畫面出了一點問題</div>
        <div class="sub center" style="margin-bottom:6px">可能是這支裝置上的紀錄有損壞。先回首頁再試一次；如果還是一樣，可以「重新開始」，清掉這支裝置上的所有紀錄。</div>
        <button class="btn" data-act="tab:home">回首頁再試一次</button><button class="btn danger" data-act="reset">重新開始</button></div>`;
      renderMode(); renderTab(); } catch (e) { /* 連復原畫面都畫不出來就算了 */ }
  }
  function render(keepScroll) { try { renderAll(keepScroll); } catch (e) { crash(e); } }
  function renderAll(keepScroll) {
    stopAll();
    const v = $('#view'), pos = v.scrollTop;
    v.innerHTML = (VIEWS[S.tab] || vHome)();
    v.scrollTop = keepScroll ? pos : 0;
    if (S.tab === 'quiz' && S.quizDraft) v.scrollTop = v.scrollHeight;
    renderMode(); renderTab(); renderOv(); renderCtl();
  }
  function renderOv() {
    const el = $('#overlay');
    if (EXT.sync) EXT.sync(ov); // 離開真實影片流程時，中止進行中的分析
    if (!ov) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false; el.innerHTML = vOverlay();
    const o = ov;
    if (EXT.after[o.type]) { EXT.after[o.type](o); return; }
    if (o.type === 'check') {
      const root = $('#sc0'), p0 = o.sc.tr.at(0), bad = o.sc.dark ? 0 : -1;
      root.querySelectorAll('.actor,.bbox').forEach(e => { e.style.left = p0.x * 100 + '%'; e.style.top = p0.y * 100 + '%'; });
      root.querySelector('.say').textContent = '預覽畫面';
      [0, 1, 2, 3].forEach(i => later(() => { const e = $('#ck' + i); if (!e) return; e.classList.add(i === bad ? 'bad' : 'on'); e.insertAdjacentHTML('beforeend', i === bad ? '　✗ 有點暗' : '　✓'); }, 300 + i * 400));
      later(() => {
        if (bad < 0) { ov = { ...o, type: 'rec' }; renderOvOnly(); return; }
        const c = $('#ckout'); if (c) c.innerHTML = `<div class="bub" style="margin-bottom:13px"><b>光線有點暗，AI 可能看不清楚</b>開燈或移到窗邊再拍，數字會比較準。</div>
          <div class="two"><button class="btn" style="margin:0" data-act="fix">已開燈，再檢查</button><button class="btn ghost" style="margin:0" data-act="recGo">直接拍</button></div>`;
      }, 2100);
    }
    if (o.type === 'rec') play('sc', o.sc, { speed: 2, keepSay: false, onDone: () => later(() => { ov = { ...o, type: 'analyze' }; renderOvOnly(); }, 500) });
    if (o.type === 'analyze') {
      [0, 1, 2, 3].forEach(i => later(() => { const e = $('#as' + i); if (e) e.classList.add('on'); const p = $('#pg'); if (p) p.style.width = (i + 1) * 25 + '%'; }, 250 + i * 650));
      // 這一步只算結果，不給點數；點數在「存入」那一刻才給
      later(() => { const m = measure(o.sc), q = quality(o.sc, m); ov = { type: 'result', sc: o.sc, m, q, hat: 0, bs: false }; renderOvOnly(); }, 3100);
    }
    if (o.type === 'result') play('sc2', { ...o.sc, pre: capOf(o), go: capOf(o) }, { speed: 3, loop: true });
    if (o.type === 'sleep') runSleep(o);
  }
  function renderOvOnly() { try { stopAll(); renderOv(); $('#view').innerHTML = (VIEWS[S.tab] || vHome)(); renderMode(); renderTab(); renderCtl(); } catch (e) { crash(e); } }

  // 睡眠呼吸（示範動畫）：模擬胸口起伏訊號，再用真正的自相關演算法估計
  function runSleep(o) {
    const fps = 10, secs = 30, n = fps * secs, sig = [];
    let seed = 11; const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 - 0.5; };
    for (let i = 0; i < n; i++) sig.push(Math.sin(2 * Math.PI * (o.bpm / 60) * (i / fps)) + 0.35 * rnd());
    const cv = $('#wave'), ctx = cv.getContext('2d'); let k = 0;
    const iv = every(() => {
      k = Math.min(n, k + 6);
      ctx.clearRect(0, 0, cv.width, cv.height); ctx.lineWidth = 4; ctx.strokeStyle = '#35B5D9'; ctx.lineJoin = 'round'; ctx.beginPath();
      for (let i = 0; i < k; i++) { const x = i / n * cv.width, y = cv.height / 2 - sig[i] * 38; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.stroke();
      const c = $('#slc'); if (c) c.textContent = '00:' + String(Math.floor(k / fps)).padStart(2, '0');
      if (k >= n) {
        clearInterval(iv);
        const r = M.estimateRate(sig, fps), bpm = Math.round(r.bpm);
        const got = mode === 'demo' ? earnDaily('sleep', 10, '錄睡覺影片（示範）') : 0; // 我的資料：示範動畫不計點、不留紀錄
        const out = $('#slout'); if (!out) return;
        out.outerHTML = `<div class="card"><div class="h">每分鐘 ${bpm} 次　<span class="pill u">${UNVER}</span></div>
          <div class="sub">${bpm > M.BREATH_LIMIT ? `<b>高於 ${M.BREATH_LIMIT}，建議再量一次並留意。</b>` : ''}可信度 ${Math.round(r.confidence * 100)}%。深睡時持續高於 ${M.BREATH_LIMIT} 次才需要留意。畫面是模擬的，數字是用同一套演算法從上面那條曲線算出來的；這個方法對真實毛孩的${UNVER}。${mode === 'demo' ? '' : '示範動畫不會存進你的存摺。'}</div></div>
          <button class="btn" data-act="close">完成${got ? `　🦴 +${got}` : ''}</button>`;
        $('#view').innerHTML = (VIEWS[S.tab] || vHome)();
      }
    }, 60);
  }

  // 桌面版的示範控制面板
  function renderCtl() {
    const demo = mode === 'demo', wk = (n, l) => `<button class="cb ${demo && D.week === n ? 'on' : ''}" data-act="demo:${n}">${l}</button>`;
    $('#ctl').innerHTML = `<h4>🎛 示範控制</h4><p>拍示範影片時用。手機上點左上角的「腦力存摺」也能打開同樣的設定。</p>
      <b>資料</b><hr><button class="cb ${demo ? '' : 'on'}" data-act="mine">🙋 我的資料（真實紀錄）</button>
      <b>時光機（示範資料）</b><hr>${wk(6, '第 6 週｜剛開始，建立基準中')}${wk(20, '第 20 週｜一切穩定')}${wk(40, '第 40 週｜九個月後，出現變化')}
      <hr><b>示範動畫的拍攝狀況</b><hr>${[['good', '✅ 順利'], ['dark', '🌙 光線太暗'], ['out', '🏃 跑出畫面'], ['nopet', '😴 不想玩']].map(c => `<button class="cb ${S.cond === c[0] ? 'on' : ''}" data-act="cond:${c[0]}">${c[1]}</button>`).join('')}
      <hr><b>毛孩</b><hr><button class="cb ${S.pet.kind === 'dog' ? 'on' : ''}" data-act="setKind:dog">🐶 狗狗</button><button class="cb ${S.pet.kind === 'cat' ? 'on' : ''}" data-act="setKind:cat">🐱 貓咪</button>
      <hr><button class="cb" data-act="reset">↺ 全部重來（含歡迎畫面）</button>`;
  }
  const CARE = [['env', '夜間留一盞小夜燈，家具位置盡量不變'], ['slip', '常走的動線鋪止滑墊，角落放防撞條'], ['routine', '固定吃飯、散步、睡覺的時間'], ['play', '每天 10 分鐘嗅聞或益智玩具'], ['diet', '和獸醫討論熟齡配方與營養補充'], ['vet', '預約門診，帶這份報告去']];
  function settingsSheet(keep) {
    const p = keep || U.pet, demo = mode === 'demo', wk = (n, l) => `<button class="btn sm ${demo && D.week === n ? '' : 'ghost'}" data-act="demo:${n}">${l}</button>`;
    sheet(`<div class="h">設定</div>
      <div class="sub">毛孩的名字</div><input class="field sm" id="sn" maxlength="8" value="${esc(p.name)}">
      <div class="two"><div style="flex:1"><div class="sub">年齡（1–25 歲）</div><input class="field sm" id="sa" type="number" inputmode="numeric" min="1" max="25" step="1" value="${esc(p.age)}"></div>
        <div style="flex:1.4"><div class="sub">品種（可不填）</div><input class="field sm" id="sb" maxlength="12" placeholder="例如：米克斯" value="${esc(p.breed || '')}"></div></div>
      <div class="two" style="margin-bottom:4px"><button class="btn sm ${p.kind === 'dog' ? '' : 'ghost'}" style="margin:0" data-act="setKindS:dog">🐶 狗狗</button><button class="btn sm ${p.kind === 'cat' ? '' : 'ghost'}" style="margin:0" data-act="setKindS:cat">🐱 貓咪</button></div>
      <button class="btn sm" data-act="petSave">儲存毛孩資料</button>
      <div class="h" style="margin-top:16px">示範資料（時光機）</div><div class="sub">想看累積幾個月後存摺會長什麼樣子，可以切到模擬的示範資料。它和你自己的點數、肉球、問卷、影片完全分開，隨時可以回來。</div>
      ${wk(6, '第 6 週｜剛開始，建立基準中')}${wk(20, '第 20 週｜一切穩定')}${wk(40, '第 40 週｜九個月後，出現變化')}
      ${demo ? `<button class="btn sm" data-act="mine">🙋 回到我的資料</button>
        <div class="sub" style="margin-top:10px">示範動畫的拍攝狀況：下一次「看示範動畫」會遇到什麼。</div><div class="grid2" style="margin-bottom:8px">${[['good', '✅ 順利'], ['dark', '🌙 太暗'], ['out', '🏃 出鏡'], ['nopet', '😴 不想玩']].map(c => `<button class="btn sm ${S.cond === c[0] ? '' : 'ghost'}" style="margin:0" data-act="cond:${c[0]}">${c[1]}</button>`).join('')}</div>` : ''}
      <div class="h" style="margin-top:16px">資料</div><div class="sub">所有紀錄只存在這支裝置上。</div>
      <button class="btn sm ghost" data-act="reset">↺ 全部重來</button><button class="btn sm ghost" data-act="closeSheet">關閉</button>`);
  }
  const readPetForm = () => ({ name: ($('#sn') || {}).value, age: ($('#sa') || {}).value, breed: ($('#sb') || {}).value, kind: U.pet.kind });
  // 讀設定表單／歡迎畫面的毛孩資料：年齡一定要填（不會偷偷代入預設值）；有調整就說出來
  function checkPet(f) {
    const rawName = String(f.name == null ? '' : f.name).trim(), rawAge = String(f.age == null ? '' : f.age).trim(), a = +rawAge;
    if (!rawAge || !Number.isFinite(a) || a <= 0) return { err: '請填年齡（1–25 歲）' };
    const pet = cleanPet(f), note = [];
    if (!rawName) note.push(`名字空白，先叫「${pet.name}」`);
    if (pet.age !== a) note.push(`年齡已調整為 ${pet.age} 歲`);
    return { pet, note: note.join('；') };
  }
  // 每次進入示範資料，都從那一週的預設值重新開始（請假、示範點數、今日任務、問卷都不留）
  function resetDemo(n) { const cond = D.cond; U.pick = null; Object.keys(D).forEach(k => delete D[k]); Object.assign(D, clone(DEF_D), { week: n, points: n * 20, cond }); }
  function enterDemo(n) {
    n = Math.max(1, Math.min(40, Math.round(+n) || 6));
    ov = null; closeSheet(); mode = 'demo'; resetDemo(n);
    save(true); render(); toast(`示範資料：第 ${n} 週`);
  }

  // ── 動作 ─────────────────────────────────────────────
  const ACT = {
    tab(t) { if (!TAB_KEYS.includes(t)) return; S.tab = t; ov = null; closeSheet(); save(true); render(); },
    ch(k) { if (!M.CHALLENGES[k]) return; S.ch = k; save(true); render(true); },
    close() { ov = null; render(true); },
    guide() { ov = { type: 'guide' }; renderOvOnly(); },
    rec() { closeSheet(); ov = { type: 'check', sc: buildScene(S.cond) }; renderOvOnly(); },
    fix() { ov = { type: 'check', sc: buildScene('good') }; renderOvOnly(); toast('亮多了 💡'); },
    recGo() { ov = { ...ov, type: 'rec' }; renderOvOnly(); },
    retry() { ov = { type: 'check', sc: buildScene('good') }; renderOvOnly(); },
    // 示範動畫的結果只會寫進示範資料
    skipSave() { if (mode !== 'demo' || !ov || ov.type !== 'result') return; const before = card().cards, ch = S.ch, bad = ov.q.bad;
      if (!commit(() => { D.extra.push({ ch, invalid: bad, at: Date.now() }); credit(D, 10, M.CHALLENGES[ch].name + '（參加獎）'); })) return;
      ov = null; render(true);
      if (card().cards > before) celebrate(); else toast('參加獎 🦴 +10，肉球照蓋 🐾'); },
    rest() { const used = restedThisWeek(); sheet(`<div class="center">${face(84, 'sleep')}</div><div class="h center">今天不想玩也沒關係</div><div class="sub center" style="margin-bottom:10px">請假不會影響存摺的趨勢，也不會被當成退步；請假次數會記在存摺的「參與度」。<br>毛孩不舒服、剛吃飽、家裡有客人，都很常見。</div>
        <button class="btn" data-act="restGo" id="restbtn"${used ? ' disabled' : ''}>${used ? '本週已請假' : '請假一次'}</button>${used ? '<div class="sub center">一週可以請假一次。</div>' : ''}<button class="btn ghost sm" data-act="sleep">改錄 30 秒睡覺（不用牠配合）</button><button class="btn ghost sm" data-act="closeSheet">取消</button>`); },
    restGo() { if (restedThisWeek()) { closeSheet(); return toast('本週已請假'); }
      const ch = S.ch, ok = commit(() => { S.rests.push({ at: new Date().toISOString(), ch, wk: mode === 'demo' ? D.week : undefined }); }); closeSheet(); ov = null; render(true); if (ok) toast('已請假，記在存摺的「參與度」😴'); },
    cond(k) { if (!['good', 'dark', 'out', 'nopet'].includes(k)) return; S.cond = k; save(true); closeSheet(); render(true); toast('示範動畫的拍攝狀況：' + { good: '順利', dark: '光線太暗', out: '跑出畫面', nopet: '不想玩' }[k]); },
    hat(i) { ov.hat = +i; renderOvOnly(); },
    bs() { ov.bs = !ov.bs; renderOvOnly(); },
    saveVid() { toast('已儲存到相簿（示範）'); },
    ig() {
      const due = !doneToday('share');
      sheet(`<div class="h">分享到 Instagram 限時動態（示範）</div><div class="ig"><div class="u">@${pname()}的日常</div>${body(84, 'wink')}<div class="c">${esc(capOf(ov))}</div><div class="sub" style="margin-top:6px;color:${O}">#腦力存摺挑戰</div></div>
        <div class="sub center">分享的影片只有可愛畫面，不含任何健康資訊。</div><button class="btn" data-act="igGo">分享${due ? '　🦴 +5' : ''}</button><button class="btn ghost sm" data-act="closeSheet">取消</button>`);
    },
    igGo() { const got = mode === 'demo' ? earnDaily('share', 5, '分享短影音（示範）') : 0; closeSheet(); toast(got ? '已分享到限時動態 🎉 +5' : '已分享到限時動態 🎉'); renderOvOnly(); },
    closeSheet() { closeSheet(); },
    deposit() {
      if (mode !== 'demo' || !ov || ov.type !== 'result' || ov.q.bad) return;
      const ch = S.ch, v = M.keyValue(ch, ov.m), before = card().cards;
      if (!commit(() => {
        if (ch === 'hide' && v != null) { if (D.week < 40) { D.over[D.week] = +v.toFixed(1); D.week++; } else { D.over[39] = +v.toFixed(1); D.extra.push({ ch, v, last: true }); } } // 示範資料只有 40 週：最後一週之後的存入只更新最後一筆，但肉球照蓋
        else D.extra.push({ ch, v, txt: M.keyText(ch, ov.m), at: Date.now() }); // 加碼挑戰：留一筆看得到的紀錄（存摺「最近存入」和報告），但不進趨勢
        credit(D, 20, M.CHALLENGES[ch].name + (ch === CORE ? '' : '（加碼）'));
      })) return;
      ov = null; S.tab = 'bank'; save(true); render();
      if (card().cards > before) celebrate(); else toast(ch === CORE ? '已存入示範存摺，蓋上一個肉球 🐾 +20' : '已蓋一個肉球；加碼挑戰不算進趨勢');
    },
    photo(kind) { ov = { type: 'photo', kind: kind === 'poop' ? 'poop' : 'bowl' }; renderOvOnly(); },
    shot() { ov.shot = true; ov.got = mode === 'demo' ? earnDaily(ov.kind, 5, ov.kind === 'bowl' ? '拍飯碗（示範）' : '便便打卡（示範）') : 0; renderOvOnly(); },
    // 睡覺影片：我的資料直接走真實影片量測；示範資料才播模擬動畫
    sleep() { closeSheet(); if (mode !== 'demo' && ACT.rsleepPick) return ACT.rsleepPick(); const a = demoA(); ov = { type: 'sleep', bpm: a.resp[a.n - 1] }; renderOvOnly(); },
    cam() { const s = P(0.22, 0.8), t = P(0.72, 0.5); const older = demoA().older;
      const tr = older ? mk([[0, s], [0.6, s], [2.6, s], [6.4, t], [7.5, t]], 0.6, t) : mk([[0, s], [0.6, s], [1.4, s], [3.6, t], [4.8, t]], 0.6, t);
      ov = { type: 'cam', sc: { tr, opts: {}, items: [{ x: 0.72, y: 0.5, e: '📹', l: '攝影機' }], pre: `${U.pet.name}在客廳休息`, go: '叮咚！零食掉下來了' } }; renderOvOnly(); },
    toss() { const o = ov; $('#camout').innerHTML = '<div class="sub center">記錄中…</div>';
      play('sc3', o.sc, { speed: 1.6, onDone: () => { const tr = o.sc.tr, m = M.challengeMetrics(tr.track, tr.release, tr.target, {});
        const c = $('#camout'); if (c) c.innerHTML = `<div class="grid"><div class="m"><b>${f1(m.latency)} 秒</b><span>聽到聲音後起步</span></div><div class="m"><b>${f1(m.arrival)} 秒</b><span>走到零食</span></div><div class="m"><b>${Math.round((m.efficiency || 0) * 100)}%</b><span>路線直接程度</span></div><div class="m"><b>對稱</b><span>走路姿勢（示範）</span></div></div><div class="sub center">示範畫面：這次的數字不會存入存摺。</div><button class="btn" data-act="close">完成</button>`; } }); },
    night() { ov = { type: 'night' }; renderOvOnly(); },
    clip() { toast('播放夜間片段（示範）'); },
    // 開始（或重新開始）一份新的作答；上一份答完的結果留著，新的一份答完才換掉
    quizStart() { S.quizDraft = { ans: [] }; save(true); render(); },
    quizCancel() { S.quizDraft = null; save(true); render(); },
    quizAuto() { if (mode !== 'demo') return; // 一鍵作答只存在示範資料
      const hi = demoA().older;
      commit(() => { D.quizDraft = null; D.quiz = { ans: M.QUIZ.map((_, i) => (hi ? [1, 2, 0, 1, 1, 2, 3, 0, 2, 0, 3, 1, 1][i] : [0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0][i])), at: Date.now() };
        if (quizDue(D)) { D.quizPaidAt = Date.now(); credit(D, 15, '腦力小聊聊（示範）'); } }); render(); },
    // 答完最後一題才算數：最後一題寫不進去就停在最後一題，不會顯示結果也不會給點數
    ans(i) { i = +i; const dr = S.quizDraft; if (!dr || !(i >= 0 && i < M.FREQ.length) || dr.ans.length >= M.QUIZ.length) return; let paid = false;
      if (dr.ans.length < M.QUIZ.length - 1) { dr.ans.push(i); save(true); render(); return; } // 中間的題目只是進度，寫不進去也能繼續答
      const ok = commit(() => { const st = cur(); st.quiz = { ans: [...st.quizDraft.ans, i], at: Date.now() }; st.quizDraft = null; if (quizDue(st)) { st.quizPaidAt = Date.now(); credit(st, 15, '腦力小聊聊'); paid = true; } });
      render(); if (ok && paid) toast('謝謝你告訴我 🦴 +15'); },
    redeem(arg) { const [k, c] = String(arg).split(':'), cost = +c, names = { donate: '捐飼料', consult: '營養諮詢', sticker: '貼圖包' };
      if (!names[k] || !(cost > 0)) return;
      if (S.points < cost) return toast('骨頭點數還不夠，再玩一個挑戰吧');
      if (!commit(() => { credit(cur(), -cost, names[k] + '（示範兌換）'); if (k === 'donate') { if (mode === 'demo') D.redeemed++; else U.donated++; } })) return;
      render(true);
      toast(k === 'donate' ? '已記下 1 公斤（示範：合作對象洽談中）🏠' : '兌換成功（示範）✓'); },
    care(k) { S.care[k] = !S.care[k]; save(true); render(true); },
    share() { let s = 7; const cells = Array.from({ length: 225 }, (_, i) => { s = (s * 1103515245 + 12345) % 2147483648; const r = Math.floor(i / 15), c = i % 15; const corner = (r < 4 && c < 4) || (r < 4 && c > 10) || (r > 10 && c < 4); return corner ? ((r % 14 === 0 || c % 14 === 0 || r === 3 || c === 3 || r === 11 || c === 11 || (r > 0 && r < 3 && c > 0 && c < 3)) ? '' : 'o') : (s % 3 ? '' : 'o'); });
      sheet(`<div class="h center">請獸醫掃描（示範畫面）</div><div class="qr">${cells.map(c => `<i class="${c}"></i>`).join('')}</div><div class="sub center">正式版：獸醫打開就能看到趨勢圖和對比影片，連結 7 天後失效。目前這個 QR 碼是示意圖，掃了不會開啟任何東西；要給獸醫看，請用「列印／存成 PDF」。</div>
        <button class="btn ghost sm" data-act="closeSheet">關閉</button>`); },
    settings() { settingsSheet(); },
    setKindS(k) { const f = readPetForm(); commit(() => { U.pet.kind = k === 'cat' ? 'cat' : 'dog'; }); ov = null; render(true); settingsSheet({ ...f, kind: U.pet.kind }); },
    petSave() { const r = checkPet(readPetForm()); if (r.err) { toast(r.err); const e = $('#sa'); if (e) e.focus(); return; }
      if (!commit(() => { U.pet = r.pet; })) return; // 沒存到就不說「已儲存」
      closeSheet(); render(true); toast(r.note || '已儲存 ✓'); },
    demo(n) { enterDemo(n); },
    mine() { ov = null; closeSheet(); mode = 'mine'; if (!U.onboarded) ov = { type: 'onb', name: U.pet.name, kind: U.pet.kind, age: '' }; save(true); render(); toast('回到我的資料'); },
    setKind(k) { commit(() => { U.pet.kind = k === 'cat' ? 'cat' : 'dog'; }); ov = null; render(true); },
    reset() { sheet(`<div class="center">${face(84, 'hmm')}</div><div class="h center">確定要全部重來嗎？</div><div class="sub center" style="margin-bottom:10px">會刪除這支裝置上的所有紀錄：毛孩資料、點數、肉球、問卷、回憶冊裡的影片、照片和日記。<b>刪除後無法復原。</b></div>
      <button class="btn danger" data-act="resetGo">確定全部刪除</button><button class="btn ghost sm" data-act="closeSheet">取消</button>`); },
    async resetGo() {
      try { localStorage.removeItem('bb_app'); localStorage.removeItem('bb_demo'); } catch (e) { /* 忽略 */ }
      [[U, DEF_U], [D, DEF_D]].forEach(([o, def]) => { Object.keys(o).forEach(k => delete o[k]); Object.assign(o, clone(def)); }); mode = 'mine'; closeSheet(); ov = null; render();
      if (window.BBReal) { try { await window.BBReal.clear(); } catch (e) { toast('影片清除失敗，請再試一次'); } if (window.__real) { try { await window.__real.refresh(); } catch (e) { /* 忽略 */ } } }
      tell('reset'); // 其他開著的分頁：整頁重新載入，不會留著舊資料繼續寫
      ov = { type: 'onb', name: U.pet.name, kind: U.pet.kind, age: '' }; save(true); render();
    },
    kind(k) { ov.name = $('#pn').value; ov.age = $('#pa').value; ov.kind = k === 'cat' ? 'cat' : 'dog'; renderOvOnly(); },
    onbDone() { const r = checkPet({ name: $('#pn').value, kind: ov.kind, age: $('#pa').value, breed: U.pet.breed }); if (r.err) { toast(r.err); $('#pa').focus(); return; }
      if (!commit(() => { U.pet = r.pet; U.onboarded = true; })) return;
      ov = null; render(); toast(r.note || `${U.pet.name}，我們開始吧！`); },
  };
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]'); if (!el) { if (e.target.id === 'sheet') closeSheet(); return; }
    const s = el.dataset.act, i = s.indexOf(':'), name = i < 0 ? s : s.slice(0, i), arg = i < 0 ? undefined : s.slice(i + 1);
    if (!ACT[name]) return;
    if (el.getAttribute('aria-disabled') === 'true') return;
    // 歡迎畫面只能靠填完資料離開：這時候其他任何動作（包含桌面版的示範控制）都不處理
    if (ov && ov.type === 'onb' && name !== 'kind' && name !== 'onbDone') { toast('先填好毛孩的名字和年齡，按「開始」'); return; }
    try { const r = ACT[name](arg, el); if (r && typeof r.catch === 'function') r.catch(err => { console.warn(err); toast('剛剛那一步沒有成功，請再試一次'); }); }
    catch (err) { console.warn(err); toast('剛剛那一步沒有成功，請再試一次'); }
  });

  // 網址參數：?week=40 進入示範資料的那一週；沒有 week 就是「我的資料」。?tab=bank 直接開某個分頁。不合法的值一律忽略
  const q = new URLSearchParams(location.search), qw = q.get('week'), qt = q.get('tab');
  if (qw != null && /^\d{1,2}$/.test(qw) && +qw >= 1 && +qw <= 40) { mode = 'demo'; resetDemo(+qw); }
  if (qt != null && TAB_KEYS.includes(qt)) U.tab = qt;
  if (!U.onboarded && mode !== 'demo') ov = { type: 'onb', name: U.pet.name, kind: U.pet.kind, age: '' };
  window.__app = { S: () => S, U: () => U, D: () => D, mode: () => mode, act: (n, a) => ACT[n](a), A };
  // 擴充點：真實影片流程（realui.js）在這裡掛上畫面與動作
  const bb = { S: () => S, U: () => U, D: () => D, mode: () => mode, esc, pname, face, body, paw, toast, sheet, closeSheet, save, commit, render, hd, A, demoA, every, later, chart, celebrate, card, dkey, md, ymd, CARE, UNVER, kindZh, quizMax, clipReward, clipDue, clipTop, SAVE_FAIL, PART_FAIL, insight, NAME_MIN, today, claimed, syncTabs, tell, CORE, restedThisWeek, f1,
    // 真實動作的點數永遠記在「我的資料」
    earnMineDaily: (type, n, why) => earnDaily(type, n, why, U), doneMine: type => doneToday(type, U),
    ov: EXT.ov, after: EXT.after, views: VIEWS, act: ACT,
    setOv(o) { ov = o; if (o) renderOvOnly(); else render(true); }, getOv: () => ov,
    set bankExtra(f) { EXT.bankExtra = f; }, set items(f) { EXT.items = f; }, set sync(f) { EXT.sync = f; }, set reload(f) { EXT.reload = f; } };
  (window.__bbExt || []).forEach(f => f(bb));
  // 另一個分頁改了資料：storage 事件（另一個分頁寫入 localStorage）或回到這個分頁時，重新讀取。別的分頁按了「全部重來」就整頁重新載入
  // 無障礙：不是 <button> 的可點元素（data-act、選檔案的 label）補上 role／tabindex，Enter 與空白鍵等同點擊
  const a11y = root => { (root.querySelectorAll ? root.querySelectorAll('[data-act]:not(button):not([role]),label.btn:not([role]),label.go:not([role])') : []).forEach(el => { el.setAttribute('role', 'button'); el.setAttribute('tabindex', '0'); }); };
  try { new MutationObserver(() => a11y(document.body)).observe(document.body, { childList: true, subtree: true }); } catch (e) { /* 忽略 */ }
  document.addEventListener('keydown', e => { if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
    const el = e.target && e.target.closest ? e.target.closest('[role="button"]') : null; if (!el || el !== e.target || /^(BUTTON|INPUT|TEXTAREA|SELECT|A)$/.test(el.tagName)) return;
    e.preventDefault(); el.click(); });
  window.addEventListener('storage', e => { if (e.storageArea && e.storageArea !== localStorage) return;
    if (e.key === null || (KEYS[e.key] && e.newValue == null)) { setTimeout(() => location.reload(), 400); return; } // 等對方把影片庫也清完
    if (KEYS[e.key]) syncTabs(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncTabs(); });
  render();
})();
