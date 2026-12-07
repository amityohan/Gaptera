import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import { env } from './config/env.js';
import { errorMiddleware } from './middleware/error.middleware.js';
import { notFoundMiddleware } from './middleware/notFound.middleware.js';
import { createApiRouter, type ApiRouterDependencies } from './routes/index.js';

export type AppDependencies = ApiRouterDependencies;

export function createApp(deps: AppDependencies = {}): Express {
  const app = express();

  if (env.isProduction) {
    app.set('trust proxy', 1);
  }

  app.use(
    cors({
      origin: env.clientOrigin,
      credentials: true,
    }),
  );
  app.use(express.json());
  app.use(cookieParser());

  app.use('/api', createApiRouter(deps));

  app.use(notFoundMiddleware);
  app.use(errorMiddleware);

  return app;
}
