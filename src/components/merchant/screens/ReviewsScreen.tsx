import { formatRating } from '../../../utils/marketplace';
import { EmptyState } from '../../ui/DesignSystemKit';
import type { MerchantCtx } from '../useMerchantState';
import { ReviewReplyForm } from '../MerchantParts';

export function renderReviews(ctx: MerchantCtx) {
  const {
    storeProducts,
    replyToReview,
  } = ctx;
  
    const reviewed = storeProducts
      .filter((p) => p.reviews.length > 0)
      .sort((a, b) => b.reviewCount - a.reviewCount);
    const total = reviewed.reduce((sum, p) => sum + p.reviews.length, 0);
    return (
      <div className="p-4 pb-24 space-y-4 max-w-3xl mx-auto w-full">
        <h1 className="text-base font-extrabold text-[#252A28]">مراجعات منتجاتك ({total})</h1>
        {total === 0 ? (
          <EmptyState
            title="لا توجد مراجعات بعد"
            description="عندما يقيّم المشترون منتجاتك بعد اكتمال طلباتهم ستظهر مراجعاتهم هنا ويمكنك الرد عليها."
          />
        ) : (
          reviewed.map((p) => (
            <section key={p.id} className="bg-white border border-[#E4E7E2] rounded-2xl p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#252A28]">{p.name}</h2>
                <span className="text-xs text-[#D5A64A] tabular-nums">
                  ★ {formatRating(p.rating, p.reviewCount)} ({p.reviewCount})
                </span>
              </div>
              <div className="space-y-3 divide-y divide-[#E4E7E2]">
                {p.reviews.map((rev) => (
                  <div key={rev.id} className="pt-3 first:pt-0 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#252A28]">{rev.author}</span>
                      <span className="text-[#D5A64A] tabular-nums">★ {rev.rating}</span>
                    </div>
                    <p className="text-xs text-[#78827D]">{rev.comment}</p>
                    {(rev.images ?? []).length > 0 && (
                      <div className="flex gap-1.5 flex-wrap">
                        {(rev.images ?? []).map((img) => (
                          <img
                            key={img}
                            src={img}
                            alt="صورة من المراجعة"
                            className="w-14 h-14 rounded-lg object-cover border border-[#E4E7E2]"
                            loading="lazy"
                          />
                        ))}
                      </div>
                    )}
                    <ReviewReplyForm
                      initial={rev.merchantReply ?? ''}
                      onSave={(text) => void replyToReview(p.id, rev.id, text)}
                    />
                  </div>
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    );
  
}
