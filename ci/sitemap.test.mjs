// 사이트맵 — 순수 함수(src/data/sitemap.mjs)를 실제 글 메타로 돌려 본다. 외부 호출 없음.
// WL:K5KxHnCD1YJOVJORGXTN — 다이어리 날짜별 페이지는 싣지 않는다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE, staticPages, postPages, mainSitemap, postsSitemap } from '../src/data/sitemap.mjs';
import { DIARY_BASE, DIARY_TODAY } from '../pipeline/src/lib/diaryPath.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const json = (f) => JSON.parse(readFileSync(path.join(ROOT, 'src', 'data', f), 'utf8'));
const data = { plannersView: json('plannersViewMeta.json'), buildersLog: json('buildersLogMeta.json') };
const locs = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

test('K5Kx — 날짜별 페이지·앱·옛 주소는 싣지 않는다', () => {
  const all = locs(mainSitemap(data));
  assert.ok(all.length > 0);
  for (const u of all) {
    assert.ok(!u.startsWith(`${SITE}${DIARY_BASE}/daily/`), u);
    assert.notEqual(u, `${SITE}${DIARY_TODAY}`);
    assert.ok(!u.startsWith(`${SITE}/relearn`), u);   // 옛 주소 접두어만 — 글 슬러그에 relearn 이 든 것은 정상
  }
  assert.ok(all.includes(`${SITE}${DIARY_BASE}`), '다이어리 소개 랜딩은 남는다');
});

test('글은 메타에 있는 슬러그 전부, 중복 없음, lastmod 는 updated 우선', () => {
  const all = locs(mainSitemap(data));
  assert.equal(new Set(all).size, all.length, '중복 주소');
  const posts = postPages(data);
  assert.equal(posts.length, data.plannersView.filter((n) => n.slug).length + data.buildersLog.filter((c) => c.slug).length);
  for (const p of posts) assert.ok(all.includes(SITE + p.url), p.url);
  const one = postPages({ plannersView: [{ slug: 'a', date: '2026-01-01', updated: '2026-02-02' }] })[0];
  assert.equal(one.lastmod, '2026-02-02');
});

test('지면 lastmod 는 그 섹션 글 중 가장 늦은 날', () => {
  const pv = staticPages({ plannersView: [{ date: '2026-01-01' }, { date: '2026-03-01', updated: '2026-04-01' }] }).find((p) => p.url === '/planners-view');
  assert.equal(pv.lastmod, '2026-04-01');
  assert.equal(staticPages({}).find((p) => p.url === '/builders-log').lastmod, undefined, '글이 없으면 추측값을 넣지 않는다');
});

test('XML 형식 — urlset 하나, 주소는 이스케이프', () => {
  const xml = mainSitemap(data);
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'));
  assert.ok(xml.endsWith('</urlset>'));
  assert.match(locs(mainSitemap({ plannersView: [{ slug: 'a&b' }] })).find((u) => u.includes('a&')), /a&amp;b$/);
});

test('YkKR — 글 전용 사이트맵은 글 상세만, 전부 본 사이트맵에도 있다', () => {
  const posts = locs(postsSitemap(data));
  const main = locs(mainSitemap(data));
  assert.equal(posts.length, postPages(data).length);
  assert.ok(posts.length > 0);
  for (const u of posts) {
    assert.match(u, /^https:\/\/www\.prisincera\.com\/(planners-view|builders-log)\/[^/]+$/, u);
    assert.ok(main.includes(u), u);
  }
});

test('robots.txt 가 두 사이트맵을 모두 알린다', () => {
  const robots = readFileSync(path.join(ROOT, 'public', 'robots.txt'), 'utf8');
  assert.match(robots, /^Sitemap: https:\/\/www\.prisincera\.com\/sitemap\.xml$/m);
  assert.match(robots, /^Sitemap: https:\/\/www\.prisincera\.com\/sitemap-posts\.xml$/m);
});

test('1v2t — Sylphio 가이드는 정본 /guide/api-key 로 싣고 넘김 주소 /sylphio/guide 는 싣지 않는다', () => {
  const all = locs(mainSitemap(data));
  assert.ok(all.includes(`${SITE}/guide/api-key`));
  assert.ok(!all.includes(`${SITE}/sylphio/guide`));
});
