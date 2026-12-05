import type { BuyerCtx } from '../useBuyerState';

export function renderCartNotices(ctx: BuyerCtx) {
  const {
    cartNotices,
    dismissCartNotices,
  } = ctx;
  
    return (cartNotices.length === 0 ? null : (
      <div role="status" className="rounded-xl border border-[#E8C97A] bg-[#FFF8E6] p-3 space-y-1">
        <p className="text-xs font-bold text-[#7A5A00]">تم تحديث سلتك حسب الأسعار والكميات الحالية:</p>
        <ul className="list-disc pr-4 space-y-0.5">
          {cartNotices.map((n) => (
            <li key={n} className="text-xs text-[#7A5A00]">{n}</li>
          ))}
        </ul>
        <button type="button" onClick={dismissCartNotices} className="text-xs font-bold text-[#7A5A00] underline">
          تم
        </button>
      </div>
    ));
  
}
