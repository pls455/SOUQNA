import { useEffect, useState } from 'react';
import { Button, ModalDialog, TextInput } from '../ui/DesignSystemKit';
import { getSupabaseClient, isRecoveryPending, setOwnPassword } from '../../lib/supabaseClient';

/** Shown after a buyer opens a password-reset link: lets them choose a new password. */
export function BuyerRecoveryModal() {
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!isRecoveryPending()) return;
    const client = getSupabaseClient();
    if (!client) return;
    void client.auth.getSession().then(({ data }) => {
      if (data.session) setOpen(true);
    });
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    if (pw.length < 8) return setMsg('كلمة المرور 8 أحرف على الأقل.');
    if (pw !== pw2) return setMsg('كلمتا المرور غير متطابقتين.');
    setBusy(true);
    const res = await setOwnPassword(pw);
    setBusy(false);
    if (!res.ok) return setMsg(res.error || 'تعذر حفظ كلمة المرور.');
    setDone(true);
  };

  return (
    <ModalDialog open={open} title="اختر كلمة مرور جديدة" onClose={() => (done ? setOpen(false) : undefined)}>
      {done ? (
        <div className="space-y-3">
          <p className="text-sm text-[#153D35] font-semibold">تم حفظ كلمة المرور الجديدة. أنت مسجّل الدخول الآن.</p>
          <Button variant="primary" className="w-full" onClick={() => setOpen(false)}>متابعة</Button>
        </div>
      ) : (
        <form className="space-y-3" onSubmit={save}>
          <p className="text-xs text-[#78827D]">اختر كلمة مرور جديدة لحسابك.</p>
          <TextInput label="كلمة المرور الجديدة" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} hint="8 أحرف على الأقل" />
          <TextInput label="تأكيد كلمة المرور" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
          {msg ? <p className="text-xs font-bold text-[#B54747]">{msg}</p> : null}
          <Button variant="primary" type="submit" className="w-full" disabled={busy}>{busy ? 'جارٍ الحفظ...' : 'حفظ كلمة المرور'}</Button>
        </form>
      )}
    </ModalDialog>
  );
}
