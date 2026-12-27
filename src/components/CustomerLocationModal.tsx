import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';

export const CustomerLocationModal: React.FC = () => {
  const {
    customerLocation,
    locationModalOpen,
    setLocationModalOpen,
    locationDetecting,
    locationError,
    requestBrowserLocation,
    setManualLocation,
    clearCustomerLocation,
    locationOptions,
  } = useApp();

  const [city, setCity] = useState(customerLocation.city || '');
  const [area, setArea] = useState(customerLocation.area || '');
  const [pinCode, setPinCode] = useState(customerLocation.pinCode || '');
  const [stateVal, setStateVal] = useState(customerLocation.state || '');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (locationModalOpen) {
      setCity(customerLocation.city || '');
      setArea(customerLocation.area || '');
      setPinCode(customerLocation.pinCode || '');
      setStateVal(customerLocation.state || '');
      setFormError(null);
    }
  }, [locationModalOpen, customerLocation]);

  if (!locationModalOpen) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!city.trim() && !area.trim() && !pinCode.trim()) {
      setFormError('Enter at least a city, area, or PIN code to filter nearby shops.');
      return;
    }
    setManualLocation({
      city: city.trim(),
      area: area.trim(),
      pinCode: pinCode.trim(),
      state: stateVal.trim(),
    });
    setLocationModalOpen(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-location-modal-title"
      className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg bg-light-surface border border-light-outline-variant rounded-lg p-6 shadow-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <span className="w-10 h-10 rounded bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                location_on
              </span>
            </span>
            <div>
              <h2
                id="customer-location-modal-title"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                Set your delivery &amp; discovery location
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Allow NearNest to access your location to discover nearby shops and products.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLocationModalOpen(false)}
            aria-label="Close location modal"
            className="p-1.5 rounded text-light-outline hover:text-light-on-surface cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        {/* GPS Detection */}
        <div className="p-4 rounded-md border border-light-outline-variant bg-light-surface-container-low mb-5">
          <button
            type="button"
            disabled={locationDetecting}
            onClick={async () => {
              const ok = await requestBrowserLocation();
              if (ok) {
                setLocationModalOpen(false);
              }
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-60 cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              my_location
            </span>
            <span>
              {locationDetecting ? 'Detecting current GPS...' : 'Use My Current Location'}
            </span>
          </button>

          {customerLocation.latitude !== null && customerLocation.longitude !== null && (
            <p className="mt-2 font-mono text-mono-sm text-light-secondary tabular-nums">
              Active GPS: {customerLocation.latitude.toFixed(4)}, {customerLocation.longitude.toFixed(4)}
            </p>
          )}
          {locationError && (
            <p className="mt-2 font-body text-body-sm text-light-error" role="alert">
              {locationError}
            </p>
          )}
        </div>

        {/* Manual Entry */}
        <form onSubmit={handleManualSubmit} className="flex flex-col gap-3.5">
          <div className="flex items-center justify-between">
            <h3 className="font-title text-title-sm text-light-on-surface">
              Enter Location Manually
            </h3>
            {(customerLocation.city || customerLocation.pinCode || customerLocation.latitude !== null) && (
              <button
                type="button"
                onClick={() => {
                  clearCustomerLocation();
                  setLocationModalOpen(false);
                }}
                className="font-label text-label-sm text-light-error hover:underline cursor-pointer"
              >
                Clear saved location
              </button>
            )}
          </div>

          {formError && (
            <div className="px-3 py-2 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface">City</span>
              <input
                type="text"
                list="nearnest-city-suggestions"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g. Bengaluru"
                className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
              />
              <datalist id="nearnest-city-suggestions">
                {locationOptions.cities.slice(0, 40).map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface">
                Area / Neighbourhood
              </span>
              <input
                type="text"
                list="nearnest-area-suggestions"
                value={area}
                onChange={(e) => setArea(e.target.value)}
                placeholder="e.g. Indiranagar"
                className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
              />
              <datalist id="nearnest-area-suggestions">
                {locationOptions.areas.slice(0, 40).map((a) => (
                  <option key={a} value={a} />
                ))}
              </datalist>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface">PIN Code</span>
              <input
                type="text"
                value={pinCode}
                onChange={(e) => setPinCode(e.target.value)}
                placeholder="e.g. 560038"
                className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-mono text-mono-sm tabular-nums focus:border-light-primary focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface">
                State (optional)
              </span>
              <input
                type="text"
                value={stateVal}
                onChange={(e) => setStateVal(e.target.value)}
                placeholder="e.g. Karnataka"
                className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setLocationModalOpen(false)}
              className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container cursor-pointer"
            >
              Apply location
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
