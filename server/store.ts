import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import pg from 'pg';
import type { Database } from '../shared/types.js';

const pool = process.env.DATABASE_URL
  ? new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3, idleTimeoutMillis: 10_000 })
  : null;
const file = resolve(process.env.DATA_FILE || '.data/matchdays.json');
let pending: Promise<unknown> = Promise.resolve();

// Serialize updates so concurrent requests cannot overwrite one another.
export async function store<T>(operation: (data: Database) => T, write = false): Promise<T> {
  if (pool) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(73192641)');
      await client.query('CREATE TABLE IF NOT EXISTS jokgu_data (id INTEGER PRIMARY KEY, data JSONB NOT NULL)');
      const result = await client.query('SELECT data FROM jokgu_data WHERE id = 1');
      const data: Database = result.rows[0]?.data ?? { matchdays: [] };
      const value = operation(data);
      if (write) {
        await client.query('INSERT INTO jokgu_data (id, data) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data', [JSON.stringify(data)]);
      }
      await client.query('COMMIT');
      return value;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
  if (process.env.VERCEL) throw new Error('Vercel 환경에 DATABASE_URL을 설정해주세요.');
  const task = pending.then(async () => {
    let data: Database;
    try {
      data = JSON.parse(await readFile(file, 'utf8'));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      data = { matchdays: [] };
    }
    const result = operation(data);
    if (write) {
      await mkdir(dirname(file), { recursive: true });
      await writeFile(`${file}.tmp`, JSON.stringify(data, null, 2));
      await rename(`${file}.tmp`, file);
    }
    return result;
  });
  pending = task.catch(() => {});
  return task;
}
