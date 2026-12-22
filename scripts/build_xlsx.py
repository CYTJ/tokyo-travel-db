#!/usr/bin/env python3
"""Rebuild the formatted 7-sheet 东京及周边旅行资料库.xlsx directly from YAML + schema files."""
import os
import csv
import glob
import urllib.parse
import yaml
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.table import Table, TableStyleInfo
from openpyxl.utils import get_column_letter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, "dist")
OUT_XLSX = os.path.join(DIST, "东京及周边旅行资料库.xlsx")

FONT_NAME = "PingFang SC"
F_TITLE = Font(name=FONT_NAME, size=15, bold=True, color="163A4A")
F_SUB = Font(name=FONT_NAME, size=10, color="5A6D77")
F_HDR = Font(name=FONT_NAME, size=10, bold=True, color="FFFFFF")
F_CELL = Font(name=FONT_NAME, size=10, color="233E4A")
F_ID = Font(name=FONT_NAME, size=10, bold=True, color="16475A")
F_GRADE = Font(name=FONT_NAME, size=10, bold=True, color="953A17")
F_LINK = Font(name=FONT_NAME, size=10, color="126098", underline="single")

FILL_HDR = PatternFill("solid", fgColor="1E4B5E")
FILL_GRADE = PatternFill("solid", fgColor="FAEBDD")
FILL_ZEBRA = PatternFill("solid", fgColor="F7FAFC")

THIN_SIDE = Side(style="thin", color="DCE5EA")
BORDER_CELL = Border(left=THIN_SIDE, right=THIN_SIDE, top=THIN_SIDE, bottom=THIN_SIDE)

ALIGN_WRAP = Alignment(vertical="center", wrap_text=True)
ALIGN_CENTER = Alignment(horizontal="center", vertical="center", wrap_text=True)

def load_csv(path):
    with open(path, encoding="utf-8") as f:
        return list(csv.DictReader(f))

def setup_sheet(ws, title, subtitle, headers, col_widths, table_name, last_row):
    max_col = len(headers)
    end_col_let = get_column_letter(max_col)
    ws.views.sheetView[0].showGridLines = True
    ws.freeze_panes = "A6"
    ws.row_dimensions[1].height = 6
    ws.row_dimensions[2].height = 28
    ws.row_dimensions[3].height = 22
    ws.row_dimensions[4].height = 6
    ws.row_dimensions[5].height = 26

    ws["A2"] = title
    ws["A2"].font = F_TITLE
    ws["A2"].alignment = Alignment(vertical="center")
    ws.merge_cells(f"A2:{get_column_letter(min(max_col, 9))}2")

    ws["A3"] = subtitle
    ws["A3"].font = F_SUB
    ws["A3"].alignment = Alignment(vertical="center")
    ws.merge_cells(f"A3:{get_column_letter(min(max_col, 9))}3")

    for idx, (h, w) in enumerate(zip(headers, col_widths), 1):
        cell = ws.cell(5, idx, h)
        cell.font = F_HDR
        cell.fill = FILL_HDR
        cell.alignment = ALIGN_CENTER
        cell.border = BORDER_CELL
        ws.column_dimensions[get_column_letter(idx)].width = w

    ref = f"A5:{end_col_let}{max(last_row, 6)}"
    tbl = Table(displayName=table_name, ref=ref)
    tbl.tableStyleInfo = TableStyleInfo(
        name="TableStyleLight1",
        showFirstColumn=False,
        showLastColumn=False,
        showRowStripes=True,
        showColumnStripes=False,
    )
    ws.add_table(tbl)

def main():
    os.makedirs(DIST, exist_ok=True)
    categories = load_csv(os.path.join(ROOT, "schema", "categories.csv"))
    areas = load_csv(os.path.join(ROOT, "schema", "areas.csv"))
    dept_stores = load_csv(os.path.join(ROOT, "schema", "dept_stores.csv"))
    with open(os.path.join(ROOT, "schema", "tags.yaml"), encoding="utf-8") as f:
        tags = yaml.safe_load(f) or []

    cats_map = {r["cat_id"]: r for r in categories}
    areas_map = {r["area_id"]: r for r in areas}

    raw_places = []
    for path in sorted(glob.glob(os.path.join(ROOT, "data", "places", "*.yaml"))):
        with open(path, encoding="utf-8") as f:
            raw_places.extend(yaml.safe_load(f) or [])

    raw_places.sort(key=lambda r: (-int(r["grade"]), r["id"]))
    id_to_name = {r["id"]: r["name_cn"] for r in raw_places}

    l1_count = len({c["l1"] for c in categories})
    l2_count = len({(c["l1"], c["l2"]) for c in categories})
    last_main = 5 + len(raw_places)
    last_cat = 5 + len(categories)
    last_area = 5 + len(areas)

    wb = openpyxl.Workbook()

    # 1. 旅行概览
    ws_ov = wb.active
    ws_ov.title = "旅行概览"
    ov_rows = [
        ["数据", "地点", f'=COUNTIF(\'全部明细\'!$D$6:$D${last_main},"地点")', f"按编号去重。覆盖 {l1_count} 个地点主题、东京都及周边一日游范围。"],
        ["范围", "已收录三级类型", f'=COUNTIF(\'主题覆盖\'!F6:F{last_cat},">0")', f"共 {len(categories)} 个地点三级类型（{l1_count} 个一级主题、{l2_count} 个二级分类）。"],
        ["范围", "已收录旅行片区", f'=COUNTIF(\'片区覆盖\'!G6:G{last_area},">0")', f"保留全部 {len(areas)} 个旅行片区。"],
        ["推荐", "5 级 · 值得专程去", f"=COUNTIF('全部明细'!$C$6:$C${last_main},5)", "独特性高，适合围绕它安排一天。"],
        ["推荐", "4 级 · 值得绕路", f"=COUNTIF('全部明细'!$C$6:$C${last_main},4)", "特色突出，值得调整附近路线。"],
        ["推荐", "3 级 · 同区优先", f"=COUNTIF('全部明细'!$C$6:$C${last_main},3)", "已经计划到这个区域时，值得预留时间。"],
        ["推荐", "2 级 · 顺路可去", f"=COUNTIF('全部明细'!$C$6:$C${last_main},2)", "就在附近且时间充裕时可以加入。"],
        ["推荐", "1 级 · 备选", f"=COUNTIF('全部明细'!$C$6:$C${last_main},1)", "有特定兴趣或需要时再选。"],
        ["核实", "官方核实", f'=COUNTIF(\'全部明细\'!$H$6:$H${last_main},"官方核实")', "旅游机构、行业协会或运营方页面可查。"],
        ["核实", "多源核实", f'=COUNTIF(\'全部明细\'!$H$6:$H${last_main},"多源核实")', "附有门店资料或补充公告的条目。"],
        ["核实", "单一线索", f'=COUNTIF(\'全部明细\'!$H$6:$H${last_main},"单一线索")', "单一来源线索，出行前建议复查营业与迁址。"],
        ["定位", "车站线索", f'=COUNTIF(\'全部明细\'!$I$6:$I${last_main},"车站线索")', "只有车站信息的门店按该站归片区。"],
        ["使用", "周边一日游", f'=COUNTIFS(\'全部明细\'!$D$6:$D${last_main},"地点",\'全部明细\'!$N$6:$N${last_main},"周边一日游")', "常规交通方向供选点，出行前核对末班车与接驳。"],
    ]
    setup_sheet(
        ws_ov,
        "东京及周边  /  旅行资料库",
        "由 GitHub 仓库 YAML 源数据自动构建  ·  按推荐等级排序，按核实程度筛选。",
        ["维度", "项目", "条数或说明", "阅读提示"],
        [12, 22, 16, 62],
        "TokyoIndex0",
        5 + len(ov_rows),
    )
    for idx, vals in enumerate(ov_rows):
        r = 6 + idx
        ws_ov.row_dimensions[r].height = 34
        for c, v in enumerate(vals, 1):
            cell = ws_ov.cell(r, c, v)
            cell.font = F_ID if c == 3 else F_CELL
            cell.alignment = ALIGN_CENTER if c in (1, 3) else ALIGN_WRAP
            cell.border = BORDER_CELL

    # 2. 全部明细
    ws_main = wb.create_sheet("全部明细")
    main_headers = [
        "编号", "中文显示名", "推荐等级", "对象", "三级类型", "旅行片区", "看点与推荐理由",
        "核实程度", "位置依据", "日文名或原名", "地址或定位线索", "地图", "区域编号", "范围",
        "分区或县", "市区町村索引", "分类编号", "一级主题", "二级分类", "标签", "交通参考",
        "时间与休息日参考", "费用参考", "预约", "关联编号", "关联地点", "开始日", "结束日",
        "状态", "说明及限制", "资料来源", "核验来源", "相关链接", "核验日期", "检索别名",
    ]
    main_widths = [
        13, 26, 10, 8, 17, 17, 40, 12, 13, 30, 30, 11, 12, 14, 13, 15, 13, 18, 17,
        24, 34, 42, 24, 12, 12, 22, 10, 10, 12, 32, 20, 12, 12, 13, 30,
    ]
    setup_sheet(
        ws_main,
        "旅行条目  /  地点资料明细",
        f"共 {len(raw_places)} 条地点，涵盖 {l1_count} 个主题。由 YAML 源数据自动生成。",
        main_headers,
        main_widths,
        "TokyoIndex1",
        last_main,
    )
    relations = []
    for idx, rec in enumerate(raw_places):
        r = 6 + idx
        ws_main.row_dimensions[r].height = 68
        cinfo = cats_map[rec["cat_id"]]
        ainfo = areas_map[rec["area_id"]]
        rid = rec.get("related_id") or "—"
        rname = id_to_name.get(rid, "—") if rid != "—" else "—"
        if rid != "—" and rname != "—":
            relations.append([rid, rname, "包含地点", rec["id"], rec["name_cn"], cinfo["l3"], "—", "—", rec.get("status") or "待核实"])

        q_str = f"{rec.get('name_ja') or rec['name_cn']} {rec.get('address') or ''}".strip()
        map_url = rec.get("map_url") or f"https://www.google.com/maps/search/?api=1&query={urllib.parse.quote(q_str)}"
        src_url = rec.get("source_url")
        ext_url = rec.get("extra_url")
        tags_str = "、".join(rec.get("tags") or []) or "—"

        row_vals = [
            rec["id"], rec["name_cn"], int(rec["grade"]), "地点", cinfo["l3"], ainfo["area"],
            rec.get("highlight") or "—", rec.get("verify") or "待核实", rec.get("loc_basis") or "地址／地标",
            rec.get("name_ja") or rec["name_cn"], rec.get("address") or "—", "打开地图",
            rec["area_id"], ainfo["scope"], ainfo["region"], ainfo["city"],
            rec["cat_id"], cinfo["l1"], cinfo["l2"], tags_str,
            rec.get("transport") or "待核实", rec.get("hours") or "待核实", rec.get("fee") or "待核实",
            rec.get("reservation") or "待核实", rid, rname, "—", "—",
            rec.get("status") or "待核实", rec.get("notes") or "—", rec.get("source_name") or "—",
            "查看出处" if src_url else "—", "补充页面" if ext_url else "—",
            rec.get("verified_at") or "—", rec.get("aliases") or f"{rec['name_cn']} {rec.get('name_ja') or ''}".strip(),
        ]
        for col, v in enumerate(row_vals, 1):
            cell = ws_main.cell(r, col, v)
            cell.border = BORDER_CELL
            if col == 1:
                cell.font = F_ID
                cell.alignment = ALIGN_CENTER
            elif col == 3:
                cell.font = F_GRADE
                cell.fill = FILL_GRADE
                cell.alignment = ALIGN_CENTER
            elif col == 12:
                cell.font = F_LINK
                cell.hyperlink = map_url
                cell.alignment = ALIGN_CENTER
            elif col == 32 and src_url:
                cell.font = F_LINK
                cell.hyperlink = src_url
                cell.alignment = ALIGN_CENTER
            elif col == 33 and ext_url:
                cell.font = F_LINK
                cell.hyperlink = ext_url
                cell.alignment = ALIGN_CENTER
            else:
                cell.font = F_CELL
                cell.alignment = ALIGN_CENTER if col in (4, 8, 13, 17, 25, 27, 28, 29, 34) else ALIGN_WRAP

    # 3. 关联索引
    ws_rel = wb.create_sheet("关联索引")
    relations.sort(key=lambda x: (x[0], x[3]))
    setup_sheet(
        ws_rel,
        "地点关系  /  商场、园区与包含地点",
        "筛选场地编号即可找齐馆内或园内关联地点。",
        ["场地编号", "场地名称", "关系", "关联编号", "关联条目", "三级类型", "开始日", "结束日", "状态"],
        [13, 26, 12, 13, 28, 18, 10, 10, 12],
        "TokyoIndex2",
        5 + len(relations),
    )
    for idx, vals in enumerate(relations):
        r = 6 + idx
        ws_rel.row_dimensions[r].height = 28
        for c, v in enumerate(vals, 1):
            cell = ws_rel.cell(r, c, v)
            cell.font = F_ID if c in (1, 4) else F_CELL
            cell.alignment = ALIGN_CENTER if c in (1, 3, 4, 7, 8, 9) else ALIGN_WRAP
            cell.border = BORDER_CELL

    # 4. 主题覆盖
    ws_cat = wb.create_sheet("主题覆盖")
    setup_sheet(
        ws_cat,
        f"主题索引  /  {l1_count} 个地点主题与 {l2_count} 个二级分类",
        f"按分类编号动态统计全部明细（共 {len(categories)} 个地点三级类型）。",
        ["分类编号", "对象", "一级主题", "二级分类", "三级类型", "收录数", "归类依据"],
        [14, 9, 20, 18, 18, 11, 50],
        "TokyoIndex3",
        last_cat,
    )
    for idx, c in enumerate(categories):
        r = 6 + idx
        ws_cat.row_dimensions[r].height = 28
        vals = [c["cat_id"], "地点", c["l1"], c["l2"], c["l3"], f"=COUNTIF('全部明细'!$Q$6:$Q${last_main},A{r})", c["criteria"]]
        for col, v in enumerate(vals, 1):
            cell = ws_cat.cell(r, col, v)
            cell.font = F_ID if col in (1, 6) else F_CELL
            cell.alignment = ALIGN_CENTER if col in (1, 2, 6) else ALIGN_WRAP
            cell.border = BORDER_CELL

    # 5. 片区覆盖
    ws_area = wb.create_sheet("片区覆盖")
    setup_sheet(
        ws_area,
        "地域索引  /  东京都与周边一日游",
        f"共 {len(areas)} 个旅行片区，按区域编号统计全部明细。",
        ["区域编号", "范围", "分区或县", "市区町村", "日文", "旅行片区", "收录数", "交通提示"],
        [12, 13, 14, 15, 15, 18, 11, 38],
        "TokyoIndex4",
        last_area,
    )
    for idx, a in enumerate(areas):
        r = 6 + idx
        ws_area.row_dimensions[r].height = 26
        vals = [a["area_id"], a["scope"], a["region"], a["city"], a["city_ja"], a["area"], f"=COUNTIF('全部明细'!$M$6:$M${last_main},A{r})", a["transport_tip"]]
        for col, v in enumerate(vals, 1):
            cell = ws_area.cell(r, col, v)
            cell.font = F_ID if col in (1, 7) else F_CELL
            cell.alignment = ALIGN_CENTER if col in (1, 7) else ALIGN_WRAP
            cell.border = BORDER_CELL

    # 6. 标签字典
    ws_tag = wb.create_sheet("标签字典")
    setup_sheet(
        ws_tag,
        f"多维筛选  /  {len(tags)} 个标签维度",
        "标签仅在有依据时填写，缺少标签不表示不适用。",
        ["分组", "维度", "选择", "允许值", "用法"],
        [14, 16, 10, 52, 46],
        "TokyoIndex5",
        5 + len(tags),
    )
    for idx, t in enumerate(tags):
        r = 6 + idx
        ws_tag.row_dimensions[r].height = 34
        vals = [t["group"], t["dimension"], t["mode"], "、".join(t["values"]), t["usage"]]
        for col, v in enumerate(vals, 1):
            cell = ws_tag.cell(r, col, v)
            cell.font = F_CELL
            cell.alignment = ALIGN_CENTER if col == 3 else ALIGN_WRAP
            cell.border = BORDER_CELL

    # 7. 百货核对
    ws_dept = wb.create_sheet("百货核对")
    setup_sheet(
        ws_dept,
        "东京都  /  百货店协会名录核对",
        f"日本百货店协会东京都名录共 {len(dept_stores)} 家。",
        ["地点编号", "名称", "对照结果", "三级类型", "旅行片区", "协会名录原名", "地址或定位", "名录来源"],
        [12, 24, 12, 14, 14, 30, 36, 38],
        "TokyoIndex6",
        5 + len(dept_stores),
    )
    for idx, d in enumerate(dept_stores):
        r = 6 + idx
        ws_dept.row_dimensions[r].height = 28
        vals = [d["place_id"], d["name_cn"], d["match_result"], d["l3"], d["area"], d["assoc_name"], d["address"], d["source_url"]]
        for col, v in enumerate(vals, 1):
            cell = ws_dept.cell(r, col, v)
            cell.font = F_ID if col == 1 else F_CELL
            cell.alignment = ALIGN_CENTER if col in (1, 3) else ALIGN_WRAP
            cell.border = BORDER_CELL

    wb.save(OUT_XLSX)
    print(f"Built {OUT_XLSX} ({len(raw_places)} places, {len(relations)} relations)")

if __name__ == "__main__":
    main()
