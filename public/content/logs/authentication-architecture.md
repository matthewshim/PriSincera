# Firebase 관리자·이용자 로그인 분리하기

한 브라우저에서 서비스와 관리자 화면에 서로 다른 계정으로 로그인하면, 나중에 한 로그인이 먼저 한 로그인을 밀어냅니다. Firebase Auth가 앱 인스턴스 하나에 로그인 상태를 하나만 두기 때문입니다. PriSincera도 이용자 로그인을 구글 로그인으로 바꾸면서 이 문제를 다뤄야 했습니다. 해결 방법은 이름이 다른 Firebase 앱을 하나 더 초기화해 관리자 로그인에만 쓰는 것이었습니다.

---

## 조우한 문제: 로컬스토리지의 패권 다툼

인증 체계를 단일화하는 과정에서 우리의 아키텍처적 아킬레스건으로 떠오른 곳은 바로 **어드민 백오피스(`AdminDashboard`)**였습니다.

보안상 이 백오피스는 유저 데이터를 전체 조회하고 관리하는 막강한 권한을 가집니다. 그래서 관리자는 **이메일·비밀번호 또는 구글 계정**으로 로그인하고, 서버가 **사전에 승인된 관리자인지** 확인하도록 했습니다.

그러나 Firebase Auth는 앱 인스턴스 하나에 로그인 상태를 **하나만** 유지합니다. 기본 인스턴스 하나만 쓰면 브라우저 저장소에도 로그인 정보가 하나만 남습니다.

이로 인해 기괴한 버그가 발생했습니다:
1. 일반 사용자가 자신의 계정으로 구글 로그인을 완료합니다.
2. 이 상태에서 관리자(어드민) 대시보드에 접근하여 관리자 계정으로 이메일 로그인을 시도합니다.
3. 로컬 스토리지 상의 구글 세션 토큰이 관리자 세션 토큰으로 강제 덮어쓰기됩니다.
4. 유저 브라우저 탭으로 복귀하면 세션이 꼬여 계정이 어드민 권한으로 잘못 인식되거나, 권한 없음으로 강제 로그아웃(튕김) 현상이 난무하게 되었습니다.

하나의 브라우저에서 '일반 사용자'와 '보안 관리자'라는 완전히 상이한 두 개의 역할을 격리하여 공존시킬 수 없는 심각한 세션 꼬임 사태였습니다.

---

## 세션 격리 아키텍처 (Session Isolation Architecture)

우리는 브라우저 레벨에서 세션 토큰을 완벽하게 격리하기 위해 Firebase의 다중 애플리케이션 초기화 기법을 도입하여 **세션을 물리적으로 분리하는 이중 보안 트랙**을 설계했습니다.

```text
  +-------------------------------------------------------------------------+
  |                      [ Client Browser Storage ]                         |
  |                                                                         |
  |  Default App Session (Google Login) ----> ID Token ----> User API       |
  |  Admin App Session (Email or Google) ---> Admin Token -> Admin API      |
  +-------------------------------------------------------------------------+
                                       |
                                       v
  +-------------------------------------------------------------------------+
  |                      [ Backend Security Gateway ]                       |
  |                                                                         |
  |  User API (/api/study) ---------> firebase-admin.verifyIdToken()        |
  |  Admin API (/admin/api) --------> Super Admin Role Verification         |
  +-------------------------------------------------------------------------+
```

### 1. 다중 Firebase App 초기화 (`adminApp` 분리)
일반 사용자가 접근하는 모든 화면에서는 기존 `[DEFAULT]` Firebase 인스턴스를 통해 구글 소셜 인증 세션을 유지하도록 가두었습니다.
그리고 보안 영역인 `AdminDashboard.jsx` 내부에 진입할 때는 별도의 이름표를 붙여 관리자 전용 독립 인스턴스를 즉석에서 다중 기동시켰습니다.

```javascript
// AdminDashboard.jsx 내부의 세션 격리 초기화
import { initializeApp, getApp, getApps } from 'firebase/app';
import { getAuth, setPersistence, browserSessionPersistence } from 'firebase/auth';

const firebaseConfig = { /* ... */ };

// DEFAULT 인스턴스와 충돌하지 않도록 명시적으로 격리된 adminApp 네임스페이스 확보
const adminApp = getApps().find(app => app.name === 'adminApp') 
  || initializeApp(firebaseConfig, 'adminApp');

const adminAuth = getAuth(adminApp);
// 관리자 로그인은 탭을 닫으면 끝나게 한다
setPersistence(adminAuth, browserSessionPersistence);
```

이 고도의 격리 기법을 통해 Firebase는 브라우저 저장소에 `firebase:authUser:...:[DEFAULT]` 키와 `firebase:authUser:...:adminApp` 키를 **완전하게 독립된 고유 레코드로 물리 분리 보존**하게 됩니다. 일반 사용자로 구글 로그인을 유지하고 있는 상태에서도, 백오피스 관리자 세션이 덮어씌워지지 않고 평화롭고 견고하게 공존할 수 있게 된 순간이었습니다.

### 2. 백엔드 보안 미들웨어 요새화
인증 세션이 클라이언트 단에서 정교하게 격리되었으니, 백엔드 API 게이트웨이 역시 이에 부합하는 입체적인 다층 방어망을 가동했습니다.

* **사용자 전용 라우터 (`pacenote-api.mjs`, `study-api.mjs`)**:
  프론트엔드 API 호출 시 헤더로 유입된 구글 인증 기반 Firebase ID Token의 무결성을 `verifyIdToken()`으로 실시간 검증합니다.
  ```javascript
  const decodedToken = await admin.auth().verifyIdToken(idToken);
  req.user = { uid: decodedToken.uid };
  ```
  이 검증을 통해 획득한 고유 `uid` 이외의 다른 유저 데이터에는 쿼리가 유입될 수 없도록 데이터 격리를 보장합니다.

* **관리자 전용 라우터 (`admin-api.mjs`)**:
  관리자 로그인에서 받은 Firebase ID Token도 `verifyIdToken()`으로 검증합니다. 같은 Firebase 프로젝트의 토큰이라 앱 이름으로는 일반 사용자와 구분되지 않습니다. 관리자를 가르는 것은 서버의 역할 확인입니다. 승인된 관리자 목록에 있는 계정만 통과하고, 관리자 계정을 바꾸는 일은 `super_admin` 역할만 할 수 있습니다.

---

## 교훈: 빌더의 시각에서 돌아본 세션 설계

단순히 "라이브러리가 지원하는 기본 로그인 함수를 가져다 쓰는 것"은 매우 쉽습니다. 그러나 서비스 아키텍처가 점차 진화하고 **백오피스, 크론 파이프라인, 서드파티 통합** 등 다양한 권한 레벨이 얽히는 순간, 로컬 세션 스토리지 하나마저도 심도 있게 제어해야 하는 보안 책임이 뒤따릅니다.

AuthContext에서 이용자의 구글 로그인을 한곳에 모아 관리하고, 관리자 로그인은 별도의 Firebase 앱으로 나눈 것이 이번 설계의 핵심입니다.
