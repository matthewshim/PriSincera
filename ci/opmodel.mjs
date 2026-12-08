#!/usr/bin/env node
/**
 * 운영 체계 문서 CLI — Service Operator(www-76)가 실행한다. 인증은 gcloud ADC.
 * 본문 HTML 은 레포 밖 파일로만 받는다(세션 ID·내부 운영 방식이 들어 있다). 레포에 커밋하지 않는다.
 *
 *   node ci/opmodel.mjs put <file.html> [--note "v0.2 반영"]   새 판 저장, 이전 판은 history 로
 *   node ci/opmodel.mjs get [--out <file.html>]                현재 판 메타(+ 본문 저장)
 *   node ci/opmodel.mjs history                                 이전 판 목록(최신 20)
 * 규칙(크기 상한·<script> 거부·버전 증가)은 화면 API 의 PUT 과 같다(opmodel-store.mjs).
 */
import fs from 'fs';
import { putPage, getPage, listHistory, OpmodelError } from '../opmodel-store.mjs';

export function parseArgs(argv) {
  const pos = []; const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) { const v = argv[++i]; if (v == null) throw new OpmodelError(`${a} 값이 없습니다`); opt[a.slice(2)] = v; }
    else pos.push(a);
  }
  return { pos, opt };
}

export async function runCli(argv, { db, out = console.log, by = 'cli', readFile = (p) => fs.readFileSync(p, 'utf8'), writeFile = (p, s) => fs.writeFileSync(p, s) }) {
  const { pos, opt } = parseArgs(argv);
  const cmd = pos[0];
  if (cmd === 'put') {
    if (!pos[1]) throw new OpmodelError('put <file.html> 형식입니다');
    const r = await putPage(db, { html: readFile(pos[1]), note: opt.note }, by);
    out(`저장: v${r.version} (${r.bytes} bytes)${r.previous ? ` — 이전 v${r.previous} 는 history 로` : ' — 첫 판'}`);
    return r;
  }
  if (cmd === 'get') {
    const p = await getPage(db);
    out(`현재: v${p.version} ${p.bytes} bytes · ${p.updatedAt} · ${p.updatedBy}`);
    if (opt.out) { writeFile(opt.out, p.html); out(`본문 저장: ${opt.out}`); }
    return p;
  }
  if (cmd === 'history') {
    const h = await listHistory(db);
    out(`# 이전 판 ${h.length}건`);
    h.forEach((x) => out([x.id, x.bytes, x.updatedAt, x.updatedBy, `archived ${x.archivedAt}`].join('\t')));
    return h;
  }
  throw new OpmodelError('명령: put | get | history (파일 머리말의 사용법 참조)');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const { db } = await import('../pipeline/src/lib/firestore.mjs');
    const who = process.env.OPMODEL_BY || process.env.WORKLOG_BY || process.env.USER || 'cli';
    await runCli(process.argv.slice(2), { db, by: `cli:${who}` });
    process.exit(0);
  } catch (e) {
    console.error(e instanceof OpmodelError ? `오류: ${e.message}` : `실패: ${e.message}`);
    process.exit(1);
  }
}
