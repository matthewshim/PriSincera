/**
 * ReLearnLanding (/thinkers-diary) — 다이어리 소개 랜딩
 *
 * 개편 3단계(추진계획서 v1.7.1 §구조·라우팅 · §랜딩): 소개는 랜딩이, 매일의 사용은 앱(/thinkers-diary/today)이 맡는다.
 * 책 안 v2(WL:LoRs2aBcftha3qfIxDhY, report_diary_inbook_v2 · 디자이너 12/18 배치 ①~⑥) — 오늘 화면과 같은 책(DiaryBook) 한 권.
 *   공통 히어로(SectionHero)를 쓰지 않는다(12/15 공통 히어로 전 지면 적용을 대신함 — 오너 12/17 "모든 디자인을 책 안에").
 *   책 머리 줄(책 이름·메뉴)이 히어로 자리이고, 장은 속표지 → 견본 → 메일 → 시작, 왼쪽 탭 열(390 은 머리 줄 아래 가로 줄)로 옮겨 다닌다.
 * · 첫 펼침면 — 왼쪽 속표지(연도·책 이름 h1·문구 두 줄·로그인 CTA, 쪽 i), 오른쪽 문제 공감(쪽 ii). 로그인 CTA 는 그대로(승인 항목 A3)
 * · 견본 장 — 설명 3개 띠 + DiarySample 펼친 면을 겉표지 없이 이 책의 다음 쪽으로(시안의 "오른쪽 쪽 작은 카드"를 대신함 —
 *   견본이 두 쪽짜리 부품이라, 디자이너 12/18). 견본에는 쪽 번호 없음(견본 자체에 날짜)
 * · 메일·시작 펼침면 — 왼쪽 메일(쪽 iii), 오른쪽 닫는 CTA(쪽 iv). 펼침면 사이에만 넘긴 쪽 단면 띠
 * 로그인 사용자도 이 지면을 그대로 본다(자동 이동 없음). 로그인 사용자의 지름길은 GNB가 맡는다.
 * 색 배정(design_system §9-18): cyan = 나의 것 · gold = 로그인 · green = 완료 · 보라 미사용.
 */
import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from '../contexts/LanguageContext';
import useSEO from '../hooks/useSEO';
import { PAGE_META } from '../data/seoMeta.mjs';
import { trackRelearn } from '../components/relearn/funnel';
import { writePref, PREF_CHANNEL } from '../components/relearn/prefs';
import DiarySample from '../components/relearn/DiarySample';
import Icon from '../components/common/Icon';
import DiaryBook from '../components/relearn/DiaryBook';
import './ReLearn.css';
import './ReLearnDaily.css';
import '../components/relearn/ReLearnDiary.css';
import './ReLearnLanding.css';
import { DIARY_NAME } from '../data/diaryBrand.mjs';
import { DIARY_BASE, DIARY_TODAY, diaryDaily } from '../../pipeline/src/lib/diaryPath.mjs';

const todayKST = () => new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
const APP_PATH = DIARY_TODAY;
const kstYear = () => todayKST().slice(0, 4);

/* 장 — 탭 이름은 언어팩 relearn.landing.book.tabs.<key>, 장 제목 id 로 옮겨 간다(제목에 초점, tabindex -1) */
const CHAPTERS = [
  { key: 'cover', id: 'dyChCover', tone: 'learn' },
  { key: 'sample', id: 'dyChSample', tone: 'read' },
  { key: 'mail', id: 'dyChMail', tone: 'try' },
  { key: 'start', id: 'dyChStart', tone: 'speak' },
];
const reduceMotion = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

/** 지금 장(scrollspy) — 장 제목 위끝이 화면 40% 위로 올라온 마지막 장. 맨 아래에 닿으면 마지막 장.
 *  탭으로 옮겨 간 장은 사용자가 직접 스크롤할 때까지 그대로 둔다 — 메일·시작은 한 펼침면의 두 쪽이라 제목 높이가 같아
 *  위치만으로는 둘을 가를 수 없다(메일 탭을 눌렀는데 시작이 켜지던 것). 반환: [지금 장, 고정(pin)] */
function useCurrentChapter(ids) {
  const [cur, setCur] = useState(ids[0]);
  const pin = useRef(null);
  useEffect(() => {
    let raf = 0;
    const unpin = () => { pin.current = null; };
    const read = () => {
      raf = 0;
      if (pin.current) { setCur(pin.current); return; }
      const line = window.innerHeight * 0.4;
      let at = ids[0];
      for (const id of ids) { const el = document.getElementById(id); if (el && el.getBoundingClientRect().top <= line) at = id; }
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) at = ids[ids.length - 1];
      setCur(at);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(read); };
    read();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    const user = ['wheel', 'touchstart', 'keydown'];   // 사용자가 직접 움직이면 고정을 푼다(탭 누름의 부드러운 스크롤은 그대로)
    for (const ev of user) window.addEventListener(ev, unpin, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll);
      for (const ev of user) window.removeEventListener(ev, unpin);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [ids]);
  const pinTo = (id) => { pin.current = id; setCur(id); };
  return [cur, pinTo];
}
const CH_IDS = CHAPTERS.map((c) => c.id);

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

  // GNB 노출 — 공통 히어로가 붙이던 신호(body.hero-ready)를 이 화면이 직접 붙인다(오늘 화면 DailyView 와 같음, 책 안 v2)
  useEffect(() => {
    document.body.classList.add('hero-ready');
    return () => document.body.classList.remove('hero-ready');
  }, []);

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

  // 장 탭 — 누르면 그 장 제목으로(reduced-motion 이면 바로), 제목에 초점. 지금 장은 aria-current
  const [curCh, pinChapter] = useCurrentChapter(CH_IDS);
  const goChapter = (id) => (e) => {
    e.preventDefault();
    const el = document.getElementById(id);
    if (!el) return;
    pinChapter(id);
    el.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
    el.focus({ preventScroll: true });
  };
  const tabs = (
    <nav className="dy-ltabs" aria-label={t('relearn.landing.book.tabsLabel')}>
      <ol>
        {CHAPTERS.map((c) => (
          <li key={c.key}>
            <a href={`#${c.id}`} className="dy-ltab" data-tone={c.tone} aria-current={curCh === c.id ? 'true' : undefined} onClick={goChapter(c.id)}>
              {t(`relearn.landing.book.tabs.${c.key}`)}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
  const [tag1, tag2] = String(t('relearn.hero.tagline')).split('\n');

  return (
    <div className="rl-page rl-landing">
      <DiaryBook current="about" pageKey="about" aside={tabs} className="dy-lbook">
        {/* ── 첫 펼침면 — 속표지 | 문제 공감 ── */}
        <div className="dy-lspread">
          <span className="dy-ribbon" aria-hidden="true" />
          <section className="dy-lpg is-l dy-lcover" aria-labelledby="dyChCover">
            <p className="dy-lyear" aria-hidden="true">{kstYear()}</p>
            <h1 className="dy-ltitle" id="dyChCover" tabIndex={-1}>{DIARY_NAME}</h1>
            <p className="dy-lsub">{tag1}</p>
            {tag2 && <p className="dy-lsub2" lang="en">{tag2}</p>}
            <span className="dy-lrule" aria-hidden="true" />
            {!user && (
              <button className="rl-hero-cta haptic-trigger" onClick={onHeroLogin}>
                {t('relearn.hero.loginCta')}
              </button>
            )}
            <span className="dy-folio is-l" aria-hidden="true">i</span>
          </section>
          <section className="dy-lpg is-r" aria-labelledby="dyLpEmpathy">
            <h2 className="dy-lh2" id="dyLpEmpathy">{t('relearn.landing.empathy.title')}</h2>
            <p className="dy-lp">{t('relearn.landing.empathy.p1')}</p>
            <p className="dy-lp">{t('relearn.landing.empathy.p2')}</p>
            <span className="dy-folio is-r" aria-hidden="true">ii</span>
          </section>
        </div>

        <span className="dy-turn" aria-hidden="true" />

        {/* ── 견본 장 — 설명 3개 띠 + 앱과 같은 펼친 면(DiarySample)을 겉표지 없이 다음 쪽으로. 쪽 번호 없음 ──
              누르는 것은 탭과 제목 링크(앱의 그 채널로)뿐, 아래 안내 한 줄은 오늘로 연다(오너 12/15 "견본 링크 권장대로") */}
        <section className="dy-lsample rl-lp-sample" aria-labelledby="dyChSample">
          <div className="dy-lsample-head">
            <h2 className="rl-lp-eyebrow" id="dyChSample" tabIndex={-1}>{t('relearn.landing.loop.sampleEyebrow')}</h2>
            <ol className="rl-lp-notes">
              {[0, 1, 2].map(i => (
                <li key={i}>
                  <b>{t(`relearn.landing.loop.steps.${i}.t`)}</b>
                  {t(`relearn.landing.loop.steps.${i}.d`)}
                </li>
              ))}
            </ol>
          </div>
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

        <span className="dy-turn" aria-hidden="true" />

        {/* ── 메일 | 시작 펼침면 — 마지막 펼침면(아래에 단면 띠 없음) ── */}
        <div className="dy-lspread is-last">
          <section className="dy-lpg is-l dy-lmail" aria-labelledby="dyChMail">
            <h2 className="dy-lh2" id="dyChMail" tabIndex={-1}><Icon name="mail" /> {t('relearn.landing.mail.title')}</h2>
            <p className="dy-lp">{t('relearn.landing.mail.desc')}</p>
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
            <span className="dy-folio is-l" aria-hidden="true">iii</span>
          </section>
          <section className="dy-lpg is-r rl-lp-close" aria-labelledby="dyChStart">
            <h2 className="dy-lh2" id="dyChStart" tabIndex={-1}>{t('relearn.landing.closing.title')}</h2>
            <p className="dy-lp">{t('relearn.landing.closing.desc')}</p>
            <Link className="rl-lp-btn is-ink is-lg haptic-trigger" to={APP_PATH} onClick={() => trackRelearn('relearn_landing_cta', { cta: 'closing' })}>
              {t('relearn.landing.closing.cta')} <Icon name="arrowRight" />
            </Link>
            <span className="dy-folio is-r" aria-hidden="true">iv</span>
          </section>
        </div>
      </DiaryBook>
    </div>
  );
}
