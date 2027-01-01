export function isLocalHostname(hostname) {
  const normalized = String(hostname || '').trim().toLowerCase();
  return (
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized === '[::1]'
  );
}

/**
 * Menentukan konfigurasi SSL PostgreSQL secara konsisten untuk runtime Express (`pg.Pool`)
 * dan `drizzle-kit` (init-extensions, db:push, seed):
 * - Host lokal (`localhost` / `127.0.0.1` / `::1`) tidak dipaksa memakai SSL agar dev lokal tidak error,
 *   kecuali eksplisit diminta melalui `PGSSLMODE` atau `?sslmode=require|verify-ca|verify-full`.
 * - Host remote (mis. Supabase Transaction Pooler :6543 & Session Pooler :5432) otomatis memakai
 *   `ssl: { rejectUnauthorized: false }` kecuali dimatikan eksplisit via `disable` atau dinaikkan ke `verify-*`.
 */
export function resolvePostgresSslConfig(connectionString, env = process.env) {
  const envSslMode = String(env.PGSSLMODE || '').trim().toLowerCase();
  let urlSslMode = '';
  let hostname = '';

  if (connectionString) {
    try {
      const parsed = new URL(connectionString);
      hostname = parsed.hostname || '';
      urlSslMode = String(parsed.searchParams.get('sslmode') || '')
        .trim()
        .toLowerCase();
    } catch {
      // Abaikan jika URL tidak standar
    }
  }

  const effectiveMode = envSslMode || urlSslMode;

  if (effectiveMode === 'disable') {
    return { useSsl: false, ssl: false, strictVerify: false };
  }

  if (effectiveMode === 'verify-full' || effectiveMode === 'verify-ca') {
    return { useSsl: true, ssl: { rejectUnauthorized: true }, strictVerify: true };
  }

  if (
    effectiveMode === 'require' ||
    effectiveMode === 'no-verify' ||
    effectiveMode === 'prefer' ||
    effectiveMode === 'allow'
  ) {
    return { useSsl: true, ssl: { rejectUnauthorized: false }, strictVerify: false };
  }

  if (hostname && isLocalHostname(hostname)) {
    return { useSsl: false, ssl: false, strictVerify: false };
  }

  if (hostname) {
    return { useSsl: true, ssl: { rejectUnauthorized: false }, strictVerify: false };
  }

  return { useSsl: false, ssl: false, strictVerify: false };
}

/**
 * Membersihkan parameter `?sslmode=require` (dan mode non-strict lainnya) dari connectionString
 * untuk host remote agar `pg` v8.23+ tidak menimpa `ssl: { rejectUnauthorized: false }`
 * menjadi `verify-full` (yang dapat memicu `SELF_SIGNED_CERT_IN_CHAIN` pada Supabase Pooler).
 */
export function normalizePostgresConnectionString(connectionString, sslConfig) {
  if (!connectionString || !sslConfig?.useSsl || sslConfig.strictVerify) {
    return connectionString;
  }

  try {
    const parsed = new URL(connectionString);
    if (isLocalHostname(parsed.hostname)) {
      return connectionString;
    }

    const urlSslMode = String(parsed.searchParams.get('sslmode') || '')
      .trim()
      .toLowerCase();
    if (
      urlSslMode &&
      urlSslMode !== 'verify-full' &&
      urlSslMode !== 'verify-ca' &&
      urlSslMode !== 'disable'
    ) {
      parsed.searchParams.delete('sslmode');
      return parsed.toString();
    }
  } catch {
    return connectionString;
  }

  return connectionString;
}

/**
 * Membangun objek `dbCredentials` untuk `drizzle.config.js` agar `drizzle-kit push`
 * konsisten memakai pengaturan SSL yang sama (kompatibel dengan Supabase Session Pooler :5432
 * maupun PostgreSQL lokal).
 */
export function buildDrizzleDbCredentials(connectionString, env = process.env) {
  const sslConfig = resolvePostgresSslConfig(connectionString, env);

  if (!connectionString) {
    return { url: '' };
  }

  try {
    const parsed = new URL(connectionString);
    const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
    if (!parsed.hostname || !database) {
      return { url: connectionString };
    }

    return {
      host: parsed.hostname,
      port: parsed.port ? Number(parsed.port) : 5432,
      user: parsed.username ? decodeURIComponent(parsed.username) : undefined,
      password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
      database,
      ssl: sslConfig.useSsl ? sslConfig.ssl : false,
    };
  } catch {
    return { url: connectionString };
  }
}
