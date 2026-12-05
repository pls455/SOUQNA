import { Button, SelectInput, StatCard } from '../../ui/DesignSystemKit';
import type { AdminCtx } from '../useAdminState';

export function renderPlatformReports(ctx: AdminCtx) {
  const {
    platformReport,
    reportDays,
    showToast,
    setReportDays,
    reportStoreId,
    setReportStoreId,
    stores,
    reportCategoryId,
    setReportCategoryId,
    categories,
    reportLoading,
  } = ctx;
  
    const r = platformReport;
    const handleCsv = () => {
      if (!r) return;
      const rows: string[][] = [
        ['التاريخ', 'الطلبات المكتملة', 'المبيعات (₪)'],
        ...r.daily.map((d) => [d.date, String(d.orders), String(d.revenue)]),
        [],
        ['المتجر', 'الطلبات', 'الوحدات', 'المبيعات (₪)'],
        ...r.byStore.map((t) => [t.storeName, String(t.orders), String(t.units), String(t.revenue)]),
        [],
        ['التصنيف', 'الوحدات', 'المبيعات (₪)'],
        ...r.byCategory.map((c) => [c.categoryName, String(c.units), String(c.revenue)]),
      ];
      const csv = '\ufeff' + rows.map((row) => row.join(',')).join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `souqna-platform-report-${reportDays}d.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('تم تنزيل تقرير المنصة (CSV)', 'success');
    };

    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h1 className="text-xl font-extrabold text-[#252A28]">تقارير المنصة</h1>
          <Button variant="secondary" size="sm" onClick={handleCsv} disabled={!r}>
            تنزيل CSV
          </Button>
        </div>

        <div className="flex gap-2 flex-wrap items-end bg-white border border-[#E4E7E2] rounded-2xl p-4">
          <div className="flex gap-1 p-1 rounded-xl bg-[#E4E7E2]/60 text-xs">
            {([7, 30, 90] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setReportDays(d)}
                className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer transition-colors ${
                  reportDays === d ? 'bg-white text-[#153D35] shadow-2xs' : 'text-[#78827D]'
                }`}
              >
                {d} يوم
              </button>
            ))}
          </div>
          <SelectInput label="المتجر" value={reportStoreId} onChange={(e) => setReportStoreId(e.target.value)}>
            <option value="">كل المتاجر</option>
            {stores.map((st) => (
              <option key={st.id} value={st.id}>{st.name}</option>
            ))}
          </SelectInput>
          <SelectInput label="التصنيف" value={reportCategoryId} onChange={(e) => setReportCategoryId(e.target.value)}>
            <option value="">كل التصنيفات</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </SelectInput>
        </div>

        {reportLoading && !r ? (
          <p className="text-xs text-[#78827D]">جارٍ تحميل التقرير...</p>
        ) : !r ? (
          <p className="text-xs text-[#78827D]">تعذر تحميل التقرير (تحقق من صلاحية «عرض التقارير»).</p>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <StatCard title="المبيعات المكتملة" value={`${r.revenue} ₪`} subtext={`${reportDays} يوم`} />
              <StatCard title="الطلبات المكتملة" value={r.orders} subtext={`متوسط الطلب ${r.avgOrder} ₪`} />
              <StatCard title="استخدام الكوبونات" value={r.coupons.redemptions} subtext={`خصومات ${r.coupons.discounts} ₪`} />
              <StatCard title="مكافآت الإحالة" value={r.referrals.total} subtext={`مستخدمة ${r.referrals.used} • محظورة ${r.referrals.blocked}`} />
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-2">
                <h2 className="text-sm font-extrabold text-[#153D35]">أداء المتاجر</h2>
                {r.byStore.length === 0 && <p className="text-[11px] text-[#78827D]">لا مبيعات مكتملة في الفترة.</p>}
                {r.byStore.map((t) => (
                  <div key={t.storeId} className="flex justify-between text-xs border-b border-[#E4E7E2]/60 pb-1.5">
                    <span className="font-semibold text-[#252A28] truncate">{t.storeName}</span>
                    <span className="tabular-nums shrink-0">{t.orders} طلب • {t.units} وحدة • {t.revenue} ₪</span>
                  </div>
                ))}
              </div>
              <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-2">
                <h2 className="text-sm font-extrabold text-[#153D35]">المبيعات حسب التصنيف</h2>
                {r.byCategory.length === 0 && <p className="text-[11px] text-[#78827D]">لا بيانات.</p>}
                {r.byCategory.map((c, i) => (
                  <div key={c.categoryId ?? i} className="flex justify-between text-xs border-b border-[#E4E7E2]/60 pb-1.5">
                    <span className="font-semibold text-[#252A28] truncate">{c.categoryName}</span>
                    <span className="tabular-nums shrink-0">{c.units} وحدة • {c.revenue} ₪</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-2">
              <h2 className="text-sm font-extrabold text-[#B54747]">مخزون منخفض يحتاج تدخلاً</h2>
              {r.lowStock.length === 0 && <p className="text-[11px] text-[#78827D]">لا منتجات منخفضة المخزون.</p>}
              {r.lowStock.map((q) => (
                <div key={q.productId} className="flex justify-between text-xs border-b border-[#E4E7E2]/60 pb-1.5">
                  <span className="text-[#252A28] truncate">{q.name} <span className="text-[#78827D]">({q.storeName})</span></span>
                  <span className="tabular-nums shrink-0 font-bold text-[#B54747]">متبقٍ {q.stock} (حد {q.threshold})</span>
                </div>
              ))}
            </div>

            <div className="bg-[#F6F4EE] rounded-xl p-3 text-[11px] text-[#78827D] leading-relaxed">
              المبيعات والطلبات من الطلبات «المكتملة» فقط. مع تصفية تصنيف، تُحسب المبيعات من وحدات ذلك
              التصنيف والطلبات هي الطلبات المميزة التي تحتويه. استخدام الكوبونات من سجل الاسترداد الفعلي.
            </div>
          </>
        )}
      </div>
    );
  
}
