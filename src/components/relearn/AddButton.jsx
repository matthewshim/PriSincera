/**
 * AddButton — 주요 동작 "Add to Run" 단일 버튼 (개편 4단계, E1 용어 · §9-18 cyan = 나의 것)
 *
 * state: 'idle' | 'adding' | 'added' | 'error'. 담긴 뒤에는 버튼이 아니라 상태 표시(Added)로 바뀐다.
 * icon: true면 아이콘 전용 정사각(시그널 한 줄 행). 비로그인 클릭은 부모가 hint를 켜고, 버튼 아래 로그인 안내를 띄운다.
 */
import { useTranslation } from '../../contexts/LanguageContext';
import LoginHint from './LoginHint';
import Icon from '../common/Icon';

export default function AddButton({ state = 'idle', label, onClick, hint = false, onLogin, icon = false, ariaLabel }) {
  const { t } = useTranslation();
  if (state === 'added') {
    return icon
      ? <span className="rl-iadd is-done" role="img" aria-label={t('relearn.app.btn.added')}><Icon name="check" /></span>
      : <span className="rl-add is-done"><Icon name="check" /> {t('relearn.app.btn.added')}</span>;
  }
  const text = state === 'adding' ? t('relearn.app.btn.adding') : state === 'error' ? t('relearn.orbitBtn.error') : label;
  return (
    <span className="rl-add-wrap">
      <button
        type="button"
        className={`${icon ? 'rl-iadd' : 'rl-add'}${state === 'error' ? ' is-err' : ''} haptic-trigger`}
        onClick={onClick}
        disabled={state === 'adding'}
        aria-label={icon ? (ariaLabel || label) : undefined}
      >
        <Icon name="plus" />{!icon && <> {text}</>}
      </button>
      {hint && <LoginHint floating text={t('relearn.app.loginHint')} onLogin={onLogin} />}
    </span>
  );
}
