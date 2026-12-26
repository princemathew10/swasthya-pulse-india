export const POPULAR_QUERIES = [
  'Dolo 650',
  'Pan 40',
  'Augmentin 625',
  'Telma 40',
  'Atorva 10',
  'Glycomet 500',
  'Azithral 500',
  'Montair-LC',
  'Thyronorm 50',
  'Allegra 120',
];

function norm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Fast, deterministic ranking for branded medicine + alias + generic salt search.
 */
export function rankMedicineMatches(items, query, limit = 12) {
  if (!items?.length) return [];
  const rawQ = norm(query);
  if (!rawQ) {
    // Default view shows curated household brands first
    return items.filter((m) => m.curated).slice(0, limit);
  }
  const tokens = rawQ.split(' ').filter(Boolean);
  const scored = [];

  for (const item of items) {
    const bNorm = norm(item.brand);
    const cNorm = norm(item.comp);
    const gNorm = norm(item.gName);
    const aliases = (item.aliases || []).map(norm);

    let score = 0;
    if (bNorm === rawQ || aliases.includes(rawQ)) {
      score += 1000;
    } else if (bNorm.startsWith(rawQ)) {
      score += 650;
    } else if (aliases.some((a) => a.startsWith(rawQ))) {
      score += 600;
    } else if (bNorm.includes(rawQ)) {
      score += 420;
    } else if (aliases.some((a) => a.includes(rawQ))) {
      score += 380;
    } else if (cNorm.includes(rawQ) || gNorm.includes(rawQ)) {
      score += 240;
    } else if (tokens.length > 1) {
      const hay = `${bNorm} ${aliases.join(' ')} ${cNorm} ${gNorm}`;
      const hits = tokens.filter((t) => hay.includes(t)).length;
      if (hits === tokens.length) {
        score += 180 + hits * 15;
      } else if (hits > 0 && tokens.length >= 2 && hits >= tokens.length - 1) {
        score += 70;
      } else {
        continue;
      }
    } else {
      continue;
    }

    if (item.curated) score += 120;
    score += Math.min(item.savePct || 0, 95) * 0.5;
    scored.push({ score, item });
  }

  scored.sort((a, b) => b.score - a.score || a.item.brand.length - b.item.brand.length);
  return scored.slice(0, limit).map((x) => x.item);
}

/**
 * Compute pack-equivalent, monthly (30-day), and annual savings cleanly.
 */
export function computeSavingsBreakdown(item, unitsPerMonth = 30) {
  const bUnit = Number(item?.bUnitPrice || 0);
  const gUnit = Number(item?.gUnitPrice || 0);
  const refUnits = Number(item?.gUnits || 10);
  const bEquivPack = bUnit * refUnits;
  const gPack = Number(item?.gMrp || gUnit * refUnits);
  const packDiff = Math.max(0, bEquivPack - gPack);
  const pct = bUnit > 0 ? Math.max(0, ((bUnit - gUnit) / bUnit) * 100) : 0;

  const monthlyBrand = bUnit * unitsPerMonth;
  const monthlyGeneric = gUnit * unitsPerMonth;
  const monthlySave = Math.max(0, monthlyBrand - monthlyGeneric);

  return {
    refUnits,
    bEquivPack: round2(bEquivPack),
    gPack: round2(gPack),
    packDiff: round2(packDiff),
    savePct: Math.round(pct * 10) / 10,
    monthlyBrand: round2(monthlyBrand),
    monthlyGeneric: round2(monthlyGeneric),
    monthlySave: round2(monthlySave),
    annualSave: round2(monthlySave * 12),
    ratio: gUnit > 0 ? Math.round((bUnit / gUnit) * 10) / 10 : 1,
  };
}

/**
 * Compute combined totals for the user's Rx Prescription Basket.
 */
export function computeBasketTotals(basket) {
  let totalBrand = 0;
  let totalGeneric = 0;
  for (const entry of basket || []) {
    const qty = Number(entry.qty || entry.item.gUnits || 10);
    totalBrand += Number(entry.item.bUnitPrice || 0) * qty;
    totalGeneric += Number(entry.item.gUnitPrice || 0) * qty;
  }
  const savings = Math.max(0, totalBrand - totalGeneric);
  const pct = totalBrand > 0 ? (savings / totalBrand) * 100 : 0;
  return {
    count: (basket || []).length,
    totalBrand: round2(totalBrand),
    totalGeneric: round2(totalGeneric),
    totalSavings: round2(savings),
    annualSavings: round2(savings * 12),
    savingsPct: Math.round(pct * 10) / 10,
  };
}

export function formatINR(value) {
  const n = Number(value || 0);
  const hasFrac = Math.abs(n % 1) > 0.001;
  return `₹${n.toLocaleString('en-IN', {
    minimumFractionDigits: hasFrac ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

export function round2(val) {
  return Math.round(Number(val || 0) * 100) / 100;
}
