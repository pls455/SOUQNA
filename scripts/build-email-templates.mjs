// Renders the Supabase Auth email templates (Arabic, RTL, SOUQNA branding)
// into supabase/email-templates/*.html and subjects.json.
//   node scripts/build-email-templates.mjs
// Applying them to the live Supabase project is a separate, explicit step:
//   node scripts/apply-auth-email-templates.mjs   (needs SUPABASE_ACCESS_TOKEN)
import { mkdirSync, writeFileSync } from 'node:fs';
import { renderEmail } from '../functions/_email.ts';

const out = new URL('../supabase/email-templates/', import.meta.url);
mkdirSync(out, { recursive: true });

const IGNORE = 'إذا لم تطلب ذلك، تجاهل هذه الرسالة ولن يتغير أي شيء في حسابك.';
const NOT_YOU =
  'إذا لم تقم بهذا التغيير بنفسك، أعد تعيين كلمة المرور فوراً من خيار «نسيت كلمة المرور» في صفحة الدخول، وتواصل مع فريق سوقنا.';

// key = Supabase template name
export const templates = {
  confirmation: {
    subject: 'فعّل حسابك في سوقنا',
    spec: {
      preheader: 'خطوة واحدة لتفعيل حسابك: اضغط على الزر لتأكيد بريدك.',
      title: 'أهلاً بك في سوقنا',
      paragraphs: ['اضغط على الزر لتأكيد بريدك الإلكتروني وتفعيل حسابك.', 'الرابط صالح لمدة ساعة واحدة.'],
      button: { label: 'تأكيد البريد الإلكتروني', url: '{{ .ConfirmationURL }}' },
      note: 'إذا لم تنشئ حساباً في سوقنا، تجاهل هذه الرسالة ولن يحدث أي شيء.',
    },
  },
  recovery: {
    subject: 'إعادة تعيين كلمة المرور - سوقنا',
    spec: {
      preheader: 'اضغط على الزر لاختيار كلمة مرور جديدة لحسابك.',
      title: 'إعادة تعيين كلمة المرور',
      paragraphs: [
        'وصلنا طلب لإعادة تعيين كلمة مرور حسابك {{ .Email }}.',
        'اضغط على الزر لاختيار كلمة مرور جديدة. الرابط صالح لمدة ساعة واحدة ويعمل مرة واحدة فقط.',
      ],
      button: { label: 'اختيار كلمة مرور جديدة', url: '{{ .ConfirmationURL }}' },
      note: 'إذا لم تطلب ذلك، تجاهل هذه الرسالة وستبقى كلمة مرورك كما هي. لا تشارك هذا الرابط مع أي شخص، فريق سوقنا لن يطلب منك كلمة المرور أبداً.',
      noteTone: 'warn',
    },
  },
  magic_link: {
    subject: 'رابط الدخول إلى سوقنا',
    spec: {
      preheader: 'اضغط على الزر للدخول إلى حسابك مباشرة.',
      title: 'الدخول إلى حسابك',
      paragraphs: ['اضغط على الزر للدخول إلى حسابك في سوقنا. الرابط صالح لمدة ساعة ويعمل مرة واحدة فقط.'],
      button: { label: 'الدخول إلى سوقنا', url: '{{ .ConfirmationURL }}' },
      note: 'إذا لم تطلب الدخول، تجاهل هذه الرسالة ولا تشارك الرابط مع أحد.',
      noteTone: 'warn',
    },
  },
  invite: {
    subject: 'تمت دعوتك للانضمام إلى سوقنا',
    spec: {
      preheader: 'اضغط على الزر لتعيين كلمة المرور والدخول.',
      title: 'تمت دعوتك للانضمام إلى سوقنا',
      paragraphs: [
        'تم إنشاء حساب لك في سوقنا. اضغط على الزر لتعيين كلمة مرورك والدخول.',
        'بعدها يمكنك الدخول في أي وقت من souqnaps.com.',
      ],
      button: { label: 'تعيين كلمة المرور والدخول', url: '{{ .ConfirmationURL }}' },
      note: 'إذا لم تكن تتوقع هذه الدعوة، تجاهل هذه الرسالة.',
    },
  },
  email_change: {
    subject: 'تأكيد بريدك الإلكتروني الجديد - سوقنا',
    spec: {
      preheader: 'اضغط على الزر لتأكيد تغيير بريدك الإلكتروني.',
      title: 'تأكيد البريد الإلكتروني الجديد',
      paragraphs: ['طلبت تغيير بريد حسابك إلى {{ .NewEmail }}. اضغط على الزر لتأكيد التغيير.'],
      button: { label: 'تأكيد البريد الجديد', url: '{{ .ConfirmationURL }}' },
      note: 'إذا لم تطلب هذا التغيير، تجاهل هذه الرسالة وغيّر كلمة مرورك للاحتياط.',
      noteTone: 'warn',
    },
  },
  reauthentication: {
    subject: 'رمز التحقق: {{ .Token }}',
    spec: {
      preheader: 'رمز التحقق الخاص بك من سوقنا.',
      title: 'رمز التحقق',
      paragraphs: ['استخدم هذا الرمز لتأكيد هويتك. هو صالح لمدة ساعة واحدة.'],
      code: '{{ .Token }}',
      note: 'لا تشارك هذا الرمز مع أي شخص. إذا لم تطلبه، تجاهل هذه الرسالة.',
      noteTone: 'warn',
    },
  },
  password_changed_notification: {
    subject: 'تم تغيير كلمة مرور حسابك - سوقنا',
    spec: {
      preheader: 'تم تغيير كلمة مرور حسابك للتو.',
      title: 'تم تغيير كلمة المرور',
      paragraphs: ['تم تغيير كلمة مرور حسابك {{ .Email }} للتو.'],
      note: NOT_YOU,
      noteTone: 'warn',
    },
  },
  email_changed_notification: {
    subject: 'تم تغيير بريد حسابك - سوقنا',
    spec: {
      preheader: 'تم تغيير البريد الإلكتروني لحسابك.',
      title: 'تم تغيير البريد الإلكتروني',
      paragraphs: ['تم تغيير بريد حسابك من {{ .OldEmail }} إلى {{ .Email }}.'],
      note: NOT_YOU,
      noteTone: 'warn',
    },
  },
  phone_changed_notification: {
    subject: 'تم تغيير رقم هاتف حسابك - سوقنا',
    spec: {
      preheader: 'تم تغيير رقم الهاتف لحسابك.',
      title: 'تم تغيير رقم الهاتف',
      paragraphs: ['تم تغيير رقم هاتف حسابك من {{ .OldPhone }} إلى {{ .Phone }}.'],
      note: NOT_YOU,
      noteTone: 'warn',
    },
  },
  mfa_factor_enrolled_notification: {
    subject: 'تمت إضافة طريقة تحقق جديدة - سوقنا',
    spec: {
      preheader: 'تمت إضافة طريقة تحقق إلى حسابك.',
      title: 'تمت إضافة طريقة تحقق',
      paragraphs: ['تمت إضافة طريقة التحقق ({{ .FactorType }}) إلى حسابك.'],
      note: NOT_YOU,
      noteTone: 'warn',
    },
  },
  mfa_factor_unenrolled_notification: {
    subject: 'تمت إزالة طريقة تحقق - سوقنا',
    spec: {
      preheader: 'تمت إزالة طريقة تحقق من حسابك.',
      title: 'تمت إزالة طريقة تحقق',
      paragraphs: ['تمت إزالة طريقة التحقق ({{ .FactorType }}) من حسابك.'],
      note: NOT_YOU,
      noteTone: 'warn',
    },
  },
  identity_linked_notification: {
    subject: 'تم ربط طريقة دخول جديدة - سوقنا',
    spec: {
      preheader: 'تم ربط حساب جديد بطريقة الدخول.',
      title: 'تم ربط طريقة دخول جديدة',
      paragraphs: ['تم ربط حسابك على {{ .Provider }} كطريقة دخول جديدة للبريد {{ .Email }}.'],
      note: NOT_YOU,
      noteTone: 'warn',
    },
  },
  identity_unlinked_notification: {
    subject: 'تمت إزالة طريقة دخول - سوقنا',
    spec: {
      preheader: 'تمت إزالة طريقة دخول من حسابك.',
      title: 'تمت إزالة طريقة دخول',
      paragraphs: ['تمت إزالة حسابك على {{ .Provider }} كطريقة دخول للبريد {{ .Email }}.'],
      note: NOT_YOU,
      noteTone: 'warn',
    },
  },
};

const subjects = {};
for (const [name, t] of Object.entries(templates)) {
  const { html } = renderEmail(t.spec);
  writeFileSync(new URL(`${name}.html`, out), html);
  subjects[name] = t.subject;
}
writeFileSync(new URL('subjects.json', out), JSON.stringify(subjects, null, 2) + '\n');
console.log(`built ${Object.keys(templates).length} templates`);
