/**
 * DiaryHead — 다이어리 왼쪽 면의 인쇄된 날짜 머리(WL:YYMHjsPSwESEq2VJUdlA, 시안 v1b · 컨셉 3판).
 * 날짜 숫자 · 연·월 · 요일 · 이번 주 요일 줄(그날만 밑줄). 날짜는 앱 헤더와 h1(화면 읽기용)에 이미 있으므로
 * 이 머리는 그림이다(aria-hidden). 데이터·요청 없음 — date(YYYY-MM-DD)와 locale 만 쓴다.
 */
import { diaryHead } from './diary';

export default function DiaryHead({ date, locale }) {
  const h = diaryHead(date, locale);
  if (!h) return null;
  return (
    <div className="dy-head" aria-hidden="true">
      <span className="dy-head-n">{h.day}</span>
      <span className="dy-head-m"><span className="dy-head-ym">{h.yearMonth}</span><b>{h.weekday}</b></span>
      <span className="dy-head-w">
        {h.week.map((w, i) => <i key={i} className={w.on ? 'on' : undefined}>{w.letter}</i>)}
      </span>
    </div>
  );
}
