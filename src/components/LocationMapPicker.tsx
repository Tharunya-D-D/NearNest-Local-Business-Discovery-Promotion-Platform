import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface LocationMapPickerProps {
  latitude: string;
  longitude: string;
  onChange: (lat: string, lng: string) => void;
  heightClass?: string;
}

const DEFAULT_CENTER: [number, number] = [12.9716, 77.5946];

function createShopPinIcon(): L.DivIcon {
  return L.divIcon({
    className: 'nearnest-map-pin',
    html: `<div style="width:32px;height:40px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 2px 4px rgba(0,53,95,0.35));">
      <svg width="28" height="36" viewBox="0 0 28 36" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M14 0C6.268 0 0 6.268 0 14C0 24.5 14 36 14 36C14 36 28 24.5 28 14C28 6.268 21.732 0 14 0Z" fill="#00355F"/>
        <circle cx="14" cy="14" r="5.5" fill="#FFFFFF"/>
      </svg>
    </div>`,
    iconSize: [32, 40],
    iconAnchor: [16, 38],
  });
}

export const LocationMapPicker: React.FC<LocationMapPickerProps> = ({
  latitude,
  longitude,
  onChange,
  heightClass = 'h-60',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [detecting, setDetecting] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  const parsedLat = latitude.trim() !== '' && Number.isFinite(Number(latitude)) ? Number(latitude) : null;
  const parsedLng = longitude.trim() !== '' && Number.isFinite(Number(longitude)) ? Number(longitude) : null;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const hasCoords = parsedLat !== null && parsedLng !== null;
    const initialCenter: [number, number] = hasCoords ? [parsedLat!, parsedLng!] : DEFAULT_CENTER;

    const map = L.map(el, {
      center: initialCenter,
      zoom: hasCoords ? 15 : 11,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const icon = createShopPinIcon();
    const marker = L.marker(initialCenter, {
      draggable: true,
      icon,
    }).addTo(map);

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      onChangeRef.current(pos.lat.toFixed(6), pos.lng.toFixed(6));
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      marker.setLatLng(e.latlng);
      onChangeRef.current(e.latlng.lat.toFixed(6), e.latlng.lng.toFixed(6));
    });

    mapRef.current = map;
    markerRef.current = marker;

    setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;
    if (
      parsedLat !== null &&
      parsedLng !== null &&
      parsedLat >= -90 &&
      parsedLat <= 90 &&
      parsedLng >= -180 &&
      parsedLng <= 180
    ) {
      const current = marker.getLatLng();
      if (Math.abs(current.lat - parsedLat) > 0.0001 || Math.abs(current.lng - parsedLng) > 0.0001) {
        marker.setLatLng([parsedLat, parsedLng]);
        map.setView([parsedLat, parsedLng], Math.max(map.getZoom(), 14));
      }
    }
  }, [parsedLat, parsedLng]);

  const handleDetectGps = () => {
    setGeoError(null);
    if (!navigator.geolocation) {
      setGeoError('Browser geolocation is unavailable. Click on the map or enter coordinates manually.');
      return;
    }
    setDetecting(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const latStr = pos.coords.latitude.toFixed(6);
        const lngStr = pos.coords.longitude.toFixed(6);
        onChange(latStr, lngStr);
        if (mapRef.current && markerRef.current) {
          markerRef.current.setLatLng([pos.coords.latitude, pos.coords.longitude]);
          mapRef.current.setView([pos.coords.latitude, pos.coords.longitude], 16);
        }
        setDetecting(false);
      },
      (err) => {
        setDetecting(false);
        setGeoError(err.message || 'Location access denied. Click the map to drop your shop pin manually.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-body text-body-sm text-light-on-surface-variant">
          Click anywhere on the map or drag the pin to place your exact storefront coordinates.
        </p>
        <button
          type="button"
          onClick={handleDetectGps}
          disabled={detecting}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-primary text-light-primary bg-light-surface hover:bg-light-surface-container-low font-label text-label-md cursor-pointer disabled:opacity-60 whitespace-nowrap"
        >
          <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
            my_location
          </span>
          <span>{detecting ? 'Detecting GPS...' : 'Detect Shop GPS'}</span>
        </button>
      </div>

      {geoError && (
        <p className="font-body text-body-sm text-light-error" role="status">
          {geoError}
        </p>
      )}

      <div
        ref={containerRef}
        className={`w-full ${heightClass} rounded border border-light-outline-variant overflow-hidden bg-light-surface-container z-0`}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface">
            Shop Latitude *
          </span>
          <input
            type="text"
            value={latitude}
            onChange={(e) => onChange(e.target.value, longitude)}
            placeholder="e.g. 12.971600"
            className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-mono text-mono-sm tabular-nums focus:border-light-primary focus:outline-none"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface">
            Shop Longitude *
          </span>
          <input
            type="text"
            value={longitude}
            onChange={(e) => onChange(latitude, e.target.value)}
            placeholder="e.g. 77.594600"
            className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-mono text-mono-sm tabular-nums focus:border-light-primary focus:outline-none"
          />
        </label>
      </div>
    </div>
  );
};
