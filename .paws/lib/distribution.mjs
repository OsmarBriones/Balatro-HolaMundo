import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { isPawsSource, managedSource, pawsUserDir } from './core.mjs';
import { exists, fail, git, pawsVersion, readJson, writeJson } from './utilities.mjs';

const MARKER = '<!-- paws-starter: made by `paws install`, read live from the PAWS folder -->';
/** Skills that must exist before any project does: they start from any folder and read the real skill from the PAWS folder. */
export const STARTER_SKILLS = ['paws-setup', 'paws-adopt', 'paws-user', 'paws-prepare'];

const semver = (tag) => /^v(\d+)\.(\d+)\.(\d+)$/.exec(tag)?.slice(1).map(Number) ?? null;
const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** Runs git with a time limit and never throws: `{ ok, out }`. Used where being offline must not stop the work. */
function tryGit(args, cwd, timeout = 60000, env = {}) {
  const run = spawnSync('git', args, { cwd, encoding: 'utf8', timeout, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  return { ok: run.status === 0, out: (run.stdout ?? '').trim(), error: (run.stderr ?? '').trim() };
}

/** The highest released version of a PAWS repository: tags `v<major>.<minor>.<patch>`. Null when none was released. */
export function latestRelease(root) {
  const tags = tryGit(['tag', '--list', 'v*'], root).out.split(String.fromCharCode(10)).filter((t) => semver(t));
  tags.sort((a, b) => compare(semver(a), semver(b)));
  const tag = tags.at(-1);
  return tag ? { tag, version: tag.slice(1) } : null;
}

export const isNewer = (a, b) => {
  const left = semver(`v${a}`);
  const right = semver(`v${b}`);
  return Boolean(left && right && compare(left, right) > 0);
};

/**
 * Downloads PAWS into the managed folder, or brings it up to date, and checks out the latest released version (the default
 * branch when nothing was released yet). The person's own PAWS folder is never touched. An address that differs from the one
 * this computer already uses is refused until `acceptAddress` says the person confirmed it. Offline, the copy on disk is used.
 */
const NO_PROMPT = { GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' };

const BACKSLASH = String.fromCharCode(92);
/** True for an address on another computer (`https://`, `git@host:`); a path on this computer is false. */
const isRemote = (address) => /^[a-z][a-z0-9+.-]+:\/\//i.test(address) || /^[^@\s/]+@[^:\s]+:/.test(address);
/** Comparable form of an address: a local path made absolute, `.git`, a trailing slash and backslashes dropped. */
const normalizeAddress = (address) => (address ? (isRemote(address) ? address : resolve(address)).split(BACKSLASH).join('/').replace(/[/]+$/, '').replace(/\.git$/, '') : address);

export function installSource({ address: given, acceptAddress = false, dir = managedSource() } = {}) {
  if (given?.startsWith('-')) fail(`${given} is not a repository address.`);
  const address = given && !isRemote(given) ? resolve(given) : given;
  let offline = false;
  let created = false;
  const before = exists(dir) && isPawsSource(dir) ? pawsVersion(dir) : null;
  if (before) {
    const origin = tryGit(['remote', 'get-url', 'origin'], dir).out;
    if (address && origin && normalizeAddress(origin) !== normalizeAddress(address)) {
      if (!acceptAddress) fail(`This computer already uses PAWS from ${origin}. ${address} is different: it is only used after the person confirms it: show both addresses, and after a yes run again with --accept-address.`);
      git(['remote', 'set-url', 'origin', address], dir);
    }
    offline = !tryGit(['fetch', '--quiet', '--tags', '--prune', 'origin'], dir, 120000, NO_PROMPT).ok;
  } else {
    if (!address) fail('PAWS is not on this computer yet: give the address of the PAWS repository (--address).');
    if (exists(dir)) fail(`${dir} exists and is not a PAWS folder: move it away or choose another place.`);
    mkdirSync(dirname(dir), { recursive: true });
    const clone = tryGit(['clone', '--quiet', '--', address, dir], dirname(dir), 300000, NO_PROMPT);
    if (!clone.ok) fail(`Could not download PAWS from ${address}: ${clone.error || 'no answer'}`);
    created = true;
  }
  const release = latestRelease(dir);
  const target = release?.tag ?? 'origin/HEAD';
  const checkout = tryGit(['checkout', '--quiet', '--force', '--detach', target], dir);
  if (!isPawsSource(dir) || !checkout.ok) {
    if (created) rmSync(dir, { recursive: true, force: true });
    fail(checkout.ok ? `${address} does not look like PAWS (no core/skills or profiles); nothing was kept.` : `Could not use ${target} in ${dir}: ${checkout.error}`);
  }
  return { dir, version: pawsVersion(dir), previous: before, tag: release?.tag ?? null, offline, address: tryGit(['remote', 'get-url', 'origin'], dir).out };
}

const frontmatterOf = (text) => /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '';

/**
 * Writes the starter skills into a user-level skills folder. A starter only points at the PAWS folder, so it never grows old.
 * A skill that is there and was not made by PAWS is left as it is and reported.
 */
export function writeStarterSkills(skillsDir, root) {
  const written = [];
  const kept = [];
  for (const name of STARTER_SKILLS) {
    const source = join(root, 'core/skills', name, 'SKILL.md');
    if (!existsSync(source)) continue;
    const target = join(skillsDir, name, 'SKILL.md');
    if (existsSync(target) && !readFileSync(target, 'utf8').includes('paws-starter')) {
      kept.push(target);
      continue;
    }
    const head = frontmatterOf(readFileSync(source, 'utf8'));
    const body = [
      '---',
      head,
      '---',
      '',
      MARKER,
      '',
      `# ${name}`,
      '',
      `Read \`${join(root, 'core/skills', name, 'SKILL.md')}\` and follow it. In it, \`<PAWS>\` is \`${root}\`.`,
      'If that file does not exist, PAWS is not installed here: tell the person in plain words and offer to install it (`paws-prepare`).',
      '',
    ].join(String.fromCharCode(10));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, body);
    written.push(target);
  }
  return { written, kept };
}

/** Where the starter skills go for a tool: Claude Code reads `~/.claude/skills`; `PAWS_SKILLS_DIR` overrides it for tests. */
export const userSkillsDirs = () => (process.env.PAWS_SKILLS_DIR ? [resolve(process.env.PAWS_SKILLS_DIR)] : [join(homedir(), '.claude', 'skills')]);

const statePath = () => join(pawsUserDir(), 'state.json');

/**
 * One line when a newer released version exists, once per version, applying nothing. Silent (null) when there is nothing to say
 * or when it cannot check. `dir` is the project, `root` the PAWS folder to look at.
 */
export function updateNotice({ dir, root = managedSource() }) {
  try {
    const lockPath = join(dir, '.paws/lock.json');
    if (!exists(lockPath) || !exists(root) || !isPawsSource(root)) return null;
    tryGit(['fetch', '--quiet', '--tags', 'origin'], root, 8000, NO_PROMPT);
    const latest = latestRelease(root);
    const current = readJson(lockPath).paws?.version;
    if (!latest || !current || !isNewer(latest.version, current)) return null;
    const state = exists(statePath()) ? readJson(statePath()) : {};
    if (state.announced === latest.version) return null;
    writeJson(statePath(), { ...state, announced: latest.version });
    return `PAWS ${latest.version} is available (this project uses ${current}). Nothing changes until you ask to update PAWS.`;
  } catch {
    return null;
  }
}

export function formatInstall(result, starters) {
  const lines = [`PAWS ${result.version} is in ${result.dir}${result.tag ? ` (release ${result.tag})` : ' (no release recorded yet: the latest commit)'}.`];
  if (result.previous && result.previous !== result.version) lines.push(`It was ${result.previous}.`);
  if (result.offline) lines.push('Could not reach the PAWS repository: this is the copy that was already on this computer.');
  for (const path of starters.written) lines.push(`Starter skill: ${path}`);
  for (const path of starters.kept) lines.push(`Kept, it has no PAWS marker (an older copy or your own): ${path}. Delete it and run install again to use the one that stays current`);
  return lines.join(String.fromCharCode(10));
}
