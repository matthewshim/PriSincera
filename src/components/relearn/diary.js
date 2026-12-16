/**
 * 다이어리 그림 계산(WL:YYMHjsPSwESEq2VJUdlA) — 화면과 떨어진 순수 함수. ci/relearnDiary.test.mjs 가 잰다.
 * 날짜는 KST 달력 날짜 문자열(YYYY-MM-DD)이므로 UTC 정오로 만들어 시간대에 흔들리지 않게 한다.
 */
export function diaryHead(iso, locale) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return null;
  const at = new Date(Date.UTC(y, m - 1, d, 12));
  const fmt = (o) => { try { return new Intl.DateTimeFormat(locale || 'ko', { ...o, timeZone: 'UTC' }).format(at); } catch { return ''; } };
  // 월요일 시작 한 주 — 그날만 on
  const dow = (at.getUTCDay() + 6) % 7;
  const week = Array.from({ length: 7 }, (_, i) => {
    const x = new Date(at.getTime() + (i - dow) * 864e5);
    let letter = '';
    try { letter = new Intl.DateTimeFormat('en', { weekday: 'narrow', timeZone: 'UTC' }).format(x); } catch { letter = ''; }
    return { letter, on: i === dow };
  });
  return {
    day: String(d),
    yearMonth: fmt({ year: 'numeric', month: 'long' }),   // 4판 머리 줄: 2026년 12월 · December 2026 · 2026年12月
    weekday: fmt({ weekday: 'long' }),
    week,
  };
}

/** 다이어리 4판 요일 행 — date 가 속한 주(월요일 시작)에서 offset 주만큼 옮긴 7일(YYYY-MM-DD). 시간대에 흔들리지 않게 UTC 정오로 센다 */
export function weekDays(iso, offset = 0) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return [];
  const at = new Date(Date.UTC(y, m - 1, d, 12));
  const mon = at.getTime() - ((at.getUTCDay() + 6) % 7) * 864e5 + offset * 7 * 864e5;
  return Array.from({ length: 7 }, (_, i) => new Date(mon + i * 864e5).toISOString().slice(0, 10));
}
