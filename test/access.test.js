import test from 'node:test';
import assert from 'node:assert/strict';
import { addUser, startTestServer } from './helpers.js';

test('GET /api/leads scopes manager to their own team and preserves role rules', async (t) => {
  const srv = await startTestServer();
  t.after(() => srv.close());

  addUser(srv.db, { id: 1, role: 'admin', team: 'sales' });
  addUser(srv.db, { id: 2, role: 'manager', team: 'sales' });
  addUser(srv.db, { id: 3, role: 'member', team: 'sales' });
  addUser(srv.db, { id: 4, role: 'member', team: 'sales' });
  addUser(srv.db, { id: 5, role: 'manager', team: 'accounts' });

  const insertLead = srv.db.prepare(
    `INSERT INTO leads (name, email, phone, message, team, owner_id, created_at)
     VALUES (?, ?, NULL, ?, ?, ?, ?)`,
  );

  insertLead.run('Sales Owned by 3', 's3@example.com', 'msg', 'sales', 3, '2026-12-20T01:00:00.000Z');
  insertLead.run('Sales Owned by 4', 's4@example.com', 'msg', 'sales', 4, '2026-12-20T02:00:00.000Z');
  insertLead.run('Sales Unassigned', 's0@example.com', 'msg', 'sales', null, '2026-12-20T03:00:00.000Z');
  insertLead.run('Accounts Owned by 5', 'a5@example.com', 'msg', 'accounts', 5, '2026-12-20T04:00:00.000Z');
  insertLead.run('Accounts Unassigned', 'a0@example.com', 'msg', 'accounts', null, '2026-12-20T05:00:00.000Z');

  const managerRes = await srv.request('/api/leads', { userId: 2 });
  assert.equal(managerRes.status, 200);
  assert.deepEqual(
    managerRes.body.map((row) => row.name).sort(),
    ['Sales Owned by 3', 'Sales Owned by 4', 'Sales Unassigned'],
  );

  const memberRes = await srv.request('/api/leads', { userId: 3 });
  assert.equal(memberRes.status, 200);
  assert.deepEqual(
    memberRes.body.map((row) => row.name).sort(),
    ['Sales Owned by 3', 'Sales Unassigned'],
  );

  const adminRes = await srv.request('/api/leads', { userId: 1 });
  assert.equal(adminRes.status, 200);
  assert.equal(adminRes.body.length, 5);
});