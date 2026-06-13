import { Router } from 'express';
import { startDeployment } from '../services/deploymentService.js';

export const deployRouter = Router();

// POST /deploy — accepts { appName, repoUrl, envVars?, containerPort? }
// Returns 202 Accepted immediately with the new deployment row; the build
// runs in the background. Clients watch progress via Socket.IO (Day 3) or
// by polling GET /deployments/:id.
deployRouter.post('/', async (req, res, next) => {
  try {
    const { appName, repoUrl, envVars, containerPort } = req.body ?? {};

    if (!appName || !repoUrl) {
      return res.status(400).json({ error: 'appName and repoUrl are required' });
    }
    if (envVars && typeof envVars !== 'object') {
      return res.status(400).json({ error: 'envVars must be an object' });
    }

    const deployment = await startDeployment({
      appName,
      repoUrl,
      envVars: envVars ?? {},
      containerPort,
    });

    res.status(202).json(deployment);
  } catch (err) {
    next(err);
  }
});
