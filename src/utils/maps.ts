import type { Shop } from '../types';

export function buildGoogleMapsLink(shop: Shop | null | undefined): string | null {
  if (!shop?.location) return null;
  const loc = shop.location;
  if (loc.googleMapsUrl) {
    try {
      const parsed = new URL(loc.googleMapsUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString();
      }
    } catch {
      // Fallback to coordinates or address
    }
  }
  if (
    loc.latitude !== null &&
    loc.latitude !== undefined &&
    loc.longitude !== null &&
    loc.longitude !== undefined
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${loc.latitude},${loc.longitude}`
    )}`;
  }
  const fullAddress = [
    shop.name,
    loc.addressLine,
    loc.area,
    loc.city,
    loc.district,
    loc.state,
    loc.pinCode,
  ]
    .filter(Boolean)
    .join(', ');
  if (!fullAddress) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress)}`;
}

export function formatShopAddress(shop: Shop | null | undefined): string {
  if (!shop?.location) return 'Address not specified';
  const loc = shop.location;
  return [loc.addressLine, loc.area, loc.city, loc.district, loc.state, loc.pinCode]
    .filter(Boolean)
    .join(', ');
}
