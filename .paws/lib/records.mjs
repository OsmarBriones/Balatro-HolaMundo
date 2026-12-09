import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { checkProject, parseItems } from './check.mjs';
import { pawsGitDir } from './integration-lock.mjs';
import { integrationSettings } from './extensions.mjs';
import { PawsError, exists, fail, git, isGitRepo, today } from './utilities.mjs';

/**
 * Writes to PENDING.md from outside a running phase (decision 018): the change is made in a temporary worktree and goes to the
 * base branch, or to a records branch when the base cannot take it. The files, branch and index of other work are not touched.
 */

const ITEM_RE = /^### (P-(\d+)) — (.+)$/;
const FIELD_LINE = /^[A-Za-z][A-Za-z-]*: /;
const ADD_FIELDS = ['unblock', 'verify', 'tried', 'analysis', 'domain'];
const LOCK_STALE_MS = 10 * 60 * 1000;
const LOCK_WAIT_MS = 2 * 60 * 1000;
/** Set by git for its hooks: inherited, they would point the temporary worktree at the index of the other work. */
const GIT_LOCATION = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_PREFIX', 'GIT_OBJECT_DIRECTORY', 'GIT_NAMESPACE'];

const tryGit = (args, cwd) => {
  try {
    return git(args, cwd);
  } catch {
    return null;
  }
};

const eolOf = (text) => (text.includes('\r\n') ? '\r\n' : '\n');

const oneLine = (value, what) => {
  if (typeof value !== 'string' || !value.trim()) fail(`${what} needs a text`);
  if (/[\r\n]/.test(value)) fail(`${what} must be a single line`);
  return value.trim();
};

/** The highest P number in any copy of PENDING.md of this clone: every branch, every remote branch and every worktree. */
function highestId(dir, texts) {
  const all = [...texts];
  if (isGitRepo(dir)) {
    const refs = (tryGit(['for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes'], dir) ?? '').split('\n').filter(Boolean);
    for (const ref of refs) all.push(tryGit(['show', `${ref}:./PENDING.md`], dir) ?? '');
    const prefix = tryGit(['rev-parse', '--show-prefix'], dir) ?? '';
    for (const folder of worktrees(dir).map((w) => w.path)) {
      const path = join(folder, prefix, 'PENDING.md');
      if (exists(path)) all.push(readFileSync(path, 'utf8'));
    }
  }
  let highest = 0;
  for (const text of all) {
    for (const line of text.split(/\r?\n/)) {
      const match = ITEM_RE.exec(line);
      if (match) highest = Math.max(highest, Number(match[2]));
    }
  }
  return highest;
}

/** Returns the new text of PENDING.md and the id the operation touched. */
function applyOperation(text, operation, dir) {
  const eol = eolOf(text);
  const lines = text.replace(/\r\n/g, '\n').replace(/\n*$/, '').split('\n');
  if (operation.action === 'add') {
    const id = `P-${String(highestId(dir, [text]) + 1).padStart(3, '0')}`;
    const item = operation.item;
    const block = [
      `### ${id} — ${item.title}`,
      `Type: ${item.type}`,
      'Status: open',
      `Origin: ${item.origin}`,
      `Priority: ${item.priority}`,
      `Added: ${today()}`,
      ...ADD_FIELDS.filter((key) => item[key]).map((key) => `${key[0].toUpperCase()}${key.slice(1)}: ${item[key]}`),
      ...(item.note ? [...(FIELD_LINE.test(item.note) ? [''] : []), ...item.note.split('\n')] : []),
    ];
    return { id, text: [...lines, '', ...block, ''].join(eol) };
  }
  const start = lines.findIndex((line) => ITEM_RE.exec(line)?.[1] === operation.id);
  if (start === -1) fail(`${operation.id} is not in this copy of PENDING.md (an item that only exists on a phase branch, or on a records branch that no longer merges, is changed there, with --here)`);
  const parsed = parseItems(lines.join('\n'), 'PENDING.md').items.find((i) => i.id === operation.id);
  if (parsed.fields.Status !== 'open') fail(`${operation.id} is not open (Status: ${parsed.fields.Status})`);
  let last = start;
  while (FIELD_LINE.test(lines[last + 1] ?? '')) last += 1;
  const status = lines.findIndex((line, i) => i > start && i <= last && line.startsWith('Status: '));
  if (operation.action === 'defer') {
    const reviewed = lines.findIndex((line, i) => i > start && i <= last && line.startsWith('Reviewed: '));
    if (reviewed !== -1) lines[reviewed] = `Reviewed: ${today()}`;
    else lines.splice(last + 1, 0, `Reviewed: ${today()}`);
    return { id: operation.id, text: [...lines, ''].join(eol) };
  }
  if (operation.action === 'promote') {
    lines[status] = 'Status: promoted';
    lines.splice(last + 1, 0, `Promoted-to: ${operation.task}`);
    return { id: operation.id, text: [...lines, ''].join(eol) };
  }
  lines[status] = 'Status: dropped';
  lines.splice(last + 1, 0, `Reason: ${operation.reason}`);
  return { id: operation.id, text: [...lines, ''].join(eol) };
}

/** The text of BLOCKS.md without the entry of `id`, or null when it has none. */
function withoutBlock(text, id) {
  const parts = text.split(/^(?=### )/m);
  const kept = parts.filter((part) => !new RegExp(`^Pending: ${id}\\s*$`, 'm').test(part) || !part.startsWith('### '));
  return kept.length === parts.length ? null : `${kept.join('').replace(/(\r?\n)+$/, '')}${eolOf(text)}`;
}

/**
 * Applies the operation to a checkout and refuses it when it would add errors to `paws check`.
 * Returns the id and the files it wrote.
 */
function writeChecked(folder, operation, dir) {
  const path = join(folder, 'PENDING.md');
  if (!exists(path)) fail(`PENDING.md not found in ${folder} (before PAWS is on the base branch, use --here)`);
  const before = new Map([['PENDING.md', readFileSync(path, 'utf8')]]);
  const had = new Set(checkProject(folder).errors.map(withoutLine));
  const result = applyOperation(before.get('PENDING.md'), operation, dir);
  const after = new Map([['PENDING.md', result.text]]);
  const blocksPath = join(folder, 'BLOCKS.md');
  if (['resolve', 'drop', 'promote'].includes(operation.action) && exists(blocksPath)) {
    const current = readFileSync(blocksPath, 'utf8');
    const next = withoutBlock(current, operation.id);
    if (next !== null) {
      before.set('BLOCKS.md', current);
      after.set('BLOCKS.md', next);
    }
  }
  for (const [file, content] of after) writeFileSync(join(folder, file), content);
  const added = checkProject(folder).errors.filter((e) => !had.has(withoutLine(e)));
  if (added.length) {
    for (const [file, content] of before) writeFileSync(join(folder, file), content);
    fail(`Not recorded, the project files would be invalid:\n- ${added.join('\n- ')}`);
  }
  return { id: result.id, files: [...after.keys()] };
}

const withoutLine = (error) => error.replace(/:\d+ /, ' ');

function worktrees(dir) {
  const out = [];
  for (const line of (tryGit(['worktree', 'list', '--porcelain'], dir) ?? '').split('\n')) {
    if (line.startsWith('worktree ')) out.push({ path: line.slice(9), branch: null });
    else if (line.startsWith('branch ') && out.length) out.at(-1).branch = line.slice(7).replace('refs/heads/', '');
  }
  return out;
}

/** One record at a time per clone, so two agents never take the same id. */
function withLock(dir, work) {
  const folder = pawsGitDir(dir);
  mkdirSync(folder, { recursive: true });
  const lock = join(folder, 'records.lock');
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      writeFileSync(lock, String(process.pid), { flag: 'wx' });
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      if (Date.now() - (statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? 0) > LOCK_STALE_MS) rmSync(lock, { force: true });
      else if (Date.now() > deadline) fail(`Another record is being written (${lock})`);
      else Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
    }
  }
  try {
    return work();
  } finally {
    rmSync(lock, { force: true });
  }
}

const isAncestor = (dir, ancestor, of) => tryGit(['merge-base', '--is-ancestor', ancestor, of], dir) !== null;
const refExists = (dir, ref) => tryGit(['rev-parse', '--verify', '--quiet', ref], dir) !== null;

/** The blocks of PENDING.md by item id: sub-headings stay inside their item. */
function blocksOf(text) {
  const parts = text.replace(/\r\n/g, '\n').split(/^(?=### P-\d+ — )/m);
  const preamble = parts[0]?.startsWith('### ') ? '' : parts.shift() ?? '';
  const items = new Map();
  const repeated = [];
  for (const part of parts) {
    const id = ITEM_RE.exec(part.split('\n')[0])[1];
    if (items.has(id)) repeated.push(id);
    items.set(id, part.replace(/\n*$/, ''));
  }
  return { preamble: preamble.replace(/\n*$/, ''), items, repeated };
}

/** What PENDING.md or BLOCKS.md of `ref` holds, by item id or by the item a block waits for. */
const itemsAt = (dir, ref) => blocksOf(tryGit(['show', `${ref}:./PENDING.md`], dir) ?? '').items;
const blockedAt = (dir, ref) => new Set((tryGit(['show', `${ref}:./BLOCKS.md`], dir) ?? '').match(/^Pending: P-\d+/gm) ?? []);
const titleOf = (block) => block?.split('\n')[0];
const statusOf = (block) => /^Status: (\w+)/m.exec(block ?? '')?.[1];

/**
 * The base has what the branch did: added items are there, closed items are no longer open and removed blocks are gone. The base may
 * have changed them again since, and after a squash merge the commits never match.
 */
function integratedIn(dir, ref, baseRef) {
  const from = tryGit(['merge-base', baseRef, ref], dir);
  if (from === null) return false;
  const [was, did, now] = [from, ref, baseRef].map((r) => itemsAt(dir, r));
  for (const [id, block] of did) {
    const before = was.get(id);
    if (before === block) continue;
    const base = now.get(id);
    if (titleOf(base) !== titleOf(block)) return false;
    // Added and closed on the branch, and only the addition reached the base.
    if (before === undefined && statusOf(block) !== 'open' && statusOf(base) === 'open') return false;
    if (statusOf(block) !== statusOf(before ?? block) && statusOf(base) === statusOf(before)) return false;
    if (before !== undefined && statusOf(block) === statusOf(before) && base === before) return false;
  }
  const [blockedBefore, blockedThere, blockedNow] = [from, ref, baseRef].map((r) => blockedAt(dir, r));
  if ([...blockedBefore].some((entry) => !blockedThere.has(entry) && blockedNow.has(entry))) return false;
  const others = git(['diff', '--name-only', '--relative', from, ref], dir).split('\n').filter((f) => f && !['PENDING.md', 'BLOCKS.md'].includes(f));
  return others.every((f) => tryGit(['show', `${ref}:./${f}`], dir) === tryGit(['show', `${baseRef}:./${f}`], dir));
}

/** Records branches that hold something the base does not have, oldest first: `{ name, refs }`. */
function waitingRecords(dir, baseRef) {
  const refs = (tryGit(['for-each-ref', '--format=%(refname)', 'refs/remotes/origin/phase', 'refs/heads/phase'], dir) ?? '').split('\n');
  const names = new Map();
  for (const ref of refs) {
    const name = /(phase\/records-[\w.-]+)$/.exec(ref)?.[1];
    if (!name || isAncestor(dir, ref, baseRef) || integratedIn(dir, ref, baseRef)) continue;
    names.set(name, [...(names.get(name) ?? []), ref]);
  }
  return [...names].sort().map(([name, found]) => ({ name, refs: found }));
}

/** The records branch that still waits to be integrated, or a new one for today. `merge` is what it has to catch up with. */
function recordsBranch(dir, baseRef, stale) {
  const pending = waitingRecords(dir, baseRef).filter((w) => !stale.includes(w.name)).at(-1);
  if (pending) return { name: pending.name, start: pending.refs[0], merge: [...pending.refs.slice(1), baseRef] };
  let name = `phase/records-${today()}`;
  for (let n = 2; refExists(dir, `refs/heads/${name}`) || refExists(dir, `refs/remotes/origin/${name}`); n += 1) name = `phase/records-${today()}-${n}`;
  return { name, start: baseRef, merge: [] };
}

/** A branch being rebased or bisected shows as detached, and moving it would break that work. */
function inUse(dir, branch) {
  for (const { path } of worktrees(dir)) {
    for (const file of ['rebase-merge/head-name', 'rebase-apply/head-name', 'BISECT_START']) {
      const found = tryGit(['rev-parse', '--git-path', file], path);
      if (!found || !exists(resolve(path, found))) continue;
      if (readFileSync(resolve(path, found), 'utf8').trim().replace('refs/heads/', '') === branch) return true;
    }
  }
  return false;
}

class StaleBranch extends PawsError {}

/** Moves a local branch to `commit` only when nobody is working on it. Returns false when it was left where it was. */
function advance(dir, branch, commit) {
  const ref = `refs/heads/${branch}`;
  const old = tryGit(['rev-parse', '--verify', '--quiet', ref], dir);
  if ((old && !isAncestor(dir, old, commit)) || inUse(dir, branch)) return false;
  const holder = worktrees(dir).find((w) => w.branch === branch);
  if (!holder) return tryGit(['update-ref', ref, commit, old ?? ''], dir) !== null;
  if (tryGit(['status', '--porcelain', '--untracked-files=no'], holder.path) !== '') return false;
  return tryGit(['merge', '--ff-only', '--quiet', commit], holder.path) !== null;
}

/** A relative hooks folder is untracked in most projects and would be skipped in the temporary worktree. */
function hooksOf(dir) {
  const configured = tryGit(['config', 'core.hooksPath'], dir);
  if (!configured || isAbsolute(configured) || configured.startsWith('~')) return [];
  return ['-c', `core.hooksPath=${join(git(['rev-parse', '--show-toplevel'], dir), configured)}`];
}

/** Pushes without force. `bypassed`: the host let it through by skipping one of its rules. */
function push(dir, commit, branch) {
  const run = spawnSync('git', [...hooksOf(dir), 'push', 'origin', `${commit}:refs/heads/${branch}`], { cwd: dir, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { ok: run.status === 0, error: (run.stderr ?? '').trim(), bypassed: run.status === 0 && /^remote:.*bypass(ed)? .*(rule|protect)/im.test(run.stderr ?? '') };
}

function commitOn(dir, start, operation, message, merge = []) {
  const holder = mkdtempSync(join(tmpdir(), 'paws-record-'));
  const folder = join(holder, 'tree');
  try {
    git(['worktree', 'add', '--detach', '--quiet', folder, start], dir);
    const project = join(folder, git(['rev-parse', '--show-prefix'], dir));
    for (const other of merge) {
      if (tryGit([...hooksOf(dir), 'merge', '--quiet', '--no-edit', '--ff', other], project) !== null) continue;
      try {
        if (git(['diff', '--name-only', '--diff-filter=U', '--relative'], project) !== 'PENDING.md') fail('other files conflict');
        mergePending({ dir: project });
        git(['add', '--', 'PENDING.md'], project);
        git([...hooksOf(dir), 'commit', '--quiet', '--no-edit'], project);
      } catch (error) {
        throw new StaleBranch(error.message);
      }
    }
    const { id, files } = writeChecked(project, operation, dir);
    git(['add', '--', ...files], project);
    git([...hooksOf(dir), 'commit', '--quiet', '-m', message(id)], project);
    return { id, files, commit: git(['rev-parse', 'HEAD'], project) };
  } finally {
    tryGit(['worktree', 'remove', '--force', folder], dir);
    rmSync(holder, { recursive: true, force: true });
  }
}

function record(dir, operation) {
  const setupAt = (ref) => {
    const text = tryGit(['show', `${ref}:./.paws/setup.json`], dir);
    return text ? JSON.parse(text) : {};
  };
  const local = exists(join(dir, '.paws/setup.json')) ? JSON.parse(readFileSync(join(dir, '.paws/setup.json'), 'utf8')) : {};
  const base = local.repo?.baseBranch ?? 'main';
  const remote = tryGit(['remote', 'get-url', 'origin'], dir) !== null;
  const fetch = () => remote && tryGit(['fetch', '--quiet', '--prune', 'origin'], dir) !== null;
  const offline = remote && !fetch();
  const baseRef = () => (refExists(dir, `refs/remotes/origin/${base}`) ? `refs/remotes/origin/${base}` : `refs/heads/${base}`);
  if (!refExists(dir, baseRef())) fail(`The base branch ${base} does not exist`);

  const integration = integrationSettings(setupAt(baseRef()));
  const message = (id) => `docs(pending): ${operation.action} ${id}`;
  let refused = null;

  // An item that only waits on a records branch is changed there, not on the base.
  const onRecords = operation.id && !itemsAt(dir, baseRef()).has(operation.id) && waitingRecords(dir, baseRef()).some((w) => w.refs.some((ref) => itemsAt(dir, ref).has(operation.id)));
  if (onRecords) refused = `${operation.id} is not on the base yet`;

  if (!onRecords && integration.mode === 'auto' && !integration.ciRequired) {
    // Without a remote the local base is the base; with one, unpushed commits of the local base are never pushed along.
    const ahead = () => remote && refExists(dir, `refs/heads/${base}`) && !isAncestor(dir, `refs/heads/${base}`, baseRef());
    for (let attempt = 0; attempt < 3 && !offline && !ahead(); attempt += 1) {
      const from = git(['rev-parse', baseRef()], dir);
      const { id, commit, files } = commitOn(dir, from, operation, message);
      const done = { id, where: base, integrated: true, unblocked: files.includes('BLOCKS.md'), waiting: waitingRecords(dir, commit).map((w) => w.name) };
      if (!remote) {
        if (advance(dir, base, commit)) return { ...done, pushed: false };
        refused = `${base} is in use (uncommitted work or a rebase)`;
        break;
      }
      const sent = push(dir, commit, base);
      if (sent.ok) {
        advance(dir, base, commit);
        return { ...done, pushed: true, bypassed: sent.bypassed };
      }
      // A race moves the base: write it again on top. If it did not move, the host refuses it and that is never bypassed.
      fetch();
      if (git(['rev-parse', baseRef()], dir) === from) {
        refused = sent.error;
        break;
      }
    }
    if (offline) refused = 'the remote cannot be reached';
    else if (ahead()) refused = `the local ${base} has commits the remote does not have`;
    refused ??= `${base} kept moving`;
  }

  const stale = [];
  for (let attempt = 0; ; attempt += 1) {
    const branch = recordsBranch(dir, baseRef(), stale);
    let written;
    try {
      written = commitOn(dir, branch.start, operation, message, branch.merge);
    } catch (error) {
      if (!(error instanceof StaleBranch)) throw error;
      stale.push(branch.name);
      attempt -= 1;
      continue;
    }
    const { id, commit, files } = written;
    const result = { id, where: branch.name, integrated: false, base, integration, refused, stale, unblocked: files.includes('BLOCKS.md') };
    if (remote && !offline) {
      if (push(dir, commit, branch.name).ok) {
        advance(dir, branch.name, commit);
        return { ...result, pushed: true };
      }
      // Someone else pushed the records branch: fetch and write it again.
      if (attempt < 2 && fetch()) continue;
    }
    if (!advance(dir, branch.name, commit)) fail(`Not recorded: the push failed and the local ${branch.name} is in use (record it there with --here)`);
    return { ...result, pushed: false };
  }
}

const KNOWN = { add: ['title', 'type', 'priority', 'origin', 'note', ...ADD_FIELDS], drop: ['id', 'reason'], resolve: ['id', 'reason'], promote: ['id', 'task'], defer: ['id'] };

function operationOf({ action, ...request }) {
  if (!KNOWN[action]) fail('pending needs a subcommand: add, resolve, drop, promote, defer or merge');
  const unknown = Object.keys(request).filter((key) => request[key] !== undefined && !KNOWN[action].includes(key));
  if (unknown.length) fail(`pending ${action} does not take --${unknown.join(', --')}`);
  const { title, type = 'idea', priority = 'later', origin = 'none', note, id, reason, task, ...rest } = request;
  if (action === 'add') {
    const item = { title: oneLine(title, 'A title (--title)'), type: oneLine(type, '--type'), priority: oneLine(priority, '--priority'), origin: oneLine(origin, '--origin') };
    for (const key of ADD_FIELDS) if (rest[key] !== undefined) item[key] = oneLine(rest[key], `--${key}`);
    if (note !== undefined) {
      if (typeof note !== 'string') fail('--note needs a text');
      item.note = note.replace(/\r\n/g, '\n').trim();
      if (/^#/m.test(item.note)) fail('A note line cannot start with #');
    }
    return { action, item };
  }
  if (action === 'promote') return { action, id: oneLine(id, '--id'), task: oneLine(task, '--task') };
  if (action === 'defer') return { action, id: oneLine(id, '--id') };
  const text = oneLine(reason, '--reason');
  return { action, id: oneLine(id, '--id'), reason: action === 'resolve' ? `resolved ${today()}, ${text}` : text };
}

/** `here`: only write the file of this checkout; the running flow commits it with its own work. */
export function recordPending({ dir, here = false, ...request }) {
  dir = resolve(dir);
  const operation = operationOf(request);
  if (here) {
    const run = () => {
      const { id, files } = writeChecked(dir, operation, dir);
      return { id, where: 'this checkout', here: true, unblocked: files.includes('BLOCKS.md') };
    };
    return isGitRepo(dir) ? withLock(dir, run) : run();
  }
  if (!isGitRepo(dir)) throw new PawsError('This folder is not a git repository: use --here');
  const inherited = GIT_LOCATION.filter((key) => process.env[key] !== undefined).map((key) => [key, process.env[key]]);
  for (const [key] of inherited) delete process.env[key];
  try {
    return withLock(dir, () => record(dir, operation));
  } finally {
    for (const [key, value] of inherited) process.env[key] = value;
  }
}

/**
 * Solves a merge conflict of PENDING.md item by item: items added on either side are all kept and a change made on one side wins.
 * Joining the conflict markers by hand mixes the lines two items share. The caller still reviews and commits.
 */
export function mergePending({ dir }) {
  dir = resolve(dir);
  const stage = (n) => tryGit(['show', `:${n}:./PENDING.md`], dir);
  const [base, ours, theirs] = [stage(1) ?? '', stage(2), stage(3)];
  if (ours === null || theirs === null) fail('PENDING.md has no merge conflict to solve');
  const [was, mine, other] = [base, ours, theirs].map(blocksOf);
  const repeated = [...mine.repeated, ...other.repeated];
  if (repeated.length) fail(`One side has ${repeated.join(', ')} twice: give one of them the next free id first`);
  const clashes = [];
  const pick = (name, before, a, b) => {
    if (a === b || b === before) return a;
    if (a === before || a === undefined) return b;
    clashes.push(name);
    return a;
  };
  const preamble = pick('the text above the items', was.preamble, mine.preamble, other.preamble);
  const merged = new Map(mine.items);
  for (const [id, block] of other.items) merged.set(id, pick(id, was.items.get(id), mine.items.get(id), block));
  if (clashes.length) fail(`Both sides changed ${clashes.join(', ')} differently: solve those by hand (a new item with the same id on both sides gets the next free one)`);
  const path = join(dir, 'PENDING.md');
  const eol = eolOf(readFileSync(path, 'utf8'));
  writeFileSync(path, `${[preamble, ...merged.values()].filter(Boolean).join('\n\n')}\n`.replace(/\n/g, eol));
  return { items: merged.size };
}

export function formatRecord(r) {
  const extra = [
    ...(r.unblocked ? [`The block of ${r.id} was removed${r.integrated || r.here ? '' : ' on that branch'}: see paws blocks for what can start.`] : []),
    ...(r.stale?.length ? [`Left alone because they could not be brought up to date: ${r.stale.join(', ')}. Look at them, integrate what is still needed and only then delete them.`] : []),
  ];
  return [describe(r), ...extra].join('\n');
}

function describe(r) {
  if (r.here) return `${r.id} written to PENDING.md of this checkout. Commit it with the work it belongs to.`;
  if (r.integrated) {
    const done = `${r.id} recorded on ${r.where}${r.pushed ? ' and pushed' : ' (no remote)'}.`;
    const notes = [done];
    if (r.bypassed) notes.push('The host let this push skip one of its rules: tell the person and record how the base is protected (setup --change integration or ciRequired).');
    if (r.waiting.length) notes.push(`Still waiting to be integrated: ${r.waiting.join(', ')}.`);
    return notes.join('\n');
  }
  const lines = [`${r.id} recorded on the branch ${r.where}${r.pushed ? ' and pushed' : ', not pushed'}.`];
  if (r.refused) lines.push(`The base branch did not take it: ${r.refused}.`);
  const next = r.integration.mode === 'pull-request' ? `open or update the pull request of ${r.where} into ${r.base}; never merge it yourself`
    : r.integration.mode === 'ask' ? `ask the person, then integrate ${r.where} into ${r.base}`
      : `integrate ${r.where} into ${r.base} as paws-close-phase says for a records branch (Integration modes)`;
  lines.push(`Next: ${r.pushed ? '' : 'push the branch when the remote allows it, then '}${next}.`);
  return lines.join('\n');
}
