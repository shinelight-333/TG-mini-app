import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.ts';
import { env } from './env.ts';

export function createDatabase() {
  if (!env.databaseUrl || env.databaseUrl.includes('REPLACE_WITH_')) {
    throw new Error('Set DATABASE_URL with your local credentials before connecting to PostgreSQL.');
  }
  const adapter = new PrismaPg({ connectionString: env.databaseUrl });
  return new PrismaClient({ adapter });
}
