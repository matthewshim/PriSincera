// 메일 해지 링크 결과 화면 — 고정 문구·반사 금지·대체 해지 안내·Referrer/캐시 차단 (WL:FhvoNV7lgGbmvHyrXRho)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { renderUnsubPage, sendUnsubPage, unsubMailto, CONTACT_EMAIL, UNSUB_HEADERS, UNSUB_KINDS } from '../src/data/unsubPage.mjs';
import { escapeHtml } from '../src/data/inputGuards.mjs';
import { DIARY_NAME } from '../src/data/diaryBrand.mjs';

const FAILS = ['bad_request', 'invalid', 'error'];
const OKS = ['done', 'already'];

test('실패 화면 3종 — 원인 문구 + 대체 경로 ①계정 메뉴 ②문의 메일 + 영문 한 줄', () => {
  const lead = { bad_request: '잘못된 요청입니다.', invalid: '링크가 만료되었거나 올바르지 않습니다.', error: '처리 중 오류가 발생했습니다.' };
  const en = { bad_request: 'Invalid request.', invalid: 'This link has expired or is invalid.', error: 'Something went wrong.' };
  for (const k of FAILS) {
    const h = renderUnsubPage(k);
    assert.ok(h.includes(lead[k]), k);
    assert.ok(h.includes('계정 메뉴에서 「해지」'), k);
    assert.ok(h.includes(`>${CONTACT_EMAIL}</a> 로 메일을 보내 주시면 해지해 드립니다.`), k);
    assert.match(h, new RegExp(`<p class="en" lang="en">${en[k].replace(/\./g, '\\.')} To unsubscribe, sign in to ${escapeHtml(DIARY_NAME).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} and choose`), k);
  }
  assert.ok(!renderUnsubPage('invalid').includes('유효하지 않은 요청입니다'));   // 옛 403 문구 교체
});

test('성공 화면 2종 — 문구 그대로, 대체 안내 없음', () => {
  assert.ok(renderUnsubPage('done').includes('구독이 성공적으로 해지되었습니다.'));
  assert.ok(renderUnsubPage('already').includes('이미 해지된 이메일이거나 존재하지 않는 이메일입니다.'));
  for (const k of OKS) { assert.ok(!renderUnsubPage(k).includes('class="help"'), k); assert.ok(!renderUnsubPage(k).includes('mailto:'), k); }
});

test('반사 금지 — 자유 문자열은 받지 않는다(모르는 종류는 오류 화면), 화면의 가변 부분은 사전 값뿐', () => {
  const evil = '<script>alert(1)</script>"victim@example.com';
  const h = renderUnsubPage(evil);
  assert.ok(!h.includes('<script>') && !h.includes('victim@example.com'));
  assert.ok(h.includes('처리 중 오류가 발생했습니다.'));
  assert.deepEqual(UNSUB_KINDS, ['bad_request', 'invalid', 'error', 'done', 'already']);
  // 화면에 나오는 이메일 모양 문자열은 문의 주소뿐
  for (const k of UNSUB_KINDS) {
    const emails = [...renderUnsubPage(k).matchAll(/[\w.+-]+@[\w-]+\.[\w.]+/g)].map((m) => m[0]);
    assert.ok(emails.every((x) => x === CONTACT_EMAIL), `${k}: ${emails}`);
  }
});

test('mailto — 제목만(「구독 해지 요청」), 본문·이메일·토큰 없음', () => {
  const m = unsubMailto();
  assert.equal(m, `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('구독 해지 요청')}`);
  assert.ok(!/body=|token|&/.test(m));
  for (const k of FAILS) assert.equal((renderUnsubPage(k).match(/href="mailto:[^"]*"/g) || []).length, 2, k);
});

test('문의 주소 = 개인정보 처리방침 보호책임자 문의처(ko·en·ja) = 지면 Connect 주소', () => {
  for (const loc of ['ko', 'en', 'ja']) {
    const body = JSON.parse(fs.readFileSync(`src/locales/${loc}.json`, 'utf8')).sitePrivacy.sections[7].body;
    const found = [...body.matchAll(/[\w.+-]+@[\w-]+\.[\w.]+/g)].map((m) => m[0]);
    assert.deepEqual(found, [CONTACT_EMAIL], loc);
  }
  assert.ok(fs.readFileSync('src/components/connect/ConnectSection.jsx', 'utf8').includes(`mailto:${CONTACT_EMAIL}`));
});

test('Referrer·캐시·색인 차단 — 응답 헤더, meta, 모든 링크 rel=noreferrer', () => {
  assert.deepEqual(UNSUB_HEADERS, { 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'Content-Type': 'text/html; charset=utf-8' });
  for (const k of UNSUB_KINDS) {
    const h = renderUnsubPage(k);
    assert.ok(h.includes('<meta name="referrer" content="no-referrer">'), k);
    assert.ok(h.includes('<meta name="robots" content="noindex">'), k);
    const links = h.match(/<a [^>]*>/g) || [];
    assert.ok(links.length >= 1, k);
    for (const a of links) assert.ok(a.includes('rel="noreferrer"'), `${k}: ${a}`);
  }
  // sendUnsubPage 가 헤더와 상태를 함께 건다
  const set = {}; let code; let body;
  const res = { setHeader: (k, v) => { set[k] = v; }, status: (c) => { code = c; return { send: (b) => { body = b; } }; } };
  sendUnsubPage(res, 403, 'invalid');
  assert.equal(code, 403); assert.deepEqual(set, UNSUB_HEADERS); assert.ok(body.includes('링크가 만료되었거나'));
});

test('server.mjs — 해지 GET 은 sendUnsubPage(고정 종류)만, 토큰 검증이 해지·상태 문구보다 먼저, 500 에 오류 상세 없음', () => {
  const src = fs.readFileSync('server.mjs', 'utf8');
  const i0 = src.indexOf("app.get('/api/unsubscribe'");
  const route = src.slice(i0, src.indexOf("app.post('/api/unsubscribe'", i0));
  const calls = [...route.matchAll(/sendUnsubPage\(([^)]*)\)/g)].map((m) => m[1]);
  assert.deepEqual(calls, ["res, 400, 'bad_request'", "res, 403, 'invalid'", "res, 200, 'done'", "res, 200, 'already'", "res, 500, 'error'"]);
  assert.ok(!/res\.(status\([^)]*\)\.)?send\(/.test(route.replace(/sendUnsubPage\([^)]*\)/g, '')), '직접 send 없음');
  assert.ok(route.indexOf('verifyUnsubToken(email, token)') < route.indexOf('removeSubscriber(email)'));
  assert.ok(route.indexOf("'invalid'") < route.indexOf("'already'"));
  assert.ok(!/renderUnsubPage/.test(src), '옛 렌더 함수 제거');
});
