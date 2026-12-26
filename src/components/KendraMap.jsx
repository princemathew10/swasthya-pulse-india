import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { buildGoogleMapsUrl, formatDistanceKm, isValidIndiaCoords } from '../utils/geo.js';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function KendraMap({ center, radiusKm, kendras, selectedCode, onSelectKendra }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);
  const markerMapRef = useRef(new Map());

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const initLat = isValidIndiaCoords(center?.lat, center?.lng) ? center.lat : 28.6139;
    const initLng = isValidIndiaCoords(center?.lat, center?.lng) ? center.lng : 77.2090;

    const map = L.map(containerRef.current, {
      center: [initLat, initLng],
      zoom: 12,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const resizeTimer = setTimeout(() => map.invalidateSize(), 180);
    return () => {
      clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      markerMapRef.current.clear();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerRef.current;
    if (!map || !group) return;

    group.clearLayers();
    markerMapRef.current.clear();

    const hasCenter = isValidIndiaCoords(center?.lat, center?.lng);
    const boundsPoints = [];

    if (hasCenter) {
      if (radiusKm && radiusKm > 0) {
        const circle = L.circle([center.lat, center.lng], {
          radius: radiusKm * 1000,
          color: '#0f766e',
          weight: 1.5,
          opacity: 0.45,
          fillColor: '#0f766e',
          fillOpacity: 0.06,
        });
        circle.addTo(group);
      }

      const userIcon = L.divIcon({
        className: 'user-pin-wrap',
        html: '<div style="width:16px;height:16px;border-radius:50%;background:#1d4ed8;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.28);"></div>',
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      });
      L.marker([center.lat, center.lng], { icon: userIcon })
        .bindPopup(`<strong>Search Location</strong><br/>${escapeHtml(center.label || 'Selected coordinates')}`)
        .addTo(group);
      boundsPoints.push([center.lat, center.lng]);
    }

    const pinItems = (kendras || []).slice(0, 120);
    for (const k of pinItems) {
      if (!isValidIndiaCoords(k.lat, k.lng)) continue;
      const isSelected = k.code === selectedCode;
      const icon = L.divIcon({
        className: 'kendra-pin-wrap',
        html: `<div style="width:${isSelected ? 18 : 13}px;height:${isSelected ? 18 : 13}px;border-radius:50%;background:${isSelected ? '#0b5d56' : '#0f766e'};border:${isSelected ? '3px solid #fef08a' : '2px solid #fff'};box-shadow:0 2px 5px rgba(15,28,26,0.28);"></div>`,
        iconSize: [isSelected ? 18 : 13, isSelected ? 18 : 13],
        iconAnchor: [isSelected ? 9 : 6.5, isSelected ? 9 : 6.5],
      });

      const mapsUrl = buildGoogleMapsUrl(k.lat, k.lng, k.address);
      const phoneHtml = k.phone
        ? `<div style="margin-top:4px;">📞 <a href="tel:${escapeHtml(k.phone)}">${escapeHtml(k.phone)}</a></div>`
        : '';
      const distHtml = k.distKm !== null && k.distKm !== undefined
        ? `<span style="color:#047857;font-weight:700;"> • ${escapeHtml(formatDistanceKm(k.distKm))}</span>`
        : '';

      const marker = L.marker([k.lat, k.lng], { icon, zIndexOffset: isSelected ? 500 : 0 })
        .bindPopup(
          `<div style="min-width:190px;">
            <div style="font-family:JetBrains Mono,monospace;font-size:11px;font-weight:700;color:#0b5d56;">${escapeHtml(k.code)}${distHtml}</div>
            <div style="font-size:13px;font-weight:600;margin-top:3px;color:#0f1c1a;">${escapeHtml(k.address || k.district)}</div>
            <div style="font-size:11px;color:#5d726e;margin-top:2px;">${escapeHtml(k.district)}, ${escapeHtml(k.state)}${k.pin ? ` — ${escapeHtml(k.pin)}` : ''}</div>
            ${phoneHtml}
            <div style="margin-top:6px;"><a href="${mapsUrl}" target="_blank" rel="noreferrer" style="font-weight:600;font-size:12px;">Open Directions →</a></div>
          </div>`
        );

      marker.on('click', () => {
        if (onSelectKendra) onSelectKendra(k.code);
      });
      marker.addTo(group);
      markerMapRef.current.set(k.code, marker);
      boundsPoints.push([k.lat, k.lng]);
    }

    if (boundsPoints.length > 1) {
      const b = L.latLngBounds(boundsPoints);
      map.fitBounds(b, { padding: [36, 36], maxZoom: 14 });
    } else if (hasCenter) {
      map.setView([center.lat, center.lng], 12);
    }
  }, [center?.lat, center?.lng, radiusKm, kendras, selectedCode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedCode) return;
    const marker = markerMapRef.current.get(selectedCode);
    if (marker) {
      map.panTo(marker.getLatLng(), { animate: true, duration: 0.35 });
      marker.openPopup();
    }
  }, [selectedCode]);

  return <div ref={containerRef} id="kendra-leaflet-map" className="map-container" aria-label="Interactive map of active Jan Aushadhi Kendras" />;
}
