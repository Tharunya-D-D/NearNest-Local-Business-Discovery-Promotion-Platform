import React, { useState } from 'react';
import { buildWhatsAppShareUrl, shareOrCopyLink } from '../utils/share';

interface ShareActionsProps {
  title: string;
  text: string;
  url: string;
  compact?: boolean;
  onShare?: (channel: 'native_or_copy' | 'whatsapp') => void;
}

export const ShareActions: React.FC<ShareActionsProps> = ({
  title,
  text,
  url,
  compact = false,
  onShare,
}) => {
  const [feedback, setFeedback] = useState<'copied' | 'shared' | null>(null);

  const handleCopyOrShare = async () => {
    const result = await shareOrCopyLink({ title, text, url });
    onShare?.('native_or_copy');
    if (result === 'copied' || result === 'shared') {
      setFeedback(result);
      window.setTimeout(() => setFeedback(null), 2000);
    }
  };

  const waHref = buildWhatsAppShareUrl(text.includes(url) ? text : `${text}\n${url}`);

  if (compact) {
    return (
      <div className="inline-flex items-center gap-1.5 shrink-0">
        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => onShare?.('whatsapp')}
          aria-label={`Share ${title} on WhatsApp`}
          title="Share on WhatsApp"
          className="inline-flex items-center justify-center w-8 h-8 rounded border border-light-outline-variant bg-light-surface text-light-secondary hover:bg-light-secondary-container/40 transition-colors"
        >
          <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
            chat
          </span>
        </a>
        <button
          type="button"
          onClick={handleCopyOrShare}
          aria-label={`Copy link for ${title}`}
          title={feedback === 'copied' ? 'Link copied!' : 'Copy link or share'}
          className="inline-flex items-center justify-center w-8 h-8 rounded border border-light-outline-variant bg-light-surface text-light-primary hover:bg-light-surface-container-low transition-colors cursor-pointer"
        >
          <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
            {feedback === 'copied' ? 'check' : 'share'}
          </span>
        </button>
      </div>
    );
  }

  return (
    <div className="inline-flex flex-wrap items-center gap-2 shrink-0">
      <button
        type="button"
        onClick={handleCopyOrShare}
        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-md hover:bg-light-surface-container-low transition-colors cursor-pointer whitespace-nowrap"
      >
        <span className="material-symbols-outlined text-title-sm text-light-primary" aria-hidden="true">
          {feedback === 'copied' ? 'check' : 'share'}
        </span>
        <span>{feedback === 'copied' ? 'Link copied!' : feedback === 'shared' ? 'Shared!' : 'Share'}</span>
      </button>
      <a
        href={waHref}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => onShare?.('whatsapp')}
        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded border border-light-outline-variant bg-light-surface text-light-secondary font-label text-label-md hover:bg-light-secondary-container/40 transition-colors whitespace-nowrap"
      >
        <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
          chat
        </span>
        <span>WhatsApp</span>
      </a>
    </div>
  );
};
