import Fastify from 'fastify';
import { shop } from '@coffee-grounds/shared';

export function createApp() {
  const app = Fastify({
    bodyLimit: 32 * 1024,
    logger: { redact: ['req.headers.authorization', 'req.headers.cookie'] },
    // Avoid logging query strings that may contain Telegram launch data.
    disableRequestLogging: true,
  });

  app.get('/api/health', async () => ({ status: 'ok', scope: 'process', stage: 1 }));
  app.get('/api/shop', async () => shop);
  // There are no writable, customer, or admin API routes in stage 1.

  return app;
}
