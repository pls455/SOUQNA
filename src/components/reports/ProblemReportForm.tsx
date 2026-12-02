import React, { useState } from 'react';
import { CheckCircle2, Flag } from 'lucide-react';
import { submitProblemReportToSupabase } from '../../services/supabaseRepository';
import { PROBLEM_TYPE_OPTIONS } from '../../utils/marketplace';
import type { ProblemTypeKey } from '../../types/marketplace';
import { Button, SelectInput, TextInput } from '../ui/DesignSystemKit';

/**
 * "Report a problem" form shared by the buyer and merchant portals.
 * Guests can submit (anonymous allowed): email + details are required,
 * name is optional. The server re-validates everything and rate-limits.
 */
export function ProblemReportForm({
  source,
  defaultEmail = '',
  storeId = null,
  storeName,
}: {
  source: 'buyer' | 'merchant';
  defaultEmail?: string;
  storeId?: string | null;
  storeName?: string;
}) {
  const [problemType, setProblemType] = useState<ProblemTypeKey>('order');
  const [email, setEmail] = useState(defaultEmail);
  const [details, setDetails] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!email.trim() || !details.trim()) {
      setError('البريد الإلكتروني وتفاصيل المشكلة مطلوبان.');
      return;
    }
    setBusy(true);
    setError(null);
    const result = await submitProblemReportToSupabase({
      problemType,
      email: email.trim(),
      details: details.trim(),
      reporterName: name.trim() || undefined,
      source,
      storeId,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error || 'تعذر إرسال البلاغ. جرّب لاحقاً.');
      return;
    }
    setDone(true);
  };

  if (done) {
    return (
      <div className="bg-white border border-[#E4E7E2] rounded-2xl p-6 flex flex-col items-center gap-3 text-center">
        <CheckCircle2 className="w-10 h-10 text-[#2F7D58]" />
        <h2 className="text-sm font-extrabold text-[#153D35]">تم استلام بلاغك</h2>
        <p className="text-xs text-[#78827D]">
          وصل بلاغك إلى فريق الإدارة وسيتواصلون معك على بريدك عند الحاجة.
        </p>
        <Button variant="outline" size="sm" onClick={() => { setDone(false); setDetails(''); }}>
          إرسال بلاغ آخر
        </Button>
      </div>
    );
  }

  return (
    <form
      onSubmit={submit}
      className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3"
    >
      <div className="flex items-center gap-2">
        <Flag className="w-4 h-4 text-[#153D35]" />
        <h2 className="text-sm font-extrabold text-[#252A28]">الإبلاغ عن مشكلة</h2>
      </div>
      {source === 'merchant' && storeName && (
        <p className="text-[11px] text-[#78827D]">
          سيُرفق البلاغ تلقائياً بمتجرك: <span className="font-bold text-[#252A28]">{storeName}</span>
        </p>
      )}
      <SelectInput
        label="نوع المشكلة"
        value={problemType}
        onChange={(e) => setProblemType(e.target.value as ProblemTypeKey)}
      >
        {PROBLEM_TYPE_OPTIONS.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
          </option>
        ))}
      </SelectInput>
      <TextInput
        label="البريد الإلكتروني"
        required
        type="email"
        dir="ltr"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="name@example.com"
        hint="ليتمكن فريق الإدارة من الرد عليك."
      />
      <div className="space-y-1.5 w-full">
        <label htmlFor="problem-details" className="block text-xs font-semibold text-[#252A28]">
          تفاصيل المشكلة
        </label>
        <textarea
          id="problem-details"
          required
          rows={4}
          maxLength={4000}
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          placeholder="اشرح المشكلة: ماذا حدث، ومتى، وأي أرقام طلبات متعلقة..."
          className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#E4E7E2] text-sm text-[#252A28] placeholder:text-[#78827D] focus:outline-none focus:ring-2 focus:ring-[#153D35]/20 focus:border-[#153D35] transition-colors"
        />
      </div>
      <TextInput
        label="الاسم (اختياري)"
        value={name}
        maxLength={120}
        onChange={(e) => setName(e.target.value)}
        placeholder="اسمك"
      />
      {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
      <Button type="submit" variant="primary" disabled={busy} className="w-full">
        {busy ? 'جارٍ الإرسال...' : 'إرسال البلاغ للإدارة'}
      </Button>
    </form>
  );
}
