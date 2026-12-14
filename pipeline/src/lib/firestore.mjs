/**
 * Firestore 클라이언트 — PriSincera 전체 서비스 공통
 *
 * Cloud Run에서는 서비스 계정으로 자동 인증됩니다.
 * 로컬 개발 시 GOOGLE_APPLICATION_CREDENTIALS 환경변수 필요.
 */
import './test-net-block.mjs';   // 시험 중 운영 연결 막기 — 맨 앞에 둔다(운영에서는 꺼져 있다)
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
export { FieldValue, Timestamp, FieldPath } from 'firebase-admin/firestore'; // db와 동일 인스턴스로 노출(멀티 node_modules sentinel 불일치 방지)
import { getAuth } from 'firebase-admin/auth';
import { getMessaging } from 'firebase-admin/messaging';
import { getStorage } from 'firebase-admin/storage';

// 싱글턴 — 여러 모듈에서 import해도 1회만 초기화
if (getApps().length === 0) {
  initializeApp({
    projectId: process.env.GCP_PROJECT_ID || 'prisincera',
  });
}

/* **이 파일을 경유하지 않고 firebase-admin 을 직접 import 하지 마십시오.**
   컨테이너에는 node_modules 가 **두 벌** 있다(Dockerfile: `npm ci` + `npm install --prefix pipeline`).
   이 모듈은 `pipeline/node_modules` 쪽 복사본으로 해석되는데, 호출부가
   `firebase-admin/firestore` 를 직접 집으면 **루트 복사본**이 잡힌다. 그러면
   FieldValue.increment() 가 만든 sentinel 을 다른 복사본의 Firestore 가 거부한다:
     Couldn't serialize object of type "NumericIncrementTransform"
   2026-11-30 실측 — 조회수 기록 POST 가 **전부 500** 이었고 Q4 가 "조회 0" 을
   띄우고 있었다. 로컬은 트리가 하나라 재현되지 않는다. */
export const db = getFirestore();
export const auth = getAuth();
export const messaging = getMessaging();
export const storage = getStorage();

// ─── 컬렉션 참조 (중앙 관리) ────────────────────

export const COLLECTIONS = {
  SUBSCRIBERS: 'subscribers',
  EMAIL_LOGS: 'email_logs',
  FAILED_EMAILS: 'failed_emails',
  DAILY_SIGNALS: 'daily_signals',
  DAILY_SIGNAL_CANDIDATES: 'daily_signal_candidates',
  STUDY_CONTENT: 'study_content',
  STUDY_PROGRESS: 'study_progress',
  ADMIN_CONFIG: 'admin_config',
};

export default db;
