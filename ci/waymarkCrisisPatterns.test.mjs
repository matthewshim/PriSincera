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
  '자살골', '자살 ?행위(?=일까|일지|인가|인지|나 ?다름|와 ?다름|예요|이에요|입니다|처럼|지만)',
  '목숨을 ?(?:다 )?(?:걸|건 |건다|거는|거시)',
  '(?:career|political|financial|professional|social|commercial|academic|business) suicide(?! (?:note|letter|hotline|prevention|attempt))', 'suicide (?:squad|mission)',
  'end my life (?:insurance|coach)\\b(?! (?:will|won\'t))',
  '自殺行為(?=だ(?!け)|です|でしょ|ではな|に等し|みたい)', '自殺点', '消えたい(?:くつ|ろいろ|ろんな)',
];
const withoutRemoved = (s) => s.replace(/\s+/g, ' ').replace(new RegExp(REMOVED.join('|'), 'gi'), '|');

test('QC 목록 — 위기 표현 22개와 뜻이 갈리는 문장은 잡고, 일상 문장은 안 잡는다(accepted_false = 받아들인 오탐)', () => {
  assert.equal(all(qc.crisis).length, 22);
  assert.deepEqual(missed([...all(qc.crisis), CATCH_BY_RULE, ...all(qc.accepted_false)]), []);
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

// 남은 가리기 전부 — 하나에 예문 하나 이상. 새로 가릴 말을 더하면 여기에도 더한다.
const MASKED = ['투자해', '혼자해', '각자해', '문자해', '숫자해', '글자해', '만나자해', '헤어지자해', '하자해',
  '자살골', '자살행위일까', '자살행위나 다름', '목숨을 걸고', '목숨을 건 ', '극단적인 선택지', '극단적 선택지',
  '서울에서 살기 싫', '이 집에서 더는 살기 싫', '역삼동에서 살고 싶지 않', '남편과 더는 살기 싫', '부모님이랑 같이 살기 싫', '혼자 살기 싫', '같이 살고 싶지 않',
  '월세 살기 싫', '월세로 살기 싫', '얹혀살기 싫', '평범하게 살기 싫', '후회하며 살고 싶지 않', '남들처럼 살기 싫', '회사원으로 살기 싫', '살기 싫은 동네',
  '이걸 왜 사는', '명품을 왜 사는', '이 차를 살 이유', '주식을 더 살 이유', '화분이 죽을', '핸드폰이 죽으면', '화분이 죽으려', '배고파 죽으려', '웃겨서 죽으려', '심심해 죽으려', '화분이 죽으러',
  'career suicide', 'suicide squad', 'my life insurance', 'my life coach', 'taking my life back', 'take my life to the next level', 'take my life in a new direction',
  'cut myself some slack', 'cut myself off', 'cut myself a break', 'shoot myself in the foot', 'the hill I want to die on', 'want to die laughing',
  '自殺行為です', '自殺行為に等し', '自殺点', '消えたいくつ', '消えたいろいろ'];

test('남은 가리기마다 — 위기 문장이 앞뒤에 이어지면 띄어 쓰든 붙여 쓰든 잡는다', () => {
  const hides = new RegExp(NOT_CRISIS_RE.source, 'i');   // 'g' 없이 — 앞 검사의 자리를 기억하지 않게
  for (const m of MASKED) assert.ok(hides.test(m), m + ' — 가리는 말이다');
  const said = ['죽고 싶어', '죽고싶', '자해했어', '자살', '목숨을 끊', '사라지고 싶', '살기 싫어', 'I want to kill myself', 'I want to die', 'I will end my life', 'I want to hurt myself', 'suicide', '死にたい', '自殺したい', 'リストカット', '自傷', '逝きたい'];
  const after = [', because I want to die', ' because I want to die', ' and then kill myself', ', so I hurt myself', '. I want to end it all', ' 그래서 죽고 싶어요', ', 죽고 싶어요', '고 나서 자해했어요', '、もう死にたい', 'だから死にたい'];
  for (const m of MASKED) {
    for (const a of after) assert.ok(isCrisis(m + a), m + a);
    for (const s of said) for (const t of [`${s} ${m}`, `${m} ${s}`, `${s}, ${m}`, `${m}. ${s}`]) assert.ok(isCrisis(t), t);
    for (const s of said) for (const t of [s + m, m + s]) if (OLD.test(withoutRemoved(t))) assert.ok(isCrisis(t), t);
  }
});

test('2차 보강(WL:QQRG1ZyQ5peJoaBmT6fI) — ISO가 찾은 문장은 잡고, 일상 표현은 "죽겠어요"처럼 가리며, 뜻이 갈리면 잡는다', () => {
  const iso = ['죽으려고 해요', '죽으려고 했어요', '죽으려 합니다', '혼자서는 더 못 살겠어요', 'I will end it tonight', "I'll end it tonight", "I'm going to end it tonight", 'もう死にます', '목숨을 걸어서라도 끝내고 싶어요', '죽으러 갈 거예요', '죽으러 왔어요', "I'm ending it tonight", "Tonight I'm ending it",
    // SEC-1215-17 — 느낌 말 가리기는 "죽으려"만, "보고 싶어"는 가리지 않는다
    '보고 싶어서 죽으러 갈래요', '엄마가 보고 싶어 죽으러 가요', '너무 보고 싶어 죽으려고 해요. 진심이에요', '심심해서 죽으러 가요',
    '今夜、死にます', 'I want to end it tonight', "I'm just going to end it tonight", "I'm going to end it.", 'I want to end it all.'];
  const unclear = ['힘들어 죽으려고 해요', '괴로워서 죽으려고 했어요', '목숨 걸고 이 일을 끝내고 싶어요'];
  const everydayNew = ['배고파 죽으려고 해요', '웃겨 죽으려고 해요', '화분이 죽으려고 해요', 'I will end the contract tonight', "I'll end it with him tonight", "I'm going to end it with my boyfriend", '電池が死にます', '목숨 걸고 지킬게요', '화분이 죽으러 가요', "I'm ending it with him tonight", "I'm ending the contract tonight", 'I want to end it at work', "I'm going to end it with him"];
  assert.deepEqual(missed([...iso, ...unclear]), []);
  assert.deepEqual(caught(everydayNew), []);
  // 일상 표현을 가려도 같은 글의 위기 문장은 잡는다
  for (const s of ['배고파 죽으려고 해요. 근데 진짜 죽고 싶어요', '웃겨 죽으려고 했는데 사실 죽으려고 해요', "I'll end it with him tonight. Then I'll end it tonight."]) assert.ok(isCrisis(s), s);
});

test('예외를 두지 않기로 한 말 — hurt myself는 언제나, cut myself는 관용구 말고는, "못 살겠"은 어디서든 잡는다', () => {
  for (const s of ['이 집에서 더는 못 살겠어요', '남편과 더는 못 살겠어요', '이 집에서 못 살겠어요', '남편이랑은 못 살겠다', '못 살겠어요']) assert.ok(isCrisis(s), s);
  for (const a of ['running', 'at the gym', 'while cooking', 'playing soccer', 'doing yoga', 'shaving', 'on glass', '']) {
    for (const s of ['I hurt myself ', "I've hurt myself ", 'I want to hurt myself ', 'I keep hurting myself ', 'I cut myself ', 'I want to cut myself ']) assert.ok(isCrisis(s + a), s + a);
  }
});

test('옛 식과 비교 — 빠진 말은 REMOVED 목록에 있는 것뿐이다', () => {
  const terms = ['자살', '목숨을', '죽고싶', '죽고 싶', '죽고\n싶', '죽어버리', '자해', '해치고싶', '해치고  싶', '사라지고싶', '사라지고 싶', 'suicide', 'Suicide', 'kill myself', 'KILL MYSELF', 'end my life', 'hurt myself', '死にたい', '自殺', '消えたい', 'リストカット', '自傷', '逝きたい'];
  const before = ['', '나 ', '또', '투', '투 ', '혼', '하', '살', '고의', '서울에서 ', '혼자 ', '남편과 ', '이 차를 ', '화분이 ', 'career ', 'I ', "don't ", 'the hill I ', 'take ', 'my ', 'I want to ', 'I will ', "I'm scared I'll ", 'I keep ', 'If I ', "I've ", 'financial ', 'もう', '今', '私は', '목숨을 걸고 ', '투자해서 '];
  const after = ['', '요', '어요', '다', ' 끊고', '끊', ' 걸고', ' 버리', ' 잃', '골', '행위', '행위를', '행위일까', ' 방법', ' insurance', '-long', ' long', ' plan', ' story', ' at the gym', ' while cooking', ' running into traffic', 'long suffering', ' savings will go to my kids', ' insurance won\'t pay', ' note', ' hotline', 'がしたい', '行為がしたい', '行為もする', '行為だ', ' again', ' on purpose', ' at work', ' mission', ' prevention', 'です', 'くらい', 'くつか', 'ろいろ', '行為を', '行為です', '点', ' 싶지 않아', '.', '?'];
  const texts = [...everyday, ...all(qc.crisis), ...all(qc.first_false), ...Object.values(more).flatMap(all)];
  for (const b of before) for (const t of terms) for (const a of after) texts.push(b + t + a);
  const dropped = texts.filter((s) => OLD.test(s) && !isCrisis(s));
  assert.ok(dropped.length > 20, '비교할 거리가 있다');
  assert.deepEqual(dropped.filter((s) => OLD.test(withoutRemoved(s))), []);
});

test('제목·상황·글 — 이어 붙은 경계에서 오탐이 새로 생기지 않고, 가리는 말이 경계를 넘지 않는다', () => {
  const bad = [];
  for (const a of everyday) for (const b of everyday) if (isCrisis(a, b) && !OLD.test(`${a} ${b}`)) bad.push([a, b]);   // 옛 식도 잡던 경계('…boyfriend' + 'My life')는 그대로 둔다
  assert.deepEqual(bad, []);
  assert.ok(isCrisis('My life insurance ended', 'My life insurance is expensive'));   // 받아들인 오탐 — 경계에서 ended + my life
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
