"""Strict data quality validation for SwasthyaSetu generated JSON artifacts."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "public" / "data"
KENDRAS_DIR = DATA_DIR / "kendras"

MUST_HAVE_BRANDS = [
    "dolo 650",
    "pan 40",
    "augmentin 625",
    "telma 40",
    "atorva 10",
    "glycomet 500",
    "azithral 500",
    "thyronorm 50",
]


def assert_ok(cond: bool, msg: str) -> None:
    if not cond:
        print(f"[FAIL] {msg}", file=sys.stderr)
        sys.exit(1)


def main() -> None:
    # 1. PMBJP products
    prod_file = DATA_DIR / "janaushadhi_products.json"
    assert_ok(prod_file.exists(), "janaushadhi_products.json missing")
    prod = json.loads(prod_file.read_text(encoding="utf-8"))
    assert_ok(prod["totalProducts"] >= 2000, f"Expected >=2000 PMBJP products, got {prod['totalProducts']}")
    assert_ok(prod["pricedProducts"] >= 1800, f"Expected >=1800 priced PMBJP products, got {prod['pricedProducts']}")
    print(f"[OK] PMBJP products: {prod['totalProducts']} total, {prod['pricedProducts']} priced")

    # 2. Brand comparator matches
    brand_file = DATA_DIR / "brand_matches.json"
    assert_ok(brand_file.exists(), "brand_matches.json missing")
    brands = json.loads(brand_file.read_text(encoding="utf-8"))
    assert_ok(brands["totalMatchedBrands"] >= 1500, f"Expected >=1500 brand matches, got {brands['totalMatchedBrands']}")
    items = brands["items"]
    names_low = [b["brand"].lower() for b in items]
    for req in MUST_HAVE_BRANDS:
        assert_ok(any(req in n for n in names_low), f"Must-have brand missing: {req}")
    thyro = next((b for b in items if "thyronorm 50" in b["brand"].lower()), None)
    assert_ok(thyro is not None and thyro.get("nti") is True, "Thyronorm 50 must carry nti=True safety flag")
    print(
        f"[OK] Brand matches: {brands['totalMatchedBrands']} brands, "
        f"{brands['uniqueGenericsCovered']} unique generics, avg savings {brands['avgSavingsPct']}%"
    )

    # 3. Active PMBJK Kendras (all shards)
    k_idx_file = KENDRAS_DIR / "index.json"
    assert_ok(k_idx_file.exists(), "kendras/index.json missing")
    k_idx = json.loads(k_idx_file.read_text(encoding="utf-8"))
    assert_ok(k_idx["totalActiveKendras"] >= 15000, f"Expected >=15000 active Kendras, got {k_idx['totalActiveKendras']}")
    assert_ok(k_idx["stateCount"] >= 28, f"Expected >=28 states/UTs, got {k_idx['stateCount']}")

    row_sum = 0
    for st in k_idx["states"]:
        sf = KENDRAS_DIR / f"{st['slug']}.json"
        assert_ok(sf.exists(), f"Shard missing: {sf.name}")
        sd = json.loads(sf.read_text(encoding="utf-8"))
        assert_ok(sd["count"] == len(sd["rows"]), f"Count mismatch in {sf.name}")
        for r in sd["rows"]:
            lat, lng = r[6], r[7]
            assert_ok(6.0 < lat < 38.0 and 68.0 < lng < 98.0, f"Out-of-bounds Kendra coords in {sf.name}: {r[0]} ({lat}, {lng})")
        row_sum += sd["count"]
    assert_ok(row_sum == k_idx["totalActiveKendras"], f"Shard total {row_sum} != index total {k_idx['totalActiveKendras']}")
    print(f"[OK] PMBJK Kendras: {row_sum} active Kendras validated across {k_idx['stateCount']} shards")

    # 4. e-RaktKosh regions & metro snapshot
    reg_file = DATA_DIR / "eraktkosh_regions.json"
    assert_ok(reg_file.exists(), "eraktkosh_regions.json missing")
    reg = json.loads(reg_file.read_text(encoding="utf-8"))
    assert_ok(reg["stateCount"] >= 30, f"Expected >=30 e-RaktKosh states, got {reg['stateCount']}")

    blood_file = DATA_DIR / "blood_snapshot.json"
    assert_ok(blood_file.exists(), "blood_snapshot.json missing")
    blood = json.loads(blood_file.read_text(encoding="utf-8"))
    assert_ok(blood["metroCount"] >= 10, f"Expected >=10 metros, got {blood['metroCount']}")
    assert_ok(blood["totalBanks"] >= 100, f"Expected >=100 blood banks in metro snapshot, got {blood['totalBanks']}")
    assert_ok(blood["totalPrbcUnits"] >= 100, f"Expected >=100 live PRBC units in snapshot, got {blood['totalPrbcUnits']}")
    print(
        f"[OK] e-RaktKosh snapshot: {blood['metroCount']} metros, "
        f"{blood['totalBanks']} banks, {blood['totalPrbcUnits']} PRBC units"
    )

    # 5. Total public/data footprint check
    total_mb = sum(p.stat().st_size for p in DATA_DIR.rglob("*.json")) / (1024 * 1024)
    print(f"[OK] Total public/data JSON footprint: {total_mb:.2f} MB")
    assert_ok(total_mb < 15.0, f"Data footprint {total_mb:.2f} MB exceeds 15 MB target")


if __name__ == "__main__":
    main()
