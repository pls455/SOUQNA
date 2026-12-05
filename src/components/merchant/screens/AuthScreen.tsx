import React from 'react';
import { Upload } from 'lucide-react';
import { GAZA_REGIONS } from '../../../data/seedData';
import { GazaRegion } from '../../../types/marketplace';
import { Button, SelectInput, TextInput } from '../../ui/DesignSystemKit';
import { HeroReveal, TextMaskReveal } from '../../ui/MotionPrimitives';
import { confirmEmailOtp, requestEmailOtp, checkUsernameAvailable, getSupabaseProfile, hasActiveStaffRow, requestPasswordReset, signInSupabaseEmail, signUpSupabaseEmail } from '../../../lib/supabaseClient';
import { TurnstileWidget } from '../../ui/TurnstileWidget';
import type { MerchantCtx } from '../useMerchantState';

export function renderAuth(ctx: MerchantCtx) {
  const {
    appEmail,
    otpVerifiedEmail,
    appStoreName,
    appOwnerName,
    appPhone,
    setAppError,
    usernameValidation,
    usernameRemoteStatus,
    setUsernameRemoteStatus,
    appPassword,
    appPasswordConfirm,
    authProfile,
    setAppRegisterLoading,
    appRegion,
    submitStoreApplication,
    appDescription,
    appLogoPreview,
    appCoverPreview,
    setLatestSubmittedAppId,
    setMerchantScreen,
    setOtpError,
    setOtpBusy,
    setOtpCooldown,
    setOtpSent,
    setOtpCode,
    otpCode,
    setOtpVerifiedEmail,
    setAuthTab,
    authTab,
    loginEmail,
    setLoginEmail,
    loginPassword,
    setLoginPassword,
    setLoginError,
    setLoginLoading,
    showToast,
    loginLoading,
    loginError,
    forgotEmail,
    setForgotEmail,
    forgotSent,
    forgotLoading,
    setForgotLoading,
    setForgotError,
    setForgotSent,
    forgotError,
    appError,
    setAppEmail,
    otpSent,
    otpBusy,
    otpError,
    otpCooldown,
    setAppStoreName,
    setAppOwnerName,
    appUsername,
    setAppUsername,
    setAppPhone,
    setAppRegion,
    setAppDescription,
    appLogoUploaded,
    handleImageFileSelect,
    setAppLogoPreview,
    setAppLogoUploaded,
    appCoverUploaded,
    setAppCoverPreview,
    setAppCoverUploaded,
    setAppPassword,
    setAppPasswordConfirm,
    appRegisterLoading,
    uploadingImage,
  } = ctx;
  
    const handleRegisterSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      const em = appEmail.trim().toLowerCase();
      if (otpVerifiedEmail !== em) return;
      if (!appStoreName.trim() || !appOwnerName.trim() || !appEmail.trim() || !appPhone.trim()) {
        setAppError('يرجى تعبئة اسم المتجر واسم المالك والبريد ورقم التواصل.');
        return;
      }
      if (!usernameValidation.valid) {
        setAppError(usernameValidation.error || 'اسم المستخدم غير صالح.');
        return;
      }
      if (usernameRemoteStatus === 'checking') {
        setAppError('جارٍ التحقق من توفر اسم المستخدم، انتظر لحظة.');
        return;
      }
      const remoteAvailability = await checkUsernameAvailable(usernameValidation.normalized);
      if (remoteAvailability === false) {
        setUsernameRemoteStatus('taken');
        setAppError('اسم المستخدم مستخدم بالفعل، جرّب اسماً آخر.');
        return;
      }
      if (appPassword.length < 8) {
        setAppError('كلمة المرور يجب أن تكون 8 أحرف على الأقل.');
        return;
      }
      if (appPassword !== appPasswordConfirm) {
        setAppError('كلمتا المرور غير متطابقتين.');
        return;
      }
      // Guard: a live session under a DIFFERENT email must not silently own
      // this application (audit fix, Dec 2026: an application submitted while
      // signed in as the platform owner became impossible to log into).
      if (
        authProfile?.email &&
        authProfile.email.trim().toLowerCase() !== appEmail.trim().toLowerCase()
      ) {
        setAppError(
          `أنت مسجل دخول بالبريد ${authProfile.email}. سجّل خروج أولاً، أو استخدم نفس البريد في الطلب حتى يرتبط المتجر بالحساب الصحيح.`
        );
        return;
      }
      setAppError(null);
      setAppRegisterLoading(true);
      // Reuse the live session when the visitor is already signed in with the
      // same email; otherwise create the merchant account first so the
      // password works immediately, then attach the application to it.
      let applicantUserId: string | null = authProfile?.id ?? null;
      if (!applicantUserId) {
        const signUp = await signUpSupabaseEmail({
          email: appEmail.trim(),
          password: appPassword,
          fullName: appOwnerName.trim(),
          role: 'merchant',
          region: appRegion,
          phone: appPhone.trim(),
        });
        if (!signUp.user) {
          setAppRegisterLoading(false);
          setAppError(signUp.error || 'تعذر إنشاء الحساب. تحقق من البريد أو جرّب لاحقاً.');
          return;
        }
        applicantUserId = signUp.user.id;
      }
      setAppRegisterLoading(false);
      const created = submitStoreApplication({
        storeName: appStoreName.trim(),
        username: usernameValidation.normalized,
        ownerName: appOwnerName.trim(),
        email: appEmail.trim(),
        phone: appPhone.trim(),
        whatsapp: appPhone.trim().startsWith('970') ? appPhone.trim() : `970${appPhone.trim().replace(/^0/, '')}`,
        region: appRegion,
        description: appDescription.trim() || 'متجر محلي مسجل عبر تطبيق التاجر.',
        proofDocumentName: 'بدون مستند مرفق',
        proofDocumentUrl: undefined,
        logoUrl: appLogoPreview || undefined,
        coverUrl: appCoverPreview || undefined,
        proofSummary: 'لا يُطلب مستند إثبات من التاجر.',
      }, applicantUserId);
      setLatestSubmittedAppId(created.id);
      // The merchant goes straight to their dashboard (pending store); until the
      // store row loads, the review-status screen is shown as a fallback.
      setMerchantScreen('dashboard');
    };

    const normalizedAppEmail = appEmail.trim().toLowerCase();
    const emailVerified =
      Boolean(normalizedAppEmail) &&
      otpVerifiedEmail === normalizedAppEmail;
    const otpErrorText = (code?: string, left?: number) =>
      code === 'cooldown' ? 'انتظر قليلاً قبل إعادة الإرسال.'
      : code === 'rate_limited' ? 'محاولات كثيرة. جرّب بعد ساعة.'
      : code === 'bad_email' ? 'اكتب بريداً صحيحاً.'
      : code === 'invalid' ? `الرمز غير صحيح${left !== undefined ? ` (متبقي ${left} محاولات)` : ''}.`
      : code === 'locked' ? 'تجاوزت المحاولات. اطلب رمزاً جديداً.'
      : code === 'expired' ? 'انتهى الرمز. اطلب رمزاً جديداً.'
      : 'تعذر الإرسال. حاول مرة أخرى.';
    const sendOtp = async () => {
      setOtpError('');
      setOtpBusy(true);
      const res = await requestEmailOtp(appEmail);
      setOtpBusy(false);
      if (!res.ok) {
        setOtpError(otpErrorText(res.error));
        if (res.error === 'cooldown') setOtpCooldown(60);
        return;
      }
      setOtpSent(true);
      setOtpCode('');
      setOtpCooldown(res.retryAfter || 60);
    };
    const checkOtp = async () => {
      setOtpError('');
      setOtpBusy(true);
      const res = await confirmEmailOtp(appEmail, otpCode);
      setOtpBusy(false);
      if (!res.ok) {
        setOtpError(otpErrorText(res.error, res.attemptsLeft));
        return;
      }
      setOtpVerifiedEmail(normalizedAppEmail);
    };

    return (
      <div className="p-4 space-y-4 pb-24">
        <HeroReveal className="bg-[#153D35] text-white rounded-2xl p-4 space-y-1">
          <h1 className="text-base font-extrabold">
            <TextMaskReveal trigger="mount" delay={0.08}>
              بوابة التاجر — سوقنا
            </TextMaskReveal>
          </h1>
          <p className="text-xs text-white/80">
            سجّل متجرك وأدر منتجاتك وطلباتك بسهولة من الهاتف. لا حاجة لأي مستندات.
          </p>
        </HeroReveal>

        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#E4E7E2]/60 text-xs">
          {[
            { id: 'register', label: 'تقديم متجر' },
            { id: 'login', label: 'دخول التاجر' },
            { id: 'forgot', label: 'استعادة' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setAuthTab(t.id as typeof authTab)}
              className={`py-2 rounded-lg font-bold cursor-pointer ${
                authTab === t.id ? 'bg-white text-[#153D35]' : 'text-[#78827D]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {authTab === 'login' && (
          <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
            <TextInput
              label="البريد الإلكتروني"
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
            />
            <TextInput
              label="كلمة المرور"
              type="password"
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
            />
            <Button
              variant="primary"
              className="w-full"
              onClick={async () => {
                setLoginError(null);
                setLoginLoading(true);
                const result = await signInSupabaseEmail(loginEmail.trim(), loginPassword);
                const profile = result.user ? await getSupabaseProfile(result.user.id) : null;
                setLoginLoading(false);
                if (!result.user || !profile || profile.status !== 'active' || !['merchant', 'store_owner', 'store_manager', 'store_staff'].includes(profile.role) && !(await hasActiveStaffRow(result.user.id))) {
                  setLoginError(result.error || 'هذا الحساب لا يملك صلاحية دخول بوابة التاجر.');
                  return;
                }
                showToast('تم تسجيل الدخول إلى لوحة التاجر', 'success');
                setMerchantScreen('dashboard');
              }}
            >
              {loginLoading ? 'جارٍ التحقق...' : 'تسجيل الدخول'}
            </Button>
            {loginError && <div className="text-xs font-semibold text-[#B54747]">{loginError}</div>}
            <button type="button" onClick={() => setAuthTab('forgot')} className="text-xs font-bold text-[#153D35] underline cursor-pointer">
              نسيت كلمة المرور؟
            </button>
          </div>
        )}

        {authTab === 'forgot' && (
          <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
            <TextInput
              label="البريد الإلكتروني المسجل"
              value={forgotEmail}
              onChange={(e) => setForgotEmail(e.target.value)}
              placeholder="merchant@example.com"
            />
            {forgotSent && (
              <div className="bg-[#E6EFEA] text-[#153D35] rounded-xl p-3 text-xs font-semibold">
                إن كان هذا البريد مسجلاً لدينا فسيصلك رابط استعادة كلمة المرور خلال دقائق. تحقق أيضاً من البريد المزعج.
              </div>
            )}
            <Button
              variant="primary"
              className="w-full"
              disabled={forgotLoading || !forgotEmail.trim()}
              onClick={async () => {
                setForgotLoading(true);
                setForgotError('');
                const res = await requestPasswordReset(forgotEmail);
                setForgotLoading(false);
                if (res.ok) setForgotSent(true);
                else setForgotError(res.error || 'تعذر إرسال الرابط.');
              }}
            >
              {forgotLoading ? 'جارٍ الإرسال...' : 'إرسال رابط الاستعادة'}
            </Button>
            {forgotError && <div className="text-xs font-semibold text-[#B54747]">{forgotError}</div>}
          </div>
        )}

        {authTab === 'register' && (
          <form onSubmit={handleRegisterSubmit} className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
            <h2 className="text-sm font-bold text-[#153D35]">بيانات المتجر والمالك</h2>
            {appError && (
              <div className="bg-[#B54747]/10 border border-[#B54747]/30 rounded-xl p-3 text-xs font-semibold text-[#B54747]">
                {appError}
              </div>
            )}
            <div className="space-y-2 bg-[#F6F4EE] rounded-xl p-3">
              <TextInput
                label="البريد الإلكتروني"
                type="email"
                dir="ltr"
                value={appEmail}
                onChange={(e) => {
                  setAppEmail(e.target.value);
                  setOtpSent(false);
                  setOtpCode('');
                  setOtpError('');
                }}
                placeholder="name@store.ps"
                disabled={emailVerified}
              />
              {emailVerified ? (
                <div className="text-xs font-bold text-[#2F7D58] flex items-center justify-between">
                  <span>✓ تم التحقق من البريد</span>
                  <button type="button" className="text-[#78827D] underline cursor-pointer" onClick={() => { setOtpVerifiedEmail(''); setOtpSent(false); }}>
                    تغيير
                  </button>
                </div>
              ) : (
                <>
                  {otpSent && (
                    <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
                      <TextInput
                        label="رمز التحقق"
                        dir="ltr"
                        inputMode="numeric"
                        maxLength={6}
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                        placeholder="______"
                      />
                      <Button type="button" variant="primary" onClick={checkOtp} disabled={otpBusy || otpCode.length !== 6}>
                        تحقق
                      </Button>
                    </div>
                  )}
                  {otpError && <div className="text-xs font-semibold text-[#B54747]">{otpError}</div>}
                  <Button
                    type="button"
                    variant={otpSent ? 'secondary' : 'primary'}
                    className="w-full"
                    onClick={sendOtp}
                    disabled={otpBusy || otpCooldown > 0 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(appEmail.trim())}
                  >
                    {otpCooldown > 0 ? `إعادة الإرسال بعد ${otpCooldown} ث` : otpSent ? 'إعادة إرسال الرمز' : 'إرسال الرمز'}
                  </Button>
                </>
              )}
            </div>
            {emailVerified && (<>
            <TextInput
              label="اسم المتجر"
              value={appStoreName}
              onChange={(e) => setAppStoreName(e.target.value)}
              placeholder="مثال: مخابز النخيل"
            />
            <TextInput
              label="اسم صاحب المتجر"
              value={appOwnerName}
              onChange={(e) => setAppOwnerName(e.target.value)}
              placeholder="الاسم الكامل"
            />
            <div className="space-y-1.5">
              <TextInput
                label="اسم المستخدم الفريد للمتجر (Username)"
                dir="ltr"
                value={appUsername}
                onChange={(e) => setAppUsername(e.target.value)}
                placeholder="gaza_crafts.01"
                error={
                  appUsername
                    ? !usernameValidation.valid
                      ? usernameValidation.error
                      : usernameRemoteStatus === 'taken'
                        ? 'اسم المستخدم مستخدم بالفعل، جرّب اسماً آخر.'
                        : undefined
                    : undefined
                }
              />
              <div className="text-[11px] text-[#78827D] space-y-0.5 bg-[#F6F4EE] p-2.5 rounded-xl">
                <div>قواعد اسم المستخدم:</div>
                <div>· يبدأ بحرف إنجليزي، 3 أحرف على الأقل</div>
                <div>· يسمح بالإنجليزية والأرقام والنقطة (.) والشرطة السفلية (_)</div>
                <div>· لا يتكرر بين المتاجر (غير حساس لحالة الأحرف)</div>
                {appUsername && usernameValidation.valid && usernameRemoteStatus === 'checking' && (
                  <div className="text-[#78827D] font-bold pt-1">
                    جارٍ التحقق من توفر الاسم...
                  </div>
                )}
                {appUsername && usernameValidation.valid && usernameRemoteStatus === 'available' && (
                  <div className="text-[#2F7D58] font-bold pt-1">
                    الاسم متاح وصالح: @{usernameValidation.normalized}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              <TextInput
                label="هاتف / واتساب"
                value={appPhone}
                onChange={(e) => setAppPhone(e.target.value)}
                placeholder="0599XXXXXX"
              />
            </div>

            <SelectInput
              label="المنطقة"
              value={appRegion}
              onChange={(e) => setAppRegion(e.target.value as GazaRegion)}
            >
              {GAZA_REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </SelectInput>

            <TextInput
              label="وصف النشاط التجاري"
              value={appDescription}
              onChange={(e) => setAppDescription(e.target.value)}
              placeholder="نبذة مختصرة عن منتجات المتجر"
            />

            <div className="grid grid-cols-2 gap-2">
              <label
                className={`p-3 rounded-xl border text-xs font-semibold flex flex-col items-center gap-1.5 cursor-pointer ${
                  appLogoUploaded ? 'bg-[#E6EFEA] border-[#2F7D58]/30 text-[#153D35]' : 'bg-[#F6F4EE] border-[#E4E7E2]'
                }`}
              >
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    void handleImageFileSelect(
                      f,
                      'stores',
                      (dataUrl) => {
                        setAppLogoPreview(dataUrl);
                        setAppLogoUploaded(true);
                        showToast('تم تحميل شعار المتجر', 'success');
                      },
                      { aspect: 1, title: 'اضبط شعار المتجر (مربع)' }
                    );
                  }}
                />
                {appLogoPreview ? (
                  <img src={appLogoPreview} alt="معاينة الشعار" className="w-9 h-9 rounded-lg object-cover border border-[#E4E7E2]" />
                ) : (
                  <Upload className="w-4 h-4" />
                )}
                <span>{appLogoPreview ? 'تغيير الشعار' : appLogoUploaded ? 'رفع شعار من الجهاز' : 'رفع الشعار'}</span>
              </label>

              <label
                className={`p-3 rounded-xl border text-xs font-semibold flex flex-col items-center gap-1.5 cursor-pointer ${
                  appCoverUploaded ? 'bg-[#E6EFEA] border-[#2F7D58]/30 text-[#153D35]' : 'bg-[#F6F4EE] border-[#E4E7E2]'
                }`}
              >
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    void handleImageFileSelect(
                      f,
                      'stores',
                      (dataUrl) => {
                        setAppCoverPreview(dataUrl);
                        setAppCoverUploaded(true);
                        showToast('تم تحميل صورة الغلاف', 'success');
                      },
                      { aspect: 16 / 9, title: 'اضبط صورة الغلاف (عريضة)' }
                    );
                  }}
                />
                {appCoverPreview ? (
                  <img src={appCoverPreview} alt="معاينة الغلاف" className="w-14 h-9 rounded-lg object-cover border border-[#E4E7E2]" />
                ) : (
                  <Upload className="w-4 h-4" />
                )}
                <span>{appCoverPreview ? 'تغيير الغلاف' : appCoverUploaded ? 'رفع غلاف من الجهاز' : 'رفع الغلاف'}</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <TextInput
                label="كلمة المرور لحساب التاجر"
                type="password"
                value={appPassword}
                onChange={(e) => setAppPassword(e.target.value)}
                hint="8 أحرف على الأقل"
              />
              <TextInput
                label="تأكيد كلمة المرور"
                type="password"
                value={appPasswordConfirm}
                onChange={(e) => setAppPasswordConfirm(e.target.value)}
              />
            </div>

            <TurnstileWidget />

            <Button type="submit" variant="primary" className="w-full" disabled={appRegisterLoading || uploadingImage}>
              {appRegisterLoading ? 'جارٍ إنشاء الحساب وإرسال الطلب...' : 'إرسال الطلب للمراجعة الإدارية'}
            </Button>
            </>)}
          </form>
        )}
      </div>
    );
  
}
