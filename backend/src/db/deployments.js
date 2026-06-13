import { query } from './pool.js';

// All DB access for deployments lives here so services stay SQL-free.

export async function createDeployment({ appName, repoUrl, envVars = {} }) {
  const { rows } = await query(
    `INSERT INTO deployments (app_name, repo_url, env_vars, status)
     VALUES ($1, $2, $3, 'pending')
     RETURNING *`,
    [appName, repoUrl, envVars]
  );
  return rows[0];
}

export async function getDeployment(id) {
  const { rows } = await query(`SELECT * FROM deployments WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export async function setStatus(id, status) {
  await query(
    `UPDATE deployments SET status = $2, updated_at = now() WHERE id = $1`,
    [id, status]
  );
}

// Update a whitelisted set of columns in one statement.
const UPDATABLE = new Set([
  'status', 'namespace', 'subdomain', 'image_tag',
  'container_id', 'host_port', 'container_port',
]);

export async function updateDeployment(id, fields) {
  const entries = Object.entries(fields).filter(([k]) => UPDATABLE.has(k));
  if (entries.length === 0) return;

  // Build "col = $2, col = $3, ..." dynamically but safely (keys are whitelisted).
  const setClause = entries
    .map(([key], i) => `${key} = $${i + 2}`)
    .join(', ');
  const values = entries.map(([, v]) => v);

  await query(
    `UPDATE deployments SET ${setClause}, updated_at = now() WHERE id = $1`,
    [id, ...values]
  );
}

export async function addLog(deploymentId, message) {
  await query(
    `INSERT INTO logs (deployment_id, message) VALUES ($1, $2)`,
    [deploymentId, message]
  );
}
