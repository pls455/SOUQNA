// Shared Arabic (RTL) email layout for every email SOUQNA sends.
// Used by the Cloudflare functions (application, team, report emails) and by
// scripts/build-email-templates.mjs, which renders the Supabase Auth templates
// (confirm, reset password, invite, ...). Table layout + inline styles so it
// renders the same in Gmail, Outlook and phone mail apps.
// Keep this file free of runtime-only imports: it must also run in plain Node.

export const EMAIL_BRAND = {
  name: 'سوقنا',
  site: 'https://souqnaps.com',
  logo: 'https://souqnaps.com/pwa/icon-192.png',
  green: '#153D35',
  gold: '#D5A64A',
  ivory: '#F6F4EE',
  ink: '#252A28',
  muted: '#78827D',
  line: '#E4E7E2',
  danger: '#B54747',
};

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface EmailSpec {
  /** Short line shown next to the subject in the inbox list. */
  preheader: string;
  /** Big heading inside the card. */
  title: string;
  /** Short greeting line, e.g. "مرحباً أحمد،". Optional. */
  greeting?: string;
  /** Plain-text paragraphs (escaped automatically). */
  paragraphs?: string[];
  /** One main action button. */
  button?: { label: string; url: string };
  /** A big code (for verification codes). */
  code?: string;
  /** Label/value rows (for admin notifications). */
  details?: Array<[string, string]>;
  /** Security / "if this wasn't you" note, shown in a calm box. */
  note?: string;
  /** Tone of the note box. */
  noteTone?: 'info' | 'warn';
}

const F = "Tahoma,'Segoe UI',Arial,sans-serif";

export function renderEmail(spec: EmailSpec): { html: string; text: string } {
  const B = EMAIL_BRAND;
  const e = escapeHtml;

  const greeting = spec.greeting
    ? `<p style="margin:0 0 12px;font-size:16px;line-height:1.7;color:${B.ink};">${e(spec.greeting)}</p>`
    : '';
  const paragraphs = (spec.paragraphs || [])
    .map((p) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.8;color:${B.ink};">${e(p)}</p>`)
    .join('');
  const code = spec.code
    ? `<div style="margin:6px 0 18px;padding:16px;background:${B.ivory};border:1px dashed ${B.gold};border-radius:12px;text-align:center;direction:ltr;font-size:30px;font-weight:700;letter-spacing:6px;color:${B.green};font-family:'Courier New',monospace;">${e(spec.code)}</div>`
    : '';
  const button = spec.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:10px auto 6px;"><tr><td align="center" bgcolor="${B.green}" style="background:${B.green};border-radius:12px;"><a href="${e(spec.button.url)}" target="_blank" style="display:inline-block;padding:15px 38px;font-family:${F};font-size:17px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;">${e(spec.button.label)}</a></td></tr></table>
<p style="margin:14px 0 0;font-size:12px;line-height:1.7;color:${B.muted};text-align:center;">إذا لم يعمل الزر، انسخ هذا الرابط وافتحه في المتصفح:<br><a href="${e(spec.button.url)}" style="color:${B.muted};word-break:break-all;direction:ltr;unicode-bidi:embed;">${e(spec.button.url)}</a></p>`
    : '';
  const details = spec.details?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 16px;border:1px solid ${B.line};border-radius:12px;border-collapse:separate;overflow:hidden;">${spec.details
        .map(
          ([k, v], i) =>
            `<tr><td style="padding:10px 14px;width:34%;font-size:14px;color:${B.muted};background:${B.ivory};${i ? `border-top:1px solid ${B.line};` : ''}vertical-align:top;">${e(k)}</td><td style="padding:10px 14px;font-size:15px;color:${B.ink};${i ? `border-top:1px solid ${B.line};` : ''}vertical-align:top;white-space:pre-wrap;">${e(v)}</td></tr>`
        )
        .join('')}</table>`
    : '';
  const warn = spec.noteTone === 'warn';
  const note = spec.note
    ? `<div style="margin:22px 0 0;padding:14px 16px;background:${warn ? '#FBEFEF' : B.ivory};border-right:4px solid ${warn ? B.danger : B.gold};border-radius:8px;font-size:14px;line-height:1.8;color:${B.ink};">${e(spec.note)}</div>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${e(spec.title)}</title>
</head>
<body style="margin:0;padding:0;background:${B.ivory};font-family:${F};direction:rtl;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${e(spec.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${B.ivory}" style="background:${B.ivory};">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
<tr><td align="center" bgcolor="${B.green}" style="background:${B.green};border-radius:16px 16px 0 0;padding:22px 16px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="vertical-align:middle;padding-left:12px;"><img src="${B.logo}" width="38" height="38" alt="" style="display:block;background:#ffffff;padding:5px;border-radius:12px;border:0;"></td>
<td style="vertical-align:middle;font-family:${F};font-size:26px;font-weight:700;color:#ffffff;">${B.name}</td>
</tr></table>
</td></tr>
<tr><td height="4" style="height:4px;line-height:4px;font-size:0;background:${B.gold};">&nbsp;</td></tr>
<tr><td bgcolor="#ffffff" style="background:#ffffff;padding:30px 26px 28px;border-radius:0 0 16px 16px;font-family:${F};text-align:right;">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.5;color:${B.green};font-weight:700;">${e(spec.title)}</h1>
${greeting}${paragraphs}${details}${code}${button}${note}
</td></tr>
<tr><td align="center" style="padding:18px 10px 4px;font-family:${F};font-size:12px;line-height:1.8;color:${B.muted};">
هذه رسالة تلقائية من ${B.name}، الرجاء عدم الرد عليها.<br>
<a href="${B.site}" style="color:${B.muted};text-decoration:underline;">souqnaps.com</a>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  const textParts: string[] = [spec.title, ''];
  if (spec.greeting) textParts.push(spec.greeting, '');
  for (const p of spec.paragraphs || []) textParts.push(p, '');
  for (const [k, v] of spec.details || []) textParts.push(`${k}: ${v}`);
  if (spec.details?.length) textParts.push('');
  if (spec.code) textParts.push(`الرمز: ${spec.code}`, '');
  if (spec.button) textParts.push(`${spec.button.label}:`, spec.button.url, '');
  if (spec.note) textParts.push(spec.note, '');
  textParts.push('سوقنا - souqnaps.com');
  return { html, text: textParts.join('\n') };
}
