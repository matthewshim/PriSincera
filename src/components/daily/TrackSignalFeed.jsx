/**
 * TrackSignalFeed — 수준별 테크 트랙 시그널 피드 (Data Contract v2 §1.2)
 *
 * C3: 트랙 탭(주니어/시니어) + 관심 도메인 필터 칩
 * C4: 카드별 action_challenge → [오빗 추가] (Click-to-Orbit, POST /api/pacenote/add-orbit)
 *
 * 스타일: PriSincera Design System v5.0 정합 (TrackSignalFeed.css, Celestial/Cyan 토큰).
 */
import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useTranslation } from '../../contexts/LanguageContext';
import { trackRelearn } from '../relearn/funnel';
import { readPref, writePref, PREF_TRACK } from '../relearn/prefs';
import LoginHint from '../relearn/LoginHint';
import './TrackSignalFeed.css';
import Icon from '../common/Icon';

const TRACKS = [
  { key: 'junior', icon: 'star' },
  { key: 'senior', icon: 'compass' },
];

const DOMAINS = [
  { key: 'all' },
  { key: 'ai_llm', label: 'AI/LLM' },
  { key: 'system_design', label: 'System Design' },
  { key: 'devops', label: 'DevOps' },
  { key: 'tech_lead', label: 'Tech Lead' },
];
const DOMAIN_LABEL = Object.fromEntries(DOMAINS.map(d => [d.key, d.label]));

// affinity(옵션): 셸(ReLearn)이 1회 페치한 domainAffinity 주입용 — 제공 시 자체 profile 페치 생략
// onOrbitAdded(옵션): 궤도 추가 성공 시 콜백 — ReLearn 퍼널 계측용(/daily에선 미전달)
export default function TrackSignalFeed({ date, affinity: externalAffinity, onOrbitAdded, compact }) {
  const { user, token, loginWithGoogle } = useAuth();
  const { t } = useTranslation();
  const [track, setTrackState] = useState(() => readPref(PREF_TRACK, TRACKS.map(tk => tk.key), 'junior')); // 수준 선택 기억
  const setTrack = (k) => { setTrackState(k); writePref(PREF_TRACK, k); };
  const [hintCardId, setHintCardId] = useState(null); // 비로그인 담기 시도 → 카드 안 인라인 안내
  const [feed, setFeed] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeDomain, setActiveDomain] = useState('all');
  const [orbitState, setOrbitState] = useState({}); // cardId -> 'adding'|'error' (전송 중 상태)
  const [addedBaseIds, setAddedBaseIds] = useState(new Set()); // 이미 추가된 orbit base id (orbit-<ac.id>)
  const [affinity, setAffinity] = useState(null); // 성장 루프 Phase 3: 유저 도메인 선호(개인화 렌즈)

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setActiveDomain('all');
    fetch(`/api/daily/${date}/track/${track}`)
      .then(r => {
        if (r.ok) return r.json();
        return Promise.reject(new Error(r.status === 404 ? t('relearn.track.noFeed') : t('relearn.status.fetchFail', { status: r.status })));
      })
      .then(d => { if (!cancelled) setFeed(d); })
      .catch(e => { if (!cancelled) { setError(e.message); setFeed(null); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [date, track]);

  // 로그인 시 이번 주에 이미 추가된 궤도 base id 조회 (read-only — '이미 추가됨' 표시용)
  useEffect(() => {
    if (!user) { setAddedBaseIds(new Set()); return; }
    let cancelled = false;
    const doFetch = (tok) => fetch('/api/pacenote/orbit-ids', { headers: { Authorization: `Bearer ${tok}` } });
    (async () => {
      try {
        let res = await doFetch(token);
        if (res.status === 401) { const fresh = await user.getIdToken(true); res = await doFetch(fresh); }
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setAddedBaseIds(new Set(data.orbitBaseIds || []));
      } catch { /* 무시 */ }
    })();
    return () => { cancelled = true; };
  }, [user, token]);

  // 성장 루프 Phase 3: 유저 도메인 선호(affinity) 조회 → 개인화 렌즈(재정렬·하이라이트)
  useEffect(() => {
    if (externalAffinity !== undefined) { setAffinity(externalAffinity); return; }
    if (!user) { setAffinity(null); return; }
    let cancelled = false;
    const doFetch = (tok) => fetch('/api/pacenote/profile', { headers: { Authorization: `Bearer ${tok}` } });
    (async () => {
      try {
        let res = await doFetch(token);
        if (res.status === 401) { const fresh = await user.getIdToken(true); res = await doFetch(fresh); }
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setAffinity(data.domainAffinity || {});
      } catch { /* 무시 — 비로그인/오류 시 글로벌 정렬 */ }
    })();
    return () => { cancelled = true; };
  }, [user, token, externalAffinity]);

  const addOrbit = useCallback(async (card) => {
    if (!user) {
      setHintCardId(h => (h === card.id ? null : card.id)); // 다시 누르면 닫힘
      return;
    }
    const baseId = card.action_challenge?.id ? `orbit-${card.action_challenge.id}` : null;
    setOrbitState(s => ({ ...s, [card.id]: 'adding' }));
    const doFetch = (tok) => fetch('/api/pacenote/add-orbit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
      // 각 action 항목을 도메인 카테고리의 개별 궤도로 등록
      body: JSON.stringify({ action_challenge: card.action_challenge, domain: card.domain }),
    });
    try {
      let res = await doFetch(token);
      if (res.status === 401 && user) {
        const fresh = await user.getIdToken(true);
        res = await doFetch(fresh);
      }
      if (res.ok || res.status === 409) {
        // 성공/이미추가(409) → 영구 '추가됨' 표시
        if (baseId) setAddedBaseIds(prev => new Set(prev).add(baseId));
        setOrbitState(s => { const n = { ...s }; delete n[card.id]; return n; });
        if (res.ok) onOrbitAdded?.(card.domain);
      } else {
        setOrbitState(s => ({ ...s, [card.id]: 'error' }));
      }
    } catch (e) {
      console.error('[TrackSignalFeed] add-orbit 실패:', e);
      setOrbitState(s => ({ ...s, [card.id]: 'error' }));
    }
  }, [user, token, onOrbitAdded]);

  // ── Phase 3 개인화 렌즈 ── (affinity 키는 card.domain과 동일: ai_llm/system_design/devops/tech_lead)
  const domainScore = (d) => (affinity && affinity[d]) || 0;
  const myDomains = new Set(
    affinity ? DOMAINS.map(d => d.key).filter(k => k !== 'all' && domainScore(k) > 0) : []
  );
  // '전체' 보기에서만 내 궤도 도메인을 상단으로 재정렬 (특정 도메인 필터 시엔 그대로)
  let cards = (feed?.cards || []).filter(c => activeDomain === 'all' || c.domain === activeDomain);
  if (activeDomain === 'all' && myDomains.size > 0) {
    cards = [...cards].sort((a, b) => domainScore(b.domain) - domainScore(a.domain));
  }
  // 오늘 피드에 존재하면서 내 선호가 가장 높은 도메인 (배너용)
  const topDomain = (() => {
    if (!myDomains.size || !feed) return null;
    const cand = (feed.domains || []).filter(d => myDomains.has(d));
    if (!cand.length) return null;
    return cand.sort((a, b) => domainScore(b) - domainScore(a))[0];
  })();

  return (
    <div className="daily-section fade-in">
      <div className="daily-section-header">
        <span className="daily-section-icon"><Icon name="satellite" /></span>
        <h2 className="daily-section-title">Tech Track Signal</h2>
      </div>

      <div className="track-controls">
        {/* 트랙 토글 (C3) */}
        <div className="track-toggle">
          {TRACKS.map(tk => (
            <button
              key={tk.key}
              type="button"
              aria-pressed={track === tk.key}
              className={`track-toggle-btn haptic-trigger ${track === tk.key ? 'active' : ''}`}
              onClick={() => setTrack(tk.key)}
            >
              <span className="track-toggle-icon"><Icon name={tk.icon} /></span>{t(`relearn.track.${tk.key}`)}
            </button>
          ))}
        </div>

        {/* 관심 도메인 필터 칩 (C3) */}
        {!loading && !error && feed && (
          <div className="track-chips">
            {DOMAINS.filter(d => d.key === 'all' || (feed.domains || []).includes(d.key)).map(d => (
              <button
                key={d.key}
                className={`track-chip haptic-trigger ${activeDomain === d.key ? 'active' : ''}`}
                onClick={() => setActiveDomain(d.key)}
              >
                {d.key === 'all' ? t('relearn.track.domainAll') : DOMAIN_LABEL[d.key]}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 상태 */}
      {loading && <div className="track-status">{t('relearn.track.loading')}</div>}
      {!loading && error && <div className="track-status">{error}</div>}

      {/* 🧭 실행→배움 연결 배너 (Phase 3): 내 궤도와 연결된 오늘의 도메인 */}
      {!loading && !error && topDomain && activeDomain === 'all' && (
        <button className="track-loop-banner haptic-trigger" onClick={() => setActiveDomain(topDomain)}>
          <span className="track-loop-banner-icon"><Icon name="compass" /></span>
          <span className="track-loop-banner-text">
            {t('relearn.track.loopBannerText')} · <strong>{DOMAIN_LABEL[topDomain] || topDomain}</strong>
          </span>
          <span className="track-loop-banner-cta">{t('relearn.track.loopBannerCta')} <Icon name="arrowRight" /></span>
        </button>
      )}

      {/* 카드 목록 (C3) — compact(ReLearn 배움)에서는 상위 4개(2×2 그리드) + 전체 보기 링크 */}
      <div className={`track-cards${compact ? ' compact' : ''}`}>
      {!loading && !error && (compact ? cards.slice(0, 4) : cards).map(card => {
        const baseId = card.action_challenge?.id ? `orbit-${card.action_challenge.id}` : null;
        const isAdded = !!(baseId && addedBaseIds.has(baseId));
        const st = isAdded ? 'added' : orbitState[card.id];
        return (
          <div key={card.id} className="track-card">
            <div className="track-card-meta">
              <span className="track-card-domain">{DOMAIN_LABEL[card.domain] || card.domain}</span>
              {myDomains.has(card.domain) && <span className="track-card-mine"><Icon name="compass" /> {t('relearn.track.mine')}</span>}
              {(card.tags || []).slice(0, compact ? 2 : 5).map(tag => (
                <span key={tag} className="track-card-tag">#{tag}</span>
              ))}
            </div>

            <h3 className="track-card-title">{card.title}</h3>
            <p className="track-card-summary">{card.summary}</p>

            {/* 📚 학습 레이어 (개념 + 핵심 포인트) — compact에서는 접힘(Progressive Disclosure) */}
            {card.learning && (card.learning.concept || (card.learning.key_points || []).length > 0) && (
              compact ? (
                <details
                  className="track-learning rl-fold"
                  onToggle={(e) => e.currentTarget.open && trackRelearn('relearn_learn_expand', { block: 'track_learning' })}
                >
                  <summary className="rl-fold-summary"><Icon name="book" /> {t('relearn.track.learningFold')}</summary>
                  {card.learning.concept && <p className="track-learning-concept">{card.learning.concept}</p>}
                  {(card.learning.key_points || []).length > 0 && (
                    <ul className="track-learning-points">
                      {card.learning.key_points.map((p, i) => <li key={i}>{p}</li>)}
                    </ul>
                  )}
                </details>
              ) : (
                <div className="track-learning">
                  <div className="track-learning-label"><Icon name="book" /> {t('relearn.track.learningLabel')}</div>
                  {card.learning.concept && <p className="track-learning-concept">{card.learning.concept}</p>}
                  {(card.learning.key_points || []).length > 0 && (
                    <ul className="track-learning-points">
                      {card.learning.key_points.map((p, i) => <li key={i}>{p}</li>)}
                    </ul>
                  )}
                </div>
              )
            )}

            {/* 🎯 action_challenge (할 일 미리보기) — C4 */}
            {card.action_challenge && (
              <div className="track-challenge">
                <div className="track-challenge-title"><Icon name="target" /> {card.action_challenge.title}</div>
                {compact ? (
                  <details
                    className="rl-fold"
                    onToggle={(e) => e.currentTarget.open && trackRelearn('relearn_learn_expand', { block: 'track_tasks' })}
                  >
                    <summary className="rl-fold-summary">{t('relearn.track.tasksFold', { n: (card.action_challenge.tasks || []).length })}</summary>
                    <ol className="track-challenge-tasks">
                      {(card.action_challenge.tasks || []).map(tk => (
                        <li key={tk.seq}>{tk.text}</li>
                      ))}
                    </ol>
                  </details>
                ) : (
                  <ol className="track-challenge-tasks">
                    {(card.action_challenge.tasks || []).map(tk => (
                      <li key={tk.seq}>{tk.text}</li>
                    ))}
                  </ol>
                )}
              </div>
            )}

            {/* 🔗 참조: 실제 출처 원문 링크 (근거 있는 경우만) — 실행 전 확인 */}
            {card.sourceUrl && (
              <a className="track-source-link" href={card.sourceUrl} target="_blank" rel="noopener noreferrer">
                <Icon name="link" /> {t('relearn.track.sourceRead', { name: card.sourceName || t('relearn.track.sourceDefault') })}
              </a>
            )}

            {/* ＋ 실행: 일기장 궤도에 추가 (참조 확인 후 실행 — 맨 아래) */}
            {card.action_challenge && (
              <button
                className={`track-orbit-btn haptic-trigger ${st || ''}`}
                onClick={() => addOrbit(card)}
                disabled={st === 'adding' || st === 'added'}
              >
                <Icon name={st === 'added' ? 'check' : 'plus'} /> {st === 'added' ? t('relearn.orbitBtn.added') : st === 'adding' ? t('relearn.orbitBtn.adding') : st === 'error' ? t('relearn.orbitBtn.error') : t('relearn.orbitBtn.add')}
              </button>
            )}
            {!user && hintCardId === card.id && (
              <LoginHint onLogin={() => { trackRelearn('relearn_login_cta', { source: 'track_hint' }); loginWithGoogle(); }} />
            )}
          </div>
        );
      })}
      </div>

      {!loading && !error && cards.length === 0 && (
        <div className="track-status">{t('relearn.track.emptyDomain')}</div>
      )}

      {compact && !loading && !error && cards.length > 4 && (
        <Link
          className="rl-more-link"
          to={`/relearn/daily/${date}`}
          onClick={() => trackRelearn('relearn_learn_more', { channel: 'track' })}
        >
          {t('relearn.track.viewAll')} <Icon name="arrowRight" />
        </Link>
      )}
    </div>
  );
}
