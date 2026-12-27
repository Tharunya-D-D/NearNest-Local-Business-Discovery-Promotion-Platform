import React, { useEffect, useState } from 'react';
import { ForgotResetPasswordPanel, GoogleSignInButton } from '../components/AuthEnhancements';
import { useApp } from '../context/AppContext';

export const CustomerLoginPage: React.FC = () => {
  const { loginCustomer, resetPasswordIntent, clearResetPasswordIntent, navigate } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (resetPasswordIntent) {
      setEmail(resetPasswordIntent.email);
      setShowForgot(true);
    }
  }, [resetPasswordIntent]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await loginCustomer(email.trim(), password);
      navigate('customer-profile');
    } catch (err: any) {
      setError(err?.message || 'Unable to sign in. Please check your email and password.');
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
        <div className="w-full max-w-md bg-light-surface border border-light-outline-variant rounded-lg p-8 shadow-sm">
          <div className="mb-6">
            <p className="font-label text-label-md text-light-secondary mb-1">
              Customer Account · Discover &amp; Support Local
            </p>
            <h1 className="font-headline text-headline-lg text-light-on-surface">Welcome back</h1>
            <p className="font-body text-body-md text-light-on-surface-variant mt-1">
              Sign in to view your saved shops, saved offers, orders, and sent enquiries.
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

          {resetNotice && (
            <div
              role="status"
              className="mb-4 px-3.5 py-2.5 rounded bg-success-container text-on-success-container font-body text-body-sm"
            >
              {resetNotice}
            </div>
          )}

          {showForgot ? (
            <ForgotResetPasswordPanel
              initialEmail={resetPasswordIntent?.email || email}
              initialToken={resetPasswordIntent?.token || ''}
              onClose={() => {
                setShowForgot(false);
                clearResetPasswordIntent();
              }}
              onCompleted={(updatedEmail) => {
                setEmail(updatedEmail);
                setPassword('');
                setResetNotice('Password updated. Sign in with your new password.');
              }}
            />
          ) : (
            <>
              <div className="mb-5">
                <GoogleSignInButton intendedRole="customer" />
                <div className="relative flex items-center justify-center my-4">
                  <div className="border-t border-light-outline-variant w-full" />
                  <span className="px-3 bg-light-surface font-label text-label-sm text-light-outline whitespace-nowrap">
                    or continue with email
                  </span>
                  <div className="border-t border-light-outline-variant w-full" />
                </div>
              </div>

              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">Email address</span>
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
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-label text-label-md text-light-on-surface">Password</span>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setShowForgot(true);
                      }}
                      className="font-label text-label-sm text-light-primary hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative flex items-center">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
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
                  {submitting ? 'Signing in...' : 'Sign in'}
                </button>
              </form>
            </>
          )}

          <div className="mt-6 pt-6 border-t border-light-outline-variant text-center">
            <p className="font-body text-body-md text-light-on-surface-variant">
              New to NearNest?
              <button
                type="button"
                onClick={() => navigate('customer-register')}
                className="font-label text-label-lg text-light-primary hover:underline ml-1 cursor-pointer"
              >
                Create a customer account
              </button>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
};

