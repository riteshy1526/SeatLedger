function getRedisClientConfig(env = process.env) {
  const url = String(env.REDIS_URL || '').trim();
  const configured = Boolean(url || env.REDIS_HOST || env.REDIS_PORT);
  const options = {
    maxRetriesPerRequest: null,
    connectTimeout: 2000,
    retryStrategy: (times) => (times > 2 ? null : 1000),
  };

  if (url) {
    return {
      url,
      options,
      label: 'configured Redis URL',
      configured,
    };
  }

  const host = String(env.REDIS_HOST || '127.0.0.1').trim();
  const port = parseInt(env.REDIS_PORT || '6379', 10);
  return {
    url: null,
    options: { ...options, host, port },
    label: `${host}:${port}`,
    configured,
  };
}

module.exports = { getRedisClientConfig };
