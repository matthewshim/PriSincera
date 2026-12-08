/**
 * llms.txt 생성기 (B2, 2026-12-07)
 *
 * 문제: `/llms.txt`가 없어 SPA 폴백(200 text/html)이 나갔다. AI 크롤러가 글 전문을
 * 찾을 지도가 없었다.
 *
 * 방식: **빌드 후** 두 메타(plannersViewMeta·buildersLogMeta)에서 글 목록을 뽑아
 * `dist/llms.txt`를 쓴다. 각 글은 `.md` 전문 URL을 가리킨다(정적 파일, text/markdown).
 * 로케일 파일(`_en`·`_ja`)이 **실제로 있는 것만** 싣는다 — 없는 언어는 지면이 한국어로
 * 폴백하므로 그 언어 목록에서 빼는 편이 정직하다.
 * 출처가 메타 하나라 글이 늘면 자동으로 따라온다. 형식은 llmstxt.org 제안을 따른다.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const DIST = 'dist';
const BASE = 'https://www.prisincera.com';

if (!existsSync(DIST)) {
  console.log('[llms-txt] dist 없음 — 건너뜀');
  process.exit(0);
}

const pv = JSON.parse(readFileSync('src/data/plannersViewMeta.json', 'utf-8'))
  .sort((a, b) => String(b.date).localeCompare(String(a.date)));
const bl = JSON.parse(readFileSync('src/data/buildersLogMeta.json', 'utf-8'))
  .sort((a, b) => Number(b.chapterNo || 0) - Number(a.chapterNo || 0));

const LOCALES = [
  ['ko', '한국어', ''],
  ['en', 'English', '_en'],
  ['ja', '日本語', '_ja'],
];
const SECTIONS = [
  { name: "Planner's View", path: '/planners-view', dir: 'planners-view', items: pv },
  { name: "Builder's Log", path: '/builders-log', dir: 'logs', items: bl },
];

const pick = (v, l) => (v && typeof v === 'object' ? v[l] || '' : l === 'ko' ? v || '' : '');
const oneLine = (s) => String(s).replace(/\s+/g, ' ').trim();

let out = `# PriSincera

> 20년 가까이 웹서비스를 만들어 온 Matthew Shim이 AI와 함께 직접 설계하고 만드는 기록. 기획자의 시선(Planner's View)과 제품을 만든 과정의 기록(Builder's Log)을 한국어·영어·일본어로 발행한다.

각 글은 Markdown 전문(text/markdown)으로 제공된다. 지면 URL은 ${BASE}/planners-view/{slug}, ${BASE}/builders-log/{slug} 이고, 영어·일본어 지면은 ?lang=en, ?lang=ja 를 붙인다.
`;

let count = 0;
for (const [l, label, suffix] of LOCALES) {
  for (const s of SECTIONS) {
    const lines = [];
    for (const a of s.items) {
      const file = `content/${s.dir}/${a.slug}${suffix}.md`;
      if (!existsSync(join(DIST, file))) continue;
      const title = oneLine(pick(a.title, l) || pick(a.title, 'ko'));
      const desc = oneLine(pick(a.description, l));
      const chap = a.chapterNo ? `Chapter ${a.chapterNo} — ` : '';
      lines.push(`- [${chap}${title}](${BASE}/${file})${desc ? `: ${desc}` : ''}`);
    }
    if (!lines.length) continue;
    out += `\n## ${s.name} (${label})\n\n${lines.join('\n')}\n`;
    count += lines.length;
  }
}

writeFileSync(join(DIST, 'llms.txt'), out);
console.log(`[llms-txt] ${count}건 → dist/llms.txt`);
