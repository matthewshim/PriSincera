#!/usr/bin/env node
/**
 * main 머지 커밋 WL 태그 경고 (운영 체계 6-1 문 2) — pre-push 에서 secret-scan 뒤에 돈다.
 * main 으로 가는 push 범위의 머지 커밋(부모 2개 이상) 중 메시지에 `WL:<id>` 가 없는 것을 알린다.
 * **경고만 한다 — 종료 코드는 언제나 0.** 내부 오류도 push 를 막지 않는다.
 * 사후 대조(www-76 배포 확인)는 그대로 이중 확인으로 둔다.
 *
 * 사용법: (pre-push stdin) | node ci/wl-tag-check.mjs --push
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const WL_RE = /(^|[^A-Za-z0-9])WL:[A-Za-z0-9]{20}(?![A-Za-z0-9])/;
const ZERO = /^0+$/;
const MAIN = 'refs/heads/main';

/** pre-push stdin → main 으로 가는 { local, remote } 목록(삭제 push 제외) */
export function mainPushes(stdin) {
  return String(stdin || '').split('\n').map((l) => l.trim().split(/\s+/)).filter((p) => p.length >= 4)
    .filter(([, local, ref]) => ref === MAIN && !ZERO.test(local))
    .map(([, local, , remote]) => ({ local, remote: ZERO.test(remote) ? '' : remote }));
}

/** [{ sha, parents:[], msg }] → WL 태그가 없는 머지 커밋 */
export function missingWl(commits) {
  return commits.filter((c) => c.parents.length >= 2 && !WL_RE.test(c.msg));
}

/** base..local 범위의 커밋을 읽는다. base 가 없으면 origin/main 과의 merge-base, 그것도 없으면 최근 50개 */
export function readRange({ local, remote }, git) {
  let base = remote;
  if (!base) { try { base = git(['merge-base', local, 'origin/main']).trim(); } catch { base = ''; } }
  const range = base ? `${base}..${local}` : local;
  const args = ['log', '--format=%H%x00%P%x00%B%x1e', range];
  if (!base) args.splice(1, 0, '-n', '50');
  return git(args).split('\x1e').map((r) => r.replace(/^\n/, '')).filter(Boolean).map((r) => {
    const [sha, parents, msg] = r.split('\0');
    return { sha, parents: parents.trim() ? parents.trim().split(' ') : [], msg: msg || '' };
  });
}

export function check(stdin, git) {
  const miss = [];
  for (const p of mainPushes(stdin)) miss.push(...missingWl(readRange(p, git)));
  return miss;
}

export function warnText(miss) {
  if (!miss.length) return '';
  return [
    `[wl-tag-check] 경고: main 머지 커밋 ${miss.length}건에 WL:<id> 가 없습니다(운영 체계 6-1 문 2). push 는 막지 않습니다.`,
    ...miss.map((c) => `  ${c.sha.slice(0, 7)}  ${c.msg.split('\n')[0].slice(0, 80)}`),
    '  → PD 에 알리고 작업 일지 id 를 확인하십시오(www-76 배포 대조에서도 잡힙니다).',
  ].join('\n');
}

// 훅은 ".githooks/../ci/…" 처럼 정규화 안 된 경로로 부른다 — 실경로로 비교한다
const isMain = (() => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (isMain && process.argv[2] === '--push') {
  try {
    let stdin = '';
    try { stdin = readFileSync(0, 'utf8'); } catch { /* stdin 없음 */ }
    const git = (a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 16 * 1024 * 1024 });
    const w = warnText(check(stdin, git));
    if (w) console.error(w);
  } catch (e) {
    console.error(`[wl-tag-check] 검사를 건너뜁니다(${e.message.split('\n')[0]})`);
  }
  process.exit(0);
}
