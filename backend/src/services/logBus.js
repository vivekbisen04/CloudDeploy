import { EventEmitter } from 'node:events';

// A simple in-process pub/sub for live log lines.
// The pipeline publishes here; on Day 3 Socket.IO will subscribe and forward
// lines to connected browsers. Decoupling means the pipeline doesn't need to
// know anything about WebSockets.
export const logBus = new EventEmitter();

export function publishLog(deploymentId, message) {
  logBus.emit('log', { deploymentId, message });
}
