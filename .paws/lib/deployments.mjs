import { join } from 'node:path';
import { parsePlan } from './check.mjs';
import { exists, fail, git, readJson, readText, writeJson } from './utilities.mjs';

/**
 * Releases made outside paws-publish (decision 034): PAWS never blocks them, it records them. An imported record says
 * `source: external`, takes the real commit of the tag and marks the gates `unknown`, because PAWS did not see them.
 */

const ENVIRONMENTS = ['staging', 'production'];
const VERSION_RE = /^v\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

const tryGit = (args, cwd) => {
  try {
    return git(args, cwd);
  } catch {
    return null;
  }
};

const nextId = (history) => `R-${String(Math.max(0, ...history.map((r) => Number(/^R-(\d+)$/.exec(r.id ?? '')?.[1] ?? 0))) + 1).padStart(4, '0')}`;

/** The done phases whose verified commit the given commit contains. */
function phasesIn(dir, commit) {
  const planPath = join(dir, 'PLAN.md');
  if (!exists(planPath)) return [];
  return parsePlan(readText(planPath).replace(/\r\n/g, '\n')).phases
    .filter((p) => p.state === 'done')
    .filter((p) => {
      const sha = /@\s*([0-9a-f]{7,40})/.exec(p.meta.Closed ?? '')?.[1];
      return sha && tryGit(['merge-base', '--is-ancestor', sha, commit], dir) !== null;
    })
    .map((p) => p.id);
}

/** Appends a record for a release made outside paws-publish. Returns `{ record, warnings }`. */
export function importRelease({ dir, env, version, commit, at, by }) {
  if (!ENVIRONMENTS.includes(env)) fail(`--env must be one of: ${ENVIRONMENTS.join(', ')}`);
  if (!VERSION_RE.test(version ?? '')) fail('--version needs a version such as v1.4.0 or v1.4.0-rc.1');
  const path = join(dir, '.paws/deployments.json');
  if (!exists(path)) fail(`${dir} has no .paws/deployments.json`);
  const peel = (ref) => tryGit(['rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`], dir);
  const tagged = peel(`refs/tags/${version}`);
  const given = commit === undefined ? null : peel(commit) ?? fail(`--commit ${commit} is not a commit of this repository`);
  if (tagged && given && tagged !== given) fail(`the tag ${version} points at ${tagged.slice(0, 12)}, not at --commit ${commit}: record the commit the tag really names`);
  const full = tagged ?? given ?? fail(`the tag ${version} is not in this clone: fetch the tags (git fetch --tags) or give --commit`);
  if (at !== undefined && Number.isNaN(Date.parse(at))) fail('--at needs a date such as 2026-12-07 or 2026-12-07T15:04:00Z');
  const when = at ? new Date(at).toISOString() : new Date().toISOString();
  const deployments = readJson(path);
  const history = deployments.history ?? [];
  // The latest record of the environment says what runs there; only the same version at the same commit is a repeat.
  const time = (r) => Date.parse(r.at ?? '') || 0;
  const latest = history.filter((r) => r.env === env).sort((x, y) => time(x) - time(y)).at(-1);
  if (latest && latest.version === version && latest.commit === full) fail(`${version} on ${env} at that commit is already the latest record`);
  const warnings = [];
  const undone = history.filter((r) => r.rollbackOf).map((r) => history.find((x) => x.id === r.rollbackOf)).filter(Boolean);
  if (undone.some((r) => r.version === version || r.commit === full)) warnings.push(`${version} (or its commit) was rolled back before: it is a bad version, and it is running in ${env} again; tell the person`);
  if (env === 'production' && !history.some((r) => r.env === 'staging' && r.commit === full)) warnings.push('this commit was never recorded in staging: production should get the same commit staging had');
  const isLatest = !latest || time(latest) <= Date.parse(when);
  if (!isLatest) warnings.push(`this release is older than ${latest.id} (${latest.version}): it is recorded, and ${env} still shows ${latest.version} as current`);
  const record = {
    id: nextId(history),
    env,
    version,
    commit: full,
    phases: phasesIn(dir, full),
    at: when,
    by: by ?? 'person',
    trigger: 'external',
    source: 'external',
    gates: { tests: 'unknown', review: 'unknown', smoke: 'unknown' },
    skipped: null,
    result: 'success',
    rollbackOf: null,
  };
  history.push(record);
  deployments.history = history;
  if (isLatest) deployments.current = { ...(deployments.current ?? {}), [env]: version };
  writeJson(path, deployments);
  return { record, warnings };
}

/**
 * A `tagPattern` in the syntax of GitHub Actions filters: `*` any characters, `+` one or more of the previous character,
 * `?` zero or one of it, `[...]` a class. Everything else is literal.
 */
export function patternToRegExp(pattern) {
  let out = '';
  for (let i = 0; i < pattern.length; i += 1) {
    const c = pattern[i];
    if (c === '*') out += '.*';
    else if (c === '+' || c === '?') out += c;
    else if (c === '[') {
      const end = pattern.indexOf(']', i + 1);
      if (end === -1) out += '\\[';
      else {
        out += pattern.slice(i, end + 1);
        i = end;
      }
    } else out += c.replace(/[.^${}()|\\]/g, '\\$&');
  }
  return new RegExp(`^${out}$`);
}

/** Orders versions: numbers first, a pre-release before its release, pre-release parts compared numerically. */
export function compareVersions(a, b) {
  const parse = (v) => {
    const [, core, pre] = /^v(\d+\.\d+\.\d+)(?:-(.+))?$/.exec(v) ?? [];
    return { nums: (core ?? '0.0.0').split('.').map(Number), pre: pre ?? null };
  };
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 3; i += 1) if (x.nums[i] !== y.nums[i]) return x.nums[i] - y.nums[i];
  if (x.pre === y.pre) return 0;
  if (x.pre === null) return 1;
  if (y.pre === null) return -1;
  return x.pre.localeCompare(y.pre, 'en', { numeric: true });
}

/**
 * Version tags that no release records, in environments that deploy by tag (`ci-tag`): a pushed tag is itself the release,
 * so a tag PAWS did not record is a release made outside it. Tags with a pre-release part (`v1.2.0-rc.1`) go to staging,
 * the others to production, each only when it matches the environment's `tagPattern`. Versions are compared, never dates
 * (a tag pushed today may name an old commit): a tag counts when it is not below the highest version the environment has
 * successfully recorded and no successful record has that version at that commit. With no record, only the highest tag.
 * Fetch the tags first. Returns `{ checked, found }`: the environments read and the tags noticed.
 */
export function unrecordedTags({ dir }) {
  const envPath = join(dir, '.paws/environments.json');
  const depPath = join(dir, '.paws/deployments.json');
  if (!exists(envPath) || !exists(depPath)) return { checked: [], found: [] };
  const environments = readJson(envPath).environments ?? {};
  const history = readJson(depPath).history ?? [];
  const tags = (tryGit(['for-each-ref', '--format=%(refname:short)%09%(*objectname)%09%(objectname)', 'refs/tags'], dir) ?? '')
    .split('\n').filter(Boolean).map((line) => {
      const [name, peeled, object] = line.split('\t');
      return { name, commit: peeled || object };
    })
    .filter((t) => VERSION_RE.test(t.name))
    .sort((a, b) => compareVersions(a.name, b.name));
  const checked = [];
  const found = [];
  for (const env of ENVIRONMENTS) {
    const deploy = environments[env]?.deploy;
    if (deploy?.method !== 'ci-tag') continue;
    checked.push(env);
    const pattern = deploy.tagPattern ? patternToRegExp(deploy.tagPattern) : /./;
    const mine = tags.filter((t) => (env === 'staging') === t.name.includes('-') && pattern.test(t.name));
    const done = history.filter((r) => r.env === env && r.result === 'success');
    const highest = done.map((r) => r.version).filter((v) => VERSION_RE.test(v ?? '')).sort(compareVersions).at(-1);
    const candidates = mine.filter((t) => !done.some((r) => r.version === t.name && r.commit === t.commit));
    const noticed = highest ? candidates.filter((t) => compareVersions(t.name, highest) >= 0) : candidates.slice(-1);
    for (const t of noticed) found.push({ env, version: t.name, commit: t.commit });
  }
  return { checked, found };
}
