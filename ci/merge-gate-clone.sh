#!/usr/bin/env bash
# 머지 게이트 clone — 비공개 저장소에서도 돌도록 읽기 토큰을 인증 헤더로 (WL:sV1JSoMIvnmcIYAlGW96, 설계 v2 §4, 관문 A SEC-1223-14)
#   사용: MERGE_GATE_TOKEN=<읽기 전용 토큰> bash ci/merge-gate-clone.sh <대상 SHA>
#   토큰을 어디서 받는지(Cloud Build 연결의 읽기 토큰 / Secret Manager)는 cloudbuild.yaml Step -1 이 정한다 — 이 파일은 공통 부분만.
#
# 지키는 것
# - 토큰이 비어 있으면 헤더를 만들기 전에 차단한다(빈 헤더로 공개 저장소를 받아 버리지 않게, 관문 A 조건 1).
# - 헤더는 GIT_CONFIG_* 환경 변수로만 — URL·명령 줄 인자(ps)·.git/config 에 남지 않는다.
#   node 단계 끝까지 유지한다: --filter=blob:none 이라 merge-gate.mjs 의 git show 가 블롭을 늦게 받아 오는데, 그때도 같은 헤더가 필요하다(SEC-1223-12).
#   스텝 컨테이너가 끝나면 함께 사라진다.
# - 값은 어떤 경우에도 출력하지 않는다: set -x·echo·env·printenv 금지(ci/mergeGateClone.test.mjs 가 확인).
# - 실패는 사유 코드만: token_missing · git_failed. fail-closed — 이 스크립트가 0 이 아니면 이후 스텝은 돌지 않는다.
set -euo pipefail
set +x

SHA="${1:-}"
if [ -z "${MERGE_GATE_TOKEN:-}" ]; then
  echo '[merge-gate] 차단 · 판정 불가 · token_missing' >&2
  exit 1
fi

export GIT_TERMINAL_PROMPT=0
export GIT_CONFIG_COUNT=2
export GIT_CONFIG_KEY_0=credential.helper
export GIT_CONFIG_VALUE_0=
export GIT_CONFIG_KEY_1=http.https://github.com/.extraheader
GIT_CONFIG_VALUE_1="AUTHORIZATION: basic $(printf 'x-access-token:%s' "$MERGE_GATE_TOKEN" | base64 | tr -d '\n')"
export GIT_CONFIG_VALUE_1
unset MERGE_GATE_TOKEN   # 원래 값만 지운다 — 헤더는 위 환경 변수로 스텝 끝까지 남는다

if ! git clone -q --filter=blob:none --no-checkout https://github.com/matthewshim/PriSincera.git /tmp/gate; then
  echo '[merge-gate] 차단 · 판정 불가 · git_failed' >&2
  exit 1
fi
exec node ci/merge-gate.mjs --server --repo /tmp/gate --sha "$SHA"
