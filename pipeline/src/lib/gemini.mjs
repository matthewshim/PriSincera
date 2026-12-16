/**
 * Gemini Flash API 클라이언트 — 아티클 스코어링 및 콘텐츠 생성
 */
import './test-net-block.mjs';   // 시험 중 운영 연결 막기 — 맨 앞에 둔다(운영에서는 꺼져 있다)
import { GoogleGenerativeAI } from '@google/generative-ai';
import { recordAiCall, recordAiFailure, recordAiServed } from './ai-usage.mjs';
/* 폴백이 조용하면 잡은 성공으로 끝나고 Q1 은 초록을 띄운다(2026-12-01) */
import { reportDegraded } from './job-run.mjs';
import { normalizeReaderFit, isValidReaderFit, reconcileTotal } from './scoring.mjs';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const TEMPLATES_DIR = join(__dirname, '..', 'templates');

let genAI = null;
function getGenAI() {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) throw new Error('GEMINI_API_KEY 환경변수가 설정되지 않았습니다.');
  if (!genAI) {
    genAI = new GoogleGenerativeAI(apiKey);
  }
  return genAI;
}

/**
 * 프롬프트 템플릿을 로드합니다.
 */
function loadTemplate(name) {
  return readFileSync(join(TEMPLATES_DIR, name), 'utf-8');
}

// 503(구글 측 모델 용량 부족) 발생 시 사이클 재시도 전 대기 시간. 수요 스파이크는
// 수 분~수십 분 단위라 지수 백오프(총 ~32초)로는 절대 못 넘긴다.
const OVERLOAD_WAITS_MS = [30_000, 60_000, 120_000, 180_000, 300_000];

/**
 * Gemini 모델 후보군 — **이 파일이 정본이다**. admin-api.mjs 도 이걸 import 한다.
 *
 * `-latest` 같은 이동 별칭은 쓰지 않는다. 2026-06-08 당시 `gemini-flash-latest` 는
 * 무료 등급에서 안정적이었고 문서에도 그렇게 적혔다(api_usage_analysis v1.2). 그 근거가
 * 틀린 게 아니라, **별칭이 가리키는 세대가 옮겨갔고 코드의 전제만 그대로 남았다.**
 *
 * 되돌림(2026-12-17, WL:AjYt6OkTVe2p5Gxhcc6u): 12-14 교체(fe9fabe)가 되돌리기 기준(예비 모델 응답
 *   배치의 R 대체·점수 부풀림)에 걸려 12-14 이전 목록과 생성 설정으로 되돌린다. 아래 12-12 기록은 경위로 남긴다.
 *   응답 모델 기록(recordAiServed)은 진단에 필요해 남긴다.
 *
 * (경위) 순서(2026-12-12): 1순위 3.5-flash-lite, 예비 3.1-flash-lite.
 *   - 앞 목록의 gemini-2.5-flash 는 2026-12-01부터 3.5-flash-lite 로 자동 연결된다(공식 종료 안내).
 *     이름만 둘이고 같은 모델이라 과부하(503) 때 넘어갈 곳이 없었다.
 *   - 두 모델 모두 무료 등급이 있고, 예비가 1순위보다 싸다. 2026-06 과금 사고(비싼 예비 모델
 *     자동 호출, api_usage_analysis §71)를 되풀이하지 않기 위해 비싼 모델은 넣지 않는다.
 *   - 3.8-flash 는 2026-12-01 실측에서 3회 모두 503 이었다.
 *   - 3.1-flash-lite 는 빠르면 2027-05-07 에 종료된다. 2027년 4월에 예비를 다시 고른다.
 * 근거: https://ai.google.dev/gemini-api/docs/deprecations · /docs/pricing (2026-12-12 확인)
 */
export const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-3.5-flash-lite'];

/**
 * prisignal-composer 잡 타임아웃은 1800초. 이 잡의 Gemini 호출은 스코어링
 * ceil(N/12)건 + 코멘트 1건 ≈ 5건이다. 503 장기 대기를 호출당 120초로 묶으면
 * 최악 5×150초 ≈ 12.5분이라 정상 구간을 더해도 상한 안에 든다.
 */
const COMPOSER_OVERLOAD_MS = 120_000;

/**
 * Gemini 호출 + JSON 파싱 (재시도 포함)
 *
 * @param {object} opts
 * @param {number} [opts.overloadMaxMs=0] 503 장기 재시도를 포함한 총 소요 시간 상한(ms).
 *   0이면 장기 재시도 없음(기존 동작). 호출부가 잡 타임아웃을 고려해 opt-in한다.
 * @param {boolean} [opts.recordUsage=true] false 면 ai_usage 카운터(Firestore)를 적지 않는다.
 *   운영 잡은 넘기지 않는다(기본 true = 기존 동작). 로컬 재채점(curation-rescore-r.mjs)처럼
 *   운영 Firestore 에 한 건도 쓰면 안 되는 호출 전용. 이 함수의 Firestore 접점은 ai-usage 기록뿐이다.
 */
export async function callGemini(prompt, maxRetries = 5, genOverrides = {}, opts = {}) {
  const modelsToTry = GEMINI_MODELS;
  const generationConfig = {
    /* 12-14 이전 설정으로 되돌림(2026-12-17). 8192: 생각 토큰도 이 예산을 쓴다.
       4096 에서는 JSON 이 중간에 잘린 적이 있다(2026-12-01). */
    temperature: 0.7,
    topP: 0.9,
    maxOutputTokens: 8192,
    responseMimeType: 'application/json',
    ...genOverrides,   // 호출부 오버라이드
  };
  const overloadMaxMs = Number(opts.overloadMaxMs) || 0;
  const recordUsage = opts.recordUsage !== false;
  const startedAt = Date.now();

  let lastError;
  let overloadRound = 0;   // 503 장기 대기 라운드(대기 시간 계단 인덱스)

  /* 이번 호출에서 503/일일한도로 확인된 모델. 정적 우선순위 목록은 "지금 이 모델이
     죽어 있다"를 표현할 수 없다 — 2026-12-01 장애의 핵심이 그거였다. 1순위가 100%
     503 이었는데 시도마다 번갈아 쓰느라 5번 중 3번을 확정 실패에 태웠다.
     한 번 확인된 모델은 남은 시도에서 건너뛴다. 응답은 왔으나 파싱이 실패한 경우는
     모델이 살아 있다는 뜻이므로 넣지 않는다. */
  const sick = new Set();

  // 매 재시도마다 모델 후보군 전체를 난사하지 않고, 순차적으로 1개 모델만 시도
  let attempt = 0;
  let pick = 0;
  while (attempt < maxRetries) {
    attempt++;
    const healthy = modelsToTry.filter((m) => !sick.has(m));
    const pool = healthy.length ? healthy : modelsToTry;
    const modelName = pool[pick++ % pool.length];
    let response;   // 파싱 실패 시 응답 메타를 진단에 쓰려면 catch 에서 보여야 한다
    try {
      const model = getGenAI().getGenerativeModel({ model: modelName, generationConfig });
      /* 시도 단위로 센다 — 한도는 성공이 아니라 요청으로 소모된다(ai-usage 원칙 3).
         호출 **앞**에서 적는 이유: 타임아웃·프로세스 종료로 응답을 못 받아도
         할당량은 이미 태워졌다. 뒤에서 적으면 그 건이 집계에서 사라진다. */
      if (recordUsage) await recordAiCall('gemini', { model: modelName, caller: 'pipeline' });
      const result = await model.generateContent(prompt);
      response = result.response;
      if (recordUsage) await recordAiServed('gemini', response.modelVersion);
      const text = response.text();
      const jsonMatch = text.match(/```json\s*([\s\S]*?)```/) || [null, text];
      return JSON.parse(jsonMatch[1].trim());
    } catch (err) {
      lastError = err;
      /* 응답이 왔는데 파싱이 실패한 경우, finishReason 없이는 "잘렸다"와 "깨졌다"를
         구분할 수 없다 — 2026-12-01 에 이 구분이 없어서 조사에 한참을 썼다.
         숫자뿐이라 시크릿이 섞일 여지는 없다. */
      const fin = response?.candidates?.[0]?.finishReason;
      const u = response?.usageMetadata || {};
      const diag = fin
        ? ` [finishReason=${fin} 프롬프트 ${u.promptTokenCount ?? '?'}·사고 ${u.thoughtsTokenCount ?? 0}·출력 ${u.candidatesTokenCount ?? '?'}/${generationConfig.maxOutputTokens}]`
        : '';
      if (recordUsage) await recordAiFailure('gemini', { model: modelName, reason: `${err?.message}${diag}` });
      const msg = String(err?.message || '');
      const is429 = err?.status === 429 || /\b429\b|Too Many Requests|RESOURCE_EXHAUSTED/i.test(msg);
      // 무료 티어 '일일(per-day)' 할당량 소진은 대기/재시도해도 오늘 안엔 회복 불가 +
      // 같은 모델 재호출은 남은 할당량만 더 태움. 따라서 안 써본 다른 모델(별도 할당량)만
      // 1회 더 시도하고, 모든 모델이 일일 한도면 즉시 중단(백오프 대기 없이).
      const isDailyQuota = is429 && /per ?day|FreeTier|free_tier_requests/i.test(msg);
      if (isDailyQuota) {
        sick.add(modelName);
        if (sick.size >= modelsToTry.length) {
          /* sick 에는 503 으로 걸러진 모델도 섞여 있으므로 "전 모델 한도"라고 쓰면 거짓이 된다. */
          console.warn(`[Gemini] 무료 일일 할당량 소진(${modelName}) — 남은 후보 없음(사용 불가: ${[...sick].join(', ')}), 재시도 중단.`);
          throw err;
        }
        console.warn(`[Gemini] 무료 일일 할당량 소진(${modelName}) — 대기 없이 다른 모델로 1회 시도.`);
        continue; // 백오프 없이 다음 모델로
      }
      // 503은 우리 할당량이 아니라 구글 측 용량 부족 → 키 교체·모델 교체로 못 푼다. 시간만이 해법.
      // 모델 후보군을 한 사이클 다 돌고도 전부 503이면 일시 스파이크가 아닌 광역 과부하로 보고,
      // 시간 예산이 남아 있는 한 길게 쉬었다가 사이클을 통째로 재시도한다.
      const isOverload = err?.status === 503
        || /\b503\b|Service Unavailable|UNAVAILABLE|overloaded|high demand/i.test(msg);
      if (isOverload) sick.add(modelName);
      if (isOverload && attempt >= maxRetries && overloadMaxMs > 0) {
        const wait = OVERLOAD_WAITS_MS[Math.min(overloadRound, OVERLOAD_WAITS_MS.length - 1)];
        const elapsed = Date.now() - startedAt;
        if (elapsed + wait < overloadMaxMs) {
          overloadRound++;
          console.warn(`[Gemini] 전 모델 503(과부하) — ${Math.round(wait / 1000)}초 대기 후 사이클 재시도 (라운드 ${overloadRound}, 경과 ${Math.round(elapsed / 1000)}초 / 상한 ${Math.round(overloadMaxMs / 1000)}초)`);
          await new Promise(r => setTimeout(r, wait));
          attempt = 0;   // 모델 후보군 처음부터 다시
          sick.clear();  // 길게 쉰 뒤엔 용량 상황이 달라졌을 수 있다 — 전 모델 재평가
          continue;
        }
        console.warn(`[Gemini] 503 장기 재시도 시간 상한(${Math.round(overloadMaxMs / 1000)}초) 도달 — 중단.`);
      }
      if (attempt < maxRetries) {
        // 일시적 오류/분당 rate-limit: 지수 백오프(Exponential Backoff) + 지터(Jitter) 후 다음 모델 재시도
        const delay = Math.pow(2, attempt) * 1000 + Math.random() * 1000;
        console.warn(`[Gemini] 시도 ${attempt}/${maxRetries} (${modelName}) 실패. ${Math.round(delay / 10) / 100}초 후 재시도... 에러: ${err.message}${diag}`);
        await new Promise(r => setTimeout(r, delay));
      } else {
        console.warn(`[Gemini] 시도 ${attempt}/${maxRetries} (${modelName}) 최종 실패: ${err.message}${diag}`);
      }
    }
  }
  
  throw lastError || new Error("모든 제미나이 모델 호출에 실패했습니다.");
}

/**
 * 모델 응답 한 건의 scores 에 R(독자 적합)을 정규화해 붙입니다.
 * R이 없거나 1~5 정수가 아니면 3으로 간주하고 imputed=true 를 돌려줍니다(하위 호환 —
 * R 도입 전 프롬프트 응답, 모델이 필드를 빠뜨린 경우). 호출부는 이를 아티클 최상위
 * rImputed:true 로 남겨 "모름"과 "실제 3"을 구분한다. 모델이 scores 밖 최상위에 R을
 * 둔 경우도 받습니다. R은 관문 전용이라 totalScore(6항목 합계)에는 더하지 않습니다.
 * @returns {{ scores: object, imputed: boolean }}
 */
export function withReaderFit(score) {
  const scores = score && typeof score.scores === 'object' && score.scores !== null ? score.scores : {};
  const raw = scores.R ?? score?.R;
  const R = normalizeReaderFit(raw);
  const imputed = !isValidReaderFit(raw);
  return { scores: { ...scores, R }, imputed };
}

/** 스코어링 프롬프트 조립 — 운영 잡과 로컬 재채점이 같은 프롬프트를 쓰도록 한 곳에 둔다 */
export function buildScoringPrompt(template, batch) {
  const articlesText = batch.map(a =>
    `- id: ${a.id}\n  제목: ${a.title}\n  출처: ${a.source} (Tier ${a.tier})\n  카테고리: ${a.category}\n  요약: ${(a.summary || '').slice(0, 200)}`
  ).join('\n\n');
  return template.replace('{{articles}}', articlesText);
}

/** 스코어링 프롬프트 템플릿(파일) — 재채점 스크립트용 */
export function loadScoringTemplate() {
  return loadTemplate('scoring-prompt.txt');
}

/**
 * 아티클 배치를 SIGNAL 기준으로 스코어링합니다.
 * @param {Array} articles - 스코어링할 아티클 배열 (최대 5개씩 배치)
 * @returns {Promise<Array>} 스코어가 추가된 아티클 배열
 */
export async function scoreArticles(articles) {
  const template = loadTemplate('scoring-prompt.txt');
  // 배치 크기를 12개로 확대하여 일일 총 호출 수 60% 이상 절감 (컨텍스트가 긴 Flash에 최적화)
  const batchSize = 12;
  const results = [];
  const totalCheck = { corrected: 0, mismatch: 0 }; // 2단계 1차 관측 — R 합산 교정·기타 불일치 건수

  for (let i = 0; i < articles.length; i += batchSize) {
    const batch = articles.slice(i, i + batchSize);
    const prompt = buildScoringPrompt(template, batch);
    console.log(`[Gemini] 스코어링 배치 ${Math.floor(i / batchSize) + 1}/${Math.ceil(articles.length / batchSize)} (${batch.length}개)`);

    try {
      const scores = await callGemini(prompt, 5, {}, { overloadMaxMs: COMPOSER_OVERLOAD_MS });
      for (const score of scores) {
        const article = batch.find(a => a.id === score.id);
        if (article) {
          const fit = withReaderFit(score);
          const tc = reconcileTotal(fit.scores, score.total);
          if (tc.corrected) totalCheck.corrected++;
          if (tc.mismatch) totalCheck.mismatch++;
          results.push({
            ...article,
            scores: fit.scores,
            totalScore: tc.total,
            summaryKr: score.summaryKr || '',
            ...(fit.imputed ? { rImputed: true } : {}),
          });
        }
      }
    } catch (err) {
      console.error(`[Gemini] 스코어링 배치 실패, 기본 점수 적용: ${err.message}`);
      reportDegraded('SIGNAL 스코어링', batch.length);
      // 실패 시 기본 점수로 포함 (발송 보장)
      for (const a of batch) {
        results.push({ ...a, scores: { S: 2, I: 2, G: 2, N: 2, A: 2, L: 2, R: 3 }, totalScore: 12, summaryKr: a.title, rImputed: true });
      }
    }

    // 무료 등급(Free Tier)의 RPM(분당 15회) 필터를 안전하게 피하기 위해 대기 시간을 4초로 조정
    if (i + batchSize < articles.length) {
      await new Promise(r => setTimeout(r, 4000));
    }
  }

  console.log(`[Gemini] total 점검: R 합산 교정 ${totalCheck.corrected}건 · 기타 불일치(모델 total 유지) ${totalCheck.mismatch}건`);
  return results;
}

/**
 * 선정된 아티클에 대한 에디터 코멘트를 생성합니다.
 */
export async function generateComments(articles) {
  const template = loadTemplate('comment-prompt.txt');
  const articlesText = articles.map(a =>
    `- id: ${a.id}\n  제목: ${a.title}\n  출처: ${a.source}\n  카테고리: ${a.category}\n  요약: ${a.summaryKr || a.summary.slice(0, 200)}`
  ).join('\n\n');

  const prompt = template.replace('{{articles}}', articlesText);
  console.log(`[Gemini] 에디터 코멘트 생성 (${articles.length}개 아티클)`);

  try {
    const comments = await callGemini(prompt, 5, {}, { overloadMaxMs: COMPOSER_OVERLOAD_MS });
    const commentMap = new Map(comments.map(c => [c.id, c.comment]));
    return articles.map(a => ({
      ...a,
      editorComment: commentMap.get(a.id) || `${a.source}에서 발견한 주목할 만한 시그널입니다.`,
    }));
  } catch (err) {
    console.error(`[Gemini] 코멘트 생성 실패, 기본 코멘트 적용: ${err.message}`);
    reportDegraded('에디터 코멘트', articles.length);
    return articles.map(a => ({
      ...a,
      editorComment: `${a.source}에서 발견한 이번 주의 시그널입니다. 원문에서 더 깊은 인사이트를 확인해보세요.`,
    }));
  }
}

/**
 * 에디터 노트, 마무리 한 마디, 이메일 제목을 생성합니다.
 */
export async function generateEditorNote(articles) {
  const template = loadTemplate('editor-note-prompt.txt');
  const articlesText = articles.map(a =>
    `- [${a.category}] ${a.title} (${a.source})\n  요약: ${a.summaryKr || a.summary.slice(0, 150)}`
  ).join('\n\n');

  const prompt = template.replace('{{articles}}', articlesText);
  console.log('[Gemini] 에디터 노트 생성');

  try {
    return await callGemini(prompt, 5, {}, { overloadMaxMs: COMPOSER_OVERLOAD_MS });
  } catch (err) {
    console.error(`[Gemini] 에디터 노트 생성 실패, 기본값 적용: ${err.message}`);
    reportDegraded('에디터 노트', 1);
    return {
      editorNote: '이번 주도 노이즈 속에서 의미 있는 시그널들을 포착했습니다. 각 아티클에서 실무에 바로 적용할 수 있는 인사이트를 발견하시길 바랍니다.',
      closingRemark: '다음 주에도 신선한 시그널로 찾아뵙겠습니다.',
      subject: '이번 주의 시그널',
    };
  }
}
