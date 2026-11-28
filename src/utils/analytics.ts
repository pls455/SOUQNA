import type { Order, Product } from '../types/marketplace';

export type AnalyticsPeriod = 'week' | 'month';

export interface AnalyticsPoint {
  label: string;
  sales: number;
  orders: number;
}

export interface ProductChartPoint {
  name: string;
  views: number;
  stock: number;
}

const DAY_FMT = new Intl.DateTimeFormat('ar', { weekday: 'short' });
const MONTH_FMT = new Intl.DateTimeFormat('ar', { month: 'long' });

function parseOrderDate(order: Order): Date | null {
  const d = new Date(order.createdAt);
  return Number.isNaN(d.getTime()) ? null : d;
}

function isCountable(order: Order): boolean {
  return order.status !== 'rejected' && order.status !== 'cancelled';
}

/**
 * Builds the merchant analytics series from REAL orders only.
 * No synthetic weights, no floors: an empty bucket is a zero, and a store
 * with no orders sees an honest empty chart.
 */
export function buildStoreAnalyticsSeries(params: {
  orders: Order[];
  products: Product[];
  period: AnalyticsPeriod;
}): {
  series: AnalyticsPoint[];
  productBreakdown: ProductChartPoint[];
  totalSales: number;
  totalOrders: number;
  totalProductViews: number;
} {
  const { orders, products, period } = params;
  const countable = orders.filter(isCountable);

  const buckets: { start: Date; end: Date; label: string }[] = [];
  const now = new Date();

  if (period === 'week') {
    for (let i = 6; i >= 0; i--) {
      const start = new Date(now);
      start.setHours(0, 0, 0, 0);
      start.setDate(start.getDate() - i);
      const end = new Date(start);
      end.setDate(end.getDate() + 1);
      buckets.push({ start, end, label: DAY_FMT.format(start) });
    }
  } else {
    for (let i = 5; i >= 0; i--) {
      const start = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const end = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
      buckets.push({ start, end, label: MONTH_FMT.format(start) });
    }
  }

  const series: AnalyticsPoint[] = buckets.map(({ start, end, label }) => {
    const inBucket = countable.filter((o) => {
      const d = parseOrderDate(o);
      return d !== null && d >= start && d < end;
    });
    return {
      label,
      sales: inBucket.reduce((s, o) => s + o.total, 0),
      orders: inBucket.length,
    };
  });

  const productBreakdown: ProductChartPoint[] = [...products]
    .sort((a, b) => b.views - a.views)
    .slice(0, 5)
    .map((p) => ({
      name: p.name.length > 18 ? `${p.name.slice(0, 18)}…` : p.name,
      views: p.views,
      stock: p.stock,
    }));

  return {
    series,
    productBreakdown,
    totalSales: countable.reduce((s, o) => s + o.total, 0),
    totalOrders: countable.length,
    totalProductViews: products.reduce((s, p) => s + p.views, 0),
  };
}
