// 운영 체계(admin_pages/operating_model) 열람 권한 — 서버 API 와 어드민 메뉴가 같은 값을 쓴다.
// 오너 결정(2026-12-07 "관리자 전체로"). 범위를 바꿀 때는 이 상수 하나만 고친다. 갱신(PUT)은 항상 super_admin.
export const OPMODEL_VIEW_ROLES = ['super_admin', 'admin'];
export const canViewOpmodel = (role) => OPMODEL_VIEW_ROLES.includes(role);
