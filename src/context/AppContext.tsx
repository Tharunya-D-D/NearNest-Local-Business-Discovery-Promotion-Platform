import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { getPublicSupabaseClient, readAndClearOAuthIntendedRole } from '../lib/supabase';
import { api, setAuthToken } from '../services/api';
import type {
  AdminSection,
  CartItem,
  CustomerEnquiry,
  CustomerLocationState,
  ExploreFilters,
  LocationOptions,
  OfferItem,
  PageRoute,
  SessionUser,
  Shop,
  ShopCategory,
  ShopFormPayload,
  UserProfile,
  VendorApprovalResult,
} from '../types';

const LOCATION_STORAGE_KEY = 'nearnest_customer_location';
const GUEST_CART_STORAGE_KEY = 'nearnest_guest_cart';

const DEFAULT_CUSTOMER_LOCATION: CustomerLocationState = {
  city: '',
  area: '',
  pinCode: '',
  state: '',
  latitude: null,
  longitude: null,
  label: '',
  source: 'unset',
};

function loadSavedLocation(): CustomerLocationState {
  try {
    const raw = window.localStorage.getItem(LOCATION_STORAGE_KEY);
    if (!raw) return DEFAULT_CUSTOMER_LOCATION;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return DEFAULT_CUSTOMER_LOCATION;
    return {
      city: typeof parsed.city === 'string' ? parsed.city : '',
      area: typeof parsed.area === 'string' ? parsed.area : '',
      pinCode: typeof parsed.pinCode === 'string' ? parsed.pinCode : '',
      state: typeof parsed.state === 'string' ? parsed.state : '',
      latitude: typeof parsed.latitude === 'number' && Number.isFinite(parsed.latitude) ? parsed.latitude : null,
      longitude: typeof parsed.longitude === 'number' && Number.isFinite(parsed.longitude) ? parsed.longitude : null,
      label: typeof parsed.label === 'string' ? parsed.label : '',
      source: parsed.source === 'gps' || parsed.source === 'manual' ? parsed.source : 'unset',
    };
  } catch {
    return DEFAULT_CUSTOMER_LOCATION;
  }
}

function loadGuestCart(): CartItem[] {
  try {
    const raw = window.localStorage.getItem(GUEST_CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const DEFAULT_FILTERS: ExploreFilters = {
  query: '',
  categoryId: 'all',
  state: '',
  district: '',
  city: '',
  area: '',
  pinCode: '',
  openNowOnly: false,
  hasOfferOnly: false,
  sortBy: 'newest',
};

const VALID_ADMIN_SECTIONS: AdminSection[] = [
  'overview',
  'platform-analytics',
  'manage-businesses',
  'pending-approvals',
  'ownership-claims',
  'promotions-moderation',
  'data-quality',
  'location-verification',
  'duplicate-detection',
  'import-local-shops',
  'categories',
  'reviews',
  'reports',
  'vendor-accounts',
  'customer-accounts',
  'enquiries',
  'audit-logs',
];

export function adminPathForSection(section: AdminSection): string {
  return section === 'overview' ? '/admin' : `/admin/${section}`;
}

function usesHashRouting(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.location.hostname.endsWith('.github.io')) return true;
  if (window.location.protocol === 'file:') return true;
  return import.meta.env.BASE_URL === './';
}

function updateBrowserRoute(nextPath: string, replace = false): void {
  if (typeof window === 'undefined') return;
  const cleanPath = nextPath.startsWith('/') ? nextPath : `/${nextPath}`;
  if (usesHashRouting()) {
    const nextHash = cleanPath === '/' ? '' : `#${cleanPath}`;
    const target = `${window.location.pathname}${window.location.search}${nextHash}`;
    if (replace) {
      window.history.replaceState({}, '', target);
    } else if (window.location.hash !== nextHash) {
      window.history.pushState({}, '', target);
    }
    return;
  }
  if (replace) {
    window.history.replaceState({}, '', cleanPath);
  } else if (window.location.pathname !== cleanPath || window.location.hash) {
    window.history.pushState({}, '', cleanPath);
  }
}

export type CustomerDashboardTabIntent = 'orders' | 'addresses' | 'history' | 'favourites' | 'enquiries';

interface NavigateOptions {
  businessId?: string;
  filters?: Partial<ExploreFilters>;
  scrollToEnquiry?: boolean;
  prefillTopic?: string;
  adminSection?: AdminSection;
  customerTab?: CustomerDashboardTabIntent;
}

interface AppContextValue {
  route: PageRoute;
  adminSection: AdminSection;
  selectedBusinessId: string;
  scrollToEnquiry: boolean;
  prefillTopic: string;
  customerTabIntent: CustomerDashboardTabIntent | null;
  clearCustomerTabIntent: () => void;
  clearScrollIntent: () => void;
  navigate: (route: PageRoute, options?: NavigateOptions) => void;
  navigateAdmin: (section: AdminSection) => void;

  filters: ExploreFilters;
  setFilters: React.Dispatch<React.SetStateAction<ExploreFilters>>;
  resetFilters: () => void;

  explorePagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  setExplorePage: (page: number) => void;

  categories: ShopCategory[];
  locationOptions: LocationOptions;
  shops: Shop[];
  activeOffers: OfferItem[];
  loadingPublic: boolean;
  publicError: string | null;
  refreshPublicData: (overrideFilters?: ExploreFilters, overridePage?: number) => Promise<void>;

  sessionUser: SessionUser | null;
  userProfile: UserProfile | null;
  favouriteShopIds: string[];
  favoriteOfferIds: string[];
  authLoading: boolean;
  adminSetupRequired: boolean;
  oauthNotice: string | null;
  clearOauthNotice: () => void;
  resetPasswordIntent: { email: string; token: string } | null;
  clearResetPasswordIntent: () => void;
  refreshAuth: () => Promise<void>;

  isFavourite: (shopId: string) => boolean;
  toggleFavourite: (shopId: string) => Promise<void>;
  isOfferSaved: (offerId: string) => boolean;
  toggleFavoriteOffer: (offerId: string) => Promise<void>;
  applyForVendorAccess: () => Promise<UserProfile>;

  loginCustomer: (email: string, password: string) => Promise<void>;
  registerCustomer: (data: {
    name: string;
    email: string;
    password: string;
    phone?: string;
    state?: string;
    district?: string;
    city?: string;
    area?: string;
    pinCode?: string;
    notifyOffers: boolean;
  }) => Promise<void>;
  updateCustomerProfile: (data: {
    name: string;
    phone?: string;
    state?: string;
    district?: string;
    city?: string;
    area?: string;
    pinCode?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;

  loginVendor: (email: string, password: string) => Promise<void>;
  registerShopOwner: (payload: ShopFormPayload) => Promise<{
    shop: Shop;
    approvalResult?: VendorApprovalResult;
    message: string;
  }>;

  bootstrapAdmin: (payload: { name: string; email: string; password: string }) => Promise<void>;
  loginAdmin: (email: string, password: string) => Promise<void>;

  submitEnquiry: (payload: {
    shopId: string;
    customerName: string;
    customerContact: string;
    topic: string;
    message: string;
    productId?: string | null;
    productName?: string;
  }) => Promise<CustomerEnquiry>;

  customerLocation: CustomerLocationState;
  locationModalOpen: boolean;
  setLocationModalOpen: (open: boolean) => void;
  locationDetecting: boolean;
  locationError: string | null;
  requestBrowserLocation: () => Promise<boolean>;
  setManualLocation: (loc: { city?: string; area?: string; pinCode?: string; state?: string }) => void;
  clearCustomerLocation: () => void;

  cartItems: CartItem[];
  cartCount: number;
  cartLoading: boolean;
  reloadCart: () => Promise<void>;
  addToCart: (
    item: {
      productId: string;
      shopId: string;
      shopName: string;
      productName: string;
      brand?: string;
      unit?: string;
      imageUrl?: string;
      unitPrice: number;
      priceDisplay: string;
      availableStock: number;
      deliveryEnabled?: boolean;
      pickupEnabled?: boolean;
      deliveryAvailable?: boolean;
      deliveryFee?: number;
      minOrderAmount?: number;
      prepTimeMinutes?: number;
      deliveryRadiusKm?: number;
      shopCity?: string;
      shopArea?: string;
      shopPinCode?: string;
      shopLatitude?: number | null;
      shopLongitude?: number | null;
      pickupInstructions?: string;
    },
    quantity?: number
  ) => Promise<void>;
  updateCartQty: (productId: string, quantity: number) => Promise<void>;
  removeFromCart: (productId: string) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

const VALID_PAGE_ROUTES: PageRoute[] = [
  'home',
  'explore',
  'nearby-offers',
  'shorts',
  'business-details',
  'cart-checkout',
  'customer-login',
  'customer-register',
  'customer-profile',
  'vendor-login',
  'vendor-register',
  'vendor-dashboard',
  'vendor-claim',
  'vendor-products',
  'vendor-delivery',
  'vendor-orders',
  'vendor-offers',
  'vendor-promotions',
  'vendor-enquiries',
  'vendor-analytics',
  'admin-login',
  'admin-dashboard',
];

function parseLocation(): { route: PageRoute; businessId?: string; adminSection: AdminSection } {
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  const hash = window.location.hash.replace(/^#\/?/, '').replace(/\/+$/, '');

  // Priority 1: Hash routes if explicitly present (ignore OAuth token hashes)
  if (hash && !hash.includes('access_token=')) {
    if (hash === 'admin' || hash.startsWith('admin/')) {
      const sub = hash === 'admin' ? 'overview' : hash.slice('admin/'.length);
      const adminSection = VALID_ADMIN_SECTIONS.includes(sub as AdminSection)
        ? (sub as AdminSection)
        : 'overview';
      return { route: 'admin-dashboard', adminSection };
    }
    if (hash === 'admin-dashboard') {
      return { route: 'admin-dashboard', adminSection: 'overview' };
    }
    if (hash.startsWith('business/')) {
      return {
        route: 'business-details',
        businessId: hash.slice('business/'.length) || '',
        adminSection: 'overview',
      };
    }
    if (VALID_PAGE_ROUTES.includes(hash as PageRoute)) {
      return { route: hash as PageRoute, adminSection: 'overview' };
    }
  }

  // Priority 2: Clean History API pathnames (including /admin and /admin/<section>)
  if (pathname === '/admin-login') {
    return { route: 'admin-login', adminSection: 'overview' };
  }
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    const sub = pathname === '/admin' ? 'overview' : pathname.slice('/admin/'.length);
    if (sub === 'login') {
      return { route: 'admin-login', adminSection: 'overview' };
    }
    const adminSection = VALID_ADMIN_SECTIONS.includes(sub as AdminSection)
      ? (sub as AdminSection)
      : 'overview';
    return { route: 'admin-dashboard', adminSection };
  }
  if (pathname.startsWith('/business/')) {
    return {
      route: 'business-details',
      businessId: pathname.slice('/business/'.length) || '',
      adminSection: 'overview',
    };
  }
  const cleanSegment = pathname.replace(/^\//, '');
  if (cleanSegment && VALID_PAGE_ROUTES.includes(cleanSegment as PageRoute)) {
    return { route: cleanSegment as PageRoute, adminSection: 'overview' };
  }

  return { route: 'home', adminSection: 'overview' };
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialLoc = parseLocation();
  const [route, setRoute] = useState<PageRoute>(initialLoc.route);
  const [adminSection, setAdminSection] = useState<AdminSection>(initialLoc.adminSection);
  const [selectedBusinessId, setSelectedBusinessId] = useState<string>(initialLoc.businessId || '');
  const [scrollToEnquiry, setScrollToEnquiry] = useState(false);
  const [prefillTopic, setPrefillTopic] = useState('');
  const [customerTabIntent, setCustomerTabIntent] = useState<CustomerDashboardTabIntent | null>(null);

  const [filters, setFiltersState] = useState<ExploreFilters>(DEFAULT_FILTERS);
  const [explorePage, setExplorePage] = useState<number>(1);
  const [exploreTotal, setExploreTotal] = useState<number>(0);
  const [exploreTotalPages, setExploreTotalPages] = useState<number>(1);
  const explorePageSize = 24;

  const [categories, setCategories] = useState<ShopCategory[]>([]);
  const [locationOptions, setLocationOptions] = useState<LocationOptions>({
    states: [],
    districts: [],
    cities: [],
    areas: [],
    pinCodes: [],
  });
  const [shops, setShops] = useState<Shop[]>([]);
  const [activeOffers, setActiveOffers] = useState<OfferItem[]>([]);
  const [loadingPublic, setLoadingPublic] = useState(true);
  const [publicError, setPublicError] = useState<string | null>(null);

  const [sessionUser, setSessionUser] = useState<SessionUser | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [favouriteShopIds, setFavouriteShopIds] = useState<string[]>([]);
  const [favoriteOfferIds, setFavoriteOfferIds] = useState<string[]>([]);
  const [authLoading, setAuthLoading] = useState(true);
  const [adminSetupRequired, setAdminSetupRequired] = useState(false);
  const [oauthNotice, setOauthNotice] = useState<string | null>(null);
  const [resetPasswordIntent, setResetPasswordIntent] = useState<{ email: string; token: string } | null>(null);

  const [customerLocation, setCustomerLocation] = useState<CustomerLocationState>(() => loadSavedLocation());
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [locationDetecting, setLocationDetecting] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  const [cartItems, setCartItems] = useState<CartItem[]>(() => loadGuestCart());
  const [cartLoading, setCartLoading] = useState(false);

  const latestFiltersRef = useRef<ExploreFilters>(filters);
  latestFiltersRef.current = filters;
  const latestPageRef = useRef<number>(explorePage);
  latestPageRef.current = explorePage;
  const publicReqSeqRef = useRef(0);

  const setFilters: React.Dispatch<React.SetStateAction<ExploreFilters>> = useCallback((action) => {
    setExplorePage(1);
    setFiltersState(action);
  }, []);

  const refreshAuth = useCallback(async () => {
    setAuthLoading(true);
    try {
      const res = await api.getSession();
      setSessionUser(res.user || null);
      setUserProfile(res.profile || null);
      setFavouriteShopIds(res.favorites || []);
      setAdminSetupRequired(Boolean(res.adminSetupRequired));
      if (res.user?.role === 'customer') {
        const favOffers = await api.listFavoriteOffers().catch(() => ({ offerIds: [] as string[] }));
        setFavoriteOfferIds(favOffers.offerIds || []);
      } else {
        setFavoriteOfferIds([]);
      }
    } catch {
      setSessionUser(null);
      setUserProfile(null);
      setFavouriteShopIds([]);
      setFavoriteOfferIds([]);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const refreshPublicData = useCallback(
    async (overrideFilters?: ExploreFilters, overridePage?: number) => {
      const activeFilters = overrideFilters ?? latestFiltersRef.current;
      const targetPage = overridePage ?? latestPageRef.current;
      const reqId = ++publicReqSeqRef.current;
      setLoadingPublic(true);
      setPublicError(null);
      try {
        const [catsRes, locsRes, shopsRes, offersRes] = await Promise.all([
          api.getCategories(),
          api.getLocationOptions(),
          api.searchShops({ ...activeFilters, page: targetPage, pageSize: explorePageSize }),
          api.getActiveOffers(),
        ]);
        if (reqId !== publicReqSeqRef.current) return;
        setCategories(catsRes.categories);
        setLocationOptions(locsRes);
        setShops(shopsRes.shops);
        setExploreTotal(shopsRes.total ?? shopsRes.shops.length);
        setExploreTotalPages(shopsRes.totalPages ?? 1);
        setActiveOffers(offersRes.offers);
      } catch (err: any) {
        if (reqId !== publicReqSeqRef.current) return;
        setPublicError(err?.message || 'Unable to reach NearNest database');
      } finally {
        if (reqId === publicReqSeqRef.current) {
          setLoadingPublic(false);
        }
      }
    },
    [explorePageSize]
  );

  const persistLocation = useCallback((next: CustomerLocationState) => {
    setCustomerLocation(next);
    try {
      window.localStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const requestBrowserLocation = useCallback(async (): Promise<boolean> => {
    setLocationError(null);
    if (!navigator.geolocation) {
      setLocationError('Geolocation is not supported in this browser. Please enter your city or PIN manually.');
      return false;
    }
    setLocationDetecting(true);
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const next: CustomerLocationState = {
            city: customerLocation.city || '',
            area: customerLocation.area || '',
            pinCode: customerLocation.pinCode || '',
            state: customerLocation.state || '',
            latitude: Number(pos.coords.latitude.toFixed(6)),
            longitude: Number(pos.coords.longitude.toFixed(6)),
            label: `GPS (${pos.coords.latitude.toFixed(3)}, ${pos.coords.longitude.toFixed(3)})`,
            source: 'gps',
          };
          persistLocation(next);
          setLocationDetecting(false);
          resolve(true);
        },
        (err) => {
          setLocationDetecting(false);
          setLocationError(
            err.message || 'Location permission was declined. You can enter your city, area, or PIN manually.'
          );
          resolve(false);
        },
        { enableHighAccuracy: true, timeout: 10000 }
      );
    });
  }, [customerLocation.area, customerLocation.city, customerLocation.pinCode, customerLocation.state, persistLocation]);

  const setManualLocation = useCallback(
    (loc: { city?: string; area?: string; pinCode?: string; state?: string }) => {
      const city = (loc.city || '').trim();
      const area = (loc.area || '').trim();
      const pinCode = (loc.pinCode || '').trim();
      const state = (loc.state || '').trim();
      const label = [area, city, pinCode].filter(Boolean).join(', ') || 'Manual location';
      persistLocation({
        city,
        area,
        pinCode,
        state,
        latitude: null,
        longitude: null,
        label,
        source: 'manual',
      });
    },
    [persistLocation]
  );

  const clearCustomerLocation = useCallback(() => {
    persistLocation(DEFAULT_CUSTOMER_LOCATION);
  }, [persistLocation]);

  const reloadCart = useCallback(async () => {
    if (sessionUser?.role === 'customer') {
      setCartLoading(true);
      try {
        // Merge any guest cart items first
        const guestItems = loadGuestCart();
        if (guestItems.length > 0) {
          for (const g of guestItems) {
            await api.addToCart(g.productId, g.quantity).catch(() => {});
          }
          try {
            window.localStorage.removeItem(GUEST_CART_STORAGE_KEY);
          } catch {
            // ignore
          }
        }
        const res = await api.getCustomerCart();
        setCartItems(res.items);
      } catch {
        // ignore
      } finally {
        setCartLoading(false);
      }
    } else if (!sessionUser) {
      setCartItems(loadGuestCart());
    } else {
      setCartItems([]);
    }
  }, [sessionUser]);

  const oauthHandledRef = useRef(false);
  useEffect(() => {
    const runBootAuth = async () => {
      try {
        const searchParams = new URLSearchParams(window.location.search);
        const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
        const oauthProvider = searchParams.get('oauthProvider');
        const oauthCode = searchParams.get('code');
        const stateRaw = searchParams.get('state');
        const resetToken = searchParams.get('resetToken');
        const resetEmail = searchParams.get('email');
        const oauthError = searchParams.get('error') || hashParams.get('error');
        const oauthErrorDesc =
          searchParams.get('error_description') || hashParams.get('error_description');

        if (resetToken && resetEmail) {
          setResetPasswordIntent({ email: resetEmail, token: resetToken });
          setRoute('customer-login');
          updateBrowserRoute('/customer-login', true);
        }

        const storedIntendedRole = readAndClearOAuthIntendedRole();
        let intendedRole: 'customer' | 'vendor' =
          searchParams.get('intendedRole') === 'vendor'
            ? 'vendor'
            : storedIntendedRole === 'vendor'
            ? 'vendor'
            : 'customer';
        if (stateRaw) {
          try {
            const decoded = JSON.parse(atob(stateRaw.replace(/-/g, '+').replace(/_/g, '/')));
            if (decoded?.intendedRole === 'vendor') intendedRole = 'vendor';
          } catch {
            // ignore malformed state
          }
        }

        if (oauthError) {
          const isCancelled = oauthError === 'access_denied';
          setOauthNotice(
            isCancelled
              ? 'Google sign-in was cancelled. You can try again or sign in with your email and password.'
              : decodeURIComponent(String(oauthErrorDesc || 'Google sign-in could not be completed.'))
          );
          const loginRoute: PageRoute = intendedRole === 'vendor' ? 'vendor-login' : 'customer-login';
          updateBrowserRoute(`/${loginRoute}`, true);
          setRoute(loginRoute);
          await refreshAuth();
          return;
        }

        let supaAccessToken = hashParams.get('access_token');
        const isSupabaseCallback =
          Boolean(supaAccessToken) ||
          (Boolean(oauthCode) && (oauthProvider === 'supabase' || Boolean(storedIntendedRole)));
        const isDirectGoogleCallback = Boolean(oauthCode) && oauthProvider === 'google';

        if (isSupabaseCallback || isDirectGoogleCallback) {
          if (oauthHandledRef.current) {
            await refreshAuth();
            return;
          }
          oauthHandledRef.current = true;
          try {
            if (!supaAccessToken && isSupabaseCallback && oauthCode) {
              let client = getPublicSupabaseClient();
              if (!client) {
                const cfg = await api.getGoogleOAuthUrl(intendedRole).catch(() => null);
                if (cfg?.supabaseUrl && cfg?.supabaseAnonKey) {
                  client = getPublicSupabaseClient({
                    url: cfg.supabaseUrl,
                    anonKey: cfg.supabaseAnonKey,
                  });
                }
              }
              if (client) {
                const { data, error } = await client.auth.exchangeCodeForSession(oauthCode);
                if (error) {
                  const fallback = await client.auth.getSession().catch(() => ({ data: { session: null } }));
                  supaAccessToken = fallback.data.session?.access_token || null;
                  if (!supaAccessToken) throw error;
                } else {
                  supaAccessToken = data.session?.access_token || null;
                }
              }
              if (!supaAccessToken) {
                throw new Error('Could not complete Google verification. Please try signing in again.');
              }
            }

            const redirectUri = `${window.location.origin}/?oauthProvider=google`;
            const exchanged = await api.exchangeGoogleOAuth({
              code: isDirectGoogleCallback ? oauthCode || undefined : undefined,
              supabaseAccessToken: supaAccessToken || undefined,
              redirectUri,
              intendedRole,
            });
            setAuthToken(exchanged.token);
            setSessionUser(exchanged.user);
            setUserProfile(exchanged.profile);
            setFavouriteShopIds(exchanged.favorites || []);
            if (exchanged.user.role === 'customer') {
              const favOffers = await api
                .listFavoriteOffers()
                .catch(() => ({ offerIds: [] as string[] }));
              setFavoriteOfferIds(favOffers.offerIds || []);
            }
            const nextRoute: PageRoute =
              exchanged.user.role === 'vendor'
                ? 'vendor-dashboard'
                : exchanged.user.role === 'admin'
                ? 'admin-dashboard'
                : 'customer-profile';
            const nextPath =
              nextRoute === 'admin-dashboard' ? '/admin' : `/${nextRoute}`;
            updateBrowserRoute(nextPath, true);
            setRoute(nextRoute);
            setAuthLoading(false);
            return;
          } catch (err: any) {
            setOauthNotice(err?.message || 'Google sign-in could not be completed.');
            const loginRoute: PageRoute = intendedRole === 'vendor' ? 'vendor-login' : 'customer-login';
            updateBrowserRoute(`/${loginRoute}`, true);
            setRoute(loginRoute);
          }
        }
      } catch {
        // ignore URL parse error
      }
      await refreshAuth();
    };
    runBootAuth();
  }, [refreshAuth]);

  useEffect(() => {
    if (!authLoading) {
      reloadCart();
    }
  }, [authLoading, sessionUser, reloadCart]);

  const initialLoadRef = useRef(true);
  useEffect(() => {
    if (initialLoadRef.current) {
      initialLoadRef.current = false;
      refreshPublicData(filters, explorePage);
      return;
    }
    const timer = window.setTimeout(() => {
      refreshPublicData(filters, explorePage);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [filters, explorePage, refreshPublicData]);

  useEffect(() => {
    const syncFromLocation = () => {
      const parsed = parseLocation();
      setRoute(parsed.route);
      setAdminSection(parsed.adminSection);
      if (parsed.businessId !== undefined) {
        setSelectedBusinessId(parsed.businessId);
      }
    };
    window.addEventListener('popstate', syncFromLocation);
    window.addEventListener('hashchange', syncFromLocation);
    return () => {
      window.removeEventListener('popstate', syncFromLocation);
      window.removeEventListener('hashchange', syncFromLocation);
    };
  }, []);

  const navigate = useCallback(
    (nextRoute: PageRoute, options?: NavigateOptions) => {
      if (options?.businessId !== undefined) {
        setSelectedBusinessId(options.businessId);
      }
      if (options?.filters) {
        setFilters((prev) => ({ ...prev, ...options.filters }));
      }
      if (options?.adminSection) {
        setAdminSection(options.adminSection);
      }
      if (options?.customerTab) {
        setCustomerTabIntent(options.customerTab);
      }
      setScrollToEnquiry(Boolean(options?.scrollToEnquiry));
      setPrefillTopic(options?.prefillTopic || '');

      const targetId = options?.businessId ?? selectedBusinessId;
      const targetAdminSection =
        nextRoute === 'admin-dashboard'
          ? options?.adminSection || (route === 'admin-dashboard' ? adminSection : 'overview')
          : adminSection;

      let nextPath = '/';
      if (nextRoute === 'home') {
        nextPath = '/';
      } else if (nextRoute === 'admin-dashboard') {
        nextPath = adminPathForSection(targetAdminSection);
      } else if (nextRoute === 'admin-login') {
        nextPath = '/admin-login';
      } else if (nextRoute === 'business-details') {
        nextPath = `/business/${targetId}`;
      } else {
        nextPath = `/${nextRoute}`;
      }

      updateBrowserRoute(nextPath, false);
      if (nextRoute === 'admin-dashboard') {
        setAdminSection(targetAdminSection);
      }
      setRoute(nextRoute);
      if (!options?.scrollToEnquiry) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [adminSection, route, selectedBusinessId, setFilters]
  );

  const navigateAdmin = useCallback((section: AdminSection) => {
    setAdminSection(section);
    setRoute('admin-dashboard');
    const nextPath = adminPathForSection(section);
    updateBrowserRoute(nextPath, false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const clearScrollIntent = () => {
    setScrollToEnquiry(false);
    setPrefillTopic('');
  };

  const clearCustomerTabIntent = useCallback(() => {
    setCustomerTabIntent(null);
  }, []);

  const resetFilters = () => {
    setExplorePage(1);
    setFiltersState(DEFAULT_FILTERS);
  };

  const isFavourite = (shopId: string) => favouriteShopIds.includes(shopId);

  const toggleFavourite = async (shopId: string) => {
    if (!sessionUser || sessionUser.role !== 'customer') {
      navigate('customer-login');
      return;
    }
    const res = await api.toggleFavorite(shopId);
    setFavouriteShopIds(res.favorites);
  };

  const isOfferSaved = (offerId: string) => favoriteOfferIds.includes(offerId);

  const toggleFavoriteOffer = async (offerId: string) => {
    if (!sessionUser || sessionUser.role !== 'customer') {
      navigate('customer-login');
      return;
    }
    const res = await api.toggleFavoriteOffer(offerId);
    setFavoriteOfferIds(res.offerIds || []);
  };

  const applyForVendorAccess = async (): Promise<UserProfile> => {
    const res = await api.applyForVendorAccess();
    setUserProfile(res.profile);
    setSessionUser(res.user);
    setFavoriteOfferIds([]);
    return res.profile;
  };

  const loginCustomer = async (email: string, password: string) => {
    const res = await api.loginUser({ email, password, expectedRole: 'customer' });
    setAuthToken(res.token);
    setSessionUser(res.user);
    setUserProfile(res.profile);
    setFavouriteShopIds(res.favorites);
  };

  const registerCustomer = async (data: {
    name: string;
    email: string;
    password: string;
    phone?: string;
    state?: string;
    district?: string;
    city?: string;
    area?: string;
    pinCode?: string;
    notifyOffers: boolean;
  }) => {
    const res = await api.registerUser({ ...data, role: 'customer' });
    setAuthToken(res.token);
    setSessionUser(res.user);
    setUserProfile(res.profile);
    setFavouriteShopIds(res.favorites);
  };

  const updateCustomerProfile = async (data: {
    name: string;
    phone?: string;
    state?: string;
    district?: string;
    city?: string;
    area?: string;
    pinCode?: string;
  }) => {
    const res = await api.updateCustomerProfile(data);
    setUserProfile(res.profile);
    setSessionUser((prev) => (prev ? { ...prev, name: res.profile.name } : prev));
  };

  const logout = async () => {
    const prevRole = sessionUser?.role;
    await Promise.all([
      api.logout().catch(() => {}),
      getPublicSupabaseClient()?.auth.signOut({ scope: 'local' }).catch(() => {}) ?? Promise.resolve(),
    ]);
    setAuthToken(null);
    setSessionUser(null);
    setUserProfile(null);
    setFavouriteShopIds([]);
    setFavoriteOfferIds([]);
    if (prevRole === 'admin') {
      navigate('admin-login');
    } else if (prevRole === 'vendor') {
      navigate('vendor-login');
    } else {
      navigate('home');
    }
  };

  const loginVendor = async (email: string, password: string) => {
    const res = await api.loginUser({ email, password, expectedRole: 'vendor' });
    setAuthToken(res.token);
    setSessionUser(res.user);
    setUserProfile(res.profile);
    setFavouriteShopIds(res.favorites);
  };

  const registerShopOwner = async (payload: ShopFormPayload) => {
    const res = await api.registerShop(payload);
    if (res.token && res.user) {
      setAuthToken(res.token);
      setSessionUser(res.user);
    }
    await refreshAuth();
    return { shop: res.shop, approvalResult: res.approvalResult, message: res.message };
  };

  const bootstrapAdmin = async (payload: { name: string; email: string; password: string }) => {
    const res = await api.bootstrapAdmin(payload);
    setAuthToken(res.token);
    setSessionUser(res.user);
    setUserProfile(res.profile);
    setAdminSetupRequired(false);
  };

  const loginAdmin = async (email: string, password: string) => {
    const res = await api.loginAdmin({ email, password });
    setAuthToken(res.token);
    setSessionUser(res.user);
    setUserProfile(res.profile);
  };

  const submitEnquiry = async (payload: {
    shopId: string;
    customerName: string;
    customerContact: string;
    topic: string;
    message: string;
    productId?: string | null;
    productName?: string;
  }) => {
    const res = await api.submitEnquiry(payload);
    return res.enquiry;
  };

  const addToCart: AppContextValue['addToCart'] = async (item, quantity = 1) => {
    if (sessionUser?.role === 'customer') {
      const existing = cartItems.find((c) => c.productId === item.productId);
      const nextQty = (existing ? existing.quantity : 0) + quantity;
      const res = await api.addToCart(item.productId, nextQty);
      setCartItems(res.items);
      return;
    }
    if (sessionUser) {
      throw new Error('Please sign in with a customer account to add items to cart.');
    }
    const existing = cartItems.find((c) => c.productId === item.productId);
    const nextQty = (existing ? existing.quantity : 0) + quantity;
    if (item.availableStock <= 0) {
      throw new Error(`"${item.productName}" is out of stock`);
    }
    if (nextQty > item.availableStock) {
      throw new Error(`Only ${item.availableStock} unit(s) available for "${item.productName}"`);
    }
    const nextItem: CartItem = {
      id: existing?.id || `guest-${item.productId}`,
      userId: 'guest',
      shopId: item.shopId,
      shopName: item.shopName,
      productId: item.productId,
      productName: item.productName,
      brand: item.brand || '',
      unit: item.unit || '',
      imageUrl: item.imageUrl || '',
      unitPrice: item.unitPrice,
      priceDisplay: item.priceDisplay,
      quantity: nextQty,
      availableStock: item.availableStock,
      deliveryEnabled: item.deliveryEnabled ?? true,
      pickupEnabled: item.pickupEnabled ?? true,
      deliveryAvailable: item.deliveryAvailable ?? true,
      deliveryFee: item.deliveryFee ?? 0,
      minOrderAmount: item.minOrderAmount ?? 0,
      prepTimeMinutes: item.prepTimeMinutes ?? 30,
      deliveryRadiusKm: item.deliveryRadiusKm ?? 5,
      shopCity: item.shopCity || '',
      shopArea: item.shopArea || '',
      shopPinCode: item.shopPinCode || '',
      shopLatitude: item.shopLatitude ?? null,
      shopLongitude: item.shopLongitude ?? null,
      pickupInstructions: item.pickupInstructions || '',
      updatedAt: new Date().toISOString(),
    };
    const updated = existing
      ? cartItems.map((c) => (c.productId === item.productId ? nextItem : c))
      : [nextItem, ...cartItems];
    try {
      window.localStorage.setItem(GUEST_CART_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // ignore
    }
    setCartItems(updated);
  };

  const updateCartQty = async (productId: string, quantity: number) => {
    if (sessionUser?.role === 'customer') {
      const res = await api.updateCartQuantity(productId, quantity);
      setCartItems(res.items);
      return;
    }
    const existing = cartItems.find((c) => c.productId === productId);
    if (existing && quantity > 0 && quantity > existing.availableStock) {
      throw new Error(`Only ${existing.availableStock} unit(s) available`);
    }
    const updated =
      quantity <= 0
        ? cartItems.filter((c) => c.productId !== productId)
        : cartItems.map((c) => (c.productId === productId ? { ...c, quantity } : c));
    try {
      window.localStorage.setItem(GUEST_CART_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // ignore
    }
    setCartItems(updated);
  };

  const removeFromCart = async (productId: string) => {
    if (sessionUser?.role === 'customer') {
      const res = await api.removeFromCart(productId);
      setCartItems(res.items);
      return;
    }
    setCartItems((prev) => {
      const updated = prev.filter((c) => c.productId !== productId);
      try {
        window.localStorage.setItem(GUEST_CART_STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });
  };

  const cartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <AppContext.Provider
      value={{
        route,
        adminSection,
        selectedBusinessId,
        scrollToEnquiry,
        prefillTopic,
        customerTabIntent,
        clearCustomerTabIntent,
        clearScrollIntent,
        navigate,
        navigateAdmin,
        filters,
        setFilters,
        resetFilters,
        explorePagination: {
          page: explorePage,
          pageSize: explorePageSize,
          total: exploreTotal,
          totalPages: exploreTotalPages,
        },
        setExplorePage,
        categories,
        locationOptions,
        shops,
        activeOffers,
        loadingPublic,
        publicError,
        refreshPublicData,
        sessionUser,
        userProfile,
        favouriteShopIds,
        favoriteOfferIds,
        authLoading,
        adminSetupRequired,
        oauthNotice,
        clearOauthNotice: () => setOauthNotice(null),
        resetPasswordIntent,
        clearResetPasswordIntent: () => setResetPasswordIntent(null),
        refreshAuth,
        isFavourite,
        toggleFavourite,
        isOfferSaved,
        toggleFavoriteOffer,
        applyForVendorAccess,
        loginCustomer,
        registerCustomer,
        updateCustomerProfile,
        logout,
        loginVendor,
        registerShopOwner,
        bootstrapAdmin,
        loginAdmin,
        submitEnquiry,
        customerLocation,
        locationModalOpen,
        setLocationModalOpen,
        locationDetecting,
        locationError,
        requestBrowserLocation,
        setManualLocation,
        clearCustomerLocation,
        cartItems,
        cartCount,
        cartLoading,
        reloadCart,
        addToCart,
        updateCartQty,
        removeFromCart,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
