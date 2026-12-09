/**
 * PriSincera Web Server — Express + GCS/Firestore
 * 
 * Cloud Run deployment.
 * - Serves static files from dist/
 * - Subscriber management via Firestore (GCS fallback)
 * - GCS daily JSON proxy (authenticated)
 * - Admin API (Firebase Auth protected)
 * - SPA fallback for client-side routing
 */
import express from 'express';
import { readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import adminRouter from './admin-api.mjs';
import studyRouter from './study-api.mjs';
import pacenoteRouter from './pacenote-api.mjs';
import waymarkRouter from './waymark-api.mjs';
import { resolveMeta, PAGE_META, hreflangLinks, ogLocaleTags, cutDescription } from './src/data/seoMeta.mjs';
import { pickFragmentFile, injectFragment } from './src/data/prerenderInject.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 8080;
const DIST_DIR = join(__dirname, 'dist');

// --- Load Builders Log Metadata for Sitemap & SEO Proxy ---
const buildersLogMetaPath = join(__dirname, 'src', 'data', 'buildersLogMeta.json');
let buildersLog = [];
if (existsSync(buildersLogMetaPath)) {
  try {
    buildersLog = JSON.parse(readFileSync(buildersLogMetaPath, 'utf-8'));
    console.log(`[Server] Loaded ${buildersLog.length} Builders Log articles for Sitemap & SEO`);
  } catch (err) {
    console.error('[Server] Failed to load buildersLogMeta.json', err);
  }
}

// --- Load Planner's View Series Registry (구조화 데이터의 isPartOf·articleSection) ---
const plannersViewSeriesPath = join(__dirname, 'src', 'data', 'plannersViewSeries.json');
let plannersViewSeries = [];
if (existsSync(plannersViewSeriesPath)) {
  try {
    plannersViewSeries = JSON.parse(readFileSync(plannersViewSeriesPath, 'utf-8'));
    console.log(`[Server] Loaded ${plannersViewSeries.length} Planner's View series`);
  } catch (err) {
    console.error("[Server] Failed to load plannersViewSeries.json", err);
  }
}

// --- Load Planner's View Metadata for Sitemap & SEO Proxy ---
const plannersViewMetaPath = join(__dirname, 'src', 'data', 'plannersViewMeta.json');
let plannersView = [];
if (existsSync(plannersViewMetaPath)) {
  try {
    plannersView = JSON.parse(readFileSync(plannersViewMetaPath, 'utf-8'));
    console.log(`[Server] Loaded ${plannersView.length} Planner's View notes for Sitemap & SEO`);
  } catch (err) {
    console.error("[Server] Failed to load plannersViewMeta.json", err);
  }
}

// --- GCS config ---
const GCS_BUCKET = process.env.GCS_BUCKET || 'prisincera-prisignal-data';
let storage;
try {
  const { Storage } = await import('@google-cloud/storage');
  storage = new Storage();
} catch (e) {
  console.warn('[Server] @google-cloud/storage not available, GCS proxy disabled');
}

// --- Proxy trust (Cloud Run) ---
// Cloud Run은 모든 요청이 프런트엔드 프록시를 거치므로 trust proxy 없이는
// req.ip가 전부 프록시 IP로 잡혀 rate limit이 IP별이 아닌 전역 단일 버킷으로 동작한다.
// 홉 수를 1로 고정한다(true 대신) — X-Forwarded-For 위조로 제한을 우회하는 것을 막는다.
app.set('trust proxy', 1);

// --- Compression ---
import compression from 'compression';
app.use(compression());

// --- Security headers via Helmet (replaces manual headers) ---
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      // GA4(gtag)·Pretendard(jsDelivr)는 이 CSP(2026-04)보다 나중에 들어와 줄곧 차단되고 있었다(2026-12-05 발견).
      // 추가 도메인은 로컬에서 같은 CSP로 실제 요청을 관찰해 위반 0이 되는 최소 집합만 넣었다 — 와일드카드 https:·'unsafe-eval' 금지.
      scriptSrc: ["'self'", "https://apis.google.com", "https://www.gstatic.com", "https://www.googletagmanager.com"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://cdn.jsdelivr.net"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "https://cdn.jsdelivr.net"],
      imgSrc: ["'self'", "data:", "https:"],
      // Waymark BYOK(src/pages/waymark/byok.js)는 사용자 키로 브라우저에서 공급자에 직접 호출한다 — 두 호스트를 정확히 명시(SEC-1209-04).
      // 경로(/waymark) 한정이 아니라 전역인 이유: CSP 는 처음 받은 문서에 고정되는데, 홈·GNB 등 다른 지면에서
      // 클라이언트 라우팅(Link·navigate)으로 /waymark/app 에 들어오면 /waymark 응답 헤더를 받지 못한다.
      connectSrc: ["'self'", "https://identitytoolkit.googleapis.com", "https://securetoken.googleapis.com",
        "https://*.google-analytics.com", "https://*.analytics.google.com", "https://www.googletagmanager.com", "https://www.google.com",
        "https://api.anthropic.com", "https://generativelanguage.googleapis.com"],
      frameSrc: ["'self'", "https://*.firebaseapp.com", "https://prisincera.firebaseapp.com"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
    },
  },
  strictTransportSecurity: { maxAge: 31536000, includeSubDomains: true, preload: true },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  xXssProtection: false, // deprecated header — CSP replaces it
}));

// --- CORS — restrict to specific origin ---
app.use('/api/', cors({ origin: 'https://www.prisincera.com' }));

// --- Rate limiting ---
const apiLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 120,                 // 120 requests per IP per minute (SPA 버스트 대응)
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/', apiLimiter);

const subscribeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5,                    // 5 requests per IP per 15 min
  message: { error: '요청이 너무 많습니다. 15분 후 다시 시도해주세요.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const adminLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100,                  // 100 requests per IP per 15 min
  message: { error: 'Too many requests to admin API' },
  standardHeaders: true,
  legacyHeaders: false,
});

// --- Redirect non-www to www ---
app.use((req, res, next) => {
  if (req.hostname === 'prisincera.com') {
    return res.redirect(301, `https://www.prisincera.com${req.originalUrl}`);
  }
  next();
});

// --- Locale parsing middleware ---
app.use(['/api', '/admin'], (req, res, next) => {
  const queryLang = req.query.lang;
  const headerLang = req.headers['accept-language']?.split(',')[0]?.split('-')[0];
  const allowed = ['ko', 'en', 'ja'];
  req.locale = allowed.includes(queryLang) ? queryLang : (allowed.includes(headerLang) ? headerLang : 'ko');
  next();
});

// --- Recursive Object Localizer for Dynamic DB Content ---
const isLocalizationMap = (obj) => {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  const keys = Object.keys(obj);
  if (keys.length === 0) return false;
  const allowedLocales = ['ko', 'en', 'ja'];
  return keys.every(key => allowedLocales.includes(key));
};

const localizeObject = (obj, locale) => {
  if (!obj) return obj;
  if (isLocalizationMap(obj)) {
    return obj[locale] || obj['ko'] || '';
  }
  if (Array.isArray(obj)) {
    return obj.map(item => localizeObject(item, locale));
  }
  if (typeof obj === 'object') {
    const newObj = {};
    for (const key of Object.keys(obj)) {
      newObj[key] = localizeObject(obj[key], locale);
    }
    return newObj;
  }
  return obj;
};



// --- docs HTML 계획서 (어드민 「서비스 문서」 iframe 열람용) ---
/* docs/ 의 HTML 계획서·목업은 자체 인라인 스크립트로 화면을 그린다. 사이트 CSP는 인라인 스크립트를
   막으므로 이 경로만 **샌드박스 CSP**로 덮어쓴다 — sandbox(allow-same-origin 없음)라 문서는 불투명 출처가
   되어 사이트의 쿠키·localStorage·IndexedDB(로그인 토큰)에 접근할 수 없고, 서버 요청(connect-src)도 막힌다.
   frame-ancestors 'self' 로 우리 사이트 안에서만 끼울 수 있다. 원문은 공개 저장소에도 있으나 검색 색인은 막는다.
   파일은 빌드 때 ci/docs-html.mjs 가 dist/docs-html/ 로 복사한다. */
const DOCS_HTML_CSP = [
  "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox",
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline' https://cdn.jsdelivr.net https://fonts.googleapis.com",
  "font-src https://cdn.jsdelivr.net https://fonts.gstatic.com data:",
  "img-src data: https:",
  "frame-ancestors 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');
app.use('/docs-html', (req, res) => {
  const m = req.path.match(/^\/([a-z0-9_-]+)\/([a-z0-9_.-]+\.html)$/);
  const filePath = m ? join(DIST_DIR, 'docs-html', m[1], m[2]) : null;
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).end();
  if (!filePath || m[2].includes('..') || !existsSync(filePath)) return res.status(404).type('text/plain').send('Not found');
  res.setHeader('Content-Security-Policy', DOCS_HTML_CSP);
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Cache-Control', 'no-cache');
  res.type('html').send(readFileSync(filePath));
});

// --- Static files with caching ---
app.use(express.static(DIST_DIR, {
  /* 홈(`/`)의 자동 index 제공을 끈다 — 켜져 있으면 `/`가 여기서 바로 응답되어
     **SSR 메타 파이프라인을 타지 않는다.** 그 결과 홈만 `index.html`의 정적 메타를 쓰고,
     다른 경로는 `seoMeta.mjs`를 써서 출처가 둘로 갈려 있었다(2026-11-04 발견).
     끄면 `/`도 catch-all로 내려가 같은 처리를 받는다. `dist`의 index.html은 하나뿐이라
     다른 디렉터리 자동 제공이 깨질 일이 없다. */
  index: false,
  maxAge: '1d',
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('index.html')) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    } else if (filePath.endsWith('.js') || filePath.endsWith('.css')) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else if (filePath.match(/\.(png|jpg|jpeg|gif|svg|webp|ico)$/)) {
      res.setHeader('Cache-Control', 'public, max-age=86400');
    }
  }
}));

// --- Admin API (Firebase Auth protected) ---
app.use('/admin/api', adminLimiter, express.json({ limit: '1mb' }), adminRouter);

// --- PriStudy API ---
app.use('/api/study', apiLimiter, express.json({ limit: '5kb' }), studyRouter);
// 구버전 프론트엔드 캐시 하위 호환 (pristudy -> study)
app.use('/api/pristudy', apiLimiter, express.json({ limit: '5kb' }), studyRouter);

// --- Pace Note API ---
app.use('/api/pacenote', apiLimiter, express.json({ limit: '5kb' }), pacenoteRouter);
app.use('/api/waymark', apiLimiter, express.json({ limit: '32kb' }), waymarkRouter);

// --- 콘텐츠 조회수 집계 ---
/* 섹션 → Firestore 컬렉션. **새 발행 섹션이 생기면 여기에 한 줄 추가한다.**
   이 핸들러가 Builder's Log 전용으로 박혀 있던 탓에 Planner's View 30편이
   3개월간 집계 밖에 있었고, 그 사실이 어디에도 적히지 않아 대시보드에서
   조용히 사라져 있었다(admin_redesign_plan G1, 2026-11-27 해소). */
const VIEW_COLLECTIONS = {
  builderslog: 'builderslog_stats',
  plannersview: 'plannersview_stats',
};

async function recordContentView(section, req, res) {
  try {
    const slug = req.params.slug;
    if (!slug || !/^[a-zA-Z0-9-_]+$/.test(slug)) {
      return res.status(400).json({ error: 'Invalid slug format' });
    }
    const collection = VIEW_COLLECTIONS[section];
    if (!collection) return res.status(400).json({ error: 'Unknown section' });

    /* FieldValue 도 **같은 모듈에서** 받는다 — firebase-admin 을 직접 집으면
       컨테이너의 다른 node_modules 복사본이 잡혀 sentinel 이 거부된다(2026-11-30). */
    const { db, FieldValue } = await import('./pipeline/src/lib/firestore.mjs');

    const kstDate = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().split('T')[0];
    const docRef = db.collection(collection).doc(slug);
    /* **중첩 맵으로 쓴다.** 구현은 `[\`dailyViews.${kstDate}\`]` 였는데,
       set({merge:true}) 는 점을 **필드명의 일부**로 본다(점 경로는 update() 에서만
       중첩으로 해석된다). 그래서 Firestore 에 "dailyViews.2026-11-16" 이라는
       평면 필드가 생겼고, 읽기 쪽 data.dailyViews[date] 는 **항상 undefined** 였다
       — 일일 조회수가 구조적으로 0 이었다(2026-11-29 발견, Builder's Log 도 동일). */
    await docRef.set({
      totalViews: FieldValue.increment(1),
      dailyViews: { [kstDate]: FieldValue.increment(1) }
    }, { merge: true });

    res.json({ success: true });
  } catch (err) {
    /* 원본 핸들러는 err 을 삼켰다 — 조회 기록이 깨져도 로그에 아무것도 남지 않아
       "집계가 0인 것"과 "집계가 고장난 것"을 구별할 수 없었다. */
    console.warn(`[view] ${section}/${req.params.slug} 기록 실패:`, err.message);
    res.status(500).json({ error: 'View record failed' });
  }
}

app.post('/api/builderslog/:slug/view', apiLimiter, express.json(), (req, res) => recordContentView('builderslog', req, res));
app.post('/api/plannersview/:slug/view', apiLimiter, express.json(), (req, res) => recordContentView('plannersview', req, res));

// --- Subscriber Management (GCS JSON / Firestore) ---

// 로그인 사용자 본인 확인 — 이메일은 요청 값이 아니라 검증된 토큰에서만 읽는다
async function requireTokenEmail(req, res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({ code: 'unauthorized', error: 'Unauthorized' });
  }
  try {
    const { auth } = await import('./pipeline/src/lib/firestore.mjs');
    const decoded = await auth.verifyIdToken(header.slice('Bearer '.length));
    if (!decoded.email) {
      return res.status(403).json({ code: 'email_required', error: 'Token has no email' });
    }
    req.tokenEmail = decoded.email;
    next();
  } catch {
    res.status(401).json({ code: 'unauthorized', error: 'Invalid or expired token' });
  }
}

// Subscribe — 로그인 사용자 본인 이메일만 등록
app.post('/api/subscribe', subscribeLimiter, requireTokenEmail, async (req, res) => {
  try {
    // GCS 구독자 관리 모듈 dynamic import (서버 시작 시 로드 실패 방지)
    const { addSubscriber } = await import('./pipeline/src/lib/subscribers.mjs');
    const result = await addSubscriber(req.tokenEmail, 'website');

    switch (result.code) {
      case 'subscribed':
      case 'resubscribed':
        return res.status(201).json({ code: 'subscribed', email: result.email });
      case 'already_subscribed':
        return res.status(200).json({ code: 'already_subscribed' });
      case 'invalid_email':
        return res.status(400).json({ code: 'invalid_email', error: 'Invalid email address' });
      default:
        return res.status(500).json({ code: 'error', error: 'Unknown result' });
    }
  } catch (err) {
    console.error('[Subscribe] Error:', err.message);
    res.status(500).json({ code: 'server_error', error: '구독 처리 중 오류가 발생했습니다.' });
  }
});

// Check Subscription Status — 본인 이메일만 조회
app.get('/api/subscribe/check', requireTokenEmail, async (req, res) => {
  try {
    const { db, COLLECTIONS } = await import('./pipeline/src/lib/firestore.mjs');
    const { createHash } = await import('crypto');
    const hash = createHash('sha256').update(req.tokenEmail.toLowerCase().trim()).digest('hex').slice(0, 16);
    const doc = await db.collection(COLLECTIONS.SUBSCRIBERS).doc(hash).get();
    res.json({ subscribed: doc.exists && doc.data().status === 'active' });
  } catch (err) {
    res.json({ subscribed: false });
  }
});

// Unsubscribe — HMAC 토큰 검증 후 해지
app.get('/api/unsubscribe', async (req, res) => {
  try {
    const { email, token } = req.query;

    if (typeof email !== 'string' || typeof token !== 'string' || !email || !token) {
      return res.status(400).send(renderUnsubPage('잘못된 요청입니다.', false));
    }

    const { verifyUnsubToken, removeSubscriber } = await import('./pipeline/src/lib/subscribers.mjs');

    if (!verifyUnsubToken(email, token)) {
      return res.status(403).send(renderUnsubPage('유효하지 않은 요청입니다.', false));
    }

    const result = await removeSubscriber(email);

    if (result.code === 'unsubscribed') {
      return res.status(200).send(renderUnsubPage('구독이 성공적으로 해지되었습니다.', true));
    }

    return res.status(200).send(renderUnsubPage('이미 해지된 이메일이거나 존재하지 않는 이메일입니다.', true));
  } catch (err) {
    console.error('[Unsubscribe] Error:', err.message);
    res.status(500).send(renderUnsubPage('처리 중 오류가 발생했습니다.', false));
  }
});

// Unsubscribe — Frontend. 로그인 사용자 본인 구독만 해지 (메일 링크는 위 GET의 HMAC 토큰 경로)
app.post('/api/unsubscribe', subscribeLimiter, requireTokenEmail, async (req, res) => {
  try {
    const { removeSubscriber } = await import('./pipeline/src/lib/subscribers.mjs');
    const result = await removeSubscriber(req.tokenEmail);
    if (result.code === 'unsubscribed') {
      return res.status(200).json({ code: 'unsubscribed' });
    }
    return res.status(200).json({ code: 'not_found' });
  } catch (err) {
    console.error('[Unsubscribe POST] Error:', err.message);
    res.status(500).json({ code: 'server_error', error: 'Server error' });
  }
});

/** 구독 해지 결과 페이지 HTML */
function renderUnsubPage(message, success) {
  const icon = success ? '✅' : '❌';
  const color = success ? '#22D3EE' : '#EF4444';
  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>ReLearn — 구독 해지</title>
  <style>
    body { margin:0; padding:0; background:#0A0714; display:flex; justify-content:center; align-items:center; min-height:100vh; font-family:'Noto Sans KR',-apple-system,sans-serif; }
    .card { background:#1A1035; border:1px solid rgba(196,181,253,0.08); border-radius:16px; padding:48px; text-align:center; max-width:400px; }
    .icon { font-size:48px; margin-bottom:16px; }
    .msg { color:#E9D5FF; font-size:16px; line-height:1.6; margin-bottom:24px; }
    .link { color:#C084FC; text-decoration:none; font-size:14px; }
    .link:hover { text-decoration:underline; }
  </style>
</head>
<body>
  <div class="card">
    <div class="icon">${icon}</div>
    <p class="msg" style="color:${color};">${message}</p>
    <a href="https://www.prisincera.com/relearn" class="link">← ReLearn으로 돌아가기</a>
  </div>
</body>
</html>`;
}

// --- Archive redirect (기존 /api/archive → /api/daily/index 사용 안내) ---
app.get('/api/archive', (req, res) => {
  res.redirect(301, '/api/daily/index');
});
app.get('/api/archive/:id', (req, res) => {
  // 기존 UUID 기반 → 날짜 기반으로 전환됨
  res.status(410).json({ error: 'Archive endpoint deprecated. Use /api/daily/:date instead.' });
});

// --- Daily Signal API (Firestore + GCS Fallback) ---
app.get('/api/daily/index', async (req, res) => {
  try {
    const { getDailyIndex } = await import('./pipeline/src/repositories/DailyRepository.mjs');
    const fsIndex = await getDailyIndex();
    
    // GCS 폴백 병합 (기존 과거 데이터 유지)
    let gcsDates = [];
    if (storage) {
      try {
        const [content] = await storage.bucket(GCS_BUCKET).file('daily/index.json').download();
        const gcsIndex = JSON.parse(content.toString('utf-8'));
        gcsDates = gcsIndex.dates || [];
      } catch (err) {
        // 무시
      }
    }
    
    // 중복 제거 및 최신순 정렬
    const allDates = Array.from(new Set([...fsIndex.dates, ...gcsDates]));
    allDates.sort((a, b) => b.localeCompare(a));

    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('Content-Type', 'application/json');
    res.json({ dates: allDates });
  } catch (err) {
    console.error('[API] /api/daily/index Error:', err);
    res.status(500).json({ error: 'Failed to fetch index' });
  }
});

app.get('/api/daily/:date', async (req, res) => {
  const dateStr = req.params.date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return res.status(400).json({ error: 'Invalid date format' });
  }
  try {
    const { getDailySignal } = await import('./pipeline/src/repositories/DailyRepository.mjs');
    const { getStudyContent } = await import('./pipeline/src/repositories/StudyRepository.mjs');
    
    let [signalData, studyData] = await Promise.all([
      getDailySignal(dateStr),
      getStudyContent(dateStr)
    ]);
    
    // Firestore에 signal이 없으면 GCS에서 폴백 시도
    if (!signalData && storage) {
      try {
        const [content] = await storage.bucket(GCS_BUCKET).file(`daily/${dateStr}.json`).download();
        signalData = JSON.parse(content.toString('utf-8'));
      } catch (err) {
        // 무시
      }
    }

    if (!signalData && !studyData) {
      return res.status(404).json({ error: 'Daily digest not found' });
    }
    
    const aggregatedData = {
      date: dateStr,
      signal: signalData || null,
      study: studyData || null
    };

    // 클라이언트의 로케일에 맞춰 동적으로 모든 다국어 맵 데이터 평탄화(Flatten)
    const localizedData = localizeObject(aggregatedData, req.locale);

    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('Content-Type', 'application/json');
    res.json(localizedData);
  } catch (err) {
    console.error(`[API] /api/daily/${dateStr} Error:`, err);
    res.status(500).json({ error: 'Failed to fetch daily signal' });
  }
});

// --- Track Signal Feed (Data Contract v2 §1.2) — junior/senior 트랙 피드 GCS 프록시 ---
// 트랙 피드는 tech-composer가 daily/${track}_${date}.json 로 가산 배포한다(ko 단일, 평탄화 불필요).
app.get('/api/daily/:date/track/:track', async (req, res) => {
  const { date: dateStr, track } = req.params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return res.status(400).json({ error: 'Invalid date format' });
  }
  if (track !== 'junior' && track !== 'senior') {
    return res.status(400).json({ error: 'Invalid track' });
  }
  if (!storage) {
    return res.status(503).json({ error: 'Track feed storage unavailable' });
  }
  try {
    const [content] = await storage.bucket(GCS_BUCKET).file(`daily/${track}_${dateStr}.json`).download();
    const feed = JSON.parse(content.toString('utf-8'));
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('Content-Type', 'application/json');
    res.json(feed);
  } catch (err) {
    return res.status(404).json({ error: 'Track feed not found' });
  }
});
// --- Dynamic Sitemap for Google/Naver SEO ---
app.get('/sitemap.xml', async (req, res) => {
  try {
    const { getDailyIndex } = await import('./pipeline/src/repositories/DailyRepository.mjs');
    const fsIndex = await getDailyIndex();
    
    let gcsDates = [];
    if (storage) {
      try {
        const [content] = await storage.bucket(GCS_BUCKET).file('daily/index.json').download();
        const gcsIndex = JSON.parse(content.toString('utf-8'));
        gcsDates = gcsIndex.dates || [];
      } catch (err) {}
    }
    
    const allDates = Array.from(new Set([...fsIndex.dates, ...gcsDates])).sort((a, b) => b.localeCompare(a));
    
    const baseUrl = 'https://www.prisincera.com';
    const staticPages = [
      { url: '/', changefreq: 'weekly', priority: 1.0 },
      // ReLearn 소개 랜딩 — 오늘의 미리보기로 매일 갱신. 앱 /relearn/today 는 noindex 라 싣지 않는다(개편 3단계)
      { url: '/relearn', changefreq: 'daily', priority: 0.9 },
      { url: '/planners-view', changefreq: 'weekly', priority: 0.8,
        lastmod: plannersView.reduce((a, n) => { const d = n.updated || n.date; return d > a ? d : a; }, '') || undefined },
      { url: '/builders-log', changefreq: 'weekly', priority: 0.8,
        lastmod: buildersLog.reduce((a, c) => { const d = c.updated || c.date; return d > a ? d : a; }, '') || undefined },
      { url: '/sylphio', changefreq: 'weekly', priority: 0.9 },
      { url: '/sylphio/guide', changefreq: 'weekly', priority: 0.8 },
      { url: '/legal/sylphio', changefreq: 'monthly', priority: 0.5 },
      { url: '/privacy', changefreq: 'monthly', priority: 0.5 },
      { url: '/connect', changefreq: 'monthly', priority: 0.5 }
    ];

    let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
    xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';
    
    // Add static pages
    for (const page of staticPages) {
      xml += `  <url>\n    <loc>${baseUrl}${page.url}</loc>\n${page.lastmod ? `    <lastmod>${page.lastmod}</lastmod>\n` : ''}    <changefreq>${page.changefreq}</changefreq>\n    <priority>${page.priority}</priority>\n  </url>\n`;
    }

    // Add daily digest issues
    for (const date of allDates) {
      xml += `  <url>\n    <loc>${baseUrl}/relearn/daily/${date}</loc>\n    <lastmod>${date}</lastmod>\n    <changefreq>never</changefreq>\n    <priority>0.7</priority>\n  </url>\n`;
    }

    // Add Planner's View notes
    // v2.0 IA: 루트는 목록, 슬러그는 글 — 서로 다른 콘텐츠이므로 양쪽 모두 자기참조 canonical이고
    // 사이트맵에도 함께 등재한다 (루트는 staticPages 에 있음).
    /* lastmod 는 Google 이 실제로 참조하는 유일한 필드다(changefreq·priority 는 무시한다고
       공개적으로 밝혔다). 이전에는 241개 URL 전부에 lastmod 가 없어서, 발행된 글을 고쳐도
       재크롤링 신호가 나가지 않았다.
       값은 `updated`(본문을 실제로 고친 날) 우선, 없으면 `date`(발행일)를 쓴다.
       부정확한 lastmod 는 무시되므로 추측값을 넣지 않는다. */
    for (const note of plannersView) {
      if (note.slug) {
        const lastmod = note.updated || note.date;
        xml += `  <url>\n    <loc>${baseUrl}/planners-view/${note.slug}</loc>\n${lastmod ? `    <lastmod>${lastmod}</lastmod>\n` : ''}    <changefreq>monthly</changefreq>\n    <priority>0.8</priority>\n  </url>\n`;
      }
    }

    // Add builders log chapters
    for (const chapter of buildersLog) {
      if (chapter.slug) {
        const lastmod = chapter.updated || chapter.date;
        xml += `  <url>\n    <loc>${baseUrl}/builders-log/${chapter.slug}</loc>\n${lastmod ? `    <lastmod>${lastmod}</lastmod>\n` : ''}    <changefreq>monthly</changefreq>\n    <priority>0.8</priority>\n  </url>\n`;
      }
    }
    
    xml += '</urlset>';

    res.header('Content-Type', 'application/xml');
    res.send(xml);
  } catch (err) {
    console.error('[Sitemap] Error generating sitemap:', err);
    res.status(500).end();
  }
});

// --- SPA fallback & Dynamic SEO Proxy ---
let cachedIndexHtml = null;
let cachedHomeFallback = null;
/* 글 지면 정적 조각(B1) — ci/prerender-articles.mjs 가 dist/prerender/ 에 만든다. 처음 쓸 때 읽어 메모리에 둔다(전체 수 MB 이하). */
let prerenderManifest = null;
const prerenderCache = new Map();
function loadPrerenderManifest() {
  if (prerenderManifest === null) {
    const p = join(DIST_DIR, 'prerender', 'manifest.json');
    try { prerenderManifest = existsSync(p) ? JSON.parse(readFileSync(p, 'utf-8')) : {}; }
    catch (e) { console.error('[Prerender] manifest 읽기 실패 — 조각 없이 진행:', e.message); prerenderManifest = {}; }
  }
  return prerenderManifest;
}
function readPrerender(rel) {
  if (!prerenderCache.has(rel)) {
    const p = join(DIST_DIR, 'prerender', rel);
    prerenderCache.set(rel, existsSync(p) ? readFileSync(p, 'utf-8') : '');
  }
  return prerenderCache.get(rel);
}

// ── ReLearn 통합: 구 독립 서비스 경로 301 (SEO 자산·과거 발송 메일 링크 보전) ──
app.get(/^\/daily\/(\d{4}-\d{2}-\d{2})$/, (req, res) => res.redirect(301, `/relearn/daily/${req.params[0]}`));
app.get(/^\/daily(\/.*)?$/, (req, res) => res.redirect(301, '/relearn'));
app.get(/^\/pacenote(\/.*)?$/, (req, res) => res.redirect(301, '/relearn'));

// ── Sylphio 처리방침 → 약관 및 정책 센터로 일원화 (2026-12-08). App Store 등록 주소라 SSR 단계에서 301, 쿼리(?lang= 등) 보존 ──
app.get(/^\/sylphio\/privacy\/?$/, (req, res) => {
  const q = req.originalUrl.indexOf('?');
  res.redirect(301, `/legal/sylphio${q >= 0 ? req.originalUrl.slice(q) : ''}`);
});

/* 에셋 요청은 **절대 HTML 을 받지 않는다.**

   [실제 피해, 2026-11-29] 이 catch-all 에 경로 제외가 없어서 `/assets/<구해시>.js`
   요청이 index.html 을 **200 으로** 받았다. 브라우저는 모듈 스크립트로 파싱하려다
   MIME 오류로 실패하는데, 그 메시지는 ErrorBoundary 의 chunk 패턴에 걸리지 않아
   **generic 장애 화면**("시스템 일시 장애 예방 조치 적용")으로 떨어진다. 즉
   "배포 후 열려 있던 탭"이 원인 불명의 런타임 오류로 보였다 — 우리가 코드에서
   던질 자리를 찾느라 시간을 쓴 이유다.

   404 를 주면 브라우저가 ChunkLoadError 로 올려주고, ErrorBoundary 가 chunk 로
   분류해 "새 배포가 진행 중" 안내 + 새로고침을 띄운다. **옳은 오류가 옳은 안내를
   만든다.**

   범위는 빌드 산출물 경로·확장자뿐이다. SPA 라우트는 확장자가 없고, 슬러그에 점이
   들어갈 수 있으므로 넓은 확장자 매칭은 쓰지 않는다. */
const ASSET_EXT = /\.(?:js|mjs|css|map|woff2?|ttf)$/i;
app.use((req, res, next) => {
  if (req.path.startsWith('/assets/') || ASSET_EXT.test(req.path)) {
    res.set('Cache-Control', 'no-store');
    return res.status(404).type('text/plain').send('Not Found');
  }
  next();
});

app.use(async (req, res) => {
  const indexPath = join(DIST_DIR, 'index.html');
  if (!existsSync(indexPath)) {
    return res.status(404).send('Not Found');
  }

  // Cache index.html in memory
  if (!cachedIndexHtml) {
    cachedIndexHtml = readFileSync(indexPath, 'utf-8');
  }
  let html = cachedIndexHtml;

  /* 로케일 주입 — 로케일 미들웨어는 ['/api','/admin'] 에만 마운트돼 있어서 SPA 폴백에는
     req.locale 이 없었다. 그래서 글 메타가 항상 한국어로 나가고 Article JSON-LD 의
     inLanguage 는 undefined 로 사라졌다(JSON.stringify 가 드롭).

     **쿼리만 신뢰한다.** Accept-Language 로 같은 URL 의 내용을 바꾸면 쿼리 없는 URL
     (= hreflang 의 x-default)이 요청자에 따라 달라져 크롤러가 받는 기준 문서가
     불안정해진다. 로케일별 주소는 hreflang 이 이미 ?lang= 으로 키잉하고 있다. */
  const SSR_LOCALES = ['ko', 'en', 'ja'];
  req.locale = SSR_LOCALES.includes(req.query.lang) ? req.query.lang : 'ko';

  const baseUrl = 'https://www.prisincera.com';
  const currentUrl = baseUrl + req.originalUrl;
  
  let override = null;   // 동적 페이지(글 상세/날짜)용 메타
  let ogType = 'website';
  let articleLd = null;  // Article JSON-LD (구조화 데이터)
  /* 발행일은 LD 와 **따로** 든다. 이전에는 메타 태그가 articleLd.datePublished 를
     직접 읽어서, LD 를 @graph 로 감싸는 순간 article:published_time 이 조용히
     사라졌다(2026-11-26 실측). LD 구조가 바뀌어도 메타가 깨지지 않게 분리한다. */
  let articleDate = null;
  /* 글 전문 Markdown 대체 링크(B2) — 글 상세에서만 채운다. 로케일 파일이 없으면 한국어 원문을 가리키고
     hreflang 도 실제 언어(ko)로 적는다(지면도 같은 폴백을 한다). */
  let mdAlt = null;
  const mdAltFor = (dir, slug) => {
    const suffix = req.locale === 'ko' ? '' : `_${req.locale}`;
    const rel = `content/${dir}/${slug}${suffix}.md`;
    if (suffix && !existsSync(join(DIST_DIR, rel))) return { href: `${baseUrl}/content/${dir}/${slug}.md`, lang: 'ko' };
    return { href: `${baseUrl}/${rel}`, lang: req.locale };
  };

  /* 목록(허브) 지면의 구조화 데이터 헬퍼 — 분기 전에 둔다.
     처음에 if(dailyMatch) 블록 안에 선언해 다른 분기에서 ReferenceError 가 났다. */
  const pickL = (obj) => (obj && typeof obj === 'object' ? (obj[req.locale] || obj.ko || '') : (obj || ''));
  const listLd = (sectionUrl, name, items) => ({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${sectionUrl}#page`,
        name,
        url: sectionUrl,
        inLanguage: req.locale,
        isPartOf: { '@id': `${baseUrl}/#website` },
        mainEntity: { '@id': `${sectionUrl}#list` },
      },
      {
        '@type': 'ItemList',
        '@id': `${sectionUrl}#list`,
        name,
        numberOfItems: items.length,
        itemListOrder: 'https://schema.org/ItemListOrderDescending',
        itemListElement: items.map((it, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: it.name,
          url: it.url,
        })),
      },
    ],
  });

  try {
    const dailyMatch = req.originalUrl.match(/^\/relearn\/daily\/(\d{4}-\d{2}-\d{2})/);
    if (dailyMatch) {
      const dateStr = dailyMatch[1];
      // 날짜 메타는 데이터 조회 성패와 무관하게 항상 보장 (조회 실패 시 이 폴백이 그대로 나감)
      override = {
        pageTitle: `${dateStr} Daily Digest — ReLearn`,
        description: `${dateStr} 데일리 다이제스트 아카이브 — IT 시그널·테크 트랙·AI 프롬프트·비즈니스 일본어 전체 기록.`,
        keywords: PAGE_META['/relearn'].keywords,
      };
      // 대표글 OG 승격은 별도 격리 — 실패해도 위 폴백 메타는 유지된다
      try {
        const { getDailySignal } = await import('./pipeline/src/repositories/DailyRepository.mjs');
        let signalData = await getDailySignal(dateStr);

        if (!signalData && storage) {
          try {
            const [content] = await storage.bucket(GCS_BUCKET).file(`daily/${dateStr}.json`).download();
            signalData = JSON.parse(content.toString('utf-8'));
          } catch(e) {}
        }

        if (signalData && signalData.articles && signalData.articles.length > 0) {
          const topArticle = signalData.articles.sort((a,b) => (b.weightedScore||0) - (a.weightedScore||0))[0];
          override = {
            pageTitle: `${topArticle.title} — Daily Digest`,
            description: topArticle.summary ? cutDescription(topArticle.summary) : override.description,
            keywords: override.keywords,
            ogImage: topArticle.ogImage || undefined,
          };
        }
      } catch (e) {
        console.error('[SEO Proxy] 아카이브 상세 대표글 조회 실패 — 날짜 폴백 메타 사용:', e.message);
      }
    } else if (req.originalUrl.startsWith('/planners-view')) {
      // v2.0 IA: 루트는 목록(PAGE_META 그대로, og:type=website), 슬러그만 글 메타를 방출한다.
      // canonical 은 양쪽 모두 자기참조 — resolveMeta 의 기본 동작을 그대로 쓴다.
      const noteMatch = req.originalUrl.match(/^\/planners-view\/([a-zA-Z0-9-_]+)/);
      const note = noteMatch ? plannersView.find((n) => n.slug === noteMatch[1]) : null;
      if (!noteMatch) {
        const items = [...plannersView]
          .sort((a, b) => String(b.date).localeCompare(String(a.date)))
          .map((n) => ({ name: pickL(n.title), url: `${baseUrl}/planners-view/${n.slug}` }));
        if (items.length) articleLd = listLd(`${baseUrl}/planners-view`, "Planner's View", items);
      }
      if (note) {
        const pick = (obj) => {
          if (!obj) return '';
          if (typeof obj === 'object') return obj[req.locale] || obj['ko'] || '';
          return obj;
        };
        const noteTitle = pick(note.title);
        const noteDesc = pick(note.description);
        override = {
          pageTitle: `${noteTitle} — Planner's View`,
          description: cutDescription(noteDesc),
          keywords: (note.tags && note.tags.length ? note.tags.join(', ') : PAGE_META['/planners-view'].keywords),
          ogImage: PAGE_META['/planners-view'].ogImage,
        };
        ogType = 'article';
        mdAlt = mdAltFor('planners-view', note.slug);

        /* 구조화 데이터 — 단일 Article 노드에서 @graph 로 바꾼다.
           ① author·publisher 를 홈의 Person(`#person`)에 @id 로 묶는다. 이전에는 이름만 든
              별개 Person 노드라 사이트·LinkedIn·GitHub 와 같은 사람으로 연결되지 않았다.
           ② isPartOf 로 연재를 CreativeWorkSeries 로 노출한다. 이 섹션의 핵심 자산이 연재인데
              기계가 읽을 수 있는 형태가 없었다.
           ③ BreadcrumbList 를 넣는다. FAQPage 리치 결과는 2026-05 에 제거됐지만
              브레드크럼은 여전히 지원되고, 지면에 이미 브레드크럼이 있다.
              **시각 구조와 일치시킨다** — 2뎁스(목록 → 시리즈명)이고 시리즈 전용 URL 이
              없으므로 마지막 항목에는 item 을 붙이지 않는다(마지막 항목은 URL 생략 가능). */
        articleDate = note.date;
        const seriesDef = note.series
          ? plannersViewSeries.find((s) => s.id === note.series.id)
          : null;
        const seriesName = seriesDef ? pick(seriesDef.title) : '';
        const noteUrl = `${baseUrl}/planners-view/${note.slug}`;

        const articleNode = {
          '@type': 'Article',
          '@id': `${noteUrl}#article`,
          headline: noteTitle,
          description: noteDesc,
          url: noteUrl,
          datePublished: note.date,
          dateModified: note.updated || undefined,
          inLanguage: req.locale,
          mainEntityOfPage: noteUrl,
          image: PAGE_META['/planners-view'].ogImage,
          author: { '@id': `${baseUrl}/#person` },
          publisher: { '@id': `${baseUrl}/#person` },
          keywords: note.tags && note.tags.length ? note.tags.join(', ') : undefined,
          articleSection: seriesName || undefined,
          position: note.series ? note.series.order : undefined,
          isPartOf: seriesDef
            ? {
                '@type': 'CreativeWorkSeries',
                '@id': `${baseUrl}/planners-view#series-${seriesDef.id}`,
                name: seriesName,
                description: pick(seriesDef.description),
                url: `${baseUrl}/planners-view`,
              }
            : undefined,
        };

        /* Person 은 @id 참조만 두면 이 페이지만으로는 불완전하다. 최소 노드를 함께 실어
           페이지 자체가 자기완결이 되게 하고, @id 로 홈의 Person 과 동일 엔티티로 묶는다.
           jobTitle·description 은 홈에만 둔다 — 두 곳에 쓰면 어긋날 자리가 생긴다. */
        const personNode = {
          '@type': 'Person',
          '@id': `${baseUrl}/#person`,
          name: note.author ? note.author.name : 'Matthew Shim',
          url: `${baseUrl}/`,
          sameAs: ['https://www.linkedin.com/in/shimks', 'https://github.com/matthewshim'],
        };

        const crumbNode = {
          '@type': 'BreadcrumbList',
          '@id': `${noteUrl}#breadcrumb`,
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: "Planner's View", item: `${baseUrl}/planners-view` },
            { '@type': 'ListItem', position: 2, name: seriesName || noteTitle },
          ],
        };

        articleLd = {
          '@context': 'https://schema.org',
          '@graph': [articleNode, personNode, crumbNode],
        };
      }
    } else if (req.originalUrl.startsWith('/builders-log')) {
      const logMatch = req.originalUrl.match(/^\/builders-log\/([a-zA-Z0-9-_]+)/);
      if (!logMatch) {
        const items = [...buildersLog]
          .sort((a, b) => Number(b.chapterNo || 0) - Number(a.chapterNo || 0))
          .map((c) => ({ name: pickL(c.title), url: `${baseUrl}/builders-log/${c.slug}` }));
        if (items.length) articleLd = listLd(`${baseUrl}/builders-log`, "Builder's Log", items);
      }
      if (logMatch) {
        const slug = logMatch[1];
        const article = buildersLog.find(a => a.slug === slug);
        if (article) {
          const getLocaleVal = (obj) => {
            if (!obj) return '';
            if (typeof obj === 'object') {
              return obj[req.locale] || obj['ko'] || '';
            }
            return obj;
          };
          const logTitle = getLocaleVal(article.title);
          override = {
            pageTitle: `${logTitle} — Builder's Log`,
            description: cutDescription(getLocaleVal(article.description)),
            keywords: PAGE_META['/builders-log'].keywords,
            ogImage: PAGE_META['/builders-log'].ogImage, // 섹션 OG — 누락돼 사이트 기본 og-image.png로 나가고 있었다(JSON-LD image와 불일치, 2026-12-06)
          };

          /* 아티클 지면인데 아티클 신호가 없었다 — 메타 태그만 override 하고
             og:type 은 website 로 남았으며 Article JSON-LD 도 만들지 않았다.
             Planner's View 와 같은 @graph 형태로 맞춘다.

             Builder's Log 는 chapterNo 로 이어지는 하나의 연대기이므로 전체를
             CreativeWorkSeries 로 두고 position 에 챕터 번호를 넣는다.
             author 필드는 메타에 없다 — 사이트 소유자 1인이므로 홈의 Person 을 쓴다. */
          ogType = 'article';
          articleDate = article.date;
          mdAlt = mdAltFor('logs', article.slug);
          const logUrl = `${baseUrl}/builders-log/${article.slug}`;
          const logDesc = getLocaleVal(article.description);

          articleLd = {
            '@context': 'https://schema.org',
            '@graph': [
              {
                '@type': 'Article',
                '@id': `${logUrl}#article`,
                headline: logTitle,
                description: logDesc,
                url: logUrl,
                datePublished: article.date,
                dateModified: article.updated || undefined,
                inLanguage: req.locale,
                mainEntityOfPage: logUrl,
                image: PAGE_META['/builders-log'].ogImage,
                author: { '@id': `${baseUrl}/#person` },
                publisher: { '@id': `${baseUrl}/#person` },
                keywords: article.tags && article.tags.length ? article.tags.join(', ') : undefined,
                position: article.chapterNo ? Number(article.chapterNo) : undefined,
                isPartOf: {
                  '@type': 'CreativeWorkSeries',
                  '@id': `${baseUrl}/builders-log#series`,
                  name: "Builder's Log",
                  url: `${baseUrl}/builders-log`,
                },
              },
              {
                '@type': 'Person',
                '@id': `${baseUrl}/#person`,
                name: 'Matthew Shim',
                url: `${baseUrl}/`,
                sameAs: ['https://www.linkedin.com/in/shimks', 'https://github.com/matthewshim'],
              },
              {
                '@type': 'BreadcrumbList',
                '@id': `${logUrl}#breadcrumb`,
                itemListElement: [
                  { '@type': 'ListItem', position: 1, name: "Builder's Log", item: `${baseUrl}/builders-log` },
                  /* 지면의 두 번째 노드와 **같은 값**을 쓴다(구조화 데이터는 보이는 것과
                     일치해야 한다). 'Chapter N'은 지면에서도 번역하지 않으므로 로케일
                     분기가 없다 — 이전의 BL_CRUMB 로케일 상수는 그래서 걷어냈다. */
                  { '@type': 'ListItem', position: 2, name: `Chapter ${article.chapterNo}` },
                ],
              },
            ],
          };
        }
      }
    }
  } catch(err) {
    console.error('[SEO Proxy] Error generating meta tags:', err.message);
  }

  const meta = resolveMeta(req.originalUrl, { override });
  const title = meta.title;
  const description = meta.description;
  const keywords = meta.keywords;
  const image = meta.ogImage;

  // Escape quotes
  const safeDesc = description.replace(/"/g, '&quot;');
  const safeKeywords = (keywords || '').replace(/"/g, '&quot;');
  /* canonical 은 **로케일 자기참조**여야 한다. resolveMeta 는 쿼리를 버리므로
     ?lang=en 페이지도 한국어 URL 을 지목했고, 그 결과 구글이 hreflang 주석을
     중복으로 간주해 영문·일문이 색인되지 않았다. 기본 로케일은 쿼리 없는 URL 을
     유지해 x-default 와 일치시킨다. hreflangLinks 에는 쿼리 없는 URL 을 넘긴다. */
  const cleanCanonical = meta.canonical;
  /* noindex 지면(/relearn/today — 매일 바뀌는 앱 지면, 개편 3단계)은 robots 태그를 내보내고
     hreflang 은 생략한다 — 색인하지 않는 문서끼리 언어 대체 관계를 선언할 이유가 없다.
     canonical 은 자기참조 그대로 둔다(noindex 와 다른 URL 을 가리키는 canonical 을 섞으면 신호가 충돌한다). */
  const canonicalUrl = req.locale === 'ko' ? cleanCanonical : `${cleanCanonical}?lang=${req.locale}`;

  const metaTags = `
    <title>${title}</title>
    <meta name="description" content="${safeDesc}">
    <meta name="keywords" content="${safeKeywords}">
    <link rel="canonical" href="${canonicalUrl}">
    ${meta.noindex ? '<meta name="robots" content="noindex, follow">' : hreflangLinks(cleanCanonical)}
    ${ogLocaleTags(req.locale)}
    <meta property="og:title" content="${title}">
    <meta property="og:description" content="${safeDesc}">
    <meta property="og:image" content="${image}">
    <meta property="og:url" content="${canonicalUrl}">
    <meta property="og:type" content="${ogType}">
    <meta property="og:site_name" content="PriSincera">
    ${ogType === 'article' && articleDate ? `<meta property="article:published_time" content="${articleDate}">` : ''}
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:url" content="${canonicalUrl}">
    <meta name="twitter:title" content="${title}">
    <meta name="twitter:description" content="${safeDesc}">
    <meta name="twitter:image" content="${image}">
    ${mdAlt ? `<link rel="alternate" type="text/markdown" hreflang="${mdAlt.lang}" href="${mdAlt.href}">` : ''}
  `;

  // Inject meta tags by replacing the static ones
  // <html lang> 동기화 — 정적 index.html 은 ko 고정이라 ?lang=en 응답도 ko 로 나갔다
  html = html.replace(/(<html[^>]*\s)lang="[^"]*"/i, `$1lang="${req.locale}"`);
  html = html.replace(/<title>.*<\/title>/is, '');
  html = html.replace(/<meta name="description"[^>]*>/is, '');
  html = html.replace(/<meta name="keywords"[^>]*>/is, '');
  // og:type 도 제거 대상 — 정적 index.html의 'website'가 남으면 아티클 경로에서 태그가 둘이 되고
  // 크롤러가 앞의 값을 취해 article 신호가 무력화된다.
  html = html.replace(/<meta property="og:(title|description|image|url|type|site_name)"[^>]*>/gis, '');
  // twitter:card·url 도 제거 대상 — 정적 card 가 남아 card 가 두 번 나갔고, 정적 url(홈)이 모든 경로에 실렸다(B3).
  html = html.replace(/<meta name="twitter:(card|url|title|description|image)"[^>]*>/gis, '');
  /* 구조화 데이터 — '<'를 이스케이프해 스크립트 조기 종료를 차단한다.
     홈에는 Person + WebSite를, 아티클 지면에는 Article을 넣는다. 둘은 **배타적**이다 —
     `index.html`에 정적으로 박으면 아티클 경로에서 이중 주입된다(2026-11-04 신설).
     이름으로 검색했을 때 사이트·LinkedIn·GitHub를 같은 사람으로 묶을 근거가 없었다. */
  const isHome = req.originalUrl.split('?')[0].replace(/\/+$/, '') === '';
  /* 홈 정적 폴백 — `#root`가 비어 있어 처음 받는 HTML에 본문이 없었다.
     조각은 `ci/prerender-fallback.mjs`가 빌드 후 생성한다(출처는 로케일·PAGE_META 하나).
     **홈에만** 끼운다 — `dist/index.html`에 직접 박으면 SPA 특성상 모든 경로의 원본
     HTML에 홈 본문이 실려 중복 콘텐츠 신호가 된다. React가 마운트하며 교체한다. */
  if (isHome) {
    if (cachedHomeFallback === null) {
      const fbPath = join(DIST_DIR, 'home-fallback.html');
      cachedHomeFallback = existsSync(fbPath) ? readFileSync(fbPath, 'utf-8') : '';
    }
    if (cachedHomeFallback) {
      html = html.replace('<div id="root"></div>', `<div id="root">${cachedHomeFallback}</div>`);
    }
  } else {
    /* 글 상세·목록 정적 조각(B1) — manifest 의 **정확 일치** 경로에만, 조각의 data-prerender-route 를
       요청 경로와 대조한 뒤 끼운다(src/data/prerenderInject.mjs). 어긋나면 끼우지 않는다(빈 #root). */
    const fragFile = pickFragmentFile(loadPrerenderManifest(), req.originalUrl, req.locale);
    if (fragFile) {
      const next = injectFragment(html, readPrerender(fragFile), req.originalUrl);
      if (next === html) console.warn('[Prerender] 조각 검증 실패 — 주입 생략:', req.originalUrl, fragFile);
      html = next;
    }
  }
  const homeLd = isHome ? {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Person',
        '@id': `${baseUrl}/#person`,
        name: 'Matthew Shim',
        jobTitle: 'Platform Director',
        description: '20년 가까이 웹서비스를 만들어 온 플랫폼·프로덕트 리더. 글로벌 게임 서비스의 웹 기반을 총괄하며, PriSincera에서 AI와 함께 제품을 직접 설계하고 만든다.',
        url: `${baseUrl}/`,
        email: 'mailto:matthew.shim@prisincera.com',
        sameAs: ['https://www.linkedin.com/in/shimks', 'https://github.com/matthewshim'],
      },
      {
        '@type': 'WebSite',
        '@id': `${baseUrl}/#website`,
        name: 'PriSincera',
        url: `${baseUrl}/`,
        inLanguage: ['ko', 'en', 'ja'],
        publisher: { '@id': `${baseUrl}/#person` },
      },
    ],
  } : null;
  const ld = articleLd || homeLd;
  const ldTag = ld
    ? `\n    <script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`
    : '';

  html = html.replace('</head>', `${metaTags}${ldTag}\n</head>`);

  // SPA HTML은 절대 캐시 금지 — 헤더 부재 시 브라우저/CDN 휴리스틱 캐시로
  // 경로별(예: /relearn) 옛 번들 HTML이 고착되는 문제 방지 (express.static의
  // index.html no-cache 설정은 이 fallback 경로에는 적용되지 않음)
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(html);
});

// --- Start server ---
app.listen(PORT, () => {
  console.log(`[PriSincera] Server running on port ${PORT}`);
  console.log(`[PriSincera] GCS bucket: ${GCS_BUCKET}`);
  console.log(`[PriSincera] Subscriber management: Firestore (GCS fallback)`);
  console.log(`[PriSincera] Admin API: /admin/api/*`);
  console.log(`[PriSincera] Unsubscribe secret: ${process.env.UNSUBSCRIBE_SECRET ? 'configured' : 'NOT SET'}`);
});
