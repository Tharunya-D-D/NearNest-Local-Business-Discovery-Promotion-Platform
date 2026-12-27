import React, { useState } from 'react';
import { useApp } from '../context/AppContext';

export const AdminLoginPage: React.FC = () => {
  const { route, adminSetupRequired, bootstrapAdmin, loginAdmin, navigate } = useApp();
  const [name, setName] = useState('Platform Admin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (adminSetupRequired) {
        await bootstrapAdmin({ name, email, password });
      } else {
        await loginAdmin(email, password);
      }
      if (route !== 'admin-dashboard') {
        navigate('admin-dashboard');
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to authenticate administrator account');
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
                admin_panel_settings
              </span>
            </span>
            <span className="font-headline text-headline-sm text-light-on-surface">NearNest</span>
          </button>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigate('vendor-login')}
              className="font-label text-label-lg text-light-primary hover:underline cursor-pointer whitespace-nowrap"
            >
              Shop Owner Portal
            </button>
            <button
              type="button"
              onClick={() => navigate('home')}
              className="font-label text-label-lg text-light-on-surface-variant hover:text-light-primary cursor-pointer whitespace-nowrap"
            >
              Back to marketplace
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-light-surface border border-light-outline-variant rounded-lg p-8 shadow-sm">
          <div className="mb-6">
            <span className="inline-block px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm mb-2">
              {adminSetupRequired ? 'First-Admin Setup' : 'Role-Protected Admin Access'}
            </span>
            <h1 className="font-headline text-headline-lg text-light-on-surface">
              {adminSetupRequired ? 'Initialize administrator' : 'Admin console sign in'}
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant mt-1">
              {adminSetupRequired
                ? 'No administrator exists yet. Claim the initial server-assigned admin account using email and password.'
                : 'Sign in with an authorized administrator email and password. Public accounts cannot access this console.'}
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
            {adminSetupRequired && (
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">Admin name</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Platform Admin"
                  className="w-full rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                />
              </label>
            )}

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-on-surface">Admin email</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@nearnest.local"
                className="w-full rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-on-surface">Password</span>
              <div className="relative flex items-center">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={adminSetupRequired ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={adminSetupRequired ? 'Create password (8+ characters)' : 'Enter password'}
                  className="w-full rounded border border-light-outline-variant bg-light-surface pl-3.5 pr-10 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label="Toggle password visibility"
                  className="absolute right-3 text-light-outline hover:text-light-on-surface cursor-pointer"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    {showPassword ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-60 transition-colors duration-state-change cursor-pointer"
            >
              {submitting
                ? 'Verifying...'
                : adminSetupRequired
                ? 'Claim initial admin account'
                : 'Sign in to Admin Dashboard'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
};
