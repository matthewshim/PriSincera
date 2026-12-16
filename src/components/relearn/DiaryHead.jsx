/**
 * DiaryHead — 다이어리 머리 줄의 날짜(다이어리 4판, WL:XnnsfVhm5demZxzhlzXM, 인계 v4b 2·3-4장).
 * 날짜 숫자 · 요일 · 연월. 요일 줄은 쓰는 면 위 요일 행(WeekRow)으로 옮겼다.
 * 이 머리는 그림이다(aria-hidden). 화면 읽기용 날짜는 h1 이 맡는다. 데이터·요청 없음.
 */
import { diaryHead } from './diary';

export default function DiaryHead({ date, locale }) {
  const h = diaryHead(date, locale);
  if (!h) return null;
  return (
    <div className="dy-head" aria-hidden="true">
      <span className="dy-head-n">{h.day}</span>
      <span className="dy-head-m"><b>{h.weekday}</b><span>{h.yearMonth}</span></span>
    </div>
  );
}
