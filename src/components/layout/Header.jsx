import { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from '../../contexts/LanguageContext';
import { useAuth } from '../../contexts/AuthContext';
import './Header.css';
import Icon from '../common/Icon';
import { DIARY_NAME } from '../../data/diaryBrand.mjs';
import { DIARY_BASE, DIARY_TODAY, isDiaryPath } from '../../../pipeline/src/lib/diaryPath.mjs';

function Header() {
  const { locale, setLocale, t, SUPPORTED_LANGUAGES } = useTranslation();
  const { user } = useAuth();
  // 다이어리 진입 분기(개편 3단계): 비로그인 = 소개 랜딩, 로그인 = 오늘의 앱. 활성 표시는 두 주소 모두(DIARY_BASE 아래, 낱말 경계까지)
  const relearnHref = user ? DIARY_TODAY : DIARY_BASE;
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const audioRef = useRef(null);
  const dropdownRef = useRef(null);
  const musicIntentRef = useRef(true);

  // Click outside to close custom language select dropdown
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Close mobile menu and resync scrolled state on route change
  useEffect(() => {
    setIsMobileMenuOpen(false);
    setScrolled(window.scrollY > 60);
  }, [location.pathname]);

  // Lock body scroll when mobile menu is open
  useEffect(() => {
    if (isMobileMenuOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isMobileMenuOpen]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 60);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const getAudio = useCallback(() => {
    if (!audioRef.current) {
      audioRef.current = new Audio('/audio/bgm.mp3');
      audioRef.current.loop = true;
      audioRef.current.volume = 0.35;
    }
    return audioRef.current;
  }, []);

  // Auto-play BGM when hero-ready (GNB visible)
  // 메인(Index) 페이지에서만 자동 재생을 시도하도록 제한
  useEffect(() => {
    if (location.pathname !== '/') return;
    if (!musicIntentRef.current) return;

    let resumeListener = null;

    const tryAutoplay = () => {
      if (document.body.classList.contains('hero-ready') && musicIntentRef.current) {
        const audio = getAudio();
        audio.play().then(() => setMusicPlaying(true)).catch(() => {
          // Autoplay blocked — wait for user interaction
          resumeListener = () => {
            if (musicIntentRef.current && window.location.pathname === '/') {
              audio.play().then(() => setMusicPlaying(true)).catch(() => {});
            }
            if (resumeListener) {
              document.removeEventListener('click', resumeListener);
              resumeListener = null;
            }
          };
          document.addEventListener('click', resumeListener, { once: true });
        });
        return true;
      }
      return false;
    };

    // Check immediately
    if (tryAutoplay()) return;

    // Watch for hero-ready class
    const observer = new MutationObserver(() => {
      if (tryAutoplay()) observer.disconnect();
    });
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    
    return () => {
      observer.disconnect();
      if (resumeListener) {
        document.removeEventListener('click', resumeListener);
      }
    };
  }, [getAudio, location.pathname]);

  // Cleanup audio resource on unmount
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
        audioRef.current = null;
      }
    };
  }, []);

  // Auto-pause BGM on all non-main (sub) pages to prevent unwanted auto-play
  useEffect(() => {
    if (location.pathname !== '/') {
      const audio = getAudio();
      audio.pause();
      musicIntentRef.current = false;
      setMusicPlaying(false);
    }
  }, [location.pathname, getAudio]);

  const toggleMusic = useCallback(() => {
    const audio = getAudio();
    if (musicPlaying) {
      audio.pause();
      musicIntentRef.current = false;
      setMusicPlaying(false);
    } else {
      musicIntentRef.current = true;
      audio.play().then(() => setMusicPlaying(true)).catch(() => setMusicPlaying(false));
    }
  }, [musicPlaying, getAudio]);


  const getThemeClass = () => {
    if (location.pathname.startsWith('/sylphio')) return 'sylphio-theme';
    if (location.pathname.startsWith('/planners-view')) return 'planners-theme';
    if (location.pathname.startsWith('/builders-log')) return 'builders-theme';
    if (location.pathname.startsWith('/daily')) return 'daily-theme';
    if (location.pathname.startsWith('/pacenote')) return 'pacenote-theme';
    if (isDiaryPath(location.pathname)) return 'relearn-theme';
    return '';
  };

  return (
    <nav className={`nav${scrolled ? ' scrolled' : ''} ${getThemeClass()}`} id="nav">
      <div className="nav-inner">
        {/* Hamburger toggle button (mobile only) - Moved to left */}
        <button 
          className="mobile-menu-toggle" 
          onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          aria-label="Toggle mobile menu"
        >
          {isMobileMenuOpen ? (
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <path d="M18 6L6 18M6 6L18 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          ) : (
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <path d="M4 6H20M4 12H20M4 18H20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          )}
        </button>

        <Link to="/" className="nav-logo" id="navLogo">
          <div className="nav-symbol">
            <svg viewBox="0 0 44 44" fill="none">
              <circle cx="22" cy="22" r="20" fill="none" stroke="url(#g-orbit-header)" strokeWidth="1.2"
                      strokeDasharray="120 6" strokeLinecap="round" className="orbit-ring orbit-spin-slow"/>
              <path d="M22 38 L8 14 L36 14 Z" fill="url(#g-down-header)" stroke="url(#g-edge-header)" strokeWidth="1" strokeLinejoin="round"/>
              <path d="M22 6 L36 30 L8 30 Z" fill="url(#g-up-header)" stroke="url(#g-edge-header)" strokeWidth="1" strokeLinejoin="round"/>
              <path d="M29 24 L36 30 L30 30 Z" fill="url(#g-amber-header)" opacity="0.7"/>
              <circle cx="22" cy="22" r="2" fill="#FFFFFF" opacity="0.9"/>
              <defs>
                <linearGradient id="g-up-header" x1="50%" y1="0%" x2="50%" y2="100%">
                  <stop offset="0%" stopColor="var(--prism-lavender)" stopOpacity="0.85"/>
                  <stop offset="100%" stopColor="var(--color-indigo)" stopOpacity="0.3"/>
                </linearGradient>
                <linearGradient id="g-down-header" x1="50%" y1="100%" x2="50%" y2="0%">
                  <stop offset="0%" stopColor="var(--color-gold-light)" stopOpacity="0.75"/>
                  <stop offset="100%" stopColor="var(--color-gold)" stopOpacity="0.2"/>
                </linearGradient>
                <linearGradient id="g-edge-header" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="var(--prism-rose)" stopOpacity="0.6"/>
                  <stop offset="100%" stopColor="var(--color-indigo)" stopOpacity="0.3"/>
                </linearGradient>
                <linearGradient id="g-orbit-header" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="var(--color-gold)" stopOpacity="0.85"/>
                  <stop offset="50%" stopColor="var(--prism-lavender)" stopOpacity="0.4"/>
                  <stop offset="100%" stopColor="var(--prism-lavender)" stopOpacity="0.85"/>
                </linearGradient>
                <linearGradient id="g-amber-header" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#FDE68A" stopOpacity="0.9"/>
                  <stop offset="100%" stopColor="var(--color-gold)" stopOpacity="0.7"/>
                </linearGradient>
              </defs>
            </svg>
          </div>
          <span className="nav-wordmark">PriSincera</span>
        </Link>
        <div className="nav-links">
          {/* Planner's View — GNB 1순위(오너 결정 2026-08-31). 기획자의 관점 섹션 */}
          <Link to="/planners-view" className={`nav-link${location.pathname.startsWith('/planners-view') ? ' active' : ''}`} id="navPlannersView">{t('header.plannersView')}</Link>
          <Link to="/builders-log" className={`nav-link${location.pathname.startsWith('/builders-log') ? ' active' : ''}`} id="navBuildersLog">{t('header.buildersLog')}</Link>
          {/* 다이어리(옛 ReLearn) — 루프 서비스군 선두. 표시 이름은 상수 하나(src/data/diaryBrand.mjs), 전 언어 공통 영문 표기 */}
          <Link to={relearnHref} className={`nav-link${isDiaryPath(location.pathname) ? ' active' : ''}`} id="navReLearn">
            {DIARY_NAME}
          </Link>
          {/* Waymark — ReLearn 다음 위상(의사결정 동반). 브랜드 리터럴(전 언어 공통) */}
          <Link to="/waymark" className={`nav-link${location.pathname.startsWith('/waymark') ? ' active' : ''}`} id="navWaymark">Waymark</Link>
          <Link to="/sylphio" className={`nav-link${location.pathname.startsWith('/sylphio') ? ' active' : ''}`} id="navSylphio">{t('header.sylphio')}</Link>
        </div>
        <div className="nav-right">
          {/* 다국어 언어 선택 스위치 (OLED Custom Dropdown Select) */}
          <div className="locale-dropdown-wrapper" ref={dropdownRef} id="gnbLocaleSlot">
            <button
              className={`locale-dropdown-trigger ${isDropdownOpen ? 'active' : ''}`}
              onClick={() => setIsDropdownOpen(!isDropdownOpen)}
              aria-label="Select Language"
              aria-expanded={isDropdownOpen}
            >
              <span className="globe-icon"><Icon name="globe" /></span>
              <span className="current-locale-text">{locale.toUpperCase()}</span>
              <span className={`dropdown-arrow ${isDropdownOpen ? 'open' : ''}`}>▾</span>
            </button>
            {isDropdownOpen && (
              <div className="locale-dropdown-menu">
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <button
                    key={lang.code}
                    className={`locale-dropdown-item ${locale === lang.code ? 'active' : ''}`}
                    onClick={() => {
                      setLocale(lang.code);
                      setIsDropdownOpen(false);
                    }}
                  >
                    <span className="locale-laser-dot" />
                    <span className="locale-label">{lang.nativeLabel}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* BGM toggle — works on all pages */}
          <div className="nav-bgm-slot" id="gnbBgmSlot">
            <button
              className={`gnb-bgm-btn ${musicPlaying ? 'active' : ''}`}
              onClick={toggleMusic}
              aria-label="Toggle music"
              aria-pressed={musicPlaying}
              id="bgmToggle"
            >
              <div className={`waveform-bars ${musicPlaying ? 'on' : 'off'}`}>
                <div className="waveform-bar" />
                <div className="waveform-bar" />
                <div className="waveform-bar" />
                <div className="waveform-bar" />
                <div className="waveform-bar" />
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Overlay Navigation (Bento Portal) */}
      <div className={`mobile-nav-overlay ${isMobileMenuOpen ? 'open' : ''}`}>
        <svg className="bento-defs" width="0" height="0" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id="bento-brand-stroke" gradientUnits="userSpaceOnUse" x1="3" y1="3" x2="21" y2="21">
              <stop offset="0%" stopColor="var(--color-indigo)" />
              <stop offset="50%" stopColor="var(--prism-lavender)" />
              <stop offset="100%" stopColor="var(--color-gold)" />
            </linearGradient>
          </defs>
        </svg>
        <div className="mobile-bento-menu-container">
          {/* Menu Title Header */}
          <div className="mobile-menu-header">
            <span className="mobile-menu-title">{t('header.mobileMenu.title')}</span>
            <span className="mobile-menu-subtitle">{t('header.mobileMenu.subtitle')}</span>
          </div>

          {/* 1. PriSincera Base (Platform Foundation) */}
          <a
            href="https://github.com/matthewshim/PriSincera"
            target="_blank"
            rel="noopener noreferrer"
            className="mobile-bento-nav-item base-gold-theme"
            onClick={() => setIsMobileMenuOpen(false)}
          >
            <div className="bento-card-content">
              <div className="bento-card-label">{t('header.mobileMenu.cards.base.label')}</div>
              <p className="bento-card-title">PriSincera Base</p>
              <div className="bento-card-arrow">{t('header.mobileMenu.cards.base.arrow')} <Icon name="arrowRight" /></div>
            </div>
            <div className="bento-glyph"><Icon name="layers" /></div>
          </a>

          {/* 2. Planner's View (기획자의 시선) — GNB 1순위와 동일 위상 */}
          <Link
            to="/planners-view"
            className={`mobile-bento-nav-item planner-lavender-theme${location.pathname.startsWith('/planners-view') ? ' active' : ''}`}
            onClick={() => setIsMobileMenuOpen(false)}
          >
            <div className="bento-card-content">
              <div className="bento-card-label">{t('header.mobileMenu.cards.plannersView.label')}</div>
              <p className="bento-card-title">Planner&apos;s View</p>
              <div className="bento-card-arrow">{t('header.mobileMenu.cards.plannersView.arrow')} <Icon name="arrowRight" /></div>
            </div>
            <div className="bento-glyph"><Icon name="book" /></div>
          </Link>

          {/* 3. Builder's Log (Growth Blog) */}
          <Link
            to="/builders-log"
            className={`mobile-bento-nav-item log-indigo-theme${location.pathname.startsWith('/builders-log') ? ' active' : ''}`}
            onClick={() => setIsMobileMenuOpen(false)}
          >
            <div className="bento-card-content">
              <div className="bento-card-label">{t('header.mobileMenu.cards.buildersLog.label')}</div>
              <p className="bento-card-title">Builder's Log</p>
              <div className="bento-card-arrow">{t('header.mobileMenu.cards.buildersLog.arrow')} <Icon name="arrowRight" /></div>
            </div>
            <div className="bento-glyph"><Icon name="trail" /></div>
          </Link>

          {/* 4. ReLearn (Unified Growth Loop) — 승계 위상: 루프 서비스군 선두(공존형 A안) */}
          <Link
            to={relearnHref}
            className={`mobile-bento-nav-item relearn-loop-theme${isDiaryPath(location.pathname) ? ' active' : ''}`}
            onClick={() => setIsMobileMenuOpen(false)}
          >
            <div className="bento-card-content">
              <div className="bento-card-label">{t('header.mobileMenu.cards.relearn.label')}</div>
              <p className="bento-card-title">{DIARY_NAME}</p>
              <div className="bento-card-arrow">{t('header.mobileMenu.cards.relearn.arrow')} <Icon name="arrowRight" /></div>
            </div>
            <div className="bento-glyph"><Icon name="loop" /></div>
          </Link>

          {/* 5. Waymark (Decision Companion) — ReLearn 다음 위상 (Candela 슬롯 피벗) */}
          <Link
            to="/waymark"
            className={`mobile-bento-nav-item waymark-indigo-theme${location.pathname.startsWith('/waymark') ? ' active' : ''}`}
            onClick={() => setIsMobileMenuOpen(false)}
          >
            <div className="bento-card-content">
              <div className="bento-card-label">{t('header.mobileMenu.cards.waymark.label')}</div>
              <p className="bento-card-title">Waymark</p>
              <div className="bento-card-arrow">{t('header.mobileMenu.cards.waymark.arrow')} <Icon name="arrowRight" /></div>
            </div>
            <div className="bento-glyph"><Icon name="compass" /></div>
          </Link>

          {/* 6. Sylphio (AI Translation) */}
          <Link
            to="/sylphio"
            className={`mobile-bento-nav-item sylphio-blue-theme${location.pathname.startsWith('/sylphio') ? ' active' : ''}`}
            onClick={() => setIsMobileMenuOpen(false)}
          >
            <div className="bento-card-content">
              <div className="bento-card-label">{t('header.mobileMenu.cards.sylphio.label')}</div>
              <p className="bento-card-title">Sylphio</p>
              <div className="bento-card-arrow">{t('header.mobileMenu.cards.sylphio.arrow')} <Icon name="arrowRight" /></div>
            </div>
            <div className="bento-glyph"><Icon name="wind" /></div>
          </Link>

          {/* 모바일 하단 Thumb Zone 언어 토글 (3단 가로 그리드) */}
          <div className="mobile-nav-locale-footer">
            {SUPPORTED_LANGUAGES.map((lang) => (
              <button
                key={lang.code}
                className={`mobile-locale-btn ${locale === lang.code ? 'active' : ''}`}
                onClick={() => { setLocale(lang.code); setIsMobileMenuOpen(false); }}
              >
                {lang.nativeLabel}
              </button>
            ))}
          </div>
        </div>
      </div>
    </nav>
  );
}

export default Header;
