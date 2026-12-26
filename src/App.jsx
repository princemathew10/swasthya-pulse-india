import React, { useCallback, useEffect, useRef, useState } from 'react';
import Navbar from './components/Navbar.jsx';
import DataSourcesModal from './components/DataSourcesModal.jsx';
import ComparatorPage from './pages/ComparatorPage.jsx';
import KendraLocatorPage from './pages/KendraLocatorPage.jsx';
import BloodBankPage from './pages/BloodBankPage.jsx';
import {
  PRESET_CITIES,
  resolveStateSlugsForCoords,
  resolveStateSlugsForPin,
  unpackKendraShard,
} from './utils/geo.js';

const PAGES = ['compare', 'kendras', 'blood-bank'];

function readHashPage() {
  const h = (window.location.hash || '').replace(/^#\/?/, '').split('?')[0].toLowerCase();
  if (PAGES.includes(h)) return h;
  return 'compare';
}

export default function App() {
  const [activePage, setActivePage] = useState(readHashPage);
  const [sourcesOpen, setSourcesOpen] = useState(false);

  const [meta, setMeta] = useState(null);
  const [brandData, setBrandData] = useState(null);
  const [productData, setProductData] = useState(null);
  const [kendraIndex, setKendraIndex] = useState(null);
  const [bloodSnapshot, setBloodSnapshot] = useState(null);
  const [regionsData, setRegionsData] = useState(null);
  const [loadError, setLoadError] = useState('');

  // Shared user location for Comparator + Kendra Locator
  const [userLocation, setUserLocation] = useState({
    lat: PRESET_CITIES[0].lat,
    lng: PRESET_CITIES[0].lng,
    label: PRESET_CITIES[0].name,
    cityId: PRESET_CITIES[0].id,
  });
  const [gpsLoading, setGpsLoading] = useState(false);

  // Lazy-loaded Kendra state shard cache
  const shardCacheRef = useRef(new Map());
  const [loadedKendras, setLoadedKendras] = useState([]);
  const [kendraLoading, setKendraLoading] = useState(false);

  // Rx Basket persisted in localStorage
  const [basket, setBasket] = useState(() => {
    try {
      const saved = localStorage.getItem('swasthyasetu_rx_basket');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('swasthyasetu_rx_basket', JSON.stringify(basket));
    } catch {
      // ignore storage quota errors
    }
  }, [basket]);

  // Hash routing
  useEffect(() => {
    const onHash = () => setActivePage(readHashPage());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = useCallback((page) => {
    setActivePage(page);
    window.location.hash = `#/${page}`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Load core datasets once on startup
  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        const [metaR, brandR, prodR, kIdxR, bloodR, regR] = await Promise.all([
          fetch('./data/pipeline_meta.json').then((r) => r.json()),
          fetch('./data/brand_matches.json').then((r) => r.json()),
          fetch('./data/janaushadhi_products.json').then((r) => r.json()),
          fetch('./data/kendras/index.json').then((r) => r.json()),
          fetch('./data/blood_snapshot.json').then((r) => r.json()),
          fetch('./data/eraktkosh_regions.json').then((r) => r.json()),
        ]);
        if (cancelled) return;
        setMeta(metaR);
        setBrandData(brandR);
        setProductData(prodR);
        setKendraIndex(kIdxR);
        setBloodSnapshot(bloodR);
        setRegionsData(regR);
      } catch (err) {
        if (!cancelled) setLoadError(`Failed to load dashboard datasets: ${err.message}`);
      }
    }
    boot();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadShards = useCallback(async (slugs) => {
    if (!slugs?.length) return [];
    setKendraLoading(true);
    try {
      const all = [];
      const seen = new Set();
      await Promise.all(
        slugs.map(async (slug) => {
          let rows = shardCacheRef.current.get(slug);
          if (!rows) {
            const res = await fetch(`./data/kendras/${slug}.json`);
            if (!res.ok) return;
            const json = await res.json();
            rows = unpackKendraShard(json);
            shardCacheRef.current.set(slug, rows);
          }
          for (const k of rows) {
            if (!seen.has(k.code)) {
              seen.add(k.code);
              all.push(k);
            }
          }
        })
      );
      setLoadedKendras(all);
      return all;
    } finally {
      setKendraLoading(false);
    }
  }, []);

  // Load shards whenever coords change
  useEffect(() => {
    if (!kendraIndex) return;
    const slugs = resolveStateSlugsForCoords(kendraIndex, userLocation.lat, userLocation.lng, 0.35);
    loadShards(slugs);
  }, [kendraIndex, userLocation.lat, userLocation.lng, loadShards]);

  const handleSelectCity = useCallback((city) => {
    setUserLocation({
      lat: city.lat,
      lng: city.lng,
      label: city.name,
      cityId: city.id,
    });
  }, []);

  const handleUseGps = useCallback(() => {
    if (!navigator.geolocation) return;
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setUserLocation({
          lat,
          lng,
          label: `GPS (${lat.toFixed(3)}, ${lng.toFixed(3)})`,
          cityId: 'gps',
        });
        setGpsLoading(false);
      },
      () => {
        setGpsLoading(false);
      },
      { timeout: 10000, maximumAge: 60000 }
    );
  }, []);

  const handleSearchPin = useCallback(
    async (pin) => {
      if (!kendraIndex) return { ok: false, error: 'Kendra index still loading.' };
      const slugs = resolveStateSlugsForPin(kendraIndex, pin);
      if (!slugs.length) return { ok: false, error: `No active PMBJK Kendras indexed for PIN ${pin}.` };
      const rows = await loadShards(slugs);
      const exactMatches = rows.filter((k) => k.pin === pin);
      const pool = exactMatches.length > 0 ? exactMatches : rows.filter((k) => k.pin?.startsWith(pin.slice(0, 3)));
      if (!pool.length) {
        return { ok: false, error: `No Kendras found matching PIN ${pin}.` };
      }
      const avgLat = pool.reduce((a, b) => a + b.lat, 0) / pool.length;
      const avgLng = pool.reduce((a, b) => a + b.lng, 0) / pool.length;
      setUserLocation({
        lat: avgLat,
        lng: avgLng,
        label: `PIN ${pin}`,
        cityId: `pin-${pin}`,
      });
      return { ok: true, count: pool.length, exactPin: exactMatches.length > 0 };
    },
    [kendraIndex, loadShards]
  );

  const handleLoadStateSlug = useCallback(
    async (slug) => {
      if (!kendraIndex) return;
      const st = kendraIndex.states.find((s) => s.slug === slug);
      if (!st) return;
      setUserLocation({
        lat: st.center[0],
        lng: st.center[1],
        label: st.name,
        cityId: `state-${slug}`,
      });
      await loadShards([slug]);
    },
    [kendraIndex, loadShards]
  );

  // Basket handlers
  const handleAddToBasket = useCallback((item, qty = 30) => {
    setBasket((prev) => {
      if (prev.some((b) => b.item.brand === item.brand)) return prev;
      return [...prev, { item, qty }];
    });
  }, []);

  const handleRemoveFromBasket = useCallback((brand) => {
    setBasket((prev) => prev.filter((b) => b.item.brand !== brand));
  }, []);

  const handleUpdateBasketQty = useCallback((brand, qty) => {
    setBasket((prev) => prev.map((b) => (b.item.brand === brand ? { ...b, qty } : b)));
  }, []);

  const handleClearBasket = useCallback(() => setBasket([]), []);

  return (
    <div className="app-shell">
      <Navbar
        activePage={activePage}
        onNavigate={navigate}
        onOpenSources={() => setSourcesOpen(true)}
        basketCount={basket.length}
      />

      <main className="main-content">
        {loadError && (
          <div className="container">
            <div className="callout callout-danger" role="alert">
              {loadError}
            </div>
          </div>
        )}

        {activePage === 'compare' && (
          <ComparatorPage
            brandData={brandData}
            productData={productData}
            userLocation={userLocation}
            onSelectCity={handleSelectCity}
            onUseGps={handleUseGps}
            onSearchPin={handleSearchPin}
            gpsLoading={gpsLoading}
            loadedKendras={loadedKendras}
            kendraLoading={kendraLoading}
            basket={basket}
            onAddToBasket={handleAddToBasket}
            onRemoveFromBasket={handleRemoveFromBasket}
            onUpdateBasketQty={handleUpdateBasketQty}
            onClearBasket={handleClearBasket}
            onOpenKendraLocator={() => navigate('kendras')}
            totalActiveKendras={kendraIndex?.totalActiveKendras}
          />
        )}

        {activePage === 'kendras' && (
          <KendraLocatorPage
            kendraIndex={kendraIndex}
            userLocation={userLocation}
            onSelectCity={handleSelectCity}
            onUseGps={handleUseGps}
            onSearchPin={handleSearchPin}
            onLoadStateSlug={handleLoadStateSlug}
            gpsLoading={gpsLoading}
            loadedKendras={loadedKendras}
            kendraLoading={kendraLoading}
          />
        )}

        {activePage === 'blood-bank' && (
          <BloodBankPage bloodSnapshot={bloodSnapshot} regionsData={regionsData} />
        )}
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <div>
            <strong>SwasthyaSetu</strong> — Live public health utility powered by official{' '}
            <a href="https://janaushadhi.gov.in/" target="_blank" rel="noreferrer">PMBJP Jan Aushadhi</a> &amp;{' '}
            <a href="https://eraktkosh.mohfw.gov.in/" target="_blank" rel="noreferrer">MoHFW e-RaktKosh</a> APIs.
          </div>
          <div>
            Bed availability intentionally omitted (no open live public API). Always verify medicines &amp; blood stock before traveling.
          </div>
        </div>
      </footer>

      <DataSourcesModal open={sourcesOpen} onClose={() => setSourcesOpen(false)} meta={meta} />
    </div>
  );
}
