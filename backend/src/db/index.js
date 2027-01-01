import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from './schema.js';
import {
  normalizePostgresConnectionString,
  resolvePostgresSslConfig,
} from './connection.js';

const { Pool } = pg;

const rawConnectionString = process.env.DATABASE_URL;
const sslConfig = resolvePostgresSslConfig(rawConnectionString, process.env);
const connectionString = normalizePostgresConnectionString(
  rawConnectionString,
  sslConfig,
);

const parsedPoolMax = Number(process.env.PG_POOL_MAX);
const poolMax =
  Number.isFinite(parsedPoolMax) && parsedPoolMax > 0
    ? Math.floor(parsedPoolMax)
    : 3;

export const pool = new Pool({
  connectionString,
  max: poolMax,
  idleTimeoutMillis: 20_000,
  connectionTimeoutMillis: 10_000,
  ...(sslConfig.useSsl ? { ssl: sslConfig.ssl } : {}),
});

// Cegah uncaught exception saat Supabase Pooler memutus koneksi idle.
pool.on('error', (err) => {
  console.error('PostgreSQL pool idle client error:', err);
});

export const db = drizzle(pool, { schema });
