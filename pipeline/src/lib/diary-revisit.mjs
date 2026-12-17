/**
 * 데일리 메일의 "다시 묻기" 줄 — 다이어리 4판 B-3(WL:XnnsfVhm5demZxzhlzXM, 계획서 v1.4 4-4·4-4-1)
 *
 * 메일 잡(파이프라인 이미지)은 웹 서버 코드(src/data·diary-decisions-api)를 담지 않는다. 그래서
 *  - 열림 판정은 웹 서버의 공개 경로 GET /api/diary/status 를 읽는다(E안, PD 12/16).
 *    실패·시간 초과·2xx 아님·JSON 아님·decisions 가 불리언 true 아님 → 모두 닫힘. 닫혀도 메일은 나간다.
 *  - 쪽지 판정 규칙(status·snooze)은 src/data/diaryDecisions.mjs 의 isDue 와 같은 뜻을 여기 다시 적는다
 *    (메일은 "다시 볼 날 == 오늘"만 — 지난 날 것을 메일로 몰아 보내지 않는다).
 *
 * 개인정보(ISO SEC-1216-10 (라))
 *  - 대상: 활성 구독자 이메일로 찾은 계정 중 이메일 인증된 계정만(로그인 이메일 == 구독 이메일).
 *  - crisis 결정은 넣지 않는다. settings.noMailRevisit 이 true 면 넣지 않는다.
 *  - 로그에는 건수만 남긴다. 결정 문장·id·이메일은 남기지 않는다.
 *  - 돌려주는 Map 의 키는 구독 이메일(발송 루프가 이미 쥔 값)이다. 수신자마다 따로 조립한다.
 */

export const STATUS_URL = 'https://www.prisincera.com/api/diary/status';
export const STATUS_TIMEOUT_MS = 10_000;
/** 한 사람 메일에 넣는 줄 상한 — 넘는 수는 "외 n개"로만 알린다 */
export const REVISIT_MAX_LINES = 3;
const DECISIONS_SUB = 'diary_decisions';   // diary-decisions-api.mjs DECISIONS_SUB 와 같아야 한다(ci/diaryRevisitMail.test.mjs)
const GET_USERS_MAX = 100;                 // firebase-admin getUsers 한 번 상한

/**
 * 결정 기록 열림 판정을 웹 서버에서 읽는다. 던지지 않는다.
 * @returns {Promise<{ open: boolean, reason: string }>} reason 은 로그용 짧은 코드(본문을 담지 않는다)
 */
export async function fetchDecisionsOpen({ fetchImpl = globalThis.fetch, url = STATUS_URL, timeoutMs = STATUS_TIMEOUT_MS } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { signal: ctrl.signal, headers: { accept: 'application/json' } });
    if (!res || !res.ok) return { open: false, reason: `http_${res?.status ?? 'none'}` };
    let body;
    try { body = await res.json(); } catch { return { open: false, reason: 'not_json' }; }
    if (!body || typeof body !== 'object' || body.decisions !== true) return { open: false, reason: 'closed' };
    return { open: true, reason: 'open' };
  } catch (err) {
    return { open: false, reason: err?.name === 'AbortError' ? 'timeout' : 'fetch_error' };
  } finally {
    clearTimeout(timer);
  }
}

/** 메일에 넣을 결정인가 — 다시 볼 날이 오늘, 기다리는 중, 미루기 지남, 위기 아님, 오늘 아직 안 넣음 */
export function isMailable(d, today) {
  return !!d
    && d.revisitDate === today
    && d.status === 'waiting'
    && (!d.snoozedUntil || d.snoozedUntil <= today)
    && !d.crisis
    && d.mailedOn !== today
    && typeof d.text === 'string' && d.text.trim() !== '';
}

/**
 * 구독자별 다시 묻기 줄을 모은다. 던지지 않는다(실패하면 빈 결과 — 메일은 그대로 나간다).
 *
 * @param {string[]} subscribers 활성 구독자 이메일
 * @param {string} today 'YYYY-MM-DD'(KST)
 * @param {{ db: object, auth: object, log?: object }} deps
 * @returns {Promise<{ lines: Map<string, {items: Array<{id:string,text:string,createdDate:string}>, more:number}>, refs: Map<string, Array<object>>, people: number, count: number }>}
 *   refs: 이메일 → 넣은 결정 문서 참조(발송 성공 뒤 mailedOn 기록용)
 */
export async function collectRevisitLines(subscribers, today, { db, auth, log = console } = {}) {
  const lines = new Map();
  const refs = new Map();
  const empty = { lines, refs, people: 0, count: 0 };
  const emails = [...new Set((subscribers || []).filter((e) => typeof e === 'string' && e.trim()).map((e) => e.trim().toLowerCase()))];
  if (!emails.length || !db || !auth) return empty;

  try {
    // 1) 구독 이메일 → 계정. 이메일 인증된 계정만(남의 이메일로 만든 미인증 계정이 남의 메일에 끼지 않게)
    const owners = new Map();   // uid → email
    for (let i = 0; i < emails.length; i += GET_USERS_MAX) {
      const chunk = emails.slice(i, i + GET_USERS_MAX);
      const res = await auth.getUsers(chunk.map((email) => ({ email })));
      for (const u of res?.users || []) {
        const email = String(u.email || '').trim().toLowerCase();
        if (u.emailVerified === true && !u.disabled && emails.includes(email)) owners.set(u.uid, email);
      }
    }

    // 2) 계정마다 오늘 다시 볼 결정. 경로는 pacenotes/{그 uid}/diary_decisions 하나뿐이다
    let count = 0;
    for (const [uid, email] of owners) {
      const parent = db.collection('pacenotes').doc(uid);
      const prof = await parent.get();
      if (prof.exists && prof.data()?.settings?.noMailRevisit === true) continue;
      const snap = await parent.collection(DECISIONS_SUB).where('revisitDate', '==', today).get();
      const docs = snap.docs.filter((s) => isMailable(s.data(), today))
        .sort((a, b) => String(a.data().createdDate || '').localeCompare(String(b.data().createdDate || '')));
      if (!docs.length) continue;
      const shown = docs.slice(0, REVISIT_MAX_LINES);
      lines.set(email, {
        items: shown.map((s) => ({ id: s.id, text: s.data().text, createdDate: s.data().createdDate || '' })),
        more: docs.length - shown.length,
      });
      refs.set(email, shown.map((s) => s.ref));
      count += shown.length;
    }
    log.log(`[DiaryRevisit] 다시 묻기 대상 ${lines.size}명 · 줄 ${count}개`);
    return { lines, refs, people: lines.size, count };
  } catch (err) {
    log.error(`[DiaryRevisit] 다시 묻기 수집 실패 — 줄 없이 발송합니다: ${err?.code || 'error'}`);
    return empty;
  }
}

/**
 * 발송에 성공한 수신자의 결정에 mailedOn=today 를 적는다(재실행 때 다시 넣지 않게). 던지지 않는다.
 * @param {Map<string, Array<object>>} refs collectRevisitLines 의 refs
 * @param {Array<{to:string, success:boolean}>} results sendToSubscribers 결과
 * @returns {Promise<number>} 적은 문서 수
 */
export async function markMailed(refs, results, today, { log = console } = {}) {
  if (!refs?.size) return 0;
  const ok = new Set((results || []).filter((r) => r && r.success).map((r) => String(r.to || '').trim().toLowerCase()));
  let n = 0;
  for (const [email, list] of refs) {
    if (!ok.has(email)) continue;
    for (const ref of list) {
      try { await ref.update({ mailedOn: today }); n++; } catch (err) { log.error(`[DiaryRevisit] mailedOn 기록 실패: ${err?.code || 'error'}`); }
    }
  }
  return n;
}
