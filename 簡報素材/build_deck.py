"""腦力存摺初賽簡報產生器（2026/12/12 版，對應現行 App）。

用法：python3 build_deck.py
輸入：官方模板/template.pptx（不會被修改）、本資料夾的截圖（10_*～33_*.png，由「截圖步驟/」重拍）。
輸出：官方模板/腦力存摺_初賽提案.pptx；PDF 另以 LibreOffice 轉出：
  soffice --headless --convert-to pdf --outdir 官方模板 官方模板/腦力存摺_初賽提案.pptx
  （若轉出的 PDF 中文變成方框，代表 LibreOffice 讀不到 Noto Sans TC：把字型檔放進它的設定資料夾 user/fonts/ 再轉一次。）
重拍截圖：先啟動 App（python3 -m http.server 8766 --directory app），再到「截圖步驟/」執行
  PORT=9913 W=375 H=812 SCALE=3 OUT=./ node harness_簡報用.mjs 1_我的資料_真實分析.json（2_、3_ 同理，一次跑一個、PORT 各不相同），
  把輸出的 PNG 依本資料夾現有檔名覆蓋（對照表見 ../簡報內容稿.md 的「截圖清單」）。
逐頁文字與依據見 ../簡報內容稿.md。舊版（12/9）在「舊版_1209/」。
"""
import copy, re, sys, os
from PIL import Image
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


def caption(slide, text, y=4.66, x=1.7, w=7.8, h=0.3, size=8.5):
    return txt(slide, x, y, w, h, text, size=size, color=MUTE, anchor=MSO_ANCHOR.TOP, line=1.05, space=0)


def notes(slide, text):
    slide.notes_slide.notes_text_frame.text = text


# 截圖裁切：原圖是 375 pt 寬、3 倍密度（1125 px）。(y0, y1) 以 pt 計，裁在卡片邊界上，輸出 750 px 寬
CROPS = {
    "10_首頁_我的資料": (0, 553), "11_藏零食玩法": (0, 745), "12_標記放開與零食": (0, 635),
    "13_分析結果_AI視角": (0, 557), "14_品質把關_太暗": (0, 556), "15_回憶冊_自動精華": (18, 695),
    "20_存摺_示範第20週_平常": (0, 537), "21_存摺_示範第32週_留意中": (0, 597), "22_存摺_示範第40週_持續偏離": (0, 687),
    "30_報告_示範第40週_摘要": (0, 640), "31_報告_示範第40週_第二節": (0, 432), "32_報告_示範第40週_第四節": (0, 392),
}
os.makedirs(IMG + "裁切", exist_ok=True)


def shot(slide, name, x, y, w):
    """放一張裁切後的手機截圖；回傳它在投影片上的高度（吋）"""
    a, b = CROPS[name]
    out = IMG + "裁切/" + name + ".png"
    im = Image.open(IMG + name + ".png").convert("RGB")
    im.crop((0, a * 3, im.width, b * 3)).resize((750, (b - a) * 2), Image.LANCZOS).save(out, optimize=True)
    h = w * (b - a) / 375
    p = slide.shapes.add_picture(out, Inches(x), Inches(y), Inches(w), Inches(h))
    p.line.color.rgb = rgb("5A3E2B"); p.line.width = Pt(0.75)
    return h


def table(slide, data, widths, x, y, row_h, head_h=0.36, size=9, hl_col=None, center_from=None):
    tbl = slide.shapes.add_table(len(data), len(widths), Inches(x), Inches(y), Inches(sum(widths)),
                                 Inches(head_h + row_h * (len(data) - 1))).table
    for j, w in enumerate(widths): tbl.columns[j].width = Inches(w)
    for i, row in enumerate(data):
        tbl.rows[i].height = Inches(head_h if i == 0 else row_h)
        for j, v in enumerate(row):
            c = tbl.cell(i, j); c.fill.solid()
            hl = hl_col is not None and j == hl_col
            if hl_col is None:
                c.fill.fore_color.rgb = rgb(RED if i == 0 else (GRAY if i % 2 == 0 else WHITE))
                col = WHITE if i == 0 else (RED if j == 0 else TXT)
                bold = i == 0 or j == 0
            else:
                c.fill.fore_color.rgb = rgb(RED if (hl and i == 0) else (PINK if hl else (GRAY if i == 0 else WHITE)))
                col = WHITE if (hl and i == 0) else (RED if hl else (TXT if j == 0 or i == 0 else MUTE))
                bold = i == 0 or j == 0 or hl
            c.margin_left = c.margin_right = Inches(0.07); c.margin_top = c.margin_bottom = Inches(0.03)
            c.vertical_anchor = MSO_ANCHOR.MIDDLE
            tf = c.text_frame; tf.word_wrap = True
            p = tf.paragraphs[0]
            if center_from is not None and j >= center_from: p.alignment = PP_ALIGN.CENTER
            r = p.add_run(); r.text = v
            set_font(r, size + 0.7 if i == 0 else size, col, bold)
    for a in ("firstRow", "bandRow"): tbl._tbl.tblPr.set(a, "0")
    return tbl


CR_BOWL = "Gisi-essen.webm（Priwo，Public domain）"
CR_DIM = "Kondo M 等 2015，PLOS ONE，doi:10.1371/journal.pone.0137072 的 S1 Movie（CC BY 4.0）"
CR_SRC = "皆取自 Wikimedia Commons，經剪輯、縮放與轉檔"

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
        "**問題**　8 歲以上的狗約 14% 疑似有認知退化，但只有 1.9% 被獸醫診斷。症狀常被當成「只是老了」",
    ]),
    ("方案與現況", [
        "**方案**　每週拍一支「藏零食」挑戰。影片在手機上分析、不上傳，並自動剪成精華短影音",
        "**AI**　只跟牠自己比：最近 3 次都超出牠的平常範圍才提醒，並整理成給獸醫的觀察報告。不做診斷",
        "**現況**　手機網頁原型可完整操作，已用 21 支公開影片實測；還沒在真實手機和熟齡犬貓身上驗證",
    ])]):
    x = 0.5 + i * 4.6
    box(s, x, 1.75, 4.4, 2.8, GRAY)
    txt(s, x + 0.25, 1.88, 3.9, 0.4, head, size=15, color=RED, bold=True)
    txt(s, x + 0.25, 2.33, 3.95, 2.2, items, size=12, color="LABEL", space=9, line=1.15)
caption(s, "數據：Salvin 等 2010，The Veterinary Journal（澳洲 497 隻 8–19 歲家犬；14% 為問卷判定的疑似個案）")
notes(s, "一句話：飼主為了好玩和回憶而拍，手機在後台把影片變成和牠自己相比的紀錄。現況要講清楚：原型能操作，但還沒在真實手機和熟齡犬貓身上驗證。")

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
s = new_slide("03", "解決方案設計與使用情境", "前台好玩，後台偵測：飼主為了回憶而拍，手機在後台記錄變化")
steps = [("每週挑戰", "固定玩「藏零食」，\n拍下牠找零食"), ("手機上分析", "影片不上傳；\n品質不夠就不計入"),
         ("回憶冊與精華", "每存 3 支，自動\n剪成直式短影音"), ("存摺與報告", "只跟牠自己比，\n持續偏離才提醒")]
for i, (h, d) in enumerate(steps):
    x = 0.5 + i * 2.33
    box(s, x, 1.72, 1.95, 0.9, PINK if i in (0, 2) else GRAY)
    txt(s, x + 0.1, 1.75, 1.8, 0.32, f"{i+1}  {h}", size=12, color=RED, bold=True)
    txt(s, x + 0.1, 2.05, 1.8, 0.55, d, size=9.8, color=TXT, line=1.05)
    if i < 3: arrow(s, x + 2.0, 2.07, 0.28, 0.2)
txt(s, 0.5, 2.75, 3.6, 0.3, "飼主看到的", size=12, bold=True)
txt(s, 0.5, 3.05, 3.6, 1.55, [
    "每週一個小挑戰、肉球集點、回憶冊、自動精華短影音",
    "拍壞了算「花絮」：照樣進回憶冊、照樣有點數，**不會被當成退步**",
    "首頁講的是「挑戰」和「回憶」，先讓不想面對變老的飼主願意拍",
], size=10.3, color="LABEL", bullet=True, space=4, line=1.08)
shot(s, "10_首頁_我的資料", 4.3, 2.75, 1.22)
shot(s, "13_分析結果_AI視角", 5.72, 2.75, 1.22)
txt(s, 7.15, 2.75, 2.35, 0.3, "手機算出的", size=12, bold=True)
txt(s, 7.15, 3.05, 2.35, 1.55, ["找到零食要幾秒", "先選了哪個杯子", "路線直接程度、途中停頓", "這支影片的品質實測值"],
    size=10.3, bullet=True, space=4, line=1.08)
caption(s, f"兩張皆為原型的實際畫面（我的資料；在電腦瀏覽器以手機尺寸執行）。右圖是真實分析結果，綠框與軌跡是偵測結果；測試影片是狗走向食盆，不是實際的藏零食挑戰：{CR_BOWL}，取自 Wikimedia Commons。",
        h=0.36)
notes(s, f"測試影片出處：{CR_BOWL}，{CR_SRC}。這支影片只用來展示分析流程，所以「先選的杯子」沒有數值。")

# ---------------- 03 方案 2 ----------------
s = new_slide("03", "解決方案設計與使用情境", "一個固定挑戰建立基準，三個加碼挑戰隨時可玩")
box(s, 0.5, 1.72, 7.3, 1.42, PINK)
circle_num(s, 0.68, 1.86, 0.38, "1", size=12)
txt(s, 1.15, 1.81, 3.4, 0.45, "每週固定｜藏零食挑戰", size=13.5, bold=True, anchor=MSO_ANCHOR.MIDDLE)
box(s, 5.95, 1.88, 1.65, 0.32, WHITE)
txt(s, 5.95, 1.88, 1.65, 0.32, "短期記憶", size=9.5, color=RED, bold=True, align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, margin=0)
txt(s, 0.7, 2.3, 6.95, 0.85, [
    "**怎麼做**　兩個杯子放前方約 1.5 公尺、左右相距 1.2 公尺；讓牠看著零食藏進其中一個，等 20 秒再放開",
    "**手機量**　找到零食時間、先選的杯子、路線直接程度、途中停頓",
    "**基準**　累積 8 支有效影片，建立牠自己的平常範圍；存摺趨勢只看這一項",
], size=9.8, color="LABEL", space=2.5, line=1.05)
extra = [
    ("繞路", "推理與解決問題", "零食放在障礙物後面，看牠會不會繞過去", "拿到零食時間、停頓、路線"),
    ("叫名字", "注意力與反應", "趁牠在做自己的事，叫一次名字", "多久開始朝你移動；只轉頭量不到，記成「無法判定」"),
    ("新玩具", "好奇心與探索", "放一個沒看過的玩具，不引導", "多久靠近、停留多久"),
]
for i, (n, ab, how, m) in enumerate(extra):
    x = 0.5 + i * 2.45
    box(s, x, 3.27, 2.3, 1.2, GRAY)
    txt(s, x + 0.13, 3.31, 1.4, 0.3, f"加碼｜{n}", size=11, bold=True)
    txt(s, x + 0.13, 3.31, 2.05, 0.3, ab, size=8.5, color=RED, bold=True, align=PP_ALIGN.RIGHT)
    txt(s, x + 0.13, 3.62, 2.07, 0.85, [f"**怎麼做**　{how}", f"**手機量**　{m}"], size=8.8, color="LABEL", space=2, line=1.03)
shot(s, "11_藏零食玩法", 8.05, 1.72, 1.45)
caption(s, "加碼挑戰會進回憶冊、報告與參與度，不算進趨勢。藏零食參考 Dog Aging Project「Treat Hide & Seek」（Hargrave 等，GeroScience）。等 20 秒的依據：公開資料中 12–14 歲犬能答對的最長延遲，中位數約 15 秒（Mondino 等 2023，n=16，僅供量級參考）。",
        y=4.52, x=0.5, w=7.3, h=0.36, size=8)
notes(s, "右圖為 App 的玩法說明頁（我的資料）。App 內文寫明：這是居家觀察，不是經過臨床驗證的測驗。「一週」從第一筆紀錄起每 7 天算；每週可請假一次。")

# ---------------- 03 方案 3 ----------------
s = new_slide("03", "解決方案設計與使用情境", "腦力存摺：只跟牠自己比，每個指標只有三種狀態")
labs = [("20_存摺_示範第20週_平常", "平常", "1FA07A"), ("21_存摺_示範第32週_留意中", "留意中", "C98A00"), ("22_存摺_示範第40週_持續偏離", "持續偏離", RED)]
for i, (n, lab, col) in enumerate(labs):
    x = 0.5 + i * 1.57
    txt(s, x, 1.7, 1.42, 0.28, lab, size=11, color=col, bold=True, align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, margin=0)
    shot(s, n, x, 2.0, 1.42)
rule = [("狀態", "條件", "畫面怎麼反應"),
        ("平常", "不屬於下面兩種", "只有這時才會說「平常」「穩定」"),
        ("留意中", "最新 1 次超出，或最近 4 次有 2 次超出", "中性標示，下次再看；不建議就醫"),
        ("持續偏離", "最近 3 次都超出牠自己的平常範圍", "提醒、建議帶報告看獸醫、照護計畫")]
table(s, rule, [0.85, 1.7, 1.7], 5.3, 1.75, 0.5, head_h=0.32, size=9)
txt(s, 5.3, 3.72, 4.2, 0.95, [
    "**平常範圍**＝前 8 支有效影片的中位數 ± 2 個穩健標準差",
    "拍壞或不想玩的那次不進趨勢，另外記在「參與度」",
    "過去每一段偏離都留成歷史；存摺、圖表、報告共用同一條規則",
], size=9.8, color="LABEL", bullet=True, space=3, line=1.06)
caption(s, "三張皆為示範資料（模擬的第 20、32、40 週，畫面上方有深色標示列），不是真實病例。新使用者從 0 筆開始，示範資料不會混進「我的資料」。",
        x=5.3, w=4.2, y=4.62, h=0.4, size=8)
notes(s, "示範資料的設定：找零食時間自 10/5 起連續 8 次超出平常範圍（基準中位數 3.3 秒，近 4 次平均 7.7 秒）。夜間踱步需要連接寵物攝影機，目前只有示範資料，真實功能尚未開放。")

# ---------------- 04 AI 1 ----------------
s = new_slide("04", "AI 應用方法", "影片在手機上變成數字，再和牠自己的平常範圍比")
cols = [
    ("使用的 AI 技術", ["物件偵測：COCO-SSD Lite（TensorFlow.js），在手機瀏覽器裡執行", "鏡頭固定時，用「畫面哪裡在動」補上偵測不到的影格", "穩健統計：中位數與 MAD 建立個體基準", "訊號處理：自相關估睡眠呼吸（準確度未驗證）"]),
    ("資料輸入與推論", ["挑戰影片：每秒取 5 格，追蹤毛孩位置", "飼主只標兩件事：放開的時間、零食的位置", "品質把關：太暗、晃動、常出鏡、沒移動、太短，都不計入", "有效影片的關鍵指標才進時間序列"]),
    ("產出的結果", ["找到時間、先選哪杯、路線、停頓", "牠自己的平常範圍與三種狀態", "每支影片的品質實測值", "給獸醫的觀察報告（固定規則彙整，可列印）"]),
]
for i, (h, its) in enumerate(cols):
    x = 0.5 + i * 3.05
    box(s, x, 1.72, 2.85, 2.25, PINK if i == 1 else GRAY)
    txt(s, x + 0.18, 1.8, 2.5, 0.35, h, size=13, color=RED, bold=True)
    txt(s, x + 0.18, 2.2, 2.55, 1.75, its, size=9.8, bullet=True, space=3, line=1.05)
    if i < 2: arrow(s, x + 2.88, 2.75, 0.15, 0.2)
box(s, 0.5, 4.08, 9.0, 0.48, RED)
txt(s, 0.7, 4.08, 8.6, 0.48, "原則：只跟牠自己比　｜　最近 3 次都超出才提醒　｜　每個結論都附數字　｜　不做診斷",
    size=11.5, color=WHITE, bold=True, anchor=MSO_ANCHOR.MIDDLE, align=PP_ALIGN.CENTER)
caption(s, "影片與結果只存在這台裝置，分析過程沒有對外連線（已獨立檢查）。原型沒有使用大型語言模型。")

# ---------------- 04 AI 2 ----------------
s = new_slide("04", "AI 應用方法", "六個模組：做到哪、驗到哪")
data = [
    ("模組", "輸入", "方法", "輸出", "現況"),
    ("A 影片行為分析", "挑戰影片＋飼主標記", "物件偵測＋動態補追蹤，每秒 5 格", "找到時間、先選哪杯、路線、停頓", "21 支公開影片實測"),
    ("B 品質把關", "每支影片", "亮度、晃動、入鏡比例、有沒有移動、長度", "有效，或花絮（不計入）", "17 支實測"),
    ("C 個體基準與提醒", "有效影片的關鍵指標", "前 8 支的中位數 ± 2 個穩健標準差；三種狀態", "平常／留意中／持續偏離", "規則已獨立比對"),
    ("D 腦力小聊聊", "飼主回答 13 題", "自編題目，分級門檻是示範值", "三級提醒，不是診斷", "待換已發表量表"),
    ("E 睡眠呼吸", "胸口區域的影片", "起伏訊號＋自相關找週期；訊號不清楚就不給數字", "每分鐘呼吸次數", "準確度未驗證"),
    ("F 觀察報告", "以上全部", "固定規則彙整，每條建議附數字", "給獸醫的報告、照護計畫", "以示範資料展示"),
]
table(s, data, [1.55, 1.5, 2.95, 1.75, 1.25], 0.5, 1.72, 0.415, head_h=0.34, size=9)
caption(s, "原型是純前端手機網頁，精華短影音也在裝置上剪（直式 540×960 MP4）。判定門檻是看著同一批 21 支影片調的，實測數字偏樂觀。")

# ---------------- 05 Demo 1 ----------------
s = new_slide("05", "Demo／Prototype 展示", "真實影片分析：標記 → 分析 → 品質把關 → 回憶冊")
demo = [("12_標記放開與零食", "1  標記放開時間與零食位置"), ("13_分析結果_AI視角", "2  結果：綠框是偵測到的毛孩"),
        ("14_品質把關_太暗", "3  太暗：不計入，存成花絮"), ("15_回憶冊_自動精華", "4  存滿 3 支自動剪精華")]
for i, (n, lab) in enumerate(demo):
    x = 0.5 + i * 2.3
    txt(s, x, 1.7, 2.1, 0.28, lab, size=10, color=RED, bold=True, anchor=MSO_ANCHOR.MIDDLE, margin=0)
    shot(s, n, x + 0.3, 2.0, 1.36)
caption(s, f"四張都是真實分析畫面（我的資料；Mac 的 Chrome、手機尺寸），不是示範資料；測試影片不是實際的藏零食挑戰。圖 1、2、4：{CR_BOWL}；圖 3：Kondo M 等 2015，PLOS ONE，doi:10.1371/journal.pone.0137072 S1 Movie（CC BY 4.0）。取自 Wikimedia Commons，經剪輯轉檔。",
        x=0.5, w=9.0, y=4.53, h=0.34, size=8)
notes(s, f"影片出處：圖 1、2、4 {CR_BOWL}；圖 3 {CR_DIM}。{CR_SRC}。圖 2 的 3.6 秒是這支測試影片的實際分析結果（Mac 上的 Chrome）；圖 3 是亮度 25、追蹤 17% 被判為太暗。Demo 影片連結待補。")

# ---------------- 05 Demo 2 ----------------
s = new_slide("05", "Demo／Prototype 展示", "給獸醫的觀察報告：每一條建議，都對得上一個看得到的數字")
shot(s, "30_報告_示範第40週_摘要", 0.5, 1.75, 1.6)
txt(s, 2.3, 1.7, 2.05, 0.26, "第二節｜量到的數字", size=9.5, color=RED, bold=True, margin=0, anchor=MSO_ANCHOR.MIDDLE)
shot(s, "31_報告_示範第40週_第二節", 2.3, 1.98, 2.05)
txt(s, 4.55, 1.7, 2.05, 0.26, "第四節｜建議評估方向", size=9.5, color=RED, bold=True, margin=0, anchor=MSO_ANCHOR.MIDDLE)
shot(s, "32_報告_示範第40週_第四節", 4.55, 1.98, 2.05)
box(s, 6.8, 1.75, 2.7, 2.75, GRAY)
txt(s, 6.95, 1.82, 2.4, 0.32, "報告怎麼寫", size=12.5, color=RED, bold=True)
txt(s, 6.95, 2.17, 2.45, 2.3, [
    "**第二節**依行為面向列出數字：基準 → 最近 4 次",
    "**第四節**只列「持續偏離」的項目，並寫出建議先排除的其他原因",
    "沒有持續偏離時，第四節不列建議，整頁語氣跟著改",
    "文末固定附「資料品質與限制」，註明不構成診斷",
], size=9.5, color="LABEL", bullet=True, space=4, line=1.06)
caption(s, "畫面為示範資料（模擬的第 40 週，上方有標示），不是真實病例。問卷是自編題目、門檻為示範值；睡眠呼吸準確度尚未驗證；「給獸醫 QR」目前是示意畫面。",
        y=4.62, h=0.4, size=8)
notes(s, "同一份報告可列印或存成 PDF。第四節的每一列（例如「夜間踱步增加：自 10/19 起連續 7 次超出平常範圍」）都能在第二節找到對應的數字。問卷只有最高一級才會進第四節。")

# ---------------- 06 獨特 ----------------
s = new_slide("06", "獨特性、可行性與預期效益", "同時做到「飼主願意持續拍」與「獸醫拿得到數字」")
data = [("", "線上量表", "寵物健康 App", "AI 寵物攝影機", "寵物短影音", "腦力存摺"),
        ("飼主會主動使用", "—", "—", "部分", "✓", "✓"),
        ("固定做法的居家挑戰", "一次性", "—", "—", "—", "✓ 每週"),
        ("和牠自己比的長期追蹤", "—", "部分", "部分", "—", "✓"),
        ("給獸醫的報告", "—", "—", "—", "—", "✓")]
table(s, data, [2.1, 1.25, 1.35, 1.45, 1.3, 1.55], 0.5, 1.72, 0.4, head_h=0.4, size=10, hl_col=5, center_from=1)
inn = [("把觀察包裝成每週挑戰", "飼主為了回憶和集點而拍，紀錄自然累積"),
       ("先把關，再計入", "每支影片實測亮度、晃動、入鏡，不合格只當花絮"),
       ("同時服務飼主與獸醫", "前台是回憶冊和短影音，後台是附數字的行為紀錄")]
for i, (h, d) in enumerate(inn):
    x = 0.5 + i * 3.05
    box(s, x, 3.85, 2.85, 0.85, GRAY)
    txt(s, x + 0.15, 3.89, 2.6, 0.33, h, size=11, color=RED, bold=True)
    txt(s, x + 0.15, 4.2, 2.6, 0.45, d, size=9.5, color=MUTE, line=1.05)
notes(s, "比較表是類別層級的整理，不是針對特定產品的實測。腦力存摺一欄描述的是原型已有的功能，尚未有真實使用者資料。")

# ---------------- 06 可行 ----------------
s = new_slide("06", "獨特性、可行性與預期效益", "量到什麼、驗過什麼、還沒驗什麼")
colsv = [
    ("已量到｜21 支公開影片", PINK, [
        "品質把關 17 支：9 支有效；8 支排除（4 鏡頭在動、2 太暗、2 常不在畫面）",
        "起步時間：8 支裡 7 支誤差在 0.6 秒內（中位數 0.3 秒）",
        "到達時間：8 支裡 5 支誤差在 0.6 秒內",
        "精華短影音：3 支影片約 15 秒剪出 13 秒直式 MP4",
    ]),
    ("已獨立檢查｜9 輪把關", GRAY, [
        "12/10–12 共 9 輪，每輪由不採信開發進度的檢查者從頭驗，修掉約 90 個問題",
        "兩種資料互不影響；提醒規則和另一套獨立實作比對",
        "分析全程沒有對外連線",
        "壞資料與儲存失敗的處理、列印",
    ]),
    ("還沒驗證", GRAY, [
        "真實手機：相機拍攝、iOS Safari、分享",
        "熟齡犬貓實際做挑戰；指標和認知功能的關聯",
        "睡眠呼吸的準確度（沒有對照資料）",
        "門檻是用同一批 21 支影片調的，上面的數字偏樂觀",
        "問卷是自編題目，門檻為示範值",
    ]),
]
for i, (h, fillc, its) in enumerate(colsv):
    x = 0.5 + i * 3.05
    box(s, x, 1.72, 2.85, 2.2, fillc)
    txt(s, x + 0.16, 1.78, 2.6, 0.33, h, size=12, color=RED, bold=True)
    txt(s, x + 0.16, 2.13, 2.58, 1.8, its, size=9.2, bullet=True, space=2.5, line=1.04)
box(s, 0.5, 4.03, 9.0, 0.6, PINK)
txt(s, 0.65, 4.03, 1.1, 0.6, "預期效益", size=12, color=RED, bold=True, anchor=MSO_ANCHOR.MIDDLE)
ben = [("飼主", "早一點注意到變化，看診時有紀錄可帶"), ("獸醫", "拿到有日期、有數字的居家行為紀錄"), ("法國皇家", "熟齡照護與獸醫通路的切入點")]
for i, (h, d) in enumerate(ben):
    x = 1.8 + i * 2.6
    txt(s, x, 4.05, 2.5, 0.56, [(h, {"bold": True, "size": 10.5}), (d, {"size": 9, "color": MUTE})], space=1, line=1.03, anchor=MSO_ANCHOR.MIDDLE)
caption(s, "實測環境：Mac 上的 Chrome，每秒取 5 格；人工逐格標註對照，標註本身約有 0.5 秒誤差。預期效益是目標，尚無使用者資料。")
notes(s, "到達時間失敗的 3 支：兩支繞路影片的終點是畫面邊緣，一支的目標在牆上的架子、狗碰不到。被排除的 8 支都是該排除的（兩支真的太暗，六支是手持跟拍）。睡眠呼吸：4 支裡只有 1 支給出數字，而且沒有人工計數可對照，所以不談準確度。")

# ---------------- 07 後續 ----------------
s = new_slide("07", "後續發展潛力", "從原型到服務：先在真實手機和熟齡毛孩身上驗證")
ms = [("已完成", "原型", "挑戰、手機端分析、品質把關、存摺、回憶冊與精華、問卷、觀察報告"),
      ("2027 年 1–2 月", "驗證", "真實手機實測；自拍挑戰影片；固定鏡頭的睡眠影片對照人工計數；請獸醫看報告"),
      ("2027/2/17", "Demo Day", "現場示範完整流程"),
      ("之後", "擴充", "寵物專用偵測模型、姿勢模型、攝影機串接、改用已發表的量表")]
line = s.shapes.add_connector(1, Inches(0.8), Inches(2.0), Inches(9.2), Inches(2.0))
line.line.color.rgb = rgb("E6B3B9"); line.line.width = Pt(2)
for i, (when, h, d) in enumerate(ms):
    x = 0.5 + i * 2.3
    circle_num(s, x + 0.2, 1.84, 0.32, str(i + 1), fill=RED if i == 0 else WHITE, color=WHITE if i == 0 else RED, size=10)
    if i: s.shapes[-1].line.color.rgb = rgb(RED)
    txt(s, x, 2.25, 2.15, 0.3, when, size=9.5, color=MUTE)
    txt(s, x, 2.5, 2.15, 0.33, h, size=12.5, bold=True)
    txt(s, x, 2.83, 2.1, 0.65, d, size=9.3, color=TXT, line=1.05)
box(s, 0.5, 3.52, 4.4, 0.88, GRAY)
txt(s, 0.68, 3.55, 4.1, 0.83, [("想找的合作對象（都還沒洽談）", {"bold": True, "color": RED, "size": 11.5}),
                             "動物醫院（驗證與報告回流）、收容所（肉球捐飼料）、寵物攝影機品牌（夜間紀錄）。App 裡這三項都標示為示範功能"],
    size=9.5, space=3, line=1.05)
box(s, 5.1, 3.52, 4.4, 0.88, GRAY)
txt(s, 5.28, 3.55, 4.1, 0.83, [("商業模式（規劃）", {"bold": True, "color": RED, "size": 11.5}),
                             "挑戰、回憶冊、精華短影音、基本趨勢免費；完整觀察報告、多隻毛孩、家人共編採訂閱制"],
    size=9.5, space=3, line=1.05)
txt(s, 1.7, 4.5, 7.8, 0.4, "在牠忘記你之前，先記住牠的每一天", size=15, color=RED, bold=True, anchor=MSO_ANCHOR.MIDDLE, align=PP_ALIGN.RIGHT)

# ---------------- 08 團隊 ----------------
s = new_slide("08", "團隊與補充資料", "本頁不計入簡報頁數限制")
box(s, 0.5, 1.72, 3.4, 2.95, GRAY)
txt(s, 0.68, 1.8, 3.1, 0.35, "團隊與作品基礎", size=13, color=RED, bold=True)
txt(s, 0.68, 2.2, 3.1, 2.4, ["**團隊名稱**　（待填）", "**成員與分工**　（待填）",
                            "**既有基礎**　產品企劃與訂閱制服務經驗",
                            "**本次新增**　手機網頁原型：手機端影片分析、品質把關、個體基準、回憶冊與精華短影音、觀察報告",
                            "**原型**　純 HTML／JavaScript，無伺服器；資料只存在使用者的裝置上"],
    size=10, color="LABEL", space=5)
box(s, 4.1, 1.72, 5.4, 2.95, GRAY)
txt(s, 4.28, 1.8, 5.1, 0.35, "參考資料", size=13, color=RED, bold=True)
txt(s, 4.28, 2.15, 5.1, 2.5, [
    "Salvin et al. 2010. Vet J 184:277–281（診斷不足 14% vs 1.9%）",
    "Dog Aging Project. Sci Rep 2022（盛行率隨年齡）",
    "Hargrave et al. GeroScience（在家藏零食測驗，6,753 隻）",
    "Taylor et al. 2024. Vet Rec 194:e3266（照顧者負擔 16%）",
    "Mondino et al. 2023. Front Vet Sci 10:1150590；Packer et al. 2018. PLoS ONE 13(2):e0192182（公開資料 CC BY 4.0，重新計算同年齡參考值）",
    "法國皇家 2026 獸醫研討會（19,012 位飼主調查）；農業部 114 年家犬貓調查",
    "模型與工具：TensorFlow.js、COCO-SSD（Apache-2.0）",
    f"測試影片：Wikimedia Commons 21 支（公有領域、CC0、CC BY、CC BY-SA）。本簡報截圖使用 {CR_BOWL}，以及 {CR_DIM}",
], size=8.6, bullet=True, space=2.5, line=1.04)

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
