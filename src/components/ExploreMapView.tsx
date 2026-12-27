import React, { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Shop } from '../types';

interface ExploreMapViewProps {
  shops: Shop[];
  onSelectShop: (shopId: string) => void;
  centerLat?: number | null;
  centerLng?: number | null;
}

const DEFAULT_CENTER: [number, number] = [12.9716, 77.5946];

function hasValidCoordinates(shop: Shop): boolean {
  const lat = shop.location?.latitude;
  const lng = shop.location?.longitude;
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat === 0 && lng === 0) return false;
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

function createPinIcon(isVerified: boolean): L.DivIcon {
  const fill = isVerified ? '#0F766E' : '#00355F';
  return L.divIcon({
    className: 'nearnest-explore-pin',
    html: `<div style="width:28px;height:36px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.28));">
      <svg width="24" height="32" viewBox="0 0 28 36" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M14 0C6.268 0 0 6.268 0 14C0 24.5 14 36 14 36C14 36 28 24.5 28 14C28 6.268 21.732 0 14 0Z" fill="${fill}"/>
        <circle cx="14" cy="14" r="5" fill="#FFFFFF"/>
      </svg>
    </div>`,
    iconSize: [28, 36],
    iconAnchor: [14, 34],
    popupAnchor: [0, -30],
  });
}

export const ExploreMapView: React.FC<ExploreMapViewProps> = ({
  shops,
  onSelectShop,
  centerLat,
  centerLng,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectShop);
  onSelectRef.current = onSelectShop;

  const mappableShops = useMemo(() => shops.filter(hasValidCoordinates), [shops]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const initialCenter: [number, number] =
      typeof centerLat === 'number' &&
      typeof centerLng === 'number' &&
      Number.isFinite(centerLat) &&
      Number.isFinite(centerLng)
        ? [centerLat, centerLng]
        : mappableShops.length > 0
        ? [mappableShops[0].location!.latitude!, mappableShops[0].location!.longitude!]
        : DEFAULT_CENTER;

    const map = L.map(el, {
      center: initialCenter,
      zoom: 12,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    setTimeout(() => {
      map.invalidateSize();
    }, 120);

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    if (mappableShops.length === 0) {
      if (
        typeof centerLat === 'number' &&
        typeof centerLng === 'number' &&
        Number.isFinite(centerLat) &&
        Number.isFinite(centerLng)
      ) {
        map.setView([centerLat, centerLng], 12);
      }
      return;
    }

    const bounds = L.latLngBounds([]);

    for (const shop of mappableShops) {
      const lat = shop.location!.latitude!;
      const lng = shop.location!.longitude!;
      bounds.extend([lat, lng]);

      const isVerified = shop.ownershipStatus === 'Verified';
      const marker = L.marker([lat, lng], {
        icon: createPinIcon(isVerified),
      });

      // Build popup safely with DOM nodes so user-supplied strings never inject HTML
      const wrap = document.createElement('div');
      wrap.style.minWidth = '190px';
      wrap.style.maxWidth = '240px';
      wrap.style.fontFamily = 'inherit';

      const title = document.createElement('div');
      title.textContent = shop.name;
      title.style.fontWeight = '600';
      title.style.fontSize = '14px';
      title.style.color = '#0f172a';
      wrap.appendChild(title);

      const meta = document.createElement('div');
      const parts = [
        shop.categoryName || 'Local Business',
        [shop.location?.area, shop.location?.city].filter(Boolean).join(', '),
      ].filter(Boolean);
      meta.textContent = parts.join(' · ');
      meta.style.fontSize = '12px';
      meta.style.color = '#475569';
      meta.style.marginTop = '2px';
      wrap.appendChild(meta);

      if (isVerified) {
        const verifiedEl = document.createElement('div');
        verifiedEl.textContent = 'Owner Verified';
        verifiedEl.style.fontSize = '11px';
        verifiedEl.style.fontWeight = '600';
        verifiedEl.style.color = '#0F766E';
        verifiedEl.style.marginTop = '4px';
        wrap.appendChild(verifiedEl);
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = 'View storefront';
      btn.style.marginTop = '8px';
      btn.style.padding = '5px 10px';
      btn.style.borderRadius = '4px';
      btn.style.border = 'none';
      btn.style.background = '#00355F';
      btn.style.color = '#FFFFFF';
      btn.style.fontSize = '12px';
      btn.style.fontWeight = '600';
      btn.style.cursor = 'pointer';
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onSelectRef.current(shop.id);
      });
      wrap.appendChild(btn);

      marker.bindPopup(wrap);
      marker.addTo(group);
    }

    if (mappableShops.length === 1) {
      map.setView(bounds.getCenter(), 15);
    } else if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
    }
  }, [mappableShops, centerLat, centerLng]);

  return (
    <div className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden flex flex-col">
      <div className="px-4 py-2.5 border-b border-light-outline-variant bg-light-surface-container-low flex flex-wrap items-center justify-between gap-2">
        <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
          {mappableShops.length > 0
            ? `Showing ${mappableShops.length} pinned business${
                mappableShops.length === 1 ? '' : 'es'
              } on OpenStreetMap`
            : 'None of the currently filtered listings include map coordinates.'}
        </p>
        <p className="font-label text-label-sm text-light-on-surface-variant">
          Click any pin to view storefront details
        </p>
      </div>
      <div
        ref={containerRef}
        className="w-full h-[520px] bg-light-surface-container z-0"
      />
    </div>
  );
};
