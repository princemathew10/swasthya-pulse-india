import React, { useMemo, useState } from 'react';
import { MapPin, Navigation, Phone, ExternalLink, Search, Loader2 } from 'lucide-react';
import KendraMap from '../components/KendraMap.jsx';
import {
  PRESET_CITIES,
  findNearestKendras,
  formatDistanceKm,
  buildGoogleMapsUrl,
} from '../utils/geo.js';

const RADIUS_OPTIONS = [
  { label: '5 km', value: 5 },
  { label: '10 km', value: 10 },
  { label: '25 km', value: 25 },
  { label: 'All State', value: null },
];

export default function KendraLocatorPage({
  kendraIndex,
  userLocation,
  onSelectCity,
  onUseGps,
  onSearchPin,
  onLoadStateSlug,
  gpsLoading,
  loadedKendras,
  kendraLoading,
}) {
  const [radiusKm, setRadiusKm] = useState(10);
  const [pinInput, setPinInput] = useState('');
  const [filterText, setFilterText] = useState('');
  const [selectedCode, setSelectedCode] = useState(null);
  const [statusMsg, setStatusMsg] = useState('');

  const results = useMemo(() => {
    const activeRadius = filterText.trim().length >= 3 && radiusKm !== null ? null : radiusKm;
    return findNearestKendras(loadedKendras || [], userLocation.lat, userLocation.lng, {
      radiusKm: activeRadius,
      limit: 80,
      query: filterText,
    });
  }, [loadedKendras, userLocation.lat, userLocation.lng, radiusKm, filterText]);

  const handlePinSubmit = async (e) => {
    e.preventDefault();
    const digits = pinInput.replace(/\D/g, '');
    if (digits.length !== 6) {
      setStatusMsg('Please enter a valid 6-digit Indian PIN code.');
      return;
    }
    setStatusMsg('Searching active Kendras for PIN…');
    const res = await onSearchPin(digits);
    if (res.ok) {
      setStatusMsg(`Centered on PIN ${digits} (${res.count} Kendras in ${digits} / nearby area).`);
      if (res.exactPin) setRadiusKm(10);
    } else {
      setStatusMsg(res.error || 'No Kendras found for that PIN code.');
    }
  };

  const handleStateChange = async (slug) => {
    if (!slug) return;
    setStatusMsg('');
    setRadiusKm(null);
    setSelectedCode(null);
    await onLoadStateSlug(slug);
  };

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <h1>Active Pradhan Mantri Bhartiya Janaushadhi Kendra Locator</h1>
          <p className="page-lead">
            Locate official active PMBJK pharmacies across India by GPS coordinates, 6-digit PIN code, city, or state. Every store record is synced from the PMBI official API.
          </p>
        </div>
        <div className="header-meta">
          <span className="badge badge-teal mono">
            {kendraIndex?.totalActiveKendras?.toLocaleString('en-IN') ?? '—'} Active Kendras
          </span>
          <span className="badge badge-neutral">
            {kendraIndex?.stateCount ?? 36} States &amp; UTs
          </span>
        </div>
      </div>

      {/* KPI Strip */}
      <section className="kpi-strip" aria-label="Kendra locator summary">
        <div className="kpi-card">
          <span className="kpi-label">Active Nationwide</span>
          <span className="kpi-value teal">{kendraIndex?.totalActiveKendras?.toLocaleString('en-IN') ?? '—'}</span>
          <span className="kpi-sub">Valid GPS verified stores</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">States &amp; UTs</span>
          <span className="kpi-value">{kendraIndex?.stateCount ?? '—'}</span>
          <span className="kpi-sub">State-sharded instant lookup</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Matches Found</span>
          <span className="kpi-value">{kendraLoading ? '…' : results.length}</span>
          <span className="kpi-sub">{radiusKm ? `Within ${radiusKm} km radius` : 'Across loaded state(s)'}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Nearest Store</span>
          <span className="kpi-value">{results[0] ? formatDistanceKm(results[0].distKm) : '—'}</span>
          <span className="kpi-sub mono">{results[0] ? results[0].code : 'Select location'}</span>
        </div>
      </section>

      {/* Search Controls */}
      <section className="search-hero" aria-label="Kendra locator filters">
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            id="locator-gps-btn"
            type="button"
            className="btn btn-primary"
            disabled={gpsLoading}
            onClick={() => {
              setStatusMsg('');
              setRadiusKm(10);
              onUseGps();
            }}
          >
            {gpsLoading ? <Loader2 size={16} className="spin" /> : <Navigation size={16} />}
            Use My GPS
          </button>

          <form onSubmit={handlePinSubmit} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <label htmlFor="locator-pin-input" className="sr-only">Enter 6-digit PIN code</label>
            <input
              id="locator-pin-input"
              type="text"
              inputMode="numeric"
              maxLength={6}
              placeholder="6-digit PIN (e.g. 110001)"
              className="input mono"
              style={{ width: 195 }}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
            />
            <button id="locator-pin-btn" type="submit" className="btn">
              Find PIN
            </button>
          </form>

          <select
            id="locator-state-select"
            className="select"
            style={{ minWidth: 190 }}
            aria-label="Filter by state or UT"
            defaultValue=""
            onChange={(e) => handleStateChange(e.target.value)}
          >
            <option value="">Jump to State / UT…</option>
            {(kendraIndex?.states || []).map((st) => (
              <option key={st.slug} value={st.slug}>
                {st.name} ({st.count.toLocaleString('en-IN')})
              </option>
            ))}
          </select>

          <div className="search-wrap" style={{ minWidth: 200 }}>
            <Search size={16} className="search-icon" style={{ left: 12 }} />
            <label htmlFor="locator-text-filter" className="sr-only">Filter by address, district, or store code</label>
            <input
              id="locator-text-filter"
              type="text"
              className="input"
              style={{ width: '100%', paddingLeft: 36 }}
              placeholder="Filter address, district, or PMBJK…"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
            />
          </div>
        </div>

        <div className="location-bar" style={{ justifyContent: 'space-between' }}>
          <div className="chip-row">
            <span className="location-label">Cities:</span>
            {PRESET_CITIES.slice(0, 8).map((c) => (
              <button
                key={c.id}
                type="button"
                className={`chip ${userLocation.cityId === c.id ? 'active' : ''}`}
                onClick={() => {
                  setStatusMsg('');
                  setRadiusKm(10);
                  setSelectedCode(null);
                  onSelectCity(c);
                }}
              >
                {c.name}
              </button>
            ))}
          </div>

          <div className="chip-row">
            <span className="location-label">Radius:</span>
            {RADIUS_OPTIONS.map((opt) => (
              <button
                key={opt.label}
                type="button"
                className={`chip ${radiusKm === opt.value ? 'active' : ''}`}
                onClick={() => setRadiusKm(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {statusMsg && (
          <div style={{ marginTop: 10, fontSize: '0.82rem', color: 'var(--teal-dark)', fontWeight: 500 }}>
            {statusMsg}
          </div>
        )}
      </section>

      {/* Split Results + Interactive Map */}
      <section className="locator-split" aria-label="Kendra results and map">
        <div className="kendra-list-scroll">
          {kendraLoading ? (
            <div className="panel panel-pad empty-state">
              <Loader2 size={24} className="spin" style={{ marginBottom: 8 }} />
              <h3>Loading active Kendras…</h3>
              <p>Fetching official PMBJK coordinates for this region.</p>
            </div>
          ) : results.length === 0 ? (
            <div className="panel panel-pad empty-state">
              <MapPin size={26} style={{ marginBottom: 8 }} />
              <h3>No active Kendras found in this range</h3>
              <p>Try expanding the radius to 25 km or switching to “All State”.</p>
            </div>
          ) : (
            results.map((k) => {
              const isSelected = k.code === selectedCode;
              return (
                <div
                  key={k.code}
                  role="button"
                  tabIndex={0}
                  className={`kendra-card ${isSelected ? 'selected' : ''}`}
                  onClick={() => setSelectedCode(k.code)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedCode(k.code);
                    }
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span className="kendra-code">{k.code}</span>
                    <span className="badge badge-emerald mono">
                      {k.distKm !== null ? formatDistanceKm(k.distKm) : k.district}
                    </span>
                  </div>
                  <div style={{ fontWeight: 600, fontSize: '0.92rem', marginTop: 5, color: 'var(--ink)' }}>
                    {k.address || `${k.district}, ${k.state}`}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)', marginTop: 4 }}>
                    {k.district}, {k.state} {k.pin ? `— ${k.pin}` : ''}
                    {k.person ? ` • ${k.person}` : ''}
                  </div>
                  <div className="kendra-actions" style={{ marginTop: 10 }}>
                    {k.phone && (
                      <a
                        href={`tel:${k.phone}`}
                        className="btn btn-sm"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Phone size={13} /> {k.phone}
                      </a>
                    )}
                    <a
                      href={buildGoogleMapsUrl(k.lat, k.lng, k.address)}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-sm"
                      onClick={(e) => e.stopPropagation()}
                    >
                      Directions <ExternalLink size={12} />
                    </a>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <KendraMap
          center={userLocation}
          radiusKm={radiusKm}
          kendras={results}
          selectedCode={selectedCode}
          onSelectKendra={setSelectedCode}
        />
      </section>
    </div>
  );
}
