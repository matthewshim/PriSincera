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
 *  (다) 위기: 저장 때 정한 것·이유를 isCrisis로 검사해 crisis를 저장한다. crisis 기록은 어느 응답에도
 *      원문을 싣지 않는다(화면이 언어별 안내 전문을 보인다).
 *  (마) 지우기: 문서 하나를 즉시 지운다. 다시 묻기는 같은 문서의 revisitDate라 함께 사라진다.
 *      시행 전·플래그 꺼짐에도 목록과 지우기는 늘 열어 둔다(처리방침 7항 "하나씩 바로 지울 수 있다", ISO 12/16 ①).
 *      한 사람 LIST_MAX 건에서 적기를 막아(409) 목록이 모든 기록을 보이게 한다.
 *  (바) 시행 전 저장 막기: 서버 플래그 DIARY_DECISIONS_ENABLED와 시작일 DIARY_DECISIONS_START(KST
 *      'YYYY-MM-DD', 처리방침 시행일)가 둘 다 맞을 때만 열린다. 화면에서 숨기는 것은 보조다.
 *      두 값 모두 환경 변수라 코드 수정 없이 바꾼다(Service Operator, cloudbuild 대체값).
 *
 * 다시 볼 날은 칩 셋(1주·2주·1달)만 받는다. 날짜 고르기는 B-3(PD 12/16). 서버가 날짜를 계산한다.
 */
import express from 'express';
import { db } from './pipeline/src/lib/firestore.mjs';
import { isCalendarDate, isString, kstDay } from './src/data/inputGuards.mjs';
import { isCrisis } from './src/data/waymarkCrisis.mjs';

export const DECISIONS_SUB = 'diary_decisions';
export const TEXT_MAX = 200;
export const REASON_MAX = 1000;
export const LIST_MAX = 300;               // 한 사람의 기록 상한. 적기를 여기서 막아 목록이 늘 전부를 보이게 한다(지우기 약속, ISO 12/16 ①)
export const REVISIT = ['1w', '2w', '1m'];
export const ANSWERS = ['keep', 'revise', 'unsure'];
const ID_RE = /^[A-Za-z0-9]{1,40}$/;       // Firestore 자동 id(20자) 꼴만. 그 밖은 조회 없이 404
// 제어문자: 정한 것은 줄바꿈까지 거부, 이유는 줄바꿈(\n)만 허용
const CTRL_ALL = /[\u0000-\u001F\u007F]/;
const CTRL_BUT_NL = /[\u0000-\u0009\u000B-\u001F\u007F]/;

/** 플래그와 시작일 — 둘 다 맞아야 저장이 열린다. env를 그때그때 읽는다(재시작 없이 시험 가능) */
export function decisionsOpen(now = Date.now(), env = process.env) {
  const on = ['1', 'true', 'on'].includes(String(env.DIARY_DECISIONS_ENABLED || '').trim().toLowerCase());
  const start = String(env.DIARY_DECISIONS_START || '').trim();
  if (!on || !isCalendarDate(start)) return false;   // 시작일이 없거나 틀리면 닫힌다(실수로 열리지 않게)
  return kstDay(now) >= start;
}

/** 칩 → 다시 볼 날(KST). 1달은 같은 날짜의 다음 달, 없는 날(1/31 → 2/31)은 그 달 마지막 날 */
export function revisitDateOf(chip, now = Date.now()) {
  const today = kstDay(now);
  if (chip === '1w') return kstDay(now, 7);
  if (chip === '2w') return kstDay(now, 14);
  if (chip !== '1m') return null;
  const [y, m, d] = today.split('-').map(Number);
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();      // 다음 달 마지막 날
  return new Date(Date.UTC(y, m, Math.min(d, last))).toISOString().slice(0, 10);
}

/** 입력 검사 → { text, reason } 또는 오류 키 */
export function checkInput(body) {
  const { text, reason = '' } = body || {};
  if (!isString(text) || !isString(reason)) return { error: 'invalid' };
  // 제어문자는 다듬기 전에 본다(끝의 탭·\r 이 trim 으로 지워져 통과하지 않게)
  if (CTRL_ALL.test(text) || CTRL_BUT_NL.test(reason)) return { error: 'invalid' };
  const t = text.trim(); const r = reason.trim();
  if (!t || [...t].length > TEXT_MAX) return { error: 'invalid' };
  if ([...r].length > REASON_MAX) return { error: 'invalid' };
  return { text: t, reason: r };
}

/** 응답 꼴 — crisis 기록은 원문을 싣지 않는다 */
export function view(id, d) {
  const base = {
    id, crisis: !!d.crisis, createdDate: d.createdDate, revisitDate: d.revisitDate,
    status: d.status, answer: d.answer || null, snoozedUntil: d.snoozedUntil || null, revisedFrom: d.revisedFrom || null,
  };
  return d.crisis ? base : { ...base, text: d.text, reason: d.reason || '' };
}

/** 오늘 쪽지 대상 — 기다리는 것 중 다시 볼 날이 왔고, "나중에"가 지난 것 */
export const isDue = (d, today) => d.status === 'waiting' && d.revisitDate <= today && (!d.snoozedUntil || d.snoozedUntil <= today);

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
    const revisitDate = revisitDateOf(req.body?.revisit);
    if (input.error || !revisitDate) { log('create', 400); return res.status(400).json({ error: 'invalid' }); }
    try {
      let revisedFrom = null;
      if (req.body.revisedFrom != null) {
        const prev = await ownDoc(req.user.uid, String(req.body.revisedFrom));
        if (!prev) { log('create', 400); return res.status(400).json({ error: 'invalid' }); }
        revisedFrom = prev.ref.id;
      }
      const count = (await col(req.user.uid).orderBy('createdAt', 'desc').limit(LIST_MAX).get()).docs.length;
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
