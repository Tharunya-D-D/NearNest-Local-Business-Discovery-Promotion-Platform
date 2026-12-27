import React, { useEffect, useMemo, useState } from 'react';
import { VendorSidebarLayout } from '../components/VendorSidebarLayout';
import { useVendor } from '../context/VendorContext';
import { api } from '../services/api';
import type { OrderRecord, OrderStatus } from '../types';
import {
  buildOrderWhatsAppUrl,
  getVendorOrderControlPrefs,
  printOrderSlip,
} from '../utils/discovery';
import { formatShopAddress } from '../utils/maps';

type OrderTab = 'all' | 'Pending' | 'active' | 'completed' | 'closed';
type ViewMode = 'list' | 'board';

function formatElapsedMins(iso: string, nowMs: number): { label: string; urgent: boolean } {
  const created = new Date(iso).getTime();
  if (!Number.isFinite(created)) return { label: '', urgent: false };
  const mins = Math.max(0, Math.floor((nowMs - created) / 60_000));
  if (mins < 60) return { label: `${mins}m ago`, urgent: mins >= 30 };
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return { label: `${hrs}h ${mins % 60}m`, urgent: true };
  return { label: `${Math.floor(hrs / 24)}d ago`, urgent: true };
}

const ACTIVE_STATUSES: OrderStatus[] = [
  'Accepted',
  'Confirmed',
  'Preparing',
  'Ready',
  'Dispatched',
  'Out for Delivery',
];
const COMPLETED_STATUSES: OrderStatus[] = ['Delivered', 'Picked Up'];
const CLOSED_STATUSES: OrderStatus[] = ['Cancelled', 'Rejected'];

export const VendorOrdersPage: React.FC = () => {
  const {
    activeShop,
    canManageActiveShop,
    vendorOrders,
    vendorSalesOverview,
    reloadVendorData,
  } = useVendor();

  const [tab, setTab] = useState<OrderTab>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [rejectingOrder, setRejectingOrder] = useState<OrderRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  const orderControlPrefs = useMemo(
    () => (activeShop ? getVendorOrderControlPrefs(activeShop.id) : null),
    [activeShop]
  );

  const todayOrderCount = useMemo(() => {
    const todayPrefix = new Date().toISOString().slice(0, 10);
    return vendorOrders.filter(
      (o) => o.createdAt?.slice(0, 10) === todayPrefix && !CLOSED_STATUSES.includes(o.status)
    ).length;
  }, [vendorOrders]);

  const filteredOrders = useMemo(() => {
    return vendorOrders.filter((o) => {
      if (tab === 'Pending') return o.status === 'Pending';
      if (tab === 'active') return ACTIVE_STATUSES.includes(o.status);
      if (tab === 'completed') return COMPLETED_STATUSES.includes(o.status);
      if (tab === 'closed') return CLOSED_STATUSES.includes(o.status);
      return true;
    });
  }, [vendorOrders, tab]);

  const toggleSelected = (orderId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      return next;
    });
  };

  const handleBulkTransition = async (targetStatus: OrderStatus, note: string) => {
    const ids = Array.from(selectedIds).filter((id) =>
      vendorOrders.some((o) => o.id === id)
    );
    if (ids.length === 0) return;
    setBulkBusy(true);
    setError(null);
    let done = 0;
    let failed = 0;
    for (const id of ids) {
      setBulkProgress(`Updating ${done + failed + 1} of ${ids.length}...`);
      try {
        await api.updateVendorOrderStatus(id, { status: targetStatus, note });
        done += 1;
      } catch {
        failed += 1;
      }
    }
    setSelectedIds(new Set());
    setBulkBusy(false);
    setBulkProgress(
      failed > 0
        ? `Updated ${done} orders to ${targetStatus}. ${failed} skipped (invalid transition).`
        : `Updated ${done} ${done === 1 ? 'order' : 'orders'} to ${targetStatus}.`
    );
    await reloadVendorData();
    window.setTimeout(() => setBulkProgress(null), 5000);
  };

  const boardColumns: { id: string; title: string; statuses: OrderStatus[]; tone: string }[] = [
    { id: 'pending', title: 'New / Pending', statuses: ['Pending'], tone: 'border-warning/60' },
    { id: 'prep', title: 'Accepted & Preparing', statuses: ['Accepted', 'Confirmed', 'Preparing'], tone: 'border-light-primary/60' },
    { id: 'ready', title: 'Ready for Handover', statuses: ['Ready'], tone: 'border-light-secondary/60' },
    { id: 'dispatch', title: 'Dispatched / Out', statuses: ['Dispatched', 'Out for Delivery'], tone: 'border-light-primary' },
  ];

  const handleTransition = async (orderId: string, status: OrderStatus, note?: string) => {
    setBusyOrderId(orderId);
    setError(null);
    try {
      await api.updateVendorOrderStatus(orderId, { status, note });
      await reloadVendorData();
    } catch (err: any) {
      setError(err?.message || 'Failed to update order status');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingOrder) return;
    if (rejectReason.trim().length < 3) {
      setError('Please enter a short reason for rejecting the order.');
      return;
    }
    setBusyOrderId(rejectingOrder.id);
    setError(null);
    try {
      await api.updateVendorOrderStatus(rejectingOrder.id, {
        status: 'Rejected',
        reason: rejectReason.trim(),
      });
      setRejectingOrder(null);
      setRejectReason('');
      await reloadVendorData();
    } catch (err: any) {
      setError(err?.message || 'Failed to reject order');
    } finally {
      setBusyOrderId(null);
    }
  };

  const renderActions = (order: OrderRecord) => {
    if (!canManageActiveShop) return null;
    const busy = busyOrderId === order.id;

    switch (order.status) {
      case 'Pending':
        return (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleTransition(order.id, 'Accepted', 'Order accepted by shop')}
              className="px-3.5 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-50 cursor-pointer"
            >
              Accept order
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setRejectingOrder(order);
                setRejectReason('');
              }}
              className="px-3.5 py-1.5 rounded border border-light-outline-variant font-label text-label-md text-light-error hover:bg-light-error-container/40 disabled:opacity-50 cursor-pointer"
            >
              Reject
            </button>
          </div>
        );
      case 'Accepted':
      case 'Confirmed':
        return (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleTransition(order.id, 'Preparing', 'Packing items now')}
              className="px-3.5 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-50 cursor-pointer"
            >
              Start preparing
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setRejectingOrder(order);
                setRejectReason('');
              }}
              className="px-3.5 py-1.5 rounded border border-light-outline-variant font-label text-label-md text-light-error hover:bg-light-error-container/40 disabled:opacity-50 cursor-pointer"
            >
              Reject
            </button>
          </div>
        );
      case 'Preparing':
        return (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              handleTransition(
                order.id,
                'Ready',
                order.fulfillmentType === 'pickup' ? 'Ready for customer pickup' : 'Packed and ready for dispatch'
              )
            }
            className="px-3.5 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-50 cursor-pointer"
          >
            Mark ready
          </button>
        );
      case 'Ready':
        return order.fulfillmentType === 'pickup' ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => handleTransition(order.id, 'Picked Up', 'Picked up by customer')}
            className="px-3.5 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-md disabled:opacity-50 cursor-pointer"
          >
            Mark picked up
          </button>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleTransition(order.id, 'Dispatched', 'Dispatched from storefront')}
              className="px-3.5 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-50 cursor-pointer"
            >
              Dispatch order
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleTransition(order.id, 'Out for Delivery', 'Rider on the way')}
              className="px-3.5 py-1.5 rounded border border-light-primary font-label text-label-md text-light-primary hover:bg-light-surface-container-low disabled:opacity-50 cursor-pointer"
            >
              Out for delivery
            </button>
          </div>
        );
      case 'Dispatched':
        return (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleTransition(order.id, 'Out for Delivery', 'Out for delivery')}
              className="px-3.5 py-1.5 rounded border border-light-primary font-label text-label-md text-light-primary hover:bg-light-surface-container-low disabled:opacity-50 cursor-pointer"
            >
              Out for delivery
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleTransition(order.id, 'Delivered', 'Delivered to customer')}
              className="px-3.5 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-md disabled:opacity-50 cursor-pointer"
            >
              Mark delivered
            </button>
          </div>
        );
      case 'Out for Delivery':
        return (
          <button
            type="button"
            disabled={busy}
            onClick={() => handleTransition(order.id, 'Delivered', 'Delivered to customer')}
            className="px-3.5 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-md disabled:opacity-50 cursor-pointer"
          >
            Mark delivered
          </button>
        );
      default:
        return null;
    }
  };

  return (
    <VendorSidebarLayout activeSection="vendor-orders" headerTitle="Customer orders & sales">
      {activeShop && (
        <main className="flex-1 p-6 max-w-6xl w-full mx-auto flex flex-col gap-6">
          {/* Sales Overview KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-light-surface border border-light-outline-variant rounded-md p-4">
              <p className="font-body text-body-sm text-light-on-surface-variant">Total orders</p>
              <p className="font-headline text-headline-lg text-light-on-surface tabular-nums mt-1">
                {vendorSalesOverview.totalOrders}
              </p>
            </div>
            <div className="bg-light-surface border border-light-outline-variant rounded-md p-4">
              <p className="font-body text-body-sm text-light-on-surface-variant">Pending review</p>
              <p className="font-headline text-headline-lg text-warning tabular-nums mt-1">
                {vendorSalesOverview.pendingOrders}
              </p>
            </div>
            <div className="bg-light-surface border border-light-outline-variant rounded-md p-4">
              <p className="font-body text-body-sm text-light-on-surface-variant">Active queue</p>
              <p className="font-headline text-headline-lg text-light-primary tabular-nums mt-1">
                {vendorSalesOverview.activeOrders}
              </p>
            </div>
            <div className="bg-light-surface border border-light-outline-variant rounded-md p-4">
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Completed revenue
              </p>
              <p className="font-headline text-headline-lg text-light-secondary tabular-nums mt-1">
                ₹{vendorSalesOverview.completedRevenue.toFixed(0)}
              </p>
            </div>
          </div>

          {orderControlPrefs?.dailyCapEnabled && (
            <div
              className={`px-4 py-2.5 rounded-md border flex flex-wrap items-center justify-between gap-2 font-body text-body-sm ${
                todayOrderCount >= orderControlPrefs.dailyCapMax
                  ? 'bg-light-error-container/60 border-light-error text-light-on-error-container'
                  : 'bg-light-surface border-light-outline-variant text-light-on-surface-variant'
              }`}
            >
              <span className="tabular-nums">
                <strong>Daily order cap:</strong> {todayOrderCount} / {orderControlPrefs.dailyCapMax}{' '}
                orders today
                {todayOrderCount >= orderControlPrefs.dailyCapMax
                  ? ' — cap reached! Consider pausing delivery in Delivery & Pickup settings.'
                  : ''}
              </span>
            </div>
          )}

          {bulkProgress && (
            <div
              role="status"
              className="px-4 py-2.5 rounded bg-success-container text-on-success-container font-label text-label-md"
            >
              {bulkProgress}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="px-4 py-2.5 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm"
            >
              {error}
            </div>
          )}

          {/* Filter Tabs & View Mode Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-light-outline-variant pb-3">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'all', label: `All (${vendorOrders.length})` },
                  { id: 'Pending', label: `Pending (${vendorSalesOverview.pendingOrders})` },
                  { id: 'active', label: `In Progress (${vendorSalesOverview.activeOrders})` },
                  { id: 'completed', label: `Completed (${vendorSalesOverview.completedOrders})` },
                  { id: 'closed', label: `Cancelled / Rejected (${vendorSalesOverview.cancelledOrRejectedOrders})` },
                ] as { id: OrderTab; label: string }[]
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`px-3.5 py-2 rounded font-label text-label-md cursor-pointer transition-colors ${
                    tab === t.id
                      ? 'bg-light-primary text-light-on-primary'
                      : 'bg-light-surface border border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center p-1 rounded border border-light-outline-variant bg-light-surface shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded font-label text-label-sm cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                  view_agenda
                </span>
                <span>List</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('board')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded font-label text-label-sm cursor-pointer ${
                  viewMode === 'board'
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                  view_kanban
                </span>
                <span>Prep Board</span>
              </button>
            </div>
          </div>

          {/* Bulk Selection Toolbar (List Mode) */}
          {viewMode === 'list' && canManageActiveShop && filteredOrders.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-md border border-light-outline-variant bg-light-surface">
              <label className="inline-flex items-center gap-2 font-label text-label-sm text-light-on-surface cursor-pointer">
                <input
                  type="checkbox"
                  checked={
                    filteredOrders.length > 0 &&
                    filteredOrders.every((o) => selectedIds.has(o.id))
                  }
                  onChange={(e) => {
                    if (e.target.checked) {
                      setSelectedIds(new Set(filteredOrders.map((o) => o.id)));
                    } else {
                      setSelectedIds(new Set());
                    }
                  }}
                />
                <span>
                  {selectedIds.size > 0
                    ? `${selectedIds.size} selected`
                    : `Select all in view (${filteredOrders.length})`}
                </span>
              </label>

              {selectedIds.size > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => handleBulkTransition('Accepted', 'Bulk accepted by shop')}
                    className="px-3 py-1 rounded bg-light-primary text-light-on-primary font-label text-label-sm disabled:opacity-50 cursor-pointer"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => handleBulkTransition('Preparing', 'Bulk started preparing')}
                    className="px-3 py-1 rounded border border-light-primary text-light-primary font-label text-label-sm disabled:opacity-50 cursor-pointer"
                  >
                    Start preparing
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => handleBulkTransition('Ready', 'Bulk marked ready')}
                    className="px-3 py-1 rounded border border-light-secondary text-light-secondary font-label text-label-sm disabled:opacity-50 cursor-pointer"
                  >
                    Mark ready
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => handleBulkTransition('Dispatched', 'Bulk dispatched')}
                    className="px-3 py-1 rounded border border-light-outline-variant text-light-on-surface font-label text-label-sm disabled:opacity-50 cursor-pointer"
                  >
                    Dispatch
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => setSelectedIds(new Set())}
                    className="px-2 py-1 font-label text-label-sm text-light-outline hover:text-light-on-surface cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>
          )}

          {viewMode === 'board' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
              {boardColumns.map((col) => {
                const colOrders = vendorOrders.filter((o) => col.statuses.includes(o.status));
                return (
                  <section
                    key={col.id}
                    className={`bg-light-surface border border-light-outline-variant border-t-4 ${col.tone} rounded-md p-3 flex flex-col gap-3 min-h-[260px]`}
                  >
                    <header className="flex items-center justify-between gap-2 pb-2 border-b border-light-outline-variant">
                      <h2 className="font-title text-title-sm text-light-on-surface">{col.title}</h2>
                      <span className="px-2 py-0.5 rounded-full bg-light-surface-container font-mono text-[11px] tabular-nums text-light-on-surface">
                        {colOrders.length}
                      </span>
                    </header>

                    {colOrders.length === 0 ? (
                      <p className="font-body text-body-sm text-light-outline text-center py-6">
                        No orders here
                      </p>
                    ) : (
                      <div className="flex flex-col gap-2.5">
                        {colOrders.map((order) => {
                          const elapsed = formatElapsedMins(order.createdAt, nowMs);
                          return (
                            <article
                              key={order.id}
                              className="border border-light-outline-variant rounded bg-light-surface-container-low p-3 flex flex-col gap-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-mono-sm font-semibold text-light-primary">
                                  {order.orderNumber}
                                </span>
                                {elapsed.label && (
                                  <span
                                    className={`inline-flex items-center gap-0.5 font-label text-[10px] tabular-nums ${
                                      elapsed.urgent ? 'text-warning font-semibold' : 'text-light-on-surface-variant'
                                    }`}
                                  >
                                    <span className="material-symbols-outlined text-[12px]" aria-hidden="true">
                                      schedule
                                    </span>
                                    {elapsed.label}
                                  </span>
                                )}
                              </div>
                              <p className="font-title text-title-sm text-light-on-surface truncate">
                                {order.customerName}
                              </p>
                              <p className="font-body text-[12px] text-light-on-surface-variant tabular-nums">
                                {order.items.reduce((s, i) => s + i.quantity, 0)} items · ₹
                                {order.totalAmount.toFixed(0)} ·{' '}
                                {order.fulfillmentType === 'delivery' ? 'Delivery' : 'Pickup'}
                              </p>
                              <div className="pt-1 flex flex-col gap-1.5">
                                {renderActions(order)}
                                <button
                                  type="button"
                                  onClick={() =>
                                    printOrderSlip(order, activeShop.name, formatShopAddress(activeShop))
                                  }
                                  className="text-left font-label text-[11px] text-light-on-surface-variant hover:text-light-primary cursor-pointer"
                                >
                                  Print slip
                                </button>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="bg-light-surface border border-light-outline-variant rounded-md p-10 text-center">
              <p className="font-body text-body-md text-light-on-surface-variant">
                No orders found in this view yet.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {filteredOrders.map((order) => (
                <article
                  key={order.id}
                  className={`bg-light-surface border rounded-md p-5 flex flex-col gap-4 transition-colors ${
                    selectedIds.has(order.id)
                      ? 'border-light-primary ring-1 ring-light-primary/30'
                      : 'border-light-outline-variant'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-light-outline-variant pb-3">
                    <div className="flex items-start gap-3">
                      {canManageActiveShop && (
                        <input
                          type="checkbox"
                          aria-label={`Select order ${order.orderNumber}`}
                          checked={selectedIds.has(order.id)}
                          onChange={() => toggleSelected(order.id)}
                          className="mt-1.5 cursor-pointer"
                        />
                      )}
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-mono-sm text-light-primary font-semibold">
                            {order.orderNumber}
                          </span>
                          <span className="font-body text-body-sm text-light-on-surface-variant">
                            · {order.fulfillmentType === 'delivery' ? 'Home Delivery' : 'Shop Pickup'} ·{' '}
                            {order.paymentMethod.toUpperCase()} · Slot: {order.deliverySlot}
                          </span>
                        </div>
                      <p className="font-title text-title-md text-light-on-surface mt-1">
                        {order.customerName}
                        {order.customerPhone ? ` · ${order.customerPhone}` : ''}
                      </p>
                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          Placed {new Date(order.createdAt).toLocaleString()}
                        </p>
                      </div>
                    </div>

                    <div className="text-right">
                      <p className="font-label text-label-md text-light-primary">
                        Status: {order.status}
                      </p>
                      <p className="font-headline text-headline-sm text-light-on-surface tabular-nums mt-0.5">
                        ₹{order.totalAmount.toFixed(2)}
                      </p>
                      <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                        Subtotal ₹{order.subtotalAmount.toFixed(2)} · Fee ₹
                        {order.deliveryFeeAmount.toFixed(2)}
                      </p>
                    </div>
                  </div>

                  {order.fulfillmentType === 'delivery' && order.deliveryAddressSnapshot && (
                    <div className="text-body-sm text-light-on-surface-variant bg-light-surface-container-low rounded p-3">
                      <span className="font-label text-light-on-surface">Delivery Address: </span>
                      {[
                        order.deliveryAddressSnapshot.addressLine,
                        order.deliveryAddressSnapshot.area,
                        order.deliveryAddressSnapshot.city,
                        order.deliveryAddressSnapshot.pinCode,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                      {order.deliveryAddressSnapshot.landmark
                        ? ` (Landmark: ${order.deliveryAddressSnapshot.landmark})`
                        : ''}
                    </div>
                  )}

                  {order.notes && (
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      <strong>Customer note:</strong> {order.notes}
                    </p>
                  )}

                  {(order.rejectionReason || order.cancellationReason) && (
                    <p className="font-body text-body-sm text-light-error">
                      <strong>Reason:</strong> {order.rejectionReason || order.cancellationReason}
                    </p>
                  )}

                  {/* Line Items */}
                  <div className="divide-y divide-light-outline-variant border border-light-outline-variant rounded">
                    {order.items.map((item) => (
                      <div
                        key={item.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-body-sm"
                      >
                        <div>
                          <span className="font-title text-title-sm text-light-on-surface">
                            {item.quantity} x {item.productName}
                          </span>
                          {(item.brand || item.unit) && (
                            <span className="text-light-on-surface-variant">
                              {' '}
                              · {[item.brand, item.unit].filter(Boolean).join(' · ')}
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-mono-sm tabular-nums text-light-on-surface">
                          ₹{item.lineTotal.toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          printOrderSlip(order, activeShop.name, formatShopAddress(activeShop))
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface hover:border-light-primary font-label text-label-sm text-light-on-surface cursor-pointer whitespace-nowrap"
                      >
                        <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                          print
                        </span>
                        <span>Print slip</span>
                      </button>
                      {(() => {
                        const waUrl = buildOrderWhatsAppUrl(order, activeShop.name);
                        if (!waUrl) return null;
                        return (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-light-secondary/60 bg-light-surface hover:bg-light-secondary-container/40 font-label text-label-sm text-light-secondary whitespace-nowrap"
                          >
                            <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                              chat
                            </span>
                            <span>WhatsApp update</span>
                          </a>
                        );
                      })()}
                      {order.history.length > 0 && (
                        <span className="font-body text-body-sm text-light-on-surface-variant ml-1">
                          Latest: {order.history[order.history.length - 1].status} (
                          {new Date(order.history[order.history.length - 1].createdAt).toLocaleTimeString()}
                          )
                        </span>
                      )}
                    </div>
                    {renderActions(order)}
                  </div>
                </article>
              ))}
            </div>
          )}
        </main>
      )}

      {/* Reject Order Modal */}
      {rejectingOrder && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleConfirmReject}
            className="w-full max-w-md bg-light-surface border border-light-outline-variant rounded-lg p-6 shadow-lg flex flex-col gap-4"
          >
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Reject order {rejectingOrder.orderNumber}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Stock reserved for this order will be automatically restored once rejected.
            </p>
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-on-surface">
                Reason for rejection *
              </span>
              <textarea
                rows={3}
                required
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Store closing early or item damaged in transit"
                className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
              />
            </label>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setRejectingOrder(null)}
                className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyOrderId === rejectingOrder.id}
                className="px-4 py-2 rounded bg-light-error text-light-on-error font-label text-label-md cursor-pointer disabled:opacity-60"
              >
                Confirm reject
              </button>
            </div>
          </form>
        </div>
      )}
    </VendorSidebarLayout>
  );
};
