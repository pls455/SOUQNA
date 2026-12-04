import type { AdKind, AdPeriod } from '../services/supabaseRepository';
import type { PlatformSettings } from '../types/marketplace';

export const AD_KIND_LABELS: Record<AdKind, string> = {
  product: 'منتج مميز',
  store: 'متجر مميز',
  banner: 'بانر الصفحة الرئيسية',
};
export const AD_PERIOD_LABELS: Record<AdPeriod, string> = { day: 'يوم', week: 'أسبوع' };

/** Which periods exist for each kind. */
export const AD_PERIODS: Record<AdKind, AdPeriod[]> = {
  product: ['day', 'week'],
  store: ['week'],
  banner: ['week'],
};

export function adPriceOf(s: Partial<PlatformSettings> | null | undefined, kind: AdKind, period: AdPeriod): number {
  if (kind === 'product') return period === 'day' ? s?.adPriceProductDay ?? 10 : s?.adPriceProductWeek ?? 49;
  if (kind === 'store') return s?.adPriceStoreWeek ?? 25;
  return s?.adPriceBannerWeek ?? 79;
}

export function adDaysOf(s: Partial<PlatformSettings> | null | undefined, kind: AdKind, period: AdPeriod): number {
  if (kind === 'product') return period === 'day' ? s?.adDaysProductDay ?? 1 : s?.adDaysProductWeek ?? 7;
  if (kind === 'store') return s?.adDaysStoreWeek ?? 7;
  return s?.adDaysBannerWeek ?? 7;
}
