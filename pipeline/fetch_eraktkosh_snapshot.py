"""Fetch live e-RaktKosh blood bank region metadata & 12-metro emergency stock snapshot.

Uses the official MoHFW BLDAHIMS endpoint:
  https://eraktkosh.mohfw.gov.in/BLDAHIMS/bloodbank/nearbyBB.cnt
which returns a single `Access-Control-Allow-Origin: *` header (allowing direct browser
live refreshes too, unlike `eraktkoshPortal/eraktkosh/*` which emits duplicate ACAO headers).
"""

from __future__ import annotations

import concurrent.futures
import html as html_lib
import json
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import requests

ERAKTKOSH_BASE = "https://eraktkosh.mohfw.gov.in/BLDAHIMS/bloodbank/nearbyBB.cnt"
ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "public" / "data"

COMPONENTS = [
    {"id": "12", "name": "Packed Red Blood Cells", "short": "PRBC"},
    {"id": "11", "name": "Whole Blood", "short": "Whole Blood"},
    {"id": "13", "name": "Fresh Frozen Plasma", "short": "FFP"},
    {"id": "20", "name": "Platelet Concentrate", "short": "Platelets"},
    {"id": "14", "name": "Single Donor Platelet", "short": "SDP"},
]

METROS = [
    {"id": "delhi", "name": "New Delhi", "lat": 28.6139, "lng": 77.2090, "stateCode": "97", "allowedStates": ["97", "96", "99"], "neighborKeywords": ["noida", "ghaziabad", "faridabad", "gurgaon", "gurugram", "bahadurgarh", "sonipat", "palwal", "sahibabad", "indirapuram", "vaishali", "gautam buddh"]},
    {"id": "mumbai", "name": "Mumbai", "lat": 19.0760, "lng": 72.8777, "stateCode": "27", "allowedStates": ["27"], "neighborKeywords": []},
    {"id": "bengaluru", "name": "Bengaluru", "lat": 12.9716, "lng": 77.5946, "stateCode": "29", "allowedStates": ["29"], "neighborKeywords": []},
    {"id": "chennai", "name": "Chennai", "lat": 13.0827, "lng": 80.2707, "stateCode": "33", "allowedStates": ["33"], "neighborKeywords": []},
    {"id": "hyderabad", "name": "Hyderabad", "lat": 17.3850, "lng": 78.4867, "stateCode": "36", "allowedStates": ["36"], "neighborKeywords": []},
    {"id": "kolkata", "name": "Kolkata", "lat": 22.5726, "lng": 88.3639, "stateCode": "19", "allowedStates": ["19"], "neighborKeywords": []},
    {"id": "pune", "name": "Pune", "lat": 18.5204, "lng": 73.8567, "stateCode": "27", "allowedStates": ["27"], "neighborKeywords": []},
    {"id": "ahmedabad", "name": "Ahmedabad", "lat": 23.0225, "lng": 72.5714, "stateCode": "24", "allowedStates": ["24"], "neighborKeywords": []},
    {"id": "jaipur", "name": "Jaipur", "lat": 26.9124, "lng": 75.7873, "stateCode": "98", "allowedStates": ["98"], "neighborKeywords": []},
    {"id": "lucknow", "name": "Lucknow", "lat": 26.8467, "lng": 80.9462, "stateCode": "99", "allowedStates": ["99"], "neighborKeywords": []},
    {"id": "kochi", "name": "Kochi", "lat": 9.9312, "lng": 76.2673, "stateCode": "32", "allowedStates": ["32"], "neighborKeywords": []},
    {"id": "chandigarh", "name": "Chandigarh", "lat": 30.7333, "lng": 76.7794, "stateCode": "94", "allowedStates": ["94", "96", "93"], "neighborKeywords": ["mohali", "panchkula", "sas nagar", "zirakpur", "kharar", "dera bassi", "sahibzada"]},
]

# Map e-RaktKosh blood group labels to canonical short labels
GROUP_CANONICAL = {
    "a+ve": "A+",
    "a-ve": "A-",
    "b+ve": "B+",
    "b-ve": "B-",
    "ab+ve": "AB+",
    "ab-ve": "AB-",
    "o+ve": "O+",
    "o-ve": "O-",
    "oh+ve": "Oh+",
    "oh-ve": "Oh-",
}


def http_get_json(params: dict[str, Any], timeout: int = 25, retries: int = 3) -> Any:
    last_err: Exception | None = None
    for attempt in range(retries):
        try:
            r = requests.get(
                ERAKTKOSH_BASE,
                params=params,
                headers={"User-Agent": "Mozilla/5.0 (compatible; SwasthyaSetuBot/1.0)"},
                timeout=timeout,
            )
            r.raise_for_status()
            return json.loads(r.text.strip(), strict=False)
        except Exception as exc:
            last_err = exc
            time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"e-RaktKosh request failed ({params.get('hmode')}): {last_err}")


def norm_name(s: str) -> str:
    s = html_lib.unescape(s or "").lower()
    s = re.sub(r"\b(m/s|the|a unit of|blood bank|blood centre|blood center|bb|bsu|dr\.?)\b", " ", s)
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def norm_phone(s: str) -> str:
    digits = re.sub(r"\D", "", s or "")
    return digits[-10:] if len(digits) >= 8 else ""


def parse_stock_html(stock_html: str) -> dict[str, int]:
    """Parse `<p class='text-success'>Available, A-Ve:1, O+Ve:5</p>` -> {'A-': 1, 'O+': 5}."""
    txt = html_lib.unescape(re.sub(r"<[^>]+>", " ", stock_html or ""))
    if "not available" in txt.lower() and ":" not in txt:
        return {}
    out: dict[str, int] = {}
    for label, qty in re.findall(r"(AB[+-]Ve|Oh[+-]VE|Oh[+-]Ve|A[+-]Ve|B[+-]Ve|O[+-]Ve)\s*:\s*(\d+)", txt, re.I):
        canon = GROUP_CANONICAL.get(label.lower())
        if canon:
            val = int(qty)
            if val > 0:
                out[canon] = out.get(canon, 0) + val
    return out


def parse_contact_block(block: str) -> tuple[str, str, str, str]:
    """Extract (name, address, phone, email) from GETNEARBYSTOCKDETAILS col[1]."""
    raw_parts = re.split(r"<br\s*/?>", block or "", flags=re.I)
    clean_parts = [re.sub(r"\s+", " ", html_lib.unescape(re.sub(r"<[^>]+>", " ", p))).strip() for p in raw_parts]
    name = clean_parts[0] if len(clean_parts) > 0 else ""
    address = clean_parts[1] if len(clean_parts) > 1 else ""
    contact = clean_parts[2] if len(clean_parts) > 2 else ""
    phone_m = re.search(r"Phone\s*:\s*([^,;]+)", contact, re.I)
    email_m = re.search(r"Email\s*:\s*([^\s,]+)", contact, re.I)
    phone = phone_m.group(1).strip() if phone_m else ""
    if phone in ("-", "0", "NA", "N/A"):
        phone = ""
    email = email_m.group(1).strip() if email_m else ""
    if email in ("-", "NA", "N/A"):
        email = ""
    return name, address, phone, email


def parse_updated_col(val: str) -> tuple[bool, str]:
    if not val:
        return False, ""
    if "live_stock" in val.lower():
        return True, "Live"
    clean = re.sub(r"\s+", " ", html_lib.unescape(re.sub(r"<[^>]+>", " ", val))).strip()
    return False, clean


def fetch_regions() -> dict[str, Any]:
    print("[e-RaktKosh] Fetching official states & districts...")
    states_raw = http_get_json({"hmode": "GETSTATELIST", "statetype": "2"})
    # Deduplicate and keep real states (exclude -1 / -2 placeholders)
    states = [
        {"code": str(s["value"]).strip(), "name": str(s["label"]).strip()}
        for s in states_raw
        if str(s.get("value", "")).strip() not in ("", "-1", "-2")
    ]
    states.sort(key=lambda x: x["name"])

    def _get_dist(st: dict[str, str]) -> tuple[str, list[dict[str, str]]]:
        try:
            res = http_get_json({"hmode": "GETDISTRICTLIST", "selectedStateCode": st["code"]}, timeout=20, retries=2)
            recs = res.get("records") if isinstance(res, dict) else []
            dists = [
                {"code": str(d["value"]).strip(), "name": str(d["id"]).strip()}
                for d in (recs or [])
                if str(d.get("value", "")).strip() not in ("", "-1")
            ]
            dists.sort(key=lambda x: x["name"])
            return st["code"], dists
        except Exception as exc:
            print(f"  [WARN] Districts fetch failed for {st['name']}: {exc}")
            return st["code"], []

    districts_by_state: dict[str, list[dict[str, str]]] = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
        for code, dists in ex.map(_get_dist, states):
            districts_by_state[code] = dists

    payload = {
        "fetchedAt": datetime.now(timezone.utc).isoformat(),
        "source": f"{ERAKTKOSH_BASE}?hmode=GETSTATELIST",
        "stateCount": len(states),
        "states": states,
        "districtsByState": districts_by_state,
    }
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    out = DATA_DIR / "eraktkosh_regions.json"
    out.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"[e-RaktKosh] Saved {len(states)} states & district lists -> {out.stat().st_size / 1024:.1f} KB")
    return payload


def fetch_metro_snapshot() -> dict[str, Any]:
    print("[e-RaktKosh] Fetching live stock across 12 Indian metros...")
    # Cache state+component stock fetches so Mumbai & Pune share Maharashtra (27), etc.
    state_stock_cache: dict[tuple[str, str], dict[str, Any]] = {}

    def get_state_stock(state_code: str, comp_id: str) -> tuple[dict[str, dict[str, Any]], dict[str, dict[str, Any]]]:
        key = (state_code, comp_id)
        if key in state_stock_cache:
            return state_stock_cache[key]["byName"], state_stock_cache[key]["byPhone"]
        raw = http_get_json(
            {
                "hmode": "GETNEARBYSTOCKDETAILS",
                "stateCode": state_code,
                "districtCode": "-1",
                "bloodGroup": "all",
                "bloodComponent": comp_id,
                "lang": "0",
            },
            timeout=35,
        )
        rows = raw.get("data") if isinstance(raw, dict) else []
        by_name: dict[str, dict[str, Any]] = {}
        by_phone: dict[str, dict[str, Any]] = {}
        for r in rows or []:
            if len(r) < 5:
                continue
            name, addr, phone, email = parse_contact_block(r[1])
            units = parse_stock_html(r[3])
            is_live, updated = parse_updated_col(r[4])
            rec = {
                "name": name,
                "address": addr,
                "phone": phone,
                "email": email,
                "category": (html_lib.unescape(str(r[2] or "")).strip() if r[2] != "null" else "Other") or "Other",
                "type": (r[5] if len(r) > 5 and r[5] else "Blood Bank"),
                "units": units,
                "isLive": is_live,
                "updated": updated,
            }
            nk = norm_name(name)
            if nk:
                by_name[nk] = rec
            pk = norm_phone(phone)
            if pk:
                by_phone[pk] = rec
        state_stock_cache[key] = {"byName": by_name, "byPhone": by_phone}
        return by_name, by_phone

    # Pre-warm required (stateCode, compId) pairs gently in parallel
    needed_states = sorted({m["stateCode"] for m in METROS})
    pairs = [(sc, c["id"]) for sc in needed_states for c in COMPONENTS]
    print(f"[e-RaktKosh] Fetching {len(pairs)} state-component stock tables...")
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as ex:
        futs = [ex.submit(get_state_stock, sc, cid) for sc, cid in pairs]
        for fut in concurrent.futures.as_completed(futs):
            try:
                fut.result()
            except Exception as exc:
                print(f"  [WARN] Stock table failed: {exc}")

    metros_out: dict[str, Any] = {}
    total_banks_snapshot = 0
    total_live_units = 0

    for m in METROS:
        try:
            nb_raw = http_get_json(
                {
                    "hmode": "GETNEARBYBLOODBANK",
                    "latitude": m["lat"],
                    "longitude": m["lng"],
                    "lang": "0",
                },
                timeout=25,
            )
            nb_rows = nb_raw.get("data") if isinstance(nb_raw, dict) else []
        except Exception as exc:
            print(f"  [WARN] Nearby fetch failed for {m['name']}: {exc}")
            nb_rows = []

        allowed = set(m["allowedStates"])
        extra_states_needed: set[str] = set()
        nearby_clean: list[dict[str, Any]] = []
        seen_codes: set[str] = set()

        for r in nb_rows or []:
            if len(r) < 8:
                continue
            try:
                dist = float(r[6])
            except (TypeError, ValueError):
                continue
            if not (0.0 < dist <= 15.0):
                continue
            link_html = str(r[7] or "")
            m_st = re.search(r"stateId=(\d+)", link_html)
            m_hc = re.search(r"hospitalCode=(\d+)", link_html)
            st_id = m_st.group(1) if m_st else ""
            hc = m_hc.group(1) if m_hc else ""
            if not st_id or st_id not in allowed:
                continue
            addr_clean = re.sub(r"\s+", " ", html_lib.unescape(str(r[2] or ""))).strip()
            name_clean = re.sub(r"\s+", " ", html_lib.unescape(str(r[1] or ""))).strip()
            if st_id != m["stateCode"] and m.get("neighborKeywords"):
                hay = f"{name_clean} {addr_clean}".lower()
                if not any(kw in hay for kw in m["neighborKeywords"]):
                    continue
            dedupe_key = hc or f"{name_clean}|{round(dist, 2)}"
            if dedupe_key in seen_codes:
                continue
            seen_codes.add(dedupe_key)
            if (st_id, "12") not in state_stock_cache:
                extra_states_needed.add(st_id)
            nearby_clean.append(
                {
                    "code": hc,
                    "name": name_clean,
                    "address": addr_clean,
                    "phone": re.sub(r"\s+", " ", str(r[3] or "")).strip(),
                    "email": re.sub(r"\s+", " ", str(r[4] or "")).strip(),
                    "category": (str(r[5] or "").strip() if r[5] != "null" else "Other") or "Other",
                    "type": str(r[8] if len(r) > 8 and r[8] else "Blood Bank"),
                    "stateId": st_id,
                    "distKm": round(dist, 2),
                }
            )

        # Fetch neighbor border states if present (e.g. Haryana/UP near Delhi NCR)
        for esc in sorted(extra_states_needed):
            for c in COMPONENTS:
                try:
                    get_state_stock(esc, c["id"])
                except Exception as exc:
                    print(f"  [WARN] Border state stock failed ({esc}, {c['id']}): {exc}")

        nearby_clean.sort(key=lambda x: x["distKm"])
        banks_joined: list[dict[str, Any]] = []
        matched_prbc = 0
        metro_units = 0

        for b in nearby_clean[:80]:
            nk = norm_name(b["name"])
            pk = norm_phone(b["phone"])
            stock_by_comp: dict[str, dict[str, int]] = {}
            is_live = False
            updated = ""

            for c in COMPONENTS:
                cid = c["id"]
                cache_entry = state_stock_cache.get((b["stateId"], cid))
                if not cache_entry:
                    continue
                rec = cache_entry["byName"].get(nk)
                if rec is None and pk:
                    rec = cache_entry["byPhone"].get(pk)
                if rec is None and len(nk) >= 12:
                    # Gentle substring match fallback for truncated names
                    for k_name, v_rec in cache_entry["byName"].items():
                        if k_name.startswith(nk[:16]) or nk.startswith(k_name[:16]):
                            rec = v_rec
                            break
                if rec is not None:
                    if rec["isLive"]:
                        is_live = True
                    if not updated and rec["updated"]:
                        updated = rec["updated"]
                    if rec["units"]:
                        stock_by_comp[cid] = rec["units"]
                        if cid == "12":
                            metro_units += sum(rec["units"].values())
                    if cid == "12":
                        matched_prbc += 1

            banks_joined.append(
                {
                    "code": b["code"],
                    "name": b["name"],
                    "address": b["address"],
                    "phone": "" if b["phone"] in ("-", "0", "null") else b["phone"],
                    "email": "" if b["email"] in ("-", "null") else b["email"],
                    "category": b["category"],
                    "type": b["type"],
                    "stateId": b["stateId"],
                    "distKm": b["distKm"],
                    "isLive": is_live,
                    "updated": updated,
                    "stock": stock_by_comp,
                }
            )

        total_banks_snapshot += len(banks_joined)
        total_live_units += metro_units
        metros_out[m["id"]] = {
            **m,
            "banksCount": len(banks_joined),
            "banksWithStock": sum(1 for b in banks_joined if b["stock"]),
            "prbcUnitsTotal": metro_units,
            "banks": banks_joined,
        }
        print(
            f"  [e-RaktKosh] {m['name']}: {len(banks_joined)} banks <=15km "
            f"(matched={matched_prbc}, PRBC units={metro_units})"
        )

    payload = {
        "fetchedAt": datetime.now(timezone.utc).isoformat(),
        "source": f"{ERAKTKOSH_BASE}?hmode=GETNEARBYBLOODBANK & GETNEARBYSTOCKDETAILS",
        "components": COMPONENTS,
        "metroCount": len(metros_out),
        "totalBanks": total_banks_snapshot,
        "totalPrbcUnits": total_live_units,
        "metros": metros_out,
    }
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    out = DATA_DIR / "blood_snapshot.json"
    out.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"[e-RaktKosh] Saved 12-metro snapshot ({total_banks_snapshot} banks, {total_live_units} PRBC units) -> {out.stat().st_size / 1024:.1f} KB")
    return payload


def main() -> None:
    fetch_regions()
    fetch_metro_snapshot()


if __name__ == "__main__":
    main()
