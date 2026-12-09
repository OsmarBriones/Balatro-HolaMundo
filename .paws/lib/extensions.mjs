import { join, resolve, isAbsolute } from 'node:path';
import { statSync } from 'node:fs';
import { exists, fail, git, readJson } from './utilities.mjs';

export const INTEGRATION_MODES = ['auto', 'ask', 'pull-request'];
const CORE_REVIEWERS = ['docs', 'code', 'tests', 'security', 'ux', 'design'];
const NAME_RE = /^[a-z][a-z0-9-]*$/;
const KINDS = {
  reviewers: { keys: ['name', 'file', 'paths'], required: 'file' },
  checks: { keys: ['name', 'run', 'paths'], required: 'run' },
};

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';

/** How a project integrates (docs/FORMATS.md section 14). Nothing configured means automatic. */
export function integrationSettings(setup) {
  return { mode: setup?.integration?.mode ?? 'auto', ciRequired: setup?.integration?.ciRequired === true };
}

function integrationErrors(integration) {
  if (integration === undefined) return [];
  if (!isObject(integration)) return ['setup.json: integration must be an object'];
  const errors = Object.keys(integration)
    .filter((key) => !['mode', 'ciRequired'].includes(key))
    .map((key) => `setup.json: unknown key integration.${key}`);
  if (integration.mode !== undefined && !INTEGRATION_MODES.includes(integration.mode)) {
    errors.push(`setup.json: integration.mode must be ${INTEGRATION_MODES.join(', ')}`);
  }
  if (integration.ciRequired !== undefined && typeof integration.ciRequired !== 'boolean') {
    errors.push('setup.json: integration.ciRequired must be true or false');
  }
  return errors;
}

// A pattern that could never match a file name of git would drop the reviewer without a word.
const validPath = (p) => isText(p) && !/[{}[\]!]/.test(p) && !p.startsWith('/') && !/^[A-Za-z]:/.test(p) && !normalize(p).split('/').some((part) => ['', '.', '..'].includes(part));

/** Validates the registry. A typo must never drop a reviewer silently, so unknown keys are errors. */
export function extensionErrors(dir, setup) {
  const errors = integrationErrors(setup.integration);
  for (const key of ['extension', 'integrations', 'reviewers', 'checks']) {
    if (setup[key] !== undefined) errors.push(`setup.json: unknown key ${key} (reviewers and checks go in extensions, the mode in integration)`);
  }
  const extensions = setup.extensions;
  if (extensions === undefined) return errors;
  if (!isObject(extensions)) return [...errors, 'setup.json: extensions must be an object'];
  const names = new Set();
  for (const [kind, list] of Object.entries(extensions)) {
    const spec = KINDS[kind];
    if (!spec) {
      errors.push(`setup.json: unknown key extensions.${kind}`);
      continue;
    }
    if (!Array.isArray(list)) {
      errors.push(`setup.json: extensions.${kind} must be a list`);
      continue;
    }
    list.forEach((entry, index) => {
      const where = `setup.json: extensions.${kind}[${index}]`;
      if (!isObject(entry)) {
        errors.push(`${where} must be an object`);
        return;
      }
      for (const key of Object.keys(entry)) if (!spec.keys.includes(key)) errors.push(`${where} unknown key ${key}`);
      if (!isText(entry.name) || !NAME_RE.test(entry.name)) errors.push(`${where} name must be lowercase letters, digits and hyphens`);
      else if (CORE_REVIEWERS.includes(entry.name)) errors.push(`${where} name ${entry.name} belongs to a core reviewer`);
      else if (names.has(entry.name)) errors.push(`${where} duplicate name ${entry.name}`);
      names.add(entry.name);
      if (!isText(entry[spec.required])) errors.push(`${where} lacks ${spec.required}`);
      else if (kind === 'reviewers' && (isAbsolute(entry.file) || entry.file.includes('..') || !exists(join(dir, entry.file)) || !statSync(join(dir, entry.file)).isFile())) {
        errors.push(`${where} file ${entry.file} is not a file of the project`);
      }
      const paths = entry.paths;
      if (paths !== undefined && !(Array.isArray(paths) && paths.length && paths.every(validPath))) {
        errors.push(`${where} paths must be a list of paths relative to the project root, with at most * ** and ? as wildcards`);
      }
    });
  }
  return errors;
}

const normalize = (path) => path.replaceAll('\\', '/').replace(/^\.\//, '').replace(/\/+$/, '');

/**
 * A path without wildcards matches the file or everything under the folder; a pattern with wildcards and no slash
 * matches the file name at any depth. Case is ignored: running a reviewer too often is safe, skipping it is not.
 */
export function matchesPath(pattern, file) {
  const wanted = normalize(pattern).toLowerCase();
  const actual = normalize(file).toLowerCase();
  if (!/[*?]/.test(wanted)) return actual === wanted || actual.startsWith(`${wanted}/`);
  const source = wanted
    .split(/(\*\*\/|\*\*|\*|\?)/)
    .map((part) => {
      if (part === '**/') return '(?:.*/)?';
      if (part === '**') return '.*';
      if (part === '*') return '[^/]*';
      if (part === '?') return '[^/]';
      return part.replace(/[.+^$()|\\{}[\]]/g, '\\$&');
    })
    .join('');
  const target = wanted.includes('/') ? actual : actual.split('/').at(-1);
  return new RegExp(`^${source}$`).test(target);
}

const lines = (dir, args) => git(['-c', 'core.quotepath=false', ...args], dir).split('\n').map((line) => line.trim()).filter(Boolean);

/** The committed changes since the base plus whatever is not committed yet; null when they cannot be known. */
function changedFiles(dir, base) {
  try {
    const committed = lines(dir, ['diff', '--name-only', '--no-renames', `${base}...HEAD`]);
    if (!committed.length) return null;
    return [...committed, ...lines(dir, ['diff', '--name-only', '--no-renames', 'HEAD']), ...lines(dir, ['ls-files', '--others', '--exclude-standard'])];
  } catch {
    return null;
  }
}

const currentBranch = (dir) => {
  try {
    return git(['rev-parse', '--abbrev-ref', 'HEAD'], dir);
  } catch {
    return null;
  }
};

function defaultBase(dir, setup) {
  const branch = setup.repo?.baseBranch ?? 'main';
  try {
    git(['rev-parse', '--verify', '--quiet', `origin/${branch}`], dir);
    return `origin/${branch}`;
  } catch {
    return branch;
  }
}

/** The project reviewers and checks that the gate must run for the changes since `base`. */
export function applicableExtensions({ dir, base }) {
  dir = resolve(dir);
  const path = join(dir, '.paws/setup.json');
  if (!exists(path)) fail(`${dir} has no .paws/setup.json`);
  const setup = readJson(path);
  const errors = extensionErrors(dir, setup);
  if (errors.length) fail(errors.join('\n'));
  const from = typeof base === 'string' ? base : defaultBase(dir, setup);
  // On the base branch the last release is the only meaningful start; without it, everything runs.
  const onBase = typeof base !== 'string' && currentBranch(dir) === (setup.repo?.baseBranch ?? 'main');
  const changed = onBase ? null : changedFiles(dir, from);
  // When what changed cannot be known (bad base, or nothing differs), everything runs: a gate is never dropped by doubt.
  const unknown = !changed;
  const applies = (entry) => unknown || !entry.paths || entry.paths.some((p) => changed.some((file) => matchesPath(p, file)));
  const pick = (list = []) => ({ run: list.filter(applies), skipped: list.filter((entry) => !applies(entry)) });
  return {
    base: from,
    unknown,
    integration: integrationSettings(setup),
    reviewers: pick(setup.extensions?.reviewers),
    checks: pick(setup.extensions?.checks),
  };
}

export function formatExtensions(result) {
  const lines = [
    `integration: ${result.integration.mode}${result.integration.ciRequired ? ', the base branch requires CI' : ''}`,
    `changes since ${result.base}${result.unknown ? ': unknown or none, so everything runs' : ''}`,
  ];
  for (const entry of result.reviewers.run) lines.push(`run reviewer ${entry.name}: ${entry.file}`);
  for (const entry of result.checks.run) lines.push(`run check ${entry.name}: ${entry.run}`);
  for (const entry of [...result.reviewers.skipped, ...result.checks.skipped]) lines.push(`not applicable: ${entry.name}`);
  if (lines.length === 2) lines.push('no project reviewers or checks');
  return lines.join('\n');
}
