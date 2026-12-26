export const PRESET_CITIES = [
  { id: 'delhi', name: 'New Delhi', state: 'Delhi', lat: 28.6139, lng: 77.2090, stateCode: '97', allowedStates: ['97', '96', '99'], neighborKeywords: ['noida', 'ghaziabad', 'faridabad', 'gurgaon', 'gurugram', 'bahadurgarh', 'sonipat', 'palwal', 'sahibabad', 'indirapuram', 'vaishali', 'gautam buddh'], pin: '110001' },
  { id: 'mumbai', name: 'Mumbai', state: 'Maharashtra', lat: 19.0760, lng: 72.8777, stateCode: '27', allowedStates: ['27'], neighborKeywords: [], pin: '400001' },
  { id: 'bengaluru', name: 'Bengaluru', state: 'Karnataka', lat: 12.9716, lng: 77.5946, stateCode: '29', allowedStates: ['29'], neighborKeywords: [], pin: '560001' },
  { id: 'chennai', name: 'Chennai', state: 'Tamil Nadu', lat: 13.0827, lng: 80.2707, stateCode: '33', allowedStates: ['33'], neighborKeywords: [], pin: '600001' },
  { id: 'hyderabad', name: 'Hyderabad', state: 'Telangana', lat: 17.3850, lng: 78.4867, stateCode: '36', allowedStates: ['36'], neighborKeywords: [], pin: '500001' },
  { id: 'kolkata', name: 'Kolkata', state: 'West Bengal', lat: 22.5726, lng: 88.3639, stateCode: '19', allowedStates: ['19'], neighborKeywords: [], pin: '700001' },
  { id: 'pune', name: 'Pune', state: 'Maharashtra', lat: 18.5204, lng: 73.8567, stateCode: '27', allowedStates: ['27'], neighborKeywords: [], pin: '411001' },
  { id: 'ahmedabad', name: 'Ahmedabad', state: 'Gujarat', lat: 23.0225, lng: 72.5714, stateCode: '24', allowedStates: ['24'], neighborKeywords: [], pin: '380001' },
  { id: 'jaipur', name: 'Jaipur', state: 'Rajasthan', lat: 26.9124, lng: 75.7873, stateCode: '98', allowedStates: ['98'], neighborKeywords: [], pin: '302001' },
  { id: 'lucknow', name: 'Lucknow', state: 'Uttar Pradesh', lat: 26.8467, lng: 80.9462, stateCode: '99', allowedStates: ['99'], neighborKeywords: [], pin: '226001' },
  { id: 'kochi', name: 'Kochi', state: 'Kerala', lat: 9.9312, lng: 76.2673, stateCode: '32', allowedStates: ['32'], neighborKeywords: [], pin: '682001' },
  { id: 'chandigarh', name: 'Chandigarh', state: 'Chandigarh', lat: 30.7333, lng: 76.7794, stateCode: '94', allowedStates: ['94', '96', '93'], neighborKeywords: ['mohali', 'panchkula', 'sas nagar', 'zirakpur', 'kharar', 'dera bassi', 'sahibzada'], pin: '160001' },
];

export function isValidIndiaCoords(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat > 6.0 && lat < 38.0 && lng > 68.0 && lng < 98.0;
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function formatDistanceKm(km) {
  if (!Number.isFinite(km)) return '—';
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1)} km`;
}

/**
 * Given a lat/lng and optional padding in degrees (~0.35° ≈ 38 km),
 * return all state shard slugs whose bounding box overlaps the search point.
 */
export function resolveStateSlugsForCoords(kendraIndex, lat, lng, padDeg = 0.35) {
  if (!kendraIndex?.states?.length || !isValidIndiaCoords(lat, lng)) return [];
  const matches = [];
  for (const st of kendraIndex.states) {
    const [minLat, minLng, maxLat, maxLng] = st.bbox || [];
    if (
      lat >= minLat - padDeg &&
      lat <= maxLat + padDeg &&
      lng >= minLng - padDeg &&
      lng <= maxLng + padDeg
    ) {
      matches.push(st.slug);
    }
  }
  if (matches.length > 0) return matches.slice(0, 4);
  // Fallback to nearest state center
  let bestSlug = kendraIndex.states[0].slug;
  let bestDist = Infinity;
  for (const st of kendraIndex.states) {
    const d = haversineKm(lat, lng, st.center[0], st.center[1]);
    if (d < bestDist) {
      bestDist = d;
      bestSlug = st.slug;
    }
  }
  return [bestSlug];
}

/**
 * Resolve state shard slug(s) for a 6-digit Indian PIN code using exact 3-digit prefixes.
 */
export function resolveStateSlugsForPin(kendraIndex, pin) {
  const digits = String(pin || '').replace(/\D/g, '');
  if (!kendraIndex?.states?.length || digits.length < 3) return [];
  const prefix3 = digits.slice(0, 3);
  const exact = kendraIndex.states.filter((st) => st.pinPrefixes?.includes(prefix3)).map((st) => st.slug);
  if (exact.length > 0) return exact;
  // Soft fallback to 2-digit prefix
  const prefix2 = digits.slice(0, 2);
  return kendraIndex.states
    .filter((st) => st.pinPrefixes?.some((p) => p.startsWith(prefix2)))
    .map((st) => st.slug)
    .slice(0, 3);
}

/**
 * Unpack compact array-of-arrays Kendra shard into objects.
 */
export function unpackKendraShard(shard) {
  if (!shard?.rows) return [];
  const state = shard.state || '';
  return shard.rows.map((r) => ({
    code: r[0],
    person: r[1],
    phone: r[2],
    address: r[3],
    district: r[4],
    pin: r[5],
    lat: r[6],
    lng: r[7],
    state,
  }));
}

/**
 * Return nearest Kendras to (lat, lng) sorted by distance, optionally filtered by radiusKm.
 */
export function findNearestKendras(kendras, lat, lng, { radiusKm = null, limit = 50, query = '' } = {}) {
  const q = String(query || '').trim().toLowerCase();
  const list = [];
  for (const k of kendras) {
    if (q) {
      const hay = `${k.code} ${k.address} ${k.district} ${k.pin} ${k.person} ${k.state}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }
    const distKm = isValidIndiaCoords(lat, lng) ? haversineKm(lat, lng, k.lat, k.lng) : null;
    if (radiusKm && distKm !== null && distKm > radiusKm) continue;
    list.push({ ...k, distKm });
  }
  list.sort((a, b) => {
    if (a.distKm !== null && b.distKm !== null) return a.distKm - b.distKm;
    return a.district.localeCompare(b.district) || a.code.localeCompare(b.code);
  });
  return limit ? list.slice(0, limit) : list;
}

/**
 * Find the closest preset metro for instant blood snapshot fallback & allowed neighbor states.
 */
export function findClosestMetro(lat, lng) {
  let best = PRESET_CITIES[0];
  let bestDist = Infinity;
  for (const c of PRESET_CITIES) {
    const d = haversineKm(lat, lng, c.lat, c.lng);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return { metro: best, distanceKm: bestDist };
}

export function buildGoogleMapsUrl(lat, lng, label = '') {
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(label)}`;
}
