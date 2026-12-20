/**
 * ReLearnLanding (/thinkers-diary) — 다이어리 소개 랜딩
 *
 * 개편 3단계(추진계획서 v1.7.1 §구조·라우팅 · §랜딩): 소개는 랜딩이, 매일의 사용은 앱(/thinkers-diary/today)이 맡는다.
 * 맨 위는 공통 히어로(look dy "하루 한 줄이 쌓인다", 히어로 4단계 WL:BPWtl3Mv2tFh9fBl5lGV, 오너 12/18 "시안 좋다") — 책 이름 h1·문구 두 줄·
 *   로그인 CTA(승인 항목 A3, 동작·문구 그대로)는 히어로가 맡는다. 12/17 "모든 디자인을 책 안에"는 소개 화면 맨 위에서 이것으로 대신함.
 * 그 아래 전부 펼친 한 권(3판, WL:Etx0wYK94Z3biJ7TLNZa, 디자이너 report_diary_one_book_v3 · 오너 "제안대로 진행" 12/18, 착수 12/20 "바로 시작하자") —
 *   오늘 화면과 같은 책(DiaryBook) 한 권, 머리 줄에는 메뉴만. 펼침면 세 줄이 제본선 하나로 이어지고 사이는 종이 안 가는 선(hairline)뿐이다.
 * · ① 머리말 + 쓰는 법 — 왼쪽 연도·문제 제기(h2)·두 문단(i) | 오른쪽 "하루는 세 걸음"(h2)·한 줄 답·3단계(h3)(ii)
 * · ② 견본 — "다이어리 한 페이지 견본"(h2) + 앱과 같은 펼친 면(DiarySample, 날짜 h3·픽 제목 h4) + 오른쪽 발치 주 CTA ①(cyan 글자 단추)(iii·iv)
 * · ③ 남는 것 + 시작 — 왼쪽 "쓰면 남는 것"(h2)·두 줄(v) | 오른쪽 닫는 말(h2)·"로그인 없이도…"·주 CTA ②(cyan 면 단추)·메일 보조(금색 글자 단추)(vi)
 *   대신함: 책 안 v2 의 장 사이 단면 띠·종이 밖 글(견본 머리·안내 한 줄)·견본 꼬리표와 둘째 리본·첫 펼침면 최소 높이 640·메일(iii)|시작(iv) 배치·
 *   닫는 단추 무채(is-ink, 디자이너 12/15 (나))·"오늘의 세션 열기". 주 CTA 두 곳은 로그인 없이 오늘 화면으로 가는 링크뿐(관문 A SEC-1220-02 A2).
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
import SectionHero from '../components/common/SectionHero';
import './ReLearn.css';
import './ReLearnDaily.css';
import '../components/relearn/ReLearnDiary.css';
import './ReLearnLanding.css';
import { DIARY_NAME } from '../data/diaryBrand.mjs';
import { DIARY_BASE, DIARY_TODAY, diaryDaily } from '../../pipeline/src/lib/diaryPath.mjs';

const todayKST = () => new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
const APP_PATH = DIARY_TODAY;
const kstYear = () => todayKST().slice(0, 4);

/* 장 — 탭 이름은 언어팩 relearn.landing.book.tabs.<key>, 장 제목 id 로 옮겨 간다(제목에 초점, tabindex -1).
 * 탭 3개(머리말·견본·시작, QC-1218-04) — 펼침면 하나에 탭 하나. "시작" 탭은 마지막 펼침면 머리(왼쪽 "쓰면 남는 것" 제목)로 간다(3판) */
const CHAPTERS = [
  { key: 'preface', id: 'dyChPreface', tone: 'learn' },
  { key: 'sample', id: 'dyChSample', tone: 'read' },
  { key: 'start', id: 'dyChKeep', tone: 'speak' },
];
const reduceMotion = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

/** 지금 장(scrollspy) — 장 제목 위끝이 화면 40% 위로 올라온 마지막 장. 맨 아래에 닿으면 마지막 장.
 *  탭으로 옮겨 간 장은 사용자가 직접 스크롤할 때까지 그대로 둔다(부드러운 스크롤 도중 앞 장이 잠깐 켜지지 않게). 반환: [지금 장, 고정(pin)] */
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

  // ── 메일 구독(보조 CTA) — 비로그인은 로그인 후 구독, 로그인은 즉시 구독. 흐름·요청은 그대로(관문 A3) ──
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
    el.scrollIntoView({ behavior: reduceMotion() ? 'instant' : 'smooth', block: 'start' });   // 'auto' 는 html 의 scroll-behavior: smooth 를 따라 줄임 설정에서도 미끄러진다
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

  return (
    <div className="rl-page rl-landing">
      <SectionHero look="dy" title={DIARY_NAME} copy={t('relearn.hero.tagline')}>
        {!user ? (
          <button key="cta" className="rl-hero-cta haptic-trigger" onClick={onHeroLogin}>
            {t('relearn.hero.loginCta')}
          </button>
        ) : (
          // 로그인 상태 — 같은 자리·같은 크기의 cyan 주 단추, 오늘 화면으로(WL:81mELE9cVgzvJAT7tefd, 디자이너 휴대폰 수정 보고 ② 가안 · 오너 "권장대로").
          // 로그인하면 단추가 사라지던 빈칸을 대신함
          <Link key="cta" className="rl-hero-cta is-cyan haptic-trigger" to={APP_PATH} onClick={() => trackRelearn('relearn_hero_write', { from: 'landing' })}>
            {t('relearn.hero.writeCta')}
          </Link>
        )}
      </SectionHero>
      <DiaryBook current="about" pageKey="about" aside={tabs} name={false} className="dy-lbook">
        {/* ── ① 머리말 + 쓰는 법 — 왼쪽 무엇·왜(i) | 오른쪽 어떻게(ii). 높이는 내용에 맞춘다(최소 640 을 대신함) ── */}
        <div className="dy-lspread">
          <span className="dy-ribbon" aria-hidden="true" />
          <section className="dy-lpg is-l" aria-labelledby="dyChPreface">
            <p className="dy-lyear" aria-hidden="true">{kstYear()}</p>
            <h2 className="dy-lh2 is-lead" id="dyChPreface" tabIndex={-1}>{t('relearn.landing.empathy.title')}</h2>
            <p className="dy-lp">{t('relearn.landing.empathy.p1')}</p>
            <p className="dy-lp">{t('relearn.landing.empathy.p2')}</p>
            <span className="dy-folio is-l" aria-hidden="true">i</span>
          </section>
          <section className="dy-lpg is-r" aria-labelledby="dyLHowto">
            <h2 className="dy-lh2" id="dyLHowto">{t('relearn.landing.how.title')}</h2>
            <p className="dy-lp">{t('relearn.landing.how.lead')}</p>
            {[0, 1, 2].map((i) => (
              <div className="dy-lstep" key={i}>
                <h3 className="dy-lh3">{t(`relearn.landing.loop.steps.${i}.t`)}</h3>
                <p className="dy-lp">{t(`relearn.landing.loop.steps.${i}.d`)}</p>
              </div>
            ))}
            <span className="dy-folio is-r" aria-hidden="true">ii</span>
          </section>
        </div>

        {/* ── ② 견본 — 제목(h2)은 왼쪽 면 맨 위, 주 CTA ①은 오른쪽 쓰는 칸 발치, 쪽 번호 iii·iv는 양쪽 면 발치 — 모두 견본 면 안
              (3판 대조 12/20 A: 따로 붙은 머리 줄·발 줄을 대신함). 누르는 것은 픽 제목(앱의 그 채널로)과 CTA ①뿐 ── */}
        {(() => {
          const label = <h2 className="dy-lh2 is-label" id="dyChSample" tabIndex={-1}>{t('relearn.landing.loop.sampleEyebrow')}</h2>;
          // 주 CTA ① — 견본 날짜와 상관없이 오늘로, 로그인 없음. 화살표는 그림(aria-hidden)
          const cta = (
            <Link className="rl-lp-tbtn is-cyan" to={APP_PATH} onClick={() => trackRelearn('relearn_landing_cta', { cta: 'sample_open' })}>
              {t('relearn.landing.loop.sampleOpen')} <Icon name="arrowRight" />
            </Link>
          );
          return (
            <section className="dy-lsample rl-lp-sample" aria-labelledby="dyChSample">
              {preview.state === 'ready'
                ? <DiarySample date={preview.date} daily={preview.daily} trackFeed={preview.trackFeed} appPath={previewPath} onOpen={openPick} label={label} foot={cta} folios={['iii', 'iv']} />
                : (
                  <div className="dy-lrow">
                    <div className="dy-lcell is-l">
                      {label}
                      <p className="rl-lp-note rl-lp-wait">{t(preview.state === 'loading' ? 'relearn.landing.preview.loading' : 'relearn.landing.preview.empty')}</p>
                      <span className="dy-folio is-l" aria-hidden="true">iii</span>
                    </div>
                    <div className="dy-lcell is-r rl-lp-sfoot">{cta}<span className="dy-folio is-r" aria-hidden="true">iv</span></div>
                  </div>
                )}
            </section>
          );
        })()}

        {/* ── ③ 남는 것 + 시작 — 왼쪽 쓰면 남는 것(v) | 오른쪽 닫는 말·주 CTA ②·메일 보조(vi). 무거운 결정(로그인·메일)을 가벼운 결정 뒤에 ── */}
        <div className="dy-lspread is-last">
          <section className="dy-lpg is-l" aria-labelledby="dyChKeep">
            <h2 className="dy-lh2" id="dyChKeep" tabIndex={-1}>{t('relearn.landing.keep.title')}</h2>
            <ul className="dy-lkeep">
              <li>{t('relearn.landing.keep.l1')}</li>
              <li>{t('relearn.landing.keep.l2')}</li>
            </ul>
            <span className="dy-folio is-l" aria-hidden="true">v</span>
          </section>
          <section className="dy-lpg is-r rl-lp-close" aria-labelledby="dyChStart">
            <h2 className="dy-lh2" id="dyChStart">{t('relearn.landing.closing.title')}</h2>
            <p className="dy-lp">{t('relearn.landing.closing.desc')}</p>
            <Link className="rl-lp-btn is-cyan is-lg haptic-trigger" to={APP_PATH} onClick={() => trackRelearn('relearn_landing_cta', { cta: 'closing' })}>
              {t('relearn.landing.closing.cta')} <Icon name="arrowRight" />
            </Link>
            <div className="rl-lp-mail-act" aria-live="polite">
              {subDone ? (
                <span className="rl-lp-mail-ok"><Icon name="check" /> {subState === 'done' ? t('relearn.landing.mail.done') : t('relearn.landing.mail.subscribed')}</span>
              ) : (
                <button
                  type="button"
                  className={`rl-lp-tbtn ${user ? 'is-cyan' : 'is-gold'} haptic-trigger`}
                  onClick={onMail}
                  aria-describedby="dyLMailHint"
                  disabled={subState === 'loading' || (user && subState === 'unknown')}
                >
                  <Icon name="mail" />
                  {subState === 'loading' ? t('relearn.landing.mail.processing')
                    : user ? (subState === 'unknown' ? t('relearn.landing.mail.checking') : t('relearn.landing.mail.subBtn'))
                    : t('relearn.landing.mail.guestBtn')}
                </button>
              )}
              {/* 구독 전 안내 한 줄 — 비로그인 guestHint · 로그인·미구독 userHint(둘 다 해지 안내 포함), 구독 중이면 없음.
                  mail.desc 두 줄을 대신함(PD 판정 C 12/20: 구독 전에 해지할 수 있음을 알리되 한 줄로) */}
              {!subDone && <p className="rl-lp-mail-note" id="dyLMailHint">{t(user ? 'relearn.landing.mail.userHint' : 'relearn.landing.mail.guestHint')}</p>}
              {subState === 'error' && <p className="rl-lp-mail-err" role="alert">{t('relearn.landing.mail.error')}</p>}
            </div>
            <span className="dy-folio is-r" aria-hidden="true">vi</span>
          </section>
        </div>
      </DiaryBook>
    </div>
  );
}
