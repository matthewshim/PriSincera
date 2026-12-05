#!/usr/bin/env node
/**
 * 큐레이션 v2 단위 테스트: ScoringService (R 관문 · 최소 보장 · 상한 · 하한) + R 파싱
 *
 * 실행: node pipeline/src/tests/test-curation-v2.mjs
 * 네트워크·Firestore·Gemini·SMTP 호출 없음 (순수 함수만 import).
 *
 * fixtures/curation-v1-golden.json 은 v2 코드를 넣기 **전** 구현으로 같은 픽스처를
 * 돌려 캡처한 출력이다. 플래그가 꺼져 있으면 지금 구현도 이와 바이트 동일해야 한다.
 */
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import {
  filterAndCapArticles, filterAndCapArticlesV2, applyReaderFitGate, isCurationV2, CURATION_V2_RULES,
  prepareCurationPool, GATE_EMPTY_REASON,
} from '../services/ScoringService.mjs';
import { buildCandidatePoolDoc, persistCandidatePool } from '../services/CandidatePoolService.mjs';
import { applyTierWeights, normalizeReaderFit, getReaderFit, reconcileTotal } from '../lib/scoring.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

let passed = 0;
let failed = 0;

function assert(condition, msg) {
  if (condition) {
    console.log(`  ✅ ${msg}`);
    passed++;
  } else {
    console.error(`  ❌ ${msg}`);
    failed++;
  }
}

/** 테스트용 아티클. ws = 가중 점수(직접 지정), r = R (undefined 면 필드 없음) */
function art(id, category, ws, r, extra = {}) {
  const scores = { S: 3, I: 3, G: 3, N: 3, A: 3, L: 3 };
  if (r !== undefined) scores.R = r;
  return { id, category, tier: 2, totalScore: ws, weightedScore: ws, scores, ...extra };
}
const ids = (res) => res.filteredArticles.map(a => a.id);
const v2 = (list, dm = []) => filterAndCapArticles(list, dm, { curationV2: true });

console.log('\n═══ 큐레이션 v2: ScoringService 단위 테스트 ═══\n');

// ── 1. 플래그 off — 변경 전 구현과 바이트 동일 ──
console.log('🔒 플래그 off 바이트 동일성 (변경 전 골든 대비):');
const fixture = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'curation-fixture.json'), 'utf-8'));
const goldenRaw = readFileSync(join(__dirname, 'fixtures', 'curation-v1-golden.json'), 'utf-8');
const golden = JSON.parse(goldenRaw);
assert(fixture.length === golden.length && fixture.length >= 20, `픽스처 시나리오 ${fixture.length}개 = 골든 ${golden.length}개`);

const savedEnv = process.env.CURATION_V2;
for (const [label, envVal] of [['env 미설정', undefined], ['CURATION_V2=false', 'false'], ['CURATION_V2=""', '']]) {
  if (envVal === undefined) delete process.env.CURATION_V2; else process.env.CURATION_V2 = envVal;
  const out = fixture.map(s => filterAndCapArticles(s.weighted, s.dmPickIds));
  const same = JSON.stringify(out) + '\n' === goldenRaw;
  const mism = out.map((o, i) => JSON.stringify(o) === JSON.stringify(golden[i]) ? null : fixture[i].name).filter(Boolean);
  assert(same, `${label}: 전체 출력 JSON.stringify 가 골든 파일과 바이트 동일${mism.length ? ` (불일치: ${mism.join(',')})` : ''}`);
}
{
  const out = fixture.map(s => filterAndCapArticles(s.weighted, s.dmPickIds, { curationV2: false }));
  assert(JSON.stringify(out) + '\n' === goldenRaw, 'opts.curationV2=false 명시: 골든과 바이트 동일');
}
{
  process.env.CURATION_V2 = 'true';
  const out = fixture.map(s => filterAndCapArticles(s.weighted, s.dmPickIds, { curationV2: false }));
  assert(JSON.stringify(out) + '\n' === goldenRaw, 'env=true 여도 opts.curationV2=false 가 우선 — 골든과 동일');
  const outOn = fixture.map(s => filterAndCapArticles(s.weighted, s.dmPickIds));
  assert(JSON.stringify(outOn) + '\n' !== goldenRaw, 'env=true 면 v2 경로를 탄다(골든과 달라짐)');
}
if (savedEnv === undefined) delete process.env.CURATION_V2; else process.env.CURATION_V2 = savedEnv;

// ── 2. 플래그 파싱 ──
console.log('\n🚩 CURATION_V2 플래그 파싱:');
assert(isCurationV2({}) === false, '미설정 → false (기본값)');
assert(isCurationV2({ CURATION_V2: 'false' }) === false, '"false" → false');
assert(isCurationV2({ CURATION_V2: '1' }) === false, '"1" → false (true 만 켠다)');
assert(isCurationV2({ CURATION_V2: 'true' }) === true, '"true" → true');
assert(isCurationV2({ CURATION_V2: ' TRUE ' }) === true, '" TRUE " → true (공백·대소문자 무시)');

// ── 3. R 파싱 (없거나 잘못되면 3) ──
console.log('\n🔢 R 정규화 (gemini.mjs 파싱이 쓰는 함수):');
assert(normalizeReaderFit(undefined) === 3, 'R 없음 → 3');
assert(normalizeReaderFit(null) === 3, 'null → 3');
assert(normalizeReaderFit(0) === 3, '0 (범위 밖) → 3');
assert(normalizeReaderFit(6) === 3, '6 (범위 밖) → 3');
assert(normalizeReaderFit(2.5) === 3, '2.5 (정수 아님) → 3');
assert(normalizeReaderFit('abc') === 3, '"abc" → 3');
assert(normalizeReaderFit('') === 3, '빈 문자열 → 3');
assert(normalizeReaderFit('4') === 4, '"4" → 4');
assert(normalizeReaderFit(1) === 1 && normalizeReaderFit(5) === 5, '1·5 그대로');
assert(getReaderFit({}) === 3 && getReaderFit({ scores: { S: 5 } }) === 3, 'scores.R 이 없는 기존 저장분 → 3');
assert(getReaderFit({ scores: { R: 2 } }) === 2, 'scores.R=2 → 2');

// gemini.mjs 의 withReaderFit — gemini.mjs 는 SDK 를 import 하지만 네트워크 호출은 함수 실행 시에만 한다
const { withReaderFit } = await import('../lib/gemini.mjs');
{
  const full = withReaderFit({ scores: { S: 4, I: 4, G: 4, N: 4, A: 4, L: 4, R: 5 } });
  assert(JSON.stringify(full.scores) === JSON.stringify({ S: 4, I: 4, G: 4, N: 4, A: 4, L: 4, R: 5 }) && full.imputed === false, 'withReaderFit: R=5 보존, 6항목 그대로, imputed=false');
  const miss = withReaderFit({ scores: { S: 4 } });
  assert(miss.scores.R === 3 && miss.imputed === true, 'withReaderFit: R 누락 → R=3 + imputed=true (rImputed 대상)');
  const bad = withReaderFit({ scores: { S: 4, R: 9 } });
  assert(bad.scores.R === 3 && bad.imputed === true, 'withReaderFit: R=9(무효) → R=3 + imputed=true');
  const str = withReaderFit({ scores: { S: 4, R: "2" } });
  assert(str.scores.R === 2 && str.imputed === false, 'withReaderFit: "2" → 2, imputed=false');
  const top = withReaderFit({ scores: { S: 4 }, R: 2 });
  assert(top.scores.R === 2 && top.imputed === false, 'withReaderFit: 최상위 R 도 읽음');
  const none = withReaderFit({});
  assert(none.scores.R === 3 && none.imputed === true, 'withReaderFit: scores 자체가 없어도 예외 없음, imputed=true');
  const actual3 = withReaderFit({ scores: { R: 3 } });
  assert(actual3.imputed === false, '실제 R=3 은 imputed=false — "모름"과 구분된다');
}

// ── 4. R 관문 ──
console.log('\n🚪 R 관문 (R ≤ 2 무조건 탈락):');
{
  const list = [
    art('hi_r1', 'global', 45, 1), art('hi_r2', 'global', 40, 2), art('ok_r3', 'global', 20, 3),
    art('ok_none', 'ai', 20, undefined), art('ok_r5', 'product', 18, 5),
  ];
  const res = v2(list, ['hi_r1']);
  assert(!ids(res).includes('hi_r1'), '가중 45점 + DM 픽이라도 R=1 이면 탈락');
  assert(!ids(res).includes('hi_r2'), '가중 40점이라도 R=2 면 탈락');
  assert(ids(res).includes('ok_r3'), 'R=3 은 통과');
  assert(ids(res).includes('ok_none'), 'R 없음 → 3 간주로 통과');
  assert(res.report.gateDropped.join() === 'hi_r1,hi_r2', `report.gateDropped = ${res.report.gateDropped.join()}`);
  assert(res.report.dmGateDropped.join() === 'hi_r1', 'report.dmGateDropped 에 관문 탈락 DM 기록');
  const g = applyReaderFitGate(list);
  assert(g.passed.length === 3 && g.dropped.length === 2, 'applyReaderFitGate: 통과 3 / 탈락 2');
  // 관문을 가중치보다 먼저 거는 composer 순서: 탈락분은 가중치 계산 대상에서 빠진다
  const weighted = applyTierWeights(g.passed);
  assert(weighted.every(a => getReaderFit(a) >= 3) && weighted.length === 3, '가중치는 관문 통과분에만 적용');
}

// ── 5. 카테고리 최소 보장 1 (R 관문 통과분만) ──
console.log('\n🧺 카테고리 최소 보장 1:');
{
  const list = [
    ...Array.from({ length: 6 }, (_, i) => art(`ai${i}`, 'ai', 30 - i, 4)),
    art('gl0', 'global', 22, 4), art('gl1', 'global', 21, 4),   // 하한 5 가 개입하지 않도록 공급 확보
    art('att_low', 'attitude', 8, 3),        // 14점 미만이지만 보장
    art('att_low2', 'attitude', 7, 3),       // 보장은 1개뿐
    art('pri_low_r2', 'priority', 9, 2),     // R=2 → 보장 대상 아님
  ];
  const res = v2(list);
  assert(ids(res).includes('att_low'), '14점 미만이라도 카테고리 최고점 1건은 보장');
  assert(!ids(res).includes('att_low2'), '보장은 카테고리당 1건 (2번째는 14점 미만이라 제외)');
  assert(!ids(res).includes('pri_low_r2'), 'R=2 기사는 최소 보장도 받지 못함');
  assert(res.report.reasons.att_low === 'guarantee', '선정 사유 = guarantee');
}

// ── 6. 카테고리 상한 3 · 총 상한 10 (DM 포함) ──
console.log('\n📏 카테고리 상한 3 · 총 상한 10:');
{
  const cats = ['attitude', 'priority', 'ai', 'global', 'product'];
  const list = [];
  cats.forEach((c, ci) => { for (let i = 0; i < 6; i++) list.push(art(`${c}${i}`, c, 40 - i - ci * 0.1, 4)); });
  const dm = ['ai0', 'ai1', 'global0', 'product0', 'attitude0'];
  const res = v2(list, dm);
  const per = {};
  res.filteredArticles.forEach(a => { per[a.category] = (per[a.category] || 0) + 1; });
  assert(res.filteredArticles.length === 10, `공급 30개(전부 고득점) → 하루 상한 10 (실제 ${res.filteredArticles.length})`);
  assert(Object.values(per).every(n => n <= 3), `카테고리별 최대 3 (${JSON.stringify(per)})`);
  assert(dm.every(id => ids(res).includes(id)), 'DM 픽 5개는 모두 포함');
  assert(cats.every(c => per[c] >= 1), '5개 카테고리 모두 1개 이상');
  const sortedOk = res.filteredArticles.every((a, i, arr) => i === 0 || arr[i - 1].weightedScore >= a.weightedScore);
  assert(sortedOk, '최종 목록은 가중 점수 내림차순');
}
{
  // DM 이 한 카테고리에 4개 몰린 경우 — DM 은 유지, 그 카테고리에 더 넣지 않음
  const list = [
    ...Array.from({ length: 6 }, (_, i) => art(`ai${i}`, 'ai', 40 - i, 5)),
    ...Array.from({ length: 3 }, (_, i) => art(`gl${i}`, 'global', 20 - i, 4)),
  ];
  const dm = ['ai0', 'ai1', 'ai2', 'ai3', 'gl0'];
  const res = v2(list, dm);
  const aiCount = res.filteredArticles.filter(a => a.category === 'ai').length;
  assert(aiCount === 4, `DM 4개가 같은 카테고리면 4개 유지, 추가 없음 (ai=${aiCount})`);
  assert(!ids(res).includes('ai4'), '상한 초과 카테고리의 비 DM 기사(ai4, 36점)는 제외');
  assert(['gl0', 'gl1', 'gl2'].every(id => ids(res).includes(id)), 'DM 이 카테고리 상한 슬롯을 먹는다: global 3개(DM 1 + 2)');
}
{
  // DM 은 총 상한 10 에도 포함되어 센다
  const list = [];
  ['attitude', 'priority', 'ai', 'global', 'product'].forEach(c => {
    for (let i = 0; i < 3; i++) list.push(art(`${c}${i}`, c, 30 - i, 4));
  });
  const res = v2(list, ['attitude2', 'priority2', 'ai2', 'global2', 'product2']);
  assert(res.filteredArticles.length === 10, `DM 5 + 일반 5 = 10 (실제 ${res.filteredArticles.length})`);
}

// ── 7. 하한 5 (공급이 적은 날) ──
console.log('\n🪫 하한 5:');
{
  const list = [
    art('a', 'ai', 30, 5), art('b', 'ai', 25, 4),
    art('c', 'ai', 12, 3), art('d', 'ai', 11, 3), art('e', 'ai', 10, 3), art('f', 'ai', 9, 3),
    art('x_r2', 'ai', 13, 2), art('y_r1', 'ai', 13, 1),
  ];
  const res = v2(list, ['a', 'b']);
  assert(res.filteredArticles.length === 5, `통과 2개 → 하한 5 로 보충 (실제 ${res.filteredArticles.length})`);
  assert(!ids(res).includes('x_r2') && !ids(res).includes('y_r1'), '하한 보충에도 R ≤ 2 는 되살리지 않음 (13점이어도)');
  assert(ids(res).includes('c') && ids(res).includes('d') && ids(res).includes('e'), 'R=3 경계 기사를 점수순으로 보충 (c·d·e)');
  assert(!ids(res).includes('f'), '하한을 채우면 멈춤 (f 제외)');
  const r = res.report.reasons;
  assert(r.c === 'floor' || r.c === 'floor-relaxed', `보충 사유 기록 (c=${r.c})`);
  assert(['c', 'd', 'e'].some(id => r[id] === 'floor-relaxed'), '한 카테고리뿐이면 카테고리 상한 3 도 풀어서 채움');
}
{
  const list = [art('a', 'ai', 30, 5), art('b', 'global', 10, 3), art('c', 'product', 9, 2)];
  const res = v2(list, ['a']);
  assert(res.filteredArticles.length === 2, `관문 통과분이 2개뿐이면 하한 미달 그대로 2 (실제 ${res.filteredArticles.length})`);
}
{
  const res = v2([], []);
  assert(res.filteredArticles.length === 0 && res.catSummary === '', '빈 입력 → 빈 출력, 예외 없음');
}
{
  // 하한 단계는 카테고리 상한을 먼저 지킨다
  const list = [
    art('a1', 'ai', 20, 4), art('a2', 'ai', 19, 4), art('a3', 'ai', 18, 4), art('a4', 'ai', 13, 4),
    art('g1', 'global', 6, 3),
  ];
  const res = v2(list, []);
  assert(res.filteredArticles.length === 5, '하한 5 충족');
  assert(ids(res).includes('g1') && res.report.reasons.g1 === 'guarantee', 'global 1건은 최소 보장으로 들어옴');
  assert(res.report.reasons.a4 === 'floor-relaxed', 'ai 3개가 찬 뒤 4번째는 상한을 푼 단계에서만 들어옴');
}

// ── 8. R 을 모르는 데이터 (전부 3 간주) — 상한·하한·보장만 작동 ──
console.log('\n❔ R 없는 데이터:');
{
  const list = [];
  ['global', 'ai'].forEach(c => { for (let i = 0; i < 8; i++) list.push(art(`${c}${i}`, c, 30 - i, undefined)); });
  const res = v2(list, ['global0', 'global1', 'ai0', 'ai1', 'global2']);
  assert(res.report.gateDropped.length === 0, 'R 이 하나도 없으면 관문 탈락 0');
  const per = {};
  res.filteredArticles.forEach(a => { per[a.category] = (per[a.category] || 0) + 1; });
  assert(per.global === 3 && per.ai === 3, `상한만 작동: global 3 · ai 3 (${JSON.stringify(per)})`);
}

// ── 9. 픽스처 전 시나리오 불변식 (v2) ──
console.log('\n🧪 v2 불변식 (픽스처 20 시나리오):');
{
  let bad = [];
  for (const s of fixture) {
    const res = filterAndCapArticlesV2(s.weighted, s.dmPickIds);
    const out = res.filteredArticles;
    const passedPool = s.weighted.filter(a => getReaderFit(a) >= 3);
    const dmIn = s.dmPickIds.filter(id => passedPool.some(a => a.id === id));
    const per = {}; const dmPer = {};
    out.forEach(a => { per[a.category] = (per[a.category] || 0) + 1; if (s.dmPickIds.includes(a.id)) dmPer[a.category] = (dmPer[a.category] || 0) + 1; });
    const checks = [
      ['총 ≤ 10', out.length <= CURATION_V2_RULES.MAX_TOTAL],
      ['카테고리 ≤ max(3, DM수)', Object.entries(per).every(([c, n]) => n <= Math.max(3, dmPer[c] || 0))],
      ['R ≥ 3 만', out.every(a => getReaderFit(a) >= 3)],
      ['하한 = min(5, 통과 수) 이상', out.length >= Math.min(CURATION_V2_RULES.MIN_TOTAL, passedPool.length)],
      ['관문 통과 DM 전부 포함', dmIn.every(id => out.some(a => a.id === id))],
      ['중복 없음', new Set(out.map(a => a.id)).size === out.length],
    ];
    for (const [name, ok] of checks) if (!ok) bad.push(`${s.name}:${name}`);
  }
  assert(bad.length === 0, `20 시나리오 × 6 불변식 전부 성립${bad.length ? ` (위반: ${bad.join(', ')})` : ''}`);
}

// ── 10. 관문 통과 0개 → v1 폴백 + degraded(curation_v2_gate_empty) ──
console.log('\n🧯 관문 통과 0개 폴백:');
{
  const calls = [];
  const spy = (what, count) => calls.push({ what, count });
  const allBad = [art('b1', 'global', 30, 1), art('b2', 'global', 25, 2), art('b3', 'ai', 20, 2)];
  const prep = prepareCurationPool(allBad, { curationV2: true, onDegraded: spy });
  assert(prep.fellBack === true && prep.curationV2 === false, '전부 R≤2 → 그날만 v1 으로 폴백');
  assert(prep.pool.length === 3, '폴백 시 후보 풀은 전체(관문 미적용) — DM 5 선정 가능');
  assert(calls.length === 1 && calls[0].what === 'curation_v2_gate_empty' && calls[0].what === GATE_EMPTY_REASON && calls[0].count === 3,
    `reportDegraded("curation_v2_gate_empty", 3) 1회 호출 (${JSON.stringify(calls)})`);

  const calls2 = [];
  const ok = prepareCurationPool([art('g1', 'ai', 20, 4), art('g2', 'ai', 18, 2)], { curationV2: true, onDegraded: (w) => calls2.push(w) });
  assert(!ok.fellBack && ok.curationV2 && ok.pool.length === 1 && calls2.length === 0, '통과분이 있으면 폴백·degraded 없음');

  const calls3 = [];
  const off = prepareCurationPool(allBad, { curationV2: false, onDegraded: (w) => calls3.push(w) });
  assert(off.pool === allBad && off.gate === null && calls3.length === 0, '플래그 off: 관문 없음, 입력 배열 그대로, degraded 없음');

  const calls4 = [];
  const empty = prepareCurationPool([], { curationV2: true, onDegraded: (w) => calls4.push(w) });
  assert(!empty.fellBack && calls4.length === 0, '입력 0건은 폴백·degraded 아님 (수집 0건은 composer 가 앞에서 처리)');

  // 폴백 뒤 선정은 v1 과 동일해야 한다
  const w = applyTierWeights(prep.pool);
  const a1 = filterAndCapArticles(w, ['b1'], { curationV2: prep.curationV2 });
  const a2 = filterAndCapArticles(w, ['b1'], { curationV2: false });
  assert(JSON.stringify(a1) === JSON.stringify(a2), '폴백일의 선정 결과는 v1 과 바이트 동일');
}

// ── 11. 후보 풀 보존 (daily_signal_candidates) — 저장 실패가 흐름을 깨지 않음 ──
console.log('\n🗄️ 후보 풀 보존:');
{
  const scored = [art('p1', 'ai', 30, 5), art('p2', 'global', 25, 1), art('p3', 'ai', 10, undefined, { extra: undefined })];
  const prep = prepareCurationPool(scored, { curationV2: true });
  const weighted = applyTierWeights(prep.pool);
  const sel = filterAndCapArticles(weighted, ['p1'], { curationV2: prep.curationV2 });
  const args = { date: '2026-12-05', scored, weighted, filtered: sel.filteredArticles, dmPickIds: ['p1'], curationV2: prep.curationV2, gate: prep.gate, fellBack: prep.fellBack };
  const before = JSON.stringify(sel);

  const doc = buildCandidatePoolDoc(args);
  assert(doc.total === 3 && doc.articles.length === 3, '관문 탈락분까지 전체 3건 보존');
  const byId = Object.fromEntries(doc.articles.map(a => [a.id, a]));
  assert(byId.p2.gatePassed === false && byId.p2.weightedScore === null && byId.p2.selected === false, 'R=1 기사: gatePassed=false, weightedScore=null(가중치 미적용), selected=false');
  assert(byId.p1.selected === true && byId.p1.isDmPick === true, '선정·DM 표시');
  assert(!('extra' in byId.p3), 'undefined 필드는 제거(Firestore 거부 방지)');
  assert(doc.curationV2 === true && doc.gateDroppedCount === 1 && doc.dm_picks.join() === 'p1', '메타: curationV2·gateDroppedCount·dm_picks');

  const saved = [];
  const okSave = await persistCandidatePool(async (d, x) => { saved.push([d, x]); }, args);
  assert(okSave === true && saved.length === 1 && saved[0][0] === '2026-12-05', '정상 저장 → true, 날짜 키로 1회 저장');

  const warn = console.warn; let warned = 0; console.warn = () => { warned++; };
  let threw = false, r1, r2, r3;
  try {
    r1 = await persistCandidatePool(async () => { throw new Error('PERMISSION_DENIED'); }, args);   // 비동기 거부
    r2 = await persistCandidatePool(() => { throw new Error('sync boom'); }, args);              // 동기 예외
    r3 = await persistCandidatePool(async () => {}, { ...args, scored: null, filtered: { notArray: 1 } }); // 조립 단계 예외
  } catch { threw = true; }
  console.warn = warn;
  assert(!threw, '저장 함수가 던져도 persistCandidatePool 은 던지지 않는다 (발송 경로 보호)');
  assert(r1 === false && r2 === false, '비동기 거부·동기 예외 모두 false 반환');
  assert(r3 === false, '문서 조립이 실패해도 false 반환');
  assert(warned === 3, `실패마다 경고 1줄 (${warned})`);
  assert(JSON.stringify(sel) === before, '후보 풀 저장(성공·실패)이 선정 결과를 바꾸지 않음');
}

// ── 12. total 방어 (R 합산만 교정) · 후보 풀 expireAt ──
console.log('\n[12] total 방어 · 후보 풀 보존 기간');
{
  const s = { S: 4, I: 3, G: 2, N: 3, A: 4, L: 3, R: 2 }; // 6항목 합 19
  const ok = reconcileTotal(s, 19);
  assert(ok.total === 19 && !ok.corrected && !ok.mismatch, '정상: total = 6항목 합 → 그대로');
  const withR = reconcileTotal(s, 21);
  assert(withR.total === 19 && withR.corrected && !withR.mismatch, 'R 합산(19+2=21) → 6항목 합 19 로 교정');
  const other = reconcileTotal(s, 23);
  assert(other.total === 23 && !other.corrected && other.mismatch, '기타 불일치(23) → 모델 total 유지, 불일치로만 집계');
  const noR = reconcileTotal({ S: 4, I: 3, G: 2, N: 3, A: 4, L: 3 }, 22);
  assert(noR.total === 22 && noR.mismatch && !noR.corrected, 'R 없이 불일치 → 교정하지 않음');
  const doc = buildCandidatePoolDoc({ date: '2026-12-05', scored: [], weighted: [], filtered: [], dmPickIds: [] });
  const days = (doc.expireAt - Date.now()) / 86400e3;
  assert(doc.expireAt instanceof Date && days > 89.9 && days <= 90, `expireAt 은 Date(Timestamp 저장), 약 90일 뒤 (${days.toFixed(3)})`);
}

console.log(`\n═══════════════════════════════════════`);
console.log(`큐레이션 v2 테스트 결과: ${passed} 통과 / ${failed} 실패`);
console.log(`═══════════════════════════════════════\n`);

if (failed > 0) process.exit(1);
