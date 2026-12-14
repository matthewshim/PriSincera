// 어드민 Waymark 체험신청 건수 (WL:nbvmHQGyv7uWg2Goxn5g)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { countWaymarkAccess } from '../src/components/admin/waymarkAccess.mjs';

const user = (accessStatus, i = 0) => ({ uid: `u${i}`, email: null, accessStatus, requestedAt: 0, approvedAt: 0, inviteSentAt: 0, tosAgreedAt: 0 });   // /waymark/access 응답 모양
const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('승인만 있으면 대기 0', () => {
  assert.deepEqual(countWaymarkAccess([user('approved', 1), user('approved', 2)]), { pending: 0, approved: 2, total: 2 });
});

test('섞여 있으면 상태별로 센다 — 거절은 전체에만', () => {
  assert.deepEqual(countWaymarkAccess(['pending', 'approved', 'pending', 'rejected', 'pending'].map(user)), { pending: 3, approved: 1, total: 5 });
});

test('빈 목록은 모두 0', () => {
  assert.deepEqual(countWaymarkAccess([]), { pending: 0, approved: 0, total: 0 });
});

test('accessStatus 가 없거나 모르는 값이면 대기로 세지 않는다', () => {
  assert.deepEqual(countWaymarkAccess([{ uid: 'a', status: 'approved' }, user(undefined), user(null), user(''), user('none'), user('Pending')]), { pending: 0, approved: 0, total: 6 });
});

test('API 는 accessStatus 로 주고, 화면은 건수를 따로 세지 않는다', () => {
  assert.match(read('admin-api.mjs'), /accessStatus: u\.accessStatus/);
  assert.doesNotMatch(read('src/pages/AdminDashboard.jsx'), /waymarkUsers\.filter/);
});
