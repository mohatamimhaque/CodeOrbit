const GA_MEASUREMENT_ID = "G-P87M1L85W2";

type Gtag = (...args: unknown[]) => void;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: Gtag;
  }
}

let initialized = false;

function initializeGoogleAnalytics(): void {
  if (initialized) return;
  initialized = true;

  window.dataLayer = window.dataLayer || [];
  const gtag: Gtag = function () {
    window.dataLayer?.push(arguments);
  };
  window.gtag = gtag;
  gtag("js", new Date());
  gtag("config", GA_MEASUREMENT_ID, { send_page_view: false });

  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
  document.head.appendChild(script);
}

export function trackPageView(pathname: string): void {
  initializeGoogleAnalytics();
  window.gtag?.("event", "page_view", {
    page_path: pathname,
    page_location: new URL(pathname, window.location.origin).href,
    page_title: document.title,
  });
}
