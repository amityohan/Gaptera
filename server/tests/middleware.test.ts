import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { errorMiddleware } from '../src/middleware/error.middleware.js';
import { logger } from '../src/utils/logger.js';

describe('API 404 and error middleware', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns HTTP 404 JSON for unknown API routes', async () => {
    const app = createApp();
    const response = await request(app).get('/api/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Route not found' });
  });

  it('returns HTTP 404 JSON for unknown root routes', async () => {
    const app = createApp();
    const response = await request(app).get('/unknown-endpoint');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Route not found' });
  });

  it('handles unhandled errors with HTTP 500 JSON via errorMiddleware', async () => {
    const logSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
    const testApp = express();
    testApp.get('/boom', () => {
      throw new Error('Simulated failure');
    });
    testApp.use(errorMiddleware);

    const response = await request(testApp).get('/boom');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: 'Internal server error' });
    expect(logSpy).toHaveBeenCalledOnce();
  });

  it('routes malformed JSON payloads through errorMiddleware', async () => {
    const logSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
    const app = createApp();

    const response = await request(app)
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{"invalidJson":');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: 'Internal server error' });
    expect(logSpy).toHaveBeenCalledOnce();
  });
});
