// Client helpers for the email verification code endpoints.
export type VerificationPurpose = 'buyer_signup' | 'merchant_signup' | 'staff_confirm';

export type SendCodeResult =
  | { ok: true }
  | { ok: false; error: 'email_not_configured' | 'rate_limited' | 'failed' };

export type VerifyCodeResult = { ok: true } | { ok: false; error: 'code_invalid' | 'rate_limited' | 'failed' };

export async function sendVerificationCode(email: string, purpose: VerificationPurpose): Promise<SendCodeResult> {
  try {
    const res = await fetch('/api/email/send-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, purpose }),
    });
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (res.ok && body.ok) return { ok: true };
    if (body.error === 'email_not_configured') return { ok: false, error: 'email_not_configured' };
    if (body.error === 'rate_limited') return { ok: false, error: 'rate_limited' };
    return { ok: false, error: 'failed' };
  } catch {
    return { ok: false, error: 'failed' };
  }
}

export async function verifyEmailCode(
  email: string,
  purpose: VerificationPurpose,
  code: string
): Promise<VerifyCodeResult> {
  try {
    const res = await fetch('/api/email/verify-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, purpose, code }),
    });
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (res.ok && body.ok) return { ok: true };
    if (body.error === 'rate_limited') return { ok: false, error: 'rate_limited' };
    if (body.error === 'code_invalid') return { ok: false, error: 'code_invalid' };
    return { ok: false, error: 'failed' };
  } catch {
    return { ok: false, error: 'failed' };
  }
}
