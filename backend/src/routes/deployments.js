import { Router } from 'express';
import { query } from '../db/pool.js';

export const deploymentsRouter = Router();

// GET /deployments — list all, newest first.
// The real POST /deploy (build + deploy orchestration) comes on Day 2.
deploymentsRouter.get('/', async (_req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT id, app_name, repo_url, namespace, subdomain,
              image_tag, status, created_at, updated_at
         FROM deployments
        ORDER BY created_at DESC`
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// GET /deployments/:id — single deployment.
deploymentsRouter.get('/:id', async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT * FROM deployments WHERE id = $1`,
      [req.params.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'deployment not found' });
    }
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});
