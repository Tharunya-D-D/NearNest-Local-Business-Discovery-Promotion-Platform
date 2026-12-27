-- NearNest PostgreSQL Schema, Protected Profiles, Reviews, Reports, Audit Logs & Supabase RLS
-- Run this SQL in the Supabase SQL Editor when connecting your Supabase project.

CREATE TABLE IF NOT EXISTS shop_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  icon TEXT NOT NULL DEFAULT 'storefront',
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Protected profiles table storing authoritative user roles ('admin', 'vendor', 'customer')
CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL CHECK (role IN ('admin', 'vendor', 'customer')),
  phone TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  district TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  area TEXT NOT NULL DEFAULT '',
  pin_code TEXT NOT NULL DEFAULT '',
  notify_offers BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Safely migrate legacy users / admin_users tables if re-running on an existing database
DO $$
DECLARE
  fk RECORD;
BEGIN
  IF to_regclass('public.users') IS NOT NULL THEN
    INSERT INTO public.profiles (
      id, name, email, password_hash, role, phone, state, district, city, area, pin_code,
      notify_offers, status, created_at, updated_at
    )
    SELECT
      id,
      name,
      LOWER(email),
      COALESCE(password_hash, ''),
      CASE WHEN role = 'owner' THEN 'vendor' WHEN role IN ('admin', 'vendor', 'customer') THEN role ELSE 'customer' END,
      COALESCE(phone, ''),
      COALESCE(state, ''),
      COALESCE(district, ''),
      COALESCE(city, ''),
      COALESCE(area, ''),
      COALESCE(pin_code, ''),
      COALESCE(notify_offers, TRUE),
      CASE WHEN status IN ('Active', 'Suspended') THEN status ELSE 'Active' END,
      COALESCE(created_at, NOW()),
      NOW()
    FROM public.users
    ON CONFLICT DO NOTHING;

    FOR fk IN
      SELECT conname, conrelid::regclass AS tbl
      FROM pg_constraint
      WHERE contype = 'f' AND confrelid = 'public.users'::regclass
    LOOP
      EXECUTE format('ALTER TABLE %s DROP CONSTRAINT IF EXISTS %I', fk.tbl, fk.conname);
    END LOOP;
  END IF;

  IF to_regclass('public.admin_users') IS NOT NULL THEN
    INSERT INTO public.profiles (
      id, name, email, password_hash, role, notify_offers, status, created_at, updated_at
    )
    SELECT
      id, name, LOWER(email), COALESCE(password_hash, ''), 'admin', FALSE, 'Active', COALESCE(created_at, NOW()), NOW()
    FROM public.admin_users
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS shops (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category_id TEXT NOT NULL REFERENCES shop_categories(id),
  category_name TEXT NOT NULL,
  owner_id TEXT NULL REFERENCES profiles(id) ON DELETE SET NULL,
  owner_name TEXT NOT NULL,
  owner_email TEXT NOT NULL DEFAULT '',
  mobile_number TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL,
  short_description TEXT NOT NULL DEFAULT '',
  opening_hours TEXT NOT NULL,
  is_open_now BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('active', 'inactive', 'pending', 'rejected', 'suspended')),
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS shop_locations (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL UNIQUE REFERENCES shops(id) ON DELETE CASCADE,
  address_line TEXT NOT NULL,
  state TEXT NOT NULL,
  district TEXT NOT NULL,
  city TEXT NOT NULL,
  area TEXT NOT NULL,
  pin_code TEXT NOT NULL,
  latitude DOUBLE PRECISION NULL,
  longitude DOUBLE PRECISION NULL,
  google_maps_url TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS shop_images (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  image_url TEXT NOT NULL,
  caption TEXT NOT NULL DEFAULT '',
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'General',
  price TEXT NOT NULL,
  availability TEXT NOT NULL DEFAULT 'In stock' CHECK (availability IN ('In stock', 'Enquiry only', 'Out of stock')),
  image_url TEXT NOT NULL DEFAULT '',
  views INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS offers (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  code TEXT NOT NULL,
  badge_text TEXT NOT NULL DEFAULT 'Special Offer',
  valid_until_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Paused', 'Expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customer_enquiries (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  shop_name TEXT NOT NULL,
  customer_id TEXT NULL REFERENCES profiles(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_contact TEXT NOT NULL,
  topic TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'New' CHECK (status IN ('New', 'Replied')),
  reply_message TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  replied_at TIMESTAMPTZ NULL
);

CREATE TABLE IF NOT EXISTS favorites (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, shop_id)
);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  shop_name TEXT NOT NULL,
  customer_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title TEXT NOT NULL DEFAULT '',
  comment TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Published' CHECK (status IN ('Published', 'Hidden', 'Removed')),
  moderation_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  shop_id TEXT NULL REFERENCES shops(id) ON DELETE SET NULL,
  shop_name TEXT NOT NULL DEFAULT '',
  reporter_id TEXT NULL REFERENCES profiles(id) ON DELETE SET NULL,
  reporter_name TEXT NOT NULL,
  reporter_email TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Under Review', 'Resolved', 'Dismissed')),
  admin_note TEXT NOT NULL DEFAULT '',
  resolved_by TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL,
  admin_email TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TABLE IF EXISTS sessions;
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'vendor', 'customer')),
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Rebind foreign keys on existing tables to reference profiles(id) when re-running
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'shops_owner_id_fkey' AND confrelid = 'public.profiles'::regclass) THEN
    UPDATE public.shops s
    SET owner_id = NULL
    WHERE s.owner_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = s.owner_id);
    ALTER TABLE public.shops DROP CONSTRAINT IF EXISTS shops_owner_id_fkey;
    ALTER TABLE public.shops ADD CONSTRAINT shops_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customer_enquiries_customer_id_fkey' AND confrelid = 'public.profiles'::regclass) THEN
    UPDATE public.customer_enquiries ce
    SET customer_id = NULL
    WHERE ce.customer_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = ce.customer_id);
    ALTER TABLE public.customer_enquiries DROP CONSTRAINT IF EXISTS customer_enquiries_customer_id_fkey;
    ALTER TABLE public.customer_enquiries ADD CONSTRAINT customer_enquiries_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'favorites_user_id_fkey' AND confrelid = 'public.profiles'::regclass) THEN
    DELETE FROM public.favorites f
    WHERE NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = f.user_id);
    ALTER TABLE public.favorites DROP CONSTRAINT IF EXISTS favorites_user_id_fkey;
    ALTER TABLE public.favorites ADD CONSTRAINT favorites_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_profiles_role ON profiles(role);
CREATE INDEX IF NOT EXISTS idx_shops_status ON shops(status);
CREATE INDEX IF NOT EXISTS idx_shops_category ON shops(category_id);
CREATE INDEX IF NOT EXISTS idx_shops_owner ON shops(owner_id);
CREATE INDEX IF NOT EXISTS idx_locations_search ON shop_locations(state, district, city, area, pin_code);
CREATE INDEX IF NOT EXISTS idx_products_shop ON products(shop_id);
CREATE INDEX IF NOT EXISTS idx_images_shop ON shop_images(shop_id);
CREATE INDEX IF NOT EXISTS idx_enquiries_shop ON customer_enquiries(shop_id);
CREATE INDEX IF NOT EXISTS idx_reviews_shop ON reviews(shop_id);
CREATE INDEX IF NOT EXISTS idx_reviews_customer ON reviews(customer_id);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON admin_audit_logs(created_at DESC);

-- Helper: returns the authenticated user's authoritative role from protected profiles table
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid()::text AND status = 'Active' LIMIT 1;
$$;

-- Trigger: prevent non-service-role callers from self-updating role or status, or inserting admin role
CREATE OR REPLACE FUNCTION public.protect_profile_role_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  jwt_role TEXT := current_setting('request.jwt.claim.role', true);
BEGIN
  IF jwt_role IS DISTINCT FROM 'service_role' THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.role <> 'customer' THEN
        RAISE EXCEPTION 'Direct client inserts may not assign privileged roles';
      END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.role IS DISTINCT FROM OLD.role OR NEW.status IS DISTINCT FROM OLD.status THEN
        RAISE EXCEPTION 'Users cannot update their own role or account status';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_role_columns ON public.profiles;
CREATE TRIGGER trg_protect_profile_role_columns
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_role_columns();

-- Trigger: prevent vendors from self-approving or featuring shops directly
CREATE OR REPLACE FUNCTION public.protect_shop_moderation_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  jwt_role TEXT := current_setting('request.jwt.claim.role', true);
BEGIN
  IF jwt_role IS DISTINCT FROM 'service_role' AND public.current_user_role() IS DISTINCT FROM 'admin' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.status := 'pending';
      NEW.featured := FALSE;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.status IS DISTINCT FROM OLD.status OR NEW.featured IS DISTINCT FROM OLD.featured THEN
        RAISE EXCEPTION 'Only administrators can change shop approval status or featured status';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_shop_moderation_columns ON public.shops;
CREATE TRIGGER trg_protect_shop_moderation_columns
  BEFORE INSERT OR UPDATE ON public.shops
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_shop_moderation_columns();

-- Enable Row Level Security on all tables
ALTER TABLE shop_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE shops ENABLE ROW LEVEL SECURITY;
ALTER TABLE shop_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE shop_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;

-- Profiles RLS Policies
DROP POLICY IF EXISTS profiles_select_own_or_admin ON profiles;
CREATE POLICY profiles_select_own_or_admin ON profiles
  FOR SELECT USING (auth.uid()::text = id OR public.current_user_role() = 'admin');

DROP POLICY IF EXISTS profiles_update_own ON profiles;
CREATE POLICY profiles_update_own ON profiles
  FOR UPDATE USING (auth.uid()::text = id OR public.current_user_role() = 'admin')
  WITH CHECK (auth.uid()::text = id OR public.current_user_role() = 'admin');

-- Categories RLS Policies
DROP POLICY IF EXISTS categories_public_read ON shop_categories;
CREATE POLICY categories_public_read ON shop_categories
  FOR SELECT USING (true);

DROP POLICY IF EXISTS categories_admin_write ON shop_categories;
CREATE POLICY categories_admin_write ON shop_categories
  FOR ALL USING (public.current_user_role() = 'admin')
  WITH CHECK (public.current_user_role() = 'admin');

-- Shops RLS Policies
DROP POLICY IF EXISTS shops_select_policy ON shops;
CREATE POLICY shops_select_policy ON shops
  FOR SELECT USING (
    status = 'active'
    OR owner_id = auth.uid()::text
    OR public.current_user_role() = 'admin'
  );

DROP POLICY IF EXISTS shops_vendor_insert ON shops;
CREATE POLICY shops_vendor_insert ON shops
  FOR INSERT WITH CHECK (
    (public.current_user_role() = 'vendor' AND owner_id = auth.uid()::text)
    OR public.current_user_role() = 'admin'
  );

DROP POLICY IF EXISTS shops_vendor_update ON shops;
CREATE POLICY shops_vendor_update ON shops
  FOR UPDATE USING (
    (public.current_user_role() = 'vendor' AND owner_id = auth.uid()::text)
    OR public.current_user_role() = 'admin'
  )
  WITH CHECK (
    (public.current_user_role() = 'vendor' AND owner_id = auth.uid()::text)
    OR public.current_user_role() = 'admin'
  );

DROP POLICY IF EXISTS shops_admin_delete ON shops;
CREATE POLICY shops_admin_delete ON shops
  FOR DELETE USING (public.current_user_role() = 'admin');

-- Shop Locations, Images, Products & Offers RLS Policies
DROP POLICY IF EXISTS locations_select_policy ON shop_locations;
CREATE POLICY locations_select_policy ON shop_locations
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM shops s
      WHERE s.id = shop_id
        AND (s.status = 'active' OR s.owner_id = auth.uid()::text OR public.current_user_role() = 'admin')
    )
  );

DROP POLICY IF EXISTS locations_owner_write ON shop_locations;
CREATE POLICY locations_owner_write ON shop_locations
  FOR ALL USING (
    public.current_user_role() = 'admin'
    OR EXISTS (SELECT 1 FROM shops s WHERE s.id = shop_id AND s.owner_id = auth.uid()::text)
  )
  WITH CHECK (
    public.current_user_role() = 'admin'
    OR EXISTS (SELECT 1 FROM shops s WHERE s.id = shop_id AND s.owner_id = auth.uid()::text)
  );

DROP POLICY IF EXISTS images_select_policy ON shop_images;
CREATE POLICY images_select_policy ON shop_images
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM shops s
      WHERE s.id = shop_id
        AND (s.status = 'active' OR s.owner_id = auth.uid()::text OR public.current_user_role() = 'admin')
    )
  );

DROP POLICY IF EXISTS images_owner_write ON shop_images;
CREATE POLICY images_owner_write ON shop_images
  FOR ALL USING (
    public.current_user_role() = 'admin'
    OR EXISTS (SELECT 1 FROM shops s WHERE s.id = shop_id AND s.owner_id = auth.uid()::text)
  )
  WITH CHECK (
    public.current_user_role() = 'admin'
    OR EXISTS (SELECT 1 FROM shops s WHERE s.id = shop_id AND s.owner_id = auth.uid()::text)
  );

DROP POLICY IF EXISTS products_select_policy ON products;
CREATE POLICY products_select_policy ON products
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM shops s
      WHERE s.id = shop_id
        AND (s.status = 'active' OR s.owner_id = auth.uid()::text OR public.current_user_role() = 'admin')
    )
  );

DROP POLICY IF EXISTS products_owner_write ON products;
CREATE POLICY products_owner_write ON products
  FOR ALL USING (
    public.current_user_role() = 'admin'
    OR EXISTS (SELECT 1 FROM shops s WHERE s.id = shop_id AND s.owner_id = auth.uid()::text)
  )
  WITH CHECK (
    public.current_user_role() = 'admin'
    OR EXISTS (SELECT 1 FROM shops s WHERE s.id = shop_id AND s.owner_id = auth.uid()::text)
  );

DROP POLICY IF EXISTS offers_select_policy ON offers;
CREATE POLICY offers_select_policy ON offers
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM shops s
      WHERE s.id = shop_id
        AND (s.status = 'active' OR s.owner_id = auth.uid()::text OR public.current_user_role() = 'admin')
    )
  );

DROP POLICY IF EXISTS offers_owner_write ON offers;
CREATE POLICY offers_owner_write ON offers
  FOR ALL USING (
    public.current_user_role() = 'admin'
    OR EXISTS (SELECT 1 FROM shops s WHERE s.id = shop_id AND s.owner_id = auth.uid()::text)
  )
  WITH CHECK (
    public.current_user_role() = 'admin'
    OR EXISTS (SELECT 1 FROM shops s WHERE s.id = shop_id AND s.owner_id = auth.uid()::text)
  );

-- Customer Enquiries RLS Policies
DROP POLICY IF EXISTS enquiries_select_policy ON customer_enquiries;
CREATE POLICY enquiries_select_policy ON customer_enquiries
  FOR SELECT USING (
    customer_id = auth.uid()::text
    OR public.current_user_role() = 'admin'
    OR EXISTS (SELECT 1 FROM shops s WHERE s.id = shop_id AND s.owner_id = auth.uid()::text)
  );

DROP POLICY IF EXISTS enquiries_insert_policy ON customer_enquiries;
CREATE POLICY enquiries_insert_policy ON customer_enquiries
  FOR INSERT WITH CHECK (customer_id IS NULL OR customer_id = auth.uid()::text);

DROP POLICY IF EXISTS enquiries_vendor_reply ON customer_enquiries;
CREATE POLICY enquiries_vendor_reply ON customer_enquiries
  FOR UPDATE USING (
    public.current_user_role() = 'admin'
    OR EXISTS (SELECT 1 FROM shops s WHERE s.id = shop_id AND s.owner_id = auth.uid()::text)
  );

-- Favorites RLS Policies (customers manage only their own favourites)
DROP POLICY IF EXISTS favorites_own_policy ON favorites;
CREATE POLICY favorites_own_policy ON favorites
  FOR ALL USING (user_id = auth.uid()::text)
  WITH CHECK (user_id = auth.uid()::text);

-- Reviews RLS Policies
DROP POLICY IF EXISTS reviews_select_policy ON reviews;
CREATE POLICY reviews_select_policy ON reviews
  FOR SELECT USING (
    status = 'Published'
    OR customer_id = auth.uid()::text
    OR public.current_user_role() = 'admin'
  );

DROP POLICY IF EXISTS reviews_customer_insert ON reviews;
CREATE POLICY reviews_customer_insert ON reviews
  FOR INSERT WITH CHECK (
    public.current_user_role() = 'customer'
    AND customer_id = auth.uid()::text
  );

DROP POLICY IF EXISTS reviews_customer_or_admin_update ON reviews;
CREATE POLICY reviews_customer_or_admin_update ON reviews
  FOR UPDATE USING (
    customer_id = auth.uid()::text
    OR public.current_user_role() = 'admin'
  )
  WITH CHECK (
    customer_id = auth.uid()::text
    OR public.current_user_role() = 'admin'
  );

DROP POLICY IF EXISTS reviews_customer_or_admin_delete ON reviews;
CREATE POLICY reviews_customer_or_admin_delete ON reviews
  FOR DELETE USING (
    customer_id = auth.uid()::text
    OR public.current_user_role() = 'admin'
  );

-- Reports & Complaints RLS Policies
DROP POLICY IF EXISTS reports_select_policy ON reports;
CREATE POLICY reports_select_policy ON reports
  FOR SELECT USING (
    reporter_id = auth.uid()::text
    OR public.current_user_role() = 'admin'
  );

DROP POLICY IF EXISTS reports_insert_policy ON reports;
CREATE POLICY reports_insert_policy ON reports
  FOR INSERT WITH CHECK (reporter_id IS NULL OR reporter_id = auth.uid()::text);

DROP POLICY IF EXISTS reports_admin_update ON reports;
CREATE POLICY reports_admin_update ON reports
  FOR UPDATE USING (public.current_user_role() = 'admin');

-- Admin Audit Logs RLS Policy (Admin read only; writes via service_role)
DROP POLICY IF EXISTS audit_logs_admin_select ON admin_audit_logs;
CREATE POLICY audit_logs_admin_select ON admin_audit_logs
  FOR SELECT USING (public.current_user_role() = 'admin');

-- Default categories
INSERT INTO shop_categories (id, name, slug, icon, description) VALUES
  ('cat-bakeries', 'Bakeries & Cafes', 'bakeries-cafes', 'bakery_dining', 'Artisan breads, coffee roasters, and neighborhood patisseries'),
  ('cat-florists', 'Florists & Plants', 'florists-plants', 'local_florist', 'Fresh seasonal bouquets, indoor plants, and botanical care'),
  ('cat-cycles', 'Cycle & Repairs', 'cycle-repairs', 'pedal_bike', 'Bicycle tune-ups, electronics repair, and neighborhood workshops'),
  ('cat-artisan', 'Artisan Studios', 'artisan-studios', 'palette', 'Ceramics, handcrafted goods, and local maker studios'),
  ('cat-bookshops', 'Bookshops', 'bookshops', 'menu_book', 'Independent bookstores, stationery, and reading rooms'),
  ('cat-services', 'Home Services', 'home-services', 'home_repair_service', 'Trusted local plumbers, electricians, and home maintenance'),
  ('cat-groceries', 'Groceries & Produce', 'groceries-produce', 'local_grocery_store', 'Neighborhood markets, organic produce, and specialty foods'),
  ('cat-wellness', 'Health & Wellness', 'health-wellness', 'health_and_safety', 'Local pharmacies, clinics, fitness, and holistic care')
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- Non-destructive RLS & Security Hardening for public.businesses & public.categories
-- Preserves all existing records (including 24,762+ OpenStreetMap businesses)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.protect_businesses_moderation_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  jwt_role TEXT := current_setting('request.jwt.claim.role', true);
BEGIN
  IF jwt_role IS DISTINCT FROM 'service_role' AND public.current_user_role() IS DISTINCT FROM 'admin' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.status := 'pending';
      NEW.verification_status := 'pending';
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.status IS DISTINCT FROM OLD.status
        OR NEW.verification_status IS DISTINCT FROM OLD.verification_status
        OR NEW.data_source IS DISTINCT FROM OLD.data_source
        OR NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
        RAISE EXCEPTION 'Only administrators can change business status, verification status, data source, or ownership';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.categories') IS NOT NULL THEN
    ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS public_categories_read ON public.categories;
    CREATE POLICY public_categories_read ON public.categories
      FOR SELECT USING (true);

    DROP POLICY IF EXISTS public_categories_admin_write ON public.categories;
    CREATE POLICY public_categories_admin_write ON public.categories
      FOR ALL USING (public.current_user_role() = 'admin')
      WITH CHECK (public.current_user_role() = 'admin');
  END IF;

  IF to_regclass('public.businesses') IS NOT NULL THEN
    ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS owner_id TEXT NULL;

    -- Allow 'suspended' status if a previous status CHECK constraint exists on public.businesses
    ALTER TABLE public.businesses DROP CONSTRAINT IF EXISTS businesses_status_check;

    CREATE INDEX IF NOT EXISTS idx_businesses_status ON public.businesses(status);
    CREATE INDEX IF NOT EXISTS idx_businesses_category ON public.businesses(category);
    CREATE INDEX IF NOT EXISTS idx_businesses_city ON public.businesses(city);
    CREATE INDEX IF NOT EXISTS idx_businesses_pincode ON public.businesses(pincode);
    CREATE INDEX IF NOT EXISTS idx_businesses_data_source ON public.businesses(data_source);
    CREATE INDEX IF NOT EXISTS idx_businesses_owner ON public.businesses(owner_id);

    DROP TRIGGER IF EXISTS trg_protect_businesses_moderation_columns ON public.businesses;
    CREATE TRIGGER trg_protect_businesses_moderation_columns
      BEFORE INSERT OR UPDATE ON public.businesses
      FOR EACH ROW
      EXECUTE FUNCTION public.protect_businesses_moderation_columns();

    ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;

    -- Customers/public read only active listings; vendors can read their own; admins read all
    DROP POLICY IF EXISTS businesses_select_policy ON public.businesses;
    CREATE POLICY businesses_select_policy ON public.businesses
      FOR SELECT USING (
        status = 'active'
        OR owner_id = auth.uid()::text
        OR public.current_user_role() = 'admin'
      );

    -- Only admins or pending vendor submissions by the authenticated vendor can insert
    DROP POLICY IF EXISTS businesses_insert_policy ON public.businesses;
    CREATE POLICY businesses_insert_policy ON public.businesses
      FOR INSERT WITH CHECK (
        public.current_user_role() = 'admin'
        OR (
          public.current_user_role() = 'vendor'
          AND owner_id = auth.uid()::text
          AND status = 'pending'
        )
      );

    -- Vendors may update ONLY their own already-approved (active) businesses; admins may update all
    DROP POLICY IF EXISTS businesses_update_policy ON public.businesses;
    CREATE POLICY businesses_update_policy ON public.businesses
      FOR UPDATE USING (
        public.current_user_role() = 'admin'
        OR (
          public.current_user_role() = 'vendor'
          AND owner_id = auth.uid()::text
          AND status = 'active'
        )
      )
      WITH CHECK (
        public.current_user_role() = 'admin'
        OR (
          public.current_user_role() = 'vendor'
          AND owner_id = auth.uid()::text
          AND status = 'active'
        )
      );

    -- Only admins can delete business records
    DROP POLICY IF EXISTS businesses_delete_policy ON public.businesses;
    CREATE POLICY businesses_delete_policy ON public.businesses
      FOR DELETE USING (public.current_user_role() = 'admin');
  END IF;
END $$;

-- ============================================================================
-- MODULE 3 & 4: Ownership Verification Claims & Promotional Studio Posts
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.ownership_claims (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL,
  shop_name TEXT NOT NULL DEFAULT '',
  shop_city TEXT NOT NULL DEFAULT '',
  shop_data_source TEXT NOT NULL DEFAULT 'manual',
  listing_status TEXT NOT NULL DEFAULT 'pending',
  vendor_id TEXT NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  vendor_name TEXT NOT NULL DEFAULT '',
  vendor_email TEXT NOT NULL DEFAULT '',
  claimant_role TEXT NOT NULL DEFAULT 'Owner',
  contact_phone TEXT NOT NULL DEFAULT '',
  verification_method TEXT NOT NULL,
  registration_number TEXT NOT NULL DEFAULT '',
  proof_document_url TEXT NOT NULL DEFAULT '',
  proof_notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Verification Pending'
    CHECK (status IN ('Verification Pending', 'Verified', 'Verification Rejected')),
  admin_note TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT NULL,
  reviewed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ownership_claims_shop ON public.ownership_claims(shop_id);
CREATE INDEX IF NOT EXISTS idx_ownership_claims_vendor ON public.ownership_claims(vendor_id);
CREATE INDEX IF NOT EXISTS idx_ownership_claims_status ON public.ownership_claims(status);

CREATE OR REPLACE FUNCTION public.protect_ownership_claim_moderation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  jwt_role TEXT := current_setting('request.jwt.claim.role', true);
BEGIN
  IF jwt_role IS DISTINCT FROM 'service_role' AND public.current_user_role() IS DISTINCT FROM 'admin' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.status := 'Verification Pending';
      NEW.admin_note := '';
      NEW.reviewed_by := NULL;
      NEW.reviewed_at := NULL;
    ELSIF TG_OP = 'UPDATE' THEN
      RAISE EXCEPTION 'Only administrators can review or modify ownership verification claims';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_ownership_claim_moderation ON public.ownership_claims;
CREATE TRIGGER trg_protect_ownership_claim_moderation
  BEFORE INSERT OR UPDATE ON public.ownership_claims
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_ownership_claim_moderation();

ALTER TABLE public.ownership_claims ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ownership_claims_select_policy ON public.ownership_claims;
CREATE POLICY ownership_claims_select_policy ON public.ownership_claims
  FOR SELECT USING (
    vendor_id = auth.uid()::text
    OR public.current_user_role() = 'admin'
  );

DROP POLICY IF EXISTS ownership_claims_vendor_insert ON public.ownership_claims;
CREATE POLICY ownership_claims_vendor_insert ON public.ownership_claims
  FOR INSERT WITH CHECK (
    public.current_user_role() = 'vendor'
    AND vendor_id = auth.uid()::text
  );

DROP POLICY IF EXISTS ownership_claims_admin_all ON public.ownership_claims;
CREATE POLICY ownership_claims_admin_all ON public.ownership_claims
  FOR UPDATE USING (public.current_user_role() = 'admin')
  WITH CHECK (public.current_user_role() = 'admin');

CREATE TABLE IF NOT EXISTS public.promotional_posts (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL,
  shop_name TEXT NOT NULL DEFAULT '',
  vendor_id TEXT NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  category_id TEXT NOT NULL DEFAULT '',
  category_name TEXT NOT NULL DEFAULT '',
  business_location TEXT NOT NULL DEFAULT '',
  post_type TEXT NOT NULL CHECK (post_type IN ('Offer', 'Discount Campaign', 'New Arrival', 'Product Video')),
  media_type TEXT NOT NULL DEFAULT 'image' CHECK (media_type IN ('image', 'video')),
  media_url TEXT NOT NULL DEFAULT '',
  product_name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price TEXT NOT NULL DEFAULT '',
  discount_text TEXT NOT NULL DEFAULT '',
  promo_code TEXT NOT NULL DEFAULT '',
  expires_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Draft'
    CHECK (status IN ('Draft', 'Pending Moderation', 'Published', 'Expired', 'Rejected')),
  moderation_note TEXT NOT NULL DEFAULT '',
  moderated_by TEXT NULL,
  moderated_at TIMESTAMPTZ NULL,
  views_count INTEGER NOT NULL DEFAULT 0,
  clicks_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_promotions_shop ON public.promotional_posts(shop_id);
CREATE INDEX IF NOT EXISTS idx_promotions_status ON public.promotional_posts(status);
CREATE INDEX IF NOT EXISTS idx_promotions_expires ON public.promotional_posts(expires_at);

CREATE OR REPLACE FUNCTION public.protect_promotional_post_moderation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  jwt_role TEXT := current_setting('request.jwt.claim.role', true);
BEGIN
  IF jwt_role IS DISTINCT FROM 'service_role' AND public.current_user_role() IS DISTINCT FROM 'admin' THEN
    IF NEW.status NOT IN ('Draft', 'Pending Moderation', 'Expired') THEN
      NEW.status := 'Pending Moderation';
    END IF;
    IF TG_OP = 'INSERT' THEN
      NEW.moderation_note := '';
      NEW.moderated_by := NULL;
      NEW.moderated_at := NULL;
      NEW.views_count := 0;
      NEW.clicks_count := 0;
    ELSIF TG_OP = 'UPDATE' THEN
      NEW.views_count := OLD.views_count;
      NEW.clicks_count := OLD.clicks_count;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_promotional_post_moderation ON public.promotional_posts;
CREATE TRIGGER trg_protect_promotional_post_moderation
  BEFORE INSERT OR UPDATE ON public.promotional_posts
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_promotional_post_moderation();

ALTER TABLE public.promotional_posts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS promotional_posts_select_policy ON public.promotional_posts;
CREATE POLICY promotional_posts_select_policy ON public.promotional_posts
  FOR SELECT USING (
    status = 'Published'
    OR vendor_id = auth.uid()::text
    OR public.current_user_role() = 'admin'
  );

DROP POLICY IF EXISTS promotional_posts_vendor_write ON public.promotional_posts;
CREATE POLICY promotional_posts_vendor_write ON public.promotional_posts
  FOR ALL USING (
    public.current_user_role() = 'admin'
    OR (public.current_user_role() = 'vendor' AND vendor_id = auth.uid()::text)
  )
  WITH CHECK (
    public.current_user_role() = 'admin'
    OR (public.current_user_role() = 'vendor' AND vendor_id = auth.uid()::text)
  );

-- ============================================================================
-- MODULE 5–10: Product Images, Promotion Events, Local Pulse User Events & Demand Requests
-- Additive, non-destructive tables with indexes & Row Level Security
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.product_images (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  shop_id TEXT NOT NULL,
  image_url TEXT NOT NULL,
  caption TEXT NOT NULL DEFAULT '',
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_product_images_product ON public.product_images(product_id);
CREATE INDEX IF NOT EXISTS idx_product_images_shop ON public.product_images(shop_id);

ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS product_images_select_policy ON public.product_images;
CREATE POLICY product_images_select_policy ON public.product_images
  FOR SELECT USING (true);

DROP POLICY IF EXISTS product_images_owner_write ON public.product_images;
CREATE POLICY product_images_owner_write ON public.product_images
  FOR ALL USING (
    public.current_user_role() = 'admin'
    OR EXISTS (SELECT 1 FROM public.shops s WHERE s.id = shop_id AND s.owner_id = auth.uid()::text)
  )
  WITH CHECK (
    public.current_user_role() = 'admin'
    OR EXISTS (SELECT 1 FROM public.shops s WHERE s.id = shop_id AND s.owner_id = auth.uid()::text)
  );

CREATE TABLE IF NOT EXISTS public.promotion_events (
  id TEXT PRIMARY KEY,
  promotion_id TEXT NOT NULL REFERENCES public.promotional_posts(id) ON DELETE CASCADE,
  shop_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('view', 'click', 'share')),
  city TEXT NOT NULL DEFAULT '',
  area TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_promotion_events_promo ON public.promotion_events(promotion_id);
CREATE INDEX IF NOT EXISTS idx_promotion_events_shop ON public.promotion_events(shop_id);
CREATE INDEX IF NOT EXISTS idx_promotion_events_created ON public.promotion_events(created_at DESC);

ALTER TABLE public.promotion_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS promotion_events_select_policy ON public.promotion_events;
CREATE POLICY promotion_events_select_policy ON public.promotion_events
  FOR SELECT USING (
    public.current_user_role() = 'admin'
    OR EXISTS (SELECT 1 FROM public.shops s WHERE s.id = shop_id AND s.owner_id = auth.uid()::text)
  );

CREATE TABLE IF NOT EXISTS public.user_events (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL CHECK (
    event_type IN ('business_view', 'product_view', 'search', 'promotion_view', 'promotion_click', 'enquiry', 'favorite_add')
  ),
  shop_id TEXT NULL,
  product_id TEXT NULL,
  promotion_id TEXT NULL,
  category_name TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  area TEXT NOT NULL DEFAULT '',
  pin_code TEXT NOT NULL DEFAULT '',
  search_query TEXT NOT NULL DEFAULT '',
  actor_role TEXT NOT NULL DEFAULT 'anonymous',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_events_type ON public.user_events(event_type);
CREATE INDEX IF NOT EXISTS idx_user_events_shop ON public.user_events(shop_id);
CREATE INDEX IF NOT EXISTS idx_user_events_category ON public.user_events(category_name);
CREATE INDEX IF NOT EXISTS idx_user_events_city_area ON public.user_events(city, area);
CREATE INDEX IF NOT EXISTS idx_user_events_created ON public.user_events(created_at DESC);

ALTER TABLE public.user_events ENABLE ROW LEVEL SECURITY;

-- Privacy-safe: only verified shop owners (for their shop) and admins read raw event rows; inserts go via server service_role
DROP POLICY IF EXISTS user_events_select_policy ON public.user_events;
CREATE POLICY user_events_select_policy ON public.user_events
  FOR SELECT USING (
    public.current_user_role() = 'admin'
    OR (
      shop_id IS NOT NULL
      AND EXISTS (SELECT 1 FROM public.shops s WHERE s.id = shop_id AND s.owner_id = auth.uid()::text)
    )
  );

CREATE TABLE IF NOT EXISTS public.demand_requests (
  id TEXT PRIMARY KEY,
  customer_id TEXT NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  category_name TEXT NOT NULL DEFAULT '',
  query_text TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT '',
  area TEXT NOT NULL DEFAULT '',
  pin_code TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Matched', 'Closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_demand_requests_location ON public.demand_requests(city, area, pin_code);
CREATE INDEX IF NOT EXISTS idx_demand_requests_category ON public.demand_requests(category_name);

ALTER TABLE public.demand_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS demand_requests_select_policy ON public.demand_requests;
CREATE POLICY demand_requests_select_policy ON public.demand_requests
  FOR SELECT USING (
    customer_id = auth.uid()::text
    OR public.current_user_role() IN ('admin', 'vendor')
  );

DROP POLICY IF EXISTS demand_requests_insert_policy ON public.demand_requests;
CREATE POLICY demand_requests_insert_policy ON public.demand_requests
  FOR INSERT WITH CHECK (customer_id IS NULL OR customer_id = auth.uid()::text);

-- ============================================================================
-- HYPERLOCAL SHOPPING & DELIVERY PLATFORM EXTENSIONS (ADDITIVE)
-- Preserves all existing tables, records, OpenStreetMap imports, and features
-- ============================================================================

ALTER TABLE IF EXISTS public.shops ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'APPROVED';
ALTER TABLE IF EXISTS public.shops ADD COLUMN IF NOT EXISTS profile_completion INTEGER NOT NULL DEFAULT 60;
ALTER TABLE IF EXISTS public.shops ADD COLUMN IF NOT EXISTS flag_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE IF EXISTS public.shops ADD COLUMN IF NOT EXISTS gst_number TEXT NOT NULL DEFAULT '';
ALTER TABLE IF EXISTS public.shops ADD COLUMN IF NOT EXISTS logo_url TEXT NOT NULL DEFAULT '';
ALTER TABLE IF EXISTS public.shops ADD COLUMN IF NOT EXISTS opening_time TEXT NOT NULL DEFAULT '';
ALTER TABLE IF EXISTS public.shops ADD COLUMN IF NOT EXISTS closing_time TEXT NOT NULL DEFAULT '';
ALTER TABLE IF EXISTS public.shops ADD COLUMN IF NOT EXISTS delivery_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE IF EXISTS public.shops ADD COLUMN IF NOT EXISTS pickup_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE IF EXISTS public.shops ADD COLUMN IF NOT EXISTS delivery_available BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE IF EXISTS public.shops ADD COLUMN IF NOT EXISTS delivery_radius_km NUMERIC NOT NULL DEFAULT 5;
ALTER TABLE IF EXISTS public.shops ADD COLUMN IF NOT EXISTS delivery_fee NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE IF EXISTS public.shops ADD COLUMN IF NOT EXISTS min_order_amount NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE IF EXISTS public.shops ADD COLUMN IF NOT EXISTS prep_time_minutes INTEGER NOT NULL DEFAULT 25;
ALTER TABLE IF EXISTS public.shops ADD COLUMN IF NOT EXISTS pickup_instructions TEXT NOT NULL DEFAULT '';
ALTER TABLE IF EXISTS public.shops ADD COLUMN IF NOT EXISTS delivery_mode TEXT NOT NULL DEFAULT 'both';
ALTER TABLE IF EXISTS public.shops ADD COLUMN IF NOT EXISTS third_party_provider TEXT NULL;

ALTER TABLE IF EXISTS public.products ADD COLUMN IF NOT EXISTS brand TEXT NOT NULL DEFAULT '';
ALTER TABLE IF EXISTS public.products ADD COLUMN IF NOT EXISTS unit TEXT NOT NULL DEFAULT '';
ALTER TABLE IF EXISTS public.products ADD COLUMN IF NOT EXISTS price_amount NUMERIC NULL;
ALTER TABLE IF EXISTS public.products ADD COLUMN IF NOT EXISTS stock_qty INTEGER NOT NULL DEFAULT 10;
ALTER TABLE IF EXISTS public.products ADD COLUMN IF NOT EXISTS sku TEXT NOT NULL DEFAULT '';
ALTER TABLE IF EXISTS public.products ADD COLUMN IF NOT EXISTS auto_unavailable BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS public.customer_addresses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT 'Home',
  recipient_name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  address_line TEXT NOT NULL,
  area TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL,
  district TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  pin_code TEXT NOT NULL,
  landmark TEXT NOT NULL DEFAULT '',
  latitude DOUBLE PRECISION NULL,
  longitude DOUBLE PRECISION NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customer_addresses_user ON public.customer_addresses(user_id);

ALTER TABLE public.customer_addresses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS customer_addresses_own ON public.customer_addresses;
CREATE POLICY customer_addresses_own ON public.customer_addresses
  FOR ALL USING (user_id = auth.uid()::text OR public.current_user_role() = 'admin')
  WITH CHECK (user_id = auth.uid()::text OR public.current_user_role() = 'admin');

CREATE TABLE IF NOT EXISTS public.cart_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  shop_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, shop_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_cart_items_user ON public.cart_items(user_id);

ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cart_items_own ON public.cart_items;
CREATE POLICY cart_items_own ON public.cart_items
  FOR ALL USING (user_id = auth.uid()::text)
  WITH CHECK (user_id = auth.uid()::text);

CREATE TABLE IF NOT EXISTS public.orders (
  id TEXT PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL DEFAULT '',
  customer_phone TEXT NOT NULL DEFAULT '',
  shop_id TEXT NOT NULL,
  shop_name TEXT NOT NULL,
  shop_phone TEXT NOT NULL DEFAULT '',
  shop_city TEXT NOT NULL DEFAULT '',
  shop_area TEXT NOT NULL DEFAULT '',
  shop_address TEXT NOT NULL DEFAULT '',
  fulfillment_type TEXT NOT NULL CHECK (fulfillment_type IN ('delivery', 'pickup')),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cod', 'pay_at_pickup', 'upi_reference')),
  payment_reference TEXT NOT NULL DEFAULT '',
  delivery_slot TEXT NOT NULL DEFAULT 'ASAP',
  delivery_address_id TEXT NULL,
  delivery_address_snapshot_json TEXT NOT NULL DEFAULT '',
  pickup_instructions TEXT NOT NULL DEFAULT '',
  subtotal_amount NUMERIC NOT NULL DEFAULT 0,
  delivery_fee_amount NUMERIC NOT NULL DEFAULT 0,
  total_amount NUMERIC NOT NULL DEFAULT 0,
  estimated_minutes INTEGER NOT NULL DEFAULT 30,
  distance_km NUMERIC NULL,
  status TEXT NOT NULL DEFAULT 'Pending',
  rejection_reason TEXT NOT NULL DEFAULT '',
  cancellation_reason TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  idempotency_key TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_customer ON public.orders(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_shop ON public.orders(shop_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders(status);

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS orders_select_policy ON public.orders;
CREATE POLICY orders_select_policy ON public.orders
  FOR SELECT USING (
    customer_id = auth.uid()::text
    OR public.current_user_role() = 'admin'
    OR EXISTS (SELECT 1 FROM public.shops s WHERE s.id = shop_id AND s.owner_id = auth.uid()::text)
  );

CREATE TABLE IF NOT EXISTS public.order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '',
  unit TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  unit_price NUMERIC NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  line_total NUMERIC NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_order_items_order ON public.order_items(order_id);

ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS order_items_select_policy ON public.order_items;
CREATE POLICY order_items_select_policy ON public.order_items
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_id AND (
        o.customer_id = auth.uid()::text
        OR public.current_user_role() = 'admin'
        OR EXISTS (SELECT 1 FROM public.shops s WHERE s.id = o.shop_id AND s.owner_id = auth.uid()::text)
      )
    )
  );

CREATE TABLE IF NOT EXISTS public.order_status_history (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  actor_role TEXT NOT NULL DEFAULT 'system',
  actor_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_history_order ON public.order_status_history(order_id, created_at ASC);

ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS order_history_select_policy ON public.order_status_history;
CREATE POLICY order_history_select_policy ON public.order_status_history
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_id AND (
        o.customer_id = auth.uid()::text
        OR public.current_user_role() = 'admin'
        OR EXISTS (SELECT 1 FROM public.shops s WHERE s.id = o.shop_id AND s.owner_id = auth.uid()::text)
      )
    )
  );

CREATE TABLE IF NOT EXISTS public.search_history (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  query_text TEXT NOT NULL,
  category_name TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  area TEXT NOT NULL DEFAULT '',
  pin_code TEXT NOT NULL DEFAULT '',
  results_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_search_history_user ON public.search_history(user_id, created_at DESC);

ALTER TABLE public.search_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS search_history_own ON public.search_history;
CREATE POLICY search_history_own ON public.search_history
  FOR ALL USING (user_id = auth.uid()::text OR public.current_user_role() = 'admin')
  WITH CHECK (user_id = auth.uid()::text OR public.current_user_role() = 'admin');

-- ============================================================================
-- MASTER PLATFORM ENHANCEMENTS (ADDITIVE & NON-DESTRUCTIVE)
-- ============================================================================

-- 1. Password reset tokens (server-side service_role only)
CREATE TABLE IF NOT EXISTS public.password_reset_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_password_reset_email ON public.password_reset_tokens(email, created_at DESC);
ALTER TABLE public.password_reset_tokens ENABLE ROW LEVEL SECURITY;

-- 2. Verification history timeline
CREATE TABLE IF NOT EXISTS public.verification_history (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL,
  claim_id TEXT NULL,
  previous_status TEXT NOT NULL DEFAULT '',
  new_status TEXT NOT NULL,
  actor_id TEXT NULL,
  actor_email TEXT NOT NULL DEFAULT '',
  actor_role TEXT NOT NULL DEFAULT 'system',
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_verification_history_shop ON public.verification_history(shop_id, created_at DESC);
ALTER TABLE public.verification_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS verification_history_select_policy ON public.verification_history;
CREATE POLICY verification_history_select_policy ON public.verification_history
  FOR SELECT USING (
    public.current_user_role() = 'admin'
    OR EXISTS (SELECT 1 FROM public.shops s WHERE s.id = shop_id AND s.owner_id = auth.uid()::text)
  );

-- 3. Rich Local Offers & Favorite Offers
ALTER TABLE IF EXISTS public.offers ADD COLUMN IF NOT EXISTS image_url TEXT NOT NULL DEFAULT '';
ALTER TABLE IF EXISTS public.offers ADD COLUMN IF NOT EXISTS original_price NUMERIC NULL;
ALTER TABLE IF EXISTS public.offers ADD COLUMN IF NOT EXISTS discounted_price NUMERIC NULL;
ALTER TABLE IF EXISTS public.offers ADD COLUMN IF NOT EXISTS start_date TEXT NOT NULL DEFAULT '';
ALTER TABLE IF EXISTS public.offers ADD COLUMN IF NOT EXISTS offer_category TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.favorite_offers (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  offer_id TEXT NOT NULL REFERENCES public.offers(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, offer_id)
);
CREATE INDEX IF NOT EXISTS idx_favorite_offers_user ON public.favorite_offers(user_id);
ALTER TABLE public.favorite_offers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS favorite_offers_own ON public.favorite_offers;
CREATE POLICY favorite_offers_own ON public.favorite_offers
  FOR ALL USING (user_id = auth.uid()::text)
  WITH CHECK (user_id = auth.uid()::text);

-- 4. 4-State Customer Enquiries with optional Product context
ALTER TABLE IF EXISTS public.customer_enquiries ADD COLUMN IF NOT EXISTS product_id TEXT NULL;
ALTER TABLE IF EXISTS public.customer_enquiries ADD COLUMN IF NOT EXISTS product_name TEXT NOT NULL DEFAULT '';
ALTER TABLE IF EXISTS public.customer_enquiries ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ NULL;
ALTER TABLE IF EXISTS public.customer_enquiries DROP CONSTRAINT IF EXISTS customer_enquiries_status_check;
ALTER TABLE IF EXISTS public.customer_enquiries ADD CONSTRAINT customer_enquiries_status_check
  CHECK (status IN ('New', 'Pending', 'Responded', 'Replied', 'Closed'));

-- 5. Reviews verified-purchase & max-1-per-customer-per-shop index
ALTER TABLE IF EXISTS public.reviews ADD COLUMN IF NOT EXISTS verified_purchase BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX IF NOT EXISTS idx_reviews_shop_customer ON public.reviews(shop_id, customer_id);

-- 6. Reports target linking (shop / review / promotion)
ALTER TABLE IF EXISTS public.reports ADD COLUMN IF NOT EXISTS target_type TEXT NOT NULL DEFAULT 'shop';
ALTER TABLE IF EXISTS public.reports ADD COLUMN IF NOT EXISTS review_id TEXT NULL;
ALTER TABLE IF EXISTS public.reports ADD COLUMN IF NOT EXISTS promotion_id TEXT NULL;

-- 7. Promotional Posts & NearNest Shorts product linking + copyright attestation
ALTER TABLE IF EXISTS public.promotional_posts ADD COLUMN IF NOT EXISTS linked_product_id TEXT NOT NULL DEFAULT '';
ALTER TABLE IF EXISTS public.promotional_posts ADD COLUMN IF NOT EXISTS linked_product_name TEXT NOT NULL DEFAULT '';
ALTER TABLE IF EXISTS public.promotional_posts ADD COLUMN IF NOT EXISTS copyright_confirmed BOOLEAN NOT NULL DEFAULT FALSE;

-- 8. Expand user_events event_type check for offer_impression / offer_click
ALTER TABLE IF EXISTS public.user_events DROP CONSTRAINT IF EXISTS user_events_event_type_check;
ALTER TABLE IF EXISTS public.user_events ADD CONSTRAINT user_events_event_type_check
  CHECK (
    event_type IN (
      'business_view', 'product_view', 'search',
      'promotion_view', 'promotion_click',
      'offer_impression', 'offer_click',
      'enquiry', 'favorite_add'
    )
  );




