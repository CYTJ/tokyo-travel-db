#!/usr/bin/env python3
"""Validate all YAML place records against schema/ dictionaries and integrity rules."""
import os
import re
import sys
import csv
import glob
import yaml

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def norm(s: str) -> str:
    return re.sub(r"[\s\(\)（）・·\-—_「」『』/／,，。\.、]+", "", (s or "").lower())

def load_categories():
    cats = {}
    with open(os.path.join(ROOT, "schema", "categories.csv"), encoding="utf-8") as f:
        for row in csv.DictReader(f):
            cats[row["cat_id"]] = row
    return cats

def load_areas():
    areas = {}
    with open(os.path.join(ROOT, "schema", "areas.csv"), encoding="utf-8") as f:
        for row in csv.DictReader(f):
            areas[row["area_id"]] = row
    return areas

def main():
    cats = load_categories()
    areas = load_areas()
    files = sorted(glob.glob(os.path.join(ROOT, "data", "places", "*.yaml")))
    if not files:
        print("ERROR: No YAML files found in data/places/")
        return 1

    errors = []
    warnings = []
    all_ids = {}
    all_records = []

    for path in files:
        fn = os.path.basename(path)
        expected_prefix = fn.split("_", 1)[0]
        try:
            with open(path, encoding="utf-8") as f:
                records = yaml.safe_load(f) or []
        except Exception as e:
            errors.append(f"{fn}: invalid YAML: {e}")
            continue
        if not isinstance(records, list):
            errors.append(f"{fn}: root must be a YAML list")
            continue

        for idx, rec in enumerate(records, 1):
            loc = f"{fn}#{idx}"
            if not isinstance(rec, dict):
                errors.append(f"{loc}: entry must be a mapping")
                continue
            pid = rec.get("id")
            if not pid or not isinstance(pid, str):
                errors.append(f"{loc}: missing or invalid id")
                continue
            loc = f"{fn} ({pid})"
            if pid in all_ids:
                errors.append(f"{loc}: duplicate id (already in {all_ids[pid]})")
            all_ids[pid] = fn

            for req in ("name_cn", "name_ja", "grade", "cat_id", "area_id", "verify"):
                if req not in rec or rec[req] in (None, ""):
                    errors.append(f"{loc}: missing required field '{req}'")

            cid = rec.get("cat_id", "")
            if cid not in cats:
                errors.append(f"{loc}: unknown cat_id '{cid}'")
            elif not cid.startswith(expected_prefix):
                errors.append(f"{loc}: cat_id '{cid}' does not match file prefix '{expected_prefix}'")

            aid = rec.get("area_id", "")
            if aid not in areas:
                errors.append(f"{loc}: unknown area_id '{aid}'")

            grade = rec.get("grade")
            if grade not in (1, 2, 3, 4, 5):
                errors.append(f"{loc}: grade must be 1..5, got {grade!r}")

            verify = rec.get("verify")
            if verify not in ("官方核实", "多源核实", "单一线索", "待核实"):
                errors.append(f"{loc}: invalid verify '{verify}'")

            for url_field in ("source_url", "extra_url", "map_url"):
                u = rec.get(url_field)
                if u is not None and not (isinstance(u, str) and u.startswith(("http://", "https://"))):
                    errors.append(f"{loc}: invalid {url_field} '{u}'")

            tags = rec.get("tags")
            if tags is not None and not isinstance(tags, list):
                errors.append(f"{loc}: tags must be a list")

            all_records.append((loc, rec))

    # Cross-record checks (related_id, exact duplicate names)
    seen_cn = {}
    for loc, rec in all_records:
        rid = rec.get("related_id")
        if rid and rid not in all_ids:
            errors.append(f"{loc}: related_id '{rid}' does not exist")
        ncn = norm(rec.get("name_cn", ""))
        if ncn in seen_cn:
            warnings.append(f"{loc}: same normalized name_cn as {seen_cn[ncn]} ({rec.get('name_cn')})")
        else:
            seen_cn[ncn] = loc

    print(f"Validated {len(all_records)} places across {len(files)} files: {len(errors)} errors, {len(warnings)} warnings")
    for e in errors[:50]:
        print("  ERROR:", e)
    for w in warnings[:20]:
        print("  WARN :", w)
    return 1 if errors else 0

if __name__ == "__main__":
    sys.exit(main())
