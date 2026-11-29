let installed = false;

function report(message: string, stack?: string) {
  try {
    fetch('/api/log-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: String(message).slice(0, 500),
        stack: stack?.slice(0, 4000),
        url: window.location.href,
        userAgent: navigator.userAgent,
      }),
      // keepalive lets the report survive page unloads
      keepalive: true,
    }).catch(() => {});
  } catch {
    // reporting must never break the app
  }
}

export function reportError(message: string, stack?: string) {
  report(message, stack);
}

/** Hooks window error events once; safe to call at app startup. */
export function installErrorReporting() {
  if (installed) return;
  installed = true;
  window.addEventListener('error', (event) => {
    report(event.message || 'window.onerror', event.error?.stack);
  });
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason as { message?: string; stack?: string } | undefined;
    report(reason?.message || String(event.reason) || 'unhandledrejection', reason?.stack);
  });
}
