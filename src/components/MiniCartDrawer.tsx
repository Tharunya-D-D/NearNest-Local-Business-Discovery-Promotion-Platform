import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import type { CartItem } from '../types';
import { ResilientImage } from './ResilientImage';

interface MiniCartDrawerProps {
  open: boolean;
  onClose: () => void;
}

export const MiniCartDrawer: React.FC<MiniCartDrawerProps> = ({ open, onClose }) => {
  const { cartItems, cartCount, updateCartQty, removeFromCart, navigate } = useApp();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  const groupedByShop = useMemo(() => {
    const map = new Map<string, { shopId: string; shopName: string; items: CartItem[]; deliveryFee: number }>();
    for (const item of cartItems) {
      const existing = map.get(item.shopId);
      if (existing) {
        existing.items.push(item);
      } else {
        map.set(item.shopId, {
          shopId: item.shopId,
          shopName: item.shopName,
          items: [item],
          deliveryFee: item.deliveryEnabled && item.deliveryAvailable ? Number(item.deliveryFee || 0) : 0,
        });
      }
    }
    return Array.from(map.values());
  }, [cartItems]);

  const subtotal = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    [cartItems]
  );

  const estimatedDeliveryTotal = useMemo(
    () => groupedByShop.reduce((sum, group) => sum + group.deliveryFee, 0),
    [groupedByShop]
  );

  if (!open) return null;

  const handleQty = async (item: CartItem, nextQty: number) => {
    setBusyId(item.productId);
    setNotice(null);
    try {
      if (nextQty <= 0) {
        await removeFromCart(item.productId);
      } else {
        await updateCartQty(item.productId, nextQty);
      }
    } catch (err: any) {
      setNotice(err?.message || 'Could not update item quantity.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (productId: string) => {
    setBusyId(productId);
    setNotice(null);
    try {
      await removeFromCart(productId);
    } catch (err: any) {
      setNotice(err?.message || 'Could not remove item.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
        aria-hidden="true"
        onClick={onClose}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Shopping cart drawer"
        className="relative z-10 w-full max-w-md h-full bg-light-surface border-l border-light-outline-variant shadow-2xl flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-light-outline-variant flex items-center justify-between gap-3 bg-light-surface-container-low">
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-title-lg text-light-primary" aria-hidden="true">
              shopping_bag
            </span>
            <div>
              <h2 className="font-headline text-headline-sm text-light-on-surface leading-tight">
                Your Cart
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                {cartCount} {cartCount === 1 ? 'item' : 'items'} across {groupedByShop.length}{' '}
                {groupedByShop.length === 1 ? 'shop' : 'shops'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cart drawer"
            className="inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        {notice && (
          <div className="mx-5 mt-3 px-3 py-2 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
            {notice}
          </div>
        )}

        {/* Items Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-5">
          {cartItems.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-12 gap-3">
              <span className="material-symbols-outlined text-5xl text-light-outline" aria-hidden="true">
                remove_shopping_cart
              </span>
              <h3 className="font-title text-title-md text-light-on-surface">Your cart is empty</h3>
              <p className="font-body text-body-sm text-light-on-surface-variant max-w-xs">
                Add products from neighborhood shops, Nearby Offers, or NearNest Shorts to check out
                in seconds.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate('explore');
                  }}
                  className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md cursor-pointer"
                >
                  Explore local shops
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate('nearby-offers');
                  }}
                  className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-primary cursor-pointer"
                >
                  Browse offers
                </button>
              </div>
            </div>
          ) : (
            groupedByShop.map((group) => {
              const groupSubtotal = group.items.reduce(
                (sum, item) => sum + item.unitPrice * item.quantity,
                0
              );
              return (
                <section
                  key={group.shopId}
                  className="border border-light-outline-variant rounded-md overflow-hidden bg-light-surface"
                >
                  <div className="px-3.5 py-2.5 bg-light-surface-container-low border-b border-light-outline-variant flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        navigate('business-details', { businessId: group.shopId });
                      }}
                      className="font-title text-title-sm text-light-primary hover:underline truncate cursor-pointer"
                    >
                      {group.shopName}
                    </button>
                    <span className="font-mono text-mono-sm text-light-on-surface tabular-nums shrink-0">
                      ₹{groupSubtotal.toFixed(0)}
                    </span>
                  </div>

                  <div className="divide-y divide-light-outline-variant">
                    {group.items.map((item) => {
                      const busy = busyId === item.productId;
                      return (
                        <div key={item.productId} className="p-3 flex items-center gap-3">
                          <div className="w-14 h-14 rounded overflow-hidden border border-light-outline-variant shrink-0 bg-light-surface-container-low">
                            <ResilientImage
                              src={item.imageUrl || ''}
                              alt={item.productName}
                              fallbackLabel={item.productName}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="font-title text-title-sm text-light-on-surface truncate">
                              {item.productName}
                            </p>
                            <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                              ₹{item.unitPrice.toFixed(2)}
                              {item.unit ? ` · ${item.unit}` : ''}
                            </p>
                            <div className="flex items-center justify-between gap-2 mt-2">
                              <div className="inline-flex items-center border border-light-outline-variant rounded overflow-hidden">
                                <button
                                  type="button"
                                  disabled={busy}
                                  aria-label={`Decrease quantity of ${item.productName}`}
                                  onClick={() => handleQty(item, item.quantity - 1)}
                                  className="w-7 h-7 flex items-center justify-center hover:bg-light-surface-container-low disabled:opacity-40 cursor-pointer"
                                >
                                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                                    remove
                                  </span>
                                </button>
                                <span className="w-8 text-center font-mono text-mono-sm tabular-nums text-light-on-surface">
                                  {item.quantity}
                                </span>
                                <button
                                  type="button"
                                  disabled={busy || (item.availableStock > 0 && item.quantity >= item.availableStock)}
                                  aria-label={`Increase quantity of ${item.productName}`}
                                  onClick={() => handleQty(item, item.quantity + 1)}
                                  className="w-7 h-7 flex items-center justify-center hover:bg-light-surface-container-low disabled:opacity-40 cursor-pointer"
                                >
                                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                                    add
                                  </span>
                                </button>
                              </div>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleRemove(item.productId)}
                                className="font-label text-label-sm text-light-error hover:underline disabled:opacity-40 cursor-pointer"
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })
          )}
        </div>

        {/* Footer Totals & CTA */}
        {cartItems.length > 0 && (
          <div className="border-t border-light-outline-variant bg-light-surface-container-low p-5 flex flex-col gap-3">
            <div className="flex flex-col gap-1.5 font-body text-body-sm">
              <div className="flex items-center justify-between text-light-on-surface-variant">
                <span>Items subtotal</span>
                <span className="tabular-nums font-medium text-light-on-surface">
                  ₹{subtotal.toFixed(2)}
                </span>
              </div>
              <div className="flex items-center justify-between text-light-on-surface-variant">
                <span>Est. delivery (or ₹0 pickup)</span>
                <span className="tabular-nums">
                  {estimatedDeliveryTotal > 0 ? `₹${estimatedDeliveryTotal.toFixed(2)}` : 'Free'}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-light-outline-variant font-title text-title-md text-light-on-surface">
                <span>Estimated total</span>
                <span className="tabular-nums">₹{(subtotal + estimatedDeliveryTotal).toFixed(2)}</span>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate('cart-checkout');
                }}
                className="w-full py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container cursor-pointer flex items-center justify-center gap-2"
              >
                <span>Proceed to Checkout</span>
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  arrow_forward
                </span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-2 rounded border border-light-outline-variant font-label text-label-md text-light-on-surface hover:bg-light-surface cursor-pointer"
              >
                Continue browsing
              </button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
};
