/**
 * 다이어리 결정 기록 — 서버(diary-decisions-api.mjs)와 화면(DiaryDecisions.jsx)이 같이 쓰는 순수 함수.
 * 다이어리 4판 2단계(B-2, WL:XnnsfVhm5demZxzhlzXM, 계획서 v1.3 4-1). Firestore·DOM 의존 없음.
 */
import { isString, kstDay, isCalendarDate } from './inputGuards.mjs';

export const TEXT_MAX = 200;
export const REASON_MAX = 1000;
export const REVISIT = ['1w', '2w', '1m'];     // 칩 셋. 날짜 고르기는 REVISIT_PICK(B-3)
export const REVISIT_PICK = 'pick';
export const PICK_MAX_DAYS = 365;              // 날짜 고르기 범위: 내일 ~ 오늘+365일(계획서 7-2 "365일·366일")
export const ANSWERS = ['keep', 'revise', 'unsure'];
// 제어문자: 정한 것은 줄바꿈까지 거부, 이유는 줄바꿈(\n)만 허용
const CTRL_ALL = /[\u0000-\u001F\u007F]/;
const CTRL_BUT_NL = /[\u0000-\u0009\u000B-\u001F\u007F]/;

/** 칩 → 다시 볼 날(KST). 1달은 같은 날짜의 다음 달, 없는 날(1/31 → 2/31)은 그 달 마지막 날 */
export function revisitDateOf(chip, now = Date.now()) {
  const today = kstDay(now);
  if (chip === '1w') return kstDay(now, 7);
  if (chip === '2w') return kstDay(now, 14);
  if (chip !== '1m') return null;
  const [y, m, d] = today.split('-').map(Number);
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();      // 다음 달 마지막 날
  return new Date(Date.UTC(y, m, Math.min(d, last))).toISOString().slice(0, 10);
}

/** 날짜 고르기 범위(KST) — 오늘·과거는 받지 않는다(오늘 적은 것을 오늘 다시 묻지 않는다) */
export function pickRange(now = Date.now()) {
  return { min: kstDay(now, 1), max: kstDay(now, PICK_MAX_DAYS) };
}

/** 요청 본문 → 다시 볼 날. 칩이면 칩 계산, 'pick' 이면 revisitDate 가 실제 날짜이고 범위 안일 때만. 그 밖은 null */
export function revisitDateFrom(body, now = Date.now()) {
  const chip = body?.revisit;
  if (chip !== REVISIT_PICK) return revisitDateOf(chip, now);
  const d = body?.revisitDate;
  if (!isCalendarDate(d)) return null;
  const { min, max } = pickRange(now);
  return d >= min && d <= max ? d : null;
}

/** 입력 검사 → { text, reason } 또는 { error } */
export function checkInput(body) {
  const { text, reason = '' } = body || {};
  if (!isString(text) || !isString(reason)) return { error: 'invalid' };
  // 제어문자는 다듬기 전에 본다(끝의 탭·\r 이 trim 으로 지워져 통과하지 않게)
  if (CTRL_ALL.test(text) || CTRL_BUT_NL.test(reason)) return { error: 'invalid' };
  const t = text.trim(); const r = reason.trim();
  if (!t || [...t].length > TEXT_MAX) return { error: 'invalid' };
  if ([...r].length > REASON_MAX) return { error: 'invalid' };
  return { text: t, reason: r };
}

/** 오늘 쪽지 대상 — 기다리는 것 중 다시 볼 날이 왔고, "나중에"가 지난 것 */
export const isDue = (d, today) => d.status === 'waiting' && d.revisitDate <= today && (!d.snoozedUntil || d.snoozedUntil <= today);
