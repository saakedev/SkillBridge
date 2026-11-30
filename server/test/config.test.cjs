const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');

const production = {
  NODE_ENV: 'production',
  HOST: '127.0.0.1',
  PORT: '3101',
  TRUST_LOOPBACK_PROXY: 'true',
  FRONTEND_URL: 'https://app.example.test',
  GITHUB_CALLBACK_URL: 'https://api.example.test/api/auth/github/callback',
  GITHUB_CLIENT_ID: 'synthetic-client',
  GITHUB_CLIENT_SECRET: randomBytes(32).toString('hex'),
  JWT_SECRET: randomBytes(32).toString('hex'),
  JWT_REFRESH_SECRET: randomBytes(32).toString('hex'),
  DATABASE_URL: 'postgresql://fixture@127.0.0.1:1/skillbridge',
};

test('production start rejects missing configuration before listening', () => {
  const child = spawnSync(process.execPath, ['dist/index.js'], {
    env: { SystemRoot: process.env.SystemRoot, NODE_ENV: 'production' },
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.equal(child.status, 1);
  assert.match(child.stderr, /DATABASE_URL/);
  assert.equal(child.stdout, '');
});

test('production validates origins, key isolation and database transport', () => {
  const { loadConfig } = require('../dist/config/env');
  assert.equal(loadConfig(production).port, 3101);
  assert.throws(() => loadConfig({ ...production, HOST: '0.0.0.0' }), /HOST/);
  assert.throws(() => loadConfig({ ...production, TRUST_LOOPBACK_PROXY: 'false' }), /TRUST_LOOPBACK_PROXY/);
  assert.throws(() => loadConfig({ ...production, FRONTEND_URL: 'http://app.example.test' }), /FRONTEND_URL/);
  assert.throws(() => loadConfig({ ...production, GITHUB_CALLBACK_URL: 'https://api.example.test/other' }), /GITHUB_CALLBACK_URL/);
  assert.throws(() => loadConfig({ ...production, JWT_SECRET: 'weak' }), /JWT_SECRET/);
  assert.throws(() => loadConfig({ ...production, JWT_REFRESH_SECRET: production.JWT_SECRET }), /JWT_REFRESH_SECRET/);
  assert.throws(() => loadConfig({ ...production, DATABASE_URL: 'postgresql://fixture@db.example.test/skillbridge' }), /DATABASE_URL/);
});
