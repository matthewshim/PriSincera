import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../contexts/LanguageContext';
import notesMeta from '../../data/plannersViewMeta.json';
import Icon from '../common/Icon';
import LoopButton from './LoopButton';
import { initHero } from './heroEngine';
import './MainHero.css';

/**
 * 메인 히어로(메인 리뉴얼 v2.7, WL:5SIwnbaCn4R57s8EVv0r · 주 WL:Yit37TxT5kGWD5zCWKak).
 * 옛 히어로(StarField·ConstellationAssembly·EnergyCirculation·HeroContent)를 대신한다.
 * 별 그림은 heroEngine.js(오너 번들 「보는 자리」 WebGL), 반복·진행 막대는 loopCtl.js.
 */
export default function MainHero() {
  const { t } = useTranslation();
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    return initHero(el);
  }, []);

  return (
    <section className="mh" id="hero" aria-labelledby="mh-title" ref={ref}>
      <canvas className="mh-stage" role="img" aria-label={t('home.heroStageAlt')} />
      <div className="mh-in">
        <div className="mh-col">
          <div className="mh-seatrow">
            <div className="mh-seat" role="group" aria-label={t('home.seatGroup')}>
              <button type="button" className="mh-seat-btn is-s" data-side="0" aria-pressed="false">{t('home.seatS')}</button>
              <button type="button" className="mh-seat-btn is-p" data-side="1" aria-pressed="true">{t('home.seatP')}</button>
            </div>
            <LoopButton />
          </div>
          <div className="mh-text">
            <p className="mh-label">{t('home.heroLabel')}</p>
            <h1 className="mh-title" id="mh-title"><span>Sincerity,</span> <span className="mh-accent">Prioritized.</span></h1>
            <p className="mh-sub">{t('home.heroSub')}</p>
            <div className="mh-ctas">
              <a href="#work" className="btn-primary mh-cta">
                {t('home.heroCtaWork')}
                <Icon name="arrowDown" size={14} />
              </a>
              <Link to={`/planners-view/${notesMeta[0].slug}`} className="btn-secondary mh-cta">
                {t('home.heroCtaNote')}
                <Icon name="arrowRight" size={14} />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
