#!/usr/bin/env python3
"""Update Slide 10 of docs/files/올팍주차플랜_발표자료.pptx from field-validation JSON snapshots.
Works on both Windows and Linux (GitHub Actions ubuntu-latest) without overwriting Slide 1 cover.
"""
import json
import re
from pathlib import Path
import pptx
from pptx.dml.color import RGBColor
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml import parse_xml
from pptx.oxml.ns import qn
from pptx.util import Inches, Pt

ROOT = Path(__file__).resolve().parent.parent
PPT_PATH = ROOT / "docs" / "files" / "올팍주차플랜_발표자료.pptx"
DATA_DIR = ROOT / "frontend" / "public" / "data"

FONT_BOLD = "G마켓 산스 Bold"
FONT_MED = "G마켓 산스 Medium"

NAVY = RGBColor(0x18, 0x31, 0x3C)
INK = RGBColor(0x17, 0x17, 0x17)
MUTED = RGBColor(0x47, 0x55, 0x69)
CORAL = RGBColor(0xC7, 0x5C, 0x42)
TEAL = RGBColor(0x0F, 0x76, 0x6E)
BLUE = RGBColor(0x1D, 0x4E, 0xD8)
DAY_BG = RGBColor(0xFA, 0xF7, 0xF5)
EXIT_BG_1 = RGBColor(0xEF, 0xF6, 0xFF)
EXIT_BG_2 = RGBColor(0xE5, 0xEF, 0xFC)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
FOOTNOTE_NAME = "field_validation_footnote"


def remove_shape(shape):
    el = shape._element
    el.getparent().remove(el)


def set_cell_border(cell, color_hex="CBD5E1", width_emu="9525", top_color_hex=None, top_width_emu=None):
    tcPr = cell._tc.get_or_add_tcPr()
    for tag in ("a:lnL", "a:lnR", "a:lnT", "a:lnB"):
        existing = tcPr.find(qn(tag))
        if existing is not None:
            tcPr.remove(existing)
        c_hex = top_color_hex if (tag == "a:lnT" and top_color_hex) else color_hex
        w_emu = top_width_emu if (tag == "a:lnT" and top_width_emu) else width_emu
        ln = parse_xml(
            f'<{tag} xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" w="{w_emu}" cap="flat" cmpd="sng" algn="ctr">'
            f'<a:solidFill><a:srgbClr val="{c_hex}"/></a:solidFill>'
            f'</{tag}>'
        )
        tcPr.append(ln)


def style_table_cell(
    cell,
    text,
    font_name,
    size_pt,
    bold,
    color_rgb,
    bg_rgb,
    align=PP_ALIGN.LEFT,
    pad_v=0.012,
    top_divider=False,
):
    cell.fill.solid()
    cell.fill.fore_color.rgb = bg_rgb
    cell.vertical_anchor = MSO_ANCHOR.MIDDLE
    cell.margin_left = Inches(0.05)
    cell.margin_right = Inches(0.05)
    cell.margin_top = Inches(pad_v)
    cell.margin_bottom = Inches(pad_v)
    set_cell_border(
        cell,
        top_color_hex="475569" if top_divider else None,
        top_width_emu="19050" if top_divider else None,
    )
    tf = cell.text_frame
    tf.clear()
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.alignment = align
    r = p.add_run()
    r.text = text
    r.font.name = font_name
    r.font.size = Pt(size_pt)
    r.font.bold = bold
    r.font.color.rgb = color_rgb


def set_textbox_lines(shape, lines, align=PP_ALIGN.LEFT):
    tf = shape.text_frame
    tf.clear()
    tf.word_wrap = True
    for i, (text, fname, size_pt, bold, color, space_after) in enumerate(lines):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        p.space_after = Pt(space_after)
        run = p.add_run()
        run.text = text
        run.font.name = fname
        run.font.size = Pt(size_pt)
        run.font.bold = bold
        if color is not None:
            run.font.color.rgb = color


def fmt_live(row):
    if row is None:
        return "-"
    if row["liveAvgCars"] > 2200:
        return f"{row['liveAvgCars']:,}대 (기준 면수 초과)"
    return f"{row['liveAvgCars']:,}대 ({row['liveRatioPct']}%)"


def fmt_live_compact(row):
    if row is None:
        return "-"
    if row["liveAvgCars"] > 2200:
        return f"{row['liveAvgCars']:,}대 (초과)"
    return f"{row['liveAvgCars']:,}대 ({row['liveRatioPct']}%)"


def fmt_samples(n):
    return f"{n}건*" if n <= 6 else f"{n}건"


def main():
    p28 = DATA_DIR / "field-validation-2026-11-28.json"
    p29 = DATA_DIR / "field-validation-2026-11-29.json"
    if not p28.exists():
        p28 = DATA_DIR / "field-validation.json"
    d28 = json.loads(p28.read_text(encoding="utf-8"))
    d29 = json.loads(p29.read_text(encoding="utf-8")) if p29.exists() else None

    prs = pptx.Presentation(str(PPT_PATH))
    s10 = prs.slides[9]

    for sh in [sh for sh in s10.shapes if sh.has_table or sh.name == FOOTNOTE_NAME]:
        remove_shape(sh)

    if d29 and len(d29.get("rows", [])) >= 1:
        total_2d = d28["totalSamples"] + d29["totalSamples"]
        s10.shapes[22].top = Inches(3.70)
        s10.shapes[22].width = Inches(5.95)
        s10.shapes[22].height = Inches(0.30)
        set_textbox_lines(
            s10.shapes[22],
            [(f"실제 공연일(11-28·29) 예측 추세 대조 · 전체 {total_2d}건", FONT_BOLD, 12.6, True, NAVY, 0)],
        )
        m28 = {r["hour"]: r for r in d28["rows"]}
        m29 = {r["hour"]: r for r in d29["rows"]}
        latest29 = d29["latestSample"]
        peak29 = d29["peakSample"]
        occ29_peak = "기준 면수 초과" if peak29["liveCars"] > 2200 else f"{peak29['liveRatioPct']}%"
        occ29_latest = "기준 면수 초과" if latest29["liveCars"] > 2200 else f"{latest29['liveRatioPct']}%"

        b1 = f"• 11-28(전체 {d28['totalSamples']}건): 10~12시·출차 구간 2,200면 실측 > 2,800면 예측(출차 속도 한계 → 13장)"
        b2 = f"• 11-29(전체 {d29['totalSamples']}건): 최고 {peak29['time']} {peak29['liveCars']:,}대({occ29_peak}) · 최신 {latest29['time']} {latest29['liveCars']:,}대({occ29_latest})"
        s10.shapes[23].top = Inches(4.01)
        s10.shapes[23].width = Inches(5.95)
        s10.shapes[23].height = Inches(0.46)
        set_textbox_lines(s10.shapes[23], [(b1, FONT_MED, 7.9, False, INK, 1), (b2, FONT_MED, 7.9, False, INK, 0)])

        candidate_hours = [10, 12, 13, 16, 18, 20, 21, 22, 23]
        hours = [h for h in candidate_hours if h in m28 or h in m29][:8]
        n_rows = 1 + len(hours)
        tbl_shape = s10.shapes.add_table(n_rows, 4, Inches(0.68), Inches(4.50), Inches(5.85), Inches(2.24))
        tbl = tbl_shape.table
        tbl.columns[0].width = Inches(1.12)
        tbl.columns[1].width = Inches(1.62)
        tbl.columns[2].width = Inches(1.62)
        tbl.columns[3].width = Inches(1.49)
        headers = ["시간대 · 구간", "11-28 실측 (2,200면)", "11-29 실측 (2,200면)", "전체 예측 (2,800면)"]
        for c_idx, h_txt in enumerate(headers):
            style_table_cell(tbl.cell(0, c_idx), h_txt, FONT_BOLD, 7.8, True, WHITE, NAVY, PP_ALIGN.CENTER if c_idx > 0 else PP_ALIGN.LEFT, pad_v=0.012)
        prev_exit = False
        exit_idx = 0
        for r_idx, h in enumerate(hours, start=1):
            r28 = m28.get(h)
            r29 = m29.get(h)
            ref = r29 or r28
            phase = ref["phase"]
            is_exit = phase == "출차"
            top_div = is_exit and not prev_exit and r_idx > 1
            if is_exit:
                bg = EXIT_BG_2 if exit_idx % 2 == 1 else EXIT_BG_1
                exit_idx += 1
            else:
                bg = DAY_BG if r_idx % 2 == 0 else WHITE
            prev_exit = is_exit
            pred_txt = f"{ref['predictedParkCars']:,}대 ({ref['predictedRatioPct']}%)"
            vals = [f"{h}시대 ({phase})", fmt_live_compact(r28), fmt_live_compact(r29), pred_txt]
            for c_idx, val in enumerate(vals):
                col = (BLUE if is_exit else CORAL) if c_idx in (1, 2) else (TEAL if c_idx == 3 else INK)
                style_table_cell(
                    tbl.cell(r_idx, c_idx), val, FONT_BOLD if c_idx in (0, 2) else FONT_MED, 7.6,
                    c_idx in (0, 2), col, bg, PP_ALIGN.RIGHT if c_idx > 0 else PP_ALIGN.LEFT, pad_v=0.010,
                    top_divider=top_div,
                )
        fn_text = "※ 색 구분: 상단 낮·입차 / 하단(파랑) 출차 · 기준 면수 초과는 게이트 입·출차 집계 특성(통로·출차 대기 포함 추정)"
    else:
        rows_json = d28["rows"]
        total_samples = d28["totalSamples"]
        day_rows = [r for r in rows_json if r["hour"] < 20]
        day_samples = sum(r["samples"] for r in day_rows)
        over_day = [r["hour"] for r in day_rows if r["liveAvgCars"] > r["predictedParkCars"]]
        over_day_label = f"{over_day[0]}~{over_day[-1]}시" if len(over_day) >= 2 else (f"{over_day[0]}시" if over_day else "일부 구간")
        exit_rows = [r for r in rows_json if r["hour"] >= 20]
        exit_samples = sum(r["samples"] for r in exit_rows)

        s10.shapes[22].top = Inches(3.70)
        s10.shapes[22].width = Inches(5.95)
        s10.shapes[22].height = Inches(0.30)
        set_textbox_lines(
            s10.shapes[22],
            [(f"실제 공연일(11-28) 예측 추세 대조 · 전체 {total_samples}건", FONT_BOLD, 12.6, True, NAVY, 0)],
        )
        ex_first, ex_last = exit_rows[0], exit_rows[-1]
        delta = ex_last["liveAvgCars"] - ex_first["liveAvgCars"]
        b1 = f"• 낮 {day_samples}건: 2/3구간 방향 일치·20~80% 4/4 포함 · {over_day_label} 2,200면 실측 > 2,800면 예측(재현율 58.1%)"
        b2 = f"• 출차 {exit_samples}건: 20시 {ex_first['liveAvgCars']:,}대→23시 {ex_last['liveAvgCars']:,}대({delta:+,}대, 방향 일치·출차 속도 한계 → 13장)"
        s10.shapes[23].top = Inches(4.01)
        s10.shapes[23].width = Inches(5.95)
        s10.shapes[23].height = Inches(0.46)
        set_textbox_lines(s10.shapes[23], [(b1, FONT_MED, 7.9, False, INK, 1), (b2, FONT_MED, 7.9, False, INK, 0)])

        n_rows = 1 + len(rows_json)
        tbl_shape = s10.shapes.add_table(n_rows, 4, Inches(0.68), Inches(4.50), Inches(5.85), Inches(2.24))
        tbl = tbl_shape.table
        tbl.columns[0].width = Inches(1.14)
        tbl.columns[1].width = Inches(2.10)
        tbl.columns[2].width = Inches(1.71)
        tbl.columns[3].width = Inches(0.90)
        headers = ["시간대 · 구간", "3개문 실측 (2,200면)", "전체 예측 (2,800면)", "표본"]
        for c_idx, h_txt in enumerate(headers):
            style_table_cell(tbl.cell(0, c_idx), h_txt, FONT_BOLD, 7.9, True, WHITE, NAVY, PP_ALIGN.CENTER if c_idx > 0 else PP_ALIGN.LEFT, pad_v=0.012)
        prev_exit = False
        exit_idx = 0
        for r_idx, row in enumerate(rows_json, start=1):
            phase = row["phase"]
            is_exit = phase == "출차"
            top_div = is_exit and not prev_exit and r_idx > 1
            if is_exit:
                bg = EXIT_BG_2 if exit_idx % 2 == 1 else EXIT_BG_1
                exit_idx += 1
            else:
                bg = DAY_BG if r_idx % 2 == 0 else WHITE
            prev_exit = is_exit
            vals = [
                f"{row['hourLabel']} ({phase})",
                fmt_live(row),
                f"{row['predictedParkCars']:,}대 ({row['predictedRatioPct']}%)",
                fmt_samples(row["samples"]),
            ]
            for c_idx, val in enumerate(vals):
                col = (BLUE if is_exit else CORAL) if c_idx == 1 else (TEAL if c_idx == 2 else INK)
                style_table_cell(
                    tbl.cell(r_idx, c_idx), val, FONT_BOLD if c_idx in (0, 1) else FONT_MED, 7.7,
                    c_idx in (0, 1), col, bg, PP_ALIGN.RIGHT if c_idx > 0 else PP_ALIGN.LEFT, pad_v=0.010,
                    top_divider=top_div,
                )
        fn_text = f"※ *표본 6건 이하 참고치 · 20시 {ex_first['liveAvgCars']:,}대 초과는 게이트 입·출차 집계 특성(통로·출차 대기 포함 추정)"

    fn_box = s10.shapes.add_textbox(Inches(0.68), Inches(6.77), Inches(5.95), Inches(0.28))
    fn_box.name = FOOTNOTE_NAME
    fn_box.text_frame.margin_left = Inches(0.02)
    fn_box.text_frame.margin_right = Inches(0.02)
    fn_box.text_frame.margin_top = Inches(0.01)
    fn_box.text_frame.margin_bottom = Inches(0.01)
    set_textbox_lines(fn_box, [(fn_text, FONT_MED, 7.1, False, MUTED, 0)])

    over100_re = re.compile(r"(?<!\d)1\d{2}%")
    formal_re = re.compile(r"[가-힣]+니다")
    for sh in s10.shapes:
        texts = []
        if sh.has_text_frame:
            texts.append(sh.text_frame.text)
        if sh.has_table:
            for row in sh.table.rows:
                for cell in row.cells:
                    texts.append(cell.text_frame.text)
        for t in texts:
            if over100_re.search(t):
                raise SystemExit(f"Slide 10 over-100% violation: {t!r}")
            if formal_re.search(t):
                raise SystemExit(f"Slide 10 formal-ending violation: {t!r}")

    prs.save(str(PPT_PATH))
    print(f"Updated Slide 10 OK (2-day={bool(d29)}): {PPT_PATH}")


if __name__ == "__main__":
    main()
