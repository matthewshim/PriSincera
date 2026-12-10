// 구독 고지(고지형) — AppHeader 구독 버튼 아래 한 줄, 3로케일, /privacy 링크, 사실과 다른 약속 없음 (WL:OnutVZvfIdYIas0gbdqA)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const L = Object.fromEntries(['ko', 'en', 'ja'].map((l) => [l, JSON.parse(fs.readFileSync(`src/locales/${l}.json`, 'utf8'))]));
const SRC = fs.readFileSync('src/components/relearn/AppHeader.jsx', 'utf8');

test('문구 — 3로케일 키 존재, ko 는 기준안 그대로, 해지 시 삭제·보관 약속 없음', () => {
  assert.equal(L.ko.relearn.sub.notice, '구독하면 로그인한 이메일 주소로 매일 학습 메일을 보내 드립니다. 이메일 주소는 메일 발송에만 씁니다. 구독하지 않아도 서비스는 그대로 이용할 수 있습니다.');
  for (const l of ['ko', 'en', 'ja']) {
    const { notice, noticePrivacy } = L[l].relearn.sub;
    assert.ok(notice && noticePrivacy, l);
    assert.ok(!/지웁|삭제|파기|즉시|delete|erase|remov|削除|消去/i.test(notice), `${l}: 삭제 약속`);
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

test('범위 — 체크박스·새 요청 없음', () => {
  assert.ok(!/type="checkbox"/.test(SRC));
  assert.ok(!/\bfetch\(|axios|\/api\//.test(SRC));
});
