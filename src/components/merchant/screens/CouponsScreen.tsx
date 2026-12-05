import { Coupon } from '../../../types/marketplace';
import { Button, EmptyState, SelectInput, StatusBadge, TextInput } from '../../ui/DesignSystemKit';
import type { MerchantCtx } from '../useMerchantState';

export function renderCoupons(ctx: MerchantCtx) {
  const {
    currentStore,
    coupons,
    products,
    setEditingCouponId,
    setCouponForm,
    couponForm,
    showToast,
    setCouponSaving,
    saveStoreCoupon,
    editingCouponId,
    emptyCouponForm,
    categories,
    couponSaving,
    deleteStoreCoupon,
  } = ctx;
  
    if (!currentStore) return null;
    const myCoupons = coupons.filter((c) => c.storeId === currentStore.id);
    const storeProducts = products.filter((p) => p.storeId === currentStore.id && !p.archived);

    const startEdit = (c: Coupon) => {
      setEditingCouponId(c.id);
      setCouponForm({
        code: c.code,
        discountType: c.discountType ?? 'percent',
        discountPercent: String(c.discountPercent),
        discountValue: c.discountValue != null ? String(c.discountValue) : '',
        scope: c.scope === 'product' || c.scope === 'category' ? c.scope : 'store',
        targetId: c.targetId ?? '',
        minOrderAmount: c.minOrderAmount != null ? String(c.minOrderAmount) : '',
        maxUsage: c.maxUsage ? String(c.maxUsage) : '',
        maxPerUser: c.maxPerUser != null ? String(c.maxPerUser) : '',
        startsAt: c.startsAt ?? '',
        expiresAt: c.expiresAt ?? '',
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const submit = async () => {
      if (!couponForm.code.trim()) {
        showToast('أدخل كود الكوبون', 'danger');
        return;
      }
      if (couponForm.discountType === 'percent' && !(Number(couponForm.discountPercent) > 0 && Number(couponForm.discountPercent) <= 100)) {
        showToast('نسبة الخصم يجب أن تكون بين 1 و 100', 'danger');
        return;
      }
      if (couponForm.discountType === 'fixed' && !(Number(couponForm.discountValue) > 0)) {
        showToast('أدخل قيمة خصم صحيحة بالشيكل', 'danger');
        return;
      }
      if ((couponForm.scope === 'product' || couponForm.scope === 'category') && !couponForm.targetId) {
        showToast('اختر المنتج أو التصنيف الذي يشمله الكوبون', 'danger');
        return;
      }
      setCouponSaving(true);
      const ok = await saveStoreCoupon(currentStore.id, {
        ...(editingCouponId ? { id: editingCouponId } : {}),
        code: couponForm.code.trim().toUpperCase(),
        discountType: couponForm.discountType,
        discountPercent: Number(couponForm.discountPercent) || 0,
        discountValue: couponForm.discountType === 'fixed' ? Number(couponForm.discountValue) : undefined,
        scope: couponForm.scope,
        targetId: couponForm.scope === 'store' ? undefined : couponForm.targetId || undefined,
        minOrderAmount: couponForm.minOrderAmount ? Number(couponForm.minOrderAmount) : undefined,
        maxUsage: couponForm.maxUsage ? Number(couponForm.maxUsage) : 0,
        maxPerUser: couponForm.maxPerUser ? Number(couponForm.maxPerUser) : undefined,
        startsAt: couponForm.startsAt || undefined,
        expiresAt: couponForm.expiresAt || '',
        active: true,
      });
      setCouponSaving(false);
      if (ok) {
        showToast(editingCouponId ? 'تم تحديث الكوبون' : 'تم إنشاء الكوبون', 'success');
        setCouponForm(emptyCouponForm);
        setEditingCouponId(null);
      } else {
        showToast('تعذر حفظ الكوبون، حاول مرة أخرى', 'danger');
      }
    };

    return (
      <div className="p-4 space-y-4 pb-24">
        <div>
          <h1 className="text-base font-extrabold text-[#252A28]">الكوبونات والعروض</h1>
          <p className="text-xs text-[#78827D]">كوبوناتك ممولة من متجرك: الخصم يُخصم من إجمالي طلب الزبون لديك فقط.</p>
        </div>

        <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
          <h2 className="text-xs font-bold text-[#153D35]">{editingCouponId ? 'تعديل كوبون' : 'كوبون جديد'}</h2>
          <div className="grid grid-cols-2 gap-2">
            <TextInput
              label="الكود"
              dir="ltr"
              value={couponForm.code}
              onChange={(e) => setCouponForm({ ...couponForm, code: e.target.value })}
              placeholder="SALE10"
            />
            <SelectInput
              label="نوع الخصم"
              value={couponForm.discountType}
              onChange={(e) => setCouponForm({ ...couponForm, discountType: e.target.value as 'percent' | 'fixed' })}
            >
              <option value="percent">نسبة مئوية %</option>
              <option value="fixed">مبلغ ثابت ₪</option>
            </SelectInput>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {couponForm.discountType === 'percent' ? (
              <TextInput
                label="النسبة (%)"
                type="number"
                placeholder="مثال: 10"
                value={couponForm.discountPercent}
                onChange={(e) => setCouponForm({ ...couponForm, discountPercent: e.target.value })}
              />
            ) : (
              <TextInput
                label="قيمة الخصم (₪)"
                type="number"
                value={couponForm.discountValue}
                onChange={(e) => setCouponForm({ ...couponForm, discountValue: e.target.value })}
              />
            )}
            <SelectInput
              label="يشمل"
              value={couponForm.scope}
              onChange={(e) => setCouponForm({ ...couponForm, scope: e.target.value as 'store' | 'product' | 'category', targetId: '' })}
            >
              <option value="store">كل منتجات المتجر</option>
              <option value="product">منتج محدد</option>
              <option value="category">تصنيف محدد</option>
            </SelectInput>
          </div>
          {couponForm.scope === 'product' && (
            <SelectInput
              label="المنتج"
              value={couponForm.targetId}
              onChange={(e) => setCouponForm({ ...couponForm, targetId: e.target.value })}
            >
              <option value="">اختر منتجاً</option>
              {storeProducts.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </SelectInput>
          )}
          {couponForm.scope === 'category' && (
            <SelectInput
              label="التصنيف"
              value={couponForm.targetId}
              onChange={(e) => setCouponForm({ ...couponForm, targetId: e.target.value })}
            >
              <option value="">اختر تصنيفاً</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </SelectInput>
          )}
          <div className="grid grid-cols-2 gap-2">
            <TextInput
              label="أقل قيمة طلب (₪، اختياري)"
              type="number"
              value={couponForm.minOrderAmount}
              onChange={(e) => setCouponForm({ ...couponForm, minOrderAmount: e.target.value })}
            />
            <TextInput
              label="عدد الاستخدامات الكلي (فارغ = بلا حد)"
              type="number"
              value={couponForm.maxUsage}
              onChange={(e) => setCouponForm({ ...couponForm, maxUsage: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <TextInput
              label="الحد لكل زبون (اختياري)"
              type="number"
              value={couponForm.maxPerUser}
              onChange={(e) => setCouponForm({ ...couponForm, maxPerUser: e.target.value })}
            />
            <div className="grid grid-cols-2 gap-2">
              <TextInput
                label="يبدأ"
                type="date"
                value={couponForm.startsAt}
                onChange={(e) => setCouponForm({ ...couponForm, startsAt: e.target.value })}
              />
              <TextInput
                label="ينتهي"
                type="date"
                value={couponForm.expiresAt}
                onChange={(e) => setCouponForm({ ...couponForm, expiresAt: e.target.value })}
              />
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="primary" className="flex-1" disabled={couponSaving} onClick={() => void submit()}>
              {couponSaving ? 'جارٍ الحفظ...' : editingCouponId ? 'حفظ التعديلات' : 'إنشاء الكوبون'}
            </Button>
            {editingCouponId && (
              <Button
                variant="outline"
                onClick={() => {
                  setEditingCouponId(null);
                  setCouponForm(emptyCouponForm);
                }}
              >
                إلغاء
              </Button>
            )}
          </div>
        </div>

        <div className="space-y-2">
          {myCoupons.length === 0 && (
            <EmptyState title="لا توجد كوبونات بعد" description="أنشئ أول كوبون خصم لزبائنك من الأعلى." />
          )}
          {myCoupons.map((c) => (
            <div key={c.id} className="bg-white border border-[#E4E7E2] rounded-2xl p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-extrabold text-sm text-[#153D35] tabular-nums" dir="ltr">{c.code}</span>
                  <StatusBadge tone={c.active ? 'success' : 'danger'} label={c.active ? 'فعّال' : 'موقوف'} />
                </div>
                <span className="text-xs font-bold text-[#B54747]">
                  {c.discountType === 'fixed' ? `خصم ${c.discountValue} ₪` : `خصم ${c.discountPercent}%`}
                </span>
              </div>
              <div className="text-[11px] text-[#78827D] space-y-0.5">
                <p>
                  {c.scope === 'product' ? 'منتج محدد' : c.scope === 'category' ? 'تصنيف محدد' : 'كل منتجات المتجر'}
                  {c.minOrderAmount != null ? ` • أقل طلب ${c.minOrderAmount} ₪` : ''}
                  {c.maxUsage ? ` • الاستخدامات ${c.usageCount}/${c.maxUsage}` : ` • استخدم ${c.usageCount} مرة`}
                  {c.maxPerUser != null ? ` • ${c.maxPerUser} لكل زبون` : ''}
                </p>
                <p>
                  {c.startsAt ? `من ${c.startsAt}` : 'من الآن'}
                  {c.expiresAt ? ` حتى ${c.expiresAt}` : ' بلا تاريخ انتهاء'}
                </p>
              </div>
              <div className="flex gap-2 pt-1">
                <Button variant="outline" size="sm" onClick={() => startEdit(c)}>تعديل</Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void saveStoreCoupon(currentStore.id, { ...c, active: !c.active })}
                >
                  {c.active ? 'إيقاف' : 'تفعيل'}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-[#B54747]"
                  onClick={() => {
                    if (window.confirm(`حذف الكوبون ${c.code}؟`)) {
                      void deleteStoreCoupon(c.id).then((ok) => {
                        if (!ok) showToast('تعذر حذف الكوبون', 'danger');
                      });
                    }
                  }}
                >
                  حذف
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  
}
