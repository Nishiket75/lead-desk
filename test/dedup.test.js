import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';

test('duplicate submission_id does not create duplicate lead or thank-you email', async () => {
  const t = await startTestServer();
  const payload = {
    name: 'Test Person',
    email: 'test@mail.example',
    message: 'Hello',
    submission_id: 'sub-dup-check-1',
  };

  const [r1, r2] = await Promise.all([
    t.request('/api/leads', { method: 'POST', body: payload }),
    t.request('/api/leads', { method: 'POST', body: payload }),
  ]);

  assert.ok([200, 201].includes(r1.status));
  assert.ok([200, 201].includes(r2.status));
  assert.equal(r1.body.id, r2.body.id);
  assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM leads').get().n, 1);
  assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM outbox').get().n, 1);

  await t.close();
});