/**
 * OrbitSection — 다이어리 4판 쓰는 면의 할 일(WL:XnnsfVhm5demZxzhlzXM, 인계 v4b 3-4·4-5·5·7장)
 *
 * 이름표 없음("Run"·"1/3"·진행 막대 제거). 줄마다 체크 칸(role=checkbox) · 제목(2줄까지) · ··· 메뉴("빼기").
 *   · 체크는 칸을 채우지 않고 cyan 획, 취소선도 cyan(§9-18 개정 — cyan = 내가 그은 것)
 *   · 7개를 넘고 끝낸 것이 1개 이상이면 끝낸 것을 "끝낸 n개 ⌄" 한 줄로 접는다(4-5)
 *   · 새로 담긴 줄은 0.8초 옅은 바탕을 깔았다 걷는다(5장 ③). 움직임 줄이기면 CSS가 끈다
 *   · 직접 적기·추천 할 일·뺀 할 일 되살리기는 지금 기능 그대로 아래에 둔다
 * 내부 이름(orbit·currentPace)은 코드·API에 그대로 둔다.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from '../../contexts/LanguageContext';
import { ADD_MAX } from './picks';
import Icon from '../common/Icon';
import './ReLearnSections.css';

const FOLD_OVER = 7;
const tt = (v) => (typeof v === 'object' && v ? (v.ko || v.en || v.ja || '') : v);
// 성장 루프 affinity 키 정규화 — pacenote-api recordSignal 과 동일 규칙
const affKey = (c) => String(c || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

/** 체크 획(손으로 그은 모양) — 소개 견본과 같은 path */
const Tick = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 13 L9.5 18 L21 3" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

function RowMenu({ onRemove }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); ref.current?.querySelector('button')?.focus(); } };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey); };
  }, [open]);
  return (
    <span className="dy-rowmenu" ref={ref}>
      <button type="button" className="dy-dots haptic-trigger" aria-haspopup="menu" aria-expanded={open}
        aria-label={t('relearn.dy.taskMenu')} onClick={() => setOpen((o) => !o)}>···</button>
      {open && (
        <span className="dy-menu is-row" role="menu">
          <button type="button" role="menuitem" className="haptic-trigger" autoFocus onClick={() => { setOpen(false); onRemove(); }}>
            {t('relearn.dy.remove')}
          </button>
        </span>
      )}
    </span>
  );
}

export default function OrbitSection({ current, onToggle, onAccept, onAdd, onExclude, onRestore, affinity = null }) {
  const { t } = useTranslation();
  const [busyId, setBusyId] = useState(null);
  const [newTitle, setNewTitle] = useState('');
  const [adding, setAdding] = useState(false);
  const [foldOpen, setFoldOpen] = useState(false);

  const allPace = current?.currentPace || [];
  const pace = allPace.filter((x) => !x.excluded);
  const excludedPace = allPace.filter((x) => x.excluded);
  const recs = current?.recommendedPace || [];

  // ── 추천 검색 모달(PaceNote 옴니 검색 승계): 추천 풀 검색 + 직접 추가 결합. 3판 그대로 옮김(origin/main OrbitSection 54~82행) ──
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [focusIdx, setFocusIdx] = useState(0);
  const filteredRecs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return recs;
    return recs.filter((r) => String(tt(r.title) || '').toLowerCase().includes(q) || (r.category || '').toLowerCase().includes(q));
  }, [recs, query]);
  const navigable = useMemo(() => {
    const items = [];
    if (query.trim()) items.push({ id: '__custom__', title: query.trim(), isCustom: true });
    filteredRecs.forEach((r) => items.push(r));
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
    if (e.key === 'ArrowDown') { e.preventDefault(); setFocusIdx((p) => (navigable.length ? (p + 1) % navigable.length : 0)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setFocusIdx((p) => (navigable.length ? (p - 1 + navigable.length) % navigable.length : 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); pickItem(navigable[focusIdx]); }
    else if (e.key === 'Escape') { closeSearch(); }
  };

  // 새로 담긴 줄 강조 — 처음 그릴 때 있던 줄은 빼고, 그 뒤에 생긴 id만 0.8초
  const seen = useRef(null);
  const [fresh, setFresh] = useState(() => new Set());
  const ids = useMemo(() => pace.map((x) => x.id), [pace]);
  useEffect(() => {
    if (seen.current === null) { seen.current = new Set(ids); return undefined; }
    const added = ids.filter((id) => !seen.current.has(id));
    ids.forEach((id) => seen.current.add(id));
    if (!added.length) return undefined;
    setFresh(new Set(added));
    const timer = setTimeout(() => setFresh(new Set()), 800);
    return () => clearTimeout(timer);
  }, [ids]);

  const run = async (id, fn) => {
    if (busyId || !fn) return;
    setBusyId(id);
    try { await fn(id); } catch (e) { console.error('[OrbitSection]', e); }
    finally { setBusyId(null); }
  };
  const handleAdd = async (e) => {
    e?.preventDefault();
    const title = newTitle.trim();
    if (!title || !onAdd || adding) return;
    setAdding(true);
    try { await onAdd(title); setNewTitle(''); } catch (err) { console.error('[OrbitSection] add 실패:', err); }
    finally { setAdding(false); }
  };

  const doneList = pace.filter((x) => x.completed);
  const fold = pace.length > FOLD_OVER && doneList.length > 0;
  const open = fold ? pace.filter((x) => !x.completed) : pace;

  const row = (task) => (
    <li key={task.id} className={`dy-task${task.completed ? ' done' : ''}${fresh.has(task.id) ? ' is-new' : ''}`}>
      <span
        role="checkbox" tabIndex={0} aria-checked={!!task.completed} aria-disabled={busyId === task.id || undefined}
        className="dy-box haptic-trigger" aria-labelledby={`dy-tt-${task.id}`}
        onClick={() => run(task.id, onToggle)}
        onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); run(task.id, onToggle); } }}
      >{task.completed ? <Tick /> : null}</span>
      <span className="dy-tt" id={`dy-tt-${task.id}`}>{tt(task.title)}</span>
      {onExclude ? <RowMenu onRemove={() => onExclude(task.id)} /> : <span />}
    </li>
  );

  const hasAffinity = affinity && Object.keys(affinity).length > 0;

  return (
    <div className="dy-todo">
      {pace.length > 0 && (
        <ul className="dy-tasks" aria-label={t('relearn.dy.todoAria')}>
          {open.map(row)}
        </ul>
      )}
      {fold && (
        <>
          <button type="button" className="dy-fold haptic-trigger" aria-expanded={foldOpen} aria-controls="dy-done-list"
            onClick={() => setFoldOpen((o) => !o)}>
            {t('relearn.dy.doneFold', { n: doneList.length })}
            <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
          </button>
          {foldOpen && <ul className="dy-tasks" id="dy-done-list">{doneList.map(row)}</ul>}
        </>
      )}

      {onAdd && (
        <form className="dy-addr" onSubmit={handleAdd}>
          <input
            className="dy-addr-in" value={newTitle} maxLength={ADD_MAX} autoComplete="off"
            onChange={(e) => setNewTitle(e.target.value.slice(0, ADD_MAX))}
            placeholder={t('relearn.app.loop.custom')} aria-label={t('relearn.app.loop.custom')}
          />
          {newTitle.trim() && (
            <button type="submit" className="dy-textbtn haptic-trigger" disabled={adding}>{t('relearn.app.loop.addBtn')}</button>
          )}
          {recs.length > 0 && (
            <button type="button" className="rl-abtn is-icon haptic-trigger" onClick={() => setSearchOpen(true)}
              title={t('relearn.app.loop.search')} aria-label={t('relearn.app.loop.search')}>
              <Icon name="search" />
            </button>
          )}
        </form>
      )}

      {recs.length > 0 && (
        <details className="dy-sub">
          <summary className="dy-textbtn">{t('relearn.app.loop.recs', { n: recs.length })}</summary>
          <ul className="dy-recs">
            {recs.map((item) => {
              const reason = hasAffinity ? (affinity[affKey(item.category)] > 0 ? 'strong' : 'stretch') : null;
              return (
                <li key={item.id}>
                  <span>
                    {reason && <small>{reason === 'strong' ? t('relearn.orbit.reasonStrong') : t('relearn.orbit.reasonStretch')}</small>}
                    {tt(item.title)}
                  </span>
                  <button type="button" className="rl-add haptic-trigger" onClick={() => run(item.id, onAccept)} disabled={busyId === item.id}
                    aria-label={t('relearn.dy.addAria', { title: tt(item.title) })}>{t('relearn.app.btn.add')}</button>
                </li>
              );
            })}
          </ul>
        </details>
      )}

      {excludedPace.length > 0 && (
        <details className="dy-sub">
          <summary className="dy-textbtn">{t('relearn.app.loop.excludedFold', { n: excludedPace.length })}</summary>
          <ul className="dy-recs">
            {excludedPace.map((task) => (
              <li key={task.id}>
                <span>{tt(task.title)}</span>
                {onRestore && <button type="button" className="dy-textbtn haptic-trigger" onClick={() => onRestore(task.id)}>{t('relearn.orbit.restore')}</button>}
              </li>
            ))}
          </ul>
        </details>
      )}

      {searchOpen && (
        <div className="rl-osearch-backdrop" onClick={closeSearch}>
          <div className="rl-osearch-modal" role="dialog" aria-label={t('relearn.app.loop.searchAria')} onClick={(e) => e.stopPropagation()}>
            <div className="rl-osearch-inputrow">
              <span className="rl-osearch-ic"><Icon name="search" /></span>
              <input
                className="rl-osearch-input"
                autoFocus
                value={query}
                onChange={(e) => { setQuery(e.target.value.slice(0, ADD_MAX)); }}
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
