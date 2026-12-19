// 可維護的趨勢資料庫：來源、適用物種、分類與每週選題共用這份資料。
(function (root) {
  'use strict';
  const checked = '2026-12-15';
  const sources = [
    { id: 'hosico-fb', platform: 'facebook', url: 'https://www.facebook.com/reel/1196159809647778/', title: 'Hosico：新年旋轉木馬的初次見面', creator: 'Hosico Cat（已驗證專頁）', species: ['cat'], category: 'cute', trend: 'toy', evidence: 'https://www.facebook.com/reel/1196159809647778/', status: '已在原播放器檢視；可愛日常範例，不代表本週熱門排名', checked },
    { id: 'paws-ig', platform: 'instagram', url: 'https://www.instagram.com/reel/DGAWE6rR32C/', title: 'Paws In：和毛孩一起疊手', creator: '@pubity（轉分享）', species: ['dog'], category: 'bond', trend: 'paws', evidence: 'https://a-z-animals.com/articles/rescue-pup-plays-to-win-in-the-hand-and-paw-stacking-game/', status: '報導收錄原貼文；平台播放需連網', checked },
    { id: 'snoot-ig', platform: 'instagram', url: 'https://www.instagram.com/p/Bm-GkRFF0kA/', title: 'Snoot Challenge：鼻子鑽手圈', creator: '原貼文作者見 Instagram', species: ['dog'], category: 'bond', trend: 'snoot', evidence: 'https://colorful-instagram.com/snootchallenge', status: '報導收錄原貼文；平台播放需連網', checked },
    { id: 'snoot-ig-2', platform: 'instagram', url: 'https://www.instagram.com/p/BnG2bcODVTd/', title: '鼻子碰手圈的另一種可愛反應', creator: '原貼文作者見 Instagram', species: ['dog'], category: 'bond', trend: 'snoot', evidence: 'https://colorful-instagram.com/snootchallenge', status: '報導收錄原貼文；平台播放需連網', checked },
    { id: 'cup-cat', platform: 'youtube', url: 'https://www.youtube.com/watch?v=eeVKfsK94v8', title: 'Hosico：紙杯路線挑戰', creator: 'Hosico Cat', species: ['cat'], category: 'play', trend: 'cups', evidence: 'https://www.youtube.com/watch?v=eeVKfsK94v8', status: '創作者公開影片；熟齡版改用低矮寬通道', checked },
    { id: 'paws-dog', platform: 'youtube', url: 'https://www.youtube.com/watch?v=Jj00Mw2u2ow', title: 'Lou the Chichi：Hands In 挑戰', creator: 'Lou the Chichi', species: ['dog'], category: 'bond', trend: 'paws', evidence: 'https://www.youtube.com/watch?v=Jj00Mw2u2ow', status: '創作者公開影片', checked },
    { id: 'sleep-vet', platform: 'youtube', url: 'https://www.youtube.com/watch?v=b-QZ_YOqhGU', title: '獸醫示範：怎麼數睡眠呼吸', creator: 'Dr. Bozelka, ER Veterinarian', species: ['dog', 'cat'], category: 'sleep', trend: 'sleep', evidence: 'https://www.youtube.com/watch?v=b-QZ_YOqhGU', status: '衛教示範，非已驗證的疾病測試集', checked },
    { id: 'normal-vet', platform: 'youtube', url: 'https://www.youtube.com/shorts/THgBCYhv_kA', title: 'Tufts：休息時正常呼吸的狗', creator: 'Tufts HeartSmart', species: ['dog'], category: 'sleep', trend: 'sleep', evidence: 'https://vet.tufts.edu/foster-hospital-small-animals/specialty-services/cardiology/heartsmart/heart-disease-treatments/monitoring-heart-disease-treatment-home', status: '獸醫學校收錄的呼吸衛教；休息不等同深睡', checked },
    { id: 'dyspnea-small', platform: 'youtube', url: 'https://www.youtube.com/watch?v=KQ6voTguwGM', title: 'Tufts：小型犬中度呼吸困難範例', creator: 'Tufts HeartSmart', species: ['dog'], category: 'observe', evidence: 'https://vet.tufts.edu/foster-hospital-small-animals/specialty-services/cardiology/heartsmart/heart-disease-treatments/monitoring-heart-disease-treatment-home', status: '已檢視：18 秒、清醒坐姿；不符合睡眠量測條件，未取得病歷', checked },
    { id: 'dyspnea-large', platform: 'youtube', url: 'https://www.youtube.com/watch?v=Bp0elSFxkus', title: 'Tufts：大型犬呼吸費力範例', creator: 'Tufts HeartSmart', species: ['dog'], category: 'observe', evidence: 'https://vet.tufts.edu/foster-hospital-small-animals/specialty-services/cardiology/heartsmart/heart-disease-treatments/monitoring-heart-disease-treatment-home', status: '呼吸費力不等於心臟病，不能僅據影像確診', checked },
    { id: 'dyspnea-cat', platform: 'youtube', url: 'https://www.youtube.com/watch?v=zpxi4QbFen8', title: 'Tufts：貓咪輕度呼吸困難範例', creator: 'Tufts HeartSmart', species: ['cat'], category: 'observe', evidence: 'https://vet.tufts.edu/foster-hospital-small-animals/specialty-services/cardiology/heartsmart/heart-disease-treatments/monitoring-heart-disease-treatment-home', status: '衛教觀察，不是遊戲或挑戰', checked },
    { id: 'ccd-cricket', platform: 'youtube', url: 'https://www.youtube.com/watch?v=bPR2vrnCeiY', title: 'Cricket：高齡犬迷向與受困行為', creator: 'Eileen Anderson / eileenanddogs', species: ['dog'], category: 'observe', evidence: 'https://dogdementia.com/what-does-canine-cognitive-dysfunction-look-like/', status: '已在原播放器檢視；飼主表示經獸醫診斷，本專案未查驗病歷', checked },
    { id: 'ccd-circles', platform: 'youtube', url: 'https://www.youtube.com/watch?v=vnzGfo3AJtM', title: 'Cricket：早期與後期繞圈行為', creator: 'Eileen Anderson / eileenanddogs', species: ['dog'], category: 'observe', evidence: 'https://dogdementia.com/dog-dementia-circling-behavior/', status: '原作者案例；繞圈也可能有其他原因', checked },
  ];
  const item = (id, title, emoji, species, category, seconds, steps, note, sourceIds = [], origin = '居家拍攝靈感') => ({ id, title, emoji, species, category, seconds, steps, note, sourceIds, origin });
  const trends = [
    item('sleep', '睡覺一分鐘', '😴', ['dog', 'cat'], 'sleep', 60, ['等牠深睡、沒有喘氣、做夢抽動或呼嚕聲', '手機固定，從側面拍到胸腹起伏，錄滿 60 秒', '圈出胸腹後量測，也可人工數 30 秒乘二核對'], '建議 60 秒，至少 30 秒；一次胸腹起伏是一口呼吸。超過 30 只代表需再量與評估，並非確診。', ['sleep-vet', 'normal-vet'], '照護固定項目'),
    item('paws', '疊手小隊', '🐾', ['dog', 'cat'], 'bond', 15, ['把手放在牠面前低處', '等牠自己把爪爪搭上來', '拍到牠的反應就好，沒有搭也很可愛'], '不拉扯爪子、不抬高牠的前肢。', ['paws-ig', 'paws-dog'], '社群挑戰改編'),
    item('snoot', '鼻子碰手圈', '👌', ['dog'], 'bond', 15, ['用手指比一個寬鬆的圈', '把手放在鼻子前方，等牠自願靠近', '碰一下就稱讚並結束'], '不套住口鼻、不擋住呼吸、不強迫。', ['snoot-ig', 'snoot-ig-2'], '社群挑戰改編'),
    item('cups', '紙杯散步道', '🥤', ['dog', 'cat'], 'play', 20, ['用少量空紙杯排出很寬的通道', '留平坦出口，讓牠自在走過', '拍下停下、聞聞或繞路的樣子'], '不堆高、不要求跨跳；腳步不穩時跳過。', ['cup-cat'], '社群挑戰低難度改編'),
    item('peek', '門邊躲貓貓', '🙈', ['dog', 'cat'], 'bond', 15, ['在牠看得到的位置露出半張臉', '輕聲打招呼，不突然消失', '拍下牠發現你的表情'], '不嚇牠、不用布蓋住寵物。'),
    item('box', '紙箱才是本體', '📦', ['cat'], 'play', 20, ['放一個開口寬、有低入口的空紙箱', '讓牠自行決定靠近或坐進去', '從側面拍牠的選擇'], '先移除釘書針、膠帶與提繩；不把牠塞進箱子。'),
    item('toy', '新玩具見面會', '🧸', ['dog', 'cat'], 'play', 20, ['把合適大小的玩具放在地上', '退到旁邊，讓牠自己聞聞', '錄下第一個反應'], '避免易吞小零件；不追趕、不要求表現。', ['hosico-fb']),
    item('name', '叫一次名字', '📣', ['dog', 'cat'], 'bond', 15, ['等牠醒著、放鬆', '用平常的語氣叫一次名字', '拍下耳朵與表情的變化'], '娛樂短片不量聽力，也不拿反應快慢評健康。'),
    item('sniff', '嗅聞小偵探', '👃', ['dog', 'cat'], 'play', 20, ['在平地放一個打開的嗅聞墊', '放一小份平常能吃的零食', '拍下牠慢慢探索的樣子'], '納入日常食量；嗅聞遊戲不是失智測驗。'),
    item('chin', '下巴停靠站', '🤲', ['dog', 'cat'], 'bond', 15, ['伸出平放的手掌', '等牠自己靠近或放下巴', '錄下信任的小表情'], '不托住或固定牠的頭。'),
    item('portrait', '今天的招牌表情', '📸', ['dog', 'cat'], 'cute', 10, ['在舒服的位置拍牠', '等一個眨眼、歪頭或吐舌', '留住這個自然瞬間'], '不用閃光燈，不拿食物讓牠長時間等待。'),
    item('walk', '慢慢散步也帥', '🌿', ['dog'], 'cute', 20, ['選熟悉、平坦且止滑的路', '讓牠決定步調', '拍幾秒側面慢走與嗅聞'], '不追跑、不為拍片延長散步。'),
    item('stretch', '剛醒的伸展', '☀️', ['dog', 'cat'], 'cute', 15, ['等牠自然醒來', '保持距離拍牠的哈欠或伸懶腰', '錄到一小段就完成'], '不要把睡著的寵物叫醒來拍。'),
    item('choice', '你最愛哪一個', '💛', ['dog', 'cat'], 'play', 20, ['放兩個牠熟悉且安全的玩具', '兩者距離近、容易靠近', '拍下牠先聞哪個'], '不解讀為記憶力測驗；選擇沒有對錯。'),
    item('cat-wand', '地面羽毛慢慢追', '🪶', ['cat'], 'play', 20, ['用牠熟悉的逗貓棒', '在地面低速移動幾秒', '讓牠自己決定要不要跟'], '不要求跳躍，收好繩線避免誤食。'),
    item('together', '同框一小段', '🫶', ['dog', 'cat'], 'cute', 15, ['坐在牠覺得舒服的位置', '讓牠決定要不要入鏡', '留下一段你們的日常'], '不抱緊、不固定姿勢；離開也算完成。'),
  ];
  const categories = { all: '全部', bond: '互動挑戰', play: '探索玩具', cute: '可愛日常', sleep: '睡眠呼吸', observe: '照護觀察' };
  function week(date = new Date()) {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
    const get = k => +parts.find(p => p.type === k).value;
    const d = new Date(Date.UTC(get('year'), get('month') - 1, get('day'))), day = (d.getUTCDay() + 6) % 7;
    d.setUTCDate(d.getUTCDate() - day);
    const key = d.toISOString().slice(0, 10), end = new Date(+d + 6 * 86400000).toISOString().slice(0, 10);
    return { key, end, index: Math.floor((+d - Date.UTC(2026, 0, 5)) / 604800000) };
  }
  const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
  function weekly(kind, date) {
    const w = week(date), pool = trends.filter(t => t.id !== 'sleep' && t.species.includes(kind)).sort((a, b) => hash(kind + a.id) - hash(kind + b.id));
    // 穩定洗牌後輪抽，避免重新整理換題與相鄰週抽到完全相同的四題。
    const start = ((w.index * 3) % pool.length + pool.length) % pool.length;
    return { ...w, items: [0, 1, 2].map(i => pool[(start + i) % pool.length]).concat(trends.find(t => t.id === 'sleep')) };
  }
  function embed(src) {
    if (!src) return null;
    const u = new URL(src.url);
    if (u.hostname === 'www.instagram.com' && /^\/(reel|p)\/[\w-]+\/$/.test(u.pathname)) return src.url + 'embed/';
    if (u.hostname === 'www.youtube.com') { const id = u.searchParams.get('v') || u.pathname.split('/')[2]; if (/^[\w-]{11}$/.test(id || '')) return 'https://www.youtube-nocookie.com/embed/' + id; }
    if (u.hostname === 'www.facebook.com' && (/^\/reel\/\d+\/$/.test(u.pathname) || /\/videos\/\d+\/?$/.test(u.pathname))) return 'https://www.facebook.com/plugins/video.php?href=' + encodeURIComponent(src.url) + '&show_text=false';
    return null;
  }
  const api = { version: 1, checked, sources, trends, categories, week, weekly, embed };
  if (typeof module !== 'undefined') module.exports = api; else root.BBTrends = api;
})(typeof window === 'undefined' ? globalThis : window);
