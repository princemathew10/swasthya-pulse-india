# SwasthyaSetu — India Public Health Dashboard

**Live Dashboard:** https://princemathew10.github.io/swasthya-pulse-india/

An automated, zero-synthetic-data public health web dashboard uniting three live Government of India datasets:

1. **Medicine Comparator (`#/compare`)** — Search branded Indian medicines (e.g., *Dolo 650*, *Pan 40*, *Augmentin 625*, *Telma 40*, *Atorva 10*, *Glycomet 500*, *Thyronorm 50*) to find the strict normalized **official PMBJP Jan Aushadhi generic equivalent**, pack-normalized and per-unit price difference, chronic annual savings, **Rx Savings Basket**, Narrow Therapeutic Index (NTI) safety alerts, and the **3 nearest active PMBJK Kendras**.
2. **Active PMBJK Kendra Locator (`#/kendras`)** — Interactive Leaflet map and proximity search (GPS, 6-digit PIN code, preset metro, or state jump with 5 / 10 / 25 km radius) across **22,000+ active Pradhan Mantri Bhartiya Janaushadhi Kendras** loaded via compact state-sharded JSON.
3. **Live Blood Bank Stock (`#/blood-bank`)** — Direct live browser integration with official **MoHFW e-RaktKosh (`BLDAHIMS`)** endpoints (plus a 6-hourly orchestrated 12-metro snapshot for instant initial rendering). Filter by blood group, component (PRBC, Whole Blood, FFP, Platelets, SDP), **10 km default radius**, **ABO/Rh compatible donor groups**, or browse any state and district nationwide.

---

## Architecture & Orchestration

```mermaid
flowchart LR
  subgraph Sources["Official Public Data Sources"]
    PMBJP["PMBI Jan Aushadhi API\njanaushadhi.gov.in:8443"]
    CSV["Indian Medicine Dataset\n(Branded MRPs)"]
    ERAKT["MoHFW e-RaktKosh\nBLDAHIMS nearbyBB.cnt"]
  end

  subgraph Pipeline["GitHub Actions Orchestration"]
    SYNC["sync-health-data.yml\n(Blood: 6h • Full: Weekly)"]
    VAL["validate_data.py"]
  end

  subgraph Site["GitHub Pages (Vite + React 19 + Leaflet)"]
    DATA["public/data/*.json\n+ kendras/<state>.json"]
    UI["3-Page Dashboard\n#/compare • #/kendras • #/blood-bank"]
  end

  PMBJP --> SYNC
  CSV --> SYNC
  ERAKT --> SYNC
  SYNC --> VAL --> DATA --> UI
  ERAKT -. "Direct live browser fetch (CORS *)" .-> UI
```

## Why Emergency Hospital Bed Availability Was Skipped

Per the project requirement to skip bed availability if live public data is unavailable, **no hospital bed page or synthetic bed counts are included**. Live endpoint verification confirmed:

| Endpoint Checked | Result |
| --- | --- |
| `https://coronabeds.jantasamvad.org/` | DNS `NXDOMAIN` (decommissioned) |
| `https://dshm.delhi.gov.in/` | Connection refused on port 443 |
| `https://cfwcst.delhi.gov.in/` | Timed out (restricted internal NIC network) |
| ABDM / e-Hospital public feeds | No open unauthenticated real-time bed vacancy API |

## Data Sources & CORS Strategy

- **PMBJP Jan Aushadhi API (`https://janaushadhi.gov.in:8443`)**: Fetches a guest JWT via `GET /auth/generateGuestToken`, pulls all official products (`POST /api/v1/website/getAllProductForWeb`) and active Kendras (`POST /api/v1/website/getAllKendraByStateDistrict`). Because this endpoint blocks cross-origin browser `Origin` headers (`HTTP 403`), all Jan Aushadhi data is synced server-side via GitHub Actions.
- **Branded-to-Generic Matching**: Combines a curated household priority list (`pipeline/curated_brands.json`) with the open [Indian Medicine Dataset](https://github.com/junioralive/Indian-Medicine-Dataset). Matches require identical canonical active salt(s), strength(s), release type (`IR` vs `SR`/`ER`), dosage form, and unit type.
- **MoHFW e-RaktKosh (`https://eraktkosh.mohfw.gov.in/BLDAHIMS/bloodbank/nearbyBB.cnt`)**: Returns a single `Access-Control-Allow-Origin: *` header, enabling **direct live browser fetches** from GitHub Pages (unlike `eraktkoshPortal/eraktkosh/*`, which sends duplicate `ACAO: *, *` headers). Nearby results are filtered by valid state codes to eliminate corrupted cross-state coordinates.

## Local Development

```bash
# Install frontend dependencies
npm install

# Run live data sync pipeline (optional; live snapshots are committed)
pip install -r pipeline/requirements.txt
python3 pipeline/run_all.py --mode full

# Run unit tests & data validation
npm test
python3 pipeline/validate_data.py

# Start dev server or production build
npm run dev
npm run build
```

## Medical Disclaimer

Medicine price comparisons are informational references matched on salt, strength, release modifier, and form. Always consult your physician or licensed pharmacist before substituting any medication — especially Narrow Therapeutic Index (NTI) drugs such as levothyroxine, warfarin, or antiepileptics. Blood bank inventory fluctuates minute-by-minute; always call the centre directly before traveling.
