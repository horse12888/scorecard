import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import {
  CONSENT_KEY,
  isReportAnalyticsAllowed,
  setGoogleAnalyticsDisabled,
  startGoogleAnalytics,
  trackReportEvent,
} from '../src/reportAnalytics.ts';

const originalGlobals = new Map(
  ['window', 'document', 'localStorage'].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)])
);

function useReport(url = 'https://report.davidedileo.it/?id=test-reference&result=fixture-data') {
  const values = new Map<string, string>();
  const scripts: { src?: string }[] = [];
  const browser = {
    location: new URL(url),
    dataLayer: [] as IArguments[],
  };
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: browser },
    localStorage: {
      configurable: true,
      value: { getItem: (name: string) => values.get(name) ?? null },
    },
    document: {
      configurable: true,
      value: {
        cookie: '',
        referrer: 'https://davidedileo.it/scorecard?q1=2&leadId=fixture-lead#private',
        head: { appendChild: (element: { src?: string }) => scripts.push(element) },
        createElement: () => ({}),
      },
    },
  });
  return { values, scripts, browser };
}

afterEach(() => {
  for (const [name, descriptor] of originalGlobals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

test('Blocks the Google tag before consent and on refusal', () => {
  const { values, scripts } = useReport();
  startGoogleAnalytics();
  assert.equal(trackReportEvent('report_view'), false);
  values.set(CONSENT_KEY, 'no');
  startGoogleAnalytics();
  assert.equal(scripts.length, 0);
});

test('Queues only sanitized location and referrer, with one tag load', () => {
  const { values, scripts, browser } = useReport();
  values.set(CONSENT_KEY, 'yes');
  startGoogleAnalytics();
  startGoogleAnalytics();
  assert.equal(trackReportEvent('report_view'), true);
  assert.equal(trackReportEvent('click_kit', 'primary'), true);

  const commands = browser.dataLayer.map(args => Array.from(args));
  assert.equal(scripts.length, 1);
  assert.equal(commands[0][0], 'consent');
  assert.equal(commands[1][0], 'consent');
  assert.equal(commands[3][0], 'config');
  assert.deepEqual(commands[3][2], {
    page_location: 'https://report.davidedileo.it/',
    page_referrer: 'https://davidedileo.it/scorecard',
    page_title: 'Report IMPULSE',
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
  assert.doesNotMatch(JSON.stringify(commands), /test-reference|fixture-data|fixture-lead|q1|#private/);
  assert.deepEqual(commands.at(-1)?.slice(0, 2), ['event', 'click_kit']);
});

test('Revocation blocks events immediately, even before storage is updated', () => {
  const { values, browser } = useReport();
  values.set(CONSENT_KEY, 'yes');
  startGoogleAnalytics();
  const count = browser.dataLayer.length;
  setGoogleAnalyticsDisabled(true);
  assert.equal(trackReportEvent('pdf_download'), false);
  assert.equal(browser.dataLayer.length, count);
});

test('The exclusion shared with davidedileo.it overrides saved analytics consent', () => {
  const { values, scripts } = useReport();
  values.set(CONSENT_KEY, 'yes');
  document.cookie = 'preference=dark; impulse_analytics_excluded=1; other=1';
  assert.equal(isReportAnalyticsAllowed(false), false);
  startGoogleAnalytics();
  assert.equal(trackReportEvent('report_view'), false);
  assert.equal(scripts.length, 0);
});

test('Excludes staging and test reports from the production stream', () => {
  const { values, scripts } = useReport('https://report.davidedileo.it/?id=imp_test_123');
  values.set(CONSENT_KEY, 'yes');
  startGoogleAnalytics();
  assert.equal(scripts.length, 0);
  assert.equal(isReportAnalyticsAllowed(true), false);
  useReport('https://example.test/?id=ordinary-reference');
  assert.equal(isReportAnalyticsAllowed(false), false);
  useReport('https://report.davidedileo.it/?test=1');
  assert.equal(isReportAnalyticsAllowed(false), false);
});
