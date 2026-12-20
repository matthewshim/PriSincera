/**
 * DiarySample — 소개 지면(/thinkers-diary)의 다이어리 견본(WL:XnnsfVhm5demZxzhlzXM, 1-12)
 *
 * 인계 addendum 3장 · addendum_b 1~2장(1단계 견본: 쪽지·바닥 줄 없음, 요일 월·화·수 체크) · CM 문구 ③⑥.
 *   · 앱과 같은 책을 같은 부품(.dy-*)으로 그린다. 앱 화면이 바뀌면 견본도 따라 바뀐다
 *   · 견본 안에서 누르는 것은 제목 링크뿐(인덱스 탭 없음 — 장 탭은 소개 장 탭 열 한 줄, 디자이너 12/18). 담음·체크·요일 행은 그림이다(눌러도 아무 일 없는 단추를 두지 않는다)
 *   · 왼쪽 면은 라이브(미리보기 날짜의 공개 GET), 오른쪽 면은 견본(할 일은 라이브 실습 단계, 없으면 견본 3줄)
 *   · 결정(쪽지·바닥 줄)은 앱과 같은 근거로 보인다 — 공개 GET /api/diary/status 가 열림일 때만(addendum_b 2장, B-3).
 *     못 받거나 닫힘이면 1단계 견본 그대로. 쪽지·바닥 줄도 그림이다(단추 아닌 span, 눌러도 아무 일 없는 단추를 두지 않는다).
 *     390 견본에서는 쪽지를 늘 뺀다(addendum 3장) — CSS 로.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../contexts/LanguageContext';
import DiaryHead from './DiaryHead';
import CheckMark from './CheckMark';
import { DIARY_TABS } from './DiaryPanels';
import { weekDays } from './diary';
import { DayFace } from './WeekRow';
import {
  trackPanel, readPanel, catLabel, signalSummary, promptTitle, plainJp, TRACK_DOMAIN_LABEL,
} from './picks';

const SAMPLE_LIST = 2;   // 익히기 목록 2행(addendum 3장)

/** 체크 획 — 앱 할 일과 같은 path */
const Tick = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 13 L9.5 18 L21 3" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

/** 견본 요일 행 — 그림. 보는 날까지 최대 사흘 체크(addendum_b 1장), 뒤는 흐림. 읽히는 것은 체크 수를 담은 숨은 문장 하나(0이면 뺌) */
function SampleWeek({ date }) {
  const { t } = useTranslation();
  const days = weekDays(date);
  const dow = t('relearn.week.dow');
  const at = days.indexOf(date);
  const n = at < 0 ? 0 : Math.min(3, at + 1); // 그림의 체크 수와 같은 수를 읽힌다
  return (
    <>
      <div className="dy-week" aria-hidden="true">
        <span className="dy-week-arr">‹</span>
        {days.map((iso, i) => {
          const cls = `dy-day${i === at ? ' on td' : ''}${i > at ? ' fu' : ''}${i <= at && i > at - 3 ? ' ok' : ''}`;
          return <span key={iso} className={cls}><DayFace dow={dow[i]} iso={iso} /></span>;
        })}
        <span className="dy-week-arr">›</span>
      </div>
      {n > 0 && <p className="dy-sr">{t('relearn.landing.sample.weekHint', { n })}</p>}
    </>
  );
}

/** 견본 쪽지 머리 날짜 — 보는 날의 14일 전(시안 12/16 → 12월 2일), 앱 쪽지 머리와 같은 꼴 */
function sampleSlipDate(date, locale) {
  const [y, m, d] = String(date || '').split('-').map(Number);
  if (!y) return '';
  try { return new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d - 14, 12))); } catch { return ''; }
}

/** 결정 기록이 열렸는가 — 앱과 같은 판정(서버 decisionsOpen)을 공개 경로로 받는다. 실패·꼴 오류는 닫힘 */
function useDecisionsOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let cancelled = false;
    fetch('/api/diary/status', { headers: { accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelled) setOpen(d?.decisions === true); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);
  return open;
}

/** label·foot·folios 는 소개 화면이 넘긴다 — 견본 제목(h2)은 왼쪽 면 맨 위, CTA ①은 쓰는 칸 발치, 쪽 번호는 양쪽 면 발치(3판 대조 12/20 A) */
export default function DiarySample({ date, daily, trackFeed, appPath, onOpen, label, foot, folios }) {
  const { t, locale } = useTranslation();
  const decOpen = useDecisionsOpen();
  const study = daily?.study;
  const track = trackPanel(trackFeed, null);
  const read = readPanel(daily?.signal?.articles);
  const has = {
    track: !!track.pick,
    signal: !!read.pick,
    prompt: !!study?.prompt_snippet,
    jp: !!study?.sentence_jp,
  };
  const tabs = DIARY_TABS.filter((k) => has[k]);
  // 인덱스 탭은 그리지 않는다 — 소개 화면의 견본은 "다이어리 한 쪽"이고, 장 구분 탭은 책에 한 줄(소개 장 탭 열)만(디자이너 12/18).
  // 앱 탭 열(익히기·읽기·써보기·말하기)을 대신함. 보이는 채널은 앱의 첫 탭 순서대로 처음 있는 것 하나
  const curCh = tabs[0];

  // 제목은 앱의 그 채널로 가는 링크(기존 견본 링크와 같은 동작·계측 — onOpen)
  const toApp = (ch, title, lang) => (
    <Link to={appPath} onClick={() => onOpen(ch)} lang={lang}>{title}</Link>
  );
  const pick = ({ ch, kicker, title, lang, children, added }) => (
    <article className="dy-pick">
      <div>
        <p className="dy-k">{kicker}</p>
        <h4 className="dy-pt" lang={lang}>{toApp(ch, title, lang)}</h4>
        {children}
      </div>
      {added && <span className="dy-act"><span className="rl-add is-done"><CheckMark /> {t('relearn.app.btn.added')}</span></span>}
    </article>
  );

  const panels = {
    track: () => {
      const c = track.pick;
      const n = (c.action_challenge?.tasks || []).length;
      const kp = (c.learning?.key_points || []).slice(0, 3);
      return (
        <>
          <div className="dy-ph"><span className="dy-ch">Tech Track</span><span aria-hidden="true">·</span><span>{t('relearn.app.level.junior')}</span></div>
          {pick({
            ch: 'track', added: true, title: c.title,
            kicker: [TRACK_DOMAIN_LABEL[c.domain] || c.domain, n ? t('relearn.dy.steps', { n }) : ''].filter(Boolean).join(' · '),
            children: (
              <>
                {c.summary && <p className="dy-ps dy-clamp">{c.summary}</p>}
                {kp.length > 0 && <ul className="dy-kp">{kp.map((p, i) => <li key={i} className="dy-clamp">{p}</li>)}</ul>}
              </>
            ),
          })}
          {track.list.slice(0, SAMPLE_LIST).map((x) => (
            <div className="dy-it" key={x.id}>
              <div>
                <p className="dy-k">{TRACK_DOMAIN_LABEL[x.domain] || x.domain}</p>
                <p className="dy-it-t dy-clamp">{toApp('track', x.title)}</p>
              </div>
            </div>
          ))}
        </>
      );
    },
    signal: () => {
      const p = read.pick;
      return (
        <>
          <div className="dy-ph"><span className="dy-ch">IT Signal</span></div>
          {pick({
            ch: 'signal', title: p.title, kicker: [catLabel(p.category), p.source].filter(Boolean).join(' · '),
            children: signalSummary(p) ? <p className="dy-ps dy-clamp">{signalSummary(p)}</p> : null,
          })}
        </>
      );
    },
    prompt: () => {
      const title = promptTitle(study);
      const exp = typeof study.explanation === 'string' ? study.explanation.trim() : '';
      return (
        <>
          <div className="dy-ph"><span className="dy-ch">AI Prompt</span></div>
          {pick({
            ch: 'prompt', title, kicker: t('relearn.dy.promptKicker'),
            children: exp && exp !== title ? <p className="dy-ps dy-clamp">{exp}</p> : null,
          })}
        </>
      );
    },
    jp: () => (
      <>
        <div className="dy-ph"><span className="dy-ch">Business Japanese</span></div>
        {pick({
          ch: 'jp', title: plainJp(study.sentence_jp), lang: 'ja', kicker: study.theme || '',
          children: study.sentence_kr ? <p className="dy-ps dy-clamp">{study.sentence_kr}</p> : null,
        })}
      </>
    ),
  };

  // 할 일 — 담은 트랙 추천의 실습 단계(라이브), 없으면 견본 3줄. 첫 줄만 끝냄
  const steps = (track.pick?.action_challenge?.tasks || []).map((x) => (typeof x === 'string' ? x : x?.text)).filter(Boolean).slice(0, 3);
  const tasks = steps.length ? steps : t('relearn.landing.sample.tasks');

  return (
    <div className="dy-cover rl-lp-cover">
      <div className="dy-spread">
        <span className="dy-paper is-left" aria-hidden="true" />
        <span className="dy-paper is-right" aria-hidden="true" />
        <span className="dy-stitch" aria-hidden="true" />
        {folios && <span className="dy-folio is-l" aria-hidden="true">{folios[0]}</span>}
        {folios && <span className="dy-folio is-r" aria-hidden="true">{folios[1]}</span>}

        <div className="dy-cell dy-c-date">{label}<DiaryHead date={date} locale={locale} level={3} /></div>
        <div className="dy-cell dy-c-week"><SampleWeek date={date} /></div>
        <div className="dy-cell dy-c-read">
          <div className="dy-panels">
            {curCh && <div className="dy-panel on" data-ch={curCh}>{panels[curCh]()}</div>}
          </div>
        </div>
        <div className="dy-cell dy-c-write" role="group" aria-label={t('relearn.landing.demo.ariaPanel')}>
          {decOpen && (
            <section className="dy-slip is-sample" aria-label={t('relearn.dec.slipAria')}>
              <p className="dy-slip-h">{t('relearn.dec.slipHead', { date: sampleSlipDate(date, locale) })}</p>
              <p className="dy-slip-d">{t('relearn.landing.sample.decText')}</p>
              <p className="dy-slip-r">{t('relearn.dec.slipWhy', { reason: t('relearn.landing.sample.decReason') })}</p>
              <p className="dy-slip-q">{t('relearn.dec.slipQ')}</p>
              <div className="dy-slip-a" aria-hidden="true">
                <span className="dy-sbtn">{t('relearn.dec.aKeep')}</span>
                <span className="dy-sbtn">{t('relearn.dec.aRevise')}</span>
                <span className="dy-sbtn">{t('relearn.dec.aUnsure')}</span>
                <span className="dy-textbtn">{t('relearn.dec.later')}</span>
              </div>
            </section>
          )}
          <div className="dy-todo">
            <ul className="dy-tasks" aria-label={t('relearn.dy.todoAria')}>
              {(Array.isArray(tasks) ? tasks : []).map((x, i) => (
                <li key={i} className={`dy-task${i === 0 ? ' done' : ''}`}>
                  {i === 0
                    ? <span className="dy-box" role="img" aria-label={t('relearn.app.btn.added')}><Tick /></span>
                    : <span className="dy-box" aria-hidden="true" />}
                  <span className="dy-tt">{x}</span><span />
                </li>
              ))}
            </ul>
          </div>
          <div className="dy-rec is-read" role="group" aria-label={t('relearn.dy.recordAria')}>
            <p className="dy-rec-text">{t('relearn.landing.demo.reflect')}</p>
          </div>
          {decOpen && (
            <div className="dy-floor is-sample" aria-hidden="true">
              <span className="dy-textbtn"><span>+ </span>{t('relearn.dec.write')}</span>
              <span className="dy-textbtn dy-floor-lg">{t('relearn.dec.ledger', { n: 3 })}
                <svg viewBox="0 0 12 12"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
              </span>
            </div>
          )}
          {foot && <div className="rl-lp-sfoot">{foot}</div>}
        </div>
      </div>
    </div>
  );
}
