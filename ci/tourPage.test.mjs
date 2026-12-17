// 체험형 대시보드 — 파일 검사기, 응답 헤더, 주소 하나만 열리는지, 글 링크 (WL:rDCaIHUQ9tfccHHEkK8c)
import '../pipeline/src/lib/test-net-block.mjs';   // 시험 중 이 컴퓨터 밖으로 나가는 연결 막기
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import express from 'express';
import { checkTourPage } from './tour-page-check.mjs';
import { all, cells, inState, one, parse, text } from './tour-page-read.mjs';
import { TOUR_FILE, TOUR_PATH, scriptHash, tourHandler, tourHeaders } from '../src/data/tourPage.mjs';
import { tourLinkProps } from '../src/data/tourPath.mjs';

const BACK = '/builders-log/ai-agents-roles-and-dashboard';
const root = new URL('../', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, root), 'utf8');
const page = (body, head = '') => `<!doctype html>\n<html lang="ko"><head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><title>t</title>${head}</head><body>${body}</body></html>`;

test('실제 파일이 검사를 통과한다', () => assert.deepEqual(checkTourPage(read(TOUR_FILE), { back: BACK }), []));

test('검사기 — 허용한 것은 통과', () => {
  const ok = page('<input type="radio" name="t" id="dash-demo-a" checked><label for="dash-demo-a">작업</label><a href="#dash-demo-a">가기</a><a href="/builders-log/x">글로</a><svg width="10" height="4" aria-hidden="true"><rect class="dash-demo-bar" width="50%" height="4" rx="2"/></svg><button type="button" disabled>다음</button>',
    '<style>.dash-demo-bar{fill:red}@font-face{font-family:a;src:url(data:font/woff2;base64,AAAA)}</style><script>document.querySelector("label").focus();</script>');
  assert.deepEqual(checkTourPage(ok, { back: '/builders-log/x' }), []);
});

test('검사기 — 하나라도 있으면 걸린다', () => {
  const bad = {
    '틀': '<iframe></iframe>', '양식': '<form></form>', '그림 태그': '<img src="x">', '주석': '<!-- 메모 -->', '이벤트 속성': '<p onclick="x">a</p>', 'data 속성': '<p data-id="1">a</p>', 'data-k 속성': '<p data-k="1">a</p>',
    '글 입력': '<input type="text">', '바깥 링크': '<a href="https://example.com">a</a>', '다른 안쪽 링크': '<a href="/other">a</a>', 'js 링크': '<a href="javascript:x">a</a>', '끊긴 링크': '<a href="#dash-demo-none">a</a>',
    '클래스': '<p class="other">a</p>', '숨은 글자 속 이름': '<p aria-label="Firestore 읽기">a</p>', '이메일': '<p>a@example.test</p>', '작업 번호': '<p>WL:abc</p>', '경로': '<p>/Users/a/b</p>', '안쪽 주소': '<p>/api/x</p>',
    '짝': '<p>a', '새로고침': '<meta http-equiv="refresh" content="0">', '따옴표 없는 속성': '<p class=x>a</p>', '스타일 주소': '<p style="background:url(/a.png)">a</p>', '뺀 글': '<p>운영 체계</p>',
  };
  for (const [name, body] of Object.entries(bad)) assert.notDeepEqual(checkTourPage(page(body)), [], name);
  for (const js of ['fetch("a")', 'document.cookie', 'localStorage.a', 'location.hash', 'a.innerHTML=1', 'eval("1")', 'window.open()', 'parent.postMessage(1)', 'sessionStorage.a', '/* 메모 */']) {
    assert.notDeepEqual(checkTourPage(page('', `<script>${js}</script>`)), [], js);
  }
  assert.notDeepEqual(checkTourPage(page('', '<script>a()</script><script>b()</script>')), [], '스크립트 둘');
  assert.notDeepEqual(checkTourPage(page('', '<style>@import "a";</style>')), [], 'import');
  for (const css of ['/* 메모 */', '.dash-demo-a{color:red;/* 메모 */}', '.dash-demo-a{color:red}/**/', '@media print{/* 메모 */}']) assert.deepEqual(checkTourPage(page('', `<style>${css}</style>`)), ['스타일: 주석'], css);
  assert.notDeepEqual(checkTourPage(page('').replace('noindex', 'index')), [], 'noindex');
  assert.notDeepEqual(checkTourPage(page(''), { back: '/builders-log/x' }), [], '돌아가는 링크 없음');
});

test('헤더 — 스크립트가 없으면 막고, 있으면 그 해시만 연다', () => {
  const none = tourHeaders(page(''))['Content-Security-Policy'];
  assert.equal(none, "sandbox allow-popups allow-popups-to-escape-sandbox; default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  const js = 'document.title;\n// 가', html = page('', `<script>${js}</script>`);
  assert.equal(scriptHash(html), `sha256-${createHash('sha256').update(js).digest('base64')}`);
  const csp = tourHeaders(html)['Content-Security-Policy'];
  assert.match(csp, /^sandbox [^;]*\ballow-scripts;/);
  assert.ok(csp.includes(`script-src '${scriptHash(html)}';`));
  assert.ok(!/allow-same-origin|script-src[^;]*unsafe-inline/.test(csp));
});

test('주소 — 정해 둔 하나만 열린다', async () => {
  const app = express(), html = read(TOUR_FILE);
  app.use(tourHandler(html, TOUR_PATH));
  app.use((req, res) => res.status(404).send('없음'));
  const srv = app.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  const ask = (path, method = 'GET') => new Promise((ok, no) => http.request({ host: '127.0.0.1', port: srv.address().port, path, method }, (r) => { let b = ''; r.setEncoding('utf8'); r.on('data', (c) => { b += c; }).on('end', () => ok({ status: r.statusCode, headers: r.headers, body: b })); }).on('error', no).end());
  try {
    const got = await ask(`${TOUR_PATH}?a=1`);
    assert.equal(got.status, 200);
    assert.equal(got.body, html);
    for (const [k, v] of Object.entries(tourHeaders(html))) assert.equal(got.headers[k.toLowerCase()], v, k);
    assert.match(got.headers['content-type'], /^text\/html; charset=utf-8/);
    assert.equal((await ask(TOUR_PATH, 'HEAD')).status, 200);
    assert.equal((await ask(TOUR_PATH, 'POST')).status, 405);
    for (const p of [`${TOUR_PATH}/`, `/${TOUR_PATH}`, TOUR_PATH.toUpperCase(), TOUR_PATH.replace('.html', '%2ehtml'), TOUR_PATH.replace('.html', ''), '/samples/', '/samples/../samples/dashboard.htm', `/x/..${TOUR_PATH}`, '/src/data/tourPage.html', '/tourPage.html']) assert.equal((await ask(p)).status, 404, p);
  } finally { srv.close(); }
});

test('연결 — 정적 파일보다 앞, 공개 폴더와 색인 목록에는 없다', () => {
  const server = read('server.mjs');
  assert.ok(server.indexOf('app.use(tourHandler(') > 0 && server.indexOf('app.use(tourHandler(') < server.indexOf('app.use(express.static('));
  assert.ok(!fs.existsSync(new URL(`public${TOUR_PATH}`, root)));
  for (const f of ['public/robots.txt', 'public/llms.txt', 'ci/llms-txt.mjs', 'src/data/seoMeta.mjs']) if (fs.existsSync(new URL(f, root))) assert.ok(!read(f).includes(TOUR_PATH), f);
  assert.equal(server.includes(TOUR_PATH), false);   // 사이트맵을 포함해 서버 코드에 주소를 따로 적지 않는다
});

test('글의 링크 — 이 페이지만 새 창', () => {
  assert.deepEqual(tourLinkProps(TOUR_PATH), { target: '_blank', rel: 'noopener' });
  for (const h of ['/relearn', 'https://example.com', '#a', undefined, `${TOUR_PATH}x`]) assert.deepEqual(tourLinkProps(h), {});
  assert.match(read('src/pages/BuildersLogDetail.jsx'), /\{\.\.\.tourLinkProps\(rest\.href\)\}/);
});

/* ── 숫자가 서로 맞는지 ── 크기 넷(넓은 PC·PC·태블릿·휴대폰) × 상태 셋. 값을 따로 적어 두지 않고, 화면의 글자끼리 맞춰 본다 */
const num = (t) => Number(String(t).replace(/[^\d.]/g, ''));
const sum = (a) => a.reduce((x, y) => x + y, 0);
const tree = parse(read(TOUR_FILE));
function screen(lay, state) {
  const a = inState(one(tree, `.lay-${lay}`), state), area = (k) => all(one(a, `#${lay}-${k}`), '.body')[0];
  const tiles = one(a, '.strip').kids.map((li) => { const b = one(one(li, '.body'), '.btn'); return { value: text(one(b, 'strong')).replace(/[!×✓•]/g, ''), note: text(one(b, 'small')), tone: b.cls.find((c) => /^is-/.test(c)) }; });
  return { a, area, tiles };
}
/* 넓은 화면의 표는 날짜가 가로, 휴대폰의 표는 세로다. 어느 쪽이든 [날짜][항목] 으로 돌려준다 */
function daily(box) {
  const ht = all(box, '.ht')[0], t = ht || all(box, '.vt')[0], body = one(t, 'tbody').kids.map(cells);
  return ht ? body[0].slice(1).map((_, i) => body.map((row) => row[i + 1])) : body.map((row) => row.slice(2));
}
const LAYS = ['x', 'l', 'm', 's'], STATES = ['warn', 'good', 'lost'];
const each = (fn) => LAYS.forEach((l) => STATES.forEach((s) => fn(screen(l, s), `${l} ${s}`, s, l)));

test('숫자 — 날짜 지난 일과 작업 현황', () => each(({ area, tiles }, at, state) => {
  const work = area('work');
  if (state === 'lost') {
    assert.equal(tiles[0].value, '–', at); assert.equal(tiles[1].value, '–', at);
    assert.match(text(work), /작업을 불러오지 못했습니다0건이라는 뜻이 아닙니다/, at);
    assert.equal(all(work, 'table').length + all(work, '.rows').length, 0, at);
    return;
  }
  const days = daily(work).map(([d, l]) => [num(d), num(l)]), past = days.slice(0, 6), week = days.slice(0, 7), today = days[6];
  assert.equal(days.length, 14, at);
  const late = all(one(work, '.dw-list'), '.is-warn').length, left = sum(past.map((d) => d[1]));
  assert.equal(num(tiles[0].value), left, at); assert.equal(late, left, at);
  assert.equal(tiles[0].tone === 'is-warn', left > 0, at);
  const head = all(one(work, '.dw-days'), '.sh').map(text)[0].match(/진행 중 ?(\d+) ?· 오늘 완료 ?(\d+) ?\/ 오늘 작업 (\d+)/);
  assert.ok(head, at); assert.equal(+head[2], today[0], at); assert.equal(+head[3], today[0] + today[1], at);
  const total = sum(week.flat()), shares = all(work, '.dw-share');
  assert.equal(shares.length, 3, at);
  for (const box of shares) {
    assert.equal(num(text(one(box, '.sh')).match(/최근 7일 (\d+)건/)[1]), total, at);
    const rows = all(one(box, '.rows'), 'li').map((li) => [num(text(one(li, 'small'))), num(text(one(li, 'em')))]);
    assert.equal(sum(rows.map((x) => x[0])), total, at);
    for (const [n, pct] of rows) assert.equal(pct, Math.round((n / total) * 100), `${at} ${n}건`);
  }
}));

test('숫자 — 자동화, 메일, AI 호출, 체험 한도', () => each(({ area, tiles }, at, state) => {
  const today = one(one(area('jobs'), '.dj'), 'tbody').kids.map((tr) => all(one(tr, '.dj-grid'), 'i'));
  for (const row of today) assert.equal(row.length, 14, at);
  const off = today.filter((row) => !row.at(-1).cls.includes('is-ok')).length;
  assert.equal(num(tiles[3].value), off, at); assert.equal(tiles[3].tone !== 'is-ok', off > 0, at);
  for (const tr of one(one(area('jobs'), '.dj'), 'tbody').kids) {
    const bad = all(one(tr, '.dj-grid'), 'i').some((c) => !c.cls.includes('is-ok'));
    assert.equal(text(one(tr, '.dj-why')) !== '없음', bad, `${at} ${text(tr.kids[0])}`);
  }
  const sent = all(one(area('relearn'), '.fig'), 'div').map(text).find((t) => /발송/.test(t));
  assert.ok(sent, at);
  assert.equal(tiles[4].value === '–', state === 'lost', at); assert.equal(/–/.test(sent), state === 'lost', `${at} ${sent}`);
  if (state !== 'lost') assert.equal(tiles[4].tone, num(tiles[4].value) ? 'is-bad' : 'is-ok', at);
  if (num(tiles[4].value)) assert.ok(tiles[4].note.includes(`${num(tiles[4].value)}통`), at);
  const calls = daily(area('ai'));
  assert.equal(num(tiles[5].value), num(calls.at(-1)[2]), at);
  const meters = all(one(area('ai'), '.da-meters'), 'em').map((e) => num(text(one(e, 'b'))));
  assert.deepEqual(meters.slice(0, 2), calls.at(-1).slice(0, 2).map(num), at);
  const trial = text(area('ai')), soon = +trial.match(/곧 다 쓸 사람(\d+)/)[1], done = +trial.match(/다 쓴 사람(\d+)/)[1];
  assert.equal(num(tiles[6].value), soon + done, at); assert.equal(tiles[6].tone === 'is-warn', soon + done > 0, at);
}));

test('숫자 — 합계 줄과 휴대폰 탭 표시', () => each(({ a, area, tiles }, at, state, lay) => {
  for (const k of ['token', 'content']) for (const day of daily(area(k))) {
    const v = day.map(num), at2 = `${at} ${k} ${day}`;
    if (k === 'content') assert.equal(v[0] + v[1], v[2], at2);
    else assert.ok(Math.abs(sum(v.slice(0, -1)) - v.at(-1)) <= 2, at2);   // 반올림해서 보여 주는 값
  }
  if (lay !== 's' && lay !== 'm') return;   // 탭형(태블릿·휴대폰)
  const mark = (k) => all(one(a, `.t-${k}`), '.mark').length > 0;
  assert.equal(mark('work'), state === 'lost' || num(tiles[0].value) > 0, at);
  assert.equal(mark('ops'), num(tiles[3].value) + num(tiles[6].value) > 0, at);
  assert.equal(mark('content') || mark('use'), false, at);
}));

test('상태 — 모두 정상에는 빨강·주황 칸이 없고, 첫 화면은 문제 있음이다', () => {
  for (const l of LAYS) {
    assert.deepEqual(screen(l, 'good').tiles.filter((t) => /warn|bad/.test(t.tone)), [], l);
    assert.ok(screen(l, 'warn').tiles.some((t) => t.tone === 'is-bad'), l);
  }
  assert.deepEqual(all(tree, 'input').filter((i) => 'checked' in i.at).map((i) => i.at.id), ['dash-demo-st-warn', 'dash-demo-guide']);
});

test('안내 — 크기마다 열네 개, 영어·일본어 안내에는 lang', () => {
  for (const l of LAYS) {
    const a = inState(one(tree, `.lay-${l}`), 'warn');
    assert.deepEqual(all(a, '.num').map(text).sort((x, y) => x - y), Array.from({ length: 14 }, (_, i) => String(i + 1)), l);
    assert.equal(all(a, '.dock').length, 14, l);
  }
  assert.deepEqual(one(tree, '.lang').kids.filter((k) => k.tag).map((k) => k.at.lang), ['en', 'ja']);
});

test('못 불러옴 — 다시 불러오기는 처음 상황으로 돌리고, 바뀐 상황은 읽어 준다', () => {
  for (const l of LAYS) {
    const retry = all(screen(l, 'lost').area('work'), 'label').filter((x) => text(x) === '다시 불러오기');
    assert.deepEqual(retry.map((x) => x.at.for), ['dash-demo-st-warn'], l);
  }
  const live = all(tree, 'div').filter((d) => d.at.role === 'status' && all(d, '.note-line').length);
  assert.equal(live.length, 1);
  for (const s of STATES) assert.equal(all(inState(live[0], s), 'p').length, 1, s);
});

test('넓은 배치의 자동화 격자는 마지막 날짜를 숫자로 적는다', () => {
  for (const [l, last] of [['x', '21'], ['l', '오늘'], ['m', '오늘'], ['s', '오늘']]) for (const s of STATES) assert.equal(text(all(all(screen(l, s).area('jobs'), '.is-head')[0], 'i').at(-1)), last, `${l} ${s}`);
});

/* QC 1차 관찰(12/17, WL:rDCaIHUQ9tfccHHEkK8c) — 배치 구간·닫기 자리·안내 다시 켜기 */
const html = read(TOUR_FILE);
test('배치 — 넷이 겹치거나 빈 구간 없이 휴대폰 ~699 · 태블릿 700~1199 · PC 1200~1439 · 넓은 PC 1440~', () => {
  const css = html.slice(html.indexOf('<style'), html.indexOf('</style>'));
  for (const rule of ['@media (min-width:1440px){.dash-demo-lay-x{display:block}}',
    '@media (min-width:1200px) and (max-width:1439.98px){.dash-demo-lay-l{display:block}',
    '@media (min-width:700px) and (max-width:1199.98px){.dash-demo-lay-m{display:block}',
    '@media (max-width:699.98px){.dash-demo-lay-s{display:block}']) assert.ok(css.includes(rule), rule);
  assert.equal(one(tree, '.lay-m').kids[0].at.class, 'dash-demo-board dash-demo-is-m');   // 실제 대시보드 768 폭(탭형) 조각
  assert.equal(all(one(tree, '.lay-m'), '.tab').length, 4);
});

test('닫기 — 영역 칸의 닫기 앵커는 칸과 같은 자리에 멈추고, 안내를 켜 두면 아래 여백을 늘 둔다', () => {
  const css = html.slice(html.indexOf('<style'), html.indexOf('</style>'));
  assert.ok(css.includes('.dash-demo-slot{position:relative;min-width:0;scroll-margin-top:16px}'));
  assert.ok(css.includes('.dash-demo-slot>.dash-demo-anchor{scroll-margin-top:16px}'));
  assert.equal((css.match(/\.dash-demo-page:has\(#dash-demo-guide:checked\)\{padding-bottom:(46|50)vh\}/g) || []).length, 2);   // 안내 켬이면 늘 아래 여백
  for (const l of LAYS) for (const d of all(inState(one(tree, `.lay-${l}`), 'warn'), '.dock')) {
    const close = all(d, 'a').find((a) => text(a) === '닫기');
    assert.match(close.at.href, new RegExp(`^#dash-demo-${l}-[a-z0-9]+-x$`), l);
  }
});

test('안내 끄고 이동 — 끔일 때는 빈 앵커로만 가서, 다시 켜도 화면 밖 안내가 열리지 않는다', () => {
  const css = html.slice(html.indexOf('<style'), html.indexOf('</style>'));
  assert.ok(css.includes('.dash-demo-jump-off,.dash-demo-page:has(#dash-demo-guide:not(:checked)) .dash-demo-jump:not(.dash-demo-jump-off){display:none}'));
  assert.ok(css.includes('.dash-demo-page:has(#dash-demo-guide:not(:checked)) .dash-demo-jump-off{display:block}'));
  for (const l of LAYS) {
    const jumps = all(inState(one(tree, `.lay-${l}`), 'warn'), '.jump');
    const on = jumps.filter((j) => !/jump-off/.test(j.at.class)), off = jumps.filter((j) => /jump-off/.test(j.at.class));
    assert.equal(on.length, 4, l); assert.equal(off.length, 4, l);
    assert.deepEqual(off.map((j) => j.at.href), on.map((j) => `${j.at.href}-x`), l);
    assert.deepEqual(off.map((j) => j.at['aria-label']), on.map((j) => j.at['aria-label']), l);
  }
});

/* QC 2차 관찰(12/17, WL:rDCaIHUQ9tfccHHEkK8c) — 차트는 칸 폭에 가까운 폭으로 다시 그린 벌 중 하나만 보인다(축 글자 11~13px, 높이 과대 방지) */
test('차트 폭 사다리 — 칸 폭 이하 가장 넓은 벌 하나만 보이고, 배율은 1~1.085 안이다', () => {
  const css = html.slice(html.indexOf('<style'), html.indexOf('</style>'));
  assert.ok(css.includes('.dash-demo-box:has(.dash-demo-cv){container-type:inline-size}.dash-demo-cv{display:block}.dash-demo-cv~.dash-demo-cv{display:none}'));
  const rule = new Map([...css.matchAll(/@container \(min-width:(\d+)px\)\{\.dash-demo-box:has\(\.dash-demo-cv-(\d+)\) \.dash-demo-cv\{display:none\}\.dash-demo-box:has\(\.dash-demo-cv-\2\) \.dash-demo-cv-\2\{display:block\}\.dash-demo-box:has\(\.dash-demo-cv-\2\) col:first-child\{width:calc\(var\(--cv-lab\) \/ \1 \* 100%\)\}\}/g)].map((m) => [m[2], Number(m[1])]));
  assert.equal((css.match(/@container/g) || []).length, rule.size);   // 모양이 다른 규칙은 없다
  const ws = [...rule.values()].sort((a, b) => a - b);
  ws.slice(1).forEach((w, i) => assert.ok(w / ws[i] <= 1.085, `${ws[i]}→${w}`));   // 이웃한 벌의 폭 차이는 8%(반올림 포함 8.5%) 이하
  const boxes = html.split('<div class="dash-demo-box').slice(1).map((b) => [...b.matchAll(/<svg class="dash-demo-chart dash-demo-cv dash-demo-cv-(\d+)" viewBox="0 0 (\d+) \d+"/g)]).filter((v) => v.length);
  assert.ok(boxes.length > 0);
  for (const v of boxes) {
    const w = v.map((m) => Number(m[2]));
    assert.deepEqual(w, [...w].sort((a, b) => a - b));   // 좁은 벌이 앞(기본으로 보이는 것)
    assert.equal(new Set(w).size, w.length);
    for (const m of v.slice(1)) assert.equal(rule.get(m[1]), Number(m[2]), `cv-${m[1]}`);   // 그 폭 이상일 때만 바뀐다
  }
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);   // 벌마다 그라데이션 id 를 따로 둔다
});
