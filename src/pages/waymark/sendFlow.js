/* Waymark 대화 보내기 — 화면(WaymarkApp.jsx)이 쓴다. 시험: ci/waymarkSend.test.mjs
 *
 * 순서: 위기 검사 → 내 글 저장 → AI 호출 → 답 저장. 위기 검사는 다시 보낼 때도 맨 앞이다.
 *
 * 다시 보내기: 저장은 됐는데 답을 못 받은 글을 하나 기억한다(waiting). 같은 결정에서 같은 글을 다시
 * 보내면 저장을 건너뛰고 AI만 다시 부른다. 저장이 실패한 글은 기억하지 않으므로 다시 보낼 때 저장한다.
 * 화면을 닫으면 잊는다 — 그 뒤에 같은 글을 쓰면 새 글이다.
 */
import { isCrisis } from '../../data/waymarkCrisis.mjs';
import { byokReply, byokSystem, byokUserMessage, callByok, fallsBackToTrial, sendErrorKey } from './byok.js';

const isWaiting = (w) => (m) => m.id === w.tempId || (w.id && m.id === w.id);

/** 이 글이 저장만 되고 아직 답을 못 받은 그 글인가. 대화에 없거나 뒤에 AI 답이 있으면 아니다. */
function stillWaiting(w, decisionId, text, messages) {
  if (!w || w.decisionId !== decisionId || w.text !== text) return false;
  const at = messages.findLastIndex(isWaiting(w));
  return at >= 0 && !messages.slice(at + 1).some((m) => m.type === 'ai');
}

/**
 * createSendFlow() → send({ id, d, messages, text, tone, locale, byok, api, readKey, ui })
 *   byok: 연결된 업체 이름 또는 null. readKey: () => { provider, key } | null
 *   ui: show(글) · drop(임시 id) · guide({ note }) · busy(참거짓) · remaining(횟수) · fellBack() · keyGone() · reload() · restore(글) · error(안내 키)
 */
export function createSendFlow() {
  let waiting = null;
  return async function send({ id, d, messages, text, tone, locale, byok, api, readKey, ui }) {
    const again = stillWaiting(waiting, id, text, messages) ? waiting : null;
    const tempId = 'temp-' + Date.now();
    if (!again) ui.show({ id: tempId, type: 'user_note', text });
    const ctx = String(d.context || '').slice(0, 1500);
    const checked = [d.title, ctx, text];   // 검사 대상은 서버(/ai/companion)와 같다
    // 어디로든 보내기 전에 검사한다(본인 키·체험 모두). 통신이 끊겨도 안내가 나오도록 저장을 기다리지 않는다.
    if (isCrisis(...checked)) { await ui.guide(again ? {} : { note: text }); return; }
    ui.busy(true);
    // 이미 저장된 같은 글은 '지금까지의 대화'에서 뺀다 — 본문에 한 번만 들어가게. 체험은 서버가 같은 일을 한다.
    const userMsg = byokUserMessage(d, again ? messages.filter((m) => !isWaiting(again)(m)) : messages, text);
    let saved = !!again;
    try {
      if (!saved) {
        const r = await api.addMessage(id, text);
        saved = true;
        waiting = { decisionId: id, text, tempId, id: r && r.id };
      }
      if (byok) {
        // Claude 키의 실패, 거절·잘림·빈 답, 저장 실패는 체험 AI로 넘기지 않고 안내만 한다
        let provider;
        const r = await byokReply(checked, async () => {
          const cred = await readKey();
          if (!cred) { ui.keyGone(); throw Object.assign(new Error('nokey'), { status: 0 }); }
          provider = cred.provider;
          return callByok(provider, cred.key, byokSystem(tone), userMsg);
        }, fallsBackToTrial(byok) ? () => api.aiCompanion(id, tone, text, locale) : null);
        if (r.text) {
          try { await api.aiByokMessage(id, tone, r.text, provider); }
          catch (saveErr) { throw Object.assign(new Error('byok save'), { noFallback: true, cause: saveErr }); }
        }
        waiting = null;
        if (r.crisis) { await ui.guide({}); return; }
        if (r.trial) ui.remaining(r.trial.remaining);
        ui.reload();
        if (r.trial && !r.trial.crisis) ui.fellBack();
      } else {
        const r = await api.aiCompanion(id, tone, text, locale);
        waiting = null;
        ui.remaining(r.remaining);
        ui.reload();
      }
    } catch (e) {
      console.error('[Waymark] send error', e, e && e.body || '');
      if (saved) ui.reload(); else ui.drop(tempId);   // 저장된 글은 저장된 대화로 맞추고, 저장 못 한 글은 입력창에만 둔다
      ui.restore(text);
      ui.error(sendErrorKey(e));
    } finally { ui.busy(false); }
  };
}
