// Waymark 먼저 찾아옴 발송 Job (M1-B.1) — Cloud Run Job (prisincera-web 이미지로 실행).
// 도래 decisionEvents 조회 → 종료/조용시간 체크 → 동반 메시지+알림 기록 → 이메일 발송 → status=sent.
// 실행: node waymark-nudge.mjs  (로컬은 ADC 필요: gcloud auth application-default login)
// 웹푸시(FCM)는 M1-B.2에서 추가. 정본: docs/waymark/mvp_build_plan.md §5
import { db, auth, FieldValue, messaging } from './pipeline/src/lib/firestore.mjs';
import { sendEmail } from './pipeline/src/lib/mailer.mjs';
import { COLLECTIONS } from './src/data/waymarkModel.mjs';
import { EMAIL, renderHtml, pushBody } from './src/data/waymarkNudgeMail.mjs';
import { withJobRun } from './pipeline/src/lib/job-run.mjs';

const APP_BASE = 'https://www.prisincera.com/waymark/app';

// 조용시간(HH:MM, 기본 Asia/Seoul). 자정 넘김(22:00~08:00) 처리.
function inQuietHours(now, quietStart, quietEnd, tz = 'Asia/Seoul') {
  const hm = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).format(now);
  const toMin = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
  const cur = toMin(hm), s = toMin(quietStart), e = toMin(quietEnd);
  return s <= e ? (cur >= s && cur < e) : (cur >= s || cur < e);
}

async function run() {
  const now = new Date();
  const snap = await db.collection(COLLECTIONS.events).where('status', '==', 'scheduled').get();
  let sent = 0, skipped = 0, canceled = 0;

  for (const doc of snap.docs) {
    const ev = { id: doc.id, ...doc.data() };
    const dueMs = ev.scheduledAt?.toMillis ? ev.scheduledAt.toMillis() : 0;
    if (!dueMs || dueMs > now.getTime()) continue; // 미도래

    const dSnap = await db.collection(COLLECTIONS.decisions).doc(ev.decisionId).get();
    if (!dSnap.exists) { await doc.ref.update({ status: 'canceled' }); canceled++; continue; }
    const dec = dSnap.data();
    if (dec.status === 'closed') { await doc.ref.update({ status: 'canceled' }); canceled++; continue; }

    const uSnap = await db.collection(COLLECTIONS.users).doc(ev.uid).get();
    const st = uSnap.exists ? uSnap.data() : {};
    if (inQuietHours(now, st.quietStart || '22:00', st.quietEnd || '08:00')) { skipped++; continue; } // 조용시간 → 다음 틱으로 연기(scheduled 유지)
    const locale = st.locale || 'ko';

    // 동반 메시지(클라가 waymark.home.ask.{type}로 렌더) + 알림 + 이벤트 sent (멱등: status 가드)
    const msgRef = db.collection(COLLECTIONS.decisions).doc(ev.decisionId).collection(COLLECTIONS.decisionMessages).doc();
    const notiRef = db.collection(COLLECTIONS.notifications).doc();
    const batch = db.batch();
    batch.set(msgRef, { type: ev.type, tone: ev.tone || null, templateId: `ask.${ev.type}`, source: 'template', vars: { title: dec.title }, createdAt: FieldValue.serverTimestamp() });
    batch.set(notiRef, { uid: ev.uid, decisionId: ev.decisionId, type: ev.type, read: false, createdAt: FieldValue.serverTimestamp() });
    batch.update(doc.ref, { status: 'sent', sentAt: FieldValue.serverTimestamp() });
    await batch.commit();

    if (st.emailOptIn !== false) {
      try {
        const user = await auth.getUser(ev.uid);
        if (user.email) {
          const L = (EMAIL[locale] || EMAIL.ko)[ev.type];
          await sendEmail(user.email, L.subject, renderHtml(locale, ev.type, dec.title, `${APP_BASE}/d/${ev.decisionId}`));
        }
      } catch (e) { console.warn(`[waymark-nudge] email fail uid=${ev.uid}: ${e.message}`); }
    }
    // 웹푸시(FCM) — 등록 토큰에 발송(이메일과 병행, iOS는 설치 시 수신)
    if (st.pushEnabled && Array.isArray(st.fcmTokens) && st.fcmTokens.length) {
      try {
        const LT = (EMAIL[locale] || EMAIL.ko)[ev.type];
        const resp = await messaging.sendEachForMulticast({
          tokens: st.fcmTokens,
          data: { decisionId: String(ev.decisionId), type: String(ev.type), title: LT.subject, body: pushBody(locale, ev.type, dec.title), link: APP_BASE + '/d/' + ev.decisionId },
        });
        const bad = [];
        resp.responses.forEach((r, i) => { const c = r.success ? null : (r.error && r.error.code); if (c === 'messaging/registration-token-not-registered' || c === 'messaging/invalid-registration-token' || c === 'messaging/invalid-argument') bad.push(st.fcmTokens[i]); });
        if (bad.length) await db.collection(COLLECTIONS.users).doc(ev.uid).update({ fcmTokens: FieldValue.arrayRemove(...bad) });
      } catch (e) { console.warn('[waymark-nudge] push fail uid=' + ev.uid + ': ' + e.message); }
    }
    sent++;
  }
  console.log(`[waymark-nudge] 완료: sent=${sent} skipped(quiet)=${skipped} canceled=${canceled} (총 scheduled ${snap.size})`);
}

withJobRun('waymark-nudge', run).then(() => process.exit(0)).catch((e) => { console.error('[waymark-nudge] fatal:', e); process.exit(1); });
