// 구독 고지(고지형) — 계정 대화상자(DiaryAccount) 구독 버튼 아래 한 줄, 3로케일, /privacy 링크, 사실과 다른 약속 없음 (WL:OnutVZvfIdYIas0gbdqA)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const L = Object.fromEntries(['ko', 'en', 'ja'].map((l) => [l, JSON.parse(fs.readFileSync(`src/locales/${l}.json`, 'utf8'))]));
const SRC = fs.readFileSync('src/components/relearn/DiaryAccount.jsx', 'utf8');   // 옛 AppHeader(계정 대화상자는 책 안 설정 단추로, WL:eNNSkssuZsahc4vG6As9)

test('문구 — 3로케일 키 존재, ko 는 기준안 그대로(오너 결정 30일 삭제 문장 포함), 즉시 삭제 약속 없음', () => {
  assert.equal(L.ko.relearn.sub.notice, '구독하면 로그인한 이메일 주소로 매일 학습 메일을 보내 드립니다. 이메일 주소는 메일 발송에만 씁니다. 해지하면 메일 발송은 바로 멈추고, 구독 정보는 30일 뒤 삭제합니다(발송 기록은 90일 보관). 구독하지 않아도 서비스는 그대로 이용할 수 있습니다.');
  assert.equal(L.en.relearn.sub.notice, 'If you subscribe, we’ll send a daily learning email to the address you signed in with. We use your email address only to send these emails. If you unsubscribe, emails stop right away; your subscription record is deleted after 30 days (sending logs are kept for 90 days). You can keep using the service without subscribing.');
  assert.equal(L.ja.relearn.sub.notice, '購読すると、ログインしたメールアドレスに毎日学習メールをお送りします。メールアドレスはメール送信にのみ使います。購読を解除するとメール送信はすぐに止まり、購読情報は30日後に削除します(送信記録は90日間保管)。購読しなくてもサービスはそのままご利用いただけます。');
  for (const l of ['ko', 'en', 'ja']) {
    const { notice, noticePrivacy } = L[l].relearn.sub;
    assert.ok(notice && noticePrivacy, l);
    // 삭제는 「보존 기간 뒤」로만 — 즉시·바로 삭제 약속은 실제 처리(purge 30일)와 다르다
    assert.ok(!/(즉시|바로|곧바로)\s*(삭제|지웁|파기)|delete[sd]?\s+(immediately|right away|at once)|(immediately|right away)\s+delete|(すぐ|直ちに|即時)に?(削除|消去)/i.test(notice), `${l}: 즉시 삭제 약속`);
    assert.equal(noticePrivacy, L[l].footer.privacy, `${l}: 푸터 처리방침 라벨과 같은 이름`);
  }
});

test('화면 — 구독 버튼(미구독·재시도)일 때만, t() 텍스트 + /privacy Link, innerHTML 없음', () => {
  const i = SRC.indexOf("t('relearn.sub.notice')");
  assert.ok(i > 0);
  const block = SRC.slice(SRC.lastIndexOf('{(', i), SRC.indexOf('</p>', i) + 4);
  assert.match(block, /^\{\(subState === 'unsubscribed' \|\| subState === 'error'\) && \(/);
  assert.match(block, /<Link to="\/privacy" onClick=\{\(\) => setPop\(null\)\}>\{t\('relearn\.sub\.noticePrivacy'\)\}<\/Link>/);
  assert.ok(!/dangerouslySetInnerHTML/.test(SRC));
  // 구독 버튼 행 바로 다음에 온다
  assert.ok(SRC.indexOf("t('relearn.sub.retry')") < i && i < SRC.indexOf("t('relearn.app.unsubAsk')"));
});

test('범위 — 구독 고지에는 체크박스 없음(고지형), 새 요청 없음', () => {
  // B-3: 대화상자의 체크 칸은 "메일로 다시 묻지 않기" 하나뿐(handoff_v4b 16장) — 구독 고지 블록에는 없다
  assert.equal((SRC.match(/type="checkbox"/g) || []).length, 1);
  const i = SRC.indexOf("t('relearn.sub.notice')");
  assert.ok(!/type="checkbox"/.test(SRC.slice(SRC.lastIndexOf('{(', i), SRC.indexOf('</p>', i))));
  assert.ok(SRC.indexOf('type="checkbox"') > SRC.indexOf("t('relearn.app.unsubBtn')"), '체크 칸은 구독 해지 줄 아래(addendum_b 3장)');
  assert.ok(!/\bfetch\(|axios|\/api\//.test(SRC));
});

test('보존 기간 — 문구의 30·90 = purge.mjs 상수 = 처리방침 2항, 삭제 대상은 「구독 정보」, 발송은 active 구독자만', async () => {
  const { UNSUBSCRIBED_RETENTION_DAYS, EMAIL_LOG_RETENTION_DAYS } = await import('../pipeline/src/lib/purge.mjs');
  const pat = {
    ko: [/구독 정보는 (\d+)일 뒤 삭제/, /발송 기록은 (\d+)일 보관/],
    en: [/subscription record is deleted after (\d+) days/, /sending logs are kept for (\d+) days/],
    ja: [/購読情報は(\d+)日後に削除/, /送信記録は(\d+)日間保管/],
  };
  // 처리방침 2항의 같은 두 줄(해지한 구독 이메일 / 발송 기록 수신 주소)
  const policy = {
    ko: [/해지한 구독 이메일: 해지 후 (\d+)일/, /메일 발송 기록의 수신 주소, 발송 실패 기록: (\d+)일/],
    en: [/Unsubscribed email: (\d+) days after unsubscribing/, /Recipient addresses in send logs, failed-send records: (\d+) days/],
    ja: [/購読を解除したメールアドレス: 解除後(\d+)日/, /メール送信記録の送信先アドレス、送信失敗の記録: (\d+)日/],
  };
  for (const l of ['ko', 'en', 'ja']) {
    const n = L[l].relearn.sub.notice, p = L[l].sitePrivacy.sections[1].body;
    const [sub, log] = pat[l].map((re) => re.exec(n));
    const [psub, plog] = policy[l].map((re) => re.exec(p));
    assert.ok(sub && log && psub && plog, l);
    assert.equal(Number(sub[1]), UNSUBSCRIBED_RETENTION_DAYS, `${l}: 30`); assert.equal(Number(psub[1]), UNSUBSCRIBED_RETENTION_DAYS, `${l}: 처리방침 30`);
    assert.equal(Number(log[1]), EMAIL_LOG_RETENTION_DAYS, `${l}: 90`); assert.equal(Number(plog[1]), EMAIL_LOG_RETENTION_DAYS, `${l}: 처리방침 90`);
    // 이메일 주소 전체를 지운다는 약속은 하지 않는다(발송 기록·로그인 계정에 남는다)
    assert.ok(!/이메일 주소는 \d+일 뒤 삭제|address is deleted|メールアドレスは\d+日後に削除/.test(n), `${l}: 범위 과대`);
  }
  // 「해지하면 발송은 바로 멈춘다」의 근거 — 데일리 발송은 composer 가 status=='active' 만 읽어 보낸다
  const sub = fs.readFileSync('pipeline/src/lib/subscribers.mjs', 'utf8');
  assert.match(sub, /export async function getActiveSubscribers\(\) \{\s*const snap = await db\.collection\(COLLECTIONS\.SUBSCRIBERS\)\s*\.where\('status', '==', 'active'\)/);
  const comp = fs.readFileSync('pipeline/src/composer.mjs', 'utf8');
  assert.match(comp, /const subscribers = await getActiveSubscribers\(\);/);
  assert.match(comp, /dispatchDailyEmail\(todayStr, finalArticles, subscribers,/);
});
