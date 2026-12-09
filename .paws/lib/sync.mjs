import { join, resolve } from 'node:path';
import { coreManifest, generateToolCopies, resolveSource, skillOf } from './core.mjs';
import { exists, fail, pawsVersion, readJson, readText, removeFile, sha256, today, writeJson, writeText } from './utilities.mjs';

const diskHash = (dir, path) => (exists(join(dir, path)) ? sha256(readText(join(dir, path))) : null);

/**
 * Compares a project with the PAWS source and (with apply) updates the managed files.
 * Nothing the project edited locally is overwritten unless it is explicitly discarded; pinned files are always skipped.
 */
export function planSync({ dir, source }) {
  dir = resolve(dir);
  const lockPath = join(dir, '.paws/lock.json');
  if (!exists(lockPath)) fail(`${dir} is not a PAWS project (no .paws/lock.json)`);
  const lock = readJson(lockPath);
  const root = resolveSource({ source, lock });
  const manifest = coreManifest(root, lock.profile);
  const actions = [];
  const seen = new Set();

  for (const entry of manifest) {
    seen.add(entry.dest);
    const skill = skillOf(entry.dest);
    if (skill && lock.skills?.[skill]?.state === 'rejected') {
      actions.push({ path: entry.dest, action: 'skip-rejected' });
      continue;
    }
    const next = sha256(readText(entry.src));
    const known = lock.files?.[entry.dest];
    const disk = diskHash(dir, entry.dest);
    if (known?.status === 'pinned') actions.push({ path: entry.dest, action: 'pinned' });
    else if (!known) actions.push({ path: entry.dest, action: disk === null ? 'add' : 'add-conflict', src: entry.src, next });
    else if (disk === null) actions.push({ path: entry.dest, action: 'restore', src: entry.src, next });
    else if (disk === known.sha256) actions.push(next === known.sha256 ? { path: entry.dest, action: 'unchanged' } : { path: entry.dest, action: 'update', src: entry.src, next });
    else actions.push({ path: entry.dest, action: next === known.sha256 ? 'local-edit' : 'conflict', src: entry.src, next });
  }
  for (const [path, known] of Object.entries(lock.files ?? {})) {
    if (seen.has(path) || known.status === 'pinned') continue;
    actions.push({ path, action: diskHash(dir, path) === known.sha256 ? 'remove' : 'orphan-edited' });
  }
  return { dir, root, lock, from: lock.paws.version, to: pawsVersion(root), actions };
}

const NEEDS_DECISION = new Set(['local-edit', 'conflict', 'add-conflict']);

export function applySync(plan, { discard = [], pin = [] } = {}) {
  const { dir, lock } = plan;
  const applied = [];
  const unresolved = [];
  if (pin.length) fail('Pinning is no longer available (departures are only for practices): propose the change with `paws promote`, or take the core version with --discard');

  for (const action of plan.actions) {
    const { path } = action;
    if (NEEDS_DECISION.has(action.action)) {
      if (!discard.includes(path)) {
        unresolved.push(action);
        continue;
      }
    } else if (!['update', 'add', 'restore'].includes(action.action) && action.action !== 'remove') {
      continue;
    }
    if (action.action === 'remove') {
      removeFile(join(dir, path));
      delete lock.files[path];
    } else {
      writeText(join(dir, path), readText(action.src));
      lock.files[path] = { sha256: action.next, status: 'managed' };
      const skill = skillOf(path);
      if (skill && !lock.skills[skill]) lock.skills[skill] = { state: 'adopted' };
    }
    applied.push({ path, action: action.action });
  }

  lock.paws.version = plan.to;
  lock.updated = today();
  writeJson(join(dir, '.paws/lock.json'), lock);
  const tools = exists(join(dir, '.paws/setup.json')) ? readJson(join(dir, '.paws/setup.json')).agents?.tools ?? [] : [];
  generateToolCopies(dir, tools);
  return { applied, unresolved };
}

export function formatPlan(plan) {
  const lines = [`PAWS ${plan.from} -> ${plan.to}  (source: ${plan.root})`];
  const groups = {};
  for (const a of plan.actions) (groups[a.action] ??= []).push(a.path);
  const labels = {
    update: 'will update', add: 'will add', restore: 'will restore (missing locally)', remove: 'will remove (no longer in the core)',
    pinned: 'pinned (skipped)', 'skip-rejected': 'rejected skill (skipped)',
    'local-edit': 'EDITED LOCALLY: decide discard or promote', conflict: 'EDITED LOCALLY AND CHANGED IN THE CORE: discard it (promote your change first if the core needs it)',
    'add-conflict': 'exists locally but is new in the core: discard it (promote your change first if the core needs it)', 'orphan-edited': 'removed from the core but edited locally (left as is)',
  };
  for (const [action, label] of Object.entries(labels)) if (groups[action]) lines.push(`${label}:`, ...groups[action].map((p) => `  ${p}`));
  const unchanged = (groups.unchanged ?? []).length;
  lines.push(`${unchanged} file(s) unchanged.`);
  return lines.join('\n');
}
