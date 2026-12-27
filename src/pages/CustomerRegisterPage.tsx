import React, { useState } from 'react';
import { useApp } from '../context/AppContext';

export const CustomerRegisterPage: React.FC = () => {
  const { registerCustomer, navigate } = useApp();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [stateVal, setStateVal] = useState('');
  const [district, setDistrict] = useState('');
  const [city, setCity] = useState('');
  const [area, setArea] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [notifyOffers, setNotifyOffers] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    setSubmitting(true);
    try {
      await registerCustomer({
        name: name.trim(),
        email: email.trim(),
        password,
        phone: phone.trim(),
        state: stateVal.trim(),
        district: district.trim(),
        city: city.trim(),
        area: area.trim(),
        pinCode: pinCode.trim(),
        notifyOffers,
      });
      navigate('customer-profile');
    } catch (err: any) {
      setError(err?.message || 'Registration failed. Please check your details.');
    } finally {
      setSubmitting(false);
    }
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
              onClick={() => navigate('vendor-register')}
              className="font-label text-label-lg text-light-primary hover:underline cursor-pointer whitespace-nowrap"
            >
              Register a shop instead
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
        <div className="w-full max-w-xl bg-light-surface border border-light-outline-variant rounded-lg p-8 shadow-sm">
          <div className="mb-6">
            <span className="inline-block px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm mb-2">
              Customer Registration
            </span>
            <h1 className="font-headline text-headline-lg text-light-on-surface">
              Join your local neighborhood
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant mt-1">
              Save favourite shops, filter by your city or PIN code, and track sent enquiries.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 px-3.5 py-2.5 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">Full name *</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">Mobile / Phone</span>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">Email address *</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">Password *</span>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                />
              </label>
            </div>

            <div className="border-t border-light-outline-variant pt-4 mt-1">
              <p className="font-label text-label-md text-light-on-surface mb-3">
                Preferred Discovery Location (optional)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  value={stateVal}
                  onChange={(e) => setStateVal(e.target.value)}
                  placeholder="State"
                  className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                />
                <input
                  type="text"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  placeholder="District"
                  className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                />
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="City"
                  className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                />
                <input
                  type="text"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder="Area / Locality"
                  className="sm:col-span-2 rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                />
                <input
                  type="text"
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value)}
                  placeholder="PIN Code"
                  className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                />
              </div>
            </div>

            <label className="flex items-start gap-2.5 font-body text-body-sm text-light-on-surface-variant cursor-pointer">
              <input
                type="checkbox"
                checked={notifyOffers}
                onChange={(e) => setNotifyOffers(e.target.checked)}
                className="mt-0.5 rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
              />
              <span>Notify me when favourite local shops publish new seasonal offers.</span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-60 transition-colors duration-state-change cursor-pointer"
            >
              {submitting ? 'Creating account...' : 'Create customer account'}
            </button>
          </form>

          <div className="mt-6 pt-6 border-t border-light-outline-variant text-center">
            <p className="font-body text-body-md text-light-on-surface-variant">
              Already have an account?
              <button
                type="button"
                onClick={() => navigate('customer-login')}
                className="font-label text-label-lg text-light-primary hover:underline ml-1 cursor-pointer"
              >
                Sign in
              </button>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
};
