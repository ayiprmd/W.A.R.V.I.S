import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from './schema.js';

const { Pool } = pg;

function shouldUseSsl(connectionString) {
  const sslMode = String(process.env.PGSSLMODE || '').trim().toLowerCase();
  if (sslMode === 'disable') return false;
  if (sslMode === 'require') return true;
  if (process.env.NODE_ENV === 'production') return true;
  if (!connectionString) return false;

  try {
    const parsed = new URL(connectionString);
    const hostname = parsed.hostname.toLowerCase();
    const isLocalHost =
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '::1' ||
      hostname === '[::1]';
    return Boolean(hostname) && !isLocalHost;
  } catch {
    return false;
  }
}

const connectionString = process.env.DATABASE_URL;
const useSsl = shouldUseSsl(connectionString);

export const pool = new Pool({
  connectionString,
  ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
});

export const db = drizzle(pool, { schema });
