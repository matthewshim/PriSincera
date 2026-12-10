/**
 * 구독 API 본인 확인 미들웨어 (SEC-1210-04) — server.mjs 의 /api/subscribe·/api/subscribe/check·POST /api/unsubscribe.
 * 이메일은 요청 값이 아니라 검증된 Firebase ID 토큰에서만 읽고, 이메일 인증(email_verified === true)된 토큰만 받는다.
 * loadAuth 는 { verifyIdToken } 을 돌려주는 비동기 함수 — 운영은 firebase-admin auth, 테스트는 가짜.
 *
 * 401 토큰 없음·무효·만료 / 403 이메일 없음(email_required)·미인증(email_unverified)
 */
export function createRequireTokenEmail({ loadAuth }) {
  return async function requireTokenEmail(req, res, next) {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
      return res.status(401).json({ code: 'unauthorized', error: 'Unauthorized' });
    }
    let decoded;
    try {
      const auth = await loadAuth();
      decoded = await auth.verifyIdToken(header.slice('Bearer '.length));
    } catch {
      return res.status(401).json({ code: 'unauthorized', error: 'Invalid or expired token' });
    }
    if (!decoded || !decoded.email) {
      return res.status(403).json({ code: 'email_required', error: 'Token has no email' });
    }
    if (decoded.email_verified !== true) {
      return res.status(403).json({ code: 'email_unverified', error: 'Email is not verified' });
    }
    req.tokenEmail = decoded.email;
    next();
  };
}
