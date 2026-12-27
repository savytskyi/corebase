import ENV from 'frontend/config/environment';

const TURNSTILE_SCRIPT_ID = 'cloudflare-turnstile-script';
let loadPromise;

export function getTurnstileSiteKey() {
  return ENV['APP']['turnstile_site_key'];
}

export function isTurnstileEnabled() {
  const siteKey = getTurnstileSiteKey();
  return siteKey !== null && siteKey !== undefined && siteKey !== '';
}

export function loadTurnstile() {
  if (!isTurnstileEnabled()) {
    return Promise.resolve(null);
  }

  if (window.turnstile !== null && window.turnstile !== undefined) {
    return Promise.resolve(window.turnstile);
  }

  if (loadPromise !== null && loadPromise !== undefined) {
    return loadPromise;
  }

  loadPromise = new Promise((resolve, reject) => {
    const existingScript = document.getElementById(TURNSTILE_SCRIPT_ID);
    if (existingScript !== null && existingScript !== undefined) {
      existingScript.addEventListener('load', () => resolve(window.turnstile));
      existingScript.addEventListener('error', () => {
        loadPromise = null;
        existingScript.remove();
        reject(new Error('Unable to load security check'));
      });
      return;
    }

    const script = document.createElement('script');
    script.id = TURNSTILE_SCRIPT_ID;
    script.src =
      'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(window.turnstile);
    script.onerror = () => {
      loadPromise = null;
      script.remove();
      reject(new Error('Unable to load security check'));
    };
    document.head.appendChild(script);
  });

  return loadPromise;
}

export async function renderTurnstile(element, options = {}) {
  if (!isTurnstileEnabled()) {
    return null;
  }

  const turnstile = await loadTurnstile();
  if (!element?.isConnected || turnstile === null || turnstile === undefined) {
    return null;
  }

  if (
    element.dataset.turnstileWidgetId !== null &&
    element.dataset.turnstileWidgetId !== undefined
  ) {
    return element.dataset.turnstileWidgetId;
  }

  const widgetId = turnstile.render(element, {
    sitekey: getTurnstileSiteKey(),
    callback: (token) => {
      if (options.onToken !== null && options.onToken !== undefined) {
        options.onToken(token);
      }
    },
    'expired-callback': () => {
      if (options.onToken !== null && options.onToken !== undefined) {
        options.onToken(null);
      }
    },
    'error-callback': () => {
      if (options.onToken !== null && options.onToken !== undefined) {
        options.onToken(null);
      }
      if (options.onError !== null && options.onError !== undefined) {
        options.onError();
      }
    },
  });

  element.dataset.turnstileWidgetId = widgetId;
  return widgetId;
}

export function resetTurnstile(widgetId) {
  if (
    widgetId !== null &&
    widgetId !== undefined &&
    window.turnstile !== null &&
    window.turnstile !== undefined
  ) {
    window.turnstile.reset(widgetId);
  }
}
