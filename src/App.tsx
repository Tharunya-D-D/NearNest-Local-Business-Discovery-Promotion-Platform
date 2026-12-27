/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { CustomerLocationModal } from './components/CustomerLocationModal';
import { AppProvider, useApp } from './context/AppContext';
import { VendorProvider } from './context/VendorContext';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { BusinessDetailsPage } from './pages/BusinessDetailsPage';
import { CartCheckoutPage } from './pages/CartCheckoutPage';
import { CustomerLoginPage } from './pages/CustomerLoginPage';
import { CustomerProfilePage } from './pages/CustomerProfilePage';
import { CustomerRegisterPage } from './pages/CustomerRegisterPage';
import { ExplorePage } from './pages/ExplorePage';
import { HomePage } from './pages/HomePage';
import { NearbyOffersPage } from './pages/NearbyOffersPage';
import { ShortsPage } from './pages/ShortsPage';
import { VendorAnalyticsPage } from './pages/VendorAnalyticsPage';
import { VendorClaimBusinessPage } from './pages/VendorClaimBusinessPage';
import { VendorDeliveryPage } from './pages/VendorDeliveryPage';
import { VendorEnquiriesPage } from './pages/VendorEnquiriesPage';
import { VendorLoginPage } from './pages/VendorLoginPage';
import { VendorOffersPage } from './pages/VendorOffersPage';
import { VendorOrdersPage } from './pages/VendorOrdersPage';
import { VendorProductsPage } from './pages/VendorProductsPage';
import { VendorProfilePage } from './pages/VendorProfilePage';
import { VendorPromotionsPage } from './pages/VendorPromotionsPage';
import { VendorRegisterPage } from './pages/VendorRegisterPage';

const AppRouter: React.FC = () => {
  const { route } = useApp();

  switch (route) {
    case 'home':
      return <HomePage />;
    case 'explore':
      return <ExplorePage />;
    case 'nearby-offers':
      return <NearbyOffersPage />;
    case 'shorts':
      return <ShortsPage />;
    case 'cart-checkout':
      return <CartCheckoutPage />;
    case 'business-details':
      return <BusinessDetailsPage />;
    case 'customer-login':
      return <CustomerLoginPage />;
    case 'customer-register':
      return <CustomerRegisterPage />;
    case 'customer-profile':
      return <CustomerProfilePage />;
    case 'vendor-login':
      return <VendorLoginPage />;
    case 'vendor-register':
      return <VendorRegisterPage />;
    case 'vendor-dashboard':
      return <VendorProfilePage />;
    case 'vendor-claim':
      return <VendorClaimBusinessPage />;
    case 'vendor-products':
      return <VendorProductsPage />;
    case 'vendor-delivery':
      return <VendorDeliveryPage />;
    case 'vendor-orders':
      return <VendorOrdersPage />;
    case 'vendor-offers':
      return <VendorOffersPage />;
    case 'vendor-promotions':
      return <VendorPromotionsPage />;
    case 'vendor-enquiries':
      return <VendorEnquiriesPage />;
    case 'vendor-analytics':
      return <VendorAnalyticsPage />;
    case 'admin-login':
      return <AdminLoginPage />;
    case 'admin-dashboard':
      return <AdminDashboardPage />;
    default:
      return <HomePage />;
  }
};

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected display error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('NearNest UI ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-light-surface-container-low p-6">
          <div className="max-w-md w-full bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col gap-4 text-center">
            <span className="material-symbols-outlined text-4xl text-light-error mx-auto" aria-hidden="true">
              error
            </span>
            <h1 className="font-headline text-headline-sm text-light-on-surface">
              Something went wrong
            </h1>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              {this.state.message}
            </p>
            <div className="flex items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, message: '' });
                  window.location.href = '/';
                }}
                className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-on-surface cursor-pointer"
              >
                Go Home
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md cursor-pointer"
              >
                Reload Page
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AppProvider>
        <VendorProvider>
          <AppRouter />
          <CustomerLocationModal />
        </VendorProvider>
      </AppProvider>
    </AppErrorBoundary>
  );
}


