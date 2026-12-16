/**
 * AddButton — 담기 단추(다이어리 4판, WL:XnnsfVhm5demZxzhlzXM, 인계 v4b 5·7·12장 · §9-18 cyan = 나의 것)
 *
 * state: 'idle' | 'adding' | 'added' | 'error'. 담긴 뒤에는 단추가 아니라 상태 글자 "체크 획 + 담음"으로 바뀐다.
 * 이름은 "{title} — 담기"(ariaLabel) — 단추 글자 "담기"만으로는 무엇을 담는지 알 수 없다.
 * 비로그인 클릭은 부모가 hint를 켜고, 그 자리에 로그인 안내를 띄운다.
 */
import { useTranslation } from '../../contexts/LanguageContext';
import LoginHint from './LoginHint';
import CheckMark from './CheckMark';

export default function AddButton({ state = 'idle', label, onClick, hint = false, onLogin, ariaLabel }) {
  const { t } = useTranslation();
  if (state === 'added') return <span className="rl-add is-done"><CheckMark /> {t('relearn.app.btn.added')}</span>;
  const text = state === 'adding' ? t('relearn.app.btn.adding') : state === 'error' ? t('relearn.orbitBtn.error') : (label || t('relearn.app.btn.add'));
  return (
    <span className="rl-add-wrap">
      <button
        type="button"
        className={`rl-add${state === 'error' ? ' is-err' : ''} haptic-trigger`}
        onClick={onClick}
        disabled={state === 'adding'}
        aria-label={state === 'idle' && ariaLabel ? ariaLabel : undefined}
      >
        {text}
      </button>
      {hint && <LoginHint floating text={t('relearn.app.loginHint')} onLogin={onLogin} />}
    </span>
  );
}
