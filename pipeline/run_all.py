"""Orchestrate full or blood-only live health data refresh for SwasthyaSetu."""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

import build_brand_comparator
import fetch_eraktkosh_snapshot
import fetch_janaushadhi
import validate_data

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "public" / "data"


def write_pipeline_meta(mode: str) -> None:
    prod = json.loads((DATA_DIR / "janaushadhi_products.json").read_text(encoding="utf-8"))
    brands = json.loads((DATA_DIR / "brand_matches.json").read_text(encoding="utf-8"))
    kendras = json.loads((DATA_DIR / "kendras" / "index.json").read_text(encoding="utf-8"))
    blood = json.loads((DATA_DIR / "blood_snapshot.json").read_text(encoding="utf-8"))

    meta = {
        "updatedAt": datetime.now(timezone.utc).isoformat(),
        "lastMode": mode,
        "janAushadhi": {
            "status": "live-synced",
            "fetchedAt": prod["fetchedAt"],
            "source": "https://janaushadhi.gov.in:8443",
            "totalProducts": prod["totalProducts"],
            "pricedProducts": prod["pricedProducts"],
            "matchedBrands": brands["totalMatchedBrands"],
            "uniqueGenericsCovered": brands["uniqueGenericsCovered"],
            "avgSavingsPct": brands["avgSavingsPct"],
            "totalActiveKendras": kendras["totalActiveKendras"],
            "stateCount": kendras["stateCount"],
            "kendrasFetchedAt": kendras["fetchedAt"],
            "note": "PMBJP API rejects cross-origin browser headers (HTTP 403), so catalog and Kendra directory are synced server-side via GitHub Actions weekly.",
        },
        "bloodBank": {
            "status": "live-direct-and-synced",
            "fetchedAt": blood["fetchedAt"],
            "source": "https://eraktkosh.mohfw.gov.in/BLDAHIMS/bloodbank/nearbyBB.cnt",
            "metroCount": blood["metroCount"],
            "snapshotBanks": blood["totalBanks"],
            "snapshotPrbcUnits": blood["totalPrbcUnits"],
            "note": "Direct browser live fetch supported (single Access-Control-Allow-Origin: * header), backed by a 6-hourly orchestrated 12-metro snapshot.",
        },
        "bedAvailability": {
            "status": "skipped",
            "reason": "No open, live national or state public hospital bed availability API is currently reachable. Omitted per requirement to skip bed availability if live data is unavailable (no simulated or synthetic bed numbers are shown).",
            "checkedEndpoints": [
                {"url": "https://coronabeds.jantasamvad.org/", "result": "DNS NXDOMAIN (decommissioned)"},
                {"url": "https://dshm.delhi.gov.in/", "result": "Connection refused on port 443"},
                {"url": "https://cfwcst.delhi.gov.in/", "result": "Timed out (restricted internal NIC network)"},
                {"url": "ABDM / e-Hospital public APIs", "result": "No open unauthenticated real-time bed vacancy feed"},
            ],
        },
    }
    out = DATA_DIR / "pipeline_meta.json"
    out.write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"[Meta] Wrote {out}")


def main() -> None:
    parser = argparse.ArgumentParser(description="SwasthyaSetu live data pipeline")
    parser.add_argument("--mode", choices=["full", "blood_only"], default="full")
    args = parser.parse_args()

    print(f"=== SwasthyaSetu Data Orchestration (mode={args.mode}) ===")
    if args.mode == "full":
        fetch_janaushadhi.main()
        build_brand_comparator.main()
        fetch_eraktkosh_snapshot.main()
    else:
        fetch_eraktkosh_snapshot.main()

    write_pipeline_meta(args.mode)
    validate_data.main()
    print("=== Pipeline Complete ===")


if __name__ == "__main__":
    main()
