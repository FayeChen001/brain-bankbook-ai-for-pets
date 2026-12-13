import copy, re, sys
from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.chart.data import CategoryChartData
from pptx.enum.chart import XL_CHART_TYPE, XL_LABEL_POSITION
from pptx.opc.constants import RELATIONSHIP_TYPE as RT
from pptx.oxml.ns import qn
from lxml import etree

BASE = "/Users/chenhongfei/Claude Code/AI PET/"
SRC = BASE + "官方模板/template.pptx"
OUT = BASE + "官方模板/腦力存摺_初賽提案.pptx"
IMG = BASE + "簡報素材/"

RED, PINK, GRAY = "E2001A", "FFF1F3", "F7F7F7"
TXT, MUTE, WHITE = "2D2D2D", "666666", "FFFFFF"
FONT = "Noto Sans TC"

prs = Presentation(SRC)
T = list(prs.slides)
tpl_hdr = T[2]  # 提案摘要 slide: header elements
HDR_IDS = {115, 116, 117, 118, 119, 124}


def rgb(h):
    return RGBColor.from_string(h)


def set_font(run, size=None, color=None, bold=None):
    f = run.font
    if size: f.size = Pt(size)
    if color: f.color.rgb = rgb(color)
    if bold is not None: f.bold = bold
    rPr = run._r.get_or_add_rPr()
    for tag in ("a:latin", "a:ea", "a:cs"):
        el = rPr.find(qn(tag))
        if el is None:
            el = etree.SubElement(rPr, qn(tag))
        el.set("typeface", FONT)


def fill_para(p, text, size, color, bold=False):
    """text supports **bold** segments"""
    parts = re.split(r"(\*\*.+?\*\*)", text)
    for part in parts:
        if not part: continue
        b = part.startswith("**")
        r = p.add_run()
        r.text = part[2:-2] if b else part
        set_font(r, size, RED if (b and color == "LABEL") else (TXT if color == "LABEL" else color), bold or b)


def txt(slide, x, y, w, h, paras, size=12, color=TXT, bold=False, align=PP_ALIGN.LEFT,
        anchor=MSO_ANCHOR.TOP, space=4, line=1.1, margin=0.05, bullet=False):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = anchor
    for side in ("left", "right", "top", "bottom"):
        setattr(tf, f"margin_{side}", Inches(margin))
    if isinstance(paras, str): paras = [paras]
    for i, t in enumerate(paras):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        p.space_after = Pt(space)
        p.line_spacing = line
        psize, pcolor, pbold = size, color, bold
        if isinstance(t, tuple):
            t, o = t
            psize, pcolor, pbold = o.get("size", size), o.get("color", color), o.get("bold", bold)
        if bullet:
            pPr = p._p.get_or_add_pPr()
            pPr.set("marL", str(Inches(0.16))); pPr.set("indent", str(-Inches(0.16)))
            bu = etree.SubElement(pPr, qn("a:buFont")); bu.set("typeface", "Arial")
            bc = etree.SubElement(pPr, qn("a:buChar")); bc.set("char", "•")
            # bullet color
            pPr.insert(0, etree.fromstring(f'<a:buClr xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:srgbClr val="{RED}"/></a:buClr>'))
        fill_para(p, t, psize, pcolor, pbold)
    return tb


def box(slide, x, y, w, h, fill=GRAY, shape=MSO_SHAPE.ROUNDED_RECTANGLE, line=None, radius=0.08):
    s = slide.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h))
    s.fill.solid(); s.fill.fore_color.rgb = rgb(fill)
    if line:
        s.line.color.rgb = rgb(line); s.line.width = Pt(1)
    else:
        s.line.fill.background()
    st = s._element.find(qn("p:style"))
    if st is not None: st.getparent().remove(st)
    if shape == MSO_SHAPE.ROUNDED_RECTANGLE:
        s.adjustments[0] = min(radius / min(w, h), 0.5)
    return s


def circle_num(slide, x, y, d, label, fill=RED, color=WHITE, size=12):
    s = box(slide, x, y, d, d, fill, MSO_SHAPE.OVAL)
    tf = s.text_frame
    for side in ("left", "right", "top", "bottom"): setattr(tf, f"margin_{side}", 0)
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]; p.alignment = PP_ALIGN.CENTER
    r = p.add_run(); r.text = label; set_font(r, size, color, True)
    return s


def arrow(slide, x, y, w=0.3, h=0.22, fill=RED):
    s = slide.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, Inches(x), Inches(y), Inches(w), Inches(h))
    s.fill.solid(); s.fill.fore_color.rgb = rgb(fill); s.line.fill.background()
    st = s._element.find(qn("p:style"))
    if st is not None: st.getparent().remove(st)
    return s


def pic(slide, path, x, y, w=None, h=None, border=True):
    p = slide.shapes.add_picture(path, Inches(x), Inches(y),
                                 Inches(w) if w else None, Inches(h) if h else None)
    if border:
        p.line.color.rgb = rgb("E6E6E6"); p.line.width = Pt(0.75)
    return p


def new_slide(num, title, sub):
    s = prs.slides.add_slide(tpl_hdr.slide_layout)
    # background
    bg = tpl_hdr._element.cSld.find(qn("p:bg"))
    if bg is not None:
        s._element.cSld.insert(0, copy.deepcopy(bg))
    for ph in list(s.placeholders):
        ph._element.getparent().remove(ph._element)
    tree = s.shapes._spTree
    for sh in tpl_hdr.shapes:
        if sh.shape_id not in HDR_IDS: continue
        el = copy.deepcopy(sh._element)
        if sh.shape_type == 13:
            blip = el.find(".//" + qn("a:blip"))
            old = blip.get(qn("r:embed"))
            part = tpl_hdr.part.related_part(old)
            blip.set(qn("r:embed"), s.part.relate_to(part, RT.IMAGE))
        tree.append(el)
    for sh in s.shapes:
        if not sh.has_text_frame: continue
        t = sh.text_frame.text
        if t == "01": val = num
        elif t == "提案摘要": val = title
        elif t.startswith("以簡短內容"): val = sub
        else: continue
        p = sh.text_frame.paragraphs[0]
        p.runs[0].text = val
        for r in p.runs[1:]: r._r.getparent().remove(r._r)
        for extra in sh.text_frame.paragraphs[1:]: extra._p.getparent().remove(extra._p)
    # resize subtitle pill to text
    width = 0.32 + sum(0.165 if ord(c) > 0x2E80 else 0.085 for c in sub)
    for sh in s.shapes:
        if sh.shape_id == 118 or (sh.has_text_frame and sh.text_frame.text == sub):
            pass
    pill = [sh for sh in s.shapes if abs(sh.top - Inches(1.18)) < Inches(0.02) and not sh.has_text_frame or (sh.has_text_frame and sh.text_frame.text == "" and abs(sh.top - Inches(1.18)) < Inches(0.02))]
    for sh in s.shapes:
        if abs(sh.top - Inches(1.18)) < Inches(0.03):
            if sh.has_text_frame and sh.text_frame.text == sub:
                sh.width = Inches(width - 0.2)
            elif sh.shape_type == 1:
                sh.width = Inches(width)
    return s


def caption(slide, text, y=4.62, x=1.7, w=7.8):
    return txt(slide, x, y, w, 0.3, text, size=8.5, color=MUTE, anchor=MSO_ANCHOR.MIDDLE)


# ---------------- Cover ----------------
cover = T[0]
for sh in cover.shapes:
    if not sh.has_text_frame: continue
    t = sh.text_frame.text
    rep = {"初賽提案模板": "腦力存摺",
           "作品名稱｜團隊名稱｜團隊成員": "用可愛短影音，記住毛孩老去的每一天｜團隊名稱（待填）",
           "檔案繳交格式｜PDF　頁數限制｜15 頁以內　頁面比例｜16:9": "投稿主題｜Preventive Pet Care 預防保健"}
    if t in rep:
        p = sh.text_frame.paragraphs[0]
        p.runs[0].text = rep[t]
        for r in p.runs[1:]: r._r.getparent().remove(r._r)

# ---------------- 01 摘要 ----------------
s = new_slide("01", "提案摘要", "腦力存摺：前台好玩，後台偵測")
for i, (head, items) in enumerate([
    ("作品與問題", [
        "**作品**　腦力存摺｜主題：Preventive Pet Care 預防保健",
        "**對象**　7 歲以上犬貓的飼主，以及看診的獸醫師",
        "**問題**　8 歲以上的狗約 14% 疑似有認知退化，但只有 1.9% 被獸醫診斷。症狀被當成「只是老了」，發現時多半已到中重度",
    ]),
    ("方案與價值", [
        "**方案**　每週一個可愛挑戰：飼主拍片、AI 剪成短影音分享 IG、集點換捐飼料",
        "**AI**　影片行為分析＋個體基準追蹤：只跟牠自己比，持續偏離才提醒",
        "**價值**　早一點發現；看診時帶著有時間、有數字的紀錄；確認後有照護計畫",
    ])]):
    x = 0.5 + i * 4.6
    box(s, x, 1.75, 4.4, 2.9, GRAY)
    txt(s, x + 0.25, 1.9, 3.9, 0.4, head, size=15, color=RED, bold=True)
    txt(s, x + 0.25, 2.35, 3.95, 2.2, items, size=12.5, color="LABEL", space=10, line=1.18)
caption(s, "數據：Salvin 等 2010，The Veterinary Journal（澳洲 497 隻 8–19 歲家犬；14% 為問卷判定的疑似個案）")

# ---------------- 02 問題 1 ----------------
s = new_slide("02", "問題定義與目標對象", "老狗老貓的失智很常見，卻很少被診斷出來")
box(s, 0.5, 1.75, 3.6, 2.8, PINK)
txt(s, 0.7, 1.85, 1.6, 0.8, "14%", size=40, color=RED, bold=True)
txt(s, 0.7, 2.6, 1.55, 0.6, "8 歲以上的狗\n疑似有認知退化", size=10.5, color=TXT, line=1.1)
txt(s, 2.35, 1.85, 1.7, 0.8, "1.9%", size=40, color=TXT, bold=True)
txt(s, 2.35, 2.6, 1.6, 0.6, "經獸醫\n正式診斷", size=10.5, color=TXT, line=1.1)
txt(s, 0.7, 3.35, 3.25, 1.15, [
    "**46%** 飼主刻意避免去想寵物變老，**44%** 等出問題才開始考慮",
    ("法國皇家 2026 獸醫研討會，19,012 位飼主", {"size": 8.5, "color": MUTE}),
], size=11, color="LABEL", space=3)
# chart
cd = CategoryChartData()
cd.categories = ["8–11 歲", "11–13 歲", "13–15 歲", "15–17 歲", "17 歲以上"]
cd.add_series("盛行率", (8.1, 18.8, 45.3, 67.3, 80.0))
gf = s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(4.35), Inches(1.95), Inches(5.15), Inches(2.6), cd)
ch = gf.chart
ch.has_title = False
ch.has_legend = False
ch.font.size = Pt(9); ch.font.name = FONT; ch.font.color.rgb = rgb(MUTE)
pl = ch.plots[0]; pl.gap_width = 60
pl.has_data_labels = True
dl = pl.data_labels; dl.number_format = '0"%"'; dl.number_format_is_linked = False
dl.position = XL_LABEL_POSITION.OUTSIDE_END; dl.font.size = Pt(10); dl.font.bold = True; dl.font.color.rgb = rgb(TXT)
ser = pl.series[0]
ser.format.fill.solid(); ser.format.fill.fore_color.rgb = rgb(RED)
va = ch.value_axis; va.visible = False; va.has_major_gridlines = False; va.maximum_scale = 95
ch.category_axis.format.line.color.rgb = rgb("CCCCCC")
ch.category_axis.tick_labels.font.size = Pt(9.5)
txt(s, 4.4, 1.7, 5.1, 0.3, "狗的認知功能障礙盛行率，隨年齡急升", size=12, bold=True)
caption(s, "來源：Salvin 等 2010；法國皇家 2026 研討會；盛行率依年齡：Dog Aging Project（Scientific Reports 2022）")

# ---------------- 02 問題 2 ----------------
s = new_slide("02", "問題定義與目標對象", "為什麼沒被發現：症狀像老化、飼主不想面對、沒人記錄")
box(s, 0.5, 1.75, 3.3, 2.8, GRAY)
txt(s, 0.7, 1.85, 3.0, 0.35, "目標對象", size=14, color=RED, bold=True)
txt(s, 0.7, 2.25, 2.95, 2.3, [
    "**主要｜7 歲以上犬貓的飼主**",
    ("毛孩還沒明顯生病，飼主覺得「牠還好」，也不想面對變老", {"size": 10, "color": MUTE}),
    "**次要｜獸醫師**",
    ("沒有生前確診的檢查，只能聽飼主憑記憶描述行為變化", {"size": 10, "color": MUTE}),
    "**規模｜台灣家犬貓約 320 萬隻**",
    ("逾 26% 已達 7 歲以上（台經院推估，媒體引述）", {"size": 10, "color": MUTE}),
], size=11, color="LABEL", space=3)
rows = [
    ("症狀和正常老化重疊", "睡比較多、反應變慢、半夜叫，飼主以為「只是老了」；貓還常被誤認成甲狀腺或腎臟問題"),
    ("飼主不想面對", "近一半飼主避免想寵物變老，不會主動去做篩檢；線上量表做一次就沒有下文"),
    ("行為沒人記錄", "診斷靠行為史，但沒人長期記錄；照顧者熬夜用手機錄半夜繞圈哀嚎，16% 達臨床顯著的照護負擔"),
]
for i, (h, d) in enumerate(rows):
    y = 1.8 + i * 0.93
    circle_num(s, 4.05, y + 0.05, 0.42, str(i + 1), size=13)
    txt(s, 4.6, y - 0.02, 4.9, 0.35, h, size=13, bold=True)
    txt(s, 4.6, y + 0.32, 4.9, 0.6, d, size=10.5, color=MUTE, line=1.1)
caption(s, "照護負擔：Taylor 等 2024，Veterinary Record（澳洲照顧者線上問卷，Zarit 量表）；台灣犬貓數：農業部 114 年家犬貓調查")

# ---------------- 03 方案 1 ----------------
s = new_slide("03", "解決方案設計與使用情境", "前台好玩，後台偵測：飼主為了好玩而拍，AI 在後台記錄腦力")
steps = [("每週挑戰", "App 出題，飼主\n拍下毛孩挑戰"), ("可愛短影音", "AI 自動剪輯，\n分享 IG、集點"),
         ("後台分析", "影片變成指標，\n和牠自己比"), ("持續偏離才提醒", "附上獸醫報告\n與照護建議")]
for i, (h, d) in enumerate(steps):
    x = 0.5 + i * 2.33
    box(s, x, 1.75, 1.95, 1.05, PINK if i < 2 else GRAY)
    txt(s, x + 0.1, 1.8, 1.75, 0.35, f"{i+1}  {h}", size=12, color=RED, bold=True)
    txt(s, x + 0.1, 2.15, 1.8, 0.6, d, size=10, color=TXT, line=1.05)
    if i < 3: arrow(s, x + 2.0, 2.17, 0.28, 0.2)
txt(s, 0.5, 2.92, 4.1, 0.3, "飼主看到的", size=12, bold=True)
txt(s, 0.5, 3.22, 4.1, 1.4, [
    "可愛濾鏡短影音、每週新挑戰、點數與捐飼料",
    "分享版影片**不含任何健康資訊**，前台不用「失智檢測」這個詞",
    "回應 46% 飼主不想面對變老：先讓他願意拍",
], size=10.5, color="LABEL", bullet=True, space=3)
txt(s, 4.85, 2.92, 2.2, 0.3, "AI 看到的", size=12, bold=True)
pic(s, IMG + "01a_stage.png", 4.85, 3.22, w=2.25)
txt(s, 7.25, 3.22, 2.3, 1.4, ["移動軌跡", "找到零食要幾秒", "先選了哪個杯子", "路線直接程度、停頓"],
    size=10.5, bullet=True, space=3)

# ---------------- 03 方案 2 ----------------
s = new_slide("03", "解決方案設計與使用情境", "四個每週挑戰，就是四個會隨老化下降的能力測驗")
cards = [
    ("藏零食", "短期記憶", "杯子放前方 1.5 公尺、左右各 60 公分；當面藏零食，等 20 秒再放開", "先選對杯子了嗎、找到要幾秒、路線、停頓"),
    ("繞路", "推理與解決問題", "零食放在透明障礙物後面，必須繞過去才拿得到", "拿到要幾秒、路線直接程度、卡住次數"),
    ("叫名字回頭", "注意力與反應", "毛孩背對你時，叫一次牠的名字", "從叫名字到出現反應要幾秒"),
    ("新玩具", "好奇心與探索", "放一個沒玩過的玩具，不做任何引導", "多久才靠近、停留多久"),
]
for i, (n, ab, how, m) in enumerate(cards):
    x = 0.5 + (i % 2) * 4.55; y = 1.72 + (i // 2) * 1.43
    box(s, x, y, 4.4, 1.3, GRAY)
    circle_num(s, x + 0.18, y + 0.15, 0.38, str(i + 1), size=12)
    txt(s, x + 0.65, y + 0.1, 1.6, 0.45, n + "挑戰", size=13, bold=True, anchor=MSO_ANCHOR.MIDDLE)
    tag = box(s, x + 2.55, y + 0.17, 1.65, 0.32, PINK)
    txt(s, x + 2.55, y + 0.17, 1.65, 0.32, ab, size=9.5, color=RED, bold=True, align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, margin=0)
    txt(s, x + 0.2, y + 0.58, 4.05, 0.72, [f"**怎麼做**　{how}", f"**AI 量**　{m}"], size=9.5, color="LABEL", space=2, line=1.05)
caption(s, "藏零食依 Dog Aging Project「Treat Hide & Seek」（Hargrave 等，GeroScience，6,753 隻狗由飼主在家執行）。原研究只記先選哪個盒子（3 歲 93%、13 歲 88%），我們多量時間、路線與停頓，在正確率下降前就看出變慢。貓以新玩具、逗貓棒與夜間紀錄為主。",
        y=4.55, w=7.8)

# ---------------- 03 方案 3 ----------------
s = new_slide("03", "解決方案設計與使用情境", "其他資料入口，最後整理成獸醫看得懂的報告")
items = [
    ("攝影機遠端投餵", "同樣的聲音、距離和誘因，每次反應都能比較：起步時間、走路姿勢、路線"),
    ("夜間紀錄", "22:00–06:00 的來回踱步、繞圈次數，對應「黃昏症候群」"),
    ("睡眠呼吸", "框出胸口，算每分鐘呼吸次數；深睡時持續高於 30 次屬於異常"),
    ("拍照集點", "便便、飯碗打卡換點數，點數可捐飼料給收容所"),
]
for i, (h, d) in enumerate(items):
    y = 1.75 + i * 0.72
    circle_num(s, 0.55, y + 0.04, 0.36, str(i + 1), size=11)
    txt(s, 1.05, y - 0.03, 4.6, 0.32, h, size=12, bold=True)
    txt(s, 1.05, y + 0.27, 4.6, 0.45, d, size=10, color=MUTE, line=1.05)
pic(s, IMG + "03_report_c.png", 6.0, 1.7, h=2.95)
txt(s, 7.6, 1.75, 1.95, 2.9, [("獸醫報告", {"size": 13, "bold": True, "color": RED}),
                              "行為指標趨勢與偏離起始日",
                              "飼主問卷結果",
                              "建議排除：關節炎或疼痛、聽力或視力、甲狀腺、腎臟、高血壓",
                              ("「不用只說好像怪怪的」", {"size": 10, "color": MUTE})],
    size=10, space=5, line=1.08)
caption(s, "睡眠呼吸門檻：VCA 動物醫院。報告註明「不構成診斷」，確診交給獸醫。")

# ---------------- 04 AI 1 ----------------
s = new_slide("04", "AI 應用方法", "AI 把「好像怪怪的」變成有時間、有數字、和牠自己比的證據")
cols = [
    ("使用的 AI 技術", ["物件偵測：COCO-SSD（TensorFlow.js，手機瀏覽器端執行）", "訊號處理：自相關找呼吸週期", "穩健統計＋EWMA 平滑", "LLM：月報與照護建議（第二階段）"]),
    ("資料輸入與推論", ["挑戰影片：每 0.2 秒偵測一次，追蹤同一隻毛孩", "每週指標：建立前 8 週的個體基準", "胸口影像：亮度與位移起伏 → 週期", "問卷：對話式作答 → 分級"]),
    ("產出的結果", ["找到時間、先選哪邊、路線、停頓", "偏離起始日與變化幅度", "每分鐘呼吸次數＋可信度", "飼主月報、獸醫報告"]),
]
for i, (h, its) in enumerate(cols):
    x = 0.5 + i * 3.05
    box(s, x, 1.72, 2.85, 2.25, PINK if i == 1 else GRAY)
    txt(s, x + 0.18, 1.8, 2.5, 0.35, h, size=13, color=RED, bold=True)
    txt(s, x + 0.18, 2.2, 2.55, 1.75, its, size=9.8, bullet=True, space=3, line=1.05)
    if i < 2: arrow(s, x + 2.88, 2.75, 0.15, 0.2)
box(s, 0.5, 4.08, 9.0, 0.5, RED)
txt(s, 0.7, 4.08, 8.6, 0.5, "原則：只跟牠自己比　｜　單次不採計，連續 3 週偏離才提醒　｜　分級規則可解釋　｜　AI 不診斷",
    size=11.5, color=WHITE, bold=True, anchor=MSO_ANCHOR.MIDDLE, align=PP_ALIGN.CENTER)

# ---------------- 04 AI 2 ----------------
s = new_slide("04", "AI 應用方法", "五個模型：四個已在原型跑通")
data = [
    ("模型", "輸入", "方法", "輸出", "狀態"),
    ("A 影片行為分析", "挑戰、投餵影片", "物件偵測＋追蹤同一隻毛孩", "找到時間、先選哪邊、路線、停頓", "原型已做"),
    ("B 個體基準", "每週指標", "前 8 週中位數 ± 2 個穩健標準差；EWMA；連續 3 週超標", "偏離起始日、變化幅度", "原型已做"),
    ("C 對話式問卷", "飼主回答", "Smith & Mills 2025 飼主篩檢量表（CC BY 4.0）改成對話", "綠、黃、紅分級", "原型已做"),
    ("D 睡眠呼吸", "胸口區域影片", "三種起伏訊號 → 自相關找週期；可信度不足就不判讀", "每分鐘呼吸次數", "原型已做"),
    ("E 報告與建議", "以上全部", "LLM＋審核過的獸醫文獻", "飼主月報、照護計畫", "第二階段"),
]
widths = [1.5, 1.25, 3.25, 2.1, 0.9]
tbl = s.shapes.add_table(len(data), 5, Inches(0.5), Inches(1.72), Inches(sum(widths)), Inches(2.85)).table
for j, w in enumerate(widths): tbl.columns[j].width = Inches(w)
for i, row in enumerate(data):
    tbl.rows[i].height = Inches(0.42 if i == 0 else 0.48)
    for j, v in enumerate(row):
        c = tbl.cell(i, j)
        c.fill.solid(); c.fill.fore_color.rgb = rgb(RED if i == 0 else (GRAY if i % 2 == 0 else WHITE))
        c.margin_left = c.margin_right = Inches(0.07); c.margin_top = c.margin_bottom = Inches(0.03)
        c.vertical_anchor = MSO_ANCHOR.MIDDLE
        tf = c.text_frame; tf.word_wrap = True
        p = tf.paragraphs[0]; r = p.add_run(); r.text = v
        col = WHITE if i == 0 else (RED if (j == 4 and v == "原型已做") or j == 0 else TXT)
        set_font(r, 10 if i == 0 else 9.3, col, i == 0 or j == 0 or j == 4)
tblpr = tbl._tbl.tblPr
for a in ("firstRow", "bandRow"): tblpr.set(a, "0")
caption(s, "原型：純前端手機網頁（TensorFlow.js），影片不必上傳伺服器即可分析。")

# ---------------- 05 Demo 1 ----------------
s = new_slide("05", "Demo／Prototype 展示", "原型已可操作：挑戰 → AI 分析 → 腦力存摺 → 獸醫報告")
pic(s, IMG + "01a_stage.png", 0.5, 1.75, w=2.9)
txt(s, 0.5, 3.66, 2.9, 0.9, [("1  上傳挑戰影片", {"bold": True, "color": RED}), "AI 追蹤毛孩位置，畫出移動軌跡（框為偵測結果）"], size=9.5, space=2)
pic(s, IMG + "01b_result.png", 3.6, 1.75, h=2.45)
txt(s, 3.6, 4.25, 2.3, 0.4, [("2  挑戰結果＋短影音", {"bold": True, "color": RED})], size=9.5)
pic(s, IMG + "02_bank_c.png", 6.0, 1.75, h=2.45)
txt(s, 6.0, 4.25, 1.4, 0.4, [("3  腦力存摺", {"bold": True, "color": RED})], size=9.5)
pic(s, IMG + "03_report_c.png", 7.7, 1.75, h=2.45)
txt(s, 7.7, 4.25, 1.6, 0.4, [("4  獸醫報告", {"bold": True, "color": RED})], size=9.5)
caption(s, "示範資料：40 週紀錄，第 27 週開始變慢、第 31 週發出提醒；沒變化的睡眠呼吸沒有誤報。Demo 影片：（連結待補）")

# ---------------- 05 Demo 2 ----------------
s = new_slide("05", "Demo／Prototype 展示", "真實影片實測：站立、走動、吃東西的毛孩偵測涵蓋率 79–99%")
vids = [("吃零食的狼犬", 99), ("幼貓睡覺", 85), ("黑色幼貓", 84), ("街上散步的狗", 79),
        ("暹羅虎斑貓", 60), ("狗照鏡子", 56), ("低畫質 240p", 55), ("蜷睡、近拍", 35)]
cd = CategoryChartData()
cd.categories = [v[0] for v in reversed(vids)]
cd.add_series("涵蓋率", [v[1] for v in reversed(vids)])
gf = s.shapes.add_chart(XL_CHART_TYPE.BAR_CLUSTERED, Inches(0.45), Inches(2.0), Inches(5.0), Inches(2.6), cd)
ch = gf.chart; ch.has_title = False; ch.has_legend = False
ch.font.size = Pt(9); ch.font.name = FONT; ch.font.color.rgb = rgb(TXT)
pl = ch.plots[0]; pl.gap_width = 45; pl.has_data_labels = True
dl = pl.data_labels; dl.number_format = '0"%"'; dl.number_format_is_linked = False
dl.position = XL_LABEL_POSITION.OUTSIDE_END; dl.font.size = Pt(9); dl.font.bold = True
ser = pl.series[0]
for idx, (_, v) in enumerate(reversed(vids)):
    pt = ser.points[idx]; pt.format.fill.solid(); pt.format.fill.fore_color.rgb = rgb(RED if v >= 79 else "F2A3AD")
va = ch.value_axis; va.visible = False; va.has_major_gridlines = False; va.maximum_scale = 115; va.minimum_scale = 0
ch.category_axis.format.line.color.rgb = rgb("CCCCCC")
txt(s, 0.5, 1.7, 5.0, 0.3, "8 支公開授權影片：有偵測到毛孩的影格比例", size=11.5, bold=True)
stats = [("24.0", "睡眠呼吸：固定鏡頭的合成影片（已知每分鐘 24 次）測出 24.0 次"),
         ("拒判", "手持拍攝的真實影片畫面晃動太大，可信度不足，原型拒絕判讀、不硬給數字"),
         ("±1 次", "文獻：手機側面錄影量 27 隻睡眠中的狗，誤差約每分鐘 1 次（Angelucci 2025）")]
for i, (big, d) in enumerate(stats):
    y = 1.72 + i * 0.97
    box(s, 5.75, y, 3.75, 0.85, PINK if i < 2 else GRAY)
    txt(s, 5.85, y, 1.05, 0.85, big, size=19, color=RED, bold=True, anchor=MSO_ANCHOR.MIDDLE, align=PP_ALIGN.CENTER)
    txt(s, 6.9, y, 2.55, 0.85, d, size=9.3, anchor=MSO_ANCHOR.MIDDLE, line=1.05)
caption(s, "影片：Wikimedia Commons（CC BY／CC BY-SA）。低畫質、近拍、蜷睡是改進重點；行為指標將於 2027/1–2 月以自拍挑戰影片驗證。")

# ---------------- 06 獨特 ----------------
s = new_slide("06", "獨特性、可行性與預期效益", "唯一同時做到「飼主想用」與「獸醫用得上」")
data = [("", "線上量表", "寵物健康 App", "AI 寵物攝影機", "寵物短影音", "腦力存摺"),
        ("飼主會主動使用", "—", "—", "部分", "✓", "✓"),
        ("標準化認知測驗", "一次性", "—", "—", "—", "✓ 每週"),
        ("和牠自己比的長期追蹤", "—", "部分", "部分", "—", "✓"),
        ("給獸醫的報告", "—", "—", "—", "—", "✓")]
widths = [2.1, 1.25, 1.35, 1.45, 1.3, 1.55]
tbl = s.shapes.add_table(5, 6, Inches(0.5), Inches(1.72), Inches(sum(widths)), Inches(2.0)).table
for j, w in enumerate(widths): tbl.columns[j].width = Inches(w)
for i, row in enumerate(data):
    tbl.rows[i].height = Inches(0.4)
    for j, v in enumerate(row):
        c = tbl.cell(i, j); c.fill.solid()
        hl = j == 5
        c.fill.fore_color.rgb = rgb(RED if (hl and i == 0) else (PINK if hl else (GRAY if i == 0 else WHITE)))
        c.vertical_anchor = MSO_ANCHOR.MIDDLE
        c.margin_left = c.margin_right = Inches(0.07)
        p = c.text_frame.paragraphs[0]; p.alignment = PP_ALIGN.LEFT if j == 0 else PP_ALIGN.CENTER
        r = p.add_run(); r.text = v
        set_font(r, 10, WHITE if (hl and i == 0) else (RED if hl else (TXT if j == 0 or i == 0 else MUTE)), i == 0 or j == 0 or hl)
tblpr = tbl._tbl.tblPr
for a in ("firstRow", "bandRow"): tblpr.set(a, "0")
inn = [("把測驗變成社群挑戰", "飼主為了好玩而拍，資料自然累積"),
       ("用遠端投餵製造標準情境", "每次的聲音、距離、誘因都一樣，才能比較"),
       ("同時服務飼主與獸醫", "前台給可愛影片，後台給結構化行為史")]
for i, (h, d) in enumerate(inn):
    x = 0.5 + i * 3.05
    box(s, x, 3.9, 2.85, 0.75, GRAY)
    txt(s, x + 0.15, 3.93, 2.6, 0.33, h, size=11, color=RED, bold=True)
    txt(s, x + 0.15, 4.25, 2.6, 0.4, d, size=9.5, color=MUTE)

# ---------------- 06 可行 ----------------
s = new_slide("06", "獨特性、可行性與預期效益", "現成技術就能上線，風險都有對應設計")
box(s, 0.5, 1.72, 9.0, 0.95, PINK)
ben = [("飼主", "早一點發現；看診時有證據；確認後有照護計畫"),
       ("獸醫", "拿到有時間軸的行為史與對比影片，縮短問診"),
       ("法國皇家", "熟齡營養建議、獸醫通路、延長健康壽命的品牌方向")]
txt(s, 0.65, 1.75, 1.2, 0.9, "預期效益", size=13, color=RED, bold=True, anchor=MSO_ANCHOR.MIDDLE)
for i, (h, d) in enumerate(ben):
    x = 1.85 + i * 2.55
    txt(s, x, 1.8, 2.45, 0.85, [(h, {"bold": True, "size": 11}), (d, {"size": 9.5, "color": MUTE})], space=2, line=1.05)
box(s, 0.5, 2.82, 4.4, 1.83, GRAY)
txt(s, 0.68, 2.88, 4.1, 0.33, "技術與執行可行性", size=12.5, color=RED, bold=True)
txt(s, 0.68, 3.22, 4.1, 1.45, [
    "現成模型已在手機瀏覽器跑通，不需伺服器算力",
    "資料由飼主主動提供，不需要歷史資料庫",
    "問卷採 CC BY 4.0 開放授權量表，可商用改編",
    "驗證：2027/1–2 月自拍挑戰影片，加 1–2 間動物醫院試用",
], size=9.8, bullet=True, space=3, line=1.05)
box(s, 5.1, 2.82, 4.4, 1.83, GRAY)
txt(s, 5.28, 2.88, 4.1, 0.33, "限制與因應方式", size=12.5, color=RED, bold=True)
txt(s, 5.28, 3.22, 4.1, 1.45, [
    "**誤報** → 單次不採計，連續 3 週偏離才提醒",
    "**症狀重疊**（關節炎、聽力、甲狀腺）→ 報告列出建議排除項目",
    "**醫療責任** → 定位為紀錄輔助，不構成診斷",
    "**隱私** → 分享版不含健康資訊；健康分析需明確同意",
    "**物種混淆** → 以寵物影像資料集微調模型",
], size=9.5, color="LABEL", bullet=True, space=2, line=1.03)

# ---------------- 07 後續 ----------------
s = new_slide("07", "後續發展潛力", "從原型到服務：先驗證準確度，再串接攝影機與動物醫院")
ms = [("已完成", "原型", "挑戰、分析、短影音、存摺、問卷、睡眠呼吸、獸醫報告"),
      ("2027 年 1–2 月", "驗證", "自拍挑戰影片驗證指標；1–2 間動物醫院試用報告"),
      ("2027/2/17", "Demo Day", "現場示範完整流程"),
      ("第二階段", "擴充", "攝影機串接、夜間偵測、LLM 月報、寵物專用模型")]
line = s.shapes.add_connector(1, Inches(0.8), Inches(2.0), Inches(9.2), Inches(2.0))
line.line.color.rgb = rgb("E6B3B9"); line.line.width = Pt(2)
for i, (when, h, d) in enumerate(ms):
    x = 0.5 + i * 2.3
    circle_num(s, x + 0.2, 1.84, 0.32, str(i + 1), fill=RED if i == 0 else WHITE, color=WHITE if i == 0 else RED, size=10)
    if i: s.shapes[-1].line.color.rgb = rgb(RED)
    txt(s, x, 2.25, 2.15, 0.3, when, size=9.5, color=MUTE)
    txt(s, x, 2.5, 2.15, 0.33, h, size=12.5, bold=True)
    txt(s, x, 2.83, 2.1, 0.6, d, size=9.3, color=TXT, line=1.05)
box(s, 0.5, 3.5, 4.4, 0.85, GRAY)
txt(s, 0.68, 3.53, 4.1, 0.8, [("合作對象", {"bold": True, "color": RED, "size": 11.5}),
                             "動物醫院（推薦與報告回流）、寵物攝影機品牌（投餵與夜間資料）、收容所（點數捐飼料）"],
    size=9.8, space=3, line=1.05)
box(s, 5.1, 3.5, 4.4, 0.85, GRAY)
txt(s, 5.28, 3.53, 4.1, 0.8, [("商業模式", {"bold": True, "color": RED, "size": 11.5}),
                             "拍片、剪輯、挑戰免費；獸醫報告、進階追蹤、多寵物採訂閱制；熟齡營養建議串接法國皇家產品"],
    size=9.8, space=3, line=1.05)
txt(s, 1.7, 4.45, 7.8, 0.4, "在牠忘記你之前，先記住牠的每一天", size=15, color=RED, bold=True, anchor=MSO_ANCHOR.MIDDLE, align=PP_ALIGN.RIGHT)

# ---------------- 08 團隊 ----------------
s = new_slide("08", "團隊與補充資料", "本頁不計入簡報頁數限制")
box(s, 0.5, 1.72, 3.4, 2.95, GRAY)
txt(s, 0.68, 1.8, 3.1, 0.35, "團隊與作品基礎", size=13, color=RED, bold=True)
txt(s, 0.68, 2.2, 3.1, 2.4, ["**團隊名稱**　（待填）", "**成員與分工**　（待填）",
                            "**既有基礎**　產品企劃與訂閱制服務經驗",
                            "**本次新增**　手機網頁原型、四個挑戰、睡眠呼吸測量、獸醫報告"],
    size=10, color="LABEL", space=5)
box(s, 4.1, 1.72, 5.4, 2.95, GRAY)
txt(s, 4.28, 1.8, 5.1, 0.35, "參考資料", size=13, color=RED, bold=True)
txt(s, 4.28, 2.15, 5.1, 2.5, [
    "Salvin et al. 2010. Vet J 184:277–281（診斷不足 14% vs 1.9%）",
    "Dog Aging Project. Sci Rep 2022（盛行率隨年齡）",
    "Hargrave et al. GeroScience 2026（在家空間記憶測驗，6,753 隻）",
    "Angelucci et al. 2025. Sci Rep 15:41374（手機錄影量睡眠呼吸）",
    "Pan et al. 2018. Front Nutr 5:127（MCT 配方改善認知障礙，隨機對照）",
    "Smith & Mills 2025. Appl Anim Behav Sci（飼主篩檢量表，CC BY 4.0）",
    "Taylor et al. 2024. Vet Rec 194:e3266（照顧者負擔 16%）",
    "法國皇家 2026 獸醫研討會（19,012 位飼主調查）；農業部 114 年家犬貓調查",
    "模型與工具：TensorFlow.js、COCO-SSD；測試影片：Wikimedia Commons",
], size=9.2, bullet=True, space=3, line=1.05)

# ---------------- drop template slides 2..10 ----------------
sldIdLst = prs.slides._sldIdLst
ids = list(sldIdLst)
for sid in ids[1:10]:
    prs.part.drop_rel(sid.get(qn("r:id")))
    sldIdLst.remove(sid)
# remove subset-embedded fonts (they lack the characters we added)
pres = prs.part._element
efl = pres.find(qn("p:embeddedFontLst"))
if efl is not None:
    for ef in efl.iter(qn("p:regular"), qn("p:bold"), qn("p:italic"), qn("p:boldItalic")):
        prs.part.drop_rel(ef.get(qn("r:id")))
    pres.remove(efl)
for a in ("embedTrueTypeFonts", "saveSubsetFonts"):
    if a in pres.attrib: del pres.attrib[a]
prs.save(OUT)
print("saved", OUT, len(prs.slides))
