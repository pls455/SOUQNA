import { addPlanMonths, localDateString, PLAN_LIMITS } from '../../../utils/marketplace';
import { Button, ModalDialog, StatusBadge, TextInput } from '../../ui/DesignSystemKit';
import type { AdminCtx } from '../useAdminState';

export function renderAdminPaymentsCoupons(ctx: AdminCtx) {
  const {
    payments,
    confirmPaymentId,
    stores,
    setConfirmPaymentId,
    adminActivatePlanPayment,
    refreshInviteCodes,
    addCoupon,
    newCouponCode,
    newCouponPercent,
    newCouponScope,
    setNewCouponCode,
    setNewCouponPercent,
    coupons,
    toggleCouponActive,
    newInviteCode,
    setNewInviteCode,
    newInviteUses,
    setNewInviteUses,
    newInviteMonths,
    setNewInviteMonths,
    newInvitePro,
    setNewInvitePro,
    newInviteBusiness,
    setNewInviteBusiness,
    newInviteUltra,
    setNewInviteUltra,
    createAdminInviteCode,
    inviteCodes,
    toggleInviteCode,
    referralPercentDraft,
    setReferralPercentDraft,
    referralCapDraft,
    setReferralCapDraft,
    updatePlatformSettings,
    platformSettings,
  } = ctx;
  

        return (
          <div className="space-y-6">
            <h1 className="text-xl font-extrabold text-[#252A28]">إدارة المدفوعات والكوبونات</h1>
            {(() => {
              const pay = payments.find((x) => x.id === confirmPaymentId);
              const st = pay ? stores.find((x) => x.id === pay.storeId) : undefined;
              const tier = pay?.planId;
              const kind = pay?.paymentKind || 'new';
              const months = pay?.billingPeriod === 'yearly' ? 12 : 1;
              const today = localDateString();
              const active = Boolean(st && st.plan !== 'free' && st.planEndDate >= today);
              const resultingEnd = !st
                ? ''
                : kind === 'upgrade'
                ? st.planEndDate
                : addPlanMonths(active ? st.planEndDate : today, months);
              return (
                <ModalDialog
                  open={Boolean(pay)}
                  title="تأكيد تفعيل الاشتراك"
                  onClose={() => setConfirmPaymentId(null)}
                >
                  {pay && (
                    <div className="space-y-3 text-xs">
                      <div className="rounded-xl bg-[#F6F4EE] p-3 space-y-1.5">
                        <div className="font-bold text-[#252A28]">{pay.storeName}</div>
                        <div className="text-[#78827D]">
                          {kind === 'upgrade' ? 'ترقية خلال المدة' : active ? 'تجديد مبكر' : 'اشتراك جديد/بعد الانتهاء'}
                          {' · '}
                          {tier ? PLAN_LIMITS[tier].label : ''} {pay.billingPeriod === 'yearly' ? '(سنوي)' : '(شهري)'}
                        </div>
                        {st && (
                          <div className="text-[#78827D] tabular-nums">
                            الحالية: {PLAN_LIMITS[st.plan].label} حتى {st.planEndDate}
                          </div>
                        )}
                      </div>
                      <div className="rounded-xl border border-[#D5A64A]/60 p-3 text-center">
                        <div className="text-[11px] text-[#78827D]">
                          {kind === 'upgrade' ? 'المبلغ المستحق (فرق السعر لباقي المدة)' : 'المبلغ المستحق'}
                        </div>
                        <div className="text-xl font-extrabold text-[#153D35] tabular-nums">{pay.amount} ₪</div>
                        {pay.discountPercent ? (
                          <div className="mt-1 text-[11px] text-[#78827D] tabular-nums">
                            السعر الأصلي {pay.baseAmount ?? ''} ₪ · خصم {pay.discountPercent}% (
                            {pay.discountSource === 'referral_reward'
                              ? 'مكافأة دعوة'
                              : pay.discountSource === 'invite_months'
                              ? 'شهر خصم من كود دعوة'
                              : 'كود دعوة'}
                            )
                          </div>
                        ) : null}
                      </div>
                      <div className="text-[#252A28] tabular-nums">
                        {kind === 'upgrade'
                          ? `تاريخ الانتهاء يبقى ${resultingEnd}`
                          : `ينتهي الاشتراك بعد التفعيل: ${resultingEnd}`}
                      </div>
                      <p className="text-[11px] text-[#78827D]">تأكد أنك استلمت المبلغ قبل التفعيل.</p>
                      <div className="flex gap-2">
                        <Button
                          variant="primary"
                          className="flex-1"
                          onClick={() => {
                            const id = pay.id;
                            setConfirmPaymentId(null);
                            void adminActivatePlanPayment(id).then(() => { refreshInviteCodes(); });
                          }}
                        >
                          استلمت المبلغ، فعّل
                        </Button>
                        <Button variant="outline" onClick={() => setConfirmPaymentId(null)}>
                          إلغاء
                        </Button>
                      </div>
                    </div>
                  )}
                </ModalDialog>
              );
            })()}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
                <h2 className="text-sm font-bold text-[#252A28]">سجل المدفوعات</h2>
                <div className="divide-y divide-[#E4E7E2]">
                  {payments.map((p) => (
                    <div key={p.id} className="py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-bold text-[#252A28]">{p.storeName}</div>
                        <div className="text-[11px] text-[#78827D]">{p.description}</div>
                        {p.type === 'subscription' && (
                          <div className="text-[11px] font-bold text-[#153D35]">
                            {p.paymentKind === 'upgrade' ? 'ترقية (فرق السعر)' : p.billingPeriod === 'yearly' ? 'سنوي' : 'شهري'}
                          </div>
                        )}
                      </div>
                      <div className="text-left space-y-1">
                        <div className="font-extrabold text-[#153D35] tabular-nums">{p.amount} ₪</div>
                        <StatusBadge
                          tone={p.status === 'paid' ? 'success' : p.status === 'failed' || p.status === 'cancelled' ? 'danger' : 'warning'}
                          label={p.status === 'paid' ? 'مدفوع' : p.status === 'processing' ? 'قيد المعالجة' : p.status === 'pending' ? 'معلق' : p.status === 'cancelled' ? 'ملغي' : 'فشل'}
                        />
                        {p.type === 'subscription' && p.status !== 'paid' && p.status !== 'cancelled' && p.status !== 'failed' && (
                          <div>
                            <Button size="sm" variant="primary" onClick={() => setConfirmPaymentId(p.id)}>
                              تفعيل الاشتراك
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
                <h2 className="text-sm font-bold text-[#252A28]">الكوبونات</h2>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    addCoupon(newCouponCode, Number(newCouponPercent) || 10, newCouponScope);
                    setNewCouponCode('');
                  }}
                  className="grid grid-cols-3 gap-2 items-end"
                >
                  <TextInput
                    label="الكود"
                    value={newCouponCode}
                    onChange={(e) => setNewCouponCode(e.target.value)}
                    placeholder="SPRING25"
                  />
                  <TextInput
                    label="الخصم %"
                    type="number"
                    value={newCouponPercent}
                    onChange={(e) => setNewCouponPercent(e.target.value)}
                  />
                  <Button type="submit" variant="primary">
                    إنشاء
                  </Button>
                </form>

                <div className="divide-y divide-[#E4E7E2]">
                  {coupons.map((c) => (
                    <div key={c.id} className="py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-mono font-bold text-[#153D35]">{c.code}</div>
                        <div className="text-[11px] text-[#78827D] tabular-nums">
                          خصم {c.discountPercent}% · {c.scope} · استخدام {c.usageCount}/{c.maxUsage}
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant={c.active ? 'outline' : 'primary'}
                        onClick={() => toggleCouponActive(c.id)}
                      >
                        {c.active ? 'تعطيل' : 'تفعيل'}
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
              <h2 className="text-sm font-bold text-[#252A28]">أكواد الدعوة</h2>
              <p className="text-[11px] text-[#78827D]">
                أكواد "المتاجر الأولى" تُنشأ تلقائياً لأول 10 متاجر مسجلة (استخدام واحد: خصم 15% على
                Business و10% على Pro لمدة شهرين). كل متجر معتمد بعد ذلك يحصل على كود متجر بلا حد
                استخدام. هنا تنشئ أكواداً مخصصة بعدد استخدامات وخصومات ومدة تحددها.
              </p>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2 items-end">
                <TextInput
                  label="الكود"
                  value={newInviteCode}
                  onChange={(e) => setNewInviteCode(e.target.value)}
                  placeholder="RAMADAN30"
                  dir="ltr"
                />
                <TextInput
                  label="عدد الاستخدامات"
                  type="number"
                  value={newInviteUses}
                  onChange={(e) => setNewInviteUses(e.target.value)}
                />
                <TextInput
                  label="مدة الخصم (أشهر)"
                  type="number"
                  value={newInviteMonths}
                  onChange={(e) => setNewInviteMonths(e.target.value)}
                />
                <TextInput
                  label="خصم Pro %"
                  type="number"
                  value={newInvitePro}
                  onChange={(e) => setNewInvitePro(e.target.value)}
                />
                <TextInput
                  label="خصم Business %"
                  type="number"
                  value={newInviteBusiness}
                  onChange={(e) => setNewInviteBusiness(e.target.value)}
                />
                <TextInput
                  label="خصم Ultra %"
                  type="number"
                  value={newInviteUltra}
                  onChange={(e) => setNewInviteUltra(e.target.value)}
                />
              </div>
              <div>
                <Button variant="primary" onClick={createAdminInviteCode}>
                  إنشاء كود دعوة
                </Button>
              </div>
              <div className="divide-y divide-[#E4E7E2]">
                {inviteCodes.map((c) => (
                  <div key={c.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-mono font-bold text-[#153D35]" dir="ltr">{c.code}</div>
                      <div className="text-[11px] text-[#78827D] tabular-nums">
                        {c.kind === 'founding_store' ? 'متجر أولي' : c.kind === 'referral' ? 'كود متجر' : 'كود إدارة'} · Pro {c.discount_pro_percent}%
                        {' · '}Business {c.discount_business_percent}%
                        {' · '}Ultra {c.discount_ultra_percent}% · {c.discount_months} شهر · استخدام{' '}
                        {c.uses_count}/{c.max_uses}
                      </div>
                    </div>
                    <Button size="sm" variant={c.active ? 'outline' : 'primary'} onClick={() => toggleInviteCode(c.id, c.active)}>
                      {c.active ? 'تعطيل' : 'تفعيل'}
                    </Button>
                  </div>
                ))}
                {inviteCodes.length === 0 && (
                  <p className="py-3 text-[11px] text-[#78827D]">لا توجد أكواد دعوة بعد.</p>
                )}
              </div>
            </div>

            <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
              <h2 className="text-sm font-bold text-[#252A28]">مكافآت دعوة المتاجر</h2>
              <p className="text-[11px] text-[#78827D] leading-relaxed">
                عندما يفعّل المتجر المدعو أول اشتراك مدفوع (بعد تأكيدك استلام المبلغ)، يحصل المتجر الداعي على
                خصم مرة واحدة على دفعة اشتراك شهري. لا يجتمع خصمان على دفعة واحدة: كود الدعوة المكتوب يغلب،
                وإلا يُطبّق الأكبر بين شهور خصم الدعوة والمكافأة.
              </p>
              <div className="grid grid-cols-2 gap-2 items-end">
                <TextInput
                  label="نسبة المكافأة (%)"
                  type="number"
                  min={0}
                  max={100}
                  value={referralPercentDraft}
                  onChange={(e) => setReferralPercentDraft(e.target.value)}
                />
                <TextInput
                  label="الحد الشهري لمكافآت المتجر الواحد"
                  type="number"
                  min={0}
                  max={100}
                  value={referralCapDraft}
                  onChange={(e) => setReferralCapDraft(e.target.value)}
                />
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={() =>
                  updatePlatformSettings({
                    ...platformSettings,
                    referralRewardPercent: Math.min(100, Math.max(0, Math.round(Number(referralPercentDraft) || 0))),
                    referralMonthlyCap: Math.min(100, Math.max(0, Math.round(Number(referralCapDraft) || 0))),
                  })
                }
              >
                حفظ إعدادات المكافآت
              </Button>
            </div>
          </div>
        );

}
