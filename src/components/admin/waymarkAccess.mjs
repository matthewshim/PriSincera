/**
 * Waymark 체험신청 건수 — 대시보드의 '내가 지금 처리할 것'과 제품 이용 표, Waymark 탭이 같이 쓴다.
 * 상태 칸은 API(/admin/api/waymark/access)가 주는 accessStatus 다. 상태를 모르는 줄은 대기로 세지 않는다 —
 * 대기로 채우던 기본값이 칸 이름이 틀린 것을 가려 승인된 사람까지 대기로 보였다(2026-12-14).
 */
export function countWaymarkAccess(users) {
  const count = (s) => users.filter((u) => u.accessStatus === s).length;
  return { pending: count('pending'), approved: count('approved'), total: users.length };
}
