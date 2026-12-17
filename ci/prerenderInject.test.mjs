// 글 지면 정적 조각 주입 검증 (B1) — 2026-11-04 사고(홈 조각이 전 경로에 실림) 유형을 경로별로 막는다.
// 순수 함수 단위 테스트 + 빌드 산출물(dist/prerender)이 있으면 실제 조각으로 경로 검증.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stripLeadingTitle } from '../src/lib/mdTitle.js';
import { readdirSync, readFileSync as rf } from 'node:fs';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { seriesNavOf, chapterNavOf } from '../src/lib/articleNav.js';
import { normalizePath, pickFragmentFile, injectFragment } from '../src/data/prerenderInject.mjs';

const SHELL = '<html><body><div id="root"></div><script src="/a.js"></script></body></html>';
const frag = (route, body = '<h1>T</h1>') => `<div data-prerender-route="${route}" lang="ko">${body}</div>`;
const rootOf = (html) => html.slice(html.indexOf('<div id="root">'), html.indexOf('<script'));

test('경로 정규화 — 쿼리·해시·끝 슬래시를 버리고 루트는 /', () => {
  assert.equal(normalizePath('/builders-log/x?lang=en'), '/builders-log/x');
  assert.equal(normalizePath('/builders-log/x/'), '/builders-log/x');
  assert.equal(normalizePath('/?lang=ja'), '/');
  assert.equal(normalizePath('/a#h'), '/a');
});

test('정확 일치만 — 접두·하위 경로는 조각을 받지 않는다', () => {
  const m = { '/builders-log/x': { ko: 'bl/x.ko.html' }, '/builders-log': { ko: 'bl/_index.ko.html' } };
  assert.equal(pickFragmentFile(m, '/builders-log/x', 'ko'), 'bl/x.ko.html');
  assert.equal(pickFragmentFile(m, '/builders-log/x/extra', 'ko'), null);
  assert.equal(pickFragmentFile(m, '/builders-log/xy', 'ko'), null);
  assert.equal(pickFragmentFile(m, '/', 'ko'), null);
  assert.equal(pickFragmentFile(m, '/constructor', 'ko'), null); // 프로토타입 키에 속지 않는다
  assert.equal(pickFragmentFile(m, '/builders-log/x', 'ja'), 'bl/x.ko.html'); // 로케일 없으면 ko
  assert.equal(pickFragmentFile(null, '/builders-log/x', 'ko'), null);
});

test('조각의 data-prerender-route 가 요청 경로와 다르면 끼우지 않는다', () => {
  assert.equal(injectFragment(SHELL, frag('/builders-log/other'), '/builders-log/x'), SHELL);
  assert.equal(injectFragment(SHELL, '<main><h1>home</h1></main>', '/builders-log/x'), SHELL);
  assert.equal(injectFragment(SHELL, '', '/builders-log/x'), SHELL);
  const ok = injectFragment(SHELL, frag('/builders-log/x'), '/builders-log/x?lang=en');
  assert.match(ok, /<div id="root"><div data-prerender-route="\/builders-log\/x"/);
});

test('셸의 #root 가 비어 있지 않거나 두 개면 끼우지 않는다', () => {
  const dirty = SHELL.replace('<div id="root"></div>', '<div id="root"><p>x</p></div>');
  assert.equal(injectFragment(dirty, frag('/a'), '/a'), dirty);
  const twice = SHELL + '<div id="root"></div>';
  assert.equal(injectFragment(twice, frag('/a'), '/a'), twice);
});

// ── 빌드 산출물 검증 (npm run build 뒤에만 의미가 있다)
const DIST = 'dist';
const hasDist = existsSync(join(DIST, 'prerender', 'manifest.json'));

test('빌드 게이트 — dist/index.html 의 #root 는 비어 있다', { skip: !hasDist && 'dist 없음' }, () => {
  assert.ok(readFileSync(join(DIST, 'index.html'), 'utf-8').includes('<div id="root"></div>'));
});

test('경로별 — 글 h1 은 그 글 경로에만, 그 외 지면의 #root 는 비어 있다', { skip: !hasDist && 'dist 없음' }, () => {
  const manifest = JSON.parse(readFileSync(join(DIST, 'prerender', 'manifest.json'), 'utf-8'));
  const shell = readFileSync(join(DIST, 'index.html'), 'utf-8');
  const render = (url, locale = 'ko') => {
    const f = pickFragmentFile(manifest, url, locale);
    return f ? injectFragment(shell, readFileSync(join(DIST, 'prerender', f), 'utf-8'), url) : shell;
  };
  const root = (url, l) => { const h = render(url, l); return h.slice(h.indexOf('<div id="root">'), h.indexOf('</div>', h.indexOf('<div id="root">')) + 6); };

  // 조각이 없어야 하는 지면 — 홈은 별도 폴백(server.mjs isHome)이라 여기서는 비어 있어야 한다
  for (const url of ['/', '/thinkers-diary', '/thinkers-diary/today', '/thinkers-diary/daily/2026-12-05', '/waymark', '/sylphio', '/admin', '/no-such', '/builders-log/no-such-slug', '/planners-view/no-such-slug']) {
    assert.equal(root(url), '<div id="root"></div>', url);
  }

  // manifest 의 모든 조각은 자기 경로를 달고 있고, 정확히 그 경로에서만 들어간다
  const keys = Object.keys(manifest);
  assert.ok(keys.length >= 8, 'manifest 가 비정상적으로 작다');
  for (const key of keys) {
    for (const [l, f] of Object.entries(manifest[key])) {
      const body = readFileSync(join(DIST, 'prerender', f), 'utf-8');
      assert.ok(body.startsWith(`<div data-prerender-route="${key}"`), `${f} route`);
      assert.equal((body.match(/<h1[\s>]/g) || []).length >= 1, true, `${f} h1`);
      assert.match(render(key, l), new RegExp(`<div id="root"><div data-prerender-route="${key.replace(/\//g, '\\/')}"`), `${key} ${l}`);
    }
  }

  // 글 A 의 제목이 글 B 경로에 실리지 않는다(교차 오염)
  const details = keys.filter((k) => k.split('/').length === 3);
  const [a, b] = details;
  const titleA = /<h1 class="[^"]+">([^<]+)<\/h1>/.exec(readFileSync(join(DIST, 'prerender', manifest[a].ko), 'utf-8'))[1];
  assert.ok(render(a).includes(titleA));
  assert.ok(!render(b).includes(`>${titleA}</h1>`));
});

// ── QC-1207-04: BL 본문 첫 `# 제목` 생략 — 화면·조각 공용 규칙 ──
test('stripLeadingTitle — 맨 앞 ATX h1 한 줄만, 원문의 나머지는 그대로', () => {
  assert.equal(stripLeadingTitle('# 제목\n\n본문\n\n## 소제목\n'), '본문\n\n## 소제목\n');
  assert.equal(stripLeadingTitle('\uFEFF\n\n# 제목\r\n\r\n본문'), '본문');
  assert.equal(stripLeadingTitle('## 소제목\n본문'), '## 소제목\n본문');          // h2 는 그대로
  assert.equal(stripLeadingTitle('본문\n\n# 중간 h1\n'), '본문\n\n# 중간 h1\n');   // 맨 앞이 아니면 그대로
  assert.equal(stripLeadingTitle('#해시태그 아님'), '#해시태그 아님');                 // '# ' 가 아니면 그대로
  assert.equal(stripLeadingTitle('# 제목만'), '');
  assert.equal(stripLeadingTitle(undefined), '');
});
test('BL .md 전수 — 생략 뒤 본문 맨 앞에 h1 이 남지 않고, 본문이 비지 않는다', () => {
  const dir = 'public/content/logs'; const files = readdirSync(dir).filter((f) => f.endsWith('.md'));
  assert.ok(files.length >= 45);
  for (const f of files) {
    const out = stripLeadingTitle(rf(`${dir}/${f}`, 'utf8'));
    assert.ok(out.trim().length > 100, f);
    assert.ok(!/^# /m.test(out.split('\n').find((l) => l.trim()) || ''), f);
  }
});

// ── 글끼리 잇는 링크 — 첫 HTML 에서 다른 글로 옮겨 갈 수 있어야 한다(2026-12-12 전에는 0개) ──
const json = (f) => JSON.parse(rf(f, 'utf8'));
const PV = json('src/data/plannersViewMeta.json');
const BL = json('src/data/buildersLogMeta.json');

test('seriesNavOf — 연재 정순, 첫 편은 이전 없음, 끝 편은 다음 없음, 단독 글은 null', () => {
  const n = (slug, id, order) => ({ slug, series: id ? { id, order } : undefined });
  const notes = [n('a3', 'a', 3), n('b1', 'b', 1), n('a1', 'a', 1), n('solo'), n('a2', 'a', 2)];
  const at = (slug) => { const r = seriesNavOf(notes.find((x) => x.slug === slug), notes); return [r.prev && r.prev.slug, r.next && r.next.slug]; };
  assert.deepEqual(at('a1'), [null, 'a2']);
  assert.deepEqual(at('a2'), ['a1', 'a3']);
  assert.deepEqual(at('a3'), ['a2', null]);
  assert.deepEqual(at('b1'), [null, null]);
  assert.equal(seriesNavOf(notes[3], notes), null);
  assert.equal(seriesNavOf(undefined, notes), null);
});

test('chapterNavOf — 번호 순서로 이전·다음, 끝에서는 null (메타 배열은 최신순이어도)', () => {
  const logs = ['03', '01', '02'].map((n) => ({ slug: `c${n}`, chapterNo: n }));
  const at = (s) => { const r = chapterNavOf(s, logs); return [r.prev && r.prev.slug, r.next && r.next.slug]; };
  assert.deepEqual(at('c01'), [null, 'c02']);
  assert.deepEqual(at('c02'), ['c01', 'c03']);
  assert.deepEqual(at('c03'), ['c02', null]);
  assert.deepEqual(at('없음'), [null, null]);
});

test('글 조각 전수 — 이전·다음·다른 글 링크가 규칙대로 있고, 모두 실제 글을 가리킨다', { skip: !hasDist && 'dist 없음' }, () => {
  const manifest = json(join(DIST, 'prerender', 'manifest.json'));
  const cut = (h, from, to) => { const i = h.indexOf(from); return i < 0 ? '' : h.slice(i, h.indexOf(to, i)); };
  const hrefs = (h) => [...h.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1]);
  for (const l of ['ko', 'en', 'ja']) {
    const read = (route) => rf(join(DIST, 'prerender', manifest[route][l]), 'utf8');
    for (const a of PV) {
      const body = read(`/planners-view/${a.slug}`);
      const nav = seriesNavOf(a, PV);
      const near = [nav && nav.prev, nav && nav.next].filter(Boolean).map((x) => `/planners-view/${x.slug}`);
      const shelf = a.series ? `/planners-view#series-${a.series.id}` : '/planners-view'; // 책장의 그 연재 칸(책장 2판)
      assert.deepEqual(hrefs(cut(body, '<section class="pv-seriesnav"', '</section>')), [...near, shelf], `${a.slug} ${l}`);
      if (a.series) assert.deepEqual(hrefs(cut(body, '<nav class="pv-crumb"', '</nav>')), ['/planners-view', shelf], `${a.slug} ${l} 경로`);
      const rest = nav ? nav.items.filter((x) => x.slug !== a.slug).map((x) => `/planners-view/${x.slug}`) : [];
      assert.deepEqual(hrefs(cut(body, '<nav class="pv-other"', '</nav>')), rest, `${a.slug} ${l}`);
    }
    for (const a of BL) {
      const body = read(`/builders-log/${a.slug}`);
      // 번호판 — 지금 챕터를 뺀 모든 챕터(번호 순), 지금 챕터는 링크 없이 aria-current
      const board = cut(body, '<nav class="bl-board-wrap"', '</nav>');
      const asc = [...BL].sort((x, y) => Number(x.chapterNo) - Number(y.chapterNo));
      assert.deepEqual(hrefs(board), asc.filter((x) => x.slug !== a.slug).map((x) => `/builders-log/${x.slug}`), `${a.slug} ${l} 번호판`);
      assert.match(board, new RegExp(`<span aria-current="page"[^>]*>${a.chapterNo}</span>`), `${a.slug} ${l} 지금 챕터`);
      // 이전·다음 — 번호 순서
      const { prev, next } = chapterNavOf(a.slug, BL);
      const near = [prev, next].filter(Boolean).map((x) => `/builders-log/${x.slug}`);
      assert.deepEqual(hrefs(cut(body, '<nav class="bl-cn"', '</nav>')), near, `${a.slug} ${l} 이전·다음`);
      // '다른 여정 살펴보기' → 목록의 챕터 목록표
      assert.deepEqual(hrefs(cut(body, '<div class="detail-footer"', '</div>')), ['/builders-log#index'], `${a.slug} ${l} 목록으로`);
      assert.ok([...hrefs(board), ...near].every((x) => manifest[x]), `${a.slug} ${l}`);
    }
  }
});

test('PV 목록 조각 — 연재마다 책장 칸 id 가 있고, 책 하나가 그 글 링크 하나다(책장 2판)', { skip: !hasDist && 'dist 없음' }, () => {
  const manifest = json(join(DIST, 'prerender', 'manifest.json'));
  for (const l of ['ko', 'en', 'ja']) {
    const body = rf(join(DIST, 'prerender', manifest['/planners-view'][l]), 'utf8');
    const ids = [...body.matchAll(/<section class="pvl-series" id="(series-[a-z0-9-]+)"/g)].map((m) => m[1]);
    const series = [...new Set(PV.filter((x) => x.series).map((x) => x.series.id))];
    assert.deepEqual([...ids].sort(), series.map((s) => `series-${s}`).sort(), l);
    const links = [...body.matchAll(/<li class="pvl-book"[^>]*><a href="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual([...links].sort(), PV.map((x) => `/planners-view/${x.slug}`).sort(), l);
    assert.ok(!/pvl-card|pvl-grid/.test(body), `${l} 옛 카드 클래스가 남았다`);
  }
});
