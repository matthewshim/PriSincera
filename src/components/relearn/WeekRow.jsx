/**
 * WeekRow — 다이어리 4판 요일 행(WL:XnnsfVhm5demZxzhlzXM, 인계 v4b 2·3-4·7장, addendum 1장)
 *
 * 쓰는 면 머리 줄: ‹ 월 화 수 목 금 토 일 ›. 앱 헤더의 ‹ 날짜 칩 ›·주간 팝오버를 대신한다.
 *   · 보는 날 = 밑줄·굵기, aria-current=date. 오늘 = 굵기. 앞으로 올 날 = 흐림, aria-disabled
 *   · 할 일을 끝낸 날(doneDates, 로그인만) = cyan 체크(색만으로 알리지 않게 이름에도 넣는다)
 *   · 발행본이 없는 지난 날도 누를 수 없다(3판 주간 띠의 규칙 그대로)
 * 키보드: Tab 한 번에 들어가고 좌우 화살표 키로 움직인다(roving tabindex). Home/End.
 * 요일 줄 숫자·"오늘로"(WL:rySy9NyRIMSN2FaZj4f0, 디자이너 구조안 v1):
 *   · 칸은 두 줄 — 요일(print-3) 위, 날짜 숫자(print-2, tabular-nums) 아래. 오늘·보는 날 표시는 숫자에만("칸 전체 굵기"를 대신함)
 *     숫자는 그림(aria-hidden), 이름은 aria-label 이 이미 "12월 14일 월요일…"
 *   · "오늘로"(ToToday)는 리본 자리 점선 꼬리표 .dy-totoday 를 대신함. ≥1024 는 › 오른쪽 끝(오늘 화면에서도 자리를 잡아 두고 숨김 —
 *     칸이 흔들리지 않게), <1024 는 날짜 줄 오른쪽·설정 단추 왼쪽. 보는 날이 오늘이 아니거나 다른 주를 펼쳤을 때 보이고,
 *     누르면 오늘·이번 주(offset 0)로. 화살표 묶음 밖, Tab 한 번 따로.
 *   · 펼친 주(offset)는 두 자리의 "오늘로"가 함께 보도록 셸(DailyView)이 가진다.
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from '../../contexts/LanguageContext';
import { trackRelearn } from './funnel';
import { weekDays } from './diary';
import { DIARY_TODAY, diaryDaily } from '../../../pipeline/src/lib/diaryPath.mjs';
import { flipTo } from './pageFlip.mjs';

const label = (iso, locale) => {
  const [y, m, d] = iso.split('-').map(Number);
  try {
    return new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric', weekday: 'long', timeZone: 'UTC' })
      .format(new Date(Date.UTC(y, m - 1, d, 12)));
  } catch { return iso; }
};

/** 요일 글자 + 날짜 숫자 — 둘 다 그림(이름은 바깥 aria-label 이 맡는다) */
export function DayFace({ dow, iso }) {
  return (
    <>
      <span className="dy-dw" aria-hidden="true">{dow}</span>
      <span className="dy-dn" aria-hidden="true">{Number(String(iso).slice(8, 10))}</span>
    </>
  );
}

/** "오늘로" — place 'pc'(요일 줄 끝) | 'm'(<1024 날짜 줄). 숨김 자리는 pc 만(폭을 잡아 둔다) */
export function ToToday({ place, date, todayStr, offset, onOffset }) {
  const { t } = useTranslation();
  const show = date !== todayStr || offset !== 0;
  if (!show && place === 'm') return null;
  const onClick = (e) => {
    if (date !== todayStr) return;   // 다른 날 → 링크대로 DIARY_TODAY
    e.preventDefault();               // 오늘을 보며 다른 주를 펼친 때 → 이번 주로, 초점은 오늘 칸
    onOffset(0);
    requestAnimationFrame(() => document.querySelector(`.dy-week [data-k="${todayStr}"]`)?.focus());
  };
  return (
    <Link
      to={DIARY_TODAY} className={`dy-textbtn dy-totd is-${place}${show ? '' : ' is-off'} haptic-trigger`}
      aria-label={t('relearn.app.toTodayAria')} onClick={onClick}
      {...(show ? {} : { 'aria-hidden': 'true', tabIndex: -1 })}
    >{t('relearn.app.toToday')}</Link>
  );
}

export default function WeekRow({ date, todayStr, dates, doneDates, offset = 0, onOffset = () => {} }) {
  const { t, locale } = useTranslation();
  const navigate = useNavigate();
  const [focusIso, setFocusIso] = useState(date);
  const navRef = useRef(null);
  useEffect(() => { setFocusIso(date); }, [date]);   // 펼친 주는 셸이 날짜가 바뀔 때 0으로 되돌린다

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
    // 날짜 바꿈 = 주간 줄 아래 읽는 칸·쓰는 칸만 넘어온다(인터랙션 설계 v3 7장). 지난 날 = 왼쪽에서, 뒷날 = 오른쪽에서. 초점은 새 쪽의 그 날 칸
    flipTo(navigate, iso === todayStr ? DIARY_TODAY : diaryDaily(iso), {
      dir: iso < date ? 'prev' : 'next', kind: 'day', match: (pg) => pg === `day:${iso}`,
      onDone: () => document.querySelector(`.dy-week [data-k="${iso}"]`)?.focus({ preventScroll: true }),
    });
  };
  const shift = (n) => { onOffset(offset + n); setFocusIso(n < 0 ? 'prev' : 'next'); };

  const onKey = (e) => {
    if (!e.target.closest?.('[data-k]')) return;   // "오늘로" 위의 화살표는 줄 안으로 끌어들이지 않는다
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
            ><DayFace dow={dow[i]} iso={iso} /></button>
          );
        }
        return <span key={iso} className={cls} role="img" aria-label={name} aria-disabled="true"><DayFace dow={dow[i]} iso={iso} /></span>;
      })}
      <button
        type="button" className="dy-week-arr haptic-trigger" data-k="next"
        onClick={() => shift(1)} disabled={!canNext} tabIndex={current === 'next' ? 0 : -1}
        aria-label={t('relearn.week.next')}
      >›</button>
      <ToToday place="pc" date={date} todayStr={todayStr} offset={offset} onOffset={onOffset} />
    </nav>
  );
}
