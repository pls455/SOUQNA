import type { MarketplaceContextValue } from '../contextValue';
import { inviteStoreStaff, isSupabaseConfigured } from '../../lib/supabaseClient';
import { fetchTeamData, removeStaffFromSupabase, updateStaffInSupabase } from '../../services/supabaseRepository';
import type { MarketplaceCore } from '../useMarketplaceCore';
import type { UiActions } from '../actions/uiActions';

export function createStaffActions(core: MarketplaceCore, ui: UiActions) {
  const {
    setStaff,
    setStaffActivity,
    staff,
  } = core;
  const {
    showToast,
  } = ui;



  const reloadTeam = async () => {
    const team = await fetchTeamData();
    if (!team) return;
    setStaff(team.staff);
    setStaffActivity(team.activity);
  };


  const inviteStaff: MarketplaceContextValue['inviteStaff'] = async (member) => {
    if (!isSupabaseConfigured) {
      setStaff((prev) => [{ ...member, id: `stf-${Date.now()}`, active: true, lastActivity: 'أُضيف الآن' }, ...prev]);
      return null;
    }
    const res = await inviteStoreStaff({
      storeId: member.storeId,
      name: member.name,
      email: member.email,
      role: member.role,
      permissions: member.permissions,
    });
    if (!res.ok) return res.error || 'تعذر إرسال الدعوة.';
    await reloadTeam();
    showToast(`تم إرسال دعوة إلى ${member.name}`, 'success');
    return null;
  };


  const toggleStaffActive = (staffId: string) => {
    const current = staff.find((m) => m.id === staffId);
    if (!current) return;
    const next = !current.active;
    setStaff((prev) => prev.map((m) => (m.id === staffId ? { ...m, active: next } : m)));
    if (!isSupabaseConfigured) return;
    void updateStaffInSupabase(staffId, { active: next }).then((ok) => {
      if (!ok) {
        setStaff((prev) => prev.map((m) => (m.id === staffId ? { ...m, active: current.active } : m)));
        showToast('تعذر تحديث حالة الموظف', 'danger');
        return;
      }
      showToast('تم تحديث حالة وصول الموظف', 'info');
      void reloadTeam();
    });
  };


  const updateStaffPermissions: MarketplaceContextValue['updateStaffPermissions'] = (staffId, permissions) => {
    const current = staff.find((m) => m.id === staffId);
    if (!current) return;
    setStaff((prev) => prev.map((m) => (m.id === staffId ? { ...m, permissions } : m)));
    if (!isSupabaseConfigured) return;
    void updateStaffInSupabase(staffId, { permissions }).then((ok) => {
      if (!ok) {
        setStaff((prev) => prev.map((m) => (m.id === staffId ? { ...m, permissions: current.permissions } : m)));
        showToast('تعذر حفظ الصلاحيات', 'danger');
        return;
      }
      showToast('تم حفظ الصلاحيات', 'success');
      void reloadTeam();
    });
  };


  const removeStaff = (staffId: string) => {
    const current = staff.find((m) => m.id === staffId);
    if (!current) return;
    if (!isSupabaseConfigured) {
      setStaff((prev) => prev.filter((m) => m.id !== staffId));
      return;
    }
    void removeStaffFromSupabase(staffId).then((ok) => {
      if (!ok) {
        showToast('تعذر حذف الموظف', 'danger');
        return;
      }
      setStaff((prev) => prev.filter((m) => m.id !== staffId));
      showToast('تم حذف الموظف', 'info');
      void reloadTeam();
    });
  };

  return {
    reloadTeam,
    inviteStaff,
    toggleStaffActive,
    updateStaffPermissions,
    removeStaff,
  };
}
