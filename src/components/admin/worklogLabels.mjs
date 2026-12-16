/* 작업 일지 값의 화면 이름 — 작업 일지 화면과 대시보드 「작업 현황」이 같이 쓴다. */
import { DIARY_NAME } from '../../data/diaryBrand.mjs';
export const KIND = { bug: '버그', feature: '기능', content: '글', deps: '의존성', security: '보안', ops: '운영' };
export const PRODUCT = { relearn: DIARY_NAME, waymark: 'Waymark', sylphio: 'Sylphio', pv: "Planner's View", bl: "Builder's Log", site: '사이트', admin: '어드민', pipeline: '파이프라인' };
// 항목 상태 표시 — 시안 문구(완료·육안 QA 대기·예정·이슈)를 따르고, 시안에 없던 진행·보류·롤백만 제 이름을 쓴다.
// 배포와 오너 확인의 차이는 펼친 상세의 단계 흐름이 보여 준다.
export const STATUS = { planned: '예정', in_progress: '진행', deployed: '완료', qc_passed: '육안 QA 대기', owner_confirmed: '완료', on_hold: '보류', rolled_back: '롤백' };
