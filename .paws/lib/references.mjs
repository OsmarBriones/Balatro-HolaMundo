import { join } from 'node:path';
import { exists, listFiles, readText } from './utilities.mjs';

const IGNORE = '<!-- paws:ignore-refs -->';
const PENDING_REF = /\bP-(\d{3,})\b/g;
const TASK_REF = /\bF\d+\.\d+\b/g;
const DEVIATION_REF = /\bD-(\d{3,})\b/g;
const DECISION_REF = /docs\/decisions\/(\d{3}-[a-z0-9-]+\.md)/g;
const CURVES = new Set(['P-256', 'P-384', 'P-521']);
const OPEN_WORDS = /\b(open|pending|todo|to do|waiting|blocked|not built|unbuilt)\b/i;

const SCAN_ROOTS = ['specs', 'docs'];
const SKIP_PREFIXES = ['docs/research/', 'docs/paws-feedback.md', 'docs/friction/', 'docs/method-proposals.md'];

/** Files whose free text is scanned: the three root files, specs and docs (not docs/research, not .paws). */
function scanFiles(dir) {
  const files = ['PLAN.md', 'PENDING.md', 'DEVIATIONS.md'].filter((f) => exists(join(dir, f)));
  for (const root of SCAN_ROOTS) {
    for (const rel of listFiles(join(dir, root))) {
      const path = `${root}/${rel}`;
      if (rel.endsWith('.md') && !SKIP_PREFIXES.some((p) => path.startsWith(p))) files.push(path);
    }
  }
  return files;
}

/** Yields { line, text } of the lines to scan: outside fenced code blocks and without the ignore marker. */
function* scannableLines(text) {
  let fenced = false;
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) {
      fenced = !fenced;
      continue;
    }
    if (!fenced && !lines[i].includes(IGNORE)) yield { line: i + 1, text: lines[i] };
  }
}

/**
 * Verifies the ids cited in free text: pending items (P-NNN), tasks (F<n>.<m>), deviations (D-NNN) and decision files.
 * Errors for ids that do not exist; warnings for citing a dropped item, or an item whose task is done, as still open.
 */
export function checkReferences(dir, plan, pending, deviations, errors, warnings) {
  const taskById = new Map(plan.phases.flatMap((p) => p.tasks.map((t) => [t.id, t])));
  const phaseIds = new Set(plan.phases.map((p) => p.id));
  const pendingById = new Map(pending.map((p) => [p.id, p]));
  const deviationIds = new Set(deviations.map((d) => d.id));
  const decisions = new Set(listFiles(join(dir, 'docs/decisions')));

  for (const item of pending) {
    const origin = item.fields.Origin ?? '';
    const isTask = /^F\d+\.\d+$/.test(origin);
    if ((isTask && !taskById.has(origin)) || (/^F\d+$/.test(origin) && !phaseIds.has(origin))) {
      warnings.push(`PENDING.md:${item.line} ${item.id} Origin ${origin} does not exist in PLAN.md`);
    }
  }

  for (const file of scanFiles(dir)) {
    for (const { line, text } of scannableLines(readText(join(dir, file)))) {
      const at = `${file}:${line}`;
      for (const m of text.matchAll(PENDING_REF)) {
        const id = `P-${m[1]}`;
        if (CURVES.has(id)) continue;
        const item = pendingById.get(id);
        if (!item) {
          errors.push(`${at} cites ${id}, which is not in PENDING.md`);
          continue;
        }
        if (file === 'PENDING.md') continue;
        const open = OPEN_WORDS.test(text);
        if (item.fields.Status === 'dropped' && open) warnings.push(`${at} cites ${id} as open but it was dropped`);
        const target = item.fields.Status === 'promoted' ? taskById.get(item.fields['Promoted-to']) : null;
        if (target?.mark === 'x' && open) warnings.push(`${at} cites ${id} as open but its task ${target.id} is done`);
      }
      for (const m of text.matchAll(TASK_REF)) {
        if (!taskById.has(m[0])) errors.push(`${at} cites task ${m[0]}, which is not in PLAN.md`);
      }
      for (const m of text.matchAll(DEVIATION_REF)) {
        if (!deviationIds.has(`D-${m[1]}`)) errors.push(`${at} cites D-${m[1]}, which is not in DEVIATIONS.md`);
      }
      for (const m of text.matchAll(DECISION_REF)) {
        if (!decisions.has(m[1])) errors.push(`${at} cites decision file docs/decisions/${m[1]}, which does not exist`);
      }
    }
  }
}

const SCREEN_RE = /\[screen\]/;
const BOARD_RE = /\[board: ([^\]]+)\]/;
const NO_BOARD_RE = /^none -> (P-\d+)$/;
const withoutCode = (text) => text.replace(/`[^`]*`/g, '');

/** `[screen]` and `[board: ...]` task tags (decision 010). */
export function checkBoards(dir, plan, pendingIds, errors, warnings) {
  const readme = exists(join(dir, 'docs/design/README.md')) ? readText(join(dir, 'docs/design/README.md')) : '';
  for (const phase of plan.phases) {
    for (const task of phase.tasks) {
      const where = `PLAN.md:${task.line} ${task.id}`;
      const text = withoutCode(task.text);
      const board = BOARD_RE.exec(text)?.[1].trim();
      if (board) {
        const none = NO_BOARD_RE.exec(board);
        if (none && !pendingIds.has(none[1])) errors.push(`${where} [board: ${board}] points to unknown pending item ${none[1]}`);
        else if (!none && !readme.includes(board)) errors.push(`${where} [board: ${board}] is not listed in docs/design/README.md`);
      }
      if (SCREEN_RE.test(text) && task.mark === 'x' && !board) warnings.push(`${where} is a done [screen] task without a [board: ...] tag`);
    }
  }
}

/** The screen tasks of a phase that still have no board, for the phase gate. */
export function screensWithoutBoard(phase) {
  return phase.tasks
    .filter((t) => {
      const text = withoutCode(t.text);
      return SCREEN_RE.test(text) && t.mark !== '-' && (!BOARD_RE.test(text) || /\[board: none/.test(text));
    })
    .map((t) => t.id);
}
