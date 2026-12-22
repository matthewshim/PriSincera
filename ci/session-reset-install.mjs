#!/usr/bin/env node
/**
 * 세션 비우기 관리 — Mac 설치·끄기·켜기 (WL:zSwvW700vJXZqPfqX2ca). 사용자 LaunchAgent 만, sudo 없음.
 *
 *   node ci/session-reset-install.mjs plist <sha>     설치할 plist 두 개를 출력만 한다(관문 확인용)
 *   node ci/session-reset-install.mjs install <sha>   main 에 병합된 커밋 <sha> 에서 고정 사본을 꺼내고 두 일을 켠다
 *   node ci/session-reset-install.mjs off              두 일을 끈다(파일은 그대로)
 *   node ci/session-reset-install.mjs on               꺼 둔 두 일을 다시 켠다
 *   node ci/session-reset-install.mjs status           켜져 있는지, 어떤 사본인지
 *
 * 고정 사본: git archive 로 FILES 만 ~/PriSincera-ops/session_reset/bin/<sha>/ 에 꺼내고 쓰기를 막는다(파일 444·폴더 555).
 * 꺼낸 파일의 sha256 목록을 bin/<sha>.SHA256SUMS 에 남긴다. 작업 폴더의 파일은 부르지 않는다.
 * 관문 B 판정을 받은 sha 와 다른 사본으로 바꾸는 것은 관문을 다시 거친다.
 * plist 에는 비밀 값·환경 변수·자료 위치를 바꾸는 인자를 넣지 않는다.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** node 절대 경로 — 이 Mac 의 사용자 설치본(홈 기준). 사용자 경로를 레포에 적지 않는다 */
export const nodePath = (home) => path.join(home, '.local', 'node', 'bin', 'node');
export const FILES = ['ci/session-reset.mjs', 'ci/token-usage.mjs', 'token-usage-store.mjs', 'src/data/sessionReset.mjs', 'src/data/worklogModel.mjs'];
export const JOBS = [
  { label: 'com.prisincera.session-reset.measure', cmd: 'measure', minutes: [1, 11, 21, 31, 41, 51] },
  { label: 'com.prisincera.session-reset.upload', cmd: 'upload', minutes: [4, 14, 24, 34, 44, 54] },   // measure 보다 3분 늦게, 따로 돈다
];
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const dirs = (home) => {
  const base = path.join(home, 'PriSincera-ops', 'session_reset');
  return { base, bin: path.join(base, 'bin'), agents: path.join(home, 'Library', 'LaunchAgents') };
};
const plistPath = (home, job) => path.join(dirs(home).agents, `${job.label}.plist`);

export function plist(home, sha, job) {
  const { base, bin } = dirs(home), copy = path.join(bin, sha), log = path.join(base, `${job.cmd}.log`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${job.label}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${esc(nodePath(home))}</string>
    <string>${esc(path.join(copy, 'ci', 'session-reset.mjs'))}</string>
    <string>${job.cmd}</string>
  </array>
  <key>WorkingDirectory</key><string>${esc(copy)}</string>
  <key>StartCalendarInterval</key>
  <array>
${job.minutes.map((m) => `    <dict><key>Minute</key><integer>${m}</integer></dict>`).join('\n')}
  </array>
  <key>StandardOutPath</key><string>${esc(log)}</string>
  <key>StandardErrorPath</key><string>${esc(log)}</string>
  <key>ProcessType</key><string>Background</string>
  <key>LowPriorityIO</key><true/>
  <key>Nice</key><integer>10</integer>
</dict>
</plist>
`;
}

const git = (args) => execFileSync('git', args, { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const uid = () => String(process.getuid());

/** main 에 병합된 커밋인가 — origin/main 의 조상이어야 한다 */
export function checkSha(sha) {
  if (!/^[0-9a-f]{40}$/.test(sha || '')) throw new Error('sha 는 40자리 전체를 적습니다');
  try { git(['merge-base', '--is-ancestor', sha, 'origin/main']); } catch { throw new Error('origin/main 에 병합된 커밋이 아닙니다(git fetch 를 먼저 하세요)'); }
}

function extract(home, sha) {
  const { base, bin } = dirs(home), dest = path.join(bin, sha);
  for (const d of [base, bin]) { fs.mkdirSync(d, { recursive: true, mode: 0o700 }); fs.chmodSync(d, 0o700); }
  if (fs.existsSync(dest)) throw new Error('이 sha 의 사본이 이미 있습니다 — 그대로 쓰려면 on 을 쓰세요');
  fs.mkdirSync(dest, { mode: 0o700 });
  const tar = execFileSync('git', ['archive', '--format=tar', sha, '--', ...FILES], { cwd: REPO, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] });
  execFileSync('/usr/bin/tar', ['-x', '-C', dest], { input: tar, stdio: ['pipe', 'ignore', 'ignore'] });
  const sums = FILES.map((f) => `${crypto.createHash('sha256').update(fs.readFileSync(path.join(dest, f))).digest('hex')}  ${f}`).join('\n') + '\n';
  const sumFile = path.join(bin, `${sha}.SHA256SUMS`);
  fs.writeFileSync(sumFile, sums, { mode: 0o444 });
  const lock = (p) => { for (const e of fs.readdirSync(p, { withFileTypes: true })) { const q = path.join(p, e.name); if (e.isDirectory()) lock(q); else fs.chmodSync(q, 0o444); } fs.chmodSync(p, 0o555); };
  lock(dest);
  return { dest, sums };
}

const launchctl = (args) => { try { execFileSync('/bin/launchctl', args, { stdio: 'ignore' }); return true; } catch { return false; } };
const loaded = (job) => launchctl(['print', `gui/${uid()}/${job.label}`]);

function off() { for (const j of JOBS) if (loaded(j)) launchctl(['bootout', `gui/${uid()}/${j.label}`]); }
function on(home) {
  for (const j of JOBS) {
    const p = plistPath(home, j);
    if (!fs.existsSync(p)) throw new Error('설치된 plist 가 없습니다 — install 을 먼저 하세요');
    if (!loaded(j) && !launchctl(['bootstrap', `gui/${uid()}`, p])) throw new Error('켜지 못했습니다');
  }
}

export function runCli(argv, { home = os.homedir(), out = console.log } = {}) {
  const [cmd, sha] = argv;
  if (cmd === 'plist') { checkSha(sha); for (const j of JOBS) out(`--- ${plistPath(home, j)}\n${plist(home, sha, j)}`); return; }
  if (cmd === 'install') {
    checkSha(sha);
    if (!fs.existsSync(nodePath(home))) throw new Error('node 가 정해진 자리에 없습니다');
    off();
    const { dest, sums } = extract(home, sha);
    const { base, agents } = dirs(home);
    for (const j of JOBS) {
      const log = path.join(base, `${j.cmd}.log`);
      fs.closeSync(fs.openSync(log, 'a', 0o600)); fs.chmodSync(log, 0o600);   // launchd 가 만들면 644 가 된다
      fs.mkdirSync(agents, { recursive: true });
      fs.writeFileSync(plistPath(home, j), plist(home, sha, j), { mode: 0o644 });
    }
    on(home);
    out(`설치: ${dest}\n${sums}켜짐: ${JOBS.map((j) => j.label).join(', ')}`);
    return;
  }
  if (cmd === 'off') { off(); out('껐습니다'); return; }
  if (cmd === 'on') { on(home); out('켰습니다'); return; }
  if (cmd === 'status') {
    for (const j of JOBS) {
      const p = plistPath(home, j);
      const copy = fs.existsSync(p) ? (fs.readFileSync(p, 'utf8').match(/bin\/([0-9a-f]{40})\//) || [])[1] || '?' : '없음';
      out(`${j.label}: ${loaded(j) ? '켜짐' : '꺼짐'} · 사본 ${copy}`);
    }
    return;
  }
  throw new Error('명령: plist <sha> | install <sha> | off | on | status');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try { runCli(process.argv.slice(2)); } catch (e) { console.error(`오류: ${e.message}`); process.exit(1); }
}
