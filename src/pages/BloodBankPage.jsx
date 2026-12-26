import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  Droplets,
  Navigation,
  RefreshCw,
  Phone,
  ExternalLink,
  AlertTriangle,
  Loader2,
  MapPin,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import {
  BLOOD_GROUPS,
  BLOOD_COMPONENTS,
  COMPATIBLE_DONORS,
  fetchLiveNearbyStock,
  fetchLiveStateDistrictStock,
  filterBloodBankResults,
} from '../utils/eraktkosh.js';
import { PRESET_CITIES, findClosestMetro, formatDistanceKm, buildGoogleMapsUrl } from '../utils/geo.js';

function fmtIst(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      day: 'numeric',
      month: 'short',
      timeZone: 'Asia/Kolkata',
    }) + ' IST';
  } catch {
    return iso;
  }
}

export default function BloodBankPage({ bloodSnapshot, regionsData }) {
  const [mode, setMode] = useState('nearby'); // 'nearby' | 'state'
  const [selectedCity, setSelectedCity] = useState(PRESET_CITIES[0]);
  const [customCoords, setCustomCoords] = useState(null); // { lat, lng, label, stateCode, allowedStates }
  const [radiusKm, setRadiusKm] = useState(10);
  const [bloodGroup, setBloodGroup] = useState('all');
  const [componentId, setComponentId] = useState('12'); // PRBC default
  const [availableOnly, setAvailableOnly] = useState(true);
  const [includeCompatible, setIncludeCompatible] = useState(false);

  // State/District mode
  const [stateCode, setStateCode] = useState('97');
  const [districtCode, setDistrictCode] = useState('-1');

  // Data state
  const [banks, setBanks] = useState([]);
  const [dataSourceState, setDataSourceState] = useState('loading'); // 'live' | 'snapshot' | 'error'
  const [latencyMs, setLatencyMs] = useState(null);
  const [lastUpdatedIso, setLastUpdatedIso] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [gpsLoading, setGpsLoading] = useState(false);

  const activeLocation = customCoords || {
    lat: selectedCity.lat,
    lng: selectedCity.lng,
    label: selectedCity.name,
    stateCode: selectedCity.stateCode,
    allowedStates: selectedCity.allowedStates,
    neighborKeywords: selectedCity.neighborKeywords || [],
    metroId: selectedCity.id,
  };

  const loadNearby = useCallback(
    async ({ skipSnapshot = false } = {}) => {
      setErrorMsg('');
      const metroSnap =
        !customCoords && bloodSnapshot?.metros?.[selectedCity.id]
          ? bloodSnapshot.metros[selectedCity.id]
          : null;

      // Instant render from orchestrated snapshot while fetching live e-RaktKosh data
      if (!skipSnapshot && metroSnap) {
        setBanks(metroSnap.banks || []);
        setDataSourceState('snapshot');
        setLastUpdatedIso(bloodSnapshot.fetchedAt);
        setLatencyMs(null);
      }

      setLoading(true);
      try {
        const res = await fetchLiveNearbyStock({
          lat: activeLocation.lat,
          lng: activeLocation.lng,
          stateCode: activeLocation.stateCode,
          allowedStates: activeLocation.allowedStates,
          neighborKeywords: activeLocation.neighborKeywords,
          componentId,
          radiusKm: Math.max(radiusKm || 10, 15),
        });
        // Merge live component stock over snapshot bank list if live returned results
        if (res.banks && res.banks.length > 0) {
          setBanks(res.banks);
          setDataSourceState('live');
          setLatencyMs(res.latencyMs);
          setLastUpdatedIso(res.fetchedAt);
        } else if (!metroSnap) {
          setBanks([]);
          setDataSourceState('live');
          setLatencyMs(res.latencyMs);
          setLastUpdatedIso(res.fetchedAt);
        }
      } catch (err) {
        if (!metroSnap) {
          setDataSourceState('error');
          setErrorMsg(`Could not reach live e-RaktKosh API (${err.message}). Try again or switch to State/District mode.`);
        } else {
          setDataSourceState('snapshot');
          setErrorMsg('Direct browser refresh unreachable — displaying latest verified 6-hourly synced e-RaktKosh snapshot.');
        }
      } finally {
        setLoading(false);
      }
    },
    [
      customCoords,
      bloodSnapshot,
      selectedCity.id,
      activeLocation.lat,
      activeLocation.lng,
      activeLocation.stateCode,
      activeLocation.allowedStates,
      activeLocation.neighborKeywords,
      componentId,
      radiusKm,
    ]
  );

  const loadByState = useCallback(async () => {
    setErrorMsg('');
    setLoading(true);
    try {
      const res = await fetchLiveStateDistrictStock({
        stateCode,
        districtCode,
        componentId,
      });
      setBanks(res.banks);
      setDataSourceState('live');
      setLatencyMs(res.latencyMs);
      setLastUpdatedIso(res.fetchedAt);
    } catch (err) {
      setErrorMsg(`Live e-RaktKosh state query failed (${err.message}). Please retry.`);
      setDataSourceState('error');
    } finally {
      setLoading(false);
    }
  }, [stateCode, districtCode, componentId]);

  useEffect(() => {
    if (mode === 'nearby') {
      loadNearby();
    } else {
      loadByState();
    }
  }, [mode, selectedCity.id, customCoords, componentId, stateCode, districtCode]);

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setErrorMsg('Geolocation is not supported in this browser.');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const { metro } = findClosestMetro(lat, lng);
        setCustomCoords({
          lat,
          lng,
          label: `GPS (${lat.toFixed(3)}, ${lng.toFixed(3)})`,
          stateCode: metro.stateCode,
          allowedStates: [], // Allow any state within GPS radius when outside presets
        });
        setMode('nearby');
        setGpsLoading(false);
      },
      (err) => {
        setGpsLoading(false);
        setErrorMsg(`Location permission denied (${err.message}). Pick a city or state below.`);
      },
      { timeout: 10000, maximumAge: 60000 }
    );
  };

  const filtered = useMemo(
    () =>
      filterBloodBankResults(banks, {
        bloodGroup,
        componentId,
        radiusKm: mode === 'nearby' ? radiusKm : null,
        availableOnly,
        includeCompatible,
      }),
    [banks, bloodGroup, componentId, mode, radiusKm, availableOnly, includeCompatible]
  );

  const districtOptions = regionsData?.districtsByState?.[stateCode] || [];
  const activeCompName = BLOOD_COMPONENTS.find((c) => c.id === componentId)?.name || 'Packed Red Blood Cells';

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <h1>Live Blood Bank Stock Aggregator (e-RaktKosh)</h1>
          <p className="page-lead">
            Query official Ministry of Health &amp; Family Welfare (e-RaktKosh) live blood stock across India so families can locate matching blood groups within a 10 km radius in seconds.
          </p>
        </div>
        <div className="header-meta">
          {dataSourceState === 'live' ? (
            <span className="badge badge-emerald" id="blood-sync-badge">
              <span className="live-dot" /> Live e-RaktKosh {latencyMs ? `• ${latencyMs} ms` : ''}
            </span>
          ) : dataSourceState === 'snapshot' ? (
            <span className="badge badge-amber" id="blood-sync-badge">
              <Clock size={12} /> Snapshot • {fmtIst(lastUpdatedIso)}
            </span>
          ) : (
            <span className="badge badge-neutral" id="blood-sync-badge">Connecting…</span>
          )}
          <button
            id="blood-refresh-btn"
            type="button"
            className="btn btn-sm"
            disabled={loading}
            onClick={() => (mode === 'nearby' ? loadNearby({ skipSnapshot: true }) : loadByState())}
          >
            <RefreshCw size={13} className={loading ? 'spin' : ''} />
            Refresh Live
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <section className="kpi-strip" aria-label="Blood bank availability metrics">
        <div className="kpi-card">
          <span className="kpi-label">Matching Centres</span>
          <span className="kpi-value crimson">{filtered.rows.length}</span>
          <span className="kpi-sub">{mode === 'nearby' ? `Within ${radiusKm} km of ${activeLocation.label}` : 'Selected State / District'}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Available Units</span>
          <span className="kpi-value">{filtered.totalUnits.toLocaleString('en-IN')}</span>
          <span className="kpi-sub">{bloodGroup === 'all' ? 'All blood groups' : includeCompatible ? `${bloodGroup} + compatible` : `${bloodGroup} exact`}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Nearest Match</span>
          <span className="kpi-value">
            {filtered.closestBank?.distKm != null ? formatDistanceKm(filtered.closestBank.distKm) : '—'}
          </span>
          <span className="kpi-sub">{filtered.closestBank ? filtered.closestBank.name.slice(0, 28) : 'No matching stock'}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Last Updated</span>
          <span className="kpi-value" style={{ fontSize: '1.05rem' }}>{fmtIst(lastUpdatedIso)}</span>
          <span className="kpi-sub">{activeCompName}</span>
        </div>
      </section>

      {/* Emergency Search Filters */}
      <section className="search-hero" aria-label="Blood stock filters">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
          <div className="mode-toggle" role="tablist">
            <button
              id="blood-mode-nearby"
              type="button"
              role="tab"
              aria-selected={mode === 'nearby'}
              className={mode === 'nearby' ? 'active' : ''}
              onClick={() => setMode('nearby')}
            >
              Nearby Radius (GPS / City)
            </button>
            <button
              id="blood-mode-state"
              type="button"
              role="tab"
              aria-selected={mode === 'state'}
              className={mode === 'state' ? 'active' : ''}
              onClick={() => setMode('state')}
            >
              All-India State &amp; District
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <label htmlFor="blood-component-select" className="location-label">Component:</label>
            <select
              id="blood-component-select"
              className="select"
              style={{ height: 38, fontSize: '0.86rem' }}
              value={componentId}
              onChange={(e) => setComponentId(e.target.value)}
            >
              {BLOOD_COMPONENTS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Blood Group Buttons */}
        <div style={{ marginBottom: 14 }}>
          <div className="location-label" style={{ marginBottom: 8 }}>Select Blood Group:</div>
          <div className="blood-group-grid">
            {BLOOD_GROUPS.map((bg) => (
              <button
                key={bg}
                id={`bg-btn-${bg}`}
                type="button"
                className={`blood-group-btn ${bloodGroup === bg ? 'active' : ''}`}
                onClick={() => setBloodGroup(bg)}
              >
                {bg === 'all' ? 'All' : bg}
              </button>
            ))}
          </div>
          {bloodGroup !== 'all' && includeCompatible && COMPATIBLE_DONORS[bloodGroup] && (
            <div style={{ marginTop: 8, fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
              Showing RBC compatible donor groups for <strong>{bloodGroup}</strong>:{' '}
              <span className="mono" style={{ fontWeight: 700, color: 'var(--crimson-dark)' }}>
                {COMPATIBLE_DONORS[bloodGroup].join(', ')}
              </span>
            </div>
          )}
        </div>

        {/* Location Row */}
        {mode === 'nearby' ? (
          <div className="location-bar" style={{ justifyContent: 'space-between' }}>
            <div className="chip-row">
              <button
                id="blood-gps-btn"
                type="button"
                className="btn btn-crimson btn-sm"
                disabled={gpsLoading}
                onClick={handleUseGps}
              >
                {gpsLoading ? <Loader2 size={14} className="spin" /> : <Navigation size={14} />}
                Use My GPS
              </button>
              {PRESET_CITIES.map((city) => (
                <button
                  key={city.id}
                  type="button"
                  className={`chip crimson ${!customCoords && selectedCity.id === city.id ? 'active' : ''}`}
                  onClick={() => {
                    setCustomCoords(null);
                    setSelectedCity(city);
                  }}
                >
                  {city.name}
                </button>
              ))}
            </div>

            <div className="chip-row">
              <span className="location-label">Radius:</span>
              {[5, 10, 25].map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`chip crimson ${radiusKm === r ? 'active' : ''}`}
                  onClick={() => setRadiusKm(r)}
                >
                  {r} km
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="location-bar">
            <label htmlFor="blood-state-select" className="location-label">State / UT:</label>
            <select
              id="blood-state-select"
              className="select"
              style={{ height: 38, minWidth: 210 }}
              value={stateCode}
              onChange={(e) => {
                setStateCode(e.target.value);
                setDistrictCode('-1');
              }}
            >
              {(regionsData?.states || []).map((st) => (
                <option key={st.code} value={st.code}>{st.name}</option>
              ))}
            </select>

            <label htmlFor="blood-district-select" className="location-label">District:</label>
            <select
              id="blood-district-select"
              className="select"
              style={{ height: 38, minWidth: 210 }}
              value={districtCode}
              onChange={(e) => setDistrictCode(e.target.value)}
            >
              <option value="-1">All Districts</option>
              {districtOptions.map((d) => (
                <option key={d.code} value={d.code}>{d.name}</option>
              ))}
            </select>
          </div>
        )}

        {/* Toggles */}
        <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)', fontSize: '0.85rem' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, cursor: 'pointer', fontWeight: 500 }}>
            <input
              id="toggle-available-only"
              type="checkbox"
              checked={availableOnly}
              onChange={(e) => setAvailableOnly(e.target.checked)}
            />
            Show banks with available stock only
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, cursor: bloodGroup === 'all' ? 'not-allowed' : 'pointer', opacity: bloodGroup === 'all' ? 0.55 : 1, fontWeight: 500 }}>
            <input
              id="toggle-compatible-donors"
              type="checkbox"
              disabled={bloodGroup === 'all'}
              checked={includeCompatible}
              onChange={(e) => setIncludeCompatible(e.target.checked)}
            />
            Include compatible donor groups (RBC rule)
          </label>
        </div>

        {errorMsg && (
          <div className="callout callout-warn" role="status">
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{errorMsg}</span>
          </div>
        )}
      </section>

      {/* Emergency Advisory */}
      <div className="callout callout-danger" style={{ marginTop: 0, marginBottom: 18 }}>
        <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Call Ahead Before Traveling:</strong> Live inventory on e-RaktKosh changes minute-by-minute due to emergency issues and cross-matching holds. Always call the blood bank phone number shown below to confirm availability before dispatching an attendant or ambulance.
          {componentId === '13' && ' Note: FFP/Plasma compatibility differs from RBC — verify directly with the blood bank physician.'}
        </div>
      </div>

      {/* Results Grid */}
      {loading && filtered.rows.length === 0 ? (
        <div className="panel panel-pad empty-state">
          <Loader2 size={26} className="spin" style={{ marginBottom: 8 }} />
          <h3>Querying live e-RaktKosh inventory…</h3>
          <p>Checking official MoHFW blood banks for {activeCompName}.</p>
        </div>
      ) : filtered.rows.length === 0 ? (
        <div className="panel panel-pad empty-state">
          <Droplets size={28} style={{ marginBottom: 8 }} color="var(--crimson)" />
          <h3>No matching blood units found within {mode === 'nearby' ? `${radiusKm} km` : 'this filter'}</h3>
          <p>
            Try expanding the radius to <strong>25 km</strong>, switching to <strong>Include compatible donor groups</strong>, or selecting another blood component (e.g., Whole Blood vs PRBC).
          </p>
        </div>
      ) : (
        <section className="blood-cards-grid" aria-label="Blood bank stock results">
          {filtered.rows.map((bank) => {
            const entries = Object.entries(bank.matchedGroups || {}).sort((a, b) => {
              if (a[0] === bloodGroup) return -1;
              if (b[0] === bloodGroup) return 1;
              return b[1] - a[1];
            });
            return (
              <article key={`${bank.code}-${bank.name}`} className="blood-card">
                <div className="blood-card-head">
                  <div style={{ minWidth: 0 }}>
                    <h2 className="blood-bank-name">{bank.name}</h2>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                      <span className={`badge ${/govt/i.test(bank.category) ? 'badge-blue' : /red cross/i.test(bank.category) ? 'badge-crimson' : /charitable/i.test(bank.category) ? 'badge-teal' : 'badge-neutral'}`}>
                        {bank.category}
                      </span>
                      {bank.isLive ? (
                        <span className="badge badge-emerald">
                          <CheckCircle2 size={11} /> Live stock
                        </span>
                      ) : bank.updated ? (
                        <span className="badge badge-neutral mono" style={{ fontSize: '0.7rem' }}>
                          {bank.updated}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {bank.distKm !== null && (
                    <span className="badge badge-crimson mono" style={{ fontSize: '0.82rem', padding: '4px 10px' }}>
                      {formatDistanceKm(bank.distKm)}
                    </span>
                  )}
                </div>

                <div style={{ fontSize: '0.83rem', color: 'var(--ink-secondary)', display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                  <MapPin size={14} style={{ flexShrink: 0, marginTop: 3, color: 'var(--ink-muted)' }} />
                  <span>{bank.address || 'Address listed on e-RaktKosh'}</span>
                </div>

                {entries.length > 0 ? (
                  <div className="blood-units-row">
                    {entries.map(([g, qty]) => {
                      const isExact = bloodGroup !== 'all' && g === bloodGroup;
                      const isLow = qty <= 2;
                      return (
                        <span
                          key={g}
                          className={`unit-pill ${isExact ? 'exact' : isLow ? 'low' : ''}`}
                        >
                          <span>{g}</span>
                          <span>{qty} {qty === 1 ? 'unit' : 'units'}</span>
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                    No matching stock reported for {activeCompName} — call centre to confirm.
                  </div>
                )}

                <div className="blood-card-footer">
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {bank.phone ? (
                      <a href={`tel:${bank.phone.split(',')[0].trim()}`} className="btn btn-crimson btn-sm">
                        <Phone size={13} /> Call {bank.phone.split(',')[0].trim()}
                      </a>
                    ) : (
                      <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>Phone unlisted on e-RaktKosh</span>
                    )}
                    <a
                      href={buildGoogleMapsUrl(null, null, `${bank.name} ${bank.address}`)}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-sm"
                    >
                      Directions <ExternalLink size={12} />
                    </a>
                  </div>
                  <span style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>{bank.type}</span>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
