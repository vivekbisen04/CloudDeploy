import { rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  createDeployment,
  updateDeployment,
  setStatus,
  addLog,
} from '../db/deployments.js';
import { cloneRepo, buildImage, runContainer } from './dockerService.js';
import { publishLog } from './logBus.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = join(__dirname, '..', '..', '.workspace');

// One log line: persist it AND publish it live. Console too, for dev.
async function log(deploymentId, message) {
  console.log(`[deploy ${deploymentId.slice(0, 8)}] ${message}`);
  publishLog(deploymentId, message);
  await addLog(deploymentId, message);
}

// Docker image/app names must be lowercase + limited chars.
function sanitize(name) {
  return name.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/^-+|-+$/g, '');
}

// Public entrypoint: create the row, kick off the pipeline in the background,
// and return immediately. The HTTP request does NOT wait for the build.
export async function startDeployment({ appName, repoUrl, envVars, containerPort }) {
  const deployment = await createDeployment({ appName, repoUrl, envVars });

  // Fire-and-forget. Errors are handled inside runPipeline.
  runPipeline(deployment, { containerPort: containerPort ?? 3000 });

  return deployment;
}

async function runPipeline(deployment, { containerPort }) {
  const { id, app_name: appName, repo_url: repoUrl, env_vars: envVars } = deployment;
  const workdir = join(WORKSPACE_ROOT, id);
  const imageTag = `clouddeploy/${sanitize(appName)}:${id.slice(0, 8)}`;

  try {
    await setStatus(id, 'building');
    await log(id, `Cloning ${repoUrl} ...`);
    await cloneRepo(repoUrl, workdir);

    await log(id, `Building image ${imageTag} ...`);
    await buildImage(workdir, imageTag, (line) => {
      // buildImage's onLog is sync; fire log without awaiting to keep the
      // stream flowing. Ordering is preserved by the single-threaded loop.
      log(id, line);
    });
    await updateDeployment(id, { image_tag: imageTag });

    await log(id, 'Starting container ...');
    const { containerId, hostPort } = await runContainer(imageTag, {
      containerPort,
      env: envVars,
      deploymentId: id,
    });

    await updateDeployment(id, {
      status: 'running',
      container_id: containerId,
      host_port: hostPort,
      container_port: containerPort,
    });
    await log(id, `Running at http://localhost:${hostPort}`);
  } catch (err) {
    await log(id, `Deployment failed: ${err.message}`);
    await setStatus(id, 'failed');
  } finally {
    // Source checkout isn't needed once the image is built.
    await rm(workdir, { recursive: true, force: true });
  }
}
