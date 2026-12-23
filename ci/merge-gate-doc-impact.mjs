/**
 * merge gate 「문서 영향」 경고 — WL:nUuxPa81wOuxtHcqfDmS (관문 A SEC-1223-18, 설계 followups/2026-12-23_doc_impact/design_v1.md)
 *
 * 판정을 바꾸지 않는다. 서버 모드에서만, since 뒤의 first-parent 머지마다
 *   바뀐 파일 × active 문서 target_files → 영향 후보 문서,
 *   작업 일지 note 의 「문서 영향: …」 기재 여부
 * 를 빌드 로그에 경고 줄로만 찍는다. 이 경로의 실패·시간 초과는 「건너뜀」 한 줄이고 종료 코드는 그대로다.
 *
 * 멈춤·위조 방지(관문 A 조건)
 *   - 메모는 1 KiB 넘는 note 를 보지 않고, 쉼표로 나눈 뒤 하나씩 단순 정규식으로 본다(역추적 폭주 없음).
 *   - 전체 시간 예산 DEFAULT_BUDGET_MS. git 호출엔 남은 예산을 timeout 으로, 작업 일지 조회는 Promise.race 로 자른다.
 *   - 찍는 경로는 저장소 목록(docs 파일 목록)에서 온 것만, SAFE_PATH 에 맞지 않으면 「이름 생략」. note 에 적힌 경로는 찍지 않는다.
 *   - since 는 40자 hex 이고 대상의 조상일 때만 켠다.
 *   - 문서는 최대 DOC_MAX_FILES 개, 각 앞 DOC_HEAD_BYTES 만 읽는다(넘는 frontmatter 는 없는 것으로 본다).
 *   - frontmatter 파서는 ci/doc-staleness.mjs 를 import 하지 않고 여기 둔다(게이트 단계에서 도는 코드를 게이트 파일 안에 가둔다).
 */
import { execFileSync } from 'node:child_process';
import { closeSync, lstatSync, openSync, readdirSync, readFileSync, readSync } from 'node:fs';
import { join, normalize } from 'node:path';

export const DEFAULT_BUDGET_MS = 2000;
export const NOTE_MAX = 1024;
export const DOC_MAX_FILES = 500;
export const DOC_HEAD_BYTES = 16 * 1024;   // frontmatter 는 문서 머리에 있다 — 앞부분만 읽는다
export const SHOW_MAX = 5;
export const SAFE_PATH = /^[A-Za-z0-9._/-]+$/;
const SHA40 = /^[0-9a-f]{40}$/;
const P = '[merge-gate]';

class Skip extends Error {}

/** 출력용 경로 — 저장소에서 온 값만 받고, 안전 문자 밖이면 이름을 생략한다 */
export const shown = (p) => (typeof p === 'string' && p.length <= 200 && SAFE_PATH.test(p) ? p : '(이름 생략)');

// ── frontmatter (ci/doc-staleness.mjs 와 같은 규칙 — 시험이 맞춘다) ──
export function toPath(raw) {
  let value = raw.replace(/\s+#.*$/, '').trim();
  const link = value.match(/^\[[^\]]*\]\(([^)]+)\)$/);
  if (link) value = link[1];
  value = value.replace(/^['"`]|['"`]$/g, '');
  if (!value || value.startsWith('(') || /[\s{}]/.test(value)) return null;
  return normalize(value).replace(/^(\.\.\/)+/, '');
}

export function parseFrontmatter(text) {
  const block = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!block) return null;
  const field = (name) => block[1].match(new RegExp(`^${name}:\\s*(\\S+)`, 'm'))?.[1] ?? null;
  const targets = [];
  let inTargets = false;
  for (const line of block[1].split(/\r?\n/)) {
    if (/^target_files:/.test(line)) { inTargets = true; continue; }
    if (!inTargets) continue;
    const item = line.match(/^\s*-\s+(.*)$/);
    if (!item) { if (line.trim()) inTargets = false; continue; }
    const path = toPath(item[1]);
    if (path) targets.push(path);
  }
  return { status: field('status'), lastUpdated: field('last_updated'), targets };
}

// ── target_files 매칭 — 문자열 비교만(경로를 열지 않는다) ──
const GLOB_TOKEN = { '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*' };
const globRe = (g) => new RegExp('^' + g.split(/(\*\*\/|\*\*|\*)/).map((s) => GLOB_TOKEN[s] ?? s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('') + '$');
export function targetMatcher(target) {
  if (target.includes('*')) { const re = globRe(target); return (f) => re.test(f); }
  const dir = target.endsWith('/') ? target : target + '/';
  return (f) => f === target || f.startsWith(dir);
}

function readHead(file) {
  const fd = openSync(file, 'r');
  try {
    const buf = Buffer.alloc(DOC_HEAD_BYTES);
    const n = readSync(fd, buf, 0, DOC_HEAD_BYTES, 0);
    return buf.subarray(0, n).toString('utf8');
  } finally { closeSync(fd); }
}

/** cwd/docs 아래 active 문서 → [{ doc, match(f) }] (심볼릭 링크는 따라가지 않는다) */
export function readDocIndex(cwd, deadline, now = Date.now) {
  const out = [];
  let files = 0;
  const walk = (rel) => {
    for (const name of readdirSync(join(cwd, rel)).sort()) {
      if (now() > deadline) throw new Skip();
      const r = `${rel}/${name}`;
      const st = lstatSync(join(cwd, r));
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) { walk(r); continue; }
      if (!st.isFile() || !name.endsWith('.md')) continue;
      if (++files > DOC_MAX_FILES) throw new Skip();
      const meta = parseFrontmatter(readHead(join(cwd, r)));
      if (meta?.status !== 'active' || meta.targets.length === 0) continue;
      const ms = meta.targets.map(targetMatcher);
      out.push({ doc: r, match: (f) => ms.some((m) => m(f)) });
    }
  };
  walk('docs');
  return out;
}

// ── 메모 ──
const DOC_ITEM = /^docs\/[A-Za-z0-9._/-]{1,200}\.md$/;
const NONE = /^없음\(([^()]{1,200})\)$/;
/** note 하나 → null(문서 영향 메모 아님) | { ok:true } | { ok:false } — 쉼표로 나눈 뒤 하나씩 본다 */
export function parseImpactNote(note) {
  if (typeof note !== 'string' || note.length > NOTE_MAX) return null;
  if (!note.startsWith('문서 영향')) return null;
  const rest = note.slice('문서 영향'.length).trimStart();
  if (!rest.startsWith(':')) return null;
  const body = rest.slice(1).trim();
  if (NONE.test(body) && NONE.exec(body)[1].trim()) return { ok: true };
  const parts = body.split(',').map((s) => s.trim());
  return { ok: parts.length > 0 && parts.every((s) => DOC_ITEM.test(s)) };
}

/** 켜짐 기준 — ci/merge-gate-doc-impact.json { since } (cwd 에서 읽는다) */
export function readSince(cwd) {
  try {
    const c = JSON.parse(readFileSync(join(cwd, 'ci/merge-gate-doc-impact.json'), 'utf8'));
    return c && typeof c.since === 'string' && SHA40.test(c.since) ? c.since : null;
  } catch { return null; }
}

function withTimeout(p, ms) {
  let t;
  const timer = new Promise((_, rej) => { t = setTimeout(() => rej(new Skip()), Math.max(0, ms)); });
  return Promise.race([p, timer]).finally(() => clearTimeout(t));
}

/**
 * 경고 줄 목록을 돌려준다. 어떤 실패도 throw 하지 않는다.
 * opts: { repo, cwd, target, getItem(wl)→Promise<{notes}|null>, wlOf(msg)→id[], budgetMs, now, runGit }
 */
export async function docImpactLines(opts) {
  const now = opts.now || Date.now;
  const deadline = now() + (opts.budgetMs ?? DEFAULT_BUDGET_MS);
  const left = () => { const ms = deadline - now(); if (ms <= 0) throw new Skip(); return ms; };
  const git = opts.runGit || ((args) => execFileSync('git', ['-C', opts.repo, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: left(), maxBuffer: 8 * 1024 * 1024 }));
  try {
    const since = readSince(opts.cwd);
    if (!since) return [`${P} 문서 영향 검사 꺼짐`];
    try { git(['merge-base', '--is-ancestor', since, opts.target]); } catch (e) { if (e instanceof Skip) throw e; return [`${P} 문서 영향 검사 꺼짐`]; }
    left();
    const index = readDocIndex(opts.cwd, deadline, now);
    const merges = git(['log', '--first-parent', '--merges', '--format=%H%x00%P%x00%B%x1e', `${since}..${opts.target}`])
      .split('\x1e').map((r) => r.replace(/^\n/, '')).filter(Boolean);
    const lines = [];
    for (const row of merges.reverse()) {
      const [sha, parents, msg] = row.split('\0');
      if (!SHA40.test(sha)) continue;
      const first = (parents || '').trim().split(' ')[0];
      if (!SHA40.test(first || '')) continue;
      const files = git(['diff', '--no-renames', '--name-only', first, sha]).split('\n').filter((f) => f && f.length <= 300);
      const cands = index.filter((d) => files.some((f) => d.match(f))).map((d) => d.doc);
      if (cands.length === 0) continue;
      const ids = opts.wlOf(msg || '');
      const tag = `${sha.slice(0, 7)}${ids.length === 1 ? ` · WL:${ids[0]}` : ''}`;
      const list = `후보 ${cands.length}건: ${cands.slice(0, SHOW_MAX).map(shown).join(', ')}${cands.length > SHOW_MAX ? ` 외 ${cands.length - SHOW_MAX}건` : ''}`;
      let memos = [];
      if (ids.length === 1) {
        const item = await withTimeout(Promise.resolve().then(() => opts.getItem(ids[0])), left());
        memos = ((item && item.notes) || []).map(parseImpactNote).filter(Boolean);
      }
      if (memos.some((m) => m.ok)) lines.push(`${P} 문서 영향 기재됨 · ${tag} · 후보 ${cands.length}건`);
      else if (memos.length) lines.push(`${P} 경고 · ${tag} · 문서 영향 형식 오류 · ${list}`);
      else lines.push(`${P} 경고 · ${tag} · 문서 영향 미기재 · ${list}`);
      left();
    }
    return lines;
  } catch {
    return [`${P} 문서 영향 검사 건너뜀`];
  }
}
