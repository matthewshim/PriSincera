// Waymark 먼저 찾아옴 — 이메일·푸시 문구 (waymark-nudge.mjs 에서 분리, SEC-1210-07)
// 잡 파일은 import 즉시 잡이 돈다 → 렌더만 따로 두어 테스트가 부를 수 있게 한다.
// 제목은 사용자 입력: HTML 에는 escape 해서, 푸시(data 필드, 텍스트)에는 그대로 넣는다.
// 치환은 함수형 — 제목 안의 '$&'·'$`' 같은 치환 패턴이 해석되지 않는다. 길이는 렌더 시점에도 LIMITS.title 로 자른다.
import { LIMITS } from './waymarkModel.mjs';
import { escapeHtml } from './inputGuards.mjs';

// 이메일 카피 (type × locale). {title} 치환. 서버 렌더(이메일은 React 클라가 아님).
export const EMAIL = {
  ko: {
    checkin: { subject: '그 결정, 어떻게 지내고 있어요?', line: '"{title}", 그 결정 이후 어떻게 지내고 있어요? 잠깐 안부가 궁금했어요.' },
    midterm: { subject: '그 결정, 중간쯤 왔어요', line: '"{title}", 중간쯤 왔습니다. 지금 마음은 어떤가요?' },
    retro:   { subject: '한 달 전 그 갈림길, 지금 돌아보면 어때요?', line: '"{title}" — 한 달쯤 지났어요. 지금 돌아보면 어떤가요?' },
    cta: '앱에서 이어서 이야기하기', foot: 'Waymark은 대신 결정하지 않아요. 곁에서 함께 돌아볼 뿐이에요.',
  },
  en: {
    checkin: { subject: 'How are you doing with that decision?', line: '"{title}" — how have you been since that decision? Just wanted to check in.' },
    midterm: { subject: "You're about halfway", line: '"{title}" — you’re about halfway. How does it feel now?' },
    retro:   { subject: 'Looking back a month later', line: '"{title}" — it’s been about a month. How do you see it now?' },
    cta: 'Continue in the app', foot: 'Waymark never decides for you. It just looks back with you.',
  },
  ja: {
    checkin: { subject: 'あの決断、その後どうですか？', line: '「{title}」、あの決断の後どうしていますか？ 少し気になりました。' },
    midterm: { subject: 'あの決断、半ばまで来ました', line: '「{title}」、半ばまで来ました。今の気持ちはどうですか？' },
    retro:   { subject: '一ヶ月前のあの分かれ道、振り返ってどうですか？', line: '「{title}」— 一ヶ月ほど経ちました。今振り返ってどうですか？' },
    cta: 'アプリで続ける', foot: 'Waymarkは代わりに決めません。そばで一緒に振り返るだけです。',
  },
};

const clampTitle = (t) => String(t ?? '').slice(0, LIMITS.title);
const copy = (locale) => EMAIL[locale] || EMAIL.ko;

export function renderHtml(locale, type, title, href) {
  const L = copy(locale);
  const safe = escapeHtml(clampTitle(title));
  const line = L[type].line.replace('{title}', () => safe);
  return `<div style="max-width:480px;margin:0 auto;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#1a1a2e;line-height:1.6;padding:24px">
  <div style="font-size:18px;font-weight:600;color:#6366f1;margin-bottom:16px">Waymark</div>
  <p style="font-size:16px;margin:0 0 24px">${line}</p>
  <a href="${href}" style="display:inline-block;background:#6366f1;color:#fff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 22px;border-radius:6px">${L.cta} &rarr;</a>
  <p style="font-size:12px;color:#8a8aa0;margin:28px 0 0">${L.foot}</p>
</div>`;
}

// 웹푸시 본문 — 텍스트라 escape 하지 않는다.
export function pushBody(locale, type, title) {
  const t = clampTitle(title);
  return copy(locale)[type].line.replace('{title}', () => t);
}
