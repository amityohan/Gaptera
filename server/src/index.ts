import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { structuringWorkerService } from './services/structuring/structuringWorker.service.js';
import { logger } from './utils/logger.js';

async function startServer(): Promise<void> {
  await connectDatabase();

  const app = createApp();
  const server = app.listen(env.port, () => {
    logger.info(`Gaptera server listening on http://localhost:${env.port}`);
  });

  structuringWorkerService.start();

  let shuttingDown = false;
  const handleShutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    logger.info(
      `Received ${signal}; stopping HTTP server and cancelling structuring worker...`,
    );

    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });

    const stopResult = await structuringWorkerService.stop(15_000);
    if (stopResult.drained) {
      await disconnectDatabase();
      process.exit(0);
    }

    logger.warn(
      `Shutdown deadline reached with ${stopResult.remainingActiveJobs} active structuring task(s); skipping forced DB disconnect so interrupted jobs remain reclaimable after lease expiry.`,
    );
    process.exit(0);
  };

  process.on('SIGTERM', () => {
    void handleShutdown('SIGTERM');
  });
  process.on('SIGINT', () => {
    void handleShutdown('SIGINT');
  });
}

void startServer();
