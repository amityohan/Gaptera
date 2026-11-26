import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

describe('GET /api/health', () => {
  const app = createApp();

  it('returns HTTP 200 and the expected health status payload', async () => {
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/application\/json/);
    expect(response.body).toMatchObject({
      status: 'ok',
      service: 'gaptera-server',
      environment: 'test',
    });
    expect(typeof response.body.uptime).toBe('number');
    expect(response.body.uptime).toBeGreaterThanOrEqual(0);
    expect(typeof response.body.timestamp).toBe('string');
    expect(Number.isNaN(Date.parse(response.body.timestamp))).toBe(false);
  });

  it('applies CORS headers restricted to the configured client origin', async () => {
    const allowed = await request(app)
      .get('/api/health')
      .set('Origin', 'http://localhost:5173');

    expect(allowed.status).toBe(200);
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');

    const otherOrigin = await request(app)
      .get('/api/health')
      .set('Origin', 'http://evil.example.com');

    expect(otherOrigin.status).toBe(200);
    expect(otherOrigin.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(otherOrigin.headers['access-control-allow-origin']).not.toBe('http://evil.example.com');
  });
});
