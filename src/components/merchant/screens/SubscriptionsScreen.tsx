import { CheckCircle2, Copy, Gift, Share2, Sparkles } from 'lucide-react';
import { PlanTier } from '../../../types/marketplace';
import { isUnlimitedProducts, PLAN_LIMITS, yearlyPrice, yearlySaving, localDateString } from '../../../utils/marketplace';
import { Button, StatusBadge, TextInput } from '../../ui/DesignSystemKit';
import type { MerchantCtx } from '../useMerchantState';

export function renderSubscriptions(ctx: MerchantCtx) {
  const {
    currentStore,
    payments,
    plans,
    planLimits,
    platformSettings,
    storeProducts,
    schedulePlanChange,
    setBillingPeriod,
    billingPeriod,
    planQuotes,
    setPayingPlanId,
    setPayRequest,
    payingPlanId,
    payRequest,
    inviteCodeInput,
    setInviteCodeInput,
    payPreview,
    payRequestLoading,
    setPayRequestLoading,
    requestPlanUpgrade,
    storeInviteCode,
    storeReferral,
    showToast,
    toggleStoreFeatured,
  } = ctx;
  
    if (!currentStore) return null;
    const storePayments = payments.filter((p) => p.storeId === currentStore.id);
    const currentPlanFeaturedQuota =
      plans.find((p) => p.id === currentStore.plan)?.featuredHoursMonthly ?? 0;

    return (
      <div className="p-4 space-y-4 pb-24">
        <h1 className="text-base font-extrabold text-[#252A28]">الاشتراكات والترويج</h1>

        <div className="bg-[#153D35] text-white rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-white/80">الباقة الحالية</span>
            <span className="text-xs font-bold bg-[#D5A64A] text-[#252A28] px-2.5 py-0.5 rounded-lg">
              {PLAN_LIMITS[currentStore.plan].label}
            </span>
          </div>
          <div className="text-xs text-white/90 tabular-nums">
            {currentStore.plan === 'free'
              ? 'الباقة المجانية دائمة ولا تنتهي'
              : `من ${currentStore.planStartDate} إلى ${currentStore.planEndDate}`}
          </div>
          <div className="text-xs text-white/80 tabular-nums">
            الحد المسموح: {isUnlimitedProducts(planLimits.maxProducts) ? 'غير محدود' : `${planLimits.maxProducts} منتجاً`}
          </div>
        </div>

        {currentStore.plan !== 'free' && currentStore.planEndDate && currentStore.planEndDate < localDateString() && (
          <div className="bg-[#B54747]/10 border border-[#B54747]/30 rounded-2xl p-3 text-xs text-[#B54747] font-semibold">
            انتهى اشتراكك بتاريخ {currentStore.planEndDate}. أمامك مهلة {platformSettings.subscriptionGraceDays} أيام للتجديد قبل العودة إلى الباقة المجانية. لا تُحذف منتجاتك أبداً.
          </div>
        )}
        {storeProducts.some((p) => p.pausedByPlan) && (
          <div className="bg-[#D5A64A]/15 border border-[#D5A64A]/40 rounded-2xl p-3 text-xs text-[#252A28] font-semibold">
            {storeProducts.filter((p) => p.pausedByPlan).length} منتج مخفي مؤقتاً لأنه يتجاوز حد باقتك. يعود ظهورها فور الترقية أو التجديد.
          </div>
        )}

        {currentStore.nextPlan && (
          <div className="bg-[#153D35]/5 border border-[#153D35]/20 rounded-2xl p-3 text-xs text-[#252A28] font-semibold flex items-center justify-between gap-2">
            <span>
              عند {currentStore.planEndDate} ينتقل متجرك إلى {PLAN_LIMITS[currentStore.nextPlan].label}. تستمر باقتك الحالية حتى ذلك التاريخ.
            </span>
            <button
              type="button"
              onClick={() => void schedulePlanChange(currentStore.id, null)}
              className="text-[11px] font-bold text-[#B54747] cursor-pointer shrink-0"
            >
              إلغاء
            </button>
          </div>
        )}

        {/* Billing period */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F6F4EE] text-xs font-bold">
          {(['monthly', 'yearly'] as const).map((per) => (
            <button
              key={per}
              type="button"
              onClick={() => setBillingPeriod(per)}
              className={`py-2 rounded-lg cursor-pointer ${
                billingPeriod === per ? 'bg-white text-[#153D35] shadow-sm' : 'text-[#78827D]'
              }`}
            >
              {per === 'monthly'
                ? 'شهري'
                : `سنوي${platformSettings.yearlyDiscountPercent > 0 ? ` (وفّر ${platformSettings.yearlyDiscountPercent}%)` : ''}`}
            </button>
          ))}
        </div>

        {/* Plans List */}
        <div className="space-y-3">
          {plans.map((pl) => {
            const isCurrent = currentStore.plan === pl.id;
            return (
              <div
                key={pl.id}
                className={`bg-white border rounded-2xl p-4 space-y-2.5 ${
                  isCurrent ? 'border-[#153D35]' : 'border-[#E4E7E2]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-bold text-[#252A28]">{pl.name}</h2>
                    <p className="text-[11px] text-[#78827D]">{pl.subtitle}</p>
                  </div>
                  <div className="text-left">
                    <div className="text-base font-extrabold text-[#153D35] tabular-nums">
                      {pl.monthlyPrice === 0
                        ? 'مجاناً'
                        : billingPeriod === 'yearly'
                        ? `${yearlyPrice(pl.monthlyPrice, platformSettings.yearlyDiscountPercent).toFixed(2)} ₪/سنة`
                        : `${pl.monthlyPrice} ₪/شهر`}
                    </div>
                    {pl.monthlyPrice > 0 && billingPeriod === 'yearly' && platformSettings.yearlyDiscountPercent > 0 && (
                      <div className="text-[11px] font-bold text-[#2F7D58] tabular-nums">
                        توفير {yearlySaving(pl.monthlyPrice, platformSettings.yearlyDiscountPercent).toFixed(2)} ₪ (خصم {platformSettings.yearlyDiscountPercent}%)
                      </div>
                    )}
                  </div>
                </div>
                <ul className="space-y-1 text-xs text-[#252A28]">
                  {pl.features.map((f) => (
                    <li key={f} className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#2F7D58] shrink-0" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
                {(() => {
                  if (isCurrent) return null;
                  const quote = planQuotes[pl.id];
                  const paidActive =
                    currentStore.plan !== 'free' && currentStore.planEndDate >= localDateString();
                  if (pl.id === 'free') {
                    if (!paidActive) return null;
                    return (
                      <div className="space-y-1.5">
                        <p className="text-[11px] text-[#78827D]">
                          تعود إلى المجانية عند نهاية الاشتراك ({currentStore.planEndDate}) بدون استرداد.
                        </p>
                        <Button
                          variant="secondary"
                          size="sm"
                          className="w-full"
                          disabled={currentStore.nextPlan === 'free'}
                          onClick={() => void schedulePlanChange(currentStore.id, 'free')}
                        >
                          {currentStore.nextPlan === 'free' ? 'مجدولة للمجانية' : 'العودة للمجانية عند نهاية الاشتراك'}
                        </Button>
                      </div>
                    );
                  }
                  if (quote?.kind === 'downgrade') {
                    return (
                      <div className="space-y-1.5">
                        <p className="text-[11px] text-[#78827D]">
                          تبدأ هذه الباقة عند نهاية اشتراكك الحالي ({currentStore.planEndDate}). لا دفع الآن ولا استرداد.
                        </p>
                        <Button
                          variant="secondary"
                          size="sm"
                          className="w-full"
                          disabled={currentStore.nextPlan === pl.id}
                          onClick={() => void schedulePlanChange(currentStore.id, pl.id as PlanTier)}
                        >
                          {currentStore.nextPlan === pl.id ? `مجدولة: ${pl.name}` : `الانتقال إلى ${pl.name} عند نهاية الاشتراك`}
                        </Button>
                      </div>
                    );
                  }
                  return (
                    <div className="space-y-1.5">
                      {quote?.kind === 'upgrade' && (
                        <p className="text-[11px] font-semibold text-[#2F7D58] tabular-nums">
                          ترقية الآن: تدفع الفرق فقط {quote.amount.toFixed(2)} ₪ عن {quote.remainingDays} يوم متبقٍ
                          {quote.period === 'yearly' ? ' من اشتراكك السنوي' : ''}. يبقى تاريخ الانتهاء {quote.currentEndDate}.
                        </p>
                      )}
                      <Button
                        variant="secondary"
                        size="sm"
                        className="w-full"
                        onClick={() => {
                          setPayingPlanId(pl.id as PlanTier);
                          setPayRequest(null);
                        }}
                      >
                        {quote?.kind === 'upgrade' ? `الترقية إلى ${pl.name}` : `الاشتراك في ${pl.name}`}
                      </Button>
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </div>

        {/* Plan payment panel: WhatsApp manual activation */}
        {payingPlanId && (
          <div className="bg-white border border-[#D5A64A]/60 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-[#252A28]">
                دفع اشتراك {plans.find((p) => p.id === payingPlanId)?.name || ''}
              </h2>
              <button
                type="button"
                onClick={() => { setPayingPlanId(null); setPayRequest(null); }}
                className="text-[11px] font-bold text-[#78827D] cursor-pointer"
              >
                إغلاق
              </button>
            </div>
            {!payRequest ? (
              <>
                <p className="text-xs text-[#78827D]">
                  الدفع عبر واتساب: ترسل طلبك وتنسّق الدفع مع الإدارة، ثم يتم تفعيل الخطة يدوياً.
                </p>
                {planQuotes[payingPlanId]?.kind === 'upgrade' ? (
                  <p className="text-[11px] font-bold text-[#153D35] tabular-nums">
                    المبلغ المستحق الآن: {planQuotes[payingPlanId].amount.toFixed(2)} ₪ (فرق السعر لباقي المدة).
                  </p>
                ) : billingPeriod === 'yearly' ? (
                  <p className="text-[11px] text-[#78827D]">كود الدعوة متاح للاشتراك الشهري فقط.</p>
                ) : (
                  <TextInput
                    label="كود الدعوة (اختياري)"
                    value={inviteCodeInput}
                    onChange={(e) => setInviteCodeInput(e.target.value)}
                    placeholder="SOUQNA-XXXX"
                    dir="ltr"
                  />
                )}
                {payPreview?.ok && payPreview.amount != null && (
                  <div className="rounded-xl border border-[#D5A64A]/60 bg-[#F6F4EE] p-3 text-center space-y-0.5">
                    {payPreview.discountPercent ? (
                      <div className="text-[11px] text-[#78827D] tabular-nums">
                        السعر {payPreview.baseAmount?.toFixed(2)} ₪ · خصم{' '}
                        <bdi dir="ltr">{payPreview.discountPercent}%</bdi>{' '}
                        {payPreview.discountSource === 'referral_reward'
                          ? '(مكافأة دعوتك)'
                          : payPreview.discountSource === 'invite_months'
                          ? '(شهر خصم من كود الدعوة)'
                          : '(كود الدعوة)'}
                      </div>
                    ) : null}
                    <div className="text-base font-extrabold text-[#153D35] tabular-nums">{payPreview.amount.toFixed(2)} ₪</div>
                  </div>
                )}
                {payPreview && !payPreview.ok && payPreview.error && inviteCodeInput.trim() && (
                  <p className="text-[11px] font-bold text-[#B3261E]">{payPreview.error}</p>
                )}
                <Button
                  variant="primary"
                  className="w-full"
                  disabled={payRequestLoading}
                  onClick={async () => {
                    setPayRequestLoading(true);
                    const res = await requestPlanUpgrade(
                      currentStore.id,
                      payingPlanId,
                      billingPeriod === 'yearly' || planQuotes[payingPlanId]?.kind === 'upgrade' ? undefined : inviteCodeInput.trim() || undefined,
                      billingPeriod
                    );
                    setPayRequestLoading(false);
                    if (res) {
                      setPayRequest({
                        paymentId: res.paymentId,
                        amount: res.amount,
                        planName: plans.find((p) => p.id === payingPlanId)?.name || '',
                        kind: res.kind,
                        period: res.billingPeriod,
                      });
                    }
                  }}
                >
                  {payRequestLoading ? 'جارٍ تسجيل الطلب...' : 'الدفع والتفعيل عبر واتساب'}
                </Button>
              </>
            ) : (
              <div className="space-y-2.5">
                <StatusBadge tone="info" label="بانتظار تأكيد الدفع والتفعيل من الإدارة" />
                <p className="text-xs text-[#78827D]">
                  أرسل رسالة واتساب للإدارة لإتمام الدفع ({payRequest.amount} ₪ {payRequest.kind === 'upgrade' ? 'فرق الترقية' : payRequest.period === 'yearly' ? 'سنوياً' : 'شهرياً'})، وسيتم تفعيل
                  الخطة فور تأكيد الاستلام.
                </p>
                <a
                  href={`https://wa.me/${platformSettings.supportWhatsapp}?text=${encodeURIComponent(
                    `مرحباً، أريد تفعيل اشتراك ${payRequest.planName} لمتجر ${currentStore.name} (@${currentStore.username}) بقيمة ${payRequest.amount} ₪ ${payRequest.kind === 'upgrade' ? '(فرق الترقية لباقي المدة)' : payRequest.period === 'yearly' ? 'سنوياً' : 'شهرياً'}. رقم عملية الدفع: ${payRequest.paymentId}`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="block"
                >
                  <Button variant="primary" className="w-full">
                    فتح واتساب لإتمام الدفع
                  </Button>
                </a>
                <div className="text-[11px] text-[#78827D] tabular-nums" dir="ltr">
                  {payRequest.paymentId}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Store invite code: founding (single use) or referral (unlimited) */}
        {storeInviteCode && (
          <div className="relative overflow-hidden rounded-2xl p-4 space-y-3 text-white bg-gradient-to-br from-[#153D35] via-[#1B4A40] to-[#0F2D27] border border-[#D5A64A]/60 shadow-[0_8px_24px_rgba(21,61,53,0.25)]">
            <div className="absolute -top-8 -left-8 w-28 h-28 rounded-full bg-[#D5A64A]/20 blur-2xl pointer-events-none" aria-hidden="true" />
            <div className="relative flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#D5A64A] text-[#252A28] flex items-center justify-center shrink-0">
                <Gift className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <span className="inline-block text-[10px] font-extrabold bg-[#D5A64A] text-[#252A28] px-2 py-0.5 rounded-full">
                  {storeReferral?.kind === 'founding_store' ? 'هدية من متجر مؤسس' : 'ادعُ تاجراً واربح خصماً'}
                </span>
                <h2 className="text-base font-extrabold leading-snug">كود الدعوة الخاص بمتجرك</h2>
              </div>
            </div>
            <p className="relative text-xs text-white/90 leading-relaxed">
              {storeReferral?.kind === 'founding_store' ? 'لأن متجرك من أوائل 10 متاجر مسجلة، لديك كود واحد تمنحه لتاجر جديد:' : 'شارك كودك مع تاجر جديد لم يشترك من قبل:'}{' '}
              <bdi dir="ltr" className="font-extrabold text-[#D5A64A]">15%</bdi> خصم على باقة{' '}
              <bdi dir="ltr" className="font-bold">Business</bdi>، و{' '}
              <bdi dir="ltr" className="font-extrabold text-[#D5A64A]">10%</bdi> خصم على باقة{' '}
              <bdi dir="ltr" className="font-bold">Pro</bdi>، لأول شهرين.
              {storeReferral?.kind === 'founding_store' ? ' يُستخدم مرة واحدة فقط.' : ''}
            </p>
            {storeReferral && storeReferral.reward_percent > 0 && (
              <p className="relative text-xs leading-relaxed rounded-xl bg-white/10 px-3 py-2 text-white">
                {storeReferral.reward_available ? (
                  <>
                    لديك خصم <bdi dir="ltr" className="font-extrabold text-[#D5A64A]">{storeReferral.reward_percent}%</bdi> على دفعة اشتراكك الشهري القادمة، يُطبّق تلقائياً عند الدفع.
                  </>
                ) : (
                  <>
                    عندما يفعّل المتجر الذي دعوته أول اشتراك مدفوع، تحصل على خصم{' '}
                    <bdi dir="ltr" className="font-extrabold text-[#D5A64A]">{storeReferral.reward_percent}%</bdi> على اشتراك شهري.
                  </>
                )}
                {storeReferral.invited_total > 0 ? ` متاجر دعوتها: ${storeReferral.invited_total}.` : ''}
              </p>
            )}
            <div className="relative rounded-xl bg-white/10 border border-dashed border-[#D5A64A] p-3 text-center">
              <code className="block font-mono text-xl font-extrabold tracking-wider text-[#D5A64A] select-all" dir="ltr">
                {storeInviteCode}
              </code>
            </div>
            <div className="relative grid grid-cols-2 gap-2">
              <Button
                size="sm"
                variant="gold"
                onClick={async () => {
                  try {
                    await navigator.clipboard?.writeText(storeInviteCode);
                    showToast('تم نسخ كود الدعوة', 'success');
                  } catch {
                    showToast('تعذر النسخ، انسخ الكود يدوياً', 'danger');
                  }
                }}
              >
                <Copy className="w-4 h-4" />
                نسخ الكود
              </Button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(
                  `جرّب منصة سوقنا لمتاجر غزة. استخدم كود الدعوة ${storeInviteCode} عند الاشتراك لتحصل على خصم لأول شهرين: ${window.location.origin}`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/40 text-xs font-bold text-white py-2 hover:bg-white/10"
              >
                <Share2 className="w-4 h-4" />
                مشاركة واتساب
              </a>
            </div>
          </div>
        )}

        {/* Featured Storefront Toggle */}
        <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 flex items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-[#252A28]">إبراز المتجر في الصفحة الرئيسية</h2>
              <StatusBadge
                tone={currentStore.featured ? 'success' : 'neutral'}
                label={currentStore.featured ? 'متجر مميز' : 'عادي'}
              />
            </div>
            <p className="text-[11px] text-[#78827D]">
              يظهر المتجر ضمن قسم "متاجر مميزة" في شاشة المشتري الرئيسية لزيادة الزيارات.
            </p>
            {currentPlanFeaturedQuota > 0 && (
              <p className="text-[11px] text-[#78827D] tabular-nums">
                حصة هذا الشهر: {Math.round((currentStore.featuredHoursUsed || 0) * 10) / 10} من{' '}
                {currentPlanFeaturedQuota} ساعة مستهلكة
                {currentStore.featured ? ' (العداد يعمل الآن)' : ''}
              </p>
            )}
          </div>
          {currentPlanFeaturedQuota > 0 ? (
            <Button
              size="sm"
              variant={currentStore.featured ? 'outline' : 'gold'}
              onClick={() => toggleStoreFeatured(currentStore.id)}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {currentStore.featured ? 'إلغاء الإبراز' : 'تفعيل الإبراز'}
            </Button>
          ) : (
            <StatusBadge tone="neutral" label="متاح في Business و Ultra فقط" />
          )}
        </div>

        {/* Payments History */}
        <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-2.5">
          <h2 className="text-xs font-bold text-[#252A28]">سجل المدفوعات</h2>
          {storePayments.length === 0 ? (
            <p className="text-xs text-[#78827D]">لا توجد مدفوعات مسجلة بعد.</p>
          ) : (
            <div className="divide-y divide-[#E4E7E2]">
              {storePayments.map((pay) => (
                <div key={pay.id} className="py-2 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-[#252A28]">{pay.description}</div>
                    <div className="text-[11px] text-[#78827D] tabular-nums">{pay.date}</div>
                  </div>
                  <span className="font-extrabold text-[#153D35] tabular-nums">{pay.amount} ₪</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  
}
