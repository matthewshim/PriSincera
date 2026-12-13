// Waymark BYOK — 사용자 자기 키로 AI 지속. 키는 기기에만(IndexedDB + WebCrypto 암호화),
// 서버·Firestore 미경유. Anthropic은 브라우저 직접(CORS 허용 헤더). 정본: security_spec §6-2.
import { dropCrisisNotes, isCrisis } from '../../data/waymarkCrisis.mjs';

const DB = 'waymark_byok';
const STORE = 'keys';

function idb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
function idbOp(mode, fn) {
  return idb().then((db) => new Promise((resolve, reject) => {
    const store = db.transaction(STORE, mode).objectStore(STORE);
    const req = fn(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}
const idbGet = (k) => idbOp('readonly', (s) => s.get(k));
const idbSet = (k, v) => idbOp('readwrite', (s) => s.put(v, k));
const idbDel = (k) => idbOp('readwrite', (s) => s.delete(k));

// fetch 타임아웃(과부하 시 무한 대기 방지)
async function fetchT(url, opts, ms) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms || 25000);
  try { return await fetch(url, { ...opts, signal: ac.signal }); } finally { clearTimeout(t); }
}

// 비추출(non-extractable) 래핑 키 — IndexedDB에 CryptoKey로 보관(원문 추출 불가)
async function wrapKey() {
  let wk = await idbGet('wrapKey');
  if (!wk) { wk = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); await idbSet('wrapKey', wk); }
  return wk;
}

export async function saveByok(provider, apiKey) {
  const wk = await wrapKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const enc = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, wk, new TextEncoder().encode(apiKey));
  await idbSet('cred', { provider, iv: Array.from(iv), data: Array.from(new Uint8Array(enc)) });
}
export async function getByok() {
  const c = await idbGet('cred');
  if (!c) return null;
  try {
    const wk = await wrapKey();
    const dec = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(c.iv) }, wk, new Uint8Array(c.data));
    return { provider: c.provider, key: new TextDecoder().decode(dec) };
  } catch { return null; }
}
export async function byokProvider() { const c = await idbGet('cred'); return c ? c.provider : null; }
export async function clearByok() { await idbDel('cred'); }

// 가드레일 시스템 프롬프트 (서버와 동일 취지)
const TONE_GUIDE = { comfort: '마음을 다독인다. 공감하고 안심시킨다.', counsel: '갈래를 짚는 질문을 던진다. 놓친 관점을 함께 본다.', cheer: '밀고 갈 힘을 준다. 응원한다.', clarify: '생각을 선택지/기준/마음으로 구조화하도록 돕는다.', verify: '이미 기운 결정을 눌러본다. 전제·가정·놓친 리스크를 짚되, 맞서지 않고 사용자 스스로 점검하게 돕는다.' }; // i18n-ok: AI 시스템 프롬프트(UI 텍스트 아님)
export function byokSystem(tone) {
  return [
    '너는 Waymark, 결정의 갈림길에서 곁을 지키는 동반자다.', // i18n-ok: AI 시스템 프롬프트(UI 텍스트 아님)
    '규칙: (1) 먼저 사용자가 방금 한 말을 구체적으로 짚어 반응한다 — 표현과 생각을 받아 이어간다. 일반론·원론 금지. (2) 대신 결정하지 않는다. 생각이나 의견을 물으면 솔직한 관점을 나누되 최종 선택은 사용자 몫으로 남긴다. (3) 3~4문장으로 짧고 담백하게. 과장/클리셰 금지. (4) 한국어로 따뜻하게, 강요하지 않는다.', // i18n-ok: AI 시스템 프롬프트(UI 텍스트 아님)
    '이번 결: ' + (TONE_GUIDE[tone] || TONE_GUIDE.comfort), // i18n-ok: AI 시스템 프롬프트(UI 텍스트 아님)
    '마지막은 사용자의 선택을 존중하는 말로 자연스럽게 닫되, "당신이 결정하세요" 같은 상투적 문장은 피한다.', // i18n-ok: AI 시스템 프롬프트(UI 텍스트 아님)
  ].join('\n');
}

// 대화에서 AI에 보내는 본문. 위기 표현이 있는 예전 사용자 글은 빼고, 최근 8건만 싣는다.
export function byokUserMessage(d, messages, text) {
  const ctx = String(d.context || '').slice(0, 1500);
  const emoStr = (d.emotionTags || []).join(', '); // i18n-ok: AI 입력(UI 아님)
  const pLines = ['아래 대화에서 너는 Waymark 동반자다. 맨 아래 "지금 한 말"에 직접, 구체적으로 응답하라. 일반론으로 빠지지 마라.', '', '[배경 — 참고만]', '결정: ' + d.title]; // i18n-ok: AI 프롬프트(UI 아님)
  if (ctx) pLines.push('상황: ' + ctx); // i18n-ok: AI 프롬프트(UI 아님)
  if (emoStr) pLines.push('처음 감정: ' + emoStr); // i18n-ok: AI 프롬프트(UI 아님)
  const pRecent = dropCrisisNotes(messages || []).filter((m) => m.text && String(m.text).trim()).slice(-8);
  if (pRecent.length) { pLines.push('', '[지금까지의 대화]'); pRecent.forEach((m) => pLines.push((m.type === 'user_note' ? '사용자' : 'Waymark') + ': ' + m.text)); } // i18n-ok: AI 프롬프트(UI 아님)
  pLines.push('', '[지금 한 말 — 여기에 답하라]', text); // i18n-ok: AI 프롬프트(UI 아님)
  return pLines.join('\n');
}

// 결정 기록 직후 '첫 한마디' 전용 — 사용자 발화가 아니라 기록을 읽고 먼저 건넨다.
const OPENING_LANG = { ko: '한국어로', en: 'in English,', ja: '日本語で' }; // i18n-ok: AI 시스템 프롬프트(UI 텍스트 아님)
export function byokOpeningSystem(tone, lang) {
  return [
    '너는 Waymark, 결정의 갈림길에서 곁을 지키는 동반자다.', // i18n-ok: AI 시스템 프롬프트(UI 텍스트 아님)
    '사용자가 방금 자신의 결정을 기록했다. 아래 기록을 읽고 건네는 "첫 한마디"를 쓴다.', // i18n-ok: AI 시스템 프롬프트(UI 텍스트 아님)
    '규칙: (1) 기록된 결정·상황·선택·감정을 구체적으로 짚어 반응한다. 일반론·원론 금지. (2) 대신 결정하지 않는다 — 최종 선택은 사용자 몫. (3) 2~3문장, 짧고 담백하게. 과장·클리셰·이모지 금지. (4) 인사말로 열지 말고 바로 결정에 대한 반응으로 연다. (5) 질문은 최대 하나, 강요하지 않는다.', // i18n-ok: AI 시스템 프롬프트(UI 텍스트 아님)
    '이번 결: ' + (TONE_GUIDE[tone] || TONE_GUIDE.comfort), // i18n-ok: AI 시스템 프롬프트(UI 텍스트 아님)
    '반드시 ' + (OPENING_LANG[lang] || OPENING_LANG.ko) + ' 따뜻하게 쓴다.', // i18n-ok: AI 시스템 프롬프트(UI 텍스트 아님)
  ].join('\n');
}

export const ANTHROPIC_MODEL = 'claude-haiku-5-5';
/* 이 모델은 생각이 기본으로 켜져 있고, 생각에 쓴 토큰도 max_tokens에 든다.
   끄지 않고 effort를 낮춘다(공식 권장). 답은 3~4문장이라 2048이면 생각까지 넉넉하다. */
const ANTHROPIC_MAX_TOKENS = 2048;

/* 호출은 됐지만 쓸 답이 없는 경우(거절·잘림·빈 답). noFallback이면 체험 AI로 넘기지 않는다 —
   본인 키를 고른 대화가 우리 서버와 다른 업체로 나가지 않게. status가 없어 화면은 aiRetry로 안내한다. */
function noAnswer(reason) {
  return Object.assign(new Error('byok ' + reason), { noFallback: true, reason });
}
async function readAnswer(r) {
  try { return await r.json(); } catch { throw noAnswer('unreadable'); }
}

// Anthropic 브라우저 직접 호출 (키는 이 함수 밖으로 나가지 않음)
export async function callAnthropic(key, system, userMsg) {
  const r = await fetchT('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
    body: JSON.stringify({ model: ANTHROPIC_MODEL, max_tokens: ANTHROPIC_MAX_TOKENS, output_config: { effort: 'low' }, system, messages: [{ role: 'user', content: userMsg }] }),
  }, 25000);
  // 업체 응답 본문은 읽지 않는다 — 로그와 안내에는 상태 코드만 남는다
  if (!r.ok) throw Object.assign(new Error('anthropic ' + r.status), { status: r.status });
  const d = await readAnswer(r);
  // 끝까지 쓴 답만 받는다. 잘린 조각은 보여 주지 않는다.
  if (d.stop_reason === 'refusal') throw noAnswer('refusal');
  if (d.stop_reason !== 'end_turn') throw noAnswer('truncated');
  // 첫 칸이 생각(thinking)일 수 있으므로 글 칸만 모은다
  const text = (d.content || []).filter((b) => b && b.type === 'text').map((b) => b.text).join('').trim();
  if (!text) throw noAnswer('empty');
  return text;
}

// Gemini 브라우저 직접 호출 (CORS 허용). 주의: 무료 티어는 입력을 학습에 쓸 수 있음(security_spec §6-2).
export async function callGemini(key, system, userMsg) {
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=' + encodeURIComponent(key);
  const base = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: userMsg }] }],
    safetySettings: [
      { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_ONLY_HIGH' },
      { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_ONLY_HIGH' },
      { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_ONLY_HIGH' },
      { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_ONLY_HIGH' },
    ],
  };
  const mkOpts = (gc) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...base, generationConfig: gc }) });
  // 1차: thinking 끄기(flash-lite는 thinking 모델 — 안 끄면 답변이 MAX_TOKENS로 잘린다) + 여유 토큰
  let gc = { maxOutputTokens: 2048, temperature: 0.7, thinkingConfig: { thinkingBudget: 0 } };
  let r;
  for (let i = 0; i < 2; i++) { r = await fetchT(url, mkOpts(gc), 25000); if (r.status !== 503 && r.status !== 429) break; if (i === 0) await new Promise((res) => setTimeout(res, 1500)); }
  // thinkingConfig 미지원(400)이면 제거하고 큰 예산으로 재시도
  if (r.status === 400) { gc = { maxOutputTokens: 4096, temperature: 0.7 }; r = await fetchT(url, mkOpts(gc), 25000); }
  if (!r.ok) { let b = ''; try { b = await r.text(); } catch (e) { b = ''; } console.error('[byok] gemini ' + r.status, b.slice(0, 300)); throw Object.assign(new Error('gemini ' + r.status), { status: r.status, body: b.slice(0, 200) }); }
  const d = await readAnswer(r);
  const cand = d.candidates && d.candidates[0];
  const parts = (cand && cand.content && cand.content.parts) || [];
  const text = parts.map((p) => p && p.text).filter(Boolean).join('').trim();
  // 끝까지 쓴 답(STOP)만 받는다. 조각은 노출하지 않는다.
  const fin = cand && cand.finishReason;
  if (fin !== 'STOP' || !text) {
    console.error('[byok] gemini 답 없음 — finishReason:', fin, 'len:', text.length);
    throw noAnswer(fin === 'STOP' ? 'empty' : fin === 'MAX_TOKENS' ? 'truncated' : 'refusal');
  }
  return text;
}

/* 본인 키로 답을 받는다.
   1) 보낼 글(checked)에 위기 표현이 있으면 어느 AI에도 보내지 않는다 → { crisis: true }
   2) 호출이 실패하면 체험 AI(우리 서버 → Groq)로 한 번 답한다 → { trial }. TRIAL_FALLBACK에 있는 업체만이다.
      trial을 주지 않으면 그대로 던진다.
   3) 넘기지 않기로 한 업체의 실패와, 답을 받았는데 쓸 수 없는 경우(noFallback)는 넘기지 않고 던진다.
   4) 답에 위기 표현이 있으면 그 답은 쓰지 않는다 → { crisis: true }
   저장은 부르는 쪽이 이 함수 **밖에서** 한다 — 답을 받은 뒤의 실패가 체험 AI로 넘어가지 않게. */
export async function byokReply(checked, ask, trial) {
  if (isCrisis(...checked)) return { crisis: true };
  let text;
  try { text = await ask(); }
  catch (err) {
    if ((err && err.noFallback) || !trial) throw err;
    console.error('[Waymark] BYOK 실패, 체험 AI 폴백', err, err && err.body || '');
    return { trial: await trial() };
  }
  return isCrisis(text) ? { crisis: true } : { text };
}

/* 호출이 실패하면 체험 AI로 넘기는 업체. 여기에 없으면 멈추고 알린다(Claude, 오너 승인 2026-12-13). */
const TRIAL_FALLBACK = new Set(['gemini']);
export const fallsBackToTrial = (provider) => TRIAL_FALLBACK.has(provider);

// 공급자 디스패치. 넘기지 않는 업체의 실패는 상태 코드와 종류만 남긴 새 오류로 바꾼다.
export async function callByok(provider, key, system, userMsg) {
  try { return await (provider === 'gemini' ? callGemini(key, system, userMsg) : callAnthropic(key, system, userMsg)); }
  catch (err) {
    if (err.noFallback || fallsBackToTrial(provider)) throw err;
    const reason = err.status ? 'http' : err.name === 'AbortError' ? 'timeout' : 'network';
    throw Object.assign(new Error(`byok ${reason}${err.status ? ' ' + err.status : ''}`), { noFallback: true, reason, ...(err.status ? { status: err.status } : {}) });
  }
}

/* 대화가 실패했을 때 보여 줄 안내(waymark.detail.*). 본인 키의 오류는 체험용 안내(한도·쉬는 중)로 보내지 않는다. */
export function sendErrorKey(err) {
  const s = err && err.status;
  if (s === 401 || s === 403) return 'byokBadKey';
  if (err && err.noFallback) return 'aiRetry';
  return s === 402 ? 'aiCapReached' : s === 503 ? 'aiUnavailable' : 'aiRetry';
}
