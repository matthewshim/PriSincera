/**
 * OrbitSection — Today's Run ① Run 단계: 오늘 할 일 체크리스트 + 직접 추가 + Suggested
 *
 * 개편 4단계(추진계획서 v1.7.1 §Today's Run 패널): 일기장 탭이 사라지고 세 단계가 한 패널에 동시에 보인다.
 * 이 컴포넌트는 ①의 본문만 그린다(단계 머리는 TodayLoop). 데이터·뮤테이션은 usePaceNoteData를 셸에서 받는다.
 *   · 완료 체크는 green(§9-18 green = 완료), 진행 막대는 cyan
 *   · 분류 라벨은 무채색 — 서버가 주는 분류 색(task.color)은 지면 색 배정 밖이라 쓰지 않는다
 *   · Suggested(AI 추천)는 접어 두고, 펼치면 2개 + 나머지는 "더 보기"
 * 내부 이름(orbit·currentPace)은 코드·API에 그대로 둔다(D2 — 사용자 노출 문구만 바꾼다).
 *
 * props:
 *   current   — usePaceNoteData().data.current ({ currentPace, recommendedPace, ... })
 *   onToggle · onAccept · onAdd(title) · onExclude · onRestore — Promise 반환
 *   affinity  — profile.domainAffinity (nullable — 추천 사유 라벨용)
 *   emptyText — 빈 상태 문장(데스크톱 "왼쪽 픽" / 모바일 "위 픽")
 */
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from '../../contexts/LanguageContext';
import { ADD_MAX } from './picks';
import './ReLearnSections.css';
import Icon from '../common/Icon';

const REC_VISIBLE = 2;

// 성장 루프 affinity 키 정규화 — pacenote-api recordSignal 과 동일 규칙
const affKey = (c) => String(c || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
const tt = (v) => (typeof v === 'object' && v ? (v.ko || v.en || v.ja || '') : v);

export default function OrbitSection({ current, onToggle, onAccept, onAdd, onExclude, onRestore, affinity = null, emptyText }) {
  const { t } = useTranslation();
  const [busyId, setBusyId] = useState(null);
  const [newTitle, setNewTitle] = useState('');
  const [adding, setAdding] = useState(false);
  const [recsAll, setRecsAll] = useState(false);

  const handleAdd = async (e) => {
    e?.preventDefault();
    const title = newTitle.trim();
    if (!title || !onAdd || adding) return;
    setAdding(true);
    try {
      await onAdd(title);
      setNewTitle('');
    } catch (err) { console.error('[OrbitSection] add 실패:', err); }
    finally { setAdding(false); }
  };

  // 뺀(excluded) 항목은 목록·진행률에서 숨기되 데이터는 보존 — 하단 접기에서 복원
  const allPace = current?.currentPace || [];
  const pace = allPace.filter(x => !x.excluded);
  const excludedPace = allPace.filter(x => x.excluded);
  const recs = current?.recommendedPace || [];

  // ── 추천 검색 모달 (PaceNote 옴니 검색 승계): 추천 풀 검색 + 직접 추가 결합 ──
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [focusIdx, setFocusIdx] = useState(0);
  const filteredRecs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return recs;
    return recs.filter(r => String(tt(r.title) || '').toLowerCase().includes(q) || (r.category || '').toLowerCase().includes(q));
  }, [recs, query]);
  const navigable = useMemo(() => {
    const items = [];
    if (query.trim()) items.push({ id: '__custom__', title: query.trim(), isCustom: true });
    filteredRecs.forEach(r => items.push(r));
    return items;
  }, [query, filteredRecs]);
  useEffect(() => { setFocusIdx(0); }, [navigable.length]);
  const closeSearch = () => { setSearchOpen(false); setQuery(''); };
  const pickItem = async (item) => {
    if (!item) return;
    if (item.isCustom) { if (onAdd) await onAdd(item.title); }
    else if (onAccept) await onAccept(item.id);
    closeSearch();
  };
  const onSearchKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setFocusIdx(p => (navigable.length ? (p + 1) % navigable.length : 0)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setFocusIdx(p => (navigable.length ? (p - 1 + navigable.length) % navigable.length : 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); pickItem(navigable[focusIdx]); }
    else if (e.key === 'Escape') { closeSearch(); }
  };

  const done = pace.filter(x => x.completed).length;
  const total = pace.length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  const run = async (id, fn) => {
    if (busyId || !fn) return;
    setBusyId(id);
    try { await fn(id); } catch (e) { console.error('[OrbitSection]', e); }
    finally { setBusyId(null); }
  };

  const hasAffinity = affinity && Object.keys(affinity).length > 0;
  const shownRecs = recsAll ? recs : recs.slice(0, REC_VISIBLE);

  return (
    <div className="rl-run">
      {total > 0 && (
        <div className="rl-pbar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={t('relearn.app.loop.progress', { done, total })}>
          <i style={{ width: `${pct}%` }} />
        </div>
      )}
      <ul className="rl-tl">
        {pace.map(task => (
          <li key={task.id} className={`rl-ti${task.completed ? ' done' : ''}`}>
            <button
              type="button"
              className={`rl-ck${task.completed ? ' on' : ''} haptic-trigger`}
              onClick={() => run(task.id, onToggle)}
              disabled={busyId === task.id}
              aria-pressed={!!task.completed}
              aria-label={task.completed ? t('relearn.app.loop.undone') : t('relearn.app.loop.done')}
            >
              {task.completed ? <Icon name="check" /> : null}
            </button>
            <span className="rl-tt">
              {tt(task.title)}
              {task.category && <span className="rl-tc">{task.category}</span>}
            </span>
            {!task.completed && onExclude ? (
              <button type="button" className="rl-del haptic-trigger" onClick={() => onExclude(task.id)}
                title={t('relearn.app.loop.remove')} aria-label={t('relearn.app.loop.remove')}>
                <Icon name="close" />
              </button>
            ) : <span />}
          </li>
        ))}
      </ul>
      {total === 0 && <p className="rl-empty">{emptyText}</p>}

      {onAdd && (
        <form className="rl-addr" onSubmit={handleAdd}>
          <input
            className="rl-addr-in"
            value={newTitle}
            onChange={e => setNewTitle(e.target.value.slice(0, ADD_MAX))}
            placeholder={t('relearn.app.loop.custom')}
            aria-label={t('relearn.app.loop.custom')}
            maxLength={ADD_MAX}
            autoComplete="off"
          />
          <button type="submit" className="rl-abtn haptic-trigger" disabled={adding || !newTitle.trim()}>
            <Icon name="plus" /> {t('relearn.app.loop.addBtn')}
          </button>
          {recs.length > 0 && (
            <button type="button" className="rl-abtn is-icon haptic-trigger" onClick={() => setSearchOpen(true)}
              title={t('relearn.app.loop.search')} aria-label={t('relearn.app.loop.search')}>
              <Icon name="search" />
            </button>
          )}
        </form>
      )}

      {recs.length > 0 && (
        <details className="rl-fold rl-recs">
          <summary className="rl-fold-summary">{t('relearn.app.loop.recs', { n: recs.length })}</summary>
          {shownRecs.map(item => {
            const reason = hasAffinity ? (affinity[affKey(item.category)] > 0 ? 'strong' : 'stretch') : null;
            return (
              <div key={item.id} className="rl-rec">
                {reason && <small className="rl-rec-why">{reason === 'strong' ? t('relearn.orbit.reasonStrong') : t('relearn.orbit.reasonStretch')}</small>}
                <span className="rl-rec-t">{tt(item.title)}</span>
                <button type="button" className="rl-iadd haptic-trigger" onClick={() => run(item.id, onAccept)}
                  disabled={busyId === item.id} aria-label={t('relearn.app.loop.addBtn')}>
                  <Icon name="plus" />
                </button>
              </div>
            );
          })}
          {!recsAll && recs.length > REC_VISIBLE && (
            <button type="button" className="rl-textbtn haptic-trigger" onClick={() => setRecsAll(true)}>
              {t('relearn.app.loop.recsMore', { n: recs.length - REC_VISIBLE })}
            </button>
          )}
        </details>
      )}

      {excludedPace.length > 0 && (
        <details className="rl-fold rl-excluded-fold">
          <summary className="rl-fold-summary">{t('relearn.app.loop.excludedFold', { n: excludedPace.length })}</summary>
          <div className="rl-excluded-list">
            {excludedPace.map(task => (
              <div key={task.id} className="rl-excluded-item">
                <span className="rl-excluded-t">{tt(task.title)}</span>
                {onRestore && (
                  <button type="button" className="rl-textbtn haptic-trigger" onClick={() => onRestore(task.id)}>
                    <Icon name="cycle" /> {t('relearn.orbit.restore')}
                  </button>
                )}
              </div>
            ))}
          </div>
        </details>
      )}

      {searchOpen && (
        <div className="rl-osearch-backdrop" onClick={closeSearch}>
          <div className="rl-osearch-modal" role="dialog" aria-label={t('relearn.app.loop.searchAria')} onClick={e => e.stopPropagation()}>
            <div className="rl-osearch-inputrow">
              <span className="rl-osearch-ic"><Icon name="search" /></span>
              <input
                className="rl-osearch-input"
                autoFocus
                value={query}
                onChange={e => { setQuery(e.target.value.slice(0, ADD_MAX)); }}
                onKeyDown={onSearchKey}
                placeholder={t('relearn.app.loop.searchPlaceholder')}
                aria-label={t('relearn.app.loop.searchAria')}
              />
            </div>
            <div className="rl-osearch-list">
              {navigable.map((item, i) => (
                <button
                  type="button"
                  key={item.id}
                  className={`rl-osearch-item ${i === focusIdx ? 'focus' : ''}`}
                  onMouseEnter={() => setFocusIdx(i)}
                  onClick={() => pickItem(item)}
                >
                  {item.isCustom
                    ? <><span className="rl-osearch-tag custom">{t('relearn.app.loop.searchNewTag')}</span><span className="rl-osearch-t">{t('relearn.orbit.searchAddCustom', { title: item.title })}</span></>
                    : <><span className="rl-osearch-tag">{item.category || t('relearn.orbit.searchRecTag')}</span><span className="rl-osearch-t">{tt(item.title)}</span></>}
                </button>
              ))}
              {navigable.length === 0 && <div className="rl-osearch-empty">{t('relearn.app.loop.searchEmpty')}</div>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
