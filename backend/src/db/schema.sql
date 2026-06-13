-- CloudDeploy schema
-- Run with: npm run db:init  (applies this file, idempotent-ish for dev)

-- Needed for gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- A deployment's lifecycle as an explicit state machine.
-- pending  -> just created, nothing built yet
-- building -> docker build in progress
-- running  -> deployed and serving
-- failed   -> build or deploy errored
-- stopped  -> user deleted/stopped it
DO $$ BEGIN
  CREATE TYPE deployment_status AS ENUM
    ('pending', 'building', 'running', 'failed', 'stopped');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS users (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email       TEXT UNIQUE NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS deployments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID REFERENCES users(id) ON DELETE CASCADE,
  app_name    TEXT NOT NULL,
  repo_url    TEXT NOT NULL,
  -- K8s namespace this app lives in, e.g. store-3f2a... (set when we deploy)
  namespace   TEXT,
  -- subdomain it's served at, e.g. myapp.localtest.me
  subdomain   TEXT,
  -- image we built/pushed, e.g. clouddeploy/myapp:<commit>
  image_tag   TEXT,
  status      deployment_status NOT NULL DEFAULT 'pending',
  -- env vars the user submitted; stored as JSON, injected as a K8s Secret later
  env_vars    JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_deployments_status ON deployments(status);

-- Week 1 runs the built image as a local Docker container, so we track
-- the container id and the host port it was published on. In Week 2 these
-- get replaced by Kubernetes namespace/service info.
ALTER TABLE deployments ADD COLUMN IF NOT EXISTS container_id   TEXT;
ALTER TABLE deployments ADD COLUMN IF NOT EXISTS host_port      INTEGER;
ALTER TABLE deployments ADD COLUMN IF NOT EXISTS container_port INTEGER;

-- Persisted build/deploy logs. We also stream these live over Socket.IO,
-- but persisting lets users reopen a deployment and see history.
CREATE TABLE IF NOT EXISTS logs (
  id             BIGSERIAL PRIMARY KEY,
  deployment_id  UUID NOT NULL REFERENCES deployments(id) ON DELETE CASCADE,
  message        TEXT NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_logs_deployment ON logs(deployment_id, id);
