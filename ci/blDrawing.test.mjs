import '../pipeline/src/lib/test-net-block.mjs'; // 외부로 나가는 요청 차단(iwKv) — 이 시험은 로컬 git 만 부른다
/**
 * Builder's Log 도면철 — 개정 기록 공개 규칙과 그림 규칙 (WL:DzvPB7qZRBXabUD29WUT, SEC-1215-31)
 *
 * ① 메타의 커밋 해시는 모두 이 저장소의 실제 커밋이다. git 을 쓸 수 없거나 얕은 복제면 **실패**한다
 *    (건너뛰면 검사가 조용히 꺼진다). 이 시험은 ci/*.test.mjs 에만 있고 빌드(prebuild)는 부르지 않는다 —
 *    배포 빌드(Docker, .git 없음)를 막지 않기 위해서다.
 * ② 커밋 문구에 파일 이름·경로가 없다. 일본어는 파일 이름 바로 뒤에 가나가 붙는다(`server.mjsの`).
 * ③ 커밋 문구에 보안·결함을 드러내는 낱말이 없다(목록은 이 시험에만 둔다).
 * 그 밖: 분야(field) 값, 그림의 결정성·장별 차이·요소 수·칸 안, 화면 거름, '도면' 낱말 미노출.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  BL_FIELDS, fieldOf, hasFileOrPath, safeCommit, publicCommits, blDrawing, blDrawingSvg, elementCount, mulberry32,
} from '../src/data/blDrawing.mjs';
import { titleBlock, revTable, revBox, indexTable, featuredSheet, sheetCard, chapterNav, chapterBoard, blDate } from '../src/lib/blSheetView.mjs';
import { chapterNavOf } from '../src/lib/articleNav.js';

const META = JSON.parse(readFileSync('src/data/buildersLogMeta.json', 'utf8'));
const LOC = Object.fromEntries(['ko', 'en', 'ja'].map((l) => [l, JSON.parse(readFileSync(`src/locales/${l}.json`, 'utf8'))]));
const texts = (msg) => (msg && typeof msg === 'object' ? Object.values(msg) : [msg]);

/* ── 검사 함수 — 실제 메타와 일부러 어긴 메타 양쪽에 쓴다 ── */
function missingHashes(meta) {
  let shallow;
  try {
    shallow = execFileSync('git', ['rev-parse', '--is-shallow-repository'], { encoding: 'utf8' }).trim();
  } catch (e) {
    assert.fail(`git 을 쓸 수 없다 — 해시 실재 시험은 건너뛰지 않고 실패한다 (${e.message.split('\n')[0]})`);
  }
  assert.equal(shallow, 'false', '얕은 복제다 — 해시 실재를 확인할 수 없어 실패한다(git fetch --unshallow 뒤 다시)');
  const out = [];
  for (const c of meta) for (const x of c.commits || []) {
    try { execFileSync('git', ['cat-file', '-e', `${x.hash}^{commit}`], { stdio: 'ignore' }); } catch { out.push(`ch.${c.chapterNo} ${x.hash}`); }
  }
  return out;
}
const fileLines = (meta) => meta.flatMap((c) => (c.commits || []).flatMap((x, i) => texts(x.msg).filter(hasFileOrPath).map((t) => `ch.${c.chapterNo}[${i}] ${t}`)));
const BANNED = ['토큰', 'API 키', '누출', '취약', '시크릿', '비밀 키', 'PII', 'token', 'API key', 'leak', 'vulnerab', 'secret', 'credential', 'exploit', 'トークン', 'APIキー', '漏洩', '脆弱', 'シークレット'];
const bannedLines = (meta) => meta.flatMap((c) => (c.commits || []).flatMap((x, i) => texts(x.msg)
  .filter((t) => BANNED.some((w) => String(t).toLowerCase().includes(w.toLowerCase())))
  .map((t) => `ch.${c.chapterNo}[${i}] ${t}`)));

const bad = [{ chapterNo: '99', commits: [
  { hash: '0000000', type: 'fix', msg: { ko: '공개 API — server.mjs 의 토큰 누출 제거', en: 'Public API — removed a token leak in server.mjs', ja: 'server.mjsのトークン漏洩を除去' } },
] }];

test('① 메타의 커밋 해시는 모두 이 저장소의 실제 커밋이다', () => {
  assert.deepEqual(missingHashes(META), []);
  assert.deepEqual(missingHashes(bad), ['ch.99 0000000'], '없는 해시를 잡아야 한다');
});

test('② 커밋 문구에 파일 이름·경로가 없다', () => {
  assert.deepEqual(fileLines(META), []);
  assert.equal(fileLines(bad).length, 3, '세 언어 모두 잡아야 한다');
});

test('② 파일 이름·경로 규칙 — 일본어 가나가 바로 붙는 경우와 오탐', () => {
  for (const s of ['server.mjsの漏洩を修正', 'study-api.mjsのエンドポイント', 'index.htmlを返す', 'server.mjs 의 버그', 'Fixed app.jsx.', '設定はfirestore.rulesで', '/relearn/today へ分離', '랜딩 — /relearn · /relearn/today', '(/api/debug)']) {
    assert.ok(hasFileOrPath(s), `걸려야 한다: ${s}`);
  }
  for (const s of ['i18n SEO — emit ko/en/ja + x-default hreflang', 'ko·en·ja 세 언어', '動的sitemap.xmlを最適化', 'robots.txt 정리', 'Node 20 으로 올림', 'A/B 실험', '1/2 단계', 'React 19']) {
    assert.ok(!hasFileOrPath(s), `걸리면 안 된다: ${s}`);
  }
});

test('③ 커밋 문구에 보안·결함을 드러내는 낱말이 없다', () => {
  assert.deepEqual(bannedLines(META), []);
  assert.equal(bannedLines(bad).length, 3, '세 언어 모두 잡아야 한다');
});

test('화면 거름 — 파일 이름이 든 줄은 싣지 않고, 0건이면 표제란 개정은 —, 안내 한 줄', () => {
  const c = { chapterNo: '99', field: 'sec', date: '2026-12-15', commits: bad[0].commits };
  assert.equal(safeCommit(c.commits[0]), false);
  assert.deepEqual(publicCommits(c), []);
  const ctx = makeCtx('ko');
  const tb = renderToStaticMarkup(titleBlock(ctx, c));
  assert.match(tb, /<span class="bl-tb-rv"><i>개정<\/i><b>—<\/b><\/span>/);
  const box = renderToStaticMarkup(revBox(ctx, c));
  assert.match(box, /<p class="bl-rev-none">공개된 개정 기록이 없습니다<\/p>/);
  assert.ok(!/<caption>/.test(box), '0건이면 caption 을 뺀다');
  assert.ok(/class="bl-tb"/.test(box), '0건이어도 표제란은 남긴다');
});

test('분야(field) — 값은 6종 중 하나. 없으면 경고 한 줄과 흐름도(실패로 막지 않는다)', () => {
  const none = META.filter((c) => c.field === undefined).map((c) => c.chapterNo);
  if (none.length) console.warn(`⚠ Builder's Log 분야(field) 없음 — ch.${none.join(', ch.')} 은 흐름도로 그림. 발행 때 디자이너 값을 넣는다.`);
  const wrong = META.filter((c) => c.field !== undefined && !BL_FIELDS.includes(c.field)).map((c) => `ch.${c.chapterNo}=${c.field}`);
  assert.deepEqual(wrong, [], '모르는 분야 값');
  assert.equal(fieldOf({}), 'flow');
  for (const l of ['ko', 'en', 'ja']) for (const f of BL_FIELDS) assert.ok(LOC[l].buildersLog.sheet.fields[f], `${l} 분야 이름 ${f}`);
});

test('그림 — 같은 장은 늘 같고(결정적), 요소 수는 clamp(개정+2, 3, 7)', () => {
  for (const c of META) {
    assert.deepEqual(blDrawing(c), blDrawing(c), `ch.${c.chapterNo}`);
    assert.equal(blDrawing(c).count, elementCount(publicCommits(c).length));
  }
  assert.equal(elementCount(0), 3);
  assert.equal(elementCount(3), 5);
  assert.equal(elementCount(9), 7);
  const r = mulberry32(13);
  const seq = [r(), r(), r()];
  const r2 = mulberry32(13);
  assert.deepEqual([r2(), r2(), r2()], seq);
});

test('그림 — 같은 분야라도 장마다 다르다', () => {
  for (const f of BL_FIELDS) {
    const same = META.filter((c) => fieldOf(c) === f);
    const shapes = same.map((c) => JSON.stringify(blDrawing(c).elements));
    assert.equal(new Set(shapes).size, same.length, `${f}: ${same.map((c) => c.chapterNo).join(',')}`);
  }
});

test('그림 — 좌표는 그림 칸(240×100) 안에 있다', () => {
  const nums = (el) => {
    const [, a, kids] = el;
    const out = [];
    for (const [k, v] of Object.entries(a)) {
      if (['x', 'cx', 'x1', 'x2'].includes(k)) out.push(['x', v]);
      if (['y', 'cy', 'y1', 'y2'].includes(k)) out.push(['y', v]);
      if (k === 'points' || k === 'd') {
        const n = String(v).match(/-?\d+(?:\.\d+)?/g).map(Number);
        n.forEach((x, i) => out.push([i % 2 ? 'y' : 'x', x]));
      }
    }
    return out.concat(...(kids || []).map(nums));
  };
  // 모든 분야를 번호 1~60 으로 돌려 본다(새 챕터 대비)
  for (const f of BL_FIELDS) for (let no = 1; no <= 60; no++) for (const k of [0, 3, 9]) {
    const c = { chapterNo: String(no).padStart(2, '0'), field: f, commits: Array.from({ length: k }, () => ({ hash: 'x', msg: 'm' })) };
    for (const [axis, v] of blDrawing(c).elements.flatMap(nums)) {
      assert.ok(v >= 0 && v <= (axis === 'x' ? 240 : 100), `${f} ch.${no} 개정 ${k}: ${axis}=${v}`);
    }
  }
});

function makeCtx(l) {
  const get = (o, key) => key.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
  return {
    h,
    t: (key, vars = {}) => String(get(LOC[l], key) ?? key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`),
    pick: (v) => (v && typeof v === 'object' ? v[l] || v.ko : v),
    locale: l,
    link: (href, props, ...children) => h('a', { href, ...props }, ...children),
  };
}

test('그림 마크업 — 장식(aria-hidden), viewBox 고정, 원시 HTML 주입 없음', () => {
  const svg = renderToStaticMarkup(blDrawingSvg(h, META[0]));
  assert.match(svg, /^<svg class="dw" viewBox="0 0 240 100"[^>]*aria-hidden="true"/);
  assert.ok(!/<script|on\w+=/i.test(svg));
  const src = ['src/data/blDrawing.mjs', 'src/lib/blSheetView.mjs'].map((p) => readFileSync(p, 'utf8')).join('\n');
  assert.ok(!src.includes('dangerouslySetInnerHTML') && !/\bfetch\(|XMLHttpRequest|import\(/.test(src), '주입·외부 요청 없음');
});

test("화면 낱말은 '챕터' — 도면철 화면 문구와 렌더 결과에 '도면'·'図面'·'drawing' 이 없다", () => {
  for (const l of ['ko', 'en', 'ja']) {
    const ctx = makeCtx(l);
    const html = [
      indexTable(ctx, META), featuredSheet(ctx, META[0]), ...META.map((c) => sheetCard(ctx, c)),
      ...META.map((c) => revBox(ctx, c)), chapterNav(ctx, META[1], META[2]), chapterBoard(ctx, META, META[0].slug),
    ].map((n) => renderToStaticMarkup(n)).join('');
    const visible = html.replace(/<[^>]+>/g, ' ');
    assert.ok(!/도면|図面|drawing/i.test(visible), `${l}: 화면 글자에 '도면'`);
    assert.ok(!/도면|図面|drawing/i.test(JSON.stringify(LOC[l].buildersLog)), `${l}: 문구 키 값에 '도면'`);
  }
});

test('목록 — 목록표는 모든 챕터를 메타 순서로, 최신 카드는 개정 2줄까지', () => {
  const ctx = makeCtx('ko');
  const idx = renderToStaticMarkup(indexTable(ctx, META));
  const links = [...idx.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(links, META.map((c) => `/builders-log/${c.slug}`));
  assert.match(idx, /id="index"/);
  const rows = renderToStaticMarkup(revTable(ctx, META[0], { limit: 2 }));
  const n = publicCommits(META[0]).length;
  assert.equal((rows.match(/<tr>/g) || []).length, Math.min(2, n));
  if (n > 2) assert.match(rows, new RegExp(`외 ${n - 2}건`));
});

test('날짜 표기 — 세 언어', () => {
  assert.equal(blDate('2026-12-05', 'ko'), '2026. 12. 5.');
  assert.equal(blDate('2026-12-05', 'en'), 'Dec 5, 2026');
  assert.equal(blDate('2026-12-05', 'ja'), '2026年12月5日');
});

test('이전·다음 — 첫 장과 마지막 장은 안내 문구', () => {
  const asc = [...META].sort((a, b) => Number(a.chapterNo) - Number(b.chapterNo));
  const ctx = makeCtx('ko');
  const first = chapterNavOf(asc[0].slug, META);
  const last = chapterNavOf(asc.at(-1).slug, META);
  assert.match(renderToStaticMarkup(chapterNav(ctx, first.prev, first.next)), /첫 챕터입니다/);
  assert.match(renderToStaticMarkup(chapterNav(ctx, last.prev, last.next)), /가장 최근 챕터입니다/);
});

test('조각과 지면이 같은 그리기 함수를 쓴다', () => {
  const pre = readFileSync('ci/prerender-articles.mjs', 'utf8');
  for (const fn of ['indexTable', 'featuredSheet', 'sheetCard', 'revBox', 'chapterNav', 'chapterBoard']) assert.ok(pre.includes(`${fn}(`), `조각 ${fn}`);
  assert.ok(readFileSync('src/pages/BuildersLog.jsx', 'utf8').includes("from '../lib/blSheetView.mjs'"));
  assert.ok(readFileSync('src/pages/BuildersLogDetail.jsx', 'utf8').includes("from '../lib/blSheetView.mjs'"));
  assert.ok(existsSync('src/data/blDrawing.mjs'));
});
