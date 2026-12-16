/**
 * ReflectionSection — 다이어리 4판 오늘 기록(디바운스 자동 저장). 이름표 없음, 낭독 이름 "오늘 기록"(WL:XnnsfVhm5demZxzhlzXM)
 *
 * Phase B-0 3/3: 프레젠테이션은 리런 시안(v4) 기준 신작, 저장은 usePaceNoteData의
 * saveDiary(기존 /diary API — 성장 루프 회고 신호 적재 포함)를 셸에서 받아 사용.
 *
 * props:
 *   statement — 현재 저장된 회고 (usePaceNoteData().data.current.statement)
 *   onSave    — (text) => Promise  (saveDiary)
 *   placeholder · locked · foot · ariaLabel — 개편 4단계 Today's Run ② 단계용(완료 전 잠금 안내, 완료 후 회고 유도 문장)
 *   onFocus   — 입력에 시선이 닿았을 때(회고 유도 계측용, 옵션)
 */
import { useState, useEffect, useRef } from 'react';
import { useTranslation } from '../../contexts/LanguageContext';
import './ReLearnSections.css';

const MAX_LEN = 1000;   // pacenote-api /diary 제한과 동일
const DEBOUNCE_MS = 1200;

export default function ReflectionSection({ statement = '', onSave, placeholder, locked = false, foot = '', ariaLabel, onFocus }) {
  const { t } = useTranslation();
  const [text, setText] = useState(statement);
  const [status, setStatus] = useState('idle'); // idle | saving | saved | error
  const timerRef = useRef(null);
  const lastSavedRef = useRef(statement);

  // 서버에서 새 statement가 오면 동기화 (편집 중이 아닐 때만)
  useEffect(() => {
    setText(prev => (prev === lastSavedRef.current ? statement : prev));
    lastSavedRef.current = statement;
  }, [statement]);

  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);

  const handleChange = (e) => {
    const next = e.target.value.slice(0, MAX_LEN);
    setText(next);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(async () => {
      if (next === lastSavedRef.current) return;
      setStatus('saving');
      try {
        await onSave(next);
        lastSavedRef.current = next;
        setStatus('saved');
      } catch (err) {
        console.error('[ReflectionSection] save 실패:', err);
        setStatus('error');
      }
    }, DEBOUNCE_MS);
  };

  return (
    <div className="rl-reflect">
      <textarea
        className="rl-reflect-area"
        value={text}
        onChange={handleChange}
        placeholder={placeholder || t('relearn.reflect.placeholder')}
        disabled={locked}
        aria-label={ariaLabel}
        onFocus={onFocus}
        maxLength={MAX_LEN}
        spellCheck={false}
      />
      <div className="rl-reflect-foot">
        {foot && status === 'idle' && !text && <span className="rl-reflect-note">{foot}</span>}
        <span className={`rl-reflect-save ${status}`}>
          {status === 'saving' && t('relearn.reflect.saving')}
          {status === 'saved' && t('relearn.reflect.saved')}
          {status === 'error' && t('relearn.reflect.error')}
          {status === 'idle' && (text ? t('relearn.reflect.idle') : '')}
        </span>
        <span className="rl-reflect-count">{text.length}/{MAX_LEN}</span>
      </div>
    </div>
  );
}
