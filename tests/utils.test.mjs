import test from 'node:test';
import assert from 'node:assert/strict';

import {
  haversineKm,
  isValidIndiaCoords,
  resolveStateSlugsForCoords,
  resolveStateSlugsForPin,
  findNearestKendras,
  formatDistanceKm,
} from '../src/utils/geo.js';
import {
  rankMedicineMatches,
  computeSavingsBreakdown,
  computeBasketTotals,
} from '../src/utils/medicineSearch.js';
import {
  parseStockHtml,
  parseContactBlock,
  filterNearbyByAllowedStates,
  filterBloodBankResults,
  COMPATIBLE_DONORS,
} from '../src/utils/eraktkosh.js';

test('haversineKm computes Delhi to Mumbai ~1,148 km accurately', () => {
  const d = haversineKm(28.6139, 77.2090, 19.0760, 72.8777);
  assert.ok(d > 1130 && d < 1165, `Expected ~1148 km, got ${d}`);
});

test('isValidIndiaCoords validates geographic bounds', () => {
  assert.equal(isValidIndiaCoords(28.6139, 77.2090), true);
  assert.equal(isValidIndiaCoords(0, 0), false);
  assert.equal(isValidIndiaCoords(51.5, -0.1), false);
});

test('resolveStateSlugsForPin and coords resolve border states cleanly', () => {
  const mockIndex = {
    states: [
      { slug: 'delhi', bbox: [28.4, 76.8, 28.9, 77.35], center: [28.65, 77.15], pinPrefixes: ['110'] },
      { slug: 'haryana', bbox: [27.6, 74.4, 30.9, 77.6], center: [29.0, 76.0], pinPrefixes: ['122', '121'] },
      { slug: 'maharashtra', bbox: [15.6, 72.6, 22.0, 80.9], center: [19.5, 75.7], pinPrefixes: ['400', '411'] },
    ],
  };
  assert.deepEqual(resolveStateSlugsForPin(mockIndex, '110001'), ['delhi']);
  assert.deepEqual(resolveStateSlugsForPin(mockIndex, '400001'), ['maharashtra']);
  const delhiSlugs = resolveStateSlugsForCoords(mockIndex, 28.6139, 77.2090);
  assert.ok(delhiSlugs.includes('delhi'));
  assert.ok(delhiSlugs.includes('haryana'));
});

test('findNearestKendras sorts by distance and respects radiusKm', () => {
  const kendras = [
    { code: 'PMBJK001', address: 'Far', district: 'Central', pin: '110001', person: 'A', state: 'Delhi', lat: 28.80, lng: 77.20 },
    { code: 'PMBJK002', address: 'Near', district: 'New Delhi', pin: '110001', person: 'B', state: 'Delhi', lat: 28.62, lng: 77.21 },
  ];
  const res = findNearestKendras(kendras, 28.6139, 77.2090, { radiusKm: 10 });
  assert.equal(res.length, 1);
  assert.equal(res[0].code, 'PMBJK002');
  assert.equal(formatDistanceKm(0.45), '450 m');
});

test('rankMedicineMatches prioritizes exact curated brand and alias', () => {
  const items = [
    { brand: 'Paracetamol 650 Generic Co', comp: 'Paracetamol 650mg', gName: 'Paracetamol Tablets IP 650 mg', aliases: [], curated: false, savePct: 50 },
    { brand: 'Dolo 650 Tablet', comp: 'Paracetamol (650mg)', gName: 'Paracetamol Tablets IP 650 mg', aliases: ['dolo', 'dolo650'], curated: true, savePct: 54 },
    { brand: 'Pan 40 Tablet', comp: 'Pantoprazole (40mg)', gName: 'Pantoprazole Tablets IP 40 mg', aliases: ['pan 40'], curated: true, savePct: 88 },
  ];
  const ranked = rankMedicineMatches(items, 'dolo');
  assert.equal(ranked[0].brand, 'Dolo 650 Tablet');
});

test('computeSavingsBreakdown and computeBasketTotals compute accurate INR savings', () => {
  const sample = { bUnitPrice: 10, gUnitPrice: 2, gUnits: 10, gMrp: 20 };
  const s = computeSavingsBreakdown(sample, 30);
  assert.equal(s.bEquivPack, 100);
  assert.equal(s.packDiff, 80);
  assert.equal(s.savePct, 80);
  assert.equal(s.monthlySave, 240);
  assert.equal(s.annualSave, 2880);
  assert.equal(s.ratio, 5);

  const basket = computeBasketTotals([{ item: sample, qty: 30 }]);
  assert.equal(basket.totalBrand, 300);
  assert.equal(basket.totalGeneric, 60);
  assert.equal(basket.totalSavings, 240);
  assert.equal(basket.savingsPct, 80);
});

test('parseStockHtml and parseContactBlock extract structured e-RaktKosh data', () => {
  const units = parseStockHtml("<p class='text-success'>Available, A-Ve:1, A+Ve:4, O+Ve:12, B-Ve:0</p>");
  assert.deepEqual(units, { 'A-': 1, 'A+': 4, 'O+': 12 });
  assert.deepEqual(parseStockHtml("<p class='text-danger'><b>Whole Blood</b>Not Available"), {});

  const contact = parseContactBlock('AIIMS Blood Bank<br/>Ansari Nagar, New Delhi<br/>Phone: 01126593726 ,Fax: -, Email: bb@aiims.edu');
  assert.equal(contact.name, 'AIIMS Blood Bank');
  assert.equal(contact.phone, '01126593726');
  assert.equal(contact.email, 'bb@aiims.edu');
});

test('filterNearbyByAllowedStates strips dirty cross-state coordinates and distant neighbor cities', () => {
  const raw = [
    ['1', 'Bad Coord Bank', 'Jaipur', '123', '-', 'Private', '0.4', "<a href='stockAvailability.cnt?stateId=98&hospitalCode=999'>Stock</a>", 'Blood Bank'],
    ['2', 'IRCS NHQ', 'New Delhi', '1123711551', 'a@b.in', 'Red Cross', '0.57', "<a href='stockAvailability.cnt?stateId=97&hospitalCode=322'>Stock</a>", 'Blood Bank'],
    ['3', 'Far Delhi Bank', 'Outer Delhi', '456', '-', 'Govt.', '22.0', "<a href='stockAvailability.cnt?stateId=97&hospitalCode=444'>Stock</a>", 'Blood Bank'],
    ['4', 'Agra Blood Bank', 'Agra, Uttar Pradesh', '789', '-', 'Govt.', '1.9', "<a href='stockAvailability.cnt?stateId=99&hospitalCode=555'>Stock</a>", 'Blood Bank'],
    ['5', 'Noida District BB', 'Sector 30, Noida, Uttar Pradesh', '789', '-', 'Govt.', '8.2', "<a href='stockAvailability.cnt?stateId=99&hospitalCode=666'>Stock</a>", 'Blood Bank'],
  ];
  const clean = filterNearbyByAllowedStates(raw, ['97', '96', '99'], 10, '97', ['noida', 'ghaziabad', 'gurugram']);
  assert.deepEqual(clean.map((b) => b.code), ['322', '666']);
});

test('filterBloodBankResults supports exact and compatible donor filtering', () => {
  const banks = [
    { name: 'Bank A', distKm: 2.1, stock: { '12': { 'O-': 3, 'A+': 5 } } },
    { name: 'Bank B', distKm: 1.2, stock: { '12': { 'B-': 2 } } },
    { name: 'Bank C', distKm: 12.5, stock: { '12': { 'B-': 10 } } },
  ];
  const exactOnly = filterBloodBankResults(banks, { bloodGroup: 'B-', componentId: '12', radiusKm: 10, availableOnly: true, includeCompatible: false });
  assert.equal(exactOnly.rows.length, 1);
  assert.equal(exactOnly.rows[0].name, 'Bank B');

  const withCompat = filterBloodBankResults(banks, { bloodGroup: 'B-', componentId: '12', radiusKm: 10, availableOnly: true, includeCompatible: true });
  assert.deepEqual(COMPATIBLE_DONORS['B-'], ['B-', 'O-']);
  assert.equal(withCompat.rows.length, 2);
  assert.equal(withCompat.rows[0].name, 'Bank B');
  assert.equal(withCompat.totalUnits, 5);
});
