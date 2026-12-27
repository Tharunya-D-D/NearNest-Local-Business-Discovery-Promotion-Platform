import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../services/api';
import type {
  CustomerEnquiry,
  OrderRecord,
  OwnershipClaimItem,
  PromotionalPost,
  Shop,
  VendorSalesOverview,
} from '../types';
import { useApp } from './AppContext';

interface VendorContextValue {
  vendorShops: Shop[];
  activeShop: Shop | null;
  canManageActiveShop: boolean;
  isPendingDetailsShop: boolean;
  selectedShopId: string;
  setSelectedShopId: (id: string) => void;
  vendorEnquiries: CustomerEnquiry[];
  vendorClaims: OwnershipClaimItem[];
  vendorPromotions: PromotionalPost[];
  vendorOrders: OrderRecord[];
  vendorSalesOverview: VendorSalesOverview;
  loadingVendor: boolean;
  vendorError: string | null;
  reloadVendorData: (silent?: boolean) => Promise<void>;
}

const EMPTY_SALES_OVERVIEW: VendorSalesOverview = {
  totalOrders: 0,
  pendingOrders: 0,
  activeOrders: 0,
  completedOrders: 0,
  cancelledOrRejectedOrders: 0,
  completedRevenue: 0,
};

const VendorContext = createContext<VendorContextValue | null>(null);

export const VendorProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { sessionUser, authLoading } = useApp();
  const [vendorShops, setVendorShops] = useState<Shop[]>([]);
  const [selectedShopId, setSelectedShopId] = useState<string>('');
  const [vendorEnquiries, setVendorEnquiries] = useState<CustomerEnquiry[]>([]);
  const [vendorClaims, setVendorClaims] = useState<OwnershipClaimItem[]>([]);
  const [vendorPromotions, setVendorPromotions] = useState<PromotionalPost[]>([]);
  const [vendorOrders, setVendorOrders] = useState<OrderRecord[]>([]);
  const [vendorSalesOverview, setVendorSalesOverview] =
    useState<VendorSalesOverview>(EMPTY_SALES_OVERVIEW);
  const [loadingVendor, setLoadingVendor] = useState<boolean>(true);
  const [vendorError, setVendorError] = useState<string | null>(null);

  const reloadVendorData = useCallback(async (silent = false) => {
    if (!sessionUser || sessionUser.role !== 'vendor') {
      setVendorShops([]);
      setVendorEnquiries([]);
      setVendorClaims([]);
      setVendorPromotions([]);
      setVendorOrders([]);
      setVendorSalesOverview(EMPTY_SALES_OVERVIEW);
      setLoadingVendor(false);
      return;
    }
    if (!silent) {
      setLoadingVendor(true);
    }
    setVendorError(null);
    try {
      const [shopsRes, claimsRes, promosRes] = await Promise.all([
        api.getVendorShops(),
        api.getVendorClaims().catch(() => ({ claims: [] })),
        api.getVendorPromotions().catch(() => ({ promotions: [] })),
      ]);
      setVendorShops(shopsRes.shops);
      setVendorEnquiries(shopsRes.enquiries);
      setVendorClaims(claimsRes.claims);
      setVendorPromotions(promosRes.promotions);

      const resolvedShopId =
        selectedShopId && shopsRes.shops.some((s) => s.id === selectedShopId)
          ? selectedShopId
          : shopsRes.shops[0]?.id || '';
      setSelectedShopId(resolvedShopId);

      if (resolvedShopId) {
        const ordersRes = await api
          .getVendorOrders(resolvedShopId)
          .catch(() => ({ orders: [], salesOverview: EMPTY_SALES_OVERVIEW }));
        setVendorOrders(ordersRes.orders);
        setVendorSalesOverview(ordersRes.salesOverview);
      } else {
        setVendorOrders([]);
        setVendorSalesOverview(EMPTY_SALES_OVERVIEW);
      }
    } catch (err: any) {
      if (!silent) {
        setVendorError(err?.message || 'Unable to load your shop workspace');
      }
    } finally {
      if (!silent) {
        setLoadingVendor(false);
      }
    }
  }, [sessionUser, selectedShopId]);

  useEffect(() => {
    if (!authLoading) {
      reloadVendorData();
    }
  }, [authLoading, reloadVendorData]);

  const activeShop = useMemo(() => {
    if (vendorShops.length === 0) return null;
    return vendorShops.find((s) => s.id === selectedShopId) || vendorShops[0];
  }, [vendorShops, selectedShopId]);

  const canManageActiveShop = useMemo(() => {
    return Boolean(activeShop && activeShop.status === 'active' && activeShop.ownershipStatus === 'Verified');
  }, [activeShop]);

  const isPendingDetailsShop = useMemo(() => {
    return Boolean(activeShop && activeShop.approvalStatus === 'PENDING_DETAILS');
  }, [activeShop]);

  return (
    <VendorContext.Provider
      value={{
        vendorShops,
        activeShop,
        canManageActiveShop,
        isPendingDetailsShop,
        selectedShopId: activeShop?.id || '',
        setSelectedShopId,
        vendorEnquiries,
        vendorClaims,
        vendorPromotions,
        vendorOrders,
        vendorSalesOverview,
        loadingVendor,
        vendorError,
        reloadVendorData,
      }}
    >
      {children}
    </VendorContext.Provider>
  );
};

export function useVendor(): VendorContextValue {
  const ctx = useContext(VendorContext);
  if (!ctx) throw new Error('useVendor must be used inside VendorProvider');
  return ctx;
}
