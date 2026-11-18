import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeAuthUser } from '../auth/userRoles.js';

test('admin workspace takes priority regardless of API role order', () => {
  for (const roles of [['CLIENT', 'ADMIN'], ['ADMIN', 'CLIENT']]) {
    const user = normalizeAuthUser({ roles });
    assert.equal(user.role, 'ADMIN');
    assert.deepEqual(user.roles, roles);
    assert.equal(normalizeAuthUser(user).role, 'ADMIN');
  }
});

test('reviewers and clients receive their workspace on login and session restore', () => {
  assert.equal(normalizeAuthUser({ roles: ['CLIENT', 'LAW_STUDENT'] }).role, 'LAW_STUDENT');
  assert.equal(normalizeAuthUser({ roles: ['CLIENT'] }).role, 'CLIENT');
  assert.equal(normalizeAuthUser({ role: 'ADMIN' }).role, 'ADMIN');
  assert.equal(normalizeAuthUser(null), null);
});
