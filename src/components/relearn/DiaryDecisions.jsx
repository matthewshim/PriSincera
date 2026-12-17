/**
 * DiaryDecisions — 다이어리 4판 2단계 쓰는 면의 결정 기록(WL:XnnsfVhm5demZxzhlzXM, 계획서 v1.3 4-6, 인계 v4b 2·4장)
 *
 * 쓰는 면 순서: 쪽지(다시 볼 날일 때만) → 할 일 → 오늘 기록 → 바닥 줄[+ 정한 것 적기 · 결정 모음 n]
 *   펼침: 정한 것 적기 칸(바닥 줄 바로 위) / 결정 모음(바닥 줄 바로 아래)
 * B-2 최소 범위(PD 12/16): 적기 · 쪽지 · 모음 · 지우기. 다시 볼 날은 칩 셋(1주·2주·1달)만.
 *
 * 열림(features.decisions)이 꺼져 있어도 기록이 있으면 결정 모음과 지우기는 보인다(처리방침 7항, ISO 12/16 ①).
 * 적기·쪽지 답은 열렸을 때만. 막는 것은 서버이고 여기 숨김은 보조다.
 * 위기 기록은 서버가 원문을 주지 않는다 — 쪽지·모음 자리에 정본 안내(crisisMsg)를 테두리 상자(role=note)로.
 * 위기 쪽지 "닫기"는 답을 만들지 않는다 — /dismiss 로 status 만 'shown'(answer 비움, PD 12/16).
 * GA 이벤트는 넣지 않는다(계획서 9장, ISO (나)).
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from '../../contexts/LanguageContext';
import { crisisMsg } from '../../data/waymarkCrisis.mjs';
import { REVISIT, REVISIT_PICK, TEXT_MAX, REASON_MAX, isDue, revisitDateOf, pickRange } from '../../data/diaryDecisions.mjs';

const CHIPS = [...REVISIT, REVISIT_PICK];   // 1주 · 2주 · 1달 · 날짜 고르기(B-3, handoff_v4b 4-3)

const API = '/api/pacenote/decisions';
const md = (iso) => { const [, m, d] = String(iso || '').split('-').map(Number); return m && d ? `${m}/${d}` : ''; };
const longDate = (iso, locale) => {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y) return '';
  try { return new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d, 12))); } catch { return md(iso); }
};

/** 결정 목록과 동작 — 로그인했을 때만. 401이면 토큰을 새로 받아 한 번 더 */
export function useDecisions({ user, token }) {
  const [state, setState] = useState({ items: [], today: null, loaded: false, error: false });
  const call = useCallback(async (method, path = '', body) => {
    const go = (tok) => fetch(API + path, {
      method, headers: { Authorization: `Bearer ${tok}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    let res = await go(token);
    if (res.status === 401 && user) res = await go(await user.getIdToken(true));
    const data = await res.json().catch(() => null);
    return { status: res.status, ok: res.ok, data };
  }, [user, token]);
  const refresh = useCallback(async () => {
    if (!user || !token) return;
    try {
      const r = await call('GET');
      if (r.ok) setState({ items: r.data.items || [], today: r.data.today, loaded: true, error: false });
      else setState((s) => ({ ...s, loaded: true, error: true }));
    } catch { setState((s) => ({ ...s, loaded: true, error: true })); }
  }, [call, user, token]);
  useEffect(() => { refresh(); }, [refresh]);
  return { ...state, call, refresh };
}

/** 쪽지 — 다시 볼 날이 온 기다리는 결정 하나(가장 이른 것). 열렸을 때만 */
export function DecisionSlip({ dec, onRevise, say }) {
  const { t, locale } = useTranslation();
  const [busy, setBusy] = useState(false);
  const due = dec.items.filter((x) => dec.today && isDue(x, dec.today)).sort((a, b) => a.revisitDate.localeCompare(b.revisitDate));
  const it = due[0];
  if (!it) return null;
  const act = async (path, body, msg) => {
    setBusy(true);
    try {
      const r = await dec.call('POST', `/${it.id}${path}`, body);
      if (r.ok) { if (msg) say(msg); await dec.refresh(); } else say(t('relearn.dec.errSave'));
    } catch { say(t('relearn.dec.errSave')); }
    setBusy(false);
  };
  if (it.crisis) {
    return (
      <div className="dy-crisis" role="note">
        <p>{crisisMsg(locale)}</p>
        <button type="button" className="dy-textbtn" disabled={busy}
          onClick={() => act('/dismiss', {}, '')}>{t('relearn.dec.crisisClose')}</button>
      </div>
    );
  }
  return (
    <section className="dy-slip" aria-label={t('relearn.dec.slipAria')}>
      <p className="dy-slip-h">{t('relearn.dec.slipHead', { date: longDate(it.createdDate, locale) })}</p>
      <p className="dy-slip-d">{it.text}</p>
      {it.reason && <p className="dy-slip-r">{t('relearn.dec.slipWhy', { reason: it.reason })}</p>}
      <p className="dy-slip-q">{t('relearn.dec.slipQ')}</p>
      <div className="dy-slip-a">
        <button type="button" className="dy-sbtn" disabled={busy} onClick={() => act('/answer', { answer: 'keep' }, t('relearn.dec.answered'))}>{t('relearn.dec.aKeep')}</button>
        <button type="button" className="dy-sbtn" disabled={busy} onClick={async () => { await act('/answer', { answer: 'revise' }, t('relearn.dec.answered')); onRevise(it); }}>{t('relearn.dec.aRevise')}</button>
        <button type="button" className="dy-sbtn" disabled={busy} onClick={() => act('/answer', { answer: 'unsure' }, t('relearn.dec.answered'))}>{t('relearn.dec.aUnsure')}</button>
        <button type="button" className="dy-textbtn" disabled={busy} onClick={() => act('/snooze', {}, t('relearn.dec.snoozed'))}>{t('relearn.dec.later')}</button>
      </div>
    </section>
  );
}

/** 정한 것 적기 칸 */
function Composer({ dec, draft, onClose, say }) {
  const { t } = useTranslation();
  const id = useId();
  const [text, setText] = useState(draft?.text || '');
  const [reason, setReason] = useState('');
  const [revisit, setRevisit] = useState('1w');
  const [picked, setPicked] = useState('');          // 날짜 고르기 값 'YYYY-MM-DD'
  const range = pickRange();
  const pickRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const first = useRef(null);
  const onChipKey = (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? CHIPS.length - 1
      : step ? (CHIPS.indexOf(revisit) + step + CHIPS.length) % CHIPS.length : null;
    if (to == null) return;
    e.preventDefault();
    setRevisit(CHIPS[to]);
    e.currentTarget.querySelector(`[data-rv="${CHIPS[to]}"]`)?.focus();
  };
  useEffect(() => { first.current?.focus(); }, []);
  const pickOk = revisit !== REVISIT_PICK || (picked >= range.min && picked <= range.max);
  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    if (!pickOk) { setErr(t('relearn.dec.errPick')); pickRef.current?.focus(); return; }
    setBusy(true); setErr('');
    try {
      const r = await dec.call('POST', '', { text, reason, revisit, ...(revisit === REVISIT_PICK ? { revisitDate: picked } : {}), ...(draft?.revisedFrom ? { revisedFrom: draft.revisedFrom } : {}) });
      if (r.ok) {
        say(t('relearn.dec.saved', { date: md(r.data.item.revisitDate) }));
        await dec.refresh();
        onClose(true);
        return;
      }
      setErr(t(r.status === 409 ? 'relearn.dec.errFull' : r.status === 403 ? 'relearn.dec.errClosed' : 'relearn.dec.errSave'));
    } catch { setErr(t('relearn.dec.errSave')); }
    setBusy(false);
  };
  return (
    <form className="dy-compose" id={`${id}-form`} role="group" aria-label={t('relearn.dec.write')} onSubmit={submit} onKeyDown={(e) => { if (e.key === 'Escape') onClose(false); }}>
      {/* 가운뎃점에서만 접히게 두 덩어리로 나눠 그린다. 가운뎃점은 앞 덩어리 끝(값은 그대로, PD·디자이너 12/16) */}
      <p className="dy-compose-h">{t('relearn.dec.waymarkLine').split(' · ').map((part, i, all) => (
        <span key={i}>{i > 0 && ' '}<span className="dy-wl-part">{i < all.length - 1 ? `${part} ·` : part}</span></span>
      ))}</p>
      <label className="dy-f">
        <span>{t('relearn.dec.fText')}</span>
        <input ref={first} type="text" value={text} maxLength={TEXT_MAX} required
          onChange={(e) => setText(e.target.value.replace(/[\r\n]/g, ' '))} />
      </label>
      <label className="dy-f">
        <span>{t('relearn.dec.fReason')}</span>
        <textarea value={reason} maxLength={REASON_MAX} rows={2} onChange={(e) => setReason(e.target.value)} />
      </label>
      <div className="dy-f dy-rv">
        <span id={`${id}-rvl`}>{t('relearn.dec.fRevisit')}</span>
        {/* 칩 셋 — radiogroup + roving tabindex, 화살표로 옮긴다(디자이너 12/16 ②) */}
        <div role="radiogroup" aria-labelledby={`${id}-rvl`} className="dy-rv-g" onKeyDown={onChipKey}>
          {CHIPS.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={revisit === c} tabIndex={revisit === c ? 0 : -1}
              data-rv={c} className={`dy-chip${revisit === c ? ' on' : ''}`}
              onClick={() => { setRevisit(c); if (c === REVISIT_PICK) requestAnimationFrame(() => pickRef.current?.focus()); }}>
              {t(`relearn.dec.r${c}`)}
              {revisit === c && c !== REVISIT_PICK ? ` · ${md(revisitDateOf(c))}` : ''}
              {revisit === c && c === REVISIT_PICK && picked && pickOk ? ` · ${md(picked)}` : ''}
            </button>
          ))}
        </div>
        {revisit === REVISIT_PICK && (
          /* 기본 날짜 입력 — 내일 ~ 오늘+365일(서버도 같은 범위만 받는다) */
          <input ref={pickRef} type="date" className="dy-rv-date" value={picked} min={range.min} max={range.max}
            aria-label={t('relearn.dec.pickAria')} aria-invalid={!!picked && !pickOk}
            onChange={(e) => { setPicked(e.target.value); setErr(''); }} />
        )}
      </div>
      {err && <p className="dy-f-err" role="alert">{err}</p>}
      <div className="dy-compose-a">
        <button type="submit" className="rl-add" disabled={busy || !text.trim() || (revisit === REVISIT_PICK && !picked)}>{busy ? t('relearn.dec.saving') : t('relearn.dec.save')}</button>
        <button type="button" className="dy-textbtn" onClick={() => onClose(false)}>{t('relearn.dec.close')}</button>
      </div>
      <p className="dy-f-note">{t('relearn.dec.privacy')}</p>
    </form>
  );
}

/** 모음의 항목 하나 — 지우기는 그 자리 확인(alertdialog) */
function LedgerItem({ it, dec, say, onGone }) {
  const { t } = useTranslation();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const cancelRef = useRef(null);
  const delRef = useRef(null);
  const qid = useId();
  useEffect(() => { if (ask) cancelRef.current?.focus(); }, [ask]);
  const remove = async () => {
    setBusy(true);
    try {
      const r = await dec.call('DELETE', `/${it.id}`);
      if (r.ok || r.status === 404) { say(t('relearn.dec.deleted')); await dec.refresh(); onGone(); return; }
      say(t('relearn.dec.errDel'));
    } catch { say(t('relearn.dec.errDel')); }
    setBusy(false);
  };
  const answerKey = { keep: 'aKeep', revise: 'aRevise', unsure: 'aUnsure' }[it.answer];
  return (
    <li className="dy-led-it">
      {it.crisis ? (
        <div className="dy-crisis" role="note"><CrisisText /></div>
      ) : (
        <>
          <p className="dy-led-m">{t('relearn.dec.meta', { created: md(it.createdDate), revisit: md(it.revisitDate) })}{answerKey ? ` · ${t(`relearn.dec.${answerKey}`)}` : ''}</p>
          <p className="dy-led-t">{it.text}</p>
          {it.reason && <p className="dy-led-r">{t('relearn.dec.slipWhy', { reason: it.reason })}</p>}
        </>
      )}
      {!ask ? (
        <button type="button" ref={delRef} className="dy-textbtn dy-led-del"
          aria-label={it.crisis ? t('relearn.dec.delCrisisAria') : t('relearn.dec.delAria', { text: it.text })}
          onClick={() => setAsk(true)}>{t('relearn.dec.del')}</button>
      ) : (
        <div className="dy-led-ask" role="alertdialog" aria-labelledby={qid}
          onKeyDown={(e) => { if (e.key === 'Escape') { setAsk(false); setTimeout(() => delRef.current?.focus(), 0); } }}>
          <p id={qid}>{t('relearn.dec.delQ')}</p>
          <div className="dy-compose-a">
            <button type="button" className="rl-add" disabled={busy} onClick={remove}>{t('relearn.dec.delOk')}</button>
            <button type="button" ref={cancelRef} className="dy-textbtn" onClick={() => { setAsk(false); setTimeout(() => delRef.current?.focus(), 0); }}>{t('relearn.dec.delCancel')}</button>
          </div>
        </div>
      )}
    </li>
  );
}
function CrisisText() { const { locale } = useTranslation(); return <p>{crisisMsg(locale)}</p>; }

/** 바닥 줄 + 적기 칸 + 결정 모음 */
export function DecisionFloor({ dec, open, isToday, draft, setDraft, say }) {
  const { t } = useTranslation();
  const [ledger, setLedger] = useState(false);
  const writeRef = useRef(null);
  const ledgerRef = useRef(null);
  const lid = useId();
  const n = dec.items.length;
  const canWrite = open && isToday;
  if (!canWrite && n === 0) return null;          // 닫혔거나 지난 날짜이고 기록이 없으면 바닥 줄 없음
  const groups = [
    ['gDue', dec.items.filter((x) => dec.today && isDue(x, dec.today))],
    ['gWaiting', dec.items.filter((x) => x.status === 'waiting' && !(dec.today && isDue(x, dec.today)))],
    ['gPast', dec.items.filter((x) => x.status !== 'waiting')],
  ].filter(([, xs]) => xs.length);
  return (
    <>
      {draft && canWrite && (
        <Composer key={draft.key} dec={dec} draft={draft} say={say}
          onClose={() => { setDraft(null); setTimeout(() => writeRef.current?.focus(), 0); }} />
      )}
      <div className="dy-floor">
        {canWrite && !draft && (
          <button type="button" ref={writeRef} className="dy-textbtn" aria-expanded={false}
            onClick={() => setDraft({ key: Date.now() })}>
            <span aria-hidden="true">+ </span>{t('relearn.dec.write')}
          </button>
        )}
        {n > 0 && (
          <button type="button" ref={ledgerRef} className="dy-textbtn dy-floor-lg" aria-expanded={ledger} aria-controls={lid}
            onClick={() => setLedger((v) => !v)}>
            {t('relearn.dec.ledger', { n })}
            <svg viewBox="0 0 12 12" aria-hidden="true" className={ledger ? 'up' : ''}><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
          </button>
        )}
      </div>
      {dec.error && <p className="dy-status" role="status">{t('relearn.dec.errLoad')}</p>}
      {ledger && n > 0 && (
        <div className="dy-ledger" id={lid} role="region" aria-label={t('relearn.dec.ledgerAria')}>
          {groups.map(([g, xs]) => (
            <div key={g}>
              <p className="dy-led-g">{t(`relearn.dec.${g}`)}</p>
              <ul>{xs.map((it) => <LedgerItem key={it.id} it={it} dec={dec} say={say} onGone={() => setTimeout(() => ledgerRef.current?.focus(), 0)} />)}</ul>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
