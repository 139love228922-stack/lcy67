const KEY = "grok-auth.bearer-token";

function previewHost() {
  return typeof location !== "undefined" && location.hostname.endsWith(".grok-sandbox.com");
}

if (previewHost()) {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && !sessionStorage.getItem(KEY)) sessionStorage.setItem(KEY, saved);
  } catch {
    /* ignore */
  }
}

export function syncKeptSession(signedIn: boolean) {
  if (!previewHost()) return;
  try {
    if (signedIn) {
      const token = sessionStorage.getItem(KEY);
      if (token) localStorage.setItem(KEY, token);
    } else {
      localStorage.removeItem(KEY);
    }
  } catch {
    /* ignore */
  }
}
