#!/usr/bin/env node
/**
 * 내부 보고서 CLI — Service Operator(www-76)가 실행한다. 인증은 gcloud ADC. (WL:iKmUh9WYZZ2IeKlZOvfH)
 * 보고서 원문 HTML 은 레포 밖 파일로만 받는다. 레포에 커밋하지 않는다.
 *
 *   node ci/report.mjs check <file.html>                         검사만(저장 없음) — 규칙·줄 번호만 출력
 *   node ci/report.mjs put <file.html> --wl <작업일지 id> --kind plan|res|mock|sec|ops|other --label "…" [--iso-ok <sha256>]
 *        검사 → admin_reports/<무작위 20자> 저장 → 작업 일지 reportDocs 에 {label, id, kind} 추가(한 트랜잭션, history 기록)
 *        kind=sec 는 ISO 가 확인한 요약판만: --iso-ok 에 ISO 가 준 sha256 을 넣는다(본문 해시와 같아야 저장)
 *   node ci/report.mjs list [--limit 50]                          메타 목록(최신순, 본문 없음)
 *   node ci/report.mjs get <id> [--out <file.html>]               메타(+ 본문 저장)
 *   node ci/report.mjs hash <file.html>                           본문 sha256(ISO 확인용)
 * 검사 규칙은 src/data/reportHtml.mjs(운영 체계 문서와 같은 함수), 저장 규칙은 report-store.mjs.
 */
import fs from 'fs';
import { putReport, getReport, listReports, sha256 } from '../report-store.mjs';
import { checkReportHtml, ReportHtmlError } from '../src/data/reportHtml.mjs';
import { WorklogError } from '../src/data/worklogModel.mjs';

export function parseArgs(argv) {
  const pos = []; const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) { const v = argv[++i]; if (v == null) throw new WorklogError(`${a} 값이 없습니다`); opt[a.slice(2)] = v; }
    else pos.push(a);
  }
  return { pos, opt };
}

const fmtFindings = (f) => f.map((x) => `  ${x.rule}\t줄 ${x.line}`);

export async function runCli(argv, { db, out = console.log, by = 'cli', readFile = (p) => fs.readFileSync(p, 'utf8'), writeFile = (p, s) => fs.writeFileSync(p, s) }) {
  const { pos, opt } = parseArgs(argv);
  const cmd = pos[0];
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
    if (!pos[1]) throw new WorklogError('put <file.html> --wl <id> --kind <종류> --label "…" 형식입니다');
    const r = await putReport(db, { html: readFile(pos[1]), wl: opt.wl, kind: opt.kind, label: opt.label, isoOk: opt['iso-ok'] }, by);
    out(`저장: ${r.id} (${r.bytes} bytes, sha256 ${r.sha256.slice(0, 12)}…) → 작업 일지 ${r.wl} 보고 문서 ${r.reportDocs.length}건`);
    return r;
  }
  if (cmd === 'list') {
    const rows = await listReports(db, opt.limit);
    out(`# 보고서 ${rows.length}건`);
    rows.forEach((x) => out([x.id, x.createdAt, x.kind, x.wl, x.bytes, x.title].join('\t')));
    return rows;
  }
  if (cmd === 'get') {
    if (!pos[1]) throw new WorklogError('get <id> 형식입니다');
    const d = await getReport(db, pos[1]);
    out([d.id, d.createdAt, d.kind, d.wl, `${d.bytes} bytes`, d.title].join('\t'));
    if (opt.out) { writeFile(opt.out, d.html); out(`본문 저장: ${opt.out}`); }
    return d;
  }
  throw new WorklogError('명령: check | hash | put | list | get (파일 머리말의 사용법 참조)');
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
