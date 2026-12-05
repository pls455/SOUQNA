import { StatusBadge } from '../../ui/DesignSystemKit';
import type { AdminCtx } from '../useAdminState';

export function renderAdminAuditLog(ctx: AdminCtx) {
  const {
    auditLogs,
  } = ctx;
  

        return (
          <div className="space-y-4">
            <h1 className="text-xl font-extrabold text-[#252A28]">سجل العمليات الإدارية (Audit Log)</h1>
            <div className="bg-white border border-[#E4E7E2] rounded-2xl divide-y divide-[#E4E7E2]">
              {auditLogs.length === 0 && (
                <p className="p-6 text-center text-xs text-[#78827D]">لا توجد عمليات مسجلة بعد.</p>
              )}
              {auditLogs.map((log) => (
                <div key={log.id} className="p-4 flex items-start justify-between gap-4 text-xs">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <StatusBadge
                        tone={
                          log.severity === 'danger'
                            ? 'danger'
                            : log.severity === 'warning'
                            ? 'warning'
                            : 'info'
                        }
                        label={log.action}
                      />
                      <span className="font-bold text-[#252A28]">{log.target}</span>
                    </div>
                    <p className="text-[#78827D]">
                      {log.details} — بواسطة: {log.actor}
                    </p>
                  </div>
                  <span className="text-[11px] text-[#78827D] tabular-nums shrink-0">
                    {log.timestamp}
                  </span>
                </div>
              ))}
            </div>
          </div>
        );

}
