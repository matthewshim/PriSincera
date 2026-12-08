/**
 * Admin API 라우터 — PriSincera 관리 대시보드 백엔드
 *
 * 엔드포인트:
 *   GET  /admin/api/auth/verify     — Firebase ID 토큰 검증 + 역할 반환
 *   GET  /admin/api/stats           — 구독자 통계
 *   GET  /admin/api/subscribers     — 구독자 목록 (페이지네이션)
 *   POST /admin/api/subscribers/export — CSV 내보내기
 *   POST /admin/api/email/send-test — 테스트 이메일 발송
 *   GET  /admin/api/pipeline/status — 파이프라인 상태
 *   GET  /admin/api/email/logs      — 이메일 발송 이력
 *
 *   === Profile (본인) ===
 *   GET  /admin/api/profile         — 본인 프로필 조회
 *   (프로필 수정은 서버 미경유 — 프론트가 Firebase Identity Toolkit REST 직접 호출)
 *
 *   === Admin CRUD (super_admin 전용) ===
 *   GET    /admin/api/admins        — 관리자 목록 조회
 *   POST   /admin/api/admins        — 관리자 생성
 *   PUT    /admin/api/admins/:uid   — 관리자 수정
 *   DELETE /admin/api/admins/:uid   — 관리자 삭제
 *
 * 역할: super_admin (모든 권한) / admin (대시보드 조회만)
 */
import { Router } from 'express';
import { SECRET_PATTERNS } from './src/data/secretPatterns.mjs';
import { createWorklogRouter } from './worklog-api.mjs';
import { createOpmodelRouter } from './opmodel-api.mjs';

const router = Router();

// ─── 트랙 피드 GCS 동기화 (Data Contract v2 §1) ──────────────

// ─── Admin 데이터 레이어 (Firestore) ──────────────

let _adminCache = null;
let _adminCacheTime = 0;
const CACHE_TTL = 60_000;

/** Firestore에서 관리자 맵 조회 { email: { role, addedAt } } */
async function getAdminMap() {
  const now = Date.now();
  if (_adminCache && (now - _adminCacheTime) < CACHE_TTL) return _adminCache;
  try {
    const { db, COLLECTIONS } = await import('./pipeline/src/lib/firestore.mjs');
    const doc = await db.collection(COLLECTIONS.ADMIN_CONFIG).doc('settings').get();
    if (doc.exists && doc.data().admins) {
      const adminsObj = doc.data().admins;
      // key→email 맵 변환
      const map = {};
      for (const val of Object.values(adminsObj)) {
        map[val.email] = { role: val.role || 'admin', addedAt: val.addedAt };
      }
      _adminCache = map;
      _adminCacheTime = now;
      return map;
    }
  } catch (e) {
    console.warn('[Admin] Firestore admin map unavailable, using fallback');
  }
  return { 'matthew.shim@prisincera.com': { role: 'super_admin' } };
}

function invalidateAdminCache() { _adminCache = null; _adminCacheTime = 0; }

/** 이메일 → Firestore 키 변환 */
function emailToKey(email) {
  if (typeof email !== 'string') return '';
  return email.replace(/\./g, '_DOT_').replace(/@/g, '_AT_');
}

/** Firestore에 관리자 추가/수정 */
async function upsertAdmin(email, role) {
  const { db, COLLECTIONS } = await import('./pipeline/src/lib/firestore.mjs');
  const key = emailToKey(email);
  const adminMap = await getAdminMap();
  const allEmails = Object.keys(adminMap);
  if (!allEmails.includes(email)) allEmails.push(email);
  await db.collection(COLLECTIONS.ADMIN_CONFIG).doc('settings').set({
    admins: { [key]: { email, role, addedAt: new Date() } },
    adminEmails: allEmails,
    updatedAt: new Date(),
  }, { merge: true });
  invalidateAdminCache();
}

/** Firestore에서 관리자 제거 */
async function removeAdmin(email) {
  const { db, COLLECTIONS, FieldValue } = await import('./pipeline/src/lib/firestore.mjs');
  const key = emailToKey(email);
  await db.collection(COLLECTIONS.ADMIN_CONFIG).doc('settings').update({
    [`admins.${key}`]: FieldValue.delete(),
    adminEmails: FieldValue.arrayRemove(email),
    updatedAt: new Date(),
  });
  invalidateAdminCache();
}

// ─── 미들웨어 ────────────────────────────────────

async function requireAdmin(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authorization header required' });
  }
  try {
    const { auth } = await import('./pipeline/src/lib/firestore.mjs');
    const decoded = await auth.verifyIdToken(authHeader.split('Bearer ')[1]);
    const adminMap = await getAdminMap();
    const adminInfo = adminMap[decoded.email];
    if (!adminInfo) return res.status(403).json({ error: 'Admin access required' });
    req.adminUser = decoded;
    req.adminRole = adminInfo.role; // 'super_admin' | 'admin'
    next();
  } catch (err) {
    console.error('[Admin Auth]', err.message);
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function requireSuperAdmin(req, res, next) {
  if (req.adminRole !== 'super_admin') {
    return res.status(403).json({ error: '슈퍼 관리자 권한이 필요합니다' });
  }
  next();
}

// Firebase Auth 관리 API(createUser/updateUser/deleteUser) 권한 부족(IAM) 감지.
// Cloud Run 서비스 계정에 roles/firebaseauth.admin 이 없으면 발생 → 명확한 안내로 치환.
function authPermissionHint(err) {
  const m = String((err && err.message) || '');
  if (/insufficient permission|permission_denied|caller does not have permission/i.test(m)) {
    return 'Firebase Auth 관리 권한이 없습니다. Cloud Run 서비스 계정에 roles/firebaseauth.admin 부여가 필요합니다 (운영 런북 §관리자 계정 생성/수정 실패 참조).';
  }
  return null;
}

router.use(requireAdmin);

// ─── 작업 일지 (worklog-api.mjs — 어드민 전용 Firestore, 오너 QA 는 라우터 안에서 super_admin 검사) ───
router.use('/worklog', createWorklogRouter({ getDb: async () => (await import('./pipeline/src/lib/firestore.mjs')).db }));
// ─── 운영 체계 (opmodel-api.mjs — admin_pages/operating_model, 열람은 OPMODEL_VIEW_ROLES, 갱신은 super_admin) ───
router.use('/opmodel', createOpmodelRouter({ getDb: async () => (await import('./pipeline/src/lib/firestore.mjs')).db }));

// ─── 인증 확인 (역할 포함) ────────────────────────

router.get('/auth/verify', (req, res) => {
  res.json({
    authenticated: true,
    email: req.adminUser.email,
    uid: req.adminUser.uid,
    role: req.adminRole,
  });
});

// ─── 프로필 (본인) ───────────────────────────────

router.get('/profile', async (req, res) => {
  try {
    const { db, COLLECTIONS } = await import('./pipeline/src/lib/firestore.mjs');
    const doc = await db.collection(COLLECTIONS.ADMIN_CONFIG).doc('settings').get();
    const key = emailToKey(req.adminUser.email);
    const adminData = doc.exists ? doc.data()?.admins?.[key] : null;
    res.json({
      uid: req.adminUser.uid,
      email: req.adminUser.email,
      displayName: adminData?.displayName || '',
      role: req.adminRole,
      createdAt: null,
      lastSignIn: null,
    });
  } catch (err) {
    console.error('[Admin Profile GET]', err.message);
    res.json({
      uid: req.adminUser.uid,
      email: req.adminUser.email,
      displayName: '',
      role: req.adminRole,
      createdAt: null,
      lastSignIn: null,
    });
  }
});

// 프로필 수정(PUT /profile)은 제공하지 않음 — 프론트가 Firebase Identity Toolkit REST로
// displayName·password를 직접 갱신한다 (AdminDashboard.jsx handleProfileSubmit).

// ─── 통계 ─────────────────────────────────────────

router.get('/stats', async (req, res) => {
  try {
    let subscribers = [];
    try {
      const { getAllSubscribers } = await import('./pipeline/src/lib/subscribers.mjs');
      const result = await getAllSubscribers();
      subscribers = result?.subscribers || (Array.isArray(result) ? result : []);
    } catch (subErr) {
      console.warn('[Admin Stats] Subscriber fetch failed:', subErr.message);
    }
    const active = subscribers.filter(s => s.status === 'active').length;
    let totalSent = 0, lastSentDate = null;
    try {
      const { db, COLLECTIONS } = await import('./pipeline/src/lib/firestore.mjs');
      const logSnap = await db.collection(COLLECTIONS.EMAIL_LOGS)
        .orderBy('sentAt', 'desc').limit(1).get();
      if (!logSnap.empty) {
        lastSentDate = logSnap.docs[0].data().date;
      }
      const countSnap = await db.collection(COLLECTIONS.EMAIL_LOGS).get();
      totalSent = countSnap.size;
    } catch (_) {}
    res.json({
      subscribers: { total: subscribers.length, active, unsubscribed: subscribers.length - active },
      emails: { totalSent, lastSentDate },
    });
  } catch (err) {
    console.error('[Admin Stats]', err.message);
    // 에러 시에도 빈 데이터로 정상 응답 (대시보드 로딩이 실패하지 않게)
    res.json({
      subscribers: { total: 0, active: 0, unsubscribed: 0 },
      emails: { totalSent: 0, lastSentDate: null },
    });
  }
});

// ─── 구독자 ───────────────────────────────────────

router.get('/subscribers', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 50;
    const { getAllSubscribers } = await import('./pipeline/src/lib/subscribers.mjs');
    const result = await getAllSubscribers();
    const all = result.subscribers || [];
    res.json({ subscribers: all.slice(0, limit), total: all.length });
  } catch (err) {
    console.error('[Admin Subscribers]', err.message);
    res.status(500).json({ error: '구독자 목록 조회 실패' });
  }
});

router.post('/subscribers/export', async (req, res) => {
  try {
    const { getAllSubscribers } = await import('./pipeline/src/lib/subscribers.mjs');
    const result = await getAllSubscribers();
    const all = result.subscribers || [];
    const header = 'email,status,subscribedAt,source\n';
    const rows = all.map(s =>
      `${s.email},${s.status},${s.subscribedAt || ''},${s.source || ''}`
    ).join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="subscribers_${new Date().toISOString().slice(0,10)}.csv"`);
    res.send('\uFEFF' + header + rows);
  } catch (err) {
    console.error('[Admin Export]', err.message);
    res.status(500).json({ error: 'CSV 내보내기 실패' });
  }
});

// ─── 이메일 ───────────────────────────────────────

router.post('/email/send-test', async (req, res) => {
  try {
    const { to } = req.body || {};
    if (!to) return res.status(400).json({ error: '수신 이메일 필요' });
    // 수신 주소는 정확히 1개 — 쉼표·세미콜론·공백으로 여러 주소를 넣으면 nodemailer 가 모두에게 보낸다
    if (typeof to !== 'string' || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to.trim())) {
      return res.status(400).json({ error: '수신 이메일은 주소 1개만 입력할 수 있습니다' });
    }

    // 오늘 날짜 구하기 (KST)
    const { getTodayKST } = await import('./pipeline/src/lib/storage.mjs');
    const todayStr = getTodayKST();

    // 오늘의 PriSignal 아티클 가져오기
    const { getDailySignal } = await import('./pipeline/src/repositories/DailyRepository.mjs');
    const dailyData = await getDailySignal(todayStr);
    const articles = dailyData?.articles || [];

    // 오늘의 PriStudy 문장 가져오기
    const { getStudyContent } = await import('./pipeline/src/repositories/StudyRepository.mjs');
    const studyData = await getStudyContent(todayStr);

    // Tech Track 주니어-미드 피드 (composer 와 같은 GCS 경로). 실패하면 카드만 빠진다
    let trackFeed = null;
    try {
      const { readJSON } = await import('./pipeline/src/lib/storage.mjs');
      trackFeed = await readJSON(`daily/junior_${todayStr}.json`);
    } catch (err) {
      console.error('[Admin Email Test] 트랙 피드 로딩 실패(카드 생략):', err.message);
    }

    // 메일 v2 렌더(개편 6단계) — 구독자 발송 플래그(MAIL_V2_ENABLED)와 무관하게 항상 v2, 제목 앞 "[TEST] ".
    // 수신자는 요청 본문의 to 1개뿐이다 — 구독자 목록(subscribers)은 이 경로에서 읽지 않는다.
    const { buildDailyEmailParams, renderDailyEmailForTest } = await import('./pipeline/src/lib/daily-email.mjs');
    const params = buildDailyEmailParams({ date: todayStr, articles, studyData, trackFeed });
    const { subject, html: htmlContent } = renderDailyEmailForTest(
      params,
      `https://www.prisincera.com/unsubscribe?email=${encodeURIComponent(to)}`,
    );

    const { sendEmail } = await import('./pipeline/src/lib/mailer.mjs');
    const result = await sendEmail(to, subject, htmlContent);
    res.json({ success: true, messageId: result.messageId });
  } catch (err) {
    console.error('[Admin Email]', err.message);
    res.status(500).json({ error: `이메일 발송 실패: ${err.message}` });
  }
});

router.get('/email/logs', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 20;
    const { db, COLLECTIONS } = await import('./pipeline/src/lib/firestore.mjs');
    const snap = await db.collection(COLLECTIONS.EMAIL_LOGS)
      .orderBy('sentAt', 'desc').limit(limit).get();
    const logs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    res.json({ logs });
  } catch (err) {
    console.error('[Admin EmailLogs]', err.message);
    res.json({ logs: [] });
  }
});

// ─── 파이프라인 ───────────────────────────────────

router.get('/pipeline/status', async (req, res) => {
  try {
    const { storage } = await import('./pipeline/src/lib/firestore.mjs');
    const bucketName = process.env.GCS_BUCKET || 'prisincera-prisignal-data';
    let dates = [];
    
    // GCS에서 index.json 시도
    try {
      const bucket = storage.bucket(bucketName);
      const [content] = await bucket.file('daily/index.json').download();
      const index = JSON.parse(content.toString('utf-8'));
      dates = index.dates || [];
    } catch (gcsErr) {
      console.warn('[Admin Pipeline] GCS 조회 실패, Firestore email_logs 대체 시도:', gcsErr.message);
      // Fallback: Firestore에서 email_logs를 최근순으로 가져와서 날짜 추출
      const { db, COLLECTIONS } = await import('./pipeline/src/lib/firestore.mjs');
      const snap = await db.collection(COLLECTIONS.EMAIL_LOGS)
        .where('date', '>=', '2000-01-01') // date 필드가 있는 문서만
        .orderBy('date', 'desc')
        .limit(30)
        .get();
      dates = snap.docs.map(d => d.data().date);
      // 중복 제거
      dates = [...new Set(dates)];
    }

    const latestDate = dates.length > 0 ? dates[0] : null;

    // KST 기준으로 오늘 날짜 구하기
    const now = new Date();
    const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
    const todayStr = kst.toISOString().split('T')[0];

    res.json({
      collector: { status: latestDate === todayStr ? 'success' : 'pending', lastRun: latestDate },
      totalDates: dates.length, // Fallback의 경우 최대 30일 수 있지만 정상 작동 시 전체 수 표시
      recentDates: dates.slice(0, 7),
    });
  } catch (err) {
    console.error('[Admin Pipeline] 상태 조회 완전 실패:', err.message);
    res.json({
      collector: { status: 'pending', lastRun: null },
      totalDates: 0,
      recentDates: [],
      error: err.message
    });
  }
});

// ─── PriStudy 관리 ────────────────────────────────

router.get('/pristudy/stats', async (req, res) => {
  try {
    const { db, COLLECTIONS } = await import('./pipeline/src/lib/firestore.mjs');
    const contentSnap = await db.collection(COLLECTIONS.STUDY_CONTENT).count().get();
    const progressSnap = await db.collection('pacenotes').count().get();
    res.json({ 
      totalContent: contentSnap.data().count, 
      totalLearners: progressSnap.data().count 
    });
  } catch (err) {
    console.error('[Admin PriStudy Stats]', err.message);
    res.json({ totalContent: 0, totalLearners: 0 });
  }
});

// ─── 통합 콘텐츠 관리 (Signal + Study) ────────────────────────────────

router.get('/daily/content', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 50;
    const { db, COLLECTIONS } = await import('./pipeline/src/lib/firestore.mjs');
    
    const [studySnap, signalSnap] = await Promise.all([
      db.collection(COLLECTIONS.STUDY_CONTENT).orderBy('date', 'desc').limit(limit).get(),
      db.collection(COLLECTIONS.DAILY_SIGNALS).orderBy('date', 'desc').limit(limit).get()
    ]);

    const dataMap = {};
    
    studySnap.docs.forEach(doc => {
      dataMap[doc.id] = { date: doc.id, study: doc.data(), signal: { articles: [] } };
    });
    
    signalSnap.docs.forEach(doc => {
      if (!dataMap[doc.id]) {
        dataMap[doc.id] = { date: doc.id, study: {}, signal: doc.data() };
      } else {
        dataMap[doc.id].signal = doc.data();
      }
    });

    const contents = Object.values(dataMap).sort((a, b) => b.date.localeCompare(a.date));
    res.json({ contents });
  } catch (err) {
    res.status(500).json({ error: '콘텐츠 조회 실패' });
  }
});

router.put('/daily/content/:date', async (req, res) => {
  try {
    const { date } = req.params;
    const { study, signal } = req.body; // 분리해서 받음
    const { db, COLLECTIONS } = await import('./pipeline/src/lib/firestore.mjs');
    
    const batch = db.batch();
    
    if (study && Object.keys(study).length > 0) {
      const studyRef = db.collection(COLLECTIONS.STUDY_CONTENT).doc(date);
      batch.set(studyRef, { ...study, date, updatedAt: new Date() }, { merge: true });
    }
    
    if (signal && Object.keys(signal).length > 0) {
      const signalRef = db.collection(COLLECTIONS.DAILY_SIGNALS).doc(date);
      batch.set(signalRef, { ...signal, date, updatedAt: new Date() }, { merge: true });
    }
    
    await batch.commit();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: '수정 실패' });
  }
});

router.post('/daily/content', async (req, res) => {
  try {
    const { date, study, signal } = req.body;
    if (!date) return res.status(400).json({ error: '날짜(date)가 필요합니다' });
    const { db, COLLECTIONS } = await import('./pipeline/src/lib/firestore.mjs');
    
    const batch = db.batch();
    
    if (study && Object.keys(study).length > 0) {
      const studyRef = db.collection(COLLECTIONS.STUDY_CONTENT).doc(date);
      batch.set(studyRef, { ...study, date, createdAt: new Date(), updatedAt: new Date() });
    }
    
    if (signal && Object.keys(signal).length > 0) {
      const signalRef = db.collection(COLLECTIONS.DAILY_SIGNALS).doc(date);
      batch.set(signalRef, { ...signal, date, createdAt: new Date(), updatedAt: new Date() });
    }

    await batch.commit();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: '등록 실패' });
  }
});

// ─── 테크 트랙 파이프라인 모니터링 (tech-composer 산출물) ──────────────────────
const TRACK_BUCKET = process.env.GCS_BUCKET || 'prisincera-prisignal-data';
const RUN_PROJECT = process.env.GCP_PROJECT_ID || 'prisincera';
const RUN_REGION = process.env.RUN_REGION || 'asia-northeast3';
const TECH_JOB = 'tech-composer';

// Cloud Run v2 API 호출용 인증 클라이언트 (Cloud Run 런타임에선 메타데이터 SA 사용)
let _runAuthClient = null;
async function runApiRequest(url, method = 'GET') {
  if (!_runAuthClient) {
    const { GoogleAuth } = await import('google-auth-library');
    const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] });
    _runAuthClient = await auth.getClient();
  }
  const resp = await _runAuthClient.request({ url, method, data: method === 'POST' ? {} : undefined });
  return resp.data;
}

// 단일 트랙 피드 다운로드 + 건강도 요약
async function summarizeTrackFeed(readJSON, date, track) {
  try {
    const feed = await readJSON(`daily/${track}_${date}.json`);
    if (!feed) return { exists: false };
    const cards = Array.isArray(feed.cards) ? feed.cards : [];
    const acComplete = cards.filter(c =>
      c.action_challenge && Array.isArray(c.action_challenge.tasks) && c.action_challenge.tasks.length === 3
    ).length;
    return {
      exists: true,
      cardCount: cards.length,
      domains: feed.domains || [],
      generatedAt: feed.generatedAt || null,
      schemaVersion: feed.schemaVersion || null,
      acComplete,
      acTotal: cards.length,
    };
  } catch {
    return { exists: false };
  }
}

// Phase 1 — 날짜별 트랙 건강도 요약
router.get('/daily/tracks/status', async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 14, 60);
    const { readJSON } = await import('./pipeline/src/lib/storage.mjs');

    const index = (await readJSON('daily/index.json')) || {};

    const dates = (index.dates || []).slice(0, limit);
    const rows = await Promise.all(dates.map(async (date) => {
      const [junior, senior] = await Promise.all([
        summarizeTrackFeed(readJSON, date, 'junior'),
        summarizeTrackFeed(readJSON, date, 'senior'),
      ]);
      let status = 'missing';
      if (junior.exists && senior.exists && junior.cardCount > 0 && senior.cardCount > 0) status = 'ok';
      else if (junior.exists || senior.exists) status = 'partial';
      return { date, junior, senior, status };
    }));

    res.json({
      rows,
      indexVersion: index.version || null,
      indexUpdatedAt: index.updatedAt || null,
      tracks: index.tracks || [],
      schedule: '매일 06:45 (Asia/Seoul)',
    });
  } catch (err) {
    console.error('[Admin] 트랙 상태 조회 실패:', err.message);
    res.status(500).json({ error: err.message || '트랙 상태 조회 실패' });
  }
});

// Phase 2 — tech-composer 최근 실행 상태 (Cloud Run v2 executions)
router.get('/daily/tracks/job-status', async (req, res) => {
  try {
    const url = `https://run.googleapis.com/v2/projects/${RUN_PROJECT}/locations/${RUN_REGION}/jobs/${TECH_JOB}/executions?pageSize=5`;
    const data = await runApiRequest(url, 'GET');
    const execs = (data && data.executions) || [];
    if (!execs.length) return res.json({ exists: false });
    // createTime 최신순 정렬 후 1건
    execs.sort((a, b) => String(b.createTime || '').localeCompare(String(a.createTime || '')));
    const e = execs[0];
    const failed = e.failedCount || 0;
    let status = 'running';
    if (e.completionTime) status = failed > 0 ? 'failed' : 'succeeded';
    res.json({
      exists: true,
      name: String(e.name || '').split('/').pop(),
      createTime: e.createTime || null,
      completionTime: e.completionTime || null,
      succeededCount: e.succeededCount || 0,
      failedCount: failed,
      taskCount: e.taskCount || 0,
      status,
    });
  } catch (err) {
    console.error('[Admin] 잡 상태 조회 실패:', err.message);
    res.status(500).json({ error: err.message || '잡 상태 조회 실패' });
  }
});

// Phase 2 — tech-composer 수동 트리거
router.post('/daily/tracks/run', async (req, res) => {
  try {
    const url = `https://run.googleapis.com/v2/projects/${RUN_PROJECT}/locations/${RUN_REGION}/jobs/${TECH_JOB}:run`;
    const data = await runApiRequest(url, 'POST');
    res.json({ success: true, operation: data && data.name ? String(data.name).split('/').pop() : null });
  } catch (err) {
    console.error('[Admin] 잡 트리거 실패:', err.message);
    res.status(500).json({ error: err.message || '잡 트리거 실패' });
  }
});

// Phase 1 — 특정 날짜 트랙 피드 원문 (상세 검수 모달용)
router.get('/daily/tracks/:date', async (req, res) => {
  const { date } = req.params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: 'Invalid date format' });
  }
  try {
    const { readJSON } = await import('./pipeline/src/lib/storage.mjs');
    const [junior, senior] = await Promise.all([
      readJSON(`daily/junior_${date}.json`),
      readJSON(`daily/senior_${date}.json`),
    ]);
    res.json({ date, junior, senior });
  } catch (err) {
    console.error('[Admin] 트랙 상세 조회 실패:', err.message);
    res.status(500).json({ error: err.message || '트랙 상세 조회 실패' });
  }
});

router.get('/pacenotes/users', async (req, res) => {
  try {
    const { db, auth } = await import('./pipeline/src/lib/firestore.mjs');
    
    // Pace Note를 한 번이라도 사용한 유저의 전체 컬렉션 데이터 가져오기
    const userDocsSnap = await db.collection('pacenotes').get();
    const userDocs = userDocsSnap.docs;
    const debugErrors = [];
    
    // 각 유저별 최신 주차 데이터를 Chunk 단위로 병렬 조회
    const CHUNK_SIZE = 50;
    const pacersRaw = [];
    
    for (let i = 0; i < userDocs.length; i += CHUNK_SIZE) {
      const chunk = userDocs.slice(i, i + CHUNK_SIZE);
      const chunkResults = await Promise.all(
        chunk.map(async (docSnap) => {
          try {
            const uid = docSnap.id;
            const userData = docSnap.data() || {};
            const docRef = docSnap.ref;
            
            // 일자축 이관: days(신규) 우선, 없으면 weeks(레거시). 최신 활동 1건.
            const [daysSnap, weeksSnap] = await Promise.all([
              docRef.collection('days').orderBy('date', 'desc').limit(1).get(),
              docRef.collection('weeks').orderBy('weekId', 'desc').limit(1).get(),
            ]);
            const latest = !daysSnap.empty ? daysSnap.docs[0].data()
                         : !weeksSnap.empty ? weeksSnap.docs[0].data() : null;
            if (latest) {
              const lastActivity = latest.date || latest.weekId;
              const currentTasks = latest.currentPace ? latest.currentPace.length : 0;
              const completedTasks = latest.currentPace ? latest.currentPace.filter(t => t.completed).length : 0;
              
              let email = userData.email;
              if (!email) {
                try {
                  const userRec = await auth.getUser(uid);
                  email = userRec.email || '이메일 정보 없음';
                } catch (e) {
                  email = `DB 기록 없음 (에러: ${e.code || e.message})`;
                }
              }
              
              return {
                uid,
                email,
                lastActivity,
                currentTasks,
                completedTasks
              };
            }
          } catch (e) {
            console.error(`Error fetching for uid ${docRef.id}:`, e);
            debugErrors.push({ uid: docRef.id, error: e.message });
          }
          return null;
        })
      );
      pacersRaw.push(...chunkResults);
    }
    

    
    const pacers = pacersRaw.filter(p => p !== null);
    
    // 접속 주차 최신순 정렬, 주차가 같으면 이메일 오름차순
    pacers.sort((a, b) => {
      if (b.lastActivity !== a.lastActivity) {
        return String(b.lastActivity).localeCompare(String(a.lastActivity));
      }
      return a.email.localeCompare(b.email);
    });
    
    res.json({ pacers, debug: { totalDocs: userDocs.length, innerErrors: debugErrors } });
  } catch (err) {
    console.error('[Admin API] Pacers Fetch Error:', err);
    res.status(500).json({ error: `Pace Note 사용자 조회 실패: ${err.message}` });
  }
});

router.get('/pacenotes/insights', async (req, res) => {
  try {
    const { db } = await import('./pipeline/src/lib/firestore.mjs');
    
    // Pace Note를 한 번이라도 사용한 유저의 문서 참조 가져오기
    const userDocs = await db.collection('pacenotes').listDocuments();
    
    const CHUNK_SIZE = 50;
    const insightsNested = [];
    const debugErrors = [];
    
    for (let i = 0; i < userDocs.length; i += CHUNK_SIZE) {
      const chunk = userDocs.slice(i, i + CHUNK_SIZE);
      const chunkResults = await Promise.all(
        chunk.map(async (docRef) => {
          let userTasks = [];
          let poolPicks = [];
          try {
            // 일자축 이관: days(신규)+weeks(레거시) 병합 집계
            const [daysSnap, weeksSnap] = await Promise.all([
              docRef.collection('days').orderBy('date', 'desc').limit(10).get(),
              docRef.collection('weeks').orderBy('weekId', 'desc').limit(10).get(),
            ]);
            const periodDocs = [
              ...daysSnap.docs.map(d => ({ period: d.data().date, data: d.data(), createdAt: d.data().createdAt || d.createTime?.toDate()?.toISOString() })),
              ...weeksSnap.docs.map(d => ({ period: d.data().weekId, data: d.data(), createdAt: d.data().createdAt || d.createTime?.toDate()?.toISOString() })),
            ];
            periodDocs.forEach(({ period, data, createdAt }) => {
              (data.currentPace || []).forEach(task => {
                if (task.id?.startsWith('custom-')) {
                  userTasks.push({
                    period,
                    title: task.title,
                    completed: task.completed,
                    createdAt: createdAt || new Date().toISOString()
                  });
                } else {
                  poolPicks.push({ id: task.id, completed: task.completed });
                }
              });
            });
          } catch (e) {
            console.error(`Error fetching insights for uid ${docRef.id}:`, e);
            debugErrors.push({ uid: docRef.id, error: e.message });
          }
          return { userTasks, poolPicks };
        })
      );
      insightsNested.push(...chunkResults);
    }
    
    let customTasks = insightsNested.flatMap(r => r.userTasks);
    let allPoolPicks = insightsNested.flatMap(r => r.poolPicks);
    
    // 생성일 기준 최신순 정렬
    customTasks.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    
    // 추천 풀 통계 집계
    const poolStats = {};
    allPoolPicks.forEach(p => {
      if (!poolStats[p.id]) poolStats[p.id] = { picks: 0, clears: 0 };
      poolStats[p.id].picks += 1;
      if (p.completed) poolStats[p.id].clears += 1;
    });
    
    // 최신 100개만 반환
    res.json({ 
      insights: customTasks.slice(0, 100), 
      poolStats,
      debug: { totalDocs: userDocs.length, innerErrors: debugErrors } 
    });
  } catch (err) {
    console.error('[Admin API] Insights Fetch Error:', err);
    res.status(500).json({ error: '인사이트 조회 실패' });
  }
});

// ─── AI 추천 풀 (Pace Note Pool) 관리 ──────────────────────────────

router.get('/pacenotes/pool', async (req, res) => {
  try {
    const { db } = await import('./pipeline/src/lib/firestore.mjs');
    const doc = await db.collection('config').doc('pacenote_daily_pool').get();
    let pool = doc.exists ? (doc.data().pool || []) : [];
    let meta = doc.exists ? { lastRunLog: doc.data().lastRunLog, lastRunTime: doc.data().lastRunTime } : {};
    
    // 최초 진입 시 데이터베이스가 비어있다면, 기존 하드코딩된 15개 추천 항목으로 자동 시딩(마이그레이션)
    if (pool.length === 0) {
      const AI_RECOMMENDATION_POOL = [
        { id: 'rec-1', title: '아침 출근 전 30분 동안 온전히 나를 위한 명상하기', category: 'Mindset', color: '#34D399', isActive: true },
        { id: 'rec-2', title: '이번 주 배운 내용을 바탕으로 링크드인에 인사이트 짧게 공유하기', category: 'Branding', color: '#60A5FA', isActive: true },
        { id: 'rec-3', title: '스마트폰을 끄고 1시간 동안 종이책이나 긴 호흡의 아티클 읽기', category: 'Deep Work', color: '#FBBF24', isActive: true },
        { id: 'rec-4', title: '관심 있는 분야의 오프라인 네트워킹 모임 찾아보기', category: 'Networking', color: '#A78BFA', isActive: true },
        { id: 'rec-5', title: '평소 쓰지 않던 새로운 AI 툴 1가지 테스트해보고 후기 남기기', category: 'AI & Future', color: '#22D3EE', isActive: true },
        { id: 'rec-6', title: '이번 주 나의 업무 프로세스 중 비효율적인 부분 1개 개선하기', category: 'Productivity', color: '#F472B6', isActive: true },
        { id: 'rec-7', title: '10년 뒤 나의 커리어 모습을 상상하며 한 페이지 에세이 작성하기', category: 'Vision', color: '#A5B4FC', isActive: true },
        { id: 'rec-8', title: '업무와 무관한 완전히 새로운 주제의 다큐멘터리 시청하기', category: 'Inspiration', color: '#FCD34D', isActive: true },
        { id: 'rec-9', title: '이번 주 감사했던 일 3가지를 적고 주변 사람에게 표현하기', category: 'Mindset', color: '#34D399', isActive: true },
        { id: 'rec-10', title: '책상과 작업 환경을 완전히 새롭게 정리정돈하기', category: 'Environment', color: '#9CA3AF', isActive: true },
        { id: 'rec-11', title: '이번 주 가장 어려웠던 문제에 대해 왜?를 3번 반복하며 회고하기', category: 'Problem Solving', color: '#FB923C', isActive: true },
        { id: 'rec-12', title: '평소 연락하지 않던 동료나 멘토에게 먼저 커피챗 제안하기', category: 'Networking', color: '#A78BFA', isActive: true },
        { id: 'rec-13', title: '이번 주 알게 된 새로운 영단어나 비즈니스 용어 5개 완벽히 암기하기', category: 'Learning', color: '#60A5FA', isActive: true },
        { id: 'rec-14', title: '잠들기 전 내일 가장 먼저 처리할 핵심 목표 1가지 적어두기', category: 'Productivity', color: '#F472B6', isActive: true },
        { id: 'rec-15', title: '가벼운 산책을 하며 팟캐스트나 오디오북 청취하기', category: 'Health', color: '#4ADE80', isActive: true }
      ];
      pool = AI_RECOMMENDATION_POOL;
      await db.collection('config').doc('pacenote_daily_pool').set({
        pool,
        updatedAt: new Date().toISOString()
      }, { merge: true });
    }

    res.json({ pool, meta });
  } catch (err) {
    console.error('[Admin API] Pool Fetch Error:', err);
    res.status(500).json({ error: '추천 풀 조회 실패' });
  }
});

router.put('/pacenotes/pool', async (req, res) => {
  try {
    const { pool } = req.body;
    if (!Array.isArray(pool)) {
      return res.status(400).json({ error: 'pool 배열이 필요합니다.' });
    }
    const { db } = await import('./pipeline/src/lib/firestore.mjs');
    await db.collection('config').doc('pacenote_daily_pool').set({
      pool,
      updatedAt: new Date().toISOString()
    }, { merge: true });
    res.json({ success: true, pool });
  } catch (err) {
    console.error('[Admin API] Pool Update Error:', err);
    res.status(500).json({ error: '추천 풀 업데이트 실패' });
  }
});

// ─── 관리자 CRUD (super_admin 전용) ──────────────

router.get('/admins', requireSuperAdmin, async (req, res) => {
  try {
    const { auth } = await import('./pipeline/src/lib/firestore.mjs');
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

router.post('/admins', requireSuperAdmin, async (req, res) => {
  const { email, password, displayName, role } = req.body;
  
  if (typeof email !== 'string' || typeof password !== 'string' || 
      typeof displayName !== 'string' || typeof role !== 'string') {
    return res.status(400).json({ error: 'Invalid input types' });
  }

  if (!email || !password || !role) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  try {
    if (password.length < 8) return res.status(400).json({ error: '비밀번호는 8자 이상이어야 합니다' });
    const assignedRole = role === 'super_admin' ? 'super_admin' : 'admin';
    const { auth } = await import('./pipeline/src/lib/firestore.mjs');
    const userRecord = await auth.createUser({
      email, password, displayName: displayName || '', emailVerified: true,
    });
    await upsertAdmin(email, assignedRole);
    console.log(`[Admin CRUD] Created: ${email} (${assignedRole})`);
    res.json({
      success: true,
      admin: { uid: userRecord.uid, email, displayName: userRecord.displayName || '',
        role: assignedRole, createdAt: userRecord.metadata.creationTime },
    });
  } catch (err) {
    console.error('[Admin CRUD] Create:', err.message);
    if (err.code === 'auth/email-already-exists') return res.status(409).json({ error: '이미 존재하는 이메일입니다' });
    if (err.code === 'auth/invalid-email') return res.status(400).json({ error: '유효하지 않은 이메일 형식입니다' });
    const hint = authPermissionHint(err);
    if (hint) return res.status(500).json({ error: hint });
    res.status(500).json({ error: `관리자 생성 실패: ${err.message}` });
  }
});

router.put('/admins/:uid', requireSuperAdmin, async (req, res) => {
  const { uid } = req.params;
  const { role, displayName, password, email } = req.body;

  if ((role !== undefined && typeof role !== 'string') || 
      (displayName !== undefined && typeof displayName !== 'string') || 
      (password !== undefined && typeof password !== 'string') ||
      (email !== undefined && typeof email !== 'string')) {
    return res.status(400).json({ error: 'Invalid input types' });
  }

  try {
    const { auth } = await import('./pipeline/src/lib/firestore.mjs');
    const existing = await auth.getUser(uid);
    const oldEmail = existing.email;
    const updateData = {};
    if (email && email !== oldEmail) updateData.email = email;
    if (password) updateData.password = password;
    if (displayName !== undefined) updateData.displayName = displayName;
    if (Object.keys(updateData).length === 0 && !role) {
      return res.status(400).json({ error: '변경할 내용이 없습니다' });
    }
    if (Object.keys(updateData).length > 0) await auth.updateUser(uid, updateData);
    if (email && email !== oldEmail) {
      await removeAdmin(oldEmail);
      await upsertAdmin(email, role || 'admin');
    } else if (role) {
      await upsertAdmin(oldEmail, role);
    }
    const updated = await auth.getUser(uid);
    console.log(`[Admin CRUD] Updated: ${updated.email}`);
    res.json({ success: true, admin: { uid, email: updated.email, displayName: updated.displayName || '' } });
  } catch (err) {
    console.error('[Admin CRUD] Update:', err.message);
    if (err.code === 'auth/user-not-found') return res.status(404).json({ error: '관리자를 찾을 수 없습니다' });
    if (err.code === 'auth/email-already-exists') return res.status(409).json({ error: '이미 사용 중인 이메일입니다' });
    const hint = authPermissionHint(err);
    if (hint) return res.status(500).json({ error: hint });
    res.status(500).json({ error: `관리자 수정 실패: ${err.message}` });
  }
});

router.delete('/admins/:uid', requireSuperAdmin, async (req, res) => {
  try {
    const { uid } = req.params;
    const { auth } = await import('./pipeline/src/lib/firestore.mjs');
    const target = await auth.getUser(uid);
    if (target.email === req.adminUser.email) {
      return res.status(403).json({ error: '본인 계정은 삭제할 수 없습니다' });
    }
    const adminMap = await getAdminMap();
    if (Object.keys(adminMap).length <= 1) {
      return res.status(403).json({ error: '마지막 관리자는 삭제할 수 없습니다' });
    }
    await auth.deleteUser(uid);
    await removeAdmin(target.email);
    console.log(`[Admin CRUD] Deleted: ${target.email}`);
    res.json({ success: true, deleted: target.email });
  } catch (err) {
    console.error('[Admin CRUD] Delete:', err.message);
    if (err.code === 'auth/user-not-found') return res.status(404).json({ error: '관리자를 찾을 수 없습니다' });
    const hint = authPermissionHint(err);
    if (hint) return res.status(500).json({ error: hint });
    res.status(500).json({ error: `관리자 삭제 실패: ${err.message}` });
  }
});

// ─── Builder's Log (AI & Security Pipeline) ──────────────
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

router.get('/builderslog/meta', async (req, res) => {
  try {
    const metaPath = path.join(__dirname, 'src', 'data', 'buildersLogMeta.json');
    if (!fs.existsSync(metaPath)) return res.json({ meta: [] });
    const data = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    res.json({ meta: data });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: '메타데이터 조회 실패' });
  }
});

// ─── 서비스 문서 인라인 수정 (GitHub 커밋 = 버전 이력) ──────────────────
// 저장 = docs/**.md 1파일을 GitHub main에 커밋. 매 수정이 곧 커밋 1건이라
// 별도 히스토리 저장소 없이 listCommits({path})로 콘텐츠별 이력을 제공한다.

/* 내부 문서(docs/)용 — 발행물보다 좁다. 명세표가 판정 기호로 쓰는 단색 조판 기호
   (`★ ❖ ✦ ✓ ✗ ☐ ☑`)와 화살표는 통과시키고 컬러 이모지만 막는다.
   규범: docs/builders-log/publishing_guide.md §6 (2026-11-03 docs 예외 철회) */
const DOCS_EMOJI = /\p{Extended_Pictographic}️|\p{Emoji_Presentation}|[\u{1F300}-\u{1FAFF}]|[\u{1F1E6}-\u{1F1FF}]/u;

// 시크릿 패턴은 src/data/secretPatterns.mjs가 단일 소스(SSOT)다.
// 로컬 git 훅(ci/secret-scan.mjs)과 동일 집합을 공유해야 탐지 강도가 갈리지 않는다.
// 배치 근거: src/data/ 는 Dockerfile이 컨테이너로 복사하는 경로다(ci/ 는 아니다).
const DOC_SECRET_PATTERNS = SECRET_PATTERNS.map((p) => p.re);

// public 저장소에 존재해서는 안 되는 문서 경로.
// Candela 전략·백테스트·계좌 관련 문서는 candela-worker(private)에서만 관리한다.
const DOC_PATH_DENYLIST = [
  'docs/candela/private/',
];

function isDocPathSafe(p) {
  return typeof p === 'string'
    && p.startsWith('docs/')
    && p.endsWith('.md')
    && !p.includes('..')
    && !p.includes('\\')
    && !p.includes('\0')
    && !DOC_PATH_DENYLIST.some((deny) => p.startsWith(deny));
}

router.post('/docs/save', async (req, res) => {
  try {
    const { path: relPath, content, summary } = req.body || {};
    if (!isDocPathSafe(relPath)) return res.status(400).json({ error: '허용되지 않은 문서 경로입니다. (docs/**.md 만 가능)' });
    if (typeof content !== 'string' || !content.trim()) return res.status(400).json({ error: '본문이 비어 있습니다.' });
    if (content.length > 500_000) return res.status(400).json({ error: '본문이 너무 큽니다(500KB 초과).' });

    for (const re of DOC_SECRET_PATTERNS) {
      if (re.test(content)) return res.status(400).json({ error: '보안 위반: 민감 정보(Secret) 패턴이 발견되어 저장이 차단되었습니다.' });
    }

    /* 이모지 금지 — 시크릿 스캐너와 같은 자리에서 본다. 커밋된 뒤 빌드(design-check
       docsEmojiGate)가 깨지는 것보다 여기서 막고 글리프를 알려주는 것이 싸다. */
    const emojiHit = content.match(DOCS_EMOJI);
    if (emojiHit) {
      const line = content.slice(0, content.indexOf(emojiHit[0])).split('\n').length;
      return res.status(400).json({ error: `규범 위반: 내부 문서에 이모지를 쓰지 않습니다 — ${line}행 "${emojiHit[0]}". 의미를 지닌 글리프는 단어로 바꿔 주세요 (publishing_guide §6).` });
    }

    const editor = req.adminUser?.email || 'unknown';
    const cleanSummary = (summary || '텍스트 수정').toString().replace(/[\r\n]+/g, ' ').trim().slice(0, 80) || '텍스트 수정';
    const commitMessage = `docs(edit): ${relPath.replace(/^docs\//, '')} — ${cleanSummary} [${editor}]`;

    const githubToken = process.env.GITHUB_TOKEN?.trim();
    if (!githubToken) {
      // 로컬 fallback: 직접 파일 쓰기
      fs.writeFileSync(path.join(__dirname, relPath), content, 'utf-8');
      return res.json({ success: true, local: true, editor, message: '로컬 환경에 저장되었습니다 (GITHUB_TOKEN 없음).' });
    }

    const { Octokit } = await import('@octokit/rest');
    const octokit = new Octokit({ auth: githubToken });
    const owner = 'matthewshim', repo = 'PriSincera', branch = 'main';

    const ref = await octokit.rest.git.getRef({ owner, repo, ref: `heads/${branch}` });
    const baseSha = ref.data.object.sha;
    const baseCommit = await octokit.rest.git.getCommit({ owner, repo, commit_sha: baseSha });
    const blob = await octokit.rest.git.createBlob({ owner, repo, content, encoding: 'utf-8' });
    const newTree = await octokit.rest.git.createTree({
      owner, repo, base_tree: baseCommit.data.tree.sha,
      tree: [{ path: relPath, mode: '100644', type: 'blob', sha: blob.data.sha }],
    });
    const newCommit = await octokit.rest.git.createCommit({
      owner, repo, message: commitMessage, tree: newTree.data.sha, parents: [baseSha],
    });
    await octokit.rest.git.updateRef({ owner, repo, ref: `heads/${branch}`, sha: newCommit.data.sha });

    res.json({
      success: true,
      sha: newCommit.data.sha.slice(0, 7),
      editor,
      message: 'GitHub main에 커밋되었습니다. 배포(재빌드) 반영까지 약 3~4분 소요됩니다.',
    });
  } catch (err) {
    console.error('[ServiceDocs] save error:', err);
    res.status(500).json({ error: `문서 저장 중 오류가 발생했습니다: ${err.message}` });
  }
});

router.get('/docs/history', async (req, res) => {
  try {
    const relPath = req.query.path;
    if (!isDocPathSafe(relPath)) return res.status(400).json({ error: '허용되지 않은 문서 경로입니다.' });

    const githubToken = process.env.GITHUB_TOKEN?.trim();
    if (!githubToken) return res.json({ history: [], local: true });

    const limit = Math.min(parseInt(req.query.limit, 10) || 20, 50);
    const { Octokit } = await import('@octokit/rest');
    const octokit = new Octokit({ auth: githubToken });
    const r = await octokit.rest.repos.listCommits({
      owner: 'matthewshim', repo: 'PriSincera', path: relPath, per_page: limit,
    });

    const history = r.data.map(c => {
      const firstLine = (c.commit.message || '').split('\n')[0];
      const editorMatch = firstLine.match(/\[([^\]]+)\]\s*$/);
      const editor = editorMatch ? editorMatch[1] : (c.commit.author?.name || '—');
      const summary = firstLine
        .replace(/^docs\(edit\):\s*/, '')
        .replace(/^[^—]*—\s*/, '')       // "경로 — " 접두 제거
        .replace(/\s*\[[^\]]+\]\s*$/, '') // 편집자 태그 제거
        .trim() || firstLine;
      return {
        sha: c.sha.slice(0, 7),
        summary,
        editor,
        date: c.commit.author?.date || c.commit.committer?.date || null,
        url: c.html_url,
      };
    });
    res.json({ history });
  } catch (err) {
    console.error('[ServiceDocs] history error:', err);
    res.status(500).json({ error: `이력 조회 중 오류가 발생했습니다: ${err.message}` });
  }
});

/* 범용 AI 완역 — 한국어 원문을 en·ja로 옮긴다.
   2026-11-27에 `/builderslog/translate`에서 이름을 바꿨다: 아티클 퍼블리싱을 걷어낼 때
   이 엔드포인트가 Builder's Log 전용으로 보여 함께 지워질 뻔했는데, 실제 소비자는
   **PaceNote 미션 풀**의 다국어 입력(`handlePoolAiTranslate`)이다. 이름이 소비자를
   가리키지 않으면 다음 정리에서 또 같은 함정에 걸린다. */
router.post('/ai/translate', async (req, res) => {
  try {
    const { title, subtitle, description, markdown } = req.body;
    if (!process.env.GEMINI_API_KEY) {
      return res.status(400).json({ error: 'GEMINI_API_KEY가 설정되지 않아 완역을 기동할 수 없습니다.' });
    }

    const prompt = `
너는 PriSincera의 다국어 번역 전문가이자 전문 테크니컬 라이터야.
전달된 한국어 원문 텍스트들(Title, Subtitle, Description, Markdown 본문)을 분석하여, 다음을 수행해:
1. 의미를 정확하게 유지하면서 전문적이고 세련된 영어(en) 및 일본어(ja)로 완역해.
2. 마크다운 본문의 경우, 마크다운 서식(H2, H3, Blockquote, bold, code 등)을 그대로 완벽하게 보존해야 해.
3. **이모지를 쓰지 마라.** 원문에 없는 이모지를 번역문에 추가하지 말고, 원문에 있다면 번역문에서는 빼라. 발행 아티클은 3개 로케일 모두 이모지를 쓰지 않는다(docs/builders-log/publishing_guide.md §6). 화살표는 딩뱃(➡️·➔)이 아니라 '→'(U+2192)로 통일해라.

반드시 아래 JSON 형식으로만 응답해 (Markdown code block 표시 없이 순수 JSON 문자열만 출력):
{
  "en": {
    "title": "translated title in English",
    "subtitle": "translated subtitle in English",
    "description": "translated description in English",
    "markdown": "translated markdown body in English with all format preserved"
  },
  "ja": {
    "title": "日本語に翻訳されたタイトル",
    "subtitle": "日本語に翻訳されたサブタイトル",
    "description": "日本語に翻訳された説明文",
    "markdown": "日本語に翻訳されたマークダウン本文（すべてのフォーマットを維持）"
  }
}

[번역 대상 한국어 원문]
- Title: ${title || ''}
- Subtitle: ${subtitle || ''}
- Description: ${description || ''}
${markdown ? `- Markdown:\n${markdown}` : ''}
`;

    const { GoogleGenerativeAI } = await import('@google/generative-ai');
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    /* 후보군은 pipeline/src/lib/gemini.mjs 가 정본이다. 여기에 리터럴로 복제해 두면
       갈라진다 — 2026-12-01 에 실제로 갈라졌다. 파이프라인 쪽은 고쳐지고 이 버튼만
       상시 503 인 1순위 모델을 계속 때려서 절반 확률로 실패했다. */
    const { GEMINI_MODELS } = await import('./pipeline/src/lib/gemini.mjs');
    const modelsToTry = GEMINI_MODELS;
    let resultText = null;
    let errors = [];

    const { recordAiCall, recordAiFailure } = await import('./pipeline/src/lib/ai-usage.mjs');

    for (const modelName of modelsToTry) {
      try {
        const model = genAI.getGenerativeModel({
          model: modelName,
          /* 완역은 3개 로케일 × 마크다운 본문이라 기본 출력 상한으로는 잘린다.
             2.5-flash 는 사고 토큰이 이 예산을 먼저 먹는다(gemini.mjs 주석 참조).
             아래 repairJSONBackslashes 복구 경로가 그 흔적이다. */
          generationConfig: { responseMimeType: "application/json", maxOutputTokens: 8192 }
        });
        /* 호출 앞에서 센다 — 한도는 요청으로 소모되므로, 응답을 못 받아도 태워졌다(G3) */
        await recordAiCall('gemini', { model: modelName, caller: 'admin-translate' });
        const response = await model.generateContent(prompt);
        resultText = response.response.text();
        if (resultText) break;
      } catch (err) {
        console.warn(`[AI Translate] Model ${modelName} failed:`, err.message);
        errors.push(`[${modelName}]: ${err.message}`);
        await recordAiFailure('gemini', { model: modelName, reason: err.message });
      }
    }

    if (!resultText) {
      return res.status(500).json({ error: `AI 완역 호출에 실패했습니다: ${errors.join(', ')}` });
    }

    resultText = resultText.replace(/^```(json)?\n?/i, '').replace(/```$/i, '').trim();

    try {
      const parsed = JSON.parse(resultText);
      res.json(parsed);
    } catch (parseError) {
      try {
        const recoveredText = repairJSONBackslashes(resultText);
        const parsed = JSON.parse(recoveredText);
        res.json(parsed);
      } catch (recoveryError) {
        console.error('[BuildersLog Translate] JSON parse failed:', resultText);
        res.status(500).json({ error: `JSON 파싱에 실패했습니다: ${parseError.message}` });
      }
    }
  } catch (err) {
    console.error('[BuildersLog Translate] Error:', err);
    res.status(500).json({ error: `서버 내부 에러: ${err.message}` });
  }
});

/* 섹션별 조회수 집계 읽기 — server.mjs 의 VIEW_COLLECTIONS 와 짝이다.
   새 섹션을 거기에 추가하면 여기 라우트도 한 줄 추가한다. */
async function readViewStats(collection, res, label) {
  try {
    const { db } = await import('./pipeline/src/lib/firestore.mjs');
    const { kstDates, viewsOn, viewSeries } = await import('./src/data/viewSeries.mjs');
    const snapshot = await db.collection(collection).get();
    const stats = {};
    /* 최근 30일(KST, 오늘 포함) — 화면이 14일/30일로 자른다. 날짜 값은 중첩 dailyViews 와
       구 평면 필드 "dailyViews.<날짜>" 를 더한다(위 결함의 전환기 데이터). 오늘 값(daily)도 같은 규칙. */
    const dates = kstDates(30);
    const today = dates[dates.length - 1];
    snapshot.forEach(doc => {
      const data = doc.data();
      stats[doc.id] = {
        total: data.totalViews || data.views || 0,
        daily: viewsOn(data, today),
        series: viewSeries(data, dates),
      };
    });
    res.json(stats);
  } catch (err) {
    console.error(`[Admin API] ${label} stats fetch error:`, err);
    res.status(500).json({ error: `Failed to fetch ${label} stats` });
  }
}

/* ── 배치 잡 실행 이력 (G2) ───────────────────────────────────────────────
   잡 7종의 성공·실패가 각자 stdout 으로 흩어져 있어 "오늘 다 돌았나"에 답할 수
   없었다. pipeline/src/lib/job-run.mjs 가 (잡, KST날짜) 한 칸씩 적고, 여기서 읽는다.
   **기록이 없는 잡은 숨기지 않고 'none' 으로 돌려준다** — 안 도는 잡이 화면에서
   보여야 은퇴시킬지 판단할 수 있다. **그 판단이 실제로 일어났다** — monitor 는
   2026-11-30 에 은퇴했다. G2 가 "7개월간 100% 실패" 를 보여줬고(시크릿이 생성일부터
   깨져 있었다), 그동안 아무도 아쉬워하지 않았다는 사실이 근거가 됐다. 추정이 아니라
   기록으로 지웠다. */
const KNOWN_JOBS = [
  { job: 'collector', label: '수집' },
  { job: 'tech-composer', label: '테크 트랙' },
  { job: 'study-composer', label: '학습 생성' },
  { job: 'pacenote-composer', label: '페이스노트' },
  { job: 'composer', label: '다이제스트 발송' },
  { job: 'waymark-nudge', label: 'Waymark 넛지' },
];

router.get('/jobs/runs', async (req, res) => {
  const days = Math.min(Math.max(parseInt(req.query.days, 10) || 14, 1), 60);
  const kst = (d) => new Date(d.getTime() + 9 * 60 * 60 * 1000).toISOString().split('T')[0];
  const today = new Date();
  const dates = Array.from({ length: days }, (_, i) =>
    kst(new Date(today.getTime() - (days - 1 - i) * 86400000)));

  try {
    const { db } = await import('./pipeline/src/lib/firestore.mjs');
    const snap = await db.collection('job_runs').where('date', '>=', dates[0]).get();
    const byKey = {};
    snap.forEach((doc) => { const d = doc.data(); byKey[`${d.job}__${d.date}`] = d; });

    res.json({
      days: dates,
      jobs: KNOWN_JOBS.map(({ job, label }) => {
        const cells = dates.map((date) => {
          const r = byKey[`${job}__${date}`];
          if (!r) return { date, status: 'none' };
          return {
            date,
            status: r.status || 'none',
            runs: r.runs || 0,
            failures: r.failures || 0,
            error: r.error || null,
            /* '돌긴 했으나 내용이 기본값' — 건수까지 보낸다. 1/22 와 16/22 는 다르다 */
            degraded: r.degraded || null,
            degradedCount: r.degradedCount || 0,
          };
        });
        const last = [...cells].reverse().find((c) => c.status !== 'none') || null;
        return { job, label, cells, last, everRan: Boolean(last) };
      }),
    });
  } catch (err) {
    console.error('[Admin API] job runs fetch error:', err);
    /* 조회 실패와 '기록 없음'은 다르다 — 화면이 둘을 구별할 수 있게 플래그를 준다. */
    res.status(200).json({
      days: dates, unavailable: true, error: err.message,
      jobs: KNOWN_JOBS.map(({ job, label }) => ({
        job, label, cells: dates.map((date) => ({ date, status: 'none' })), last: null, everRan: false,
      })),
    });
  }
});

/* ── AI 한도 사용량 (G3) — 대시보드 Q5 ────────────────────────────────────
   무료 티어 소진은 서비스가 **조용히 멈추는** 방식이라, 소진 뒤에 알면 늦다.

   [한도는 참고치다] 아래 limit 은 **우리가 관측할 수 없는 수**다 — 제공자 계정의
   잔량 API 가 없어서 공표된 무료 티어 값을 적어 둔 것이고, 제공자가 바꾸면 틀린다.
   화면은 '사용 N회 / 참고 한도 M' 으로 읽히게 해야 하며, 비율을 단정적으로 쓰면
   거짓 안심을 준다. 실제로 쓸모 있는 신호는 **추세와 byCaller(범인)** 다.

   [Firestore 는 없다] 의도적이다 — 읽기 호출부가 수십 곳이라 단일 병목이 없고,
   일부만 센 수를 '사용량'으로 띄우면 하한을 실측으로 오독하게 된다. GCP 콘솔 링크로
   내렸다. 사유 정본: pipeline/src/lib/ai-usage.mjs 머리말 */
const AI_PROVIDERS = [
  { provider: 'gemini', label: 'Gemini (파이프라인·완역)', limit: 1500, limitNote: '일 1,500 (무료 티어 공표값)' },
  { provider: 'groq',   label: 'Groq (Waymark 체험 AI)',   limit: null, limitNote: '계정 한도 비공개 — 추세로 본다' },
];

/* 2026-11-30 `/ai/usage` → `/quota/usage` 개명. Firestore 한도까지 답하게 되면서
   **이름이 쓰임보다 좁아졌다** — §10-5 가 적은 사슬이고, 같은 실수를 어제 내 지표
   이름(`raw-rgba-offpalette`)에서도 했다. 이 엔드포인트가 답하는 것은 Q5 전체다. */
router.get('/quota/usage', async (req, res) => {
  const days = Math.min(Math.max(parseInt(req.query.days, 10) || 14, 1), 60);
  const kst = (d) => new Date(d.getTime() + 9 * 60 * 60 * 1000).toISOString().split('T')[0];
  const today = new Date();
  const dates = Array.from({ length: days }, (_, i) =>
    kst(new Date(today.getTime() - (days - 1 - i) * 86400000)));

  const empty = AI_PROVIDERS.map((p) => ({
    ...p, cells: dates.map((date) => ({ date, calls: 0, failures: 0 })),
    total: 0, totalFailures: 0, byCaller: {}, byModel: {}, lastFailReason: null,
    lastFailAt: null, lastAt: null, lastFailures: 0, everCalled: false,
  }));

  try {
    const { db } = await import('./pipeline/src/lib/firestore.mjs');
    const { AI_TRIAL, COLLECTIONS: WM } = await import('./src/data/waymarkModel.mjs');

    const { getFirestoreUsage } = await import('./pipeline/src/lib/gcp-metrics.mjs');
    /* Firestore 사용량은 **Cloud Monitoring 이 센 것**을 읽는다 — 앱 계측이 아니다.
       실패해도 던지지 않으므로 Promise.all 에 넣어도 나머지를 죽이지 않는다. */
    const [usageSnap, trialSnap, firestore] = await Promise.all([
      db.collection('ai_usage').where('date', '>=', dates[0]).get(),
      db.collection(WM.aiUsage).get(),
      getFirestoreUsage(),
    ]);

    const byKey = {};
    usageSnap.forEach((doc) => { const d = doc.data(); byKey[`${d.provider}__${d.date}`] = d; });

    const providers = AI_PROVIDERS.map((p) => {
      const cells = dates.map((date) => {
        const r = byKey[`${p.provider}__${date}`];
        return { date, calls: (r && r.calls) || 0, failures: (r && r.failures) || 0 };
      });
      /* byCaller·byModel 은 창 전체 합산이다 — 하루치만 보면 범인이 안 보인다 */
      const agg = (field) => dates.reduce((acc, date) => {
        const r = byKey[`${p.provider}__${date}`];
        for (const [k, v] of Object.entries((r && r[field]) || {})) acc[k] = (acc[k] || 0) + v;
        return acc;
      }, {});
      const last = [...dates].reverse().map((d) => byKey[`${p.provider}__${d}`]).find(Boolean) || null;
      return {
        ...p, cells,
        total: cells.reduce((s, c) => s + c.calls, 0),
        totalFailures: cells.reduce((s, c) => s + c.failures, 0),
        byCaller: agg('byCaller'), byModel: agg('byModel'),
        /* 사유만 내보내면 "언제"가 없다 — 수정이 끝난 뒤에도 묵은 503 이 현재형으로
           읽힌다(2026-12-01 오너 지적). ai-usage 는 lastFailAt 을 처음부터 적고 있었고
           여기 한 줄에서만 버려지고 있었다. */
        lastFailReason: (last && last.lastFailReason) || null,
        lastFailAt: (last && last.lastFailAt) || null,
        /* 복구 판정 재료(2026-12-08) — 같은 last 문서의 마지막 시도 시각과 그날 실패 수.
           lastAt > lastFailAt 이면 실패 뒤에 또 시도했고 그 시도는 실패로 끝나지 않았다.
           판정은 화면(src/components/admin/quotaFail.mjs)이 한다 */
        lastAt: (last && last.lastAt) || null,
        lastFailures: (last && last.failures) || 0,
        everCalled: cells.some((c) => c.calls > 0),
      };
    });

    /* 체험 캡은 **사용자별**이다 — 서비스 총량이 아니라 '캡에 몰린 사람이 있나'가
       물음이다. 캡에 닿은 체험자는 조용히 AI 를 못 쓰게 되고 그건 이탈 신호다. */
    const now = Date.now();
    let users = 0, active = 0, nearCap = 0, exhausted = 0, usedSum = 0;
    trialSnap.forEach((doc) => {
      users++;
      const d = doc.data();
      const psMs = d.periodStart && d.periodStart.toMillis ? d.periodStart.toMillis() : null;
      const windowActive = psMs !== null && (now - psMs) < AI_TRIAL.periodMs;
      const used = windowActive ? (d.trialCallsUsed || 0) : 0;
      if (windowActive) active++;
      usedSum += used;
      if (used >= AI_TRIAL.cap) exhausted++;
      else if (used >= AI_TRIAL.cap * 0.8) nearCap++;
    });

    res.json({
      days: dates, providers, firestore,
      trial: { cap: AI_TRIAL.cap, periodDays: AI_TRIAL.periodMs / 86400000, users, active, nearCap, exhausted, usedSum },
    });
  } catch (err) {
    console.error('[Admin API] ai usage fetch error:', err);
    /* 조회 실패와 '호출 없음'은 다르다 — /jobs/runs 와 같은 규약(플래그) */
    res.status(200).json({ days: dates, unavailable: true, error: err.message, providers: empty, trial: null, firestore: null });
  }
});

/* 「ReLearn이 쓰이고 있나」(2026-12-08) — 대시보드의 '최근 데일리 발송 추이' 자리.
   GA4 Data API(런타임 SA = 속성 뷰어)로 ReLearn 루프와 메일 유입을 읽고, 구독자는 기존 DB 에서 센다.
   - 30일을 한 번에 준다. 14/30 전환은 클라이언트가 자른다. 다만 기간 내 '서로 다른 사람 수'는
     더할 수 없어 14·30·직전14·직전30 을 따로 질의한 값을 함께 준다(ga4-relearn.mjs).
   - GA4 와 구독자는 **서로 독립**이다 — GA4 가 실패해도 구독자 칸은 채운다. 실패는 200 + 플래그
     (/jobs/runs·/quota/usage 와 같은 규약: 조회 실패와 '0명'은 다르다).
   - 성공한 응답만 10분 메모리 캐시한다 — GA4 쿼터 보호. 실패는 캐시하지 않는다(권한 반영 직후 재시도). */
const RELEARN_CACHE_MS = 10 * 60 * 1000;
let relearnCache = null;   // { at, body }

router.get('/relearn/activity', async (req, res) => {
  if (relearnCache && Date.now() - relearnCache.at < RELEARN_CACHE_MS) {
    return res.json({ ...relearnCache.body, cachedAt: new Date(relearnCache.at).toISOString() });
  }
  const { kstDates } = await import('./src/data/viewSeries.mjs');
  const dates = kstDates(30);
  const { fetchRelearnActivity, subscriberSummary } = await import('./pipeline/src/lib/ga4-relearn.mjs');
  const [ga4Res, subRes] = await Promise.allSettled([
    fetchRelearnActivity(dates),
    import('./pipeline/src/lib/subscribers.mjs').then(({ getAllSubscribers }) => getAllSubscribers())
      .then((r) => subscriberSummary(r.subscribers || [], dates)),
  ]);
  if (ga4Res.status === 'rejected') console.error('[Admin API] relearn GA4 error:', ga4Res.reason?.message);
  if (subRes.status === 'rejected') console.error('[Admin API] relearn subscribers error:', subRes.reason?.message);
  /* 사유는 메시지만, 200자까지 — 스택·환경 정보는 내보내지 않는다(job-run 과 같은 이유) */
  const why = (r) => String(r.reason?.message || r.reason || 'unknown').slice(0, 200);
  const body = {
    days: dates,
    ga4: ga4Res.status === 'fulfilled' ? { ok: true, ...ga4Res.value } : { ok: false, error: why(ga4Res) },
    subscribers: subRes.status === 'fulfilled' ? { ok: true, ...subRes.value } : { ok: false, error: why(subRes) },
  };
  if (body.ga4.ok && body.subscribers.ok) relearnCache = { at: Date.now(), body };
  res.json(body);
});

/* GCP 가 이미 모아둔 시계열 — 우리 수집(job_runs·ai_usage·조회수)은 2026-11-29~30 에
   시작해 아직 직선이지만, Cloud Monitoring 에는 30일치가 모양을 갖고 쌓여 있다.
   특히 웹 요청수는 대시보드가 한 번도 답한 적 없는 질문("사람들이 오고 있나")이다. */
router.get('/metrics/series', async (req, res) => {
  try {
    const { getDailySeries } = await import('./pipeline/src/lib/gcp-metrics.mjs');
    res.json(await getDailySeries(req.query.days));
  } catch (err) {
    console.error('[Admin API] metrics series error:', err);
    /* 조회 실패와 '데이터 없음' 은 다르다 — 화면이 구별할 수 있게 플래그를 준다 */
    res.status(200).json({ days: 30, traffic: { label: '웹 요청수', points: [] }, firestoreRead: { label: 'Firestore 읽기', points: [] }, unavailable: true, error: err.message });
  }
});

router.get('/builderslog/stats', (req, res) => readViewStats('builderslog_stats', res, 'BuildersLog'));
router.get('/plannersview/stats', (req, res) => readViewStats('plannersview_stats', res, 'PlannersView'));

// ─── Waymark 초대제 베타 승인 관리 ───
function wmInviteHtml(locale) {
  const ko = { title: 'Waymark 체험이 열렸어요', body: '신청해 주신 Waymark 체험이 승인되었어요. 아래 버튼으로 바로 시작하실 수 있어요.', btn: '체험 시작하기' };
  const en = { title: 'Your Waymark beta access is open', body: 'Your request to try Waymark has been approved. Start now with the button below.', btn: 'Start the beta' };
  const ja = { title: 'Waymark 体験が開きました', body: 'お申し込みいただいたWaymark体験が承認されました。下のボタンからすぐに始められます。', btn: '体験を始める' };
  const L = locale === 'en' ? en : locale === 'ja' ? ja : ko;
  const url = 'https://www.prisincera.com/waymark/app';
  return '<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#1a1a1a">'
    + '<h1 style="font-size:20px;margin:0 0 12px">' + L.title + '</h1>'
    + '<p style="font-size:15px;line-height:1.6;color:#444;margin:0 0 20px">' + L.body + '</p>'
    + '<a href="' + url + '" style="display:inline-block;background:#4f46e5;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-size:15px">' + L.btn + '</a>'
    + '<p style="font-size:12px;color:#999;margin:24px 0 0">Waymark · PriSincera</p></div>';
}

// 신청/상태가 있는 waymark 사용자 목록(대기 우선)
router.get('/waymark/access', async (req, res) => {
  try {
    const { db } = await import('./pipeline/src/lib/firestore.mjs');
    const snap = await db.collection('waymark_users').get();
    const ms = (ts) => (ts && ts.toMillis ? ts.toMillis() : 0);
    const users = snap.docs.map((d) => ({ uid: d.id, ...d.data() }))
      .filter((u) => u.accessStatus)
      .map((u) => ({ uid: u.uid, email: u.email || null, accessStatus: u.accessStatus, requestedAt: ms(u.requestedAt), approvedAt: ms(u.approvedAt), inviteSentAt: ms(u.inviteSentAt), tosAgreedAt: ms(u.tosAgreedAt) }))
      .sort((a, b) => (a.accessStatus === 'pending' ? 0 : 1) - (b.accessStatus === 'pending' ? 0 : 1) || b.requestedAt - a.requestedAt);
    res.json({ users });
  } catch (err) {
    console.error('[admin] waymark access list:', err.message);
    res.status(500).json({ error: '목록을 불러오지 못했습니다.' });
  }
});

// 승인(+초대 메일 best-effort) — super_admin
router.post('/waymark/access/:uid/approve', async (req, res) => {
  if (req.adminRole !== 'super_admin') return res.status(403).json({ error: '권한이 없습니다.' });
  try {
    const { db, FieldValue } = await import('./pipeline/src/lib/firestore.mjs');
    const ref = db.collection('waymark_users').doc(req.params.uid);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: '사용자를 찾을 수 없습니다.' });
    const u = snap.data();
    await ref.set({ accessStatus: 'approved', approvedAt: FieldValue.serverTimestamp() }, { merge: true });
    let emailed = false;
    if (u.email) {
      try {
        const { sendEmail } = await import('./pipeline/src/lib/mailer.mjs');
        const loc = u.locale || 'ko';
        const subj = loc === 'en' ? 'Your Waymark beta access is open' : loc === 'ja' ? 'Waymark 体験が開きました' : 'Waymark 체험이 열렸어요';
        await sendEmail(u.email, subj, wmInviteHtml(loc));
        await ref.set({ inviteSentAt: FieldValue.serverTimestamp() }, { merge: true });
        emailed = true;
      } catch (e) { console.warn('[admin] waymark invite email fail:', e.message); }
    }
    res.json({ status: 'approved', emailed });
  } catch (err) {
    console.error('[admin] waymark approve:', err.message);
    res.status(500).json({ error: '승인 중 오류가 발생했습니다.' });
  }
});

// 거절 — super_admin
router.post('/waymark/access/:uid/reject', async (req, res) => {
  if (req.adminRole !== 'super_admin') return res.status(403).json({ error: '권한이 없습니다.' });
  try {
    const { db, FieldValue } = await import('./pipeline/src/lib/firestore.mjs');
    await db.collection('waymark_users').doc(req.params.uid).set({ accessStatus: 'rejected', rejectedAt: FieldValue.serverTimestamp() }, { merge: true });
    res.json({ status: 'rejected' });
  } catch (err) {
    console.error('[admin] waymark reject:', err.message);
    res.status(500).json({ error: '거절 중 오류가 발생했습니다.' });
  }
});

export default router;
