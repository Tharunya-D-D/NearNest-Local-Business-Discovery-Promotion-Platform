import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Response } from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import {
  clearSessionCookie,
  extractBearerOrCookieToken,
  setSessionCookie,
  verifyCsrfIfCookieAuth,
  type AuthedRequest,
} from './server/auth.ts';
import { db, type OsmSelectableItemInput } from './server/db.ts';
import {
  buildDirectoryInsights,
  buildFollowedFeed,
  buildOtherCategorySummary,
  buildVendorChartSeries,
} from './server/directoryHelpers.ts';
import { realtimeHub } from './server/realtime.ts';
import type {
  DataQualityIssueType,
  DeliveryMode,
  DuplicateKind,
  EnquiryStatus,
  FulfillmentType,
  GeocodeCandidate,
  LocationVerificationFilter,
  OrderPaymentMethod,
  OrderStatus,
  OwnershipStatus,
  PromotionalMediaType,
  PromotionalPostType,
  ReportStatus,
  ReviewStatus,
  ShopDeliverySettings,
  ShopInput,
  ShopRecord,
  ShopStatus,
  UserEventType,
} from './server/types.ts';

const analyticsDedupMap = new Map<string, number>();
const analyticsRateMap = new Map<string, { count: number; resetAt: number }>();

function shouldRecordAnalyticsEvent(req: AuthedRequest, eventType: string, targetId: string): boolean {
  const now = Date.now();
  const actorKey =
    req.sessionUser?.id ||
    `${(req.ip || req.socket?.remoteAddress || 'anon').slice(0, 64)}:${String(req.headers['user-agent'] || '').slice(0, 40)}`;
  const rate = analyticsRateMap.get(actorKey);
  if (!rate || now >= rate.resetAt) {
    analyticsRateMap.set(actorKey, { count: 1, resetAt: now + 60_000 });
  } else {
    if (rate.count >= 60) return false;
    rate.count += 1;
  }
  const dedupKey = `${actorKey}:${eventType}:${targetId}`;
  const prevTs = analyticsDedupMap.get(dedupKey);
  if (prevTs && now - prevTs < 60_000) {
    return false;
  }
  analyticsDedupMap.set(dedupKey, now);
  if (analyticsDedupMap.size > 10_000) {
    for (const [k, ts] of analyticsDedupMap.entries()) {
      if (now - ts >= 60_000) analyticsDedupMap.delete(k);
    }
  }
  return true;
}

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const ALLOWED_MEDIA_MIME_EXT: Record<string, { ext: string; mediaType: PromotionalMediaType }> = {
  'image/jpeg': { ext: '.jpg', mediaType: 'image' },
  'image/png': { ext: '.png', mediaType: 'image' },
  'image/webp': { ext: '.webp', mediaType: 'image' },
  'image/gif': { ext: '.gif', mediaType: 'image' },
  'video/mp4': { ext: '.mp4', mediaType: 'video' },
  'video/webm': { ext: '.webm', mediaType: 'video' },
  'video/quicktime': { ext: '.mov', mediaType: 'video' },
};

function isValidMediaMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (!buffer || buffer.length < 8) return false;
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (mimeType === 'image/gif') {
    return buffer.subarray(0, 4).toString('ascii') === 'GIF8';
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mimeType === 'video/webm') {
    return buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
  }
  if (mimeType === 'video/mp4' || mimeType === 'video/quicktime') {
    const box = buffer.subarray(4, 8).toString('ascii');
    return box === 'ftyp' || box === 'moov' || box === 'wide' || box === 'free' || box === 'mdat';
  }
  return false;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_EXT[file.mimetype]) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, PNG, WebP, or GIF images up to 5MB are allowed'));
    }
  },
});

const mediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MEDIA_MIME_EXT[file.mimetype]) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, PNG, WebP, GIF images or MP4, WebM, MOV videos up to 25MB are allowed'));
    }
  },
});

const geojsonUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const lower = (file.originalname || '').toLowerCase();
    const allowedMime = [
      'application/json',
      'application/geo+json',
      'text/plain',
      'application/octet-stream',
    ];
    if (lower.endsWith('.geojson') || lower.endsWith('.json') || allowedMime.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only .geojson or .json files up to 10MB are allowed'));
    }
  },
});

function requireVerifiedActiveVendorShop(
  shop: ShopRecord | null,
  userId: string,
  actionLabel: string
): { ok: true } | { ok: false; status: number; error: string } {
  if (!shop) {
    return { ok: false, status: 404, error: 'Shop not found' };
  }
  if (shop.ownerId !== userId) {
    return { ok: false, status: 403, error: `Forbidden: You can only ${actionLabel} for your own shop` };
  }
  if (shop.ownershipStatus !== 'Verified') {
    return {
      ok: false,
      status: 403,
      error: `Ownership verification is required before managing this listing (current ownership status: ${shop.ownershipStatus}).`,
    };
  }
  if (shop.status !== 'active') {
    return {
      ok: false,
      status: 403,
      error: `Vendors can only ${actionLabel} for approved active businesses (current status: ${shop.status}).`,
    };
  }
  return { ok: true };
}

function validateShopPayload(
  body: any,
  allowPartial = false
): { valid: true; data: ShopInput } | { valid: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { valid: false, error: 'Invalid request payload' };
  }
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const categoryId = typeof body.categoryId === 'string' ? body.categoryId.trim() : '';
  const ownerName = typeof body.ownerName === 'string' ? body.ownerName.trim() : '';
  const mobileNumber = typeof body.mobileNumber === 'string' ? body.mobileNumber.trim() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const openingTime = typeof body.openingTime === 'string' ? body.openingTime.trim() : '';
  const closingTime = typeof body.closingTime === 'string' ? body.closingTime.trim() : '';
  const rawOpeningHours = typeof body.openingHours === 'string' ? body.openingHours.trim() : '';
  const openingHours =
    rawOpeningHours ||
    (openingTime && closingTime ? `${openingTime} - ${closingTime}` : '');
  const loc = body.location && typeof body.location === 'object' ? body.location : {};

  if (name.length < 2 || name.length > 140) {
    return { valid: false, error: 'Shop name must be between 2 and 140 characters' };
  }
  if (!allowPartial && !categoryId) {
    return { valid: false, error: 'Please select a business category' };
  }

  if (!allowPartial) {
    if (ownerName.length < 2 || ownerName.length > 100) {
      return { valid: false, error: 'Owner or contact name is required' };
    }
    if (mobileNumber.length < 6 || mobileNumber.length > 30) {
      return { valid: false, error: 'Valid mobile number is required' };
    }
    if (description.length > 2000) {
      return { valid: false, error: 'Shop description must be under 2000 characters' };
    }
    if (openingHours.length < 2 || openingHours.length > 160) {
      return { valid: false, error: 'Opening and closing hours are required' };
    }
  } else {
    if (ownerName.length > 100) {
      return { valid: false, error: 'Owner or contact name must be under 100 characters' };
    }
    if (mobileNumber.length > 30) {
      return { valid: false, error: 'Phone number must be under 30 characters' };
    }
    if (description.length > 2000) {
      return { valid: false, error: 'Description must be under 2000 characters' };
    }
    if (openingHours.length > 160) {
      return { valid: false, error: 'Opening hours must be under 160 characters' };
    }
  }

  const addressLine = typeof loc?.addressLine === 'string' ? loc.addressLine.trim() : '';
  const state = typeof loc?.state === 'string' ? loc.state.trim() : '';
  const district = typeof loc?.district === 'string' ? loc.district.trim() : '';
  const city = typeof loc?.city === 'string' ? loc.city.trim() : '';
  const area = typeof loc?.area === 'string' ? loc.area.trim() : '';
  const pinCode = typeof loc?.pinCode === 'string' ? loc.pinCode.trim() : '';

  if (!allowPartial && (!addressLine || !city || !pinCode)) {
    return {
      valid: false,
      error: 'Complete street address, city, and PIN code are required',
    };
  }
  if (pinCode && !/^[a-zA-Z0-9\-\s]{3,12}$/.test(pinCode)) {
    return { valid: false, error: 'Please enter a valid PIN / postal code' };
  }

  let latitude: number | null = null;
  let longitude: number | null = null;
  if (loc?.latitude !== undefined && loc?.latitude !== null && String(loc.latitude).trim() !== '') {
    const n = Number(loc.latitude);
    if (Number.isNaN(n) || n < -90 || n > 90) {
      return { valid: false, error: 'Latitude must be between -90 and 90' };
    }
    latitude = n;
  }
  if (loc?.longitude !== undefined && loc?.longitude !== null && String(loc.longitude).trim() !== '') {
    const n = Number(loc.longitude);
    if (Number.isNaN(n) || n < -180 || n > 180) {
      return { valid: false, error: 'Longitude must be between -180 and 180' };
    }
    longitude = n;
  }

  const rawDs = body.deliverySettings && typeof body.deliverySettings === 'object' ? body.deliverySettings : null;
  let deliverySettings: Partial<ShopDeliverySettings> | undefined = undefined;
  if (rawDs) {
    const allowedModes: DeliveryMode[] = ['vendor_delivery', 'shop_pickup', 'both'];
    deliverySettings = {
      deliveryEnabled: rawDs.deliveryEnabled !== undefined ? Boolean(rawDs.deliveryEnabled) : undefined,
      pickupEnabled: rawDs.pickupEnabled !== undefined ? Boolean(rawDs.pickupEnabled) : undefined,
      deliveryAvailable: rawDs.deliveryAvailable !== undefined ? Boolean(rawDs.deliveryAvailable) : undefined,
      deliveryRadiusKm:
        rawDs.deliveryRadiusKm !== undefined && Number.isFinite(Number(rawDs.deliveryRadiusKm))
          ? Math.max(0.5, Number(rawDs.deliveryRadiusKm))
          : undefined,
      deliveryFee:
        rawDs.deliveryFee !== undefined && Number.isFinite(Number(rawDs.deliveryFee))
          ? Math.max(0, Number(rawDs.deliveryFee))
          : undefined,
      minOrderAmount:
        rawDs.minOrderAmount !== undefined && Number.isFinite(Number(rawDs.minOrderAmount))
          ? Math.max(0, Number(rawDs.minOrderAmount))
          : undefined,
      prepTimeMinutes:
        rawDs.prepTimeMinutes !== undefined && Number.isFinite(Number(rawDs.prepTimeMinutes))
          ? Math.max(5, Math.round(Number(rawDs.prepTimeMinutes)))
          : undefined,
      pickupInstructions:
        typeof rawDs.pickupInstructions === 'string' ? rawDs.pickupInstructions.trim().slice(0, 400) : undefined,
      deliveryMode: allowedModes.includes(rawDs.deliveryMode) ? (rawDs.deliveryMode as DeliveryMode) : undefined,
    };
  }

  const allowedStatuses: ShopStatus[] = ['active', 'inactive', 'pending', 'rejected', 'suspended'];
  const status = allowedStatuses.includes(body.status) ? (body.status as ShopStatus) : undefined;

  return {
    valid: true,
    data: {
      name,
      categoryId,
      ownerName,
      ownerEmail: typeof body.ownerEmail === 'string' ? body.ownerEmail.trim() : '',
      mobileNumber,
      email: typeof body.email === 'string' ? body.email.trim() : '',
      website: typeof body.website === 'string' ? body.website.trim() : '',
      description,
      shortDescription: typeof body.shortDescription === 'string' ? body.shortDescription.trim() : '',
      openingHours,
      openingTime,
      closingTime,
      gstNumber: typeof body.gstNumber === 'string' ? body.gstNumber.trim() : '',
      logoUrl: typeof body.logoUrl === 'string' ? body.logoUrl.trim() : '',
      deliverySettings,
      isOpenNow: body.isOpenNow !== undefined ? Boolean(body.isOpenNow) : true,
      status,
      featured: body.featured !== undefined ? Boolean(body.featured) : false,
      location: {
        addressLine,
        state,
        district,
        city,
        area,
        pinCode,
        latitude,
        longitude,
        googleMapsUrl: typeof loc?.googleMapsUrl === 'string' ? loc.googleMapsUrl.trim() : '',
      },
      images: Array.isArray(body.images) ? body.images : undefined,
      products: Array.isArray(body.products) ? body.products : undefined,
    },
  };
}

async function attachSession(req: AuthedRequest, _res: Response, next: NextFunction): Promise<void> {
  try {
    const rawToken = extractBearerOrCookieToken(req);
    if (rawToken) {
      const sessionUser = await db.verifyAccessToken(rawToken);
      if (sessionUser) {
        req.sessionUser = sessionUser;
      }
    }
  } catch {
    // Do not block public routes on malformed or expired token
  }
  next();
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.sessionUser) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.sessionUser) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  if (req.sessionUser.role !== 'admin') {
    res.status(403).json({ error: 'Forbidden: Administrator role required' });
    return;
  }
  next();
}

function requireVendor(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.sessionUser) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  if (req.sessionUser.role !== 'vendor') {
    res.status(403).json({ error: 'Forbidden: Vendor account required' });
    return;
  }
  next();
}

function requireCustomer(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.sessionUser) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  if (req.sessionUser.role !== 'customer') {
    res.status(403).json({ error: 'Forbidden: Customer account required' });
    return;
  }
  next();
}

function requireVendorOrAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.sessionUser) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  if (req.sessionUser.role !== 'vendor' && req.sessionUser.role !== 'admin') {
    res.status(403).json({ error: 'Forbidden: Vendor or administrator role required' });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  const extraAllowedOrigins = new Set(
    String(process.env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean)
  );
  app.use('/api', (req, res, next) => {
    const origin = String(req.headers.origin || '').trim().replace(/\/+$/, '');
    let allowed = false;
    if (origin) {
      if (extraAllowedOrigins.has(origin)) {
        allowed = true;
      } else {
        try {
          const parsed = new URL(origin);
          if (parsed.protocol === 'https:' && parsed.hostname.endsWith('.github.io')) {
            allowed = true;
          }
        } catch {
          allowed = false;
        }
      }
    }
    if (allowed && origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    }
    if (req.method === 'OPTIONS') {
      res.status(allowed ? 204 : 403).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(attachSession);

  // Protect cookie-authenticated state-changing requests
  app.use('/api', (req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      verifyCsrfIfCookieAuth(req, res, next);
      return;
    }
    next();
  });

  // Safe uploaded image serving
  app.get('/uploads/:filename', (req, res) => {
    const filename = path.basename(req.params.filename || '');
    if (!filename || !/^[a-zA-Z0-9._-]+$/.test(filename)) {
      res.status(400).json({ error: 'Invalid filename' });
      return;
    }
    const resolvedPath = path.resolve(UPLOADS_DIR, filename);
    if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    if (!fs.existsSync(resolvedPath)) {
      res.status(404).json({ error: 'File not found' });
      return;
    }
    res.sendFile(resolvedPath);
  });

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, realtimeClients: realtimeHub.getConnectionCount() });
  });

  // Real-time Server-Sent Events stream (authenticated via cookie or Authorization header)
  app.get('/api/events/stream', requireAuth, (req: AuthedRequest, res) => {
    const user = req.sessionUser!;
    const unsubscribe = realtimeHub.subscribe({
      userId: user.id,
      role: user.role,
      res,
    });
    req.on('close', unsubscribe);
    res.on('close', unsubscribe);
  });

  // ---------------- AUTH & FIRST-ADMIN BOOTSTRAP ----------------

  app.get('/api/auth/me', async (req: AuthedRequest, res) => {
    try {
      const adminCount = await db.countAdmins();
      const adminSetupRequired = adminCount === 0;

      if (!req.sessionUser) {
        res.json({ user: null, profile: null, favorites: [], adminSetupRequired });
        return;
      }

      const profile = await db.getUserById(req.sessionUser.id);
      const favorites =
        req.sessionUser.role === 'customer' ? await db.listFavorites(req.sessionUser.id) : [];

      res.json({
        user: req.sessionUser,
        profile,
        favorites,
        adminSetupRequired,
      });
    } catch {
      res.status(500).json({ error: 'Failed to check session status' });
    }
  });

  app.post('/api/admin/bootstrap', async (req: AuthedRequest, res) => {
    try {
      const existingAdmins = await db.countAdmins();
      if (existingAdmins > 0) {
        res.status(403).json({ error: 'Initial administrator has already been configured. Please sign in.' });
        return;
      }

      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : 'Platform Admin';
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!email || !email.includes('@')) {
        res.status(400).json({ error: 'A valid administrator email address is required' });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({ error: 'Administrator password must be at least 8 characters' });
        return;
      }

      const result = await db.bootstrapFirstAdmin({
        name: name || 'Platform Admin',
        email,
        password,
      });

      await db.createAuditLog({
        adminId: result.profile.id,
        adminEmail: result.profile.email,
        action: 'BOOTSTRAP_ADMIN',
        targetType: 'profile',
        targetId: result.profile.id,
        summary: `Initialized primary administrator account ${result.profile.email}`,
      });

      setSessionCookie(req, res, result.token);
      res.status(201).json({
        token: result.token,
        user: result.user,
        profile: result.profile,
      });
    } catch (err: any) {
      const msg = err?.message || 'Failed to claim administrator account';
      const status = msg.includes('already') ? 403 : 400;
      res.status(status).json({ error: msg });
    }
  });

  app.post('/api/admin/login', async (req: AuthedRequest, res) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!email || !email.includes('@') || !password) {
        res.status(400).json({ error: 'Administrator email and password are required' });
        return;
      }

      const authResult = await db.authenticateAccount(email, password);
      if (!authResult) {
        res.status(401).json({ error: 'Invalid administrator email or password' });
        return;
      }
      if ('suspended' in authResult) {
        res.status(403).json({ error: 'This administrator account is suspended' });
        return;
      }
      if (authResult.profile.role !== 'admin') {
        await db.revokeAccessToken(authResult.token);
        res.status(403).json({ error: 'Forbidden: Administrator role required' });
        return;
      }

      await db.createAuditLog({
        adminId: authResult.profile.id,
        adminEmail: authResult.profile.email,
        action: 'ADMIN_LOGIN',
        targetType: 'session',
        targetId: authResult.profile.id,
        summary: `Administrator ${authResult.profile.email} signed in`,
      });

      setSessionCookie(req, res, authResult.token);
      res.json({
        token: authResult.token,
        user: {
          id: authResult.profile.id,
          email: authResult.profile.email,
          name: authResult.profile.name,
          role: 'admin',
        },
        profile: authResult.profile,
      });
    } catch {
      res.status(500).json({ error: 'Administrator sign in failed' });
    }
  });

  app.post('/api/auth/register', async (req: AuthedRequest, res) => {
    try {
      if (req.body?.role === 'admin') {
        res.status(403).json({ error: 'Forbidden: Public registration cannot create administrator accounts' });
        return;
      }

      const requestedRole = req.body?.role === 'vendor' ? 'vendor' : 'customer';
      if (req.body?.role && req.body.role !== 'customer' && req.body.role !== 'vendor') {
        res.status(400).json({ error: 'Role must be customer or vendor' });
        return;
      }

      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (name.length < 2) {
        res.status(400).json({ error: 'Full name is required' });
        return;
      }
      if (!email || !email.includes('@')) {
        res.status(400).json({ error: 'Valid email address is required' });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters' });
        return;
      }

      const existing = await db.getUserByEmail(email);
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists' });
        return;
      }

      const { token, profile } = await db.registerAccount({
        name,
        email,
        password,
        role: requestedRole,
        phone: typeof req.body?.phone === 'string' ? req.body.phone : '',
        state: typeof req.body?.state === 'string' ? req.body.state : '',
        district: typeof req.body?.district === 'string' ? req.body.district : '',
        city: typeof req.body?.city === 'string' ? req.body.city : '',
        area: typeof req.body?.area === 'string' ? req.body.area : '',
        pinCode: typeof req.body?.pinCode === 'string' ? req.body.pinCode : '',
        notifyOffers: req.body?.notifyOffers !== undefined ? Boolean(req.body.notifyOffers) : true,
      });

      setSessionCookie(req, res, token);
      res.status(201).json({
        token,
        user: {
          id: profile.id,
          email: profile.email,
          name: profile.name,
          role: profile.role,
        },
        profile,
        favorites: [],
      });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Registration failed. Please try again.' });
    }
  });

  app.post('/api/auth/login', async (req: AuthedRequest, res) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const expectedRole =
        req.body?.expectedRole === 'customer' || req.body?.expectedRole === 'vendor'
          ? req.body.expectedRole
          : null;

      if (!email || !password) {
        res.status(400).json({ error: 'Email and password are required' });
        return;
      }

      const authResult = await db.authenticateAccount(email, password);
      if (!authResult) {
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }
      if ('suspended' in authResult) {
        res.status(403).json({ error: 'This account has been suspended by an administrator' });
        return;
      }

      if (expectedRole && authResult.profile.role !== expectedRole) {
        await db.revokeAccessToken(authResult.token);
        const targetLabel =
          authResult.profile.role === 'admin'
            ? 'Admin Console'
            : authResult.profile.role === 'vendor'
            ? 'Vendor Portal'
            : 'Customer Sign In';
        res.status(403).json({
          error: `This email belongs to a ${authResult.profile.role} account. Please use ${targetLabel}.`,
        });
        return;
      }

      setSessionCookie(req, res, authResult.token);
      const favorites =
        authResult.profile.role === 'customer'
          ? await db.listFavorites(authResult.profile.id)
          : [];

      res.json({
        token: authResult.token,
        user: {
          id: authResult.profile.id,
          email: authResult.profile.email,
          name: authResult.profile.name,
          role: authResult.profile.role,
        },
        profile: authResult.profile,
        favorites,
      });
    } catch {
      res.status(500).json({ error: 'Sign in failed' });
    }
  });

  app.post('/api/auth/logout', async (req: AuthedRequest, res) => {
    try {
      const rawToken = extractBearerOrCookieToken(req);
      if (rawToken) {
        await db.revokeAccessToken(rawToken);
      }
      clearSessionCookie(req, res);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Logout failed' });
    }
  });

  app.post('/api/auth/forgot-password', async (req, res) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      if (!email || !email.includes('@')) {
        res.status(400).json({ error: 'Please enter a valid email address' });
        return;
      }
      const result = await db.createPasswordResetToken(email);
      res.json({
        ok: true,
        message: 'If an active account exists for this email, a verification reset token has been generated (valid for 15 minutes).',
        ...(process.env.NODE_ENV !== 'production' && result.issued && result.resetToken
          ? { devResetToken: result.resetToken, expiresAt: result.expiresAt }
          : {}),
      });
    } catch {
      res.status(500).json({ error: 'Failed to initiate password reset' });
    }
  });

  app.post('/api/auth/reset-password', async (req, res) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      if (!email || !email.includes('@') || !token) {
        res.status(400).json({ error: 'Email and valid reset token are required' });
        return;
      }
      if (newPassword.length < 8) {
        res.status(400).json({ error: 'New password must be at least 8 characters long' });
        return;
      }
      await db.consumePasswordResetToken(email, token, newPassword);
      res.json({ ok: true, message: 'Your password has been updated. You can now sign in.' });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to reset password' });
    }
  });

  const resolveSafeOAuthOrigin = (req: express.Request): string => {
    const rawProtoHeader = String(req.headers['x-forwarded-proto'] || req.protocol || 'http');
    const proto = rawProtoHeader.split(',')[0].trim() || 'http';
    const rawHostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`);
    const host = rawHostHeader.split(',')[0].trim() || `localhost:${PORT}`;
    const fallbackOrigin = `${proto}://${host}`;

    const allowedOrigins = new Set<string>([fallbackOrigin]);
    const appUrl = (process.env.APP_URL || '').trim();
    if (appUrl) {
      try {
        allowedOrigins.add(new URL(appUrl).origin);
      } catch {
        // ignore invalid APP_URL
      }
    }

    const requestedOrigin = typeof req.query.origin === 'string' ? req.query.origin.trim() : '';
    if (requestedOrigin) {
      try {
        const parsed = new URL(requestedOrigin);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          const isSameHost = parsed.host === host;
          const isLocalhost = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
          if (allowedOrigins.has(parsed.origin) || isSameHost || isLocalhost) {
            return parsed.origin;
          }
        }
      } catch {
        // ignore malformed origin query param
      }
    }
    return fallbackOrigin;
  };

  app.get('/api/auth/oauth/google', async (req, res) => {
    try {
      const intendedRole = req.query.intendedRole === 'vendor' ? 'vendor' : 'customer';
      const origin = resolveSafeOAuthOrigin(req);

      const supaConfig = db.getPublicSupabaseAuthConfig();
      if (supaConfig.enabled && supaConfig.url) {
        const redirectTo = `${origin}/?oauthProvider=supabase&intendedRole=${intendedRole}`;
        const authUrl = `${supaConfig.url.replace(/\/$/, '')}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectTo)}&prompt=select_account`;
        res.json({
          configured: true,
          provider: 'supabase',
          supabaseUrl: supaConfig.url,
          supabaseAnonKey: supaConfig.anonKey,
          redirectTo,
          authUrl,
        });
        return;
      }

      const clientId = (process.env.GOOGLE_OAUTH_CLIENT_ID || '').trim();
      if (clientId) {
        const redirectUri = `${origin}/?oauthProvider=google`;
        const state = Buffer.from(JSON.stringify({ intendedRole })).toString('base64url');
        const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
        url.searchParams.set('client_id', clientId);
        url.searchParams.set('redirect_uri', redirectUri);
        url.searchParams.set('response_type', 'code');
        url.searchParams.set('scope', 'openid email profile');
        url.searchParams.set('access_type', 'online');
        url.searchParams.set('prompt', 'select_account');
        url.searchParams.set('state', state);
        res.json({ configured: true, provider: 'google', authUrl: url.toString() });
        return;
      }

      res.json({
        configured: false,
        error: 'Google OAuth is not configured on this server yet. Please sign in or create an account with your email and password.',
      });
    } catch {
      res.status(500).json({ configured: false, error: 'Failed to prepare Google sign-in' });
    }
  });

  app.post('/api/auth/oauth/google/exchange', async (req: AuthedRequest, res) => {
    try {
      const intendedRole = req.body?.intendedRole === 'vendor' ? 'vendor' : 'customer';
      const supabaseAccessToken =
        typeof req.body?.supabaseAccessToken === 'string' ? req.body.supabaseAccessToken.trim() : '';
      const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';

      let email = '';
      let name = '';
      let supabaseUserId = '';

      if (supabaseAccessToken) {
        const verified = await db.verifySupabaseAccessToken(supabaseAccessToken);
        if (!verified) {
          res.status(401).json({ error: 'Google sign-in verification failed. Please try again.' });
          return;
        }
        email = verified.email;
        name = verified.name;
        supabaseUserId = verified.id;
      } else if (code) {
        const clientId = (process.env.GOOGLE_OAUTH_CLIENT_ID || '').trim();
        const clientSecret = (process.env.GOOGLE_OAUTH_CLIENT_SECRET || '').trim();
        if (!clientId || !clientSecret) {
          res.status(400).json({ error: 'Google OAuth client credentials are not configured' });
          return;
        }
        const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
        const host = req.headers.host || `localhost:${PORT}`;
        const redirectUri =
          typeof req.body?.redirectUri === 'string' && req.body.redirectUri.trim()
            ? req.body.redirectUri.trim()
            : `${proto}://${host}/?oauthProvider=google`;

        const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            code,
            client_id: clientId,
            client_secret: clientSecret,
            redirect_uri: redirectUri,
            grant_type: 'authorization_code',
          }),
        });
        if (!tokenResp.ok) {
          res.status(401).json({ error: 'Failed to verify Google authorization code' });
          return;
        }
        const tokenJson = (await tokenResp.json()) as any;
        const profileResp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${tokenJson.access_token}` },
        });
        if (!profileResp.ok) {
          res.status(401).json({ error: 'Failed to retrieve verified Google profile' });
          return;
        }
        const profileJson = (await profileResp.json()) as any;
        if (!profileJson?.email || profileJson?.email_verified === false) {
          res.status(403).json({ error: 'Verified Google email address is required' });
          return;
        }
        email = String(profileJson.email).trim().toLowerCase();
        name = String(profileJson.name || '').trim();
      } else {
        res.status(400).json({ error: 'Missing OAuth authorization code or token' });
        return;
      }

      if (!email || !email.includes('@')) {
        res.status(400).json({ error: 'Verified email address could not be retrieved' });
        return;
      }

      const linked = await db.findOrLinkOAuthUser({
        email,
        name,
        intendedRole,
        supabaseUserId,
      });
      if ('suspended' in linked) {
        res.status(403).json({ error: 'This account has been suspended by an administrator' });
        return;
      }

      setSessionCookie(req, res, linked.token);
      const favorites =
        linked.profile.role === 'customer' ? await db.listFavorites(linked.profile.id) : [];
      res.json({
        token: linked.token,
        user: {
          id: linked.profile.id,
          email: linked.profile.email,
          name: linked.profile.name,
          role: linked.profile.role,
        },
        profile: linked.profile,
        favorites,
        isNew: linked.isNew,
      });
    } catch {
      res.status(500).json({ error: 'Google authentication exchange failed' });
    }
  });

  app.post('/api/customer/apply-vendor', requireAuth, async (req: AuthedRequest, res) => {
    try {
      if (req.sessionUser!.role === 'admin') {
        res.status(403).json({ error: 'Administrator accounts already manage the platform directly.' });
        return;
      }
      const result = await db.applyCustomerForVendorAccess(req.sessionUser!.id);
      res.json({
        profile: result.profile,
        user: {
          id: result.profile.id,
          email: result.profile.email,
          name: result.profile.name,
          role: result.profile.role,
        },
        upgraded: result.upgraded,
      });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to upgrade account for vendor access' });
    }
  });

  // ---------------- PUBLIC DISCOVERY & SEARCH ----------------

  app.get('/api/categories', async (_req, res) => {
    try {
      const categories = await db.listCategories();
      res.json({ categories });
    } catch {
      res.status(500).json({ error: 'Failed to load shop categories' });
    }
  });

  app.get('/api/locations/options', async (_req, res) => {
    try {
      const options = await db.getLocationOptions();
      res.json(options);
    } catch {
      res.status(500).json({ error: 'Failed to load location options' });
    }
  });

  app.get('/api/shops', async (req: AuthedRequest, res) => {
    try {
      const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
      const pageSize = Math.min(100, Math.max(1, parseInt(String(req.query.pageSize || '24'), 10) || 24));
      const q = typeof req.query.q === 'string' ? req.query.q : undefined;
      const categoryId = typeof req.query.categoryId === 'string' ? req.query.categoryId : undefined;
      const category = typeof req.query.category === 'string' ? req.query.category : undefined;
      const state = typeof req.query.state === 'string' ? req.query.state : undefined;
      const district = typeof req.query.district === 'string' ? req.query.district : undefined;
      const city = typeof req.query.city === 'string' ? req.query.city : undefined;
      const area = typeof req.query.area === 'string' ? req.query.area : undefined;
      const pinCode = typeof req.query.pinCode === 'string' ? req.query.pinCode : undefined;

      const result = await db.listShopsPaginated({
        q,
        categoryId,
        category,
        state,
        district,
        city,
        area,
        pinCode,
        openNow: req.query.openNow === 'true',
        hasOfferOnly: req.query.hasOfferOnly === 'true',
        featuredOnly: req.query.featuredOnly === 'true',
        sortBy:
          req.query.sortBy === 'name' ||
          req.query.sortBy === 'offers' ||
          req.query.sortBy === 'featured'
            ? req.query.sortBy
            : 'newest',
        includeAllStatuses: false,
        page,
        pageSize,
      });

      if (
        page === 1 &&
        (q?.trim() ||
          city?.trim() ||
          area?.trim() ||
          pinCode?.trim() ||
          (categoryId && categoryId !== 'all') ||
          category?.trim())
      ) {
        let resolvedCategory = category?.trim() || '';
        if (!resolvedCategory && categoryId && categoryId !== 'all') {
          const cats = await db.listCategories();
          resolvedCategory = cats.find((c) => c.id === categoryId)?.name || '';
        }
        await db.recordUserEvent({
          eventType: 'search',
          categoryName: resolvedCategory,
          city: city || '',
          area: area || '',
          pinCode: pinCode || '',
          searchQuery: q || '',
          actorRole: req.sessionUser?.role || 'anonymous',
        });
      }

      res.json({
        shops: result.businesses,
        total: result.total,
        page: result.page,
        pageSize: result.pageSize,
        totalPages: result.totalPages,
      });
    } catch {
      res.status(500).json({ error: 'Failed to search shops' });
    }
  });

  // Search Autocomplete Suggestions
  app.get('/api/search/suggestions', async (req, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const city = typeof req.query.city === 'string' ? req.query.city : undefined;
      const limit = Math.min(12, Math.max(1, parseInt(String(req.query.limit || '8'), 10) || 8));
      const suggestions = await db.getSearchSuggestions({ q, city, limit });
      res.json({ suggestions });
    } catch {
      res.status(500).json({ error: 'Failed to load search suggestions' });
    }
  });

  // Hyperlocal Smart Product + Shop Search
  app.get('/api/search/nearby', async (req: AuthedRequest, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : undefined;
      const categoryId = typeof req.query.categoryId === 'string' ? req.query.categoryId : undefined;
      const category = typeof req.query.category === 'string' ? req.query.category : undefined;
      const city = typeof req.query.city === 'string' ? req.query.city : undefined;
      const area = typeof req.query.area === 'string' ? req.query.area : undefined;
      const pinCode = typeof req.query.pinCode === 'string' ? req.query.pinCode : undefined;
      const lat =
        req.query.lat !== undefined && String(req.query.lat).trim() !== '' && Number.isFinite(Number(req.query.lat))
          ? Number(req.query.lat)
          : null;
      const lng =
        req.query.lng !== undefined && String(req.query.lng).trim() !== '' && Number.isFinite(Number(req.query.lng))
          ? Number(req.query.lng)
          : null;
      const radiusKm =
        req.query.radiusKm !== undefined && Number.isFinite(Number(req.query.radiusKm))
          ? Number(req.query.radiusKm)
          : undefined;
      const validSorts = ['best_match', 'nearest', 'lowest_price', 'fastest_delivery', 'highest_rated'] as const;
      const sortBy = validSorts.includes(req.query.sortBy as any)
        ? (req.query.sortBy as (typeof validSorts)[number])
        : 'best_match';
      const limit = Math.min(200, Math.max(1, parseInt(String(req.query.limit || '100'), 10) || 100));

      const result = await db.searchNearbyProductsAndShops({
        q,
        categoryId,
        category,
        city,
        area,
        pinCode,
        lat,
        lng,
        radiusKm,
        sortBy,
        deliveryOnly: req.query.deliveryOnly === 'true',
        pickupOnly: req.query.pickupOnly === 'true',
        openNow: req.query.openNow === 'true',
        limit,
      });

      if (q?.trim() && req.sessionUser?.role === 'customer' && req.query.saveHistory !== '0') {
        await db.recordSearchHistory(req.sessionUser.id, {
          queryText: q.trim(),
          categoryName: category && category !== 'all' ? category : '',
          city: city || '',
          area: area || '',
          pinCode: pinCode || '',
          resultsCount: result.totalProducts + result.totalShops,
        });
      }

      if (q?.trim() || city?.trim() || area?.trim() || pinCode?.trim()) {
        await db.recordUserEvent({
          eventType: 'search',
          categoryName: category && category !== 'all' ? category : '',
          city: city || '',
          area: area || '',
          pinCode: pinCode || '',
          searchQuery: q || '',
          actorRole: req.sessionUser?.role || 'anonymous',
        });
      }

      res.json(result);
    } catch {
      res.status(500).json({ error: 'Failed to search nearby shops and products' });
    }
  });

  app.get('/api/shops/:id', async (req: AuthedRequest, res) => {
    try {
      const isAdmin = req.sessionUser?.role === 'admin';
      const shop = await db.getShopById(req.params.id, true);
      if (!shop) {
        res.status(404).json({ error: 'Shop not found' });
        return;
      }
      const isOwner = Boolean(req.sessionUser?.id && shop.ownerId === req.sessionUser.id);
      if (shop.status !== 'active' && !isAdmin && !isOwner) {
        res.status(404).json({ error: 'Shop is not currently published' });
        return;
      }
      if (shop.status === 'active' && !isAdmin && !isOwner && shouldRecordAnalyticsEvent(req, 'business_view', shop.id)) {
        await db.recordUserEvent({
          eventType: 'business_view',
          shopId: shop.id,
          categoryName: shop.categoryName,
          city: shop.location?.city || '',
          area: shop.location?.area || '',
          pinCode: shop.location?.pinCode || '',
          actorRole: req.sessionUser?.role || 'anonymous',
        });
      }
      res.json({ shop });
    } catch {
      res.status(500).json({ error: 'Failed to load shop details' });
    }
  });

  app.get('/api/shops/:id/reviews', async (req: AuthedRequest, res) => {
    try {
      const viewerId = req.sessionUser?.role === 'customer' ? req.sessionUser.id : null;
      const reviews = await db.listShopReviews(req.params.id, viewerId);
      res.json({ reviews });
    } catch {
      res.status(500).json({ error: 'Failed to load reviews' });
    }
  });

  app.get('/api/offers', async (_req, res) => {
    try {
      const offers = await db.listActiveOffers();
      res.json({ offers });
    } catch {
      res.status(500).json({ error: 'Failed to load active offers' });
    }
  });

  app.get('/api/nearby-feed', async (req: AuthedRequest, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : undefined;
      const category = typeof req.query.category === 'string' ? req.query.category : undefined;
      const city = typeof req.query.city === 'string' ? req.query.city : undefined;
      const district = typeof req.query.district === 'string' ? req.query.district : undefined;
      const area = typeof req.query.area === 'string' ? req.query.area : undefined;
      const pinCode = typeof req.query.pinCode === 'string' ? req.query.pinCode : undefined;
      const postType = typeof req.query.postType === 'string' ? req.query.postType : undefined;
      const mediaType = typeof req.query.mediaType === 'string' ? req.query.mediaType : undefined;
      const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '40'), 10) || 40));

      const feed = await db.listNearbyOffersFeed({
        q,
        category,
        city,
        district,
        area,
        pinCode,
        postType,
        mediaType,
        includeExpired: req.query.includeExpired === 'true',
        limit,
      });

      if (q?.trim() || city?.trim() || area?.trim() || pinCode?.trim() || (category && category !== 'all')) {
        await db.recordUserEvent({
          eventType: 'search',
          categoryName: category && category !== 'all' ? category : '',
          city: city || '',
          area: area || '',
          pinCode: pinCode || '',
          searchQuery: q || '',
          actorRole: req.sessionUser?.role || 'anonymous',
        });
      }

      res.json(feed);
    } catch {
      res.status(500).json({ error: 'Failed to load nearby offers feed' });
    }
  });

  app.get('/api/promotions', async (req, res) => {
    try {
      const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '40'), 10) || 40));
      const promotions = await db.listPublicPromotions({
        shopId: typeof req.query.shopId === 'string' ? req.query.shopId : undefined,
        postType: typeof req.query.postType === 'string' ? req.query.postType : undefined,
        category: typeof req.query.category === 'string' ? req.query.category : undefined,
        city: typeof req.query.city === 'string' ? req.query.city : undefined,
        limit,
      });
      res.json({ promotions });
    } catch {
      res.status(500).json({ error: 'Failed to load promotional posts' });
    }
  });

  app.post('/api/promotions/:id/track', async (req: AuthedRequest, res) => {
    try {
      const event: 'view' | 'click' | 'share' =
        req.body?.event === 'click'
          ? 'click'
          : req.body?.event === 'share'
          ? 'share'
          : 'view';
      if (!shouldRecordAnalyticsEvent(req, `promo_${event}`, req.params.id)) {
        res.json({ deduplicated: true });
        return;
      }
      const updated = await db.trackPromotionEvent(req.params.id, event);
      if (!updated) {
        res.status(404).json({ error: 'Promotional post not found or not published' });
        return;
      }
      res.json(updated);
    } catch {
      res.status(500).json({ error: 'Failed to track promotion engagement' });
    }
  });

  app.post('/api/products/:id/view', async (req: AuthedRequest, res) => {
    try {
      if (!shouldRecordAnalyticsEvent(req, 'product_view', req.params.id)) {
        res.json({ deduplicated: true });
        return;
      }
      const views = await db.incrementProductView(req.params.id);
      if (views === null) {
        res.status(404).json({ error: 'Product not found' });
        return;
      }
      res.json({ views });
    } catch {
      res.status(500).json({ error: 'Failed to track product view' });
    }
  });

  app.post('/api/events', async (req: AuthedRequest, res) => {
    try {
      const allowedTypes: UserEventType[] = [
        'business_view',
        'product_view',
        'search',
        'promotion_view',
        'promotion_click',
        'offer_impression',
        'offer_click',
        'favorite_add',
      ];
      const eventType = req.body?.eventType as UserEventType;
      if (!allowedTypes.includes(eventType)) {
        res.status(400).json({ error: 'Unsupported analytics event type' });
        return;
      }
      const shopId = typeof req.body?.shopId === 'string' ? req.body.shopId.trim() : null;
      const productId = typeof req.body?.productId === 'string' ? req.body.productId.trim() : null;
      const promotionId = typeof req.body?.promotionId === 'string' ? req.body.promotionId.trim() : null;
      const searchQuery = typeof req.body?.searchQuery === 'string' ? req.body.searchQuery : '';
      const dedupTarget = promotionId || productId || shopId || searchQuery || 'global';
      if (!shouldRecordAnalyticsEvent(req, eventType, dedupTarget)) {
        res.json({ recorded: false, deduplicated: true });
        return;
      }

      await db.recordUserEvent({
        eventType,
        shopId,
        productId,
        promotionId,
        categoryName: typeof req.body?.categoryName === 'string' ? req.body.categoryName : '',
        city: typeof req.body?.city === 'string' ? req.body.city : '',
        area: typeof req.body?.area === 'string' ? req.body.area : '',
        pinCode: typeof req.body?.pinCode === 'string' ? req.body.pinCode : '',
        searchQuery,
        actorRole: req.sessionUser?.role || 'anonymous',
      });
      res.status(201).json({ recorded: true });
    } catch {
      res.status(500).json({ error: 'Failed to record analytics event' });
    }
  });

  app.post('/api/enquiries', async (req: AuthedRequest, res) => {
    try {
      const shopId = typeof req.body?.shopId === 'string' ? req.body.shopId.trim() : '';
      const customerName = typeof req.body?.customerName === 'string' ? req.body.customerName.trim() : '';
      const customerContact =
        typeof req.body?.customerContact === 'string' ? req.body.customerContact.trim() : '';
      const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim() : '';
      const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
      const productId = typeof req.body?.productId === 'string' ? req.body.productId.trim() : null;
      const productName = typeof req.body?.productName === 'string' ? req.body.productName.trim() : '';

      if (!shopId || !customerName || !customerContact || message.length < 3) {
        res.status(400).json({ error: 'Please enter your name, contact info, and enquiry message' });
        return;
      }

      const enquiry = await db.createEnquiry({
        shopId,
        customerId: req.sessionUser?.role === 'customer' ? req.sessionUser.id : null,
        customerName,
        customerContact,
        productId,
        productName,
        topic: topic || (productName ? `Enquiry: ${productName}` : 'Storefront Enquiry'),
        message,
      });
      res.status(201).json({ enquiry });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to submit enquiry' });
    }
  });

  app.post('/api/reports', async (req: AuthedRequest, res) => {
    try {
      const shopId = typeof req.body?.shopId === 'string' ? req.body.shopId.trim() : null;
      const reviewId = typeof req.body?.reviewId === 'string' ? req.body.reviewId.trim() : null;
      const promotionId = typeof req.body?.promotionId === 'string' ? req.body.promotionId.trim() : null;
      const rawTarget = req.body?.targetType;
      const targetType: 'shop' | 'review' | 'promotion' | 'general' | undefined =
        rawTarget === 'review' || rawTarget === 'promotion' || rawTarget === 'shop' || rawTarget === 'general'
          ? rawTarget
          : undefined;
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
      const details = typeof req.body?.details === 'string' ? req.body.details.trim() : '';
      const reporterName =
        req.sessionUser?.name ||
        (typeof req.body?.reporterName === 'string' ? req.body.reporterName.trim() : '');
      const reporterEmail =
        req.sessionUser?.email ||
        (typeof req.body?.reporterEmail === 'string' ? req.body.reporterEmail.trim() : '');

      if (!reporterName || reason.length < 3 || details.length < 5) {
        res.status(400).json({ error: 'Please provide your name, reason, and complaint details' });
        return;
      }

      const report = await db.createReport({
        targetType,
        shopId: shopId || null,
        reviewId: reviewId || null,
        promotionId: promotionId || null,
        reporterId: req.sessionUser?.id || null,
        reporterName,
        reporterEmail,
        reason,
        details,
      });
      res.status(201).json({ report });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to submit report' });
    }
  });

  // ---------------- CUSTOMER ACCOUNT (CUSTOMER ROLE ONLY) ----------------

  app.get('/api/customer/me', requireAuth, requireCustomer, async (req: AuthedRequest, res) => {
    try {
      const [profile, favorites, favoriteOfferIds, enquiries, reviews] = await Promise.all([
        db.getUserById(req.sessionUser!.id),
        db.listFavorites(req.sessionUser!.id),
        db.listFavoriteOfferIds(req.sessionUser!.id),
        db.listEnquiries({
          customerId: req.sessionUser!.id,
          customerEmail: req.sessionUser!.email,
        }),
        db.listCustomerReviews(req.sessionUser!.id),
      ]);
      res.json({ profile, favorites, favoriteOfferIds, enquiries, reviews });
    } catch {
      res.status(500).json({ error: 'Failed to load customer account' });
    }
  });

  app.put('/api/customer/me', requireAuth, requireCustomer, async (req: AuthedRequest, res) => {
    try {
      if (req.body && ('role' in req.body || 'status' in req.body)) {
        res.status(403).json({ error: 'Forbidden: Users cannot modify their own role or account status' });
        return;
      }
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      if (name.length < 2) {
        res.status(400).json({ error: 'Full name is required' });
        return;
      }
      const profile = await db.updateUserProfile(req.sessionUser!.id, {
        name,
        phone: typeof req.body?.phone === 'string' ? req.body.phone : '',
        state: typeof req.body?.state === 'string' ? req.body.state : '',
        district: typeof req.body?.district === 'string' ? req.body.district : '',
        city: typeof req.body?.city === 'string' ? req.body.city : '',
        area: typeof req.body?.area === 'string' ? req.body.area : '',
        pinCode: typeof req.body?.pinCode === 'string' ? req.body.pinCode : '',
      });
      res.json({ profile });
    } catch {
      res.status(500).json({ error: 'Failed to update profile' });
    }
  });

  app.post('/api/customer/favorites/:shopId', requireAuth, requireCustomer, async (req: AuthedRequest, res) => {
    try {
      const favorites = await db.toggleFavorite(req.sessionUser!.id, req.params.shopId);
      res.json({ favorites });
    } catch {
      res.status(500).json({ error: 'Failed to update favourites' });
    }
  });

  app.get('/api/customer/favorite-offers', requireAuth, requireCustomer, async (req: AuthedRequest, res) => {
    try {
      const [offers, offerIds] = await Promise.all([
        db.listFavoriteOffers(req.sessionUser!.id),
        db.listFavoriteOfferIds(req.sessionUser!.id),
      ]);
      res.json({ offers, offerIds });
    } catch {
      res.status(500).json({ error: 'Failed to load saved offers' });
    }
  });

  app.post('/api/customer/favorite-offers/:offerId', requireAuth, requireCustomer, async (req: AuthedRequest, res) => {
    try {
      const offerIds = await db.toggleFavoriteOffer(req.sessionUser!.id, req.params.offerId);
      res.json({ offerIds });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to update saved offers' });
    }
  });

  app.post('/api/customer/reviews', requireAuth, requireCustomer, async (req: AuthedRequest, res) => {
    try {
      const shopId = typeof req.body?.shopId === 'string' ? req.body.shopId.trim() : '';
      const rating = Number(req.body?.rating);
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim() : '';

      if (!shopId || Number.isNaN(rating) || rating < 1 || rating > 5) {
        res.status(400).json({ error: 'Please select a star rating from 1 to 5' });
        return;
      }
      if (comment.length < 5 || comment.length > 1200) {
        res.status(400).json({ error: 'Review comment must be between 5 and 1200 characters' });
        return;
      }

      const review = await db.createCustomerReview({
        shopId,
        customerId: req.sessionUser!.id,
        customerName: req.sessionUser!.name,
        rating,
        title,
        comment,
      });
      res.status(201).json({ review });
    } catch (err: any) {
      const msg = err?.message || 'Failed to publish review';
      res.status(msg.includes('already reviewed') ? 409 : 400).json({ error: msg });
    }
  });

  app.put('/api/customer/reviews/:reviewId', requireAuth, requireCustomer, async (req: AuthedRequest, res) => {
    try {
      const rating = Number(req.body?.rating);
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim() : '';

      if (Number.isNaN(rating) || rating < 1 || rating > 5) {
        res.status(400).json({ error: 'Rating must be between 1 and 5' });
        return;
      }
      if (comment.length < 5 || comment.length > 1200) {
        res.status(400).json({ error: 'Review comment must be between 5 and 1200 characters' });
        return;
      }

      const review = await db.updateCustomerOwnReview(req.params.reviewId, req.sessionUser!.id, {
        rating,
        title,
        comment,
      });
      if (!review) {
        res.status(403).json({ error: 'Forbidden: You can only edit your own reviews' });
        return;
      }
      res.json({ review });
    } catch {
      res.status(400).json({ error: 'Failed to update review' });
    }
  });

  app.delete('/api/customer/reviews/:reviewId', requireAuth, requireCustomer, async (req: AuthedRequest, res) => {
    try {
      const deleted = await db.deleteCustomerOwnReview(req.params.reviewId, req.sessionUser!.id);
      if (!deleted) {
        res.status(403).json({ error: 'Forbidden: You can only delete your own reviews' });
        return;
      }
      res.json({ deleted: true });
    } catch {
      res.status(500).json({ error: 'Failed to delete review' });
    }
  });

  // Customer Saved Addresses
  app.get('/api/customer/addresses', requireAuth, requireCustomer, async (req: AuthedRequest, res) => {
    try {
      const addresses = await db.listCustomerAddresses(req.sessionUser!.id);
      res.json({ addresses });
    } catch {
      res.status(500).json({ error: 'Failed to load saved addresses' });
    }
  });

  app.post('/api/customer/addresses', requireAuth, requireCustomer, async (req: AuthedRequest, res) => {
    try {
      const addressLine = typeof req.body?.addressLine === 'string' ? req.body.addressLine.trim() : '';
      const city = typeof req.body?.city === 'string' ? req.body.city.trim() : '';
      const pinCode = typeof req.body?.pinCode === 'string' ? req.body.pinCode.trim() : '';
      if (!addressLine || !city || !pinCode) {
        res.status(400).json({ error: 'Street address, city, and PIN code are required' });
        return;
      }
      if (!/^[a-zA-Z0-9\-\s]{3,12}$/.test(pinCode)) {
        res.status(400).json({ error: 'Please enter a valid PIN code' });
        return;
      }
      const address = await db.saveCustomerAddress(req.sessionUser!.id, {
        label: typeof req.body?.label === 'string' ? req.body.label : 'Home',
        recipientName: typeof req.body?.recipientName === 'string' ? req.body.recipientName : req.sessionUser!.name,
        phone: typeof req.body?.phone === 'string' ? req.body.phone : '',
        addressLine,
        area: typeof req.body?.area === 'string' ? req.body.area : '',
        city,
        district: typeof req.body?.district === 'string' ? req.body.district : '',
        state: typeof req.body?.state === 'string' ? req.body.state : '',
        pinCode,
        landmark: typeof req.body?.landmark === 'string' ? req.body.landmark : '',
        latitude: req.body?.latitude !== undefined && req.body?.latitude !== null ? Number(req.body.latitude) : null,
        longitude: req.body?.longitude !== undefined && req.body?.longitude !== null ? Number(req.body.longitude) : null,
        isDefault: Boolean(req.body?.isDefault),
      });
      res.status(201).json({ address });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to save address' });
    }
  });

  app.put('/api/customer/addresses/:id', requireAuth, requireCustomer, async (req: AuthedRequest, res) => {
    try {
      const addressLine = typeof req.body?.addressLine === 'string' ? req.body.addressLine.trim() : '';
      const city = typeof req.body?.city === 'string' ? req.body.city.trim() : '';
      const pinCode = typeof req.body?.pinCode === 'string' ? req.body.pinCode.trim() : '';
      if (!addressLine || !city || !pinCode) {
        res.status(400).json({ error: 'Street address, city, and PIN code are required' });
        return;
      }
      const address = await db.saveCustomerAddress(
        req.sessionUser!.id,
        {
          label: typeof req.body?.label === 'string' ? req.body.label : 'Home',
          recipientName: typeof req.body?.recipientName === 'string' ? req.body.recipientName : req.sessionUser!.name,
          phone: typeof req.body?.phone === 'string' ? req.body.phone : '',
          addressLine,
          area: typeof req.body?.area === 'string' ? req.body.area : '',
          city,
          district: typeof req.body?.district === 'string' ? req.body.district : '',
          state: typeof req.body?.state === 'string' ? req.body.state : '',
          pinCode,
          landmark: typeof req.body?.landmark === 'string' ? req.body.landmark : '',
          latitude: req.body?.latitude !== undefined && req.body?.latitude !== null ? Number(req.body.latitude) : null,
          longitude: req.body?.longitude !== undefined && req.body?.longitude !== null ? Number(req.body.longitude) : null,
          isDefault: Boolean(req.body?.isDefault),
        },
        req.params.id
      );
      res.json({ address });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to update address' });
    }
  });

  app.delete('/api/customer/addresses/:id', requireAuth, requireCustomer, async (req: AuthedRequest, res) => {
    try {
      const deleted = await db.deleteCustomerAddress(req.sessionUser!.id, req.params.id);
      if (!deleted) {
        res.status(404).json({ error: 'Address not found' });
        return;
      }
      res.json({ deleted: true });
    } catch {
      res.status(500).json({ error: 'Failed to delete address' });
    }
  });

  // Customer Cart
  app.get('/api/customer/cart', requireAuth, requireCustomer, async (req: AuthedRequest, res) => {
    try {
      const items = await db.listCartItems(req.sessionUser!.id);
      res.json({ items });
    } catch {
      res.status(500).json({ error: 'Failed to load cart' });
    }
  });

  app.post('/api/customer/cart', requireAuth, requireCustomer, async (req: AuthedRequest, res) => {
    try {
      const productId = typeof req.body?.productId === 'string' ? req.body.productId.trim() : '';
      const quantity = Number(req.body?.quantity ?? 1);
      if (!productId || !Number.isFinite(quantity)) {
        res.status(400).json({ error: 'Product ID and valid quantity are required' });
        return;
      }
      const items = await db.upsertCartItem(req.sessionUser!.id, productId, quantity);
      res.status(201).json({ items });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to add item to cart' });
    }
  });

  app.patch('/api/customer/cart/:productId', requireAuth, requireCustomer, async (req: AuthedRequest, res) => {
    try {
      const quantity = Number(req.body?.quantity);
      if (!Number.isFinite(quantity)) {
        res.status(400).json({ error: 'Valid quantity is required' });
        return;
      }
      const items = await db.upsertCartItem(req.sessionUser!.id, req.params.productId, quantity);
      res.json({ items });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to update cart quantity' });
    }
  });

  app.delete('/api/customer/cart/:productId', requireAuth, requireCustomer, async (req: AuthedRequest, res) => {
    try {
      const items = await db.removeCartItem(req.sessionUser!.id, req.params.productId);
      res.json({ items });
    } catch {
      res.status(500).json({ error: 'Failed to remove item from cart' });
    }
  });

  // Customer Search History
  app.get('/api/customer/search-history', requireAuth, requireCustomer, async (req: AuthedRequest, res) => {
    try {
      const history = await db.listSearchHistory(req.sessionUser!.id);
      res.json({ history });
    } catch {
      res.status(500).json({ error: 'Failed to load search history' });
    }
  });

  app.delete('/api/customer/search-history', requireAuth, requireCustomer, async (req: AuthedRequest, res) => {
    try {
      await db.clearSearchHistory(req.sessionUser!.id);
      res.json({ cleared: true });
    } catch {
      res.status(500).json({ error: 'Failed to clear search history' });
    }
  });

  // Customer Orders & Tracking
  app.get('/api/customer/orders', requireAuth, requireCustomer, async (req: AuthedRequest, res) => {
    try {
      const orders = await db.listCustomerOrders(req.sessionUser!.id);
      res.json({ orders });
    } catch {
      res.status(500).json({ error: 'Failed to load orders' });
    }
  });

  app.post('/api/customer/orders', requireAuth, requireCustomer, async (req: AuthedRequest, res) => {
    try {
      const shopId = typeof req.body?.shopId === 'string' ? req.body.shopId.trim() : '';
      const fulfillmentType: FulfillmentType =
        req.body?.fulfillmentType === 'pickup' ? 'pickup' : 'delivery';
      const validPayments: OrderPaymentMethod[] = ['cod', 'pay_at_pickup', 'upi_reference'];
      const paymentMethod: OrderPaymentMethod = validPayments.includes(req.body?.paymentMethod)
        ? req.body.paymentMethod
        : fulfillmentType === 'pickup'
        ? 'pay_at_pickup'
        : 'cod';

      if (!shopId) {
        res.status(400).json({ error: 'Shop ID is required to place an order' });
        return;
      }

      const result = await db.createOrder(req.sessionUser!, {
        shopId,
        fulfillmentType,
        paymentMethod,
        paymentReference: typeof req.body?.paymentReference === 'string' ? req.body.paymentReference : '',
        deliverySlot: typeof req.body?.deliverySlot === 'string' ? req.body.deliverySlot : 'ASAP',
        deliveryAddressId: typeof req.body?.deliveryAddressId === 'string' ? req.body.deliveryAddressId : null,
        deliveryAddress: req.body?.deliveryAddress && typeof req.body.deliveryAddress === 'object' ? req.body.deliveryAddress : null,
        customerPhone: typeof req.body?.customerPhone === 'string' ? req.body.customerPhone : '',
        notes: typeof req.body?.notes === 'string' ? req.body.notes : '',
        idempotencyKey: typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey : '',
        items: Array.isArray(req.body?.items) ? req.body.items : undefined,
      });
      if (!result.duplicate && result.order) {
        const targetShop = await db.getShopById(result.order.shopId, true).catch(() => null);
        realtimeHub.emitOrderEvent(
          'order:created',
          {
            orderId: result.order.id,
            orderNumber: result.order.orderNumber,
            shopId: result.order.shopId,
            shopName: result.order.shopName,
            customerId: result.order.customerId,
            customerName: result.order.customerName,
            status: result.order.status,
            fulfillmentType: result.order.fulfillmentType,
            totalAmount: result.order.totalAmount,
            updatedAt: result.order.updatedAt || result.order.createdAt,
          },
          targetShop?.ownerId
        );
      }
      res.status(result.duplicate ? 200 : 201).json(result);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to place order' });
    }
  });

  app.post('/api/customer/orders/:id/cancel', requireAuth, requireCustomer, async (req: AuthedRequest, res) => {
    try {
      const reason = typeof req.body?.reason === 'string' ? req.body.reason : '';
      const order = await db.cancelCustomerOrder(req.sessionUser!.id, req.params.id, reason);
      const targetShop = await db.getShopById(order.shopId, true).catch(() => null);
      realtimeHub.emitOrderEvent(
        'order:updated',
        {
          orderId: order.id,
          orderNumber: order.orderNumber,
          shopId: order.shopId,
          shopName: order.shopName,
          customerId: order.customerId,
          customerName: order.customerName,
          status: order.status,
          fulfillmentType: order.fulfillmentType,
          totalAmount: order.totalAmount,
          updatedAt: order.updatedAt || order.createdAt,
        },
        targetShop?.ownerId
      );
      res.json({ order });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Unable to cancel order' });
    }
  });

  // ---------------- VENDOR REGISTRATION & PORTAL ----------------

  app.post('/api/shops/register', async (req: AuthedRequest, res) => {
    try {
      if (req.sessionUser?.role === 'admin') {
        res.status(403).json({ error: 'Administrators can add shops directly from the Admin Console.' });
        return;
      }

      const allowIncompleteDraft = Boolean(
        req.body?.allowIncompleteDraft ||
          req.body?.saveAsDraft ||
          !(
            typeof req.body?.ownerName === 'string' &&
            req.body.ownerName.trim() &&
            typeof req.body?.mobileNumber === 'string' &&
            req.body.mobileNumber.trim() &&
            typeof req.body?.location?.addressLine === 'string' &&
            req.body.location.addressLine.trim() &&
            typeof req.body?.location?.city === 'string' &&
            req.body.location.city.trim() &&
            typeof req.body?.location?.pinCode === 'string' &&
            req.body.location.pinCode.trim() &&
            req.body?.location?.latitude !== undefined &&
            req.body?.location?.latitude !== null &&
            String(req.body.location.latitude).trim() !== '' &&
            req.body?.location?.longitude !== undefined &&
            req.body?.location?.longitude !== null &&
            String(req.body.location.longitude).trim() !== '' &&
            ((typeof req.body?.openingHours === 'string' && req.body.openingHours.trim()) ||
              (typeof req.body?.openingTime === 'string' &&
                req.body.openingTime.trim() &&
                typeof req.body?.closingTime === 'string' &&
                req.body.closingTime.trim()))
          )
      );

      const check = validateShopPayload(req.body, allowIncompleteDraft);
      if (!check.valid) {
        res.status(400).json({ error: check.error });
        return;
      }

      let ownerId: string;
      let issuedToken: string | null = null;
      let sessionUserPayload = null;

      if (req.sessionUser && (req.sessionUser.role === 'vendor' || req.sessionUser.role === 'customer')) {
        ownerId = req.sessionUser.id;
        if (req.sessionUser.role === 'customer') {
          await db.promoteCustomerToVendor(ownerId);
        }
      } else {
        const ownerEmail = (req.body?.ownerEmail || req.body?.email || '').trim().toLowerCase();
        const password = typeof req.body?.password === 'string' ? req.body.password : '';

        if (!ownerEmail || !ownerEmail.includes('@')) {
          res.status(400).json({ error: 'Valid vendor email is required for registration' });
          return;
        }
        if (password.length < 8) {
          res.status(400).json({ error: 'Account password must be at least 8 characters' });
          return;
        }

        const existingUser = await db.getUserByEmail(ownerEmail);
        if (existingUser) {
          res.status(409).json({
            error: 'An account with this email already exists. Please sign in first before submitting a shop.',
          });
          return;
        }

        const { token, profile } = await db.registerAccount({
          name: check.data.ownerName || check.data.name,
          email: ownerEmail,
          password,
          role: 'vendor',
          phone: check.data.mobileNumber,
          state: check.data.location.state,
          district: check.data.location.district,
          city: check.data.location.city,
          area: check.data.location.area,
          pinCode: check.data.location.pinCode,
        });

        ownerId = profile.id;
        issuedToken = token;
        sessionUserPayload = {
          id: profile.id,
          email: profile.email,
          name: profile.name,
          role: profile.role,
        };
        setSessionCookie(req, res, token);
      }

      const evaluation = await db.evaluateVendorApproval(check.data, { ownerId });
      check.data.approvalStatus = evaluation.approvalStatus;
      check.data.verificationStatus = evaluation.verificationStatus;
      check.data.profileCompletion = evaluation.profileCompletion;
      check.data.flagReason = evaluation.flagReason;

      const shop = await db.createShop(check.data, {
        ownerId,
        statusOverride: evaluation.status,
      });

      if (evaluation.approvalStatus === 'FLAGGED_REVIEW' && ownerId) {
        await db.createOwnershipClaim(
          {
            shopId: shop.id,
            vendorId: ownerId,
            vendorName: shop.ownerName || req.sessionUser?.name || check.data.ownerName || 'Vendor',
            vendorEmail: shop.ownerEmail || req.sessionUser?.email || '',
            contactPhone: shop.mobileNumber || '',
            verificationMethod: 'Auto-Approval Flagged Review',
            registrationNumber: check.data.gstNumber || '',
            documentUrl: '',
            notes: `Flagged during registration: ${evaluation.flagReason}`,
          },
          { preserveOwnerId: true }
        );
      }

      const refreshedShop = (await db.getShopById(shop.id, true)) || shop;
      const message =
        evaluation.approvalStatus === 'APPROVED'
          ? 'Your shop has been automatically approved and is now live for nearby customers.'
          : evaluation.approvalStatus === 'PENDING_DETAILS'
          ? 'Your shop account has been created as Pending Details. Complete all mandatory storefront fields inside your Vendor Dashboard to publish automatically.'
          : `Your shop registration was flagged for manual admin review: ${evaluation.flagReason}`;

      res.status(201).json({
        shop: refreshedShop,
        approvalResult: evaluation,
        token: issuedToken,
        user: sessionUserPayload,
        message,
      });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to register shop' });
    }
  });

  app.get('/api/vendor/shops', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const shops = await db.listShops({
        includeAllStatuses: true,
        ownerId: req.sessionUser!.id,
      });

      const verifiedShopIds = new Set(
        shops
          .filter((s) => s.status === 'active' && s.ownershipStatus === 'Verified')
          .map((s) => s.id)
      );

      const enquiryLists = await Promise.all(shops.map((s) => db.listEnquiries({ shopId: s.id })));
      const enquiries = enquiryLists.flat().map((enq) =>
        verifiedShopIds.has(enq.shopId)
          ? enq
          : {
              ...enq,
              customerContact: 'Protected until listing & ownership are verified',
            }
      );
      res.json({ shops, enquiries });
    } catch {
      res.status(500).json({ error: 'Failed to load vendor shops' });
    }
  });

  // Module 3: Vendor Ownership Claiming
  app.get('/api/vendor/claimable-businesses', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
      const pageSize = Math.min(50, Math.max(1, parseInt(String(req.query.pageSize || '15'), 10) || 15));
      const result = await db.listClaimableBusinesses({
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
        city: typeof req.query.city === 'string' ? req.query.city : undefined,
        page,
        pageSize,
      });
      res.json(result);
    } catch {
      res.status(500).json({ error: 'Failed to search claimable businesses' });
    }
  });

  app.get('/api/vendor/claims', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const claims = await db.listVendorOwnershipClaims(req.sessionUser!.id);
      res.json({ claims });
    } catch {
      res.status(500).json({ error: 'Failed to load ownership verification claims' });
    }
  });

  app.post('/api/vendor/businesses/:id/claim', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const verificationMethod =
        typeof req.body?.verificationMethod === 'string' ? req.body.verificationMethod.trim() : '';
      const claimantRole =
        typeof req.body?.claimantRole === 'string' && req.body.claimantRole.trim()
          ? req.body.claimantRole.trim()
          : 'Owner';
      const contactPhone =
        typeof req.body?.contactPhone === 'string' ? req.body.contactPhone.trim() : '';
      const registrationNumber =
        typeof req.body?.registrationNumber === 'string' ? req.body.registrationNumber.trim() : '';
      const rawDocUrl =
        typeof req.body?.proofDocumentUrl === 'string'
          ? req.body.proofDocumentUrl
          : typeof req.body?.documentUrl === 'string'
          ? req.body.documentUrl
          : '';
      const documentUrl = rawDocUrl.trim();
      const rawNotes =
        typeof req.body?.proofNotes === 'string'
          ? req.body.proofNotes
          : typeof req.body?.notes === 'string'
          ? req.body.notes
          : '';
      const notes = rawNotes.trim();

      if (!verificationMethod || (!registrationNumber && !documentUrl && notes.length < 10)) {
        res.status(400).json({
          error:
            'Provide a verification method and either a proof document upload, business registration ID, or detailed ownership verification notes.',
        });
        return;
      }

      const claim = await db.createOwnershipClaim({
        shopId: req.params.id,
        vendorId: req.sessionUser!.id,
        vendorName: req.sessionUser!.name,
        vendorEmail: req.sessionUser!.email,
        claimantRole,
        contactPhone,
        verificationMethod,
        registrationNumber,
        documentUrl,
        notes,
      });
      res.status(201).json({ claim });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to submit ownership verification claim' });
    }
  });

  app.put('/api/vendor/shops/:id', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const existing = await db.getShopById(req.params.id, true);
      const canCompletePendingDetails = Boolean(
        existing &&
          existing.ownerId === req.sessionUser!.id &&
          existing.approvalStatus === 'PENDING_DETAILS'
      );

      if (!canCompletePendingDetails) {
        const gate = requireVerifiedActiveVendorShop(existing, req.sessionUser!.id, 'update business details');
        if (!gate.ok) {
          res.status(gate.status).json({ error: gate.error });
          return;
        }
      }

      const check = validateShopPayload(req.body, canCompletePendingDetails);
      if (!check.valid) {
        res.status(400).json({ error: check.error });
        return;
      }

      let approvalResult = null;
      if (canCompletePendingDetails) {
        const evaluation = await db.evaluateVendorApproval(check.data, {
          ownerId: req.sessionUser!.id,
          excludeShopId: existing!.id,
        });
        check.data.status = evaluation.status;
        check.data.approvalStatus = evaluation.approvalStatus;
        check.data.verificationStatus = evaluation.verificationStatus;
        check.data.profileCompletion = evaluation.profileCompletion;
        check.data.flagReason = evaluation.flagReason;
        check.data.featured = existing!.featured;
        approvalResult = evaluation;
      } else {
        // Active verified vendors cannot modify their own status/verification/featured flags
        check.data.status = existing!.status;
        check.data.verificationStatus = existing!.verificationStatus;
        check.data.featured = existing!.featured;
      }

      const shop = await db.updateShop(existing!.id, check.data);
      res.json({ shop, approvalResult });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to update shop' });
    }
  });

  app.put('/api/vendor/shops/:id/delivery-settings', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const existing = await db.getShopById(req.params.id, true);
      const gate = requireVerifiedActiveVendorShop(existing, req.sessionUser!.id, 'update delivery settings');
      if (!gate.ok) {
        res.status(gate.status).json({ error: gate.error });
        return;
      }
      const allowedModes: DeliveryMode[] = ['vendor_delivery', 'shop_pickup', 'both'];
      const deliveryMode: DeliveryMode | undefined = allowedModes.includes(req.body?.deliveryMode)
        ? req.body.deliveryMode
        : undefined;
      const deliveryRadiusKm =
        req.body?.deliveryRadiusKm !== undefined ? Number(req.body.deliveryRadiusKm) : undefined;
      const deliveryFee =
        req.body?.deliveryFee !== undefined ? Number(req.body.deliveryFee) : undefined;
      const minOrderAmount =
        req.body?.minOrderAmount !== undefined ? Number(req.body.minOrderAmount) : undefined;
      const prepTimeMinutes =
        req.body?.prepTimeMinutes !== undefined ? Number(req.body.prepTimeMinutes) : undefined;

      if (deliveryRadiusKm !== undefined && (Number.isNaN(deliveryRadiusKm) || deliveryRadiusKm <= 0 || deliveryRadiusKm > 200)) {
        res.status(400).json({ error: 'Delivery radius must be between 0.5 and 200 km' });
        return;
      }
      if (deliveryFee !== undefined && (Number.isNaN(deliveryFee) || deliveryFee < 0)) {
        res.status(400).json({ error: 'Delivery fee must be 0 or greater' });
        return;
      }
      if (minOrderAmount !== undefined && (Number.isNaN(minOrderAmount) || minOrderAmount < 0)) {
        res.status(400).json({ error: 'Minimum order amount must be 0 or greater' });
        return;
      }

      const shop = await db.updateShopDeliverySettings(existing!.id, {
        deliveryEnabled: req.body?.deliveryEnabled !== undefined ? Boolean(req.body.deliveryEnabled) : undefined,
        pickupEnabled: req.body?.pickupEnabled !== undefined ? Boolean(req.body.pickupEnabled) : undefined,
        deliveryAvailable: req.body?.deliveryAvailable !== undefined ? Boolean(req.body.deliveryAvailable) : undefined,
        deliveryRadiusKm,
        deliveryFee,
        minOrderAmount,
        prepTimeMinutes,
        pickupInstructions: typeof req.body?.pickupInstructions === 'string' ? req.body.pickupInstructions : undefined,
        deliveryMode,
      });
      res.json({ shop, deliverySettings: shop?.deliverySettings });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to save delivery settings' });
    }
  });

  app.get('/api/vendor/orders', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const vendorShops = await db.listShops({
        includeAllStatuses: true,
        ownerId: req.sessionUser!.id,
      });
      const requestedShopId = typeof req.query.shopId === 'string' ? req.query.shopId.trim() : '';
      const targetShop = requestedShopId
        ? vendorShops.find((s) => s.id === requestedShopId) || null
        : vendorShops[0] || null;
      if (requestedShopId && !targetShop) {
        res.status(403).json({ error: 'Forbidden: Shop not found or not owned by your vendor account' });
        return;
      }
      if (!targetShop) {
        res.json({
          orders: [],
          salesOverview: {
            totalOrders: 0,
            pendingOrders: 0,
            activeOrders: 0,
            completedOrders: 0,
            cancelledOrRejectedOrders: 0,
            completedRevenue: 0,
          },
        });
        return;
      }
      const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : 'all';
      const [orders, salesOverview] = await Promise.all([
        db.listVendorOrders(targetShop.id, statusFilter),
        db.getVendorSalesOverview(targetShop.id),
      ]);
      res.json({ orders, salesOverview });
    } catch {
      res.status(500).json({ error: 'Failed to load vendor orders' });
    }
  });

  app.patch('/api/vendor/orders/:orderId/status', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const existingOrder = await db.getOrderById(req.params.orderId);
      if (!existingOrder) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }
      const shop = await db.getShopById(existingOrder.shopId, true);
      const gate = requireVerifiedActiveVendorShop(shop, req.sessionUser!.id, 'update customer orders');
      if (!gate.ok) {
        res.status(gate.status).json({ error: gate.error });
        return;
      }
      const validStatuses: OrderStatus[] = [
        'Accepted',
        'Confirmed',
        'Preparing',
        'Ready',
        'Dispatched',
        'Out for Delivery',
        'Delivered',
        'Picked Up',
        'Rejected',
      ];
      const nextStatus = req.body?.status as OrderStatus;
      if (!validStatuses.includes(nextStatus)) {
        res.status(400).json({ error: 'Invalid order status update' });
        return;
      }
      const note =
        typeof req.body?.reason === 'string' && req.body.reason.trim()
          ? req.body.reason
          : typeof req.body?.note === 'string'
          ? req.body.note
          : '';
      const order = await db.updateVendorOrderStatus(
        shop!.id,
        existingOrder.id,
        req.sessionUser!,
        nextStatus,
        note
      );
      realtimeHub.emitOrderEvent(
        'order:updated',
        {
          orderId: order.id,
          orderNumber: order.orderNumber,
          shopId: order.shopId,
          shopName: order.shopName,
          customerId: order.customerId,
          customerName: order.customerName,
          status: order.status,
          fulfillmentType: order.fulfillmentType,
          totalAmount: order.totalAmount,
          updatedAt: order.updatedAt || order.createdAt,
        },
        shop!.ownerId
      );
      const salesOverview = await db.getVendorSalesOverview(shop!.id);
      res.json({ order, salesOverview });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to update order status' });
    }
  });

  app.post('/api/vendor/shops/:id/products', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const shop = await db.getShopById(req.params.id, true);
      const gate = requireVerifiedActiveVendorShop(shop, req.sessionUser!.id, 'manage products');
      if (!gate.ok) {
        res.status(gate.status).json({ error: gate.error });
        return;
      }
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const priceAmountRaw =
        req.body?.priceAmount !== undefined && req.body?.priceAmount !== null && String(req.body.priceAmount).trim() !== ''
          ? Number(req.body.priceAmount)
          : null;
      const price =
        typeof req.body?.price === 'string' && req.body.price.trim()
          ? req.body.price.trim()
          : priceAmountRaw !== null && Number.isFinite(priceAmountRaw)
          ? `₹${priceAmountRaw}`
          : '';
      if (!name || !price) {
        res.status(400).json({ error: 'Product name and price are required' });
        return;
      }
      const stockQty =
        req.body?.stockQty !== undefined && req.body?.stockQty !== null && String(req.body.stockQty).trim() !== ''
          ? Number(req.body.stockQty)
          : undefined;
      if (stockQty !== undefined && (Number.isNaN(stockQty) || stockQty < 0)) {
        res.status(400).json({ error: 'Stock quantity cannot be negative' });
        return;
      }
      const product = await db.createProduct(shop!.id, {
        name,
        price,
        priceAmount: priceAmountRaw,
        brand: typeof req.body?.brand === 'string' ? req.body.brand : '',
        unit: typeof req.body?.unit === 'string' ? req.body.unit : '',
        stockQty,
        sku: typeof req.body?.sku === 'string' ? req.body.sku : '',
        description: typeof req.body?.description === 'string' ? req.body.description : '',
        category: typeof req.body?.category === 'string' ? req.body.category : shop!.categoryName,
        availability: req.body?.availability,
        imageUrl: typeof req.body?.imageUrl === 'string' ? req.body.imageUrl : '',
      });
      res.status(201).json({ product });
    } catch {
      res.status(400).json({ error: 'Failed to save product' });
    }
  });

  app.put('/api/vendor/shops/:id/products/:productId', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const shop = await db.getShopById(req.params.id, true);
      const gate = requireVerifiedActiveVendorShop(shop, req.sessionUser!.id, 'manage products');
      if (!gate.ok) {
        res.status(gate.status).json({ error: gate.error });
        return;
      }
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const priceAmountRaw =
        req.body?.priceAmount !== undefined && req.body?.priceAmount !== null && String(req.body.priceAmount).trim() !== ''
          ? Number(req.body.priceAmount)
          : null;
      const price =
        typeof req.body?.price === 'string' && req.body.price.trim()
          ? req.body.price.trim()
          : priceAmountRaw !== null && Number.isFinite(priceAmountRaw)
          ? `₹${priceAmountRaw}`
          : '';
      if (!name || !price) {
        res.status(400).json({ error: 'Product name and price are required' });
        return;
      }
      const stockQty =
        req.body?.stockQty !== undefined && req.body?.stockQty !== null && String(req.body.stockQty).trim() !== ''
          ? Number(req.body.stockQty)
          : undefined;
      if (stockQty !== undefined && (Number.isNaN(stockQty) || stockQty < 0)) {
        res.status(400).json({ error: 'Stock quantity cannot be negative' });
        return;
      }
      const product = await db.updateProduct(req.params.productId, shop!.id, {
        name,
        price,
        priceAmount: priceAmountRaw,
        brand: typeof req.body?.brand === 'string' ? req.body.brand : '',
        unit: typeof req.body?.unit === 'string' ? req.body.unit : '',
        stockQty,
        sku: typeof req.body?.sku === 'string' ? req.body.sku : '',
        description: typeof req.body?.description === 'string' ? req.body.description : '',
        category: typeof req.body?.category === 'string' ? req.body.category : shop!.categoryName,
        availability: req.body?.availability,
        imageUrl: typeof req.body?.imageUrl === 'string' ? req.body.imageUrl : '',
      });
      if (!product) {
        res.status(404).json({ error: 'Product not found' });
        return;
      }
      res.json({ product });
    } catch {
      res.status(400).json({ error: 'Failed to update product' });
    }
  });

  app.patch('/api/vendor/shops/:id/products/:productId/stock', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const shop = await db.getShopById(req.params.id, true);
      const gate = requireVerifiedActiveVendorShop(shop, req.sessionUser!.id, 'update product stock');
      if (!gate.ok) {
        res.status(gate.status).json({ error: gate.error });
        return;
      }
      const stockQty = Number(req.body?.stockQty);
      if (!Number.isFinite(stockQty) || stockQty < 0) {
        res.status(400).json({ error: 'Stock quantity must be 0 or greater' });
        return;
      }
      const product = await db.updateProductStock(req.params.productId, shop!.id, stockQty);
      if (!product) {
        res.status(404).json({ error: 'Product not found' });
        return;
      }
      res.json({ product });
    } catch {
      res.status(400).json({ error: 'Failed to update stock' });
    }
  });

  app.delete('/api/vendor/shops/:id/products/:productId', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const shop = await db.getShopById(req.params.id, true);
      const gate = requireVerifiedActiveVendorShop(shop, req.sessionUser!.id, 'delete products');
      if (!gate.ok) {
        res.status(gate.status).json({ error: gate.error });
        return;
      }
      const deleted = await db.deleteProduct(req.params.productId, shop!.id);
      if (!deleted) {
        res.status(404).json({ error: 'Product not found' });
        return;
      }
      res.json({ deleted: true });
    } catch {
      res.status(500).json({ error: 'Failed to delete product' });
    }
  });

  app.post('/api/vendor/shops/:id/offers', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const shop = await db.getShopById(req.params.id, true);
      const gate = requireVerifiedActiveVendorShop(shop, req.sessionUser!.id, 'manage offers');
      if (!gate.ok) {
        res.status(gate.status).json({ error: gate.error });
        return;
      }
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
      if (!title || !code) {
        res.status(400).json({ error: 'Offer title and promo code are required' });
        return;
      }
      const origPrice =
        req.body?.originalPrice !== undefined && req.body?.originalPrice !== null && String(req.body.originalPrice).trim() !== ''
          ? Number(req.body.originalPrice)
          : null;
      const discPrice =
        req.body?.discountedPrice !== undefined && req.body?.discountedPrice !== null && String(req.body.discountedPrice).trim() !== ''
          ? Number(req.body.discountedPrice)
          : null;
      const offer = await db.createOffer(shop!.id, {
        title,
        code,
        validUntilDate: typeof req.body?.validUntilDate === 'string' ? req.body.validUntilDate : '2026-12-31',
        description: typeof req.body?.description === 'string' ? req.body.description : '',
        badgeText: typeof req.body?.badgeText === 'string' ? req.body.badgeText : 'Special Offer',
        imageUrl: typeof req.body?.imageUrl === 'string' ? req.body.imageUrl : '',
        originalPrice: Number.isFinite(origPrice as number) ? origPrice : null,
        discountedPrice: Number.isFinite(discPrice as number) ? discPrice : null,
        startDate: typeof req.body?.startDate === 'string' ? req.body.startDate : '',
        offerCategory: typeof req.body?.offerCategory === 'string' ? req.body.offerCategory : shop!.categoryName,
      });
      res.status(201).json({ offer });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to create offer' });
    }
  });

  app.put('/api/vendor/shops/:id/offers/:offerId', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const shop = await db.getShopById(req.params.id, true);
      const gate = requireVerifiedActiveVendorShop(shop, req.sessionUser!.id, 'manage offers');
      if (!gate.ok) {
        res.status(gate.status).json({ error: gate.error });
        return;
      }
      const origPrice =
        req.body?.originalPrice !== undefined && req.body?.originalPrice !== null && String(req.body.originalPrice).trim() !== ''
          ? Number(req.body.originalPrice)
          : null;
      const discPrice =
        req.body?.discountedPrice !== undefined && req.body?.discountedPrice !== null && String(req.body.discountedPrice).trim() !== ''
          ? Number(req.body.discountedPrice)
          : null;
      const offer = await db.updateOffer(req.params.offerId, shop!.id, {
        title: String(req.body?.title || ''),
        code: String(req.body?.code || ''),
        validUntilDate: String(req.body?.validUntilDate || '2026-12-31'),
        description: String(req.body?.description || ''),
        badgeText: String(req.body?.badgeText || 'Special Offer'),
        imageUrl: typeof req.body?.imageUrl === 'string' ? req.body.imageUrl : '',
        originalPrice: Number.isFinite(origPrice as number) ? origPrice : null,
        discountedPrice: Number.isFinite(discPrice as number) ? discPrice : null,
        startDate: typeof req.body?.startDate === 'string' ? req.body.startDate : '',
        offerCategory: typeof req.body?.offerCategory === 'string' ? req.body.offerCategory : shop!.categoryName,
      });
      if (!offer) {
        res.status(404).json({ error: 'Offer not found' });
        return;
      }
      res.json({ offer });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to update offer' });
    }
  });

  app.patch('/api/vendor/shops/:id/offers/:offerId/toggle', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const shop = await db.getShopById(req.params.id, true);
      const gate = requireVerifiedActiveVendorShop(shop, req.sessionUser!.id, 'manage offers');
      if (!gate.ok) {
        res.status(gate.status).json({ error: gate.error });
        return;
      }
      const offer = await db.toggleOfferStatus(req.params.offerId, shop!.id);
      if (!offer) {
        res.status(404).json({ error: 'Offer not found' });
        return;
      }
      res.json({ offer });
    } catch {
      res.status(400).json({ error: 'Failed to toggle offer' });
    }
  });

  app.delete('/api/vendor/shops/:id/offers/:offerId', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const shop = await db.getShopById(req.params.id, true);
      const gate = requireVerifiedActiveVendorShop(shop, req.sessionUser!.id, 'delete offers');
      if (!gate.ok) {
        res.status(gate.status).json({ error: gate.error });
        return;
      }
      const deleted = await db.deleteOffer(req.params.offerId, shop!.id);
      if (!deleted) {
        res.status(404).json({ error: 'Offer not found' });
        return;
      }
      res.json({ deleted: true });
    } catch {
      res.status(500).json({ error: 'Failed to delete offer' });
    }
  });

  app.post('/api/vendor/shops/:id/enquiries/:enquiryId/reply', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const shop = await db.getShopById(req.params.id, true);
      const gate = requireVerifiedActiveVendorShop(shop, req.sessionUser!.id, 'reply to enquiries');
      if (!gate.ok) {
        res.status(gate.status).json({ error: gate.error });
        return;
      }
      const replyMessage = typeof req.body?.replyMessage === 'string' ? req.body.replyMessage.trim() : '';
      if (!replyMessage) {
        res.status(400).json({ error: 'Reply message is required' });
        return;
      }
      const enquiry = await db.replyToEnquiry(req.params.enquiryId, shop!.id, replyMessage);
      if (!enquiry) {
        res.status(404).json({ error: 'Enquiry not found' });
        return;
      }
      res.json({ enquiry });
    } catch {
      res.status(500).json({ error: 'Failed to send reply' });
    }
  });

  app.patch('/api/vendor/shops/:id/enquiries/:enquiryId/status', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const shop = await db.getShopById(req.params.id, true);
      const gate = requireVerifiedActiveVendorShop(shop, req.sessionUser!.id, 'update enquiry status');
      if (!gate.ok) {
        res.status(gate.status).json({ error: gate.error });
        return;
      }
      const rawStatus = req.body?.status;
      const nextStatus: EnquiryStatus | null =
        rawStatus === 'New'
          ? 'New'
          : rawStatus === 'Pending'
          ? 'Pending'
          : rawStatus === 'Responded' || rawStatus === 'Replied'
          ? 'Responded'
          : rawStatus === 'Closed'
          ? 'Closed'
          : null;
      if (!nextStatus) {
        res.status(400).json({ error: 'Status must be New, Pending, Responded, or Closed' });
        return;
      }
      const enquiry = await db.updateEnquiryStatus(req.params.enquiryId, shop!.id, nextStatus);
      if (!enquiry) {
        res.status(404).json({ error: 'Enquiry not found' });
        return;
      }
      res.json({ enquiry });
    } catch {
      res.status(500).json({ error: 'Failed to update enquiry status' });
    }
  });

  app.get('/api/vendor/shops/:id/health-score', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const shop = await db.getShopById(req.params.id, true);
      if (!shop || shop.ownerId !== req.sessionUser!.id) {
        res.status(403).json({ error: 'Forbidden: Shop not found or not owned by your vendor account' });
        return;
      }
      const healthScore = await db.getBusinessHealthScore(shop.id);
      res.json({ healthScore });
    } catch {
      res.status(500).json({ error: 'Failed to calculate Business Health Score' });
    }
  });

  app.get('/api/vendor/shops/:id/verification-history', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const shop = await db.getShopById(req.params.id, true);
      if (!shop || shop.ownerId !== req.sessionUser!.id) {
        res.status(403).json({ error: 'Forbidden: Shop not found or not owned by your vendor account' });
        return;
      }
      const history = await db.listVerificationHistory(shop.id);
      res.json({ history });
    } catch {
      res.status(500).json({ error: 'Failed to load verification history' });
    }
  });

  // Module 4: Vendor Promotion Studio
  app.get('/api/vendor/promotions', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const shopId = typeof req.query.shopId === 'string' ? req.query.shopId.trim() : undefined;
      const promotions = await db.listVendorPromotions(req.sessionUser!.id, shopId);
      res.json({ promotions });
    } catch {
      res.status(500).json({ error: 'Failed to load promotional posts' });
    }
  });

  app.get('/api/vendor/analytics/promotions', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const shopId = typeof req.query.shopId === 'string' ? req.query.shopId.trim() : undefined;
      const analytics = await db.getVendorPromotionAnalytics(req.sessionUser!.id, shopId);
      res.json(analytics);
    } catch {
      res.status(500).json({ error: 'Failed to load promotion analytics' });
    }
  });

  app.get('/api/vendor/analytics/local-pulse', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const shopId = typeof req.query.shopId === 'string' ? req.query.shopId.trim() : '';
      if (!shopId) {
        res.status(400).json({ error: 'shopId is required' });
        return;
      }
      const pulse = await db.getVendorLocalPulseAnalytics(req.sessionUser!.id, shopId);
      if (!pulse) {
        res.status(403).json({ error: 'Forbidden: Shop not found or not owned by your vendor account' });
        return;
      }
      res.json(pulse);
    } catch {
      res.status(500).json({ error: 'Failed to load Local Pulse analytics' });
    }
  });

  app.post('/api/vendor/shops/:id/promotions', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const shop = await db.getShopById(req.params.id, true);
      const gate = requireVerifiedActiveVendorShop(shop, req.sessionUser!.id, 'create promotional posts');
      if (!gate.ok) {
        res.status(gate.status).json({ error: gate.error });
        return;
      }

      const validPostTypes: PromotionalPostType[] = ['Offer', 'Discount Campaign', 'New Arrival', 'Product Video'];
      const postType: PromotionalPostType = validPostTypes.includes(req.body?.postType)
        ? req.body.postType
        : 'Offer';
      const mediaType: PromotionalMediaType = req.body?.mediaType === 'video' ? 'video' : 'image';
      const mediaUrl = typeof req.body?.mediaUrl === 'string' ? req.body.mediaUrl.trim() : '';
      const productName = typeof req.body?.productName === 'string' ? req.body.productName.trim() : '';
      const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      const expiresAt = typeof req.body?.expiresAt === 'string' ? req.body.expiresAt.trim() : '';
      const copyrightConfirmed = Boolean(req.body?.copyrightConfirmed);
      const submitForModeration = Boolean(req.body?.submitForModeration);

      if (!mediaUrl || !productName || !description || !expiresAt) {
        res.status(400).json({
          error: 'Product name, description, uploaded image or video, and offer expiry date are required',
        });
        return;
      }
      if (mediaType === 'video' && submitForModeration && !copyrightConfirmed) {
        res.status(400).json({
          error: 'Please confirm copyright ownership and NearNest content guidelines before submitting a product video.',
        });
        return;
      }

      const defaultLocation = shop!.location
        ? [shop!.location.area, shop!.location.city, shop!.location.state].filter(Boolean).join(', ')
        : '';

      const promotion = await db.createPromotionalPost({
        shopId: shop!.id,
        shopName: shop!.name,
        vendorId: req.sessionUser!.id,
        postType,
        mediaType,
        mediaUrl,
        productName,
        description,
        price: typeof req.body?.price === 'string' ? req.body.price : '',
        discountText: typeof req.body?.discountText === 'string' ? req.body.discountText : '',
        promoCode: typeof req.body?.promoCode === 'string' ? req.body.promoCode : '',
        expiresAt,
        businessLocation:
          typeof req.body?.businessLocation === 'string' && req.body.businessLocation.trim()
            ? req.body.businessLocation
            : defaultLocation,
        categoryId: typeof req.body?.categoryId === 'string' ? req.body.categoryId : shop!.categoryId,
        categoryName:
          typeof req.body?.categoryName === 'string' && req.body.categoryName.trim()
            ? req.body.categoryName
            : shop!.categoryName,
        linkedProductId:
          typeof req.body?.linkedProductId === 'string' && req.body.linkedProductId.trim()
            ? req.body.linkedProductId.trim()
            : null,
        linkedProductName: typeof req.body?.linkedProductName === 'string' ? req.body.linkedProductName : '',
        copyrightConfirmed,
        submitForModeration,
      });
      res.status(201).json({ promotion });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to create promotional post' });
    }
  });

  app.put('/api/vendor/shops/:id/promotions/:promoId', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const shop = await db.getShopById(req.params.id, true);
      const gate = requireVerifiedActiveVendorShop(shop, req.sessionUser!.id, 'update promotional posts');
      if (!gate.ok) {
        res.status(gate.status).json({ error: gate.error });
        return;
      }

      if (
        req.body?.mediaType === 'video' &&
        Boolean(req.body?.submitForModeration) &&
        req.body?.copyrightConfirmed === false
      ) {
        res.status(400).json({
          error: 'Please confirm copyright ownership and NearNest content guidelines before submitting a product video.',
        });
        return;
      }

      const validPostTypes: PromotionalPostType[] = ['Offer', 'Discount Campaign', 'New Arrival', 'Product Video'];
      const promotion = await db.updatePromotionalPost(
        req.params.promoId,
        shop!.id,
        req.sessionUser!.id,
        {
          postType: validPostTypes.includes(req.body?.postType) ? req.body.postType : undefined,
          mediaType:
            req.body?.mediaType === 'video' || req.body?.mediaType === 'image'
              ? req.body.mediaType
              : undefined,
          mediaUrl: typeof req.body?.mediaUrl === 'string' ? req.body.mediaUrl : undefined,
          productName: typeof req.body?.productName === 'string' ? req.body.productName : undefined,
          description: typeof req.body?.description === 'string' ? req.body.description : undefined,
          price: typeof req.body?.price === 'string' ? req.body.price : undefined,
          discountText: typeof req.body?.discountText === 'string' ? req.body.discountText : undefined,
          promoCode: typeof req.body?.promoCode === 'string' ? req.body.promoCode : undefined,
          expiresAt: typeof req.body?.expiresAt === 'string' ? req.body.expiresAt : undefined,
          businessLocation:
            typeof req.body?.businessLocation === 'string' ? req.body.businessLocation : undefined,
          categoryId: typeof req.body?.categoryId === 'string' ? req.body.categoryId : undefined,
          categoryName: typeof req.body?.categoryName === 'string' ? req.body.categoryName : undefined,
          linkedProductId:
            req.body?.linkedProductId === null
              ? null
              : typeof req.body?.linkedProductId === 'string'
              ? req.body.linkedProductId.trim() || null
              : undefined,
          linkedProductName: typeof req.body?.linkedProductName === 'string' ? req.body.linkedProductName : undefined,
          copyrightConfirmed:
            typeof req.body?.copyrightConfirmed === 'boolean' ? req.body.copyrightConfirmed : undefined,
          submitForModeration: Boolean(req.body?.submitForModeration),
          revertToDraft: Boolean(req.body?.revertToDraft),
        }
      );

      if (!promotion) {
        res.status(404).json({ error: 'Promotional post not found' });
        return;
      }
      res.json({ promotion });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to update promotional post' });
    }
  });

  app.delete('/api/vendor/shops/:id/promotions/:promoId', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const shop = await db.getShopById(req.params.id, true);
      const gate = requireVerifiedActiveVendorShop(shop, req.sessionUser!.id, 'delete promotional posts');
      if (!gate.ok) {
        res.status(gate.status).json({ error: gate.error });
        return;
      }
      const deleted = await db.deletePromotionalPost(req.params.promoId, shop!.id, req.sessionUser!.id);
      if (!deleted) {
        res.status(404).json({ error: 'Promotional post not found' });
        return;
      }
      res.json({ deleted: true });
    } catch {
      res.status(500).json({ error: 'Failed to delete promotional post' });
    }
  });

  // ---------------- FILE UPLOAD (VENDORS & ADMINS ONLY) ----------------

  app.post('/api/upload', requireAuth, requireVendorOrAdmin, upload.single('image'), async (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'No image file provided' });
        return;
      }
      if (!isValidMediaMagicBytes(req.file.buffer, req.file.mimetype)) {
        res.status(400).json({ error: 'Uploaded image file content does not match its declared MIME type' });
        return;
      }
      const ext = ALLOWED_MIME_EXT[req.file.mimetype] || '.jpg';
      const safeName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;

      const supaUrl = await db.uploadFileToSupabaseStorage(
        req.file.buffer,
        safeName,
        req.file.mimetype
      );
      if (supaUrl) {
        res.status(201).json({ imageUrl: supaUrl });
        return;
      }

      const destPath = path.resolve(UPLOADS_DIR, safeName);
      if (!destPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload destination' });
        return;
      }
      fs.writeFileSync(destPath, req.file.buffer);
      res.status(201).json({ imageUrl: `/uploads/${safeName}` });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Image upload failed' });
    }
  });

  app.post('/api/upload-media', requireAuth, requireVendorOrAdmin, mediaUpload.single('file'), async (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'No media file provided' });
        return;
      }
      const meta = ALLOWED_MEDIA_MIME_EXT[req.file.mimetype];
      if (!meta || !isValidMediaMagicBytes(req.file.buffer, req.file.mimetype)) {
        res.status(400).json({
          error: 'Invalid or corrupted media file. Upload a valid JPG, PNG, WebP, GIF image or MP4, WebM, MOV video.',
        });
        return;
      }

      const safeName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${meta.ext}`;
      const supaUrl = await db.uploadFileToSupabaseStorage(
        req.file.buffer,
        safeName,
        req.file.mimetype
      );
      if (supaUrl) {
        res.status(201).json({ mediaUrl: supaUrl, mediaType: meta.mediaType });
        return;
      }

      const destPath = path.resolve(UPLOADS_DIR, safeName);
      if (!destPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload destination' });
        return;
      }
      fs.writeFileSync(destPath, req.file.buffer);
      res.status(201).json({ mediaUrl: `/uploads/${safeName}`, mediaType: meta.mediaType });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Media upload failed' });
    }
  });

  // ---------------- ADMIN PROTECTED ROUTES (ADMIN ROLE ONLY + AUDIT LOGS) ----------------

  app.get('/api/admin/stats', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const [stats, facets] = await Promise.all([
        db.getAdminDashboardStats(),
        db.getAdminFilterFacets(),
      ]);
      res.json({ stats, facets });
    } catch {
      res.status(500).json({ error: 'Failed to load admin statistics' });
    }
  });

  app.get('/api/admin/analytics', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const analytics = await db.getAdminPlatformAnalytics();
      res.json(analytics);
    } catch {
      res.status(500).json({ error: 'Failed to load platform analytics' });
    }
  });

  app.get('/api/admin/alerts', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const alerts = await db.listAdminSuspiciousAlerts();
      res.json({ alerts });
    } catch {
      res.status(500).json({ error: 'Failed to load suspicious account alerts' });
    }
  });

  app.get('/api/admin/businesses', requireAuth, requireAdmin, async (req, res) => {
    try {
      const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
      const pageSize = Math.min(100, Math.max(1, parseInt(String(req.query.pageSize || '25'), 10) || 25));
      const result = await db.listShopsPaginated({
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        category: typeof req.query.category === 'string' ? req.query.category : undefined,
        city: typeof req.query.city === 'string' ? req.query.city : undefined,
        dataSource: typeof req.query.dataSource === 'string' ? req.query.dataSource : undefined,
        verificationStatus:
          typeof req.query.verificationStatus === 'string' ? req.query.verificationStatus : undefined,
        sortBy:
          req.query.sortBy === 'name' ||
          req.query.sortBy === 'offers' ||
          req.query.sortBy === 'featured'
            ? req.query.sortBy
            : 'newest',
        includeAllStatuses: true,
        page,
        pageSize,
      });
      res.json(result);
    } catch {
      res.status(500).json({ error: 'Failed to load businesses directory' });
    }
  });

  app.post('/api/admin/businesses/bulk-status', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const ids: string[] = Array.isArray(req.body?.ids)
        ? [...new Set<string>(req.body.ids.map((id: any) => String(id || '').trim()).filter(Boolean))]
        : [];
      const status = req.body?.status;
      const reviewedConfirmed = req.body?.reviewedConfirmed === true;

      if (ids.length === 0) {
        res.status(400).json({ error: 'Please select at least one business record' });
        return;
      }
      if (ids.length > 200) {
        res.status(400).json({ error: 'Bulk operations support up to 200 selected records at a time' });
        return;
      }
      if (!['active', 'rejected', 'suspended', 'pending', 'inactive'].includes(status)) {
        res.status(400).json({ error: 'Invalid target business status' });
        return;
      }
      if (!reviewedConfirmed) {
        res.status(400).json({
          error: 'Bulk moderation requires reviewing the selected records and confirming your review',
        });
        return;
      }

      const result = await db.bulkUpdateShopStatus(ids, status as ShopStatus);
      await db.createAuditLog({
        adminId: req.sessionUser!.id,
        adminEmail: req.sessionUser!.email,
        action: status === 'active' ? 'BULK_APPROVE_BUSINESSES' : 'BULK_UPDATE_BUSINESS_STATUS',
        targetType: 'businesses',
        targetId: `${result.updatedCount}_records`,
        summary: `Bulk updated ${result.updatedCount} reviewed business records to "${status}" (${result.failedCount} failed, ${result.skippedCount} skipped)`,
      });

      res.json({ ...result, status });
    } catch {
      res.status(500).json({ error: 'Failed to execute bulk business status update' });
    }
  });

  app.get('/api/admin/overview', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const [stats, facets, shops, categories, customers, vendors, enquiries, reviews, reports, auditLogs] =
        await Promise.all([
          db.getAdminDashboardStats(),
          db.getAdminFilterFacets(),
          db.listShops({ includeAllStatuses: true, limit: 50 }),
          db.listCategories(),
          db.listUsersByRole('customer'),
          db.listUsersByRole('vendor'),
          db.listEnquiries({}),
          db.listAllReviews(),
          db.listReports(),
          db.listAuditLogs(100),
        ]);
      res.json({
        stats,
        facets,
        shops,
        categories,
        customers,
        vendors,
        enquiries,
        reviews,
        reports,
        auditLogs,
      });
    } catch {
      res.status(500).json({ error: 'Failed to load admin overview' });
    }
  });

  app.post('/api/admin/shops', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const check = validateShopPayload(req.body, true);
      if (!check.valid) {
        res.status(400).json({ error: check.error });
        return;
      }
      const statusOverride: ShopStatus = check.data.status || 'active';
      const shop = await db.createShop(check.data, { statusOverride });
      await db.createAuditLog({
        adminId: req.sessionUser!.id,
        adminEmail: req.sessionUser!.email,
        action: 'CREATE_SHOP',
        targetType: 'shop',
        targetId: shop.id,
        summary: `Created shop "${shop.name}" (${shop.status})`,
      });
      res.status(201).json({ shop });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to add shop' });
    }
  });

  app.get('/api/admin/businesses-schema', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const schema = await db.inspectBusinessesSchema();
      res.json(schema);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to inspect public.businesses schema' });
    }
  });

  app.post(
    '/api/admin/import-geojson/preview',
    requireAuth,
    requireAdmin,
    geojsonUpload.single('file'),
    async (req: AuthedRequest, res) => {
      try {
        let geojsonPayload: any = null;
        if (req.file) {
          const rawText = req.file.buffer.toString('utf8');
          geojsonPayload = JSON.parse(rawText);
        } else if (req.body?.geojson !== undefined) {
          geojsonPayload =
            typeof req.body.geojson === 'string' ? JSON.parse(req.body.geojson) : req.body.geojson;
        } else if (
          req.body &&
          (req.body.type === 'FeatureCollection' ||
            req.body.type === 'Feature' ||
            Array.isArray(req.body))
        ) {
          geojsonPayload = req.body;
        }

        if (!geojsonPayload) {
          res.status(400).json({ error: 'Please upload a .geojson or .json file, or provide GeoJSON data.' });
          return;
        }

        const preview = await db.previewOsmGeoJson(geojsonPayload);
        res.json(preview);
      } catch (err: any) {
        const msg =
          err instanceof SyntaxError
            ? 'Invalid JSON syntax in GeoJSON file'
            : err?.message || 'Failed to parse GeoJSON preview';
        res.status(400).json({ error: msg });
      }
    }
  );

  app.post(
    '/api/admin/import-geojson',
    requireAuth,
    requireAdmin,
    geojsonUpload.single('file'),
    async (req: AuthedRequest, res) => {
      try {
        if (Array.isArray(req.body?.items)) {
          const rawItems = req.body.items as any[];
          if (rawItems.length === 0) {
            res.status(400).json({ error: 'Please select at least one shop to import.' });
            return;
          }
          const items: OsmSelectableItemInput[] = rawItems.map((raw) => ({
            elementType: typeof raw?.elementType === 'string' ? raw.elementType : '',
            elementId: typeof raw?.elementId === 'string' ? raw.elementId : '',
            osmId: typeof raw?.osmId === 'string' ? raw.osmId : '',
            name: typeof raw?.name === 'string' ? raw.name : '',
            category: typeof raw?.category === 'string' ? raw.category : '',
            address: typeof raw?.address === 'string' ? raw.address : '',
            city: typeof raw?.city === 'string' ? raw.city : '',
            district: typeof raw?.district === 'string' ? raw.district : '',
            state: typeof raw?.state === 'string' ? raw.state : '',
            area: typeof raw?.area === 'string' ? raw.area : '',
            pincode: typeof raw?.pincode === 'string' ? raw.pincode : '',
            phone: typeof raw?.phone === 'string' ? raw.phone : '',
            website: typeof raw?.website === 'string' ? raw.website : '',
            openingHours: typeof raw?.openingHours === 'string' ? raw.openingHours : '',
            latitude: raw?.latitude ?? null,
            longitude: raw?.longitude ?? null,
            description: typeof raw?.description === 'string' ? raw.description : '',
            imageUrl: typeof raw?.imageUrl === 'string' ? raw.imageUrl : '',
          }));

          const result = await db.importSelectedOsmShops(items);

          await db.createAuditLog({
            adminId: req.sessionUser!.id,
            adminEmail: req.sessionUser!.email,
            action: 'IMPORT_OSM_GEOJSON',
            targetType: 'businesses',
            targetId: 'osm-import',
            summary: `Imported ${result.importedCount} selected OSM shops as pending (${result.failedCount} failed, ${result.skippedDuplicates} duplicates skipped)`,
          });

          res.status(result.importedCount > 0 ? 201 : 200).json(result);
          return;
        }

        let geojsonPayload: any = null;
        if (req.file) {
          const rawText = req.file.buffer.toString('utf8');
          geojsonPayload = JSON.parse(rawText);
        } else if (req.body?.geojson !== undefined) {
          geojsonPayload =
            typeof req.body.geojson === 'string' ? JSON.parse(req.body.geojson) : req.body.geojson;
        } else if (req.body && (req.body.type === 'FeatureCollection' || req.body.type === 'Feature')) {
          geojsonPayload = req.body;
        }

        if (!geojsonPayload) {
          res.status(400).json({ error: 'Please upload a .geojson file or provide GeoJSON data.' });
          return;
        }

        let defaultsObj: any = {};
        if (typeof req.body?.defaults === 'string') {
          try {
            defaultsObj = JSON.parse(req.body.defaults);
          } catch {
            defaultsObj = {};
          }
        } else if (req.body?.defaults && typeof req.body.defaults === 'object') {
          defaultsObj = req.body.defaults;
        } else {
          defaultsObj = {
            city: req.body?.city,
            area: req.body?.area,
            district: req.body?.district,
            state: req.body?.state,
            pinCode: req.body?.pinCode,
            fallbackCategory: req.body?.fallbackCategory,
          };
        }

        const result = await db.importOsmGeoJson(geojsonPayload, {
          city: typeof defaultsObj.city === 'string' ? defaultsObj.city.trim() : '',
          area: typeof defaultsObj.area === 'string' ? defaultsObj.area.trim() : '',
          district: typeof defaultsObj.district === 'string' ? defaultsObj.district.trim() : '',
          state: typeof defaultsObj.state === 'string' ? defaultsObj.state.trim() : '',
          pinCode: typeof defaultsObj.pinCode === 'string' ? defaultsObj.pinCode.trim() : '',
          fallbackCategory:
            typeof defaultsObj.fallbackCategory === 'string'
              ? defaultsObj.fallbackCategory.trim()
              : '',
        });

        await db.createAuditLog({
          adminId: req.sessionUser!.id,
          adminEmail: req.sessionUser!.email,
          action: 'IMPORT_OSM_GEOJSON',
          targetType: 'businesses',
          targetId: 'osm-import',
          summary: `Imported ${result.importedCount} OSM businesses as pending (${result.failedCount} failed, ${result.skippedDuplicates} duplicates, ${result.skippedUnnamed} unnamed skipped)`,
        });

        res.status(result.importedCount > 0 ? 201 : 200).json(result);
      } catch (err: any) {
        const msg =
          err instanceof SyntaxError
            ? 'Invalid JSON syntax in GeoJSON file'
            : err?.message || 'Failed to import OpenStreetMap GeoJSON';
        res.status(400).json({ error: msg });
      }
    }
  );

  app.put('/api/admin/shops/:id', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const check = validateShopPayload(req.body, true);
      if (!check.valid) {
        res.status(400).json({ error: check.error });
        return;
      }
      const shop = await db.updateShop(req.params.id, check.data);
      if (!shop) {
        res.status(404).json({ error: 'Shop not found' });
        return;
      }
      await db.createAuditLog({
        adminId: req.sessionUser!.id,
        adminEmail: req.sessionUser!.email,
        action: 'UPDATE_SHOP',
        targetType: 'shop',
        targetId: shop.id,
        summary: `Updated shop details for "${shop.name}"`,
      });
      res.json({ shop });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to update shop' });
    }
  });

  app.patch('/api/admin/shops/:id/status', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const status = req.body?.status;
      if (!['active', 'inactive', 'pending', 'rejected', 'suspended'].includes(status)) {
        res.status(400).json({ error: 'Invalid shop status' });
        return;
      }
      const existing = await db.getShopById(req.params.id, true);
      const shop = await db.updateShopStatus(req.params.id, status as ShopStatus);
      if (!shop) {
        res.status(404).json({ error: 'Shop not found' });
        return;
      }

      if (status === 'active' && shop.ownerId) {
        await db.promoteCustomerToVendor(shop.ownerId);
      }

      const action =
        existing?.status === 'pending' && status === 'active'
          ? 'APPROVE_VENDOR_APPLICATION'
          : existing?.status === 'pending' && status === 'rejected'
          ? 'REJECT_VENDOR_APPLICATION'
          : 'UPDATE_SHOP_STATUS';

      await db.createAuditLog({
        adminId: req.sessionUser!.id,
        adminEmail: req.sessionUser!.email,
        action,
        targetType: 'shop',
        targetId: shop.id,
        summary: `Changed "${shop.name}" listing status from ${existing?.status || 'unknown'} to ${status} (ownership preserved as ${shop.ownershipStatus})`,
      });

      res.json({ shop });
    } catch {
      res.status(500).json({ error: 'Failed to update shop status' });
    }
  });

  // Module 3: Admin Ownership Status & Verification Claims Moderation
  app.get('/api/admin/shops/:id/verification-history', requireAuth, requireAdmin, async (req, res) => {
    try {
      const history = await db.listVerificationHistory(req.params.id);
      res.json({ history });
    } catch {
      res.status(500).json({ error: 'Failed to load verification history' });
    }
  });

  app.patch('/api/admin/shops/:id/ownership-status', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const validStatuses: OwnershipStatus[] = [
        'Unclaimed',
        'Claim requested',
        'Verification Pending',
        'Verified',
        'Verification Rejected',
        'Suspended',
      ];
      const ownershipStatus = req.body?.ownershipStatus as OwnershipStatus;
      if (!validStatuses.includes(ownershipStatus)) {
        res.status(400).json({ error: 'Invalid ownership verification status' });
        return;
      }

      const existing = await db.getShopById(req.params.id, true);
      const shop = await db.adminUpdateBusinessOwnershipStatus(req.params.id, {
        ownershipStatus,
        ownerUserId: typeof req.body?.ownerUserId === 'string' ? req.body.ownerUserId : undefined,
        adminId: req.sessionUser!.id,
        note: typeof req.body?.note === 'string' ? req.body.note : undefined,
      });

      if (!shop) {
        res.status(404).json({ error: 'Shop not found' });
        return;
      }

      await db.createAuditLog({
        adminId: req.sessionUser!.id,
        adminEmail: req.sessionUser!.email,
        action: 'UPDATE_OWNERSHIP_STATUS',
        targetType: 'shop',
        targetId: shop.id,
        summary: `Updated "${shop.name}" ownership status from ${existing?.ownershipStatus || 'unknown'} to ${shop.ownershipStatus}`,
      });

      res.json({ shop });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to update ownership status' });
    }
  });

  app.get('/api/admin/ownership-claims', requireAuth, requireAdmin, async (req, res) => {
    try {
      const claims = await db.listAdminOwnershipClaims({
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
      });
      res.json({ claims });
    } catch {
      res.status(500).json({ error: 'Failed to load ownership claims' });
    }
  });

  app.patch('/api/admin/ownership-claims/:id/review', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const decision =
        req.body?.decision === 'Verified' ||
        req.body?.decision === 'Verification Rejected' ||
        req.body?.decision === 'Verification Pending'
          ? req.body.decision
          : null;
      if (!decision) {
        res.status(400).json({
          error: 'Decision must be "Verified", "Verification Rejected", or "Verification Pending"',
        });
        return;
      }

      const result = await db.reviewOwnershipClaim(req.params.id, {
        decision,
        adminId: req.sessionUser!.id,
        adminNote: typeof req.body?.adminNote === 'string' ? req.body.adminNote : '',
        alsoActivateListing: Boolean(req.body?.alsoActivateListing),
      });

      if (!result) {
        res.status(404).json({ error: 'Ownership verification claim not found' });
        return;
      }

      await db.createAuditLog({
        adminId: req.sessionUser!.id,
        adminEmail: req.sessionUser!.email,
        action: 'REVIEW_OWNERSHIP_CLAIM',
        targetType: 'ownership_claim',
        targetId: result.claim.id,
        summary: `${decision} ownership claim for "${result.claim.shopName}" submitted by ${result.claim.vendorEmail}${
          req.body?.alsoActivateListing && decision === 'Verified' ? ' (also activated listing)' : ''
        }`,
      });

      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to review ownership claim' });
    }
  });

  // Module 4: Admin Promotional Content Moderation
  app.get('/api/admin/promotions', requireAuth, requireAdmin, async (req, res) => {
    try {
      const promotions = await db.listAdminPromotions({
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        postType: typeof req.query.postType === 'string' ? req.query.postType : undefined,
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
      });
      res.json({ promotions });
    } catch {
      res.status(500).json({ error: 'Failed to load promotional content queue' });
    }
  });

  app.patch('/api/admin/promotions/:id/moderate', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const status =
        req.body?.status === 'Published' ||
        req.body?.status === 'Rejected' ||
        req.body?.status === 'Expired'
          ? req.body.status
          : null;
      if (!status) {
        res.status(400).json({ error: 'Moderation status must be Published, Rejected, or Expired' });
        return;
      }

      const promotion = await db.adminModeratePromotion(req.params.id, {
        status,
        moderationNote: typeof req.body?.moderationNote === 'string' ? req.body.moderationNote : '',
        adminId: req.sessionUser!.id,
      });

      if (!promotion) {
        res.status(404).json({ error: 'Promotional post not found' });
        return;
      }

      await db.createAuditLog({
        adminId: req.sessionUser!.id,
        adminEmail: req.sessionUser!.email,
        action: 'MODERATE_PROMOTIONAL_POST',
        targetType: 'promotional_post',
        targetId: promotion.id,
        summary: `Set promotion "${promotion.productName}" (${promotion.shopName}) status to ${promotion.status}`,
      });

      res.json({ promotion });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to moderate promotional post' });
    }
  });

  app.patch('/api/admin/shops/:id/featured', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const shop = await db.toggleShopFeatured(req.params.id);
      if (!shop) {
        res.status(404).json({ error: 'Shop not found' });
        return;
      }
      await db.createAuditLog({
        adminId: req.sessionUser!.id,
        adminEmail: req.sessionUser!.email,
        action: 'TOGGLE_FEATURED_SHOP',
        targetType: 'shop',
        targetId: shop.id,
        summary: `${shop.featured ? 'Marked' : 'Removed'} "${shop.name}" as featured`,
      });
      res.json({ shop });
    } catch {
      res.status(500).json({ error: 'Failed to update featured flag' });
    }
  });

  app.delete('/api/admin/shops/:id', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const existing = await db.getShopById(req.params.id, true);
      const deleted = await db.deleteShop(req.params.id);
      if (!deleted) {
        res.status(404).json({ error: 'Shop not found' });
        return;
      }
      await db.createAuditLog({
        adminId: req.sessionUser!.id,
        adminEmail: req.sessionUser!.email,
        action: 'DELETE_SHOP',
        targetType: 'shop',
        targetId: req.params.id,
        summary: `Permanently deleted shop "${existing?.name || req.params.id}"`,
      });
      res.json({ deleted: true });
    } catch {
      res.status(500).json({ error: 'Failed to delete shop' });
    }
  });

  app.post('/api/admin/shops/:id/products', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const shop = await db.getShopById(req.params.id, true);
      if (!shop) {
        res.status(404).json({ error: 'Shop not found' });
        return;
      }
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const price = typeof req.body?.price === 'string' ? req.body.price.trim() : '';
      if (!name || !price) {
        res.status(400).json({ error: 'Product name and price are required' });
        return;
      }
      const product = await db.createProduct(shop.id, {
        name,
        price,
        priceAmount:
          req.body?.priceAmount !== undefined && req.body?.priceAmount !== null
            ? Number(req.body.priceAmount)
            : null,
        brand: typeof req.body?.brand === 'string' ? req.body.brand : '',
        unit: typeof req.body?.unit === 'string' ? req.body.unit : '',
        stockQty:
          req.body?.stockQty !== undefined && req.body?.stockQty !== null
            ? Number(req.body.stockQty)
            : undefined,
        sku: typeof req.body?.sku === 'string' ? req.body.sku : '',
        description: typeof req.body?.description === 'string' ? req.body.description : '',
        category: typeof req.body?.category === 'string' ? req.body.category : shop.categoryName,
        availability: req.body?.availability,
        imageUrl: typeof req.body?.imageUrl === 'string' ? req.body.imageUrl : '',
      });
      await db.createAuditLog({
        adminId: req.sessionUser!.id,
        adminEmail: req.sessionUser!.email,
        action: 'ADD_PRODUCT',
        targetType: 'product',
        targetId: product.id,
        summary: `Added product "${product.name}" to "${shop.name}"`,
      });
      res.status(201).json({ product });
    } catch {
      res.status(400).json({ error: 'Failed to add product' });
    }
  });

  app.put('/api/admin/products/:productId', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const price = typeof req.body?.price === 'string' ? req.body.price.trim() : '';
      if (!name || !price) {
        res.status(400).json({ error: 'Product name and price are required' });
        return;
      }
      const product = await db.updateProduct(req.params.productId, null, {
        name,
        price,
        description: typeof req.body?.description === 'string' ? req.body.description : '',
        category: typeof req.body?.category === 'string' ? req.body.category : 'General',
        availability: req.body?.availability,
        imageUrl: typeof req.body?.imageUrl === 'string' ? req.body.imageUrl : '',
      });
      if (!product) {
        res.status(404).json({ error: 'Product not found' });
        return;
      }
      await db.createAuditLog({
        adminId: req.sessionUser!.id,
        adminEmail: req.sessionUser!.email,
        action: 'UPDATE_PRODUCT',
        targetType: 'product',
        targetId: product.id,
        summary: `Updated product "${product.name}"`,
      });
      res.json({ product });
    } catch {
      res.status(400).json({ error: 'Failed to update product' });
    }
  });

  app.delete('/api/admin/products/:productId', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const deleted = await db.deleteProduct(req.params.productId, null);
      if (!deleted) {
        res.status(404).json({ error: 'Product not found' });
        return;
      }
      await db.createAuditLog({
        adminId: req.sessionUser!.id,
        adminEmail: req.sessionUser!.email,
        action: 'DELETE_PRODUCT',
        targetType: 'product',
        targetId: req.params.productId,
        summary: `Deleted product ${req.params.productId}`,
      });
      res.json({ deleted: true });
    } catch {
      res.status(500).json({ error: 'Failed to delete product' });
    }
  });

  app.post('/api/admin/categories', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      if (name.length < 2 || name.length > 60) {
        res.status(400).json({ error: 'Category name must be between 2 and 60 characters' });
        return;
      }
      const category = await db.createCategory({
        name,
        icon: typeof req.body?.icon === 'string' ? req.body.icon : 'storefront',
        description: typeof req.body?.description === 'string' ? req.body.description : '',
      });
      await db.createAuditLog({
        adminId: req.sessionUser!.id,
        adminEmail: req.sessionUser!.email,
        action: 'CREATE_CATEGORY',
        targetType: 'category',
        targetId: category.id,
        summary: `Created business category "${category.name}"`,
      });
      res.status(201).json({ category });
    } catch {
      res.status(400).json({ error: 'Category name already exists or is invalid' });
    }
  });

  app.put('/api/admin/categories/:id', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      if (name.length < 2 || name.length > 60) {
        res.status(400).json({ error: 'Category name must be between 2 and 60 characters' });
        return;
      }
      const category = await db.updateCategory(req.params.id, {
        name,
        icon: typeof req.body?.icon === 'string' ? req.body.icon : 'storefront',
        description: typeof req.body?.description === 'string' ? req.body.description : '',
      });
      if (!category) {
        res.status(404).json({ error: 'Category not found' });
        return;
      }
      await db.createAuditLog({
        adminId: req.sessionUser!.id,
        adminEmail: req.sessionUser!.email,
        action: 'UPDATE_CATEGORY',
        targetType: 'category',
        targetId: category.id,
        summary: `Updated business category "${category.name}"`,
      });
      res.json({ category });
    } catch {
      res.status(400).json({ error: 'Failed to update category' });
    }
  });

  app.delete('/api/admin/categories/:id', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const existing = await db.getCategoryById(req.params.id);
      const result = await db.deleteCategory(req.params.id);
      if (!result.deleted) {
        res.status(400).json({ error: result.reason || 'Could not delete category' });
        return;
      }
      await db.createAuditLog({
        adminId: req.sessionUser!.id,
        adminEmail: req.sessionUser!.email,
        action: 'DELETE_CATEGORY',
        targetType: 'category',
        targetId: req.params.id,
        summary: `Deleted business category "${existing?.name || req.params.id}"`,
      });
      res.json({ deleted: true });
    } catch {
      res.status(500).json({ error: 'Failed to delete category' });
    }
  });

  const handleToggleUserStatus = async (req: AuthedRequest, res: Response) => {
    try {
      const user = await db.toggleUserStatus(req.params.id);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }
      await db.createAuditLog({
        adminId: req.sessionUser!.id,
        adminEmail: req.sessionUser!.email,
        action: user.status === 'Suspended' ? 'SUSPEND_USER' : 'ACTIVATE_USER',
        targetType: 'profile',
        targetId: user.id,
        summary: `${user.status === 'Suspended' ? 'Suspended' : 'Activated'} ${user.role} account ${user.email}`,
      });
      res.json({ user });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to update account status' });
    }
  };

  app.patch('/api/admin/users/:id/toggle', requireAuth, requireAdmin, handleToggleUserStatus);
  app.patch('/api/admin/customers/:id/toggle', requireAuth, requireAdmin, handleToggleUserStatus);

  app.patch('/api/admin/reviews/:id', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const status = req.body?.status as ReviewStatus;
      if (!['Published', 'Hidden', 'Removed'].includes(status)) {
        res.status(400).json({ error: 'Invalid review moderation status' });
        return;
      }
      const moderationNote =
        typeof req.body?.moderationNote === 'string' ? req.body.moderationNote : '';
      const review = await db.moderateReview(req.params.id, status, moderationNote);
      if (!review) {
        res.status(404).json({ error: 'Review not found' });
        return;
      }
      await db.createAuditLog({
        adminId: req.sessionUser!.id,
        adminEmail: req.sessionUser!.email,
        action: 'MODERATE_REVIEW',
        targetType: 'review',
        targetId: review.id,
        summary: `Set review on "${review.shopName}" by ${review.customerName} to ${status}`,
      });
      res.json({ review });
    } catch {
      res.status(500).json({ error: 'Failed to moderate review' });
    }
  });

  app.patch('/api/admin/reports/:id', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const status = req.body?.status as ReportStatus;
      if (!['Open', 'Under Review', 'Resolved', 'Dismissed'].includes(status)) {
        res.status(400).json({ error: 'Invalid report status' });
        return;
      }
      const adminNote = typeof req.body?.adminNote === 'string' ? req.body.adminNote : '';
      const report = await db.updateReportStatus(
        req.params.id,
        status,
        adminNote,
        req.sessionUser!.id
      );
      if (!report) {
        res.status(404).json({ error: 'Report not found' });
        return;
      }
      await db.createAuditLog({
        adminId: req.sessionUser!.id,
        adminEmail: req.sessionUser!.email,
        action: 'UPDATE_REPORT_STATUS',
        targetType: 'report',
        targetId: report.id,
        summary: `Updated report "${report.reason}" (${report.shopName || 'Platform'}) to ${status}`,
      });
      res.json({ report });
    } catch {
      res.status(500).json({ error: 'Failed to update report' });
    }
  });

  const allowedDataQualityIssues: DataQualityIssueType[] = [
    'all',
    'complete',
    'incomplete',
    'needs_investigation',
    'ready_for_review',
    'invalid_coordinates',
    'invalid_names',
    'outdated_listings',
    'incomplete_categories',
    'missing_address',
    'missing_city',
    'missing_district',
    'missing_state',
    'missing_pincode',
    'missing_phone',
    'missing_website',
    'missing_opening_hours',
    'missing_coordinates',
    'missing_category',
  ];

  const escapeCsvCell = (value: unknown): string => {
    if (value === null || value === undefined) return '';
    let str = String(value);
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  app.get('/api/admin/data-quality', requireAuth, requireAdmin, async (req, res) => {
    try {
      const rawIssue = typeof req.query.issueType === 'string' ? req.query.issueType : 'all';
      const issueType = allowedDataQualityIssues.includes(rawIssue as DataQualityIssueType)
        ? (rawIssue as DataQualityIssueType)
        : 'all';
      const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
      const pageSize = Math.min(100, Math.max(1, parseInt(String(req.query.pageSize || '25'), 10) || 25));

      const result = await db.getDataQualityOverviewAndList({
        issueType,
        dataSource: typeof req.query.dataSource === 'string' ? req.query.dataSource : undefined,
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
        page,
        pageSize,
      });
      res.json(result);
    } catch {
      res.status(500).json({ error: 'Failed to load data quality overview' });
    }
  });

  app.post(
    '/api/admin/data-quality/investigation',
    requireAuth,
    requireAdmin,
    async (req: AuthedRequest, res) => {
      try {
        const ids: string[] = Array.isArray(req.body?.ids)
          ? [...new Set<string>(req.body.ids.map((id: any) => String(id || '').trim()).filter(Boolean))]
          : [];
        if (ids.length === 0) {
          res.status(400).json({ error: 'Please select at least one business record' });
          return;
        }
        if (ids.length > 200) {
          res.status(400).json({ error: 'Up to 200 records can be updated at a time' });
          return;
        }
        const needsInvestigation = Boolean(req.body?.needsInvestigation);
        const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 500) : '';

        const result = await db.setBusinessInvestigationFlag(ids, needsInvestigation, note);
        await db.createAuditLog({
          adminId: req.sessionUser!.id,
          adminEmail: req.sessionUser!.email,
          action: needsInvestigation ? 'FLAG_NEEDS_INVESTIGATION' : 'CLEAR_INVESTIGATION_FLAG',
          targetType: 'businesses',
          targetId: `${result.updatedCount}_records`,
          summary: `${needsInvestigation ? 'Flagged' : 'Cleared investigation flag on'} ${result.updatedCount} business record(s)${note ? ` (note: ${note})` : ''}`,
        });
        res.json({ ...result, needsInvestigation });
      } catch (err: any) {
        res.status(400).json({ error: err?.message || 'Failed to update investigation flag' });
      }
    }
  );

  app.post(
    '/api/admin/data-quality/bulk-edit',
    requireAuth,
    requireAdmin,
    async (req: AuthedRequest, res) => {
      try {
        const ids: string[] = Array.isArray(req.body?.ids)
          ? [...new Set<string>(req.body.ids.map((id: any) => String(id || '').trim()).filter(Boolean))]
          : [];
        if (ids.length === 0) {
          res.status(400).json({ error: 'Please select at least one business record to edit' });
          return;
        }
        if (ids.length > 200) {
          res.status(400).json({ error: 'Bulk editing supports up to 200 selected records at a time' });
          return;
        }

        const pinCode = typeof req.body?.pinCode === 'string' ? req.body.pinCode.trim() : undefined;
        if (pinCode !== undefined && pinCode !== '' && !/^[a-zA-Z0-9\-\s]{3,12}$/.test(pinCode)) {
          res.status(400).json({ error: 'Please enter a valid PIN / postal code (3–12 characters)' });
          return;
        }

        const websiteRaw = typeof req.body?.website === 'string' ? req.body.website.trim() : undefined;
        if (websiteRaw !== undefined && websiteRaw !== '' && !/^https?:\/\//i.test(websiteRaw)) {
          res.status(400).json({ error: 'Website URL must start with http:// or https://' });
          return;
        }

        const payload = {
          ids,
          categoryId:
            typeof req.body?.categoryId === 'string' && req.body.categoryId.trim()
              ? req.body.categoryId.trim()
              : undefined,
          area: typeof req.body?.area === 'string' ? req.body.area : undefined,
          city: typeof req.body?.city === 'string' ? req.body.city : undefined,
          district: typeof req.body?.district === 'string' ? req.body.district : undefined,
          state: typeof req.body?.state === 'string' ? req.body.state : undefined,
          pinCode,
          openingHours:
            typeof req.body?.openingHours === 'string' ? req.body.openingHours : undefined,
          website: websiteRaw,
          needsInvestigation:
            typeof req.body?.needsInvestigation === 'boolean'
              ? req.body.needsInvestigation
              : undefined,
          investigationNote:
            typeof req.body?.investigationNote === 'string'
              ? req.body.investigationNote.trim().slice(0, 500)
              : undefined,
        };

        const changedFieldNames = Object.entries(payload)
          .filter(([k, v]) => k !== 'ids' && v !== undefined)
          .map(([k]) => k);
        if (changedFieldNames.length === 0) {
          res.status(400).json({ error: 'Provide at least one field to update across selected records' });
          return;
        }

        const result = await db.bulkEditBusinesses(payload);
        await db.createAuditLog({
          adminId: req.sessionUser!.id,
          adminEmail: req.sessionUser!.email,
          action: 'BULK_EDIT_BUSINESSES',
          targetType: 'businesses',
          targetId: `${result.updatedCount}_records`,
          summary: `Bulk edited ${result.updatedCount} record(s) fields [${changedFieldNames.join(', ')}] (${result.failedCount} failed)`,
        });
        res.json(result);
      } catch (err: any) {
        res.status(400).json({ error: err?.message || 'Failed to bulk edit selected businesses' });
      }
    }
  );

  app.get('/api/admin/data-quality/export', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const rawIssue = typeof req.query.issueType === 'string' ? req.query.issueType : 'all';
      const issueType = allowedDataQualityIssues.includes(rawIssue as DataQualityIssueType)
        ? (rawIssue as DataQualityIssueType)
        : 'all';
      const dataSource = typeof req.query.dataSource === 'string' ? req.query.dataSource : undefined;
      const q = typeof req.query.q === 'string' ? req.query.q : undefined;

      const records = await db.getFilteredDataQualityForExport({
        issueType,
        dataSource,
        q,
        maxRows: 10000,
      });

      const headers = [
        'Business ID',
        'Business Name',
        'Category',
        'Listing Status',
        'Verification Status',
        'Quality Tier',
        'Completeness Score (%)',
        'Needs Investigation',
        'Investigation Note',
        'Missing Fields',
        'Invalid Coordinates',
        'Data Source',
        'OSM ID',
        'Address',
        'Area',
        'City',
        'District',
        'State',
        'PIN Code',
        'Phone',
        'Website',
        'Opening Hours',
        'Latitude',
        'Longitude',
        'Original Address',
        'Original Area',
        'Original City',
        'Original District',
        'Original State',
        'Original PIN Code',
        'Original Phone',
        'Original Website',
        'Original Opening Hours',
        'Original Latitude',
        'Original Longitude',
        'Original Snapshot Captured At',
      ];

      const lines = [headers.map(escapeCsvCell).join(',')];
      for (const s of records) {
        const orig = s.originalSnapshot;
        lines.push(
          [
            s.id,
            s.name,
            s.categoryName || 'Uncategorized',
            s.status,
            s.verificationStatus || 'pending',
            s.dataQualityStatus || 'Incomplete',
            s.completenessScore ?? 0,
            s.needsInvestigation ? 'Yes' : 'No',
            s.investigationNote || '',
            (s.missingFields || []).join('; '),
            s.hasInvalidCoordinates ? 'Yes' : 'No',
            s.dataSource || 'manual',
            s.osmId || '',
            s.location?.addressLine || '',
            s.location?.area || '',
            s.location?.city || '',
            s.location?.district || '',
            s.location?.state || '',
            s.location?.pinCode || '',
            s.mobileNumber || '',
            s.website || '',
            s.openingHours || '',
            s.location?.latitude ?? '',
            s.location?.longitude ?? '',
            orig ? orig.addressLine : s.location?.addressLine || '',
            orig ? orig.area : s.location?.area || '',
            orig ? orig.city : s.location?.city || '',
            orig ? orig.district : s.location?.district || '',
            orig ? orig.state : s.location?.state || '',
            orig ? orig.pinCode : s.location?.pinCode || '',
            orig ? orig.phone : s.mobileNumber || '',
            orig ? orig.website : s.website || '',
            orig ? orig.openingHours : s.openingHours || '',
            orig ? (orig.latitude ?? '') : (s.location?.latitude ?? ''),
            orig ? (orig.longitude ?? '') : (s.location?.longitude ?? ''),
            orig?.capturedAt || 'Unmodified original',
          ]
            .map(escapeCsvCell)
            .join(',')
        );
      }

      await db.createAuditLog({
        adminId: req.sessionUser!.id,
        adminEmail: req.sessionUser!.email,
        action: 'EXPORT_DATA_QUALITY_CSV',
        targetType: 'businesses',
        targetId: `${records.length}_records`,
        summary: `Exported ${records.length} business records (filter: ${issueType}${dataSource && dataSource !== 'all' ? `, source: ${dataSource}` : ''})`,
      });

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="nearnest-data-quality-${issueType}.csv"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(lines.join('\r\n'));
    } catch {
      res.status(500).json({ error: 'Failed to export CSV data' });
    }
  });

  app.post(
    '/api/admin/businesses/:id/geocode',
    requireAuth,
    requireAdmin,
    async (req: AuthedRequest, res) => {
      try {
        const shop = await db.getShopById(req.params.id, true);
        if (!shop) {
          res.status(404).json({ error: 'Business not found' });
          return;
        }

        const addressLine =
          typeof req.body?.addressLine === 'string'
            ? req.body.addressLine.trim()
            : shop.location?.addressLine || '';
        const area =
          typeof req.body?.area === 'string' ? req.body.area.trim() : shop.location?.area || '';
        const city =
          typeof req.body?.city === 'string' ? req.body.city.trim() : shop.location?.city || '';
        const district =
          typeof req.body?.district === 'string'
            ? req.body.district.trim()
            : shop.location?.district || '';
        const state =
          typeof req.body?.state === 'string' ? req.body.state.trim() : shop.location?.state || '';
        const pinCode =
          typeof req.body?.pinCode === 'string'
            ? req.body.pinCode.trim()
            : shop.location?.pinCode || '';

        const geoTokens = [area, city, district, state, pinCode].filter((t) => t.length >= 2);
        const hasReliableRef =
          (addressLine.length >= 4 && geoTokens.length >= 1) || geoTokens.length >= 2;

        if (!hasReliableRef) {
          res.status(400).json({
            error:
              'Geocoding requires a reliable location reference (street address with city/PIN, or at least two location fields such as City + State/PIN). Add reliable address details first.',
          });
          return;
        }

        const queryText = [addressLine, area, city, district, state, pinCode]
          .filter(Boolean)
          .join(', ');

        const searchUrl = new URL('https://nominatim.openstreetmap.org/search');
        searchUrl.searchParams.set('format', 'jsonv2');
        searchUrl.searchParams.set('addressdetails', '1');
        searchUrl.searchParams.set('limit', '3');
        searchUrl.searchParams.set('q', queryText);

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 6500);
        try {
          const geoRes = await fetch(searchUrl.toString(), {
            headers: {
              Accept: 'application/json',
              'User-Agent': 'NearNest-Admin-DataQuality/1.0',
            },
            signal: controller.signal,
          });
          if (!geoRes.ok) {
            res.status(502).json({ error: `Geocoding provider returned status ${geoRes.status}` });
            return;
          }
          const rawResults = (await geoRes.json()) as any[];
          const candidates: GeocodeCandidate[] = (Array.isArray(rawResults) ? rawResults : [])
            .map((item) => {
              const lat = Number(item?.lat);
              const lng = Number(item?.lon);
              if (
                !Number.isFinite(lat) ||
                !Number.isFinite(lng) ||
                lat < -90 ||
                lat > 90 ||
                lng < -180 ||
                lng > 180 ||
                (lat === 0 && lng === 0)
              ) {
                return null;
              }
              const addr = item?.address && typeof item.address === 'object' ? item.address : {};
              return {
                latitude: Number(lat.toFixed(6)),
                longitude: Number(lng.toFixed(6)),
                displayName: String(item?.display_name || ''),
                city: String(addr.city || addr.town || addr.village || ''),
                district: String(addr.county || addr.state_district || ''),
                state: String(addr.state || ''),
                pinCode: String(addr.postcode || ''),
              };
            })
            .filter((x): x is GeocodeCandidate => Boolean(x));

          res.json({ query: queryText, candidates });
        } finally {
          clearTimeout(timeout);
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          res.status(504).json({ error: 'Geocoding lookup timed out. Please try again.' });
          return;
        }
        res.status(500).json({ error: err?.message || 'Failed to run geocoding lookup' });
      }
    }
  );

  app.get('/api/admin/location-verification', requireAuth, requireAdmin, async (req, res) => {
    try {
      const allowedFilters: LocationVerificationFilter[] = [
        'all',
        'missing_coordinates',
        'missing_pincode',
        'missing_city_area',
        'has_coordinates',
      ];
      const rawFilter =
        typeof req.query.filter === 'string' ? req.query.filter : 'missing_coordinates';
      const filter = allowedFilters.includes(rawFilter as LocationVerificationFilter)
        ? (rawFilter as LocationVerificationFilter)
        : 'missing_coordinates';
      const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
      const pageSize = Math.min(100, Math.max(1, parseInt(String(req.query.pageSize || '25'), 10) || 25));

      const result = await db.getLocationVerificationOverviewAndList({
        filter,
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
        page,
        pageSize,
      });
      res.json(result);
    } catch {
      res.status(500).json({ error: 'Failed to load location verification queue' });
    }
  });

  app.patch(
    '/api/admin/businesses/:id/location',
    requireAuth,
    requireAdmin,
    async (req: AuthedRequest, res) => {
      try {
        const pinCode = typeof req.body?.pinCode === 'string' ? req.body.pinCode.trim() : undefined;
        if (pinCode && !/^[a-zA-Z0-9\-\s]{3,12}$/.test(pinCode)) {
          res.status(400).json({ error: 'Please enter a valid PIN / postal code' });
          return;
        }

        let latitude: number | null | undefined = undefined;
        if (req.body && 'latitude' in req.body) {
          if (req.body.latitude === null || String(req.body.latitude).trim() === '') {
            latitude = null;
          } else {
            const n = Number(req.body.latitude);
            if (Number.isNaN(n) || n < -90 || n > 90) {
              res.status(400).json({ error: 'Latitude must be between -90 and 90' });
              return;
            }
            latitude = n;
          }
        }

        let longitude: number | null | undefined = undefined;
        if (req.body && 'longitude' in req.body) {
          if (req.body.longitude === null || String(req.body.longitude).trim() === '') {
            longitude = null;
          } else {
            const n = Number(req.body.longitude);
            if (Number.isNaN(n) || n < -180 || n > 180) {
              res.status(400).json({ error: 'Longitude must be between -180 and 180' });
              return;
            }
            longitude = n;
          }
        }

        const updated = await db.verifyBusinessLocation(req.params.id, {
          addressLine: typeof req.body?.addressLine === 'string' ? req.body.addressLine : undefined,
          area: typeof req.body?.area === 'string' ? req.body.area : undefined,
          city: typeof req.body?.city === 'string' ? req.body.city : undefined,
          district: typeof req.body?.district === 'string' ? req.body.district : undefined,
          state: typeof req.body?.state === 'string' ? req.body.state : undefined,
          pinCode,
          latitude,
          longitude,
          googleMapsUrl:
            typeof req.body?.googleMapsUrl === 'string' ? req.body.googleMapsUrl : undefined,
        });

        if (!updated) {
          res.status(404).json({ error: 'Business not found' });
          return;
        }

        await db.createAuditLog({
          adminId: req.sessionUser!.id,
          adminEmail: req.sessionUser!.email,
          action: 'VERIFY_BUSINESS_LOCATION',
          targetType: 'shop',
          targetId: updated.id,
          summary: `Verified/updated location details for "${updated.name}" (${[updated.location?.area, updated.location?.city, updated.location?.pinCode].filter(Boolean).join(', ') || 'coordinates updated'})`,
        });

        res.json({ shop: updated });
      } catch (err: any) {
        res.status(400).json({ error: err?.message || 'Failed to verify business location' });
      }
    }
  );

  app.get('/api/admin/duplicates', requireAuth, requireAdmin, async (req, res) => {
    try {
      const rawKind = typeof req.query.kind === 'string' ? req.query.kind : 'all';
      const kind: DuplicateKind =
        rawKind === 'osm_id' || rawKind === 'name_location' ? rawKind : 'all';
      const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
      const pageSize = Math.min(50, Math.max(1, parseInt(String(req.query.pageSize || '15'), 10) || 15));

      const result = await db.getDuplicateClusters({
        kind,
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
        page,
        pageSize,
      });
      res.json(result);
    } catch {
      res.status(500).json({ error: 'Failed to scan duplicate businesses' });
    }
  });

  app.post('/api/admin/duplicates/resolve', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const keepId = typeof req.body?.keepId === 'string' ? req.body.keepId.trim() : '';
      const rejectIds: string[] = Array.isArray(req.body?.rejectIds)
        ? [...new Set<string>(req.body.rejectIds.map((x: any) => String(x || '').trim()).filter(Boolean))]
        : [];
      const action = req.body?.action === 'suspended' ? 'suspended' : 'rejected';

      if (!keepId || rejectIds.length === 0) {
        res.status(400).json({ error: 'Select one primary record to keep and at least one duplicate record to resolve' });
        return;
      }

      const result = await db.resolveDuplicateCluster({ keepId, rejectIds, action });
      await db.createAuditLog({
        adminId: req.sessionUser!.id,
        adminEmail: req.sessionUser!.email,
        action: 'RESOLVE_DUPLICATE_BUSINESSES',
        targetType: 'businesses',
        targetId: keepId,
        summary: `Kept primary business ${keepId} and marked ${result.updatedCount} duplicate record(s) as ${action}`,
      });

      res.json({ ...result, keepId, action });
    } catch {
      res.status(500).json({ error: 'Failed to resolve duplicate cluster' });
    }
  });

  app.post('/api/admin/duplicates/merge', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const primaryId = typeof req.body?.primaryId === 'string' ? req.body.primaryId.trim() : '';
      const duplicateIds: string[] = Array.isArray(req.body?.duplicateIds)
        ? [...new Set<string>(req.body.duplicateIds.map((x: any) => String(x || '').trim()).filter(Boolean))]
        : [];
      if (!primaryId || duplicateIds.length === 0) {
        res.status(400).json({ error: 'Provide a primary business ID and at least one duplicate ID to merge' });
        return;
      }
      const result = await db.mergeDuplicateCluster({
        keepId: primaryId,
        mergeIds: duplicateIds,
        adminId: req.sessionUser!.id,
        adminEmail: req.sessionUser!.email,
      });
      await db.createAuditLog({
        adminId: req.sessionUser!.id,
        adminEmail: req.sessionUser!.email,
        action: 'MERGE_DUPLICATE_BUSINESSES',
        targetType: 'businesses',
        targetId: primaryId,
        summary: `Safely merged ${result.mergedCount} duplicate record(s) into primary "${result.primaryShop?.name || primaryId}" (filled fields: ${result.fieldsFilled.join(', ') || 'none'})`,
      });
      res.json({
        mergedCount: result.mergedCount,
        failedCount: 0,
        primaryShop: result.primaryShop,
        filledFields: result.fieldsFilled,
        reassignedRecordsCount: result.reassignedRecordsCount,
      });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to merge duplicate businesses' });
    }
  });

  app.get('/api/admin/audit-logs', requireAuth, requireAdmin, async (req, res) => {
    try {
      const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
      const pageSize = Math.min(100, Math.max(1, parseInt(String(req.query.pageSize || '30'), 10) || 30));
      const result = await db.listAuditLogsPaginated({
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
        action: typeof req.query.action === 'string' ? req.query.action : undefined,
        page,
        pageSize,
      });
      res.json(result);
    } catch {
      res.status(500).json({ error: 'Failed to load audit logs' });
    }
  });

  // ---------------- GROWTH & DIRECTORY HELPER ROUTES (NON-DESTRUCTIVE) ----------------

  app.get('/api/followed-feed', async (req, res) => {
    try {
      const rawIds = typeof req.query.shopIds === 'string' ? req.query.shopIds : '';
      const shopIds = rawIds
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const feed = await buildFollowedFeed(db, shopIds);
      res.json(feed);
    } catch {
      res.status(500).json({ error: 'Failed to load followed shops feed' });
    }
  });

  app.get('/api/vendor/analytics/charts', requireAuth, requireVendor, async (req: AuthedRequest, res) => {
    try {
      const shopId = typeof req.query.shopId === 'string' ? req.query.shopId.trim() : '';
      if (!shopId) {
        res.status(400).json({ error: 'shopId is required' });
        return;
      }
      const shop = await db.getShopById(shopId, true);
      if (!shop || shop.ownerId !== req.sessionUser!.id) {
        res.status(403).json({ error: 'Not authorized to view charts for this shop' });
        return;
      }
      const charts = await buildVendorChartSeries(db, shopId);
      res.json(charts);
    } catch {
      res.status(500).json({ error: 'Failed to load vendor chart analytics' });
    }
  });

  app.get('/api/admin/directory-insights', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const insights = await buildDirectoryInsights(db);
      res.json(insights);
    } catch {
      res.status(500).json({ error: 'Failed to compute directory insights' });
    }
  });

  app.get('/api/admin/other-category-summary', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const summary = await buildOtherCategorySummary(db);
      res.json(summary);
    } catch {
      res.status(500).json({ error: 'Failed to summarize Other category shops' });
    }
  });

  app.post('/api/admin/businesses/bulk-action', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
    try {
      const ids: string[] = Array.isArray(req.body?.ids)
        ? [...new Set<string>(req.body.ids.map((id: any) => String(id || '').trim()).filter(Boolean))]
        : [];
      const action = String(req.body?.action || '').trim();
      const targetCategoryId =
        typeof req.body?.targetCategoryId === 'string' ? req.body.targetCategoryId.trim() : '';
      const reviewedConfirmed = req.body?.reviewedConfirmed === true;

      if (ids.length === 0) {
        res.status(400).json({ error: 'Select at least one business record' });
        return;
      }
      if (ids.length > 100) {
        res.status(400).json({ error: 'Bulk action supports up to 100 selected businesses at a time' });
        return;
      }
      if (!reviewedConfirmed) {
        res.status(400).json({ error: 'Please confirm review before running bulk actions' });
        return;
      }

      if (action === 'approve' || action === 'flag' || action === 'suspend') {
        const nextStatus: ShopStatus =
          action === 'approve' ? 'active' : action === 'flag' ? 'pending' : 'suspended';
        const result = await db.bulkUpdateShopStatus(ids, nextStatus);
        await db.createAuditLog({
          adminId: req.sessionUser!.id,
          adminEmail: req.sessionUser!.email,
          action: `BULK_${action.toUpperCase()}_BUSINESSES`,
          targetType: 'businesses',
          targetId: `${result.updatedCount}_records`,
          summary: `Bulk ${action} applied to ${result.updatedCount} business(es) (failed: ${result.failedCount})`,
        });
        res.json({ action, ...result, status: nextStatus });
        return;
      }

      if (action === 'feature' || action === 'unfeature') {
        const desired = action === 'feature';
        let updatedCount = 0;
        let failedCount = 0;
        for (const id of ids) {
          try {
            const existing = await db.getShopById(id, true);
            if (!existing) {
              failedCount++;
              continue;
            }
            if (Boolean(existing.featured) !== desired) {
              await db.toggleShopFeatured(id);
            }
            updatedCount++;
          } catch {
            failedCount++;
          }
        }
        await db.createAuditLog({
          adminId: req.sessionUser!.id,
          adminEmail: req.sessionUser!.email,
          action: desired ? 'BULK_FEATURE_BUSINESSES' : 'BULK_UNFEATURE_BUSINESSES',
          targetType: 'businesses',
          targetId: `${updatedCount}_records`,
          summary: `Bulk ${action} applied to ${updatedCount} business(es) (failed: ${failedCount})`,
        });
        res.json({ action, updatedCount, failedCount, skippedCount: 0 });
        return;
      }

      if (action === 'recategorize') {
        if (!targetCategoryId) {
          res.status(400).json({ error: 'Choose a target category for bulk recategorization' });
          return;
        }
        const category = await db.getCategoryById(targetCategoryId);
        if (!category) {
          res.status(400).json({ error: 'Target category does not exist' });
          return;
        }
        let updatedCount = 0;
        let failedCount = 0;
        for (const id of ids) {
          try {
            const existing = await db.getShopById(id, true);
            if (!existing) {
              failedCount++;
              continue;
            }
            await db.updateShop(id, {
              name: existing.name,
              categoryId: category.id,
              ownerName: existing.ownerName || '',
              mobileNumber: existing.mobileNumber || '',
              email: existing.email || '',
              website: existing.website || '',
              openingHours: existing.openingHours || '',
              openingTime: existing.openingTime || '',
              closingTime: existing.closingTime || '',
              gstNumber: existing.gstNumber || '',
              logoUrl: existing.logoUrl || '',
              isOpenNow: existing.isOpenNow,
              description: existing.description || '',
              shortDescription: existing.shortDescription || '',
              location: {
                addressLine: existing.location?.addressLine || '',
                state: existing.location?.state || '',
                district: existing.location?.district || '',
                city: existing.location?.city || '',
                area: existing.location?.area || '',
                pinCode: existing.location?.pinCode || '',
                latitude: existing.location?.latitude ?? null,
                longitude: existing.location?.longitude ?? null,
                googleMapsUrl: existing.location?.googleMapsUrl || '',
              },
              images: (existing.images || []).map((img) => ({
                imageUrl: img.imageUrl,
                caption: img.caption || existing.name,
                isPrimary: Boolean(img.isPrimary),
              })),
            });
            updatedCount++;
          } catch {
            failedCount++;
          }
        }
        await db.createAuditLog({
          adminId: req.sessionUser!.id,
          adminEmail: req.sessionUser!.email,
          action: 'BULK_RECATEGORIZE_BUSINESSES',
          targetType: 'businesses',
          targetId: category.id,
          summary: `Bulk recategorized ${updatedCount} business(es) to "${category.name}" (failed: ${failedCount})`,
        });
        res.json({ action, updatedCount, failedCount, skippedCount: 0, categoryName: category.name });
        return;
      }

      res.status(400).json({ error: 'Unsupported bulk action' });
    } catch {
      res.status(500).json({ error: 'Bulk business action failed' });
    }
  });

  // Multer error handler
  app.use((err: any, _req: any, res: Response, next: NextFunction) => {
    if (
      err instanceof multer.MulterError ||
      err?.message?.includes('images up to 5MB') ||
      err?.message?.includes('up to 25MB') ||
      err?.message?.includes('.geojson')
    ) {
      res.status(400).json({ error: err.message || 'Invalid file upload' });
      return;
    }
    next(err);
  });

  // Return JSON 404 for unknown /api/* routes instead of serving SPA index.html
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Vite dev middleware or production static assets
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NearNest server running on http://0.0.0.0:${PORT} (${db.mode} storage)`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start NearNest server:', err);
  process.exit(1);
});
