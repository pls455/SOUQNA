import { Archive, BadgeCheck, Ban } from 'lucide-react';
import { paginate, PLAN_LIMITS, totalPages } from '../../../utils/marketplace';
import { Button, Pagination, SearchInputBar, StatusBadge, VerifiedBadge } from '../../ui/DesignSystemKit';
import { StoreDetail } from '../StoreDetail';
import type { AdminCtx } from '../useAdminState';

export function renderAdminStores(ctx: AdminCtx) {
  const {
    detailStoreId,
    stores,
    plans,
    products,
    orders,
    reports,
    problemReports,
    complaints,
    payments,
    auditLogs,
    setDetailStoreId,
    toggleStoreVerification,
    setStoreActionReason,
    setStoreActionModal,
    updateStoreStatus,
    updateProduct,
    setAdminScreen,
    adminGrantStorePlan,
    storeFilter,
    storeSearch,
    setStoreSearch,
    setStoreFilter,
    setStorePage,
    storePage,
    STORES_PAGE_SIZE,
  } = ctx;
  
        const detailStore = detailStoreId ? stores.find((x) => x.id === detailStoreId) : undefined;
        if (detailStore) {
          return (
            <StoreDetail
              store={detailStore}
              plans={plans}
              products={products}
              orders={orders}
              reports={reports}
              problemReports={problemReports}
              complaints={complaints}
              payments={payments}
              auditLogs={auditLogs}
              onBack={() => setDetailStoreId(null)}
              onToggleVerified={() => toggleStoreVerification(detailStore.id)}
              onSuspend={() => {
                setStoreActionReason('');
                setStoreActionModal({ store: detailStore, nextStatus: 'suspended' });
              }}
              onArchive={() => {
                setStoreActionReason('');
                setStoreActionModal({ store: detailStore, nextStatus: 'archived' });
              }}
              onReactivate={() => updateStoreStatus(detailStore.id, 'approved', 'إعادة تفعيل المتجر من الإدارة')}
              onToggleProductHidden={(p) => updateProduct(p.id, { archived: !p.archived })}
              onOpenReports={() => setAdminScreen('reports')}
              onGrantPlan={(plan, months) => adminGrantStorePlan(detailStore.id, plan, months)}
            />
          );
        }
        const filteredStores = stores.filter((s) => {
          if (storeFilter === 'verified' && !s.verified) return false;
          if (storeFilter === 'unverified' && s.verified) return false;
          if (storeFilter === 'suspended' && s.status !== 'suspended') return false;
          if (
            storeSearch.trim() &&
            !s.name.toLowerCase().includes(storeSearch.trim().toLowerCase()) &&
            !s.username.toLowerCase().includes(storeSearch.trim().toLowerCase())
          ) {
            return false;
          }
          return true;
        });

        return (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h1 className="text-xl font-extrabold text-[#252A28]">إدارة المتاجر المعتمدة والموقوفة</h1>
                <p className="text-xs text-[#78827D]">
                  التمييز الواضح بين المتجر الموثق وغير الموثق، مع تأكيد صريح قبل الإيقاف أو الأرشفة.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="w-full sm:w-72">
                <SearchInputBar
                  value={storeSearch}
                  onChange={setStoreSearch}
                  placeholder="بحث باسم المتجر أو Username..."
                />
              </div>
              <div className="flex gap-1.5 flex-wrap">
                {[
                  { id: 'all', label: `الكل (${stores.length})` },
                  { id: 'verified', label: 'الموثقة فقط' },
                  { id: 'unverified', label: 'غير الموثقة' },
                  { id: 'suspended', label: 'الموقوفة' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setStoreFilter(f.id as typeof storeFilter);
                      setStorePage(1);
                    }}
                    className={`px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                      storeFilter === f.id
                        ? 'bg-[#153D35] text-white border-[#153D35]'
                        : 'bg-white text-[#252A28] border-[#E4E7E2]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-white border border-[#E4E7E2] rounded-2xl overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-[#F6F4EE] border-b border-[#E4E7E2] text-[#78827D]">
                  <tr>
                    <th className="py-3 px-4 font-bold">المتجر</th>
                    <th className="py-3 px-4 font-bold">التوثيق</th>
                    <th className="py-3 px-4 font-bold">حالة التشغيل</th>
                    <th className="py-3 px-4 font-bold">المنطقة والباقة</th>
                    <th className="py-3 px-4 font-bold">إجراءات إدارية</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7E2]">
                  {paginate(filteredStores, storePage, STORES_PAGE_SIZE).map((st) => (
                    <tr key={st.id}>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => setDetailStoreId(st.id)}
                          className="font-bold text-[#153D35] underline-offset-2 hover:underline cursor-pointer text-right"
                        >
                          {st.name}
                        </button>
                        <div className="text-[11px] text-[#78827D]" dir="ltr">
                          @{st.username}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <VerifiedBadge verified={st.verified} />
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge
                          tone={
                            st.status === 'approved'
                              ? 'success'
                              : st.status === 'suspended'
                              ? 'danger'
                              : st.status === 'pending'
                              ? 'warning'
                              : 'neutral'
                          }
                          label={
                            st.status === 'approved'
                              ? 'معتمد ونشط'
                              : st.status === 'suspended'
                              ? 'موقوف مؤقتاً'
                              : st.status === 'pending'
                              ? 'قيد المراجعة'
                              : 'مؤرشف'
                          }
                        />
                      </td>
                      <td className="py-3 px-4">
                        <div>{st.region}</div>
                        <div className="text-[11px] text-[#78827D]">{PLAN_LIMITS[st.plan].label}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1.5">
                          <Button size="sm" variant="primary" onClick={() => setDetailStoreId(st.id)}>
                            التفاصيل
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => toggleStoreVerification(st.id)}
                          >
                            <BadgeCheck className="w-3.5 h-3.5" />
                            {st.verified ? 'إلغاء التوثيق' : 'منح التوثيق'}
                          </Button>
                          {st.status === 'approved' ? (
                            <>
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() => {
                                  setStoreActionReason('');
                                  setStoreActionModal({ store: st, nextStatus: 'suspended' });
                                }}
                              >
                                <Ban className="w-3.5 h-3.5" />
                                إيقاف
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setStoreActionReason('');
                                  setStoreActionModal({ store: st, nextStatus: 'archived' });
                                }}
                              >
                                <Archive className="w-3.5 h-3.5" />
                                أرشفة
                              </Button>
                            </>
                          ) : st.status === 'pending' ? (
                            <span className="text-[11px] text-[#7a5812]">يُعتمد من «طلبات المتاجر»</span>
                          ) : (
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() =>
                                updateStoreStatus(st.id, 'approved', 'إعادة تفعيل المتجر من الإدارة')
                              }
                            >
                              إعادة تفعيل
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="px-4 pb-3">
                <Pagination
                  page={Math.min(storePage, totalPages(filteredStores.length, STORES_PAGE_SIZE))}
                  totalPages={totalPages(filteredStores.length, STORES_PAGE_SIZE)}
                  onChange={setStorePage}
                />
              </div>
            </div>
          </div>
        );
      
}
