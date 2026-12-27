export function buildShopShareUrl(shopId: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/business/${encodeURIComponent(shopId)}`;
}

export function buildOfferShareText(offer: {
  title: string;
  shopName?: string;
  code?: string;
  discountedPrice?: number | null;
  originalPrice?: number | null;
  validUntilDate?: string;
  shopId: string;
}): string {
  const parts: string[] = [`${offer.title}${offer.shopName ? ` at ${offer.shopName}` : ''}`];
  if (
    typeof offer.discountedPrice === 'number' &&
    typeof offer.originalPrice === 'number' &&
    offer.originalPrice > offer.discountedPrice
  ) {
    parts.push(`Now ₹${offer.discountedPrice} (was ₹${offer.originalPrice})`);
  } else if (typeof offer.discountedPrice === 'number') {
    parts.push(`₹${offer.discountedPrice}`);
  }
  if (offer.code) parts.push(`Code: ${offer.code}`);
  if (offer.validUntilDate) parts.push(`Valid until ${offer.validUntilDate}`);
  parts.push(buildShopShareUrl(offer.shopId));
  return parts.join(' · ');
}

export function buildShopShareText(shop: {
  id: string;
  name: string;
  categoryName?: string;
  location?: { area?: string; city?: string } | null;
}): string {
  const loc = [shop.location?.area, shop.location?.city].filter(Boolean).join(', ');
  const headline = [shop.name, shop.categoryName, loc].filter(Boolean).join(' · ');
  return `Check out ${headline} on NearNest:\n${buildShopShareUrl(shop.id)}`;
}

export function buildPromoShareText(promo: {
  shopId: string;
  shopName: string;
  productName: string;
  description?: string;
  discountText?: string;
  promoCode?: string;
}): string {
  const bits = [`${promo.productName} at ${promo.shopName}`];
  if (promo.discountText) bits.push(promo.discountText);
  if (promo.promoCode) bits.push(`Code: ${promo.promoCode}`);
  if (promo.description) bits.push(promo.description.slice(0, 100));
  bits.push(buildShopShareUrl(promo.shopId));
  return bits.join(' · ');
}

export function buildWhatsAppShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export async function shareOrCopyLink(params: {
  title: string;
  text: string;
  url: string;
}): Promise<'shared' | 'copied' | 'failed'> {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      await navigator.share({
        title: params.title,
        text: params.text,
        url: params.url,
      });
      return 'shared';
    }
  } catch (err: any) {
    // User cancelled share sheet or browser blocked it; fall back only if not AbortError
    if (err?.name === 'AbortError') return 'failed';
  }

  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(params.url);
      return 'copied';
    }
  } catch {
    // ignore clipboard failures
  }

  try {
    const el = document.createElement('textarea');
    el.value = params.url;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    document.execCommand('copy');
    document.body.removeChild(el);
    return 'copied';
  } catch {
    return 'failed';
  }
}
