import React from 'react';
import { Pill, MapPin, Droplets, Database, Plus } from 'lucide-react';

export default function Navbar({ activePage, onNavigate, onOpenSources, basketCount }) {
  return (
    <header className="navbar">
      <div className="navbar-inner">
        <a
          href="#/compare"
          className="brand-mark"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('compare');
          }}
        >
          <span className="brand-logo" aria-hidden="true">
            <Plus size={20} strokeWidth={3} />
          </span>
          <span>
            <span className="brand-title" style={{ display: 'block' }}>SwasthyaSetu</span>
            <span className="brand-subtitle" style={{ display: 'block' }}>India Public Health Utility</span>
          </span>
        </a>

        <nav className="nav-tabs" aria-label="Primary navigation">
          <button
            id="nav-compare"
            type="button"
            className={`nav-tab ${activePage === 'compare' ? 'active' : ''}`}
            onClick={() => onNavigate('compare')}
          >
            <Pill size={16} />
            <span className="nav-label-full">Medicine Comparator</span>
            <span className="nav-label-short">Compare</span>
            {basketCount > 0 && (
              <span className="badge badge-teal mono" style={{ padding: '1px 6px', fontSize: '0.68rem' }}>
                {basketCount}
              </span>
            )}
          </button>

          <button
            id="nav-kendras"
            type="button"
            className={`nav-tab ${activePage === 'kendras' ? 'active' : ''}`}
            onClick={() => onNavigate('kendras')}
          >
            <MapPin size={16} />
            <span className="nav-label-full">Kendra Locator</span>
            <span className="nav-label-short">Kendras</span>
          </button>

          <button
            id="nav-blood-bank"
            type="button"
            className={`nav-tab blood-tab ${activePage === 'blood-bank' ? 'active' : ''}`}
            onClick={() => onNavigate('blood-bank')}
          >
            <Droplets size={16} />
            <span className="nav-label-full">Blood Bank</span>
            <span className="nav-label-short">Blood</span>
          </button>
        </nav>

        <div className="nav-actions">
          <button
            id="btn-data-status"
            type="button"
            className="status-btn"
            onClick={onOpenSources}
          >
            <span className="live-dot" aria-hidden="true" />
            <Database size={14} />
            <span>Data Sources</span>
          </button>
        </div>
      </div>
    </header>
  );
}
