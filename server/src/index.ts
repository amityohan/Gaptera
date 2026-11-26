import { createApp } from './app.js';
import { connectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { logger } from './utils/logger.js';

async function startServer(): Promise<void> {
  await connectDatabase();

  const app = createApp();
  app.listen(env.port, () => {
    logger.info(`Gaptera server listening on http://localhost:${env.port}`);
  });
}

void startServer();
