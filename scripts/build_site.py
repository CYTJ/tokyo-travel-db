#!/usr/bin/env python3
"""Build the static GitHub Pages site in dist/ from data/places/*.yaml + schema/ + web/."""
import os
import csv
import glob
import json
import shutil
import urllib.parse
import collections
from datetime import datetime, timezone
import yaml

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, "dist")

def load_csv(path):
    with open(path, encoding="utf-8") as f:
        return list(csv.DictReader(f))

def main():
    os.makedirs(DIST, exist_ok=True)

    categories_list = load_csv(os.path.join(ROOT, "schema", "categories.csv"))
    areas_list = load_csv(os.path.join(ROOT, "schema", "areas.csv"))
    with open(os.path.join(ROOT, "schema", "tags.yaml"), encoding="utf-8") as f:
        tags_list = yaml.safe_load(f) or []

    cats_map = {r["cat_id"]: r for r in categories_list}
    areas_map = {r["area_id"]: r for r in areas_list}

    places = []
    for path in sorted(glob.glob(os.path.join(ROOT, "data", "places", "*.yaml"))):
        with open(path, encoding="utf-8") as f:
            items = yaml.safe_load(f) or []
        for rec in items:
            c = cats_map[rec["cat_id"]]
            a = areas_map[rec["area_id"]]
            q_str = f"{rec.get('name_ja') or rec['name_cn']} {rec.get('address') or ''}".strip()
            map_url = rec.get("map_url") or f"https://www.google.com/maps/search/?api=1&query={urllib.parse.quote(q_str)}"
            places.append({
                "id": rec["id"],
                "cn": rec["name_cn"],
                "ja": rec.get("name_ja") or rec["name_cn"],
                "g": int(rec["grade"]),
                "cid": rec["cat_id"],
                "l1": c["l1"],
                "l2": c["l2"],
                "l3": c["l3"],
                "aid": rec["area_id"],
                "sc": a["scope"],
                "rg": a["region"],
                "ct": a["city"],
                "ar": a["area"],
                "hl": rec.get("highlight") or "",
                "vf": rec.get("verify") or "待核实",
                "lb": rec.get("loc_basis") or "地址／地标",
                "ad": rec.get("address") or "",
                "mp": map_url,
                "tg": rec.get("tags") or [],
                "tr": rec.get("transport") or "",
                "hr": rec.get("hours") or "",
                "fe": rec.get("fee") or "",
                "rs": rec.get("reservation") or "",
                "rid": rec.get("related_id") or "",
                "st": rec.get("status") or "待核实",
                "nt": rec.get("notes") or "",
                "sn": rec.get("source_name") or "",
                "su": rec.get("source_url") or "",
                "eu": rec.get("extra_url") or "",
                "vd": rec.get("verified_at") or "",
                "al": rec.get("aliases") or "",
            })

    # Sort descending by grade, then id ascending
    places.sort(key=lambda x: (-x["g"], x["id"]))

    # Build child relations lookup (venue_id -> [child_ids])
    children_map = collections.defaultdict(list)
    for p in places:
        if p["rid"]:
            children_map[p["rid"]].append(p["id"])

    # Compute theme / area coverage counts
    cat_counts = collections.Counter(p["cid"] for p in places)
    area_counts = collections.Counter(p["aid"] for p in places)
    tag_counts = collections.Counter(t for p in places for t in p["tg"])

    payload = {
        "meta": {
            "total": len(places),
            "themes": len({c["l1"] for c in categories_list}),
            "l2_count": len({(c["l1"], c["l2"]) for c in categories_list}),
            "l3_total": len(categories_list),
            "l3_covered": sum(1 for c in categories_list if cat_counts[c["cat_id"]] > 0),
            "areas_total": len(areas_list),
            "areas_covered": sum(1 for a in areas_list if area_counts[a["area_id"]] > 0),
            "tokyo_count": sum(1 for p in places if p["sc"] == "东京都"),
            "daytrip_count": sum(1 for p in places if p["sc"] == "周边一日游"),
            "built_at": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            "has_xlsx": os.path.exists(os.path.join(DIST, "东京及周边旅行资料库.xlsx")),
        },
        "categories": [
            {
                "cid": c["cat_id"],
                "l1": c["l1"],
                "l2": c["l2"],
                "l3": c["l3"],
                "n": cat_counts[c["cat_id"]],
            }
            for c in categories_list
        ],
        "areas": [
            {
                "aid": a["area_id"],
                "sc": a["scope"],
                "rg": a["region"],
                "ct": a["city"],
                "ar": a["area"],
                "n": area_counts[a["area_id"]],
            }
            for a in areas_list
        ],
        "top_tags": [t for t, _ in tag_counts.most_common(36)],
        "tag_groups": tags_list,
        "children": dict(children_map),
        "places": places,
    }

    data_path = os.path.join(DIST, "data.json")
    with open(data_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))

    # Copy web assets
    web_dir = os.path.join(ROOT, "web")
    for name in os.listdir(web_dir):
        src = os.path.join(web_dir, name)
        dst = os.path.join(DIST, name)
        if os.path.isdir(src):
            if os.path.exists(dst):
                shutil.rmtree(dst)
            shutil.copytree(src, dst)
        else:
            shutil.copy2(src, dst)

    # Create .nojekyll for GitHub Pages
    with open(os.path.join(DIST, ".nojekyll"), "w", encoding="utf-8") as f:
        f.write("")

    size_kb = os.path.getsize(data_path) / 1024
    print(f"Built site into {DIST}: {len(places)} places, data.json = {size_kb:.1f} KB")

if __name__ == "__main__":
    main()
