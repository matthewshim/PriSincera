/**
 * ReLearnLanding (/relearn) — ReLearn 소개 랜딩
 *
 * 개편 3단계(추진계획서 v1.7.1 §구조·라우팅 · §랜딩): 소개는 랜딩이, 매일의 사용은 앱(/relearn/today)이 맡는다.
 * · 섹션 1 히어로 — 구 DailyView 오늘 분기의 히어로를 **마크업·클래스·CSS·로케일 키 그대로** 옮겼다.
 *   (`.rl-page` > `header.rl-daily-head` > `.rl-hero` 계층까지 동일 — 픽셀 대조 0이 완료 기준)
 *   바뀐 것은 승인 항목 A3 하나: CTA로 로그인에 성공하면 /relearn/today 로 이동한다.
 * · 섹션 2~7 — 문제 공감 · 루프 원리 · 오늘의 미리보기 · 루프 예시 · 메일 · 닫는 CTA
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
import Icon from '../components/common/Icon';
import './ReLearn.css';
import './ReLearnDaily.css';
import './ReLearnLanding.css';

const todayKST = () => new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
const APP_PATH = '/relearn/today';

const STEP_ICONS = ['book', 'plus', 'pen'];
const PICK_ICONS = { track: 'satellite', signal: 'news', prompt: 'prompt', jp: 'globe' };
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
  const { t } = useTranslation();
  const navigate = useNavigate();

  useSEO({
    title: PAGE_META['/relearn'].pageTitle,
    description: PAGE_META['/relearn'].description,
    keywords: PAGE_META['/relearn'].keywords,
    ogImage: PAGE_META['/relearn'].ogImage,
    ogUrl: 'https://www.prisincera.com/relearn',
  });

  // 헤더(GNB) 노출을 위한 hero-ready 클래스 제어 — 타 페이지와 동일 패턴
  useEffect(() => {
    document.body.classList.add('hero-ready');
    return () => document.body.classList.remove('hero-ready');
  }, []);

  // ── 섹션 4: 오늘의 미리보기 — 오늘 데이터가 아직 없으면 가장 최근 발행일로 ──
  const [preview, setPreview] = useState({ state: 'loading', date: null, picks: [] });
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
      if (!daily) { if (!cancelled) setPreview({ state: 'empty', date: null, picks: [] }); return; }
      const trackFeed = await getJson(`/api/daily/${date}/track/junior`);
      if (cancelled) return;
      const picks = buildPicks(daily, trackFeed);
      setPreview({ state: picks.length ? 'ready' : 'empty', date, picks });
    })();
    return () => { cancelled = true; };
  }, []);

  const previewPath = preview.date && preview.date !== todayKST() ? `/relearn/daily/${preview.date}` : APP_PATH;
  const openPick = (ch) => {
    writePref(PREF_CHANNEL, ch); // 앱은 기억한 채널로 열린다(1단계 prefs) — 주소를 늘리지 않는다
    trackRelearn('relearn_channel_select', { channel: ch, source: 'landing_preview' });
    trackRelearn('relearn_landing_cta', { cta: 'preview', channel: ch }); // 개편 4단계 — 비히어로 CTA 계측
  };

  // ── 섹션 6: 메일 구독 — 비로그인은 로그인 후 구독, 로그인은 즉시 구독 ──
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
      {/* ── 1. 히어로 (원형 보존 — 구 DailyView 오늘 분기와 동일 마크업) ── */}
      <header className="rl-daily-head">
          <div className="rl-hero">
            <h1 className="rl-hero-title">ReLearn</h1>
            {/* 형제 히어로(Builder's Log·Planner's View·Waymark)와 동일 패턴 —
                영문 2행도 언어팩에 담고 `white-space: pre-line`으로 받는다.
                구 구조는 JSX에 영문을 하드코딩했다(i18n 게이트는 한국어만 검출한다). */}
            <p className="rl-hero-tagline">{t('relearn.hero.tagline')}</p>
            {!user && (
              <button className="rl-hero-cta haptic-trigger" onClick={onHeroLogin}>
                {t('relearn.hero.loginCta')}
              </button>
            )}
          </div>
      </header>

      {/* ── 2. 문제 공감 — 선언 한 문장 + 짧은 본문 ── */}
      <section className="rl-lp-sec">
        <h2 className="rl-lp-stmt">{t('relearn.landing.empathy.title')}</h2>
        <div className="rl-lp-prose">
          <p>{t('relearn.landing.empathy.p1')}</p>
          <p>{t('relearn.landing.empathy.p2')}</p>
        </div>
      </section>

      {/* ── 3. 루프 원리 — 가로 3단계(모바일 세로) ── */}
      <section className="rl-lp-sec" aria-labelledby="rlLpLoop">
        <p className="rl-lp-eyebrow">{t('relearn.landing.loop.eyebrow')}</p>
        {/* Learn → Run → ReLearn — 화살표는 글리프 대신 아이콘(emoji-jsx 예산), 읽기 이름은 aria-label */}
        <h2 className="rl-lp-title rl-lp-flow" id="rlLpLoop" aria-label={t('relearn.landing.loop.title')}>
          {[0, 1, 2].map(i => (
            <span key={i} aria-hidden="true">{i > 0 && <Icon name="arrowRight" />}{t(`relearn.landing.loop.flow.${i}`)}</span>
          ))}
        </h2>
        <p className="rl-lp-desc">{t('relearn.landing.loop.desc')}</p>
        <ol className="rl-lp-steps">
          {STEP_ICONS.map((ic, i) => (
            <li className="rl-lp-step" key={ic}>
              <span className="rl-lp-step-node" aria-hidden="true"><Icon name={ic} size={20} /></span>
              <div>
                <h3>{t(`relearn.landing.loop.steps.${i}.t`)}</h3>
                <p>{t(`relearn.landing.loop.steps.${i}.d`)}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* ── 4. 오늘의 미리보기 — 채널별 대표 1개, 읽기 전용. 누르면 앱의 그 채널로 ── */}
      <section className="rl-lp-sec" aria-labelledby="rlLpPicks">
        <div className="rl-lp-ptitle">
          <h2 id="rlLpPicks">{t('relearn.landing.preview.title')}</h2>
          {preview.date && <span>{t('relearn.landing.preview.sub', { date: preview.date })}</span>}
        </div>
        {preview.state === 'loading' && <p className="rl-lp-note">{t('relearn.landing.preview.loading')}</p>}
        {preview.state === 'empty' && <p className="rl-lp-note">{t('relearn.landing.preview.empty')}</p>}
        {preview.state === 'ready' && (
          <ul className="rl-lp-picks">
            {preview.picks.map(p => (
              <li key={p.ch}>
                <Link className="rl-lp-pick" to={previewPath} onClick={() => openPick(p.ch)}>
                  <span className="rl-lp-pick-ch"><Icon name={PICK_ICONS[p.ch]} /> {t(`relearn.landing.preview.ch.${p.ch}`)}</span>
                  <span className="rl-lp-pick-t" lang={p.lang}>{p.titleKey ? t(p.titleKey) : p.title}</span>
                  {p.sub && <span className="rl-lp-pick-s">{p.sub}</span>}
                  <span className="rl-lp-pick-go">{t('relearn.landing.preview.open')} <Icon name="arrowRight" /></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ── 5. 루프 예시 — 고정 샘플. 화면 안에 "예시"를 한 번 표기 ── */}
      <section className="rl-lp-sec rl-lp-demo" aria-labelledby="rlLpDemo">
        <div>
          <p className="rl-lp-eyebrow">{t('relearn.landing.demo.eyebrow')}</p>
          <h2 className="rl-lp-title" id="rlLpDemo">{t('relearn.landing.demo.title')}</h2>
          <p className="rl-lp-desc">{t('relearn.landing.demo.desc')}</p>
          <ul className="rl-lp-bullets">
            {[0, 1, 2].map(i => (
              <li key={i}>
                <Icon name="check" />
                <span><strong>{t(`relearn.landing.demo.points.${i}.t`)}</strong> {t(`relearn.landing.demo.points.${i}.d`)}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rl-lp-panel" aria-label={t('relearn.landing.demo.ariaPanel')}>
          <div className="rl-lp-panel-h">
            <span className="rl-lp-panel-t"><Icon name="loop" /> {t('relearn.landing.demo.panel')}</span>
            <span className="u-badge rl-lp-sample">{t('relearn.landing.demo.sample')}</span>
          </div>
          <div className="rl-lp-stage">
            <div className="rl-lp-stage-h">
              <span><span className="rl-lp-no">1</span>{t('relearn.landing.demo.s1')} <small>{t('relearn.landing.demo.s1d')}</small></span>
              <span className="rl-lp-meta">{t('relearn.landing.demo.progress', { done: 1, total: 2 })}</span>
            </div>
            <div className="rl-lp-bar" aria-hidden="true"><i /></div>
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
          </div>
          <div className="rl-lp-stage">
            <div className="rl-lp-stage-h">
              <span><span className="rl-lp-no">2</span>{t('relearn.landing.demo.s2')} <small>{t('relearn.landing.demo.s2d')}</small></span>
              <span className="rl-lp-meta is-ok">{t('relearn.landing.demo.saved')}</span>
            </div>
            <p className="rl-lp-reflect">{t('relearn.landing.demo.reflect')}</p>
          </div>
          <div className="rl-lp-stage">
            <div className="rl-lp-stage-h">
              <span><span className="rl-lp-no">3</span>{t('relearn.landing.demo.s3')}</span>
              <span className="rl-lp-meta">{t('relearn.landing.demo.month', { n: 4 })}</span>
            </div>
            <div className="rl-lp-week">
              {DEMO_WEEK.map((on, i) => <i key={i} className={on ? 'on' : ''} aria-hidden="true" />)}
              <span>{t('relearn.landing.demo.recent', { n: DEMO_WEEK.filter(Boolean).length })}</span>
            </div>
          </div>
        </div>
      </section>

      {/* ── 6. 매일 아침 메일 — 푸터에서 꺼낸 독립 섹션 ── */}
      <section className="rl-lp-sec">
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

      {/* ── 7. 닫는 CTA — 로그인 상태와 관계없이 앱으로 ── */}
      <section className="rl-lp-close">
        <h2>{t('relearn.landing.closing.title')}</h2>
        <p>{t('relearn.landing.closing.desc')}</p>
        <Link className="rl-lp-btn is-cyan is-lg haptic-trigger" to={APP_PATH} onClick={() => trackRelearn('relearn_landing_cta', { cta: 'closing' })}>
          {t('relearn.landing.closing.cta')} <Icon name="arrowRight" />
        </Link>
      </section>
    </div>
  );
}
