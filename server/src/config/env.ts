import 'dotenv/config';

const parsedPort = Number(process.env.PORT ?? 4000);
const nodeEnv = process.env.NODE_ENV ?? 'development';
const isProduction = nodeEnv === 'production';
const jwtSecret =
  process.env.JWT_SECRET ??
  (isProduction ? '' : 'dev-only-jwt-secret-change-me');

if (isProduction && !jwtSecret) {
  throw new Error('JWT_SECRET must be set in production.');
}

export const env = {
  port: Number.isNaN(parsedPort) ? 4000 : parsedPort,
  nodeEnv,
  isProduction,
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
  mongodbUri: process.env.MONGODB_URI ?? '',
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  authCookieName: process.env.AUTH_COOKIE_NAME ?? 'gaptera_token',
  bcryptSaltRounds: nodeEnv === 'test' ? 4 : 12,
} as const;
