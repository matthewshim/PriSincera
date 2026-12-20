/**
 * DiaryHead — 다이어리 머리 줄의 날짜(다이어리 4판, WL:XnnsfVhm5demZxzhlzXM, 인계 v4b 2·3-4장).
 * 날짜 숫자 · 요일 · 연월. 요일 줄은 쓰는 면 위 요일 행(WeekRow)으로 옮겼다.
 * 이 날짜 줄이 화면의 h2 다(WL:RYbvqpz8UrUCXFWkn3Dy — h1 은 공통 히어로 "Thinker's Diary", 디자이너 dy4 2판 6-2장).
 *   보이는 숫자·요일·연월은 그림처럼 나눠 놓은 글자라 aria-hidden, 화면 읽기는 label 한 줄을 읽는다. 데이터·요청 없음.
 *   level 3 은 소개 화면 견본만(묶음 제목 h2 아래, 소개 3판 WL:Etx0wYK94Z3biJ7TLNZa) — 오늘 화면은 h2 그대로.
 */
import { diaryHead } from './diary';

export default function DiaryHead({ date, locale, label, level = 2 }) {
  const h = diaryHead(date, locale);
  if (!h) return null;
  const H = level === 3 ? 'h3' : 'h2';
  return (
    <H className="dy-head">
      {label ? <span className="u-sr-only">{label}</span> : null}
      <span className="dy-head-n" aria-hidden="true">{h.day}</span>
      <span className="dy-head-m" aria-hidden="true"><b>{h.weekday}</b><span>{h.yearMonth}</span></span>
    </H>
  );
}
