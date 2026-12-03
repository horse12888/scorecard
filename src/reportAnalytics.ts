export const CONSENT_KEY = 'impulse_analytics_consent';
const GA4_ID = 'G-8F2VD8X89M';
const REPORT_ORIGIN = 'https://report.davidedileo.it';
const PUBLIC_SITE = 'https://davidedileo.it';
const analyticsDisabledKey = 'ga-disable-G-8F2VD8X89M';

export type ReportConsent = 'yes' | 'no' | null;
type ReportEvent = 'page_view' | 'report_view' | 'pdf_download' | 'click_kit' | 'click_review' | 'share';
type AnalyticsWindow = Window & {
  dataLayer?: IArguments[];
  gtag?: (...args: unknown[]) => void;
  impulseReportAnalyticsLoaded?: boolean;
  [analyticsDisabledKey]?: boolean;
};

export function readConsent(): ReportConsent {
  try {
    const consent = localStorage.getItem(CONSENT_KEY);
    return consent === 'yes' || consent === 'no' ? consent : null;
  } catch {
    return null;
  }
}

export function isReportAnalyticsAllowed(isTest: boolean): boolean {
  const url = new URL(window.location.href);
  return url.origin === REPORT_ORIGIN && !isTest && url.searchParams.get('test') !== '1'
    && !url.searchParams.get('id')?.startsWith('imp_test_')
    && !document.cookie.split(';').some(cookie => cookie.trim() === 'impulse_analytics_excluded=1');
}

function sanitizedReferrer(value: string): string {
  try {
    const url = new URL(value);
    if (url.origin === PUBLIC_SITE && ['/assessment', '/scorecard', '/scorecard-landing'].includes(url.pathname)) {
      return PUBLIC_SITE + url.pathname;
    }
    if (url.origin === REPORT_ORIGIN) return REPORT_ORIGIN + '/';
  } catch {
    // A direct opening has no referrer.
  }
  return '';
}

function measurementContext() {
  return {
    page_location: REPORT_ORIGIN + '/',
    page_referrer: sanitizedReferrer(document.referrer),
    page_title: 'Report IMPULSE'
  };
}

export function setGoogleAnalyticsDisabled(disabled: boolean): void {
  (window as AnalyticsWindow)[analyticsDisabledKey] = disabled;
}

export function startGoogleAnalytics(): void {
  if (readConsent() !== 'yes' || !isReportAnalyticsAllowed(false)) return;
  const browser = window as AnalyticsWindow;
  setGoogleAnalyticsDisabled(false);
  if (browser.impulseReportAnalyticsLoaded) return;

  browser.impulseReportAnalyticsLoaded = true;
  browser.dataLayer = browser.dataLayer || [];
  browser.gtag = function () { browser.dataLayer!.push(arguments); };
  browser.gtag('consent', 'default', {
    analytics_storage: 'denied',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied'
  });
  browser.gtag('consent', 'update', { analytics_storage: 'granted' });
  browser.gtag('js', new Date());
  browser.gtag('config', GA4_ID, {
    ...measurementContext(),
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false
  });

  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA4_ID;
  document.head.appendChild(script);
}

export function trackReportEvent(event: ReportEvent, placement?: 'primary' | 'alternative'): boolean {
  const browser = window as AnalyticsWindow;
  if (readConsent() !== 'yes' || browser[analyticsDisabledKey] || !browser.gtag || !isReportAnalyticsAllowed(false)) {
    return false;
  }
  browser.gtag('event', event, {
    ...measurementContext(),
    ...(placement ? { placement } : {})
  });
  return true;
}
