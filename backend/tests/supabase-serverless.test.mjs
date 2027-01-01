import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDrizzleDbCredentials,
  normalizePostgresConnectionString,
  resolvePostgresSslConfig,
} from '../src/db/connection.js';

test('Local PostgreSQL never forces SSL by default (even if NODE_ENV=production)', () => {
  const localUrl = 'postgresql://user:pass@localhost:5432/warung_jarvis';
  const sslConfig = resolvePostgresSslConfig(localUrl, { NODE_ENV: 'production' });
  assert.deepEqual(sslConfig, { useSsl: false, ssl: false, strictVerify: false });
  assert.equal(normalizePostgresConnectionString(localUrl, sslConfig), localUrl);

  const loopbackUrl = 'postgresql://user:pass@127.0.0.1:5432/warung_jarvis';
  const loopbackSsl = resolvePostgresSslConfig(loopbackUrl, { NODE_ENV: 'production' });
  assert.deepEqual(loopbackSsl, { useSsl: false, ssl: false, strictVerify: false });

  const drizzleCreds = buildDrizzleDbCredentials(localUrl, { NODE_ENV: 'development' });
  assert.equal(drizzleCreds.host, 'localhost');
  assert.equal(drizzleCreds.port, 5432);
  assert.equal(drizzleCreds.database, 'warung_jarvis');
  assert.equal(drizzleCreds.ssl, false);
});

test('Supabase Transaction Pooler (:6543) & Session Pooler (:5432) strip sslmode=require and use rejectUnauthorized: false', () => {
  const txPoolerUrl =
    'postgresql://postgres.projref:secret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=require';
  const sessionPoolerUrl =
    'postgresql://postgres.projref:secret@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres?sslmode=require';

  const txSsl = resolvePostgresSslConfig(txPoolerUrl, { NODE_ENV: 'production' });
  assert.deepEqual(txSsl, {
    useSsl: true,
    ssl: { rejectUnauthorized: false },
    strictVerify: false,
  });

  const normalizedTx = normalizePostgresConnectionString(txPoolerUrl, txSsl);
  assert.equal(
    normalizedTx,
    'postgresql://postgres.projref:secret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres',
  );

  const drizzleCreds = buildDrizzleDbCredentials(sessionPoolerUrl, {});
  assert.equal(drizzleCreds.host, 'aws-0-ap-southeast-1.pooler.supabase.com');
  assert.equal(drizzleCreds.port, 5432);
  assert.equal(drizzleCreds.user, 'postgres.projref');
  assert.equal(drizzleCreds.database, 'postgres');
  assert.deepEqual(drizzleCreds.ssl, { rejectUnauthorized: false });
});

test('PGSSLMODE=disable and sslmode=verify-full overrides are respected', () => {
  const remoteUrl =
    'postgresql://postgres.projref:secret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres';

  const disabled = resolvePostgresSslConfig(remoteUrl, { PGSSLMODE: 'disable' });
  assert.equal(disabled.useSsl, false);

  const strictUrl = `${remoteUrl}?sslmode=verify-full`;
  const strict = resolvePostgresSslConfig(strictUrl, { NODE_ENV: 'production' });
  assert.deepEqual(strict, {
    useSsl: true,
    ssl: { rejectUnauthorized: true },
    strictVerify: true,
  });
  assert.equal(normalizePostgresConnectionString(strictUrl, strict), strictUrl);
});
