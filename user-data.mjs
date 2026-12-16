/**
 * 사용자 데이터 지우기 — 계정을 지울 때 함께 지울 것을 한 곳에 모은다(다이어리 2단계 B-2, ISO 관문 A (마), 계획서 4-5).
 *
 * pacenotes/{uid} 문서와 그 아래 하위 컬렉션 전부(days·weeks·diary_decisions …)를 recursiveDelete 로 지운다.
 * 결정 기록의 다시 묻기는 같은 문서의 revisitDate 라, 문서가 사라지면 쪽지와 메일도 생기지 않는다.
 * 지금 레포에는 셀프 계정 삭제 경로가 없다. 부르는 곳: 관리자 계정 삭제(admin-authz.mjs).
 * 처리방침의 삭제 요청은 운영 절차(Service Operator)가 이 함수와 같은 범위로 지운다.
 */
export const USER_DATA_ROOTS = ['pacenotes'];

export async function deleteUserData(db, uid) {
  if (typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) throw Object.assign(new Error('bad uid'), { code: 'bad-uid' });
  for (const root of USER_DATA_ROOTS) await db.recursiveDelete(db.collection(root).doc(uid));
}
