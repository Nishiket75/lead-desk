import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';
import { runDigest } from '../server/lib/digest.js';

test('runDigest includes late-night IST leads and excludes leads at or after IST midnight today', async () => {
  const t = await startTestServer();

  try {
    const now = new Date('2026-12-23T09:00:00.000+05:30');

    // Inside 2026-12-22 IST window (including UTC-date-shift edge case)
    t.db
      .prepare('INSERT INTO leads (name, email, message, team, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(
        'Evening Lead',
        'evening@mail.example',
        'Late IST',
        'sales',
        new Date('2026-12-22T23:30:00.000+05:30').toISOString()
      );
    t.db
      .prepare('INSERT INTO leads (name, email, message, team, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(
        'Early IST Lead',
        'early@mail.example',
        'After midnight IST',
        'accounts',
        new Date('2026-12-22T02:00:00.000+05:30').toISOString()
      );

    // Outside window (cutoff at 2026-12-23 00:00:00 IST)
    t.db
      .prepare('INSERT INTO leads (name, email, message, team, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(
        'Midnight Today',
        'midnight@mail.example',
        'Too late',
        'sales',
        new Date('2026-12-23T00:00:00.000+05:30').toISOString()
      );

    const sent = [];
    const mailer = {
      async send(msg) {
        sent.push(msg);
      },
    };

    const result = await runDigest(t.db, mailer, now);

    assert.equal(result.date, '2026-12-22');
    assert.equal(result.count, 2);
    assert.deepEqual(
      result.leads.map((l) => l.email).sort(),
      ['early@mail.example', 'evening@mail.example']
    );
    assert.equal(sent.length, 1);
    assert.match(sent[0].body, /2 new leads on 2026-12-22/);
  } finally {
    await t.close();
  }
});