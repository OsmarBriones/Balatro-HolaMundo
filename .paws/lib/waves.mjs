import { join } from 'node:path';
import { parsePlan } from './check.mjs';
import { exists, fail, readJson, readText } from './utilities.mjs';

/**
 * Waves (decision 033): the open tasks of a phase grouped so that the tasks of one wave can run at the same time.
 * A task is independent only when its line says so: `[after: none]`, or `[after: F1.2, F1.3]` for what it needs. A task with no
 * `[after: ...]` follows the task written before it, so every plan written before waves stays strictly in sequence.
 */

export const DEFAULT_MAX_PARALLEL = 3;

const AFTER_RE = /(?<!`)\[after:\s*([^\]]*)\]/i;

/** The dependencies a task line declares: an array of task ids, `[]` for `none`, `null` when it declares nothing. */
export function declaredAfter(text) {
  const found = AFTER_RE.exec(text);
  if (!found) return null;
  const ids = found[1].split(',').map((s) => s.trim()).filter(Boolean);
  if (!ids.length) return null;
  return ids.length === 1 && ids[0].toLowerCase() === 'none' ? [] : ids;
}

/** How many tasks may run at once in this project: 1 when parallel work is off. */
export function parallelSetting(dir) {
  const path = join(dir, '.paws/setup.json');
  const agents = exists(path) ? readJson(path).agents ?? {} : {};
  if (agents.parallel !== undefined && agents.parallel !== true) return { enabled: false, max: 1 };
  const given = Number(agents.maxParallel);
  const max = Number.isInteger(given) && given >= 1 ? Math.min(given, 8) : DEFAULT_MAX_PARALLEL;
  return { enabled: true, max };
}

/** Pure part: `tasks` is the list `parsePlan` gives for one phase. Returns `{ waves, warnings }`; each wave is a list of open tasks. */
export function groupWaves(tasks, max) {
  const warnings = [];
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const needs = new Map();
  tasks.forEach((task, index) => {
    const declared = declaredAfter(task.text);
    let ids = declared ?? (index ? [tasks[index - 1].id] : []);
    const unknown = ids.filter((id) => !byId.has(id));
    if (unknown.length) {
      warnings.push(`${task.id}: [after: ${unknown.join(', ')}] is not a task of this phase; it waits for the task written before it instead`);
      ids = index ? [tasks[index - 1].id] : [];
    }
    if (ids.includes(task.id)) {
      warnings.push(`${task.id} depends on itself; it waits for the task written before it instead`);
      ids = index ? [tasks[index - 1].id] : [];
    }
    needs.set(task.id, ids);
  });
  const finished = (id) => ['x', '-'].includes(byId.get(id).mark);
  let pending = tasks.filter((t) => !finished(t.id));
  const placed = new Set(tasks.filter((t) => finished(t.id)).map((t) => t.id));
  const waves = [];
  while (pending.length) {
    let ready = pending.filter((t) => needs.get(t.id).every((id) => placed.has(id)));
    if (!ready.length) {
      warnings.push(`${pending.map((t) => t.id).join(', ')} wait for each other in a cycle; they run one at a time, in the order written`);
      // Run the first written task that is part of a cycle: its dependencies then wait for it, never the other way round.
      const open = new Map(pending.map((t) => [t.id, t]));
      const reaches = (from, target, seen = new Set()) => needs.get(from).some((id) => open.has(id) && (id === target || (!seen.has(id) && seen.add(id) && reaches(id, target, seen))));
      ready = [pending.find((t) => reaches(t.id, t.id)) ?? pending[0]];
    }
    // A task that needs the person (analysis) never runs next to others: the person answers one thing at a time.
    const others = ready.filter((t) => !/\[analysis\]/.test(t.text));
    const chosen = others.length ? others : [ready[0]];
    for (let i = 0; i < chosen.length; i += max) {
      const wave = chosen.slice(i, i + max);
      waves.push(wave);
      for (const t of wave) placed.add(t.id);
    }
    const taken = new Set(chosen.map((t) => t.id));
    pending = pending.filter((t) => !taken.has(t.id));
  }
  return { waves, warnings };
}

/** The waves of one phase of the project's PLAN.md. */
export function phaseWaves({ dir, phase }) {
  if (!phase) fail('waves needs --phase <id>');
  const planPath = join(dir, 'PLAN.md');
  if (!exists(planPath)) fail(`${dir} has no PLAN.md`);
  const found = parsePlan(readText(planPath).replace(/\r\n/g, '\n')).phases.find((p) => p.id === phase) ?? fail(`${phase} is not in PLAN.md`);
  const setting = parallelSetting(dir);
  return { phase, ...setting, ...groupWaves(found.tasks, setting.max) };
}

export function formatWaves(result) {
  const lines = [`${result.phase}: ${result.enabled ? `up to ${result.max} tasks at once` : 'parallel work is off: one task at a time'}`];
  if (!result.waves.length) lines.push('No open tasks.');
  result.waves.forEach((wave, i) => {
    lines.push(`Wave ${i + 1}${wave.length > 1 ? ` (${wave.length} tasks at once)` : ''}:`);
    for (const t of wave) lines.push(`  ${t.id} ${t.text.replace(AFTER_RE, '').replace(/\s+/g, ' ').trim()}`);
  });
  for (const w of result.warnings) lines.push(`warning: ${w}`);
  return lines.join('\n');
}
