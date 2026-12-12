/* Waymark 위기 표현 검사식과 안내문 — **이 파일이 정본이다.**
   서버(waymark-api.mjs)와 화면(WaymarkApp.jsx)이 함께 읽는다. 다른 곳에 복제하지 않는다.
   안내문을 바꾸려면 오너 승인이 필요하다. */
export const CRISIS_RE = /(자살|목숨을|죽고\s*싶|죽어버리|자해|해치고\s*싶|사라지고\s*싶|suicide|kill myself|end my life|hurt myself|死にたい|自殺|消えたい|リストカット|自傷|逝きたい)/i; // i18n-ok: 세 언어 공용 검사식(UI 문구 아님)
export const CRISIS_MSG_BY_LANG = {
  ko: '지금 많이 힘드신 것 같아요. 혼자 감당하지 마세요. 자살예방상담전화 109(24시간)로 연락하면 도움을 받을 수 있어요. 당신은 혼자가 아니에요.', // i18n-ok: 서버와 화면이 함께 쓰는 안내문(세 언어를 여기서 관리)
  en: "It sounds like you're going through something really hard. You don't have to face it alone. In Korea, call 109 (24h). In the US, call or text 988. Elsewhere, please reach your local emergency number or a crisis line. You are not alone.",
  ja: 'とてもつらい状況のようですね。一人で抱えないでください。日本では「よりそいホットライン」0120-279-338（24時間・無料）、緊急時は 119 へ。韓国では 109（24時間）。あなたは一人ではありません。',
};
export const crisisMsg = (lang) => CRISIS_MSG_BY_LANG[lang] || CRISIS_MSG_BY_LANG.ko;
export const isCrisis = (...texts) => CRISIS_RE.test(texts.filter(Boolean).join(' '));
/* AI에 보낼 최근 대화에서 위기 표현이 있는 **사용자 글만** 뺀다. 최근 N건을 자르기 전에 쓴다.
   안내문은 남긴다 — 안내문에도 검사식에 걸리는 말이 있으므로 종류를 먼저 본다. */
export const dropCrisisNotes = (messages) => messages.filter((m) => !(m.type === 'user_note' && isCrisis(m.text)));
