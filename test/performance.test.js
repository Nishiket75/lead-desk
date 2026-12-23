import test from 'node:test';
import assert from 'node:assert/strict';
import { addUser, startTestServer } from './helpers.js';

test('GET /api/leads returns owner_name and notes_count without N+1 overhead', async (t) => {
  const srv = await startTestServer();
  t.after(() => srv.close());

  addUser(srv.db, { id: 1, role: 'admin', team: 'sales' });
  addUser(srv.db, { id: 2, role: 'member', team: 'sales' });

  const insertLead = srv.db.prepare(
    `INSERT INTO leads (name, email, phone, message, team, owner_id, created_at)
     VALUES (?, ?, NULL, ?, 'sales', ?, ?)`,
  );
  const insertNote = srv.db.prepare(
    `INSERT INTO notes (lead_id, author_id, body, content, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  );

  srv.db.exec('BEGIN');
  try {
    for (let i = 1; i <= 300; i++) {
      const ownerId = i % 3 === 0 ? null : i % 2 === 0 ? 2 : 1;
      const ts = new Date(Date.UTC(2026, 11, 20, 0, 0, i)).toISOString();
      const info = insertLead.run(`Lead ${i}`, `lead${i}@example.com`, `msg ${i}`, ownerId, ts);
      const leadId = Number(info.lastInsertRowid);

      if (i % 5 === 0) {
        insertNote.run(leadId, 1, 'note 1', 'note 1', ts);
        insertNote.run(leadId, 2, 'note 2', 'note 2', ts);
      } else if (i % 2 === 0) {
        insertNote.run(leadId, 1, 'note 1', 'note 1', ts);
      }
    }
    srv.db.exec('COMMIT');
  } catch (err) {
    srv.db.exec('ROLLBACK');
    throw err;
  }

  const startedAt = performance.now();
  const res = await srv.request('/api/leads', { userId: 1 });
  const elapsedMs = performance.now() - startedAt;

  assert.equal(res.status, 200);
  assert.equal(res.body.length, 300);

  // Ordered newest first
  assert.equal(res.body[0].name, 'Lead 300');
  assert.equal(res.body[0].owner_name, null);
  assert.equal(res.body[0].notes_count, 2);

  const lead299 = res.body.find((row) => row.name === 'Lead 299');
  assert.ok(lead299);
  assert.equal(lead299.owner_name, 'User 1');
  assert.equal(lead299.notes_count, 0);

  const lead298 = res.body.find((row) => row.name === 'Lead 298');
  assert.ok(lead298);
  assert.equal(lead298.owner_name, 'User 2');
  assert.equal(lead298.notes_count, 1);

  assert.ok(elapsedMs < 1000, `Expected GET /api/leads < 1000ms, took ${elapsedMs.toFixed(1)}ms`);
});