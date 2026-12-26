import React from 'react';
import { X, ExternalLink, CheckCircle2, Info, AlertTriangle } from 'lucide-react';

function fmtDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Kolkata',
    }) + ' IST';
  } catch {
    return iso;
  }
}

export default function DataSourcesModal({ open, onClose, meta }) {
  if (!open) return null;
  const ja = meta?.janAushadhi || {};
  const bb = meta?.bloodBank || {};
  const bed = meta?.bedAvailability || {};

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="data-sources-title"
      onClick={onClose}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header" style={{ marginBottom: 4 }}>
          <h2 id="data-sources-title" style={{ fontSize: '1.25rem' }}>Live Data Sources &amp; Methodology</h2>
          <button id="close-sources-modal" type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>
        <p style={{ color: 'var(--ink-secondary)', fontSize: '0.88rem' }}>
          All medicine prices, store locations, and blood stock counts are pulled from official Government of India sources with zero synthetic data.
        </p>

        <div className="modal-section">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <h3 style={{ fontSize: '0.98rem', display: 'flex', alignItems: 'center', gap: 7 }}>
              <CheckCircle2 size={17} color="var(--emerald)" />
              PMBJP Jan Aushadhi Catalog &amp; Active Kendras
            </h3>
            <span className="badge badge-emerald">Weekly Synced</span>
          </div>
          <div className="source-meta-grid">
            <div><span style={{ color: 'var(--ink-muted)' }}>Official products:</span> <strong className="mono">{ja.totalProducts?.toLocaleString('en-IN') ?? '—'}</strong> ({ja.pricedProducts?.toLocaleString('en-IN') ?? '—'} priced)</div>
            <div><span style={{ color: 'var(--ink-muted)' }}>Active Kendras:</span> <strong className="mono">{ja.totalActiveKendras?.toLocaleString('en-IN') ?? '—'}</strong> across {ja.stateCount ?? 36} states/UTs</div>
            <div><span style={{ color: 'var(--ink-muted)' }}>Matched brands:</span> <strong className="mono">{ja.matchedBrands?.toLocaleString('en-IN') ?? '—'}</strong> (avg {ja.avgSavingsPct ?? '—'}% lower)</div>
            <div><span style={{ color: 'var(--ink-muted)' }}>Last synced:</span> <strong className="mono">{fmtDate(ja.fetchedAt)}</strong></div>
          </div>
          <p style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', marginTop: 8 }}>
            {ja.note}{' '}
            <a href="https://janaushadhi.gov.in/" target="_blank" rel="noreferrer">
              janaushadhi.gov.in <ExternalLink size={12} style={{ verticalAlign: 'middle' }} />
            </a>
          </p>
        </div>

        <div className="modal-section">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <h3 style={{ fontSize: '0.98rem', display: 'flex', alignItems: 'center', gap: 7 }}>
              <CheckCircle2 size={17} color="var(--crimson)" />
              MoHFW e-RaktKosh Blood Bank Stock
            </h3>
            <span className="badge badge-crimson">Live Direct + 6h Snapshot</span>
          </div>
          <div className="source-meta-grid">
            <div><span style={{ color: 'var(--ink-muted)' }}>Snapshot metros:</span> <strong className="mono">{bb.metroCount ?? 12} cities</strong></div>
            <div><span style={{ color: 'var(--ink-muted)' }}>Banks cached:</span> <strong className="mono">{bb.snapshotBanks?.toLocaleString('en-IN') ?? '—'}</strong></div>
            <div><span style={{ color: 'var(--ink-muted)' }}>PRBC units cached:</span> <strong className="mono">{bb.snapshotPrbcUnits?.toLocaleString('en-IN') ?? '—'}</strong></div>
            <div><span style={{ color: 'var(--ink-muted)' }}>Last synced:</span> <strong className="mono">{fmtDate(bb.fetchedAt)}</strong></div>
          </div>
          <p style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', marginTop: 8 }}>
            {bb.note}{' '}
            <a href="https://eraktkosh.mohfw.gov.in/" target="_blank" rel="noreferrer">
              eraktkosh.mohfw.gov.in <ExternalLink size={12} style={{ verticalAlign: 'middle' }} />
            </a>
          </p>
        </div>

        <div className="modal-section">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <h3 style={{ fontSize: '0.98rem', display: 'flex', alignItems: 'center', gap: 7 }}>
              <Info size={17} color="var(--amber)" />
              Emergency Hospital Bed Availability
            </h3>
            <span className="badge badge-amber">Intentionally Omitted</span>
          </div>
          <p style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', marginTop: 8 }}>
            {bed.reason || 'Skipped because no open live public Indian hospital bed availability API is currently reachable.'}
          </p>
          {Array.isArray(bed.checkedEndpoints) && (
            <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
              {bed.checkedEndpoints.map((ep) => (
                <li key={ep.url}>
                  <code>{ep.url}</code> — {ep.result}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="callout callout-warn">
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Medical &amp; Safety Notice:</strong> Medicine equivalence matches normalized salt(s), strength(s), release type, and dosage form. Always confirm with your doctor or pharmacist before switching — especially for Narrow Therapeutic Index medicines (e.g., levothyroxine, warfarin, antiepileptics). Blood stock changes minute-by-minute; call ahead before traveling.
          </div>
        </div>
      </div>
    </div>
  );
}
