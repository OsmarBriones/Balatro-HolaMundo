import { declaredAfter } from './waves.mjs';
import { join, resolve } from 'node:path';
import { parsePlan } from './check.mjs';
import { coreManifest, generateToolCopies, loadProfileChain, resolveSource } from './core.mjs';
import { planChange } from './plan-commands.mjs';
import { applySync, planSync } from './sync.mjs';
import { exists, fail, readJson, readText, today, writeJson, writeText } from './utilities.mjs';

/**
 * Changing the product type of a project (decision 023, tried in decision 031). Before the technical design starts the type is
 * provisional and changing it is cheap: the profile files, the practices and the profile's tasks of the plan are replaced. Later it
 * is a migration: a read-only impact report, an explicit acceptance and a phase of the plan, so nothing is rewritten at once and
 * the running version keeps working until the new one is ready.
 */

const listOf = (chain, key) => chain.flatMap((layer) => layer[key] ?? []);
const practicesOf = (chain) => [...new Set(listOf(chain, 'practices'))];
const diff = (a, b) => ({ removed: a.filter((x) => !b.includes(x)), added: b.filter((x) => !a.includes(x)) });

function projectFiles(dir) {
  const setupPath = join(dir, '.paws/setup.json');
  const lockPath = join(dir, '.paws/lock.json');
  if (!exists(setupPath) || !exists(lockPath)) fail(`${dir} is not a PAWS project`);
  return { setup: readJson(setupPath), lock: readJson(lockPath), setupPath, lockPath };
}

/** Whether the type can still be changed cheaply: nothing of the technical design has started. */
function designStarted(dir) {
  const plan = parsePlan(readText(join(dir, 'PLAN.md')));
  return plan.phases.some((p) => p.meta.Kind === 'design' && (p.state !== 'planned' || p.tasks.some((t) => t.mark === 'x' || t.mark === '~')));
}

/** What would change in a project if its type became `to`. Changes nothing. */
export function profileImpact({ dir, to, source }) {
  dir = resolve(dir);
  const { setup, lock } = projectFiles(dir);
  const root = resolveSource({ source, lock });
  if (to === setup.profile) fail(`The project already is a ${to}`);
  const [from, next] = [loadProfileChain(root, setup.profile), loadProfileChain(root, to)];
  const files = diff(coreManifest(root, setup.profile).map((e) => e.dest), coreManifest(root, to).map((e) => e.dest));
  const plan = parsePlan(readText(join(dir, 'PLAN.md')));
  const deployments = exists(join(dir, '.paws/deployments.json')) ? readJson(join(dir, '.paws/deployments.json')) : { current: {}, history: [] };
  return {
    from: setup.profile,
    to,
    cheap: !designStarted(dir),
    practices: diff(practicesOf(from), practicesOf(next)),
    files,
    designTasks: diff(listOf(from, 'designTasks'), listOf(next, 'designTasks')),
    foundationTasks: diff(listOf(from, 'foundationTasks'), listOf(next, 'foundationTasks')),
    environments: diff(Object.keys(from.at(-1).environments ?? {}), Object.keys(next.at(-1).environments ?? {})),
    commands: { from: from.at(-1).commands ?? {}, to: next.at(-1).commands ?? {} },
    questions: next.flatMap((l) => l.setup?.questions ?? []).map((q) => q.id),
    donePhases: plan.phases.filter((p) => p.state === 'done').map((p) => p.id),
    released: Boolean(deployments.current?.staging || deployments.current?.production || (deployments.history ?? []).length),
  };
}

export function formatImpact(r) {
  const list = (label, d) => (d.added.length || d.removed.length ? [`${label}:`, ...d.removed.map((x) => `  leaves: ${x}`), ...d.added.map((x) => `  new: ${x}`)] : []);
  return [
    `Changing the type from ${r.from} to ${r.to}. ${r.cheap ? 'The technical design has not started: this is cheap and can be done now (paws profile change).' : 'The technical design has started: this is a migration, planned as a phase (paws profile migrate).'}`,
    ...list('Practices', r.practices),
    ...list('Environments the profile describes', r.environments),
    ...list('Tasks of the technical design', r.designTasks),
    ...list('Tasks of the foundations', r.foundationTasks),
    `Managed files: ${r.files.added.length} would be added and ${r.files.removed.length} removed.`,
    `Questions to answer for the new type: ${r.questions.length ? r.questions.join(', ') : 'none'}.`,
    `Kept: the history of ${r.donePhases.length} done phase(s), the decisions, the product definition and ${r.released ? 'the releases, which keep working until the new type is released' : 'everything that exists (nothing was released yet)'}.`,
  ].join(String.fromCharCode(10));
}

/** Switches the profile files of a project: setup, lock, managed files and tool copies. The plan is not touched here. */
function switchFiles({ dir, to, source }) {
  const { setup, lock, setupPath, lockPath } = projectFiles(dir);
  if (setup.profile === to) fail(`The project already is a ${to}`);
  const root = resolveSource({ source, lock });
  loadProfileChain(root, to);
  const history = setup.profileHistory ?? [];
  setup.profileHistory = [...history, { from: setup.profile, to, date: today() }];
  setup.profile = to;
  setup.variant = {};
  delete setup.profileConfirmed;
  const entry = (setup.answers ?? []).find((a) => a.id === 'profile');
  if (entry) Object.assign(entry, { value: to, source: 'user' });
  else (setup.answers ??= []).push({ id: 'profile', value: to, source: 'user' });
  lock.profile = to;
  writeJson(setupPath, setup);
  writeJson(lockPath, lock);
  const plan = planSync({ dir, source: root });
  const { applied, unresolved } = applySync(plan);
  generateToolCopies(dir, setup.agents?.tools ?? []);
  return { applied, unresolved, root };
}

/** Before the technical design: replaces the profile files and the tasks the old profile put in the plan. */
export function changeProfile({ dir, to, source }) {
  dir = resolve(dir);
  const { setup, lock } = projectFiles(dir);
  if (designStarted(dir)) fail('The technical design has started: the type is changed by a migration (paws profile impact, then paws profile migrate)');
  const root = resolveSource({ source, lock });
  const [from, next] = [loadProfileChain(root, setup.profile), loadProfileChain(root, to)];
  if (to === setup.profile) fail(`The project already is a ${to}`);
  const moved = [];
  // Nothing is left half-changed: the plan and the setup go back as they were when any step fails.
  const snapshot = ['PLAN.md', '.paws/setup.json', '.paws/lock.json'].map((file) => [file, readText(join(dir, file))]);
  try {
    for (const [kind, key] of [['design', 'designTasks'], ['foundations', 'foundationTasks']]) {
      const phase = parsePlan(readText(join(dir, 'PLAN.md'))).phases.find((p) => p.meta.Kind === kind && p.state === 'planned');
      if (!phase) continue;
      const [old, wanted] = [listOf(from, key), listOf(next, key)];
      const plain = (task) => task.text.replace(/ \[after: [^\]]*\]$/, '').replace(/ \(already met: .*\)$/, '');
      for (const task of phase.tasks.filter((t) => t.mark === ' ' && old.includes(plain(t)) && !wanted.includes(plain(t)))) {
        planChange({ dir, action: 'task', task: task.id, status: 'dropped', reason: `the type changed from ${setup.profile} to ${to}` });
        moved.push(task.id);
      }
      // A foundations task of a profile builds on the test harness, as at setup (decision 033).
      const harness = kind === 'foundations' ? phase.tasks.find((t) => t.mark !== '-' && plain(t).startsWith('Test harness'))?.id : undefined;
      const added = wanted.filter((t) => !phase.tasks.some((task) => task.mark !== '-' && plain(task) === t))
        .map((text) => planChange({ dir, action: 'add-task', phase: phase.id, text, ...(harness ? { after: harness } : {}) }).id);
      // The last check of the foundations ("the commands work from a new shell") must also wait for the added tasks.
      const closing = phase.tasks.find((t) => t.mark === ' ' && plain(t).startsWith('The commands recorded for the project'));
      if (kind === 'foundations' && closing && added.length) {
        const text = readText(join(dir, 'PLAN.md'));
        const line = text.split(/\r?\n/).find((l) => l.startsWith(`- [ ] ${closing.id} `));
        const needs = [...new Set([...(declaredAfter(line) ?? []), ...added])].join(', ');
        const updated = /\[after: [^\]]*\]/.test(line) ? line.replace(/\[after: [^\]]*\]/, `[after: ${needs}]`) : `${line} [after: ${needs}]`;
        writeText(join(dir, 'PLAN.md'), text.replace(line, updated));
      }
    }
    const files = switchFiles({ dir, to, source: root });
    return { ...files, droppedTasks: moved };
  } catch (error) {
    for (const [file, text] of snapshot) writeText(join(dir, file), text);
    throw error;
  }
}

/** The person confirms the type once the definition has shown what the product is. */
export function confirmProfile({ dir }) {
  dir = resolve(dir);
  const { setup, setupPath } = projectFiles(dir);
  setup.profileConfirmed = today();
  writeJson(setupPath, setup);
  return { profile: setup.profile, date: setup.profileConfirmed };
}

/** The files and phase of a later change, after the person accepted the impact: the migration becomes a phase of the plan. */
export function migrateProfile({ dir, to, source, accepted = false }) {
  dir = resolve(dir);
  const impact = profileImpact({ dir, to, source });
  if (!accepted) return { impact };
  const { setup, setupPath, lock } = projectFiles(dir);
  if (impact.cheap) fail('The technical design has not started: change the type with paws profile change, it is cheap');
  const earlier = setup.migration && parsePlan(readText(join(dir, 'PLAN.md'))).phases.find((p) => p.id === setup.migration.phase);
  if (earlier && earlier.state !== 'done') fail(`A migration to ${setup.migration.to} is already planned (${setup.migration.phase})`);
  const root = resolveSource({ source, lock });
  const next = loadProfileChain(root, to);
  const snapshot = ['PLAN.md', '.paws/setup.json'].map((file) => [file, readText(join(dir, file))]);
  try {
  const phase = planChange({
    dir,
    action: 'add-phase',
    title: `Migrate the product type from ${setup.profile} to ${to}`,
    kind: 'build',
    goal: `The project becomes a ${to} without losing its history; the current version keeps working until the new one is released.`,
    waitForAll: true,
    exit: `The new type builds, tests and releases; the practices, environments and documents of a ${to} are in place and the first release of that type is published.`,
  });
  const tasks = [
    { text: `Switch the profile files with \`paws profile switch --to ${to}\` and review what changed (practices, environments, commands)`, analysis: false },
    { text: 'Adapt `.paws/environments.json` and the commands recorded in AGENTS.md to the new type, keeping the current releases working' },
    ...listOf(next, 'foundationTasks').map((text) => ({ text })),
    { text: 'Adapt the architecture, coding standards, testing standards and security requirements to the new type' },
    { text: 'Rebuild or adapt the features the new type needs (one task per module, in the order the person chooses)' },
    { text: `Publish the first release as a ${to} and verify it; the previous type stays available until then` },
  ];
  // What each task needs (decision 033): the switch comes first, the adaptations then go together, and the features and the
  // release wait for everything before them.
  const ids = [];
  tasks.forEach((task, i) => {
    const last = i >= tasks.length - 2;
    const after = i === 0 ? 'none' : last ? ids.join(',') : ids[0];
    ids.push(planChange({ dir, action: 'add-task', phase: phase.id, text: task.text, after }).id);
  });
  setup.migration = { from: setup.profile, to, phase: phase.id, accepted: today(), state: 'planned' };
  writeJson(setupPath, setup);
  return { impact, phase: phase.id, tasks: tasks.length };
  } catch (error) {
    for (const [file, text] of snapshot) writeText(join(dir, file), text);
    throw error;
  }
}

/** The phase of a migration to the new profile: used by its first task. */
export function switchProfile({ dir, to, source }) {
  dir = resolve(dir);
  const { setup } = projectFiles(dir);
  if (setup.migration?.to !== to) fail(`No migration to ${to} was accepted: run paws profile migrate first`);
  const done = switchFiles({ dir, to, source });
  const { setup: after, setupPath } = projectFiles(dir);
  after.migration = { ...after.migration ?? setup.migration, state: 'switched' };
  writeJson(setupPath, after);
  return done;
}
