/**
 * 어드민 인증·권한 + 관리자 CRUD — admin-api.mjs 앞단 (SEC-1209-05·06·07)
 *
 * createAdminAuth({ loadFirestore }) 가 돌려주는 것:
 *   requireAdmin       — Firebase ID 토큰 검증 → 관리자 맵 조회 → req.adminUser·adminRole·adminKey
 *   requireSuperAdmin  — req.adminRole 만 본다(순수). 라우트 정의에 미들웨어로 붙인다.
 *   adminsRouter       — GET/POST /admins, PUT/DELETE /admins/:uid (super_admin 전용)
 *   getAdminMap        — { 소문자 이메일: { role, addedAt, key, email } }
 *
 * loadFirestore 는 { db, auth, COLLECTIONS, FieldValue } 를 돌려주는 비동기 함수다.
 * 운영은 pipeline/src/lib/firestore.mjs, 테스트는 가짜를 넘긴다.
 *
 * 응답 코드: 401 토큰 없음·무효·만료 / 403 인증됐으나 권한 부족 / 404 대상이 관리자가 아님 / 400 입력 형식.
 */
import { deleteUserData } from './user-data.mjs';
import { Router } from 'express';

export const ADMIN_ROLES = ['admin', 'super_admin'];
const CACHE_TTL = 60_000;
const FALLBACK_OWNER = 'matthew.shim@prisincera.com';
const NOT_FOUND = '관리자를 찾을 수 없습니다';

/** 목록 조회 건수 — 정수 1~100 만 받고, 없거나 잘못된 값(범위 밖 포함)은 50. */
export function parseListLimit(raw, { min = 1, max = 100, fallback = 50 } = {}) {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return fallback;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= min && n <= max ? n : fallback;
}

/** 관리자 맵 조회·저장 모두 이 함수를 거친다. */
export function normEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

/** 이메일 → Firestore 맵 키 */
export function emailToKey(email) {
  if (typeof email !== 'string') return '';
  return email.replace(/\./g, '_DOT_').replace(/@/g, '_AT_');
}

// Firebase Auth 관리 API(createUser/updateUser/deleteUser) 권한 부족(IAM) 감지.
// Cloud Run 서비스 계정에 roles/firebaseauth.admin 이 없으면 발생 → 고정 안내문으로 치환.
export function authPermissionHint(err) {
  const m = String((err && err.message) || '');
  if (/insufficient permission|permission_denied|caller does not have permission/i.test(m)) {
    return 'Firebase Auth 관리 권한이 없습니다. Cloud Run 서비스 계정에 roles/firebaseauth.admin 부여가 필요합니다 (운영 런북 §관리자 계정 생성/수정 실패 참조).';
  }
  return null;
}

export function requireSuperAdmin(req, res, next) {
  if (req.adminRole !== 'super_admin') {
    return res.status(403).json({ error: '슈퍼 관리자 권한이 필요합니다' });
  }
  next();
}

export function createAdminAuth({ loadFirestore }) {
  let cache = null;
  let cacheTime = 0;

  async function getAdminMap() {
    const now = Date.now();
    if (cache && (now - cacheTime) < CACHE_TTL) return cache;
    try {
      const { db, COLLECTIONS } = await loadFirestore();
      const doc = await db.collection(COLLECTIONS.ADMIN_CONFIG).doc('settings').get();
      if (doc.exists && doc.data().admins) {
        const map = {};
        for (const [key, val] of Object.entries(doc.data().admins)) {
          const email = normEmail(val?.email);
          if (!email) continue;
          map[email] = { role: val.role || 'admin', addedAt: val.addedAt, key, email: val.email };
        }
        cache = map;
        cacheTime = now;
        return map;
      }
    } catch (e) {
      console.error('[ADMIN_FALLBACK] Firestore admin map unavailable, using fallback owner:', e?.message);
      return fallbackMap();
    }
    console.error('[ADMIN_FALLBACK] admin_config/settings has no admins, using fallback owner');
    return fallbackMap();
  }

  function fallbackMap() {
    return { [FALLBACK_OWNER]: { role: 'super_admin', key: emailToKey(FALLBACK_OWNER), email: FALLBACK_OWNER } };
  }

  function invalidate() { cache = null; cacheTime = 0; }

  async function upsertAdmin(email, role) {
    const { db, COLLECTIONS } = await loadFirestore();
    const e = normEmail(email);
    const adminMap = await getAdminMap();
    const key = adminMap[e]?.key || emailToKey(e);
    const allEmails = Object.keys(adminMap);
    if (!allEmails.includes(e)) allEmails.push(e);
    await db.collection(COLLECTIONS.ADMIN_CONFIG).doc('settings').set({
      admins: { [key]: { email: e, role, addedAt: new Date() } },
      adminEmails: allEmails,
      updatedAt: new Date(),
    }, { merge: true });
    invalidate();
  }

  async function removeAdmin(email) {
    const { db, COLLECTIONS, FieldValue } = await loadFirestore();
    const e = normEmail(email);
    const entry = (await getAdminMap())[e];
    const key = entry?.key || emailToKey(e);
    const stored = entry?.email && entry.email !== e ? [e, entry.email] : [e];
    await db.collection(COLLECTIONS.ADMIN_CONFIG).doc('settings').update({
      [`admins.${key}`]: FieldValue.delete(),
      adminEmails: FieldValue.arrayRemove(...stored),
      updatedAt: new Date(),
    });
    invalidate();
  }

  async function requireAdmin(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authorization header required' });
    }
    let decoded;
    try {
      const { auth } = await loadFirestore();
      decoded = await auth.verifyIdToken(authHeader.split('Bearer ')[1]);
    } catch (err) {
      console.error('[Admin Auth]', err.message);
      return res.status(401).json({ error: 'Invalid or expired token' });
    }
    if (decoded?.email_verified !== true) {
      return res.status(403).json({ error: '이메일 인증이 완료된 계정만 접근할 수 있습니다' });
    }
    const email = normEmail(decoded.email);
    const adminInfo = email ? (await getAdminMap())[email] : null;
    if (!adminInfo) return res.status(403).json({ error: 'Admin access required' });
    req.adminUser = { ...decoded, email };
    req.adminRole = adminInfo.role; // 'super_admin' | 'admin'
    req.adminKey = adminInfo.key;
    next();
  }

  /** uid → { user, email, info }. Auth 에 없거나 관리자 맵에 없으면 null(둘을 구분하지 않는다). */
  async function findAdminTarget(auth, uid) {
    let user;
    try { user = await auth.getUser(uid); }
    catch (err) { if (err?.code === 'auth/user-not-found') return null; throw err; }
    const email = normEmail(user.email);
    const info = email ? (await getAdminMap())[email] : null;
    return info ? { user, email, info } : null;
  }

  const countSuperAdmins = (map) => Object.values(map).filter((v) => v.role === 'super_admin').length;

  function fail(res, label, err, fallback) {
    console.error(`[Admin CRUD] ${label}:`, err?.message);
    const hint = authPermissionHint(err);
    return res.status(500).json({ error: hint || fallback });
  }

  const adminsRouter = Router();

  adminsRouter.get('/admins', requireSuperAdmin, async (req, res) => {
    try {
      const { auth } = await loadFirestore();
      const adminMap = await getAdminMap();
      const admins = await Promise.all(
        Object.entries(adminMap).map(async ([email, info]) => {
          try {
            const user = await auth.getUserByEmail(email);
            return {
              uid: user.uid, email, displayName: user.displayName || '',
              role: info.role, createdAt: user.metadata.creationTime,
              lastSignIn: user.metadata.lastSignInTime, disabled: user.disabled,
            };
          } catch {
            return { uid: null, email, displayName: '', role: info.role,
              createdAt: null, lastSignIn: null, disabled: false, orphan: true };
          }
        })
      );
      res.json({ admins, total: admins.length });
    } catch (err) {
      console.error('[Admin CRUD] List:', err.message);
      res.status(500).json({ error: '관리자 목록 조회 실패' });
    }
  });

  adminsRouter.post('/admins', requireSuperAdmin, async (req, res) => {
    const { email, password, displayName, role } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' ||
        typeof displayName !== 'string' || typeof role !== 'string') {
      return res.status(400).json({ error: 'Invalid input types' });
    }
    if (!email || !password || !role) {
      return res.status(400).json({ error: 'Missing required fields' });
    }
    if (!ADMIN_ROLES.includes(role)) return res.status(400).json({ error: '역할은 admin 또는 super_admin 만 가능합니다' });
    if (password.length < 8) return res.status(400).json({ error: '비밀번호는 8자 이상이어야 합니다' });
    try {
      const { auth } = await loadFirestore();
      const e = normEmail(email);
      const userRecord = await auth.createUser({
        email: e, password, displayName: displayName || '', emailVerified: true,
      });
      await upsertAdmin(e, role);
      console.log(`[Admin CRUD] Created: uid=${userRecord.uid} (${role})`);
      res.json({
        success: true,
        admin: { uid: userRecord.uid, email: e, displayName: userRecord.displayName || '',
          role, createdAt: userRecord.metadata.creationTime },
      });
    } catch (err) {
      if (err?.code === 'auth/email-already-exists') return res.status(409).json({ error: '이미 존재하는 이메일입니다' });
      if (err?.code === 'auth/invalid-email') return res.status(400).json({ error: '유효하지 않은 이메일 형식입니다' });
      return fail(res, 'Create', err, '관리자 생성 실패');
    }
  });

  adminsRouter.put('/admins/:uid', requireSuperAdmin, async (req, res) => {
    const { uid } = req.params;
    const { role, displayName, password, email } = req.body || {};
    if ((role !== undefined && typeof role !== 'string') ||
        (displayName !== undefined && typeof displayName !== 'string') ||
        (password !== undefined && typeof password !== 'string') ||
        (email !== undefined && typeof email !== 'string')) {
      return res.status(400).json({ error: 'Invalid input types' });
    }
    if (role !== undefined && role !== '' && !ADMIN_ROLES.includes(role)) {
      return res.status(400).json({ error: '역할은 admin 또는 super_admin 만 가능합니다' });
    }
    try {
      const { auth } = await loadFirestore();
      const target = await findAdminTarget(auth, uid);
      if (!target) return res.status(404).json({ error: NOT_FOUND });

      const newEmail = email ? normEmail(email) : '';
      const emailChange = !!newEmail && newEmail !== target.email;
      const roleChange = !!role && role !== target.info.role;
      const isSelf = target.email === req.adminUser.email;
      if (isSelf && (roleChange || emailChange)) {
        return res.status(403).json({ error: '본인 계정의 역할·이메일은 변경할 수 없습니다' });
      }
      if (roleChange && target.info.role === 'super_admin' && countSuperAdmins(await getAdminMap()) <= 1) {
        return res.status(403).json({ error: '마지막 슈퍼 관리자는 강등할 수 없습니다' });
      }

      const updateData = {};
      if (emailChange) updateData.email = newEmail;
      if (password) updateData.password = password;
      if (displayName !== undefined) updateData.displayName = displayName;
      if (Object.keys(updateData).length === 0 && !roleChange) {
        return res.status(400).json({ error: '변경할 내용이 없습니다' });
      }
      if (Object.keys(updateData).length > 0) await auth.updateUser(uid, updateData);
      const nextRole = roleChange ? role : target.info.role;   // 이메일만 바꿀 때 기존 역할 유지
      if (emailChange) {
        await removeAdmin(target.email);
        await upsertAdmin(newEmail, nextRole);
      } else if (roleChange) {
        await upsertAdmin(target.email, nextRole);
      }
      const updated = await auth.getUser(uid);
      console.log(`[Admin CRUD] Updated: uid=${uid}`);
      res.json({ success: true, admin: { uid, email: normEmail(updated.email), displayName: updated.displayName || '', role: nextRole } });
    } catch (err) {
      if (err?.code === 'auth/email-already-exists') return res.status(409).json({ error: '이미 사용 중인 이메일입니다' });
      return fail(res, 'Update', err, '관리자 수정 실패');
    }
  });

  adminsRouter.delete('/admins/:uid', requireSuperAdmin, async (req, res) => {
    try {
      const { uid } = req.params;
      const { auth } = await loadFirestore();
      const target = await findAdminTarget(auth, uid);
      if (!target) return res.status(404).json({ error: NOT_FOUND });
      if (target.email === req.adminUser.email) {
        return res.status(403).json({ error: '본인 계정은 삭제할 수 없습니다' });
      }
      if (target.info.role === 'super_admin' && countSuperAdmins(await getAdminMap()) <= 1) {
        return res.status(403).json({ error: '마지막 슈퍼 관리자는 삭제할 수 없습니다' });
      }
      // 계정의 사용자 데이터(pacenotes 하위 전부)를 먼저 지운다 — 실패하면 계정은 남아 다시 시도할 수 있다
      const { db } = await loadFirestore();
      await deleteUserData(db, uid);
      await auth.deleteUser(uid);
      await removeAdmin(target.email);
      console.log(`[Admin CRUD] Deleted: uid=${uid}`);
      res.json({ success: true, deleted: target.email });
    } catch (err) {
      return fail(res, 'Delete', err, '관리자 삭제 실패');
    }
  });

  return { requireAdmin, requireSuperAdmin, adminsRouter, getAdminMap, invalidate };
}
