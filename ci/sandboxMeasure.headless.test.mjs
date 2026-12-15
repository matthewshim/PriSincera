// 문서 뷰어 높이 측정 — 실제 레이아웃 실측(SEC-1211-08 Low 어드민 문서 뷰어).
// 로컬 전용: 설치된 Chrome 을 헤드리스로 띄워 127.0.0.1 임시 포트의 시험 페이지만 연다. 외부 요청은 프록시로 막고, 생기면 실패로 센다.
// 시험 페이지는 레포의 src/data/sandboxMeasure.mjs·sandboxCsp.mjs 를 그대로 싣는다(복제 없음). SandboxDoc 과 같은 배선:
//   iframe(sandbox=allow-same-origin, border-box, 1px 테두리) · srcdoc=withCsp(문서) · load 때 reset+measure · body ResizeObserver · fonts.ready.
// Chrome 이 없으면(CHROME 환경변수로 경로 지정 가능) 건너뛴다 — 건너뛴 사실은 테스트 출력에 skip 으로 남는다.
import '../pipeline/src/lib/test-net-block.mjs';   // 시험 중 이 컴퓨터 밖으로 나가는 연결 막기
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { FRAME_MAX_H, FRAME_CHANGE_LIMIT } from '../src/data/sandboxMeasure.mjs';

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const hasChrome = fs.existsSync(CHROME);
const root = new URL('..', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, root), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 6종 + 실제 길이 문서 2종(30,000px · 1MB 보고서 규모 200,000px — 상한에 잘리지 않아야 한다)
export const CASES = {
  vh100: '<div style="height:100vh">a</div>',
  vh100p1: '<div style="height:calc(100vh + 1px)">a</div>',
  vh101: '<div style="height:101vh">a</div>',
  vh150: '<div style="height:150vh">a</div>',
  vh50_60: '<div style="height:50vh">a</div><div style="height:60vh">b</div>',
  plain: '<h1>제목</h1><p>보통 문서 본문입니다.</p><p>둘째 문단.</p>',
  long30k: '<div style="height:30000px">긴 문서</div><p>끝</p>',
  long200k: '<div style="height:200000px">1MB 규모 문서</div><p>끝</p>',
};
const WAIT_MS = 4000;

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0}iframe{display:block;width:800px;height:600px;border:1px solid #333}</style></head><body>
<script type="module">
import { createFrameSizer } from '/m/sandboxMeasure.mjs';
import { withCsp } from '/m/sandboxCsp.mjs';
const CASES = ${JSON.stringify(CASES)};
const res = {};
for (const [k, html] of Object.entries(CASES)) {
  const el = document.createElement('iframe'); el.setAttribute('sandbox', 'allow-same-origin'); document.body.appendChild(el);
  const sizer = createFrameSizer(() => el); const r = res[k] = { calls: 0, changes: 0 };
  const measure = () => { r.calls++; if (sizer.measure()) r.changes++; };
  el.addEventListener('load', () => { const d = el.contentDocument; sizer.reset(); measure();
    new ResizeObserver(measure).observe(d.body); if (d.fonts && d.fonts.ready) d.fonts.ready.then(measure); });
  el.srcdoc = withCsp('<!doctype html><html><head><title>t</title></head><body style="margin:0">' + html + '</body></html>');
}
window.__snap = () => Object.fromEntries(Object.entries(res).map(([k, r]) => { const el = document.querySelectorAll('iframe')[Object.keys(CASES).indexOf(k)];
  const se = el.contentDocument.scrollingElement; return [k, { calls: r.calls, changes: r.changes, clientH: el.clientHeight, scrollH: se.scrollHeight }]; }));
window.__ready = true;
</script></body></html>`;

// 임시 프로필 정리 — 측정 판정과 분리한다. 실패하면 경로를 경고로만 남긴다.
// fs.rmSync 는 지우는 동안 같은 폴더에 파일이 다시 써지면 재시도 옵션이 있어도 ENOTEMPTY 로 끝났다(2026-12-12 흉내 실험 15/15).
async function removeProfile(dir) {
  try { await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  catch (e) { console.warn(`[경고] 임시 폴더 정리 실패(${e.code || e.message}) — 직접 지워 주세요: ${dir}`); }
}

async function run() {
  const srv = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x').pathname;
    if (u === '/') { r.setHeader('content-type', 'text/html; charset=utf-8'); return r.end(PAGE); }
    const m = /^\/m\/(sandboxMeasure|sandboxCsp)\.mjs$/.exec(u);
    if (m) { r.setHeader('content-type', 'text/javascript'); return r.end(read(`src/data/${m[1]}.mjs`)); }
    r.statusCode = 404; r.end();
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdm-chrome-'));
  const proc = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--proxy-server=127.0.0.1:9', '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' });
  try {
    let line = ''; for (let i = 0; i < 100 && !line; i++) { try { line = fs.readFileSync(path.join(dir, 'DevToolsActivePort'), 'utf8'); } catch { await sleep(150); } }
    assert.ok(line, 'Chrome 기동 실패');
    const [dport] = line.split('\n');
    const targets = await (await fetch(`http://127.0.0.1:${dport}/json/list`)).json();
    const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0; const pend = new Map(); const external = [];
    ws.onmessage = (m) => { const d = JSON.parse(m.data);
      if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); }
      else if (d.method === 'Network.requestWillBeSent') { const u = d.params.request.url; if (!/^(http:\/\/127\.0\.0\.1:\d+\/|about:|data:)/.test(u)) external.push(u.slice(0, 80)); } };
    const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async (e) => (await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true })).result.result.value;
    await send('Network.enable'); await send('Page.enable');
    await send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
    for (let i = 0; i < 50 && !(await ev('window.__ready === true')); i++) await sleep(100);
    await sleep(WAIT_MS - 1000);
    const a = await ev('window.__snap()');
    await sleep(1000);
    const b = await ev('window.__snap()');
    ws.close();
    return { a, b, external };
  } finally {
    const gone = new Promise((r) => proc.once('exit', r)); proc.kill(); await Promise.race([gone, sleep(3000)]);
    srv.close(); await removeProfile(dir);
  }
}

test('SEC-1211-08 — vh 문서 6종·실길이 문서에서 측정이 수렴하고 높이가 상한 이하(실제 레이아웃, 로컬 전용)', { skip: hasChrome ? false : `Chrome 없음(${CHROME})` }, async () => {
  const { a, b, external } = await run();
  assert.deepEqual(external, [], '외부 요청 0건');
  const rows = Object.keys(CASES).map((k) => ({ case: k, ...b[k] }));
  console.log(rows.map((r) => `${r.case}: calls=${r.calls} changes=${r.changes} clientH=${r.clientH} scrollH=${r.scrollH}`).join('\n'));
  for (const k of Object.keys(CASES)) {
    const r = b[k];
    assert.equal(r.calls, a[k].calls, `${k}: 마지막 1초 동안 측정이 멈춤(수렴)`);
    assert.ok(r.changes <= FRAME_CHANGE_LIMIT, `${k}: 높이 변경 ${r.changes} ≤ ${FRAME_CHANGE_LIMIT}`);
    assert.ok(r.calls <= 2 * FRAME_CHANGE_LIMIT + 4, `${k}: 측정 호출 ${r.calls} 상한 이하`);
    assert.ok(r.clientH <= FRAME_MAX_H, `${k}: 높이 ${r.clientH} ≤ ${FRAME_MAX_H}`);
  }
  // 정상 문서는 몇 번 안에 끝나고 안쪽 스크롤이 없다
  for (const k of ['vh100', 'plain', 'long30k', 'long200k']) {
    assert.ok(b[k].changes <= 3, `${k}: 변경 ${b[k].changes} ≤ 3`);
    assert.equal(b[k].scrollH, b[k].clientH, `${k}: scrollHeight = clientHeight`);
  }
  assert.equal(b.long30k.clientH, Math.ceil(b.long30k.scrollH), 'long30k: 실길이 문서는 잘리지 않음');
  assert.ok(b.long30k.clientH >= 30000);
  assert.equal(b.long200k.clientH, Math.ceil(b.long200k.scrollH), 'long200k: 1MB 규모 문서도 잘리지 않음');
  assert.ok(b.long200k.clientH >= 200000);
});
