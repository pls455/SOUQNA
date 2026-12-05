import { Button, ImageWithFallback, StatusBadge } from '../../ui/DesignSystemKit';
import type { AdminCtx } from '../useAdminState';

export function renderAdminProducts(ctx: AdminCtx) {
  const {
    products,
    storeMap,
    updateProduct,
  } = ctx;
  

        return (
          <div className="space-y-4">
            <h1 className="text-xl font-extrabold text-[#252A28]">إدارة المنتجات على المنصة</h1>
            <div className="bg-white border border-[#E4E7E2] rounded-2xl overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-[#F6F4EE] border-b border-[#E4E7E2] text-[#78827D]">
                  <tr>
                    <th className="py-3 px-4">المنتج</th>
                    <th className="py-3 px-4">المتجر</th>
                    <th className="py-3 px-4">السعر</th>
                    <th className="py-3 px-4">الحالة</th>
                    <th className="py-3 px-4">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7E2]">
                  {products.map((p) => {
                    const st = storeMap.get(p.storeId);
                    return (
                      <tr key={p.id}>
                        <td className="py-3 px-4 flex items-center gap-2.5">
                          <ImageWithFallback
                            src={p.images[0]}
                            alt={p.name}
                            className="w-10 h-10 rounded-lg object-cover border border-[#E4E7E2]"
                          />
                          <span className="font-bold text-[#252A28]">{p.name}</span>
                        </td>
                        <td className="py-3 px-4">{st?.name}</td>
                        <td className="py-3 px-4 font-bold tabular-nums">{p.price} ₪</td>
                        <td className="py-3 px-4">
                          <StatusBadge
                            tone={p.archived ? 'neutral' : 'success'}
                            label={p.archived ? 'مؤرشف' : 'معروض'}
                          />
                        </td>
                        <td className="py-3 px-4">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => updateProduct(p.id, { archived: !p.archived })}
                          >
                            {p.archived ? 'إعادة نشر' : 'أرشفة إدارية'}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );

}
