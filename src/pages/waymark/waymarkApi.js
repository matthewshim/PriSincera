// Waymark 클라이언트 API — /api/waymark/* 호출(Bearer idToken). 401 시 토큰 리프레시 1회 재시도.
// 서버: waymark-api.mjs. 모든 Firestore 접근은 서버 경유(firestore.rules deny-all).
import { useCallback, useMemo } from 'react';
import { useAuth } from '../../contexts/AuthContext';

const BASE = '/api/waymark';

export function useWaymarkApi() {
  const { user, token } = useAuth();

  const call = useCallback(async (path, { method = 'GET', body } = {}) => {
    const run = (tok) => fetch(`${BASE}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    let res = await run(token);
    if (res.status === 401 && user) {
      try { res = await run(await user.getIdToken(true)); } catch { /* keep 401 */ }
    }
    if (!res.ok) {
      let payload = {};
      try { payload = await res.json(); } catch { /* non-json */ }
      throw Object.assign(new Error(payload.error || `HTTP ${res.status}`), { status: res.status, ...payload });
    }
    return res.status === 204 ? null : res.json();
  }, [token, user]);

  return useMemo(() => ({
    home: () => call('/home'),
    listDecisions: (query = '') => call(`/decisions${query}`),
    createDecision: (body) => call('/decisions', { method: 'POST', body }),
    getDecision: (id) => call(`/decisions/${id}`),
    patchDecision: (id, body) => call(`/decisions/${id}`, { method: 'PATCH', body }),
    deleteDecision: (id) => call(`/decisions/${id}`, { method: 'DELETE' }),
    addMessage: (id, text) => call(`/decisions/${id}/messages`, { method: 'POST', body: { text } }),
    upcomingEvents: () => call('/events/upcoming'),
    respondEvent: (id) => call(`/events/${id}/respond`, { method: 'POST' }),
    listNotifications: () => call('/notifications'),
    markNotification: (id) => call(`/notifications/${id}/read`, { method: 'POST' }),
    aiCompanion: (decisionId, tone, message, lang) => call('/ai/companion', { method: 'POST', body: { decisionId, tone, message, ...(lang ? { lang } : {}) } }),
    aiUsage: () => call('/ai/usage'),
    aiByokMessage: (id, tone, text, provider, kind) => call(`/decisions/${id}/ai-message`, { method: 'POST', body: { tone, text, provider, ...(kind ? { kind } : {}) } }),
    aiCrisisMessage: (id, tone, lang, kind) => call(`/decisions/${id}/ai-message`, { method: 'POST', body: { crisis: true, tone, lang, ...(kind ? { kind } : {}) } }),
    getMe: () => call('/me'),
    patchMe: (body) => call('/me', { method: 'PATCH', body }),
    requestAccess: (body) => call('/access/request', { method: 'POST', body }),
    registerPushToken: (token) => call('/me/push-token', { method: 'POST', body: { token } }),
    unregisterPushToken: (token) => call('/me/push-token', { method: 'DELETE', body: token ? { token } : undefined }),
  }), [call]);
}
