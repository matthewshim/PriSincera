import { Link } from 'react-router-dom';
import { useTranslation } from '../../contexts/LanguageContext';
import './Footer.css';
import { DIARY_NAME } from '../../data/diaryBrand.mjs';
import { DIARY_BASE } from '../../../pipeline/src/lib/diaryPath.mjs';

function Footer() {
  const { t } = useTranslation();
  const year = new Date().getFullYear();

  return (
    <footer className="footer" id="footer">
      <div className="footer-inner">
        <div className="footer-brand">
          <div className="footer-logo">
            <svg viewBox="0 0 44 44" fill="none" width="32" height="32">
              <circle cx="22" cy="22" r="20" fill="none" stroke="url(#g-orbit-footer)" strokeWidth="1.2"
                      strokeDasharray="120 6" strokeLinecap="round" className="orbit-ring orbit-spin-slow"/>
              <path d="M22 38 L8 14 L36 14 Z" fill="url(#g-down-footer)" stroke="url(#g-edge-footer)" strokeWidth="1" strokeLinejoin="round"/>
              <path d="M22 6 L36 30 L8 30 Z" fill="url(#g-up-footer)" stroke="url(#g-edge-footer)" strokeWidth="1" strokeLinejoin="round"/>
              <path d="M29 24 L36 30 L30 30 Z" fill="url(#g-amber-footer)" opacity="0.7"/>
              <circle cx="22" cy="22" r="2" fill="#FFFFFF" opacity="0.9"/>
              <defs>
                <linearGradient id="g-up-footer" x1="50%" y1="0%" x2="50%" y2="100%">
                  <stop offset="0%" stopColor="var(--prism-lavender)" stopOpacity="0.85"/>
                  <stop offset="100%" stopColor="var(--color-indigo)" stopOpacity="0.3"/>
                </linearGradient>
                <linearGradient id="g-down-footer" x1="50%" y1="100%" x2="50%" y2="0%">
                  <stop offset="0%" stopColor="var(--color-gold-light)" stopOpacity="0.75"/>
                  <stop offset="100%" stopColor="var(--color-gold)" stopOpacity="0.2"/>
                </linearGradient>
                <linearGradient id="g-edge-footer" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="var(--prism-rose)" stopOpacity="0.6"/>
                  <stop offset="100%" stopColor="var(--color-indigo)" stopOpacity="0.3"/>
                </linearGradient>
                <linearGradient id="g-orbit-footer" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="var(--color-gold)" stopOpacity="0.85"/>
                  <stop offset="50%" stopColor="var(--prism-lavender)" stopOpacity="0.4"/>
                  <stop offset="100%" stopColor="var(--prism-lavender)" stopOpacity="0.85"/>
                </linearGradient>
                <linearGradient id="g-amber-footer" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#FDE68A" stopOpacity="0.9"/>
                  <stop offset="100%" stopColor="var(--color-gold)" stopOpacity="0.7"/>
                </linearGradient>
              </defs>
            </svg>
            <span className="footer-wordmark">PriSincera</span>
          </div>
          <p className="footer-tagline">{t('footer.tagline')}</p>
        </div>
        <div className="footer-links-wrapper">
          {/* Decorative campfire stardust absolute background - bounded above bottom border line */}
          <div className="footer-bg-scene" />
          <div className="footer-links">
            <div className="footer-col">
              <h4 className="footer-col-title">{t('footer.navigate')}</h4>
              <Link to="/" className="footer-link">Home</Link>
              <Link to="/planners-view" className="footer-link">{t('header.plannersView')}</Link>
              <Link to="/builders-log" className="footer-link">{t('header.buildersLog')}</Link>
              <Link to={DIARY_BASE} className="footer-link">{DIARY_NAME}</Link>
              <Link to="/waymark" className="footer-link">Waymark</Link>
              <Link to="/sylphio" className="footer-link">{t('header.sylphio')}</Link>
              <Link to="/guide/api-key" className="footer-link">{t('footer.guide')}</Link>
            </div>
            <div className="footer-col">
              <h4 className="footer-col-title">{t('footer.connect')}</h4>
              <a href="https://www.linkedin.com/in/shimks" target="_blank" rel="noopener noreferrer" className="footer-link">LinkedIn</a>
              <a href="mailto:matthew.shim@prisincera.com" className="footer-link">Email</a>
            </div>
          </div>

          <div className="footer-slogan-card">
            <div className="slogan-text-group">
              <span className="slogan-en">{t('footer.sloganEn')}</span>
            </div>
          </div>
        </div>

        <div className="footer-bottom">
          <p className="footer-copy">&copy; {year} PriSincera. All rights reserved.</p>
          <div className="footer-legal">
            <Link to="/privacy" className="footer-copy footer-privacy">{t('footer.privacy')}</Link>
            <Link to="/legal" className="footer-copy">{t('footer.legal')}</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
