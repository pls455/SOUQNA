import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabaseClient';
import {
  DEFAULT_NOTIFICATION_PREFS,
  type AppNotification,
  type NotificationPrefs,
} from '../types/marketplace';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AuditLogEntry,
  Category,
  ContentReport,
  Coupon,
  ProblemReport,
  Order,
  OrderComplaint,
  PlatformUser,
  ProductReview,
  PaymentRecord,
  PlatformSettings,
  Product,
  StaffActivityEntry,
  StaffMember,
  Store,
  StoreApplication,
  SubscriptionPlan,
} from '../types/marketplace';
import { addPlanMonth, localDateString, nowStamp } from '../utils/marketplace';

// Public store columns only. Never add owner_id, owner_name or email here.
const PUBLIC_STORE_COLUMNS =
  'id,name,username,phone,whatsapp,region,description,cover_image_url,logo_text,verified,featured,status,rating,review_count,followers_count,plan,plan_start_date,plan_end_date,delivery_fees,min_order_amount,free_delivery_above,policies,views,created_at,featured_since,featured_hours_used,featured_usage_month,billing_period,next_plan,referred_by_store_id,working_hours,order_notifications_enabled';

export interface SupabaseBootstrapPayload {
  categories: Category[];
  stores: Store[];
  products: Product[];
  plans: SubscriptionPlan[];
  platformSettings: PlatformSettings | null;
  applications: StoreApplication[];
  payments: PaymentRecord[];
  orders: Order[];
}

/**
 * Fetches live marketplace entities from Supabase PostgreSQL when configured.
 * Returns null when Supabase environment variables are not connected yet.
 */
async function fetchSupabaseMarketplaceDataOnce(): Promise<SupabaseBootstrapPayload | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;

  try {
    const [catRes, storeRes, prodRes, planRes, settingsRes, appRes, payRes, ordRes, revRes, privRes] = await Promise.all([
      client.from('categories').select('*').order('sort_order', { ascending: true }),
      client.from('stores').select(PUBLIC_STORE_COLUMNS).order('created_at', { ascending: false }),
      client.from('products').select('*').eq('archived', false).order('created_at', { ascending: false }),
      client.from('subscription_plans').select('*'),
      client.from('platform_settings').select('*').eq('id', 1).maybeSingle(),
      client.from('store_applications').select('*').order('submitted_at', { ascending: false }).limit(100),
      client.from('payments').select('*').order('created_at', { ascending: false }).limit(100),
      client.from('orders').select('*').order('created_at', { ascending: false }).limit(200),
      client.from('product_reviews').select('*').order('created_at', { ascending: false }).limit(500),
      // Owner id/name/email are not public: the database returns them only to the owner and admins.
      client.rpc('get_store_private'),
    ]);

    // Kept out of the Promise.all above: its tuple inference stops at 10 entries.
    const varRes = await client.from('product_variants').select('*');

    const privateByStore = new Map<string, { owner_id: string | null; owner_name: string | null; email: string | null }>();
    for (const r of (privRes.data as { store_id: string; owner_id: string | null; owner_name: string | null; email: string | null }[] | null) || []) {
      privateByStore.set(String(r.store_id), r);
    }

    if (catRes.error || storeRes.error || prodRes.error) {
      return null;
    }

    const categories: Category[] = (catRes.data || []).map((row) => ({
      id: String(row.id),
      name: String(row.name),
      slug: String(row.slug),
      iconName: String(row.icon_name || 'Tag'),
      productCount: Number(row.product_count || 0),
      active: Boolean(row.active),
      sortOrder: Number(row.sort_order || 0),
    }));

    const stores: Store[] = (storeRes.data || []).map((row) => ({
      id: String(row.id),
      ownerId: privateByStore.get(String(row.id))?.owner_id || undefined,
      name: String(row.name),
      username: String(row.username),
      ownerName: String(privateByStore.get(String(row.id))?.owner_name || ''),
      email: String(privateByStore.get(String(row.id))?.email || ''),
      phone: String(row.phone),
      whatsapp: String(row.whatsapp),
      region: row.region,
      description: String(row.description || ''),
      coverImage: String(row.cover_image_url || ''),
      logoText: String(row.logo_text || 'م'),
      verified: Boolean(row.verified),
      featured: Boolean(row.featured),
      featuredHoursUsed: Number(row.featured_hours_used || 0),
      status: row.status,
      rating: Number(row.rating || 5),
      reviewCount: Number(row.review_count || 0),
      followersCount: Number(row.followers_count || 0),
      workingHours: String(row.working_hours || ''),
      plan: row.plan,
      planStartDate: String(row.plan_start_date || ''),
      planEndDate: String(row.plan_end_date || ''),
      billingPeriod: row.billing_period === 'yearly' ? 'yearly' : 'monthly',
      nextPlan: row.next_plan ? (row.next_plan as Store['plan']) : undefined,
      deliveryFees: (row.delivery_fees as Store['deliveryFees']) || {},
      minOrderAmount: row.min_order_amount != null ? Number(row.min_order_amount) : undefined,
      freeDeliveryAbove: row.free_delivery_above != null ? Number(row.free_delivery_above) : undefined,
      policies: String(row.policies || ''),
      orderNotificationsEnabled: row.order_notifications_enabled !== false,
      views: Number(row.views || 0),
      createdAt: String(row.created_at || ''),
    }));

    const products: Product[] = (prodRes.data || []).map((row) => ({
      id: String(row.id),
      storeId: String(row.store_id),
      categoryId: String(row.category_id || ''),
      name: String(row.name),
      description: String(row.description || ''),
      price: Number(row.price || 0),
      compareAtPrice: row.compare_at_price != null ? Number(row.compare_at_price) : undefined,
      salePrice: row.sale_price != null ? Number(row.sale_price) : undefined,
      saleStartsAt: row.sale_starts_at ? String(row.sale_starts_at) : undefined,
      saleEndsAt: row.sale_ends_at ? String(row.sale_ends_at) : undefined,
      images: Array.isArray(row.images) ? row.images.map(String) : [],
      sizes: Array.isArray(row.sizes) ? row.sizes.map(String) : [],
      colors: Array.isArray(row.colors) ? row.colors.map(String) : [],
      stock: Number(row.stock || 0),
      available: Boolean(row.available),
      archived: Boolean(row.archived),
      pausedByPlan: Boolean(row.paused_by_plan),
      variants: [],
      colorImages:
        row.color_images && typeof row.color_images === 'object'
          ? (row.color_images as Record<string, string[]>)
          : {},
      lowStockThreshold: row.low_stock_threshold != null ? Number(row.low_stock_threshold) : undefined,
      views: Number(row.views || 0),
      rating: Number(row.rating || 5),
      reviewCount: Number(row.review_count || 0),
      soldCount: Number(row.sold_count || 0),
      createdAt: String(row.created_at || ''),
      reviews: [],
    }));

    if (!varRes.error && varRes.data) {
      const byProduct = new Map<string, Product['variants']>();
      for (const row of varRes.data) {
        const list = byProduct.get(String(row.product_id)) ?? [];
        list.push({
          id: String(row.id),
          color: String(row.color || ''),
          size: String(row.size || ''),
          price: row.price != null ? Number(row.price) : undefined,
          stock: Number(row.stock || 0),
          lowStockThreshold: row.low_stock_threshold != null ? Number(row.low_stock_threshold) : undefined,
        });
        byProduct.set(String(row.product_id), list);
      }
      for (const p of products) {
        p.variants = byProduct.get(p.id) ?? [];
      }
    }

    // Attach persisted verified reviews to their products.
    if (!revRes.error && revRes.data) {
      const byProduct = new Map<string, ProductReview[]>();
      for (const row of revRes.data) {
        const list = byProduct.get(String(row.product_id)) ?? [];
        list.push({
          id: String(row.id),
          author: String(row.author || 'مشتري من سوقنا'),
          rating: Number(row.rating || 5),
          comment: String(row.comment || ''),
          date: String(row.created_at || '').slice(0, 10),
          images: Array.isArray(row.images) ? row.images.map(String) : [],
          merchantReply: row.merchant_reply ? String(row.merchant_reply) : undefined,
          merchantReplyAt: row.merchant_reply_at ? String(row.merchant_reply_at) : undefined,
        });
        byProduct.set(String(row.product_id), list);
      }
      for (const p of products) {
        p.reviews = byProduct.get(p.id) ?? [];
      }
    }

    const plans: SubscriptionPlan[] = (planRes.data || []).map((row) => ({
      id: row.id,
      name: String(row.name),
      subtitle: String(row.subtitle || ''),
      monthlyPrice: Number(row.monthly_price || 0),
      maxProducts: Number(row.max_products || 50),
      featuredHoursMonthly: Number(row.featured_hours_monthly || 0),
      features: Array.isArray(row.features) ? row.features.map(String) : [],
    }));

    const platformSettings: PlatformSettings | null = settingsRes.data
      ? {
          platformName: String(settingsRes.data.platform_name || 'سوقنا'),
          supportedRegions: settingsRes.data.supported_regions || [],
          usernameMinLength: Number(settingsRes.data.username_min_length || 3),
          guestCheckoutEnabled: Boolean(settingsRes.data.guest_checkout_enabled),
          maintenanceMode: Boolean(settingsRes.data.maintenance_mode),
          supportWhatsapp: String(settingsRes.data.support_whatsapp || ''),
          buyerTermsSummary: String(settingsRes.data.buyer_terms_summary || ''),
          heroBadge:
            String(settingsRes.data.hero_badge || '').trim() || 'منصة التجارة المحلية في قطاع غزة',
          heroTitle:
            String(settingsRes.data.hero_title || '').trim() ||
            'تسوّق مباشرة من متاجر غزة الموثقة بكل ثقة وسهولة',
          heroSubtitle:
            String(settingsRes.data.hero_subtitle || '').trim() ||
            'اكتشف المنتجات المحلية والمونة والحرف اليدوية، وأتمم طلبك مباشرة كضيف أو عبر واتساب دون تعقيد.',
          heroPrimaryLabel:
            String(settingsRes.data.hero_primary_label || '').trim() || 'تصفح كافة المنتجات',
          heroSecondaryLabel:
            String(settingsRes.data.hero_secondary_label || '').trim() || 'البحث حسب المنطقة',
          heroImageUrl: String(settingsRes.data.hero_image_url || ''),
          subscriptionGraceDays: Number(settingsRes.data.subscription_grace_days ?? 3),
          yearlyDiscountPercent: Number(settingsRes.data.yearly_discount_percent ?? 17),
          referralRewardPercent: Number(settingsRes.data.referral_reward_percent ?? 20),
          referralMonthlyCap: Number(settingsRes.data.referral_monthly_cap ?? 5),
          adCreditPrice: Number(settingsRes.data.ad_credit_price ?? 1),
          adPriceProductDay: settingsRes.data.ad_price_product_day != null ? Number(settingsRes.data.ad_price_product_day) : undefined,
          adPriceProductWeek: settingsRes.data.ad_price_product_week != null ? Number(settingsRes.data.ad_price_product_week) : undefined,
          adPriceStoreWeek: settingsRes.data.ad_price_store_week != null ? Number(settingsRes.data.ad_price_store_week) : undefined,
          adPriceBannerWeek: settingsRes.data.ad_price_banner_week != null ? Number(settingsRes.data.ad_price_banner_week) : undefined,
          rewardSpendStep: settingsRes.data.reward_spend_step != null ? Number(settingsRes.data.reward_spend_step) : undefined,
          rewardPointsPerStep: settingsRes.data.reward_points_per_step != null ? Number(settingsRes.data.reward_points_per_step) : undefined,
          rewardPointsPerIls: settingsRes.data.reward_points_per_ils != null ? Number(settingsRes.data.reward_points_per_ils) : undefined,
          rewardReferralBonusPoints: settingsRes.data.reward_referral_bonus_points != null ? Number(settingsRes.data.reward_referral_bonus_points) : undefined,
        }
      : null;

    const applications: StoreApplication[] = (appRes.data || []).map((row) => ({
      id: String(row.id),
      applicantId: row.applicant_id ? String(row.applicant_id) : null,
      storeName: String(row.store_name),
      username: String(row.username),
      ownerName: String(row.owner_name),
      email: String(row.email),
      phone: String(row.phone),
      whatsapp: String(row.whatsapp),
      region: row.region,
      description: String(row.description || ''),
      proofDocumentName: String(row.proof_document_name || ''),
      proofDocumentUrl: row.proof_document_url ? String(row.proof_document_url) : undefined,
      logoUrl: row.logo_url ? String(row.logo_url) : undefined,
      coverUrl: row.cover_url ? String(row.cover_url) : undefined,
      proofSummary: String(row.proof_summary || ''),
      status: row.status,
      submittedAt: String(row.submitted_at || ''),
    }));

    const payments: PaymentRecord[] = (payRes.data || []).map((row) => ({
      id: String(row.id),
      storeId: String(row.store_id),
      storeName: String(row.store_name || ''),
      type: row.type === 'subscription' ? 'subscription' : 'service',
      description: String(row.description || ''),
      amount: Number(row.amount || 0),
      status: row.status,
      externalPaymentId: row.external_payment_id ? String(row.external_payment_id) : undefined,
      activated: Boolean(row.activated_at),
      planId: row.plan_id || undefined,
      inviteCodeId: row.invite_code_id ? String(row.invite_code_id) : undefined,
      paymentKind: row.payment_kind === 'upgrade' || row.payment_kind === 'renewal' ? row.payment_kind : 'new',
      billingPeriod: row.billing_period === 'yearly' ? 'yearly' : 'monthly',
      baseAmount: row.base_amount != null ? Number(row.base_amount) : undefined,
      discountPercent: row.discount_percent ? Number(row.discount_percent) : undefined,
      discountSource:
        row.discount_source === 'invite_code' || row.discount_source === 'invite_months' || row.discount_source === 'referral_reward'
          ? row.discount_source
          : undefined,
      date: String(row.created_at || '').slice(0, 10),
    }));

    const orders: Order[] = (ordRes.data || []).map((row) => ({
      id: String(row.id),
      orderNumber: String(row.order_number),
      storeId: String(row.store_id),
      storeName: String(row.store_name || ''),
      customerName: String(row.customer_name || ''),
      customerPhone: String(row.customer_phone || ''),
      region: row.region,
      address: String(row.address || ''),
      notes: row.notes ? String(row.notes) : undefined,
      channel: row.channel === 'whatsapp' ? 'whatsapp' : 'platform',
      isGuest: Boolean(row.is_guest),
      items: Array.isArray(row.items) ? (row.items as Order['items']) : [],
      subtotal: Number(row.subtotal || 0),
      discountAmount: Number(row.discount_amount || 0),
      couponCode: row.coupon_code ? String(row.coupon_code) : undefined,
      pointsUsed: Number(row.points_used || 0),
      pointsDiscount: Number(row.points_discount || 0),
      deliveryFee: row.delivery_fee != null ? Number(row.delivery_fee) : null,
      total: Number(row.total || 0),
      status: row.status,
      internalNote: row.internal_note ? String(row.internal_note) : undefined,
      timeline: Array.isArray(row.timeline) ? (row.timeline as Order['timeline']) : [],
      createdAt: String(row.created_at || ''),
    }));

    return { categories, stores, products, plans, platformSettings, applications, payments, orders };
  } catch {
    return null;
  }
}

export interface PersistOrderResult {
  ok: boolean;
  /** Order number already taken: the caller retries with a new number. */
  duplicate: boolean;
  /** Short database reason, e.g. out_of_stock, product_unavailable, quantity_invalid, rate_limited. */
  reason?: string;
  /** Product name for out_of_stock / product_unavailable. */
  productName?: string;
}

/** Arabic message for an order the database refused. */
export function orderFailureMessage(result: Pick<PersistOrderResult, 'reason' | 'productName'>): string {
  const name = result.productName ? `"${result.productName}"` : 'أحد المنتجات';
  switch (result.reason) {
    case 'out_of_stock':
      return `${name} نفدت الكمية أو لم تعد كافية. عدّل الكمية في السلة وحاول مرة أخرى.`;
    case 'product_unavailable':
      return `${name} غير متاح حالياً. احذفه من السلة وأكمل الطلب.`;
    case 'quantity_invalid':
      return 'الكمية غير صحيحة. الحد الأقصى 99 للمنتج الواحد.';
    case 'rate_limited':
      return 'أرسلت طلبات كثيرة بهذا الرقم. حاول بعد قليل.';
    case 'store_unavailable':
      return 'المتجر غير متاح حالياً.';
    case 'below_min_order':
      return `طلبك أقل من الحد الأدنى لهذا المتجر${result.productName ? ` (${result.productName} ₪)` : ''}. أضف منتجات وأعد المحاولة.`;
    case 'invalid_coupon':
      return 'كود الكوبون غير صحيح.';
    case 'coupon_not_valid':
      return 'الكوبون غير مؤهل لهذا الطلب (انتهى، تجاوز حد الاستخدام، أو لا يشمل هذه المنتجات).';
    case 'variant_required':
      return `${name} يحتاج اختيار اللون/المقاس. حدّث الصفحة واختر الخيار قبل الطلب.`;
    case 'unknown_variant':
      return `${name} تغيّرت خياراته. حدّث الصفحة وأعد اختيار اللون/المقاس.`;
    default:
      return 'تعذر إرسال طلبك ولم يتم تسجيله. حاول مرة أخرى أو اطلب عبر واتساب.';
  }
}

/**
 * Saves an order. `requestId` is stable across retries of the same checkout, so a request that
 * reached the server but whose answer was lost (weak network) can never create a second order.
 */
export async function persistOrderToSupabase(
  order: Order,
  buyerId?: string | null,
  requestId?: string
): Promise<PersistOrderResult> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return { ok: false, duplicate: false };
  const row = {
    order_number: order.orderNumber,
    store_id: order.storeId,
    store_name: order.storeName,
    customer_name: order.customerName,
    customer_phone: order.customerPhone,
    region: order.region,
    address: order.address,
    notes: order.notes ?? null,
    channel: order.channel,
    coupon_code: order.couponCode ?? null,
    points_used: order.pointsUsed ?? 0,
    is_guest: order.isGuest,
    buyer_id: buyerId ?? null,
    items: order.items,
    subtotal: order.subtotal,
    delivery_fee: order.deliveryFee,
    total: order.total,
    status: order.status,
    timeline: order.timeline,
    client_request_id: requestId ?? null,
  };
  let error: { code?: string; message?: string; details?: string } | null = null;
  // Network failures (no database code) are retried a couple of times with the same request id.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const res = await client.from('orders').insert(row);
    error = res.error;
    if (!error) return { ok: true, duplicate: false };
    if (error.code) break;
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
  }
  if (!error) return { ok: true, duplicate: false };
  const text = `${error.message || ''} ${error.details || ''}`;
  if (error.code === '23505') {
    // Same request id: the first attempt already saved this order.
    if (text.includes('client_request_id')) return { ok: true, duplicate: false };
    return { ok: false, duplicate: true };
  }
  const known = ['out_of_stock', 'product_unavailable', 'quantity_invalid', 'rate_limited', 'store_unavailable', 'items_invalid', 'unknown_product', 'variant_required', 'unknown_variant', 'below_min_order', 'invalid_coupon', 'coupon_not_valid'];
  const reason = known.find((k) => (error?.message || '').includes(k));
  return { ok: false, duplicate: false, reason, productName: ['out_of_stock', 'product_unavailable', 'below_min_order'].includes(reason ?? '') ? error.details || undefined : undefined };
}

export async function persistStoreApplicationToSupabase(
  app: StoreApplication,
  applicantId?: string | null
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client.from('store_applications').insert({
    applicant_id: applicantId || null,
    store_name: app.storeName,
    username: app.username,
    owner_name: app.ownerName,
    email: app.email,
    phone: app.phone,
    whatsapp: app.whatsapp,
    region: app.region,
    description: app.description,
    proof_document_name: app.proofDocumentName,
    proof_document_url: app.proofDocumentUrl || '',
    logo_url: app.logoUrl || '',
    cover_url: app.coverUrl || '',
    proof_summary: app.proofSummary,
    status: app.status,
  });
  if (!error) {
    // Fire-and-forget: confirmation to the applicant + alert to the admin inbox.
    void fetch('/api/application-notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: app.email }),
    }).catch(() => undefined);
  }
  return !error;
}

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

export async function updateStoreApplicationStatusInSupabase(
  appId: string,
  status: 'pending' | 'approved' | 'rejected' | 'needs_info',
  reason?: string
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client
    .from('store_applications')
    .update({
      status,
      rejection_reason: status === 'rejected' ? reason || null : null,
      info_request_note: status === 'needs_info' ? reason || null : null,
    })
    .eq('id', appId);
  return !error;
}

export async function insertStoreFromApplicationToSupabase(
  app: StoreApplication,
  verified: boolean
): Promise<string | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const id = crypto.randomUUID();
  const start = localDateString();
  const end = addPlanMonth(start);
  const { error } = await client.from('stores').insert({
    id,
    owner_id: app.applicantId || null,
    name: app.storeName,
    username: app.username,
    owner_name: app.ownerName,
    email: app.email,
    phone: app.phone,
    whatsapp: app.whatsapp,
    region: app.region,
    description: app.description,
    cover_image_url: app.coverUrl || '',
    logo_text: app.storeName.trim().slice(0, 1) || 'م',
    verified,
    featured: false,
    status: 'approved',
    rating: 0,
    review_count: 0,
    plan: 'free',
    plan_start_date: start,
    plan_end_date: end,
    delivery_fees: { [app.region]: 10 },
    policies: 'الدفع بالتنسيق المباشر مع المتجر عند الاستلام.',
    views: 0,
  });
  return error ? null : id;
}

export async function updateStoreSettingsInSupabase(
  storeId: string,
  patch: Partial<Store>
): Promise<{ ok: boolean; duplicateUsername: boolean }> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return { ok: false, duplicateUsername: false };
  const row: Record<string, unknown> = {};
  if (patch.name !== undefined) row.name = patch.name;
  if (patch.username !== undefined) row.username = patch.username;
  if (patch.phone !== undefined) {
    row.phone = patch.phone;
    const digits = patch.phone.replace(/\D/g, '');
    row.whatsapp = digits.startsWith('970') ? digits : `970${digits.replace(/^0/, '')}`;
  }
  if (patch.workingHours !== undefined) row.working_hours = patch.workingHours;
  if (patch.policies !== undefined) row.policies = patch.policies;
  if (patch.deliveryFees !== undefined) row.delivery_fees = patch.deliveryFees;
  if (patch.minOrderAmount !== undefined) row.min_order_amount = patch.minOrderAmount ?? null;
  if (patch.freeDeliveryAbove !== undefined) row.free_delivery_above = patch.freeDeliveryAbove ?? null;
  if (patch.orderNotificationsEnabled !== undefined) row.order_notifications_enabled = patch.orderNotificationsEnabled;
  const { error } = await client.from('stores').update(row).eq('id', storeId);
  return { ok: !error, duplicateUsername: error?.code === '23505' };
}

export async function updateStoreRowInSupabase(
  storeId: string,
  patch: { status?: string; verified?: boolean; plan?: string }
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client.from('stores').update(patch).eq('id', storeId);
  if (!error && patch.status === 'approved') {
    const { data } = await client.from('stores').select('username').eq('id', storeId).maybeSingle();
    if (data?.username) pingIndexNow([`/store/${data.username}`, '/']);
  }
  return !error;
}

/** Fire-and-forget: tells Bing/Yandex (IndexNow) about new or changed public pages. */
function pingIndexNow(paths: string[]) {
  if (typeof fetch === 'undefined' || typeof window === 'undefined') return;
  void fetch('/api/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ paths }),
  }).catch(() => undefined);
}

export async function insertProductToSupabase(product: Product): Promise<string | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const id = crypto.randomUUID();
  const { error } = await client.from('products').insert({
    id,
    store_id: product.storeId,
    category_id: product.categoryId || null,
    name: product.name,
    description: product.description,
    price: product.price,
    compare_at_price: product.compareAtPrice ?? null,
    sale_price: product.salePrice ?? null,
    sale_starts_at: product.saleStartsAt ?? null,
    sale_ends_at: product.saleEndsAt ?? null,
    images: product.images,
    sizes: product.sizes,
    colors: product.colors,
    stock: product.stock,
    available: product.available,
    archived: product.archived,
    color_images: product.colorImages ?? {},
    low_stock_threshold: product.lowStockThreshold ?? null,
  });
  if (error) return null;
  if (product.variants && product.variants.length > 0) {
    const ok = await replaceProductVariantsInSupabase(id, product.variants);
    if (!ok) return null;
  }
  pingIndexNow([`/product/${id}`]);
  return id;
}

/**
 * Syncs a product's variant rows with the form state: upserts by
 * (product_id, color, size) so existing rows keep their ids (order history
 * references them), and removes rows the merchant deleted.
 */
export async function replaceProductVariantsInSupabase(
  productId: string,
  variants: Product['variants']
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const rows = variants.map((v) => ({
    product_id: productId,
    color: v.color,
    size: v.size,
    price: v.price ?? null,
    stock: v.stock,
    low_stock_threshold: v.lowStockThreshold ?? null,
  }));
  if (rows.length > 0) {
    const { error } = await client
      .from('product_variants')
      .upsert(rows, { onConflict: 'product_id,color,size' });
    if (error) return false;
  }
  // Remove variants no longer present. Without variants left this clears the table for the product.
  const keepKeys = new Set(rows.map((r) => `${r.color}${r.size}`));
  const { data: existing, error: readError } = await client
    .from('product_variants')
    .select('id, color, size')
    .eq('product_id', productId);
  if (readError) return false;
  const stale = (existing || [])
    .filter((r) => !keepKeys.has(`${r.color}${r.size}`))
    .map((r) => r.id);
  if (stale.length > 0) {
    const { error } = await client.from('product_variants').delete().in('id', stale);
    if (error) return false;
  }
  return true;
}

/** Reads back a product's variants with their real database ids (after insert/sync). */
export async function fetchVariantsForProductsFromSupabase(
  productIds: string[]
): Promise<Map<string, Product['variants']> | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client || productIds.length === 0) return null;
  const { data, error } = await client
    .from('product_variants')
    .select('*')
    .in('product_id', productIds);
  if (error) return null;
  const map = new Map<string, Product['variants']>();
  for (const row of data || []) {
    const list = map.get(String(row.product_id)) ?? [];
    list.push({
      id: String(row.id),
      color: String(row.color || ''),
      size: String(row.size || ''),
      price: row.price != null ? Number(row.price) : undefined,
      stock: Number(row.stock || 0),
      lowStockThreshold: row.low_stock_threshold != null ? Number(row.low_stock_threshold) : undefined,
    });
    map.set(String(row.product_id), list);
  }
  return map;
}

export async function updateProductInSupabase(
  productId: string,
  patch: Partial<Product>
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const row: Record<string, unknown> = {};
  if (patch.name !== undefined) row.name = patch.name;
  if (patch.description !== undefined) row.description = patch.description;
  if (patch.price !== undefined) row.price = patch.price;
  if (patch.compareAtPrice !== undefined) row.compare_at_price = patch.compareAtPrice ?? null;
  if (patch.salePrice !== undefined) row.sale_price = patch.salePrice ?? null;
  if (patch.saleStartsAt !== undefined) row.sale_starts_at = patch.saleStartsAt ?? null;
  if (patch.saleEndsAt !== undefined) row.sale_ends_at = patch.saleEndsAt ?? null;
  if (patch.images !== undefined) row.images = patch.images;
  if (patch.sizes !== undefined) row.sizes = patch.sizes;
  if (patch.colors !== undefined) row.colors = patch.colors;
  if (patch.stock !== undefined) row.stock = patch.stock;
  if (patch.available !== undefined) row.available = patch.available;
  if (patch.archived !== undefined) row.archived = patch.archived;
  if (patch.categoryId !== undefined) row.category_id = patch.categoryId || null;
  if (patch.colorImages !== undefined) row.color_images = patch.colorImages ?? {};
  if (patch.lowStockThreshold !== undefined) row.low_stock_threshold = patch.lowStockThreshold ?? null;
  if (Object.keys(row).length > 0) {
    const { error } = await client.from('products').update(row).eq('id', productId);
    if (error) return false;
  }
  pingIndexNow([`/product/${productId}`]);
  if (patch.variants !== undefined) {
    return replaceProductVariantsInSupabase(productId, patch.variants);
  }
  return true;
}

export async function deleteProductFromSupabase(productId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client.from('products').delete().eq('id', productId);
  return !error;
}

/**
 * Persists an order status change (and its appended timeline) by order number.
 * The DB trigger notifies the buyer on status change.
 */
export async function updateOrderStatusInSupabase(
  orderNumber: string,
  status: string,
  timeline: unknown,
  internalNote?: string
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client
    .from('orders')
    .update({ status, timeline, ...(internalNote !== undefined ? { internal_note: internalNote } : {}) })
    .eq('order_number', orderNumber);
  return !error;
}

export interface StoreRatingResult {
  ok: boolean;
  error?: string;
  rating?: number;
  reviewCount?: number;
}

/**
 * Submits a verified store rating through the submit_store_rating RPC, which
 * only accepts ratings from the buyer of a completed order (once per order).
 */
export async function submitStoreRatingToSupabase(
  orderId: string,
  rating: number,
  comment: string,
  customerPhone?: string
): Promise<StoreRatingResult> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return { ok: false, error: 'offline' };
  const { data, error } = await client.rpc('submit_store_rating', {
    p_order_id: orderId,
    p_rating: rating,
    p_comment: comment,
    p_customer_phone: customerPhone ?? null,
  });
  if (error) return { ok: false, error: error.message };
  const payload = (data ?? {}) as { ok?: boolean; error?: string; rating?: number; review_count?: number };
  return {
    ok: Boolean(payload.ok),
    error: payload.error,
    rating: typeof payload.rating === 'number' ? payload.rating : undefined,
    reviewCount: typeof payload.review_count === 'number' ? payload.review_count : undefined,
  };
}

export interface ProductReviewSubmitResult {
  ok: boolean;
  error?: string;
  rating?: number;
  reviewCount?: number;
}

/**
 * Submits a verified product review through the submit_product_review RPC:
 * only the buyer of a completed order containing the product, once per
 * order+product.
 */
export async function submitProductReviewToSupabase(
  orderId: string,
  productId: string,
  rating: number,
  comment: string,
  author?: string,
  customerPhone?: string,
  images?: string[]
): Promise<ProductReviewSubmitResult> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return { ok: false, error: 'offline' };
  const { data, error } = await client.rpc('submit_product_review', {
    p_order_id: orderId,
    p_product_id: productId,
    p_rating: rating,
    p_comment: comment,
    p_author: author ?? '',
    p_customer_phone: customerPhone ?? null,
    p_images: images && images.length > 0 ? images : [],
  });
  if (error) return { ok: false, error: error.message };
  const payload = (data ?? {}) as { ok?: boolean; error?: string; rating?: number; review_count?: number };
  return {
    ok: Boolean(payload.ok),
    error: payload.error,
    rating: typeof payload.rating === 'number' ? payload.rating : undefined,
    reviewCount: typeof payload.review_count === 'number' ? payload.review_count : undefined,
  };
}


export interface SupabaseAdminPayload {
  users: PlatformUser[];
  reports: ContentReport[];
  problemReports: ProblemReport[];
  complaints: OrderComplaint[];
  auditLogs: AuditLogEntry[];
}

function stampFromIso(iso: unknown): string {
  const d = new Date(String(iso || ''));
  return Number.isNaN(d.getTime()) ? '' : nowStamp(d);
}

/**
 * Admin-only data: users, reports, complaints and the audit log.
 * Row-level security (and the admin_list_users function) return nothing for
 * non-admins, so this is only called for a signed-in platform admin.
 * Returns null when Supabase is not configured or a read fails.
 */
export async function fetchSupabaseAdminData(): Promise<SupabaseAdminPayload | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  try {
    const [userRes, repRes, probRes, compRes, logRes] = await Promise.all([
      client.rpc('admin_list_users'),
      client.from('content_reports').select('*').order('created_at', { ascending: false }).limit(200),
      client.from('problem_reports').select('*').order('created_at', { ascending: false }).limit(200),
      client.from('order_complaints').select('*').order('created_at', { ascending: false }).limit(200),
      client.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(200),
    ]);
    const users: PlatformUser[] = userRes.error
      ? []
      : ((userRes.data as Array<Record<string, unknown>>) || []).map((row) => ({
          id: String(row.id),
          name: String(row.full_name || ''),
          email: String(row.email || ''),
          phone: String(row.phone || ''),
          role: ['platform_owner', 'platform_admin', 'admin'].includes(String(row.role))
            ? 'admin'
            : row.role === 'merchant'
            ? 'merchant'
            : 'buyer',
          region: row.region as PlatformUser['region'],
          status: row.status === 'blocked' ? 'blocked' : 'active',
          ordersCount: Number(row.orders_count || 0),
          joinedAt: String(row.created_at || '').slice(0, 10),
        }));
    const reports: ContentReport[] = (repRes.data || []).map((row) => ({
      id: String(row.id),
      targetType: row.target_type === 'store' ? 'store' : row.target_type === 'review' ? 'review' : 'product',
      targetId: String(row.target_id),
      targetName: String(row.target_name || ''),
      reason: String(row.reason || ''),
      reporterLabel: String(row.reporter_label || ''),
      status: row.status === 'resolved' || row.status === 'dismissed' ? row.status : 'open',
      createdAt: String(row.created_at || '').slice(0, 10),
    }));
    const problemReports: ProblemReport[] = (probRes.data || []).map((row) => ({
      id: String(row.id),
      problemType: (row.problem_type || 'other') as ProblemReport['problemType'],
      email: String(row.email || ''),
      details: String(row.details || ''),
      reporterName: String(row.reporter_name || ''),
      source: row.source === 'merchant' ? 'merchant' : 'buyer',
      storeId: row.store_id ? String(row.store_id) : null,
      status: (['new', 'in_progress', 'answered', 'resolved'].includes(String(row.status))
        ? row.status
        : 'new') as ProblemReport['status'],
      adminNote: String(row.admin_note || ''),
      replyText: String(row.reply_text || ''),
      repliedBy: row.replied_by ? String(row.replied_by) : null,
      repliedAt: String(row.replied_at || '').slice(0, 10),
      createdAt: String(row.created_at || '').slice(0, 10),
    }));
    const complaints: OrderComplaint[] = (compRes.data || []).map((row) => ({
      id: String(row.id),
      orderNumber: String(row.order_number || ''),
      storeName: String(row.store_name || ''),
      customerName: String(row.customer_name || ''),
      subject: String(row.subject || ''),
      status: row.status === 'resolved' || row.status === 'investigating' ? row.status : 'open',
      createdAt: String(row.created_at || '').slice(0, 10),
    }));
    const auditLogs: AuditLogEntry[] = (logRes.data || []).map((row) => ({
      id: String(row.id),
      actor: String(row.actor || ''),
      action: String(row.action || ''),
      target: String(row.target || ''),
      details: String(row.details || ''),
      severity: row.severity === 'danger' || row.severity === 'warning' ? row.severity : 'info',
      timestamp: stampFromIso(row.created_at),
    }));
    return { users, reports, problemReports, complaints, auditLogs };
  } catch {
    return null;
  }
}

/** Best-effort audit write; the admin_write_audit function rejects non-admins. */
export async function writeAuditLogToSupabase(
  action: string,
  target: string,
  details: string,
  severity: AuditLogEntry['severity']
): Promise<void> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return;
  await client.rpc('admin_write_audit', {
    p_action: action,
    p_target: target,
    p_details: details,
    p_severity: severity,
  });
}

export async function updateProfileStatusInSupabase(id: string, status: 'active' | 'blocked'): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client.from('profiles').update({ status }).eq('id', id);
  return !error;
}

export async function updateReportStatusInSupabase(id: string, status: ContentReport['status']): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client.from('content_reports').update({ status }).eq('id', id);
  return !error;
}

export async function updateComplaintStatusInSupabase(id: string, status: OrderComplaint['status']): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client.from('order_complaints').update({ status }).eq('id', id);
  return !error;
}

// ---- Team (staff) -----------------------------------------------------------
// Rows come from staff_members / staff_activity. RLS decides what each login
// sees: an owner gets the whole team and the log, a staff login only their
// own row.

type StaffRow = {
  id: string;
  store_id: string;
  user_id: string | null;
  name: string;
  email: string;
  role: string;
  permissions: Record<string, unknown> | null;
  active: boolean;
  last_activity: string | null;
};

export function mapStaffRow(row: StaffRow): StaffMember {
  const p = row.permissions || {};
  return {
    id: String(row.id),
    storeId: String(row.store_id),
    userId: row.user_id ? String(row.user_id) : undefined,
    name: String(row.name),
    email: String(row.email),
    role: String(row.role || ''),
    permissions: {
      manageProducts: p.manageProducts === true,
      manageOrders: p.manageOrders === true,
      viewAnalytics: p.viewAnalytics === true,
    },
    active: Boolean(row.active),
    lastActivity: row.last_activity ? String(row.last_activity) : 'لم يدخل بعد',
  };
}

export async function fetchTeamData(): Promise<{ staff: StaffMember[]; activity: StaffActivityEntry[] } | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const [staffRes, actRes] = await Promise.all([
    client.from('staff_members').select('*').order('created_at', { ascending: false }),
    client.from('staff_activity').select('id, actor_name, action, created_at').order('created_at', { ascending: false }).limit(100),
  ]);
  if (staffRes.error) return null;
  return {
    staff: ((staffRes.data || []) as StaffRow[]).map(mapStaffRow),
    activity: (actRes.data || []).map((r) => ({
      id: String(r.id),
      staffName: String(r.actor_name),
      action: String(r.action),
      timestamp: new Date(String(r.created_at)).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' }),
    })),
  };
}

export async function updateStaffInSupabase(
  staffId: string,
  patch: { active?: boolean; permissions?: StaffMember['permissions']; role?: string }
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const { error } = await client.from('staff_members').update(patch).eq('id', staffId);
  return !error;
}

export async function removeStaffFromSupabase(staffId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const { error } = await client.from('staff_members').delete().eq('id', staffId);
  return !error;
}

/**
 * Submit a "report a problem" entry. Anyone (including guests) can insert;
 * the server-side trigger caps lengths, rewrites identity fields and
 * rate-limits per email, so only the basic fields are sent.
 */
export async function submitProblemReportToSupabase(input: {
  problemType: ProblemReport['problemType'];
  email: string;
  details: string;
  reporterName?: string;
  source: 'buyer' | 'merchant';
  storeId?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return { ok: false, error: 'Supabase غير مربوط بعد عبر متغيرات البيئة.' };
  const id = crypto.randomUUID();
  const { error } = await client.from('problem_reports').insert({
    id,
    problem_type: input.problemType,
    email: input.email,
    details: input.details,
    reporter_name: input.reporterName || null,
    source: input.source,
    store_id: input.storeId || null,
  });
  if (!error) {
    // Fire-and-forget: email the admin inbox about the new report. No-op
    // until a mail provider is configured server-side.
    void fetch('/api/report-notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ report_id: id }),
    }).catch(() => undefined);
    return { ok: true };
  }
  const msg = String(error.message || '');
  if (msg.includes('rate_limited')) return { ok: false, error: 'تم إرسال عدة بلاغات مؤخراً من هذا البريد. انتظر ساعة ثم أعد المحاولة.' };
  if (msg.includes('email_invalid')) return { ok: false, error: 'البريد الإلكتروني غير صالح.' };
  if (msg.includes('details_invalid')) return { ok: false, error: 'تفاصيل المشكلة يجب أن تكون بين 5 و4000 حرف.' };
  return { ok: false, error: 'تعذر إرسال البلاغ. جرّب لاحقاً.' };
}

export async function updateProblemReportInSupabase(
  id: string,
  patch: { status?: ProblemReport['status']; adminNote?: string; replyText?: string }
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client
    .from('problem_reports')
    .update({
      ...(patch.status ? { status: patch.status } : {}),
      ...(patch.adminNote !== undefined ? { admin_note: patch.adminNote } : {}),
      ...(patch.replyText !== undefined ? { reply_text: patch.replyText } : {}),
    })
    .eq('id', id);
  return !error;
}


// ---- Simple analytics -------------------------------------------------------

const seenThisSession = new Set<string>();

/** Counts one visit/view per item per browser session. Fire and forget. */
/** Anonymous per-browser id: random, no personal data; only its salted hash is stored server-side. */
function anonymousVisitorId(): string | null {
  try {
    let id = localStorage.getItem('souqna_vid');
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem('souqna_vid', id);
    }
    return id;
  } catch {
    return null;
  }
}

export function recordVisitInSupabase(kind: 'store' | 'product', id: string): void {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return;
  const key = `${kind}:${id}`;
  if (seenThisSession.has(key)) return;
  seenThisSession.add(key);
  const fn = kind === 'store' ? 'record_store_visit' : 'record_product_view';
  const args = kind === 'store' ? { p_store_id: id, p_visitor_id: anonymousVisitorId() } : { p_product_id: id };
  void Promise.resolve(client.rpc(fn, args)).catch(() => {});
}

export interface StoreSellerRow {
  productId: string;
  name: string;
  units: number;
  revenue: number;
}

export interface StoreSalesAnalytics {
  daily: { date: string; orders: number; revenue: number }[];
  orders: number;
  revenue: number;
  avgOrder: number;
  visits: number;
  uniqueVisitors: number;
  productViews: number;
  conversion: number;
  topSellers: StoreSellerRow[];
  bottomSellers: StoreSellerRow[];
}

/** Sales/visitor analytics for one store over an inclusive range (completed orders only). */
export async function fetchStoreSalesAnalytics(
  storeId: string,
  from: string,
  to: string
): Promise<StoreSalesAnalytics | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client.rpc('get_store_sales_analytics', {
    p_store_id: storeId,
    p_from: from,
    p_to: to,
  });
  if (error || !data) return null;
  return {
    daily: (data.daily || []).map((d: Record<string, unknown>) => ({
      date: String(d.date),
      orders: Number(d.orders || 0),
      revenue: Number(d.revenue || 0),
    })),
    orders: Number(data.orders || 0),
    revenue: Number(data.revenue || 0),
    avgOrder: Number(data.avgOrder || 0),
    visits: Number(data.visits || 0),
    uniqueVisitors: Number(data.uniqueVisitors || 0),
    productViews: Number(data.productViews || 0),
    conversion: Number(data.conversion || 0),
    topSellers: (data.topSellers || []) as StoreSellerRow[],
    bottomSellers: (data.bottomSellers || []) as StoreSellerRow[],
  };
}

export interface DailyAnalyticsRow {
  date: string;
  visits: number;
  productViews: number;
}

/** Last N days of visits and product views for one store (RLS: its members and admins only). */
export async function fetchStoreDailyAnalytics(storeId: string, days = 7): Promise<DailyAnalyticsRow[]> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return [];
  const since = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10);
  const { data, error } = await client
    .from('store_analytics_daily')
    .select('metric_date, visits, product_views')
    .eq('store_id', storeId)
    .gte('metric_date', since)
    .order('metric_date', { ascending: true });
  if (error || !data) return [];
  return data.map((r) => ({
    date: String(r.metric_date),
    visits: Number(r.visits || 0),
    productViews: Number(r.product_views || 0),
  }));
}

// ---- Coupons (Phase 3) ----

export interface ValidateCouponResult {
  ok: boolean;
  reason?: string;
  code?: string;
  /** The saving the order will actually apply (stronger of coupon vs sale offers). */
  discountAmount?: number;
  couponDiscount?: number;
  offerSaving?: number;
  subtotal?: number;
}

/** Checkout preview: validates a code against live DB prices without saving anything. */
export async function validateCouponInSupabase(
  code: string,
  storeId: string,
  items: { productId: string; variantId?: string; quantity: number }[],
  buyerId?: string | null,
  phone?: string | null
): Promise<ValidateCouponResult> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return { ok: false, reason: 'offline' };
  const { data, error } = await client.rpc('validate_coupon', {
    p_code: code,
    p_store_id: storeId,
    p_items: items,
    p_buyer_id: buyerId ?? null,
    p_phone: phone ?? null,
  });
  if (error) return { ok: false, reason: 'offline' };
  return {
    ok: Boolean(data?.ok),
    reason: data?.reason,
    code: data?.code,
    discountAmount: data?.discount_amount != null ? Number(data.discount_amount) : undefined,
    couponDiscount: data?.coupon_discount != null ? Number(data.coupon_discount) : undefined,
    offerSaving: data?.offer_saving != null ? Number(data.offer_saving) : undefined,
    subtotal: data?.subtotal != null ? Number(data.subtotal) : undefined,
  };
}

export function couponRejectionMessage(reason?: string): string {
  switch (reason) {
    case 'invalid_code': return 'كود الكوبون غير صحيح.';
    case 'inactive': return 'هذا الكوبون متوقف حالياً.';
    case 'expired': return 'انتهت صلاحية هذا الكوبون.';
    case 'not_started': return 'هذا الكوبون لم يبدأ بعد.';
    case 'store_mismatch': return 'هذا الكوبون لا يعمل على متجر آخر.';
    case 'min_order': return 'قيمة طلبك أقل من الحد الأدنى لهذا الكوبون.';
    case 'usage_limit': return 'انتهت مرات استخدام هذا الكوبون.';
    case 'user_limit': return 'استخدمت هذا الكوبون من قبل.';
    case 'scope_mismatch': return 'هذا الكوبون لا يشمل منتجات سلتك.';
    default: return 'تعذر التحقق من الكوبون الآن. حاول مرة أخرى.';
  }
}

function mapCouponRow(row: Record<string, unknown>): Coupon {
  return {
    id: String(row.id),
    code: String(row.code),
    discountPercent: Number(row.discount_percent || 0),
    discountType: row.discount_type === 'fixed' ? 'fixed' : 'percent',
    discountValue: row.discount_value != null ? Number(row.discount_value) : undefined,
    scope: String(row.scope || 'store'),
    storeId: row.store_id ? String(row.store_id) : undefined,
    targetId: row.target_id ? String(row.target_id) : undefined,
    usageCount: Number(row.usage_count || 0),
    maxUsage: Number(row.max_usage || 0),
    maxPerUser: row.max_per_user != null ? Number(row.max_per_user) : undefined,
    minOrderAmount: row.min_order_amount != null ? Number(row.min_order_amount) : undefined,
    startsAt: row.starts_at ? String(row.starts_at) : undefined,
    active: Boolean(row.active),
    expiresAt: String(row.expires_at || ''),
  };
}

export async function fetchStoreCouponsFromSupabase(storeId: string): Promise<Coupon[] | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client
    .from('coupons')
    .select('*')
    .eq('store_id', storeId)
    .order('created_at', { ascending: false });
  if (error) return null;
  return (data || []).map((row) => mapCouponRow(row as Record<string, unknown>));
}

// ---- Store follows & account wishlist (Phase 6) ----

export async function fetchMyStoreFollows(): Promise<string[] | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client.from('store_follows').select('store_id');
  if (error) return null;
  return (data || []).map((row) => String(row.store_id));
}

async function currentUserId(client: SupabaseClient): Promise<string | null> {
  const { data } = await client.auth.getUser();
  return data.user?.id ?? null;
}

export async function followStoreInSupabase(storeId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const uid = await currentUserId(client);
  if (!uid) return false;
  const { error } = await client.from('store_follows').insert({ buyer_id: uid, store_id: storeId });
  return !error;
}

export async function unfollowStoreInSupabase(storeId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client.from('store_follows').delete().eq('store_id', storeId);
  return !error;
}

export async function fetchMyWishlist(): Promise<string[] | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client.from('wishlist_items').select('product_id');
  if (error) return null;
  return (data || []).map((row) => String(row.product_id));
}

export async function addToWishlistInSupabase(productId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const uid = await currentUserId(client);
  if (!uid) return false;
  const { error } = await client.from('wishlist_items').insert({ buyer_id: uid, product_id: productId });
  return !error;
}

export async function removeFromWishlistInSupabase(productId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client.from('wishlist_items').delete().eq('product_id', productId);
  return !error;
}

export async function fetchAllCouponsFromSupabase(): Promise<Coupon[] | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client.from('coupons').select('*').order('created_at', { ascending: false });
  if (error) return null;
  return (data || []).map((row) => mapCouponRow(row as Record<string, unknown>));
}

export async function insertCouponToSupabase(coupon: Omit<Coupon, 'id' | 'usageCount'>): Promise<string | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const id = crypto.randomUUID();
  const { error } = await client.from('coupons').insert({
    id,
    code: coupon.code.trim().toUpperCase(),
    discount_type: coupon.discountType ?? 'percent',
    discount_percent: coupon.discountType === 'fixed' ? 1 : Math.round(coupon.discountPercent),
    discount_value: coupon.discountType === 'fixed' ? coupon.discountValue ?? null : null,
    scope: coupon.scope,
    store_id: coupon.storeId ?? null,
    target_id: coupon.targetId ?? null,
    max_usage: coupon.maxUsage > 0 ? coupon.maxUsage : null,
    max_per_user: coupon.maxPerUser ?? null,
    min_order_amount: coupon.minOrderAmount ?? null,
    starts_at: coupon.startsAt || null,
    active: coupon.active,
    expires_at: coupon.expiresAt || null,
  });
  return error ? null : id;
}

export async function updateCouponInSupabase(couponId: string, patch: Partial<Coupon>): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const row: Record<string, unknown> = {};
  if (patch.code !== undefined) row.code = patch.code.trim().toUpperCase();
  if (patch.scope !== undefined) row.scope = patch.scope;
  if (patch.targetId !== undefined) row.target_id = patch.targetId ?? null;
  if (patch.discountType !== undefined) row.discount_type = patch.discountType;
  if (patch.active !== undefined) row.active = patch.active;
  if (patch.maxUsage !== undefined) row.max_usage = patch.maxUsage > 0 ? patch.maxUsage : null;
  if (patch.maxPerUser !== undefined) row.max_per_user = patch.maxPerUser ?? null;
  if (patch.minOrderAmount !== undefined) row.min_order_amount = patch.minOrderAmount ?? null;
  if (patch.startsAt !== undefined) row.starts_at = patch.startsAt || null;
  if (patch.expiresAt !== undefined) row.expires_at = patch.expiresAt;
  if (patch.discountPercent !== undefined) row.discount_percent = Math.round(patch.discountPercent);
  if (patch.discountValue !== undefined) row.discount_value = patch.discountValue ?? null;
  if (Object.keys(row).length === 0) return true;
  const { error } = await client.from('coupons').update(row).eq('id', couponId);
  return !error;
}

export async function deleteCouponFromSupabase(couponId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client.from('coupons').delete().eq('id', couponId);
  return !error;
}

// ---- Admin platform reports & team permissions (Phase 5) ----

export interface PlatformAnalytics {
  orders: number;
  revenue: number;
  avgOrder: number;
  daily: { date: string; orders: number; revenue: number }[];
  byStore: { storeId: string; storeName: string; orders: number; revenue: number; units: number }[];
  byCategory: { categoryId: string | null; categoryName: string; units: number; revenue: number }[];
  coupons: { redemptions: number; discounts: number };
  referrals: { total: number; available: number; used: number; blocked: number };
  lowStock: { productId: string; name: string; storeName: string; stock: number; threshold: number }[];
}

export async function fetchPlatformAnalytics(
  from: string,
  to: string,
  storeId?: string | null,
  categoryId?: string | null
): Promise<PlatformAnalytics | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client.rpc('get_platform_analytics', {
    p_from: from,
    p_to: to,
    p_store_id: storeId ?? null,
    p_category_id: categoryId ?? null,
  });
  if (error || !data) return null;
  return {
    orders: Number(data.orders || 0),
    revenue: Number(data.revenue || 0),
    avgOrder: Number(data.avgOrder || 0),
    daily: (data.daily || []).map((d: Record<string, unknown>) => ({
      date: String(d.date),
      orders: Number(d.orders || 0),
      revenue: Number(d.revenue || 0),
    })),
    byStore: (data.byStore || []) as PlatformAnalytics['byStore'],
    byCategory: (data.byCategory || []) as PlatformAnalytics['byCategory'],
    coupons: {
      redemptions: Number(data.coupons?.redemptions || 0),
      discounts: Number(data.coupons?.discounts || 0),
    },
    referrals: {
      total: Number(data.referrals?.total || 0),
      available: Number(data.referrals?.available || 0),
      used: Number(data.referrals?.used || 0),
      blocked: Number(data.referrals?.blocked || 0),
    },
    lowStock: (data.lowStock || []) as PlatformAnalytics['lowStock'],
  };
}

export interface AdminTeamMember {
  userId: string;
  fullName: string;
  email: string;
  role: string;
  permissions: Record<string, boolean>;
}

export async function fetchAdminTeam(): Promise<AdminTeamMember[] | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client.rpc('admin_list_team');
  if (error) return null;
  return (data || []).map((row: Record<string, unknown>) => ({
    userId: String(row.user_id),
    fullName: String(row.full_name || ''),
    email: String(row.email || ''),
    role: String(row.role || ''),
    permissions: (row.permissions || {}) as Record<string, boolean>,
  }));
}

export async function setAdminPermission(userId: string, key: string, value: boolean): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client.rpc('admin_set_permission', {
    p_user_id: userId,
    p_key: key,
    p_value: value,
  });
  return !error;
}

// ---------------------------------------------------------------------------
// Phase 7: review replies, review reports, notifications and preferences
// ---------------------------------------------------------------------------

/** Store member adds or updates the merchant reply on a review. */
export async function replyToReviewInSupabase(reviewId: string, reply: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client
    .from('product_reviews')
    .update({ merchant_reply: reply })
    .eq('id', reviewId);
  return !error;
}

/** Anyone can report a review for admin moderation. */
export async function reportReviewToSupabase(
  reviewId: string,
  targetName: string,
  reason: string,
  reporterLabel: string
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client.from('content_reports').insert({
    target_type: 'review',
    target_id: reviewId,
    target_name: targetName.slice(0, 120),
    reason: reason.slice(0, 300),
    reporter_label: reporterLabel.slice(0, 80),
  });
  return !error;
}

/** Fetch the signed-in user's in-app notifications (newest first). */
export async function fetchMyNotificationsFromSupabase(): Promise<AppNotification[] | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client
    .from('notifications')
    .select('id,type,title,body,read_at,created_at')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error || !data) return null;
  return data.map((row) => ({
    id: String(row.id),
    type: String(row.type),
    title: String(row.title || ''),
    body: String(row.body || ''),
    readAt: row.read_at ? String(row.read_at) : null,
    createdAt: String(row.created_at || ''),
  }));
}

export async function markNotificationReadInSupabase(notificationId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', notificationId)
    .is('read_at', null);
  return !error;
}

export async function fetchMyNotificationPrefsFromSupabase(): Promise<NotificationPrefs | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client
    .from('notification_preferences')
    .select('*')
    .maybeSingle();
  if (error) return null;
  if (!data) return { ...DEFAULT_NOTIFICATION_PREFS };
  return {
    orderUpdates: data.order_updates !== false,
    newProducts: data.new_products !== false,
    offers: data.offers !== false,
    priceDrops: data.price_drops !== false,
  };
}

export async function upsertMyNotificationPrefsInSupabase(prefs: NotificationPrefs): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { data: authData } = await client.auth.getUser();
  const userId = authData?.user?.id;
  if (!userId) return false;
  const { error } = await client.from('notification_preferences').upsert({
    user_id: userId,
    order_updates: prefs.orderUpdates,
    new_products: prefs.newProducts,
    offers: prefs.offers,
    price_drops: prefs.priceDrops,
    updated_at: new Date().toISOString(),
  });
  return !error;
}

/**
 * Boot fetch with one automatic retry: mobile networks in Gaza drop
 * connections often enough that a single attempt can fail at app start.
 */
export async function fetchSupabaseMarketplaceData(): Promise<SupabaseBootstrapPayload | null> {
  const first = await fetchSupabaseMarketplaceDataOnce().catch(() => null);
  if (first) return first;
  await new Promise((resolve) => setTimeout(resolve, 900));
  return fetchSupabaseMarketplaceDataOnce().catch(() => null);
}

// ---------------------------------------------------------------------------
// Phase 9: ads (structure + manual credit) and buyer referral tracking
// ---------------------------------------------------------------------------

export interface AdCampaignRow {
  id: string;
  storeId: string;
  productId: string | null;
  title: string;
  status: 'pending' | 'active' | 'paused' | 'rejected' | 'ended';
  startsAt: string | null;
  endsAt: string | null;
  adminNote: string | null;
  createdAt: string;
  kind: AdKind;
  period: AdPeriod;
  price: number;
  paymentStatus: 'unpaid' | 'paid';
  paidAt: string | null;
  paymentNote: string;
}

export type AdKind = 'product' | 'store' | 'banner';
export type AdPeriod = 'day' | 'week';

function mapCampaign(row: Record<string, unknown>): AdCampaignRow {
  return {
    id: String(row.id),
    storeId: String(row.store_id),
    productId: row.product_id ? String(row.product_id) : null,
    title: String(row.title || ''),
    status: String(row.status || 'pending') as AdCampaignRow['status'],
    startsAt: row.starts_at ? String(row.starts_at) : null,
    endsAt: row.ends_at ? String(row.ends_at) : null,
    adminNote: row.admin_note ? String(row.admin_note) : null,
    createdAt: String(row.created_at || ''),
    kind: (row.kind === 'store' || row.kind === 'banner' ? row.kind : 'product') as AdKind,
    period: (row.period === 'day' ? 'day' : 'week') as AdPeriod,
    price: Number(row.price ?? 0),
    paymentStatus: row.payment_status === 'paid' ? 'paid' : 'unpaid',
    paidAt: row.paid_at ? String(row.paid_at) : null,
    paymentNote: String(row.payment_note || ''),
  };
}

/** Active campaigns only (public badge data). */
export async function fetchActiveAdCampaignsFromSupabase(): Promise<AdCampaignRow[] | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client
    .from('ad_campaigns')
    .select('*')
    .eq('status', 'active')
    .or(`ends_at.is.null,ends_at.gt.${new Date().toISOString()}`)
    .limit(100);
  if (error || !data) return null;
  return data.map((r) => mapCampaign(r as Record<string, unknown>));
}

/** Store member: all own campaigns. Admin: all campaigns. */
export async function fetchAdCampaignsForManagementFromSupabase(storeId?: string): Promise<AdCampaignRow[] | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  let query = client.from('ad_campaigns').select('*');
  if (storeId) query = query.eq('store_id', storeId);
  const { data, error } = await query.order('created_at', { ascending: false }).limit(200);
  if (error || !data) return null;
  return data.map((r) => mapCampaign(r as Record<string, unknown>));
}

export async function requestAdCampaignInSupabase(
  storeId: string,
  title: string,
  kind: AdKind,
  period: AdPeriod,
  productId?: string
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return { ok: false };
  const { error } = await client.from('ad_campaigns').insert({
    store_id: storeId,
    title: title.slice(0, 120),
    kind,
    period,
    product_id: kind === 'product' ? productId ?? null : null,
  });
  if (!error) return { ok: true };
  if (error.code === '23505') return { ok: false, error: 'لديك طلب إعلان مفتوح لنفس الإعلان. انتظر انتهاءه أو إلغاءه.' };
  return { ok: false };
}

/** Admin: the WhatsApp payment arrived; records it and starts the ad. */
export async function adminConfirmAdPaymentInSupabase(campaignId: string, note: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { data, error } = await client.rpc('admin_confirm_ad_payment', { p_id: campaignId, p_note: note });
  return !error && Boolean((data as { ok?: boolean } | null)?.ok);
}

export async function updateAdCampaignInSupabase(
  campaignId: string,
  patch: { status?: AdCampaignRow['status']; adminNote?: string; startsAt?: string | null; endsAt?: string | null }
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const row: Record<string, unknown> = {};
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.adminNote !== undefined) row.admin_note = patch.adminNote;
  if (patch.startsAt !== undefined) row.starts_at = patch.startsAt;
  if (patch.endsAt !== undefined) row.ends_at = patch.endsAt;
  const { error } = await client.from('ad_campaigns').update(row).eq('id', campaignId);
  return !error;
}

export async function recordAdEventInSupabase(campaignId: string, kind: 'impression' | 'click'): Promise<void> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return;
  await client.from('ad_events').insert({ campaign_id: campaignId, kind });
}

export async function fetchAdEventCountsFromSupabase(campaignIds: string[]): Promise<Record<string, { impressions: number; clicks: number }> | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client || campaignIds.length === 0) return null;
  const { data, error } = await client.from('ad_events').select('campaign_id,kind').in('campaign_id', campaignIds).limit(5000);
  if (error || !data) return null;
  const counts: Record<string, { impressions: number; clicks: number }> = {};
  for (const row of data) {
    const id = String(row.campaign_id);
    counts[id] = counts[id] ?? { impressions: 0, clicks: 0 };
    if (row.kind === 'impression') counts[id].impressions += 1;
    if (row.kind === 'click') counts[id].clicks += 1;
  }
  return counts;
}

export interface AdCreditRow {
  id: string;
  storeId: string;
  amount: number;
  kind: 'manual_credit' | 'adjustment';
  note: string;
  createdAt: string;
}

export async function fetchAdCreditFromSupabase(storeId?: string): Promise<AdCreditRow[] | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  let q = client.from('ad_credit_transactions').select('*').order('created_at', { ascending: false }).limit(200);
  if (storeId) q = q.eq('store_id', storeId);
  const { data, error } = await q;
  if (error || !data) return null;
  return data.map((row) => ({
    id: String(row.id),
    storeId: String(row.store_id),
    amount: Number(row.amount || 0),
    kind: String(row.kind) as AdCreditRow['kind'],
    note: String(row.note || ''),
    createdAt: String(row.created_at || ''),
  }));
}

export async function recordAdCreditInSupabase(
  storeId: string,
  amount: number,
  note: string
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client.from('ad_credit_transactions').insert({
    store_id: storeId,
    amount,
    kind: amount >= 0 ? 'manual_credit' : 'adjustment',
    note: note.slice(0, 200),
  });
  return !error;
}

export async function ensureMyReferralCodeFromSupabase(): Promise<string | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client.rpc('ensure_my_referral_code');
  if (error) return null;
  return data ? String(data) : null;
}

export async function attributeReferralInSupabase(code: string): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return { ok: false, error: 'offline' };
  const { data, error } = await client.rpc('attribute_referral', { p_code: code });
  if (error) return { ok: false, error: error.message };
  const payload = (data ?? {}) as { ok?: boolean; error?: string };
  return { ok: Boolean(payload.ok), error: payload.error };
}

export async function fetchMyReferralCountFromSupabase(): Promise<number | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { count, error } = await client
    .from('buyer_referrals')
    .select('id', { count: 'exact', head: true });
  if (error) return null;
  return count ?? 0;
}


// ---------------------------------------------------------------------------
// Buyer rewards (points + invites)
// ---------------------------------------------------------------------------

export interface MyPoints {
  balance: number;
  pending: number;
  pointsPerIls: number;
  spendStep: number;
  pointsPerStep: number;
  bonusPoints: number;
  referralCode: string;
  invited: number;
  rewarded: number;
  items: Array<{ kind: string; points: number; note: string; createdAt: string }>;
}

export async function fetchMyPointsFromSupabase(): Promise<MyPoints | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client.rpc('get_my_points');
  const d = data as Record<string, unknown> | null;
  if (error || !d || d.ok !== true) return null;
  return {
    balance: Number(d.balance ?? 0),
    pending: Number(d.pending ?? 0),
    pointsPerIls: Number(d.points_per_ils ?? 10),
    spendStep: Number(d.spend_step ?? 20),
    pointsPerStep: Number(d.points_per_step ?? 10),
    bonusPoints: Number(d.bonus_points ?? 50),
    referralCode: String(d.referral_code || ''),
    invited: Number(d.invited ?? 0),
    rewarded: Number(d.rewarded ?? 0),
    items: Array.isArray(d.items)
      ? (d.items as Array<Record<string, unknown>>).map((i) => ({
          kind: String(i.kind || ''),
          points: Number(i.points ?? 0),
          note: String(i.note || ''),
          createdAt: String(i.created_at || ''),
        }))
      : [],
  };
}

/** Called once after sign-in when the visitor arrived through an invite link (?ref=CODE). */
export async function attributeReferralInSupabase(code: string): Promise<void> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return;
  await client.rpc('attribute_referral', { p_code: code });
}

export async function adminAdjustPointsInSupabase(userId: string, points: number, note: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { data, error } = await client.rpc('admin_adjust_points', { p_user: userId, p_points: points, p_note: note });
  return !error && Boolean((data as { ok?: boolean } | null)?.ok);
}

export async function fetchAdminPointsOverviewFromSupabase(): Promise<{
  outstandingPoints: number;
  outstandingIls: number;
  earnedPoints: number;
  spentPoints: number;
  users: number;
} | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client.rpc('admin_points_overview');
  const d = data as Record<string, unknown> | null;
  if (error || !d) return null;
  return {
    outstandingPoints: Number(d.outstanding_points ?? 0),
    outstandingIls: Number(d.outstanding_ils ?? 0),
    earnedPoints: Number(d.earned_points ?? 0),
    spentPoints: Number(d.spent_points ?? 0),
    users: Number(d.users ?? 0),
  };
}
