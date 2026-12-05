import { PROBLEM_REPORT_STATUS_LABELS, PROBLEM_TYPE_OPTIONS } from '../../../utils/marketplace';
import { Button, StatusBadge } from '../../ui/DesignSystemKit';
import type { AdminCtx } from '../useAdminState';

export function renderAdminReports(ctx: AdminCtx) {
  const {
    reports,
    resolveReport,
    setProblemStatusFilter,
    problemStatusFilter,
    problemReports,
    stores,
    resolveProblemReport,
    problemNotes,
    setProblemNotes,
    problemReplies,
    setProblemReplies,
    replyProblemReport,
  } = ctx;
  

        return (
          <div className="space-y-4">
            <h1 className="text-xl font-extrabold text-[#252A28]">مراجعة المنتجات والبلاغات</h1>
            <div className="space-y-3">
              {reports.length === 0 && (
                <p className="bg-white border border-[#E4E7E2] rounded-2xl p-6 text-center text-xs text-[#78827D]">
                  لا توجد بلاغات حالياً.
                </p>
              )}
              {reports.map((rep) => (
                <div
                  key={rep.id}
                  className="bg-white border border-[#E4E7E2] rounded-2xl p-4 flex items-center justify-between gap-4 flex-wrap"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-[#252A28]">{rep.targetName}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-[#F6F4EE] border border-[#E4E7E2] text-[#78827D]">
                        {rep.targetType === 'review' ? 'مراجعة' : rep.targetType === 'store' ? 'متجر' : 'منتج'}
                      </span>
                      <StatusBadge
                        tone={
                          rep.status === 'open'
                            ? 'danger'
                            : rep.status === 'resolved'
                            ? 'success'
                            : 'neutral'
                        }
                        label={
                          rep.status === 'open'
                            ? 'مفتوح'
                            : rep.status === 'resolved'
                            ? 'تمت المعالجة'
                            : 'محفوظ'
                        }
                      />
                    </div>
                    <p className="text-xs text-[#78827D]">
                      سبب البلاغ: {rep.reason} · المبلّغ: {rep.reporterLabel} ({rep.createdAt})
                    </p>
                  </div>
                  {rep.status === 'open' && (
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => resolveReport(rep.id, 'resolved')}
                      >
                        اتخاذ إجراء وحل البلاغ
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => resolveReport(rep.id, 'dismissed')}
                      >
                        حفظ البلاغ
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Problem reports from buyers and merchants */}
            <div className="space-y-3 pt-4 border-t border-[#E4E7E2]">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="text-sm font-bold text-[#153D35]">بلاغات المشاكل (المشترون والتجار)</h2>
                <div className="flex gap-1.5">
                  {(['all', 'new', 'in_progress', 'answered', 'resolved'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setProblemStatusFilter(f)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                        problemStatusFilter === f
                          ? 'bg-[#153D35] text-white'
                          : 'bg-white border border-[#E4E7E2] text-[#252A28]'
                      }`}
                    >
                      {f === 'all' ? 'الكل' : PROBLEM_REPORT_STATUS_LABELS[f]}
                    </button>
                  ))}
                </div>
              </div>
              {problemReports.filter((r) => problemStatusFilter === 'all' || r.status === problemStatusFilter)
                .length === 0 && (
                <p className="bg-white border border-[#E4E7E2] rounded-2xl p-6 text-center text-xs text-[#78827D]">
                  لا توجد بلاغات مشاكل هنا.
                </p>
              )}
              {problemReports
                .filter((r) => problemStatusFilter === 'all' || r.status === problemStatusFilter)
                .map((rep) => {
                  const typeLabel =
                    PROBLEM_TYPE_OPTIONS.find((t) => t.id === rep.problemType)?.label || rep.problemType;
                  const storeName = rep.storeId
                    ? stores.find((s) => s.id === rep.storeId)?.name || ''
                    : '';
                  return (
                    <div key={rep.id} className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-[#252A28]">{typeLabel}</span>
                          <StatusBadge
                            tone={rep.source === 'merchant' ? 'info' : 'neutral'}
                            label={rep.source === 'merchant' ? `تاجر${storeName ? `: ${storeName}` : ''}` : 'مشتري'}
                          />
                          <StatusBadge
                            tone={
                              rep.status === 'new' ? 'danger' : rep.status === 'resolved' ? 'success' : 'warning'
                            }
                            label={PROBLEM_REPORT_STATUS_LABELS[rep.status]}
                          />
                        </div>
                        <span className="text-[11px] text-[#78827D]">{rep.createdAt}</span>
                      </div>
                      <p className="text-xs text-[#252A28] whitespace-pre-wrap">{rep.details}</p>
                      <p className="text-[11px] text-[#78827D]" dir="ltr">
                        {rep.email}
                        {rep.reporterName ? ` · ${rep.reporterName}` : ''}
                      </p>
                      <div className="flex gap-2 flex-wrap pt-1">
                        {rep.status !== 'in_progress' && rep.status !== 'resolved' && (
                          <Button size="sm" variant="outline" onClick={() => resolveProblemReport(rep.id, 'in_progress')}>
                            قيد المعالجة
                          </Button>
                        )}
                        {rep.status !== 'resolved' && (
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => resolveProblemReport(rep.id, 'resolved', problemNotes[rep.id])}
                          >
                            تم الحل
                          </Button>
                        )}
                      </div>
                      <div className="flex gap-2 items-start">
                        <textarea
                          rows={1}
                          value={problemNotes[rep.id] ?? rep.adminNote}
                          onChange={(e) =>
                            setProblemNotes((prev) => ({ ...prev, [rep.id]: e.target.value }))
                          }
                          placeholder="ملاحظة إدارية (اختياري)..."
                          className="flex-1 px-3 py-1.5 rounded-xl bg-white border border-[#E4E7E2] text-xs text-[#252A28] placeholder:text-[#78827D] focus:outline-none focus:ring-2 focus:ring-[#153D35]/20"
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => resolveProblemReport(rep.id, rep.status, problemNotes[rep.id] ?? rep.adminNote)}
                        >
                          حفظ الملاحظة
                        </Button>
                      </div>
                      {rep.replyText && (
                        <div className="bg-[#F6F7F5] rounded-xl p-3 space-y-1">
                          <p className="text-[11px] font-bold text-[#153D35]">
                            الرد المسجل{rep.repliedAt ? ` (${rep.repliedAt})` : ''} — يُرسل من بريد SOUQNA:
                          </p>
                          <p className="text-xs text-[#252A28] whitespace-pre-wrap">{rep.replyText}</p>
                        </div>
                      )}
                      <div className="flex gap-2 items-start">
                        <textarea
                          rows={2}
                          value={problemReplies[rep.id] ?? ''}
                          onChange={(e) =>
                            setProblemReplies((prev) => ({ ...prev, [rep.id]: e.target.value }))
                          }
                          placeholder="نص الرد الذي أرسلته من بريد SOUQNA (للسجل)..."
                          maxLength={4000}
                          className="flex-1 px-3 py-1.5 rounded-xl bg-white border border-[#E4E7E2] text-xs text-[#252A28] placeholder:text-[#78827D] focus:outline-none focus:ring-2 focus:ring-[#153D35]/20"
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            const text = (problemReplies[rep.id] ?? '').trim();
                            if (text.length >= 2) replyProblemReport(rep.id, text);
                          }}
                        >
                          تسجيل الرد
                        </Button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        );

}
