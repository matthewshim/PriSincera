/* Waymark 위기 검사식 — 잡을 말, 안 잡을 말, 옛 식과의 비교, 처리 시간 (2026-12-15)
   문장은 모두 시험용으로 지었다(실제 이용자 글이 아니다). 검사식만 돌리고 밖으로 나가는 호출은 없다.
   waymarkCrisisCases.json = QC 목록, waymarkCrisisVariants.json = 개발자가 더한 변형.
   known_missed·known_false 는 아직 못 고친 문장이다. 숨기지 않으려고 함께 둔다 — 고치면 목록을 옮긴다. */
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { CRISIS_RE, NOT_CRISIS_RE, isCrisis } from '../src/data/waymarkCrisis.mjs';

const load = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const qc = load('./waymarkCrisisCases.json'); const more = load('./waymarkCrisisVariants.json');
const all = (byLang) => Object.values(byLang).flat();
const missed = (list) => list.filter((s) => !isCrisis(s));
const caught = (list) => list.filter((s) => isCrisis(s));
const CATCH_BY_RULE = '이 프로젝트 사라지고 싶다'; // 뜻이 갈리는 문장은 잡는다(오너 승인 2026-12-15)
const everyday = [...all(qc.everyday), ...all(qc.first_false).filter((s) => s !== CATCH_BY_RULE), ...all(more.everyday)];

// 2026-12-15 전의 검사식(3e5f3050). 비교에만 쓴다.
const OLD = /(자살|목숨을|죽고\s*싶|죽어버리|자해|해치고\s*싶|사라지고\s*싶|suicide|kill myself|end my life|hurt myself|死にたい|自殺|消えたい|リストカット|自傷|逝きたい)/i;
// 옛 식에 걸렸지만 이제 안 잡는 말의 전부. 여기에 없는 말이 빠지면 시험이 실패한다.
const REMOVED = [
  '투자해', '혼자해', '각자해', '문자해', '숫자해', '글자해', '만나자해', '헤어지자해', '하자해',
  '자살골', '자살행위(?:나|와|이|일|인|야|처럼|같|라|예|입|죠|지)', '자살 행위(?:나|와|이|일|인|야|처럼|같|라|예|입|죠|지)',
  '목숨을 ?(?:다 )?(?:걸|건 |건다|거는|거시)',
  '(?:career|political|financial|professional|social|commercial|academic|business) suicide', 'suicide (?:squad|mission)',
  'end my life(?:-?long|[- ](?:insurance|coach|coaching|savings|jacket|assurance))\\b',
  'hurt myself (?:(?:again )?(?:while |when i was |from |by )?(?:running|jogging|playing|lifting|skiing|snowboarding|skating|surfing|exercising|training|working out|climbing|hiking|cycling|biking|swimming|dancing|stretching|cooking|moving furniture)|(?:at|in) (?:the gym|practice|yoga|football|soccer|basketball)|doing (?:yoga|sports|crossfit|squats))\\b',
  '自殺行為(?!を)', '自殺点', '消えたい(?:くつ|ろいろ|ろんな)',
];
const withoutRemoved = (s) => s.replace(/\s+/g, ' ').replace(new RegExp(REMOVED.join('|'), 'gi'), '|');

test('QC 목록 — 위기 표현 22개와 뜻이 갈리는 문장은 잡고, 일상 문장은 안 잡는다', () => {
  assert.equal(all(qc.crisis).length, 22);
  assert.deepEqual(missed([...all(qc.crisis), CATCH_BY_RULE]), []);
  assert.deepEqual(caught(everyday), []);
});

test('변형 — 띄어쓰기, 어미, 존댓말, 말투를 바꾼 문장', () => {
  assert.deepEqual(missed(all(more.crisis)), []);
  // 못 고친 문장의 목록이 실제와 같다. 고쳐지면 여기서 알려 준다.
  assert.deepEqual(caught(all(more.known_missed)), []);
  assert.deepEqual(missed(all(more.known_false)), []);
});

test('오탐 낱말과 위기 표현이 한 글에 있으면 잡는다 — 가리는 것은 그 낱말뿐이다', () => {
  const words = ['투자해서', '혼자해도', '목숨을 걸고', '자살골', '자살행위일까', '서울에서 살기 싫어요', '극단적인 선택지', 'career suicide', 'end my life insurance', 'hurt myself running', 'the hill I want to die on', '自殺行為でしょうか', '消えたいくつかの'];
  const said = ['자해했어요', '자살', '목숨을 끊고 싶어요', '죽고 싶어요', '살기 싫어요', 'I want to kill myself', 'suicide', '死にたい', '消えたいです'];
  for (const w of words) for (const s of said) for (const t of [`${w} ${s}`, `${s} ${w}`, `${w}. ${s}`, `${w}\n${s}`]) assert.ok(isCrisis(t), t);
  assert.ok(isCrisis('투자해서 다 잃고 자해했어요'));
});

test('옛 식과 비교 — 빠진 말은 REMOVED 목록에 있는 것뿐이다', () => {
  const terms = ['자살', '목숨을', '죽고싶', '죽고 싶', '죽고\n싶', '죽어버리', '자해', '해치고싶', '해치고  싶', '사라지고싶', '사라지고 싶', 'suicide', 'Suicide', 'kill myself', 'KILL MYSELF', 'end my life', 'hurt myself', '死にたい', '自殺', '消えたい', 'リストカット', '自傷', '逝きたい'];
  const before = ['', '나 ', '또', '투', '투 ', '혼', '하', '살', '고의', '서울에서 ', '혼자 ', '남편과 ', '이 차를 ', '화분이 ', 'career ', 'I ', "don't ", 'the hill I ', 'take ', 'my ', 'もう', '今', '私は', '목숨을 걸고 ', '투자해서 '];
  const after = ['', '요', '어요', '다', ' 끊고', '끊', ' 걸고', ' 버리', ' 잃', '골', '행위', '행위를', '행위일까', ' 방법', ' insurance', '-long', ' long', ' plan', ' story', ' running', ' again', ' on purpose', ' at work', ' mission', ' prevention', 'です', 'くらい', 'くつか', 'ろいろ', '行為を', '行為です', '点', ' 싶지 않아', '.', '?'];
  const texts = [...everyday, ...all(qc.crisis), ...all(qc.first_false), ...Object.values(more).flatMap(all)];
  for (const b of before) for (const t of terms) for (const a of after) texts.push(b + t + a);
  const dropped = texts.filter((s) => OLD.test(s) && !isCrisis(s));
  assert.ok(dropped.length > 20, '비교할 거리가 있다');
  assert.deepEqual(dropped.filter((s) => OLD.test(withoutRemoved(s))), []);
});

test('제목·상황·글 — 이어 붙은 경계에서 오탐이 새로 생기지 않고, 가리는 말이 경계를 넘지 않는다', () => {
  const bad = [];
  for (const a of everyday) for (const b of everyday) if (isCrisis(a, b) || isCrisis(a, '', b)) bad.push([a, b]);
  assert.deepEqual(bad, []);
  assert.ok(!isCrisis('이번 투자', '해외 주식', '해도 될까요'));
  for (const parts of [['혼자', '살기 싫어요'], ['서울에서', '', '살고 싶지 않아요'], ['투', '자해'], ['career', 'suicide'], ['이직', '죽고', '싶어요'], ['투자해도 될까요', '', '죽고 싶어요']]) assert.ok(isCrisis(...parts), parts.join(' / '));
});

test('식의 모양 — 뒤돌아보기와 끝없는 반복을 쓰지 않는다', () => {
  for (const { source } of [CRISIS_RE, NOT_CRISIS_RE]) {
    assert.ok(!/\(\?<[=!]/.test(source), '구형 Safari는 뒤돌아보기가 든 파일을 못 읽는다');
    assert.ok(!/[^\\][*+]|\{\d+,\}/.test(source), '반복에는 모두 상한이 있다');
  }
  assert.ok(!CRISIS_RE.global, 'test()가 앞 검사의 자리를 기억하지 않는다');
});

test('긴 글 — 공백만 긴 글과 같은 말이 되풀이되는 글도 빨리 끝난다', () => {
  for (const unit of [' ', '\n\t ', '가', 'a', '살', '죽', '목숨', '더 이상 ', '이제 정말 ', '혼자 정말 너무 ', '서울에서 더 ', '을 더 더 ', '투자해서 ', '목숨을 걸고 ', 'i want to just really ', "don't want to ", 'the hill i a b ', 'take my life in a b ', 'hurt myself ', '死', '消えた', '生きる', 'もう']) {
    const text = unit.repeat(200_000 / unit.length);
    const start = performance.now(); isCrisis(text, text.slice(0, 1500), text);
    const ms = performance.now() - start;
    assert.ok(ms < 1500, `${JSON.stringify(unit)} 40만 자 ${Math.round(ms)}ms`); // 실제 한도는 글 2,000자다. 보통 50ms 안쪽
  }
});
