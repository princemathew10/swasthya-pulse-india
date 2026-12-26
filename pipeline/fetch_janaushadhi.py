"""Fetch live PMBJP product catalog and active PMBJK Kendras from janaushadhi.gov.in:8443.

Note: janaushadhi.gov.in:8443 blocks cross-origin browser requests (HTTP 403 when an
Origin header is sent), so this script runs server-side (locally and in GitHub Actions)
and writes compact static JSON + state-sharded Kendra JSON files to public/data/.
"""

from __future__ import annotations

import concurrent.futures
import json
import re
import threading
import time
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import requests

BASE_URL = "https://janaushadhi.gov.in:8443"
ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "public" / "data"
KENDRAS_DIR = DATA_DIR / "kendras"

NTI_KEYWORDS = (
    "levothyroxine",
    "thyroxine",
    "warfarin",
    "acenocoumarol",
    "digoxin",
    "lithium",
    "phenytoin",
    "carbamazepine",
    "valproate",
    "valproic acid",
    "theophylline",
    "tacrolimus",
    "cyclosporine",
    "ciclosporin",
    "everolimus",
    "sirolimus",
    "methotrexate",
    "amiodarone",
    "flecainide",
    "clozapine",
)

SESSION_LOCAL = threading.local()
TOKEN_LOCK = threading.Lock()
STATE_TOKEN = {"value": ""}


def _get_session() -> requests.Session:
    if not hasattr(SESSION_LOCAL, "session"):
        s = requests.Session()
        s.headers.update(
            {
                "Accept": "application/json",
                "User-Agent": "Mozilla/5.0 (compatible; SwasthyaSetuBot/1.0; +https://github.com/princemathew10/swasthya-pulse-india)",
            }
        )
        SESSION_LOCAL.session = s
    return SESSION_LOCAL.session


def fetch_guest_token(force: bool = False) -> str:
    with TOKEN_LOCK:
        if STATE_TOKEN["value"] and not force:
            return STATE_TOKEN["value"]
        last_err: Exception | None = None
        for attempt in range(4):
            try:
                r = _get_session().get(f"{BASE_URL}/auth/generateGuestToken", timeout=25)
                r.raise_for_status()
                tok = str(r.json().get("responseBody") or "").strip()
                if not tok:
                    raise RuntimeError("Empty guest token returned by PMBJP API")
                STATE_TOKEN["value"] = tok
                return tok
            except Exception as exc:
                last_err = exc
                time.sleep(1.5 * (attempt + 1))
        raise RuntimeError(f"Failed to obtain PMBJP guest token: {last_err}")


def api_call(method: str, path: str, payload: dict[str, Any] | None = None, timeout: int = 40) -> dict[str, Any]:
    url = f"{BASE_URL}{path}"
    last_err: Exception | None = None
    for attempt in range(4):
        try:
            tok = fetch_guest_token(force=(attempt > 0))
            headers = {"Authorization": f"Bearer {tok}"}
            if method == "POST":
                headers["Content-Type"] = "application/json"
                r = _get_session().post(url, headers=headers, json=payload or {}, timeout=timeout)
            else:
                r = _get_session().get(url, headers=headers, timeout=timeout)
            if r.status_code in (401, 403):
                last_err = RuntimeError(f"HTTP {r.status_code} from {path}")
                fetch_guest_token(force=True)
                time.sleep(1.0 * (attempt + 1))
                continue
            r.raise_for_status()
            return r.json()
        except Exception as exc:
            last_err = exc
            time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"PMBJP API request failed ({path}): {last_err}")


def parse_pack_size(pack: str) -> tuple[float | None, str]:
    """Extract (unit_count, unit_type) from PMBJP unitSize strings like `10's`, `100 ml`, `30 gm`."""
    if not pack:
        return None, "unknown"
    s = str(pack).strip().lower()
    # e.g. "10's", "15 's", "10 tab", "30 caps"
    m = re.match(r"^(\d+(?:\.\d+)?)\s*(?:'s|s\b|tab|tablet|tablets|cap|capsule|capsules|sachet|sachets|pouch|vial|vials|ampoule|ampoules|pen|bottle|strip|supp|suppository|piece|pcs|unit|units|patch|patches|syringe|film|films|roll|pair|pad|pads)\b", s)
    if m:
        return float(m.group(1)), "count"
    # e.g. "10x10's"
    m = re.match(r"^(\d+)\s*[x×]\s*(\d+(?:\.\d+)?)", s)
    if m:
        return float(m.group(1)) * float(m.group(2)), "count"
    # ml / l
    m = re.search(r"(\d+(?:\.\d+)?)\s*(ml|l|ltr|litre)\b", s)
    if m:
        val = float(m.group(1))
        if m.group(2) in ("l", "ltr", "litre"):
            val *= 1000.0
        return val, "ml"
    # gm / g / kg
    m = re.search(r"(\d+(?:\.\d+)?)\s*(gm|gms|g|gram|kg)\b", s)
    if m:
        val = float(m.group(1))
        if m.group(2) == "kg":
            val *= 1000.0
        return val, "gm"
    # metered dose inhaler
    m = re.search(r"(\d+(?:\.\d+)?)\s*(mdi|doses|dose|puff|puffs)\b", s)
    if m:
        return float(m.group(1)), "dose"
    # fallback plain number
    m = re.match(r"^(\d+(?:\.\d+)?)$", s)
    if m:
        return float(m.group(1)), "count"
    return None, "pack"


def is_nti_drug(name: str) -> bool:
    low = (name or "").lower()
    return any(k in low for k in NTI_KEYWORDS)


def slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", (text or "").strip().lower()).strip("-")
    return s or "unknown"


def clean_str(val: Any) -> str:
    if val is None:
        return ""
    s = str(val).strip()
    if s.lower() in ("null", "none", "n/a", "na", "-"):
        return ""
    return re.sub(r"\s+", " ", s)


def fetch_products() -> dict[str, Any]:
    print("[PMBJP] Fetching official product catalog...")
    all_raw: list[dict[str, Any]] = []
    page = 0
    page_size = 3000
    while True:
        res = api_call(
            "POST",
            "/api/v1/website/getAllProductForWeb",
            {
                "pageIndex": page,
                "pageSize": page_size,
                "orderBy": "asc",
                "columnName": "drug_code",
                "searchText": "",
            },
        )
        rb = res.get("responseBody") or {}
        batch = rb.get("newProductResponsesList") or []
        if not batch:
            break
        all_raw.extend(batch)
        total = int(rb.get("totalElement") or 0)
        if rb.get("isLastPage") or (total and len(all_raw) >= total):
            break
        page += 1

    seen_codes: set[str] = set()
    items: list[dict[str, Any]] = []
    groups_count: dict[str, int] = defaultdict(int)
    priced = 0
    for row in all_raw:
        code = str(row.get("drugCode") or "").strip()
        name = clean_str(row.get("genericName"))
        if not code or not name or code in seen_codes:
            continue
        seen_codes.add(code)
        group = clean_str(row.get("groupName")) or "General"
        pack_size = clean_str(row.get("unitSize")) or "1's"
        try:
            mrp = round(float(row.get("mrp") or 0), 2)
        except (ValueError, TypeError):
            mrp = 0.0
        unit_count, unit_type = parse_pack_size(pack_size)
        unit_price = round(mrp / unit_count, 4) if (mrp > 0 and unit_count and unit_count > 0) else None
        if mrp > 0:
            priced += 1
        groups_count[group] += 1
        items.append(
            {
                "code": int(code) if code.isdigit() else code,
                "name": name,
                "group": group,
                "packSize": pack_size,
                "mrp": mrp,
                "unitCount": unit_count,
                "unitType": unit_type,
                "unitPrice": unit_price,
                "nti": is_nti_drug(name),
            }
        )

    fetched_at = datetime.now(timezone.utc).isoformat()
    payload = {
        "fetchedAt": fetched_at,
        "source": "https://janaushadhi.gov.in:8443/api/v1/website/getAllProductForWeb",
        "totalProducts": len(items),
        "pricedProducts": priced,
        "groups": [
            {"name": g, "count": c}
            for g, c in sorted(groups_count.items(), key=lambda x: (-x[1], x[0]))
        ],
        "items": items,
    }
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    out = DATA_DIR / "janaushadhi_products.json"
    out.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"[PMBJP] Saved {len(items)} products ({priced} priced) -> {out} ({out.stat().st_size / 1024:.1f} KB)")
    return payload


def _fetch_kendra_page(page_idx: int, page_size: int = 500) -> list[dict[str, Any]]:
    res = api_call(
        "POST",
        "/api/v1/website/getAllKendraByStateDistrict",
        {
            "stateId": 0,
            "districtId": 0,
            "pinCode": 0,
            "storeCode": "",
            "pageIndex": page_idx,
            "pageSize": page_size,
        },
        timeout=45,
    )
    rb = res.get("responseBody") or {}
    return rb.get("addKendraResponseList") or []


def fetch_kendras() -> dict[str, Any]:
    print("[PMBJP] Fetching active PMBJK Kendras nationwide...")
    page_size = 500
    first = api_call(
        "POST",
        "/api/v1/website/getAllKendraByStateDistrict",
        {
            "stateId": 0,
            "districtId": 0,
            "pinCode": 0,
            "storeCode": "",
            "pageIndex": 0,
            "pageSize": page_size,
        },
        timeout=45,
    )
    rb0 = first.get("responseBody") or {}
    total_pages = int(rb0.get("totalPages") or 1)
    total_el = int(rb0.get("totalElement") or 0)
    raw_rows: list[dict[str, Any]] = list(rb0.get("addKendraResponseList") or [])
    print(f"[PMBJP] Kendras metadata: totalElement={total_el}, totalPages={total_pages} (pageSize={page_size})")

    if total_pages > 1:
        with concurrent.futures.ThreadPoolExecutor(max_workers=5) as ex:
            futures = {ex.submit(_fetch_kendra_page, p, page_size): p for p in range(1, total_pages)}
            done = 0
            for fut in concurrent.futures.as_completed(futures):
                raw_rows.extend(fut.result())
                done += 1
                if done % 10 == 0 or done == total_pages - 1:
                    print(f"[PMBJP] Fetched {done + 1}/{total_pages} pages ({len(raw_rows)} raw rows)")

    # Filter active + valid India coordinates + dedupe by storeCode
    seen_codes: set[str] = set()
    by_state: dict[str, list[list[Any]]] = defaultdict(list)
    state_stats: dict[str, dict[str, Any]] = {}
    skipped_inactive = 0
    skipped_coords = 0
    total_valid = 0

    for k in raw_rows:
        code = clean_str(k.get("storeCode")).upper()
        if not code or code in seen_codes:
            continue
        status_val = k.get("status")
        if status_val not in (1, "1", True, None):
            skipped_inactive += 1
            continue
        try:
            lat = float(k.get("latitude"))
            lng = float(k.get("longitude"))
        except (TypeError, ValueError):
            skipped_coords += 1
            continue
        if not (6.0 < lat < 38.0 and 68.0 < lng < 98.0):
            skipped_coords += 1
            continue

        state_name = clean_str(k.get("stateName")) or "Other"
        # Normalize minor casing differences
        state_name = re.sub(r"\bAnd\b", "and", state_name.title()) if state_name.isupper() else state_name
        state_name = state_name.replace(" And ", " and ").replace("  ", " ")
        # Unify well-known naming quirks
        if state_name.lower() in ("nct of delhi", "delhi"):
            state_name = "Delhi"
        elif "dadra" in state_name.lower():
            state_name = "Dadra and Nagar Haveli and Daman and Diu"
        elif "jammu" in state_name.lower():
            state_name = "Jammu and Kashmir"
        elif "andaman" in state_name.lower():
            state_name = "Andaman and Nicobar Islands"

        seen_codes.add(code)
        person = clean_str(k.get("contactPerson"))
        phone = re.sub(r"[^\d+,/-]", "", clean_str(k.get("contactNumber")))[:24]
        address = clean_str(k.get("kendraAddress"))
        district = clean_str(k.get("districtName"))
        pin = re.sub(r"\D", "", str(k.get("pinCode") or ""))[:6]

        lat_r = round(lat, 5)
        lng_r = round(lng, 5)
        by_state[state_name].append([code, person, phone, address, district, pin, lat_r, lng_r])
        total_valid += 1

        st = state_stats.get(state_name)
        if st is None:
            st = {
                "minLat": lat_r,
                "maxLat": lat_r,
                "minLng": lng_r,
                "maxLng": lng_r,
                "sumLat": 0.0,
                "sumLng": 0.0,
                "count": 0,
                "pinPrefixes": set(),
            }
            state_stats[state_name] = st
        st["minLat"] = min(st["minLat"], lat_r)
        st["maxLat"] = max(st["maxLat"], lat_r)
        st["minLng"] = min(st["minLng"], lng_r)
        st["maxLng"] = max(st["maxLng"], lng_r)
        st["sumLat"] += lat_r
        st["sumLng"] += lng_r
        st["count"] += 1
        if len(pin) >= 3:
            st["pinPrefixes"].add(pin[:3])

    KENDRAS_DIR.mkdir(parents=True, exist_ok=True)
    # Remove stale shard files before writing
    for old_f in KENDRAS_DIR.glob("*.json"):
        old_f.unlink()

    fetched_at = datetime.now(timezone.utc).isoformat()
    states_index: list[dict[str, Any]] = []
    total_bytes = 0

    for state_name in sorted(by_state.keys()):
        rows = by_state[state_name]
        rows.sort(key=lambda r: (r[4], r[5], r[0]))
        slug = slugify(state_name)
        shard_path = KENDRAS_DIR / f"{slug}.json"
        shard = {
            "state": state_name,
            "slug": slug,
            "count": len(rows),
            "cols": ["code", "person", "phone", "address", "district", "pin", "lat", "lng"],
            "rows": rows,
        }
        shard_path.write_text(json.dumps(shard, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
        total_bytes += shard_path.stat().st_size

        st = state_stats[state_name]
        states_index.append(
            {
                "name": state_name,
                "slug": slug,
                "count": st["count"],
                "bbox": [
                    round(st["minLat"], 4),
                    round(st["minLng"], 4),
                    round(st["maxLat"], 4),
                    round(st["maxLng"], 4),
                ],
                "center": [
                    round(st["sumLat"] / st["count"], 4),
                    round(st["sumLng"] / st["count"], 4),
                ],
                "pinPrefixes": sorted(st["pinPrefixes"]),
            }
        )

    index_payload = {
        "fetchedAt": fetched_at,
        "source": "https://janaushadhi.gov.in:8443/api/v1/website/getAllKendraByStateDistrict",
        "totalRawRecords": len(raw_rows),
        "totalActiveKendras": total_valid,
        "skippedInactive": skipped_inactive,
        "skippedInvalidCoords": skipped_coords,
        "stateCount": len(states_index),
        "states": states_index,
    }
    index_path = KENDRAS_DIR / "index.json"
    index_path.write_text(json.dumps(index_payload, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    total_bytes += index_path.stat().st_size
    print(
        f"[PMBJP] Saved {total_valid} active Kendras across {len(states_index)} states/UTs "
        f"(skipped inactive={skipped_inactive}, invalid_coords={skipped_coords}) -> {total_bytes / (1024 * 1024):.2f} MB total"
    )
    return index_payload


def main() -> None:
    fetch_products()
    fetch_kendras()


if __name__ == "__main__":
    main()
