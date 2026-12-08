import pg from 'pg';
import { config } from './config.js';

const poolConfig = config.cloudSqlConnectionName
  ? {
      user: config.dbUser,
      password: config.dbPassword,
      database: config.dbName,
      host: `/cloudsql/${config.cloudSqlConnectionName}`,
      max: 10,
    }
  : {
      connectionString: config.databaseUrl,
      ssl: config.pgSsl ? { rejectUnauthorized: false } : undefined,
    };

export const pool = new pg.Pool(poolConfig);

export const query = (text, params) => pool.query(text, params);

/** Menjalankan fn dalam satu transaksi. Rollback otomatis jika fn melempar error. */
export async function withTx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
