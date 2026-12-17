/**
 * ReLearnLanding (/thinkers-diary) — 다이어리 소개 랜딩
 *
 * 개편 3단계(추진계획서 v1.7.1 §구조·라우팅 · §랜딩): 소개는 랜딩이, 매일의 사용은 앱(/thinkers-diary/today)이 맡는다.
 * · 섹션 1 히어로 — 서비스 지면 공통 히어로(SectionHero, design_system §9-1). 문구·로케일 키·로그인 CTA는 그대로이며,
 *   CTA로 로그인에 성공하면 앱(today)으로 이동한다(승인 항목 A3).
 * · 섹션 2~5 — 문제 공감 · 다이어리 견본(설명 3개 + 앱과 같은 부품의 펼친 면, DiarySample — 다이어리 4판 1-12) · 메일 · 닫는 CTA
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
import DiarySample from '../components/relearn/DiarySample';
import DiarySubnav from '../components/relearn/DiarySubnav';
import Icon from '../components/common/Icon';
import SectionHero from '../components/common/SectionHero'; // 서비스 지면 공통 히어로(§9-1)
import './ReLearn.css';
import './ReLearnDaily.css';
import '../components/relearn/ReLearnDiary.css';
import './ReLearnLanding.css';
import { DIARY_NAME } from '../data/diaryBrand.mjs';
import { DIARY_BASE, DIARY_TODAY, diaryDaily } from '../../pipeline/src/lib/diaryPath.mjs';

const todayKST = () => new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
const APP_PATH = DIARY_TODAY;

export default function ReLearnLanding() {
  const { user, loginWithGoogle } = useAuth();
  const { t, locale } = useTranslation();
  const navigate = useNavigate();

  useSEO({
    title: PAGE_META[DIARY_BASE].pageTitle,
    description: PAGE_META[DIARY_BASE].description,
    keywords: PAGE_META[DIARY_BASE].keywords,
    ogImage: PAGE_META[DIARY_BASE].ogImage,
    ogUrl: `https://www.prisincera.com${DIARY_BASE}`,
  });

  // ── 섹션 3 견본 왼쪽 면: 그날 공개 데이터 — 오늘 데이터가 아직 없으면 가장 최근 발행일로 ──
  const [preview, setPreview] = useState({ state: 'loading', date: null, daily: null, trackFeed: null });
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
      if (!daily) { if (!cancelled) setPreview({ state: 'empty', date: null, daily: null, trackFeed: null }); return; }
      const trackFeed = await getJson(`/api/daily/${date}/track/junior`);
      if (cancelled) return;
      const ready = !!(trackFeed?.cards?.length || daily?.signal?.articles?.length || daily?.study);
      setPreview({ state: ready ? 'ready' : 'empty', date, daily, trackFeed });
    })();
    return () => { cancelled = true; };
  }, []);

  // 견본 왼쪽 면의 픽을 누르면 앱의 그 채널로 — 예전 미리보기와 같은 동작·계측(오너 12/15 "견본 링크 권장대로")
  const previewPath = preview.date && preview.date !== todayKST() ? diaryDaily(preview.date) : APP_PATH;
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
      {/* ── 1. 히어로 — 공통 히어로(§9-1). 아래 칸은 하위 메뉴 "소개 · 오늘"(오늘 화면과 같은 자리, D1),
             그 아래 로그인 CTA(비로그인일 때만) ── */}
      <SectionHero title={DIARY_NAME} copy={t('relearn.hero.tagline')}>
        <DiarySubnav key="subnav" current="about" />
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

      {/* ── 3. 다이어리 견본 — 번호 붙은 설명 3개 + 앱과 같은 책(DiarySample). 누르는 것은 탭과 제목 링크(앱의 그 채널로)뿐,
            아래 안내 한 줄은 오늘로 연다(오너 12/15 "견본 링크 권장대로") ── */}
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
          {preview.state === 'ready'
            ? <DiarySample date={preview.date} daily={preview.daily} trackFeed={preview.trackFeed} appPath={previewPath} onOpen={openPick} />
            : <p className="rl-lp-note rl-lp-wait">{t(preview.state === 'loading' ? 'relearn.landing.preview.loading' : 'relearn.landing.preview.empty')}</p>}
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
