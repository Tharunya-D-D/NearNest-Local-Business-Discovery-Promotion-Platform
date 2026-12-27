import React, { useState } from 'react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'menu' | 'footer';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'footer' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  const label = isIOS ? 'Add to Home Screen' : 'Install App';

  const handleClick = () => {
    if (isInstallable) {
      install().catch(() => {});
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  const buttonClass =
    variant === 'header'
      ? 'hidden xl:inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface text-light-primary font-label text-label-md hover:bg-light-surface-container-low cursor-pointer whitespace-nowrap shrink-0'
      : variant === 'menu'
      ? 'text-left px-3 py-2.5 rounded font-label text-label-lg text-light-primary hover:bg-light-surface-container-low flex items-center gap-2 cursor-pointer'
      : 'inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-light-primary bg-light-surface text-light-primary font-label text-label-sm hover:bg-light-surface-container-low cursor-pointer whitespace-nowrap';

  return (
    <>
      <button type="button" onClick={handleClick} className={buttonClass}>
        <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
          install_mobile
        </span>
        <span>{label}</span>
      </button>

      {showIOSGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Install NearNest on iPhone or iPad"
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm bg-light-surface border border-light-outline-variant rounded-lg p-6 shadow-xl flex flex-col gap-3">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  storefront
                </span>
              </span>
              <h3 className="font-headline text-headline-sm text-light-on-surface">
                Install NearNest
              </h3>
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant leading-relaxed">
              1. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.<br />
              2. Scroll down and select <strong>Add to Home Screen</strong>.<br />
              3. Tap <strong>Add</strong> for instant one-tap access to local deals and order tracking.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-1 w-full py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 lg:bottom-4 left-4 z-50 flex items-center gap-2 rounded-md border border-warning/30 bg-warning-container px-3.5 py-2 font-label text-label-sm text-on-warning-container shadow-lg"
    >
      <span className="h-2 w-2 rounded-full bg-warning" aria-hidden="true" />
      <span>You&apos;re offline — showing cached pages</span>
    </div>
  );
};
