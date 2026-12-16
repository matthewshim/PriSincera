/**
 * 다이어리 결정 기록 API — 다이어리 4판 2단계(B-2, WL:XnnsfVhm5demZxzhlzXM, 계획서 v1.3 4장)
 *
 * /api/pacenote/decisions — pacenote 라우터 안(verifyUser·apiLimiter·5kb 본문 제한을 그대로 받는다).
 *
 * 보안·개인정보(ISO 관문 A 조건 대조, 계획서 15장)
 *  (가) 저장은 pacenotes/{토큰 uid}/diary_decisions/{id} 하나. 경로의 uid는 verifyIdToken 결과뿐이고
 *      요청 본문·주소의 uid는 받지 않는다. 남의 id는 "없음"과 같은 404(존재 여부도 숨김).
 *      Admin SDK로만 읽고 쓴다. firestore.rules는 바꾸지 않는다(기본 차단 유지).
 *  (나) 사본 0: profile·days·weeks·개인화·AI·GA·email_logs·관리자 API에 결정 원문을 쓰지 않는다.
 *      서버 로그에는 경로 이름과 결과 코드만 남긴다(원문·id 0). 오류 응답에도 원문을 넣지 않는다.
 *  (다) 위기: 저장 때 정한 것·이유를 isCrisis로 검사해 crisis를 저장한다. crisis 기록은 화면에 쓰는 응답
 *      (목록·쪽지·적기·답)에 원문을 싣지 않는다(화면이 언어별 안내 전문을 보인다). 단 본인이 직접 누르는
 *      내보내기(GET /export)만은 위기 기록도 원문 그대로 준다 — 본인 기기로 받는 본인 기록 사본이라 제3자 눈에
 *      닿는 경로가 아니고, 빼면 자기 기록을 온전히 받을 권리에 어긋난다(PD 12/17 판정, 안내문은 붙이지 않는다).
 *  (마) 지우기: 문서 하나를 즉시 지운다. 다시 묻기는 같은 문서의 revisitDate라 함께 사라진다.
 *      시행 전·플래그 꺼짐에도 목록과 지우기는 늘 열어 둔다(처리방침 7항 "하나씩 바로 지울 수 있다", ISO 12/16 ①).
 *      한 사람 LIST_MAX 건에서 적기를 막아(409) 목록이 모든 기록을 보이게 한다.
 *  (바) 시행 전 저장 막기: 서버 플래그 DIARY_DECISIONS_ENABLED와 시작일 DIARY_DECISIONS_START(KST
 *      'YYYY-MM-DD', 없으면 DEFAULT_START = 처리방침 시행일 2026-12-17)가 둘 다 맞을 때만 열린다. 화면에서 숨기는 것은 보조다.
 *      두 값 모두 환경 변수라 코드 수정 없이 바꾼다(Service Operator, cloudbuild 대체값).
 *
 * 다시 볼 날은 칩 셋(1주·2주·1달) 또는 날짜 고르기(B-3: 내일~오늘+365일, KST). 칩은 서버가 날짜를 계산한다.
 */
import express from 'express';
import { db } from './pipeline/src/lib/firestore.mjs';
import { isCalendarDate, kstDay } from './src/data/inputGuards.mjs';
import { checkInput, revisitDateFrom, isDue, ANSWERS } from './src/data/diaryDecisions.mjs';

export { TEXT_MAX, REASON_MAX, REVISIT, REVISIT_PICK, PICK_MAX_DAYS, ANSWERS, revisitDateOf, revisitDateFrom, pickRange, checkInput, isDue } from './src/data/diaryDecisions.mjs';
import { isCrisis } from './src/data/waymarkCrisis.mjs';

export const DECISIONS_SUB = 'diary_decisions';
export const LIST_MAX = 300;               // 한 사람의 기록 상한. 적기를 여기서 막아 목록이 늘 전부를 보이게 한다(지우기 약속, ISO 12/16 ①)
const ID_RE = /^[A-Za-z0-9]{1,40}$/;       // Firestore 자동 id(20자) 꼴만. 그 밖은 조회 없이 404

/** 저장 시작일 기본값 = 처리방침 시행일(오너 12/16 17:50 "응 12/17 시행으로 개정해"). 환경 변수가 있으면 그 값 */
export const DEFAULT_START = '2026-12-17';

/** 플래그와 시작일 — 둘 다 맞아야 저장이 열린다. env를 그때그때 읽는다(재시작 없이 시험 가능)
 *  DIARY_DECISIONS_ENABLED 가 켜지지 않으면 닫힌다. DIARY_DECISIONS_START 가 없으면 DEFAULT_START,
 *  있는데 날짜 꼴이 틀리면 닫힌다(실수로 열리지 않게). 둘 다 Cloud Run 환경 변수라 코드 수정 없이 바꾼다. */
export function decisionsOpen(now = Date.now(), env = process.env) {
  const on = ['1', 'true', 'on'].includes(String(env.DIARY_DECISIONS_ENABLED || '').trim().toLowerCase());
  const raw = env.DIARY_DECISIONS_START;
  const start = raw === undefined || String(raw).trim() === '' ? DEFAULT_START : String(raw).trim();
  if (!on || !isCalendarDate(start)) return false;
  return kstDay(now) >= start;
}

/** 공개 열림 상태 GET /api/diary/status (B-3 E안, 계획서 v1.4 4-2) — 메일 잡이 읽는다.
 *  응답은 참·거짓 하나뿐(사용자·건수·날짜 0), 캐시하지 않는다. 한도는 server.mjs 의 /api/ apiLimiter 하나로 센다. */
export function diaryStatus(req, res) {
  res.set('Cache-Control', 'no-store');
  res.json({ decisions: decisionsOpen() });
}

/** 응답 꼴 — crisis 기록은 원문을 싣지 않는다 */
export function view(id, d) {
  const base = {
    id, crisis: !!d.crisis, createdDate: d.createdDate, revisitDate: d.revisitDate,
    status: d.status, answer: d.answer || null, snoozedUntil: d.snoozedUntil || null, revisedFrom: d.revisedFrom || null,
  };
  return d.crisis ? base : { ...base, text: d.text, reason: d.reason || '' };
}

/** 내보내기 꼴 — 본인 사본이라 위기 기록도 원문을 싣는다(PD 12/17). 화면 응답에는 쓰지 않는다.
 *  위기 검사 결과(crisis)는 싣지 않는다 — 위기 기록도 다른 기록과 똑같은 꼴·순서(ISO 권고, PD 채택 12/17) */
export function exportView(id, d) {
  const { crisis: _omit, ...rest } = view(id, d);
  return { ...rest, text: d.text || '', reason: d.reason || '' };
}

const col = (uid) => db.collection('pacenotes').doc(uid).collection(DECISIONS_SUB);
const log = (op, code) => console.log(`[Decisions] ${op} ${code}`);   // 경로 이름과 결과 코드만
const fail = (res, op, err) => {
  console.error(`[Decisions] ${op} 500 ${err?.code || 'error'}`);       // 메시지·스택은 남기지 않는다(원문이 섞일 여지 차단)
  return res.status(500).json({ error: 'Internal Server Error' });
};

/** 자기 문서만 — id 꼴이 틀리거나 없으면 null(호출 쪽이 404) */
async function ownDoc(uid, id) {
  if (!ID_RE.test(id || '')) return null;
  const ref = col(uid).doc(id);
  const snap = await ref.get();
  return snap.exists ? { ref, data: snap.data() } : null;
}

/** req.user 는 pacenote 라우터의 verifyUser 가 채운다 */
export function createDecisionsRouter() {
  const r = express.Router();
  const gate = (op) => (req, res, next) => {
    if (decisionsOpen()) return next();
    log(op, 403);
    return res.status(403).json({ error: 'not_open' });
  };

  // 목록 — 플래그와 상관없이 연다. 닫힌 뒤에도 자기 기록을 보고 지울 수 있어야 한다(시행 전에는 문서가 없어 빈 목록)
  r.get('/', async (req, res) => {
    try {
      const snap = await col(req.user.uid).orderBy('createdAt', 'desc').limit(LIST_MAX).get();
      const today = kstDay();
      const items = snap.docs.map((s) => view(s.id, s.data()));
      res.json({ today, items });
    } catch (err) { return fail(res, 'list', err); }
  });

  // 내보내기 — 본인이 .md 받기를 누를 때만 부른다. 위기 기록도 원문 그대로(PD 12/17), 캐시하지 않는다.
  //   목록과 같이 플래그와 상관없이 연다(닫힌 뒤에도 자기 기록 사본을 받을 수 있어야 한다).
  //   토큰 uid 로만 읽고, 서버에 파일을 남기거나 다른 곳으로 보내지 않는다. 로그는 경로 이름과 결과 코드뿐
  r.get('/export', async (req, res) => {
    try {
      res.set('Cache-Control', 'no-store');
      const snap = await col(req.user.uid).orderBy('createdAt', 'desc').limit(LIST_MAX).get();
      res.json({ items: snap.docs.map((s) => exportView(s.id, s.data())) });
      log('export', 200);
    } catch (err) { return fail(res, 'export', err); }
  });

  // 오늘 쪽지
  r.get('/due', async (req, res) => {
    if (!decisionsOpen()) return res.status(404).json({ error: 'Not found' });
    try {
      const snap = await col(req.user.uid).orderBy('createdAt', 'desc').limit(LIST_MAX).get();
      const today = kstDay();
      const items = snap.docs.filter((s) => isDue(s.data(), today)).map((s) => view(s.id, s.data()))
        .sort((a, b) => a.revisitDate.localeCompare(b.revisitDate));
      res.json({ today, items });
    } catch (err) { return fail(res, 'due', err); }
  });

  // 적기
  r.post('/', gate('create'), async (req, res) => {
    const input = checkInput(req.body);
    const revisitDate = revisitDateFrom(req.body);   // 칩 셋 또는 날짜 고르기(B-3)
    if (input.error || !revisitDate) { log('create', 400); return res.status(400).json({ error: 'invalid' }); }
    try {
      let revisedFrom = null;
      if (req.body.revisedFrom != null) {
        const prev = await ownDoc(req.user.uid, String(req.body.revisedFrom));
        if (!prev) { log('create', 400); return res.status(400).json({ error: 'invalid' }); }
        revisedFrom = prev.ref.id;
      }
      const count = (await col(req.user.uid).count().get()).data().count;   // 집계(문서를 읽지 않음, ISO 12/16 참고 ②)
      if (count >= LIST_MAX) { log('create', 409); return res.status(409).json({ error: 'full' }); }
      const crisis = isCrisis(input.text, input.reason);
      const doc = {
        text: input.text, reason: input.reason, revisitDate,
        createdAt: new Date(), createdDate: kstDay(),
        status: 'waiting', answer: null, snoozedUntil: null, crisis, revisedFrom, mailedOn: null,
      };
      const ref = await col(req.user.uid).add(doc);
      log('create', 201);
      res.status(201).json({ item: view(ref.id, doc) });
    } catch (err) { return fail(res, 'create', err); }
  });

  // 쪽지 답 — 그대로 간다·고쳐 쓴다·아직 모르겠다. "고쳐 쓴다"는 화면이 revisedFrom 으로 새 결정을 연다
  r.post('/:id/answer', gate('answer'), async (req, res) => {
    const answer = req.body?.answer;
    if (!ANSWERS.includes(answer)) { log('answer', 400); return res.status(400).json({ error: 'invalid' }); }
    try {
      const own = await ownDoc(req.user.uid, req.params.id);
      if (!own) { log('answer', 404); return res.status(404).json({ error: 'Not found' }); }
      const patch = { status: 'answered', answer, answeredAt: new Date(), snoozedUntil: null };
      await own.ref.update(patch);
      log('answer', 200);
      res.json({ item: view(own.ref.id, { ...own.data, ...patch }) });
    } catch (err) { return fail(res, 'answer', err); }
  });

  // 나중에 — 내일 다시 쪽지(메일은 다시 보내지 않음)
  r.post('/:id/snooze', gate('snooze'), async (req, res) => {
    try {
      const own = await ownDoc(req.user.uid, req.params.id);
      if (!own) { log('snooze', 404); return res.status(404).json({ error: 'Not found' }); }
      if (own.data.status !== 'waiting') { log('snooze', 409); return res.status(409).json({ error: 'answered' }); }
      const patch = { snoozedUntil: kstDay(Date.now(), 1) };
      await own.ref.update(patch);
      log('snooze', 200);
      res.json({ item: view(own.ref.id, { ...own.data, ...patch }) });
    } catch (err) { return fail(res, 'snooze', err); }
  });

  // 위기 쪽지 닫기 — 답을 만들지 않는다(PD 12/16). status 하나만 'shown' 으로, answer 는 비운 채.
  // 위기 문서에만, 자기 문서에만, 적기와 같은 플래그로. 다시 볼 날이 와도 isDue(waiting 만)에 걸리지 않는다
  r.post('/:id/dismiss', gate('dismiss'), async (req, res) => {
    try {
      const own = await ownDoc(req.user.uid, req.params.id);
      if (!own) { log('dismiss', 404); return res.status(404).json({ error: 'Not found' }); }
      if (!own.data.crisis) { log('dismiss', 400); return res.status(400).json({ error: 'invalid' }); }
      if (own.data.status !== 'waiting') { log('dismiss', 409); return res.status(409).json({ error: 'answered' }); }
      const patch = { status: 'shown' };
      await own.ref.update(patch);
      log('dismiss', 200);
      res.json({ item: view(own.ref.id, { ...own.data, ...patch }) });
    } catch (err) { return fail(res, 'dismiss', err); }
  });

  // "메일로 다시 묻지 않기"(B-3, handoff_v4b 16장·계획서 4-4) — pacenotes/{uid}.settings.noMailRevisit 하나만 쓴다.
  // 본문은 { noMailRevisit: boolean } 만 받는다. 메일 잡이 발송 때 읽으므로 이미 예약된 다시 묻기에도 바로 적용된다
  r.patch('/me/mail-revisit', gate('mail-revisit'), async (req, res) => {
    const v = req.body?.noMailRevisit;
    if (typeof v !== 'boolean') { log('mail-revisit', 400); return res.status(400).json({ error: 'invalid' }); }
    try {
      await db.collection('pacenotes').doc(req.user.uid).set({ settings: { noMailRevisit: v } }, { merge: true });
      log('mail-revisit', 200);
      res.json({ noMailRevisit: v });
    } catch (err) { return fail(res, 'mail-revisit', err); }
  });

  // 지우기 — 늘 열려 있다(시행 전·플래그 꺼짐에도)
  r.delete('/:id', async (req, res) => {
    try {
      const own = await ownDoc(req.user.uid, req.params.id);
      if (!own) { log('delete', 404); return res.status(404).json({ error: 'Not found' }); }
      await own.ref.delete();
      log('delete', 200);
      res.json({ ok: true });
    } catch (err) { return fail(res, 'delete', err); }
  });

  return r;
}
