import { useState } from 'react';
import { sendVerificationCode, verifyEmailCode, VerificationPurpose } from '../../lib/emailVerification';
import { Button } from '../ui/DesignSystemKit';

// Email verification step: sends a 6-digit code to the address and verifies
// it. While the mail provider is not configured (email_not_configured), the
// step reports itself unavailable so the parent can let the user continue,
// matching the DB flag being off.
export function EmailCodeStep({
  email,
  purpose,
  onVerified,
  onUnavailable,
}: {
  email: string;
  purpose: VerificationPurpose;
  onVerified: () => void;
  onUnavailable: () => void;
}) {
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const send = async () => {
    setBusy(true);
    setError('');
    const result = await sendVerificationCode(email, purpose);
    setBusy(false);
    if (result.ok) {
      setSent(true);
      return;
    }
    if (result.error === 'email_not_configured') {
      onUnavailable();
      return;
    }
    setError(result.error === 'rate_limited' ? 'محاولات كثيرة. حاول بعد ساعة.' : 'تعذر إرسال الرمز. حاول مجدداً.');
  };

  const verify = async () => {
    setBusy(true);
    setError('');
    const result = await verifyEmailCode(email, purpose, code.trim());
    setBusy(false);
    if (result.ok) {
      onVerified();
      return;
    }
    setError(
      result.error === 'rate_limited'
        ? 'محاولات كثيرة على هذا الرمز. اطلب رمزاً جديداً.'
        : 'الرمز غير صحيح أو منتهي. تحقق وأعد المحاولة.'
    );
  };

  return (
    <div className="space-y-2">
      {!sent ? (
        <Button type="button" variant="outline" size="sm" disabled={busy || !email.includes('@')} onClick={send}>
          {busy ? 'جارٍ الإرسال...' : 'إرسال رمز التحقق إلى البريد'}
        </Button>
      ) : (
        <div className="space-y-2">
          <p className="text-[11px] text-[#78827D]">أدخل الرمز المكوّن من 6 أرقام الذي وصل بريدك (صالح 10 دقائق):</p>
          <div className="flex gap-2 items-center">
            <input
              inputMode="numeric"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              placeholder="123456"
              dir="ltr"
              className="w-28 text-center px-3 py-1.5 rounded-xl bg-white border border-[#E4E7E2] text-sm tracking-widest focus:outline-none focus:ring-2 focus:ring-[#153D35]/20"
            />
            <Button type="button" size="sm" variant="primary" disabled={busy || code.length !== 6} onClick={verify}>
              تأكيد الرمز
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={send}>
              إعادة الإرسال
            </Button>
          </div>
        </div>
      )}
      {error && <p className="text-[11px] text-red-600">{error}</p>}
    </div>
  );
}
