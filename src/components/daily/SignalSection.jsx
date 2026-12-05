/**
 * SignalSection — Deep Dive · IT Signal 탭 (개편 4단계, 추진계획서 v1.7.1 §앱 화면 E)
 *
 * 대표 3개(DM Pick, 에디터 코멘트 노출) + 나머지는 한 줄 행(카테고리 · 제목 · 한국어 요약 · 출처).
 * 카테고리 필터(All + 그날 있는 카테고리). 처음 보이는 수는 limit(10) — 넘치면 "더 보기"(감추기만, 유실 없음).
 * 정렬은 picks.sortSignal 하나(DM 우선 → 점수 → publishedAt 최신 → 제목) — 메일 1위와 웹 1위가 같아야 한다.
 * 담기(오늘만): 행마다 아이콘 버튼, 대표 카드는 Add to Run. 할 일 제목은 "읽기: {기사 제목}".
 */
import { useState } from 'react';
import { useTranslation } from '../../contexts/LanguageContext';
import { sortSignal, catLabel, signalSummary } from '../relearn/picks';
import SignalArticleCard from './SignalArticleCard';
import AddButton from '../relearn/AddButton';

const FEATURED = 3;

export default function SignalSection({ signal, limit, isToday, user, itemState, onAdd, hintKey, onLogin }) {
  const { t } = useTranslation();
  const [showAll, setShowAll] = useState(false);
  const [cat, setCat] = useState('all');
  if (!signal) return null;

  const sorted = sortSignal(signal.articles);
  const top = typeof limit === 'number' && !showAll ? sorted.slice(0, limit) : sorted;
  const rest = sorted.length - top.length;
  const cats = [...new Set(top.map(a => a.category).filter(Boolean))];
  const list = top.filter(a => cat === 'all' || a.category === cat);
  const feat = cat === 'all' ? list.filter(a => a.isDmPick).slice(0, FEATURED) : [];
  const rows = list.filter(a => !feat.includes(a));
  const keyOf = (a) => `sig:${a.id || a.url}`;

  const action = (a, icon) => (isToday ? (
    <AddButton
      icon={icon}
      state={itemState(keyOf(a), a)}
      label={t('relearn.app.btn.add')}
      ariaLabel={t('relearn.app.signal.addAria', { title: a.title })}
      onClick={() => onAdd(keyOf(a), 'deep', a)}
      hint={!user && hintKey === keyOf(a)}
      onLogin={onLogin}
    />
  ) : null);

  return (
    <div className="rl-signal">
      <div className="rl-ctl">
        <div className="rl-chips" role="group" aria-label={t('relearn.app.signal.filterAria')}>
          {['all', ...cats].map(k => (
            <button key={k} type="button" aria-pressed={cat === k}
              className={`rl-chip haptic-trigger${cat === k ? ' on' : ''}`} onClick={() => setCat(k)}>
              {k === 'all' ? t('relearn.app.all') : catLabel(k)}
            </button>
          ))}
        </div>
        <span className="rl-ctl-note">{t('relearn.app.signal.count', { total: sorted.length, n: top.length })}</span>
      </div>

      {feat.length > 0 && (
        <div className="rl-feat">
          {feat.map(a => <SignalArticleCard key={keyOf(a)} article={a} action={action(a, false)} />)}
        </div>
      )}
      {rows.length > 0 && (
        <ul className="rl-rows">
          {rows.map(a => {
            const sum = signalSummary(a);
            return (
              <li key={keyOf(a)} className="rl-srow">
                <span className="rl-badge">{catLabel(a.category)}</span>
                <div className="rl-srow-b">
                  <a className="rl-srow-t" href={a.url} target="_blank" rel="noopener noreferrer">{a.title}</a>
                  <div className="rl-srow-s">{[sum, a.source].filter(Boolean).join(' · ')}</div>
                </div>
                {action(a, true) || <span />}
              </li>
            );
          })}
        </ul>
      )}
      {list.length === 0 && <p className="rl-status">{t('relearn.app.signal.empty')}</p>}
      {rest > 0 && (
        <button type="button" className="rl-expand-btn haptic-trigger" onClick={() => setShowAll(true)}>
          {t('relearn.signalCard.showMore', { n: rest })}
        </button>
      )}
    </div>
  );
}
