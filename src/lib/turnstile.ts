/** Cloudflare Turnstile token shared between the widget and the signup call. Inactive without a site key. */
let token = '';
export const turnstileSiteKey = ((import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) || '').trim();
export const setTurnstileToken = (t: string) => {
  token = t;
};
export const takeTurnstileToken = (): string => token;
