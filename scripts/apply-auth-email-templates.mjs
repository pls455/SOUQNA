// Pushes supabase/email-templates/* to the live Supabase Auth config.
// Run only with the owner's approval. Needs SUPABASE_ACCESS_TOKEN.
//   node scripts/build-email-templates.mjs && node scripts/apply-auth-email-templates.mjs
// Optional: ENABLE_NOTIFICATIONS=password_changed,email_changed turns those notices on.
import { readFileSync } from 'node:fs';

const REF = process.env.SUPABASE_PROJECT_REF || 'qtendinlasnlqbxnfknc';
const token = process.env.SUPABASE_ACCESS_TOKEN;
if (!token) throw new Error('SUPABASE_ACCESS_TOKEN is required');
const dir = new URL('../supabase/email-templates/', import.meta.url);
const subjects = JSON.parse(readFileSync(new URL('subjects.json', dir), 'utf8'));

const body = {};
for (const [name, subject] of Object.entries(subjects)) {
  body[`mailer_subjects_${name}`] = subject;
  body[`mailer_templates_${name}_content`] = readFileSync(new URL(`${name}.html`, dir), 'utf8');
}
for (const n of (process.env.ENABLE_NOTIFICATIONS || '').split(',').filter(Boolean)) {
  body[`mailer_notifications_${n}_enabled`] = true;
}
const res = await fetch(`https://api.supabase.com/v1/projects/${REF}/config/auth`, {
  method: 'PATCH',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});
console.log('status', res.status);
if (!res.ok) console.log((await res.text()).slice(0, 300));
