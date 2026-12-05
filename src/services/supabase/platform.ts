import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabaseClient';
import type {
  Category,
  PlatformSettings,
  SubscriptionPlan,
} from '../../types/marketplace';

export async function persistPlatformSettingsToSupabase(
  settings: PlatformSettings
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client
    .from('platform_settings')
    .update({
      platform_name: settings.platformName,
      supported_regions: settings.supportedRegions,
      username_min_length: settings.usernameMinLength,
      guest_checkout_enabled: settings.guestCheckoutEnabled,
      maintenance_mode: settings.maintenanceMode,
      support_whatsapp: settings.supportWhatsapp,
      buyer_terms_summary: settings.buyerTermsSummary,
      hero_badge: settings.heroBadge,
      hero_title: settings.heroTitle,
      hero_subtitle: settings.heroSubtitle,
      hero_primary_label: settings.heroPrimaryLabel,
      hero_secondary_label: settings.heroSecondaryLabel,
      hero_image_url: settings.heroImageUrl || null,
      subscription_grace_days: Math.min(60, Math.max(0, Math.round(settings.subscriptionGraceDays))),
      yearly_discount_percent: Math.min(90, Math.max(0, Math.round(settings.yearlyDiscountPercent))),
      referral_reward_percent: Math.min(100, Math.max(0, Math.round(settings.referralRewardPercent))),
      referral_monthly_cap: Math.min(100, Math.max(0, Math.round(settings.referralMonthlyCap))),
      ad_credit_price: Math.min(10000, Math.max(0.5, Number(settings.adCreditPrice) || 1)),
      ...(settings.adPriceProductDay != null ? { ad_price_product_day: Math.max(1, Number(settings.adPriceProductDay) || 10) } : {}),
      ...(settings.adPriceProductWeek != null ? { ad_price_product_week: Math.max(1, Number(settings.adPriceProductWeek) || 49) } : {}),
      ...(settings.adPriceStoreWeek != null ? { ad_price_store_week: Math.max(1, Number(settings.adPriceStoreWeek) || 25) } : {}),
      ...(settings.adDaysProductDay != null ? { ad_days_product_day: Math.min(365, Math.max(1, Math.round(Number(settings.adDaysProductDay)) || 1)) } : {}),
      ...(settings.adDaysProductWeek != null ? { ad_days_product_week: Math.min(365, Math.max(1, Math.round(Number(settings.adDaysProductWeek)) || 7)) } : {}),
      ...(settings.adDaysStoreWeek != null ? { ad_days_store_week: Math.min(365, Math.max(1, Math.round(Number(settings.adDaysStoreWeek)) || 7)) } : {}),
      ...(settings.adDaysBannerWeek != null ? { ad_days_banner_week: Math.min(365, Math.max(1, Math.round(Number(settings.adDaysBannerWeek)) || 7)) } : {}),
      ...(settings.adPriceBannerWeek != null ? { ad_price_banner_week: Math.max(1, Number(settings.adPriceBannerWeek) || 79) } : {}),
    })
    .eq('id', 1);
  return !error;
}

export async function insertCategoryToSupabase(
  category: Pick<Category, 'name' | 'slug' | 'iconName' | 'active' | 'sortOrder'>
): Promise<string | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client
    .from('categories')
    .insert({
      name: category.name,
      slug: category.slug,
      icon_name: category.iconName,
      active: category.active,
      sort_order: category.sortOrder,
      product_count: 0,
    })
    .select('id')
    .single();
  if (error || !data) return null;
  return String(data.id);
}

export async function updateCategoryInSupabase(
  catId: string,
  patch: Partial<Pick<Category, 'name' | 'active' | 'sortOrder' | 'iconName'>>
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const row: Record<string, unknown> = {};
  if (patch.name !== undefined) row.name = patch.name;
  if (patch.active !== undefined) row.active = patch.active;
  if (patch.sortOrder !== undefined) row.sort_order = patch.sortOrder;
  if (patch.iconName !== undefined) row.icon_name = patch.iconName;
  const { error } = await client.from('categories').update(row).eq('id', catId);
  return !error;
}

export async function deleteCategoryFromSupabase(catId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client.from('categories').delete().eq('id', catId);
  return !error;
}

export async function persistPlanToSupabase(plan: SubscriptionPlan): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client
    .from('subscription_plans')
    .update({
      name: plan.name,
      subtitle: plan.subtitle,
      monthly_price: plan.monthlyPrice,
      max_products: plan.maxProducts,
      featured_hours_monthly: plan.featuredHoursMonthly ?? 0,
      features: plan.features,
    })
    .eq('id', plan.id);
  return !error;
}
