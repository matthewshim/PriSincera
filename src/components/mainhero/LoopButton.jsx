import { useEffect, useState } from 'react';
import { useTranslation } from '../../contexts/LanguageContext';
import { getLoopCtl, subscribeLoop, reducedMotion } from './loopCtl';

/**
 * 반복 멈춤/재생 아이콘 단추(v2.7, WCAG 2.2.2) — 각 진행 막대 오른쪽 끝.
 * 보이는 아이콘 16px, 누르는 영역 44×44. aria-pressed=true는 멈춤 상태.
 * 반복이 꺼진 환경(움직임 줄이기)에서는 자리만 두고 숨긴다(막대 줄 높이가 바뀌지 않게).
 */
export default function LoopButton() {
  const { t } = useTranslation();
  const [stopped, setStopped] = useState(false);
  const [on] = useState(() => !reducedMotion());

  useEffect(() => subscribeLoop(setStopped), []);

  const label = stopped ? t('home.loopPlay') : t('home.loopPause');
  return (
    <button
      type="button"
      className="loop-ico"
      aria-label={label}
      aria-pressed={stopped}
      hidden={!on}
      onClick={() => getLoopCtl().toggle()}
    >
      {stopped ? (
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M4.5 2.5v11l9-5.5z" /></svg>
      ) : (
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><rect x="3.5" y="2.5" width="3" height="11" rx=".8" /><rect x="9.5" y="2.5" width="3" height="11" rx=".8" /></svg>
      )}
    </button>
  );
}
