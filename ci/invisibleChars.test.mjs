// 보이지 않는 글자 허용 목록(WL:UMZcnklXAQaBlDZfOy7n)
// ja 구 단위 줄바꿈이 조사·조동사 앞에서 끊는 자리에만 U+2060(WORD JOINER)을 둔다.
// - locale JSON 안에서는 날것 금지, "\u2060" 이스케이프로만 적는다(리뷰·보안 점검에서 보이게).
// - 허용 목록 밖의 문자열이나 locale 밖의 파일에 U+200B~U+200D·U+2060·U+FEFF 가 새로 생기면 실패한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const INV = /[\u200B-\u200D\u2060\uFEFF]/g;
const LOCALES = ['ko', 'en', 'ja'];

/** 허용 목록 — 로케일:키 경로 → U+2060 개수. 이 표 밖은 0 이어야 한다 */
export const ALLOW = {
  'ja:sylphio.landing.freeFeatures[0]': 1,   // 言語に|よって異なります
  'ja:sylphio.landing.f7Desc': 1,            // （会話履歴）|から作り直せます
  'ja:waymark.modes.items[3].ex': 2,         // 「仕事」|ですか、「積み上げてきたもの」|ですか?
};

/** locale 밖 파일 — 이미 있던 것만 개수로 묶는다 */
export const FILE_BASELINE = {
  'src/data/tourPage.html': 38,              // 체험 안내 "×\u2060는·!\u2060가" 기호 뒤 조사 붙임(31f7b6b, 기존)
};

export function* strings(o, p = '') {
  if (typeof o === 'string') yield [p, o];
  else if (Array.isArray(o)) for (let i = 0; i < o.length; i++) yield* strings(o[i], `${p}[${i}]`);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) yield* strings(v, p ? `${p}.${k}` : k);
}

/** 파싱한 locale 들에서 보이지 않는 글자가 든 문자열 → 개수 */
export function invisibleInLocales(locs) {
  const out = {};
  for (const [l, obj] of Object.entries(locs)) {
    for (const [p, s] of strings(obj)) {
      const n = (s.match(INV) || []).length;
      if (n) out[`${l}:${p}`] = n;
    }
  }
  return out;
}

/** 원문(파싱 전)에 날것으로 든 보이지 않는 글자 수 */
export const rawCount = (s) => (s.match(INV) || []).length;

function walk(dir, acc = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, acc);
    else acc.push(p);
  }
  return acc;
}

const raw = Object.fromEntries(LOCALES.map((l) => [l, readFileSync(`src/locales/${l}.json`, 'utf8')]));

test('① locale 의 보이지 않는 글자는 허용 목록과 정확히 같다', () => {
  const locs = Object.fromEntries(LOCALES.map((l) => [l, JSON.parse(raw[l])]));
  assert.deepEqual(invisibleInLocales(locs), ALLOW);
});

test('② locale JSON 원문에는 날것이 없다 — 이스케이프로만 적는다', () => {
  for (const l of LOCALES) assert.equal(rawCount(raw[l]), 0, `${l}.json 에 날것의 보이지 않는 글자`);
  const esc = (raw.ja.match(/\\u2060/g) || []).length;
  assert.equal(esc, Object.values(ALLOW).reduce((a, b) => a + b, 0));
});

test('③ locale 밖 src 파일에 새로 생기지 않았다', () => {
  const found = {};
  for (const f of walk('src')) {
    if (f.startsWith('src/locales/') || /\.(png|jpe?g|webp|avif|gif|ico|woff2?|ttf|mp3|mp4)$/i.test(f)) continue;
    const n = rawCount(readFileSync(f, 'utf8'));
    if (n) found[f] = n;
  }
  assert.deepEqual(found, FILE_BASELINE);
});

test('④ 일부러 어긴 입력 — 허용 밖 문자열·날것을 잡는다', () => {
  assert.deepEqual(invisibleInLocales({ ja: { a: 'x\u200By', b: 'ok' } }), { 'ja:a': 1 });
  assert.equal(rawCount('{"a": "x\u2060y"}'), 1);
  assert.equal(rawCount('{"a": "x\\u2060y"}'), 0);
});
