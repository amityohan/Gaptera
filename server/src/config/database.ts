import mongoose from 'mongoose';
import { logger } from '../utils/logger.js';
import { env } from './env.js';

export interface ConnectDatabaseOptions {
  uri?: string;
  dbName?: string;
  autoIndex?: boolean;
}

export async function connectDatabase(
  options: ConnectDatabaseOptions = {},
): Promise<void> {
  const uri = options.uri ?? env.mongodbUri;
  const dbName = options.dbName ?? process.env.MONGODB_DB_NAME;
  if (!uri) {
    logger.info('MONGODB_URI is not set; skipping database connection.');
    return;
  }

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000,
      ...(dbName ? { dbName } : {}),
      ...(options.autoIndex !== undefined ? { autoIndex: options.autoIndex } : {}),
    });
    logger.info(
      `Connected to MongoDB (database: ${mongoose.connection.name}).`,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn(
      `Could not connect to MongoDB (${message}). Server will continue running without a database connection.`,
    );
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export function getDatabaseStatus(): number {
  return mongoose.connection.readyState;
}
