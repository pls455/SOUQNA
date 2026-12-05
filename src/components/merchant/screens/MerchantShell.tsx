import { MoreHorizontal, Trash2, Upload } from 'lucide-react';
import { ImageCropper } from '../../ui/ImageCropper';
import { Product, ProductVariant } from '../../../types/marketplace';
import { Button, ImageWithFallback, ModalDialog, OfflineBanner, SelectInput, TextInput } from '../../ui/DesignSystemKit';
import { PageTransition } from '../../ui/MotionPrimitives';
import { isRecoveryPending, setOwnPassword } from '../../../lib/supabaseClient';
import type { MerchantCtx } from '../useMerchantState';
import { MOBILE_MAIN_TABS, MOBILE_MORE_TABS } from '../MerchantParts';
import { renderScreen } from './ScreenRouter';

export function MerchantShell(ctx: MerchantCtx) {
  const {
    cropRequest,
    setCropRequest,
    doImageUpload,
    isOffline,
    isStaffLogin,
    canOpenScreen,
    merchantAuthorized,
    setMerchantScreen,
    merchantScreen,
    currentStore,
    ownStore,
    productModalOpen,
    editingProductId,
    setProductModalOpen,
    prodForm,
    showToast,
    updateProduct,
    addProduct,
    setProdForm,
    categories,
    planLimits,
    uploadingImage,
    handleImageFileSelect,
    moreMenuOpen,
    setMoreMenuOpen,
    needsPassword,
    newPassword,
    newPasswordConfirm,
    setPasswordSaving,
    setNewPassword,
    setNewPasswordConfirm,
    setNeedsPassword,
    passwordSaving,
  } = ctx;

  const showPortalNav = Boolean(merchantAuthorized && currentStore);

  return (
    <div className="min-h-[100dvh] flex flex-col justify-between bg-[#F6F4EE] max-w-5xl mx-auto w-full">
      {cropRequest && (
        <ImageCropper
          file={cropRequest.file}
          aspect={cropRequest.aspect}
          title={cropRequest.title}
          onCancel={() => setCropRequest(null)}
          onSkip={() => {
            const r = cropRequest;
            setCropRequest(null);
            void doImageUpload(r.file, r.folder, r.onLoaded);
          }}
          onConfirm={(cropped) => {
            const r = cropRequest;
            setCropRequest(null);
            void doImageUpload(cropped, r.folder, r.onLoaded);
          }}
        />
      )}
      {isOffline && (
        <div className="p-3 pb-0">
          <OfflineBanner onReconnect={() => window.location.reload()} />
        </div>
      )}

      {/* Portal navigation only exists for a signed-in merchant/staff member with a store;
          everyone else sees just the sign-in / apply / restore flow. */}
      {/* Desktop Merchant Navigation Strip */}
      {showPortalNav && (
      <div className="hidden md:flex items-center gap-1.5 px-4 pt-4 overflow-x-auto">
        {[
          { id: 'dashboard', label: 'لوحة التاجر' },
          { id: 'products', label: 'المنتجات' },
          { id: 'orders', label: 'الطلبات' },
          { id: 'analytics', label: 'الإحصائيات والرسوم البيانية' },
          { id: 'reviews', label: 'المراجعات' },
          { id: 'ads', label: 'الإعلانات' },
          { id: 'coupons', label: 'الكوبونات والعروض' },
          { id: 'subscriptions', label: 'الباقات والاشتراك' },
          { id: 'staff', label: 'فريق العمل' },
          { id: 'support', label: 'الإبلاغ عن مشكلة' },
          { id: 'settings', label: 'إعدادات المتجر' },
          ...(isStaffLogin ? [] : [{ id: 'auth', label: 'تسجيل متجر جديد' }]),
        ]
          .filter((tab) => canOpenScreen(tab.id))
          .map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMerchantScreen(tab.id as typeof merchantScreen)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
              merchantScreen === tab.id
                ? 'bg-[#153D35] text-white'
                : 'bg-white border border-[#E4E7E2] text-[#252A28] hover:bg-[#E6EFEA]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      )}

      <div className="flex-1">
        {currentStore && currentStore.status === 'pending' && (
          <div className="mx-4 mt-3 rounded-2xl border border-[#D5A64A]/50 bg-[#D5A64A]/15 p-3 text-xs text-[#252A28] space-y-0.5" data-testid="pending-store-banner">
            <div className="font-extrabold text-[#7a5812]">متجرك قيد المراجعة</div>
            <p>لم تتم الموافقة على متجرك بعد، ولن يظهر في سوقنا للزبائن قبل الموافقة. يمكنك من الآن إضافة منتجاتك وإدارة كل شيء ضمن حدود الباقة المجانية.</p>
          </div>
        )}
        {currentStore && currentStore.status === 'archived' && ownStore && (
          <div className="mx-4 mt-3 rounded-2xl border border-[#B54747]/30 bg-[#B54747]/10 p-3 text-xs text-[#B54747]">
            <div className="font-extrabold">متجرك غير مفعّل حالياً</div>
            <p>لا يظهر متجرك للزبائن. تواصل مع إدارة سوقنا لمعرفة السبب.</p>
          </div>
        )}
        <PageTransition screenKey={merchantScreen}>{renderScreen(ctx)}</PageTransition>
      </div>

      {/* Add/Edit Product Modal (available directly from Dashboard & Products without page transition) */}
      {/* ModalDialog evaluates children eagerly, so the whole modal must stay
          unmounted until a store exists - otherwise a no-store account crashes. */}
      {currentStore && (
      <ModalDialog
        open={productModalOpen}
        title={editingProductId ? 'تعديل المنتج' : 'إضافة منتج جديد'}
        onClose={() => setProductModalOpen(false)}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!prodForm.name.trim()) return;
            if (!(Number(prodForm.price) > 0)) {
              showToast('اكتب سعر المنتج قبل الحفظ', 'danger');
              return;
            }
            const variantList = prodForm.variants
              .map((v) => ({ ...v, color: v.color.trim(), size: v.size.trim() }))
              .filter((v) => v.color || v.size);
            const variantStock = variantList.reduce((n, v) => n + (Number(v.stock) || 0), 0);
            const totalStock = variantList.length > 0 ? variantStock : Number(prodForm.stock) || 0;
            const payload = {
              storeId: currentStore.id,
              categoryId: prodForm.categoryId,
              name: prodForm.name.trim(),
              description: prodForm.description.trim() || 'منتج محلي بجودة مضمونة.',
              price: Number(prodForm.price) || 0,
              compareAtPrice: prodForm.compareAtPrice
                ? Number(prodForm.compareAtPrice)
                : undefined,
              images: prodForm.images,
              sizes: prodForm.sizes
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
              colors: prodForm.colors
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
              stock: totalStock,
              available: totalStock > 0,
              archived: false,
              variants: variantList,
              colorImages: prodForm.colorImages,
              lowStockThreshold: prodForm.lowStockThreshold
                ? Number(prodForm.lowStockThreshold)
                : undefined,
              salePrice: prodForm.salePrice ? Number(prodForm.salePrice) : null,
              saleStartsAt: prodForm.saleStartsAt || null,
              saleEndsAt: prodForm.saleEndsAt || null,
            };
            if (editingProductId) {
              updateProduct(editingProductId, payload);
            } else {
              addProduct(payload);
            }
            setProductModalOpen(false);
          }}
          className="space-y-3"
        >
          <TextInput
            label="اسم المنتج"
            value={prodForm.name}
            onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })}
            placeholder="مثال: زيتون أخضر مكبوس"
            required
          />
          <SelectInput
            label="التصنيف"
            value={prodForm.categoryId}
            onChange={(e) => setProdForm({ ...prodForm, categoryId: e.target.value })}
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </SelectInput>
          <div className="grid grid-cols-3 gap-2">
            <TextInput
              label="السعر (₪)"
              type="number"
              placeholder="مثال: 25"
              value={prodForm.price}
              onChange={(e) => setProdForm({ ...prodForm, price: e.target.value })}
              required
            />
            <TextInput
              label="قبل الخصم"
              type="number"
              value={prodForm.compareAtPrice}
              onChange={(e) => setProdForm({ ...prodForm, compareAtPrice: e.target.value })}
            />
            <TextInput
              label="المخزون"
              type="number"
              value={prodForm.stock}
              onChange={(e) => setProdForm({ ...prodForm, stock: e.target.value })}
            />
          </div>
          <div className="rounded-xl border border-[#E4E7E2] p-3 space-y-2">
            <p className="text-xs font-bold text-[#153D35]">عرض خاص بسعر مخفّض (اختياري)</p>
            <div className="grid grid-cols-3 gap-2">
              <TextInput
                label="سعر العرض (₪)"
                type="number"
                value={prodForm.salePrice}
                onChange={(e) => setProdForm({ ...prodForm, salePrice: e.target.value })}
              />
              <TextInput
                label="يبدأ"
                type="date"
                value={prodForm.saleStartsAt}
                onChange={(e) => setProdForm({ ...prodForm, saleStartsAt: e.target.value })}
              />
              <TextInput
                label="ينتهي"
                type="date"
                value={prodForm.saleEndsAt}
                onChange={(e) => setProdForm({ ...prodForm, saleEndsAt: e.target.value })}
              />
            </div>
            <p className="text-[11px] text-[#78827D]">بدون تاريخ البدء يبدأ العرض فوراً، وبدون تاريخ الانتهاء يستمر حتى تزيله.</p>
          </div>
          <TextInput
            label="الأحجام (مفصولة بفاصلة)"
            value={prodForm.sizes}
            onChange={(e) => setProdForm({ ...prodForm, sizes: e.target.value })}
          />
          <TextInput
            label="الألوان (مفصولة بفاصلة)"
            value={prodForm.colors}
            onChange={(e) => setProdForm({ ...prodForm, colors: e.target.value })}
          />
          <TextInput
            label="حد تنبيه نقص المخزون (اختياري، الافتراضي 3)"
            type="number"
            value={prodForm.lowStockThreshold}
            onChange={(e) => setProdForm({ ...prodForm, lowStockThreshold: e.target.value })}
          />

          {/* Variants: independent color x size rows with their own stock and optional price */}
          <div className="space-y-2 rounded-xl border border-[#E4E7E2] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#252A28]">متغيرات المنتج (مخزون مستقل لكل لون/مقاس)</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  className="px-2.5 py-1 rounded-lg bg-[#F6F4EE] border border-[#E4E7E2] text-[11px] font-bold cursor-pointer"
                  onClick={() => {
                    const cs = prodForm.colors.split(',').map((s) => s.trim()).filter(Boolean);
                    const ss = prodForm.sizes.split(',').map((s) => s.trim()).filter(Boolean);
                    const colors = cs.length > 0 ? cs : [''];
                    const sizes = ss.length > 0 ? ss : [''];
                    const generated: ProductVariant[] = [];
                    for (const color of colors) {
                      for (const size of sizes) {
                        if (!generated.some((g) => g.color === color && g.size === size)) {
                          generated.push({
                            id: `var-${crypto.randomUUID()}`,
                            color,
                            size,
                            stock: Number(prodForm.stock) || 0,
                          });
                        }
                      }
                    }
                    setProdForm((prev) => ({ ...prev, variants: generated }));
                  }}
                >
                  توليد من الألوان والمقاسات
                </button>
                <button
                  type="button"
                  className="px-2.5 py-1 rounded-lg bg-[#153D35] text-white text-[11px] font-bold cursor-pointer"
                  onClick={() =>
                    setProdForm((prev) => ({
                      ...prev,
                      variants: [
                        ...prev.variants,
                        { id: `var-${crypto.randomUUID()}`, color: '', size: '', stock: 0 },
                      ],
                    }))
                  }
                >
                  + متغير
                </button>
              </div>
            </div>
            {prodForm.variants.length === 0 ? (
              <p className="text-[11px] text-[#78827D]">
                بدون متغيرات يُستخدم حقل المخزون الواحد أعلاه. أضف متغيرات لتتبع المخزون لكل لون ومقاس على حدة.
              </p>
            ) : (
              <div className="space-y-2">
                {prodForm.variants.map((v, idx) => (
                  <div key={v.id} className="grid grid-cols-6 gap-1.5 items-end">
                    <input
                      className="col-span-2 h-9 rounded-lg border border-[#E4E7E2] px-2 text-xs"
                      placeholder="اللون"
                      value={v.color}
                      onChange={(e) =>
                        setProdForm((prev) => ({
                          ...prev,
                          variants: prev.variants.map((x, i) =>
                            i === idx ? { ...x, color: e.target.value } : x
                          ),
                        }))
                      }
                    />
                    <input
                      className="h-9 rounded-lg border border-[#E4E7E2] px-2 text-xs"
                      placeholder="المقاس"
                      value={v.size}
                      onChange={(e) =>
                        setProdForm((prev) => ({
                          ...prev,
                          variants: prev.variants.map((x, i) =>
                            i === idx ? { ...x, size: e.target.value } : x
                          ),
                        }))
                      }
                    />
                    <input
                      className="h-9 rounded-lg border border-[#E4E7E2] px-2 text-xs tabular-nums"
                      placeholder="المخزون"
                      type="number"
                      value={String(v.stock)}
                      onChange={(e) =>
                        setProdForm((prev) => ({
                          ...prev,
                          variants: prev.variants.map((x, i) =>
                            i === idx ? { ...x, stock: Number(e.target.value) || 0 } : x
                          ),
                        }))
                      }
                    />
                    <input
                      className="h-9 rounded-lg border border-[#E4E7E2] px-2 text-xs tabular-nums"
                      placeholder="سعر خاص"
                      type="number"
                      value={v.price != null ? String(v.price) : ''}
                      onChange={(e) =>
                        setProdForm((prev) => ({
                          ...prev,
                          variants: prev.variants.map((x, i) =>
                            i === idx
                              ? { ...x, price: e.target.value ? Number(e.target.value) : undefined }
                              : x
                          ),
                        }))
                      }
                    />
                    <button
                      type="button"
                      aria-label="حذف المتغير"
                      className="h-9 rounded-lg text-[#B54747] hover:bg-[#B54747]/10 cursor-pointer"
                      onClick={() =>
                        setProdForm((prev) => ({
                          ...prev,
                          variants: prev.variants.filter((_, i) => i !== idx),
                        }))
                      }
                    >
                      <Trash2 className="w-3.5 h-3.5 mx-auto" />
                    </button>
                  </div>
                ))}
                <p className="text-[11px] text-[#78827D]">
                  "سعر خاص" اختياري: اتركه فارغاً ليُستخدم سعر المنتج الأساسي.
                </p>
              </div>
            )}
          </div>

          {/* Per-color images */}
          {prodForm.images.length > 0 &&
            prodForm.colors.split(',').map((s) => s.trim()).filter(Boolean).length > 0 && (
              <div className="space-y-2 rounded-xl border border-[#E4E7E2] p-3">
                <div className="text-xs font-bold text-[#252A28]">صور كل لون (تظهر عند اختيار اللون)</div>
                {prodForm.colors
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean)
                  .map((color) => (
                    <div key={color} className="space-y-1">
                      <span className="text-[11px] font-bold text-[#78827D]">{color}</span>
                      <div className="flex flex-wrap gap-1.5">
                        {prodForm.images.map((url, idx) => {
                          const selected = (prodForm.colorImages[color] ?? []).includes(url);
                          return (
                            <button
                              key={url + idx}
                              type="button"
                              onClick={() =>
                                setProdForm((prev) => {
                                  const current = prev.colorImages[color] ?? [];
                                  const next = selected
                                    ? current.filter((u) => u !== url)
                                    : [...current, url];
                                  return {
                                    ...prev,
                                    colorImages: { ...prev.colorImages, [color]: next },
                                  };
                                })
                              }
                              className={`w-11 h-11 rounded-lg overflow-hidden border-2 cursor-pointer ${
                                selected ? 'border-[#153D35]' : 'border-[#E4E7E2] opacity-50'
                              }`}
                            >
                              <ImageWithFallback
                                src={url}
                                alt={`${color} ${idx + 1}`}
                                className="w-full h-full object-cover"
                                fallbackTitle="صورة"
                              />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                <p className="text-[11px] text-[#78827D]">اللون بدون صور محددة يعرض كل صور المنتج.</p>
              </div>
            )}

          <div className="space-y-2">
            <div className="text-xs font-bold text-[#252A28]">
              صور المنتج ({prodForm.images.length}/{planLimits.maxImagesPerProduct} حسب باقتك)
            </div>
            {prodForm.images.length === 0 && (
              <p className="text-[11px] text-[#9A6B12] bg-[#FBF3E0] rounded-lg p-2">
                أضف صورة واحدة على الأقل. المنتج بدون صورة يظهر للزبائن كمربع فارغ وتقل مبيعاته.
              </p>
            )}
            {prodForm.images.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {prodForm.images.map((url, idx) => (
                  <div key={url + idx} className="relative w-14 h-14 rounded-xl overflow-hidden border border-[#E4E7E2]">
                    <ImageWithFallback
                      src={url}
                      alt={`صورة المنتج ${idx + 1}`}
                      className="w-full h-full object-cover"
                      fallbackTitle="صورة"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setProdForm((prev) => ({ ...prev, images: prev.images.filter((_, i) => i !== idx) }))
                      }
                      className="absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-black/60 text-white text-[10px] leading-none cursor-pointer"
                      aria-label="إزالة الصورة"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
            {prodForm.images.length < planLimits.maxImagesPerProduct ? (
              <>
                <div className="flex items-center gap-2">
                  <div className="flex-1">
                    <TextInput
                      label="رابط صورة (Cloudflare R2 CDN)"
                      dir="ltr"
                      value={prodForm.imageUrl}
                      onChange={(e) => setProdForm({ ...prodForm, imageUrl: e.target.value })}
                      placeholder="https://cdn.souqna.ps/products/..."
                    />
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={!prodForm.imageUrl.trim()}
                    onClick={() =>
                      setProdForm((prev) => ({
                        ...prev,
                        images: [...prev.images, prev.imageUrl.trim()],
                        imageUrl: '',
                      }))
                    }
                  >
                    إضافة
                  </Button>
                </div>
                <label className="px-3 py-2 rounded-xl bg-[#F6F4EE] border border-[#E4E7E2] text-xs font-bold text-[#153D35] flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[#E6EFEA]">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingImage ? 'جاري الرفع...' : 'رفع صورة من الجهاز إلى Cloudflare R2'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif"
                    disabled={uploadingImage}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      void handleImageFileSelect(
                        f,
                        'products',
                        (url) => {
                          setProdForm((prev) =>
                            prev.images.length < planLimits.maxImagesPerProduct
                              ? { ...prev, images: [...prev.images, url] }
                              : prev
                          );
                        },
                        { aspect: 4 / 3, title: 'اضبط صورة المنتج (كما تظهر للزبون)' }
                      );
                    }}
                  />
                </label>
              </>
            ) : (
              <p className="text-[11px] text-[#78827D]">
                وصلت لحد الصور في باقتك. رقِّ الباقة لإضافة صور أكثر لكل منتج.
              </p>
            )}
          </div>
          <TextInput
            label="وصف المنتج"
            value={prodForm.description}
            onChange={(e) => setProdForm({ ...prodForm, description: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" type="button" onClick={() => setProductModalOpen(false)}>
              إلغاء
            </Button>
            <Button variant="primary" type="submit">
              حفظ المنتج
            </Button>
          </div>
        </form>
      </ModalDialog>
      )}

      {showPortalNav && moreMenuOpen && (
        <div className="md:hidden sticky bottom-16 z-30 px-3 pb-2">
          <div className="bg-white border border-[#E4E7E2] rounded-2xl shadow-lg divide-y divide-[#E4E7E2] overflow-hidden">
            {MOBILE_MORE_TABS.filter((tab) => canOpenScreen(tab.id)).map((tab) => {
              const Icon = tab.icon;
              const active = merchantScreen === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setMerchantScreen(tab.id);
                    setMoreMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-3 text-xs text-right cursor-pointer ${
                    active ? 'text-[#153D35] font-extrabold bg-[#E6EFEA]' : 'text-[#252A28] font-semibold'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <ModalDialog open={needsPassword} title={isRecoveryPending() ? 'اختر كلمة مرور جديدة' : 'عيّن كلمة مرور حسابك'} onClose={() => undefined}>
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (newPassword.length < 8) {
              showToast('كلمة المرور 8 أحرف على الأقل', 'danger');
              return;
            }
            if (newPassword !== newPasswordConfirm) {
              showToast('كلمتا المرور غير متطابقتين', 'danger');
              return;
            }
            setPasswordSaving(true);
            const res = await setOwnPassword(newPassword);
            setPasswordSaving(false);
            if (!res.ok) {
              showToast(res.error || 'تعذر حفظ كلمة المرور', 'danger');
              return;
            }
            setNewPassword('');
            setNewPasswordConfirm('');
            setNeedsPassword(false);
            showToast('تم حفظ كلمة المرور. يمكنك الدخول بها لاحقاً.', 'success');
          }}
        >
          <p className="text-xs text-[#78827D]">{isRecoveryPending() ? 'اختر كلمة مرور جديدة لحسابك.' : 'تمت دعوتك للانضمام إلى فريق المتجر. اختر كلمة مرور لتسجيل الدخول بها لاحقاً.'}</p>
          <TextInput label="كلمة المرور الجديدة" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} hint="8 أحرف على الأقل" />
          <TextInput
            label="تأكيد كلمة المرور"
            type="password"
            autoComplete="new-password"
            value={newPasswordConfirm}
            onChange={(e) => setNewPasswordConfirm(e.target.value)}
            error={newPasswordConfirm && newPassword !== newPasswordConfirm ? 'كلمتا المرور غير متطابقتين' : undefined}
          />
          <Button variant="primary" type="submit" className="w-full" disabled={passwordSaving}>
            {passwordSaving ? 'جارٍ الحفظ...' : 'حفظ كلمة المرور'}
          </Button>
        </form>
      </ModalDialog>

      {showPortalNav && (
      <nav
        aria-label="تنقل التاجر السفلي"
        className="md:hidden sticky bottom-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E4E7E2] grid h-16 px-1"
        style={{ gridTemplateColumns: `repeat(${MOBILE_MAIN_TABS.filter((t) => canOpenScreen(t.id)).length + (MOBILE_MORE_TABS.some((t) => canOpenScreen(t.id)) ? 1 : 0)}, minmax(0, 1fr))` }}
      >
        {MOBILE_MAIN_TABS.filter((tab) => canOpenScreen(tab.id)).map((tab) => {
          const Icon = tab.icon;
          const active = merchantScreen === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMerchantScreen(tab.id);
                setMoreMenuOpen(false);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] cursor-pointer ${
                active ? 'text-[#153D35] font-extrabold' : 'text-[#78827D] font-medium'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
        {MOBILE_MORE_TABS.some((t) => canOpenScreen(t.id)) && (
        <button
          type="button"
          aria-expanded={moreMenuOpen}
          onClick={() => setMoreMenuOpen((open) => !open)}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] cursor-pointer ${
            moreMenuOpen || MOBILE_MORE_TABS.some((t) => t.id === merchantScreen)
              ? 'text-[#153D35] font-extrabold'
              : 'text-[#78827D] font-medium'
          }`}
        >
          <MoreHorizontal className="w-5 h-5" />
          <span>المزيد</span>
        </button>
        )}
      </nav>
      )}
    </div>
  );
}
