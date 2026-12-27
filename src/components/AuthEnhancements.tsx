import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { getPublicSupabaseClient, saveOAuthIntendedRole } from '../lib/supabase';
import { api } from '../services/api';

interface GoogleSignInButtonProps {
  intendedRole: 'customer' | 'vendor';
}

export const GoogleSignInButton: React.FC<GoogleSignInButtonProps> = ({ intendedRole }) => {
  const { oauthNotice, clearOauthNotice } = useApp();
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const handleGoogle = async () => {
    clearOauthNotice();
    setNotice(null);
    setLoading(true);
    saveOAuthIntendedRole(intendedRole);
    const defaultRedirectTo = `${window.location.origin}/?oauthProvider=supabase&intendedRole=${intendedRole}`;
    try {
      const envClient = getPublicSupabaseClient();
      if (envClient) {
        const { data, error } = await envClient.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo: defaultRedirectTo,
            queryParams: { prompt: 'select_account' },
          },
        });
        if (error) {
          throw error;
        }
        if (data?.url) {
          window.location.assign(data.url);
          return;
        }
      }

      const res = await api.getGoogleOAuthUrl(intendedRole);
      if (res.configured && res.provider === 'supabase') {
        const serverProvidedClient = getPublicSupabaseClient({
          url: res.supabaseUrl,
          anonKey: res.supabaseAnonKey,
        });
        if (serverProvidedClient) {
          const { data, error } = await serverProvidedClient.auth.signInWithOAuth({
            provider: 'google',
            options: {
              redirectTo: res.redirectTo || defaultRedirectTo,
              queryParams: { prompt: 'select_account' },
            },
          });
          if (error) {
            throw error;
          }
          if (data?.url) {
            window.location.assign(data.url);
            return;
          }
        }
      }

      if (res.configured && res.authUrl) {
        window.location.assign(res.authUrl);
        return;
      }
      setNotice(
        res.error ||
          'Google sign-in is not available right now. Please sign in with your email and password below.'
      );
    } catch (err: any) {
      setNotice(err?.message || 'Unable to start Google sign-in right now.');
    } finally {
      setLoading(false);
    }
  };

  const activeNotice = notice || oauthNotice;

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={handleGoogle}
        disabled={loading}
        className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
          />
        </svg>
        <span>{loading ? 'Connecting Google...' : 'Continue with Google'}</span>
      </button>

      {activeNotice && (
        <div
          role="status"
          className="px-3.5 py-2.5 rounded border border-light-outline-variant bg-light-surface-container-low font-body text-body-sm text-light-on-surface-variant"
        >
          {activeNotice}
        </div>
      )}
    </div>
  );
};

interface ForgotResetPasswordPanelProps {
  initialEmail?: string;
  initialToken?: string;
  onClose: () => void;
  onCompleted?: (email: string) => void;
}

export const ForgotResetPasswordPanel: React.FC<ForgotResetPasswordPanelProps> = ({
  initialEmail = '',
  initialToken = '',
  onClose,
  onCompleted,
}) => {
  const [step, setStep] = useState<'request' | 'reset'>(initialToken ? 'reset' : 'request');
  const [email, setEmail] = useState(initialEmail);
  const [token, setToken] = useState(initialToken);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [devTokenNotice, setDevTokenNotice] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (initialEmail) setEmail(initialEmail);
    if (initialToken) {
      setToken(initialToken);
      setStep('reset');
    }
  }, [initialEmail, initialToken]);

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMessage(null);
    setDevTokenNotice(null);
    setSubmitting(true);
    try {
      const res = await api.forgotPassword(email.trim());
      setStatusMessage(res.message);
      if (res.devResetToken) {
        setDevTokenNotice(res.devResetToken);
        setToken(res.devResetToken);
      }
      setStep('reset');
    } catch (err: any) {
      setError(err?.message || 'Unable to generate password reset token.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.resetPassword({
        email: email.trim(),
        token: token.trim(),
        newPassword,
      });
      setStatusMessage(res.message);
      setTimeout(() => {
        if (onCompleted) onCompleted(email.trim());
        onClose();
      }, 1200);
    } catch (err: any) {
      setError(err?.message || 'Unable to reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="border border-light-outline-variant rounded-md p-5 bg-light-surface-container-low flex flex-col gap-3.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-title text-title-md text-light-on-surface">
          {step === 'request' ? 'Forgot password' : 'Reset password'}
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="font-label text-label-md text-light-primary hover:underline cursor-pointer"
        >
          Back to sign in
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="px-3 py-2 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm"
        >
          {error}
        </div>
      )}

      {statusMessage && (
        <div
          role="status"
          className="px-3 py-2 rounded bg-success-container text-on-success-container font-body text-body-sm"
        >
          {statusMessage}
        </div>
      )}

      {devTokenNotice && (
        <div className="px-3 py-2.5 rounded border border-light-outline-variant bg-light-surface font-body text-body-sm text-light-on-surface">
          <span className="font-label text-label-sm text-light-secondary block">
            Local development reset token (valid 15 min)
          </span>
          <code className="font-mono text-mono-sm break-all select-all">{devTokenNotice}</code>
        </div>
      )}

      {step === 'request' ? (
        <form onSubmit={handleRequest} className="flex flex-col gap-3">
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Enter your registered account email to receive a 15-minute password reset token.
          </p>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="w-full rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-md"
          />
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-60 cursor-pointer"
          >
            {submitting ? 'Generating reset token...' : 'Send reset token'}
          </button>
        </form>
      ) : (
        <form onSubmit={handleReset} className="flex flex-col gap-3">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Account email"
            className="w-full rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
          />
          <input
            type="text"
            required
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="Paste reset token"
            className="w-full rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-mono text-mono-sm"
          />
          <input
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password (min 8 chars)"
            className="w-full rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
          />
          <input
            type="password"
            required
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Confirm new password"
            className="w-full rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
          />
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setStep('request')}
              className="font-label text-label-sm text-light-on-surface-variant hover:underline cursor-pointer"
            >
              Request another token
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Updating password...' : 'Update password'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
