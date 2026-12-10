// ci/docker-copy-check.mjs — Dockerfile 런타임 COPY 대조(2026-12-11 배포 실패 재발 방지)
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runtimeCopies, inImage, stripComments, checkDockerCopies } from './docker-copy-check.mjs';

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const fake = (files) => ({
  read: (p) => { const k = path.relative('/r', p); if (!(k in files)) throw new Error('ENOENT ' + k); return files[k]; },
  exists: (p) => path.relative('/r', p) in files,
});
const DF = 'FROM node AS builder\nCOPY . .\nRUN npm run build\n\nFROM node\nCOPY --from=builder /app/dist ./dist\nCOPY server.mjs ./\nCOPY a.mjs ./\nCOPY src/data/ ./src/data/\nCOPY package*.json ./\n';

test('runtimeCopies — 마지막 FROM 이후만, --from 제외, 대상 경로 제외, 끝 슬래시 정리', () => {
  assert.deepEqual(runtimeCopies(DF), ['server.mjs', 'a.mjs', 'src/data', 'package*.json']);
  assert.ok(inImage('src/data/x/y.mjs', ['src/data']));
  assert.ok(inImage('package-lock.json', ['package*.json']));
  assert.ok(!inImage('src/database.mjs', ['src/data']));
});

test('빠진 루트 모듈을 import 체인과 함께 잡는다(4c25de5 재현), 주석 속 import 는 무시', () => {
  const files = {
    Dockerfile: DF,
    'server.mjs': "import x from './a.mjs';\n",
    'a.mjs': "import { r } from './reports-api.mjs';\nimport { m } from './src/data/m.mjs';\n",
    'reports-api.mjs': "export { s } from './report-store.mjs';\n",
    'report-store.mjs': "import { v } from './src/data/v.mjs';\n",
    'src/data/m.mjs': "/** loadX: () => import('./pipeline/none.mjs') */\n// import y from './nope.mjs'\nexport const m = 1;\n",
    'src/data/v.mjs': 'export const v = 1;\n',
  };
  const r = checkDockerCopies('/r', fake(files));
  assert.deepEqual(r.missing.map((x) => [x.file, x.from]), [['reports-api.mjs', 'a.mjs'], ['report-store.mjs', 'reports-api.mjs']]);
  const ok = checkDockerCopies('/r', fake({ ...files, Dockerfile: DF.replace('COPY a.mjs ./', 'COPY a.mjs reports-api.mjs report-store.mjs ./') }));
  assert.deepEqual(ok.missing, []);
  assert.equal(ok.reached, 6);
});

test('동적 import 와 레포에 없는 경로도 보고', () => {
  const r = checkDockerCopies('/r', fake({ Dockerfile: DF, 'server.mjs': "const k = await import('./a.mjs');\n", 'a.mjs': "export * from './gone.mjs';\n" }));
  assert.deepEqual(r.missing.map((x) => [x.file, x.why]), [['gone.mjs', '레포에 없음']]);
});

test('stripComments — 블록·줄 주석만 지운다', () => {
  assert.equal(stripComments("/* import('./a') */import b from './b';\n  // from './c'\n").trim(), "import b from './b';");
});

test('실제 레포: server.mjs 에서 닿는 모듈이 모두 런타임 이미지에 있다', () => {
  const r = checkDockerCopies(REPO);
  assert.deepEqual(r.missing, []);
  assert.ok(r.reached > 20, `추적 파일 ${r.reached}`);
  assert.ok(r.copies.includes('reports-api.mjs') && r.copies.includes('report-store.mjs'));
});
