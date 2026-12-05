import { useEffect, useRef } from 'react';
import { setTurnstileToken, turnstileSiteKey } from '../../lib/turnstile';

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id?: string) => void;
  remove: (id?: string) => void;
};

/** Human check on signup. Renders nothing until VITE_TURNSTILE_SITE_KEY is set, so it is safe to ship early. */
export function TurnstileWidget() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!turnstileSiteKey || !ref.current) return;
    let widgetId: string | undefined;
    let cancelled = false;
    const mount = () => {
      const api = (window as unknown as { turnstile?: TurnstileApi }).turnstile;
      if (cancelled || !api || !ref.current) return;
      widgetId = api.render(ref.current, {
        sitekey: turnstileSiteKey,
        language: 'ar',
        callback: (t: string) => setTurnstileToken(t),
        'expired-callback': () => setTurnstileToken(''),
        'error-callback': () => setTurnstileToken(''),
      });
    };
    if ((window as unknown as { turnstile?: TurnstileApi }).turnstile) {
      mount();
    } else {
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.async = true;
      s.onload = mount;
      document.head.appendChild(s);
    }
    return () => {
      cancelled = true;
      setTurnstileToken('');
      const api = (window as unknown as { turnstile?: TurnstileApi }).turnstile;
      if (widgetId && api) api.remove(widgetId);
    };
  }, []);
  if (!turnstileSiteKey) return null;
  return <div ref={ref} className="flex justify-center" data-testid="turnstile" />;
}
