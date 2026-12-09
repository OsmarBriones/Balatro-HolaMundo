import { join, resolve } from 'node:path';
import { exists, fail, git, readJson, removeFile, writeJson } from './utilities.mjs';

/** The integration lock lives in the git common directory, shared by every worktree of a clone (decision 025: claims are gone). */
export function pawsGitDir(dir) {
  return join(resolve(dir, git(['rev-parse', '--git-common-dir'], dir)), 'paws');
}

const lockPath = (dir) => join(pawsGitDir(dir), 'integration.lock');

export function acquireIntegrationLock({ dir, phase, agent }) {
  if (!phase) fail('integration lock needs --phase');
  if (exists(lockPath(dir))) {
    const held = readJson(lockPath(dir));
    if (held.phase !== phase) fail(`Integration lock is held by phase ${held.phase} (${held.agent}) since ${held.since}`);
    return held;
  }
  const held = { phase, agent: agent ?? 'unknown', since: new Date().toISOString() };
  writeJson(lockPath(dir), held);
  return held;
}

export function releaseIntegrationLock({ dir, phase }) {
  if (!exists(lockPath(dir))) return false;
  const held = readJson(lockPath(dir));
  if (phase && held.phase !== phase) fail(`Integration lock is held by phase ${held.phase}, not ${phase}`);
  removeFile(lockPath(dir));
  return true;
}
