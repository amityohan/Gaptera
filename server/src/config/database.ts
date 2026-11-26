import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

export async function connectDatabase(): Promise<void> {
  if (!env.mongodbUri) {
    logger.info('MONGODB_URI is not set; skipping database connection.');
    return;
  }

  try {
    await mongoose.connect(env.mongodbUri, {
      serverSelectionTimeoutMS: 3000,
    });
    logger.info('Connected to MongoDB.');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn(
      `Could not connect to MongoDB (${message}). Server will continue running without a database connection.`,
    );
  }
}

export function getDatabaseStatus(): number {
  return mongoose.connection.readyState;
}
