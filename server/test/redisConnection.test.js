const assert = require('node:assert/strict');
const test = require('node:test');
const { getRedisClientConfig } = require('../src/utils/redisConnection');

test('uses a managed Redis URL without exposing credentials in its label', () => {
  const config = getRedisClientConfig({
    REDIS_URL: 'rediss://test-user:test-pass@redis.example.test:6379',
  });

  assert.equal(config.url, 'rediss://test-user:test-pass@redis.example.test:6379');
  assert.equal(config.label, 'configured Redis URL');
  assert.equal(config.configured, true);
  assert.equal(config.options.maxRetriesPerRequest, null);
  assert.equal(config.options.host, undefined);
});

test('retains the local Redis host and port fallback', () => {
  const config = getRedisClientConfig({
    REDIS_HOST: 'redis.local',
    REDIS_PORT: '6380',
  });

  assert.equal(config.url, null);
  assert.equal(config.label, 'redis.local:6380');
  assert.equal(config.configured, true);
  assert.equal(config.options.host, 'redis.local');
  assert.equal(config.options.port, 6380);
});

test('marks missing Redis settings as optional for the in-process fallback', () => {
  const config = getRedisClientConfig({});

  assert.equal(config.configured, false);
  assert.equal(config.url, null);
  assert.equal(config.label, '127.0.0.1:6379');
});
