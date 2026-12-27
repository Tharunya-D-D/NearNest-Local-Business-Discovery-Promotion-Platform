// Shared category alias resolution for NearNest.
// Maps common OpenStreetMap and raw category tags (e.g. "clothes", "shoes", "supermarket")
// onto canonical core categories without mutating existing database rows.

export interface ExtendedCategorySeed {
  id: string;
  name: string;
  icon: string;
  description: string;
}

export const EXTENDED_CATEGORIES: ExtendedCategorySeed[] = [
  {
    id: 'ext-jewellery',
    name: 'Jewellery',
    icon: 'diamond',
    description: 'Gold, silver, bridal, imitation jewellery, watches, and bangle stores',
  },
  {
    id: 'ext-car-service',
    name: 'Car Service & Auto',
    icon: 'directions_car',
    description: 'Car repair, mechanics, car wash, detailing, tyres, batteries, and auto spares',
  },
  {
    id: 'ext-bike-service',
    name: 'Bike & Two-Wheeler',
    icon: 'two_wheeler',
    description: 'Two-wheeler servicing, scooter repair, punctures, helmets, and spare parts',
  },
  {
    id: 'ext-photo-studio',
    name: 'Photo & Printing',
    icon: 'photo_camera',
    description: 'Photo studios, passport photos, framing, digital printing, and banners',
  },
  {
    id: 'ext-home-furniture',
    name: 'Home & Furniture',
    icon: 'chair',
    description: 'Furniture, mattresses, home decor, kitchenware, and furnishings',
  },
  {
    id: 'ext-pet-care',
    name: 'Pet Care & Supplies',
    icon: 'pets',
    description: 'Pet shops, pet food, grooming services, and veterinary clinics',
  },
  {
    id: 'ext-fitness-sports',
    name: 'Fitness & Sports',
    icon: 'fitness_center',
    description: 'Gyms, yoga studios, sportswear, and athletic equipment shops',
  },
  {
    id: 'ext-florist-gifts',
    name: 'Florist & Gifts',
    icon: 'local_florist',
    description: 'Flower shops, bouquets, party supplies, and neighborhood gift stores',
  },
];

const CANONICAL_ALIAS_RULES: { targetLower: string[]; aliases: string[] }[] = [
  {
    targetLower: ['clothing'],
    aliases: [
      'clothing',
      'clothes',
      'cloth',
      'apparel',
      'garment',
      'garments',
      'fashion',
      'boutique',
      'tailor',
      'textile',
      'textiles',
      'saree',
      'sarees',
      'dress',
      'dresses',
      'wear',
      'shoe',
      'shoes',
      'footwear',
      'sandal',
      'sandals',
      'bag',
      'bags',
    ],
  },
  {
    targetLower: ['grocery'],
    aliases: [
      'grocery',
      'groceries',
      'supermarket',
      'hypermarket',
      'mart',
      'kirana',
      'provision',
      'provisions',
      'convenience',
      'greengrocer',
      'dairy',
      'milk',
      'curd',
      'paneer',
      'butter',
      'ghee',
      'egg',
      'eggs',
      'vegetable',
      'vegetables',
      'fruit',
      'fruits',
      'departmental',
      'general store',
      'department_store',
    ],
  },
  {
    targetLower: ['bakery'],
    aliases: [
      'bakery',
      'pastry',
      'patisserie',
      'cake',
      'cakes',
      'confectionery',
      'sweet',
      'sweets',
      'bread',
    ],
  },
  {
    targetLower: ['electronics'],
    aliases: [
      'electronics',
      'electronic',
      'mobile',
      'mobile_phone',
      'phone',
      'computer',
      'laptop',
      'appliance',
      'electrical',
      'electricals',
      'camera',
      'tv',
      'audio',
      'gadget',
      'gadgets',
    ],
  },
  {
    targetLower: ['pharmacy'],
    aliases: [
      'pharmacy',
      'chemist',
      'medical',
      'medicine',
      'drugstore',
      'healthcare',
      'optician',
      'optical',
      'ayurveda',
    ],
  },
  {
    targetLower: ['restaurant'],
    aliases: [
      'restaurant',
      'cafe',
      'coffee',
      'tea',
      'fast_food',
      'fast food',
      'food_court',
      'eatery',
      'hotel',
      'tiffin',
      'catering',
      'ice_cream',
      'juice',
      'dining',
      'biryani',
      'pizza',
      'dhaba',
      'kitchen',
      'mess',
      'snack',
      'snacks',
    ],
  },
  {
    targetLower: ['stationery'],
    aliases: [
      'stationery',
      'books',
      'bookshop',
      'book',
      'copyshop',
      'print',
      'printing',
      'xerox',
      'office_supplies',
      'craft',
    ],
  },
  {
    targetLower: ['beauty and salon', 'salon', 'beauty'],
    aliases: [
      'beauty',
      'salon',
      'saloon',
      'hairdresser',
      'barber',
      'spa',
      'parlour',
      'parlor',
      'cosmetics',
      'massage',
      'nails',
      'beauty_salon',
    ],
  },
  {
    targetLower: ['hardware'],
    aliases: [
      'hardware',
      'doityourself',
      'paint',
      'paints',
      'plumbing',
      'tool',
      'tools',
      'timber',
      'building_materials',
      'sanitary',
      'tiles',
      'cement',
      'steel',
      'plywood',
    ],
  },
  {
    targetLower: ['jewellery', 'jewelry'],
    aliases: [
      'jewellery',
      'jewelry',
      'jeweler',
      'jewellers',
      'gold',
      'silver',
      'diamond',
      'bangle',
      'bangles',
      'watch',
      'watches',
      'bridal jewellery',
      'imitation',
      'ornament',
      'ornaments',
      'gemstone',
    ],
  },
  {
    targetLower: ['car service & auto', 'car service', 'auto'],
    aliases: [
      'car_repair',
      'car repair',
      'car_service',
      'car service',
      'car_wash',
      'car wash',
      'car_parts',
      'car parts',
      'car',
      'auto',
      'automobile',
      'mechanic',
      'garage',
      'workshop',
      'tyre',
      'tyres',
      'tire',
      'tires',
      'battery',
      'detailing',
      'alignment',
      'spare_parts',
      'spare parts',
      'oil change',
      'denting',
      'painting',
      'vehicle',
    ],
  },
  {
    targetLower: ['bike & two-wheeler', 'bike service'],
    aliases: [
      'motorcycle',
      'motorcycle_repair',
      'bike_repair',
      'bike repair',
      'bike',
      'scooter',
      'two_wheeler',
      'two wheeler',
      'puncture',
      'helmet',
      'helmets',
      'cycle',
      'bicycle',
    ],
  },
  {
    targetLower: ['photo & printing', 'photo studio'],
    aliases: [
      'photo_studio',
      'photo studio',
      'photo',
      'photography',
      'photographer',
      'framing',
      'passport photo',
      'flex print',
      'digital print',
    ],
  },
  {
    targetLower: ['home & furniture', 'furniture'],
    aliases: [
      'furniture',
      'mattress',
      'interior',
      'home_decor',
      'home decor',
      'furnishing',
      'kitchenware',
      'curtain',
      'curtains',
      'carpet',
    ],
  },
  {
    targetLower: ['pet care & supplies', 'pet care'],
    aliases: [
      'pet',
      'pets',
      'pet_shop',
      'pet shop',
      'pet food',
      'veterinary',
      'vet',
      'grooming',
      'aquarium',
    ],
  },
  {
    targetLower: ['fitness & sports', 'fitness', 'sports'],
    aliases: [
      'gym',
      'fitness',
      'yoga',
      'sports',
      'sport',
      'athletic',
      'sportswear',
      'workout',
    ],
  },
  {
    targetLower: ['florist & gifts', 'florist'],
    aliases: [
      'florist',
      'flower',
      'flowers',
      'bouquet',
      'nursery',
      'plant',
      'plants',
      'gift_shop',
      'gift shop',
      'party',
    ],
  },
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesWordBoundary(haystack: string, needle: string): boolean {
  if (!needle) return false;
  const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(needle)}(?:$|[^a-z0-9])`, 'i');
  return re.test(haystack);
}

export function resolveCoreCategoryName(
  rawCategory: string | null | undefined,
  coreCategories: { name: string }[]
): string | null {
  const raw = String(rawCategory || '').trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (lower === 'other') return null;

  const nonOther = coreCategories.filter((c) => c.name.trim().toLowerCase() !== 'other');
  const exact = nonOther.find((c) => c.name.trim().toLowerCase() === lower);
  if (exact) return exact.name;

  // Normalized token check (handles underscores like "mobile_phone", "fast_food", etc.)
  const normalized = lower.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();

  // 1. Exact alias match
  for (const rule of CANONICAL_ALIAS_RULES) {
    if (
      rule.aliases.some((alias) => {
        const normAlias = alias.replace(/[_-]+/g, ' ');
        return lower === alias || normalized === normAlias;
      })
    ) {
      const target = nonOther.find((c) =>
        rule.targetLower.includes(c.name.trim().toLowerCase())
      );
      if (target) return target.name;
    }
  }

  // 2. Word-boundary phrase match fallback (more specific multi-word phrases checked before generic words)
  // Also prioritize newer specialized categories when both appear (e.g. "car painting" -> Car Service & Auto, "pet grooming" -> Pet Care)
  const sortedRules = [...CANONICAL_ALIAS_RULES].reverse();
  for (const rule of sortedRules) {
    if (
      rule.aliases.some((alias) => {
        const normAlias = alias.replace(/[_-]+/g, ' ');
        return (
          normAlias.length >= 3 &&
          (matchesWordBoundary(normalized, normAlias) || matchesWordBoundary(lower, alias))
        );
      })
    ) {
      const target = nonOther.find((c) =>
        rule.targetLower.includes(c.name.trim().toLowerCase())
      );
      if (target) return target.name;
    }
  }

  return null;
}

export function getCategorySearchTerms(
  query: string | null | undefined,
  coreCategories: { name: string }[]
): string[] {
  const raw = String(query || '').trim().toLowerCase();
  if (!raw || raw.length < 2) return [];
  const normalized = raw.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();

  const terms = new Set<string>();
  const matchedCore = resolveCoreCategoryName(raw, coreCategories);

  for (const rule of CANONICAL_ALIAS_RULES) {
    const matchesTarget =
      (matchedCore && rule.targetLower.includes(matchedCore.trim().toLowerCase())) ||
      rule.targetLower.some((t) => t === raw || t === normalized || matchesWordBoundary(t, normalized));
    const matchesAlias = rule.aliases.some((alias) => {
      const normAlias = alias.replace(/[_-]+/g, ' ');
      return raw === alias || normalized === normAlias || (normalized.length >= 4 && normAlias.includes(normalized));
    });
    if (matchesTarget || matchesAlias) {
      for (const t of rule.targetLower) terms.add(t);
      for (const a of rule.aliases) terms.add(a);
    }
  }

  return Array.from(terms);
}

export function explainCategoryMatch(
  rawCategory: string | null | undefined,
  coreCategories: { id: string; name: string }[]
): { categoryId: string; categoryName: string; reason: string } | null {
  const matchedName = resolveCoreCategoryName(rawCategory, coreCategories);
  if (!matchedName) return null;
  const cat = coreCategories.find((c) => c.name === matchedName);
  if (!cat) return null;
  const isExact = String(rawCategory || '').trim().toLowerCase() === matchedName.trim().toLowerCase();
  return {
    categoryId: cat.id,
    categoryName: cat.name,
    reason: isExact ? 'Exact name match' : `Mapped alias "${String(rawCategory || '').trim()}"`,
  };
}
