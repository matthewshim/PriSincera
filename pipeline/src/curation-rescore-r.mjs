#!/usr/bin/env node
/**
 * 큐레이션 v2 — 저장분 R(독자 적합) 로컬 재채점. 결과는 **로컬 r-map 파일에만** 쓴다.
 *
 * 사용:
 *   GEMINI_API_KEY=... node pipeline/src/curation-rescore-r.mjs --in <raw dir> --out <r-map.json> --confirm
 *   node pipeline/src/curation-rescore-r.mjs --in <raw dir> --out <r-map.json> --plan   # 호출 없이 배치 계획만
 *
 * 운영 Firestore 에 한 건도 쓰지 않는다:
 *   - callGemini 를 { recordUsage: false } 로 부른다 → ai_usage 카운터(recordAiCall/recordAiFailure) 생략.
 *     callGemini 의 Firestore 접점은 그 두 기록뿐이다.
 *   - scoreArticles 를 쓰지 않는다(실패 시 reportDegraded 경로를 타지 않게). 프롬프트는 같은 함수로 조립.
 *   - 방어선: firestore 모듈이 로드되기 전에 FIRESTORE_EMULATOR_HOST 를 닿지 않는 로컬 주소로 둔다.
 *     실수로 쓰기 코드가 끼어들어도 운영 프로젝트가 아니라 127.0.0.1:9 로 향해 실패한다.
 *   - 결과는 --out 파일(로컬)에만 쓴다. GCS·Firestore 쓰기 코드 없음.
 *
 * 무료 한도는 운영 잡과 공유한다:
 *   - KST 06:30~08:30 에는 실행을 거부한다(collector 06:00 · composer 07:00 · 발송 08:00).
 *   - 호출 간격 --gap-ms(기본 12000, 최소 10000).
 *   - 호출당 재시도 없음(maxRetries=1). 429·한도 오류면 즉시 멈추고, 그 밖의 오류도 멈춘다.
 *     이미 채운 id 는 건너뛰므로 같은 명령으로 이어서 돌릴 수 있다.
 */
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'fs';
import { join } from 'path';

process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:9';

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}
const has = (name) => process.argv.includes(`--${name}`);
const inDir = arg('in');
const outPath = arg('out');
const gapMs = Math.max(10_000, Number(arg('gap-ms', 12_000)));
const planOnly = has('plan');
if (!inDir || !outPath) { console.error('사용: --in <dir> --out <r-map.json> (--confirm | --plan)'); process.exit(2); }

// 하루치 배치 목록 (운영과 같은 12개 단위, 날짜별)
const BATCH = 12;
const files = readdirSync(inDir).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
const batches = [];
for (const f of files) {
  const raw = JSON.parse(readFileSync(join(inDir, f), 'utf-8'));
  const arts = (raw.signal || raw).articles || [];
  for (let i = 0; i < arts.length; i += BATCH) batches.push({ date: f.slice(0, 10), articles: arts.slice(i, i + BATCH) });
}
const total = batches.reduce((n, b) => n + b.articles.length, 0);
console.log(`[rescore] ${files.length}일 · ${total}건 · ${batches.length}배치 · 간격 ${gapMs / 1000}초`);
if (planOnly) process.exit(0);
if (!has('confirm')) { console.error('[rescore] --confirm 없이 Gemini 를 호출하지 않습니다.'); process.exit(2); }
if (!(process.env.GEMINI_API_KEY || '').trim()) { console.error('[rescore] GEMINI_API_KEY 없음 — 중단.'); process.exit(3); }

function kstMinutes(d = new Date()) {
  const k = new Date(d.getTime() + 9 * 3600_000);
  return k.getUTCHours() * 60 + k.getUTCMinutes();
}
const inBlackout = () => { const m = kstMinutes(); return m >= 6 * 60 + 30 && m < 8 * 60 + 30; };

const { callGemini, buildScoringPrompt, loadScoringTemplate, withReaderFit } = await import('./lib/gemini.mjs');
const template = loadScoringTemplate();

const state = existsSync(outPath) ? JSON.parse(readFileSync(outPath, 'utf-8')) : { rMap: {}, imputed: [], calls: [], stoppedBy: null };
state.rMap ||= {}; state.imputed ||= []; state.calls ||= []; state.stoppedBy = null;
const save = () => writeFileSync(outPath, JSON.stringify(state, null, 2));

let callsThisRun = 0;
for (let bi = 0; bi < batches.length; bi++) {
  const b = batches[bi];
  const todo = b.articles.filter(a => state.rMap[a.id] === undefined);
  if (!todo.length) continue;
  if (inBlackout()) { state.stoppedBy = 'KST 06:30~08:30 금지 시간대'; console.warn(`[rescore] ${state.stoppedBy} — 중단`); break; }
  if (callsThisRun > 0) await new Promise(r => setTimeout(r, gapMs));
  const prompt = buildScoringPrompt(template, todo);
  const startedAt = new Date().toISOString();
  callsThisRun++;
  try {
    const res = await callGemini(prompt, 1, {}, { recordUsage: false });
    const list = Array.isArray(res) ? res : [];
    let got = 0;
    for (const s of list) {
      if (!todo.some(a => a.id === s.id)) continue;
      const fit = withReaderFit(s);
      state.rMap[s.id] = fit.scores.R;
      if (fit.imputed) state.imputed.push(s.id);
      got++;
    }
    state.calls.push({ batch: bi + 1, date: b.date, n: todo.length, got, ok: true, startedAt });
    console.log(`[rescore] 배치 ${bi + 1}/${batches.length} (${b.date}) ${got}/${todo.length}건`);
    save();
  } catch (err) {
    const msg = String(err?.message || err);
    const quota = err?.status === 429 || /\b429\b|Too Many Requests|RESOURCE_EXHAUSTED|quota/i.test(msg);
    state.calls.push({ batch: bi + 1, date: b.date, n: todo.length, got: 0, ok: false, startedAt, error: msg.slice(0, 200) });
    state.stoppedBy = quota ? '429/한도' : '호출 오류';
    save();
    console.error(`[rescore] 배치 ${bi + 1} 실패(${state.stoppedBy}) — 즉시 중단: ${msg.slice(0, 200)}`);
    break;
  }
}
save();
const done = Object.keys(state.rMap).length;
console.log(`[rescore] 이번 실행 호출 ${callsThisRun}회 · R 확보 ${done}/${total}건 · 대체(rImputed) ${state.imputed.length}건 · 중단 사유: ${state.stoppedBy || '없음'}`);
console.log(`[rescore] 출력: ${outPath}`);
