/**
 * ai-usage — 외부 AI 호출량을 한곳에 적는다 (G3)
 *
 * [왜 필요했나]
 * 대시보드 Q5("한도가 새고 있나")가 미터 3개를 전부 '미집계'로 띄우고 있었다.
 * 무료 티어 소진은 서비스가 **조용히 멈추는** 방식이라, 소진된 뒤에 알면 늦다.
 * 정본: docs/core/admin_redesign_plan.md G3
 *
 * [설계 원칙]
 * 1. **기록 실패가 호출을 죽이지 않는다.** 쓰기는 삼켜진다 — 관측 장치가 관측
 *    대상을 망가뜨리면 안 된다. (job-run.mjs 원칙 1과 동일)
 * 2. **문서 1개 = (제공자, KST 날짜) 1칸.** 범위 조회가 단순해진다.
 * 3. **성공이 아니라 시도마다 센다.** 한도는 요청으로 소모된다 — 재시도 5회는
 *    호출 5회다. 성공만 세면 재시도가 많은 날 실제 소모량을 과소 보고한다.
 *    (429 는 소모되지 않는다는 이견이 있으나, 과대 보고가 과소 보고보다 안전하다.)
 * 4. **누가 태웠는지 적는다.** "한도가 새고 있나"의 답은 총량이 아니라 **범인**이다.
 *    `byCaller` 가 그것이다.
 *
 * [세지 않는 것 — Firestore]
 * Firestore 읽기/쓰기는 **의도적으로 세지 않는다.** 호출부가 수십 곳이라 후크를
 * 걸 단일 병목이 없고, 일부만 센 숫자를 '사용량'으로 표시하면 **없는 것보다 나쁘다**
 * (하한을 실측으로 읽게 된다). Firestore 한도는 GCP 콘솔 링크로 내렸다 —
 * 어드민이 이미 "지표가 아니라 링크다"로 처리하는 자리가 있다.
 */
import { db, FieldValue } from './firestore.mjs';
import { kstDate } from './job-run.mjs';

export const AI_USAGE = 'ai_usage';

/** 제공자 — 이 목록 밖의 값은 'other' 로 모은다(오타가 새 칸을 만들지 않게) */
export const PROVIDERS = ['gemini', 'groq', 'anthropic'];

/* Firestore 맵 키에 점이 있으면 필드 경로로 오해하기 쉽다 — `gemini-2.5-flash` 가
   그런 이름이다. 중첩 객체로 쓰므로 점이 있어도 동작하지만, 나중에 누군가
   `doc.get('byModel.gemini-2.5-flash')` 로 읽으면 undefined 가 나온다.
   G1 의 일일 조회수가 출시 이후 줄곧 0이었던 원인이 정확히 그 혼동이었다. */
function safeKey(s) {
  return String(s || 'unknown').replace(/\./g, '_').slice(0, 60);
}

/**
 * AI 호출 1건(= 시도 1회)을 기록한다.
 *
 * @param {string} provider  'gemini' | 'groq' | 'anthropic'
 * @param {object} [meta]
 * @param {string} [meta.model]   모델명 — 모델마다 별도 할당량이라 분해해 적는다
 * @param {string} [meta.caller]  호출 주체 — 'pipeline' | 'admin-translate' | 'waymark-companion'
 *
 * 실패는 `recordAiFailure()` 로 따로 적는다 — 이 함수가 ok 플래그를 받아 겸하게 하면
 * 한 시도를 두 번(시도 + 실패) 세어 calls 가 부풀어 오른다.
 */
export async function recordAiCall(provider, meta = {}) {
  const p = PROVIDERS.includes(provider) ? provider : 'other';
  const date = kstDate();
  const patch = {
    provider: p,
    date,
    calls: FieldValue.increment(1),
    lastAt: new Date().toISOString(),
    /* 중첩 객체 형태다 — 점 키(`byModel.x`)를 쓰면 set({merge:true}) 가 점이 박힌
       평면 필드를 만든다(G1 버그). 중첩 맵은 merge 가 제대로 병합한다. */
    byModel: { [safeKey(meta.model)]: FieldValue.increment(1) },
    byCaller: { [safeKey(meta.caller)]: FieldValue.increment(1) },
  };
  await write(p, date, patch);
}

/**
 * 실패 1건을 기록한다. **calls 는 올리지 않는다** — 그 시도는 이미
 * `recordAiCall()` 이 셌다. 여기서 또 올리면 실패한 날의 소모량이 2배로 보고된다.
 */
export async function recordAiFailure(provider, meta = {}) {
  const p = PROVIDERS.includes(provider) ? provider : 'other';
  const date = kstDate();
  await write(p, date, {
    provider: p,
    date,
    failures: FieldValue.increment(1),
    byFailModel: { [safeKey(meta.model)]: FieldValue.increment(1) },
    lastFailAt: new Date().toISOString(),
    /* 마지막 실패 사유 — 한도 소진인지 과부하인지 구별해야 조치가 갈린다.
       스택이 아니라 메시지만(job-run 과 같은 이유: 환경 정보 유출 방지) */
    lastFailReason: String(meta.reason || '').slice(0, 200) || null,
  });
}

/**
 * 실제로 응답한 모델 이름을 기록한다(응답의 modelVersion). **calls 는 올리지 않는다.**
 * 요청한 이름과 다를 수 있다 — 종료된 모델은 다른 모델로 자동 연결되고 오류가 나지 않는다
 * (2026-12-01 gemini-2.5-flash → 3.5-flash-lite).
 */
export async function recordAiServed(provider, served) {
  if (!served) return;
  const p = PROVIDERS.includes(provider) ? provider : 'other';
  const date = kstDate();
  await write(p, date, { provider: p, date, byServedModel: { [safeKey(served)]: FieldValue.increment(1) } });
}

async function write(p, date, patch) {
  try {
    await db.collection(AI_USAGE).doc(`${p}__${date}`).set(patch, { merge: true });
  } catch (err) {
    // 삼킨다 — 원칙 1. 다만 조용히는 아니다.
    console.warn(`[ai-usage] ${p} 기록 실패:`, err.message);
  }
}
