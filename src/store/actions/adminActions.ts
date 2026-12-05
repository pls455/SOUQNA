import { isSupabaseConfigured } from '../../lib/supabaseClient';
import { deleteCategoryFromSupabase, updateComplaintStatusInSupabase, updateProfileStatusInSupabase, updateProblemReportInSupabase, updateReportStatusInSupabase, insertCategoryToSupabase, updateCategoryInSupabase, persistPlatformSettingsToSupabase, deleteCouponFromSupabase, insertCouponToSupabase, updateCouponInSupabase } from '../../services/supabaseRepository';
import { ProblemReport, Coupon, OrderComplaint, PlatformSettings } from '../../types/marketplace';
import type { MarketplaceCore } from '../useMarketplaceCore';
import type { UiActions } from '../actions/uiActions';

export function createAdminActions(core: MarketplaceCore, ui: UiActions) {
  const {
    categories,
    setCategories,
    products,
    setProducts,
    coupons,
    setCoupons,
    setReports,
    setProblemReports,
    setComplaints,
    users,
    setUsers,
    platformSettings,
    setPlatformSettings,
  } = core;
  const {
    showToast,
    pushAudit,
  } = ui;



  const addCategory = (name: string) => {
    if (!name.trim()) return;
    const trimmed = name.trim();
    const tempId = `cat-${Date.now()}`;
    const sortOrder = categories.length + 1;
    setCategories((prev) => [
      ...prev,
      {
        id: tempId,
        name: trimmed,
        slug: `cat-${sortOrder}`,
        iconName: 'Tag',
        productCount: 0,
        active: true,
        sortOrder,
      },
    ]);
    void (async () => {
      const realId = await insertCategoryToSupabase({
        name: trimmed,
        slug: `cat-${Date.now()}`,
        iconName: 'Tag',
        active: true,
        sortOrder,
      });
      if (realId) {
        setCategories((prev) => prev.map((c) => (c.id === tempId ? { ...c, id: realId } : c)));
      } else if (isSupabaseConfigured) {
        setCategories((prev) => prev.filter((c) => c.id !== tempId));
        showToast('تعذر حفظ التصنيف في قاعدة البيانات', 'danger');
        return;
      }
    })();
    pushAudit('إضافة تصنيف', trimmed, 'تصنيف جديد في المنصة', 'info');
    showToast('تمت إضافة التصنيف', 'success');
  };


  const deleteCategory = (catId: string) => {
    const target = categories.find((c) => c.id === catId);
    if (!target) return;
    const affected = products.filter((p) => p.categoryId === catId).length;
    setCategories((prev) => prev.filter((c) => c.id !== catId));
    // Products keep their rows; the FK sets their category_id to null.
    setProducts((prev) =>
      prev.map((p) => (p.categoryId === catId ? { ...p, categoryId: '' } : p))
    );
    void deleteCategoryFromSupabase(catId).then((ok) => {
      if (isSupabaseConfigured && !ok) {
        showToast('حُذف محلياً فقط — تعذر الحذف من قاعدة البيانات', 'danger');
      }
    });
    pushAudit(
      'حذف تصنيف',
      target.name,
      affected > 0 ? `${affected} منتج أصبح بلا تصنيف` : 'لا منتجات مرتبطة',
      'warning'
    );
    showToast('تم حذف التصنيف', 'success');
  };


  const moveCategory = (catId: string, direction: 'up' | 'down') => {
    const ordered = [...categories].sort((a, b) => a.sortOrder - b.sortOrder);
    const idx = ordered.findIndex((c) => c.id === catId);
    const swapWith = direction === 'up' ? idx - 1 : idx + 1;
    if (idx < 0 || swapWith < 0 || swapWith >= ordered.length) return;
    const a = ordered[idx];
    const b = ordered[swapWith];
    setCategories((prev) =>
      prev.map((c) =>
        c.id === a.id ? { ...c, sortOrder: b.sortOrder } : c.id === b.id ? { ...c, sortOrder: a.sortOrder } : c
      )
    );
    void updateCategoryInSupabase(a.id, { sortOrder: b.sortOrder });
    void updateCategoryInSupabase(b.id, { sortOrder: a.sortOrder });
  };


  const toggleCategoryActive = (catId: string) => {
    const target = categories.find((c) => c.id === catId);
    setCategories((prev) =>
      prev.map((c) => (c.id === catId ? { ...c, active: !c.active } : c))
    );
    if (target) {
      void updateCategoryInSupabase(catId, { active: !target.active }).then((ok) => {
        if (isSupabaseConfigured && !ok) {
          showToast('حُفظ محلياً فقط — تعذر تحديث قاعدة البيانات', 'danger');
        }
      });
    }
  };


  const toggleCouponActive = (couponId: string) => {
    const target = coupons.find((c) => c.id === couponId);
    setCoupons((prev) =>
      prev.map((c) => (c.id === couponId ? { ...c, active: !c.active } : c))
    );
    if (target) {
      void updateCouponInSupabase(couponId, { active: !target.active });
    }
  };


  const addCoupon = (code: string, discountPercent: number, scope: string) => {
    if (!code.trim()) return;
    const draft: Omit<Coupon, 'id' | 'usageCount'> = {
      code: code.trim().toUpperCase(),
      discountPercent,
      scope,
      maxUsage: 50,
      active: true,
      expiresAt: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    };
    void (async () => {
      const id = await insertCouponToSupabase(draft);
      if (!id) {
        showToast('تعذر حفظ الكوبون في قاعدة البيانات', 'danger');
        return;
      }
      setCoupons((prev) => [{ ...draft, id, usageCount: 0 }, ...prev]);
      pushAudit('إنشاء كوبون', draft.code, `خصم ${discountPercent}%`, 'info');
      showToast('تم إنشاء الكوبون بنجاح', 'success');
    })();
  };


  const saveStoreCoupon = async (
    storeId: string,
    coupon: Omit<Coupon, 'id' | 'usageCount' | 'storeId'> & { id?: string }
  ): Promise<boolean> => {
    const full: Omit<Coupon, 'id' | 'usageCount'> = { ...coupon, storeId };
    if (coupon.id) {
      const ok = await updateCouponInSupabase(coupon.id, full);
      if (ok) {
        setCoupons((prev) => prev.map((c) => (c.id === coupon.id ? { ...c, ...full, id: coupon.id! } : c)));
      }
      return ok;
    }
    const id = await insertCouponToSupabase(full);
    if (!id) return false;
    setCoupons((prev) => [{ ...full, id, usageCount: 0 }, ...prev]);
    return true;
  };


  const deleteStoreCoupon = async (couponId: string): Promise<boolean> => {
    const ok = await deleteCouponFromSupabase(couponId);
    if (ok) setCoupons((prev) => prev.filter((c) => c.id !== couponId));
    return ok;
  };


  const resolveReport = (reportId: string, status: 'resolved' | 'dismissed') => {
    setReports((prev) => prev.map((r) => (r.id === reportId ? { ...r, status } : r)));
    if (isSupabaseConfigured) {
      void updateReportStatusInSupabase(reportId, status).then((ok) => {
        if (!ok) showToast('تعذر حفظ حالة البلاغ في قاعدة البيانات', 'danger');
      });
    }
    pushAudit('معالجة بلاغ', reportId, status === 'resolved' ? 'تمت المعالجة' : 'تم حفظ البلاغ', 'info');
    showToast('تم تحديث حالة البلاغ', 'success');
  };


  const replyProblemReport = (reportId: string, replyText: string) => {
    setProblemReports((prev) =>
      prev.map((r) => (r.id === reportId ? { ...r, status: 'answered', replyText } : r))
    );
    if (isSupabaseConfigured) {
      void updateProblemReportInSupabase(reportId, { status: 'answered', replyText }).then((ok) => {
        if (!ok) showToast('تعذر حفظ الرد في قاعدة البيانات', 'danger');
        else showToast('تم حفظ الرد للسجل', 'success');
      });
    } else {
      showToast('تم حفظ الرد للسجل', 'success');
    }
    pushAudit('تسجيل رد على بلاغ مشكلة', reportId, replyText.slice(0, 80), 'info');
  };


  const resolveProblemReport = (reportId: string, status: ProblemReport['status'], adminNote?: string) => {
    setProblemReports((prev) =>
      prev.map((r) => (r.id === reportId ? { ...r, status, adminNote: adminNote ?? r.adminNote } : r))
    );
    if (isSupabaseConfigured) {
      void updateProblemReportInSupabase(reportId, { status, adminNote }).then((ok) => {
        if (!ok) showToast('تعذر حفظ حالة البلاغ في قاعدة البيانات', 'danger');
      });
    }
    pushAudit('معالجة بلاغ مشكلة', reportId, status, 'info');
    showToast('تم تحديث حالة البلاغ', 'success');
  };


  const updateComplaintStatus = (complaintId: string, status: OrderComplaint['status']) => {
    setComplaints((prev) =>
      prev.map((c) => (c.id === complaintId ? { ...c, status } : c))
    );
    if (isSupabaseConfigured) {
      void updateComplaintStatusInSupabase(complaintId, status).then((ok) => {
        if (!ok) showToast('تعذر حفظ حالة الشكوى في قاعدة البيانات', 'danger');
      });
    }
    showToast('تم تحديث حالة الشكوى', 'success');
  };


  const toggleUserStatus = (userId: string) => {
    const target = users.find((u) => u.id === userId);
    if (target && isSupabaseConfigured) {
      const next = target.status === 'active' ? 'blocked' : 'active';
      void updateProfileStatusInSupabase(userId, next).then((ok) => {
        if (!ok) showToast('تعذر حفظ حالة المستخدم في قاعدة البيانات', 'danger');
      });
      pushAudit(next === 'blocked' ? 'حظر مستخدم' : 'فك حظر مستخدم', target.email || target.name, '', 'warning');
    }
    setUsers((prev) =>
      prev.map((u) =>
        u.id === userId ? { ...u, status: u.status === 'active' ? 'blocked' : 'active' } : u
      )
    );
    showToast('تم تحديث حالة المستخدم', 'info');
  };


  const renameCategoryPersist = (catId: string, name: string) => {
    void updateCategoryInSupabase(catId, { name }).then((ok) => {
      if (isSupabaseConfigured && !ok) {
        showToast('حُفظ محلياً فقط — تعذر تحديث قاعدة البيانات', 'danger');
      }
    });
  };


  const renameCategory = (catId: string, name: string) => {
    if (!name.trim()) return;
    const trimmed = name.trim();
    setCategories((prev) =>
      prev.map((c) => (c.id === catId ? { ...c, name: trimmed } : c))
    );
    renameCategoryPersist(catId, trimmed);
    showToast('تم تعديل اسم التصنيف', 'success');
  };


  const updatePlatformSettings = async (patch: Partial<PlatformSettings>) => {
    const next = { ...platformSettings, ...patch };
    setPlatformSettings(next);
    const persisted = await persistPlatformSettingsToSupabase(next);
    if (isSupabaseConfigured && !persisted) {
      showToast('حُفظت الإعدادات محلياً فقط — تعذر الحفظ في قاعدة البيانات', 'danger');
      return;
    }
    pushAudit('تحديث إعدادات المنصة', 'الإعدادات العامة', 'تعديل إعدادات التشغيل والمناطق', 'info');
    showToast('تم حفظ إعدادات المنصة', 'success');
  };

  return {
    addCategory,
    deleteCategory,
    moveCategory,
    toggleCategoryActive,
    toggleCouponActive,
    addCoupon,
    saveStoreCoupon,
    deleteStoreCoupon,
    resolveReport,
    replyProblemReport,
    resolveProblemReport,
    updateComplaintStatus,
    toggleUserStatus,
    renameCategoryPersist,
    renameCategory,
    updatePlatformSettings,
  };
}
