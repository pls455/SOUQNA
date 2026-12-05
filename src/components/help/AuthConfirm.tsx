import { useState } from 'react';
import { getSupabaseClient } from '../../lib/supabaseClient';

const TYPES = ['recovery', 'signup', 'invite', 'magiclink', 'email_change', 'email'] as const;
type OtpType = (typeof TYPES)[number];

/** Only same-site relative paths are allowed as the post-confirm destination. */
function safeNext(raw: string | null): string {
  if (raw && raw.startsWith('/') && !raw.startsWith('//') && !raw.includes('\\')) return raw;
  return '/merchant';
}

/**
 * Landing page for the links in Supabase Auth emails. The token is only used
 * when the person taps the button (JavaScript), so mail scanners and link
 * previews that just open the URL cannot burn the one-time token.
 */
export function AuthConfirm() {
  const params = new URLSearchParams(window.location.search);
  const tokenHash = params.get('token_hash') || '';
  const type = (params.get('type') || '') as OtpType;
  const next = safeNext(params.get('next'));
  const valid = Boolean(tokenHash) && TYPES.includes(type);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const copy: Record<string, { title: string; text: string; button: string }> = {
    recovery: { title: 'إعادة تعيين كلمة المرور', text: 'اضغط الزر لاختيار كلمة مرور جديدة لحسابك.', button: 'اختيار كلمة مرور جديدة' },
    signup: { title: 'تفعيل الحساب', text: 'اضغط الزر لتفعيل حسابك في سوقنا.', button: 'تفعيل الحساب' },
    invite: { title: 'دعوة للانضمام', text: 'اضغط الزر لقبول الدعوة والدخول إلى سوقنا.', button: 'قبول الدعوة' },
    magiclink: { title: 'الدخول إلى سوقنا', text: 'اضغط الزر لتسجيل الدخول.', button: 'تسجيل الدخول' },
    email_change: { title: 'تأكيد البريد الجديد', text: 'اضغط الزر لتأكيد بريدك الإلكتروني الجديد.', button: 'تأكيد البريد' },
  };
  const c = copy[type] || copy.magiclink;

  const confirm = async () => {
    const client = getSupabaseClient();
    if (!client) {
      setError('تعذر الاتصال بالخادم.');
      return;
    }
    setBusy(true);
    setError('');
    const { data: verified, error: err } = await client.auth.verifyOtp({ token_hash: tokenHash, type: type as never });
    if (err) {
      setBusy(false);
      setError('الرابط منتهي أو استُخدم من قبل. اطلب رابطاً جديداً من صفحة تسجيل الدخول.');
      return;
    }
    try {
      if (type === 'recovery') sessionStorage.setItem('souqna_recovery', '1');
    } catch {
      /* storage unavailable */
    }
    // The email template always says next=/merchant; a buyer who just confirmed belongs on the home page.
    const role = String(verified?.user?.user_metadata?.role || '');
    window.location.replace((type === 'signup' || type === 'recovery') && role === 'buyer' ? '/' : next);
  };

  return (
    <div dir="rtl" className="min-h-screen bg-[#F6F4EE] flex items-center justify-center p-4 text-[#252A28]">
      <div className="w-full max-w-sm bg-white rounded-2xl shadow-sm border border-[#E4E7E2] overflow-hidden">
        <div className="bg-[#153D35] text-white text-center text-2xl font-bold py-5">سوقنا</div>
        <div className="h-1 bg-[#D5A64A]" />
        <div className="p-6 space-y-4 text-right">
          <h1 className="text-xl font-bold text-[#153D35]">{valid ? c.title : 'رابط غير صالح'}</h1>
          {valid ? (
            <>
              <p className="text-sm leading-7">{c.text}</p>
              <button
                type="button"
                onClick={confirm}
                disabled={busy}
                className="w-full rounded-xl bg-[#153D35] text-white font-bold py-3 disabled:opacity-60"
              >
                {busy ? 'جارٍ التحقق...' : c.button}
              </button>
            </>
          ) : (
            <p className="text-sm leading-7">هذا الرابط غير مكتمل. افتح الرابط من الرسالة مرة أخرى أو اطلب رابطاً جديداً.</p>
          )}
          {error && <p className="text-sm text-[#B54747] leading-7">{error}</p>}
          <a href="/merchant" className="block text-center text-xs text-[#78827D] underline">العودة إلى سوقنا</a>
        </div>
      </div>
    </div>
  );
}
