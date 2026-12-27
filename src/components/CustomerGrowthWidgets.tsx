import React, { useEffect, useState } from 'react';
import { ResilientImage } from './ResilientImage';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type { Shop } from '../types';
import {
  addItemToShoppingList,
  addLoyaltyStamp,
  createShoppingList,
  getLoyaltyCards,
  getShoppingLists,
  redeemLoyaltyCard,
  saveShoppingLists,
  type LoyaltyCard,
  type ShoppingList,
} from '../utils/growthFeatures';

// ---------- 1. Followed Shops Feed ----------

export const FollowedShopsFeedSection: React.FC<{
  favouriteShopIds: string[];
  onExploreAll?: () => void;
}> = ({ favouriteShopIds, onExploreAll }) => {
  const { navigate, addToCart } = useApp();
  const [items, setItems] = useState<
    {
      id: string;
      kind: 'offer' | 'promotion' | 'product';
      shopId: string;
      shopName: string;
      shopCategory: string;
      title: string;
      subtitle: string;
      priceText: string;
      badge: string;
      imageUrl: string;
      createdAt: string;
      validUntilDate?: string;
      code?: string;
      productId?: string;
      unitPrice?: number;
    }[]
  >([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (favouriteShopIds.length === 0) {
      setItems([]);
      return;
    }
    setLoading(true);
    api
      .getFollowedFeed(favouriteShopIds)
      .then((res) => {
        if (active) setItems(res.items || []);
      })
      .catch(() => {
        if (active) setItems([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [favouriteShopIds.join(',')]);

  if (favouriteShopIds.length === 0) {
    return (
      <div className="bg-light-surface border border-dashed border-light-outline-variant rounded-md p-8 text-center flex flex-col items-center gap-3">
        <span className="material-symbols-outlined text-display-sm text-light-outline" aria-hidden="true">
          favorite_border
        </span>
        <h3 className="font-headline text-headline-sm text-light-on-surface">
          Your Following feed is empty
        </h3>
        <p className="font-body text-body-sm text-light-on-surface-variant max-w-md">
          Save or follow your favorite neighborhood shops to see their latest deals, promotions, and newly stocked products right here.
        </p>
        {onExploreAll && (
          <button
            type="button"
            onClick={onExploreAll}
            className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md cursor-pointer"
          >
            Browse shops to follow
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            Following feed ({favouriteShopIds.length} shop{favouriteShopIds.length === 1 ? '' : 's'})
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Latest offers, updates, and in-stock items from shops you saved.
          </p>
        </div>
        {notice && (
          <span className="px-3 py-1 rounded bg-success-container text-on-success-container font-label text-label-sm">
            {notice}
          </span>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-44 rounded-md border border-light-outline-variant bg-light-surface-container animate-pulse"
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="bg-light-surface border border-light-outline-variant rounded-md p-6 text-center">
          <p className="font-body text-body-md text-light-on-surface-variant">
            No recent offers or updates from your followed shops yet. Check back soon!
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((item) => (
            <article
              key={item.id}
              className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden flex flex-col hover:border-light-primary transition-colors"
            >
              <div className="h-32 bg-light-surface-container-low relative overflow-hidden">
                <ResilientImage
                  src={item.imageUrl}
                  alt={item.title}
                  fallbackLabel={item.shopName}
                  className="w-full h-full object-cover"
                />
                <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-light-surface/95 border border-light-outline-variant font-label text-label-sm text-light-primary">
                  {item.badge}
                </span>
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div>
                  <p className="font-label text-label-sm text-light-secondary truncate">
                    {item.shopName}
                  </p>
                  <h3 className="font-title text-title-sm text-light-on-surface mt-0.5 line-clamp-1">
                    {item.title}
                  </h3>
                  {item.subtitle && (
                    <p className="font-body text-body-sm text-light-on-surface-variant mt-1 line-clamp-2">
                      {item.subtitle}
                    </p>
                  )}
                </div>
                <div className="pt-2.5 border-t border-light-outline-variant flex items-center justify-between gap-2">
                  <span className="font-title text-title-sm text-light-on-surface tabular-nums">
                    {item.priceText || (item.code ? `Code: ${item.code}` : 'Update')}
                  </span>
                  <div className="flex items-center gap-2">
                    {item.kind === 'product' && item.productId && (item.unitPrice ?? 0) > 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await addToCart(
                              {
                                productId: item.productId!,
                                shopId: item.shopId,
                                shopName: item.shopName,
                                productName: item.title,
                                imageUrl: item.imageUrl,
                                unitPrice: item.unitPrice || 0,
                                priceDisplay: item.priceText || `₹${item.unitPrice}`,
                                availableStock: 5,
                                deliveryEnabled: false,
                                pickupEnabled: true,
                                deliveryAvailable: false,
                                deliveryFee: 0,
                                minOrderAmount: 0,
                                prepTimeMinutes: 30,
                                deliveryRadiusKm: 5,
                              },
                              1
                            );
                            setNotice(`Added "${item.title}" to cart`);
                          } catch {
                            setNotice('Open shop to check stock');
                          }
                        }}
                        className="px-2.5 py-1 rounded bg-light-primary text-light-on-primary font-label text-label-sm cursor-pointer"
                      >
                        + Cart
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => navigate('business-details', { businessId: item.shopId })}
                      className="font-label text-label-sm text-light-primary hover:underline cursor-pointer"
                    >
                      Visit
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};

// ---------- 2. Reusable Shopping Lists Tab ----------

export const ShoppingListsTab: React.FC<{ userId?: string | null; shops: Shop[] }> = ({
  userId,
  shops,
}) => {
  const { addToCart, navigate } = useApp();
  const [lists, setLists] = useState<ShoppingList[]>(() => getShoppingLists(userId));
  const [newListName, setNewListName] = useState('');
  const [activeListId, setActiveListId] = useState<string>('');
  const [newItemName, setNewItemName] = useState('');
  const [newItemQty, setNewItemQty] = useState(1);
  const [selectedProductKey, setSelectedProductKey] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => setLists(getShoppingLists(userId));
    sync();
    window.addEventListener('nearnest:shopping-lists-changed', sync);
    return () => window.removeEventListener('nearnest:shopping-lists-changed', sync);
  }, [userId]);

  const activeList = lists.find((l) => l.id === activeListId) || lists[0] || null;

  const catalogOptions = shops.flatMap((shop) =>
    (shop.products || [])
      .filter((p) => p.availability === 'In stock')
      .slice(0, 10)
      .map((p) => ({
        key: `${shop.id}::${p.id}`,
        shopId: shop.id,
        shopName: shop.name,
        productId: p.id,
        name: p.name,
        unitPrice:
          typeof p.priceAmount === 'number' && Number.isFinite(p.priceAmount)
            ? p.priceAmount
            : Number(String(p.price || '').replace(/[^0-9.]/g, '')) || 0,
        imageUrl: p.imageUrl || shop.images?.[0]?.imageUrl || '',
      }))
  );

  const handleCreateList = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListName.trim()) return;
    const created = createShoppingList(newListName, userId);
    setNewListName('');
    setActiveListId(created.id);
    setNotice(`Created list "${created.name}".`);
  };

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeList) return;
    if (selectedProductKey) {
      const opt = catalogOptions.find((o) => o.key === selectedProductKey);
      if (opt) {
        addItemToShoppingList(
          activeList.id,
          {
            name: opt.name,
            quantity: newItemQty,
            shopId: opt.shopId,
            shopName: opt.shopName,
            productId: opt.productId,
            unitPrice: opt.unitPrice,
            imageUrl: opt.imageUrl,
          },
          userId
        );
        setSelectedProductKey('');
        setNewItemName('');
        setNewItemQty(1);
        setNotice(`Added "${opt.name}" to ${activeList.name}.`);
        return;
      }
    }
    if (!newItemName.trim()) return;
    addItemToShoppingList(
      activeList.id,
      { name: newItemName.trim(), quantity: newItemQty },
      userId
    );
    setNewItemName('');
    setNewItemQty(1);
  };

  const handleToggleItem = (listId: string, itemId: string) => {
    const next = lists.map((list) =>
      list.id === listId
        ? {
            ...list,
            items: list.items.map((item) =>
              item.id === itemId ? { ...item, checked: !item.checked } : item
            ),
          }
        : list
    );
    saveShoppingLists(next, userId);
  };

  const handleRemoveItem = (listId: string, itemId: string) => {
    const next = lists.map((list) =>
      list.id === listId
        ? { ...list, items: list.items.filter((item) => item.id !== itemId) }
        : list
    );
    saveShoppingLists(next, userId);
  };

  const handleDeleteList = (listId: string) => {
    const next = lists.filter((l) => l.id !== listId);
    saveShoppingLists(next, userId);
    if (activeListId === listId) setActiveListId(next[0]?.id || '');
  };

  const handleAddListToCart = async (list: ShoppingList) => {
    const linked = list.items.filter((i) => i.productId && i.shopId && !i.checked);
    if (linked.length === 0) {
      setNotice('Link items from local shops (or uncheck them) to quick-add to cart.');
      return;
    }
    let added = 0;
    for (const item of linked) {
      try {
        const shop = shops.find((s) => s.id === item.shopId);
        await addToCart(
          {
            productId: item.productId!,
            shopId: item.shopId!,
            shopName: item.shopName || shop?.name || 'Local Shop',
            productName: item.name,
            imageUrl: item.imageUrl || '',
            unitPrice: item.unitPrice || 0,
            priceDisplay: `₹${item.unitPrice || 0}`,
            availableStock: 10,
            deliveryEnabled: Boolean(shop?.deliverySettings?.deliveryEnabled),
            pickupEnabled: shop?.deliverySettings?.pickupEnabled !== false,
            deliveryAvailable: Boolean(shop?.deliverySettings?.deliveryAvailable),
            deliveryFee: shop?.deliverySettings?.deliveryFee ?? 0,
            minOrderAmount: shop?.deliverySettings?.minOrderAmount ?? 0,
            prepTimeMinutes: shop?.deliverySettings?.prepTimeMinutes ?? 30,
            deliveryRadiusKm: shop?.deliverySettings?.deliveryRadiusKm ?? 5,
          },
          item.quantity
        );
        added++;
      } catch {
        // skip items that can't be added
      }
    }
    setNotice(
      added > 0
        ? `Added ${added} item${added === 1 ? '' : 's'} from "${list.name}" to your cart.`
        : 'Could not add linked items to cart.'
    );
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="bg-light-surface border border-light-outline-variant rounded-md p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Reusable Shopping Lists
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Save weekly grocery, bakery, or stationery lists and add linked items straight to cart.
            </p>
          </div>
          {notice && (
            <span className="px-3 py-1.5 rounded bg-success-container text-on-success-container font-label text-label-sm">
              {notice}
            </span>
          )}
        </div>

        <form onSubmit={handleCreateList} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={newListName}
            onChange={(e) => setNewListName(e.target.value)}
            placeholder="e.g. Weekly Essentials, Festival Sweets, Office Supplies"
            className="flex-1 rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-md text-light-on-surface focus:outline-none focus:border-light-primary"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container cursor-pointer whitespace-nowrap"
          >
            + Create List
          </button>
        </form>
      </div>

      {lists.length === 0 ? (
        <div className="bg-light-surface border border-dashed border-light-outline-variant rounded-md p-8 text-center">
          <p className="font-body text-body-md text-light-on-surface-variant">
            No shopping lists yet. Create your first reusable list above!
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 flex flex-col gap-2">
            {lists.map((list) => {
              const selected = activeList?.id === list.id;
              const remaining = list.items.filter((i) => !i.checked).length;
              return (
                <button
                  key={list.id}
                  type="button"
                  onClick={() => setActiveListId(list.id)}
                  className={`text-left rounded-md border px-4 py-3 cursor-pointer transition-colors ${
                    selected
                      ? 'bg-light-surface border-light-primary shadow-sm'
                      : 'bg-light-surface-container-low border-light-outline-variant hover:border-light-primary/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-title text-title-sm text-light-on-surface truncate">
                      {list.name}
                    </span>
                    <span className="font-label text-label-sm text-light-secondary tabular-nums">
                      {remaining}/{list.items.length}
                    </span>
                  </div>
                  <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                    Updated {new Date(list.updatedAt).toLocaleDateString()}
                  </p>
                </button>
              );
            })}
          </div>

          {activeList && (
            <div className="lg:col-span-8 bg-light-surface border border-light-outline-variant rounded-md p-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-light-outline-variant">
                <div>
                  <h3 className="font-headline text-headline-sm text-light-on-surface">
                    {activeList.name}
                  </h3>
                  <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                    {activeList.items.length} item{activeList.items.length === 1 ? '' : 's'} ·{' '}
                    {activeList.items.filter((i) => i.productId).length} linked to local shops
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const text = [
                        `NearNest Shopping List: ${activeList.name}`,
                        ...activeList.items.map(
                          (i) =>
                            `${i.checked ? '[x]' : '[ ]'} ${i.name} x${i.quantity}${
                              i.shopName ? ` (${i.shopName})` : ''
                            }`
                        ),
                      ].join('\n');
                      try {
                        await navigator.clipboard.writeText(text);
                        setNotice(`Copied "${activeList.name}" to clipboard.`);
                      } catch {
                        setNotice('Unable to copy list in this browser.');
                      }
                    }}
                    className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary cursor-pointer"
                  >
                    Copy list
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary cursor-pointer"
                  >
                    Print
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddListToCart(activeList)}
                    className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container cursor-pointer"
                  >
                    Add linked items to cart
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteList(activeList.id)}
                    className="px-3 py-1.5 rounded border border-light-outline-variant text-light-error font-label text-label-sm hover:bg-light-error-container cursor-pointer"
                  >
                    Delete list
                  </button>
                </div>
              </div>

              <form onSubmit={handleAddItem} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                {catalogOptions.length > 0 && (
                  <select
                    value={selectedProductKey}
                    onChange={(e) => {
                      setSelectedProductKey(e.target.value);
                      const opt = catalogOptions.find((o) => o.key === e.target.value);
                      if (opt) setNewItemName(opt.name);
                    }}
                    className="sm:col-span-5 rounded border border-light-outline-variant bg-light-surface px-2.5 py-2 font-body text-body-sm text-light-on-surface"
                  >
                    <option value="">Link shop product (optional)</option>
                    {catalogOptions.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.name} — {opt.shopName} (₹{opt.unitPrice})
                      </option>
                    ))}
                  </select>
                )}
                <input
                  type="text"
                  value={newItemName}
                  onChange={(e) => {
                    setNewItemName(e.target.value);
                    if (selectedProductKey) setSelectedProductKey('');
                  }}
                  placeholder="Item name..."
                  className={`${
                    catalogOptions.length > 0 ? 'sm:col-span-4' : 'sm:col-span-8'
                  } rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface`}
                />
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={newItemQty}
                  onChange={(e) => setNewItemQty(Math.max(1, Number(e.target.value) || 1))}
                  className="sm:col-span-1 rounded border border-light-outline-variant bg-light-surface px-2 py-2 font-body text-body-sm text-light-on-surface text-center tabular-nums"
                />
                <button
                  type="submit"
                  className="sm:col-span-2 px-3 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm cursor-pointer"
                >
                  Add
                </button>
              </form>

              {activeList.items.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant py-4 text-center">
                  No items yet. Add products from local shops or write in your own items.
                </p>
              ) : (
                <ul className="divide-y divide-light-outline-variant">
                  {activeList.items.map((item) => (
                    <li
                      key={item.id}
                      className="py-2.5 flex items-center justify-between gap-3"
                    >
                      <label className="flex items-center gap-3 flex-1 min-w-0 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={item.checked}
                          onChange={() => handleToggleItem(activeList.id, item.id)}
                          className="w-4 h-4 accent-light-primary shrink-0"
                        />
                        <div className="min-w-0">
                          <p
                            className={`font-title text-title-sm truncate ${
                              item.checked
                                ? 'line-through text-light-outline'
                                : 'text-light-on-surface'
                            }`}
                          >
                            {item.name} × {item.quantity}
                          </p>
                          {(item.shopName || item.unitPrice) && (
                            <p className="font-body text-body-sm text-light-on-surface-variant truncate tabular-nums">
                              {[
                                item.shopName,
                                item.unitPrice ? `₹${item.unitPrice} each` : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                        </div>
                      </label>
                      <div className="flex items-center gap-2 shrink-0">
                        {item.shopId && (
                          <button
                            type="button"
                            onClick={() => navigate('business-details', { businessId: item.shopId })}
                            className="font-label text-label-sm text-light-primary hover:underline cursor-pointer"
                          >
                            Shop
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(activeList.id, item.id)}
                          className="font-label text-label-sm text-light-outline hover:text-light-error cursor-pointer"
                          aria-label={`Remove ${item.name}`}
                        >
                          Remove
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// ---------- 3. Local Loyalty Stamp Cards Tab ----------

export const LoyaltyStampCardsTab: React.FC<{ userId?: string | null; shops: Shop[] }> = ({
  userId,
  shops,
}) => {
  const { navigate } = useApp();
  const [cards, setCards] = useState<LoyaltyCard[]>(() => getLoyaltyCards(userId));
  const [selectedShopId, setSelectedShopId] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => setCards(getLoyaltyCards(userId));
    sync();
    window.addEventListener('nearnest:loyalty-cards-changed', sync);
    return () => window.removeEventListener('nearnest:loyalty-cards-changed', sync);
  }, [userId]);

  const handleLogVisit = (shopId: string) => {
    const shop = shops.find((s) => s.id === shopId);
    const existing = cards.find((c) => c.shopId === shopId);
    const targetShop = shop
      ? { id: shop.id, name: shop.name, categoryName: shop.categoryName }
      : existing
      ? { id: existing.shopId, name: existing.shopName, categoryName: existing.categoryName }
      : null;
    if (!targetShop) return;
    const updated = addLoyaltyStamp(targetShop, userId);
    setNotice(
      updated.stamps >= updated.target
        ? `Reward unlocked at ${updated.shopName}! Tap Redeem to generate your code.`
        : `Stamp ${updated.stamps}/${updated.target} added for ${updated.shopName}.`
    );
  };

  const handleRedeem = (shopId: string) => {
    const updated = redeemLoyaltyCard(shopId, userId);
    if (updated?.lastRewardCode) {
      setNotice(`Redeemed! Show code ${updated.lastRewardCode} at ${updated.shopName}.`);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="bg-light-surface border border-light-outline-variant rounded-md p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Local Loyalty Stamp Cards
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Collect 5 visit or order stamps at a neighborhood shop to unlock a reward voucher code.
            </p>
          </div>
          {notice && (
            <span className="px-3 py-1.5 rounded bg-success-container text-on-success-container font-label text-label-sm">
              {notice}
            </span>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <select
            value={selectedShopId}
            onChange={(e) => setSelectedShopId(e.target.value)}
            className="flex-1 rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-md text-light-on-surface"
          >
            <option value="">Choose a local shop to stamp...</option>
            {shops.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.location?.city ? ` (${s.location.city})` : ''}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!selectedShopId}
            onClick={() => {
              if (!selectedShopId) return;
              handleLogVisit(selectedShopId);
              setSelectedShopId('');
            }}
            className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            + Collect stamp
          </button>
        </div>
      </div>

      {cards.length === 0 ? (
        <div className="bg-light-surface border border-dashed border-light-outline-variant rounded-md p-8 text-center">
          <p className="font-body text-body-md text-light-on-surface-variant">
            No stamp cards started yet. Pick a local shop above to start collecting stamps!
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {cards.map((card) => {
            const unlocked = card.stamps >= card.target;
            const filledCount = Math.min(card.stamps, card.target);
            return (
              <article
                key={card.shopId}
                className="bg-light-surface border border-light-outline-variant rounded-md p-5 flex flex-col gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3
                      onClick={() => navigate('business-details', { businessId: card.shopId })}
                      className="font-title text-title-md text-light-on-surface hover:text-light-primary cursor-pointer truncate"
                    >
                      {card.shopName}
                    </h3>
                    <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                      Reward: {card.rewardLabel}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded bg-light-surface-container font-label text-label-sm text-light-primary tabular-nums shrink-0">
                    {card.stamps}/{card.target}
                  </span>
                </div>

                {/* Punch-card circles */}
                <div className="flex items-center gap-2.5">
                  {Array.from({ length: card.target }).map((_, i) => {
                    const filled = i < filledCount;
                    return (
                      <div
                        key={i}
                        className={`w-10 h-10 rounded-full border-2 flex items-center justify-center transition-colors ${
                          filled
                            ? 'bg-light-primary border-light-primary text-light-on-primary'
                            : 'bg-light-surface-container-low border-dashed border-light-outline-variant text-light-outline'
                        }`}
                      >
                        <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                          {filled ? 'verified' : 'star'}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {card.lastRewardCode && (
                  <div className="px-3 py-2 rounded bg-light-secondary-container/50 text-light-on-surface font-body text-body-sm flex items-center justify-between gap-2">
                    <span>
                      Last voucher: <strong className="font-label">{card.lastRewardCode}</strong>
                    </span>
                    <span className="text-light-on-surface-variant tabular-nums">
                      Redeemed {card.redeemedCount}×
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-light-outline-variant">
                  <button
                    type="button"
                    onClick={() => handleLogVisit(card.shopId)}
                    className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary cursor-pointer"
                  >
                    + Add stamp
                  </button>
                  {unlocked && (
                    <button
                      type="button"
                      onClick={() => handleRedeem(card.shopId)}
                      className="px-3 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm cursor-pointer"
                    >
                      Redeem reward
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => navigate('business-details', { businessId: card.shopId })}
                    className="ml-auto font-label text-label-sm text-light-primary hover:underline cursor-pointer"
                  >
                    Visit shop →
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
