import React, { useEffect, useState } from 'react';
import { BusinessHealthScoreWidget } from '../components/BusinessHealthScoreWidget';
import { LocationMapPicker } from '../components/LocationMapPicker';
import { ResilientImage } from '../components/ResilientImage';
import { SetPasswordCard } from '../components/SetPasswordCard';
import { VendorQrPosterCard } from '../components/StorefrontExtras';
import { VendorWeeklyHoursCard } from '../components/VendorGrowthWidgets';
import { VendorSidebarLayout } from '../components/VendorSidebarLayout';
import { useApp } from '../context/AppContext';
import { useVendor } from '../context/VendorContext';
import { api } from '../services/api';

export const VendorProfilePage: React.FC = () => {
  const { categories, refreshPublicData, navigate } = useApp();
  const {
    activeShop,
    canManageActiveShop,
    isPendingDetailsShop,
    vendorEnquiries,
    vendorSalesOverview,
    reloadVendorData,
  } = useVendor();

  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [openingHours, setOpeningHours] = useState('');
  const [openingTime, setOpeningTime] = useState('');
  const [closingTime, setClosingTime] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [isOpenNow, setIsOpenNow] = useState(true);
  const [description, setDescription] = useState('');

  const [addressLine, setAddressLine] = useState('');
  const [stateVal, setStateVal] = useState('');
  const [district, setDistrict] = useState('');
  const [city, setCity] = useState('');
  const [area, setArea] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [googleMapsUrl, setGoogleMapsUrl] = useState('');

  const [images, setImages] = useState<{ imageUrl: string; caption: string; isPrimary: boolean }[]>(
    []
  );
  const [newImageUrl, setNewImageUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeShop) return;
    setName(activeShop.name);
    setCategoryId(activeShop.categoryId);
    setOwnerName(activeShop.ownerName);
    setMobileNumber(activeShop.mobileNumber);
    setEmail(activeShop.email);
    setWebsite(activeShop.website);
    setOpeningHours(activeShop.openingHours);
    setOpeningTime(activeShop.openingTime || '');
    setClosingTime(activeShop.closingTime || '');
    setGstNumber(activeShop.gstNumber || '');
    setLogoUrl(activeShop.logoUrl || '');
    setIsOpenNow(activeShop.isOpenNow);
    setDescription(activeShop.description);

    setAddressLine(activeShop.location?.addressLine || '');
    setStateVal(activeShop.location?.state || '');
    setDistrict(activeShop.location?.district || '');
    setCity(activeShop.location?.city || '');
    setArea(activeShop.location?.area || '');
    setPinCode(activeShop.location?.pinCode || '');
    setLatitude(
      activeShop.location?.latitude !== null && activeShop.location?.latitude !== undefined
        ? String(activeShop.location.latitude)
        : ''
    );
    setLongitude(
      activeShop.location?.longitude !== null && activeShop.location?.longitude !== undefined
        ? String(activeShop.location.longitude)
        : ''
    );
    setGoogleMapsUrl(activeShop.location?.googleMapsUrl || '');
    setImages(
      activeShop.images.map((img) => ({
        imageUrl: img.imageUrl,
        caption: img.caption || activeShop.name,
        isPrimary: img.isPrimary,
      }))
    );
  }, [activeShop]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setError(null);
    try {
      const res = await api.uploadImage(file);
      setImages((prev) => [
        ...prev,
        { imageUrl: res.imageUrl, caption: name || 'Shop photo', isPrimary: prev.length === 0 },
      ]);
    } catch (err: any) {
      setError(err?.message || 'Image upload failed');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleAddImageUrl = () => {
    const trimmed = newImageUrl.trim();
    if (!trimmed) return;
    setImages((prev) => [
      ...prev,
      { imageUrl: trimmed, caption: name || 'Shop photo', isPrimary: prev.length === 0 },
    ]);
    setNewImageUrl('');
  };

  const canSubmitProfile = canManageActiveShop || isPendingDetailsShop;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShop) return;
    setError(null);
    setSavedMessage(null);
    setSaving(true);
    try {
      const combinedHours =
        openingHours.trim() ||
        (openingTime.trim() && closingTime.trim()
          ? `${openingTime.trim()} - ${closingTime.trim()}`
          : '');
      const res = await api.updateVendorShop(activeShop.id, {
        name: name.trim(),
        categoryId,
        ownerName: ownerName.trim(),
        mobileNumber: mobileNumber.trim(),
        email: email.trim(),
        website: website.trim(),
        openingHours: combinedHours,
        openingTime: openingTime.trim(),
        closingTime: closingTime.trim(),
        gstNumber: gstNumber.trim(),
        logoUrl: logoUrl.trim(),
        isOpenNow,
        description: description.trim(),
        location: {
          addressLine: addressLine.trim(),
          state: stateVal.trim(),
          district: district.trim(),
          city: city.trim(),
          area: area.trim(),
          pinCode: pinCode.trim(),
          latitude: latitude.trim() ? Number(latitude.trim()) : null,
          longitude: longitude.trim() ? Number(longitude.trim()) : null,
          googleMapsUrl: googleMapsUrl.trim(),
        },
        images,
      });
      await Promise.all([reloadVendorData(), refreshPublicData()]);
      if (res.approvalResult?.approvalStatus === 'APPROVED') {
        setSavedMessage('Shop profile completed and automatically approved for public discovery.');
      } else if (res.approvalResult?.approvalStatus === 'PENDING_DETAILS') {
        setSavedMessage(
          `Saved. Still missing mandatory fields for auto-approval: ${res.approvalResult.missingMandatoryFields.join(', ')}.`
        );
      } else if (res.approvalResult?.approvalStatus === 'FLAGGED_REVIEW') {
        setSavedMessage(
          `Saved, and queued for admin verification: ${res.approvalResult.flagReason}`
        );
      } else {
        setSavedMessage('Shop profile changes saved to database.');
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to save shop profile');
    } finally {
      setSaving(false);
    }
  };

  const unreadEnquiriesCount = activeShop
    ? vendorEnquiries.filter((e) => e.shopId === activeShop.id && e.status === 'New').length
    : 0;

  const missingOptionalHints: string[] = [];
  if (!description.trim()) missingOptionalHints.push('Shop description');
  if (images.length === 0) missingOptionalHints.push('Storefront photo');
  if (!logoUrl.trim()) missingOptionalHints.push('Shop logo');
  if (!gstNumber.trim()) missingOptionalHints.push('GSTIN info');

  const completenessPct = activeShop?.profileCompletion ?? 0;

  return (
    <VendorSidebarLayout
      activeSection="vendor-dashboard"
      headerTitle="Shop profile & overview"
      headerRight={
        activeShop ? (
          <button
            type="button"
            onClick={() => navigate('business-details', { businessId: activeShop.id })}
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-primary hover:bg-light-surface-container-low cursor-pointer whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
              visibility
            </span>
            <span>Preview listing</span>
          </button>
        ) : undefined
      }
    >
      {activeShop && (
        <main className="flex-1 p-6 max-w-5xl w-full mx-auto flex flex-col gap-6">
          {/* Quick Overview Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-light-surface border border-light-outline-variant rounded-md p-4">
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Profile completion
              </p>
              <p className="font-headline text-headline-lg text-light-primary tabular-nums mt-1">
                {completenessPct}%
              </p>
              <div className="mt-2 h-1.5 w-full bg-light-surface-container rounded-full overflow-hidden">
                <div
                  className="h-full bg-light-secondary transition-all"
                  style={{ width: `${Math.min(100, Math.max(0, completenessPct))}%` }}
                />
              </div>
              {missingOptionalHints.length > 0 && (
                <p className="font-body text-body-sm text-light-on-surface-variant mt-1.5 truncate">
                  Add: {missingOptionalHints.join(', ')}
                </p>
              )}
            </div>
            <div className="bg-light-surface border border-light-outline-variant rounded-md p-4">
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Listed products
              </p>
              <p className="font-headline text-headline-lg text-light-on-surface tabular-nums mt-1">
                {activeShop.products.length}
              </p>
              <button
                type="button"
                onClick={() => navigate('vendor-products')}
                className="font-label text-label-sm text-light-primary hover:underline mt-1 inline-block cursor-pointer"
              >
                Manage products &amp; stock
              </button>
            </div>
            <div className="bg-light-surface border border-light-outline-variant rounded-md p-4">
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Orders ({vendorSalesOverview.pendingOrders} pending)
              </p>
              <p className="font-headline text-headline-lg text-light-secondary tabular-nums mt-1">
                {vendorSalesOverview.totalOrders}
              </p>
              <button
                type="button"
                onClick={() => navigate('vendor-orders')}
                className="font-label text-label-sm text-light-primary hover:underline mt-1 inline-block cursor-pointer"
              >
                Open orders queue
              </button>
            </div>
            <div className="bg-light-surface border border-light-outline-variant rounded-md p-4">
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Unread enquiries
              </p>
              <p className="font-headline text-headline-lg text-light-on-surface tabular-nums mt-1">
                {unreadEnquiriesCount}
              </p>
              <button
                type="button"
                onClick={() => navigate('vendor-enquiries')}
                className="font-label text-label-sm text-light-primary hover:underline mt-1 inline-block cursor-pointer"
              >
                Open inbox
              </button>
            </div>
          </div>

          <BusinessHealthScoreWidget shopId={activeShop.id} />

          <form
            onSubmit={handleSave}
            className="bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col gap-6"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-light-outline-variant pb-5">
              <div className="flex items-center gap-4">
                <ResilientImage
                  src={logoUrl || images.find((i) => i.isPrimary)?.imageUrl || images[0]?.imageUrl || ''}
                  alt={name}
                  fallbackLabel={name}
                  className="w-20 h-16 rounded object-cover border border-light-outline-variant shrink-0"
                />
                <div>
                  <h2 className="font-title text-title-lg text-light-on-surface">
                    Storefront, GST &amp; map coordinates
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Approval status: <strong>{activeShop.approvalStatus || 'APPROVED'}</strong>
                    {' · '}
                    Changes persist directly to the database.
                  </p>
                </div>
              </div>
              <button
                type="submit"
                disabled={saving || !canSubmitProfile}
                className="px-5 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-60 disabled:cursor-not-allowed transition-colors duration-state-change cursor-pointer shrink-0 whitespace-nowrap"
              >
                {saving
                  ? 'Saving...'
                  : isPendingDetailsShop
                  ? 'Save & Activate Listing'
                  : !canSubmitProfile
                  ? 'Verification required'
                  : 'Save changes'}
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="px-4 py-2.5 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm"
              >
                {error}
              </div>
            )}

            {savedMessage && (
              <div className="px-4 py-2.5 rounded bg-success-container text-on-success-container font-label text-label-md">
                {savedMessage}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">Shop name *</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">Category *</span>
                <select
                  required
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">Owner name *</span>
                <input
                  type="text"
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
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
                  className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">
                  Public enquiry email
                </span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">Website</span>
                <input
                  type="url"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://..."
                  className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">
                  GSTIN / Tax Registration (optional)
                </span>
                <input
                  type="text"
                  value={gstNumber}
                  onChange={(e) => setGstNumber(e.target.value)}
                  placeholder="e.g. 29ABCDE1234F1Z5"
                  className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-mono text-mono-sm text-light-on-surface focus:border-light-primary focus:outline-none"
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
                  className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">
                  Opening time
                </span>
                <input
                  type="text"
                  value={openingTime}
                  onChange={(e) => setOpeningTime(e.target.value)}
                  placeholder="09:00 AM"
                  className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">
                  Closing time
                </span>
                <input
                  type="text"
                  value={closingTime}
                  onChange={(e) => setClosingTime(e.target.value)}
                  placeholder="09:00 PM"
                  className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">
                  Display hours *
                </span>
                <input
                  type="text"
                  required
                  value={openingHours}
                  onChange={(e) => setOpeningHours(e.target.value)}
                  placeholder="09:00 AM - 09:00 PM"
                  className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                />
              </label>
            </div>

            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={isOpenNow}
                onChange={(e) => setIsOpenNow(e.target.checked)}
                className="rounded border-light-outline-variant text-light-primary"
              />
              <span className="font-label text-label-md text-light-on-surface">
                Show shop status as &quot;Open now&quot; to nearby shoppers
              </span>
            </label>

            {/* Address & Interactive Map Picker */}
            <div className="border border-light-outline-variant rounded-md p-4 bg-light-surface-container-low flex flex-col gap-3">
              <h3 className="font-title text-title-sm text-light-on-surface">
                Address &amp; Pin Location
              </h3>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface">
                  Complete street address *
                </span>
                <input
                  type="text"
                  required
                  value={addressLine}
                  onChange={(e) => setAddressLine(e.target.value)}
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
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">PIN Code *</span>
                  <input
                    type="text"
                    required
                    value={pinCode}
                    onChange={(e) => setPinCode(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-mono text-mono-sm tabular-nums focus:border-light-primary focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">
                    Area / Locality
                  </span>
                  <input
                    type="text"
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">District</span>
                  <input
                    type="text"
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">State</span>
                  <input
                    type="text"
                    value={stateVal}
                    onChange={(e) => setStateVal(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">
                    Google Maps URL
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

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-on-surface">
                Shop description (optional)
              </span>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
              />
            </label>

            {/* Shop Photos */}
            <div className="border-t border-light-outline-variant pt-5 flex flex-col gap-3">
              <h3 className="font-title text-title-sm text-light-on-surface">Shop Photos</h3>
              <div className="flex flex-wrap gap-3 items-center">
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-primary hover:bg-light-surface-container-low cursor-pointer">
                  <span className="material-symbols-outlined text-title-md">upload</span>
                  <span>{uploadingPhoto ? 'Uploading...' : 'Upload photo'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    disabled={uploadingPhoto}
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                </label>
                <div className="flex-1 min-w-[220px] flex gap-2">
                  <input
                    type="url"
                    value={newImageUrl}
                    onChange={(e) => setNewImageUrl(e.target.value)}
                    placeholder="Or paste photo URL (https://...)"
                    className="flex-1 rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
                  />
                  <button
                    type="button"
                    onClick={handleAddImageUrl}
                    className="px-3.5 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
                  >
                    Add URL
                  </button>
                </div>
              </div>

              {images.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-1">
                  {images.map((img, idx) => (
                    <div
                      key={`${img.imageUrl}-${idx}`}
                      className="border border-light-outline-variant rounded overflow-hidden bg-light-surface-container-low"
                    >
                      <ResilientImage
                        src={img.imageUrl}
                        alt={img.caption || `Shop photo ${idx + 1}`}
                        className="w-full h-24 object-cover"
                      />
                      <div className="p-2 flex items-center justify-between gap-1 text-xs">
                        <button
                          type="button"
                          onClick={() =>
                            setImages((prev) =>
                              prev.map((p, i) => ({ ...p, isPrimary: i === idx }))
                            )
                          }
                          className={`font-label cursor-pointer ${
                            img.isPrimary ? 'text-light-secondary' : 'text-light-primary hover:underline'
                          }`}
                        >
                          {img.isPrimary ? 'Primary' : 'Set primary'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setImages((prev) => {
                              const next = prev.filter((_, i) => i !== idx);
                              if (next.length > 0 && !next.some((i) => i.isPrimary)) {
                                next[0].isPrimary = true;
                              }
                              return next;
                            })
                          }
                          className="text-light-error hover:underline font-label cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </form>

          <VendorWeeklyHoursCard
            shopId={activeShop.id}
            onApplySummary={(summary) => setOpeningHours(summary)}
          />

          <VendorQrPosterCard
            shopId={activeShop.id}
            shopName={activeShop.name}
            categoryName={activeShop.categoryName}
            locationText={[activeShop.location?.area, activeShop.location?.city]
              .filter(Boolean)
              .join(', ')}
          />

          <SetPasswordCard />
        </main>
      )}
    </VendorSidebarLayout>
  );
};
