#!/usr/bin/env node
/**
 * 내부 보고서 CLI — Service Operator(www-76)가 실행한다. 인증은 gcloud ADC. (WL:iKmUh9WYZZ2IeKlZOvfH)
 * 보고서 원문 HTML 은 레포 밖 파일로만 받는다. 레포에 커밋하지 않는다.
 *
 *   node ci/report.mjs check <file.html>                         본문 검사만(저장 없음) — 규칙·줄 번호만 출력
 *   node ci/report.mjs put <file.html> --wl <작업일지 id> --new "제목" --category <분류> --kind <종류> --status pending|ref [--due YYYY-MM-DD] --not-sec
 *        새 문서의 1판. 검사 → 본문 저장 → 묶음 만들기 → 작업 일지에 "제목 (1판)" 붙이기(한 트랜잭션)
 *   node ci/report.mjs put <file.html> --wl <작업일지 id> --group <묶음 id> --note "이 판에서 바뀐 것" [--due YYYY-MM-DD] --not-sec
 *        있는 문서의 새 판. 승인했던 문서는 다시 승인 대기가 되고 기한은 새로 적는다(안 적으면 기한 없음)
 *        분류: sylphio writing site admin biz / 종류: plan res mock sec ops copy other
 *        보안 보고(--kind sec)는 --not-sec 대신 --iso-ok <본문 sha256>, 새 문서면 --iso-ok-title <제목 sha256> 도. --note 는 쓰지 않는다
 *   node ci/report.mjs approve <묶음 id> --ver N [--at YYYY-MM-DD]   승인 기록. N 이 최신 판일 때만
 *   node ci/report.mjs group <묶음 id> [--title "…"] [--category …] [--status pending|ref] [--due YYYY-MM-DD]   묶음 정보 고치기(종류는 못 바꾼다)
 *   node ci/report.mjs groups                                     묶음 목록(보이는 판만)
 *   node ci/report.mjs check                                      묶음·보고서·작업 일지가 서로 맞는지 + 승인 메모가 있는데 승인 대기인 묶음 경고(읽기만)
 *   node ci/report.mjs import <표.json> [--apply <미리 보기 해시>]    기존 보고서 옮기기. --apply 가 없으면 미리 보기만
 *   node ci/report.mjs list [--limit 50]                          보고서 메타 목록(최신순, 본문 없음)
 *   node ci/report.mjs get <id> [--out <file.html>]               메타(+ 본문 저장)
 *   node ci/report.mjs hash <file.html>                           본문 sha256(ISO 확인용)
 *   node ci/report.mjs hash-title "제목"                          제목 sha256(ISO 확인용)
 * 검사 규칙은 src/data/reportHtml.mjs(운영 체계 문서와 같은 함수), 저장 규칙은 report-store.mjs.
 */
import fs from 'fs';
import { putReport, approveReport, editGroup, listGroups, getReport, listReports, sha256 } from '../report-store.mjs';
import { previewImport, applyImport, checkGroups } from './reportImport.mjs';
import { checkReportHtml, ReportHtmlError } from '../src/data/reportHtml.mjs';
import { WorklogError } from '../src/data/worklogModel.mjs';
import { groupTitle } from '../src/data/reportGroups.mjs';

export function parseArgs(argv) {
  const pos = []; const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--not-sec') opt['not-sec'] = true;
    else if (a.startsWith('--')) { const v = argv[++i]; if (v == null) throw new WorklogError(`${a} 값이 없습니다`); opt[a.slice(2)] = v; }
    else pos.push(a);
  }
  return { pos, opt };
}

const fmtFindings = (f) => f.map((x) => `  ${x.rule}\t줄 ${x.line}`);

export async function runCli(argv, { db, out = console.log, by = 'cli', readFile = (p) => fs.readFileSync(p, 'utf8'), writeFile = (p, s) => fs.writeFileSync(p, s) }) {
  const { pos, opt } = parseArgs(argv);
  const cmd = pos[0];
  if (cmd === 'check' && !pos[1]) {
    const r = await checkGroups(db);
    out(`${r.problems.length ? '어긋남' : '맞음'} · 보고서 ${r.reports}건 · 묶음 ${r.groups}개 · 어긋난 곳 ${r.problems.length}건 · 승인 대기 경고 ${r.warnings.length}건`);
    r.problems.forEach((l) => out(`  ${l}`));
    r.warnings.forEach((l) => out(`  경고: ${l}`));
    return r;
  }
  if (cmd === 'hash-title') { const h = sha256(groupTitle(pos[1])); out(h); return { sha256: h }; }
  if (cmd === 'check' || cmd === 'hash') {
    if (!pos[1]) throw new WorklogError(`${cmd} <file.html> 형식입니다`);
    const html = readFile(pos[1]);
    if (cmd === 'hash') { out(sha256(html)); return { sha256: sha256(html) }; }
    const r = checkReportHtml(html);
    out(`${r.ok ? '통과' : '불통과'} · ${r.bytes} bytes · 걸린 곳 ${r.findings.length}건`);
    fmtFindings(r.findings).forEach((l) => out(l));
    return r;
  }
  if (cmd === 'put') {
    if (!pos[1]) throw new WorklogError('put <file.html> --wl <id> --new "제목" … 또는 --group <묶음 id> --note "…" 형식입니다');
    const r = await putReport(db, {
      html: readFile(pos[1]), wl: opt.wl, title: opt.new, group: opt.group, category: opt.category, kind: opt.kind, status: opt.status,
      due: opt.due, note: opt.note, isoOk: opt['iso-ok'], isoOkTitle: opt['iso-ok-title'], notSec: opt['not-sec'],
    }, by);
    out(`저장: ${r.id} (${r.bytes} bytes, sha256 ${r.sha256.slice(0, 12)}…) → 묶음 ${r.group} ${r.ver}판(${r.status}${r.due ? `, ${r.due}까지` : ''}), 작업 일지 ${r.wl} 보고 문서 ${r.reportDocs.length}건`);
    return r;
  }
  if (cmd === 'approve') {
    const r = await approveReport(db, pos[1], { ver: opt.ver, at: opt.at }, by);
    out(`승인 기록: ${r.group} ${r.ver}판 (${r.approvedAt})`);
    return r;
  }
  if (cmd === 'group') {
    const r = await editGroup(db, pos[1], { title: opt.title, category: opt.category, status: opt.status, due: opt.due, kind: opt.kind, isoOkTitle: opt['iso-ok-title'] }, by);
    out(`묶음 고침: ${r.group} (${r.changed.join(', ')})`);
    return r;
  }
  if (cmd === 'groups') {
    const r = await listGroups(db);
    out(`# 묶음 ${r.groups.length}개${r.truncated ? ' (최근 것만)' : ''}`);
    r.groups.forEach((g) => out([g.id, g.category, g.kind, g.status, g.due || '-', `${g.versions.at(-1).ver}판`, g.title].join('\t')));
    return r;
  }
  if (cmd === 'import') {
    if (!pos[1]) throw new WorklogError('import <표.json> [--apply <해시>] 형식입니다');
    let table; try { table = JSON.parse(readFile(pos[1])); } catch { throw new WorklogError('표를 JSON 으로 읽지 못했습니다'); }
    if (opt.apply != null) {
      const r = await applyImport(db, table, opt.apply, by);
      out(`옮김: 묶음 ${r.made}개 만듦, ${r.skipped}개 건너뜀 · 보고서 ${r.reports}건, 본문 해시 앞뒤 같음`);
      return r;
    }
    const r = await previewImport(db, table);
    out(`미리 보기(저장 없음): 보고서 ${r.reports.size}건, 문서 ${r.plans.length}개(이미 묶임 ${r.plans.filter((p) => p.done).length}개), 화면에 안 나올 판 ${r.removed.length}건`);
    r.plans.forEach((p, i) => out(`  ${i + 1}. ${p.group.title} · ${p.group.category} · ${p.group.kind} · ${p.group.status} · 판 ${p.group.versions.length}개`));
    r.removed.forEach((id) => out(`  안 나올 판: ${id}`));
    r.problems.forEach((l) => out(`  어긋남: ${l}`));
    out(r.problems.length ? `어긋난 것 ${r.problems.length}건 — 실행할 수 없습니다` : `실행: --apply ${r.hash}`);
    return r;
  }
  if (cmd === 'list') {
    const rows = await listReports(db, opt.limit);
    out(`# 보고서 ${rows.length}건`);
    rows.forEach((x) => out([x.id, x.createdAt, x.kind, x.wl, x.bytes, x.group ? `${x.group} ${x.ver}판` : '묶음 없음', x.title].join('\t')));
    return rows;
  }
  if (cmd === 'get') {
    if (!pos[1]) throw new WorklogError('get <id> 형식입니다');
    const d = await getReport(db, pos[1]);
    out([d.id, d.createdAt, d.kind, d.wl, `${d.bytes} bytes`, d.title].join('\t'));
    if (opt.out) { writeFile(opt.out, d.html); out(`본문 저장: ${opt.out}`); }
    return d;
  }
  throw new WorklogError('명령: check | hash | hash-title | put | approve | group | groups | import | list | get (파일 머리말의 사용법 참조)');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const { db } = await import('../pipeline/src/lib/firestore.mjs');
    const who = process.env.REPORT_BY || process.env.WORKLOG_BY || process.env.USER || 'cli';
    await runCli(process.argv.slice(2), { db, by: `cli:${who}` });
    process.exit(0);
  } catch (e) {
    if (e instanceof ReportHtmlError) { console.error(`오류: ${e.message}`); process.exit(1); }
    console.error(e instanceof WorklogError ? `오류: ${e.message}` : `실패: ${e.message}`);
    process.exit(1);
  }
}
