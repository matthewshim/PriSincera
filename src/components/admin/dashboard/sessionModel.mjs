/* 「세션 비우기」 화면 재료 — 순수 함수만 (WL:zSwvW700vJXZqPfqX2ca). 판정·상수의 정본은 src/data/sessionReset.mjs. 시험: ci/sessionReset.test.mjs
 * 배치: BX & UX Designer 배치도 v2(2026-12-21, PD 확정). 1,199 이하에서는 운영 탭 맨 위, PC 는 작업 현황과 토큰 사용량 사이. */
import { STATE_LABEL, sessionView, barRatio, BAR_MARKS, manLabel } from '../../../data/sessionReset.mjs';

export { sessionView, barRatio, BAR_MARKS, manLabel, STATE_LABEL };
export const SESSION_VIEW = 'ops';
export const SESSION_ID = 'dash-session';
/* 1,199 이하에서 접는 상태 — 지금 할 일이 없는 것(일하는 중은 v2 에서 PD 답을 바꿔 함께 접음) */
export const CALM = ['working', 'roomy', 'idle'];
/* 이름이 길어 상태 칸 글자가 잘리는 폭에서 쓰는 짧은 이름 */
export const NAME = {
  'Product Director': ['Product Director', 'PD'], 'Full-stack Developer': ['Full-stack Dev', 'FD'], 'Application Developer': ['App Dev', 'AD'],
  'Application Developer 2': ['App Dev 2', 'AD 2'], 'BX & UX Designer': ['BX & UX Designer', 'BX'], 'Service Operator': ['Service Operator', 'SO'],
  'Quality Control Manager': ['QC Manager', 'QC'], 'Information Security Officer': ['Security Officer', 'ISO'], 'Content Marketer': ['Content Marketer', 'CM'],
  'Business Manager': ['Business Manager', 'BM'],
};

const kst = (t) => new Date(new Date(t).getTime() + 9 * 3600e3).toISOString();
/** 오늘이면 '14:05', 아니면 '12/21 22:00' */
export function when(iso, now) {
  if (!iso || Number.isNaN(Date.parse(iso))) return '–';
  const k = kst(iso);
  return k.slice(0, 10) === kst(now).slice(0, 10) ? k.slice(11, 16) : `${Number(k.slice(5, 7))}/${Number(k.slice(8, 10))} ${k.slice(11, 16)}`;
}

/** 영역 제목 — 맨 위 칸과 같은 순서(갱신 없음 → 비울 세션 → 메모 먼저 → 없음). 메모 먼저만 있는데 '없습니다'라 하지 않는다(PD 12/22) */
export function sessionHeading(v) {
  if (v.stale) return '지금 비울 세션을 알 수 없습니다';
  const n = (st) => v.rows.filter((r) => r.state === st).length;
  const hit = n('urgent') + n('good');
  if (hit) return `지금 비울 세션 ${hit}개`;
  return n('memo') ? `인계 메모부터 쓸 세션 ${n('memo')}개` : '지금 비울 세션이 없습니다';
}

/** 맨 위 「비울 세션」 칸 — 급함·비우기 좋음 개수. 30분 넘게 갱신이 없으면 주황 ! 와 – */
export function sessionTile(v) {
  if (!v) return { tone: 'none', n: null, text: '잰 값 없음', short: '잰 값 없음' };
  if (v.stale) return { tone: 'warn', n: null, text: '갱신 안 됨', short: '갱신 안 됨' };
  const hit = v.rows.filter((r) => r.state === 'urgent' || r.state === 'good');
  const who = (list) => { const more = list.length > 1 ? ` 외 ${list.length - 1}` : ''; return [`${NAME[list[0].role][0]}${more}`, `${NAME[list[0].role][1]}${more}`]; };
  if (!hit.length) {
    /* 메모 먼저만 있으면 초록 '없음'이 아니라 회색 할 일 — 인계 메모만 쓰면 바로 비울 수 있다(PD 12/22, QC 관찰 2) */
    const memo = v.rows.filter((r) => r.state === 'memo');
    if (!memo.length) return { tone: 'ok', n: 0, text: '비울 세션 없음', short: '없음' };
    const [, short] = who(memo);
    /* 좁은 화면은 「메모 FD +1」 — 360 에서 「메모 AD 2 외 1」「메모 ISO 외 1」이 두 줄로 꺾였다(PD 12/22).
       「메모 AD 2 +1」도 360 에서 꺾여 이 글에서만 이름의 띄어쓰기를 뺀다(AD2).
       PC 는 「메모 FD 외 1」 — 「메모 먼저 Full-stack Dev 외 1」이 1,200 이상에서 6개 역할이 두 줄로 꺾였고(QC 관찰 5),
       「먼저」를 빼도 1,440 에서 7개·1,200 에서 10개가 꺾여 짧은 이름을 쓴다(PD 12/22). 칸 위 회색 상태가 이미 메모 먼저를 말한다 */
    const tag = NAME[memo[0].role][1].replace(' ', '');
    return { tone: 'none', n: memo.length, text: `메모 ${short}`, short: `메모 ${tag}${memo.length > 1 ? ` +${memo.length - 1}` : ''}` };
  }
  const [long, short] = who(hit);
  return { tone: hit.some((r) => r.state === 'urgent') ? 'warn' : 'none', n: hit.length, text: long, short };
}
