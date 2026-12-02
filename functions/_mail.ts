// Shared pluggable mail sender for Pages Functions. Currently Resend-only,
// enabled by env: MAIL_PROVIDER=resend, RESEND_API_KEY, MAIL_FROM.
// When unconfigured, mailConfigured() is false and callers must skip sending
// (and answer 501 email_not_configured where the caller is a client).
import { Env } from './_shared';

export type MailConfig = { provider: 'resend'; apiKey: string; from: string } | { provider: 'none' };

export function mailProvider(env: Env): MailConfig {
  const from = env.MAIL_FROM?.trim() || '';
  const apiKey = env.RESEND_API_KEY?.trim() || '';
  if (env.MAIL_PROVIDER?.trim().toLowerCase() === 'resend' && apiKey && from) {
    return { provider: 'resend', apiKey, from };
  }
  return { provider: 'none' };
}

export function mailConfigured(env: Env) {
  return mailProvider(env).provider !== 'none';
}

// Header-injection safe single line for subjects.
export function oneLine(value: string, max: number) {
  return value.replace(/[\r\n]+/g, ' ').trim().slice(0, max);
}

// Plain-text only: no HTML bodies are ever sent.
export async function sendPlainTextEmail(cfg: MailConfig, to: string, subject: string, text: string) {
  if (cfg.provider === 'resend') {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: cfg.from, to: [to], subject: oneLine(subject, 140), text }),
    });
    return res.ok;
  }
  return false;
}
