import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import Docker from 'dockerode';
import tar from 'tar-fs';

const execFileAsync = promisify(execFile);

// Talks to the local Docker daemon over its default unix socket.
const docker = new Docker();

// Shallow-clone a public repo into `dest`. --depth 1 keeps it fast (no history).
export async function cloneRepo(repoUrl, dest) {
  await execFileAsync('git', ['clone', '--depth', '1', repoUrl, dest]);
}

// Build an image from the given context dir, streaming each build line to onLog.
// Resolves when the build finishes; rejects if Docker reports a build error.
export async function buildImage(contextPath, imageTag, onLog) {
  // Docker needs the build context as a tar stream.
  const tarStream = tar.pack(contextPath);
  const buildStream = await docker.buildImage(tarStream, { t: imageTag });

  await new Promise((resolve, reject) => {
    docker.modem.followProgress(
      buildStream,
      // onFinished
      (err, output) => {
        if (err) return reject(err);
        // Docker reports build failures as an {error} event, not a stream error.
        const failed = output.find((o) => o.error);
        if (failed) return reject(new Error(failed.error));
        resolve();
      },
      // onProgress — fires per build event
      (event) => {
        if (event.stream) {
          const line = event.stream.replace(/\n$/, '');
          if (line.trim()) onLog(line);
        } else if (event.error) {
          onLog(`ERROR: ${event.error}`);
        }
      }
    );
  });
}

// Run the built image as a detached container, publishing containerPort to a
// random host port. Returns { containerId, hostPort }.
export async function runContainer(imageTag, { containerPort, env, deploymentId }) {
  const portKey = `${containerPort}/tcp`;
  const container = await docker.createContainer({
    Image: imageTag,
    Env: Object.entries(env ?? {}).map(([k, v]) => `${k}=${v}`),
    ExposedPorts: { [portKey]: {} },
    HostConfig: {
      // Empty HostPort => Docker picks a free one.
      PortBindings: { [portKey]: [{ HostPort: '' }] },
      RestartPolicy: { Name: 'unless-stopped' },
    },
    Labels: { 'clouddeploy.deployment': deploymentId },
  });

  await container.start();
  const info = await container.inspect();
  const hostPort = Number(info.NetworkSettings.Ports[portKey][0].HostPort);
  return { containerId: container.id, hostPort };
}

// Stop + remove a container by id. Safe to call if it's already gone.
export async function removeContainer(containerId) {
  if (!containerId) return;
  const container = docker.getContainer(containerId);
  try {
    await container.remove({ force: true });
  } catch (err) {
    if (err.statusCode !== 404) throw err;
  }
}
