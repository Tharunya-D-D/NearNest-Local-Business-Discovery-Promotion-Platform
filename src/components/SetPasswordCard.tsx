import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { getPublicSupabaseClient } from '../lib/supabase';
import { api } from '../services/api';
import type { SupabaseClient, User } from '@supabase/supabase-js';

interface SetPasswordCardProps {
  compact?: boolean;
  onSuccess?: () => void;
}

const MIN_PASSWORD_LENGTH = 8;

function extractProviders(user: User | null): string[] {
  if (!user) return [];
  const list = new Set<string>();
  const metaProviders = user.app_metadata?.providers;
  if (Array.isArray(metaProviders)) {
    for (const p of metaProviders) {
      if (typeof p === 'string' && p.trim()) {
        list.add(p.trim().toLowerCase());
      }
    }
  }
  if (typeof user.app_metadata?.provider === 'string' && user.app_metadata.provider.trim()) {
    list.add(user.app_metadata.provider.trim().toLowerCase());
  }
  if (Array.isArray(user.identities)) {
    for (const ident of user.identities) {
      if (ident?.provider) {
        list.add(ident.provider.trim().toLowerCase());
      }
    }
  }
  return Array.from(list);
}

export const SetPasswordCard: React.FC<SetPasswordCardProps> = ({
  compact = false,
  onSuccess,
}) => {
  const { sessionUser } = useApp();

  const [checkingSession, setCheckingSession] = useState(true);
  const [supabaseClient, setSupabaseClient] = useState<SupabaseClient | null>(null);
  const [supabaseUser, setSupabaseUser] = useState<User | null>(null);
  const [sessionIssue, setSessionIssue] = useState<string | null>(null);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [passwordSavedInSession, setPasswordSavedInSession] = useState(false);

  const resolveClientAndUser = useCallback(async () => {
    if (!sessionUser) {
      setSupabaseClient(null);
      setSupabaseUser(null);
      setSessionIssue('Please sign in to set or update your password.');
      setCheckingSession(false);
      return;
    }

    setCheckingSession(true);
    setSessionIssue(null);
    try {
      let client = getPublicSupabaseClient();
      if (!client) {
        const cfg = await api
          .getGoogleOAuthUrl(sessionUser.role === 'vendor' ? 'vendor' : 'customer')
          .catch(() => null);
        if (cfg?.configured && cfg.provider === 'supabase' && cfg.supabaseUrl && cfg.supabaseAnonKey) {
          client = getPublicSupabaseClient({
            url: cfg.supabaseUrl,
            anonKey: cfg.supabaseAnonKey,
          });
        }
      }

      if (!client) {
        setSupabaseClient(null);
        setSupabaseUser(null);
        setSessionIssue(
          'Password updates require an active Supabase authentication client configuration.'
        );
        return;
      }

      setSupabaseClient(client);

      const { data: sessionData } = await client.auth.getSession();
      if (!sessionData?.session) {
        setSupabaseUser(null);
        setSessionIssue(
          'Your browser Supabase sign-in session is not active. Please sign in with Google once on this device, then return here to set a password for the same account.'
        );
        return;
      }

      const { data: userData, error: userErr } = await client.auth.getUser();
      if (userErr || !userData?.user) {
        setSupabaseUser(null);
        setSessionIssue(
          'Your sign-in session needs to be refreshed before changing your password. Please sign in with Google once more without signing out of other devices.'
        );
        return;
      }

      const supaEmail = String(userData.user.email || '').trim().toLowerCase();
      const appEmail = String(sessionUser.email || '').trim().toLowerCase();
      if (supaEmail && appEmail && supaEmail !== appEmail) {
        setSupabaseUser(null);
        setSessionIssue(
          'The active browser session belongs to a different email address. Please sign in with your current account first.'
        );
        return;
      }

      setSupabaseUser(userData.user);
    } catch {
      setSupabaseUser(null);
      setSessionIssue('Unable to verify your current sign-in session. Please try again.');
    } finally {
      setCheckingSession(false);
    }
  }, [sessionUser]);

  useEffect(() => {
    resolveClientAndUser();
  }, [resolveClientAndUser]);

  if (!sessionUser) {
    return null;
  }

  const providers = extractProviders(supabaseUser);
  const hasGoogle = providers.includes('google');
  const hasEmail = providers.includes('email') || passwordSavedInSession;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!sessionUser) {
      setError('You must be signed in to set a password.');
      return;
    }

    if (newPassword.trim().length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match. Please enter the same password in both fields.');
      return;
    }

    if (!supabaseClient || !supabaseUser) {
      setError(
        sessionIssue ||
          'Active Supabase session not found. Please refresh your Google sign-in and try again.'
      );
      return;
    }

    setSubmitting(true);
    try {
      // Re-verify the active Supabase identity matches the current NearNest user without signing out.
      const { data: currentData, error: currentErr } = await supabaseClient.auth.getUser();
      if (currentErr || !currentData?.user) {
        setSessionIssue(
          'Your sign-in session expired. Please sign in with Google again to set your password.'
        );
        setError('Your sign-in session expired. Please sign in with Google again.');
        return;
      }

      const activeEmail = String(currentData.user.email || '').trim().toLowerCase();
      if (activeEmail !== sessionUser.email.trim().toLowerCase()) {
        setError('Session mismatch detected. Please refresh the page and sign in again.');
        return;
      }

      const { data: updatedData, error: updateErr } = await supabaseClient.auth.updateUser({
        password: newPassword,
      });

      if (updateErr) {
        const msg = updateErr.message || 'Could not update your password. Please try again.';
        if (/same_password|different from the old password/i.test(msg)) {
          setError('Your new password must be different from your current password.');
        } else if (/reauth|session/i.test(msg)) {
          setError(
            'For security, please sign in with Google once more and immediately try setting your password again.'
          );
        } else {
          setError(msg);
        }
        return;
      }

      if (updatedData?.user) {
        setSupabaseUser(updatedData.user);
      }
      setPasswordSavedInSession(true);
      setNewPassword('');
      setConfirmPassword('');
      setSuccess(
        `Password saved! You can now sign in to this same account using either Google or ${sessionUser.email} with your password.`
      );
      if (onSuccess) {
        onSuccess();
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to set password right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      className={
        compact
          ? 'border-t border-light-outline-variant pt-4 flex flex-col gap-3'
          : 'bg-light-surface border border-light-outline-variant rounded-md p-5 flex flex-col gap-3.5'
      }
    >
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-title text-title-sm text-light-on-surface inline-flex items-center gap-1.5">
            <span className="material-symbols-outlined text-title-md text-light-primary" aria-hidden="true">
              lock
            </span>
            <span>Sign-in methods &amp; password</span>
          </h2>
          {!checkingSession && supabaseUser && (
            <div className="flex flex-wrap items-center gap-1.5">
              {hasGoogle && (
                <span className="px-2 py-0.5 rounded bg-light-surface-container text-light-on-surface font-label text-[11px]">
                  Google
                </span>
              )}
              {hasEmail && (
                <span className="px-2 py-0.5 rounded bg-light-secondary-container/45 text-light-secondary font-label text-[11px]">
                  Email &amp; Password
                </span>
              )}
            </div>
          )}
        </div>
        <p className="font-body text-body-sm text-light-on-surface-variant">
          Add or update a password so you can sign in to{' '}
          <strong className="text-light-on-surface">{sessionUser.email}</strong> with either Google
          or email/password. Your existing account ID and{' '}
          <span className="capitalize">{sessionUser.role}</span> access stay unchanged.
        </p>
      </div>

      {checkingSession ? (
        <p className="font-body text-body-sm text-light-on-surface-variant">
          Checking connected sign-in methods...
        </p>
      ) : sessionIssue ? (
        <div className="rounded border border-light-outline-variant bg-light-surface-container-low p-3 flex flex-col gap-2">
          <p className="font-body text-body-sm text-light-on-surface-variant">{sessionIssue}</p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={resolveClientAndUser}
              className="font-label text-label-sm text-light-primary hover:underline cursor-pointer"
            >
              Re-check session
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-light-on-surface">
              {hasEmail ? 'New password' : 'Set a password'}
            </span>
            <div className="relative flex items-center">
              <input
                type={showNew ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={MIN_PASSWORD_LENGTH}
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (error) setError(null);
                  if (success) setSuccess(null);
                }}
                placeholder={`Minimum ${MIN_PASSWORD_LENGTH} characters`}
                className="w-full rounded border border-light-outline-variant bg-light-surface pl-3 pr-10 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none"
              />
              <button
                type="button"
                aria-label={showNew ? 'Hide password' : 'Show password'}
                onClick={() => setShowNew((v) => !v)}
                className="absolute right-2.5 text-light-outline hover:text-light-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  {showNew ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </div>
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-light-on-surface">
              Confirm password
            </span>
            <div className="relative flex items-center">
              <input
                type={showConfirm ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={MIN_PASSWORD_LENGTH}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (error) setError(null);
                  if (success) setSuccess(null);
                }}
                placeholder="Re-enter your new password"
                className="w-full rounded border border-light-outline-variant bg-light-surface pl-3 pr-10 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none"
              />
              <button
                type="button"
                aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                onClick={() => setShowConfirm((v) => !v)}
                className="absolute right-2.5 text-light-outline hover:text-light-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  {showConfirm ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </div>
          </label>

          {error && (
            <p
              role="alert"
              className="px-3 py-2 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm"
            >
              {error}
            </p>
          )}

          {success && (
            <p
              role="status"
              className="px-3 py-2 rounded bg-success-container text-on-success-container font-body text-body-sm"
            >
              {success}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-60 cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
              verified_user
            </span>
            <span>
              {submitting
                ? 'Saving password...'
                : hasEmail
                ? 'Update password'
                : 'Set password'}
            </span>
          </button>

          {supabaseUser && (
            <p className="font-body text-[11px] text-light-outline tabular-nums">
              Account ID preserved: {supabaseUser.id.slice(0, 8)}… · Stays signed in
            </p>
          )}
        </form>
      )}
    </section>
  );
};
