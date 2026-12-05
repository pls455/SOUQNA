import { ShieldCheck } from 'lucide-react';
import { Button, StatusBadge, TextInput } from '../../ui/DesignSystemKit';
import { inviteTeamMember } from '../../../lib/supabaseClient';
import type { AdminCtx } from '../useAdminState';

export function renderAdminUsers(ctx: AdminCtx) {
  const {
    authProfile,
    managerName,
    managerEmail,
    setManagerInviteLoading,
    setManagerName,
    setManagerEmail,
    showToast,
    managerInviteLoading,
    users,
    toggleUserStatus,
  } = ctx;
  

        return (
          <div className="space-y-4">
            <h1 className="text-xl font-extrabold text-[#252A28]">إدارة المستخدمين</h1>
            {authProfile?.role === 'platform_owner' && (
              <form
                className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3"
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (!managerName.trim() || !managerEmail.trim()) return;
                  setManagerInviteLoading(true);
                  const result = await inviteTeamMember({ action: 'platform_admin', fullName: managerName.trim(), email: managerEmail.trim() });
                  setManagerInviteLoading(false);
                  if (result.ok) {
                    setManagerName('');
                    setManagerEmail('');
                    showToast('تم إرسال دعوة المدير إلى البريد الإلكتروني.', 'success');
                  } else {
                    showToast(result.error || 'تعذر إرسال الدعوة.', 'danger');
                  }
                }}
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-extrabold text-[#153D35]">إضافة مدير منصة</h2>
                    <p className="text-[11px] text-[#78827D] mt-1">سيصل للمدير رابط إنشاء كلمة المرور عبر Supabase Auth.</p>
                  </div>
                  <ShieldCheck className="w-5 h-5 text-[#2F7D58]" />
                </div>
                <div className="grid md:grid-cols-2 gap-2">
                  <TextInput label="اسم المدير" value={managerName} onChange={(event) => setManagerName(event.target.value)} />
                  <TextInput label="بريد المدير" type="email" value={managerEmail} onChange={(event) => setManagerEmail(event.target.value)} />
                </div>
                <Button type="submit" variant="primary" disabled={managerInviteLoading}>
                  {managerInviteLoading ? 'جارٍ إرسال الدعوة...' : 'إرسال دعوة المدير'}
                </Button>
              </form>
            )}
            <div className="bg-white border border-[#E4E7E2] rounded-2xl overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-[#F6F4EE] border-b border-[#E4E7E2] text-[#78827D]">
                  <tr>
                    <th className="py-3 px-4">الاسم</th>
                    <th className="py-3 px-4">البريد والهاتف</th>
                    <th className="py-3 px-4">الدور</th>
                    <th className="py-3 px-4">المنطقة</th>
                    <th className="py-3 px-4">الحالة</th>
                    <th className="py-3 px-4">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7E2]">
                  {users.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 px-4 text-center text-[#78827D]">
                        لا يوجد مستخدمون لعرضهم.
                      </td>
                    </tr>
                  )}
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="py-3 px-4 font-bold">{u.name}</td>
                      <td className="py-3 px-4">
                        <div>{u.email}</div>
                        <div className="text-[11px] text-[#78827D] tabular-nums">{u.phone}</div>
                      </td>
                      <td className="py-3 px-4">
                        {u.role === 'admin' ? 'إدارة' : u.role === 'merchant' ? 'تاجر' : 'مشتري'}
                      </td>
                      <td className="py-3 px-4">{u.region}</td>
                      <td className="py-3 px-4">
                        <StatusBadge
                          tone={u.status === 'active' ? 'success' : 'danger'}
                          label={u.status === 'active' ? 'نشط' : 'محظور'}
                        />
                      </td>
                      <td className="py-3 px-4">
                        <Button
                          size="sm"
                          variant={u.status === 'active' ? 'outline' : 'primary'}
                          onClick={() => toggleUserStatus(u.id)}
                        >
                          {u.status === 'active' ? 'حظر مؤقت' : 'فك الحظر'}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );

}
