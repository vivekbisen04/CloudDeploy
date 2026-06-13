import express from 'express';
import cors from 'cors';
import { config } from './config/env.js';
import { pool } from './db/pool.js';
import { deploymentsRouter } from './routes/deployments.js';
import { deployRouter } from './routes/deploy.js';

const app = express();

app.use(cors({ origin: config.corsOrigin }));
app.use(express.json());

// Health check that also verifies the DB is reachable.
app.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', db: 'up' });
  } catch (err) {
    res.status(503).json({ status: 'degraded', db: 'down', error: err.message });
  }
});

app.use('/deploy', deployRouter);
app.use('/deployments', deploymentsRouter);

// Central error handler — routes call next(err) and land here.
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  console.error('[http] unhandled error:', err);
  res.status(500).json({ error: 'internal server error' });
});

const server = app.listen(config.port, () => {
  console.log(`[http] backend listening on http://localhost:${config.port}`);
});

// Clean shutdown so the DB pool drains and the port frees on reload.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log(`\n[http] ${signal} received, shutting down`);
    server.close(() => pool.end().then(() => process.exit(0)));
  });
}
