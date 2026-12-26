import React, { useMemo, useState, useRef, useEffect } from 'react';
import {
  Search,
  X,
  MapPin,
  Navigation,
  Phone,
  Plus,
  Trash2,
  AlertTriangle,
  Check,
  Copy,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  Loader2,
} from 'lucide-react';
import {
  POPULAR_QUERIES,
  rankMedicineMatches,
  computeSavingsBreakdown,
  computeBasketTotals,
  formatINR,
} from '../utils/medicineSearch.js';
import {
  PRESET_CITIES,
  findNearestKendras,
  formatDistanceKm,
  buildGoogleMapsUrl,
} from '../utils/geo.js';

export default function ComparatorPage({
  brandData,
  productData,
  userLocation,
  onSelectCity,
  onUseGps,
  onSearchPin,
  gpsLoading,
  loadedKendras,
  kendraLoading,
  basket,
  onAddToBasket,
  onRemoveFromBasket,
  onUpdateBasketQty,
  onClearBasket,
  onOpenKendraLocator,
  totalActiveKendras,
}) {
  const [query, setQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);
  const [monthlyUnits, setMonthlyUnits] = useState(30);
  const [pinInput, setPinInput] = useState('');
  const [pinMsg, setPinMsg] = useState('');
  const [copiedBasket, setCopiedBasket] = useState(false);

  // Catalog explorer state
  const [catalogMode, setCatalogMode] = useState('matched'); // 'matched' | 'pmbjp'
  const [groupFilter, setGroupFilter] = useState('all');
  const [catalogQuery, setCatalogQuery] = useState('');
  const [sortBy, setSortBy] = useState('savings'); // 'savings' | 'mrp_asc' | 'name'
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const searchWrapRef = useRef(null);

  useEffect(() => {
    if (!selectedItem && brandData?.items?.length) {
      const def =
        brandData.items.find((x) => x.brand.toLowerCase().includes('augmentin 625')) ||
        brandData.items.find((x) => x.brand.toLowerCase().includes('dolo 650')) ||
        brandData.items[0];
      setSelectedItem(def);
    }
  }, [brandData, selectedItem]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const suggestions = useMemo(
    () => rankMedicineMatches(brandData?.items || [], query, 12),
    [brandData, query]
  );

  const breakdown = useMemo(
    () => (selectedItem ? computeSavingsBreakdown(selectedItem, monthlyUnits) : null),
    [selectedItem, monthlyUnits]
  );

  const sameGenericBrands = useMemo(() => {
    if (!selectedItem || !brandData?.items) return [];
    return brandData.items
      .filter((x) => x.gCode === selectedItem.gCode && x.brand !== selectedItem.brand)
      .slice(0, 6);
  }, [selectedItem, brandData]);

  const nearestKendras = useMemo(() => {
    if (!loadedKendras?.length) return [];
    return findNearestKendras(loadedKendras, userLocation.lat, userLocation.lng, { limit: 3 });
  }, [loadedKendras, userLocation.lat, userLocation.lng]);

  const basketTotals = useMemo(() => computeBasketTotals(basket), [basket]);

  const groups = useMemo(() => {
    if (catalogMode === 'pmbjp') {
      return (productData?.groups || []).slice(0, 14).map((g) => g.name);
    }
    const counts = new Map();
    for (const m of brandData?.items || []) {
      const c = m.cat || 'General';
      counts.set(c, (counts.get(c) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map((e) => e[0]);
  }, [catalogMode, brandData, productData]);

  const catalogRows = useMemo(() => {
    const q = catalogQuery.trim().toLowerCase();
    if (catalogMode === 'matched') {
      let arr = (brandData?.items || []).filter((m) => {
        if (groupFilter !== 'all' && m.cat !== groupFilter) return false;
        if (q) {
          const hay = `${m.brand} ${m.comp} ${m.gName} ${m.mfr}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      if (sortBy === 'savings') arr = [...arr].sort((a, b) => b.savePct - a.savePct);
      else if (sortBy === 'mrp_asc') arr = [...arr].sort((a, b) => a.gMrp - b.gMrp);
      else arr = [...arr].sort((a, b) => a.brand.localeCompare(b.brand));
      return arr;
    } else {
      let arr = (productData?.items || []).filter((p) => {
        if (p.mrp <= 0) return false;
        if (groupFilter !== 'all' && p.group !== groupFilter) return false;
        if (q) {
          const hay = `${p.name} ${p.group} ${p.code}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      if (sortBy === 'mrp_asc') arr = [...arr].sort((a, b) => a.mrp - b.mrp);
      else arr = [...arr].sort((a, b) => a.name.localeCompare(b.name));
      return arr;
    }
  }, [catalogMode, brandData, productData, groupFilter, catalogQuery, sortBy]);

  const totalPages = Math.max(1, Math.ceil(catalogRows.length / pageSize));
  const pagedRows = catalogRows.slice((page - 1) * pageSize, page * pageSize);

  const handlePickSuggestion = (item) => {
    setSelectedItem(item);
    setQuery(item.brand);
    setDropdownOpen(false);
  };

  const handleQuickChip = (term) => {
    setQuery(term);
    const ranked = rankMedicineMatches(brandData?.items || [], term, 1);
    if (ranked.length > 0) {
      setSelectedItem(ranked[0]);
      setDropdownOpen(false);
    } else {
      setDropdownOpen(true);
    }
  };

  const handlePinSubmit = async (e) => {
    e.preventDefault();
    const digits = pinInput.replace(/\D/g, '');
    if (digits.length !== 6) {
      setPinMsg('Enter a valid 6-digit Indian PIN code.');
      return;
    }
    setPinMsg('Locating…');
    const res = await onSearchPin(digits);
    setPinMsg(res.ok ? `Showing stores near PIN ${digits}` : res.error || 'PIN not found');
  };

  const handleCopyBasket = () => {
    const lines = [
      'Jan Aushadhi Pharmacist List (SwasthyaSetu)',
      '-------------------------------------------',
      ...basket.map(
        (e) =>
          `• ${e.item.brand} -> ${e.item.gName} (Code #${e.item.gCode}) | Qty: ${e.qty} | Brand: ${formatINR(e.item.bUnitPrice * e.qty)} vs PMBJP: ${formatINR(e.item.gUnitPrice * e.qty)}`
      ),
      '-------------------------------------------',
      `Total Branded: ${formatINR(basketTotals.totalBrand)} | Total Jan Aushadhi: ${formatINR(basketTotals.totalGeneric)} | Savings: ${formatINR(basketTotals.totalSavings)} (${basketTotals.savingsPct}%)`,
      'Note: Confirm exact salt, strength, and release form with doctor/pharmacist before dispensing.',
    ];
    navigator.clipboard?.writeText(lines.join('\n')).then(() => {
      setCopiedBasket(true);
      setTimeout(() => setCopiedBasket(false), 2000);
    });
  };

  const isInBasket = selectedItem && basket.some((b) => b.item.brand === selectedItem.brand);

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <h1>Jan Aushadhi &amp; Generic Medicine Price Comparator</h1>
          <p className="page-lead">
            Type any branded medicine name to match its exact official PMBJP generic equivalent, pack-normalized price difference, and the nearest active Pradhan Mantri Bhartiya Janaushadhi Kendra.
          </p>
        </div>
        <div className="header-meta">
          <span className="badge badge-teal mono">
            {brandData?.totalMatchedBrands?.toLocaleString('en-IN') ?? '—'} Brands Matched
          </span>
          <span className="badge badge-neutral mono">
            {productData?.pricedProducts?.toLocaleString('en-IN') ?? '—'} Official PMBJP Drugs
          </span>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <section className="kpi-strip" aria-label="Jan Aushadhi catalog summary">
        <div className="kpi-card">
          <span className="kpi-label">Avg. Generic Savings</span>
          <span className="kpi-value teal">{brandData?.avgSavingsPct ?? '—'}%</span>
          <span className="kpi-sub">Normalized per-unit comparison</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Active PMBJK Kendras</span>
          <span className="kpi-value">{totalActiveKendras ? totalActiveKendras.toLocaleString('en-IN') : '—'}</span>
          <span className="kpi-sub">Across 36 States &amp; UTs</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Generics Matched</span>
          <span className="kpi-value">{brandData?.uniqueGenericsCovered?.toLocaleString('en-IN') ?? '—'}</span>
          <span className="kpi-sub">Strict salt + strength + form</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Selected Location</span>
          <span className="kpi-value" style={{ fontSize: '1.12rem' }}>{userLocation.label}</span>
          <span className="kpi-sub">
            {nearestKendras[0]
              ? `Nearest store ${formatDistanceKm(nearestKendras[0].distKm)}`
              : kendraLoading
              ? 'Loading state Kendras…'
              : 'Set city or PIN'}
          </span>
        </div>
      </section>

      {/* Search & Location Hero */}
      <section className="search-hero" aria-label="Medicine search">
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="search-wrap" ref={searchWrapRef}>
            <Search size={19} className="search-icon" aria-hidden="true" />
            <label htmlFor="medicine-search-input" className="sr-only">
              Search branded medicine name or generic salt
            </label>
            <input
              id="medicine-search-input"
              type="text"
              className="input input-lg"
              style={{ width: '100%' }}
              placeholder="Search branded medicine (e.g. Dolo 650, Pan 40, Augmentin 625, Telma 40)…"
              value={query}
              onFocus={() => setDropdownOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setDropdownOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && suggestions.length > 0) {
                  handlePickSuggestion(suggestions[0]);
                } else if (e.key === 'Escape') {
                  setDropdownOpen(false);
                }
              }}
            />
            {query && (
              <button
                id="medicine-search-clear"
                type="button"
                className="search-clear"
                aria-label="Clear search"
                onClick={() => {
                  setQuery('');
                  setDropdownOpen(true);
                }}
              >
                <X size={14} />
              </button>
            )}

            {dropdownOpen && (
              <div className="autocomplete-menu" role="listbox" aria-label="Medicine matches">
                {suggestions.length === 0 ? (
                  <div style={{ padding: '14px 12px', color: 'var(--ink-muted)', fontSize: '0.88rem' }}>
                    No exact PMBJP match found for “{query}”. Try typing the generic salt (e.g., <em>Paracetamol 650</em> or <em>Metformin 500</em>).
                  </div>
                ) : (
                  suggestions.map((m) => (
                    <button
                      key={`${m.brand}-${m.gCode}`}
                      type="button"
                      className="autocomplete-item"
                      onClick={() => handlePickSuggestion(m)}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div className="ac-title">
                          {m.brand}{' '}
                          {m.nti && (
                            <span className="badge badge-crimson" style={{ marginLeft: 4, padding: '1px 6px', fontSize: '0.68rem' }}>
                              NTI
                            </span>
                          )}
                        </div>
                        <div className="ac-sub">
                          {m.comp} • {m.bPack} • {m.mfr}
                        </div>
                      </div>
                      <div className="ac-right">
                        <div className="ac-save">Save {m.savePct}%</div>
                        <div className="ac-price">PMBJP {formatINR(m.gMrp)}/{m.gPack}</div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        <div className="chip-row" style={{ marginTop: 12 }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--ink-muted)' }}>Popular:</span>
          {POPULAR_QUERIES.map((term) => (
            <button
              key={term}
              type="button"
              className={`chip ${selectedItem?.brand?.toLowerCase().includes(term.toLowerCase()) ? 'active' : ''}`}
              onClick={() => handleQuickChip(term)}
            >
              {term}
            </button>
          ))}
        </div>

        <div id="comparator-location-bar" className="location-bar">
          <span className="location-label">
            <MapPin size={14} /> Nearest Kendras near:
          </span>
          <select
            id="comparator-city-select"
            className="select"
            style={{ height: 36, fontSize: '0.84rem' }}
            aria-label="Choose preset city"
            value={PRESET_CITIES.some((c) => c.id === userLocation.cityId) ? userLocation.cityId : ''}
            onChange={(e) => {
              const city = PRESET_CITIES.find((c) => c.id === e.target.value);
              if (city) {
                onSelectCity(city);
                setPinMsg('');
              }
            }}
          >
            {!PRESET_CITIES.some((c) => c.id === userLocation.cityId) && (
              <option value="">{userLocation.label}</option>
            )}
            {PRESET_CITIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.state})
              </option>
            ))}
          </select>

          <form onSubmit={handlePinSubmit} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <label htmlFor="comparator-pin-input" className="sr-only">6-digit PIN code</label>
            <input
              id="comparator-pin-input"
              type="text"
              inputMode="numeric"
              maxLength={6}
              placeholder="PIN code"
              className="input mono"
              style={{ height: 36, width: 108, fontSize: '0.84rem' }}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
            />
            <button id="comparator-pin-btn" type="submit" className="btn btn-sm" style={{ height: 36 }}>
              Go
            </button>
          </form>

          <button
            id="comparator-gps-btn"
            type="button"
            className="btn btn-sm"
            style={{ height: 36 }}
            disabled={gpsLoading}
            onClick={onUseGps}
          >
            {gpsLoading ? <Loader2 size={14} className="spin" /> : <Navigation size={14} />}
            Use GPS
          </button>

          {pinMsg && <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>{pinMsg}</span>}
        </div>
      </section>

      {/* Main Side-by-Side Comparison Card */}
      {selectedItem && breakdown && (
        <section className="panel panel-pad" id="comparison-result-card" aria-label="Price comparison result">
          <div className="panel-header" style={{ marginBottom: 4 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <h2 style={{ fontSize: '1.2rem' }}>{selectedItem.brand}</h2>
                <span className="badge badge-neutral">{selectedItem.cat}</span>
                <span className="badge badge-blue">{selectedItem.form} • {selectedItem.rel}</span>
                {selectedItem.nti && (
                  <span className="badge badge-crimson">
                    <ShieldAlert size={12} /> Narrow Therapeutic Index
                  </span>
                )}
              </div>
              <p style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)', marginTop: 4 }}>
                Active salt composition: <strong>{selectedItem.comp}</strong>
              </p>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <button
                id="btn-add-basket"
                type="button"
                className={`btn ${isInBasket ? 'btn-sm' : 'btn-primary btn-sm'}`}
                onClick={() => onAddToBasket(selectedItem, monthlyUnits)}
              >
                {isInBasket ? <Check size={15} /> : <Plus size={15} />}
                {isInBasket ? 'In Rx Basket' : 'Add to Rx Basket'}
              </button>
            </div>
          </div>

          {selectedItem.nti && (
            <div className="callout callout-danger" role="alert">
              <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>Doctor Consultation Required (Narrow Therapeutic Index):</strong> Small differences in brand formulation of <em>{selectedItem.comp}</em> can alter blood levels or thyroid control. <strong>Do not switch brands without your doctor&apos;s explicit approval</strong> and follow-up monitoring.
              </div>
            </div>
          )}

          <div className="compare-grid">
            <div className="compare-side">
              <span className="compare-kind">Branded Reference Medicine</span>
              <div className="compare-name">{selectedItem.brand}</div>
              <div className="compare-detail">{selectedItem.mfr}</div>
              <div className="compare-price mono">{formatINR(breakdown.bEquivPack)}</div>
              <div className="compare-detail mono">
                {formatINR(selectedItem.bUnitPrice)} / unit • equiv. for {breakdown.refUnits} {selectedItem.unitType === 'count' ? 'units' : selectedItem.unitType}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', marginTop: 2 }}>
                Retail pack listed: {selectedItem.bPack} at {formatINR(selectedItem.bMrp)}
              </div>
            </div>

            <div className="compare-vs">vs</div>

            <div className="compare-side generic">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span className="compare-kind">Official PMBJP Generic</span>
                <span className="badge badge-teal mono">Code #{selectedItem.gCode}</span>
              </div>
              <div className="compare-name">{selectedItem.gName}</div>
              <div className="compare-detail">Pradhan Mantri Bhartiya Janaushadhi Pariyojana</div>
              <div className="compare-price mono">{formatINR(breakdown.gPack)}</div>
              <div className="compare-detail mono">
                {formatINR(selectedItem.gUnitPrice)} / unit • official pack of {selectedItem.gPack}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--teal-dark)', marginTop: 2 }}>
                WHO-GMP certified supply • {selectedItem.gGroup}
              </div>
            </div>
          </div>

          {/* Visual Proportion Bar + Chronic Savings Estimator */}
          <div className="savings-bar-block">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <span style={{ fontWeight: 700, fontSize: '0.96rem', color: 'var(--emerald)' }}>
                  You save {formatINR(breakdown.packDiff)} per equivalent pack ({breakdown.savePct}% lower)
                </span>
                <span style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', marginLeft: 8 }}>
                  • {breakdown.ratio}× more affordable per unit
                </span>
              </div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '0.82rem' }}>
                <label htmlFor="monthly-units-select" style={{ color: 'var(--ink-secondary)', fontWeight: 600 }}>
                  Usage estimator:
                </label>
                <select
                  id="monthly-units-select"
                  className="select"
                  style={{ height: 32, fontSize: '0.8rem' }}
                  value={monthlyUnits}
                  onChange={(e) => setMonthlyUnits(Number(e.target.value))}
                >
                  <option value={10}>10 units (short course)</option>
                  <option value={15}>15 units / mo</option>
                  <option value={30}>30 units / mo (daily)</option>
                  <option value={60}>60 units / mo (twice daily)</option>
                  <option value={100}>100 ml/gm pack</option>
                </select>
              </div>
            </div>

            <div className="savings-track" aria-hidden="true">
              <div
                className="savings-fill-generic"
                style={{ width: `${Math.max(4, Math.min(100, 100 - breakdown.savePct))}%` }}
              />
            </div>

            <div className="savings-metrics">
              <div style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                Est. monthly: Brand <strong className="mono">{formatINR(breakdown.monthlyBrand)}</strong> → Jan Aushadhi{' '}
                <strong className="mono" style={{ color: 'var(--teal-dark)' }}>{formatINR(breakdown.monthlyGeneric)}</strong>
              </div>
              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: '0.86rem' }}>
                <span>
                  Monthly saved: <strong className="mono" style={{ color: 'var(--emerald)' }}>{formatINR(breakdown.monthlySave)}</strong>
                </span>
                <span>
                  Annual saved: <strong className="mono" style={{ color: 'var(--emerald)' }}>{formatINR(breakdown.annualSave)}</strong>
                </span>
              </div>
            </div>
          </div>

          {!selectedItem.nti && (
            <div className="callout callout-info">
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                Verify exact salt strength, release form (<strong>{selectedItem.rel}</strong>), and stock availability with your prescribing doctor or the Kendra pharmacist before purchase.
              </div>
            </div>
          )}

          {sameGenericBrands.length > 0 && (
            <div style={{ marginTop: 14, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--ink-muted)' }}>
                Other brands with same composition:
              </span>
              {sameGenericBrands.map((b) => (
                <button
                  key={b.brand}
                  type="button"
                  className="chip"
                  style={{ fontSize: '0.76rem', padding: '3px 10px' }}
                  onClick={() => handlePickSuggestion(b)}
                >
                  {b.brand} ({formatINR(b.bUnitPrice)}/u)
                </button>
              ))}
            </div>
          )}

          {/* Nearest 3 Active PMBJK Kendras Inline */}
          <div style={{ marginTop: 22, paddingTop: 18, borderTop: '1px solid var(--border)' }}>
            <div className="panel-header" style={{ marginBottom: 4 }}>
              <h3 style={{ fontSize: '1rem', display: 'flex', alignItems: 'center', gap: 7 }}>
                <MapPin size={17} color="var(--teal)" />
                Nearest Active Jan Aushadhi Kendras ({userLocation.label})
              </h3>
              <button
                id="btn-view-all-kendras"
                type="button"
                className="btn btn-sm"
                onClick={onOpenKendraLocator}
              >
                Open Full Map &amp; Locator <ArrowRight size={14} />
              </button>
            </div>

            {kendraLoading ? (
              <div style={{ padding: '18px 0', color: 'var(--ink-muted)', display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.88rem' }}>
                <Loader2 size={16} className="spin" /> Loading active Kendras for your region…
              </div>
            ) : nearestKendras.length === 0 ? (
              <div style={{ padding: '14px 0', color: 'var(--ink-muted)', fontSize: '0.88rem' }}>
                No Kendras loaded yet. Try selecting a city or entering a 6-digit PIN code above.
              </div>
            ) : (
              <div className="kendra-mini-grid">
                {nearestKendras.map((k) => (
                  <div key={k.code} className="kendra-mini-card">
                    <div className="kendra-mini-top">
                      <span className="kendra-code">{k.code}</span>
                      <span className="badge badge-emerald mono">{formatDistanceKm(k.distKm)}</span>
                    </div>
                    <div className="kendra-addr">{k.address || `${k.district}, ${k.state}`}</div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                      {k.district}, {k.state} {k.pin ? `• ${k.pin}` : ''}
                    </div>
                    <div className="kendra-actions">
                      {k.phone && (
                        <a href={`tel:${k.phone}`} className="btn btn-sm" style={{ padding: '5px 10px', fontSize: '0.76rem' }}>
                          <Phone size={12} /> {k.phone}
                        </a>
                      )}
                      <a
                        href={buildGoogleMapsUrl(k.lat, k.lng, k.address)}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-sm"
                        style={{ padding: '5px 10px', fontSize: '0.76rem' }}
                      >
                        Directions <ArrowRight size={12} />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Rx Prescription Basket */}
      {basket.length > 0 && (
        <section className="panel panel-pad basket-panel" id="rx-basket-panel" aria-label="Prescription savings basket">
          <div className="panel-header" style={{ marginBottom: 4 }}>
            <h2 className="panel-title">Prescription Savings Basket ({basket.length})</h2>
            <div style={{ display: 'flex', gap: 8 }}>
              <button id="btn-copy-basket" type="button" className="btn btn-sm" onClick={handleCopyBasket}>
                {copiedBasket ? <Check size={14} /> : <Copy size={14} />}
                {copiedBasket ? 'Copied!' : 'Copy Pharmacist List'}
              </button>
              <button id="btn-clear-basket" type="button" className="btn btn-ghost btn-sm" onClick={onClearBasket}>
                Clear
              </button>
            </div>
          </div>

          <div className="basket-items">
            {basket.map((entry) => (
              <div key={entry.item.brand} className="basket-row">
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                    {entry.item.brand}{' '}
                    <span style={{ color: 'var(--ink-muted)', fontWeight: 400 }}>→ Code #{entry.item.gCode}</span>
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>{entry.item.gName}</div>
                </div>
                <select
                  className="select"
                  style={{ height: 32, fontSize: '0.8rem' }}
                  aria-label={`Quantity for ${entry.item.brand}`}
                  value={entry.qty}
                  onChange={(e) => onUpdateBasketQty(entry.item.brand, Number(e.target.value))}
                >
                  {[10, 15, 20, 30, 60, 90].map((q) => (
                    <option key={q} value={q}>
                      {q} units
                    </option>
                  ))}
                </select>
                <div className="mono" style={{ textAlign: 'right', fontSize: '0.84rem' }}>
                  <span style={{ color: 'var(--ink-muted)', textDecoration: 'line-through', marginRight: 8 }}>
                    {formatINR(entry.item.bUnitPrice * entry.qty)}
                  </span>
                  <strong style={{ color: 'var(--teal-dark)' }}>
                    {formatINR(entry.item.gUnitPrice * entry.qty)}
                  </strong>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-label={`Remove ${entry.item.brand}`}
                  onClick={() => onRemoveFromBasket(entry.item.brand)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>

          <div className="basket-totals">
            <div>
              <div className="kpi-label">Branded Total</div>
              <div className="mono" style={{ fontSize: '1.15rem', fontWeight: 700 }}>{formatINR(basketTotals.totalBrand)}</div>
            </div>
            <div>
              <div className="kpi-label">Jan Aushadhi Total</div>
              <div className="mono" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--teal-dark)' }}>{formatINR(basketTotals.totalGeneric)}</div>
            </div>
            <div>
              <div className="kpi-label">Basket Savings</div>
              <div className="mono" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--emerald)' }}>
                {formatINR(basketTotals.totalSavings)} ({basketTotals.savingsPct}%)
              </div>
            </div>
            <div>
              <div className="kpi-label">If Monthly (×12)</div>
              <div className="mono" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--emerald)' }}>
                {formatINR(basketTotals.annualSavings)}/yr
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Browsable Catalog Explorer */}
      <section className="panel" style={{ marginTop: 22 }} aria-label="Full medicine catalog explorer">
        <div className="panel-pad" style={{ paddingBottom: 14 }}>
          <div className="panel-header" style={{ marginBottom: 12 }}>
            <h2 className="panel-title">Browse Official Medicine Catalog</h2>
            <div className="mode-toggle" role="tablist">
              <button
                id="catalog-mode-matched"
                type="button"
                role="tab"
                aria-selected={catalogMode === 'matched'}
                className={catalogMode === 'matched' ? 'active' : ''}
                onClick={() => {
                  setCatalogMode('matched');
                  setGroupFilter('all');
                  setPage(1);
                }}
              >
                Branded vs Generic ({brandData?.totalMatchedBrands?.toLocaleString('en-IN') ?? 0})
              </button>
              <button
                id="catalog-mode-pmbjp"
                type="button"
                role="tab"
                aria-selected={catalogMode === 'pmbjp'}
                className={catalogMode === 'pmbjp' ? 'active' : ''}
                onClick={() => {
                  setCatalogMode('pmbjp');
                  setGroupFilter('all');
                  setSortBy('name');
                  setPage(1);
                }}
              >
                All PMBJP Drugs ({productData?.pricedProducts?.toLocaleString('en-IN') ?? 0})
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              id="catalog-filter-input"
              type="text"
              className="input"
              style={{ flex: 1, minWidth: 220, height: 38 }}
              placeholder={catalogMode === 'matched' ? 'Filter brand, salt, or manufacturer…' : 'Filter PMBJP generic name or drug code…'}
              value={catalogQuery}
              onChange={(e) => {
                setCatalogQuery(e.target.value);
                setPage(1);
              }}
            />
            <select
              id="catalog-group-select"
              className="select"
              style={{ height: 38, fontSize: '0.85rem', maxWidth: 240 }}
              aria-label="Filter by therapeutic group"
              value={groupFilter}
              onChange={(e) => {
                setGroupFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All Categories</option>
              {groups.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
            <select
              id="catalog-sort-select"
              className="select"
              style={{ height: 38, fontSize: '0.85rem' }}
              aria-label="Sort catalog"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              {catalogMode === 'matched' && <option value="savings">Sort: Highest Savings %</option>}
              <option value="mrp_asc">Sort: Lowest PMBJP MRP</option>
              <option value="name">Sort: A–Z</option>
            </select>
          </div>
        </div>

        <div className="table-wrap">
          {catalogMode === 'matched' ? (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Branded Medicine</th>
                  <th>Official PMBJP Generic</th>
                  <th className="right">Brand / unit</th>
                  <th className="right">PMBJP / unit</th>
                  <th className="right">Savings</th>
                  <th className="right">Action</th>
                </tr>
              </thead>
              <tbody>
                {pagedRows.map((m) => (
                  <tr key={`${m.brand}-${m.gCode}`}>
                    <td>
                      <div style={{ fontWeight: 600 }}>
                        {m.brand}{' '}
                        {m.nti && <span className="badge badge-crimson" style={{ padding: '1px 6px', fontSize: '0.66rem' }}>NTI</span>}
                      </div>
                      <div style={{ fontSize: '0.77rem', color: 'var(--ink-muted)' }}>{m.comp} • {m.mfr}</div>
                    </td>
                    <td>
                      <div style={{ fontSize: '0.84rem' }}>{m.gName}</div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                        <span className="mono">#{m.gCode}</span> • {m.gPack} ({formatINR(m.gMrp)})
                      </div>
                    </td>
                    <td className="right mono">{formatINR(m.bUnitPrice)}</td>
                    <td className="right mono" style={{ color: 'var(--teal-dark)', fontWeight: 600 }}>{formatINR(m.gUnitPrice)}</td>
                    <td className="right">
                      <span className="badge badge-emerald mono">-{m.savePct}%</span>
                    </td>
                    <td className="right">
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          setSelectedItem(m);
                          setQuery(m.brand);
                          window.scrollTo({ top: 180, behavior: 'smooth' });
                        }}
                      >
                        Compare
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Generic Formulation</th>
                  <th>Category</th>
                  <th>Pack Size</th>
                  <th className="right">Official MRP</th>
                </tr>
              </thead>
              <tbody>
                {pagedRows.map((p) => (
                  <tr key={p.code}>
                    <td className="mono" style={{ color: 'var(--teal-dark)', fontWeight: 600 }}>#{p.code}</td>
                    <td>
                      <span style={{ fontWeight: 500 }}>{p.name}</span>{' '}
                      {p.nti && <span className="badge badge-crimson" style={{ padding: '1px 6px', fontSize: '0.66rem' }}>NTI</span>}
                    </td>
                    <td style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>{p.group}</td>
                    <td className="mono" style={{ fontSize: '0.82rem' }}>{p.packSize}</td>
                    <td className="right mono" style={{ fontWeight: 700, color: 'var(--teal-dark)' }}>{formatINR(p.mrp)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="pagination">
          <span>
            Showing {catalogRows.length === 0 ? 0 : (page - 1) * pageSize + 1}–{Math.min(page * pageSize, catalogRows.length)} of{' '}
            <strong className="mono">{catalogRows.length.toLocaleString('en-IN')}</strong>
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button type="button" className="btn btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft size={14} /> Prev
            </button>
            <span className="mono" style={{ fontSize: '0.8rem' }}>
              {page} / {totalPages}
            </span>
            <button type="button" className="btn btn-sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              Next <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
