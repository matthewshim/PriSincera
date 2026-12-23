// GA4 동의 기본값 — 수집이 줄기만 하는지 고정한다. WL:AK4DY8ySLwfX5MUqKAIe
import '../pipeline/src/lib/test-net-block.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONSENT_DENIED_REGIONS, DENIED_CONSENT, SIGNAL_OPTIONS, pushConsentDefault, gtagConfigOptions } from '../src/lib/gaConsent.js';

const EEA = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO'];

test('지역 목록: EEA 30 + 영국 + 스위스, 중복 없음, 두 글자 대문자', () => {
  assert.equal(CONSENT_DENIED_REGIONS.length, 32);
  assert.equal(new Set(CONSENT_DENIED_REGIONS).size, 32);
  for (const r of [...EEA, 'GB', 'CH']) assert.ok(CONSENT_DENIED_REGIONS.includes(r), r);
  for (const r of CONSENT_DENIED_REGIONS) assert.match(r, /^[A-Z]{2}$/);
  for (const r of ['KR', 'JP', 'US']) assert.ok(!CONSENT_DENIED_REGIONS.includes(r), r);
  assert.ok(Object.isFrozen(CONSENT_DENIED_REGIONS));
});

test('동의 기본값: 네 항목 모두 denied, 지역 한정, arguments 객체로 맨 앞에', () => {
  const w = { dataLayer: undefined };
  pushConsentDefault(w);
  assert.equal(w.dataLayer.length, 1);
  const cmd = w.dataLayer[0];
  assert.equal(Object.prototype.toString.call(cmd), '[object Arguments]');
  assert.equal(cmd[0], 'consent');
  assert.equal(cmd[1], 'default');
  const { region, ...states } = cmd[2];
  assert.deepEqual(states, { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
  assert.deepEqual(region, [...CONSENT_DENIED_REGIONS]);
  assert.deepEqual(DENIED_CONSENT, states);
});

test('기존 dataLayer 는 보존하고 뒤에 덧붙인다', () => {
  const w = { dataLayer: ['x'] };
  pushConsentDefault(w);
  assert.equal(w.dataLayer.length, 2);
  assert.equal(w.dataLayer[0], 'x');
});

test('config 옵션: 신호 둘 다 false, 내부 트래픽만 traffic_type', () => {
  assert.deepEqual(gtagConfigOptions(false), { allow_google_signals: false, allow_ad_personalization_signals: false });
  assert.deepEqual(gtagConfigOptions(true), { allow_google_signals: false, allow_ad_personalization_signals: false, traffic_type: 'internal' });
  assert.deepEqual(SIGNAL_OPTIONS, gtagConfigOptions(false));
});

test('줄기만 한다: granted·consent update·전 지역 기본값이 없다', () => {
  const src = readFileSync(new URL('../src/lib/gaConsent.js', import.meta.url), 'utf8').replace(/^\s*(\/\/|\*|\/\*\*).*$/gm, '');
  assert.doesNotMatch(src, /granted/);
  assert.doesNotMatch(src, /'update'|"update"/);
  assert.doesNotMatch(src, /:\s*true\b/);
  assert.match(src, /region:\s*\[\.\.\.CONSENT_DENIED_REGIONS\]/);
});

test('GoogleAnalytics.jsx: 동의 기본값이 initialize 보다 먼저, 옵션은 gtagConfigOptions 로만', () => {
  const jsx = readFileSync(new URL('../src/components/common/GoogleAnalytics.jsx', import.meta.url), 'utf8');
  const push = jsx.indexOf('pushConsentDefault();');
  const init = jsx.indexOf('ReactGA.initialize(');
  assert.ok(push > 0 && init > push, 'pushConsentDefault 가 initialize 앞');
  assert.equal(jsx.split('ReactGA.initialize(').length, 2, 'initialize 는 한 곳');
  assert.match(jsx, /ReactGA\.initialize\(measurementId, \{ gtagOptions: gtagConfigOptions\(isInternal\(\)\) \}\)/);
  assert.doesNotMatch(jsx, /granted|'consent'/);
});

test('src 전체에서 GA 초기화는 GoogleAnalytics.jsx 한 곳', () => {
  // git 없는 사본(ISO 관문 사본 등)에서도 돌도록 파일을 직접 걷는다 — ISO SEC-1223-19 권고
  const root = fileURLToPath(new URL('..', import.meta.url));
  const hits = [];
  const walk = (rel) => {
    for (const e of readdirSync(join(root, rel), { withFileTypes: true })) {
      const r = `${rel}/${e.name}`;
      if (e.isDirectory()) walk(r);
      else if (e.isFile() && /\.(jsx?|mjs|tsx?)$/.test(e.name) && readFileSync(join(root, r), 'utf8').includes('ReactGA.initialize')) hits.push(r);
    }
  };
  walk('src');
  assert.deepEqual(hits, ['src/components/common/GoogleAnalytics.jsx']);
});
