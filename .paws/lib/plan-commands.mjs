import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { checkProject, parsePlan } from './check.mjs';
import { exists, fail, git, isGitRepo, today } from './utilities.mjs';

/**
 * Changes to the state of PLAN.md made by command (decision 021): the same lines, the same order, every required field written or
 * the command refused. The text of goals, exit criteria and notes is still written by the agent; `paws check` stays the net.
 * The change is written in this checkout and committed with the work it belongs to.
 */

const PHASE_LINE = /^## (F\d+) — (.+) `(planned|active|done)`$/;
const TASK_LINE = /^- \[( |~|x|-)\] (F\d+)\.(\d+) (.+)$/;
const META_KEYS = ['Kind', 'Goal', 'Exit', 'Release', 'Risks', 'After', 'Branch', 'Owner', 'Closed', 'Gate'];
/** Where a key goes when the phase does not have it yet: after the last key of this list that it has. */
const ORDER = ['Kind', 'After', 'Branch', 'Owner', 'Closed', 'Gate', 'Goal'];
const MARKS = { todo: ' ', progress: '~', done: 'x', dropped: '-' };

const oneLine = (value, what) => {
  if (typeof value !== 'string' || !value.trim()) fail(`${what} needs a text`);
  if (/[\r\n]/.test(value)) fail(`${what} must be a single line`);
  return value.trim();
};

function phaseRange(lines, id) {
  const start = lines.findIndex((line) => PHASE_LINE.exec(line)?.[1] === id);
  if (start === -1) fail(`${id} is not in PLAN.md`);
  let end = lines.findIndex((line, i) => i > start && line.startsWith('## '));
  if (end === -1) end = lines.length;
  const firstTask = lines.findIndex((line, i) => i > start && i < end && TASK_LINE.test(line));
  return { start, end, metaEnd: firstTask === -1 ? end : firstTask };
}

const metaIndex = (lines, range, key) => {
  for (let i = range.start + 1; i < range.metaEnd; i += 1) if (lines[i].startsWith(`${key}: `)) return i;
  return -1;
};

function setMeta(lines, id, key, value) {
  const range = phaseRange(lines, id);
  const at = metaIndex(lines, range, key);
  if (at !== -1) {
    lines[at] = `${key}: ${value}`;
    return;
  }
  let after = range.start;
  for (const known of ORDER.slice(0, ORDER.indexOf(key))) {
    const found = metaIndex(lines, range, known);
    if (found !== -1) after = Math.max(after, found);
  }
  if (after === range.start) for (let i = range.start + 1; i < range.metaEnd; i += 1) if (META_KEYS.some((k) => lines[i].startsWith(`${k}: `))) after = i;
  lines.splice(after + 1, 0, `${key}: ${value}`);
}

function setState(lines, id, state) {
  const at = phaseRange(lines, id).start;
  lines[at] = lines[at].replace(/`(planned|active|done)`$/, `\`${state}\``);
}

function tasksOf(lines, id) {
  const range = phaseRange(lines, id);
  const found = [];
  for (let i = range.start + 1; i < range.end; i += 1) {
    const match = TASK_LINE.exec(lines[i]);
    if (match) found.push({ index: i, mark: match[1], id: `${match[2]}.${match[3]}`, number: Number(match[3]), text: match[4] });
  }
  return found;
}

const stateOf = (lines, id) => PHASE_LINE.exec(lines[phaseRange(lines, id).start])[3];

/** Returns what to write, or fails. `request.action` is activate, close, add-task or task. */
function apply(text, dir, request) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.replace(/\r\n/g, '\n').replace(/\n*$/, '').split('\n');
  const plan = parsePlan(lines.join(String.fromCharCode(10)));
  const phases = new Map(plan.phases.map((p) => [p.id, p]));
  const reply = (extra) => ({ text: `${lines.join('\n')}\n`.replace(/\n/g, eol), ...extra });

  if (request.action === 'add-phase') {
    const numbers = plan.phases.map((p) => Number(p.id.slice(1)));
    const id = `F${Math.max(0, ...numbers) + 1}`;
    const kind = request.kind ?? 'build';
    const done = [...plan.phases].reverse().find((p) => p.state === 'done');
    const busy = plan.phases.filter((p) => p.state !== 'planned').map((p) => p.id);
    const after = request.after ?? (request.waitForAll ? (busy.join(', ') || 'none') : done?.id ?? 'none');
    const block = [`## ${id} — ${oneLine(request.title, '--title')} \`planned\``, `Kind: ${kind}`, ...(request.goal ? [`Goal: ${oneLine(request.goal, '--goal')}`] : []), `Exit: ${oneLine(request.exit, '--exit')}`, `After: ${oneLine(after, '--after')}`];
    lines.push('', ...block);
    return reply({ message: `${id} added.`, id });
  }

  if (request.action === 'activate') {
    const { phase } = request;
    const found = phases.get(phase) ?? fail(`${phase} is not in PLAN.md`);
    if (found.state !== 'planned') fail(`${phase} is ${found.state}: only a planned phase is activated`);
    const after = (found.meta.After ?? '').split(',').map((s) => s.trim()).filter((s) => s && s !== 'none');
    const open = after.filter((id) => phases.get(id)?.state !== 'done');
    if (open.length) fail(`${phase} cannot start: ${open.join(', ')} ${open.length > 1 ? 'are' : 'is'} not done`);
    if (!found.meta.Exit) fail(`${phase} has no Exit: write it before activating`);
    setState(lines, phase, 'active');
    setMeta(lines, phase, 'Branch', oneLine(request.branch, '--branch'));
    setMeta(lines, phase, 'Owner', oneLine(request.owner, '--owner'));
    return reply({ message: `${phase} is active on ${request.branch}, owner ${request.owner}.` });
  }

  if (request.action === 'close') {
    const { phase } = request;
    const found = phases.get(phase) ?? fail(`${phase} is not in PLAN.md`);
    if (found.state !== 'active') fail(`${phase} is ${found.state}: only an active phase is closed`);
    const open = found.tasks.filter((t) => t.mark === ' ' || t.mark === '~').map((t) => t.id);
    if (open.length) fail(`${phase} still has open tasks: ${open.join(', ')}`);
    const gate = oneLine(request.gate, '--gate');
    const commit = oneLine(request.commit, '--commit');
    let full = commit;
    if (isGitRepo(dir)) {
      try {
        full = git(['rev-parse', '--verify', '--end-of-options', `${commit}^{commit}`], dir);
      } catch {
        fail(`--commit ${commit} is not a commit of this repository`);
      }
    } else if (!/^[0-9a-f]{40}$/.test(commit)) fail('--commit needs the full commit hash');
    setState(lines, phase, 'done');
    setMeta(lines, phase, 'Closed', `${today()} @ ${full}`);
    setMeta(lines, phase, 'Gate', gate);
    return reply({ message: `${phase} is done (verified commit ${full.slice(0, 12)}).` });
  }

  if (request.action === 'add-task') {
    const { phase } = request;
    const found = phases.get(phase) ?? fail(`${phase} is not in PLAN.md`);
    if (found.state === 'done') fail(`${phase} is done: tasks are not added to it`);
    const existing = tasksOf(lines, phase);
    const id = `${phase}.${Math.max(0, ...existing.map((t) => t.number)) + 1}`;
    const tags = [];
    if (request.analysis) tags.push('[analysis]');
    const body = oneLine(request.text, 'The text of the task');
    const afterList = request.after ? String(request.after).split(',').map((s) => s.trim()).filter(Boolean) : [];
    if (afterList.includes('none') && afterList.length > 1) fail('--after none cannot be mixed with task ids');
    for (const dependency of afterList.filter((d) => d !== 'none')) if (!existing.some((t) => t.id === dependency)) fail(`--after ${dependency}: that task is not in ${phase}`);
    const line = `- [ ] ${id} ${[...tags, body, ...(afterList.length ? [`[after: ${afterList.join(', ')}]`] : [])].join(' ')}`;
    const range = phaseRange(lines, phase);
    if (existing.length) lines.splice(existing.at(-1).index + 1, 0, line);
    else {
      let at = range.end;
      while (at > range.start + 1 && lines[at - 1] === '') at -= 1;
      lines.splice(at, 0, '', line);
    }
    return reply({ message: `${id} added.`, id });
  }

  if (request.action === 'task') {
    const task = /^(F\d+)\.\d+$/.exec(request.task ?? '') ?? fail('--task needs a task id such as F3.2');
    const phase = task[1];
    if (!phases.has(phase)) fail(`${phase} is not in PLAN.md`);
    if (stateOf(lines, phase) === 'done') fail(`${phase} is done: its tasks no longer change`);
    const mark = (Object.hasOwn(MARKS, request.status) ? MARKS[request.status] : null) ?? fail('--status is todo, progress, done or dropped');
    const found = tasksOf(lines, phase).find((t) => t.id === request.task) ?? fail(`${request.task} is not in PLAN.md`);
    if (found.mark === '-') fail(`${request.task} was dropped: a dropped task stays as it is`);
    const clean = found.text.replace(/\. Reason: .*$/, '');
    if (request.status === 'dropped') lines[found.index] = `- [-] ${request.task} ${clean}. Reason: ${oneLine(request.reason, '--reason')}`;
    else lines[found.index] = `- [${mark}] ${request.task} ${found.text}`;
    return reply({ message: `${request.task} is ${request.status}.` });
  }
  return fail('plan needs a subcommand: activate, close, add-phase, add-task or task');
}

/** Applies one change to PLAN.md of `dir`. It is refused, and the file left as it was, when it would add errors to `paws check`. */
const KNOWN = { 'add-phase': ['title', 'kind', 'goal', 'exit', 'after', 'waitForAll'], activate: ['phase', 'branch', 'owner'], close: ['phase', 'commit', 'gate'], 'add-task': ['phase', 'text', 'after', 'analysis'], task: ['task', 'status', 'reason'] };

export function planChange({ dir, ...request }) {
  if (!KNOWN[request.action]) fail('plan needs a subcommand: activate, close, add-phase, add-task or task');
  const unknown = Object.keys(request).filter((key) => key !== 'action' && request[key] !== undefined && !KNOWN[request.action].includes(key));
  if (unknown.length) fail(`plan ${request.action} does not take --${unknown.join(', --')}`);
  dir = resolve(dir);
  const path = join(dir, 'PLAN.md');
  if (!exists(path)) fail('PLAN.md not found in this folder');
  const before = readFileSync(path, 'utf8');
  const had = new Set(checkProject(dir).errors.map((e) => e.replace(/:\d+ /, ' ')));
  const result = apply(before, dir, request);
  writeFileSync(path, result.text);
  const added = checkProject(dir).errors.filter((e) => !had.has(e.replace(/:\d+ /, ' ')));
  if (added.length) {
    writeFileSync(path, before);
    fail(`Not changed, the plan would be invalid:\n- ${added.join('\n- ')}`);
  }
  return result;
}
