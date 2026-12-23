import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startTestServer } from './helpers.js';
import { createApp } from '../server/app.js';

function listen(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, url: `http://127.0.0.1:${port}` });
    });
  });
}

test('GET /api/stats counts today in IST and survives app restart', async (t) => {
  let now = new Date('2026-12-23T05:00:00.000Z'); // 10:30 AM IST
  const clock = () => new Date(now.getTime());

  const first = await startTestServer({ clock });
  t.after(() => first.close());

  first.db
    .prepare(
      `INSERT INTO leads (name, email, phone, message, team, created_at)
       VALUES (?, ?, NULL, ?, 'sales', ?)`,
    )
    .run('Yesterday IST', 'a@example.com', 'old', '2026-12-22T18:29:59.999Z');

  first.db
    .prepare(
      `INSERT INTO leads (name, email, phone, message, team, created_at)
       VALUES (?, ?, NULL, ?, 'sales', ?)`,
    )
    .run('Today IST', 'b@example.com', 'today', '2026-12-22T18:30:00.000Z');

  const res1 = await first.request('/api/stats');
  assert.equal(res1.status, 200);
  assert.deepEqual(res1.body, { leadsToday: 1 });

  const second = await listen(createApp({ db: first.db, clock }));
  t.after(() => second.server.close());

  const res2 = await fetch(`${second.url}/api/stats`);
  assert.equal(res2.status, 200);
  assert.deepEqual(await res2.json(), { leadsToday: 1 });

  now = new Date('2026-12-23T18:35:00.000Z');
  const res3 = await fetch(`${second.url}/api/stats`);
  assert.equal(res3.status, 200);
  assert.deepEqual(await res3.json(), { leadsToday: 0 });
});