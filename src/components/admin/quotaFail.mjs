/* Q5 '한도가 새고 있나' — 마지막 실패를 **복구됨/미복구**로 가른다(2026-12-08).

   전에는 그날 문서에 lastFailReason 만 있으면 "마지막 시도 실패"를 현재형으로 띄웠다.
   12-08 06:45·08:00 Gemini 503 은 둘 다 첫 재시도에서 성공했는데도 하루 종일 '실패'로
   남았다. 새 수집 없이 가를 수 있다 — ai-usage.mjs 는
     recordAiCall    → lastAt     (호출 **앞**에서 적는다)
     recordAiFailure → lastFailAt (실패 **뒤**에서 적는다)
   이므로 실패한 시도 자신은 lastAt < lastFailAt 이고, 그 뒤 다시 시도해 그 시도가 실패하지
   않았을 때만 lastAt > lastFailAt 이 된다. 같은 날 문서 안의 비교라 날짜 경계도 없다.

   서버는 재료(lastAt·lastFailures)만 내보내고 판정은 여기서 한다 — 단위 테스트는
   ci/quotaFail.test.mjs */

const p2 = (n) => String(n).padStart(2, '0');

/* 마지막 실패에 시각을 붙인다. 사유만 있으면 고쳐진 뒤에도 묵은 503 이 현재형으로
   읽힌다 — 실제로 그렇게 읽혔다(2026-12-01). 절대 시각이 아니라 상대 날짜로 쓰는 건
   물음이 "언제였나"가 아니라 **"지금도 나고 있나"** 이기 때문이다.
   표시는 브라우저 로컬 시간이다 — 대시보드의 다른 타임스탬프와 같은 규약을 쓴다.
   (AdminDashboard.jsx 에서 옮겨 왔다 — 테스트가 `now` 를 넘길 수 있게) */
export function fmtFailAt(iso, now = new Date()) {
  /* `new Date(null)` 은 epoch 라 유효한 날짜가 된다 — isNaN 만으로는 못 거른다.
     첫 테스트에서 null 이 "01. 01. AM 09:00" 으로 나왔다. */
  if (!iso) return '';
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return '';
  /* toLocaleString 을 쓰지 않는다 — 환경의 ICU 에 따라 '오전' 과 'AM' 이 갈린다
     (첫 테스트에서 실제로 AM 이 나왔다). 24시간 표기로 고정하고, 날짜는 이 대시보드
     차트 축과 같은 `MM-DD` 규약을 쓴다. */
  const hm = `${p2(t.getHours())}:${p2(t.getMinutes())}`;
  const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(new Date(now)) - midnight(t)) / 86400000);
  if (days === 0) return `오늘 ${hm}`;
  if (days === 1) return `어제 ${hm}`;
  return `${p2(t.getMonth() + 1)}-${p2(t.getDate())} ${hm}`;
}

/* 사유 요약 — HTTP 코드가 있으면 코드만, 없으면 앞 40자.
   코드는 4xx·5xx 만 본다: 모델명(gemini-2.5-flash)이나 토큰 수 같은 다른 숫자를
   코드로 오인하지 않게 세 자리 단독 숫자 + 4/5 로 시작하는 것만 잡는다. */
export function failReasonSummary(reason) {
  const s = String(reason || '').trim();
  if (!s) return '';
  const m = s.match(/(?<![\w.-])([45]\d{2})(?![\w.-])/);
  if (m) return m[1];
  return s.length > 40 ? `${s.slice(0, 40)}…` : s;
}

/**
 * @param {object} q  /quota/usage 의 provider 한 줄 — lastAt·lastFailAt·lastFailReason·lastFailures
 * @param {Date|number} [now]
 * @returns {null | { recovered: boolean, text: string }}
 */
export function quotaFailState(q, now = new Date()) {
  if (!q || !q.lastFailReason) return null;
  const failMs = Date.parse(q.lastFailAt || '');
  const lastMs = Date.parse(q.lastAt || '');
  /* lastAt 이 없거나 실패 시각을 모르면 복구를 **주장하지 않는다** — 경고 쪽으로 기운다 */
  const recovered = Number.isFinite(failMs) && Number.isFinite(lastMs) && lastMs > failMs;
  const when = fmtFailAt(q.lastFailAt, now);
  if (recovered) {
    /* 오늘이면 HH:MM 만, 아니면 날짜를 붙인다('어제 08:00', '12-06 08:00') */
    const at = when.startsWith('오늘 ') ? when.slice(3) : when;
    const n = Number(q.lastFailures) || 0;
    const sum = failReasonSummary(q.lastFailReason);
    const detail = [at && `마지막 ${at}`, sum].filter(Boolean).join(', ');
    return {
      recovered: true,
      text: `일시 실패${n > 0 ? ` ${n}건` : ''} · 재시도로 복구${detail ? ` (${detail})` : ''}`,
    };
  }
  return {
    recovered: false,
    text: `마지막 시도 실패${when ? ` (${when})` : ''}: ${q.lastFailReason}`,
  };
}
