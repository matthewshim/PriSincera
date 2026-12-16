/**
 * WeekRow — 다이어리 4판 요일 행(WL:XnnsfVhm5demZxzhlzXM, 인계 v4b 2·3-4·7장, addendum 1장)
 *
 * 쓰는 면 머리 줄: ‹ 월 화 수 목 금 토 일 ›. 앱 헤더의 ‹ 날짜 칩 ›·주간 팝오버를 대신한다.
 *   · 보는 날 = 밑줄·굵기, aria-current=date. 오늘 = 굵기. 앞으로 올 날 = 흐림, aria-disabled
 *   · 할 일을 끝낸 날(doneDates, 로그인만) = cyan 체크(색만으로 알리지 않게 이름에도 넣는다)
 *   · 발행본이 없는 지난 날도 누를 수 없다(3판 주간 띠의 규칙 그대로)
 * 키보드: Tab 한 번에 들어가고 좌우 화살표 키로 움직인다(roving tabindex). Home/End.
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '../../contexts/LanguageContext';
import { trackRelearn } from './funnel';
import { weekDays } from './diary';

const label = (iso, locale) => {
  const [y, m, d] = iso.split('-').map(Number);
  try {
    return new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric', weekday: 'long', timeZone: 'UTC' })
      .format(new Date(Date.UTC(y, m - 1, d, 12)));
  } catch { return iso; }
};

export default function WeekRow({ date, todayStr, dates, doneDates }) {
  const { t, locale } = useTranslation();
  const navigate = useNavigate();
  const [offset, setOffset] = useState(0);
  const [focusIso, setFocusIso] = useState(date);
  const navRef = useRef(null);
  useEffect(() => { setOffset(0); setFocusIso(date); }, [date]);

  const available = new Set(dates || []);
  const days = weekDays(date, offset);
  const dow = t('relearn.week.dow');
  const newest = dates?.[0] || null;
  const oldest = dates?.length ? dates[dates.length - 1] : null;
  const canPrev = !!oldest && oldest < days[0];
  const canNext = days[6] < todayStr && !!newest && newest > days[6];

  // 누를 수 있는 것: 이전 주 · 열 수 있는 날 · 다음 주. 앞으로 올 날과 발행본 없는 날은 건너뛴다
  const items = [
    ...(canPrev ? ['prev'] : []),
    ...days.filter((iso) => iso === date || (iso <= todayStr && available.has(iso))),
    ...(canNext ? ['next'] : []),
  ];
  const current = items.includes(focusIso) ? focusIso : (items.includes(date) ? date : items[0]);

  const go = (iso) => {
    if (iso === date) return;
    trackRelearn('relearn_daily_jump', { zone: 'week_row' });
    navigate(iso === todayStr ? '/relearn/today' : `/relearn/daily/${iso}`);
  };
  const shift = (n) => { setOffset((o) => o + n); setFocusIso(n < 0 ? 'prev' : 'next'); };

  const onKey = (e) => {
    const i = items.indexOf(current);
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: items.length - 1 }[e.key];
    if (next === undefined || next < 0 || next >= items.length) return;
    e.preventDefault();
    const k = items[next];
    setFocusIso(k);
    navRef.current?.querySelector(`[data-k="${k}"]`)?.focus();
  };

  return (
    <nav className="dy-week" aria-label={t('relearn.dy.weekAria')} ref={navRef} onKeyDown={onKey}>
      <button
        type="button" className="dy-week-arr haptic-trigger" data-k="prev"
        onClick={() => shift(-1)} disabled={!canPrev} tabIndex={current === 'prev' ? 0 : -1}
        aria-label={t('relearn.week.prev')}
      >‹</button>
      {days.map((iso, i) => {
        const isView = iso === date;
        const isToday = iso === todayStr;
        const future = iso > todayStr;
        const done = !!doneDates?.has(iso);
        const open = !isView && !future && available.has(iso);
        const name = [label(iso, locale), done ? t('relearn.app.calDoneDay') : '', isToday ? t('relearn.app.today') : '']
          .filter(Boolean).join(', ');
        const cls = `dy-day${isView ? ' on' : ''}${isToday ? ' td' : ''}${future ? ' fu' : ''}${done ? ' ok' : ''}`;
        if (isView || open) {
          return (
            <button
              key={iso} type="button" className={`${cls} haptic-trigger`} data-k={iso}
              aria-label={name} aria-current={isView ? 'date' : undefined}
              tabIndex={current === iso ? 0 : -1} onClick={() => go(iso)}
            >{dow[i]}</button>
          );
        }
        return <span key={iso} className={cls} role="img" aria-label={name} aria-disabled="true">{dow[i]}</span>;
      })}
      <button
        type="button" className="dy-week-arr haptic-trigger" data-k="next"
        onClick={() => shift(1)} disabled={!canNext} tabIndex={current === 'next' ? 0 : -1}
        aria-label={t('relearn.week.next')}
      >›</button>
    </nav>
  );
}
