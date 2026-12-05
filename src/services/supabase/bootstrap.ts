import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabaseClient';
import type {
  Category,
  Order,
  ProductReview,
  PaymentRecord,
  PlatformSettings,
  Product,
  Store,
  StoreApplication,
  SubscriptionPlan,
} from '../../types/marketplace';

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
    // Owner details are only returned to signed-in owners/admins; skip the call for guests (it would just 401).
    const hasSession = Boolean((await client.auth.getSession()).data.session);
    const [catRes, storeRes, prodRes, planRes, settingsRes, appRes, payRes, ordRes, revRes, privRes] = await Promise.all([
      client.from('categories').select('*').order('sort_order', { ascending: true }),
      client.from('stores').select(PUBLIC_STORE_COLUMNS).order('created_at', { ascending: false }),
      // Archived products are returned too: row-level security still hides them from the public and shows
      // them only to the store owner, staff and platform admins, who need them to show them again.
      client.from('products').select('*').order('created_at', { ascending: false }),
      client.from('subscription_plans').select('*'),
      client.from('platform_settings').select('*').eq('id', 1).maybeSingle(),
      client.from('store_applications').select('*').order('submitted_at', { ascending: false }).limit(100),
      client.from('payments').select('*').order('created_at', { ascending: false }).limit(100),
      client.from('orders').select('*').order('created_at', { ascending: false }).limit(200),
      client.from('product_reviews').select('*').order('created_at', { ascending: false }).limit(500),
      // Owner id/name/email are not public: the database returns them only to the owner and admins.
      hasSession ? client.rpc('get_store_private') : Promise.resolve({ data: null, error: null }),
    ]);

    // Kept out of the Promise.all above: its tuple inference stops at 10 entries.
    const varRes = await client.from('product_variants').select('*');
    // Verified sales come from the server-side ledger (completed orders only). The editable products.sold_count column is ignored.
    const salesRes = await client.rpc('get_product_sales');
    const salesById = new Map<string, number>(
      ((salesRes.data as { product_id: string; sold: number | string }[] | null) || []).map((r) => [r.product_id, Number(r.sold)])
    );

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
      soldCount: salesById.get(String(row.id)) ?? 0,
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
          adDaysProductDay: settingsRes.data.ad_days_product_day != null ? Number(settingsRes.data.ad_days_product_day) : undefined,
          adDaysProductWeek: settingsRes.data.ad_days_product_week != null ? Number(settingsRes.data.ad_days_product_week) : undefined,
          adDaysStoreWeek: settingsRes.data.ad_days_store_week != null ? Number(settingsRes.data.ad_days_store_week) : undefined,
          adDaysBannerWeek: settingsRes.data.ad_days_banner_week != null ? Number(settingsRes.data.ad_days_banner_week) : undefined,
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
