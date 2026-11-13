import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { config } from 'dotenv';

const root = fileURLToPath(new URL('../', import.meta.url));
config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
const requireServer = createRequire(new URL('../apps/server/package.json', import.meta.url));
const { Client } = requireServer('pg');

async function main() {
  const source = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
  if (!source) throw new Error('Configure local PostgreSQL before running integration tests.');
  const testUrl = new URL(source);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(testUrl.hostname)) throw new Error('Integration tests require a local PostgreSQL server.');
  if (process.env.TEST_DATABASE_URL && testUrl.pathname !== '/coffee_grounds_stage3_test') throw new Error('Use the dedicated coffee_grounds_stage3_test database.');
  testUrl.pathname = '/coffee_grounds_stage3_test';
  const adminUrl = new URL(testUrl); adminUrl.pathname = '/postgres';
  const client = new Client({ connectionString: adminUrl.toString() });
  try {
    await client.connect();
    const existing = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', ['coffee_grounds_stage3_test']);
    if (!existing.rows.length) await client.query('CREATE DATABASE coffee_grounds_stage3_test');
  } finally { await client.end(); }
  const environment = { ...process.env, DATABASE_URL: testUrl.toString(), TEST_DATABASE_URL: testUrl.toString(),
    TELEGRAM_BOT_TOKEN: '', TELEGRAM_ADMIN_IDS: '', TELEGRAM_MINI_APP_URL: '' };
  const commands = [
    [fileURLToPath(new URL('../node_modules/prisma/build/index.js', import.meta.url)), 'migrate', 'deploy'],
    ['--import', new URL('../apps/server/node_modules/tsx/dist/loader.mjs', import.meta.url).href, '--test', 'apps/server/test/orders.integration.ts'],
  ];
  for (const args of commands) {
    const result = spawnSync(process.execPath, args, { cwd: root, env: environment, encoding: 'utf8' });
    const redact = (text = '') => [source, testUrl.toString(), decodeURIComponent(testUrl.password)].filter(Boolean)
      .reduce((output, secret) => output.split(secret).join('[redacted]'), text);
    process.stdout.write(redact(result.stdout ?? ''));
    process.stderr.write(redact(result.stderr ?? ''));
    if (result.status !== 0) { process.exitCode = result.status || 1; return; }
  }
}
main().catch(() => { console.error('Integration setup failed. Check local PostgreSQL and test database permissions; no credentials logged.'); process.exitCode = 1; });
