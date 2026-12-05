/**
 * SignalArticleCard — IT Tech Signal 아티클 카드 (3D Tilt 프리미엄 카드)
 *
 * ReLearn Phase B-0 추출: DailyDigest 내부 컴포넌트를 파일로 분리 (동작·마크업 동일).
 * 카테고리 칩 색상은 공유 모듈 categoryStyles 사용.
 */
import React from 'react';
import { useTranslation } from '../../contexts/LanguageContext';
import { getCategoryStyles } from './categoryStyles';
import '../../pages/DailyDigest.css';
import Icon from '../common/Icon';

// 필드 정합(C1, 2026-12-05): 파이프라인 정본 필드는 summaryKr·editorComment·ogImage
// (pipeline/src/lib/gemini.mjs·ScoringService.mjs·rss.mjs). 예전 이름(insight·og_image)은 폴백으로만 남긴다.
// 요약: 한국어 AI 요약 우선. 채점 실패 폴백은 summaryKr에 제목을 넣으므로 제목과 같으면 숨긴다.
// compact(ReLearn)에서는 RSS 영어 원문 발췌를 싣지 않는다 — 짧은 한국어 요약만.
// 문자열이 아닌 값(객체·숫자·null)이 하나만 와도 카드가 죽지 않게 — 렌더 전에 문자열만 통과시킨다.
const str = (v) => (typeof v === 'string' && v.trim() ? v : null);
const pickFields = (article, compact) => {
  const image = str(article.ogImage) || str(article.og_image);
  const comment = str(article.editorComment) || str(article.insight);
  const kr = str(article.summaryKr);
  const title = str(article.title) || '';
  const summary = (kr && kr.trim() !== title.trim() ? kr : null) || (compact ? null : str(article.summary));
  return { image, comment, summary };
};

const SignalArticleCard = ({ article, compact }) => {
  const { t } = useTranslation();
  const { image, comment, summary } = pickFields(article, compact);
  const cardRef = React.useRef(null);
  const [tiltStyle, setTiltStyle] = React.useState({});

  const handleMouseMove = (e) => {
    const isTouchDevice = window.matchMedia('(pointer: coarse)').matches;
    if (isTouchDevice) return;

    const card = cardRef.current;
    if (!card) return;

    const rect = card.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const xc = rect.width / 2;
    const yc = rect.height / 2;
    const dx = (x - xc) / xc;
    const dy = (y - yc) / yc;

    // 최대 5~6도 묵직한 3D Tilt + 공중부유(-4px) + scale3d(1.01) (디자인 시스템 4.5 규격 준수)
    const tiltX = (dy * -5).toFixed(2);
    const tiltY = (dx * 5).toFixed(2);

    setTiltStyle({
      transform: `perspective(1000px) rotateX(${tiltX}deg) rotateY(${tiltY}deg) translateY(-4px) scale3d(1.01, 1.01, 1.01)`
    });
  };

  const handleMouseLeave = () => {
    setTiltStyle({
      transform: 'perspective(1000px) rotateX(0deg) rotateY(0deg) translateY(0px) scale3d(1, 1, 1)'
    });
  };

  return (
    <a
      href={article.url}
      target="_blank"
      rel="noopener noreferrer"
      className={`signal-article-card premium-3d-card haptic-trigger ${article.isDmPick ? 'dm-featured-card' : ''}${compact ? ' compact' : ''}`}
      ref={cardRef}
      onMouseMove={compact ? undefined : handleMouseMove}
      onMouseLeave={compact ? undefined : handleMouseLeave}
      style={compact ? undefined : tiltStyle}
      data-hover-text="VIEW"
    >
      {!compact && image && (
        <div className="signal-article-image">
          <img src={image} alt={article.title} loading="lazy" />
        </div>
      )}
      <div className="signal-article-body">
        <div className="signal-article-meta-row">
          {article.isDmPick && (
            <span className="dm-pick-badge">
              <Icon name="star" /> DM Pick
            </span>
          )}
          {article.category && <span className="signal-article-category" style={getCategoryStyles(article.category)}>{article.category}</span>}

          <div className="signal-article-meta-info">
            {article.weightedScore && (
              <span className="signal-article-score">
                <span className="signal-article-star"><Icon name="star" /></span> {Number(article.weightedScore).toFixed(1)} {article.tier === 1 && <Icon name="star" className="signal-tier1" label="Tier 1" />}
              </span>
            )}
            {article.weightedScore && article.source && <span className="signal-article-div">|</span>}
            {article.source && <span className="article-source-name">{article.source}</span>}
          </div>
        </div>
        <h3>{article.title}</h3>
        {summary && <p className="signal-article-summary">{summary}</p>}
        {comment && <div className="signal-insight"><Icon name="insight" /> {comment}</div>}
        <span className="signal-link">{t('relearn.signalCard.readSource')} <Icon name="arrowRight" /></span>
      </div>
    </a>
  );
};

export default SignalArticleCard;
