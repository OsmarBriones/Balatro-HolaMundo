import { join } from 'node:path';
import { parsePlan } from './check.mjs';
import { exists, git, isGitRepo, readJson } from './utilities.mjs';

/** The branches PAWS creates and may delete once the base branch holds everything they have. Never `blocked/*` or anyone else's. */
const PAWS_BRANCH = /^(phase\/f\d+-.+|phase\/records-.+|adopt\/paws)$/i;

const tryGit = (args, dir) => {
  try {
    return git(args, dir);
  } catch {
    return null;
  }
};

function baseBranch(dir) {
  const path = join(dir, '.paws/setup.json');
  return exists(path) ? readJson(path).repo?.baseBranch ?? 'main' : 'main';
}

/** True when the plan of the base branch lists the phase of this branch and it is not done. */
function phaseNotDone(name, phases) {
  const number = /^phase\/f(\d+)-/i.exec(name)?.[1];
  const phase = number ? phases.find((p) => p.id === `F${number}`) : null;
  return Boolean(phase) && phase.state !== 'done';
}

/** Branches checked out in this folder or in another worktree: they cannot be deleted. */
function inUse(dir) {
  const out = tryGit(['worktree', 'list', '--porcelain'], dir) ?? '';
  return new Set(out.split(String.fromCharCode(10)).filter((l) => l.startsWith('branch ')).map((l) => l.slice(7).replace('refs/heads/', '')));
}

/**
 * Every phase, records or adoption branch, local and remote, sorted into those the base branch holds completely (`integrated`)
 * and those it does not (`kept`, with the reason). A squash merge leaves the branch in `kept`: it cannot be told from unmerged work.
 */
export function branchReport(dir) {
  if (!isGitRepo(dir)) return { base: null, integrated: [], kept: [], fetched: 'none' };
  const base = baseBranch(dir);
  let fetched = 'none';
  if (tryGit(['remote'], dir)) fetched = tryGit(['fetch', '--quiet', '--prune'], dir) === null ? 'failed' : 'ok';
  const baseRef = [`origin/${base}`, base].find((ref) => tryGit(['rev-parse', '--verify', '--quiet', ref], dir) !== null);
  if (!baseRef) return { base, integrated: [], kept: [], fetched };
  const used = inUse(dir);
  let phases = [];
  try {
    phases = parsePlan(git(['show', `${baseRef}:PLAN.md`], dir)).phases;
  } catch {
    phases = [];
  }
  const integrated = [];
  const kept = [];
  const listing = tryGit(['for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes/origin'], dir) ?? '';
  for (const full of listing.split(String.fromCharCode(10)).filter(Boolean)) {
    const remote = full.startsWith('refs/remotes/origin/');
    const name = full.replace(/^refs\/(heads|remotes\/origin)\//, '');
    if (!PAWS_BRANCH.test(name)) continue;
    const entry = { name, where: remote ? 'remote' : 'local' };
    if (!remote && used.has(name)) kept.push({ ...entry, reason: 'it is checked out' });
    else if (tryGit(['merge-base', '--is-ancestor', full, baseRef], dir) === null) kept.push({ ...entry, reason: `${base} lacks some of its work` });
    // A phase branch pushed as a claim has no commit of its own yet and looks merged: it is integrated only once the phase is done.
    else if (phaseNotDone(name, phases)) kept.push({ ...entry, reason: `the phase is not done on ${base}` });
    else integrated.push({ ...entry, sha: remote ? tryGit(['rev-parse', full], dir) : null });
  }
  return { base, integrated, kept, fetched };
}

/**
 * Deletes the integrated branches, local and remote. Integration was proven against the base branch, so the local delete is forced:
 * `git branch -d` also compares with the upstream copy, which can be behind the base after a merge.
 */
export function pruneBranches(dir) {
  const report = branchReport(dir);
  const deleted = [];
  const failed = [];
  for (const entry of report.integrated) {
    // Without a fresh fetch the remote copy may be old: never delete it from a stale view, and refuse if its tip moved.
    if (entry.where === 'remote' && report.fetched === 'failed') {
      failed.push(entry);
      continue;
    }
    const args = entry.where === 'local' ? ['branch', '-D', entry.name] : ['push', '--quiet', `--force-with-lease=refs/heads/${entry.name}:${entry.sha}`, 'origin', '--delete', entry.name];
    if (tryGit(args, dir) === null) failed.push(entry);
    else deleted.push(entry);
  }
  return { ...report, deleted, failed };
}

export function formatBranches(report, pruned = false) {
  const lines = [];
  const show = (list, label) => list.forEach((b) => lines.push(`${label} ${b.name} (${b.where})${b.reason ? `: ${b.reason}` : ''}`));
  if (pruned) {
    show(report.deleted, 'deleted');
    show(report.failed, 'could not delete');
  } else {
    show(report.integrated, 'integrated, can be deleted');
  }
  show(report.kept, 'kept');
  if (report.fetched === 'failed') lines.push('Could not fetch: the lists come from the copies this computer already has.');
  if (!lines.length) lines.push('No phase, records or adoption branch is left behind.');
  return lines.join(String.fromCharCode(10));
}
