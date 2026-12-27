import React, { useEffect, useMemo, useState } from 'react';
import { VendorSidebarLayout } from '../components/VendorSidebarLayout';
import { useVendor } from '../context/VendorContext';
import { api } from '../services/api';
import type { EnquiryStatus } from '../types';

const normalizeEnquiryStatus = (status: string): EnquiryStatus => {
  if (status === 'Replied') return 'Responded';
  if (status === 'Pending' || status === 'Responded' || status === 'Closed' || status === 'New') {
    return status;
  }
  return 'New';
};

const ENQUIRY_STATUS_LABELS: EnquiryStatus[] = ['New', 'Pending', 'Responded', 'Closed'];

export const VendorEnquiriesPage: React.FC = () => {
  const { activeShop, canManageActiveShop, vendorEnquiries, reloadVendorData } = useVendor();
  const [filter, setFilter] = useState<'all' | EnquiryStatus>('all');

  const shopEnquiries = useMemo(
    () => (activeShop ? vendorEnquiries.filter((e) => e.shopId === activeShop.id) : []),
    [vendorEnquiries, activeShop]
  );

  const visibleEnquiries = useMemo(() => {
    if (filter === 'all') return shopEnquiries;
    return shopEnquiries.filter((e) => normalizeEnquiryStatus(e.status) === filter);
  }, [shopEnquiries, filter]);

  const [selectedId, setSelectedId] = useState<string>('');
  const [replyText, setReplyText] = useState('');
  const [replying, setReplying] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [replySentBanner, setReplySentBanner] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visibleEnquiries.some((e) => e.id === selectedId)) {
      setSelectedId(visibleEnquiries[0]?.id || '');
    }
  }, [visibleEnquiries, selectedId]);

  const selectedEnquiry =
    visibleEnquiries.find((e) => e.id === selectedId) || visibleEnquiries[0];

  useEffect(() => {
    if (!selectedEnquiry || !activeShop) {
      setReplyText('');
      return;
    }
    setReplySentBanner(false);
    setStatusNotice(null);
    setError(null);
    if (selectedEnquiry.replyMessage) {
      setReplyText(selectedEnquiry.replyMessage);
    } else {
      const firstName = selectedEnquiry.customerName.split(' ')[0] || 'there';
      const productPhrase = selectedEnquiry.productName ? ` regarding ${selectedEnquiry.productName}` : '';
      setReplyText(`Hi ${firstName}, thank you for reaching out to ${activeShop.name}${productPhrase}! `);
    }
  }, [selectedEnquiry?.id, activeShop?.name]);

  const newCount = shopEnquiries.filter((e) => normalizeEnquiryStatus(e.status) === 'New').length;
  const pendingCount = shopEnquiries.filter((e) => normalizeEnquiryStatus(e.status) === 'Pending').length;

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEnquiry || !activeShop) return;
    setReplying(true);
    setStatusNotice(null);
    setError(null);
    try {
      await api.replyToEnquiry(activeShop.id, selectedEnquiry.id, replyText.trim());
      await reloadVendorData();
      setReplySentBanner(true);
    } catch (err: any) {
      setError(err?.message || 'Failed to save reply');
    } finally {
      setReplying(false);
    }
  };

  const handleStatusTransition = async (nextStatus: EnquiryStatus) => {
    if (!selectedEnquiry || !activeShop) return;
    setUpdatingStatus(true);
    setReplySentBanner(false);
    setStatusNotice(null);
    setError(null);
    try {
      await api.updateEnquiryStatus(activeShop.id, selectedEnquiry.id, nextStatus);
      await reloadVendorData();
      setStatusNotice(`Marked as ${nextStatus}.`);
    } catch (err: any) {
      setError(err?.message || 'Unable to update enquiry status');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const statusTone = (rawStatus: string) => {
    const s = normalizeEnquiryStatus(rawStatus);
    if (s === 'Responded') return 'text-light-secondary';
    if (s === 'Closed') return 'text-light-on-surface-variant';
    if (s === 'Pending') return 'text-light-primary';
    return 'text-light-primary font-semibold';
  };

  return (
    <VendorSidebarLayout
      activeSection="vendor-enquiries"
      headerTitle="Customer enquiry management"
    >
      {activeShop && (
        <main className="flex-1 p-6 max-w-6xl w-full mx-auto flex flex-col gap-5">
          {!canManageActiveShop && (
            <div className="bg-warning-container border border-light-outline-variant rounded-md p-4 flex items-start gap-3">
              <span
                className="material-symbols-outlined text-title-lg text-on-warning-container shrink-0"
                aria-hidden="true"
              >
                privacy_tip
              </span>
              <div>
                <p className="font-title text-title-sm text-on-warning-container">
                  Customer contact details are masked for privacy
                </p>
                <p className="font-body text-body-sm text-on-warning-container mt-0.5">
                  Phone numbers and emails stay hidden until your business listing is active and
                  ownership verification is approved by an administrator.
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Enquiry List */}
            <section className="lg:col-span-5 bg-light-surface border border-light-outline-variant rounded-md overflow-hidden">
              <div className="p-4 border-b border-light-outline-variant flex items-center justify-between gap-2">
                <h2 className="font-title text-title-md text-light-on-surface tabular-nums">
                  Inbox ({shopEnquiries.length})
                </h2>
                <select
                  aria-label="Filter enquiries by status"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value as 'all' | EnquiryStatus)}
                  className="rounded border border-light-outline-variant bg-light-surface px-2.5 py-1 font-body text-body-sm focus:border-light-primary focus:outline-none"
                >
                  <option value="all">All enquiries</option>
                  <option value="New">New ({newCount})</option>
                  <option value="Pending">Pending ({pendingCount})</option>
                  <option value="Responded">Responded</option>
                  <option value="Closed">Closed</option>
                </select>
              </div>

              {visibleEnquiries.length === 0 ? (
                <div className="p-8 text-center font-body text-body-md text-light-on-surface-variant">
                  {shopEnquiries.length === 0
                    ? 'No customer enquiries have been received yet.'
                    : 'No enquiries match this filter.'}
                </div>
              ) : (
                <div className="divide-y divide-light-outline-variant">
                  {visibleEnquiries.map((enq) => {
                    const isSelected = selectedEnquiry?.id === enq.id;
                    const normalizedStatus = normalizeEnquiryStatus(enq.status);
                    return (
                      <button
                        key={enq.id}
                        type="button"
                        onClick={() => setSelectedId(enq.id)}
                        className={`w-full text-left p-4 transition-colors duration-state-change cursor-pointer ${
                          isSelected
                            ? 'bg-light-surface-container-low ring-1 ring-inset ring-light-primary/30'
                            : 'hover:bg-light-surface-container-low'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="font-title text-title-sm text-light-on-surface truncate">
                            {enq.customerName}
                          </span>
                          <span className={`font-label text-label-sm shrink-0 ${statusTone(enq.status)}`}>
                            {normalizedStatus}
                          </span>
                        </div>
                        <p className="font-label text-label-md text-light-primary truncate">
                          {enq.topic}
                        </p>
                        {enq.productName && (
                          <p className="font-label text-label-sm text-light-secondary truncate mt-0.5">
                            Product: {enq.productName}
                          </p>
                        )}
                        <p className="font-body text-body-sm text-light-on-surface-variant truncate mt-0.5">
                          {enq.message}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Enquiry Detail & Reply */}
            <section className="lg:col-span-7 bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col gap-5">
              {selectedEnquiry ? (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-light-outline-variant pb-4">
                    <div>
                      <h2 className="font-headline text-headline-sm text-light-on-surface">
                        {selectedEnquiry.customerName}
                      </h2>
                      <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                        {selectedEnquiry.customerContact} ·{' '}
                        {new Date(selectedEnquiry.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`font-label text-label-sm px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface-container-low ${statusTone(
                          selectedEnquiry.status
                        )}`}
                      >
                        {normalizeEnquiryStatus(selectedEnquiry.status)}
                      </span>
                      <select
                        aria-label="Update enquiry workflow status"
                        disabled={updatingStatus || !canManageActiveShop}
                        value={normalizeEnquiryStatus(selectedEnquiry.status)}
                        onChange={(e) => handleStatusTransition(e.target.value as EnquiryStatus)}
                        className="rounded border border-light-outline-variant bg-light-surface px-2.5 py-1 font-label text-label-sm text-light-on-surface focus:border-light-primary focus:outline-none disabled:opacity-60 cursor-pointer"
                      >
                        {ENQUIRY_STATUS_LABELS.map((statusOpt) => (
                          <option key={statusOpt} value={statusOpt}>
                            Set: {statusOpt}
                          </option>
                        ))}
                      </select>
                      {normalizeEnquiryStatus(selectedEnquiry.status) !== 'Closed' && (
                        <button
                          type="button"
                          disabled={updatingStatus || !canManageActiveShop}
                          onClick={() => handleStatusTransition('Closed')}
                          className="px-3 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                        >
                          {updatingStatus ? 'Updating...' : 'Close Enquiry'}
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <p className="font-label text-label-md text-light-on-surface-variant mb-1">
                      Regarding
                    </p>
                    <p className="font-title text-title-md text-light-on-surface mb-1">
                      {selectedEnquiry.topic}
                    </p>
                    {selectedEnquiry.productName && (
                      <p className="font-label text-label-md text-light-primary mb-3">
                        Product: {selectedEnquiry.productName}
                      </p>
                    )}
                    <div className="bg-light-surface-container-low border border-light-outline-variant rounded-md p-4">
                      <p className="font-body text-body-md text-light-on-surface">
                        {selectedEnquiry.message}
                      </p>
                    </div>
                  </div>

                  {error && (
                    <div className="px-3 py-2 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
                      {error}
                    </div>
                  )}

                  <form
                    onSubmit={handleSendReply}
                    className="flex flex-col gap-3 border-t border-light-outline-variant pt-4"
                  >
                    <div className="flex flex-col gap-1.5">
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        One-tap reply templates
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {(() => {
                          const firstName = selectedEnquiry.customerName.split(' ')[0] || 'there';
                          const itemLabel = selectedEnquiry.productName || 'your enquiry';
                          const templates = [
                            {
                              label: 'In stock',
                              text: `Hi ${firstName}, yes! "${itemLabel}" is currently in stock at ${activeShop.name}. You can order directly on NearNest or visit us today.`,
                            },
                            {
                              label: 'Out of stock / ETA',
                              text: `Hi ${firstName}, sorry "${itemLabel}" is temporarily out of stock. Fresh stock arrives in 2 days — I can keep one aside for you.`,
                            },
                            {
                              label: 'Share price / quote',
                              text: `Hi ${firstName}, thanks for contacting ${activeShop.name}! Please share your required quantity for "${itemLabel}" and we will confirm the best local price.`,
                            },
                            {
                              label: 'Pickup hours',
                              text: `Hi ${firstName}, "${itemLabel}" is ready for counter pickup at ${activeShop.name}. Hours: ${activeShop.openingHours || 'standard store hours'}.`,
                            },
                            {
                              label: 'Delivery available',
                              text: `Hi ${firstName}, we can deliver "${itemLabel}" to your area directly from ${activeShop.name}. Place your order on NearNest or reply with your street landmark.`,
                            },
                          ];
                          return templates.map((tpl) => (
                            <button
                              key={tpl.label}
                              type="button"
                              disabled={!canManageActiveShop}
                              onClick={() => setReplyText(tpl.text)}
                              className="px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface-container-low font-label text-[12px] text-light-primary hover:border-light-primary disabled:opacity-50 cursor-pointer"
                            >
                              {tpl.label}
                            </button>
                          ));
                        })()}
                      </div>
                    </div>

                    <label className="flex flex-col gap-1.5">
                      <span className="font-label text-label-md text-light-on-surface">
                        Reply to customer
                      </span>
                      <textarea
                        rows={4}
                        required
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Write a clear reply with availability, pricing, or pickup details..."
                        className="rounded border border-light-outline-variant px-3.5 py-2.5 font-body text-body-md focus:border-light-primary focus:outline-none"
                      />
                    </label>
                    <div className="flex items-center justify-between gap-3">
                      {replySentBanner ? (
                        <span className="font-label text-label-md text-light-secondary">
                          Reply saved and marked as Responded.
                        </span>
                      ) : statusNotice ? (
                        <span className="font-label text-label-md text-light-secondary">
                          {statusNotice}
                        </span>
                      ) : (
                        <span />
                      )}
                      <button
                        type="submit"
                        disabled={replying || !canManageActiveShop}
                        className="ml-auto inline-flex items-center gap-2 px-5 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          send
                        </span>
                        <span>{replying ? 'Saving...' : 'Save reply'}</span>
                      </button>
                    </div>
                  </form>
                </>
              ) : (
                <div className="py-12 text-center font-body text-body-md text-light-on-surface-variant">
                  Select an enquiry from the inbox to read and reply.
                </div>
              )}
            </section>
          </div>
        </main>
      )}
    </VendorSidebarLayout>
  );
};
