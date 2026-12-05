/**
 * TrackSignalFeed — Deep Dive · Tech Track 탭 (Data Contract v2 §1.2)
 *
 * 개편 4단계(추진계획서 v1.7.1 §앱 화면 D): 카드는 기본 접힘(제목·요약 2줄·태그 2개).
 * 학습 포인트와 실습 단계는 펼쳐서 본다. 버튼은 실제로 담기는 개수를 말한다("Add all 3").
 * 수준 토글은 작은 세그먼트(Junior–Mid · Senior–Lead) — 값은 셸(DailyView)이 소유하고 기억한다(rl.track).
 * 담기 상태·동작도 셸이 소유한다 — 오늘의 픽 띠의 트랙 카드와 같은 상태를 공유해야 하기 때문.
 * 색(§9-18): 선택·"내 관심" = cyan, 도메인 배지·태그 = 무채색, 보라 미사용.
 */
import { useState, useEffect } from 'react';
import { useTranslation } from '../../contexts/LanguageContext';
import { trackRelearn } from '../relearn/funnel';
import { TRACK_DOMAIN_LABEL } from '../relearn/picks';
import AddButton from '../relearn/AddButton';
import Icon from '../common/Icon';

const LEVELS = ['junior', 'senior'];
const DOMAINS = ['ai_llm', 'system_design', 'devops', 'tech_lead'];

export default function TrackSignalFeed({
  date, level, onLevel, prefetched, affinity, isToday, user,
  cardState, onAddCard, hintKey, onLogin, onCount,
}) {
  const { t } = useTranslation();
  const [feed, setFeed] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeDomain, setActiveDomain] = useState('all');

  useEffect(() => {
    let cancelled = false;
    setActiveDomain('all');
    // 셸이 이미 받은 같은 날짜·같은 수준의 피드는 다시 받지 않는다
    if (prefetched && prefetched.date === date && prefetched.level === level) {
      setFeed(prefetched.feed); setError(prefetched.feed ? null : t('relearn.app.track.noFeed')); setLoading(false);
      return () => { cancelled = true; };
    }
    setLoading(true); setError(null);
    fetch(`/api/daily/${date}/track/${level}`)
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(r.status === 404 ? t('relearn.app.track.noFeed') : t('relearn.status.fetchFail', { status: r.status })))))
      .then(d => { if (!cancelled) setFeed(d); })
      .catch(e => { if (!cancelled) { setError(e.message); setFeed(null); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [date, level, prefetched]);

  useEffect(() => { onCount?.(feed?.cards?.length || 0); }, [feed, onCount]);

  // 개인화 렌즈 — 관심 도메인(affinity > 0) 카드를 "전체"에서 위로, "내 관심" 배지
  const score = (d) => (affinity && affinity[d]) || 0;
  const mine = new Set(DOMAINS.filter(d => score(d) > 0));
  let cards = (feed?.cards || []).filter(c => activeDomain === 'all' || c.domain === activeDomain);
  if (activeDomain === 'all' && mine.size > 0) cards = [...cards].sort((a, b) => score(b.domain) - score(a.domain));
  const domains = DOMAINS.filter(d => (feed?.domains || []).includes(d) || (feed?.cards || []).some(c => c.domain === d));

  return (
    <div className="rl-track">
      <div className="rl-ctl">
        <div className="rl-mseg" role="group" aria-label={t('relearn.app.levelAria')}>
          {LEVELS.map(k => (
            <button key={k} type="button" aria-pressed={level === k} className="haptic-trigger" onClick={() => onLevel(k)}>
              {t(`relearn.app.level.${k}`)}
            </button>
          ))}
        </div>
        {!loading && !error && domains.length > 0 && (
          <div className="rl-chips" role="group" aria-label={t('relearn.app.track.domainAria')}>
            {['all', ...domains].map(d => (
              <button key={d} type="button" aria-pressed={activeDomain === d}
                className={`rl-chip haptic-trigger${activeDomain === d ? ' on' : ''}`} onClick={() => setActiveDomain(d)}>
                {d === 'all' ? t('relearn.app.all') : TRACK_DOMAIN_LABEL[d]}
              </button>
            ))}
          </div>
        )}
      </div>

      {loading && <p className="rl-status">{t('relearn.track.loading')}</p>}
      {!loading && error && <p className="rl-status">{error}</p>}

      <div className="rl-cards">
        {!loading && !error && cards.map(card => {
          const tasks = card.action_challenge?.tasks || [];
          const kp = card.learning?.key_points || [];
          return (
            <article key={card.id} className="rl-tcard">
              <div className="rl-meta">
                <span className="rl-badge">{TRACK_DOMAIN_LABEL[card.domain] || card.domain}</span>
                {(card.tags || []).slice(0, 2).map(tag => <span key={tag} className="rl-tag">#{tag}</span>)}
                {mine.has(card.domain) && <span className="rl-badge is-mine">{t('relearn.app.track.mine')}</span>}
              </div>
              <h3 className="rl-ct">{card.title}</h3>
              {card.summary && <p className="rl-cs">{card.summary}</p>}
              {card.learning && (card.learning.concept || kp.length > 0) && (
                <details className="rl-fold rl-card-fold"
                  onToggle={(e) => e.currentTarget.open && trackRelearn('relearn_learn_expand', { block: 'track_learning' })}>
                  <summary className="rl-fold-summary"><Icon name="book" /> {t('relearn.app.track.learnFold', { n: kp.length })}</summary>
                  <div className="rl-learn-box">
                    {card.learning.concept && <p>{card.learning.concept}</p>}
                    {kp.length > 0 && <ul>{kp.map((p, i) => <li key={i}>{p}</li>)}</ul>}
                  </div>
                </details>
              )}
              {tasks.length > 0 && (
                <details className="rl-fold rl-card-fold"
                  onToggle={(e) => e.currentTarget.open && trackRelearn('relearn_learn_expand', { block: 'track_tasks' })}>
                  <summary className="rl-fold-summary">{t('relearn.app.track.tasksFold', { n: tasks.length, title: card.action_challenge.title || '' })}</summary>
                  <ol className="rl-steps">{tasks.map(tk => <li key={tk.seq}>{tk.text}</li>)}</ol>
                </details>
              )}
              <div className="rl-cf">
                {card.sourceUrl ? (
                  <a className="rl-src" href={card.sourceUrl} target="_blank" rel="noopener noreferrer">
                    {t('relearn.track.sourceRead', { name: card.sourceName || t('relearn.track.sourceDefault') })} <Icon name="external" />
                  </a>
                ) : <span />}
                {isToday && tasks.length > 0 && (
                  <AddButton
                    state={cardState(card)}
                    label={t('relearn.app.btn.addAll', { n: tasks.length })}
                    onClick={() => onAddCard(card)}
                    hint={!user && hintKey === `track:${card.id}`}
                    onLogin={onLogin}
                  />
                )}
              </div>
            </article>
          );
        })}
      </div>

      {!loading && !error && feed && cards.length === 0 && <p className="rl-status">{t('relearn.track.emptyDomain')}</p>}
    </div>
  );
}
