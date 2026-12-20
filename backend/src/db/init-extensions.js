import 'dotenv/config';
import { pool } from './index.js';

async function initExtensions() {
  try {
    await pool.query('CREATE EXTENSION IF NOT EXISTS pg_trgm;');
    const result = await pool.query(
      "SELECT extname, extversion FROM pg_extension WHERE extname = 'pg_trgm';",
    );
    console.log('Ekstensi PostgreSQL aktif:', result.rows[0]);
  } catch (err) {
    console.error('Gagal mengaktifkan ekstensi pg_trgm:', err);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

initExtensions();
