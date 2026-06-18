import IORedis from 'ioredis';

let connection: IORedis | null = null;

export function getRedis(): IORedis {
  if (!connection) {
    const url = process.env.REDIS_URL;
    if (!url) throw new Error('REDIS_URL не задан');
    connection = new IORedis(url, { maxRetriesPerRequest: null });
  }
  return connection;
}
