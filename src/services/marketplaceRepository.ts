import type {
  AuditLogEntry,
  CartItem,
  Category,
  ContentReport,
  Coupon,
  GazaRegion,
  Order,
  OrderComplaint,
  PaymentRecord,
  PlatformSettings,
  PlatformUser,
  Product,
  StaffActivityEntry,
  StaffMember,
  Store,
  StoreApplication,
  SubscriptionPlan,
} from '../types/marketplace';
import {
  INITIAL_APPLICATIONS,
  INITIAL_AUDIT_LOGS,
  INITIAL_CATEGORIES,
  INITIAL_COMPLAINTS,
  INITIAL_COUPONS,
  INITIAL_ORDERS,
  INITIAL_PAYMENTS,
  INITIAL_PLANS,
  INITIAL_PLATFORM_SETTINGS,
  INITIAL_PRODUCTS,
  INITIAL_REPORTS,
  INITIAL_STAFF,
  INITIAL_STAFF_ACTIVITY,
  INITIAL_STORES,
  INITIAL_USERS,
} from '../data/seedData';

export interface BuyerAccountState {
  signedIn: boolean;
  name: string;
  phone: string;
  email: string;
  addresses: { id: string; region: GazaRegion; address: string }[];
}

export interface MarketplaceSnapshot {
  version: number;
  categories: Category[];
  stores: Store[];
  products: Product[];
  orders: Order[];
  applications: StoreApplication[];
  plans: SubscriptionPlan[];
  staff: StaffMember[];
  staffActivity: StaffActivityEntry[];
  payments: PaymentRecord[];
  coupons: Coupon[];
  users: PlatformUser[];
  reports: ContentReport[];
  complaints: OrderComplaint[];
  auditLogs: AuditLogEntry[];
  platformSettings: PlatformSettings;
  cartsByStore: Record<string, CartItem[]>;
  favorites: string[];
  searchHistory: string[];
  buyerAccount: BuyerAccountState;
}

const STORAGE_KEY = 'souqna_marketplace_v1';
export const CURRENT_VERSION = 4;

export function getInitialSnapshot(): MarketplaceSnapshot {
  return {
    version: CURRENT_VERSION,
    categories: INITIAL_CATEGORIES,
    stores: INITIAL_STORES,
    products: INITIAL_PRODUCTS,
    orders: INITIAL_ORDERS,
    applications: INITIAL_APPLICATIONS,
    plans: INITIAL_PLANS,
    staff: INITIAL_STAFF,
    staffActivity: INITIAL_STAFF_ACTIVITY,
    payments: INITIAL_PAYMENTS,
    coupons: INITIAL_COUPONS,
    users: INITIAL_USERS,
    reports: INITIAL_REPORTS,
    complaints: INITIAL_COMPLAINTS,
    auditLogs: INITIAL_AUDIT_LOGS,
    platformSettings: INITIAL_PLATFORM_SETTINGS,
    cartsByStore: {},
    favorites: [],
    searchHistory: [],
    buyerAccount: {
      signedIn: false,
      name: 'زائر كريم',
      phone: '',
      email: '',
      addresses: [],
    },
  };
}

/** Most orders kept on a device for guest tracking. */
const MAX_LOCAL_ORDERS = 20;

/**
 * What is allowed to stay in the browser: the buyer's own cart, favorites, search history, account
 * form data, the orders this device placed, and small public settings. Everything else (stores,
 * products, other customers' orders, users, payments, coupons, logs, staff) is cloud data and is
 * never written to local storage.
 */
export function toStoredSnapshot(snapshot: MarketplaceSnapshot): Partial<MarketplaceSnapshot> {
  return {
    version: snapshot.version,
    categories: snapshot.categories,
    plans: snapshot.plans,
    platformSettings: snapshot.platformSettings,
    cartsByStore: snapshot.cartsByStore,
    favorites: snapshot.favorites,
    searchHistory: snapshot.searchHistory,
    buyerAccount: snapshot.buyerAccount,
    orders: snapshot.orders
      .filter((o) => o.placedHere)
      .slice(0, MAX_LOCAL_ORDERS)
      .map(({ internalNote: _internalNote, ...order }) => order),
  };
}

export interface MarketplaceRepository {
  load(): MarketplaceSnapshot;
  save(snapshot: MarketplaceSnapshot): void;
  reset(): MarketplaceSnapshot;
}

export const localMarketplaceRepository: MarketplaceRepository = {
  load(): MarketplaceSnapshot {
    if (typeof window === 'undefined') return getInitialSnapshot();
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return getInitialSnapshot();
      const parsed = JSON.parse(raw) as Partial<MarketplaceSnapshot>;
      if (parsed.version !== CURRENT_VERSION) {
        return getInitialSnapshot();
      }
      const base = getInitialSnapshot();
      // Only the small "device" part of an old snapshot is read back. Stores, products, users,
      // payments, coupons, logs and other people's orders always come fresh from the cloud, so
      // whatever an older version of the app left in this browser is ignored (and removed on the
      // next save).
      return {
        ...base,
        categories: Array.isArray(parsed.categories) && parsed.categories.length > 0 ? parsed.categories : base.categories,
        plans: Array.isArray(parsed.plans) && parsed.plans.length > 0 ? parsed.plans : base.plans,
        orders: Array.isArray(parsed.orders) ? parsed.orders.filter((o) => o && o.placedHere) : base.orders,
        cartsByStore: parsed.cartsByStore && typeof parsed.cartsByStore === 'object' ? parsed.cartsByStore : base.cartsByStore,
        favorites: Array.isArray(parsed.favorites) ? parsed.favorites : base.favorites,
        searchHistory: Array.isArray(parsed.searchHistory) ? parsed.searchHistory : base.searchHistory,
        buyerAccount: { ...base.buyerAccount, ...(parsed.buyerAccount || {}) },
        platformSettings: { ...base.platformSettings, ...(parsed.platformSettings || {}) },
      };
    } catch {
      return getInitialSnapshot();
    }
  },

  save(snapshot: MarketplaceSnapshot): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(toStoredSnapshot(snapshot)));
    } catch {
      // Ignore storage quota errors
    }
  },

  reset(): MarketplaceSnapshot {
    const fresh = getInitialSnapshot();
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
      } catch {
        // ignore
      }
    }
    return fresh;
  },
};
