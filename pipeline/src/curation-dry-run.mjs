#!/usr/bin/env node
/**
 * 큐레이션 v2 dry-run — 저장된 데일리 시그널에 v1/v2 선정 규칙을 돌려 비교합니다.
 *
 * **쓰기 없음.** Firestore·GCS·Gemini·SMTP 를 전혀 호출하지 않습니다. 입력은 로컬 JSON 파일뿐입니다.
 *
 * 사용:
 *   node pipeline/src/curation-dry-run.mjs --in <dir> --out <dir> [--r-map <file>] [--sample 50] [--seed 20261205]
 *
 *   --in     날짜별 JSON 파일(YYYY-MM-DD.json) 폴더. 공개 API(/api/daily/{date}) 응답
 *            형태({ signal: {...} })와 Firestore daily_signals 문서 형태({ articles, dm_picks }) 둘 다 받는다.
 *   --out    리포트 출력 폴더 (report.json, report.md, sample-50.json)
 *   --tier-override  선택. "WIRED=2,TIME=2" — 소스 등급 변경안을 v2 쪽에만 적용해 본다(sources.json 은 건드리지 않음).
 *   --r-map  선택. { "<articleId>": R } — 재채점으로 얻은 실제 R. 없으면 각 기사의 scores.R,
 *            그것도 없으면 3(관문 통과)으로 간주해 상한·하한·최소 보장의 효과만 본다.
 *
 * 한계: composer 는 선정 결과로 daily_signals.articles 를 덮어쓰므로, v1 에서 잘린 기사
 * (14점 미만 비보장분, 카테고리 8개 초과분)는 어디에도 남지 않는다. 이 스크립트의 후보 풀은
 * "v1 이 노출한 기사"이며, v2 가 새로 넣을 수 있는 기사는 그 안에서만 찾는다.
 */
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { applyTierWeights, selectTopN, getReaderFit } from './lib/scoring.mjs';
import { filterAndCapArticlesV1, filterAndCapArticlesV2, applyReaderFitGate, CURATION_V2_RULES } from './services/ScoringService.mjs';

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}
const inDir = arg('in');
const outDir = arg('out');
const rMapPath = arg('r-map');
const sampleN = Number(arg('sample', 50));
let seed = Number(arg('seed', 20261205));
if (!inDir || !outDir) {
  console.error('사용: --in <dir> --out <dir> [--r-map <file>]');
  process.exit(2);
}
const tierOverride = Object.fromEntries(String(arg("tier-override", "")).split(",").filter(Boolean).map(kv => { const [k, v] = kv.split("="); return [k.trim(), Number(v)]; }));
const rMapRaw = rMapPath ? JSON.parse(readFileSync(rMapPath, 'utf-8')) : null;
const rMap = rMapRaw ? (rMapRaw.rMap || rMapRaw) : null;   // curation-rescore-r.mjs 출력({ rMap }) 또는 평평한 { id: R }

/** selectTopN 의 console.log 를 잠시 막는다 — 리포트 출력만 남기려고 */
function quiet(fn) {
  const log = console.log;
  console.log = () => {};
  try { return fn(); } finally { console.log = log; }
}

function withR(a) {
  if (tierOverride[a.source] !== undefined) a = { ...a, tier: tierOverride[a.source] };
  if (rMap && rMap[a.id] !== undefined) return { ...a, scores: { ...(a.scores || {}), R: rMap[a.id] } };
  return a;
}

const countBy = (list) => list.reduce((m, a) => { m[a.category] = (m[a.category] || 0) + 1; return m; }, {});
const brief = (a) => ({
  id: a.id, title: a.title, source: a.source, category: a.category, tier: a.tier,
  totalScore: a.totalScore, weightedScore: a.weightedScore, R: a.scores?.R ?? null,
});

const files = readdirSync(inDir).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
const days = [];
const v2PassedAll = [];

for (const f of files) {
  const date = f.slice(0, 10);
  const raw = JSON.parse(readFileSync(join(inDir, f), 'utf-8'));
  const doc = raw.signal || raw;
  const stored = (doc.articles || []).map(withR);
  const storedDm = doc.dm_picks || stored.filter(a => a.isDmPick).map(a => a.id);
  const hasRealR = stored.some(a => a.scores && a.scores.R !== undefined);

  // 현행 = 실제로 노출된 기사 (저장분 그대로 — 등급 변경안이 있어도 현행 쪽은 저장된 가중 점수를 쓴다)
  const current = doc.articles || [];

  // v1 을 저장분에 다시 돌려 재현성 확인 (저장분이 v1 의 고정점인지)
  const v1Re = filterAndCapArticlesV1(applyTierWeights(current), storedDm).filteredArticles;
  const v1Reproduces = v1Re.length === current.length && v1Re.every(a => current.some(s => s.id === a.id));

  // v2 = composer 와 같은 순서: R 관문 → 가중치(통과분만) → DM 5 (통과분 안에서) → 선정
  const gate = applyReaderFitGate(stored);
  const weighted = applyTierWeights(gate.passed);
  const dmV2 = quiet(() => selectTopN(weighted, 5)).map(a => a.id);
  const v2 = filterAndCapArticlesV2(weighted, dmV2);
  const v2Ids = new Set(v2.filteredArticles.map(a => a.id));
  const curIds = new Set(current.map(a => a.id));

  const v2CatCount = countBy(v2.filteredArticles);
  const dropped = current.filter(a => !v2Ids.has(a.id)).map(a => {
    let reason;
    if (getReaderFit(a) <= CURATION_V2_RULES.R_GATE_MAX_DROP) reason = 'R 관문(R≤2)';
    else if ((a.weightedScore ?? 0) < CURATION_V2_RULES.MIN_WEIGHTED_SCORE) reason = '가중 14점 미만(최소 보장 아님)';
    else if ((v2CatCount[a.category] || 0) >= CURATION_V2_RULES.MAX_PER_CATEGORY) reason = '카테고리 상한 3';
    else reason = '하루 상한 10';
    return { ...brief(a), wasDmPick: storedDm.includes(a.id), reason };
  });
  const added = v2.filteredArticles.filter(a => !curIds.has(a.id)).map(brief);

  for (const a of v2.filteredArticles) {
    v2PassedAll.push({
      date, title: a.title, source: a.source, summaryKr: a.summaryKr || null, category: a.category,
      score: { total: a.totalScore, weighted: a.weightedScore, tier: a.tier },
      R: a.scores?.R ?? null,
      selectedBy: v2.report.reasons[a.id],
      url: a.url || null,
    });
  }

  days.push({
    date,
    rSource: rMap ? 'r-map' : hasRealR ? 'stored scores.R' : 'unknown → 3',
    current: { count: current.length, dmPicks: storedDm.length, categories: countBy(current) },
    v2: {
      count: v2.filteredArticles.length, dmPicks: dmV2.length, categories: v2CatCount,
      byReason: v2.report.byReason, gateDropped: gate.dropped.length,
      dmSameAsCurrent: dmV2.length === storedDm.length && dmV2.every(id => storedDm.includes(id)),
    },
    v1ReproducesStored: v1Reproduces,
    dropped,
    added,
  });
}

// 표본: v2 통과분에서 시드 고정 무작위 추출
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pool = [...v2PassedAll];
for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
const sample = pool.slice(0, sampleN).sort((a, b) => a.date.localeCompare(b.date) || b.score.weighted - a.score.weighted)
  .map((s, i) => ({ no: i + 1, ...s, ownerVerdict: null }));

// 요약
const sum = (k) => days.reduce((s, d) => s + k(d), 0);
const totals = {
  days: days.length,
  currentExposure: sum(d => d.current.count),
  v2Exposure: sum(d => d.v2.count),
  dropped: sum(d => d.dropped.length),
  added: sum(d => d.added.length),
  droppedByReason: days.flatMap(d => d.dropped).reduce((m, x) => { m[x.reason] = (m[x.reason] || 0) + 1; return m; }, {}),
  currentCategories: days.reduce((m, d) => { for (const [k, v] of Object.entries(d.current.categories)) m[k] = (m[k] || 0) + v; return m; }, {}),
  v2Categories: days.reduce((m, d) => { for (const [k, v] of Object.entries(d.v2.categories)) m[k] = (m[k] || 0) + v; return m; }, {}),
  daysBelowFloor: days.filter(d => d.v2.count < CURATION_V2_RULES.MIN_TOTAL).map(d => d.date),
  daysFloorUsed: days.filter(d => d.v2.byReason.floor || d.v2.byReason['floor-relaxed']).map(d => d.date),
  daysDmChanged: days.filter(d => !d.v2.dmSameAsCurrent).map(d => d.date),
  daysV1NotReproduced: days.filter(d => !d.v1ReproducesStored).map(d => d.date),
  sampleSize: sample.length,
  v2PassedTotal: v2PassedAll.length,
};

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'report.json'), JSON.stringify({ generatedAt: new Date().toISOString(), rules: CURATION_V2_RULES, totals, days }, null, 2));
writeFileSync(join(outDir, 'sample-50.json'), JSON.stringify({
  note: rMap ? 'R 은 --r-map 의 재채점 값' : 'R 은 아직 없음(null). 기존 저장분은 R 도입 전에 채점되어 관문 판정 없이 3으로 간주했다. 재채점 승인 후 --r-map 으로 다시 뽑는다.',
  howToJudge: 'ownerVerdict 에 "fit" 또는 "unfit" 을 적는다. 목표: unfit ≤ 5% (50건 중 2건 이하).',
  sample,
}, null, 2));

const catOrder = ['ai', 'global', 'priority', 'attitude', 'product'];
const catStr = (c) => catOrder.map(k => `${k} ${c[k] || 0}`).join(' · ');
const md = [];
md.push(`# 큐레이션 v2 dry-run (${days[0]?.date} ~ ${days.at(-1)?.date}, ${days.length}일)`);
md.push('');
md.push(`- R 출처: ${days[0]?.rSource}`);
md.push(`- 등급 변경안(v2 쪽만): ${Object.keys(tierOverride).length ? JSON.stringify(tierOverride) : "없음"}`);
md.push(`- 노출 합계: 현행 ${totals.currentExposure} → v2 ${totals.v2Exposure} (하루 평균 ${(totals.currentExposure / days.length).toFixed(1)} → ${(totals.v2Exposure / days.length).toFixed(1)})`);
md.push(`- 빠지는 기사 ${totals.dropped} · 새로 들어오는 기사 ${totals.added}`);
md.push(`- 빠지는 사유: ${Object.entries(totals.droppedByReason).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
md.push(`- 카테고리 합계 현행: ${catStr(totals.currentCategories)}`);
md.push(`- 카테고리 합계 v2:  ${catStr(totals.v2Categories)}`);
md.push(`- 하한 5 미달일: ${totals.daysBelowFloor.join(', ') || '없음'} · 하한 보충이 작동한 날: ${totals.daysFloorUsed.join(', ') || '없음'}`);
md.push(`- DM 픽이 현행과 달라지는 날: ${totals.daysDmChanged.join(', ') || '없음'}`);
md.push(`- 저장분에 v1 을 다시 돌렸을 때 재현 안 되는 날: ${totals.daysV1NotReproduced.join(', ') || '없음'}`);
md.push('');
md.push('| 날짜 | 현행 | v2 | 빠짐 | 새로 | 현행 카테고리 | v2 카테고리 |');
md.push('|---|---|---|---|---|---|---|');
for (const d of days) {
  md.push(`| ${d.date} | ${d.current.count} | ${d.v2.count} | ${d.dropped.length} | ${d.added.length} | ${catStr(d.current.categories)} | ${catStr(d.v2.categories)} |`);
}
md.push('');
for (const d of days) {
  md.push(`## ${d.date} — 현행 ${d.current.count} → v2 ${d.v2.count}`);
  md.push(`선정 사유: ${Object.entries(d.v2.byReason).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
  md.push('');
  if (d.dropped.length) {
    md.push('빠지는 기사:');
    for (const x of d.dropped) md.push(`- [${x.category}] ${x.title} — ${x.source} (가중 ${x.weightedScore}, T${x.tier}${x.wasDmPick ? ', DM' : ''}) · ${x.reason}`);
  }
  if (d.added.length) {
    md.push('새로 들어오는 기사:');
    for (const x of d.added) md.push(`- [${x.category}] ${x.title} — ${x.source} (가중 ${x.weightedScore})`);
  }
  md.push('');
}
writeFileSync(join(outDir, 'report.md'), md.join('\n'));

console.log(md.slice(0, 13 + days.length + 3).join('\n'));
console.log(`\n출력: ${join(outDir, 'report.json')}, report.md, sample-50.json`);
