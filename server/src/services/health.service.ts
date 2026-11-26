import { env } from '../config/env.js';

export interface HealthStatus {
  status: 'ok';
  service: string;
  environment: string;
  uptime: number;
  timestamp: string;
}

export function getHealthStatus(): HealthStatus {
  return {
    status: 'ok',
    service: 'gaptera-server',
    environment: env.nodeEnv,
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  };
}
