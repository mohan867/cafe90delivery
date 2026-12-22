import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';

test('health endpoints return a successful response', async () => {
  const root = await request(app).get('/health');
  assert.equal(root.status, 200);
  assert.equal(root.body.status, 'healthy');

  const api = await request(app).get('/api/v1/health');
  assert.equal(api.status, 200);
  assert.equal(api.body.data.status, 'healthy');
});
