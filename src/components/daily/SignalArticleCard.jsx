/**
 * SignalArticleCard — Deep Dive · IT Signal 대표 카드 (개편 4단계, 추진계획서 v1.7.1 §앱 화면 E)
 *
 * 상위 3개(DM Pick)를 크게 보이고 에디터 코멘트를 노출한다. 내부 점수·Tier 별표는 앱에서 숨긴다(관리자 화면 전용).
 * 에디터 코멘트는 gold 4.5% 면 + 45% 좌측선(§9-18 gold = DM이 고른 것) — 구 보라 좌측선(.signal-insight) 폐지.
 * 카드 전체가 링크이던 구조를 풀었다: 원문 링크와 Add to Run이 한 카드 안에 나란히 있어야 하기 때문.
 *
 * 필드 정합(C1, 2026-12-05): 파이프라인 정본 필드는 summaryKr·editorComment. 예전 이름(insight)은 폴백으로만.
 * 문자열이 아닌 값이 하나만 와도 카드가 죽지 않게 렌더 전에 문자열만 통과시킨다.
 */
import { useTranslation } from '../../contexts/LanguageContext';
import { catLabel, signalSummary } from '../relearn/picks';
import Icon from '../common/Icon';

const str = (v) => (typeof v === 'string' && v.trim() ? v : null);

export default function SignalArticleCard({ article, action }) {
  const { t } = useTranslation();
  const comment = str(article.editorComment) || str(article.insight);
  const summary = signalSummary(article);
  return (
    <article className="rl-tcard rl-sfeat">
      <div className="rl-meta">
        {article.isDmPick && <span className="rl-badge is-dm"><Icon name="star" /> DM Pick</span>}
        <span>{[catLabel(article.category), str(article.source)].filter(Boolean).join(' · ')}</span>
      </div>
      <h3 className="rl-ct">
        <a href={article.url} target="_blank" rel="noopener noreferrer">{article.title}</a>
      </h3>
      {summary && <p className="rl-cs is-muted">{summary}</p>}
      {comment && (
        <div className="rl-ec">
          <small>{t('relearn.app.signal.editor')}</small>
          {comment}
        </div>
      )}
      <div className="rl-cf">
        <a className="rl-src" href={article.url} target="_blank" rel="noopener noreferrer">
          {t('relearn.app.signal.source')} <Icon name="external" />
        </a>
        {action}
      </div>
    </article>
  );
}
