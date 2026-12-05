/**
 * LoginHint — 비로그인 사용자가 담기 버튼을 눌렀을 때의 인라인 안내 (alert 대체, 개편 1단계)
 *
 * 브라우저 alert는 흐름을 끊고 다음 행동(로그인)을 주지 않았다.
 * 같은 자리에서 이유와 바로 다음 행동을 함께 보여 준다. 로그인되면 부모가 렌더하지 않는다.
 * floating: 섹션 헤더 버튼 아래에 띄울 때(레이아웃 밀림 방지). 기본은 흐름 안 배치.
 */
import { useTranslation } from '../../contexts/LanguageContext';

// text(옵션): 안내 문장 덮어쓰기 — 앱(개편 4단계)은 Today's Run 용어 문장을 넘긴다
export default function LoginHint({ onLogin, floating = false, text }) {
  const { t } = useTranslation();
  return (
    <div className={`rl-login-hint${floating ? ' floating' : ''}`} role="status">
      <span className="rl-login-hint-t">{text || t('relearn.loginHint.text')}</span>
      <button type="button" className="rl-login-hint-btn haptic-trigger" onClick={onLogin}>
        {t('relearn.loginHint.cta')}
      </button>
    </div>
  );
}
