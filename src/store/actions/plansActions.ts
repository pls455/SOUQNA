import type { MarketplaceContextValue } from '../contextValue';
import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabaseClient';
import { fetchSupabaseMarketplaceData, persistPlanToSupabase } from '../../services/supabaseRepository';
import { PlanTier, SubscriptionPlan } from '../../types/marketplace';
import { addPlanMonth, addPlanMonths, localDateString, planProductsFeature } from '../../utils/marketplace';
import { requestManualPlanPayment, schedulePlanChange as schedulePlanChangeRpc } from '../../services/paymentService';
import type { MarketplaceCore } from '../useMarketplaceCore';
import type { UiActions } from '../actions/uiActions';

export function createPlansActions(core: MarketplaceCore, ui: UiActions) {
  const {
    stores,
    plans,
    setStores,
    setPayments,
    payments,
    activatingPaymentsRef,
    setProducts,
    setPlans,
  } = core;
  const {
    showToast,
    pushAudit,
  } = ui;



  const upgradeStorePlan = async (storeId: string, tier: PlanTier) => {
    const store = stores.find((s) => s.id === storeId);
    const planObj = plans.find((p) => p.id === tier);
    if (!store || !planObj) return;
    if (tier === 'free') {
      setStores((prev) => prev.map((s) => (s.id === storeId ? { ...s, plan: tier } : s)));
      showToast('تم تحويل المتجر إلى الخطة المجانية', 'info');
      return;
    }
    // Payments are WhatsApp only: the paid-plan flow lives on the subscriptions screen
    // (requestPlanUpgrade), so this entry point never starts an online payment.
    showToast('اختر الباقة من صفحة الاشتراكات وأكمل الدفع عبر واتساب', 'info');
  };


  // Manual (WhatsApp) plan payment: creates a pending payment and leaves
  // activation to the admin after payment is coordinated over WhatsApp.
  const requestPlanUpgrade: MarketplaceContextValue['requestPlanUpgrade'] = async (storeId, tier, inviteCode, billingPeriod = 'monthly') => {
    const store = stores.find((s) => s.id === storeId);
    const planObj = plans.find((p) => p.id === tier);
    if (!store || !planObj) return null;
    if (tier === 'free') return null;
    try {
      const res = await requestManualPlanPayment(storeId, tier, inviteCode, billingPeriod);
      const kind = res.kind || 'new';
      const period = res.billingPeriod || billingPeriod;
      setPayments((prev) => [
        {
          id: res.paymentId,
          storeId,
          storeName: store.name,
          type: 'subscription',
          description: `${kind === 'upgrade' ? 'ترقية إلى' : 'طلب اشتراك'} ${planObj.name} ${period === 'yearly' ? 'سنوي' : 'شهري'} عبر واتساب`,
          amount: res.amount,
          status: 'pending',
          activated: false,
          planId: tier,
          billingPeriod: period,
          paymentKind: kind,
          baseAmount: res.baseAmount,
          discountPercent: res.discountPercent,
          discountSource: res.discountSource,
          date: new Date().toISOString().slice(0, 10),
        },
        ...prev,
      ]);
      return { paymentId: res.paymentId, amount: res.amount, kind, billingPeriod: period };
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر تسجيل طلب الدفع', 'danger');
      return null;
    }
  };


  // Lower plan (or free) takes effect when the running period ends; no refund.
  const schedulePlanChange: MarketplaceContextValue['schedulePlanChange'] = async (storeId, tier) => {
    const result = await schedulePlanChangeRpc(storeId, tier);
    if (!result.ok) {
      showToast('تعذر جدولة تغيير الباقة. حاول مجدداً.', 'danger');
      return false;
    }
    setStores((prev) => prev.map((s) => (s.id === storeId ? { ...s, nextPlan: tier ?? undefined } : s)));
    showToast(tier ? 'تمت جدولة التغيير عند نهاية الاشتراك الحالي' : 'أُلغي التغيير المجدول', 'success');
    return true;
  };


  // Admin: mark a subscription payment paid and activate the store's plan.
  const adminActivatePlanPayment: MarketplaceContextValue['adminActivatePlanPayment'] = async (paymentId) => {
    const payment = payments.find((p) => p.id === paymentId);
    if (!payment || payment.status === 'paid') return;
    // A double tap must not extend the subscription twice.
    if (activatingPaymentsRef.current.has(paymentId)) return;
    activatingPaymentsRef.current.add(paymentId);
    try {
    let activatedDates: { plan_start_date: string; plan_end_date: string } | null = null;
    let planId = payment.planId
      || (/subscription (pro|business|ultra)/i.exec(payment.description)?.[1] as PlanTier | undefined);
    const client = getSupabaseClient();
    if (client && isSupabaseConfigured) {
      // One server call activates the plan, consumes the discount (invite code,
      // invite months or referral reward), marks the payment paid and grants the
      // inviter's reward. Nothing is half-applied if any step fails.
      const { data: dates, error: activateError } = await client.rpc('admin_activate_payment', {
        p_payment_id: paymentId,
      });
      if (activateError) {
        showToast(`تعذر تفعيل الدفعة: ${activateError.message}`, 'danger');
        return;
      }
      activatedDates = (dates as { plan_start_date?: string; plan_end_date?: string } | null)?.plan_start_date
        ? (dates as { plan_start_date: string; plan_end_date: string })
        : null;
    }
    setPayments((prev) =>
      prev.map((p) => (p.id === paymentId ? { ...p, status: 'paid', activated: true } : p))
    );
    if (planId) {
      const start = activatedDates?.plan_start_date || localDateString();
      const end = activatedDates?.plan_end_date || addPlanMonth(start);
      setStores((prev) =>
        prev.map((s) =>
          s.id === payment.storeId
            ? {
                ...s,
                plan: planId,
                planStartDate: start,
                planEndDate: end,
                ...(payment.paymentKind === 'upgrade' ? {} : { billingPeriod: payment.billingPeriod || 'monthly' }),
                nextPlan: undefined,
              }
            : s
        )
      );
      // Re-fetch products so paused/restored state reflects the server.
      void fetchSupabaseMarketplaceData().then((remote) => {
        if (remote) setProducts(remote.products);
      });
    }
    pushAudit('تفعيل اشتراك يدوي', payment.storeName, `خطة ${planId || 'غير محددة'} · ${payment.amount} ₪`, 'info');
    showToast('تم تفعيل الاشتراك للمتجر بنجاح', 'success');
    } finally {
      activatingPaymentsRef.current.delete(paymentId);
    }
  };


  const adminGrantStorePlan: MarketplaceContextValue['adminGrantStorePlan'] = async (storeId, plan, months) => {
    const target = stores.find((st) => st.id === storeId);
    if (!target) return false;
    const client = getSupabaseClient();
    let start = localDateString();
    let end = addPlanMonths(start, plan === 'free' ? 1 : months);
    if (client && isSupabaseConfigured) {
      const { data, error } = await client.rpc('admin_grant_store_plan', {
        p_store_id: storeId,
        p_plan: plan,
        p_months: plan === 'free' ? 1 : months,
      });
      if (error) {
        showToast(`تعذر منح الباقة: ${error.message}`, 'danger');
        return false;
      }
      const d = data as { plan_start_date?: string; plan_end_date?: string } | null;
      if (d?.plan_start_date) start = d.plan_start_date;
      if (d?.plan_end_date) end = d.plan_end_date;
    }
    setStores((prev) =>
      prev.map((st) =>
        st.id === storeId
          ? { ...st, plan, planStartDate: start, planEndDate: end, billingPeriod: 'monthly', nextPlan: undefined }
          : st
      )
    );
    void fetchSupabaseMarketplaceData().then((remote) => {
      if (remote) setProducts(remote.products);
    });
    pushAudit(
      'منح باقة للمتجر',
      `${target.name} (@${target.username})`,
      plan === 'free' ? 'الباقة المجانية (بدون انتهاء)' : `خطة ${plan} لمدة ${months} شهر حتى ${end}`,
      'info'
    );
    showToast('تم منح الباقة للمتجر', 'success');
    return true;
  };


  const updatePlan = async (planId: PlanTier, patch: Partial<SubscriptionPlan>) => {
    const next = plans.find((p) => p.id === planId);
    if (!next) return;
    const merged = { ...next, ...patch };
    if (patch.maxProducts !== undefined && patch.maxProducts !== next.maxProducts && merged.features.length > 0) {
      merged.features = [planProductsFeature(patch.maxProducts), ...merged.features.slice(1)];
    }
    setPlans((prev) => prev.map((pl) => (pl.id === planId ? merged : pl)));
    const persisted = await persistPlanToSupabase(merged);
    if (isSupabaseConfigured && !persisted) {
      showToast('حُفظ محلياً فقط — تعذر حفظ الباقة في قاعدة البيانات', 'danger');
      return;
    }
    pushAudit('تحديث باقة اشتراك', planId, 'تم تعديل تفاصيل الباقة وحدودها', 'info');
    showToast('تم تحديث تفاصيل الباقة', 'success');
  };

  return {
    upgradeStorePlan,
    requestPlanUpgrade,
    schedulePlanChange,
    adminActivatePlanPayment,
    adminGrantStorePlan,
    updatePlan,
  };
}
