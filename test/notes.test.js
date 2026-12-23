import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { addUser, startTestServer } from './helpers.js';

const migrationsDir = path.resolve(import.meta.dirname, '../server/migrations');

test('003_notes_content.sql backfills NULL content from body', async (t) => {
  const srv = await startTestServer();
  t.after(() => srv.close());

  addUser(srv.db, { id: 1, role: 'admin', team: 'sales' });

  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync(path.join(migrationsDir, '001_init.sql'), 'utf8'));
  db.exec(fs.readFileSync(path.join(migrationsDir, '002_notes.sql'), 'utf8'));
  db.prepare(`INSERT INTO users (id, name, email, role, team) VALUES (1, 'Admin', 'admin@mail.example', 'admin', 'sales')`).run();
  db.prepare(`INSERT INTO leads (id, name, email, message, team, owner_id) VALUES (1, 'Lead', 'lead@mail.example', 'Hi', 'sales', 1)`).run();
  db.prepare(`INSERT INTO notes (id, lead_id, author_id, body) VALUES (1, 1, 1, 'Legacy note')`).run();

  db.exec(fs.readFileSync(path.join(migrationsDir, '003_notes_content.sql'), 'utf8'));

  const row = db.prepare('SELECT content FROM notes WHERE id = 1').get();
  assert.equal(row.content, 'Legacy note');

  db.close();
});