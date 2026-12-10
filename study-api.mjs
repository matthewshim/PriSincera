import express from 'express';
import { db, auth, COLLECTIONS } from './pipeline/src/lib/firestore.mjs';
import { getStudyContent } from './pipeline/src/repositories/StudyRepository.mjs';
import { isCalendarDate, isStudyDate } from './src/data/inputGuards.mjs';

const studyRouter = express.Router();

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


// 미들웨어: Firebase Auth 토큰 검증
async function verifyUser(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  const token = authHeader.split('Bearer ')[1];
  try {
    const decodedToken = await auth.verifyIdToken(token);
    req.user = decodedToken;
    next();
  } catch (err) {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

// 1. 특정 날짜의 학습 콘텐츠 조회 (로그인 필수 아님, 누구나 볼 수 있음)
studyRouter.get('/daily/:date', async (req, res) => {
  try {
    const { date } = req.params;
    // 실제 날짜만 — '/' 가 섞이면 하위 경로를 읽으려 했다. 거절은 Firestore 를 부르지 않는다(SEC-1210-06)
    if (!isCalendarDate(date)) return res.status(400).json({ error: 'Invalid date' });
    const content = await getStudyContent(date);
    if (!content) {
      return res.status(404).json({ error: 'Content not found for this date' });
    }
    
    const d = new Date(date);
    const prevDate = new Date(d.getTime() - 86400000).toISOString().split('T')[0];
    const nextDate = new Date(d.getTime() + 86400000).toISOString().split('T')[0];
    
    const prevContent = await getStudyContent(prevDate);
    const nextContent = await getStudyContent(nextDate);
    
    const rawResponse = {
      ...content,
      hasPrev: !!prevContent,
      hasNext: !!nextContent
    };

    res.json(localizeObject(rawResponse, req.locale));
  } catch (err) {
    console.error('[PriStudy API] Get Content Error:', err);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// 2. 유저의 학습 진행 상황(잔디) 조회
studyRouter.get('/progress', verifyUser, async (req, res) => {
  try {
    const uid = req.user.uid;
    const docRef = db.collection(COLLECTIONS.STUDY_PROGRESS).doc(uid);
    const doc = await docRef.get();
    if (!doc.exists) {
      return res.json({ completed_dates: [], current_streak: 0, longest_streak: 0 });
    }
    const data = doc.data();
    
    // 이메일 누락된 기존 유저 자동 보정
    if (!data.email || data.email === 'unknown') {
      if (req.user.email) {
        data.email = req.user.email;
        await docRef.update({ email: req.user.email });
      }
    }
    
    res.json(data);
  } catch (err) {
    console.error('[PriStudy API] Get Progress Error:', err);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// 3. 특정 날짜 학습 완료 처리
studyRouter.post('/progress/:date', verifyUser, async (req, res) => {
  try {
    const uid = req.user.uid;
    const { date } = req.params; // "YYYY-MM-DD"
    // 실제 날짜이고 KST 오늘+1일 이하만 기록한다(SEC-1210-06) — 거절은 Firestore 를 부르지 않는다
    if (!isStudyDate(date)) return res.status(400).json({ error: 'Invalid date' });

    const docRef = db.collection(COLLECTIONS.STUDY_PROGRESS).doc(uid);
    const doc = await docRef.get();
    
    let progress = doc.exists ? doc.data() : {
      completed_dates: [],
      current_streak: 0,
      longest_streak: 0,
      last_study_date: null,
      email: req.user.email || 'unknown',
    };

    if (!progress.completed_dates.includes(date)) {
      progress.completed_dates.push(date);
      // 간단한 스트릭 계산 로직 (MVP: 날짜만 단순히 추가)
      progress.last_study_date = date;
      progress.email = req.user.email || progress.email || 'unknown';
      progress.current_streak += 1;
      if (progress.current_streak > progress.longest_streak) {
        progress.longest_streak = progress.current_streak;
      }
      
      await docRef.set(progress, { merge: true });
    } else {
      // 이미 잔디가 심어진 경우라도 이메일 정보가 없다면 업데이트
      if (!progress.email || progress.email === 'unknown') {
        if (req.user.email) {
          progress.email = req.user.email;
          await docRef.set({ email: req.user.email }, { merge: true });
        }
      }
    }
    
    res.json({ success: true, progress });
  } catch (err) {
    console.error('[PriStudy API] Update Progress Error:', err);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

export default studyRouter;
