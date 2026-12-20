// 다이어리 오너 지적 5건(WL:eNNSkssuZsahc4vG6As9, 구조안 v2) — 할 일 머리말·머리 줄 제거·설정 단추·날짜 아래 선·표지 폭
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { taskTitleFor, trackChallengeFor, ADD_MAX } from '../src/components/relearn/picks.js';
import { ORBIT_TEXT_MAX, orbitInputError } from '../src/data/inputGuards.mjs';

const L = Object.fromEntries(['ko', 'en', 'ja'].map((l) => [l, JSON.parse(fs.readFileSync(`src/locales/${l}.json`, 'utf8'))]));
const tOf = (l) => (key, params = {}) => {
  const v = key.split('.').reduce((a, k) => a?.[k], L[l]);
  return Object.entries(params).reduce((s, [k, x]) => s.replaceAll(`{${k}}`, x), v);
};
const read = (p) => fs.readFileSync(p, 'utf8');
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

test('할 일 머리말 = 탭 이름 + 쌍점(ko·en 반각+띄어쓰기, ja 전각·띄어쓰기 없음), ×3 없음 — CM 확정본', () => {
  const want = {
    ko: ['익히기: {step}', '읽기: {title}', '써보기: {title}', '말하기: {sentence}'],
    en: ['Learn: {step}', 'Read: {title}', 'Try: {title}', 'Speak: {sentence}'],
    ja: ['学ぶ：{step}', '読む：{title}', '試す：{title}', '話す：{sentence}'],
  };
  for (const l of ['ko', 'en', 'ja']) {
    const tk = L[l].relearn.app.task; const tab = L[l].relearn.dy.tab;
    assert.deepEqual([tk.track, tk.read, tk.prompt, tk.jp], want[l], l);
    // 머리말은 화면 탭 글자와 같다
    for (const [k, ch] of [['track', 'track'], ['read', 'signal'], ['prompt', 'prompt'], ['jp', 'jp']]) assert.ok(tk[k].startsWith(tab[ch]), `${l}.${k}`);
    for (const v of Object.values(tk)) assert.doesNotMatch(v, /×|x3/i);
  }
  assert.equal(L.ko.relearn.app.loop.sampleTask1, '익히기: 토큰 수 로깅 설정하기');
  assert.equal(L.en.relearn.app.loop.sampleTask1, 'Learn: Set up token-count logging');
  assert.equal(L.ja.relearn.app.loop.sampleTask1, '学ぶ：トークン数のロギングを設定する');
  assert.equal(L.ko.relearn.dy.speakHint, '오늘 문장을 소리 내어 세 번 따라 읽어 보세요.');
  assert.equal(L.en.relearn.dy.speakHint, "Read today's sentence aloud three times.");
  assert.equal(L.ja.relearn.dy.speakHint, '今日の文を声に出して3回読んでみましょう。');
});

test('담기 제목 — 읽기·써보기·말하기는 새 머리말, 트랙은 단계마다 "익히기: "(머리말 포함 100자, 서버 상한 통과)', () => {
  const daily = { signal: { articles: [{ id: 'a', title: '기사 제목', score: 1 }] }, study: { explanation: '프롬프트 설명', sentence_jp: '今日はいい天気です。' } };
  const t = tOf('ko');
  assert.equal(taskTitleFor('signal', daily, t), '읽기: 기사 제목');
  assert.equal(taskTitleFor('prompt', daily, t), '써보기: 프롬프트 설명');
  assert.equal(taskTitleFor('jp', daily, t), '말하기: 今日はいい天気です。');
  assert.equal(taskTitleFor('jp', daily, tOf('ja')), '話す：今日はいい天気です。');
  const ac = { id: 'c1', title: '카드', tasks: ['배포 파이프라인 점검하기.', { text: '롤백 연습하기' }, '', 'x'.repeat(100)] };
  const out = trackChallengeFor(ac, t);
  assert.equal(out.id, 'c1'); assert.equal(out.title, '카드');   // id 그대로 → 담김 판정(orbit-{id}-{n}) 불변
  assert.deepEqual(out.tasks.slice(0, 2), ['익히기: 배포 파이프라인 점검하기', '익히기: 롤백 연습하기']);
  assert.equal(out.tasks.length, 3);   // 빈 단계는 뺀다
  for (const x of out.tasks) assert.ok(x.length <= Math.min(ADD_MAX, ORBIT_TEXT_MAX), x.length);
  assert.equal(orbitInputError(out, null, {}), null);   // 서버 입력 검사 통과
  assert.deepEqual(trackChallengeFor(ac, tOf('en')).tasks[0], 'Learn: 배포 파이프라인 점검하기');
  assert.deepEqual(trackChallengeFor(ac, tOf('ja')).tasks[0], '学ぶ：배포 파이프라인 점검하기');
  // 원본 카드는 건드리지 않는다
  assert.equal(ac.tasks[0], '배포 파이프라인 점검하기.');
  const dv = read('src/pages/DailyView.jsx');
  assert.match(dv, /addOrbit\(trackChallengeFor\(c\.action_challenge, t\), c\.domain\)/);
});

test('앱 머리 줄 없음 — 워드마크·금색 로그인·app_header 출처가 사라지고, h1 은 공통 히어로·날짜 줄은 h2(WL:RYbvqpz8UrUCXFWkn3Dy)', () => {
  const dv = noComments(read('src/pages/DailyView.jsx'));
  assert.ok(!fs.existsSync('src/components/relearn/AppHeader.jsx'));
  assert.doesNotMatch(dv, /AppHeader|rl-abar/);
  assert.doesNotMatch(dv, /<h1/);   // 숨은 h1(오늘 title·지난 날 pastTitle)을 대신해 SectionHero 가 h1 을 그린다(디자이너 dy4 2판 6-2장)
  assert.match(dv, /<SectionHero look="dy" title=\{DIARY_NAME\} copy=\{t\('relearn\.hero\.tagline'\)\}>/);
  const head = noComments(read('src/components/relearn/DiaryHead.jsx'));   // 오늘 화면은 h2, 소개 화면 견본만 level 3(소개 3판 WL:Etx0wYK94Z3biJ7TLNZa)
  assert.match(head, /export default function DiaryHead\(\{ date, locale, label, level = 2 \}\)/);
  assert.match(head, /const H = level === 3 \? 'h3' : 'h2';/);
  assert.match(head, /<H className="dy-head">\s*\{label \? <span className="u-sr-only">\{label\}<\/span> : null\}/);
  assert.doesNotMatch(dv, /<DiaryHead[^>]*level=/);
  const src = noComments(read('src/components/relearn/DiaryAccount.jsx'));
  assert.doesNotMatch(src, /app_header|is-gold|rl-abar|DIARY_NAME/);
  for (const f of ['src/components/relearn/ReLearnApp.css', 'src/components/relearn/ReLearnDiary.css']) assert.doesNotMatch(noComments(read(f)), /\.rl-abar/, f);
  assert.match(read('src/components/relearn/ReLearnDiary.css'), /\.dy-desk \{ display: flex; justify-content: center; padding: var\(--space-xl\) /);
});

test('설정 단추 — 로그인만, 아이콘은 settings 하나(대화상자 안 아이콘 0), 이름·dialog·Esc 포커스 복귀, 두 자리', () => {
  const src = noComments(read('src/components/relearn/DiaryAccount.jsx'));
  assert.match(src, /if \(!user\) return null;/);
  assert.deepEqual(src.match(/<Icon name="[a-z]+"/g), ['<Icon name="settings"']);
  assert.match(src, /aria-haspopup="dialog" aria-expanded=\{pop === 'acct'\} aria-label=\{t\('relearn\.app\.accountAria'\)\} title=\{t\('relearn\.app\.accountAria'\)\}/);
  assert.match(src, /e\.key === 'Escape'\) \{ setPop\(null\); btnRef\.current\?\.focus\(\); \}/);
  const dv = noComments(read('src/pages/DailyView.jsx'));
  assert.match(dv, /<DiaryHead date=\{date\} locale=\{locale\} label=\{isToday \? formatDay\(date, locale\) : t\('relearn\.app\.pastTitle', \{ date: formatDay\(date, locale\) \}\)\} \/>(?:<ToToday [^>]*\/>)?\{acct\('m'\)\}/);
  assert.match(dv, /tabFoot=\{acct\('pc'\)\}/);
  assert.match(dv, /: <div className="dy-tabcol">\{acct\('pc'\)\}<\/div>\}/);   // 읽는 면을 못 불러와도 단추는 있다
  const panels = noComments(read('src/components/relearn/DiaryPanels.jsx'));
  // 설정 단추는 tablist 밖, 탭 열 안
  const i = panels.indexOf('<div className="dy-tabcol">'); const j = panels.indexOf('role="tablist"'); const k = panels.indexOf('{tabFoot}');
  assert.ok(i > 0 && i < j && j < k);
  assert.ok(panels.slice(j, k).includes('</div>'));
  assert.match(read('src/components/common/Icon.jsx'), /^ {2}settings: </m);
});

test('CSS — 표지 1200 한 식, 구간 1264, 2줄 말줄임, 날짜 아래 선(--dy-sep·글 칸 폭·위아래 md), 탭 열 flex + margin-top:auto + 최소 lg', () => {
  const css = read('src/components/relearn/ReLearnDiary.css');
  const code = noComments(css);
  assert.match(code, /width: min\(1200px, calc\(100vw - 64px\)\);/);
  assert.doesNotMatch(code, /1288px|1279px|min-width: 1280px/);
  assert.match(code, /@media \(min-width: 1024px\) and \(max-width: 1263px\)/);
  assert.doesNotMatch(code, /-webkit-line-clamp: 1/);
  assert.match(code, /\.dy-c-date::after, \.dy-c-week::after \{ content: ''; position: absolute; left: var\(--space-2xl\); right: var\(--space-xl\); bottom: 0; height: 1px; background: var\(--dy-sep\); \}/);
  assert.match(code, /\.dy-c-date \{ grid-column: 1; grid-row: 1; padding: var\(--space-lg\) var\(--space-xl\) calc\(var\(--space-md\) \+ 1px\) /);
  assert.match(code, /\.dy-c-read \{ grid-column: 1; grid-row: 2; padding: var\(--space-md\) /);
  assert.match(code, /\.dy-tabcol \{ position: absolute;[^}]*top: -1px; bottom: var\(--space-lg\);[^}]*flex-direction: column;[^}]*gap: var\(--space-lg\); \}/);
  assert.match(code, /\.dy-acct\.is-pc \{ margin-top: auto; \}/);
  // 390: 선 없음, 탭 열은 감싸개만(contents), PC 단추 숨김, 날짜 줄 단추 44
  const m = code.slice(code.indexOf('@media not all and (min-width: 1024px)'));
  for (const r of [/\.dy-c-date::after, \.dy-c-week::after \{ display: none; \}/, /\.dy-tabcol \{ display: contents; \}/, /\.dy-acct\.is-pc \{ display: none; \}/, /\.dy-acct\.is-m \.dy-acct-btn \{ width: 44px; height: 44px;/]) assert.match(m, r);
  // 견본(소개 화면)은 인덱스 탭을 그리지 않는다 — 장 탭은 소개 장 탭 열 한 줄(디자이너 12/18, "같은 탭 열 감싸개"를 대신함)
  assert.doesNotMatch(read('src/components/relearn/DiarySample.jsx'), /dy-tabcol|role="tab"/);
});
