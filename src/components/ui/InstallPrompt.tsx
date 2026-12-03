import React, { useEffect, useState } from 'react';
import { X, Download } from 'lucide-react';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

const DISMISS_KEY = 'souqna_install_dismissed_at';
const DISMISS_DAYS = 14;

function dismissedRecently(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
    return at > 0 && Date.now() - at < DISMISS_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

function isIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua));
  return ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
}

/** Arabic RTL install banner: native prompt on Android/Chromium, share-sheet hint on iOS. */
export function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosHint, setShowIosHint] = useState(false);
  const [hidden, setHidden] = useState(dismissedRecently());
  const [typing, setTyping] = useState(false);
  const [ready, setReady] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  // Never cover a form: wait a bit before showing, and hide while a field is focused.
  useEffect(() => {
    const t = window.setTimeout(() => setReady(true), 20000);
    const isField = (el: EventTarget | null) =>
      el instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
    const onIn = (e: FocusEvent) => isField(e.target) && setTyping(true);
    const onOut = () => setTyping(false);
    const poll = window.setInterval(() => {
      setModalOpen(!!document.querySelector('[role="dialog"]:not([aria-label="تثبيت تطبيق سوقنا"])'));
    }, 1000);
    document.addEventListener('focusin', onIn);
    document.addEventListener('focusout', onOut);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(poll);
      document.removeEventListener('focusin', onIn);
      document.removeEventListener('focusout', onOut);
    };
  }, []);

  useEffect(() => {
    if (isStandalone()) return;
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    if (isIosSafari()) setShowIosHint(true);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  if (hidden || isStandalone()) return null;
  if (!deferred && !showIosHint) return null;
  if (!ready || typing || modalOpen) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {}
    setHidden(true);
  };

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt().catch(() => {});
    const choice = await deferred.userChoice.catch(() => null);
    if (choice?.outcome === 'accepted') setHidden(true);
    setDeferred(null);
  };

  return (
    <div
      dir="rtl"
      className="fixed bottom-24 inset-x-4 z-[90] mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-[#153D35]/15 bg-white/95 p-3 shadow-xl backdrop-blur"
      role="dialog"
      aria-label="تثبيت تطبيق سوقنا"
    >
      <img src="/pwa/icon-192.png" alt="" className="h-10 w-10 rounded-xl" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-[#153D35]">ثبّت تطبيق سوقنا</p>
        <p className="truncate text-xs text-[#4b5551]">
          {deferred ? 'وصول أسرع من شاشتك الرئيسية' : 'من قائمة المشاركة في Safari اختر «إضافة إلى الشاشة الرئيسية»'}
        </p>
      </div>
      {deferred ? (
        <button
          type="button"
          onClick={install}
          className="flex items-center gap-1 rounded-full bg-[#153D35] px-4 py-2 text-sm font-semibold text-white"
        >
          <Download className="h-4 w-4" />
          تثبيت
        </button>
      ) : null}
      <button type="button" onClick={dismiss} aria-label="إغلاق" className="rounded-full p-1 text-[#4b5551] hover:bg-black/5">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
