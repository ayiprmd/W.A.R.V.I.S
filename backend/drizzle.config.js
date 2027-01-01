import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';
import { buildDrizzleDbCredentials } from './src/db/connection.js';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.js',
  out: './drizzle',
  dbCredentials: buildDrizzleDbCredentials(process.env.DATABASE_URL, process.env),
});
