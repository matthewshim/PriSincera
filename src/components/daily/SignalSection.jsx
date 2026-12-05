/**
 * SignalSection — IT Tech Signal 섹션 (DM Pick 우선 + 스코어 정렬 그리드)
 *
 * ReLearn Phase B-0 추출: DailyDigest의 detailTab==='signal' 렌더 블록을
 * 동작·마크업 동일하게 컴포넌트화. /daily 와 /relearn(배움 채널)이 공용.
 */
import { useState } from 'react';
import { useTranslation } from '../../contexts/LanguageContext';
import SignalArticleCard from './SignalArticleCard';
import '../../pages/DailyDigest.css';
import Icon from '../common/Icon';

// limit(옵션): 처음에 보일 아티클 수 — 미지정 시 전체. 넘치는 기사는 "더 보기"로 펼친다(감추기만, 유실 없음).
// headerAction(옵션): 섹션 헤더 우측 액션(궤도 추가 버튼 등).
export default function SignalSection({ signal, limit, compact, headerAction }) {
  const { t } = useTranslation();
  const [showAll, setShowAll] = useState(false);
  if (!signal) return null;

  const sorted = [...(signal.articles || [])].sort((a, b) => {
    if (a.isDmPick && !b.isDmPick) return -1;
    if (!a.isDmPick && b.isDmPick) return 1;
    return b.weightedScore - a.weightedScore;
  });
  const shown = typeof limit === 'number' && !showAll ? sorted.slice(0, limit) : sorted;
  const rest = sorted.length - shown.length;

  return (
    <div className="daily-section fade-in">
      <div className="daily-section-header">
        <span className="daily-section-icon"><Icon name="news" /></span>
        <h2 className="daily-section-title">IT Tech Signal</h2>
        {headerAction && <div className="daily-section-action">{headerAction}</div>}
      </div>
      <div className="signal-articles-grid">
        {shown.map((article, idx) => (
          <SignalArticleCard key={idx} article={article} compact={compact} />
        ))}
      </div>
      {rest > 0 && (
        <button type="button" className="rl-expand-btn haptic-trigger" onClick={() => setShowAll(true)}>
          {t('relearn.signalCard.showMore', { n: rest })}
        </button>
      )}
    </div>
  );
}
