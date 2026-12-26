"""Build strict branded-to-Jan Aushadhi generic price comparator dataset.

Joins curated priority household Indian brands + Indian-Medicine-Dataset CSV against
the live official PMBJP product catalog (`public/data/janaushadhi_products.json`)
by strictly normalizing active salt(s), strength(s), release type, and dosage form.
"""

from __future__ import annotations

import csv
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import requests

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "public" / "data"
CACHE_DIR = ROOT_DIR / ".cache"
CSV_URL = "https://raw.githubusercontent.com/junioralive/Indian-Medicine-Dataset/main/DATA/indian_medicine_data.csv"
CSV_CACHE = CACHE_DIR / "indian_medicine_data.csv"
CURATED_PATH = Path(__file__).resolve().parent / "curated_brands.json"

PRIORITY_MANUFACTURERS = (
    "sun pharmaceutical",
    "cipla",
    "abbott",
    "mankind",
    "alkem",
    "lupin",
    "dr reddy",
    "torrent",
    "zydus",
    "glaxo",
    "sanofi",
    "micro labs",
    "aristo",
    "glenmark",
    "intas",
    "macleods",
    "usv",
    "pfizer",
    "ipca",
    "cadila",
    "alembic",
    "emcure",
    "hetero",
    "jb chemicals",
    "eris",
    "fdc",
    "novartis",
    "bayer",
    "merck",
    "unichem",
    "ajanta",
    "blue cross",
)

SALT_SYNONYMS = {
    "amoxycillin": "amoxicillin",
    "acetaminophen": "paracetamol",
    "clavulanate": "clavulanic acid",
    "potassium clavulanate": "clavulanic acid",
    "clavulanate potassium": "clavulanic acid",
    "thyroxine": "levothyroxine",
    "l thyroxine": "levothyroxine",
    "l-thyroxine": "levothyroxine",
    "acetylsalicylic acid": "aspirin",
    "ascorbic acid": "vitamin c",
    "cholecalciferol": "vitamin d3",
    "colecalciferol": "vitamin d3",
    "calcium carbonate": "calcium",
    "elemental calcium": "calcium",
    "calcium citrate": "calcium",
    "frusemide": "furosemide",
    "ciclosporin": "cyclosporine",
    "dicycloverine": "dicyclomine",
    "omeprazole magnesium": "omeprazole",
    "pantoprazole sodium": "pantoprazole",
    "rabeprazole sodium": "rabeprazole",
    "esomeprazole magnesium": "esomeprazole",
    "esomerazole": "esomeprazole",
    "metformin hcl": "metformin",
    "metformin hydrochloride": "metformin",
    "fexofenadine hcl": "fexofenadine",
    "cetirizine dihydrochloride": "cetirizine",
    "levocetirizine dihydrochloride": "levocetirizine",
    "amlodipine besylate": "amlodipine",
    "amlodipine besilate": "amlodipine",
    "atorvastatin calcium": "atorvastatin",
    "rosuvastatin calcium": "rosuvastatin",
    "montelukast sodium": "montelukast",
    "diclofenac sodium": "diclofenac",
    "diclofenac potassium": "diclofenac",
    "clopidogrel bisulphate": "clopidogrel",
    "clopidogrel bisulfate": "clopidogrel",
    "escitalopram oxalate": "escitalopram",
    "sertraline hydrochloride": "sertraline",
    "ciprofloxacin hydrochloride": "ciprofloxacin",
    "moxifloxacin hydrochloride": "moxifloxacin",
    "ondansetron hydrochloride": "ondansetron",
    "domperidone maleate": "domperidone",
    "pheniramine maleate": "pheniramine",
    "chlorpheniramine maleate": "chlorpheniramine",
    "losartan potassium": "losartan",
    "levothyroxine sodium": "levothyroxine",
    "sitagliptin phosphate": "sitagliptin",
    "azithromycin dihydrate": "azithromycin",
    "cefixime trihydrate": "cefixime",
    "ranitidine hydrochloride": "ranitidine",
    "metronidazole benzoate": "metronidazole",
    "loperamide hydrochloride": "loperamide",
    "carboxymethylcellulose sodium": "carboxymethylcellulose",
    "sodium carboxymethylcellulose": "carboxymethylcellulose",
    "hydroxychloroquine sulphate": "hydroxychloroquine",
    "mefenamic acid": "mefenamic acid",
    "alpha lipoic acid": "alpha lipoic acid",
    "salbutamol sulphate": "salbutamol",
    "propranolol hydrochloride": "propranolol",
    "doxycycline hyclate": "doxycycline",
    "valproate sodium": "sodium valproate",
    "divalproex sodium": "divalproex",
    "bisoprolol fumarate": "bisoprolol",
    "nebivolol hydrochloride": "nebivolol",
    "carvedilol": "carvedilol",
    "ramipril": "ramipril",
    "hydrochlorothiazide": "hydrochlorothiazide",
    "chlorthalidone": "chlorthalidone",
    "pioglitazone hydrochloride": "pioglitazone",
    "vildagliptin": "vildagliptin",
    "teneligliptin": "teneligliptin",
    "dapagliflozin": "dapagliflozin",
    "empagliflozin": "empagliflozin",
    "gliclazide": "gliclazide",
    "metoprolol succinate": "metoprolol",
    "metoprolol tartrate": "metoprolol",
    "tamsulosin hydrochloride": "tamsulosin",
    "gabapentin": "gabapentin",
    "pregabalin": "pregabalin",
    "leflunomide": "leflunomide",
    "ambrisentan": "ambrisentan",
    "amitriptyline hydrochloride": "amitriptyline",
    "alprazolam": "alprazolam",
    "clonazepam": "clonazepam",
    "tramadol hydrochloride": "tramadol",
    "aceclofenac": "aceclofenac",
    "ibuprofen": "ibuprofen",
    "paracetamol": "paracetamol",
}

STRIP_SALT_WORDS = re.compile(
    r"\b(ip|bp|usp|ih|hydrochloride|hcl|dihydrochloride|sodium|potassium|calcium|magnesium|"
    r"besylate|besilate|mesylate|maleate|fumarate|succinate|tartrate|oxalate|citrate|phosphate|"
    r"sulphate|sulfate|benzoate|trihydrate|dihydrate|monohydrate|anhydrous|hyclate|acetate|"
    r"nitrate|bromide|chloride|carbonate|gluconate|lactate|palmitate|stearate|valerate|propionate|"
    r"dipropionate|butyrate|hemihydrate|sesquihydrate|disodium|monosodium|elemental|eq\.?\s*to)\b",
    re.I,
)

RELEASE_RE = re.compile(
    r"\b(sr|er|xr|xl|cr|mr|pr|dr|la|od|sustained\s*release|extended\s*release|prolonged\s*release|"
    r"modified\s*release|controlled\s*release|delayed\s*release|gastro[- ]?resistant)\b",
    re.I,
)

STRENGTH_RE = re.compile(
    r"(\d+(?:\.\d+)?)\s*(mg|mcg|µg|ug|gm|g|iu|ml|%|million\s*spores?)(?:\s*/\s*(\d*(?:\.\d+)?)\s*(ml|gm|g))?(?:\s*w/[wv])?",
    re.I,
)


def extract_form(text: str) -> str:
    low = (text or "").lower()
    if any(w in low for w in ("eye drop", "ear drop", "nasal drop", "ophthalmic", "drops", "drop ")):
        return "drops"
    if any(w in low for w in ("oral suspension", "dry syrup", "suspension", "syrup", "liquid", "elixir", "solution")):
        return "syrup"
    if any(w in low for w in ("inhaler", "mdi", "rotacap", "respule")):
        return "inhaler"
    if any(w in low for w in ("injection", "inj ", "inj.", "infusion", "vial", "ampoule")):
        return "injection"
    if "ointment" in low:
        return "ointment"
    if "cream" in low:
        return "cream"
    if "gel" in low:
        return "gel"
    if "lotion" in low:
        return "lotion"
    if any(w in low for w in ("sachet", "ors", "granule")):
        return "sachet"
    if "powder" in low:
        return "powder"
    if "spray" in low:
        return "spray"
    if any(w in low for w in ("capsule", "capsules", "cap ", "caps")):
        return "capsule"
    if any(w in low for w in ("tablet", "tablets", "tab ", "tabs")):
        return "tablet"
    return "other"


def extract_release(text: str) -> str:
    low = (text or "").lower()
    # Treat SR/ER/XL/CR/MR/PR/extended/sustained as SR; IR otherwise.
    # For PPIs (pantoprazole, rabeprazole, omeprazole) enteric-coated / DR / gastro-resistant
    # is the standard tablet/capsule form unless paired with SR Domperidone.
    if re.search(r"\b(sr|er|xr|xl|cr|mr|pr|la|sustained|extended|prolonged|modified|controlled)\b", low):
        return "SR"
    return "IR"


def canonicalize_strength(num_str: str, unit: str, denom_num: str = "", denom_unit: str = "") -> str:
    val = float(num_str)
    u = unit.lower().replace("µg", "mcg").replace("ug", "mcg").replace("gm", "g")
    if "million" in u:
        return f"{val:g}m"
    if u == "g" and val < 10 and not denom_unit:
        val = val * 1000
        u = "mg"
    elif u == "mg" and 0 < val < 0.5 and not denom_unit:
        # e.g., 0.05mg -> 50mcg, 0.025mg -> 25mcg, 0.1mg -> 100mcg
        val = val * 1000
        u = "mcg"
    val_str = f"{val:g}"
    if denom_unit:
        dn = float(denom_num) if denom_num else 1.0
        du = denom_unit.lower().replace("gm", "g")
        return f"{val_str}{u}/{dn:g}{du}"
    return f"{val_str}{u}"


def canonicalize_salt_name(raw_name: str) -> str:
    s = raw_name.lower()
    s = re.sub(r"\([^)]*\)", " ", s)
    s = RELEASE_RE.sub(" ", s)
    s = re.sub(
        r"\b(tablet|tablets|tab|capsule|capsules|cap|syrup|suspension|injection|inj|cream|ointment|gel|"
        r"drops|eye|ear|nasal|oral|dispersible|chewable|film|coated|enteric|uncoated|sugar|free|"
        r"soft|gelatin|hard|extended|sustained|delayed|prolonged|modified|release|solution|for|"
        r"usp|bp|ip|and|with|plus|eq|equivalent|to|contains|each|w/w|w/v)\b",
        " ",
        s,
    )
    s = re.sub(r"[^a-z0-9\s-]", " ", s)
    s = re.sub(r"\s+", " ", s).strip(" -")
    if s in SALT_SYNONYMS:
        return SALT_SYNONYMS[s]
    stripped = re.sub(r"\s+", " ", STRIP_SALT_WORDS.sub(" ", s)).strip(" -")
    if stripped in SALT_SYNONYMS:
        return SALT_SYNONYMS[stripped]
    return stripped or s


def parse_ingredients(text: str) -> list[tuple[str, str]]:
    """Parse composition string into sorted list of (canonical_salt, canonical_strength)."""
    if not text:
        return []
    cleaned = re.sub(r"\s+per\s+", "/", text, flags=re.I)
    cleaned = re.sub(r"\band\b|\+|&|,", "|", cleaned, flags=re.I)
    # Remove trailing dosage form descriptor after last strength if it's purely a PMBJP suffix
    parts = [p.strip() for p in cleaned.split("|") if p.strip()]
    ing: list[tuple[str, str]] = []
    for part in parts:
        # Handle special Vitamin D3 / IU and percentages cleanly
        m = STRENGTH_RE.search(part)
        if not m:
            continue
        strength = canonicalize_strength(m.group(1), m.group(2), m.group(3) or "", m.group(4) or "")
        # Name is text before strength (or after if PMBJP wrote "500mg Paracetamol")
        name_part = part[: m.start()].strip()
        if len(re.sub(r"[^a-zA-Z]", "", name_part)) < 3:
            name_part = part[m.end() :].strip()
        salt = canonicalize_salt_name(name_part)
        if not salt or len(salt) < 3:
            continue
        ing.append((salt, strength))
    ing.sort(key=lambda x: (x[0], x[1]))
    return ing


def make_key(ingredients: list[tuple[str, str]], form: str, release: str) -> str | None:
    if not ingredients or form == "other":
        return None
    norm_rel = "SR" if release.upper() in ("SR", "ER", "XL", "CR", "MR", "PR") else "IR"
    sig = "+".join(f"{s}:{st}" for s, st in ingredients)
    return f"{form}|{norm_rel}|{sig}"


def parse_brand_pack(pack_label: str) -> tuple[float | None, str]:
    if not pack_label:
        return None, "unknown"
    s = pack_label.lower().strip()
    m = re.search(r"(\d+(?:\.\d+)?)\s*(tablet|tablets|capsule|capsules|sachet|sachets|vial|ampoule|suppository|patch|unit|lozenge|gum)", s)
    if m:
        return float(m.group(1)), "count"
    m = re.search(r"(\d+(?:\.\d+)?)\s*(ml|l|ltr)\b", s)
    if m:
        val = float(m.group(1))
        if m.group(2) in ("l", "ltr"):
            val *= 1000.0
        return val, "ml"
    m = re.search(r"(\d+(?:\.\d+)?)\s*(gm|g|gram)\b", s)
    if m:
        return float(m.group(1)), "gm"
    m = re.search(r"(\d+(?:\.\d+)?)\s*(mdi|dose|doses|puff|puffs)\b", s)
    if m:
        return float(m.group(1)), "dose"
    return None, "unknown"


def download_csv() -> Path:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    if CSV_CACHE.exists() and CSV_CACHE.stat().st_size > 1_000_000:
        print(f"[Brands] Using cached CSV: {CSV_CACHE} ({CSV_CACHE.stat().st_size / (1024*1024):.1f} MB)")
        return CSV_CACHE
    print(f"[Brands] Downloading Indian Medicine Dataset from GitHub...")
    r = requests.get(CSV_URL, timeout=60, headers={"User-Agent": "SwasthyaSetuBot/1.0"})
    r.raise_for_status()
    CSV_CACHE.write_bytes(r.content)
    print(f"[Brands] Downloaded {CSV_CACHE.stat().st_size / (1024*1024):.1f} MB")
    return CSV_CACHE


def count_strength_tokens_in_name(name: str) -> int:
    # Detect brands like "Brand 500/125/15" or combo suffixes indicating >2 salts
    return len(re.findall(r"\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|iu)\b", name or "", flags=re.I))


def main() -> None:
    prod_path = DATA_DIR / "janaushadhi_products.json"
    if not prod_path.exists():
        raise FileNotFoundError(f"Run fetch_janaushadhi.py first ({prod_path} missing)")
    pmbjp = json.loads(prod_path.read_text(encoding="utf-8"))

    # Index priced PMBJP products by strict normalized key
    generic_index: dict[str, list[dict[str, Any]]] = {}
    for p in pmbjp["items"]:
        if not p.get("mrp") or p["mrp"] <= 0 or not p.get("unitPrice"):
            continue
        name = p["name"]
        form = extract_form(name)
        rel = extract_release(name)
        ing = parse_ingredients(name)
        key = make_key(ing, form, rel)
        if not key:
            continue
        generic_index.setdefault(key, []).append(p)
        # Special case: for Pantoprazole+Domperidone / Rabeprazole+Domperidone capsules where PMBJP
        # sometimes omits "(SR)" or writes "Sustained Release", allow matching curated SR capsules
        if form == "capsule" and any(x[0] == "domperidone" and x[1] == "30mg" for x in ing):
            alt_key = make_key(ing, form, "SR" if rel == "IR" else "IR")
            if alt_key:
                generic_index.setdefault(alt_key, []).append(p)

    # Sort each bucket to prefer lowest unit price (most affordable equivalent)
    for k in generic_index:
        generic_index[k].sort(key=lambda x: x["unitPrice"])

    print(f"[Brands] Indexed {len(generic_index)} unique strict PMBJP formulation keys")

    results: list[dict[str, Any]] = []
    seen_brand_names: set[str] = set()
    covered_generic_codes: set[Any] = set()

    def build_match_record(
        brand: str,
        manufacturer: str,
        aliases: list[str],
        composition_label: str,
        form: str,
        release: str,
        brand_pack: str,
        brand_unit_count: float,
        unit_type: str,
        brand_mrp: float,
        gen: dict[str, Any],
        category: str,
        source_tag: str,
    ) -> dict[str, Any] | None:
        if gen["unitType"] != unit_type or not gen.get("unitPrice"):
            return None
        brand_unit_price = brand_mrp / brand_unit_count
        gen_unit_price = gen["unitPrice"]
        if brand_unit_price <= 0 or gen_unit_price <= 0:
            return None
        savings_per_unit = brand_unit_price - gen_unit_price
        savings_pct = (savings_per_unit / brand_unit_price) * 100.0
        # Sanity bounds: keep only real cheaper generics (or allow slight edge on curated)
        if source_tag != "curated" and (savings_pct <= 1.0 or savings_pct >= 98.5):
            return None
        if source_tag == "curated" and savings_pct >= 99.0:
            return None
        gen_pack_equiv_brand = round(brand_unit_price * (gen["unitCount"] or 10), 2)
        return {
            "brand": brand,
            "mfr": manufacturer,
            "aliases": aliases,
            "comp": composition_label,
            "form": form,
            "rel": release,
            "cat": category or gen["group"],
            "bPack": brand_pack,
            "bUnits": round(brand_unit_count, 2),
            "bMrp": round(brand_mrp, 2),
            "bUnitPrice": round(brand_unit_price, 2),
            "unitType": unit_type,
            "gCode": gen["code"],
            "gName": gen["name"],
            "gGroup": gen["group"],
            "gPack": gen["packSize"],
            "gUnits": round(float(gen["unitCount"] or 1), 2),
            "gMrp": round(float(gen["mrp"]), 2),
            "gUnitPrice": round(gen_unit_price, 2),
            "gPackBrandEquiv": gen_pack_equiv_brand,
            "savePerUnit": round(max(savings_per_unit, 0.0), 2),
            "savePct": round(max(savings_pct, 0.0), 1),
            "nti": bool(gen.get("nti")),
            "curated": source_tag == "curated",
        }

    # 1. Process curated high-priority brands first
    curated = json.loads(CURATED_PATH.read_text(encoding="utf-8"))
    curated_matched = 0
    for c in curated:
        ing = parse_ingredients(c["composition"])
        key = make_key(ing, c["form"], c["release"])
        candidates = generic_index.get(key) if key else None
        if not candidates:
            # Try exact salt-set fallback ignoring release only for single-salt PPIs or capsules if missing
            if key and c["form"] == "tablet" and c["release"] == "IR":
                alt = make_key(ing, c["form"], "SR")
                # Do NOT relax release for Metformin/Diclofenac/Metoprolol
                if not any(s in ("metformin", "diclofenac", "metoprolol") for s, _ in ing):
                    candidates = generic_index.get(alt)
        if not candidates:
            print(f"  [WARN] Curated brand unmatched in PMBJP: {c['brand']} ({key})")
            continue
        # Pick best candidate with matching unitType
        chosen = next((g for g in candidates if g["unitType"] == c["unitType"]), None)
        if not chosen:
            print(f"  [WARN] Curated brand unitType mismatch: {c['brand']} ({c['unitType']} vs {[g['unitType'] for g in candidates[:2]]})")
            continue
        rec = build_match_record(
            brand=c["brand"],
            manufacturer=c["manufacturer"],
            aliases=c.get("aliases", []),
            composition_label=c["composition"],
            form=c["form"],
            release=c["release"],
            brand_pack=c["packSize"],
            brand_unit_count=float(c["unitCount"]),
            unit_type=c["unitType"],
            brand_mrp=float(c["mrp"]),
            gen=chosen,
            category=c.get("category", chosen["group"]),
            source_tag="curated",
        )
        if rec:
            results.append(rec)
            seen_brand_names.add(c["brand"].lower())
            covered_generic_codes.add(chosen["code"])
            curated_matched += 1

    print(f"[Brands] Curated priority brands matched: {curated_matched}/{len(curated)}")

    # 2. Match Indian-Medicine-Dataset CSV strictly
    csv_path = download_csv()
    csv_candidates: list[tuple[int, dict[str, Any]]] = []
    with csv_path.open("r", encoding="utf-8", errors="replace", newline="") as fh:
        reader = csv.DictReader(fh)
        for row in reader:
            if str(row.get("Is_discontinued", "")).strip().upper() == "TRUE":
                continue
            if str(row.get("type", "")).strip().lower() not in ("allopathy", ""):
                continue
            name = (row.get("name") or "").strip()
            if not name or name.lower() in seen_brand_names:
                continue
            # Avoid noisy incomplete 2-salt rows for 3-salt combos
            if re.search(r"(-sp\b|\bsp\b|\bplus\b|\btrio\b|\b3d\b|\bmax\b)", name, re.I):
                continue
            c1 = (row.get("short_composition1") or "").strip()
            c2 = (row.get("short_composition2") or "").strip()
            if not c1:
                continue
            # If the brand name lists >2 strengths and CSV only has <=2 columns, skip
            if count_strength_tokens_in_name(name) > (2 if c2 else 1):
                continue

            comp_str = f"{c1} + {c2}" if c2 else c1
            pack_label = (row.get("pack_size_label") or "").strip()
            form = extract_form(f"{name} {pack_label}")
            rel = extract_release(f"{name} {comp_str}")
            ing = parse_ingredients(comp_str)
            expected_count = 2 if c2 else 1
            if len(ing) != expected_count:
                continue
            key = make_key(ing, form, rel)
            if not key or key not in generic_index:
                continue

            b_units, b_utype = parse_brand_pack(pack_label)
            if not b_units or b_units <= 0:
                continue
            try:
                b_mrp = float(str(row.get("price(₹)") or "").replace(",", "").strip())
            except ValueError:
                continue
            if b_mrp <= 0 or b_mrp > 50000:
                continue

            chosen = next((g for g in generic_index[key] if g["unitType"] == b_utype), None)
            if not chosen:
                continue

            mfr = (row.get("manufacturer_name") or "").strip()
            mfr_low = mfr.lower()
            is_top_mfr = any(pm in mfr_low for pm in PRIORITY_MANUFACTURERS)
            rec = build_match_record(
                brand=name,
                manufacturer=mfr,
                aliases=[],
                composition_label=comp_str.replace("  ", " ").strip(),
                form=form,
                release=rel,
                brand_pack=pack_label,
                brand_unit_count=b_units,
                unit_type=b_utype,
                brand_mrp=b_mrp,
                gen=chosen,
                category=chosen["group"],
                source_tag="csv",
            )
            if not rec:
                continue
            # Score: prefer top manufacturers & high savings & ensuring broad unique generic coverage
            score = (1000 if is_top_mfr else 0) + int(rec["savePct"] * 2)
            csv_candidates.append((score, rec))
            seen_brand_names.add(name.lower())

    print(f"[Brands] Raw strict CSV matches found: {len(csv_candidates)}")
    # Sort to keep top coverage: first up to 15 top brands per generic code, capped at 5500 CSV rows
    csv_candidates.sort(key=lambda x: (-x[0], x[1]["brand"]))
    per_gen_count: dict[Any, int] = {}
    csv_kept = 0
    max_csv = 5500
    # Pass 1: maximize unique generic coverage (up to 6 brands per generic)
    for _, rec in csv_candidates:
        gc = rec["gCode"]
        cnt = per_gen_count.get(gc, 0)
        if cnt >= 6:
            continue
        results.append(rec)
        per_gen_count[gc] = cnt + 1
        covered_generic_codes.add(gc)
        csv_kept += 1
        if csv_kept >= max_csv:
            break
    # Pass 2: top up with remaining popular brands if under cap
    if csv_kept < max_csv:
        used_brands = {r["brand"] for r in results}
        for _, rec in csv_candidates:
            if rec["brand"] in used_brands:
                continue
            gc = rec["gCode"]
            if per_gen_count.get(gc, 0) >= 18:
                continue
            results.append(rec)
            per_gen_count[gc] = per_gen_count.get(gc, 0) + 1
            used_brands.add(rec["brand"])
            csv_kept += 1
            if csv_kept >= max_csv:
                break

    avg_savings = round(sum(r["savePct"] for r in results) / len(results), 1) if results else 0.0
    fetched_at = datetime.now(timezone.utc).isoformat()
    payload = {
        "fetchedAt": fetched_at,
        "sources": {
            "generics": "https://janaushadhi.gov.in:8443/api/v1/website/getAllProductForWeb",
            "brands": CSV_URL,
        },
        "totalMatchedBrands": len(results),
        "curatedBrandsMatched": curated_matched,
        "uniqueGenericsCovered": len(covered_generic_codes),
        "avgSavingsPct": avg_savings,
        "items": results,
    }
    out = DATA_DIR / "brand_matches.json"
    out.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(
        f"[Brands] Saved {len(results)} matched brands ({curated_matched} curated, "
        f"{len(covered_generic_codes)} unique PMBJP generics, avg savings {avg_savings}%) -> "
        f"{out.stat().st_size / (1024*1024):.2f} MB"
    )


if __name__ == "__main__":
    main()
