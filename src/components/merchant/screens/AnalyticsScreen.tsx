import { Download } from 'lucide-react';
import { buildStoreAnalyticsSeries } from '../../../utils/analytics';
import { Button, StatCard } from '../../ui/DesignSystemKit';
import { MerchantAnalyticsCharts } from '../MerchantAnalyticsCharts';
import type { MerchantCtx } from '../useMerchantState';

export function renderAnalytics(ctx: MerchantCtx) {
  const {
    currentStore,
    storeProducts,
    storeOrders,
    comparePeriod,
    reportRange,
    salesCur,
    showToast,
    setComparePeriod,
    activeProductCount,
    setReportRange,
    salesLoading,
    salesPrev,
  } = ctx;
  
    if (!currentStore) return null;
    const totalProdViews = storeProducts.reduce((s, p) => s + p.views, 0);
    const analyticsData = buildStoreAnalyticsSeries({
      orders: storeOrders,
      products: storeProducts,
      period: comparePeriod,
    });

    const rangeLabel = reportRange === 'today' ? 'اليوم' : reportRange === 'week' ? 'آخر 7 أيام' : 'آخر 30 يوم';
    const deltaPct = (cur: number, prev: number): string | null => {
      if (prev <= 0) return cur > 0 ? '+100%' : null;
      const d = Math.round(((cur - prev) / prev) * 100);
      return `${d > 0 ? '+' : ''}${d}%`;
    };

    const handleDownloadCsv = () => {
      const rows: string[][] = salesCur
        ? [
            ['التاريخ', 'الطلبات المكتملة', 'المبيعات (₪)'],
            ...salesCur.daily.map((d) => [d.date, String(d.orders), String(d.revenue)]),
            ['الإجمالي', String(salesCur.orders), String(salesCur.revenue)],
            ['متوسط الطلب (₪)', '', String(salesCur.avgOrder)],
            ['الزوار الفريدون', '', String(salesCur.uniqueVisitors)],
            ['معدل التحويل', '', `${(salesCur.conversion * 100).toFixed(1)}%`],
          ]
        : [
            ['المنتج', 'السعر', 'المشاهدات', 'المخزون'],
            ...storeProducts.map((p) => [p.name, String(p.price), String(p.views), String(p.stock)]),
          ];
      const csv = '\ufeff' + rows.map((r) => r.join(',')).join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `souqna-${currentStore.username}-report.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('تم تنزيل التقرير (CSV)', 'success');
    };

    return (
      <div className="p-4 space-y-4 pb-24">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-base font-extrabold text-[#252A28]">الإحصائيات والتقارير التفاعلية</h1>
          <Button variant="secondary" size="sm" onClick={handleDownloadCsv}>
            <Download className="w-3.5 h-3.5" />
            تنزيل التقرير
          </Button>
        </div>

        <div className="flex gap-1 p-1 rounded-xl bg-[#E4E7E2]/60 text-xs max-w-md">
          <button
            type="button"
            onClick={() => setComparePeriod('week')}
            className={`flex-1 py-1.5 rounded-lg font-bold cursor-pointer transition-colors ${
              comparePeriod === 'week' ? 'bg-white text-[#153D35] shadow-2xs' : 'text-[#78827D]'
            }`}
          >
            المبيعات والطلبات الأسبوعية
          </button>
          <button
            type="button"
            onClick={() => setComparePeriod('month')}
            className={`flex-1 py-1.5 rounded-lg font-bold cursor-pointer transition-colors ${
              comparePeriod === 'month' ? 'bg-white text-[#153D35] shadow-2xs' : 'text-[#78827D]'
            }`}
          >
            المبيعات والطلبات الشهرية
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatCard
            title="مشاهدات المنتجات"
            value={totalProdViews}
            subtext={`${activeProductCount} منتجاً نشطاً`}
          />
          <StatCard
            title="الطلبات المسجلة"
            value={analyticsData.totalOrders}
            subtext={comparePeriod === 'week' ? 'آخر 7 أيام من الرسم' : 'آخر 6 أشهر من الرسم'}
          />
          <StatCard
            title="المبيعات المسجلة"
            value={`${analyticsData.totalSales} ₪`}
            subtext="إجمالي الطلبات"
          />
        </div>

        <MerchantAnalyticsCharts
          period={comparePeriod}
          series={analyticsData.series}
          productBreakdown={analyticsData.productBreakdown}
        />

        {/* Sales reports (Phase 4): completed orders only, database-computed. */}
        <div className="pt-2 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-sm font-extrabold text-[#252A28]">تقارير المبيعات والزوار</h2>
            <div className="flex gap-1 p-1 rounded-xl bg-[#E4E7E2]/60 text-[11px]">
              {([
                { id: 'today', label: 'اليوم' },
                { id: 'week', label: '7 أيام' },
                { id: 'month', label: '30 يوماً' },
              ] as const).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setReportRange(r.id)}
                  className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer transition-colors ${
                    reportRange === r.id ? 'bg-white text-[#153D35] shadow-2xs' : 'text-[#78827D]'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          {salesLoading && !salesCur ? (
            <p className="text-xs text-[#78827D]">جارٍ تحميل التقرير...</p>
          ) : salesCur ? (
            <>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                <StatCard
                  title="المبيعات المكتملة"
                  value={`${salesCur.revenue} ₪`}
                  subtext={salesPrev ? `مقابل ${salesPrev.revenue} ₪ (${deltaPct(salesCur.revenue, salesPrev.revenue) ?? '—'})` : rangeLabel}
                />
                <StatCard
                  title="الطلبات المكتملة"
                  value={salesCur.orders}
                  subtext={salesPrev ? `مقابل ${salesPrev.orders} (${deltaPct(salesCur.orders, salesPrev.orders) ?? '—'})` : rangeLabel}
                />
                <StatCard
                  title="متوسط قيمة الطلب"
                  value={`${salesCur.avgOrder} ₪`}
                  subtext={salesPrev ? `مقابل ${salesPrev.avgOrder} ₪ (${deltaPct(salesCur.avgOrder, salesPrev.avgOrder) ?? '—'})` : rangeLabel}
                />
                <StatCard
                  title="الزوار الفريدون"
                  value={salesCur.uniqueVisitors}
                  subtext={`${salesCur.visits} زيارة إجمالاً`}
                />
                <StatCard
                  title="معدل التحويل"
                  value={`${(salesCur.conversion * 100).toFixed(1)}%`}
                  subtext="طلبات مكتملة ÷ زوار فريدون"
                />
                <StatCard
                  title="مشاهدات المنتجات"
                  value={salesCur.productViews}
                  subtext={rangeLabel}
                />
              </div>

              <div className="grid md:grid-cols-2 gap-3">
                <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-2">
                  <h3 className="text-xs font-bold text-[#153D35]">الأفضل مبيعاً</h3>
                  {salesCur.topSellers.length === 0 && (
                    <p className="text-[11px] text-[#78827D]">لا مبيعات مكتملة في هذه الفترة.</p>
                  )}
                  {salesCur.topSellers.map((t, i) => (
                    <div key={t.productId ?? i} className="flex justify-between text-xs">
                      <span className="text-[#252A28] truncate">{i + 1}. {t.name}</span>
                      <span className="tabular-nums shrink-0 font-bold">{t.units} قطعة • {t.revenue} ₪</span>
                    </div>
                  ))}
                </div>
                <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-2">
                  <h3 className="text-xs font-bold text-[#B54747]">الأقل مبيعاً</h3>
                  {salesCur.bottomSellers.length === 0 && (
                    <p className="text-[11px] text-[#78827D]">لا توجد منتجات نشطة.</p>
                  )}
                  {salesCur.bottomSellers.map((t, i) => (
                    <div key={t.productId ?? i} className="flex justify-between text-xs">
                      <span className="text-[#252A28] truncate">{t.name}</span>
                      <span className="tabular-nums shrink-0">{t.units} قطعة • {t.revenue} ₪</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-[#F6F4EE] rounded-xl p-3 text-[11px] text-[#78827D] leading-relaxed">
                تعريف المقاييس: المبيعات والطلبات من الطلبات «المكتملة» فقط. الزائر الفريد = متصفح واحد
                (معرّف عشوائي مجهول لا يكشف هويته) يُحسب مرة واحدة في اليوم. معدل التحويل = الطلبات
                المكتملة ÷ الزوار الفريدين. متوسط الطلب = المبيعات ÷ عدد الطلبات المكتملة.
              </div>
            </>
          ) : (
            <p className="text-xs text-[#78827D]">تعذر تحميل التقرير الآن.</p>
          )}
        </div>
      </div>
    );
  
}
