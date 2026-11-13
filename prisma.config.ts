import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';
import { defineConfig } from 'prisma/config';

config({ path: fileURLToPath(new URL('./.env', import.meta.url)), quiet: true });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'pnpm --filter @coffee-grounds/server db:seed',
  },
  // Generation/validation works without secrets; connection commands require .env.
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
