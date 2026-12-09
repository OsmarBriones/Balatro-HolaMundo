import { spawnSync } from 'node:child_process';
import { mkdirSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { parsePlan } from './check.mjs';
import { exists, fail, git, readJson, readText } from './utilities.mjs';

/**
 * Agents working at once do not declare anything (decision 025, tried in decision 032): each phase works on its own branch and, when
 * another phase is active in the folder, in its own worktree. The facts come from git: which files the other phases really changed.
 * The overlap report informs and never refuses; two agents that start at once may still edit the same file and meet at integration.
 */

const tryGit = (args, cwd) => {
  try {
    return git(args, cwd);
  } catch {
    return null;
  }
};

const baseOf = (dir) => (exists(join(dir, '.paws/setup.json')) ? readJson(join(dir, '.paws/setup.json')).repo?.baseBranch ?? 'main' : 'main');

/** `git worktree list`: `{ path, branch }` of every worktree of this clone, the main one first. */
export function worktrees(dir) {
  const out = [];
  for (const line of (tryGit(['worktree', 'list', '--porcelain'], dir) ?? '').split('\n')) {
    if (line.startsWith('worktree ')) out.push({ path: line.slice(9), branch: null });
    else if (line.startsWith('branch ') && out.length) out.at(-1).branch = line.slice(7).replace('refs/heads/', '');
  }
  return out;
}

const isPhaseBranch = (name) => /^phase\/(?!records-)/.test(name ?? '');

/** The branch that is checked out in `dir`, or null. */
const currentBranch = (dir) => tryGit(['symbolic-ref', '--short', '-q', 'HEAD'], dir);

/** Files a branch changed against the base, plus what its worktree holds uncommitted when it is checked out somewhere. */
function changedBy(dir, base, branch, checkout) {
  const ref = tryGit(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], dir) ? branch : `origin/${branch}`;
  // A file whose content the base already has (a squash merge, a rebase) is no longer a change the branch waits to bring.
  const differing = new Set(gitNames(['diff', '--name-only', '-z', base, ref], dir));
  const committed = gitNames(['diff', '--name-only', '-z', `${base}...${ref}`], dir).filter((f) => differing.has(f));
  return [...new Set([...committed, ...(checkout ? uncommittedIn(checkout) : [])])];
}

/** Raw git output split on NUL: names are never quoted or trimmed (`-z`). */
function gitNames(args, cwd) {
  const run = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return run.status === 0 ? run.stdout.split(String.fromCharCode(0)).filter(Boolean) : [];
}

/** Uncommitted files of a checkout: `XY path` records, a rename carrying its old name as the next record. */
function uncommittedIn(checkout) {
  const out = [];
  const records = gitNames(['status', '--porcelain', '-z', '--untracked-files=all'], checkout);
  for (let i = 0; i < records.length; i += 1) {
    out.push(records[i].slice(3));
    if (/^[RC]/.test(records[i])) i += 1;
  }
  return out;
}

/** Other phase branches that hold work the base does not: `{ branch, files, where }`, where is the worktree path or null. */
export function otherPhases(dir, mine) {
  dir = resolve(dir);
  const base = baseOf(dir);
  const baseRef = tryGit(['rev-parse', '--verify', '--quiet', `origin/${base}`], dir) ? `origin/${base}` : base;
  const checked = new Map(worktrees(dir).filter((w) => w.branch).map((w) => [w.branch, w.path]));
  const names = new Set([...checked.keys()]);
  for (const ref of (tryGit(['for-each-ref', '--format=%(refname:short)', 'refs/heads/phase', 'refs/remotes/origin/phase'], dir) ?? '').split('\n')) {
    if (ref) names.add(ref.replace(/^origin\//, ''));
  }
  const found = [];
  for (const branch of names) {
    if (branch === mine || !isPhaseBranch(branch)) continue;
    const files = changedBy(dir, baseRef, branch, checked.get(branch));
    if (files.length) found.push({ branch, files, where: checked.get(branch) ?? null });
  }
  return found;
}

/** Which files of this branch other phases also changed. `files` replaces the changes of the branch (for before the work starts). */
export function overlapReport({ dir, files }) {
  dir = resolve(dir);
  const base = baseOf(dir);
  const mine = currentBranch(dir);
  const baseRef = tryGit(['rev-parse', '--verify', '--quiet', `origin/${base}`], dir) ? `origin/${base}` : base;
  const own = files ?? (mine ? changedBy(dir, baseRef, mine, dir) : []);
  const warnings = [];
  const others = otherPhases(dir, mine);
  for (const other of others) {
    const shared = own.filter((f) => other.files.includes(f));
    if (shared.length) warnings.push({ branch: other.branch, files: shared, where: other.where });
  }
  return { branch: mine, changed: own.length, others: others.length, warnings };
}

export function formatOverlap(r) {
  if (!r.warnings.length) return `No overlap: ${r.changed} file(s) changed here, ${r.others} other phase branch(es) with work.`;
  return [
    'Overlap with work of other phases (this informs; it does not stop you):',
    ...r.warnings.map((w) => `  ${w.branch}${w.where ? ` (in ${w.where})` : ''}: ${w.files.join(', ')}`),
    'Say so to the person, finish and integrate the other phase first when you can, or expect a conflict to solve at integration.',
  ].join(String.fromCharCode(10));
}

/** Whether another phase is active in this folder: another phase branch is checked out in a worktree, or the plan has another active phase. */
export function worktreeNeeded({ dir, phase }) {
  dir = resolve(dir);
  const mine = currentBranch(dir);
  const checkedOut = worktrees(dir).filter((w) => isPhaseBranch(w.branch)).map((w) => w.branch);
  const plan = exists(join(dir, 'PLAN.md')) ? parsePlan(readText(join(dir, 'PLAN.md'))).phases : [];
  // The phase id is the first word after `phase/` (`phase/F3-lobby`): another phase is any branch or plan entry that is not it.
  const idOf = (branch) => /^phase\/(F\d+)/i.exec(branch)?.[1]?.toUpperCase() ?? branch;
  const mineId = phase ?? (mine && isPhaseBranch(mine) ? idOf(mine) : null);
  const branches = checkedOut.filter((b) => idOf(b) !== mineId);
  const others = [...new Set([...branches.map(idOf), ...plan.filter((p) => p.state === 'active' && p.id !== mineId).map((p) => p.id)])];
  return { needed: others.length > 0, others, branch: mine };
}

/** The real path of a place that may not exist yet (short Windows names and links resolved on the part that does). */
function realPath(path) {
  let head = resolve(path);
  const rest = [];
  while (!exists(head) && dirname(head) !== head) {
    rest.unshift(basename(head));
    head = dirname(head);
  }
  return join(realpathSync.native(head), ...rest);
}

/** Creates a worktree on a branch (new from the base, or the pushed one), next to the project folder, never inside it. */
export function addWorktree({ dir, branch, path }) {
  dir = resolve(dir);
  if (!/^phase\/[A-Za-z0-9][\w-]*(\.[\w-]+)*$/.test(branch ?? '')) fail('--branch needs a phase branch name such as phase/F3-lobby');
  const top = worktrees(dir)[0]?.path ?? git(['rev-parse', '--show-toplevel'], dir);
  const target = resolve(path ?? join(dirname(top), `${basename(top)}.worktrees`, branch.slice('phase/'.length)));
  const rel = relative(realPath(top), realPath(target));
  if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) fail(`${target} is inside the project folder: choose a place next to it`);
  if (exists(target)) fail(`${target} already exists`);
  const base = baseOf(dir);
  const baseRef = tryGit(['rev-parse', '--verify', '--quiet', `origin/${base}`], dir) ? `origin/${base}` : base;
  const local = tryGit(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], dir);
  const remote = tryGit(['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${branch}`], dir);
  mkdirSync(dirname(target), { recursive: true });
  git(local ? ['worktree', 'add', target, branch] : ['worktree', 'add', '-b', branch, target, remote ? `origin/${branch}` : baseRef], dir);
  return { path: target, branch };
}
