export const ERAKTKOSH_ENDPOINT = 'https://eraktkosh.mohfw.gov.in/BLDAHIMS/bloodbank/nearbyBB.cnt';

export const BLOOD_GROUPS = ['all', 'O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'];

export const BLOOD_COMPONENTS = [
  { id: '12', name: 'Packed Red Blood Cells', short: 'PRBC' },
  { id: '11', name: 'Whole Blood', short: 'Whole Blood' },
  { id: '13', name: 'Fresh Frozen Plasma', short: 'FFP' },
  { id: '20', name: 'Platelet Concentrate', short: 'Platelets' },
  { id: '14', name: 'Single Donor Platelet', short: 'SDP' },
];

/**
 * Standard RBC ABO/Rh donor compatibility table.
 * Note: Plasma/FFP compatibility is inverted — UI surfaces clinical cross-match disclaimer.
 */
export const COMPATIBLE_DONORS = {
  'O-': ['O-'],
  'O+': ['O+', 'O-'],
  'A-': ['A-', 'O-'],
  'A+': ['A+', 'A-', 'O+', 'O-'],
  'B-': ['B-', 'O-'],
  'B+': ['B+', 'B-', 'O+', 'O-'],
  'AB-': ['AB-', 'A-', 'B-', 'O-'],
  'AB+': ['AB+', 'AB-', 'A+', 'A-', 'B+', 'B-', 'O+', 'O-'],
};

const GROUP_MAP = {
  'a+ve': 'A+',
  'a-ve': 'A-',
  'b+ve': 'B+',
  'b-ve': 'B-',
  'ab+ve': 'AB+',
  'ab-ve': 'AB-',
  'o+ve': 'O+',
  'o-ve': 'O-',
  'oh+ve': 'Oh+',
  'oh-ve': 'Oh-',
};

function decodeHtml(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function stripTags(str) {
  return decodeHtml(String(str || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

export function normalizeBankName(name) {
  return stripTags(name)
    .toLowerCase()
    .replace(/\b(m\/s|the|a unit of|blood bank|blood centre|blood center|bb|bsu|dr\.?)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizePhoneDigits(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 8 ? digits.slice(-10) : '';
}

/**
 * Parse e-RaktKosh stock HTML cell into { 'A+': 3, 'O+': 5, ... }.
 */
export function parseStockHtml(stockHtml) {
  const text = stripTags(stockHtml);
  if (/not\s+available/i.test(text) && !text.includes(':')) {
    return {};
  }
  const units = {};
  const re = /(AB[+-]Ve|Oh[+-]VE|Oh[+-]Ve|A[+-]Ve|B[+-]Ve|O[+-]Ve)\s*:\s*(\d+)/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    const key = GROUP_MAP[m[1].toLowerCase()];
    const qty = parseInt(m[2], 10);
    if (key && qty > 0) {
      units[key] = (units[key] || 0) + qty;
    }
  }
  return units;
}

/**
 * Parse e-RaktKosh contact block separated by <br/>.
 */
export function parseContactBlock(blockHtml) {
  const parts = String(blockHtml || '')
    .split(/<br\s*\/?>/i)
    .map(stripTags);
  const name = parts[0] || '';
  const address = parts[1] || '';
  const contactLine = parts[2] || '';
  const phoneM = contactLine.match(/Phone\s*:\s*([^,;]+)/i);
  const emailM = contactLine.match(/Email\s*:\s*([^\s,]+)/i);
  let phone = phoneM ? phoneM[1].trim() : '';
  if (phone === '-' || phone === '0' || /^n\/?a$/i.test(phone)) phone = '';
  let email = emailM ? emailM[1].trim() : '';
  if (email === '-' || /^n\/?a$/i.test(email)) email = '';
  return { name, address, phone, email };
}

/**
 * Filter nearby e-RaktKosh records to eliminate dirty cross-state coordinates.
 */
export function filterNearbyByAllowedStates(rawRows, allowedStates, maxRadiusKm = 15, primaryStateCode = '', neighborKeywords = []) {
  const allowSet = new Set((allowedStates || []).map((s) => String(s)));
  const enforceState = allowSet.size > 0;
  const kwList = (neighborKeywords || []).map((k) => String(k).toLowerCase());
  const out = [];
  const seen = new Set();

  for (const r of rawRows || []) {
    if (!Array.isArray(r) || r.length < 8) continue;
    const dist = parseFloat(r[6]);
    if (!Number.isFinite(dist) || dist <= 0 || dist > maxRadiusKm) continue;
    const link = String(r[7] || '');
    const stMatch = link.match(/stateId=(\d+)/);
    const hcMatch = link.match(/hospitalCode=(\d+)/);
    const stateId = stMatch ? stMatch[1] : '';
    const code = hcMatch ? hcMatch[1] : '';
    if (enforceState && (!stateId || !allowSet.has(stateId))) continue;
    const nameClean = stripTags(r[1]);
    const addrClean = stripTags(r[2]);
    if (primaryStateCode && stateId !== String(primaryStateCode) && kwList.length > 0) {
      const hay = `${nameClean} ${addrClean}`.toLowerCase();
      if (!kwList.some((kw) => hay.includes(kw))) continue;
    }
    const key = code || `${nameClean}|${dist.toFixed(2)}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const rawPhone = String(r[3] || '').trim();
    const rawEmail = String(r[4] || '').trim();
    const cat = String(r[5] || '').trim();
    out.push({
      code,
      name: nameClean,
      address: addrClean,
      phone: rawPhone === '-' || rawPhone === '0' || rawPhone === 'null' ? '' : rawPhone,
      email: rawEmail === '-' || rawEmail === 'null' ? '' : rawEmail,
      category: !cat || cat === 'null' ? 'Other' : cat,
      type: r[8] ? String(r[8]) : 'Blood Bank',
      stateId,
      distKm: Math.round(dist * 100) / 100,
    });
  }
  out.sort((a, b) => a.distKm - b.distKm);
  return out;
}

async function fetchJsonWithTimeout(url, timeoutMs = 12000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const cleaned = text.trim().replace(/[\u0000-\u001F\u007F]/g, ' ');
    return JSON.parse(cleaned);
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchLiveStateDistrictStock({ stateCode, districtCode = '-1', componentId = '12' }) {
  const params = new URLSearchParams({
    hmode: 'GETNEARBYSTOCKDETAILS',
    stateCode: String(stateCode),
    districtCode: String(districtCode),
    bloodGroup: 'all',
    bloodComponent: String(componentId),
    lang: '0',
  });
  const t0 = performance.now();
  const json = await fetchJsonWithTimeout(`${ERAKTKOSH_ENDPOINT}?${params.toString()}`, 16000);
  const latencyMs = Math.round(performance.now() - t0);
  const rows = Array.isArray(json?.data) ? json.data : [];

  const banks = [];
  for (const r of rows) {
    if (!Array.isArray(r) || r.length < 5) continue;
    const { name, address, phone, email } = parseContactBlock(r[1]);
    const units = parseStockHtml(r[3]);
    const rawUpd = String(r[4] || '');
    const isLive = /live_stock/i.test(rawUpd);
    const updated = isLive ? 'Live' : stripTags(rawUpd);
    const cat = String(r[2] || '').trim();
    banks.push({
      code: `${stateCode}-${normalizeBankName(name).slice(0, 18)}`,
      name,
      address,
      phone,
      email,
      category: !cat || cat === 'null' ? 'Other' : cat,
      type: r[5] ? String(r[5]) : 'Blood Bank',
      stateId: String(stateCode),
      distKm: null,
      isLive,
      updated,
      stock: Object.keys(units).length > 0 ? { [componentId]: units } : {},
    });
  }
  return { banks, latencyMs, fetchedAt: new Date().toISOString() };
}

/**
 * Direct live GPS radius query against official e-RaktKosh BLDAHIMS endpoints.
 * Returns nearby blood banks joined with live stock counts.
 */
export async function fetchLiveNearbyStock({ lat, lng, stateCode, allowedStates, neighborKeywords = [], componentId = '12', radiusKm = 15 }) {
  const t0 = performance.now();
  const nbParams = new URLSearchParams({
    hmode: 'GETNEARBYBLOODBANK',
    latitude: String(lat),
    longitude: String(lng),
    lang: '0',
  });
  const stParams = new URLSearchParams({
    hmode: 'GETNEARBYSTOCKDETAILS',
    stateCode: String(stateCode),
    districtCode: '-1',
    bloodGroup: 'all',
    bloodComponent: String(componentId),
    lang: '0',
  });

  const [nbJson, stJson] = await Promise.all([
    fetchJsonWithTimeout(`${ERAKTKOSH_ENDPOINT}?${nbParams.toString()}`, 18000),
    fetchJsonWithTimeout(`${ERAKTKOSH_ENDPOINT}?${stParams.toString()}`, 18000),
  ]);

  const nearby = filterNearbyByAllowedStates(nbJson?.data || [], allowedStates, Math.max(radiusKm, 15), stateCode, neighborKeywords);
  const extraStates = [...new Set(nearby.map((b) => b.stateId).filter((s) => s && s !== String(stateCode)))];

  const stockMaps = new Map();
  const indexStockRows = (sCode, rows) => {
    const byName = new Map();
    const byPhone = new Map();
    for (const r of rows || []) {
      if (!Array.isArray(r) || r.length < 5) continue;
      const { name, phone } = parseContactBlock(r[1]);
      const units = parseStockHtml(r[3]);
      const rawUpd = String(r[4] || '');
      const isLive = /live_stock/i.test(rawUpd);
      const updated = isLive ? 'Live' : stripTags(rawUpd);
      const rec = { units, isLive, updated };
      const nk = normalizeBankName(name);
      if (nk) byName.set(nk, rec);
      const pk = normalizePhoneDigits(phone);
      if (pk) byPhone.set(pk, rec);
    }
    stockMaps.set(String(sCode), { byName, byPhone });
  };

  indexStockRows(stateCode, stJson?.data || []);

  // Fetch neighbor border state stock (e.g., Haryana/UP near Delhi NCR) in parallel if present
  if (extraStates.length > 0) {
    await Promise.all(
      extraStates.slice(0, 3).map(async (esc) => {
        try {
          const p = new URLSearchParams({
            hmode: 'GETNEARBYSTOCKDETAILS',
            stateCode: esc,
            districtCode: '-1',
            bloodGroup: 'all',
            bloodComponent: String(componentId),
            lang: '0',
          });
          const j = await fetchJsonWithTimeout(`${ERAKTKOSH_ENDPOINT}?${p.toString()}`, 14000);
          indexStockRows(esc, j?.data || []);
        } catch {
          // Ignore optional border state error gracefully
        }
      })
    );
  }

  const banks = nearby.map((b) => {
    const sm = stockMaps.get(b.stateId);
    let rec = null;
    if (sm) {
      const nk = normalizeBankName(b.name);
      const pk = normalizePhoneDigits(b.phone);
      rec = sm.byName.get(nk) || (pk ? sm.byPhone.get(pk) : null);
      if (!rec && nk.length >= 12) {
        for (const [k, v] of sm.byName.entries()) {
          if (k.startsWith(nk.slice(0, 16)) || nk.startsWith(k.slice(0, 16))) {
            rec = v;
            break;
          }
        }
      }
    }
    return {
      ...b,
      isLive: rec?.isLive || false,
      updated: rec?.updated || '',
      stock: rec && Object.keys(rec.units).length > 0 ? { [componentId]: rec.units } : {},
    };
  });

  const latencyMs = Math.round(performance.now() - t0);
  return { banks, latencyMs, fetchedAt: new Date().toISOString() };
}

/**
 * Filter & summarize banks for selected blood group, component, radius, and donor compatibility.
 */
export function filterBloodBankResults(
  banks,
  { bloodGroup = 'all', componentId = '12', radiusKm = 10, availableOnly = true, includeCompatible = false } = {}
) {
  const targetGroups =
    bloodGroup === 'all'
      ? null
      : includeCompatible && COMPATIBLE_DONORS[bloodGroup]
      ? COMPATIBLE_DONORS[bloodGroup]
      : [bloodGroup];

  const rows = [];
  let totalUnits = 0;

  for (const bank of banks || []) {
    if (radiusKm && bank.distKm !== null && bank.distKm > radiusKm) continue;
    const compUnits = bank.stock?.[componentId] || {};
    let matchedUnits = 0;
    const matchedGroups = {};

    if (!targetGroups) {
      for (const [g, qty] of Object.entries(compUnits)) {
        if (qty > 0) {
          matchedGroups[g] = qty;
          matchedUnits += qty;
        }
      }
    } else {
      for (const g of targetGroups) {
        const qty = compUnits[g] || 0;
        if (qty > 0) {
          matchedGroups[g] = qty;
          matchedUnits += qty;
        }
      }
    }

    if (availableOnly && matchedUnits <= 0) continue;
    totalUnits += matchedUnits;
    rows.push({
      ...bank,
      matchedUnits,
      matchedGroups,
      hasExactGroup: bloodGroup === 'all' ? matchedUnits > 0 : (compUnits[bloodGroup] || 0) > 0,
      exactGroupUnits: bloodGroup === 'all' ? matchedUnits : compUnits[bloodGroup] || 0,
    });
  }

  rows.sort((a, b) => {
    if (bloodGroup !== 'all' && a.hasExactGroup !== b.hasExactGroup) {
      return a.hasExactGroup ? -1 : 1;
    }
    if (a.distKm !== null && b.distKm !== null) {
      if (Math.abs(a.distKm - b.distKm) > 0.05) return a.distKm - b.distKm;
    }
    return b.matchedUnits - a.matchedUnits;
  });

  return {
    rows,
    totalUnits,
    closestBank: rows[0] || null,
    targetGroups,
  };
}
