import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { countProductsInCategory } from '../../../utils/marketplace';
import { Button, ModalDialog, StatusBadge, TextInput } from '../../ui/DesignSystemKit';
import type { AdminCtx } from '../useAdminState';

export function renderAdminCategories(ctx: AdminCtx) {
  const {
    addCategory,
    newCategoryName,
    setNewCategoryName,
    categories,
    editingCatId,
    editingCatName,
    renameCategory,
    setEditingCatId,
    setEditingCatName,
    products,
    moveCategory,
    toggleCategoryActive,
    setDeletingCatId,
    deletingCatId,
    deleteCategory,
  } = ctx;
  

        return (
          <div className="space-y-4">
            <h1 className="text-xl font-extrabold text-[#252A28]">إدارة التصنيفات</h1>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addCategory(newCategoryName);
                setNewCategoryName('');
              }}
              className="bg-white border border-[#E4E7E2] rounded-2xl p-4 flex gap-3 items-end"
            >
              <TextInput
                label="إضافة تصنيف جديد"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="مثال: القرطاسية والكتب"
              />
              <Button type="submit" variant="primary">
                <Plus className="w-4 h-4" />
                إضافة
              </Button>
            </form>

            <div className="bg-white border border-[#E4E7E2] rounded-2xl divide-y divide-[#E4E7E2]">
              {[...categories].sort((a, b) => a.sortOrder - b.sortOrder).map((cat, idx, ordered) => (
                <div key={cat.id} className="p-4 flex items-center justify-between gap-3 flex-wrap text-xs">
                  {editingCatId === cat.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (editingCatName.trim()) {
                          renameCategory(cat.id, editingCatName);
                        }
                        setEditingCatId(null);
                      }}
                      className="flex items-center gap-2 flex-1 min-w-[220px]"
                    >
                      <TextInput
                        value={editingCatName}
                        onChange={(e) => setEditingCatName(e.target.value)}
                        aria-label="اسم التصنيف"
                      />
                      <Button type="submit" size="sm" variant="primary">
                        حفظ
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditingCatId(null)}
                      >
                        إلغاء
                      </Button>
                    </form>
                  ) : (
                    <div>
                      <div className="font-bold text-[#252A28]">{cat.name}</div>
                      <div className="text-[11px] text-[#78827D] tabular-nums">
                        الترتيب: {cat.sortOrder} · {countProductsInCategory(products, cat.id)} منتج
                      </div>
                    </div>
                  )}
                  <div className="flex items-center gap-2 flex-wrap">
                    <StatusBadge
                      tone={cat.active ? 'success' : 'neutral'}
                      label={cat.active ? 'مفعل' : 'مخفي'}
                    />
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={idx === 0}
                        onClick={() => moveCategory(cat.id, 'up')}
                        aria-label="تقديم التصنيف"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={idx === ordered.length - 1}
                        onClick={() => moveCategory(cat.id, 'down')}
                        aria-label="تأخير التصنيف"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setEditingCatId(cat.id);
                        setEditingCatName(cat.name);
                      }}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      تعديل
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => toggleCategoryActive(cat.id)}
                    >
                      {cat.active ? 'إخفاء' : 'تفعيل'}
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => setDeletingCatId(cat.id)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      حذف
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <ModalDialog
              open={deletingCatId !== null}
              title="تأكيد حذف التصنيف"
              onClose={() => setDeletingCatId(null)}
              footer={
                <>
                  <Button variant="ghost" size="sm" onClick={() => setDeletingCatId(null)}>
                    تراجع
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      if (deletingCatId) deleteCategory(deletingCatId);
                      setDeletingCatId(null);
                    }}
                  >
                    نعم، حذف التصنيف
                  </Button>
                </>
              }
            >
              <p className="text-xs text-[#252A28] leading-relaxed">
                {(() => {
                  const cat = categories.find((c) => c.id === deletingCatId);
                  const affected = products.filter((pr) => pr.categoryId === deletingCatId).length;
                  if (!cat) return '';
                  return affected > 0
                    ? `سيُحذف تصنيف «${cat.name}» نهائياً، ويبقى ${affected} منتج مرتبط به ضمن المتاجر لكن بلا تصنيف.`
                    : `سيُحذف تصنيف «${cat.name}» نهائياً. لا منتجات مرتبطة به.`;
                })()}
              </p>
            </ModalDialog>
          </div>
        );

}
