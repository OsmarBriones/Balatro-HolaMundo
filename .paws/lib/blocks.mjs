import { join } from 'node:path';
import { checkPlan, parseItems, parsePlan } from './check.mjs';
import { exists, git, isGitRepo, readJson, readText } from './utilities.mjs';

export const BLOCKS_FILE = 'BLOCKS.md';
const BLOCK_RE = /^### (B-\d+) — (.+)$/;
const BLOCKING_TYPES = ['human', 'blocked'];
const FIELD_LINE_RE = /^\s*(?:[-*]\s*)?(Pending|Blocks|Since)\s*:/i;

export const splitList = (value) => (value ?? '').split(',').map((s) => s.trim()).filter(Boolean);

/** The phases a phase depends on; `After: none` means that it depends on none. */
export const dependenciesOf = (phase) => splitList(phase.meta.After).filter((id) => id !== 'none');

/** The current blocks of a project (docs/FORMATS.md section 19). A project without the file has none. */
export function readBlocks(dir) {
  const path = join(dir, BLOCKS_FILE);
  if (!exists(path)) return { items: [], errors: [] };
  return parseBlocks(readText(path));
}

/**
 * Parses the entries strictly: a line this file cannot place is an error, because a block that is silently
 * ignored lets a blocked phase start.
 */
export function parseBlocks(text) {
  const { items, errors } = parseItems(text, BLOCKS_FILE, BLOCK_RE);
  let seen = null;
  let inFields = false;
  text.split('\n').forEach((line, index) => {
    const at = `${BLOCKS_FILE}:${index + 1}`;
    if (BLOCK_RE.test(line)) {
      seen = new Set();
      inFields = true;
      return;
    }
    // `### ` headers that do not match are already reported by parseItems.
    if (/^\s*##/.test(line) && !line.startsWith('### ')) errors.push(`${at} malformed item header: ${line}`);
    const field = /^([A-Za-z][A-Za-z-]*): /.exec(line);
    if (inFields && field) {
      if (seen.has(field[1])) errors.push(`${at} repeats ${field[1]}: write one line per field, with a comma-separated list`);
      seen.add(field[1]);
      return;
    }
    // A value wrapped onto the next line would lose its second half.
    if (inFields && seen.size && line.trim() && !FIELD_LINE_RE.test(line)) errors.push(`${at} continues a field, it would be ignored: write the value on one line, or leave a blank line before notes`);
    inFields = false;
    if (FIELD_LINE_RE.test(line)) errors.push(`${at} field outside an entry, it would be ignored: ${line}`);
  });
  return { items, errors };
}

/**
 * Why each phase cannot start: `direct` lists the blocks that name it, `through` the phases it depends on that are blocked.
 * Only phases that are not done are blocked, and a done phase passes nothing on.
 */
export function blockedPhases(plan, blocks) {
  const byId = new Map(plan.phases.map((p) => [p.id, p]));
  const found = new Map();
  const visit = (id) => {
    const phase = byId.get(id);
    if (!phase || phase.state === 'done') return null;
    if (found.has(id)) return found.get(id);
    // Marked before descending, so a dependency cycle (reported by checkBlocks) ends here.
    found.set(id, null);
    const direct = blocks.filter((b) => splitList(b.fields.Blocks).includes(id));
    const through = dependenciesOf(phase).filter((dep) => visit(dep));
    const entry = direct.length || through.length ? { direct, through } : null;
    found.set(id, entry);
    return entry;
  };
  const result = new Map();
  for (const phase of plan.phases) {
    const entry = visit(phase.id);
    if (entry) result.set(phase.id, entry);
  }
  return result;
}

function findCycle(plan) {
  const byId = new Map(plan.phases.map((p) => [p.id, p]));
  const done = new Set();
  const stack = [];
  const visit = (id) => {
    if (done.has(id) || !byId.has(id)) return null;
    if (stack.includes(id)) return [...stack.slice(stack.indexOf(id)), id];
    stack.push(id);
    for (const dep of dependenciesOf(byId.get(id))) {
      const cycle = visit(dep);
      if (cycle) return cycle;
    }
    stack.pop();
    done.add(id);
    return null;
  };
  for (const phase of plan.phases) {
    const cycle = visit(phase.id);
    if (cycle) return cycle;
  }
  return null;
}

/** Validates the dependencies of the plan and the blocks file. */
export function checkBlocks(plan, pending, blocks, errors) {
  const byId = new Map(plan.phases.map((p) => [p.id, p]));
  const pendingById = new Map(pending.map((p) => [p.id, p]));

  for (const phase of plan.phases.filter((p) => p.state !== 'done')) {
    const where = `PLAN.md:${phase.line} ${phase.id}`;
    const after = splitList(phase.meta.After);
    if (!after.length) errors.push(`${where} lacks After: list the phases it depends on (the earlier one when in doubt), or write After: none; paws-update step 5 converts an older plan`);
    if (after.includes('none') && after.length > 1) errors.push(`${where} After cannot mix none with phases`);
    if (phase.meta.Needs !== undefined) {
      errors.push(`${where} Needs is no longer used: add this phase to the block of each item that is still open (a human or blocked item) in ${BLOCKS_FILE}, then remove the line; paws-update step 5 converts an older plan`);
    }
  }
  const cycle = findCycle(plan);
  if (cycle) errors.push(`PLAN.md: After dependencies form a cycle: ${cycle.join(' -> ')}`);

  const ids = new Set();
  const items = new Set();
  for (const block of blocks) {
    const where = `${BLOCKS_FILE}:${block.line} ${block.id}`;
    const f = block.fields;
    if (ids.has(block.id)) errors.push(`${where} duplicate id`);
    ids.add(block.id);
    for (const key of ['Pending', 'Blocks', 'Since']) if (!f[key]) errors.push(`${where} lacks ${key}`);
    if (f.Since && !/^\d{4}-\d{2}-\d{2}$/.test(f.Since)) errors.push(`${where} Since must be YYYY-MM-DD`);
    if (f.Pending) {
      const item = pendingById.get(f.Pending);
      if (items.has(f.Pending)) errors.push(`${where} ${f.Pending} already has a block: keep one entry per pending item`);
      items.add(f.Pending);
      if (!item) errors.push(`${where} Pending references unknown item ${f.Pending}`);
      else if (item.fields.Status !== 'open') errors.push(`${where} ${f.Pending} is ${item.fields.Status}: remove the entry, its block is resolved`);
      else if (!BLOCKING_TYPES.includes(item.fields.Type)) errors.push(`${where} ${f.Pending} must be a ${BLOCKING_TYPES.join(' or ')} item to block a phase`);
    }
    if (f.Blocks && !splitList(f.Blocks).length) errors.push(`${where} Blocks lists no phase`);
    if (f.Blocks?.trim().endsWith(',')) errors.push(`${where} Blocks ends with a comma: write every phase on that line`);
    for (const id of splitList(f.Blocks)) {
      const phase = byId.get(id);
      if (!phase) errors.push(`${where} Blocks references unknown phase ${id}`);
      else if (phase.state === 'done') errors.push(`${where} Blocks lists ${id}, which is done: only phases that are not done can be blocked`);
    }
  }

  for (const [id, entry] of blockedPhases(plan, blocks)) {
    const phase = byId.get(id);
    if (phase.state === 'active') errors.push(`PLAN.md:${phase.line} ${id} is active but blocked (${describe(entry)})`);
  }
}

const describe = ({ direct, through }) =>
  [...direct.map((b) => `by ${b.fields.Pending}, ${b.id}${b.source ? ` (on ${b.source})` : ''}`), ...through.map((id) => `through ${id}`)].join('; ');

function isAncestor(dir, older, newer) {
  try {
    git(['merge-base', '--is-ancestor', older, newer], dir);
    return true;
  } catch {
    return false;
  }
}

/**
 * Phases marked `done` on their own branch and not on the base branch: closed and waiting to be integrated
 * (a yes in `ask` mode, or the merge of a pull request). Read from git, so every session sees them.
 */
export function waitingPhases(dir) {
  const show = (ref) => {
    try {
      return parsePlan(git(['show', `${ref}:PLAN.md`], dir)).phases;
    } catch {
      return null;
    }
  };
  let refs;
  try {
    refs = git(['for-each-ref', '--format=%(refname:short)', 'refs/heads/phase', 'refs/remotes/origin/phase'], dir).split('\n').filter(Boolean);
  } catch {
    return [];
  }
  const setupPath = join(dir, '.paws/setup.json');
  const base = exists(setupPath) ? readJson(setupPath).repo?.baseBranch ?? 'main' : 'main';
  const integrated = show(`origin/${base}`) ?? show(base);
  if (!integrated) return [];
  const done = (phases, id) => phases?.some((p) => p.id === id && p.state === 'done');
  // A branch that exists locally and on the remote counts once: the copy that is ahead (a reopened phase must not look closed).
  const copies = new Map();
  for (const ref of refs) {
    const name = ref.replace(/^origin\//, '');
    const other = copies.get(name);
    if (!other || isAncestor(dir, other, ref)) copies.set(name, ref);
  }
  const waiting = new Map();
  for (const ref of copies.values()) {
    const number = /phase\/f(\d+)-/i.exec(ref)?.[1];
    if (!number) continue;
    const id = `F${number}`;
    if (!waiting.has(id) && !done(integrated, id) && done(show(ref), id)) waiting.set(id, ref);
  }
  return [...waiting].map(([id, branch]) => ({ id, branch }));
}

const NEWLINE = '\n';

const baseOf = (dir) => {
  const setupPath = join(dir, '.paws/setup.json');
  return exists(setupPath) ? readJson(setupPath).repo?.baseBranch ?? 'main' : 'main';
};

/** The copy of each phase branch that is ahead (local or remote), without the ones the base branch already holds. */
function unmergedPhaseRefs(dir, baseRef) {
  let refs;
  try {
    refs = git(['for-each-ref', '--format=%(refname:short)', 'refs/heads/phase', 'refs/remotes/origin/phase'], dir).split(NEWLINE).filter(Boolean);
  } catch {
    return [];
  }
  // Per branch name, the copies that are not behind another one (two diverged copies are both read).
  const copies = new Map();
  for (const ref of refs) {
    const name = ref.replace(/^origin\//, '');
    const held = (copies.get(name) ?? []).filter((other) => !isAncestor(dir, other, ref));
    if (!(copies.get(name) ?? []).some((other) => isAncestor(dir, ref, other))) held.push(ref);
    copies.set(name, held);
  }
  return [...copies.values()].flat().filter((ref) => !isAncestor(dir, ref, baseRef));
}

/** Fetches the branches before reading them: 'ok', 'failed', or 'none' when there is no remote. */
function fetchBranches(dir) {
  try {
    if (!git(['remote'], dir)) return 'none';
    git(['fetch', '--quiet', '--prune'], dir);
    return 'ok';
  } catch {
    return 'failed';
  }
}

/**
 * The blocks written on the base branch and on every unmerged phase branch that this checkout does not have yet.
 * An entry whose pending item is no longer open on the base branch is resolved and ignored (a stale copy).
 */
export function otherBranchBlocks(dir, own) {
  const base = baseOf(dir);
  const baseRef = [`origin/${base}`, base].find((ref) => {
    try {
      git(['rev-parse', '--verify', '--quiet', ref], dir);
      return true;
    } catch {
      return false;
    }
  });
  if (!baseRef) return [];
  const read = (ref, file) => {
    try {
      return git(['show', `${ref}:${file}`], dir);
    } catch {
      return null;
    }
  };
  const basePending = read(baseRef, 'PENDING.md');
  const resolved = new Set(basePending ? parseItems(basePending, 'PENDING.md').items.filter((i) => i.fields.Status !== 'open').map((i) => i.id) : []);
  const key = (b) => `${b.fields.Pending}|${b.fields.Blocks}`;
  const seen = new Set(own.map(key));
  const extra = [];
  // The checked-out branch is read from the working tree (`own`), which may hold changes not committed yet.
  const current = (() => {
    try {
      return git(['rev-parse', '--abbrev-ref', 'HEAD'], dir);
    } catch {
      return null;
    }
  })();
  for (const ref of [baseRef, ...unmergedPhaseRefs(dir, baseRef)]) {
    if (ref.replace(/^origin\//, '') === current) continue;
    const text = read(ref, BLOCKS_FILE);
    if (!text) continue;
    for (const block of parseBlocks(text).items) {
      if (!block.fields.Pending || !block.fields.Blocks || resolved.has(block.fields.Pending) || seen.has(key(block))) continue;
      seen.add(key(block));
      extra.push({ ...block, source: ref });
    }
  }
  return extra;
}

/** What `paws blocks` reports: the blocked phases and the ones that can start. */
export function blocksReport(dir) {
  const planPath = join(dir, 'PLAN.md');
  if (!exists(planPath)) return { errors: [`PLAN.md not found in ${dir}`], blocked: [], ready: [] };
  const plan = parsePlan(readText(planPath));
  const pending = exists(join(dir, 'PENDING.md')) ? parseItems(readText(join(dir, 'PENDING.md')), 'PENDING.md') : { items: [], errors: [] };
  const blocks = readBlocks(dir);
  const errors = [...plan.errors, ...blocks.errors];
  checkPlan(plan, errors);
  checkBlocks(plan, pending.items, blocks.items, errors);
  const fetch = isGitRepo(dir) ? fetchBranches(dir) : 'none';
  const others = isGitRepo(dir) ? otherBranchBlocks(dir, blocks.items) : [];
  const blocked = blockedPhases(plan, [...blocks.items, ...others]);
  const waiting = waitingPhases(dir);
  const unintegrated = new Set(waiting.map((w) => w.id));
  // A phase that is not integrated is neither done for the others nor free to start again.
  const done = new Set(plan.phases.filter((p) => p.state === 'done' && !unintegrated.has(p.id)).map((p) => p.id));
  const ready = plan.phases.filter((p) => p.state === 'planned' && !unintegrated.has(p.id) && !blocked.has(p.id) && dependenciesOf(p).every((id) => done.has(id)));
  return {
    errors,
    blocked: [...blocked].map(([id, entry]) => ({ id, why: describe(entry) })),
    ready: ready.map((p) => p.id),
    waiting,
    fetch,
  };
}

export function formatBlocks({ errors, blocked, ready, waiting = [], fetch = 'none' }) {
  const none = errors.length ? [] : ['No phase is blocked.'];
  const lines = blocked.length ? blocked.map((b) => `${b.id} blocked ${b.why}`) : none;
  // With a broken plan nothing is offered to start: a missing dependency would look like no dependency.
  if (errors.length) return [...lines, ...errors.map((e) => `error: ${e}`), 'Fix the errors before starting a phase.'].join('\n');
  if (fetch === 'failed') lines.push('Could not fetch: the blocks of other branches come from the copies this computer already has.');
  for (const w of waiting) lines.push(`${w.id} closed, waiting for integration (${w.branch})`);
  return [...lines, `Ready to start: ${ready.join(', ') || 'none'}`].join('\n');
}
