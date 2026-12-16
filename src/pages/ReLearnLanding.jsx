/**
 * ReLearnLanding (/relearn) — ReLearn 소개 랜딩
 *
 * 개편 3단계(추진계획서 v1.7.1 §구조·라우팅 · §랜딩): 소개는 랜딩이, 매일의 사용은 앱(/relearn/today)이 맡는다.
 * · 섹션 1 히어로 — 서비스 지면 공통 히어로(SectionHero, design_system §9-1). 문구·로케일 키·로그인 CTA는 그대로이며,
 *   CTA로 로그인에 성공하면 /relearn/today 로 이동한다(승인 항목 A3).
 * · 섹션 2~5 — 문제 공감 · 다이어리 한 페이지 견본(설명 3개 + 펼친 면, 보기만) · 메일 · 닫는 CTA (WL:YYMHjsPSwESEq2VJUdlA)
 * 로그인 사용자도 이 지면을 그대로 본다(자동 이동 없음). 로그인 사용자의 지름길은 GNB가 맡는다.
 * 색 배정(design_system §9-18): cyan = 나의 것 · gold = 로그인 · green = 완료 · 보라 미사용.
 */
import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from '../contexts/LanguageContext';
import useSEO from '../hooks/useSEO';
import { PAGE_META } from '../data/seoMeta.mjs';
import { trackRelearn } from '../components/relearn/funnel';
import { writePref, PREF_CHANNEL } from '../components/relearn/prefs';
import { TRACK_DOMAIN_LABEL } from '../components/relearn/picks';
import DiaryHead from '../components/relearn/DiaryHead';
import Icon from '../components/common/Icon';
import SectionHero from '../components/common/SectionHero'; // 서비스 지면 공통 히어로(§9-1)
import './ReLearn.css';
import './ReLearnDaily.css';
import '../components/relearn/ReLearnDiary.css';
import './ReLearnLanding.css';
import { DIARY_NAME } from '../data/diaryBrand.mjs';

const todayKST = () => new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
const APP_PATH = '/relearn/today';

const DEMO_WEEK = [true, true, false, true, true, false, true]; // 최근 7일 예시 — 5일

// 일본어 문장의 읽기 괄호 "今期(こんき)" → "今期" (미리보기는 한 줄 요약이라 후리가나를 뺀다)
const plainJp = (s) => String(s || '').replace(/[(（][^)）]*[)）]/g, '');
const str = (v) => (typeof v === 'string' ? v.trim() : '');

/** 그날 데이터에서 채널별 대표 1개씩 — 기존 공개 API 응답만 쓴다(신규 API 없음) */
function buildPicks(daily, trackFeed) {
  const picks = [];
  const card = trackFeed?.cards?.[0];
  if (card) picks.push({ ch: 'track', title: card.title, sub: card.summary });
  const arts = [...(daily?.signal?.articles || [])].sort((a, b) => {
    if (a.isDmPick && !b.isDmPick) return -1;
    if (!a.isDmPick && b.isDmPick) return 1;
    return (b.weightedScore || 0) - (a.weightedScore || 0);
  });
  const top = arts[0];
  if (top) {
    const kr = str(top.summaryKr);
    picks.push({ ch: 'signal', title: top.title, sub: (kr && kr !== str(top.title)) ? kr : str(top.editorComment) });
  }
  const study = daily?.study;
  if (study?.prompt_snippet) picks.push({ ch: 'prompt', titleKey: 'relearn.landing.preview.promptTitle', sub: str(study.explanation) });
  if (study?.sentence_jp) picks.push({ ch: 'jp', title: plainJp(study.sentence_jp), sub: str(study.sentence_kr), lang: 'ja' });
  return picks;
}

export default function ReLearnLanding() {
  const { user, loginWithGoogle } = useAuth();
  const { t, locale } = useTranslation();
  const navigate = useNavigate();

  useSEO({
    title: PAGE_META['/relearn'].pageTitle,
    description: PAGE_META['/relearn'].description,
    keywords: PAGE_META['/relearn'].keywords,
    ogImage: PAGE_META['/relearn'].ogImage,
    ogUrl: 'https://www.prisincera.com/relearn',
  });

  // ── 섹션 3 견본 왼쪽 면: 오늘의 픽 — 오늘 데이터가 아직 없으면 가장 최근 발행일로 ──
  const [preview, setPreview] = useState({ state: 'loading', date: null, picks: [], deep: [] });
  useEffect(() => {
    let cancelled = false;
    const getJson = (url) => fetch(url).then(r => (r.ok ? r.json() : null)).catch(() => null);
    (async () => {
      let date = todayKST();
      let daily = await getJson(`/api/daily/${date}`);
      if (!daily) {
        const idx = await getJson('/api/daily/index');
        const latest = idx?.dates?.[0];
        if (latest && latest !== date) { date = latest; daily = await getJson(`/api/daily/${date}`); }
      }
      if (!daily) { if (!cancelled) setPreview({ state: 'empty', date: null, picks: [], deep: [] }); return; }
      const trackFeed = await getJson(`/api/daily/${date}/track/junior`);
      if (cancelled) return;
      const picks = buildPicks(daily, trackFeed);
      // Deep Dive 견본 — 트랙 카드 두 장(첫 장은 위 픽과 같아 다음 두 장)
      const deep = (trackFeed?.cards || []).slice(1, 3).filter(c => c?.id && c?.title);
      setPreview({ state: picks.length ? 'ready' : 'empty', date, picks, deep });
    })();
    return () => { cancelled = true; };
  }, []);

  // 견본 왼쪽 면의 픽을 누르면 앱의 그 채널로 — 예전 미리보기와 같은 동작·계측(오너 12/15 "견본 링크 권장대로")
  const previewPath = preview.date && preview.date !== todayKST() ? `/relearn/daily/${preview.date}` : APP_PATH;
  const openPick = (ch) => {
    writePref(PREF_CHANNEL, ch); // 앱은 기억한 채널로 열린다(1단계 prefs) — 주소를 늘리지 않는다
    trackRelearn('relearn_channel_select', { channel: ch, source: 'landing_preview' });
    trackRelearn('relearn_landing_cta', { cta: 'preview', channel: ch }); // 개편 4단계 — 비히어로 CTA 계측
  };

  // ── 섹션 4: 메일 구독 — 비로그인은 로그인 후 구독, 로그인은 즉시 구독 ──
  const [subState, setSubState] = useState('unknown');
  useEffect(() => {
    if (!user?.email) { setSubState('unknown'); return; }
    let cancelled = false;
    user.getIdToken()
      .then(idToken => fetch('/api/subscribe/check', { headers: { Authorization: `Bearer ${idToken}` } }))
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (cancelled) return;
        // 로그인 직후 구독 요청과 경합할 수 있다 — 진행 중·완료 상태는 덮지 않는다
        setSubState(s => (s === 'loading' || s === 'done') ? s : (d?.subscribed ? 'subscribed' : 'unsubscribed'));
      })
      .catch(() => { if (!cancelled) setSubState(s => (s === 'unknown' ? 'unsubscribed' : s)); });
    return () => { cancelled = true; };
  }, [user]);

  const subscribe = async (who) => {
    if (!who?.email) return;
    setSubState('loading');
    try {
      const idToken = await who.getIdToken();
      const res = await fetch('/api/subscribe', { method: 'POST', headers: { Authorization: `Bearer ${idToken}` } });
      const d = await res.json();
      if (res.ok) trackRelearn('relearn_subscribe', { source: 'landing' });
      setSubState(res.ok ? (d.code === 'already_subscribed' ? 'subscribed' : 'done') : 'error');
    } catch {
      setSubState('error');
    }
  };
  const onMail = async () => {
    if (subState === 'loading') return;
    trackRelearn('relearn_landing_cta', { cta: 'mail', logged_in: !!user });
    if (user) { subscribe(user); return; }
    trackRelearn('relearn_login_cta', { source: 'landing_mail' });
    try {
      const result = await loginWithGoogle();
      await subscribe(result?.user);
    } catch { /* 팝업 닫힘 — 그대로 둔다 */ }
  };

  // 히어로 CTA — 승인 항목 A3: 로그인 성공 후 앱으로 이동(문구·스타일·키는 불변)
  const onHeroLogin = () => {
    trackRelearn('relearn_login_cta');
    loginWithGoogle().then(() => navigate(APP_PATH)).catch(() => { /* 팝업 닫힘 */ });
  };

  const subDone = subState === 'subscribed' || subState === 'done';

  return (
    <div className="rl-page rl-landing">
      {/* ── 1. 히어로 — 공통 히어로(§9-1). 아래 칸은 로그인 CTA(비로그인일 때만) ── */}
      <SectionHero title={DIARY_NAME} copy={t('relearn.hero.tagline')}>
        {!user && (
          <button key="cta" className="rl-hero-cta haptic-trigger" onClick={onHeroLogin}>
            {t('relearn.hero.loginCta')}
          </button>
        )}
      </SectionHero>

      {/* ── 2. 문제 공감 — 선언 한 문장 + 짧은 본문 ── */}
      <section className="rl-lp-sec">
        <h2 className="rl-lp-stmt">{t('relearn.landing.empathy.title')}</h2>
        <div className="rl-lp-prose">
          <p>{t('relearn.landing.empathy.p1')}</p>
          <p>{t('relearn.landing.empathy.p2')}</p>
        </div>
      </section>

      {/* ── 3. 다이어리 한 페이지 견본(WL:YYMHjsPSwESEq2VJUdlA) — 번호 붙은 설명 3개 + 펼친 면 견본.
            왼쪽 면 픽은 앱의 그 채널로, 아래 안내 한 줄은 오늘로 연다(오너 12/15 "견본 링크 권장대로"). 오른쪽 면 예시·Deep Dive 줄은 누르지 않는다 ── */}
      <section className="rl-lp-sec rl-lp-sample" aria-labelledby="rlLpSample">
        <h2 className="rl-lp-eyebrow" id="rlLpSample">{t('relearn.landing.loop.sampleEyebrow')}</h2>
        <ol className="rl-lp-notes">
          {[0, 1, 2].map(i => (
            <li key={i}>
              <b>{t(`relearn.landing.loop.steps.${i}.t`)}</b>
              {t(`relearn.landing.loop.steps.${i}.d`)}
            </li>
          ))}
        </ol>
        <div className="rl-lp-desk">
          <span className="rl-lp-tag">{t('relearn.landing.demo.sample')}</span>
          <div className="dy-cover">
            <div className="dy-spread rl-lp-spread">
              <span className="dy-ribbon" aria-hidden="true" />
              <span className="dy-stitch" aria-hidden="true" />
              <div className="dy-page rl-lp-pg">
                {preview.date && <DiaryHead date={preview.date} locale={locale} />}
                <h3 className="rl-lp-lab" id="rlLpPicks">
                  {t('relearn.landing.preview.title')}
                  {preview.date && <span>{t('relearn.landing.preview.sub', { date: preview.date })}</span>}
                </h3>
                {preview.state === 'loading' && <p className="rl-lp-note">{t('relearn.landing.preview.loading')}</p>}
                {preview.state === 'empty' && <p className="rl-lp-note">{t('relearn.landing.preview.empty')}</p>}
                {preview.state === 'ready' && (
                  <ul className="rl-lp-items" aria-labelledby="rlLpPicks">
                    {preview.picks.map(p => {
                      const chName = t(`relearn.landing.preview.ch.${p.ch}`);
                      const title = p.titleKey ? t(p.titleKey) : p.title;
                      return (
                        <li key={p.ch}>
                          <Link className="rl-lp-it is-link" to={previewPath} onClick={() => openPick(p.ch)} aria-label={`${chName} · ${title}`}>
                            <span className="rl-lp-it-ch">{chName}</span>
                            <span className="rl-lp-it-t" lang={p.lang}>{title}</span>
                            {p.sub && <span className="rl-lp-it-s">{p.sub}</span>}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {preview.deep.length > 0 && (
                  <>
                    <div className="rl-lp-tabs" aria-hidden="true">
                      {['track', 'signal', 'prompt', 'jp'].map((ch, i) => (
                        <span key={ch} className={i === 0 ? 'on' : undefined}>{t(`relearn.app.channelShort.${ch}`)}</span>
                      ))}
                    </div>
                    <h3 className="rl-lp-lab">{t('relearn.app.deepTitle')} · {t('relearn.landing.preview.ch.track')}</h3>
                    <ul className="rl-lp-items">
                      {preview.deep.map(c => (
                        <li key={c.id} className="rl-lp-it">
                          <span className="rl-lp-it-ch">{TRACK_DOMAIN_LABEL[c.domain] || c.domain}</span>
                          <span className="rl-lp-it-t">{c.title}</span>
                          {c.sourceName && <span className="rl-lp-it-s">{c.sourceName}</span>}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
              <div className="dy-page rl-lp-pg is-run" aria-label={t('relearn.landing.demo.ariaPanel')} role="group">
                <p className="rl-lp-runhead">{t('relearn.landing.demo.panel')}<b>{t('relearn.landing.demo.progress', { done: 1, total: 2 })}</b></p>
                <h3 className="rl-lp-lab">{t('relearn.landing.demo.s1')} <span>{t('relearn.landing.demo.s1d')}</span></h3>
                <ul className="rl-lp-tasks">
                  <li className="done">
                    <span className="rl-lp-ck" aria-hidden="true"><Icon name="check" /></span>
                    <span className="rl-lp-tt">{t('relearn.landing.demo.task1')}</span>
                    <span className="rl-lp-cat">{t('relearn.landing.demo.task1Cat')}</span>
                  </li>
                  <li>
                    <span className="rl-lp-ck" aria-hidden="true" />
                    <span className="rl-lp-tt">{t('relearn.landing.demo.task2')}</span>
                    <span className="rl-lp-cat">{t('relearn.landing.demo.task2Cat')}</span>
                  </li>
                </ul>
                <h3 className="rl-lp-lab">{t('relearn.landing.demo.s2')} <span>{t('relearn.landing.demo.s2d')}</span></h3>
                <p className="rl-lp-reflect">{t('relearn.landing.demo.reflect')}</p>
                <h3 className="rl-lp-lab">{t('relearn.landing.demo.s3')}</h3>
                <div className="rl-lp-week">
                  {DEMO_WEEK.map((on, i) => <i key={i} className={on ? 'on' : ''} aria-hidden="true" />)}
                  <span>{t('relearn.landing.demo.month', { n: 4 })} · {t('relearn.landing.demo.recent', { n: DEMO_WEEK.filter(Boolean).length })}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
        {/* 안내 한 줄 — 견본 날짜와 상관없이 오늘로. 화살표는 그림(aria-hidden), 읽히는 이름은 문장 그대로 */}
        <p className="rl-lp-open">
          <Link to={APP_PATH} aria-label={t('relearn.landing.loop.sampleOpen')}>
            {t('relearn.landing.loop.sampleOpen')} <Icon name="arrowRight" />
          </Link>
        </p>
      </section>

      {/* ── 4. 매일 아침 메일 — 위·아래 선만(견본 12/15) ── */}
      <section className="rl-lp-sec rl-lp-mailsec">
        <div className="rl-lp-mail">
          <div>
            <h2><Icon name="mail" /> {t('relearn.landing.mail.title')}</h2>
            <p>{t('relearn.landing.mail.desc')}</p>
          </div>
          <div className="rl-lp-mail-act" aria-live="polite">
            {subDone ? (
              <span className="rl-lp-mail-ok"><Icon name="check" /> {subState === 'done' ? t('relearn.landing.mail.done') : t('relearn.landing.mail.subscribed')}</span>
            ) : (
              <button
                type="button"
                className={`rl-lp-btn ${user ? 'is-cyan' : 'is-gold'} haptic-trigger`}
                onClick={onMail}
                disabled={subState === 'loading' || (user && subState === 'unknown')}
              >
                {subState === 'loading' ? t('relearn.landing.mail.processing')
                  : user ? (subState === 'unknown' ? t('relearn.landing.mail.checking') : t('relearn.landing.mail.subBtn'))
                  : t('relearn.landing.mail.guestBtn')}
              </button>
            )}
            {subState === 'error' && <p className="rl-lp-mail-err" role="alert">{t('relearn.landing.mail.error')}</p>}
          </div>
        </div>
      </section>

      {/* ── 5. 닫는 CTA — 로그인 상태와 관계없이 앱으로 ── */}
      <section className="rl-lp-close">
        <h2>{t('relearn.landing.closing.title')}</h2>
        <p>{t('relearn.landing.closing.desc')}</p>
        <Link className="rl-lp-btn is-ink is-lg haptic-trigger" to={APP_PATH} onClick={() => trackRelearn('relearn_landing_cta', { cta: 'closing' })}>
          {t('relearn.landing.closing.cta')} <Icon name="arrowRight" />
        </Link>
      </section>
    </div>
  );
}
