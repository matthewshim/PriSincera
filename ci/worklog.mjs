#!/usr/bin/env node
/**
 * 작업 일지 CLI — PD·Service Operator가 항목을 등록·갱신·조회한다.
 * 인증: gcloud ADC(`gcloud auth application-default login`) — 어드민 토큰 불필요.
 * 검증·전이 규칙은 어드민 화면·API 와 같다(src/data/worklogModel.mjs).
 * 데이터는 Firestore(worklog_items)에만 남는다. 레포·로그 파일에 예정 내용을 쓰지 않는다.
 *
 * 사용법
 *   node ci/worklog.mjs list [--month 2026-12] [--qa]
 *   node ci/worklog.mjs add --date 2026-12-08 --title "…" --kind bug|feature|content|deps|security|ops \
 *        --product relearn|waymark|sylphio|pv|bl|site|admin|pipeline --grade P0|P1|P2|P3 --owner "Full-stack Developer" \
 *        [--slot 08:36|오전|오후|야간] [--branch feat/x] [--sha ab4235d] [--status planned|in_progress] \
 *        [--screen "라벨|https://www.prisincera.com/경로"]... [--note "출처·근거(1~200자, history 첫 줄)"]
 *   node ci/worklog.mjs status <id> <다음상태|-> [--sha …] [--branch …] [--revision prisincera-web-00985-cf7] \
 *        [--deployed-at 2026-12-08T09:12:00+09:00] [--date 2026-12-11] [--owner "Service Operator"] [--note "…"] [--delete]
 *   node ci/worklog.mjs status <id> - --note "보안: 통과 SEC-… @sha"   # 상태 유지, 메모만 history 에 한 줄(1~200자)
 *      --date 는 예정일을 옮긴다(이월). history 에 날짜 이전값→새값이 남는다(같은 날짜면 남기지 않음).
 *      --owner 는 담당을 고친다. history 에 담당 이전값→새값이 남는다(같은 값이면 남기지 않음).
 *      다음상태: planned in_progress deployed qc_passed on_hold rolled_back ('-' 는 상태 그대로 필드만)
 *      owner_confirmed 는 오너가 어드민 화면에서만 누른다.
 *   담당(--owner)은 역할 이름만 받는다(src/data/worklogModel.mjs 의 OWNERS). 띄어쓰기와 & 가 있으니 따옴표로 감싼다.
 *      Product Director · Full-stack Developer · Application Developer · Application Developer 2 · BX & UX Designer ·
 *      Service Operator · Quality Control Manager · Information Security Officer · Content Marketer · Business Manager
 *   기록자는 WORKLOG_BY="Full-stack Developer" 처럼 역할 이름으로 넘긴다.
 *   node ci/worklog.mjs report <id> [--add "라벨|<보고서 id 20자>[|종류]"]... [--remove <보고서 id|라벨>]...
 *      종류(선택): plan res mock sec ops other — 없으면 종류 없이 저장되고 보고서 메뉴에서 '기타'로 보인다.
 *      보고 문서 칸만 고친다(상태 전이 없음, history 에 이전값→새값). 내부 보고서 id 만 받는다(admin_reports 에 있어야 함).
 *      새 보고서는 보통 ci/report.mjs put 이 저장과 동시에 붙인다. 보고 문서 칸은 내부 보고서 id 만 받는다.
 */
import { createItem, patchItem, listMonth, editReportDocs } from '../src/data/worklogStore.mjs';
import { WorklogError, todayKST } from '../src/data/worklogModel.mjs';

export function parseArgs(argv) {
  const pos = []; const opt = {}; const multi = { screen: [], add: [], remove: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      if (['qa', 'delete'].includes(k)) { opt[k] = true; continue; }
      const v = argv[++i];
      if (v == null) throw new WorklogError(`--${k} 값이 없습니다`);
      if (k in multi) multi[k].push(v); else opt[k] = v;
    } else pos.push(a);
  }
  return { pos, opt, screens: multi.screen, adds: multi.add, removes: multi.remove };
}

const pairOf = (flag) => (s) => { const i = s.indexOf('|'); if (i < 1) throw new WorklogError(`--${flag} 은 "라벨|URL" 형식입니다`); return { label: s.slice(0, i), url: s.slice(i + 1) }; };
const screenOf = pairOf('screen');
/* --add "라벨|보고서id" 또는 "라벨|보고서id|종류" — 첫 '|' 앞이 라벨, 나머지에 '|' 가 더 있으면 마지막 '|' 뒤가 종류(관문 A C4).
   id 형식·종류 값 검증과 문서 존재 확인은 모델·저장소가 한다. */
export const reportOf = (s) => {
  const i = s.indexOf('|');
  if (i < 1) throw new WorklogError('--add 은 "라벨|보고서id[|종류]" 형식입니다');
  const rest = s.slice(i + 1);
  const j = rest.lastIndexOf('|');
  return j < 0 ? { label: s.slice(0, i), id: rest } : { label: s.slice(0, i), id: rest.slice(0, j), kind: rest.slice(j + 1) };
};
const line = (x) => [
  x.id, x.date, x.slot || '-', x.grade, x.kind, x.product, x.status,
  `QA:${(x.ownerQa && x.ownerQa.state) || '-'}`, x.owner,
  (x.links && (x.links.mergeSha || x.links.branch)) || '-', (x.links && x.links.revision) || '-', x.title,
].join('\t');

export async function runCli(argv, { db, out = console.log, by = 'cli' }) {
  const { pos, opt, screens, adds, removes } = parseArgs(argv);
  const cmd = pos[0];
  if (cmd === 'list') {
    const r = await listMonth(db, opt.month || todayKST().slice(0, 7));
    const rows = opt.qa ? r.qaPending : r.items;
    out(`# ${opt.qa ? '육안 QA 대기(오너 이슈 포함)' : `${r.month} 항목`} ${rows.length}건`);
    rows.forEach((x) => out(line(x)));
    const issues = r.qaPending.filter((x) => x.ownerQa && x.ownerQa.state === 'issue');
    if (issues.length) out(`# 오너 이슈 ${issues.length}건 — PD 에 전달: ${issues.map((x) => x.id).join(', ')}`);
    return r;
  }
  if (cmd === 'add') {
    const it = await createItem(db, {
      date: opt.date, slot: opt.slot, title: opt.title, kind: opt.kind, product: opt.product, grade: opt.grade,
      owner: opt.owner, status: opt.status, branch: opt.branch, mergeSha: opt.sha, screens: screens.map(screenOf),
      note: opt.note,
    }, by);
    out(`등록: ${it.id} (${it.date} ${it.title})`);
    return it;
  }
  if (cmd === 'status') {
    const [, id, to] = pos;
    if (!id || !to) throw new WorklogError('status <id> <다음상태|-> 형식입니다');
    const input = {};
    if (to !== '-') input.status = to;
    if (opt.sha) input.mergeSha = opt.sha;
    if (opt.branch) input.branch = opt.branch;
    if (opt.revision) input.revision = opt.revision;
    if (opt['deployed-at']) input.deployedAt = opt['deployed-at'];
    if (opt.date) input.date = opt.date;
    if (opt.owner != null) input.owner = opt.owner;   // 빈 값도 넘겨 거절되게 한다
    if (opt.note) input.note = opt.note;
    if (opt.delete) input.deleted = true;
    const r = await patchItem(db, id, input, by);
    out(`갱신: ${r.id} → ${r.status} (${r.changed.join(', ')})`);
    return r;
  }
  if (cmd === 'report') {
    const [, id] = pos;
    if (!id) throw new WorklogError('report <id> --add "라벨|보고서id[|종류]" | --remove <보고서id|라벨> 형식입니다');
    const r = await editReportDocs(db, id, { add: adds.map(reportOf), remove: removes }, by);
    out(`보고 문서: ${r.id} → ${r.reportDocs.length}건`);
    r.reportDocs.forEach((d) => out(`  ${d.label}\t${d.id}${d.kind ? `\t${d.kind}` : ''}`));
    return r;
  }
  throw new WorklogError('명령: list | add | status | report (파일 머리말의 사용법 참조)');
}

// 직접 실행할 때만 Firestore 에 붙는다(테스트는 runCli 에 가짜 db 를 넘긴다)
if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const { db } = await import('../pipeline/src/lib/firestore.mjs');
    const who = process.env.WORKLOG_BY || process.env.USER || 'cli';
    await runCli(process.argv.slice(2), { db, by: `cli:${who}` });
    process.exit(0);
  } catch (e) {
    console.error(e instanceof WorklogError ? `오류: ${e.message}` : `실패: ${e.message}`);
    process.exit(1);
  }
}
