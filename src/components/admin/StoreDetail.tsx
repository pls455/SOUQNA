import React, { useState } from 'react';
import { Archive, ArrowRight, BadgeCheck, Ban, ExternalLink, Phone } from 'lucide-react';
import type {
  AuditLogEntry,
  PlanTier,
  ContentReport,
  Order,
  OrderComplaint,
  PaymentRecord,
  Product,
  ProblemReport,
  Store,
} from '../../types/marketplace';
import {
  ORDER_STATUS_META,
  PLAN_LIMITS,
  PROBLEM_REPORT_STATUS_LABELS,
  PROBLEM_TYPE_OPTIONS,
  addPlanMonths,
  formatMaxProducts,
  localDateString,
} from '../../utils/marketplace';
import { Button, ImageWithFallback, StatCard, StatusBadge, VerifiedBadge } from '../ui/DesignSystemKit';

interface StoreDetailProps {
  store: Store;
  products: Product[];
  orders: Order[];
  reports: ContentReport[];
  problemReports: ProblemReport[];
  complaints: OrderComplaint[];
  payments: PaymentRecord[];
  auditLogs: AuditLogEntry[];
  onBack: () => void;
  onToggleVerified: () => void;
  onSuspend: () => void;
  onArchive: () => void;
  onReactivate: () => void;
  onToggleProductHidden: (product: Product) => void;
  onOpenReports: () => void;
  plans?: { id: string; maxProducts: number }[];
  onGrantPlan: (plan: PlanTier, months: number) => Promise<boolean>;
}

const STATUS_LABEL: Record<Store['status'], string> = {
  pending: 'قيد المراجعة',
  approved: 'نشط',
  suspended: 'محظور (موقوف)',
  archived: 'مؤرشف',
};

function Section({ title, count, children }: { title: string; count?: number; children: React.ReactNode }) {
  return (
    <section className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
      <h2 className="text-sm font-extrabold text-[#252A28]">
        {title}
        {count !== undefined && <span className="text-[#78827D] font-semibold"> ({count})</span>}
      </h2>
      {children}
    </section>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5 border-b border-[#E4E7E2] last:border-0 text-xs">
      <span className="text-[#78827D] shrink-0">{label}</span>
      <span className="font-semibold text-[#252A28] text-left break-words min-w-0" dir="auto">
        {value || '—'}
      </span>
    </div>
  );
}

export function StoreDetail(props: StoreDetailProps) {
  const { store, products, orders, reports, problemReports, complaints, payments, auditLogs } = props;
  const plans = props.plans ?? [];

  const storeProducts = products.filter((p) => p.storeId === store.id);
  const productIds = new Set(storeProducts.map((p) => p.id));
  const productImages = storeProducts.reduce((n, p) => n + p.images.filter(Boolean).length, 0);
  const brandingImages = [store.coverImage].filter(Boolean).length;
  const visibleProducts = storeProducts.filter((p) => p.available && !p.archived && !p.pausedByPlan).length;
  const storeOrders = orders.filter((o) => o.storeId === store.id);
  const deliveredOrders = storeOrders.filter((o) => o.status === 'completed');
  const revenue = deliveredOrders.reduce((s, o) => s + o.total, 0);
  const storeReports = reports.filter(
    (r) => (r.targetType === 'store' && r.targetId === store.id) || (r.targetType === 'product' && productIds.has(r.targetId))
  );
  const openReports = storeReports.filter((r) => r.status === 'open').length;
  const storeProblems = problemReports.filter((r) => r.storeId === store.id);
  const openProblems = storeProblems.filter((r) => r.status !== 'resolved').length;
  const storeComplaints = complaints.filter((c) => c.storeName === store.name);
  const storePayments = payments.filter((p) => p.storeId === store.id);
  const tag = `@${store.username}`;
  const storeAudit = auditLogs.filter((a) => a.target.includes(tag)).slice(0, 8);
  const plan = { ...PLAN_LIMITS[store.plan], maxProducts: plans.find((p) => p.id === store.plan)?.maxProducts ?? PLAN_LIMITS[store.plan].maxProducts };
  const typeLabel = (k: string) => PROBLEM_TYPE_OPTIONS.find((o) => o.id === k)?.label || k;
  const [grantPlan, setGrantPlan] = useState<PlanTier>(store.plan === 'free' ? 'pro' : store.plan);
  const [grantMonths, setGrantMonths] = useState(1);
  const [granting, setGranting] = useState(false);
  const grantEnd = grantPlan === 'free' ? '' : addPlanMonths(localDateString(), grantMonths);
  const grantLimit = plans.find((p) => p.id === grantPlan)?.maxProducts ?? PLAN_LIMITS[grantPlan].maxProducts;
  const overLimit = storeProducts.filter((p) => !p.archived).length > grantLimit;
  const isFree = store.plan === 'free';
  const wa = (store.whatsapp || store.phone || '').replace(/\D/g, '');

  return (
    <div className="space-y-4" data-testid="store-detail">
      <button
        type="button"
        onClick={props.onBack}
        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#153D35] cursor-pointer"
      >
        <ArrowRight className="w-4 h-4" />
        رجوع لقائمة المتاجر
      </button>

      <div className="bg-white border border-[#E4E7E2] rounded-2xl overflow-hidden">
        <div className="h-28 bg-[#E6EFEA]">
          {store.coverImage && (
            <ImageWithFallback src={store.coverImage} alt={store.name} className="w-full h-full object-cover" fallbackTitle={store.name} />
          )}
        </div>
        <div className="p-4 space-y-3">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="space-y-1">
              <h1 className="text-lg font-extrabold text-[#252A28]">{store.name}</h1>
              <div className="text-xs text-[#78827D]" dir="ltr">
                {tag}
              </div>
            </div>
            <div className="flex gap-1.5 flex-wrap">
              <VerifiedBadge verified={store.verified} />
              <StatusBadge
                tone={store.status === 'approved' ? 'success' : store.status === 'suspended' ? 'danger' : store.status === 'pending' ? 'warning' : 'neutral'}
                label={STATUS_LABEL[store.status]}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" variant="secondary" onClick={props.onToggleVerified}>
              <BadgeCheck className="w-3.5 h-3.5" />
              {store.verified ? 'إلغاء علامة التوثيق' : 'إعطاء علامة توثيق'}
            </Button>
            {store.status === 'approved' ? (
              <>
                <Button size="sm" variant="danger" onClick={props.onSuspend}>
                  <Ban className="w-3.5 h-3.5" />
                  حظر المتجر
                </Button>
                <Button size="sm" variant="outline" onClick={props.onArchive}>
                  <Archive className="w-3.5 h-3.5" />
                  أرشفة
                </Button>
              </>
            ) : store.status === 'pending' ? (
              <span className="text-[11px] text-[#7a5812] self-center">يُعتمد من «طلبات المتاجر»</span>
            ) : (
              <Button size="sm" variant="primary" onClick={props.onReactivate}>
                {store.status === 'suspended' ? 'رفع الحظر وإعادة التفعيل' : 'إعادة تفعيل'}
              </Button>
            )}
            {wa && (
              <a
                href={`https://wa.me/${wa}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-[#E4E7E2] bg-white text-[#252A28]"
              >
                <Phone className="w-3.5 h-3.5" />
                مراسلة التاجر
              </a>
            )}
          </div>
          {store.status === 'pending' && (
            <p className="text-[11px] text-[#7a5812] bg-[#D5A64A]/15 rounded-xl p-2.5">
              متجر قيد المراجعة: التاجر يدير متجره ويضيف منتجات، لكنه غير ظاهر للمشترين حتى الاعتماد.
            </p>
          )}
          {store.status === 'suspended' && (
            <p className="text-[11px] text-[#B54747] bg-[#B54747]/10 rounded-xl p-2.5">
              المتجر محظور: منتجاته مخفية عن المشترين ولا يستقبل طلبات جديدة.
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard title="المنتجات" value={storeProducts.length} subtext={`${visibleProducts} ظاهر للمشترين · الحد ${formatMaxProducts(plan.maxProducts)}`} />
        <StatCard title="الصور المرفوعة" value={productImages + brandingImages} subtext={`${productImages} للمنتجات · ${brandingImages} غلاف`} />
        <StatCard title="الطلبات" value={storeOrders.length} subtext={`${deliveredOrders.length} مكتمل · ₪${revenue.toLocaleString('en-US')}`} />
        <StatCard title="البلاغات" value={storeReports.length + storeProblems.length + storeComplaints.length} subtext={`${openReports + openProblems} مفتوح`} />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Section title="بيانات المتجر">
          <Row label="اسم صاحب المتجر" value={store.ownerName} />
          <Row label="البريد" value={<span dir="ltr">{store.email}</span>} />
          <Row label="الجوال" value={<span dir="ltr">{store.phone}</span>} />
          <Row label="واتساب" value={<span dir="ltr">{store.whatsapp}</span>} />
          <Row label="المنطقة" value={store.region} />
          <Row label="ساعات العمل" value={store.workingHours} />
          <Row label="الوصف" value={store.description} />
          <Row label="تاريخ الانضمام" value={store.createdAt} />
          <Row label="المشاهدات" value={store.views.toLocaleString('en-US')} />
          <Row label="التقييم" value={store.reviewCount ? `${store.rating.toFixed(1)} (${store.reviewCount} تقييم)` : 'لا تقييمات'} />
          <Row label="مميز بالرئيسية" value={store.featured ? 'نعم' : 'لا'} />
        </Section>

        <Section title="الباقة والمدفوعات" count={storePayments.length}>
          <Row label="الباقة" value={plan.label} />
          {isFree ? (
            <Row label="المدة" value="الباقة المجانية دائمة، لا تنتهي" />
          ) : (
            <>
              <Row label="تبدأ" value={store.planStartDate} />
              <Row label="تنتهي" value={store.planEndDate} />
            </>
          )}
          <Row label="الحد الأقصى للصور لكل منتج" value={plan.maxImagesPerProduct} />
          <div className="rounded-xl bg-[#F6F4EE] p-3 space-y-2" data-testid="grant-plan">
            <div className="text-xs font-extrabold text-[#252A28]">منح باقة للمتجر</div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[11px] text-[#78827D] space-y-1">
                الباقة
                <select
                  value={grantPlan}
                  onChange={(e) => setGrantPlan(e.target.value as PlanTier)}
                  className="w-full rounded-xl border border-[#E4E7E2] bg-white px-2 py-2 text-xs text-[#252A28]"
                >
                  {(Object.keys(PLAN_LIMITS) as PlanTier[]).map((id) => (
                    <option key={id} value={id}>
                      {PLAN_LIMITS[id].label}
                    </option>
                  ))}
                </select>
              </label>
              {grantPlan !== 'free' && (
                <label className="text-[11px] text-[#78827D] space-y-1">
                  المدة
                  <select
                    value={grantMonths}
                    onChange={(e) => setGrantMonths(Number(e.target.value))}
                    className="w-full rounded-xl border border-[#E4E7E2] bg-white px-2 py-2 text-xs text-[#252A28]"
                  >
                    {[1, 3, 6, 12].map((m) => (
                      <option key={m} value={m}>
                        {m === 1 ? 'شهر' : m === 12 ? 'سنة' : `${m} أشهر`}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <p className="text-[11px] text-[#78827D]">
              {grantPlan === 'free'
                ? 'ترجع للباقة المجانية، وهي دائمة بلا انتهاء.'
                : `تبدأ اليوم وتنتهي ${grantEnd}. بدون أي دفع.`}
            </p>
            {overLimit && (
              <p className="text-[11px] text-[#B54747]">
                المتجر عنده منتجات أكثر من حد هذه الباقة ({formatMaxProducts(grantLimit)}). الأقدم يبقى ظاهراً والباقي يُخفى تلقائياً ولا يُحذف.
              </p>
            )}
            <Button
              size="sm"
              variant="primary"
              disabled={granting || (grantPlan === store.plan && grantPlan === 'free')}
              onClick={async () => {
                setGranting(true);
                await props.onGrantPlan(grantPlan, grantMonths);
                setGranting(false);
              }}
            >
              {granting ? 'جارٍ المنح...' : 'منح الباقة'}
            </Button>
          </div>
          {storePayments.slice(0, 5).map((p) => (
            <Row key={p.id} label={p.date} value={`${p.description} · ₪${p.amount} · ${p.status}`} />
          ))}
        </Section>
      </div>

      <Section title="البلاغات على هذا المتجر" count={storeReports.length + storeProblems.length + storeComplaints.length}>
        {storeReports.length + storeProblems.length + storeComplaints.length === 0 && (
          <p className="text-xs text-[#78827D]">لا توجد بلاغات على هذا المتجر.</p>
        )}
        {storeReports.map((r) => (
          <div key={r.id} className="text-xs border border-[#E4E7E2] rounded-xl p-3 flex justify-between gap-2">
            <span>
              {r.targetType === 'product' ? 'بلاغ على منتج: ' : 'بلاغ على المتجر: '}
              {r.targetName} · {r.reason}
            </span>
            <StatusBadge tone={r.status === 'open' ? 'danger' : 'neutral'} label={r.status === 'open' ? 'مفتوح' : r.status === 'resolved' ? 'تمت المعالجة' : 'محفوظ'} />
          </div>
        ))}
        {storeProblems.map((r) => (
          <div key={r.id} className="text-xs border border-[#E4E7E2] rounded-xl p-3 space-y-1">
            <div className="flex justify-between gap-2">
              <span className="font-bold">{typeLabel(r.problemType)} · {r.source === 'merchant' ? 'من التاجر' : 'من مشتري'}</span>
              <StatusBadge tone={r.status === 'resolved' ? 'success' : 'warning'} label={PROBLEM_REPORT_STATUS_LABELS[r.status]} />
            </div>
            <p className="text-[#78827D] break-words">{r.details}</p>
          </div>
        ))}
        {storeComplaints.map((c) => (
          <div key={c.id} className="text-xs border border-[#E4E7E2] rounded-xl p-3 flex justify-between gap-2">
            <span>شكوى على طلب {c.orderNumber}: {c.subject}</span>
            <StatusBadge tone={c.status === 'resolved' ? 'success' : 'warning'} label={c.status === 'resolved' ? 'تم الحل' : 'مفتوحة'} />
          </div>
        ))}
        <button type="button" onClick={props.onOpenReports} className="inline-flex items-center gap-1 text-[11px] font-bold text-[#153D35] cursor-pointer">
          <ExternalLink className="w-3 h-3" />
          فتح صفحة البلاغات للرد والمعالجة
        </button>
      </Section>

      <Section title="منتجات المتجر" count={storeProducts.length}>
        {storeProducts.length === 0 && <p className="text-xs text-[#78827D]">لا توجد منتجات.</p>}
        <div className="space-y-2">
          {storeProducts.map((p) => (
            <div key={p.id} className="flex items-center gap-3 border border-[#E4E7E2] rounded-xl p-2.5">
              <div className="w-11 h-11 rounded-lg overflow-hidden bg-[#F6F4EE] shrink-0">
                <ImageWithFallback src={p.images[0]} alt={p.name} className="w-full h-full object-cover" fallbackTitle={p.name} />
              </div>
              <div className="min-w-0 flex-1 text-xs">
                <div className="font-bold text-[#252A28] truncate">{p.name}</div>
                <div className="text-[#78827D]">
                  ₪{p.price} · {p.images.filter(Boolean).length} صور · {p.archived ? 'مخفي بقرار الإدارة/التاجر' : p.available ? 'ظاهر' : 'غير متوفر'}
                </div>
              </div>
              <Button size="sm" variant="outline" onClick={() => props.onToggleProductHidden(p)}>
                {p.archived ? 'إظهار' : 'إخفاء'}
              </Button>
            </div>
          ))}
        </div>
      </Section>

      <Section title="آخر الطلبات" count={storeOrders.length}>
        {storeOrders.length === 0 && <p className="text-xs text-[#78827D]">لا توجد طلبات.</p>}
        {storeOrders.slice(0, 6).map((o) => (
          <Row key={o.id} label={`${o.orderNumber} · ${o.createdAt}`} value={`${o.customerName} · ₪${o.total} · ${ORDER_STATUS_META[o.status].label}`} />
        ))}
      </Section>

      <Section title="سجل الإجراءات على المتجر" count={storeAudit.length}>
        {storeAudit.length === 0 && <p className="text-xs text-[#78827D]">لا توجد إجراءات مسجلة.</p>}
        {storeAudit.map((a) => (
          <Row key={a.id} label={a.timestamp} value={`${a.action}: ${a.details}`} />
        ))}
      </Section>
    </div>
  );
}
