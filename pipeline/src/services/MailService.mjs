/**
 * MailService — 이메일 HTML 렌더링, 전송, 전송 결과 이력 기록 전담
 */
import { sendToSubscribers } from '../lib/mailer.mjs';
import { buildDailyEmailParams, prepareDailyEmail } from '../lib/daily-email.mjs';
import { buildUnsubscribeUrl } from '../lib/subscribers.mjs';
import { db, COLLECTIONS } from '../lib/firestore.mjs';
import { reportDegraded } from '../lib/job-run.mjs';
import { markMailed } from '../lib/diary-revisit.mjs';

/**
 * 당일 이메일 발송이 진행 중이거나 완료되었는지 확인합니다.
 * @param {string} todayStr 
 * @returns {Promise<boolean>}
 */
export async function isEmailAlreadySent(todayStr) {
  if (!db) return false;
  try {
    const doc = await db.collection(COLLECTIONS.EMAIL_LOGS).doc(`daily-${todayStr}`).get();
    return doc.exists;
  } catch (err) {
    console.error(`[MailService] 발송 여부 확인 실패: ${err.message}`);
    return false;
  }
}

/**
 * 데일리 이메일을 발송하고 그 결과를 Firestore에 기록합니다.
 * 
 * @param {string} todayStr 
 * @param {Array} finalArticles 
 * @param {Array} subscribers 
 * @param {Object} [studyData]  study_content/{date} (prompt·jp)
 * @param {Object} [trackFeed]  GCS daily/junior_{date}.json — cards[0] 이 Tech Track 카드가 된다. 없으면 카드 생략
 * @param {Object} [revisit]    diary-revisit collectRevisitLines 결과({lines, refs}). 없으면 줄 없이 발송
 * @param {Object} [deps]       시험용 주입 — { send }(기본 mailer.sendToSubscribers)
 */
export async function dispatchDailyEmail(todayStr, finalArticles, subscribers, studyData, trackFeed, revisit = null, { send = sendToSubscribers } = {}) {
  // 메일 v2(개편 6단계): 앱 링크는 전부 /relearn/today — 템플릿이 고정으로 건다.
  // 발송 전 렌더 가드: v2 → (실패 시) v1 → (둘 다 실패 시) 발송 중단 + degraded.
  // 중단은 아래 Pending 락보다 먼저 일어나므로 락이 남지 않아 재실행으로 다시 보낼 수 있다.
  const params = buildDailyEmailParams({ date: todayStr, articles: finalArticles, studyData, trackFeed });
  const prepared = prepareDailyEmail(params, { onDegraded: reportDegraded });
  if (!prepared.version) {
    console.error(`[MailService] ❌ 메일 렌더 실패(v2·v1) — 발송하지 않습니다. ${prepared.errors.join(' / ')}`);
    return { sent: 0, failed: 0, total: subscribers.length, results: [], aborted: true };
  }
  console.log(`[MailService] 메일 템플릿 ${prepared.version} 로 발송합니다.`);

  const subject = prepared.subject;

  // 발송 시작 전 Pending(Lock) 상태 기록하여 중복 트리거 차단
  try {
    if (db) {
      await db.collection(COLLECTIONS.EMAIL_LOGS).doc(`daily-${todayStr}`).set({
        date: todayStr,
        status: 'pending',
        subject: subject,
        startedAt: new Date().toISOString()
      });
      console.log(`[MailService] 🔒 중복 발송 방지를 위한 Pending 락 생성: daily-${todayStr}`);
    }
  } catch (err) {
    console.error(`[MailService] Pending 락 생성 실패: ${err.message}`);
  }

  // 구독자별 개인화된 HTML 렌더링 (unsubscribe URL 개별 생성)
  // 다시 묻기 줄(B-3): 수신자 이메일로 그 사람 줄만 꺼내 그 사람 HTML 에만 넣는다. v1 폴백이면 넣지 않는다
  const revisitLines = prepared.revisitSupported && revisit?.lines instanceof Map ? revisit.lines : new Map();
  const htmlRenderer = (subscriberEmail) => prepared.renderHtml(
    buildUnsubscribeUrl(subscriberEmail),
    revisitLines.get(String(subscriberEmail || '').trim().toLowerCase()) || null,
  );
  const revisitLineCount = [...revisitLines.values()].reduce((n, v) => n + (v?.items?.length || 0), 0);

  // 발송 실행
  const emailResult = await send(subject, htmlRenderer, subscribers);

  // Firestore 이력 저장
  try {
    if (db) {
      // 이미 생성된 Pending 문서를 업데이트
      await db.collection(COLLECTIONS.EMAIL_LOGS).doc(`daily-${todayStr}`).update({
        status: 'completed',
        totalRecipients: emailResult.total,
        successCount: emailResult.sent,
        failedCount: emailResult.failed,
        sentAt: new Date().toISOString(),
        revisitLineCount,   // 건수만 — 줄 내용·결정 id·수신자별 내용은 남기지 않는다(ISO (라))
        results: emailResult.results.map(r => ({ to: r.to, success: r.success, error: r.error || null }))
      });
      console.log(`[MailService] 발송 이력 Firestore 저장 완료: daily-${todayStr}`);

      // 발송 실패 내역 별도 보관 (재시도 큐)
      if (emailResult.failed > 0) {
        const batch = db.batch();
        let failedCount = 0;
        for (const res of emailResult.results) {
          if (!res.success) {
            const docRef = db.collection(COLLECTIONS.FAILED_EMAILS).doc();
            batch.set(docRef, {
              date: todayStr,
              to: res.to,
              error: res.error,
              status: 'pending_retry',
              createdAt: new Date().toISOString()
            });
            failedCount++;
          }
        }
        await batch.commit();
        console.log(`[MailService] ⚠️ 발송 실패 ${failedCount}건을 failed_emails 컬렉션에 등록했습니다.`);
      }
    }
  } catch (err) {
    console.error(`[MailService] 발송 이력 저장 실패: ${err.message}`);
  }

  // 보낸 사람의 결정에 mailedOn 을 적어 재실행 때 다시 넣지 않는다(v2 로 보낸 경우만)
  if (revisitLines.size && revisit?.refs instanceof Map) {
    const n = await markMailed(revisit.refs, emailResult.results, todayStr);
    console.log(`[MailService] 다시 묻기 줄 ${revisitLineCount}개 포함 · mailedOn 기록 ${n}건`);
  }

  return emailResult;
}
