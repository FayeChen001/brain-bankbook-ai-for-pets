#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
腦力存摺 — 開源資料年齡常模分析
執行方式（建議加 -I，避免從資料夾載入任何非預期程式碼）:
    python3 -I analyze.py
需要: pandas, numpy, scipy, openpyxl
輸入: 本資料夾下各子資料夾的原始檔（只用 pandas 讀取，不執行其中任何內容）
輸出:
    ../app/data/norms.json      機器可讀的年齡參考表
    ./analysis_tables.json      產生 分析結果.md 用的完整數字（含迴歸）
所有數字皆由下載的真實資料計算，沒有任何模擬值。
"""
import json
import os
import numpy as np
import pandas as pd
from scipy import stats

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_NORMS = os.path.join(HERE, "..", "app", "data", "norms.json")
OUT_TABLES = os.path.join(HERE, "analysis_tables.json")


def r(x, nd=3):
    if x is None or (isinstance(x, float) and (np.isnan(x) or np.isinf(x))):
        return None
    return round(float(x), nd)


def band_stats(df, age_col, val_col, bands, extra=None):
    """bands: list of (age_min, age_max) 半開區間 [min, max)；max=None 表示無上限"""
    rows = []
    for lo, hi in bands:
        m = df[age_col] >= lo
        if hi is not None:
            m &= df[age_col] < hi
        v = df.loc[m, val_col].dropna().astype(float)
        if len(v) == 0:
            continue
        row = {
            "age_min": lo, "age_max": hi, "n": int(len(v)),
            "mean": r(v.mean()), "sd": r(v.std(ddof=1)) if len(v) > 1 else None,
            "p10": r(v.quantile(.10)), "p25": r(v.quantile(.25)), "p50": r(v.quantile(.50)),
            "p75": r(v.quantile(.75)), "p90": r(v.quantile(.90)),
        }
        if extra:
            row.update(extra(v))
        if len(v) < 10:
            row["small_n_warning"] = True
        rows.append(row)
    return rows


def regress(df, age_col, val_col):
    d = df[[age_col, val_col]].dropna().astype(float)
    x, y = d[age_col].values, d[val_col].values
    lr = stats.linregress(x, y)
    rho, p_rho = stats.spearmanr(x, y)
    # 二次項（年齡置中）
    xc = x - x.mean()
    X = np.column_stack([np.ones_like(xc), xc, xc ** 2])
    beta, res, *_ = np.linalg.lstsq(X, y, rcond=None)
    yhat = X @ beta
    ss_res = ((y - yhat) ** 2).sum()
    ss_tot = ((y - y.mean()) ** 2).sum()
    return {
        "n": int(len(d)), "age_range": [r(x.min(), 2), r(x.max(), 2)],
        "slope_per_year": r(lr.slope, 4), "intercept": r(lr.intercept, 3),
        "slope_95ci": [r(lr.slope - 1.96 * lr.stderr, 4), r(lr.slope + 1.96 * lr.stderr, 4)],
        "pearson_r": r(lr.rvalue), "r2": r(lr.rvalue ** 2), "p_value": float(f"{lr.pvalue:.3g}"),
        "spearman_rho": r(rho), "spearman_p": float(f"{p_rho:.3g}"),
        "quadratic_r2": r(1 - ss_res / ss_tot),
    }


tables = {}
measures = []
sources = {}

# ---------------------------------------------------------------------------
# 1) Packer et al. 2018 PLoS ONE — CCDR 問卷（n=4,051；對照組 3,765）
# ---------------------------------------------------------------------------
p = pd.read_excel(os.path.join(HERE, "packer2018-epilepsy-ccdr", "S1_Dataset.xlsx"))
ctrl = p[p["EPILEPSY"] == "Control"].copy()
BANDS_P = [(3, 6), (6, 9), (9, 12), (12, 15), (15, None)]
sources["packer2018"] = {
    "citation": "Packer RMA, McGreevy PD, Salvin HE, Valenzuela MJ, Chaplin CM, Volk HA (2018). "
                "Cognitive dysfunction in naturally occurring canine idiopathic epilepsy. PLoS ONE 13(2): e0192182.",
    "url": "https://doi.org/10.1371/journal.pone.0192182",
    "data_url": "https://doi.org/10.1371/journal.pone.0192182.s001",
    "license": "CC BY 4.0",
    "n_used": int(len(ctrl)),
    "note": "只使用非癲癇對照組（EPILEPSY == 'Control'）；線上飼主問卷，3 歲以上。"
            "CCDR 量表本身非開放授權，此處僅使用公開資料集裡的分數與作答分佈。",
}


def ccdr_extra(v):
    return {"p95": r(v.quantile(.95)), "p99": r(v.quantile(.99)),
            "pct_ge_40": r((v >= 40).mean() * 100, 2), "pct_ge_50": r((v >= 50).mean() * 100, 2)}


b = band_stats(ctrl, "AGEYEARS", "CCDRScore", BANDS_P, ccdr_extra)
reg = regress(ctrl, "AGEYEARS", "CCDRScore")
# 分段斜率：10 歲前後
seg = {}
for name, m in (("lt10", ctrl.AGEYEARS < 10), ("ge10", ctrl.AGEYEARS >= 10)):
    lr = stats.linregress(ctrl.loc[m, "AGEYEARS"], ctrl.loc[m, "CCDRScore"])
    seg[name] = {"n": int(m.sum()), "slope_per_year": r(lr.slope, 4), "p_value": float(f"{lr.pvalue:.3g}")}
reg["piecewise"] = seg
tables["packer_ccdr_controls"] = {"bands": b, "regression": reg}
measures.append({
    "key": "ccdr_total", "label_zh": "CCDR 認知障礙量表總分（飼主問卷）", "unit": "分 (16–80)",
    "higher_is_better": False, "source": "packer2018", "bands": b, "regression": reg,
    "note_zh": "全部答「從不／沒變」時為 34 分；≥50 為原量表的 CCD 切點。分佈高度集中在 34 分，請以 p90/p95 與 ≥50 比例解讀。",
})

# 單題：出現頻率（每月一次以上 / 每週一次以上）
FREQ = {"Never": 1, "Once a month": 2, "Once a week": 3, "Once a day": 4, "More than once a day": 5}
FOOD = {"Never": 1, "1-30% of the times": 2, "31-60% of the times": 3, "61-99% of the times": 4, "Always": 5}
items = [
    ("PACECIRCLEWANDER", "pacing_any", "無目的踱步／繞圈／遊走：曾出現（每月≥1 次）", FREQ, 2),
    ("PACECIRCLEWANDER", "pacing_weekly", "無目的踱步／繞圈／遊走：每週≥1 次", FREQ, 3),
    ("STAREBLANKLY", "staring_weekly", "對牆或地板發呆：每週≥1 次", FREQ, 3),
    ("STUCKBEHINDOBJECTS", "stuck_any", "卡在物體後面繞不出來：曾出現（每月≥1 次）", FREQ, 2),
    ("NOTRECOGNISE", "not_recognise_any", "認不出熟人或熟悉的動物：曾出現（每月≥1 次）", FREQ, 2),
    ("WALKINTOWALLS", "walk_into_walls_any", "撞到牆或門：曾出現（每月≥1 次）", FREQ, 2),
    ("FINDINGFOOD", "food_finding_difficulty_any", "找不到掉在地上的食物：曾出現", FOOD, 2),
]
for col, key, label, mp, thr in items:
    ctrl[key] = (ctrl[col].map(mp) >= thr).astype(float) * 100
    bb = []
    for lo, hi in BANDS_P:
        m = ctrl.AGEYEARS >= lo
        if hi is not None:
            m &= ctrl.AGEYEARS < hi
        v = ctrl.loc[m, key]
        k = int((v > 0).sum()); n = int(len(v))
        # Wilson 95% CI
        if n:
            ph = k / n; z = 1.96
            den = 1 + z * z / n
            c = (ph + z * z / (2 * n)) / den
            h = z * np.sqrt(ph * (1 - ph) / n + z * z / (4 * n * n)) / den
            bb.append({"age_min": lo, "age_max": hi, "n": n, "count": k, "mean": r(ph * 100, 2),
                       "ci95": [r((c - h) * 100, 2), r((c + h) * 100, 2)],
                       "sd": None, "p10": None, "p25": None, "p50": None, "p75": None, "p90": None})
    tables["packer_item_" + key] = {"label": label, "bands": bb}
    measures.append({"key": "ccdr_item_" + key, "label_zh": label, "unit": "% 的狗（盛行率）",
                     "higher_is_better": False, "source": "packer2018", "kind": "prevalence", "bands": bb})

# 敏感度分析：把癲癇組也放進來的全樣本
tables["packer_ccdr_all"] = {"bands": band_stats(p, "AGEYEARS", "CCDRScore", BANDS_P, ccdr_extra),
                             "regression": regress(p, "AGEYEARS", "CCDRScore")}

# ---------------------------------------------------------------------------
# 2) Lugosi, Dobos & Pongrácz 2026 Front Vet Sci — CCDR（n=858，7 歲以上）
# ---------------------------------------------------------------------------
h = pd.read_excel(os.path.join(HERE, "fvets2026-hardworking-dogs", "Table_1.xlsx"), sheet_name="Raw data")
BANDS_H = [(7, 9), (9, 12), (12, 15), (15, None)]
sources["lugosi2026"] = {
    "citation": "Lugosi CA, Dobos P, Pongrácz P (2026). Hard-working or hardly working dogs stay young longer? "
                "Lifetime sports engagement, joint activity with the owner and breed type are associated with the "
                "severity of canine cognitive decline. Frontiers in Veterinary Science 13. doi:10.3389/fvets.2026.1833531",
    "url": "https://doi.org/10.3389/fvets.2026.1833531",
    "data_url": "https://doi.org/10.3389/fvets.2026.1833531.s002",
    "license": "CC BY 4.0",
    "n_used": int(len(h)),
    "note": "線上飼主問卷（匈牙利 551、美國 226 等），7 歲以上；便利取樣，運動／工作犬比例偏高。",
}
bh = band_stats(h, "Dog_age", "CCD Score", BANDS_H, ccdr_extra)
regh = regress(h, "Dog_age", "CCD Score")
tables["lugosi_ccdr"] = {"bands": bh, "regression": regh}
measures.append({
    "key": "ccdr_total_replication", "label_zh": "CCDR 總分（第二個獨立樣本，7 歲以上）", "unit": "分 (16–80)",
    "higher_is_better": False, "source": "lugosi2026", "bands": bh, "regression": regh,
})
h["aimless_any"] = (h["aimless_freq"] >= 2).astype(float) * 100
tables["lugosi_aimless_any"] = {"bands": [
    {"age_min": lo, "age_max": hi,
     "n": int(((h.Dog_age >= lo) & ((h.Dog_age < hi) if hi else True)).sum()),
     "mean": r(h.loc[(h.Dog_age >= lo) & ((h.Dog_age < hi) if hi else True), "aimless_any"].mean(), 2)}
    for lo, hi in BANDS_H]}

# ---------------------------------------------------------------------------
# 3) Mondino et al. 2023 Front Vet Sci — 步行速度 + 認知測驗（n=95；老犬 49 有認知測驗）
# ---------------------------------------------------------------------------
m = pd.read_excel(os.path.join(HERE, "mondino2023-gait-speed", "Table_1.xlsx"))
sources["mondino2023"] = {
    "citation": "Mondino A, Khan M, Case B, Fefer G, Panek WK, Gruen ME, Olby NJ (2023). Winning the race with aging: "
                "age-related changes in gait speed and its association with cognitive performance in dogs. "
                "Frontiers in Veterinary Science 10:1150590.",
    "url": "https://doi.org/10.3389/fvets.2023.1150590",
    "data_url": "https://doi.org/10.3389/fvets.2023.1150590.s001",
    "license": "CC BY 4.0",
    "n_used": int(len(m)),
    "note": "北卡州立大學實驗室實測（非飼主自測）。成犬 46 隻只有步速；老犬 49 隻有步速＋CADES＋認知測驗。樣本小。",
}
BANDS_M_ALL = [(1, 3), (3, 6), (6, 9), (9, 12), (12, 15), (15, None)]
BANDS_M_SEN = [(9, 12), (12, 14), (14, None)]
sen = m[m["Adult/Senior"] == "Senior"].copy()
tables["mondino_senior_age"] = {"min": r(sen["Age years"].min(), 2), "max": r(sen["Age years"].max(), 2), "n": int(len(sen))}
spec = [
    ("GS off leash", "gait_speed_off_leash", "5 公尺步行速度（不牽繩、零食誘導）", "m/s", True, m, BANDS_M_ALL),
    ("GS on leash", "gait_speed_on_leash", "5 公尺步行速度（牽繩）", "m/s", True, m, BANDS_M_ALL),
    ("memory_threshold", "memory_delay_threshold", "延遲記憶門檻：兩處藏零食仍能答對的最長延遲", "秒 (0–120)", True, sen, BANDS_M_SEN),
    ("correct_detour", "detour_correct", "繞道（圓筒反向）作業正確率", "%", True, sen, BANDS_M_SEN),
    ("correct_ic", "inhibitory_control_correct", "抑制控制（透明圓筒）作業正確率", "%", True, sen, BANDS_M_SEN),
    ("Eye gaze", "sustained_gaze", "持續注視時間", "秒 (0–60)", True, sen, BANDS_M_SEN),
    ("Cades total", "cades_total", "CADES 失智量表總分（飼主問卷）", "分 (0–95)", False, sen, BANDS_M_SEN),
]
for col, key, label, unit, hib, df, bands in spec:
    bb = band_stats(df, "Age years", col, bands)
    rg = regress(df, "Age years", col)
    rg_fl = regress(df, "Fractional lifespan", col)
    rg["vs_fractional_lifespan"] = {"pearson_r": rg_fl["pearson_r"], "spearman_rho": rg_fl["spearman_rho"],
                                    "p_value": rg_fl["p_value"]}
    tables["mondino_" + key] = {"label": label, "bands": bb, "regression": rg}
    measures.append({"key": key, "label_zh": label, "unit": unit, "higher_is_better": hib,
                     "source": "mondino2023", "bands": bb, "regression": rg,
                     "note_zh": "實驗室實測、樣本小（每個年齡帶 n 很少），只能當作量級參考，不能當診斷常模。"})

# ---------------------------------------------------------------------------
# 4) Chapagain et al. 2018 Front Psychol — 觸控螢幕辨別學習（6 歲以上寵物犬）
# ---------------------------------------------------------------------------
c2 = pd.read_csv(os.path.join(HERE, "chapagain2018-discrimination", "Data_Sheet_2.csv"), sep=None, engine="python")
c2["age_years"] = c2["age"] / 12.0
sources["chapagain2018"] = {
    "citation": "Chapagain D, Virányi Z, Huber L, Serra J, Schoesswender J, Range F (2018). Effect of Age and Dietary "
                "Intervention on Discrimination Learning in Pet Dogs. Frontiers in Psychology 9:2217.",
    "url": "https://doi.org/10.3389/fpsyg.2018.02217",
    "license": "CC BY 4.0", "n_used": int(len(c2)),
    "note": "維也納 Clever Dog Lab 觸控螢幕作業；Data_Sheet_2（基線）。作者姓名依文章頁面，未逐一核對。",
}
tables["chapagain_error_rate"] = {
    "bands": band_stats(c2, "age_years", "rate_incorrect", [(6, 9), (9, 12), (12, None)]),
    "regression": regress(c2, "age_years", "rate_incorrect"),
    "sessions_regression": regress(c2, "age_years", "sessions_finished"),
}

# ---------------------------------------------------------------------------
# 5) Stewart et al. 2015 PLoS ONE — Dognition（n=522；資料無年齡欄位）
# ---------------------------------------------------------------------------
s = pd.read_csv(os.path.join(HERE, "stewart2015-dognition", "S1_Dataset_Stewart_et_al_data.csv"))
sources["stewart2015"] = {
    "citation": "Stewart L, MacLean EL, Ivy D, Woods V, Cohen E, Rodriguez K, McIntyre M, Mukherjee S, Call J, "
                "Kaminski J, Miklósi Á, Wrangham RW, Hare B (2015). Citizen Science as a New Tool in Dog Cognition "
                "Research. PLoS ONE 10(9): e0135176.",
    "url": "https://doi.org/10.1371/journal.pone.0135176",
    "license": "CC BY 4.0", "n_used": int(len(s)),
    "note": "飼主在家自測（Dognition）。公開資料沒有年齡欄位，只能提供全年齡混合的分佈。",
}
unbanded = []
# 只取 DelaySum（延遲記憶 4 次嘗試的答對次數）。MVPsum / MVSsum 的計分方向未能從補充文件完全確認，故不納入。
for col, key, label, mx in [("DelaySum", "dognition_delayed_memory", "延遲記憶（兩個杯子、延遲後選擇）：4 次嘗試答對次數", 4)]:
    v = s[col].astype(float)
    dist = {str(int(k)): r(x * 100, 1) for k, x in v.value_counts(normalize=True).sort_index().items()}
    row = {"key": key, "label_zh": label, "unit": f"次 (0–{mx})", "higher_is_better": True, "source": "stewart2015",
           "age_available": False, "n": int(len(v)), "mean": r(v.mean()), "sd": r(v.std(ddof=1)),
           "p10": r(v.quantile(.1)), "p25": r(v.quantile(.25)), "p50": r(v.quantile(.5)),
           "p75": r(v.quantile(.75)), "p90": r(v.quantile(.9)), "pct_distribution": dist}
    unbanded.append(row)
tables["stewart_unbanded"] = unbanded

# ---------------------------------------------------------------------------
# 輸出
# ---------------------------------------------------------------------------
norms = {
    "schema_version": 1,
    "generated": "2026-12-09",
    "generated_by": "開源資料/analyze.py",
    "disclaimer_zh": "以下數字全部由公開授權（CC BY 4.0）的研究原始資料計算而得，僅供參考比較，不是診斷標準。"
                     "各研究的作業流程與本 App 的每週小任務並不相同，樣本也非台灣族群。",
    "source": sources,
    "measures": measures,
    "unbanded_reference": unbanded,
}
os.makedirs(os.path.dirname(OUT_NORMS), exist_ok=True)
with open(OUT_NORMS, "w", encoding="utf-8") as f:
    json.dump(norms, f, ensure_ascii=False, indent=2)
with open(OUT_TABLES, "w", encoding="utf-8") as f:
    json.dump(tables, f, ensure_ascii=False, indent=2)
print("wrote", os.path.normpath(OUT_NORMS))
print("wrote", OUT_TABLES)
