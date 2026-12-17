// SSR <head> 메타 — 보간값 전부 5문자 이스케이프, og:image 는 https 만, '</head>' 주입은 함수형 replace (SEC-1210-15)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildMetaTags, injectBeforeHead } from '../src/data/ssrMeta.mjs';
import { resolveMeta, pickLocale, PAGE_META, DEFAULT_OG_IMAGE } from '../src/data/seoMeta.mjs';
import { safeHttpsUrl, SAFE_URL_MAX } from '../pipeline/src/lib/safe-url.mjs';

const EVIL = [`</title><script>alert(1)</script>`, `a"b`, `a'b`, `$&x`, '$`x', `$'x`, `<b>&amp;</b>`];
const unesc = (s) => s.replace(/&(amp|lt|gt|quot|#39);/g, (_, k) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }[k]));
const base = { description: 'd', keywords: 'k', image: DEFAULT_OG_IMAGE, canonicalUrl: 'https://www.prisincera.com/x', cleanCanonical: 'https://www.prisincera.com/x', noindex: false, locale: 'ko', ogType: 'article', articleDate: '2026-12-10', mdAlt: null };

/** 조립 결과를 태그 단위로 검사: 태그 밖 '<' 없음, 속성값에 날 따옴표 없음, 지정 값이 원문 그대로 복원 */
function parse(html) {
  const title = /<title>([^<]*)<\/title>/.exec(html);
  assert.ok(title, 'title 텍스트에 < 가 없어야 한다');
  assert.equal((html.match(/<title>/g) || []).length, 1);
  assert.equal((html.match(/<\/title>/g) || []).length, 1);
  assert.ok(!/<script/i.test(html));
  const tags = html.match(/<[^>]*>/g) || [];
  // 모든 태그가 이름="값" 꼴로만 이루어져야 한다(속성 탈출이 있으면 깨진다)
  for (const t of tags) assert.match(t, /^<\/?[a-z:]+(?:\s+[a-z:-]+="[^"<>]*")*\s*>$/i, t);
  const attr = (sel) => { const m = new RegExp(`<meta ${sel} content="([^"]*)">`).exec(html); return m && unesc(m[1]); };
  return { title: unesc(title[1]), ogTitle: attr('property="og:title"'), twTitle: attr('name="twitter:title"'), desc: attr('name="description"'), kw: attr('name="keywords"'), ogImage: attr('property="og:image"'), twImage: attr('name="twitter:image"'), pub: attr('property="article:published_time"'), tags };
}

test('제목·설명·키워드·발행일·md 대체 링크 — 악성 입력도 태그를 깨지 못하고 원문 그대로 복원', () => {
  for (const v of EVIL) {
    const html = buildMetaTags({ ...base, title: v, description: v, keywords: v, articleDate: v, mdAlt: { lang: v, href: v } });
    const p = parse(html);
    assert.equal(p.title, v); assert.equal(p.ogTitle, v); assert.equal(p.twTitle, v);
    assert.equal(p.desc, v); assert.equal(p.kw, v); assert.equal(p.pub, v);
  }
});

test('canonical·hreflang — 따옴표가 든 경로도 속성 안에 머문다', () => {
  const c = `https://www.prisincera.com/a"><script>x</script>`;
  const html = buildMetaTags({ ...base, title: 't', canonicalUrl: c, cleanCanonical: c });
  parse(html);
  assert.ok(html.includes('href="https://www.prisincera.com/a&quot;&gt;&lt;script&gt;x&lt;/script&gt;?lang=en"'));
});

test('og:image — https URL 만 통과(직렬화로 따옴표 인코딩), 나머지는 기본 이미지', () => {
  const ok = parse(buildMetaTags({ ...base, title: 't', image: 'https://cdn.example.com/a".png?x=1&y=2' }));
  assert.equal(ok.ogImage, 'https://cdn.example.com/a%22.png?x=1&y=2'); assert.equal(ok.twImage, ok.ogImage);
  for (const bad of ['http://cdn.example.com/a.png', 'javascript:alert(1)', 'data:image/png;base64,AA', 'file:///etc/passwd', '/og.png', '//cdn.example.com/a.png', 'https://u:p@cdn.example.com/a.png', 'https://u@cdn.example.com/a.png', `https://e.com/${'a'.repeat(SAFE_URL_MAX)}`, '', undefined, null, 42]) {
    const p = parse(buildMetaTags({ ...base, title: 't', image: bad }));
    assert.equal(p.ogImage, DEFAULT_OG_IMAGE, String(bad)); assert.equal(p.twImage, DEFAULT_OG_IMAGE);
  }
});

test('safeHttpsUrl — 08 수집기와 공유: base 로 상대 경로 절대화, 결과도 https 만', () => {
  assert.equal(safeHttpsUrl('/img/a.png', 'https://news.example.com/post/1'), 'https://news.example.com/img/a.png');
  assert.equal(safeHttpsUrl('a.png', 'https://news.example.com/post/1'), 'https://news.example.com/post/a.png');
  assert.equal(safeHttpsUrl('/img/a.png', 'http://news.example.com/'), null);
  assert.equal(safeHttpsUrl('javascript:alert(1)', 'https://news.example.com/'), null);
  assert.equal(safeHttpsUrl('HTTPS://CDN.Example.com/A.png'), 'https://cdn.example.com/A.png');
  assert.equal(safeHttpsUrl(' https://cdn.example.com/a b.png '), 'https://cdn.example.com/a%20b.png');
  assert.equal(safeHttpsUrl('https://'), null);
  assert.equal(safeHttpsUrl(`https://e.com/${'a'.repeat(SAFE_URL_MAX - 14)}`)?.length, SAFE_URL_MAX);
  assert.equal(safeHttpsUrl(`https://e.com/${'a'.repeat(SAFE_URL_MAX - 13)}`), null);
  // 직렬화 뒤 길이: 입력은 상한 안이지만 공백이 %20 으로 늘어 넘는 경우
  const grow = `https://e.com/x${' '.repeat(700)}x`; assert.ok(grow.length <= SAFE_URL_MAX); assert.equal(safeHttpsUrl(grow), null);
  // 입력 길이: 기본 포트(:443)가 빠져 직렬화는 상한 안으로 줄어도, 입력이 상한을 넘으면 거절
  const shrink = `https://e.com:443/${'a'.repeat(SAFE_URL_MAX - 17)}`; assert.equal(shrink.length, SAFE_URL_MAX + 1); assert.equal(safeHttpsUrl(shrink), null);
});

test("'</head>' 주입 — $&·$`·$' 가 든 값도 그대로 들어간다(함수형 replace)", () => {
  const html = '<html><head><meta charset="utf-8"></head><body></body></html>';
  for (const v of ['$&', '$`', "$'", '$$', '$1']) {
    const out = injectBeforeHead(html, `<title>${v}</title>`);
    assert.equal(out, `<html><head><meta charset="utf-8"><title>${v}</title>\n</head><body></body></html>`);
  }
});

test('일자 아카이브 상세 — RSS 대표글 제목이 resolveMeta→buildMetaTags 경로에서 이스케이프된다', () => {
  for (const v of EVIL) {
    const meta = resolveMeta('/thinkers-diary/daily/2026-12-10', { override: { pageTitle: `${v} — Daily Digest`, description: v, keywords: 'k', ogImage: `https://x.example.com/${v}` } });
    const p = parse(buildMetaTags({ ...base, title: meta.title, description: meta.description, keywords: meta.keywords, image: meta.ogImage, ogType: 'website' }));
    assert.equal(p.title, `${v} — Daily Digest | PriSincera`);
    assert.equal(p.desc, v);
    assert.ok(p.ogImage.startsWith('https://x.example.com/'));
  }
});

test("BL·PV 메타 제목 경로 — 실제 글 메타 전 로케일이 태그를 깨지 않고 원문 그대로(작은따옴표 포함)", () => {
  const sets = [["src/data/buildersLogMeta.json", "Builder's Log", '/builders-log'], ["src/data/plannersViewMeta.json", "Planner's View", '/planners-view']];
  let n = 0;
  for (const [file, section, root] of sets) {
    for (const a of JSON.parse(fs.readFileSync(file, 'utf8'))) {
      for (const loc of ['ko', 'en', 'ja']) {
        const t = typeof a.title === 'object' ? (a.title[loc] || a.title.ko) : a.title;
        const d = typeof a.description === 'object' ? (a.description[loc] || a.description.ko) : (a.description || '');
        const meta = resolveMeta(`${root}/${a.slug}`, { override: { pageTitle: `${t} — ${section}`, description: d, keywords: 'k' } });
        const p = parse(buildMetaTags({ ...base, title: meta.title, description: meta.description, keywords: meta.keywords, image: meta.ogImage, locale: loc }));
        assert.equal(p.title, `${t} — ${section} | PriSincera`); assert.equal(p.desc, d);
        assert.ok(!/<title>[^<]*'/.test(buildMetaTags({ ...base, title: meta.title })), '작은따옴표도 &#39;');
        n++;
      }
    }
  }
  assert.ok(n >= 3 * 2);
});

test('server.mjs — 메타는 buildMetaTags 한 곳, 날 보간·문자열 </head> 치환이 남아 있지 않다', () => {
  const src = fs.readFileSync('server.mjs', 'utf8');
  assert.ok(src.includes('buildMetaTags({'));
  assert.ok(src.includes('injectBeforeHead(html,'));
  assert.ok(!/<title>\$\{/.test(src));
  assert.ok(!/content="\$\{(title|image|safeDesc|safeKeywords)\}"/.test(src));
  assert.ok(!/\.replace\(\s*'<\/head>'\s*,\s*`/.test(src));
});

// ── 목록 지면의 언어별 제목·설명 (WL:hAYCcLljLUFxXmJzcPba) ──
const HANGUL = /[가-힣]/;
const LISTS = ['/planners-view', '/builders-log'];

test('목록 제목·설명 — 언어마다 다른 값이 title·og·twitter·description 에 똑같이 나간다', () => {
  for (const path of LISTS) {
    const seen = new Set();
    for (const loc of ['ko', 'en', 'ja']) {
      const meta = resolveMeta(loc === 'ko' ? path : `${path}?lang=${loc}`, { locale: loc });
      const html = buildMetaTags({ ...base, title: meta.title, description: meta.description, keywords: 'k', image: meta.ogImage, locale: loc, ogType: 'website' });
      const p = parse(html);
      const want = `${PAGE_META[path].pageTitle[loc]} | PriSincera`;
      const all = (sel) => unesc(new RegExp(`<meta ${sel} content="([^"]*)">`).exec(html)[1]);
      assert.equal(p.title, want); assert.equal(p.ogTitle, want); assert.equal(p.twTitle, want);
      for (const d of [p.desc, all('property="og:description"'), all('name="twitter:description"')]) assert.equal(d, PAGE_META[path].description[loc]);
      assert.equal(HANGUL.test(p.title + p.desc), loc === 'ko', `${path} ${loc}`);
      seen.add(p.title).add(p.desc);
    }
    assert.equal(seen.size, 6);
  }
});

test('언어별 값이 없는 지면은 어느 언어로 불러도 문자열 그대로다', () => {
  for (const [path, v] of Object.entries(PAGE_META)) {
    if (LISTS.includes(path)) continue;
    assert.ok(v.pageTitle === null || typeof v.pageTitle === 'string', path);
    assert.equal(typeof v.description, 'string', path);
    for (const locale of [undefined, 'ko', 'en', 'ja']) assert.deepEqual(resolveMeta(path, { locale }), resolveMeta(path), path);
    assert.equal(resolveMeta(path).description, v.description);
  }
  assert.equal(pickLocale({ ko: 'a' }, 'ja'), 'a');
  assert.equal(pickLocale(null, 'en'), null); // 홈 — 루트 브랜드 타이틀로 이어진다
});

test('PAGE_META 의 언어별 값을 날것으로 쓰는 화면이 없다(객체가 탭 제목에 실린다)', () => {
  for (const f of fs.readdirSync('src/pages').filter((x) => x.endsWith('.jsx'))) {
    const src = fs.readFileSync(`src/pages/${f}`, 'utf8');
    const raw = src.match(/(?<!localize\()PAGE_META\['\/(?:planners-view|builders-log)'\]\.(?:pageTitle|description)/g);
    assert.equal(raw, null, f);
  }
  assert.ok(fs.readFileSync('server.mjs', 'utf8').includes('resolveMeta(req.originalUrl, { override, locale: req.locale })'));
});
