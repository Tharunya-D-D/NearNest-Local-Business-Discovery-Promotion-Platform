import React, { useEffect, useState } from 'react';
import { LocationMapPicker } from '../components/LocationMapPicker';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type { Shop, ShopFormPayload, VendorApprovalResult } from '../types';

export const VendorRegisterPage: React.FC = () => {
  const { categories, sessionUser, registerShopOwner, applyForVendorAccess, refreshPublicData, navigate } = useApp();
  const [upgradingRole, setUpgradingRole] = useState(false);

  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [ownerName, setOwnerName] = useState(sessionUser?.name || '');
  const [ownerEmail, setOwnerEmail] = useState(sessionUser?.email || '');
  const [password, setPassword] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [publicEmail, setPublicEmail] = useState('');
  const [openingTime, setOpeningTime] = useState('09:00 AM');
  const [closingTime, setClosingTime] = useState('09:00 PM');

  // Optional fields
  const [description, setDescription] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [gstNumber, setGstNumber] = useState('');

  // Location fields
  const [addressLine, setAddressLine] = useState('');
  const [stateVal, setStateVal] = useState('');
  const [district, setDistrict] = useState('');
  const [city, setCity] = useState('');
  const [area, setArea] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [googleMapsUrl, setGoogleMapsUrl] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');

  // Initial delivery / pickup preferences
  const [deliveryEnabled, setDeliveryEnabled] = useState(true);
  const [pickupEnabled, setPickupEnabled] = useState(true);
  const [deliveryRadiusKm, setDeliveryRadiusKm] = useState('5');
  const [deliveryFee, setDeliveryFee] = useState('25');

  const [photoUrl, setPhotoUrl] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedShop, setSubmittedShop] = useState<Shop | null>(null);
  const [approvalResult, setApprovalResult] = useState<VendorApprovalResult | null>(null);
  const [submitMessage, setSubmitMessage] = useState('');

  useEffect(() => {
    if (!categoryId && categories.length > 0) {
      setCategoryId(categories[0].id);
    }
  }, [categories, categoryId]);

  useEffect(() => {
    if (sessionUser && (sessionUser.role === 'customer' || sessionUser.role === 'vendor')) {
      if (!ownerName) setOwnerName(sessionUser.name);
      if (!ownerEmail) setOwnerEmail(sessionUser.email);
    }
  }, [sessionUser, ownerName, ownerEmail]);

  const submitRegistration = async (allowIncompleteDraft: boolean) => {
    setError(null);

    if (!name.trim() || name.trim().length < 2) {
      setError('Shop name must be at least 2 characters.');
      return;
    }
    if (!categoryId) {
      setError('Please select a business category.');
      return;
    }
    if (!sessionUser && password.length < 8) {
      setError('Please create an account password of at least 8 characters.');
      return;
    }

    const latNum = latitude.trim() ? Number(latitude.trim()) : null;
    const lngNum = longitude.trim() ? Number(longitude.trim()) : null;
    if (latNum !== null && (Number.isNaN(latNum) || latNum < -90 || latNum > 90)) {
      setError('Latitude must be a valid number between -90 and 90.');
      return;
    }
    if (lngNum !== null && (Number.isNaN(lngNum) || lngNum < -180 || lngNum > 180)) {
      setError('Longitude must be a valid number between -180 and 180.');
      return;
    }

    if (!allowIncompleteDraft) {
      if (!ownerName.trim() || !mobileNumber.trim() || !addressLine.trim() || !city.trim() || !pinCode.trim()) {
        setError('Please fill all mandatory fields (Owner Name, Mobile Number, Address, City, and PIN Code).');
        return;
      }
      if (!openingTime.trim() || !closingTime.trim()) {
        setError('Opening time and closing time are required for instant approval.');
        return;
      }
      if (latNum === null || lngNum === null) {
        setError('Please drop your shop pin on the map or enter latitude & longitude (or save as an incomplete draft).');
        return;
      }
    }

    const combinedHours =
      openingTime.trim() && closingTime.trim()
        ? `${openingTime.trim()} - ${closingTime.trim()}`
        : '';

    const payload: ShopFormPayload = {
      name: name.trim(),
      categoryId,
      ownerName: ownerName.trim(),
      ownerEmail: ownerEmail.trim(),
      password: sessionUser ? undefined : password,
      mobileNumber: mobileNumber.trim(),
      email: publicEmail.trim() || ownerEmail.trim(),
      description: description.trim(),
      openingHours: combinedHours,
      openingTime: openingTime.trim(),
      closingTime: closingTime.trim(),
      gstNumber: gstNumber.trim(),
      logoUrl: logoUrl.trim(),
      allowIncompleteDraft,
      deliverySettings: {
        deliveryEnabled,
        pickupEnabled,
        deliveryAvailable: deliveryEnabled,
        deliveryRadiusKm: Math.max(0.5, Number(deliveryRadiusKm) || 5),
        deliveryFee: Math.max(0, Number(deliveryFee) || 0),
        deliveryMode:
          deliveryEnabled && pickupEnabled
            ? 'both'
            : deliveryEnabled
            ? 'vendor_delivery'
            : 'shop_pickup',
      },
      isOpenNow: true,
      location: {
        addressLine: addressLine.trim(),
        state: stateVal.trim(),
        district: district.trim(),
        city: city.trim(),
        area: area.trim(),
        pinCode: pinCode.trim(),
        latitude: latNum,
        longitude: lngNum,
        googleMapsUrl: googleMapsUrl.trim(),
      },
      images: photoUrl.trim()
        ? [{ imageUrl: photoUrl.trim(), caption: `${name.trim()} storefront`, isPrimary: true }]
        : [],
    };

    setSubmitting(true);
    try {
      const result = await registerShopOwner(payload);
      let finalShop = result.shop;

      if (photoFile) {
        try {
          const uploaded = await api.uploadImage(photoFile);
          const updatedImages = [
            { imageUrl: uploaded.imageUrl, caption: `${name.trim()} storefront`, isPrimary: true },
            ...(payload.images || []).map((img) => ({ ...img, isPrimary: false })),
          ];
          if (finalShop.status === 'active' || finalShop.approvalStatus === 'PENDING_DETAILS') {
            const updated = await api.updateVendorShop(finalShop.id, {
              ...payload,
              images: updatedImages,
            });
            finalShop = updated.shop;
          }
        } catch {
          // Optional photo upload fallback
        }
      }

      setSubmittedShop(finalShop);
      setApprovalResult(result.approvalResult || null);
      setSubmitMessage(result.message);
      await refreshPublicData();
    } catch (err: any) {
      setError(err?.message || 'Unable to submit shop registration. Please review your details.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitRegistration(false);
  };

  return (
    <div className="min-h-screen flex flex-col bg-light-surface-container-low text-light-on-surface font-body">
      <header className="bg-light-surface border-b border-light-outline-variant">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="flex items-center gap-2.5 text-light-primary cursor-pointer whitespace-nowrap shrink-0"
          >
            <span className="w-9 h-9 rounded bg-light-primary text-light-on-primary flex items-center justify-center">
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                storefront
              </span>
            </span>
            <span className="font-headline text-headline-sm text-light-on-surface">NearNest</span>
          </button>
          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={() => navigate('vendor-login')}
              className="font-label text-label-lg text-light-primary hover:underline cursor-pointer whitespace-nowrap"
            >
              Shop owner sign in
            </button>
            <button
              type="button"
              onClick={() => navigate('home')}
              className="font-label text-label-lg text-light-on-surface-variant hover:text-light-primary cursor-pointer whitespace-nowrap"
            >
              Back to home
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        {submittedShop ? (
          <div className="w-full max-w-xl bg-light-surface border border-light-outline-variant rounded-lg p-8 shadow-sm text-center">
            {approvalResult?.approvalStatus === 'APPROVED' || submittedShop.status === 'active' ? (
              <>
                <span className="inline-flex w-14 h-14 rounded-full bg-success-container text-on-success-container items-center justify-center mb-4">
                  <span className="material-symbols-outlined text-3xl" aria-hidden="true">
                    verified
                  </span>
                </span>
                <span className="block font-label text-label-sm text-light-secondary uppercase tracking-wider mb-1">
                  Automatically Approved · Profile {submittedShop.profileCompletion ?? approvalResult?.profileCompletion ?? 100}% Complete
                </span>
                <h1 className="font-headline text-headline-lg text-light-on-surface mb-2">
                  {submittedShop.name} is now live
                </h1>
              </>
            ) : approvalResult?.approvalStatus === 'PENDING_DETAILS' ? (
              <>
                <span className="inline-flex w-14 h-14 rounded-full bg-warning-container text-on-warning-container items-center justify-center mb-4">
                  <span className="material-symbols-outlined text-3xl" aria-hidden="true">
                    edit_note
                  </span>
                </span>
                <span className="block font-label text-label-sm text-warning uppercase tracking-wider mb-1">
                  Status: Pending Details
                </span>
                <h1 className="font-headline text-headline-lg text-light-on-surface mb-2">
                  Complete {submittedShop.name} to go live
                </h1>
              </>
            ) : (
              <>
                <span className="inline-flex w-14 h-14 rounded-full bg-light-error-container text-light-on-error-container items-center justify-center mb-4">
                  <span className="material-symbols-outlined text-3xl" aria-hidden="true">
                    policy
                  </span>
                </span>
                <span className="block font-label text-label-sm text-light-error uppercase tracking-wider mb-1">
                  Status: Flagged for Manual Review
                </span>
                <h1 className="font-headline text-headline-lg text-light-on-surface mb-2">
                  {submittedShop.name} submitted for verification
                </h1>
              </>
            )}

            <p className="font-body text-body-md text-light-on-surface-variant mb-4">
              {submitMessage}
            </p>

            {approvalResult && approvalResult.missingMandatoryFields.length > 0 && (
              <div className="mb-5 p-3 rounded border border-light-outline-variant bg-light-surface-container-low text-left">
                <p className="font-label text-label-sm text-light-on-surface mb-1">
                  Missing mandatory fields:
                </p>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {approvalResult.missingMandatoryFields.join(' · ')}
                </p>
              </div>
            )}

            {approvalResult &&
              approvalResult.approvalStatus === 'APPROVED' &&
              approvalResult.missingOptionalFields.length > 0 && (
                <div className="mb-5 p-3 rounded border border-light-outline-variant bg-light-surface-container-low text-left">
                  <p className="font-label text-label-sm text-light-on-surface mb-1">
                    Optional items to reach 100% profile score:
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    {approvalResult.missingOptionalFields.join(' · ')}
                  </p>
                </div>
              )}

            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <button
                type="button"
                onClick={() => navigate('vendor-dashboard')}
                className="px-5 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container cursor-pointer"
              >
                Open vendor dashboard
              </button>
              {submittedShop.status === 'active' && (
                <button
                  type="button"
                  onClick={() => navigate('vendor-products')}
                  className="px-5 py-2.5 rounded border border-light-primary font-label text-label-lg text-light-primary hover:bg-light-surface-container-low cursor-pointer"
                >
                  Add products &amp; stock
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate('home')}
                className="px-5 py-2.5 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
              >
                Return home
              </button>
            </div>
          </div>
        ) : (
          <div className="w-full max-w-3xl bg-light-surface border border-light-outline-variant rounded-lg p-8 shadow-sm">
            <div className="mb-6">
              <p className="font-label text-label-md text-light-secondary uppercase tracking-wider mb-1">
                Automatic Vendor Onboarding
              </p>
              <h1 className="font-headline text-headline-lg text-light-on-surface">
                Register your local shop on NearNest
              </h1>
              <p className="font-body text-body-md text-light-on-surface-variant mt-1">
                Complete all mandatory storefront and coordinate details for instant approval and immediate access to products, stock, and orders.
              </p>
            </div>

            {sessionUser?.role === 'customer' && (
              <div className="mb-5 p-4 rounded-md border border-light-outline-variant bg-light-surface-container-low flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="font-title text-title-sm text-light-on-surface">
                    Signed in as {sessionUser.email}
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Registering a shop or upgrading below uses your existing NearNest identity—no duplicate account needed.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={upgradingRole}
                  onClick={async () => {
                    setError(null);
                    setUpgradingRole(true);
                    try {
                      await applyForVendorAccess();
                      navigate('vendor-claim');
                    } catch (err: any) {
                      setError(err?.message || 'Could not upgrade account to vendor');
                    } finally {
                      setUpgradingRole(false);
                    }
                  }}
                  className="px-4 py-2 rounded border border-light-primary font-label text-label-md text-light-primary hover:bg-light-surface cursor-pointer whitespace-nowrap shrink-0"
                >
                  {upgradingRole ? 'Upgrading...' : 'Upgrade & claim existing shop'}
                </button>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mb-5 px-4 py-3 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="flex flex-col gap-5">
              {/* Mandatory Identity */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">Shop name *</span>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Greenleaf Fresh Market"
                    className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Shop category *
                  </span>
                  <select
                    required
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                  >
                    {categories.length === 0 ? (
                      <option value="">Loading categories...</option>
                    ) : (
                      categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))
                    )}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Owner full name *
                  </span>
                  <input
                    type="text"
                    required
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="Your name"
                    className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Mobile number *
                  </span>
                  <input
                    type="tel"
                    required
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Owner email (account sign in) *
                  </span>
                  <input
                    type="email"
                    required
                    disabled={Boolean(sessionUser && sessionUser.role !== 'admin')}
                    value={ownerEmail}
                    onChange={(e) => setOwnerEmail(e.target.value)}
                    placeholder="owner@shop.com"
                    className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface disabled:bg-light-surface-container-low focus:border-light-primary focus:outline-none"
                  />
                </label>

                {!sessionUser ? (
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md text-light-on-surface">
                      Account password *
                    </span>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                    />
                  </label>
                ) : (
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md text-light-on-surface">
                      Public shop enquiry email (optional)
                    </span>
                    <input
                      type="email"
                      value={publicEmail}
                      onChange={(e) => setPublicEmail(e.target.value)}
                      placeholder="hello@shop.com"
                      className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                    />
                  </label>
                )}
              </div>

              {/* Mandatory Opening & Closing Hours */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Opening time *
                  </span>
                  <input
                    type="text"
                    required
                    value={openingTime}
                    onChange={(e) => setOpeningTime(e.target.value)}
                    placeholder="09:00 AM"
                    className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Closing time *
                  </span>
                  <input
                    type="text"
                    required
                    value={closingTime}
                    onChange={(e) => setClosingTime(e.target.value)}
                    placeholder="09:00 PM"
                    className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                  />
                </label>
              </div>

              {/* Complete Location & Interactive Map Pin */}
              <div className="border border-light-outline-variant rounded-md p-4 bg-light-surface-container-low flex flex-col gap-3">
                <p className="font-title text-title-sm text-light-on-surface">
                  Complete Shop Address &amp; Map Coordinates
                </p>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">
                    Complete street address *
                  </span>
                  <input
                    type="text"
                    required
                    value={addressLine}
                    onChange={(e) => setAddressLine(e.target.value)}
                    placeholder="Building no., street, landmark"
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface">City *</span>
                    <input
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="e.g. Bengaluru"
                      className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface">
                      PIN Code *
                    </span>
                    <input
                      type="text"
                      required
                      value={pinCode}
                      onChange={(e) => setPinCode(e.target.value)}
                      placeholder="560038"
                      className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-mono text-mono-sm tabular-nums focus:border-light-primary focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface">
                      Area / Locality (optional)
                    </span>
                    <input
                      type="text"
                      value={area}
                      onChange={(e) => setArea(e.target.value)}
                      placeholder="e.g. Indiranagar"
                      className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface">
                      District (optional)
                    </span>
                    <input
                      type="text"
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      placeholder="e.g. Bengaluru Urban"
                      className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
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
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface">
                      Google Maps link (optional)
                    </span>
                    <input
                      type="url"
                      value={googleMapsUrl}
                      onChange={(e) => setGoogleMapsUrl(e.target.value)}
                      placeholder="https://maps.google.com/..."
                      className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
                    />
                  </label>
                </div>

                <div className="pt-2 border-t border-light-outline-variant">
                  <LocationMapPicker
                    latitude={latitude}
                    longitude={longitude}
                    onChange={(lat, lng) => {
                      setLatitude(lat);
                      setLongitude(lng);
                    }}
                  />
                </div>
              </div>

              {/* Delivery & Pickup Quick Defaults */}
              <div className="border border-light-outline-variant rounded-md p-4 bg-light-surface flex flex-col gap-3">
                <p className="font-title text-title-sm text-light-on-surface">
                  Fulfillment Defaults (adjustable anytime in dashboard)
                </p>
                <div className="flex flex-wrap gap-6">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={deliveryEnabled}
                      onChange={(e) => setDeliveryEnabled(e.target.checked)}
                      className="rounded border-light-outline-variant text-light-primary"
                    />
                    <span className="font-label text-label-md">Offer Local Home Delivery</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pickupEnabled}
                      onChange={(e) => setPickupEnabled(e.target.checked)}
                      className="rounded border-light-outline-variant text-light-primary"
                    />
                    <span className="font-label text-label-md">Offer In-Shop Pickup</span>
                  </label>
                </div>
                {deliveryEnabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-on-surface">
                        Delivery radius (km)
                      </span>
                      <input
                        type="number"
                        min={0.5}
                        step={0.5}
                        value={deliveryRadiusKm}
                        onChange={(e) => setDeliveryRadiusKm(e.target.value)}
                        className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm tabular-nums"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-on-surface">
                        Delivery fee (₹)
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={deliveryFee}
                        onChange={(e) => setDeliveryFee(e.target.value)}
                        className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm tabular-nums"
                      />
                    </label>
                  </div>
                )}
              </div>

              {/* Optional Storefront Enrichment */}
              <div className="border border-light-outline-variant rounded-md p-4 bg-light-surface flex flex-col gap-4">
                <div>
                  <p className="font-title text-title-sm text-light-on-surface">
                    Optional Business Information (boosts profile completeness %)
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    You can leave these blank now and add them anytime from your dashboard.
                  </p>
                </div>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Shop description (optional)
                  </span>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe what your shop offers, specialties, or delivery/pickup notes..."
                    className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md text-light-on-surface">
                      GSTIN / Tax Registration (optional)
                    </span>
                    <input
                      type="text"
                      value={gstNumber}
                      onChange={(e) => setGstNumber(e.target.value)}
                      placeholder="e.g. 29ABCDE1234F1Z5"
                      className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2 font-mono text-mono-sm focus:border-light-primary focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md text-light-on-surface">
                      Shop logo URL (optional)
                    </span>
                    <input
                      type="url"
                      value={logoUrl}
                      onChange={(e) => setLogoUrl(e.target.value)}
                      placeholder="https://..."
                      className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md text-light-on-surface">
                      Upload storefront photo (optional)
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                      className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md text-light-on-surface">
                      Or paste storefront image URL (optional)
                    </span>
                    <input
                      type="url"
                      value={photoUrl}
                      onChange={(e) => setPhotoUrl(e.target.value)}
                      placeholder="https://..."
                      className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                    />
                  </label>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-60 transition-colors duration-state-change cursor-pointer"
                >
                  {submitting ? 'Evaluating & registering...' : 'Register & Activate Shop'}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => submitRegistration(true)}
                  className="px-5 py-3 rounded border border-light-outline-variant bg-light-surface font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-60 cursor-pointer"
                >
                  Save incomplete draft
                </button>
              </div>
            </form>

            <div className="mt-6 pt-6 border-t border-light-outline-variant text-center">
              <p className="font-body text-body-md text-light-on-surface-variant">
                Already registered?
                <button
                  type="button"
                  onClick={() => navigate('vendor-login')}
                  className="font-label text-label-lg text-light-primary hover:underline ml-1 cursor-pointer"
                >
                  Sign in to Shop Owner Portal
                </button>
              </p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
