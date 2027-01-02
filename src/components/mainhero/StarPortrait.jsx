import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../contexts/LanguageContext';
import LoopButton from './LoopButton';
import stillPng from './data/portraitStill.png';
import './MainHero.css';
import './StarPortrait.css';

/**
 * 별 초상(메인 리뉴얼 v2.7 B+, WL:5SIwnbaCn4R57s8EVv0r).
 * 철학 절이 화면 가까이(600px) 오기 전에는 엔진·점 배열을 불러오지 않는다(지연 로딩).
 * 점 배열은 데스크톱·휴대폰 중 상자 크기에 맞는 한쪽만 받는다(portraitEngine.js).
 * 진행 막대 줄(.pf-pgrow)은 반복이 꺼져도 자리를 잡아 둔다(캡션이 밀리지 않게).
 */
export default function StarPortrait() {
  const { t } = useTranslation();
  const ref = useRef(null);
  const [flat, setFlat] = useState(false);

  useEffect(() => {
    const fig = ref.current;
    if (!fig) return undefined;
    let dispose = null, dead = false;
    const boot = () => {
      import('./portraitEngine').then(({ initPortrait }) => {
        if (dead) return;
        dispose = initPortrait(fig, { onFlat: () => setFlat(true) });
      }, () => { if (!dead) { fig.classList.add('is-done'); setFlat(true); } });
    };
    const near = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { near.disconnect(); boot(); }
    }, { rootMargin: '600px 0px' });
    // 1025px 이상에서 figure는 display: contents(상자 없음)라 관찰되지 않는다 — 그림 상자(.pf-stage)를 본다
    near.observe(fig.querySelector('.pf-stage'));
    return () => { dead = true; near.disconnect(); if (dispose) dispose(); };
  }, []);

  const lines = t('home.portraitLine').split('\n');
  return (
    <figure className={`pf${flat ? ' is-flat is-done' : ''}`} id="portrait" ref={ref}>
      <div className="pf-stage">
        <canvas className="pf-canvas" role="img" aria-label={t('home.portraitAlt')} />
        {flat && <img className="pf-fallback" src={stillPng} alt={t('home.portraitAlt')} width="480" height="480" />}
      </div>
      <figcaption className="pf-cap">
        <div className="pf-pgrow">
          <div className="pf-pg" aria-hidden="true" />
          <LoopButton />
        </div>
        <p className="pf-name">{t('home.portraitName')}</p>
        <p className="pf-line">
          {lines.map((line, i) => (
            <React.Fragment key={i}>{line}{i < lines.length - 1 && <br />}</React.Fragment>
          ))}
        </p>
      </figcaption>
      <div className="belief-declaration pf-decl">
        <p className="declaration-text">
          {t('home.philosophyDeclaration').split('\n').map((line, idx, arr) => (
            <React.Fragment key={idx}>
              {line.includes('PriSincera') ? (
                <>{line.split('PriSincera')[0]}<strong>PriSincera</strong>{line.split('PriSincera')[1]}</>
              ) : line}
              {idx < arr.length - 1 && <br />}
            </React.Fragment>
          ))}
        </p>
      </div>
    </figure>
  );
}
