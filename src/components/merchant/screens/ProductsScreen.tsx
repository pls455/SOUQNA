import { Archive, Copy, Plus, Trash2 } from 'lucide-react';
import { Product } from '../../../types/marketplace';
import { displayStock, isLowStock } from '../../../utils/marketplace';
import { Button, EmptyState, ImageWithFallback, ModalDialog, SearchInputBar, StatusBadge } from '../../ui/DesignSystemKit';
import type { MerchantCtx } from '../useMerchantState';

export function renderProducts(ctx: MerchantCtx) {
  const {
    currentStore,
    activeProductCount,
    planLimits,
    storeProducts,
    prodFilter,
    prodQuery,
    setEditingProductId,
    setProdForm,
    setProductModalOpen,
    emptyProdForm,
    setBulkEditMode,
    bulkEditMode,
    setBulkAddOpen,
    setCsvOpen,
    setProdQuery,
    setProdFilter,
    bulkEdits,
    setBulkEdits,
    updateProduct,
    duplicateProduct,
    setConfirmDeleteProd,
    confirmDeleteProd,
    deleteProduct,
    bulkAddOpen,
    bulkRows,
    addProduct,
    categories,
    setBulkRows,
    csvOpen,
    csvText,
    showToast,
    setCsvText,
  } = ctx;
  
    if (!currentStore) return null;
    const canAdd = activeProductCount < planLimits.maxProducts;
    const remaining = Math.max(0, planLimits.maxProducts - activeProductCount);
    const filtered = storeProducts.filter((p) => {
      if (prodFilter === 'active' && p.archived) return false;
      if (prodFilter === 'archived' && !p.archived) return false;
      if (prodQuery.trim() && !p.name.toLowerCase().includes(prodQuery.trim().toLowerCase())) {
        return false;
      }
      return true;
    });

    const openEditModal = (p: Product) => {
      setEditingProductId(p.id);
      setProdForm({
        name: p.name,
        categoryId: p.categoryId,
        price: String(p.price),
        compareAtPrice: p.compareAtPrice ? String(p.compareAtPrice) : '',
        stock: String(p.stock),
        sizes: p.sizes.join(', '),
        colors: p.colors.join(', '),
        description: p.description,
        images: [...p.images],
        imageUrl: '',
        variants: p.variants.map((v) => ({ ...v })),
        colorImages: Object.fromEntries(
          Object.entries(p.colorImages ?? {}).map(([c, imgs]) => [c, [...imgs]])
        ),
        lowStockThreshold: p.lowStockThreshold != null ? String(p.lowStockThreshold) : '',
        salePrice: p.salePrice != null ? String(p.salePrice) : '',
        saleStartsAt: p.saleStartsAt ?? '',
        saleEndsAt: p.saleEndsAt ?? '',
      });
      setProductModalOpen(true);
    };

    return (
      <div className="p-4 space-y-4 pb-24">
        <div className="space-y-2.5">
          <div>
            <h1 className="text-base font-extrabold text-[#252A28]">إدارة المنتجات</h1>
            <p className="text-[11px] text-[#78827D] tabular-nums">
              المستخدم: {activeProductCount} · المتبقي:{' '}
              {currentStore.plan === 'business' ? 'غير محدود' : remaining}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button
              variant="primary"
              size="sm"
              className="flex-1 min-w-[140px]"
              disabled={!canAdd}
              onClick={() => {
                setEditingProductId(null);
                setProdForm(emptyProdForm);
                setProductModalOpen(true);
              }}
            >
              <Plus className="w-4 h-4" />
              منتج جديد
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setBulkEditMode((v) => !v)}
            >
              {bulkEditMode ? 'إنهاء التعديل الجماعي' : 'تعديل جماعي'}
            </Button>
            <Button variant="outline" size="sm" disabled={!canAdd} onClick={() => setBulkAddOpen(true)}>
              إضافة دفعة
            </Button>
            <Button variant="outline" size="sm" disabled={!canAdd} onClick={() => setCsvOpen(true)}>
              استيراد CSV
            </Button>
          </div>
        </div>

        <SearchInputBar value={prodQuery} onChange={setProdQuery} placeholder="ابحث في منتجاتك..." />

        <div className="flex gap-1.5">
          {[
            { id: 'all', label: `الكل (${storeProducts.length})` },
            { id: 'active', label: 'النشطة' },
            { id: 'archived', label: 'المؤرشفة' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setProdFilter(f.id as typeof prodFilter)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                prodFilter === f.id
                  ? 'bg-[#153D35] text-white border-[#153D35]'
                  : 'bg-white text-[#252A28] border-[#E4E7E2]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            title="لا توجد منتجات مطابقة"
            description="أضف منتجك الأول أو غيّر معايير التصفية."
            actionLabel="إضافة منتج"
            onAction={() => setProductModalOpen(true)}
          />
        ) : (
          <div className="space-y-3">
            {filtered.map((p) => (
              <div
                key={p.id}
                className="bg-white border border-[#E4E7E2] rounded-2xl p-3.5 space-y-3"
              >
                <div className="flex gap-3">
                  <ImageWithFallback
                    src={p.images[0]}
                    alt={p.name}
                    className="w-16 h-16 rounded-xl object-cover shrink-0 border border-[#E4E7E2]"
                  />
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-xs font-bold text-[#252A28] line-clamp-2">{p.name}</h3>
                      <StatusBadge
                        tone={
                          p.archived || p.pausedByPlan
                            ? 'neutral'
                            : displayStock(p) <= 0
                              ? 'danger'
                              : isLowStock(p)
                                ? 'warning'
                                : 'success'
                        }
                        label={
                          p.archived
                            ? 'مؤرشف'
                            : p.pausedByPlan
                              ? 'مخفي (حد الباقة)'
                              : displayStock(p) <= 0
                                ? 'نفد'
                                : isLowStock(p)
                                  ? `مخزون منخفض (${displayStock(p)})`
                                  : `مخزون ${displayStock(p)}`
                        }
                      />
                    </div>
                    <div className="flex items-center gap-2 text-xs tabular-nums">
                      <span className="font-extrabold text-[#153D35]">{p.price} ₪</span>
                      <span className="text-[#78827D]">· {p.views} مشاهدة</span>
                    </div>
                  </div>
                </div>

                {bulkEditMode && (
                  <div className="flex items-end gap-1.5 pt-2 border-t border-[#E4E7E2]">
                    <div className="flex-1">
                      <label className="text-[10px] font-bold text-[#78827D]">السعر</label>
                      <input
                        className="w-full h-8 rounded-lg border border-[#E4E7E2] px-2 text-xs tabular-nums"
                        type="number"
                        value={bulkEdits[p.id]?.price ?? String(p.price)}
                        onChange={(e) =>
                          setBulkEdits((prev) => ({
                            ...prev,
                            [p.id]: {
                              price: e.target.value,
                              stock: prev[p.id]?.stock ?? String(displayStock(p)),
                            },
                          }))
                        }
                      />
                    </div>
                    <div className="flex-1">
                      <label className="text-[10px] font-bold text-[#78827D]">
                        {p.variants.length > 0 ? 'المخزون (للمنتج، المتغيرات من شاشة التعديل)' : 'المخزون'}
                      </label>
                      <input
                        className="w-full h-8 rounded-lg border border-[#E4E7E2] px-2 text-xs tabular-nums"
                        type="number"
                        value={bulkEdits[p.id]?.stock ?? String(displayStock(p))}
                        onChange={(e) =>
                          setBulkEdits((prev) => ({
                            ...prev,
                            [p.id]: {
                              price: prev[p.id]?.price ?? String(p.price),
                              stock: e.target.value,
                            },
                          }))
                        }
                      />
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        const edit = bulkEdits[p.id];
                        if (!edit) return;
                        const nextStock = Number(edit.stock) || 0;
                        updateProduct(p.id, {
                          price: Number(edit.price) || p.price,
                          ...(p.variants.length === 0
                            ? { stock: nextStock, available: nextStock > 0 }
                            : {}),
                        });
                        setBulkEdits((prev) => {
                          const { [p.id]: _, ...rest } = prev;
                          return rest;
                        });
                      }}
                    >
                      حفظ
                    </Button>
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#E4E7E2]">
                  <Button variant="outline" size="sm" onClick={() => openEditModal(p)}>
                    تعديل
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => duplicateProduct(p.id)}>
                    <Copy className="w-3.5 h-3.5" />
                    نسخ
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => updateProduct(p.id, { archived: !p.archived })}
                  >
                    <Archive className="w-3.5 h-3.5" />
                    {p.archived ? 'إظهار' : 'أرشفة'}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-[#B54747]"
                    onClick={() => setConfirmDeleteProd(p)}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    حذف
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        <ModalDialog
          open={Boolean(confirmDeleteProd)}
          title="تأكيد حذف المنتج"
          onClose={() => setConfirmDeleteProd(null)}
          footer={
            <>
              <Button variant="ghost" size="sm" onClick={() => setConfirmDeleteProd(null)}>
                تراجع
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => {
                  if (confirmDeleteProd) deleteProduct(confirmDeleteProd.id);
                  setConfirmDeleteProd(null);
                }}
              >
                حذف نهائي
              </Button>
            </>
          }
        >
          <p className="text-xs text-[#252A28]">
            هل أنت متأكد من حذف المنتج "{confirmDeleteProd?.name}"؟ يمكنك استخدام الأرشفة بدلاً من الحذف للحفاظ على سجل الطلبات.
          </p>
        </ModalDialog>

        {/* Bulk add modal */}
        <ModalDialog
          open={bulkAddOpen}
          title="إضافة منتجات دفعة واحدة"
          onClose={() => setBulkAddOpen(false)}
          footer={
            <>
              <Button variant="ghost" size="sm" onClick={() => setBulkAddOpen(false)}>
                إلغاء
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  const rows = bulkRows.filter((r) => r.name.trim() && r.price);
                  for (const r of rows) {
                    addProduct({
                      storeId: currentStore.id,
                      categoryId: r.categoryId || categories[0]?.id || '',
                      name: r.name.trim(),
                      description: '',
                      price: Number(r.price) || 0,
                      images: [],
                      sizes: [],
                      colors: [],
                      stock: Number(r.stock) || 0,
                      available: (Number(r.stock) || 0) > 0,
                      archived: false,
                      variants: [],
                    });
                  }
                  setBulkRows([{ name: '', price: '', stock: '10', categoryId: '' }]);
                  setBulkAddOpen(false);
                }}
              >
                إضافة ({bulkRows.filter((r) => r.name.trim() && r.price).length})
              </Button>
            </>
          }
        >
          <div className="space-y-2">
            <p className="text-[11px] text-[#78827D]">
              أدخل الاسم والسعر والكمية لكل منتج. يمكنك إكمال الصور والتفاصيل لاحقاً من زر تعديل.
            </p>
            {bulkRows.map((r, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                <input
                  className="col-span-5 h-9 rounded-lg border border-[#E4E7E2] px-2 text-xs"
                  placeholder="اسم المنتج"
                  value={r.name}
                  onChange={(e) =>
                    setBulkRows((prev) => prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))
                  }
                />
                <input
                  className="col-span-2 h-9 rounded-lg border border-[#E4E7E2] px-2 text-xs tabular-nums"
                  placeholder="السعر"
                  type="number"
                  value={r.price}
                  onChange={(e) =>
                    setBulkRows((prev) => prev.map((x, i) => (i === idx ? { ...x, price: e.target.value } : x)))
                  }
                />
                <input
                  className="col-span-2 h-9 rounded-lg border border-[#E4E7E2] px-2 text-xs tabular-nums"
                  placeholder="الكمية"
                  type="number"
                  value={r.stock}
                  onChange={(e) =>
                    setBulkRows((prev) => prev.map((x, i) => (i === idx ? { ...x, stock: e.target.value } : x)))
                  }
                />
                <select
                  className="col-span-2 h-9 rounded-lg border border-[#E4E7E2] px-1 text-xs bg-white"
                  value={r.categoryId}
                  onChange={(e) =>
                    setBulkRows((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, categoryId: e.target.value } : x))
                    )
                  }
                >
                  <option value="">التصنيف</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  aria-label="حذف السطر"
                  className="col-span-1 h-9 rounded-lg text-[#B54747] hover:bg-[#B54747]/10 cursor-pointer"
                  onClick={() => setBulkRows((prev) => prev.filter((_, i) => i !== idx))}
                >
                  ×
                </button>
              </div>
            ))}
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setBulkRows((prev) => [...prev, { name: '', price: '', stock: '10', categoryId: '' }])
              }
            >
              <Plus className="w-3.5 h-3.5" />
              سطر آخر
            </Button>
          </div>
        </ModalDialog>

        {/* CSV import modal */}
        <ModalDialog
          open={csvOpen}
          title="استيراد منتجات من CSV"
          onClose={() => setCsvOpen(false)}
          footer={
            <>
              <Button variant="ghost" size="sm" onClick={() => setCsvOpen(false)}>
                إلغاء
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  const lines = csvText
                    .split('\n')
                    .map((l) => l.trim())
                    .filter(Boolean);
                  let imported = 0;
                  for (const line of lines) {
                    const cols = line.split(',').map((c) => c.trim());
                    // Skip a header row like: name,price,stock,...
                    if (cols[0] && isNaN(Number(cols[1]))) continue;
                    const [name, price, stock, categoryName, description] = cols;
                    if (!name || !price || isNaN(Number(price))) continue;
                    const cat = categories.find(
                      (c) => c.name === categoryName || c.slug === categoryName
                    );
                    addProduct({
                      storeId: currentStore.id,
                      categoryId: cat?.id || categories[0]?.id || '',
                      name,
                      description: description || '',
                      price: Number(price),
                      images: [],
                      sizes: [],
                      colors: [],
                      stock: Number(stock) || 0,
                      available: (Number(stock) || 0) > 0,
                      archived: false,
                      variants: [],
                    });
                    imported += 1;
                  }
                  showToast(
                    imported > 0 ? `تم استيراد ${imported} منتج` : 'لم يتم العثور على أسطر صالحة',
                    imported > 0 ? 'success' : 'danger'
                  );
                  setCsvText('');
                  setCsvOpen(false);
                }}
              >
                استيراد
              </Button>
            </>
          }
        >
          <div className="space-y-2">
            <p className="text-[11px] text-[#78827D]">
              الصق محتوى CSV هنا. كل سطر: الاسم، السعر، الكمية، التصنيف (اختياري)، الوصف (اختياري).
            </p>
            <p className="text-[11px] text-[#78827D] tabular-nums" dir="ltr">
              Example: زيتون مكبوس,45,20,أغذية,وصف اختياري
            </p>
            <textarea
              className="w-full h-40 rounded-xl border border-[#E4E7E2] p-2 text-xs"
              dir="rtl"
              placeholder={'زيتون مكبوس,45,20\nجبنة بيضاء,30,15'}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
            />
            {csvText.trim() && (
              <p className="text-[11px] font-bold text-[#153D35]">
                أسطر صالحة للاستيراد:{' '}
                {
                  csvText
                    .split('\n')
                    .map((l) => l.trim())
                    .filter((l) => {
                      if (!l) return false;
                      const cols = l.split(',').map((c) => c.trim());
                      return cols[0] && cols[1] && !isNaN(Number(cols[1]));
                    }).length
                }
              </p>
            )}
          </div>
        </ModalDialog>
      </div>
    );
  
}
