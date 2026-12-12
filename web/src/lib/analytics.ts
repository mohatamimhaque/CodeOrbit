declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

export function trackPageView(pathname: string): void {
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({
    event: "codeorbit_page_view",
    page_path: pathname,
    page_location: new URL(pathname, window.location.origin).href,
    page_title: document.title,
  });
}
